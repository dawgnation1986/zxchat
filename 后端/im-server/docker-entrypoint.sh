#!/bin/sh
# ZXChat im-server 容器入口：先做幂等迁移（建表/加列/种子配置），再启动服务
set -e
if [ "${RUN_MIGRATE:-1}" = "1" ]; then
  node scripts/migrate.js || echo "[entrypoint] migrate 失败（库未就绪？）继续启动"
fi
exec node dist/main.js
