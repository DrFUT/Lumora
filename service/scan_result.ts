/**
 * Service · `ScanResult` **投影层**（媒体入口第一批 · `S-3`）
 *
 * 分层位置：
 *   UI → IPC Bridge → `service/ipc_host.ts`（命令入口）→ `service/scan_service.ts`（扫描编排）
 *     → **本文件（投影）** → `ScanResult`（契约 §4.2 DTO）
 *
 * ★★ 本文件**只做投影，不做任何业务规则**（授权 §17.7 白名单 #5）：
 *   - ✅ 把 `ScanServiceResult`（内部形态，含 `outcome` / `shortCircuit` / …）
 *     摊平成契约 §4.2 的 `ScanResult`（**扁平、可序列化**）
 *   - ⛔ 不做校验（在 `ipc_host.ts` 的 `library_scan` 分支里）
 *   - ⛔ 不碰 `db`、不碰 Provider、不碰 `dir_cache`
 *   - ⛔ 不新增 / 不改写契约字段
 *
 * ★★★ 六项裁决在本文件的落点（授权 §17，⛔ 不可再议）：
 *   - `Q-S3-2` = **Y-1**：⛔ **不投影 `durationMs`**（契约 `:302-313` 未列 ⇒ 补字段即改契约）
 *   - `Q-S3-2` 同源：⛔ **不投影 `failures`**（含绝对路径，且 `PR-*`／`C-4` 精神 = **最小投影**）
 *   - `Q-S3-3` = **Z-1**：⛔ 不传 `fingerprint` ⇒ 本文件**原样透传**（上游为 `null` 时即 `null`）
 *   - `Q-S3-6` = **P-1**：⛔ 不开 `match` ⇒ `matched` / `needsReview` 上游通常无值，
 *     按契约「可选字段」缺省为 **`0`**（含义真实：**本轮归并了 0 个 / 进待确认 0 个**，⛔ 不臆造）
 *   - `Q-S3-1` = **X-1**：`dirsCached` / `dirsReplayed` 由 `scanLibrary()` **自然产出**，
 *     本文件**只读取**，⛔ 不新增任何 `dir_cache` 读写逻辑
 *   - `Q-S3-4` = **`C2-A`**：one-shot 同步模型 ⇒ 一次调用产出**终态**，⛔ 无中间态 / 无 job
 *
 * ⛔ 本文件不在 `MK-6` 守恒律范围内（`MK-6` 只锁 `service/scan_service.ts`）。
 */

import type { ScanServiceResult } from './scan_service.ts';
import type { ProbeMode } from '../scanner/types.ts';
import type { RangeCapability } from '../repository/types.ts';

/* ------------------------------------------------------------------ DTO（契约 §4.2） */

/**
 * 契约 §4.2 `library_scan` 的 Response 载荷 `{ result: ScanResult }`。
 *
 * ★★ 键集 == 契约 `:302-313` **穷举**（**16 键，不多不少**）：
 *   多一个 = 改契约（`Q-S3-2` 已明令禁止）；少一个 = 违反契约。
 */
export interface ScanResult {
  libraryId: number;
  scanned: number;
  created: number;
  updated: number;
  unchanged: number;
  relinked: number;
  missing: number;
  /**
   * ★ `true` ⇒ `missing` 恒 0，含义是「**跳过缺失判定**」而**不是**「没有缺失」。
   *   上游 `ScanOutcome.partial` 为可选 ⇒ 缺省 **`false`**（契约 `boolean?`）。
   */
  partial: boolean;
  /** 未枚举成功的目录（相对库根）。上游可选 ⇒ 缺省 `[]` */
  failedDirs: string[];
  /** ★ `Q-S3-6` = `P-1`：一期不开归并 ⇒ 缺省 `0` */
  matched: number;
  /** ★ `Q-S3-6` = `P-1`：一期不开归并 ⇒ 缺省 `0` */
  needsReview: number;
  /** ★ `Q-S3-3` = `Z-1`：本批**不传**指纹 ⇒ 恒 `null` */
  fingerprint: 'first' | 'same' | 'changed' | null;
  /** 本轮写入 `dir_cache` 的目录数（`X-1`：既有行为，本文件只读取） */
  dirsCached: number;
  /** 本轮短路命中的目录数（`X-1`：既有行为，本文件只读取） */
  dirsReplayed: number;
  /** 本轮生效的探测档位 */
  probeMode: ProbeMode;
  /** 本轮实测 Range 能力（`null` = 本源无检测入口，如本地盘） */
  rangeCapability: RangeCapability | null;
}

/** ★ 契约键集（`S3V-8` 断言用）—— 与上面的 `interface` **必须逐字一致**。 */
export const SCAN_RESULT_KEYS: readonly (keyof ScanResult)[] = [
  'libraryId',
  'scanned',
  'created',
  'updated',
  'unchanged',
  'relinked',
  'missing',
  'partial',
  'failedDirs',
  'matched',
  'needsReview',
  'fingerprint',
  'dirsCached',
  'dirsReplayed',
  'probeMode',
  'rangeCapability',
];

/* ------------------------------------------------------------------ 投影 */

/**
 * `ScanServiceResult` → `ScanResult`。
 *
 * ★ 纯函数：不读库、不写库、无副作用；同输入恒同输出（便于验收断言）。
 *
 * @param r `scanLibrary()` 的返回值
 * @returns 契约形状的 `ScanResult`（键集 == `SCAN_RESULT_KEYS`）
 */
export function toScanResult(r: ScanServiceResult): ScanResult {
  const o = r.outcome;
  return {
    libraryId: o.libraryId,
    scanned: o.scanned,
    created: o.created,
    updated: o.updated,
    unchanged: o.unchanged,
    relinked: o.relinked,
    missing: o.missing,

    /* ★ 可选 → 缺省：`partial=false` / `failedDirs=[]`（⛔ 不得省键，否则键集不等） */
    partial: o.partial ?? false,
    failedDirs: [...(o.failedDirs ?? [])],

    /* ★ `P-1`：不开归并 ⇒ 上游通常无值 ⇒ 缺省 `0`（含义真实：本轮 0 个） */
    matched: o.matched ?? 0,
    needsReview: o.needsReview ?? 0,

    /* ★ `Z-1`：不传指纹 ⇒ 上游恒 `null`；本文件**原样透传**，⛔ 不计算、不比对 */
    fingerprint: r.fingerprint,

    /* ★ `X-1`：既有缓存行为的**计数**，本文件只读取 */
    dirsCached: r.dirsCached,
    dirsReplayed: r.dirsReplayed,

    probeMode: r.probeMode,
    rangeCapability: r.rangeCapability ?? null,

    /* ⛔ `durationMs` 不投影（`Y-1`：契约未列 ⇒ 投影即改契约）
       ⛔ `failures`   不投影（含绝对路径；`C-4` 精神 = 最小投影）
       ⛔ `shortCircuit` 不投影（内部开关，非契约字段）
       ⛔ `outcome` 嵌套结构不投影（契约要的是**扁平** DTO） */
  };
}
