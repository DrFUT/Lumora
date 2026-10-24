/**
 * 运维主任务：保留策略清理 + 在线备份 + 备份轮转 + 容量闸门 + 心跳/告警。
 *
 * 用法（systemd timer 调用）：
 *   CLOUD_ENV=development CLOUD_DB_PATH=... node maintenance.mjs          # 执行一次维护
 *   CLOUD_ENV=development CLOUD_DB_PATH=... node maintenance.mjs --check  # 只检查新鲜度/容量，不做备份
 *
 * 退出码约定（systemd 会据此标记 failed 并触发 OnFailure）：
 *   0 成功 · 1 执行失败 · 3 容量闸门拒绝（磁盘/库体超限）
 *   5 备份过期或从未成功（--check 专用）
 *
 * 设计要点：
 * - 备份先于清理失败也要留痕：任何异常都写 last-failure.json 再退出非零
 * - 容量闸门在备份**之前**判断：磁盘不够时不做半份备份，避免制造"看起来有备份"的假象
 * - 轮转只删自己创建的 run-* 目录，绝不触碰其它路径
 * - 保留预算（keep × 库体）单独估算并写入心跳：库长大后 14 份副本未必放得下，
 *   这种情况只告警不拒跑——拒跑会连"当天的备份"都拿不到，比告警更糟
 * - --check 提供**带外**新鲜度判定：心跳文件本身可能随卷一起失效，
 *   所以判定必须能在另一条定时链上独立跑出来，而不是只写在心跳里自证
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, statfsSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { backupDatabase, inspectBackup } from './backup.mjs';
import { loadConfig } from './config.mjs';
import { openDatabase } from './db.mjs';
import { createLogger } from './logger.mjs';
import { pruneDatabase } from './retention.mjs';

const config = loadConfig({ environment: process.env.CLOUD_ENV ?? 'development', dbPath: process.env.CLOUD_DB_PATH });
const log = createLogger(config.logLevel);
const opsDir = join(config.ops.dataDir, 'ops');
const fallbackOpsDir = join(config.ops.backupDir, 'ops');
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const MAX_AGE_HOURS = Number(process.env.CLOUD_BACKUP_MAX_AGE_HOURS ?? 26);

const writeJson = (name, value) => {
  // 主目标写不进去时降级写进备份目录，保证「失败本身」一定留痕
  for (const dir of [opsDir, fallbackOpsDir]) {
    try { mkdirSync(dir, { recursive: true, mode: 0o700 }); writeFileSync(join(dir, name), `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 }); return; } catch { /* 继续尝试下一个位置 */ }
  }
};

/** 心跳可能落在两个位置（主目录不可写时的降级落点），读的时候两处都看，取较新的一份。 */
function readHeartbeat(name) {
  const candidates = [];
  for (const dir of [opsDir, fallbackOpsDir]) {
    const file = join(dir, name);
    try { candidates.push({ file, value: JSON.parse(readFileSync(file, 'utf8')) }); } catch { /* 不存在或损坏都跳过 */ }
  }
  if (candidates.length === 0) return null;
  return candidates.sort((a, b) => String(b.value?.at ?? '').localeCompare(String(a.value?.at ?? '')))[0];
}

async function alert(level, event, payload) {
  const url = process.env.CLOUD_ALERT_WEBHOOK ?? '';
  if (!url) return; // 未配置外部告警通道时，靠 journal + systemd failed 状态暴露
  try {
    await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ service: 'lumora-cloud', level, event, ...payload }), signal: AbortSignal.timeout(5000) });
  } catch { log('warn', 'alert_delivery_failed', { event }); }
}

/**
 * 磁盘余量必须能容忍「数据目录尚未创建」的首次安装场景：
 * 之前直接 statfs(dataDir) 会在 ENOENT 时把整次维护打成失败，
 * 而首次上线恰恰是 dataDir 还不存在的时候。这里向上找到第一个真实存在的祖先。
 */
