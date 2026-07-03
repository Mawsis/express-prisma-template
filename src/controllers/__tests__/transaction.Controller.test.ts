// transaction.Controller pulls in transaction.Service -> config/stripe ->
// config/env, which Zod-validates process.env at import time.
const THIRTY_TWO = "x".repeat(32);
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = `jwt-secret-${THIRTY_TWO}`;
process.env.JWT_REFRESH_SECRET = `jwt-refresh-secret-${THIRTY_TWO}`;
process.env.SESSION_SECRET = `session-secret-${THIRTY_TWO}`;
process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/testdb";

import type { Request, Response } from "express";
import { Role, TransactionStatus } from "@prisma/client";
import {
  createCheckout,
  listTransactions,
  getTransaction,
} from "../transaction.Controller";
import { TransactionService } from "../../services/transaction.Service";
import {
  AuthenticationError,
  ForbiddenError,
  NotFoundError,
} from "../../utils/errors";

// Explicit factory (not bare jest.mock(path)): auto-mocking would still execute
// transaction.Service's real top-level module code once to derive its shape,
// which imports the pdf/email queues and opens real Bull/ioredis connections.
jest.mock("../../services/transaction.Service", () => ({
  TransactionService: {
    createCheckout: jest.fn(),
    markCompleted: jest.fn(),
    list: jest.fn(),
    getById: jest.fn(),
  },
}));

const sampleTx = {
  id: "tx-1",
  userId: "user-1",
  resourceId: null,
  amount: 1999,
  currency: "usd",
  status: TransactionStatus.PENDING,
  stripeSessionId: "sess_123",
  receiptUrl: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};

function buildRes(): Response {
  const res: Partial<Response> = {};
  res.status = jest.fn().mockReturnValue(res);
  res.ok = jest.fn().mockReturnValue(res);
  res.fail = jest.fn().mockReturnValue(res);
  return res as Response;
}

describe("createCheckout", () => {
  it("throws AuthenticationError when req.user is absent", async () => {
    const req = { body: { amount: 100 }, user: undefined } as unknown as Request;
    const next = jest.fn();

    await createCheckout(req, buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
  });

  it("creates the checkout and responds 201 with the transaction + url", async () => {
    (TransactionService.createCheckout as jest.Mock).mockResolvedValue({
      transaction: sampleTx,
      checkoutUrl: "https://checkout.stripe.com/sess_123",
    });
    const req = {
      body: { amount: 1999 },
      user: { id: "user-1" },
    } as unknown as Request;
    const res = buildRes();

    await createCheckout(req, res, jest.fn());

    expect(TransactionService.createCheckout).toHaveBeenCalledWith("user-1", {
      resourceId: undefined,
      amount: 1999,
      currency: undefined,
    });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.ok).toHaveBeenCalledWith(
      expect.objectContaining({
        checkoutUrl: "https://checkout.stripe.com/sess_123",
        transaction: expect.objectContaining({ id: "tx-1" }),
      }),
    );
  });
});

describe("listTransactions", () => {
  it("throws AuthenticationError when req.user is absent", async () => {
    const req = { user: undefined } as unknown as Request;
    const next = jest.fn();

    await listTransactions(req, buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
  });

  it("responds with the caller's transformed transactions", async () => {
    (TransactionService.list as jest.Mock).mockResolvedValue([sampleTx]);
    const req = { user: { id: "user-1" } } as unknown as Request;
    const res = buildRes();

    await listTransactions(req, res, jest.fn());

    expect(TransactionService.list).toHaveBeenCalledWith("user-1");
    expect(res.ok).toHaveBeenCalledWith([
      expect.objectContaining({ id: "tx-1" }),
    ]);
  });
});

describe("getTransaction", () => {
  it("throws NotFoundError when the transaction does not exist", async () => {
    (TransactionService.getById as jest.Mock).mockResolvedValue(null);
    const req = {
      params: { id: "missing" },
      user: { id: "user-1", role: Role.USER },
    } as unknown as Request;
    const next = jest.fn();

    await getTransaction(req, buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(NotFoundError));
  });

  it("throws ForbiddenError when a non-owner, non-admin requests it", async () => {
    (TransactionService.getById as jest.Mock).mockResolvedValue(sampleTx);
    const req = {
      params: { id: "tx-1" },
      user: { id: "someone-else", role: Role.USER },
    } as unknown as Request;
    const next = jest.fn();

    await getTransaction(req, buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(ForbiddenError));
  });

  it("allows the owner to fetch their own transaction", async () => {
    (TransactionService.getById as jest.Mock).mockResolvedValue(sampleTx);
    const req = {
      params: { id: "tx-1" },
      user: { id: "user-1", role: Role.USER },
    } as unknown as Request;
    const res = buildRes();

    await getTransaction(req, res, jest.fn());

    expect(res.ok).toHaveBeenCalledWith(
      expect.objectContaining({ id: "tx-1" }),
    );
  });

  it("allows an ADMIN to bypass ownership", async () => {
    (TransactionService.getById as jest.Mock).mockResolvedValue(sampleTx);
    const req = {
      params: { id: "tx-1" },
      user: { id: "admin-1", role: Role.ADMIN },
    } as unknown as Request;
    const res = buildRes();

    await getTransaction(req, res, jest.fn());

    expect(res.ok).toHaveBeenCalledWith(
      expect.objectContaining({ id: "tx-1" }),
    );
  });
});
