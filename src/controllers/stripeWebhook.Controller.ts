import { Request, Response } from "express";
import Stripe from "stripe";
import { asyncHandler } from "../utils/asyncHandler";
import { getStripe } from "../config/stripe";
import { env } from "../config/env";
import logger from "../utils/logger";
import { TransactionService } from "../services/transaction.Service";

/**
 * Stripe webhook receiver. The signature is verified against the RAW request
 * body (a Buffer supplied by express.raw on this route) using
 * STRIPE_WEBHOOK_SECRET — do NOT let JSON body parsing touch this route, or the
 * signature check will fail (see stripeWebhook.Route.ts + the server.ts mount).
 *
 * We ACK 200 quickly on success; the heavy fan-out (PDF + email) is enqueued by
 * markCompleted, so the handler returns without waiting on those jobs.
 */
export const handleStripeWebhook = asyncHandler(
  async (req: Request, res: Response) => {
    const secret = env.STRIPE_WEBHOOK_SECRET;
    if (!secret) {
      logger.error("Stripe webhook received but STRIPE_WEBHOOK_SECRET is unset");
      return res.fail("Webhook not configured", 500);
    }

    const signature = req.headers["stripe-signature"];
    if (!signature) {
      return res.fail("Missing stripe-signature header", 400);
    }

    let event: Stripe.Event;
    try {
      event = await getStripe().webhooks.constructEventAsync(
        req.body as Buffer,
        signature,
        secret,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "invalid signature";
      logger.warn(`Stripe webhook signature verification failed: ${message}`);
      return res.fail(`Webhook Error: ${message}`, 400);
    }

    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      await TransactionService.markCompleted(session.id);
    } else {
      logger.info(`Unhandled Stripe event type: ${event.type}`);
    }

    // ACK fast so Stripe does not retry; work is already enqueued.
    return res.ok({ received: true });
  },
);
