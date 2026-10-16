/**
 * Service · **WebDAV 源凭据与连接参数解析**（1.0 · G-B 第二阶段）
 *
 * ★ 为什么要有这个文件（本轮盘点结论，⛔ 不粉饰现状）：
 *   既有工程里 `source.secret_ref` 与 `source.config` **都只是自由字符串**，
 *   `repository/types.ts:178` / `repository/library.ts:20` 仅有字段与注释
 *   （「密码走 Windows 凭据管理器，这里只存 secret_ref」），
 *   但 **TS 侧与 Rust 侧均无任何解析实现** —— 即"凭据管理器"目前只是**设计意图**。
 *   且 `providerFor()` 的两个真实调用点（`ipc_host.ts:642`、`playback_location.ts:115`）
 *   都**只传 3 个参数**，第 4 个连接参数恒为 `null`
 *   ⇒ WebDAV 在真实调用链中恒降级 `null`（分派层就绪 ≠ 链路打通）。
 *
 *   本文件就是补上这层「`secret_ref` → 凭据」＋「`config` → 连接参数」的最小实现。
 *
 * ★★ 安全纪律（⛔ 不可协商）：
 *   ① **密码不入库**：DB 只存 `secret_ref`（键名），本文件只负责**取**，不负责**存**。
 *   ② **不落日志**：本文件不 `console.*`、不 `process.stdout.write`。
 *   ③ **不进错误消息**：抛出的错误只含 **`secret_ref` 键名**（它本身非秘密），
 *      ⛔ 绝不含 password、绝不含凭据文件路径的完整内容摘要。
 *   ④ **默认不读环境变量**：环境变量会被子进程继承（`library_scan` 会拉起独立
 *      node 侧车进程）⇒ 默认关闭，需显式 `LUMORA_SECRET_ALLOW_ENV=1` 才启用。
 *   ⑤ **最小暴露面**：解析失败一律返回 `null`（⛔ 不抛、⛔ 不猜测、⛔ 不回退到空密码）。
 *
 * ★ 解析顺序（先命中先返回）：
 *   ① 当前 Windows 用户 DPAPI 加密存储。
 *   ② 兼容凭据文件（`LUMORA_SECRET_FILE`）。
 *   ③ 环境变量（仅当 `LUMORA_SECRET_ALLOW_ENV=1`）。
 *
 * ⛔ 本文件不 import 任何 scanner 实现，也不知道 WebDAV 协议
 *    —— 它只产出「连接参数 + 凭据」的**纯数据**，由 `provider_factory` 消费。
 */

import { readFileSync } from 'node:fs';
import { readStoredSourceCredential } from './source_secret_store.ts';
import type { ProviderSourceConfig } from './provider_factory.ts';

/* ------------------------------------------------------------------ 类型 */

/** `source.config`（JSON）里的**非敏感**连接参数 */
export interface SourceConnectionConfig {
  /** 形如 `http://host:8080/dav`。⛔ 缺失 ⇒ 上层降级（不猜测） */
  baseUrl: string | null;
  /** Basic 认证用户名（**非秘密**，可安全入库） */
  username: string | null;
  /** 仅用于日志/默认档位/quirk 白名单（如 `'115'`） */
  driver: string | null;
  timeoutMs: number | null;
  headers: Record<string, string> | null;
}

/** 解析出的凭据。⛔ `password` **只**用于构造 `auth`，不得被序列化/日志化 */
export interface ResolvedCredential {
  username: string | null;
  password: string;
}

/* ------------------------------------------------------------------ 工具 */

/**
 * `secret_ref` → 环境变量后缀。
 * `mycinema:source:7` ⇒ `MYCINEMA_SOURCE_7`
 * ⛔ 只做大写字化与非字母数字折叠，**不做**任何可逆映射（不泄露 ref 内容之外的东西）。
 */
export function sanitizeRefForEnv(ref: string): string {
  return ref.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function strOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

/* --------------------------------------------------------- `config` 解析 */

/**
 * 解析 `source.config`（JSON 文本）⇒ **非敏感**连接参数。
 *
 * ⛔ 容错纪律：任何畸形输入都返回「全 null」，⛔ 不抛。
 *    （`config` 是既有自由字段，历史数据可能不是 JSON。）
 */
export function parseSourceConfig(raw: string | null | undefined): SourceConnectionConfig {
  const empty: SourceConnectionConfig = {
    baseUrl: null, username: null, driver: null, timeoutMs: null, headers: null,
  };
  if (typeof raw !== 'string' || raw.trim() === '') return empty;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return empty;                       // ⛔ 非 JSON ⇒ 视为无配置，不抛
  }
  if (!isPlainObject(parsed)) return empty;

  let timeoutMs: number | null = null;
  if (typeof parsed.timeoutMs === 'number' && Number.isFinite(parsed.timeoutMs) && parsed.timeoutMs > 0) {
    timeoutMs = Math.floor(parsed.timeoutMs);
  }

  let headers: Record<string, string> | null = null;
  if (isPlainObject(parsed.headers)) {
    const h: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed.headers)) {
      if (typeof v === 'string') h[k] = v;
    }
    if (Object.keys(h).length > 0) headers = h;
  }

  return {
    baseUrl: strOrNull(parsed.baseUrl),
    username: strOrNull(parsed.username),
    driver: strOrNull(parsed.driver),
    timeoutMs,
    headers,
  };
}

