/** Persistent scan control, using existing library fields and atomic sidecar checkpoints.
 * No media schema migration. Credentials are never part of the checkpoint. */
import { mkdirSync, readFileSync, writeFileSync, renameSync, openSync, closeSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import type { Db } from '../repository/db.ts';
import type { LibraryRow, SourceRow } from '../repository/types.ts';
import type { DavScanCursor } from '../scanner/provider.ts';
import { getLibrary, getSource, updateLibrary } from '../repository/library.ts';
import { matchWork, parseLocked, type TmdbClientLike } from './metadata_service.ts';
import { resolveTmdbProvider } from './tmdb_credentials.ts';

export const DEFAULT_SCAN_POLICY = { batchSize: 50, maxDirectories: 5, requestDelayMs: 2000 };
export interface ScanPolicy { batchSize: number; maxDirectories: number; requestDelayMs: number }
export interface ScanJob {
  identity?: string;
  cursor?: DavScanCursor;
  nextScanAt?: number;
  metadataNextAt?: number;
  metadataQueued?: boolean;
  lastResult?: unknown;
  lastError?: string;
}
const memory = new WeakMap<Db, Map<string, unknown>>();
function providerConfigured(provider: TmdbClientLike | null): boolean {
  if (!provider) return false;
  return typeof (provider as { isConfigured?: unknown }).isConfigured === 'function'
    ? (provider as { isConfigured: () => boolean }).isConfigured()
    : Boolean((provider as { apiKey?: string }).apiKey?.trim());
}
function missingProviderOutcome(provider: TmdbClientLike | null): 'no_key' | 'cloud_not_configured' {
  return provider && typeof (provider as { source?: unknown }).source === 'string' && (provider as { source: string }).source === 'cloud'
    ? 'cloud_not_configured' : 'no_key';
}
export class ScanJobStore {
  private folder: string | null;
  private values: Map<string, unknown>;
  constructor(db: Db, dbPath?: string) {
    this.folder = dbPath && dbPath !== ':memory:' ? join(dirname(dbPath), 'scan-state') : null;
    if (this.folder) mkdirSync(this.folder, { recursive: true });
    if (!memory.has(db)) memory.set(db, new Map());
    this.values = memory.get(db)!;
  }
  read<T>(key: string, fallback: T): T {
    if (!this.folder) return structuredClone((this.values.get(key) ?? fallback) as T);
    try { return JSON.parse(readFileSync(join(this.folder, key + '.json'), 'utf8')) as T; }
    catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return structuredClone(fallback);
      throw new Error('扫描续扫记录不可读，请保留记录并检查磁盘状态');
    }
  }
  write(key: string, value: unknown) {
    if (!this.folder) { this.values.set(key, structuredClone(value)); return; }
    const target = join(this.folder, key + '.json');
    const temp = target + '.' + process.pid + '.tmp';
    writeFileSync(temp, JSON.stringify(value));
    renameSync(temp, target);
  }
  lock(key: string): (() => void) | null {
    if (!this.folder) {
      if (this.values.has('lock-' + key)) return null;
      this.values.set('lock-' + key, true);
      return () => { this.values.delete('lock-' + key); };
    }
    const file = join(this.folder, key + '.lock');
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const fd = openSync(file, 'wx');
        writeFileSync(fd, JSON.stringify({ pid: process.pid })); closeSync(fd);
        return () => { try { unlinkSync(file); } catch { /* already released */ } };
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
        try {
          const pid = JSON.parse(readFileSync(file, 'utf8')).pid;
          if (!Number.isInteger(pid) || pid <= 0) return null;
          try { process.kill(pid, 0); return null; }
          catch (aliveError) { if ((aliveError as NodeJS.ErrnoException).code !== 'ESRCH') return null; }
          unlinkSync(file);
        } catch { return null; }
      }
    }
    return null;
  }
}
export function scanPolicy(lib: LibraryRow): ScanPolicy {
  let saved: Partial<ScanPolicy> = {};
  try { saved = JSON.parse(lib.scrape_profile ?? '{}').scan ?? {}; } catch { /* legacy profile */ }
  return {
    batchSize: valid(saved.batchSize, 1, 200) ? saved.batchSize! : 50,
    maxDirectories: valid(saved.maxDirectories, 1, 20) ? saved.maxDirectories! : 5,
    requestDelayMs: valid(saved.requestDelayMs, 1000, 30000) ? saved.requestDelayMs! : 2000,
  };
}
function valid(n: unknown, min: number, max: number) { return typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max; }
export function saveScanPlan(db: Db, libraryId: number, settings: Record<string, unknown>, store: ScanJobStore, clock = Date.now()) {
  const lib = getLibrary(db, libraryId);
  if (!lib) throw new Error('媒体库不存在');
  const src = getSource(db, lib.source_id);
  if (src?.kind !== 'webdav') throw new Error('分批定时扫描仅用于 WebDAV / OpenList 数据源');
  if (!valid(settings.intervalMinutes, 0, 10080) || !valid(settings.batchSize, 1, 200) ||
      !valid(settings.maxDirectories, 1, 20) || !valid(settings.requestDelayMs, 1000, 30000)) {
    throw new Error('扫描设置不合法：周期 0–10080 分钟，文件 1–200，目录 1–20，请求间隔 1000–30000 毫秒');
  }
  let profile: Record<string, unknown> = {};
  try { profile = JSON.parse(lib.scrape_profile ?? '{}'); } catch { /* legacy */ }
  updateLibrary(db, libraryId, { scan_interval_min: Number(settings.intervalMinutes), scrape_profile: JSON.stringify({ ...profile,
    scan: { batchSize: settings.batchSize, maxDirectories: settings.maxDirectories, requestDelayMs: settings.requestDelayMs } }) });
  const job = store.read<ScanJob>('library-' + libraryId, {});
  // Saving or pausing must never bypass a cooldown or discard the cursor.
  job.nextScanAt = Math.max(job.nextScanAt ?? 0, clock + Math.max(1, Number(settings.intervalMinutes)) * 60000);
  store.write('library-' + libraryId, job);
}
export function scanIdentity(lib: LibraryRow, src: SourceRow) {
  return createHash('sha256').update(JSON.stringify([lib.root_path, src.config, src.secret_ref])).digest('hex');
}
export function freshCursor(): DavScanCursor {
  return { directories: [{ path: '', depth: 0 }], pending: [], visited: [''], totalFiles: 0, totalDirectories: 0, complete: false };
}

