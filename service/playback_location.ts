/**
 * MyCinema · 播放一期（T3.3）—— **`PlayableLocation` 编排层**（Service 侧）
 *
 * 分层位置：
 *   `service/ipc_host.ts` → **本文件** → `repository/` ＋ **`scanner/provider.ts`**
 *
 * ★★ 为什么必须是**独立文件**（而不是往 `service/adapter.ts` 里加函数）：
 *   `adapter.ts` 有一条**硬 grep 断言** —— 它**不得 import `repository`**（L5 只做形状映射）。
 *   而本层**必须**读 `media_file` / `library` / `source` 才能拿到 `root_path` / `rel_path`
 *   ⇒ 只能另起一个 `service/playback*.ts`（授权 `§2.2` 白名单本就允许）。
 *
 * ★★★ 唯一允许的层间路径（授权 `§4.3`）：
 *   `Work →(workId)→ 本文件（取 work → 取 media_file → 调 Provider）`
 *   `→ StorageProvider.resolveUrl() ─► PlayableLocation { uri, type }`（产出在 TS）
 *   `→ 经 IPC 纯数据 → Rust play_launch`
 *
 * ★★ 边界（授权 `§4` `IPC-1`~`IPC-8`）：
 *   - `uri` 唯一来源 = `StorageProvider.resolveUrl()` 语义 —— 本层**不解释 / 不拼接 / 不校验**（`IPC-1`）
 *   - `type` 唯一来源 = `StorageProvider.locationType()`（**Provider 自报**）；
 *     ⛔ 本层**不得**用 `source.kind` 去推导 `type`（`IPC-2` / `V-7`）
 *   - 跨 IPC 只传纯数据 `{ uri, type }`（`IPC-3`）；`uri` ⛔ 不得携带明文凭据（`IPC-4`）
 *   - `PlayableLocation` ⛔ 不落库、不建表、⛔ 不进 `repository/`（`IPC-5` / `X-10`）
 *   - 未知来源 ⇒ `type: 'unknown'` ＋ 降级（`IPC-6`），⛔ 不阻塞、不崩溃
 *   - 一期实际只产出 `local_file`（`IPC-8`）
 *
 * ★ 主文件选择（`I-3` 默认方案）：
 *   `is_primary` 全 0 时「唯一文件即主文件」／取第一条 —— 由 `repository/media_file.ts`
 *   的 `getPrimaryFile()`（`ORDER BY is_primary DESC, id` 取首条）**天然实现**，零额外逻辑。
 *   两者皆落空（该 work 无任何 `media_file`）⇒ 返回 `null` ⇒ 上层复用既有 `not_found`（`E-4`）。
 *
 * ★★ **为什么本层是「同步」的**（重要设计取舍）：
 *   `service/ipc_host.ts` 的 `handle()` 是**同步函数**，全仓有 **200+ 条既有断言**按同步方式调用它
 *   （`host.handle({...}).ok`）。若把 `handle()` 改成 `async`，**既有基线整体崩**。
 *   而一期唯一实际产出的 `local_file`，其 `uri` = `pathToFileURL(absOf(root, rel))` —— **纯同步**。
 *   ⇒ 本层对 **`local`** 走同步实现（**逐字复用 Provider 的同一组函数** `absOf` / `pathToFileURL`），
 *     `type` 仍由 Provider 的 `locationType()` **自报**。
 *   ⛔ 这不是「绕过 Provider」：算法与 `LocalProvider.resolveUrl` 同源（同函数），`type` 同源（同方法）。
 *   ⛔ 二期若引入 `webdav`（真异步）时，须连同 `handle` 的调用面一起改 —— 那时是一次**明确裁决**，
 *     不得在本层偷偷 await 一个同步签名。
 *
 * ⛔ 一期不做：精确进度 / 内置播放器 / 多播放器 / Settings Framework。
 */

import { pathToFileURL } from 'node:url';
import { statSync } from 'node:fs';
import type { Db } from '../repository/db.ts';
import { getLibrary, getSource } from '../repository/library.ts';
import { getPrimaryFile, getPlaybackFile, getMediaFile } from '../repository/media_file.ts';
import { assertPlaybackIdentity } from '../repository/playback_event.ts';
import { parseWorkId } from './adapter.ts';
import type { PlayableLocation } from './adapter.ts';
import { absOf } from '../scanner/provider.ts';
/* ★ `U-5`=`5-B`（媒体入口第一批 · S-1）：Provider 工厂实体已迁出至 `./provider_factory.ts`。
   本文件**只引用**（`PF-1` 删除原定义 / `PF-2` 引用改为导入），⛔ 语义零改动。 */
