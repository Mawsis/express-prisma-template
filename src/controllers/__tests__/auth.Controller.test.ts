// auth.Controller imports ../config/env transitively via TokenService.
const THIRTY_TWO = "x".repeat(32);
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = `jwt-secret-${THIRTY_TWO}`;
process.env.JWT_REFRESH_SECRET = `jwt-refresh-secret-${THIRTY_TWO}`;
process.env.SESSION_SECRET = `session-secret-${THIRTY_TWO}`;
process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/testdb";

import type { Request, Response } from "express";
import { Role } from "@prisma/client";
import { prismaMock } from "../../../test/setup";
import { register, login, me, logout } from "../auth.Controller";
import { TokenService } from "../../services/token.Service";
import { verifyPassword, hashPassword } from "../../utils/password";
import { AuthenticationError, ConflictError } from "../../utils/errors";

// Explicit factory (not bare jest.mock(path)): auto-mocking would still execute
// token.Service's real top-level module code once to derive its shape, which
// imports ../config/redis and opens a real ioredis connection.
jest.mock("../../services/token.Service", () => ({
  TokenService: {
    issue: jest.fn(),
    ttlSeconds: jest.fn(),
    revoke: jest.fn(),
    revokeAllForUser: jest.fn(),
  },
}));
jest.mock("../../utils/password");
jest.mock("../../queues/email.queue", () => ({
  enqueueEmail: jest.fn().mockResolvedValue(undefined),
}));

const userRow = {
  id: "user-1",
  name: "Ada",
  email: "ada@example.com",
  password: "hashed-password",
  role: Role.USER,
};

function buildRes(): Response {
  const res: Partial<Response> = {};
  res.status = jest.fn().mockReturnValue(res);
  res.ok = jest.fn().mockReturnValue(res);
  res.fail = jest.fn().mockReturnValue(res);
  res.cookie = jest.fn().mockReturnValue(res);
  res.clearCookie = jest.fn().mockReturnValue(res);
  res.redirect = jest.fn().mockReturnValue(res);
  return res as Response;
}

beforeEach(() => {
  (TokenService.issue as jest.Mock).mockResolvedValue({
    accessToken: "access-token",
    refreshToken: "refresh-token",
  });
  (TokenService.ttlSeconds as jest.Mock).mockReturnValue(900);
});

describe("register", () => {
  it("throws ConflictError when the email is already registered", async () => {
    prismaMock.user.findUnique.mockResolvedValue(userRow as never);
    const req = {
      body: { name: "Ada", email: "ada@example.com", password: "supersecret" },
    } as unknown as Request;
    const next = jest.fn();

    await register(req, buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(ConflictError));
  });

  it("creates the user, issues tokens, sets the cookie, and responds 201", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    prismaMock.user.create.mockResolvedValue(userRow as never);
    (hashPassword as jest.Mock).mockResolvedValue("hashed-password");
    const req = {
      body: { name: "Ada", email: "ada@example.com", password: "supersecret" },
    } as unknown as Request;
    const res = buildRes();

    await register(req, res, jest.fn());

    expect(res.cookie).toHaveBeenCalledWith("token", "access-token", expect.any(Object));
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.ok).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: "access-token",
        refreshToken: "refresh-token",
        user: expect.objectContaining({ email: "ada@example.com" }),
      }),
    );
  });
});

describe("login", () => {
  it("throws AuthenticationError when the user does not exist", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const req = {
      body: { email: "nobody@example.com", password: "x" },
    } as unknown as Request;
    const next = jest.fn();

    await login(req, buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
  });

  it("throws AuthenticationError for an OAuth-only user (no password)", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      ...userRow,
      password: null,
    } as never);
    const req = {
      body: { email: "ada@example.com", password: "x" },
    } as unknown as Request;
    const next = jest.fn();

    await login(req, buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
  });

  it("throws AuthenticationError when the password is wrong", async () => {
    prismaMock.user.findUnique.mockResolvedValue(userRow as never);
    (verifyPassword as jest.Mock).mockResolvedValue(false);
    const req = {
      body: { email: "ada@example.com", password: "wrong" },
    } as unknown as Request;
    const next = jest.fn();

    await login(req, buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
  });

  it("issues tokens and responds on valid credentials", async () => {
    prismaMock.user.findUnique.mockResolvedValue(userRow as never);
    (verifyPassword as jest.Mock).mockResolvedValue(true);
    const req = {
      body: { email: "ada@example.com", password: "supersecret" },
    } as unknown as Request;
    const res = buildRes();

    await login(req, res, jest.fn());

    expect(res.ok).toHaveBeenCalledWith(
      expect.objectContaining({ accessToken: "access-token" }),
    );
  });
});

describe("me", () => {
  it("throws AuthenticationError when req.user is absent", async () => {
    const req = { user: undefined } as unknown as Request;
    const next = jest.fn();

    await me(req, buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
  });

  it("responds with the transformed authenticated user", async () => {
    const req = { user: userRow } as unknown as Request;
    const res = buildRes();

    await me(req, res, jest.fn());

    expect(res.ok).toHaveBeenCalledWith({
      user: expect.objectContaining({ email: "ada@example.com" }),
    });
  });
});

describe("logout", () => {
  it("revokes the token and clears the cookie when authenticated", async () => {
    (TokenService.revoke as jest.Mock).mockResolvedValue(undefined);
    const req = {
      user: userRow,
      tokenJti: "jti-1",
    } as unknown as Request;
    const res = buildRes();

    await logout(req, res, jest.fn());

    expect(TokenService.revoke).toHaveBeenCalledWith("user-1", "jti-1");
    expect(res.clearCookie).toHaveBeenCalled();
    expect(res.ok).toHaveBeenCalledWith({ message: "Logged out" });
  });

  it("clears the cookie without revoking when unauthenticated", async () => {
    const req = { user: undefined, tokenJti: undefined } as unknown as Request;
    const res = buildRes();

    await logout(req, res, jest.fn());

    expect(TokenService.revoke).not.toHaveBeenCalled();
    expect(res.ok).toHaveBeenCalledWith({ message: "Logged out" });
  });
});
