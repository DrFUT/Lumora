/**
 * 在线一致性备份。
 *
 * 为什么不用 cp：直接复制正在使用的 SQLite 文件可能拿到撕裂的页。
 * 这里用 `VACUUM INTO`，它在读事务内产出一份逻辑一致、已整理过的副本。
 *
 * 用法：
 *   node backup.mjs [目标目录]
 *   默认目录：<数据库所在目录>/backups
 *
 * 产出：一份 .sqlite 副本 + 同名 .manifest.json（含 sha256 / 大小 / 行数 / integrity_check）。
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { loadConfig } from './config.mjs';
import { createLogger } from './logger.mjs';
import { MIGRATIONS, openDatabase } from './db.mjs';

export const COUNTED_TABLES = ['users', 'sessions', 'email_actions', 'watch_events', 'sync_changes', 'idempotency_keys', 'sync_watermarks'];

/** 打开一份备份副本做只读体检，不改动它。 */
export function inspectBackup(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const integrity = db.prepare('PRAGMA integrity_check').get();
    const counts = {};
    for (const table of COUNTED_TABLES) {
      try { counts[table] = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n; } catch { counts[table] = null; }
    }
    return { integrity_check: Object.values(integrity ?? {})[0] ?? 'unknown', counts };
  } finally { db.close(); }
}

export function backupDatabase({ dbPath, destination, clock = () => new Date() }) {
  const target = resolve(destination);
  mkdirSync(target, { recursive: true });
  const stamp = clock().toISOString().replace(/[:.]/g, '-');
  const file = join(target, `lumora-${stamp}.sqlite`);
  if (existsSync(file)) throw new Error(`refusing to overwrite an existing backup: ${file}`);

  const db = openDatabase(dbPath);
  try {
    db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  } finally { db.close(); }

  const bytes = readFileSync(file);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const { integrity_check, counts } = inspectBackup(file);
  const manifest = {
    source: dbPath, file, size_bytes: statSync(file).size, sha256,
    created_at: clock().toISOString(), integrity_check, migrations: MIGRATIONS, counts,
  };
  writeFileSync(`${file}.manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return manifest;
}

if (process.argv[1]?.endsWith('backup.mjs')) {
  const config = loadConfig({ environment: process.env.CLOUD_ENV ?? 'development', dbPath: process.env.CLOUD_DB_PATH });
  const log = createLogger(config.logLevel);
  const destination = process.argv[2] ?? process.env.CLOUD_BACKUP_DIR ?? join(dirname(resolve(config.dbPath)), 'backups');
  try {
    const manifest = backupDatabase({ dbPath: config.dbPath, destination });
    log('info', 'backup_created', manifest);
    if (manifest.integrity_check !== 'ok') process.exitCode = 2;
  } catch (error) {
    log('error', 'backup_failed', { error, db_path: config.dbPath, destination });
    process.exitCode = 1;
  }
}
