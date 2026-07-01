import prisma from "../config/prisma";
import { isRedisReady } from "../config/redis";
import logger from "./logger";

/**
 * Liveness/readiness snapshot for GET /health (CONTEXT.md "/health + graceful
 * shutdown" cleanup).
 *
 * Both checks are non-throwing: a failure is reported as `false` rather than
 * bubbling up, so the endpoint always returns a body describing which dependency
 * is unhealthy instead of 500-ing.
 */
export interface HealthStatus {
  db: boolean;
  redis: boolean;
}

/** Ping Postgres with a trivial query; false if the connection is unusable. */
async function checkDb(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch (err) {
    logger.warn(
      `Health check: database unreachable (${
        err instanceof Error ? err.message : "unknown error"
      })`,
    );
    return false;
  }
}

/** Report DB + Redis reachability. Never throws. */
export async function checkHealth(): Promise<HealthStatus> {
  const db = await checkDb();
  return { db, redis: isRedisReady() };
}
