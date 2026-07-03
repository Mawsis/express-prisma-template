/**
 * Main test suite: fast unit/integration tests with a mocked Prisma client.
 * No database required — test/setup.ts swaps the real client for a deep mock
 * (see ADR-0006). The real-DB smoke tests are excluded here and run via
 * `npm run test:smoke` (jest.smoke.config.js).
 *
 * @type {import('ts-jest').JestConfigWithTsJest}
 */
module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",

  // Unit/integration tests live next to code (src) and under test/.
  roots: ["<rootDir>/src", "<rootDir>/test"],
  testMatch: ["**/*.test.ts"],

  // Smoke tests hit a real Postgres — they are their own suite.
  testPathIgnorePatterns: ["/node_modules/", "\\.smoke\\.test\\.ts$"],

  // Installs the mocked Prisma client (and resets it) before each test.
  setupFilesAfterEnv: ["<rootDir>/test/setup.ts"],

  clearMocks: true,

  // 80% is the long-term goal (ADR-0006); this floor is the measured baseline
  // minus a few points of headroom, enforced in CI so coverage cannot regress
  // silently. Raise it as more of the wiring-heavy layers (routes, passport,
  // middlewares like cache/security/upload) grow tests.
  collectCoverageFrom: [
    "src/**/*.ts",
    "!src/**/*.d.ts",
    "!src/**/*.test.ts",
    "!src/**/*.smoke.test.ts",
    "!src/server.ts",
  ],
  coverageDirectory: "coverage",
  coverageThreshold: {
    global: {
      statements: 42,
      branches: 30,
      functions: 45,
      lines: 41,
    },
  },
};
