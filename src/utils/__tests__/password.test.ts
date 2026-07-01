/**
 * Unit tests for src/utils/password.ts — bcrypt password hashing and the
 * sha256 reset-token helpers. Behavior is tested through the public interface
 * only (ADR-0006): a real bcrypt roundtrip and real sha256, no mocking of the
 * crypto primitives, so these survive any refactor that keeps behavior constant.
 */

// Set env vars before importing app code, in case any transitive import parses
// the env schema at module load (see src/config/env.ts).
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "a".repeat(32);
process.env.JWT_REFRESH_SECRET = "b".repeat(32);
process.env.SESSION_SECRET = "c".repeat(32);
process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/testdb";

import { createHash } from "crypto";
import {
  hashPassword,
  verifyPassword,
  hashResetToken,
  generateResetToken,
} from "../password";

describe("hashPassword / verifyPassword", () => {
  it("verifies true for the correct password (roundtrip)", async () => {
    const plain = "correct horse battery staple";
    const hash = await hashPassword(plain);

    await expect(verifyPassword(plain, hash)).resolves.toBe(true);
  });

  it("verifies false for a wrong password", async () => {
    const hash = await hashPassword("correct horse battery staple");

    await expect(verifyPassword("wrong password", hash)).resolves.toBe(false);
  });

  it("does not store the plaintext password in the hash", async () => {
    const plain = "super-secret-value";
    const hash = await hashPassword(plain);

    expect(hash).not.toBe(plain);
    expect(hash).not.toContain(plain);
  });

  it("produces different hashes for the same password (salted)", async () => {
    const plain = "same-password";
    const a = await hashPassword(plain);
    const b = await hashPassword(plain);

    // Distinct salts => distinct hashes, but both must verify.
    expect(a).not.toBe(b);
    await expect(verifyPassword(plain, a)).resolves.toBe(true);
    await expect(verifyPassword(plain, b)).resolves.toBe(true);
  });
});

describe("hashResetToken", () => {
  it("is a deterministic sha256 hex digest of the token", () => {
    const token = "some-reset-token";
    const expected = createHash("sha256").update(token).digest("hex");

    expect(hashResetToken(token)).toBe(expected);
  });

  it("returns the same digest for the same input on repeated calls", () => {
    const token = "repeat-me";

    expect(hashResetToken(token)).toBe(hashResetToken(token));
  });

  it("returns a 64-char lowercase hex string", () => {
    const digest = hashResetToken("anything");

    expect(digest).toMatch(/^[0-9a-f]{64}$/);
  });

  it("returns different digests for different inputs", () => {
    expect(hashResetToken("token-a")).not.toBe(hashResetToken("token-b"));
  });
});

describe("generateResetToken", () => {
  it("returns a token that is 64 hex characters (32 random bytes)", () => {
    const { token } = generateResetToken();

    expect(token).toMatch(/^[0-9a-f]{64}$/);
  });

  it("returns hashed === hashResetToken(token)", () => {
    const { token, hashed } = generateResetToken();

    expect(hashed).toBe(hashResetToken(token));
  });

  it("produces a fresh, unpredictable token on each call", () => {
    const first = generateResetToken();
    const second = generateResetToken();

    expect(first.token).not.toBe(second.token);
    expect(first.hashed).not.toBe(second.hashed);
  });
});
