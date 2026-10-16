/**
 * Parser · 文件名解析（★ 纯函数：零 IO、零数据库、零依赖）
 *
 * 位置：扫描流水线第二层。输入文件名（可选：目录标题、库类型），输出 ParsedName。
 * 见 docs/SCAN_SYSTEM_DESIGN.md §3。
 *
 * ★★ 第一版范围（2026-09-26 用户确认：不追求覆盖所有规则）
 *   ✅ 电影：标题 + 年份
 *   ✅ 剧集：SxxExx / 第xx集
 *   ✅ 动漫：基础字幕组 + 集数（`[Group] Title - 05 [...]`）
 *   ❌ 不做：1x02 / EP03 / S01E01-E02、OVA·剧场版·Season 0、跨季绝对集数映射、
 *           分卷 part、edition（导演剪辑版）、episode_title
 *      —— 复杂动漫规则后续扩展，见设计文档 §13 Q-z。
 *
 * ★ 本文件禁止 import 任何 IO 模块（fs / sqlite / fetch）。
 *   它必须能在无磁盘、无数据库的环境下 100% 单测。
 */

// ------------------------------------------------------------------ 词汇表

/**
 * 媒体入口扩展名（Scanner 过滤用，Parser 只负责剥掉）
 *
 * ★ S6-5（Q-ae）：`strm` 也在这里 —— 它要参与**文件名解析**（标题/年份/季集照常取），
 *   只是不参与探测。放进来才能让 `Movie.2021.2160p.strm` 剥成 `Movie.2021.2160p`。
 */
export const VIDEO_EXTENSIONS: readonly string[] = [
  'mkv', 'mp4', 'm2ts', 'ts', 'avi', 'rmvb', 'rm', 'mov', 'webm', 'iso', 'strm',
];

/**
 * 去噪词（Parser 截断 + Probe 版本标签共用一份，见设计 §3.3）。
 *
 * ★ 匹配单位是 **token**（按分隔符切分后逐词比对），不是子串 ——
 *   否则 "Audio"（电影名）会被 'audio' 截掉。
 */
export const NOISE_WORDS: readonly string[] = [
  // 分辨率
  '2160p', '2160i', '1440p', '1080p', '1080i', '720p', '576p', '480p', '4k', 'uhd', '8k',
  // 来源
  'bluray', 'blu-ray', 'bdrip', 'brrip', 'bdremux', 'remux', 'bdr', 'bd',
  'web-dl', 'webdl', 'webrip', 'web-dlrip', 'hdtv', 'dvdrip', 'dvd', 'bdmv', 'hdrip', 'hddvd',
  // 视频编码与动态范围
  'x264', 'x265', 'h264', 'h265', 'hevc', 'avc', 'av1', 'vc1', 'mpeg2', 'xvid',
  '10bit', '8bit', 'hi10p', 'hi444pp',
  'hdr', 'hdr10', 'hdr10+', 'hdr10plus', 'hlg', 'sdr', 'dv', 'dovi', 'dolby', 'vision',
  // 音频
  'aac', 'ac3', 'eac3', 'dts', 'dts-hd', 'dts-hdma', 'dtshd', 'truehd', 'atmos',
  'dd+', 'ddp', 'dd5', 'dd2', 'flac', 'lpcm', 'pcm', 'opus', 'mp3', 'ogg',
  '2.0', '5.1', '6.1', '7.1', '2ch', '5ch',
  // 字幕与发布
  'subbed', 'dubbed', 'subs', 'chs', 'cht', 'gb', 'big5', '简体', '繁體', '简繁',
  '内封', '外挂', '字幕', '中字', '双语',
  'proper', 'repack', 'internal', 'limited', 'unrated', 'extended', 'remastered',
  'imax', 'rerip', 'readnfo', 'nf', 'dsnp', 'hmax', 'atvp',
];

/** 分隔符：把文件名切成 token */
const TOKEN_SPLIT = /[\s._\-+()\[\]{}【】（）]+/;

// ------------------------------------------------------------------ 类型

export type ContentKind =
  | 'movie' | 'series' | 'documentary' | 'anime'
  | 'variety' | 'homevideo' | 'other' | 'mixed';

