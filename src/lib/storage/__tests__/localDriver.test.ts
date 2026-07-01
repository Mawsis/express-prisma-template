/**
 * Behavior tests for the local filesystem storage driver (ADR-0007).
 *
 * These exercise the PUBLIC StorageDriver contract (put/get/delete/url) against
 * a REAL filesystem under a throwaway UPLOADS_DIR. The driver is pure fs, so no
 * mock is needed — we assert observable behavior (bytes round-trip, url shape,
 * deletion), never how the driver stores things internally.
 *
 * IMPORTANT: env vars are set BEFORE importing the driver. `src/config/env`
 * validates at import time and calls process.exit(1) on a bad config, and the
 * local driver captures `env.UPLOADS_DIR` into its root directory at import
 * time — so the temp dir must be in place first.
 */
import os from "os";
import path from "path";
import fs from "fs/promises";

// A unique temp dir for this test run. Date.now() is fine inside a normal Jest
// test file; the "no Date.now()" caveat only applies to workflow scripts.
const uploadsDir = path.join(
  os.tmpdir(),
  `local-driver-test-${Date.now()}-${process.pid}`,
);

// Satisfy env.ts (fail-fast Zod schema) so importing the driver does not exit.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "x".repeat(32);
process.env.JWT_REFRESH_SECRET = "y".repeat(32);
process.env.SESSION_SECRET = "z".repeat(32);
process.env.DATABASE_URL =
  "postgresql://postgres:postgres@localhost:5432/app?schema=public";
process.env.STORAGE_DRIVER = "local";
process.env.UPLOADS_DIR = uploadsDir;

// Require (not static import) AFTER env is set so the driver reads uploadsDir.
// eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
const { LocalDriver } = require("../localDriver") as typeof import("../localDriver");
import type { StorageDriver } from "../StorageService";

describe("LocalDriver (real filesystem)", () => {
  let driver: StorageDriver;

  beforeEach(() => {
    driver = new LocalDriver();
  });

  afterAll(async () => {
    // Clean up everything this suite wrote.
    await fs.rm(uploadsDir, { recursive: true, force: true });
  });

  it("round-trips bytes: put() then get() returns the same buffer", async () => {
    const key = "roundtrip.bin";
    const payload = Buffer.from([0x00, 0x01, 0x02, 0xff, 0xfe, 0x10, 0x20]);

    const returnedKey = await driver.put(key, payload, "application/octet-stream");
    expect(returnedKey).toBe(key);

    const read = await driver.get(key);
    expect(Buffer.isBuffer(read)).toBe(true);
    expect(read.equals(payload)).toBe(true);
  });

  it('url() returns the public static path "/uploads/<key>"', async () => {
    const key = "assets/cover.webp";
    await expect(driver.url(key)).resolves.toBe("/uploads/assets/cover.webp");
  });

  it("delete() removes the object and a subsequent get() rejects", async () => {
    const key = "to-delete.txt";
    await driver.put(key, Buffer.from("bye"), "text/plain");

    // Present before delete.
    await expect(driver.get(key)).resolves.toEqual(Buffer.from("bye"));

    await expect(driver.delete(key)).resolves.toBeUndefined();

    // Gone after delete: get() must reject.
    await expect(driver.get(key)).rejects.toThrow();
  });

  it("put() creates nested directories for a deep key", async () => {
    const key = "sub/dir/file.bin";
    const payload = Buffer.from("nested-content");

    await driver.put(key, payload, "application/octet-stream");

    // Observable through the public interface: the bytes read back intact.
    const read = await driver.get(key);
    expect(read.equals(payload)).toBe(true);

    // And the file physically landed at the nested path under UPLOADS_DIR.
    const onDisk = await fs.readFile(path.join(uploadsDir, "sub", "dir", "file.bin"));
    expect(onDisk.equals(payload)).toBe(true);
  });
});
