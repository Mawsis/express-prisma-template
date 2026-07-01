# Conventions — the vertical-slice recipe

This is the full spec for how a feature is built in this template. The `Resource`
slice under `src/` is the **source of truth**: when this doc and the code disagree,
the code wins. Prefer generating slices with the CLI (`npm run gen feature`, see
[adding-a-feature.md](./adding-a-feature.md)) over hand-writing them.

## What a "vertical slice" is

A feature is implemented across **five fixed layers**, one file per layer, named
`{feature}.{Layer}.ts`, each in its matching `src/` directory:

| Layer          | File                        | Directory            | Responsibility                                   |
| -------------- | --------------------------- | -------------------- | ------------------------------------------------ |
| **Route**      | `{feature}.Route.ts`        | `src/routes/`        | HTTP wiring + middleware chain (auth, validate)  |
| **Controller** | `{feature}.Controller.ts`   | `src/controllers/`   | Thin request orchestration; throws typed errors  |
| **Service**    | `{feature}.Service.ts`      | `src/services/`      | Business logic + Prisma access                   |
| **Validator**  | `{feature}.Validator.ts`    | `src/validators/`    | Zod schemas for body/query/params                |
| **Transform**  | `{feature}.Transform.ts`    | `src/transformers/`  | DB entity → API shape (pure function)            |

