import { Role } from "@prisma/client";
import { ResponseMeta } from "./api";

/**
 * The single Express type augmentation for the whole app (the source app duplicated this).
 * - req.user / req.tokenJti are populated by the auth middleware.
 * - res.ok / res.fail are installed by the envelope middleware.
 */
declare global {
  namespace Express {
    interface AuthUser {
      id: string;
      email: string;
      name: string;
      role: Role;
    }

    interface Request {
      user?: AuthUser;
      tokenJti?: string;
    }

    interface Response {
      ok<T>(data: T, meta?: ResponseMeta): Response;
      fail(message: string, statusCode?: number): Response;
    }
  }
}

export {};
