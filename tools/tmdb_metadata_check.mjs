/* ★ G-A · TMDB 非 UI 服务链路 桩环境验证（⛔ 零联网 · ⛔ 不改产品代码 · ⛔ 不改契约）
 *
 *   验证对象：
 *     `service/tmdb_client.ts`  —— 传输 + 字段投影（纯函数 `project` / `yearOf`）
 *     `service/metadata_service.ts` —— 编排（锁定保护 / 消歧 / 落库）
 *
 *   ★ 断言口径：
 *     · 本批通过项 ／ 既有失败 ／ 新增失败 ／ 未执行项 **分别记录**
 *     · 桩环境通过 ⛔ 不等同于真实联网验收
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../repository/db.ts';
import { insertWork, getWork } from '../repository/work.ts';
import { TmdbClient, TmdbError, project, yearOf } from '../service/tmdb_client.ts';
import {
  matchWork, parseLocked, serializeLocked, NO_AUTO_SCRAPE_KINDS, AUTO_WRITABLE_FIELDS,
} from '../service/metadata_service.ts';

const ROOT = new URL('..', import.meta.url).pathname;
let pass = 0;
let fail = 0;
const rows = [];
function ok(name, cond, extra) {
  if (cond) { pass += 1; rows.push('  PASS  ' + name); } else {
    fail += 1;
    rows.push('  FAIL  ' + name + (extra !== undefined ? '  | ' + JSON.stringify(extra) : ''));
  }
}

/** 注入桩 fetch（★ 只依赖 `ok` / `status` / `json`） */
function mkClient(handler, apiKey = 'stub-key-000') {
  return new TmdbClient({ apiKey, fetchImpl: handler });
}
const okJson = (body) => async () => ({ ok: true, status: 200, json: async () => body });

const MOVIE = {
  id: 157336, title: '星际穿越', original_title: 'Interstellar',
  release_date: '2014-11-05', overview: 'TMDB-OVERVIEW',
  poster_path: '/p.jpg', backdrop_path: '/b.jpg',
  vote_average: 8.4, vote_count: 30000, runtime: 169,
  genres: [{ name: '科幻' }, { name: '冒险' }],
};

console.log('=== G-A · TMDB 非 UI 服务链路 桩环境验证（零联网）===');

/* ======================================== A. 纯函数层 */
console.log('\nA. 纯函数层（project / yearOf）');

ok('A1 yearOf("2014-11-05") = 2014', yearOf('2014-11-05') === 2014, yearOf('2014-11-05'));
ok('A2 yearOf("2014") = 2014', yearOf('2014') === 2014, yearOf('2014'));
ok('A3 yearOf(null/""/"abc") = null',
  yearOf(null) === null && yearOf('') === null && yearOf('abc') === null);

const p1 = project('movie', MOVIE);
ok('A4 project 映射 tmdbId/title/originalTitle', p1?.tmdbId === 157336
  && p1.title === '星际穿越' && p1.originalTitle === 'Interstellar', p1);
ok('A5 project 映射 year/releaseDate/runtimeMin',
  p1?.year === 2014 && p1.releaseDate === '2014-11-05' && p1.runtimeMin === 169, p1);
ok('A6 project 映射 posterPath/backdropPath',
  p1?.posterPath === '/p.jpg' && p1?.backdropPath === '/b.jpg', p1);
ok('A7 project 映射 voteAverage/voteCount/genres',
  p1?.voteAverage === 8.4 && p1.voteCount === 30000
  && JSON.stringify(p1.genres) === JSON.stringify(['科幻', '冒险']), p1);
ok('A8 project(null / 无 id) = null', project('movie', null) === null
  && project('movie', { title: 'x' }) === null);
ok('A9 project 无标题 = null', project('movie', { id: 1 }) === null);

/* ======================================== B. 客户端层（注入桩 fetch） */
console.log('\nB. 客户端层（注入桩 fetch）');

/* B1 无 Key ⇒ 抛 no_api_key */
let b1 = null;
try {
  await new TmdbClient({ apiKey: '', fetchImpl: okJson({ results: [] }) }).searchMovie('X');
} catch (e) { b1 = e; }
ok('B1 无 Key ⇒ TmdbError(no_api_key)',
  b1 instanceof TmdbError && b1.kind === 'no_api_key');

/* B2 电影搜索 URL 正确 */
let capUrl = '';
const c2 = mkClient(async (u) => { capUrl = u; return { ok: true, status: 200, json: async () => ({ results: [MOVIE] }) }; });
const r2 = await c2.searchMovie('星际穿越', 2014);
ok('B2a URL 指向 /search/movie', capUrl.includes('/search/movie'), capUrl);
ok('B2b URL 含 query/language/year',
  capUrl.includes('query=') && capUrl.includes('language=') && capUrl.includes('year=2014'), capUrl);
ok('B2c 返回 1 个候选且 tmdbId 正确', r2.length === 1 && r2[0].tmdbId === 157336, r2);

