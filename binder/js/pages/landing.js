import { icon } from '../ui.js';
import { redirectIfLoggedIn } from '../auth-guard.js';
import { animateThemeChange } from '../motion.js';
import { setThemePref } from '../lib/theme.js';

const root = document.documentElement;

function paintToggle(button) {
  const dark = root.dataset.theme === 'dark';
  button.replaceChildren(icon(dark ? 'sun' : 'moon'));
}

const toggle = document.getElementById('theme-toggle');
paintToggle(toggle);
toggle.addEventListener('click', () => {
  animateThemeChange();
  setThemePref(root.dataset.theme === 'dark' ? 'light' : 'dark');
  paintToggle(toggle);
});

redirectIfLoggedIn().catch(() => {});
