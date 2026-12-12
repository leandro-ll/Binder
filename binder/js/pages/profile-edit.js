import { supabase, IS_MOCK } from '../supabaseClient.js';
import { el, icon, setBusy, toast, handleError } from '../ui.js';
import { setFieldError, setFormError } from '../forms.js';
import { validateBio, validatePhoto } from '../lib/validation.js';
import { batchLabel } from '../lib/format.js';
import { diffSkills } from '../lib/skills.js';
import { mediaPath } from '../lib/media.js';
import { normalizeAchievements, addPhotoPath, removePhotoPath, photoControls } from '../lib/achievement-photos.js';

const MAX_BIO = 300;
const FIRST_BATCH = 2015;
const LAST_BATCH = 2035;
const MIN_ACH_YEAR = 2010;
const MAX_ACH_YEAR = 2035;
const PHOTO_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const FIELD_ORDER = ['bio', 'photo', 'campus_id', 'major_id', 'batch_year', 'availability', 'commitment'];

const DEMO_PHOTO_MESSAGE = 'Photos need a real Supabase project';
const getMediaUrl = (path) => supabase.storage.from('media').getPublicUrl(path).data.publicUrl;

const byId = (id) => document.getElementById(id);

function field(name, labelText, control, extra = []) {
  return el('div', { class: 'field' }, [
    el('label', { text: labelText, attrs: { for: name } }),
    control,
    ...extra,
    el('p', { class: 'field__error', attrs: { id: `err-${name}`, hidden: '' } }),
  ]);
}

function select(name, rows, valueKey, current) {
  const options = rows.map((r) => {
    const opt = el('option', { text: r.label ?? r.name, attrs: { value: String(r[valueKey]) } });
    if (String(r[valueKey]) === String(current)) opt.selected = true;
    return opt;
  });
  return el('select', { attrs: { id: name, name, 'aria-describedby': `err-${name}` } }, options);
}

function segmented(name, legend, options, current) {
  const radios = options.map(([value, text]) => {
    const input = el('input', { attrs: { type: 'radio', name, value } });
    if (value === current) input.checked = true;
    return el('label', {}, [input, el('span', { text })]);
  });
  return el('fieldset', { class: 'field segmented', attrs: { id: name, 'aria-describedby': `err-${name}` } }, [
    el('legend', { text: legend }),
    el('div', { class: 'segmented__row' }, radios),
    el('p', { class: 'field__error', attrs: { id: `err-${name}`, hidden: '' } }),
  ]);
}

/* ---------- bio ---------- */

function bioField(profile) {
  const area = el('textarea', { attrs: { id: 'bio', name: 'bio', rows: '4', 'aria-describedby': 'bio-count err-bio' } });
  area.value = profile.bio ?? '';
  const counter = el('p', { class: 'field__help', attrs: { id: 'bio-count' } });
  const paint = () => { counter.textContent = `${area.value.length} / ${MAX_BIO}`; };
  area.addEventListener('input', paint);
  paint();
  return field('bio', 'Bio', area, [counter]);
}

/* ---------- photo ---------- */

