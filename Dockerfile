# syntax=docker/dockerfile:1

# ---- Builder: compile all workspace packages (needs toolchain for better-sqlite3) ----
FROM node:20-bookworm AS builder
WORKDIR /app
RUN npm install -g pnpm@9

# Install deps with the full workspace manifest set for better layer caching
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* ./
COPY packages/client/package.json packages/client/
COPY packages/server/package.json packages/server/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile || pnpm install

# Copy sources and build everything (shared → server dist, client → static assets).
# The desktop (Electron) package is not part of the container — its deps are not
# installed above, so exclude it from the recursive build.
COPY . .
RUN pnpm --filter '!@bool/desktop' -r build

# ---- Runtime: slim image, run the Fastify server ----
FROM node:20-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3030 \
    BOOL_DB=/data/bool.db \
    BOOL_MEDIA_DIR=/data/media

RUN npm install -g pnpm@9 \
 && mkdir -p /data/media

# Bring the built workspace (includes node_modules with the compiled better-sqlite3
# binding, server dist, client dist, and the better-auth CLI used by migrate).
COPY --from=builder /app /app
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

EXPOSE 3030
VOLUME ["/data"]

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+ (process.env.PORT||3030) +'/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
