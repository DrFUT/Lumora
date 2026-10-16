-- =============================================================================
-- MyCinema · Channel 内栏目（Section）
-- 迁移编号：0007_section.sql
-- 对应设计：docs/SECTION_MODEL_CONFIRMED.md §9.1（定稿 DDL，内容未改）
-- 对应裁决：ADR-0005（Section 模型）/ ADR-0014（边界与首页独立）
--           / P9 Step 4 裁决 1（迁移编号）
-- =============================================================================
--
-- 【为什么必须有这个文件】
--   Section = 频道内的**展示分组**（如「精选」「科幻」「获奖」）。
--   设计已定稿（ADR-0005）且原型已实现（26/26），但**真实落库一直缺**：
--   `0001_init.sql` 里没有 section 表，`collection` 也没有 section_id 列。
--
--   ★ Section 只负责**页面布局组织**：有名称 / 有排序 / 可隐藏 / 可自定义，
--     **本身不持有作品**。作品的聚合仍只由 collection 负责。
--
-- 【★ 迁移编号为什么是 0007（2026-09-27 裁决 1）】
--   三份设计文档原文写的是 `0002_section.sql`，但：
--     · 0002 已被 0002_scan.sql 占用（Step 3 扫描系统）
--     · 0003 ~ 0006 亦已用掉
--     · 迁移历史**不可修改**、编号**不可复用**
--   → 实际落地为 0007_section.sql。三份文档已同步更正（仅文件名，裁决内容不变）。
--
-- 【★ 已发布不可修改】
--   0001 ~ 0006 全部冻结。任何变更只能新增 0008_xxx.sql。
--
-- 【★ 术语（全项目统一，禁止混用）】
--   asset      = 图片资源（海报 / 背景图 / 剧照）
--   media_file = 视频文件（4K / 1080p / REMUX）
--   section    = 频道内的展示分组（本文件引入）
--   collection = 内容集合（持有 filter / items / layout / sort）
--   channel    = 一级导航入口（持有 scope / hero / theme）
--
-- 【★ 索引：新增前已 grep 已有索引名】
--   现存 47 个索引，与 section / collection 相关的有：
--     idx_channel_order / idx_collection_channel / idx_collection_item_work
--     idx_collection_owner / idx_collection_tmdb / idx_collection_type
--   → 本次新增 idx_section_channel / idx_collection_section，**无重名**。
--   ⚠️ 0003 踩过 idx_media_review 重名的坑：新增索引前必须先 grep。
--
-- 【★ 不写 seed】
--   迁移文件不写业务种子数据（0001 的约定）。默认栏目若需预置，
--   由 repository 层提供（仿 channel.ts 的 seedSystemChannels），不在本文件。
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. section 表
--
--    ★ 归属方向：section 持 channel_id（父），而不是 channel 存 sections[]。
--      理由：避免双份真相（ADR-0005）。
--
--    ★ 删除行为：ON DELETE CASCADE —— 频道删除时其栏目一并删除。
--      ⚠️ 但反向不成立：**删栏目不删合集**（见下面 section_id 的 SET NULL）。
--
--    ★ kind：
--        system = 系统栏目，不可删除、不可重命名（由 Service 层守护）
--        custom = 用户自建，可创建 / 排序 / 重命名 / 删除
--
--    ★ collapsed：预留列，**恒为 0**。本阶段 UI 不读它。
-- -----------------------------------------------------------------------------
CREATE TABLE section (
  id          INTEGER PRIMARY KEY,
  channel_id  TEXT NOT NULL REFERENCES channel(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  subtitle    TEXT,
  kind        TEXT NOT NULL DEFAULT 'custom'
              CHECK (kind IN ('system','custom')),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  visible     INTEGER NOT NULL DEFAULT 1,
  collapsed   INTEGER NOT NULL DEFAULT 0,     -- 预留，恒为 0
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX idx_section_channel ON section(channel_id, sort_order) WHERE visible = 1;


-- -----------------------------------------------------------------------------
-- 2. collection.section_id —— 合集挂在哪个栏目下
--
--    ★★ ON DELETE SET NULL（不是 CASCADE）：
--       删栏目 → 其下 collection **仍然存在**，只是落入「未归类区」。
--       未归类区：**管理页面可见 / 用户大厅不可见**。
--
--    ★ NULL 的语义 = 未归类（正常状态，不是脏数据）。
--
--    ★ 跨频道校验（section.channel_id == collection.channel_id）
--      属 **Service 层**职责，不在这里做约束（数据库约束只会抛泛化错误，
--      见 0001_init.sql 的既有约定）。
-- -----------------------------------------------------------------------------
ALTER TABLE collection ADD COLUMN
  section_id INTEGER REFERENCES section(id) ON DELETE SET NULL;
CREATE INDEX idx_collection_section ON collection(section_id, sort_order) WHERE visible = 1;


-- -----------------------------------------------------------------------------
-- 3. 未做（明确不在本文件范围）
--    · Section 的 seed 数据            → repository 层（仿 seedSystemChannels）
--    · smart_rule 表                   → ADR-0015 已否决，规则不落库
--    · work.palette / work.quality 列  → P9 Step 4 裁决 2 / 裁决 6：不新增展示层字段
--    · channel.atmosphere 的清理       → 裁决：列保留不动，adapter 不输出
-- =============================================================================
