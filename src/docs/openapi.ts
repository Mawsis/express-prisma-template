import {
  OpenAPIRegistry,
  OpenApiGeneratorV3,
  extendZodWithOpenApi,
} from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "../validators/auth.Validator";
import {
  createResourceSchema,
  updateResourceSchema,
  listResourceQuerySchema,
} from "../validators/resource.Validator";
import { createCheckoutSchema } from "../validators/transaction.Validator";

/**
 * Generates the OpenAPI 3.0 document straight from the Zod schemas the app
 * already validates requests with (see docs/adding-a-feature.md). There is
 * deliberately no separate hand-written schema layer (e.g. swagger-jsdoc YAML
 * comments) — that would drift from the validators the moment either side
 * changes. The scaffolding CLI appends a starter registration for each new
 * feature slice at the anchor comment near the bottom of this file, so its
 * routes are documented for free the moment it's generated.
 */
extendZodWithOpenApi(z);

const registry = new OpenAPIRegistry();

registry.registerComponent("securitySchemes", "bearerAuth", {
  type: "http",
  scheme: "bearer",
  bearerFormat: "JWT",
});
registry.registerComponent("securitySchemes", "cookieAuth", {
  type: "apiKey",
  in: "cookie",
  name: "token",
});

/** Wraps a data schema in the app's one response envelope (see CLAUDE.md). */
function envelope<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({
    success: z.literal(true),
    data: dataSchema,
    error: z.null(),
    meta: z
      .object({
        pagination: z
          .object({
            total: z.number(),
            page: z.number(),
            pageSize: z.number(),
            totalPages: z.number(),
          })
          .optional(),
      })
      .optional(),
  });
}

const errorEnvelope = z.object({
  success: z.literal(false),
  data: z.null(),
  error: z.string(),
});

const userDto = z.object({
  id: z.string().uuid(),
  name: z.string(),
  email: z.string().email(),
  role: z.enum(["ADMIN", "USER"]),
});

const resourceDto = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  attachments: z.array(z.string()),
  ownerId: z.string().uuid(),
  createdAt: z.string().datetime(),
});

const transactionDto = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  resourceId: z.string().uuid().nullable(),
  amount: z.number().int().openapi({
    description: "Smallest currency unit (cents)",
    example: 1999,
  }),
  currency: z.string(),
  status: z.enum(["PENDING", "COMPLETED", "FAILED", "REFUNDED"]),
  stripeSessionId: z.string().nullable(),
  receiptUrl: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

const authResponse = envelope(
  z.object({
    accessToken: z.string(),
    refreshToken: z.string(),
    user: userDto,
  }),
);

const jsonBody = <T extends z.ZodTypeAny>(schema: T) => ({
  content: { "application/json": { schema } },
});

const errorResponses = {
  400: { description: "Validation error", content: { "application/json": { schema: errorEnvelope } } },
  401: { description: "Unauthenticated", content: { "application/json": { schema: errorEnvelope } } },
};

// ── Auth ──────────────────────────────────────────────────────────────────
registry.registerPath({
  method: "post",
  path: "/auth/register",
  description: "Create a local account and issue a token pair.",
  tags: ["Auth"],
  request: { body: jsonBody(registerSchema) },
  responses: {
    201: { description: "Registered", content: { "application/json": { schema: authResponse } } },
    ...errorResponses,
    409: { description: "Email already registered", content: { "application/json": { schema: errorEnvelope } } },
  },
});

registry.registerPath({
  method: "post",
  path: "/auth/login",
  description: "Verify credentials and issue a token pair.",
  tags: ["Auth"],
  request: { body: jsonBody(loginSchema) },
  responses: {
    200: { description: "Logged in", content: { "application/json": { schema: authResponse } } },
    ...errorResponses,
  },
});

registry.registerPath({
  method: "get",
  path: "/auth/me",
  description: "Return the authenticated user.",
  tags: ["Auth"],
  security: [{ bearerAuth: [] }, { cookieAuth: [] }],
  responses: {
    200: { description: "Current user", content: { "application/json": { schema: envelope(z.object({ user: userDto })) } } },
    ...errorResponses,
  },
});

registry.registerPath({
  method: "post",
  path: "/auth/forgot-password",
  description: "Request a password reset email (always returns a generic success).",
  tags: ["Auth"],
  request: { body: jsonBody(forgotPasswordSchema) },
  responses: {
    200: { description: "Generic acknowledgement", content: { "application/json": { schema: envelope(z.object({ message: z.string() })) } } },
    400: errorResponses[400],
  },
});

