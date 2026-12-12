import { supabase, IS_MOCK } from '../supabaseClient.js';
import { requireSession } from '../auth-guard.js';
import { el, icon, renderAvatar, handleError, skeleton } from '../ui.js';
import { renderProfileSheet } from '../card.js';
import { renderMessages, showSeen } from '../chat-render.js';
import { validateMessage } from '../lib/validation.js';
import { setFieldError } from '../forms.js';
import { openSheet, closeSheet } from '../motion.js';
import { isNearBottom, mergeMessages, seenMessageId } from '../lib/chat-state.js';
import { playSound, unlockSoundOnGesture } from '../lib/sound.js';

const $ = (id) => document.getElementById(id);
const getPublicUrl = (path) => supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
const MATCH_ID_PATTERN = /^\d+$/;
const HISTORY_LIMIT = 500;

let messages = [];
let ready = false;
const pending = [];
let meId = null;
let matchId = null;
let channel = null;
let otherId = null;
let otherReadId = null;
let markReadFailing = false;

function showNotFound() {
  $('messages').hidden = true;
  $('composer').hidden = true;
  $('chat-info').hidden = true;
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
  const { data, error } = await supabase.from('matches').select('*').eq('match_id', id).maybeSingle();
  if (error) throw error;
  return data ?? null;
}

async function loadHeader(match) {
  const otherId = match.user1_id === meId ? match.user2_id : match.user1_id;
  const { data, error } = await supabase.rpc('get_profile', { p_user: otherId });
  if (error || !data) throw error ?? new Error('profile unavailable');
  $('chat-avatar').replaceChildren(renderAvatar(data, 40, getPublicUrl));
  $('chat-name').textContent = data.full_name;
  const info = $('chat-info');
  info.hidden = false;
  info.addEventListener('click', () => {
    $('profile-body').replaceChildren(renderProfileSheet(data, { getPublicUrl }));
    openSheet($('profile-sheet'), info);
  });
}

/** The latest messages, oldest first. Asks for newest first so a long chat never loses its recent end. */
async function fetchMessages() {
  const { data, error } = await supabase
    .from('messages').select('*').eq('match_id', matchId).order('sent_at', { ascending: false }).limit(HISTORY_LIMIT);
  if (error) throw error;
  return (data ?? []).reverse();
}

async function loadOtherRead() {
  if (IS_MOCK) return; // demo data has no read markers
  const { data, error } = await supabase
    .from('match_reads').select('last_read_message_id').eq('match_id', matchId).eq('user_id', otherId).maybeSingle();
  if (error) {
    handleError(error, 'Could not load read status');
    return;
  }
  if (data) otherReadId = Math.max(otherReadId ?? 0, Number(data.last_read_message_id));
  refreshSeen();
}

/** Moves my read marker to the newest message; only while the page is visible. */
async function markRead() {
  if (document.visibilityState !== 'visible') return;
  const { error } = await supabase.rpc('mark_read', { p_match_id: Number(matchId) });
  if (!error) {
    markReadFailing = false;
    return;
  }
  if (markReadFailing) return;
  markReadFailing = true;
  handleError(error, 'Could not update read status');
}

async function loadHistory() {
  const rows = await fetchMessages();
  $('messages').hidden = false;
  if (rows.length === 0) {
    $('messages').appendChild(el('p', { class: 'text-muted text-small chat-empty', text: 'No messages yet. Say hi!' }));
  }
  appendMessages(rows);
  ready = true;
  appendMessages(pending.splice(0));
  scrollToEnd();
}

/** Catches up on anything missed while not subscribed (merge dedupes by message_id). */
async function syncMissed() {
  try {
    if (appendMessages(await fetchMessages()) > 0) markRead();
  } catch (e) {
    handleError(e, 'Could not refresh messages');
  }
}

function subscribe() {
  if (channel) return;
  channel = supabase.channel(`match-${matchId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `match_id=eq.${matchId}` }, (payload) => {
      if (!ready) {
        pending.push(payload.new);
        return;
      }
      const added = appendMessages([payload.new]);
      if (added > 0 && payload.new.sender_id !== meId) {
        playSound('message');
        markRead();
      }
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'match_reads', filter: `match_id=eq.${matchId}` }, (payload) => {
      if (payload.new?.user_id !== otherId) return;
      otherReadId = Math.max(otherReadId ?? 0, Number(payload.new.last_read_message_id));
      refreshSeen();
    })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED' && ready) syncMissed();
    });
}

function unsubscribe() {
  if (channel) supabase.removeChannel(channel);
  channel = null;
}

function watchLifecycle() {
  globalThis.addEventListener('pagehide', unsubscribe);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') markRead();
  });
  globalThis.addEventListener('pageshow', (event) => {
    if (!event.persisted || !matchId) return;
    subscribe();
    syncMissed();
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
  const { data, error } = await supabase
    .from('messages').insert({ match_id: Number(matchId), sender_id: meId, body: input.value.trim() }).select().single();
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
  $('profile-close').addEventListener('click', () => closeSheet());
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
  otherId = match.user1_id === meId ? match.user2_id : match.user1_id;
  watchLifecycle();
  subscribe();
  await Promise.all([loadHeader(match).catch((e) => handleError(e, 'Could not load this profile')), loadHistory()]);
  await Promise.all([loadOtherRead(), markRead()]);
  await syncMissed();
}

init().catch((e) => {
  handleError(e, 'Could not load this conversation');
  showNotFound();
});
