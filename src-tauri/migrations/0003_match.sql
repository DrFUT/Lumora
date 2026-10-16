-- =============================================================================
-- MyCinema · Matcher schema（S5：本地归并 + 人工修正入口）
-- 迁移编号：0003_match.sql
-- 对应设计：docs/SCAN_SYSTEM_DESIGN.md §5（S5 定稿 2026-09-26）
-- 对应用户确认（2026-09-26 21:41）：
--   1. Matcher **只做本地归并**：不接 TMDB、不网络搜索、不做 AI 识别、不取海报
--   2. 四种结果：exact / fuzzy / conflict / unknown，**conflict 与 unknown 一律不绑定**
--   3. 数据库层必须支持：用户确认绑定 / 用户解除绑定 / 锁定结果
--   4. ★ 人工选择**不得**被重新扫描覆盖
-- =============================================================================
--
-- 【为什么必须有这个文件】
--   0002 解决了"文件行幂等"（G1/G2），但 media_file 上**没有任何字段记录**
--   "这一行是怎么归到这部作品的"以及"用户是否认可这个归属"。
--   没有这些字段：
--     · 每次扫描都会重算 work_id，用户手工改过的归属被静默覆盖 —— 这是明确禁止的
--     · 冲突（同名不同年）无法表达，只能二选一地"猜"一个
--     · 待确认队列无从查询
--
-- 【已发布不可修改】
--   与 0001 / 0002 同样冻结。任何变更只能新增 0004_xxx.sql。
--
-- 【★ 术语】
--   asset      = 图片资源（海报 / 背景图 / 剧照）
--   media_file = 视频文件（4K / 1080p / 导演剪辑版）
--   禁止混用。本文件新增列全部属于 media_file（视频文件）。
--
-- 【★ 与 primary_locked（0002）是两个独立的锁】
--   primary_locked → 锁"默认播哪个版本"
--   match_locked   → 锁"归到哪部作品"
--   互不干涉，禁止合并成一列。
--
-- 【为什么不给 work 加 match_key 列】
--   归并键在扫描开始时于内存建索引（Map<matchKey, WorkRef[]>），
--   不需要 SQL 侧检索，也省掉历史数据回填。作品量到百万级再物化。
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. match_state —— 本行最近一次匹配的结果（设计 §5.0 四态 + manual）
--
--    exact    精确命中：证据充分，已自动绑定
--    fuzzy    模糊命中：已绑定，但必须进待确认队列（这就是"猜"）
--    conflict 冲突：多个候选无法消歧，**未绑定**
--    unknown  无法判断：解析失败 / 缺集号等，**未绑定**
--    manual   用户手工处理过（绑定 或 明确解除）—— 自动匹配永不覆盖
--
--    NULL = 从未参与过匹配（S5 之前的历史行）。
--
--    ★ 待确认队列 = match_state IN ('fuzzy','conflict','unknown')
--      任何人工操作都会把它改成 'manual'，条目自动出队 —— 不需要额外的"已读"标记。
-- -----------------------------------------------------------------------------
ALTER TABLE media_file ADD COLUMN match_state TEXT
  CHECK (match_state IS NULL OR match_state IN
         ('exact','fuzzy','conflict','unknown','manual'));


-- -----------------------------------------------------------------------------
-- 2. match_locked —— 用户锁（★ 核心）
--
--    1 = 用户认可（或明确否定）了这一行的归属，重新扫描**不得改写**
--        work_id / episode_id / match_state / match_confidence。
--
--    ★★ 合法组合：match_locked = 1 且 work_id IS NULL
--        含义是"用户明确说过：这个文件不要归到任何作品"。
--        这不是脏数据，是用户的决定 —— 重新扫描必须原样保留。
--
--    与 primary_locked 的关系见文件头注释。
-- -----------------------------------------------------------------------------
ALTER TABLE media_file ADD COLUMN match_locked INTEGER NOT NULL DEFAULT 0
  CHECK (match_locked IN (0, 1));


-- -----------------------------------------------------------------------------
-- 3. match_note —— 机器可读的说明，供待确认队列 UI 展示
--
--    形状（JSON）：
--      { "reason": "同名作品有 2 部且年份无法消歧",
--        "candidates": [ 12, 87 ] }
--
--    conflict 时 candidates 必须带上 —— UI 要能让用户**二选一**直接确认，
--    否则用户只能去翻全库，等于没有人工入口。
--    fuzzy / unknown 只带 reason。
-- -----------------------------------------------------------------------------
ALTER TABLE media_file ADD COLUMN match_note TEXT;


-- -----------------------------------------------------------------------------
-- 4. 索引
--    idx_media_match_state —— 按状态统计（如"还有多少条待确认"）
--    idx_media_review      —— ★ 待确认队列的专用部分索引（UI 每帧都在查）
-- -----------------------------------------------------------------------------
CREATE INDEX idx_media_match_state ON media_file(match_state)
  WHERE match_state IS NOT NULL;

-- ★ 索引名不能叫 idx_media_review —— 0002 已经用掉了（parse_confidence 的待确认索引）
CREATE INDEX idx_media_match_review ON media_file(match_state)
  WHERE match_state IN ('fuzzy','conflict','unknown');
