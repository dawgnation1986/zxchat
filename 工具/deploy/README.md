# 部署 · ZXChat IM Kit

三种方式，任选其一；前台（客户端 APK）装好后在**登录页填服务器地址**即可切换后端，不用重新打包。

## 方式 A：Docker Compose（最省事，推荐）

服务器装好 Docker 后，在仓库根目录：

```bash
docker compose -f 工具/deploy/docker-compose.yml up -d --build
curl http://127.0.0.1:3001/healthz          # {"ok":true,...}
# 可选：导入演示账号（demo_a / demo_b，token 见 后端/database/seed_demo.sql 头部注释）
docker compose -f 工具/deploy/docker-compose.yml exec -T mysql \
  sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" echox' < 后端/database/seed_demo.sql
```

- 自动完成：MySQL 8 建库 `echox` 并导入 `schema.sql` → im-server 容器启动前跑幂等 `scripts/migrate.js`（建表/加列/写 `im_config` 默认值）→ Redis 7 供 BullMQ 与 Socket.IO 使用。
- 需要改的变量（在 `工具/deploy/.env` 或 compose 同级目录 `.env`）：`MYSQL_PASSWORD`、`IM_INTERNAL_SECRET`、`APP_BASE_URL`（对外访问地址，文件下载链接用它）。
- 文件上传落在 `uploads_data` 卷；备份它 + MySQL 即可。
- 客户端连：`http://<服务器IP或域名>:3001`。

## 方式 B：已有服务器（宝塔 / systemd + 现有 MySQL / PHP 环境）

1. 上传仓库到 `/opt/zxchat`；数据库把 `后端/database/schema.sql`（新库）或直接跑 im-server 迁移（已有 Echox 库）：`cd /opt/zxchat/后端/im-server && npm ci && npm run migrate`
2. 配置 `/opt/zxchat/后端/im-server/.env`（参考 `.env.example`）：`DATABASE_URL`、`REDIS_URL`（可选，留空用进程内定时任务）、`IM_INTERNAL_SECRET`、`UPLOAD_DIR`、`APP_BASE_URL`
3. `npm run build && systemctl enable --now im-server`（unit 模板：`工具/deploy/im-server.service`，改一下 `WorkingDirectory`）
4. Nginx 把 `/api/im/`、`/socket.io/`、`/uploads/`、`/healthz` 反代到 `127.0.0.1:3001`（模板：`工具/deploy/nginx-im.conf`）
5. 可选：`mysql ... < 后端/database/seed_demo.sql` 导入演示账号

## 方式 C：本地开发

```bash
cd 后端/im-server && npm ci && npm run migrate && npm run start:dev    # :3001
cd 应用端/im-client && yarn install && npx expo start                   # 客户端
```

## 客户端安装与 App 内更新

- 下载地址（Release 页）：`https://github.com/dawgnation1986/zxchat/releases`
- 镜像下载（如果 GitHub 慢）：在资产地址前加 `https://ghproxy.net/`，例如
  `https://ghproxy.net/https://github.com/dawgnation1986/zxchat/releases/download/v1.0.0/zxchat-1.0.0.apk`
- 之后在 App「我的 → 检查更新」：拉取 `release.json`（镜像优先、失败回退 GitHub 直连）→ 打开 APK 下载（同样优先镜像）。
- 发新版：给仓库打 tag（`git tag v1.0.1 && git push origin v1.0.1`）或手动跑 Actions → `Android Release`，流水线会构建 APK、打源码 zip、生成 `release.json` 并发布 Release。

## 发版流水线（.github/workflows/android-release.yml）

- 触发：push tag `v*` 或 Actions 里手动运行（填版本号）。
- 步骤：Node 20 → JDK 17 → Android SDK/NDK 25.1 → `yarn install` → `expo prebuild --platform android` → `gradlew assembleRelease`（arm64-v8a + armeabi-v7a）→ `工具/release/release.js` 发布 Release（APK + 源码 zip + `release.json`，含镜像地址）。
- 构建期注入：`EXPO_PUBLIC_UPDATE_MANIFEST_URL=https://ghproxy.net/https://github.com/<repo>/releases/latest/download/release.json`；`EXPO_PUBLIC_API_DOMAIN` 默认 `http://127.0.0.1:3001`（可在仓库 Variables 改，或装完在登录页改）。
