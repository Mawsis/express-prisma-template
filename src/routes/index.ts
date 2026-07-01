import { Router } from "express";
import authRoutes from "./auth.Route";
import resourceRoutes from "./resource.Route";
import transactionRoutes from "./transaction.Route";
// plop-import-anchor

/**
 * Root API router. Mounts every feature slice under its base path. The Stripe
 * webhook is deliberately NOT mounted here — it needs a raw body parser and is
 * wired directly in server.ts BEFORE the global express.json() middleware.
 *
 * Two single-line anchors below (imports above, mounts below) are where the
 * scaffolding CLI (`npm run gen feature`) injects new routers. Keep each on its
 * own line and do not reference the anchor strings anywhere else in this file.
 */
const router = Router();

router.use("/auth", authRoutes);
router.use("/resources", resourceRoutes);
router.use("/transactions", transactionRoutes);
// plop-mount-anchor

export default router;
