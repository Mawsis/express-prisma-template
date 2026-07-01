import { Request, Response, NextFunction } from "express";
import redis, { isRedisReady } from "../config/redis";
import logger from "../utils/logger";

/** Derives the Redis cache key for a request (return falsy to skip caching it). */
type KeyFn = (req: Request) => string | null | undefined;

const DEFAULT_TTL_SECONDS = 60;

/**
 * Response-caching middleware for idempotent GET-style routes.
 *
 *   - Skips entirely (calls next) when Redis is unavailable, so an outage never
 *     breaks the route — it just serves uncached.
 *   - On a cache HIT, replays the stored JSON body straight from Redis.
 *   - On a MISS, wraps res.json to capture the body and store it AFTER the handler
 *     runs — but ONLY for 2xx responses, so we never cache errors or 3xx redirects.
 *
 * Cached bodies are the envelope objects produced by res.ok(), so replays are
 * byte-for-byte compatible with normal responses.
 *
 *   router.get("/resources", cache((req) => `resources:${req.user!.id}`, 30), list);
 */
export const cache =
  (keyFn: KeyFn, ttlSeconds: number = DEFAULT_TTL_SECONDS) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!isRedisReady()) return next();

    const key = keyFn(req);
    if (!key) return next();

    try {
      const hit = await redis.get(key);
      if (hit !== null) {
        res.setHeader("X-Cache", "HIT");
        res.type("application/json").send(hit);
        return;
      }
    } catch (err) {
      // Cache read must never break the request — degrade to the live handler.
      logger.warn(`cache read failed for "${key}": ${(err as Error).message}`);
      return next();
    }

    res.setHeader("X-Cache", "MISS");

    // Wrap res.json so we can store the body once the handler produces it.
    const originalJson = res.json.bind(res);
    res.json = (body: unknown): Response => {
      // Only cache successful responses.
      if (res.statusCode >= 200 && res.statusCode < 300) {
        redis
          .set(key, JSON.stringify(body), "EX", ttlSeconds)
          .catch((err: Error) =>
            logger.warn(`cache write failed for "${key}": ${err.message}`),
          );
      }
      return originalJson(body);
    };

    next();
  };
