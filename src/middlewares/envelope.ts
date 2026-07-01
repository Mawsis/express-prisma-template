import { Request, Response, NextFunction } from "express";
import { SuccessEnvelope, ErrorEnvelope, ResponseMeta } from "../types/api";

/**
 * Installs res.ok() and res.fail() on every response so controllers never build
 * the envelope by hand. This is the ONLY sanctioned way to send a body.
 *
 *   res.ok(data)            -> 200 { success: true, data, error: null }
 *   res.ok(data, { ... })   -> 200 with meta (e.g. pagination)
 *   res.fail("nope", 404)   -> 404 { success: false, data: null, error: "nope" }
 */
export const envelope = (_req: Request, res: Response, next: NextFunction) => {
  res.ok = function <T>(data: T, meta?: ResponseMeta): Response {
    const body: SuccessEnvelope<T> = {
      success: true,
      data,
      error: null,
      ...(meta ? { meta } : {}),
    };
    // If a controller set a status (e.g. 201) keep it; default to 200.
    if (res.statusCode < 200 || res.statusCode >= 300) res.status(200);
    return res.json(body);
  };

  res.fail = function (message: string, statusCode = 400): Response {
    const body: ErrorEnvelope = {
      success: false,
      data: null,
      error: message,
    };
    return res.status(statusCode).json(body);
  };

  next();
};
