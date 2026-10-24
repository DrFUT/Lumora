/**
 * MyCinema · P10 · T2.1 —— **IPC 宿主（Application Service 侧）**
 *
 * 分层位置：
 *   UI → IPC Bridge → **本文件（Service 入口）** → `service/adapter.ts` → `repository/` → SQLite
 *
 * ★ 本文件是 **T2 开发期的一次性宿主**（one-shot）：由 Rust command **按调用拉起**、
 *      从 argv 读请求、把**唯一一行 JSON** 写回 stdout、然后退出。
 *      这样 T2 不需要常驻 sidecar、不需要端口、Rust 侧也不需要 HTTP 客户端依赖。
 *      生产形态（常驻 sidecar / Rust 内建）留待 **T6** 裁决（ADR-0024 §2）。
 *
 * ★ 信封与 `bridge/ipc-bridge.js` 的 HTTP 传输**完全一致**：
 *      入 `{cmd, args}` → 出 `{ok:true,data}` | `{ok:false,error:AppError}`
 *      —— 换成常驻 HTTP sidecar 时**前端零改动**。
 *
 * ⛔ T2.4 硬边界：
 *   - **只接 §4.1 读命令**（当前接线：`channel_list` / `channel_data` / `work_scope` /
 *     `work_hero` / `work_continue` / **`work_get`** / `collection_get` / `collection_items`）；
 *     **§4.2 写命令一律不接**
 *   - 不改 `docs/ipc-contract.md`（命令名 / Request / Response / 错误码全部沿用契约既有定义）
 *   - 不改 prototype 四冻结文件
 *
 * 运行：node --experimental-strip-types --experimental-sqlite service/ipc_host.ts '{"cmd":"work_scope","args":{"channelKey":"movie"}}'
 */

import { existsSync, readFileSync } from 'node:fs';
import { validateLibraryRoot, validateWebDavConfig } from './source_validation.ts';
import { pathToFileURL } from 'node:url';
import { openDb, type Db, type OpenOptions } from '../repository/db.ts';
import { seedSystemChannels } from '../repository/channel.ts';
import * as A from './adapter.ts';
import { personalLibrary } from './personal_library.ts';
import { browseCatalog } from './catalog_service.ts';
import { resolvePlayableLocationAsync, failureCode } from './playback_location.ts';
/* ★ Lumora 1.0 · G-A / E-1（契约 §4.2 `work_match`）：匹配编排 ＋ TMDB 凭据解析。
   ⛔ 凭据只经 `resolveTmdbConfig()` 注入，⛔ 不得在本文件硬编码任何 Key。 */
import { matchWork, searchWorkMetadata, applyTmdbSelection } from './metadata_service.ts';
import { resolveTmdbConfig, TMDB_SECRET_REF } from './tmdb_credentials.ts';
import { saveCredentialAtRef } from './source_secret_store.ts';
import { TmdbClient, TmdbError, type TmdbConfig } from './tmdb_client.ts';
import { refreshPresentation } from './presentation_service.ts';
import { readPresentation } from '../repository/presentation.ts';
import { getPrimaryFile, getPlaybackFile } from '../repository/media_file.ts';
import { recordPlaySession } from '../repository/playback.ts';
/* ★ 媒体入口第一批 · `S-3`（2026-10-01）：`library_scan` 的被调方。
   `getLibrary` / `getSource` 用于「按 libraryId 定位 library → source」；
   `scanLibrary` 是**唯一的扫描编排入口**（`MK-6`： ⛔ 不改其行为，本项目从未改过本文件之外对它的调用语义）。 */
/* ★ 1.0 · `WD-1`（HY4 2026-10-10 第 20 轮裁定 §二）：扫描**生命周期回写**。
   `setSourceStatus()` 此前是**全仓零调用点**的「死函数」（`repository/library.ts:55`，
   注释明写「连通性状态由 ScanService 回写」但从未兑现）
   ⇒ 源扫描后 `source.last_online_at` / `source.last_error` **恒不更新**。
   ★ 落点选择：`service/scan_service.ts` 受 **`MK-6` 守恒律**锁定（冻结，⛔ 不得改）；
     本文件（`ipc_host.ts`）是**命令入口**且⛔ 不在任何冻结名单 ⇒ **回写落在这里**，
     ⛔ 不触碰任何冻结文件。 */
import { getLibrary, getSource, setSourceStatus } from '../repository/library.ts';
import { scanLibrary } from './scan_service.ts';
import { providerFor } from './provider_factory.ts';
import { WebDavProvider } from '../scanner/provider.ts';
import { DavError, describeDavError } from '../scanner/webdav.ts';
import { buildProviderSourceConfig } from './source_credentials.ts';
import { toScanResult } from './scan_result.ts';
import { SourceUnreachableError } from '../scanner/types.ts';
/* ★ 媒体入口第一批 · `S-2`（2026-10-01）：source / library CRUD 的**编排层**。
   命令入口在本文件（`case` 分支），业务规则全在 `service/source_library.ts`：
   `C-3` 判重键／`C-4` DTO 投影／`C-6-a` 分层／`C-6-b` update 回实体。 */
import * as SL from './source_library.ts';
/* ★ 媒体入口第一批 · `S-4-A`（2026-10-01）：`media_bridge` 的 **converter 层**。
   命令入口在本文件（`case` 分支），桥接逻辑全在 `service/media_bridge.ts`：
   `media_file → work` 基础实体桥接（⛔ 不开 matcher／⛔ 不进 metadata·artwork／
   ⛔ 不接 TMDB·scraper·recommendation／⛔ 不设 featured／⛔ 不碰 `primary_locked`）。 */
import { bridgeMediaFiles } from './media_bridge.ts';
import { ScanJobStore, scanPolicy, saveScanPlan, scanIdentity, freshCursor, scrapeImported,
  metadataBatchStatus, startMetadataBatch, pauseMetadataBatch, runMetadataBatch } from './scan_jobs.ts';
import type { ScanJob } from './scan_jobs.ts';

/* ------------------------------------------------------------------ 类型 */

/**
 * 契约 §1.3 的错误码。
 * - 前 7 个 = **既有**码，**不得增删**（增删 = 解冻契约）。
 * - 后 2 个 = ★ **T3.3 播放一期授权新增**（`ADD-4` / `Q-B12` / `C-9`）：
 *   ⛔ **恰好两个**、⛔ **禁止扩展播放器错误体系**（不得加第三个 `PLAYBACK_*`）。
 *   ⚠ 命名风格冲突已如实登记为授权 `§2.6` `E-3`（既有小写下划线 vs 新码大写前缀）。
 */
export type ErrorCode =
  | 'not_found'
  | 'invalid_id'
  | 'validation_failed'
  | 'source_unreachable'
  | 'conflict'
  | 'busy'
  | 'internal'
  | 'PLAYBACK_PLAYER_NOT_FOUND'
  | 'PLAYBACK_START_FAILED';

export interface IpcRequest {
  cmd: string;
  args?: Record<string, unknown>;
}

export type IpcResponse =
  | { ok: true; data: unknown }
  | { ok: false; error: { code: ErrorCode; message: string; detail?: unknown } };

export interface HostOptions {
  /** 已解析好的库路径。**本文件不自己算路径**（ADR-0024 §3：禁止硬编码，由数据目录策略给出） */
  dbPath?: string;
  /** 直接注入已打开的库（单测用，避免落盘） */
  db?: Db | null;
  /** Internal test injection only; never read from IPC args. Production resolves encrypted credentials. */
  metadataConfig?: TmdbConfig | null;
}

const CMD_RE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

/**
 * 解析合集 id（契约 §2.9：`collection:{dbId}`）。
 * - 允许裸数字（`'7'`）—— adapter 本来就容忍，**归一化**成带前缀形式；
 * - 前缀错误（`movie:1`）/ 非数字（`collection:abc`）→ **`invalid_id`**（契约 §1.3 有这个码）；
 * - 根本不是字符串 → `validation_failed`。
 */
function collectionIdOf(
  v: unknown,
  cmd: string,
): { ok: true; id: string } | { ok: false; res: IpcResponse } {
  if (typeof v !== 'string' || v.trim() === '') {
    return { ok: false, res: fail('validation_failed', `${cmd}: id must be a non-empty string`, { id: v }) };
  }
  const m = /^(?:collection:)?(\d+)$/.exec(v.trim());
  if (!m) {
    return { ok: false, res: fail('invalid_id', `${cmd}: id must look like 'collection:7'`, { id: v }) };
  }
  return { ok: true, id: `collection:${Number(m[1])}` };
}

/* ★ Lumora 1.0 · `GAP-3`（HY4 2026-10-10 第 22 轮裁定 P1）：`work_get` 的入参校验。
   与 `sidecar/dev_server.ts:112 needWorkId()` 同语义：
     · 非字符串 / 纯空白                    → `validation_failed`
     · 形不成 `'<kind>:<id>'` 或 kind 非 7 类 → `invalid_id`
   ★ kind 白名单**不复制** `dev_server` 的本地常量 —— 直接用 `adapter.KIND_LABEL` 的 7 个键
     （契约 `constants_get` 的同一唯一来源），避免两处清单漂移。 */
function workIdOf(
  v: unknown,
  cmd: string,
): { ok: true; id: string } | { ok: false; res: IpcResponse } {
  if (typeof v !== 'string' || v.trim() === '') {
    return { ok: false, res: fail('validation_failed', `${cmd}: id must be a non-empty string`, { id: v }) };
  }
  const id = v.trim();
  const parsed = A.parseWorkId(id);
  if (!parsed || Object.keys(A.KIND_LABEL).indexOf(parsed.kind) < 0) {
    return { ok: false, res: fail('invalid_id', `${cmd}: id must look like 'movie:12'`, { id }) };
  }
  return { ok: true, id };
}

