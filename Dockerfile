# syntax=docker/dockerfile:1
#
# Multi-stage build for the Express + TypeScript + Prisma template.
# Host-agnostic: no VPS/ssh/registry assumptions. Runs anywhere a container runs.
#
# Chromium note: Puppeteer (the PDF-receipt battery) needs a real browser. Rather
# than let Puppeteer download its own Chromium (~150MB, glibc-linked, breaks on
# alpine's musl), we install the distro chromium once and point Puppeteer at it via
# PUPPETEER_EXECUTABLE_PATH. PUPPETEER_SKIP_CHROMIUM_DOWNLOAD keeps `npm ci` from
# fetching a second copy. Chromium is ONLY exercised by the PDF battery; drop these
# lines if you remove PDF generation.

# ── Stage 1: build ──────────────────────────────────────────────────────────
FROM node:20-alpine AS build
WORKDIR /app

# Puppeteer: use the system chromium, don't download one.
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser

# Chromium + the fonts/libs it needs to render PDFs headlessly.
RUN apk add --no-cache \
    chromium \
    nss \
    freetype \
    harfbuzz \
    ca-certificates \
    ttf-freefont

# Install deps against the lockfile first for better layer caching.
COPY package.json package-lock.json ./
RUN npm ci

# Prisma client must be generated from the schema before tsc sees the imports.
COPY prisma ./prisma
RUN npx prisma generate

# Source + build config, then compile and copy the .ejs templates into dist.
COPY tsconfig.json ./
COPY scripts ./scripts
COPY src ./src
RUN npm run build

# Drop devDependencies so the runtime stage carries prod deps only.
RUN npm prune --production

# ── Stage 2: runtime ────────────────────────────────────────────────────────
FROM node:20-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser

# The runtime browser + the tini init for correct signal handling (graceful shutdown).
RUN apk add --no-cache \
    chromium \
    nss \
    freetype \
    harfbuzz \
    ca-certificates \
    ttf-freefont \
    tini

# Carry the pruned deps, compiled output, prisma schema (needed by migrate deploy),
# and the generated client from the build stage.
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma

# Run as the unprivileged user shipped in the node image.
USER node

EXPOSE 3000

# tini reaps zombie chromium processes and forwards SIGTERM for graceful shutdown.
ENTRYPOINT ["/sbin/tini", "--"]

# Apply pending migrations, then boot the compiled server.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
