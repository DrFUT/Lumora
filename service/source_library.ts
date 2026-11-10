/**
 * Service · source / library（**媒体入口第一批 · `S-2`**）
 *
 * 分层位置：
 *   UI → IPC Bridge → `service/ipc_host.ts`（命令入口）→ **本文件（编排）** → `repository/library.ts` → SQLite
 *
 * ★ ★ ★ 本文件的**全部行为**都由授权裁决直接约束，改动前须回看：
 *   - `C-3` 判重键：`source` = **`(kind, name)`**；`library` = **`(source_id, root_path)`**
 *   - `C-4` Response 投影：只出 **`UiSource` / `UiLibrary`** 两个 DTO
 *   - `C-6-a` Source/Library **严格分层** —— `source_*` ⛔ **不接受任何路径型入参**
 *   - `C-6-b` `update` **返回更新后的实体**（⛔ 不是 `{ ok: true }`）
 *   - `U-4`=`4-C` **零新增错误码**：判重冲突复用既有 **`conflict`**
 *   - `U-6`=`6-D` ⛔ **无删除**（本文件不提供任何 delete 出口）
 *   - `M-1` 一期**仅 `local`** 一种 Provider（`kind` 其余值一律拒绝）  ★ **历史裁决，保留未删**
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ★★★ 1.0 **补充授权 · `SUPP-WEBDAV-1`**（HY4 2026-10-10 第 19 轮裁定 §三）：
 *   ① **范围**：一期 `M-1` 的「local-only」 ⇒ 1.0 内**有限**放宽为 **`local` + `WebDAV`**。
 *      仅放开 `source_create.kind` 的**白名单**（`local` ⇒ `local` / `webdav`），
 *      ⛔ `openlist` / `smb` **仍拒**；⛔ 不新增 Provider **实现**（沿用既有 `WebDavProvider`）。
 *   ② **契约**：见 `docs/MEDIA_ENTRY_SCOPE_AUTHORIZATION_V1_SUPP_WEBDAV.md` §3（`W-1`~`W-10`）。
 *      ★★ `W-10`：`kind='local'` 的行为**逐字不变** ⇒ `W-3`~`W-6` 的校验⛔ **只**作用于 `webdav`。
 *   ③ **凭据**：DB 只存 `secret_ref`（**引用**），⛔ 明文凭据一律拒绝入参（§4.1 清单）。
 *   ④ ⛔ **零新增错误码**／⛔ **零 schema 变更**（`source.kind` 的 CHECK 本就含 `'webdav'`）。
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * ⛔ 本文件**不碰** `media_file` / `work` / `playback_state`（写入边界：仅 `source` / `library` 两表）。
 */

import type { Db } from '../repository/db.ts';
import type { LibraryRow, SourceRow } from '../repository/types.ts';
import {
  getLibrary,
  getSource,
  insertLibrary,
  insertSource,
  listEnabledLibraries,
  listEnabledSources,
  listLibraries,
  listSources,
  updateLibrary,
  updateSource,
  setSourceStatus,
  type LibraryInput,
  type SourceInput,
} from '../repository/library.ts';
/* ★ `SUPP-WEBDAV-1`：`config.baseUrl` 的解析**复用**运行时同一出口，
   ⇒ 入参校验口径与 `buildProviderSourceConfig()` **逐字一致**（⛔ 不另写一套解析）。 */
import { parseSourceConfig } from './source_credentials.ts';
import { validateLibraryRoot, validateWebDavConfig } from './source_validation.ts';
import { hasStoredSourceCredential, saveSourceCredential } from './source_secret_store.ts';

/* ------------------------------------------------------------------ DTO（`C-4`） */

/**
 * ★ `C-4` —— `source` 的 UI 投影（契约 §2.9）。
 * ⛔ 剔除项（授权 §15.2 `PR-1`~`PR-4`）：
 *   `secret_ref`（凭据键名）／`config`（内部 JSON）／
 *   `fingerprint` + `trust_dir_etag`（0004_webdav L0 缓存面）／
 *   `range_capability` + `range_checked_at`（0005 Range 能力面）
 * ⛔ `created_at` / `updated_at` **一律不投影**。
 * ★ 风格对齐契约 §2.6 `UiChannel`：**camelCase**；布尔态用 **`number`（0/1）**。
 */
