import Redis from "ioredis";
import { env } from "./env";
import logger from "../utils/logger";

/**
 * Single ioredis client for the app (token blacklist, cache, rate limiter, locks).
 *
 * Standardized on ioredis because redlock, rate-limit-redis and bull all expect
 * an ioredis-style client — one client stack instead of the source app's two.
 *
 * Non-blocking: a Redis outage must not take the app down. `isRedisReady()` lets
 * callers degrade gracefully (e.g. the token blacklist fails open — safe because
 * access tokens are short-lived; see ADR-0004).
 */
const redis = new Redis({
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  lazyConnect: false,
  maxRetriesPerRequest: 3,
  // enableOfflineQueue stays TRUE (the ioredis default): commands issued before
  // the connection is ready queue rather than throw synchronously. This is what
  // lets components that fire a command at construction time (e.g. rate-limit-redis
  // loading its Lua script) start up when Redis is briefly unavailable, instead of
  // crashing the process at boot. Bounded by maxRetriesPerRequest + retryStrategy.
  enableOfflineQueue: true,
  retryStrategy: (times) => (times > 10 ? null : Math.min(times * 200, 2000)),
});

let ready = false;
redis.on("ready", () => {
  ready = true;
  logger.info("Redis: connected");
});
redis.on("error", (err) => {
  ready = false;
  logger.warn(`Redis error (non-blocking): ${err.message}`);
});
redis.on("end", () => {
  ready = false;
});

export const isRedisReady = (): boolean => ready && redis.status === "ready";

export default redis;