export interface ParsedName {
  /** ★ 原始文件名，永远原样保留（解析失败时用户靠它辨认） */
  rawName: string;
  /** 推断的内容类型（不能确定时 'unknown'） */
  kindHint: 'movie' | 'series' | 'anime' | 'unknown';
  title: string;
  /** ★ Matcher 的唯一匹配键；与 work.sort_title 共用同一归一化函数 */
  cleanTitle: string;
  year: number | null;
  season: number | null;
  episode: number | null;
  /** 动漫绝对集数（无季概念） */
  absoluteEpisode: number | null;
  /** 字幕组 / 发布组：动漫里它是**版本维度**，不是作品维度 */
  releaseGroup: string | null;
  /** 被剥离的技术标签，供 version_label 生成 */
  tags: string[];
  /** 0–1。< 0.5 → 进待确认队列 */
  confidence: number;
  parseNotes: string[];
}

export interface ParseHint {
  /** 库的 content_kind：给解析器一个先验，减少误判 */
  contentKind?: ContentKind | null;
  /** 父目录名：文件名解析不出标题时的兜底 */
  dirTitle?: string | null;
}

// ------------------------------------------------------------------ 归一化

/**
 * 归一化匹配键。
 *
 * ★ Matcher 的 clean_title 与 work.sort_title **必须用同一个函数**，
 *   否则同一部片会算出两个键、永远匹配不上。
 *
 * 中文不做拼音转换 —— 本地归并不需要拼音（拼音只用于 FTS 搜索）。
 */
