import { Request, Response } from "express";
import { Role } from "@prisma/client";
import { asyncHandler } from "../utils/asyncHandler";
import { transform } from "../utils/transform";
import {
  AuthenticationError,
  ForbiddenError,
  NotFoundError,
} from "../utils/errors";
import { TransactionService } from "../services/transaction.Service";
import { transactionTransform } from "../transformers/transaction.Transform";
import { CreateCheckoutInput } from "../validators/transaction.Validator";

/**
 * Transaction controller — thin. Each handler is wrapped in asyncHandler, throws
 * typed errors, and responds only through res.ok / res.fail. Ownership on the
 * detail route is enforced here by userId (Transaction has no ownerId, so the
 * generic requireOwnership guard does not apply); ADMINs bypass.
 */

/** POST /transactions/checkout — create a PENDING txn + Stripe Checkout Session. */
export const createCheckout = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();

    const { resourceId, amount, currency } = req.body as CreateCheckoutInput;
    const { transaction, checkoutUrl } =
      await TransactionService.createCheckout(req.user.id, {
        resourceId,
        amount,
        currency,
      });

    res.status(201);
    res.ok({
      transaction: transform(transaction, transactionTransform),
      checkoutUrl,
    });
  },
);

/** GET /transactions — list the authenticated user's transactions. */
export const listTransactions = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();

    const transactions = await TransactionService.list(req.user.id);
    res.ok(transform(transactions, transactionTransform));
  },
);

/** GET /transactions/:id — fetch one transaction the caller owns (ADMIN bypass). */
export const getTransaction = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();

    const transaction = await TransactionService.getById(req.params.id);
    if (!transaction) throw new NotFoundError("Transaction not found");

    if (
      req.user.role !== Role.ADMIN &&
      transaction.userId !== req.user.id
    ) {
      throw new ForbiddenError("You do not own this transaction");
    }

    res.ok(transform(transaction, transactionTransform));
  },
);
