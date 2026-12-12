export const REFILL_AT = 3;

export function createDeck(candidates) {
  let queue = [...candidates];
  const seen = new Set(queue.map((c) => c.user_id));
  let locked = false;

  return {
    current: () => queue[0] ?? null,
    advance() {
      queue = queue.slice(1);
      return queue[0] ?? null;
    },
    restore(candidate) {
      queue = [candidate, ...queue];
      seen.add(candidate.user_id);
    },
    add(list) {
      const fresh = list.filter((c) => !seen.has(c.user_id));
      fresh.forEach((c) => seen.add(c.user_id));
      queue = [...queue, ...fresh];
    },
    needsRefill: () => queue.length <= REFILL_AT,
    isEmpty: () => queue.length === 0,
    lock() {
      if (locked) return false;
      locked = true;
      return true;
    },
    unlock() {
      locked = false;
    },
  };
}