function photoField(profile, preview) {
  const input = el('input', { attrs: { id: 'photo', name: 'photo', type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-describedby': 'err-photo' } });
  const holder = el('div', { class: 'photo-picker__preview' }, [preview]);
  let objectUrl = null;
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    const message = file ? validatePhoto(file) : null;
    setFieldError('photo', message ?? '');
    if (!file || message) {
      if (message) input.value = '';
      return;
    }
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    holder.replaceChildren(el('img', { class: 'avatar', attrs: { src: objectUrl, alt: 'New profile photo preview', width: '96', height: '96', style: 'width:96px;height:96px' } }));
  });
  const wrap = el('div', { class: 'field photo-picker' }, [
    el('label', { text: 'Photo', attrs: { for: 'photo' } }),
    holder,
    input,
    el('p', { class: 'field__help', text: 'JPG, PNG or WebP, up to 2 MB.' }),
    el('p', { class: 'field__error', attrs: { id: 'err-photo', hidden: '' } }),
  ]);
  return { wrap, input };
}

/* ---------- skills ---------- */

function skillsField(allSkills, selected) {
  const group = el('div', { class: 'chip-row', attrs: { role: 'group', 'aria-labelledby': 'skills-label' } });
  const paint = (btn, skill) => {
    const on = selected.has(skill.skill_id);
    btn.classList.toggle('chip--selected', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.replaceChildren(...(on ? [icon('check')] : []), el('span', { text: skill.name }));
  };
  for (const skill of allSkills) {
    const btn = el('button', { class: 'chip', attrs: { type: 'button' } });
    btn.addEventListener('click', () => {
      if (selected.has(skill.skill_id)) selected.delete(skill.skill_id);
      else selected.add(skill.skill_id);
      paint(btn, skill);
    });
    paint(btn, skill);
    group.append(btn);
  }
  return el('div', { class: 'field' }, [el('span', { class: 'field__label', text: 'Skills', attrs: { id: 'skills-label' } }), group]);
}

/** Applies the skills diff, updating ctx.originalSkills after each step so a retry only does what is left. */
async function saveSkills(ctx, selected) {
  const userId = ctx.user.id;
  const { toAdd, toRemove } = diffSkills(ctx.originalSkills, selected);
  if (toAdd.length) {
    const { error } = await supabase.from('user_skills').insert(toAdd.map((skill_id) => ({ user_id: userId, skill_id })));
    if (error) throw error;
    ctx.originalSkills = new Set([...ctx.originalSkills, ...toAdd]);
  }
  if (toRemove.length) {
    const { error } = await supabase.from('user_skills').delete().eq('user_id', userId).in('skill_id', toRemove);
    if (error) throw error;
    ctx.originalSkills = new Set([...ctx.originalSkills].filter((id) => !toRemove.includes(id)));
  }
}

/* ---------- achievements ---------- */

function achievementsField(userId, achievements) {
  const list = el('ul', { class: 'achievement-list achievement-list--edit' });
  const items = normalizeAchievements(achievements);
  const busy = new Set();

  const removeFilesQuietly = async (paths) => {
    if (!paths.length) return;
    try { await supabase.storage.from('media').remove(paths); } catch { /* orphan files are accepted */ }
  };

  const replaceItem = (id, next) => {
    const index = items.findIndex((x) => x.achievement_id === id);
    if (index >= 0) items[index] = next;
  };

  async function savePaths(a, paths) {
    const { error } = await supabase.from('achievements').update({ photo_paths: paths })
      .eq('achievement_id', a.achievement_id).eq('user_id', userId);
    return error;
  }

  async function addPicture(a, file) {
    const slot = `ach_photo_${a.achievement_id}`;
    if (IS_MOCK) return setFieldError(slot, DEMO_PHOTO_MESSAGE);
    const message = validatePhoto(file);
    setFieldError(slot, message ?? '');
    if (message || busy.has(a.achievement_id)) return;
    busy.add(a.achievement_id);
    try {
      const path = mediaPath(userId, 'achievements', file);
      const upload = await supabase.storage.from('media').upload(path, file, { contentType: file.type });
      if (upload.error) return handleError(upload.error, 'Could not upload picture');
      const next = { ...a, photo_paths: addPhotoPath(a.photo_paths, path) };
      const error = await savePaths(a, next.photo_paths);
      if (error) {
        await removeFilesQuietly([path]);
        return handleError(error, 'Could not add picture');
      }
      replaceItem(a.achievement_id, next);
      paintList();
    } catch (err) {
      handleError(err, 'Could not add picture');
    } finally {
      busy.delete(a.achievement_id);
    }
  }

  async function removePicture(a, path) {
    if (busy.has(a.achievement_id)) return;
    busy.add(a.achievement_id);
    try {
      const next = { ...a, photo_paths: removePhotoPath(a.photo_paths, path) };
      const error = await savePaths(a, next.photo_paths);
      if (error) return handleError(error, 'Could not remove picture');
      replaceItem(a.achievement_id, next);
      paintList();
      await removeFilesQuietly([path]);
    } finally {
      busy.delete(a.achievement_id);
    }
  }

  const paintList = () => {
    list.replaceChildren(...items.map((a) => {
      const remove = el('button', { class: 'btn btn--icon', attrs: { type: 'button', 'aria-label': `Remove ${a.title}` } }, [icon('trash-2')]);
      remove.addEventListener('click', () => removeAchievement(a, remove));
      const meta = [a.year, a.result].filter(Boolean).join(' · ');
      return el('li', { class: 'achievement achievement--rich' }, [
        icon('trophy'),
        el('div', {}, [el('span', { class: 'achievement__title', text: a.title }), el('span', { class: 'text-muted text-small', text: meta }),
          photoControls(a, { getMediaUrl, onAdd: (file) => addPicture(a, file), onRemove: (path) => removePicture(a, path) }),
        ]),
        remove,
      ]);
    }));
  };

  async function removeAchievement(a, button) {
    button.disabled = true;
    const { error } = await supabase.from('achievements').delete().eq('achievement_id', a.achievement_id).eq('user_id', userId);
    if (error) {
      button.disabled = false;
      handleError(error, 'Could not remove achievement');
      return;
    }
    items.splice(items.findIndex((x) => x.achievement_id === a.achievement_id), 1);
    paintList();
    await removeFilesQuietly(a.photo_paths ?? []);
  }

  const title = el('input', { attrs: { id: 'ach_title', type: 'text', maxlength: '120', 'aria-describedby': 'err-ach_title' } });
  const year = el('input', { attrs: { id: 'ach_year', type: 'number', inputmode: 'numeric', min: String(MIN_ACH_YEAR), max: String(MAX_ACH_YEAR), 'aria-describedby': 'err-ach_year' } });
  const result = el('input', { attrs: { id: 'ach_result', type: 'text', maxlength: '60', placeholder: 'e.g. 1st place' } });
  const addBtn = el('button', { class: 'btn btn--secondary', text: 'Add achievement', attrs: { type: 'button' } });

  async function add() {
    const t = title.value.trim();
    const y = Number(year.value);
    const yearOk = Number.isInteger(y) && y >= MIN_ACH_YEAR && y <= MAX_ACH_YEAR;
    setFieldError('ach_title', t ? '' : 'Enter a title');
    setFieldError('ach_year', yearOk ? '' : `Year must be ${MIN_ACH_YEAR}-${MAX_ACH_YEAR}`);
    if (!t) return title.focus();
    if (!yearOk) return year.focus();
    setBusy(addBtn, true, 'Adding…');
    const { data, error } = await supabase.from('achievements')
      .insert({ user_id: userId, title: t, year: y, result: result.value.trim() || null }).select().single();
    setBusy(addBtn, false);
    if (error) return handleError(error, 'Could not add achievement');
    items.push(data);
    paintList();
    title.value = ''; year.value = ''; result.value = '';
    title.focus();
  }
  addBtn.addEventListener('click', add);
  for (const input of [title, year, result]) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); add(); }
    });
  }
  paintList();
  return el('fieldset', { class: 'field achievements-edit' }, [
    el('legend', { text: 'Achievements (saved instantly)' }),
    list,
    field('ach_title', 'Title', title),
    field('ach_year', 'Year', year),
    field('ach_result', 'Result (optional)', result),
    addBtn,
  ]);
}

