import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * 迁移清单显式列出，不做目录扫描：
 * 目录扫描会让「新迁移文件忘了上传」变成静默的缺失状态；
 * 显式清单在文件缺失时直接启动失败（fail-closed）。
 * 新增迁移时追加到此数组，且只允许追加。
 */
const MIGRATIONS = ['001_initial.sql', '002_retention.sql'];

const migrationSql = MIGRATIONS.map((name) => readFileSync(new URL(`./migrations/${name}`, import.meta.url), 'utf8'));

export { MIGRATIONS };

export function openDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = new DatabaseSync(path);
  // 清理任务与服务可能同时开库，给锁等待留出余量，避免直接 SQLITE_BUSY
  db.exec('PRAGMA busy_timeout = 5000');
  for (const sql of migrationSql) db.exec(sql);
  return db;
}
