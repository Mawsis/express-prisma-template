# CONTEXT — ExpressTemplate

An opinionated, AI-navigable Express + TypeScript + Prisma backend template, extracted from
a private production codebase (a parking-marketplace backend, referred to below as "the source
app" — 264 commits, Dec 2024–Dec 2025). The template keeps the proven "bones" of that codebase
and sheds its organic sprawl.

## Decision index

| # | Decision | ADR |
|---|----------|-----|
| 1 | Template serves three goals at once (AI-navigable + batteries + self-documenting) | 0001 |
| 2 | Keep every battery; strip the parking domain to a generic `Resource` + `Transaction` | 0002 |
| 3 | Scaffolding CLI built on Plop (`gen feature` + per-layer) | 0003 |
| 4 | Short-TTL access tokens + refresh flow; fail-open blacklist | 0004 |
| 5 | Controllers may query; guarded by a hard file-length lint | 0005 |
| 6 | Mocked-Prisma unit tests + a few real-DB smoke tests | 0006 |
| 7 | Pluggable storage: local default, S3-ready | 0007 |
| 8 | `Transaction.amount` is an integer (cents), not a Float | 0008 |

Non-ADR decisions (no material trade-off): `{success,data,error,meta}` envelope; `ADMIN`/`USER`
+ `requireOwnership`; four security fixes (env validation, CORS allowlist, drop `xss-clean`/
`mongo-sanitize`, helmet); Redis distributed lock; rich `docs/` + thin `CLAUDE.md`/`AGENTS.md`;
host-agnostic Docker deploy; hygiene cleanups (single mail path, `/health`, deduped types, rate
limiter on).

## Purpose

The template serves three goals simultaneously (decided together, see ADR-0001):

1. **AI-navigable scaffold** — rigid, predictable per-feature vertical slices and a conventions
   doc (`CLAUDE.md` / `AGENTS.md`) the AI reads before generating code. The win is consistency
   an AI agent can pattern-match.
2. **Batteries-included starter** — auth, email, queues, uploads, Docker, CI wired and working,
   so it can be cloned for real projects. The batteries double as working reference
   implementations the AI adapts.
3. **Self-documenting reference** — `CONTEXT.md` + ADRs + a rich `docs/` set capturing the
   conventions and the trade-offs behind them.

These are pursued together, not as alternatives — the rigid conventions that make it AI-navigable
are the same ones the [[Batteries]] demonstrate and the CLI depends on.

## Scope: keep everything, genericize it

No subsystem from `the source app` is dropped. Every battery is **kept and remodeled from
parking-specific to domain-generic** so it drops into any app (see ADR-0002):

- Stripe payments — kept, decoupled from "booking".
- PDF generation (Puppeteer/EJS) — kept, decoupled from "contract".
- Email + Bull queue — kept, templates generic.
- Uploads (multer+sharp) — kept (already generic).
- Auth: JWT+cookie+OAuth+device tokens+password reset — kept (already generic).
- Caching, logging, RBAC, rate limiting — kept.

The parking **domain model** (Parking, Booking, Invoice, Promo, Supplement, …) is NOT kept as
domain; it is replaced by a generic example slice that exercises the same machinery.

## Glossary

<!-- Terms resolved during grilling go here. Domain-meaningful only — no implementation detail. -->

### Vertical slice
A single feature implemented across the canonical layers: `routes → controller → service →
validator → transformer`, with one file per layer named `{feature}.{Layer}.ts` (e.g.
`booking.Controller.ts`). The unit an AI agent scaffolds when adding a feature.

### Layer
One of the fixed roles in a vertical slice: **Route** (HTTP wiring + middleware chain),
**Controller** (request orchestration, `(req,res,next)` + try/catch), **Service** (business
logic + Prisma access), **Validator** (Zod schema), **Transformer** (DB entity → API shape).

### Controller/Service boundary
Controllers **may** do simple direct Prisma reads; **business logic and multi-step / write
operations belong in services**. This is a deliberate, zero-ceremony-CRUD choice (see ADR-0005) —
NOT a strict "no Prisma in controllers" rule. Because this exact boundary let the source app's
controllers grow to 3080 lines, it is backstopped by a **hard file-length lint rule** (per global
`coding-style.md`: ~200–400 lines typical, **800 hard max**) that fails CI: the boundary is fuzzy,
the file size is not. When a controller nears the limit, its logic must be pushed down into a
service.

### Batteries
The cross-cutting subsystems shipped wired-and-working: auth (JWT+cookie+OAuth), email (queue +
templates), background jobs (Bull), uploads (multer+sharp), caching (Redis), logging (Winston).

### Resource
The generic example entity — an ownable "thing" in the app. Has an owner (User), supports
uploads/attachments, and is the subject of a simple CRUD vertical slice. This is the neutral
stand-in for the source app's `Parking`. It exists to demonstrate the canonical [[Vertical slice]] and
ownership-based RBAC without any parking-specific meaning.

### Transaction
The generic example payment event — "someone paid for something." A Transaction references a
User and (optionally) a Resource, carries an amount, and is what the heavy batteries hang off:
Stripe charges create it, a PDF **receipt** is generated for it, and a confirmation **email** is
sent on completion. Neutral stand-in for the source app's `Booking` + `Payment`. It exists so the
payment / PDF / notification batteries have a self-explanatory home.

### Receipt
The generic generated PDF document for a completed [[Transaction]]. Neutral stand-in for
The source app's `contract` PDF. Demonstrates the Puppeteer/EJS PDF-generation battery.

## Domain model (example, replaceable)

The template ships exactly TWO domain entities beyond `User`, both generic and meant to be
replaced when you build a real app:

- **User** — auth subject + owner. Roles: `ADMIN` / `USER` (see [[Role]]).
- **Resource** — ownable thing; simple CRUD slice + uploads. The 90%-case pattern an AI copies.
- **Transaction** — payment event; the home for Stripe + PDF receipt + confirmation email.

`Resource` and `Transaction` are the only worked examples. Everything else in `the source app`
(Invoice, Promo, Supplement, Extension, Feedback, Verification, VisitorSession, …) is dropped;
its machinery survives generically through these two entities.

### Role
Authorization is deliberately simple: two roles, `ADMIN` and `USER`, plus a generic
[[Ownership guard]]. Replaces the source app's domain-hardwired `ADMIN`/`PARKING_OWNER`/`CLIENT` and its
parking-specific `isParkingOwner` check.

### Ownership guard
A single reusable middleware — `requireOwnership(model, paramName)` — that loads the record and
checks `record.ownerId === req.user.id` (ADMIN bypasses). Replaces the source app's per-domain owner
checks. Works for any entity that has an `ownerId`.

## Security posture (fixes vs. the source app)

The template fixes four verifiable defects inherited from `the source app`:

1. **Fail-fast env validation** — env is validated with Zod at boot; secrets have NO fallback
   (the source app defaulted `JWT_SECRET="default_secret"`). Missing/weak secrets crash the process.
2. **Locked-down CORS** — origins come from an env allowlist (`CLIENT_URL` / comma list); the
   "reflect any origin with credentials:true" behavior and its fallback middleware are removed.
3. **Modern security libs** — drop `xss-clean` (deprecated) and `express-mongo-sanitize`
   (irrelevant; no Mongo). Use `helmet` + a maintained sanitization approach.
4. **Short-TTL tokens + documented fail-open blacklist** — see [[Token model]].

### Token model
Access tokens are **short-lived** (~15 min) with a refresh flow, so the Redis-backed revocation
blacklist can safely **fail open** during a Redis outage: a stale token self-expires in minutes.
This replaces the source app's single 24h token + silent fail-open (where a revoked token was honored
for up to 24h). Adds a refresh-token endpoint the source app lacked. See ADR-0004.

