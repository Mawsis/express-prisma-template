import { Router } from "express";
import { authenticate } from "../middlewares/authenticate";
import { requireOwnership } from "../middlewares/authorize";
import { validate } from "../middlewares/validate";
import {
  createResourceSchema,
  updateResourceSchema,
  listResourceQuerySchema,
} from "../validators/resource.Validator";
import {
  listResources,
  getResource,
  createResource,
  updateResource,
  deleteResource,
} from "../controllers/resource.Controller";

/**
 * Resource routes. Mounted at /resources in src/routes/index.ts.
 *
 * Chain per endpoint: authenticate -> (validate | requireOwnership) -> controller.
 * requireOwnership("resource") loads the record and asserts ownerId === req.user.id
 * (ADMIN bypasses) before update/delete run.
 *
 * This is the canonical route slice; the CLI (plop) mirrors this middleware chain.
 */
const router = Router();

router.get(
  "/",
  authenticate,
  validate(listResourceQuerySchema, "query"),
  listResources,
);

router.post(
  "/",
  authenticate,
  validate(createResourceSchema),
  createResource,
);

router.get("/:id", authenticate, getResource);

router.patch(
  "/:id",
  authenticate,
  requireOwnership("resource"),
  validate(updateResourceSchema),
  updateResource,
);

router.delete(
  "/:id",
  authenticate,
  requireOwnership("resource"),
  deleteResource,
);

export default router;
