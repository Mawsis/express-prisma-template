# Copilot instructions — Express + TypeScript + Prisma template

The canonical guide is **`CLAUDE.md`** at the repo root (and `docs/conventions.md`).
Read it. The `Resource` slice under `src/` is the source of truth: when docs and code
disagree, the code wins. Key rules Copilot must follow when generating code here:

- **Add a feature with the CLI, not by hand:** `npm run gen feature <name>` emits all
  five layers, a test, and auto-mounts the route. Never hand-write a slice; never add a
  manual `router.use(...)` (the CLI already injected it — you'd double-mount).
- **Vertical slice = 5 files** named `{feature}.{Layer}.ts` (camelCase stem):
  `Route → Controller → Service → Validator → Transform`.
- **One response envelope everywhere:** success `{ success: true, data, error: null, meta? }`,
  failure `{ success: false, data: null, error }`. Controllers respond only via
  `res.ok(data, meta?)`. For errors, **throw** a typed error from `src/utils/errors.ts`
  (`NotFoundError`, `AuthenticationError`, `ForbiddenError`, `ConflictError`,
  `ValidationError`) — never assemble error JSON by hand.
- **Thin controllers:** wrap handlers in `asyncHandler` (no `try/catch`), throw typed
  errors, and `transform(row, {feature}Transform)` before `res.ok`. Business logic and
  every write belong in `class {Feature}Service { static async ... }`. Controllers must
  stay under 400 lines (lint-enforced).
- **Import singletons** `prisma`, `redis`, `env` from `src/config/`; never re-create them.
- **Exact identifiers:** `resourceTransform` (not `toResourceDto`),
  `listResourceQuerySchema` (not `listResourceSchema`), `resource.Controller.ts`
  (not `resource.controller.ts`).
- **Validation lives in the Route layer** via `validate(schema, source?)`, not in the
  controller — the controller receives already-parsed input.

Before finishing any change: `npm run lint && npm test && npm run build` must pass.
