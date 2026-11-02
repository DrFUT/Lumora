import { request as httpsRequest } from 'node:https';
import { checkServerIdentity } from 'node:tls';

const API_RESOURCES = new Set(['search/movie', 'search/tv', 'trending/movie/week']);
const IMAGE_SIZES = new Set(['w185', 'w500', 'w780', 'h632', 'original']);
const QUERY_KEYS = new Set(['api_key', 'language', 'page', 'query', 'year', 'first_air_date_year', 'append_to_response', 'include_image_language']);

async function readBounded(response, maxBytes) {
  const reader = response.body?.getReader();
  if (!reader) { const bytes = Buffer.from(await response.arrayBuffer()); return bytes.length <= maxBytes ? bytes : null; }
  const chunks = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); return null; }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, size);
  } finally { reader.releaseLock(); }
}

/**
 * 钉 IP 直连：域名仍必须是 api.themoviedb.org（config.mjs 的边界不放宽），
 * 只把「解析」这一步换成 DoH 结果，再用 SNI + Host + 证书校验三方绑定。
 * 证书校验显式对 hostname 执行，绝不因为连的是 IP 就跳过校验。
 */
function pinnedRequest({ address, hostname, path, timeoutMs, maxBytes }) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => { if (!settled) { settled = true; resolve(value); } };
    const req = httpsRequest({
      host: address, port: 443, path, method: 'GET', servername: hostname, timeout: timeoutMs,
      headers: { host: hostname, accept: 'application/json' },
      checkServerIdentity: (_host, cert) => checkServerIdentity(hostname, cert),
    }, (res) => {
      const chunks = []; let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBytes) { req.destroy(); done({ status: 502, error: 'upstream_response_too_large' }); return; }
        chunks.push(chunk);
      });
      res.on('end', () => done({ status: res.statusCode ?? 502, headers: res.headers, bytes: Buffer.concat(chunks) }));
      res.on('error', () => done({ status: 502, error: 'upstream_stream_error' }));
    });
    req.on('timeout', () => { req.destroy(); done({ status: 504, error: 'tmdb_timeout' }); });
    req.on('error', (error) => done({ status: 502, error: error.code || 'upstream_error' }));
    req.end();
  });
}