export function cleanTitle(title: string): string {
  return title
    .toLowerCase()
    // 标点 → 空格（含中英文常见标点）
    .replace(/[.,_\-+'"!?:;~`|/\\<>(){}\[\]【】（）·—–]/g, ' ')
    // 多空格合并
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * ★ 归并键（Matcher 专用）。**比 cleanTitle 更激进：连空格也去掉。**
 *
 *   "The Matrix" / "The.Matrix" / "the-matrix" / "thematrix" → "thematrix"
 *
 * ★ 为什么**不去冠词**（the / a / an）：
 *   《The Avengers》与《Avengers》可能是两部作品，去冠词会制造错合并。
 *   冠词差异交给 `sort_title`（排序用），**不参与归并**。
 *
 * ★ Work 索引与 ParsedName **必须用这一个函数**，否则同一部片算出两个键、永远匹配不上。
 */
export function matchKey(title: string): string {
  return cleanTitle(title).replace(/\s+/g, '');
}

/** 剥掉扩展名 */
export function stripExtension(fileName: string): string {
  const i = fileName.lastIndexOf('.');
  if (i <= 0) return fileName;
  const ext = fileName.slice(i + 1).toLowerCase();
  return VIDEO_EXTENSIONS.includes(ext) ? fileName.slice(0, i) : fileName;
}

/**
 * 保护**带连字符**的去噪词。
 *
 * ★ 没有这一步，`The.Boys.S01E01.WEB-DL.mkv` 会被 `-` 切碎成 `WEB` / `DL`，
 *   两个都不是噪声词 → 标题变成 "The Boys WEB DL"，版本标签也丢。
 *
 * 手法：先把 `WEB-DL` / `Blu-Ray` / `DTS-HD` 里的 `-` 换成占位符，
 * 切分后再还原。占位符用 \u0001（不可能出现在文件名里）。
 */
const HYPHEN_NOISE: readonly string[] = NOISE_WORDS
  .filter((w) => w.includes('-'))
  .sort((a, b) => b.length - a.length); // 长词优先，避免 dts-hdma 被 dts-hd 先吃掉

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function protectHyphenNoise(text: string): string {
  let out = text;
  for (const w of HYPHEN_NOISE) {
    const re = new RegExp(
      `(^|[\\s._\\[\\]()+{}])(${escapeRe(w)})(?=$|[\\s._\\[\\]()+{}])`,
      'gi',
    );
    out = out.replace(re, (_m, pre: string, hit: string) => `${pre}${hit.replace(/-/g, '\u0001')}`);
  }
  return out;
}

function tokenize(text: string): string[] {
  return protectHyphenNoise(text)
    .split(TOKEN_SPLIT)
    .map((t) => t.replace(/\u0001/g, '-'))
    .filter((t) => t.length > 0);
}

function isNoise(token: string): boolean {
  return NOISE_WORDS.includes(token.toLowerCase());
}

// ------------------------------------------------------------------ 抽取器

const YEAR_RE = /^(19|20)\d{2}$/;
const SEASON_EPISODE_RE = /^s(\d{1,2})[.e_-]?e(\d{1,3})$/i;          // S01E02 / S01.E02 / S01-E02
const SEASON_EPISODE_LOOSE_RE = /^s(\d{1,2})e(\d{1,3})/i;             // 带后缀：S01E02.1080p
const CN_EPISODE_RE = /^第(\d{1,3})[集话]$/;                          // 第3集 / 第05话
// ★ 尾部允许技术标签（`[WebRip 1080p HEVC-10bit AAC]`），所以结尾不能锚死
const ANIME_RE = /^\[([^\]]+)\]\s*(.+?)\s*[-–]\s*(\d{1,3})(v\d)?(.*)$/;
const ANIME_BRACKET_RE = /^\[([^\]]+)\]\s*(.+?)\s*$/;                  // [Group] Title ...（无集号）
const TRAILING_GROUP_RE = /-([A-Za-z0-9_]+)$/;                         // -TERMiNAL

/**
 * 解析单个文件名。
 *
 * @example
 *   parseFileName('Interstellar.2014.2160p.BluRay.x265-TERMiNAL.mkv')
 *   // → { title: 'Interstellar', year: 2014, confidence: 0.95, ... }
 */
export function parseFileName(fileName: string, hint: ParseHint = {}): ParsedName {
  const notes: string[] = [];
  const raw = fileName;
  const base = stripExtension(fileName);
  const tokens = tokenize(base);

  /* ---- 1. 季 / 集（剧集优先，动漫也可能带） ---- */
  let season: number | null = null;
  let episode: number | null = null;
  let absoluteEpisode: number | null = null;
  let cutIndex = tokens.length; // 从哪个 token 开始不再属于标题

  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i]!;
    const m = SEASON_EPISODE_RE.exec(t) ?? SEASON_EPISODE_LOOSE_RE.exec(t);
    if (m) {
      season = Number(m[1]);
      episode = Number(m[2]);
      cutIndex = i;
      notes.push(`季集标记命中：${t}`);
      break;
    }
    const cn = CN_EPISODE_RE.exec(t);
    if (cn) {
      episode = Number(cn[1]);
      season = 1; // 无季号的中文剧集默认第 1 季
      cutIndex = i;
      notes.push(`中文集号命中：${t}（无季号 → 默认 Season 1）`);
      break;
    }
  }

  /* ---- 2. 动漫：`[Group] Title - 05 [...]` ---- */
  let releaseGroup: string | null = null;
  if (episode === null) {
    const anime = ANIME_RE.exec(base.trim());
    if (anime) {
      releaseGroup = anime[1]!.trim();
      absoluteEpisode = Number(anime[3]);
      // 标题部分再走一次去噪截断
      const inner = parseTitleTokens(tokenize(anime[2]!));
      return {
        rawName: raw,
        kindHint: 'anime',
        title: inner.title || (anime[2] ?? '').trim(),
        cleanTitle: cleanTitle(inner.title || (anime[2] ?? '').trim()),
        year: inner.year,
        season: null,
        episode: null,
        absoluteEpisode,
        releaseGroup,
        tags: inner.tags,
        confidence: 0.85,
        parseNotes: [`动漫模式命中：字幕组=${releaseGroup} 集数=${absoluteEpisode}`, ...notes],
      };
    }
    const bracket = ANIME_BRACKET_RE.exec(base.trim());
    if (bracket) {
      // 有字幕组但没解析出集数 —— 仍记下组名，集数留空并降置信度
      releaseGroup = bracket[1]!.trim();
      notes.push(`仅命中字幕组，未识别出集数：${releaseGroup}`);
    }
  }

  /* ---- 3. 去噪词截断 ---- */
  const head = tokens.slice(0, cutIndex);
  const parsed = parseTitleTokens(head);
  const tags = parsed.tags;

  /* ---- 4. 发布组：末尾 -XXX ---- */
  if (!releaseGroup) {
    const g = TRAILING_GROUP_RE.exec(base.trim());
    if (g && !YEAR_RE.test(g[1]!)) releaseGroup = g[1]!;
  }

  /* ---- 5. 标题兜底：目录名 ---- */
  let title = parsed.title;
  if (!title && hint.dirTitle) {
    title = hint.dirTitle;
    notes.push('文件名解析不出标题，回退到父目录名');
  }

  /* ---- 6. 类型推断与置信度 ---- */
  let kindHint: ParsedName['kindHint'] = 'unknown';
  let confidence = 0.5;

  if (episode !== null) {
    kindHint = hint.contentKind === 'anime' ? 'anime' : 'series';
    confidence = parsed.year !== null ? 0.9 : 0.85;
  } else if (absoluteEpisode !== null) {
    kindHint = 'anime';
  } else if (parsed.year !== null) {
    kindHint = 'movie';
    confidence = 0.95;
    if (head.length <= 1) {
      confidence = 0.6;
      notes.push('只有年份、标题 token 过少');
    }
  } else if (title) {
    kindHint = 'movie';
    confidence = 0.6;
    notes.push('无年份、无季集 —— 可能是电影，但无法确认');
  } else {
    confidence = 0;
    notes.push('★ 解析失败：既无标题也无结构');
  }

  if (hint.contentKind && hint.contentKind !== 'mixed' && kindHint === 'movie' && hint.contentKind !== 'movie') {
    // 库类型给了明确先验（如 anime 库里的电影式命名）→ 以库为准
    kindHint = hint.contentKind === 'documentary' || hint.contentKind === 'other'
      ? 'movie'
      : (hint.contentKind as ParsedName['kindHint']);
    notes.push(`以库类型为准修正 kindHint → ${kindHint}`);
  }

  // ★ 没有标题 = 这一条没法用，必须进待确认队列（设计 §3.4）
  if (!title) {
    confidence = 0;
    notes.push('★ 解析失败：没有可辨识的标题');
  }

  return {
    rawName: raw,
    kindHint,
    title,
    cleanTitle: cleanTitle(title),
    year: parsed.year,
    season,
    episode,
    absoluteEpisode,
    releaseGroup,
    tags,
    confidence,
    parseNotes: notes,
  };
}

