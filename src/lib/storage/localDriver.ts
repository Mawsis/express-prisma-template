/**
 * Local filesystem storage driver (ADR-0007, the default).
 *
 * Objects live at `<env.UPLOADS_DIR>/<key>`. Parent directories are created on
 * demand. url() returns a "/uploads/<key>" path that the static file middleware
 * serves. Keys are sanitized so they can never escape UPLOADS_DIR via "..".
 */
import fs from "fs/promises";
import path from "path";
import { env } from "../../config/env";
import logger from "../../utils/logger";
import { NotFoundError } from "../../utils/errors";
import type { StorageDriver } from "./StorageService";

/** Absolute directory that backs the local driver. */
const rootDir = path.resolve(process.cwd(), env.UPLOADS_DIR);

/**
 * Normalize a key to a safe, root-relative path. Rejects any key that resolves
 * outside `rootDir` (path traversal), throwing so a malicious key never touches
 * the wider filesystem.
 */
function resolveKey(key: string): string {
  const normalized = path
    .normalize(key)
    .replace(/^(\.\.(\/|\\|$))+/, "")
    .replace(/^[/\\]+/, "");
  const abs = path.resolve(rootDir, normalized);
  if (abs !== rootDir && !abs.startsWith(rootDir + path.sep)) {
    throw new NotFoundError("Invalid storage key");
  }
  return abs;
}

export class LocalDriver implements StorageDriver {
  async put(key: string, buffer: Buffer, _contentType: string): Promise<string> {
    const abs = resolveKey(key);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, buffer);
    return key;
  }

  async get(key: string): Promise<Buffer> {
    const abs = resolveKey(key);
    try {
      return await fs.readFile(abs);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        throw new NotFoundError("File not found");
      }
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    const abs = resolveKey(key);
    try {
      await fs.unlink(abs);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
      logger.error(`Failed to delete local file: ${(err as Error).message}`);
      throw err;
    }
  }

  async url(key: string): Promise<string> {
    // Ensure the key is safe, then expose the public static path.
    resolveKey(key);
    const clean = key.replace(/^[/\\]+/, "");
    return `/uploads/${clean}`;
  }
}
