# im-server · ZXChat Node.js IM 服务（M1 已交付）

技术栈：**NestJS 10 + Socket.IO 4 + Redis(ioredis) + BullMQ + MySQL(mysql2)**。
详细设计见 `D:/ZXChat/代码包/02-技术栈文档.md`，任务与验收见 `代码包/01-计划任务文档.md`。

## 状态（2026-12-31 M1）

- [x] AuthGuard（Bearer token → `tokens` 表）+ Socket.IO `/im` 握手鉴权（`im:ready` / 非法 token 返回 `im:error`）
- [x] 配置中心 `ConfigCenterService`（`im_config` + 默认值 + 10s 缓存；内部接口 `config/set` 写库并即时失效缓存）
- [x] 消息与会话：`im:send`（ACK）、`im:message`、`im:sent/read/recall`、`client_msg_id` 幂等、`seq=id` 游标、
      `after_seq` 增量拉取、会话列表、会话偏好（置顶/免打扰/隐藏/标未读）、撤回时限（`im.message.recall_seconds`）
- [x] 群管理：原 `groups.php` 20 接口语义全部迁到 `/api/im/groups/*`，写操作广播 `im:group_update`
- [x] 文件：`/api/im/files` 上传/下载/权限校验/过期 410；`expires_at = now + im.file.ttl_days`（默认 3 天，按场景覆盖）；
      文件传输助手会话（`assistant`，默认置顶）；过期标记 + 宽限期后物理删除
- [x] 任务调度：配置 `REDIS_URL` 且连通 → BullMQ 延迟任务 + repeat sweep；否则进程内 `setInterval` 扫描（本地无 Redis 可跑）
- [x] 转账：创建（余额事务扣款）/ 收款 / 收款方退还 / 超时自动退回，`balance_logs` 流水 + `im:transfer` 推送
- [x] 朋友圈：发布 / 动态流（互关=好友）/ 详情 / 删除 / 点赞 / 评论 / `im:moment` 通知，非好友 403
- [x] 内部接口（`X-IM-Internal-Secret`）：`config/refresh`、`config/set`、`files/cleanup`、`group-action`、`stats`
- [x] 冒烟脚本 `scripts/smoke-m1.js`（32 项全过，见 `代码包/M1-联调记录.md`）

## 本地启动

```bash
cd D:/ZXChat/后端/im-server
npm install                 # 已装可跳过
npm run migrate             # 幂等建表/加列/种子配置（读 .env）
npm run build
SWEEP_INTERVAL_MS=2000 node dist/main.js   # http://127.0.0.1:3001/healthz
node scripts/smoke-m1.js    # 另开终端跑冒烟（会临时改测试用户余额并在结束恢复）
```

本地 `.env` 已指向 `127.0.0.1:3307/echox`（root 无密码，仅本机开发）；`REDIS_URL` 留空走进程内定时任务。

## 目录

```text
src/
  main.ts / app.module.ts / db.service.ts / health.controller.ts
  common/     http.ts（ok/fail/时间/金额工具）、http.filter.ts、auth.guard.ts
  modules/
    auth.* config-center.* realtime.* task.*（BullMQ+降级）
    gateway.ts                         Socket.IO /im 网关
    message.service/controller        消息、会话、偏好、撤回
    group.service/controller          群管理（20 接口）
    file.service/controller           文件 + TTL + 清理
    transfer.service/controller       转账 + 超时退回
    moment.service/controller         朋友圈
    internal.controller               后台内部接口
scripts/migrate.js  scripts/smoke-m1.js
```

## 接口速查

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/im/config` | 客户端生效配置（公开，过滤 secret） |
| GET | `/api/im/me` | 当前用户 + 余额 + 是否设支付密码 |
| GET | `/api/im/friends` | 好友（互关） |
| GET | `/api/im/users/search?q=` | 搜索用户 |
| GET | `/api/im/conversations` | 会话列表 |
| POST | `/api/im/conversations/prefs` | 置顶/免打扰/隐藏/标未读 |
| GET | `/api/im/conversations/:id/messages?after_seq=&limit=` | 增量拉取（id: `dm:min:max` / `group:gid` / `public` / `assistant`） |
| POST | `/api/im/conversations/:id/read` | 已读 |
| POST | `/api/im/messages` | HTTP 发送（同 `im:send`） |
| POST | `/api/im/messages/:id/recall` | 撤回（body: `{conversation_id}`） |
| GET/POST | `/api/im/groups...` | 群列表/建群/详情/成员/公告/头像/二维码/文件/审批/禁言/踢人/退群/解散 |
| POST | `/api/im/files` | multipart：`file` + `scene(assistant/group/dm/moment)` |
| GET | `/api/im/files/:id` | 下载（过期 410）；`?meta=1` 返回元信息 |
| GET | `/api/im/files/assistant` | 文件传输助手文件列表 |
| GET | `/api/im/files/expire` | 当前 TTL 策略 |
| POST/GET | `/api/im/transfers`、`/:id/accept`、`/:id/refund` | 转账 |
| POST/GET | `/api/im/moments`、`/:id/like`、`/:id/comments`、`DELETE /:id` | 朋友圈 |
| POST/GET | `/api/im/internal/*` | 后台内部接口（`X-IM-Internal-Secret`） |

> 返回统一 `{ok:true, ...}` / `{ok:false, error}`；Socket.IO 命名空间 `/im`，`auth.token` 或 `query.token`。
