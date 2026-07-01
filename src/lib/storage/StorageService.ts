/**
 * Pluggable storage (ADR-0007).
 *
 * One tiny interface — StorageDriver — abstracts where bytes live. The default
 * driver writes to the local filesystem (dev, single-host); the s3 driver talks
 * to any S3-compatible bucket (prod, multi-host). Callers depend ONLY on the
 * interface and the exported `storage` singleton, never on a concrete driver, so
 * flipping env.STORAGE_DRIVER swaps the backend with zero call-site changes.
 *
 * Keys are opaque, forward-slash-separated paths WITHOUT a leading slash
 * (e.g. "resources/abc/cover.webp"). Drivers own how a key maps to physical
 * storage and how url() resolves to something a browser can fetch.
 */
import { env } from "../../config/env";
import { LocalDriver } from "./localDriver";
import { S3Driver } from "./s3Driver";

export interface StorageDriver {
  /** Store `buffer` under `key`, returning the stored key. */
  put(key: string, buffer: Buffer, contentType: string): Promise<string>;
  /** Read the bytes stored under `key`. Throws NotFoundError if absent. */
  get(key: string): Promise<Buffer>;
  /** Remove the object at `key`. Idempotent — missing keys are a no-op. */
  delete(key: string): Promise<void>;
  /** A URL a client can fetch (local: static path; s3: signed GET). */
  url(key: string): Promise<string>;
}

function selectDriver(): StorageDriver {
  switch (env.STORAGE_DRIVER) {
    case "s3":
      return new S3Driver();
    case "local":
    default:
      return new LocalDriver();
  }
}

/** The single storage backend for the whole app, chosen by env.STORAGE_DRIVER. */
export const storage: StorageDriver = selectDriver();