/* B3 剧集搜索路径 */
let capUrl3 = '';
const c3 = mkClient(async (u) => { capUrl3 = u; return { ok: true, status: 200, json: async () => ({ results: [{ id: 1, name: '剧', first_air_date: '2020-01-01', episode_run_time: [45] }] }) }; });
const r3 = await c3.searchTv('剧', 2020);
ok('B3a URL 指向 /search/tv', capUrl3.includes('/search/tv'), capUrl3);
ok('B3b name → title 映射 & episode_run_time → runtimeMin',
  r3.length === 1 && r3[0].title === '剧' && r3[0].runtimeMin === 45, r3);

/* Invalid envelopes must not masquerade as an empty successful search. */
for (const [name, body] of [['B4', {}], ['B5', {results: null}]]) {
  let error;
  try { await mkClient(okJson(body)).searchMovie('X'); } catch(e) { error = e; }
  ok(name + ' invalid results => bad_response', error instanceof TmdbError && error.kind === 'bad_response');
}

/* B6 空标题 ⇒ 不发请求 */
let called = false;
const r6 = await mkClient(async () => { called = true; return { ok: true, status: 200, json: async () => ({ results: [] }) }; }).searchMovie('   ');
ok('B6 空标题 ⇒ 不发请求（called=false）', called === false && r6.length === 0, { called, r6 });

/* B7 ★ 凭据脱敏：错误消息绝不含 apiKey */
const SECRET = 'SUPER-SECRET-KEY-9f8e7d';
let b7 = null;
try {
  await mkClient(async () => ({
    ok: false, status: 401, json: async () => ({ status_message: 'Invalid API key: You must be granted a valid key.' }),
  }), SECRET).searchMovie('X');
} catch (e) { b7 = e; }
ok('B7a 401 ⇒ TmdbError(http_error)', b7 instanceof TmdbError && b7.kind === 'http_error', b7 && b7.message);
ok('B7b ★ 错误消息不含 apiKey', b7 instanceof Error && !b7.message.includes(SECRET), b7 && b7.message);
ok('B7c 错误只含 HTTP 状态，不回显不可信服务消息', b7 instanceof Error && b7.message.includes('HTTP 401') && !b7.message.includes('Invalid API key'));

/* B8 非 JSON body ⇒ 仅用状态码，不抛二次错误 */
let b8 = null;
try {
  await mkClient(async () => ({
    ok: false, status: 404, json: async () => { throw new Error('not json'); },
  }), SECRET).searchMovie('X');
} catch (e) { b8 = e; }
ok('B8 非 JSON body ⇒ http_error 且不抛二次错误',
  b8 instanceof TmdbError && b8.kind === 'http_error' && b8.status === 404, b8 && b8.message);

/* B9 网络层失败 ⇒ network_error */
let b9 = null;
try { await mkClient(async () => { throw new Error('ECONNREFUSED'); }, SECRET).searchMovie('X'); }
catch (e) { b9 = e; }
ok('B9 网络失败 ⇒ network_error 且不泄露 Key',
  b9 instanceof TmdbError && b9.kind === 'network_error' && !b9.message.includes(SECRET),
  b9 && b9.message);

/* B10 图片 URL 构造 */
const c10 = mkClient(okJson({ results: [] }));
ok('B10a imageUrl(null) = null', c10.imageUrl(null) === null);
ok('B10b imageUrl("/p.jpg") 正确',
  c10.imageUrl('/p.jpg', 'w500') === 'https://image.tmdb.org/t/p/w500/p.jpg', c10.imageUrl('/p.jpg', 'w500'));

/* ======================================== C. 编排层（临时库真实落库） */
console.log('\nC. 编排层（临时库真实落库）');

const tmpDir = mkdtempSync(join(tmpdir(), 'ga-meta-'));
const dbPath = join(tmpDir, 'ga.db').replace(/\\/g, '/');
const db = openDb({ path: dbPath, migrate: true });

/* C1 · kind='other' ⇒ ignored，零写入 */
const idOther = insertWork(db, { kind: 'other', title: '家庭录像 2024', year: 2024 });
let fetchCalled = [];
const stubTrack = (body) => async (u) => {
  fetchCalled.push(String(u));
  const path = new URL(u).pathname;
  const response = path.endsWith('/images') ? {posters: [], backdrops: []}
    : path.includes('/search/') ? body : body.results?.find(r => r.id === Number(path.split('/').pop())) || {};
  return { ok: true, status: 200, json: async () => response };
};
const rOther = await matchWork(db, idOther, {
  apiKey: 'k', fetchImpl: stubTrack({ results: [MOVIE] }),
});
ok('C1a kind=other ⇒ status=ignored', rOther.status === 'ignored', rOther);
ok('C1b kind=other ⇒ 未发任何 TMDB 请求', fetchCalled.length === 0, fetchCalled);
ok('C1c kind=other ⇒ 写入字段为空', rOther.writtenFields.length === 0, rOther.writtenFields);

