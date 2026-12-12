import { el } from './ui.js';
import { formatTime, dayLabel } from './lib/format.js';

const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** One bubble: body as text, time caption underneath. */
export function renderMessage(message, meId) {
  const own = message.sender_id === meId;
  return el('div', {
    class: own ? 'bubble--own' : 'bubble--theirs',
    attrs: { 'data-message-id': String(message.message_id) },
  }, [
    el('p', { class: 'bubble__body', text: message.body }),
    el('time', { class: 'bubble__time', text: formatTime(new Date(message.sent_at)), attrs: { datetime: message.sent_at } }),
  ]);
}

export function daySeparator(date, now) {
  return el('div', { class: 'day-sep', text: dayLabel(date, now), attrs: { role: 'separator' } });
}

/**
 * Renders a chronological message list with a day separator whenever the day changes.
 * `lastDay` lets a caller appending live messages continue an existing list.
 */
export function renderMessages(list, meId, now, lastDay = null) {
  const frag = document.createDocumentFragment();
  let prev = lastDay;
  for (const message of list) {
    const sent = new Date(message.sent_at);
    if (!prev || !sameDay(prev, sent)) frag.appendChild(daySeparator(sent, now));
    frag.appendChild(renderMessage(message, meId));
    prev = sent;
  }
  return frag;
}

/** Shows "Seen" under one bubble, removing it from any other. A null id just clears it. */
export function showSeen(list, messageId) {
  list.querySelectorAll('.bubble__seen').forEach((node) => node.remove());
  if (messageId == null) return;
  list.querySelector(`[data-message-id="${messageId}"]`)?.appendChild(el('span', { class: 'bubble__seen', text: 'Seen' }));
}
