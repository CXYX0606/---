# syntax=docker/dockerfile:1

# ---------- 构建阶段：安装全部依赖并编译 TS ----------
FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json tsconfig.migrate.json ./
COPY src ./src
COPY migrations ./migrations

# dist: 服务端；dist-migrate: 迁移脚本（供一次性容器执行）
RUN npm run build && npm run build:migrate

# ---------- 运行阶段：仅生产依赖 + 编译产物 ----------
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    PORT=8080

RUN addgroup -S app && adduser -S app -G app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-migrate ./dist-migrate
# 迁移 runner 以 __dirname 查找 SQL，需把 SQL 放到编译产物同目录
COPY --from=builder /app/migrations/*.sql ./dist-migrate/migrations/

USER app
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# 不在启动时自动迁移；迁移请用一次性容器执行 npm run migrate:prod
CMD ["node", "dist/index.js"]
