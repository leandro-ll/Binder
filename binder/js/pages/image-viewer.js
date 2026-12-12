import { el, icon } from '../ui.js';

/** Full-screen picture overlay: close button or Esc closes it and focus returns to the opener. */
export function openImage(src, opener) {
  const close = el('button', { class: 'btn btn--icon image-viewer__close', attrs: { type: 'button', 'aria-label': 'Close picture' } }, [icon('x')]);
  const overlay = el('div', { class: 'image-viewer', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Picture' } }, [
    close,
    el('img', { class: 'image-viewer__img', attrs: { src, alt: '' } }),
  ]);
  const dismiss = () => {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
    if (opener?.isConnected) opener.focus();
  };
  function onKey(event) {
    if (event.key === 'Escape') dismiss();
    else if (event.key === 'Tab') {
      event.preventDefault();
      close.focus();
    }
  }
  close.addEventListener('click', dismiss);
  overlay.addEventListener('click', (event) => { if (event.target === overlay) dismiss(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
  close.focus();
}