export interface UiSource {
  id: number;
  kind: SourceRow['kind'];
  name: string;
  enabled: number;
  lastOnlineAt: number | null;
  lastError: string | null;
  baseUrl: string | null;
  username: string | null;
  credentialsConfigured: boolean;
}

/**
 * ★ `C-4` —— `library` 的 UI 投影（契约 §2.10）。
 * ⛔ 剔除项（`PR-5` / `PR-6`）：`scrape_profile`（刮削档案）／`scan_interval_min`（定时周期，本批无调度器）。
 */
export interface UiLibrary {
  id: number;
  sourceId: number;
  name: string;
  rootPath: string;
  contentKind: LibraryRow['content_kind'];
  enabled: number;
  sortOrder: number;
}

export function toUiSource(row: SourceRow): UiSource {
  const conn = parseSourceConfig(row.config);
  // Never project legacy credential-bearing URLs back to the UI.
  const baseUrl = conn.baseUrl && !/[@?#]/.test(conn.baseUrl) ? conn.baseUrl : null;
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    enabled: row.enabled,
    lastOnlineAt: row.last_online_at,
    lastError: row.last_error,
    baseUrl,
    username: conn.username,
    credentialsConfigured: hasStoredSourceCredential(row.secret_ref),
  };
}

export function toUiLibrary(row: LibraryRow): UiLibrary {
  return {
    id: row.id,
    sourceId: row.source_id,
    name: row.name,
    rootPath: row.root_path,
    contentKind: row.content_kind,
    enabled: row.enabled,
    sortOrder: row.sort_order,
  };
}

/* ------------------------------------------------------------------ 结果信封 */

/** ★ 本文件**只**用既有 4 个码，⛔ 零新增（`U-4`=`4-C`）。 */
export type SourceLibraryErrCode = 'not_found' | 'invalid_id' | 'validation_failed' | 'conflict';

export type SourceLibraryResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: SourceLibraryErrCode; message: string };

/* ------------------------------------------------------------------ 校验工具 */

const SOURCE_PATCH_KEYS = ['name', 'config', 'enabled', 'secretRef', 'credentials'] as const;
const LIBRARY_PATCH_KEYS = ['name', 'rootPath', 'contentKind', 'enabled', 'sortOrder'] as const;

/** ★ `C-6-a` / `CR-1`：任何路径型入参都**必须拒绝**，⛔ 不得静默忽略。 */
const PATH_LIKE_KEYS = ['rootPath', 'root_path', 'path', 'pathName', 'dir', 'dirPath'] as const;

const CONTENT_KINDS = [
  'movie', 'series', 'documentary', 'anime', 'variety', 'homevideo', 'other', 'mixed',
] as const;

/**
 * ★ `SUPP-WEBDAV-1` · `W-1` —— `source_create.kind` 白名单。
 *   ★ 一期 `M-1`：`['local']` ⇒ **1.0**：`['local', 'webdav']`。
 *   ⛔ `openlist` / `smb` **仍不在**白名单内（一期 `M-1` 的保留部分）。
 */
const SOURCE_KINDS = ['local', 'webdav'] as const;

/**
 * ★ `SUPP-WEBDAV-1` · `W-5` —— **明文凭据键**清单（`config` 内命中即拒）。
 *   ★ 为什么必须拒：`source.config` 是**入库**的自由 JSON；一旦用户把密码粘进来，
 *     它就落盘且会出现在备份 / 导出 / 排障贴文里 ⇒ 与 `secret_ref`「密码不入库」直接冲突。
 *   ⛔ 比对前做**归一化**（小写 + 去非字母）⇒ `apiKey` / `api_key` / `API-KEY` 同判。
 */