export interface MetadataBatch {
  workIds: number[]; index: number; matched: number; review: number; skipped: number;
  state: 'running' | 'paused' | 'complete'; nextAt: number; outcome: string;
}
export function metadataBatchStatus(store: ScanJobStore) {
  const job = store.read<MetadataBatch | null>('metadata-batch', null);
  if (!job) return { state: 'idle', total: 0, processed: 0, remaining: 0, matched: 0, review: 0, skipped: 0, nextAt: 0, outcome: '' };
  return { state: job.state, total: job.workIds.length, processed: job.index,
    remaining: job.workIds.length - job.index, matched: job.matched, review: job.review,
    skipped: job.skipped, nextAt: job.nextAt, outcome: job.outcome };
}
// Snapshot existing media records only: never enumerate or open a cloud file.
export function startMetadataBatch(db: Db, store: ScanJobStore) {
  const unlock = store.lock('metadata-batch-control');
  if (!unlock) throw new Error('补刮任务正在更新，请稍后重试');
  try {
    const previous = store.read<MetadataBatch | null>('metadata-batch', null);
    if (previous && previous.state !== 'complete' && previous.index < previous.workIds.length) {
      previous.state = 'running'; store.write('metadata-batch', previous);
    } else {
      const rows = db.prepare(`SELECT w.id,w.locked_fields FROM work w WHERE w.deleted_at IS NULL
        AND w.kind NOT IN ('other','homevideo') AND w.tmdb_id IS NULL AND w.scrape_state IN ('pending','failed')
        AND EXISTS (SELECT 1 FROM media_file m WHERE m.work_id=w.id AND m.missing_since IS NULL)
        ORDER BY w.id`).all() as unknown as {id:number; locked_fields:string|null}[];
      const workIds = rows.filter(w => !parseLocked(w.locked_fields).has('tmdb_id')).map(w => w.id);
      store.write('metadata-batch', { workIds, index: 0, matched: 0, review: 0, skipped: 0,
        state: workIds.length ? 'running' : 'complete', nextAt: 0, outcome: '' } satisfies MetadataBatch);
    }
    return metadataBatchStatus(store);
  } finally { unlock(); }
}
export function pauseMetadataBatch(store: ScanJobStore) {
  const unlock = store.lock('metadata-batch-control');
  if (!unlock) throw new Error('当前批次正在刮削，请稍后重试');
  try {
    const job = store.read<MetadataBatch | null>('metadata-batch', null);
    if (job?.state === 'running') { job.state = 'paused'; store.write('metadata-batch', job); }
    return metadataBatchStatus(store);
  } finally { unlock(); }
}
export async function runMetadataBatch(db: Db, store: ScanJobStore,
  cfg: TmdbClientLike | null = resolveTmdbProvider({ timeoutMs: 5000 }), clock = Date.now()) {
  const control = store.lock('metadata-batch-control');
  if (!control) return metadataBatchStatus(store);
  let unlock: (() => void) | null = null;
  try {
    const job = store.read<MetadataBatch | null>('metadata-batch', null);
    if (!job || job.state !== 'running' || job.nextAt > clock) return metadataBatchStatus(store);
    unlock = store.lock('tmdb');
    if (!unlock) return metadataBatchStatus(store);
    const throttle = store.read('tmdb-throttle', { nextAt: 0 });
    if (throttle.nextAt > clock) { job.nextAt = throttle.nextAt; job.outcome = 'cooldown'; }
    else if (!providerConfigured(cfg)) { job.state = 'paused'; job.outcome = missingProviderOutcome(cfg); }
    else {
      for (let n = 0; n < 10 && job.index < job.workIds.length; n++) {
        const id = job.workIds[job.index];
        const w = db.prepare(`SELECT tmdb_id,scrape_state,locked_fields FROM work WHERE id=? AND deleted_at IS NULL
          AND EXISTS (SELECT 1 FROM media_file m WHERE m.work_id=work.id AND m.missing_since IS NULL)`).get(id) as
          {tmdb_id:number|null; scrape_state:string; locked_fields:string|null} | undefined;
        if (!w || w.tmdb_id !== null || !['pending','failed'].includes(w.scrape_state) || parseLocked(w.locked_fields).has('tmdb_id')) {
          job.skipped++; job.index++; continue;
        }
        const r = await matchWork(db, id, cfg);
        job.outcome = r.outcome;
        if (r.outcome === 'matched') job.matched++;
        else if (r.outcome === 'conflict' || r.outcome === 'not_found') job.review++;
        else if (r.outcome === 'locked' || r.outcome === 'skipped_kind') job.skipped++;
        else {
          job.nextAt = clock + Math.max((r.errorStatus === 429 || r.outcome === 'auth_failed' ? 30 : 5) * 60000, r.errorRetryAfterMs ?? 0);
          store.write('tmdb-throttle', { nextAt: job.nextAt });
          store.write('metadata-batch', job); // Keep this item for retry after cooldown.
          return metadataBatchStatus(store);
        }
        job.index++;
        store.write('metadata-batch', job); // Resume across app/sidecar restarts.
        await new Promise(resolve => setTimeout(resolve, 300));
      }
      job.nextAt = Date.now() + 60000;
      if (job.index === job.workIds.length) job.state = 'complete';
    }
    store.write('metadata-batch', job);
    return metadataBatchStatus(store);
  } finally { unlock?.(); control(); }
}

