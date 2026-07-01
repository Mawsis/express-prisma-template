import { Request, Response, NextFunction } from "express";
import { Role } from "@prisma/client";
import prisma from "../config/prisma";
import {
  AuthenticationError,
  ForbiddenError,
  NotFoundError,
} from "../utils/errors";

/** Require an authenticated ADMIN. Use after `authenticate`. */
export const requireAdmin = (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  if (!req.user) return next(new AuthenticationError());
  if (req.user.role !== Role.ADMIN) {
    return next(new ForbiddenError("Admin access required"));
  }
  next();
};

/**
 * Generic ownership guard. Loads a record by id (from req.params[paramName]) on
 * the given Prisma model and asserts `record.ownerId === req.user.id`. ADMINs
 * bypass the check. Works for any model that has an `ownerId` column.
 *
 *   router.patch("/:id", authenticate, requireOwnership("resource"), update);
 *
 * `model` is the Prisma model delegate name (e.g. "resource"). `paramName`
 * defaults to "id".
 */
export const requireOwnership =
  (model: string, paramName = "id") =>
  async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.user) throw new AuthenticationError();

      const id = req.params[paramName];
      if (!id) throw new NotFoundError("Record not found");

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const delegate = (prisma as any)[model];
      if (!delegate?.findUnique) {
        throw new Error(`Unknown Prisma model "${model}" in requireOwnership`);
      }

      const record = await delegate.findUnique({
        where: { id },
        select: { ownerId: true },
      });
      if (!record) throw new NotFoundError("Record not found");

      if (req.user.role !== Role.ADMIN && record.ownerId !== req.user.id) {
        throw new ForbiddenError("You do not own this record");
      }
      next();
    } catch (err) {
      next(err);
    }
  };
