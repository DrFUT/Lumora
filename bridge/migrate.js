/* Lumora · Phase 2 数据迁移（P10 · T2.4 / T2.5）—— **逐块把 UI_DATA 切到 IPC**
 *
 * 为什么单独一个文件：`bridge/ipc-bridge.js` / `compat-adapter.js` / `bootstrap.js` 有一条硬不变量
 * —— **不得硬编码任何契约命令名**（T2.0 验收断言）。Phase 2 的迁移**必然**要点名命令，
 * 所以把它隔离到这里：**bridge 三件套保持命令无关，命令字面量只出现在迁移层**。
 *
 * 注入顺序（见 `src-tauri/src/lib.rs`）：bridge → compat → migrate → **bootstrap**。
 * （migrate 必须在 bootstrap **之前**：bootstrap 会立刻调用 `LumoraMigrate()`。）
 *
 * ★★ 为什么不解冻 prototype 四文件：
 *   1. `mock.js:1014` `const UIDATA = window.UI_DATA` 拿到的是**同一个对象引用**，
 *      运行时改 `UI_DATA.heroWorks` / `UI_DATA.continueWorks`，`MOCK.heroWorks()` /
 *      `MOCK.continueWorks()`（mock.js:1132/1133）立刻读到；
 *   2. `renderHome()` / `buildHero()` / `showHero()` 是经典脚本顶层函数 → 全局可见；
 *   3. 全程不碰 `app.js` / `mock.js` / `index.html` 任何一行。
 *
 * ★ mock fallback（硬要求）：**失败 / 空结果一律保留 mock**，绝不把 Hero 或 Rail 清空。
 *
 * ── T2.5 新增：`heroWorks` 块 ──────────────────────────────────────────
 *   `work_hero` → `UI_DATA.heroWorks` → **重渲染 Hero**。
 *   ★ 与 Rail 的区别：Rail 只要 `renderHome()`；Hero 的 `heroList` 是 `app.js` **脚本作用域**
 *     的 `let`（window 上取不到），**只有 `showHero()` 会重新读 `MOCK.heroWorks()` 刷新它**，
 *     所以顺序必须是 `showHero(0)` → `buildHero()`（按新长度建层）→ `showHero(0)`（铺图）。
 *
 * ── T2.6 新增：`navItems` 块（U-5 导航能力）────────────────────────────
 *   `channel_list {visibleOnly:true}` → **`PLAN.pick` 派生** → `UI_DATA.navItems` → **重渲染导航**。
 *   ★ 唯一一个"**响应体不是 `{works}`**"的块 → 用 `pick` 做**消费侧派生**（不是给契约加命令）。
 *     这正是 ADR-0026 · **P-26-1** 的正面案例：响应形状不匹配时的正确动作是消费侧适配。
 *   ★ 与另两块的区别：导航由 `app.js:81 buildNav()` 渲染，而 **`renderHome()` 不调用 `buildNav()`**
 *     → 必须新增第 3 种 `rerender`（`'nav'`）。
 *   ★ 重渲染是**幂等**的：`buildNav()` 清空 `#navLinks` 后重建，active 态由 `state.view` 决定，重建不丢。
 *   ⚠ `pickNavItems` 在"**只剩首页**"时返回 `null`（不是长度 1 的数组）→ 落进既有 `empty` 分支保留 mock。
 *     若返回"长度 1 的数组"会**通过** `!value.length` 守卫，把整条导航清成只剩首页（**比 mock 更差**）。
 *
 * ── T3-A1 新增（2026-09-29）：`channelData` / `scopeWorks` 两块 ──────────
 *   ★ 授权：**T3-A1 · 最小真实闭环验证批次**（非 Gate / 非架构升级 / 非 T3.3 / 非 R-2）。
 *
 *   ★ 为什么必须有 `channelData` 这一块：
 *     `G-3` / `R-1` 修好 `setView` 守卫后，DB 频道**能进入**了；但 `renderChannel()` 读
 *     `MOCK.channelData(key)`，而该出口在 `UIDATA` 存在时**只读 `UI_DATA.channelData[key]`、
 *     不回落 mock** → DB 自建频道在该字典里没有键 → `null` → **空白页**。
 *     本块把 `channel_data` 的真结果写进这个字典，**补上 `R-1` 的后半步**。
 *
 *   ★ 为什么这两块写成「动态派生」而不是固定 `PLAN` 条目：
 *     频道列表**运行时才知道**（由 `channel_list` 给出），无法在文件里写死。
 *     所以既有 3 块**一行不动**，在它们之后追加一个派生阶段。
 *
 *   ★★ 职责边界（T3-A1 授权文本，不得越过）：
 *     ✅ 保持既有职责：**启动期有限数据迁移** + **mock fallback**
 *     ✅ 允许：启用已有真实数据出口、填充必要 `UI_DATA`
 *     ⛔ 禁止：变成查询层 / 缓存系统 / 数据聚合层（那是 `T3.3`，本批不做）
 *     → 因此本处**只做有限顺序预取**，**不引入**过期时效、失效枢纽、三态组件。
 *
 *   ★ `collectionItemsById` 的反填为什么**不额外发 IPC**：
 *     `channel_data` 的响应里**已经带有**每个合集的 `items`（`UiCollection` 形状，与
 *     `collection_items` 的返回同形）→ 直接**消费侧派生**填入即可，**零额外请求**。
 *     这与 T2.6 的 `pickNavItems`（从 `channel_list` 派生 `navItems`）**同一范式**
 *     （ADR-0026 · P-26-1 的正面案例），**不是**新增聚合层。
 *     ⚠ 若改成"逐个合集调 `collection_items`"，boot 期请求数将随合集数线性膨胀 —— 不可接受。
 *
 * ── T2.6 裁决补充（2026-09-28）：`PLAN` 由**并行**改为**顺序执行** ─────────
 *   原因：并行时 3 块各经 Rust `run_host()` 拉起**独立 node 侧车进程**，同时 open 同一 `.db`
 *   → `SQLITE_BUSY`（`database is locked`）→ 静默回落 mock。顺序执行换确定性结果。
 *   ★ 数据库访问层策略（`busy_timeout`）**不在本层解决**。详见 `LumoraMigrate` 内调度段注释。
 */
