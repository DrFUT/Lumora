/**
 * Service · 规则解算层（P9 Step 4 · **L4**）
 *
 * 六层位置：migration → repository → aggregation(L3) → **rule resolver（本层）** → adapter(L5) → UI
 *
 * ★★ 职责边界：本层是**纯规则解算**
 *   ✅ 把 `CanonicalFilter` 编译成**参数化 SQL 片段**
 *   ✅ 批量执行：N 个 rule 合集 → **1 次 UNION ALL**（窗口函数保序，方案 C）
 *   ✅ 校验：未知字段 / 未知 op / 坏 JSON → **抛具名错误**（A5：不静默跳过）
 *   ✅ 生成 quality 展示串（独立于规则解算，+1 次查询、单独统计）
 *   ❌ **不产出 UI 字段**（ID 前缀 / camelCase / 百分比 —— 全是 L5）
 *   ❌ **不做 join / 装配作品数据**（L3 的活；本层只吐 `number[]`）
 *   ❌ **不物化解算结果**（ADR-0015 已否决）
 *
 * ★★ 语义分离（用户 2026-09-27 裁决 **A2**）：
 *   `progress` = **`playback_state` 里存在未完成的播放记录**（`completed = 0 AND position_sec > 0`）。
 *   **不使用** `user_list.kind = 'watching'` —— 那是**用户分类**，与**观看进度**不是一个语义。
 *   将来若要"在看列表"，走独立的 `lists` 语义，**本层不提供**。
 *
 * ★★ 组间关系（裁决 **A8**）：
 *   `WHERE (all₁ AND all₂) AND (any₁ OR any₂)` —— all 内部 AND / any 内部 OR / **两组之间 AND**。
 *   空数组语义：`all = []` → true；`any = []` → true（两者都空 → `1 = 1`）。
 *
 * ★★ SQL 生成纪律：
 *   · 值 **一律 `?` 绑定**（含 `IN (...)` 的占位符展开与 `LIMIT`）
 *   · 字段名 / 操作符 / 排序字段 **走白名单**，白名单外的输入**抛错**，绝不拼进 SQL
 *   · 表别名只允许 `'w'` / `'work'` 两个内部常量（`'work'` 用于 `loadWorksByPredicate` 的无别名场景）
 *
 * 对应：docs/P9_STEP4_L4_RULE_RESOLVER_DESIGN_REVIEW.md（本文件的设计依据，已确认）
 * 上游：docs/P9_STEP4_ADAPTER_CONTRACT.md §6 canonical filter / §7 quality resolver
 * 接缝：service/aggregation.ts 的 `ItemResolver`（本层实现它，**不改 L3 一行代码**）
 */

import type { BindValue, Db } from '../repository/db.ts';
import type { CollectionRow, MediaFileRow } from '../repository/types.ts';
import type { CompiledPredicate, ItemResolver } from './aggregation.ts';

// ------------------------------------------------------------------ 类型

export type FilterOp = 'eq' | 'neq' | 'gte' | 'lte' | 'in' | 'has_any';

export interface FilterCond {
  /** ★ 必须在 `FIELDS` 白名单里 */
  f: string;
  op: FilterOp;
  v: unknown;
}

export interface SortRule {
  /** ★ 必须在 `SORTABLE` 白名单里 */
  f: string;
  dir: 'asc' | 'desc';
}

/**
 * canonical filter —— 唯一权威形状（契约 §6.1）。
 *
 * - `all` = AND 组；`any` = OR 组；**两组之间 AND**（裁决 A8）
 * - `sort` 数组**有序** = 多级排序
 */
export interface CanonicalFilter {
  all: FilterCond[];
  any: FilterCond[];
  sort: SortRule[];
}

/** WHERE 片段。`sql` 只含占位符，值全在 `params` */
export interface CompiledFragment {
  sql: string;
  params: BindValue[];
}

export interface CompiledRule {
  where: CompiledFragment;
  /** ★ 白名单常量拼出的 ORDER BY 串，**不含任何外部值** */
  orderBy: string;
}

