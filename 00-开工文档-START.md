# 00 · 开工文档（ZXChat IM Kit · START）

> 建档时间：2026-12-31　|　工作根目录：`D:/ZXChat`（**任何产物都不放 C 盘**）
> 配套文档：`代码包/01-计划任务文档.md`、`代码包/02-技术栈文档.md`、`代码包/feature-matrix.csv`

---

## 0. 一句话

把 Echox 现有聊天能力 + 新增能力（转账 / 朋友圈 / 文件传输助手 3 天有效 / IM 配置中心）整理成**可复用的类微信 IM 模块包**：客户端复用现有 RN 模块，服务端新写 Node.js IM 服务，Laravel 后台复用底座、**重做管理面板 UI**；本目录已完成代码/文档归档与脚手架，可以正式开工。

---

## 1. 已确认决策（本轮）

| 项 | 决定 |
| --- | --- |
| 语音 / 视频通话 | **复用现有实现**：客户端 `应用端/im-client/src/shared/call/*`（LiveKit + 原生悬浮窗 `echox-native`）+ LiveKit 服务 + 现有通话业务流程；RTC 地址/密钥/开关改为后台可配 |
| 管理端面板 | **需要更换**：不沿用 Echox 原管理界面；仅复用 Laravel 底座（登录/权限组/AdminOps 日志/布局），IM 配置中心、聊天/通话/红包/转账/礼物/朋友圈 等管理面板**按新 UI 重做**（见 §5 M4） |
| 服务端形态 | Node.js IM 服务（NestJS + Socket.IO + Redis + BullMQ + Prisma/MySQL）+ Laravel 后台；现有 PHP 聊天接口与 PHP WS 网关迁移期可并存、逐步下线 |
| 交付路径 | `D:/ZXChat`（已有目录：`代码包 / 后端 / 应用端 / 工具 / 缓存与其他临时文件`） |
| 文档 | `代码包/` 内两份主文档（计划任务、技术栈）+ README + feature-matrix.csv |
| 产物约束 | 任何产物、缓存、临时文件都不写 C 盘；`缓存与其他临时文件/` 仅放非交付缓存 |

---

## 2. 本次已准备好的内容（已落到本目录）

### 2.1 文档（`代码包/`）

- `README.md`：一页结论 + 阅读顺序
- `01-计划任务文档.md`：功能拆分清单（已实现/待实现/可复用）、复用与重写边界、模块依赖、后台可编辑项总表、WBS 与里程碑、验收与风险
- `02-技术栈文档.md`：总体架构、Node/Laravel/RN 选型、协议与数据模型、配置热更新、部署运维、安全
- `feature-matrix.csv`：功能清单表格版（可导入项目管理）

### 2.2 现有可复用代码（已从 `D:/Echox_Quan` 整理拷贝）

| 目录 | 内容 | 来源 |
| --- | --- | --- |
| `应用端/im-client/src/shared/components/` | 基础 UI、消息输入栏、语音气泡、图片消息、富文本、红包、礼物、支付鉴权、二维码/二维码名片 | `app/src/shared/components` |
| `应用端/im-client/src/shared/lib/` | api 封装、realtime、qr 协议、contacts、storage、upload、voice、pay、native 等 | `app/src/shared/lib` |
| `应用端/im-client/src/shared/theme/`、`call/` | 主题 token、LiveKit 通话（上下文/视频/悬浮窗/铃声） | 同路径 |
| `应用端/im-client/src/shared/screens/QrScanScreen.tsx` | 扫一扫（相机 + 相册） | 同路径 |
| `应用端/im-client/src/forum/screens/` | 消息中心、单聊、公共群聊 | 同路径 |
| `应用端/im-client/src/forum/screens/groups/` | 群列表/群聊/群资料/编辑/公告/成员/拉人/加入/发起/添加朋友（11 个文件） | 同路径 |
| `应用端/im-client/native/echox-native/` | Kotlin 原生模块源码（通话悬浮窗、贴耳熄屏等） | `app/modules/echox-native` |
| `后端/im-admin/` | Laravel 后台基线（去掉 vendor/storage 缓存）：含群聊管理、功能开关、权限/日志底座等 | `backend/admin` |
| `后端/im-server/` | **Node IM 服务脚手架**：NestJS + Socket.IO + Redis + BullMQ + Prisma 模块占位 + `/healthz` + `.env.example` | 本次新写 |
| `后端/database/` | `schema.sql`、`upgrade_20261231_groups.sql`、`upgrade_20261231_messages.sql`、**`upgrade_20261231_im_kit.sql`（新增：`im_config` / `im_files` / `transfers` / `moments*` + 默认配置种子）** | 拷贝 + 新写 |
| `工具/deploy/` | `im-server.service`（systemd）、`nginx-im.conf`（`/api/im` + `/socket.io` 反代）、`docker-compose.yml` | 本次新写 |

