import { hashPassword, hashToken, id, normalizeEmail, now, token, verifyPassword } from './security.mjs';

export function createAuth(db, { emailAdapter, sessionTtlSec = 604800, clock = now } = {}) {
  const generic = { accepted: true };
  async function register(input) {
    const email = normalizeEmail(input?.email); const passwordHash = hashPassword(input?.password);
    if (!email || !passwordHash) return generic;
    const existing = db.prepare('SELECT id FROM users WHERE email_normalized = ?').get(email);
    if (existing) return generic;
    const userId = id(); const at = clock();
    const actionId = id(); const raw = token(); db.exec('BEGIN IMMEDIATE');
    try { db.prepare('INSERT INTO users (id,email_normalized,password_hash,created_at) VALUES (?,?,?,?)').run(userId, email, passwordHash, at); db.prepare('INSERT INTO email_actions (id,user_id,purpose,token_hash,expires_at,created_at) VALUES (?,?,?,?,?,?)').run(actionId, userId, 'verify', hashToken(raw), at + 86400000, at); db.exec('COMMIT'); } catch (error) { db.exec('ROLLBACK'); throw error; }
    try { await emailAdapter.send({ purpose: 'verify', userId, token: raw }); } catch (error) { db.exec('BEGIN IMMEDIATE'); try { db.prepare('DELETE FROM email_actions WHERE id=?').run(actionId); db.prepare('DELETE FROM users WHERE id=?').run(userId); db.exec('COMMIT'); } catch { db.exec('ROLLBACK'); } throw error; }
    return generic;
  }
  function verify(raw) {
    if (typeof raw !== 'string' || raw.length < 20) return false;
    const at = clock(); const row = db.prepare("SELECT * FROM email_actions WHERE token_hash = ? AND purpose = 'verify' AND consumed_at IS NULL AND expires_at > ?").get(hashToken(raw), at);
    if (!row) return false;
    db.exec('BEGIN IMMEDIATE'); try { db.prepare('UPDATE email_actions SET consumed_at = ? WHERE id = ?').run(at, row.id); db.prepare('UPDATE users SET email_verified_at = ? WHERE id = ?').run(at, row.user_id); db.exec('COMMIT'); return true; } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  async function requestReset(input) {
    const email = normalizeEmail(input?.email); if (!email) return generic;
    const row = db.prepare("SELECT id FROM users WHERE email_normalized = ? AND status = 'active'").get(email);
    if (!row) return generic;
    const at = clock(); const raw = token();
    const actionId = id(); db.exec('BEGIN IMMEDIATE'); try { db.prepare("INSERT INTO email_actions (id,user_id,purpose,token_hash,expires_at,created_at) VALUES (?,?,?,?,?,?)").run(actionId, row.id, 'reset', hashToken(raw), at + 3600000, at); db.exec('COMMIT'); } catch (error) { db.exec('ROLLBACK'); throw error; }
    try { await emailAdapter.send({ purpose: 'reset', userId: row.id, token: raw }); } catch (error) { db.prepare('DELETE FROM email_actions WHERE id=?').run(actionId); throw error; } return generic;
  }
  function confirmReset(input) {
    const passwordHash = hashPassword(input?.new_password); if (!passwordHash || typeof input?.token !== 'string') return false;
    const at = clock(); const row = db.prepare("SELECT * FROM email_actions WHERE token_hash=? AND purpose='reset' AND consumed_at IS NULL AND expires_at > ?").get(hashToken(input.token), at); if (!row) return false;
    db.exec('BEGIN IMMEDIATE'); try { db.prepare('UPDATE email_actions SET consumed_at=? WHERE id=?').run(at, row.id); db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(passwordHash, row.user_id); db.prepare('UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL').run(at, row.user_id); db.exec('COMMIT'); return true; } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  function login(input) {
    const email = normalizeEmail(input?.email); const password = typeof input?.password === 'string' ? input.password : '';
    const row = email ? db.prepare('SELECT * FROM users WHERE email_normalized = ? AND status = \'active\'').get(email) : null;
    if (!row || !verifyPassword(password, row.password_hash) || !row.email_verified_at) return null;
    const raw = token(); const at = clock(); db.prepare('INSERT INTO sessions (id,user_id,token_hash,expires_at,created_at) VALUES (?,?,?,?,?)').run(id(), row.id, hashToken(raw), at + sessionTtlSec * 1000, at);
    return { access_token: raw, expires_in: sessionTtlSec, user: { id: row.id, email: row.email_normalized, email_verified: true } };
  }
  function authenticate(raw) {
    if (typeof raw !== 'string' || raw.length < 20) return null;
    const at = clock(); const row = db.prepare('SELECT s.user_id, u.email_normalized FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at > ? AND u.status=\'active\'').get(hashToken(raw), at);
    return row ? { userId: row.user_id, email: row.email_normalized } : null;
  }
  function logout(raw) { if (!raw) return false; return db.prepare('UPDATE sessions SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL').run(clock(), hashToken(raw)).changes > 0; }
  return { register, verify, requestReset, confirmReset, login, authenticate, logout };
}