function fail(code: ErrorCode, message: string, detail?: unknown): IpcResponse {
  const e: { code: ErrorCode; message: string; detail?: unknown } = { code, message };
  if (detail !== undefined) e.detail = detail;
  return { ok: false, error: e };
}

/* ------------------------------------------------------------------ 开库 */

/** ★ P10 · T3-1 `Q-T3-1-2` = ①：`busy_timeout = 1000 ms` —— 解决 `SQLITE_BUSY` **等待**。 */
const BUSY_TIMEOUT_MS = 1000;

/** ★★ P10 · T3-1 `Q-T3-1-2` 附条件：**总尝试次数 = 3**（首次 + ≤2 次重试），**无 backoff**。 */
const OPEN_MAX_ATTEMPTS = 3;

/**
 * 打开宿主库。
 * ★ 文件不存在时 = 首次运行：建库 → 应用迁移（`0001–0007`）→ **播种 system 频道**。
 *   播种是** schema 引导**，不是用户写路径（ADR-0024 §5 禁的是"UI 与数据库双写"）。
 *
 * ★★ P10 · T3-1 —— **整段启动单元重试**（`V-8`；边界由 `N-6` 落定为**本函数整段**）：
 *   **每次尝试都重新建立连接**，重试范围 = **`connect → pragma → migration → `**`seedSystemChannels`**，
 *   **总尝试 3 次、无 backoff**（`docs/N6_RETRY_BOUNDARY_REPORT.md` v1.0）。三条硬理由：
 *   - ★ **`SQLITE_READONLY` 是"连接 / 文件句柄级"状态** → 重试**同一条连接**或**单条语句**
 *     **不会自愈**，只有 `new DatabaseSync` 重新协商句柄才可能拿到可写句柄（`N-6 §3.2`）；
 *   - ★★ **`seedSystemChannels` 的 `BEGIN IMMEDIATE` 在 `openDb` 之外** —— 只包 `openDb` 则
 *     冷启动 N=12 仅 **77.08%**（剩余失败 100% 落在 `seed`）（`N-6 §3.4`）；
 *   - ★ **冷启动时重试是"正常路径"而非异常兜底**（N=12 下 **93.06%** 的进程至少要重试一次）
 *     → 本函数必须**无副作用、幂等**（`N-6 §6.1`）。
 *   ✅ **对已迁移库零额外开销**：`real12` 全模型 100%，**平均尝试 1 次**、P95 差 < 1 ms。
 *
 * ★★ 与 `busy_timeout` 的**分工不得合并描述**：
 *   **`busy_timeout` 解决 BUSY 等待；本重试解决初始化竞争**（`Q-T3-1-2` 附条件）——
 *   ❌ 单独任一项都不达标（仅 timeout → 冷启动 N=3 仍 33.3%；仅重试 → N=12 仍 8.3%）。
 *
 * ★★ **`:memory:` 路径行为完全不变**（`T3-1 V-6` / `D-2 = ①`）：**不重试、不加 `busy_timeout`** ——
 *   内存库无多进程竞争，且它是**单测主力路径**，必须与改动前逐字节等价。
 *
 * ★★★ **长期归宿**：**常驻 sidecar / 连接复用落地即替换本策略**（`Q-T3-1-4` 附条件 / `Q-27-2`）——
 *   届时 `busy_timeout` 与本重试**一并移除**，本函数退回"一次性打开"。
 *   ⚠ **不得让它退化成"没有寿命的临时设施"**（`T3_PRE_IMPLEMENTATION_DECISION_TABLE §A.1`）。
 */
export function openHostDb(path: string): Db {
  const memory = path === ':memory:';
  /** ★ `:memory:` 只尝试 1 次（等价于改动前的"一次性打开"） */
  const maxAttempts = memory ? 1 : OPEN_MAX_ATTEMPTS;
  /**
   * ★ "是否首次运行"**只在循环外判定一次** —— 循环内新建的连接不得改变它。
   *   否则第 1 次尝试已建库、第 2 次会被误判成"非首次" → **漏播种**。
   *   （`N-6` 工装的 `wasFresh` 同构。）
   */
  const seedNeeded = memory || !existsSync(path);

  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let db: Db | null = null;
    try {
      db = memory
        ? openDb({ path } as OpenOptions)
        : openDb({ path, timeout: BUSY_TIMEOUT_MS });
      if (seedNeeded) seedSystemChannels(db);
      return db;
    } catch (e) {
      lastErr = e;
      /** ★ 关掉失败的连接再重试 —— 释放文件句柄，下次从 `new DatabaseSync` 重来 */
      try { db?.close(); } catch { /* 关闭失败无碍 */ }
    }
  }
  throw lastErr ?? new Error('openHostDb: 打开宿主库失败');
}

/* ------------------------------------------------------------------ 分发 */

/**
 * 唯一的命令分发入口。**纯逻辑、可单测**（CLI 只是它的薄壳）。
 * @returns 信封；**不抛异常**（所有异常都被收敛成 `internal`）
 */
