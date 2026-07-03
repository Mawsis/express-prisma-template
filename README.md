# Express Prisma Template

[![CI](https://github.com/Mawsis/express-prisma-template/actions/workflows/ci.yml/badge.svg)](https://github.com/Mawsis/express-prisma-template/actions/workflows/ci.yml)
[![CodeQL](https://github.com/Mawsis/express-prisma-template/actions/workflows/codeql.yml/badge.svg)](https://github.com/Mawsis/express-prisma-template/actions/workflows/codeql.yml)
[![Node](https://img.shields.io/badge/node-%3E%3D20-brightgreen)](package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

An **AI-navigable, batteries-included** Express + TypeScript + Prisma backend template.

Every feature is the same predictable **vertical slice** of five files, so both you and an
AI agent pattern-match instead of inventing structure — and a scaffolding CLI generates the
whole slice for you. The batteries you actually need in production (auth, payments, email,
background jobs, file uploads, caching) ship wired and working, demonstrated on two generic
example entities you replace with your own domain.

![Scaffolding a feature slice with the CLI](docs/assets/demo.gif)

## Why this template

- **Predictable vertical slices** — every feature is the same five files, named the same
  way, wired the same way. You (or an AI agent) pattern-match instead of inventing structure.
- **Batteries wired, not stubbed** — auth, payments, queues, uploads, and docs actually work
  out of the box; they're reference implementations, not TODOs.
- **AI-navigable by design** — `CLAUDE.md`/`AGENTS.md` + `docs/` + ADRs mean an agent can
  orient itself and ship a correct feature slice with no extra hand-holding. See
  [Proof](#proof-an-ai-agent-ships-a-feature) below.

## Contents

- [What's in the box](#whats-in-the-box)
- [Prerequisites](#prerequisites)
- [Quick start](#quick-start)
- [Architecture](#architecture)
- [Add a feature](#add-a-feature-use-the-cli--dont-hand-write-slices)
- [The example domain](#the-example-domain-replace-it)
- [The response envelope](#the-response-envelope)
- [Scripts](#scripts)
- [Testing](#testing)
- [Deployment](#deployment)
- [Proof: an AI agent ships a feature](#proof-an-ai-agent-ships-a-feature)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [License](#license)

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
| **API docs** | OpenAPI 3.0 + Swagger UI at `/docs`, generated straight from the Zod validators (no separate schema to drift) |
| **DX** | Plop scaffolding CLI, Docker + compose, CI (lint/test/coverage + real-DB smoke + CodeQL), mocked unit tests + real-DB smoke tests |

## Prerequisites

- **Node.js 20+**
- **Docker** + Docker Compose (for Postgres + Redis)
- npm (ships with Node)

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
reachability in the standard envelope. Browse `GET /docs` for interactive Swagger UI, generated
from the Zod validators.

> The app **fails to boot** if a required secret is missing or under 32 characters. That's
> deliberate: a template should never start with an insecure default.

## Architecture

A request flows straight down the same five layers every slice uses, then the response
envelope flows back up. Full module map + request lifecycle: [docs/architecture.md](./docs/architecture.md).

```mermaid
flowchart TD
    A[HTTP request] --> B["Global middleware<br/>helmet · cors · rate limiter · envelope"]
    B --> C["Route<br/>authenticate → validate → authorize"]
    C --> D["Controller<br/>thin, asyncHandler-wrapped"]
    D --> E["Service<br/>business logic + Prisma"]
    E -.-> F[Stripe]
    E -.-> G["Bull queues<br/>email · pdf"]
    E --> H["Transform<br/>DB entity → API DTO"]
    H --> I["res.ok(dto, meta?)"]

    D -- throws AppError --> J[errorHandler]
    E -- throws AppError --> J
    J --> K["res.fail(message, status)"]
```

Every response — success (`I`) or failure (`K`) — uses the same envelope shape, so clients
and AI agents parse one response shape everywhere.

## Add a feature (use the CLI — don't hand-write slices)

```bash
npm run gen feature invoice     # full slice: route + controller + service + validator + transform + test
npm run gen model invoice       # add a Prisma model, then: npm run migrate:dev
```

`gen feature` scaffolds all five layers, a mocked test, and auto-mounts the router in
`src/routes/index.ts` — it also registers a starter OpenAPI path in `src/docs/openapi.ts`, so
the new slice shows up at `/docs` the moment it's generated. Per-layer generators exist too:
`gen route`, `gen middleware`, `gen validator`. See [docs/adding-a-feature.md](./docs/adding-a-feature.md).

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
| `npm run test:watch` | Unit suite in watch mode |
| `npm run test:smoke` | Real-DB critical-path smoke tests |
| `npm run test:coverage` | Coverage report (CI-enforced floor, see `jest.config.js`) |
| `npm run lint` | ESLint (enforces the file-length cap) |
| `npm run gen <generator>` | Plop scaffolding CLI |
| `npm run prisma:generate` | Regenerate the Prisma client |
| `npm run migrate:dev` | Create + apply a migration (dev) |
| `npm run migrate:deploy` | Apply pending migrations (prod/CI) |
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

## Proof: an AI agent ships a feature

The whole point of the CLAUDE.md/AGENTS.md + `docs/` + ADR setup is that an AI agent can orient
itself in this repo with no extra hand-holding and ship a correct, tested feature slice using
only the CLI and the conventions doc. [docs/proof.md](./docs/proof.md) documents a reproducible
protocol for that experiment and the results of running it.

## Documentation

- **[CLAUDE.md](./CLAUDE.md)** / **[AGENTS.md](./AGENTS.md)** — orientation for AI agents (read first).
- **[docs/conventions.md](./docs/conventions.md)** — the full vertical-slice recipe.
- **[docs/adding-a-feature.md](./docs/adding-a-feature.md)** — CLI walkthrough.
- **[docs/architecture.md](./docs/architecture.md)** — module map + request lifecycle.
- **[docs/proof.md](./docs/proof.md)** — the AI-agent speedrun protocol + results.
- **[CONTEXT.md](./CONTEXT.md)** + **[docs/adr/](./docs/adr/)** — the decisions and their rationale.

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](./CONTRIBUTING.md) for setup and the PR
checklist. Please read [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) too.

Found a security issue? Please don't open a public issue — see [SECURITY.md](./SECURITY.md)
for how to report it privately.

## License

[MIT](./LICENSE)
