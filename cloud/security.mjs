import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';

export const id = () => randomUUID();
export const now = () => Date.now();
export const normalizeEmail = (value) => {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return /^[^\s@]{1,254}@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/.test(email) ? email : null;
};
export const token = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const hashToken = (value) => createHash('sha256').update(value).digest('hex');
export function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256) return null;
  const salt = randomBytes(16); return `scrypt$${salt.toString('base64url')}$${scryptSync(password, salt, 32).toString('base64url')}`;
}
export function verifyPassword(password, encoded) {
  try {
    const [, saltText, digestText] = String(encoded).split('$');
    const expected = Buffer.from(digestText, 'base64url');
    const actual = scryptSync(password, Buffer.from(saltText, 'base64url'), expected.length);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch { return false; }
}
export const requestHash = (body) => createHash('sha256').update(JSON.stringify(body)).digest('hex');
