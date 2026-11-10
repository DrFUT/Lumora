import { resolve } from 'node:path';

const environments = new Set(['development', 'test', 'production']);
const logLevels = new Set(['error', 'warn', 'info', 'debug']);
const intEnv = (name, fallback, min, max) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  if (!/^\d+$/.test(value)) throw new Error(`invalid configuration: ${name}`);
  const parsed = Number(value);
  if (parsed < min || parsed > max) throw new Error(`invalid configuration: ${name}`);
  return parsed;
};

export function loadConfig(overrides = {}) {
  const environment = overrides.environment ?? process.env.CLOUD_ENV ?? 'development';
  if (!environments.has(environment)) throw new Error('invalid configuration: CLOUD_ENV');
  const mailboxValue = overrides.localMailboxEnabled ?? process.env.CLOUD_LOCAL_MAILBOX ?? 'false';
  if (mailboxValue !== true && mailboxValue !== false && mailboxValue !== 'true' && mailboxValue !== 'false') {
    throw new Error('invalid configuration: CLOUD_LOCAL_MAILBOX must be true or false');
  }
  const localMailboxEnabled = mailboxValue === true || mailboxValue === 'true';
  if (localMailboxEnabled && environment !== 'development') {
    throw new Error('invalid configuration: CLOUD_LOCAL_MAILBOX is available only in development');
  }
  const dbPath = overrides.dbPath ?? process.env.CLOUD_DB_PATH ?? resolve('.runtime', `cloud-${environment}.sqlite`);
  const explicitDbPath = overrides.dbPath ?? process.env.CLOUD_DB_PATH;
  if (environment === 'production' && !explicitDbPath) throw new Error('invalid configuration: production database path must be explicit');
  if (environment === 'production' && (dbPath === ':memory:' || dbPath.startsWith('file::memory:'))) throw new Error('invalid configuration: production database path must be a persistent file');
  if (environment === 'production' && (dbPath.includes('development') || dbPath.includes('test'))) throw new Error('invalid configuration: production database path must be explicit');
  if (environment === 'production' && process.env.CLOUD_TLS_TERMINATED !== 'true') throw new Error('invalid configuration: production requires TLS termination');
  // 游标签名密钥：只校验强度与存在性，**不把密钥或其派生物放进 cfg**
  // （createApp 会把 config 返回给调用方，放进去等于扩散泄露面）
  // 空字符串/纯空白视为「未配置」：环境文件里 `CLOUD_CURSOR_SECRET=` 这种行必须等价于缺失，
  // 否则会误报「太短」而掩盖真正的问题。
  const rawCursorSecret = overrides.cursorSecret ?? process.env.CLOUD_CURSOR_SECRET ?? null;
  const cursorSecret = typeof rawCursorSecret === 'string' && rawCursorSecret.trim() === '' ? null : rawCursorSecret;
  if (cursorSecret != null && (typeof cursorSecret !== 'string' || cursorSecret.length < 32)) {
    throw new Error('invalid configuration: CLOUD_CURSOR_SECRET must be at least 32 characters');
  }
  if (environment === 'production' && !cursorSecret) {
    throw new Error('invalid configuration: CLOUD_CURSOR_SECRET is required in production');
  }
  const cfg = {
    environment, host: overrides.host ?? process.env.CLOUD_HOST ?? '127.0.0.1',
    port: overrides.port ?? intEnv('CLOUD_PORT', 8787, 1, 65535), dbPath,
    logLevel: overrides.logLevel ?? process.env.CLOUD_LOG_LEVEL ?? 'info',
    localMailboxEnabled,
    // 只暴露「密钥从哪来」，供启动日志记录；绝不暴露密钥本身
    cursorKeySource: cursorSecret ? 'env' : 'ephemeral',
    sessionTtlSec: overrides.sessionTtlSec ?? intEnv('CLOUD_SESSION_TTL_SEC', 604800, 300, 2592000),
    maxBodyBytes: overrides.maxBodyBytes ?? intEnv('CLOUD_MAX_BODY_BYTES', 65536, 1024, 1048576),
    tmdb: {
      apiKey: overrides.tmdb?.apiKey ?? process.env.TMDB_API_KEY ?? '',
      apiBase: overrides.tmdb?.apiBase ?? process.env.TMDB_API_BASE ?? 'https://api.themoviedb.org/3',
      timeoutMs: overrides.tmdb?.timeoutMs ?? intEnv('TMDB_TIMEOUT_MS', 2500, 100, 10000),
      cacheTtlMs: (overrides.tmdb?.cacheTtlSec ?? intEnv('TMDB_CACHE_TTL_SEC', 60, 1, 3600)) * 1000,
      cacheMaxEntries: overrides.tmdb?.cacheMaxEntries ?? intEnv('TMDB_CACHE_MAX_ENTRIES', 128, 1, 10000),
      maxResponseBytes: overrides.tmdb?.maxResponseBytes ?? intEnv('TMDB_MAX_RESPONSE_BYTES', 1048576, 1024, 10485760),
      rateLimit: overrides.tmdb?.rateLimit ?? intEnv('TMDB_RATE_LIMIT', 30, 1, 1000),
      budget: overrides.tmdb?.budget ?? intEnv('TMDB_BUDGET', 500, 1, 100000),
      // 'system' = 用系统 DNS（默认）；'doh' = 走 DoH 解析后钉 IP 直连（应对 DNS 污染）
      resolveMode: overrides.tmdb?.resolveMode ?? process.env.TMDB_RESOLVE_MODE ?? 'system',
      dohEndpoints: process.env.TMDB_DOH_ENDPOINTS ?? '',
    },
    // 邮件：production 必须配置真实 SMTP（启动闸门），否则注册/找回会必然 500
    // ⚠ 口令**不进入 cfg**（createApp 会把 config 返回给调用方）；适配器在运行期自取 env
    smtp: {
      host: process.env.CLOUD_SMTP_HOST ?? '',
      port: intEnv('CLOUD_SMTP_PORT', 587, 1, 65535),
      user: process.env.CLOUD_SMTP_USER ?? '',
      from: process.env.CLOUD_SMTP_FROM ?? '',
      secure: process.env.CLOUD_SMTP_SECURE === 'true',
      hasPassword: Boolean(process.env.CLOUD_SMTP_PASSWORD),
      configured: Boolean(process.env.CLOUD_SMTP_HOST && process.env.CLOUD_SMTP_FROM),
    },
    ops: {
      backupDir: process.env.CLOUD_BACKUP_DIR ?? '/var/backups/lumora-cloud',
      backupKeep: intEnv('CLOUD_BACKUP_KEEP', 14, 1, 365),
      minFreeMb: intEnv('CLOUD_MIN_FREE_MB', 2048, 64, 1048576),
      maxDbMb: intEnv('CLOUD_MAX_DB_MB', 2048, 1, 1048576),
      dataDir: process.env.CLOUD_DATA_DIR ?? '/var/lib/lumora-cloud',
    },
    // 保留策略：单位在配置里是「天」，传给清理逻辑时换算成毫秒
    retention: {
      sessionsMs: (overrides.retention?.sessionsDays ?? intEnv('CLOUD_RETENTION_SESSIONS_DAYS', 30, 1, 3650)) * 86400000,
      emailActionsMs: (overrides.retention?.emailActionsDays ?? intEnv('CLOUD_RETENTION_EMAIL_ACTIONS_DAYS', 7, 1, 3650)) * 86400000,
      syncChangesMs: (overrides.retention?.syncChangesDays ?? intEnv('CLOUD_RETENTION_SYNC_CHANGES_DAYS', 30, 1, 3650)) * 86400000,
      idempotencyKeysMs: (overrides.retention?.idempotencyKeysDays ?? intEnv('CLOUD_RETENTION_IDEMPOTENCY_DAYS', 7, 1, 3650)) * 86400000,
    },
  };
  if (cfg.localMailboxEnabled && cfg.host !== '127.0.0.1') {
    throw new Error('invalid configuration: CLOUD_LOCAL_MAILBOX requires CLOUD_HOST=127.0.0.1');
  }
  if (!logLevels.has(cfg.logLevel)) throw new Error('invalid configuration: CLOUD_LOG_LEVEL');
  if (environment === 'production' && !overrides.host && !process.env.CLOUD_HOST) throw new Error('invalid configuration: production host must be explicit');
  let tmdbBase; try { tmdbBase = new URL(cfg.tmdb.apiBase); } catch { throw new Error('invalid configuration: TMDB_API_BASE'); }
  if (tmdbBase.protocol !== 'https:' || tmdbBase.hostname !== 'api.themoviedb.org' || tmdbBase.username || tmdbBase.password || tmdbBase.port) throw new Error('invalid configuration: TMDB_API_BASE must be the fixed TMDB API host');
  if (!['system', 'doh'].includes(cfg.tmdb.resolveMode)) throw new Error('invalid configuration: TMDB_RESOLVE_MODE must be system or doh');
  // production 闸门：邮件是注册/找回的唯一通道，没有真实投递能力就不允许声称可上线
  if (environment === 'production' && !cfg.smtp.configured) throw new Error('invalid configuration: production requires CLOUD_SMTP_HOST and CLOUD_SMTP_FROM');
  if (environment === 'production' && cfg.smtp.user && !cfg.smtp.hasPassword) throw new Error('invalid configuration: CLOUD_SMTP_PASSWORD is required when CLOUD_SMTP_USER is set');
  return cfg;
}
