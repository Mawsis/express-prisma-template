import { createLogger, format, transports } from "winston";
import DailyRotateFile from "winston-daily-rotate-file";
import { env } from "../config/env";

const { combine, timestamp, printf, colorize } = format;

const consoleFormat = printf(
  ({ level, message, timestamp: ts }) => `[${ts}] ${level}: ${message}`,
);

const fileFormat = printf(({ level, message, timestamp: ts, stack, ...meta }) =>
  JSON.stringify({
    timestamp: ts,
    level,
    message,
    stack: stack || undefined,
    meta: Object.keys(meta).length ? meta : undefined,
  }),
);

const logger = createLogger({
  level: env.LOG_LEVEL,
  format: combine(timestamp({ format: "YYYY-MM-DD HH:mm:ss" })),
  transports: [
    new transports.Console({
      format: combine(colorize(), consoleFormat),
    }),
    ...(env.NODE_ENV === "production"
      ? [
          new DailyRotateFile({
            filename: `${env.LOG_DIR}/application-%DATE%.log`,
            datePattern: "YYYY-MM-DD",
            zippedArchive: true,
            maxSize: "20m",
            maxFiles: "14d",
            format: combine(fileFormat),
          }),
        ]
      : []),
  ],
});

export default logger;
