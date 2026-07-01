import { Router, Request, Response, NextFunction } from "express";
import passport from "../config/passport";
import { env } from "../config/env";
import { validate } from "../middlewares/validate";
import { authenticate } from "../middlewares/authenticate";
import { authRateLimiter } from "../middlewares/rateLimiter";
import {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "../validators/auth.Validator";
import {
  register,
  login,
  refresh,
  logout,
  me,
  forgotPassword,
  resetPassword,
  googleCallback,
} from "../controllers/auth.Controller";

/**
 * Auth routes (mounted at /auth). Credential endpoints are behind the strict
 * authRateLimiter. Google OAuth mounts unconditionally: if the strategy was not
 * registered (no GOOGLE_CLIENT_* env), the routes no-op with a 503 instead of
 * throwing, so a clone without Google creds still boots and serves the API.
 */
const router = Router();

router.post("/register", authRateLimiter, validate(registerSchema), register);
router.post("/login", authRateLimiter, validate(loginSchema), login);
router.post("/refresh", refresh);
router.post("/logout", authenticate, logout);
router.get("/me", authenticate, me);
router.post(
  "/forgot-password",
  authRateLimiter,
  validate(forgotPasswordSchema),
  forgotPassword,
);
router.post(
  "/reset-password",
  authRateLimiter,
  validate(resetPasswordSchema),
  resetPassword,
);

/** True only when the Google strategy was actually registered at boot. */
const googleEnabled = (): boolean =>
  Boolean((passport as unknown as { _strategy: (n: string) => unknown })._strategy?.("google"));

/** Graceful no-op when Google OAuth isn't configured. */
const googleDisabled = (_req: Request, res: Response) => {
  res.fail("Google OAuth is not configured", 503);
};

router.get(
  "/google",
  (req: Request, res: Response, next: NextFunction) => {
    if (!googleEnabled()) return googleDisabled(req, res);
    return passport.authenticate("google", {
      scope: ["profile", "email"],
      session: false,
    })(req, res, next);
  },
);

router.get(
  "/google/callback",
  (req: Request, res: Response, next: NextFunction) => {
    if (!googleEnabled()) return googleDisabled(req, res);
    return passport.authenticate("google", {
      session: false,
      failureRedirect: `${env.CLIENT_URL}/login?error=oauth_failed`,
    })(req, res, next);
  },
  googleCallback,
);

export default router;
