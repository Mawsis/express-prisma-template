/**
 * Image upload middleware (uploads battery, generic — ADR-0007).
 *
 * A single factory, imageUpload(), returns the middleware chain a route needs to
 * accept image files, normalize them (resize + re-encode to WebP via sharp), and
 * persist them through the pluggable `storage` singleton. The resulting storage
 * keys are attached to req.uploadedKeys for the controller/service to save.
 *
 * Deliberately NOT feature-specific (no avatar/resource logic) — callers pass the
 * form field, target dimensions and a key prefix. Buffers live only in memory
 * (multer memoryStorage) and are never written to disk by this middleware; the
 * chosen storage driver owns persistence.
 */
import { randomUUID } from "crypto";
import { Request, Response, NextFunction, RequestHandler } from "express";
import multer, { FileFilterCallback } from "multer";
import sharp from "sharp";
import { storage } from "../lib/storage";
import { ValidationError } from "../utils/errors";

// Augment Express.Request with the keys this middleware attaches. Kept local so
// the frozen src/types/express.d.ts stays untouched.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      uploadedKeys?: string[];
    }
  }
}

/** 5 MB per-file cap (in bytes). */
const MAX_FILE_SIZE = 5 * 1024 * 1024;

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

export interface ImageUploadOptions {
  /** Multipart form field name to read files from. */
  field: string;
  /** Target width for the resized WebP (px). */
  width: number;
  /** Target height for the resized WebP (px). */
  height: number;
  /** Storage key prefix, e.g. "resources" -> "resources/<uuid>.webp". */
  keyPrefix: string;
  /** Max number of files to accept (default 1). */
  maxCount?: number;
}

/** Only allow image mime types through multer. */
function imageFileFilter(
  _req: Request,
  file: Express.Multer.File,
  cb: FileFilterCallback,
): void {
  if (ALLOWED_MIME.has(file.mimetype)) {
    cb(null, true);
    return;
  }
  cb(new ValidationError([`Unsupported file type: ${file.mimetype}`]));
}

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: imageFileFilter,
});

/**
 * Build the [multer, process] middleware chain for an image field.
 *
 *   router.post("/", ...imageUpload({ field: "photo", width: 800, height: 600,
 *     keyPrefix: "resources" }), controller);
 *
 * After it runs, req.uploadedKeys holds one storage key per accepted file.
 */
export function imageUpload(options: ImageUploadOptions): RequestHandler[] {
  const { field, width, height, keyPrefix, maxCount = 1 } = options;

  const receive: RequestHandler =
    maxCount > 1
      ? memoryUpload.array(field, maxCount)
      : memoryUpload.single(field);

  const process = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const files = collectFiles(req, field);
      const keys: string[] = [];

      for (const file of files) {
        const webp = await sharp(file.buffer)
          .resize(width, height, { fit: "cover" })
          .webp({ quality: 82 })
          .toBuffer();

        const key = `${keyPrefix}/${randomUUID()}.webp`;
        await storage.put(key, webp, "image/webp");
        keys.push(key);
      }

      req.uploadedKeys = keys;
      next();
    } catch (err) {
      next(err);
    }
  };

  return [wrapMulter(receive), process];
}

/** Gather the uploaded file(s) regardless of single/array multer mode. */
function collectFiles(req: Request, field: string): Express.Multer.File[] {
  if (Array.isArray(req.files)) return req.files;
  if (req.files && typeof req.files === "object") {
    return req.files[field] ?? [];
  }
  return req.file ? [req.file] : [];
}

/**
 * Wrap a multer handler so its errors (e.g. LIMIT_FILE_SIZE) become a
 * ValidationError (400) routed through next(), matching the app's error handler.
 */
function wrapMulter(handler: RequestHandler): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    handler(req, res, (err: unknown) => {
      if (!err) {
        next();
        return;
      }
      if (err instanceof multer.MulterError) {
        const message =
          err.code === "LIMIT_FILE_SIZE"
            ? "File too large (max 5MB)"
            : err.message;
        next(new ValidationError([message]));
        return;
      }
      next(err);
    });
  };
}
