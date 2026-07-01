import Redlock, { Lock, ResourceLockedError } from "redlock";
import redis from "../config/redis";
import logger from "../utils/logger";

/**
 * Distributed locking (Redlock) over the shared ioredis client. Guards critical
 * sections that must run at most once across every app instance — e.g. charging
 * a payment, granting a one-off reward, or draining a queue.
 *
 * Single-node Redlock here (one Redis client). That is intentional for a template:
 * it is not a full N-node quorum, but it is dramatically safer than no lock and
 * matches the single Redis this stack ships with. Point it at multiple independent
 * Redis nodes in production if you need true fault-tolerant mutual exclusion.
 */
export const redlock = new Redlock([redis], {
  driftFactor: 0.01,
  retryCount: 10,
  retryDelay: 200, // ms between acquisition attempts
  retryJitter: 200, // ms of random jitter to avoid thundering herds
  automaticExtensionThreshold: 500, // auto-extend a held lock nearing expiry
});

// Redlock emits on internal errors (e.g. failed lock extension); log, don't crash.
redlock.on("error", (err) => {
  if (err instanceof ResourceLockedError) return; // expected contention, not a fault
  logger.warn(`Redlock error (non-blocking): ${err.message}`);
});

const DEFAULT_TTL_MS = 5000;

/**
 * Run `fn` while holding a distributed lock on `key`. The lock is always released
 * (best-effort) once `fn` settles, even on throw. Redlock auto-extends the lease
 * while `fn` runs, so a long critical section will not lose the lock early.
 *
 * Throws Redlock's ExecutionError if the lock cannot be acquired within the
 * configured retries; any error thrown by `fn` propagates to the caller.
 *
 *   await withLock(`user:${userId}:credit`, async () => {  ...  });
 */
export const withLock = async <T>(
  key: string,
  fn: () => Promise<T>,
  ttlMs: number = DEFAULT_TTL_MS,
): Promise<T> => {
  const lock: Lock = await redlock.acquire([key], ttlMs);
  try {
    return await fn();
  } finally {
    try {
      await lock.release();
    } catch (err) {
      // A failed release is non-fatal: the lock will expire on its own TTL.
      logger.warn(
        `Failed to release lock "${key}": ${(err as Error).message}`,
      );
    }
  }
};
