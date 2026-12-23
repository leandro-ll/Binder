import { api, avatarUrl } from '../apiClient.js';
import { requireSession } from '../auth-guard.js';
import { el, icon, renderAvatar, handleError, skeleton } from '../ui.js';
import { renderMessages, showSeen } from '../chat-render.js';
import { validateMessage } from '../lib/validation.js';
import { setFieldError } from '../forms.js';
import { profileHref } from '../lib/profile-url.js';
import { isNearBottom, mergeMessages, seenMessageId } from '../lib/chat-state.js';
import { playSound, unlockSoundOnGesture } from '../lib/sound.js';

const $ = (id) => document.getElementById(id);
const getPublicUrl = avatarUrl;
const MATCH_ID_PATTERN = /^\d+$/;
const HISTORY_LIMIT = 500;
const POLL_MS = 2500;

let messages = [];
let meId = null;
let matchId = null;
let otherReadId = null;
let markReadFailing = false;
let pollTimer = null;
let polling = false;

function showNotFound() {
  $('messages').hidden = true;
  $('composer').hidden = true;
  $('chat-profile').removeAttribute('href');
  $('chat-name').textContent = 'Chat';
  const state = $('state');
  state.hidden = false;
  state.replaceChildren(el('div', { class: 'empty-state' }, [
    el('div', { class: 'empty-state__icon' }, [icon('message-circle')]),
    el('p', { class: 'empty-state__title', text: 'Conversation not found' }),
    el('p', { class: 'text-muted', text: 'It may not exist, or it is not yours.' }),
    el('a', { class: 'btn btn--primary', text: 'Back to chats', attrs: { href: 'chats.html' } }),
  ]));
}

function refreshSeen() {
  showSeen($('messages'), seenMessageId(messages, meId, otherReadId));
}

function scrollToEnd() {
  const list = $('messages');
  list.scrollTop = list.scrollHeight;
}

/** Merges rows into the list; appends when ordered, re-renders when an older message slipped in. */
function appendMessages(rows) {
  const { merged, added, appendOnly } = mergeMessages(messages, rows);
  if (added.length === 0) return 0;
  const list = $('messages');
  const follow = isNearBottom(list) || added.some((m) => m.sender_id === meId);
  const prev = messages[messages.length - 1];
  messages = merged;
  list.querySelector('.chat-empty')?.remove();
  if (appendOnly) {
    list.appendChild(renderMessages(added, meId, new Date(), prev ? new Date(prev.sent_at) : null));
  } else {
    list.replaceChildren(renderMessages(messages, meId, new Date()));
  }
  refreshSeen();
  if (follow) scrollToEnd();
  return added.length;
}

async function loadMatch(id) {
  if (!MATCH_ID_PATTERN.test(id ?? '')) return null;
  const { data, error } = await api.matches.get(id);
  if (error) throw error;
  return data ?? null;
}

async function loadHeader(match) {
  const otherId = match.user1_id === meId ? match.user2_id : match.user1_id;
  const { data, error } = await api.profile.card(otherId);
  if (error || !data) throw error ?? new Error('profile unavailable');
  $('chat-avatar').replaceChildren(renderAvatar(data, 40, getPublicUrl));
  $('chat-name').textContent = data.full_name;
  $('chat-profile').href = profileHref(otherId);
}

/** Moves my read marker to the newest message; only while the page is visible. */
async function markRead() {
  if (document.visibilityState !== 'visible') return;
  const { error } = await api.chat.markRead(matchId);
  if (!error) {
    markReadFailing = false;
    return;
  }
  if (markReadFailing) return;
  markReadFailing = true;
  handleError(error, 'Could not update read status');
}

function applyOtherRead(id) {
  if (id == null) return;
  const next = Math.max(otherReadId ?? 0, Number(id));
  if (next !== otherReadId) {
    otherReadId = next;
    refreshSeen();
  }
}

async function loadHistory() {
  const { data, error } = await api.chat.fetch(matchId, { limit: HISTORY_LIMIT });
  if (error) throw error;
  const rows = data?.messages ?? [];
  $('messages').hidden = false;
  if (rows.length === 0) {
    $('messages').appendChild(el('p', { class: 'text-muted text-small chat-empty', text: 'No messages yet. Say hi!' }));
  }
  appendMessages(rows);
  applyOtherRead(data?.other_read_id);
  scrollToEnd();
}

/** Polls for messages newer than the last seen id plus the other person's read marker. */
async function pollUpdates() {
  if (polling || document.visibilityState !== 'visible') return;
  polling = true;
  try {
    const lastId = messages.length ? Number(messages[messages.length - 1].message_id) : null;
    const { data, error } = await api.chat.fetch(matchId, { afterId: lastId, limit: HISTORY_LIMIT });
    if (error) return;
    const rows = data?.messages ?? [];
    const added = appendMessages(rows);
    applyOtherRead(data?.other_read_id);
    if (added > 0) {
      if (rows.some((m) => m.sender_id !== meId)) playSound('message');
      markRead();
    }
  } finally {
    polling = false;
  }
}

function startPolling() {
  if (pollTimer !== null) return;
  pollTimer = setInterval(pollUpdates, POLL_MS);
}

function stopPolling() {
  if (pollTimer === null) return;
  clearInterval(pollTimer);
  pollTimer = null;
}

function watchLifecycle() {
  globalThis.addEventListener('pagehide', stopPolling);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      pollUpdates();
      markRead();
    }
  });
  globalThis.addEventListener('pageshow', (event) => {
    if (!event.persisted || !matchId) return;
    startPolling();
    pollUpdates();
  });
}

async function onSend(event) {
  event.preventDefault();
  const input = $('message');
  const problem = validateMessage(input.value);
  setFieldError('message', problem);
  if (problem) {
    input.focus();
    return;
  }
  const button = $('send');
  button.disabled = true;
  const { data, error } = await api.chat.send(matchId, input.value.trim());
  button.disabled = false;
  input.focus();
  if (error) {
    handleError(error, 'Could not send your message');
    return;
  }
  input.value = '';
  if (data) appendMessages([data]);
}

function wireStaticUi() {
  unlockSoundOnGesture();
  $('composer').addEventListener('submit', onSend);
  $('message').addEventListener('input', () => setFieldError('message', null));
}

async function init() {
  const { user } = await requireSession();
  meId = user.id;
  const params = new URLSearchParams(globalThis.location.search);
  matchId = params.get('match');
  if (params.get('from') === 'matches') {
    $('chat-back').href = 'matches.html';
    $('chat-back').setAttribute('aria-label', 'Back to matches');
  }
  wireStaticUi();
  $('state').replaceChildren(skeleton());
  $('state').hidden = false;
  const match = await loadMatch(matchId);
  if (!match) {
    showNotFound();
    return;
  }
  $('state').replaceChildren();
  $('state').hidden = true;
  $('composer').hidden = false;
  matchId = String(match.match_id);
  watchLifecycle();
  await Promise.all([loadHeader(match).catch((e) => handleError(e, 'Could not load this profile')), loadHistory()]);
  await markRead();
  startPolling();
}

init().catch((e) => {
  handleError(e, 'Could not load this conversation');
  showNotFound();
});
