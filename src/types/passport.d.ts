import "passport";

/**
 * Reconcile Passport's `Express.User` with the app's `Express.AuthUser`.
 *
 * `@types/passport` declares an empty `Express.User` and types `req.user` as it.
 * The template's `express.d.ts` types `req.user` as `AuthUser`. Without this
 * bridge, Passport's empty `User` shadows `AuthUser` and `req.user.id` / `.role`
 * stop type-checking across every authenticated controller. Making `User` extend
 * `AuthUser` is additive (no frozen file changes) and restores the fields.
 */
declare global {
  namespace Express {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-empty-interface
    interface User extends AuthUser {}
  }
}

export {};