> 说明：`应用端/im-client` 不是独立可运行工程，是按模块整理的源码包（依赖参考 Echox `package.json`，见其 README 的映射与接入说明）；`后端/im-admin` 未含 `vendor`，首次部署 `composer install`；`后端/im-server` 未含 `node_modules`，首次 `npm install`。

### 2.3 当前目录结构

```text
D:/ZXChat
├── 00-开工文档-START.md        ← 本文件（开工必读）
├── README.md                  ← 目录导航
├── 代码包/                     ← 交付文档包（README、01 计划、02 技术栈、feature-matrix.csv）
├── 应用端/
│   └── im-client/              ← 可复用 RN 模块源码（src/ + native/ + README 映射）
├── 后端/
│   ├── im-server/              ← Node.js IM 服务脚手架（NestJS，待按 M1 填充）
│   ├── im-admin/               ← Laravel 后台基线（复用底座，管理面板待重做）
│   └── database/               ← 全量/增量 SQL + 新增 im_kit 表
├── 工具/
│   ├── deploy/                 ← systemd / nginx / docker-compose
│   └── README.md
└── 缓存与其他临时文件/          ← 仅放临时缓存，打包前清空
```

---

## 3. 开工步骤（建议按顺序）

1. **读文档**：`代码包/README.md` → `01-计划任务文档.md` → `02-技术栈文档.md`（约 15 分钟）。
2. **确认待定项**：把 §7 的待客户确认项过一遍（尤其 UI 稿、好友定义、RTC、支付范围）。
3. **起依赖**（本机或测试机，均放 D 盘/服务器）：
   - MySQL（可复用 Echox 的 3307 实例或新库）、Redis 7；
   - `后端/im-server`：`npm install` → `npx prisma generate` → `npm run start:dev`，访问 `http://127.0.0.1:3001/healthz` 应返回 `{ok:true,...}`。
4. **建表**：新库按 `schema.sql → upgrade_20261231_groups.sql → upgrade_20261231_messages.sql → upgrade_20261231_im_kit.sql` 执行；已有 Echox 库仅执行 `upgrade_20261231_im_kit.sql`（均可重复执行）。
5. **起后台**：`后端/im-admin` 配置 `.env`（数据库指向同一 MySQL）→ `composer install` → `php artisan serve`；先确认原群聊管理页可用，再按 M4 新建 IM 配置面板。
6. **客户端**：以 Echox APP 工程为壳（或新建 Expo 工程），按 `应用端/im-client/README.md` 映射接入；先把 `realtime.ts` 接到 Node IM 的 Socket.IO `/im`。
7. **按 M1 清单开工**（见 §5），每完成一项在 §5 勾选并记录到 `docs/` 变更记录。

---

## 4. 管理端面板「更换」清单（M4 范围，明确要新建/重做的界面）

复用底座：登录、权限组、侧栏布局、AdminOps 操作日志、通知、文件上传。
以下**面板重做/新建**（不沿用旧 UI）：

| 面板 | 内容 | 优先级 |
| --- | --- | --- |
| IM 配置中心 | 分组卡片：功能开关 / 文件（TTL 天数、宽度、类型白名单、宽限期）/ 群默认（入群方式、最大人数、附件上限、拉人权限）/ 单聊（撤回时限、已读回执）/ 公共群 / 红包（限额、次数、封面、过期）/ 转账（限额、手续费、超时）/ 礼物（上下架字段）/ 通话与 RTC（开关、地址密钥、超时、时长、群通话）/ 朋友圈（可见策略、审核、敏感词）/ 风控（限频、敏感词） | P0 |
| 群聊管理（改版） | 列表搜索、成员/待审批、禁言（分钟）、移出、删消息、全员禁言、解散/恢复、附件额度、群文件占用；操作 2.5s 内 WS 生效 | P0 |
| 红包 / 转账 流水 | 查询、状态、异常补退/退回、导出 | P0 |
| 礼物商城管理 | 礼物 CRUD（价格/库存/排序/上下架/动效/场景）、订单流水 | P0 |
| 通话管理 | 通话记录、未接/接通率、RTC 配置（替换旧通话面板 UI） | P1 |
| 朋友圈管理 | 动态列表、举报/审核、删除、可见策略配置 | P1 |
| 统计看板 | 消息量、日活、文件占用/过期数、流水汇总 | P1 |

