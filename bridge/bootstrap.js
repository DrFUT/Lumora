/* Lumora · Bootstrap（P10 · T2.0）—— **注入入口**
 *
 * 挂载方式（ADR-0024 §1 · Q-24-8）：**新增 bootstrap 文件，不解除 prototype 冻结**。
 *   → Tauri 侧通过 `WebviewWindow` 初始化脚本注入（`src-tauri/src/lib.rs` 的
 *     `append_invoke_initialization_script`，三个文件按 bridge → compat → bootstrap 顺序拼接）。
 *   → `prototype/index.html` 的 `<script src="data/ui.js">` **一个字都不改**。
 *
 * ★ T2.0 = Phase 1（ADR-0024 §1 阶段表）：安装 bridge 与 compat adapter，
 *     不拉数据、不接业务命令、不碰 `UI_DATA`（它是 P-1 视觉基线的载体）。
 * ★ **T2.4 = Phase 2 起点**：只迁 **继续观看 Rail** 这一块（`UI_DATA.continueWorks`）。
 * ★ **T2.5**：再迁 **Hero** 一块（`UI_DATA.heroWorks` ← `work_hero`）。
 *     其余 16 块**一个都不动**；失败或空结果 **保留 mock**；
 *     ❗ 自动 invoke 只有迁移计划里的命令，且走 `invokeSafe`（失败是预期分支，不写 console）。
 *
 * ★ 幂等：重复执行只安装一次（`__LUMORA_BOOTSTRAP__`）。
 * ★ 静默降级：依赖缺失时**不抛错**，只把失败原因记在 `__LUMORA_BOOTSTRAP__`（UI 行为完全不变）。
 */
(function (root) {
  'use strict';

  /* 幂等闸门：二次注入直接返回 */
  if (root.__LUMORA_BOOTSTRAP__) return;

  var Bridge = root.LumoraBridge;
  var Compat = root.LumoraCompat;

  if (!Bridge || !Compat) {
    // 缺依赖 —— 静默降级。绝不 throw：初始化脚本抛错会连累整个页面。
    root.__LUMORA_BOOTSTRAP__ = { ok: false, reason: 'missing LumoraBridge / LumoraCompat' };
    return;
  }

  root.__LUMORA_BOOTSTRAP__ = true;

  var bridge = Bridge.create({
    root: root,
    sidecarUrl: root.LUMORA_SIDECAR_URL || null,
  });

  /**
   * UI 侧唯一入口。UI 只认 `window.LUMORA`，不认传输、不认后端。
   * T2.1 起业务命令由调用方传入（本文件**不硬编码任何命令名**）。
   */
  /* ------------------------------------------------------------------ T2.4 · Phase 2
     逐块迁移的**状态容器**在这里，迁移**逻辑**在 `bridge/migrate.js`
     （命令字面量只出现在迁移层 —— bridge 三件套保持"命令无关"的不变量）。
  -------------------------------------------------------------------------------- */

  var MIGRATION = { blocks: {}, timings: {}, errors: {} };

  root.LUMORA = {
    version: '0.3.0',
    /** ADR-0024 §1 的阶段号：1 = 保留 UI_DATA；2 = 并存逐块切换；3 = 替换 mock */
    phase: 2,
    bridge: bridge,
    compat: Compat,
    /** ★ T2.4：逐块迁移的**可观测状态**（验收脚本按这个断言，UI 不读它） */
    migration: MIGRATION,
    /** 直接调用契约命令；失败 reject AppError（`isAppError()===true`） */
    invoke: function (cmd, args) {
      return bridge.invoke(cmd, args);
    },
    /** 不抛错版本 —— 对应 UI 三态 Loading → Empty → Error（不允许白屏） */
    invokeSafe: function (cmd, args, options) {
      return bridge.invokeSafe(cmd, args, options);
    },
    /** 生命周期：等待 bridge 就绪 */
    ready: function () {
      return bridge.ready();
    },
    ERROR_CODES: Bridge.ERROR_CODES,
    /** 默认关闭日志 —— P-1 视觉回归断言「console 无错误」，避免噪声 */
    debug: false,
  };

  /* ★ Phase 2 的自动调用：**逐块迁移**（块 ← 命令 的映射全在 `bridge/migrate.js`，
     本文件不点名任何命令）。⚠ 全程不写 console（P-1 断言 console 无 error）——
     失败静默回落 mock。 */
  var migrateBlocks = (typeof root.LumoraMigrate === 'function' && root.LumoraMigrate.BLOCKS) || [];
  try {
    if (typeof root.LumoraMigrate === 'function') {
      root.__LUMORA_MIGRATION_PROMISE__ = root.LumoraMigrate(root.LUMORA, MIGRATION);
    } else {
      MIGRATION.errors.migrate = { code: 'no_migrate_layer' };
      for (var bi = 0; bi < migrateBlocks.length; bi++) MIGRATION.blocks[migrateBlocks[bi]] = 'mock';
    }
  } catch (e) {
    MIGRATION.errors.migrate = { code: 'throw', message: String((e && e.message) || e) };
    for (var bj = 0; bj < migrateBlocks.length; bj++) MIGRATION.blocks[migrateBlocks[bj]] = 'mock';
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
