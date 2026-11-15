import test from 'node:test';
import assert from 'node:assert/strict';
import { addConversation, appendMessage, createInitialState, setCompanion, setSettings, selectConversation, activeConversation } from '../../jarvis/state.js';
import { loadState, saveState, STORAGE_KEY } from '../../jarvis/storage.js';

const clock = () => new Date('2026-11-11T00:00:00.000Z');
const memory = () => { const data = new Map(); return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }; };

test('initial state contains a selectable conversation and Jarvis-owned defaults', () => {
  const state = createInitialState(clock);
  assert.equal(state.version, 1);
  assert.equal(activeConversation(state).title, '新对话');
  assert.deepEqual(state.companion.position, { x: null, y: null });
});

test('messages stay in their conversation and title follows the first user message', () => {
  let state = createInitialState(clock);
  const id = state.activeConversationId;
  state = appendMessage(state, { conversationId: id, role: 'user', content: '帮我找一部安静的电影' }, clock);
  state = appendMessage(state, { conversationId: id, role: 'assistant', content: '本地模拟响应', status: 'complete' }, clock);
  assert.equal(activeConversation(state).title, '帮我找一部安静的电影');
  assert.equal(activeConversation(state).messages.length, 2);
});

test('new conversations and switching preserve history', () => {
  let state = createInitialState(clock);
  const first = state.activeConversationId;
  state = addConversation(state, '第二个对话', clock);
  const second = state.activeConversationId;
  assert.notEqual(first, second);
  state = selectConversation(state, first);
  assert.equal(state.activeConversationId, first);
  assert.equal(state.conversations.length, 2);
});

test('companion and settings actions are serializable', () => {
  let state = createInitialState(clock);
  state = setCompanion(state, { currentState: 'thinking', visible: false, position: { x: 42, y: 84 } });
  state = setSettings(state, { reduceMotion: true, theme: 'dusk' });
  assert.equal(state.companion.currentState, 'thinking');
  assert.equal(state.settings.reduceMotion, true);
});

test('storage restores state and falls back safely on malformed data', () => {
  const store = memory();
  let state = createInitialState(clock);
  state = setSettings(state, { reduceMotion: true });
  assert.equal(saveState(state, store), true);
  assert.equal(loadState(store).settings.reduceMotion, true);
  store.setItem(STORAGE_KEY, '{broken');
  assert.equal(loadState(store).version, 1);
});