The slice's mocked test is generated at
`src/services/__tests__/{feature}.Service.test.ts` (main suite; see
[Testing](#testing)).

## Naming

These names are exact — the CLI emits them and controllers import them by these
identifiers, so a typo (e.g. `toResourceDto` instead of `resourceTransform`)
breaks compilation. When in doubt, grep the `Resource` slice.

- **Feature name**: lowerCamel, singular (`resource`, `transaction`). A two-word
  name like `blog post` becomes `blogPost` in identifiers, `blog-post` in the
  route path, `blogPosts` when pluralized for the mount.
- **Files**: `{feature}.{Layer}.ts` with the layer capitalized exactly
  (`resource.Controller.ts`, not `resource.controller.ts`). The file stem is
  **camelCase** even though the class inside is PascalCase.
- **Service class**: `export class {Feature}Service` (PascalCase: `ResourceService`),
  methods are `static async`. File is `{feature}.Service.ts` (camelCase stem).
- **Validator schemas** (exact): `create{Feature}Schema`, `update{Feature}Schema`,
  `list{Feature}QuerySchema` — note the `Query` in the list schema. Plus inferred
  types `Create{Feature}Body`, `Update{Feature}Body`, `List{Feature}Query`.
- **Transformer**: `{feature}Transform` (camelCase, e.g. `resourceTransform`) — a
  pure function `(row: {Feature}Row) => {Feature}Dto`. **Not** `to{Feature}Dto`.

## The response envelope

Every response — success **and** error — uses one shape:

```jsonc
{ "success": true,  "data": <T>,  "error": null,  "meta": { /* optional */ } }
{ "success": false, "data": null, "error": "message" }
```

Controllers send bodies **only** through the helpers installed by the envelope
middleware:

- `res.ok(data, meta?)` — success. Defaults to 200; for **201**, call
  `res.status(201)` first, then `res.ok(data)`.
- `res.fail(message, status)` — failure (rarely needed directly; prefer throwing
  a typed error and letting the error handler emit the envelope).

`meta` carries pagination, typed as `PaginationMeta { total, page, pageSize,
totalPages }` (`src/types/api.ts`). Entities are always passed through their
`Transform` before `res.ok`.

## Layer boundary: Controller vs Service

This is the one fuzzy rule, so read it carefully (rationale: ADR-0005).

- **Controllers are thin.** They orchestrate the request and respond. A **simple
  direct Prisma read** is allowed inline (zero-ceremony CRUD). **Business logic,
  and any multi-step or write operation, belongs in a Service.**
- **Services own the logic.** `export class XService { static async ... }`,
  access Prisma directly, throw typed errors.
- **Hard backstop: controllers must stay under 400 lines** (lint-enforced; CI
  fails otherwise). The rest of `src/` is capped at 800. When a controller nears
  the limit, push logic down into a service. The boundary is fuzzy; the file size
  is not.

## Error handling with `asyncHandler`

Controllers do **not** use `try/catch`. Instead:

1. Wrap every async handler in `asyncHandler(...)` (`src/utils/asyncHandler.ts`).
   It catches rejected promises and forwards them to the terminal error handler.
2. **Throw typed errors** from `src/utils/errors.ts` instead of building error
   responses:

   | Error                   | Status | Use when                                  |
   | ----------------------- | ------ | ----------------------------------------- |
   | `ValidationError(errs)` | 400    | Input fails a check (`errs: string[]`)    |
   | `AuthenticationError`   | 401    | Missing/invalid credentials               |
   | `ForbiddenError`        | 403    | Authenticated but not allowed             |
   | `NotFoundError`         | 404    | Record does not exist                     |
   | `ConflictError`         | 409    | Uniqueness / state conflict               |
   | `AppError`              | custom | Base class; carries `statusCode`          |

3. The terminal `errorHandler` middleware turns any thrown `AppError` into the
   `{ success: false, error }` envelope with the right status. Unknown errors
   become a 500 without leaking internals.

So a controller reads: `asyncHandler(async (req, res) => { ... throw new
NotFoundError(...) ... res.ok(dto) })` — no `try/catch`, no manual status codes
for errors.

## Validation

Attach `validate(schema, source?)` (`src/middlewares/validate.ts`) in the **Route**
layer, not the controller. `source` is `'body' | 'query' | 'params'` (default
`'body'`). The Zod schema lives in the **Validator** file. By the time the
controller runs, input is already parsed and typed.

## Auth & ownership (Route layer)

Compose these middlewares in the route chain:

- `authenticate` — sets `req.user { id, email, name, role }` and `req.tokenJti`.
- `requireAdmin` — ADMIN-only routes.
- `requireOwnership(model, paramName?)` — loads the record and checks
  `record.ownerId === req.user.id` (ADMIN bypasses). Works for any entity with an
  `ownerId` (e.g. `Resource`).

## Transformers

Pure functions named `{feature}Transform` (e.g. `resourceTransform`): DB entity in,
API DTO out. No side effects, no Prisma. Declare a `{Feature}Row` input interface
and a `{Feature}Dto` output interface alongside. Apply via `transform(data, fn)`
(`src/utils/transform.ts`), which handles array / single / null uniformly. Never
return a raw Prisma entity from a controller — strip internal fields (e.g.
`password`) and serialize dates (`.toISOString()`) in the transformer.

## Services

- `export class {Feature}Service { static async ... }`.
- Import and use the Prisma singleton (`src/config/prisma.ts`, default export).
- Throw typed errors on failure; never return ad-hoc error shapes.
- Keep methods focused; extract helpers as the class grows.

## Testing

- **Main suite** (`npm test`): unit/integration with a **mocked Prisma client**.
  The generated `{feature}.test.ts` imports `prismaMock` from `test/setup.ts` and
  programs return values. Fast, no DB.
- **Smoke suite** (`npm run test:smoke`): a few `*.smoke.test.ts` against a real
  Postgres for critical paths only. See ADR-0006.

## A complete slice at a glance

This is the exact shape of every layer, distilled from the real `Resource` slice.
Copy these patterns; don't invent variations.

**Route** — compose middleware, map verbs to controllers:

```ts
router.get("/", authenticate, validate(listResourceQuerySchema, "query"), listResources);
router.post("/", authenticate, validate(createResourceSchema), createResource);
router.get("/:id", authenticate, getResource);
router.patch("/:id", authenticate, requireOwnership("resource"), validate(updateResourceSchema), updateResource);
router.delete("/:id", authenticate, requireOwnership("resource"), deleteResource);
export default router;
```

**Controller** — thin, `asyncHandler`-wrapped, throws typed errors, `res.ok` only:

```ts
export const createResource = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new AuthenticationError();
  const body = req.body as CreateResourceBody;          // already validated by the Route
  const created = await ResourceService.create(req.user.id, body);
  res.status(201);                                       // 201: set status BEFORE res.ok
  return res.ok(transform(created, resourceTransform));  // always transform before enveloping
});
```

**Service** — static class, Prisma singleton, throws typed errors:

```ts
export class ResourceService {
  static async getById(id: string) {
    const found = await prisma.resource.findUnique({ where: { id } });
    if (!found) throw new NotFoundError("Resource not found");
    return found;
  }
  static async create(ownerId: string, data: CreateResourceInput) {
    return prisma.resource.create({ data: { ...data, ownerId } });
  }
}
```

**Validator** — Zod schemas + inferred types (the controller imports the types):

```ts
export const createResourceSchema = z.object({
  name: z.string().trim().min(1).max(255),
  description: z.string().trim().max(2000).optional(),
});
export type CreateResourceBody = z.infer<typeof createResourceSchema>;
```

**Transform** — pure `Row → Dto`, drops internals, serializes dates:

```ts
export const resourceTransform = (row: ResourceRow): ResourceDto => ({
  id: row.id,
  name: row.name,
  description: row.description,
  ownerId: row.ownerId,
  createdAt: row.createdAt.toISOString(),
});
```

## Common mistakes (an AI checklist)

Before finishing a slice, confirm you did **not** do any of these:

- ❌ **`try/catch` in a controller.** Wrap in `asyncHandler` and `throw` a typed
  error instead — the terminal handler builds the envelope.
- ❌ **Building an error response by hand** (`res.status(404).json(...)`). Throw
  `NotFoundError`; never hand-assemble `{ success: false }`.
- ❌ **Returning a raw Prisma row.** Always `transform(row, {feature}Transform)`
  before `res.ok`.
- ❌ **`res.ok(data); res.status(201)`** in that order. Set the status **first**.
- ❌ **Validating inside the controller.** Validation is a Route-layer
  `validate(schema, source)`; the controller receives already-parsed input.
- ❌ **`toResourceDto` / `resource.controller.ts` / `listResourceSchema`.** The
  real names are `resourceTransform`, `resource.Controller.ts`,
  `listResourceQuerySchema`. Match them exactly.
- ❌ **Manually mounting the router in `routes/index.ts`.** `gen feature`
  auto-injects at the anchors; a manual `router.use` double-mounts.
- ❌ **Writing multi-step logic or any write in the controller.** That belongs in
  the Service. Controllers may only do a *simple* read.
- ❌ **Re-instantiating `prisma` / `redis` / `env`.** Import the singletons from
  `src/config/`.

## The canonical example

Study the `Resource` slice (`src/routes/resource.Route.ts` and its siblings). It
exercises the full recipe — routing + validate + authenticate +
`requireOwnership`, a thin controller, a service with Prisma, Zod validators, a
transformer, and a mocked test. When adding a feature, generate it with the CLI
and adapt to match that example.
