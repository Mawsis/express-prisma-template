import { Prisma } from "@prisma/client";
import prisma from "../config/prisma";
import { NotFoundError } from "../utils/errors";

/**
 * ResourceService — business logic + Prisma access for the resource slice.
 *
 * Services own writes and any multi-step logic; controllers stay thin and may do
 * only simple reads (see CONTEXT.md "Controller/Service boundary"). Every method
 * is static and throws typed errors (NotFoundError, ...) the error handler renders.
 *
 * This is the canonical service slice; the CLI (plop) mirrors these methods.
 */

export interface ListResourceOptions {
  page: number;
  pageSize: number;
  search?: string;
  ownerId?: string;
}

export interface CreateResourceInput {
  name: string;
  description?: string;
}

export interface UpdateResourceInput {
  name?: string;
  description?: string;
}

export class ResourceService {
  /** Page through resources (optional case-insensitive search + owner scope). Returns rows + total. */
  static async list(options: ListResourceOptions) {
    const { page, pageSize, search, ownerId } = options;

    const where: Prisma.ResourceWhereInput = {
      ...(ownerId ? { ownerId } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { description: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      prisma.resource.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { createdAt: "desc" },
      }),
      prisma.resource.count({ where }),
    ]);

    return { data, total };
  }

  /** Fetch one resource by id, or throw NotFoundError. */
  static async getById(id: string) {
    const found = await prisma.resource.findUnique({ where: { id } });
    if (!found) throw new NotFoundError("Resource not found");
    return found;
  }

  /** Create a resource owned by the given user. */
  static async create(ownerId: string, data: CreateResourceInput) {
    return prisma.resource.create({
      data: { ...data, ownerId },
    });
  }

  /** Update a resource. Throws NotFoundError if it does not exist. */
  static async update(id: string, data: UpdateResourceInput) {
    await ResourceService.getById(id);
    return prisma.resource.update({
      where: { id },
      data,
    });
  }

  /** Delete a resource. Throws NotFoundError if it does not exist. */
  static async remove(id: string): Promise<void> {
    await ResourceService.getById(id);
    await prisma.resource.delete({ where: { id } });
  }
}
