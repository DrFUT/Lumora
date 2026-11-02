/**
 * 保留策略执行入口。
 *
 * 用法（在服务主机上）：
 *   CLOUD_ENV=development CLOUD_DB_PATH=/var/lib/lumora-cloud/cloud-development.sqlite \
 *     /opt/lumora-cloud/node/bin/node /opt/lumora-cloud/app/prune.mjs
 *
 * 设计：独立进程 + 单事务。不与服务进程耦合，因此服务重启不会打断清理，清理失败也不会影响服务。
 * 默认不挂定时器；是否启用 systemd timer 由运维决定（见 docs 报告的「待决策」一节）。
 */
import { loadConfig } from './config.mjs';
import { openDatabase } from './db.mjs';
import { createLogger } from './logger.mjs';
import { pruneDatabase } from './retention.mjs';

const config = loadConfig({ environment: process.env.CLOUD_ENV ?? 'development', dbPath: process.env.CLOUD_DB_PATH });
const log = createLogger(config.logLevel);
const db = openDatabase(config.dbPath);

try {
  const result = pruneDatabase(db, config.retention);
  log('info', 'retention_pruned', { ...result, db_path: config.dbPath });
} catch (error) {
  log('error', 'retention_failed', { error, db_path: config.dbPath });
  process.exitCode = 1;
} finally {
  db.close();
}
