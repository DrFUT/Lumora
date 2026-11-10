/**
 * 结构化日志 + 脱敏。
 *
 * 设计约束（这三条是硬要求，任何改动都不得破坏）：
 *  1) 永不抛异常 —— 日志是旁路，不能让它把请求打挂或把进程打挂；
 *  2) 永不落明文秘密 —— 密码 / token / cookie / 授权头 / 邮箱一律不得出现在输出里；
 *  3) 结构化 —— 输出单行 JSON，systemd journal 可直接 grep 字段。
 */

/** 键名命中即整值替换。注意不要收录 `code`、`key` 这类通用词，否则会误伤 `error.code`。 */
const SECRET_KEY = /pass(?:word|phrase)|secret|token|api[_-]?key|authorization|cookie|credential|private[_-]?key/i;

/** 邮箱：日志里一律打码，避免把用户身份写进日志文件。 */
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}/g;

/** `Bearer xxx` / `Basic xxx` 这类凭据。 */
const BEARER_RE = /\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi;

/** 长随机串（base64url / hex）。判定见 looksOpaque。 */
const OPAQUE_RE = /[A-Za-z0-9_-]{32,}/g;

/**
 * 判断一段长字符串是否「像凭据」。
 *
 * 这条规则必须保守：一旦误报，就会把校验值、步骤名、标识符一起吃进 [REDACTED]，
 * 日志当场失去诊断价值（这个坑真实踩过：64 位 hex 的 sha256 和
 * snake_case 的步骤名都被吞过）。因此只在高熵特征齐全时才判定为凭据：
 *   长度 ≥32 + 同时含大写/小写/数字 + 不含下划线（排除 snake_case 标识符）
 *
 * 已知取舍：全大写随机串（如 base32 形式的 TOTP 密钥）不会命中本条规则。
 * 这类值依赖调用方用语义化键名（secret/token/...）传入，走键名脱敏。
 */
const looksOpaque = (text) => text.length >= 32 && !text.includes('_')
  && /[A-Z]/.test(text) && /[a-z]/.test(text) && /[0-9]/.test(text);

const MAX_STRING = 1024;
const MAX_DEPTH = 6;
const MAX_ITEMS = 50;

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };

/**
 * 对单个字符串做脱敏 + 截断。
 * 顺序有意义：先抹掉邮箱和 Bearer 头，再处理长随机串。
 */
export function redactString(input) {
  if (typeof input !== 'string') return input;
  const masked = input
    .replace(EMAIL_RE, '[EMAIL]')
    .replace(BEARER_RE, (_match, scheme) => `${scheme} [REDACTED]`)
    .replace(OPAQUE_RE, (match) => (looksOpaque(match) ? '[REDACTED]' : match));
  return masked.length > MAX_STRING ? `${masked.slice(0, MAX_STRING)}…[+${masked.length - MAX_STRING}]` : masked;
}

/**
 * 深拷贝 + 脱敏。可安全处理循环引用、BigInt、Map/Set、抛异常的 getter、Error 实例。
 */
export function redact(value, depth = 0, seen = new WeakSet()) {
  if (value === null) return null;
  const type = typeof value;
  if (type === 'string') return redactString(value);
  if (type === 'number') return Number.isFinite(value) ? value : String(value);
  if (type === 'boolean') return value;
  if (type === 'undefined') return '[undefined]';
  if (type === 'bigint') return `${value}n`;
  if (type === 'symbol') return String(value);
  if (type === 'function') return '[Function]';
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(String(value.message)),
      code: value.code ?? null,
      status: value.status ?? null,
    };
  }
  if (depth >= MAX_DEPTH) return '[MaxDepth]';
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.slice(0, MAX_ITEMS).map((item) => redact(item, depth + 1, seen));
    if (value instanceof Map) {
      const out = {};
      let count = 0;
      for (const [key, item] of value) {
        if (count >= MAX_ITEMS) break;
        count += 1;
        out[String(key)] = SECRET_KEY.test(String(key)) ? '[REDACTED]' : redact(item, depth + 1, seen);
      }
      return out;
    }
    if (value instanceof Set) return [...value].slice(0, MAX_ITEMS).map((item) => redact(item, depth + 1, seen));
    const out = {};
    let count = 0;
    for (const key of Object.keys(value)) {
      if (count >= MAX_ITEMS) { out['…'] = '[truncated]'; break; }
      count += 1;
      if (SECRET_KEY.test(key)) { out[key] = '[REDACTED]'; continue; }
      let item;
      try { item = value[key]; } catch { out[key] = '[Unreadable]'; continue; }
      out[key] = redact(item, depth + 1, seen);
    }
    return out;
  } catch {
    return '[Unserializable]';
  } finally {
    seen.delete(value);
  }
}

/** 序列化兜底：即使字段里混入了无法序列化的东西，也要产出一行可读日志。 */
function serialize(record) {
  try {
    return JSON.stringify(record);
  } catch {
    return JSON.stringify({ ts: record.ts, level: record.level, msg: record.msg, fields: '[Unserializable]' });
  }
}

/**
 * @param {string} level 阈值：error | warn | info | debug
 * @param {{error?:Function, warn?:Function, log?:Function}} [sink]
 *        不传则写 stdout/stderr（每行一条 JSON）；传入则沿用旧的「传字符串」契约。
 */
export function createLogger(level = 'info', sink) {
  const threshold = LEVELS[level] ?? LEVELS.info;
  const write = (kind, text) => {
    if (sink) {
      const method = sink[kind === 'error' ? 'error' : kind === 'warn' ? 'warn' : 'log'];
      if (typeof method === 'function') method.call(sink, text);
      return;
    }
    (kind === 'error' ? process.stderr : process.stdout).write(`${text}\n`);
  };
  return function log(kind, message, fields = {}) {
    try {
      if ((LEVELS[kind] ?? LEVELS.info) > threshold) return;
      const safe = redact(fields);
      const record = safe && typeof safe === 'object' && !Array.isArray(safe) ? { ...safe } : { fields: safe };
      // 系统字段最后写入，防止被业务字段覆盖
      record.ts = new Date().toISOString();
      record.level = kind;
      record.msg = redactString(String(message));
      write(kind, serialize(record));
    } catch {
      /* 日志失败绝不影响调用方 */
    }
  };
}
