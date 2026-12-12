import { el, icon, renderAvatar } from './ui.js';
import { photoUrl, initials } from './lib/photo.js';
import { formatTime, dayLabel } from './lib/format.js';

const CHAT_AVATAR_SIZE = 52;
const chatHref = (id) => `chat.html?match=${encodeURIComponent(id)}`;

function tilePhoto(person, getPublicUrl) {
  const url = photoUrl(person.photo_path, getPublicUrl);
  if (url) return el('img', { class: 'match-tile__photo', attrs: { loading: 'lazy', width: '600', height: '800', src: url, alt: '' } });
  return el('span', { class: 'match-tile__photo match-tile__initials', text: initials(person.full_name), attrs: { 'aria-hidden': 'true' } });
}

/** Matches page: everyone you matched with, newest first. People you have not messaged yet are marked. */
export function renderMatchTiles(matches, { getPublicUrl }) {
  return [...matches]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map((match) => el('li', {}, [
      el('a', { class: 'match-tile', attrs: { href: `${chatHref(match.match_id)}&from=matches` } }, [
        tilePhoto(match.other, getPublicUrl),
        match.last_message === null && el('span', { class: 'badge--win match-tile__new', text: 'Say hi' }),
        el('span', { class: 'match-tile__name', text: match.other.full_name }),
      ]),
    ]));
}

function stamp(iso, now) {
  const date = new Date(iso);
  const label = dayLabel(date, now);
  return label === 'Today' ? formatTime(date) : label;
}

/** Chats page: only matches with messages, in the order given (latest activity first). */
export function renderChatRows(matches, { getPublicUrl, meId, now = new Date() }) {
  return matches.filter((match) => match.last_message !== null).map((match) => {
    const last = match.last_message;
    const prefix = last.sender_id === meId ? 'You: ' : '';
    return el('li', {}, [
      el('a', { class: 'chat-row', attrs: { href: chatHref(match.match_id) } }, [
        el('span', { class: 'chat-row__avatar' }, [
          renderAvatar(match.other, CHAT_AVATAR_SIZE, getPublicUrl),
          match.unread && el('span', { class: 'unread-dot', attrs: { 'aria-hidden': 'true' } }),
        ]),
        el('span', { class: 'chat-row__text' }, [
          el('span', { class: 'chat-row__name', text: match.other.full_name }),
          match.unread && el('span', { class: 'sr-only', text: 'unread' }),
          el('span', { class: 'chat-row__last', text: prefix + last.body }),
        ]),
        el('time', { class: 'chat-row__time', text: stamp(last.sent_at, now), attrs: { datetime: last.sent_at } }),
      ]),
    ]);
  });
}

/** `action` is an optional { text, href } button. */
export function renderEmptyState(iconName, title, body, action) {
  return el('div', { class: 'empty-state' }, [
    el('div', { class: 'empty-state__icon' }, [icon(iconName)]),
    el('p', { class: 'empty-state__title', text: title }),
    el('p', { class: 'text-muted', text: body }),
    action && el('a', { class: 'btn btn--primary', text: action.text, attrs: { href: action.href } }),
  ]);
}
