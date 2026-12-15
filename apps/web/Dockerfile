# syntax=docker/dockerfile:1
# Production image for apps/web (Next.js standalone output).
# Build from the repo root: docker build -f apps/web/Dockerfile .
# NEXT_PUBLIC_* values are inlined at build time: rebuild the image to change them.
ARG NODE_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 \
    NODE_OPTIONS=--max-old-space-size=2048 \
    NPM_CONFIG_UPDATE_NOTIFIER=false
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
COPY packages/ui/package.json packages/ui/
RUN npm ci --no-audit --no-fund --include-workspace-root -w @tpn/web -w @tpn/contracts -w @tpn/ui
COPY packages packages
COPY apps/web apps/web
# Same-origin API behind Caddy (DECISIONS #35): relative path, no domain baked in.
ARG NEXT_PUBLIC_API_BASE_URL=/api/v1
# Feature flags (DECISIONS #46): default off; "enabled" turns a feature on.
ARG NEXT_PUBLIC_FEATURE_RESIDENCE=
ARG NEXT_PUBLIC_FEATURE_INVOICES=
ENV NEXT_PUBLIC_API_BASE_URL=$NEXT_PUBLIC_API_BASE_URL \
    NEXT_PUBLIC_FEATURE_RESIDENCE=$NEXT_PUBLIC_FEATURE_RESIDENCE \
    NEXT_PUBLIC_FEATURE_INVOICES=$NEXT_PUBLIC_FEATURE_INVOICES \
    NEXT_PUBLIC_API_MOCKING=
RUN npm run build -w @tpn/contracts \
 && npm run build -w @tpn/ui \
 && npm run build -w @tpn/web

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    TZ=Asia/Ho_Chi_Minh \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "apps/web/server.js"]
