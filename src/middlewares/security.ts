import { Application, Request, Response, NextFunction } from "express";
import helmet from "helmet";
import sanitizeHtml from "sanitize-html";

/**
 * Generic security hardening applied to the whole app.
 *
 *   1. helmet()          -> sensible security headers (CSP off by default so the
 *                           template stays API-friendly; tighten per project).
 *   2. body sanitizer    -> recursively strips ALL HTML tags/attributes from every
 *                           string in req.body, defusing stored-XSS payloads before
 *                           they ever reach a controller or the database.
 *
 * We deliberately do NOT pull in xss-clean (unmaintained) or express-mongo-sanitize
 * (Mongo-specific, and this template is Prisma/SQL). sanitize-html is enough.
 */

/** sanitize-html config that keeps text but removes every tag and attribute. */
const STRIP_ALL: sanitizeHtml.IOptions = {
  allowedTags: [],
  allowedAttributes: {},
};

/**
 * Recursively sanitize a value. Strings are tag-stripped; arrays and plain
 * objects are walked immutably (a new structure is returned, the input is never
 * mutated); everything else is returned as-is.
 */
const sanitizeValue = (value: unknown): unknown => {
  if (typeof value === "string") {
    return sanitizeHtml(value, STRIP_ALL);
  }
  if (Array.isArray(value)) {
    return value.map(sanitizeValue);
  }
  if (value !== null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const cleaned: Record<string, unknown> = {};
    for (const key of Object.keys(source)) {
      cleaned[key] = sanitizeValue(source[key]);
    }
    return cleaned;
  }
  return value;
};

/** Express middleware: replace req.body with a fully sanitized copy. */
const bodySanitizer = (req: Request, _res: Response, next: NextFunction) => {
  if (req.body && typeof req.body === "object") {
    req.body = sanitizeValue(req.body);
  }
  next();
};

/** Wire helmet + the body sanitizer onto the app. Call once during bootstrap. */
export const applySecurity = (app: Application): void => {
  app.use(helmet());
  app.use(bodySanitizer);
};
