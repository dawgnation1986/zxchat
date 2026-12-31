// ZXChat IM Kit 新增：App 内更新检查（GitHub Release 清单 + 镜像代理优先）
import Constants from "expo-constants";
import * as Linking from "expo-linking";

export type UpdateAsset = { name: string; size?: number; sha256?: string; url: string; mirror_url?: string };
export type UpdateManifest = { version: string; tag?: string; notes?: string; published_at?: string; assets: UpdateAsset[] };

const MANIFEST_URL = process.env.EXPO_PUBLIC_UPDATE_MANIFEST_URL || "";
const MIRROR_BASE = (process.env.EXPO_PUBLIC_UPDATE_MIRROR_BASE || "").replace(/\/+$/, "");

export function withMirror(original: string, mirror?: string): string {
  if (mirror) return mirror;
  if (!MIRROR_BASE) return original;
  return `${MIRROR_BASE}/${original}`;
}

function compareVersion(a: string, b: string): number {
  const pa = String(a || "0").split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b || "0").split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

export function currentVersion(): string {
  const extra = (Constants.expoConfig?.extra || {}) as any;
  return String(extra.version || Constants.expoConfig?.version || "1.0.0");
}

/**
 * 检查更新：返回是否有新版本、Android 安装包下载地址（镜像优先）
 * 清单地址来自 EXPO_PUBLIC_UPDATE_MANIFEST_URL；未配置时抛错（UI 提示）
 */
export async function checkUpdate(opts?: { manifestUrl?: string }): Promise<{
  hasUpdate: boolean;
  current: string;
  latest: string;
  manifest: UpdateManifest;
  downloadUrl: string;
  mirrorDownloadUrl: string;
  notes: string;
}> {
  const url = opts?.manifestUrl || MANIFEST_URL;
  if (!url) throw new Error("未配置更新清单地址（EXPO_PUBLIC_UPDATE_MANIFEST_URL）");
  // 镜像优先：清单地址是镜像前缀 + GitHub 原地址时，镜像失败自动回退直连
  const mirrorMatch = url.match(/^(https?:\/\/[^/]+\/)(https:\/\/github\.com\/.+)$/);
  const candidates = mirrorMatch ? [url, mirrorMatch[2]] : [url];
  let res: any = null;
  let lastErr = "";
  for (const u of candidates) {
    try {
      const r: any = await fetch(u);
      if (r && r.ok) {
        res = r;
        break;
      }
      lastErr = `更新清单请求失败（${r ? r.status : "?"}）`;
    } catch {
      lastErr = "更新服务器连不上，请检查网络或镜像地址";
    }
  }
  if (!res) throw new Error(lastErr || "更新服务器连不上，请检查网络或镜像地址");
  const manifest = (await res.json()) as UpdateManifest;
  if (!manifest || !manifest.version || !Array.isArray(manifest.assets)) throw new Error("更新清单格式不正确");
  const apk = manifest.assets.find((a) => /\.apk$/i.test(a.name));
  if (!apk) throw new Error("更新清单里没有安装包");
  const cur = currentVersion();
  return {
    hasUpdate: compareVersion(manifest.version, cur) > 0,
    current: cur,
    latest: manifest.version,
    manifest,
    downloadUrl: apk.url,
    mirrorDownloadUrl: withMirror(apk.url, apk.mirror_url),
    notes: manifest.notes || "",
  };
}

/** 打开下载地址：优先镜像，失败回退 GitHub 原始地址 */
export async function openUpdateDownload(mirrorUrl: string, originalUrl: string): Promise<void> {
  try {
    const can = await Linking.canOpenURL(mirrorUrl);
    if (can) {
      await Linking.openURL(mirrorUrl);
      return;
    }
  } catch {
    /* fallthrough */
  }
  await Linking.openURL(originalUrl);
}
