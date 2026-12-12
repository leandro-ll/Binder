export const SWIPE_THRESHOLD_PX = 110;
export const VELOCITY_THRESHOLD = 0.5;
export const MAX_ROTATION_DEG = 15;
const ROTATION_DIVISOR = 20;

export function swipeDecision({ dx, vx }) {
  if (dx >= SWIPE_THRESHOLD_PX || vx >= VELOCITY_THRESHOLD) return 'like';
  if (dx <= -SWIPE_THRESHOLD_PX || vx <= -VELOCITY_THRESHOLD) return 'pass';
  return null;
}

export function cardTransform(dx) {
  const rotate = Math.max(-MAX_ROTATION_DEG, Math.min(MAX_ROTATION_DEG, dx / ROTATION_DIVISOR));
  return { x: dx, rotate };
}

export const VELOCITY_WINDOW_MS = 100;

/**
 * Horizontal velocity (px/ms) over the last VELOCITY_WINDOW_MS of pointer samples.
 * samples: [{x, t}] in time order. Returns 0 when there is not enough data.
 */
export function velocityFromSamples(samples, windowMs = VELOCITY_WINDOW_MS) {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  const first = samples.find((s) => last.t - s.t <= windowMs) ?? last;
  const dt = last.t - first.t;
  return dt > 0 ? (last.x - first.x) / dt : 0;
}
