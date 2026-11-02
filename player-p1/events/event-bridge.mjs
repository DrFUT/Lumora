import { validateEvent } from '../../player-p0/contracts/protocol.mjs';

const allowed = new Set(['started', 'stateChanged', 'progress', 'ended', 'stopped', 'error']);

export class EventBridge {
  #receipts;
  #listeners = new Set();
  constructor({ receipts }) { if (!receipts || typeof receipts.accept !== 'function') throw new TypeError('receipt store required'); this.#receipts = receipts; }
  subscribe(listener) { if (typeof listener !== 'function') throw new TypeError('listener required'); this.#listeners.add(listener); return () => this.#listeners.delete(listener); }
  async accept(event) {
    validateEvent(event);
    if (!allowed.has(event.type)) throw new Error('event_not_allowed');
    const receipt = this.#receipts.accept(event);
    if (receipt.status === 'duplicate') return receipt;
    for (const listener of [...this.#listeners]) await listener(event);
    return receipt;
  }
  async acceptLine(line) {
    if (typeof line !== 'string' || line.length > 1024 * 1024) throw new Error('invalid_event_line');
    return this.accept(JSON.parse(line));
  }
  static encode(event) { validateEvent(event); return `${JSON.stringify(event)}\n`; }
}