---

## 5. 开工清单（M0 就绪 → M1 第一迭代）

### M0（已就绪 ✅ / 待勾选）

- [x] 两份主文档 + README + feature-matrix 已交付（`代码包/`）
- [x] 现有客户端可复用模块已整理拷贝（`应用端/im-client`）
- [x] Laravel 后台基线已拷贝（`后端/im-admin`，不含 vendor/storage）
- [x] Node IM 服务脚手架（`后端/im-server`：NestJS 模块占位 + `/healthz` + Prisma schema 草稿）
- [x] 数据库脚本（含新增 `im_config/im_files/transfers/moments` 草稿与默认配置）
- [x] 部署模板（systemd / nginx / docker-compose）
- [x] `D:/ZXChat` 现有五个目录已利用：`代码包 / 应用端 / 后端 / 工具 / 缓存与其他临时文件`
- [ ] 本机执行 `npm install` 验证 `im-server` 能起（需联网，依赖装在本目录 `node_modules`，不入包）
- [ ] 确认 §7 待定项（UI 稿 / 好友定义 / RTC / 支付范围）

### M1 第一迭代（对应 01 文档 T1.1–T1.5，建议本周内）

- [ ] `im-server` AuthModule：token→uid（兼容 `tokens` 表）；Socket.IO `/im` 握手鉴权
- [ ] MessageModule + GatewayModule：`im:send / im:sent / im:message / im:read`，`client_msg_id` 幂等 + 会话 `seq`
- [ ] 单聊 DM：会话列表、增量拉取（`after_seq`）、未读/已读、置顶/免打扰/隐藏/标未读（复用 `conversation_prefs`）
- [ ] 群聊/群管理：承接现有 `/groups/*` 语义到 Node（建群/成员/审批/禁言/角色/公告/头像/二维码/文件/解散）
- [ ] 公共群：配置化（名称/公告/置顶常驻/开关）+ WS 广播
- [ ] 文件传输助手：会话 + 上传/下载 + `expires_at`（默认 3 天，`im_config` 可配）+ BullMQ 过期清理
- [ ] 客户端实时层升级：`im-client/src/shared/lib/realtime.ts` 改 Socket.IO 协议（重连/心跳/ACK/去重/排序）
- [ ] 验收：双端实时收发 < 1s；离线重连补齐；群管理回归全过；文件 3 天过期可演示；后台改 TTL 生效

---

## 6. 约定与注意事项

1. **不写 C 盘**：所有临时、依赖、构建产物都在 `D:/ZXChat`（或 D 盘其它目录）；`缓存与其他临时文件/` 只放非交付缓存。
2. **不提交大目录**：`node_modules/`、`vendor/`、`.env`（含密钥）不入交付包；提供 `.env.example` 与 `package-lock.json`/`composer.lock`（后续生成）。
3. **凭据安全**：不在文档/代码/聊天产物里写任何 token/密钥；用户提供的 GitHub token 仅用于核查开源仓库，未落盘。
4. **UI 以客户后续页面为准**：当前 `im-client` 是可用基线（Echox token + 微信式布局），新 UI 到位后只改样式/布局层，不动逻辑层。
5. **迁移期双协议**：Node IM 新协议为主，原 PHP `/api/dm/*`、`/api/groups/*`、PHP WS 网关保留为兜底，按模块下线。
6. **代码来源标注**：新增文件头注释写清「ZXChat IM Kit 新增/改造」；拷贝的 Echox 文件保留原实现（可在提交记录中说明来源）。

---

## 7. 待确认项（有答案即可全速推进）

1. **UI 稿**：客户后续提供的页面什么时候给？是否默认沿用 Echox 配色/圆角（还是全微信风）。
2. **好友关系**：朋友圈/通讯录需要「好友」——用「互关即好友」，还是新增好友申请 + 通讯录体系？
3. **RTC**：继续自建 LiveKit（已确认复用现有），是否需要换商用 RTC 兜底？群通话最大人数。
4. **支付范围**：转账/红包/礼物仅站内余额（虚拟币），是否有手续费/提现预留需求？
5. **旧数据**：是否把 Echox 现有私聊/群聊/红包/礼物数据平滑迁到新库，或新老并行？
6. **部署形态**：生产用 systemd + 现有 Baota 环境，还是 Docker Compose 一套起？（`工具/deploy` 两者都备了模板）

