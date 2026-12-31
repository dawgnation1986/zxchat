#!/usr/bin/env node
/**
 * ZXChat / Echox IM Kit · 构建发布 Release（GitHub Release + 镜像代理清单）
 *
 * 安全约定：
 *  - GitHub PAT 只从环境变量 GH_TOKEN 读取，绝不写入任何文件/日志；
 *    例（Git Bash）：GH_TOKEN=ghp_xxx GH_REPO=owner/repo node 工具/release/release.js --tag v1.0.0 --notes-file 工具/release/notes.md
 *  - 每个产物同时生成一条“镜像代理 URL”（UPDATE_MIRROR_BASE 为前缀，如 https://ghproxy.net/ ），
 *    App 内更新优先走镜像，失败回退 GitHub 原地址。
 *
 * 用法：
 *   node 工具/release/release.js --tag v1.0.0 [--repo owner/repo] [--notes "说明"] [--notes-file notes.md]
 *        [--files echox-im-kit-v1.0.zip,dist/app-release.apk] [--draft] [--prerelease]
 *        [--mirror https://ghproxy.net/] [--manifest 工具/release/release.json]
 * 不传 --files 时默认打包 / 取 D:/ZXChat 下的 echox-im-kit-*.zip（若不存在会先生成）。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  if (i < 0) return def;
  const next = process.argv[i + 1];
  if (!next || next.startsWith('--')) return true;
  return next;
}

const token = String(process.env.GH_TOKEN || '').trim();
const repo = String(arg('repo', process.env.GH_REPO || '')).trim();
const tag = String(arg('tag', '')).trim();
const notes = String(arg('notes', ''));
const notesFile = String(arg('notes-file', ''));
const draft = !!arg('draft', false);
const prerelease = !!arg('prerelease', false);
const mirrorBase = String(arg('mirror', process.env.UPDATE_MIRROR_BASE || 'https://ghproxy.net/')).replace(/\/+$/, '') + '/';
const manifestPath = String(arg('manifest', path.join(__dirname, 'release.json')));
const filesArg = String(arg('files', ''));

if (!token) {
  console.error('[release] 缺少 GH_TOKEN 环境变量（不要把 token 写进文件）');
  process.exit(1);
}
if (!repo || !tag) {
  console.error('[release] 需要 --repo owner/repo 与 --tag vX.Y.Z（或在环境变量 GH_REPO 指定仓库）');
  process.exit(1);
}

function sha256(file) {
  const h = crypto.createHash('sha256');
  h.update(fs.readFileSync(file));
  return h.digest('hex');
}

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { stdio: opts.stdio || ['ignore', 'pipe', 'pipe'], encoding: 'utf8', cwd: ROOT });
}

async function gh(method, apiPath, body, extraHeaders = {}) {
  const url = /^https?:\/\//.test(apiPath) ? apiPath : 'https://api.github.com' + apiPath;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'zxchat-release-script',
      ...extraHeaders,
    },
    body,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    throw new Error(`${method} ${apiPath} -> ${res.status} ${(json && json.message) || text.slice(0, 200)}`);
  }
  return json;
}

function packZip() {
  // 交付包：文档 + 后端源码（不含 node_modules / .env / dist）+ 客户端 + SQL + 工具
  const zipPath = path.join(ROOT, 'echox-im-kit-' + tag.replace(/^v/, '') + '.zip');
  const py = `
import os, zipfile, sys
root = r"${ROOT}"
out = r"${zipPath}"
include_dirs = ["代码包", "应用端/im-client/app", "应用端/im-client/docs", "后端/database", "后端/im-server/src", "后端/im-server/scripts", "后端/im-admin/app", "后端/im-admin/resources", "后端/im-admin/routes", "工具"]
include_files = ["00-开工文档-START.md", "README.md", "后端/im-server/package.json", "后端/im-server/tsconfig.json", "后端/im-server/.env.example", "后端/im-server/README.md", "应用端/im-client/package.json", "应用端/im-client/app.json", "应用端/im-client/tailwind.config.js", "应用端/im-client/README.md"]
skip = {"node_modules", ".env", "dist", "storage", "uploads", ".git", "vendor"}
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for f in include_files:
        p = os.path.join(root, f)
        if os.path.isfile(p):
            z.write(p, f.replace(os.sep, "/"))
    for d in include_dirs:
        base = os.path.join(root, d)
        if not os.path.isdir(base):
            continue
        for dirpath, dirnames, filenames in os.walk(base):
            dirnames[:] = [x for x in dirnames if x not in skip]
            for fn in filenames:
                fp = os.path.join(dirpath, fn)
                rel = os.path.relpath(fp, root).replace(os.sep, "/")
                z.write(fp, rel)
print(out)
`;
  let out = "";
  try {
    out = run('python3', ['-c', py]);
  } catch {
    out = run('python', ['-c', py]);
  }
  return out.trim().split(/\r?\n/).pop();
}

async function main() {
  let files = filesArg ? filesArg.split(',').map((s) => s.trim()).filter(Boolean).map((f) => path.resolve(ROOT, f)) : [];
  if (!files.length) {
    const zip = packZip();
    files = [zip];
    // 若存在客户端构建产物一并上传
    const version = tag.replace(/^v/, '');
    for (const extra of ['dist/app-release.apk', '应用端/im-client/dist/app-release.apk']) {
      const p = path.resolve(ROOT, extra);
      if (fs.existsSync(p)) {
        // 统一资产名：zxchat-<version>.apk（方便 App 内更新与镜像地址稳定）
        const named = path.join(path.dirname(p), `zxchat-${version}.apk`);
        try {
          if (named !== p) fs.copyFileSync(p, named);
          files.push(named);
        } catch {
          files.push(p);
        }
      }
    }
  }
  for (const f of files) {
    if (!fs.existsSync(f)) {
      console.error('[release] 产物不存在：' + f);
      process.exit(1);
    }
  }
  console.log('[release] 仓库', repo, '标签', tag, '产物', files.map((f) => path.basename(f)).join(', '));

  // 1) 创建 / 复用 Release
  let release = null;
  try {
    release = await gh('GET', `/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`);
  } catch {
    release = null;
  }
  const bodyText = notesFile && fs.existsSync(path.resolve(ROOT, notesFile)) ? fs.readFileSync(path.resolve(ROOT, notesFile), 'utf8') : notes || `ZXChat IM Kit ${tag}`;
  if (!release) {
    release = await gh('POST', `/repos/${repo}/releases`, JSON.stringify({ tag_name: tag, name: `ZXChat IM Kit ${tag}`, body: bodyText, draft, prerelease }));
    console.log('[release] 已创建 Release #' + release.id);
  } else {
    release = await gh('PATCH', `/repos/${repo}/releases/${release.id}`, JSON.stringify({ body: bodyText, draft, prerelease }));
    console.log('[release] 复用已有 Release #' + release.id);
  }

  // 2) 上传资产（同名先删后传，幂等）
  const assets = [];
  for (const f of files) {
    const name = path.basename(f);
    const existing = (release.assets || []).find((a) => a.name === name);
    if (existing) await gh('DELETE', `/repos/${repo}/releases/assets/${existing.id}`);
    const data = fs.readFileSync(f);
    const uploaded = await gh('POST', `https://uploads.github.com/repos/${repo}/releases/${release.id}/assets?name=${encodeURIComponent(name)}`, data, {
      'Content-Type': 'application/octet-stream',
    });
    const original = uploaded.browser_download_url;
    assets.push({
      name,
      size: data.length,
      sha256: sha256(f),
      url: original,
      mirror_url: mirrorBase + original,
    });
    console.log(`[release] 已上传 ${name} (${(data.length / 1024 / 1024).toFixed(2)} MB) -> ${original}`);
  }

  // 3) 生成 App 内更新清单（release.json），同时作为 Release 资产上传
  const version = tag.replace(/^v/, '');
  const apkAsset = assets.find((a) => /\.apk$/i.test(a.name));
  const manifest = {
    version,
    tag,
    notes: bodyText,
    published_at: new Date().toISOString(),
    mirror_base: mirrorBase,
    repo,
    apk_url: apkAsset ? apkAsset.mirror_url : null,
    assets,
  };
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  const manifestBuf = Buffer.from(JSON.stringify(manifest, null, 2));
  const existM = (release.assets || []).find((a) => a.name === 'release.json');
  if (existM) await gh('DELETE', `/repos/${repo}/releases/assets/${existM.id}`);
  await gh('POST', `https://uploads.github.com/repos/${repo}/releases/${release.id}/assets?name=release.json`, manifestBuf, {
    'Content-Type': 'application/json',
  });
  console.log('[release] 更新清单已生成：' + manifestPath);
  console.log('[release] Release 页面：' + release.html_url);
  console.log('[release] 镜像示例：' + mirrorBase + assets[0].url);
}

main().catch((e) => {
  console.error('[release] 失败：' + (e && e.message ? e.message : e));
  process.exit(1);
});
