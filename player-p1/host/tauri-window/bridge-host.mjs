// Isolated Rust -> Node/Core -> event bridge -> SQLite path. No production IPC.
import { createInterface } from 'node:readline';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { PlayerCore } from '../../core/player-core.mjs';
import { EventBridge } from '../../events/event-bridge.mjs';
import { EventReceiptStore } from '../../integration/event-receipt-store.mjs';

const root = resolve(import.meta.dirname, '../..');
function localPath(name) {
  const path = resolve(process.env[name] ?? '');
  const rel = relative(resolve(root, 'evidence/local'), path);
  if (!rel || rel.startsWith('..') || /^[A-Za-z]:/.test(rel)) throw new Error('P1_LOCAL_PATH_REQUIRED');
  mkdirSync(dirname(path), { recursive: true }); return path;
}
const dbPath = localPath('LUMORA_P1_BRIDGE_DB');
const log = localPath('LUMORA_P1_BRIDGE_EVENTS');
const resultPath = localPath('LUMORA_P1_BRIDGE_RESULT');
const request = JSON.parse(readFileSync(localPath('LUMORA_P1_BRIDGE_REQUEST'), 'utf8'));
if (process.env.LUMORA_P1_OPEN_REQUEST_ID) request.request_id = process.env.LUMORA_P1_OPEN_REQUEST_ID;
const receipts = new EventReceiptStore(dbPath);
const bridge = new EventBridge({ receipts });
const accepted = []; let invalidLines = 0; let failed = false;
const core = new PlayerCore({
  engine: { async open() {}, async dispose() {} },
  // Receipt + minimal watch projection commit in one P1 SQLite transaction.
  history: { async recordStarted() {} },
  onEvent: async event => {
    const receipt = await bridge.accept(event);
    accepted.push({ type: event.type, sequence: event.sequence, event_id: event.event_id, status: receipt.status });
    appendFileSync(log, JSON.stringify(event) + '\n');
  },
});
await core.open(request);
writeFileSync(localPath('LUMORA_P1_OPEN_RESULT'), JSON.stringify({ schemaVersion: 1, request_id: request.request_id, session_id: core.session.session_id, context: core.session.context }));
try {
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    if (!line || line.length > 65536) { invalidLines += 1; continue; }
    let message; try { message = JSON.parse(line); } catch { invalidLines += 1; continue; }
    if (!['playing','paused','progress','ended','stopped','error'].includes(message.type)) { invalidLines += 1; continue; }
    const safe = message.type === 'progress'
      ? { type: 'progress', position_sec: message.position_sec, duration_sec: message.duration_sec }
      : message.type === 'error' ? { type: 'error', code: 'ENGINE_PLAYBACK_FAILED', retryable: false }
      : { type: message.type, ...(message.type === 'stopped' ? { reason: 'shutdown' } : {}) };
    await core.notify(safe);
  }
  if (!['ended','stopped','error'].includes(core.state)) await core.notify({ type: 'error', code: 'ENGINE_DISCONNECTED', retryable: true });
} catch {
  failed = true;
} finally {
  await core.close().catch(() => { failed = true; });
  const result = { schemaVersion: 1, session_id: core.session.session_id, state: core.state, accepted, invalid_lines: invalidLines, history: receipts.history(), receipt_count: receipts.count(core.session.session_id), failed };
  writeFileSync(resultPath, JSON.stringify(result, null, 2)); receipts.close();
}
process.exitCode = failed ? 2 : 0;
