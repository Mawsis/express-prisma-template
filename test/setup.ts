/**
 * Jest setup for the MAIN suite: replace the singleton Prisma client with a deep
 * mock so unit/integration tests never touch a database (ADR-0006).
 *
 * How it works:
 *   - `jest.mock("../src/config/prisma")` intercepts the module.
 *   - The factory returns a `mockDeep<PrismaClient>()` as the DEFAULT export, so
 *     any `import prisma from "../config/prisma"` in app code receives the mock.
 *   - `beforeEach` calls `mockReset` so mocked return values / call counts do not
 *     leak between tests.
 *
 * Import `prismaMock` into a test to program return values:
 *
 *   import { prismaMock } from "../../test/setup";
 *   prismaMock.user.findUnique.mockResolvedValue({ id: "1", ... } as User);
 *
 * Only wired into jest.config.js (the mocked suite). The smoke suite
 * (jest.smoke.config.js) deliberately omits this and uses the real client.
 */
import type { PrismaClient } from "@prisma/client";
import { mockDeep, mockReset, DeepMockProxy } from "jest-mock-extended";

// Deep mock stands in for the real singleton for the whole suite.
export const prismaMock: DeepMockProxy<PrismaClient> = mockDeep<PrismaClient>();

// Replace ../src/config/prisma's default export with the mock above.
jest.mock("../src/config/prisma", () => ({
  __esModule: true,
  default: prismaMock,
}));

beforeEach(() => {
  mockReset(prismaMock);
});
