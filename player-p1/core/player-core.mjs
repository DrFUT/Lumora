import { validateOpen, validateCommand } from '../../player-p0/contracts/protocol.mjs';
import { createSession } from './session.mjs';
import { transition } from './state-machine.mjs';
import { PlaybackEventService } from '../events/event-service.mjs';

export class PlayerCore {
  #engine; #history; #session = null; #events = null; #state = 'idle'; #started = false; #disposed = false; #onEvent;

  constructor({ engine, history, onEvent }) {
    if (!engine || typeof engine.open !== 'function') throw new TypeError('engine adapter required');
    if (!history || typeof history.recordStarted !== 'function') throw new TypeError('history port required');
    this.#engine = engine; this.#history = history;
    this.#onEvent = onEvent;
  }

  get state() { return this.#state; }
  get canReopen() { return ['ended', 'stopped', 'error'].includes(this.#state); }
  get session() { return this.#session; }
  get events() { return this.#events; }

  async open(request) {
    validateOpen(request);
    if (this.#state !== 'idle' && this.#state !== 'ended' && this.#state !== 'stopped' && this.#state !== 'error') {
      throw new Error('player already has an active session');
    }
    this.#session = createSession(request.context, request.request_id);
    const session = this.#session;
    const sessionId = this.#session.session_id;
    this.#events = new PlaybackEventService(this.#session);
    if (this.#onEvent) this.#events.subscribe(this.#onEvent);
    // `started` is scoped to a playback session. Reopening after a terminal
    // state must allow the new session to persist its own started event.
    this.#started = false;
    this.#disposed = false;
    this.#state = transition(this.#state, 'opening');
    await this.#events.emit('stateChanged', { state: 'opening' });
    try {
      if (this.#session.session_id !== sessionId || this.canReopen) throw new Error('stale engine session');
      await this.#engine.open(request.location, (message) => {
        if (this.#session.session_id !== sessionId) throw new Error('stale engine session');
        return this.notify(message);
      });
    } catch (error) {
      if (this.#session.session_id !== sessionId) throw error;
      try { await this.#disposeOnce(); } finally {
        if (this.#session.session_id === sessionId && !this.canReopen) {
          this.#state = transition(this.#state, 'error');
          await this.#events.emit('error', { code: 'ENGINE_OPEN_FAILED', retryable: false });
        }
      }
      throw error;
    }
    if (this.#session.session_id !== sessionId) throw new Error('stale engine session');
    return session;
  }

  async reopen(request) {
    if (!this.canReopen) throw new Error('reopen requires terminal state');
    return this.open(request);
  }

  async notify(message) {
    if (!this.#events) throw new Error('no active session');
    if (['ended','stopped','error'].includes(this.#state)) return;
    const sessionId = this.#session.session_id;
    const events = this.#events;
    const stillActive = () => this.#session.session_id === sessionId && !this.canReopen;
    switch (message.type) {
      case 'playing':
        this.#state = transition(this.#state, 'playing');
        await events.emit('stateChanged', { state: 'playing' });
        if (!stillActive()) return;
        if (!this.#started) {
          this.#started = true;
          const event = await events.emit('started', { played_at: Math.floor(Date.now() / 1000) });
          if (stillActive()) await this.#history.recordStarted(event);
        }
        break;
      case 'paused': this.#state = transition(this.#state, 'paused'); await this.#events.emit('stateChanged', { state: 'paused' }); break;
      case 'buffering': this.#state = transition(this.#state, 'buffering'); await this.#events.emit('stateChanged', { state: 'buffering' }); break;
      case 'seeking': this.#state = transition(this.#state, 'seeking'); await this.#events.emit('stateChanged', { state: 'seeking' }); break;
      case 'progress': if (this.#started) await this.#events.emit('progress', { position_sec: message.position_sec, duration_sec: message.duration_sec ?? null }); break;
      case 'ended': this.#state = transition(this.#state, 'ended'); await this.#events.emit('ended', { reason: 'eof' }); break;
      case 'stopped': this.#state = transition(this.#state, 'stopped'); await this.#events.emit('stopped', { reason: message.reason ?? 'user' }); break;
      case 'error': this.#state = transition(this.#state, 'error'); await this.#events.emit('error', { code: message.code, retryable: !!message.retryable }); break;
      default: throw new TypeError('unknown engine notification');
    }
  }

  async control(command) {
    if (!this.#session) throw new Error('no active session');
    if (command.session_id !== this.#session.session_id) throw new Error('stale session');
    validateCommand(command, { activeSession: this.#session.session_id });
    if (['ended','stopped','error'].includes(this.#state)) throw new Error('terminal session');
    const sessionId = this.#session.session_id;
    return this.#engine.control(command, (message) => {
      if (this.#session.session_id !== sessionId) throw new Error('stale engine session');
      return this.notify(message);
    });
  }

  async close() {
    if (!this.#session) return;
    const sessionId = this.#session.session_id;
    try { await this.#disposeOnce(); } catch (error) {
      if (this.#session.session_id === sessionId && !this.canReopen) await this.notify({ type: 'error', code: 'ENGINE_DISPOSE_FAILED', retryable: false });
      throw error;
    }
    if (this.#session.session_id !== sessionId) return;
    if (this.#state !== 'stopped' && this.#state !== 'ended' && this.#state !== 'error') {
      await this.notify({ type: 'stopped', reason: 'shutdown' });
    }
  }

  async #disposeOnce() {
    if (this.#disposed || typeof this.#engine.dispose !== 'function') return;
    this.#disposed = true;
    await this.#engine.dispose();
  }
}
