/**
 * Probe 层 · 媒体技术信息获取
 *
 * ★ 只做一件事：拿到**技术参数**。不做作品判断（Matcher）、不查 TMDB、不碰 UI。
 *
 * 设计：docs/SCAN_SYSTEM_DESIGN.md §4
 *
 * ★★ 降级策略由 `ProbeMode` 决定，而 ProbeMode 来自 **Provider 自报**（provider.ts）。
 *     调用方**永远不能**擅自把远程源升级成 `full` ——
 *     115 挂载盘跑完整 ffprobe = 把整个文件下载一遍。
 */

import { execFile } from 'node:child_process';
import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import type { ProbeMode, ProbeResult, AudioTrack, SubtitleInfo, HdrType } from './types.ts';
import { REMOTE_PROBE_BYTES } from './provider.ts';

const execFileAsync = promisify(execFile);

/** ffprobe 可执行文件路径（可用环境变量覆盖） */
export function ffprobePath(): string {
  return process.env.MYCINEMA_FFPROBE ?? 'ffprobe';
}

/** ProbeMode → media_file.probe_depth（落库值） */
export function probeDepthOf(mode: ProbeMode): ProbeResult['depth'] {
  switch (mode) {
    case 'full': return 'full';
    case 'header_only': return 'header';
    case 'metadata_only': return 'metadata';
    case 'filename_only': return 'none';
  }
}

// ===========================================================================
// 一、纯解析（零 IO —— 没装 ffprobe 也能单测）
// ===========================================================================

/** ffprobe -show_format -show_streams 的 JSON 结构（只声明用到的字段） */
export interface FfprobeJson {
  format?: {
    format_name?: string;
    duration?: string;
    bit_rate?: string;
  };
  streams?: FfprobeStream[];
}

export interface FfprobeStream {
  codec_type?: 'video' | 'audio' | 'subtitle' | 'data' | 'attachment';
  codec_name?: string;
  width?: number;
  height?: number;
  bits_per_raw_sample?: string;
  color_transfer?: string;
  /** ★ DV / HDR10+ 的元数据在这里，不看这里会全部误判成 HDR10 */
  side_data_list?: { side_data_type?: string }[];
  channels?: number;
  channel_layout?: string;
  'TAG:language'?: string;
  tags?: Record<string, string>;
  disposition?: { default?: number; forced?: number };
}

/**
 * 解析 ffprobe 输出。
 *
 * ★ DV 判定（设计 §4.3）：**不能只看 `color_transfer`** ——
 *   DV Profile 7/8 的基础层就是 HDR10，只看 transfer 会把所有 DV 片判成 hdr10。
 *   必须查 `side_data_list` 里的 DOVI configuration record。
 */
export function parseProbeOutput(json: FfprobeJson): ProbeResult {
  const streams = json.streams ?? [];
  const video = streams.find((s) => s.codec_type === 'video');
  const fmt = json.format ?? {};

  const width = video?.width;
  const height = video?.height;

  const hdr = detectHdr(video);

  const audioTracks: AudioTrack[] = streams
    .filter((s) => s.codec_type === 'audio')
    .map((s, i) => ({
      index: i + 1,
      codec: s.codec_name,
      channels: s.channels,
      layout: s.channel_layout,
      lang: s.tags?.language ?? s['TAG:language'],
      title: s.tags?.title,
      isDefault: (s.disposition?.default ?? 0) === 1,
    }));

  const subtitles: SubtitleInfo[] = streams
    .filter((s) => s.codec_type === 'subtitle')
    .map((s, i) => ({
      index: i + 1,
      codec: s.codec_name,
      lang: s.tags?.language ?? s['TAG:language'],
      title: s.tags?.title,
      isDefault: (s.disposition?.default ?? 0) === 1,
      isForced: (s.disposition?.forced ?? 0) === 1,
      external: false,
    }));

  const durationSec = fmt.duration ? Number(fmt.duration) : undefined;
  const bitrateKbps = fmt.bit_rate ? Math.round(Number(fmt.bit_rate) / 1000) : undefined;
  const container = fmt.format_name?.split(',')[0];
  const sourceTag = guessSourceTag(bitrateKbps, container);

  return {
    status: 'ok',
    depth: 'full',
    container,
    durationSec: Number.isFinite(durationSec) ? durationSec : undefined,
    bitrateKbps,
    video: {
      codec: video?.codec_name,
      width,
      height,
      bitDepth: video?.bits_per_raw_sample ? Number(video.bits_per_raw_sample) : undefined,
      hdrType: hdr.type,
      hdrConfidence: hdr.confidence,
    },
    audioTracks,
    subtitles,
    resolutionClass: resolutionClassOf(width, height),
    sourceTag: sourceTag.tag,
    sourceTagConfidence: sourceTag.confidence,
  };
}