/**
 * 表别名。只有两个取值：
 * - `'w'` —— UNION ALL 子查询里用（`FROM work w`）
 * - `'work'` —— `loadWorksByPredicate` 的语句是 `FROM work`（**无别名**），
 *   此时只能用表名限定列，写 `w.id` 会报错
 */
export type TableAlias = 'w' | 'work';

// ------------------------------------------------------------------ 具名错误

/** 未知字段（A5：抛错，不静默跳过 —— 静默跳过 = 静默漏数据） */
export class UnknownFilterFieldError extends Error {
  constructor(f: string) {
    super(`未知的 filter 字段：${f}`);
    this.name = 'UnknownFilterFieldError';
  }
}

/** 未知操作符 */
export class UnknownFilterOpError extends Error {
  constructor(f: string, op: string) {
    super(`字段 ${f} 不支持操作符：${op}`);
    this.name = 'UnknownFilterOpError';
  }
}

/** 坏 JSON / 形状不对 / 值类型不对 */
export class InvalidFilterError extends Error {
  constructor(msg: string) {
    super(`filter 非法：${msg}`);
    this.name = 'InvalidFilterError';
  }
}

// ------------------------------------------------------------------ 字段白名单

type FieldSpec =
  | { kind: 'column'; col: string; sortable: boolean }
  | { kind: 'meta'; metaKind: string }
  | { kind: 'bool'; exists: (t: TableAlias) => string }
  | { kind: 'quality' };

const FAVORITE_EXISTS = (t: TableAlias): string =>
  `EXISTS (SELECT 1 FROM user_list_item uli
             JOIN user_list ul ON ul.id = uli.user_list_id
            WHERE uli.work_id = ${t}.id AND ul.kind = 'favorite')`;

/**
 * ★ A2：`progress` = **playback_state 存在未完成的播放记录**。
 *   不使用 `user_list.kind = 'watching'`（那是用户分类，语义不同）。
 */
const PROGRESS_EXISTS = (t: TableAlias): string =>
  `EXISTS (SELECT 1 FROM playback_state ps
            WHERE ps.work_id = ${t}.id AND ps.completed = 0 AND ps.position_sec > 0)`;

/**
 * 字段白名单 ★ 外部输入**永远**不会出现在这里的 SQL 里 —— 表里的字符串全是代码常量。
 *
 * `people` **不在**白名单：DB 里人物走 `person` / `credit`，不是 `metadata`
 * （`metadata.kind` 的 CHECK 只有 genre/country/tag/studio/award/keyword/language）。
 */
const FIELDS: Record<string, FieldSpec> = {
  /** ★ 供 `getWork(id)` 精确取单部作品用（L5 反解前缀后按 id 查，纯新增） */
  id:        { kind: 'column', col: 'id', sortable: true },
  kind:      { kind: 'column', col: 'kind', sortable: false },
  year:       { kind: 'column', col: 'year', sortable: true },
  rating:     { kind: 'column', col: 'rating', sortable: true },
  created_at: { kind: 'column', col: 'created_at', sortable: true },
  title:      { kind: 'column', col: 'title', sortable: true },

  genres:    { kind: 'meta', metaKind: 'genre' },
  countries: { kind: 'meta', metaKind: 'country' },
  tags:      { kind: 'meta', metaKind: 'tag' },
  studios:   { kind: 'meta', metaKind: 'studio' },
  awards:    { kind: 'meta', metaKind: 'award' },

  favorite: { kind: 'bool', exists: FAVORITE_EXISTS },
  progress: { kind: 'bool', exists: PROGRESS_EXISTS },

  quality: { kind: 'quality' },
};

/** 排序白名单（A4：`title` 用 SQLite 字节序，不引入拼音排序层） */
const SORTABLE: Record<string, string> = {
  rating: 'rating',
  year: 'year',
  created_at: 'created_at',
  title: 'title',
  id: 'id',
};

