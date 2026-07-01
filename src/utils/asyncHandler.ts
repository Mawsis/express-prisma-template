import { Request, Response, NextFunction } from "express";

type Handler = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<unknown> | unknown;

/**
 * Wrap an async route handler so a rejected promise is forwarded to the error
 * middleware instead of crashing the process. Controllers can therefore skip the
 * try/catch boilerplate and just throw AppError subclasses.
 *
 *   router.get("/:id", asyncHandler(getResource));
 */
export const asyncHandler =
  (fn: Handler) => (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve(fn(req, res, next)).catch(next);
