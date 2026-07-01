import { PrismaClient } from "@prisma/client";
import { env } from "./env";

/** Single Prisma client for the whole app. */
const prisma = new PrismaClient({
  log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
});

export default prisma;
