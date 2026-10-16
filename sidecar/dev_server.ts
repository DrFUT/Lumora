/**
 * Lumora · **Dev Sidecar**（`P10 · Tauri Migration · T2.1`，依据 ADR-0024 §2 / §5）
 *
 * 定位：**仅开发环境**的 Node 数据通道 ——
 *
 *   UI（bridge http transport）
 *         ↓  POST /ipc  `{ cmd, args }`
 *   本文件（命令分发，零业务逻辑）
 *         ↓
 *   service/adapter.ts（L5，唯一数据出口）
 *         ↓
 *   Database
 *
 * ★ 硬边界（勿越界）：
 *   - **只读**：只实现 `ipc-contract.md` §4.1 的读命令；§4.2 写命令一律不接（T5）。
 *   - **不新增命令**：命令面 = 契约既有命令，一对一转发 adapter 出口。
 *   - **不配 `externalBin`**、不进打包产物（Q-24-2，禁止重新讨论）。
 *   - **零 npm 依赖**：只用 `node:http`（项目 prototype 之外的代码同样不引第三方包）。
 *   - **DB 路径由启动方解析后经 `--db` 传入**（Q-24-7：禁止硬编码；
 *     正式目录 = `<app_data_dir>/Lumora/lumora.db`，由 Tauri 侧解析，本文件不算路径）。
 *   - palette 未注入 → `UiWork.palette = null` → UI 走程序化底图兜底（契约 §2.2 允许）。
 *
 * 信封（与 `bridge/ipc-bridge.js` 的 http transport 严格互逆）：
 *   成功 `{ ok: true, data }`；失败 `{ ok: false, error: AppError }`（契约 §1.3，7 码）。
 *
 * 运行（dev）：
 *   node --experimental-strip-types --experimental-sqlite sidecar/dev_server.ts \
 *     --port 1444 --db "<app_data_dir>/Lumora/lumora.db"
 */

import http from 'node:http';

import * as A from '../service/adapter.ts';

/** adapter 层的 db 形状（不直接 import repository —— 保持与 adapter 同一入参口径） */
type Db = Parameters<typeof A.channelData>[0];

/* ---------------------------------------------------------------- 1. 常量 */

/** 契约 §1.3 的 7 个错误码。不得增删（B-2：db/sidecar 异常暂落 internal）。 */
const ERROR_CODES = [
  'not_found', 'invalid_id', 'validation_failed',
  'source_unreachable', 'conflict', 'busy', 'internal',
] as const;

type ErrorCode = (typeof ERROR_CODES)[number];

/** 契约 §2.1 `WorkKind`（取自 schema CHECK 约束）。 */
const WORK_KINDS = [
  'movie', 'series', 'documentary', 'anime', 'variety', 'homevideo', 'other',
] as const;

const MAX_BODY_BYTES = 1_000_000;

/* -------------------------------------------------------------- 2. AppError */

function appError(code: ErrorCode, message: string, detail?: unknown): Error {
  const err = new Error(message) as Error & { code?: string; detail?: unknown; isAppError?: boolean };
  err.name = 'SidecarError';
  err.code = ERROR_CODES.indexOf(code as never) >= 0 ? code : 'internal';
  err.message = message;
  if (detail !== undefined) err.detail = detail;
  err.isAppError = true;
  return err;
}

function isAppError(value: unknown): value is Error & { code: ErrorCode; detail?: unknown } {
  return (
    !!value && typeof value === 'object' &&
    typeof (value as { code?: unknown }).code === 'string' &&
    ERROR_CODES.indexOf((value as { code: ErrorCode }).code) >= 0
  );
}

/* -------------------------------------------------------------- 3. 参数校验 */

function needObject(args: unknown): Record<string, unknown> {
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    throw appError('validation_failed', 'args must be an object', { args });
  }
  return args as Record<string, unknown>;
}

function needBool(args: Record<string, unknown>, key: string): boolean {
  const v = args[key];
  if (typeof v !== 'boolean') {
    throw appError('validation_failed', `${key} must be boolean`, { value: v });
  }
  return v;
}

function needString(args: Record<string, unknown>, key: string): string {
  const v = args[key];
  if (typeof v !== 'string' || v.length === 0) {
    throw appError('validation_failed', `${key} must be a non-empty string`, { value: v });
  }
  return v;
}

/** 契约单实体 id：`collection:{n}` / `section:{n}` / `album:{n}` 或裸数字；其余 → `invalid_id`。 */
const ENTITY_PREFIXES = ['collection', 'section', 'album'] as const;

function needEntityId(args: Record<string, unknown>, key: string): string {
  const v = needString(args, key);
  const bare = /^\d+$/.test(v);
  const prefixed = A.parseWorkId(v);
  const ok = bare || (prefixed !== null && (ENTITY_PREFIXES as readonly string[]).includes(prefixed.kind));
  if (!ok) throw appError('invalid_id', 'malformed entity id', { id: v });
  return v;
}

