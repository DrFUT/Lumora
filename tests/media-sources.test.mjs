// Isolated SQLite and loopback WebDAV regression tests; never touch the user library.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { openDb } from '../repository/db.ts';
import { getSource, getLibrary, insertLibrary, setSourceStatus } from '../repository/library.ts';
import { createSource, updateSourceUi, createLibrary, updateLibraryUi } from '../service/source_library.ts';
import { resolveCredential, buildProviderSourceConfig, parseSourceConfig } from '../service/source_credentials.ts';
import { parseMultistatus, davChildName, davUrl } from '../scanner/webdav.ts';
import { WebDavProvider } from '../scanner/provider.ts';
import { scanLibraryHost, verifySourceHost } from '../service/ipc_host.ts';

const fixture = mkdtempSync(resolve('.rc-runtime/media-source-test-'));
const localDir = join(fixture, '中文 空格 & 目录');
mkdirSync(localDir);
const localFile = join(localDir, "It's My Time #1.mp4");
writeFileSync(localFile, Buffer.alloc(2048));
process.env.LUMORA_SECRET_STORE_DIR = join(fixture, 'secrets');
process.env.LUMORA_TEST_FIXTURE = '1';
process.env.LUMORA_TEST_FIXTURE_DIR = fixture;
// The managed test runner has no loaded Windows user profile. Keep this
// explicit test-only DPAPI scope out of the installed application's defaults.
process.env.LUMORA_SECRET_STORE_DPAPI_SCOPE = 'machine';
delete process.env.LUMORA_SECRET_FILE;
delete process.env.LUMORA_SECRET_ALLOW_ENV;
const db = openDb();
const localSource = createSource(db, { kind: 'local', name: 'local' }).value.id;
const config = baseUrl => JSON.stringify({ baseUrl });
const validUrl = 'http://127.0.0.1:5244/dav';

for (const [name, value] of [
  ['missing scheme', config('127.0.0.1/dav')], ['FTP', config('ftp://127.0.0.1/dav')],
  ['malformed port', config('http://127.0.0.1:bad/dav')], ['missing host', config('http://:5244/dav')],
  ['URL credentials', config('http://user:FIXTURE_PASSWORD@127.0.0.1/dav')],
  ['invalid JSON', '{bad'], ['array config', '[]'],
  ['nested plaintext', JSON.stringify({ baseUrl: validUrl, custom: [{ password: 'FIXTURE_PASSWORD' }] })],
  ['auth header', JSON.stringify({ baseUrl: validUrl, headers: { Authorization: 'FIXTURE_PASSWORD' } })],
]) test(`create rejects ${name}, without persistence or secret echo`, () => {
  const before = db.prepare('SELECT count(*) AS n FROM source').get().n;
  const result = createSource(db, { kind: 'webdav', name, config: value });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'validation_failed');
  assert.ok(!JSON.stringify(result).includes('FIXTURE_PASSWORD'));
  assert.equal(db.prepare('SELECT count(*) AS n FROM source').get().n, before);
});

test('update uses the same validation and preserves valid saved config on rejection', () => {
  const id = createSource(db, { kind: 'webdav', name: 'update', config: config(validUrl) }).value.id;
  for (const raw of ['{bad', config('127.0.0.1/dav'), JSON.stringify({ baseUrl: validUrl, password: 'FIXTURE_PASSWORD' })]) {
    assert.equal(updateSourceUi(db, { id, patch: { config: raw } }).ok, false);
    assert.equal(getSource(db, id).config, config(validUrl));
  }
  const r = updateSourceUi(db, { id, patch: { config: config(validUrl + '/movies/') } });
  assert.equal(r.ok, true);
  assert.equal(r.value.baseUrl, validUrl + '/movies');
  assert.equal(r.value.id, id);
});

