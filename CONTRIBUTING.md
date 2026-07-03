# Contributing

Thanks for considering a contribution. This is a template repo, so
contributions should improve the *pattern* everyone who generates a project
from it inherits — not just fix a one-off bug.

## Setup

```bash
npm install
cp .env.example .env
# generate the three required secrets:
#   openssl rand -hex 32   # JWT_SECRET, JWT_REFRESH_SECRET, SESSION_SECRET
docker compose up -d postgres redis
npm run migrate:dev
npm run dev
```

See the [README](./README.md) Quick Start for details.

## Before you write code

Read [CLAUDE.md](./CLAUDE.md) and [docs/conventions.md](./docs/conventions.md)
first. The whole point of this template is that every feature is the same
five-file vertical slice — changes should reinforce that pattern, not work
around it.

**Never hand-write a vertical slice.** Use the CLI:

```bash
npm run gen feature <name>
```

See [docs/adding-a-feature.md](./docs/adding-a-feature.md) for the full
walkthrough. If you're changing the *generator itself* (`plopfile.js`,
`plop-templates/`), regenerate a throwaway feature to confirm the anchors
still inject correctly before opening a PR.

## Making changes

- Keep controllers under 400 lines and other files under 800 (lint-enforced —
  see ADR-0005).
- Business logic and writes belong in a `Service`, not a `Controller`.
- Respond only via `res.ok(data, meta?)` / `res.fail(msg, status)` — never
  build the envelope by hand.
- If a decision needs explaining (a trade-off, a "why not the obvious way"),
  add or update an ADR under `docs/adr/` rather than a large code comment.

## Before opening a PR

```bash
npm run lint
npm test
npm run build
```

All three must pass. If you touched anything DB- or Redis-facing, also run:

```bash
docker compose up -d postgres redis
npm run test:smoke
```

## Commit style

This repo uses short, typed commit messages: `feat:`, `fix:`, `docs:`,
`test:`, `chore:`, `refactor:`. Explain the *why* in the body when it isn't
obvious from the diff.

## Opening the PR

Fill in the PR template checklist. Describe what changed and why, not just
what — reviewers can read the diff for "what."
