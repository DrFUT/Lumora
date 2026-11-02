/** Per-user Windows DPAPI store. No secrets in database, arguments, or logs. */
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, renameSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/**
 * Safe credential-store failure.  The category is deliberately limited to
 * operational stages; it never carries the PowerShell output, a path, or a
 * secret.  IPC can use it to distinguish DPAPI failures from file failures
 * without weakening the generic user-facing error.
 */
export type CredentialStoreErrorCategory =
  | 'powershell_missing'
  | 'dpapi_timeout'
  | 'dpapi_process_failed'
  | 'dpapi_nonzero_exit'
  | 'dpapi_user_profile_unavailable'
  | 'dpapi_empty_output'
  | 'secret_store_path_unavailable'
  | 'secret_store_write_failed';

export class CredentialStoreError extends Error {
  readonly category: CredentialStoreErrorCategory;
  readonly stage: 'dpapi' | 'path' | 'write';

  constructor(category: CredentialStoreErrorCategory, stage: CredentialStoreError['stage']) {
    super('本机凭据存储不可用');
    this.name = 'CredentialStoreError';
    this.category = category;
    this.stage = stage;
  }
}

/** Classify recognized PowerShell failure text without returning or logging it. */
export function classifyDpapiFailure(stderr: string): CredentialStoreErrorCategory {
  return /(?:user profile.{0,80}(?:not loaded|load(?:ed)? for the current thread)|not having the user profile loaded)/i.test(stderr)
    ? 'dpapi_user_profile_unavailable'
    : 'dpapi_nonzero_exit';
}

function storeFile(ref: string): string | null {
  const dir = process.env.LUMORA_SECRET_STORE_DIR ||
    (process.env.LUMORA_DB_PATH && process.env.LUMORA_DB_PATH !== ':memory:'
      ? resolve(dirname(process.env.LUMORA_DB_PATH), '../config/source-secrets') : null);
  return dir ? join(dir, createHash('sha256').update(ref).digest('hex') + '.json') : null;
}

function dpapi(mode: 'encrypt' | 'decrypt', value: string): string {
  if (process.platform !== 'win32') throw new CredentialStoreError('dpapi_process_failed', 'dpapi');
  const script = `$ErrorActionPreference='Stop'; [void][Reflection.Assembly]::Load('System.Security, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a'); [Console]::InputEncoding=[Text.UTF8Encoding]::new(); [Console]::OutputEncoding=[Text.UTF8Encoding]::new(); $r=[Console]::In.ReadToEnd()|ConvertFrom-Json; $scope=[Security.Cryptography.DataProtectionScope]::CurrentUser; if($r.mode -eq 'encrypt') { $bytes=[Text.Encoding]::UTF8.GetBytes($r.value); [Console]::Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect($bytes,$null,$scope))) } else { $bytes=[Convert]::FromBase64String($r.value); [Console]::Write([Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect($bytes,$null,$scope))) }`;
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    input: JSON.stringify({ mode, value }), encoding: 'utf8', windowsHide: true, timeout: 10_000,
  });
  if (result.error) {
    const category = result.error.code === 'ENOENT' ? 'powershell_missing' :
      result.error.code === 'ETIMEDOUT' ? 'dpapi_timeout' : 'dpapi_process_failed';
    throw new CredentialStoreError(category, 'dpapi');
  }
  if (result.status !== 0) throw new CredentialStoreError(classifyDpapiFailure(result.stderr ?? ''), 'dpapi');
  if (!result.stdout) throw new CredentialStoreError('dpapi_empty_output', 'dpapi');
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
  if (!file) throw new CredentialStoreError('secret_store_path_unavailable', 'path');
  const encrypted = dpapi('encrypt', password);
  try {
    mkdirSync(dirname(file), { recursive: true });
  } catch {
    throw new CredentialStoreError('secret_store_write_failed', 'write');
  }
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(tmp, JSON.stringify({ username, encrypted }), { encoding: 'utf8', mode: 0o600 });
    renameSync(tmp, file);
  } catch {
    throw new CredentialStoreError('secret_store_write_failed', 'write');
  } finally {
    // A failed write/rename must not leave encrypted temporary artifacts behind.
    try { unlinkSync(tmp); } catch { /* renamed successfully or never created */ }
  }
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