/* ---------- save ---------- */

async function uploadPhoto(userId, file) {
  const path = `${userId}/avatar.${PHOTO_EXT[file.type]}`;
  const { error } = await supabase.storage.from('avatars').upload(path, file, { upsert: true, contentType: file.type });
  if (error) throw error;
  return path;
}

function readValues(form) {
  return {
    bio: form.elements.bio.value.trim(),
    campus_id: form.elements.campus_id.value,
    major_id: form.elements.major_id.value,
    batch_year: form.elements.batch_year.value,
    availability: form.elements.availability.value,
    commitment: form.elements.commitment.value,
  };
}

function validateValues(v) {
  const errors = {};
  const bioError = validateBio(v.bio);
  if (bioError) errors.bio = bioError;
  if (!v.campus_id) errors.campus_id = 'Choose your campus';
  if (!v.major_id) errors.major_id = 'Choose your major';
  if (!v.batch_year) errors.batch_year = 'Choose your batch';
  if (!v.availability) errors.availability = 'Choose your availability';
  if (!v.commitment) errors.commitment = 'Choose your commitment';
  return errors;
}

async function saveProfile(ctx, form, photoInput, selectedSkills, button) {
  setFormError('');
  const values = readValues(form);
  const file = photoInput.files?.[0] ?? null;
  const errors = validateValues(values);
  const photoError = file ? validatePhoto(file) : null;
  if (photoError) errors.photo = photoError;
  for (const name of [...FIELD_ORDER]) setFieldError(name, errors[name] ?? '');
  const firstBad = FIELD_ORDER.find((n) => errors[n]);
  if (firstBad) {
    const control = byId(firstBad);
    (control.tagName === 'FIELDSET' ? control.querySelector('input') : control).focus();
    return false;
  }
  setBusy(button, true, 'Saving…');
  let stage = 'your profile';
  try {
    const patch = {
      bio: values.bio,
      campus_id: Number(values.campus_id),
      major_id: Number(values.major_id),
      batch_year: Number(values.batch_year),
      availability: values.availability,
      commitment: values.commitment,
    };
    if (file) patch.photo_path = await uploadPhoto(ctx.user.id, file);
    const { data, error } = await supabase.from('profiles').update(patch).eq('user_id', ctx.user.id).select('user_id');
    if (error) throw error;
    if (!data?.length) throw new Error('Profile not saved');
    ctx.photoChanged = ctx.photoChanged || Boolean(file);
    stage = 'your skills';
    await saveSkills(ctx, selectedSkills);
    return true;
  } catch (err) {
    setBusy(button, false);
    const saved = stage === 'your skills' ? 'Your profile details were saved, but your skills were not. Press Save to retry.' : 'Could not save your profile. Please try again.';
    setFormError(saved);
    handleError(err, saved);
    return false;
  }
}