/* C2 · 正常匹配 ⇒ matched
   ★ 每个用例前清空共享的请求记录数组（用例间状态隔离，
     ⛔ 否则 C3d 会读到 C2 的请求 ⇒ 工装误报） */
fetchCalled.length = 0;
const idM = insertWork(db, { kind: 'movie', title: '星际穿越', year: 2014 });
const rM = await matchWork(db, idM, {
  apiKey: 'k', fetchImpl: stubTrack({ results: [MOVIE] }),
});
ok('C2a 唯一候选 ⇒ status=matched', rM.status === 'matched', rM);
ok('C2b strategy=title_year & confidence=1',
  rM.strategy === 'title_year' && rM.confidence === 1, rM);
ok('C2c 落库 tmdb_id/overview/runtime_min', (() => {
  const w = getWork(db, idM);
  return w?.tmdb_id === 157336 && w.overview === 'TMDB-OVERVIEW' && w.runtime_min === 169;
})(), getWork(db, idM) && {
  tmdb_id: getWork(db, idM).tmdb_id,
  overview: getWork(db, idM).overview,
  runtime_min: getWork(db, idM).runtime_min,
  scrape_state: getWork(db, idM).scrape_state,
});
ok('C2d scrape_state=matched', getWork(db, idM)?.scrape_state === 'matched',
  getWork(db, idM)?.scrape_state);

/* C3 · ★ 手动锁定保护：locked 字段不被覆盖 */
fetchCalled.length = 0;
const idL = insertWork(db, { kind: 'movie', title: '被锁定影片', year: 2019 });
db.prepare('UPDATE work SET overview = ?, scrape_state = ? WHERE id = ?')
  .run('MY-MANUAL-OVERVIEW', 'confirmed', idL);
const before = getWork(db, idL);
const rL = await matchWork(db, idL, {
  apiKey: 'k',
  fetchImpl: stubTrack({ results: [{ ...MOVIE, id: 999, overview: 'FROM-TMDB' }] }),
});
const after = getWork(db, idL);
ok('C3a scrape_state=confirmed ⇒ status=locked', rL.status === 'locked', rL);
ok('C3b ★ 手动 overview 未被覆盖',
  before?.overview === 'MY-MANUAL-OVERVIEW' && after?.overview === 'MY-MANUAL-OVERVIEW',
  { before: before?.overview, after: after?.overview });
ok('C3c ★ 写入字段为空（整行跳过）', rL.writtenFields.length === 0, rL.writtenFields);
ok('C3d 未发 TMDB 请求', fetchCalled.length === 0, fetchCalled);

/* C4 · 部分锁定：仅锁定 overview ⇒ 其余字段照写 */
const idP = insertWork(db, { kind: 'movie', title: '部分锁定影片', year: 2015 });
db.prepare('UPDATE work SET overview = ?, locked_fields = ? WHERE id = ?')
  .run('KEEP-ME', JSON.stringify(['overview']), idP);
const rP = await matchWork(db, idP, {
  apiKey: 'k',
  fetchImpl: stubTrack({ results: [{ ...MOVIE, id: 555, title: '部分锁定影片', overview: 'TMDB-NEW', runtime: 120 }] }),
});
const afterP = getWork(db, idP);
ok('C4a status=matched', rP.status === 'matched', rP);
ok('C4b ★ locked overview 未被覆盖', afterP?.overview === 'KEEP-ME', afterP?.overview);
ok('C4c ★ 未锁定 runtime_min 已写入', afterP?.runtime_min === 120, afterP?.runtime_min);
ok('C4d ★ 未锁定 tmdb_id 已写入', afterP?.tmdb_id === 555, afterP?.tmdb_id);
ok('C4e writtenFields 不含 overview', !rP.writtenFields.includes('overview'), rP.writtenFields);

/* C5 · 无候选 ⇒ failed（且不清空既有绑定） */
const ga1_idF = insertWork(db, { kind: 'movie', title: '查无此片', year: 1900 });
db.prepare('UPDATE work SET tmdb_id = ? WHERE id = ?').run(4242, ga1_idF);
const ga1_rF = await matchWork(db, ga1_idF, { apiKey: 'k', fetchImpl: stubTrack({ results: [] }) });
const afterF = getWork(db, ga1_idF);
ok('C5a 无候选 ⇒ status=failed', ga1_rF.status === 'failed', ga1_rF);
ok('C5b ★ 既有 tmdb_id 未被清空', afterF?.tmdb_id === 4242, afterF?.tmdb_id);

/* C6 · 多候选 ⇒ conflict */
const idC = insertWork(db, { kind: 'movie', title: '重名影片', year: 2001 });
const dup = (i) => ({ ...MOVIE, id: 700 + i, title: '重名影片', release_date: '2001-01-01' });
const rC = await matchWork(db, idC, {
  apiKey: 'k',
  fetchImpl: stubTrack({ results: [dup(1), dup(2)] }),
});
ok('C6a 多候选同年份 ⇒ status=conflict', rC.status === 'conflict', rC);
ok('C6b candidates 非空（≤5）',
  rC.candidates.length > 0 && rC.candidates.length <= 5, rC.candidates);

