/**
 * Behavioral tests for TokenService (ADR-0004 / ADR-0006).
 *
 * We exercise the PUBLIC static API only — issue / verifyAccess / refresh /
 * isRevoked / ttlSeconds — and assert externally observable behavior
 * (round-tripping a token, throwing AuthenticationError, fail-open revocation).
 * We never assert on internal Redis key names or call sequencing, so these
 * tests survive any refactor that keeps the auth behavior constant.
 */

// --- Test environment: MUST be set before src/config/env is imported, or the
// env module's Zod parse fails and calls process.exit(1). ts-jest does not hoist
// plain statements, only jest.mock(), so we set process.env here at the very top
// and pull the module in via require() further down (after the redis mock).
const THIRTY_TWO = "x".repeat(32);
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = `jwt-secret-${THIRTY_TWO}`;
process.env.JWT_REFRESH_SECRET = `jwt-refresh-secret-${THIRTY_TWO}`;
process.env.SESSION_SECRET = `session-secret-${THIRTY_TWO}`;
process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/testdb";
process.env.ACCESS_TOKEN_TTL = "15m";
process.env.REFRESH_TOKEN_TTL = "7d";

// --- Redis is mocked so no real ioredis connection is opened and so we can
// drive isRedisReady() and the individual command results per test.
const mockRedisReady = jest.fn<boolean, []>();

const redisClient = {
  exists: jest.fn(),
  sadd: jest.fn(),
  expire: jest.fn(),
  smembers: jest.fn(),
  srem: jest.fn(),
  del: jest.fn(),
  set: jest.fn(),
  multi: jest.fn(),
};

jest.mock("../../config/redis", () => ({
  __esModule: true,
  default: redisClient,
  isRedisReady: () => mockRedisReady(),
}));

// Pull the module under test AFTER env + redis mock are in place.
import jwt from "jsonwebtoken";
import { TokenService } from "../token.Service";
import { AuthenticationError } from "../../utils/errors";

// A chainable multi() stub: every command returns `this`, exec() resolves.
function makeMulti() {
  const chain: Record<string, jest.Mock> = {};
  const self: Record<string, unknown> = {};
  for (const cmd of ["set", "srem", "del"]) {
    chain[cmd] = jest.fn(() => self);
  }
  self.set = chain.set;
  self.srem = chain.srem;
  self.del = chain.del;
  self.exec = jest.fn().mockResolvedValue([]);
  return self;
}

beforeEach(() => {
  jest.clearAllMocks();
  // Default: Redis is up. registerActive() will run; give it benign resolutions.
  mockRedisReady.mockReturnValue(true);
  redisClient.sadd.mockResolvedValue(1);
  redisClient.expire.mockResolvedValue(1);
  redisClient.smembers.mockResolvedValue([]);
  redisClient.exists.mockResolvedValue(0);
  redisClient.multi.mockImplementation(() => makeMulti());
});

describe("TokenService.issue + verifyAccess (round-trip)", () => {
  it("issues an access+refresh pair and verifyAccess recovers the userId and a jti", async () => {
    const userId = "user-123";

    const pair = await TokenService.issue(userId);

    expect(typeof pair.accessToken).toBe("string");
    expect(typeof pair.refreshToken).toBe("string");
    expect(pair.accessToken).not.toBe(pair.refreshToken);

    // Redis says nothing is revoked (exists -> 0), so verify should succeed.
    const result = await TokenService.verifyAccess(pair.accessToken);

    expect(result.userId).toBe(userId);
    expect(typeof result.jti).toBe("string");
    expect(result.jti.length).toBeGreaterThan(0);
  });

  it("verifyAccess succeeds even when Redis is down (fail-open revocation check)", async () => {
    const pair = await TokenService.issue("user-abc");

    // Redis goes down for the verify path.
    mockRedisReady.mockReturnValue(false);

    const result = await TokenService.verifyAccess(pair.accessToken);
    expect(result.userId).toBe("user-abc");
  });
});

