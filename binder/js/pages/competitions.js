import { supabase } from '../supabaseClient.js';
import { requireSession } from '../auth-guard.js';
import { el, icon, toast, handleError, skeleton } from '../ui.js';
import { competitionDates, teamSizeLabel, categoryLabel } from '../lib/format.js';

const DUPLICATE_KEY = '23505';
const $ = (id) => document.getElementById(id);
const inFlight = new Set();

function setPressed(button, pressed) {
  button.setAttribute('aria-pressed', String(pressed));
  button.classList.toggle('chip--selected', pressed);
  button.replaceChildren(...(pressed ? [icon('check')] : []), document.createTextNode('Aiming for this'));
}

async function persist(userId, competitionId, wantAimed) {
  if (wantAimed) {
    const { error } = await supabase.from('user_competitions').insert({ user_id: userId, competition_id: competitionId });
    return error && error.code !== DUPLICATE_KEY ? error : null;
  }
  const { error } = await supabase.from('user_competitions').delete()
    .eq('user_id', userId).eq('competition_id', competitionId);
  return error ?? null;
}

async function toggle(button, userId, competitionId) {
  if (inFlight.has(competitionId)) return;
  inFlight.add(competitionId);
  const wasAimed = button.getAttribute('aria-pressed') === 'true';
  setPressed(button, !wasAimed);
  button.setAttribute('aria-busy', 'true');
  try {
    const error = await persist(userId, competitionId, !wasAimed);
    if (error) throw error;
  } catch (error) {
    setPressed(button, wasAimed);
    if (error?.code || error?.status) handleError(error, 'Could not update. Please try again.');
    else toast('Could not update. Please try again.', 'error');
  } finally {
    inFlight.delete(competitionId);
    button.removeAttribute('aria-busy');
  }
}

function card(comp, aimed, userId) {
  const toggleBtn = el('button', {
    class: 'chip aim-toggle',
    attrs: { type: 'button', 'aria-pressed': 'false' },
    on: { click: () => toggle(toggleBtn, userId, comp.competition_id) },
  });
  setPressed(toggleBtn, aimed);
  const dates = competitionDates(comp.registration_deadline, comp.event_date);
  const team = teamSizeLabel(comp.max_team_size);
  const meta = (name, text) => (text ? el('p', { class: 'comp-card__meta' }, [icon(name), el('span', { text })]) : null);
  return el('li', {}, [
    el('article', { class: 'comp-card' }, [
      el('span', { class: 'chip', text: categoryLabel(comp.category) }),
      el('h2', { class: 'comp-card__name', text: comp.name }),
      comp.organizer ? el('p', { class: 'text-muted', text: comp.organizer }) : null,
      meta('calendar', dates),
      meta('user', team),
      el('div', { class: 'comp-card__actions' }, [
        toggleBtn,
        el('a', {
          class: 'comp-card__find', text: 'Find partners →',
          attrs: { href: `index.html?competition=${encodeURIComponent(comp.competition_id)}`, 'aria-label': `Find partners for ${comp.name}` },
        }),
      ]),
    ]),
  ]);
}

function emptyState(title, body) {
  return el('li', {}, [el('div', { class: 'empty-state' }, [
    el('div', { class: 'empty-state__icon' }, [icon('trophy')]),
    el('p', { class: 'empty-state__title', text: title }),
    el('p', { class: 'text-muted', text: body }),
  ])]);
}

async function init() {
  const { user } = await requireSession();
  const list = $('comp-list');
  list.replaceChildren(el('li', {}, [skeleton()]));
  const [comps, mine] = await Promise.all([
    supabase.from('competitions').select('*').order('registration_deadline', { ascending: true }),
    supabase.from('user_competitions').select('competition_id').eq('user_id', user.id),
  ]);
  const error = comps.error ?? mine.error;
  if (error) {
    list.replaceChildren(emptyState('Could not load competitions', 'Check your connection and reload.'));
    handleError(error, 'Could not load competitions');
    return;
  }
  const aimed = new Set((mine.data ?? []).map((r) => r.competition_id));
  const rows = comps.data ?? [];
  list.replaceChildren(...(rows.length
    ? rows.map((c) => card(c, aimed.has(c.competition_id), user.id))
    : [emptyState('No competitions yet', 'Check back soon.')]));
}

init().catch((e) => handleError(e, 'Could not load competitions'));
