// Short UI sounds synthesized with the Web Audio API (no audio files to download).
export const SOUND_KEY = 'bm-sound';

const ATTACK_S = 0.008;
const SILENCE = 0.0001; // exponential ramps cannot reach 0
const RESUME_WAIT_MS = 150;

// Notes: freq -> optional glide `to` (Hz), start offset `at` and `duration` (seconds), peak `gain` (0-1).
export const SOUNDS = {
  like: [
    { type: 'triangle', freq: 523.25, to: 783.99, at: 0, duration: 0.16, gain: 0.16 },
  ],
  pass: [
    { type: 'sine', freq: 330, to: 175, at: 0, duration: 0.15, gain: 0.16 },
  ],
  match: [
    { type: 'triangle', freq: 523.25, at: 0, duration: 0.3, gain: 0.14 },
    { type: 'triangle', freq: 659.25, at: 0.1, duration: 0.3, gain: 0.14 },
    { type: 'triangle', freq: 783.99, at: 0.2, duration: 0.35, gain: 0.14 },
    { type: 'triangle', freq: 1046.5, at: 0.32, duration: 0.8, gain: 0.16 },
    { type: 'sine', freq: 1567.98, at: 0.36, duration: 0.7, gain: 0.06 },
  ],
  message: [
    { type: 'sine', freq: 880, at: 0, duration: 0.1, gain: 0.12 },
    { type: 'sine', freq: 1174.66, at: 0.08, duration: 0.18, gain: 0.12 },
  ],
};

export function isSoundOn(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSoundOn(on, storage = globalThis.localStorage) {
  try {
    storage?.setItem(SOUND_KEY, on ? 'on' : 'off');
  } catch {
    // storage unavailable (private mode); the default stays in effect
  }
}

let sharedContext = null;

function defaultContext() {
  const AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!AudioContextClass) return null;
  sharedContext ??= new AudioContextClass();
  return sharedContext;
}

export function scheduleSound(ctx, notes) {
  for (const { type, freq, to, at, duration, gain } of notes) {
    const start = ctx.currentTime + at;
    const end = start + duration;
    const osc = ctx.createOscillator();
    const volume = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, end);
    volume.gain.setValueAtTime(SILENCE, start);
    volume.gain.linearRampToValueAtTime(gain, start + ATTACK_S);
    volume.gain.exponentialRampToValueAtTime(SILENCE, end);
    osc.connect(volume);
    volume.connect(ctx.destination);
    osc.start(start);
    osc.stop(end);
  }
}

/** Browsers block audio until the user interacts; gives resume() a moment, then gives up. */
async function ensureRunning(ctx) {
  if (ctx.state === 'running') return true;
  await Promise.race([ctx.resume(), new Promise((resolve) => setTimeout(resolve, RESUME_WAIT_MS))]);
  return ctx.state === 'running';
}

/** Plays a sound by name. Sound is decoration: resolves false instead of throwing when it cannot play. */
export async function playSound(name, { storage = globalThis.localStorage, getContext = defaultContext } = {}) {
  if (!isSoundOn(storage)) return false;
  try {
    const ctx = getContext();
    if (!ctx || !(await ensureRunning(ctx))) return false;
    scheduleSound(ctx, SOUNDS[name]);
    return true;
  } catch (error) {
    console.warn(`Could not play the "${name}" sound`, error);
    return false;
  }
}

const UNLOCK_EVENTS = ['pointerup', 'keydown'];

/**
 * For pages whose sounds are not triggered by the user (an incoming message): Safari only lets
 * audio start from inside a gesture, so resume the context on the first tap or key press.
 */
export function unlockSoundOnGesture({ target = globalThis, getContext = defaultContext } = {}) {
  const unlock = async () => {
    UNLOCK_EVENTS.forEach((type) => target.removeEventListener(type, unlock));
    try {
      await getContext()?.resume();
    } catch (error) {
      console.warn('Could not unlock audio', error);
    }
  };
  UNLOCK_EVENTS.forEach((type) => target.addEventListener(type, unlock));
}
