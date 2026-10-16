/* ================================================================
 * MyCinema · 图片资源层（P8）
 *
 *   ArtworkService   统一出图接口：UI 不再拼 URL，只问服务要 Artwork
 *   ArtworkCache     哈希命名 / 命中判断 / 分层缓存 / 失败重试计数
 *   PreloadQueue     后台预加载优先级队列 P0–P4（可取消、可清理）
 *   PerfMonitor      开发模式读数（加载数 / 命中率 / 尺寸 / 队列 / FPS）
 *
 * 依赖：mock.js（提供程序化底图 generateArtwork 与在线探测 photosEnabled）
 * 本文件不依赖 app.js —— 渲染层只消费 window.Artwork。
 *
 * 设计原则：**资源层不持有业务数据，只回答"这个作品这个用途这一档，图从哪来、多大、缓存里有没有"。**
 * 未来接 TMDB / 本地库 / 自定义图源时，只替换 SOURCES 里的 provider，UI 一行不改。
 * ================================================================ */
(function () {
  'use strict';

  /* ---------------------------------------------------------------
   * 0. 稳定哈希 —— 决定缓存文件名（同一输入永远同一 hash）
   * ------------------------------------------------------------- */
  function fnv1a(str, seed) {
    let h = seed >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h >>> 0;
  }
  function hash16(str) {
    const a = fnv1a(str, 0x811c9dc5).toString(16).padStart(8, '0');
    const b = fnv1a(str, 0x01000193 ^ 0x9e3779b9).toString(16).padStart(8, '0');
    return a + b;
  }

  /* ---------------------------------------------------------------
   * 1. 规范尺寸阶梯
   *    这是**资源层的对外契约**：以后不论图来自 TMDB、本地库还是用户自定义源，
   *    都按这套阶梯出图，UI 只认 key（sm / md / lg），不认像素。
   * ------------------------------------------------------------- */
  const SIZES = {
    poster: [
      { key: 'sm', w: 320, h: 480 },
      { key: 'md', w: 500, h: 750 },
      { key: 'lg', w: 780, h: 1170 },
    ],
    backdrop: [
      { key: 'sm', w: 800, h: 450 },
      { key: 'md', w: 1280, h: 720 },
      { key: 'lg', w: 1920, h: 1080 },
    ],
    still: [
      { key: 'sm', w: 480, h: 270 },
    ],
  };

  /* ---------------------------------------------------------------
   * 2. UI 槽位 → 实际请求尺寸（**与视觉冻结绑定**）
   *
   *    `w/h`   = 声明尺寸：进 <img width/height>，也决定宽高比
   *    `out`   = 实际像素；null 表示与声明一致
   *    `tier`  = 传输档（mock.js 的 IMG_TIERS：prio / loading）
   *
   *    注意：这里的数字是**当前渲染正在用的值**，不是阶梯里的值 ——
   *    因为阶梯必须保持宽高比才能不换裁剪，而 Hero 近景 1600×900 与 Rail 400×600
   *    是已经冻结在视觉里的规格。修改它们 = 改视觉，所以只登记不替换。
   *    接入 TMDB 时按 `standard` 一栏收敛（Hero 近景 → md/lg）。
   * ------------------------------------------------------------- */
  const SLOTS = {
    rail:     { type: 'poster',   w: 400,  h: 600,  out: null,        tier: 'poster',   standard: '320/500/780', note: 'Rail 与档案室海报' },
    thumb:    { type: 'poster',   w: 400,  h: 600,  out: [320, 480],  tier: 'thumb',    standard: 'sm',          note: '专辑拼贴格 / shelf 关联海报' },
    heroFar:  { type: 'backdrop', w: 1600, h: 900,  out: [800, 450],  tier: 'heroFar',  standard: 'sm',          note: 'Hero 远景模糊层（下游 blur 38–64px）' },
    heroNear: { type: 'backdrop', w: 1600, h: 900,  out: null,        tier: 'heroNear', standard: 'lg',          note: 'Hero 近景清晰层' },
    detail: { type: 'backdrop', w: 1920, h: 1080, out: null, tier: 'heroNear', standard: 'lg', note: '详情清晰背景' },
    chan:     { type: 'backdrop', w: 1600, h: 900,  out: [1280, 720], tier: 'chan',     standard: 'md',          note: '频道大厅 16:9 银幕' },
    still:    { type: 'still',    w: 480,  h: 270,  out: null,        tier: 'still',    standard: 'sm',          note: '继续观看剧照' },
  };

  /* ---------------------------------------------------------------
   * 3. 磁盘缓存目录契约（Phase 2 由 Rust 侧落地，前端现在只声明）
   * ------------------------------------------------------------- */
  const CACHE = {
    root: '%APPDATA%/MyCinema/cache',
    dirs: { poster: 'poster/', backdrop: 'backdrop/', still: 'still/' },
    naming: '<hash>.<ext>',
    layout: [
      'cache/',
      ' ├ poster/     海报（320/400/500/780 宽）',
      ' ├ backdrop/   背景（800/1280/1600/1920 宽）',
      ' └ still/      剧照（480 宽）',
    ].join('\n'),
  };

  /* ---------------------------------------------------------------
   * 4. ArtworkCache —— 三层：内存 → localStorage → 磁盘（Phase 2）
   *
   *    键 = hash16(type | seed | WxH)，与文件名同源。
   *    持久层只存**程序化底图的 data URL**（重算要开画布，最贵）；
   *    远程 URL 是纯字符串推导，不需要落盘。
   *    配额写满就按 LRU 淘汰，失败静默降级为纯内存 —— 缓存永远不能成为正确性问题。
   * ------------------------------------------------------------- */
  const LS_KEY = 'mycinema.artwork.cache.v1';
  const LS_BUDGET = 2.5 * 1024 * 1024;
  const LS_MAX_ENTRY = 220 * 1024;

  const ArtworkCache = {
    key: (type, seed, w, h) => hash16(type + '|' + seed + '|' + w + 'x' + h),
    _mem: new Map(),          // hash -> { url, type, w, h, persisted }
    _ls: null,                // hash -> { u, t }（持久层，惰性读）
    _dirty: false,
    _timer: null,
    stats: { hits: 0, misses: 0, writes: 0, evicted: 0, retries: 0, bytes: 0, quarantined: 0 },

    hitRate() {
      const t = this.stats.hits + this.stats.misses;
      return t ? this.stats.hits / t : 0;
    },

    _readLS() {
      if (this._ls) return this._ls;
      this._ls = {};
      try {
        const raw = window.localStorage.getItem(LS_KEY);
        if (raw) this._ls = JSON.parse(raw) || {};
      } catch (e) { this._ls = {}; }
      return this._ls;
    },

    get(key) {
      const m = this._mem.get(key);
      if (m) { this.stats.hits++; return m; }
      const ls = this._readLS()[key];
      if (ls && ls.u) {
        const rec = { url: ls.u, type: ls.ty, w: ls.w, h: ls.h, persisted: true };
        this._mem.set(key, rec);
        this.stats.hits++;
        return rec;
      }
      this.stats.misses++;
      return null;
    },

    set(key, rec) {
      const entry = { url: rec.url, type: rec.type, w: rec.w, h: rec.h, persisted: false };
      this._mem.set(key, entry);
      this.stats.writes++;
      /* 只有 data URL 值得落盘：远程 URL 重新推导是零成本 */
      if (typeof entry.url === 'string' && entry.url.startsWith('data:') && entry.url.length <= LS_MAX_ENTRY) {
        const ls = this._readLS();
        ls[key] = { u: entry.url, ty: entry.type, w: entry.w, h: entry.h, t: Date.now() };
        entry.persisted = true;
        this._dirty = true;
        this._scheduleFlush();
      }
      return entry;
    },

    /* 失败重试计数（真实链路里由 Rust 负责重试，这里只记录，供 Debug 观测） */
    noteRetry() { this.stats.retries++; },

    _scheduleFlush() {
      if (this._timer) return;
      this._timer = setTimeout(() => { this._timer = null; this.flush(); }, 600);
    },

    flush() {
      if (!this._dirty) return;
      const ls = this._readLS();
      /* LRU：先按写入时间淘汰，直到总量落回预算内 */
      let keys = Object.keys(ls);
      let bytes = 0;
      keys.forEach((k) => { bytes += (ls[k].u ? ls[k].u.length : 0); });
      if (bytes > LS_BUDGET) {
        keys.sort((a, b) => (ls[a].t || 0) - (ls[b].t || 0));
        for (let i = 0; i < keys.length && bytes > LS_BUDGET; i++) {
          const k = keys[i];
          if (this._mem.has(k)) continue;          // 本会话还在用，留着
          bytes -= (ls[k].u ? ls[k].u.length : 0);
          delete ls[k];
          this.stats.evicted++;
        }
      }
      this.stats.bytes = bytes;
      try {
        window.localStorage.setItem(LS_KEY, JSON.stringify(ls));
        this._dirty = false;
      } catch (e) {
        /* 配额满 / 隐私模式：清空持久层并降级为纯内存，绝不影响渲染 */
        this.stats.quarantined++;
        this._ls = {};
        try { window.localStorage.removeItem(LS_KEY); } catch (e2) { /* ignore */ }
        this._dirty = false;
      }
    },

    /* Debug 用：清空所有层 */
    reset() {
      this._mem.clear();
      this._ls = {};
      try { window.localStorage.removeItem(LS_KEY); } catch (e) { /* ignore */ }
      this.stats.hits = this.stats.misses = this.stats.writes = 0;
      this.stats.evicted = this.stats.bytes = this.stats.quarantined = 0;
      this._dirty = false;
    },

    entryCount() { return this._mem.size; },
  };

  /* ---------------------------------------------------------------
   * 5. SOURCES —— 可插拔图源
   *    每个 provider: { id, ready(), url(ctx) }
   *    ctx = { seed, palette, w, h, outW, outH, type }
   *    Phase 2 只需在这里加 tmdb / local / custom，其余全不动。
   * ------------------------------------------------------------- */
  const SOURCES = {
    remote: {
      id: 'remote',
      ready: () => !!(window.MOCK && window.MOCK.photosEnabled && window.MOCK.photosEnabled()),
      url: (c) => 'https://picsum.photos/seed/' + encodeURIComponent(c.seed) + '/' + c.outW + '/' + c.outH,
    },
    procedural: {
      id: 'procedural',
      ready: () => true,
      /* 按 gen 尺寸作画、按 out 尺寸输出 —— 构图与改造前逐像素一致 */
      url: (c) => window.MOCK.generateArtwork(c.seed, c.palette, c.w, c.h, c.outW, c.outH),
    },
    /* 下面是接入位的声明，Phase 2 实现 */
    tmdb:   { id: 'tmdb',   ready: () => false, url: () => '' },
    local:  { id: 'local',  ready: () => false, url: () => '' },
    custom: { id: 'custom', ready: () => false, url: () => '' },
  };

  function pickSource() {
    if (SOURCES.remote.ready()) return SOURCES.remote;
    return SOURCES.procedural;
  }

  /* ---------------------------------------------------------------
   * 6. ArtworkService
   * ------------------------------------------------------------- */
  const JPEG_QUALITY = 0.84;   // procedural 编码质量（与改造前一致）

  function normalizeSize(type, size) {
    /* 1) 槽位名 */
    if (typeof size === 'string' && SLOTS[size]) {
      const s = SLOTS[size];
      const out = s.out || [s.w, s.h];
      return { slot: size, type: s.type, w: s.w, h: s.h, outW: out[0], outH: out[1], tier: s.tier };
    }
    /* 2) 阶梯 key（sm / md / lg） */
    if (typeof size === 'string') {
      const ladder = SIZES[type] || SIZES.poster;
      const e = ladder.find((x) => x.key === size) || ladder[0];
      return { slot: type + ':' + e.key, type, w: e.w, h: e.h, outW: e.w, outH: e.h, tier: 'poster' };
    }
    /* 3) 显式对象 */
    if (size && typeof size === 'object') {
      const out = size.out || [size.w, size.h];
      return { slot: size.slot || 'custom', type: size.type || type, w: size.w, h: size.h, outW: out[0], outH: out[1], tier: size.tier || 'poster' };
    }
    /* 4) 缺省：该类型阶梯第一档 */
    const ladder = SIZES[type] || SIZES.poster;
    const e = ladder[0];
    return { slot: type + ':' + e.key, type, w: e.w, h: e.h, outW: e.w, outH: e.h, tier: 'poster' };
  }

  function resolveUrl(spec, seed, palette) {
    const key = ArtworkCache.key(spec.type, seed, spec.outW, spec.outH);
    const hit = ArtworkCache.get(key);
    if (hit) return { url: hit.url, key, cached: true };
    const src = pickSource();
    const url = src.url({ seed, palette, w: spec.w, h: spec.h, outW: spec.outW, outH: spec.outH, type: spec.type });
    ArtworkCache.set(key, { url, type: spec.type, w: spec.outW, h: spec.outH });
    return { url, key, cached: false, source: src.id };
  }

  /* 失败兜底：程序化底图。同样过缓存 —— 改造前这里是**每次渲染都开一次画布**。 */
  function resolveFallback(seed, w, h, palette) {
    const key = ArtworkCache.key('fallback', seed, w, h);
    const hit = ArtworkCache.get(key);
    if (hit) return hit.url;
    const url = window.MOCK.generateArtwork(seed, palette, w, h);
    ArtworkCache.set(key, { url, type: 'fallback', w, h });
    return url;
  }

  /* seed 规则集中在这里：以后换 TMDB 只改这一处 */
  const seedOf = (work, type) => work.id + '-' + type;

  /**
   * 统一出图接口。
   * @param {object} work  作品（需 id / palette）
   * @param {'poster'|'backdrop'|'still'} type
   * @param {string|object} [size]  槽位名（rail/thumb/heroFar/heroNear/chan/still）
   *                                或阶梯 key（sm/md/lg）或 { w,h,out,tier }
   * @returns {object} Artwork 描述符
   */
  function getArtwork(work, type, size) {
    const spec = normalizeSize(type, size);
    const seed = seedOf(work, spec.type);
    const stored = work.artwork && work.artwork[spec.type];
    let tmdbUrl = typeof stored === 'string' && /^https:\/\/image\.tmdb\.org\/t\/p\//.test(stored) ? stored : null;
    if (tmdbUrl) {
      const full = spec.slot === 'heroNear' || spec.slot === 'detail';
      const size = full ? 'original' : spec.type === 'poster' ? (spec.outW > 400 ? 'w780' : 'w500') : spec.slot === 'heroFar' ? 'w780' : 'w1280';
      tmdbUrl = tmdbUrl.replace(/\/t\/p\/[^/]+\//, '/t/p/' + size + '/');
    }
    const r = tmdbUrl ? { url: tmdbUrl, key: hash16(tmdbUrl), cached: false, source: 'tmdb' }
      : resolveUrl(spec, seed, work.palette);
    const art = {
      id: work.id,
      type: spec.type,
      slot: spec.slot,
      hash: r.key,
      /* 声明尺寸（进 <img width/height>，决定宽高比） */
      width: spec.w, height: spec.h,
      /* 实际像素 */
      outW: spec.outW, outH: spec.outH,
      quality: JPEG_QUALITY,
      tier: spec.tier,
      url: r.url,
      cached: !!r.cached,
      source: r.source || (SOURCES.remote.ready() ? 'remote' : 'procedural'),
      /* 加载失败时的兜底图（同样缓存） */
      fallback: resolveFallback(seed, spec.w, spec.h, work.palette),
    };
    return art;
  }

  /* 便捷：按槽位取（渲染层最常用） */
  function forSlot(work, slot) {
    const s = SLOTS[slot];
    if (!s) throw new Error('unknown artwork slot: ' + slot);
    return getArtwork(work, s.type, slot);
  }

  /* 只要 URL（Hero 背景、ambient 这类不走 <img> 的地方用） */
  function url(work, type, size) { return getArtwork(work, type, size).url; }

  /* ---------------------------------------------------------------
   * 7. PreloadQueue —— 后台预加载优先级队列
   *
   *    P0 当前 Hero · P1 下一张 Hero · P2 当前可视 Rail
   *    P3 即将进入视口 · P4 空闲预热
   *
   *    与 <img loading="lazy"> 的分工：**队列不负责让某张图出现在页面上**，
   *    它只负责"提前把字节和解码结果放进缓存"。所以把它用在浏览器管不到的地方
   *    （CSS 背景图 = Hero / ambient），以及跨页面的提前量。
   * ------------------------------------------------------------- */
  const PreloadQueue = {
    LEVELS: { P0: 0, P1: 1, P2: 2, P3: 3, P4: 4 },
    LEVEL_LABEL: { 0: 'P0 当前 Hero', 1: 'P1 下一张 Hero', 2: 'P2 可视 Rail', 3: 'P3 即将进入视口', 4: 'P4 空闲预热' },
    CONCURRENCY: 4,

    _q: [[], [], [], [], []],
    _active: 0,
    _seq: 0,
    _idleOk: false,
    _idleScheduled: false,
    _live: new Set(),         // 未完成的句柄（用于 cancelTag）
    stats: { queued: 0, started: 0, done: 0, failed: 0, cancelled: 0 },

    /**
     * @param {string} url
     * @param {number} level  0–4（P0 当前 Hero … P4 空闲预热）
     * @param {string} tag    页面/用途标签，供 cancelTag 批量回收
     * @param {function} [onDone] 成功进缓存后回调（失败/取消都不触发）
     */
    enqueue(url, level, tag, onDone) {
      if (!url) return null;
      const lv = Math.max(0, Math.min(4, level | 0));
      const t = {
        id: ++this._seq, url, level: lv, tag: tag || 'default', state: 'queued',
        onDone: typeof onDone === 'function' ? onDone : null,
        cancel: () => this._cancel(t),
      };
      this._q[lv].push(t);
      this._live.add(t);
      this.stats.queued++;
      this._pump();
      return t;
    },

    _next() {
      for (let l = 0; l < this._q.length; l++) {
        if (l === 4 && !this._idleOk) continue;      // P4 只在空闲窗口放行
        const q = this._q[l];
        while (q.length) {
          const t = q.shift();
          if (t.state === 'queued') return t;
        }
      }
      return null;
    },

    _pump() {
      while (this._active < this.CONCURRENCY) {
        const t = this._next();
        if (!t) break;
        this._run(t);
      }
      if (this._active < this.CONCURRENCY && !this._idleScheduled && this._hasP4()) this._tryIdle();
    },

    _hasP4() {
      return this._q[4].some((t) => t.state === 'queued');
    },

    _tryIdle() {
      this._idleScheduled = true;
      const open = () => {
        this._idleScheduled = false;
        this._idleOk = true;
        this._pump();
      };
      if (window.requestIdleCallback) window.requestIdleCallback(open, { timeout: 1200 });
      else setTimeout(open, 300);
    },

    _run(t) {
      t.state = 'active';
      this._active++;
      this.stats.started++;
      if (t.level === 4) this._idleOk = false;       // 一个空闲窗口只放一个 P4
      const img = new Image();
      const finish = (ok) => {
        if (t.state !== 'active') return;            // 已被取消
        t.state = ok ? 'done' : 'failed';
        this._active = Math.max(0, this._active - 1);
        if (ok) this.stats.done++; else { this.stats.failed++; ArtworkCache.noteRetry(); }
        this._live.delete(t);
        const cb = t.onDone;
        t.onDone = null;
        this._pump();
        if (ok && cb) { try { cb(); } catch (e) { /* 回调异常不能影响队列 */ } }
      };
      img.onload = () => finish(true);
      img.onerror = () => finish(false);
      t._img = img;
      img.src = t.url;
    },

    _cancel(t) {
      if (t.state !== 'queued' && t.state !== 'active') return;
      const wasActive = t.state === 'active';
      t.state = 'cancelled';
      if (t._img) {
        try { t._img.onload = null; t._img.onerror = null; t._img.src = ''; } catch (e) { /* ignore */ }
      }
      this._live.delete(t);
      if (wasActive) this._active = Math.max(0, this._active - 1);
      this.stats.cancelled++;
      this._pump();
    },

    /* 页面切换时清理该页面的任务（只清低优先级的，P0/P1 属于当前画面） */
    cancelTag(tag, maxLevel) {
      const cap = (maxLevel === undefined) ? 4 : maxLevel;
      let n = 0;
      for (let l = 0; l < this._q.length; l++) {
        if (l > cap) continue;
        this._q[l] = this._q[l].filter((t) => {
          if (t.tag !== tag) return true;
          this._cancel(t); n++;
          return false;
        });
      }
      Array.from(this._live).forEach((t) => {
        if (t.tag === tag && t.level <= cap && (t.state === 'queued' || t.state === 'active')) { this._cancel(t); n++; }
      });
      return n;
    },

    cancelBelow(level) {
      let n = 0;
      for (let l = level; l < this._q.length; l++) {
        this._q[l].forEach((t) => { this._cancel(t); n++; });
        this._q[l] = [];
      }
      return n;
    },

    clear() {
      this._q.forEach((q) => { q.forEach((t) => this._cancel(t)); q.length = 0; });
      return this.stats.cancelled;
    },

    snapshot() {
      const byLevel = this._q.map((q) => q.filter((t) => t.state === 'queued').length);
      return {
        active: this._active,
        queued: byLevel.reduce((a, b) => a + b, 0),
        byLevel,
        labels: this.LEVEL_LABEL,
        stats: Object.assign({}, this.stats),
      };
    },
  };

  /* ---------------------------------------------------------------
   * 8. PerfMonitor —— 只在 Debug 面板打开时采样，不常驻开销
   * ------------------------------------------------------------- */
  const PerfMonitor = {
    images: { loaded: 0, failed: 0 },
    _sizes: new Map(),
    fps: 0,
    running: false,
    _raf: null,
    _last: 0,
    _frames: 0,
    _t0: 0,

    observeImages() {
      document.addEventListener('load', (e) => {
        const el = e.target;
        if (!el || el.tagName !== 'IMG') return;
        this.images.loaded++;
        const k = el.naturalWidth + '×' + el.naturalHeight;
        this._sizes.set(k, (this._sizes.get(k) || 0) + 1);
      }, true);
      document.addEventListener('error', (e) => {
        const el = e.target;
        if (!el || el.tagName !== 'IMG') return;
        this.images.failed++;
      }, true);
    },

    decodedMB() {
      let b = 0;
      this._sizes.forEach((n, k) => {
        const p = k.split('×');
        b += n * (parseInt(p[0], 10) || 0) * (parseInt(p[1], 10) || 0) * 4;
      });
      return b / 1048576;
    },

    sizes() {
      return Array.from(this._sizes.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([k, n]) => ({ size: k, count: n }));
    },

    start() {
      if (this.running) return;
      this.running = true;
      this._t0 = this._last = performance.now();
      this._frames = 0;
      const tick = (now) => {
        if (!this.running) return;
        this._frames++;
        const dt = now - this._t0;
        if (dt >= 500) {
          this.fps = Math.round((this._frames * 1000) / dt);
          this._frames = 0;
          this._t0 = now;
        }
        this._raf = requestAnimationFrame(tick);
      };
      this._raf = requestAnimationFrame(tick);
    },

    stop() {
      this.running = false;
      if (this._raf) cancelAnimationFrame(this._raf);
      this._raf = null;
      this.fps = 0;
    },

    snapshot() {
      return {
        images: { loaded: this.images.loaded, failed: this.images.failed },
        decodedMB: this.decodedMB(),
        sizes: this.sizes(),
        cache: {
          hits: ArtworkCache.stats.hits,
          misses: ArtworkCache.stats.misses,
          hitRate: ArtworkCache.hitRate(),
          entries: ArtworkCache.entryCount(),
          bytes: ArtworkCache.stats.bytes,
          evicted: ArtworkCache.stats.evicted,
          retries: ArtworkCache.stats.retries,
        },
        queue: PreloadQueue.snapshot(),
        fps: this.fps,
      };
    },
  };

  window.Artwork = {
    SIZES, SLOTS, CACHE, SOURCES,
    ArtworkCache, PreloadQueue, PerfMonitor,
    getArtwork, forSlot, url, hash16,
    resetCache: () => ArtworkCache.reset(),
    stats: () => PerfMonitor.snapshot(),
  };
})();