/** ★ `'sdr'` 是 probe 的默认值（无 HDR），**不能**当成 HDR 命中 */
const HDR_HIT = "mf.hdr_type IS NOT NULL AND mf.hdr_type <> 'sdr'";
const HDR_MISS = "(mf.hdr_type IS NULL OR mf.hdr_type = 'sdr')";

// ------------------------------------------------------------------ 编译（纯函数）

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function assertOp(f: string, op: string, allowed: readonly FilterOp[]): FilterOp {
  if (!allowed.includes(op as FilterOp)) throw new UnknownFilterOpError(f, op);
  return op as FilterOp;
}

function toBindValue(v: unknown, ctx: string): BindValue {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'bigint') return v;
  if (v instanceof Uint8Array) return v;
  throw new InvalidFilterError(`${ctx} 的值类型不可绑定：${typeof v}`);
}

/**
 * 编译单条条件。
 * @returns `null` = **忽略该条件**（目前只有 `has_any: []` 会走到）
 */
function compileCond(cond: FilterCond, t: TableAlias): CompiledFragment | null {
  const spec = FIELDS[cond.f];
  if (!spec) throw new UnknownFilterFieldError(cond.f);

  switch (spec.kind) {
    case 'column': {
      const col = `${t}.${spec.col}`;
      const op = assertOp(cond.f, cond.op, ['eq', 'neq', 'gte', 'lte', 'in']);
      if (op === 'in') {
        const arr = Array.isArray(cond.v) ? cond.v : [cond.v];
        if (arr.length === 0) return { sql: '1 = 0', params: [] };   // 空集合 = 恒 false
        const ph = arr.map(() => '?').join(', ');
        return { sql: `${col} IN (${ph})`, params: arr.map((v) => toBindValue(v, cond.f)) };
      }
      const map: Record<string, string> = { eq: '=', neq: '!=', gte: '>=', lte: '<=' };
      return { sql: `${col} ${map[op]} ?`, params: [toBindValue(cond.v, cond.f)] };
    }

    case 'meta': {
      // has_any：作品在指定 metadata 维度上命中**任一**标签即可（A3：按 label 匹配）
      const op = assertOp(cond.f, cond.op, ['has_any']);
      const arr = Array.isArray(cond.v) ? cond.v : [cond.v];
      if (arr.length === 0) return null;                              // 空数组 = 忽略该条件
      const ph = arr.map(() => '?').join(', ');
      return {
        sql: `EXISTS (SELECT 1 FROM work_metadata wm
                        JOIN metadata m ON m.id = wm.metadata_id
                       WHERE wm.work_id = ${t}.id AND m.kind = ? AND m.label IN (${ph}))`,
        params: [spec.metaKind, ...arr.map((v) => toBindValue(v, cond.f))],
      };
    }

    case 'bool': {
      const op = assertOp(cond.f, cond.op, ['eq']);
      if (typeof cond.v !== 'boolean') {
        throw new InvalidFilterError(`${cond.f} 只接受布尔值，收到 ${typeof cond.v}`);
      }
      const exists = spec.exists(t);
      return { sql: cond.v ? exists : `NOT ${exists}`, params: [] };
    }

    case 'quality': {
      const op = assertOp(cond.f, cond.op, ['eq']);
      if (typeof cond.v !== 'string') {
        throw new InvalidFilterError(`quality 只接受字符串，收到 ${typeof cond.v}`);
      }
      return compileQualityFilter(cond.v, t);
    }
  }
}

/**
 * ★ quality 展示串 → SQL 条件（**反解**）。
 *
 * mock 值域只有 `'1080p'` / `'4K'` / `'4K HDR'` —— ★ `'4K'` 与 `'4K HDR'` 的区别就是 **HDR 有无**，
 * 必须区分，否则"我的 4K 收藏"会把无 HDR 的 4K 全收进来。
 *
 * ⚠️ 展示串是**有损**的（`'4K'` 也可能来自 `resolution_class='other'`），
 *    所以这是**近似等价**；但它保住了"1 次 UNION ALL"的预算（后过滤做不到）。
 */
