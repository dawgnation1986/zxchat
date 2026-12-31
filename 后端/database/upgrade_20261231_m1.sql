-- ZXChat IM Kit · M1 迁移（消息幂等 / seq / 撤回 / 扩展字段 / 文件与转账辅助列）
-- 说明：ALTER 语句本身非幂等，统一由 后端/im-server/scripts/migrate.js 做存在性检查后执行。
SET NAMES utf8mb4;
USE `echox`;

ALTER TABLE `direct_messages`
  ADD COLUMN `client_msg_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '客户端幂等ID',
  ADD COLUMN `seq` bigint unsigned NOT NULL DEFAULT '0' COMMENT '会话内排序号（= id 游标）',
  ADD COLUMN `recalled_at` datetime DEFAULT NULL COMMENT '撤回时间',
  ADD COLUMN `extra` text COLLATE utf8mb4_unicode_ci COMMENT '扩展 JSON（转账/文件等卡片）',
  ADD UNIQUE KEY `uk_dm_client_msg` (`client_msg_id`),
  ADD KEY `idx_dm_conv` (`from_id`,`to_id`,`id`);

ALTER TABLE `chat_group_messages`
  ADD COLUMN `client_msg_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '客户端幂等ID',
  ADD COLUMN `seq` bigint unsigned NOT NULL DEFAULT '0' COMMENT '会话内排序号（= id 游标）',
  ADD COLUMN `recalled_at` datetime DEFAULT NULL COMMENT '撤回时间',
  ADD COLUMN `extra` text COLLATE utf8mb4_unicode_ci COMMENT '扩展 JSON',
  ADD UNIQUE KEY `uk_gm_client_msg` (`client_msg_id`);

ALTER TABLE `messages`
  ADD COLUMN `client_msg_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  ADD COLUMN `seq` bigint unsigned NOT NULL DEFAULT '0',
  ADD COLUMN `recalled_at` datetime DEFAULT NULL;

ALTER TABLE `im_files`
  ADD COLUMN `group_id` int(10) unsigned NOT NULL DEFAULT '0' COMMENT 'scene=group 时的群ID',
  ADD KEY `idx_group` (`group_id`);

ALTER TABLE `transfers`
  ADD COLUMN `msg_id` int(10) unsigned NOT NULL DEFAULT '0' COMMENT '关联 direct_messages.id',
  ADD UNIQUE KEY `uk_transfer_msg` (`msg_id`);

-- 补齐 M1 默认配置（可被后台覆盖）
INSERT IGNORE INTO `im_config` (`k`,`v`,`group`,`type`) VALUES
('im.feature.chat','1','feature','bool'),
('im.feature.dm','1','feature','bool'),
('im.feature.group','1','feature','bool'),
('im.feature.public_room','1','feature','bool'),
('im.feature.redpacket','1','feature','bool'),
('im.feature.gift','1','feature','bool'),
('im.feature.call','1','feature','bool'),
('im.file.allowed_ext','','file','string'),
('im.message.recall_seconds','120','message','int'),
('im.message.read_receipt','1','message','bool'),
('im.group.max_members','200','group','int'),
('im.group.file_quota_mb','20','group','int'),
('im.group.default_join_mode','0','group','int'),
('im.moment.max_images','9','moment','int'),
('im.moment.review','0','moment','bool'),
('im.transfer.note_max','60','transfer','int');