test('local roots reject files, relative and missing directories; quoted directories normalize', () => {
  for (const rootPath of [localFile, 'relative/path', join(fixture, 'missing')]) {
    assert.equal(createLibrary(db, { sourceId: localSource, name: 'bad', rootPath }).ok, false);
  }
  const result = createLibrary(db, { sourceId: localSource, name: 'valid', rootPath: `"${localDir}"` });
  assert.equal(result.ok, true);
  assert.equal(result.value.rootPath, localDir);
  assert.equal(createLibrary(db, { sourceId: localSource, name: 'duplicate', rootPath: localDir }).code, 'conflict');
});

test('connection edits preserve advanced settings and require a password when changing an authenticated username', () => {
  const id = createSource(db, { kind: 'webdav', name: 'preserved-options',
    secretRef: 'fixture:external', config: JSON.stringify({ baseUrl: validUrl, username: 'original', driver: 'openlist', timeoutMs: 9000 }) }).value.id;
  const changed = updateSourceUi(db, { id, patch: { config: JSON.stringify({ baseUrl: validUrl + '/movies', username: 'original' }) } });
  assert.equal(changed.ok, true);
  const saved = getSource(db, id);
  assert.equal(JSON.parse(saved.config).driver, 'openlist');
  assert.equal(JSON.parse(saved.config).timeoutMs, 9000);
  assert.equal(saved.secret_ref, 'fixture:external');
  const rejected = updateSourceUi(db, { id, patch: { config: JSON.stringify({ baseUrl: validUrl, username: 'different' }) } });
  assert.equal(rejected.ok, false);
  assert.equal(getSource(db, id).config, saved.config);
});

test('editing and re-enabling preserves library identity and media association', () => {
  const id = insertLibrary(db, { source_id: localSource, name: 'legacy', root_path: `"${localDir}"`, enabled: false });
  // Use another source to avoid the intentionally duplicate valid library above.
  const other = createSource(db, { kind: 'local', name: 'legacy-local' }).value.id;
  const legacy = insertLibrary(db, { source_id: other, name: 'legacy', root_path: localFile, enabled: false });
  assert.equal(updateLibraryUi(db, { id: legacy, patch: { enabled: true } }).ok, false);
  const fixed = updateLibraryUi(db, { id: legacy, patch: { rootPath: `"${localDir}"`, name: 'fixed' } });
  assert.equal(fixed.ok, true);
  const enabled = updateLibraryUi(db, { id: legacy, patch: { enabled: true } });
  assert.equal(enabled.ok, true);
  assert.equal(enabled.value.id, legacy);
  assert.equal(enabled.value.sourceId, other);
  assert.equal(enabled.value.rootPath, localDir);
  assert.equal(getLibrary(db, legacy).enabled, 1);
  assert.equal(getLibrary(db, id).enabled, 0);
});

test('WebDAV root accepts relative directory or / and rejects local path, URL, traversal', () => {
  const sourceId = createSource(db, { kind: 'webdav', name: 'remote-roots', config: config(validUrl) }).value.id;
  assert.equal(createLibrary(db, { sourceId, name: 'root', rootPath: '/' }).value.rootPath, '/');
  assert.equal(createLibrary(db, { sourceId, name: 'movies', rootPath: '/中文 电影/' }).value.rootPath, '中文 电影');
  for (const rootPath of ['C:\\Movies', validUrl, '../movies', 'movies/../secret']) {
    assert.equal(createLibrary(db, { sourceId, name: 'bad', rootPath }).ok, false);
  }
});

