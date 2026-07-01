/**
 * Storage subsystem barrel (ADR-0007). Import from here, not the concrete files:
 *
 *   import { storage, StorageDriver } from "../lib/storage";
 */
export { storage } from "./StorageService";
export type { StorageDriver } from "./StorageService";
export { LocalDriver } from "./localDriver";
export { S3Driver } from "./s3Driver";
