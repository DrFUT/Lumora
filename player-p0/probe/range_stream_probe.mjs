import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { createReadStream, statSync } from 'node:fs';
import { basename } from 'node:path';

const media = process.env.LUMORA_P0_MEDIA;
if (!media) throw new Error('LUMORA_P0_MEDIA is required');
const size = statSync(media).size;
const server = createServer((req, res) => {
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
  let start = 0, end = size - 1;
  if (range) { start = Number(range[1]); end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1; }
  if (start > end || start >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return; }
  const headers = { 'Accept-Ranges': 'bytes', 'Content-Type': 'video/mp4', 'Content-Length': end - start + 1 };
  if (range) { headers['Content-Range'] = `bytes ${start}-${end}/${size}`; res.writeHead(206, headers); }
  else res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  createReadStream(media, { start, end }).pipe(res);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
try {
  const result = spawnSync('python', ['player-p0/probe/mpv_probe.py'], {
    encoding: 'utf8', env: { ...process.env, LUMORA_P0_MEDIA: `http://127.0.0.1:${port}/media/${encodeURIComponent(basename(media))}`, PYTHONIOENCODING: 'utf-8' },
  });
  if (result.error) process.stderr.write(String(result.error));
  process.stdout.write(result.stdout ?? ''); process.stderr.write(result.stderr ?? ''); process.exitCode = result.status ?? 2;
} finally { server.close(); }
