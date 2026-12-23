import { api } from '../apiClient.js';
import { el, icon, setBusy } from '../ui.js';
import { redirectIfLoggedIn } from '../auth-guard.js';
import { setFieldError, setFormError } from '../forms.js';
import { validateRegistration } from '../lib/validation.js';
import { mapAuthError } from '../lib/auth-errors.js';
import { batchLabel } from '../lib/format.js';

const FIRST_BATCH = 2022;
const LAST_BATCH = 2030;
const FIELD_NAMES = ['full_name', 'email', 'password', 'campus_id', 'major_id', 'batch_year', 'availability', 'commitment'];

const byId = (id) => document.getElementById(id);

/* ---------- shared helpers ---------- */

function wirePasswordToggle() {
  const input = byId('password');
  const button = byId('password-toggle');
  const paint = (visible) => {
    input.type = visible ? 'text' : 'password';
    button.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    button.setAttribute('aria-pressed', String(visible));
    button.replaceChildren(icon(visible ? 'eye-off' : 'eye'));
  };
  paint(false);
  button.addEventListener('click', () => paint(input.type === 'password'));
}

function focusFirstInvalid(errors) {
  const name = FIELD_NAMES.find((n) => errors[n]);
  const control = name && byId(name);
  (control?.tagName === 'FIELDSET' ? control.querySelector('input') : control)?.focus();
}

const checkedValue = (form, name) => form.elements[name]?.value ?? '';

/* ---------- register ---------- */

function fillSelect(select, rows, valueKey) {
  const options = rows.map((r) => el('option', { text: r.name, attrs: { value: String(r[valueKey]) } }));
  select.append(...options);
}

function fillBatches(select) {
  for (let year = FIRST_BATCH; year <= LAST_BATCH; year += 1) {
    select.append(el('option', { text: batchLabel(year), attrs: { value: String(year) } }));
  }
}

async function loadLookups() {
  const [campuses, majors] = await Promise.all([
    api.lookups.campuses(),
    api.lookups.majors(),
  ]);
  if (campuses.error || majors.error) throw campuses.error ?? majors.error;
  fillSelect(byId('campus_id'), campuses.data, 'campus_id');
  fillSelect(byId('major_id'), majors.data, 'major_id');
}

function readRegistration(form) {
  const values = {};
  for (const name of FIELD_NAMES) values[name] = checkedValue(form, name);
  values.full_name = values.full_name.trim();
  values.email = values.email.trim();
  return values;
}

async function submitRegistration(form, button) {
  setFormError('');
  const values = readRegistration(form);
  const { valid, errors } = validateRegistration(values);
  for (const name of FIELD_NAMES) setFieldError(name, errors[name] ?? '');
  if (!valid) {
    focusFirstInvalid(errors);
    return;
  }
  setBusy(button, true, 'Creating account…');
  try {
    const { data, error } = await api.auth.register({
      email: values.email,
      password: values.password,
      full_name: values.full_name,
      campus_id: Number(values.campus_id),
      major_id: Number(values.major_id),
      batch_year: Number(values.batch_year),
      availability: values.availability,
      commitment: values.commitment,
    });
    if (error) {
      setFormError(mapAuthError(error));
      setBusy(button, false);
      return;
    }
    if (data?.session) {
      globalThis.location.replace('index.html');
      return;
    }
    globalThis.location.replace('login.html');
  } catch (err) {
    setFormError(mapAuthError(err));
    setBusy(button, false);
  }
}

async function initRegister() {
  const form = byId('register-form');
  fillBatches(byId('batch_year'));
  wirePasswordToggle();
  try {
    await loadLookups();
  } catch {
    setFormError('Could not load campuses and majors. Refresh to try again.');
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitRegistration(form, byId('submit'));
  });
}

/* ---------- login ---------- */

async function submitLogin(form, button) {
  setFormError('');
  const email = checkedValue(form, 'email').trim();
  const password = checkedValue(form, 'password');
  setFieldError('email', email ? '' : 'Enter your email');
  setFieldError('password', password ? '' : 'Enter your password');
  if (!email || !password) return;
  setBusy(button, true, 'Logging in…');
  try {
    const { error } = await api.auth.login({ email, password });
    if (error) {
      setFormError(mapAuthError(error));
      setBusy(button, false);
      return;
    }
    globalThis.location.replace('index.html');
  } catch (err) {
    setFormError(mapAuthError(err));
    setBusy(button, false);
  }
}

function initLogin() {
  const form = byId('login-form');
  wirePasswordToggle();
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitLogin(form, byId('submit'));
  });
}

/* ---------- boot ---------- */

redirectIfLoggedIn().catch(() => {});
if (byId('register-form')) initRegister();
else if (byId('login-form')) initLogin();
