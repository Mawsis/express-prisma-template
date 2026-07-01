/**
 * Behavioural tests for the terminal error middleware. We call `errorHandler` the
 * way Express does — with an error plus fake req/res/next — and assert only on the
 * status code and JSON envelope that reach the client. Error CLASSIFICATION (which
 * error maps to which status/message) is the public contract, so these tests hold
 * across any refactor that preserves it (ADR-0006).
 *
 * The middleware transitively imports src/config/env, which parses process.env at
 * import time and calls process.exit(1) if secrets are missing. We therefore seed
 * the required env vars BEFORE requiring the module under test.
 */

// --- Environment MUST be set before importing anything that loads config/env. ---
const LONG_SECRET = "x".repeat(40);
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = LONG_SECRET;
process.env.JWT_REFRESH_SECRET = LONG_SECRET;
process.env.SESSION_SECRET = LONG_SECRET;
process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/db?schema=public";

// Silence the logger so a 500's error log doesn't spam the test output. We assert
// on the HTTP response, not on logging, so replacing the transports is behaviour-neutral.
jest.mock("../../utils/logger", () => ({
  __esModule: true,
  default: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

import type { Request, Response, NextFunction } from "express";
import { Prisma } from "@prisma/client";
import { errorHandler } from "../errorHandler";
import {
  ValidationError,
  NotFoundError,
  AuthenticationError,
  AppError,
} from "../../utils/errors";

interface FakeRes {
  statusCode: number;
  status: jest.Mock;
  json: jest.Mock;
}

const makeRes = (): FakeRes => {
  const res: FakeRes = {
    statusCode: 200,
    status: jest.fn(function (this: FakeRes, code: number) {
      res.statusCode = code;
      return res;
    }),
    json: jest.fn(function (this: FakeRes) {
      return res;
    }),
  };
  return res;
};

const makeReq = (): Request =>
  ({
    originalUrl: "/api/things/1",
    method: "GET",
    user: undefined,
  }) as unknown as Request;

/** Runs the handler and returns the { status, body } that reached the client. */
const run = (err: Error) => {
  const req = makeReq();
  const res = makeRes();
  const next = jest.fn() as unknown as NextFunction;

  errorHandler(err, req, res as unknown as Response, next);

  expect(res.json).toHaveBeenCalledTimes(1);
  return {
    status: res.status.mock.calls[0][0] as number,
    body: res.json.mock.calls[0][0] as Record<string, unknown>,
  };
};

describe("errorHandler middleware", () => {
  it("maps a ValidationError to 400 with joined messages", () => {
    const { status, body } = run(new ValidationError(["a", "b"]));

    expect(status).toBe(400);
    expect(body).toEqual({ success: false, data: null, error: "a, b" });
  });

  it("maps a NotFoundError to 404 with its message", () => {
    const { status, body } = run(new NotFoundError());

    expect(status).toBe(404);
    expect(body).toEqual({ success: false, data: null, error: "Not found" });
  });

  it("maps an AuthenticationError to 401 with its message", () => {
    const { status, body } = run(new AuthenticationError());

    expect(status).toBe(401);
    expect(body).toEqual({
      success: false,
      data: null,
      error: "Unauthenticated",
    });
  });

  it("preserves a custom AppError message and status", () => {
    const { status, body } = run(new AppError("teapot", 418));

    expect(status).toBe(418);
    expect(body).toEqual({ success: false, data: null, error: "teapot" });
  });

  it("maps an unknown/plain Error to a generic 500", () => {
    const { status, body } = run(new Error("something leaky internal"));

    expect(status).toBe(500);
    // The raw message must NOT leak; a generic message is returned instead.
    expect(body).toEqual({
      success: false,
      data: null,
      error: "An unexpected error occurred",
    });
  });

  describe("Prisma known request errors", () => {
    const prismaError = (code: string) =>
      new Prisma.PrismaClientKnownRequestError("db said no", {
        code,
        clientVersion: "6.19.3",
      });

    it("maps P2002 (unique constraint) to 409", () => {
      const { status, body } = run(prismaError("P2002"));

      expect(status).toBe(409);
      expect(body).toEqual({
        success: false,
        data: null,
        error: "A record with this data already exists",
      });
    });

    it("maps P2025 (record not found) to 404", () => {
      const { status, body } = run(prismaError("P2025"));

      expect(status).toBe(404);
      expect(body).toEqual({
        success: false,
        data: null,
        error: "Record not found",
      });
    });
  });
});
