import { supabase } from '../supabaseClient.js';
import { el, icon, handleError, setBusy } from '../ui.js';
import { getThemePref, setThemePref } from '../lib/theme.js';
import { isSoundOn, setSoundOn, playSound } from '../lib/sound.js';
import { animateThemeChange, openSheet, closeSheet } from '../motion.js';

const LANDING_PAGE = 'landing.html';
const THEME_OPTIONS = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']];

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

/** Show appearance, sound and log out in the settings sheet declared in profile.html. */
export function openSettings(opener) {
  const sheet = document.getElementById('settings-sheet');
  const body = document.getElementById('settings-body');
  const close = document.getElementById('settings-close');
  body.replaceChildren(appearanceGroup(), soundGroup(), logoutButton());
  close.onclick = () => closeSheet(sheet);
  openSheet(sheet, opener);
}
