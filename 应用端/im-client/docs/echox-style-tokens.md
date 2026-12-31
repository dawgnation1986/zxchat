# Echox 换皮基线（ZXChat 客户端）

来源：Echox APP 设计 token（`D:/Echox_Quan/app/src/shared/theme/themes.ts` / `theme.ts`）。
本客户端（wechat-clone-v2 基础）已把主题变量映射为下面这套配色，后续页面按此风格推进。

## 配色（浅色 / flat）

| 语义 | Echox 值 | 说明 / 对应 clone 变量 |
| --- | --- | --- |
| 主色 accent | `#2563EB` | `themeColor.primary` / `brand1` / `variables.primary_color` |
| 主色浅底 accentSoft | `#EEF4FF` | `brandLight` / 选中态底色 |
| 页面背景 bg | `#F6F6F8` | `themeColor.bg2` / `fillColor`（顶部栏） |
| 卡片 card | `#FFFFFF` | `bg1` / `fill1` |
| 下沉底 sunken | `#F0F1F3` | `fill3` / 输入框、图标底 |
| 分割线 line | `#E5E7EB` | `line2` / `fill4` / `border_color` |
| 主文字 text | `#111827` | `text5` / `fill7` |
| 正文 body | `#374151` | `text4` / `fill6` |
| 次要 muted | `#6B7280` | `text3` / `line4` |
| 弱提示 faint | `#9CA3AF` | `text1` / `text2` |
| 危险 danger | `#EF4444` | `danger5~7` |

## 圆角（radius）

| 用途 | 值 |
| --- | --- |
| 卡片 `radius.card` | 16（soft 风格可到 22） |
| 控件 `radius.control` | 12 |
| 胶囊 `radius.chip` | 999 |
| variables：sm / md / lg | 6 / 8 / 12 |

## 字体

- 字族：系统字体（`-apple-system, PingFang SC, Microsoft YaHei, sans-serif`），与 clone `base_font_family` 一致；
- 标题 22 / 800（页面大标题），卡片标题 14–16 / 700，正文 13–14 / 400–600，辅助 10.5–12 / 500。

## 与 clone 的映射

- 已改：`theme/light.ts`、`theme/dark.ts`、`theme/styles/variables.ts`、`tailwind.config.js`、`app/(tabs)/_layout.tsx` 标签文案（消息 / 联系人 / 发现 / 我的）；
- 待做：页面级细节走查（聊天气泡、群资料、支付卡片等）按客户后续 UI 稿再微调。