export function handle(raw: unknown, opts: HostOptions = {}): IpcResponse {
  const req = raw as IpcRequest | null;
  if (!req || typeof req.cmd !== 'string' || !CMD_RE.test(req.cmd)) {
    return fail('validation_failed', 'invalid request: cmd must be snake_case', { cmd: (req as { cmd?: unknown } | null)?.cmd });
  }

  const args = (req.args || {}) as Record<string, unknown>;
  let db: Db | null = opts.db ?? null;
  try {
    switch (req.cmd) {
      case 'personal_library': {
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        return personalLibrary(db, args.request);
      }
      /* ── 契约 §4.1：`channel_list` ─────────────────────────────────────
         Request  `{ visibleOnly: boolean }`
         Response `{ channels: UiChannel[] }`                              */
      case 'channel_list': {
        const v = args.visibleOnly;
        // ★ `null` 与"字段缺失"同义（Rust 侧缺参时会以 null 透传）→ 走导航默认语义 `true`
        const visibleOnly = v === undefined || v === null ? true : v;
        if (typeof visibleOnly !== 'boolean') {
          return fail('validation_failed', 'channel_list: visibleOnly must be boolean', { visibleOnly: v });
        }
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        // ★ Service 层：仍走 `service/adapter.ts`，**不直接碰 repository**
        const channels = visibleOnly ? A.visibleChannels(db) : A.managementChannels(db);
        return { ok: true, data: { channels } };
      }

      /* ── 契约 §4.1：`channel_data` ──────────────────────────────────────
         Request  `{ key: string }`
         Response `{ data: ChannelData | null }`（不存在 → **null**，不报错）
         ★ P10 · T3-A1：补 `R-1` 的后半步 —— 自建频道此前"能进入但无内容"
           （`renderChannel` 读 `MOCK.channelData(key)`，而该出口在 `UIDATA` 存在时
            只读 `UI_DATA.channelData[key]`、不回落 mock → DB 频道无键 → 空白页）。   */
      case 'channel_data': {
        const key = args.key;
        // ★ 与 `work_scope` 同风格：key 是必填入参，不猜默认、不静默兜底
        if (typeof key !== 'string' || key.trim() === '') {
          return fail('validation_failed', 'channel_data: key must be a non-empty string', { key });
        }
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        // ★ Service 层：`adapter.channelData()`（L3 树 + L4 rule 解算已在其内部）
        //   频道不存在 / 无内容 → **null**，不编造
        const data = A.channelData(db, key);
        return { ok: true, data: { data } };
      }

      /* ── 契约 §4.1：`work_scope` ────────────────────────────────────────
         Request  `{ channelKey: string }`
         Response `{ works: UiWork[] }`（用 `channel.scope`，L3 消费）           */
      case 'work_scope': {
        const key = args.channelKey;
        // ★ 频道 key 是必填入参：不猜默认、不静默兜底（空串会退化成"全库 500 条"，是陷阱）
        if (typeof key !== 'string' || key.trim() === '') {
          return fail('validation_failed', 'work_scope: channelKey must be a non-empty string', { channelKey: key });
        }
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        // ★ Service 层：仍走 `service/adapter.ts`（`scopeWorks` 读 `channel.scope`）
        const works = A.scopeWorks(db, key);
        return { ok: true, data: { works } };
      }

      /* ── 契约 §4.1：`work_hero` ─────────────────────────────────────────
         Request  `{ limit?: number }`
         Response `{ works: UiWork[] }`（`work.featured = 1`，按 `featured_order`）   */
      case 'work_hero': {
        const rawHero = args.limit;
        const heroLimit = rawHero === undefined || rawHero === null ? undefined : rawHero;
        if (heroLimit !== undefined && !(typeof heroLimit === 'number' && Number.isInteger(heroLimit) && heroLimit >= 0)) {
          return fail('validation_failed', 'work_hero: limit must be a non-negative integer', { limit: rawHero });
        }
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        // ★ Service 层：`adapter.heroWorks()`（`listFeaturedWorks`：featured=1 且未软删）
        //   `limit` 缺省 → 走 adapter 默认（20）；`limit: 0` → `works: []`（不编造）
        const heroWorks = A.heroWorks(db, heroLimit);
        return { ok: true, data: { works: heroWorks } };
      }

      /* ── 契约 §4.1：`work_continue` ────────────────────────────────────
         Request  `{ limit?: number }`
         Response `{ works: UiWork[] }`（A2：`playback_state` 有**未完成**记录）     */
      case 'work_continue': {
        const raw = args.limit;
        const limit = raw === undefined || raw === null ? undefined : raw;
        if (limit !== undefined && !(typeof limit === 'number' && Number.isInteger(limit) && limit >= 0)) {
          return fail('validation_failed', 'work_continue: limit must be a non-negative integer', { limit: raw });
        }
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        // ★ Service 层：`adapter.continueWorks()`（A2：只认 `playback_state`）
        const works = A.continueWorks(db, typeof limit === 'number' ? limit : undefined);
        return { ok: true, data: { works } };
      }

      /* ── 契约 §4.1：`work_get` ─────────────────────────────────────────
         Request  `{ id: string }`
         Response `{ work: UiWork | null }`（按前缀反解；不存在 → **null** ⛔ 不报 not_found）

         ★ Lumora 1.0 · `GAP-3`（HY4 第 22 轮裁定 P1）：作品详情**最小闭环**的数据出口。
         ⛔ **契约零改动** —— 命令名 / Request / Response / 错误码全部沿用 §4.1 既有定义；
           本处只是补上「生产宿主缺 case」的接线缺口（`work_get` 此前只在 `sidecar/dev_server.ts`
           实现，真机 Tauri 链路调不到）。                                             */
      case 'work_get': {
        const parsedId = workIdOf(args.id, 'work_get');
        if (!parsedId.ok) return parsedId.res;
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        // ★ Service 层：`adapter.getWork()`（前缀反解 + kind 必须与实际一致）
        //   `undefined` ⇒ 契约要 `null`（「不存在」是**空态**，⛔ 不是错误）
        const work = A.getWork(db, parsedId.id);
        return { ok: true, data: { work: work ?? null } };
      }

      /* ── 契约 §4.1：`mediafile_get` ★ Lumora 1.0 · `GAP-3b`（HY4 2026-10-11 第 25 轮裁定 §A/§B）──
         Request  `{ workIds: string[] }`
         Response `{ info: Record<string, MediaInfo | null> }`（★ **批量**；`size` = 字节）

         ★ 沿用 `work_get` 的同型判据：命令本身**早就存在**（契约 §4.1），
           之前只有 `sidecar/dev_server.ts` 的实现（真机 Tauri 链路调不到）。
         ★ 契约 **v1.6.3 → v1.6.4** 的唯一 Service 侧变化 = `MediaInfo` **5 → 7 键**
           （＋`videoCodec` ／ ＋`subtitles`），两者**都**映射**既有** `media_file` 列
           ⇒ ⛔ **零 schema 变更**、⛔ **零新增查询**（`adapter.mediaInfoOf()` 不额外查库）。

         ★★ 错误语义（⛔ 零新增错误码，全部复用既有）：
             `workIds` 非数组 / 含非 string 元素  ⇒ `validation_failed`
             元素不是 `<kind>:<id>` 形态          ⇒ `invalid_id`
             查无 / 无 primary media_file         ⇒ 该键 **null**（⛔ 不编造、⛔ 非错误）

         ★ 返回形状纪律：**入参里每个 id 都必有键** —— 先全置 `null`，查到的再覆盖
           ⇒ 前端不必做 `id in info` 判断，也⛔ 不允许前端把「缺键」当成「查无」。

         ⚠ 位置：紧跟 `work_get`（同为详情链路，语义相邻）。
            ⛔ 排在写分支之前 —— `media_entry_s4a_check` 的「读分支顺序」断言
            只比对既有的 9 条常量集合（新名不在集合里故不受影响），
            ⛔ 但仍不得插到 `media_bridge` 之后（那条是写分支末位，`S4A-2c` 断言）。 */
      case 'mediafile_get': {
        const rawIds = args.workIds;
        if (!Array.isArray(rawIds) || rawIds.some((x) => typeof x !== 'string')) {
          return fail('validation_failed', 'mediafile_get: workIds must be an array of strings', { workIds: rawIds });
        }
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        // ★ 逐一前缀校验（⛔ 不猜、⛔ 不停在第一个非法值以外的位置）
        for (const raw of rawIds) {
          if (typeof raw !== 'string' || A.parseWorkId(raw) === null) {
            return fail('invalid_id', "mediafile_get: each workId must look like 'movie:12'", { workId: raw });
          }
        }
        const works = A.getWorks(db, rawIds);
        const ctx = A.withFiles(db, works.map((w) => A.parseWorkId(w.id)!.id));
        const info: Record<string, A.MediaInfo | null> = {};
        // ① 先全置 null —— 保证「入参里每个 id 都必有键」
        for (const id of rawIds) info[id] = null;
        // ② 查到的覆盖（⛔ 不编造：查不到就保持 null）
        for (const w of works) info[w.id] = A.mediaInfoOf(w, ctx);
        return { ok: true, data: { info } };
      }

      /* ── 契约 §4.1：`collection_get` ───────────────────────────────────
         Request  `{ id: string }`
         Response `{ collection: UiCollection | null }`（不存在 → **null**，不报错）      */
      case 'collection_get': {
        const parsedId = collectionIdOf(args.id, 'collection_get');
        if (!parsedId.ok) return parsedId.res;
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        // ★ Service 层：`adapter.collection()`（合集本体）
        return { ok: true, data: { collection: A.collection(db, parsedId.id) } };
      }

      /* ── 契约 §4.1：`collection_items` ─────────────────────────────────
         Request  `{ id: string, limit?: number }`
         Response `{ collection: UiCollection | null }`（items 已解析）               */
      case 'collection_items': {
        const parsedId = collectionIdOf(args.id, 'collection_items');
        if (!parsedId.ok) return parsedId.res;
        const limit = args.limit;
        if (limit !== undefined && limit !== null && !(typeof limit === 'number' && Number.isInteger(limit) && limit >= 0)) {
          return fail('validation_failed', 'collection_items: limit must be a non-negative integer', { limit });
        }
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        // ★ Service 层：`adapter.collectionItems()`（items 已解析；`limit:0` → 只要元数据）
        const collection = A.collectionItems(
          db,
          parsedId.id,
          undefined,
          typeof limit === 'number' ? { limit } : {},
        );
        return { ok: true, data: { collection } };
      }

      /* ── ★ 媒体入口第一批 · `S-2`（2026-10-01）：`source_list` ────────────
         契约 §4.2 新增（`ADD-1`）
         Request  `{ enabledOnly?: boolean }`
         Response `{ sources: UiSource[] }`（`C-4` DTO 投影，见 `service/source_library.ts`）

         ★★ 位置说明：`source_list` / `library_list` 是**读命令**，刻意排在 `playback_update`
             **之前** —— `t2_2`~`t2_5` 的「宿主接线集合」断言用**严格顺序**比对
             （读命令在前、已接线写命令在后）。⛔ 不得为了省事去放宽那些断言。 */
      case 'source_list': {
        const v = args.enabledOnly;
        const enabledOnly = v === undefined || v === null ? false : v;
        if (typeof enabledOnly !== 'boolean') {
          return fail('validation_failed', 'source_list: enabledOnly must be boolean', { enabledOnly: v });
        }
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        return { ok: true, data: { sources: SL.listSourcesUi(db, enabledOnly) } };
      }

      /* ── ★ 媒体入口第一批 · `S-2`（2026-10-01）：`library_list` ─────────────
         契约 §4.2 新增（`ADD-5`）
         Request  `{ sourceId?, enabledOnly? }`
         Response `{ libraries: UiLibrary[] }`  */
      case 'library_list': {
        const rawSourceId = args.sourceId;
        let sourceId: number | undefined;
        if (rawSourceId !== undefined && rawSourceId !== null) {
          if (typeof rawSourceId !== 'number' || !Number.isInteger(rawSourceId) || rawSourceId <= 0) {
            return fail('validation_failed', 'library_list: sourceId must be a positive integer', { sourceId: rawSourceId });
          }
          sourceId = rawSourceId;
        }
        const v = args.enabledOnly;
        const enabledOnly = v === undefined || v === null ? false : v;
        if (typeof enabledOnly !== 'boolean') {
          return fail('validation_failed', 'library_list: enabledOnly must be boolean', { enabledOnly: v });
        }
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        return { ok: true, data: { libraries: SL.listLibrariesUi(db, { sourceId, enabledOnly }) } };
      }

      /* ── 契约 §4.1：`work_recent` ★ Lumora 1.0 · `GAP-2b`（HY4 第 23 轮授权）──
         Request  `{ kind: 'added' | 'played', limit?: number }`
         Response `{ works: UiWork[] }`

         ★ 首页「最近添加 / 最近观看」两条基础 rail 的数据出口（⛔ **不依赖** `work.featured`，
           对齐第 22 轮裁定 P2「不要直接依赖 featured」）。
         ★ 排序键（`work.created_at` ／ `playback_state.last_played_at`）**只**用于服务端
           `ORDER BY`，⛔ **不出 DTO** ⇒ `UiWork` 仍 **14 键**。
         ★ `kind` **必填闭集** ⇒ 缺省 / `null` / 其它值一律 `validation_failed`（⛔ 不猜默认）。
         ★ 落点：`repository/playback.ts` `listRecentlyPlayedWorks()` →
                 `service/aggregation.ts` `loadRecentWorks()` → `service/adapter.ts` `recentWorks()`。
         ⚠ 位置：必须排在 **`library_list` 之后、`playback_update` 之前** —— `media_entry_s4a_check`
           断言「读分支 9 条顺序逐字不变」＋「`media_bridge` 在写分支**末位**」，插错位置会打红。 */
      case 'work_recent': {
        const kind = args.kind;
        if (kind !== 'added' && kind !== 'played') {
          return fail('validation_failed', "work_recent: kind must be 'added' or 'played'", { kind });
        }
        const raw = args.limit;
        const limit = raw === undefined || raw === null ? undefined : raw;
        if (limit !== undefined && !(typeof limit === 'number' && Number.isInteger(limit) && limit >= 0)) {
          return fail('validation_failed', 'work_recent: limit must be a non-negative integer', { limit: raw });
        }
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        const works = A.recentWorks(db, kind, typeof limit === 'number' ? limit : undefined);
        return { ok: true, data: { works } };
      }

      /* ── 契约 §4.2：`playback_update` ★ T3.3 播放一期（阶段 3 · STEP-1）────
         Request  `{ workId: string, posSec: number, durSec: number|null, episodeId?: number }`
         Response `{ ok: true }`

         ★★ 这是**唯一接线的一条 §4.2 写命令**（T3.3 播放一期授权范围内），
            打破了「宿主接线集合 = 恰好 7 条 §4.1 读命令」的旧不变量 ——
            ★ 旧口径（T2.4 起）：§4.2 写命令**一律拒绝**；
            ★ 新口径（T3.3 阶段 3）：**恰好一条**已接线（`playback_update`），其余仍拒绝。
            ⚠ 若未来再接线任何 §4.2 命令，**必须**同步 `tools/t2_6_nav_check.mjs` 的
              `WIRED_WRITE` 常量与 `src-tauri` 四处注册，否则断言会失败（这是**有意**的门禁）。

         ★★ `media_file_id` 的来源（用户裁决 `D-2`，2026-08-xx）：
            `play_launch` **不回传** `media_file_id`（↔ 不扩 ADD-2 上限）⇒ 本层
            **重新调用 `getPlaybackFile(work.id, episodeId)`** 内部解析一次。
            ★ ADR-0034：与播放解析共用作品归属校验和选集参数；指定集不可用时不回退。
              无 episodeId 时沿用主文件选择（并发版本切换窗口仍见 `TECH-DEBT-T33-03`）。

         ★★ 语义（对齐 `repository/playback.ts` 的 A2 约定）：
            - `playback_state`：**未完成**才有进度 ⇒ `completed = false`；`posSec` 决定
              「继续观看」是否可见（`listContinueWatching` 过滤 `position_sec > 0`）；
            - `play_history`：append-only 事件流，与 `playback_state` **同事务**写入
              （`recordPlaySession()` 保证「要么都写、要么都不写」）。
            ★ `D-1` 裁决：**一期启动记录用 `posSec = 1` 占位**（见 `TECH-DEBT-T33-02`）——
              调用方（`app.js` 编排）传入；本层**不替调用方补默认值**（保持契约入参语义）。
            ★ `durSec: null` = 未知时长（一期**不做**精确进度探测）。 */
      case 'playback_update': {
        /* ① `workId`：契约 `§2.9` 的 `<kind>:<id>` 前缀形态（与 `work_scope` 等**不同** ——
              那些收裸 key，本命令收**作品 ID**）。 */
        const rawWorkId = args.workId;
        if (typeof rawWorkId !== 'string' || rawWorkId.trim() === '') {
          return fail('validation_failed', 'playback_update: workId must be a non-empty string', { workId: rawWorkId });
        }
        const parsedWorkId = A.parseWorkId(rawWorkId.trim());
        if (!parsedWorkId) {
          return fail('invalid_id', "playback_update: workId must look like 'movie:12'", { workId: rawWorkId });
        }

        /* ② `posSec`：契约要求 `number`。⛔ 不猜默认、⛔ 不静默转字符串。 */
        const rawPos = args.posSec;
        if (typeof rawPos !== 'number' || !Number.isFinite(rawPos) || rawPos < 0) {
          return fail('validation_failed', 'playback_update: posSec must be a non-negative finite number', { posSec: rawPos });
        }

        /* ③ `durSec`：`number | null`（`null`/缺省 = 未知时长；一期恒传 `null`）。 */
        const rawDur = args.durSec;
        let durSec: number | null = null;
        if (rawDur !== undefined && rawDur !== null) {
          if (typeof rawDur !== 'number' || !Number.isFinite(rawDur) || rawDur < 0) {
            return fail('validation_failed', 'playback_update: durSec must be a non-negative finite number or null', { durSec: rawDur });
          }
          durSec = rawDur;
        }

        /* ④ `episodeId`：可选；一期**不传**（电影无集）。给了就必须是个正整数串/数字。 */
        const rawEp = args.episodeId;
        let episodeId: number | null = null;
        if (rawEp !== undefined && rawEp !== null) {
          if (typeof rawEp !== 'number' || !Number.isInteger(rawEp) || rawEp <= 0) {
            return fail('validation_failed', 'playback_update: episodeId must be a positive integer', { episodeId: rawEp });
          }
          episodeId = rawEp;
        }

        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');

        /* ⑤ `D-2` 裁决：内部再解析一次主文件（⛔ 不依赖 `play_launch` 回传）。 */
        const selectedWork = A.getWork(db,rawWorkId.trim());
        if (!selectedWork) return fail('not_found','作品不存在');
        const file = getPlaybackFile(db, parsedWorkId.id, episodeId);
        if (!file) {
          /* ★「产不出目标文件」复用既有 `not_found`（授权 `E-4`）—— ⛔ 不新增第三个播放码。 */
          return fail('not_found', `playback_update: work ${rawWorkId} 没有任何 media_file`, {
            workId: rawWorkId,
          });
        }

        /* ⑥ 同事务写入：「进度 upsert + 历史 append + play_count++」（`recordPlaySession`）。 */
        const ts = Math.floor(Date.now() / 1000);
        recordPlaySession(
          db,
          {
            media_file_id: file.id,
            work_id: parsedWorkId.id,
            episode_id: episodeId,
            position_sec: rawPos,
            duration_sec: durSec,
            completed: false,
          },
          {
            media_file_id: file.id,
            work_id: parsedWorkId.id,
            episode_id: episodeId,
            started_at: ts,
            position_from: rawPos,
            duration_sec: durSec,
            completed: false,
          },
        );
        return { ok: true, data: { ok: true } };
      }

      /* ── ★ 媒体入口第一批 · `S-2`：`source_create` ────────────────────────
         契约 §4.2 新增（`ADD-2`）
         Request  `{ kind: 'local', name, config? }`
         Response `{ source: UiSource }`
         ★ `C-6-a`：**不接收 `rootPath`**（Source/Library 严格分层）⇒ 传路径型入参 = `validation_failed`
         ★ `C-3`：判重键 **`(kind, name)`** ⇒ 命中返回既有 **`conflict`**（`U-4`=`4-C` 零新增错误码）  */
      case 'source_create': {
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        const r = SL.createSource(db, args);
        if (!r.ok) return fail(r.code, r.message, { cmd: 'source_create' });
        return { ok: true, data: { source: r.value } };
      }

      /* ── ★ 媒体入口第一批 · `S-2`：`source_update` ────────────────────────
         契约 §4.2 新增（`ADD-3`）
         Request  `{ id, patch: { name?, config?, enabled? } }`
         Response ★ `{ source: UiSource }`（`C-6-b`：**返回更新后的实体**，⛔ 不是 `{ ok: true }`）  */
      case 'source_update': {
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        const r = SL.updateSourceUi(db, args);
        if (!r.ok) return fail(r.code, r.message, { cmd: 'source_update' });
        return { ok: true, data: { source: r.value } };
      }

      /* ── ★ 媒体入口第一批 · `S-2`：`library_list` ─────────────────────────
         契约 §4.2 新增（`ADD-5`）
         Request  `{ sourceId?, enabledOnly? }`
         Response `{ libraries: UiLibrary[] }`  */
      /* ── ★ 媒体入口第一批 · `S-2`：`library_create` ───────────────────────
         契约 §4.2 新增（`ADD-6`）
         Request  `{ sourceId, name, rootPath, contentKind?, enabled?, sortOrder? }`
         Response `{ library: UiLibrary }`
         ★ `C-3`：判重键 **`(source_id, root_path)`** ⇒ 命中 `conflict`；源不存在 ⇒ `not_found`  */
      case 'library_create': {
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        const r = SL.createLibrary(db, args);
        if (!r.ok) return fail(r.code, r.message, { cmd: 'library_create' });
        return { ok: true, data: { library: r.value } };
      }

      /* ── ★ 媒体入口第一批 · `S-2`：`library_update` ───────────────────────
         契约 §4.2 新增（`ADD-7`）
         Request  `{ id, patch: { name?, rootPath?, contentKind?, enabled?, sortOrder? } }`
         Response ★ `{ library: UiLibrary }`（`C-6-b`：**返回更新后的实体**）  */
      case 'library_update': {
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        const r = SL.updateLibraryUi(db, args);
        if (!r.ok) return fail(r.code, r.message, { cmd: 'library_update' });
        return { ok: true, data: { library: r.value } };
      }

      /* ── ★ 媒体入口第一批 · `S-4-A`：`media_bridge` ────────────────────────
         契约 §4.2 新增（**v1.5**，`D-S4A-1`＝①）
         Request  `{ libraryId?: number | null, limit?: number, dryRun?: boolean }`
         Response `{ result: BridgeResult }`（**7 键**）
         ★ 同步 one-shot（`C2-A` 同律）：一次调用出终态；⛔ 无 jobId／timeout／cancel
         ★ 幂等：再跑 `created = 0`；`skipped` 解释「为什么什么都不做」
         ★ 范围：`media_file → work` **基础桥接**；
           ⛔ matcher／metadata／artwork／TMDB／scraper／recommendation；
           ⛔ 不设 `featured`；⛔ 不碰 `primary_locked`
         ★ ⛔ 零新增错误码：校验 ⇒ `validation_failed`；库不存在 ⇒ `not_found`  */
      case 'media_bridge': {
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        const r = bridgeMediaFiles(db, {
          ...(args.libraryId !== undefined ? { libraryId: args.libraryId as number | null } : {}),
          ...(args.limit !== undefined ? { limit: args.limit as number } : {}),
          ...(args.dryRun !== undefined ? { dryRun: args.dryRun === true } : {}),
        });
        if (!r.ok) return fail(r.code, `media_bridge: ${r.message}`, { cmd: 'media_bridge' });
        return { ok: true, data: { result: r.result } };
      }

      /* ⛔ 除已接线的 §4.2 写命令外，其余**一律拒绝** —— 不静默兜底、不猜语义。
         ★ T3.3 播放一期：播放的**内部编排出口** `play_resolve` **刻意不进本 switch**
           （见下方 `resolveForPlayback`）—— 它不是契约命令。
         ⚠ 旧注释里的不变量「宿主接线集合 = 恰好 7 条 §4.1 读命令」**历经两次收窄**：
           ① T3.3 阶段 3 ⇒ ＋`playback_update`；
           ③ ★ 媒体入口第一批 `S-3`（2026-10-01）⇒ ＋`library_scan`（**唯一走异步独立出口**的契约命令）。
              ⚠⚠ `library_scan` 的 **`case` 不在本 switch 内**，而在 **`scanLibraryHost()`**
              （⛔ `handle()` 必须保持同步签名；理由见该函数文档注释）。
              ⇒ 本 `case` 计数口径：宿主 `case` 总数仍按「读 9 ＋ 写 6」计（含 `scanLibraryHost` 的那一条），
                 但 **`handle()` 自身分发的是「读 9 ＋ 写 5」** —— `library_scan` 由 `runCli` 分流。
           ④ ★ 媒体入口第一批 `S-4-A`（2026-10-01）⇒ ＋`media_bridge`（同步写命令，**在本 switch 内**）。
              ⇒ **当前口径**：宿主 `case` 总数 = 「读 9 ＋ 写 **7**」（含 `scanLibraryHost` 的那一条），
                 **`handle()` 自身分发 = 「读 9 ＋ 写 6」**（`library_scan` 仍由 `runCli` 分流）。
              ★ `media_bridge` 的 `case` 排在本写分支**末位**（`default` 之前）⇒ 读分支 9 条顺序**零变化**。
         ⚠ 新增/移除任何 `case` **必须**同步 `tools/t2_1_channel_list_check.mjs` 的
         ⚠ 新增/移除任何 `case` **必须**同步 `tools/t2_1_channel_list_check.mjs` 的
           `WIRED_READ` / `WIRED_WRITE` 常量（`C-5` 裁决：仅允许登记同步，⛔ 不得放宽断言逻辑）。 */
      default:
        return fail('validation_failed', `command not wired in T2.5: ${req.cmd}`, { cmd: req.cmd });
    }
  } catch (e) {
    /* ★ Backlog B-2：db / 宿主异常暂落 `internal`（无 `db_error` 专用码） */
    return fail('internal', (e as Error)?.message || 'ipc host failed', { cmd: req.cmd });
  } finally {
    try {
      db?.close();
    } catch { /* 关闭失败无碍 */ }
  }
}