/** HDR 类型定义在 types.ts（避免 index.ts 的重复导出冲突） */
export type { HdrType };

/** HDR 判定（优先级从高到低，见设计 §4.3） */
export function detectHdr(
  video?: FfprobeStream,
): { type: HdrType; confidence: number } {
  const sides = (video?.side_data_list ?? []).map((s) => (s.side_data_type ?? '').toLowerCase());
  const transfer = (video?.color_transfer ?? '').toLowerCase();

  if (sides.some((s) => s.includes('dovi'))) {
    return { type: 'dv', confidence: 0.95 };
  }
  if (sides.some((s) => s.includes('hdr10+') || s.includes('smpte2094') || s.includes('2094-40'))) {
    return { type: 'hdr10plus', confidence: 0.9 };
  }
  if (transfer === 'smpte2084') {
    const hasMeta = sides.some(
      (s) => s.includes('mastering display') || s.includes('content light level') || s.includes('maxcll'),
    );
    return { type: 'hdr10', confidence: hasMeta ? 0.9 : 0.6 };
  }
  if (transfer === 'arib-std-b67') {
    return { type: 'hlg', confidence: 0.85 };
  }
  return { type: 'sdr', confidence: 1 };
}

export function resolutionClassOf(
  width?: number,
  height?: number,
): ProbeResult['resolutionClass'] {
  const h = height ?? 0;
  const w = width ?? 0;
  if (h >= 2160 || w >= 3840) return '4k';
  if (h >= 1080 || w >= 1920) return '1080p';
  if (h >= 720 || w >= 1280) return '720p';
  if (h > 0) return 'sd';
  return 'other';
}

/**
 * Remux 兜底猜测（设计 §4.6）。
 * ★ 技术参数**不能**可靠判定 remux —— 它描述的是"来源"不是"编码结果"。
 *   所以只在"高码率 + 原盘容器"时给个 0.5 的低置信标签，UI 不强显示。
 */
export function guessSourceTag(
  bitrateKbps?: number,
  container?: string,
): { tag: ProbeResult['sourceTag']; confidence: number } {
  if (bitrateKbps && bitrateKbps >= 20_000 && (container === 'matroska' || container === 'mpegts')) {
    return { tag: 'remux', confidence: 0.5 };
  }
  return { tag: 'unknown', confidence: 0 };
}

// ===========================================================================
// 二、IO（调 ffprobe + 降级）
// ===========================================================================

export interface ProbeFileOptions {
  /** ★ 来自 provider.probeMode()，调用方不得擅自升级 */
  mode: ProbeMode;
  /** 单文件超时（毫秒） */
  timeoutMs?: number;
  /** 覆盖 ffprobe 路径（测试用） */
  bin?: string;
}

/**
 * 探测单个文件。
 *
 * ★ **永不抛错** —— 探测失败返回 `status='failed'` 并带上原因。
 *   一个坏文件不能阻塞整批扫描（设计 §6.4）。
 *
 * - `metadata_only` / `filename_only` → 直接 `skipped`，**根本不启动 ffprobe**
 * - `header_only` → 加 `-probesize 8M -analyzeduration 8M`，只读前几 MB
 */
export async function probeFile(
  absPath: string,
  opts: ProbeFileOptions,
): Promise<ProbeResult> {
  const depth = probeDepthOf(opts.mode);

  if (opts.mode === 'metadata_only' || opts.mode === 'filename_only') {
    return {
      status: 'skipped',
      depth,
      audioTracks: [],
      subtitles: [],
      resolutionClass: 'other',
      sourceTag: 'unknown',
      sourceTagConfidence: 0,
    };
  }

  const args = [
    '-v', 'quiet',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
  ];
  if (opts.mode === 'header_only') {
    args.push('-probesize', '8M', '-analyzeduration', '8M');
  }
  args.push(absPath);

  try {
    const { stdout } = await execFileAsync(opts.bin ?? ffprobePath(), args, {
      timeout: opts.timeoutMs ?? 60_000,
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
    });
    const parsed = parseProbeOutput(JSON.parse(stdout) as FfprobeJson);
    return { ...parsed, depth };
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    const reason = e.code === 'ENOENT'
      ? 'ffprobe 不可用（未安装或不在 PATH）'
      : (e.message ?? String(err));
    return {
      status: 'failed',
      depth,
      error: reason,
      audioTracks: [],
      subtitles: [],
      resolutionClass: 'other',
      sourceTag: 'unknown',
      sourceTagConfidence: 0,
    };
  }
}

