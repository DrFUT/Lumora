/* Lumora · IPC Bridge —— **传输 / 错误 / 生命周期**（P10 · T2.0）
 *
 * 定位：`UI → IPC Bridge → Application Service → Repository → Database` 的第二层（ADR-0024 §1）。
 * UI **只认本文件暴露的接口**，不认数据来源；传输可替换（Tauri IPC ↔ 局域网 HTTP）。
 *
 * ★ T2.0 范围（硬边界，勿越界）：
 *   - ✅ 传输抽象 / 错误归一 / 生命周期
 *   - ❌ **不接任何业务命令**：本文件不硬编码任何 `ipc-contract.md` 命令名，
 *     也不在加载时自动 `invoke`。命令名一律由调用方传入（T2.1 起）。
 *
 * ★ 错误模型（ADR-0024 §4）：**复用契约 §1.3 既有 7 个码，不新增**
 *   `not_found` / `invalid_id` / `validation_failed` / `source_unreachable` / `conflict` / `busy` / `internal`
 *   未分类（含传输不可用、超时、db、sidecar）一律落 `internal` —— 已知代价见 Backlog **B-2**。
 *
 * ★ 类型同步：ts-rs **Deferred**（ADR-0024 §7）→ 本文件用 JSDoc 手写类型，
 *   以 `docs/ipc-contract.md` 为唯一权威。禁止从本文件反推契约。
 *
 * 运行环境：浏览器经典脚本（Tauri WebView2 注入）与 Node `vm`（验收脚本）双兼容。
 */