const SECRET_LIKE_KEYS = [
  'password', 'passwd', 'pass', 'pwd',
  'token', 'accesstoken', 'refreshtoken',
  'secret', 'clientsecret',
  'apikey', 'authorization', 'auth', 'credential', 'credentials',
] as const;

function normalizeKey(k: string): string {
  return k.toLowerCase().replace(/[^a-z]/g, '');
}

/**
 * 递归扫描 `config` JSON 内的**明文凭据键**（最深 4 层，防病态输入）。
 * @returns 命中的**键路径**（如 `'headers.Authorization'`）；未命中返回 `null`。
 *   ⛔ 只回**键名**，⛔ **绝不**回值（防凭据回显）。
 */
function findPlaintextCredentialKey(
  node: unknown,
  depth = 0,
  path = '',
): string | null {
  if (depth > 4 || !isPlainObject(node)) return null;
  for (const [k, v] of Object.entries(node)) {
    const here = path ? `${path}.${k}` : k;
    if ((SECRET_LIKE_KEYS as readonly string[]).includes(normalizeKey(k))) return here;
    const nested = findPlaintextCredentialKey(v, depth + 1, here);
    if (nested) return nested;
  }
  return null;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isPositiveInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v > 0;
}

function nonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim() !== '';
}

/**
 * ★ `CR-1` 的落地：给定入参对象，**只要出现路径型键就拒绝**。
 * （`source_create` / `source_update` 用；`library_*` 的 `rootPath` 是**合法**入参，不适用。）
 */
function rejectPathLike(
  args: Record<string, unknown>,
  cmd: string,
): { ok: false; code: SourceLibraryErrCode; message: string } | null {
  for (const k of PATH_LIKE_KEYS) {
    if (Object.prototype.hasOwnProperty.call(args, k)) {
      return {
        ok: false,
        code: 'validation_failed',
        message:
          `${cmd}: '${k}' 不被接受 —— ★ 媒体入口第一批 ` +
          '`C-6-a` 裁决：Source 与 Library **严格分层**，路径语义 100% 归 `library.rootPath`',
      };
    }
  }
  return null;
}

/** patch 的白名单校验：未知键 / 非对象 / 空 patch 一律 `validation_failed`。 */
function validatePatch(
  patch: unknown,
  allowed: readonly string[],
  cmd: string,
): { ok: false; code: SourceLibraryErrCode; message: string } | null {
  if (!isPlainObject(patch)) {
    return { ok: false, code: 'validation_failed', message: `${cmd}: patch must be an object` };
  }
  const keys = Object.keys(patch);
  if (keys.length === 0) {
    return { ok: false, code: 'validation_failed', message: `${cmd}: patch must not be empty` };
  }
  for (const k of keys) {
    if (!allowed.includes(k)) {
      return {
        ok: false,
        code: 'validation_failed',
        message: `${cmd}: unknown patch field '${k}'（允许：${allowed.join(', ')}）`,
      };
    }
  }
  return null;
}

/* ------------------------------------------------------------------ 查重（`C-3`） */

/**
 * ★ `C-3` / `DK-1`~`DK-5` —— **应用层**查重：
 *   ⛔ 不加唯一索引（`migrations/` 零新增）；⛔ 不改 `repository` 的 `insert*` 语义。
 *   ★ 查重语句**不含 `enabled` 过滤** ⇒ 已禁用的源/库**同样占位**（`DK-5`）。
 *   ⛔ **不做路径规范化**（`DK-6`）：`root_path` 按原文逐字比对。
 */
function sourceExists(db: Db, kind: string, name: string, excludeId?: number): boolean {
  const row = excludeId === undefined
    ? (db.prepare('SELECT id FROM source WHERE kind = ? AND name = ?').get(kind, name) as
        | { id: number }
        | undefined)
    : (db
        .prepare('SELECT id FROM source WHERE kind = ? AND name = ? AND id <> ?')
        .get(kind, name, excludeId) as { id: number } | undefined);
  return !!row;
}