## Response envelope

Every API response — success and error — uses one shape:

```
{ success: boolean, data: T | null, error: string | null, meta?: {...} }
```

Enforced by `res.ok(data, meta?)` and `res.fail(message, status)` helpers (a small response
middleware). `meta` carries pagination. This replaces the source app's drift (raw objects vs `{status,
data}` vs `{status, message, user}`) and matches the global `patterns.md` API-response rule. The
error handler emits the same envelope (`{success:false, error}`), so clients and the AI parse one
shape everywhere. Consequence: **every** controller response is enveloped; entities still pass
through their [[Transformer]] first.

## Testing strategy

The source app shipped **zero** tests (only a `jest-mock-extended` `setup.ts`) while CI ran `npm test`.
The template fixes this:

- **Main suite: unit tests with mocked Prisma** (`jest-mock-extended`) for services/controllers.
  Fast, no DB in CI.
- **Safety net: a few real-DB smoke tests** (supertest against a real test Postgres) for the
  critical paths only — auth login, Resource create+ownership, Transaction+payment — to catch the
  wiring/query bugs mocks cannot.
- **CLI scaffolds a mocked `.test.ts` per feature** so coverage keeps pace with generated code and
  the AI has a test pattern to copy.

Coverage threshold is NOT hard-enforced in CI (soft 80% goal); the mocked-vs-real gap is
explicitly accepted and covered by the smoke tests. See ADR-0006.

## Cleanups vs. the source app (no trade-off; just hygiene)

- **Single mail path** — always enqueue via the Bull email queue; the direct `mailService.sendMail`
  path and the 4-path template-resolution fallback are removed. Templates resolve from one dir.
- **`/health` + graceful shutdown** — `GET /health` checks DB + Redis; a SIGTERM handler drains the
  HTTP server and Bull queues before exit (the source app had neither).
- **One Express type augmentation** — `Request.user` is declared once in `src/types/`, not also
  inline in `server.ts` (the source app duplicated it).
- **Rate limiter ON, Redis-backed** — enabled by default (the source app commented it out) with a shared
  Redis store so limits hold across instances.

## Documentation surface

- **Thin pointer file**, exposed as both `CLAUDE.md` and `AGENTS.md` (cross-tool standard) — a
  short entry file that orients an AI/human and links into `docs/`.
- **Rich `docs/`** — `conventions.md` (the vertical-slice recipe, naming, envelope, layer
  boundary), `adding-a-feature.md` (CLI-first walkthrough), `architecture.md`.
- **Anti-staleness rule**: docs reference the **CLI** and the **`Resource`/`Transaction` example
  slice** as the source of truth rather than transcribing code. The example slice IS the living
  spec; "run `npm run gen feature`, here's what it emits" replaces pasted code that would drift.
- `CONTEXT.md` (this file) + `docs/adr/` stay human/decision-facing — separate audience from the
  AI codegen instructions.

## Distributed-safe primitives

The template targets multi-instance deploys, so the source app's single-process primitives are replaced:

- **Locking**: a **Redis distributed lock** (redlock / `SET NX PX`) replaces the source app's in-memory
  `Map` lock (which self-admitted "use Redis in production"). Consistent with the Redis-backed rate
  limiter and token blacklist. Guards upload races (avatar/file overwrite).
- **File storage**: a **pluggable storage interface** (`put/get/delete/url`) with a **local-disk
  driver** as the zero-config default and an **S3-compatible driver** swappable via env. Replaces
  the source app's local-disk-only `UPLOADS_DIR` approach, which breaks across instances without a shared
  volume. Local works on day-one clone; S3 for real deploys. See ADR-0007.

## Deployment

Host-agnostic. Ship a clean multi-stage **Dockerfile** + **docker-compose** (app + Postgres +
Redis) that runs anywhere, and a CI workflow that **builds + tests + pushes an image** — with NO
hardcoded deploy target (the source app hardcoded SSH-into-VPS + git-pull). The user wires their own host.

- The Dockerfile installs **Chromium** solely for the Puppeteer PDF battery; documented as such so
  a project that drops PDF generation can drop Chromium (~150MB) too.
- Migrations run on container start (`prisma migrate deploy`), as in the source app.

## The CLI

The template ships a **Plop-based scaffolding CLI** (ADR-0003) that generates and wires the pieces
of a [[Vertical slice]] so a developer — or an AI agent — never hand-wires boilerplate. It is a
*second consumer* of the same rigid naming/file conventions the AI reads: the conventions must be
mechanical enough that a generator emits them and a human predicts them.

Commands (wrapped behind `npm run gen ...`):

- `gen feature <name>` — the headline: full slice (route + controller + service + validator +
  transformer + Prisma model stub) **auto-mounted** into `routes/index.ts`, plus a mocked
  `.test.ts`. One command → working, enveloped CRUD endpoint.
- `gen route <name>` / `gen middleware <name>` / `gen validator <name>` / `gen model <name>` —
  per-layer generators for surgical additions to an existing feature.

Mechanism: Plop `.hbs` templates in one dir; Plop's `append` action handles the `routes/index.ts`
injection at an anchor comment. This introduces Handlebars alongside the runtime EJS (email/PDF) —
they never overlap. The CLI-generated pass-through methods are also what make the permissive
[[Controller/Service boundary]] safe to keep.