test('complete WebDAV URL keeps explicit port and base path through source persistence and verification PROPFIND', async () => {
  const seen = [];
  const server = createServer((req, res) => {
    seen.push({ method: req.method, url: req.url, auth: req.headers.authorization || null });
    if (req.method !== 'PROPFIND' || req.url !== '/dav') { res.writeHead(404); res.end(); return; }
    res.writeHead(207, { 'Content-Type': 'application/xml' });
    res.end('<d:multistatus xmlns:d="DAV:"><d:response><d:href>/dav/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const path = join(fixture, 'verify-url-port.db');
  const address = `http://127.0.0.1:${server.address().port}/dav`;
  try {
    const d = openDb({ path });
    const source = createSource(d, { kind: 'webdav', name: 'verify-url-port', config: config(address) }).value;
    const row = getSource(d, source.id);
    assert.equal(parseSourceConfig(row.config).baseUrl, address);
    assert.equal(source.lastOnlineAt, null, 'saving a source is not a connection check');
    assert.equal(source.lastError, null, 'new source remains unverified, not connected');
    d.close();

    const result = await verifySourceHost({ cmd: 'source_verify', args: { sourceId: source.id } }, { dbPath: path });
    assert.equal(result.ok, true);
    assert.deepEqual(result.data, { sourceId: source.id, verified: true, method: 'PROPFIND', status: 207 });
    assert.deepEqual(seen.map(r => [r.method, r.url]), [['PROPFIND', '/dav']]);
    assert.equal(seen[0].auth, null);
    const after = openDb({ path });
    assert.ok(getSource(after, source.id).last_online_at > 0);
    assert.equal(getSource(after, source.id).last_error, null);
    after.close();
  } finally { await new Promise(r => server.close(r)); }
});

test('WebDAV connection verification distinguishes refused port, 401, 403 and missing path and persists failure status', async () => {
  const server = createServer((req, res) => {
    if (req.url === '/dav/private' && req.headers.authorization !== 'Basic ' + Buffer.from('fixture-user:FIXTURE_SECRET').toString('base64')) {
      res.writeHead(401); res.end(); return;
    }
    if (req.url === '/dav/forbidden') { res.writeHead(403); res.end(); return; }
    if (req.url === '/dav/missing') { res.writeHead(404); res.end(); return; }
    if (req.url === '/dav/wrong-href') {
      res.writeHead(207, { 'Content-Type': 'application/xml' });
      res.end('<d:multistatus xmlns:d="DAV:"><d:response><d:href>/dav/another-directory/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>');
      return;
    }
    res.writeHead(207, { 'Content-Type': 'application/xml' });
    res.end('<d:multistatus xmlns:d="DAV:"><d:response><d:href>' + req.url + '/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const cases = [
    ['unreachable', `http://127.0.0.1:${port + 1}/dav`, null, /连接失败/],
    ['bad-auth', `http://127.0.0.1:${port}/dav/private`, { username: 'fixture-user', password: 'WRONG' }, /认证失败.*401/],
    ['forbidden', `http://127.0.0.1:${port}/dav/forbidden`, null, /权限不足.*403/],
    ['missing-path', `http://127.0.0.1:${port}/dav/missing`, null, /路径不存在.*404/],
    ['wrong-href', `http://127.0.0.1:${port}/dav/wrong-href`, null, /路径不存在.*404/],
  ];
  try {
    for (const [name, address, credentials, expected] of cases) {
      const path = join(fixture, `verify-${name}.db`);
      const d = openDb({ path });
      const source = createSource(d, { kind: 'webdav', name, config: config(address), ...(credentials ? { credentials } : {}) }).value;
      setSourceStatus(d, source.id, true, null); // A failed new attempt must invalidate prior success.
      d.close();
      const result = await verifySourceHost({ cmd: 'source_verify', args: { sourceId: source.id } }, { dbPath: path });
      assert.equal(result.ok, false, name);
      assert.equal(result.error.code, 'source_unreachable', name);
      assert.match(result.error.message, expected, name);
      assert.ok(!JSON.stringify(result).includes('WRONG') && !JSON.stringify(result).includes('FIXTURE_SECRET'));
      const after = openDb({ path });
      const saved = getSource(after, source.id);
      assert.equal(saved.last_online_at, null, name);
      assert.match(saved.last_error, expected, name);
      after.close();
    }
  } finally { await new Promise(r => server.close(r)); }
});

test('editing a WebDAV address or credentials clears a previous successful connection state', () => {
  const path = join(fixture, 'stale-connection-state.db');
  const d = openDb({ path });
  const source = createSource(d, { kind: 'webdav', name: 'stale', config: config(validUrl) }).value;
  setSourceStatus(d, source.id, true, null);
  assert.ok(getSource(d, source.id).last_online_at);
  const edited = updateSourceUi(d, { id: source.id, patch: { config: config('http://127.0.0.1:1/dav') } });
  assert.equal(edited.ok, true);
  assert.equal(edited.value.lastOnlineAt, null);
  assert.equal(edited.value.lastError, null);
  const saved = getSource(d, source.id);
  assert.equal(saved.last_online_at, null);
  assert.equal(saved.last_error, null);
  d.close();
});

test('WebDAV verification reports a server timeout as a connection failure', async () => {
  const server = createServer((_req, res) => setTimeout(() => { res.writeHead(207); res.end('<d:multistatus/>'); }, 100));
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const path = join(fixture, 'verify-timeout.db');
  try {
    const d = openDb({ path });
    const source = createSource(d, { kind: 'webdav', name: 'timeout',
      config: JSON.stringify({ baseUrl: `http://127.0.0.1:${server.address().port}/dav`, timeoutMs: 20 }) }).value;
    d.close();
    const result = await verifySourceHost({ cmd: 'source_verify', args: { sourceId: source.id } }, { dbPath: path });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'source_unreachable');
    assert.match(result.error.message, /连接失败/);
    const after = openDb({ path });
    assert.match(getSource(after, source.id).last_error, /连接失败/);
    after.close();
  } finally { await new Promise(r => server.close(r)); }
});

test('unverified WebDAV source and media library creation remain distinct from remote connection success', () => {
  const path = join(fixture, 'unverified-library.db');
  const d = openDb({ path });
  const source = createSource(d, { kind: 'webdav', name: 'unverified', config: config(validUrl) }).value;
  const library = createLibrary(d, { sourceId: source.id, name: 'remote-dir', rootPath: 'movies' }).value;
  assert.equal(library.rootPath, 'movies');
  const saved = getSource(d, source.id);
  assert.equal(saved.last_online_at, null);
  assert.equal(saved.last_error, null);
  d.close();
});

test('credentials persist via DPAPI, survive a new process, and never appear in SQLite/response/argv', () => {
  const dbPath = join(fixture, 'credentials.db');
  const secret = 'FIXTURE_SECRET_中文_123';
  const req = { cmd: 'source_create', args: { kind: 'webdav', name: 'authenticated', config: config(validUrl),
    credentials: { username: 'fixture-user', password: secret } } };
  const argv = ['--experimental-strip-types', '--experimental-sqlite', resolve('service/ipc_host.ts'), '--request-stdin'];
  const run = spawnSync(process.execPath, argv, { input: JSON.stringify(req), encoding: 'utf8', windowsHide: true,
    env: { ...process.env, LUMORA_DB_PATH: dbPath, LUMORA_SECRET_STORE_DPAPI_SCOPE: 'machine' } });
  assert.equal(run.status, 0, run.stderr);
  const response = JSON.parse(run.stdout);
  assert.equal(response.ok, true);
  assert.equal(response.data.source.credentialsConfigured, true);
  assert.ok(!run.stdout.includes(secret));
  assert.ok(!argv.join(' ').includes(secret));
  const diskDb = openDb({ path: dbPath });
  const row = getSource(diskDb, response.data.source.id);
  assert.ok(row.secret_ref.startsWith('lumora:source:'));
  assert.ok(!JSON.stringify(row).includes(secret));
  diskDb.close();
  const files = readdirSync(process.env.LUMORA_SECRET_STORE_DIR);
  assert.ok(files.length > 0);
  for (const file of files) assert.ok(!readFileSync(join(process.env.LUMORA_SECRET_STORE_DIR, file), 'utf8').includes(secret));
  const child = spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e',
    "import {resolveCredential} from './service/source_credentials.ts'; const c=resolveCredential(process.env.TEST_REF); process.stdout.write(JSON.stringify({valid:c?.username==='fixture-user' && c?.password===process.env.TEST_EXPECTED}));"],
    { encoding: 'utf8', windowsHide: true, env: { ...process.env, LUMORA_SECRET_STORE_DPAPI_SCOPE: 'machine', TEST_REF: row.secret_ref, TEST_EXPECTED: secret } });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), { valid: true });
  assert.equal(resolveCredential(row.secret_ref).username, 'fixture-user');
});

