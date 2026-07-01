import { Request, Response, NextFunction } from "express";
import { Prisma } from "@prisma/client";
import { AppError, ValidationError } from "../utils/errors";
import { ErrorEnvelope } from "../types/api";
import logger from "../utils/logger";

const send = (res: Response, status: number, error: string) => {
  const body: ErrorEnvelope = { success: false, data: null, error };
  res.status(status).json(body);
};

/**
 * Terminal error middleware. Every thrown/next()'d error lands here and is
 * rendered into the standard failure envelope. Order of handling:
 *   1. ValidationError  -> 400, joined messages
 *   2. AppError         -> its statusCode + message (401s are not logged as errors)
 *   3. Prisma known errors -> mapped status
 *   4. anything else    -> 500 generic (full error logged)
 */
export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
) => {
  if (err instanceof ValidationError) {
    return send(res, 400, err.errors.join(", "));
  }

  if (err instanceof AppError) {
    if (err.statusCode !== 401) {
      logger.error(err.message, {
        route: req.originalUrl,
        method: req.method,
        user: req.user?.id ?? "guest",
        statusCode: err.statusCode,
      });
    }
    return send(res, err.statusCode, err.message);
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case "P2002":
        return send(res, 409, "A record with this data already exists");
      case "P2025":
        return send(res, 404, "Record not found");
      case "P2003":
        return send(res, 400, "Related record does not exist");
      default:
        logger.error(`Prisma ${err.code}`, { message: err.message });
        return send(res, 500, "Database error");
    }
  }

  logger.error("Unexpected error", { message: err.message, stack: err.stack });
  return send(res, 500, "An unexpected error occurred");
};
