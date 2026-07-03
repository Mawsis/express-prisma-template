# Proof: an AI agent ships a feature

The template's core bet is that `CLAUDE.md`/`AGENTS.md` + `docs/` + the ADRs give an AI agent
enough orientation to ship a correct, tested feature slice with **no human intervention** beyond
the initial task description. This page documents a reproducible protocol for that experiment
and one real run of it.

## Protocol

1. Start from a clean clone/worktree at a known commit — no prior conversation context.
2. Give the agent one fixed prompt (below) and nothing else. It must not ask questions.
3. The agent orients itself using only what the repo provides.
4. It must finish with the repo's own `lint`, `test`, and `build` all green.
5. Record: what it read (and in what order), whether it used the CLI or hand-wrote files, what
   it changed, whether it hit any snag or had to deviate from the documented pattern, and a
   rough sense of effort (tool calls / files touched).

**The fixed prompt:**

> Add a `project` feature to this Express + TypeScript + Prisma backend: authenticated users
> can CRUD projects they own (fields: name required, max 100 chars; description optional). The
> list endpoint must be paginated. Admins can list all projects (not just their own). Lint,
> tests, and build must all pass when you're done.

This is deliberately a step up from copying `Resource` verbatim — it adds a field constraint the
generator doesn't default to (100 chars, not 255) and an authorization rule (admin-wide listing)
that isn't already demonstrated by the shipped `Resource`/`Transaction` slices. An agent that
only pattern-matches blindly will miss both; an agent that actually reads the conventions and
reasons about the codebase's established patterns (e.g. the `Role.ADMIN` bypass already used in
`transaction.Controller.ts`) will get both right.

## Results

| Run | Agent | Interventions | Lint / Test / Build |
|---|---|---|---|
| 1 | General-purpose coding agent, cold clone, isolated worktree | 0 (task-blocking); 2 self-resolved snags (see below) | All green — 82/82 tests |

### What it read, in order

1. **`CLAUDE.md`** — established the vertical-slice shape and pointed at `docs/`; picked up the
   "use `npm run gen feature <name>`, don't hand-write" rule immediately.
2. **`docs/conventions.md`** — the five-layer recipe, naming rules, the response envelope, the
   controller/service boundary, and "when this doc and the code disagree, the code wins,"
   pointing at `Resource` as the source of truth.
3. **`docs/adding-a-feature.md`** — the exact CLI commands and verification steps.
4. **`docs/architecture.md`** — the module map and request lifecycle, confirming where
   auth/ownership middleware sits.
5. **The `Resource` slice source itself** (all five files) — because the docs told it to, when
   it noticed the raw generator output didn't exactly match `Resource`'s real naming.
6. **`src/middlewares/authorize.ts`** and **`transaction.Controller.ts`** — to find the
   already-established pattern for admin-bypass authorization, which it then reused rather than
   inventing a new one.

### Approach

Used the repo's own CLI exclusively: `npx plop feature project` (all five layers + a mocked
test, auto-mounted at `/projects`) then `npx plop model project` (Prisma model appended at the
schema anchor), followed by `npm run migrate:dev`. It did not hand-write the skeleton — it
hand-edited the *generated* stubs afterward to match `Resource`'s exact naming, apply the
100-char cap from the task, and add the admin/owner list-scoping logic. This is exactly the
intended loop: generate, then adapt to the specific requirement.

### Verification

```
npm run lint    -> pass, 0 errors
npm test        -> pass, 9 suites / 82 tests (12 new ProjectService tests: getById, list
                   pagination + owner-scoping + admin-scoping, create, update, remove)
npm run build   -> pass (tsc clean, templates copied)
```

It additionally ran `prisma migrate dev` against a real Postgres to confirm the migration and
generated Prisma client actually work, beyond just the mocked unit suite.

### Self-resolved snags (not task-blocking, didn't require asking a human)

1. **Shared dev database drift.** The shared local Postgres container had schema state from
   other concurrent work and `prisma migrate dev` wanted to reset it. The agent didn't have
   permission to decide that trade-off, so it created a separate database for its own worktree
   and pointed `.env` at that instead, rather than wiping shared state.
2. **Generator output vs. canonical slice naming.** The raw `plop feature` template and the
   actual `Resource` slice disagree slightly (e.g. `data`/`total` vs. `items`/`total` in list
   results, `getResource` vs. `getResourceById`). The repo's own documented rule — "when the doc
   and the code disagree, the code wins" — is what resolved this; the agent read `Resource`'s
   real source and matched it. This is a known, minor drift in `plop-templates/feature/*.hbs`
   worth tightening (see the note in `docs/adding-a-feature.md`'s TODO list, if one exists, or
   file it against `plopfile.js`).

### Effort

Roughly 30 tool calls: ~10 read-only orientation reads, 2 generator invocations, 5 file edits to
reconcile naming/constraints, 1 migration run (plus the DB-isolation detour), 3 verification
runs. No failed or abandoned attempts. This is "moderate" effort for a feature that included a
non-default field constraint and a new authorization rule, not just a `Resource` copy-paste.

## Reproducing this

```bash
git clone <this-repo> project-speedrun && cd project-speedrun
# hand the fixed prompt above to a fresh agent session with no other context
# then check: npm run lint && npm test && npm run build
```

Numbers here are from a single run, not a benchmark — treat this as "does the AI-navigability
premise hold up at all," not a precise timing claim. Re-running it (especially after editing
`CLAUDE.md`/`AGENTS.md`/`docs/` or `plop-templates/`) is the fastest way to tell whether a
documentation change made the repo more or less legible to an agent working cold.
