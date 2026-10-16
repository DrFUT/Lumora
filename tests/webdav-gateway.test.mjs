import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const gatewayScript = fileURLToPath(new URL('../service/webdav_gateway.mjs', import.meta.url));
const content = Buffer.from('0123456789abcdef');
const username = 'gateway-test-user';
const password = 'gateway-test-password';
const expectedAuthorization = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;

test('WebDAV gateway streams authenticated range requests on loopback', async () => {
  let observedAuthorization = null;
  let observedRange = null;
  const upstream = createServer((req, res) => {
    observedAuthorization = req.headers.authorization ?? null;
    observedRange = req.headers.range ?? null;
    if (observedAuthorization !== expectedAuthorization) {
      res.writeHead(401).end();
      return;
    }
    if (req.method === 'HEAD') {
      res.writeHead(200, { 'Accept-Ranges': 'bytes', 'Content-Length': content.length }).end();
      return;
    }
    const match = /^bytes=(\d+)-(\d+)$/.exec(observedRange ?? '');
    if (!match) {
      res.writeHead(200, { 'Accept-Ranges': 'bytes', 'Content-Length': content.length }).end(content);
      return;
    }
    const start = Number(match[1]);
    const end = Math.min(Number(match[2]), content.length - 1);
    const body = content.subarray(start, end + 1);
    res.writeHead(206, {
      'Accept-Ranges': 'bytes',
      'Content-Length': body.length,
      'Content-Range': `bytes ${start}-${end}/${content.length}`,
      'Content-Type': 'video/mp4',
    }).end(body);
  });
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  const address = upstream.address();
  assert.ok(address && typeof address !== 'string');

  const child = spawn(process.execPath, [gatewayScript], { stdio: ['pipe', 'pipe', 'pipe'] });
  const lines = createInterface({ input: child.stdout });
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('gateway startup timed out')), 5000);
    lines.once('line', (line) => {
      clearTimeout(timer);
      resolve(line);
    });
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`gateway exited before ready (${code})`));
    });
  });

  try {
    child.stdin.end(JSON.stringify({
      url: `http://127.0.0.1:${address.port}/dav/%E7%94%B5%E5%BD%B1/It%27s.My.Time.mp4`,
      auth: { username, password },
    }));
    const readyLine = await ready;
    assert.equal(readyLine.includes(password), false);
    const gatewayUrl = JSON.parse(readyLine).url;
    const parsedGateway = new URL(gatewayUrl);
    assert.equal(parsedGateway.hostname, '127.0.0.1');
    assert.equal(parsedGateway.username, '');
    assert.equal(parsedGateway.password, '');
    assert.equal(decodeURIComponent(parsedGateway.pathname.split('/').at(-1)), "It's.My.Time.mp4");
    assert.equal(child.spawnargs.includes(password), false);

    const response = await fetch(gatewayUrl, { headers: { Range: 'bytes=3-7' } });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get('content-range'), `bytes 3-7/${content.length}`);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), content.subarray(3, 8));
    assert.equal(observedAuthorization, expectedAuthorization);
    assert.equal(observedRange, 'bytes=3-7');

    const head = await fetch(gatewayUrl, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('content-length'), String(content.length));
  } finally {
    child.kill();
    lines.close();
    await once(child, 'exit').catch(() => {});
    await new Promise((resolve) => upstream.close(resolve));
  }
});
