-- =============================================================================
-- MyCinema · WebDAV / 缓存 schema（S6-2：dir_cache + 源指纹 + 探测可信度）
-- 迁移编号：0004_webdav.sql
-- 对应设计：docs/WEBDAV_PROVIDER_DESIGN.md（2026-09-26 22:31 评审通过）
-- 对应裁决：Q-aa ~ Q-af（见 ADR-0006 §5）
-- =============================================================================
--
-- 【为什么必须有这个文件】
--   WebDAV 扫描不能每次完整遍历：5000 文件的库每次要发 ~800 次 PROPFIND。
--   没有缓存层，网盘源在可用性上就是不可用的。缓存三层：
--     L0 身份指纹 —— 这个 source 还是不是同一个源（source.fingerprint）
--     L1 目录缓存 —— 这个目录这一轮能不能跳过（dir_cache 表，★ Q-ac 落库）
--     L2 文件级   —— 单文件变没变（复用 0002 的 decideChange，不新增表）
--
-- 【★ 已发布不可修改】
--   0001 / 0002 / 0003 同样冻结。任何变更只能新增 0005_xxx.sql。
--
-- 【★ 术语】
--   asset      = 图片资源（海报 / 背景图 / 剧照）
--   media_file = 视频文件（4K / 1080p / REMUX）
--   禁止混用。本文件新增的 size_untrusted 属于 media_file（视频文件）。
--
-- 【★ 索引命名：本文件新增 3 个索引，均已 grep 确认无重名】
--   idx_dir_cache_path    （UNIQUE，source_id + rel_path）
--   idx_dir_cache_parent  （source_id + parent_path，子树枚举）
--   idx_dir_cache_expires （expires_at，部分索引 —— 只索引"会过期"的行）
--   ⚠️ 0003 踩过 idx_media_review 重名的坑：新增索引前必须先 grep 已有索引名。
--
-- 【★ 库根的表示：'' （空串）】
--   dir_cache.rel_path 用 '' 表示库根，子目录用相对路径（'电影' / '电影/动画'），
--   **不带前导斜杠、不带结尾斜杠**。
--   ⚠️ scanner/pipeline.ts 的 dirOf() 用 '.' 表示根 —— 两者**不一致**。
--      S6-4 接线时必须使用 repository/dir_cache.ts 导出的 dirKey() 归一，
--      禁止直接把 dirOf() 的结果写进 dir_cache。
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. source.fingerprint —— L0 身份指纹（设计 §4.3）
--
--    取值 = hash(kind + baseUrl/host + driver + rootPath)，由 Service 层算好后写入。
--
--    ★ 它**只**回答"是不是同一个源"，**不**回答"内容变没变"：
--      · 变了 → 清空该 source 下全部 dir_cache，强制全量（端点换了，缓存全废）
--      · 没变 → 进入 L1 目录缓存
--    ★ 绝不能拿它当"跳过本轮扫描"的依据。
--
--    NULL = 从未算过（首次扫描时写入）。
-- -----------------------------------------------------------------------------
ALTER TABLE source ADD COLUMN fingerprint TEXT;


-- -----------------------------------------------------------------------------
-- 2. source.trust_dir_etag —— L1 短路开关（设计 §4.4，★ Q-aa：默认关闭）
--
--    1 = 相信目录 etag / lastmodified 未变 ⇒ 跳过该目录整棵子树
--    0 = 每轮都下钻（默认）
--
--    ★★ 为什么默认 0：网盘 / WebDAV 网关的**目录 etag 常常不随子项变化**，
--       也可能干脆不返回。默认信任 = "新增了一部电影但 etag 没变" →
--       **新电影永远扫不出来**。这是静默漏数据，比慢严重得多（正确性优先于性能）。
--
--    开启时机：用户确认服务端可靠后**手动**开启（设置页开关）。
-- -----------------------------------------------------------------------------
ALTER TABLE source ADD COLUMN trust_dir_etag INTEGER NOT NULL DEFAULT 0
  CHECK (trust_dir_etag IN (0, 1));