/* C6c conflict ⇒ scrape_state 落 failed（五态无处安放 conflict） */
ok('C6c conflict ⇒ scrape_state=failed', getWork(db, idC)?.scrape_state === 'failed',
  getWork(db, idC)?.scrape_state);

db.close();
try { rmSync(tmpDir, { recursive: true, force: true }); } catch { /* 忽略清理失败 */ }

/* ==================================================================== */
/* D 组 · G-A 凭据解析层（`service/tmdb_credentials.ts`）               */
/* ★ 与 `S4A-5d` / `S1-GB-*` 同纪律：「登记新指纹」必须与「行为级强化断言」成对，  */
/*   ⛔ 不得只改数字；方向 = **强化**。                                     */
/* ==================================================================== */
const { readFileSync } = await import('node:fs');
/* ⛔ Windows：`new URL(...).pathname` 会得到 `/D:/...`（打不开）⇒ 必须 `fileURLToPath`（`F-29` 同类） */
const tcPath = fileURLToPath(new URL('../service/tmdb_credentials.ts', import.meta.url));
const tcCode = readFileSync(tcPath, 'utf8');

/** ★ 与 `media_entry_s1_check.mjs` 的 `sha12` **同算法**（SHA-256 前 12 位）。
 * 本次已授权变更增加 Cloud Provider 解析，故同步更新登记指纹。 */
const tcSha = createHash('sha256').update(readFileSync(tcPath)).digest('hex').slice(0, 12);

ok('D1 ★ 新增文件 `service/tmdb_credentials.ts` 已登记指纹（⛔ 未经授权不得再变）',
  tcSha === '4e373ac759a4', tcSha);
