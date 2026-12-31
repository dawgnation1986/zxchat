# 发布说明（模板）

## ZXChat IM Kit · vX.Y.Z

### 新功能
- 私聊 / 群聊 / 公共群实时消息（Socket.IO `/im`，ACK + seq 去重排序 + 离线增量拉取）
- 群管理 20 项接口迁移到 Node（禁言 / 全员禁言 / 角色 / 公告 / 审批 / 踢人 / 群文件 / 解散）
- 文件传输助手：文件默认 3 天过期（`im.file.ttl_days` 后台可配），过期不可下载并自动清理
- 转账：余额扣款 / 收款 / 退还 / 超时自动退回（`im.transfer.expire_hours` 可配）
- 朋友圈：发布 / 好友可见 / 点赞 / 评论 / 通知 / 删除
- 客户端：消息 / 联系人 / 发现 / 我的 四个页面对接 Node IM，Echox token 视觉

### 修复
- 无

### 升级说明
- 数据库迁移：`cd 后端/im-server && npm run migrate`
- 环境变量：参考 `后端/im-server/.env.example`
- 客户端：`EXPO_PUBLIC_API_DOMAIN` 指向 `im-server`，`EXPO_PUBLIC_UPDATE_MANIFEST_URL` 指向 release.json（镜像地址）

**校验：** 各产物 sha256 见 `release.json`。
