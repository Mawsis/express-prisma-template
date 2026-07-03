import { Transaction } from "@prisma/client";
import { format } from "date-fns";
import prisma from "../config/prisma";
import { getStripe } from "../config/stripe";
import { env } from "../config/env";
import logger from "../utils/logger";
import { NotFoundError } from "../utils/errors";
import { enqueuePdf } from "../queues/pdf.queue";
import { enqueueEmail } from "../queues/email.queue";

/**
 * TransactionService — the payment battery hung off the generic Transaction.
 *
 * createCheckout opens a Stripe Checkout Session for a freshly-created PENDING
 * Transaction; the Stripe webhook later calls markCompleted, which flips the row
 * to COMPLETED and fans out the receipt PDF + confirmation email batteries. All
 * business logic and multi-step writes live here, not in the controller.
 */

const DEFAULT_CURRENCY = "usd";

export interface CreateCheckoutParams {
  resourceId?: string;
  amount: number;
  currency?: string;
}

export interface CheckoutResult {
  transaction: Transaction;
  checkoutUrl: string;
}

export class TransactionService {
  /**
   * Create a PENDING Transaction and a Stripe Checkout Session for it. The
   * session's stripeSessionId is persisted so the webhook can correlate the
   * completed payment back to this row.
   */
  static async createCheckout(
    userId: string,
    { resourceId, amount, currency }: CreateCheckoutParams,
  ): Promise<CheckoutResult> {
    const resolvedCurrency = (currency ?? DEFAULT_CURRENCY).toLowerCase();

    // If a resource was named, it must exist (FK would fail otherwise).
    if (resourceId) {
      const resource = await prisma.resource.findUnique({
        where: { id: resourceId },
        select: { id: true },
      });
      if (!resource) throw new NotFoundError("Resource not found");
    }

    const transaction = await prisma.transaction.create({
      data: {
        userId,
        resourceId: resourceId ?? null,
        amount,
        currency: resolvedCurrency,
      },
    });

    const stripe = getStripe();
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      // Stripe expects the amount in the smallest currency unit (cents).
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: resolvedCurrency,
            // amount is already the smallest currency unit (cents) — Stripe's
            // own unit_amount, so no conversion here (see ADR-0008).
            unit_amount: amount,
            product_data: { name: `Transaction ${transaction.id}` },
          },
        },
      ],
      client_reference_id: transaction.id,
      metadata: { transactionId: transaction.id },
      success_url: `${env.CLIENT_URL}/transactions/${transaction.id}?status=success`,
      cancel_url: `${env.CLIENT_URL}/transactions/${transaction.id}?status=cancel`,
    });

    if (!session.url) {
      throw new NotFoundError("Stripe did not return a checkout URL");
    }

    const updated = await prisma.transaction.update({
      where: { id: transaction.id },
      data: { stripeSessionId: session.id },
    });

    logger.info(
      `Checkout created: transaction=${updated.id} session=${session.id}`,
    );

    return { transaction: updated, checkoutUrl: session.url };
  }

  /**
   * Mark the Transaction behind a Stripe session COMPLETED and fan out the
   * receipt PDF + confirmation email. Idempotent: a session already COMPLETED is
   * a no-op so retried webhooks don't double-send.
   */
  static async markCompleted(stripeSessionId: string): Promise<Transaction> {
    const existing = await prisma.transaction.findUnique({
      where: { stripeSessionId },
      include: { user: true },
    });
    if (!existing) {
      throw new NotFoundError("Transaction not found for session");
    }
    if (existing.status === "COMPLETED") {
      return existing;
    }

    const transaction = await prisma.transaction.update({
      where: { id: existing.id },
      data: { status: "COMPLETED" },
    });

    const date = format(transaction.updatedAt, "PPP");
    // amount is stored in cents; divide back to a major-unit display string.
    // NOTE: this assumes a 2-decimal currency (like USD) — zero-decimal
    // currencies (e.g. JPY) would need a currency-aware formatter here.
    const amountLabel = (transaction.amount / 100).toFixed(2);

    // PDF receipt (template "receipt") — attached + emailed to the payer.
    await enqueuePdf({
      template: "receipt",
      filename: `receipt-${transaction.id}.pdf`,
      emailTo: existing.user.email,
      emailSubject: "Your receipt",
      store: true,
      data: {
        transactionId: transaction.id,
        customerName: existing.user.name,
        amount: amountLabel,
        currency: transaction.currency,
        status: transaction.status,
        date,
      },
    });

    // Confirmation email (template "transaction-confirmation").
    await enqueueEmail({
      to: existing.user.email,
      subject: "Payment confirmed",
      template: "transaction-confirmation",
      data: {
        name: existing.user.name,
        transactionId: transaction.id,
        amount: amountLabel,
        currency: transaction.currency,
        receiptUrl: transaction.receiptUrl,
        date,
      },
    });

    logger.info(`Transaction completed: ${transaction.id}`);
    return transaction;
  }

  /** List a user's transactions, newest first. */
  static async list(userId: string): Promise<Transaction[]> {
    return prisma.transaction.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
  }

  /** Fetch a single transaction by id, or null when it does not exist. */
  static async getById(id: string): Promise<Transaction | null> {
    return prisma.transaction.findUnique({ where: { id } });
  }
}

export default TransactionService;
