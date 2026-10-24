import { connect as netConnect } from 'node:net';
import { connect as tlsConnect } from 'node:tls';

export class TestEmailAdapter {
  constructor() { this.messages = []; }
  async send(action) { this.messages.push({ ...action }); }
  latest(purpose) { return [...this.messages].reverse().find((m) => m.purpose === purpose) ?? null; }
}

function emailSubject(purpose) {
  if (purpose === 'verify') return '验证你的 Lumora 邮箱';
  if (purpose === 'reset') return '重置你的 Lumora 密码';
  return 'Lumora 通知';
}

function emailBody(action, base) {
  const link = base ? `${base.replace(/\/$/, '')}/#/${action.purpose === 'reset' ? 'reset' : 'verify'}?token=${encodeURIComponent(action.token)}` : null;
  const lines = [
    action.purpose === 'reset' ? '我们收到了重置密码的请求。' : '请验证你的邮箱以启用 Lumora 账号。',
    link ? `链接：${link}` : `校验码：${action.token}`,
    '如果这不是你本人操作，请忽略本邮件。',
    '此邮件由系统自动发送，请勿直接回复。',
  ];
  return lines.join('\n');
}

/** Development-only in-memory mailbox. It never writes messages or tokens to disk. */
export class LocalMailboxEmailAdapter {
  constructor({ resolveRecipient, publicBaseUrl = '' } = {}) {
    if (typeof resolveRecipient !== 'function') throw new Error('local_mailbox_recipient_resolver_required');
    this.resolveRecipient = resolveRecipient;
    this.publicBaseUrl = publicBaseUrl;
    this.messages = [];
  }

  async send(action) {
    const to = await this.resolveRecipient(action.userId);
    if (!to) throw new Error('email_recipient_unresolved');
    this.messages.push({
      purpose: action.purpose,
      to,
      subject: emailSubject(action.purpose),
      text: emailBody(action, this.publicBaseUrl),
      created_at: new Date().toISOString(),
    });
    if (this.messages.length > 100) this.messages.splice(0, this.messages.length - 100);
  }

  list() { return this.messages.map((message) => ({ ...message })); }
  clear() { const count = this.messages.length; this.messages.length = 0; return count; }
}

/** 未配置 SMTP 时的兜底：宁可显式失败，也不假装发出去。 */
export class ProviderEmailAdapter {
  async send() { throw new Error('email provider is not configured for this environment'); }
}

const CRLF = '\r\n';
const b64 = (value) => Buffer.from(String(value), 'utf8').toString('base64');
const encodeWord = (value) => `=?UTF-8?B?${b64(value)}?=`;

/**
 * 最小可用 SMTP 会话：只实现投递必需的部分（EHLO / STARTTLS / AUTH PLAIN|LOGIN / MAIL / RCPT / DATA）。
 * 不引第三方依赖，避免为了发信给服务端塞进 npm 供应链。
 */
function createSession(socket, { timeoutMs }) {
  let buffer = '';
  let pending = null;
  let failure = null;

  const settle = (error, reply) => {
    if (!pending) return;
    const { resolve, reject } = pending; pending = null;
    if (error) reject(error); else resolve(reply);
  };
  const parse = () => {
    const lines = buffer.split(CRLF);
    for (let i = 0; i < lines.length - 1; i += 1) {
      const match = /^(\d{3})([ -])(.*)$/.exec(lines[i]);
      if (match && match[2] === ' ') {
        const consumed = lines.slice(0, i + 1).join(CRLF).length + CRLF.length;
        buffer = buffer.slice(consumed);
        settle(null, { code: Number(match[1]), text: lines.slice(0, i + 1).join('\n') });
        return;
      }
    }
  };

  socket.setEncoding('utf8');
  socket.on('data', (chunk) => { buffer += chunk; parse(); });
  socket.on('error', (error) => { failure = error; settle(error); });
  socket.on('close', () => { failure = failure ?? new Error('smtp_connection_closed'); settle(failure); });
  socket.on('timeout', () => { failure = new Error('smtp_timeout'); socket.destroy(); settle(failure); });
  socket.setTimeout(timeoutMs);

  return {
    socket,
    read() {
      if (failure) return Promise.reject(failure);
      return new Promise((resolve, reject) => { pending = { resolve, reject }; parse(); });
    },
    async command(line, expected) {
      socket.write(`${line}${CRLF}`);
      const reply = await this.read();
      if (!expected.includes(reply.code)) throw Object.assign(new Error(`smtp_unexpected_reply_${reply.code}`), { code: reply.code, text: reply.text });
      return reply;
    },
    writeRaw(text) { socket.write(text); },
    close() { try { socket.end(); } catch { /* 已关闭 */ } },
  };
}

