/* Lumora · T3.3-a3-i · 查询层内核（★ a1 纯内核 ＋ ★★ a2 取数接线 ＋ ★★★ a3-i 触发层）
 *
 *   ┌ a1（纯内核）────────────────────────────────────────────────────────┐
 *   │ 零 I/O · 零 DOM · 零 `LUMORA` 依赖 —— 键规范 / 缓存 / TTL / 三态 / 驱逐 │
 *   └──────────────────────────────────────────────────────────────────────┘
 *   ┌ a2（接线层）─────────────────────────────────────────────────────────┐
 *   │ `LUMORA.invokeSafe` 取数 → `UI_DATA.channelData[key]` 逐键落地        │
 *   │ → 原 `renderChannel` 重入 → `ensure(key)`（唯一新增公开面）           │
 *   └──────────────────────────────────────────────────────────────────────┘
 *   ┌ ★★★ a3-i（触发层）──────────────────────────────────────────────────┐
 *   │ `waitFor(renderChannel)` ＋ **函数包装** → armed gate（迁移 settle 后 │
 *   │ 才通电）→ `unwrap()` 运行期回退（★ 公开面**仅此一项** · `D15 ③`）      │
 *   └──────────────────────────────────────────────────────────────────────┘
 *   ┌ ★★★★ a3-ii（多目标 ＋ 键族分支 · 本批）─────────────────────────────┐
 *   │ 包装目标 `1 → 2`（＋`renderGrid`）＋ 键族 `1 → 2`（＋`work_scope`）； │
 *   │ ★ 机制（waitFor / wrap once / armed gate / unwrap / degrade）**全部沿用** │
 *   └──────────────────────────────────────────────────────────────────────┘
 *
 * ── 授权 ───────────────────────────────────────────────────────────────────
 *   授权来源：`docs/T3_3_IMPLEMENTATION_AUTHORIZATION.md`（`T3.3-a` · 已签发）
 *   ★★ `a3-i`（2026-09-29 已签发）：`docs/T3_3_A3I_IMPLEMENTATION_AUTHORIZATION.md`
 *   ★★★★ 本批（**`a3-ii` · 2026-09-30 已签发**）：`docs/T3_3_A3II_IMPLEMENTATION_AUTHORIZATION.md`
 *     ★★ 实施唯一入口索引：`docs/T3_3_EXECUTION_ENTRY.md`（`P-T3.3-a3ii-8`）
 *     ★★ 批准范围：**严格 `ADR-0028 · D16`**（五项 · `A2II-Q1`~`Q5`）
 *       `D16 ①`=只接 `work_scope`（⛔ `collection_items` 不进本批）
 *       `D16 ②`=`wrapped` 保持 `0/1` ＋ 新增 `targets`（⛔ 不绑数量）
 *       `D16 ③`=重入可见性**三元组**（`mode==='library'` ＋ `channel===channelId`
 *              ＋ `(libraryCollection||null)===(collectionId||null)`）
 *       `D16 ④`=扩展既有 CDP 探针（⛔ 不新立）｜`D16 ⑤`=新增 `D16`
 *     ★★ 签发范围（用户逐字）：① 创建 `EXECUTION_ENTRY` ② 严格执行 `D16` ③ **不处理已登记架构债**
 *     ⛔ 边界（用户确认）：⛔ 不修 `G-A3II-SCOPE-2`｜⛔ 不进 `resolver`/`channel`/`scope` 架构调整
 *   ⛔ 禁止（用户逐字）：`a3-ii` 面之外的一切；`renderHome`；`T3.3-b`/`-c` ｜
 *      `T3.4`/`T3.5` ｜ 公开面扩张（`query.ensure`/`refresh`/`stats` 等 —— ★ 任何
 *      新增公开面须**重新 ADR 裁决**）｜ `app.js` 文件修改 ｜ 契约/DB/schema 修改
 *   ★★ 验收（`D15 ⑥`/`⑦`）：Node 侧 ＋ 真机 CDP（≥5 次全绿）＋ **双状态**
 *      （`ARMED=false` ⇒ `calls===0`；`ARMED=true` ⇒ `calls===1`）
 *
 * ── 为什么可以"零冻结资产"（ADR-0028 · F-1 / F-2 / F-10）─────────────────────
 *   `bridge/*.js` 由 Rust 侧 `include_str!` **编译期内联**注入，**绕开 `prototype/index.html`**
 *   ⇒ ★ **本文件不触碰任何冻结资产**（`app.js` / `artwork.js` / `styles.css` / `index.html`）。
 *   ★★ **a2（2026-09-29）**：本文件**已接线并已注入** —— `lib.rs` 的 `include_str!` 一行已加，
 *      位置 = `migrate` **之后** / `bootstrap` **之前**（注入序：`ipc-bridge → compat-adapter → migrate → query-core → bootstrap`）。
 *   ⚠ ★ a1 的"零 `LUMORA` 依赖"口径**仅对内核层（`§1`~`§5`）成立**；
 *      ★ 接线层（`§6`）**必然**引用 `root.LUMORA` —— 这是 `a2` 的定义，不是违规。
 *
 * ── 本文件提供什么（a1 纯内核）─────────────────────────────────────────────
 *   ① `keyOf.channelData(scopeKey)` —— ★ **唯一个 a1 键规范**（`D10`：其余 9 个暂缓）
 *   ② `CACHE` —— 内核权威缓存（`Map`；★ 权威在内核，`UI_DATA` 只是投影 · `D3`）
 *   ③ `TTL` 惰性判定 —— ★ 集中常量表 `TTL_BY_KIND`（`§4.1`/`§4.2`；a1 **只登记 `C3`**）
 *   ④ `status` 状态机 —— `idle | loading | ready | empty | error`（★ 唯一合法迁移 · `§1.5`）
 *   ⑤ `peek` / `invalidate` / `stats` —— ★ 公开面（`D10` 的 MVP 6 项中不需要 I/O / 包装的 3 项）
 *   ⑥ 驱逐 —— `MAX_KEYS = 64`（★ 最旧 `fetchedAt` 优先；⛔ 不驱逐 `inflight`/`loading`，⛔ 不驱逐 `C1`）
 *
 * ── 本文件**新增**什么（★ a2 接线层 · 见 `§6`）─────────────────────────────
 *   ⑦ `L1` **取数适配** —— `root.LUMORA.invokeSafe('channel_data', { key })`（★ 唯一命令字面量）
 *   ⑧ `L2` **逐键落地** ＋ **原 `renderChannel` 重入** —— `root.UI_DATA.channelData[key]` → `root.renderChannel(key)`
 *   ⑨ `ensure(key)` —— ★★ **唯一新增公开面**（`D10` 覆盖 `D8` 的 API 面）；**在途 Promise 去重**；**永不 reject**
 *
 * ── 本文件**新增**什么（★★★ a3-i 触发层 · 见 `§7`）────────────────────────
 *   ⑩ `waitFor(renderChannel)` ＋ **函数包装（wrap once）** —— `root.renderChannel = wrapper`
 *   ⑪ **armed gate（`I-4`）** —— `root.__LUMORA_MIGRATION_PROMISE__` settle 前 `ARMED=false`（只透传 `ORIG`）
 *   ⑫ `unwrap()` —— ★★ **运行期回退**（★ 公开面**仅此一项**：`LUMORA.query.unwrap()` · `D15 ③`）
 *   ⑬ `degraded` —— ★ **只一个值**：`'render seam missing'`（`D15 ②`）
 *
 * ── 本文件**新增**什么（★★★★ a3-ii 多目标 ＋ 键族分支 · 见 `§6`/`§7`）─────────
 *   ⑭ `TTL_BY_KIND` **＋1 行**（`work_scope: C3`）＋ `keyOf.workScope(channelKey)`（`D16 ①`）
 *   ⑮ `WORK_SCOPE_CMD` ＋ `fetchWorkScope` ＋ `landWorkScope` —— 取数/落地**第 2 族**（契约 `:222`）
 *   ⑯ `rerenderGridIfVisible` —— ★ **三元组判据**（`mode==='library'` ＋ `channel===channelId`
 *      ＋ `(libraryCollection||null)===(collectionId||null)`）· `D16 ③`
 *   ⑰ `ensure(key, family)` —— ★★ **按族分派**（默认 `channel_data` ⇒ `a2`/`a3-i` 行为逐字保持）
 *   ⑱ 包装层 **单目标 → 双目标**（＋`renderGrid`）＋ **单支触发**（`collectionId=null` 才发 `work_scope`）
 *   ⑲ `stats().targets` —— ★ `wrapped` 仍 `0/1`（⛔ 不累加）＋ 新增 `targets`（⛔ 不绑数量）· `D16 ②`
 *      ⛔ **`work_by_kind` 不接线**（`Q3`）｜⛔ **`collection_items` 不进本批**（`A2II-Q1` ②）
 *
 * ── 本文件**仍不**提供什么（★ 依 `ADR-0028` 的界线 · 防越批扩张）────────────
 *   ✅ `ensure` —— ★ `a2` **已落地**（见 `§6`）
 *   ✅ `unwrap` —— ★ `a3-i` **已落地**（见 `§7`；★ **唯一挂到 `LUMORA.query` 的项**）
 *   ✅ `renderGrid` 包装 —— ★★ **`a3-ii`（本批）已落地**（★ 单支触发：`collectionId=null` 才发 `work_scope`）
 *   ⏸ `renderHome` 包装 —— ★★ **始终不包**（`D8.1` 明令）
 *   ⏸ `get` / `refresh` / `subscribe` / `keys()` / `invalidateAll()` / 前缀与谓词失效 —— ★ `D10` 明确暂缓
 *   ⏸ `keyOf.*` 其余 8 个 —— ★ 无被包装路径 ⇒ 无键可产（`D10`）
 *   ⏸ `TTL` 的 `C1`/`C2`/`C4`/`C5` —— ★ 结构保留五类位，本批只填 `C3`
 *
 * ── 与 a2 的接缝（`_internal` · ⛔ 非公开面）──────────────────────────────
 *   ★ `_internal.resolve(key)` —— **命中/未命中判定**（含 **TTL 惰性**）⇒ a2 的 `ensure` 直接用它
 *   ★ `_internal.commit(key, outcome)` —— **把取数结果提交进内核**（★ 含 **门禁①：失败不清缓存**）
 *   ★ `_internal.__setClock(fn)` / `__reset()` —— ★ **测试注入**（确定性 TTL 用例）
 *
 * ── 严格禁止（用户明令 · 本批 = a3-ii）─────────────────────────────────────
 *   ⛔ 不改 `app.js` 文件内容（★ **包装 = 运行期替换全局绑定**，⛔ 非文件改动）｜⛔ 不改 `mock.js`
 *   ⛔ 不改 UI / 契约 / DB / schema ｜⛔ 进 `T3.3-b` / `-c` / `T3.4` / `T3.5`
 *   ⛔ **包装 `renderHome`**（★ 本批**只包 `renderChannel` ＋ `renderGrid` 两个**）
 *   ⛔ **接线 `collection_items` / `work_by_kind` / `channel_get`**（★ `A2II-Q1` ② ＋ `Q3` 裁决）
 *   ⛔ **修 `KI-T33-SELFCHAN-001` / `G-A3II-SCOPE-2`**（★ 已登记架构债 · ⛔ 本批不处理）
 *   ⛔ **`resolver` / `channel` / `scope` 架构调整**（★ 用户确认边界）
 *   ⛔ **公开面扩张** —— ★ 只挂 `LUMORA.query.unwrap()`；⛔ 不挂 `ensure`/`refresh`/`stats`/`peek`/`invalidate`/`keyOf`
 *      （★★ **任何新增公开面须重新 ADR 裁决** —— 用户签发时明令）
 *   ⛔ 本文件**不写盘、不读盘**；★ 对 `root.*` 的引用**仅限** `§6` 接线层 ＋ `§7` 触发层
 */
