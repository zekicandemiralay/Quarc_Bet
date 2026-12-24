FROM node:24-alpine AS deps
WORKDIR /app
# better-sqlite3 ships ready-made binaries; the compiler is only for the case that none fits.
RUN apk add --no-cache python3 make g++
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production DB_PATH=/app/data/bet.db
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
EXPOSE 3013
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:3013/api/health || exit 1
CMD ["node", "src/index.js"]
