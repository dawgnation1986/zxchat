# ZXChat im-server 镜像（构建上下文 = 仓库根目录）
# 用法：docker build -f 后端/im-server/Dockerfile -t zxchat/im-server .
FROM node:20-bookworm AS build
WORKDIR /app
COPY 后端/im-server/package.json 后端/im-server/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY 后端/im-server/tsconfig.json 后端/im-server/nest-cli.json ./
COPY 后端/im-server/src ./src
RUN npm run build

FROM node:20-bookworm
WORKDIR /app
ENV NODE_ENV=production
COPY 后端/im-server/package.json 后端/im-server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY 后端/im-server/scripts ./scripts
# migrate.js 读取 ../database/*.sql（相对 /app/scripts → /app/database）
COPY 后端/database ./database
COPY 后端/im-server/docker-entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh && mkdir -p /data/uploads
ENV UPLOAD_DIR=/data/uploads
EXPOSE 3001
ENTRYPOINT ["/entrypoint.sh"]
