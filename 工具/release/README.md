# 发布 / App 内更新（镜像代理）

> 凭据安全：GitHub PAT **只通过环境变量 `GH_TOKEN` 传入**，不写进任何脚本、配置或交付包。

## 1. 发布 Release（打包 + 上传 + 生成更新清单）

```bash
cd D:/ZXChat
GH_TOKEN=ghp_xxx GH_REPO=owner/repo node 工具/release/release.js \
  --tag v1.0.0 \
  --notes-file 工具/release/notes.md \
  --mirror https://ghproxy.net/
```

- `--files` 可指定产物（逗号分隔）；不传时自动打 `echox-im-kit-<version>.zip`（排除 `node_modules/.env/dist/storage`），并带上 `dist/app-release.apk`（存在则传）。
- 每个资产都会写入清单的 `url`（GitHub 原始地址）与 `mirror_url`（`镜像前缀 + 原始地址`）。
- 同名资产会先删后传，可重复执行。
- 生成 `工具/release/release.json` 并作为 Release 资产上传。

## 2. 镜像代理

- 默认镜像前缀 `https://ghproxy.net/`，可用 `--mirror` 或环境变量 `UPDATE_MIRROR_BASE` 覆盖（例如自建 Nginx 反代到 GitHub 的镜像地址）。
- 客户端 `app/utils/updater.ts` 读取 `EXPO_PUBLIC_UPDATE_MANIFEST_URL`（可以是镜像地址，如 `https://ghproxy.net/https://github.com/<owner>/<repo>/releases/latest/download/release.json`）：
  - 先拿清单 → 选出 `.apk` 资产 → 优先用 `mirror_url` 下载，失败回退 `url`。

## 3. 客户端配置（`应用端/im-client/.env` 或 EAS 构建环境变量）

```env
EXPO_PUBLIC_API_DOMAIN=https://api.example.com
EXPO_PUBLIC_UPDATE_MANIFEST_URL=https://ghproxy.net/https://github.com/<owner>/<repo>/releases/latest/download/release.json
EXPO_PUBLIC_UPDATE_MIRROR_BASE=https://ghproxy.net/
```

> 注：当前机器没有安装 Android 构建工具链，`app-release.apk` 需在装有 Android SDK/EAS 的环境执行 `npx expo prebuild && cd android && ./gradlew assembleRelease` 或 `eas build -p android` 后，再按上面的方式上传。
