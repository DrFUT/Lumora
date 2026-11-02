/**
 * MyCinema · 数据库连接与通用原语
 *
 * 分层位置：数据库 → **Repository（本目录）** → Service → UI
 *
 * 运行要求（零依赖，用 Node 内置能力）：
 *   node --experimental-strip-types --experimental-sqlite <script>.ts
 *   Node ≥ 22.6（类型剥离）+ ≥ 22.5（node:sqlite）
 */

import { DatabaseSync } from 'node:sqlite';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';

export type Db = DatabaseSync;

/**
 * 迁移清单。**按数组顺序**应用，靠 PRAGMA user_version 记录已到哪一版。
 *
 * ★ 已发布的迁移不可修改 —— 变更只能追加新的 0004_xxx.sql 并在这里登记。
 *   （0001 已发布；0002 为 Step 3 扫描系统；0003 为 S5 Matcher 与人工修正；
 *    0004 为 S6 WebDAV 缓存层：dir_cache + 源指纹 + size_untrusted；
 *    0007 为 P9 Step 4 的 Section：频道内栏目 + collection.section_id）
 *
 *   ⚠️ 编号跳跃说明：0007 不是笔误。0002 已被 0002_scan.sql 占用，
 *      Section 的设计文档原写 0002_section.sql 属于历史笔误，
 *      已按 P9 Step 4 裁决 1 更正为 0007_section.sql（迁移编号不可复用）。
 */
const MIGRATIONS: readonly { version: number; file: string }[] = [
  { version: 1, file: '0001_init.sql' },
  { version: 2, file: '0002_scan.sql' },
  { version: 3, file: '0003_match.sql' },
  { version: 4, file: '0004_webdav.sql' },
  { version: 5, file: '0005_webdav_range.sql' },
  { version: 6, file: '0006_cache_hit.sql' },
  { version: 7, file: '0007_section.sql' },
  { version: 8, file: '0008_work_presentation.sql' },
  { version: 9, file: '0009_playback_event_receipt.sql' },
  { version: 10, file: '0010_player_integration.sql' },
];

/**
 * 迁移目录**运行期解析**（★ `C-2` · 第 40 轮 · HY4 授权）。按优先级递减，**逐档验存**：
 *
 *   ① `LUMORA_MIGRATIONS_DIR` —— Rust 侧按 ADR-0024 §3 解析后注入 ⇒ **发布形态首选**。
 *   ② `<本文件>/../src-tauri/migrations/` —— 开发机源码树（**原行为，⛔ 逐字保留**）。
 *   ③ `<本文件>/../migrations/` —— 打包布局（`repository/` 与 `migrations/` 同级）。
 *
 * ⚠ 为什么必须改（实证，非推断）：原实现 = `new URL('../src-tauri/migrations/', import.meta.url)`，
 *   是**源码树相对假设**。安装到 `<install>/repository/db.ts` 后会解析成
 *   `<install>/src-tauri/migrations/` ⇒ 首次开库即
 *   `ENOENT: no such file or directory, open '<install>\src-tauri\migrations\0001_init.sql'`
 *   ⇒ IPC 全链路失效（第 40 轮全流程验证实测捕获）。
 *   ADR-0024 §3 明令「路径由 Rust 解析注入，⛔ 不在 node 侧硬编码」—— 本行原实现违反该条。
 */
function resolveMigrationDir(): URL {
  const candidates: string[] = [];
  const envDir = process.env.LUMORA_MIGRATIONS_DIR;
  if (envDir) candidates.push(envDir);
  candidates.push(fileURLToPath(new URL('../src-tauri/migrations/', import.meta.url)));
  candidates.push(fileURLToPath(new URL('../migrations/', import.meta.url)));
  for (const c of candidates) {
    if (existsSync(c)) return pathToFileURL(join(c, '/'));
  }
  // 三档皆不存在 ⇒ 回落源码树路径，保持原报错语义（让 `readFileSync` 抛可诊断的 ENOENT）
  return new URL('../src-tauri/migrations/', import.meta.url);
}

/** 迁移文件路径：**运行期解析**（① Rust 注入 ＞ ② 源码树 ＞ ③ 打包布局），不依赖进程 cwd */
const MIGRATION_DIR = resolveMigrationDir();

const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;

// ------------------------------------------------------------------ 打开连接

export interface OpenOptions {
  /** 默认 ':memory:'（验收与单测用） */
  path?: string;
  /** 默认 true：打开即应用迁移 */
  migrate?: boolean;
  /**
   * ★ P10 · T3-1（`Q-T3-1-2` = ①）：`busy_timeout`（毫秒）→ `new DatabaseSync(path, { timeout })`。
   * **不传 = 不设置**（回到 SQLite 默认的"立即失败"）。
   *
   * ★★ 只有调用方**显式传入**时才生效 —— 由 `service/ipc_host.ts` 的 `openHostDb`
   *    对**文件库**传 `1000`；**`:memory:` 单测主力路径不传**（`T3-1 §6.2 D-2 = ①` / `A-3-2 = ①`），
   *    以保证既有 1033 项基线的行为逐字节不变（`V-6`）。
   */
  timeout?: number;
}

export function openDb(opts: OpenOptions = {}): Db {
  const path = opts.path ?? ':memory:';
  // ★ T3-1：`busy_timeout` 解决 SQLITE_BUSY 等待；`openHostDb` 的整段重试解决初始化竞争。
  //   两者必须同批落地（`Q-T3-1-2` 附条件）—— 单独任一项都不达标。
  const db =
    opts.timeout === undefined
      ? new DatabaseSync(path)
      : new DatabaseSync(path, { timeout: opts.timeout });

  // PRAGMA 必须在事务外设置
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA journal_mode = WAL'); // 内存库为 no-op，但不报错
  db.exec('PRAGMA synchronous = NORMAL');

  if (opts.migrate !== false) applyMigrations(db);
  return db;
}