(function (root) {
  'use strict';

  /* ---------------------------------------------------------------- 1. 常量 */

  /** @typedef {'not_found'|'invalid_id'|'validation_failed'|'source_unreachable'|'conflict'|'busy'|'internal'|'PLAYBACK_PLAYER_NOT_FOUND'|'PLAYBACK_START_FAILED'} ErrorCode */

  /**
   * 契约 §1.3 的错误码。
   * - 前 7 个 = **既有**码，**不得增删**（增删 = 解冻契约）。
   * - 后 2 个 = ★ **T3.3 播放一期授权新增**（`ADD-4` / `Q-B12` / `C-9`）：恰好两个。
   *   ★★ 为什么 bridge 也必须登记：`BridgeError`（`:54`）与 `isAppError`（`:67`）用
   *      **本数组做白名单**，不在表内的 code 会被**静默降级成 `internal`**（`DEFAULT_CODE`）。
   *      播放码若不登记，`PLAYBACK_*` 到 UI 前就丢了 ⇒ `T-3` 状态③④与 `V-6` 全废。
   */
  var ERROR_CODES = [
    'not_found',
    'invalid_id',
    'validation_failed',
    'source_unreachable',
    'conflict',
    'busy',
    'internal',
    /* ★ T3.3 播放一期（授权 ADD-4）—— 恰好两个，⛔ 不得扩展播放器错误体系 */
    'PLAYBACK_PLAYER_NOT_FOUND',
    'PLAYBACK_START_FAILED',
  ];

  var DEFAULT_CODE = 'internal';
  var DEFAULT_TIMEOUT_MS = 15000;

  /** 命令名形态：`domain_action`，snake_case（契约 §1.1）。 */
  var CMD_RE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

  /* ------------------------------------------------------------ 2. AppError */

  /**
   * 契约 §1.3：`AppError { code, message, detail? }`。
   * 用 Error 子类是为了保留堆栈；`isAppError()` 用**鸭子类型**判定，
   * 避免跨 realm（`vm` 沙箱 / iframe）`instanceof` 失效。
   */
  function BridgeError(code, message, detail) {
    var err = new Error(message || code);
    err.name = 'BridgeError';
    err.code = ERROR_CODES.indexOf(code) >= 0 ? code : DEFAULT_CODE;
    if (message) err.message = message;
    if (detail !== undefined) err.detail = detail;
    err.isAppError = true;
    return err;
  }

  /** 是否为契约形状的 AppError（跨 realm 安全）。 */
  function isAppError(value) {
    return (
      !!value &&
      typeof value === 'object' &&
      typeof value.code === 'string' &&
      ERROR_CODES.indexOf(value.code) >= 0
    );
  }

  /** 归一为 `{code,message,detail?}`；非契约错误落 `internal`。 */
  function toAppError(value) {
    if (isAppError(value)) {
      var out = { code: value.code, message: typeof value.message === 'string' ? value.message : value.code };
      if (value.detail !== undefined) out.detail = value.detail;
      return out;
    }
    var detail = value;
    var message =
      (value && typeof value.message === 'string' && value.message) ||
      (typeof value === 'string' && value) ||
      'unknown bridge error';
    var shaped = { code: DEFAULT_CODE, message: message };
    if (detail !== undefined && detail !== null) shaped.detail = detail;
    return shaped;
  }

  /** 抛出的统一入口：若已是 AppError 原样保留 code，否则落 `internal`。 */
  function rejectWith(value) {
    if (isAppError(value)) {
      throw new BridgeError(value.code, value.message, value.detail);
    }
    var shaped = toAppError(value);
    throw new BridgeError(shaped.code, shaped.message, value);
  }

  /* ---------------------------------------------------------- 3. 传输实现 */

  /**
   * Tauri IPC 传输（契约 §1.4：JSON over `invoke`）。
   * v2 的内部入口是 `__TAURI_INTERNALS__.invoke`；同时兼容 `__TAURI__.core.invoke`。
   */
  function createTauriTransport(scope) {
    var host = scope || root;
    function internals() {
      return host.__TAURI_INTERNALS__ || (host.__TAURI__ && host.__TAURI__.core) || null;
    }
    return {
      name: 'tauri',
      available: function () {
        var it = internals();
        return !!(it && typeof it.invoke === 'function');
      },
      invoke: function (cmd, args) {
        var it = internals();
        if (!it || typeof it.invoke !== 'function') {
          return Promise.reject(new BridgeError(DEFAULT_CODE, 'tauri transport unavailable', null));
        }
        return Promise.resolve(it.invoke(cmd, args || {}));
      },
    };
  }

  /**
   * HTTP 传输（局域网伴侣端 / dev sidecar；`architecture.md §10.3`）。
   * 与 Tauri IPC **共用同一套 DTO**：`{cmd, args}` → `{ok:true,data}` | `{ok:false,error:AppError}`。
   */
  function createHttpTransport(options) {
    var opts = options || {};
    var baseUrl = typeof opts.baseUrl === 'string' ? opts.baseUrl : '';
    var fetchFn = opts.fetch || (typeof root.fetch === 'function' ? root.fetch : null);
    return {
      name: 'http',
      available: function () {
        return !!baseUrl && typeof fetchFn === 'function';
      },
      invoke: function (cmd, args) {
        if (!baseUrl || typeof fetchFn !== 'function') {
          return Promise.reject(new BridgeError(DEFAULT_CODE, 'http transport unavailable', null));
        }
        var url = baseUrl.replace(/\/+$/, '') + '/ipc';
        return Promise.resolve(
          fetchFn(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ cmd: cmd, args: args || {} }),
          }),
        )
          .then(function (res) {
            // ⚠ 非 2xx 不尝试解析 body：sidecar 可能返回 HTML 错误页
            if (!res || res.ok === false || (typeof res.status === 'number' && res.status >= 400)) {
              var status = res && typeof res.status === 'number' ? res.status : 0;
              throw new BridgeError(DEFAULT_CODE, 'http status ' + status, { url: url, status: status });
            }
            return Promise.resolve(res.json());
          })
          .then(function (payload) {
            if (payload && payload.ok === false) {
              var e = payload.error || {};
              throw new BridgeError(e.code, e.message, e.detail);
            }
            if (payload && payload.ok === true) return payload.data;
            return payload; // 裸数据（无信封）也接受
          });
      },
    };
  }

  /** 空传输：**永远不可用**。T2.0 用它证明"无后端时 UI 仍能收到 AppError"。 */
  function createNullTransport() {
    return {
      name: 'null',
      available: function () {
        return false;
      },
      invoke: function (cmd) {
        return Promise.reject(
          new BridgeError(DEFAULT_CODE, 'no transport available (T2.0: backend not wired)', { cmd: cmd }),
        );
      },
    };
  }

  /** 传输选择优先级：显式指定 > sidecar URL > Tauri IPC > null。 */
  function pickTransport(options, scope) {
    var opts = options || {};
    if (opts.transport) return opts.transport;
    var sidecarUrl = opts.sidecarUrl || scope.LUMORA_SIDECAR_URL || null;
    if (sidecarUrl) return createHttpTransport({ baseUrl: sidecarUrl, fetch: opts.fetch });
    var tauri = createTauriTransport(scope);
    if (tauri.available()) return tauri;
    return createNullTransport();
  }

  /* --------------------------------------------------------- 4. Bridge 本体 */

  /**
   * @typedef {Object} Bridge
   * @property {string} name
   * @property {string} state                'idle' | 'ready' | 'closed'
   * @property {number} timeoutMs
   * @property {() => Promise<void>} ready
   * @property {(cmd: string, args?: Object) => Promise<any>} invoke
   * @property {(cmd: string, args?: Object) => Promise<{ok:boolean,data?:any,error?:Object}>} invokeSafe
   * @property {(event: string, handler: Function) => () => void} on
   * @property {(event: string, payload?: any) => void} emit
   * @property {() => void} dispose
   */

  /** @param {Object} [options] */
  function createBridge(options) {
    var opts = options || {};
    var scope = opts.root || root;
    var explicit = opts.transport || null;
    var sidecarUrl = opts.sidecarUrl || null;
    var current = explicit || pickTransport(opts, scope);
    var timeoutMs = typeof opts.timeoutMs === 'number' && opts.timeoutMs > 0 ? opts.timeoutMs : DEFAULT_TIMEOUT_MS;

    /**
     * ★★ 传输**惰性解析**（真实 Tauri 窗口踩出来的坑，勿改回创建时一次性解析）：
     * Tauri 的 `append_invoke_initialization_script` 在**文档起始阶段**执行，此时
     * `window.__TAURI_INTERNALS__.invoke` **尚未挂上**（它在后一段初始化脚本里才定义），
     * 一次性解析会**永久**落到 `null` 传输 —— 现象是"页面一切正常但命令永远调不通"。
     * 因此：只要当前是 null 且未显式指定传输，就在每次 invoke / 查询时重新探测。
     */
    function refresh() {
      if (!explicit && current.name === 'null') {
        var again = pickTransport({ sidecarUrl: sidecarUrl, fetch: opts.fetch }, scope);
        if (again.name !== 'null') current = again;
      }
      return current;
    }

    var listeners = Object.create(null);
    var readyPromise = null;

    var bridge = {
      state: 'idle',
      timeoutMs: timeoutMs,
      /** 当前传输名（**实时**，会随 `__TAURI_INTERNALS__` 就绪而升级） */
      get name() {
        return refresh().name;
      },
      /** 传输是否可用（不发起调用）。 */
      isAvailable: function () {
        var t = refresh();
        return typeof t.available === 'function' ? !!t.available() : false;
      },
      /** 强制重新探测传输（一般不需要；`name` / `invoke` 已自动升级）。 */
      refresh: function () {
        return refresh().name;
      },
      /** 生命周期：进入 ready。幂等 —— 多次调用返回同一个 promise。 */
      ready: function () {
        if (bridge.state === 'closed') {
          return Promise.reject(new BridgeError(DEFAULT_CODE, 'bridge disposed', null));
        }
        if (!readyPromise) {
          readyPromise = Promise.resolve().then(function () {
            if (bridge.state === 'idle') bridge.state = 'ready';
          });
        }
        return readyPromise;
      },
      /**
       * 调用一个契约命令。**命令名由调用方给**，本层不预设任何业务命令。
       * @param {string} cmd
       * @param {Object} [args]
       * @returns {Promise<any>} 成功 resolve 数据；失败 reject `BridgeError`（`isAppError()===true`）
       */
      invoke: function (cmd, args, options) {
        var callTimeout = options && options.timeoutMs > 0 ? options.timeoutMs : timeoutMs;
        if (typeof cmd !== 'string' || !CMD_RE.test(cmd)) {
          return Promise.reject(
            new BridgeError('validation_failed', 'invalid command name: ' + String(cmd), { cmd: cmd }),
          );
        }
        if (bridge.state === 'closed') {
          return Promise.reject(new BridgeError(DEFAULT_CODE, 'bridge disposed', { cmd: cmd }));
        }
        var call = Promise.resolve().then(function () {
          return refresh().invoke(cmd, args || {});
        });
        if (callTimeout === Infinity) return call.catch(rejectWith);
        // 超时落 `internal`（B-2：无 timeout 专用码）
        var timer = null;
        var timeout = new Promise(function (_, reject) {
          timer = setTimeout(function () {
            reject(new BridgeError(DEFAULT_CODE, 'invoke timeout after ' + callTimeout + 'ms', { cmd: cmd }));
          }, callTimeout);
        });
        return Promise.race([call, timeout]).then(
          function (value) {
            if (timer) clearTimeout(timer);
            return value;
          },
          function (err) {
            if (timer) clearTimeout(timer);
            rejectWith(err);
          },
        );
      },
      /**
       * 不抛错版本 —— 直接对应 UI 三态 **Loading → Empty → Error**（ADR-0024 §4，不允许白屏）。
       * @returns {Promise<{ok:true,data:any}|{ok:false,error:Object}>}
       */
      invokeSafe: function (cmd, args, options) {
        return bridge.invoke(cmd, args, options).then(
          function (data) {
            return { ok: true, data: data };
          },
          function (err) {
            return { ok: false, error: toAppError(err) };
          },
        );
      },
      /** 事件订阅（契约 §4.3 事件面）。返回退订函数。⚠ T2.0 **未接** Tauri `listen`。 */
      on: function (event, handler) {
        if (typeof event !== 'string' || !event) {
          throw new BridgeError('validation_failed', 'invalid event name', { event: event });
        }
        if (typeof handler !== 'function') {
          throw new BridgeError('validation_failed', 'event handler must be a function', { event: event });
        }
        (listeners[event] || (listeners[event] = [])).push(handler);
        return function unsubscribe() {
          var list = listeners[event] || [];
          var i = list.indexOf(handler);
          if (i >= 0) list.splice(i, 1);
        };
      },
      /** 本地派发（供传输层/未来 event 桥接调用）。 */
      emit: function (event, payload) {
        (listeners[event] || []).slice().forEach(function (fn) {
          try {
            fn(payload);
          } catch (e) {
            /* 单个订阅者出错不影响其他订阅者 —— UI 不允许因事件崩页 */
          }
        });
      },
      /** 生命周期终点。关闭后所有调用落 `internal`。 */
      dispose: function () {
        bridge.state = 'closed';
        readyPromise = null;
        listeners = Object.create(null);
      },
    };

    return bridge;
  }

  /* -------------------------------------------------------------- 5. 导出 */

  root.LumoraBridge = {
    create: createBridge,
    BridgeError: BridgeError,
    isAppError: isAppError,
    toAppError: toAppError,
    ERROR_CODES: ERROR_CODES,
    DEFAULT_CODE: DEFAULT_CODE,
    transports: {
      tauri: createTauriTransport,
      http: createHttpTransport,
      null: createNullTransport,
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