---


---

## 9. 更新（2026-12-31 20:30）：完整代码归档 + 已开写 M1

### 9.1 已完整拷贝现有代码（不再只是文档/子集）

- `应用端/im-client/`：**基于 `zero19124/wechat-clone-v2` 换皮的客户端工程**（Expo Router + RN + TS，16 个核心页面：消息/通讯录/发现/我、聊天（文本/图片/语音/表情/转账/位置/视频）、群聊、视频通话等）。已做第一遍 Echox 换皮：主色 `#2563EB`、背景 `#F6F6F8`、卡片白、圆角 6/8/12/16、Tab 文案（消息/联系人/发现/我的）、`app.json`、`apiDomain` 指 Node IM、`docs/echox-style-tokens.md`。
  - Echox 原 APP 全量源码**保留在 `D:/Echox_Quan/app` 作为参考**（样式 token、组件、页面业务逻辑），不再整包拷进本包；需要复用的页面/组件按需移植进 clone 结构。
- `后端/php-api/`：现有 PHP API 全量（`backend/server` + `router.php`，含私聊/群聊/红包/礼物/通话/钱包/上传等现成实现）。
- `后端/ws-legacy/server.php`：现有 PHP WS 网关（实时能力参考/迁移期兜底）。
- `后端/im-admin/`：Laravel 后台基线（不含 vendor）。
- `后端/database/`：全量 schema + 3 个 upgrade SQL（含新增 `im_kit` 表）。
- `工具/deploy/`：systemd / nginx / docker-compose 模板。
- 说明：`应用端/im-client` 现为 wechat-clone-v2 换皮基线；**客户端新开发直接在此目录进行**。参考来源：`D:/ZXChat/缓存与其他临时文件/wechat-clone-v2.zip`（临时包，可删）。

### 9.1.1 客户端换皮第一遍（已做）

- 主题文件换 Echox 配色/圆角（`theme/light.ts`、`theme/dark.ts`、`theme/styles/variables.ts`）；
- `tailwind.config.js` 加 `echox.*` 色板；Tab 文案改中文（消息/联系人/发现/我的）；`app.json`（ZXChat）；`app/config/index.ts` 指 Node IM；`docs/echox-style-tokens.md` 映射表；
- 待续：逐页换皮走查、接口层对 Node IM、红包/礼物/二维码等 Echox 能力移植、新增转账/朋友圈/文件助手。

### 9.1.1 客户端换皮第一遍（已做）

- 主题文件换 Echox 配色/圆角（`theme/light.ts`、`theme/dark.ts`、`theme/styles/variables.ts`）；
- `tailwind.config.js` 加 `echox.*` 色板；Tab 文案改中文（消息/联系人/发现/我的）；`app.json`（ZXChat）；`app/config/index.ts` 指 Node IM；`docs/echox-style-tokens.md` 映射表；
- 待续：逐页换皮走查、接口层对 Node IM、红包/礼物/二维码等 Echox 能力移植、新增转账/朋友圈/文件助手。

### 9.2 已开始编写 M1 代码（`后端/im-server`，NestJS）

- `src/db.service.ts` + `db.module.ts`：mysql2 连接池（直连现有 Echox 表；Prisma schema 保留作模型参考）
- `src/modules/auth.service.ts`：token → uid（兼容 `tokens` 表）+ 用户简要信息
- `src/modules/config-center.service.ts`：`im_config` 读取 + 默认值 + 10s 缓存
- `src/modules/realtime.service.ts`：按用户/群房间/广播发 Socket.IO 事件
- `src/modules/message.service.ts`：**发送（dm / group / public）+ 禁言/全员禁言校验 + 已读 + 群成员/所在群查询**（写现有 `direct_messages` / `chat_group_messages` / `messages`）
- `src/modules/gateway.ts`：Socket.IO 命名空间 `/im`（握手鉴权、`im:ready`、`im:ping`、`im:send` 带 ACK、`im:read`、`im:join_group / im:leave_group`、自动加入 `user:{uid}` 与所在群 `group:{gid}` 房间）
- `src/app.module.ts`：装配 Db / Realtime / Auth / ConfigCenter / Message / Gateway + 群/文件/转账/朋友圈占位
- 验证：`npx tsc --noEmit` 0 错；`ts-node src/main.ts` 启动成功，`GET /healthz` 返回 `{ok:true,...}`，`/socket.io/` 握手返回 200（engine.io open packet）

