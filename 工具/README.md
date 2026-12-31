# 工具 · 部署与运维辅助

- `deploy/im-server.service`：Node IM 服务 systemd 模板
- `deploy/nginx-im.conf`：`/api/im/` + `/socket.io/` 反向代理片段
- `deploy/docker-compose.yml`：本地/演示用 MySQL + Redis + im-server 编排（可选）
- 约定：所有命令与产物路径都在 D 盘（开发机 `D:/ZXChat`）；生产按实际部署目录调整。

后续补充（随开发推进）：
- `scripts/`：初始化数据库（执行 `后端/database/*.sql`）、启动 im-server / im-admin 的开发脚本
- `postman/` 或 `.http`：接口与 Socket.IO 事件调试示例
- 压测脚本（artillery/k6）与测试报告
