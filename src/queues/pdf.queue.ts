import fs from "fs";
import path from "path";
import Bull, { Job } from "bull";
import { env } from "../config/env";
import logger from "../utils/logger";
import { PdfService } from "../services/pdf.Service";
import { mailTransport } from "./email.queue";

/**
 * PDF queue — generic PDF generation + delivery battery.
 *
 * The "generate-and-email" processor renders a PDF via PdfService, attaches it to
 * an email (through the shared nodemailer transport), and optionally persists the
 * file to the local uploads dir. Neutral by design: `template = "receipt"` yields
 * the generic Transaction receipt, but any HTML template works.
 */

export interface PdfJobData {
  /** Template name without extension, e.g. "receipt". */
  template: string;
  /** Data passed to the EJS/PDF template. */
  data?: Record<string, unknown>;
  /** Recipient email address for the generated PDF. */
  emailTo: string;
  /** Subject line for the delivery email. */
  emailSubject: string;
  /** File name for the attachment (and stored file), e.g. "receipt.pdf". */
  filename: string;
  /** When true, also persist the PDF under UPLOADS_DIR/pdf. */
  store?: boolean;
}

/** Persist a generated PDF under UPLOADS_DIR/pdf and return its absolute path. */
async function storePdf(filename: string, pdf: Buffer): Promise<string> {
  const dir = path.resolve(env.UPLOADS_DIR, "pdf");
  await fs.promises.mkdir(dir, { recursive: true });
  const filePath = path.join(dir, filename);
  await fs.promises.writeFile(filePath, pdf);
  return filePath;
}

export const pdfQueue = new Bull<PdfJobData>("pdf", {
  redis: { host: env.REDIS_HOST, port: env.REDIS_PORT },
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: true,
    removeOnFail: 100,
  },
});

pdfQueue.process(
  "generate-and-email",
  async (job: Job<PdfJobData>): Promise<{ stored: string | null }> => {
    const { template, data, emailTo, emailSubject, filename, store } = job.data;

    const pdf = await PdfService.render(template, data ?? {});

    await mailTransport.sendMail({
      from: env.EMAIL_FROM,
      to: emailTo,
      subject: emailSubject,
      attachments: [
        {
          filename,
          content: pdf,
          contentType: "application/pdf",
        },
      ],
    });

    let stored: string | null = null;
    if (store) {
      stored = await storePdf(filename, pdf);
    }

    logger.info(
      `PDF generated and emailed: template="${template}" to="${emailTo}"${
        stored ? ` stored="${stored}"` : ""
      }`,
    );
    return { stored };
  },
);

pdfQueue.on("failed", (job, err) => {
  logger.error(
    `PDF job ${job.id} failed (attempt ${job.attemptsMade}): ${err.message}`,
  );
});

/** Enqueue a PDF generation + email delivery job. */
export async function enqueuePdf(payload: PdfJobData): Promise<void> {
  await pdfQueue.add("generate-and-email", payload);
}

export default pdfQueue;