/* ---------- entry ---------- */

async function loadLookups() {
  const [campuses, majors, skills] = await Promise.all([
    supabase.from('campuses').select('campus_id, name').order('name'),
    supabase.from('majors').select('major_id, name').order('name'),
    supabase.from('skills').select('skill_id, name, category').order('name'),
  ]);
  const failed = campuses.error ?? majors.error ?? skills.error;
  if (failed) throw failed;
  return { campuses: campuses.data, majors: majors.data, skills: skills.data };
}

/**
 * Build the edit form. ctx = { user, candidate, avatar }. onDone(saved) is called on save or cancel.
 */
export async function renderEditForm(ctx, onDone) {
  const lookups = await loadLookups();
  const { candidate: c } = ctx;
  ctx.photoChanged = false;
  ctx.originalSkills = new Set((c.skills ?? []).map((s) => s.skill_id));
  const selectedSkills = new Set(ctx.originalSkills);
  const batches = [];
  for (let y = FIRST_BATCH; y <= LAST_BATCH; y += 1) batches.push({ year: y, label: batchLabel(y) });
  const photo = photoField(c, ctx.avatar);
  const saveBtn = el('button', { class: 'btn btn--primary btn--block', text: 'Save changes', attrs: { type: 'submit', id: 'save' } });
  const cancelBtn = el('button', { class: 'btn btn--secondary btn--block', text: 'Cancel', attrs: { type: 'button' } });
  cancelBtn.addEventListener('click', () => onDone(false, ctx.photoChanged));

  const form = el('form', { class: 'auth__form profile-edit', attrs: { novalidate: '' } }, [
    photo.wrap,
    bioField(c),
    field('campus_id', 'Campus', select('campus_id', lookups.campuses, 'campus_id', c.campus?.campus_id)),
    field('major_id', 'Major', select('major_id', lookups.majors, 'major_id', c.major?.major_id)),
    field('batch_year', 'Batch', select('batch_year', batches, 'year', c.batch_year)),
    segmented('availability', 'Availability', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], c.availability),
    segmented('commitment', 'Commitment', [['for_experience', 'For experience'], ['to_win', 'To win']], c.commitment),
    skillsField(lookups.skills, selectedSkills),
    achievementsField(ctx.user.id, c.achievements ?? []),
    el('p', { class: 'field__error', attrs: { id: 'form-error', role: 'alert', hidden: '' } }),
    saveBtn,
    cancelBtn,
  ]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (await saveProfile(ctx, form, photo.input, selectedSkills, saveBtn)) {
      toast('Profile saved', 'success');
      onDone(true, ctx.photoChanged);
    }
  });
  return form;
}
