import Stripe from "stripe";
import { env } from "./env";
import { AppError } from "../utils/errors";

/**
 * Stripe client — the payment battery's single SDK instance.
 *
 * STRIPE_SECRET_KEY is optional in dev (see env.ts), so the client may be null.
 * Import `getStripe()` in code that actually charges: it throws a clear AppError
 * (500) if Stripe is unconfigured rather than dereferencing null. The raw
 * (possibly-null) `stripe` is exported for callers that want to feature-detect.
 */

const apiVersion: Stripe.LatestApiVersion = "2025-02-24.acacia";

export const stripe: Stripe | null = env.STRIPE_SECRET_KEY
  ? new Stripe(env.STRIPE_SECRET_KEY, { apiVersion })
  : null;

/** Get the configured Stripe client or throw if STRIPE_SECRET_KEY is missing. */
export function getStripe(): Stripe {
  if (!stripe) {
    throw new AppError("Stripe is not configured (STRIPE_SECRET_KEY)", 500);
  }
  return stripe;
}

export default stripe;