import { providerFor } from './provider_factory.ts';
/* ★ 1.0 · G-B-P2（HY4 2026-10-10 第 18 轮裁定 §A）：`source.config` + `secret_ref`
   必须接到 Provider 上 —— 否则 WebDAV 恒降级 `unknown`，且 `uri` 仍是**本地路径**
   （`type` 与 `uri` 自相矛盾）。⛔ 只取连接参数/凭据，⛔ 不落库、不进日志。 */
import { buildProviderSourceConfig } from './source_credentials.ts';

/* ------------------------------------------------------------------ 类型 */

/**
 * 编排失败的**内部**结果（**不是** IPC 错误码 —— 由调用方（`ipc_host.ts`）翻译成契约码）。
 *
 * ★★ 为什么不在这里直接回错误码：本层是**纯编排**，不认识 IPC 信封；
 *   把「产不出 location」映射成 `not_found`（`E-4`）是 **`ipc_host.ts`** 的职责。
 */
export type ResolveFailure =
  /** workId 串格式不合契约 `§2.9`（`<kind>:<id>`） */
  | { reason: 'bad_work_id' }
  /** 库里没有这个 work（按前缀反解后查无，或 kind 不一致） */
  | { reason: 'work_not_found' }
  /** 该 work 没有任何 `media_file`（含 `is_primary` 全 0 且无其它文件）—— `I-3` 落空 */
  | { reason: 'no_media_file' }
  /** `media_file` 没挂 `library` / `library` 查无 ⇒ 拿不到 `root_path` */
  | { reason: 'no_library' }
  /** `library` 没挂 `source` / `source` 查无 ⇒ 无法构造 Provider */
  | { reason: 'no_source' }
  /** 本地媒体记录存在，但磁盘目标不存在或不是普通文件 */
  | { reason: 'media_unavailable' }
  /** Saved credentials could not be read; do not silently attempt anonymous playback. */
  | { reason: 'credentials_unavailable' };

export type ResolveResult =
  | {
      ok: true;
      location: PlayableLocation;
      workId: number;
      context: {work_id:number;work_kind:string;media_file_id:number;episode_id:number|null};
      /** Rust-only playback handoff; never returned through a public UI command. */
      gateway?: {
        url: string;
        auth: { username: string; password: string } | null;
        headers: Record<string, string> | null;
      };
    }
  | { ok: false; failure: ResolveFailure };

/* ------------------------------------------------------------------ 编排 */

/**
 * `workId`（`'movie:12'`）→ `PlayableLocation { uri, type }`。
 *
 * 全流程**只读**：读 `work` → `media_file` → `library` → `source` → 调 Provider。
 * ★ 不写任何表（`X-4`）。
 * ★ **同步**（见文件头「为什么本层是同步的」）。
 */
/**
 * ★ 内部：`workId → work / 主文件 / library / source` 的**公共前置**。
 *
 * ★★ 为什么抽出（G-B-P2）：同步（`resolvePlayableLocation`）与异步
 *   （`resolvePlayableLocationAsync`）两条路径**必须**走**同一套**取值与失败判定，
 *   ⛔ 否则两函数会静默分叉（一期 200+ 条断言只覆盖同步那条）。
 *
 * ★ `file` 的成功分支类型为 `NonNullable<...>`（★ 1.0 第 26 轮 · `TS18047` 修复）：
 *   `getPrimaryFile()` 返回 `MediaFileRow | null`，而 ② 处已有 `if (!file) return …` 守卫
 *   ⇒ 成功分支**运行时恒非空**。此前漏写 `NonNullable`（`library` / `source` 都已写）
 *   ⇒ `tsc --strict` 报 5 处 `TS18047`。⛔ 本次**只收窄类型**，② 的守卫与后续取值**逐字未改**
 *   ⇒ **零运行时语义变化**（类型层修复，⛔ 非行为变更、⛔ 非空判断被删除）。
 */
