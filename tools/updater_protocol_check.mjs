#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const [manifestPath, installerPath, signaturePath] = process.argv.slice(2);
if (!manifestPath) {
  console.error('Usage: node tools/updater_protocol_check.mjs latest.json [installer.exe] [installer.exe.sig]');
  process.exit(2);
}

const fail = (message) => { throw new Error(message); };
const semverIdentifier = '(?:0|[1-9]\\d*|\\d*[A-Za-z-][0-9A-Za-z-]*)';
const isSemver = (value) => typeof value === 'string' && new RegExp(
  `^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)` +
  `(?:-${semverIdentifier}(?:\\.${semverIdentifier})*)?` +
  `(?:\\+[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?$`,
).test(value);
const isHttpsUrl = (value) => {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
};

const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
if (!isSemver(manifest.version)) fail('version must be SemVer');
if (typeof manifest.notes !== 'string' || !manifest.notes.trim()) fail('notes must be a non-empty string');
if (manifest.pub_date !== undefined &&
    (typeof manifest.pub_date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(manifest.pub_date) ||
      Number.isNaN(Date.parse(manifest.pub_date)))) {
  fail('pub_date must be an RFC3339 date when supplied');
}
if (!/^[a-f0-9]{64}$/i.test(String(manifest.sha256 || ''))) {
  fail('sha256 must be a 64-character hexadecimal string');
}

const platform = manifest.platforms?.['windows-x86_64-nsis'];
if (!platform || !isHttpsUrl(platform.url)) fail('missing HTTPS platforms.windows-x86_64-nsis.url');
if (!/\.exe(?:\.zip)?(?:$|[?#])/i.test(platform.url)) fail('Windows NSIS payload URL must point to an .exe or .exe.zip');
if (typeof platform.signature !== 'string' || !platform.signature.trim()) {
  fail('missing platforms.windows-x86_64-nsis.signature');
}

const encodedSignature = platform.signature.trim();
const signatureBytes = Buffer.from(encodedSignature, 'base64');
if (!signatureBytes.length || signatureBytes.toString('base64').replace(/=+$/, '') !== encodedSignature.replace(/=+$/, '')) {
  fail('signature must be the base64-encoded Tauri .sig contents');
}
const signatureText = signatureBytes.toString('utf8');
const signatureLines = signatureText.replace(/\r/g, '').split('\n');
const trustedComment = signatureLines.find((line) => line.startsWith('trusted comment: '));
if (!trustedComment) fail('signature is missing the Minisign trusted comment');
const signedVersions = trustedComment.slice('trusted comment: '.length).split('\t')
  .filter((field) => field.startsWith('version:'));
if (signedVersions.length !== 1 || signedVersions[0] !== `version:${manifest.version}`) {
  fail('signed artifact version must match manifest version exactly');
}

if (signaturePath) {
  const detachedSignature = (await readFile(signaturePath, 'utf8')).trim();
  if (detachedSignature !== platform.signature.trim()) fail('.sig file content differs from manifest signature');
}

if (installerPath) {
  const actual = createHash('sha256').update(await readFile(installerPath)).digest('hex');
  if (actual !== String(manifest.sha256).toLowerCase()) {
    fail(`sha256 mismatch: expected ${manifest.sha256}, actual ${actual}`);
  }
  console.log(`OK ${manifest.version}: manifest, signature version text, detached file (if supplied), and SHA-256 checked; cryptographic verification is performed by the Tauri client`);
} else {
  console.log(`OK ${manifest.version}: Tauri manifest fields and signature version text checked; cryptographic verification is performed by the Tauri client`);
}
