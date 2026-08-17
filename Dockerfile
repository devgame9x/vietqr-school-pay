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

# Persistent data directory (mounted as a Fly Volume in production)
RUN mkdir -p /app/data
VOLUME ["/app/data"]

EXPOSE 3000

CMD ["node", "dist/server.cjs"]
