import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const now = () => new Date().toISOString();
const result = { schemaVersion: 1, probe: 'real-webdav-openlist', started_at: now(), status: 'BLOCKED', checks: [], limitations: [] };
const add = (name, status, details = {}) => result.checks.push({ name, status, ...details });
const safeUrl = (value) => {
  try { const u = new URL(value); return `${u.protocol}//${u.host}/<redacted-resource>`; } catch { return '<invalid-url>'; }
};

async function loadJson(path, label) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch { add(`${label}_config`, 'BLOCKED', { reason: 'CONFIG_UNREADABLE_OR_INVALID' }); return null; }
}

async function loadSecret() {
  if (process.platform !== 'win32') { add('credentials', 'BLOCKED', { reason: 'WINDOWS_LOCAL_SECRET_REQUIRED' }); return null; }
  try {
    const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',fileURLToPath(new URL('./read-remote-secret.ps1', import.meta.url))], { windowsHide: true, timeout: 10000, maxBuffer: 65536 });
    return JSON.parse(stdout);
  } catch { add('credentials', 'BLOCKED', { reason: 'LOCAL_SECRET_UNAVAILABLE_OR_UNSAFE' }); return null; }
}

function validateConfig(config, secret) {
  if (!config || !secret) return false;
  let endpointUrl = null;
  try { endpointUrl = new URL(config.endpoint); } catch {}
  const endpoint = typeof config.endpoint === 'string' && /^https?:\/\//i.test(config.endpoint) && endpointUrl && !endpointUrl.username && !endpointUrl.password;
  const placeholders = /example\.invalid|REPLACE_WITH|relative\/path/i.test(`${config.endpoint ?? ''} ${config.source_id ?? ''} ${config.library_id ?? ''} ${config.media_path ?? ''}`);
  const local = endpointUrl && (['localhost','127.0.0.1','[::1]'].includes(endpointUrl.hostname));
  let mediaUrl = null; try { mediaUrl = new URL(config.media_path, endpointUrl); } catch {}
  const pathIsSafe = typeof config.media_path === 'string' && !/^[a-z]+:/i.test(config.media_path) && !config.media_path.startsWith('//') && mediaUrl && mediaUrl.origin === endpointUrl?.origin && !mediaUrl.search && !mediaUrl.hash;
  const ids = Number.isSafeInteger(config.source_id) && config.source_id > 0 && Number.isSafeInteger(config.library_id) && config.library_id > 0;
  const realLoopbackService = config.service_identity?.verified_real_service === true && ['alist','openlist'].includes(config.service_identity?.kind);
  if (!endpoint || (local && !realLoopbackService) || placeholders || !ids || !pathIsSafe || endpointUrl?.search || endpointUrl?.hash || (endpointUrl.protocol === 'http:' && config.allow_insecure_http !== true)) {
    add('configuration', 'BLOCKED', { reason: 'real endpoint, source_id, library_id and media_path are required', endpoint: safeUrl(config?.endpoint) });
    return false;
  }
  if (!['basic','bearer','none'].includes(config.auth?.mode)) { add('configuration','BLOCKED',{reason:'AUTH_MODE_UNSUPPORTED'}); return false; }
  if (config.auth?.mode === 'bearer' && (typeof secret.bearer_token !== 'string' || /[\r\n]/.test(secret.bearer_token))) {
    add('credentials', 'BLOCKED', { reason: 'bearer_token missing from secret file' }); return false;
  }
  if (config.auth?.mode === 'basic' && (typeof secret.username !== 'string' || typeof secret.password !== 'string')) {
    add('credentials', 'BLOCKED', { reason: 'username/password missing from secret file' }); return false;
  }
  return true;
}