function needWorkId(args: Record<string, unknown>, key: string): string {
  const v = needString(args, key);
  const parsed = A.parseWorkId(v);
  const ok = parsed !== null && (WORK_KINDS as readonly string[]).includes(parsed.kind);
  if (!ok) throw appError('invalid_id', 'malformed work id', { id: v });
  return v;
}

function optLimit(args: Record<string, unknown>): number | undefined {
  const v = args['limit'];
  if (v === undefined) return undefined;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 500) {
    throw appError('validation_failed', 'limit must be an integer in [1, 500]', { value: v });
  }
  return v;
}

/* --------------------------------------------------- 4. 命令面（契约 §4.1 只读） */

/**
 * ⚠ `collection_items` 的 `limit`：契约允许，但 adapter 的聚合层暂不支持截断参数
 *   （截断会破坏 `itemCount` 不变量）。T2.1 接受该参数但**不截断**（当前库量级下无差异），
 *   聚合层支持下推时再接 —— 登记为 T2.1 已知偏差，不属契约违反（Response 形状一致）。
 */
const HANDLERS: Record<string, (db: Db, args: Record<string, unknown>) => unknown> = {
  channel_list(db, args) {
    const visibleOnly = needBool(args, 'visibleOnly');
    return { channels: visibleOnly ? A.visibleChannels(db) : A.managementChannels(db) };
  },

  channel_get(db, args) {
    const id = needString(args, 'id');
    return { channel: A.channel(db, id) };
  },

  channel_data(db, args) {
    const key = needString(args, 'key');
    return { data: A.channelData(db, key) };
  },

  channel_manage_data(db, args) {
    const channelId = needString(args, 'channelId');
    return {
      sections: A.sectionsOfChannel(db, channelId),
      groups: A.sectionGroups(db, channelId),
      uncategorized: A.uncategorizedOf(db, channelId),
    };
  },

  work_scope(db, args) {
    const channelKey = needString(args, 'channelKey');
    return { works: A.scopeWorks(db, channelKey) };
  },

  work_by_kind(db, args) {
    const kind = needString(args, 'kind');
    if ((WORK_KINDS as readonly string[]).indexOf(kind) < 0) {
      throw appError('validation_failed', 'unknown WorkKind', { kind });
    }
    return { works: A.byKind(db, kind) };
  },

  work_hero(db, args) {
    const limit = optLimit(args);
    return { works: A.heroWorks(db, limit ?? 20) };
  },

  work_continue(db, args) {
    const limit = optLimit(args);
    return { works: A.continueWorks(db, limit ?? 20) };
  },

  work_get(db, args) {
    const id = needWorkId(args, 'id');
    const work = A.getWork(db, id);
    return { work: work ?? null };
  },

  work_get_many(db, args) {
    const ids = args['ids'];
    if (!Array.isArray(ids) || ids.some((x) => typeof x !== 'string')) {
      throw appError('validation_failed', 'ids must be a string array', { ids });
    }
    return { works: A.getWorks(db, ids as string[]) };   // ★ 保持入参顺序（裁决 3）
  },

  work_first(db) {
    return { work: A.firstWork(db) };
  },

  collection_get(db, args) {
    const id = needEntityId(args, 'id');
    return { collection: A.collection(db, id) };
  },

  collection_items(db, args) {
    const id = needEntityId(args, 'id');
    optLimit(args);                                       // 校验但不截断（见函数头注释）
    return { collection: A.collectionItems(db, id) };
  },

  section_get(db, args) {
    const id = needEntityId(args, 'id');
    return { section: A.section(db, id) };
  },

  album_list(db) {
    return { albums: A.albums(db) };
  },

  mediafile_get(db, args) {
    const workIds = args['workIds'];
    if (!Array.isArray(workIds) || workIds.some((x) => typeof x !== 'string')) {
      throw appError('validation_failed', 'workIds must be a string array', { workIds });
    }
    for (const id of workIds) {
      if (A.parseWorkId(id) === null) throw appError('invalid_id', 'malformed work id', { id });
    }
    const works = A.getWorks(db, workIds as string[]);
    const ctx = A.withFiles(db, works.map((w) => A.parseWorkId(w.id)!.id));
    const info: Record<string, A.MediaInfo | null> = {};
    for (const id of workIds as string[]) info[id] = null;      // 缺失 → null（不编造）
    for (const w of works) info[w.id] = A.mediaInfoOf(w, ctx);
    return { info };
  },

  library_stats(db) {
    return { stats: A.libraryStats(db) };
  },

  constants_get() {
    return { kindLabel: A.KIND_LABEL };
  },

  system_status() {
    return { status: A.SYSTEM_STATUS };
  },
};

const COMMANDS = Object.keys(HANDLERS);

