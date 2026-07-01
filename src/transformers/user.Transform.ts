import { Role } from "@prisma/client";

/**
 * User transformer — the public shape of a User. Applied via `transform()` so
 * the API never leaks sensitive columns (password, resetToken, provider ids).
 *
 *   transform(user, userTransform)   -> { id, name, email, role }
 */

/** The minimal set of fields any User source must provide to be transformed. */
export interface UserSource {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

/** Shape a User row into its public form (id, name, email, role only). */
export function userTransform(user: UserSource): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}