/* ---------------------------------------------------- `secret_ref` 解析 */

/**
 * 由 `secret_ref` 解析凭据。
 *
 * @returns 命中返回凭据；**未配置/未命中/畸形一律 `null`**（⛔ 不抛）
 *
 * ⚠ 返回 `null` 与"密码错误"是**两件事**：
 *    `null` = 拿不到凭据（应提示"未配置凭据"）；
 *    拿到了但 401 = 认证失败（`scanner/webdav.ts` 的 `DavError{kind:'auth'}`）。
 */
export function resolveCredential(secretRef: string | null | undefined): ResolvedCredential | null {
  if (typeof secretRef !== 'string' || secretRef.trim() === '') return null;
  const ref = secretRef.trim();

  const stored = readStoredSourceCredential(ref);
  if (stored) return stored;

  /* ① 凭据文件（推荐：路径显式指定，权限由部署方管控） */
  const fileCred = readFromFile(ref);
  if (fileCred) return fileCred;

  /* ② 环境变量（默认关闭：会被子进程继承） */
  if (process.env.LUMORA_SECRET_ALLOW_ENV === '1') {
    const envCred = readFromEnv(ref);
    if (envCred) return envCred;
  }

  return null;
}

function readFromFile(ref: string): ResolvedCredential | null {
  const p = process.env.LUMORA_SECRET_FILE;
  if (typeof p !== 'string' || p.trim() === '') return null;
  /* ★ 用同步读：本函数只在**拉起 Provider 前**调用一次，不在热路径 */
  let txt: string;
  try {
    txt = readFileSync(p.trim(), 'utf8');
  } catch {
    return null;                        // ⛔ 读不到 ⇒ 当作未配置，不抛
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(txt);
  } catch {
    return null;                        // ⛔ 非 JSON ⇒ 不当凭据源
  }
  if (!isPlainObject(parsed)) return null;

  const entry = parsed[ref];
  if (!isPlainObject(entry)) return null;
  const password = strOrNull(entry.password);
  if (!password) return null;           // ⛔ 空密码 ⇒ 视为未配置（⛔ 不回退空串）
  return { username: strOrNull(entry.username), password };
}

function readFromEnv(ref: string): ResolvedCredential | null {
  const key = 'LUMORA_SECRET_' + sanitizeRefForEnv(ref);
  const val = process.env[key];
  if (typeof val !== 'string' || val === '') return null;

  /* 支持两种形式：`username:password`（按**首个**冒号切分）／纯 `password` */
  const i = val.indexOf(':');
  if (i > 0) {
    const username = val.slice(0, i);
    const password = val.slice(i + 1);
    if (!password) return null;
    return { username, password };
  }
  return { username: null, password: val };
}

/* ------------------------------------------------------------- 组装出口 */

/**
 * ★ 把 `source` 行的 **`config` + `secret_ref`** 组装成 `providerFor()` 的第 4 参数。
 *
 * 这是本文件的**唯一产品出口**，供 `ipc_host.ts` / `playback_location.ts` 调用，
 * 从而把「分派层就绪」真正接到「真实调用链」上。
 *
 * @param source 只需 `config` 与 `secret_ref` 两个字段（兼容任意 SourceRow 形状）
 */
export function buildProviderSourceConfig(source: {
  config?: string | null;
  secret_ref?: string | null;
}): ProviderSourceConfig | null {
  const conn = parseSourceConfig(source.config);

  const cred = resolveCredential(source.secret_ref);
  /* ★ username 优先级：凭据条目 > `config.username` > 无
     （凭据条目里的 username 与 password 同源，更可信） */
  const username = (cred && cred.username) || conn.username || null;
  const auth = (cred && username)
    ? { username, password: cred.password }
    : null;

  return {
    baseUrl: conn.baseUrl,
    auth,
    driver: conn.driver,
    timeoutMs: conn.timeoutMs,
    headers: conn.headers,
  };
}
