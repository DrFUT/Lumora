import { statSync } from 'node:fs';
import { isAbsolute, normalize } from 'node:path';

const SECRET_KEYS = new Set(['password', 'passwd', 'pass', 'pwd', 'token', 'accesstoken',
  'refreshtoken', 'secret', 'clientsecret', 'apikey', 'authorization', 'auth', 'credential', 'credentials']);

function checkSecrets(value: unknown, depth = 0): void {
  if (depth > 32) throw new Error('配置嵌套过深');
  if (value === null || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (SECRET_KEYS.has(key.toLowerCase().replace(/[^a-z]/g, ''))) {
      throw new Error('连接配置不能包含密码、令牌或认证头，请使用凭据设置');
    }
    checkSecrets(child, depth + 1);
  }
}

/** Shared by create/update; errors never include supplied configuration values. */
export function validateWebDavConfig(raw: unknown): string {
  if (typeof raw !== 'string') throw new Error('请填写完整的 WebDAV 地址');
  let config: Record<string, unknown>;
  try { config = JSON.parse(raw); } catch { throw new Error('连接配置不是有效 JSON'); }
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('连接配置必须为 JSON 对象');
  checkSecrets(config);
  if (typeof config.baseUrl !== 'string' || !config.baseUrl.trim()) throw new Error('请填写完整的 WebDAV 地址');
  let url: URL;
  try { url = new URL(config.baseUrl.trim()); } catch { throw new Error('WebDAV 地址须包含 http:// 或 https://、端口及路径'); }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) throw new Error('WebDAV 仅支持 HTTP 或 HTTPS 地址');
  if (url.username || url.password || url.search || url.hash) throw new Error('WebDAV 基址不能包含认证信息、查询参数或片段');
  if (config.username !== undefined && typeof config.username !== 'string') throw new Error('用户名必须为文本');
  config.baseUrl = url.href.replace(/\/+$/, '');
  return JSON.stringify(config);
}

export function validateLibraryRoot(kind: string, raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) throw new Error('请填写媒体库根目录');
  let root = raw.trim();
  if (root.startsWith('"') && root.endsWith('"')) root = root.slice(1, -1).trim();
  if (kind === 'local') {
    if (!isAbsolute(root)) throw new Error('本地媒体库须使用绝对目录路径');
    root = normalize(root);
    let directory = false;
    try { directory = statSync(root).isDirectory(); } catch { throw new Error('目录不存在或无法访问，请重新选择目录'); }
    if (!directory) throw new Error('请选择视频所在的文件夹，不能把视频文件作为媒体库根目录');
    return root;
  }
  if (kind === 'webdav') {
    if (/^[a-z][a-z0-9+.-]*:/i.test(root) || root.includes('\\') || root.split('/').includes('..')) {
      throw new Error('WebDAV 根目录须填写相对服务器基址的目录，例如 / 或 电影，不是本地路径或完整 URL');
    }
    return root.replace(/^\/+|\/+$/g, '') || '/';
  }
  throw new Error('不支持的数据源类型');
}
