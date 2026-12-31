#!/usr/bin/env bash
# ZXChat IM Kit · 一键部署（不用 Docker）
# 用法（root）：APP_DIR=/opt/zxchat bash 工具/deploy/deploy.sh
# 可选环境变量：SERVICE_NAME=zxchat-im  PORT=3001  SEED_DEMO=1  SKIP_NGINX=1
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
SERVER_DIR="$APP_DIR/后端/im-server"
DEPLOY_DIR="$APP_DIR/工具/deploy"
SERVICE_NAME="${SERVICE_NAME:-zxchat-im}"
UNIT_PATH="/etc/systemd/system/${SERVICE_NAME}.service"
NGINX_SNIPPET="/etc/nginx/snippets/zxchat-im.conf"

log() { echo "[deploy] $*"; }
die() { echo "[deploy] 失败：$*" >&2; exit 1; }

[ -d "$SERVER_DIR" ] || die "找不到 $SERVER_DIR（APP_DIR 不对？）"
command -v node >/dev/null 2>&1 || die "未安装 Node.js（需要 20+，推荐 22）"
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 20 ] || die "Node.js 版本过低（当前 $(node -v)，需要 20+）"
command -v npm >/dev/null 2>&1 || die "未找到 npm"

cd "$SERVER_DIR"
[ -f .env ] || { cp .env.example .env; die "已生成 $SERVER_DIR/.env，请先编辑（DATABASE_URL / IM_INTERNAL_SECRET / APP_BASE_URL / UPLOAD_DIR）再重跑"; }

log "1/5 安装依赖（npm ci）"
npm ci --no-audit --no-fund

log "2/5 数据库迁移（幂等）"
npm run migrate

if [ "${SEED_DEMO:-0}" = "1" ]; then
  log "2.5 导入演示账号"
  # 从 .env 取数据库连接信息
  set -a; . ./.env; set +a
  DB_URL="${DATABASE_URL:-}"
  if [ -z "$DB_URL" ]; then
    HOST="${DB_HOST:-127.0.0.1}"; PORT_DB="${DB_PORT:-3306}"; USER="${DB_USER:-root}"; PASS="${DB_PASS:-}"; NAME="${DB_NAME:-echox}"
  else
    # mysql://user:pass@host:port/db
    REST="${DB_URL#mysql://}"; CRED="${REST%%@*}"; HOSTPORT="${REST#*@}"; HOST="${HOSTPORT%%:*}"; HOST="${HOST%%/*}"; NAME="${HOSTPORT##*/}"; NAME="${NAME%%\?*}"
    USER="${CRED%%:*}"; PASS=""; case "$CRED" in *:*) PASS="${CRED#*:}";; esac
    PORT_DB="${HOSTPORT#*:}"; PORT_DB="${PORT_DB%%/*}"
  fi
  command -v mysql >/dev/null 2>&1 || die "未找到 mysql 客户端，无法导入演示数据（可跳过 SEED_DEMO）"
  MYSQL_PWD="$PASS" mysql -h"$HOST" -P"${PORT_DB:-3306}" -u"$USER" "$NAME" < "$APP_DIR/后端/database/seed_demo.sql"
fi

log "3/5 构建"
npm run build

log "4/5 安装 systemd 服务 → $UNIT_PATH"
NODE_BIN="$(command -v node)"
cat > "$UNIT_PATH" <<UNIT
[Unit]
Description=ZXChat IM Server (Node.js / NestJS)
After=network.target mysql.service redis.service

[Service]
Type=simple
WorkingDirectory=$SERVER_DIR
EnvironmentFile=$SERVER_DIR/.env
ExecStart=$NODE_BIN $SERVER_DIR/dist/main.js
Restart=always
RestartSec=3
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now "$SERVICE_NAME"
systemctl restart "$SERVICE_NAME"

log "5/5 健康检查"
OK=0
for i in $(seq 1 20); do
  if curl -fsS "http://127.0.0.1:${PORT:-3001}/healthz" >/dev/null 2>&1; then OK=1; break; fi
  sleep 1
done
[ "$OK" = "1" ] || die "服务未通过健康检查，查看 journalctl -u $SERVICE_NAME -n 100"
log "im-server 已启动：http://127.0.0.1:${PORT:-3001}/healthz"

if [ "${SKIP_NGINX:-0}" != "1" ] && [ -d /etc/nginx ]; then
  if [ -f "$DEPLOY_DIR/nginx-im.conf" ]; then
    mkdir -p /etc/nginx/snippets
    cp "$DEPLOY_DIR/nginx-im.conf" "$NGINX_SNIPPET"
    log "已放置 Nginx 片段：$NGINX_SNIPPET"
    log "请在站点的 server {} 里加一行：include $NGINX_SNIPPET;  然后 nginx -t && systemctl reload nginx"
  fi
fi
log "完成。客户端登录页填服务器地址：http://<服务器IP或域名>:${PORT:-3001}"