function libraryExists(db: Db, sourceId: number, rootPath: string, excludeId?: number): boolean {
  const row = excludeId === undefined
    ? (db
        .prepare('SELECT id FROM library WHERE source_id = ? AND root_path = ?')
        .get(sourceId, rootPath) as { id: number } | undefined)
    : (db
        .prepare('SELECT id FROM library WHERE source_id = ? AND root_path = ? AND id <> ?')
        .get(sourceId, rootPath, excludeId) as { id: number } | undefined);
  return !!row;
}

/* ------------------------------------------------------------------ source */

export function listSourcesUi(db: Db, enabledOnly: boolean): UiSource[] {
  const rows = enabledOnly ? listEnabledSources(db) : listSources(db);
  return rows.map(toUiSource);
}

/**
 * `source_create` —— Request `{ kind: 'local' | 'webdav', name, config?, secretRef? }`
 * ★ `C-6-a`：⛔ **不接受 `rootPath`**（也不接受任何路径型键）。
 * ★ `M-1`（一期）⇒ **`SUPP-WEBDAV-1`**（1.0）：白名单由 `['local']` 扩为 `['local','webdav']`。
 *
 * ★★ `W-10`（「保持现有 local 行为不变」的硬边界）：
 *   `W-3`~`W-6` 的四条 WebDAV 校验 ⛔ **只**在 `kind === 'webdav'` 时执行；
 *   `kind === 'local'` 的入参处理与返回值**逐字未改**。
 */
