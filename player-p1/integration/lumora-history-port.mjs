/**
 * Isolated compatibility port for an existing external-player launch acknowledgement.
 * It deliberately accepts a transport callback so P1 tests can use a temp
 * database without importing or changing the production Tauri command.
 * P1 Core's playing-origin event is not a player_launch acknowledgement and
 * remains on the isolated EventReceiptStore projection, not this port.
 */
export class LumoraHistoryPort {
  #invoke;
  constructor(invoke) {
    if (typeof invoke !== 'function') throw new TypeError('invoke callback required');
    this.#invoke = invoke;
  }

  async recordStarted(event) {
    if (!event || typeof event !== 'object' || event.time_source !== 'player_launch' || 'context' in event || 'payload' in event || 'type' in event) {
      throw new TypeError('original launch acknowledgement required; P1 playing events cannot be relabeled');
    }
    const result = await this.#invoke('playback_update', { event });
    if (!result?.ok) throw new Error(result?.error?.message ?? 'Lumora playback_update failed');
    return { ...result, data: { ...result.data, duplicate: result.data?.status === 'duplicate' } };
  }
}
