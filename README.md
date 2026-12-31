# D:/ZXChat · ZXChat IM Kit 工作根目录

> 先读 `00-开工文档-START.md`（开工步骤、已准备内容、M1 清单）。
> 交付文档：`代码包/01-计划任务文档.md`、`代码包/02-技术栈文档.md`、`代码包/feature-matrix.csv`。

| 目录 | 内容 |
| --- | --- |
| `00-开工文档-START.md` | **开工文档**：已确认决策、现有代码归档清单、开工步骤、M1 清单、注意项 |
| `代码包/` | 交付文档包（README / 计划任务 / 技术栈 / 功能清单 CSV） |
| `应用端/im-client/` | **基于 zero19124/wechat-clone-v2 换皮的客户端工程**（Expo Router/RN/TS；已做 Echox 配色/圆角/Tab 文案换皮；Echox 原源码在 `D:/Echox_Quan/app` 作参考） |
| `后端/im-server/` | **Node.js IM 服务**（NestJS + Socket.IO + mysql2，M1 核心已编写并冒烟通过；node_modules 已装本地） |
| `后端/im-admin/` | Laravel 管理后台基线（群聊管理/权限/日志/开关可复用，IM 面板待重做） |
| `后端/php-api/` | 现有 PHP API 全量（私聊/群聊/红包/礼物/通话/钱包等现成实现，迁移参考/兜底） |
| `后端/ws-legacy/server.php` | 现有 PHP WebSocket 网关（参考/过渡） |
| `后端/database/` | schema + groups/messages/im_kit 三个 upgrade SQL |
| `工具/deploy/` | systemd / nginx / docker-compose 模板 |
| `缓存与其他临时文件/` | 仅放非交付缓存，打包前清空 |

约定：所有产物只放 D 盘；`node_modules`/`vendor`/`.env` 不入交付包；接口与事件以 `代码包/02-技术栈文档.md` 为准。
