# syntax=docker/dockerfile:1
# Production image for apps/api (NestJS + Prisma 7 + Playwright Chromium for PDF).
# Build from the repo root: docker build -f apps/api/Dockerfile .
ARG NODE_IMAGE=node:22-bookworm-slim
# Placeholder only so `prisma generate` can load prisma.config.ts; never used to connect.
ARG BUILD_DATABASE_URL=postgresql://build:build@localhost:5432/build

FROM ${NODE_IMAGE} AS build
ARG BUILD_DATABASE_URL
# Prisma picks its schema-engine binary by the detected OpenSSL version (needs `openssl`).
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_OPTIONS=--max-old-space-size=1024 \
    NPM_CONFIG_UPDATE_NOTIFIER=false
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY packages/contracts/package.json packages/contracts/
RUN npm ci --no-audit --no-fund --include-workspace-root -w @tpn/api -w @tpn/contracts
COPY packages/contracts packages/contracts
COPY apps/api apps/api
RUN npm run build -w @tpn/contracts \
 && DATABASE_URL=$BUILD_DATABASE_URL npm run build -w @tpn/api

# Production dependencies only, plus the Prisma CLI (needed for `migrate deploy` at start).
FROM ${NODE_IMAGE} AS prod-deps
# Prisma picks its schema-engine binary by the detected OpenSSL version (needs `openssl`).
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NPM_CONFIG_UPDATE_NOTIFIER=false
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY packages/contracts/package.json packages/contracts/
RUN npm ci --omit=dev --no-audit --no-fund -w @tpn/api -w @tpn/contracts \
 && PRISMA_VERSION=$(node -p "require('./package-lock.json').packages['node_modules/prisma'].version") \
 && npm install --no-save --omit=dev --no-audit --no-fund -w @tpn/api "prisma@${PRISMA_VERSION}" \
 && npm cache clean --force

FROM ${NODE_IMAGE} AS runtime
# Prisma picks its schema-engine binary by the detected OpenSSL version (needs `openssl`).
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    TZ=Asia/Ho_Chi_Minh \
    API_PORT=4000 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    NPM_CONFIG_UPDATE_NOTIFIER=false
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
# Headless Chromium + OS libraries for PDF reports (DECISIONS #37). Missing Chromium => PDF 503.
RUN npx playwright install --with-deps --only-shell chromium \
 && rm -rf /var/lib/apt/lists/* /root/.npm /tmp/* \
 && chmod -R a+rX /ms-playwright
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/packages/contracts/package.json ./packages/contracts/package.json
COPY --from=build /app/packages/contracts/dist ./packages/contracts/dist
COPY --from=build /app/apps/api/package.json /app/apps/api/prisma.config.ts ./apps/api/
COPY --from=build /app/apps/api/prisma ./apps/api/prisma
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY infra/docker/api-entrypoint.sh /usr/local/bin/api-entrypoint
RUN sed -i 's/\r$//' /usr/local/bin/api-entrypoint && chmod 0755 /usr/local/bin/api-entrypoint
ARG APP_COMMIT=unknown
ENV APP_COMMIT=$APP_COMMIT
USER node
EXPOSE 4000
# Readiness: /health runs SELECT 1 and returns 503 when the database is unreachable.
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.API_PORT||4000)+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
ENTRYPOINT ["api-entrypoint"]
CMD ["node", "apps/api/dist/src/main.js"]