export function createSource(
  db: Db,
  args: Record<string, unknown>,
): SourceLibraryResult<UiSource> {
  const pathErr = rejectPathLike(args, 'source_create');
  if (pathErr) return pathErr;

  const kind = args.kind;
  if (typeof kind !== 'string' || !(SOURCE_KINDS as readonly string[]).includes(kind)) {
    return {
      ok: false,
      code: 'validation_failed',
      message:
        `source_create: kind must be one of ${SOURCE_KINDS.join('|')}` +
        '（媒体入口第一批 `M-1` 一期仅 local；1.0 补充授权 `SUPP-WEBDAV-1` 有限放开 `webdav`' +
        ' ⇒ `openlist` / `smb` 仍不开放）',
    };
  }

  const name = args.name;
  if (!nonEmptyString(name)) {
    return {
      ok: false,
      code: 'validation_failed',
      message: 'source_create: name must be a non-empty string',
    };
  }

  const rawConfig = args.config;
  let config: string | null = null;
  if (rawConfig !== undefined && rawConfig !== null) {
    if (typeof rawConfig !== 'string') {
      return {
        ok: false,
        code: 'validation_failed',
        message: 'source_create: config must be a string or null',
      };
    }
    config = rawConfig;
  }

  /* ── ★ `SUPP-WEBDAV-1` · `W-3`~`W-5`：仅 `webdav` 生效 ────────────────── */
  if (kind === 'webdav') {
    try { config = validateWebDavConfig(config); }
    catch (e) { return { ok: false, code: 'validation_failed', message: (e as Error).message }; }
    /* `W-3`：`config` 必须是**非空 JSON 对象**字符串。
       ⚠ 为什么要求非空：`providerFor()` 在 `baseUrl` 缺失时**降级 null**（⛔ 不抛），
         若不拦在建源时，用户会得到一个「看起来建成功、但永远扫不动」的源。 */
    if (config === null || config.trim() === '') {
      return {
        ok: false,
        code: 'validation_failed',
        message:
          "source_create: webdav source requires `config`（JSON 字符串，至少含 `baseUrl`）",
      };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(config);
    } catch {
      return {
        ok: false,
        code: 'validation_failed',
        message: 'source_create: webdav `config` must be a valid JSON object string',
      };
    }
    if (!isPlainObject(parsed)) {
      return {
        ok: false,
        code: 'validation_failed',
        message: 'source_create: webdav `config` must be a JSON object',
      };
    }

    /* `W-5`：⛔ 明文凭据不得入参（只报**键名**，⛔ 绝不回显值） */
    const leakKey = findPlaintextCredentialKey(parsed);
    if (leakKey) {
      return {
        ok: false,
        code: 'validation_failed',
        message:
          `source_create: webdav \`config\` must not contain plaintext credential key '${leakKey}'` +
          ' —— 凭据请走 `secretRef`（只存引用，密码不入库；`SUPP-WEBDAV-1` §4）',
      };
    }

    /* `W-4`：`baseUrl` 必须非空。★ 复用运行时同一解析出口 ⇒ 口径逐字一致 */
    const conn = parseSourceConfig(config);
    if (!conn.baseUrl || conn.baseUrl.trim() === '') {
      return {
        ok: false,
        code: 'validation_failed',
        message: 'source_create: webdav `config.baseUrl` must be a non-empty string',
      };
    }
  }

  /* ── ★ `SUPP-WEBDAV-1` · `W-6`：凭据**引用**（⛔ 非凭据本身） ─────────── */
  let secretRef: string | null = null;
  if (kind === 'webdav' && args.secretRef !== undefined && args.secretRef !== null) {
    if (typeof args.secretRef !== 'string' || args.secretRef.trim() === '') {
      return {
        ok: false,
        code: 'validation_failed',
        message: 'source_create: secretRef must be a non-empty string or null',
      };
    }
    secretRef = args.secretRef.trim();
  }

  const trimmed = name.trim();
  if (sourceExists(db, kind, trimmed)) {
    return {
      ok: false,
      code: 'conflict',
      message: `source_create: source already exists（判重键 = (kind, name) ⇒ ('${kind}', '${trimmed}')）`,
    };
  }

  const input: SourceInput = { kind: kind as SourceRow['kind'], name: trimmed, config };
  if (args.credentials !== undefined && args.credentials !== null) {
    const cred = args.credentials;
    if (kind !== 'webdav' || !isPlainObject(cred) || !nonEmptyString(cred.username) ||
        typeof cred.password !== 'string' || !cred.password) {
      return { ok: false, code: 'validation_failed', message: '请填写 WebDAV 用户名和密码' };
    }
    try { secretRef = saveSourceCredential(cred.username.trim(), cred.password); }
    catch { return { ok: false, code: 'validation_failed', message: '凭据安全保存失败，请重试' }; }
    input.config = JSON.stringify({ ...JSON.parse(config!), username: cred.username.trim() });
  }
  /* ★ 只写**引用**；`local` 恒不写（⇒ `W-10`：local 落库字段逐字不变） */
  if (secretRef !== null) input.secret_ref = secretRef;
  const id = insertSource(db, input);
  const row = getSource(db, id);
  if (!row) return { ok: false, code: 'not_found', message: `source_create: 写入后回读失败（id=${id}）` };
  return { ok: true, value: toUiSource(row) };
}

/**
 * `source_update` —— Request `{ id, patch: { name?, config?, enabled? } }`
 * ★ `C-6-b`：返回**更新后**的实体（`CR-4`：`update` 后同事务内再读一次）。
 */
