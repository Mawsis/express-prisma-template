import express, { Router } from "express";
import { handleStripeWebhook } from "../controllers/stripeWebhook.Controller";

/**
 * Stripe webhook route.
 *
 * IMPORTANT: this router MUST be mounted BEFORE the global express.json() body
 * parser in server.ts. Stripe signature verification needs the RAW request body,
 * so this route installs `express.raw({ type: "application/json" })` locally and
 * `req.body` arrives as a Buffer. If JSON parsing runs first, the raw bytes are
 * lost and constructEvent() fails. No `authenticate` here — the signature IS the
 * authentication.
 */
const router = Router();

router.post(
  "/",
  express.raw({ type: "application/json" }),
  handleStripeWebhook,
);

export default router;