// ===========================================================================
// 三、★ S6-5 远程探测（Range + 探测临时工件 + ffprobe）
// ===========================================================================

/**
 * 远程探测需要的**最小能力面**（结构化接口，避免 Probe 反向依赖 Provider 实现类）。
 *
 * ★ 只暴露"能读一段字节"和"最多能读多少" —— 探测层不关心它是 WebDAV 还是别的协议。
 */
export interface RemoteReadable {
  readRange(rootPath: string, relPath: string, from: number, to: number): Promise<Uint8Array>;
  probeMaxBytes(): number | null;
}

export interface RemoteProbeOptions {
  /** 单文件超时（毫秒） */
  timeoutMs?: number;
  /** 覆盖 ffprobe 路径（测试用） */
  bin?: string;
  /**
   * ★ **探测临时工件（temporary artifact）** 目录（默认 `.workbuddy/tmp/probe/`）。
   *
   * ★ 术语：这里的东西**不是**日志 / 缓存 / 构建产物 —— 它只在**单次探测**内存活，
   *   用完即删；崩溃残留是**允许**的（Q-af 规则 4）。不要管它叫"垃圾文件"。
   */
  tmpDir?: string;
  /**
   * ★ 注入点：对**本地探测临时工件**跑探测。
   *
   * 默认实现 = `probeFile(tmp, { mode: 'full' })`（工件本来就 ≤8MB，
   * 对它跑 full 是安全的）。单测注入假的 ffprobe 结果。
   */
  probeLocal?: (
    absPath: string,
    opts: { timeoutMs?: number; bin?: string },
  ) => Promise<ProbeResult>;
}

/**
 * **探测临时工件（temporary artifact）** 目录（Q-af：固定目录、文件名自解释，好认好删）。
 *
 * ★ 它既不是日志也不是缓存：生命周期是"单次探测内"，与 `.workbuddy/tmp/` 下
 *   其它临时目录（`scan-test-*` / 备份等）**不是一类东西**，不得混为一谈。
 */
export function probeTmpDir(): string {
  return join(process.cwd(), '.workbuddy', 'tmp', 'probe');
}

/**
 * ★ 远程源探测（`header_only` 档位的落地方式，设计 §5.2）。
 *
 * ★★ 为什么不能把 URL 直接交给 ffprobe：
 *   给它一个 URL，它自己决定读多少，**我们拦不住**。
 *   所以必须自己 Range 读 ≤8MB → 落**探测临时工件** → 让 ffprobe 打本地文件。
 *
 * 流程：
 *   1. 档位不是 `header_only` → 直接 `skipped`（**0 字节**，挂载盘/不支持 Range 都走这里）
 *   2. `readRange(0, cap-1)`，`cap = min(probeMaxBytes(), 8MB)`
 *   3. 写入**探测临时工件** `.workbuddy/tmp/probe/<sourceId>-<hash>.part`
 *   4. ffprobe 打这个工件（`full` 模式也安全 —— 工件本来就只有 8MB）
 *   5. ★ `finally` 里 `unlink` **自己创建的这一个工件**（Q-af 规则 2：单文件删除，
 *      不递归、不批量；崩溃残留不做兜底清理）
 *
 * ★ 永不抛错（与 `probeFile` 一致）：失败返回 `status='failed'`。
 */