export async function scrapeImported(db: Db, libraryId: number, store: ScanJobStore,
  cfg: TmdbClientLike | null = resolveTmdbProvider({ timeoutMs: 5000 }), clock = Date.now()) {
  const job = store.read<ScanJob>('library-' + libraryId, {});
  const summary = { matched: 0, review: 0, failed: 0, remaining: 0, outcome: 'complete' };
  const queue = () => db.prepare(`SELECT DISTINCT w.id FROM work w JOIN media_file m ON m.work_id=w.id
    WHERE m.library_id=? AND m.missing_since IS NULL AND w.deleted_at IS NULL
    AND w.kind NOT IN ('other','homevideo') AND w.scrape_state='pending' ORDER BY w.id`).all(libraryId) as unknown as {id:number}[];
  const rows = queue();
  if (!rows.length) { job.metadataQueued = false; store.write('library-' + libraryId, job); return summary; }
  summary.remaining = rows.length;
  job.metadataQueued = true;
  if ((job.metadataNextAt ?? 0) > clock) { summary.outcome = 'cooldown'; store.write('library-' + libraryId, job); return summary; }
  const unlock = store.lock('tmdb');
  if (!unlock) { summary.outcome = 'busy'; store.write('library-' + libraryId, job); return summary; }
  try {
    if (!providerConfigured(cfg)) { summary.outcome = missingProviderOutcome(cfg); job.metadataNextAt = clock + 15 * 60000; }
    else {
      // Global pacing also applies when two libraries import simultaneously.
      const throttle = store.read('tmdb-throttle', { nextAt: 0 });
      if (throttle.nextAt > clock) { summary.outcome = 'cooldown'; job.metadataNextAt = throttle.nextAt; }
      else for (const row of rows.slice(0, 10)) {
        const r = await matchWork(db, row.id, cfg);
        if (r.outcome === 'matched') summary.matched++;
        else if (r.outcome === 'conflict' || r.outcome === 'not_found') summary.review++;
        else if (r.outcome !== 'locked' && r.outcome !== 'skipped_kind') {
          summary.failed++; summary.outcome = r.outcome;
          const nextAt = clock + Math.max((r.errorStatus === 429 || r.outcome === 'auth_failed' ? 30 : 5) * 60000, r.errorRetryAfterMs ?? 0);
          job.metadataNextAt = nextAt; store.write('tmdb-throttle', { nextAt });
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    }
    summary.remaining = queue().length;
    job.metadataQueued = summary.remaining > 0;
    job.metadataNextAt = Math.max(job.metadataNextAt ?? 0, clock + 60000);
    const latestJob = store.read<ScanJob>('library-' + libraryId, {});
    Object.assign(latestJob, { metadataQueued: job.metadataQueued, metadataNextAt: job.metadataNextAt });
    if (latestJob.lastResult && typeof latestJob.lastResult === 'object') latestJob.lastResult = { ...latestJob.lastResult, metadata: summary };
    store.write('library-' + libraryId, latestJob);
    return summary;
  } finally { unlock(); }
}
