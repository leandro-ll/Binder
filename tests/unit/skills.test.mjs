import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffSkills } from '../../binder/js/lib/skills.js';

test('diffSkills returns additions and removals', () => {
  assert.deepEqual(diffSkills(new Set([1, 2]), new Set([2, 3])), { toAdd: [3], toRemove: [1] });
});

test('diffSkills is empty once originals match selection (retry after partial save)', () => {
  assert.deepEqual(diffSkills(new Set([2, 3]), new Set([2, 3])), { toAdd: [], toRemove: [] });
});
