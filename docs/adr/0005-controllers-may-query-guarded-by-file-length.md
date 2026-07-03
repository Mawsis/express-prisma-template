# Controllers may do simple queries; file-length lint prevents source-app-style bloat

The source app let business logic and Prisma calls accumulate in controllers, producing a
3080-line `booking.Controller.ts` and 2462-line `parking.Controller.ts` — because its de-facto
rule ("simple query in the controller is fine, complex logic in services") has no mechanical
definition of "simple." We keep that same permissive boundary (controllers **may** do simple
direct Prisma reads; logic/writes go to services) for zero-ceremony CRUD, and instead of the
strict "no Prisma in controllers" rule, we backstop it with a **hard max-file-length lint that
fails CI** (~200–400 lines typical, 800 hard max, per global coding-style). The boundary stays
fuzzy; the file size does not.

## Considered options

- **Strict thin-controller rule** (no Prisma in controllers; every read goes through a
  pass-through service method the CLI generates) — recommended during grilling and rejected by the
  author in favor of less CRUD boilerplate. Recorded here because a future reader will see the
  bloat the source app suffered and wonder why the strict rule was not adopted.

## Consequences

- The file-length lint is load-bearing: without it, this boundary reproduces the source app's bloat.
- When a controller approaches the limit, the fix is to extract logic into its service.