### 9.3 下一步（M1 剩余）

1. 用 Echox 现有库（`upgrade_20261231_im_kit.sql` 已含默认配置）跑通 Socket.IO `im:send` ↔ `im:message` 双端联调（用本地 token）；
2. GroupModule：把现 PHP `groups.php` 20 个接口语义搬到 Node（直连现有 4 张群表）+ WS 广播；
3. FileModule + BullMQ：文件传输助手上传/下载 + `expires_at`（默认 3 天、`im_config` 可配）+ 过期清理 Worker；
4. TransferModule：转账表/接口/24h 退回任务；MomentModule：朋友圈接口；
5. 客户端 `应用端/im-client/src/shared/lib/realtime.ts` 接 `/im`（Socket.IO 或原生 WebSocket 实现 ACK/seq）。

## 9.4 更新（2026-12-31 21:00）：M1 剩余项完成 + 客户端对接 + 发布脚本

- **服务端**（`后端/im-server`）：GroupModule（20 接口迁完，WS 广播）/ FileModule（TTL 3 天 + 过期 410 + 清理 Worker，Redis 可选降级进程内扫描）/ TransferModule（余额扣款·收款·退还·超时退回）/ MomentModule（朋友圈，互关=好友）/ 会话列表与偏好 / 幂等·seq·撤回 / 内部管理接口 / `/api/im/friends`。
- **迁移**：新增 `后端/database/upgrade_20261231_m1.sql` 与幂等 `scripts/migrate.js`（`npm run migrate` 已执行通过）。
- **验证**：`tsc --noEmit` 0 错；`scripts/smoke-m1.js` **32 项全过**（双端收发延迟 11–12ms；详见 `代码包/M1-联调记录.md`）。
- **客户端**（`应用端/im-client`）：新增 `app/utils/im.ts`（REST+Socket.IO 适配层）、`app/store/imStore.ts`、重写 `usePusherProvider.tsx` / `useSendMsg.ts`；新增 `app/pages/im/*`（会话首页/聊天/群资料/通讯录/发起群聊/朋友圈/文件助手/转账记录/发现/我的/Token 登录）并接入四个 Tab；`app/_layout.tsx` 根布局。**本机未装依赖未跑 Expo**。
- **发布**：`工具/release/release.js`（`GH_TOKEN` 仅走环境变量）+ `工具/release/README.md`；客户端 `app/utils/updater.ts` 镜像代理优先的 App 内更新。
- 默认假设：好友=互关；支付仅站内余额；UI 沿用 Echox token（详见 `代码包/M1-联调记录.md` §4）。

## 8. 变更记录

| 日期 | 内容 |
| --- | --- |
| 2026-12-31 | GitHub 仓库 dawgnation1986/zxchat 上线；Android Release CI 通过，v1.0.0 Release 已发布（zxchat-1.0.0.apk 76.6MB + 源码 zip + release.json 镜像清单）；管理端新 IM 控制台 /admin/im 上线（9 面板 + 冒烟通过）；部署改为无 Docker（systemd 脚本 工具/deploy/deploy.sh） |
| 2026-12-31 | 客户端依赖已装入 D 盘项目（yarn）；补 `babel.config.js` alias + 根 `app/_layout.tsx`；tsc 新文件 0 错、`expo export` Metro 打包通过（16.4MB hbc）；Composer 装到 `工具/composer`，`im-admin` vendor 已装（Laravel 12.77） |
| 2026-12-31 | M1 剩余项全部完成（群管理/文件助手 TTL/转账/朋友圈/会话偏好/内部接口）+ 冒烟 32 项通过；客户端 IM 适配层与新页面；发布脚本 + 镜像代理更新清单；见 `代码包/M1-联调记录.md` |
| 2026-12-31 | 完整拷贝 Echox 客户端全量源码 + PHP API + 旧 WS 到 D:/ZXChat；im-server 编写 M1 核心（鉴权/配置/实时/消息/网关）并通过类型检查与启动冒烟； |
| 2026-12-31 | 建档；完成 D:/ZXChat 目录归档：文档（代码包）、客户端复用模块（应用端）、Laravel 基线与 Node 脚手架（后端）、SQL（含新增表）、部署工具（工具）；同步更新 zip |