function prepare(
  db: Db,
  workId: string,
  episodeId?: number | null,
  mediaFileId?: number | null,
): { ok: true; work: { id: number; kind: string }; file: NonNullable<ReturnType<typeof getPrimaryFile>>; library: NonNullable<ReturnType<typeof getLibrary>>; source: NonNullable<ReturnType<typeof getSource>> }
  | { ok: false; failure: ResolveFailure } {
  const parsed = parseWorkId(workId);
  if (!parsed) return { ok: false, failure: { reason: 'bad_work_id' } };

  /* ① 确认 work 存在（按前缀反解；kind 必须与库内一致） */
  const work = db
    .prepare('SELECT id, kind FROM work WHERE id = ?')
    .get(parsed.id) as unknown as { id: number; kind: string } | undefined;
  if (!work || work.kind !== parsed.kind) {
    return { ok: false, failure: { reason: 'work_not_found' } };
  }

  /* ② 取主文件（`I-3`：`is_primary DESC, id` 取首条 ⇒ 全 0 时天然取第一条） */
  const file = mediaFileId == null ? getPlaybackFile(db, work.id, episodeId) : getMediaFile(db, mediaFileId);
  if (!file) return { ok: false, failure: { reason: 'no_media_file' } };
  if (file.missing_since != null || (episodeId != null && file.episode_id !== episodeId)) {
    return {ok:false,failure:{reason:'no_media_file'}};
  }
  assertPlaybackIdentity(db,work.id,file.id,file.episode_id,work.kind);

  /* ③ 取 library（拿 root_path） */
  if (file.library_id === null) return { ok: false, failure: { reason: 'no_library' } };
  const library = getLibrary(db, file.library_id);
  if (!library) return { ok: false, failure: { reason: 'no_library' } };

  /* ④ 取 source（选 Provider 需要 kind） */
  if (library.source_id === null) return { ok: false, failure: { reason: 'no_source' } };
  const source = getSource(db, library.source_id);
  if (!source) return { ok: false, failure: { reason: 'no_source' } };

  return { ok: true, work, file, library, source };
}

export function resolvePlayableLocation(db: Db, workId: string, episodeId?: number | null, mediaFileId?: number | null): ResolveResult {
  const p = prepare(db, workId, episodeId, mediaFileId);
  if (!p.ok) return { ok: false, failure: p.failure };
  const { work, file, library, source } = p;

  /* ⑤ 选 Provider → `uri` 由 Provider 同源算法产出；`type` 由 Provider **自报** */
  const provider = providerFor(source.kind, source.id, library.id);
  if (!provider) {
    /* 未支持的来源 ⇒ **不阻塞、不崩溃**（`IPC-6`）：`type` 恒为 `unknown`，
       `uri` 仍尽力按本地算法产出（一期可用的唯一算法），失败则空串。 */
    return {
      ok: true,
      workId: work.id,
      context: {work_id:work.id,work_kind:work.kind,media_file_id:file.id,episode_id:file.episode_id},
      location: { uri: safeLocalUri(library.root_path, file.rel_path), type: 'unknown' },
    };
  }

  return {
    ok: true,
    workId: work.id,
    context: {work_id:work.id,work_kind:work.kind,media_file_id:file.id,episode_id:file.episode_id},
    location: { uri: safeLocalUri(library.root_path, file.rel_path), type: provider.locationType() },
  };
}

/* ================================================================== */
/* ★★ G-B-P2（HY4 2026-10-10 第 18 轮裁定 §A）：**显式**异步出口      */
/* ================================================================== */

/**
 * ★★ `workId` → `PlayableLocation { uri, type }` —— **异步**（远程源专用）。
 *
 * ★★★ 为什么**新增一个显式异步函数**，而不是把 `resolvePlayableLocation()` 改成 async：
 *   `service/ipc_host.ts` 的 `handle()` 是**同步函数**，全仓 **200+ 条**既有断言按同步方式
 *   调用它（`host.handle({...}).ok`）。把它改 async ⇒ **既有基线整体崩**。
 *   ⇒ 同步版**原样保留**（本地源零行为变化），远程源走**名字里就写着 Async** 的本函数
 *     —— ⛔ 这就是「最小且**明确**」的异步改动：⛔ 不在同步语义的接口里偷偷 `await`。
 *
 * ★★ 一致性铁律（裁定 §A-2：`type` 与 `uri` **必须同源**，⛔ 不得只改 `locationType()`）：
 *   - `type` 由 Provider **自报**（`provider.locationType()`）—— 与同步版同纪律（`IPC-2`）
 *   - `uri` 由 **同一个** Provider **自产**（`await provider.resolveUrl(root, rel)`）
 *     ⇒ `type='webdav'` 时 `uri` 必然是 `http(s)://…`，⛔ **不会**再出现
 *        「类型是远程、URI 却是本地路径」的自相矛盾。
 *
 * ★ 本地源（`locationType() === 'local_file'`）仍走 `safeLocalUri()` 的同源编码，
 *   并在返回前只读确认目标存在且为普通文件；⛔ 不改路径选择或数据库行为。
 *
 * ⚠ 诚实声明：本函数**只做 URI 组装**，⛔ **不发网络请求** ⇒
 *    「凭据是否有效」在**播放定位阶段无法判定**；凭据错误会在
 *    ① 扫描/探测（`library_scan`）② 真正播放（PotPlayer 拿到 URL 后 401）
 *    两处暴露。⛔ 不得把「成功产出 URL」宣传为「凭据已验证」。
 */