registry.registerPath({
  method: "post",
  path: "/auth/reset-password",
  description: "Reset a password using a valid, unexpired reset token.",
  tags: ["Auth"],
  request: { body: jsonBody(resetPasswordSchema) },
  responses: {
    200: { description: "Password reset", content: { "application/json": { schema: envelope(z.object({ message: z.string() })) } } },
    ...errorResponses,
  },
});

// ── Resources ─────────────────────────────────────────────────────────────
registry.registerPath({
  method: "get",
  path: "/resources",
  description: "Paginated list of resources (optional ?search=).",
  tags: ["Resources"],
  security: [{ bearerAuth: [] }, { cookieAuth: [] }],
  request: { query: listResourceQuerySchema },
  responses: {
    200: { description: "Paginated resources", content: { "application/json": { schema: envelope(z.array(resourceDto)) } } },
    ...errorResponses,
  },
});

registry.registerPath({
  method: "post",
  path: "/resources",
  description: "Create a resource owned by the caller.",
  tags: ["Resources"],
  security: [{ bearerAuth: [] }, { cookieAuth: [] }],
  request: { body: jsonBody(createResourceSchema) },
  responses: {
    201: { description: "Created", content: { "application/json": { schema: envelope(resourceDto) } } },
    ...errorResponses,
  },
});

registry.registerPath({
  method: "get",
  path: "/resources/{id}",
  description: "Fetch one resource by id.",
  tags: ["Resources"],
  security: [{ bearerAuth: [] }, { cookieAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: { description: "Resource", content: { "application/json": { schema: envelope(resourceDto) } } },
    404: { description: "Not found", content: { "application/json": { schema: errorEnvelope } } },
    ...errorResponses,
  },
});

registry.registerPath({
  method: "patch",
  path: "/resources/{id}",
  description: "Update a resource. Requires ownership (ADMIN bypasses).",
  tags: ["Resources"],
  security: [{ bearerAuth: [] }, { cookieAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: jsonBody(updateResourceSchema),
  },
  responses: {
    200: { description: "Updated", content: { "application/json": { schema: envelope(resourceDto) } } },
    403: { description: "Not the owner", content: { "application/json": { schema: errorEnvelope } } },
    ...errorResponses,
  },
});

registry.registerPath({
  method: "delete",
  path: "/resources/{id}",
  description: "Delete a resource. Requires ownership (ADMIN bypasses).",
  tags: ["Resources"],
  security: [{ bearerAuth: [] }, { cookieAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: { description: "Deleted", content: { "application/json": { schema: envelope(z.object({ id: z.string().uuid() })) } } },
    403: { description: "Not the owner", content: { "application/json": { schema: errorEnvelope } } },
    ...errorResponses,
  },
});

// ── Transactions ──────────────────────────────────────────────────────────
registry.registerPath({
  method: "get",
  path: "/transactions",
  description: "List the authenticated user's transactions, newest first.",
  tags: ["Transactions"],
  security: [{ bearerAuth: [] }, { cookieAuth: [] }],
  responses: {
    200: { description: "Transactions", content: { "application/json": { schema: envelope(z.array(transactionDto)) } } },
    ...errorResponses,
  },
});

registry.registerPath({
  method: "post",
  path: "/transactions/checkout",
  description: "Create a PENDING transaction and a Stripe Checkout Session for it.",
  tags: ["Transactions"],
  security: [{ bearerAuth: [] }, { cookieAuth: [] }],
  request: { body: jsonBody(createCheckoutSchema) },
  responses: {
    201: {
      description: "Checkout created",
      content: {
        "application/json": {
          schema: envelope(z.object({ transaction: transactionDto, checkoutUrl: z.string().url() })),
        },
      },
    },
    ...errorResponses,
  },
});

registry.registerPath({
  method: "get",
  path: "/transactions/{id}",
  description: "Fetch a transaction the caller owns (ADMIN bypasses).",
  tags: ["Transactions"],
  security: [{ bearerAuth: [] }, { cookieAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: { description: "Transaction", content: { "application/json": { schema: envelope(transactionDto) } } },
    403: { description: "Not the owner", content: { "application/json": { schema: errorEnvelope } } },
    404: { description: "Not found", content: { "application/json": { schema: errorEnvelope } } },
    ...errorResponses,
  },
});

// plop-openapi-anchor

/** Build the full OpenAPI document. Called lazily so /docs stays cheap when disabled. */
export function generateOpenApiDocument() {
  const generator = new OpenApiGeneratorV3(registry.definitions);
  return generator.generateDocument({
    openapi: "3.0.0",
    info: {
      title: "Express Prisma Template API",
      version: "1.0.0",
      description:
        "Generated from the app's own Zod validators — see docs/conventions.md.",
    },
    servers: [{ url: "/" }],
  });
}