/* ------------------------------------------------------------------ CLI 壳 */

/**
 * ★ T3.3 播放一期：**播放编排出口**（`play_resolve`）—— ⛔ **不是契约命令**。
 *
 * 授权 `§2.3` 明确「⛔ 不新增 `play_resolve`」；它只是 Rust `play_launch` 的
 * **内部两步之一**（先取 `PlayableLocation`，再由 Rust 起进程）⇒
 *   ⛔ 不写进契约、⛔ 不进 `bridge/` 的命令字面量、⛔ **不进 `handle()` 的 switch**
 *   （否则会打破「宿主接线集合 = 恰好 7 条 §4.1 读命令」这一既有不变量）。
 *
 * ★「产不出 `PlayableLocation`」⇒ 复用既有 **`not_found`**（授权 `E-4`），⛔ 不新增码。
 *
 * Request  `{ workId: string }`
 * Response `{ location: PlayableLocation, workId: number }`
 */
/**
 * ★★ 1.0 · G-B-P2（HY4 2026-10-10 第 18 轮裁定 §A）：本出口改为 **async**。
 *
 * ★ 为什么可以改：`play_resolve` **不在** `handle()` 里（`handle()` 必须保持同步，
 *   见该文件头纪律），它是**独立出口**，且 `runCli` 已有 `library_scan` 的异步先例
 *   ⇒ 与 `scanLibraryHost` **同型**改造，⛔ 不触碰 `handle()` 的同步签名。
 *
 * ★ 为什么必须改：`resolvePlayableLocationAsync()` 需要 `await provider.resolveUrl()`，
 *   否则远程源只能降级成「`type` 是远程、`uri` 却是本地路径」的矛盾结果（裁定 §A-2）。
 */
