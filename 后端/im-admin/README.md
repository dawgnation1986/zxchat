# im-admin · ZXChat 管理后台（Laravel 12 底座 + 新 IM 控制台）

## 状态（2026-12-31 晚）

- 底座：Laravel 12.77（`vendor` 已在本机 D 盘装好，`composer.phar` 在 `D:/ZXChat/工具/composer/`）
- 新增「ZXChat IM 控制台」：**新 UI 独立实现**，不复用旧后台的聊天/通话面板界面，只复用登录态（`admin.auth`）、AdminOps 操作日志。
  - 入口：`/admin/im`（旧后台 `/admin` 照旧可用）
  - 代码：`app/Http/Controllers/Admin/ImController.php`、`resources/views/admin/im/*`、`public/assets/im-admin.css`（样式独立文件，页面无内联 `style`）
  - 路由：`routes/admin.php` 末尾 `Route::prefix('im')` 一组
- 配置：`.env` 需设 `DB_*`（指向共享 `echox` 库）、`APP_KEY`、`IM_SERVER_URL`、`IM_INTERNAL_SECRET`（与 im-server 一致）

## IM 控制台功能

| 面板 | 路径 | 说明 |
| --- | --- | --- |
| 概览 | `/admin/im` | 活跃用户 / 今日消息 / 群 / 朋友圈 / 文件占用 / 转账统计 + 最近活跃群 + im-server 连通状态 |
| 配置中心 | `/admin/im/config` | 39 个配置项分 8 组（功能开关 / 文件与有效期 / 群默认 / 消息 / 转账 / 朋友圈 / 通话 RTC / 公共群），保存写 `im_config` 并调 im-server `/api/im/internal/config/set` 即时下发；写操作日志 |
| 群聊管理 | `/admin/im/groups` | 搜索、全员禁言、单群附件额度、解散/恢复；详情页 `/admin/im/groups/{id}` 可禁言成员、移出、按消息 ID 删消息、看成员/消息/群文件；优先走 im-server 内部接口（WS 实时广播），不可达回退直连 DB |
| 转账流水 | `/admin/im/transfers` | 状态筛选、金额合计、导出 CSV |
| 红包流水 | `/admin/im/redpackets` | `red_packets` 列表 |
| 礼物 | `/admin/im/gifts` | `gifts` 列表（礼物 CRUD 仍在旧后台「商城商品」） |
| 朋友圈 | `/admin/im/moments` | 搜索 / 软删 / 恢复 |
| 文件 | `/admin/im/files` | 各场景数量与占用、过期状态、一键清理（调 im-server `/api/im/internal/files/cleanup`） |
| 通话 | `/admin/im/calls` | `calls` 通话记录 + RTC 配置入口 |

## 本地跑

```bash
cd D:/ZXChat/后端/im-admin
cp .env.example .env        # 如无模板，按 README 手写：DB_HOST=127.0.0.1 DB_PORT=3307 DB_DATABASE=echox ...
php artisan key:generate
php artisan view:cache
# 开发机 Windows 下 `php artisan serve` 可能因环境变量块超限失败，可直接用内置服务器 + 路由脚本：
php -S 127.0.0.1:8001 -t public ../缓存与其他临时文件/admin-router.php
```

> 登录用 `admin_users` 里的管理员账号（或 APP 端管理员账号密码）。

## 自动化验证（本机已跑）

脚本 `缓存与其他临时文件/admin-smoke.js`（登录 → 9 个页面 200 → 配置保存 3→4→3 持久化并下发 → 群操作 → CSV 导出）**全部通过**。