/**
 * 从 token 数组里抽【标题 + 年份 + 技术标签】。
 *
 * 规则（顺序固定，与设计 §3.3 一致）：
 *   年份 → 命中即截断；去噪词 → 命中即截断；剩下的都是标题。
 */
function parseTitleTokens(tokens: string[]): {
  title: string; year: number | null; tags: string[];
} {
  let year: number | null = null;
  const tags: string[] = [];
  const titleTokens: string[] = [];
  let cut = false;

  for (const t of tokens) {
    if (cut) {
      if (isNoise(t)) tags.push(t.toLowerCase());
      continue;
    }
    if (YEAR_RE.test(t)) {
      year = Number(t);
      cut = true;
      continue;
    }
    if (isNoise(t)) {
      tags.push(t.toLowerCase());
      cut = true;
      continue;
    }
    titleTokens.push(t);
  }

  return { title: titleTokens.join(' ').trim(), year, tags };
}

/**
 * 生成版本标签（写入 media_file.version_label）。
 *
 * 设计 §4.6：分辨率 + HDR + 来源 + 字幕组。
 * ★ 只基于文件名标签，不混用 Probe 结果 —— Probe 结果由 Service 层合并，
 *   Parser 保持零依赖。
 */
export function versionLabelFromTags(parsed: ParsedName): string {
  const parts: string[] = [];
  const tags = parsed.tags;

  if (tags.includes('2160p') || tags.includes('4k') || tags.includes('uhd')) parts.push('4K');
  else if (tags.includes('1080p') || tags.includes('1080i')) parts.push('1080p');
  else if (tags.includes('720p')) parts.push('720p');

  if (tags.includes('dolby') || tags.includes('dv') || tags.includes('dovi')) parts.push('DV');
  else if (tags.includes('hdr10+') || tags.includes('hdr10plus')) parts.push('HDR10+');
  else if (tags.includes('hdr10') || tags.includes('hdr')) parts.push('HDR');
  else if (tags.includes('hlg')) parts.push('HLG');

  if (tags.includes('remux') || tags.includes('bdremux')) parts.push('Remux');
  else if (tags.includes('bluray') || tags.includes('blu-ray') || tags.includes('bdrip')) parts.push('BluRay');
  else if (tags.includes('web-dl') || tags.includes('webdl')) parts.push('WEB-DL');
  else if (tags.includes('webrip')) parts.push('WEBRip');

  if (parsed.releaseGroup) parts.push(parsed.releaseGroup);

  return parts.length > 0 ? parts.join(' ') : '默认';
}