function volumeFreeMb(path) {
  let probe = resolve(path);
  for (;;) {
    try {
      const stats = statfsSync(probe);
      return Math.floor((Number(stats.bavail) * Number(stats.bsize)) / 1048576);
    } catch {
      const parent = dirname(probe);
      if (parent === probe) throw new Error(`cannot determine free space for ${path}`);
      probe = parent;
    }
  }
}

function dirMb(path) {
  if (!existsSync(path)) return 0;
  let total = 0;
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const full = join(path, entry.name);
    try { total += entry.isDirectory() ? dirMb(full) : statSync(full).size; } catch { /* 忽略瞬时消失的文件 */ }
  }
  return total;
}

/**
 * 轮转：只认自己创建的 run-* 目录。
 * 同时把「没有 manifest 的目录」单独计数（多半是异常退出的残留）——
 * 这类残留不自动删除，避免把一次失败留下的现场也清掉，但必须能被看见。
 */
function rotate(backupRoot, keep) {
  if (!existsSync(backupRoot)) return { removed: [], kept: 0, incomplete: [] };
  const runs = readdirSync(backupRoot).filter((name) => name.startsWith('run-')).sort().reverse();
  const complete = [];
  const incomplete = [];
  for (const name of runs) {
    const dir = join(backupRoot, name);
    let files = [];
    try { files = readdirSync(dir); } catch { incomplete.push(name); continue; }
    (files.some((f) => f.endsWith('.manifest.json')) ? complete : incomplete).push(name);
  }
  const removed = complete.slice(keep);
  for (const name of removed) rmSync(join(backupRoot, name), { recursive: true, force: true });
  return { removed, kept: complete.length - removed.length, incomplete };
}

/** 保留预算：keep 份副本 + 1 次正在进行中的写入，最坏情况要占用多少空间。 */
function retentionBudget({ dbMb, keep, freeMb, backupDir }) {
  const needMb = Math.ceil(dbMb) * (keep + 1);
  const usedMb = Math.round((dirMb(backupDir) / 1048576) * 10) / 10;
  return { keep, db_mb: dbMb, need_mb: needMb, free_mb: freeMb, used_mb: usedMb, ok: needMb < freeMb };
}

/** 唯一运行目录：同一秒内重复触发不会把两次备份混进同一个目录。 */
function uniqueRunDir(root) {
  const base = join(root, `run-${stamp}`);
  if (!existsSync(base)) return base;
  return `${base}-${process.pid}`;
}

async function main() {
  const startedAt = Date.now();
  try { mkdirSync(config.ops.dataDir, { recursive: true, mode: 0o700 }); } catch { /* 只读挂载时仍继续，由 writeJson 降级留痕 */ }
  const freeMb = volumeFreeMb(config.ops.dataDir);
  const dbBytes = existsSync(config.dbPath) ? statSync(config.dbPath).size : 0;
  const dbMb = Math.round((dbBytes / 1048576) * 10) / 10;
  if (freeMb < config.ops.minFreeMb) {
    const detail = { event: 'ops_aborted_disk_low', free_mb: freeMb, min_free_mb: config.ops.minFreeMb };
    log('error', 'ops_aborted_disk_low', detail); writeJson('last-failure.json', { ...detail, at: new Date().toISOString() });
    await alert('critical', 'ops_aborted_disk_low', detail); return 3;
  }
  if (dbMb > config.ops.maxDbMb) {
    const detail = { event: 'ops_aborted_db_too_large', db_mb: dbMb, max_db_mb: config.ops.maxDbMb };
    log('error', 'ops_aborted_db_too_large', detail); writeJson('last-failure.json', { ...detail, at: new Date().toISOString() });
    await alert('critical', 'ops_aborted_db_too_large', detail); return 3;
  }

  const budget = retentionBudget({ dbMb, keep: config.ops.backupKeep, freeMb, backupDir: config.ops.backupDir });
  if (!budget.ok) {
    // 容量不够承载保留集：不拒跑（否则当天连一份备份都没有），但必须留下明确证据
    log('warn', 'retention_budget_short', budget);
    await alert('warning', 'retention_budget_short', budget);
  }

  const db = openDatabase(config.dbPath);
  let pruned;
  try { pruned = pruneDatabase(db, config.retention); } finally { db.close(); }

  const runDir = uniqueRunDir(config.ops.backupDir);
  const manifest = backupDatabase({ dbPath: config.dbPath, destination: runDir });
  const inspected = inspectBackup(manifest.file);
  if (inspected.integrity_check !== 'ok') {
    const detail = { event: 'backup_integrity_failed', file: manifest.file, integrity_check: inspected.integrity_check };
    log('error', 'backup_integrity_failed', detail); writeJson('last-failure.json', { ...detail, at: new Date().toISOString() });
    await alert('critical', 'backup_integrity_failed', detail); return 1;
  }

  const rotation = rotate(config.ops.backupDir, config.ops.backupKeep);
  const heartbeat = {
    at: new Date().toISOString(), duration_ms: Date.now() - startedAt, db_path: config.dbPath,
    db_mb: dbMb, free_mb: freeMb, pruned, backup: { file: manifest.file, sha256: manifest.sha256, size_bytes: manifest.size_bytes, counts: manifest.counts },
    backups_kept: rotation.kept, backups_removed: rotation.removed.length,
    backups_incomplete: rotation.incomplete, retention: budget,
  };
  writeJson('last-success.json', heartbeat);
  log('info', 'ops_completed', heartbeat);
  return 0;
}

