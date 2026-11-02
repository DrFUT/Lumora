/**
 * Service · **TMDB API Key 解析**（1.0 · G-A）
 *
 * ★ 盘点结论（⛔ 不粉饰现状）：
 *   `service/tmdb_client.ts` 的 `TmdbConfig.apiKey` 只写了「由调用方注入」，
 *   但**全仓没有任何产品侧解析实现** —— 即「安全入口」此前只是**注释里的意图**。
 *   本文件补上这层，使 G-A 的调用链能真正拿到 Key。
 *
 * ★★ 为什么**复用** `source_credentials.ts`（⛔ 不新建第二套读取机制）：
 *   `source_credentials.ts` 已建立项目**唯一**的凭据入口（`LUMORA_SECRET_FILE`
 *   ＋ 默认关闭的环境变量通道）。再建一套 ⇒ 两个入口、两份纪律、双倍泄露面。
 *   ⇒ TMDB 的**单个密钥**复用到凭据仓条目的 `password` 槽位承载：
 *
 *     { "mycinema:tmdb": { "username": "tmdb", "password": "<API Key>" } }
 *
 *   ⚠ `password` 槽位在这里语义是「秘密值」，⛔ 不是「WebDAV 密码」——
 *      读法统一，含义由 `TMDB_SECRET_REF` 这一**保留 ref** 界定。
 *
 * ★★ 安全纪律（与 `source_credentials.ts` 五项**逐条同型**，⛔ 不可协商）：
 *   ① **Key 不入库**：只**取**不**存**，DB 里永远没有 TMDB Key。
 *   ② **不落日志**：本文件不 `console.*`、不 `process.stdout.write`。
 *      ⚠ 尤其因为 `tmdb_client.ts:123` 明确警告：请求 URL **带 `api_key` 查询参数**
 *        ⇒ 任何把 `url` 原样打印的行为都会泄露 Key（本文件从不接触 URL）。
 *   ③ **不进错误消息**：失败只返回 `null`，⛔ 不把 Key 拼进异常/返回值摘要。
 *   ④ **默认不读环境变量**（子进程继承风险）⇒ 需 `LUMORA_SECRET_ALLOW_ENV=1`。
 *   ⑤ **最小暴露面**：解析失败一律 `null`（⛔ 不抛、⛔ 不猜、⛔ 不回退空 Key）。
 *
 * ⛔ 本文件不 import `tmdb_client.ts`（避免循环且保持零耦合），只产出**纯配置数据**。
 */

import { resolveCredential } from './source_credentials.ts';
import { readStoredSourceCredential } from './source_secret_store.ts';
import { CloudTmdbProvider } from './tmdb_cloud_provider.ts';
import { TmdbClient, UnavailableTmdbProvider, type TmdbConfig, type TmdbProvider } from './tmdb_client.ts';

/**
 * ★ 保留 ref：凭据仓里代表「TMDB API Key」的固定键名。
 *   ⛔ 不得挪作他用（避免与 `mycinema:source:*` 语义混淆）。
 */
export const TMDB_SECRET_REF = 'mycinema:tmdb';
/** Reserved DPAPI ref for a future Cloud login/session flow. It is distinct from TMDB_API_KEY. */
export const CLOUD_SESSION_SECRET_REF = 'mycinema:cloud:session';

/**
 * 解析 TMDB API Key。
 *
 * @returns 命中返回非空 Key；**未配置 / 未命中 / 畸形一律 `null`**（⛔ 不抛）
 *
 * ⚠ `null` 与「Key 无效」是**两件事**：
 *    `null` = 拿不到 Key（上层应**降级**：不请求、不改状态）；
 *    拿到了但 401 = Key 无效（`tmdb_client.ts` 的 `TmdbError{kind:'http_error'}`）。
 */
export function resolveTmdbApiKey(): string | null {
  const cred = resolveCredential(TMDB_SECRET_REF);
  if (!cred) return null;
  const key = cred.password.trim();
  /* ⛔ 空串 ⇒ 视为未配置（⛔ 不回退空 Key 去发无意义请求） */
  return key.length > 0 ? key : null;
}

/**
 * ★ 组装 `TmdbConfig`（G-A 调用链的**唯一产品入口**）。
 *
 * @param overrides 非敏感覆盖项（如 `language` / `timeoutMs` / `fetchImpl`）。
 *                  ⛔ **不接受** `apiKey` 覆盖（Key 只能来自凭据仓，防止调用方硬编码）。
 * @returns 有 Key ⇒ 完整配置；**无 Key ⇒ `null`**（上层降级，⛔ 不抛）
 */
export function resolveTmdbConfig(
  overrides: Omit<TmdbConfig, 'apiKey'> = {},
): TmdbConfig | null {
  const apiKey = resolveTmdbApiKey();
  if (!apiKey) return null;
  return { ...overrides, apiKey };
}

export type TmdbProviderMode = 'local' | 'cloud';

/** Cloud is opt-in. Local TMDB remains the default for existing installations. */
export function tmdbProviderMode(): TmdbProviderMode {
  return process.env.LUMORA_TMDB_PROVIDER?.trim().toLowerCase() === 'cloud' ? 'cloud' : 'local';
}

function resolveCloudAccessToken(): string | undefined {
  const credential = readStoredSourceCredential(CLOUD_SESSION_SECRET_REF);
  const token = credential?.password.trim();
  return token ? token : undefined;
}

/** Resolve the selected provider without exposing either local or Cloud secrets. */
export function resolveTmdbProvider(overrides: Pick<TmdbConfig, 'timeoutMs' | 'fetchImpl'> = {}): TmdbProvider {
  if (tmdbProviderMode() === 'cloud') {
    const baseUrl = process.env.LUMORA_TMDB_CLOUD_URL?.trim();
    if (!baseUrl) return new UnavailableTmdbProvider('cloud');
    return new CloudTmdbProvider({ baseUrl, timeoutMs: overrides.timeoutMs, fetchImpl: overrides.fetchImpl, accessToken: resolveCloudAccessToken() });
  }
  const config = resolveTmdbConfig(overrides);
  return config ? new TmdbClient(config) : new UnavailableTmdbProvider('local');
}
