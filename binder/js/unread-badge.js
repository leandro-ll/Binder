import { el, handleError } from './ui.js';

const CHATS_TAB = '.tabbar a[href="chats.html"]';
const TAB_LABEL = 'Chats, unread messages';
const CHANNEL_NAME = 'unread-badge';

/** Idempotently shows or hides the unread dot on a tab. */
export function setTabDot(tab, on) {
  if (!tab) return;
  const existing = tab.querySelector('.unread-dot');
  if (!on) {
    existing?.remove();
    tab.removeAttribute('aria-label');
    return;
  }
  if (!existing) tab.appendChild(el('span', { class: 'unread-dot', attrs: { 'aria-hidden': 'true' } }));
  tab.setAttribute('aria-label', TAB_LABEL);
}

/** Keeps the Chats tab dot in sync with has_unread(); `supabase` is injected so tests need no network. */
export async function startUnreadBadge(supabase) {
  const tab = document.querySelector(CHATS_TAB);
  if (!tab) return;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return;

  let failing = false;
  let channel = null;

  const check = async () => {
    const { data, error } = await supabase.rpc('has_unread');
    if (!error) {
      failing = false;
      const unread = data === true;
      setTabDot(tab, unread);
      document.dispatchEvent(new CustomEvent('unread-changed', { detail: { unread } }));
      return;
    }
    if (failing) return;
    failing = true;
    handleError(error, 'Could not check new messages');
  };

  const subscribe = () => {
    if (channel) return;
    channel = supabase.channel(CHANNEL_NAME)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, check)
      .subscribe();
  };

  const unsubscribe = () => {
    if (!channel) return;
    supabase.removeChannel(channel);
    channel = null;
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
  window.addEventListener('pagehide', unsubscribe);
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    subscribe();
    check();
  });
  subscribe();
  await check();
}
