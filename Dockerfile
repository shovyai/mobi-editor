# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS source
WORKDIR /app
RUN corepack enable
COPY . .

FROM source AS build
# sharp uses its platform-specific optional packages for Linux glibc (amd64/arm64).
RUN pnpm install --frozen-lockfile
ENV VITE_APP_BASE_PATH=/ \
    VITE_ASSET_LIBRARY_ENABLED=true \
    VITE_WECHAT_DRAFT_ENABLED=true \
    VITE_IMG_THUMBS=true
RUN pnpm --filter @mobi/web build:only
RUN pnpm --filter @mobi/api build

FROM source AS production-dependencies
RUN pnpm --filter @mobi/api install --prod --frozen-lockfile

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    DEPLOYMENT_MODE=self-hosted \
    HOST=0.0.0.0 \
    PORT=8080 \
    DATA_DIR=/data \
    STATIC_WEB_DIR=/app/web-dist
RUN mkdir /data && chown node:node /data
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY --from=production-dependencies /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/migrations ./apps/api/migrations
COPY --from=build /app/apps/web/dist ./web-dist
USER node
EXPOSE 8080
VOLUME /data
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/health').then(r => { if (!r.ok) process.exit(1) }).catch(() => process.exit(1))"]
CMD ["node", "apps/api/dist/index.js"]
