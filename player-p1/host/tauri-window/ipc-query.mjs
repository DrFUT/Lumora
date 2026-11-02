// Real frontend invoke -> Rust child -> EventBridge -> same isolated SQLite.
// Replays an existing ENGINE event. It never fabricates a started event.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { EventReceiptStore } from '../../integration/event-receipt-store.mjs';
import { EventBridge } from '../../events/event-bridge.mjs';
const path = process.env.LUMORA_P1_BRIDGE_DB;
const opened = JSON.parse(readFileSync(process.env.LUMORA_P1_OPEN_RESULT, 'utf8'));
const read = new DatabaseSync(path, { readOnly: true });
const latest = read.prepare('SELECT canonical_json FROM p1_event_receipt WHERE session_id=? ORDER BY sequence DESC LIMIT 1').get(opened.session_id);
const started = read.prepare("SELECT canonical_json FROM p1_event_receipt WHERE session_id=? AND event_type='started' ORDER BY sequence LIMIT 1").get(opened.session_id);
const store = new EventReceiptStore(path);
try {
  const before = store.count();
  const event = latest ? JSON.parse(latest.canonical_json) : null;
  const countEvent=()=>event?Number(read.prepare('SELECT COUNT(*) AS n FROM p1_event_receipt WHERE event_id=?').get(event.event_id).n):0;
  const eventBefore=countEvent();
  const replay = event ? await new EventBridge({ receipts: store }).accept(event) : null;
  const history = store.history();
  console.log(JSON.stringify({ schemaVersion: 1, request_id: process.env.LUMORA_P1_IPC_REQUEST_ID,
    action: 'queryEvidence', session_id: event?.session_id ?? null, open_request_id: opened.request_id,
    started_event_id: started ? JSON.parse(started.canonical_json).event_id : null,
    replay, receipt_count_before: before, receipt_count_after: store.count(),
    replay_event_count_before:eventBefore,replay_event_count_after:countEvent(),
    history, latest_type: event?.type ?? null }));
} finally { store.close(); read.close(); }
