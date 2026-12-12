import { supabase } from '../supabaseClient.js';
import { requireSession } from '../auth-guard.js';
import { el, icon, renderAvatar, handleError, setBusy } from '../ui.js';
import { renderProfileSheet } from '../card.js';
import { getThemePref, setThemePref } from '../lib/theme.js';
import { isSoundOn, setSoundOn, playSound } from '../lib/sound.js';
import { animateThemeChange } from '../motion.js';
import { renderEditForm } from './profile-edit.js';

const LANDING_PAGE = 'landing.html';
const THEME_OPTIONS = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']];

const main = document.getElementById('main');
let photoVersion = Date.now();

/** Public photo URL with a cache-busting version so a fresh upload shows immediately. */
const getPublicUrl = (path) => `${supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl}?v=${photoVersion}`;

async function fetchCandidate(userId) {
  const { data, error } = await supabase.rpc('get_profile', { p_user: userId });
  if (error) throw error;
  return data;
}

function appearanceGroup() {
  const current = getThemePref();
  const radios = THEME_OPTIONS.map(([value, text]) => {
    const input = el('input', { attrs: { type: 'radio', name: 'theme', value } });
    input.checked = value === current;
    input.addEventListener('change', () => {
      animateThemeChange();
      setThemePref(value);
    });
    return el('label', {}, [input, el('span', { text })]);
  });
  return el('fieldset', { class: 'field segmented profile-page__appearance' }, [
    el('legend', { text: 'Appearance' }),
    el('div', { class: 'segmented__row' }, radios),
  ]);
}

function soundGroup() {
  const on = isSoundOn();
  const radios = [[true, 'On'], [false, 'Off']].map(([value, text]) => {
    const input = el('input', { attrs: { type: 'radio', name: 'sound', value: value ? 'on' : 'off' } });
    input.checked = value === on;
    input.addEventListener('change', () => {
      setSoundOn(value);
      playSound('like'); // a preview when switched on; silent when switched off
    });
    return el('label', {}, [input, el('span', { text })]);
  });
  return el('fieldset', { class: 'field segmented profile-page__appearance' }, [
    el('legend', { text: 'Sound effects' }),
    el('div', { class: 'segmented__row' }, radios),
  ]);
}

function logoutButton() {
  const button = el('button', { class: 'btn btn--secondary btn--block', text: 'Log out', attrs: { type: 'button' } }, []);
  button.prepend(icon('log-out'));
  button.addEventListener('click', async () => {
    setBusy(button, true);
    const { error } = await supabase.auth.signOut();
    if (error) {
      setBusy(button, false);
      handleError(error, 'Could not log out');
      return;
    }
    globalThis.location.replace(LANDING_PAGE);
  });
  return button;
}

function showView(ctx, focusEdit = false) {
  const editBtn = el('button', { class: 'btn btn--icon profile-page__edit', attrs: { type: 'button', 'aria-label': 'Edit profile' } }, [icon('pencil')]);
  editBtn.addEventListener('click', () => showEdit(ctx));
  main.replaceChildren(
    el('div', { class: 'profile-page__bar' }, [editBtn]),
    renderProfileSheet(ctx.candidate, { own: true, getPublicUrl }),
    appearanceGroup(),
    soundGroup(),
    logoutButton(),
  );
  if (focusEdit) editBtn.focus();
}

async function showEdit(ctx) {
  try {
    const avatar = renderAvatar(ctx.candidate, 96, getPublicUrl);
    const form = await renderEditForm({ ...ctx, avatar }, async (_saved, photoChanged) => {
      // Always refetch: achievements are written instantly, even if the user cancels.
      if (photoChanged) photoVersion = Date.now();
      try {
        ctx.candidate = await fetchCandidate(ctx.user.id);
      } catch (err) {
        handleError(err, 'Could not reload your profile');
      }
      showView(ctx, true);
    });
    const heading = el('h1', { text: 'Edit profile', attrs: { tabindex: '-1' } });
    main.replaceChildren(el('div', { class: 'profile-page__bar' }, [heading]), form);
    heading.focus();
  } catch (err) {
    handleError(err, 'Could not open the editor');
  }
}

async function init() {
  try {
    const { user } = await requireSession();
    const candidate = await fetchCandidate(user.id);
    showView({ user, candidate });
  } catch (err) {
    main.replaceChildren(el('p', { class: 'field__error', attrs: { role: 'alert' }, text: 'Could not load your profile. Refresh to try again.' }));
    handleError(err, 'Could not load your profile');
  }
}

init();
