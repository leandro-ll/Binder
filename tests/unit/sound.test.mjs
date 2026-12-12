import test from 'node:test';
import assert from 'node:assert/strict';
import { SOUND_KEY, SOUNDS, isSoundOn, setSoundOn, scheduleSound, playSound, unlockSoundOnGesture } from '../../binder/js/lib/sound.js';

const fakeStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), m };
};

function fakeContext() {
  const started = [];
  const param = () => ({ setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  return {
    currentTime: 10,
    state: 'running',
    destination: {},
    started,
    createGain: () => ({ gain: param(), connect: (next) => next }),
    createOscillator: () => {
      const osc = { frequency: param(), connect: (next) => next, start: (at) => started.push({ at, type: osc.type }), stop: (at) => { started.at(-1).end = at; } };
      return osc;
    },
  };
}

test('sound is on by default and the choice is stored', () => {
  const storage = fakeStorage();
  assert.equal(isSoundOn(storage), true);
  setSoundOn(false, storage);
  assert.equal(storage.m.get(SOUND_KEY), 'off');
  assert.equal(isSoundOn(storage), false);
  setSoundOn(true, storage);
  assert.equal(isSoundOn(storage), true);
});

test('blocked storage falls back to on without throwing', () => {
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(isSoundOn(blocked), true);
  assert.doesNotThrow(() => setSoundOn(false, blocked));
});

test('scheduleSound starts and stops one oscillator per note, from the current time', () => {
  const ctx = fakeContext();
  scheduleSound(ctx, SOUNDS.match);
  assert.equal(ctx.started.length, SOUNDS.match.length);
  for (const note of ctx.started) {
    assert.ok(note.at >= ctx.currentTime);
    assert.ok(note.end > note.at);
  }
});

test('every sound is short', () => {
  for (const name of ['like', 'pass', 'match', 'message']) {
    const length = Math.max(...SOUNDS[name].map((n) => n.at + n.duration));
    assert.ok(length <= (name === 'match' ? 1.2 : 0.3), `${name} lasts ${length}s`);
  }
});

test('playSound stays silent when sound is off and never throws without audio support', async () => {
  const ctx = fakeContext();
  assert.equal(await playSound('like', { storage: fakeStorage({ [SOUND_KEY]: 'off' }), getContext: () => ctx }), false);
  assert.equal(ctx.started.length, 0);
  assert.equal(await playSound('like', { storage: fakeStorage(), getContext: () => null }), false);
  assert.equal(await playSound('like', { storage: fakeStorage(), getContext: () => { throw new Error('no audio'); } }), false);
  assert.equal(await playSound('like', { storage: fakeStorage(), getContext: () => ctx }), true);
  assert.equal(ctx.started.length, SOUNDS.like.length);
});

test('playSound skips the sound when the browser keeps audio blocked', async () => {
  const ctx = { ...fakeContext(), state: 'suspended', resume: () => new Promise(() => {}) };
  assert.equal(await playSound('message', { storage: fakeStorage(), getContext: () => ctx }), false);
  assert.equal(ctx.started.length, 0);
});

test('unlockSoundOnGesture resumes audio on the first gesture only', () => {
  const target = new EventTarget();
  let resumed = 0;
  const ctx = { ...fakeContext(), state: 'suspended', resume: async () => { resumed += 1; } };
  unlockSoundOnGesture({ target, getContext: () => ctx });
  assert.equal(resumed, 0);
  target.dispatchEvent(new Event('pointerup'));
  target.dispatchEvent(new Event('keydown'));
  assert.equal(resumed, 1);
});

test('unlockSoundOnGesture survives missing audio support', () => {
  const target = new EventTarget();
  unlockSoundOnGesture({ target, getContext: () => null });
  assert.doesNotThrow(() => target.dispatchEvent(new Event('keydown')));
});