export function updateSourceUi(
  db: Db,
  args: Record<string, unknown>,
): SourceLibraryResult<UiSource> {
  const pathErr = rejectPathLike(args, 'source_update');
  if (pathErr) return pathErr;

  const id = args.id;
  if (!isPositiveInt(id)) {
    return { ok: false, code: 'invalid_id', message: 'source_update: id must be a positive integer' };
  }

  const patchErr = validatePatch(args.patch, SOURCE_PATCH_KEYS, 'source_update');
  if (patchErr) return patchErr;
  const patch = args.patch as Record<string, unknown>;

  if ('name' in patch && !nonEmptyString(patch.name)) {
    return {
      ok: false,
      code: 'validation_failed',
      message: 'source_update: patch.name must be a non-empty string',
    };
  }
  if ('config' in patch && patch.config !== null && typeof patch.config !== 'string') {
    return {
      ok: false,
      code: 'validation_failed',
      message: 'source_update: patch.config must be a string or null',
    };
  }
  if ('enabled' in patch && typeof patch.enabled !== 'boolean') {
    return {
      ok: false,
      code: 'validation_failed',
      message: 'source_update: patch.enabled must be a boolean',
    };
  }

  const before = getSource(db, id);
  if (!before) return { ok: false, code: 'not_found', message: `source_update: source ${id} 不存在` };

  let nextConfig = patch.config as string | null | undefined;
  if (before.kind === 'webdav' && ('config' in patch || patch.enabled === true)) {
    try { nextConfig = validateWebDavConfig('config' in patch ? patch.config : before.config); }
    catch (e) { return { ok: false, code: 'validation_failed', message: (e as Error).message }; }
    // The connection editor sends only baseUrl/username. Preserve other valid
    // saved connection settings (driver, timeout, headers) when editing them.
    if ('config' in patch) {
      try {
        const saved = JSON.parse(validateWebDavConfig(before.config));
        nextConfig = validateWebDavConfig(JSON.stringify({ ...saved, ...JSON.parse(nextConfig) }));
      } catch { /* Invalid legacy configuration must remain repairable. */ }
    }
    if (before.secret_ref && !('credentials' in patch) && !('secretRef' in patch) &&
        parseSourceConfig(nextConfig).username !== parseSourceConfig(before.config).username) {
      return { ok: false, code: 'validation_failed', message: '修改认证用户名时请同时填写新密码' };
    }
  }
  if ('secretRef' in patch && patch.secretRef !== null && !nonEmptyString(patch.secretRef)) {
    return { ok: false, code: 'validation_failed', message: '凭据引用须为非空文本或 null' };
  }
  if (before.kind !== 'webdav' && ('secretRef' in patch || 'credentials' in patch)) {
    return { ok: false, code: 'validation_failed', message: '本地数据源不使用 WebDAV 凭据' };
  }

  if ('name' in patch) {
    const next = (patch.name as string).trim();
    if (sourceExists(db, before.kind, next, id)) {
      return {
        ok: false,
        code: 'conflict',
        message: `source_update: source already exists（判重键 = (kind, name) ⇒ ('${before.kind}', '${next}')）`,
      };
    }
  }

  const dbPatch: Partial<SourceInput> = {};
  if ('name' in patch) dbPatch.name = (patch.name as string).trim();
  if (nextConfig !== undefined) dbPatch.config = nextConfig;
  if ('enabled' in patch) dbPatch.enabled = patch.enabled as boolean;
  if ('secretRef' in patch) dbPatch.secret_ref = patch.secretRef === null ? null : (patch.secretRef as string).trim();
  if ('credentials' in patch) {
    const cred = patch.credentials;
    if (!isPlainObject(cred) || !nonEmptyString(cred.username) || typeof cred.password !== 'string' || !cred.password) {
      return { ok: false, code: 'validation_failed', message: '请填写 WebDAV 用户名和密码' };
    }
    try {
      const config = validateWebDavConfig(nextConfig ?? before.config);
      dbPatch.secret_ref = saveSourceCredential(cred.username.trim(), cred.password);
      dbPatch.config = JSON.stringify({ ...JSON.parse(config), username: cred.username.trim() });
    } catch { return { ok: false, code: 'validation_failed', message: '配置或凭据安全保存失败，请检查地址及用户名' }; }
  }

  const changed = updateSource(db, id, dbPatch);
  if (!changed) return { ok: false, code: 'not_found', message: `source_update: source ${id} 不存在` };

  const row = getSource(db, id);
  if (!row) return { ok: false, code: 'not_found', message: `source_update: 写入后回读失败（id=${id}）` };
  // Connection state describes the last verified configuration. Never carry a
  // previous success across an address or credential edit.
  if (before.kind === 'webdav' &&
      (before.config !== row.config || ('credentials' in patch) || before.secret_ref !== row.secret_ref)) {
    setSourceStatus(db, id, false, null);
    return { ok: true, value: toUiSource(getSource(db, id)!) };
  }
  return { ok: true, value: toUiSource(row) };
}

/* ------------------------------------------------------------------ library */

