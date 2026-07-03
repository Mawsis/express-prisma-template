// stripeWebhook.Controller imports ../config/env (via ../config/stripe), which
// Zod-validates process.env at import time.
const THIRTY_TWO = "x".repeat(32);
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = `jwt-secret-${THIRTY_TWO}`;
process.env.JWT_REFRESH_SECRET = `jwt-refresh-secret-${THIRTY_TWO}`;
process.env.SESSION_SECRET = `session-secret-${THIRTY_TWO}`;
process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/testdb";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";

import type { Request, Response } from "express";
import { handleStripeWebhook } from "../stripeWebhook.Controller";
import { TransactionService } from "../../services/transaction.Service";

// Explicit factory: auto-mocking would still execute transaction.Service's real
// top-level module code once, which imports the pdf/email queues and opens
// real Bull/ioredis connections.
jest.mock("../../services/transaction.Service", () => ({
  TransactionService: {
    createCheckout: jest.fn(),
    markCompleted: jest.fn(),
    list: jest.fn(),
    getById: jest.fn(),
  },
}));

const constructEventAsync = jest.fn();
jest.mock("../../config/stripe", () => ({
  getStripe: () => ({
    webhooks: { constructEventAsync: (...args: unknown[]) => constructEventAsync(...args) },
  }),
}));

function buildRes(): Response {
  const res: Partial<Response> = {};
  res.status = jest.fn().mockReturnValue(res);
  res.ok = jest.fn().mockReturnValue(res);
  res.fail = jest.fn().mockReturnValue(res);
  return res as Response;
}

function buildReq(headers: Record<string, string> = {}): Request {
  return {
    headers,
    body: Buffer.from("raw-body"),
  } as unknown as Request;
}

describe("handleStripeWebhook", () => {
  it("fails with 400 when the stripe-signature header is missing", async () => {
    const res = buildRes();

    await handleStripeWebhook(buildReq(), res, jest.fn());

    expect(res.fail).toHaveBeenCalledWith(
      "Missing stripe-signature header",
      400,
    );
  });

  it("fails with 400 when signature verification throws", async () => {
    constructEventAsync.mockRejectedValue(new Error("bad signature"));
    const res = buildRes();

    await handleStripeWebhook(
      buildReq({ "stripe-signature": "sig_bad" }),
      res,
      jest.fn(),
    );

    expect(res.fail).toHaveBeenCalledWith(
      expect.stringContaining("bad signature"),
      400,
    );
  });

  it("calls TransactionService.markCompleted on checkout.session.completed and ACKs", async () => {
    constructEventAsync.mockResolvedValue({
      type: "checkout.session.completed",
      data: { object: { id: "sess_123" } },
    });
    (TransactionService.markCompleted as jest.Mock).mockResolvedValue({});
    const res = buildRes();

    await handleStripeWebhook(
      buildReq({ "stripe-signature": "sig_good" }),
      res,
      jest.fn(),
    );

    expect(TransactionService.markCompleted).toHaveBeenCalledWith("sess_123");
    expect(res.ok).toHaveBeenCalledWith({ received: true });
  });

  it("ACKs without calling markCompleted for an unhandled event type", async () => {
    constructEventAsync.mockResolvedValue({
      type: "payment_intent.created",
      data: { object: {} },
    });
    const res = buildRes();

    await handleStripeWebhook(
      buildReq({ "stripe-signature": "sig_good" }),
      res,
      jest.fn(),
    );

    expect(TransactionService.markCompleted).not.toHaveBeenCalled();
    expect(res.ok).toHaveBeenCalledWith({ received: true });
  });
});
