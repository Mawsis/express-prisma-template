import { z } from "zod";

/**
 * Resource validators — Zod schemas fed to the validate() middleware.
 * `validate(schema, source)` replaces req[source] with the parsed value, so the
 * inferred *Body / *Query types below are what controllers actually receive.
 *
 * This is the canonical validator slice; the CLI (plop) mirrors these shapes.
 */

export const createResourceSchema = z.object({
  name: z.string().trim().min(1, "name is required").max(255),
  description: z.string().trim().max(2000).optional(),
});

/**
 * Partial update — every field optional — but at least one must be present so a
 * PATCH with an empty body is rejected rather than silently doing nothing.
 */
export const updateResourceSchema = createResourceSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

/**
 * List query. `page`/`pageSize` are coerced from their string query params and
 * defaulted; `search` is an optional free-text filter over name/description.
 */
export const listResourceQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().trim().min(1).max(255).optional(),
});

export type CreateResourceBody = z.infer<typeof createResourceSchema>;
export type UpdateResourceBody = z.infer<typeof updateResourceSchema>;
export type ListResourceQuery = z.infer<typeof listResourceQuerySchema>;
