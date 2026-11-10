/** TMDB HTTPS transport honoring Windows' existing HTTP system proxy.
 * No proxy configuration is changed; TLS still verifies TMDB's certificate.
 */
import { spawnSync } from 'node:child_process';
import * as http from 'node:http';
import * as https from 'node:https';
import * as tls from 'node:tls';
import type { FetchLike } from './tmdb_client.ts';

export function windowsHttpProxy(): URL | null {
  if (process.platform !== 'win32') return null;
  const result = spawnSync('reg.exe', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'], {
    encoding: 'utf8', windowsHide: true, timeout: 2000,
  });
  if (result.status !== 0 || !/ProxyEnable\s+REG_DWORD\s+0x1\b/i.test(result.stdout)) return null;
  const value = /ProxyServer\s+REG_SZ\s+([^\r\n]+)/i.exec(result.stdout)?.[1].trim();
  if (!value) return null;
  const address = value.includes('=') ? /(?:^|;)https=([^;]+)/i.exec(value)?.[1] : value;
  if (!address) return null;
  try { const url = new URL(address.includes('://') ? address : 'http://' + address); return url.protocol === 'http:' ? url : null; }
  catch { return null; }
}

/** Exported for isolated CONNECT/TLS tests. All URLs/errors stay inside the transport. */
export type TmdbTransportDiagnostic = (stage: string, result: string, elapsedMs: number, code?: string) => void;

/** Optional redacted stage observer for one-shot diagnostics; it never receives URLs or headers. */
export function proxyFetch(proxy: URL, diagnose?: TmdbTransportDiagnostic): FetchLike {
  return (url, init) => new Promise((resolve, reject) => {
    const target = new URL(url);
    if (target.protocol !== 'https:') { reject(new Error('HTTPS required')); return; }
    const signal = (init as {signal?: AbortSignal})?.signal;
    let upstream: http.ClientRequest | undefined;
    let agent: https.Agent | undefined;
    let tunnel: import('node:net').Socket | undefined;
    let finished = false;
    let tlsReady = false;
    const started = Date.now();
    let connectAt = started;
    const report = (stage: string, result: string, since = started, code?: string) => {
      try { diagnose?.(stage, result, Date.now() - since, code && /^[A-Z0-9_]+$/.test(code) ? code : undefined); } catch { /* Diagnostics cannot alter requests. */ }
    };
    const complete = (error?: Error, body?: string, response?: http.IncomingMessage) => {
      if (finished) return; finished = true;
      signal?.removeEventListener('abort', abort);
      upstream?.destroy(); agent?.destroy(); tunnel?.destroy(); connect.destroy();
      if (error) reject(error);
      else resolve({ok: response!.statusCode! >= 200 && response!.statusCode! < 300, status: response!.statusCode!,
        headers: {get: name => {const v = response!.headers[name.toLowerCase()]; return Array.isArray(v) ? v.join(',') : v ?? null;}},
        text: async () => body!, json: async () => JSON.parse(body!)});
    };
    const abort = () => complete(new Error('Request aborted'));
    const connect = http.request({hostname: proxy.hostname, port: proxy.port || 80, method:'CONNECT',
      path: target.hostname + ':' + (target.port || 443), headers: {Host: target.hostname + ':' + (target.port || 443)}});
    connect.on('socket', socket => {
      socket.once('lookup', error => report('proxyDns', error ? 'failed' : 'ok', connectAt, error?.code));
      socket.once('connect', () => report('proxyTcp', 'ok', connectAt));
    });
    connect.on('error', error => { report('proxyTcp', 'failed', connectAt, (error as NodeJS.ErrnoException).code); complete(new Error('Proxy connection failed')); });
    connect.on('connect', (response, socket, head) => {
      tunnel = socket;
      report('proxyConnect', response.statusCode === 200 ? 'ok' : 'rejected', connectAt, String(response.statusCode));
      if (response.statusCode !== 200) { complete(new Error('Proxy rejected connection')); return; }
      if (head.length) socket.unshift(head);
      agent = new https.Agent({keepAlive:false});
      const tlsAt = Date.now();
      agent.createConnection = () => {
        const secured = tls.connect({socket, servername:target.hostname});
        secured.once('secureConnect', () => { tlsReady = true; report('tls', secured.authorized ? 'ok' : 'unverified', tlsAt); });
        secured.once('error', error => report('tls', 'failed', tlsAt, (error as NodeJS.ErrnoException).code));
        return secured;
      };
      const requestAt = Date.now();
      upstream = https.request(target, {agent, headers: {Accept:'application/json'}}, response => {
        report('httpResponse', 'received', requestAt, String(response.statusCode ?? 0));
        const chunks: Buffer[] = []; let size = 0;
        response.on('data', chunk => {
          size += chunk.length;
          if (size > 8 * 1024 * 1024) { complete(new Error('Response too large')); return; }
          chunks.push(chunk);
        });
        response.on('error', () => complete(new Error('Response failed')));
        response.on('end', () => complete(undefined, Buffer.concat(chunks).toString('utf8'), response));
      });
      upstream.on('finish', () => report('requestSend', 'sent', requestAt));
      upstream.on('error', error => {
        const code = (error as NodeJS.ErrnoException).code;
        if (tlsReady) report('requestSend', 'failed', requestAt, code);
        complete(new Error('HTTPS request failed'));
      });
      upstream.end();
    });
    signal?.addEventListener('abort', abort, {once:true});
    if (signal?.aborted) abort(); else connect.end();
  });
}

export function tmdbFetch(): FetchLike {
  const proxy = windowsHttpProxy();
  return proxy ? proxyFetch(proxy) : globalThis.fetch as unknown as FetchLike;
}
