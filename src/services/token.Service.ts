import jwt, { SignOptions } from "jsonwebtoken";
import { randomUUID } from "crypto";
import { env } from "../config/env";
import redis, { isRedisReady } from "../config/redis";
import { AuthenticationError } from "../utils/errors";

/**
 * TokenService — the auth token deep module (ADR-0004).
 *
 * Access tokens are short-lived (ACCESS_TOKEN_TTL, ~15m) and carry a `jti`.
 * Refresh tokens are longer-lived (REFRESH_TOKEN_TTL) and rotate on use. A Redis
 * set tracks a user's active access-token jtis so we can revoke them (logout,
 * password change, session-limit).
 *
 * The blacklist FAILS OPEN: if Redis is down, `isRevoked` returns false so auth
 * keeps working. This is safe precisely because access tokens expire in minutes.
 */

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

interface AccessPayload {
  sub: string;
  jti: string;
  type: "access";
}
interface RefreshPayload {
  sub: string;
  jti: string;
  type: "refresh";
}

const activeSetKey = (userId: string) => `user:jtis:${userId}`;
const revokedKey = (jti: string) => `revoked:${jti}`;

export class TokenService {
  /** Issue a fresh access+refresh pair and register the access jti as active. */
  static async issue(userId: string): Promise<TokenPair> {
    const accessJti = randomUUID();
    const refreshJti = randomUUID();

    const accessToken = jwt.sign(
      { sub: userId, jti: accessJti, type: "access" } as AccessPayload,
      env.JWT_SECRET,
      { expiresIn: env.ACCESS_TOKEN_TTL } as SignOptions,
    );
    const refreshToken = jwt.sign(
      { sub: userId, jti: refreshJti, type: "refresh" } as RefreshPayload,
      env.JWT_REFRESH_SECRET,
      { expiresIn: env.REFRESH_TOKEN_TTL } as SignOptions,
    );

    await TokenService.registerActive(userId, accessJti);
    return { accessToken, refreshToken };
  }

  /** Verify an access token; throws AuthenticationError if invalid/revoked. */
  static async verifyAccess(
    token: string,
  ): Promise<{ userId: string; jti: string }> {
    let payload: AccessPayload;
    try {
      payload = jwt.verify(token, env.JWT_SECRET) as AccessPayload;
    } catch {
      throw new AuthenticationError("Invalid or expired token");
    }
    if (payload.type !== "access") {
      throw new AuthenticationError("Wrong token type");
    }
    if (await TokenService.isRevoked(payload.jti)) {
      throw new AuthenticationError("Token has been revoked");
    }
    return { userId: payload.sub, jti: payload.jti };
  }

  /**
   * Exchange a valid refresh token for a new pair (rotation). The old refresh
   * token is stateless-JWT so it simply expires; the new access jti is registered.
   */
  static async refresh(refreshToken: string): Promise<TokenPair> {
    let payload: RefreshPayload;
    try {
      payload = jwt.verify(
        refreshToken,
        env.JWT_REFRESH_SECRET,
      ) as RefreshPayload;
    } catch {
      throw new AuthenticationError("Invalid or expired refresh token");
    }
    if (payload.type !== "refresh") {
      throw new AuthenticationError("Wrong token type");
    }
    return TokenService.issue(payload.sub);
  }

  /** Revoke a single access jti (logout of the current session). */
  static async revoke(userId: string, jti: string): Promise<void> {
    if (!isRedisReady()) return;
    const ttl = TokenService.ttlSeconds(env.ACCESS_TOKEN_TTL);
    await redis
      .multi()
      .set(revokedKey(jti), "1", "EX", ttl)
      .srem(activeSetKey(userId), jti)
      .exec();
  }

  /** Revoke every active access token for a user (global logout / password change). */
  static async revokeAllForUser(userId: string): Promise<void> {
    if (!isRedisReady()) return;
    const jtis = await redis.smembers(activeSetKey(userId));
    if (jtis.length === 0) return;
    const ttl = TokenService.ttlSeconds(env.ACCESS_TOKEN_TTL);
    const pipe = redis.multi();
    for (const jti of jtis) pipe.set(revokedKey(jti), "1", "EX", ttl);
    pipe.del(activeSetKey(userId));
    await pipe.exec();
  }

  /** Fail-open revocation check. */
  static async isRevoked(jti: string): Promise<boolean> {
    if (!isRedisReady()) return false;
    try {
      return (await redis.exists(revokedKey(jti))) === 1;
    } catch {
      return false;
    }
  }

  /** Register a jti as active and enforce MAX_ACTIVE_SESSIONS (FIFO eviction). */
  private static async registerActive(
    userId: string,
    jti: string,
  ): Promise<void> {
    if (!isRedisReady()) return;
    const key = activeSetKey(userId);
    await redis.sadd(key, jti);
    await redis.expire(key, TokenService.ttlSeconds(env.REFRESH_TOKEN_TTL));

    const members = await redis.smembers(key);
    if (members.length > env.MAX_ACTIVE_SESSIONS) {
      const excess = members.slice(
        0,
        members.length - env.MAX_ACTIVE_SESSIONS,
      );
      const pipe = redis.multi();
      for (const old of excess) {
        pipe.set(
          revokedKey(old),
          "1",
          "EX",
          TokenService.ttlSeconds(env.ACCESS_TOKEN_TTL),
        );
        pipe.srem(key, old);
      }
      await pipe.exec();
    }
  }

  /** Convert a jwt-style duration ("15m", "7d", "3600") to seconds. */
  static ttlSeconds(ttl: string): number {
    if (/^\d+$/.test(ttl)) return parseInt(ttl, 10);
    const m = ttl.match(/^(\d+)([smhd])$/);
    if (!m) return 900;
    const n = parseInt(m[1], 10);
    const unit = { s: 1, m: 60, h: 3600, d: 86400 }[m[2]] ?? 60;
    return n * unit;
  }
}
