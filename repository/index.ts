/**
 * MyCinema · Repository 层统一出口
 *
 * 分层：数据库 → **Repository（本目录）** → Service → UI
 *
 * 运行（零依赖，Node 内置能力）：
 *   node --experimental-strip-types --experimental-sqlite <script>.ts
 *
 * 本层只做**数据访问**：CRUD、事务、基础查询。
 * 不含业务规则（规则在 Service）—— 唯一例外是 system 频道 / 栏目不可删除/不可重命名，
 * 那是 ADR-0003 / ADR-0005 要求的**安全网**，Service 仍需转成用户可见提示。
 *
 * 尚未建 Repository 的表（后续阶段按需补）：
 *   season / person / credit / metadata / work_metadata / user_list
 */

export * from './db.ts';
export * from './types.ts';
export * from './asset.ts';
export * from './artwork.ts';
export * from './work.ts';
export * from './media_file.ts';
export * from './episode.ts';
export * from './parser.ts';
export * from './scan.ts';
export * from './match.ts';          // S5：归并落库 + 人工修正入口
export * from './dir_cache.ts';      // S6-2：WebDAV 目录缓存层（★ Scanner 不感知）
export * from './collection.ts';
export * from './channel.ts';
export * from './section.ts';           // P9 Step 4 · M0/M3：频道内栏目（0007_section.sql）
export * from './playback.ts';
export * from './library.ts';