/**
 * 应用迁移。幂等：靠 PRAGMA user_version 记录已到哪一版。
 * ★ 已发布的迁移不可修改 —— 变更只能新增 0002_xxx.sql 并在这里追加。
 */
export function applyMigrations(db: Db): number {
  const current = schemaVersion(db);
  let applied = 0;

  for (const m of MIGRATIONS) {
    if (current >= m.version) continue;

    const sql = readFileSync(new URL(m.file, MIGRATION_DIR), 'utf8');
    db.exec('BEGIN');
    try {
      db.exec(sql);
      // PRAGMA 不能参数化；version 来自上面的常量清单，不是用户输入
      db.exec(`PRAGMA user_version = ${m.version}`);
      db.exec('COMMIT');
      applied += 1;
    } catch (err) {
      db.exec('ROLLBACK');
      throw new Error(`迁移 ${m.file} 失败：${(err as Error).message}`);
    }
  }

  return applied;
}

export function schemaVersion(db: Db): number {
  const row = db.prepare('PRAGMA user_version').get() as unknown as { user_version: number } | undefined;
  return row?.user_version ?? 0;
}

// ---------------------------------------------------------------------- 事务

const depth = new WeakMap<Db, number>();

/**
 * 事务。嵌套调用不会开新事务 —— 直接在外层事务里执行（SQLite 嵌套需 SAVEPOINT，
 * 当前业务用不到；真需要时再引入 savepoint 版本）。
 *
 * 抛异常 → 整体 ROLLBACK。这是 Repository 层唯一的事务入口。
 */
export function tx<T>(db: Db, fn: () => T): T {
  const d = depth.get(db) ?? 0;
  if (d > 0) return fn();

  db.exec('BEGIN IMMEDIATE');
  // A failed BEGIN must not leave this connection marked as transactional.
  depth.set(db, d + 1);
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  } finally {
    depth.set(db, d);
  }
}

// ------------------------------------------------------------------ 值转换

/** UTC Unix 秒 */
export function now(): number {
  return Math.floor(Date.now() / 1000);
}

/**
 * boolean → 0/1。
 * ★ node:sqlite **不接受 boolean 绑定**（会抛 "cannot be bound to SQLite parameter"），
 *   所以所有布尔都必须经这里转换。
 */
export function b(v: boolean | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  return v ? 1 : 0;
}

/** 0/1 → boolean（读取侧） */
export function unb(v: number | null | undefined): boolean {
  return v === 1;
}

/** 任意值 → JSON 字符串（null 透传） */
export function j(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return JSON.stringify(v);
}

/** JSON 字符串 → 任意值（失败返回 null，不让坏数据炸掉整页） */
export function pj<T>(v: string | null | undefined): T | null {
  if (!v) return null;
  try {
    return JSON.parse(v) as T;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------ 通用写入原语

/** node:sqlite 能绑定的值类型（★ 它不接受 boolean —— 必须经 b() 转 0/1） */
export type BindValue = null | number | bigint | string | Uint8Array;

/**
 * 插入一行。列名来自调用方传入的对象键 —— **调用方必须是字面量，不接受用户输入**。
 * @returns lastInsertRowid
 */
export function insertRow(
  db: Db,
  table: string,
  values: Record<string, unknown>,
): number {
  const keys = Object.keys(values).filter((k) => values[k] !== undefined);
  if (keys.length === 0) throw new Error(`insertRow(${table}): 没有可插入的列`);

  const cols = keys.join(', ');
  const params = keys.map((k) => `@${k}`).join(', ');
  const stmt = db.prepare(`INSERT INTO ${table} (${cols}) VALUES (${params})`);
  const result = stmt.run(bindable(values, keys));
  return Number(result.lastInsertRowid);
}

/**
 * 按主键更新一行（白名单列）。
 * 白名单之外的键**静默忽略** —— 防止把 UI 传来的野字段写进 SQL。
 * @returns 是否命中（changes > 0）
 */
export function updateRow(
  db: Db,
  table: string,
  id: number | string,
  patch: Record<string, unknown>,
  allowed: readonly string[],
  idColumn = 'id',
): boolean {
  const keys = Object.keys(patch).filter(
    (k) => allowed.includes(k) && patch[k] !== undefined,
  );
  if (keys.length === 0) return false;

  const set = keys.map((k) => `${k} = @${k}`).join(', ');
  const stmt = db.prepare(
    `UPDATE ${table} SET ${set} WHERE ${idColumn} = @__id`,
  );
  const result = stmt.run({ ...bindable(patch, keys), __id: id });
  return result.changes > 0;
}

/**
 * node:sqlite 只接受 null / number / bigint / string / Uint8Array。
 * 这里把 boolean 转成 0/1，其余原样透传。
 */
function bindable(
  source: Record<string, unknown>,
  keys: string[],
): Record<string, BindValue> {
  const out: Record<string, BindValue> = {};
  for (const k of keys) {
    const v = source[k];
    const coerced: unknown = typeof v === 'boolean' ? (v ? 1 : 0) : (v ?? null);
    out[k] = coerced as BindValue;
  }
  return out;
}

/** 取一行；没有返回 null */
export function first<T>(rows: T[]): T | null {
  return rows.length > 0 ? (rows[0] as T) : null;
}

/** 表里的行数（验收用） */
export function countOf(db: Db, table: string): number {
  const row = db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as unknown as { n: number };
  return row.n;
}
