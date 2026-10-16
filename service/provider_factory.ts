/**
 * MyCinema · **StorageProvider 工厂**（`U-5` = `5-B` · 媒体入口第一批 · S-1 产物）
 *
 * ★★ 为什么要有这个文件（授权 `docs/MEDIA_ENTRY_SCOPE_AUTHORIZATION_V1.md` §2.5 / §8.1）：
 *   `providerFor()` 原本**私有定义**在 `service/playback_location.ts`（基线 `:93-96`）内。
 *   媒体入口第一批要形成 `source/library → scan → media_file → work` 真实闭环，
 *   **扫描入口同样需要按 `source.kind` 选择 Provider** ⇒ 若继续留在播放域文件里，
 *   扫描域就要反向 import 播放域（**分层倒挂**）。
 *   ⇒ 裁决 `5-B`：**新建本文件，把工厂实体搬入并导出**；播放域改为**引用**（`PF-1`/`PF-2`）。
 *
 * ★ 分层位置：
 *   `service/scan_entry.ts`（S-3） ┐
 *   `service/playback_location.ts` ┴→ **本文件** → `scanner/provider.ts`
 *
 * ★★★ 迁移的**语义零改动**约束（授权 `B-1` / `PF-1`）：
 *   - 函数体**逐字照搬**（`if (kind === 'local') … return null;`）
 *   - ⛔ 不改变签名、返回值、降级语义
 *   - ⛔ `service/playback_location.ts` 的 `resolvePlayableLocation()` 行为**零改动**
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ★★★ 一期约束（**历史**授权 `M-1`/`M-2`/`M-3`，⛔ 不删改、保留为历史记录）：
 *   ⛔ 一期**不产出** `webdav` / `openlist` / `smb` Provider（一律返回 `null`）。
 *
 * ★★★ 1.0 **补充授权 · G-B**（HY4 2026-10-10 裁定 A.2 正式批准 · 契约升级 ⛔ 非推翻）：
 *   ① **范围**：一期 `M-1` 的「local-only」 ⇒ 1.0 范围内放宽为 **`local` + `WebDAV`**。
 *      仅新增 `webdav` **分派分支**，⛔ 不新增 Provider 实现（沿用既有 `WebDavProvider`）。
 *   ② **纪律**：沿用现有源实体（`source.kind` / `source.config`）与既有 `WebDavProvider`
 *      实现；⛔ 不重写 Provider、⛔ 不改 IPC 契约、⛔ 不碰无关 UI。
 *   ③ **凭据**：`secret_ref` 指向凭据管理器键名（**密码不入库**）。
 *      ⚠ 现状：TS 侧与 Rust 侧**均无**凭据解析实现 ⇒ 本接线**不**自行解析凭据，
 *              改由调用方注入 `auth`；缺失则降级 `null`（⛔ 不抛、⛔ 不猜、
 *              ⛔ 不新增任何持久化字段）。
 *   ④ **门禁**：`S2V-7` / `S3V-10` 由「未扩 Provider」升级为
 *      「**验证 local 与 WebDAV 两条分派路径**」（契约升级，⛔ 非绕过/删除断言）。
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { LocalProvider, WebDavProvider } from '../scanner/provider.ts';
import type { StorageProvider } from '../scanner/provider.ts';

/**
 * ★ WebDAV 源的**非敏感**连接参数（1.0 · G-B 最小接线）
 *
 * ⛔ 凭据纪律（对齐 `M-1` 的 `secret_ref` 设计：**密码不入库**）：
 *   - 本接口只是**透传通道**，由上层从凭据管理器取出后注入
 *   - ⛔ 本文件不读凭据、不写凭据、不把凭据拼进错误消息
 *   - ⛔ 不因本接线新增任何持久化字段
 */
export interface ProviderSourceConfig {
  /** 形如 `http://host:8080/dav`，末尾不带 `/` */
  baseUrl?: string | null;
  /** Basic 认证。由调用方注入；⛔ 不落库、⛔ 不进日志 */
  auth?: { username: string; password: string } | null;
  /** 仅用于日志 / 默认档位 / quirk 白名单（如 `'115'`）；⛔ 不改变请求逻辑 */
  driver?: string | null;
  timeoutMs?: number | null;
  headers?: Record<string, string> | null;
}

/**
 * 由 `source.kind` **选择** Provider 实例。
 *
 * ★★ 关键区分（`V-7` 判据的真正含义）：
 *   本函数**确实**读 `source.kind` —— 但这是「**选哪个 Provider**」，
 *   **不是**「把 `source.kind` 抄成 `type`」。`type` 一律由被选中 Provider 的
 *   `locationType()` **自报**（`IPC-2`）。所以本函数**不构成** `V-7` 的违规分支。
 *   ⛔ 严禁改成 `return { uri, type: source.kind }` 之类的直接映射。
 *
 * ★ 分派路径（G-B 契约升级后 · 见文件头「1.0 补充授权」）：
 *   - `local`    ⇒ `LocalProvider`（`IPC-8`，一期内唯一产出路径，**行为未变**）
 *   - `webdav`   ⇒ `WebDavProvider`（1.0 · G-B 新增**分派**；沿用既有实现，⛔ 未重写）
 *                  ⚠ `baseUrl` 缺失 ⇒ 降级 `null`（⛔ 不抛、⛔ 不猜测）
 *   - `openlist` / `smb` / 其它 ⇒ `null`（⛔ G-B **未扩**，维持一期约束）
 *
 * @returns 命中则返回 Provider；未支持返回 `null`（调用方走 `unknown` 降级）
 */
export function providerFor(
  kind: string,
  sourceId: number,
  libraryId: number,
  src: ProviderSourceConfig | null = null,
): StorageProvider | null {
  if (kind === 'local') return new LocalProvider({ sourceId, libraryId });
  if (kind === 'webdav') {
    /* ★ 沿用 `WebDavProvider` 既有实现，⛔ 不重写、⛔ 不改其接口 */
    /* ⚠ `trim()` **必须**先于判空：纯空白字符串（`'   '`）是 truthy，
         若不 trim 就会带着一个非法基址去发请求（URL 解析怪异且报错不可读）。 */
    const baseUrl = (src && src.baseUrl != null)
      ? String(src.baseUrl).trim().replace(/\/+$/, '')
      : '';
    /* ⚠ 基址缺失 ⇒ **降级 null**（调用方走 `unknown`），⛔ 不抛、⛔ 不猜测 */
    if (!baseUrl) return null;
    return new WebDavProvider({
      sourceId: sourceId,
      libraryId: libraryId,
      baseUrl: baseUrl,
      driver: (src && src.driver) ? String(src.driver) : undefined,
      auth: (src && src.auth) ? src.auth : null,
      timeoutMs: (src && typeof src.timeoutMs === 'number') ? src.timeoutMs : undefined,
      headers: (src && src.headers) ? src.headers : undefined,
    });
  }
  return null;
}