(function (root) {
  'use strict';

  if (root.LumoraMigrate) return;   // 幂等

  /** ★★ 本阶段迁移的命令 —— 只能是契约 §4.1 的**读**命令（有验收脚本 grep 断言） */
  var HERO_CMD = 'work_hero';
  var HERO_BLOCK = 'heroWorks';
  var HERO_LIMIT = 12;

  var CONTINUE_CMD = 'work_continue';
  var CONTINUE_BLOCK = 'continueWorks';
  var CONTINUE_LIMIT = 12;

  /* ★ T2.6：`channel_list` 是 T2.1 已验收的**既有读命令**（本项**不新增任何命令**） */
  var NAV_CMD = 'channel_list';
  var NAV_BLOCK = 'navItems';

  /* ★ T3-A1：`channel_data` —— 契约 §4.1 既有读命令（**不是** §4.2 写命令） */
  var CHANNEL_CMD = 'channel_data';
  var CHANNEL_BLOCK = 'channelData';
  /* ★ T3-A1：`work_scope` —— T2.2 已接线却**从未被迁移层使用**的闲置命令，本批启用 */
  var SCOPE_CMD = 'work_scope';
  var SCOPE_BLOCK = 'scopeWorks';

  /**
   * `pick` —— 把 `channel_list` 的响应 `{ channels: UiChannel[] }` 派生成 `navItems` 形状。
   *
   * ★ 必须与 `mock.js:569 navItems()` 和 `service/adapter.ts:494 navItems(db)` **逐字等价**：
   *   「首页」恒在首位，其余按 `channels` 的返回顺序（Service 侧已按 `sort_order` 排好）。
   * ★ 只读 `UiChannel` 的 `id` / `name`（契约 §2.6），**不依赖任何 DB 形状字段**。
   * ★ 只剩「首页」时返回 `null` → 交回既有 `empty` 分支保留 mock（见文件头 T2.6 说明）。
   */
  function pickNavItems(data) {
    var list = (data && data.channels) || [];
    var out = [{ key: 'home', label: '首页' }];     // 首位「首页」（key = 'home'，不是频道）
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      // ⚠ `visible` 来自 SQLite INTEGER，是 **0/1 数字**（不是布尔）—— `=== false` 会永不命中
      if (!c || c.visible === 0) continue;
      out.push({ key: c.id, label: c.name });
    }
    return out.length > 1 ? out : null;
  }

  /** 迁移计划：**块 ← 命令** 的唯一出处（bootstrap 也从这里读块名） */
  var PLAN = [
    { block: HERO_BLOCK, cmd: HERO_CMD, args: { limit: HERO_LIMIT }, rerender: 'hero' },
    { block: CONTINUE_BLOCK, cmd: CONTINUE_CMD, args: { limit: CONTINUE_LIMIT }, rerender: 'home' },
    /* ★ T2.6：显式传 `visibleOnly: true`（不依赖 ipc_host 的 `null → true` 缺省兜底） */
    { block: NAV_BLOCK, cmd: NAV_CMD, args: { visibleOnly: true }, rerender: 'nav', pick: pickNavItems },
  ];

  var BLOCK_NAMES = [];
  for (var pi = 0; pi < PLAN.length; pi++) BLOCK_NAMES.push(PLAN[pi].block);

  function uiData() {
    return root.UI_DATA || null;
  }

  /** 轮询等待（统一实现）：`fn()` 为真即 resolve，超时 resolve(false) —— **永不 reject** */
  function waitFor(fn, timeoutMs) {
    var started = Date.now();
    return new Promise(function (resolve) {
      (function tick() {
        var ready = false;
        try {
          ready = !!fn();
        } catch (e) {
          ready = false;
        }
        if (ready) return resolve(true);
        if (Date.now() - started >= timeoutMs) return resolve(false);
        setTimeout(tick, 50);
      })();
    });
  }

  /**
   * 等传输可用（**T2.0 的教训**）：初始化脚本在**文档起始阶段**执行，此时
   * `__TAURI_INTERNALS__.invoke` 可能还没挂上 —— 直接 invoke 会拿到 null 传输然后静默回落 mock。
   * 所以先轮询 `bridge.isAvailable()`（`bridge` 的传输是惰性解析的），超时才放弃。
   */
  function waitForTransport(LUMORA, timeoutMs) {
    return waitFor(function () {
      return LUMORA && LUMORA.bridge && LUMORA.bridge.isAvailable();
    }, timeoutMs);
  }

  /**
   * 等 UI 就绪：`app.js` 是**文档起始之后**才加载的（而且 `init()` 还要等
   * `MOCK.probePhotos()`），所以在拿到 IPC 结果后仍可能没有 `renderHome` / `buildHero`。
   * 不等待就会出现「数据已换、DOM 还是 mock」的假成功。
   */
  function waitForUi(kind, timeoutMs) {
    return waitFor(function () {
      if (kind === 'hero') {
        return typeof root.buildHero === 'function' && typeof root.showHero === 'function';
      }
      /* ★ T2.6：导航由 `buildNav()` 渲染；不认 'nav' 就会去等 `renderHome` → 语义错位 */
      if (kind === 'nav') {
        return typeof root.buildNav === 'function';
      }
      return typeof root.renderHome === 'function';
    }, timeoutMs);
  }

  root.LumoraMigrate = function (LUMORA, mig) {
    var blocks = mig.blocks;
    var errors = mig.errors;
    var timings = mig.timings;

    /** 只写**这一块**；其余 UI_DATA 块一个字节都不动 */
    function patchBlock(key, value) {
      var ud = uiData();
      if (!ud) return false;
      ud[key] = value;
      return true;
    }

    /**
     * ★ `T3.3-c1` Migration Readback Hydration —— `slot` → `MOCK` 出口的**显式映射**。
     *   ⚠ `collectionItemsById` 与出口 `collectionItems` **不同名**（差 `ById` 后缀）
     *     ⇒ ⛔ **禁止** `MOCK[slot]` 按名直取（直取会命中 `undefined`）。
     */
    var SLOT_TO_MOCK = {
      channelData: 'channelData',
      scopeWorks: 'scopeWorks',
      collectionItemsById: 'collectionItems',
    };

    /**
     * 回读产物的可信判定（范本：`bridge/query-core.js` `nocReadback`）。
     * ★ `collectionItemsById` = **恒等透传**（`D-4` ①）⇒ ⛔ 不新造 `id` 同源校验。
     */
    function guardReadback(slot, v, value) {
      if (v === null || v === undefined) return false;
      if (slot === 'channelData') {
        /* 轻量同源校验：双方都有 `id` 则必须相等（⛔ 防原型 fallback 混入 `UI_DATA`） */
        if (v.id && value && value.id) return v.id === value.id;
        return true;
      }
      if (slot === 'scopeWorks') {
        return Array.isArray(v) && Array.isArray(value) && v.length === value.length;
      }
      return true;
    }

    /**
     * latency 写入**新增命名空间** `MIGRATION.timings.readbackHydration.*`。
     * ⛔ **不复用**既有计数键 —— `timings.collectionItemsById` 存的是**条目计数**，不是耗时。
     */
    function recordLatency(slot, sub, ms) {
      if (!timings || typeof timings !== 'object') return;
      var ns = timings.readbackHydration || (timings.readbackHydration = {});
      ns[slot + ':' + sub] = ms;
    }

    /**
     * ★ `T3.3-c1` Migration Readback Hydration：同步写之后，再走一次 `MOCK` 出口**回读**，
     *   把归一化产物**回写** —— 使 `UI_DATA` 落地值与 `MOCK` 出口**同构**（`palette` 等）。
     *
     * ⛔ **不阻塞启动**：本函数**同步返回**，回补为**异步旁路**（⛔ 不 `await`、
     *   ⛔ 不接入 `__LUMORA_MIGRATION_PROMISE__` 启动链）。
     * ⛔ **单次** `waitFor`（`T = 3000`）· ⛔ **不 retry**。
     * ⛔ 超时 / 出口不可用 / 守卫不通过 ⇒ **静默降级**（保留已写入的原始态，
     *   ⛔ 不抛错、⛔ 不写 console、⛔ 不改变 UI 行为）。
     */
    function hydrateFromMock(key, sub, value, holder) {
      var name = SLOT_TO_MOCK[key];
      if (!name) return;                        /* 未登记 slot ⇒ ⛔ 不等待、不回写 */
      var t0 = Date.now();
      waitFor(function () {
        /* ⛔13（`D-6`）：**必须同时判 `root.UI_DATA`** —— 否则 `UIDATA` 为 `null` 时
           `MOCK.collectionItems` 会走 `mock.js` 原型 fallback ⇒ 原型假数据污染 `UI_DATA` */
        var M = root.MOCK;
        return !!root.UI_DATA && !!M && typeof M[name] === 'function';
      }, 3000).then(function (ok) {
        recordLatency(key, sub, Date.now() - t0);
        if (!ok) return;
        var v;
        try {
          v = root.MOCK[name](sub);
        } catch (e) {
          return;
        }
        if (!guardReadback(key, v, value)) return;
        holder[sub] = v;
      });
    }

    /**
     * ★ T3-A1：**字典逐键写**（`channelData` / `scopeWorks` / `collectionItemsById` 都是
     *   `key → value` 字典，不是数组 —— 用 `patchBlock` 整体替换会**抹掉** UI_DATA 里的原型条目）。
     *   ★ 保底：`ud[key]` 不存在或不是对象时 **不创建**（不改变 UI_DATA 的既有形状）。
     */
    function patchInto(key, sub, value) {
      var ud = uiData();
      if (!ud) return false;
      var holder = ud[key];
      if (!holder || typeof holder !== 'object') return false;
      holder[sub] = value;
      /* ★ `T3.3-c1`：同步写**先行**（立即可用），回读-回写为异步旁路（⛔ 不影响返回值） */
      hydrateFromMock(key, sub, value, holder);
      return true;
    }

    /**
     * ★ T3-A1：把 `channel_data` 响应里**已带有的**合集 items 反填进 `collectionItemsById`。
     *
     * ★ 这是**消费侧派生**，不是聚合层：与 T2.6 的 `pickNavItems` 同一范式。
     *   `channel_data` 的 `collections[]` 已是 `UiCollection`（含 `items`），与
     *   `collection_items` 的返回**同形** → 直接填，**零额外 IPC**。
     *
     * @returns 写入的条目数
     */
    function pickCollectionItems(cd) {
      var n = 0;
      if (!cd || !cd.collections) return n;
      for (var i = 0; i < cd.collections.length; i++) {
        var c = cd.collections[i];
        if (!c || !c.id) continue;
        if (patchInto('collectionItemsById', c.id, c)) n += 1;
      }
      return n;
    }

    /**
     * ★ T3-A1：写完后，若用户**此刻正停留在该频道**，补一次 `renderChannel()`。
     *
     * ⚠★ `app.js` 的 `const state`（`app.js:8`）是 classic script 顶层 `const`，
     *   **不挂在 `window` 上**（`mock.js:1013` 那条注释警告的就是这个坑）；
     *   在**异步回调**里可以用标识符访问，但在初始化那一刻会 TDZ 抛错。
     *   → 必须 `typeof` 守卫 + `try/catch`，**绝不能直接写 `state.view`**。
     */
    function rerenderChannelIfVisible(key) {
      try {
        if (typeof state === 'undefined' || !state) return false;
        if (!(state.mode === 'channel' && state.view === key)) return false;
        if (typeof root.renderChannel !== 'function') return false;
        root.renderChannel(key);
        return true;
      } catch (e) {
        errors.renderChannel = String((e && (e.message || e)) || e);
        return false;
      }
    }

    /** Rail：换完数据重渲染一次（首页 Rail 通常已在 IPC 返回前用 mock 渲染过） */
    function rerenderHome() {
      if (typeof root.renderHome !== 'function') return false;
      try {
        /* ★ G-C：只有**此刻停在首页**才允许异步首页重绘。
           判据与 `rerenderChannelIfVisible`（`:303-304`）**同形**：`mode` + `view` 双条件。
           ⚠ 缺 `mode` 判据 ⇒ 停在**完整库**时 `view` 亦等于频道 key
             ⇒ `continueWorks` 块落地后被首页覆盖（R-C 观测到的异常跳页）。
           ⚠ `state` 是 `app.js:8` 顶层 `const`，document-start 期访问会 TDZ 抛错
             ⇒ 必须 `typeof` 守卫（与 `:303` 同纪律）。 */
        if (typeof state === 'undefined' || !state) return false;
        if (!(state.mode === 'home' && state.view === 'home')) return false;
        root.renderHome();
        return true;
      } catch (e) {
        errors.renderHome = String((e && (e.message || e)) || e);
        return false;
      }
    }

    /** Hero：见文件头注释 —— 顺序 `showHero(0)` → `buildHero()` → `showHero(0)` */
    function rerenderHero() {
      if (typeof root.buildHero !== 'function' || typeof root.showHero !== 'function') return false;
      try {
        root.showHero(0);   // ① 刷新 app.js 脚本作用域里的 `heroList`
        root.buildHero();   // ② 按新长度重建 hero 层 + dots
        root.showHero(0);   // ③ 铺图 / 取色 / 写 heroContent
        return true;
      } catch (e) {
        errors.renderHero = String((e && (e.message || e)) || e);
        return false;
      }
    }

    /** ★ T2.6：导航（与 `rerenderHome` 同形）—— `buildNav()` 幂等重建 `#navLinks` */
    function rerenderNav() {
      if (typeof root.buildNav !== 'function') return false;
      try {
        root.buildNav();
        return true;
      } catch (e) {
        errors.renderNav = String((e && (e.message || e)) || e);
        return false;
      }
    }

    /**
     * ★ T2.6：重渲染派发表（**表驱动**，与 `PLAN` 同一思路）。
     * ⚠ 未知/缺失值回落到 `rerenderHome` —— 与 T2.5 之前的 `if/else` **语义逐字一致**。
     */
    var RERENDER = {
      hero: rerenderHero,
      home: rerenderHome,
      nav: rerenderNav,
    };

    /** ★ 方案 B（HY4 第 28 轮裁定）：设置 Hero 态并（等 UI 就绪后）重渲染 Hero。
        ⛔ 失败一律静默（沿用"不写 console"纪律）；⛔ 绝不因空态中断启动。 */
    function setHeroState(kind) {
      return waitForUi('hero', 8000).then(function () {
        try { if (typeof root.homeHeroState === 'function') root.homeHeroState(kind); } catch (e) { /* noop */ }
        try { rerenderHero(); } catch (e) { errors.renderHero = String((e && (e.message || e)) || e); }
        /* ★ 返回值必须与 `blocks[HERO_BLOCK]` **一致**（`summary[block] = mode`）：
           `ok`／`empty` 都是**真实查询成功** ⇒ `ipc`；只有失败回落才 `mock`。
           ⚠ 若此处对 `empty` 返回 `mock`，会出现 `blocks='ipc'` 而 `summary='mock'` 的自相矛盾。 */
        return kind === 'error' ? 'mock' : 'ipc';
      });
    }
    function setHeroStateSync(kind) {
      try { if (typeof root.homeHeroState === 'function') root.homeHeroState(kind); } catch (e) { /* noop */ }
    }

    /** 迁移一块。@returns {Promise<'ipc'|'mock'>} 无论成败都要保证 UI 可用 */
    function migrateOne(item) {
      // ⚠ 先等传输（document-start 阶段 Tauri 通道可能还没挂上）
      return waitForTransport(LUMORA, 3000).then(function (avail) {
        if (!avail) {
          errors[item.block] = { code: 'no_transport' };
          blocks[item.block] = 'mock';
          /* ★ 方案 B：连不上 ⇒ Hero 走 `error` 态（⛔ 绝不展示 MOCK 假片） */
          if (item.block === HERO_BLOCK) return setHeroState('error');
          return 'mock';
        }
        return invokeThenPatch(item);
      });

      function invokeThenPatch(plan) {
        var t0 = Date.now();
        // ⚠ invokeSafe：失败（后端未起 / 空库）是**预期分支**，不是异常
        return LUMORA.invokeSafe(plan.cmd, plan.args).then(function (res) {
          if (!res || !res.ok) {
            errors[plan.block] = (res && res.error) || { code: 'unknown' };
            blocks[plan.block] = 'mock';
            /* ★ 方案 B：查询失败 / 源不可达 ⇒ Hero 走 `error` 态
               （裁定 §一.4：⛔ 失败不得伪装成空库，⛔ 也不得继续展示 MOCK 假片） */
            if (plan.block === HERO_BLOCK) return setHeroState('error');
            return 'mock';
          }
          // ★ T2.6：payload 由 `PLAN` 声明 —— 有 `pick` 就用 `pick`（消费侧派生），
          //   否则沿用 `data.works`（两个既有块的行为**逐字不变**）。
          var value = plan.pick ? plan.pick(res.data) : (res.data && res.data.works);
          // ★ 空结果不编造：没有 featured / 未完成记录 / 频道 → 保留 mock
          if (!value || !value.length) {
            errors[plan.block] = { code: 'empty' };
            /* ★ 方案 B（裁定 §一.1 / §一.4）：Hero **查询成功但确实为空** ⇒
               **清空** MOCK 假片并进入 `empty` 空态；`blocks` 标 `ipc`
               （★ 这是**真实数据**，只是为空 ⇒ ⛔ 不得标成 mock 兜底）。
               ⛔ 其余块（continueWorks 等）行为**逐字不变**。 */
            if (plan.block === HERO_BLOCK) {
              blocks[plan.block] = 'ipc';
              patchBlock(plan.block, []);
              return setHeroState('empty');
            }
            blocks[plan.block] = 'mock';
            return 'mock';
          }
          if (!patchBlock(plan.block, value)) {
            errors[plan.block] = { code: 'no_ui_data' };
            blocks[plan.block] = 'mock';
            if (plan.block === HERO_BLOCK) return setHeroState('error');
            return 'mock';
          }
          // ★ IPC 返回往往早于 `app.js` 的 `init()` —— 必须等 UI 就绪再重渲染，
          //   否则数据是真的、DOM 还是 mock（假成功）。
          return waitForUi(plan.rerender, 8000).then(function () {
            if (plan.block === HERO_BLOCK) setHeroStateSync('ok');   /* ★ 有真实影片 ⇒ 正常 Hero */
            (RERENDER[plan.rerender] || rerenderHome)();   // ★ T2.6：查表派发，未知值仍回落 renderHome
            blocks[plan.block] = 'ipc';
            timings[plan.block] = Date.now() - t0;
            return 'ipc';
          });
        }).catch(function (e) {
          errors[plan.block] = { code: (e && e.code) || 'internal' };
          blocks[plan.block] = 'mock';
          if (plan.block === HERO_BLOCK) return setHeroState('error');
          return 'mock';
        });
      }
    }

    /* ★★ 顺序迁移（2026-09-28 裁决：方案 ②）—— 三块**串行**，一次只跑一个块。
     *
     * 为什么不做并行：每一块都要经 Rust `run_host()` **拉起一个独立的 node 侧车进程**，
     * 并行时 3 个进程会**同时** `DatabaseSync` open 同一个 `.db`（`openDb` 还会跑
     * `PRAGMA journal_mode/WAL` + `applyMigrations`）→ 撞上 SQLite 的短暂排他锁 →
     * `SQLITE_BUSY` → `ipc_host` 收敛为 `internal` → 迁移层按设计**回落 mock**。
     * 这是"**静默失效**"（不报错、不白屏，只是没切真），且 `blocks[key]` 是唯一可观测判据。
     * 顺序执行让**同一时刻只有一个侧车持有数据库**，以少量启动时间换**确定性的迁移结果**。
     *
     * ★ 与并行版本的差异**仅在时序**，逐块判定完全一致：
     *   · `migrateOne` **永不 reject**（失败/空/无传输都 resolve 成 `'mock'`）→ 前一块失败不影响后一块；
     *   · 每块各自 `waitForTransport` / `invokeSafe` / `waitForUi`，互不共享状态；
     *   · `summary` / `blocks` / `errors` / `timings` 的写入方式一字未改。
     * ⚠ 数据库访问层策略（`busy_timeout` 等）**不在本层解决** —— 留给后续正式数据层设计。
     */
    /* ================================================================
       ★ T3-A1：派生阶段（**既有三块的逻辑一行未改**，本段是追加的后续阶段）
       ================================================================ */

    /** 记一次失败（与既有 `migrateOne` 的失败语义一致：不抛、不中断） */
    function markMock(block, code) {
      errors[block] = { code: code };
      blocks[block] = 'mock';
      return 'mock';
    }

    /**
     * 拉一条**按 key 参数化**的读命令 → 写入 `UI_DATA[slot][key]`。
     * @param {string} cmd 契约命令名
     * @param {object} args 入参（各命令不同：`channel_data` 用 `{key}`，`work_scope` 用 `{channelKey}`）
     * @param {function} extract 从 `res.data` 取出要写的值；返回 `null/undefined` 视为空
     */
    function fetchInto(cmd, args, slot, block, key, extract) {
      var t0 = Date.now();
      return LUMORA.invokeSafe(cmd, args).then(function (res) {
        if (!res || !res.ok) {
          errors[block] = (res && res.error) || { code: 'unknown' };
          blocks[block] = 'mock';
          return 'mock';
        }
        var value = extract(res.data);
        /* ★ 空结果不编造：`channel_data` 合法地返回 `null`（频道不存在）→ 保留 mock */
        if (value === null || value === undefined) {
          errors[block] = { code: 'empty' };
          blocks[block] = 'mock';
          return 'mock';
        }
        if (!patchInto(slot, key, value)) {
          errors[block] = { code: 'no_ui_data' };
          blocks[block] = 'mock';
          return 'mock';
        }
        timings[block] = Date.now() - t0;
        blocks[block] = 'ipc';
        return 'ipc';
      }).catch(function (e) {
        errors[block] = { code: (e && e.code) || 'internal' };
        blocks[block] = 'mock';
        return 'mock';
      });
    }

    /**
     * 单个频道的两个块：`channel_data` → `scopeWorks`（**串行**，避免并发拉起多个 node 进程）。
     * ★ 任一失败都**不影响**下一个频道（与既有 `migrateOne` 永不 reject 的语义一致）。
     */
    function migrateChannelPair(key) {
      return waitForTransport(LUMORA, 3000).then(function (avail) {
        if (!avail) { markMock(CHANNEL_BLOCK, 'no_transport'); markMock(SCOPE_BLOCK, 'no_transport'); return; }

        return fetchInto(CHANNEL_CMD, { key: key }, 'channelData', CHANNEL_BLOCK, key, function (d) {
          return d && d.data ? d.data : null;
        }).then(function (mode) {
          if (mode !== 'ipc') return mode;
          /* ★ 零额外 IPC：`channel_data` 响应里已带合集 items → 反填（消费侧派生，非聚合层） */
          var ud = uiData();
          if (ud && ud.channelData && ud.channelData[key]) {
            var n = pickCollectionItems(ud.channelData[key]);
            timings.collectionItemsById = n;
          }
          /* ★ 若用户此刻正停留在该频道（且 IPC 返回晚于首次渲染）→ 补一次渲染，消除空白页 */
          rerenderChannelIfVisible(key);
          return mode;
        }).then(function () {
          return fetchInto(SCOPE_CMD, { channelKey: key }, 'scopeWorks', SCOPE_BLOCK, key, function (d) {
            return d && d.works ? d.works : null;
          });
        });
      });
    }

    /**
     * 派生阶段总入口：从**已被 nav 块写成真实值**的 `UI_DATA.navItems` 取频道列表，
     * 逐频道跑 `migrateChannelPair`。
     *
     * ⚠ 若 nav 块回落了 mock（`navItems` 是原型值），这里拿到的就是原型频道 ——
     *   这与既有块"失败即保留 mock"的语义一致，**不静默扩大**。
     */
    function migrateLiveBlocks() {
      var ud = uiData();
      var keys = [];
      if (ud && ud.navItems && ud.navItems.length) {
        for (var i = 0; i < ud.navItems.length; i++) {
          var it = ud.navItems[i];
          if (it && it.key && it.key !== 'home') keys.push(it.key);
        }
      }
      if (!keys.length) { markMock(CHANNEL_BLOCK, 'no_channels'); markMock(SCOPE_BLOCK, 'no_channels'); return Promise.resolve(); }

      var live = Promise.resolve();
      for (var k = 0; k < keys.length; k++) {
        live = live.then(function (key) {
          return function () { return migrateChannelPair(key); };
        }(keys[k]));
      }
      return live;
    }

    var summary = {};
    var chain = Promise.resolve();
    for (var i = 0; i < PLAN.length; i++) {
      chain = chain.then(function (plan) {
        return function () {
          return migrateOne(plan).then(function (mode) {
            summary[plan.block] = mode;
            return mode;
          });
        };
      }(PLAN[i]));
    }

    /* ★ T3-A1：既有三块跑完 → 追加派生阶段（channelData / scopeWorks） */
    chain = chain.then(function () {
      return migrateLiveBlocks();
    });

    return chain.then(function () {
      /* ★ 派生阶段也并入 `summary`，便于验收脚本读取（与既有块同形） */
      summary[CHANNEL_BLOCK] = blocks[CHANNEL_BLOCK] || 'mock';
      summary[SCOPE_BLOCK] = blocks[SCOPE_BLOCK] || 'mock';
      return summary;
    });
  };

  /** 块名清单（bootstrap 的降级分支用它标记 mock，避免把块名写两遍） */
  root.LumoraMigrate.BLOCKS = BLOCK_NAMES;
  /* ★ U-9-S2（独立批次授权 HY4 2026-10-09）：扫描后最小 Home 刷新。
     ⛔ 独立函数 · ⛔ 不进 PLAN · ⛔ 不改既有任何一行 · ⛔ 不挂 LumoraMigrate */
  var HOME_CMD = 'work_scope';
  var HOME_SLOT = 'homeWorks';
  var HOME_CHANNEL = 'movie';
  var HOME_LIMIT = 12;

  function homeNumId(w) {
    var m = /:(\d+)$/.exec((w && w.id) || '');
    return m ? Number(m[1]) : 0;
  }
  function homeWorksFrom(list) {
    /* F1：`UiWork` 无时间字段 ⇒ 消费侧按 id 数值稳定倒序；边界：频道 work ≤ 500 */
    return (list || []).slice()
      .sort(function (a, b) { return homeNumId(b) - homeNumId(a); })
      .slice(0, HOME_LIMIT);
  }
  function rerenderHomeOnce() {
    try {
      if (typeof root.renderHome !== 'function') return false;
      /* ★ R-D（HY4 2026-10-10 第 16 轮裁定 §二 · 一次性最小修复例外）
         —— 补上与 `rerenderHome()`（`:324-325`）**同形**的视图判据：`mode` + `view` 双条件。
         ⚠ 缺此判据 ⇒ 停在**完整库**（`view=movie` / `mode=library`）时，
            U-9-S2 扫描刷新链（`LumoraHomeRefresh` → 本函数，`:603`）会用**首页 DOM** 覆盖库页，
            而 `state.mode/view` 仍为 `movie/library` ⇒ **UI 内容与状态不一致**
            （`B1` 条件实测 10/10 命中：`rails` 0→4 · `gridHead` 1→0）。
         ★ 修复目标 = **防止非首页被覆盖**，⛔ **不是禁用刷新**：
            数据写入（`UI_DATA[HOME_SLOT]`）在 `:602` **先于**本函数的渲染发生，
            跳过渲染**不会**造成 Home 数据过期 —— 下次进入首页时自然呈现。
         ⚠ `state` 是 `app.js:8` 顶层 `const`，document-start 期访问会 TDZ 抛错
            ⇒ 必须 `typeof` 守卫（与 `:303` / `:324` 同纪律）。 */
      if (typeof state === 'undefined' || !state) return false;
      if (!(state.mode === 'home' && state.view === 'home')) return false;
      root.renderHome();
      return true;
    } catch (e) { return false; }
  }
  root.LumoraHomeRefresh = function () {
    var LUMORA = root.LUMORA;
    if (!LUMORA || typeof LUMORA.invokeSafe !== 'function') return Promise.resolve(false);
    return waitForTransport(LUMORA, 3000).then(function (avail) {
      if (!avail) return false;
      return LUMORA.invokeSafe(HOME_CMD, { channelKey: HOME_CHANNEL }).then(function (res) {
        if (!res || !res.ok) return false;
        var value = homeWorksFrom(res.data && res.data.works);
        if (!value.length) return false;
        var ud = root.UI_DATA;
        if (!ud) return false;
        ud[HOME_SLOT] = value;
        rerenderHomeOnce();
        return true;
      }).catch(function () { return false; });
    });
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
