import { supabase } from '../supabaseClient.js';
import { requireSession } from '../auth-guard.js';
import { el, handleError, skeleton } from '../ui.js';
import { renderMatchTiles, renderChatRows, renderEmptyState } from '../match-render.js';

const LOAD_ERROR = 'Could not load your matches';
const GO_DISCOVER = { text: 'Go to Discover', href: 'index.html' };
const GO_MATCHES = { text: 'See your matches', href: 'matches.html' };

const content = document.getElementById('content');
const getPublicUrl = (path) => supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;

const noMatches = () => renderEmptyState('heart', 'No matches yet. Keep swiping!', 'When someone likes you back, you can start chatting.', GO_DISCOVER);

// matches.html and chats.html share this script; <main data-view> says which list to show.
const VIEWS = {
  matches: (matches) => el('ul', { class: 'match-grid' }, renderMatchTiles(matches, { getPublicUrl })),
  chats: (matches, meId) => {
    const rows = renderChatRows(matches, { getPublicUrl, meId });
    if (rows.length) return el('ul', {}, rows);
    return renderEmptyState('message-circle', 'No chats yet', 'Say hi to one of your matches to start a conversation.', GO_MATCHES);
  },
};

let user = null;
let generation = 0;

/** Fetches and renders the list. Safe to call repeatedly: the newest call wins, DOM is replaced not appended. */
async function load() {
  const mine = ++generation;
  const firstRender = content.childElementCount === 0 || content.querySelector('.skeleton') !== null;
  if (firstRender) content.replaceChildren(skeleton());
  const { data, error } = await supabase.rpc('get_my_matches');
  if (mine !== generation) return;
  if (error) {
    if (firstRender) content.replaceChildren(renderEmptyState('info', LOAD_ERROR, 'Check your connection and reload.'));
    handleError(error, LOAD_ERROR);
    return;
  }
  const matches = data ?? [];
  const view = VIEWS[document.getElementById('main').dataset.view];
  content.replaceChildren(matches.length ? view(matches, user.id) : noMatches());
}

const reload = () => load().catch((e) => handleError(e, LOAD_ERROR));

async function init() {
  ({ user } = await requireSession());
  // Listeners are added once, here, so reloads never stack them.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') reload();
  });
  globalThis.addEventListener('pageshow', (event) => {
    if (event.persisted) reload();
  });
  document.addEventListener('unread-changed', reload);
  await load();
}

init().catch((e) => handleError(e, LOAD_ERROR));
