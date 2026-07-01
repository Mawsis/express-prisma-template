import fs from "fs";
import path from "path";
import Bull, { Job } from "bull";
import ejs from "ejs";
import nodemailer, { Transporter } from "nodemailer";
import { env } from "../config/env";
import logger from "../utils/logger";

/**
 * Email queue — the single mail path (CONTEXT.md "single mail path" cleanup).
 *
 * All outbound mail is enqueued here and rendered + sent by the "send" processor;
 * there is no direct sendMail bypass. Templates resolve from ONE directory:
 * `dist/templates` in a built app, falling back to `src/templates` in dev/tests.
 */

export interface EmailJobData {
  to: string;
  subject: string;
  /** Template name without extension, e.g. "welcome". */
  template: string;
  /** Data passed to the EJS template. */
  data?: Record<string, unknown>;
}

/** The single resolved templates directory (dist first, then src). */
function resolveTemplatesDir(): string {
  const candidates = [
    path.join(__dirname, "..", "..", "dist", "templates"),
    path.join(__dirname, "..", "templates"),
  ];
  const found = candidates.find((dir) => fs.existsSync(dir));
  return found ?? candidates[candidates.length - 1];
}

const TEMPLATES_DIR = resolveTemplatesDir();

/** Shared nodemailer transport, built once from env SMTP_* settings. */
export const mailTransport: Transporter = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_PORT === 465,
  auth:
    env.SMTP_USER && env.SMTP_PASS
      ? { user: env.SMTP_USER, pass: env.SMTP_PASS }
      : undefined,
});

/** Render a `<template>.ejs` email body from the resolved templates dir. */
export async function renderEmailTemplate(
  template: string,
  data: Record<string, unknown> = {},
): Promise<string> {
  const filePath = path.join(TEMPLATES_DIR, `${template}.ejs`);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Email template not found: ${template}`);
  }
  return ejs.renderFile(filePath, data, { async: true });
}

export const emailQueue = new Bull<EmailJobData>("email", {
  redis: { host: env.REDIS_HOST, port: env.REDIS_PORT },
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: true,
    removeOnFail: 100,
  },
});

emailQueue.process("send", async (job: Job<EmailJobData>) => {
  const { to, subject, template, data } = job.data;
  const html = await renderEmailTemplate(template, data ?? {});
  await mailTransport.sendMail({
    from: env.EMAIL_FROM,
    to,
    subject,
    html,
  });
  logger.info(`Email sent: template="${template}" to="${to}"`);
});

emailQueue.on("failed", (job, err) => {
  logger.error(
    `Email job ${job.id} failed (attempt ${job.attemptsMade}): ${err.message}`,
  );
});

/** Enqueue an email for the "send" processor. This is the ONLY mail entry point. */
export async function enqueueEmail(payload: EmailJobData): Promise<void> {
  await emailQueue.add("send", payload);
}

export default emailQueue;
