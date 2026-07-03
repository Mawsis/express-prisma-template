/**
 * Passport configuration — Google OAuth 2.0 (passport-google-oauth20).
 *
 * The strategy is registered ONLY when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET
 * are both set, so a clone without Google creds still boots. The verify callback
 * upserts a User: first by providerId (the stable Google subject), otherwise by
 * email (links an existing local account to Google). OAuth users have no
 * password and are tagged provider="google" with role USER.
 *
 * serialize/deserialize use the User id; sessions are only needed for the OAuth
 * handshake, JWTs (TokenService) drive normal auth.
 */
import passport from "passport";
import {
  Strategy as GoogleStrategy,
  Profile,
  VerifyCallback,
} from "passport-google-oauth20";
import { Role } from "@prisma/client";
import { env } from "./env";
import prisma from "./prisma";
import logger from "../utils/logger";

/**
 * Resolve (upsert) the app User for a verified Google profile. Kept separate so
 * it stays testable without a live passport handshake.
 */
async function upsertGoogleUser(profile: Profile) {
  const providerId = profile.id;
  const email = profile.emails?.[0]?.value?.toLowerCase();
  const name = profile.displayName || email || "Google User";

  // 1. Existing Google-linked account.
  const byProvider = await prisma.user.findUnique({ where: { providerId } });
  if (byProvider) return byProvider;

  // 2. Existing local account with the same email — link it to Google.
  if (email) {
    const byEmail = await prisma.user.findUnique({ where: { email } });
    if (byEmail) {
      return prisma.user.update({
        where: { id: byEmail.id },
        data: { provider: "google", providerId },
      });
    }
  }

  // 3. Brand-new OAuth user (no password).
  return prisma.user.create({
    data: {
      email: email ?? `${providerId}@google.local`,
      name,
      password: null,
      role: Role.USER,
      provider: "google",
      providerId,
    },
  });
}

/** True when GOOGLE_CLIENT_ID/SECRET were both set at boot (so the strategy above was registered). */
export const googleOAuthEnabled = Boolean(
  env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET,
);

if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        callbackURL: env.GOOGLE_CALLBACK_URL,
        scope: ["profile", "email"],
      },
      async (
        _accessToken: string,
        _refreshToken: string,
        profile: Profile,
        done: VerifyCallback,
      ) => {
        try {
          const user = await upsertGoogleUser(profile);
          done(null, user);
        } catch (err) {
          done(err as Error);
        }
      },
    ),
  );
  logger.info("Google OAuth strategy registered");
} else {
  logger.warn(
    "Google OAuth disabled: GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not set",
  );
}

passport.serializeUser((user, done) => {
  done(null, (user as { id: string }).id);
});

passport.deserializeUser(async (id: string, done) => {
  try {
    const user = await prisma.user.findUnique({ where: { id } });
    done(null, user ?? false);
  } catch (err) {
    done(err as Error);
  }
});

export default passport;
