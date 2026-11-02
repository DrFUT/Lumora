export const STATES = Object.freeze(['idle','opening','playing','paused','buffering','seeking','ended','stopped','error']);

const transitions = new Map([
  ['idle', new Set(['opening'])],
  ['opening', new Set(['playing','paused','error','stopped'])],
  ['playing', new Set(['paused','buffering','seeking','ended','stopped','error'])],
  ['paused', new Set(['playing','seeking','stopped','error'])],
  ['buffering', new Set(['playing','paused','stopped','error'])],
  ['seeking', new Set(['playing','paused','error','stopped'])],
  ['ended', new Set(['opening','stopped'])],
  ['stopped', new Set(['opening'])],
  ['error', new Set(['opening','stopped'])],
]);

export function canTransition(from, to) {
  return from === to || transitions.get(from)?.has(to) === true;
}

export function transition(from, to) {
  if (!STATES.includes(from) || !STATES.includes(to)) throw new TypeError('unknown player state');
  if (!canTransition(from, to)) throw new Error(`invalid player transition: ${from} -> ${to}`);
  return to;
}

export function stateSnapshot(state, context) {
  if (!STATES.includes(state)) throw new TypeError('unknown player state');
  return Object.freeze({ state, context: Object.freeze({ ...context }) });
}
