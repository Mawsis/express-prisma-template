/**
 * Resource transformer — a pure function mapping a DB row to its API shape.
 * Applied via transform() before enveloping so raw Prisma rows never leak. Drop
 * internal/sensitive columns here and rename fields for the public contract.
 *
 * The input shape mirrors the Prisma Resource model (see prisma/schema.prisma).
 * If you add columns to the model, widen ResourceRow and expose them below.
 *
 * This is the canonical transformer slice; the CLI (plop) mirrors this pattern.
 */

export interface ResourceRow {
  id: string;
  ownerId: string;
  name: string;
  description: string | null;
  attachments: string[];
  createdAt: Date;
}

export interface ResourceDto {
  id: string;
  name: string;
  description: string | null;
  attachments: string[];
  ownerId: string;
  createdAt: string;
}

export const resourceTransform = (row: ResourceRow): ResourceDto => ({
  id: row.id,
  name: row.name,
  description: row.description,
  attachments: row.attachments,
  ownerId: row.ownerId,
  createdAt: row.createdAt.toISOString(),
});
