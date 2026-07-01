/**
 * Password + reset-token helpers.
 *
 * Passwords are hashed with bcrypt (10 rounds — the template default trade-off
 * between cost and login latency). Password reset uses a single-use token: the
 * plaintext `token` is emailed to the user, while only its sha256 `hashed` form
 * is persisted (User.resetToken), so a leaked DB never exposes usable tokens.
 */
import bcrypt from "bcrypt";
import { createHash, randomBytes } from "crypto";

const SALT_ROUNDS = 10;

export interface ResetToken {
  /** Plaintext token to send to the user (32 random bytes, hex). */
  token: string;
  /** sha256(token) — the only form persisted on the User. */
  hashed: string;
}

/** Hash a plaintext password with bcrypt (10 rounds). */
export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

/** Constant-time compare of a plaintext password against a bcrypt hash. */
export async function verifyPassword(
  plain: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

/** Hash a reset token for storage/lookup (sha256, hex). */
export function hashResetToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Generate a password-reset token pair: the plaintext `token` to email and its
 * `hashed` (sha256) form to persist on User.resetToken.
 */
export function generateResetToken(): ResetToken {
  const token = randomBytes(32).toString("hex");
  const hashed = hashResetToken(token);
  return { token, hashed };
}
