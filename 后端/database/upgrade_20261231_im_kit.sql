-- ZXChat IM Kit 新增表（草稿，按计划文档 §7.2；与现有 Echox 库兼容）
SET NAMES utf8mb4;
USE `echox`;

-- 统一配置中心（或复用 app_config 前缀 im.；二选一，推荐本表）
CREATE TABLE IF NOT EXISTS `im_config` (
  `k` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `v` text COLLATE utf8mb4_unicode_ci,
  `group` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'general',
  `type` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'string',
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`k`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='IM 配置中心';

-- 文件传输助手 / 群文件 / 私聊文件 / 朋友圈图片 统一文件表（带过期时间）
CREATE TABLE IF NOT EXISTS `im_files` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `uploader_id` int(10) unsigned NOT NULL DEFAULT '0',
  `scene` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'assistant' COMMENT 'dm/group/assistant/moment',
  `name` varchar(160) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `ext` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `size` int(10) unsigned NOT NULL DEFAULT '0',
  `path` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `mime` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `expires_at` datetime DEFAULT NULL,
  `expired_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_scene_expire` (`scene`,`expires_at`),
  KEY `idx_uploader` (`uploader_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='IM 文件（含有效期）';

-- 转账（新）
CREATE TABLE IF NOT EXISTS `transfers` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `from_id` int(10) unsigned NOT NULL,
  `to_id` int(10) unsigned NOT NULL,
  `amount` decimal(10,2) NOT NULL DEFAULT '0.00',
  `note` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `status` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pending' COMMENT 'pending/accepted/refunded/expired',
  `expires_at` datetime NOT NULL,
  `accepted_at` datetime DEFAULT NULL,
  `refunded_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_from` (`from_id`),
  KEY `idx_to_status` (`to_id`,`status`),
  KEY `idx_expire` (`status`,`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='转账';

-- 朋友圈（新）
CREATE TABLE IF NOT EXISTS `moments` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `content` text COLLATE utf8mb4_unicode_ci,
  `images` text COLLATE utf8mb4_unicode_ci COMMENT '图片 JSON 数组',
  `location` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `visibility` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'friends' COMMENT 'public/friends/private',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `deleted_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user_created` (`user_id`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='朋友圈动态';

CREATE TABLE IF NOT EXISTS `moment_likes` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `moment_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_moment_user` (`moment_id`,`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='朋友圈点赞';

CREATE TABLE IF NOT EXISTS `moment_comments` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `moment_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `reply_to` int(10) unsigned NOT NULL DEFAULT '0',
  `content` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_moment` (`moment_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='朋友圈评论';

-- 消息表扩展字段（可选迁移期使用；现有表已有数据，谨慎执行）
-- ALTER TABLE `direct_messages` ADD COLUMN `client_msg_id` varchar(64) DEFAULT NULL, ADD COLUMN `seq` bigint unsigned NOT NULL DEFAULT '0';
-- ALTER TABLE `chat_group_messages` ADD COLUMN `client_msg_id` varchar(64) DEFAULT NULL, ADD COLUMN `recalled_at` datetime DEFAULT NULL;

-- 默认配置种子（后台可改）
INSERT IGNORE INTO `im_config` (`k`,`v`,`group`,`type`) VALUES
('im.file.ttl_days','3','file','int'),
('im.file.max_mb','20','file','int'),
('im.file.expire_grace_hours','24','file','int'),
('im.transfer.expire_hours','24','transfer','int'),
('im.transfer.min','0.01','transfer','decimal'),
('im.transfer.max','20000','transfer','decimal'),
('im.transfer.fee_rate','0','transfer','decimal'),
('im.moment.default_visibility','friends','moment','string'),
('im.feature.transfer','1','feature','bool'),
('im.feature.moments','1','feature','bool'),
('im.feature.file_assistant','1','feature','bool');
