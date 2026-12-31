#!/usr/bin/env node
/**
 * ZXChat IM Kit · 数据库迁移（幂等）
 * 用法：node scripts/migrate.js
 * - 读取 .env（不覆盖已有环境变量）
 * - 执行 后端/database 下 CREATE TABLE 类 SQL（im_kit / messages / groups）
 * - 对 direct_messages / chat_group_messages / messages / im_files / transfers 逐列、逐索引检查后 ALTER
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const ROOT = path.resolve(__dirname, '..');
const DB_DIR = path.resolve(ROOT, '..', 'database');

function loadEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    process.env[m[1]] = v;
  }
}
loadEnv();

function parseDbUrl() {
  const url = process.env.DATABASE_URL || '';
  const m = url.match(/^mysql:\/\/([^:@/]+)(?::([^@]*))?@([^:/]+)(?::(\d+))?\/([^?]+)/);
  if (!m) return null;
  return { user: decodeURIComponent(m[1]), password: m[2] ? decodeURIComponent(m[2]) : '', host: m[3], port: Number(m[4] || 3306), database: m[5] };
}

function dbConfig() {
  const fromUrl = parseDbUrl();
  if (fromUrl) return { ...fromUrl, multipleStatements: false };
  return {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    database: process.env.DB_NAME || 'echox',
    multipleStatements: false,
  };
}

async function columnExists(conn, db, table, col) {
  const [r] = await conn.query(
    'SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND COLUMN_NAME=? LIMIT 1',
    [db, table, col],
  );
  return r.length > 0;
}
async function indexExists(conn, db, table, idx) {
  const [r] = await conn.query(
    'SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND INDEX_NAME=? LIMIT 1',
    [db, table, idx],
  );
  return r.length > 0;
}

async function ensureColumn(conn, db, table, col, ddl) {
  const [t] = await conn.query('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME=? LIMIT 1', [db, table]);
  if (!t.length) {
    console.log(`  - 跳过 ${table}.${col}（表不存在）`);
    return;
  }
  if (await columnExists(conn, db, table, col)) return;
  await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN ${ddl}`);
  console.log(`  + ${table}.${col}`);
}
async function ensureIndex(conn, db, table, idx, ddl) {
  if (await indexExists(conn, db, table, idx)) return;
  await conn.query(`ALTER TABLE \`${table}\` ADD ${ddl}`);
  console.log(`  + index ${table}.${idx}`);
}

async function runSqlFile(conn, file) {
  const raw = fs.readFileSync(path.join(DB_DIR, file), 'utf8');
  const stmts = raw
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
    .filter((s) => s && !/^USE\s+/i.test(s) && !/^SET\s+NAMES/i.test(s));
  for (const sql of stmts) await conn.query(sql);
  console.log(`  ✓ ${file} (${stmts.length} statements)`);
}

(async () => {
  const cfg = {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    database: process.env.DB_NAME || 'echox',
  };
  const urlCfg = parseDbUrl();
  const conn = await mysql.createConnection(urlCfg ? { host: urlCfg.host, port: urlCfg.port, user: urlCfg.user, password: urlCfg.password, database: urlCfg.database } : cfg);
  const db = urlCfg ? urlCfg.database : cfg.database;
  try {
    console.log(`[migrate] ${cfg.host || (urlCfg && urlCfg.host)}:${urlCfg ? urlCfg.port : cfg.port}/${db}`);

    // 1) 表结构（幂等 CREATE TABLE IF NOT EXISTS）
    console.log('[migrate] 基础表');
    for (const f of ['upgrade_20261231_groups.sql', 'upgrade_20261231_messages.sql', 'upgrade_20261231_im_kit.sql']) {
      await runSqlFile(conn, f);
    }

    // 2) 消息扩展列
    console.log('[migrate] 消息扩展列');
    await ensureColumn(conn, db, 'direct_messages', 'client_msg_id', "`client_msg_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '客户端幂等ID'");
    await ensureColumn(conn, db, 'direct_messages', 'seq', "`seq` bigint unsigned NOT NULL DEFAULT '0' COMMENT '会话内排序号（= id 游标）'");
    await ensureColumn(conn, db, 'direct_messages', 'recalled_at', "`recalled_at` datetime DEFAULT NULL COMMENT '撤回时间'");
    await ensureColumn(conn, db, 'direct_messages', 'extra', "`extra` text COLLATE utf8mb4_unicode_ci COMMENT '扩展 JSON（转账/文件等卡片）'");
    await ensureIndex(conn, db, 'direct_messages', 'uk_dm_client_msg', 'UNIQUE KEY `uk_dm_client_msg` (`client_msg_id`)');
    await ensureIndex(conn, db, 'direct_messages', 'idx_dm_conv', 'KEY `idx_dm_conv` (`from_id`,`to_id`,`id`)');

    await ensureColumn(conn, db, 'chat_group_messages', 'client_msg_id', "`client_msg_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '客户端幂等ID'");
    await ensureColumn(conn, db, 'chat_group_messages', 'seq', "`seq` bigint unsigned NOT NULL DEFAULT '0' COMMENT '会话内排序号（= id 游标）'");
    await ensureColumn(conn, db, 'chat_group_messages', 'recalled_at', "`recalled_at` datetime DEFAULT NULL COMMENT '撤回时间'");
    await ensureColumn(conn, db, 'chat_group_messages', 'extra', "`extra` text COLLATE utf8mb4_unicode_ci COMMENT '扩展 JSON'");
    await ensureIndex(conn, db, 'chat_group_messages', 'uk_gm_client_msg', 'UNIQUE KEY `uk_gm_client_msg` (`client_msg_id`)');

    await ensureColumn(conn, db, 'messages', 'client_msg_id', "`client_msg_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL");
    await ensureColumn(conn, db, 'messages', 'seq', "`seq` bigint unsigned NOT NULL DEFAULT '0'");
    await ensureColumn(conn, db, 'messages', 'recalled_at', "`recalled_at` datetime DEFAULT NULL");

    await ensureColumn(conn, db, 'im_files', 'group_id', "`group_id` int(10) unsigned NOT NULL DEFAULT '0' COMMENT 'scene=group 时的群ID'");
    await ensureIndex(conn, db, 'im_files', 'idx_group', 'KEY `idx_group` (`group_id`)');

    await ensureColumn(conn, db, 'transfers', 'msg_id', "`msg_id` int(10) unsigned NOT NULL DEFAULT '0' COMMENT '关联 direct_messages.id'");
    await ensureIndex(conn, db, 'transfers', 'uk_transfer_msg', 'UNIQUE KEY `uk_transfer_msg` (`msg_id`)');

    // 3) 历史行 seq 回填（只补 0 值）
    await conn.query('UPDATE direct_messages SET seq = id WHERE seq = 0');
    await conn.query('UPDATE chat_group_messages SET seq = id WHERE seq = 0');
    await conn.query('UPDATE messages SET seq = id WHERE seq = 0');

    // 4) M1 配置种子（INSERT IGNORE）
    console.log('[migrate] M1 配置种子');
    const extraSeeds = [
      ['im.feature.chat', '1', 'feature', 'bool'],
      ['im.feature.dm', '1', 'feature', 'bool'],
      ['im.feature.group', '1', 'feature', 'bool'],
      ['im.feature.public_room', '1', 'feature', 'bool'],
      ['im.feature.redpacket', '1', 'feature', 'bool'],
      ['im.feature.gift', '1', 'feature', 'bool'],
      ['im.feature.call', '1', 'feature', 'bool'],
      ['im.file.allowed_ext', '', 'file', 'string'],
      ['im.message.recall_seconds', '120', 'message', 'int'],
      ['im.message.read_receipt', '1', 'message', 'bool'],
      ['im.group.max_members', '200', 'group', 'int'],
      ['im.group.file_quota_mb', '20', 'group', 'int'],
      ['im.group.default_join_mode', '0', 'group', 'int'],
      ['im.moment.max_images', '9', 'moment', 'int'],
      ['im.moment.review', '0', 'moment', 'bool'],
      ['im.transfer.note_max', '60', 'transfer', 'int'],
    ];
    for (const [k, v, g, t] of extraSeeds) {
      await conn.query('INSERT IGNORE INTO im_config (`k`,`v`,`group`,`type`) VALUES (?,?,?,?)', [k, v, g, t]);
    }
    console.log('[migrate] done');
  } finally {
    await conn.end();
  }
})().catch((e) => {
  console.error('[migrate] FAILED:', e.message);
  process.exit(1);
});
