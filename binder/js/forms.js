import { el, icon } from './ui.js';

const byId = (id) => document.getElementById(id);

/** Show or clear the error under a field (`#err-<name>`), flagging the control `#<name>`. */
export function setFieldError(name, message) {
  const slot = byId(`err-${name}`);
  const control = byId(name);
  if (!slot) return;
  slot.replaceChildren();
  slot.hidden = !message;
  if (control && control.tagName !== 'FIELDSET') {
    if (message) control.setAttribute('aria-invalid', 'true');
    else control.removeAttribute('aria-invalid');
  }
  if (message) slot.append(icon('x'), el('span', { text: message }));
}

/** Show or clear the form-level error (`#form-error`). */
export function setFormError(message) {
  const slot = byId('form-error');
  slot.replaceChildren();
  slot.hidden = !message;
  if (message) slot.append(icon('x'), el('span', { text: message }));
}
