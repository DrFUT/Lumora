import { randomUUID } from 'node:crypto';
import { EventBridge } from '../events/event-bridge.mjs';
import { EventReceiptStore } from '../integration/event-receipt-store.mjs';

const [dbPath, eventPath] = process.argv.slice(2);
if (!dbPath || !eventPath) throw new Error('usage: history-worker.mjs <db-path> <event-json-path>');
const event = JSON.parse(await (await import('node:fs/promises')).readFile(eventPath, 'utf8'));
const store = new EventReceiptStore(dbPath);
const bridge = new EventBridge({ receipts: store });
try {
  const result = await bridge.accept(event);
  process.stdout.write(JSON.stringify({ ok: true, result, worker_id: randomUUID() }));
} catch (error) {
  process.stdout.write(JSON.stringify({ ok: false, error: error.message }));
  process.exitCode = 1;
} finally { store.close(); }
