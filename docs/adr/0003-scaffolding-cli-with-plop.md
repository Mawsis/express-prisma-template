# Ship a scaffolding CLI built on Plop

The template ships a CLI that scaffolds vertical slices — a headline `gen feature <name>` (route +
controller + service + validator + transformer + Prisma model stub, mounted into
`routes/index.ts`) plus per-layer generators (`gen route`, `gen middleware`, `gen validator`,
`gen model`). We build it on **Plop** rather than hand-rolled TS generators or copy-renaming the
example files.

## Why Plop

The hard part of scaffolding is not emitting files — it is **injection**: adding
`router.use("/x", xRoutes)` into `routes/index.ts` at an anchor without clobbering it. Plop treats
injection as a first-class action, is the de-facto Node scaffolder (so an AI can extend the
`plopfile` from training familiarity), and keeps templates as mechanical `.hbs` files in one dir —
which is exactly what both the CLI and the AI need.

## Considered options

- **Plucker from the example slice** (copy `resource.*`, rename) — rejected: the `Resource`
  example carries `ownerId`, uploads, and RBAC, so generated features would inherit bits that must
  then be stripped, recreating the maintenance it was meant to avoid.
- **Hand-rolled TS generators** — rejected: we would own the file-injection/anchoring logic, the
  most error-prone part, for no real gain.

## Consequences

- Introduces **Handlebars** (Plop's engine) alongside the existing **EJS** (used for email/PDF
  templates). Two templating syntaxes coexist; they never overlap (code-gen vs. runtime rendering).
- The CLI is wrapped behind an npm script so the interface stays `npm run gen ...`.