export function compileQualityFilter(value: string, t: TableAlias = 'w'): CompiledFragment {
  const tokens = value.trim().toUpperCase().split(/\s+/);
  const wantsHdr = tokens[tokens.length - 1] === 'HDR';
  const resToken = wantsHdr ? (tokens[tokens.length - 2] ?? '') : (tokens[tokens.length - 1] ?? '');

  const cls: Record<string, string> = { '4K': '4k', '1080P': '1080p', '720P': '720p', 'SD': 'sd' };
  const resolutionClass = cls[resToken];
  if (!resolutionClass) throw new InvalidFilterError(`无法解析的 quality 串：${value}`);

  // ★ 统一规则：**没有 ` HDR` 后缀 → 非 HDR**。
  //   这样反解与 `qualityOf()`（正向生成器）**严格互逆**：
  //   `qualityOf(f) === v` ⟺ `f` 命中 `v`。若"只写 1080p 就不约束 HDR"，
  //   则 1080p+HDR 的文件（正向会生成 '1080p HDR'）也会错误地命中 '1080p'。
  const hdrSql = wantsHdr ? ` AND ${HDR_HIT}` : ` AND ${HDR_MISS}`;

  return {
    sql: `EXISTS (SELECT 1 FROM media_file mf
                   WHERE mf.work_id = ${t}.id AND mf.is_primary = 1
                     AND mf.resolution_class = ?${hdrSql})`,
    params: [resolutionClass],
  };
}

function compileGroup(
  conds: FilterCond[],
  t: TableAlias,
  joiner: 'AND' | 'OR',
): CompiledFragment | null {
  const parts: CompiledFragment[] = [];
  for (const c of conds) {
    const frag = compileCond(c, t);
    if (frag) parts.push(frag);
  }
  if (parts.length === 0) return null;                                // 空组 = true
  if (parts.length === 1) return parts[0] as CompiledFragment;
  return {
    sql: `(${parts.map((p) => p.sql).join(` ${joiner} `)})`,
    params: parts.flatMap((p) => p.params),
  };
}

/**
 * ★ 纯函数：canonical filter → `{where, orderBy}`。**零 IO**。
 */
export function compileRule(filter: CanonicalFilter, t: TableAlias = 'w'): CompiledRule {
  const all = compileGroup(filter.all ?? [], t, 'AND');
  const any = compileGroup(filter.any ?? [], t, 'OR');

  // ★ A8：all 与 any 之间是 AND；两者都空 → 1 = 1
  let where: CompiledFragment;
  if (all && any) {
    where = { sql: `${all.sql} AND ${any.sql}`, params: [...all.params, ...any.params] };
  } else {
    where = all ?? any ?? { sql: '1 = 1', params: [] };
  }

  const sort = filter.sort ?? [];
  const orderBy = sort.length === 0
    ? `${t}.id`                                                       // 稳定输出，不是业务排序
    : sort
      .map((s) => {
        const col = SORTABLE[s.f];
        if (!col) throw new UnknownFilterFieldError(s.f);
        if (s.dir !== 'asc' && s.dir !== 'desc') {
          throw new InvalidFilterError(`排序方向非法：${String(s.dir)}`);
        }
        return `${t}.${col} ${s.dir.toUpperCase()}`;
      })
      .join(', ');

  return { where, orderBy };
}

/** 单体版：给 `loadWorksByPredicate` 用（别名必须是 `'work'`，那条语句没有别名） */
export function compilePredicate(filter: CanonicalFilter): CompiledPredicate {
  const { where } = compileRule(filter, 'work');
  return { sql: where.sql, params: where.params };
}

/** `channel.scope` JSON → 谓词。scope 为空 → `1 = 1`（不过滤） */
export function compileScope(scope: string | null): CompiledPredicate {
  if (!scope) return { sql: '1 = 1', params: [] };
  const parsed: unknown = JSON.parse(scope);                          // 坏 JSON 直接抛（A5）
  return compilePredicate(toCanonical(parsed));
}

// ------------------------------------------------------------------ legacy → canonical

