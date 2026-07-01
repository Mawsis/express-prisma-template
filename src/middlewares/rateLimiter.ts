import rateLimit, { Options } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import redis from "../config/redis";
import { env } from "../config/env";

/**
 * Distributed rate limiting backed by the shared ioredis client so limits hold
 * across every app instance (a per-process memory store would let each replica
 * grant the full quota). Uses standard `RateLimit-*` headers.
 *
 * rate-limit-redis just needs a raw command sender; we forward to ioredis' variadic
 * `.call()`. A distinct `prefix` keeps each limiter's counters isolated in Redis.
 */
const redisStore = (prefix: string): RedisStore =>
  new RedisStore({
    prefix,
    // ioredis' generic command runner. Split off the command name so we hit the
    // call(command, args[]) overload; cast because rate-limit-redis types the
    // reply loosely.
    sendCommand: (command: string, ...args: string[]) =>
      redis.call(command, args) as Promise<
        number | string | (number | string)[]
      >,
  });

/** Shared handler so every limiter answers with the standard failure envelope. */
const limitHandler: Options["handler"] = (_req, res) => {
  res.fail("Too many requests, please try again later.", 429);
};

/** Baseline limiter for the whole API (env-configured window/max). */
export const apiRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  store: redisStore("rl:api:"),
  handler: limitHandler,
});

/**
 * Strict limiter for credential endpoints (login/register/reset). Deliberately
 * tight — 10 attempts per 15 minutes per IP — to blunt brute-force attacks.
 */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  store: redisStore("rl:auth:"),
  handler: limitHandler,
});