describe("TokenService.verifyAccess (rejection paths)", () => {
  it("throws AuthenticationError on a garbage token", async () => {
    await expect(TokenService.verifyAccess("not-a-jwt")).rejects.toBeInstanceOf(
      AuthenticationError,
    );
  });

  it("throws AuthenticationError on an expired access token", async () => {
    const expired = jwt.sign(
      { sub: "u1", jti: "j1", type: "access" },
      process.env.JWT_SECRET as string,
      { expiresIn: "-1s" },
    );
    await expect(TokenService.verifyAccess(expired)).rejects.toBeInstanceOf(
      AuthenticationError,
    );
  });

  it("throws AuthenticationError when a refresh token is passed as an access token", async () => {
    const { refreshToken } = await TokenService.issue("user-xyz");
    await expect(
      TokenService.verifyAccess(refreshToken),
    ).rejects.toBeInstanceOf(AuthenticationError);
  });

  it("throws AuthenticationError when the access token is revoked", async () => {
    const { accessToken } = await TokenService.issue("user-rev");
    redisClient.exists.mockResolvedValue(1); // revoked marker present
    await expect(TokenService.verifyAccess(accessToken)).rejects.toBeInstanceOf(
      AuthenticationError,
    );
  });
});

describe("TokenService.refresh", () => {
  it("exchanges a valid refresh token for a NEW pair", async () => {
    const original = await TokenService.issue("user-refresh");

    const rotated = await TokenService.refresh(original.refreshToken);

    expect(typeof rotated.accessToken).toBe("string");
    expect(typeof rotated.refreshToken).toBe("string");
    // New pair — tokens differ from the originals.
    expect(rotated.accessToken).not.toBe(original.accessToken);
    expect(rotated.refreshToken).not.toBe(original.refreshToken);

    // The new access token is itself verifiable and maps to the same user.
    const verified = await TokenService.verifyAccess(rotated.accessToken);
    expect(verified.userId).toBe("user-refresh");
  });

  it("throws AuthenticationError on an invalid refresh token", async () => {
    await expect(TokenService.refresh("garbage")).rejects.toBeInstanceOf(
      AuthenticationError,
    );
  });

  it("throws AuthenticationError when an access token is passed to refresh", async () => {
    const { accessToken } = await TokenService.issue("user-wrongtype");
    await expect(TokenService.refresh(accessToken)).rejects.toBeInstanceOf(
      AuthenticationError,
    );
  });
});

describe("TokenService.isRevoked (fail-open, ADR-0004)", () => {
  it("returns false when Redis is not ready (fails OPEN)", async () => {
    mockRedisReady.mockReturnValue(false);
    await expect(TokenService.isRevoked("any-jti")).resolves.toBe(false);
    // Must not have consulted Redis when it is down.
    expect(redisClient.exists).not.toHaveBeenCalled();
  });

  it("returns true when the revoked marker exists (redis.exists -> 1)", async () => {
    mockRedisReady.mockReturnValue(true);
    redisClient.exists.mockResolvedValue(1);
    await expect(TokenService.isRevoked("jti-1")).resolves.toBe(true);
  });

  it("returns false when the revoked marker is absent (redis.exists -> 0)", async () => {
    mockRedisReady.mockReturnValue(true);
    redisClient.exists.mockResolvedValue(0);
    await expect(TokenService.isRevoked("jti-2")).resolves.toBe(false);
  });

  it("fails open (returns false) when the Redis call rejects", async () => {
    mockRedisReady.mockReturnValue(true);
    redisClient.exists.mockRejectedValue(new Error("redis down"));
    await expect(TokenService.isRevoked("jti-3")).resolves.toBe(false);
  });
});

describe("TokenService.ttlSeconds", () => {
  it('parses "15m" -> 900', () => {
    expect(TokenService.ttlSeconds("15m")).toBe(900);
  });

  it('parses "7d" -> 604800', () => {
    expect(TokenService.ttlSeconds("7d")).toBe(604800);
  });

  it('parses a bare number "3600" -> 3600', () => {
    expect(TokenService.ttlSeconds("3600")).toBe(3600);
  });
});
