FROM node:22-alpine AS base
WORKDIR /app
RUN npm install -g pnpm@12.21.0

FROM base AS builder
WORKDIR /app
COPY pnpm-workspace.yaml package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/player/package.json ./apps/player/
RUN pnpm install --frozen-lockfile=false

COPY packages/shared ./packages/shared
COPY apps/player ./apps/player
RUN pnpm --filter @sinkro/shared build
RUN pnpm --filter @sinkro/player build

FROM nginx:alpine AS runner
COPY --from=builder /app/apps/player/dist /usr/share/nginx/html/player
COPY <<EOF /etc/nginx/conf.d/default.conf
server {
    listen 5173;
    location = /player/index.html {
        alias /usr/share/nginx/html/player/index.html;
        add_header Cache-Control "no-cache, no-store, must-revalidate";
    }
    location /player/assets/ {
        alias /usr/share/nginx/html/player/assets/;
        add_header Cache-Control "public, max-age=31536000, immutable";
    }
    location /player/ {
        alias /usr/share/nginx/html/player/;
        add_header Cache-Control "no-cache";
        try_files \$uri \$uri/ /player/index.html;
    }
}
EOF
EXPOSE 5173
CMD ["nginx", "-g", "daemon off;"]
