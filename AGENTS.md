# AGENTS.md — orientation for AI agents (and humans)

> Thin pointer file. It orients you in one screen, then links into `docs/`.
> Duplicated verbatim as `CLAUDE.md` (Claude-specific tooling looks for that
> filename) — a symlink doesn't render as markdown on GitHub, so this is a
> real copy. **Keep the two in sync**; if you edit one, edit the other. Read
> this before generating code, then read `docs/conventions.md`.

This is an **AI-navigable, batteries-included Express + TypeScript + Prisma
backend template**. Its whole point is predictability: every feature is a
**vertical slice** of the same five files, so you pattern-match instead of
inventing structure. Decisions and domain language live in `CONTEXT.md` and
`docs/adr/`; the how-to lives in `docs/`.

## Before you write code (pre-flight)

1. **Adding a feature? Run `npm run gen feature <name>` — do not hand-write it.**
   The CLI emits all five layers, a test, and auto-mounts the route.
2. **Mirror the `Resource` slice.** It is the source of truth; when this doc and
   the code disagree, the code wins. `grep` it for exact names.
3. **Never build a response by hand.** `res.ok(data)` / throw a typed error.
4. **Never re-instantiate `prisma`, `redis`, or `env`** — import the singletons
   from `src/config/`.
5. **Before you finish:** `npm run lint && npm test && npm run build` must pass.
   Lint enforces the 400-line controller cap; a red build is not done.

## The vertical-slice recipe (in one paragraph)

A feature is implemented across five fixed layers, one file per layer named
`{feature}.{Layer}.ts`, in the matching `src/` directory:
`{feature}.Route.ts` (HTTP wiring + middleware chain) →
`{feature}.Controller.ts` (thin request orchestration) →
`{feature}.Service.ts` (business logic + Prisma) →
`{feature}.Validator.ts` (Zod schemas) →
`{feature}.Transform.ts` (DB entity → API shape). The `Resource` slice is the
canonical worked example — copy it. Full recipe: **`docs/conventions.md`**.

## Do NOT hand-write slices — use the CLI

```bash
npm run gen feature <name>
```

This scaffolds all five layers plus a mocked `.test.ts`, consistently named and
wired. Hand-writing slices drifts from the convention and defeats the template.
Walkthrough: **`docs/adding-a-feature.md`**.

## Response envelope (every response, success and error)

```jsonc
{ "success": true,  "data": <T>,  "error": null,  "meta": { /* optional */ } }
{ "success": false, "data": null, "error": "message" }
```

Controllers respond ONLY via `res.ok(data, meta?)` / `res.fail(msg, status)`
(installed by the envelope middleware). For 201, call `res.status(201)` before
`res.ok(data)`. Entities pass through their `Transform` first. `meta` carries
pagination: `{ total, page, pageSize, totalPages }`.

## Controller/Service boundary (and the 400-line cap)

- **Controllers are thin**: wrapped in `asyncHandler`, they orchestrate the
  request, **throw typed errors** (from `src/utils/errors.ts`) instead of
  `try/catch`, and respond via `res.ok`/`res.fail`. A simple direct Prisma
  **read** is allowed; **business logic and any multi-step / write operation
  belongs in a Service**.
- **Services** are `export class XService { static async ... }`, access Prisma
  directly, and throw typed errors.
- **Hard cap: controllers must stay under 400 lines** (lint-enforced, CI fails
  otherwise). When a controller nears the limit, push logic down into a service.
  Rationale: ADR-0005.

## Where to look next

- **`docs/conventions.md`** — the full vertical-slice recipe, naming, envelope,
  layer boundary, error handling with `asyncHandler`. The `Resource` slice is the
  source of truth.
- **`docs/adding-a-feature.md`** — CLI-first walkthrough of `npm run gen feature`.
- **`docs/architecture.md`** — module map (config, batteries, slices) and the
  request lifecycle.
- **`CONTEXT.md`** + **`docs/adr/`** — the decisions and domain language behind
  all of the above (human/decision-facing).