export class SmtpEmailAdapter {
  constructor(config = {}, { resolveRecipient = null, env = process.env, publicBaseUrl = '' } = {}) {
    this.config = config; this.resolveRecipient = resolveRecipient; this.env = env; this.publicBaseUrl = publicBaseUrl;
    this.timeoutMs = config.timeoutMs ?? 8000;
  }

  subjectOf(purpose) {
    return emailSubject(purpose);
  }

  bodyOf(action, base) {
    return emailBody(action, base);
  }

  compose(action, to) {
    const base = this.publicBaseUrl || `${this.env.CLOUD_PUBLIC_BASE_URL ?? ''}`;
    const body = Buffer.from(this.bodyOf(action, base), 'utf8').toString('base64').replace(/(.{76})/g, `$1${CRLF}`);
    const headers = [
      `From: ${this.config.from}`,
      `To: ${to}`,
      `Subject: ${encodeWord(this.subjectOf(action.purpose))}`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: <${Date.now()}.${Math.random().toString(36).slice(2)}@lumora>`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: base64',
    ];
    return `${headers.join(CRLF)}${CRLF}${CRLF}${body}${CRLF}`;
  }

  authLine() {
    const { user } = this.config;
    const pass = this.env.CLOUD_SMTP_PASSWORD ?? '';
    if (!user) return null;
    if (!pass) throw new Error('smtp_password_missing');
    return `AUTH PLAIN ${b64(`\u0000${user}\u0000${pass}`)}`;
  }

  async send(action) {
    const to = this.resolveRecipient ? await this.resolveRecipient(action.userId) : null;
    if (!to) throw new Error('email_recipient_unresolved');
    const message = this.compose(action, to);
    const { host, port, secure } = this.config;
    if (!host) throw new Error('smtp_host_missing');

    const socket = secure
      ? tlsConnect({ host, port, servername: host })
      : netConnect({ host, port });
    socket.setNoDelay(true);
    let session = createSession(socket, { timeoutMs: this.timeoutMs });
    try {
      const greeting = await session.read();
      if (greeting.code !== 220) throw new Error(`smtp_unexpected_greeting_${greeting.code}`);
      await session.command(`EHLO lumora-cloud`, [250]);
      if (!secure) {
        await session.command('STARTTLS', [220]);
        const secured = tlsConnect({ socket, servername: host });
        session = createSession(secured, { timeoutMs: this.timeoutMs });
        await session.command('EHLO lumora-cloud', [250]);
      }
      const auth = this.authLine();
      if (auth) await session.command(auth, [235]);
      await session.command(`MAIL FROM:<${this.config.from}>`, [250]);
      await session.command(`RCPT TO:<${to}>`, [250, 251]);
      await session.command('DATA', [354]);
      session.writeRaw(`${message}.${CRLF}`);
      const accepted = await session.read();
      if (accepted.code !== 250) throw new Error(`smtp_message_rejected_${accepted.code}`);
      await session.command('QUIT', [221]).catch(() => null);
      return { delivered: true };
    } finally { session.close(); }
  }
}
