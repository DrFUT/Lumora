import { readFile, readdir } from 'node:fs/promises';
import { join, relative, extname, posix } from 'node:path';

const forbiddenName = /(^|[\\/])(?:\.env|\.git|node_modules|target|dist|build|debug|private|secret|database|data)(?:[\\/]|$)|\.(?:key|pem|p12|pfx|pdb|ilk|db|sqlite|sqlite3|log)$/i;
const forbiddenText = /BEGIN (?:OPENSSH|RSA|EC|PRIVATE) KEY|api[_-]?key|bearer\s+[a-z0-9._-]+|password\s*[:=]|authorization\s*:|[A-Z]:\\|\\\\[A-Za-z0-9]|your-update-server|DrFUT\/Lumora\.git|(?:^|[\\/])internal(?:[\\/]|$)/i;
const allowedExtensions = new Set(['.md', '.json', '.txt', '.sha256']);

function fail(message) {
  console.error(`public release audit failed: ${message}`);
  process.exitCode = 1;
}

async function filesUnder(root, current = root) {
  const entries = await readdir(current, { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    const full = join(current, entry.name);
    const rel = relative(root, full).replaceAll('\\', '/');
    if (forbiddenName.test(rel)) throw new Error(`forbidden path: ${rel}`);
    if (entry.isDirectory()) result.push(...await filesUnder(root, full));
    else result.push({ full, rel });
  }
  return result;
}

function validateManifest(value, path) {
  if (!value || typeof value !== 'object') throw new Error(`${path}: manifest must be an object`);
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(value.version || '')) throw new Error(`${path}: invalid version`);
  if (!/^[0-9a-f]{64}$/.test(String(value.sha256 || ''))) throw new Error(`${path}: sha256 must be lowercase hexadecimal`);
  const platform = value.platforms?.['windows-x86_64-nsis'];
  const expectedUrl = `https://github.com/DrFUT/Lumora-Releases/releases/download/v${value.version}/Lumora_${value.version}_x64-setup.exe`;
  if (platform?.url !== expectedUrl || !platform.signature) throw new Error(`${path}: Windows NSIS release URL/signature missing or version-mismatched`);
}

async function main() {
  const root = process.argv[2];
  if (!root) throw new Error('usage: node tools/public_release_audit.mjs <directory>');
  const files = await filesUnder(root);
  const manifests = [];
  for (const { full, rel } of files) {
    if (!['.gitkeep', 'stable/.gitkeep', 'rc/.gitkeep'].includes(rel) && !allowedExtensions.has(extname(rel).toLowerCase())) throw new Error(`unreviewed file extension: ${rel}`);
    if (!/^(?:README\.md|CHANGELOG\.md|COPYRIGHT\.md|THIRD_PARTY_NOTICES\.md|docs\/.*\.md|(?:stable|rc)\/latest\.json|(?:stable|rc)\/\.gitkeep|SHA256SUMS(?:\.json)?|\.gitkeep)$/.test(rel)) {
      throw new Error(`file is outside public allowlist: ${rel}`);
    }
    const text = await readFile(full, 'utf8');
    if (forbiddenText.test(text)) throw new Error(`sensitive marker found in ${rel}`);
    if (/^(?:stable|rc)\/latest\.json$/.test(rel)) {
      validateManifest(JSON.parse(text), rel);
      manifests.push(rel);
    }
  }
  if (manifests.length === 0) throw new Error('at least one channel manifest is required');
  process.stdout.write(`${JSON.stringify({ files: files.length, manifests: manifests.sort() })}\n`);
}

main().catch((error) => fail(error.message));
