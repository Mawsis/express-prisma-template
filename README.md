# Express Template

An **AI-navigable, batteries-included** Express + TypeScript + Prisma backend template.

Every feature is the same predictable **vertical slice** of five files, so both you and an
AI agent pattern-match instead of inventing structure — and a scaffolding CLI generates the
whole slice for you. The batteries you actually need in production (auth, payments, email,
background jobs, file uploads, caching) ship wired and working, demonstrated on two generic
example entities you replace with your own domain.

## What's in the box

| Area | What you get |
|------|--------------|
| **Auth** | JWT access + refresh tokens (short-TTL, Redis blacklist), cookie **and** Bearer, Google OAuth, password reset, `ADMIN`/`USER` roles + a generic `requireOwnership` guard |
| **Payments** | Stripe Checkout + webhook, hung off a generic `Transaction` entity |
| **Documents** | Puppeteer/EJS PDF generation (generic receipt) |
| **Email** | Nodemailer via a Bull queue, EJS templates |
| **Jobs** | Bull queues on Redis (email, PDF) |
| **Uploads** | Pluggable storage — local disk by default, S3-compatible driver via env; multer + sharp image processing |
| **Cross-cutting** | Zod-validated env (fail-fast), one response envelope, central error handler, Winston logging, helmet, Redis-backed rate limiting, distributed lock, `/health`, graceful shutdown |
| **DX** | Plop scaffolding CLI, Docker + compose, CI, mocked unit tests + real-DB smoke tests |

## Quick start

```bash
# 1. Install
npm install

# 2. Configure — copy the example and fill in the secrets
cp .env.example .env
# Generate the three required secrets:
#   openssl rand -hex 32   # JWT_SECRET, JWT_REFRESH_SECRET, SESSION_SECRET

# 3. Bring up Postgres + Redis (or point .env at your own)
docker compose up -d postgres redis

# 4. Run migrations + generate the Prisma client
npm run migrate:dev

# 5. Start the dev server (nodemon)
npm run dev
```

The API boots on `http://localhost:3000`. Check `GET /health` — it reports DB and Redis
reachability in the standard envelope.

> The app **fails to boot** if a required secret is missing or under 32 characters. That's
> deliberate: a template should never start with an insecure default.

## Add a feature (use the CLI — don't hand-write slices)

```bash
npm run gen feature invoice     # full slice: route + controller + service + validator + transform + test
npm run gen model invoice       # add a Prisma model, then: npm run migrate:dev
```

`gen feature` scaffolds all five layers, a mocked test, and auto-mounts the router in
`src/routes/index.ts`. Per-layer generators exist too: `gen route`, `gen middleware`,
`gen validator`. See [docs/adding-a-feature.md](./docs/adding-a-feature.md).

## The example domain (replace it)

The template ships three generic entities meant to be swapped for your own:

- **User** — the auth subject and owner of things.
- **Resource** — an ownable "thing" with a CRUD slice + uploads. The canonical worked example;
  copy its slice when in doubt.
- **Transaction** — a payment event; the home for the Stripe + PDF-receipt + email batteries.

Delete these and generate your own with the CLI once you understand the pattern.

## The response envelope

Every response — success and error — uses one shape:

```jsonc
{ "success": true,  "data": <T>,  "error": null,  "meta": { /* optional pagination */ } }
{ "success": false, "data": null, "error": "message" }
```

Controllers respond only via `res.ok(data, meta?)` / `res.fail(msg, status)`.

## Scripts

| Script | Does |
|--------|------|
| `npm run dev` | Dev server with reload (nodemon) |
| `npm run build` | Compile to `dist/` + copy EJS templates |
| `npm start` | Run the built server |
| `npm test` | Mocked-Prisma unit suite (no DB needed) |
| `npm run test:smoke` | Real-DB critical-path smoke tests |
| `npm run test:coverage` | Coverage report |
| `npm run lint` | ESLint (enforces the file-length cap) |
| `npm run gen <generator>` | Plop scaffolding CLI |
| `npm run migrate:dev` | Create + apply a migration (dev) |
| `npm run seed` | Seed dev data |

## Testing

- **Unit** (`npm test`) — mocked Prisma (`jest-mock-extended`), fast, no database. This is what CI runs.
- **Smoke** (`npm run test:smoke`) — a few real-DB tests (auth, Resource CRUD + ownership) against a
  running Postgres, to catch wiring/query bugs mocks can't. See ADR-0006.

## Deployment

Host-agnostic. Build the Docker image and run it anywhere:

```bash
docker build -t my-app .
```

The container runs `prisma migrate deploy` then starts the server. CI (`.github/workflows/ci.yml`)
builds, lints, tests, and builds the image — it has **no hardcoded deploy target**; wire your own.

> The Dockerfile installs Chromium for the PDF battery. If you drop PDF generation you can drop
> Chromium (~150MB) too.

## Documentation

- **[CLAUDE.md](./CLAUDE.md)** / **AGENTS.md** — orientation for AI agents (read first).
- **[docs/conventions.md](./docs/conventions.md)** — the full vertical-slice recipe.
- **[docs/adding-a-feature.md](./docs/adding-a-feature.md)** — CLI walkthrough.
- **[docs/architecture.md](./docs/architecture.md)** — module map + request lifecycle.
- **[CONTEXT.md](./CONTEXT.md)** + **[docs/adr/](./docs/adr/)** — the decisions and their rationale.

## License

MIT
