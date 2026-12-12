import test from 'node:test';
import assert from 'node:assert/strict';
import { SWIPE_THRESHOLD_PX, VELOCITY_THRESHOLD, MAX_ROTATION_DEG, swipeDecision, cardTransform } from '../../binder/js/lib/gesture.js';

test('constants', () => {
  assert.equal(SWIPE_THRESHOLD_PX, 110);
  assert.equal(VELOCITY_THRESHOLD, 0.5);
  assert.equal(MAX_ROTATION_DEG, 15);
});
test('swipeDecision', () => {
  assert.equal(swipeDecision({ dx: 120, vx: 0 }), 'like');
  assert.equal(swipeDecision({ dx: -40, vx: -0.8 }), 'pass');
  assert.equal(swipeDecision({ dx: 50, vx: 0.1 }), null);
  assert.equal(swipeDecision({ dx: -120, vx: 0 }), 'pass');
  assert.equal(swipeDecision({ dx: 40, vx: 0.8 }), 'like');
});
test('cardTransform', () => {
  assert.equal(cardTransform(400).rotate, 15);
  assert.equal(cardTransform(-100).rotate, -5);
  assert.equal(cardTransform(-400).rotate, -15);
  assert.equal(cardTransform(40).x, 40);
});

import { velocityFromSamples } from '../../binder/js/lib/gesture.js';

test('velocityFromSamples uses only the last 100ms', () => {
  const samples = [{ x: 0, t: 0 }, { x: 10, t: 200 }, { x: 60, t: 250 }, { x: 110, t: 300 }];
  assert.equal(velocityFromSamples(samples), (110 - 10) / 100);
});
test('velocityFromSamples is signed and handles sparse data', () => {
  assert.equal(velocityFromSamples([]), 0);
  assert.equal(velocityFromSamples([{ x: 5, t: 1 }]), 0);
  assert.equal(velocityFromSamples([{ x: 0, t: 0 }, { x: -50, t: 50 }]), -1);
  assert.equal(velocityFromSamples([{ x: 0, t: 5 }, { x: 9, t: 5 }]), 0);
});
