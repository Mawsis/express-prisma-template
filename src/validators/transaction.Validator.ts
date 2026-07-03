import { z } from "zod";

/**
 * Transaction validators. The create-checkout schema is the only user input on
 * this slice: the amount to charge, an optional currency, and an optional
 * Resource the payment is for. Everything else (userId, status, stripeSessionId)
 * is derived server-side.
 */

export const createCheckoutSchema = z.object({
  resourceId: z.string().uuid().optional(),
  amount: z
    .number()
    .int("amount must be an integer in the smallest currency unit (cents)")
    .positive("amount must be greater than 0"),
  currency: z
    .string()
    .trim()
    .toLowerCase()
    .length(3, "currency must be a 3-letter ISO code")
    .optional(),
});

export type CreateCheckoutInput = z.infer<typeof createCheckoutSchema>;
