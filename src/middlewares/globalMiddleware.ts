import express, { Application, Request, Response, NextFunction } from "express";
import cors, { CorsOptions } from "cors";
import cookieParser from "cookie-parser";
import session from "express-session";
import passport from "../config/passport";
import { env, corsOrigins } from "../config/env";
import logger from "../utils/logger";
import { envelope } from "./envelope";
import { applySecurity } from "./security";
import { apiRateLimiter } from "./rateLimiter";

/**
 * Wires the whole cross-cutting middleware stack onto the app in the ONE correct
 * order. Called once from server.ts AFTER the raw Stripe webhook route (which
 * must see an unparsed body) and BEFORE the feature routers.
 *
 * Order rationale:
 *   trust proxy -> cors -> body parsers -> cookies -> session -> passport ->
 *   envelope (installs res.ok/res.fail) -> request logging -> security (helmet +
 *   body sanitizer) -> rate limiter.
 *
 * The envelope is installed before logging/routes so every downstream handler —
 * including error paths — can respond via res.ok/res.fail.
 */

const isProd = env.NODE_ENV === "production";

/**
 * CORS allowlist (ADR-0004): only origins in corsOrigins may send credentialed
 * requests. Server-to-server / same-origin calls with no Origin header are
 * allowed; any other origin is rejected. We never reflect an arbitrary origin.
 */
const corsOptions: CorsOptions = {
  origin(origin, callback) {
    if (!origin || corsOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`Origin not allowed by CORS: ${origin}`));
  },
  credentials: true,
};

/** Minimal request logger: method, path, status and latency once the response finishes. */
const requestLogger = (req: Request, res: Response, next: NextFunction): void => {
  const start = Date.now();
  res.on("finish", () => {
    const ms = Date.now() - start;
    logger.info(`${req.method} ${req.originalUrl} ${res.statusCode} ${ms}ms`);
  });
  next();
};

export const applyGlobalMiddleware = (app: Application): void => {
  // Behind a reverse proxy (nginx, load balancer): trust the first hop so
  // secure cookies and the rate limiter see the real client IP.
  if (env.TRUST_PROXY) {
    app.set("trust proxy", 1);
  }

  app.use(cors(corsOptions));
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  app.use(
    session({
      secret: env.SESSION_SECRET,
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        secure: isProd,
        sameSite: "lax",
        domain: env.COOKIE_DOMAIN,
      },
    }),
  );

  app.use(passport.initialize());
  app.use(passport.session());

  // Envelope BEFORE routes/logging so res.ok/res.fail exist everywhere downstream.
  app.use(envelope);
  app.use(requestLogger);

  applySecurity(app);
  app.use(apiRateLimiter);
};
