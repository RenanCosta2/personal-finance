# ============================================================================
# Dockerfile Multi-Stage — API (Fastify + TypeScript + Prisma + PostgreSQL 16)
# Build a partir da raiz do monorepo:
#   docker build -f apps/api/Dockerfile -t financas-pessoais-api .
# ============================================================================

# --- Stage 1: Build (compilacao TS + Prisma Client) ---
FROM node:22-alpine AS builder

RUN apk add --no-cache openssl libc6-compat

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/

RUN npm ci --workspace=apps/api --include-workspace-root=false

COPY apps/api/tsconfig.json ./apps/api/
COPY apps/api/prisma ./apps/api/prisma
COPY apps/api/src ./apps/api/src

RUN npm --workspace=apps/api run build

# --- Stage 2: Production dependencies only ---
FROM node:22-alpine AS prod-deps

RUN apk add --no-cache openssl libc6-compat

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/api/prisma/schema.prisma ./apps/api/prisma/schema.prisma

RUN npm ci --workspace=apps/api --include-workspace-root=false --omit=dev \
  && npx --workspace=apps/api prisma generate

# --- Stage 3: Runtime minimo com usuario non-root ---
FROM node:22-alpine AS runner

RUN apk add --no-cache openssl libc6-compat

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3333

WORKDIR /app

COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder --chown=node:node /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder --chown=node:node /app/apps/api/dist ./apps/api/dist

WORKDIR /app/apps/api

USER node

EXPOSE 3333

CMD ["node", "dist/server.js"]
