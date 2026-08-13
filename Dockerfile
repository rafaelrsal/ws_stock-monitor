# Stage 1: Build
FROM node:22-slim AS builder

WORKDIR /app

# Copy workspace root files
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/backend/package.json packages/backend/
COPY packages/backend/tsconfig.json packages/backend/

# Install all dependencies (including devDependencies for build)
RUN npm ci --workspace=packages/backend --include-workspace-root

# Copy backend source
COPY packages/backend/ packages/backend/

# Generate Prisma Client for Linux
RUN cd packages/backend && npx prisma generate

# Build TypeScript
RUN npm run build:backend

# Stage 2: Production
FROM node:22-slim AS production

RUN apt-get update && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy package files
COPY package.json package-lock.json ./
COPY packages/backend/package.json packages/backend/

# Install production dependencies only
RUN npm ci --workspace=packages/backend --include-workspace-root --omit=dev

# Copy Prisma schema and generate for production
COPY packages/backend/prisma packages/backend/prisma
RUN cd packages/backend && npx prisma generate

# Copy built output from builder
COPY --from=builder /app/packages/backend/dist packages/backend/dist

WORKDIR /app/packages/backend

# Expose port
EXPOSE 4000

# Run migrations and start
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]