ok('D2 ★★ 复用**单一**凭据入口（`resolveCredential`）⇒ ⛔ 不新建第二套读取机制',
  /import\s*\{\s*resolveCredential\s*\}\s*from\s*'\.\/source_credentials\.ts'/.test(tcCode)
  && !/readFileSync\s*\(\s*process\.env/.test(tcCode));
ok('D3 ★★ 凭据层 ⛔ 不写日志 / ⛔ 不落库 / ⛔ Key 不进错误消息',
  !/\bconsole\.(log|warn|error|info|debug)\s*\(/.test(tcCode)
  && !/process\.stdout\.write\s*\(/.test(tcCode)
  && !/\b(INSERT|UPDATE|DELETE|CREATE TABLE)\b/i.test(tcCode)
  && !/new Error\([^)]*(apiKey|password)/i.test(tcCode));
ok('D4 ★ `resolveTmdbConfig` ⛔ **不接受** `apiKey` 覆盖（防调用方硬编码）',
  /Omit<TmdbConfig,\s*'apiKey'>/.test(tcCode));
ok('D5 ★ 未配置 / 空 Key ⇒ `null`（⛔ 不抛、⛔ 不回退空 Key）',
  /key\.length\s*>\s*0\s*\?\s*key\s*:\s*null/.test(tcCode));
const providerEnvRefs = tcCode.match(/process\.env\.[A-Z_]+/g) || [];
ok('D6 ★★ Cloud 选择只允许显式的非秘密配置入口，不读取 TMDB key/token 环境变量',
  providerEnvRefs.every(ref => ['process.env.LUMORA_TMDB_PROVIDER', 'process.env.LUMORA_TMDB_CLOUD_URL'].includes(ref)),
  providerEnvRefs);
ok('D7 ★ 保留 ref 唯一且为 `mycinema:tmdb`（⛔ 不得与 `mycinema:source:*` 混用）',
  /TMDB_SECRET_REF\s*=\s*'mycinema:tmdb'/.test(tcCode));

/* ==================================================================== */
/* E 组 · G-A-1 错误处理归一化（HY4 第 18 轮裁定 §C）                    */
/* ★ 与 D 组同纪律：登记指纹 ≠ 契约，必须配**行为级**证明。               */
/* ==================================================================== */
const { TmdbError: TErr } = await import('../service/tmdb_client.ts');
const { isIndeterminate } = await import('../service/metadata_service.ts');
const { openDb: openDb2 } = await import('../repository/db.ts');
const { insertWork: insertWork2, getWork: getWork2 } = await import('../repository/work.ts');

/* ⛔ E 组位于 C 组**之后**：`tmpDir` 已被清理 ⇒ 必须自建**独立**临时目录，
   ⛔ 不得复用 `dbPath`（否则 `unable to open database file`）。 */
const tmpDir2 = mkdtempSync(join(tmpdir(), 'ga1-err-'));
const dbPath2 = join(tmpDir2, 'ga1.db').replace(/\\/g, '/');
const db2 = openDb2({ path: dbPath2, migrate: true });
const ga1_mk2 = (handler) => ({ apiKey: 'k', fetchImpl: handler });
const ga1_badJson = (status) => async () => ({ ok: false, status, json: async () => ({ status_message: 'Invalid API key' }) });

/* E1 凭据无效（401）⇒ `auth_failed`，⛔ 不抛、⛔ 不伪装成「无结果」 */
const ga1_idA = insertWork2(db2, { kind: 'movie', title: '凭据无效影片', year: 2018 });
const ga1_rA = await matchWork(db2, ga1_idA, ga1_mk2(ga1_badJson(401)));
ok('E1a ★★ 401 ⇒ `outcome=auth_failed`（⛔ **不是** `not_found`）',
  ga1_rA.outcome === 'auth_failed', ga1_rA);
ok('E1b ★★ 401 ⇒ `status=failed` 但 **⛔ 不抛异常**（应用不崩溃）', ga1_rA.status === 'failed', ga1_rA);
ok('E1c ★★ 401 ⇒ `errorKind=http_error` / `errorStatus=401`（⛔ 不静默吞错）',
  ga1_rA.errorKind === 'http_error' && ga1_rA.errorStatus === 401, ga1_rA);
ok('E1d ★★ 401 ⇒ ⛔ **不改** `scrape_state`（未确定 ⇒ 不得误标失败）',
  getWork2(db2, ga1_idA)?.scrape_state === 'pending', getWork2(db2, ga1_idA)?.scrape_state);

/* E2 403 同样归为凭据无效 */
const ga1_idB = insertWork2(db2, { kind: 'movie', title: '403 影片', year: 2018 });
const ga1_rB = await matchWork(db2, ga1_idB, ga1_mk2(ga1_badJson(403)));
ok('E2 ★ 403 ⇒ 同样归为 `auth_failed`', ga1_rB.outcome === 'auth_failed', ga1_rB);

/* E3 网络异常 */
const ga1_idC2 = insertWork2(db2, { kind: 'movie', title: '网络失败影片', year: 2018 });
const ga1_rC2 = await matchWork(db2, ga1_idC2, ga1_mk2(async () => { throw new Error('ECONNREFUSED'); }));
ok('E3a ★★ 网络异常 ⇒ `outcome=network_failed`', ga1_rC2.outcome === 'network_failed', ga1_rC2);
ok('E3b ★★ 网络异常 ⇒ `errorKind=network_error`（⛔ 不静默）', ga1_rC2.errorKind === 'network_error', ga1_rC2);
ok('E3c ★ 网络异常 ⇒ ⛔ 不改 `scrape_state`', getWork2(db2, ga1_idC2)?.scrape_state === 'pending');

/* E4 服务端其它异常（500） */
const ga1_idD = insertWork2(db2, { kind: 'movie', title: '500 影片', year: 2018 });
const ga1_rD = await matchWork(db2, ga1_idD, ga1_mk2(ga1_badJson(500)));
ok('E4 ★ 500 ⇒ `outcome=server_failed`（与 `auth_failed` **严格区分**）',
  ga1_rD.outcome === 'server_failed', ga1_rD);

/* E5 无结果 */
const ga1_idE = insertWork2(db2, { kind: 'movie', title: '确实没有的影片', year: 2018 });
const ga1_rE = await matchWork(db2, ga1_idE, ga1_mk2(async () => ({ ok: true, status: 200, json: async () => ({ results: [] }) })));
ok('E5a ★★ 请求成功但无结果 ⇒ `outcome=not_found`',
  ga1_rE.outcome === 'not_found' && ga1_rE.outcome !== 'auth_failed', ga1_rE);
ok('E5b ★ `errorKind=null`（⇒ 是**真的没找到**，不是失败）', ga1_rE.errorKind === null, ga1_rE);

/* E6 冲突 */
const ga1_idConflict = insertWork2(db2, { kind: 'movie', title: '重名影片2', year: 2002 });
const ga1_dup2 = (i) => ({ ...MOVIE, id: 800 + i, title: '重名影片2', release_date: '2002-01-01' });
const ga1_rConflict = await matchWork(db2, ga1_idConflict, ga1_mk2(async () => ({ ok: true, status: 200, json: async () => ({ results: [ga1_dup2(1), ga1_dup2(2)] }) })));
ok('E6 ★★ 多候选 ⇒ `outcome=conflict`（需人工消歧）', ga1_rConflict.outcome === 'conflict', ga1_rConflict);

/* E7 四类必须**两两可区分** */
const ga1_four = new Set([ga1_rA.outcome, ga1_rC2.outcome, ga1_rE.outcome, ga1_rConflict.outcome]);
ok('E7 ★★★ UI 四类判别：**未找到 / 凭据无效 / 网络失败 / 需人工消歧** 取值互不相同',
  ga1_four.size === 4 && ga1_four.has('not_found') && ga1_four.has('auth_failed')
  && ga1_four.has('network_failed') && ga1_four.has('conflict'), [...ga1_four]);

/* E8 `isIndeterminate` 语义 */
ok('E8 ★ `isIndeterminate` 只覆盖四类「未确定」⇒ ⛔ 不得据此改 `scrape_state`',
  isIndeterminate('auth_failed') && isIndeterminate('network_failed')
  && isIndeterminate('server_failed') && isIndeterminate('no_key')
  && !isIndeterminate('not_found') && !isIndeterminate('conflict') && !isIndeterminate('matched'));

/* E9 底层客户端仍抛可诊断错误（⛔ 不静默吞错） */
{
  let thrown = null;
  try { await mkClient(ga1_badJson(401), 'k').searchMovie('X'); } catch (e) { thrown = e; }
  ok('E9 ★★ 底层 `TmdbClient` **仍然抛** `TmdbError`（带 `kind` / `status`，可诊断）',
    thrown instanceof TErr && thrown.kind === 'http_error' && thrown.status === 401,
    { kind: thrown?.kind, status: thrown?.status });
}

/* E10 API Key 不得进入结果/原因 */
ok('E10 ★★ 全部结果序列化后 ⛔ **不含**任何 apiKey 字面量',
  !JSON.stringify([ga1_rA, ga1_rB, ga1_rC2, ga1_rD, ga1_rE, ga1_rConflict]).includes('SUPER-SECRET-KEY-9f8e7d')
  && !JSON.stringify([ga1_rA, ga1_rB, ga1_rC2, ga1_rD, ga1_rE, ga1_rConflict]).includes('api_key'));

db2.close();
try { rmSync(tmpDir2, { recursive: true, force: true }); } catch { /* 忽略清理失败 */ }

/* ====================================================================
   F 组 —— ★★ HY4 第 19 轮裁定 §一：`work.tmdb_id` **唯一约束冲突归一**
   ⛔ E 组已 `rmSync(tmpDir2)` ⇒ 必须自建**第三个**独立临时目录。
   ==================================================================== */
console.log('\nF. `tmdb_id` 唯一约束冲突归一（第 19 轮裁定 §一）');

const { isTmdbUniqueViolation } = await import('../service/metadata_service.ts');
const { findWorkByTmdbId, softDeleteWork } = await import('../repository/work.ts');
const { openDb: openDb3 } = await import('../repository/db.ts');
const { insertWork: insertWork3, getWork: getWork3 } = await import('../repository/work.ts');

const tmpDir3 = mkdtempSync(join(tmpdir(), 'ga-u1-'));
const dbPath3 = join(tmpDir3, 'gaU1.db').replace(/\\/g, '/');
const db3 = openDb3({ path: dbPath3, migrate: true });
const f_mk = (results) => ({ apiKey: 'k-f', fetchImpl: stubTrack({results}) });
const f_cand = (id, title, year) => ({ ...MOVIE, id, title, release_date: `${year}-01-01` });

/* ---- F0 `isTmdbUniqueViolation` 纯函数（⛔ 不得泛化匹配） ---- */
ok('F0a ★ `UNIQUE constraint failed: work.tmdb_id` ⇒ true',
  isTmdbUniqueViolation(new Error('UNIQUE constraint failed: work.tmdb_id')) === true);
ok('F0b ★ `UNIQUE constraint failed: index \'idx_work_tmdb\'` ⇒ true',
  isTmdbUniqueViolation(new Error("UNIQUE constraint failed: index 'idx_work_tmdb'")) === true);
ok('F0c ★★ 别的唯一索引（`person.tmdb_id`）⇒ **false**（⛔ 不得泛化）',
  isTmdbUniqueViolation(new Error('UNIQUE constraint failed: person.tmdb_id')) === false);
ok('F0d ★★ `NOT NULL` ⇒ false', isTmdbUniqueViolation(new Error('NOT NULL constraint failed: work.title')) === false);
ok('F0e ★★ `no such table` / `SQLITE_BUSY` / `FOREIGN KEY` ⇒ false',
  isTmdbUniqueViolation(new Error('no such table: work')) === false
  && isTmdbUniqueViolation(new Error('database is locked')) === false
  && isTmdbUniqueViolation(new Error('FOREIGN KEY constraint failed')) === false);
ok('F0f ★ 非 Error 入参 ⇒ false（⛔ 不抛）',
  isTmdbUniqueViolation(null) === false && isTmdbUniqueViolation(undefined) === false
  && isTmdbUniqueViolation('UNIQUE') === false && isTmdbUniqueViolation({}) === false);

/* ---- F1 同一作品重复匹配同一 id ⇒ **幂等** ---- */
const f_id1 = insertWork3(db3, { kind: 'movie', title: '幂等影片', year: 2011 });
const f_r1a = await matchWork(db3, f_id1, f_mk([f_cand(9001, '幂等影片', 2011)]));
const f_row1a = getWork3(db3, f_id1);
const f_r1b = await matchWork(db3, f_id1, f_mk([f_cand(9001, '幂等影片', 2011)]));   // ★ 再次提交同一 id
const f_row1b = getWork3(db3, f_id1);
ok('F1a ★ 首次匹配 ⇒ `matched`', f_r1a.outcome === 'matched', f_r1a);
ok('F1b ★★ **同一作品重复提交同一 id ⇒ 仍 `matched`（幂等）** ⛔ 不得误报 conflict',
  f_r1b.outcome === 'matched', f_r1b);
ok('F1c ★ 幂等 ⇒ `strategy` ⛔ 不是 `tmdb_id_taken`', f_r1b.strategy !== 'tmdb_id_taken', f_r1b.strategy);
ok('F1d ★ 幂等 ⇒ `tmdb_id` 仍为 9001（未被清空/未报错）',
  f_row1a.tmdb_id === 9001 && f_row1b.tmdb_id === 9001, [f_row1a.tmdb_id, f_row1b.tmdb_id]);
ok('F1e ★ 幂等 ⇒ `scrape_state` 仍 `matched`', f_row1b.scrape_state === 'matched', f_row1b.scrape_state);

/* ---- F2 不同作品争用同一 id ⇒ `conflict` ---- */
const f_id2 = insertWork3(db3, { kind: 'movie', title: '争用影片', year: 2012 });
const f_r2 = await matchWork(db3, f_id2, f_mk([f_cand(9001, '争用影片', 2012)]));   // ★ 与 F1 撞同一 id
const f_row2 = getWork3(db3, f_id2);
ok('F2a ★★ **不同作品争用同一 id ⇒ `outcome=conflict`**', f_r2.outcome === 'conflict', f_r2);
ok('F2b ★ `status=conflict`', f_r2.status === 'conflict', f_r2.status);
ok('F2c ★ `strategy=tmdb_id_taken`', f_r2.strategy === 'tmdb_id_taken', f_r2.strategy);
ok('F2d ★★ ⛔ **无部分写入**：`writtenFields` 为空', f_r2.writtenFields.length === 0, f_r2.writtenFields);
ok('F2e ★★ ⛔ **未写入** `tmdb_id`（仍为 null）', f_row2.tmdb_id === null, f_row2.tmdb_id);
ok('F2f ★★ ⛔ **未覆盖既有绑定**（F1 的 `tmdb_id` 仍为 9001）',
  getWork3(db3, f_id1).tmdb_id === 9001, getWork3(db3, f_id1).tmdb_id);
ok('F2g ★ `candidates` 含争用 id（供人工消歧）', (f_r2.candidates || []).includes(9001), f_r2.candidates);
ok('F2h ★ 冲突 ⇒ `scrape_state=failed`（与既有 `ambiguous` 同形）', f_row2.scrape_state === 'failed', f_row2.scrape_state);

/* ---- F3 两个作品匹配**不同** id ⇒ 各自 matched ---- */
const f_id3a = insertWork3(db3, { kind: 'movie', title: '甲影片', year: 2013 });
const f_id3b = insertWork3(db3, { kind: 'movie', title: '乙影片', year: 2013 });
const f_r3a = await matchWork(db3, f_id3a, f_mk([f_cand(9101, '甲影片', 2013)]));
const f_r3b = await matchWork(db3, f_id3b, f_mk([f_cand(9102, '乙影片', 2013)]));
ok('F3a ★ 甲 ⇒ `matched` ／ `tmdb_id=9101`',
  f_r3a.outcome === 'matched' && getWork3(db3, f_id3a).tmdb_id === 9101, f_r3a);
ok('F3b ★ 乙 ⇒ `matched` ／ `tmdb_id=9102`（⛔ 互不干扰）',
  f_r3b.outcome === 'matched' && getWork3(db3, f_id3b).tmdb_id === 9102, f_r3b);
ok('F3c ★ 两个 id **不同** ⇒ ⛔ 不触发冲突归一',
  getWork3(db3, f_id3a).tmdb_id !== getWork3(db3, f_id3b).tmdb_id);

/* ---- F4 ★★ 其它数据库异常 ⇒ **原样上抛**（⛔ 不得一律伪装成 conflict） ---- */
/** ★ 只替换 `UPDATE work` 的 `run()` 以注入错误；读路径全部走真实库（⛔ 不 mock 结果） */
function mkThrowDb(real, errMsg, onlyWithTmdbId) {
  return {
    exec: (...a) => real.exec(...a),
    prepare(sql) {
      const stmt = real.prepare(sql);
      const isUpdate = /UPDATE\s+work\s+SET/i.test(sql);
      const hit = isUpdate && (!onlyWithTmdbId || /tmdb_id\s*=\s*@tmdb_id/.test(sql));
      return {
        get: (...a) => stmt.get(...a),
        all: (...a) => stmt.all(...a),
        run: hit ? () => { throw new Error(errMsg); } : (...a) => stmt.run(...a),
      };
    },
    close() { /* 不关真实库 */ },
  };
}
const f_id4 = insertWork3(db3, { kind: 'movie', title: '其它异常影片', year: 2014 });
let f_thrown4 = null;
let f_res4 = null;
try {
  f_res4 = await matchWork(mkThrowDb(db3, 'NOT NULL constraint failed: work.title', false), f_id4,
    f_mk([f_cand(9201, '其它异常影片', 2014)]));
} catch (e) { f_thrown4 = e; }
ok('F4a ★★ 其它 DB 异常（NOT NULL）⇒ **抛出**，⛔ 不被吞掉', f_thrown4 !== null, f_res4);
ok('F4b ★★ ⛔ **不**被伪装成 `conflict`（结果不是 conflict）',
  f_res4 === null || f_res4 === undefined || f_res4.outcome !== 'conflict', f_res4);
ok('F4c ★ 原始错误消息**完整保留**（⛔ 不改写语义）',
  /NOT NULL constraint failed: work\.title/.test(String(f_thrown4?.message || '')), f_thrown4?.message);
ok('F4d ★ 该作品未被写入 `tmdb_id`', getWork3(db3, f_id4).tmdb_id === null, getWork3(db3, f_id4).tmdb_id);

/* ---- F5 ★★ 并发竞态：前置检查通过、写入瞬间被抢占 ⇒ 归一 `conflict` ---- */
const f_id5 = insertWork3(db3, { kind: 'movie', title: '竞态影片', year: 2015 });
const f_r5 = await matchWork(
  mkThrowDb(db3, 'UNIQUE constraint failed: work.tmdb_id', true), f_id5,
  f_mk([f_cand(9301, '竞态影片', 2015)]),
);
const f_row5 = getWork3(db3, f_id5);
ok('F5a ★★ 写入瞬间撞 UNIQUE ⇒ `outcome=conflict`（⛔ 不抛给上层）', f_r5.outcome === 'conflict', f_r5);
ok('F5b ★ `strategy=tmdb_id_taken`', f_r5.strategy === 'tmdb_id_taken', f_r5.strategy);
ok('F5c ★★ ⛔ **无部分写入**：`writtenFields` 为空', (f_r5.writtenFields || []).length === 0, f_r5.writtenFields);
ok('F5d ★★ ⛔ 当前作品**未**被写入 `tmdb_id`', f_row5.tmdb_id === null, f_row5.tmdb_id);
ok('F5e ★ 竞态 ⇒ `scrape_state=failed`', f_row5.scrape_state === 'failed', f_row5.scrape_state);
ok('F5f ★ `candidates` 含被抢占的 id', (f_r5.candidates || []).includes(9301), f_r5.candidates);

/* ---- F6 占用查询口径与**约束**一致（⛔ 不过滤软删除行） ---- */
const f_id6a = insertWork3(db3, { kind: 'movie', title: '已软删占用者', year: 2016 });
const f_r6a = await matchWork(db3, f_id6a, f_mk([f_cand(9401, '已软删占用者', 2016)]));
ok('F6a ★ 先让作品 A 绑定 9401', f_r6a.outcome === 'matched' && getWork3(db3, f_id6a).tmdb_id === 9401, f_r6a);
softDeleteWork(db3, f_id6a);                                  // ★ 软删除（约束**仍然**生效）
ok('F6b ★ `findWorkByTmdbId` 能查到**软删除**的占用者（口径与索引一致）',
  findWorkByTmdbId(db3, 9401)?.id === f_id6a, findWorkByTmdbId(db3, 9401));
const f_id6b = insertWork3(db3, { kind: 'movie', title: '抢软删者的 id', year: 2016 });
const f_r6 = await matchWork(db3, f_id6b, f_mk([f_cand(9401, '抢软删者的 id', 2016)]));
ok('F6c ★★ 抢**软删除**作品的 id ⇒ 仍判 `conflict`（⇒ 写入时不会撞 UNIQUE）',
  f_r6.outcome === 'conflict', f_r6);
ok('F6d ★ 软删除占用者的绑定 ⛔ 未被覆盖', getWork3(db3, f_id6a).tmdb_id === 9401, getWork3(db3, f_id6a).tmdb_id);

/* ---- F7 冲突结果 ⛔ 不泄露凭据 ---- */
ok('F7 ★★ 冲突结果序列化后 ⛔ 不含 API Key／`api_key`',
  !JSON.stringify([f_r2, f_r5, f_r6]).includes('k-f') && !JSON.stringify([f_r2, f_r5, f_r6]).includes('api_key'));
ok('F7b ★ 冲突 `reason` 只含作品 id 与 TMDB id（⛔ 无凭据类 token）',
  [f_r2, f_r5, f_r6].every((r) => !/(apiKey|api_key|password|secret|token)/i.test(String(r.reason || ''))),
  [f_r2.reason, f_r5.reason, f_r6.reason]);

db3.close();
try { rmSync(tmpDir3, { recursive: true, force: true }); } catch { /* 忽略清理失败 */ }

console.log(rows.join('\n'));
console.log('\n  PASS=' + pass + '  FAIL=' + fail);
process.exitCode = fail === 0 ? 0 : 1;
