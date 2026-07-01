# Adding a feature — the CLI-first way

Do **not** hand-write vertical slices. The scaffolding CLI (built on Plop, see
ADR-0003) emits all five layers plus a test, consistently named and wired, so the
codebase stays pattern-matchable for the next agent. This page walks the CLI.

## TL;DR

```bash
npm run gen feature <name>
```

Then implement the generated stubs, wire the route into the app router, and run
the tests. That's the whole loop.

## Step 1 — generate the slice

```bash
npm run gen feature booking
```

`gen` is `plop` (`package.json`). `feature <name>` scaffolds the canonical
five-layer [vertical slice](./conventions.md) for `<name>`:

```
src/routes/booking.Route.ts          # HTTP wiring + middleware chain
src/controllers/booking.Controller.ts # thin, asyncHandler-wrapped
src/services/booking.Service.ts       # class BookingService { static async ... }
src/validators/booking.Validator.ts   # Zod schemas
src/transformers/booking.Transform.ts # DB entity → API DTO (pure)
src/controllers/booking.test.ts        # mocked-Prisma test (main suite)
```

Names, layer suffixes, the `Service` class, the envelope usage, `asyncHandler`
wrapping, and the mocked test pattern are all filled in for you — this is exactly
why the CLI exists.

> Prefer generating a **whole feature** with `feature`. Per-layer generators exist
> for the rarer case of adding a single missing layer to an existing slice — run
> `npm run gen` with no args to see the menu.

## Step 2 — implement the stubs

Follow [conventions.md](./conventions.md) and mirror the `Resource` slice (the
source of truth):

1. **Validator** — define `create<Name>Schema` / `update<Name>Schema` /
   `list<Name>Schema` in Zod.
2. **Service** — put business logic and all writes in
   `class <Name>Service { static async ... }`, using the Prisma singleton and
   throwing typed errors from `src/utils/errors.ts`.
3. **Controller** — keep it thin: `asyncHandler`-wrapped, throw typed errors (no
   `try/catch`), respond via `res.ok(dto, meta?)` / `res.fail(...)`. Simple reads
   may hit Prisma directly; anything more goes to the service. **Stay under 400
   lines** (lint-enforced).
4. **Transform** — a pure `to<Name>Dto` that strips internal fields; apply with
   `transform(data, fn)`.
5. **Route** — compose the middleware chain: `authenticate`,
   `validate(schema, source?)`, and `requireAdmin` / `requireOwnership(model)` as
   needed, mapping HTTP verbs to controller methods.

## Step 3 — wire the route into the app

Register `booking.Route.ts` on the main app router (see how `resource.Route.ts` is
mounted). Prisma models are defined in `prisma/schema.prisma`; if your feature
needs a new model, add it there and run `npm run migrate:dev` before implementing
the service.

## Step 4 — test

```bash
npm test                 # mocked-Prisma unit/integration suite (fast)
npm run test:smoke       # optional: real-DB smoke tests for critical paths
```

The generated `booking.test.ts` imports `prismaMock` from `test/setup.ts`. Program
return values on it, assert your controller/service behavior, and grow coverage
toward the soft 80% goal (ADR-0006).

## Step 5 — verify before commit

```bash
npm run lint             # includes the 400-line controller cap / 800-line cap
npm run build            # tsc + copy templates
```

CI runs the same lint/build/test on push and PR (`.github/workflows/ci.yml`).

## Why CLI-first

Hand-written slices drift: inconsistent names, forgotten `asyncHandler`, ad-hoc
error shapes, missing tests. The generator encodes the convention once so every
feature looks the same and the next AI agent can pattern-match it. See
[conventions.md](./conventions.md) for the full recipe and
[architecture.md](./architecture.md) for where each layer sits in the request
lifecycle.
