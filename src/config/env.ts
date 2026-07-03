/**
 * Fail-fast environment validation (ADR-0004 context).
 *
 * Every variable the app needs is declared in one Zod schema and parsed at import
 * time. Secrets have NO fallback: a missing or too-short JWT_SECRET / SESSION_SECRET
 * crashes the process at boot rather than silently booting insecure (the source-app
 * footgun this fixes). The exported `env` object is fully typed and frozen.
 */
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const bool = z
  .enum(["true", "false", "1", "0"])
  .transform((v) => v === "true" || v === "1");

const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().positive().default(3000),

  // Secrets — no defaults. Boot fails if missing/weak.
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32, "JWT_REFRESH_SECRET must be at least 32 characters"),
  SESSION_SECRET: z
    .string()
    .min(32, "SESSION_SECRET must be at least 32 characters"),

  ACCESS_TOKEN_TTL: z.string().default("15m"),
  REFRESH_TOKEN_TTL: z.string().default("7d"),

  DATABASE_URL: z.string().url(),

  REDIS_HOST: z.string().default("localhost"),
  REDIS_PORT: z.coerce.number().int().positive().default(6379),

  // CORS: comma-separated allowlist of origins. No reflect-any-origin (ADR-0004).
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  CLIENT_URL: z.string().url().default("http://localhost:3000"),

  // Storage — local by default; s3 requires the AWS_* vars below.
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  UPLOADS_DIR: z.string().default("uploads"),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),

  // Email
  SMTP_HOST: z.string().default("localhost"),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_FROM: z.string().default("no-reply@example.com"),

  // Stripe
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),

  // Google OAuth
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_CALLBACK_URL: z
    .string()
    .default("http://localhost:3000/auth/google/callback"),

  // Logging
  LOG_LEVEL: z.string().default("info"),
  LOG_DIR: z.string().default("logs"),

  // Rate limiting
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),

  COOKIE_DOMAIN: z.string().optional(),
  MAX_ACTIVE_SESSIONS: z.coerce.number().int().positive().default(5),

  TRUST_PROXY: bool.default("true"),

  // OpenAPI/Swagger UI at /docs. On by default outside production; an API you
  // ship publicly should opt back in explicitly rather than expose it by accident.
  ENABLE_API_DOCS: bool.default(
    process.env.NODE_ENV === "production" ? "false" : "true",
  ),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
    .join("\n");
  // eslint-disable-next-line no-console
  console.error(
    `\n❌ Invalid environment configuration:\n${issues}\n\nSee .env.example for the required variables.\n`,
  );
  process.exit(1);
}

export const env = Object.freeze(parsed.data);
export type Env = typeof env;

/** Origins allowed by CORS, derived from the comma-separated CORS_ORIGINS. */
export const corsOrigins = env.CORS_ORIGINS.split(",")
  .map((o) => o.trim())
  .filter(Boolean);
