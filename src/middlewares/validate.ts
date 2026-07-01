import { Request, Response, NextFunction } from "express";
import { ZodSchema } from "zod";
import { ValidationError } from "../utils/errors";

type Source = "body" | "query" | "params";

/**
 * Validate a request part against a Zod schema. On failure, throws a
 * ValidationError (400) carrying every message. On success, replaces the
 * request part with the parsed (and coerced/defaulted) value.
 *
 *   router.post("/", validate(createResourceSchema), createResource);
 *   router.get("/", validate(listQuerySchema, "query"), listResources);
 */
export const validate =
  (schema: ZodSchema, source: Source = "body") =>
  (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const messages = result.error.issues.map((i) => {
        const path = i.path.join(".");
        return path ? `${path}: ${i.message}` : i.message;
      });
      return next(new ValidationError(messages));
    }
    // Reassign the parsed value (query/params are read-only getters in Express 5,
    // but writable in Express 4 which this template targets).
    req[source] = result.data;
    next();
  };
