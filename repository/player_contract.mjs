// Integration IPC v1 executable contract shared by Lumora, P1 and P0. No engine or persistence access.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const kinds = ['movie','series','documentary','anime','variety','homevideo','other'];
const states = ['opening','playing','paused','buffering','seeking','ended','stopped','error'];
export const actions = Object.freeze(['queryState','queryCapabilities','queryTracks','play','pause','stop','seek','setVolume','selectTrack']);
function check(ok, message) { if (!ok) throw new TypeError(message); }
function object(value) { check(value && typeof value === 'object' && !Array.isArray(value), 'object required'); }
function keys(value, names) {
  object(value);
  check(Object.keys(value).length === names.length && names.every(k => Object.hasOwn(value,k)), 'unexpected/missing fields');
}
function id(value) { check(typeof value === 'string' && uuid.test(value), 'UUID required'); }
function nonnegative(value) { check(typeof value === 'number' && Number.isFinite(value) && value >= 0, 'finite non-negative number required'); }
function integer(value) { check(Number.isSafeInteger(value) && value > 0, 'positive safe integer required'); }
function context(value) {
  keys(value,['work_id','work_kind','media_file_id','episode_id']);
  integer(value.work_id); integer(value.media_file_id);
  check(kinds.includes(value.work_kind),'unknown work kind');
  if (value.episode_id !== null) integer(value.episode_id);
}
export function validateOpen(value) {
  keys(value,['schemaVersion','request_id','context','location','startPolicy']);
  check(value.schemaVersion === 1,'unsupported schemaVersion'); id(value.request_id); context(value.context);
  keys(value.location,['uri','type']);
  check(typeof value.location.type === 'string' && value.location.type.length > 0,'location type required');
  check(typeof value.location.uri === 'string' && !/[\u0000-\u001f\u007f]/.test(value.location.uri),'invalid URI');
  const uri = new URL(value.location.uri);
  check(['file:','https:','http:'].includes(uri.protocol) && !uri.username && !uri.password && !uri.hash,'URI scheme/auth rejected');
  check(value.startPolicy === 'from-start','resume is outside v1 scope');
  return value;
}
export function validateCommand(value, { activeSession, allowedActions = actions, duration = null } = {}) {
  keys(value,['schemaVersion','request_id','session_id','action','args']);
  check(value.schemaVersion === 1,'unsupported schemaVersion'); id(value.request_id); id(value.session_id);
  check(value.session_id === activeSession,'stale session');
  check(actions.includes(value.action) && allowedActions.includes(value.action),'unsupported/unauthorized action');
  if (value.action === 'seek') {
    keys(value.args,['position_sec']); nonnegative(value.args.position_sec);
    check(duration === null || value.args.position_sec <= duration,'seek exceeds duration');
  } else if (value.action === 'setVolume') {
    keys(value.args,['volume']); nonnegative(value.args.volume); check(value.args.volume <= 100,'volume exceeds 100');
  } else if (value.action === 'selectTrack') {
    keys(value.args,['track_type','track_id']); check(['audio','sub'].includes(value.args.track_type),'invalid track type');
    if (value.args.track_id === null && value.args.track_type === 'sub') return value;
    integer(value.args.track_id);
  } else keys(value.args,[]);
  return value;
}
export function validateEvent(value) {
  keys(value,['schemaVersion','event_id','session_id','sequence','occurred_at','context','type','payload']);
  check(value.schemaVersion === 1,'unsupported schemaVersion'); id(value.event_id); id(value.session_id); integer(value.sequence); context(value.context);
  check(typeof value.occurred_at === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value.occurred_at) && Number.isFinite(Date.parse(value.occurred_at)), 'UTC timestamp required');
  switch (value.type) {
    case 'started': keys(value.payload,['played_at']); integer(value.payload.played_at); break;
    case 'stateChanged': keys(value.payload,['state']); check(states.includes(value.payload.state),'invalid state'); break;
    case 'progress':
      keys(value.payload,['position_sec','duration_sec']); nonnegative(value.payload.position_sec);
      if (value.payload.duration_sec !== null) nonnegative(value.payload.duration_sec); break;
    case 'ended': keys(value.payload,['reason']); check(value.payload.reason === 'eof','only EOF is ended'); break;
    case 'stopped': keys(value.payload,['reason']); check(['user','replaced','shutdown'].includes(value.payload.reason),'invalid stop reason'); break;
    case 'error':
      keys(value.payload,['code','retryable']); check(typeof value.payload.code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(value.payload.code),'sanitized error code required');
      check(typeof value.payload.retryable === 'boolean','retryable required'); break;
    default: throw new TypeError('unknown event type');
  }
  return value;
}
export function historyProjection(event) {
  validateEvent(event); check(event.type === 'started','only started records history');
  return {work_id:event.context.work_id,media_file_id:event.context.media_file_id,played_at:event.payload.played_at};
}
/** One consumer, one session, contiguous reliable stream. Reconnect uses a new cursor + snapshot. */
export class EventCursor {
  constructor(session, mediaContext, lastSequence = 0) {
    id(session); context(mediaContext); check(Number.isSafeInteger(lastSequence) && lastSequence >= 0,'invalid cursor');
    this.session = session; this.context = {...mediaContext}; this.sequence = lastSequence;
    this.ids = new Map(); this.terminal = false; this.started = false;
  }
  accept(event) {
    validateEvent(event); check(event.session_id === this.session,'stale session');
    check(Object.keys(this.context).every(k => event.context[k] === this.context[k]),'media context changed');
    const canonical = JSON.stringify([event.sequence,event.occurred_at,event.type,event.payload]);
    if (this.ids.has(event.event_id)) {
      check(this.ids.get(event.event_id) === canonical,'event ID reused with different content'); return 'duplicate';
    }
    check(event.sequence === this.sequence + 1,'sequence gap/reorder; resync required');
    check(!this.terminal,'event after terminal');
    if (event.type === 'started') { check(!this.started,'second start in same session'); this.started = true; }
    if (event.type === 'progress') check(this.started,'progress before start');
    this.ids.set(event.event_id,canonical); this.sequence = event.sequence;
    this.terminal = ['ended','stopped','error'].includes(event.type);
    return 'accepted';
  }
}
