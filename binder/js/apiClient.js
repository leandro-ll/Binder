/**
 * Lightweight fetch client for Binder's PHP + PostgreSQL JSON API (binder/api/*.php).
 * Every method returns `{ data, error }` using session cookies (`credentials: 'same-origin'`).
 */

const API_BASE = 'api';

function queryString(params) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined && v !== '') qs.set(k, String(v));
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

async function request(endpoint, { method = 'GET', body, formData } = {}) {
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (formData) {
    opts.body = formData;
  } else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`${API_BASE}/${endpoint}`, opts);
  } catch (err) {
    return { data: null, error: { message: err?.message || 'Network error', status: 0 } };
  }

  let payload = null;
  try {
    payload = await res.json();
  } catch {
    return { data: null, error: { message: res.statusText || 'Invalid server response', status: res.status } };
  }

  if (!res.ok || payload?.error) {
    return {
      data: null,
      error: payload?.error ?? { message: res.statusText || 'Request failed', status: res.status },
    };
  }
  return { data: payload.data, error: null };
}

export const avatarUrl = (path) => `uploads/avatars/${path}`;
export const mediaUrl = (path) => `uploads/media/${path}`;

export const api = {
  auth: {
    getSession: () => request('auth.php'),
    login: ({ email, password }) => request('auth.php?action=login', { method: 'POST', body: { email, password } }),
    register: (payload) => request('auth.php?action=register', { method: 'POST', body: payload }),
    logout: () => request('auth.php?action=logout', { method: 'POST' }),
  },

  lookups: {
    campuses: () => request('lookups.php?type=campuses'),
    majors: () => request('lookups.php?type=majors'),
    skills: () => request('lookups.php?type=skills'),
    competitions: (order = 'deadline') => request(`lookups.php${queryString({ type: 'competitions', order })}`),
    myCompetitions: () => request('lookups.php?type=my_competitions'),
  },

  deck: {
    get: ({ campus = null, major = null, skill = null, competition = null, limit = 20 } = {}) =>
      request(`deck.php${queryString({ campus, major, skill, competition, limit })}`),
    swipe: (target, isLike) =>
      request('deck.php?action=swipe', { method: 'POST', body: { target, is_like: isLike } }),
    resetPasses: () => request('deck.php?action=reset-passes', { method: 'POST' }),
  },

  profile: {
    me: () => request('profile.php?mode=me'),
    card: (userId) => request(`profile.php${queryString({ mode: 'card', user_id: userId })}`),
    page: (userId) => request(`profile.php${queryString({ mode: 'page', user_id: userId })}`),
    update: (patch) => request('profile.php?action=update', { method: 'PATCH', body: patch }),
    updateSkills: ({ add = [], remove = [] }) =>
      request('profile.php?action=skills', { method: 'POST', body: { add, remove } }),
    addAchievement: ({ title, year, result }) =>
      request('profile.php?action=achievement-add', { method: 'POST', body: { title, year, result } }),
    updateAchievementPhotos: (achievementId, photoPaths) =>
      request('profile.php?action=achievement-photos', {
        method: 'PATCH',
        body: { achievement_id: achievementId, photo_paths: photoPaths },
      }),
    deleteAchievement: (achievementId) =>
      request(`profile.php${queryString({ action: 'achievement-delete', achievement_id: achievementId })}`, {
        method: 'DELETE',
      }),
    joinCompetition: (competitionId) =>
      request('profile.php?action=competition', { method: 'POST', body: { competition_id: competitionId } }),
    leaveCompetition: (competitionId) =>
      request(`profile.php${queryString({ action: 'competition', competition_id: competitionId })}`, {
        method: 'DELETE',
      }),
  },

  matches: {
    list: () => request('matches.php'),
    get: (matchId) => request(`matches.php${queryString({ match_id: matchId })}`),
    hasUnread: () => request('matches.php?action=has-unread'),
  },

  chat: {
    fetch: (matchId, { afterId = null, limit = 500 } = {}) =>
      request(`chat.php${queryString({ match_id: matchId, after_id: afterId, limit })}`),
    send: (matchId, body) =>
      request('chat.php?action=send', { method: 'POST', body: { match_id: Number(matchId), body } }),
    markRead: (matchId) =>
      request('chat.php?action=mark-read', { method: 'POST', body: { match_id: Number(matchId) } }),
  },

  posts: {
    list: (userId, { beforeId = null, limit = 20 } = {}) =>
      request(`posts.php${queryString({ user_id: userId, before_id: beforeId, limit })}`),
    create: ({ body, photo_path }) => request('posts.php', { method: 'POST', body: { body, photo_path } }),
    update: (postId, { body, photo_path }) =>
      request('posts.php', { method: 'PATCH', body: { post_id: postId, body, photo_path } }),
    remove: (postId) => request(`posts.php${queryString({ post_id: postId })}`, { method: 'DELETE' }),
    like: (postId) => request('posts.php?action=like', { method: 'POST', body: { post_id: postId } }),
    unlike: (postId) => request(`posts.php${queryString({ action: 'like', post_id: postId })}`, { method: 'DELETE' }),
  },

  storage: {
    upload: (bucket, path, file) => {
      const formData = new FormData();
      formData.append('bucket', bucket);
      formData.append('path', path);
      formData.append('file', file);
      return request('upload.php', { method: 'POST', formData });
    },
    remove: (bucket, paths) => request('upload.php', { method: 'DELETE', body: { bucket, paths } }),
    publicUrl: (bucket, path) => `uploads/${bucket}/${path}`,
  },
};
