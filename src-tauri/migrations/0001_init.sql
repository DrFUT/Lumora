-- =============================================================================
-- MyCinema · 数据库初始 schema
-- 迁移编号：0001_init.sql
-- 对应设计：docs/P9_MEDIA_CORE.md（已定稿 2026-09-26）
-- 对应决策：docs/adr/ADR-0001 ~ ADR-0004（已确认）
-- =============================================================================
--
-- 【本文件的边界】
--   只建 schema：表 / 索引 / 部分唯一索引 / CHECK 枚举 / FTS5 虚表与同步触发器。
--   ❌ 不含 seed 数据（默认 6 个 system 频道的 seed 由 Step 2 的 repository 层负责）
--   ❌ 不含 Rust 代码（Step 2）
--
-- 【已发布不可修改】
--   本文件一旦合入即冻结。任何变更只能新增 0002_xxx.sql，禁止回头改这里。
--
-- 【枚举以 CHECK 约束固化】
--   这是有意为之：脏值宁可插入失败，也不要静默入库。
--   代价是"新增枚举值"属于 schema 变更 —— 必须走新迁移（SQLite 无法 ALTER CHECK）。
--
-- 【应用层约定】
--   · PRAGMA journal_mode=WAL / synchronous=NORMAL / foreign_keys=ON 由连接池设置，
--     不写在本文件（迁移内部无法设置 foreign_keys，且 WAL 是连接级持久属性）。
--   · 时间统一 UTC INTEGER（Unix 秒），展示层转本地。
--   · JSON 字段一律 TEXT，键名 snake_case。
--   · 软删除用 deleted_at NULL（健康检查需要保留"曾经存在过"的痕迹）。
--
-- 【★ 术语】
--   asset      = 图片资源（海报 / 背景图 / 剧照 / 头像 / 封面）
--   media_file = 视频文件（一部作品可有多份：4K / 1080p / 导演剪辑版）
--   两者不是一回事。禁止用 "Asset" 表示媒体文件。
--
-- 【本文件不建的表（后续阶段）】
--   health_issue / job / job_log / setting / ai_conversation / ai_message /
--   ai_tool_call / ai_note / scene_marker / work_progress（跨版本进度继承，暂不做）
--
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. asset —— 图片资源（★ 所有图片的唯一落点）
--    职责：一个唯一字节流（或远端图源）。负责去重、落盘、色彩、状态。与尺寸无关。
--    唯一索引 UNIQUE(origin, source_hash) = "同一张图只下一次、只存一份"的落地点。
-- -----------------------------------------------------------------------------
CREATE TABLE asset (
  id             INTEGER PRIMARY KEY,
  kind           TEXT NOT NULL
                 CHECK (kind IN ('poster','backdrop','still','profile','logo','cover','thumb')),
  origin         TEXT NOT NULL
                 CHECK (origin IN ('tmdb','local_extract','user','generated')),
  remote_url     TEXT,             -- 远端原始地址；本地来源为 NULL
  local_path     TEXT,             -- 相对缓存根目录的落盘路径
  source_hash    TEXT,             -- ★ 远端 URL 或原图 sha1 —— 去重键
  content_hash   TEXT,             -- 文件内容 sha1，深度扫描比对用
  width          INTEGER,          -- 源图尺寸（不是变体尺寸）
  height         INTEGER,
  ratio          REAL,
  dominant_color TEXT,             -- #RRGGBB 主色（骨架屏 / 渐变遮罩）
  palette        TEXT,             -- JSON ["#2b1a0c","#c98b3e","#7a4a1c"] 环境灯取色用
  blurhash       TEXT,             -- 缩略占位，冷启动无网络也能渲染
  file_size      INTEGER,          -- LRU 淘汰依据
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','ready','failed','missing')),
  -- ★ ref_count 由服务层 AssetService 统一增减，不用触发器：
  --   引用方有 6 张表 × 多列（work 3 / collection 3 / season 1 / episode 1 / person 1 /
  --   work_asset 关联），触发器无法通用覆盖，分散维护必然漏。归零即可回收。
  ref_count      INTEGER NOT NULL DEFAULT 0,
  cached_at      INTEGER,
  last_access    INTEGER,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);

CREATE UNIQUE INDEX idx_asset_dedup  ON asset(origin, source_hash) WHERE source_hash IS NOT NULL;
CREATE INDEX        idx_asset_status ON asset(status);
CREATE INDEX        idx_asset_lru    ON asset(last_access);
CREATE INDEX        idx_asset_reclaim ON asset(ref_count) WHERE ref_count = 0;


