/**
 * Apply a transformer function to a single entity, an array of entities, or null.
 * Every entity is shaped through its transformer before being enveloped, so the
 * API never leaks raw Prisma rows.
 *
 *   transform(user, userTransform)      -> shaped object
 *   transform(users, userTransform)     -> array of shaped objects
 *   transform(null, userTransform)      -> null
 */
export function transform<In, Out>(
  data: In[],
  transformer: (item: In) => Out,
): Out[];
export function transform<In, Out>(
  data: In | null | undefined,
  transformer: (item: In) => Out,
): Out | null;
export function transform<In, Out>(
  data: In | In[] | null | undefined,
  transformer: (item: In) => Out,
): Out | Out[] | null {
  if (Array.isArray(data)) return data.map(transformer);
  return data ? transformer(data) : null;
}