export async function resolvePlayableLocationAsync(db: Db, workId: string, episodeId?: number | null, mediaFileId?: number | null): Promise<ResolveResult> {
  const p = prepare(db, workId, episodeId, mediaFileId);
  if (!p.ok) return { ok: false, failure: p.failure };
  const { work, file, library, source } = p;

  /* ★ 与扫描链路**同参**：第 4 参接 `config` + `secret_ref` —— 这是 G-B-P2 的核心接线点 */
  const providerConfig = buildProviderSourceConfig(source);
  if (source.kind === 'webdav' && source.secret_ref && !providerConfig?.auth) {
    return { ok: false, failure: { reason: 'credentials_unavailable' } };
  }
  const provider = providerFor(source.kind, source.id, library.id, providerConfig);
  if (!provider) {
    /* 未支持的来源（含「webdav 但缺 baseUrl」）⇒ 不阻塞、不崩溃（`IPC-6`）。
       ⛔ `type` 恒 `unknown` —— 如实表达「无法自报」，⛔ 不谎报。 */
    return {
      ok: true,
      workId: work.id,
      context: {work_id:work.id,work_kind:work.kind,media_file_id:file.id,episode_id:file.episode_id},
      location: { uri: safeLocalUri(library.root_path, file.rel_path), type: 'unknown' },
    };
  }

  const type = provider.locationType();

  /* 本地 URI 算法保持同源；播放前额外确认目标仍存在。 */
  if (type === 'local_file') {
    const uri = safeLocalUri(library.root_path, file.rel_path);
    try {
      if (!uri || !statSync(new URL(uri)).isFile()) {
        return { ok: false, failure: { reason: 'media_unavailable' } };
      }
    } catch {
      return { ok: false, failure: { reason: 'media_unavailable' } };
    }
    return {
      ok: true,
      workId: work.id,
      context: {work_id:work.id,work_kind:work.kind,media_file_id:file.id,episode_id:file.episode_id},
      location: { uri, type },
    };
  }

  /* ★ 远程源：`uri` 由 **同一个 Provider** 产出 ⇒ 与 `type` 同源 */
  let uri = '';
  try {
    uri = await provider.resolveUrl(library.root_path, file.rel_path);
  } catch {
    uri = '';
  }
  /* ⛔ `resolveUrl()` 返回空串 ⇒ **不得**回退成本地路径（会造成 type/uri 矛盾）
     ⇒ 如实降级为 `unknown` ＋ 空 uri（上层按「产不出定位」处理）。 */
  if (!uri) {
    return { ok: true, workId: work.id, context:{work_id:work.id,work_kind:work.kind,media_file_id:file.id,episode_id:file.episode_id}, location: { uri: '', type: 'unknown' } };
  }
  return {
    ok: true,
    workId: work.id,
    context: {work_id:work.id,work_kind:work.kind,media_file_id:file.id,episode_id:file.episode_id},
    location: { uri, type },
    ...(type === 'webdav'
      ? { gateway: { url: uri, auth: providerConfig?.auth ?? null, headers: providerConfig?.headers ?? null } }
      : {}),
  };
}

/**
 * `uri` 产出 —— **与 `LocalProvider.resolveUrl()` 逐字同源**：
 *   `pathToFileURL(absOf(rootPath, relPath)).href`（`scanner/provider.ts:283-285`）。
 *
 * ★ `absOf` **就是** `LocalProvider.resolveUrl` 内部调用的那个导出函数 —— 不是另建解析体系（`IPC-1`）。
 * ⛔ 本层**不解释** `rel_path` 结构、**不校验**扩展名、**不拼接**额外段。
 *
 * ★ `undefined`/异常 ⇒ 返回空串（**不抛**）：未知来源只降级、不阻塞（`IPC-6`）。
 */
function safeLocalUri(rootPath: string, relPath: string): string {
  try {
    return pathToFileURL(absOf(rootPath, relPath)).href;
  } catch {
    return '';
  }
}

/**
 * 把编排失败翻译为**契约错误码**（`§1.3`）。
 *
 * ★★ 只有「产不出 `PlayableLocation`」这一类复用既有 **`not_found`**（`E-4`）——
 *   ⛔ 不新增第三个播放码（`E-1`）。
 *   `bad_work_id` 是**入参形态**问题 ⇒ `validation_failed`（既有码）。
 */
export function failureCode(f: ResolveFailure): 'not_found' | 'validation_failed' | 'source_unreachable' {
  if (f.reason === 'bad_work_id') return 'validation_failed';
  if (f.reason === 'credentials_unavailable') return 'source_unreachable';
  return 'not_found';
}