/**
 * --check：只判定"最近一次成功备份是否还在新鲜期内"，不产生备份、不改数据库。
 * 单独挂一条定时链，是为了让"备份没跑"这件事本身也能被发现——
 * 只依赖心跳文件自证，一旦目录/磁盘同时出问题就会静默。
 */
async function check() {
  const now = Date.now();
  const last = readHeartbeat('last-success.json');
  const freeMb = volumeFreeMb(config.ops.dataDir);
  const dbBytes = existsSync(config.dbPath) ? statSync(config.dbPath).size : 0;
  const dbMb = Math.round((dbBytes / 1048576) * 10) / 10;
  const budget = retentionBudget({ dbMb, keep: config.ops.backupKeep, freeMb, backupDir: config.ops.backupDir });
  const ageHours = last ? Math.round(((now - Date.parse(last.value.at)) / 3600000) * 10) / 10 : null;
  const result = { at: new Date().toISOString(), last_success_at: last?.value?.at ?? null, age_hours: ageHours, max_age_hours: MAX_AGE_HOURS, free_mb: freeMb, retention: budget };

  if (!last) {
    const detail = { ...result, event: 'backup_never_succeeded' };
    log('error', 'backup_never_succeeded', detail); writeJson('last-check.json', detail);
    await alert('critical', 'backup_never_succeeded', detail); return 5;
  }
  if (!Number.isFinite(ageHours) || ageHours > MAX_AGE_HOURS) {
    const detail = { ...result, event: 'backup_stale' };
    log('error', 'backup_stale', detail); writeJson('last-check.json', detail);
    await alert('critical', 'backup_stale', detail); return 5;
  }
  if (freeMb < config.ops.minFreeMb) {
    const detail = { ...result, event: 'disk_low', min_free_mb: config.ops.minFreeMb };
    log('error', 'disk_low', detail); writeJson('last-check.json', detail);
    await alert('critical', 'disk_low', detail); return 3;
  }
  const detail = { ...result, event: 'backup_fresh', ok: true, budget_ok: budget.ok };
  writeJson('last-check.json', detail);
  log(budget.ok ? 'info' : 'warn', 'backup_fresh', detail);
  return 0;
}

const runner = process.argv.includes('--check') ? check : main;
runner().then((code) => { process.exitCode = code; }).catch(async (error) => {
  log('error', 'ops_failed', { error });
  writeJson('last-failure.json', { event: 'ops_failed', message: String(error?.message ?? error), at: new Date().toISOString() });
  await alert('critical', 'ops_failed', { message: String(error?.message ?? error) });
  process.exitCode = 1;
});
