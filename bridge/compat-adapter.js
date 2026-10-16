/* Lumora · Compatibility Adapter（P10 · T2.0）
 *
 * 作用：把 **IPC 契约数据** 现算成 **UI 当前仍在消费的旧形状**（ADR-0024 §1 · Q-24-6）：
 *
 *   契约命令数据（UiWork[] / UiCollection / MediaInfo）
 *        ↓  compatibility adapter（前端侧现算）
 *   workById / collectionItemsById / mediaInfoById
 *
 * ★ 三条硬边界：
 *   1. 三键 **不进 `ipc-contract.md`**、**不作为长期数据模型暴露** → 契约零改动、不新增命令。
 *   2. 本层是**纯函数、零 IO、零网络** —— 可 100% 单测（继承 Parser / Matcher 的做法）。
 *   3. 本层是**过渡件**，有明确删除条件（见 `DELETION_CONDITION`）。
 *
 * ★ 数据来源必须是**契约命令**的结果（T2.1 起）：
 *     `work_get_many` → workById ／ `collection_items` → collectionItemsById ／
 *     `mediafile_get` → mediaInfoById
 *   而不是后端原样返回旧模型。T2.0 只提供纯函数，**不接命令**（不接业务命令是 T2.0 硬要求）。
 *
 * 消费点：`prototype/mock.js:1087`（mediaInfoById）/ `:1130`（workById）/ `:1208`（collectionItemsById）。
 */
(function (root) {
  'use strict';

  /** 过渡期三键。**不得增加第四键** —— 增加 = 把旧模型固化。 */
  var KEYS = ['workById', 'collectionItemsById', 'mediaInfoById'];

  /**
   * 删除条件（满足即删本文件，不要继续维护）：
   * `prototype/mock.js` 的 1087 / 1130 / 1208 三处消费点改为直读契约数据（T3 前端框架化）。
   */
  var DELETION_CONDITION =
    '当 prototype/mock.js:1087 / :1130 / :1208 不再读取三键（T3 前端框架化完成）时，删除本文件与 bootstrap 中的 compat 挂载。';

  function isObject(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  }

  /**
   * `UiWork[]` → `{ [id]: UiWork }`
   * 无 id 的条目**跳过**（不编造 key）；非数组输入 → `{}`（不是 null，UI 直接下标读取）。
   */
  function buildWorkById(works) {
    var out = Object.create(null);
    if (!Array.isArray(works)) return out;
    for (var i = 0; i < works.length; i++) {
      var w = works[i];
      if (!w || typeof w.id !== 'string' || !w.id) continue;
      out[w.id] = w;
    }
    return out;
  }

  /**
   * `UiCollection[]`（含 `items: UiWork[]`）→ `{ [id]: UiCollection }`
   * `items` 缺失时补 `[]`，保证调用方 `c.items.map(...)` 不炸（契约 §2.4 的 `items` 恒为数组）。
   */
  function buildCollectionItemsById(collections) {
    var out = Object.create(null);
    if (!Array.isArray(collections)) return out;
    for (var i = 0; i < collections.length; i++) {
      var c = collections[i];
      if (!c || typeof c.id !== 'string' || !c.id) continue;
      var copy = {};
      for (var k in c) if (Object.prototype.hasOwnProperty.call(c, k)) copy[k] = c[k];
      if (!Array.isArray(copy.items)) copy.items = [];
      out[c.id] = copy;
    }
    return out;
  }

  /**
   * 两种输入都接受（契约 §2.3 `MediaInfo`）：
   *   ① `Array<{id, mediaInfo}>` 或 `Array<{id, resolution|hdr|audio|size|file}>`
   *   ② `{ [id]: MediaInfo }`
   * 无对应 MediaInfo 的作品 **不出现在表里** —— UI 侧已有 `|| {} ` 兜底路径（`mock.js:1086`）。
   */
  function buildMediaInfoById(entries) {
    var out = Object.create(null);
    if (Array.isArray(entries)) {
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        if (!e || typeof e.id !== 'string' || !e.id) continue;
        var info = isObject(e.mediaInfo) ? e.mediaInfo : e;
        out[e.id] = info;
      }
      return out;
    }
    if (isObject(entries)) {
      for (var id in entries) {
        if (!Object.prototype.hasOwnProperty.call(entries, id)) continue;
        var v = entries[id];
        if (!v) continue; // 空 MediaInfo 不进表 —— 与契约"未探测到 = null，不编造"一致
        out[id] = v;
      }
    }
    return out;
  }

  /**
   * 一次性派生三键。入参是**契约形状**，不是旧模型。
   * @param {{works?: Array, collections?: Array, mediaInfo?: Array|Object}} [contract]
   * @returns {{workById: Object, collectionItemsById: Object, mediaInfoById: Object}}
   */
  function derive(contract) {
    var c = contract || {};
    return {
      workById: buildWorkById(c.works),
      collectionItemsById: buildCollectionItemsById(c.collections),
      mediaInfoById: buildMediaInfoById(c.mediaInfo),
    };
  }

  root.LumoraCompat = {
    KEYS: KEYS,
    DELETION_CONDITION: DELETION_CONDITION,
    buildWorkById: buildWorkById,
    buildCollectionItemsById: buildCollectionItemsById,
    buildMediaInfoById: buildMediaInfoById,
    derive: derive,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
