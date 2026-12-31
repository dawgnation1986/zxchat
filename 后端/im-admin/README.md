# im-admin · Laravel 管理后台（基线，拷贝自 Echox backend/admin）

## 状态

- 已拷贝：`app/ routes/ resources/ config/ database/ public/ bootstrap/ artisan composer.json composer.lock`
- 未拷贝：`vendor/`、`node_modules/`、`storage/` 运行缓存（首次部署执行 `composer install`，并创建 `storage/` 目录结构与 `.env`）
- 说明：**聊天/通话等管理面板界面不沿用原版**，本目录先作为**底座基线**（管理员登录/权限组、布局、AdminOps 操作日志与通知、功能开关、群聊管理控制器/视图等可复用部分）；新的「IM 管理面板」按 `00-开工文档-START.md` 的 M4 重做。

## 可复用基线（保留）

- 后台登录/权限：`AuthController`、`AdminOps`（操作日志 / 站内通知）
- 群聊管理：`app/Http/Controllers/Admin/GroupController.php` + `resources/views/admin/groups*.blade.php`（已含消息删除、禁言、解散恢复、附件额度、WS 广播）
- 功能开关：`FeatureController`
- 通用：`DashboardController`、`UserController`、`SystemController`、`routes/admin.php`、`resources/views/admin/layout.blade.php`

## 需要新建/替换的面板（详见 START 文档）

- IM 配置中心（`ImConfigController` + 视图）：分组编辑 `im_config`（文件 TTL、红包、转账、礼物、通话 / RTC、朋友圈、群默认值、敏感词、限频、功能开关）
- 红包 / 转账 / 礼物 流水与异常处理
- 通话记录与 RTC 配置（替换原通话管理面板 UI）
- 朋友圈审核 / 举报
- IM 统计仪表盘
