-- ZXChat IM Kit · 演示账号 + 登录 token（方便新部署后直接登录客户端）
-- 登录 token（客户端登录页直接粘贴）：
--   demo_a → 514898b27d01260471638e406478750364328aa2d1ff0b90d0eb6aff0f60cf95
--   demo_b → 156a8e1bf5f09345b2b0a33243b2a1c0a44fac77aada2f3452d16700cfa8e465
-- 说明：两个账号密码都是 zxchat123（bcrypt 哈希）；也可用客户端「账号密码登录」。不要在生产环境执行本文件。
USE `echox`;

INSERT INTO `users` (`username`, `email`, `password`, `nickname`, `avatar`, `bio`, `balance`, `coin`, `status`)
VALUES
  ('demo_a', 'demo_a@zxchat.local', '$2y$12$RJULgp9f.wOP0eIZjkOf/uO2NEDtVQsBWwtjoVQeUO0qpA8hSZqha', '体验官 A', '', '演示账号 A', 100.00, 100, 1),
  ('demo_b', 'demo_b@zxchat.local', '$2y$12$RJULgp9f.wOP0eIZjkOf/uO2NEDtVQsBWwtjoVQeUO0qpA8hSZqha', '体验官 B', '', '演示账号 B', 100.00, 100, 1)
ON DUPLICATE KEY UPDATE `nickname` = VALUES(`nickname`), `status` = 1;

INSERT INTO `tokens` (`user_id`, `token`, `expires_at`)
SELECT `id`, '514898b27d01260471638e406478750364328aa2d1ff0b90d0eb6aff0f60cf95', '2030-12-31 23:59:59' FROM `users` WHERE `username` = 'demo_a'
ON DUPLICATE KEY UPDATE `expires_at` = VALUES(`expires_at`);

INSERT INTO `tokens` (`user_id`, `token`, `expires_at`)
SELECT `id`, '156a8e1bf5f09345b2b0a33243b2a1c0a44fac77aada2f3452d16700cfa8e465', '2030-12-31 23:59:59' FROM `users` WHERE `username` = 'demo_b'
ON DUPLICATE KEY UPDATE `expires_at` = VALUES(`expires_at`);

-- 互相关注（= 好友，朋友圈/通讯录可见）
INSERT IGNORE INTO `follows` (`user_id`, `target_id`)
SELECT a.id, b.id FROM `users` a JOIN `users` b ON a.username = 'demo_a' AND b.username = 'demo_b';
INSERT IGNORE INTO `follows` (`user_id`, `target_id`)
SELECT a.id, b.id FROM `users` a JOIN `users` b ON a.username = 'demo_b' AND b.username = 'demo_a';
