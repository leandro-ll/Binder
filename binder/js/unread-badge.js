import { el, handleError } from './ui.js';

const CHATS_TAB = '.tabbar a[href="chats.html"]';
const TAB_LABEL = 'Chats, unread messages';
const POLL_MS = 10_000;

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

/** Keeps the Chats tab dot in sync with matches.hasUnread() via polling; `client` is injected so tests need no network. */
export async function startUnreadBadge(client, { pollMs = POLL_MS } = {}) {
  const tab = document.querySelector(CHATS_TAB);
  if (!tab) return;
  const { data } = await client.auth.getSession();
  if (!data?.session) return;

  let failing = false;
  let timer = null;

  const check = async () => {
    const { data: hasUnread, error } = await client.matches.hasUnread();
    if (!error) {
      failing = false;
      const unread = hasUnread === true;
      setTabDot(tab, unread);
      document.dispatchEvent(new CustomEvent('unread-changed', { detail: { unread } }));
      return;
    }
    if (failing) return;
    failing = true;
    handleError(error, 'Could not check new messages');
  };

  const startPolling = () => {
    if (timer !== null || pollMs <= 0) return;
    timer = setInterval(() => {
      if (document.visibilityState === 'visible') check();
    }, pollMs);
  };

  const stopPolling = () => {
    if (timer === null) return;
    clearInterval(timer);
    timer = null;
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
  window.addEventListener('pagehide', stopPolling);
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    startPolling();
    check();
  });
  startPolling();
  await check();
}
