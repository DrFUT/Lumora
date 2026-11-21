/* MyCinema 首页视觉原型 · 交互逻辑
 * 纯前端 Mock，不接任何后端。目的：验证"进入私人影院"的视觉方向。
 */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const state = {
  view: 'home',            // 当前激活的导航项（home 或频道 key）
  mode: 'home',            // 'home' | 'channel' | 'library'
  channel: null,           // 当前频道 key
  libraryCollection: null, // 完整库作用域（collection id；null = 整个频道）
  libQuery: '',
  libGenre: 'all',
  libDecade: 'all',
  libSort: 'default',
  heroIdx: 0,
  kenBurns: true,
  autoRotate: true,
  ambLevel: 2, // 0 关闭 / 1 低 / 2 标准 / 3 影院
  depth: true,
  heroLayout: 'auto', // 'center' | 'golden' | 'auto'
  gridFilter: 'all',
  perfMode: true,   // 滚动后降低动态（Full Cinema → Cinema Ambient）
  idleFade: true,   // 空闲时淡出导航控制层
  libSelect: false, // 完整库：批量管理模式
  libPicked: [],    // 完整库：已选中的作品 id
};

let heroList = [];
let rotateTimer = null;
let chanTimer = null;      // 频道小 Hero 轮播
let chanIdx = 0;
let chanData = null;

const LAYOUT_LABEL = { center: '影院中心', golden: '黄金构图', auto: '自动' };
const AMB_LABEL = { 0: '关闭', 1: '低', 2: '标准', 3: '影院' };

/* Collection 的语义类型与创建方式（决定合集卡片上的标签） */
const COLLECTION_TYPE_LABEL = {
  list: '片单', director: '导演作品', quality: '画质合集',
  theme: '主题合集', awards: '获奖片单', ai: 'AI 合集',
};
const SOURCE_LABEL = { manual: '手动', rule: '规则', ai: 'AI 生成' };

/* ---------------- 工具 ---------------- */

function fmtRemain(p) {
  const left = Math.max(0, p.dur - p.pos);
  const m = Math.round(left / 60);
  if (m >= 60) return `剩余 ${Math.floor(m / 60)} 小时 ${m % 60} 分`;
  return `剩余 ${m} 分钟`;
}

function fmtDuration(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} 小时 ${m} 分` : `${m} 分钟`;
}

let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), 2200);
}

/* ---------------- 播放状态反馈（UI-4 · T3.3 播放一期） ----------------
   ★ 独立于 toast：`.toast { pointer-events: none }`，而 `S-4`（设置入口提示）
     必须**真实可点击** ⇒ 用一个自建元素，⛔ 不改造 `toast()`（授权 `UI-C`/`X-14`）。
   ★ 元素挂 `document.body`：`renderChannel`/`renderGrid` 会整体重建内容区 DOM，
     挂 body 才不受重渲染与 `query-core` 重入影响（设计 §5.3）。
   ★ 样式**内联**（授权 `UI-A`：⛔ 不改 `styles.css`/`index.html`）。
   ★ 四态（授权 `T-3`，⛔ 不新增）：S-1 loading ／ S-2 ok ／ S-3 player_not_found ／ S-4 settings_hint。 */

const PLAY_STATE = {
  LOADING: 'loading',                 // S-1
  OK: 'ok',                           // S-2
  PLAYER_NOT_FOUND: 'player_not_found', // S-3
  START_FAILED: 'start_failed',       // 失败态（PLAYBACK_START_FAILED ／ 其它）
};

/* 模块级状态容器（幂等不变量 · 设计 §5.4）：
   · 同一时刻至多一个反馈元素 → `playFeedbackEl` 单例
   · 同一时刻至多一个清理定时器 → `playFeedbackTimer` 单例
   · `playSeq` 令牌：防"旧定时器杀掉新元素" */
let playBusy = false;         // L-1 全局 in-flight 标志（防三入口跨入口并发）
let playFeedbackEl = null;    // 反馈元素单例
let playFeedbackTimer = null; // 清理定时器单例
let playSeq = 0;              // 状态令牌

/* 时限（设计 §5.2）—— `S-1` 不自动清理，由命令返回驱动 */
const PLAY_TTL_OK = 2200;         // S-2 与既有 toast 节奏一致
const PLAY_TTL_FAIL = 3500;       // 失败态 / S-3（S-4 同生同灭，需更久可读可点）
const PLAY_LOADING_TIMEOUT = 15000; // S-1 兜底：对齐 ipc-bridge DEFAULT_TIMEOUT_MS

/** 确保反馈元素存在（存在则复用，⛔ 不叠加）。挂 `document.body` ＋ 内联样式。 */
function playFeedbackEnsure() {
  if (playFeedbackEl && playFeedbackEl.isConnected) return playFeedbackEl;
  const el = document.createElement('div');
  el.setAttribute('role', 'status');          // 可读语义：屏幕阅读器播报
  el.setAttribute('aria-live', 'polite');
  el.style.cssText = [
    'position:fixed',
    'left:50%',
    'bottom:40px',
    'transform:translateX(-50%)',
    'z-index:70',
    'max-width:min(560px,86vw)',
    'padding:12px 20px',
    'border-radius:14px',
    'background:rgba(20,20,24,0.96)',
    'border:1px solid rgba(255,255,255,0.14)',
    'color:#f2f2f5',
    'font-size:14px',
    'line-height:1.5',
    'box-shadow:0 10px 34px rgba(0,0,0,0.45)',
    'display:flex',
    'align-items:center',
    'gap:10px',
    'opacity:0',
    'transition:opacity 220ms ease',
  ].join(';');
  document.body.appendChild(el);
  /* 淡入（下一帧，确保 transition 生效） */
  requestAnimationFrame(() => { el.style.opacity = '1'; });
  playFeedbackEl = el;
  return el;
}

/** 清空并复位反馈元素（切状态时**复用同一元素**，只换内容）。 */
function playFeedbackReset(el) {
  el.textContent = '';
  el.style.pointerEvents = 'none';
}

/** 渲染四态之一。`opts.onSettings` 存在 ⇒ 追加**真实可点击**的设置入口（S-4）。 */
function playFeedbackRender(status, workTitle, opts) {
  const el = playFeedbackEnsure();
  clearTimeout(playFeedbackTimer);
  playFeedbackTimer = null;
  playFeedbackReset(el);

  const dot = document.createElement('span');
  dot.setAttribute('aria-hidden', 'true');
  dot.style.cssText = 'flex:0 0 auto;width:8px;height:8px;border-radius:50%';
  const text = document.createElement('span');
  text.style.cssText = 'flex:1 1 auto;min-width:0';
  const name = workTitle ? `「${workTitle}」` : '';

  if (status === PLAY_STATE.LOADING) {
    /* S-1：指示器 ＋ 文本（指示器用内联旋转动画，⛔ 不写 styles.css） */
    dot.style.cssText += ';background:#8ab4ff;box-shadow:0 0 0 3px rgba(138,180,255,0.2)';
    text.setAttribute('aria-busy', 'true');
    text.textContent = `正在启动播放器… ${name}`;
  } else if (status === PLAY_STATE.OK) {
    dot.style.cssText += ';background:#7ee0a3';
    text.textContent = `已启动 PotPlayer ${name}`;
  } else if (status === PLAY_STATE.PLAYER_NOT_FOUND) {
    dot.style.cssText += ';background:#ff9d6b';
    text.textContent = '未找到 PotPlayer，请安装或手动指定路径';
  } else {
    /* 失败态（PLAYBACK_START_FAILED ／ 其它未预期失败）
       ★ `DP-8`（2026-10-12 第 37 轮 · HY4 授权「最小修复 · **只改文案**」）：
         ⛔ 不新增 `PLAY_STATE` 第 5 态、⛔ 不新增错误码 ⇒ 改由 `opts.message` **覆写文案**来区分归因。
         ⛔ 未给 `message` 时**逐字保持**旧文案（⇒ `PLAYBACK_START_FAILED` 等行为完全不变）。 */
    dot.style.cssText += ';background:#ff7a7a';
    text.textContent = (opts && typeof opts.message === 'string' && opts.message)
      ? opts.message
      : `播放器启动失败 ${name}，可稍后重试`;
  }

  el.appendChild(dot);
  el.appendChild(text);

  /* S-4：设置入口 —— 与 S-3 **同生同灭**，⛔ 不单独计时 */
  if (opts && typeof opts.onSettings === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '手动指定 PotPlayer 路径';
    btn.style.cssText = [
      'flex:0 0 auto',
      'pointer-events:auto',
      'background:transparent',
      'border:1px solid rgba(255,255,255,0.28)',
      'border-radius:999px',
      'color:#8ab4ff',
      'font-size:13px',
      'padding:5px 12px',
      'cursor:pointer',
    ].join(';');
    btn.addEventListener('click', (ev) => { ev.stopPropagation(); opts.onSettings(); });
    el.appendChild(btn);
  }

  el.style.pointerEvents = 'none'; // 默认整体不拦截点击；仅 S-4 按钮内联 pointer-events:auto
}

/** 定时清理（校验令牌：⛔ 旧定时器不许杀新元素 · 设计 §5.4）。 */
function playFeedbackScheduleClear(ttl) {
  const seq = playSeq;
  clearTimeout(playFeedbackTimer);
  playFeedbackTimer = setTimeout(() => {
    if (seq !== playSeq) return;           // 已被新一次播放覆盖 ⇒ 不清理
    if (!playFeedbackEl) return;
    playFeedbackEl.style.opacity = '0';
    const el = playFeedbackEl;
    setTimeout(() => { if (playFeedbackEl === el) { el.remove(); playFeedbackEl = null; } }, 240);
    playFeedbackTimer = null;
  }, ttl);
}

/* L-2 触发元素视觉锁定（内联，⛔ 不改 styles.css）／L-3 解锁。
   ⚠ 卡片是 `<article>`、Hero 是 `<button>` ⇒ 仅对 `<button>` 用 `disabled`。 */
function playLockTrigger(triggerEl) {
  if (!triggerEl || !triggerEl.style) return;
  triggerEl.style.opacity = '0.6';
  triggerEl.style.pointerEvents = 'none';
  if (triggerEl.tagName === 'BUTTON') triggerEl.disabled = true;
}
function playUnlockTrigger(triggerEl) {
  if (!triggerEl || !triggerEl.style) return;
  triggerEl.style.opacity = '';
  triggerEl.style.pointerEvents = '';
  if (triggerEl.tagName === 'BUTTON') triggerEl.disabled = false;
}

/** 错误码 → 状态映射（契约 `:65` 精确匹配；⛔ 不显示 Rust 原始 message）。 */
/**
 * ★★ `invokeSafe` 失败信封 → 错误码 —— **唯一**出口（`DP-13` 修复 · 第 39 轮）
 * bridge `invokeSafe()` 的真实失败返回 = **`{ ok:false, error:{ code, message } }`**
 * （⛔ 既不是扁平 `{code}`，也不是 `{detail:{code}}`）。
 *
 * ⛔⛔ **为什么必须收敛成一处**（★ 与 `GATE-DEBT-01~04` **同一病根**）：
 *   第 37 轮只把 `playFailureMessage()` 改对了信封，而 `playStateFromError()`
 *   **另有一份**硬编码（`err.code || err.detail.code`）⇒ 真机恒为 `undefined`
 *   ⇒ `PLAYBACK_PLAYER_NOT_FOUND` **永不命中** ⇒ **S-3（未找到 PotPlayer）成为死代码**
 *   （登记 **`DP-13`**）⇒ 未装播放器的用户只会看到「播放器启动失败…可稍后重试」。
 *   ⇒ 同一不变量**两处硬编码** ⇒ 改一处、另一处陈旧。⇒ 收敛为**单一出口**。
 *
 * ⛔ 边界：`PLAY_STATE` 仍 **4 键** · ⛔ 不新增状态 · ⛔ 不新增错误码 · ⛔ 不改契约。
 */
function playEnvelopeCode(err) {
  const layers = [err && err.error, err && err.detail, err];
  for (let i = 0; i < layers.length; i += 1) {
    const c = layers[i];
    if (c && typeof c.code === 'string' && c.code) return c.code;
  }
  return null;
}

function playStateFromError(err) {
  const code = playEnvelopeCode(err);
  if (code === 'PLAYBACK_PLAYER_NOT_FOUND') return PLAY_STATE.PLAYER_NOT_FOUND;
  return PLAY_STATE.START_FAILED;
}

/**
 * ★ `DP-8`（2026-10-12 第 37 轮 · HY4 授权「最小修复 · **只改文案**」）：
 *   失败态的**文案归因覆写**——修「缺资源却报『播放器启动失败』」这一**错误归因**。
 *
 * ⛔ 授权边界（明文）：**保持 `PLAY_STATE` 四键** · **不新增状态** · **不扩大契约**
 *   ⇒ 本函数**只返回字符串**，⛔ 不改 `playStateFromError()` 返回的状态、
 *   ⛔ 不新增 `PLAY_STATE` 第 5 态、⛔ 不新增错误码。
 *
 * ★ 判定依据：`not_found` 是契约 §1.3 **既有码**（授权 `E-4`），语义 = 「产不出
 *   `PlayableLocation`」，覆盖 `work_not_found` / `no_media_file` / `no_library` /
 *   `no_source`（`service/playback_location.ts:257` `failureCode()`）＋ Rust 侧
 *   `PlayableLocation.uri` 缺失／为空（`src-tauri/src/lib.rs:381-390`）。
 *   ⇒ 这一类一律是**资源缺失**，与「播放器已找到但启动失败」是两种完全不同的归因。
 *
 * ⛔ 其余情形（含 `PLAYBACK_START_FAILED`）一律返回 `''`
 *   ⇒ `playFeedbackRender()` **逐字沿用**旧文案 ⇒ 行为零变化。
 */
function playFailureMessage(err, workTitle) {
  /* ★★ 信封形状（⛔ 第 37 轮**真机**取证订正 —— 首版写错 ⇒ 修复**完全不生效**）：
     `bridge/ipc-bridge.js` 的 `invokeSafe()` 真实返回 = **`{ ok:false, error:{ code, message } }`**
     ⇒ 主判据**必须**读 `err.error.code`。
     ⚠ 首版沿用旧 `playStateFromError()` 的 `err.code || err.detail.code` —— 该写法对
     `invokeSafe` 的真实返回值**恒为 undefined** ⇒ 真机实测仍显示旧文案「播放器启动失败」
     （`playWork()` 传入的是整个 `res`，不是 `res.error`）⇒ 已按真机证据订正。
     ⛔ `err.code` / `err.detail.code` 仅保留作**兜底**（其它调用面），⛔ 不作主判据。
     ★ 第 39 轮（`DP-13`）：判定逻辑**收敛到 `playEnvelopeCode()`** 单一出口
       （⛔ 同一不变量两处硬编码 = `GATE-DEBT-01~04` 病根）⇒ 行为**逐字等价**。 */
  const code = playEnvelopeCode(err);
  if (code === 'source_unreachable') return '无法读取已保存的媒体源凭据。请在数据源设置中重新保存用户名和密码并验证连接。';
  if (code !== 'not_found') return '';
  const name = workTitle ? `「${workTitle}」` : '';
  return `${name} 未找到可播放的媒体文件`;
}

/* ★ 唯一编排入口（UI-4 独立函数 · 新增）。
   ⚠ 本 STEP 只新增本函数与上述组件，**不接三入口**（`UI-1`/`UI-2`/`UI-3` 留 STEP-3）。 */
async function playWork(workId, triggerEl, episodeId) {
  /* L-1：全局 in-flight —— 三入口跨入口全覆盖 */
  if (playBusy) return;
  if (!workId) return;
  playBusy = true;
  playSeq += 1;                       // 新令牌：作废旧清理定时器
  playLockTrigger(triggerEl);

  const title = (MOCK.getWork && MOCK.getWork(workId) && MOCK.getWork(workId).title) || '';

  /* ① 状态机置 S-1 ＋ 显示反馈 */
  playFeedbackRender(PLAY_STATE.LOADING, title);
  const loadingSeq = playSeq;
  const loadingTimeout = setTimeout(() => {
    /* S-1 兜底：⛔ 不无限 Loading（若此刻仍是本次 loading 才生效） */
    if (loadingSeq !== playSeq) return;
    playFeedbackRender(PLAY_STATE.START_FAILED, title);
    playFeedbackScheduleClear(PLAY_TTL_FAIL);
  }, Math.max(PLAY_LOADING_TIMEOUT, 60000));

  let launched = false;
  try {
    /* ④ 真实播放调用 —— 走公开面 `window.LUMORA.invokeSafe`（失败是预期分支，不抛） */
    const api = (typeof window !== 'undefined' && window.LUMORA) ? window.LUMORA : null;
    if (!api || typeof api.invokeSafe !== 'function') {
      throw new Error('LUMORA API unavailable');
    }
    const selection = episodeId ? {episodeId:Number(episodeId)} : {};
    const res = await api.invokeSafe('play_launch', { workId, ...selection }, { timeoutMs: 60000 });
    clearTimeout(loadingTimeout);
    if (loadingSeq !== playSeq) return;    // 期间已被新一次播放覆盖 ⇒ 让新状态接管
    if (res && res.ok) {
      launched = true;
      if (res.data?.backend === 'lumora-player' && res.data.playback) {
        window.dispatchEvent(new CustomEvent('lumora-playback-opened', {detail:res.data.playback}));
      }
      /* ⑤ 播放已启动后记录本次会话；记录失败不否认已启动，但必须反馈给用户。 */
      let historySaved = res.data?.historySaved === true;
      // Rust already submitted the frozen launch event. A lost/failed database
      // response retries the SAME event; never resolve the primary again.
      if (!historySaved && res.data?.historyEvent) {
        try {
          const history = await api.invokeSafe('playback_update', { event: res.data.historyEvent });
          historySaved = !!(history && history.ok);
        } catch (_e) { /* 播放器已经启动，记录失败单独反馈 */ }
      }
      if (!historySaved) {
        toast('播放器已启动，但最近播放记录保存失败');
      } else if (typeof state !== 'undefined' && state.view === 'home' && typeof homeRealRails === 'function') {
        const content = $('#content');
        if (content) homeRealRails(content);
      }
      /* ⑦ 状态机置 S-2 → 定时清理 */
      playFeedbackRender(PLAY_STATE.OK, title);
      playFeedbackScheduleClear(PLAY_TTL_OK);
    } else {
      /* ⑥ 错误码 → 文案（S-3 ＋ S-4 设置入口 ／ 失败态） */
      const st = playStateFromError(res);
      if (st === PLAY_STATE.PLAYER_NOT_FOUND) {
        playFeedbackRender(PLAY_STATE.PLAYER_NOT_FOUND, title, {
          onSettings: () => openSettings('playback'),
        });
      } else {
        /* ★ `DP-8`：`not_found`（资源缺失）⇒ 覆写文案；其余 ⇒ `''` ⇒ 逐字沿用旧文案。 */
        playFeedbackRender(PLAY_STATE.START_FAILED, title, {
          message: playFailureMessage(res, title),
        });
      }
      playFeedbackScheduleClear(PLAY_TTL_FAIL);
    }
  } catch (err) {
    /* 未预期异常也归入失败态（⛔ 不留 Loading、⛔ 不留锁） */
    clearTimeout(loadingTimeout);
    if (loadingSeq === playSeq) {
      playFeedbackRender(playStateFromError(err), title, {
        message: playFailureMessage(err, title),
      });
      playFeedbackScheduleClear(PLAY_TTL_FAIL);
    }
  } finally {
    /* 解锁**早于**文案清理（设计 §4.3）：失败后用户可立刻重试 */
    playBusy = false;
    playUnlockTrigger(triggerEl);
    if (!launched) { /* 失败/异常路径已各自排好清理；此处无需额外动作 */ }
  }
}

/* Channel 的影院气氛（不是皮肤）：只切环境灯 / Hero 氛围的色相与饱和，
   不换 UI、不改布局、不动字体。neutral 是默认，不写 CSS 规则。 */
const CHANNEL_THEMES = ['neutral', 'deep-space', 'warm', 'nature'];

function applyChannelTheme(ch) {
  const t = (ch && ch.theme) ? ch.theme : 'neutral';
  CHANNEL_THEMES.forEach((k) => document.body.classList.toggle('theme-' + k, k === t));
}

/* ---------------- 导航 ---------------- */

function buildNav() {
  const wrap = $('#navLinks');
  wrap.innerHTML = '';
  MOCK.navItems().forEach((item) => {
    const a = document.createElement('a');
    a.className = 'nav-link' + (state.view === item.key ? ' is-active' : '');
    a.href = '#';
    a.textContent = item.label;
    a.dataset.view = item.key;
    a.addEventListener('click', (e) => { e.preventDefault(); setView(item.key); });
    wrap.appendChild(a);
  });
}

/* 一级导航 = 频道。首页是最大 Hero；其余频道进入"频道大厅"（小 Hero + Rails）。
   完整库（Grid）不在导航里，只能从大厅的「查看全部」进入。 */
function setView(key) {
  heroPreviewWorkId = null;
  leaveOtherSecondaryPages('main');
  const isHome = key === 'home';
  /* R3-L1 · 校验链必须与渲染链同源：导航项由 `MOCK.navItems()` 渲染（见 `buildNav`），
     守卫就不能只问 `MOCK.channel()`（它读原型常量 `CHANNELS`，不认识 DB 自建频道）。
     保留 `MOCK.channel()` fallback —— 防两集合出现差异时被误拒。 */
  if (!isHome && !MOCK.navItems().some((n) => n.key === key) && !MOCK.channel(key)) { setView('home'); return; }
  state.view = key;
  state.mode = isHome ? 'home' : 'channel'; queueMicrotask(lumoraNavigationChanged);
  state.channel = isHome ? null : key;
  state.libraryCollection = null;
  state.gridFilter = 'all';
  state.libQuery = ''; state.libGenre = 'all'; state.libDecade = 'all'; state.libSort = 'default';
  state.libSelect = false; state.libPicked = [];

  $$('.nav-link').forEach((a) => a.classList.toggle('is-active', a.dataset.view === key));
  /* 非首页一律收起首页那套整屏 Hero 前景（指示点 / "向下进入片库" 都不该留） */
  document.body.classList.toggle('is-list', !isHome);
  window.scrollTo({ top: 0, behavior: 'auto' });

  /* 切页即回收：上一页排队的低优先级任务全部取消，绝不带着旧页面的预加载跑 */
  Artwork.PreloadQueue.cancelTag('hero', 4);
  Artwork.PreloadQueue.cancelTag('chan', 4);

  const bg = $('#heroBg');
  const fg = $('#heroFg');
  const stage = $('#heroStage');

  if (isHome) {
    applyChannelTheme(null);
    stage.style.display = '';
    bg.classList.remove('is-off');
    fg.classList.remove('is-off');
    stopChanRotate();
    renderHome();
    startRotate();
    showHero(state.heroIdx);
  } else {
    stage.style.display = 'none';
    /* 频道大厅也继承影院空间：保留空间层的光斑 / 环境光 / 颗粒，
       只收掉首页那层"当前影片的画面"与整屏 Hero 前景。 */
    bg.classList.remove('is-off');
    fg.classList.add('is-off');
    stopRotate();
    renderChannel(key);
  }
  updateScrollState();
}

/* 完整库：从大厅的「查看全部」进入。这里是资料库，不是浏览空间。 */
function openLibrary(kind, collectionId) {
  heroPreviewWorkId = null;
  leaveOtherSecondaryPages('main');
  state.view = kind;
  state.mode = 'library'; queueMicrotask(lumoraNavigationChanged);
  state.channel = kind;
  state.libraryCollection = collectionId || null;
  state.gridFilter = 'all';
  state.libQuery = ''; state.libGenre = 'all'; state.libDecade = 'all'; state.libSort = 'default';
  state.libSelect = false; state.libPicked = [];

  $$('.nav-link').forEach((a) => a.classList.toggle('is-active', a.dataset.view === kind));
  document.body.classList.toggle('is-list', true);
  window.scrollTo({ top: 0, behavior: 'auto' });

  $('#heroStage').style.display = 'none';
  $('#heroBg').classList.remove('is-off');
  $('#heroFg').classList.add('is-off');
  stopRotate();
  stopChanRotate();
  /* 档案室仍属于这个频道的空间，所以继承它的影院气氛 */
  applyChannelTheme(MOCK.channel(kind));

  renderGrid(kind, state.libraryCollection);
  updateScrollState();
}

/* 影院中心：内容居中于画面视觉中心，强调画面完整
 * 黄金构图：内容落在画面主体的**对侧**——主体在右→左偏，主体在左→右偏。
 *           绝不是“固定左栏”；两侧都不贴边（≥6.5vw）
 * 自动    ：主体居中→影院中心；主体偏一侧→黄金构图
 */
function resolveLayout(w) {
  const s = MOCK.subjectOf(w);
  if (state.heroLayout === 'center') return 'center';
  if (state.heroLayout === 'golden') return s === 'left' ? 'right' : 'left';
  return MOCK.layoutFor(w);
}

function applyHeroLayout(w) {
  const mode = resolveLayout(w);
  document.body.classList.toggle('hero-center', mode === 'center');
  document.body.classList.toggle('hero-left', mode === 'left');
  document.body.classList.toggle('hero-right', mode === 'right');
  return mode;
}

function updateLayoutNote(w) {
  const note = $('#layoutNote');
  if (!note) return;
  const mode = resolveLayout(w);
  const where = { right: '主体在右', center: '主体居中', left: '主体在左' }[MOCK.subjectOf(w)];
  const side = mode === 'center' ? '影院中心' : (mode === 'left' ? '黄金构图 · 左偏' : '黄金构图 · 右偏');
  const why = mode === 'center' ? '画面本身是主体' : '文字落在主体对侧';
  note.textContent = where + ' → ' + side + '（' + why + '）。自动模式综合主体位置、人物位置与画面空白区判定。';
  const tn = $('#heroTestNote');
  if (tn) tn.textContent = '当前：' + w.title + ' · ' + side + '　｜　电影 > 空间 > UI';
}

function syncLayoutSeg() {
  $('#layoutSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('is-on', b.dataset.layout === state.heroLayout));
}

function bindLayoutSeg() {
  $('#layoutSeg').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-layout]');
    if (!btn) return;
    state.heroLayout = btn.dataset.layout;
    syncLayoutSeg();
    saveCinemaPreferences();
    showHero(state.heroIdx);
    toast('Hero 布局：' + LAYOUT_LABEL[state.heroLayout]);
  });
  syncLayoutSeg();
}

function syncAmbSeg() {
  $('#ambSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('is-on', Number(b.dataset.amb) === state.ambLevel));
}

function bindAmbSeg() {
  $('#ambSeg').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-amb]');
    if (!btn) return;
    state.ambLevel = Number(btn.dataset.amb);
    syncAmbSeg();
    applyAmbient();
    saveCinemaPreferences();
    toast('环境灯：' + AMB_LABEL[state.ambLevel]);
  });
  syncAmbSeg();
}

/* 验收测试：直接跳到指定片源，用来检查三类画面下的表现
   星际穿越 = 主体居中 → 影院中心
   银翼杀手 = 主体在右 → 黄金构图·左偏
   爱乐之城 = 主体偏左 → 黄金构图·右偏 */
function bindHeroTest() {
  const root = $('#heroTest');
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-hero]');
    if (!btn) return;
    const w = heroPresetWorks().find((item) => item.id === btn.dataset.hero);
    if (!w) return;
    heroPreviewWorkId = w.id;
    showHero(0);
    stopRotate();
    /* 只高亮当前这一行，避免三行同时亮起 */
    root.querySelectorAll('[data-hero]').forEach((b) => b.classList.toggle('is-on', b === btn));
    const mode = resolveLayout(w);
    const side = mode === 'center' ? '影院中心' : (mode === 'left' ? '黄金构图 · 左偏' : '黄金构图 · 右偏');
    toast(w.title + ' · ' + side);
  });
}

/* ---------------- Hero（作为整个页面的背景层） ---------------- */

/* ---------------- Hero 大图分期加载 ----------------
   10 部作品各有 far + near 两层（共用同一个链接）。一次性写死背景 = 开屏就并发 10 个
   1600×900 请求，既和轮播图抢连接，又让 10 个全屏模糊层都带上内容 —— 光栅内存直接爆掉，
   而"首页多个 Rail 同时存在时图层抖动"的根子就在这里。
   现在：只给**当前 ±1** 写背景，其余排队在空闲时一张一张预热。
   轮播间隔 10s，预取提前量充足 —— 画面与动画完全不变。 */
function heroSetBg(i) {
  const w = heroList[i];
  if (!w) return;
  const far = $$('#heroFar > div')[i];
  const near = $$('#heroNear > div')[i];
  /* 取图统一问 ArtworkService（槽位 = heroFar / heroNear），页面不再拼 URL */
  if (far && !far.style.backgroundImage) {
    far.style.backgroundImage = `url("${Artwork.url(w, 'backdrop', 'heroFar')}")`;
    far.classList.remove('is-empty');
  }
  if (near && !near.style.backgroundImage) {
    near.style.backgroundImage = `url("${Artwork.url(w, 'backdrop', 'heroNear')}")`;
    near.classList.remove('is-empty');
  }
}

/* 当前这一张 + 前后各一张：轮播、前后跳转都不会出现空层 */
function heroEnsureAround(i) {
  const n = heroList.length;
  if (!n) return;
  const cur = i % n, next = (i + 1) % n, prev = (i - 1 + n) % n;
  heroSetBg(cur);
  heroSetBg(next);
  heroSetBg(prev);
  heroQueueLoad(cur, 0);
  heroQueueLoad(next, 1);
  heroQueueLoad(prev, 1);
}

/* 把某张 Hero 的图交给后台队列（P0 = 正在画面上，P1 = 下一张，提前量）。
   队列只负责"把字节放进缓存"，不负责渲染 —— 渲染永远由 heroSetBg 决定。 */
function heroQueueLoad(i, level) {
  const w = heroList[i];
  if (!w) return;
  Artwork.PreloadQueue.enqueue(Artwork.url(w, 'backdrop', 'heroNear'), level, 'hero');
  /* 远景只有当前这张值得抢（它就是正在被看到的那层） */
  if (level === 0) Artwork.PreloadQueue.enqueue(Artwork.url(w, 'backdrop', 'heroFar'), level, 'hero');
}

/* 其余 Hero 大图交给后台队列慢慢预热（P4 = 空闲才跑，不抢首屏带宽）。
   原来这里是一段手写的串行 + requestIdleCallback，现在统一由 PreloadQueue 管：
   可取消、可统计，页面切走时能整批清掉。
   两张图都进缓存后才铺背景 —— 与改造前的行为一致。 */
function heroWarmRest() {
  /* ★ 第 29 轮：Hero 恒有内容 ⇒ 只需防空数组。
     ★ 第 30 轮更正：`heroList` 现在是**多个内置预设影视**（恢复原版轮播）
       ⇒ 预热照原版逐张走 P4 空闲队列（⛔ 不抢首屏带宽）。
       ⛔ 预热的是 Hero **背景图**，与"真实入库与否"无关 —— 内置预设本来就有
          程序化生成的背景资源，⛔ 不因此虚构任何媒体文件或播放地址。 */
  if (!Array.isArray(heroList) || !heroList.length) return;
  heroList.forEach((w, i) => {
    const far = $$('#heroFar > div')[i];
    if (far && far.style.backgroundImage) return;
    Artwork.PreloadQueue.enqueue(Artwork.url(w, 'backdrop', 'heroNear'), 4, 'hero');
    Artwork.PreloadQueue.enqueue(Artwork.url(w, 'backdrop', 'heroFar'), 4, 'hero', () => heroSetBg(i));
  });
}

let heroPreload = null;

/* Hero 是唯一"必须最先到"的图。CSS 背景图没有 fetchpriority，
   所以用一条 <link rel=preload> 替它抢队首；切片时只改 href，不重复插节点。 */
function heroPreloadSet(i) {
  const w = heroList[i];
  if (!w) return;
  if (!heroPreload) {
    heroPreload = document.createElement('link');
    heroPreload.rel = 'preload';
    heroPreload.as = 'image';
    heroPreload.setAttribute('fetchpriority', 'high');
    document.head.appendChild(heroPreload);
  }
  const u = Artwork.url(w, 'backdrop', 'heroNear');
  if (heroPreload.getAttribute('href') !== u) heroPreload.setAttribute('href', u);
}

/* ---------------- Hero 内置预设 / 兜底（第 30 轮 · HY4 产品方向更正） ----------------
 * ★★ 第 30 轮更正（⛔ 取代第 29 轮 §A-1「单张静态默认大图」裁定，**原裁定作历史保留**）：
 *     HY4 明确要求「首页 Hero 应恢复**原来存在的多个默认影视作品** Hero，
 *     而不是只显示一张静态默认海报」。
 *   ⇒ 默认 Hero 恢复为**多个内置默认影视 Hero**（原型自带首页展示预设），并恢复
 *     原版的轮播、底部多指示点、手动切换与 Ken Burns 背景效果。
 * ★ 三类数据源必须**严格区分**（裁定 §一.2 / §二）：
 *     ① **内置预设** = 原型自带的首页展示预设（`MOCK.heroWorks()`，11 部）
 *        ⛔ **不代表**它们已存在于用户媒体库 ⇒ 必须标注「内置展示预设」，
 *        ⛔ 不得挂 `data-play` / `data-detail` / `data-fav`（＝虚构播放地址 /
 *           真实媒体信息 / 数据库收藏记录）。
 *     ② **真实媒体库作品** = 实际扫描入库、有真实数据的作品（`heroState === 'ok'`）。
 *     ③ **用户自定义 Hero** = 用户主动选择的真实作品（`custom` 模式 · `localStorage`）。
 * ★ 内置预设使用 `MOCK.heroWorks()` 初始化，保留多影视 Hero 的轮播行为。
 * ★ 保留第 28 / 29 轮的正确成果（裁定 §三）：空数组 / 无效索引 / 缺失作品 ⛔ 不抛；
 *   `loading` / `empty` / `error` / `nosrc` 三态仍由 **`renderHome()` 的 rail** 真实反馈
 *   （⛔ `loading` 不得伪装成空库、⛔ 失败不得伪装成空库）；加载失败 ⛔ 不白屏。
 * ★ `LUMORA_DEFAULT_HERO` 降级为**最后兜底**：仅在内置预设**也取不到**时
 *   （如 `UI_DATA` 缺失）才出现，避免首页无 Hero。
 *   ⛔ 它是**应用自己的默认视觉**，⛔ 不构成"伪造的一部电影"
 *     （不携带 year / rating / quality / runtime / overview / 播放目标）。 */
var LUMORA_DEFAULT_HERO = {
  id: 'lumora:default-hero',
  kind: 'movie',
  title: '你的私人影院',
  original: 'PRIVATE CINEMA · 默认大图',
  tagline: 'LUMORA',
  overview: '',
  palette: ['#0b0d12', '#151a24', '#2b3450'],
};

/* ★★ **静态预设快照**（第 30 轮真机验收查出的关键根因，⛔ 必须留档）
   ⚠ 运行时陷阱：`bridge/migrate.js` 会用**真实查询结果**覆盖 `UI_DATA.heroWorks`
     （第 28 轮方案 B：`work_hero` → `UI_DATA.heroWorks`；而 `Q-S4-1b` 明令
     ⛔ 不设 `work.featured` ⇒ 真实精选恒为**空数组** ⇒ 覆盖后 `heroWorks` = **0 部**）。
     真机实测：直接读 `MOCK.heroWorks()` 得到 `[]` ⇒ 「多影视 Hero」静默退回单张兜底图
     （本来就是用户看到的「只剩一个指示点」的原因之一）。
   ⇒ 这里在 **`app.js` 同步加载时**把原始静态预设**快照**下来 ——
     `index.html` script 顺序 = `data/ui.js` → `mock.js` → `artwork.js` → `app.js`，
     此刻 migrate 的 IPC **尚未回来**，快照里是原型自带的**原始**预设；
     ⛔ 之后再不受覆盖影响（这才是「原版多影视 Hero」的**数据源**）。
   ★ 顺带把 `palette` 归一化为数组（`MOCK.paletteFor()` 读 `p[0..2]`），算法与
     `prototype/mock.js` 的 `paletteArrayOf()` **同款** ⇒ 视觉与原版逐一致。
     ⛔ 刻意**不**走 `MOCK.getWork()` —— 免得把 mock 基线写进 `WORK_NORM` 缓存
     （既有缺陷族 `KI-T3-WORK-NORM-001`）。 */
function heroPaletteArray(p) {
  if (Array.isArray(p)) return p;
  if (p && typeof p === 'object') {
    var base = p.base || '#101014';
    var mid = p.mid || base;
    var accent = p.accent || mid;
    return [base, mid, accent, p.alt || accent];
  }
  return null;
}
var HERO_PRESET_SEED = null;
try {
  if (typeof window !== 'undefined' && window.UI_DATA && Array.isArray(window.UI_DATA.heroWorks)) {
    HERO_PRESET_SEED = window.UI_DATA.heroWorks.map(function (w) {
      if (!w || !w.id) return null;
      var pa = heroPaletteArray(w.palette);
      /* ★ `__heroPreset` = **显式身份标记**（第 31 轮 · `R-1`）⛔ 绝不可省略：
         预设 id 与真实 `work.id` 同编号空间，⛔ 不能靠 id 形态反推身份。 */
      return pa ? Object.assign({}, w, { palette: pa, __heroPreset: true }) : null;
    }).filter(function (w) { return !!w; });
  }
} catch (e) { HERO_PRESET_SEED = null; }
/* 系统设置里的影院效果预览只临时替换当前 Hero，不改变已保存的首页选择。 */
var heroPreviewWorkId = null;

/* ★ 内置预设影视 Hero（原版 `MOCK.heroWorks()`：原型自带首页展示预设）。
   ⛔ **不是**用户媒体库里的作品 ⇒ 由调用方标注区分，⛔ 不得挂播放 / 详情 / 收藏。
   ★ 数据源优先级：**静态快照** ＞ 运行时 `MOCK.heroWorks()`
     （⛔ 后者会被 migrate 用真实/空结果覆盖 —— 见上方 `HERO_PRESET_SEED` 注释）。
   ★ 取不到 / 抛异常 ⇒ 返回空数组（⛔ 不中断 `init()`，由调用方兜底）。 */
var heroPresetIds = null;
function heroPresetWorks() {
  var list = [];
  try {
    if (Array.isArray(HERO_PRESET_SEED) && HERO_PRESET_SEED.length) {
      list = HERO_PRESET_SEED.slice();
    } else {
      var raw = (typeof MOCK !== 'undefined' && typeof MOCK.heroWorks === 'function') ? MOCK.heroWorks() : null;
      list = (Array.isArray(raw) ? raw : []).filter(function (w) { return w && w.id; })
        .map(function (w) { return Object.assign({}, w, { __heroPreset: true }); });
    }
  } catch (e) { list = []; }
  /* ★ 顺带记录 id 集合 —— ⛔ **仅作诊断/自检用**（如断言与负向对照），
     ⛔⛔ **不参与身份判定**（`R-1`：预设 id 与真实 `work.id` 同编号空间，靠 id 判定必错）。 */
  heroPresetIds = {};
  list.forEach(function (w) { heroPresetIds[w.id] = true; });
  return list;
}

/* ★★ **显式身份**（第 31 轮 · HY4 §B.2 · 红线 `R-1`）
   ⛔⛔ **绝对不能**用「id 长什么样」判断身份：
     预设 id 形如 `movie:1`，与真实 `work.id`（`INTEGER PRIMARY KEY`，从 1 起）落在
     **同一编号空间**，而 `service/adapter.ts:240` 的 `parseWorkId()` **不校验 kind 白名单**
     ⇒ 两者格式完全无法区分。若靠 id 判定：
       · 预设 `movie:1` 被误判成真实作品 ⇒ `play_launch` / `work_get` 命中**不相干的真实影片**，
         且 `playback_update` **写入真实用户数据**（第 27 轮事故同类 · **不可逆**）；
       · 真实作品（id 恰好与某个预设相同）被误判成预设 ⇒ 按钮被禁用 ⇒ 功能丧失。
   ⇒ 身份**只**由显式标记 `__heroPreset` 决定（在快照 / 取数时就打上，⛔ 不可由 id 推导）。 */
var HERO_ID_PRESET = 'preset';       /* 内置展示预设（⛔ 非用户媒体库作品） */
var HERO_ID_REAL = 'real';           /* 真实入库作品（可播放 / 可查看详情） */
var HERO_ID_FALLBACK = 'fallback';   /* 应用自有兜底视觉（预设也取不到时） */
function heroIdentity(w) {
  if (!w || typeof w !== 'object') return null;
  if (w === LUMORA_DEFAULT_HERO || w.id === LUMORA_DEFAULT_HERO.id) return HERO_ID_FALLBACK;
  if (w.__heroPreset === true) return HERO_ID_PRESET;
  return HERO_ID_REAL;
}
/** 是否**内置预设**（⇒ 渲染必须区分，⛔ 不得挂虚构播放 / 详情 / 收藏）。 */
function isHeroPreset(w) { return heroIdentity(w) === HERO_ID_PRESET; }

/* ★★ **事件层身份闸门**（第 31 轮 · HY4 §B.5：`disabled` ⛔ 不得是**唯一**安全边界）
   仅对 `#heroContent` **内部**的触发元素生效 ⇒ 电影墙卡片 / 详情面板的 `[data-play]` ⛔ 不受影响。
   Hero 当前身份**不是**真实作品 ⇒ 一律拦截：⛔ 不发 IPC、⛔ 不写库、⛔ 不启动播放器。 */
function heroActionBlocked(triggerEl) {
  if (!triggerEl || !triggerEl.closest) return false;
  if (!triggerEl.closest('#heroContent')) return false;
  var w = (Array.isArray(heroList) ? heroList[state.heroIdx] : null);
  return heroIdentity(w) !== HERO_ID_REAL;
}

/* ★ 默认 / 自定义大图的最小持久化（第 29 轮 · HY4 §A3）。
   ⛔ **为什么不用 `work.featured`**：已接线写命令里**没有** `work_update`，
      用 `featured` 持久化必然要**扩 IPC 契约**（⛔ 未授权，见裁定 §A3 第 7 条）。
   ⛔ **为什么不用 `player_config_set`**：该命令请求体只收 `{potplayerPath}`。
   ⇒ 沿用前端既有的 `localStorage`（⛔ 零 DB 字段 / ⛔ 零迁移 / ⛔ 零契约扩展）。
   ⛔ 存储不可用时静默退回默认大图，⛔ 绝不中断 `init()`。 */
var HERO_STORE_KEY = 'lumora.hero';
var heroCustomWork = null;
var heroCustomWorks = [];
var heroCustomSeq = 0;
/* ★ 自定义大图的**有界**重试间隔（ms）· ⛔ 常量、⛔ 有上界（合计 ≈ 5.2 s） */
var HERO_CUSTOM_RETRY_MS = [1200, 4000];
function heroStore() {
  try { return JSON.parse(localStorage.getItem(HERO_STORE_KEY) || '{}') || {}; } catch (e) { return {}; }
}
function heroSave(patch) {
  try {
    var s = heroStore();
    Object.keys(patch).forEach(function (k) { s[k] = patch[k]; });
    localStorage.setItem(HERO_STORE_KEY, JSON.stringify(s));
  } catch (e) { /* noop */ }
}
function heroMode() { var m = heroStore().mode; return (m === 'custom' || m === 'default') ? m : 'auto'; }
function heroCustomIds() {
  var s = heroStore(), ids = Array.isArray(s.workIds) ? s.workIds : [s.workId];
  return Array.from(new Set(ids.filter(function (id) { return typeof id === 'string' && id; })));
}
function heroCustomId() { return heroCustomIds()[0] || ''; }

/* ★★ 真实作品**归一化**（第 29 轮真机验收发现并修复 · ⛔ 非放宽断言）
   `showHero()` 取色走 `MOCK.paletteFor(w)`，它读 `w.palette[0]`；
   而 IPC `work_get` 直出的 `UiWork.palette` 为 **`null`**（`asset` 表里没有海报）
   ⇒ 直接送进 Hero 会抛 `TypeError: Cannot read properties of null (reading '0')`
   （与既有 `KI-T3-WORK-NORM-001` 同类：**缓存原始态 ≠ 归一化态**）。
   ⇒ 这里统一走 `MOCK.getWork()`（**既有**出口，内部 `normWork` 会按 id 稳定补 `palette`），
     ⛔ 不自造取色算法、⛔ 不改 `mock.js`、⛔ 不写 `UI_DATA`。
   取不到归一化结果 ⇒ 返回 `null` ⇒ 由调用方回退内置默认大图（⛔ 不渲染半个 Hero、⛔ 不抛）。 */
function heroNormalize(w) {
  if (!w || !w.id) return null;
  if (Array.isArray(w.palette)) return w;
  try {
    var n = (typeof MOCK.getWork === 'function') ? MOCK.getWork(w.id) : null;
    /* ★★ **身份闸门**（第 29 轮验收发现并修复）：真实 id 与 mock 基线 id **同号**
       （都是 `movie:1…N`，既有 `KI-T3-WORK-NORM-001`）⇒ 若 `UI_DATA` 还没就绪，
       `MOCK.getWork(id)` 会**顶回 mock 基线**（实测把 Interstellar 显示成「银翼杀手 2049」）。
       ⇒ 只**借用**同一身份对象（id **且** title 都一致）的 `palette`，其余字段一律取自
       **真实** `work_get` 结果；身份不符 ⇒ 返回 `null`（⇒ 回退默认大图，⛔ 绝不拿假片冒充）。 */
    if (n && n.id === w.id && n.title === w.title && Array.isArray(n.palette)) {
      return Object.assign({}, w, { palette: n.palette });
    }
  } catch (e) { /* ⛔ 静默 */ }
  return null;
}

/* ★ Hero 图层随**列表变化**重建（第 29 轮真机验收发现并修复）。
   原版 `init()` 里 `heroList = MOCK.heroWorks(); buildHero(); showHero(0);` 是一次成型的；
   本轮 `showHero()` 改用 `heroRenderList()` 后，列表可能在 `buildHero()` **之后**才变化
   （空库 → 内置默认大图 / 真实作品到达 / 用户改自定义）⇒ 图层数与作品数**错位**
   （实测空库首启 `#heroFar`/`#heroNear` = **0 层**，只剩环境灯）。
   ⇒ 这里按 id 序列做签名比对，仅在**真的变了**时重建（⛔ 不影响轮播切换的既有行为）。 */
var heroBuiltKey = null;
function heroEnsureBuilt() {
  var list = Array.isArray(heroList) ? heroList : [];
  var key = list.map(function (w) { return w ? w.id + ':' + JSON.stringify(w.artwork || {}) : '_'; }).join('|');
  /* ★★ **DOM 自检**（第 29 轮第二轮验收发现）：只比签名**不够** —— 真机实测出现
     「签名已是 `lumora:default-hero`、但 `#heroFar`/`#heroNear` 实际为 **0 层**」的终态
     （怀疑是二次初始化/重入导致图层被清空，⛔ **根因未完全定位**，不得宣称已定位）。
     ⇒ 改为**签名 ＋ 实际图层数双条件**；不符即无条件重建 ⇒ **自愈**，
     ⛔ 不假设「只有一处写入点」。代价 = 每次 `showHero()` 两次 `querySelectorAll`（可忽略）。 */
  var have = Math.min($$('#heroFar > div').length, $$('#heroNear > div').length);
  if (key === heroBuiltKey && have === list.length && list.length > 0) return false;
  heroBuiltKey = key;
  buildHero();
  return true;
}

/** Hero 数据源：`custom`（用户选定的真实作品）＞ **内置默认影视预设（多个）**。
 * ★★ 第 30 轮更正：⛔ 不再返回"单张静态默认大图"——
 *     HY4 要求「空库首启也应有**多个**默认影视 Hero 可供展示，并恢复原型原有的切换和指示器行为」。
 *     ⇒ 除用户**显式**选定自定义作品外，一律返回**多个内置预设**（与原版 `MOCK.heroWorks()` 一致）。
 * ★ 三类区分（裁定 §一.2）：
 *     ① 内置预设 ⇒ 标注「内置展示预设」，⛔ 无播放 / 详情 / 收藏（虚构数据）
 *     ② 真实作品（`custom`）⇒ 原版 Hero 全套动作保留
 *     ③ 用户显式的"恢复默认" ⇒ 回到 ①（多影视轮播，⛔ 不是单张静态）
 * ⛔ 取不到 ⇒ 返回空数组，由调用方用 `LUMORA_DEFAULT_HERO` 兜底（⛔ 不中断 `init()`）。 */
function heroRenderList() {
  if (heroPreviewWorkId) {
    var preview = heroPresetWorks().find(function (w) { return w.id === heroPreviewWorkId; });
    if (preview) return [preview];
    heroPreviewWorkId = null;
  }
  /* 用户显式选定了**真实作品** ⇒ 用它；还没取到 ⇒ 先用预设顶上（取到后 `heroApplyCustom()` 会重渲染）。 */
  if (heroMode() === 'custom') {
    if (heroCustomWorks.length || (heroCustomWork && heroCustomWork.id)) {
      heroPresetIds = {};   /* ★ 防御：真实作品期间清空预设 id 集合，⛔ 防误判 */
      return heroCustomWorks.length ? heroCustomWorks : [heroCustomWork];
    }
    return heroPresetWorks();
  }
  /* `auto` / `default` ⇒ **多个内置默认影视 Hero**（⛔ 与原版一致：轮播 + 多指示点）
     ⛔ 不受 `heroState` 影响 —— 真实内容的载 / 空 / 错由 **rail** 负责真实反馈，
        Hero 恒定展示**应用自带的首页展示预设**（裁定 §三：⛔ 移除占位页，⛔ 不撤健壮性）。 */
  return heroPresetWorks();
}

function buildHero() {
  const far = $('#heroFar');
  const near = $('#heroNear');
  far.innerHTML = '';
  near.innerHTML = '';

  /* 先建层、不写图：背景由 showHero / heroWarmRest 按需赋值 */
  heroList.forEach((w, i) => {
    const f = document.createElement('div');
    f.className = 'is-empty';   /* 还没有背景的层不参与合成，写入时移除 */
    far.appendChild(f);

    const n = document.createElement('div');
    n.className = (i % 2 ? 'kb-b' : 'kb-a') + ' is-empty';
    near.appendChild(n);
  });

  const dots = $('#heroDots');
  dots.innerHTML = '';
  heroList.forEach((w, i) => {
    const b = document.createElement('button');
    b.className = 'hero-dot';
    b.title = w.title;
    b.addEventListener('click', () => { heroPreviewWorkId = null; showHero(i); restartRotate(); });
    dots.appendChild(b);
  });
}

function showHero(i) {
  /* ★★ 第 29 轮（HY4 §A1/§A2/§A4）：**恢复原版 Hero 渲染路径** ——
     ⛔ 不再早返回到"纯文字态"：图层 / Ken Burns / 环境灯 / 轮播点 / 入场动画**全部照常执行**。
     ★ `heroRenderList()` 保证"真实作品优先"，取不到则由**内置默认大图**兜底
       ⇒ 空库首启、加载中、读取失败、无精选作品时，看到的都是**原版 Hero + 默认海报**。
     ⛔ MOCK 的 11 部假影片**永远不会**再进入 Hero（`G-1`）。
     ⛔ 空数组 / 非法索引 / 缺失作品**都不许抛异常**（`init()` 会先调它）。 */
  heroList = heroRenderList();
  if (!Array.isArray(heroList) || !heroList.length) heroList = [LUMORA_DEFAULT_HERO];
  heroEnsureBuilt();                            /* ★ 列表变了 ⇒ 重建图层/轮播点（⛔ 不再错位） */
  const n = heroList.length;
  const idx = Number.isFinite(i) ? i : 0;
  state.heroIdx = ((idx % n) + n) % n;
  let w = heroList[state.heroIdx];
  if (!w || !w.id) w = LUMORA_DEFAULT_HERO;   /* ★ 缺失对象 / 无 id ⇒ 默认大图（⛔ 不读 undefined 字段、⛔ 不渲染 undefined 文案、⛔ 不抛） */
  if (w !== LUMORA_DEFAULT_HERO) {
    /* ★ 真实作品必须**归一化**后才有 `palette` 数组（`MOCK.paletteFor()` 读 `w.palette[0]`）
       ⇒ 取不到 ⇒ 回退内置默认大图（⛔ 不抛、⛔ 不渲染半个 Hero、⛔ 不中断 init） */
    w = heroNormalize(w) || LUMORA_DEFAULT_HERO;
  }
  const knownLogo=heroPresentationLogos.get(w.id);
  if(knownLogo) w={...w,artwork:{...w.artwork,logo:knownLogo}};
  if(w.tmdbId && heroIdentity(w)===HERO_ID_REAL && !w.artwork?.logo && !heroPresentationAttempted.has(w.id)) {
    heroPresentationAttempted.add(w.id);
    const identity=w.id;
    fetchPresentation(identity,true).then(res=>{
      const logo=presentationUrl(res?.data?.work?.artwork?.logo);
      if(!logo) return;
      heroPresentationLogos.set(identity,logo);
      if(heroList[state.heroIdx]?.id===identity) {
        const title=$('#heroContent .hero-title');
        if(title) title.outerHTML=workTitle(res.data.work,'hero-title');
      }
    });
  }
  heroPreloadSet(state.heroIdx);
  heroEnsureAround(state.heroIdx);

  const far = $$('#heroFar > div');
  const near = $$('#heroNear > div');

  far.forEach((el, idx) => {
    el.classList.remove('is-active');
    if (idx === state.heroIdx) { void el.offsetWidth; el.classList.add('is-active'); }
  });

  near.forEach((el, idx) => {
    const on = idx === state.heroIdx;
    el.classList.remove('is-active');
    el.style.animation = state.kenBurns ? '' : 'none';
    if (on) { void el.offsetWidth; el.classList.add('is-active'); }
  });

  $$('#heroDots .hero-dot').forEach((d, idx) => d.classList.toggle('is-active', idx === state.heroIdx));

  /* 环境灯取色：优先用从背景像素采样出来的，拿不到像素时回退到作品声明的调色板 */
  const pal = MOCK.paletteFor(w);
  const root = document.documentElement.style;
  root.setProperty('--amb-base', pal.base);
  root.setProperty('--amb-mid', pal.mid);
  root.setProperty('--amb-accent', pal.accent);
  root.setProperty('--amb-alt', pal.alt);
  root.setProperty('--glow', pal.accent);
  root.setProperty('--bk1', pal.accent);
  root.setProperty('--bk2', pal.mid);
  root.setProperty('--bk3', pal.alt);

  /* 亮底自动降级：画面本身很亮时，环境灯压到静态低强度，避免糊文字、抢画面 */
  document.body.classList.toggle('on-bright', (pal.lum || 0) > 0.5);

  const meta = [];
  if (w.year) meta.push(String(w.year));
  meta.push(fmtDuration(w.runtime));
  if (w.rating) meta.push(`<span class="score">${w.rating.toFixed(1)}</span>`);
  if (w.quality) meta.push(w.quality);
  meta.push(MOCK.KIND_LABEL[w.kind]);

  if (isHeroPreset(w)) {
    /* ★ **内置预设影视 Hero**（第 30 轮 · HY4 产品方向更正）：
       恢复**原版多个默认影视 Hero 的同一套节点结构与顺序**
       （`hero-tagline` → `hero-title` → `hero-original` → `hero-meta` → `hero-overview` → `hero-actions`），
       差别只有两处，**都为满足裁定 §一.2「内置预设⛔不得伪装成已入库作品」**：
         ① meta 行末尾追加「内置展示预设」标记 —— 明示它是**应用自带的首页展示预设**；
         ② `hero-actions` ⛔ 不放 `data-play` / `data-detail` / `data-fav`
            （＝虚构播放地址 / 虚构真实媒体信息 / 虚构数据库收藏记录）
            ⇒ **只有三按钮**，⛔ 不放任何引导/跳转按钮（第 32 轮）。
       ⛔ 除此之外严格照抄原版模板，⛔ 不换设计语言、⛔ 不加新 CSS 类。 */
    var pmeta = meta.concat(['内置展示预设']);
    /* ★★ **三按钮恒在**（第 31 轮 · HY4 §B.4 / `DP-4`-A）：
       位置 / 顺序 / 视觉重量与原版**完全一致**（`btn btn-primary` → `btn btn-ghost` → `btn-icon`），
       但全部使用**原生 `disabled`** ＋ `title` 说明原因；⛔ **零 CSS 新增**、⛔ 不动冻结的 `styles.css`。
       ★ **Ⓐ 无 id 动作令牌**（`R-1` 第一道防线）：⛔ **不输出** `data-play` / `data-detail` / `data-fav`
         ⇒ 即使事件层被绕过，也拿不到任何可被 `parseWorkId()` 解析的 `workId`
         ⇒ `playWork()` / `openDetail()` 在 `!workId` 处直接 return，**结构上不可能**触达真实作品。 */
    var pcta = '<button class="btn btn-primary" disabled title="内置展示预设 · 尚未关联本地资源">▶ 开始观看</button>'
      + '<button class="btn btn-ghost" disabled title="内置展示预设 · 暂无真实详情">ⓘ 详情</button>'
      + '<button class="btn-icon" disabled title="内置展示预设 · 不可加入专辑" aria-label="加入专辑">＋</button>';
    /* ★ 第 32 轮（HY4 微调授权）：**移除「去「媒体」挑一部」引导按钮**。
       理由：Lumora 首页是**个人影院入口**，⛔ 不是空状态导航页 ——
       「去找内容 / 提示离开首页」与 Apple TV / Netflix 式影院氛围冲突。
       ⇒ 预设分支 `hero-actions` **只有三按钮**，⛔ 不新增替代按钮、⛔ 不新增替代文案。
       ★ 例外（⛔ 不属于「挑一部」）：`error` 态仍保留**真实**的重试入口（第 29 轮成果，
         ⛔ 不伪装成空库）；`empty` 态的「添加媒体库」入口见 `heroRenderDefaultContent()`
         （`N-4` 空态⛔不得无引导）⇒ ⛔ 未动。 */
    var pguide = '';
    if (heroState === 'error') {
      /* 真实查询失败 ⇒ Hero 仍是完整原版视觉，但给一个**真实**的重试入口（⛔ 不伪装成空库） */
      pguide = '<button class="btn btn-primary" data-hero-retry="1">重试</button>';
    }
    pcta = pcta + pguide;
    $('#heroContent').innerHTML = `
    <div class="hero-tagline">${detailSafeText(w.tagline)}</div>
    ${workTitle(w,'hero-title')}
    <div class="hero-original">${detailSafeText(w.original)}</div>
    <div class="hero-meta">${pmeta.join('<span class="dot">·</span>')}</div>
    <p class="hero-overview">${detailSafeText(w.overview)}</p>
    <div class="hero-actions">${pcta}</div>
  `;
  } else if (w.id === LUMORA_DEFAULT_HERO.id) {
    /* ★ 兜底：内置预设也取不到时的**应用自有默认视觉**（⛔ 仅在极端情况出现）。
       ⛔ 不捏造影片元数据，⛔ 不渲染指向虚构作品的播放 / 详情 / 收藏按钮。 */
    heroRenderDefaultContent();
  } else {
  /* ★ **真实作品**（用户自定义 / 真实入库）⇒ **原版模板逐字保留**（第 29 轮取证：
     模板指纹 `3b208ef96f97` 跨多份快照一致 ⇒ 原版 Hero 一直在，⛔ 未重写）。 */
  $('#heroContent').innerHTML = `
    <div class="hero-tagline">${detailSafeText(w.tagline)}</div>
    ${workTitle(w,'hero-title')}
    <div class="hero-original">${detailSafeText(w.original)}</div>
    <div class="hero-meta">${meta.join('<span class="dot">·</span>')}</div>
    <p class="hero-overview">${detailSafeText(w.overview)}</p>
    <div class="hero-actions">
      <button class="btn btn-primary" data-play="${w.id}">▶ 开始观看</button>
      <button class="btn btn-ghost" data-detail="${w.id}">ⓘ 详情</button>
      <button class="btn-icon" data-add-album="${w.id}" title="加入专辑" aria-label="加入专辑">＋</button>
    </div>
  `;
  }

  $('#ambient').style.backgroundImage = `url("${Artwork.url(w, 'backdrop', 'heroFar')}")`;
  applyAmbient();
  applyHeroLayout(w);
  updateLayoutNote(w);
}

/* ★ 默认大图的文案（第 29 轮 · HY4 §A4 状态表）—— **状态化，但不变成"文字页"**：
   走的仍是原版 Hero 的 `#heroContent` 与全部图层，只是把文案换成"应用自身状态 + 引导"。
   ⛔ 只陈述应用自身状态；⛔ **不捏造**任何影片元数据（年份 / 评分 / 画质 / 时长 / 简介 / 播放目标）。 */
function heroRenderDefaultContent() {
  var tag, over, cta;
  if (heroState === 'ok') {
    /* ★ 第 30 轮更正：`default` / `auto` 模式现在走**多个内置预设影视 Hero**，
       只有预设**也没取到**（如 `UI_DATA` 未载入）才会落到这里 ⇒ 如实说明，
       ⛔ 不复述已失效的"你选择了内置默认大图"口径。 */
    tag = '内置展示预设暂不可用';
    over = '首页展示预设这次没有载入 —— 打开任意作品的详情，就能把它设为首页大图。';
    /* ★ 第 32 轮：同预设分支 —— ⛔ 移除「去「媒体」挑一部」引导按钮，⛔ 不新增替代按钮/文案。
       （说明性指引由上方 `over` 文案承担；⛔ 不提示用户离开首页。） */
    cta = '';
  } else {
    var kind = HOME_STATE_TEXT[heroState] ? heroState : 'loading';
    var t = HOME_STATE_TEXT[kind];
    tag = t.heroTitle;                    /* loading 「正在打开你的片库…」／empty 「首页大图还空着」／error 「暂时打不开片库」 */
    over = t.heroOver;
    cta = kind === 'loading' ? ''         /* 加载中不打扰（⛔ 不误报成空库） */
      : (kind === 'error'
        ? '<button class="btn btn-primary" data-hero-retry="1">重试</button>'
        : '<button class="btn btn-primary" data-hero-library="1">到设置添加媒体库</button>');
  }
  $('#heroContent').innerHTML = `
    <div class="hero-tagline">${tag}</div>
    <h1 class="hero-title">${LUMORA_DEFAULT_HERO.title}</h1>
    <div class="hero-original">${LUMORA_DEFAULT_HERO.original}</div>
    <p class="hero-overview">${over}</p>
    <div class="hero-actions">${cta}</div>
  `;
}

/* ★ 自定义大图取数（第 29 轮 · HY4 §A3）：复用**既有**读命令 `work_get`（契约 §4.1，已接线）。
   ⛔ 零新增命令 / 零契约改动 / 零 DB 字段。
   ⛔ 取不到 ⇒ 静默回退默认大图（⛔ 不编造、⛔ 不报错、⛔ 不中断首页初始化）。 */
/** 取一次自定义作品（真实 `work_get` → 归一化）。取不到返回 `null`。 */
async function heroFetchCustom(id) {
  var res = null;
  try { res = await mediaInvoke('work_get', { id }); } catch (e) { res = null; }
  var w = (res && res.ok && res.data && res.data.work) ? res.data.work : null;
  /* ★ 必须归一化（`UiWork.palette` 直出为 `null`，`MOCK.paletteFor()` 会抛）⇒ 见 `heroNormalize()` */
  return heroNormalize(w);
}
async function heroApplyCustom() {
  if (heroMode() !== 'custom') return;
  var ids = heroCustomIds();
  if (!ids.length) return;
  var seq = ++heroCustomSeq, loaded = new Map();
  for (var attempt = 0; attempt <= HERO_CUSTOM_RETRY_MS.length; attempt++) {
    if (attempt) await new Promise(function (r) { setTimeout(r, HERO_CUSTOM_RETRY_MS[attempt - 1]); });
    for (var id of ids) {
      if (seq !== heroCustomSeq || heroMode() !== 'custom' || ids.join('|') !== heroCustomIds().join('|')) return;
      if (!loaded.has(id)) {
        var w = await heroFetchCustom(id);
        if (w) loaded.set(id, w);
      }
    }
    if (seq !== heroCustomSeq || heroMode() !== 'custom' || ids.join('|') !== heroCustomIds().join('|')) return;
    heroCustomWorks = ids.map(function (id) { return loaded.get(id); }).filter(Boolean);
    heroCustomWork = heroCustomWorks[0] || null;
    try { showHero(0); } catch (e) { /* keep the existing fallback */ }
    if (loaded.size === ids.length) return;
  }
}

function startRotate() {
  stopRotate();
  if (!state.autoRotate || state.mode !== 'home' || document.hidden) return;
  rotateTimer = setInterval(() => showHero(state.heroIdx + 1), 10000);
}
function stopRotate() { clearInterval(rotateTimer); rotateTimer = null; }
function restartRotate() { startRotate(); }

function applyAmbient() {
  /* 用 class 而不是 inline：环境灯的透明度交给 CSS 呼吸动画，inline 会盖掉动画 */
  for (let i = 0; i <= 3; i++) document.body.classList.toggle('amb-' + i, state.ambLevel === i);
}
function applyDepth() {
  document.body.classList.toggle('no-depth', !state.depth);
}

/* ---------------- 卡片 ---------------- */

/* ---------------- 卡片图片：真实 <img>，不是 CSS 背景图 ----------------
   CSS 背景图拿不到 loading="lazy" / decoding="async" / fetchpriority，
   浏览器也没法按视口调度解码 —— 结果是首页一上来就把所有 Rail 的海报全部并发请求
   （实测 32 个请求同时发出、每个 3.3–4.1s），还和首屏 Hero 大图抢连接数，
   抢输的那些就"很慢甚至永远不显示"（背景图失败不会重试，也不显示占位）。
   改成 <img> 后这些能力全部可用。
   视觉等价：object-fit: cover + object-position: center == background-size: cover。 */
/* 入参是 ArtworkService 给的 Artwork 描述符（见 artwork.js）。
   优先级由档位决定：rail/still=auto（视口内即来）/ thumb=low（不抢连接）。
   width/height 用"声明尺寸"（只作宽高比提示），src 用"实际像素" —— 两者比例相同。 */
function cardImg(art, tier) {
  /* ★ `DP-15`（2026-10-12 第 39 轮）：出图描述符为空 ⇒ 返回空串 ⇒ **该图层整体缺席**
     （⛔ 不留破图 · ⛔ 不抛）。与详情页 `detailImg` 同构 —— 卡片侧此前**没有**这道守卫，
     一旦 `Artwork.forSlot` 抛错或返回空，模板串里读 `art.url` 会连带整条 rail 崩掉。 */
  if (!art || !art.url) return '';
  return `<img class="card-img" src="${art.url}"`
    + (art.fallback ? ` data-fallback="${art.fallback}"` : '')
    + ` width="${art.width}" height="${art.height}" alt="" ${MOCK.imgAttrs(tier || art.tier)}>`;
}

/* 加载失败兜底：换回离线程序化底图，避免"永久空白" */
function bindImgFallback() {
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!img || img.tagName !== 'IMG' || img.dataset.fbDone) return;
    const fb = img.dataset.fallback;
    if (!fb) return;
    img.dataset.fbDone = '1';
    img.src = fb;
  }, true);
}

/* 档案室的 hover 技术信息：默认只给海报 + 片名，信息按需出现（电影 > 海报 > 信息）。
   数据来自 mediaInfoOf —— 真实架构里这些属于「媒体文件」实体，不是 work 的属性。 */
function mediaInfoHtml(w) {
  const mi = MOCK.mediaInfoOf(w);
  const badges = [mi.resolution, mi.hdr].filter(Boolean);
  const lines = [];
  if (mi.audio) lines.push(`<div class="ti-line">${mi.audio}</div>`);
  const tail = [mi.size, mi.file].filter(Boolean).join(' · ');
  if (tail) lines.push(`<div class="ti-line is-dim">${tail}</div>`);
  if (!badges.length && !lines.length) return '';
  return `
    <div class="thumb-info">
      ${badges.length ? `<div class="ti-badges">${badges.map((b) => `<span>${b}</span>`).join('')}</div>` : ''}
      ${lines.join('')}
    </div>`;
}

function workCard(w, cap, withInfo) {
  const el = document.createElement('article');
  el.className = 'card';
  el.dataset.kind = 'work';
  el.dataset.id = w.id;
  if (w.external) el.dataset.external = 'true';

  const pct = w.progress ? Math.min(100, (w.progress.pos / w.progress.dur) * 100) : 0;
  const sub = cap
    ? cap
    : (withInfo
        ? `${w.year} · ${MOCK.KIND_LABEL[w.kind]}${w.rating ? ' · ' + w.rating.toFixed(1) : ''}`
        : (w.progress
            ? `${w.progress.episode ? w.progress.episode + ' · ' : ''}${fmtRemain(w.progress)}`
            : `${w.year} · ${MOCK.KIND_LABEL[w.kind]}`));

  const badge = !withInfo && (w.quality === '4K HDR' || w.quality === '4K')
    ? `<span class="thumb-badge">${w.quality}</span>` : '';

  el.innerHTML = `
    <div class="thumb">
      ${cardImg(cardArtForSlot(w, 'rail'), 'poster')}
      ${withInfo ? mediaInfoHtml(w) : badge}
      ${w.progress ? `<div class="thumb-bar"><i style="width:${pct}%"></i></div>` : ''}
      ${w.external ? '<span class="catalog-badge">片库外</span>' : '<div class="thumb-play"><span>▶</span></div>'}
      <i class="pick-box">✓</i>
    </div>
    <div class="cap">
      <h4>${detailSafeText(w.title)}</h4>
      <p${cap ? ' class="reason"' : ''}>${sub}</p>
    </div>
  `;
  return el;
}

/* ---------------- 继续观看：它本质是播放入口，不是一条片单 ----------------
   所以用 16:9 剧照而不是竖版海报，进度直接写在脸上（百分比 + 集数 + 剩余时间）。 */
function continueCard(w) {
  const el = document.createElement('article');
  el.className = 'card card-continue';
  el.dataset.kind = 'work';
  el.dataset.id = w.id;

  const p = w.progress;
  const pct = Math.min(100, Math.round((p.pos / p.dur) * 100));
  const ep = p.episode ? `<span class="cont-ep">${p.episode}</span><span class="dot">·</span>` : '';

  el.innerHTML = `
    <div class="cont-shot">
      ${cardImg(cardArtForSlot(w, 'still'), 'still')}
      <div class="cont-play"><span>▶</span></div>
      <div class="cont-track"><i style="width:${pct}%"></i></div>
      <div class="cont-pct">${pct}%</div>
    </div>
    <div class="cap">
      <h4>${detailSafeText(w.title)}</h4>
      <p class="cont-meta">${ep}${fmtRemain(p)}</p>
    </div>
  `;
  return el;
}

function continueRail(c, cd) {
  return rail({
    title: c.name,
    sub: c.subtitle || '',
    items: c.items.map(continueCard),
    className: 'rail--continue',
    foot: true,
    moreLabel: '查看全部',
    onMore: () => openLibrary(cd.id, c.id),
  });
}

/* ---------------- 专题展览（shelf） ----------------
   比 featured 更像"展览空间"：一张大海报 + 几张关联作品 + 一句说明，
   整块在空间里展开，而不是一排等价的卡片。 */
function shelfBlock(c, cd) {
  const sec = document.createElement('section');
  sec.className = 'shelf';

  const items = c.items;
  const main = items[0];
  const rest = items.slice(1, 6);

  /* 标题只留专题名：简介放在海报下面（标题 → 海报 → 简介），不重复两遍 */
  const head = document.createElement('div');
  head.className = 'rail-head';
  head.innerHTML = `<h3 class="rail-title">${c.name}</h3>`;
  const more = document.createElement('button');
  more.className = 'shelf-more';
  more.textContent = '查看全部 ›';
  more.addEventListener('click', () => openLibrary(cd.id, c.id));
  head.appendChild(more);
  sec.appendChild(head);

  const body = document.createElement('div');
  body.className = 'shelf-body';
  body.innerHTML = `
    <article class="card shelf-main" data-kind="work" data-id="${main.id}">
      <div class="shelf-poster">${cardImg(cardArtForSlot(main, 'rail'), 'poster')}</div>
      <div class="cap"><h4>${detailSafeText(main.title)}</h4><p>${main.year} · ${MOCK.KIND_LABEL[main.kind]}</p></div>
    </article>
    <div class="shelf-side">
      <div class="shelf-strip">
        ${rest.map((w) => `<article class="card shelf-thumb" data-kind="work" data-id="${w.id}" title="${detailSafeText(w.title)}">${cardImg(cardArtForSlot(w, 'thumb'), 'thumb')}</article>`).join('')}
      </div>
      <p class="shelf-note">${c.subtitle || ''}　·　共 ${items.length} 部</p>
    </div>
  `;
  sec.appendChild(body);
  return sec;
}

function albumCard(a) {
  const el = document.createElement('article');
  el.className = 'card card-album';
  el.dataset.kind = 'album';
  el.dataset.id = a.id;

  const covers = a.works.slice(0, 4).map((id) => MOCK.getWork(id)).filter(Boolean);
  while (covers.length < 4) covers.push(covers[0] || MOCK.WORKS[0]);

  el.innerHTML = `
    <div class="collage">
      ${covers.map((w) => `<div class="collage-cell">${cardImg(cardArtForSlot(w, 'thumb'), 'thumb')}</div>`).join('')}
    </div>
    <div class="cap">
      <h4>${a.title}</h4>
      <p>${a.works.length} 部作品${a.pinned ? ' · 已置顶' : ''}</p>
    </div>
  `;
  return el;
}

/* ---------------- Rail ---------------- */

function rail(opts) {
  const sec = document.createElement('section');
  sec.className = 'rail'
    + (opts.foot ? ' rail--foot' : '')
    + (opts.className ? ' ' + opts.className : '');
  /* ★ Lumora 1.0 · `GAP-2`（P2）：给首页 rail 一个**稳定的定位标记**，
     供 `homeRealRails()` 在真实数据到达后**就地替换**条目（⛔ 不改 DOM 结构）。 */
  if (opts.homeRail) sec.dataset.homeRail = opts.homeRail;

  const head = document.createElement('div');
  head.className = 'rail-head';
  head.innerHTML = `
    <h3 class="rail-title">${opts.title}</h3>
    ${opts.sub ? `<span class="rail-sub">${opts.sub}</span>` : ''}
    ${(opts.foot || opts.noMore) ? '' : '<button class="rail-more">查看全部 ›</button>'}
  `;
  if (!opts.foot && !opts.noMore) {
    /* 首页 Rail（冻结）：保持"hover 才出现"的右上角入口 */
    head.querySelector('.rail-more').addEventListener('click', () => {
      if (opts.onMore) opts.onMore();
      else toast(`「${opts.title}」完整列表 · 原型未实现`);
    });
  }

  const viewport = document.createElement('div');
  viewport.className = 'rail-viewport';
  opts.items.forEach((n) => viewport.appendChild(n));

  const prev = document.createElement('button');
  prev.className = 'rail-arrow prev';
  prev.innerHTML = '‹';
  const next = document.createElement('button');
  next.className = 'rail-arrow next';
  next.innerHTML = '›';

  const step = () => Math.max(260, viewport.clientWidth * 0.78);
  prev.addEventListener('click', () => viewport.scrollBy({ left: -step(), behavior: 'smooth' }));
  next.addEventListener('click', () => viewport.scrollBy({ left: step(), behavior: 'smooth' }));

  function syncArrows() {
    prev.disabled = viewport.scrollLeft < 8;
    next.disabled = viewport.scrollLeft + viewport.clientWidth >= viewport.scrollWidth - 8;
  }
  viewport.addEventListener('scroll', syncArrows);
  window.addEventListener('resize', syncArrows);
  requestAnimationFrame(syncArrows);

  enableDragScroll(viewport);
  sec.append(head, viewport, prev, next);

  /* 频道大厅的 Rail：底部常显一个「查看全部」，指向完整库 */
  if (opts.foot) {
    const foot = document.createElement('div');
    foot.className = 'rail-foot';
    const btn = document.createElement('button');
    btn.className = 'rail-foot-more';
    btn.textContent = (opts.moreLabel || '查看全部') + ' ›';
    btn.addEventListener('click', () => { if (opts.onMore) opts.onMore(); });
    foot.appendChild(btn);
    sec.appendChild(foot);
  }

  return sec;
}

function enableDragScroll(viewport) {
  if (!viewport || viewport.dataset.dragScrollBound === '1') return;
  viewport.dataset.dragScrollBound = '1';
  if (!viewport.hasAttribute('tabindex')) viewport.tabIndex = 0;

  const drag = { pointerId: null, startX: 0, startLeft: 0, moved: false, suppressClickUntil: 0, endEvents: null };
  const threshold = 7;
  const canScroll = () => viewport.scrollWidth > viewport.clientWidth + 1;
  const finish = () => {
    if (drag.pointerId === null) return;
    /* Clear the active pointer before releasing capture. Chromium can dispatch
       `lostpointercapture` synchronously from `releasePointerCapture`; doing
       this in the opposite order re-enters finish() and can wedge mouse input. */
    const pointerId = drag.pointerId;
    const moved = drag.moved;
    drag.pointerId = null;
    drag.moved = false;
    drag.endEvents?.abort();
    drag.endEvents = null;
    if (moved) drag.suppressClickUntil = performance.now() + 250;
    try {
      if (viewport.hasPointerCapture(pointerId)) viewport.releasePointerCapture(pointerId);
    } catch (_) { /* capture may already be released */ }
    viewport.classList.remove('is-dragging');
    viewport.style.scrollBehavior = '';
  };

  viewport.addEventListener('pointerdown', (e) => {
    // Mouse dragging complements native touch/pen panning; it does not replace it.
    if (e.pointerType !== 'mouse' || e.button !== 0 || !canScroll()) return;
    finish();
    drag.suppressClickUntil = 0;
    drag.pointerId = e.pointerId;
    drag.startX = e.clientX;
    drag.startLeft = viewport.scrollLeft;
    drag.moved = false;
    viewport.style.scrollBehavior = 'auto';
    drag.endEvents = new AbortController();
    for (const event of ['pointerup', 'pointercancel', 'blur']) {
      window.addEventListener(event, finish, { signal: drag.endEvents.signal });
    }
  });
  viewport.addEventListener('pointermove', (e) => {
    if (drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) < threshold) return;
    if (!drag.moved) {
      drag.moved = true;
      viewport.classList.add('is-dragging');
      try { viewport.setPointerCapture(e.pointerId); } catch (_) { /* window-level release remains as fallback */ }
      window.getSelection?.()?.removeAllRanges();
    }
    e.preventDefault();
    viewport.scrollLeft = drag.startLeft - dx;
  });
  // Window listeners also end a press released outside the rail before capture begins.
  viewport.addEventListener('lostpointercapture', finish);
  viewport.addEventListener('dragstart', (e) => e.preventDefault());
  viewport.addEventListener('click', (e) => {
    if (e.detail !== 0 && performance.now() < drag.suppressClickUntil) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);

  // Vertical wheel input is useful on a horizontal rail, but only consume it
  // while the rail can actually move. At either edge the page keeps scrolling.
  viewport.addEventListener('wheel', (e) => {
    if (!canScroll() || e.ctrlKey || e.deltaX !== 0 || e.deltaY === 0) return;
    const multiplier = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 :
      e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? viewport.clientWidth : 1;
    const delta = e.deltaY * multiplier;
    const next = viewport.scrollLeft + delta;
    const max = viewport.scrollWidth - viewport.clientWidth;
    if ((delta < 0 && viewport.scrollLeft <= 1) || (delta > 0 && viewport.scrollLeft >= max - 1)) {
      // Chromium can latch a wheel gesture to the horizontal scroller even at
      // its edge. Hand vertical input to the nearest scrollable page explicitly.
      for (let parent = viewport.parentElement; parent; parent = parent.parentElement) {
        const overflow = getComputedStyle(parent).overflowY;
        const page = parent === document.scrollingElement;
        if (!page && overflow !== 'auto' && overflow !== 'scroll') continue;
        if (parent.scrollHeight <= parent.clientHeight + 1) continue;
        const before = parent.scrollTop;
        parent.scrollTop += delta;
        if (parent.scrollTop !== before) { e.preventDefault(); return; }
      }
      return;
    }
    e.preventDefault();
    viewport.scrollLeft = Math.max(0, Math.min(max, next));
  }, { passive: false });

  viewport.addEventListener('keydown', (e) => {
    if (e.target !== viewport || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey ||
      (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    if (!canScroll()) return;
    const amount = Math.max(180, viewport.clientWidth * 0.35);
    viewport.scrollBy({ left: e.key === 'ArrowLeft' ? -amount : amount, behavior: 'smooth' });
    e.preventDefault();
    e.stopPropagation();
  });
}

function bindDetailRails(root) {
  if (!root) return;
  root.querySelectorAll('.detail-cast, .detail-stills, .detail-related-row, .detail-episodes, .lib-batch')
    .forEach(enableDragScroll);
}

/* ---------------- Rail 入场：从空间里浮出来，只播一次 ---------------- */

let railObserver = null;
let railPending = 0;   // 还有多少块没进场；为 0 时滚动不再做任何测量

/* 触发线：与观察器的 `rootMargin: 0 0 -10% 0` + `threshold: .05` 等价 ——
   视口底部上收 10%，且目标至少有 5% 落在里面。 */
const RAIL_ROOT_INSET = 0.10;
const RAIL_THRESHOLD = 0.05;

/* Rail 入场的兜底（bug 修复，不改变入场设计）：
   IntersectionObserver 的通知是"一锤子买卖"——只要一条 rail 在两次采样之间被**越过**
   （End 键 / 拖滚动条瞬移 / 载入时浏览器恢复了滚动位置 / 切视图后重新渲染），
   它就永远收不到 isIntersecting=true，于是永久停在 opacity:0：
   **整条 rail 连标题一起看不见，但 DOM 与 .rail-head 的 opacity 都正常**（所以看着像"标题丢了"）。
   这里用与观察器**完全相同的判定线**做一次同步补显，只补 is-in 类：
   初态、动画时长、触发时机都不变。 */
function revealRailsNow() {
  if (railPending <= 0) return;          // 全部已进场 → 零成本
  const content = $('#content');
  if (!content) { railPending = 0; return; }
  const line = (window.innerHeight || 1) * (1 - RAIL_ROOT_INSET);
  let left = 0;
  $$('.rail, .grid-block, .shelf', content).forEach((r) => {
    if (r.classList.contains('is-in')) return;
    const b = r.getBoundingClientRect();
    if (b.top + b.height * RAIL_THRESHOLD < line) r.classList.add('is-in');
    else left++;
  });
  railPending = left;
}

function observeRails() {
  const rails = $$('.rail, .grid-block, .shelf', $('#content'));
  if (!('IntersectionObserver' in window)) {
    rails.forEach((r) => r.classList.add('is-in'));
    railPending = 0;
    return;
  }
  if (!railObserver) {
    railObserver = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        en.target.classList.add('is-in');
        railObserver.unobserve(en.target);
      });
    }, { rootMargin: '0px 0px -10% 0px', threshold: RAIL_THRESHOLD });
  }
  railPending = rails.length;
  rails.forEach((r) => { if (!r.classList.contains('is-in')) railObserver.observe(r); });
  /* 渲染完成时先同步补一次：此时已经进入（或已被滚过）的 rail 不该等滚动才出现 */
  revealRailsNow();
}

/* ---------------- 频道大厅：缩小版 Hero + 多个 Collection Rail ---------------- */

/* 小 Hero 的主体构图检测：与首页**同一套**判定（MOCK.subjectOf）。
   小 Hero 是两栏（银幕 + 文案），"文字落在主体对侧"在这里 =
   把银幕挪到主体那一侧：主体贴外侧、文案占干净的一侧——绝不压住电影主体。 */
function applyChanLayout(w) {
  const hero = $('.chan-hero');
  if (!hero) return;
  hero.classList.toggle('is-flip', MOCK.subjectOf(w) === 'right');
}

/* 银幕背景按需写入：只喂当前 ±1，轮播 8s 足够提前量 */
function chanSetBg(i) {
  if (!chanData) return;
  const w = chanData.heroItems[i];
  const el = $$('#chanMedia > div')[i];
  if (!w || !el || el.style.backgroundImage) return;
  el.style.backgroundImage = `url("${Artwork.url(w, 'backdrop', 'chan')}")`;
  el.classList.remove('is-empty');
  /* 当前这张 = P0，前后 = P1；离开频道时整批清理 */
  Artwork.PreloadQueue.enqueue(Artwork.url(w, 'backdrop', 'chan'), i === chanIdx ? 0 : 1, 'chan');
}

function chanEnsureAround(i) {
  const n = chanData ? chanData.heroItems.length : 0;
  if (!n) return;
  chanSetBg(i % n);
  chanSetBg((i + 1) % n);
  chanSetBg((i - 1 + n) % n);
}

function showChanHero(i) {
  if (!chanData || !chanData.heroItems.length) return;
  chanIdx = (i + chanData.heroItems.length) % chanData.heroItems.length;
  const w = chanData.heroItems[chanIdx];
  chanEnsureAround(chanIdx);

  $$('#chanMedia > div').forEach((el, idx) => {
    el.classList.remove('is-active');
    if (idx === chanIdx) { void el.offsetWidth; el.classList.add('is-active'); }
  });
  $$('#chanDots .chan-dot').forEach((d, idx) => d.classList.toggle('is-active', idx === chanIdx));

  const t = $('#chanTitle'); if (t) t.textContent = w.title;
  const meta = [];
  if (w.year) meta.push(String(w.year));
  meta.push(fmtDuration(w.runtime));
  if (w.rating) meta.push(`<span class="score">${w.rating.toFixed(1)}</span>`);
  if (w.quality) meta.push(w.quality);
  meta.push(MOCK.KIND_LABEL[w.kind]);
  const m = $('#chanMeta'); if (m) m.innerHTML = meta.join('<span class="dot">·</span>');
  const o = $('#chanOverview'); if (o) o.textContent = w.overview || '';

  /* 空间层跟着当前展映作品走 —— 频道大厅也在同一个影院里 */
  const pal = MOCK.paletteFor(w);
  const root = document.documentElement.style;
  root.setProperty('--amb-base', pal.base);
  root.setProperty('--amb-mid', pal.mid);
  root.setProperty('--amb-accent', pal.accent);
  root.setProperty('--amb-alt', pal.alt);
  root.setProperty('--glow', pal.accent);
  root.setProperty('--bk1', pal.accent);
  root.setProperty('--bk2', pal.mid);
  root.setProperty('--bk3', pal.alt);
  $('#ambient').style.backgroundImage = `url("${Artwork.url(w, 'backdrop', 'heroFar')}")`;
  document.body.classList.toggle('on-bright', (pal.lum || 0) > 0.5);
  applyChanLayout(w);
}

function startChanRotate() {
  stopChanRotate();
  if (!state.autoRotate || state.mode !== 'channel' || document.hidden || !chanData || chanData.heroItems.length < 2) return;
  chanTimer = setInterval(() => showChanHero(chanIdx + 1), 8000);
}
function stopChanRotate() { clearInterval(chanTimer); chanTimer = null; }
function restartChanRotate() { startChanRotate(); }

/* 精选合集：不是普通海报列表，而是"一组作品"的大卡片。
   卡片本身就是入口（点开进完整库并带合集作用域），所以不放底部「查看全部」。
   聚合范围 = **段内**（ADR-0005 §7.4）：Section 已经是分组单位，
   再把不同栏目里的 featured 并成一条，"段"就失去意义了。 */
function featuredRail(list, cd) {
  if (!list || !list.length) return null;
  return rail({
    title: list.length > 1 ? '精选合集' : list[0].name,
    sub: list.length > 1 ? '成组的作品，不只是片单' : (list[0].subtitle || ''),
    items: list.map((c) => collectionCard(c, cd)),
    className: 'rail--featured',
    noMore: true,
  });
}

/* Section 标题（ADR-0005 §6.2）：
   比 Collection 标题高一级，但绝不能变成网页小标题 —— 靠**疏密**分级，不靠粗细。
   15–16px / 400 / 字距 .30em / 白 .72，上方留白分段，禁止分割线。 */
function sectionHeader(sec) {
  const el = document.createElement('div');
  el.className = 'sec-head';
  el.dataset.sec = sec.id;
  el.textContent = sec.name;
  return el;
}

/* 合集卡片：封面 = 前 4 部海报拼贴；信息 = 副标题 + 语义类型 + 数量 + 创建方式。
   信息不玩 hover 隐藏——它本来就是"说明性"的卡片。 */
function collectionCard(c, cd) {
  const el = document.createElement('article');
  el.className = 'card card-collection';
  el.dataset.kind = 'collection';
  el.dataset.id = c.id;
  el.dataset.chan = cd.id;

  const covers = c.items.slice(0, 4);
  while (covers.length < 4) covers.push(covers[0] || MOCK.WORKS[0]);

  const type = COLLECTION_TYPE_LABEL[c.type] || COLLECTION_TYPE_LABEL.list;
  const src = SOURCE_LABEL[c.source] || '';

  el.innerHTML = `
    <div class="collage">
      ${covers.map((w) => `<div class="collage-cell">${cardImg(cardArtForSlot(w, 'thumb'), 'thumb')}</div>`).join('')}
      ${src ? `<span class="coll-chip">${src}</span>` : ''}
    </div>
    <div class="cap">
      <h4>${c.name}</h4>
      <p>${c.subtitle || type}</p>
      <p class="coll-meta">${type} · ${c.items.length} 部</p>
    </div>
  `;
  return el;
}

/* layout='grid' 的合集：用一张小网格摊开（不走横向轨道），适合"摊平了看"的分类 */
function gridBlock(c, cd) {
  const sec = document.createElement('section');
  sec.className = 'grid-block';

  const head = document.createElement('div');
  head.className = 'grid-block-head';
  head.innerHTML = `
    <h3 class="rail-title">${c.name}</h3>
    ${c.subtitle ? `<span class="rail-sub">${c.subtitle}</span>` : ''}
  `;
  const more = document.createElement('button');
  more.className = 'grid-block-more';
  more.textContent = '查看全部 ›';
  more.addEventListener('click', () => openLibrary(cd.id, c.id));
  head.appendChild(more);
  sec.appendChild(head);

  const g = document.createElement('div');
  g.className = 'grid mini-grid';
  c.items.slice(0, 12).forEach((w) => g.appendChild(workCard(w)));
  sec.appendChild(g);
  return sec;
}

function renderChannel(key) {
  const content = $('#content');
  content.innerHTML = '';

  /* ★ `A-13`（`P10 · T3.3-b` Phase 1 · `M1+M2`）—— 优先读 query 层缓存（门面 `peekChannel` · `ADR-0028 v1.6 · D18`）；
     ★ 入参 `key` 与 fallback 源**同一命名空间**；⛔ 零硬编码 key 前缀、⛔ 未挂 `keyOf`、⛔ `peek` 单参语义未改。
     ★★ 命中且 `ready` ⇒ 使用 **`NOC` 归一化缓存值**（`ADR-0029` · 与 `MOCK.channelData()` 出口**同构**：
        `palette` 为 `string[]`、work 元素 identity 同引用）；未命中 或 非 `ready` ⇒ **逐字保留**原同步值（`M2` fallback · `V-P1-7`）。 */
  const _q13 = (typeof window !== 'undefined' && window.LUMORA && window.LUMORA.query) ? window.LUMORA.query : null;
  const _e13 = (_q13 && typeof _q13.peekChannel === 'function') ? _q13.peekChannel(key) : undefined;
  chanData = (_e13 && _e13.status === 'ready' && _e13.data) ? _e13.data : MOCK.channelData(key);
  if (!chanData) return;
  /* 影院气氛：每个频道是自己的影厅，环境灯的冷暖不同 */
  applyChannelTheme(chanData);

  const sec = document.createElement('section');
  sec.className = 'content chan';

  /* --- 小 Hero：与首页**同一套**影院语言 ---
     同一个影院空间层、同一套环境色（--amb-*）、同一套主体构图检测、同样的自动轮播。
     区别只有一个：Hero 被压缩，让 Collection 尽快出现。 */
  const hero = document.createElement('div');
  hero.className = 'chan-hero';
  hero.innerHTML = `
    <div class="chan-hero-media" id="chanMedia"></div>
    <div class="chan-hero-copy">
      <div class="chan-eyebrow">MY CINEMA<span class="chan-weak"> · ${chanData.name}</span></div>
      <h1 class="chan-hero-title" id="chanTitle"></h1>
      <div class="chan-hero-meta" id="chanMeta"></div>
      <p class="chan-hero-overview" id="chanOverview"></p>
      <div class="chan-hero-actions">
        <button class="btn btn-primary" data-chan-play>▶ 开始观看</button>
        <button class="btn btn-ghost" data-chan-detail>ⓘ 详情</button>
      </div>
      <div class="chan-hero-dots" id="chanDots"></div>
    </div>
  `;
  sec.appendChild(hero);
  if (!chanData.heroItems.length) {
    hero.hidden = true;
    hero.style.display = 'none';
    const hasCollections=(chanData.collections||[]).some(c=>(c.items||[]).length);
    if (!hasCollections) {
      sec.innerHTML = `<div class="channel-empty"><span class="empty-orbit" aria-hidden="true">◌</span><p class="page-eyebrow">LUMORA · ${detailSafeText(chanData.name)}</p><h1>这一间影厅，静候开场</h1><p>还没有可展示的${detailSafeText(chanData.name)}。将喜欢的作品带进来，让故事从这里开始。</p><div class="empty-actions"><button class="btn btn-primary" data-empty-import>添加媒体</button><button class="btn btn-ghost" data-empty-home>返回首页</button></div></div>`;
      sec.querySelector('[data-empty-import]').onclick=()=>openSettings('library');
      sec.querySelector('[data-empty-home]').onclick=()=>setView('home');
      content.appendChild(sec); stopChanRotate(); return;
    }
  }

  const media = hero.querySelector('#chanMedia');
  /* 与首页 Hero 同一套分期策略：先只建空层，背景按需写入 ——
     否则进一次频道大厅就会同时并发 N 张全尺寸 backdrop，和下面的海报抢连接。 */
  chanData.heroItems.forEach((w, i) => {
    const d = document.createElement('div');
    d.className = 'is-empty';
    media.appendChild(d);
  });
  chanEnsureAround(0);

  const dots = hero.querySelector('#chanDots');
  chanData.heroItems.forEach((w, i) => {
    const b = document.createElement('button');
    b.className = 'chan-dot';
    b.title = w.title;
    b.addEventListener('click', () => { showChanHero(i); restartChanRotate(); });
    dots.appendChild(b);
  });

  hero.querySelector('[data-chan-play]').addEventListener('click', (ev) => {
    /* UI-1（STEP-3 接线）：Hero 播放 → 统一编排入口。
       触发元素 = 该 `<button>`（用于 L-2 视觉锁定）；`workId` 透传 `playWork`。 */
    const w = chanData.heroItems[chanIdx];
    if (!w) return;                                   // Q-S3-3 null 防护
    if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
    playWork(w.id, ev && ev.currentTarget);
  });
  hero.querySelector('[data-chan-detail]').addEventListener('click', () => {
    /* ★ `GAP-3`：频道大厅 Hero 的「ⓘ 详情」⇒ 统一走 `openDetail()`。
       ⚠ 顺带修掉既有 null 解引用：原写法直接读 `w.title`，`heroItems` 为空时会抛。 */
    const w = chanData.heroItems[chanIdx];
    if (!w) return;
    openDetail(w.id);
  });

  /* --- 内容：**先按 Section 分组，段内再按 collection.layout 分派** ---
     Section 只在外面套一层分组（ADR-0005）：下面的分派逻辑与区块本身一行不改。
     该频道没有任何可见栏目 → 退化为现状扁平平铺（§6.1），保证零配置可用。
     未归类合集**不进大厅**（D-013：只在管理面板可见）。 */
  const rails = document.createElement('div');
  rails.className = 'chan-rails';

  const groups = chanData.sections.length
    ? chanData.sections
    : [{ section: null, collections: chanData.collections }];

  groups.forEach((g) => {
    if (g.section) rails.appendChild(sectionHeader(g.section));
    let featuredDone = false;
    g.collections.forEach((c) => {
      if (c.layout === 'continue') { rails.appendChild(continueRail(c, chanData)); return; }
      if (c.layout === 'shelf') { rails.appendChild(shelfBlock(c, chanData)); return; }
      if (c.layout === 'featured') {
        /* 段内多条 featured 仍聚成一条，位置 = 第一条 featured 的位置 */
        if (featuredDone) return;
        featuredDone = true;
        const fr = featuredRail(g.collections.filter((x) => x.layout === 'featured'), chanData);
        if (fr) rails.appendChild(fr);
        return;
      }
      if (c.layout === 'grid') { rails.appendChild(gridBlock(c, chanData)); return; }
      rails.appendChild(rail({
        title: c.name,
        sub: c.subtitle || '',
        items: c.items.map((w) => workCard(w)),
        foot: true,
        moreLabel: '查看全部',
        onMore: () => openLibrary(chanData.id, c.id.startsWith('@scope:') ? null : c.id),
      }));
    });
  });
  sec.appendChild(rails);

  /* --- 底部「查看全部 <频道>」→ 完整库（不带合集作用域） --- */
  const moreWrap = document.createElement('div');
  moreWrap.className = 'chan-more';
  const mb = document.createElement('button');
  mb.className = 'chan-more-btn';
  mb.textContent = chanData.moreLabel + ' ›';
  mb.addEventListener('click', () => openLibrary(chanData.id, null));
  moreWrap.appendChild(mb);
  sec.appendChild(moreWrap);

  content.appendChild(sec);

  chanIdx = 0;
  showChanHero(0);
  startChanRotate();
  bindCards();
  observeRails();
}

/* ---------------- 首页：热门推荐 + 最近动态 ---------------- */

function renderHome() {
  const content = $('#content');
  content.replaceChildren();
  const specs = [
    {homeRail:'continue',title:'继续观看',sub:'接着上次的故事',onMore:()=>openPersonal('history')},
    {homeRail:'popular',title:'热门推荐',sub:'TMDB · 本周热门电影',noMore:true},
    {homeRail:'albums',title:'我的专辑',sub:'收藏你的观影灵感',onMore:()=>openPersonal('albums')},
    {homeRail:'jarvis',title:'JARVIS 推荐',sub:'根据观看与专辑偏好，从片库中精选',noMore:true},
  ];
  specs.forEach(spec=>content.appendChild(rail({...spec,items:[homePlaceholderEl('loading')]})));
  observeRails();homeRealRails(content);
}
let homeRailSeq = 0;
function catalogRequest(request) { return tmdbInvoke('catalog_browse',{request}); }
function catalogErrorText(res) {
  const outcome=res?.error?.detail?.outcome;
  return outcome==='no_key'?'请在设置中配置 TMDB，即可查看实时热门与在线资料。'
    :outcome==='auth_failed'?'TMDB 凭据无效，请在设置中更新。':'暂时无法连接 TMDB，请检查网络后重试。';
}
function homeRailMessage(viewport,text,retry,settings=false) {
  const box=homePlaceholderEl('empty');box.replaceChildren();
  const copy=document.createElement('span');copy.textContent=text;box.append(copy);
  if(retry) {const button=document.createElement('button');button.className='detail-text-action';button.textContent='重试';button.onclick=retry;box.append(button);}
  if(settings) {const button=document.createElement('button');button.className='detail-text-action';button.textContent='打开设置';button.onclick=()=>openSettings();box.append(button);}
  viewport.replaceChildren(box);
}
async function homeRealRails(content) {
  const seq=++homeRailSeq;heroApplyCustom();
  await Promise.all(['continue','popular','albums','jarvis'].map(key=>homeLoadRail(content,seq,key)));
  if(seq!==homeRailSeq||!content.isConnected)return;
  bindCards();observeRails();try {heroEnsureBuilt();}catch{}
}
async function homeLoadRail(content,seq,key) {
  const section=content.querySelector('[data-home-rail="'+key+'"]'),viewport=section?.querySelector('.rail-viewport');
  if(!viewport)return;
  let res;
  try {res=key==='popular'?await catalogRequest({action:'trending'})
    :key==='jarvis'?await catalogRequest({action:'recommendations'})
    :key==='albums'?await mediaInvoke('personal_library',{request:{action:'list'}})
    :await mediaInvoke('work_continue',{limit:20});}catch{res=null;}
  if(seq!==homeRailSeq||!section.isConnected)return;
  if(!res?.ok) {homeRailMessage(viewport,key==='popular'?catalogErrorText(res):'暂时无法读取这一栏，请重试。',()=>homeLoadRail(content,seq,key),key==='popular');return;}
  const sourceItems=key==='albums'?(res.data?.albums||[]):(res.data?.works||[]);
  /* 首页轨道保持稳定密度；目录服务可继续返回完整热门榜单供详情/搜索使用。 */
  const items=(key==='popular'||key==='jarvis') ? sourceItems.slice(0,20) : sourceItems;
  if(!items.length) {
    const messages={continue:'开始观看后，在这里继续上次的进度。',albums:'创建你的第一份专辑，整理喜欢的作品。',jarvis:'片库暂时没有更多可推荐作品。',popular:'热门榜单暂未返回影片，请稍后重试。'};
    homeRailMessage(viewport,messages[key],key==='popular'?()=>homeLoadRail(content,seq,key):null);return;
  }
  const nodes=items.map(w=>key==='albums'?homeAlbumCard(w):key==='continue'&&w.progress?.dur>0?continueCard(w):workCard(w,key==='jarvis'?detailSafeText(w.recommendationReason||'从片库中精选'):null));
  viewport.replaceChildren(...nodes);
  if(key==='popular') {const note=section.querySelector('.rail-sub');if(note)note.textContent='TMDB · 本周热门电影'+(res.data.stale?' · 离线缓存':'')+(res.data.updatedAt?' · 更新于 '+new Date(res.data.updatedAt).toLocaleString('zh-CN'): '');}
  bindCards();observeRails();
}
function homeAlbumCard(album) {
  const card=document.createElement('article');card.className='card card-album';card.dataset.kind='album';card.dataset.id=album.id;
  card.innerHTML='<div class="collage home-album-cover '+(album.cover?'has-cover':'')+'">'+personalAlbumCover(album)+'</div><div class="cap"><h4>'+detailSafeText(album.title)+'</h4><p>'+(Number(album.count)||0)+' 部作品</p></div>';
  return card;
}

var HOME_STATE_TEXT = {
  loading: {
    heroTitle: '正在打开你的片库…', heroOver: '稍等，正在读取真实影片。', rail: '正在载入真实内容…',
  },
  empty: {
    /* ★ 文案口径修正（第 28 轮自查）：`work_hero` 走 `work.featured = 1`，而 `Q-S4-1b`
       （`docs/MEDIA_ENTRY_SCOPE_AUTHORIZATION_V1.md §19.2`）明令 ⛔ 不设 `featured`
       ⇒ **库里有片也可能没有 Hero 候选**。故 Hero 空态 ⛔ 不得断言「这里还没有影片」，
       改为只陈述「首页大图还空着」，并把引导指向「下方 rail 会立刻出现真实影片」。 */
    heroTitle: '首页大图还空着', heroOver: '到「设置 → 媒体库」添加并扫描你的媒体库，影片会出现在下方。',
    rail: '还没有内容 —— 到「设置 → 媒体库」添加你的第一个媒体库吧。',
  },
  error: {
    heroTitle: '暂时打不开片库', heroOver: '影片信息这次没读到。这不是空库，请稍后重试。',
    rail: '暂时无法加载（⛔ 不是空库） —— 请稍后重试。',
  },
  nosrc: { rail: '这一栏还没有真实数据来源 —— ⛔ 不用示例内容冒充。' },
};

/** Hero 当前态：`loading` → `ok` / `empty` / `error`（★ 由迁移层按**真实查询结果**设置） */
var heroState = 'loading';

function homeHeroState(kind) {
  /* ★ 'ok' = **有真实影片**的正常态：它**没有**空态文案，⛔ 不能被当成未知值退回 loading */
  heroState = (kind === 'ok' || HOME_STATE_TEXT[kind]) ? kind : 'loading';
}

/** 一条 rail 的「载 / 空 / 错 / 无源」提示节点（复用既有 `.sec-empty`，⛔ 零 CSS 改动） */
function homePlaceholderEl(kind) {
  var p = document.createElement('p');
  p.className = 'sec-empty';
  p.dataset.homeState = kind;
  p.textContent = (HOME_STATE_TEXT[kind] && HOME_STATE_TEXT[kind].rail) || '';
  return p;
}

/** ★ 非 `ok` 的 Hero：渲染**有反馈**的载 / 空 / 错首页（⛔ 绝不白屏、⛔ 绝不显示假片） */
function renderHeroState(kind) {
  var t = HOME_STATE_TEXT[kind] || HOME_STATE_TEXT.loading;
  /* 中性调色板：空态不借用任何作品的氛围色（⛔ 也不借用 mock 作品的） */
  var pal = MOCK.paletteFor({ id: '__home_' + kind + '__', kind: 'movie', palette: ['#101014', '#1a1a20', '#2a2a34'] });
  var root = document.documentElement.style;
  if (pal) {
    root.setProperty('--amb-base', pal.base);
    root.setProperty('--amb-mid', pal.mid);
    root.setProperty('--amb-accent', pal.accent);
    root.setProperty('--amb-alt', pal.alt);
    root.setProperty('--glow', pal.accent);
    root.setProperty('--bk1', pal.accent);
    root.setProperty('--bk2', pal.mid);
    root.setProperty('--bk3', pal.alt);
  }
  var el = $('#heroContent');
  if (!el) return;
  el.innerHTML = '<div class="hero-tagline">LUMORA</div>'
    + '<h1 class="hero-title">' + t.heroTitle + '</h1>'
    + '<p class="hero-overview">' + t.heroOver + '</p>'
    + '<div class="hero-actions"><button class="btn btn-ghost" data-home-library>进入片库</button></div>';
  var btn = el.querySelector('[data-home-library]');
  if (btn) {
    btn.addEventListener('click', function () {
      if (typeof openLibrary === 'function') openLibrary('movie');
    });
  }
  applyAmbient();
}


/* ---------------- 完整库（Grid）：资料库，负责查找与管理 ---------------- */

const GRID_FILTERS = [
  { key: 'all', label: '全部' },
  { key: 'top', label: '高分' },
  { key: 'unseen', label: '未观看' },
];

const LIB_DECADES = [
  { key: 'all', label: '全部' },
  { key: '2020', label: '2020 后' },
  { key: '2010', label: '2010s' },
  { key: '2000', label: '2000s' },
  { key: 'old', label: '更早' },
];

const LIB_SORTS = [
  { key: 'default', label: '默认' },
  { key: 'rating', label: '评分' },
  { key: 'year', label: '年份' },
  { key: 'title', label: '名称' },
];

function chipsHtml(items, active) {
  return items.map((f) => `<button class="chip${f.key === active ? ' is-active' : ''}" data-k="${f.key}">${f.label}</button>`).join('');
}

function renderGrid(channelId, collectionId) {
  const content = $('#content');
  content.innerHTML = '';

  const ch = MOCK.channel(channelId);
  /* 作用域：某个 Collection（从 Rail / 合集卡片进来）或整个频道。
     频道范围由 Channel.scope 决定 —— 用户自建频道也能正确取到自己的作品。 */
  const scope = collectionId ? MOCK.collectionItems(collectionId) : null;
  /* ★ A-16（P10 · T3.3-b Phase 1 · M1+M2）—— 仅 collectionId 为空（完整库）且 ch 存在
     （即原逻辑本会调 MOCK.scopeWorks）时读门面 peekScope（ADR-0028 v1.6 · D18 · work_scope 族单支触发）；
     ★★ ch 守卫 ⇒ 防 work_scope 缓存覆盖 byKind（A-19）结果 —— scopeWorks 与 byKind 语义不可互换。
     ★ 命中且 ready 且为数组 ⇒ 使用 NOC 归一化缓存值；否则 ⇒ 逐字保留原三元表达式（M2 fallback）。
     ⛔ 零硬编码 key 前缀 · ⛔ 未挂 keyOf · ⛔ peek 单参语义未改 · ⛔ 不触碰 A-13 / A-15 / A-19。 */
  const _q16 = (!collectionId && ch && typeof window !== 'undefined' && window.LUMORA && window.LUMORA.query)
    ? window.LUMORA.query : null;
  const _e16 = (_q16 && typeof _q16.peekScope === 'function') ? _q16.peekScope(channelId) : undefined;
  /* ★ `A-17`（`D-BH-1-b` / `-b'` / `-c` · 授权 `T3.3-BOOTHYD-D-BH-1-UI · Q-C / Q-D`）
     —— **仅** `collectionId` 非空分支：读 `collection_items` 查询状态（门面 `peekCollection` · `ADR-0028 v1.7 · D19`）。
     ★★ `undefined` = pre-query / not armed ⇒ ⛔ **不得建模为 loading**，但**展示同形**（-b'③）。
     ★ `ready` ⇒ 用 `data.items`；`empty` ⇒ 空列表；
     ★ `loading` / `undefined` / `error` / `idle` ⇒ **未验证** ⇒ ⛔ 不渲染卡片 · ⛔ 隐藏计数。
     ★★ 门面不可用（`LUMORA.query` 缺失 / `peekCollection` 非函数）⇒ `'na'` ⇒ **逐字回退原行为**（`H-U14` · ⛔ 绝不允许空页）。
     ⛔ 零硬编码 key 前缀（`H-U15`）· ⛔ 不触碰 `A-16` / 完整库分支 · ⛔ 不改 `MOCK.*`。 */
  const _q17 = (collectionId && typeof window !== 'undefined' && window.LUMORA && window.LUMORA.query)
    ? window.LUMORA.query : null;
  const _e17 = (_q17 && typeof _q17.peekCollection === 'function')
    ? _q17.peekCollection(collectionId) : undefined;
  const _v17 =
    (!_q17 || typeof _q17.peekCollection !== 'function') ? 'na'
      : (_e17 === undefined) ? 'unverified'
        : (_e17.status === 'ready' || _e17.status === 'empty') ? 'verified'
          : (_e17.status === 'loading') ? 'loading'
            /* ★★ `D-QD-1`（授权 `T3.3-BOOTHYD-D-BH-1-UI-QD-ERRMAP` · §4.2 **方案甲**）
               —— ★ `error` 由「折叠进 `'unverified'`」提升为**显式 UI 状态**（`H-Q4`：⛔ 文案逐字不动）。
               ★ 连带自动成立：`_msg17` 取「暂时无法加载此合集」· `_sub17` 命中 · `_all17 = []`（⛔ 不渲染卡片）。 */
            : (_e17.status === 'error') ? 'error'
              : 'unverified';
  /* ★ `A-17` —— 仅当「`collectionId` 非空 且 `scope` 非空 且 门面可用」时才由状态决定列表；
     ★ 其余情形（含 `na`）⇒ **逐字保留**原三元表达式（⛔ 不改 fallback 路径）。 */
  const _all17 = (_v17 === 'verified' && _e17.data && Array.isArray(_e17.data.items))
    ? _e17.data.items : [];
  const _use17 = !!collectionId && !!scope && _v17 !== 'na';
  const all = (_e16 && _e16.status === 'ready' && Array.isArray(_e16.data))
    ? _e16.data
    : (_use17 ? _all17 : (scope ? scope.items : (ch ? MOCK.scopeWorks(channelId) : MOCK.byKind(channelId))));
  /* ★ `A-17` —— 未验证 ⇒ ⛔ 隐藏 `N 部`（`-b'`③），改显轻提示（`-c`② / `Q-D`）。
     ★★ `<em id="gridCount"></em>` **必须保留**（`paint()` 依赖 ⇒ `H-U16`）。
     ★ `Q-D`：`error` ⇒ 「暂时无法加载此合集」；⛔ 无 retry 按钮 · ⛔ 无技术错误详情（`error.code` / `error.message`）。 */
  const _msg17 = (_e17 && _e17.status === 'error') ? '暂时无法加载此合集' : '同步中…';
  const _sub17 = (_use17 && _v17 !== 'verified')
    ? _msg17
    : `${all.length} 部作品`;
  /* ★★ `D-QD-2`（方案甲 · 授权 `T3.3-BOOTHYD-D-BH-1-UI-QD-ERRMAP` · HY4 2026-10-06 第 103 轮）
     —— **问题**：`bridge/query-core.js` 的 `ensure` ④ 仅在 `if (outcome.ok)` 内 `plan.rerender(raw)`
        （同源注释 `query-core.js:850` 逐字「…（③loading ＋ ④land **成功**）」）
        ⇒ ★ **失败路径不重绘** ⇒ UI 恒停在 loading 期渲染的「同步中…」⇒ `error` 文案**永不呈现**。
     —— **解法（自持重算 · ★ 逐条满足 HY4 补充约束）**：
        ★ **单次**：一次 `setTimeout`（⛔ 不循环 · ⛔ 不轮询）
        ★ **有界**：固定 `800ms` 一次 · 过期即放弃
        ★ **幂等**：`renderGrid` 上的**单调令牌** —— 后续任何 `renderGrid` 使旧令牌失效 ⇒ 旧定时器**不动作**
        ★ **零 IPC**：仅复用 `LUMORA.query.peekCollection()`（★ **同一**状态源 · ⛔ 不新增第二套）
        ★ **零缓存写**：`peekCollection` 为**纯读**（`ADR-0028 · D19`）
     —— ⛔ 只改**副标题文本节点**（⛔ 不动 DOM 结构 · `#gridCount` 必留 · `H-Q10`）
        ⛔ **仅** `error` 终态介入（`ready`/`empty` 已由 `Q-B` ＋ `④land 成功` 的既有重绘覆盖 ⇒ ⛔ 本处不介入）
        ⛔ 不改文案 —— 写入值**逐字等同**上方 `_msg17` 的 `error` 分支 */
  if (_v17 === 'loading') {
    const _tok17 = (renderGrid.__qdTok = (renderGrid.__qdTok || 0) + 1);
    const _cid17 = collectionId;
    setTimeout(() => {
      try {
        if (renderGrid.__qdTok !== _tok17) return; // ★ 幂等：已被后续 `renderGrid` 取代
        if (typeof window === 'undefined' || !window.LUMORA || !window.LUMORA.query) return;
        const _qx = window.LUMORA.query;
        if (typeof _qx.peekCollection !== 'function') return;
        const _ex = _qx.peekCollection(_cid17); // ★ 纯读：零 IPC · 零缓存写
        if (!_ex || _ex.status !== 'error') return; // ★ 仅 `error` 终态介入
        const _subEl = document.querySelector('#content .grid .grid-sub') || document.querySelector('.grid-sub');
        if (!_subEl || !_subEl.firstChild || _subEl.firstChild.nodeType !== 3) return;
        _subEl.firstChild.nodeValue = '暂时无法加载此合集'; // ★ 与 `_msg17` 同源（⛔ 未新造文案）
      } catch (e) { /* ★ 静默：观测/补绘不得中断渲染链路 */ }
    }, 800);
  }
  /* 档案室：不带作用域时是"所有电影"，带作用域时是该合集的名字 */
  const scopeName = scope ? scope.name : (ch ? ch.allLabel : MOCK.KIND_LABEL[channelId]);

  const applyAll = (list) => {
    let out = list.slice();
    const q = state.libQuery.trim().toLowerCase();
    if (q) out = out.filter((w) => String(w.title).toLowerCase().includes(q) || String(w.original || '').toLowerCase().includes(q));
    if (state.libGenre !== 'all') out = out.filter((w) => (w.genres || []).includes(state.libGenre));
    if (state.libDecade !== 'all') {
      out = out.filter((w) => {
        const y = w.year || 0;
        if (state.libDecade === '2020') return y >= 2020;
        if (state.libDecade === '2010') return y >= 2010 && y < 2020;
        if (state.libDecade === '2000') return y >= 2000 && y < 2010;
        return y < 2000;
      });
    }
    if (state.gridFilter === 'top') out = out.filter((w) => (w.rating || 0) >= 8.5);
    if (state.gridFilter === 'unseen') out = out.filter((w) => !w.progress);
    if (state.libSort === 'rating') out.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    else if (state.libSort === 'year') out.sort((a, b) => (b.year || 0) - (a.year || 0));
    else if (state.libSort === 'title') out.sort((a, b) => String(a.title).localeCompare(String(b.title), 'zh'));
    return out;
  };

  const genres = MOCK.genresOf(all).slice(0, 8);

  const head = document.createElement('div');
  head.className = 'grid-head';
  head.innerHTML = `
    <div class="grid-eyebrow">MY CINEMA</div>
    <h2 class="grid-title">${scopeName}</h2>
    <p class="grid-sub">${_sub17}<em id="gridCount"></em></p>
    <div class="lib-bar">
      <label class="lib-search">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.6-3.6"></path>
        </svg>
        <input id="libQuery" type="text" placeholder="在「${scopeName}」中搜索…" autocomplete="off" spellcheck="false">
      </label>
      <div class="lib-row"><span class="lib-lab">状态</span>
        <div class="chips" data-group="status">${chipsHtml(GRID_FILTERS, state.gridFilter)}</div></div>
      <div class="lib-row"><span class="lib-lab">类型</span>
        <div class="chips" data-group="genre">${chipsHtml([{ key: 'all', label: '全部' }].concat(genres.map((g) => ({ key: g, label: g }))), state.libGenre)}</div></div>
      <div class="lib-row"><span class="lib-lab">年代</span>
        <div class="chips" data-group="decade">${chipsHtml(LIB_DECADES, state.libDecade)}</div></div>
      <div class="lib-row"><span class="lib-lab">排序</span>
        <div class="chips" data-group="sort">${chipsHtml(LIB_SORTS, state.libSort)}</div></div>
      <div class="lib-row"><span class="lib-lab">操作</span>
        <div class="chips"><button class="chip" id="libSelectBtn">批量管理</button></div></div>
      <p class="lib-note">这一页只管查找与管理，不负责沉浸体验。地区 / 标签 / 人物 / 制片 / 奖项
        等维度会在 TMDB 元数据接入后自动出现 —— 模型已就位（<code>metadataOf()</code>），不需要为 demo 给库表打补丁。</p>
    </div>
  `;

  const grid = document.createElement('div');
  grid.className = 'grid';

  function paint() {
    const list = applyAll(all);
    grid.innerHTML = '';
    list.forEach((w) => grid.appendChild(workCard(w, null, true)));
    const filtered = !!state.libQuery || state.libGenre !== 'all' || state.libDecade !== 'all' || state.gridFilter !== 'all';
    $('#gridCount').textContent = filtered ? `　·　显示 ${list.length} 部` : '';
    head.querySelectorAll('.chips[data-group]').forEach((g) => {
      const cur = { status: state.gridFilter, genre: state.libGenre, decade: state.libDecade, sort: state.libSort }[g.dataset.group];
      g.querySelectorAll('.chip').forEach((c) => c.classList.toggle('is-active', c.dataset.k === cur));
    });
    /* 批量管理模式：勾选态 + 浮动操作条 */
    grid.classList.toggle('is-selecting', state.libSelect);
    const selBtn = head.querySelector('#libSelectBtn');
    if (selBtn) selBtn.classList.toggle('is-active', state.libSelect);
    const bar = $('#libBatch');
    if (bar) bar.hidden = !state.libSelect;
    bindCards();
    syncPickUI();
  }

  head.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip[data-k]');
    if (!chip) return;
    const group = chip.parentElement.dataset.group;
    if (group === 'status') state.gridFilter = chip.dataset.k;
    else if (group === 'genre') state.libGenre = chip.dataset.k;
    else if (group === 'decade') state.libDecade = chip.dataset.k;
    else if (group === 'sort') state.libSort = chip.dataset.k;
    paint();
  });
  head.querySelector('#libQuery').addEventListener('input', (e) => {
    state.libQuery = e.target.value;
    paint();
  });
  head.querySelector('#libSelectBtn').addEventListener('click', () => {
    state.libSelect = !state.libSelect;
    if (!state.libSelect) state.libPicked = [];
    paint();
    toast(state.libSelect ? '批量管理 · 点选海报即可多选' : '已退出批量管理');
  });

  /* --- 批量管理浮条：管理是资料库的第一职责，所以给一套常备的多选能力 --- */
  const batch = document.createElement('div');
  batch.className = 'lib-batch';
  batch.id = 'libBatch';
  batch.hidden = true;
  batch.innerHTML = `
    <span class="lib-batch-count">已选 <b>0</b> 部</span>
    <button class="lib-batch-btn" data-batch="all">全选</button>
    <button class="lib-batch-btn" data-batch="album">加入专辑</button>
    <button class="lib-batch-btn" data-batch="clear">取消选择</button>
  `;

  batch.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-batch]');
    if (!btn) return;
    const act = btn.dataset.batch;

    if (act === 'all') { state.libPicked = applyAll(all).map((w) => w.id); syncPickUI(); return; }
    if (act === 'clear') { state.libPicked = []; syncPickUI(); return; }

    const picked = state.libPicked.map((id) => MOCK.getWork(id)).filter(Boolean);
    if (!picked.length) { toast('先点选几部作品'); return; }

    if (act === 'album') openAlbumPicker(picked.map(w=>w.id));
    if (libRepaint) libRepaint();
  });

  content.append(head, grid, batch);
  enableDragScroll(batch);
  libRepaint = paint;
  paint();
}

function bindCards() {
  $$('.card').forEach((card) => {
    if(card.dataset.cardBound)return;card.dataset.cardBound='1';
    card.tabIndex=0;card.setAttribute('role','button');
    card.addEventListener('keydown',e=>{if(e.target===card&&(e.key==='Enter'||e.key===' ')){e.preventDefault();card.click();}});
    card.addEventListener('click', () => {
      /* 完整库的批量管理模式：点卡片 = 选中，不是播放 */
      if (state.libSelect && card.dataset.kind === 'work') {
        togglePick(card.dataset.id);
        return;
      }
      /* 合集卡片 = 一个查询的入口：进完整库并带上合集作用域 */
      if (card.dataset.kind === 'collection') {
        openLibrary(card.dataset.chan, card.dataset.id);
        return;
      }
      if (card.dataset.kind === 'album') {
        openPersonal('albums', card.dataset.id);
      } else {
        /* ★ Lumora 1.0 · `GAP-3`（HY4 第 22 轮裁定 P1）：**点击作品 = 打开详情**，
           播放改由详情页内的「▶ 播放」触发（路径：电影墙 → 详情 → 播放）。
           ⛔ 不走 `MOCK.getWork()` —— 详情数据唯一来源是 IPC `work_get`。
           卡片本体仍是触发元素（`<article>`，⛔ 不加 `disabled`）。 */
        openDetail(card.dataset.id);
      }
    });
  });
}

/* ---------------- 完整库：批量管理的选中态 ---------------- */

let libRepaint = null;

function togglePick(id) {
  const i = state.libPicked.indexOf(id);
  if (i >= 0) state.libPicked.splice(i, 1);
  else state.libPicked.push(id);
  syncPickUI();
}

function syncPickUI() {
  $$('.grid .card').forEach((c) => {
    c.classList.toggle('is-picked', state.libPicked.indexOf(c.dataset.id) >= 0);
  });
  const bar = $('#libBatch');
  if (!bar) return;
  const n = bar.querySelector('.lib-batch-count b');
  if (n) n.textContent = String(state.libPicked.length);
}

/* ---------------- 作品详情（Lumora 1.0 · `GAP-3` · P1 最小闭环） ----------------
 * 入口：① 电影墙卡片点击（`bindCards`）② Hero 卡「ⓘ 详情」（`[data-detail]`）。
 * 数据**唯一来源** = IPC **`work_get`**（契约 §4.1 **既有**命令；⛔ 不新增命令、⛔ 零契约改动）。
 * 展示白名单（HY4 第 22 轮裁定 P1，只此几项，⛔ 不多一项）：
 *     poster · title · year · overview · rating · play action · media info
 * ⛔ 禁止：AI 推荐 / 评论 / 相似作品 / 新设计系统。
 * ⛔ 零 CSS 改动（复用 `.palette-mask` ＋ `.palette` ＋ 内联样式，对齐媒体面板 `F-4` 手法）；
 * ⛔ 不改 `index.html`；⛔ 零 `console.*`；⛔ 不直渲 `AppError.message`（契约 §1.3 `:65`）。
 * 三态 Loading → OK / Empty / Error（ADR-0024 §4：⛔ 不允许白屏）。
 */

let detailEl = null;      // 详情浮层元素单例（⛔ 不重复插入）
let detailTimer = null;   // `LOADING` 兜底超时定时器单例（⛔ 与守卫分离）
let detailSeq = 0;        // 取数令牌：后发的请求作废先发的响应
let detailHistory = [];   // 详情内导航：作品 → 演员/系列作品 → 上一级

/** ⛔ 取数兜底超时（⛔ 不复用播放域 `PLAY_LOADING_TIMEOUT` —— 属不同域） */
const DETAIL_LOADING_TIMEOUT = 15000;

/** 错误码 → 文案（⛔ 不直渲 `AppError.message`） */
const DETAIL_ERR_TEXT = {
  not_found: '目标不存在',
  invalid_id: 'ID 不合法',
  validation_failed: '输入不合法',
  internal: '内部错误，请重试',
};
function detailErrText(code) { return DETAIL_ERR_TEXT[code] || '加载失败'; }

/* ---------------------------------------------------------------------------
 * ★★ `DP-12` 安全构件（第 38 轮 · Detail Page v2）
 * 病根：`work_get` 直出的 `UiWork.palette` 可能为 **`null`**；而 `Artwork` 出图链路
 *   `forSlot` → `getArtwork` → `resolveFallback` → `MOCK.generateArtwork` 读 `palette[0]`
 *   ⇒ 抛 `TypeError` ⇒ `detailRenderWork()` 抛 ⇒ `openDetail()` **未捕获**
 *   ⇒ 详情面板**永久卡「加载中…」**（⛔ 白屏之外的**第二种**不可恢复态）。
 * ⇒ 五道防线：**归一化（B）＋ 出图不抛（C）＋ 文本转义（D）＋ 渲染兜底（F）＋ 入口 try/catch（G）**。
 * ⛔ 性质 = **渲染层容错**：⛔ 不伪造元数据、⛔ 不写库、⛔ 不改 `mock.js` / `artwork.js` /
 *   `styles.css` / `index.html`，⛔ 不改数据库结构、⛔ 不动播放状态机、⛔ 零新增错误码。
 * ------------------------------------------------------------------------- */

/** A：中性调色板 —— `palette` 缺失且借不到同身份调色板时的**唯一**兜底
    （三键顺序对齐 `MOCK.paletteFor()` 的读取：base / mid / accent）。 */
const DETAIL_NEUTRAL_PALETTE = ['#17171c', '#3a3a44', '#6a6a78'];

/** 全屏影院背景的**渐变遮罩**（横向压暗左侧文字区 ＋ 顶部保 ✕ 可读 ＋ 底部托内容）。
    ⛔ 零 CSS 改动 ⇒ 只以内联 `background` **多层叠加**表达（⛔ 不新增样式标签、⛔ 不改 `styles.css`）。 */
const DETAIL_VEIL = [
  'linear-gradient(90deg,rgba(8,8,12,.72),rgba(8,8,12,.30) 48%,rgba(8,8,12,.02) 80%)',
  'linear-gradient(180deg,rgba(8,8,12,.26),transparent 28%,rgba(8,8,12,.15) 58%,#08080c 100%)',
].join(',');

/** 详情骨架（背景层 ＋ 遮罩层 ＋ 内容层 ＋ 左上角返回）· ⛔ 只此一处拼装 DOM */
const DETAIL_SKELETON = '<div data-detail-stage style="position:absolute;inset:0;overflow:hidden">'
  + '<div data-detail-bg style="position:absolute;inset:0;background:#0b0b10"></div>'
  + `<div style="position:absolute;inset:0;background:${DETAIL_VEIL}"></div>`
  + '</div>'
  + '<div data-detail-body style="position:absolute;inset:0;display:flex;align-items:flex-end"></div>'
  + '<button class="detail-back" data-detail-close="1" aria-label="返回上一页"><span class="detail-back-arrow" aria-hidden="true">←</span><span>返回</span></button>';

/** 内容层（OK 态）／提示层（Loading / Empty / Error 态）各自的排版 */
const DETAIL_BODY_CSS = 'position:absolute;inset:0;overflow:hidden';
const DETAIL_MSG_CSS = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:28px;text-align:center;font-size:13px;color:var(--ink-4)';

/**
 * B：`UiWork` → **可安全出图**的副本。
 * ⛔ **永不**把 `palette` 为 `null` 的对象交给 `Artwork`（`DP-12` 病根）。
 * 借色沿用 `heroNormalize()`（第 29 轮）的**同身份闸门**（id **且** title 都一致），
 * ⛔ 身份不符 ⇒ 用中性调色板（⛔ 绝不拿别人的片子冒充、⛔ **绝不返回 `null`**）。
 */
function detailNormalize(w) {
  if (!w || typeof w !== 'object') return null;
  if (Array.isArray(w.palette) && w.palette.length >= 2) return w;
  let borrowed = null;
  try {
    const n = (typeof MOCK.getWork === 'function') ? MOCK.getWork(w.id) : null;
    if (n && n.id === w.id && n.title === w.title && Array.isArray(n.palette) && n.palette.length >= 2) {
      borrowed = n.palette;
    }
  } catch (e) { /* ⛔ 静默 */ }
  return Object.assign({}, w, { palette: borrowed || DETAIL_NEUTRAL_PALETTE });
}

/** C：出图**永不抛** —— `Artwork` 任一层抛错 ⇒ 返回 `null`（⇒ 调用方降级该图层）。 */
function detailArtForSlot(w, slot) {
  try {
    const A = window.Artwork;
    if (!A || typeof A.forSlot !== 'function') return null;
    const art = A.forSlot(w, slot);
    return (art && art.url) ? art : null;
  } catch (e) { return null; }
}

/**
 * ★★ `DP-15`（2026-10-12 第 39 轮 · HY4 收口阶段）：**首页 / 卡片**出图的 `palette` 归一。
 *
 * ★ 病根（真机实证，⛔ 与 `DP-12` 同源但**不同路径**）：
 *   `workCard` → `Artwork.forSlot(w, slot)` → `getArtwork` → `resolveFallback`
 *   → `MOCK.generateArtwork(seed, palette, w, h)`（`mock.js:836`）读 **`palette[0]`**。
 *   而 `work_recent` / `work_scope` 直出的 `UiWork.palette` **可能为 `null`**
 *   （真机取证：`documentary:6` 的 `palette === null`）⇒ 抛 `TypeError`
 *   ⇒ `homeRecentRails` 的 async 流程**整体 rejection**（⛔ 无人捕获）
 *   ⇒ `added` / `played` 两条 rail **永远停在「正在载入真实内容…」**
 *   ⇒ **老用户启动后首页看不到任何影片**（1.0 核心流程阻断）。
 *
 * ★ 为什么第 38 轮没覆盖到：`DP-12` 的防线只加在**详情页**（`detailNormalize` /
 *   `detailArtForSlot`），首页卡片走的是**另一条** `Artwork.forSlot` 调用链。
 *
 * ★ 修法（与 `DP-12` 同构，⛔ 不扩大范围）：
 *   ① `palette` 非数组 / 长度不足 ⇒ 借**同身份** MOCK 预设的调色板，否则用中性调色板；
 *   ② 出图**永不抛** ⇒ 任一层抛错返回 `null`，由 `cardImg` 落为空串。
 * ⛔ 边界：⛔ 不改 `mock.js` / `artwork.js`；⛔ 不改任何视觉与布局；⛔ 零 CSS 改动。
 */
function cardNormalize(w) {
  if (!w || typeof w !== 'object') return null;
  if (Array.isArray(w.palette) && w.palette.length >= 2) return w;
  let borrowed = null;
  try {
    const n = (typeof MOCK.getWork === 'function') ? MOCK.getWork(w.id) : null;
    if (n && n.id === w.id && n.title === w.title && Array.isArray(n.palette) && n.palette.length >= 2) {
      borrowed = n.palette;
    }
  } catch (e) { /* ⛔ 静默：借不到就用中性调色板 */ }
  return Object.assign({}, w, { palette: borrowed || DETAIL_NEUTRAL_PALETTE });
}

/** `DP-15` 防线 ②：卡片出图**永不抛** —— 任一层抛错 ⇒ `null`（⇒ `cardImg` 落空串）。 */
function cardArtForSlot(w, slot) {
  try {
    const A = window.Artwork;
    if (!A || typeof A.forSlot !== 'function') return null;
    const nw = cardNormalize(w);
    if (!nw) return null;
    const art = A.forSlot(nw, slot);
    return (art && art.url) ? art : null;
  } catch (e) { return null; }
}

/** C2：`<img>` 串。`art` 为空 ⇒ 返回空串 ⇒ **该图层整体缺席**（⛔ 不留破图、⛔ 不抛）。 */
function detailImg(art, tier, css) {
  if (!art || !art.url) return '';
  return `<img class="card-img" src="${art.url}"`
    + (art.fallback ? ` data-fallback="${art.fallback}"` : '')
    + ` width="${art.width}" height="${art.height}" alt="" ${MOCK.imgAttrs(tier || art.tier)}`
    + (css ? ` style="${css}"` : '')
    + '>';
}

/**
 * D：文案转义 —— 标题 / 原名 / 简介来自外部元数据，⛔ 不得直接拼进 HTML。
 * ⚠⚠ **为什么不用 `.replace(/"/g, ...)` 这种正则**（★ 工装教训 `F-45`）：
 *   工装里多处 `stripComments()` 是**朴素状态机**（`media_entry_s6_check` /
 *   `gap3_work_detail_check` / `gap3b_media_info_check` …），**不识别正则字面量**
 *   ⇒ 遇到 `/"` 会误判为**字符串起始** ⇒ 状态**失步** ⇒ 其后的 `/* … *\/` 注释
 *   **不再被剥离** ⇒ 注释里的 `UI_DATA` / `.message` / `toast(` 被当成代码命中
 *   ⇒ `S6-A4-1/A4-2/D4/E1/E5` 五条**假 FAIL**（本轮实测：2 行 → 4 行）。
 *   ⇒ 这里改用**逐字符比较**（等价行为，⛔ 不含裸引号正则）；
 *     ⛔ **未**改任何门禁（改门禁判据属越权，且会掩盖真实偏离）。
 */
function detailSafeText(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charAt(i);
    if (c === '&') out += '&amp;';
    else if (c === '<') out += '&lt;';
    else if (c === '>') out += '&gt;';
    else if (c === '"') out += '&quot;';
    else if (c === "'") out += '&#39;';
    else out += c;
  }
  return out;
}

/** 字节 → 展示串（`size` 契约单位是**字节**，必须由 UI 侧格式化 —— ⛔ 不显示裸数字） */
function fmtBytes(n) {
  if (typeof n !== 'number' || !isFinite(n) || n < 0) return null;
  if (n >= 1073741824) return `${(n / 1073741824).toFixed(2)} GB`;
  if (n >= 1048576) return `${(n / 1048576).toFixed(1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${n} B`;
}

/**
 * ★ 详情「媒体信息」七行 —— 契约 §2.3 `MediaInfo`（★ v1.6.4 **7 键**）的唯一消费方。
 * ⛔ **逐行都来自 `mediafile_get` 的返回**，⛔ **不读 `UiWork` 替补**、⛔ **不凭文件名猜**。
 * ⛔ **值为 null ⇒ 省略该行**（⛔ 不显示「—」充数、⛔ 不写「未知」占位）。
 */
function detailMediaRows(mi) {
  if (!mi) return [];
  const rows = [];
  const push = (label, v) => { if (v !== null && v !== undefined && v !== '') rows.push(`<div>${label}：${v}</div>`); };
  push('分辨率', mi.resolution);
  push('HDR', mi.hdr);
  push('音轨', mi.audio);
  push('体积', fmtBytes(mi.size));
  push('视频编码', mi.videoCodec);
  push('字幕', mi.subtitles);
  push('文件', mi.file);
  return rows;
}

/**
 * 详情 media info 的**二次取数**（★ `GAP-3b` · HY4 2026-10-11 第 25 轮裁定 §E）。
 * ★ 与 `work_get` 解耦：主信息先落地，本段失败**不降级主信息**（⛔ 不整页报错、⛔ 不加头 Loading）。
 * ⛔ 零 `console.*`；⛔ 不动 `[data-play]`；失败 ⇒ 该区块保持空（== 「没探测到」的诚实表达）。
 */
async function detailLoadMediaInfo(workId, seq, el) {
  try {
    /* ⛔ `mediaInvoke` 可能 reject（`invokeSafe` 信封异常 / 桥接未就绪）⇒ **未捕获 rejection**；
       本段是**二次取数**，失败**只**能是「该区块保持空」，⛔ 不得冒泡成整页错误态。 */
    const res = await mediaInvoke('mediafile_get', { workIds: [workId] });
    if (seq !== detailSeq || detailEl !== el) return;
    const box = el.querySelector('[data-detail-media]');
    if (!box) return;
    const info = res && res.ok && res.data ? res.data.info : null;
    const mi = info && typeof info === 'object' ? info[workId] : null;
    const rows = detailMediaRows(mi);
    box.innerHTML = rows.join('');
  } catch (e) { /* ⛔ 静默：没探测到 = 诚实的空，⛔ 不降级主信息、⛔ 不弹错误 */ }
}

function closeDetail(options = {}) {
  const keepHistory = options.keepHistory === true;
  const restoreFocus = options.restoreFocus !== false;
  if (detailTimer) { clearTimeout(detailTimer); detailTimer = null; }
  if (detailEl) {
    const focus=detailEl._returnFocus;
    detailEl.remove(); detailEl = null;
    if (restoreFocus && focus?.isConnected) focus.focus({preventScroll:true});
  }
  document.body.classList.remove('detail-open');
  queueMicrotask(lumoraNavigationChanged);
  detailSeq += 1;
  if (!keepHistory) detailHistory = [];
}

function detailTarget(raw) {
  const value = String(raw || '');
  let match = /^tmdb:(movie|tv|person):(\d+)$/.exec(value);
  if (match) return { external: true, type: match[1] === 'person' ? 'person' : 'work', kind: match[1], tmdbId: Number(match[2]) };
  return { external: false, type: 'work', id: value };
}

function detailGoBack() {
  if (detailHistory.length) {
    const previous = detailHistory.pop();
    closeDetail({ keepHistory: true, restoreFocus: false });
    openDetail(previous.id, { fromHistory: true });
    return;
  }
  closeDetail();
}

function detailRenderMsg(text) {
  const box = detailEl ? detailEl.querySelector('[data-detail-body]') : null;
  if (!box) return;
  const bg = detailEl ? detailEl.querySelector('[data-detail-bg]') : null;
  if (bg) bg.innerHTML = '';            /* 提示态 ⛔ 不留上一部的背景 */
  box.style.cssText = DETAIL_MSG_CSS;
  box.textContent = text;
}

/**
 * E：详情正文（OK 态 · **全屏影院版**）。入参 `w` = `UiWork`（契约 §4.1 `work_get` 的返回）。
 * 设计语言：**电影是主体 · UI 是空气** —— 全屏 backdrop ＋ 渐变遮罩，标题／评分／年份／
 * 类型／简介／操作按钮**直接融合在背景里**；⛔ 无中心灰色卡片、⛔ 无玻璃卡片堆叠。
 * ★ `DP-12`：**每一个**字段都允许缺失（backdrop / poster / palette / overview / metadata），
 *   缺失 ⇒ 该图层／该行**整体省略**，⛔ 不抛、⛔ 不用「—」「未知」充数。
 * 演员、剧照、系列与选集展示见 ADR-0034；缺失字段省略，图片失败保留文字。
 */
function presentationUrl(value) {
  if (typeof value !== 'string') return '';
  try { const u=new URL(value); return u.protocol==='https:' && u.hostname==='image.tmdb.org'?u.href:''; } catch { return ''; }
}
function workTitle(w, cls) {
  const title=detailSafeText(w.title), logo=presentationUrl(w.artwork?.logo);
  return `<h1 class="${cls} work-title" aria-label="${title}"><span>${title}</span>${logo?`<img class="work-title-logo" src="${detailSafeText(logo)}" alt="" hidden onload="this.hidden=false;this.parentElement.classList.add('has-logo')" onerror="this.hidden=true;this.parentElement.classList.remove('has-logo')">`:''}</h1>`;
}
function detailCloseStill(el) {
  const viewer=el?.querySelector('[data-still-viewer]');
  if(!viewer) return;
  const focus=viewer._returnFocus;
  viewer.remove();
  if(focus?.isConnected) focus.focus({preventScroll:true});
}
function detailRenderStillViewer(viewer, index) {
  if (!viewer) return;
  const urls = Array.isArray(viewer._stillUrls) ? viewer._stillUrls : [];
  if (!urls.length) return;
  const nextIndex = (index + urls.length) % urls.length;
  viewer._stillIndex = nextIndex;
  const img = viewer.querySelector('[data-still-image]');
  const count = viewer.querySelector('[data-still-count]');
  const prev = viewer.querySelector('[data-still-prev]');
  const next = viewer.querySelector('[data-still-next]');
  const src = urls[nextIndex];
  if (img) {
    img.src = src;
    img.alt = `剧照 ${nextIndex + 1} / ${urls.length}`;
  }
  if (count) count.textContent = `${nextIndex + 1} / ${urls.length}`;
  const disabled = urls.length < 2;
  [prev, next].forEach((button) => {
    if (!button) return;
    button.disabled = disabled;
    button.hidden = disabled;
  });
}
function detailMoveStill(el, delta) {
  const viewer = el?.querySelector('[data-still-viewer]');
  if (!viewer || !Array.isArray(viewer._stillUrls) || viewer._stillUrls.length < 2) return;
  detailRenderStillViewer(viewer, Number(viewer._stillIndex || 0) + delta);
}
function detailOpenStill(el, still) {
  const urls = Array.from(el.querySelectorAll('[data-still]'))
    .map((button) => presentationUrl(button.dataset.still))
    .filter(Boolean);
  const src = presentationUrl(still?.dataset?.still);
  if (!src || !urls.length) return;
  const index = Math.max(0, urls.indexOf(src));
  const viewer = document.createElement('div');
  viewer._returnFocus = still;
  viewer._stillUrls = urls;
  viewer.className = 'detail-still-viewer';
  viewer.dataset.stillViewer = '1';
  viewer.innerHTML = '<button class="detail-back detail-still-back" data-still-close aria-label="返回作品详情"><span class="detail-back-arrow" aria-hidden="true">←</span><span>返回详情</span></button>'
    + '<button class="detail-still-nav detail-still-prev" data-still-prev aria-label="上一张剧照"><span aria-hidden="true">‹</span></button>'
    + '<img class="detail-still-image" data-still-image src="" alt="剧照">'
    + '<div class="detail-still-caption" data-still-count aria-live="polite"></div>'
    + '<button class="detail-still-nav detail-still-next" data-still-next aria-label="下一张剧照"><span aria-hidden="true">›</span></button>';
  el.appendChild(viewer);
  detailRenderStillViewer(viewer, index);
  viewer.querySelector('[data-still-close]')?.focus({preventScroll:true});
}
const presentationPending=new Map();
const heroPresentationAttempted=new Set();
const heroPresentationLogos=new Map();
function fetchPresentation(id,ifMissing=false) {
  if(!presentationPending.has(id)) {
    const request=tmdbInvoke('work_presentation_refresh',{workId:id,ifMissing}).catch(()=>({ok:false}));
    presentationPending.set(id,request);
    request.finally(()=>presentationPending.delete(id));
  }
  return presentationPending.get(id);
}
function detailEpisodeRail(w, number) {
  const safe=detailSafeText;
  const episodes=(w.episodes||[]).filter(e=>Number(e.seasonNumber)===Number(number));
  if(!episodes.length) return '<p class="detail-empty">这一季还没有可展示的剧集，入库后即可选集播放。</p>';
  return episodes.map(ep=>{
    const thumb=presentationUrl(ep.still), available=ep.available && Number.isSafeInteger(ep.id);
    return `<button class="detail-episode" ${available?`data-play="${safe(w.id)}" data-episode-id="${ep.id}"`:'disabled'} aria-label="第 ${safe(ep.episodeNumber)} 集 ${safe(ep.title)}${available?'':'，未入库'}"><div class="detail-episode-art">${thumb?`<img src="${safe(thumb)}" alt="" loading="lazy" onerror="this.remove()">`:''}<span class="episode-number">${safe(String(ep.episodeNumber).padStart(2,'0'))}</span>${available?'<i class="episode-play">▶</i>':'<i class="episode-unavailable">未入库</i>'}</div><span class="episode-copy"><b>第 ${safe(ep.episodeNumber)} 集 <em>${ep.runtime?safe(ep.runtime)+' 分钟':''}</em></b><strong>${safe(ep.title||'')}</strong>${ep.overview?`<small>${safe(ep.overview)}</small>`:''}</span></button>`;
  }).join('');
}
function detailRenderWork(w) {
  const box=detailEl?.querySelector('[data-detail-body]');
  if(!box) return;
  const safe=detailSafeText, nw=detailNormalize(w)||w, external=nw.external===true||String(nw.id||'').startsWith('tmdb:');
  detailEl._work=nw;
  box.style.cssText=DETAIL_BODY_CSS;
  const bgBox=detailEl.querySelector('[data-detail-bg]');
  if(bgBox) bgBox.innerHTML=detailImg(detailArtForSlot(nw,'detail'),'heroNear','object-position:center 25%');
  const meta=[];
  if(typeof nw.rating==='number' && isFinite(nw.rating)) meta.push(`<b class="detail-rating">★ ${safe(nw.rating.toFixed(1))}</b>`);
  if(nw.year) meta.push(safe(nw.year));
  if(nw.runtime) meta.push(safe(fmtDuration(nw.runtime)));
  if(nw.quality) meta.push(`<span class="detail-quality">${safe(nw.quality)}</span>`);
  if(nw.kind) meta.push(safe(MOCK.KIND_LABEL[nw.kind]||nw.kind));
  const cast=(Array.isArray(nw.cast)?nw.cast:[]).map(p=>{
    const profile=presentationUrl(p.profile);
    const tag=p.tmdbId?`button type="button" data-person="${safe(p.tmdbId)}" aria-label="查看演员 ${safe(p.name)}"`:'article';
    const end=p.tmdbId?'</button>':'</article>';
    return `<${tag} class="detail-person"><div class="detail-portrait"><span aria-hidden="true">${safe((p.name||'').slice(0,1))}</span>${profile?`<img src="${safe(profile)}" alt="" loading="lazy" onerror="this.remove()">`:''}</div><b>${safe(p.name)}</b>${p.character?`<small>${safe(p.character)}</small>`:''}${end}`;
  }).join('');
  const stills=(Array.isArray(nw.stills)?nw.stills:[]).map((v,i)=>{
    const src=presentationUrl(v);
    return src?`<button class="detail-still" data-still="${safe(src)}" data-still-index="${i}" aria-label="查看剧照 ${i+1}"><img src="${safe(src.replace('/original/','/w780/'))}" alt="剧照 ${i+1}" loading="lazy" onerror="this.closest('button').hidden=true"></button>`:'';
  }).join('');
  const related=(Array.isArray(nw.related)?nw.related:[]).filter(r=>r.id!==nw.id).map(r=>{
    const poster=presentationUrl(r.poster);
    const target=r.id|| (r.tmdbId?`tmdb:movie:${r.tmdbId}`:'');
    return `<button class="detail-related" ${target?`data-detail="${safe(target)}"`:'disabled'}><div class="detail-related-art">${poster?`<img src="${safe(poster)}" alt="" loading="lazy" onerror="this.remove()">`:''}${!r.id?'<span>未入库</span>':''}</div><b>${safe(r.title)}</b><small>${safe(r.year||'')}</small></button>`;
  }).join('');
  const seasons=Array.isArray(nw.seasons)?nw.seasons:[], firstLocal=(nw.episodes||[]).find(ep=>ep.available);
  const season=firstLocal?firstLocal.seasonNumber:seasons[0]?.number;
  const ambBtns=[0,1,2,3].map(lv=>`<button class="btn btn-ghost" data-detail-amb="1" data-amb="${lv}">${AMB_LABEL[lv]}</button>`).join('');
  const hero=(heroMode()==='custom' && heroCustomIds().includes(String(nw.id)))?`data-hero-remove="${safe(nw.id)}">移出首页轮播`:`data-hero-set="${safe(nw.id)}">加入首页轮播`;
  const match=nw.scrapeState!=='confirmed' && nw.scrapeState!=='ignored' && ['movie','documentary','series','anime','variety'].includes(nw.kind);
  box.innerHTML=`<div class="detail-scroll" tabindex="0" aria-label="作品详情内容"><div class="detail-lead"><div class="detail-copy"><div class="detail-eyebrow">${safe((nw.genres||[]).slice(0,3).join(' / ')||'LUMORA · 私人影院')}</div>${workTitle(nw,'detail-title')}${nw.original && nw.original!==nw.title?`<div class="detail-original">${safe(nw.original)}</div>`:''}<div class="detail-meta">${meta.join('<span class="dot">·</span>')}</div>${external?'<p class="external-note">片库外作品 · 仅供浏览</p>':`<div class="detail-actions"><button class="btn btn-primary" data-play="${safe(nw.id)}" ${firstLocal?`data-episode-id="${firstLocal.id}"`:''}>▶ ${firstLocal?'开始观看 · 第 '+safe(firstLocal.episodeNumber)+' 集':'开始观看'}</button><button class="btn-icon" data-add-album="${safe(nw.id)}" title="加入专辑" aria-label="加入专辑">＋</button></div>`}<p class="detail-overview">${safe(nw.overview||'暂无简介')}</p>${(nw.overview||'').length>160?'<button class="detail-text-action" data-overview-toggle aria-expanded="false">展开简介</button>':''}</div></div><div class="detail-below">
  ${seasons.length?`<section class="detail-section"><div class="detail-section-head"><h2>剧集</h2><label class="detail-season-label">季 <select data-detail-season aria-label="选择季">${seasons.map(s=>`<option value="${safe(s.number)}" ${s.number===season?'selected':''}>${safe(s.name||'第 '+s.number+' 季')}</option>`).join('')}</select></label><span class="detail-section-note">选择已入库的剧集播放</span></div><div class="detail-episodes" data-episode-rail>${detailEpisodeRail(nw,season)}</div></section>`:''}
  ${cast?`<section class="detail-section"><h2>演员 <span>CAST</span></h2><div class="detail-cast">${cast}</div></section>`:''}
  ${stills?`<section class="detail-section"><h2>剧照 <span>GALLERY</span></h2><div class="detail-stills">${stills}</div></section>`:''}
  ${related?`<section class="detail-section"><h2>同系列作品 <span>COLLECTION</span></h2><div class="detail-related-row">${related}</div></section>`:''}
  ${external?'':`<details class="detail-options"><summary>影片资料与影院设置</summary><div class="detail-options-body">${nw.releaseDate?`<p>首映 ${safe(nw.releaseDate)}</p>`:''}<div data-detail-media></div><div class="detail-options-actions">${match?`<button class="btn btn-ghost" data-detail-tmdb="${safe(nw.id)}">${nw.tmdbId?'确认 TMDB 元数据':'匹配 TMDB 元数据'}</button>`:''}${nw.tmdbId?'<button class="btn btn-ghost" data-presentation-refresh>更新演员与图片</button>':''}<button class="btn btn-ghost" ${hero}</button><button class="btn btn-ghost" data-detail-version="1">版本</button></div><div class="detail-options-actions"><span>环境灯</span>${ambBtns}</div></div></details><div class="detail-presentation-status" data-presentation-status aria-live="polite"></div>`}</div></div>`;
  bindDetailRails(box);
}

function detailRenderPerson(person) {
  const box=detailEl?.querySelector('[data-detail-body]');
  if(!box) return;
  const safe=detailSafeText, profile=presentationUrl(person.profile);
  detailEl._person=person;
  box.style.cssText=DETAIL_BODY_CSS;
  const bg=detailEl.querySelector('[data-detail-bg]'); if(bg) bg.innerHTML='';
  const facts=[person.department,person.birthday,person.placeOfBirth].filter(Boolean);
  const works=(person.works||[]).map(w=>{
    const poster=presentationUrl(w.artwork?.poster);
    return `<button class="detail-related" data-detail="${safe(w.id)}"><div class="detail-related-art">${poster?`<img src="${safe(poster)}" alt="" loading="lazy" onerror="this.remove()">`:''}${w.external?'<span>未入库</span>':''}</div><b>${safe(w.title)}</b><small>${safe(w.year||'')}${w.character?` · ${safe(w.character)}`:''}</small></button>`;
  }).join('');
  box.innerHTML=`<div class="detail-scroll person-scroll" data-person-page tabindex="0" aria-label="演员资料"><div class="person-profile">${profile?`<img src="${safe(profile)}" alt="${safe(person.name)}" onerror="this.remove()">`:''}<div><div class="detail-eyebrow">LUMORA · 演员</div><h1>${safe(person.name)}</h1>${facts.length?`<p>${facts.map(safe).join(' · ')}</p>`:''}<p>${safe(person.biography||'暂无演员介绍。')}</p></div></div><div class="detail-below"><section class="detail-section"><h2>作品 <span>FILMOGRAPHY</span></h2>${works?`<div class="detail-related-row">${works}</div>`:'<p class="detail-empty">暂无可展示的作品。</p>'}</section></div></div>`;
  bindDetailRails(box);
}
async function detailRefreshPresentation(id,seq,el,ifMissing=false) {
  const status=el.querySelector('[data-presentation-status]');
  if(status) status.textContent='正在补充演员与图片…';
  const res=await fetchPresentation(id,ifMissing);
  if(seq!==detailSeq || detailEl!==el) return;
  if(res?.ok && res.data?.work && res.data.status==='ready') {
    const scroll=el.querySelector('.detail-scroll').scrollTop;
    detailRenderWork(res.data.work);
    el.querySelector('.detail-scroll').scrollTop=scroll;
    detailLoadMediaInfo(id,seq,el);
    const current=heroList.find(w=>w.id===id);
    if(current) { Object.assign(current,res.data.work); if(heroList[state.heroIdx]?.id===id) { const title=$('#heroContent .hero-title'); if(title) title.outerHTML=workTitle(current,'hero-title'); } }
  } else if(status) status.innerHTML=(res?.data?.status==='no_key'?'配置 TMDB 后可获取演员与图片。':'暂时无法更新演员与图片，已保留本地内容。')+' <button class="detail-text-action" data-presentation-refresh>重试</button>';
}


/**
 * F：★ `DP-12` **最后一道**防线 —— 渲染链路**整体**抛错时的降级正文。
 * ⛔ 只保留「片名 ＋ ▶ 播放 ＋ 关闭」，⛔ 零出图、⛔ 零二次取数
 * ⇒ **永远**不会停在「加载中…」（⛔ 没有数据也要看得见、关得掉）。
 */
function detailRenderFallback(w) {
  const box = detailEl ? detailEl.querySelector('[data-detail-body]') : null;
  if (!box) return;
  const bg = detailEl ? detailEl.querySelector('[data-detail-bg]') : null;
  if (bg) bg.innerHTML = '';
  box.style.cssText = 'position:absolute;inset:0;display:flex;align-items:flex-end;'
    + 'padding:0 clamp(26px,5.4vw,84px) clamp(30px,5vh,62px)';
  const id = (w && w.id) ? String(w.id) : '';
  const external=w?.external===true||id.startsWith('tmdb:');
  const title = detailSafeText((w && w.title) ? w.title : '');
  box.innerHTML = '<div style="max-width:min(780px,62vw)">'
    + `<div style="font-size:clamp(22px,2.6vw,38px);font-weight:650;line-height:1.15">${title}</div>`
    + '<div style="margin-top:16px;display:flex;flex-wrap:wrap;gap:10px">'
    + (!external && id ? `<button class="btn btn-primary" data-play="${id}">▶ 播放</button>` : '')
    + '<button class="detail-back" data-detail-close="1"><span class="detail-back-arrow" aria-hidden="true">←</span><span>返回</span></button>'
    + '</div></div>';
}

async function openDetail(workId, options={}) {
  if (!workId) return false;
  if (options.navigationGuard && !(await options.navigationGuard())) return false;
  workId=String(workId);
  if (detailEl && detailEl.dataset.detailFor === workId) return true;
  if(detailEl) {
    if(!options.fromHistory) detailHistory.push({id:detailEl.dataset.detailFor});
    closeDetail({keepHistory:true,restoreFocus:false});
  } else if(!options.fromHistory) detailHistory=[];
  const target=detailTarget(workId);
  detailSeq += 1;
  const seq = detailSeq;

  const el = document.createElement('div');
  el.className = 'palette-mask';
  el.dataset.detailPanel = '1';
  el.setAttribute('role','dialog'); el.setAttribute('aria-modal','true'); el.setAttribute('aria-label',target.type==='person'?'演员资料':'作品详情');
  el._returnFocus=options.returnFocus||document.activeElement;
  el.dataset.detailFor = workId;
  queueMicrotask(lumoraNavigationChanged);
  el.style.cssText = 'padding:0;background:#08080c';
  el.innerHTML = DETAIL_SKELETON;
   /* 返回：点左上角返回箭头 / 点遮罩空白处（⛔ 不加全局监听，随元素生命周期回收）。
     其余 = 详情页自有操作：专辑 / 版本沿用 `DP-5`-B「尚未开放」口径；
     环境灯复用既有 `state.ambLevel` + `applyAmbient()` + `AMB_LABEL`（⛔ 不自造机制）。 */
  el.addEventListener('click', (e) => {
    const person=e.target.closest('[data-person]');
    if(person) { e.preventDefault(); openDetail(`tmdb:person:${person.dataset.person}`); return; }
    const refresh=e.target.closest('[data-presentation-refresh]');
    if(refresh) { e.preventDefault(); if(!presentationPending.has(workId)) detailRefreshPresentation(workId,seq,el); return; }
    if(e.target.closest('[data-overview-toggle]')) { const button=e.target.closest('[data-overview-toggle]'); const expanded=button.getAttribute('aria-expanded')!=='true'; button.setAttribute('aria-expanded',String(expanded)); button.textContent=expanded?'收起简介':'展开简介'; el.querySelector('.detail-overview').classList.toggle('is-expanded',expanded); return; }
     if(e.target.closest('[data-still-close]')) { detailCloseStill(el); return; }
     if(e.target.closest('[data-still-prev]')) { e.preventDefault(); detailMoveStill(el, -1); return; }
     if(e.target.closest('[data-still-next]')) { e.preventDefault(); detailMoveStill(el, 1); return; }
    const still=e.target.closest('[data-still]');
     if(still) { detailOpenStill(el, still); return; }
    if (e.target === el || e.target.closest('[data-detail-close]')) { e.preventDefault(); detailGoBack(); return; }
    const amb = e.target.closest('[data-detail-amb]');
    if (amb) {
      e.preventDefault();
      const lv = Number(amb.dataset.amb);
      if (!isNaN(lv) && AMB_LABEL[lv]) {
        state.ambLevel = lv;
        applyAmbient(); syncAmbSeg(); saveCinemaPreferences();
        toast('环境灯：' + AMB_LABEL[lv]);
      }
      return;
    }
    const tmdb = e.target.closest('[data-detail-tmdb]');
    if (tmdb) { e.preventDefault(); e.stopPropagation(); tmdbOpenMatch(tmdb.dataset.detailTmdb); return; }
    if (e.target.closest('[data-detail-version]')) { e.preventDefault(); toast('版本选择尚未开放'); return; }
  });
  el.addEventListener('change', e=>{
    if(e.target.matches('[data-detail-season]')) {
      const rail = el.querySelector('[data-episode-rail]');
      if (rail) {
        rail.innerHTML = detailEpisodeRail(el._work, Number(e.target.value));
        enableDragScroll(rail);
      }
    }
  });
   el.addEventListener('keydown',e=>{
     const viewer = el.querySelector('[data-still-viewer]');
     if (e.key === 'Escape') {
       e.preventDefault();
      e.stopPropagation();
      if (viewer) detailCloseStill(el); else detailGoBack();
       return;
     }
     if (viewer && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
       e.preventDefault();
       detailMoveStill(el, e.key === 'ArrowLeft' ? -1 : 1);
       return;
     }
     if(e.key!=='Tab') return;
    const scope=el.querySelector('[data-still-viewer]') || el;
    const nodes=Array.from(scope.querySelectorAll('button:not([disabled]),select,[tabindex="0"],summary')).filter(n=>n.getClientRects().length);
    const first=nodes[0],last=nodes[nodes.length-1];
    if(e.shiftKey && document.activeElement===first) {e.preventDefault();last?.focus();}
    else if(!e.shiftKey && document.activeElement===last) {e.preventDefault();first?.focus();}
  });
  document.body.appendChild(el);
  detailEl = el;
  document.body.classList.add('detail-open');
  el.querySelector('[data-detail-close]').focus({preventScroll:true});
  detailRenderMsg('加载中…');

  detailTimer = setTimeout(() => {
    if (seq !== detailSeq) return;
    detailRenderMsg('加载超时，请重试');
  }, DETAIL_LOADING_TIMEOUT);

  const res = await (target.type==='person'
    ? catalogRequest({action:'person',tmdbId:target.tmdbId})
    : target.external
      ? catalogRequest({action:'work',kind:target.kind,tmdbId:target.tmdbId})
      : mediaInvoke('work_get', { id: workId })).catch(()=>({ok:false,error:{code:'internal'}}));
  if (detailTimer) { clearTimeout(detailTimer); detailTimer = null; }
  /* 期间已被新一次打开覆盖 ⇒ 让新的一次接管 */
  if (seq !== detailSeq || detailEl !== el) return false;
  if (options.navigationGuard && !(await options.navigationGuard())) { closeDetail({keepHistory:true,restoreFocus:false}); return false; }
  if (!res || !res.ok) {
    detailRenderMsg(detailErrText(res && res.error ? res.error.code : 'internal'));
    return true;
  }
  if(target.type==='person') {
    const person=res.data?.person;
    if(!person) { detailRenderMsg('未找到演员资料'); return true; }
    detailRenderPerson(person);
    return true;
  }
  const w = res.data ? res.data.work : null;
  if (!w) { detailRenderMsg('未找到该作品'); return true; }   /* 空态：⛔ 不是错误 */
  /* ★ `DP-12`：渲染**整体**兜底 —— 字段级缺项已在 `detailRenderWork()` 内逐项降级；
     此处只防「未知未知」（⛔ 绝不让面板停在「加载中…」、⛔ 绝不抛到调用方）。 */
  const external=w.external===true||String(w.id||'').startsWith('tmdb:');
  try { detailRenderWork(w); } catch (err) { detailRenderFallback(w); }
  /* ★ `GAP-3b`：媒体信息**二次取数**（异步补填，⛔ 不阻塞主信息、⛔ 失败不弹错误态） */
  if(!external) detailLoadMediaInfo(w.id, seq, el);
  if (!external && w.tmdbId && !w.presentationCached) detailRefreshPresentation(w.id,seq,el,true);
  return true;
}

/* ---------------- 开发模式读数（影院调校 → Debug） ----------------
   只在面板展开时采样：FPS 用 rAF 计数，其余直接读资源层快照。
   全部走 JSON 里的数字/字符串，不产生额外网络或解码开销。 */
let dbgTimer = null;

function renderDebugReadout() {
  const box = $('#dbgReadout');
  if (!box) return;
  const A = window.Artwork;
  if (!A) return;
  const s = A.PerfMonitor.snapshot();
  const q = s.queue;
  const hero = heroList[state.heroIdx];
  const warm = $$('#heroFar > div').filter((e) => e.style.backgroundImage).length;
  const sizes = s.sizes.slice(0, 3).map((x) => `${x.size} ×${x.count}`).join('   ') || '—';
  const rate = (s.cache.hitRate * 100).toFixed(0);

  const rows = [
    ['已加载图片', `${s.images.loaded} 张` + (s.images.failed ? ` · 失败 ${s.images.failed}` : ''), s.images.failed ? 'warn' : 'on'],
    ['解码内存', `${s.decodedMB.toFixed(1)} MB`, ''],
    ['缓存命中率', `${rate}% · ${s.cache.entries} 条` + (s.cache.evicted ? ` · 淘汰 ${s.cache.evicted}` : ''), s.cache.entries ? 'on' : ''],
    ['图片尺寸', sizes, ''],
    ['Hero', hero ? `${state.heroIdx + 1} / ${heroList.length} · 已铺图 ${warm} 层` : '—', hero ? 'on' : ''],
    ['P0 当前 Hero', String(q.byLevel[0]), q.byLevel[0] ? 'on' : ''],
    ['P1 下一张 Hero', String(q.byLevel[1]), ''],
    ['P2 可视 Rail', String(q.byLevel[2]), ''],
    ['P3 即将进入视口', String(q.byLevel[3]), ''],
    ['P4 空闲预热', String(q.byLevel[4]), ''],
    ['队列', `${q.queued} 排队 · ${q.active} 进行 · ${q.stats.done} 完成`, ''],
  ];

  box.innerHTML = rows.map((r) => {
    const led = r[2] ? ` is-${r[2]}` : '';
    return `<div class="pop-stat"><i class="led${led}"></i>`
      + `<span class="pop-stat-k">${r[0]}</span>`
      + `<span class="pop-stat-v">${r[1]}</span></div>`;
  }).join('');

  const fps = $('#dbgFps');
  if (fps) fps.textContent = A.PerfMonitor.running ? `${s.fps} fps` : '— fps';
}

function setDebugOpen(open) {
  const panel = $('#debugPanel');
  const card = $('#debugCard');
  const hint = $('#debugHint');
  if (!panel) return;
  panel.hidden = !open;
  if (card) card.setAttribute('aria-expanded', String(open));
  if (hint) hint.textContent = open ? '收起 ‹' : '展开 ›';
  if (open) {
    Artwork.PerfMonitor.start();
    renderDebugReadout();
    if (!dbgTimer) dbgTimer = setInterval(renderDebugReadout, 500);
  } else {
    if (dbgTimer) { clearInterval(dbgTimer); dbgTimer = null; }
    Artwork.PerfMonitor.stop();
  }
}

/* ---------------- 频道管理（设置浮层） ----------------
   默认频道不可删除，只能排序/隐藏；自定义频道可删除、重命名、排序。
   这一层只改内存数据，不持久化；真实产品里由 Rust Core 写 channel 表。 */

let channelManagerOpen = false;
let channelRuleSelected = null;
const CHANNEL_KIND_LABEL = { all: '全部媒体', movie: '电影', series: '剧集', documentary: '纪录片', anime: '动漫', variety: '综艺', other: '其他' };

function channelRuleCollectionId(ch) { return 'c_' + ch.id + '_rule'; }
function ensureChannelRuleContent(ch, kind = ch.scope?.kind || 'all') {
  if (!ch || ch.kind !== 'custom') return;
  const ruleKind = CHANNEL_KIND_LABEL[kind] ? kind : 'all';
  ch.scope = { ...(ch.scope || {}), kind: ruleKind === 'all' ? null : ruleKind };
  const sectionId = 's_' + ch.id + '_main';
  let section = SECTIONS.find((s) => s.id === sectionId);
  if (!section) { section = { id: sectionId, channel: ch.id, name: '全部内容', kind: 'system', order: 1, visible: true }; SECTIONS.push(section); }
  const cid = channelRuleCollectionId(ch);
  let collection = COLLECTIONS.find((c) => c.id === cid);
  if (!collection) { collection = { id: cid, name: CHANNEL_KIND_LABEL[ruleKind] + ' · 自动整理', subtitle: '由频道规则自动更新', type: 'list', source: 'rule', layout: 'rail', visible: true, filter: ruleKind === 'all' ? {} : { kind: ruleKind }, section: sectionId }; COLLECTIONS.push(collection); }
  collection.filter = ruleKind === 'all' ? {} : { kind: ruleKind }; collection.name = CHANNEL_KIND_LABEL[ruleKind] + ' · 自动整理'; collection.section = sectionId;
  ch.collections = Array.from(new Set([...(ch.collections || []), cid]));
  const matches = WORKS.filter((w) => matchFilter(w, collection.filter));
  ch.hero = matches.slice(0, 5).map((w) => w.id);
  return { collection, section, count: matches.length };
}
function renderChannelRuleEditor() {
  const select = $('#channelRuleSelect'), kind = $('#channelRuleKind'), hint = $('#channelRuleHint'); if (!select || !kind) return;
  const custom = MOCK.visibleChannels().filter((ch) => ch.kind === 'custom');
  select.innerHTML = custom.length ? custom.map((ch) => `<option value="${detailSafeText(ch.id)}">${detailSafeText(ch.name)}</option>`).join('') : '<option value="">暂无自定义频道</option>';
  if (!custom.length) { select.disabled = kind.disabled = $('#channelRuleApply').disabled = true; if (hint) hint.textContent = '先创建一个自定义频道'; return; }
  select.disabled = kind.disabled = $('#channelRuleApply').disabled = false;
  channelRuleSelected = custom.some((c) => c.id === channelRuleSelected) ? channelRuleSelected : custom[0].id; select.value = channelRuleSelected;
  const ch = MOCK.channel(channelRuleSelected), current = ch?.scope?.kind || 'all'; kind.value = CHANNEL_KIND_LABEL[current] ? current : 'all';
  if (hint) hint.textContent = ch ? `当前规则：${CHANNEL_KIND_LABEL[current] || '全部媒体'} · ${MOCK.scopeWorks(ch.id).length} 部作品` : '';
}

function syncChannelManagerHint() {
  const hint = $('#channelHint');
  if (hint) hint.textContent = channelManagerOpen ? '收起 ‹' : '展开 ›';
}

function setChannelManagerOpen(open) {
  const panel = $('#channelPanel');
  const card = $('#channelManageCard');
  if (!panel) return;
  channelManagerOpen = open;
  panel.hidden = !open;
  if (card) card.setAttribute('aria-expanded', String(open));
  syncChannelManagerHint();
  if (open) renderChannelManager();
}

function renderChannelManager() {
  const box = $('#channelList');
  if (!box) return;
  const list = MOCK.visibleChannels();
  box.innerHTML = '';

  list.forEach((ch, idx) => {
    const row = document.createElement('div');
    row.className = 'channel-row';
    row.draggable = true;
    row.dataset.id = ch.id;
    row.dataset.index = String(idx);
    const canDel = ch.kind === 'custom';
    const canEdit = ch.kind === 'custom';

    row.innerHTML = `
      <button class="channel-del${canDel ? '' : ' is-disabled'}" aria-label="${canDel ? '删除' : '默认频道不可删除'}">−</button>
      <span class="channel-name"${canEdit ? ' contenteditable="true" spellcheck="false"' : ''}>${ch.name}</span>
      <span class="channel-kind">${ch.kind === 'system' ? '默认' : '自定义'}</span>
      <span class="channel-handle" aria-label="拖动排序" title="拖动排序">≡</span>
    `;

    const delBtn = row.querySelector('.channel-del');
    if (canDel) {
      delBtn.addEventListener('click', () => deleteChannel(ch.id));
    }

    const nameEl = row.querySelector('.channel-name');
    if (canEdit) {
      nameEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); nameEl.blur(); }
      });
      nameEl.addEventListener('blur', () => {
        const next = nameEl.textContent.trim();
        if (next && next !== ch.name) renameChannel(ch.id, next);
        else nameEl.textContent = ch.name;
      });
    }

    row.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', String(idx));
      row.classList.add('is-drag');
    });
    row.addEventListener('dragend', () => row.classList.remove('is-drag'));
    row.addEventListener('dragover', (e) => {
      e.preventDefault();
      row.classList.add('is-over');
    });
    row.addEventListener('dragleave', () => row.classList.remove('is-over'));
    row.addEventListener('drop', (e) => {
      e.preventDefault();
      row.classList.remove('is-over');
      const from = Number(e.dataTransfer.getData('text/plain'));
      if (!Number.isNaN(from)) reorderChannels(from, idx);
    });

    box.appendChild(row);
  });
  renderChannelRuleEditor();
}

function reorderChannels(from, to) {
  const arr = MOCK.CHANNELS;
  if (from < 0 || from >= arr.length || to < 0 || to >= arr.length || from === to) return;
  const [moved] = arr.splice(from, 1);
  arr.splice(to, 0, moved);
  arr.forEach((c, i) => { c.order = i + 1; });
  buildNav();
  renderChannelManager();
  toast('已调整频道排序');
}

function renameChannel(id, name) {
  const ch = MOCK.channel(id);
  if (!ch || ch.kind !== 'custom' || ch.name === name) return;
  ch.name = name;
  ch.allLabel = '所有' + name;
  ch.moreLabel = '查看全部' + name;
  buildNav();
  renderChannelManager();
  if (state.view === id) {
    $$('.nav-link').forEach((a) => a.classList.toggle('is-active', a.dataset.view === id));
  }
  toast('已重命名为「' + name + '」');
}

function deleteChannel(id) {
  const arr = MOCK.CHANNELS;
  const idx = arr.findIndex((c) => c.id === id);
  if (idx < 0 || arr[idx].kind !== 'custom') return;
  const name = arr[idx].name;
  arr.splice(idx, 1);
  arr.forEach((c, i) => { c.order = i + 1; });
  /* Section 归属频道、不跨频道复用 → 频道删了，它的栏目一起走 */
  for (let i = MOCK.SECTIONS.length - 1; i >= 0; i--) {
    if (MOCK.SECTIONS[i].channel === id) MOCK.SECTIONS.splice(i, 1);
  }
  if (secMgrChan === id) { secMgrChan = null; secPick = null; }
  buildNav();
  renderChannelManager();
  if (sectionManagerOpen) renderSectionManager();
  if (state.view === id) setView('home');
  toast('已删除「' + name + '」');
}

function addChannel(name) {
  const arr = MOCK.CHANNELS;
  const raw = name.trim();
  if (!raw) return;
  const base = raw.replace(/\s+/g, '-').replace(/[^\w\u4e00-\u9fa5-]/g, '').toLowerCase() || 'custom';
  let id = base;
  let n = 1; while (arr.some((c) => c.id === id)) { id = base + '-' + n; n++; }
  const order = Math.max(0, ...arr.map((c) => c.order || 0)) + 1;
  const channel = {
    id, name: raw, kind: 'custom', order, visible: true,
    theme: 'neutral', atmosphere: { lead: null }, allLabel: '所有' + raw,
    scope: { kind: null }, moreLabel: '查看全部' + raw,
    hero: [], collections: [],
  };
  arr.push(channel);
  /* 在真实 UI_DATA 快照存在时，管理层仍需同步原型导航数据；两处引用同一对象，
     这样新频道会立即出现在一级导航，直到下一次真实快照刷新。 */
  if (typeof UIDATA !== 'undefined' && UIDATA && !CHANNELS.includes(channel)) CHANNELS.push(channel);
  ensureChannelRuleContent(channel, 'all');
  channelRuleSelected = channel.id;
  buildNav();
  renderChannelManager();
  toast('已添加「' + raw + '」');
}

function bindChannelManager() {
  const addBtn = $('#channelAddBtn');
  const input = $('#channelAddInput');
  if (!addBtn || !input) return;
  addBtn.addEventListener('click', () => {
    addChannel(input.value);
    input.value = '';
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      addChannel(input.value);
      input.value = '';
    }
  });
  $('#channelRuleSelect')?.addEventListener('change', (e) => { channelRuleSelected = e.target.value; renderChannelRuleEditor(); });
  $('#channelRuleApply')?.addEventListener('click', () => {
    const ch = MOCK.channel($('#channelRuleSelect')?.value || channelRuleSelected); if (!ch) return;
    const result = ensureChannelRuleContent(ch, $('#channelRuleKind')?.value || 'all'); channelRuleSelected = ch.id;
    renderChannelManager(); refreshManagedChannelView(); toast(`已设置「${ch.name}」规则：${CHANNEL_KIND_LABEL[$('#channelRuleKind')?.value || 'all']} · ${result?.count || 0} 部作品`);
  });
}

/* ---------------- 栏目管理（设置浮层） ----------------
   ADR-0005：Channel → Section → Collection → Work。
   Section **只负责频道内的展示分组**：有名字、有顺序、可隐藏、可自定义，不持有作品。
     system 栏目：不可删除、不可重命名，可隐藏 / 排序（与 system 频道同一套规则）
     custom 栏目：可创建 / 重命名 / 删除 / 排序
   删栏目**不删合集** → 移入未归类（D-013）。首页不接入该体系。
   与频道管理同一手法：只改内存数据，不持久化；真实产品里由 Rust Core 写 section 表。 */

let sectionManagerOpen = false;
let secMgrChan = null;      // 当前管理的频道 id
const secExpand = {};       // sectionId -> 是否展开段内合集
let secPick = null;         // 正在挑选合集的目标：sectionId | '@'+collectionId | null

function syncSectionManagerHint() {
  const hint = $('#sectionHint');
  if (hint) hint.textContent = sectionManagerOpen ? '收起 ‹' : '展开 ›';
}

function setSectionManagerOpen(open) {
  const panel = $('#sectionPanel');
  const card = $('#sectionManageCard');
  if (!panel) return;
  sectionManagerOpen = open;
  panel.hidden = !open;
  if (card) card.setAttribute('aria-expanded', String(open));
  syncSectionManagerHint();
  if (open) {
    if (!secMgrChan || !MOCK.channel(secMgrChan)) {
      const first = MOCK.visibleChannels()[0];
      secMgrChan = first ? first.id : null;
    }
    renderSectionManager();
  }
}

/* 改完立刻让大厅跟着变：管理的粒度必须等于渲染的粒度（所见即所得） */
function refreshManagedChannelView() {
  if (settingsReturn?.mode === 'channel' && state.view === secMgrChan) {
    settingsReturn.refreshChannel = true;
    return;
  }
  if (state.mode === 'channel' && state.view === secMgrChan) setView(secMgrChan);
}

function renderSectionManager() {
  renderSectionChanSeg();
  renderSectionList();
  renderSectionUncat();
}

/* 频道切换：一行小胶囊，跟「影院调校」里的分段控件同一视觉语言 */
function renderSectionChanSeg() {
  const box = $('#sectionChanSeg');
  if (!box) return;
  box.innerHTML = '';
  MOCK.visibleChannels().forEach((ch) => {
    const b = document.createElement('button');
    b.className = 'sec-chan' + (ch.id === secMgrChan ? ' is-on' : '');
    b.textContent = ch.name;
    b.addEventListener('click', () => { secMgrChan = ch.id; secPick = null; renderSectionManager(); });
    box.appendChild(b);
  });
}

/* 可加入某个栏目的合集：本频道内、且当前不在该栏目里的（含未归类） */
function sectionCandidates(ch, secId) {
  return (ch.collections || [])
    .map((id) => MOCK.collection(id))
    .filter((c) => c && c.section !== secId);
}
function addSectionRule(secId, kind) {
  const sec = MOCK.section(secId), ch = sec ? MOCK.channel(sec.channel) : null; if (!sec || !ch) return;
  const ruleKind = CHANNEL_KIND_LABEL[kind] ? kind : 'all';
  const cid = `c_${ch.id}_${sec.id}_${ruleKind}`;
  let collection = COLLECTIONS.find((c) => c.id === cid);
  if (!collection) {
    collection = { id: cid, name: `${CHANNEL_KIND_LABEL[ruleKind]} · ${sec.name}`, subtitle: '由栏目规则自动更新', type: 'list', source: 'rule', layout: 'rail', visible: true, filter: ruleKind === 'all' ? {} : { kind: ruleKind }, section: sec.id };
    COLLECTIONS.push(collection);
  }
  collection.filter = ruleKind === 'all' ? {} : { kind: ruleKind }; collection.section = sec.id; collection.name = `${CHANNEL_KIND_LABEL[ruleKind]} · ${sec.name}`;
  ch.collections = Array.from(new Set([...(ch.collections || []), cid]));
  secExpand[secId] = true; renderSectionManager(); refreshManagedChannelView();
  toast(`已将${CHANNEL_KIND_LABEL[ruleKind]}加入「${sec.name}」`);
}

function renderSectionList() {
  const box = $('#sectionList');
  if (!box) return;
  box.innerHTML = '';
  const ch = MOCK.channel(secMgrChan);
  if (!ch) return;
  const groups = MOCK.sectionGroups(ch);
  const secs = MOCK.sectionsOfChannel(ch);

  if (!secs.length) {
    const empty = document.createElement('p');
    empty.className = 'sec-empty';
    empty.textContent = '这个频道还没有栏目。新建频道默认为空（Q-n）—— 先建栏目，再把合集挂进去。';
    box.appendChild(empty);
    return;
  }

  secs.forEach((sec, idx) => {
    const canDel = sec.kind === 'custom';
    const canEdit = sec.kind === 'custom';
    const g = groups.find((x) => x.section.id === sec.id);
    const items = g ? g.collections : [];
    const hidden = sec.visible === false;

    const row = document.createElement('div');
    row.className = 'channel-row' + (hidden ? ' is-off-sec' : '');
    row.draggable = true;
    row.dataset.id = sec.id;
    row.innerHTML = `
      <button class="channel-del${canDel ? '' : ' is-disabled'}" aria-label="${canDel ? '删除栏目' : '默认栏目不可删除'}">−</button>
      <span class="channel-name" contenteditable="${canEdit}" spellcheck="false">${sec.name}</span>
      <span class="channel-kind">${sec.kind === 'system' ? '默认' : '自定义'}</span>
      <span class="sec-count">${items.length}</span>
      <button class="sec-eye${hidden ? ' is-off' : ''}" aria-label="${hidden ? '显示' : '隐藏'}">${hidden ? '◌' : '◉'}</button>
      <button class="sec-caret${secExpand[sec.id] ? ' is-open' : ''}" aria-label="段内合集">›</button>
      <span class="channel-handle" title="拖动排序">≡</span>
    `;

    if (canDel) row.querySelector('.channel-del').addEventListener('click', () => deleteSection(sec.id));

    const nameEl = row.querySelector('.channel-name');
    if (canEdit) {
      nameEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nameEl.blur(); } });
      nameEl.addEventListener('blur', () => {
        const next = nameEl.textContent.trim();
        if (next && next !== sec.name) renameSection(sec.id, next);
        else nameEl.textContent = sec.name;
      });
    }

    row.querySelector('.sec-eye').addEventListener('click', () => toggleSectionVisible(sec.id));
    row.querySelector('.sec-caret').addEventListener('click', () => {
      secExpand[sec.id] = !secExpand[sec.id];
      if (!secExpand[sec.id] && secPick === sec.id) secPick = null;
      renderSectionList();
    });

    row.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', String(idx));
      row.classList.add('is-drag');
    });
    row.addEventListener('dragend', () => row.classList.remove('is-drag'));
    row.addEventListener('dragover', (e) => { e.preventDefault(); row.classList.add('is-over'); });
    row.addEventListener('dragleave', () => row.classList.remove('is-over'));
    row.addEventListener('drop', (e) => {
      e.preventDefault();
      row.classList.remove('is-over');
      const from = Number(e.dataTransfer.getData('text/plain'));
      if (!Number.isNaN(from)) reorderSections(from, idx);
    });

    box.appendChild(row);

    /* --- 展开：段内合集 + 移出 + 添加 --- */
    if (!secExpand[sec.id]) return;
    const body = document.createElement('div');
    body.className = 'sec-colls';

    if (!items.length) {
      const none = document.createElement('div');
      none.className = 'sec-coll is-none';
      none.textContent = '这个栏目还没有合集';
      body.appendChild(none);
    }
    items.forEach((c) => {
      const line = document.createElement('div');
      line.className = 'sec-coll';
      const nm = document.createElement('span');
      nm.className = 'sec-coll-name';
      nm.textContent = c.name;
      const x = document.createElement('button');
      x.className = 'sec-coll-x';
      x.textContent = '×';
      x.setAttribute('aria-label', '移出栏目');
      x.addEventListener('click', () => setCollectionSection(c.id, null));
      line.appendChild(nm); line.appendChild(x);
      body.appendChild(line);
    });

    const addBtn = document.createElement('button');
    addBtn.className = 'sec-coll-add';
    addBtn.textContent = '＋ 添加合集';
    addBtn.addEventListener('click', () => {
      secPick = secPick === sec.id ? null : sec.id;
      renderSectionList();
    });
    body.appendChild(addBtn);

    const rule = document.createElement('div');
    rule.className = 'sec-rule-add';
    rule.innerHTML = '<span>按规则加入内容</span><select aria-label="栏目内容类型"><option value="all">全部媒体</option><option value="movie">电影</option><option value="series">剧集</option><option value="documentary">纪录片</option><option value="anime">动漫</option><option value="variety">综艺</option><option value="other">其他</option></select><button type="button">应用</button>';
    rule.querySelector('button').addEventListener('click', () => addSectionRule(sec.id, rule.querySelector('select').value));
    body.appendChild(rule);

    if (secPick === sec.id) {
      const cand = sectionCandidates(ch, sec.id);
      const pick = document.createElement('div');
      pick.className = 'sec-pick';
      if (!cand.length) {
        const none = document.createElement('div');
        none.className = 'sec-coll is-none';
        none.textContent = '没有可添加的合集';
        pick.appendChild(none);
      }
      cand.forEach((c) => {
        const b = document.createElement('button');
        b.className = 'sec-pick-item';
        b.textContent = c.name + (c.section ? '' : ' · 未归类');
        b.addEventListener('click', () => setCollectionSection(c.id, sec.id));
        pick.appendChild(b);
      });
      body.appendChild(pick);
    }
    box.appendChild(body);
  });
}

/* 未归类区：**管理页面可见 / 用户大厅不可见**（D-013）。
   用途是迁移保护 + 整理，不是给用户看的一种"分类"。 */
function renderSectionUncat() {
  const wrap = $('#sectionUncat');
  const box = $('#sectionUncatList');
  if (!wrap || !box) return;
  const ch = MOCK.channel(secMgrChan);
  const list = ch ? MOCK.uncategorizedOf(ch) : [];
  wrap.hidden = !list.length;
  box.innerHTML = '';

  list.forEach((c) => {
    const line = document.createElement('div');
    line.className = 'sec-coll';
    const nm = document.createElement('span');
    nm.className = 'sec-coll-name';
    nm.textContent = c.name;
    const btn = document.createElement('button');
    btn.className = 'sec-coll-add';
    btn.textContent = '移入栏目…';
    btn.addEventListener('click', () => {
      secPick = secPick === ('@' + c.id) ? null : ('@' + c.id);
      renderSectionUncat();
    });
    line.appendChild(nm); line.appendChild(btn);
    box.appendChild(line);

    if (secPick === '@' + c.id) {
      const pick = document.createElement('div');
      pick.className = 'sec-pick';
      MOCK.sectionsOfChannel(ch).forEach((s) => {
        const b = document.createElement('button');
        b.className = 'sec-pick-item';
        b.textContent = s.name;
        b.addEventListener('click', () => setCollectionSection(c.id, s.id));
        pick.appendChild(b);
      });
      box.appendChild(pick);
    }
  });
}

/* ---- 改写在下面：只改内存数据，改完重渲染面板 + 大厅 ---- */

function setCollectionSection(cid, sid) {
  const c = MOCK.collection(cid);
  if (!c) return;
  c.section = sid || null;
  secPick = null;
  renderSectionManager();
  refreshManagedChannelView();
  const sec = sid ? MOCK.section(sid) : null;
  toast(sec ? `「${c.name}」已移入「${sec.name}」` : `「${c.name}」已移入未归类`);
}

function addSection(name) {
  const ch = MOCK.channel(secMgrChan);
  const raw = (name || '').trim();
  if (!ch || !raw) return;
  const id = 'sec_' + ch.id + '_' + Math.random().toString(36).slice(2, 7);
  const order = Math.max(0, ...MOCK.sectionsOfChannel(ch).map((s) => s.order || 0)) + 1;
  MOCK.SECTIONS.push({ id, channel: ch.id, name: raw, kind: 'custom', order, visible: true });
  secExpand[id] = true;
  renderSectionManager();
  refreshManagedChannelView();
  toast('已添加栏目「' + raw + '」');
}

function renameSection(id, name) {
  const sec = MOCK.section(id);
  if (!sec || sec.kind !== 'custom' || sec.name === name) return;
  sec.name = name;
  renderSectionManager();
  refreshManagedChannelView();
  toast('已重命名为「' + name + '」');
}

function toggleSectionVisible(id) {
  const sec = MOCK.section(id);
  if (!sec) return;
  sec.visible = sec.visible === false;   // undefined → false（隐藏）
  renderSectionManager();
  refreshManagedChannelView();
  toast(sec.visible ? `「${sec.name}」已显示` : `「${sec.name}」已隐藏 · 大厅不再渲染`);
}

function deleteSection(id) {
  const sec = MOCK.section(id);
  if (!sec || sec.kind !== 'custom') return;
  const ch = MOCK.channel(sec.channel);
  const g = ch ? MOCK.sectionGroups(ch).find((x) => x.section.id === id) : null;
  /* ★ 删栏目**不删合集**：移入未归类（D-013）。
     用户只是调整布局，不该顺手丢掉内容。 */
  (g ? g.collections : []).forEach((c) => { c.section = null; });
  MOCK.SECTIONS.splice(MOCK.SECTIONS.indexOf(sec), 1);
  delete secExpand[id];
  if (secPick === id) secPick = null;
  renderSectionManager();
  refreshManagedChannelView();
  const n = g ? g.collections.length : 0;
  toast(n ? `已删除「${sec.name}」· ${n} 条合集移入未归类` : `已删除「${sec.name}」`);
}

function reorderSections(from, to) {
  const ch = MOCK.channel(secMgrChan);
  if (!ch) return;
  const arr = MOCK.sectionsOfChannel(ch);   // 元素是 MOCK.SECTIONS 里的引用，写 order 即持久化
  if (from < 0 || from >= arr.length || to < 0 || to >= arr.length || from === to) return;
  const [moved] = arr.splice(from, 1);
  arr.splice(to, 0, moved);
  arr.forEach((s, i) => { s.order = i + 1; });
  renderSectionManager();
  refreshManagedChannelView();
  toast('已调整栏目排序');
}

function bindSectionManager() {
  const addBtn = $('#sectionAddBtn');
  const input = $('#sectionAddInput');
  if (!addBtn || !input) return;
  addBtn.addEventListener('click', () => { addSection(input.value); input.value = ''; });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { addSection(input.value); input.value = ''; }
  });
}

// Settings are a secondary page. Preserve the cinema view and its scroll position.
let settingsReturn = null;

function closeUserMenu(restoreFocus = false) {
  $('#userMenu').hidden = true;
  $('#avatarBtn').setAttribute('aria-expanded', 'false');
  if (restoreFocus) $('#avatarBtn').focus({ preventScroll: true });
}

function cleanupSettingsPanels() {
  closeMediaPanel();
  setDebugOpen(false);
  setChannelManagerOpen(false);
  setSectionManagerOpen(false);
}

function selectSettingsCategory(category) {
  if (!$('[data-settings-panel="' + category + '"]')) return;
  cleanupSettingsPanels();
  $$('[data-settings-panel]').forEach((panel) => { panel.hidden = panel.dataset.settingsPanel !== category; });
  $$('[data-settings-category]').forEach((button) => {
    if (button.dataset.settingsCategory === category) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function openSettings(category = 'cinema') {
  leaveOtherSecondaryPages('settings');
  closeUserMenu();
  if (!settingsReturn) settingsReturn = { mode: state.mode, y: window.scrollY, isList: document.body.classList.contains('is-list') };
  state.mode = 'settings'; queueMicrotask(lumoraNavigationChanged);
  $('#main').hidden = true;
  $('#settingsPage').hidden = false;
  document.body.classList.add('is-settings', 'is-list');
  stopRotate();
  stopChanRotate();
  disarmIdle();
  selectSettingsCategory(category);
  updateScrollState();
  $('#settingsTitle').focus({ preventScroll: true });
}

function leaveSettings(restore = true) {
  closeUserMenu();
  if (!settingsReturn) return;
  const previous = settingsReturn;
  settingsReturn = null;
  cleanupSettingsPanels();
  $('#settingsPage').hidden = true;
  $('#main').hidden = false;
  document.body.classList.remove('is-settings');
  document.body.classList.toggle('is-list', previous.isList);
  state.mode = previous.mode; queueMicrotask(lumoraNavigationChanged);
  if (restore) {
    if (previous.refreshMetadata) {
      if (previous.mode === 'home') { renderHome(); showHero(state.heroIdx); }
      else if (previous.mode === 'library') renderGrid(state.view, state.libraryCollection);
      else if (previous.mode === 'channel') renderChannel(state.view);
    }
    if (previous.refreshChannel) renderChannel(state.view);
    window.scrollTo({ top: previous.y, behavior: 'auto' });
    updateScrollState();
    armIdle();
    $('#avatarBtn').focus({ preventScroll: true });
  }
}

/* 二级页互斥：切换入口先完整退出其他页，再保存新页的影院返回位置。 */
function leaveOtherSecondaryPages(target) {
  if (target !== 'settings') leaveSettings(true);
  if (target !== 'messages') leaveMessages(true);
  if (target !== 'profile') leaveProfile(true);
  if (target !== 'personal') leavePersonal(true);
}

/* ---------------- 用户资料与消息二级页 ---------------- */
let profileReturn = null;
let messagesReturn = null;
const PROFILE_STORE_KEY = 'lumora.profile.v1';
const MESSAGE_STORE_KEY = 'lumora.messages.v1';

function readLocalJson(key, fallback) {
  try { const value = JSON.parse(localStorage.getItem(key) || ''); return value ?? fallback; } catch (_) { return fallback; }
}
function writeLocalJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* local-only preference */ }
}
function profileData() {
  const p = readLocalJson(PROFILE_STORE_KEY, {});
  return { name: String(p.name || 'Viewer').slice(0, 40), cinema: String(p.cinema || '私人影院').slice(0, 60) };
}
function updateProfileChrome() {
  const p = profileData();
  const initial = (p.name.trim()[0] || 'D').toUpperCase();
  document.querySelectorAll('#avatarBtn,.user-info .avatar,#profileAvatar').forEach((el) => { el.textContent = initial; });
  const info = document.querySelector('.user-info');
  if (info) { const b = info.querySelector('b'); const small = info.querySelector('p'); if (b) b.textContent = p.name; if (small) small.textContent = p.cinema; }
  const greeting = $('#profileGreeting'); if (greeting) greeting.textContent = p.name;
}
function leaveProfile(restore = true) {
  if (!profileReturn) return;
  const previous = profileReturn; profileReturn = null;
  $('#profilePage').hidden = true; $('#main').hidden = false;
  document.body.classList.remove('is-profile'); document.body.classList.toggle('is-list', previous.isList);
  state.mode = previous.mode; queueMicrotask(lumoraNavigationChanged);
  if (restore) { window.scrollTo({ top: previous.y, behavior: 'auto' }); updateScrollState(); armIdle(); $('#avatarBtn').focus({ preventScroll: true }); }
}
async function openProfile() {
  leaveOtherSecondaryPages('profile'); closeUserMenu();
  if (!profileReturn) profileReturn = { mode: state.mode, y: window.scrollY, isList: document.body.classList.contains('is-list') };
  state.mode = 'profile'; queueMicrotask(lumoraNavigationChanged); stopRotate(); stopChanRotate(); disarmIdle();
  document.querySelector('#main').hidden = true; document.querySelector('#profilePage').hidden = false;
  document.body.classList.add('is-profile', 'is-list');
  const page = $('#profilePage'), p = profileData(), form = $('#profileForm');
  form.elements.name.value = p.name; form.elements.cinema.value = p.cinema; updateProfileChrome();
  try {
    const data = await personalRequest({ action: 'list' }); $('#profileAlbumCount').textContent = String(data.albums?.length || 0);
  } catch (_) { $('#profileAlbumCount').textContent = '—'; }
  try {
    const data = await personalRequest({ action: 'history', offset: 0, limit: 1 }); $('#profileHistoryCount').textContent = String(data.total ?? data.entries?.length ?? 0);
  } catch (_) { $('#profileHistoryCount').textContent = '—'; }
  window.scrollTo({ top: 0, behavior: 'auto' }); updateScrollState(); $('#profileTitle').focus({ preventScroll: true });
}
function seedMessages() {
  const existing = readLocalJson(MESSAGE_STORE_KEY, null);
  if (Array.isArray(existing)) return existing;
  const initial = [
    { id: 'welcome', title: '欢迎来到 Lumora', body: '你的私人影院已经准备好，试试创建一个专辑或频道。', time: Date.now() - 3600000, read: false },
    { id: 'library-tip', title: '媒体库小提示', body: '扫描本地文件夹后，影片会自动出现在对应频道。', time: Date.now() - 86400000, read: true },
  ]; writeLocalJson(MESSAGE_STORE_KEY, initial); return initial;
}
function syncMessageBadge() {
  const list = seedMessages(), unread = list.filter((m) => !m.read).length, badge = $('#messageUnread');
  if (!badge) return; badge.hidden = unread === 0; badge.textContent = unread > 99 ? '99+' : String(unread);
}
function renderMessages() {
  const list = seedMessages(), box = $('#messageList'); if (!box) return;
  const unread = list.filter((m) => !m.read).length; $('#messagesSummary').textContent = unread ? `${unread} 条未读` : '全部已读';
  box.innerHTML = '';
  if (!list.length) { box.innerHTML = personalEmpty('暂时没有消息', '片库动态和影院提示会显示在这里。'); return; }
  list.sort((a, b) => b.time - a.time).forEach((m) => {
    const row = document.createElement('article'); row.className = 'message-item' + (m.read ? '' : ' is-unread');
    row.innerHTML = `<span class="message-dot" aria-hidden="true"></span><div><h2>${detailSafeText(m.title)}</h2><p>${detailSafeText(m.body)}</p><time>${new Date(m.time).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</time></div><button class="personal-text-button message-read" type="button">${m.read ? '已读' : '标为已读'}</button>`;
    row.querySelector('.message-read').onclick = () => { m.read = true; writeLocalJson(MESSAGE_STORE_KEY, list); renderMessages(); syncMessageBadge(); };
    box.appendChild(row);
  });
}
function leaveMessages(restore = true) {
  if (!messagesReturn) return; const previous = messagesReturn; messagesReturn = null;
  $('#messagesPage').hidden = true; $('#main').hidden = false; document.body.classList.remove('is-messages'); document.body.classList.toggle('is-list', previous.isList); state.mode = previous.mode; queueMicrotask(lumoraNavigationChanged);
  if (restore) { window.scrollTo({ top: previous.y, behavior: 'auto' }); updateScrollState(); armIdle(); $('#messageBtn').focus({ preventScroll: true }); }
}
function openMessages() {
  leaveOtherSecondaryPages('messages'); closeUserMenu();
  if (!messagesReturn) messagesReturn = { mode: state.mode, y: window.scrollY, isList: document.body.classList.contains('is-list') };
  state.mode = 'messages'; queueMicrotask(lumoraNavigationChanged); stopRotate(); stopChanRotate(); disarmIdle(); $('#main').hidden = true; $('#messagesPage').hidden = false; document.body.classList.add('is-messages', 'is-list');
  renderMessages(); syncMessageBadge(); window.scrollTo({ top: 0, behavior: 'auto' }); updateScrollState(); $('#messagesTitle').focus({ preventScroll: true });
}
function bindProfileAndMessages() {
  updateProfileChrome(); syncMessageBadge();
  $('#profileBack').addEventListener('click', () => leaveProfile());
  $('#profileForm').addEventListener('submit', (e) => { e.preventDefault(); const form = e.currentTarget; writeLocalJson(PROFILE_STORE_KEY, { name: form.elements.name.value.trim() || 'Viewer', cinema: form.elements.cinema.value.trim() || '私人影院' }); updateProfileChrome(); $('.profile-status').textContent = '已保存'; setTimeout(() => { if ($('.profile-status')) $('.profile-status').textContent = ''; }, 1800); });
  $('#messagesBack').addEventListener('click', () => leaveMessages());
  $('#messagesReadAll').addEventListener('click', () => { const list = seedMessages().map((m) => ({ ...m, read: true })); writeLocalJson(MESSAGE_STORE_KEY, list); renderMessages(); syncMessageBadge(); });
  $('#messageBtn').addEventListener('click', openMessages);
}

function bindSettings() {
  const pop = $('#settingsPage');
  const menu = $('#userMenu');
  const btn = $('#avatarBtn');
  bindUpdater();

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = menu.hidden;
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    disarmIdle();
    if (open) menu.querySelector('button').focus();
    else armIdle();
  });
  document.addEventListener('click', (e) => {
    if (!menu.hidden && !menu.contains(e.target) && !btn.contains(e.target)) closeUserMenu();
  });
  menu.addEventListener('keydown', (e) => {
    if (e.target.matches('.user-profile-link') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openProfile(); return; }
    const items = [...menu.querySelectorAll('button')];
    const index = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[(index + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
    }
  });
  menu.addEventListener('focusout', () => {
    // Let focus settle before checking whether keyboard navigation left the menu.
    setTimeout(() => {
      if (!menu.hidden && !menu.contains(document.activeElement) && document.activeElement !== btn) closeUserMenu();
    }, 0);
  });
  menu.addEventListener('click', (e) => {
    const action = e.target.closest('[data-user-action]')?.dataset.userAction;
    if (!action) return;
    closeUserMenu(true);
    if (action === 'profile') { openProfile(); return; }
    if (action === 'settings' || action === 'about') {
      openSettings(action === 'about' ? 'system' : 'cinema');
      if (action === 'about') $('#settingsAbout').focus({ preventScroll: true });
      return;
    }
    if (action === 'albums') { openPersonal('albums'); return; }
    if (action === 'history') { openPersonal('history'); return; }

  });
  $('#settingsBack').addEventListener('click', () => leaveSettings());
  pop.addEventListener('click', (e) => {
    const category = e.target.closest('[data-settings-category]');
    if (category) { selectSettingsCategory(category.dataset.settingsCategory); return; }
    const toggle = e.target.closest('[data-toggle]');
    if (toggle) {
      const key = toggle.dataset.toggle;
      state[key] = !state[key];
      syncCinemaControls();
      saveCinemaPreferences();
      if (key === 'autoRotate') { stopRotate(); stopChanRotate(); updateScrollState(); }
      if (key === 'kenBurns') applyMotion();
      if (key === 'depth') applyDepth();
      if (key === 'perfMode') updateScrollState();
      if (key === 'idleFade') armIdle();
      return;
    }
    const act = e.target.closest('[data-action]');
    if (act) {
      /* Debug 是唯一"就地展开"的项：读数就在卡片下面，不弹 toast、不关面板 */
      if (act.dataset.action === 'debug') {
        setDebugOpen($('#debugPanel').hidden);
        return;
      }
      /* 频道管理：同样就地展开 */
      if (act.dataset.action === 'channel-manage') {
        setChannelManagerOpen($('#channelPanel').hidden);
        return;
      }
      /* 栏目管理：频道内的展示分组（ADR-0005），与频道管理同一手法就地展开 */
      if (act.dataset.action === 'section-manage') {
        setSectionManagerOpen($('#sectionPanel').hidden);
        return;
      }
      /* 媒体入口（S-6 · ME-1）：数据源 / 扫描 由 toast() 改为就地展开媒体入库面板。
         ⛔ 早返回：不弹 toast、不关设置浮层（F-5）；⛔ player / scrape 不纳入 ⇒ 保持原占位 */
      if (act.dataset.action === 'source-webdav' || act.dataset.action === 'scan' || act.dataset.action === 'scrape') {
        toggleMediaPanel(act);
        return;
      }
    }
  });
}

let updaterRelease = null;
let updaterBusy = false;
let updaterChecking = false;
let updaterCancelRequested = false;
function updaterInvoke(cmd, args, options) {
  try { return window.LUMORA?.invokeSafe ? window.LUMORA.invokeSafe(cmd, args || {}, options) : Promise.reject(new Error('updater unavailable')); }
  catch (e) { return Promise.reject(e); }
}
async function updaterResult(cmd, args, options) {
  const result = await updaterInvoke(cmd, args, options);
  if (!result || result.ok !== true) {
    const detail = result?.error?.message || result?.error?.detail || '更新服务不可用';
    throw new Error(typeof detail === 'string' ? detail : JSON.stringify(detail));
  }
  return result.data;
}
function updaterSetMessage(text, error = false) {
  const el = document.querySelector('[data-updater-message]'); if (!el) return;
  el.textContent = text || ''; el.style.color = error ? '#ef9a9a' : '';
}
function updaterSafeDiagnostic(error) {
  const raw = typeof error === 'string' ? error : (error?.message || '更新服务不可用');
  return raw.replace(/(authorization|bearer|token|password|secret)\s*[:=]?[^\s,;]*/ig, '$1=…').slice(0, 240);
}
function updaterRenderRelease(info) {
  updaterRelease = info;
  const box = document.querySelector('[data-updater-release]'); if (!box) return;
  box.hidden = !info;
  if (info) {
    document.querySelector('[data-updater-title]').textContent = `Lumora ${info.version} 已发布`;
    document.querySelector('[data-updater-notes]').textContent = info.notes || '修复问题，并改善稳定性。';
    updaterSetMessage('');
  }
}
async function updaterCheck(silent = false) {
  if (updaterBusy || updaterChecking) return null;
  updaterChecking = true;
  const button = document.querySelector('[data-updater-check]'); if (button) button.disabled = true;
  updaterRenderRelease(null);
  if (!silent) updaterSetMessage('正在检查更新……');
  try {
    const info = await updaterResult('updater_check', {}, { timeoutMs: Infinity });
    updaterRenderRelease(info || null);
    if (!info && !silent) updaterSetMessage('当前已是最新版本。');
    return info;
  } catch (e) {
    const diagnostic = updaterSafeDiagnostic(e);
    try { console.warn('[Lumora updater]', diagnostic); } catch (_) {}
    if (!silent) updaterSetMessage(`暂时无法检查更新：${diagnostic}`, true);
    return null;
  }
  finally { updaterChecking = false; if (button && !updaterBusy) button.disabled = false; }
}
async function updaterInstall() {
  if (!updaterRelease || updaterBusy) return;
  updaterBusy = true;
  updaterCancelRequested = false;
  const checkButton = document.querySelector('[data-updater-check]'); if (checkButton) checkButton.disabled = true;
  const release = document.querySelector('[data-updater-release]'), progress = document.querySelector('[data-updater-progress]');
  release.hidden = true; progress.hidden = false;
  updaterSetMessage('');
  const status = document.querySelector('[data-updater-status]'), bar = document.querySelector('[data-updater-progress-bar]'), percent = document.querySelector('[data-updater-percent]');
  const poll = setInterval(async () => {
    try { const p = await updaterResult('updater_progress'); const pct = p.total ? Math.min(100, Math.round(p.downloaded * 100 / p.total)) : 0; bar.style.width = pct + '%'; percent.textContent = pct + '%'; status.textContent = p.state === 'installing' ? '正在安装更新……' : '正在下载更新……'; if (p.state === 'failed' || p.state === 'cancelled') { clearInterval(poll); progress.hidden = true; updaterBusy = false; if (checkButton) checkButton.disabled = false; updaterSetMessage(p.state === 'cancelled' ? '更新已取消。' : (p.error || '更新失败，当前版本保持不变。'), p.state !== 'cancelled'); } } catch (_) {}
  }, 250);
  /* 包体在 4 Mbps 下可下载约一分钟；桥接默认 15 秒超时会让 UI 假报失败，
     但 Rust 更新任务仍继续。安装命令必须等待其真实完成或启动安装器退出进程。 */
  try { await updaterResult('updater_install', {}, { timeoutMs: Infinity }); clearInterval(poll); }
  catch (e) {
    clearInterval(poll); progress.hidden = true;
    if (!updaterCancelRequested) updaterSetMessage('更新失败，当前版本保持不变。', true);
    updaterBusy = false;
    if (checkButton) checkButton.disabled = false;
  }
}
async function updaterCancel() {
  if (!updaterBusy) return;
  updaterCancelRequested = true;
  try { await updaterResult('updater_cancel', {}, { timeoutMs: 5000 }); document.querySelector('[data-updater-progress]')?.setAttribute('hidden', ''); updaterRelease = null; document.querySelector('[data-updater-release]')?.setAttribute('hidden', ''); updaterSetMessage('更新已取消。'); updaterBusy = false; const check = document.querySelector('[data-updater-check]'); if (check) check.disabled = false; }
  catch (_) { updaterCancelRequested = false; updaterSetMessage('暂时无法取消更新，请稍后重试。', true); }
}
function bindUpdater() {
  const check = document.querySelector('[data-updater-check]'); if (!check) return;
  check.addEventListener('click', () => updaterCheck(false));
  document.querySelector('[data-updater-install]')?.addEventListener('click', updaterInstall);
  document.querySelector('[data-updater-cancel]')?.addEventListener('click', updaterCancel);
  document.querySelector('[data-updater-later]')?.addEventListener('click', () => { updaterRenderRelease(null); updaterSetMessage(''); });
  const current = document.querySelector('[data-updater-current]');
  if (current) {
    current.textContent = '当前版本读取中……';
    updaterResult('updater_version').then((version) => {
      if (version) current.textContent = `当前版本 ${version}`;
    }).catch(() => { current.textContent = '当前版本'; });
  }
}

/* ---------------- 媒体入库面板（S-6 · ME-2 数据源 / 媒体库 就地展开） ----------------
 * 性质：在 `T-2` 宿主（`F-1`~`F-4`）之上接入 `ME-2` 内容 —— **媒体源 / 媒体库的新建与列表**。
 * 允许的 IPC（`F-7` 中属 `ME-2` 的子集 · 一律经 `window.LUMORA.invokeSafe`，对齐 `app.js:256-268`）：
 *   `source_list` · `source_create` · `library_list` · `library_create` ·
 *   `library_update`（★ 仅 `{ enabled: false }` —— ★★ 禁用代替删除，`R-3.8`）
 * ★ **`T-4` 追加（2026-10-02）**：`scan` 卡片接入 **`ME-3` 扫描触发 ＋ `ME-3-ext` 媒体桥接**：
 *   `library_scan` · `media_bridge` —— ★ **本阶段新增调用仅此两条**（其余仍属 `ME-2` 的 `F-7` 子集）；
 *   ⛔ **`media_bridge` 不传 `dryRun`**；⛔ 两条命令均**不传 `fingerprint` / `match`**（`V-4.1` / `V-4.2`）。
 * ⛔ 全程**零 delete 调用点**；⛔ 不扩展 `library_update` 语义（恒仅 `{ enabled:false }`）；⛔ 不接 `UI_DATA`。
 * ⛔ 零 UI 数据面写入 ／ ⛔ 不扩公开查询面（`unwrap` 之外） ／ ⛔ 不改 `index.html` / `styles.css` ／ ⛔ 不建 webdav 源（`E-1`）。
 */

/* 模块级单例（F-2 · 对齐 app.js:90-91 `playFeedbackEl` / `playFeedbackTimer` 手法）：
   · 同一时刻至多一个面板元素 → `mediaPanelEl` 单例（⛔ 不重复插入）
   · 同一时刻至多一个生命周期守卫 → `mediaPanelTimer` 单例 */
let mediaPanelEl = null;     // 媒体入库面板元素单例
let mediaPanelTimer = null;  // 面板生命周期守卫定时器单例
let mediaLoadTimer = null;   // `MP-5`：`LOADING` 兜底超时定时器单例（⛔ 与守卫定时器分离）

/* 触发卡标题（与 index.html:134 / :143 占位卡一致；⛔ 不改 index.html） */
const MEDIA_PANEL_LABEL = {
  'source-webdav': '数据源 · WebDAV / OpenList',
  scan: '扫描媒体库',
};

/* F-8 错误码 → 文案（⛔ 不直渲 `AppError.message`，契约 §1.3 `:65`） */
const MEDIA_ERR_TEXT = {
  not_found: '目标不存在',
  invalid_id: 'ID 不合法',
  validation_failed: '输入不合法',
  source_unreachable: '数据源不可达',
  conflict: '已存在同名项',
  busy: '有任务在进行，请稍候',
  internal: '内部错误，请重试',
};
function mediaErrText(code) { return MEDIA_ERR_TEXT[code] || '操作失败'; }

/* `MP-1`：五态 → 中文文案（`D-T5-4`：仅 UI 中文化，`data-media-state` 仍写**英文原值**；⛔ 不新增状态值）。 */
const MEDIA_STATE_TEXT = {
  IDLE: '待命',
  LOADING: '进行中',
  OK: '已完成',
  EMPTY: '目录为空',
  FAILED: '失败',
};
/* `MP-1`：`LOADING` 兜底超时（`D-T5-1` = 20000 ms）。★ 超时 ⇒ **直接落 `FAILED`**
 *  （`D-T5-2`：⛔ 不新增 `TIMEOUT` 状态）。⛔ 不复用 `app.js:97` `PLAY_LOADING_TIMEOUT`（属播放域）。 */
const MEDIA_LOADING_TIMEOUT = 20000;

/** 统一 IPC 入口（对齐 `app.js:256-268`）：⛔ 不抛，失败即 `{ ok:false, error }`。 */
function mediaInvoke(cmd, args, options) {
  const api = (typeof window !== 'undefined' && window.LUMORA) ? window.LUMORA : null;
  if (!api || typeof api.invokeSafe !== 'function') {
    return Promise.resolve({ ok: false, error: { code: 'internal' } });
  }
  // Scans include remote enumeration and probing; the normal 15s IPC budget is too short.
  return api.invokeSafe(cmd, args, options || (cmd === 'library_scan' ? { timeoutMs: 600000 } :
    cmd === 'media_bridge' ? { timeoutMs: 60000 } : undefined));
}

function tmdbInvoke(cmd, args) {
  return window.LUMORA && typeof window.LUMORA.invokeSafe === 'function'
    ? window.LUMORA.invokeSafe(cmd, args || {}, { timeoutMs: 65000 })
    : Promise.resolve({ ok: false, error: { code: 'internal' } });
}

const TMDB_OUTCOME_TEXT = {
  no_key: '请先在设置 → 媒体库 → TMDB 中保存 API Key',
  auth_failed: 'TMDB 凭据无效，请检查 API Key',
  network_failed: 'TMDB 网络请求失败或超时，请检查网络后重试',
  server_failed: 'TMDB 服务异常或限流，请稍后重试',
  not_found: '未找到作品，可修改标题后重新搜索',
  conflict: '需要人工选择，或该 TMDB ID 已被其他作品使用',
  locked: '元数据已确认或锁定，保持原有数据',
};
function tmdbErrorText(res) {
  const outcome = res && res.error && res.error.detail && res.error.detail.outcome;
  if (TMDB_OUTCOME_TEXT[outcome]) return TMDB_OUTCOME_TEXT[outcome];
  // Tauri's existing error payload preserves message but not optional detail.
  // Recognize only the client's safe fixed messages; never display arbitrary server text.
  const message = res && res.error && res.error.message;
  if (['TMDB 请求超时，请检查网络', 'TMDB 网络请求失败，请检查网络'].includes(message)) return TMDB_OUTCOME_TEXT.network_failed;
  if (['TMDB 响应异常：HTTP 401', 'TMDB 响应异常：HTTP 403'].includes(message)) return TMDB_OUTCOME_TEXT.auth_failed;
  if (message === '未配置 TMDB API Key') return TMDB_OUTCOME_TEXT.no_key;
  if (typeof message === 'string' && /^TMDB (响应异常：HTTP \d{3}|请求过于频繁，请稍后重试|返回了无效 JSON|.*响应结构无效)$/.test(message)) return TMDB_OUTCOME_TEXT.server_failed;
  return TMDB_OUTCOME_TEXT[outcome] || mediaErrText(res && res.error && res.error.code);
}

async function tmdbRenderSettings(panel) {
  const body = mediaBody(panel);
  const key = mediaInput('TMDB v3 API Key');
  key.type = 'password'; key.autocomplete = 'new-password'; key.dataset.tmdbKey = '1';
  const save = mediaButton('保存 API Key', true); save.dataset.tmdbSave = '1';
  const test = mediaButton('测试连接', false); test.dataset.tmdbTest = '1';
  const buttons = document.createElement('div'); buttons.className = 'tmdb-actions'; buttons.append(save, test);
  const queue = document.createElement('div'); queue.dataset.tmdbQueue = '1';
  const batchStart = mediaButton('补刮已入库影片', true); batchStart.dataset.tmdbBatchStart = '1';
  const batchPause = mediaButton('暂停补刮', false); batchPause.dataset.tmdbBatchPause = '1';
  const batchRefresh = mediaButton('刷新进度与影片', false); batchRefresh.dataset.tmdbBatchRefresh = '1';
  const batchActions = document.createElement('div'); batchActions.className = 'tmdb-actions';
  batchActions.append(batchStart, batchPause, batchRefresh);
  const batchNote = mediaNote('正在读取补刮进度…'); batchNote.dataset.tmdbBatchStatus = '1'; batchNote.setAttribute('role', 'status');
  body.replaceChildren(mediaNote('密钥以当前 Windows 用户的 DPAPI 加密保存，不回显。留空不会覆盖已保存的密钥。'),
    mediaField('API Key', key), buttons, mediaSectionTitle('已入库影片补刮'), batchActions, batchNote,
    mediaNote('只处理已入库且未匹配的影片，不重新扫描网盘。每批最多 10 部，间隔至少 1 分钟；关闭应用后暂停，重新打开后继续。已确认及锁定的元数据会保留；标题不明确的影片仍需人工选择。'),
    mediaSectionTitle('待匹配与待确认作品'), queue);
  const alive = () => mediaPanelEl === panel && panel.isConnected;
  let batchLastMatched = null;
  const showBatch = batch => {
    const names = { idle: '尚未开始', running: '后台补刮中', paused: '已暂停', complete: '已完成' };
    batchNote.textContent = (names[batch.state] || '状态未知') + ' · ' + batch.processed + '/' + batch.total
      + ' · 已匹配 ' + batch.matched + ' · 需人工处理 ' + batch.review + ' · 跳过 ' + batch.skipped
      + (batch.state === 'running' && batch.nextAt > Date.now() ? ' · 等待下一批或请求退避' : '')
      + (batch.outcome === 'no_key' ? ' · 请配置 TMDB 密钥后继续' : '');
    batchStart.disabled = batch.state === 'running'; batchStart.textContent = batch.state === 'paused' ? '继续补刮' : '补刮已入库影片';
    batchPause.disabled = batch.state !== 'running';
  };
  const readBatch = async () => {
    const res = await tmdbInvoke('work_metadata_batch', { action: 'status' });
    if (!alive()) return;
    if (res.ok && res.data.batch) {
      showBatch(res.data.batch);
      if (batchLastMatched !== null && res.data.batch.matched !== batchLastMatched) await tmdbRefreshLibrary();
      batchLastMatched = res.data.batch.matched;
    }
    else batchNote.textContent = '进度读取失败：' + tmdbErrorText(res);
  };
  const changeBatch = async action => {
    batchStart.disabled = batchPause.disabled = true;
    const res = await tmdbInvoke('work_metadata_batch', { action });
    if (!alive()) return;
    if (res.ok && res.data.batch) showBatch(res.data.batch);
    else { batchNote.textContent = res.error && res.error.code === 'validation_failed' ? res.error.message : tmdbErrorText(res); batchStart.disabled = false; batchPause.disabled = false; }
  };
  onMediaClick(batchStart, () => changeBatch('start'));
  onMediaClick(batchPause, () => changeBatch('pause'));
  onMediaClick(batchRefresh, async () => {
    batchRefresh.disabled = true;
    await tmdbRefreshLibrary();
    if (alive()) tmdbRenderSettings(panel);
  });
  await readBatch();
  const pollBatch = async () => {
    if (!alive() || !batchNote.isConnected) return;
    await readBatch();
    if (alive() && batchNote.isConnected) setTimeout(pollBatch, 30000);
  };
  setTimeout(pollBatch, 30000);
  const getStatus = async () => {
    const res = await tmdbInvoke('tmdb_config_get');
    if (!alive()) return;
    mediaFeedback(panel, res.ok ? 'OK' : 'FAILED', { label: res.ok ? (res.data.configured ? '已配置' : '未配置') : '读取失败' });
  };
  onMediaClick(save, async () => {
    if (!key.value.trim()) { mediaMsg(panel, '请输入 API Key；留空不会修改现有配置'); key.focus(); return; }
    save.disabled = test.disabled = true;
    const pendingKey = key.value; key.value = '';
    mediaFeedback(panel, 'LOADING', { label: '正在安全保存', text: '' });
    const res = await tmdbInvoke('tmdb_config_set', { apiKey: pendingKey });
    if (!alive()) return;
    save.disabled = test.disabled = false;
    mediaFeedback(panel, res.ok ? 'OK' : 'FAILED', { label: res.ok ? '已配置' : '保存失败',
      text: res.ok ? '已安全保存；可测试连接确认密钥是否有效。' : tmdbErrorText(res), kind: res.ok ? 'ok' : 'err' });
  });
  onMediaClick(test, async () => {
    save.disabled = test.disabled = true;
    mediaFeedback(panel, 'LOADING', { label: '正在连接', text: '' });
    const res = await tmdbInvoke('tmdb_config_test');
    if (!alive()) return;
    save.disabled = test.disabled = false;
    const connected = res.ok && res.data.connected;
    mediaFeedback(panel, connected ? 'OK' : 'FAILED', { label: connected ? '连接正常' : '连接失败',
      text: connected ? 'TMDB 认证及搜索请求已通过' : res.ok ? TMDB_OUTCOME_TEXT[res.data.outcome] : tmdbErrorText(res),
      kind: connected ? 'ok' : 'err' });
  });
  await getStatus();
  if (!alive()) return;
  const res = await tmdbInvoke('work_metadata_queue');
  if (!alive()) return;
  queue.replaceChildren();
  if (!res.ok) { queue.append(mediaNote(tmdbErrorText(res))); return; }
  const works = res.data.works || [];
  if (!works.length) queue.append(mediaNote('没有待匹配或待确认的作品。导入并扫描电影后，也可从影片详情发起匹配。'));
  for (const work of works) {
    const row = mediaCard(work.title, (work.year || '年份未知') + ' · ' + (work.scrapeState === 'matched' ? '待确认' : '待匹配'));
    const match = mediaButton(work.scrapeState === 'matched' ? '选择并确认' : '匹配', false);
    match.dataset.tmdbWork = work.id;
    onMediaClick(match, () => tmdbOpenMatch(work.id)); row.append(match); queue.append(row);
  }
  if (works.length >= 200) queue.append(mediaNote('此处显示前 200 项；其他作品可从影片详情发起匹配。'));
}

let tmdbDialog = null;
async function tmdbRefreshLibrary() {
  if (!window.UI_DATA) return;
  const channels = await mediaInvoke('channel_list', { visibleOnly: true });
  if (!channels.ok) return;
  for (const channel of channels.data.channels || []) {
    const scope = await mediaInvoke('work_scope', { channelKey: channel.id });
    if (scope.ok) {
      window.UI_DATA.scopeWorks = window.UI_DATA.scopeWorks || {};
      window.UI_DATA.scopeWorks[channel.id] = scope.data.works || [];
      (scope.data.works || []).forEach(tmdbUpdateUiMetadata);
    }
    const data = await mediaInvoke('channel_data', { key: channel.id });
    if (data.ok && data.data.data) {
      window.UI_DATA.channelData = window.UI_DATA.channelData || {};
      window.UI_DATA.channelData[channel.id] = data.data.data;
    }
    const q = window.LUMORA && window.LUMORA.query;
    if (q && q.invalidate) {
      q.invalidate(q.keyOf.channelData(channel.id));
      q.invalidate(q.keyOf.workScope(channel.id));
    }
  }
  if (typeof window.LumoraHomeRefresh === 'function') await window.LumoraHomeRefresh();
  if (heroMode() === 'custom') await heroApplyCustom();
  if (settingsReturn) settingsReturn.refreshMetadata = true;
}
// Refresh the existing snapshots and normalized identity cache, without changing view state.
function tmdbUpdateUiMetadata(work) {
  const fields = ['title', 'original', 'year', 'overview', 'runtime', 'rating', 'tmdbId', 'releaseDate', 'scrapeState', 'artwork'];
  const update = target => fields.forEach(field => { target[field] = work[field]; });
  const cached = MOCK.getWork && MOCK.getWork(work.id);
  if (window.UI_DATA && cached) update(cached);
  const seen = new WeakSet();
  const visit = value => {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (value.id === work.id && value.kind === work.kind) { update(value); return; }
    Object.values(value).forEach(visit);
  };
  visit(window.UI_DATA);
}
async function tmdbOpenMatch(workId) {
  if (tmdbDialog) tmdbDialog.remove();
  const returnFocus = document.activeElement;
  const mask = document.createElement('div'); mask.className = 'palette-mask tmdb-mask';
  const dialog = document.createElement('section'); dialog.className = 'tmdb-dialog';
  dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-label', '匹配 TMDB 元数据');
  dialog.dataset.tmdbDialog = workId;
  const heading = document.createElement('h2'); heading.textContent = '匹配 TMDB 元数据';
  const close = mediaButton('关闭', false);
  const input = mediaInput('搜索影片标题'); input.dataset.tmdbQuery = '1';
  const search = mediaButton('搜索候选', true); search.dataset.tmdbSearch = '1';
  const auto = mediaButton('自动匹配', false); auto.dataset.tmdbAuto = '1';
  const confirm = mediaButton('确认并保存所选作品', true); confirm.dataset.tmdbConfirm = '1'; confirm.disabled = true;
  const message = mediaNote('正在读取作品…'); message.setAttribute('role', 'status'); message.dataset.tmdbMessage = '1';
  const candidates = document.createElement('div'); candidates.className = 'tmdb-candidates';
  const actions = document.createElement('div'); actions.className = 'tmdb-actions'; actions.append(search, auto, close);
  dialog.append(heading, mediaField('标题', input), actions, message, candidates, confirm);
  mask.append(dialog); document.body.append(mask); tmdbDialog = mask;
  let selected = null, busy = false, originalTitle = '';
  const alive = () => tmdbDialog === mask && mask.isConnected;
  const dismiss = () => { mask.remove(); if (tmdbDialog === mask) tmdbDialog = null; if (returnFocus && returnFocus.isConnected) returnFocus.focus(); };
  close.addEventListener('click', dismiss);
  mask.addEventListener('click', e => { e.stopPropagation(); if (e.target === mask) dismiss(); });
  mask.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); dismiss(); }
    if (e.key === 'Tab') {
      const focusable = Array.from(dialog.querySelectorAll('input,button')).filter(el => !el.disabled);
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  const setBusy = value => {
    busy = value; input.disabled = search.disabled = auto.disabled = value;
    confirm.disabled = value || !selected;
    candidates.querySelectorAll('button').forEach(b => { b.disabled = value; });
    if (!dialog.contains(document.activeElement) || document.activeElement.disabled) close.focus();
  };
  const render = results => {
    selected = null; candidates.replaceChildren(); confirm.disabled = true;
    for (const candidate of results) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'tmdb-candidate';
      button.dataset.tmdbCandidate = String(candidate.tmdbId); button.setAttribute('aria-pressed', 'false');
      const label = document.createElement('strong'); label.textContent = candidate.title + ' · ' + (candidate.year || '年份未知');
      const original = document.createElement('span'); original.textContent = (candidate.originalTitle || '') + ' · TMDB #' + candidate.tmdbId;
      const overview = document.createElement('span'); overview.textContent = candidate.overview || '暂无简介';
      button.append(label, original, overview);
      button.addEventListener('click', () => {
        if (busy) return;
        selected = candidate; confirm.disabled = false;
        candidates.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
        message.textContent = '已选择「' + candidate.title + '」，请确认后保存。';
      });
      candidates.append(button);
    }
    if (!dialog.contains(document.activeElement) || document.activeElement.disabled) close.focus();
  };
  const refresh = async () => {
    const workRes = await mediaInvoke('work_get', { id: workId });
    if (workRes.ok && workRes.data.work) tmdbUpdateUiMetadata(workRes.data.work);
    if (typeof window.LumoraHomeRefresh === 'function') await window.LumoraHomeRefresh();
    if (settingsReturn) settingsReturn.refreshMetadata = true;
    else if (state.mode === 'home') { renderHome(); showHero(state.heroIdx); }
    else if (state.mode === 'library') renderGrid(state.view, state.libraryCollection);
    else if (state.mode === 'channel') renderChannel(state.view);
    if (detailEl && detailEl.dataset.detailFor === workId) {
      const el = detailEl, seq = detailSeq;
      const res = await mediaInvoke('work_get', { id: workId }).catch(()=>({ok:false,error:{code:'internal'}}));
      if (res.ok && detailEl === el && detailSeq === seq) detailRenderWork(res.data.work);
    }
    if (mediaPanelEl && mediaPanelEl.dataset.mediaPanel === 'scrape') tmdbRenderSettings(mediaPanelEl);
  };
  const resultMessage = result => result.outcome === 'matched'
    ? '已保存 TMDB #' + result.tmdbId + ' 的详情与图片，首页及详情已刷新。'
    : TMDB_OUTCOME_TEXT[result.outcome] || '匹配失败，请重试';
  search.addEventListener('click', async () => {
    if (busy || !input.value.trim()) return;
    setBusy(true); selected = null; candidates.replaceChildren(); message.textContent = '正在搜索 TMDB…';
    const args = { workId };
    if (input.value.trim() !== originalTitle) args.query = input.value.trim();
    const res = await tmdbInvoke('work_metadata_search', args);
    if (!alive()) return;
    setBusy(false);
    if (!res.ok) { message.textContent = tmdbErrorText(res); return; }
    render(res.data.candidates || []);
    message.textContent = res.data.candidates.length ? '请选择对应的影片，再确认保存。' : TMDB_OUTCOME_TEXT.not_found;
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); search.click(); } });
  auto.addEventListener('click', async () => {
    if (busy) return;
    setBusy(true); message.textContent = '正在按媒体文件解析的标题与年份匹配…';
    const res = await tmdbInvoke('work_match', { workId });
    if (!alive()) return;
    setBusy(false);
    if (!res.ok) { message.textContent = tmdbErrorText(res); return; }
    const result = res.data.result; message.textContent = resultMessage(result);
    if (result.candidateDetails) render(result.candidateDetails);
    if (result.outcome === 'matched') { render([]); await refresh(); }
  });
  confirm.addEventListener('click', async () => {
    if (busy || !selected) return;
    setBusy(true); message.textContent = '正在获取详情与图片并保存…';
    const res = await tmdbInvoke('work_metadata_apply', { workId, tmdbId: selected.tmdbId });
    if (!alive()) return;
    setBusy(false);
    if (!res.ok) { message.textContent = tmdbErrorText(res); return; }
    message.textContent = resultMessage(res.data.result);
    if (res.data.result.outcome === 'matched') { render([]); await refresh(); }
  });
  setBusy(true); close.focus();
  const workRes = await mediaInvoke('work_get', { id: workId });
  if (!alive()) return;
  if (!workRes.ok || !workRes.data.work) { message.textContent = '无法读取该作品'; return; }
  const work = workRes.data.work; originalTitle = work.title; input.value = work.title;
  heading.textContent = '匹配：' + work.title + (work.year ? ' (' + work.year + ')' : '');
  setBusy(false); message.textContent = '按解析标题搜索；如标题不准确，可修改后重新搜索。'; input.focus();
}

/* ---- 纯 JS 小构件（F-4：复用 `.pop-*` 类 ＋ 内联样式；⛔ 零 CSS 改动） ---- */
function mediaBody(panel) { return panel ? panel.querySelector('[data-media-body]') : null; }
function mediaSlot(panel, sel) { return panel ? panel.querySelector(sel) : null; }

/** 就地展开 / 折叠切换（F-2）：同卡再点 ⇒ 折叠；换卡 ⇒ 先移除再建（恒单例）。 */
function toggleMediaPanel(act) {
  const action = act.dataset.action;
  if (mediaPanelEl && mediaPanelEl.dataset.mediaPanel === action) { closeMediaPanel(); return; }
  closeMediaPanel();
  mediaPanelEl = createMediaPanel(act);
  act.setAttribute('aria-expanded', 'true');
  const hint = act.querySelector('.pop-hint');
  if (hint) hint.textContent = '收起 ⌃';
  armMediaPanelGuard();
}

function mediaStat(k, v) {
  const row = document.createElement('div');
  row.className = 'pop-stat';
  const ks = document.createElement('span');
  ks.className = 'pop-stat-k';
  ks.textContent = k;
  const vs = document.createElement('span');
  vs.className = 'pop-stat-v';
  vs.textContent = v;
  row.appendChild(ks);
  row.appendChild(vs);
  return row;
}

function mediaCard(title, desc) {
  const card = document.createElement('div');
  card.className = 'pop-card';
  const head = document.createElement('span');
  head.className = 'pop-card-head';
  const t = document.createElement('span');
  t.className = 'pop-card-title';
  t.textContent = title;
  head.appendChild(t);
  if (desc) {
    const d = document.createElement('span');
    d.className = 'pop-card-desc';
    d.textContent = desc;
    head.appendChild(d);
  }
  card.appendChild(head);
  return card;
}

function mediaSectionTitle(text) {
  const el = document.createElement('div');
  el.className = 'media-section-title';
  el.textContent = text;
  return el;
}

function mediaNote(text) {
  const el = document.createElement('div');
  el.className = 'media-note';
  el.textContent = text;
  return el;
}

function mediaInput(placeholder, value) {
  const i = document.createElement('input');
  i.type = 'text';
  i.placeholder = placeholder;
  i.value = value || '';
  i.className = 'media-input';
  i.setAttribute('aria-label', placeholder);
  return i;
}

function mediaButton(text, primary) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.className = 'media-button' + (primary ? ' is-primary' : '');
  return b;
}

function mediaField(label, input) {
  const wrap = document.createElement('label');
  wrap.className = 'media-field';
  const text = document.createElement('span');
  text.textContent = label;
  wrap.append(text, input);
  return wrap;
}

function mediaDetails(label, content) {
  const details = document.createElement('details');
  details.className = 'media-details';
  const summary = document.createElement('summary');
  summary.textContent = label;
  details.append(summary, content);
  return details;
}

function mediaPath(text) {
  const el = mediaNote(text);
  el.classList.add('media-path');
  el.title = text;
  return el;
}

/** 面板状态（F-6）：`IDLE / LOADING / OK / EMPTY / FAILED` —— 写 `data-media-state`（**英文原值**，
 *  ⛔ 取值恒 ⊂ 五值）＋ 标签**中文文案**与**内联**配色（`MP-2` / `D-T5-4`：⛔ 零 CSS 改动）。
 *  ★ `MP-5`：状态迁移（非 `LOADING`）即清除兜底超时定时器。 */
function mediaSetState(panel, state) {
  if (!panel) return;
  if (state !== 'LOADING') mediaClearTimeout();
  panel.dataset.mediaState = state;
  panel.querySelectorAll('[data-media-source-back]').forEach(button => { button.disabled = state === 'LOADING'; });
  const tag = mediaSlot(panel, '[data-media-state-tag]');
  if (tag) {
    const tagColor = {
      IDLE: 'rgba(255,255,255,0.5)',
      LOADING: 'rgba(255,214,140,0.92)',
      OK: 'rgba(150,220,160,0.92)',
      EMPTY: 'rgba(255,255,255,0.6)',
      FAILED: 'rgba(255,150,150,0.92)',
    };
    tag.textContent = MEDIA_STATE_TEXT[state] || state;
    tag.style.color = tagColor[state] || '';
  }
}

/** 面板级消息行（错误 / 成功提示；⛔ 不以既有轻提示作唯一反馈，`§4.2.9`）。 */
function mediaMsg(panel, text, kind) {
  const el = mediaSlot(panel, '[data-media-msg]');
  if (!el) return;
  if (!text) { el.style.display = 'none'; el.textContent = ''; return; }
  el.textContent = text;
  el.style.display = 'block';
  el.style.color = (kind === 'ok') ? 'rgba(150,220,160,0.92)' : 'rgba(255,178,120,0.92)';
}

/** `MP-3`：统一反馈原语 —— 一次完成 ① 状态写入 ② tag 文案 ③ 消息行文本 / kind，
 *  消除「状态 ↔ 文案 ↔ 配色」三者分离。★ 进入 `LOADING` 时顺带清除旧「重试」入口（`MP-7` 防累积）。
 *  ⛔ 不新增分层（唯一 IPC 出口仍 `mediaInvoke` `:2218`）；`mediaSetState` / `mediaMsg` 保留为原语。
 *  `opts` 省略 ⇒ 仅写状态；`opts.text` 省略 ⇒ 不动消息行。 */
function mediaFeedback(panel, state, opts) {
  if (!panel) return;
  if (state === 'LOADING') panel.querySelectorAll('[data-media-retry]').forEach((el) => el.remove());
  mediaSetState(panel, state);
  const o = opts || {};
  if (o.label !== undefined) mediaSlot(panel, '[data-media-state-tag]').textContent = o.label;
  if (o.text !== undefined) mediaMsg(panel, o.text, o.kind);
}

/** `MP-5`：清除 `LOADING` 兜底定时器（★ 状态迁移 / `closeMediaPanel()` 两处均调用）。 */
function mediaClearTimeout() {
  if (mediaLoadTimer) { clearTimeout(mediaLoadTimer); mediaLoadTimer = null; }
}

/** `MP-5`：进入 `LOADING` 时挂 `MEDIA_LOADING_TIMEOUT` 兜底；超时未迁移 ⇒ 执行 `onTimeout`（⛔ 非新状态）。 */
function mediaArmTimeout(panel, onTimeout, timeoutMs = MEDIA_LOADING_TIMEOUT) {
  mediaClearTimeout();
  mediaLoadTimer = setTimeout(() => {
    mediaLoadTimer = null;
    if (mediaPanelEl !== panel) return;
    onTimeout();
  }, timeoutMs);
}

/** `MP-5` 超时收口：落 `FAILED`（⛔ 复用既有 `internal` 文案 ⇒ 零新增错误码）＋ 交付「重试」。 */
function mediaTimeout(panel, container, label, retry) {
  mediaFeedback(panel, 'FAILED', {
    text: label + '超时（' + (MEDIA_LOADING_TIMEOUT / 1000) + ' 秒）：' + mediaErrText('internal'),
    kind: 'err',
  });
  if (container) container.replaceChildren();
  if (retry) mediaRetry(panel, retry);
}

/** `MP-7`：`FAILED` 是否给「重试」入口 —— `validation_failed` / `invalid_id` / `not_found` ⇒ ⛔ 不给。 */
function mediaRetryable(code) {
  return code !== 'validation_failed' && code !== 'invalid_id' && code !== 'not_found';
}

/** `MP-7`：挂载「重试」入口（先清旧，防累积）。★ 100% 经 `onMediaClick` —— 裸绑会让面板同步重建后的
 *  `e.target` 脱离文档 ⇒ 冒泡到 `document` ⇒ 设置浮层误关 ⇒ `F-3` 连坐。⛔ 不自动重试（`D-T5-3`）。 */
function mediaRetry(panel, fn) {
  const host = mediaBody(panel) || panel;
  host.querySelectorAll('[data-media-retry]').forEach((el) => el.remove());
  const btn = mediaButton('重试', false);
  btn.setAttribute('data-media-retry', '1');
  onMediaClick(btn, fn);
  host.appendChild(btn);
  return btn;
}

/** 面板内控件的**统一**点击绑定。★ 必须 `stopPropagation`：
 *  面板响应点击时会**同步重建**自身 DOM（`replaceChildren`），被点的元素随即脱离文档；
 *  事件若继续冒泡到 `document`，`bindSettings` 的关闭判定 `pop.contains(e.target)` 会因
 *  `e.target` 已脱离而取假 ⇒ 设置浮层被误关 ⇒ 守卫（`F-3`）连坐回收面板。 */
function onMediaClick(el, fn) {
  el.addEventListener('click', (e) => {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    fn(e);
  });
}

/** 移除面板并复位（F-3）：⛔ 不残留、⛔ 不缓存表单态。 */
function closeMediaPanel() {
  if (mediaPanelTimer) { clearInterval(mediaPanelTimer); mediaPanelTimer = null; }
  mediaClearTimeout();                               // `MP-5`：面板移除 ⇒ 兜底定时器一并清除
  if (mediaPanelEl) { mediaPanelEl.remove(); mediaPanelEl = null; }
  $$('[data-action="source-webdav"], [data-action="scan"], [data-action="scrape"]').forEach((card) => {
    card.setAttribute('aria-expanded', 'false');
    const hint = card.querySelector('.pop-hint');
    if (hint) hint.textContent = '打开 ›';
  });
}

/** Settings page/category lifecycle: a hidden media category releases its panel. */
function armMediaPanelGuard() {
  if (mediaPanelTimer) return;
  mediaPanelTimer = setInterval(() => {
    const page = $('#settingsPage');
    if (!page || page.hidden || $('#settingsLibrary').hidden) closeMediaPanel();
  }, 100);
}

/** 创建面板宿主（F-1 / F-4）：插在触发卡之后（父容器 = `.pop-group--media`）；⛔ 不插 body；
 *  纯 JS 创建 ＋ 内联样式 ＋ 复用既有类 ⇒ 零 CSS 改动。 */
function createMediaPanel(act) {
  const action = act.dataset.action;
  const panel = document.createElement('div');
  panel.className = 'pop-status media-panel';
  panel.dataset.mediaPanel = action;
  panel.style.marginTop = '8px';
  panel.style.marginBottom = '8px';

  const head = document.createElement('div');
  head.className = 'pop-status-head';
  const id = document.createElement('div');
  id.className = 'pop-id';
  const title = document.createElement('b');
  title.textContent = action === 'scrape' ? 'TMDB 元数据' : action === 'source-webdav' ? '管理数据源与目录' : '选择要扫描的媒体库';
  id.appendChild(title);
  const tag = document.createElement('div');
  tag.className = 'pop-status-tag';
  tag.setAttribute('data-media-state-tag', '1');
  tag.textContent = MEDIA_STATE_TEXT.IDLE;           // `MP-2`：初值同走中文映射（⛔ 内部状态码仍为英文）
  head.appendChild(id);
  head.appendChild(tag);

  const msg = document.createElement('div');
  msg.setAttribute('data-media-msg', '1');
  msg.setAttribute('role', 'status');
  msg.setAttribute('aria-live', 'polite');
  msg.style.cssText = 'display:none;margin:0 0 8px;font-size:11.5px;line-height:1.5';

  const body = document.createElement('div');
  body.className = 'pop-readout';
  body.setAttribute('data-media-body', action);

  panel.appendChild(head);
  panel.appendChild(msg);
  panel.appendChild(body);
  act.insertAdjacentElement('afterend', panel);

  if (action === 'scrape') tmdbRenderSettings(panel);
  else if (action === 'source-webdav') mediaRenderSources(panel);
  else mediaRenderScan(panel);
  return panel;
}

/* ---------------- `ME-3` 扫描触发 ＋ `ME-3-ext` 媒体桥接 ----------------
 * 允许的 IPC（`V-4.1`）：`library_scan` ＋ `media_bridge` —— ⛔ 无其他新增命令。
 * ⛔ 不传 `fingerprint` / `match`；★ `media_bridge` ⛔ **不传 `dryRun`**（`V-4.2`）。
 * ⛔ 不扩展 `library_update`；⛔ 不接 `UI_DATA`；⛔ 零新增错误码（沿用 `MEDIA_ERR_TEXT`）。
 */

/** `ScanResult` 展示键位子集（`R-4.3`：scanned/created/updated/unchanged/missing/partial/probeMode 等）。 */
const MEDIA_SCAN_KEYS = ['scanned', 'created', 'updated', 'unchanged', 'relinked', 'missing', 'dirsCached', 'dirsReplayed', 'probeMode'];
/** `BridgeResult` 7 键（契约 §4.2 `media_bridge` 条目）。 */
const MEDIA_BRIDGE_KEYS = ['scanned', 'created', 'reused', 'linked', 'needsReview', 'skipped'];

/** `scan` 卡片：**选库 → 扫描触发**。库列表复用 `F-7` 既有命令 `library_list`（⛔ 非新增调用）。 */
function mediaRenderScan(panel) {
  const body = mediaBody(panel);
  if (!body) return;
  const seq = String(Number(panel.dataset.mediaScanSeq || '0') + 1);
  panel.dataset.mediaScanSeq = seq;
  mediaFeedback(panel, 'LOADING', { text: '' });
  body.replaceChildren(mediaStat('媒体库', '读取中…'));
  /* `Q-T5-A`：读取类 `LOADING` 同样纳入 `MP-5` 超时兜底（凡写 `LOADING` 的路径必有终态，`R-5.5`） */
  mediaArmTimeout(panel, () => {
    mediaFeedback(panel, 'FAILED', { text: '媒体库读取超时：' + mediaErrText('internal'), kind: 'err' });
    body.replaceChildren(mediaStat('媒体库', mediaErrText('internal')));
    mediaRetry(panel, () => mediaRenderScan(panel));
  });

  Promise.all([mediaInvoke('library_list', {}), mediaInvoke('source_list', {})]).then(([res, sourcesRes]) => {
    if (mediaPanelEl !== panel || panel.dataset.mediaScanSeq !== seq) return;
    if (!res || !res.ok || !sourcesRes || !sourcesRes.ok) {
      const failed = !res || !res.ok ? res : sourcesRes;
      const code = failed && failed.error && failed.error.code;
      mediaFeedback(panel, 'FAILED', { text: '媒体库读取失败：' + mediaErrText(code), kind: 'err' });
      body.replaceChildren(mediaStat('媒体库', mediaErrText(code)));
      if (mediaRetryable(code)) mediaRetry(panel, () => mediaRenderScan(panel));
      return;
    }
    const libs = (res.data && res.data.libraries) || [];
    panel.mediaScanSources = (sourcesRes.data && sourcesRes.data.sources) || [];
    /* `EMPTY`（无库可扫描）与 `FAILED`（ok=false）语义分离（F-6） */
    if (libs.length) mediaFeedback(panel, 'OK', { text: '', label: '请选择媒体库' });
    else mediaFeedback(panel, 'EMPTY', { text: '', label: '尚无媒体库' });
    mediaPaintScan(panel, libs);
  }).catch(() => {
    if (mediaPanelEl !== panel || panel.dataset.mediaScanSeq !== seq) return;
    mediaFeedback(panel, 'FAILED', { text: '媒体库读取失败：' + mediaErrText('internal'), kind: 'err' });
    body.replaceChildren(mediaStat('媒体库', mediaErrText('internal')));
    mediaRetry(panel, () => mediaRenderScan(panel));
  });
}

function mediaPaintScan(panel, libs) {
  const body = mediaBody(panel);
  if (!body) return;
  const frag = document.createDocumentFragment();

  frag.appendChild(mediaNote('扫描入库后自动刮削 TMDB；未配置密钥或无法确定匹配时，可稍后在 TMDB 中处理。WebDAV 默认每批 50 个文件、5 个目录，请求间隔 2 秒。'));
  const list = document.createElement('div');
  list.setAttribute('data-media-scan-list', '1');
  if (!libs.length) {
    list.appendChild(mediaNote('尚无媒体库。请先添加数据源并指定视频目录。'));
    const manage = mediaButton('管理数据源', true);
    onMediaClick(manage, () => toggleMediaPanel($('#settingsLibrary [data-action="source-webdav"]')));
    list.appendChild(manage);
  } else {
    libs.forEach((lb) => {
      const source = (panel.mediaScanSources || []).find(s => Number(s.id) === Number(lb.sourceId));
      const available = !!lb.enabled && !!source && !!source.enabled;
      const status = !lb.enabled ? '媒体库已禁用' : !source ? '数据源不可用' : !source.enabled ? '数据源已禁用' : '可扫描';
      const card = mediaCard(String(lb.name), status);
      card.classList.add('media-library-row');
      card.append(mediaNote(source ? '数据源：' + source.name : '未找到关联数据源'), mediaPath(lb.rootPath));
      card.setAttribute('data-media-scan-library-id', String(lb.id));
      card.dataset.mediaScanSourceId = String(lb.sourceId);
      list.appendChild(card);
      const actions = document.createElement('div');
      actions.className = 'media-row-actions';
      const btn = mediaButton(available ? '开始扫描' : status, available);
      btn.setAttribute('data-media-scan-run', String(lb.id));
      btn.dataset.mediaScanAvailable = String(available);
      btn.disabled = !available;
      onMediaClick(btn, () => mediaRunScan(panel, Number(lb.id), btn));
      actions.appendChild(btn);
      if (!available) {
        const manage = mediaButton('去管理', false);
        onMediaClick(manage, () => {
          toggleMediaPanel($('#settingsLibrary [data-action="source-webdav"]'));
          if (mediaPanelEl) mediaPanelEl.dataset.mediaSelectedSource = String(lb.sourceId);
        });
        actions.appendChild(manage);
      }
      card.appendChild(actions);
      if (source && source.kind === 'webdav') card.appendChild(mediaScanPlan(panel, lb, available));
    });
  }
  frag.appendChild(list);

  // A connection alone is not a scan root. Keep unconfigured sources visible here.
  (panel.mediaScanSources || []).filter(source => !libs.some(lb => Number(lb.sourceId) === Number(source.id))).forEach(source => {
    const card = mediaCard(source.name, source.enabled ? '尚未选择视频目录' : '数据源已禁用');
    card.setAttribute('data-media-scan-source-id', String(source.id));
    card.appendChild(mediaNote(source.kind === 'webdav'
      ? 'WebDAV / OpenList · ' + (source.baseUrl || '尚未配置地址') + '；指定目录后才能扫描。'
      : '本地数据源；指定视频所在文件夹后才能扫描。'));
    const manage = mediaButton(source.enabled ? '选择视频目录' : '去管理', true);
    onMediaClick(manage, () => {
      toggleMediaPanel($('#settingsLibrary [data-action="source-webdav"]'));
      if (mediaPanelEl) mediaPanelEl.dataset.mediaSelectedSource = String(source.id);
    });
    card.appendChild(manage);
    frag.appendChild(card);
  });

  const result = document.createElement('div');
  result.setAttribute('data-media-scan-result', '1');
  frag.appendChild(result);

  /* ★ Lumora 1.0 · G-A / E-2（HY4 2026-10-10 第 18 轮裁定 §B）：**最小** TMDB 元数据匹配入口。
     ★ 形态 = 既有**媒体入库面板内的一个区块**（⛔ 不新建独立技术面板、⛔ 不 redesign 首页、
       ⛔ 不改 `index.html` / `styles.css`、⛔ 不新增状态值、⛔ 不新增 IPC 之外的调用）。 */
  frag.appendChild(mediaDetails('高级：手动匹配 TMDB 元数据', mediaMatchBlock(panel)));

  body.replaceChildren(frag);
  if (panel.dataset.mediaSelectedScanLibrary) {
    const target = body.querySelector('[data-media-scan-library-id="' + panel.dataset.mediaSelectedScanLibrary + '"]');
    if (target) {
      target.classList.add('is-selected');
      target.scrollIntoView({ block: 'nearest' });
      target.querySelector('[data-media-scan-run]').focus({ preventScroll: true });
    }
  }
}

function mediaScanPlan(panel, library, available) {
  const box = document.createElement('div');
  box.dataset.mediaScanPlan = String(library.id);
  const status = mediaNote('正在读取扫描计划…');
  status.dataset.mediaScanPlanStatus = String(library.id);
  const controls = document.createElement('div');
  const inputs = {};
  [['intervalMinutes', '定时周期（分钟；0 表示仅手动）', 30, 0, 10080],
    ['batchSize', '每批最多入库文件', 50, 1, 200],
    ['maxDirectories', '每批最多请求目录', 5, 1, 20],
    ['requestDelayMs', '目录请求间隔（毫秒）', 2000, 1000, 30000]].forEach(([key, label, value, min, max]) => {
    const input = mediaInput('', String(value)); input.type = 'number'; input.min = String(min); input.max = String(max); input.step = '1';
    input.dataset.scanSetting = key; inputs[key] = input;
    controls.appendChild(mediaField(label, input));
  });
  const save = mediaButton('保存扫描计划', true);
  const pause = mediaButton('暂停定时扫描', false);
  save.dataset.scanPlanSave = String(library.id); pause.dataset.scanPlanPause = String(library.id);
  save.disabled = pause.disabled = true;
  const paint = plan => {
    box.mediaPlan = plan;
    Object.keys(inputs).forEach(k => { inputs[k].value = String(plan[k]); inputs[k].disabled = !available; });
    save.disabled = !available; pause.disabled = !available || !plan.intervalMinutes;
    const progress = plan.progress ? ' · 累计发现 ' + plan.progress.totalFiles + ' 个文件' + (plan.progress.complete ? '，本轮已完成' : '，可继续扫描下一批') : '';
    status.textContent = (plan.intervalMinutes ? '每 ' + plan.intervalMinutes + ' 分钟执行一批' : '仅手动扫描') + progress +
      (plan.intervalMinutes && plan.nextScanAt ? ' · 下次：' + new Date(plan.nextScanAt).toLocaleString() : '') + (plan.lastError ? ' · ' + plan.lastError : '');
  };
  const load = () => mediaInvoke('scan_plan_get', { libraryId: Number(library.id) }).then(res => {
    if (!box.isConnected || mediaPanelEl !== panel) return;
    if (res && res.ok && res.data && res.data.plan) paint(res.data.plan);
    else status.textContent = '扫描计划读取失败，请重新打开扫描页面';
  }).catch(() => { if (box.isConnected) status.textContent = '扫描计划读取失败，请重试'; });
  box.refreshScanPlan = load;
  const write = async paused => {
    const settings = Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, Number(input.value)]));
    if (paused) settings.intervalMinutes = 0;
    if (Object.values(inputs).some(input => input.value === '' || !input.checkValidity())) { status.textContent = '请输入有效的扫描参数'; return; }
    save.disabled = pause.disabled = true;
    try {
      const res = await mediaInvoke('scan_plan_set', { libraryId: Number(library.id), ...settings });
      if (!box.isConnected) return;
      if (res && res.ok && res.data && res.data.plan) { paint(res.data.plan); mediaMsg(panel, paused ? '定时扫描已暂停；当前批次完成后停止，续扫位置保留' : '扫描计划已保存，仅在 Lumora 运行时执行', 'ok'); }
      else { status.textContent = mediaMutationError(res); save.disabled = !available; pause.disabled = !available || !box.mediaPlan.intervalMinutes; }
    } catch { if (box.isConnected) { status.textContent = '计划保存失败，请重试'; save.disabled = !available; pause.disabled = !available; } }
  };
  onMediaClick(save, () => write(false)); onMediaClick(pause, () => write(true));
  controls.append(save, pause, mediaNote('定时扫描仅在应用运行时执行。暂停会保留续扫位置；当前批次不会中断。分批扫描不判断远端文件删除。'));
  box.append(status, mediaDetails('分批与定时扫描设置', controls));
  queueMicrotask(load);
  return box;
}

/** ★★ 扫描 ＋ 桥接（**同一用户动作内** · `ME-3` ＋ `ME-3-ext` · `R-4.4`）。
 *  入参恒为 `{ libraryId }` —— ⛔ 无 `fingerprint` / `match` / `dryRun`。 */
function mediaRunScan(panel, libraryId, btn) {
  if (!libraryId) { mediaMsg(panel, '请选择要扫描的媒体库'); return; }
  if (panel.mediaScanBusy || btn.dataset.mediaScanAvailable !== 'true') return;
  panel.mediaScanBusy = true;
  mediaScanButtons(panel, true);
  mediaFeedback(panel, 'LOADING', { text: '' });
  const result = mediaSlot(panel, '[data-media-scan-result]');
  const row = btn.closest('[data-media-scan-library-id]');
  const name = row && row.querySelector('.pop-card-title');
  panel.dataset.mediaScanTarget = name ? name.textContent : String(libraryId);
  if (result) result.replaceChildren(mediaStat('正在扫描', panel.dataset.mediaScanTarget));
  const retry = () => mediaRunScan(panel, libraryId, btn);
  mediaArmTimeout(panel, () => {
    // A timeout does not cancel the actual scan; do not permit a duplicate task.
    mediaFeedback(panel, 'FAILED', { text: '扫描仍未返回结果，请等待当前任务结束后查看。', kind: 'err' });
  }, 660000);

  mediaInvoke('library_scan', { libraryId }).then((res) => {
    if (res && res.ok) { try { if (typeof window.LumoraHomeRefresh === 'function') window.LumoraHomeRefresh(); } catch {} }
    if (mediaPanelEl !== panel) return;
    if (!res || !res.ok) { mediaScanFail(panel, btn, res, '扫描', retry); return; }
    const scan = (res.data && res.data.result) || {};
    if (res.data && res.data.bridge) {
      mediaShowScanResult(panel, scan, res.data.bridge, res.data.batch, res.data.metadata);
      mediaScanButtons(panel, false);
      const plan = panel.querySelector('[data-media-scan-plan="' + libraryId + '"]');
      if (plan && plan.refreshScanPlan) plan.refreshScanPlan();
      return;
    }
    /* ★ `ME-3-ext`：同一动作内立即桥接 ⇒ `work` 计数增加、`media_file.work_id` 回填 */
    mediaInvoke('media_bridge', { libraryId }).then((bres) => {
      if (mediaPanelEl !== panel) return;
      if (!bres || !bres.ok) { mediaScanFail(panel, btn, bres, '媒体桥接', retry); return; }
      mediaShowScanResult(panel, scan, (bres.data && bres.data.result) || {});
      try { if (typeof window.LumoraHomeRefresh === "function") window.LumoraHomeRefresh(); } catch (e) { /* Home 刷新失败，不得反向污染扫描 OK */ }
      mediaScanButtons(panel, false);
    }).catch(() => mediaScanFail(panel, btn, null, '媒体桥接', retry));
  }).catch(() => mediaScanFail(panel, btn, null, '扫描', retry));
}

function mediaScanButtons(panel, busy) {
  panel.mediaScanBusy = busy;
  panel.querySelectorAll('[data-media-scan-run]').forEach(button => {
    button.disabled = busy || button.dataset.mediaScanAvailable !== 'true';
  });
  panel.querySelectorAll('[data-media-match-run]').forEach(button => { button.disabled = busy; });
}

/* ==== Lumora 1.0 · G-A / E-2：TMDB 元数据匹配（既有面板内的最小入口） ==================
 * 允许的 IPC：**仅** `work_match` 一条（契约 §4.2 v1.6），仍经 `mediaInvoke`（统一出口）。
 * ⛔ 不新增 CSS 类（只用既有 `pop-*`）；⛔ 不改 `index.html`；⛔ 不新增面板状态值。
 */

/** ★★ `outcome` → 中文文案（裁定 §C：UI **必须能区分**四类结局）。
 *  ⛔ 凭据无效 **不得**伪装成「没有匹配结果」—— 两者文案与 `kind` 均不同。 */
const MEDIA_MATCH_OUTCOME_TEXT = {
  matched: { text: '已匹配并写入元数据', kind: 'ok' },
  locked: { text: '该作品已确认 / 已忽略 ⇒ 跳过自动匹配', kind: 'ok' },
  skipped_kind: { text: '「其他 / 家庭影像」不发起 TMDB 请求', kind: 'ok' },
  no_key: { text: '未配置 TMDB API Key ⇒ 已跳过（未改动数据）', kind: 'err' },
  auth_failed: { text: '凭据无效（TMDB 返回 401/403）⇒ 请检查 API Key', kind: 'err' },
  network_failed: { text: '网络失败 ⇒ 请检查网络后重试', kind: 'err' },
  server_failed: { text: 'TMDB 服务异常 ⇒ 请稍后重试', kind: 'err' },
  not_found: { text: '未找到作品（TMDB 无匹配结果）', kind: 'err' },
  conflict: { text: '需要人工消歧（多个候选，未自动选择）', kind: 'err' },
};

/** 匹配区块：输入 `workId`（`movie:12` 形态）＋「匹配元数据」按钮 ＋ 结果槽。 */
function mediaMatchBlock(panel) {
  const wrap = document.createElement('div');
  wrap.setAttribute('data-media-match', '1');

  wrap.appendChild(mediaSectionTitle('元数据匹配（TMDB）'));

  const row = document.createElement('div');
  row.className = 'pop-row';
  const input = document.createElement('input');
  input.setAttribute('data-media-match-input', '1');
  input.setAttribute('placeholder', '作品 ID，如 movie:12');
  input.className = 'pop-input';
  row.appendChild(input);

  const btn = mediaButton('匹配元数据', true);
  btn.setAttribute('data-media-match-run', '1');
  onMediaClick(btn, () => mediaRunMatch(panel, input.value, btn));
  row.appendChild(btn);
  wrap.appendChild(row);

  const out = document.createElement('div');
  out.setAttribute('data-media-match-result', '1');
  wrap.appendChild(out);
  wrap.appendChild(mediaNote('★ 已锁定字段不会被覆盖；已确认作品不重复抓取；「其他 / 家庭影像」不发起请求。'));
  return wrap;
}

/** ★ 用户触发匹配：`work_match` → 展示**四类可区分**结果。⛔ 不自动重试（`D-T5-3` 同律）。 */
function mediaRunMatch(panel, workId, btn) {
  const raw = String(workId || '').trim();
  const out = mediaSlot(panel, '[data-media-match-result]');
  if (!raw) { mediaFeedback(panel, 'FAILED', { text: '请填写作品 ID（如 movie:12）', kind: 'err' }); return; }

  btn.disabled = true;
  mediaFeedback(panel, 'LOADING', { text: '正在匹配…' });
  if (out) out.replaceChildren(mediaStat('匹配', '进行中…'));
  const retry = () => mediaRunMatch(panel, raw, btn);
  mediaArmTimeout(panel, () => { if (btn) btn.disabled = false; mediaTimeout(panel, out, '匹配', retry); });

  mediaInvoke('work_match', { workId: raw }).then((res) => {
    if (mediaPanelEl !== panel) return;
    btn.disabled = false;
    if (!res || !res.ok) {
      const code = res && res.error && res.error.code;
      mediaFeedback(panel, 'FAILED', { text: '匹配失败：' + mediaErrText(code), kind: 'err' });
      if (out) out.replaceChildren();
      if (mediaRetryable(code)) mediaRetry(panel, retry);
      return;
    }
    const r = (res.data && res.data.result) || {};
    const tpl = MEDIA_MATCH_OUTCOME_TEXT[r.outcome] || { text: '匹配结束（' + String(r.outcome) + '）', kind: 'err' };
    if (out) {
      out.replaceChildren(
        mediaStat('结果', tpl.text),
        mediaStat('状态', String(r.status || '')),
        mediaStat('TMDB', r.tmdbId ? ('#' + r.tmdbId) : '—'),
        mediaStat('写入字段', (r.writtenFields || []).length ? (r.writtenFields || []).join('、') : '（无）'),
      );
      if ((r.candidates || []).length) {
        out.appendChild(mediaStat('候选', (r.candidates || []).map((c) => '#' + c).join('、')));
      }
    }
    mediaFeedback(panel, r.outcome === 'matched' ? 'OK' : 'FAILED', { text: tpl.text, kind: tpl.kind });
  }).catch(() => {
    if (mediaPanelEl !== panel) return;
    btn.disabled = false;
    mediaFeedback(panel, 'FAILED', { text: '匹配失败：' + mediaErrText('internal'), kind: 'err' });
    if (out) out.replaceChildren();
    mediaRetry(panel, retry);
  });
}

/** 失败分支（`F-8`：文案按 `code` 映射，⛔ 不直渲 Rust 原始串）。
 *  ★ `MP-6`：`busy` 保持 `LOADING`（「等待中…」）＋ 恢复按钮 ＋ 交付「重试」入口；
 *    ⛔ **不自动重试**（`D-T5-3`）⇒ 终态由**用户动作**或 `MP-5` 超时达成。
 *  `retry` = 重新调用**该分支原函数**（⛔ 不新增 IPC）。 */
function mediaScanFail(panel, btn, res, stage, retry) {
  if (mediaPanelEl !== panel) return;
  mediaScanButtons(panel, false);
  if (mediaPanelEl !== panel) return;
  const code = res && res.error && res.error.code;
  const result = mediaSlot(panel, '[data-media-scan-result]');
  if (code === 'busy') {
    const nextAt = res?.error?.detail?.nextAt;
    mediaFeedback(panel, 'LOADING', { text: nextAt ? '数据源正在冷却，可在 ' + new Date(nextAt).toLocaleString() + ' 后扫描下一批' : mediaErrText('busy') + '；请等待当前任务结束后重试', kind: 'err' });
    if (result) result.replaceChildren(mediaStat(stage, '等待中…'));
    if (retry && mediaRetryable(code)) mediaRetry(panel, retry);
    mediaArmTimeout(panel, () => mediaTimeout(panel, result, stage, retry));
    return;
  }
  const message = mediaMutationError(res);
  mediaFeedback(panel, 'FAILED', { text: stage + '失败：' + message, kind: 'err' });
  if (result) {
    result.replaceChildren();
    const manage = mediaButton('检查数据源 / 视频目录', false);
    onMediaClick(manage, () => {
      const sourceId = btn.closest('[data-media-scan-library-id]')?.dataset.mediaScanSourceId;
      toggleMediaPanel($('#settingsLibrary [data-action="source-webdav"]'));
      if (mediaPanelEl && sourceId) mediaPanelEl.dataset.mediaSelectedSource = sourceId;
    });
    result.appendChild(manage);
  }
  if (retry && mediaRetryable(code)) mediaRetry(panel, retry);
}

/** 结果展示（`R-4.3` / `R-4.4` / `R-4.7`）：scan 键位子集 ＋ bridge 统计；
 *  ★ `partial === true` **必须提示**；★ 空目录 ⇒ `EMPTY`（⛔ 不得显示为成功或失败）。 */
function mediaShowScanResult(panel, scan, bridge, batch, metadata) {
  const result = mediaSlot(panel, '[data-media-scan-result]');
  if (!result) return;
  const scanned = Number(scan.scanned) || 0;
  const linked = Number(bridge.linked) || 0;
  const created = Number(bridge.created) || 0;
  const partial = scan.partial === true || (Array.isArray(scan.failedDirs) && scan.failedDirs.length > 0);
  const empty = !partial && (!batch || batch.complete) && (scanned === 0) && (linked === 0) && (created === 0);

  mediaFeedback(panel, partial || batch?.importFailures ? 'FAILED' : batch && !batch.complete ? 'LOADING' : empty ? 'EMPTY' : 'OK');

  const frag = document.createDocumentFragment();
  frag.appendChild(mediaSectionTitle('扫描结果' + (panel.dataset.mediaScanTarget ? ' · ' + panel.dataset.mediaScanTarget : '')));
  frag.appendChild(mediaNote('发现 ' + scanned + ' 个媒体文件 · 新增 ' + created + ' 个作品 · 关联 ' + linked + ' 个文件'));
  if (batch) {
    frag.appendChild(mediaNote(batch.complete ? '本轮分批扫描已完成。' : '本批已入库，续扫位置已保存。可等待定时扫描，或冷却结束后手动扫描下一批。'));
    frag.appendChild(mediaNote('累计发现 ' + batch.totalFiles + ' 个文件 · 已请求 ' + batch.totalDirectories + ' 个目录；分批扫描跳过缺失文件判定。'));
    if (batch.errorStatus) frag.appendChild(mediaNote('远端返回 HTTP ' + batch.errorStatus + '；已停止请求并进入冷却期。'));
    if (batch.importFailures) frag.appendChild(mediaNote(batch.importFailures + ' 个文件入库失败，已保留原续扫位置供重试。'));
  }
  if (metadata) frag.appendChild(mediaNote('自动 TMDB：匹配 ' + (metadata.matched || 0) + ' · 待人工确认 ' + (metadata.review || 0) +
    ' · 待处理 ' + (metadata.remaining == null ? '待重试' : metadata.remaining) +
    (metadata.outcome === 'no_key' ? '；请先配置 TMDB API Key' : metadata.failed ? '；服务请求失败，已延后重试，入库不受影响' : '')));
  const technical = document.createElement('div');
  const scanBox = document.createElement('div');
  scanBox.setAttribute('data-media-scan-stats', '1');
  MEDIA_SCAN_KEYS.forEach((k) => {
    if (scan[k] === undefined) return;
    scanBox.appendChild(mediaStat(k, String(scan[k])));
  });
  technical.appendChild(scanBox);
  if (scan.partial === true) {
    /* ★ `R-4.3`：`partial === true` ⇒ 必须提示「已跳过缺失判定」 */
    frag.appendChild(mediaNote('部分目录未能读取，已跳过缺失文件判定。请检查连接或目录后重试。'));
  }
  if (Array.isArray(scan.failedDirs) && scan.failedDirs.length) {
    frag.appendChild(mediaNote('未枚举成功的目录：' + scan.failedDirs.join(' / ')));
  }

  technical.appendChild(mediaSectionTitle('媒体入库统计'));
  const bridgeBox = document.createElement('div');
  bridgeBox.setAttribute('data-media-bridge-stats', '1');
  MEDIA_BRIDGE_KEYS.forEach((k) => {
    if (bridge[k] === undefined) return;
    bridgeBox.appendChild(mediaStat(k, String(bridge[k])));
  });
  technical.appendChild(bridgeBox);
  frag.appendChild(mediaDetails('查看详细统计', technical));

  if (empty) {
    frag.appendChild(mediaNote('该目录未发现可入库的媒体文件。'));
  } else if (!partial && (!batch || batch.complete)) {
    /* ★ `Q-S6-3` 降级形态：⛔ 不得暗示"立刻可见"（`KI-ME-S6-01`）。`MP-8`：补「即可」；`**` 星号逐字保留（`D-T5-5` 观察项） */
    frag.appendChild(mediaNote('扫描与入库完成。可返回首页，或进入对应频道查看作品。'));
  }

  result.replaceChildren(frag);
  const tag = mediaSlot(panel, '[data-media-state-tag]');
  if (tag) tag.textContent = batch?.importFailures ? '入库不完整 · 待重试' : partial ? '扫描不完整' : batch && !batch.complete ? '本批完成 · 待续扫' : empty ? '扫描完成 · 无媒体' : '扫描完成';
  mediaMsg(panel, partial ? '扫描不完整：部分目录读取失败，请检查数据源后重试' : batch && !batch.complete ? '扫描仍在进行：本批完成，尚有目录待扫描' : empty ? '扫描完成：目录为空' : '扫描完成', partial || (batch && !batch.complete) ? 'err' : 'ok');
}

// Rust scheduler event: refresh real library data even when the settings page is closed.
function mediaScheduledScanFinished(event) {
  const data = event.payload || event.detail || {};
  if (data.batch && typeof data.batch.matched === 'number' && !data.result) {
    tmdbRefreshLibrary().then(() => {
      if (mediaPanelEl && mediaPanelEl.dataset.mediaPanel === 'scrape') tmdbRenderSettings(mediaPanelEl);
      if (state.mode === 'library') renderGrid(state.view, state.libraryCollection);
      else if (state.mode === 'channel') renderChannel(state.view);
    }).catch(() => {});
    return;
  }
  try { if (typeof window.LumoraHomeRefresh === 'function') window.LumoraHomeRefresh(); } catch {}
  if (!mediaPanelEl) return;
  const plan = mediaPanelEl.querySelector('[data-media-scan-plan="' + Number(data.libraryId) + '"]');
  if (plan && plan.refreshScanPlan) plan.refreshScanPlan();
  if (data.result && !mediaPanelEl.mediaScanBusy) mediaShowScanResult(mediaPanelEl, data.result, data.bridge || {}, data.batch, data.metadata);
}
window.addEventListener('media-scan-completed', mediaScheduledScanFinished);
try {
  const ipc = window.__TAURI_INTERNALS__;
  if (ipc && ipc.transformCallback) ipc.invoke('plugin:event|listen', { event: 'media-scan-completed', target: { kind: 'Any' },
    handler: ipc.transformCallback(mediaScheduledScanFinished) }).catch(() => {});
} catch {}

/* ---------------- `ME-2` 数据源 / 媒体库 ---------------- */

/** 读数据源 → 渲染（`R-3.3`：真实库现有 `source=1` 可见）。 */
function mediaRenderSources(panel) {
  const body = mediaBody(panel);
  if (!body) return;
  const seq = String(Number(panel.dataset.mediaSrcSeq || '0') + 1);
  panel.dataset.mediaSrcSeq = seq;
  mediaFeedback(panel, 'LOADING', { text: '' });
  body.replaceChildren(mediaStat('数据源', '读取中…'));
  /* `Q-T5-A`：读取类 `LOADING` 纳入 `MP-5` 超时兜底（⛔ `mediaRenderLibraries` 不写状态 ⇒ 不涉及） */
  mediaArmTimeout(panel, () => {
    mediaFeedback(panel, 'FAILED', { text: '数据源读取超时：' + mediaErrText('internal'), kind: 'err' });
    body.replaceChildren(mediaStat('数据源', mediaErrText('internal')));
    mediaRetry(panel, () => mediaRenderSources(panel));
  });

  mediaInvoke('source_list', {}).then((res) => {
    if (mediaPanelEl !== panel || panel.dataset.mediaSrcSeq !== seq) return;
    if (!res || !res.ok) {
      const code = res && res.error && res.error.code;
      mediaFeedback(panel, 'FAILED', { text: '数据源读取失败：' + mediaErrText(code), kind: 'err' });
      body.replaceChildren(mediaStat('数据源', mediaErrText(code)));
      if (mediaRetryable(code)) mediaRetry(panel, () => mediaRenderSources(panel));
      return;
    }
    const sources = (res.data && res.data.sources) || [];
    /* `EMPTY`（成功但列表为空）与 `FAILED`（ok=false）语义分离（F-6） */
    if (sources.length) mediaFeedback(panel, 'OK', { text: '', label: '已载入' });
    else mediaFeedback(panel, 'EMPTY', { text: '', label: '尚无数据源' });
    mediaPaintSources(panel, sources);
  }).catch(() => {
    if (mediaPanelEl !== panel || panel.dataset.mediaSrcSeq !== seq) return;
    mediaFeedback(panel, 'FAILED', { text: '数据源读取失败：' + mediaErrText('internal'), kind: 'err' });
    body.replaceChildren(mediaStat('数据源', mediaErrText('internal')));
    mediaRetry(panel, () => mediaRenderSources(panel));
  });
}

function mediaRenderLibraries(panel, sourceId) {
  const holder = mediaSlot(panel, '[data-media-library-holder]');
  if (!holder) return;
  if (!sourceId) { holder.replaceChildren(mediaNote('先选择数据源')); return; }
  const seq = String(Number(panel.dataset.mediaLibSeq || '0') + 1);
  panel.dataset.mediaLibSeq = seq;
  holder.replaceChildren(mediaStat('媒体库', '读取中…'));

  mediaInvoke('library_list', { sourceId }).then((res) => {
    if (mediaPanelEl !== panel || panel.dataset.mediaLibSeq !== seq) return;
    if (!res || !res.ok) {
      holder.replaceChildren(mediaStat('媒体库', mediaErrText(res && res.error && res.error.code)));
      return;
    }
    mediaPaintLibraries(panel, holder, sourceId, (res.data && res.data.libraries) || []);
  }).catch(() => {
    if (mediaPanelEl !== panel || panel.dataset.mediaLibSeq !== seq) return;
    holder.replaceChildren(mediaStat('媒体库', mediaErrText('internal')));
  });
}

function mediaPaintSources(panel, sources) {
  const body = mediaBody(panel);
  if (!body) return;
  mediaFeedback(panel, sources.length ? 'OK' : 'EMPTY', { label: sources.length ? '已载入' : '尚无数据源' });

  /* 选定源：沿用已选；失效则取首个启用源（无源 ⇒ 空） */
  let sel = panel.dataset.mediaSelectedSource || '';
  if (sources.length && !sources.some((s) => String(s.id) === sel)) {
    sel = String((sources.find((s) => s.enabled) || sources[0]).id);
  }
  if (!sources.length) sel = '';
  panel.dataset.mediaSelectedSource = sel;
  const selected = sources.find(s => String(s.id) === sel);
  panel.dataset.mediaSelectedSourceKind = selected ? selected.kind : 'local';
  panel.mediaSources = sources;
  // Invalidate in-flight detail reads when switching to another source or a form.
  panel.dataset.mediaLibSeq = String(Number(panel.dataset.mediaLibSeq || '0') + 1);

  const frag = document.createDocumentFragment();
  const toolbar = document.createElement('div');
  toolbar.className = 'media-toolbar';
  toolbar.appendChild(mediaNote('先选择数据源，再管理其中的视频目录。'));
  const add = mediaButton('＋ 添加数据源', true);
  add.setAttribute('data-media-add-source', '1');
  onMediaClick(add, () => mediaSourceForm(panel));
  toolbar.appendChild(add);
  frag.appendChild(toolbar);
  const layout = document.createElement('div');
  layout.className = 'media-source-layout';
  const list = document.createElement('div');
  list.className = 'media-source-list';
  list.setAttribute('data-media-source-list', '1');
  if (!sources.length) {
    list.appendChild(mediaNote('尚无数据源'));
  } else {
    sources.forEach((s) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'media-source-item';
      const name = document.createElement('b');
      name.textContent = s.name;
      card.append(name, mediaNote((s.kind === 'webdav' ? 'WebDAV / OpenList' : '本地文件夹') + ' · ' + (s.enabled ? '已启用' : '已禁用')));
      card.setAttribute('data-media-source-id', String(s.id));
      card.setAttribute('aria-pressed', String(String(s.id) === sel));
      onMediaClick(card, () => {
        panel.dataset.mediaSelectedSource = String(s.id);
        mediaMsg(panel, '');
        mediaPaintSources(panel, sources);
        mediaSlot(panel, '[data-media-source-id="' + s.id + '"]').focus({ preventScroll: true });
      });
      list.appendChild(card);
    });
  }
  layout.appendChild(list);
  const detail = document.createElement('div');
  detail.className = 'media-source-detail';
  if (selected) {
    const head = document.createElement('div');
    head.className = 'media-toolbar';
    head.appendChild(mediaSectionTitle(selected.name));
    const edit = mediaButton('编辑数据源', false);
    edit.setAttribute('data-media-edit-source', String(selected.id));
    onMediaClick(edit, () => mediaSourceForm(panel, selected));
    head.appendChild(edit);
    detail.append(head, mediaNote(selected.enabled ? '已启用' : '数据源已禁用，请在编辑中启用后扫描。'));
    if (selected.kind === 'webdav') detail.appendChild(mediaPath(selected.baseUrl || '尚未配置地址'));
    if (selected.kind === 'webdav') detail.appendChild(mediaNote(selected.credentialsConfigured
      ? '认证凭据已配置' : '未保存本机认证凭据；需要登录的服务器请先编辑并保存用户名、密码。'));
    if (selected.kind === 'webdav') {
      const state = selected.lastError ? mediaWebDavStatus(selected.lastError) :
        selected.lastOnlineAt ? '连接成功 · ' + new Date(selected.lastOnlineAt * 1000).toLocaleString() : '尚未验证连接';
      const connectionStatus = mediaNote(state);
      connectionStatus.setAttribute('data-media-connection-status', String(selected.id));
      detail.appendChild(connectionStatus);
      const verify = mediaButton('验证 WebDAV 连接', false);
      verify.setAttribute('data-media-source-verify', String(selected.id));
      onMediaClick(verify, () => mediaVerifySource(panel, selected, verify));
      detail.appendChild(verify);
    } else {
      detail.appendChild(mediaNote(selected.lastError ? '最近扫描失败或不完整，请检查目录后重试。' :
        selected.lastOnlineAt ? '最近成功扫描：' + new Date(selected.lastOnlineAt * 1000).toLocaleString() : '尚未扫描此数据源'));
    }
    detail.appendChild(mediaSectionTitle('视频目录'));
    const libHolder = document.createElement('div');
    libHolder.setAttribute('data-media-library-holder', '1');
    const wizard = document.createElement('div');
    wizard.setAttribute('data-media-wizard', '1');
    detail.append(libHolder, wizard);
  } else {
    detail.append(mediaSectionTitle('连接你的媒体'), mediaNote('添加本地文件夹或 WebDAV / OpenList 数据源，然后指定视频目录。'));
  }
  layout.appendChild(detail);
  frag.appendChild(layout);
  body.replaceChildren(frag);
  if (selected) mediaRenderLibraries(panel, Number(sel));
}

function mediaSourceForm(panel, source) {
  const body = mediaBody(panel);
  if (!body) return;
  panel.dataset.mediaLibSeq = String(Number(panel.dataset.mediaLibSeq || '0') + 1);
  mediaMsg(panel, '');
  mediaFeedback(panel, 'IDLE', { label: source ? '编辑' : '添加' });
  const frag = document.createDocumentFragment();
  const back = mediaButton('‹ 返回数据源', false);
  back.setAttribute('data-media-source-back', '1');
  onMediaClick(back, () => {
    if (panel.dataset.mediaState === 'LOADING') return;
    mediaMsg(panel, '');
    mediaPaintSources(panel, panel.mediaSources || []);
    mediaSlot(panel, '[data-media-add-source]').focus({ preventScroll: true });
  });
  frag.append(back, mediaSectionTitle(source ? '编辑数据源' : '添加数据源'));
  if (source) {
    frag.appendChild(mediaSourceEditor(panel, source));
    body.replaceChildren(frag);
    return;
  }
  const nameInput = mediaInput('数据源名称', '');
  nameInput.setAttribute('data-media-new-source-name', '1');
  frag.appendChild(mediaField('名称', nameInput));

  /* 种类选择：⛔ **只有** `local` / `webdav` 两项（一期 `M-1` 的 `openlist`/`smb` 仍不开放） */
  const kindWrap = document.createElement('div');
  kindWrap.setAttribute('data-media-new-source-kind', 'local');
  const kindLocal = mediaButton('本地', true);
  kindLocal.setAttribute('data-media-new-source-kind-local', '1');
  const kindDav = mediaButton('WebDAV', false);
  kindDav.setAttribute('data-media-new-source-kind-webdav', '1');
  onMediaClick(kindLocal, () => mediaSetNewSourceKind(panel, 'local'));
  onMediaClick(kindDav, () => mediaSetNewSourceKind(panel, 'webdav'));
  kindWrap.appendChild(kindLocal);
  kindWrap.appendChild(kindDav);
  frag.appendChild(kindWrap);

  /* WebDAV 连接字段；密码通过独立凭据参数加密保存，不写 config。 */
  const davWrap = document.createElement('div');
  davWrap.setAttribute('data-media-new-source-dav', '1');
  davWrap.style.display = 'none';
  const baseUrlInput = mediaInput('完整 WebDAV 地址（如 http://host:5244/dav）', '');
  baseUrlInput.setAttribute('data-media-new-source-baseurl', '1');
  const secretRefInput = mediaInput('凭据引用 secretRef（可选；密码不入库）', '');
  secretRefInput.setAttribute('data-media-new-source-secretref', '1');
  davWrap.appendChild(mediaField('服务器地址', baseUrlInput));
  const userInput = mediaInput('WebDAV 用户名（需要认证时填写）', '');
  userInput.setAttribute('data-media-new-source-username', '1');
  const passwordInput = mediaInput('WebDAV 密码（加密保存，不写入数据库）', '');
  passwordInput.type = 'password';
  passwordInput.autocomplete = 'new-password';
  passwordInput.setAttribute('data-media-new-source-password', '1');
  davWrap.append(mediaField('用户名', userInput), mediaField('密码', passwordInput));
  davWrap.appendChild(mediaNote('地址填写完整 URL：协议、主机、端口和 WebDAV 路径都写在此处；端口不另设字段。媒体目录稍后单独选择。保存配置不会验证服务器连接。OpenList 使用其 WebDAV 地址。密码在本机加密保存。'));
  davWrap.appendChild(mediaDetails('高级：使用已有凭据引用', mediaField('凭据引用（与用户名 / 密码二选一）', secretRefInput)));
  frag.appendChild(davWrap);

  const createBtn = mediaButton('创建本地数据源', true);
  createBtn.setAttribute('data-media-new-source', '1');
  onMediaClick(createBtn, () => mediaCreateSource(panel, nameInput, createBtn));
  frag.appendChild(createBtn);
  body.replaceChildren(frag);
  nameInput.focus({ preventScroll: true });
}

// Only fixed validation messages are displayed; provider errors may contain credentials.
function mediaMutationError(res) {
  const message = res && res.error && res.error.message;
  const safe = [
    '本地媒体库须使用绝对目录路径', '目录不存在或无法访问，请重新选择目录',
    '请选择视频所在的文件夹，不能把视频文件作为媒体库根目录',
    'WebDAV 根目录须填写相对服务器基址的目录，例如 / 或 电影，不是本地路径或完整 URL',
    'WebDAV 地址须包含 http:// 或 https://、端口及路径', 'WebDAV 仅支持 HTTP 或 HTTPS 地址',
    'WebDAV 基址不能包含认证信息、查询参数或片段', '请填写完整的 WebDAV 地址',
    '请填写 WebDAV 用户名和密码', '凭据安全保存失败，请重试',
    '配置或凭据安全保存失败，请检查地址及用户名',
    '修改认证用户名时请同时填写新密码',
    '无法读取 WebDAV 凭据，请在数据源设置中重新保存用户名和密码',
    '数据源或媒体库已禁用，请先启用再扫描',
  ];
  if (res && res.error && res.error.code === 'source_unreachable' && typeof message === 'string') {
    if (/401|403|认证失败/.test(message)) return 'WebDAV 认证失败，请检查用户名、密码及目录访问权限';
    if (/404|路径不存在/.test(message)) return 'WebDAV 目录不存在，请检查服务器基址与视频目录';
  }
  return safe.includes(message) ? message : mediaErrText(res && res.error && res.error.code);
}

function mediaSaveSettings(panel, command, args, button, done) {
  button.disabled = true;
  mediaFeedback(panel, 'LOADING', { text: '' });
  mediaInvoke(command, args).then(res => {
    if (mediaPanelEl !== panel) return;
    button.disabled = false;
    if (!res || !res.ok) {
      mediaFeedback(panel, 'FAILED', { text: '保存失败：' + mediaMutationError(res), kind: 'err' });
      return;
    }
    mediaFeedback(panel, 'OK', { text: '设置已保存', kind: 'ok' });
    done();
  }).catch(() => {
    if (mediaPanelEl !== panel) return;
    button.disabled = false;
    mediaFeedback(panel, 'FAILED', { text: '保存失败：' + mediaErrText('internal'), kind: 'err' });
  });
}

function mediaSourceEditor(panel, source) {
  const box = document.createElement('div');
  box.setAttribute('data-media-source-editor', String(source.id));
  const name = mediaInput('数据源名称', source.name);
  box.appendChild(mediaField('名称', name));
  let base, user, pass;
  if (source.kind === 'webdav') {
    base = mediaInput('完整 WebDAV 地址，如 http://127.0.0.1:5244/dav', source.baseUrl);
    user = mediaInput('WebDAV 用户名', source.username);
    pass = mediaInput('新密码（留空保留已有凭据）', '');
    pass.type = 'password'; pass.autocomplete = 'new-password';
    box.append(mediaField('服务器地址', base), mediaField('用户名', user), mediaField('新密码', pass), mediaNote(source.credentialsConfigured ? '已保存本机加密凭据' : '如需认证，请填写用户名与密码；已有外部凭据引用将保留'));
  }
  const save = mediaButton('保存数据源', true);
  onMediaClick(save, () => {
    if (!name.value.trim()) { mediaMsg(panel, '请填写数据源名称'); return; }
    const patch = { name: name.value.trim() };
    if (base) {
      patch.config = JSON.stringify({ baseUrl: base.value.trim(), username: user.value.trim() });
      if (pass.value) {
        if (!user.value.trim()) { mediaMsg(panel, '请填写 WebDAV 用户名'); return; }
        patch.credentials = { username: user.value.trim(), password: pass.value };
      }
    }
    mediaSaveSettings(panel, 'source_update', { id: source.id, patch }, save, () => mediaRenderSources(panel));
  });
  const toggle = mediaButton(source.enabled ? '禁用数据源' : '启用数据源', false);
  onMediaClick(toggle, () => mediaSaveSettings(panel, 'source_update', { id: source.id, patch: { enabled: !source.enabled } }, toggle, () => mediaRenderSources(panel)));
  box.append(save, toggle);
  return box;
}

function mediaEditLibrary(panel, library) {
  const slot = mediaSlot(panel, '[data-media-wizard]');
  if (!slot) return;
  const name = mediaInput('媒体库名称', library.name);
  const root = mediaInput(panel.dataset.mediaSelectedSourceKind === 'webdav' ? 'WebDAV 相对目录，或 /' : '视频所在文件夹的绝对路径', library.rootPath);
  const rootField=mediaField('视频目录', root);
  if(panel.dataset.mediaSelectedSourceKind !== 'webdav'){
    const choose=mediaButton('选择文件夹',false);choose.setAttribute('data-media-library-choose','1');
    onMediaClick(choose,()=>mediaChooseLocalDirectory(root,(path,message)=>{if(path){root.value=path;mediaMsg(panel,'已选择目录：'+path,'ok');}else mediaMsg(panel,message||'请选择目录','err');}));
    rootField.appendChild(choose);
  }
  const save = mediaButton('保存媒体库', true);
  onMediaClick(save, () => {
    if (!name.value.trim() || !root.value.trim()) { mediaMsg(panel, '请填写名称与目录'); return; }
    const selection = mediaDirectorySelection(root.value, panel.dataset.mediaSelectedSourceKind);
    // Show the corrected folder and require a second click before saving an edited root.
    if (selection.file) {
      root.value = selection.root;
      mediaMsg(panel, '已改为视频所在文件夹：' + selection.root + '。确认目录后再次点击保存。', 'ok');
      return;
    }
    mediaSaveSettings(panel, 'library_update', { id: library.id, patch: { name: name.value.trim(), rootPath: selection.root } }, save, () => {
      slot.replaceChildren();
      mediaRenderLibraries(panel, library.sourceId);
    });
  });
  const cancel = mediaButton('取消', false);
  onMediaClick(cancel, () => slot.replaceChildren());
  slot.replaceChildren(mediaSectionTitle('编辑媒体库'), mediaField('名称', name), rootField, save, cancel);
  name.focus({ preventScroll: true });
}

function mediaPaintLibraries(panel, holder, sourceId, libs) {
  const frag = document.createDocumentFragment();
  const wrap = document.createElement('div');
  wrap.setAttribute('data-media-library-list', '1');
  if (!libs.length) {
    wrap.appendChild(mediaNote('该数据源下尚无媒体库'));
  } else {
    libs.forEach((lb) => {
      const card = mediaCard(String(lb.name), lb.enabled ? '已启用' : '已禁用');
      card.classList.add('media-library-row');
      card.appendChild(mediaPath(lb.rootPath));
      card.setAttribute('data-media-library-id', String(lb.id));
      wrap.appendChild(card);
      const actions = document.createElement('div');
      actions.className = 'media-row-actions';
      {
        /* ★★ 禁用代替删除（`R-3.8`）：`library_update` 仅传 `{ enabled:false }`，⛔ 无 delete 控件 */
        const btn = mediaButton(lb.enabled ? '禁用' : '启用', false);
        btn.setAttribute(lb.enabled ? 'data-media-library-disable' : 'data-media-library-enable', String(lb.id));
        onMediaClick(btn, () => mediaDisableLibrary(panel, lb, btn));
        actions.appendChild(btn);
      }
      const edit = mediaButton('编辑名称 / 目录', false);
      edit.setAttribute('data-media-library-edit', String(lb.id));
      onMediaClick(edit, () => mediaEditLibrary(panel, lb));
      actions.appendChild(edit);
      const selectedSource = (panel.mediaSources || []).find(source => Number(source.id) === Number(sourceId));
      if (lb.enabled && selectedSource && selectedSource.enabled) {
        const scan = mediaButton('去扫描', true);
        onMediaClick(scan, () => {
          toggleMediaPanel($('#settingsLibrary [data-action="scan"]'));
          if (mediaPanelEl) mediaPanelEl.dataset.mediaSelectedScanLibrary = String(lb.id);
        });
        actions.appendChild(scan);
      }
      card.appendChild(actions);
    });
  }
  frag.appendChild(wrap);

  // One WebDAV connection may expose multiple video directories; do not hide creation after the first.
  {
    const entry = mediaButton(panel.dataset.mediaSelectedSourceKind === 'webdav' ? '新建媒体库（WebDAV 目录）' : '新建媒体库（本地目录）', true);
    entry.setAttribute('data-media-build-library', '1');
    onMediaClick(entry, () => mediaWizard(panel, sourceId, 1, { rootPath: panel.dataset.mediaSelectedSourceKind === 'webdav' ? '/' : '', name: '' }));
    frag.appendChild(entry);
    frag.appendChild(mediaNote('创建前请确认目录；编辑或禁用不会删除已有媒体记录。'));
  }
  holder.replaceChildren(frag);
}

/** ★ `SUPP-WEBDAV-1`：读「新建数据源」的种类（⛔ 只有 `local` / `webdav`，缺省 `local`）。 */
function mediaNewSourceKind(panel) {
  const wrap = mediaSlot(panel, '[data-media-new-source-kind]');
  const k = wrap ? wrap.getAttribute('data-media-new-source-kind') : '';
  return k === 'webdav' ? 'webdav' : 'local';
}

/** ★ `SUPP-WEBDAV-1`：切换种类（切到 `webdav` 才显示基址/凭据引用字段）。 */
function mediaSetNewSourceKind(panel, kind) {
  const k = kind === 'webdav' ? 'webdav' : 'local';
  const wrap = mediaSlot(panel, '[data-media-new-source-kind]');
  if (wrap) wrap.setAttribute('data-media-new-source-kind', k);
  const dav = mediaSlot(panel, '[data-media-new-source-dav]');
  if (dav) dav.style.display = k === 'webdav' ? '' : 'none';
  const btn = mediaSlot(panel, '[data-media-new-source]');
  if (btn) btn.textContent = k === 'webdav' ? '保存 WebDAV 配置（尚未验证）' : '创建本地数据源';
  const bl = mediaSlot(panel, '[data-media-new-source-kind-local]');
  const bd = mediaSlot(panel, '[data-media-new-source-kind-webdav]');
  /* ★ `MP-2`／`D-T5-4`：⛔ 零 CSS 改动 ⇒ 只用**内联**样式（与 `mediaButton` 同口径） */
  if (bl) bl.style.background = k === 'local' ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.05)';
  if (bd) bd.style.background = k === 'webdav' ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.05)';
  mediaMsg(panel, '');
}

/** 新建数据源（`R-3.4` / `R-3.5`）。⛔ 不传任何路径（传 ⇒ `validation_failed`，`C-6-a`）。 */
function mediaCreateSource(panel, input, btn) {
  const name = (input.value || '').trim();
  if (!name) { mediaMsg(panel, '请填写数据源名称'); return; }

  const kind = mediaNewSourceKind(panel);
  /* ★ `W-10`：`local` 的入参 `{ kind:'local', name }` **逐字不变** */
  const args = { kind: kind, name: name };
  if (kind === 'webdav') {
    const baseEl = mediaSlot(panel, '[data-media-new-source-baseurl]');
    const refEl = mediaSlot(panel, '[data-media-new-source-secretref]');
    const baseUrl = ((baseEl && baseEl.value) || '').trim();
    if (!baseUrl) { mediaMsg(panel, 'WebDAV 源：请填写基址'); return; }
    /* config 只保存连接参数，密码走独立 credentials。 */
    args.config = JSON.stringify({ baseUrl: baseUrl });
    const ref = ((refEl && refEl.value) || '').trim();
    if (ref) args.secretRef = ref;
    const userEl = mediaSlot(panel, '[data-media-new-source-username]');
    const passEl = mediaSlot(panel, '[data-media-new-source-password]');
    const username = userEl.value.trim(), password = passEl.value;
    if (username || password) {
      if (!username || !password || ref) { mediaMsg(panel, '请完整填写用户名与密码，或只填写外部凭据引用'); return; }
      args.credentials = { username, password };
    }
  }

  // Keep the password input until success, so a validation failure can be
  // corrected and retried without losing the authentication request.

  btn.disabled = true;
  mediaFeedback(panel, 'LOADING', { text: '' });
  const retry = () => mediaCreateSource(panel, input, btn);
  mediaArmTimeout(panel, () => { btn.disabled = false; mediaTimeout(panel, null, '新建数据源', retry); });

  mediaInvoke('source_create', args).then((res) => {
    if (mediaPanelEl !== panel) return;
    if (!res || !res.ok) {
      const code = res && res.error && res.error.code;
      /* ★ 仅 `webdav` 补一句**静态**提示（⛔ 绝不直渲 `res.error.message` ——
         既有绿灯断言 `S6-D4` 明令「⛔ 不直渲 `AppError.message`」；
         ⛔ 也不用任何服务端文案 ⇒ 从根本上排除凭据回显的可能）。
         `local` 文案**逐字不变**（`W-10`） */
      const extra = kind === 'webdav' && code === 'validation_failed'
        ? '（填写完整地址，例如 http://主机:5244/dav；端口包含在地址中）'
        : '';
      mediaFeedback(panel, 'FAILED', { text: '新建数据源失败：' + mediaErrText(code) + extra, kind: 'err' });
      btn.disabled = false;
      if (mediaRetryable(code)) mediaRetry(panel, retry);
      return;
    }
    mediaFeedback(panel, 'OK', { text: kind === 'webdav' ? 'WebDAV 配置已保存，尚未验证连接' : '本地数据源已创建', kind: 'ok' });
    const savedPassword = mediaSlot(panel, '[data-media-new-source-password]');
    if (savedPassword) savedPassword.value = '';
    if (res.data && res.data.source) panel.dataset.mediaSelectedSource = String(res.data.source.id);
    mediaRenderSources(panel);
  }).catch(() => {
    if (mediaPanelEl !== panel) return;
    mediaFeedback(panel, 'FAILED', { text: '新建数据源失败：' + mediaErrText('internal'), kind: 'err' });
    btn.disabled = false;
    mediaRetry(panel, retry);
  });
}

function mediaWebDavStatus(message) {
  if (/HTTP 401|认证失败|凭据/.test(message)) return '连接失败：认证失败。检查用户名、密码后重试验证。';
  if (/HTTP 403|权限不足/.test(message)) return '连接失败：服务器拒绝读取该目录（权限不足）。';
  if (/HTTP 404|HTTP 410|路径不存在/.test(message)) return '连接失败：WebDAV 地址或目录不存在。';
  if (/连接配置无效/.test(message)) return '连接失败：地址配置无效。';
  return '连接失败：服务器不可达或响应异常。请检查地址、端口和网络后重试。';
}

function mediaVerifySource(panel, source, button) {
  button.disabled = true;
  const connectionStatus = panel.querySelector('[data-media-connection-status="' + source.id + '"]');
  if (connectionStatus) connectionStatus.textContent = '正在验证 WebDAV 连接…';
  const current = () => mediaPanelEl === panel &&
    panel.dataset.mediaSelectedSource === String(source.id) && button.isConnected;
  mediaFeedback(panel, 'LOADING', { text: '' });
  mediaArmTimeout(panel, () => {
    if (!current()) return;
    button.disabled = false;
    if (connectionStatus) connectionStatus.textContent = '连接验证超时，请重试。';
    mediaFeedback(panel, 'FAILED', { text: '连接验证超时，请重试。', kind: 'err' });
  }, 45_000);
  mediaInvoke('source_verify', { sourceId: source.id }, { timeoutMs: 40_000 }).then(res => {
    if (!current()) return;
    button.disabled = false;
    if (!res?.ok || res.data?.verified !== true || res.data?.status !== 207) {
      mediaFeedback(panel, 'FAILED', { text: mediaWebDavStatus(res?.error?.message || ''), kind: 'err' });
    } else {
      mediaFeedback(panel, 'OK', { text: 'WebDAV 连接成功，服务器已通过 PROPFIND 确认目录可读取。', kind: 'ok' });
    }
    mediaRenderSources(panel);
  }).catch(() => {
    if (!current()) return;
    button.disabled = false;
    if (connectionStatus) connectionStatus.textContent = '连接验证失败，请重试。';
    mediaFeedback(panel, 'FAILED', { text: 'WebDAV 连接验证失败，请重试。', kind: 'err' });
  });
}

/** 禁用媒体库（`R-3.8`）：★ 仅 `{ enabled: false }`，⛔ 不传其它字段、⛔ 不删。 */
function mediaDisableLibrary(panel, lib, btn) {
  btn.disabled = true;
  mediaFeedback(panel, 'LOADING', { text: '' });
  const retry = () => mediaDisableLibrary(panel, lib, btn);
  mediaArmTimeout(panel, () => { btn.disabled = false; mediaTimeout(panel, null, '禁用媒体库', retry); });
  mediaInvoke('library_update', { id: lib.id, patch: { enabled: !lib.enabled } }).then((res) => {
    if (mediaPanelEl !== panel) return;
    if (!res || !res.ok) {
      const code = res && res.error && res.error.code;
      mediaFeedback(panel, 'FAILED', { text: '更新失败：' + mediaMutationError(res), kind: 'err' });
      btn.disabled = false;
      if (mediaRetryable(code)) mediaRetry(panel, retry);
      return;
    }
    mediaFeedback(panel, 'OK', { text: lib.enabled ? '媒体库已禁用' : '媒体库已启用', kind: 'ok' });
    mediaRenderLibraries(panel, Number(panel.dataset.mediaSelectedSource));
  }).catch(() => {
    if (mediaPanelEl !== panel) return;
    mediaFeedback(panel, 'FAILED', { text: '禁用失败：' + mediaErrText('internal'), kind: 'err' });
    btn.disabled = false;
    mediaRetry(panel, retry);
  });
}

/** 从路径推导默认库名（仅用于预填，⛔ 不落库）。 */
function mediaDeriveName(path) {
  const parts = String(path || '').replace(/[\\/]+$/, '').split(/[\\/]/);
  return parts[parts.length - 1] || '媒体库';
}

/** UI convenience only: the service still validates an existing directory before saving. */
function mediaDirectorySelection(raw, kind) {
  let root = String(raw || '').trim();
  if (root.startsWith('"') && root.endsWith('"')) root = root.slice(1, -1).trim();
  const file = kind !== 'webdav' && /\.(?:mp4|mkv|avi|mov|wmv|m4v|ts|m2ts|webm|flv|mpg|mpeg|strm)$/i.test(root);
  if (file) {
    const slash = Math.max(root.lastIndexOf('/'), root.lastIndexOf('\\'));
    if (slash >= 0) return { root: root.slice(0, slash + 1), file: true };
  }
  return { root, file: false };
}

/** 打开系统目录选择器的轻量入口。
 * Tauri 的 WebView2 会在 directory input 的 File 对象上提供绝对 path；普通浏览器
 * 没有该能力时仍保留手动输入，并用相对目录名给出明确提示，不会伪造可保存的绝对路径。
 */
function mediaChooseLocalDirectory(input, onPath) {
  const picker=document.createElement('input');
  picker.type='file';picker.setAttribute('webkitdirectory','');picker.setAttribute('directory','');picker.multiple=true;
  picker.onchange=()=>{
    const file=picker.files&&picker.files[0];
    const path=file&&typeof file.path==='string'?file.path:'';
    if(path){
      const slash=Math.max(path.lastIndexOf('/'),path.lastIndexOf('\\'));
      onPath(slash>=0?path.slice(0,slash):path,'');
      return;
    }
    const relative=file&&file.webkitRelativePath?String(file.webkitRelativePath):'';
    const root=relative.split(/[\\/]/)[0]||'';
    onPath('',root?'已选择「'+root+'」，请在 Tauri 窗口中使用绝对路径或直接粘贴目录。':'无法读取所选目录路径，请手动输入。');
  };
  picker.click();
}

/** ★ 三步路径确认（`F-6` / `R-3.7` / `R-3.10`）：① 路径 → ② 名称 → ③ 确认；
 *  每步可「上一步」/「取消」⇒ 回退**零写入**（仅第 ③ 步的「确认创建」才发 `library_create`）。 */
function mediaWizard(panel, sourceId, step, wiz) {
  const slot = mediaSlot(panel, '[data-media-wizard]');
  if (!slot) return;
  mediaMsg(panel, '');

  const frag = document.createDocumentFragment();
  frag.appendChild(mediaSectionTitle('新建媒体库 · 三步确认（' + step + '/3）'));

  if (step === 1) {
    const pathInput = mediaInput(panel.dataset.mediaSelectedSourceKind === 'webdav'
      ? '相对 WebDAV 基址的目录：/ 表示基址，或填写 电影'
      : '视频所在的文件夹，如 D:/Videos（不要填写视频文件）', wiz.rootPath);
    pathInput.setAttribute('data-media-wizard-path', '1');
    const pathField=mediaField('视频目录', pathInput);
    if(panel.dataset.mediaSelectedSourceKind !== 'webdav'){
      const choose=mediaButton('选择文件夹',false);choose.setAttribute('data-media-wizard-choose','1');
      onMediaClick(choose,()=>mediaChooseLocalDirectory(pathInput,(path,message)=>{if(path){pathInput.value=path;wiz.rootPath=path;wiz.name=mediaDeriveName(path);mediaMsg(panel,'已选择目录：'+path,'ok');}else mediaMsg(panel,message||'请选择目录','err');}));
      pathField.appendChild(choose);
    }
    frag.appendChild(pathField);
    const next = mediaButton('下一步', true);
    next.setAttribute('data-media-wizard-next', '1');
    onMediaClick(next, () => {
      const selection = mediaDirectorySelection(pathInput.value, panel.dataset.mediaSelectedSourceKind);
      wiz.rootPath = selection.root;
      wiz.fromFile = selection.file;
      if (!wiz.rootPath) { mediaMsg(panel, '请填写媒体库根路径'); return; }
      if (!wiz.name) wiz.name = mediaDeriveName(wiz.rootPath);
      mediaWizard(panel, sourceId, 2, wiz);
    });
    frag.appendChild(next);
  } else if (step === 2) {
    const nameInput = mediaInput('媒体库名称', wiz.name);
    nameInput.setAttribute('data-media-wizard-name', '1');
    frag.appendChild(mediaField('名称', nameInput));
    frag.appendChild(mediaNote('路径：' + wiz.rootPath));
    if (wiz.fromFile) frag.appendChild(mediaNote('你粘贴的是视频文件；将扫描它所在的文件夹。请核对目录后再确认。'));
    const back = mediaButton('上一步', false);
    back.setAttribute('data-media-wizard-back', '1');
    onMediaClick(back, () => mediaWizard(panel, sourceId, 1, wiz));
    const next = mediaButton('下一步', true);
    next.setAttribute('data-media-wizard-next', '1');
    onMediaClick(next, () => {
      wiz.name = (nameInput.value || '').trim();
      if (!wiz.name) { mediaMsg(panel, '请填写媒体库名称'); return; }
      mediaWizard(panel, sourceId, 3, wiz);
    });
    frag.appendChild(back);
    frag.appendChild(next);
  } else {
    frag.appendChild(mediaNote('名称：' + wiz.name));
    frag.appendChild(mediaNote('路径：' + wiz.rootPath));
    frag.appendChild(mediaNote(panel.dataset.mediaSelectedSourceKind === 'webdav'
      ? '确认后只保存媒体库目录配置，不代表 WebDAV 已连接。请先验证数据源连接，再扫描目录。'
      : '确认后保存本地媒体库目录配置。随后可在「扫描媒体库」中将视频加入影院。'));
    const back = mediaButton('上一步', false);
    back.setAttribute('data-media-wizard-back', '1');
    onMediaClick(back, () => mediaWizard(panel, sourceId, 2, wiz));
    const okBtn = mediaButton('确认创建', true);
    okBtn.setAttribute('data-media-wizard-confirm', '1');
    onMediaClick(okBtn, () => mediaCreateLibrary(panel, sourceId, wiz, okBtn));
    frag.appendChild(back);
    frag.appendChild(okBtn);
  }

  const cancel = mediaButton('取消', false);
  cancel.setAttribute('data-media-wizard-cancel', '1');
  onMediaClick(cancel, () => { mediaMsg(panel, ''); slot.replaceChildren(); });
  frag.appendChild(cancel);

  slot.replaceChildren(frag);
}

/** 建库（`R-3.7`）：仅第 ③ 步确认后调用；同一数据源可以创建不同视频目录。 */
function mediaCreateLibrary(panel, sourceId, wiz, btn) {
  btn.disabled = true;                               // F-6：LOADING 期间禁用提交
  mediaFeedback(panel, 'LOADING', { text: '' });
  const retry = () => mediaCreateLibrary(panel, sourceId, wiz, btn);
  mediaArmTimeout(panel, () => { btn.disabled = false; mediaTimeout(panel, null, '建库', retry); });
  mediaInvoke('library_create', { sourceId, name: wiz.name, rootPath: wiz.rootPath }).then((res) => {
    if (mediaPanelEl !== panel) return;
    if (!res || !res.ok) {
      const code = res && res.error && res.error.code;
      mediaFeedback(panel, 'FAILED', { text: '建库失败：' + mediaMutationError(res), kind: 'err' });
      btn.disabled = false;
      if (mediaRetryable(code)) mediaRetry(panel, retry);
      return;
    }
    mediaFeedback(panel, 'OK', { text: '媒体库已创建', kind: 'ok' });
    const slot = mediaSlot(panel, '[data-media-wizard]');
    if (slot) slot.replaceChildren();
    mediaRenderLibraries(panel, sourceId);           // 刷新 ⇒ F-11 入口消失
  }).catch(() => {
    if (mediaPanelEl !== panel) return;
    mediaFeedback(panel, 'FAILED', { text: '建库失败：' + mediaErrText('internal'), kind: 'err' });
    btn.disabled = false;
    mediaRetry(panel, retry);
  });
}

/* ---------------- ⌘K 命令面板 ---------------- */

const PALETTE_ACTIONS = [
  { group: '快速操作', icon: '↻', label: '扫描媒体库', hint: 'Phase 2' },
  { group: '快速操作', icon: '＋', label: '新建专辑', hint: 'Phase 4' },
  { group: '快速操作', icon: '✓', label: '运行媒体健康检查', hint: 'Phase 5' },
  { group: '快速操作', icon: '✦', label: '问 JARVIS：今晚看什么', hint: 'Phase 6' },
];

/*
 * 命令面板的作品索引必须跟随运行时片库。
 *
 * `MOCK.WORKS` 在没有真实桥接时仍是有效回退，但桌面端启动后真实作品
 * 会按频道写入 `UI_DATA.scopeWorks`。此前只查 MOCK.WORKS，导致首页已经
 * 显示的作品（例如“熊出没”）无法从 ⌘K 找到。
 */
function paletteLibraryWorks() {
  const byId = new Map();
  const add = (list) => {
    if (!Array.isArray(list)) return;
    list.forEach((work) => {
      if (work && work.id && work.title && !byId.has(work.id)) byId.set(work.id, work);
    });
  };

  const data = (typeof window !== 'undefined' && window.UI_DATA) || null;
  if (data && data.scopeWorks && typeof data.scopeWorks === 'object') {
    Object.keys(data.scopeWorks).forEach((key) => add(data.scopeWorks[key]));
  }
  if (data && data.channelData && typeof data.channelData === 'object') {
    Object.keys(data.channelData).forEach((key) => {
      const channel = data.channelData[key];
      add(channel && channel.heroItems);
      (channel && channel.collections || []).forEach((collection) => add(collection && collection.items));
    });
  }
  add(data && data.continueWorks);
  add(data && data.homeWorks);
  if (!paletteUsesLibrary()) { add(data && data.allWorks); add(MOCK.WORKS); }
  return Array.from(byId.values());
}

function paletteSearchValue(value) {
  return String(value || '').normalize('NFKC').trim().toLocaleLowerCase('zh-CN');
}

function paletteUsesLibrary() {
  return !!(window.LUMORA && typeof window.LUMORA.invokeSafe === 'function');
}

let paletteSearchSeq = 0, paletteSearchTimer = null;
let paletteSearch = { query: '', state: 'idle', works: [], hasMore: false };

function schedulePaletteSearch() {
  clearTimeout(paletteSearchTimer);
  const seq = ++paletteSearchSeq;
  if (!paletteUsesLibrary()) return;
  const query = $('#paletteInput').value;
  paletteSearch = { query: paletteSearchValue(query), state: 'loading', works: [], hasMore: false };
  paintPalette();
  paletteSearchTimer = setTimeout(async () => {
    let res;
    try { res = await mediaInvoke('personal_library', { request: { action: 'search', query } }); } catch { res = null; }
    if (seq !== paletteSearchSeq || $('#paletteMask').hidden) return;
    const valid = res?.ok && Array.isArray(res.data?.works);
    paletteSearch = { query: paletteSearchValue(query), state: valid ? 'ready' : 'error',
      works: valid ? res.data.works : [], hasMore: valid && !!res.data.hasMore };
    paletteSel = 0;
    paintPalette();
  }, 180);
}

function paletteItems(query) {
  const q = paletteSearchValue(query);
  const out = [];

  PALETTE_ACTIONS.forEach((a) => {
    if (!q || a.label.toLowerCase().includes(q)) out.push({ ...a, type: 'action' });
  });

  MOCK.navItems().forEach((n) => {
    if (!q || n.label.toLowerCase().includes(q)) {
      out.push({ group: '跳转', icon: '→', label: n.label, hint: n.key === 'home' ? '首页' : '浏览', type: 'view', key: n.key });
    }
  });

  const works = paletteUsesLibrary() ? (paletteSearch.query === q ? paletteSearch.works : []) : paletteLibraryWorks();
  works.forEach((w) => {
    const fields = [w.title, w.original, w.overview].map(paletteSearchValue);
    if (!q || fields.some((field) => field.includes(q))) {
      out.push({ group: '作品', icon: '▤', label: w.title, hint: [w.year, MOCK.KIND_LABEL[w.kind]].filter(Boolean).join(' · '), type: 'work', id: w.id });
    }
  });

  personalAlbums.forEach((a) => {
    if (!q || a.title.toLowerCase().includes(q)) {
      out.push({ group: '专辑', icon: '▦', label: a.title, hint: `${a.count} 部作品`, type: 'album', id: a.id });
    }
  });

  return out;
}

let paletteSel = 0;
let paletteData = [];

function openPalette() {
  personalRequest({action:'list'}).then(data=>{
    personalAlbums=data.albums;
    if(!$('#paletteMask').hidden) paintPalette();
  }).catch(()=>{});
  $('#paletteMask').hidden = false;
  $('#paletteInput').value = '';
  paletteSel = 0;
  paintPalette();
  schedulePaletteSearch();
  $('#paletteInput').focus();
}

function closePalette() {
  $('#paletteMask').hidden = true;
  clearTimeout(paletteSearchTimer);
  paletteSearchSeq++;
}

function paintPalette() {
  paletteData = paletteItems($('#paletteInput').value);
  if (paletteSel >= paletteData.length) paletteSel = 0;

  const list = $('#paletteList');
  let html = '';
  let lastGroup = null;
  paletteData.forEach((item, i) => {
    if (item.group !== lastGroup) {
      html += `<div class="palette-group">${item.group}</div>`;
      lastGroup = item.group;
    }
    html += `<button class="palette-item${i === paletteSel ? ' is-sel' : ''}" data-i="${i}">
        <span class="k">${item.icon}</span><span>${detailSafeText(item.label)}</span>
        ${item.hint ? `<span class="hint">${detailSafeText(item.hint)}</span>` : ''}
      </button>`;
  });
  if (paletteUsesLibrary() && paletteSearch.state === 'loading') html += '<div class="palette-empty">正在搜索片库…</div>';
  else if (paletteUsesLibrary() && paletteSearch.state === 'error') html += '<div class="palette-empty">暂时无法搜索片库，请重新输入后重试</div>';
  else if (!paletteData.length) html += '<div class="palette-empty">没有匹配的结果</div>';
  if (paletteUsesLibrary() && paletteSearch.hasMore) html += '<div class="palette-empty">已显示前 60 部作品，请输入更完整的片名缩小范围</div>';
  list.innerHTML = html;

  list.querySelectorAll('.palette-item').forEach((btn) => {
    btn.addEventListener('click', () => runPaletteItem(Number(btn.dataset.i)));
    btn.addEventListener('mousemove', () => {
      paletteSel = Number(btn.dataset.i);
      list.querySelectorAll('.palette-item').forEach((b, i) => b.classList.toggle('is-sel', i === paletteSel));
    });
  });
}

function runPaletteItem(i) {
  const item = paletteData[i];
  if (!item) return;
  closePalette();
  if (item.type === 'view') { setView(item.key); return; }
  /* ★ `GAP-3`：命令面板的作品项 ⇒ 统一走 `openDetail()`（数据唯一来源仍是 IPC `work_get`） */
  if (item.type === 'work') { openDetail(item.id); return; }
  if (item.type === 'album') { openPersonal('albums',item.id); return; }
  toast(`${item.label} · ${item.hint}`);
}

function bindPalette() {
  $('#searchBtn').addEventListener('click', openPalette);
  $('#paletteMask').addEventListener('click', (e) => { if (e.target.id === 'paletteMask') closePalette(); });
  $('#paletteInput').addEventListener('input', () => { paletteSel = 0; schedulePaletteSearch(); paintPalette(); });
  $('#paletteInput').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); paletteSel = Math.min(paletteSel + 1, paletteData.length - 1); paintPalette(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); paletteSel = Math.max(paletteSel - 1, 0); paintPalette(); }
    if (e.key === 'Enter') { e.preventDefault(); runPaletteItem(paletteSel); }
  });
}

function invokeWindowCommand(command) {
  const internals = typeof window !== 'undefined' ? window.__TAURI_INTERNALS__ : null;
  if (internals && typeof internals.invoke === 'function') {
    return Promise.resolve(internals.invoke(command, {}));
  }
  const api = typeof window !== 'undefined' ? window.LUMORA : null;
  if (api && typeof api.invokeSafe === 'function') {
    return api.invokeSafe(command, {}).then((res) => {
      if (!res?.ok) throw new Error(res?.error?.message || 'window command failed');
      return res.data;
    });
  }
  return Promise.resolve(null);
}

function setWindowMaximizedIcon(maximized) {
  const button = document.querySelector('[data-window-action="maximize"]');
  if (!button) return;
  button.setAttribute('aria-label', maximized ? '还原' : '最大化');
  button.title = maximized ? '还原' : '最大化';
  button.innerHTML = maximized
    ? '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.25 2.25h5.5v5.5"></path><path d="M7.75 4.25h-5.5v5.5h5.5z"></path></svg>'
    : '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.25" y="2.25" width="7.5" height="7.5" rx=".5"></rect></svg>';
}

function bindWindowChrome() {
  const chrome = document.querySelector('.window-chrome');
  if (!chrome) return;
  const dragRegion = chrome.querySelector('[data-window-drag-region]');
  const reportError = (error) => console.error('[window controls]', error);
  const syncMaximized = () => {
    if (!window.__TAURI_INTERNALS__) return;
    void invokeWindowCommand('plugin:window|is_maximized').then(setWindowMaximizedIcon).catch(reportError);
  };
  window.addEventListener('resize', syncMaximized);
  window.addEventListener('focus', syncMaximized);
  syncMaximized();
  // Match Tauri's native drag-region dispatch: the second press toggles state
  // before another native move loop can consume the double click.
  dragRegion?.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const command = e.detail === 2 ? 'window_toggle_maximize' : 'window_start_dragging';
    void invokeWindowCommand(command).then((maximized) => {
      if (command === 'window_toggle_maximize' && typeof maximized === 'boolean') setWindowMaximizedIcon(maximized);
    }).catch(reportError);
  });
  chrome.querySelectorAll('[data-window-action]').forEach((button) => {
    button.addEventListener('pointerdown', (e) => e.stopPropagation());
    button.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const action = button.dataset.windowAction;
      const command = action === 'minimize' ? 'window_minimize' :
        action === 'maximize' ? 'window_toggle_maximize' : 'window_close';
      void invokeWindowCommand(command).then((maximized) => {
        if (action === 'maximize' && typeof maximized === 'boolean') setWindowMaximizedIcon(maximized);
      }).catch(reportError);
    });
  });
}

/* ---------------- 滚动：首屏退场，内容浮出 + 动态策略 ---------------- */

let scrollLastY = 0;
let scrollTicking = false;

/* Hero 退场曲线：前 30% 几乎保持完整，30%–80% 逐渐融入空间，80% 后只留环境色。
   t = 已滚动距离 / 一屏高度；smoothstep 让两头缓、中间快（不是线性匀速消失）。 */
function heroImgExit(t) {
  if (t <= 0.30) return 0;
  if (t >= 0.80) return 1;
  const u = (t - 0.30) / 0.50;
  return u * u * (3 - 2 * u);
}
function heroTextExit(t) {
  if (t <= 0.15) return 0;
  if (t >= 0.60) return 1;
  const u = (t - 0.15) / 0.45;
  return u * u * (3 - 2 * u);
}

function updateScrollState() {
  scrollTicking = false;
  const nav = $('#nav');
  const y = window.scrollY;
  const vh = window.innerHeight || 1;

  /* 兜底补显放在所有 DOM 写入之前：读几何在前、写类名在后，避免同帧读写抖动。
     它同时覆盖"瞬移滚过"与"载入时浏览器恢复了滚动位置"两种情况。 */
  revealRailsNow();

  nav.classList.toggle('is-solid', state.mode !== 'home' || y > 40);
  if (!['settings','personal','profile','messages'].includes(state.mode) && y > 260 && y > scrollLastY) nav.classList.add('is-hidden');
  else nav.classList.remove('is-hidden');
  scrollLastY = y;

  /* Full Cinema Mode ↔ Cinema Ambient Mode：
     浏览态只冻结前景 KenBurns，空间层继续极慢漂移（见 styles.css 注释）。 */
  const browsing = !['home','channel'].includes(state.mode) || y > vh * 0.72;
  document.body.classList.toggle('mode-ambient', browsing && state.perfMode);

  /* 浏览时暂停轮播：首页 Hero 与频道小 Hero 都不该在你翻内容时"换台"。
     回顶（或回到频道顶部）自动恢复。 */
  if (browsing) {
    if (rotateTimer) stopRotate();
    if (chanTimer) stopChanRotate();
  } else {
    if (state.mode === 'home' && state.autoRotate && !rotateTimer) startRotate();
    if (state.mode === 'channel' && state.autoRotate && !chanTimer) startChanRotate();
  }

  const root = document.documentElement.style;
  if (state.mode === 'home') {
    const t = y / vh;
    root.setProperty('--p-img', heroImgExit(t).toFixed(3));
    root.setProperty('--p-copy', heroTextExit(t).toFixed(3));
    document.body.classList.toggle('hero-exited', t >= 0.6);
  } else {
    root.setProperty('--p-img', '1');
    root.setProperty('--p-copy', '1');
    document.body.classList.toggle('hero-exited', true);
  }
}

/* 只在滚动 / 缩放发生时各跑一次，空闲时不维持 rAF 循环——浏览阶段零 CPU 轮询 */
function bindScroll() {
  const onScroll = () => {
    if (!scrollTicking) { scrollTicking = true; requestAnimationFrame(updateScrollState); }
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  updateScrollState();
}

/* ---------------- 空闲淡出：像放映中的控制层 ---------------- */

let idleTimer = null;

function armIdle() {
  disarmIdle();
  if (document.hidden || !state.idleFade || ['settings','personal','profile','messages'].includes(state.mode) || !!document.querySelector('dialog[open]') || !$('#userMenu').hidden) return;
  idleTimer = setTimeout(() => document.body.classList.add('is-idle'), 4200);
}

function disarmIdle() {
  clearTimeout(idleTimer);
  idleTimer = null;
  document.body.classList.remove('is-idle');
}

function bindIdle() {
  ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart'].forEach((ev) =>
    window.addEventListener(ev, () => {
      document.body.classList.remove('is-idle');
      armIdle();
    }, { passive: true }));
  armIdle();
}

/* ---------------- 窗口比例测试：16:9 / 16:10 / 21:9 ---------------- */

let ratioCurrent = 0;

function positionRatioFrame(r) {
  const frame = $('#ratioFrame');
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let w = vw, h = vw / r;
  if (h > vh) { h = vh; w = vh * r; }
  w = Math.round(w); h = Math.round(h);
  frame.style.width = w + 'px';
  frame.style.height = h + 'px';
  frame.style.left = ((vw - w) / 2) + 'px';
  frame.style.top = ((vh - h) / 2) + 'px';
}

function bindRatio() {
  const seg = $('#ratioSeg');
  const frame = $('#ratioFrame');
  seg.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ratio]');
    if (!btn) return;
    seg.querySelectorAll('button').forEach((b) => b.classList.toggle('is-on', b === btn));
    ratioCurrent = Number(btn.dataset.ratio);
    if (!ratioCurrent) { frame.hidden = true; return; }
    frame.hidden = false;
    positionRatioFrame(ratioCurrent);
  });
  window.addEventListener('resize', () => {
    if (!frame.hidden && ratioCurrent) positionRatioFrame(ratioCurrent);
  });
}

/* ---------------- 快捷键 ---------------- */

function bindShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      $('#paletteMask').hidden ? openPalette() : closePalette();
      return;
    }
    /* ★ `GAP-3`：Esc 先关详情浮层（它在命令面板之上，先到先关） */
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      if (detailEl?.querySelector('[data-still-viewer]')) { detailCloseStill(detailEl); return; }
      if (detailEl) { closeDetail(); return; }
      if (!$('#paletteMask').hidden) { closePalette(); return; }
      if (!$('#userMenu').hidden) { closeUserMenu(true); return; }
      if (state.mode === 'settings') leaveSettings();
      else if (state.mode === 'personal') leavePersonal(true);
      else if (state.mode === 'profile') leaveProfile(true);
      else if (state.mode === 'messages') leaveMessages(true);
      return;
    }
    if (detailEl || !$('#paletteMask').hidden) return;
    if (state.mode !== 'home') return;
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'ArrowRight') { heroPreviewWorkId = null; showHero(state.heroIdx + 1); restartRotate(); }
    if (e.key === 'ArrowLeft') { heroPreviewWorkId = null; showHero(state.heroIdx - 1); restartRotate(); }
    if (e.key.toLowerCase() === 'l') {
      const order = ['center', 'golden', 'auto'];
      state.heroLayout = order[(order.indexOf(state.heroLayout) + 1) % order.length];
      syncLayoutSeg();
      saveCinemaPreferences();
      showHero(state.heroIdx);
      toast('Hero 布局：' + LAYOUT_LABEL[state.heroLayout]);
    }
  });
}

/* ---------------- 启动 ---------------- */

/* 入场：等首帧背景真正解码后再揭开黑幕，避免 FOUC——
   "空间层先出现 / Hero 后加载 / 背景颜色闪一下"，根因都是图还没就绪就揭幕。
   程序化底图（dataURL）瞬间就绪；在线图最多等 2.6s 后兜底揭幕。 */
function revealWhenReady() {
  const w = heroList[state.heroIdx] || heroList[0];
  let done = false;
  const reveal = () => {
    if (done) return;
    done = true;
    requestAnimationFrame(() => {
      document.body.classList.remove('booting');
      document.body.classList.add('booted');
    });
  };
  if (!w) { reveal(); return; }
  const img = new Image();
  img.onload = reveal;
  img.onerror = reveal;
  img.src = Artwork.url(w, 'backdrop', 'heroNear');
  setTimeout(reveal, 2600);
}

function init() {
  loadCinemaPreferences();
  applyMotion();
  syncCinemaControls();
  heroList = MOCK.heroWorks();
  bindWindowChrome();
  buildNav();
  buildHero();
  showHero(0);
  applyAmbient();
  applyDepth();
  applyChannelTheme(null);   /* 首次加载也统一气氛类（首页 = neutral） */
  bindImgFallback();
  startRotate();
  renderHome();
  bindSettings();
  /* 仅在真实 Tauri 运行时后台检查。静态浏览器预览和 UI 套件没有 updater IPC，
     也不应向测试注入额外的 updater_* 调用。设置页仍可手动检查。 */
  bindProfileAndMessages();
  bindChannelManager();
  bindSectionManager();
  bindLayoutSeg();
  bindAmbSeg();
  bindHeroTest();
  bindPalette();
  bindScroll();
  bindRatio();
  bindIdle();
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){stopRotate();stopChanRotate();disarmIdle();}
    else {updateScrollState();armIdle();}
  });
  bindShortcuts();
  Artwork.PerfMonitor.observeImages();   /* Debug 读数：图片加载 / 失败 / 尺寸分布 */

  /* 入场：等首帧背景就绪再揭幕，避免 FOUC */
  revealWhenReady();
  if (window.__TAURI_INTERNALS__) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      updaterResult('updater_health_ready', {}, { timeoutMs: Infinity }).then(() => updaterCheck(true)).catch(() => {});
    }));
  }
  /* Hero 其余大图在空闲时串行预热（不抢首屏带宽） */
  heroWarmRest();

  document.addEventListener('click', (e) => {
    const play = e.target.closest('[data-play]');
    if (play) {
      /* ★ 事件层身份闸门（`R-1` 第二道防线 · HY4 §B.5）：Hero 区且非真实作品 ⇒ ⛔ 静默拦截 */
      if (heroActionBlocked(play)) { e.preventDefault(); return; }
      /* UI-3（STEP-3 接线）：主播放按钮 → 统一编排入口。
         ⚠ Q-S3-3 null 防护：⛔ 不再先 `MOCK.getWork(...).title`（查不到返回 `null` 会抛错）；
         作品名由 `playWork` 内部用 `?.` 可选读取。触发元素 = `[data-play]` 按钮。 */
      e.preventDefault();
      playWork(play.dataset.play, play, play.dataset.episodeId);
      return;
    }
    const detail = e.target.closest('[data-detail]');
    /* ★ `GAP-3`：详情不再是 toast —— 走 `openDetail()`（IPC `work_get`）。
       ⚠ 顺带修掉既有 null 解引用：原写法 `MOCK.getWork(id).title` 在查不到时会抛。 */
    /* ★ 同上闸门：Hero 区且非真实作品 ⇒ ⛔ 不得打开详情（否则会命中不相干的真实影片） */
    if (detail) {
      e.preventDefault();
      if (heroActionBlocked(detail)) return;
      openDetail(detail.dataset.detail);
      return;
    }
    const album = e.target.closest('[data-add-album]');
    if (album) {
      e.preventDefault();
      if (heroActionBlocked(album)) return;
      openAlbumPicker([album.dataset.addAlbum]);
      return;
    }
    /* ★ 第 29 轮 · HY4 §A3：默认 / 自定义大图（最小能力，⛔ 不新增面板、⛔ 不换设计语言）。
       「设为首页大图」只接受**用户明确选择**的真实作品；扫描 / TMDB / 迁移 ⛔ 不得擅自设精选。 */
    const heroSet = e.target.closest('[data-hero-set]');
    if (heroSet) {
      e.preventDefault();
      heroPreviewWorkId = null;
      const ids = heroMode() === 'custom' ? heroCustomIds() : [];
      if (!ids.includes(heroSet.dataset.heroSet)) ids.push(heroSet.dataset.heroSet);
      heroSave({ mode: 'custom', workId: ids[0], workIds: ids });
      heroCustomWork = null;
      heroCustomWorks = [];
      heroApplyCustom();
      if (detailEl?._work) detailRenderWork(detailEl._work);
      toast('已加入首页轮播 · ' + ids.length + ' 部');
      return;
    }
    const heroRemove = e.target.closest('[data-hero-remove]');
    if (heroRemove) {
      e.preventDefault();
      heroPreviewWorkId = null;
      const ids = heroCustomIds().filter(id => id !== heroRemove.dataset.heroRemove);
      heroSave({ mode: ids.length ? 'custom' : 'default', workId: ids[0] || '', workIds: ids });
      ++heroCustomSeq; heroCustomWork = null; heroCustomWorks = [];
      if (ids.length) heroApplyCustom(); else showHero(0);
      if (detailEl?._work) detailRenderWork(detailEl._work);
      toast('已移出首页轮播'); return;
    }
    const heroReset = e.target.closest('[data-hero-reset]');
    if (heroReset) {
      e.preventDefault();
      heroPreviewWorkId = null;
      heroSave({ mode: 'default', workId: '', workIds: [] });
      ++heroCustomSeq; heroCustomWorks = [];
      heroCustomWork = null;
      try { showHero(0); } catch (err) { /* ⛔ 静默 */ }
      toast('已恢复默认大图');
      return;
    }
    const heroLib = e.target.closest('[data-hero-library]');
    if (heroLib) { e.preventDefault(); openSettings('library'); return; }
    const heroRetry = e.target.closest('[data-hero-retry]');
    if (heroRetry) {
      e.preventDefault();
      /* 优先走既有的一次性首页刷新入口；没有就退回重渲染首页 */
      if (typeof window.LumoraHomeRefresh === 'function') {
        try { window.LumoraHomeRefresh(); } catch (err) { renderHome(); }
      } else { renderHome(); }
      return;
    }
    const brand = e.target.closest('.brand');
    if (brand) { e.preventDefault(); setView('home'); }
  });
}

MOCK.probePhotos().then(init);


// Formal Desktop navigation/context seam. Jarvis consumes only this facade.
const lumoraNavigationListeners = new Set();
let lumoraNavigationGuard = async () => true;
function lumoraNavigationChanged(){for(const fn of lumoraNavigationListeners){try{fn();}catch{}}}
window.LumoraNavigationChanged=lumoraNavigationChanged;
window.LumoraNavigation=Object.freeze({
 getState(){return {currentMode:'desktop',currentPage:detailEl?'detail':state.mode,channel:state.channel||null,currentSelection:detailEl?.dataset.detailFor||null};},
 subscribe(fn){lumoraNavigationListeners.add(fn);return ()=>lumoraNavigationListeners.delete(fn);},
 setGuard(fn){lumoraNavigationGuard=typeof fn==='function'?fn:(async()=>true);},
 async navigate(target,args={}){
  if(target==='media'){
   const guard=args.__navigationGuard||lumoraNavigationGuard;
   if(!await guard())throw new Error('navigation_cancelled');
   const r=await window.LUMORA.invoke('work_get',{id:args.id});
   if(!r?.work)throw new Error('not_found');
   if(!await guard())throw new Error('navigation_cancelled');
   const opened=await openDetail(args.id,{navigationGuard:guard});
   if(!opened||detailEl?.dataset.detailFor!==args.id)throw new Error('navigation_cancelled');
  }else if(target==='library'){
   const kind=args.kind||'movie';
   if(!MOCK.navItems().some(n=>n.key===kind)&&!MOCK.channel(kind))throw new Error('not_found');
   closeDetail();openLibrary(kind);
  }else if(target==='home'){closeDetail();setView('home');}
  else throw new Error('navigation_denied');
  lumoraNavigationChanged();
 }
});
