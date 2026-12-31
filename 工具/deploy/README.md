# 部署 · ZXChat IM Kit（不用 Docker：Node + systemd + 现有 MySQL/Redis + Nginx）

前台 APK 装好后，在**登录页填「服务器地址」**即可切换后端（`http://服务器IP:3001` 或 https 域名），不用重新打包。

## 一、前置

- Node.js 20+（推荐 22）、MySQL 5.7+/8（已有 Echox 库可直接复用，不需要新建库）、可选 Redis 7（没有也能跑，自动降级为进程内定时任务）
- 一台服务器 + 域名（可选，走 https 时用）

## 二、一键脚本（推荐）

仓库传到服务器后（例如 `/opt/zxchat`）：

```bash
cd /opt/zxchat/后端/im-server
cp .env.example .env && vi .env        # 必改：DATABASE_URL、IM_INTERNAL_SECRET、APP_BASE_URL、UPLOAD_DIR

# 回到仓库根目录执行（root）：
cd /opt/zxchat
sudo APP_DIR=/opt/zxchat bash 工具/deploy/deploy.sh
```

`deploy.sh` 做的事：检查 Node → `npm ci` → `npm run migrate`（幂等建表/加列/写入 `im_config` 默认值）→ `npm run build` → 生成并启动 systemd 服务 `zxchat-im` → 放置 Nginx 片段到 `/etc/nginx/snippets/zxchat-im.conf` 并提示 include。
可选环境变量：`SEED_DEMO=1`（导入演示账号）、`PORT=3001`、`SERVICE_NAME=zxchat-im`。

验证：

```bash
curl http://127.0.0.1:3001/healthz      # {"ok":true,...}
systemctl status zxchat-im
```

## 三、手工步骤（等价）

```bash
cd /opt/zxchat/后端/im-server
npm ci                      # 或 yarn install
npm run migrate             # 幂等：建 im_config/im_files/transfers/moments + 消息表扩展列 + 种子配置
npm run build
cp ../../工具/deploy/im-server.service /etc/systemd/system/zxchat-im.service   # 按实际目录/用户改
systemctl daemon-reload && systemctl enable --now zxchat-im
```

Nginx（宝塔：网站配置里 include 片段，或把 `工具/deploy/nginx-im.conf` 内容贴进 `server {}`）：
`/api/im/`、`/socket.io/`（WebSocket 升级）、`/uploads/`、`/healthz` → `127.0.0.1:3001`。
带 https 时记得把 `APP_BASE_URL` 改成 `https://你的域名`（文件下载链接用它）。

### 可选：演示账号

```bash
mysql -h127.0.0.1 -u用户 -p echox < 后端/database/seed_demo.sql
```
登录 token 写在 `seed_demo.sql` 头部注释里（demo_a / demo_b，互相关注=好友）。
新装空库：先导入 `后端/database/schema.sql` 再 `npm run migrate`；已有 Echox 库只跑 `npm run migrate` 即可。

## 四、配置项（`im_config`，后台/内部接口可热改）

`IM_INTERNAL_SECRET` 用来调 im-server 内部接口：

```bash
curl -X POST http://127.0.0.1:3001/api/im/internal/config/set \
  -H "X-IM-Internal-Secret: $IM_INTERNAL_SECRET" -H "Content-Type: application/json" \
  -d '{"k":"im.file.ttl_days","v":"3"}'
```

常用键：`im.file.ttl_days`（文件保留天数，默认 3，0=永久）、`im.file.max_mb`、`im.transfer.expire_hours`、`im.message.recall_seconds`、`im.feature.*`（功能总开关）。

## 五、客户端

- 下载：`https://github.com/dawgnation1986/zxchat/releases`（初始版本 `v1.0.0` 的 `zxchat-1.0.0.apk`）
- GitHub 慢时走镜像：资产地址前加 `https://ghproxy.net/`，如
  `https://ghproxy.net/https://github.com/dawgnation1986/zxchat/releases/download/v1.0.0/zxchat-1.0.0.apk`
- App 内更新：「我的 → 检查更新」读 `release.json`（镜像优先，失败自动回退 GitHub 直连）→ 打开 APK 下载（同样镜像优先）。
- 自己发版：`git tag v1.0.1 && git push origin v1.0.1` 或在 GitHub Actions 手动运行 `Android Release`。
