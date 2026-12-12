// New post page: the composer on its own screen. After publishing, go to your profile,
// where the post shows at the top of your posts.
import { supabase, IS_MOCK } from '../supabaseClient.js';
import { requireSession } from '../auth-guard.js';
import { el, handleError } from '../ui.js';
import { mountComposer } from './profile-posts.js';

const PROFILE_PAGE = 'profile.html';

async function init() {
  const container = document.getElementById('composer');
  try {
    const { user } = await requireSession();
    const form = mountComposer({
      supabase,
      user,
      isMock: IS_MOCK,
      container,
      // replace(): Back from the profile shouldn't return to an emptied composer.
      onPosted: () => globalThis.location.replace(PROFILE_PAGE),
    });
    form.querySelector('textarea')?.focus();
  } catch (err) {
    container.replaceChildren(el('p', { class: 'field__error', attrs: { role: 'alert' }, text: 'Could not open the post box. Refresh to try again.' }));
    handleError(err, 'Could not open the post box');
  }
}

init();
