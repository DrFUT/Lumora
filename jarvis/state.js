export const STORAGE_VERSION = 1;
export const COMPANION_STATES = Object.freeze(['idle', 'listening', 'thinking', 'speaking', 'working', 'sleeping']);

let sequence = 0;
function id(prefix) {
  sequence += 1;
  const random = globalThis.crypto?.randomUUID?.();
  return `${prefix}-${random || `${Date.now().toString(36)}-${sequence.toString(36)}`}`;
}

function nowIso(clock = () => new Date()) {
  return clock().toISOString();
}

export function createMessage({ conversationId, role, content, status = 'complete', timestamp } = {}, clock) {
  return { id: id('msg'), conversationId, role, content: String(content ?? ''), timestamp: timestamp || nowIso(clock), status };
}

export function createConversation(title = '新对话', clock) {
  const timestamp = nowIso(clock);
  return { id: id('conversation'), title: title.trim() || '新对话', createdAt: timestamp, updatedAt: timestamp, messages: [] };
}

export function createInitialState(clock) {
  const conversation = createConversation('新对话', clock);
  return {
    version: STORAGE_VERSION,
    activeConversationId: conversation.id,
    conversations: [conversation],
    companion: { currentState: 'idle', visible: true, pinned: true, position: { x: null, y: null } },
    settings: { theme: 'midnight', showStatus: true, reduceMotion: false },
    ui: { panel: 'assistant', draft: '', activity: 'ready' },
  };
}

function clone(value) { return JSON.parse(JSON.stringify(value)); }

export function normalizeState(input, clock) {
  const fallback = createInitialState(clock);
  if (!input || typeof input !== 'object') return fallback;
  const conversations = Array.isArray(input.conversations) ? input.conversations.filter(Boolean).map((raw) => ({
    id: String(raw.id || id('conversation')),
    title: String(raw.title || '新对话').slice(0, 80),
    createdAt: String(raw.createdAt || nowIso(clock)),
    updatedAt: String(raw.updatedAt || raw.createdAt || nowIso(clock)),
    messages: Array.isArray(raw.messages) ? raw.messages.filter(Boolean).map((m) => ({
      id: String(m.id || id('msg')),
      conversationId: String(m.conversationId || raw.id),
      role: m.role === 'user' ? 'user' : 'assistant',
      content: String(m.content || ''),
      timestamp: String(m.timestamp || nowIso(clock)),
      status: ['thinking', 'speaking', 'complete', 'error', 'stopped'].includes(m.status) ? m.status : 'complete',
    })) : [],
  })) : [];
  if (!conversations.length) return fallback;
  const active = conversations.some((c) => c.id === input.activeConversationId) ? input.activeConversationId : conversations[0].id;
  const companion = input.companion && typeof input.companion === 'object' ? input.companion : {};
  const settings = input.settings && typeof input.settings === 'object' ? input.settings : {};
  return {
    version: STORAGE_VERSION,
    activeConversationId: active,
    conversations,
    companion: {
      currentState: COMPANION_STATES.includes(companion.currentState) ? companion.currentState : 'idle',
      visible: companion.visible !== false,
      pinned: companion.pinned !== false,
      position: { x: Number.isFinite(companion.position?.x) ? companion.position.x : null, y: Number.isFinite(companion.position?.y) ? companion.position.y : null },
    },
    settings: { theme: settings.theme === 'dusk' ? 'dusk' : 'midnight', showStatus: settings.showStatus !== false, reduceMotion: settings.reduceMotion === true },
    ui: { panel: ['assistant', 'settings', 'quick'].includes(input.ui?.panel) ? input.ui.panel : 'assistant', draft: String(input.ui?.draft || ''), activity: 'ready' },
  };
}

export function activeConversation(state) { return state.conversations.find((c) => c.id === state.activeConversationId) || state.conversations[0]; }

export function withConversation(state, conversationId, mutate) {
  const next = clone(state);
  const conversation = next.conversations.find((c) => c.id === conversationId);
  if (!conversation) return next;
  mutate(conversation, next);
  conversation.updatedAt = new Date().toISOString();
  return next;
}

export function addConversation(state, title = '新对话', clock) {
  const next = clone(state);
  const conversation = createConversation(title, clock);
  next.conversations.unshift(conversation);
  next.activeConversationId = conversation.id;
  next.ui.panel = 'assistant';
  next.ui.draft = '';
  return next;
}

export function selectConversation(state, conversationId) {
  if (!state.conversations.some((c) => c.id === conversationId)) return state;
  return { ...clone(state), activeConversationId: conversationId, ui: { ...state.ui, panel: 'assistant', draft: '' } };
}

export function appendMessage(state, message, clock) {
  return withConversation(state, message.conversationId, (conversation) => {
    conversation.messages.push({ ...message, id: message.id || id('msg'), timestamp: message.timestamp || nowIso(clock) });
    if (message.role === 'user' && conversation.title === '新对话') conversation.title = String(message.content).trim().slice(0, 34) || '新对话';
  });
}

export function updateMessage(state, conversationId, messageId, patch, clock) {
  return withConversation(state, conversationId, (conversation) => {
    const message = conversation.messages.find((item) => item.id === messageId);
    if (message) Object.assign(message, patch);
  }, clock);
}

export function setCompanion(state, patch) {
  const next = clone(state);
  next.companion = { ...next.companion, ...patch, currentState: COMPANION_STATES.includes(patch.currentState) ? patch.currentState : next.companion.currentState };
  return next;
}

export function setSettings(state, patch) { return { ...clone(state), settings: { ...state.settings, ...patch } }; }

export function setPanel(state, panel) { return { ...clone(state), ui: { ...state.ui, panel } }; }

export function setDraft(state, draft) { return { ...clone(state), ui: { ...state.ui, draft: String(draft) } }; }

export function setActivity(state, activity) { return { ...clone(state), ui: { ...state.ui, activity } }; }