export async function resolveForPlayback(raw: unknown, opts: HostOptions = {}): Promise<IpcResponse> {
  const req = raw as IpcRequest | null;
  if (!req || req.cmd !== 'play_resolve') {
    return fail('validation_failed', 'play_resolve: 非法请求', { cmd: req?.cmd });
  }
  const args = (req.args || {}) as Record<string, unknown>;
  const workId = args.workId;
  if (typeof workId !== 'string' || workId.trim() === '') {
    return fail('validation_failed', 'play_resolve: workId must be a non-empty string', { workId });
  }
  let db: Db | null = opts.db ?? null;
  try {
    if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
    /* ★ G-B-P2：改用异步出口 —— 远程源由此拿到**与 `type` 同源**的真实 URI。 */
    if (args.episodeId != null && (!Number.isSafeInteger(args.episodeId) || Number(args.episodeId) <= 0)) return fail('validation_failed','episodeId 必须为正整数');
    const r = await resolvePlayableLocationAsync(db, workId.trim(), args.episodeId as number | undefined);
    if (!r.ok) {
      if (r.failure.reason === 'credentials_unavailable') {
        return fail('source_unreachable', '无法读取已保存的 WebDAV 凭据，请在数据源设置中重新保存用户名和密码并验证连接');
      }
      return fail(failureCode(r.failure), `play_resolve: ${r.failure.reason}`, {
        workId,
        reason: r.failure.reason,
      });
    }
    return {
      ok: true,
      data: {
        location: r.location,
        workId: r.workId,
        ...(r.gateway ? { gateway: r.gateway } : {}),
      },
    };
  } catch (e) {
    return fail('internal', (e as Error)?.message || 'play_resolve failed', { cmd: 'play_resolve' });
  } finally {
    try { db?.close(); } catch { /* 关闭失败无碍 */ }
  }
}

/** 是否作为主模块运行（被 import 做单测时不执行 CLI） */
export function isMain(argv1: string | undefined, selfUrl: string): boolean {
  return !!argv1 && pathToFileURL(argv1).href === selfUrl;
}

/**
 * ★★ 媒体入口第一批 · `S-3`（2026-10-01）：`library_scan` 的**异步分发出口**。
 *
 * 契约 §4.2 `library_scan` —— Request `{ libraryId: number }` / Response `{ result: ScanResult }`
 *
 * ★★★ **为什么不写在 `handle()` 的 switch 里**（这是本次实施的关键约束，⛔ 勿再"顺手移回去"）：
 *   `scanLibrary()` 是 **`async`**（`service/scan_service.ts:119`；`scanner/pipeline.ts:83`
 *   `runScan` 内有 6 处 `await`，本地源走 `fs` 异步 I/O），而 **`handle()` 是同步签名**
 *   （`:172` `handle(): IpcResponse`）—— 10 余件既有验收工装依赖 `host.handle()` **同步**取
 *   `r.ok` / `r.error.code`，另有 5 件依赖 `runCli()` **同步**返回退出码
 *   （`t2_1:121` / `t2_2:184` / `t2_3:217` / `t2_4:173` / `t2_5:209`）。
 *   ⇒ 把 `handle()` / `runCli()` 改成 `async` 会**连带打断这些工装**（Promise 上取属性即 TypeError），
 *     属授权明令禁止的「改动既有断言 / 引入新 FAIL」。
 *   ⇒ 故本命令沿用 `resolveForPlayback` 的既有先例：**独立出口 ＋ `runCli` 内分流**。
 *
 * ★ **IPC 边界语义仍是 one-shot 同步**（`U-1`=`1-A` / `C2-A`）：
 *   一次调用返回**终态统计**；宿主进程仍是「拉起 → 写一行 stdout → 退出」。
 *   ⛔ 无 jobId、⛔ 无中间态、⛔ 无 timeout / 无 cancel、⛔ 不发 progress 事件。
 *
 * ★ 裁决落点（授权 §17，⛔ 不可再议）：
 *   `Q-S3-1`=X-1（⛔ 不新增 `dir_cache` 逻辑：`scanLibrary()` 的既有写入属既有行为，本出口不介入）
 *   `Q-S3-3`=Z-1（⛔ 不传 `fingerprint`）｜`Q-S3-6`=P-1（⛔ 不传 `match`）
 *   `U-4`=4-C（⛔ 零新增错误码）
 */
/**
 * ★ `WD-1`：把扫描/连接错误压成**可安全入库**的短摘要。
 *
 * ⛔ 安全纪律（第 20 轮裁定 §二）：`source.last_error` 是**持久化**字段，
 *    ⛔ 绝不得含密码、Basic 认证头、令牌或敏感响应体。
 *    ① URL 内嵌凭据 `scheme://user:pass@host` ⇒ 抹成 `scheme://***@host`
 *    ② `Basic` / `Bearer` / `Token` 头值 ⇒ 抹成 `***`
 *    ③ `password` / `authorization` / `api_key` 等键值 ⇒ 只留键名
 *    ④ 长度上限 240（⛔ 防把整段响应体塞进 DB）
 * ⛔ 本函数不写日志、不打印。
 */