const filename = "魔方小姐 It's My Time & 100% #1.mp4";
function xml(directory, alias = "魔方小姐 It&#39;s My Time &amp; 100% #1.mp4") {
  return `<d:multistatus xmlns:d="DAV:"><d:response><d:href>${directory}/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
    <d:response><d:href>${directory}/${encodeURIComponent(filename)}</d:href><d:propstat><d:prop><d:displayname>${alias}</d:displayname><d:resourcetype></d:resourcetype><d:getcontentlength>2048</d:getcontentlength></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`;
}

test('XML entities decode once; provided displayname is not percent decoded', () => {
  assert.equal(parseMultistatus(xml('/dav/movies'), validUrl + '/movies/')[1].displayName, filename);
  assert.equal(parseMultistatus(xml('/dav/movies', 'literal%20name &amp;#39;'), validUrl)[1].displayName, 'literal%20name &#39;');
});

test('href-derived identity rejects cross-origin, traversal, encoded separators, nested children', () => {
  const dir = validUrl + '/movies';
  assert.equal(davChildName(davUrl(validUrl, 'movies', filename), dir), filename);
  for (const href of ['http://elsewhere.test/dav/movies/x.mp4', dir + '/nested/x.mp4', dir + '/%2Fsecret.mp4',
    dir + '/%5Csecret.mp4', dir + '/%252F.mp4?token=x']) assert.throws(() => davChildName(href, dir));
});

