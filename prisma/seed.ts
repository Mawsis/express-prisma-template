/**
 * Development seed — creates a known ADMIN + USER and a couple of Resources so a
 * fresh clone has something to log into and query.
 *
 * Guarded to non-production: the seed refuses to run when NODE_ENV=production so
 * it can never wipe/overwrite real data. All records are upserted (idempotent),
 * so `npm run seed` can be run repeatedly.
 *
 * Passwords come from env when provided, else fall back to a dev default. Change
 * them before any non-local use.
 */
import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcrypt";

const prisma = new PrismaClient();

const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? "admin@example.com";
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? "Admin123!";
const USER_EMAIL = process.env.SEED_USER_EMAIL ?? "user@example.com";
const USER_PASSWORD = process.env.SEED_USER_PASSWORD ?? "User123!";

const SALT_ROUNDS = 10;

async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to seed: NODE_ENV=production");
  }

  const [adminHash, userHash] = await Promise.all([
    bcrypt.hash(ADMIN_PASSWORD, SALT_ROUNDS),
    bcrypt.hash(USER_PASSWORD, SALT_ROUNDS),
  ]);

  const admin = await prisma.user.upsert({
    where: { email: ADMIN_EMAIL },
    update: { role: Role.ADMIN },
    create: {
      email: ADMIN_EMAIL,
      name: "Admin User",
      password: adminHash,
      role: Role.ADMIN,
    },
  });

  const user = await prisma.user.upsert({
    where: { email: USER_EMAIL },
    update: { role: Role.USER },
    create: {
      email: USER_EMAIL,
      name: "Regular User",
      password: userHash,
      role: Role.USER,
    },
  });

  // A couple of example Resources owned by the regular user.
  const resources = [
    { name: "Sample Resource A", description: "First seeded example resource." },
    { name: "Sample Resource B", description: "Second seeded example resource." },
  ];

  for (const r of resources) {
    const existing = await prisma.resource.findFirst({
      where: { ownerId: user.id, name: r.name },
    });
    if (!existing) {
      await prisma.resource.create({
        data: { ownerId: user.id, name: r.name, description: r.description },
      });
    }
  }

  // eslint-disable-next-line no-console
  console.log(
    `Seed complete:\n  ADMIN ${admin.email}\n  USER  ${user.email}\n  + ${resources.length} resources`,
  );
}

main()
  .catch((err) => {
    // eslint-disable-next-line no-console
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