export function listLibrariesUi(
  db: Db,
  opts: { sourceId?: number; enabledOnly?: boolean },
): UiLibrary[] {
  if (opts.enabledOnly) {
    const rows = listEnabledLibraries(db);
    const filtered =
      opts.sourceId === undefined ? rows : rows.filter((r) => r.source_id === opts.sourceId);
    return filtered.map(toUiLibrary);
  }
  const rows = listLibraries(db, opts.sourceId);
  return rows.map(toUiLibrary);
}

/**
 * `library_create` —— Request `{ sourceId, name, rootPath, contentKind?, enabled?, sortOrder? }`
 * ★ `C-3`：判重键 = **`(source_id, root_path)`**。
 */
export function createLibrary(
  db: Db,
  args: Record<string, unknown>,
): SourceLibraryResult<UiLibrary> {
  const sourceId = args.sourceId;
  if (!isPositiveInt(sourceId)) {
    return {
      ok: false,
      code: 'invalid_id',
      message: 'library_create: sourceId must be a positive integer',
    };
  }

  const name = args.name;
  if (!nonEmptyString(name)) {
    return {
      ok: false,
      code: 'validation_failed',
      message: 'library_create: name must be a non-empty string',
    };
  }

  const rawRootPath = args.rootPath;
  if (!nonEmptyString(rawRootPath)) {
    return {
      ok: false,
      code: 'validation_failed',
      message: 'library_create: rootPath must be a non-empty string',
    };
  }

  let contentKind: LibraryRow['content_kind'] | undefined;
  if (args.contentKind !== undefined && args.contentKind !== null) {
    if (typeof args.contentKind !== 'string' || !(CONTENT_KINDS as readonly string[]).includes(args.contentKind)) {
      return {
        ok: false,
        code: 'validation_failed',
        message: `library_create: contentKind must be one of ${CONTENT_KINDS.join('|')}`,
      };
    }
    contentKind = args.contentKind as LibraryRow['content_kind'];
  }

  let enabled: boolean | undefined;
  if (args.enabled !== undefined && args.enabled !== null) {
    if (typeof args.enabled !== 'boolean') {
      return {
        ok: false,
        code: 'validation_failed',
        message: 'library_create: enabled must be a boolean',
      };
    }
    enabled = args.enabled;
  }

  let sortOrder: number | undefined;
  if (args.sortOrder !== undefined && args.sortOrder !== null) {
    if (typeof args.sortOrder !== 'number' || !Number.isInteger(args.sortOrder)) {
      return {
        ok: false,
        code: 'validation_failed',
        message: 'library_create: sortOrder must be an integer',
      };
    }
    sortOrder = args.sortOrder;
  }

  /* ★ 源不存在 ⇒ `not_found`（`S2R-5`）—— 先于判重，避免给出误导性的 `conflict`。 */
  const source = getSource(db, sourceId);
  if (!source) {
    return {
      ok: false,
      code: 'not_found',
      message: `library_create: source ${sourceId} 不存在`,
    };
  }

  let rootPath: string;
  try { rootPath = validateLibraryRoot(source.kind, rawRootPath); }
  catch (e) { return { ok: false, code: 'validation_failed', message: (e as Error).message }; }

  if (libraryExists(db, sourceId, rootPath)) {
    return {
      ok: false,
      code: 'conflict',
      message:
        `library_create: library already exists（判重键 = (source_id, root_path) ⇒ ` +
        `(${sourceId}, '${rootPath}')）`,
    };
  }

  const input: LibraryInput = {
    source_id: sourceId,
    name: name.trim(),
    root_path: rootPath,
    ...(contentKind !== undefined ? { content_kind: contentKind } : {}),
    ...(enabled !== undefined ? { enabled } : {}),
    ...(sortOrder !== undefined ? { sort_order: sortOrder } : {}),
  };
  const id = insertLibrary(db, input);
  const row = getLibrary(db, id);
  if (!row) return { ok: false, code: 'not_found', message: `library_create: 写入后回读失败（id=${id}）` };
  return { ok: true, value: toUiLibrary(row) };
}