function dispatch(db: Db, cmd: string, args: unknown): unknown {
  const handler = HANDLERS[cmd];
  if (!handler) {
    // 未知命令 = 调用方契约错误（不是"实体不存在"）
    throw appError('validation_failed', 'unknown command', { cmd });
  }
  if (Object.getOwnPropertyDescriptor(args as object, '__proto__') !== undefined) {
    // 原型污染防御：args 里出现自造 __proto__ 键 → 拒绝
    throw appError('validation_failed', 'forbidden key in args', { key: '__proto__' });
  }
  return handler(db, needObject(args));
}

/* -------------------------------------------------------------- 5. HTTP 壳 */

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
};

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...CORS_HEADERS });
  res.end(body);
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(appError('validation_failed', 'request body too large', { limit: MAX_BODY_BYTES }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(chunks.join('')));
    req.on('error', () => reject(appError('internal', 'request stream error')));
  });
}

export interface SidecarHandle {
  url: string;
  port: number;
  commands: string[];
  close: () => Promise<void>;
}

export interface SidecarOptions {
  db: Db;
  /** 0 = 由系统分配临时端口（验收脚本用）；默认 1444。 */
  port?: number;
  /** 默认只绑回环（dev sidecar 不对局域网暴露）。 */
  host?: string;
}

/** 启动 dev sidecar（进程内复用入口 —— 验收脚本 import 它，不 spawn 子进程）。 */
export function createSidecar(opts: SidecarOptions): Promise<SidecarHandle> {
  const host = opts.host ?? '127.0.0.1';

  const server = http.createServer((req, res) => {
    void (async () => {
      // ---- CORS 预检（webview origin: tauri://localhost 或 http://127.0.0.1:1430）
      if (req.method === 'OPTIONS') {
        res.writeHead(204, CORS_HEADERS);
        res.end();
        return;
      }

      if (req.method === 'GET' && (req.url ?? '').split('?')[0] === '/health') {
        sendJson(res, 200, {
          ok: true,
          data: { name: 'lumora-dev-sidecar', phase: 'T2.1', commands: COMMANDS },
        });
        return;
      }

      if (req.method !== 'POST' || (req.url ?? '').split('?')[0] !== '/ipc') {
        sendJson(res, 404, {
          ok: false,
          error: { code: 'not_found', message: 'only POST /ipc and GET /health exist' },
        });
        return;
      }

      // ---- 信封：成功 {ok:true,data}；失败 {ok:false,error:AppError}
      try {
        const raw = await readBody(req);
        let parsed: { cmd?: unknown; args?: unknown };
        try {
          parsed = JSON.parse(raw.length > 0 ? raw : '{}');
        } catch {
          throw appError('validation_failed', 'request body is not valid JSON');
        }
        if (typeof parsed.cmd !== 'string') {
          throw appError('validation_failed', 'cmd must be a string');
        }
        const data = dispatch(opts.db, parsed.cmd, parsed.args);
        sendJson(res, 200, { ok: true, data });
      } catch (err) {
        if (isAppError(err)) {
          const out: Record<string, unknown> = { code: err.code, message: err.message };
          if (err.detail !== undefined) out.detail = err.detail;
          sendJson(res, 200, { ok: false, error: out });   // ★ 业务错误仍是 HTTP 200 + 信封
        } else {
          // 未分类（含 db 异常）→ internal（B-2 已知代价）
          sendJson(res, 200, {
            ok: false,
            error: {
              code: 'internal',
              message: err instanceof Error ? err.message : 'unknown sidecar error',
            },
          });
        }
      }
    })();
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port ?? 1444, host, () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr !== null ? addr.port : (opts.port ?? 1444);
      resolve({
        url: `http://${host}:${port}`,
        port,
        commands: COMMANDS,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

/* ------------------------------------------------------------- 6. CLI 入口 */

/** 只有直接运行本文件时才走 CLI（验收脚本 import，不落这里）。 */
const isEntry = process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('sidecar/dev_server.ts');

if (isEntry) {
  const argOf = (flag: string): string | undefined => {
    const i = process.argv.indexOf(flag);
    return i >= 0 ? process.argv[i + 1] : undefined;
  };
  const port = argOf('--port') ? Number(argOf('--port')) : 1444;
  const dbPath = argOf('--db');   // ★ 禁止硬编码：由启动方解析（Q-24-7）

  // 延迟 import：CLI 模式才需要 openDb
  void (async () => {
    const { openDb } = await import('../repository/db.ts');
    const db = openDb(dbPath ? { path: dbPath } : {});
    const sidecar = await createSidecar({ db, port });
    console.log(`[lumora-dev-sidecar] listening on ${sidecar.url}`);
    console.log(`[lumora-dev-sidecar] db = ${dbPath ?? ':memory:'}（dev only，不进打包产物）`);
    console.log(`[lumora-dev-sidecar] ${sidecar.commands.length} read commands: ${sidecar.commands.join(', ')}`);
  })();
}
