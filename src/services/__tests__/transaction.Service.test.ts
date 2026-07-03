import { TransactionStatus } from "@prisma/client";
import { prismaMock } from "../../../test/setup";
import { NotFoundError } from "../../utils/errors";

// transaction.Service imports ../config/env, which Zod-validates process.env at
// import time — these must be set before the service module is pulled in below.
const THIRTY_TWO = "x".repeat(32);
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = `jwt-secret-${THIRTY_TWO}`;
process.env.JWT_REFRESH_SECRET = `jwt-refresh-secret-${THIRTY_TWO}`;
process.env.SESSION_SECRET = `session-secret-${THIRTY_TWO}`;
process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/testdb";

// Stripe, and the queue enqueue functions, are mocked so the service is tested
// in isolation from the network and Bull/Redis.
const createCheckoutSession = jest.fn();
jest.mock("../../config/stripe", () => ({
  getStripe: () => ({
    checkout: { sessions: { create: (...args: unknown[]) => createCheckoutSession(...args) } },
  }),
}));

const enqueuePdf = jest.fn();
jest.mock("../../queues/pdf.queue", () => ({
  enqueuePdf: (...args: unknown[]) => enqueuePdf(...args),
}));

const enqueueEmail = jest.fn();
jest.mock("../../queues/email.queue", () => ({
  enqueueEmail: (...args: unknown[]) => enqueueEmail(...args),
}));

// Imported AFTER the mocks above so TransactionService picks up the mocked deps.
import { TransactionService } from "../transaction.Service";

const baseTransaction = {
  id: "tx-1",
  userId: "user-1",
  resourceId: null,
  amount: 1999,
  currency: "usd",
  status: TransactionStatus.PENDING,
  stripeSessionId: null,
  receiptUrl: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};

describe("TransactionService.createCheckout", () => {
  it("creates a PENDING transaction and returns the Stripe checkout URL", async () => {
    prismaMock.transaction.create.mockResolvedValue(baseTransaction);
    prismaMock.transaction.update.mockResolvedValue({
      ...baseTransaction,
      stripeSessionId: "sess_123",
    });
    createCheckoutSession.mockResolvedValue({
      id: "sess_123",
      url: "https://checkout.stripe.com/sess_123",
    });

    const result = await TransactionService.createCheckout("user-1", {
      amount: 1999,
    });

    expect(result.checkoutUrl).toBe("https://checkout.stripe.com/sess_123");
    expect(prismaMock.transaction.create).toHaveBeenCalledWith({
      data: { userId: "user-1", resourceId: null, amount: 1999, currency: "usd" },
    });
  });

  it("passes the amount through unchanged as the Stripe unit_amount (integer cents)", async () => {
    prismaMock.transaction.create.mockResolvedValue(baseTransaction);
    prismaMock.transaction.update.mockResolvedValue(baseTransaction);
    createCheckoutSession.mockResolvedValue({
      id: "sess_123",
      url: "https://checkout.stripe.com/sess_123",
    });

    await TransactionService.createCheckout("user-1", { amount: 2500 });

    expect(createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [
          expect.objectContaining({
            price_data: expect.objectContaining({ unit_amount: 2500 }),
          }),
        ],
      }),
    );
  });

  it("throws NotFoundError when resourceId is given but the resource does not exist", async () => {
    prismaMock.resource.findUnique.mockResolvedValue(null);

    await expect(
      TransactionService.createCheckout("user-1", {
        amount: 100,
        resourceId: "missing-resource",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(prismaMock.transaction.create).not.toHaveBeenCalled();
  });

  it("throws when Stripe returns no checkout URL", async () => {
    prismaMock.transaction.create.mockResolvedValue(baseTransaction);
    createCheckoutSession.mockResolvedValue({ id: "sess_123", url: null });

    await expect(
      TransactionService.createCheckout("user-1", { amount: 100 }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("TransactionService.markCompleted", () => {
  it("flips the transaction to COMPLETED and enqueues the receipt PDF + confirmation email", async () => {
    const pending = {
      ...baseTransaction,
      stripeSessionId: "sess_123",
      user: { id: "user-1", name: "Ada", email: "ada@example.com" },
    };
    prismaMock.transaction.findUnique.mockResolvedValue(pending as never);
    prismaMock.transaction.update.mockResolvedValue({
      ...baseTransaction,
      stripeSessionId: "sess_123",
      status: TransactionStatus.COMPLETED,
    });

    const result = await TransactionService.markCompleted("sess_123");

    expect(result.status).toBe(TransactionStatus.COMPLETED);
    expect(enqueuePdf).toHaveBeenCalledTimes(1);
    expect(enqueueEmail).toHaveBeenCalledTimes(1);
  });

  it("throws NotFoundError when no transaction matches the session", async () => {
    prismaMock.transaction.findUnique.mockResolvedValue(null);

    await expect(
      TransactionService.markCompleted("unknown-session"),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("is idempotent: a transaction already COMPLETED is a no-op (no duplicate fan-out)", async () => {
    const completed = {
      ...baseTransaction,
      status: TransactionStatus.COMPLETED,
      user: { id: "user-1", name: "Ada", email: "ada@example.com" },
    };
    prismaMock.transaction.findUnique.mockResolvedValue(completed as never);

    const result = await TransactionService.markCompleted("sess_123");

    expect(result.status).toBe(TransactionStatus.COMPLETED);
    expect(prismaMock.transaction.update).not.toHaveBeenCalled();
    expect(enqueuePdf).not.toHaveBeenCalled();
    expect(enqueueEmail).not.toHaveBeenCalled();
  });
});

describe("TransactionService.list", () => {
  it("returns a user's transactions, newest first", async () => {
    prismaMock.transaction.findMany.mockResolvedValue([baseTransaction]);

    const result = await TransactionService.list("user-1");

    expect(result).toEqual([baseTransaction]);
    expect(prismaMock.transaction.findMany).toHaveBeenCalledWith({
      where: { userId: "user-1" },
      orderBy: { createdAt: "desc" },
    });
  });
});

describe("TransactionService.getById", () => {
  it("returns the transaction when found", async () => {
    prismaMock.transaction.findUnique.mockResolvedValue(baseTransaction);

    const result = await TransactionService.getById("tx-1");

    expect(result).toEqual(baseTransaction);
  });

  it("returns null when not found", async () => {
    prismaMock.transaction.findUnique.mockResolvedValue(null);

    const result = await TransactionService.getById("missing");

    expect(result).toBeNull();
  });
});