const LEGACY_META_KEYS = ['genres', 'countries', 'tags', 'studios', 'awards'] as const;

/**
 * legacy mock 扁平规则 → canonical。**零 IO**。
 *
 * ★ `people` 不在 `LEGACY_META_KEYS` 里 —— DB 里人物走 `person`/`credit`，
 *   不属于 `metadata`，遇到直接抛错（A5，不静默丢弃条件）。
 */
export function legacyToCanonical(legacy: unknown): CanonicalFilter {
  if (!isPlainObject(legacy)) throw new InvalidFilterError('legacy rule 必须是对象');

  const all: FilterCond[] = [];
  const any: FilterCond[] = [];
  const sort: SortRule[] = [];

  if (legacy['kind'] !== undefined) all.push({ f: 'kind', op: 'eq', v: legacy['kind'] });
  if (legacy['quality'] !== undefined) all.push({ f: 'quality', op: 'eq', v: legacy['quality'] });
  if (legacy['yearFrom'] !== undefined) all.push({ f: 'year', op: 'gte', v: legacy['yearFrom'] });
  if (legacy['yearTo'] !== undefined) all.push({ f: 'year', op: 'lte', v: legacy['yearTo'] });
  if (legacy['ratingMin'] !== undefined) all.push({ f: 'rating', op: 'gte', v: legacy['ratingMin'] });

  if (legacy['favorite'] !== undefined) {
    all.push({ f: 'favorite', op: 'eq', v: legacy['favorite'] === true });
  }
  // ★ A2：progress = playback_state 有未完成记录
  if (legacy['progress'] !== undefined) {
    all.push({ f: 'progress', op: 'eq', v: legacy['progress'] === true });
  }

  for (const k of LEGACY_META_KEYS) {
    const v = legacy[k];
    if (Array.isArray(v) && v.length > 0) any.push({ f: k, op: 'has_any', v });
  }
  if (legacy['people'] !== undefined) {
    throw new InvalidFilterError('legacy 的 people 维度在 DB 里走 person/credit，本阶段不支持');
  }

  const legacySort = legacy['sort'];
  if (typeof legacySort === 'string') {
    if (legacySort === 'rating') sort.push({ f: 'rating', dir: 'desc' });
    else if (legacySort === 'year') sort.push({ f: 'year', dir: 'desc' });
    else if (legacySort === 'yearAsc') sort.push({ f: 'year', dir: 'asc' });
    else if (legacySort === 'title') sort.push({ f: 'title', dir: 'asc' });   // A4：字节序
    else if (legacySort === 'added') sort.push({ f: 'created_at', dir: 'desc' });
    else throw new InvalidFilterError(`未知的 legacy sort：${legacySort}`);
  }

  return { all, any, sort };
}

/** 已经是 canonical 形状？—— 校验后直接返回；否则按 legacy 转换 */
export function toCanonical(raw: unknown): CanonicalFilter {
  if (!isPlainObject(raw)) throw new InvalidFilterError('filter 必须是对象');

  const looksCanonical =
    Array.isArray(raw['all']) || Array.isArray(raw['any']) || Array.isArray(raw['sort']);

  if (looksCanonical) {
    return {
      all: (raw['all'] ?? []) as FilterCond[],
      any: (raw['any'] ?? []) as FilterCond[],
      sort: (raw['sort'] ?? []) as SortRule[],
    };
  }
  return legacyToCanonical(raw);
}

/**
 * 读 `collection.filter` → canonical。
 * ★ `source = 'rule'` 却没有 filter → **抛错**（A5：不静默给出"全部作品"这种假结果）。
 */
export function parseCollectionFilter(c: CollectionRow): CanonicalFilter {
  if (!c.filter) throw new InvalidFilterError(`合集 ${c.id} 是 rule 型但没有 filter`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(c.filter);
  } catch {
    throw new InvalidFilterError(`合集 ${c.id} 的 filter 不是合法 JSON`);
  }
  return toCanonical(parsed);
}

// ------------------------------------------------------------------ 批量解算（1 次查询）

