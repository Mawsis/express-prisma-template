/**
 * Application entry point — wires everything together in the ONE correct order.
 *
 * Boot order matters:
 *   1. import ./config/env FIRST so env is validated before anything else loads.
 *   2. mount the raw Stripe webhook BEFORE any JSON parser (signature verification
 *      needs the untouched request body).
 *   3. global middleware (cors, parsers, session, passport, envelope, security,
 *      rate limiter).
 *   4. static /uploads (local storage), /health, then the feature routers.
 *   5. notFound + errorHandler LAST.
 *   6. import the Bull queues to start their workers.
 *   7. only listen + install graceful shutdown when run directly (tests import
 *      { app } without binding a port).
 */
import "./config/env";

import path from "path";
import http from "http";
import express, { Request, Response } from "express";
import swaggerUi from "swagger-ui-express";
import { env } from "./config/env";
import prisma from "./config/prisma";
import redis from "./config/redis";
import logger from "./utils/logger";
import { asyncHandler } from "./utils/asyncHandler";
import { checkHealth } from "./utils/health";
import { applyGlobalMiddleware } from "./middlewares/globalMiddleware";
import { errorHandler } from "./middlewares/errorHandler";
import stripeWebhookRoutes from "./routes/stripeWebhook.Route";
import routes from "./routes";
import { generateOpenApiDocument } from "./docs/openapi";

/**
 * Last-resort process guards. Background work (e.g. an ioredis command that was
 * offline-queued and then rejected because Redis is unreachable) can surface as an
 * unhandled rejection with no request to attach it to. A template must degrade, not
 * die: log it and keep serving. A genuinely fatal uncaughtException is logged and
 * the process is allowed to exit so the orchestrator can restart it.
 */
process.on("unhandledRejection", (reason) => {
  logger.error(
    `Unhandled promise rejection (non-fatal): ${
      reason instanceof Error ? reason.message : String(reason)
    }`,
  );
});
process.on("uncaughtException", (err) => {
  logger.error(`Uncaught exception: ${err.message}`, { stack: err.stack });
});

const app = express();

// 1. Stripe webhook — RAW body, mounted BEFORE express.json() (see stripeWebhook.Route.ts).
app.use("/api/stripe/webhook", stripeWebhookRoutes);

// 2. Cross-cutting middleware stack (cors, parsers, session, passport, envelope, security, rate limit).
applyGlobalMiddleware(app);

// 3. Serve uploaded files from disk only when using the local storage driver.
if (env.STORAGE_DRIVER === "local") {
  app.use("/uploads", express.static(path.resolve(env.UPLOADS_DIR)));
}

// 4. Health probe — DB + Redis reachability, always enveloped.
app.get(
  "/health",
  asyncHandler(async (_req: Request, res: Response) => {
    res.ok(await checkHealth());
  }),
);

// 4b. OpenAPI docs — generated from the Zod validators (see src/docs/openapi.ts).
// Gated by ENABLE_API_DOCS (default: on outside production, off in it).
if (env.ENABLE_API_DOCS) {
  const openApiDocument = generateOpenApiDocument();
  app.get("/docs/openapi.json", (_req: Request, res: Response) =>
    res.json(openApiDocument),
  );
  app.use("/docs", swaggerUi.serve, swaggerUi.setup(openApiDocument));
}

// 5. Feature routers.
app.use("/", routes);

// 6. Unknown route -> standard failure envelope, then the terminal error handler.
app.use((_req: Request, res: Response) => {
  res.fail("Not found", 404);
});
app.use(errorHandler);

// 7. Importing the queues registers their Bull processors (starts the workers).
import emailQueue from "./queues/email.queue";
import pdfQueue from "./queues/pdf.queue";

/**
 * Drain and close everything on SIGTERM/SIGINT: stop accepting connections, close
 * the Bull queues, quit Redis, disconnect Prisma. Idempotent — a second signal is
 * ignored while shutdown is already in flight.
 */
const installGracefulShutdown = (server: http.Server): void => {
  let shuttingDown = false;

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} received — shutting down gracefully`);

    const forceExit = setTimeout(() => {
      logger.error("Forced shutdown: cleanup timed out");
      process.exit(1);
    }, 10000);
    forceExit.unref();

    server.close(() => {
      logger.info("HTTP server closed");
    });

    try {
      await Promise.allSettled([
        emailQueue.close(),
        pdfQueue.close(),
        redis.quit(),
        prisma.$disconnect(),
      ]);
      logger.info("Cleanup complete — exiting");
      clearTimeout(forceExit);
      process.exit(0);
    } catch (err) {
      logger.error(
        `Error during shutdown: ${
          err instanceof Error ? err.message : "unknown error"
        }`,
      );
      clearTimeout(forceExit);
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
};

// 8. Bind a port only when run directly; tests import { app } and drive it via supertest.
if (require.main === module) {
  const server = app.listen(env.PORT, () => {
    logger.info(
      `Server listening on port ${env.PORT} (${env.NODE_ENV}) — http://localhost:${env.PORT}`,
    );
  });
  installGracefulShutdown(server);
}

export { app };