-- -----------------------------------------------------------------------------
-- 3. dir_cache —— L1 目录缓存（★ Q-ac：落库，不存内存）
--
--    为什么落库：扫描状态是**长期状态**，需要支持
--      ① 增量扫描  ② 重启恢复  ③ 多次扫描复用
--    内存缓存等于每次冷启动都全量 —— 对网盘源不可接受。
--
--    ★★ 红线：缓存只用于**加速枚举**，绝不用于判定文件是否存在。
--        缓存 miss 只能导致"多请求一次"，绝不能导致"误判文件丢失"。
-- -----------------------------------------------------------------------------
CREATE TABLE dir_cache (
  id            INTEGER PRIMARY KEY,

  source_id     INTEGER NOT NULL REFERENCES source(id) ON DELETE CASCADE,
  rel_path      TEXT    NOT NULL,          -- 相对库根，'' = 库根（见文件头）
  parent_path   TEXT,                      -- 父目录（'' 的父为 NULL）
  depth         INTEGER NOT NULL,

  /* 目录自身指纹：用于"这次能不能跳过" */
  etag          TEXT,                      -- getetag（很多网关不返回）
  last_modified INTEGER,                   -- getlastmodified（Unix 秒）

  /* 子树摘要：用于校验与展示，**不用于判定存在性** */
  child_count   INTEGER NOT NULL DEFAULT 0, -- 直接子项数
  video_count   INTEGER NOT NULL DEFAULT 0, -- 子树内视频文件数
  size_sum      INTEGER,                    -- 子树内视频文件字节总和

  /* 短路回放数据：etag 未变时直接把它当作本轮枚举结果（设计 §4.6） */
  -- JSON 数组，元素 = { relPath, fileName, ext, sizeBytes, mtimeSec, depth, suspects }
  -- ★ 只存视频文件条目（与 RawEntry 同形状，sourceId/libraryId 在回放时补）
  -- ★ 存储量级 = O(文件数 × 层级深度)；Scanner 的 maxDepth 默认 6，上界可控
  subtree_json  TEXT,

  scanned_at    INTEGER NOT NULL,

  /* ★ Q-ad：缓存过期。0 = 永不过期（默认） */
  -- 写入时算好 = scanned_at + source.config.cacheTtlHours * 3600
  -- TTL 不单独建列：由 source.config 控制，这样每个源可以有不同策略
  expires_at    INTEGER NOT NULL DEFAULT 0,

  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);

-- 唯一键：一个源下一个目录只有一行
CREATE UNIQUE INDEX idx_dir_cache_path ON dir_cache(source_id, rel_path);

-- 子树枚举（manual invalidate 清"该目录及其子树"时用）
CREATE INDEX idx_dir_cache_parent ON dir_cache(source_id, parent_path);

-- 过期扫描：只索引"会过期"的行（永不过期的行占绝大多数，不该进索引）
CREATE INDEX idx_dir_cache_expires ON dir_cache(expires_at) WHERE expires_at != 0;


-- -----------------------------------------------------------------------------
-- 4. media_file.size_untrusted —— 文件大小「可疑」标记（设计 §3.5）
--
--    115 / 部分网盘经 WebDAV 返回的 getcontentlength 对**大文件不准**
--    （截断、溢出、或干脆是 0）。
--
--    ★ 后果：不得据此提名 is_primary（会把一个 size 造假的文件当成"最佳版本"）。
--    ★ 也不得据此判定"文件变了"（Q-ab：变更判定只比 size —— size 本身不可信时，
--      该文件的变更检测必须走"手动强制重新探测"入口，不能靠自动比对）。
--
--    0 = size 可信（默认，本地盘恒为 0）；1 = 可疑。
-- -----------------------------------------------------------------------------
ALTER TABLE media_file ADD COLUMN size_untrusted INTEGER NOT NULL DEFAULT 0
  CHECK (size_untrusted IN (0, 1));


-- -----------------------------------------------------------------------------
-- 5. 未做（明确不在本文件范围）
--    · 扫描任务表 job / job_log        → Q-v 待裁决，不在此处建
--    · .strm 相关列                    → 不需要新列（ext 由文件名得出，Q-ae / 设计 §7）
--    · 缓存 TTL 列                     → 用 source.config.cacheTtlHours，不建列（Q-ad）
-- =============================================================================
