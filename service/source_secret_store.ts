/** Per-user Windows DPAPI store. No secrets in database, arguments, or logs. */
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

function storeFile(ref: string): string | null {
  const dir = process.env.LUMORA_SECRET_STORE_DIR ||
    (process.env.LUMORA_DB_PATH && process.env.LUMORA_DB_PATH !== ':memory:'
      ? resolve(dirname(process.env.LUMORA_DB_PATH), '../config/source-secrets') : null);
  return dir ? join(dir, createHash('sha256').update(ref).digest('hex') + '.json') : null;
}

function dpapi(mode: 'encrypt' | 'decrypt', value: string): string {
  if (process.platform !== 'win32') throw new Error('凭据安全保存需要 Windows');
  const script = `$ErrorActionPreference='Stop'; [void][Reflection.Assembly]::Load('System.Security, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a'); [Console]::InputEncoding=[Text.UTF8Encoding]::new(); [Console]::OutputEncoding=[Text.UTF8Encoding]::new(); $r=[Console]::In.ReadToEnd()|ConvertFrom-Json; $scope=[Security.Cryptography.DataProtectionScope]::CurrentUser; if($r.mode -eq 'encrypt') { $bytes=[Text.Encoding]::UTF8.GetBytes($r.value); [Console]::Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect($bytes,$null,$scope))) } else { $bytes=[Convert]::FromBase64String($r.value); [Console]::Write([Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect($bytes,$null,$scope))) }`;
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    input: JSON.stringify({ mode, value }), encoding: 'utf8', windowsHide: true, timeout: 10_000,
  });
  if (result.error || result.status !== 0 || !result.stdout) throw new Error('无法访问本机安全凭据存储，请重试');
  return result.stdout;
}

export function saveSourceCredential(username: string, password: string): string {
  const ref = 'lumora:source:' + randomUUID();
  saveCredentialAtRef(ref, username, password);
  return ref;
}

/** Reserved service refs (TMDB) use the same per-user encrypted store. */
export function saveCredentialAtRef(ref: string, username: string, password: string): void {
  const file = storeFile(ref);
  if (!file) throw new Error('未配置应用凭据保存目录');
  const encrypted = dpapi('encrypt', password);
  mkdirSync(dirname(file), { recursive: true });
  const tmp = file + '.' + randomUUID() + '.tmp';
  writeFileSync(tmp, JSON.stringify({ username, encrypted }), { encoding: 'utf8', mode: 0o600 });
  renameSync(tmp, file);
}

export function hasStoredSourceCredential(ref: string | null | undefined): boolean {
  if (!ref) return false;
  const file = storeFile(ref);
  if (!file) return false;
  try {
    const entry = JSON.parse(readFileSync(file, 'utf8'));
    return typeof entry.username === 'string' && Boolean(entry.username) && typeof entry.encrypted === 'string' && Boolean(entry.encrypted);
  } catch { return false; }
}

export function readStoredSourceCredential(ref: string): { username: string; password: string } | null {
  const file = storeFile(ref);
  if (!file) return null;
  try {
    const entry = JSON.parse(readFileSync(file, 'utf8'));
    if (typeof entry.username !== 'string' || !entry.username || typeof entry.encrypted !== 'string') return null;
    return { username: entry.username, password: dpapi('decrypt', entry.encrypted) };
  } catch { return null; }
}