test('WebDAV scan uses href even when displayname is an alias, and stat opens the correct URL', async () => {
  const requests = [];
  const server = createServer((req, res) => {
    requests.push(req.url);
    if (req.url.replace(/\/$/, '') === '/dav/movies') { res.writeHead(207); res.end(xml('/dav/movies', 'a completely different title')); }
    else if (decodeURIComponent(req.url) === '/dav/movies/' + filename) {
      res.writeHead(207); res.end(`<d:multistatus xmlns:d="DAV:"><d:response><d:href>${req.url}</d:href><d:propstat><d:prop><d:getcontentlength>2048</d:getcontentlength><d:resourcetype></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`);
    } else { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try {
    const provider = new WebDavProvider({ sourceId: 1, libraryId: 1, baseUrl: `http://127.0.0.1:${server.address().port}/dav` });
    const entries = await provider.list('movies');
    assert.equal(entries.length, 1);
    assert.equal(entries[0].relPath, filename);
    assert.equal(entries[0].fileName, filename);
    assert.equal((await provider.stat('movies', filename)).sizeBytes, 2048);
    assert.equal(provider.lastListPartial(), false);
    assert.ok(requests.some(p => decodeURIComponent(p) === '/dav/movies/' + filename));
  } finally { await new Promise(r => server.close(r)); }
});

for (const [name, sourceEnabled, libraryEnabled] of [['disabled-source', false, true], ['disabled-library', true, false]]) {
  test(`${name}: scan rejects before status changes, requests or media writes`, async () => {
    const path = join(fixture, name + '.db');
    const d = openDb({ path });
    const sourceId = createSource(d, { kind: 'webdav', name, config: config(validUrl) }).value.id;
    updateSourceUi(d, { id: sourceId, patch: { enabled: sourceEnabled } });
    const libraryId = insertLibrary(d, { source_id: sourceId, name, root_path: '/', enabled: libraryEnabled });
    const before = getSource(d, sourceId);
    d.close();
    const result = await scanLibraryHost({ cmd: 'library_scan', args: { libraryId } }, { dbPath: path });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'validation_failed');
    const after = openDb({ path });
    assert.deepEqual(getSource(after, sourceId), before);
    assert.equal(after.prepare('SELECT count(*) AS n FROM media_file').get().n, 0);
    after.close();
  });
}

test('authenticated WebDAV configuration scans into SQLite using the true href and survives credential edits', async () => {
  const password = 'FIXTURE_DAV_SECRET';
  const username = 'fixture-dav';
  let authenticated = 0;
  const server = createServer((req, res) => {
    if (req.headers.authorization !== 'Basic ' + Buffer.from(username + ':' + password).toString('base64')) {
      res.writeHead(401); res.end(); return;
    }
    authenticated++;
    if (req.method === 'PROPFIND' && req.url.replace(/\/$/, '') === '/dav/movies') {
      res.writeHead(207); res.end(xml('/dav/movies', 'display alias')); return;
    }
    if (req.method === 'PROPFIND' && decodeURIComponent(req.url) === '/dav/movies/' + filename) {
      res.writeHead(207); res.end(`<d:multistatus xmlns:d="DAV:"><d:response><d:href>${req.url}</d:href><d:propstat><d:prop><d:getcontentlength>2048</d:getcontentlength><d:resourcetype></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`); return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const path = join(fixture, 'authenticated-scan.db');
  try {
    const d = openDb({ path });
    const result = createSource(d, { kind: 'webdav', name: 'authenticated-scan',
      config: config(`http://127.0.0.1:${server.address().port}/dav`), credentials: { username, password } });
    assert.equal(result.ok, true);
    const sourceId = result.value.id;
    const firstRef = getSource(d, sourceId).secret_ref;
    assert.equal(updateSourceUi(d, { id: sourceId, patch: { credentials: { username, password } } }).ok, true);
    assert.notEqual(getSource(d, sourceId).secret_ref, firstRef);
    const libraryId = createLibrary(d, { sourceId, name: 'remote', rootPath: '/movies/' }).value.id;
    d.close();
    const scan = await scanLibraryHost({ cmd: 'library_scan', args: { libraryId } }, { dbPath: path });
    assert.equal(scan.ok, true);
    assert.equal(scan.data.result.partial, false);
    assert.equal(scan.data.result.scanned, 1);
    const after = openDb({ path });
    const file = after.prepare('SELECT * FROM media_file').get();
    assert.equal(file.file_name, filename);
    assert.equal(file.rel_path, filename);
    assert.equal(file.library_id, libraryId);
    assert.equal(getSource(after, sourceId).last_error, null);
    after.close();
    assert.equal(authenticated, 1, 'batched scan needs only one Depth:1 request, without range probing');
  } finally { await new Promise(r => server.close(r)); }
});

test('manual WebDAV batches use the request cooldown, not an implicit 30-minute interval', async () => {
  const username = 'manual-batch';
  const password = 'FIXTURE_MANUAL_BATCH_SECRET';
  const children = ['/dav/a', '/dav/b'];
  const server = createServer((req, res) => {
    if (req.headers.authorization !== 'Basic ' + Buffer.from(username + ':' + password).toString('base64')) {
      res.writeHead(401); res.end(); return;
    }
    if (req.method !== 'PROPFIND') { res.writeHead(405); res.end(); return; }
    if (req.url === '/dav') {
      res.writeHead(207);
      res.end(`<d:multistatus xmlns:d="DAV:"><d:response><d:href>/dav/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>${children.map(path => `<d:response><d:href>${path}/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('')}</d:multistatus>`);
      return;
    }
    const path = decodeURIComponent(req.url).replace(/\/$/, '');
    if (children.includes(path)) { res.writeHead(207); res.end(xml(path)); return; }
    res.writeHead(404); res.end();
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  // Each database owns a scan-state directory; do not inherit a preceding
  // fixture database's source-1 cooldown or library-1 checkpoint.
  const directory = join(fixture, 'manual-webdav-batch');
  mkdirSync(directory);
  const path = join(directory, 'lumora.db');
  try {
    const d = openDb({ path });
    const sourceId = createSource(d, { kind: 'webdav', name: 'manual-batch',
      config: config(`http://127.0.0.1:${server.address().port}/dav`), credentials: { username, password } }).value.id;
    const libraryId = createLibrary(d, { sourceId, name: 'manual', rootPath: '/' }).value.id;
    d.prepare('UPDATE library SET scrape_profile=? WHERE id=?').run(JSON.stringify({ scan: { batchSize: 10, maxDirectories: 1, requestDelayMs: 1000 } }), libraryId);
    d.close();
    const before = Date.now();
    const result = await scanLibraryHost({ cmd: 'library_scan', args: { libraryId } }, { dbPath: path });
    assert.equal(result.ok, true);
    assert.equal(result.data.batch.complete, false);
    assert.equal(result.data.batch.pendingDirectories, 2);
    assert.ok(result.data.batch.nextScanAt - before < 2 * 60_000,
      'a clean bounded batch must use the one-minute continuation cooldown, not a five-minute partial-error backoff or implicit 30-minute interval');
  } finally { await new Promise(r => server.close(r)); }
});

test('missing credential is a recoverable source error, never an empty successful scan', async () => {
  const path = join(fixture, 'missing-credential.db');
  const d = openDb({ path });
  const sourceId = createSource(d, { kind: 'webdav', name: 'missing', config: config(validUrl), secretRef: 'fixture:missing' }).value.id;
  const libraryId = insertLibrary(d, { source_id: sourceId, name: 'remote', root_path: '/' });
  d.close();
  const result = await scanLibraryHost({ cmd: 'library_scan', args: { libraryId } }, { dbPath: path });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'source_unreachable');
  const after = openDb({ path });
  assert.ok(getSource(after, sourceId).last_error.includes('凭据'));
  assert.equal(after.prepare('SELECT count(*) AS n FROM media_file').get().n, 0);
  after.close();
});

test('valid local library scans a real directory and persists its precise media identity', async () => {
  const path = join(fixture, 'local-scan.db');
  const d = openDb({ path });
  const sourceId = createSource(d, { kind: 'local', name: 'scan' }).value.id;
  const libraryId = createLibrary(d, { sourceId, name: 'scan', rootPath: localDir }).value.id;
  d.close();
  const result = await scanLibraryHost({ cmd: 'library_scan', args: { libraryId } }, { dbPath: path });
  assert.equal(result.ok, true);
  assert.equal(result.data.result.scanned, 1);
  const after = openDb({ path });
  const file = after.prepare('SELECT * FROM media_file').get();
  assert.equal(file.library_id, libraryId);
  assert.equal(file.rel_path, "It's My Time #1.mp4");
  assert.equal(file.file_name, "It's My Time #1.mp4");
  assert.equal(getSource(after, sourceId).last_error, null);
  // Directory editing must keep existing associations intact.
  assert.equal(updateLibraryUi(after, { id: libraryId, patch: { name: 'renamed', rootPath: localDir } }).ok, true);
  assert.equal(after.prepare('SELECT library_id FROM media_file').get().library_id, libraryId);
  after.close();
});

test('legacy quoted local roots scan correctly without rewriting the saved user configuration', async () => {
  const path = join(fixture, 'quoted-local-scan.db');
  const d = openDb({ path });
  const sourceId = createSource(d, { kind: 'local', name: 'quoted-scan' }).value.id;
  const quotedRoot = `"${localDir}"`;
  const libraryId = insertLibrary(d, { source_id: sourceId, name: 'legacy-root', root_path: quotedRoot });
  d.close();
  const scan = await scanLibraryHost({ cmd: 'library_scan', args: { libraryId } }, { dbPath: path });
  assert.equal(scan.ok, true);
  assert.equal(scan.data.result.scanned, 1);
  const after = openDb({ path });
  assert.equal(getLibrary(after, libraryId).root_path, quotedRoot);
  assert.equal(after.prepare('SELECT file_name FROM media_file').get().file_name, "It's My Time #1.mp4");
  after.close();
});