export function createTmdbProxy(config, { fetchImpl = globalThis.fetch, clock = () => Date.now(), resolver = null } = {}) {
  const apiCache = new Map(); const imageCache = new Map(); const hits = new Map(); let budget = 0; let imageBudget = 0;
  const rate = (key) => { const t = clock(); if (hits.size > 10000) for (const [client, values] of hits) if (!values.some((value) => value > t - 60000)) hits.delete(client); if (hits.size >= 10000 && !hits.has(key)) return false; const list = (hits.get(key) ?? []).filter((x) => x > t - 60000); if (list.length >= config.rateLimit) return false; list.push(t); hits.set(key, list); return true; };
  const cacheRead = (cache, key) => { const item = cache.get(key); if (!item) return null; if (item.expires <= clock()) { cache.delete(key); return null; } return item; };
  const cacheWrite = (cache, key, value) => { while (cache.size >= config.cacheMaxEntries) cache.delete(cache.keys().next().value); cache.set(key, { value, expires: clock() + config.cacheTtlMs }); };
  /**
   * 统一出口：拿到 { status, header(name), bytes }。
   * 未配置 resolver 时用系统 DNS（现有行为）；配置后走 DoH 解析 + 钉 IP + SNI（绕开 DNS 污染）。
   */
  async function rawGet(target, maxBytes) {
    if (!resolver) {
      const res = await fetchImpl(target, { redirect: 'error', signal: AbortSignal.timeout(config.timeoutMs) });
      const bytes = await readBounded(res, maxBytes);
      return { status: res.status, header: (name) => res.headers.get(name), bytes };
    }
    const url = new URL(target);
    let addresses;
    try { addresses = await resolver(url.hostname); } catch { return { status: 502, error: 'dns_resolution_failed' }; }
    let last = { status: 502, error: 'tmdb_unreachable' };
    for (const address of addresses.slice(0, 3)) {
      const result = await pinnedRequest({ address, hostname: url.hostname, path: `${url.pathname}${url.search}`, timeoutMs: config.timeoutMs, maxBytes });
      if (result.bytes) return { status: result.status, header: (name) => result.headers?.[String(name).toLowerCase()] ?? null, bytes: result.bytes };
      last = result;
    }
    return last;
  }
  async function upstream(url, kind) {
    if (budget >= config.budget) return { status: 429, body: { error: 'tmdb_budget_exceeded' } };
    budget += 1;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await rawGet(url, config.maxResponseBytes);
        if (!res.bytes) return { status: 502, body: { error: res.error ?? 'upstream_response_too_large' } };
        const text = res.bytes.toString('utf8');
        if (res.status === 429 && attempt === 0) {
          const retryAfter = Number(res.header('retry-after')); const waitMs = Number.isFinite(retryAfter) ? Math.min(Math.max(retryAfter * 1000, 0), config.timeoutMs) : 10;
          await new Promise((r) => setTimeout(r, waitMs)); continue;
        }
        let body; try { body = JSON.parse(text); } catch { body = { error: 'upstream_invalid_json' }; }
        if (res.status === 429) return { status: 429, body: { error: 'tmdb_upstream_rate_limited' }, retryAfterMs: Number.isFinite(Number(res.header('retry-after'))) ? Number(res.header('retry-after')) * 1000 : undefined };
        return { status: res.status >= 200 && res.status < 300 ? 200 : 502, body };
      } catch (error) { if (attempt === 1) return { status: 504, body: { error: 'tmdb_timeout' } }; }
    }
    return { status: 502, body: { error: 'tmdb_unavailable' } };
  }
  async function api({ resource, query, clientKey }) {
    const allowedResource = API_RESOURCES.has(resource) || /^(?:movie|tv)\/\d+(?:\/images|\/season\/\d+)?$/.test(resource)
      || /^(?:collection|person)\/\d+$/.test(resource);
    if (!allowedResource) return { status: 400, body: { error: 'invalid_tmdb_resource' } };
    if (!rate(`api:${clientKey}`)) return { status: 429, body: { error: 'rate_limited' } };
    for (const key of Object.keys(query)) if (!QUERY_KEYS.has(key) || key === 'api_key') return { status: 400, body: { error: 'invalid_tmdb_parameter' } };
    if (Object.entries(query).some(([key, value]) => typeof value !== 'string' || value.length > 120)) return { status: 400, body: { error: 'invalid_tmdb_parameter' } };
    if (query.query != null && query.query.length < 1) return { status: 400, body: { error: 'invalid_tmdb_parameter' } };
    if (query.language && !/^[a-z]{2}(?:-[A-Z]{2})?$/.test(query.language)) return { status: 400, body: { error: 'invalid_tmdb_parameter' } };
    if (query.page && (!/^\d+$/.test(String(query.page)) || Number(query.page) > 20)) return { status: 400, body: { error: 'invalid_tmdb_parameter' } };
    if ((query.year || query.first_air_date_year) && !/^\d{4}$/.test(query.year || query.first_air_date_year)) return { status: 400, body: { error: 'invalid_tmdb_parameter' } };
    if (query.include_image_language && !/^[a-z]{2}(?:,[a-z]{2}|,null)*$/.test(query.include_image_language)) return { status: 400, body: { error: 'invalid_tmdb_parameter' } };
    if (query.append_to_response && query.append_to_response.split(',').some((part) => !['credits','images','release_dates','external_ids','videos'].includes(part))) return { status: 400, body: { error: 'invalid_tmdb_parameter' } };
    if (!config.apiKey) return { status: 503, body: { error: 'tmdb_not_configured' } };
    const params = new URLSearchParams(query); params.set('api_key', config.apiKey); const key = `${resource}?${params.toString().replace(config.apiKey, '[key]')}`;
    const cached = cacheRead(apiCache, key); if (cached) return { status: 200, body: cached.value, cache: 'hit' };
    const result = await upstream(`${config.apiBase.replace(/\/$/, '')}/${resource}?${params}`, 'api');
    if (result.status === 200) cacheWrite(apiCache, key, result.body); return result;
  }
  async function image({ size, path, clientKey }) {
    if (!IMAGE_SIZES.has(size) || !/^\/[A-Za-z0-9_./-]{1,300}$/.test(path) || path.includes('..')) return { status: 400, body: { error: 'invalid_image_request' } };
    if (!rate(`image:${clientKey}`)) return { status: 429, body: { error: 'rate_limited' } };
    const key = `${size}:${path}`; const cached = cacheRead(imageCache, key); if (cached) return { status: 200, body: Buffer.from(cached.value.data, 'base64'), contentType: cached.value.contentType, cache: 'hit' };
    if (imageBudget >= config.budget) return { status: 429, body: { error: 'image_budget_exceeded' } };
    imageBudget += 1;
    const result = await rawGet(`https://image.tmdb.org/t/p/${size}${path}`, config.maxResponseBytes).then((r) => {
      if (!r.bytes) return { status: 502, body: { error: r.error ?? 'upstream_response_too_large' } };
      return { status: r.status >= 200 && r.status < 300 ? 200 : 502, body: r.bytes, contentType: r.header('content-type') || 'application/octet-stream' };
    }).catch(() => ({ status: 504, body: { error: 'image_unavailable' } }));
    if (result.status === 200) cacheWrite(imageCache, key, { data: result.body.toString('base64'), contentType: result.contentType }); return result;
  }
  return { api, image, stats: () => ({ apiBudget: budget, imageBudget, apiCache: apiCache.size, imageCache: imageCache.size }) };
}
