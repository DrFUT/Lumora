-- =============================================================================
-- MyCinema · 扫描系统 schema
-- 迁移编号：0002_scan.sql
-- 对应设计：docs/SCAN_SYSTEM_DESIGN.md（已评审通过 2026-09-26）
-- 对应用户确认（2026-09-26 20:42）：
--   1. 115 第一阶段走 WebDAV provider，不接 OpenList API（保持 StorageProvider 抽象）
--   2. Parser 第一版只覆盖：电影（标题+年份）/ 剧集（SxxExx、第xx集）/ 动漫（字幕组+集数）
--   3. Probe 保留 HDR / DV / Remux / 音轨 / 字幕结构化字段
--   4. 本文件新增两条唯一约束（幂等的硬前提）
-- =============================================================================
--
-- 【为什么必须有这个文件】
--   0001 缺两条唯一约束，导致"重复扫描不产生重复行"这条验收判据**无法成立**：
--     G1 media_file 无 (source_id, rel_path) 唯一 → 幂等 upsert 无锚点
--     G2 episode   无 (season_id, episode_number) 唯一 → 同一集会插出多行
--   这两条是 Step 3 的**硬阻塞**，必须先落地。
--
-- 【已发布不可修改】
--   与 0001 同样冻结。任何变更只能新增 0003_xxx.sql。
--
-- 【为什么用 ALTER TABLE ADD COLUMN 而不是重建表】
--   SQLite 无法 ALTER 已有 CHECK 约束；新增列是安全的增量操作。
--   0001 的 CHECK 枚举一个都没动（hdr_type 本来就没有 CHECK，见下）。
--
-- 【★ 术语】
--   asset      = 图片资源（海报 / 背景图 / 剧照）
--   media_file = 视频文件（4K / 1080p / 导演剪辑版）
--   禁止混用。本文件新增列全部属于 media_file（视频文件）。
--
-- 【第一版不做（等设计文档 §13 后续拍板）】
--   scan_job / job_log 表（Q-v）、external_subtitle 独立表（Q-u）、
--   media_track 规范化表（Q-t）、BDMV 与 .strm 支持（Q-w / Q-x）
--
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. ★ G1 —— media_file 幂等锚点
--    设计文档 §6.1 / §8.3-G1
--
--    为什么是 source_id 而不是 library_id：
--      同一数据源下 rel_path 唯一；library 可能嵌套配置（一个库指向另一个库的子目录），
--      用 library_id 会让同一物理文件在两个库里产生两行。
--      代价：source_id 为 NULL 时 SQLite 视为互不相等（NULL 不参与唯一性比较），
--      但扫描路径一定会带 source_id（source → library → media_file 是强制链），可接受。
-- -----------------------------------------------------------------------------
CREATE UNIQUE INDEX idx_media_path ON media_file(source_id, rel_path);


-- -----------------------------------------------------------------------------
-- 2. ★ G2 —— episode 幂等锚点
--    设计文档 §6.2 / §8.3-G2
--
--    0001 只有 idx_episode_season（普通索引，用于排序），没有唯一约束。
--    season_id 为 NULL 时同样不参与唯一性 —— 扫描路径一定会建 season，可接受。
-- -----------------------------------------------------------------------------
CREATE UNIQUE INDEX idx_episode_unique ON episode(season_id, episode_number);


-- -----------------------------------------------------------------------------
-- 3. media_file 新增列 —— 扫描与探测的结构化字段
--    （全部带 DEFAULT 或可空，保证对已有行零影响）
-- -----------------------------------------------------------------------------

-- 原始文件名：解析失败时用户要靠它人工辨认，★ 永远不改写
ALTER TABLE media_file ADD COLUMN raw_name TEXT;

-- 解析置信度 0–1。低于 0.5 → 进待确认队列（设计 §3.4）
ALTER TABLE media_file ADD COLUMN parse_confidence REAL;

