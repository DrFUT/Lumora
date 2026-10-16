import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

let raw = '';
for await (const chunk of process.stdin) raw += chunk;

let config;
try {
  config = JSON.parse(raw);
} catch {
  process.exit(2);
}

let target;
try {
  target = new URL(config.url);
  if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password || target.hash) {
    process.exit(2);
  }
} catch {
  process.exit(2);
}

const token = randomBytes(24).toString('hex');
let mediaName;
try {
  mediaName = decodeURIComponent(target.pathname.split('/').at(-1) ?? '');
} catch {
  process.exit(2);
}
if (!mediaName) process.exit(2);
const route = `/media/${token}/${encodeURIComponent(mediaName)}`;
const auth = config.auth?.username && typeof config.auth.password === 'string'
  ? `Basic ${Buffer.from(`${config.auth.username}:${config.auth.password}`).toString('base64')}`
  : null;
const allowedRequestHeaders = ['range', 'if-range', 'if-none-match', 'if-modified-since'];
const allowedResponseHeaders = [
  'accept-ranges', 'cache-control', 'content-length', 'content-range',
  'content-type', 'etag', 'last-modified',
];

const server = createServer(async (req, res) => {
  if (req.url !== route) {
    res.writeHead(404).end();
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  const controller = new AbortController();
  req.on('aborted', () => controller.abort());
  res.on('close', () => {
    if (!res.writableFinished) controller.abort();
  });

  const headers = new Headers();
  for (const [name, value] of Object.entries(config.headers ?? {})) {
    if (typeof value !== 'string' || name.toLowerCase() === 'authorization') continue;
    try { headers.set(name, value); } catch { /* ignore invalid optional source headers */ }
  }
  headers.set('accept-encoding', 'identity');
  if (auth) headers.set('authorization', auth);
  for (const name of allowedRequestHeaders) {
    const value = req.headers[name];
    if (typeof value === 'string') headers.set(name, value);
  }

  try {
    let requestUrl = target;
    let upstream;
    for (let redirects = 0; redirects <= 4; redirects += 1) {
      upstream = await fetch(requestUrl, {
        method: req.method,
        headers,
        redirect: 'manual',
        signal: controller.signal,
      });
      if (![301, 302, 303, 307, 308].includes(upstream.status)) break;
      const location = upstream.headers.get('location');
      if (!location || redirects === 4) break;
      const nextUrl = new URL(location, requestUrl);
      if (nextUrl.origin !== target.origin) {
        await upstream.body?.cancel();
        res.writeHead(502).end();
        return;
      }
      await upstream.body?.cancel();
      requestUrl = nextUrl;
    }
    if ([301, 302, 303, 307, 308].includes(upstream.status)) {
      await upstream.body?.cancel();
      res.writeHead(502).end();
      return;
    }
    const responseHeaders = {};
    for (const name of allowedResponseHeaders) {
      const value = upstream.headers.get(name);
      if (value !== null) responseHeaders[name] = value;
    }
    res.writeHead(upstream.status, responseHeaders);
    if (req.method === 'HEAD' || !upstream.body) {
      res.end();
      return;
    }
    await pipeline(Readable.fromWeb(upstream.body), res);
  } catch {
    if (!res.headersSent) res.writeHead(502).end();
    else res.destroy();
  }
});

server.on('error', () => process.exit(3));
server.listen(0, '127.0.0.1', () => {
  const address = server.address();
  if (!address || typeof address === 'string') process.exit(3);
  process.stdout.write(`${JSON.stringify({ url: `http://127.0.0.1:${address.port}${route}` })}\n`);
});