export interface RuleResolveOptions {
  /** 每个合集取几条。数字 = 统一；函数 = 按 collection 决定。不传 = 不限 */
  limitPerCollection?: number | ((c: CollectionRow) => number);
}

function limitFor(c: CollectionRow, opts: RuleResolveOptions): number | null {
  const raw = opts.limitPerCollection;
  if (raw === undefined) return null;
  const n = typeof raw === 'function' ? raw(c) : raw;
  if (!Number.isInteger(n) || (n as number) < 0) {
    throw new InvalidFilterError(`limitPerCollection 必须是非负整数，收到 ${String(n)}`);
  }
  return n as number;
}

/**
 * ★ L4 主出口 —— `service/aggregation.ts` 的 `ItemResolver` 实现。
 *
 * **N 个 rule 合集 = 1 次查询**（方案 C：窗口函数 `ROW_NUMBER()` 保序 + 外层 `ORDER BY cid, rn`）。
 *
 * ★ `rn` **必须出现在结果集里**，否则外层 `ORDER BY rn` 会报
 *   `2nd ORDER BY term does not match any column in the result set`（实测，SQLite 3.51.2）。
 *
 * @returns `Map<collectionId, workId[]>`（顺序 = 各自的 sort 规则）
 */
export function resolveRuleItems(
  db: Db,
  collections: CollectionRow[],
  opts: RuleResolveOptions = {},
): Map<number, number[]> {
  const out = new Map<number, number[]>();
  if (collections.length === 0) return out;

  const branches: string[] = [];
  const params: BindValue[] = [];

  for (const c of collections) {
    const filter = parseCollectionFilter(c);                          // 坏 filter → 抛错（A5）
    const { where, orderBy } = compileRule(filter, 'w');
    const limit = limitFor(c, opts);

    branches.push(
      `SELECT ? AS cid, id, rn FROM (
         SELECT id, ROW_NUMBER() OVER (ORDER BY ${orderBy}) AS rn
           FROM work w
          WHERE w.deleted_at IS NULL AND (${where.sql})
       )${limit === null ? '' : ' WHERE rn <= ?'}`,
    );
    params.push(c.id, ...where.params);
    if (limit !== null) params.push(limit);
    out.set(c.id, []);
  }

  const sql = `${branches.join(' UNION ALL ')} ORDER BY cid, rn`;
  const rows = db.prepare(sql).all(...params) as unknown as { cid: number; id: number }[];

  for (const r of rows) {
    const arr = out.get(r.cid);
    if (arr) arr.push(r.id);
    else out.set(r.cid, [r.id]);
  }
  return out;
}

/**
 * ★ 绑定 db 后的 `ItemResolver` —— **这才是注入给 L3 的形态**：
 *
 * ```ts
 * loadChannelTree(db, 'movie', { itemResolver: makeRuleResolver(db) })
 * ```
 *
 * 为什么要工厂：`ItemResolver` 的签名只有 `(collections)` —— db 必须提前绑好。
 */
export function makeRuleResolver(db: Db, opts: RuleResolveOptions = {}): ItemResolver {
  return (collections: CollectionRow[]): Map<number, number[]> =>
    resolveRuleItems(db, collections, opts);
}

// ------------------------------------------------------------------ quality resolver

/**
 * ★ 批量取 primary `media_file`（**B8 裁决**：纯新增出口，不改 `resolveQuality()` 的一行代码）。
 *
 * 用途：L5 的 `mediaInfoOf()` 需要完整 primary file（分辨率 / HDR / 音轨 / 体积 / 路径）。
 * 若 adapter 自己再查一次 `media_file`，就会与 quality resolver **重复查同一批行** ——
 * 所以把"取 primary file"提成一个出口，**quality 与 mediaInfo 共用一次查询**。
 *
 * 查询预算：**1 次**（与 `resolveQuality` 同量级，二者取其一即可）。
 */
