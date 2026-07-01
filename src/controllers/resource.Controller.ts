import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { transform } from "../utils/transform";
import { AuthenticationError } from "../utils/errors";
import { PaginationMeta } from "../types/api";
import { ResourceService } from "../services/resource.Service";
import { resourceTransform } from "../transformers/resource.Transform";
import {
  CreateResourceBody,
  UpdateResourceBody,
  ListResourceQuery,
} from "../validators/resource.Validator";

/**
 * Resource controllers — thin. Each is wrapped in asyncHandler (so it may throw
 * typed errors instead of try/catch), delegates writes/logic to ResourceService,
 * shapes rows through resourceTransform, and responds ONLY via res.ok / res.fail.
 *
 * Ownership is enforced at the route layer with requireOwnership("resource") —
 * see resource.Route.ts — so the mutating handlers below assume the guard ran.
 *
 * This is the canonical controller slice; the CLI (plop) mirrors these handlers.
 */

/** GET /resources — paginated list (optional ?search=) with pagination meta. */
export const listResources = asyncHandler(
  async (req: Request, res: Response) => {
    const { page, pageSize, search } =
      req.query as unknown as ListResourceQuery;

    const { data, total } = await ResourceService.list({
      page,
      pageSize,
      search,
    });

    const pagination: PaginationMeta = {
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize) || 1,
    };

    return res.ok(transform(data, resourceTransform), { pagination });
  },
);

/** GET /resources/:id — fetch one. */
export const getResource = asyncHandler(
  async (req: Request, res: Response) => {
    const found = await ResourceService.getById(req.params.id);
    return res.ok(transform(found, resourceTransform));
  },
);

/** POST /resources — create (201). */
export const createResource = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();
    const body = req.body as CreateResourceBody;

    const created = await ResourceService.create(req.user.id, body);

    res.status(201);
    return res.ok(transform(created, resourceTransform));
  },
);

/** PATCH /resources/:id — update. Guarded by requireOwnership. */
export const updateResource = asyncHandler(
  async (req: Request, res: Response) => {
    const body = req.body as UpdateResourceBody;
    const updated = await ResourceService.update(req.params.id, body);
    return res.ok(transform(updated, resourceTransform));
  },
);

/** DELETE /resources/:id — remove. Guarded by requireOwnership. */
export const deleteResource = asyncHandler(
  async (req: Request, res: Response) => {
    await ResourceService.remove(req.params.id);
    return res.ok({ id: req.params.id });
  },
);