-- -----------------------------------------------------------------------------
-- 2. artwork —— 图片变体
--    职责：asset 的尺寸变体与渲染槽位绑定。回答"这张源图在某个槽位该用哪份字节"。
--    status='virtual' = 变体未落盘但可推导（transform 可重放）—— 避免磁盘 ×6。
--    tier 取值沿用 P8 冻结的槽位阶梯名（DESIGN_FREEZE「图片尺寸契约」）：
--      rail / thumb / heroFar / heroNear / chan / still
-- -----------------------------------------------------------------------------
CREATE TABLE artwork (
  id          INTEGER PRIMARY KEY,
  asset_id    INTEGER NOT NULL REFERENCES asset(id) ON DELETE CASCADE,
  tier        TEXT NOT NULL,   -- 阶梯名，对齐 P8：poster|thumb|heroFar|heroNear|chan|still
  slot        TEXT,            -- 渲染槽位（可为空 = 纯阶梯，不绑定具体槽位）
  width       INTEGER NOT NULL,
  height      INTEGER NOT NULL,
  local_path  TEXT,            -- 已物化的变体路径；NULL = 未物化
  status      TEXT NOT NULL DEFAULT 'virtual'
              CHECK (status IN ('virtual','ready','failed')),
  transform   TEXT,            -- JSON { crop, format, quality } 生成参数，可重放
  file_size   INTEGER,
  last_access INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE UNIQUE INDEX idx_artwork_variant ON artwork(asset_id, tier, width, height);
CREATE INDEX        idx_artwork_slot    ON artwork(slot, status);
CREATE INDEX        idx_artwork_ready   ON artwork(status) WHERE status = 'ready';


-- -----------------------------------------------------------------------------
-- 3. source —— 数据源（local / webdav / openlist / smb）
-- -----------------------------------------------------------------------------
CREATE TABLE source (
  id             INTEGER PRIMARY KEY,
  kind           TEXT NOT NULL CHECK (kind IN ('local','webdav','openlist','smb')),
  name           TEXT NOT NULL,
  config         TEXT,         -- JSON 非敏感配置（host/path/并发/超时）
  secret_ref     TEXT,         -- ★ 指向 Windows 凭据管理器的键名，密码不入库
  enabled        INTEGER NOT NULL DEFAULT 1,
  last_online_at INTEGER,
  last_error     TEXT,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);


-- -----------------------------------------------------------------------------
-- 4. library —— 媒体库（挂在数据源下的目录）
--    content_kind 与 work.kind 共用一套枚举（+ mixed）。
--    ★ 修正了 architecture.md 6.2 里两套命名不一致的问题（剧集一处叫 series 一处叫 tv）。
-- -----------------------------------------------------------------------------
CREATE TABLE library (
  id                INTEGER PRIMARY KEY,
  source_id         INTEGER NOT NULL REFERENCES source(id) ON DELETE CASCADE,
  name              TEXT NOT NULL,
  root_path         TEXT NOT NULL,
  content_kind      TEXT NOT NULL DEFAULT 'mixed'
                    CHECK (content_kind IN ('movie','series','documentary','anime',
                                            'variety','homevideo','other','mixed')),
  scrape_profile    TEXT,      -- JSON：刮削语言、是否抓剧照、图片尺寸档位
  scan_interval_min INTEGER NOT NULL DEFAULT 0,   -- 0 = 仅手动
  enabled           INTEGER NOT NULL DEFAULT 1,
  sort_order        INTEGER NOT NULL DEFAULT 0,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL
);

CREATE INDEX idx_library_source ON library(source_id, sort_order);


-- -----------------------------------------------------------------------------
-- 5. work —— 作品（电影 / 剧集 / 纪录片 / 动漫 / 综艺 / 家庭影像 / 其他 统一模型）
--    三个 xxx_asset_id 是【主图冗余外键】，用于高频读取路径零 join（ADR-0001）。
--    真实的一对多关系在 work_asset。切换主图必须同步两处。
-- -----------------------------------------------------------------------------
CREATE TABLE work (
  id             INTEGER PRIMARY KEY,
  kind           TEXT NOT NULL
                 CHECK (kind IN ('movie','series','documentary','anime','variety',
                                 'homevideo','other')),
  title          TEXT NOT NULL,
  original_title TEXT,
  sort_title     TEXT,          -- 去 the/a、中文按拼音，排序专用
  year           INTEGER,
  release_date   TEXT,          -- ISO 日期；剧集为首播日
  overview       TEXT,
  tagline        TEXT,
  runtime_min    INTEGER,       -- 电影=片长；剧集=单集均长
  rating         REAL,          -- TMDB 评分
  user_rating    REAL,          -- 我的评分
  vote_count     INTEGER,

  -- 外部 ID
  tmdb_id        INTEGER,
  imdb_id        TEXT,
  douban_id      TEXT,
  tvdb_id        INTEGER,

  -- ★ 图片：只持有 asset_id，绝不存路径。主图冗余，供读取路径零 join
  poster_asset_id   INTEGER REFERENCES asset(id) ON DELETE SET NULL,
  backdrop_asset_id INTEGER REFERENCES asset(id) ON DELETE SET NULL,
  logo_asset_id     INTEGER REFERENCES asset(id) ON DELETE SET NULL,

  -- 刮削与锁定
  scrape_state   TEXT NOT NULL DEFAULT 'pending'
                 CHECK (scrape_state IN ('pending','matched','confirmed','failed','ignored')),
  scraped_at     INTEGER,
  locked_fields  TEXT,          -- JSON ["title","overview"] 防刮削覆盖

  -- 策展（首页 Hero 轮播 / 频道 hero[] 的手工位次）
  featured       INTEGER NOT NULL DEFAULT 0,
  featured_order INTEGER,

  -- 关键词冗余列：拼音首字母 / 别名 / 导演主演名，供 FTS5 中文首字母命中
  keywords       TEXT,

  trailer_path   TEXT,          -- 本地预告片（Hero 自动播放用）
  deleted_at     INTEGER,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);

CREATE INDEX        idx_work_kind_year ON work(kind, year DESC) WHERE deleted_at IS NULL;
CREATE INDEX        idx_work_rating    ON work(rating DESC)     WHERE deleted_at IS NULL;
CREATE INDEX        idx_work_scrape    ON work(scrape_state)    WHERE deleted_at IS NULL;
CREATE INDEX        idx_work_featured  ON work(featured_order)  WHERE featured = 1;
CREATE UNIQUE INDEX idx_work_tmdb      ON work(tmdb_id) WHERE tmdb_id IS NOT NULL;


-- -----------------------------------------------------------------------------
-- 6. work_asset —— 作品 ↔ 图片的一对多关系（ADR-0001）
--    一部作品可拥有多张同角色的图（TMDB 多语言海报、多张 backdrop、本地抽帧、用户上传）。
--    换主图时旧图不能丢 —— 这就是为什么不能只靠 work 上的三个外键。
-- -----------------------------------------------------------------------------
CREATE TABLE work_asset (
  work_id    INTEGER NOT NULL REFERENCES work(id)  ON DELETE CASCADE,
  asset_id   INTEGER NOT NULL REFERENCES asset(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('poster','backdrop','logo','still')),
  is_primary INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  origin     TEXT,          -- 冗余，便于按来源筛：tmdb|local_extract|user|generated
  note       TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (work_id, asset_id)
);

-- 每个角色有且仅有一张主图（SQLite 部分唯一索引）
CREATE UNIQUE INDEX idx_work_asset_primary ON work_asset(work_id, role) WHERE is_primary = 1;
CREATE INDEX        idx_work_asset_asset   ON work_asset(asset_id);


-- -----------------------------------------------------------------------------
-- 7. metadata + work_metadata —— 轻量维度
--    加维度 = 加一行数据，不改表结构。这是"不为 demo 给库表打补丁"的兑现方式。
--    ★ people 不在这里：人物有 job / character_name / cast_order 语义，走 credit。
-- -----------------------------------------------------------------------------
CREATE TABLE metadata (
  id          INTEGER PRIMARY KEY,
  kind        TEXT NOT NULL
              CHECK (kind IN ('genre','country','tag','studio','award','keyword','language')),
  slug        TEXT NOT NULL,   -- 稳定标识：'sci-fi' / 'cn' / 'cannes-2023'
  label       TEXT NOT NULL,   -- 显示名：'科幻' / '中国' / '戛纳 2023'
  external_id TEXT,            -- TMDB genre id 等
  sort_order  INTEGER,
  created_at  INTEGER NOT NULL
);

CREATE UNIQUE INDEX idx_metadata_key  ON metadata(kind, slug);
CREATE INDEX        idx_metadata_kind ON metadata(kind, sort_order);

CREATE TABLE work_metadata (
  work_id     INTEGER NOT NULL REFERENCES work(id)     ON DELETE CASCADE,
  metadata_id INTEGER NOT NULL REFERENCES metadata(id) ON DELETE CASCADE,
  PRIMARY KEY (work_id, metadata_id)
);

CREATE INDEX idx_work_metadata_meta ON work_metadata(metadata_id);


-- -----------------------------------------------------------------------------
-- 8. season / episode —— 剧集层级
-- -----------------------------------------------------------------------------
CREATE TABLE season (
  id              INTEGER PRIMARY KEY,
  work_id         INTEGER NOT NULL REFERENCES work(id) ON DELETE CASCADE,
  season_number   INTEGER NOT NULL,
  name            TEXT,
  overview        TEXT,
  poster_asset_id INTEGER REFERENCES asset(id) ON DELETE SET NULL,
  air_date        TEXT,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  UNIQUE (work_id, season_number)
);

CREATE TABLE episode (
  id             INTEGER PRIMARY KEY,
  season_id      INTEGER REFERENCES season(id) ON DELETE CASCADE,
  work_id        INTEGER NOT NULL REFERENCES work(id) ON DELETE CASCADE,  -- 冗余，免 join
  episode_number INTEGER NOT NULL,
  absolute_number INTEGER,
  title          TEXT,
  overview       TEXT,
  air_date       TEXT,
  runtime_min    INTEGER,
  still_asset_id INTEGER REFERENCES asset(id) ON DELETE SET NULL,
  rating         REAL,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);

CREATE INDEX idx_episode_season ON episode(season_id, episode_number);
CREATE INDEX idx_episode_work   ON episode(work_id);


-- -----------------------------------------------------------------------------
-- 9. person / credit —— 人物与演职员（关系是关系，不是标签）
-- -----------------------------------------------------------------------------
CREATE TABLE person (
  id                  INTEGER PRIMARY KEY,
  name                TEXT NOT NULL,
  original_name       TEXT,
  sort_name           TEXT,
  tmdb_id             INTEGER,
  imdb_id             TEXT,
  biography           TEXT,
  birthday            TEXT,
  deathday            TEXT,
  place_of_birth      TEXT,
  gender              INTEGER,
  known_for_department TEXT,
  profile_asset_id    INTEGER REFERENCES asset(id) ON DELETE SET NULL,
  popularity          REAL,
  scraped_at          INTEGER,
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL
);

CREATE UNIQUE INDEX idx_person_tmdb ON person(tmdb_id) WHERE tmdb_id IS NOT NULL;

CREATE TABLE credit (
  id             INTEGER PRIMARY KEY,
  person_id      INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  work_id        INTEGER NOT NULL REFERENCES work(id)   ON DELETE CASCADE,
  job            TEXT NOT NULL,   -- Actor|Director|Writer|Producer|Composer
  character_name TEXT,            -- 演员为角色名
  cast_order     INTEGER,         -- 排序，主演在前
  department     TEXT             -- Directing|Writing|Sound...
);

CREATE INDEX idx_credit_person ON credit(person_id);
CREATE INDEX idx_credit_work   ON credit(work_id, cast_order);


-- -----------------------------------------------------------------------------
-- 10. media_file —— ★ 物理视频文件（最核心的表，不是 asset 表）
--     一部作品可有多个文件（4K / 1080p / 导演剪辑版），一个文件只属于一个作品。
-- -----------------------------------------------------------------------------
CREATE TABLE media_file (
  id             INTEGER PRIMARY KEY,
  source_id      INTEGER REFERENCES source(id)  ON DELETE CASCADE,
  library_id     INTEGER REFERENCES library(id) ON DELETE CASCADE,
  rel_path       TEXT NOT NULL,
  file_name      TEXT NOT NULL,
  work_id        INTEGER REFERENCES work(id)    ON DELETE CASCADE,   -- 电影 / 单集视频
  episode_id     INTEGER REFERENCES episode(id) ON DELETE CASCADE,   -- 剧集单集
  version_label  TEXT,          -- '4K HDR' / '1080p' / '导演剪辑版'
  is_primary     INTEGER NOT NULL DEFAULT 0,   -- 同一作品多版本时的默认播放项
  size_bytes     INTEGER,
  duration_sec   REAL,
  width          INTEGER,
  height         INTEGER,
  video_codec    TEXT,          -- h264 / hevc / av1
  audio_codec    TEXT,
  hdr_type       TEXT,          -- hdr10 / dv / hlg
  audio_channels INTEGER,
  audio_layout   TEXT,          -- '2' / '6' / '5.1'
  bitrate_kbps   INTEGER,
  subtitle_tracks TEXT,         -- JSON [{lang, codec, external}]
  container      TEXT,          -- mkv / mp4
  probe_status   TEXT NOT NULL DEFAULT 'pending'
                 CHECK (probe_status IN ('pending','ok','failed','skipped')),
  probe_error    TEXT,
  file_hash      TEXT,          -- 深度扫描后写入，用于查重
  mtime          INTEGER,
  size_at_scan   INTEGER,
  missing_since  INTEGER,       -- L0 快扫发现文件消失
  added_at       INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);

CREATE INDEX idx_media_work    ON media_file(work_id)    WHERE work_id IS NOT NULL;
CREATE INDEX idx_media_episode ON media_file(episode_id) WHERE episode_id IS NOT NULL;
CREATE INDEX idx_media_missing ON media_file(missing_since) WHERE missing_since IS NOT NULL;


-- -----------------------------------------------------------------------------
-- 11. channel —— 一级频道（ADR-0003：Channel v3 持久化）
--     主键用 TEXT：频道 id 是语义化的（'movie' / 'anime'），
--     前端 navItems() 与 collection.channel_id 全在用这些字符串。
--     ★ system 频道不可删除 —— 由 ChannelService 守护，不做数据库约束：
--       删除保护要给用户明确提示，数据库约束只会抛泛化错误。
-- -----------------------------------------------------------------------------
CREATE TABLE channel (
  id         TEXT PRIMARY KEY,        -- 'movie' / 'anime' / 用户自建 slug
  name       TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('system','custom')),
  scope      TEXT,                    -- JSON {"kind":"movie"} 或 {"genres":["科幻"]}
  hero       TEXT,                    -- JSON [work_id...] 大厅小 Hero 轮播
  more_label TEXT,
  all_label  TEXT,
  theme      TEXT NOT NULL DEFAULT 'neutral'
             CHECK (theme IN ('neutral','deep-space','warm','nature')),
  atmosphere TEXT,                    -- JSON {"lead": collection_id}
  visible    INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX idx_channel_order ON channel(sort_order) WHERE visible = 1;


-- -----------------------------------------------------------------------------
-- 12. collection / collection_item —— 内容组织单元（ADR-0002：album 退役，合并于此）
--     ★ type（它是什么）与 source（它怎么来的）是两个维度，禁止混合。
--       manual 挑选的导演专题 = director + manual；AI 推荐 = ai + ai。
--     source=rule 不物化 collection_item（规则是活的，实时解 SQL）；
--     source=ai / manual / tmdb 必须物化（一次性产出，不固化会每次刷新都变）。
-- -----------------------------------------------------------------------------
CREATE TABLE collection (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  subtitle    TEXT,

  type        TEXT NOT NULL DEFAULT 'list'
              CHECK (type IN ('list','director','quality','theme','awards','ai','franchise')),
  source      TEXT NOT NULL DEFAULT 'manual'
              CHECK (source IN ('manual','rule','ai','tmdb')),
  filter      TEXT,   -- JSON { all:[{f,op,v}], any:[...], sort:[{f,dir}] } —— 编译成参数化 SQL
  sort        TEXT,   -- rating|year|yearAsc|title|added
  layout      TEXT NOT NULL DEFAULT 'rail'
              CHECK (layout IN ('rail','grid','featured','shelf','continue')),

  cover_mode       TEXT NOT NULL DEFAULT 'collage' CHECK (cover_mode IN ('collage','custom')),
  cover_asset_id   INTEGER REFERENCES asset(id) ON DELETE SET NULL,
  poster_asset_id  INTEGER REFERENCES asset(id) ON DELETE SET NULL,
  backdrop_asset_id INTEGER REFERENCES asset(id) ON DELETE SET NULL,

  channel_id  TEXT REFERENCES channel(id) ON DELETE SET NULL,  -- 挂载到哪个频道
  sort_order  INTEGER NOT NULL DEFAULT 0,
  visible     INTEGER NOT NULL DEFAULT 1,

  owner       TEXT NOT NULL DEFAULT 'system' CHECK (owner IN ('system','user')),
  pinned      INTEGER NOT NULL DEFAULT 0,

  generated_at   INTEGER,   -- rule/ai 最近一次解出的时间
  snapshot_count INTEGER,   -- 最近一次解出的条数（展示"N 部作品"）

  tmdb_id     INTEGER,      -- type=franchise 时的 TMDB 系列 id
  deleted_at  INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE INDEX        idx_collection_channel ON collection(channel_id, sort_order) WHERE visible = 1;
CREATE INDEX        idx_collection_type    ON collection(type, layout);
CREATE INDEX        idx_collection_owner   ON collection(owner, sort_order);
CREATE UNIQUE INDEX idx_collection_tmdb    ON collection(tmdb_id) WHERE tmdb_id IS NOT NULL;

CREATE TABLE collection_item (
  collection_id INTEGER NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  work_id       INTEGER NOT NULL REFERENCES work(id)       ON DELETE CASCADE,
  sort_order    INTEGER NOT NULL DEFAULT 0,
  note          TEXT,
  added_at      INTEGER NOT NULL,
  PRIMARY KEY (collection_id, work_id)
);

CREATE INDEX idx_collection_item_work ON collection_item(work_id);


-- -----------------------------------------------------------------------------
-- 13. user_list / user_list_item —— 收藏 / 想看 / 在看
--     ★ 收藏是"用户与作品的关系"，不是作品的属性 —— 不要加 work.favorite 列。
-- -----------------------------------------------------------------------------
CREATE TABLE user_list (
  id         INTEGER PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('favorite','watchlist','watching')),
  name       TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (kind, name)
);

CREATE TABLE user_list_item (
  user_list_id INTEGER NOT NULL REFERENCES user_list(id) ON DELETE CASCADE,
  work_id      INTEGER NOT NULL REFERENCES work(id)      ON DELETE CASCADE,
  note         TEXT,
  added_at     INTEGER NOT NULL,
  PRIMARY KEY (user_list_id, work_id)
);

CREATE INDEX idx_user_list_item_work ON user_list_item(work_id);


-- -----------------------------------------------------------------------------
-- 14. playback_state / play_history —— 播放（ADR-0004）
--     playback_state = 当前状态（每文件一行，反复 upsert）
--     play_history   = 事件流（append-only，可统计）
--     ★ 主键绑定 media_file_id：换版本播放 = 另一行，第一阶段【不继承】进度。
--      继承策略是产品决策，先把精确数据存下来，决策可以延后，数据不会丢。
-- -----------------------------------------------------------------------------
CREATE TABLE playback_state (
  media_file_id INTEGER PRIMARY KEY REFERENCES media_file(id) ON DELETE CASCADE,
  work_id       INTEGER NOT NULL REFERENCES work(id)    ON DELETE CASCADE,  -- 冗余，免 join
  episode_id    INTEGER REFERENCES episode(id)          ON DELETE CASCADE,
  position_sec  REAL NOT NULL DEFAULT 0,
  duration_sec  REAL,
  completed     INTEGER NOT NULL DEFAULT 0,
  play_count    INTEGER NOT NULL DEFAULT 0,
  last_played_at INTEGER,
  player        TEXT,             -- potplayer|mpv|internal
  confidence    TEXT NOT NULL DEFAULT 'estimated'
                CHECK (confidence IN ('exact','estimated','manual')),
  updated_at    INTEGER NOT NULL
);

CREATE INDEX idx_pbs_work   ON playback_state(work_id, last_played_at DESC);
CREATE INDEX idx_pbs_recent ON playback_state(last_played_at DESC) WHERE completed = 0;

CREATE TABLE play_history (
  id            INTEGER PRIMARY KEY,
  media_file_id INTEGER REFERENCES media_file(id) ON DELETE SET NULL,
  work_id       INTEGER NOT NULL REFERENCES work(id) ON DELETE CASCADE,
  episode_id    INTEGER REFERENCES episode(id)    ON DELETE SET NULL,
  started_at    INTEGER NOT NULL,
  ended_at      INTEGER,
  position_from REAL NOT NULL DEFAULT 0,
  position_to   REAL,
  duration_sec  REAL,
  player        TEXT,
  completed     INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL
);

CREATE INDEX idx_ph_work   ON play_history(work_id, started_at DESC);
CREATE INDEX idx_ph_recent ON play_history(started_at DESC);
CREATE INDEX idx_ph_day    ON play_history(started_at);


-- -----------------------------------------------------------------------------
-- 15. FTS5 全文检索（外部内容表 + 触发器同步）
--     work.keywords 是冗余列，写入时拼拼音首字母 / 别名 / 导演主演名 ——
--     让中文搜索能"打首字母命中"，这是本地中文影视库的刚需。
--
--     ⚠️ 已知限制（默认 unicode61 分词器）：中文连续字串被视为【一个 token】。
--        ✅ '星际穿越'（整词）命中    ✅ 'bxcy'（keywords 拼音首字母）命中
--        ❌ '星际'（2 字子串）不命中
--        trigram 分词器同样要求 ≥3 字符，解决不了 2 字查询。
--        根治需在 Rust 侧注册自定义分词器（jieba / 单字切分）—— 已记为待确认项 Q-e。
--        **本迁移不引入自定义分词器**（它需要额外 crate，属于 Step 2 的实现范畴）。
-- -----------------------------------------------------------------------------
CREATE VIRTUAL TABLE fts_work USING fts5(
  title, original_title, overview, keywords,
  content='work', content_rowid='id'
);

CREATE TRIGGER work_fts_ai AFTER INSERT ON work BEGIN
  INSERT INTO fts_work(rowid, title, original_title, overview, keywords)
  VALUES (new.id, new.title, new.original_title, new.overview, new.keywords);
END;

CREATE TRIGGER work_fts_ad AFTER DELETE ON work BEGIN
  INSERT INTO fts_work(fts_work, rowid, title, original_title, overview, keywords)
  VALUES ('delete', old.id, old.title, old.original_title, old.overview, old.keywords);
END;

CREATE TRIGGER work_fts_au AFTER UPDATE ON work BEGIN
  INSERT INTO fts_work(fts_work, rowid, title, original_title, overview, keywords)
  VALUES ('delete', old.id, old.title, old.original_title, old.overview, old.keywords);
  INSERT INTO fts_work(rowid, title, original_title, overview, keywords)
  VALUES (new.id, new.title, new.original_title, new.overview, new.keywords);
END;

CREATE VIRTUAL TABLE fts_person USING fts5(
  name, original_name,
  content='person', content_rowid='id'
);

CREATE TRIGGER person_fts_ai AFTER INSERT ON person BEGIN
  INSERT INTO fts_person(rowid, name, original_name)
  VALUES (new.id, new.name, new.original_name);
END;

CREATE TRIGGER person_fts_ad AFTER DELETE ON person BEGIN
  INSERT INTO fts_person(fts_person, rowid, name, original_name)
  VALUES ('delete', old.id, old.name, old.original_name);
END;

CREATE TRIGGER person_fts_au AFTER UPDATE ON person BEGIN
  INSERT INTO fts_person(fts_person, rowid, name, original_name)
  VALUES ('delete', old.id, old.name, old.original_name);
  INSERT INTO fts_person(rowid, name, original_name)
  VALUES (new.id, new.name, new.original_name);
END;

-- album 表已退役（ADR-0002），fts_album 随之改为 fts_collection
CREATE VIRTUAL TABLE fts_collection USING fts5(
  name, subtitle,
  content='collection', content_rowid='id'
);

CREATE TRIGGER collection_fts_ai AFTER INSERT ON collection BEGIN
  INSERT INTO fts_collection(rowid, name, subtitle)
  VALUES (new.id, new.name, new.subtitle);
END;

CREATE TRIGGER collection_fts_ad AFTER DELETE ON collection BEGIN
  INSERT INTO fts_collection(fts_collection, rowid, name, subtitle)
  VALUES ('delete', old.id, old.name, old.subtitle);
END;

CREATE TRIGGER collection_fts_au AFTER UPDATE ON collection BEGIN
  INSERT INTO fts_collection(fts_collection, rowid, name, subtitle)
  VALUES ('delete', old.id, old.name, old.subtitle);
  INSERT INTO fts_collection(rowid, name, subtitle)
  VALUES (new.id, new.name, new.subtitle);
END;


-- =============================================================================
-- 0001_init.sql end
-- =============================================================================
