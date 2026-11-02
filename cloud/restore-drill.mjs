/**
 * 真实恢复演练。
 *
 * 目的：证明「备份是可用的」，而不只是「备份文件存在」。
 * 步骤：校验和比对 → 复制到临时目录 → integrity_check → 行数与 manifest 比对
 *       → 用真实 app 打开副本并实际处理请求 → 清理临时副本。
 *
 * 安全约束：**只读备份副本，绝不触碰线上库**。副本落在系统临时目录，演练结束即删除。
 *
 * 用法：
 *   node restore-drill.mjs                      # 取目录里最新的一份备份
 *   node restore-drill.mjs <备份文件路径>
 */
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createApp } from './app.mjs';
import { createLogger } from './logger.mjs';
import { inspectBackup } from './backup.mjs';

const quiet = { error() {}, warn() {}, log() {} };

export function latestBackup(directory) {
  const files = readdirSync(directory).filter((name) => name.endsWith('.sqlite')).sort();
  if (!files.length) throw new Error(`no backup found in ${directory}`);
  return join(directory, files.at(-1));
}

export async function restoreDrill({ backupFile, manifestPath, workDir = tmpdir(), clock = () => new Date() }) {
  const file = resolve(backupFile);
  const manifest = JSON.parse(readFileSync(manifestPath ?? `${file}.manifest.json`, 'utf8'));
  const steps = [];
  const dir = mkdtempSync(join(workDir, 'lumora-restore-'));
  const copy = join(dir, 'restored.sqlite');
  try {
    copyFileSync(file, copy);

    const sha256 = createHash('sha256').update(readFileSync(file)).digest('hex');
    steps.push({ step: 'checksum_matches_manifest', ok: sha256 === manifest.sha256, sha256 });
    if (sha256 !== manifest.sha256) throw new Error('backup checksum does not match its manifest');

    const { integrity_check, counts } = inspectBackup(copy);
    steps.push({ step: 'integrity_check_ok', ok: integrity_check === 'ok', integrity_check });

    const mismatched = Object.keys(manifest.counts ?? {}).filter((table) => (manifest.counts[table] ?? null) !== (counts[table] ?? null));
    steps.push({ step: 'row_counts_match_manifest', ok: mismatched.length === 0, mismatched });

    // 用真实 app 打开副本并实际响应请求：证明它不只是「能读」，而是「能跑」
    const app = createApp({ environment: 'test', dbPath: copy, log: createLogger('error', quiet) });
    const server = createServer(app.handler);
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/healthz`);
      steps.push({ step: 'restored_database_serves_requests', ok: response.status === 200, status: response.status });
    } finally {
      await new Promise((done) => server.close(done));
    }
    const users = app.db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
    app.db.close();
    steps.push({ step: 'users_preserved', ok: users === counts.users, users });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return { ok: steps.every((step) => step.ok), backup_file: file, steps, finished_at: clock().toISOString() };
}

if (process.argv[1]?.endsWith('restore-drill.mjs')) {
  const log = createLogger(process.env.CLOUD_LOG_LEVEL ?? 'info');
  try {
    // 参数既可能是单份备份，也可能是备份目录（取目录里最新一份）
    const arg = process.argv[2] ?? process.env.CLOUD_BACKUP_DIR ?? '.';
    const target = statSync(arg).isDirectory() ? latestBackup(arg) : resolve(arg);
    const report = await restoreDrill({ backupFile: target });
    log(report.ok ? 'info' : 'error', 'restore_drill', report);
    if (!report.ok) process.exitCode = 2;
  } catch (error) {
    log('error', 'restore_drill_failed', { error });
    process.exitCode = 1;
  }
}
