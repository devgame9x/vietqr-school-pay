# syntax=docker/dockerfile:1

# ===== Build stage =====
FROM node:22-slim AS builder

WORKDIR /app

# Install all dependencies (including devDependencies needed for build)
COPY package.json package-lock.json* ./
RUN npm ci

# Copy source and build frontend + server bundle
COPY . .
RUN npm run build

# Prune devDependencies so node_modules only keeps production deps
RUN npm prune --omit=dev

# ===== Runtime stage =====
FROM node:22-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# Copy production dependencies and built artifacts
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package.json ./package.json
# Thư mục migrations để dist/migrate.cjs đọc (migrate resolve theo cwd = /app)
COPY --from=builder /app/migrations ./migrations

# Persistent data directory (mounted as a Fly Volume in production - only used for local JSON fallbacks)
RUN mkdir -p /app/data
VOLUME ["/app/data"]

# Default MySQL config overrides (can be mapped via env vars at runtime)
ENV DB_HOST=mysql \
    DB_PORT=3306 \
    DB_NAME=vietqr_schoolpay \
    DB_USER=vietqr \
    DB_PASSWORD=vietqr_password

EXPOSE 3000

# Tự động chạy migrate up (idempotent, chỉ apply migration pending) trước khi start server.
# Nếu migrate fail (VD MySQL chưa sẵn sàng), container exit và restart theo policy -> tự thử lại.
# Chạy migrate thủ công: docker compose run --rm app node dist/migrate.cjs status|up
CMD ["sh", "-c", "node dist/migrate.cjs up && exec node dist/server.cjs"]
