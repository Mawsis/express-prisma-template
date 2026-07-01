/**
 * Behavioral tests for the authorization middlewares (src/middlewares/authorize.ts).
 *
 * These verify the CONTRACT of `requireAdmin` and `requireOwnership` through their
 * public (req, res, next) interface: which requests are allowed through (next() with
 * no argument) and which are rejected (next(err) with a specific error type). We assert
 * on the ERROR TYPE handed to next(), never on internal wiring, so the tests survive any
 * refactor that keeps that behavior constant (ADR-0006).
 */

// Env must be present before the module chain (which transitively touches config/env
// via the Prisma singleton) is imported. Real Prisma is mocked by test/setup, but we
// set these defensively so importing authorize.ts can never fail on env validation.
process.env.JWT_SECRET =
  process.env.JWT_SECRET ?? "test-jwt-secret-at-least-32-characters-long";
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ??
  "test-jwt-refresh-secret-at-least-32-characters-long";
process.env.SESSION_SECRET =
  process.env.SESSION_SECRET ??
  "test-session-secret-at-least-32-characters-long";
process.env.DATABASE_URL =
  process.env.DATABASE_URL ?? "postgresql://user:pass@localhost:5432/testdb";

import type { Request, Response, NextFunction } from "express";
import { Role } from "@prisma/client";
import { prismaMock } from "../../../test/setup";
import { requireAdmin, requireOwnership } from "../authorize";
import {
  AuthenticationError,
  ForbiddenError,
  NotFoundError,
} from "../../utils/errors";

type AuthUser = Express.AuthUser;

const adminUser: AuthUser = {
  id: "admin-1",
  email: "admin@example.com",
  name: "Admin",
  role: Role.ADMIN,
};

const regularUser: AuthUser = {
  id: "user-1",
  email: "user@example.com",
  name: "User",
  role: Role.USER,
};

/** Build a fake Express request with the given (optional) user and params. */
function buildReq(
  user?: AuthUser,
  params: Record<string, string> = {},
): Request {
  return { user, params } as unknown as Request;
}

/** A throwaway Response — these middlewares never touch it. */
function buildRes(): Response {
  return {} as unknown as Response;
}

describe("requireAdmin", () => {
  it("calls next() with no error for an ADMIN user", () => {
    const req = buildReq(adminUser);
    const next = jest.fn() as unknown as NextFunction;

    requireAdmin(req, buildRes(), next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
  });

  it("passes a ForbiddenError to next() for a non-admin (USER) user", () => {
    const req = buildReq(regularUser);
    const next = jest.fn() as unknown as NextFunction;

    requireAdmin(req, buildRes(), next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(expect.any(ForbiddenError));
  });

  it("passes an AuthenticationError to next() when there is no user", () => {
    const req = buildReq(undefined);
    const next = jest.fn() as unknown as NextFunction;

    requireAdmin(req, buildRes(), next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
  });
});

describe("requireOwnership", () => {
  const middleware = requireOwnership("resource");

  it("calls next() with no error when the user owns the record", async () => {
    const req = buildReq(regularUser, { id: "res-1" });
    const next = jest.fn() as unknown as NextFunction;
    prismaMock.resource.findUnique.mockResolvedValue({
      ownerId: regularUser.id,
    } as never);

    await middleware(req, buildRes(), next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
  });

  it("passes a ForbiddenError to next() when the user does not own the record", async () => {
    const req = buildReq(regularUser, { id: "res-1" });
    const next = jest.fn() as unknown as NextFunction;
    prismaMock.resource.findUnique.mockResolvedValue({
      ownerId: "someone-else",
    } as never);

    await middleware(req, buildRes(), next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(expect.any(ForbiddenError));
  });

  it("lets an ADMIN through even when they are not the owner", async () => {
    const req = buildReq(adminUser, { id: "res-1" });
    const next = jest.fn() as unknown as NextFunction;
    prismaMock.resource.findUnique.mockResolvedValue({
      ownerId: "someone-else",
    } as never);

    await middleware(req, buildRes(), next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
  });

  it("passes a NotFoundError to next() when the record does not exist", async () => {
    const req = buildReq(regularUser, { id: "missing" });
    const next = jest.fn() as unknown as NextFunction;
    prismaMock.resource.findUnique.mockResolvedValue(null as never);

    await middleware(req, buildRes(), next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(expect.any(NotFoundError));
  });

  it("passes an AuthenticationError to next() when there is no user", async () => {
    const req = buildReq(undefined, { id: "res-1" });
    const next = jest.fn() as unknown as NextFunction;

    await middleware(req, buildRes(), next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
  });

  it("passes a NotFoundError to next() when the id param is missing", async () => {
    const req = buildReq(regularUser, {});
    const next = jest.fn() as unknown as NextFunction;

    await middleware(req, buildRes(), next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(expect.any(NotFoundError));
  });

  it("honors a custom paramName when loading the record", async () => {
    const mw = requireOwnership("resource", "resourceId");
    const req = buildReq(regularUser, { resourceId: "res-9" });
    const next = jest.fn() as unknown as NextFunction;
    prismaMock.resource.findUnique.mockResolvedValue({
      ownerId: regularUser.id,
    } as never);

    await mw(req, buildRes(), next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
  });
});
