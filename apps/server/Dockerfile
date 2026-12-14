# syntax=docker/dockerfile:1

# --- Stage 1: Build @eiclashtracker/server ---
FROM node:22-alpine AS builder

WORKDIR /app

# Copy workspace manifests first for Docker layer caching
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/data/package.json packages/data/package.json
COPY packages/core/package.json packages/core/package.json
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json

RUN npm ci

# Copy sources required to typecheck and bundle the server
COPY packages/data packages/data
COPY packages/core packages/core
COPY apps/server apps/server

RUN npm run build -w @eiclashtracker/server

# --- Stage 2: Minimal production runtime ---
FROM node:22-alpine AS runner

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3001

WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/data/package.json packages/data/package.json
COPY packages/core/package.json packages/core/package.json
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json

RUN npm ci --omit=dev --workspace=@eiclashtracker/server --ignore-scripts

# Copy versioned dataset files served by /api/dataset, /api/id-map, /api/discounts
COPY packages/data packages/data

# Copy built server bundle and SQL migrations
COPY --from=builder /app/apps/server/dist apps/server/dist

USER node

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/server/dist/index.js"]