export function sanitizeScanError(raw: unknown): string {
  let s = String((raw as { message?: unknown } | null)?.message ?? raw ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return 'unknown error';
  s = s.replace(/([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)[^\s/@]+:[^\s/@]*@/g, '$1***@');
  s = s.replace(/\b(Basic|Bearer|Token)\s+[A-Za-z0-9+/=._-]{6,}/gi, '$1 ***');
  s = s.replace(
    /\b(authorization|password|passwd|pwd|token|secret|api[_-]?key)\b\s*[:=]\s*\S+/gi,
    '$1=***',
  );
  if (s.length > 240) s = s.slice(0, 240) + '…';
  return s;
}

export async function scanLibraryHost(raw: unknown, opts: HostOptions = {}): Promise<IpcResponse> {
  const req = raw as IpcRequest | null;
  if (!req || typeof req.cmd !== 'string') {
    return fail('validation_failed', 'invalid request: cmd must be snake_case', { cmd: (req as { cmd?: unknown } | null)?.cmd });
  }
  const args = (req.args || {}) as Record<string, unknown>;
  let db: Db | null = opts.db ?? null;
  let releaseScan: (() => void) | null = null;
  /* ★ `WD-1`：源状态回写句柄 —— 在 `case` 内**绑定**（此时才拿到 `src`），
     但 `catch` 分支同样要回写失败态 ⇒ 必须提到 `try` 外层声明（作用域原因）。
     默认实现 = 空操作（未绑定时调用 ⇒ 静默，⛔ 不影响主流程）。 */
  let writeStatus: (online: boolean, errText: string | null) => void = () => { /* 未绑定 */ };
  try {
    switch (req.cmd) {
      case 'library_scan': {
        const rawId = args.libraryId;
        if (typeof rawId !== 'number' || !Number.isInteger(rawId) || rawId <= 0) {
          return fail('validation_failed', 'library_scan: libraryId must be a positive integer', { libraryId: rawId });
        }
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        const lib = getLibrary(db, rawId);
        if (!lib) return fail('not_found', `library_scan: library ${rawId} does not exist`, { libraryId: rawId });
        const src = getSource(db, lib.source_id);
        if (!src) {
          return fail('not_found', `library_scan: source ${lib.source_id} does not exist`, { libraryId: rawId, sourceId: lib.source_id });
        }
        if (!lib.enabled || !src.enabled) {
          return fail('validation_failed', '数据源或媒体库已禁用，请先启用再扫描');
        }
        /* ★ `WD-1`：源状态回写句柄。
           ⛔ 回写失败**绝不得**影响扫描结果（状态是**旁支**，扫描是主线）
             ⇒ 一律 `try/catch` 吞掉（⛔ 不打印、⛔ 不上抛）。 */
        /* ⛔⛔ 这里**必须**是「对外层 `let` 赋值」，⛔ 绝不可写成 `const`（会形成块级遮蔽，
           使 `catch` 分支里的 `writeStatus` 仍是默认空操作 ⇒ 认证失败/不可达**漏回写**）。 */
        writeStatus = (online: boolean, errText: string | null): void => {
          if (!db) return;
          try {
            setSourceStatus(db, src.id, online, errText);
          } catch { /* 状态回写失败：静默，⛔ 不影响主流程 */ }
        };

        /* ★ 1.0 · G-B 第二阶段：把 `source.config` + `source.secret_ref`
             真正接到 Provider 上（此前只传 3 参 ⇒ WebDAV 恒降级 null）。
             ⛔ `buildProviderSourceConfig` 只产出非敏感连接参数与注入的凭据，
                ⛔ 不落库、不进日志。 */
        let scanRoot: string;
        try {
          scanRoot = validateLibraryRoot(src.kind, lib.root_path);
          if (src.kind === 'webdav') validateWebDavConfig(src.config);
        } catch (e) { throw new SourceUnreachableError((e as Error).message); }
        const connection = buildProviderSourceConfig(src);
        if (src.kind === 'webdav' && src.secret_ref && !connection?.auth) {
          throw new SourceUnreachableError('无法读取 WebDAV 凭据，请在数据源设置中重新保存用户名和密码');
        }
        const provider = providerFor(src.kind, src.id, lib.id, connection);
        if (!provider) {
          /* ★ 消息区分「kind 不支持」与「webdav 缺 baseUrl」—— 便于排障，
             ⛔ 但**不**透露凭据是否存在/是否正确（防信息泄露）。 */
          const why = src.kind === 'webdav'
            ? 'webdav source has no usable baseUrl in config'
            : `unsupported source kind: ${src.kind}`;
          /* ★ `WD-1`：产不出 Provider = 源**不可用** ⇒ ⛔ 不得标成功 */
          writeStatus(false, sanitizeScanError(why));
          return fail('source_unreachable', `library_scan: ${why}`, { libraryId: rawId, kind: src.kind });
        }
        const store = new ScanJobStore(db, opts.dbPath ?? process.env.LUMORA_DB_PATH);
        releaseScan = store.lock('source-' + src.id);
        if (!releaseScan) return fail('busy', '此数据源正在扫描，请等待当前批次结束');
        const job = store.read<ScanJob>('library-' + lib.id, {});
        const remote = src.kind === 'webdav';
        const throttle = store.read('source-' + src.id, { nextAt: 0 });
        if (remote && throttle.nextAt > Date.now()) return fail('busy', '数据源处于扫描冷却期，请稍后续扫', { nextAt: throttle.nextAt });
        const identity = scanIdentity(lib, src);
        if (job.identity !== identity) { job.cursor = undefined; job.identity = identity; }
        const cursor = remote ? structuredClone(job.cursor && !job.cursor.complete ? job.cursor : freshCursor()) : undefined;
        const policy = scanPolicy(lib);
        // Reserve a cooldown before touching the network, including unexpected failures.
        if (remote) store.write('source-' + src.id, { nextAt: Date.now() + 5 * 60000 });
        const r = await scanLibrary({
          db,
          provider,
          library: {
            id: lib.id,
            sourceId: lib.source_id,
            rootPath: scanRoot,
            contentKind: lib.content_kind,
          },
          ...(cursor ? { batch: { maxFiles: policy.batchSize, maxDirectories: policy.maxDirectories,
            requestDelayMs: policy.requestDelayMs, cursor }, detectRange: false } : {}),
          /* ⛔ `Q-S3-3`=Z-1：不传 `fingerprint` ⇒ 跳过 L0 比对（一期仅本地源）
             ⛔ `Q-S3-6`=P-1：不传 `match` ⇒ 走默认 false，不开本地归并
             ⛔ `C2-A`：不传任何超时 / 取消钩子 ⇒ 跑完为止 */
        });

        /* ★★ `WD-1`：扫描**生命周期回写**（三态，⛔ 不出现「部分成功却误报整体成功」）
             · 完全成功            ⇒ 在线时间 = now，`last_error` = null
             · **部分成功**（有目录失败）⇒ 在线时间 = now（源确实可达），
                                      但 `last_error` **必须**记失败目录数 ⇒ ⛔ 不得冒充完全成功
             ⛔ 判定只看 `partial` / `failedDirs`，⛔ 不看 `scanned>0`（扫到文件 ≠ 扫全了） */
        const result = toScanResult(r);
        const cooldown = cursor?.errorStatus === 401 || cursor?.errorStatus === 403 || cursor?.errorStatus === 429
          ? Math.max(30 * 60000, cursor.retryAfterMs ?? 0)
          : r.outcome.failures.length || (Array.isArray(r.outcome.failedDirs) && r.outcome.failedDirs.length > 0)
            ? 5 * 60000 : 60000;
        if (remote) store.write('source-' + src.id, { nextAt: Date.now() + cooldown });
        // Import/bridge are service-owned: closing the settings panel cannot interrupt them.
        const bridge = bridgeMediaFiles(db, { libraryId: lib.id });
        if (!bridge.ok) throw new Error(bridge.message);
        // On an importer failure, retain the old checkpoint. Upserts safely replay this batch.
        if (!r.outcome.failures.length) job.cursor = cursor;
        // A zero interval means the user chose manual scanning. Do not turn it
        // into the library default (30 minutes): after a bounded WebDAV batch,
        // manual continuation should only respect the request cooldown.
        const scanIntervalMs = lib.scan_interval_min > 0 ? lib.scan_interval_min * 60000 : 0;
        job.nextScanAt = Date.now() + Math.max(cooldown, scanIntervalMs);
        job.metadataQueued = true;
        job.lastError = r.outcome.failures.length ? `${r.outcome.failures.length} 个文件入库失败，下一批将重试` :
          cursor?.errorStatus ? `远端返回 HTTP ${cursor.errorStatus}，已进入冷却期` : undefined;
        const batch = cursor ? { complete: cursor.complete && !r.outcome.failures.length, totalFiles: cursor.totalFiles,
          totalDirectories: cursor.totalDirectories, pendingDirectories: cursor.directories.length,
          pendingFiles: cursor.pending.length, nextScanAt: job.nextScanAt, cooldownUntil: Date.now() + cooldown,
          missingCheckSkipped: true, errorStatus: cursor.errorStatus ?? null, importFailures: r.outcome.failures.length } : null;
        job.lastResult = { result, bridge: bridge.result, batch };
        store.write('library-' + lib.id, job);
        let metadata;
        try { metadata = await scrapeImported(db, lib.id, store, opts.metadataConfig); }
        catch { metadata = { matched: 0, failed: 1, outcome: 'internal', remaining: null };
          const retry = store.read<ScanJob>('library-' + lib.id, {});
          retry.metadataNextAt = Date.now() + 5 * 60000; store.write('library-' + lib.id, retry); }
        const finalJob = store.read<ScanJob>('library-' + lib.id, {});
        finalJob.lastResult = { result, bridge: bridge.result, batch, metadata };
        store.write('library-' + lib.id, finalJob);
        const failedDirs = Array.isArray(result.failedDirs) ? result.failedDirs : [];
        if (result.partial === true || failedDirs.length > 0) {
          writeStatus(true, sanitizeScanError(
            `部分目录扫描失败（${failedDirs.length} 个）：${failedDirs.slice(0, 5).join(', ')}`,
          ));
        } else {
          writeStatus(true, null);
        }
        return { ok: true, data: { result, bridge: bridge.result, batch, metadata } };
      }
      default:
        return fail('validation_failed', `scanLibraryHost: unsupported command: ${req.cmd}`, { cmd: req.cmd });
    }
  } catch (e) {
    /* ★ `SourceUnreachableError` 是既有领域异常 ⇒ 复用既有 **`source_unreachable`** 码（⛔ 零新增） */
    if (e instanceof SourceUnreachableError) {
      /* ★ `WD-1`：不可达 ⇒ ⛔ **绝不得**标成功（清空在线时间 + 记脱敏错误） */
      writeStatus(false, sanitizeScanError(e));
      return fail('source_unreachable', (e as Error)?.message || 'library_scan: source unreachable', { cmd: req.cmd });
    }
    /* ★ Backlog B-2：其余宿主异常落 `internal`（无 `db_error` 专用码） */
    /* ★ `WD-1`：非预期异常同样**不是成功** ⇒ 回写失败态（脱敏） */
    writeStatus(false, sanitizeScanError(e));
    return fail('internal', (e as Error)?.message || 'library_scan failed', { cmd: req.cmd });
  } finally {
    releaseScan?.();
    try {
      db?.close();
    } catch { /* 关闭失败无碍 */ }
  }
}

/** Perform an actual authenticated PROPFIND on the configured WebDAV base collection. */
export async function verifySourceHost(raw: unknown, opts: HostOptions = {}): Promise<IpcResponse> {
  const req = raw as IpcRequest | null;
  const args = (req?.args || {}) as Record<string, unknown>;
  let db: Db | null = opts.db ?? null;
  let writeStatus: (online: boolean, error: string | null) => void = () => {};
  try {
    if (!req || req.cmd !== 'source_verify') return fail('validation_failed', 'source_verify: 非法请求');
    if (typeof args.sourceId !== 'number' || !Number.isInteger(args.sourceId) || args.sourceId <= 0) {
      return fail('validation_failed', 'source_verify: sourceId 必须为正整数');
    }
    if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
    const source = getSource(db, args.sourceId);
    if (!source) return fail('not_found', '数据源不存在');
    writeStatus = (online, error) => { try { setSourceStatus(db!, source.id, online, error); } catch {} };
    if (source.kind !== 'webdav') return fail('validation_failed', '仅支持验证 WebDAV 数据源');

    // A new attempt is authoritative. Clear stale success before validation or
    // network I/O so failures cannot leave the UI showing the prior result.
    writeStatus(false, null);
    if (!source.enabled) {
      const message = '数据源已禁用，请先启用';
      writeStatus(false, message);
      return fail('validation_failed', message);
    }

    let connection;
    try { validateWebDavConfig(source.config); connection = buildProviderSourceConfig(source); }
    catch (error) {
      const message = sanitizeScanError(error);
      writeStatus(false, `连接配置无效：${message}`);
      return fail('source_unreachable', `连接配置无效：${message}`, { sourceId: source.id });
    }
    if (source.secret_ref && !connection?.auth) {
      const message = '无法读取已保存的 WebDAV 凭据，请重新保存用户名和密码';
      writeStatus(false, message);
      return fail('source_unreachable', message, { sourceId: source.id });
    }
    const provider = providerFor(source.kind, source.id, 0, connection);
    if (!(provider instanceof WebDavProvider)) {
      const message = 'WebDAV 连接配置不可用';
      writeStatus(false, message);
      return fail('source_unreachable', message, { sourceId: source.id });
    }
    await provider.verifyConnection();
    writeStatus(true, null);
    return { ok: true, data: { sourceId: source.id, verified: true, method: 'PROPFIND', status: 207 } };
  } catch (error) {
    let message: string;
    if (error instanceof DavError) {
      if (error.status === 401) message = 'WebDAV 认证失败（HTTP 401），请检查用户名和密码';
      else if (error.status === 403) message = 'WebDAV 权限不足（HTTP 403），服务器拒绝读取该目录';
      else if (error.status === 404 || error.status === 410) message = 'WebDAV 路径不存在（HTTP ' + error.status + '）';
      else if (error.kind === 'network') message = 'WebDAV 连接失败：' + sanitizeScanError(error.message);
      else message = describeDavError(error);
    } else message = 'WebDAV 连接失败：' + sanitizeScanError(error);
    writeStatus(false, message);
    return fail('source_unreachable', message, { sourceId: args.sourceId });
  } finally {
    try { db?.close(); } catch {}
  }
}

/** Plan settings and the app-owned timer use the same persisted state and source lock. */
export async function scanControlHost(raw: unknown, opts: HostOptions = {}): Promise<IpcResponse> {
  const req = raw as IpcRequest;
  const args = req?.args ?? {};
  const dbPath = opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:';
  const db = opts.db ?? openHostDb(dbPath);
  const store = new ScanJobStore(db, dbPath);
  try {
    if (req.cmd === 'work_metadata_batch') {
      if (args.action === 'status') return { ok: true, data: { batch: metadataBatchStatus(store) } };
      if (args.action === 'pause') return { ok: true, data: { batch: pauseMetadataBatch(store) } };
      if (args.action !== 'start') return fail('validation_failed', '不支持的补刮操作');
      if (!(opts.metadataConfig ?? resolveTmdbConfig())) return fail('validation_failed', '请先配置 TMDB API Key');
      return { ok: true, data: { batch: startMetadataBatch(db, store) } };
    }
    if (req.cmd === 'scan_plan_get' || req.cmd === 'scan_plan_set') {
      if (!Number.isSafeInteger(args.libraryId) || Number(args.libraryId) <= 0) return fail('validation_failed', '请选择媒体库');
      const id = Number(args.libraryId);
      const lib = getLibrary(db, id);
      if (!lib) return fail('not_found', '媒体库不存在');
      if (req.cmd === 'scan_plan_set') {
        try { saveScanPlan(db, id, args, store); }
        catch (e) { return fail('validation_failed', (e as Error).message); }
      }
      const updated = getLibrary(db, id)!;
      const job = store.read<ScanJob>('library-' + id, {});
      return { ok: true, data: { plan: { ...scanPolicy(updated), intervalMinutes: updated.scan_interval_min,
        nextScanAt: job.nextScanAt ?? null, progress: job.cursor ? { totalFiles: job.cursor.totalFiles,
          totalDirectories: job.cursor.totalDirectories, complete: job.cursor.complete } : null,
        lastResult: job.lastResult ?? null, lastError: job.lastError ?? null } } };
    }
    if (req.cmd !== 'scan_schedule_tick') return fail('validation_failed', '不支持的扫描操作');
    const batch = metadataBatchStatus(store);
    if (batch.state === 'running' && batch.nextAt <= Date.now()) {
      return { ok: true, data: { batch: await runMetadataBatch(db, store, opts.metadataConfig) } };
    }
    const libraries = db.prepare(`SELECT l.* FROM library l JOIN source s ON s.id=l.source_id
      WHERE l.enabled=1 AND s.enabled=1 ORDER BY l.id`).all() as unknown as import('../repository/types.ts').LibraryRow[];
    const due = libraries.filter(lib => {
      const job = store.read<ScanJob>('library-' + lib.id, {});
      const src = getSource(db, lib.source_id);
      const throttle = store.read('source-' + lib.source_id, { nextAt: 0 });
      return src?.kind === 'webdav' && lib.scan_interval_min > 0 && (job.nextScanAt ?? 0) <= Date.now() && throttle.nextAt <= Date.now();
    }).sort((a, b) => (store.read<ScanJob>('library-' + a.id, {}).nextScanAt ?? 0) -
      (store.read<ScanJob>('library-' + b.id, {}).nextScanAt ?? 0));
    for (const lib of due) {
      // The host owns a separate connection; one batch per timer tick, never catch-up bursts.
      const res = await scanLibraryHost({ cmd: 'library_scan', args: { libraryId: lib.id } }, { dbPath });
      if (!res.ok && res.error.code === 'busy') continue;
      return res.ok ? { ok: true, data: { libraryId: lib.id, ...res.data as object } } : res;
    }
    for (const lib of libraries) {
      const job = store.read<ScanJob>('library-' + lib.id, {});
      if (job.metadataQueued && (job.metadataNextAt ?? 0) <= Date.now()) {
        return { ok: true, data: { libraryId: lib.id, metadata: await scrapeImported(db, lib.id, store) } };
      }
    }
    return { ok: true, data: { idle: true } };
  } catch {
    return fail('internal', '扫描计划执行失败，请检查扫描续扫记录和数据源设置');
  } finally { if (!opts.db) db.close(); }
}

/**
 * ★★ Lumora 1.0 · G-A / E-1（HY4 2026-10-10 第 18 轮裁定 §B）：`work_match` 的**独立异步出口**。
 *
 * ★ 为什么是独立出口：`matchWork()` 是 `async` ⇒ 与 `library_scan` **同型**处理，
 *   ⛔ 绝不改 `handle()` 的同步签名（全仓 200+ 条既有断言按同步方式调用它）。
 *
 * ★ 契约 §4.2 `work_match`：Request `{ workId: string }` / Response `{ result: MatchResult }`
 *   ⛔ **零新增错误码**：`workId` 非法 ⇒ `validation_failed`；作品不存在 ⇒ `not_found`。
 *
 * ★★ 安全纪律：API Key **只**经 `resolveTmdbConfig()` 注入；⛔ 不落库、⛔ 不进日志、
 *    ⛔ 不出现在返回体与错误路径中。未配置 Key ⇒ **降级**（返回 `outcome:'no_key'`，⛔ 不抛）。
 */
export async function matchWorkHost(raw: unknown, opts: HostOptions = {}): Promise<IpcResponse> {
  const req = raw as IpcRequest | null;
  if (!req || typeof req.cmd !== 'string') {
    return fail('validation_failed', 'invalid request: cmd must be snake_case', { cmd: (req as { cmd?: unknown } | null)?.cmd });
  }
  const args = (req.args || {}) as Record<string, unknown>;
  let db: Db | null = opts.db ?? null;
  try {
    switch (req.cmd) {
      case 'catalog_browse': {
        if (!args.request || typeof args.request !== 'object' || Array.isArray(args.request)) return fail('validation_failed','目录请求无效');
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        const config = opts.metadataConfig === undefined ? resolveTmdbConfig({timeoutMs:12000}) : opts.metadataConfig;
        return {ok:true,data:await browseCatalog(db,args.request as Record<string,unknown>,config,opts.dbPath ?? process.env.LUMORA_DB_PATH)};
      }
      /* ★ 契约 §4.2 `work_match`（v1.6，`G-A` / E-1） */
      case 'work_metadata_queue': {
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        const works = db.prepare(`SELECT id, kind, title, year, scrape_state AS scrapeState FROM work
          WHERE deleted_at IS NULL AND kind NOT IN ('other','homevideo') AND scrape_state IN ('pending','failed','matched')
          ORDER BY CASE scrape_state WHEN 'failed' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, id LIMIT 200`)
          .all() as unknown as {id: number; kind: string}[];
        return { ok: true, data: { works: works.map(w => ({...w, id: `${w.kind}:${w.id}`})), limit: 200 } };
      }
      case 'tmdb_config_get':
        return { ok: true, data: { configured: Boolean(resolveTmdbConfig()) } };
      case 'tmdb_config_set': {
        const key = typeof args.apiKey === 'string' ? args.apiKey.trim() : '';
        if (!key || key.length > 256 || /\s/.test(key)) return fail('validation_failed', '请输入有效的 TMDB v3 API Key');
        saveCredentialAtRef(TMDB_SECRET_REF, 'tmdb', key);
        return { ok: true, data: { configured: true } };
      }
      case 'tmdb_config_test': {
        const cfg = resolveTmdbConfig({ timeoutMs: 8000 });
        if (!cfg) return { ok: true, data: { connected: false, outcome: 'no_key' } };
        await new TmdbClient(cfg).searchMovie('Interstellar', 2014);
        return { ok: true, data: { connected: true } };
      }
      case 'work_metadata_search':
      case 'work_metadata_apply':
      case 'work_presentation_refresh':
      case 'work_match': {
        const workId = args.workId;
        if (typeof workId !== 'string' || workId.trim() === '') {
          return fail('validation_failed', 'work_match: workId must be a non-empty string', { workId });
        }
        if (!db) db = openHostDb(opts.dbPath ?? process.env.LUMORA_DB_PATH ?? ':memory:');
        const parsed = A.parseWorkId(workId.trim());
        if (!parsed) {
          return fail('validation_failed', 'work_match: workId must look like "movie:12"', { workId });
        }
        const row = db.prepare('SELECT id, kind FROM work WHERE id = ? AND deleted_at IS NULL').get(parsed.id) as
          unknown as { id: number; kind: string } | undefined;
        if (!row || row.kind !== parsed.kind) {
          return fail('not_found', `work_match: work ${workId} does not exist`, { workId });
        }
        /* ★ API Key **只**从凭据仓取；⛔ 无 Key ⇒ 降级为 `no_key`（不抛、不改状态） */
        const cfg = resolveTmdbConfig({ timeoutMs: 8000 });
        if (req.cmd === 'work_presentation_refresh') {
          if (args.ifMissing === true && readPresentation(db,row.id).presentationCached) return {ok:true,data:{status:'ready',work:A.getWork(db,workId.trim())}};
          if (!cfg) return {ok:true,data:{status:'no_key',work:A.getWork(db,workId.trim())}};
          const status = await refreshPresentation(db,row.id,new TmdbClient(cfg));
          return {ok:true,data:{status,work:A.getWork(db,workId.trim())}};
        }
        if (req.cmd === 'work_metadata_search') {
          if (args.query != null && (typeof args.query !== 'string' || args.query.trim().length > 200)) {
            return fail('validation_failed', '搜索标题不合法');
          }
          const candidates = await searchWorkMetadata(db, row.id, cfg ?? { apiKey: '' }, args.query as string | undefined);
          return { ok: true, data: { candidates } };
        }
        if (req.cmd === 'work_metadata_apply') {
          if (!Number.isSafeInteger(args.tmdbId) || Number(args.tmdbId) <= 0) return fail('validation_failed', 'TMDB ID 不合法');
          const result = await applyTmdbSelection(db, row.id, cfg ?? { apiKey: '' }, Number(args.tmdbId));
          return { ok: true, data: { result } };
        }
        const r = await matchWork(db, row.id, cfg ?? { apiKey: '' });
        return { ok: true, data: { result: r } };
      }
      default:
        return fail('validation_failed', `matchWorkHost: unsupported command: ${req.cmd}`, { cmd: req.cmd });
    }
  } catch (e) {
    /* ⛔ 错误消息 ⛔ 不得含 API Key —— `matchWork` 经 G-A-1 已把底层异常转成结构化结果，
       故走到这里的多为宿主级异常。 */
    if (e instanceof TmdbError) {
      const outcome = e.kind === 'no_api_key' ? 'no_key' : e.kind === 'network_error' ? 'network_failed'
        : e.status === 401 || e.status === 403 ? 'auth_failed' : 'server_failed';
      return fail('internal', e.message, { outcome, status: e.status });
    }
    return fail('internal', '元数据操作失败，请重试', { cmd: req.cmd });
  } finally {
    try {
      db?.close();
    } catch { /* 关闭失败无碍 */ }
  }
}

/**
 * 把信封写成 stdout 的**唯一一行** JSON，并返回进程退出码。
 * ★ `S-3`：抽出为独立函数，供「同步」与「异步（`library_scan` / `work_match`）」两条路径**共用同一写出语**。
 */
function writeEnvelope(res: IpcResponse): number {
  process.stdout.write(JSON.stringify(res));
  return res.ok ? 0 : 1;
}

/**
 * CLI 壳。
 *
 * ★★ `S-3`（2026-10-01）：返回类型放宽为 `number | Promise<number>` ——
 *   **仅 `library_scan` 走 Promise**（`scanLibrary()` 是 async），**其余命令仍同步返回 number**。
 *   ⇒ 既有 5 件工装 `code = host.runCli([...])` 的同步消费方式**零改动**（它们从不调用本命令）。
 */
export function runCli(argv: string[]): number | Promise<number> {
  let req: unknown;
  try {
    req = JSON.parse(argv[2] === '--request-stdin' ? readFileSync(0, 'utf8') : (argv[2] ?? '{}'));
  } catch {
    // 入参解析失败也要回信封，不能让 Rust 侧拿到非 JSON
    return writeEnvelope(fail('validation_failed', 'invalid JSON request'));
  }
  const cmd = req && typeof req === 'object' ? (req as IpcRequest).cmd : undefined;
  // ★ T3.3：`play_resolve` 是**播放内部出口**（非契约命令）→ 走独立分发，不进 `handle()` 的 switch
  const isPlayResolve = cmd === 'play_resolve';
  /* ★ 媒体入口第一批 · `S-3`：`library_scan` 同理走**异步独立出口** ——
     理由见 `scanLibraryHost()` 的文档注释（⛔ `handle()` 必须保持同步签名）。 */
  if (cmd === 'library_scan') {
    return scanLibraryHost(req, { dbPath: process.env.LUMORA_DB_PATH }).then(writeEnvelope);
  }
  if (cmd === 'source_verify') {
    return verifySourceHost(req, { dbPath: process.env.LUMORA_DB_PATH }).then(writeEnvelope);
  }
  if (['scan_plan_get', 'scan_plan_set', 'scan_schedule_tick', 'work_metadata_batch'].includes(cmd ?? '')) {
    return scanControlHost(req, { dbPath: process.env.LUMORA_DB_PATH }).then(writeEnvelope);
  }
  /* ★ G-B-P2：`play_resolve` 现为 async ⇒ 与 `library_scan` **同型**先 `.then(writeEnvelope)`
     （⛔ 不得改 `handle()` 的同步签名）。 */
  if (isPlayResolve) {
    return resolveForPlayback(req, { dbPath: process.env.LUMORA_DB_PATH }).then(writeEnvelope);
  }
  /* ★ G-A / E-1：`work_match` 同为 async ⇒ **同型**分流。 */
  if (['catalog_browse', 'work_presentation_refresh', 'work_metadata_queue', 'work_match', 'work_metadata_search', 'work_metadata_apply', 'tmdb_config_get', 'tmdb_config_set', 'tmdb_config_test'].includes(cmd ?? '')) {
    return matchWorkHost(req, { dbPath: process.env.LUMORA_DB_PATH }).then(writeEnvelope);
  }
  const res = handle(req, { dbPath: process.env.LUMORA_DB_PATH });
  return writeEnvelope(res);
}

if (isMain(process.argv[1], import.meta.url)) {
  const rc = runCli(process.argv);
  if (rc instanceof Promise) rc.then((code) => { process.exitCode = code; });
  else process.exitCode = rc;
}
