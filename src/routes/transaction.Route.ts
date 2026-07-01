import { Router } from "express";
import { authenticate } from "../middlewares/authenticate";
import { validate } from "../middlewares/validate";
import { createCheckoutSchema } from "../validators/transaction.Validator";
import {
  createCheckout,
  listTransactions,
  getTransaction,
} from "../controllers/transaction.Controller";

/**
 * Transaction slice routes. All routes require authentication.
 *
 * Ownership on GET /:id is checked in the controller by `userId` (ADMIN bypass),
 * NOT via requireOwnership — the generic ownership guard keys off `ownerId`,
 * which Transaction does not have.
 */
const router = Router();

router.get("/", authenticate, listTransactions);

router.post(
  "/checkout",
  authenticate,
  validate(createCheckoutSchema),
  createCheckout,
);

router.get("/:id", authenticate, getTransaction);

export default router;
