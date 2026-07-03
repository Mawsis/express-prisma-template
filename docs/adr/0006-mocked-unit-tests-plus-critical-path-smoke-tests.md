# Mocked-Prisma unit tests as the main suite, backed by a few real-DB smoke tests

The source app shipped no tests at all (only a `jest-mock-extended` setup file) while CI ran
`npm test` and passed. The template makes the main suite **unit tests with a mocked Prisma**
(fast, no DB in CI) and accepts that mocks verify call-shape, not query correctness. To cover that
gap on the paths that matter, it adds a **small set of real-DB smoke tests** (supertest against a
test Postgres) for auth login, Resource create + ownership, and Transaction + payment. The CLI
scaffolds a mocked `.test.ts` for every generated feature.

## Considered options

- **Integration tests (real DB) as the primary suite** — recommended during grilling for being the
  best executable documentation and catching real wiring bugs; rejected by the author to keep CI
  fast and DB-free. Recorded because the "controllers may query directly" decision (ADR-0005) puts
  more real behavior in Prisma calls that mocked tests cannot exercise.

## Consequences

- Query/migration/ownership-logic bugs are only caught on the handful of smoke-tested paths;
  elsewhere they can pass CI. This is a deliberate speed-vs-fidelity trade.
- CI enforces a coverage **floor** (`jest.config.js` `coverageThreshold`, set a few points below
  the measured baseline so it fails on regression without blocking on the untested wiring-heavy
  layers — routes, passport, and middlewares like cache/security/upload, which are better suited to
  smoke/e2e coverage than mocked unit tests). 80% remains the long-term goal; raise the floor as
  those layers grow tests.