(function (root) {
  'use strict';

  /* ★ a3-ii 血缘：`a1 8c570821…` → `a2 7faa8dfc…` → `a3-i c86309a0…` → **`a3-ii`**（★ 旧值留档，⛔ 不删） */
  var VERSION = '0.4.0-a3ii';
  var PHASE = 'T3.3-a3-ii';

  /* ══════════════════════════════════════════════════════════════════════
     1. `TTL` 五类（★ `§4.1` · **结构保留五类位**；a1 只登记 `C3`）
     ══════════════════════════════════════════════════════════════════════ */
  var TTL_CLASS = {
    C1: Infinity, // 常量类（会话内）—— ★ 唯一允许 Infinity 的类
    C2: 300000, // 低变更 / 结构性（300 s）
    C3: 60000, // 内容类（60 s）
    C4: 30000, // 进度类（30 s）
    C5: 10000, // 读数类（10 s）
  };

  /* ★★ `TTL_BY_KIND` = **集中常量表唯一出处**（`§4.2`）——
     ⛔ 不得散落在调用处；⚠ 调整只改本表一处。
     ★ a1 只登记 `channel_data`（`D10`：闭环只碰 `C3`）。
     ★★ `a3-ii`（`D16 ①`）：**＋1 行** `work_scope: C3` —— ⛔ 不加 `work_by_kind`
        （`Q3` 裁决：保留契约但不接线）。
     ★★★ `c2-a`（`D-c2-2` = ① · 授权 `B-1`）：**＋1 行** `collection_items: C3`（内容类 60 s）
        ⇒ ★ 本表恒 **3** 项（⛔ 仍不加 `work_by_kind`）。 */
  var TTL_BY_KIND = {
    channel_data: TTL_CLASS.C3,
    work_scope: TTL_CLASS.C3, // ★ a3-ii
    collection_items: TTL_CLASS.C3, // ★ c2-a（`D-c2-2`=① · 60000 ms）
  };

  /* ══════════════════════════════════════════════════════════════════════
     2. 键规范（★ `§4.3` 格式 `<family>:<discriminator>` · `§4.4` 易错点）
     ══════════════════════════════════════════════════════════════════════ */
  var keyOf = {
    /* ★★★ 唯一公开键规范（a1）—— ★ **用 `channel.scope`，⛔ 不是 `channel.id`**。
       ★ 依据 `ADR-0025 · D3` 前置① 逐字：「频道页用 `channel.scope` 的 key」。 */
    channelData: function (scopeKey) {
      // ★ 归一：类型统一为字符串（§4.3 规则②）
      return 'channel_data:' + String(scopeKey);
    },
    /* ★★ `a3-ii`（`D16 ①`）—— `work_scope` 键族。
       ★ 与 `channelData` **同形**（`<family>:<disc>` · 恒等透传，⛔ 不解析值）。
       ★ 入参语义 = **`channelKey`**（契约 `:222`；★ `Q2` 裁决：不 rename，新增代码/文档统一 `channelId` 语义）。 */
    workScope: function (channelKey) {
      return 'work_scope:' + String(channelKey);
    },
    /* ★★★ `c2-a`（授权 `B-2`）—— `collection_items` 键族。
       ★ 与 `channelData` / `workScope` **同形**（`<family>:<disc>` · 恒等透传，⛔ 不解析值）。
       ★★ 入参语义 = **`collectionId`** —— 与 `UI_DATA.collectionItemsById` **同一命名空间**
         （★ `collection:<n>`，如 `'collection:7'`；`app.js:1346` `MOCK.collectionItems(collectionId)`
         与 `migrate.js:288` 反填键均为该形态 ⇒ ⛔ 本处**不归一、不解析**，只加前缀）。 */
    collectionItems: function (collectionId) {
      return 'collection_items:' + String(collectionId);
    },
  };

  /** 取键族（冒号前段）。★ `§4.3`：用 `family:disc` 而非裸 `disc` ⇒ 前缀失效才有意义。 */
  function familyOf(key) {
    var s = String(key);
    var i = s.indexOf(':');
    return i === -1 ? s : s.slice(0, i);
  }

  /** 键族 → `TTL`（★ 唯一查表入口）。未登记 ⇒ `undefined`（⛔ 不猜默认值）。 */
  function ttlOf(key) {
    var t = TTL_BY_KIND[familyOf(key)];
    return typeof t === 'number' ? t : undefined; // ★ Infinity 亦为 'number' ⇒ C1 可命中
  }

  /* ★★ `a3-ii`（`D16 ①`）—— **键族常量**（★ 唯一出处）。
     ★★ `a3-ii`（`D16 ①`）—— **键族常量**（★ 唯一出处）：`CHANNEL` ／ `SCOPE`。
     ★★★ `c2-a`（授权 `B-3`）：**＋1 族** `COLLECTION`
        （★ `A2II-Q1` 选择② 的"单支触发"语义由 `B-6` **显式改变** ⇒ 本族可被触发）。 */
  var FAM = {
    CHANNEL: 'channel_data',
    SCOPE: 'work_scope',
    COLLECTION: 'collection_items', // ★ c2-a
  };

  /* ══════════════════════════════════════════════════════════════════════
     3. 缓存（★ 内核权威 · `D3`）＋ 计数器
     ══════════════════════════════════════════════════════════════════════ */
  var MAX_KEYS = 64;

  var CACHE = new Map();
  var CLOCK = function () {
    return Date.now();
  };
  var SEQ = 0;
  var counters = {
    hits: 0,
    misses: 0,
    evicted: 0,
    wrapped: 0, // a1 未包装 ⇒ 恒 0；★★ `a3-ii`：`0/1` 语义**不变**（`D16 ②` · ⛔ 不累加）
    degraded: null, // a1 未接线 ⇒ 恒 null
  };

  /* ★★ `a3-ii`（`D16 ②`）—— **已包装目标名清单**（`string[]` · 初始 `[]`）。
     ★ 与 `wrapped`（`0/1` · "是否已包装"）**并存**：`wrapped` 语义不变，`targets` 补"包了哪些"。
     ⛔ 集合成员语义 —— ★ 工装**不得**用"数量"断言（⛔ 不绑数量）。 */
  var WRAP_TARGETS = [];

  /** `Entry` 形状（★ `§1.2` 冻结 —— 字段集合不得增删）。 */
  function makeEntry(key) {
    return {
      key: key,
      status: 'idle',
      source: 'fallback',
      data: null,
      error: null,
      fetchedAt: 0,
      expiresAt: 0,
      inflight: false,
      seq: 0,
    };
  }

  /** ★ 惰性 `TTL` 判定：读取时才算（⛔ 不设后台定时器 · `§1.5`）。 */
  function isExpired(entry, t) {
    if (!entry) return true;
    if (!entry.expiresAt) return true; // 从未成功取过
    if (entry.expiresAt === Infinity) return false; // ★ C1
    var now = typeof t === 'number' ? t : CLOCK();
    return now >= entry.expiresAt;
  }

  /** `fresh` = 已取到（`ready`/`empty`）且**未过期**。 */
  function isFresh(entry, t) {
    if (!entry) return false;
    if (entry.status !== 'ready' && entry.status !== 'empty') return false;
    return !isExpired(entry, t);
  }

  /** 空判定（★ 用于区分 `ready` / `empty`）—— ⛔ 不解释业务形状，只做最保守判断。 */
  function isEmptyData(data) {
    if (data === null || data === undefined) return true;
    if (Array.isArray(data) && data.length === 0) return true;
    return false;
  }

  /* ══════════════════════════════════════════════════════════════════════
     4. ★ a2 的接缝 —— 命中判定 / 结果提交（本批**仅经工装调用**）
     ══════════════════════════════════════════════════════════════════════ */

  /** ★★ 命中/未命中判定（a2 的 `ensure` 直接调用）：含 **TTL 惰性**与 **inflight 判定**。
   *  ★ 这是 `D12 · H-2`「可辨识判据 = `stats()` 计数」的**唯一计数点**。 */
  function resolve(key, t) {
    var e = CACHE.get(key);
    if (!e) {
      counters.misses += 1;
      return { hit: false, inflight: false, entry: undefined };
    }
    if (e.inflight) {
      // ★ 在途 ⇒ 交给 a2 复用同一 Promise（⛔ 不计入 hit/miss）
      return { hit: false, inflight: true, entry: e };
    }
    if (isFresh(e, t)) {
      counters.hits += 1;
      return { hit: true, inflight: false, entry: e };
    }
    counters.misses += 1;
    return { hit: false, inflight: false, entry: e };
  }

  /** ★★ 结果提交（a2 的 `ensure` 取回后调用）—— **门禁① 落点**。
   *  `outcome` = `{ ok:true, data }` | `{ ok:false, error }`
   *  ★★ **失败时：`status='error'`，但 `data` / `fetchedAt` / `expiresAt` / `source` 全部不动**
   *     ⇒ **绝不清空已有缓存**（宁可显示旧数据，不可白屏）。 */
  function commit(key, outcome) {
    var e = CACHE.get(key) || makeEntry(key);
    SEQ += 1;
    e.seq = SEQ;
    e.inflight = false;

    if (outcome && outcome.ok) {
      e.status = isEmptyData(outcome.data) ? 'empty' : 'ready';
      e.source = 'ipc';
      e.data = outcome.data === undefined ? null : outcome.data;
      /* ★★ `ADR-0029 · D29-3-c` —— ⛔ **`NOC` 不在此处施加**（★ 时序硬约束）：
         `MOCK.channelData` / `MOCK.scopeWorks` 是**读 `UI_DATA`** 的出口（`mock.js · M-2`），
         而本函数**先于** `plan.land()` 执行 ⇒ 此刻 `UI_DATA` 尚未写入 ⇒ 回读**必为空**
         （等价于恒等透传）；第二次取数时更会回读到 **`UI_DATA` 里的旧值**（陈旧数据风险）。
         ⇒ `NOC` 的施加点 = `land*` 之后（见 `nocSyncCache`）。 */
      e.error = null;
      e.fetchedAt = CLOCK();
      var ttl = ttlOf(key);
      e.expiresAt = typeof ttl === 'number' ? e.fetchedAt + ttl : 0;
    } else {
      /* ★★ 门禁①：失败**绝不清空** —— data 原样保留；source **保持原判定**。 */
      e.status = 'error';
      e.error =
        (outcome && outcome.error) || { code: 'internal', message: 'unknown error' };
    }

    CACHE.set(key, e);
    maybeEvict();
    return e;
  }

  /** 驱逐（★ `MAX_KEYS` 上限 ＋ 最旧 `fetchedAt` 优先）。
   *  ⛔ **不驱逐 `inflight` / `loading`**（否则"刚发出去就被驱逐"）；⛔ **不驱逐 `C1`**（`expiresAt === Infinity`）。 */
  function maybeEvict() {
    if (CACHE.size <= MAX_KEYS) return;
    var victims = [];
    CACHE.forEach(function (e, k) {
      if (e.inflight || e.status === 'loading') return;
      if (e.expiresAt === Infinity) return;
      victims.push({ k: k, at: e.fetchedAt || 0 });
    });
    victims.sort(function (a, b) {
      return a.at - b.at;
    });
    while (CACHE.size > MAX_KEYS && victims.length) {
      var v = victims.shift();
      if (CACHE.delete(v.k)) counters.evicted += 1;
    }
  }

  /* ══════════════════════════════════════════════════════════════════════
     5. 公开面（★ `D10` MVP：`keyOf.channelData` / `peek` / `invalidate` / `stats`）
     ══════════════════════════════════════════════════════════════════════ */

  /** ★ **纯读**：⛔ 不触发取数、⛔ 不发命令、⛔ 不改状态、⛔ 不计数。
   *  ★ 返回**浅拷贝**（⛔ 外部改动不得影响 `CACHE`）。 */
  function peek(key) {
    var e = CACHE.get(key);
    if (!e) return undefined;
    return {
      key: e.key,
      status: e.status,
      source: e.source,
      data: e.data,
      error: e.error,
      fetchedAt: e.fetchedAt,
      expiresAt: e.expiresAt,
      inflight: e.inflight,
      seq: e.seq,
    };
  }

  /** ★ **显式失效入口**（`D10`：**仅精确键** —— 前缀/谓词形态依 `D10` 暂缓）。
   *  ★ 只把 `status` 置回 `idle` ＋ 清 `expiresAt`；★★ **`data` 保留**（⛔ 不得删除 ⇒ 门禁①）。 */
  function invalidate(key) {
    var e = CACHE.get(key);
    if (!e) return 0;
    e.status = 'idle';
    e.expiresAt = 0;
    return 1;
  }

  /** ★ **验收可观测面** —— ⛔ 绝不返回 `data` 内容（防泄漏 / 防大对象）。
   *  ★ `calls` 依 `ADR-0028 · D12 · H-2`（`hits` / `misses` / `calls` 为唯一可信判据）。 */
  function stats() {
    var inflight = 0;
    CACHE.forEach(function (e) {
      if (e.inflight) inflight += 1;
    });
    return {
      keys: CACHE.size,
      inflight: inflight,
      hits: counters.hits,
      misses: counters.misses,
      calls: counters.hits + counters.misses,
      evicted: counters.evicted,
      wrapped: counters.wrapped,
      /* ★★ `a3-ii`（`D16 ②`）—— 已包装目标名（★ 浅拷贝，⛔ 外部改动不得影响内部）。
         ★ `wrapped` **保持 `0/1`**；`targets` 为**新增**字段（★ `stats()` 属内部面 ⇒ ⛔ 非公开面扩张）。 */
      targets: WRAP_TARGETS.slice(),
      degraded: counters.degraded,
    };
  }

  /* ══════════════════════════════════════════════════════════════════════
     6. ★★ a2 接线层 —— 取数适配 / 逐键落地 / 原 `renderChannel` 重入 / `ensure`
     ══════════════════════════════════════════════════════════════════════
     ★ 授权：`docs/T3_3_A2_IMPLEMENTATION_AUTHORIZATION.md`（2026-09-29 已签发）
     ★★ 本批完成判据 = **零行为变化** —— `a2` **不引入任何触发点**，`ensure` 无人调用
        ⇒ `stats().calls === 0`（见工装 `§11 · R-6` 自证）。★ 落地 / 重入**只在 `ensure` 被调用后**才可能发生。

     ★★ 与既有实现的语义**逐一对齐**（⛔ 不引入第二种写法）：
       · 取数  ↔ `bridge/migrate.js:372` `fetchInto(CHANNEL_CMD, { key: key }, …)` → `LUMORA.invokeSafe`
       · 落地  ↔ `bridge/migrate.js:190` `patchInto('channelData', key, value)`
       · 重入  ↔ `bridge/migrate.js:229` `rerenderChannelIfVisible(key)`
     ★ 全链路**不抛**：失败走三态（`commit` 的门禁①）⇒ UI 永不白屏。
     ══════════════════════════════════════════════════════════════════════ */

  /* ★ 契约 §4.1:220 —— `channel_data` 是 `a3-i` 的**唯一**命令（`D12` 单路径）。
     ★★ `a3-ii`（`D16 ①`）：＋1 个命令 `work_scope`（契约 §4.1:222）。
     ★★★ `c2-a`（授权 `B-4`）：＋1 个命令 `collection_items`（契约 §4.1:266）⇒ **命令字面量恰 3 个**
        （⛔ 不得出现第四个 —— 工装 `t3_3_query_core_check.mjs` 静态自证会断言）。
     ⛔ `work_by_kind` / `channel_get` **均不在本批**。 */
  var CHANNEL_CMD = 'channel_data';
  var WORK_SCOPE_CMD = 'work_scope';
  var COLLECTION_ITEMS_CMD = 'collection_items'; // ★ c2-a

  /** ★★ 在途 `Promise` 表（并发去重）。
   *  ⛔ **不挂在 `Entry` 上** —— `§1.2` 的 `Entry` 字段集合**已冻结**，不得增删。 */
  var INFLIGHT = new Map();

  /** `LUMORA` 就绪探测。★ `a2` **无触发点** ⇒ 调用必晚于 `bootstrap`；
   *  ⛔ **不轮询、不等待**（比轮询更简单且无定时器）。 */
  function lumoraOf() {
    var L = root && root.LUMORA;
    return L && typeof L.invokeSafe === 'function' ? L : null;
  }

  /** ★ `L1` —— **取数适配**：调 `LUMORA.invokeSafe`；★ **永不 reject**（失败 ⇒ `{ok:false,error}`）。
   *  ⚠ `LUMORA` 缺失（非浏览器 / 注入序异常）⇒ 静默降级为 `internal`（与 `bootstrap.js` 同精神）。 */
  function fetchChannelData(key) {
    var L = lumoraOf();
    if (!L) {
      return Promise.resolve({
        ok: false,
        error: { code: 'internal', message: 'LUMORA.invokeSafe 不可用' },
      });
    }
    return Promise.resolve()
      .then(function () {
        return L.invokeSafe(CHANNEL_CMD, { key: String(key) });
      })
      .then(function (res) {
        if (!res || !res.ok) {
          return { ok: false, error: (res && res.error) || { code: 'internal', message: 'unknown' } };
        }
        /* ★ 响应形状（契约 §4.1:220）：`{ data: ChannelData | null }` ⇒ 深一层取 `.data` */
        var d = res.data;
        return { ok: true, data: d && d.data !== undefined ? d.data : null };
      })
      .catch(function (e) {
        return {
          ok: false,
          error: { code: (e && e.code) || 'internal', message: String((e && (e.message || e)) || e) },
        };
      });
  }

  /** ★★ `a3-ii` —— `L1` **取数适配（第 2 族）**：`work_scope`（契约 §4.1:222）。
   *  ★ 与 `fetchChannelData` **同形**：⛔ 永不 reject；`LUMORA` 缺失 ⇒ 静默降级 `internal`。
   *  ★ 入参 **逐字** `{ channelKey: String(channelKey) }` —— ⛔ **不得混传** `collectionId`。
   *  ★ 响应形状 = `{ works: UiWork[] }` ⇒ 取 `.works`（与 `migrate.js:425` 同口径）。 */
  function fetchWorkScope(channelKey) {
    var L = lumoraOf();
    if (!L) {
      return Promise.resolve({
        ok: false,
        error: { code: 'internal', message: 'LUMORA.invokeSafe 不可用' },
      });
    }
    return Promise.resolve()
      .then(function () {
        return L.invokeSafe(WORK_SCOPE_CMD, { channelKey: String(channelKey) });
      })
      .then(function (res) {
        if (!res || !res.ok) {
          return { ok: false, error: (res && res.error) || { code: 'internal', message: 'unknown' } };
        }
        var d = res.data;
        return { ok: true, data: d && d.works !== undefined ? d.works : null };
      })
      .catch(function (e) {
        return {
          ok: false,
          error: { code: (e && e.code) || 'internal', message: String((e && (e.message || e)) || e) },
        };
      });
  }

  /** ★★★ `c2-a`（授权 `B-4`）—— `L1` **取数适配（第 3 族）**：`collection_items`（契约 §4.1:266）。
   *  ★ 与 `fetchWorkScope` **同形**：⛔ 永不 reject；`LUMORA` 缺失 ⇒ 静默降级 `internal`。
   *  ★★ 入参 **逐字** `{ id: String(id) }` —— ⛔ **不传 `limit`**（`D-c2-6` = ① · ⛔22）。
   *  ★ 响应形状 = `{ collection: UiCollection | null }` ⇒ 取 `.collection`
   *    （★ `null` = 合集不存在 ⇒ 四态之 A 态（`M-4`）：`commit` 置 `empty`，`land` ⛔ **不落地**）。 */
  function fetchCollectionItems(id) {
    var L = lumoraOf();
    if (!L) {
      return Promise.resolve({
        ok: false,
        error: { code: 'internal', message: 'LUMORA.invokeSafe 不可用' },
      });
    }
    return Promise.resolve()
      .then(function () {
        return L.invokeSafe(COLLECTION_ITEMS_CMD, { id: String(id) });
      })
      .then(function (res) {
        if (!res || !res.ok) {
          return { ok: false, error: (res && res.error) || { code: 'internal', message: 'unknown' } };
        }
        var d = res.data;
        return { ok: true, data: d && d.collection !== undefined ? d.collection : null };
      })
      .catch(function (e) {
        return {
          ok: false,
          error: { code: (e && e.code) || 'internal', message: String((e && (e.message || e)) || e) },
        };
      });
  }

  /* ══════════════════════════════════════════════════════════════════════
     ★★ `ADR-0029 · D29-3-c` —— `NOC`（Normalized Output Cache）接线
     ══════════════════════════════════════════════════════════════════════
     ★ 归一化的**唯一实现者**仍是 `prototype/mock.js` 的 `normWork`（`mock.js:1069-1077`）；
       本模块 ⛔ **不复制**任何归一化算法（`palette` 数组化 / 程序化回退 / 双桶记忆化 —— 均在 `mock.js`）。
     ★ 取径 ①「出口回读」：复用**既有公开出口** `window.MOCK.channelData` / `window.MOCK.scopeWorks`
       （`mock.js:1198` / `:1266-1277` / `:1314-1315`）⇒ ⛔ **零新增面**。
     ★★ **运行时**解析 `root.MOCK` —— ⛔ 不得在模块初始化期捕获
       （bridge 经 `src-tauri/src/lib.rs:612` 注入，早于 `prototype/index.html:340` 的 `mock.js`）。
     ★ 降级：`MOCK` 不可用 / 出口抛错 ⇒ 返回 `undefined` ⇒ 调用方**恒等透传**（`D29-5`）。
     ⚠ 定性：**Phase 1 过渡方案** —— ⛔ 不作为长期 `media-core` 架构先例（`D29-3-d` ·
       遗留 `KI-T33B-BOOTHYD-01` 记录 boot 侧暂缓）。 */

  /** ★ 运行时取出口归一化产物；不可用 ⇒ `undefined`（降级标记）。⛔ 模块内，⛔ 非公开面。 */
  function nocNormalize(kind, arg) {
    try {
      var M = (root && root.MOCK) || null;
      if (!M || typeof M[kind] !== 'function') return undefined;
      return M[kind](arg);
    } catch (e) {
      return undefined; /* ★ 降级：出口任何异常都不得冒泡（`D29-5`） */
    }
  }

  /** ★★ 出口回读（带守卫）—— **唯一**的"取归一化产物"入口。
   *  ⛔ **必须在落地之后调用**（出口读 `UI_DATA`）；未取得 / 守卫不通过 ⇒ **恒等透传**（`D29-5`）。
   *  @param {'channelData'|'scopeWorks'|'collectionItems'} kind 出口名
   *  @param {string} arg 业务入参（频道键／scope 键／合集 id；⛔ 非缓存键）
   *  @param {*} data 原始值（守卫基准 + 降级返回值）
   *  @returns {*} 归一化产物（守卫通过）或 `data`（恒等透传） */
  function nocReadback(kind, arg, data) {
    var v = nocNormalize(kind, arg);
    if (v === undefined || v === null) return data; /* 降级（`D29-5`） */
    if (kind === 'channelData') {
      if (typeof v !== 'object') return data;
      /* ★ 轻量同源校验：双方都有 `id` 则必须相等（⛔ 防原型 fallback 混入 `UI_DATA`） */
      var d = data && typeof data === 'object' ? data : null;
      if (!(v.id === undefined || !d || d.id === undefined || v.id === d.id)) return data;
      return v;
    }
    if (kind === 'scopeWorks') {
      /* ★ 同上：长度一致才采用（⛔ 防"未落地"被写成 `[]` 或原型数组） */
      if (!Array.isArray(v) || !Array.isArray(data) || v.length !== data.length) return data;
      return v;
    }
    /* ★★★ `c2-a`（授权 `B-5` · `D-c2-3` = ①）—— **`collection_items` 族**。
       ★ **采用回读产物 `v`**（数据链：`IPC → normalize → v → UI_DATA → cache`）
         ⇒ ⛔ **不新增 `id` 校验**（`D-c2-3`）、⛔ **不建 `collection` 特殊分支**（⛔20）。
       ★ 守卫仅有两道（与 `channelData` 同构的**最小**形态）：
         ① `v` 非 `null`/`undefined`（★ 上面首行已降级恒等透传 ——
            `MOCK.collectionItems` 在键缺失时**返回 `null`** ⇒ ⛔ 天然不覆盖 snapshot）；
         ② `v` 为对象形态（`UiCollection`）。
       ★ 空合集 `{ items: [] }` ⇒ 出口返回**非 `null`** 对象 ⇒ ✅ 正常采用（`M-4` B 态）。 */
    if (kind === 'collectionItems') {
      if (typeof v !== 'object') return data;
      return v;
    }
    return data;
  }

  /** ★★ 落地**之后**同步缓存值 —— **`NOC` 的真正施加点**。
   *  ★ 语义：**缓存值 ≡ `UI_DATA` 落地值**（`land*` 已完成出口回读 ⇒ 落地值**即**归一化产物）
   *    ⇒ ★ 取 `UI_DATA` 而非二次回读出口：⛔ 不重复调用出口、⛔ 不破坏 identity（同引用）。
   *  ★ `UI_DATA` 缺失 / 落地值仍为原始态 ⇒ **不动 `e.data`**（恒等透传，`D29-5`）。
   *  @param {string} k 缓存键（`<family>:<disc>`）
   *  @param {string} raw 业务键（频道键 / scope 键 / 合集 id）
   *  @param {string} fam 键族 */
  function nocSyncCache(k, raw, fam) {
    var ud = (root && root.UI_DATA) || null;
    if (!ud) return;
    var e = CACHE.get(k);
    if (!e) return;
    if (fam === 'channel_data') {
      var cd = ud.channelData ? ud.channelData[raw] : undefined;
      if (cd !== undefined && cd !== null) e.data = cd;
      return;
    }
    if (fam === 'work_scope') {
      var sw = ud.scopeWorks ? ud.scopeWorks[raw] : undefined;
      if (Array.isArray(sw) && sw.length > 0) e.data = sw;
    }
    /* ★★★ `c2-a`（授权 `B-5`）—— `collection_items` 族。
       ★ 同构：`e.data` ≡ `UI_DATA.collectionItemsById[raw]`（落地值 ＝ 出口归一化产物）。
       ★★ ⛔15：`null` / `undefined` ⇒ **绝不覆盖** `e.data`（⛔ 不清空已有快照）。
       ★ 空合集 `{ items: [] }` 为**非空对象** ⇒ ✅ 正常同步（`M-4` B 态）。 */
    if (fam === 'collection_items') {
      var ci = ud.collectionItemsById ? ud.collectionItemsById[raw] : undefined;
      if (ci !== undefined && ci !== null) e.data = ci;
    }
  }

  /** ★ `L2` —— **逐键落地**：写 `root.UI_DATA.channelData[key]`。
   *  ★ 与 `migrate.js · patchInto` 同语义：⛔ **不创建** `UI_DATA` / `UI_DATA.channelData` 本体。
   *  @returns {boolean} 是否写入成功 */
  function landChannelData(key, data) {
    var ud = (root && root.UI_DATA) || null;
    if (!ud || !ud.channelData || typeof ud.channelData !== 'object') return false;
    /* ★★ `ADR-0029 · D29-3-c` —— `NOC`：**先写原始值，再经出口回读**回写归一化产物。
       ★ 时序硬约束：出口读 `UI_DATA` ⇒ ⛔ **必须先写入再回读**（否则回读为空）。
       ★ 守卫全部在 `nocReadback` 内：同源 `id` / 长度一致 / 降级恒等透传（`D29-5`）。 */
    ud.channelData[key] = data; // ★ ① 先写原始值
    /* ★ ② 回读出口（`MOCK.*` 读 `UI_DATA` ⇒ 必须晚于 ①）⇒ ③ 回写归一化产物 */
    ud.channelData[key] = nocReadback('channelData', key, data);
    return true;
  }

  /** ★★ `a3-ii` —— `L2` **逐键落地（第 2 族）**：写 `root.UI_DATA.scopeWorks[channelKey]`。
   *  ★ 与 `migrate.js:187-198 patchInto('scopeWorks', key, value)` **同语义**：⛔ **不整体替换**对象本体。
   *  @returns {boolean} 是否写入成功 */
  function landWorkScope(channelKey, data) {
    var ud = (root && root.UI_DATA) || null;
    if (!ud || !ud.scopeWorks || typeof ud.scopeWorks !== 'object') return false;
    /* ★★ `ADR-0029 · D29-3-c` —— `NOC`：同上（先写原始值 → 出口回读 → 回写）。
       ★ `MOCK.scopeWorks` 在键缺失时返回 `[]` ⇒ `nocReadback` 以**长度一致**为守卫
         ⇒ ⛔ 防"未落地"被写成 `[]`、⛔ 防原型数组混入。 */
    ud.scopeWorks[channelKey] = data; // ★ ① 先写原始值
    /* ★ ② 回读出口 ⇒ ③ 回写。守卫（在 `nocReadback` 内）：`MOCK.scopeWorks` 在键缺失时返回 `[]`
       ⇒ 以**长度一致**为守卫 ⇒ ⛔ 防"未落地"被写成 `[]`、⛔ 防原型数组混入。 */
    ud.scopeWorks[channelKey] = nocReadback('scopeWorks', channelKey, data);
    return true;
  }

  /** ★★★ `c2-a`（授权 `B-4`）—— `L2` **逐键落地（第 3 族）**：写 `root.UI_DATA.collectionItemsById[id]`。
   *  ★ 与 `landWorkScope` **同语义**：⛔ **不整体替换**字典本体（⛔6）、⛔ **不创建** `UI_DATA` 本体。
   *  ★★ **四态（`M-4` · `D-c2-8` = ①）**：
   *    · **A `null` / `undefined`**（合集不存在）⇒ ⛔ **不落地**、⛔ **不覆盖已有 snapshot** ⇒ 直接 `false`；
   *    · **B `{ items: [] }`**（已知空合集）⇒ ✅ 正常落地；
   *    · **C `{ items: [ … ] }`** ⇒ ✅ 正常落地（经出口 `normWorks` 归一化）；
   *    · **D IPC `error`** ⇒ `ensure` 侧 ⛔ 不调用本函数（`commit` 已保留旧值）。
   *  @returns {boolean} 是否写入成功 */
  function landCollectionItems(id, data) {
    var ud = (root && root.UI_DATA) || null;
    if (!ud || !ud.collectionItemsById || typeof ud.collectionItemsById !== 'object') return false;
    /* ★★ `M-4` A 态 ⇒ ⛔ 不落地、⛔ 不覆盖 snapshot（`D-c2-8`=① · ⛔15） */
    if (data === null || data === undefined) return false;
    ud.collectionItemsById[id] = data; // ★ ① 先写原始值
    /* ★ ② 回读出口（`MOCK.collectionItems` 读 `UI_DATA` ⇒ 必须晚于 ①）⇒ ③ 回写归一化产物 */
    ud.collectionItemsById[id] = nocReadback('collectionItems', id, data);
    return true;
  }

  /** ★ `L2` —— **原 `renderChannel` 重入**：⛔ **不包装、不替换**（那是 `a3-i`），仅**运行期调用**。
   *  ★ 与 `migrate.js · rerenderChannelIfVisible` 同语义：只有"用户正停留在该频道"才重渲染。
   *  ⚠ `app.js` 顶层 `const state` **不挂 `window`**，且初始化期处于 **TDZ**（此时 `typeof` 会抛）
   *     ⇒ 全程 `try/catch` 兜底，失败**静默**（⛔ 不写 console）。
   *  @returns {boolean} 是否发生重入 */
  function rerenderChannelIfVisible(key) {
    try {
      if (typeof state === 'undefined' || !state || state.view !== key) return false;
      if (typeof root.renderChannel !== 'function') return false;
      /* ★★ a3-i（`D11 · I-2`）：重入**只准调 `ORIG`** ——
         ⛔ 绝不调 `root.renderChannel`：包装后那是 `wrapper` ⇒ 会**二次触发 `ensure`**
            ⇒ `stats().calls` 变 `2`（★ `calls = hits + misses`），破坏 `D15 ⑦` 的
            「`ARMED=true` ⇒ `calls === 1`」判据。
         ★ 未包装时 `root.__LUMORA_QUERY_ORIG__` 不存在 ⇒ **天然回落到原函数**（＝ `a2` 行为，逐字一致）。 */
      originOf()(key);
      return true;
    } catch (e) {
      return false;
    }
  }

  /** ★★ `a3-ii` —— `L2` **原 `renderGrid` 重入**（`D16 ③` **三元组判据**）。
   *
   *  ★★ 可见性 = 用户**此刻正停留**在该"完整库"页：
   *    ① `state.mode === 'library'`           —— 在完整库（⛔ 非频道页 / 非首页）
   *    ② `state.channel === channelId`        —— 同一频道
   *    ③ `(state.libraryCollection || null) === (collectionId || null)` —— 同一子视图
   *       （★ `null` 归一：`undefined` 与 `null` 视为同一"完整库"态）
   *
   *  ★ 与 `rerenderChannelIfVisible` 同精神：失败**静默**（⛔ 不写 console）；
   *  ★★ 重入**只准调 `ORIG`**（`I-2`）—— ⛔ 绝不调 `root.renderGrid`（包装后那是 wrapper ⇒ 二次触发 `ensure`）。
   *  @returns {boolean} 是否发生重入 */
  function rerenderGridIfVisible(channelId, collectionId) {
    try {
      if (typeof state === 'undefined' || !state) return false;
      if (state.mode !== 'library') return false; // ①
      if (state.channel !== channelId) return false; // ②
      if ((state.libraryCollection || null) !== (collectionId || null)) return false; // ③
      var o = originOfGrid();
      if (typeof o !== 'function') return false;
      o(channelId, collectionId);
      return true;
    } catch (e) {
      return false;
    }
  }

  /** ★★★ `c2-a`（授权 `B-4` · `D-c2-4` = ①）—— **`collection_items` 落地后的可见重入**。
   *
   *  ★★ 可见性 = 用户**此刻正停留**在该"合集视图"：
   *    ① `state.mode === 'library'`                                —— 在完整库（⛔ 非频道页 / 非首页）
   *    ② `(state.libraryCollection || null) === (cid || null)`      —— 同一合集子视图
   *    ③ `cid` **非空** —— ⛔ 空 ⇒ 属"完整库"分支（由 `work_scope` 族负责，⛔ 不重复重入）
   *
   *  ★ 与 `rerenderGridIfVisible` **同精神**：失败**静默**（⛔ 不写 console）；
   *  ★★ 重入**只准调 `ORIG`**（`I-2`）：⛔ 绝不调 `root.renderGrid`（包装后是 wrapper ⇒ 二次触发 `ensure`）；
   *  ★★ 频道取 **`state.channel`**（`renderGrid(channelId, collectionId)` 首参）—— `cid` 自身已定子视图。
   *  ★★ ⛔ **不扩大为全局重入**（`D-c2-4` · ⛔21）：既有两族的 `rerender` **逐字未改**。
   *  @returns {boolean} 是否发生重入 */
  function rerenderCollectionIfVisible(cid) {
    try {
      if (typeof state === 'undefined' || !state) return false;
      if (state.mode !== 'library') return false; // ①
      if (!cid) return false; // ③ ⛔ 空 ⇒ 完整库分支（`work_scope` 族）
      if ((state.libraryCollection || null) !== (cid || null)) return false; // ②
      var o = originOfGrid();
      if (typeof o !== 'function') return false;
      o(state.channel, cid); // ★ 只调 `ORIG`
      return true;
    } catch (e) {
      return false;
    }
  }

  /** ★★ `D-BH-1-e`（`T3.3-BOOTHYD-D-BH-1-E`）—— **ARMED → 当前可见 collection 自动续接 `ensure`**。
   *  ★ 目标：消除「migration settle **前**进入 collection view ⇒ `undefined` 永不前进」的**生命周期死端**。
   *     （`undefined` = **pre-query / not armed**，⛔ 不得建模为"永久 loading"；`ARMED` 置位后若仍可见 ⇒ 必须自动续接。）
   *  ★★ 可见性判据**逐字复用**既有 `rerenderCollectionIfVisible` 的语义（`H-5`）：
   *    ① `state.mode === 'library'`；② `state.libraryCollection` **非空**（⛔ 空 ⇒ 属 `work_scope` 族）。
   *  ★★ 只续接**当前可见的那一个**（`H-9`：⛔ 不批量 ⇒ 保**在途峰值 = 1**，⛔ 不与 `D-BH-2`=① 冲突）。
   *  ★★ ⛔ 绝不调 `root.renderGrid`（`H-6`：包装后是 wrapper ⇒ 二次触发 `ensure`）；
   *     ⛔ 不单独追加 `rerender`（`H-7`：`ensure` ④ 内部已含 `plan.rerender`）。
   *  ★★ 幂等自证：若该 collection 已被 boot 覆盖 ⇒ `ensure` ① `resolve()` 命中 ⇒ **零取数（no-op）**
   *     ⇒ 同一 `cid` 的 `collection_items` **恰好 1 次**（`H-11`）。
   *  ★★ 失败**静默**（⛔ 不 `console`）—— ★ 沿用 `rerenderGridIfVisible` / `rerenderCollectionIfVisible` 同精神；
   *     `state` 顶层 `const` **不挂 `window`**，初始化期可能处 **TDZ** ⇒ `typeof` 守卫 ＋ 整体 `try/catch`（`C-1`）。
   *  ★ 时序：**仅**在 `armNow()`（migration settle 之后）调用 ⇒ ⛔ 不构成 boot 预取（`H-10`）。
   *  @returns {boolean} 是否发起续接 */
  function resumeVisibleCollection() {
    try {
      if (typeof state === 'undefined' || !state) return false; // C-1
      if (state.mode !== 'library') return false; // C-2 ①
      var cid = state.libraryCollection || null;
      if (!cid) return false; // C-2 ② ⛔ 空 ⇒ `work_scope` 族（⛔ 不重复重入）
      ensure(cid, FAM.COLLECTION); // C-3
      return true;
    } catch (e) {
      return false;
    }
  }

  // Users can enter the full library before startup hydration settles. The
  // original render then captured an old snapshot while ARMED was false.
  // Resume only that visible scope; ensure() owns deduplication and repainting.
  function resumeVisibleScope() {
    try {
      if (typeof state === 'undefined' || !state) return false;
      if (state.mode !== 'library' || state.libraryCollection) return false;
      if (typeof state.channel !== 'string' || !state.channel) return false;
      ensure(state.channel, FAM.SCOPE);
      return true;
    } catch (e) { return false; }
  }

  /* ★★ `a3-ii`（`D16` · ★★ **最大重构点**）—— **键族分派表**。
     ★ 原 `ensure` **硬编码单族**（写死 `keyOf.channelData` / `fetchChannelData` /
       `landChannelData` / `rerenderChannelIfVisible`）⇒ ★ **改为按族分派**。
     ⚠ ★★ **`channel_data` 单族行为必须逐字保持**（★ `W-4` 不回归闸：`calls===1` ＋ 入参逐字）。
     ★ `work_scope` 族的重入固定传 `collectionId = null` —— ★ 因为该族**只在** `collectionId`
       为 `null`（完整库）分支被触发（`A2II-Q1` 选择 ② · **单支触发**）。 */
  var FAMILY_PLAN = {
    channel_data: {
      keyOf: function (raw) {
        return keyOf.channelData(raw);
      },
      fetch: function (raw) {
        return fetchChannelData(raw);
      },
      land: function (raw, data) {
        return landChannelData(raw, data);
      },
      rerender: function (raw) {
        return rerenderChannelIfVisible(raw);
      },
    },
    work_scope: {
      keyOf: function (raw) {
        return keyOf.workScope(raw);
      },
      fetch: function (raw) {
        return fetchWorkScope(raw);
      },
      land: function (raw, data) {
        return landWorkScope(raw, data);
      },
      rerender: function (raw) {
        return rerenderGridIfVisible(raw, null);
      },
    },
    /* ★★★ `c2-a`（授权 `B-4`）—— **第 3 槽** `collection_items`。
       ★ 四职能与既有两槽**同构**：`keyOf` / `fetch` / `land` / `rerender`。
       ★ `fetch` ⇒ `fetchCollectionItems`（⛔ 不传 `limit`，`D-c2-6`=①）；
       ★ `land` ⇒ `landCollectionItems`（四态依 `M-4`）；
       ★ `rerender` ⇒ `rerenderCollectionIfVisible`（`D-c2-4`=① · ⛔ 不扩大为全局）。 */
    collection_items: {
      keyOf: function (raw) {
        return keyOf.collectionItems(raw);
      },
      fetch: function (raw) {
        return fetchCollectionItems(raw);
      },
      land: function (raw, data) {
        return landCollectionItems(raw, data);
      },
      rerender: function (raw) {
        return rerenderCollectionIfVisible(raw);
      },
    },
  };

  /** ★★★ `ensure(key, family)` —— ★ **`a2` 唯一新增公开面**（`D10` 覆盖 `D8`）。
   *
   *  @param {string} key 频道键（★ **原始值**，如 `'movie'`）——
   *        与 `UI_DATA.channelData[key]` / `renderChannel(key)` **同一命名空间**；
   *        ⛔ **不接受**已归一化的 `channel_data:` 前缀键（须传原始频道 key）。
   *  @param {string} [family='channel_data'] ★★ `a3-ii`：键族 —— `'channel_data'` | `'work_scope'`；
   *        ★★★ `c2-a`（`B-6`）：＋ `'collection_items'`。
   *        ★ **默认 `channel_data`** ⇒ `ensure('movie')` 与 `a2`/`a3-i` **逐字等价**（`W-4` 不回归闸）。
   *        ⛔ 未登记族 ⇒ **不发任何命令**（保守：`undefined`，⛔ 不猜命令）。
   *  @returns {Promise<object>} `Entry` 快照（`peek()` 形状）；★ **永不 reject**
   *        （失败 ⇒ `status='error'` 且**保留旧 `data`** ＝ 门禁①）
   *
   *  流程：① `resolve()` 命中 ⇒ **零取数**直接返回；② 在途 ⇒ **复用同一 `Promise`**；
   *        ③ 先**登记在途**（`inflight = true` / `status = 'loading'`）⇒ 使 `resolve` 的在途分支生效；
   *        ④ 取数 → `commit` → 落地 → 重入（★ 三处均**按族分派**）。
   */
  function ensure(key, family) {
    var raw = key;
    /* ★★ ①′ 键族分派（`a3-ii`）—— ★ 经 `familyOf` 归一（取冒号前段）⇒ 未登记族得到 `undefined`。 */
    var fam = familyOf(String(typeof family === 'string' && family ? family : FAM.CHANNEL));
    var plan = FAMILY_PLAN[fam];
    if (!plan) return Promise.resolve(undefined); // ⛔ 未登记族 ⇒ 零命令（⛔ 不猜）

    var k = plan.keyOf(raw);

    /* ① 命中（`TTL` 内）⇒ 零取数。★ 唯一计数点在 `resolve`，此处**不得**重复计数。 */
    var r = resolve(k);
    if (r.hit) return Promise.resolve(peek(k));

    /* ② 在途 ⇒ 复用同一 `Promise`（★ 并发去重；⛔ 不重复发起命令）。 */
    var pending = INFLIGHT.get(k);
    if (pending) return pending;

    /* ③ 发起取数 —— ★ 先**登记在途**（`inflight = true` / `status = 'loading'`），再发命令。
       ★★ 这一步是 `§4` `resolve()` 的 `inflight` 分支**生效的前提**：没有它，
          并发第二次调用仍会因"缓存中尚无条目"而**重复计 `misses`**
          （★ `a1` 留下的接缝 —— `resolve` 注释已写明"在途 ⇒ 交给 a2 复用，⛔ 不计 hit/miss"）。
       ⚠ `Entry` 形状**未变**（`inflight` 字段本就存在，`§1.2` 冻结项不增删）；
          `loading` 是 `§1.5` 的**合法状态**（`idle | loading | ready | empty | error`）。 */
    var e0 = CACHE.get(k) || makeEntry(k);
    e0.inflight = true;
    e0.status = 'loading';
    CACHE.set(k, e0);

    /* ★★ `D-BH-1-b`（授权 `T3.3-BOOTHYD-D-BH-1-UI · Q-B`）—— `FAM.COLLECTION` **首次进入 loading**
       ⇒ 触发**一次** `ORIG` rerender（★ 目的：让 `-b`③ 局部 loading **有呈现机会**）。
       ★★ 限域 `fam === FAM.COLLECTION` ⇒ ⛔ 不改变 `channel_data` / `work_scope` 行为（`H-U9`）。
       ★★ 只经 `plan.rerender`（⇒ `rerenderCollectionIfVisible` ⇒ 内部**只调 `ORIG`**）（`H-U10`）；
       ⛔ **严禁** `root.renderGrid`（包装后是 wrapper ⇒ 二次进入 `ensure`）。
       ★ ⛔ **不产生第二次 IPC** —— `ORIG` 内**无** `ensure` 触发 ⇒ `stats().calls` **不变**、
         `INFLIGHT` 条目数不变 ⇒ `inflight` **峰值仍 = 1**（`H-U11`）。
       ★ 失败**静默**（⛔ 不 `console`）⇒ ⛔ 不得因渲染异常中断取数链路（`H-U12`）。
       ⚠ 已知副作用：同 cid 一次取数 ⇒ `ORIG renderGrid` **2 次**（③loading ＋ ④land 成功），**已知并接受**。 */
    if (fam === FAM.COLLECTION) {
      try {
        plan.rerender(raw);
      } catch (e) { /* ★ 静默 */ }
    }

    /* ④ 取数（★ 按族分派）。★ 全链路不抛 ⇒ 本 `Promise` **永不 reject**。 */
    var p = plan.fetch(raw).then(function (outcome) {
      commit(k, outcome); // ★ 门禁①：失败只置 `error`，**不动** data / fetchedAt / expiresAt / source
      if (outcome.ok) {
        plan.land(raw, outcome.data); // ★ 逐键落地（按族）⇒ 内含 `NOC` 出口回读
        /* ★★ `ADR-0029 · D29-3-c` —— `NOC` 缓存值同步（★ **必须在 `land` 之后**）：
           缓存值 ≡ `UI_DATA` 落地值（＝ 出口归一化产物）⇒ `peek*` 与出口**同构**。
           ⛔ 若放在 `commit` 内 ⇒ `UI_DATA` 未写入（`MOCK.*` 读 `UI_DATA`）⇒ 回读为空/陈旧。 */
        nocSyncCache(k, raw, fam);
        plan.rerender(raw); // ★ 重入（按族 · 只调 `ORIG`）
      }
      return peek(k); // 三态快照（`ready` / `empty` / `error`）
    });

    INFLIGHT.set(k, p);
    var done = function () {
      INFLIGHT.delete(k);
    };
    p.then(done, done); // ★ settle 后清理（⛔ 不可在 `commit` 前删 —— 否则并发会重发命令）
    return p;
  }

  /* ══════════════════════════════════════════════════════════════════════
     7. ★★★ a3-i 触发层（`L3`）—— `waitFor` ＋ 函数包装 ＋ armed gate
     ══════════════════════════════════════════════════════════════════════
     ★ 授权：`docs/T3_3_A3I_IMPLEMENTATION_AUTHORIZATION.md`（2026-09-29 已签发）
     ★★ 生命周期 = `D11` **五阶段 ＋ 四条不变量**；★ 授权面披露 = `D8.1`
        （★ **运行期替换全局绑定**，⛔ **不改 `app.js` 文件**）。
     ⚠★ **脆弱点**：本层假设 `root.renderChannel` **仍是 `app.js` 顶层的函数声明**
        （⇒ 自动成为 `globalThis` 属性）。若未来改为 IIFE 内私有 ⇒ **静默降级**
        （`stats().degraded = 'render seam missing'`，⛔ 绝不 throw）。
     ══════════════════════════════════════════════════════════════════════ */

  var WRAP_NAME = 'renderChannel';
  var WAIT_TIMEOUT_MS = 8000; // ★ 与 `migrate.js · waitForUi` 同量级

  /* ★★ `a3-ii`（`D8.1` 授权面披露）：**包装目标由 `1` 变 `2`** ——
     ★ `renderChannel`（`a3-i` 已有）＋ ★★ **`renderGrid`（本批新增）**。
     ⛔ **`renderHome` 始终不包**（`D8.1` 明令）。 */
  var WRAP_TARGET_NAMES = ['renderChannel', 'renderGrid'];

  /** ★★ 真身分键 —— ★ `renderChannel` **逐字沿用** `a3-i` 的 `__LUMORA_QUERY_ORIG__`
   *  （★ 兼容 `a3-i` 已验收断言 `W-1`）；其余目标按 `__LUMORA_QUERY_ORIG__<name>` 分键。 */
  function origKeyOf(name) {
    return name === 'renderChannel' ? '__LUMORA_QUERY_ORIG__' : '__LUMORA_QUERY_ORIG__' + name;
  }

  /** ★★ wrap once 标记分键（同 `origKeyOf` 的分键规则）。 */
  function wrappedKeyOf(name) {
    return name === 'renderChannel' ? '__LUMORA_QUERY_WRAPPED__' : '__LUMORA_QUERY_WRAPPED__' + name;
  }

  /** ★★ armed gate（`D11 · I-4`）：迁移 `Promise` settle **之前**恒 `false` ——
   *  wrapper 只透传 `ORIG`、⛔ 不触发 `ensure`。
   *  ★★ **⛔ 不引入 `waitFor(LUMORA)`**（`D15 ①`：单一时序权威 = 本闸）。
   *  ★★ `a3-ii`：**两目标共用同一 armed gate**（`I-4` · ⛔ 不建第二套时序权威）。 */
  var ARMED = false;

  /** 闭包内保存的真身（★ 同时落 `root.__LUMORA_QUERY_ORIG__`，排障可见 · `D11` 阶段②）。
   *  ★★ `a3-ii`：`ORIG` = `renderChannel` 真身（`a3-i` 兼容）；**全部目标**真身见 `ORIGS`。 */
  var ORIG = null;
  var ORIGS = {};

  /** 轮询等待（★ 与 `migrate.js:127 waitFor` **同实现**：`setTimeout(tick, 50)` ＋
   *  `try/catch` 兜底 ＋ **永不 reject**）。 */
  function waitFor(fn, timeoutMs) {
    var started = Date.now();
    return new Promise(function (resolve) {
      (function tick() {
        var ok = false;
        try {
          ok = !!fn();
        } catch (e) {
          ok = false;
        }
        if (ok) return resolve(true);
        if (Date.now() - started >= timeoutMs) return resolve(false);
        setTimeout(tick, 50);
      })();
    });
  }

  /** ★ **只一个降级值**（`D15 ②`）。⛔ 不 throw（沿 `bootstrap.js` 纪律）。 */
  function degradeSeam() {
    counters.degraded = 'render seam missing';
  }

  /** ★★ `I-2` 重入真身解析（按目标名）—— 包装后 = 真身；未包装 = 当前绑定。
   *  ⛔ 绝不能返回 `root[name]` 的 wrapper（否则重入会**二次触发 `ensure`**）。 */
  function originOfName(name) {
    var o = root && root[origKeyOf(name)];
    return typeof o === 'function' ? o : (root && root[name]);
  }

  /** ★★ `I-2` 重入真身解析（`renderChannel`）—— ★ `a3-i` **逐字保留**（工装 `§10` 静态断言依赖此形态）。 */
  function originOf() {
    return originOfName('renderChannel');
  }

  /** ★★ `a3-ii` —— `renderGrid` 重入真身解析。 */
  function originOfGrid() {
    return originOfName('renderGrid');
  }

  /** ★★ `wrapper` 体（★ `D11` **唯一合法形态**）——
   *  ① 先 `ORIG.apply`（不打断渲染时序）② `ARMED` 才触发 `ensure`（**包 `try/catch`**）
   *  ③ **必须 `return r`**。 */
  function makeWrapper(orig) {
    var wrapper = function () {
      var r = orig.apply(this, arguments); // ① 先透传执行（渲染旧值）
      if (ARMED) {
        try {
          var k = arguments[0];
          if (typeof k === 'string' && k) ensure(k); // ② 再触发（★ 仅合法 key 才发）
        } catch (e) {
          /* ⛔ 静默：初始化脚本抛错会连累整页（`bootstrap.js` 纪律） */
        }
      }
      return r; // ③ 透传返回值
    };
    wrapper.__LUMORA_WRAPPER__ = true; // ★ `I-3` 第二道闸的识别标记
    return wrapper;
  }

  /** ★★ `a3-ii` —— **`renderGrid` 的 wrapper 体**（★ 与 `makeWrapper` **同形态**：
   *  ① 先 `ORIG.apply` ② `ARMED` 才触发 ③ **`return r`**）。
   *
   *  ★★★ **双支触发**（★★ `c2-a` 授权 `B-6` —— **显式改变** `A2II-Q1` 选择② 的"单支触发"）：
   *    · `collectionId` 为 `null` / `undefined`（**完整库**）⇒ 发 **`work_scope`**（★ 逐字保留）；
   *    · `collectionId` **有值**（**合集视图**）⇒ ★ **＋发 `collection_items`**（`c2-a` 新增）。
   *  ★⛔ 既有"完整库"分支的判据与调用**逐字保留**（`W-4` 不回归闸）。 */
  function makeGridWrapper(orig) {
    var wrapper = function () {
      var r = orig.apply(this, arguments); // ① 先透传执行（渲染旧值）
      if (ARMED) {
        try {
          var id = arguments[0]; // `channelId`
          var cid = arguments[1]; // `collectionId`
          if (typeof id === 'string' && id && (cid === null || cid === undefined)) {
            ensure(id, FAM.SCOPE); // ②a 完整库分支（★ 逐字保留，⛔ 不改判据）
          } else if (typeof id === 'string' && id && cid) {
            /* ★ ②b 合集视图分支（`c2-a` 新增）：`cid` 真值 ⇒ 发 `collection_items`。
               ★ `cid` 用**真值**判定 ⇒ `''` 与既有一致（⛔ 不触发），不引入新行为。 */
            ensure(cid, FAM.COLLECTION);
          }
        } catch (e) {
          /* ⛔ 静默：初始化脚本抛错会连累整页（`bootstrap.js` 纪律） */
        }
      }
      return r; // ③ 透传返回值
    };
    wrapper.__LUMORA_WRAPPER__ = true;
    return wrapper;
  }

  /** ★★ `a3-ii` —— **双目标 wrapper 构造分派**（⛔ 无 `renderHome`）。 */
  var WRAP_PLAN = {
    renderChannel: function (orig) {
      return makeWrapper(orig);
    },
    renderGrid: function (orig) {
      return makeGridWrapper(orig);
    },
  };

  /** ★★ `a3-ii` —— **单目标安装**（`D11` 阶段②③④）：保存真身 → 判重（wrap once）→ 替换。
   *  @param {string} name 目标名（`'renderChannel'` | `'renderGrid'`）
   *  @returns {boolean} 该目标是否处于"已包装"状态
   *  ★ 幂等：已包装 ⇒ 直接 `true`（⛔ 不二次包装 · `I-1`）。 */
  function installOne(name) {
    var make = WRAP_PLAN[name];
    if (!root || !make || typeof root[name] !== 'function') return false; // 阶段① 未就绪 / 非授权目标
    if (root[wrappedKeyOf(name)]) return true; // 阶段③ wrap once
    var orig = root[name]; // 阶段② 先取真身
    if (orig.__LUMORA_WRAPPER__ === true) {
      // ★ `I-3` 第二道闸：真身体检（专拦"标记被清、函数仍是 wrapper"的异常路径）
      degradeSeam();
      return false;
    }
    var wrapper = make(orig);
    ORIGS[name] = orig;
    if (name === 'renderChannel') ORIG = orig; // ★ `a3-i` 兼容
    root[origKeyOf(name)] = orig; // ★ 排障与跨脚本可见（⛔ 不只放闭包）
    root[name] = wrapper; // 阶段④ 替换（★ `D8.1` 运行期替换全局绑定）
    root[wrappedKeyOf(name)] = { key: name, at: new Date().toISOString() };
    if (WRAP_TARGETS.indexOf(name) === -1) WRAP_TARGETS.push(name); // ★ `D16 ②` `targets`
    return true;
  }

  /** ★★ `installWrap`（`D11` 阶段②③④）—— ★★ `a3-ii`：**单目标 → 双目标**。
   *  @returns {boolean} 是否处于"已包装"状态
   *  ★ 幂等：已包装 ⇒ 直接 `true`（⛔ 不二次包装 · `I-1`）。
   *  ★★ 主接缝仍 = `renderChannel`（`a3-i` 语义**逐字保留**）；
   *     ★ `renderGrid` **允许缺席** ⇒ 静默跳过（⛔ 不因此整体降级）。 */
  function installWrap() {
    if (!root || typeof root.renderChannel !== 'function') return false; // 阶段① 未就绪
    var okChannel = installOne('renderChannel');
    installOne('renderGrid'); // ★ `a3-ii`：第二个目标（缺席 ⇒ 静默跳过）
    if (!okChannel) return false;
    /* ★★ `D16 ②`：`wrapped` **保持 `0/1` 语义**（⛔ **不累加**为 2）；
       ★ "包了哪些目标"由 `stats().targets` 表达（⛔ 不绑数量）。 */
    counters.wrapped = 1;
    return true;
  }

  /** ★★ `unwrap`（`D11` 阶段⑤）—— **运行期即时还原**（★ 不停机）。
   *  ★★ `a3-ii`：**同时还原 2 个目标** ＋ 清两标记 ＋ `wrapped = 0` ＋ **`targets` 复位 `[]`**。
   *  @returns {boolean} 是否发生了还原
   *  ★ 还原后**可再次包装**（`installWrap` 阶段② 会重新取真身，天然满足）。 */
  function unwrap() {
    try {
      if (!root || !root.__LUMORA_QUERY_WRAPPED__) return false;
      var names = WRAP_TARGETS.slice();
      for (var i = 0; i < names.length; i++) {
        var n = names[i];
        var o = root[origKeyOf(n)];
        if (typeof o === 'function') root[n] = o;
        delete root[wrappedKeyOf(n)]; // ★ 删标记（⛔ 否则下次误判"已包装"）
        delete root[origKeyOf(n)];
        delete ORIGS[n];
      }
      ORIG = null;
      WRAP_TARGETS.length = 0; // ★ `D16 ②`：`targets` 复位 `[]`
      counters.wrapped = 0;
      return true;
    } catch (e) {
      return false;
    }
  }

  /** ★★ armed gate 上膛（`D11 · I-4`）—— ★ **`then(arm, arm)` 双分支**
   *  （⛔ 只在 fulfilled 上膛 ⇒ 迁移异常时 `lazy` **永久失效**）。 */
  function armNow() {
    ARMED = true;
    /* ★★ `D-BH-1-e`：`armNow` 是 `ARMED` 置位的**唯一出口**（`armOnMigration` 的 `then(armNow, armNow)` 双分支）
       ⇒ 挂此处 = 与条文**逐字对应**（⛔ 不建第二套时序权威 · `I-4` · `D15 ①`）。
       ★ 续接发生在 settle **之后** ⇒ ⛔ 不构成 boot 预取（`H-10`）。 */
    resumeVisibleCollection(); // ← ★ 本批唯一新增行
    resumeVisibleScope();
  }

  function armOnMigration() {
    var p = root && root.__LUMORA_MIGRATION_PROMISE__;
    if (p && typeof p.then === 'function') {
      p.then(armNow, armNow); // ★ 双分支
      return true;
    }
    // ★ 无迁移信号（非浏览器 / 迁移层缺席）⇒ ⛔ **不上膛**（保守：宁可 `lazy` 不发生，
    //   也绝不绕开 `I-4` 而在 boot 窗口期内误触发 ⇒ 那就是 boot 预取，违反 `D2`）。
    return false;
  }

  /** ★★ 挂 `LUMORA.query` —— ★ **白名单两项**：`unwrap` ＋ `peek`
   *  （`D15 ③` ＋ ★★ **`ADR-0028 v1.5 · D17`**（2026-10-04 批准））。
   *  ★ **白名单**：`unwrap` · `peek` · `peekChannel` · `peekScope`（`D17` ＋ `D18`）
   *  ⛔ **黑名单**：`ensure`/`refresh`/`stats`/`invalidate`/`keyOf`
   *  ⛔ **禁止**以 `_internal` / `__LUMORA_QUERY_CORE__` 作为公开读取路径。
   *  （★★ 任何**新增**公开面仍须**重新 ADR 裁决**。） */
  function mountQueryApi() {
    try {
      var L = lumoraOf();
      if (!L) return false;
      if (!L.query || typeof L.query !== 'object') L.query = {};
      L.query.unwrap = unwrap;
      /* ★★ `ADR-0028 v1.5 · D17`（2026-10-04 批准）：公开 `peek`（只读三态快照 · ⛔ 不改状态）。 */
      L.query.peek = peek;
      /* ★★ `ADR-0028 v1.6 · D18`（2026-10-04 批准）：**业务语义门面** —— 内部构造 key 后调 `peek`。
         ⛔ 不公开 `keyOf`；⛔ 不改 `peek` 单参语义；★ 仅覆盖已有两族（`D18 ②-e`）；
         ⛔ 不作为未来 query API 扩展入口（`D18 ②-f`）。 */
      L.query.peekChannel = function (scopeKey) { return peek(keyOf.channelData(scopeKey)); };
      L.query.peekScope = function (channelKey) { return peek(keyOf.workScope(channelKey)); };
      /* ★★ `ADR-0028 v1.7 · D19`（2026-10-06 签认 · 授权 `T3.3-BOOTHYD-D-BH-1-UI · D-2`）
         —— `collection_items` 业务语义门面（★ `D19 ①` · 本批公开面增量**恰为 1 项**）。
         ★ 内部自行构造 key 后调 `peek`；⛔ 不公开 `keyOf`；⛔ 不改 `peek` 单参语义；
         ⛔ 不触发取数（⛔ 不调 `ensure`）；⛔ 硬编码 key 前缀 —— 键构造唯一出处 = `keyOf.collectionItems`。
         ★ 只读：⛔ 不发 IPC · ⛔ 不改 `Entry.status` · ⛔ 不计数。
         ★ 非法输入（`null` / `undefined` / `''` / 非字符串）⇒ **沿用** `peekChannel` / `peekScope` 既有输入语义：
           不校验 · 不抛错 · 不补默认值，经 `String()` 归一后恒等透传查 `CACHE` ⇒ 未命中 ⇒ `undefined`（`D19 ⑦-l`）。
         ★ 未命中 ⇒ `undefined`（= pre-query / not armed，⛔ 不得建模为"永久 loading"，与 `loading` **严格分态**）。 */
      L.query.peekCollection = function (collectionId) { return peek(keyOf.collectionItems(collectionId)); };
      return true;
    } catch (e) {
      return false;
    }
  }

  /** ★★ 启动（`D11` 阶段①→④→⑤ 的一次性编排）。
   *  ① `waitFor(renderChannel)` ② 安装包装 ③ 上膛 ④ 挂 `unwrap`。
   *  ★ 超时 ⇒ **不包装 ＋ 静默降级**（⛔ 不 throw）。 */
  function boot() {
    return waitFor(function () {
      return !!(root && typeof root.renderChannel === 'function');
    }, WAIT_TIMEOUT_MS).then(function (ok) {
      if (!ok) {
        degradeSeam();
        return false;
      }
      installWrap();
      mountQueryApi();
      armOnMigration();
      return true;
    });
  }

  /* ══════════════════════════════════════════════════════════════════════
     8. 导出 —— ★★ **只挂 `LUMORA.query.unwrap()`**（`D15 ③`）
     ══════════════════════════════════════════════════════════════════════ */
  var api = {
    _version: VERSION,
    _phase: PHASE,
    keyOf: keyOf,
    peek: peek,
    invalidate: invalidate,
    stats: stats,
    /* ★★ a2 —— 取数入口（`D10` 覆盖 `D8`）；⛔ `get`/`refresh`/`subscribe` 一律**不导出**（工装 `§1` 断言）。 */
    ensure: ensure,
    /* ★★★ a3-i —— **运行期回退**（★ `D15 ③`：**唯一挂到 `LUMORA.query` 的项**）。 */
    unwrap: unwrap,
    /* ⛔ 内部面 —— 仅供工装与 a2/a3-i 使用，**不对外承诺** */
    _internal: {
      MAX_KEYS: MAX_KEYS,
      TTL_CLASS: TTL_CLASS,
      TTL_BY_KIND: TTL_BY_KIND,
      familyOf: familyOf,
      ttlOf: ttlOf,
      isExpired: isExpired,
      isFresh: isFresh,
      isEmptyData: isEmptyData,
      resolve: resolve,
      commit: commit,
      /* ★ a3-i 观测/驱动接缝（⛔ 非公开面 · 仅工装） */
      originOf: originOf,
      /* ★★ a3-ii 观测/驱动接缝（⛔ 非公开面 · 仅工装） */
      originOfGrid: originOfGrid,
      origKeyOf: origKeyOf,
      wrappedKeyOf: wrappedKeyOf,
      WRAP_TARGET_NAMES: WRAP_TARGET_NAMES,
      FAMILY_PLAN: FAMILY_PLAN,
      FAM: FAM,
      /** @returns {string[]} 已包装目标名（★ `D16 ②`：`targets` 的权威来源） */
      __targets: function () {
        return WRAP_TARGETS.slice();
      },
      __origOf: function (name) {
        return ORIGS[name];
      },
      __installOne: installOne,
      __installWrap: installWrap,
      __armOnMigration: armOnMigration,
      __setArmed: function (v) {
        ARMED = !!v;
      },
      __armState: function () {
        return { armed: !!ARMED, wrapped: counters.wrapped, degraded: counters.degraded };
      },
      __boot: function (timeoutMs) {
        return waitFor(function () {
          return !!(root && typeof root.renderChannel === 'function');
        }, typeof timeoutMs === 'number' ? timeoutMs : WAIT_TIMEOUT_MS).then(function (ok) {
          if (!ok) {
            degradeSeam();
            return false;
          }
          installWrap();
          mountQueryApi();
          armOnMigration();
          return true;
        });
      },
      __setClock: function (fn) {
        CLOCK = typeof fn === 'function' ? fn : function () { return Date.now(); };
      },
      __reset: function () {
        unwrap(); // ★ 先还原（若有包装）—— 保证测试隔离
        CACHE.clear();
        INFLIGHT.clear(); // ★ a2：在途表同批清空（测试隔离）
        SEQ = 0;
        ARMED = false; // ★ a3-i：armed gate 复位
        ORIG = null;
        ORIGS = {}; // ★ a3-ii：双目标真身表复位
        WRAP_TARGETS.length = 0; // ★ a3-ii：`targets` 复位 `[]`
        counters = { hits: 0, misses: 0, evicted: 0, wrapped: 0, degraded: null };
        CLOCK = function () { return Date.now(); };
      },
      __cacheSize: function () {
        return CACHE.size;
      },
      __inflightSize: function () {
        // ★ a2 观测接缝（⛔ 非公开面）：验证 settle 后**在途表清零**
        return INFLIGHT.size;
      },
    },
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.__LUMORA_QUERY_CORE__ = api;

  /* ★★ 自动启动（★ 仅浏览器注入路径）——
     ★ Node/CommonJS（工装 `require`）**不自动 boot** ⇒ 由工装显式驱动（避免 8 s 空等）。
     ★ 注入序：`bridge → compat → migrate → **query-core** → bootstrap` ⇒ 此刻
       `renderChannel`（来自 `app.js`）与 `__LUMORA_MIGRATION_PROMISE__`（来自 `bootstrap`）
       **都尚未就绪** ⇒ 全靠 `waitFor` 等 `renderChannel`（★ 到那时 `bootstrap` 必已执行）。 */
  if (!(typeof module !== 'undefined' && module.exports)) {
    try {
      boot();
    } catch (e) {
      /* ⛔ 静默（沿 `bootstrap.js` 纪律） */
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