export function primaryFiles(db: Db, workIds: number[]): Map<number, MediaFileRow | null> {
  const out = new Map<number, MediaFileRow | null>();
  if (workIds.length === 0) return out;
  for (const id of workIds) out.set(id, null);

  const ph = workIds.map(() => '?').join(', ');
  const rows = db
    .prepare(`SELECT * FROM media_file WHERE work_id IN (${ph}) AND is_primary = 1`)
    .all(...workIds) as unknown as MediaFileRow[];

  for (const f of rows) {
    if (f.work_id === null) continue;
    if (out.get(f.work_id)) continue;                                  // 多 primary 取第一条
    out.set(f.work_id, f);
  }
  return out;
}

/** primary `media_file` 的行类型别名（供 L5 使用，**避免 L5 反向 import repository**） */
export type PrimaryFileRow = MediaFileRow;

/**
 * ★ 集数原文（**L4.5 只读出口**，裁决 **B6**）。
 *
 * 只给**原始数字**（`season_number` / `episode_number`）—— **文案由 L5 格式化**
 * （`'S1E3'` / `'第 3 集'`），DB 不新增列、`progress` 不存字符串。
 *
 * 查询预算：**条件性 1 次**。没有任何 `playback_state.episode_id` → **0 次**
 * （L5 侧判空跳过，电影库永远不付这个成本）。
 */
export interface EpisodeRef {
  id: number;
  seasonNumber: number | null;
  episodeNumber: number;
}

export function episodeRefs(db: Db, episodeIds: number[]): Map<number, EpisodeRef> {
  const out = new Map<number, EpisodeRef>();
  if (episodeIds.length === 0) return out;

  const ph = episodeIds.map(() => '?').join(', ');
  const rows = db
    .prepare(
      `SELECT e.id AS id, e.episode_number AS episode_number, s.season_number AS season_number
         FROM episode e
         LEFT JOIN season s ON s.id = e.season_id
        WHERE e.id IN (${ph})`,
    )
    .all(...episodeIds) as unknown as { id: number; episode_number: number; season_number: number | null }[];

  for (const r of rows) {
    out.set(r.id, { id: r.id, seasonNumber: r.season_number, episodeNumber: r.episode_number });
  }
  return out;
}

/**
 * quality 展示串。**零 IO 纯函数**。
 *
 * 不新增 schema：只用 `media_file.resolution_class`（0002）+ `media_file.hdr_type`（0001）。
 * ★ `'sdr'` 是 probe 的默认值 = **没有** HDR，不能当成命中。
 * ★ primary 缺失 / 探测失败 / 分辨率未知 → **返回 null，不编造**。
 */
export function qualityOf(file: MediaFileRow | null): string | null {
  if (!file) return null;
  const base: Record<string, string> = {
    '4k': '4K', '1080p': '1080p', '720p': '720p', 'sd': 'SD',
  };
  const res = file.resolution_class ? base[file.resolution_class] : undefined;
  if (!res) return null;

  const hdr = file.hdr_type !== null && file.hdr_type !== 'sdr';
  return hdr ? `${res} HDR` : res;
}

/**
 * 批量生成 quality 展示串 —— **1 次查询**（不用 `getPrimaryFile()`，那是 N 次）。
 *
 * ★ 为**每个**请求的 workId 都留条目（缺失 = `null`），避免调用方区分 `undefined` 与 `null`。
 * ★ 查询成本 **+1，单独统计**，不混进 L3 的 ≤10 预算。
 */
export function resolveQuality(db: Db, workIds: number[]): Map<number, string | null> {
  const out = new Map<number, string | null>();
  if (workIds.length === 0) return out;
  for (const id of workIds) out.set(id, null);

  const ph = workIds.map(() => '?').join(', ');
  const rows = db
    .prepare(`SELECT * FROM media_file WHERE work_id IN (${ph}) AND is_primary = 1`)
    .all(...workIds) as unknown as MediaFileRow[];

  for (const f of rows) {
    if (f.work_id === null) continue;
    if (out.has(f.work_id) && out.get(f.work_id) !== null) continue;   // 多 primary 时取第一条
    out.set(f.work_id, qualityOf(f));
  }
  return out;
}
