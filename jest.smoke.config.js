/**
 * Smoke suite: a few real-DB tests (supertest against a real test Postgres) for
 * the critical paths only — auth login, Resource create+ownership,
 * Transaction+payment (ADR-0006). These catch the wiring/query bugs the mocked
 * main suite cannot.
 *
 * These do NOT load test/setup.ts (which mocks Prisma) — smoke tests want the
 * real client. Requires a running Postgres/Redis and a real DATABASE_URL.
 *
 * Run with: npm run test:smoke
 *
 * @type {import('ts-jest').JestConfigWithTsJest}
 */
module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",

  roots: ["<rootDir>/src", "<rootDir>/test"],

  // Only *.smoke.test.ts, wherever they live.
  testMatch: ["**/*.smoke.test.ts"],

  testPathIgnorePatterns: ["/node_modules/"],

  // Real DB round-trips are slower than mocked unit tests.
  testTimeout: 30000,
};
