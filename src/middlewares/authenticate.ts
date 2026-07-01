import { Request, Response, NextFunction } from "express";
import prisma from "../config/prisma";
import { TokenService } from "../services/token.Service";
import { AuthenticationError } from "../utils/errors";

/**
 * Populate req.user from a valid access token. Token source priority:
 *   1. Authorization: Bearer <token>   (mobile)
 *   2. `token` httpOnly cookie          (web)
 *
 * Throws AuthenticationError (401) on any failure; the error handler renders it.
 */
export const authenticate = async (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  try {
    let token: string | undefined;
    const header = req.headers.authorization;
    if (header?.startsWith("Bearer ")) token = header.slice(7);
    if (!token) token = req.cookies?.token;
    if (!token) throw new AuthenticationError("Token not found");

    const { userId, jti } = await TokenService.verifyAccess(token);

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, role: true },
    });
    if (!user) throw new AuthenticationError("User not found");

    req.user = user;
    req.tokenJti = jti;
    next();
  } catch (err) {
    next(err);
  }
};
