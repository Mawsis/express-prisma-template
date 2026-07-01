# The template serves three goals at once: AI-navigable, batteries-included, and self-documenting

We are extracting a reusable Express + TypeScript + Prisma template from the production
`parkhit-backend` codebase. Rather than pick one purpose, we deliberately optimize for all three
at once: (1) an **AI-navigable scaffold** with rigid, predictable per-feature vertical slices;
(2) a **batteries-included starter** with auth, email, queues, uploads, Docker and CI wired and
working; and (3) **self-documenting reference** via `CONTEXT.md` + ADRs. These reinforce rather
than conflict: the rigid conventions that make it AI-navigable also make the batteries readable
as reference implementations, and are the same conventions a scaffolding CLI depends on.

## Consequences

- Conventions must be mechanical enough to be emitted by a generator and predicted by a human/AI.
- The batteries double as worked examples, so they must be clean, not just functional.
