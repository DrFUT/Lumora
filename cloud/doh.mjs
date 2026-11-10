/**
 * DNS-over-HTTPS 解析器。
 *
 * 背景：本机/本网对 api.themoviedb.org 的系统 DNS 解析被污染（A 记录指向无关地址、AAAA 指向不可达前缀），
 * 表现为 3/3 ETIMEDOUT。这不是防火墙问题，改防火墙没用、也不该改。
 * 处置：用 DoH 拿到真实 A 记录，再由 tmdb.mjs 钉 IP 直连，并保持 SNI/Host/证书校验仍绑定原域名。
 *
 * 安全约束：**只解析 config 已固定的主机名**（config.mjs 仍强制 api.themoviedb.org），
 * 本模块不做通用代理，也不接受用户可控的任意域名。
 */
const DEFAULT_ENDPOINTS = ['https://doh.pub/dns-query', 'https://dns.alidns.com/resolve'];

export function createDohResolver({ endpoints = DEFAULT_ENDPOINTS, timeoutMs = 2000, ttlMs = 300000, fetchImpl = globalThis.fetch, clock = () => Date.now() } = {}) {
  const cache = new Map();
  const stats = { hits: 0, misses: 0, failures: 0 };

  async function resolve(hostname) {
    const hit = cache.get(hostname);
    if (hit && hit.expires > clock()) { stats.hits += 1; return hit.addresses; }
    stats.misses += 1;
    let lastError = null;
    for (const endpoint of endpoints) {
      try {
        const response = await fetchImpl(`${endpoint}?name=${encodeURIComponent(hostname)}&type=A`, {
          headers: { accept: 'application/dns-json' }, redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) { lastError = new Error(`doh_http_${response.status}`); continue; }
        const payload = await response.json();
        const addresses = (Array.isArray(payload?.Answer) ? payload.Answer : [])
          .filter((answer) => answer?.type === 1 && typeof answer.data === 'string' && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(answer.data))
          .map((answer) => answer.data);
        if (!addresses.length) { lastError = new Error('doh_no_answer'); continue; }
        cache.set(hostname, { addresses, expires: clock() + ttlMs });
        return addresses;
      } catch (error) { lastError = error; }
    }
    stats.failures += 1;
    throw lastError ?? new Error('doh_unavailable');
  }

  return Object.assign(resolve, { stats: () => ({ ...stats, cached: cache.size }) });
}
