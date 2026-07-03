// Env must be present before the module chain (which transitively touches
// config/env via the Prisma singleton and TokenService) is imported.
process.env.JWT_SECRET =
  process.env.JWT_SECRET ?? "test-jwt-secret-at-least-32-characters-long";
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ??
  "test-jwt-refresh-secret-at-least-32-characters-long";
process.env.SESSION_SECRET =
  process.env.SESSION_SECRET ??
  "test-session-secret-at-least-32-characters-long";
process.env.DATABASE_URL =
  process.env.DATABASE_URL ?? "postgresql://user:pass@localhost:5432/testdb";

// authenticate() calls TokenService, which touches Redis for the revocation
// check. Mock it so no real ioredis connection is opened by this test file.
jest.mock("../../config/redis", () => ({
  __esModule: true,
  default: {
    exists: jest.fn().mockResolvedValue(0),
    sadd: jest.fn().mockResolvedValue(1),
    expire: jest.fn().mockResolvedValue(1),
    smembers: jest.fn().mockResolvedValue([]),
    srem: jest.fn().mockResolvedValue(1),
    del: jest.fn().mockResolvedValue(1),
    set: jest.fn().mockResolvedValue("OK"),
    multi: jest.fn(() => ({
      set: jest.fn().mockReturnThis(),
      srem: jest.fn().mockReturnThis(),
      del: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    })),
  },
  isRedisReady: () => true,
}));

import type { Request, Response, NextFunction } from "express";
import { Role } from "@prisma/client";
import { prismaMock } from "../../../test/setup";
import { authenticate } from "../authenticate";
import { TokenService } from "../../services/token.Service";
import { AuthenticationError } from "../../utils/errors";

const userRow = {
  id: "user-1",
  email: "ada@example.com",
  name: "Ada",
  role: Role.USER,
};

function buildReq(overrides: Partial<Request> = {}): Request {
  return {
    headers: {},
    cookies: {},
    ...overrides,
  } as unknown as Request;
}

const res = {} as Response;

describe("authenticate", () => {
  it("populates req.user and req.tokenJti from a valid Bearer token", async () => {
    const { accessToken } = await TokenService.issue("user-1");
    const req = buildReq({
      headers: { authorization: `Bearer ${accessToken}` },
    } as never);
    const next = jest.fn() as unknown as NextFunction;
    prismaMock.user.findUnique.mockResolvedValue(userRow as never);

    await authenticate(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
    expect(req.user).toEqual(userRow);
    expect(typeof req.tokenJti).toBe("string");
  });

  it("falls back to the token cookie when no Authorization header is present", async () => {
    const { accessToken } = await TokenService.issue("user-1");
    const req = buildReq({ cookies: { token: accessToken } } as never);
    const next = jest.fn() as unknown as NextFunction;
    prismaMock.user.findUnique.mockResolvedValue(userRow as never);

    await authenticate(req, res, next);

    expect(next).toHaveBeenCalledWith();
    expect(req.user).toEqual(userRow);
  });

  it("passes AuthenticationError to next() when no token is present", async () => {
    const req = buildReq();
    const next = jest.fn() as unknown as NextFunction;

    await authenticate(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
  });

  it("passes AuthenticationError to next() for a garbage token", async () => {
    const req = buildReq({
      headers: { authorization: "Bearer not-a-real-jwt" },
    } as never);
    const next = jest.fn() as unknown as NextFunction;

    await authenticate(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
  });

  it("passes AuthenticationError to next() when the user no longer exists", async () => {
    const { accessToken } = await TokenService.issue("deleted-user");
    const req = buildReq({
      headers: { authorization: `Bearer ${accessToken}` },
    } as never);
    const next = jest.fn() as unknown as NextFunction;
    prismaMock.user.findUnique.mockResolvedValue(null);

    await authenticate(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
    expect(req.user).toBeUndefined();
  });

  it("prefers the Authorization header over the cookie when both are present", async () => {
    const headerToken = await TokenService.issue("header-user");
    const req = buildReq({
      headers: { authorization: `Bearer ${headerToken.accessToken}` },
      cookies: { token: "irrelevant-cookie-token" },
    } as never);
    const next = jest.fn() as unknown as NextFunction;
    prismaMock.user.findUnique.mockResolvedValue({
      ...userRow,
      id: "header-user",
    } as never);

    await authenticate(req, res, next);

    expect(next).toHaveBeenCalledWith();
    expect(prismaMock.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "header-user" } }),
    );
  });
});