export async function probeRemoteHead(
  source: RemoteReadable,
  entry: { rootPath: string; relPath: string; sourceId: number },
  opts: RemoteProbeOptions & { mode?: ProbeMode } = {},
): Promise<ProbeResult> {
  const mode = opts.mode ?? 'header_only';
  const skipped = (): ProbeResult => ({
    status: 'skipped',
    depth: probeDepthOf(mode === 'header_only' ? 'header_only' : mode),
    audioTracks: [],
    subtitles: [],
    resolutionClass: 'other',
    sourceTag: 'unknown',
    sourceTagConfidence: 0,
  });

  // ★ 只有实测支持 Range 的 header_only 才允许读字节
  if (mode !== 'header_only') return skipped();

  const cap = Math.min(source.probeMaxBytes() ?? REMOTE_PROBE_BYTES, REMOTE_PROBE_BYTES);
  let bytes: Uint8Array;
  try {
    bytes = await source.readRange(entry.rootPath, entry.relPath, 0, cap - 1);
  } catch (err) {
    return {
      status: 'failed',
      depth: 'header',
      error: `远程探测读取失败：${(err as Error).message}`,
      audioTracks: [],
      subtitles: [],
      resolutionClass: 'other',
      sourceTag: 'unknown',
      sourceTagConfidence: 0,
    };
  }

  if (bytes.length === 0) {
    return {
      status: 'failed',
      depth: 'header',
      error: '远程探测读到 0 字节（空文件或越界）',
      audioTracks: [],
      subtitles: [],
      resolutionClass: 'other',
      sourceTag: 'unknown',
      sourceTagConfidence: 0,
    };
  }

  const dir = opts.tmpDir ?? probeTmpDir();
  const hash = createHash('sha1').update(`${entry.rootPath}|${entry.relPath}`).digest('hex').slice(0, 16);
  const tmpPath = join(dir, `${entry.sourceId}-${hash}.part`);

  try {
    await mkdir(dir, { recursive: true }); // ★ 只建目录，绝不删目录
    await writeFile(tmpPath, bytes);

    const run = opts.probeLocal
      ?? ((absPath: string, o: { timeoutMs?: number; bin?: string }): Promise<ProbeResult> =>
        probeFile(absPath, { mode: 'full', ...(o.timeoutMs !== undefined ? { timeoutMs: o.timeoutMs } : {}), ...(o.bin !== undefined ? { bin: o.bin } : {}) }));

    const r = await run(tmpPath, {
      ...(opts.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
      ...(opts.bin !== undefined ? { bin: opts.bin } : {}),
    });
    // ★ 深度如实记为 `header` —— 我们只读了头 8MB，不是完整文件
    return { ...r, depth: 'header' };
  } catch (err) {
    return {
      status: 'failed',
      depth: 'header',
      error: (err as Error).message ?? '远程探测失败',
      audioTracks: [],
      subtitles: [],
      resolutionClass: 'other',
      sourceTag: 'unknown',
      sourceTagConfidence: 0,
    };
  } finally {
    // ★★ Q-af 规则 2：只删**自己创建的这一个探测临时工件**。禁止递归 / 批量删除（D-020）
    try {
      await unlink(tmpPath);
    } catch {
      /* 工件已不存在 / 权限问题 —— 残留交给用户人工清理（Q-af 规则 4 允许崩溃残留） */
    }
  }
}

/** 外挂字幕格式 */
const SUBTITLE_EXT: Record<string, SubtitleInfo['format']> = {
  srt: 'srt', ass: 'ass', ssa: 'ssa', vtt: 'vtt', sup: 'sup', idx: 'idx',
};

/**
 * 扫描同目录的外挂字幕（本地源专用）。
 *
 * 匹配规则：与视频文件**同名**（`Movie.srt` / `Movie.zh-Hans.srt` / `Movie.ass`），
 * 或位于 `Subs/` `Subtitles/` 子目录下的同名文件。
 *
 * ★ 只列目录、不读内容 —— 因此**适用于挂载盘**，不需要降级。
 */
export async function scanExternalSubtitles(absPath: string): Promise<SubtitleInfo[]> {
  const dir = dirname(absPath);
  const base = absPath.slice(absPath.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');
  const out: SubtitleInfo[] = [];

  const collect = async (d: string, prefix: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(d, { withFileTypes: true });
    } catch {
      return; // 目录读不到就算了，不影响主流程
    }
    for (const e of entries) {
      if (!e.isFile()) continue;
      const ext = e.name.slice(e.name.lastIndexOf('.') + 1).toLowerCase();
      const fmt = SUBTITLE_EXT[ext];
      if (!fmt) continue;
      const stem = e.name.slice(0, e.name.lastIndexOf('.'));
      // 同名，或 "同名.xxx"（语言后缀）
      if (stem === base || stem.startsWith(`${base}.`)) {
        out.push({ external: true, relPath: `${prefix}${e.name}`, format: fmt });
      }
    }
  };

  await collect(dir, '');
  for (const sub of ['Subs', 'Subtitles', '字幕']) {
    await collect(join(dir, sub), `${sub}/`);
  }
  return out;
}
