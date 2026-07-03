import { Transaction } from "@prisma/client";

/**
 * Transaction transformer. Shapes a raw Prisma Transaction row into the public
 * API entity, dropping nothing sensitive here but normalising dates to ISO
 * strings so the envelope never leaks Date objects or raw Prisma internals.
 * Applied via transform() before enveloping.
 */

export interface TransactionEntity {
  id: string;
  userId: string;
  resourceId: string | null;
  /** Smallest currency unit (cents) — matches the Prisma column. */
  amount: number;
  currency: string;
  status: Transaction["status"];
  stripeSessionId: string | null;
  receiptUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export function transactionTransform(tx: Transaction): TransactionEntity {
  return {
    id: tx.id,
    userId: tx.userId,
    resourceId: tx.resourceId,
    amount: tx.amount,
    currency: tx.currency,
    status: tx.status,
    stripeSessionId: tx.stripeSessionId,
    receiptUrl: tx.receiptUrl,
    createdAt: tx.createdAt.toISOString(),
    updatedAt: tx.updatedAt.toISOString(),
  };
}
