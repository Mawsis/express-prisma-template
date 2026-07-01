/**
 * S3 (and S3-compatible) storage driver (ADR-0007).
 *
 * Wraps @aws-sdk/client-s3 for put/get/delete and @aws-sdk/s3-request-presigner
 * for url() (a time-limited signed GET, so buckets stay private). Works against
 * AWS S3 or any S3-compatible endpoint (MinIO, R2, Spaces) via S3_ENDPOINT +
 * forcePathStyle. All config comes from the frozen env; the client is built once.
 */
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../../config/env";
import { AppError, NotFoundError } from "../../utils/errors";
import type { StorageDriver } from "./StorageService";

/** How long a presigned GET URL stays valid (seconds). */
const SIGNED_URL_TTL = 3600;

export class S3Driver implements StorageDriver {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor() {
    if (!env.S3_BUCKET || !env.S3_REGION) {
      throw new AppError(
        "S3 storage requires S3_BUCKET and S3_REGION to be set",
        500,
      );
    }
    this.bucket = env.S3_BUCKET;
    this.client = new S3Client({
      region: env.S3_REGION,
      // Custom endpoint (MinIO/R2/Spaces) needs path-style addressing.
      ...(env.S3_ENDPOINT
        ? { endpoint: env.S3_ENDPOINT, forcePathStyle: true }
        : {}),
      ...(env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY
        ? {
            credentials: {
              accessKeyId: env.AWS_ACCESS_KEY_ID,
              secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
            },
          }
        : {}),
    });
  }

  async put(key: string, buffer: Buffer, contentType: string): Promise<string> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType,
      }),
    );
    return key;
  }

  async get(key: string): Promise<Buffer> {
    try {
      const res = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      const body = res.Body;
      if (!body) throw new NotFoundError("File not found");
      const bytes = await body.transformToByteArray();
      return Buffer.from(bytes);
    } catch (err) {
      if (isNoSuchKey(err)) throw new NotFoundError("File not found");
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }

  async url(key: string): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      { expiresIn: SIGNED_URL_TTL },
    );
  }
}

/** Detect S3's "key does not exist" across SDK error shapes. */
function isNoSuchKey(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e.name === "NoSuchKey" || e.$metadata?.httpStatusCode === 404;
}
