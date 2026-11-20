FROM node:22-alpine AS base
WORKDIR /app
RUN npm install -g pnpm@12.21.0

FROM base AS builder
WORKDIR /app
COPY pnpm-workspace.yaml package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
RUN pnpm install --frozen-lockfile=false

COPY packages/shared ./packages/shared
COPY apps/api ./apps/api
RUN pnpm --filter @sinkro/shared build
RUN pnpm --filter @sinkro/api db:generate
RUN pnpm --filter @sinkro/api build

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app ./
EXPOSE 4000
CMD ["node", "apps/api/dist/server.js"]