-- 归并匹配置信度 0–1。歧义时为 0（设计 §5.1）
ALTER TABLE media_file ADD COLUMN match_confidence REAL;

-- ★ 多音轨（设计 §4.4 / §8.3-G3）
--   0001 只有单值 audio_codec / audio_channels / audio_layout，装不下第二条音轨。
--   JSON：[{index,codec,channels,layout,lang,title,isDefault}, ...]
--   单值列继续存【默认轨】的冗余值，供高频读取零解析。
ALTER TABLE media_file ADD COLUMN audio_tracks TEXT;

-- 探测深度（设计 §4.1）
--   full     本地盘：读完整文件
--   header   WebDAV / 远程：只读前几 MB（-probesize 8M）
--   metadata 挂载盘：不跑 ffprobe，技术字段靠文件名兜底
--   none     未探测
ALTER TABLE media_file ADD COLUMN probe_depth TEXT
  CHECK (probe_depth IS NULL OR probe_depth IN ('full','header','metadata','none'));

-- 分辨率档位（设计 §4.2）：由 width/height 推导后落库，避免每次渲染都算
ALTER TABLE media_file ADD COLUMN resolution_class TEXT
  CHECK (resolution_class IS NULL OR resolution_class IN ('4k','1080p','720p','sd','other'));

-- 来源标签（设计 §4.6）：remux 无法从技术参数可靠判定，靠文件名+码率双轨
--   同时落 source_tag_confidence，低置信时 UI 不强显示
ALTER TABLE media_file ADD COLUMN source_tag TEXT
  CHECK (source_tag IS NULL OR source_tag IN
         ('remux','bluray','webdl','webrip','hdtv','dvd','unknown'));
ALTER TABLE media_file ADD COLUMN source_tag_confidence REAL;

-- ★ is_primary 用户锁定（设计 §5.2 / §8.3-G7）
--   每次扫描重算 is_primary 会覆盖用户手选的版本；锁住后不再自动改
ALTER TABLE media_file ADD COLUMN primary_locked INTEGER NOT NULL DEFAULT 0;

-- -----------------------------------------------------------------------------
-- 4. 索引
-- -----------------------------------------------------------------------------

-- 待确认队列：解析或归并置信度过低的文件
CREATE INDEX idx_media_review ON media_file(parse_confidence)
  WHERE parse_confidence IS NOT NULL AND parse_confidence < 0.5;

-- 按探测深度排查（例如"所有没探测过的挂载盘文件"）
CREATE INDEX idx_media_probe_depth ON media_file(probe_depth)
  WHERE probe_depth IS NOT NULL;


-- -----------------------------------------------------------------------------
-- 5. ★ 应用层约定（不是 SQL 约束，写入 IMPLEMENTATION_GUIDE 枚举清单）
--
--   media_file.hdr_type 在 0001 里**没有 CHECK**（只有注释 hdr10 / dv / hlg），
--   这里扩展为：sdr | hdr10 | hdr10plus | dv | hlg
--   不需要改 0001，也不需要 ALTER —— 但判定逻辑必须遵守：
--     ★ DV 不能只看 color_transfer（DV Profile 7/8 的基础层就是 HDR10），
--       必须看 ffprobe side_data 里的 DOVI configuration record。
--       判错了所有 DV 片都会变成 HDR10。
--
--   media_file.subtitle_tracks 继续用 JSON（0001 已有），外挂字幕并入其中：
--     内轨：{index, codec, lang, title, isDefault, isForced, external:false}
--     外挂：{rel_path, lang, format, external:true}
--     ★ 第一阶段不建 external_subtitle 表（Q-u）
--
--   source.config JSON 里放 probe_mode 与 driver（不新增列）：
--     115 走 WebDAV：{"driver":"115","probe_mode":"header_only"}
--     115 挂载盘  ：{"transport":"remote_mount","probe_mode":"metadata_only"}
--     ★ 挂载盘跑完整 ffprobe = 把整个文件下载一遍
-- =============================================================================