/**
 * `library_update` —— Request `{ id, patch: { name?, rootPath?, contentKind?, enabled?, sortOrder? } }`
 * ★ `C-6-b`：返回**更新后**的实体。★ `C-3`：改 `rootPath` 时按 `(source_id, root_path)` 查重（排除自身）。
 */
export function updateLibraryUi(
  db: Db,
  args: Record<string, unknown>,
): SourceLibraryResult<UiLibrary> {
  const id = args.id;
  if (!isPositiveInt(id)) {
    return {
      ok: false,
      code: 'invalid_id',
      message: 'library_update: id must be a positive integer',
    };
  }

  const patchErr = validatePatch(args.patch, LIBRARY_PATCH_KEYS, 'library_update');
  if (patchErr) return patchErr;
  const patch = args.patch as Record<string, unknown>;

  if ('name' in patch && !nonEmptyString(patch.name)) {
    return {
      ok: false,
      code: 'validation_failed',
      message: 'library_update: patch.name must be a non-empty string',
    };
  }
  if ('rootPath' in patch && !nonEmptyString(patch.rootPath)) {
    return {
      ok: false,
      code: 'validation_failed',
      message: 'library_update: patch.rootPath must be a non-empty string',
    };
  }
  if ('contentKind' in patch) {
    if (
      typeof patch.contentKind !== 'string' ||
      !(CONTENT_KINDS as readonly string[]).includes(patch.contentKind)
    ) {
      return {
        ok: false,
        code: 'validation_failed',
        message: `library_update: patch.contentKind must be one of ${CONTENT_KINDS.join('|')}`,
      };
    }
  }
  if ('enabled' in patch && typeof patch.enabled !== 'boolean') {
    return {
      ok: false,
      code: 'validation_failed',
      message: 'library_update: patch.enabled must be a boolean',
    };
  }
  if ('sortOrder' in patch) {
    if (typeof patch.sortOrder !== 'number' || !Number.isInteger(patch.sortOrder)) {
      return {
        ok: false,
        code: 'validation_failed',
        message: 'library_update: patch.sortOrder must be an integer',
      };
    }
  }

  const before = getLibrary(db, id);
  if (!before) return { ok: false, code: 'not_found', message: `library_update: library ${id} 不存在` };

  let nextRoot: string | undefined;
  if ('rootPath' in patch || patch.enabled === true) {
    const source = getSource(db, before.source_id);
    if (!source) return { ok: false, code: 'not_found', message: '媒体库所属数据源不存在' };
    try { nextRoot = validateLibraryRoot(source.kind, 'rootPath' in patch ? patch.rootPath : before.root_path); }
    catch (e) { return { ok: false, code: 'validation_failed', message: (e as Error).message }; }
  }

  if (nextRoot !== undefined) {
    if (libraryExists(db, before.source_id, nextRoot, id)) {
      return {
        ok: false,
        code: 'conflict',
        message:
          `library_update: library already exists（判重键 = (source_id, root_path) ⇒ ` +
          `(${before.source_id}, '${nextRoot}')）`,
      };
    }
  }

  const dbPatch: Partial<LibraryInput> = {};
  if ('name' in patch) dbPatch.name = (patch.name as string).trim();
  if (nextRoot !== undefined) dbPatch.root_path = nextRoot;
  if ('contentKind' in patch) dbPatch.content_kind = patch.contentKind as LibraryRow['content_kind'];
  if ('enabled' in patch) dbPatch.enabled = patch.enabled as boolean;
  if ('sortOrder' in patch) dbPatch.sort_order = patch.sortOrder as number;

  const changed = updateLibrary(db, id, dbPatch);
  if (!changed) return { ok: false, code: 'not_found', message: `library_update: library ${id} 不存在` };

  const row = getLibrary(db, id);
  if (!row) return { ok: false, code: 'not_found', message: `library_update: 写入后回读失败（id=${id}）` };
  return { ok: true, value: toUiLibrary(row) };
}
