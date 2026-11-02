import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 构建指纹：用于「线上跑的到底是哪份代码」的可追溯性。
 * 不依赖 git（cloud/ 目录不在版本控制内），改为对参与运行的源文件做 sha256，
 * 任何一次热改/漏传都会立刻体现在 /healthz 的 build 字段上。
 */
const here = dirname(fileURLToPath(import.meta.url));
const COMPONENTS = [
  'app.mjs', 'server.mjs', 'config.mjs', 'auth.mjs', 'security.mjs',
  'sync.mjs', 'retention.mjs', 'tmdb.mjs', 'email.mjs', 'logger.mjs', 'buildinfo.mjs',
];

export function buildInfo() {
  let version = '0.0.0';
  try { version = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8')).version ?? version; } catch { /* 缺 package.json 时仍可启动，版本退化为 0.0.0 */ }
  const hash = createHash('sha256');
  for (const name of COMPONENTS) {
    hash.update(name);
    try { hash.update(readFileSync(join(here, name))); } catch { hash.update(':missing'); }
  }
  return { version, build: hash.digest('hex').slice(0, 16), components: COMPONENTS.length };
}
