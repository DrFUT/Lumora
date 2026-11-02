import { readFileSync } from 'node:fs';
import { EventReceiptStore } from '../integration/event-receipt-store.mjs';
import { EventBridge } from '../events/event-bridge.mjs';
const [path, eventsPath] = process.argv.slice(2);
const store = new EventReceiptStore(path);
try {
  const events = readFileSync(eventsPath, 'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
  const bridge = new EventBridge({ receipts: store });
  const before = store.count(); let duplicates = 0;
  for (const event of [...events, ...events]) {
    const result = await bridge.accept(event);
    if (result.status === 'duplicate') duplicates += 1;
  }
  console.log(JSON.stringify({ status: duplicates === events.length * 2 && store.count() === before ? 'PASS' : 'FAIL', event_count: events.length, duplicates, receipt_count: store.count(), history: store.history() }));
} finally { store.close(); }
