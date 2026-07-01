import { Request, Response, CookieOptions } from "express";
import { addMinutes } from "date-fns";
import { Role } from "@prisma/client";
import prisma from "../config/prisma";
import { env } from "../config/env";
import { TokenService } from "../services/token.Service";
import { enqueueEmail } from "../queues/email.queue";
import {
  hashPassword,
  verifyPassword,
  generateResetToken,
  hashResetToken,
} from "../utils/password";
import { asyncHandler } from "../utils/asyncHandler";
import { transform } from "../utils/transform";
import { userTransform } from "../transformers/user.Transform";
import {
  AuthenticationError,
  ConflictError,
  ValidationError,
} from "../utils/errors";

/**
 * Auth controller — thin, asyncHandler-wrapped handlers that throw typed errors
 * and respond only via res.ok / res.fail (the envelope). Login issues a token
 * pair through TokenService and supports BOTH clients at once: the access token
 * is set as an httpOnly `token` cookie (web) AND returned in the JSON body
 * alongside the refresh token (mobile). Password reset stores only the sha256
 * hash of the token; the plaintext is emailed.
 */

/** Minutes a password-reset token stays valid. */
const RESET_TOKEN_TTL_MINUTES = 60;

/**
 * Cookie flags for the access-token cookie. `secure` only in production so local
 * http dev still receives it; `sameSite: "none"` in production to allow the
 * SPA on a different origin (requires secure), "lax" otherwise.
 */
function accessCookieOptions(): CookieOptions {
  const isProd = env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    path: "/",
    maxAge: TokenService.ttlSeconds(env.ACCESS_TOKEN_TTL) * 1000,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
}

/** Set the httpOnly access-token cookie so browsers auth via cookie. */
function setTokenCookie(res: Response, accessToken: string): void {
  res.cookie("token", accessToken, accessCookieOptions());
}

/** Clear the access-token cookie (must mirror the set options minus maxAge). */
function clearTokenCookie(res: Response): void {
  const { maxAge: _maxAge, ...options } = accessCookieOptions();
  res.clearCookie("token", options);
}

/** POST /register — create a local account, issue tokens, return the pair + user. */
export const register = asyncHandler(async (req: Request, res: Response) => {
  const { name, email, password } = req.body as {
    name: string;
    email: string;
    password: string;
  };

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw new ConflictError("Email is already registered");

  const user = await prisma.user.create({
    data: {
      name,
      email,
      password: await hashPassword(password),
      role: Role.USER,
    },
  });

  const { accessToken, refreshToken } = await TokenService.issue(user.id);
  setTokenCookie(res, accessToken);

  res.status(201).ok({
    accessToken,
    refreshToken,
    user: transform(user, userTransform),
  });
});

/** POST /login — verify credentials, issue tokens, set cookie + return pair. */
export const login = asyncHandler(async (req: Request, res: Response) => {
  const { email, password } = req.body as { email: string; password: string };

  const user = await prisma.user.findUnique({ where: { email } });
  // Same error whether the user is missing or the password is wrong (no user
  // enumeration). OAuth-only users have no password and cannot log in locally.
  if (!user || !user.password) {
    throw new AuthenticationError("Invalid email or password");
  }

  const ok = await verifyPassword(password, user.password);
  if (!ok) throw new AuthenticationError("Invalid email or password");

  const { accessToken, refreshToken } = await TokenService.issue(user.id);
  setTokenCookie(res, accessToken);

  res.ok({
    accessToken,
    refreshToken,
    user: transform(user, userTransform),
  });
});

/** POST /refresh — rotate the pair from body.refreshToken or the refresh cookie. */
export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const bodyToken = (req.body as { refreshToken?: string })?.refreshToken;
  const cookieToken = req.cookies?.refreshToken as string | undefined;
  const refreshToken = bodyToken ?? cookieToken;

  if (!refreshToken) {
    throw new AuthenticationError("Refresh token not provided");
  }

  const pair = await TokenService.refresh(refreshToken);
  setTokenCookie(res, pair.accessToken);

  res.ok({
    accessToken: pair.accessToken,
    refreshToken: pair.refreshToken,
  });
});

/** POST /logout — revoke the current access jti and clear the cookie. */
export const logout = asyncHandler(async (req: Request, res: Response) => {
  if (req.user && req.tokenJti) {
    await TokenService.revoke(req.user.id, req.tokenJti);
  }
  clearTokenCookie(res);
  res.ok({ message: "Logged out" });
});

/** GET /me — return the authenticated user (already shaped on req.user). */
export const me = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new AuthenticationError();
  res.ok({ user: transform(req.user, userTransform) });
});

/**
 * POST /forgot-password — always returns a generic success (no user
 * enumeration). If the email maps to a local user, store a hashed reset token +
 * expiry and enqueue the reset email with a CLIENT_URL-based reset link.
 */
export const forgotPassword = asyncHandler(
  async (req: Request, res: Response) => {
    const { email } = req.body as { email: string };
    const generic = {
      message:
        "If an account exists for that email, a reset link has been sent.",
    };

    const user = await prisma.user.findUnique({ where: { email } });
    // Only local (password) accounts can reset; OAuth users have no password.
    if (!user || !user.password) {
      return res.ok(generic);
    }

    const { token, hashed } = generateResetToken();
    await prisma.user.update({
      where: { id: user.id },
      data: {
        resetToken: hashed,
        resetTokenExpiry: addMinutes(new Date(), RESET_TOKEN_TTL_MINUTES),
      },
    });

    const resetUrl = `${env.CLIENT_URL}/reset-password?token=${token}`;
    await enqueueEmail({
      to: user.email,
      subject: "Reset your password",
      template: "password-reset",
      data: {
        name: user.name,
        resetUrl,
        expiresInMinutes: RESET_TOKEN_TTL_MINUTES,
      },
    });

    res.ok(generic);
  },
);

/**
 * POST /reset-password — verify the hashed token is present and unexpired, set
 * the new hashed password, clear the reset fields, and revoke every active
 * session so old tokens can't outlive the password change.
 */
export const resetPassword = asyncHandler(
  async (req: Request, res: Response) => {
    const { token, password } = req.body as { token: string; password: string };
    const hashed = hashResetToken(token);

    const user = await prisma.user.findFirst({
      where: {
        resetToken: hashed,
        resetTokenExpiry: { gt: new Date() },
      },
    });
    if (!user) {
      throw new ValidationError(["Reset token is invalid or has expired"]);
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        password: await hashPassword(password),
        resetToken: null,
        resetTokenExpiry: null,
      },
    });

    await TokenService.revokeAllForUser(user.id);
    clearTokenCookie(res);

    res.ok({ message: "Password has been reset. Please log in again." });
  },
);

/**
 * GET /google/callback — passport has attached the upserted User to req.user by
 * this point. Issue our own token pair, set the cookie, and redirect the browser
 * back to the client, carrying the tokens in the fragment for the SPA to store.
 */
export const googleCallback = asyncHandler(
  async (req: Request, res: Response) => {
    // passport populates req.user with the upserted user (id present).
    if (!req.user?.id) {
      return res.redirect(`${env.CLIENT_URL}/login?error=oauth_failed`);
    }

    const { accessToken, refreshToken } = await TokenService.issue(
      req.user.id,
    );
    setTokenCookie(res, accessToken);

    const params = new URLSearchParams({ accessToken, refreshToken });
    res.redirect(`${env.CLIENT_URL}/oauth/callback#${params.toString()}`);
  },
);