function headers(config, secret) {
  const h = { 'User-Agent': 'Lumora-P1-RemoteProbe/1', 'Accept': '*/*' };
  if (config.auth?.mode === 'bearer') h.Authorization = `Bearer ${secret.bearer_token}`;
  else if (config.auth?.mode === 'basic') h.Authorization = `Basic ${Buffer.from(`${secret.username}:${secret.password}`).toString('base64')}`;
  return h;
}

async function request(url, config, secret, range) {
  const h = headers(config, secret); if (range) h.Range = range;
  const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), config.timeouts_ms?.request ?? 15000);
  try {
    const response = await fetch(url, { method: 'GET', redirect: 'manual', headers: h, signal: controller.signal });
    const reader = response.body?.getReader(); let bytes = 0; const hash = createHash('sha256');
    try {
      while (reader && bytes < 65536) { const { done, value } = await reader.read(); if (done) break; const sample = value.subarray(0,65536-bytes); hash.update(sample); bytes += sample.length; }
    } finally { if (reader) await reader.cancel(); }
    const cr = response.headers.get('content-range');
    return { status: response.status, content_range: cr && /^bytes \d+-\d+\/(?:\d+|\*)$/.test(cr) ? cr : null,
      accept_ranges: response.headers.get('accept-ranges') === 'bytes' ? 'bytes' : null, sampled_bytes: bytes, sha256: hash.digest('hex') };
  } finally { clearTimeout(timer); }
}

async function main() {
  const configPath = process.env.LUMORA_P1_REMOTE_CONFIG;
  const secretPath = process.env.LUMORA_P1_SECRET_FILE;
  if (!configPath || !secretPath) {
    add('configuration', 'BLOCKED', { reason: 'set LUMORA_P1_REMOTE_CONFIG and LUMORA_P1_SECRET_FILE; no secret is accepted on CLI' });
    result.finished_at = now(); console.log(JSON.stringify(result, null, 2)); return;
  }
  const [config, secret] = await Promise.all([loadJson(configPath, 'remote'), loadSecret()]);
  if (!validateConfig(config, secret)) { result.finished_at = now(); console.log(JSON.stringify(result, null, 2)); return; }
  const endpoint = new URL(config.media_path, config.endpoint).toString();
  result.target = { endpoint: safeUrl(endpoint), source_id: config.source_id, library_id: config.library_id };
  try {
    const full = await request(endpoint, config, secret, 'bytes=0-65535');
    add('authenticated_media_open', [200,206].includes(full.status) ? 'OBSERVED' : 'FAIL', { http_status: full.status, sampled_bytes: full.sampled_bytes, accept_ranges: full.accept_ranges });
    const offset = Number.isSafeInteger(config.range?.seek_offsets?.[1]) && config.range.seek_offsets[1] >= 0 ? config.range.seek_offsets[1] : 1048576;
    const range = await request(endpoint, config, secret, `bytes=${offset}-${offset+65535}`);
    const parts = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(range.content_range ?? '');
    const rangeValid = range.status === 206 && parts && Number(parts[1]) === offset && Number(parts[2]) >= offset && Number(parts[2]) <= offset+65535 && Number(parts[3]) > Number(parts[2]);
    add('range_request', rangeValid ? 'OBSERVED' : 'FAIL', { http_status: range.status, content_range: range.content_range, sampled_bytes: range.sampled_bytes });
    add('random_seek', range.status === 206 ? 'READY_FOR_PLAYER_VERIFICATION' : 'BLOCKED', { evidence: 'HTTP range response only; libmpv seek still requires real playback run' });
    result.limitations.push('This probe does not claim audible playback, 4K decode, disconnect recovery, or display output. Those require the Tauri/libmpv harness and a real endpoint.');
    result.status = [200,206].includes(full.status) && rangeValid ? 'PARTIAL' : 'FAIL';
  } catch (error) {
    add('network', 'FAIL', { error: error.name === 'AbortError' ? 'timeout' : error.code ?? error.name });
    result.status = 'FAIL';
  }
  result.finished_at = now(); console.log(JSON.stringify(result, null, 2));
}

await main();
