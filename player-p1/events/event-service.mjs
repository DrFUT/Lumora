import { randomUUID } from 'node:crypto';

export class PlaybackEventService {
  #sequence = 0;
  #listeners = new Set();
  #session;
  #terminal = false;

  constructor(session) {
    if (!session?.session_id || !session.context) throw new TypeError('event service requires a session');
    this.#session = session;
  }

  subscribe(listener) {
    if (typeof listener !== 'function') throw new TypeError('listener must be a function');
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  get sequence() { return this.#sequence; }

  async emit(type, payload) {
    if (this.#terminal) throw new Error('cannot emit after terminal event');
    if (!['started','stateChanged','progress','ended','stopped','error'].includes(type)) throw new TypeError('unknown event type');
    if (type === 'ended' || type === 'stopped' || type === 'error') this.#terminal = true;
    const event = Object.freeze({
      schemaVersion: 1,
      event_id: randomUUID(),
      session_id: this.#session.session_id,
      sequence: ++this.#sequence,
      occurred_at: new Date().toISOString(),
      context: this.#session.context,
      type,
      payload: Object.freeze({ ...payload }),
    });
    for (const listener of [...this.#listeners]) await listener(event);
    return event;
  }
}
