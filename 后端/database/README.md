# database · 数据库脚本

| 文件 | 说明 |
| --- | --- |
| `schema.sql` | Echox 现有全量结构（含群聊、会话偏好等）；可作新库初始化参考 |
| `upgrade_20261231_groups.sql` | 群聊 4 表 + 附件额度/人数配置（已实现） |
| `upgrade_20261231_messages.sql` | 会话偏好 `conversation_prefs`（已实现） |
| `upgrade_20261231_im_kit.sql` | **本次新增草稿**：`im_config` 配置中心、`im_files`（带 TTL）、`transfers`、`moments*` + 默认配置种子 |

执行顺序：`schema.sql`（新库）→ 两个 upgrade → `upgrade_20261231_im_kit.sql`。
现有 Echox 库：只执行尚未执行的 upgrade 即可（`upgrade_20261231_im_kit.sql` 全部 `IF NOT EXISTS`，可重复跑）。
