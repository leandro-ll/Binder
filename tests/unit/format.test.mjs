import test from 'node:test';
import assert from 'node:assert/strict';
import { batchLabel, formatTime, dayLabel, availabilityLabel, commitmentLabel } from '../../binder/js/lib/format.js';

test('batchLabel', () => {
  assert.equal(batchLabel(2027), 'B27');
  assert.equal(batchLabel(2030), 'B30');
});
test('formatTime', () => {
  assert.equal(formatTime(new Date(2027, 2, 12, 9, 5)), '09:05');
  assert.equal(formatTime(new Date(2027, 2, 12, 21, 30)), '21:30');
});
test('dayLabel', () => {
  const now = new Date(2027, 2, 20, 10, 0);
  assert.equal(dayLabel(new Date(2027, 2, 20, 1, 0), now), 'Today');
  assert.equal(dayLabel(new Date(2027, 2, 19, 23, 0), now), 'Yesterday');
  assert.equal(dayLabel(new Date(2027, 2, 12, 8, 0), now), '12 Mar 2027');
});
test('labels', () => {
  assert.equal(commitmentLabel('to_win'), 'To win');
  assert.equal(commitmentLabel('for_experience'), 'For experience');
  assert.equal(availabilityLabel('high'), 'High availability');
  assert.equal(availabilityLabel('low'), 'Low availability');
  assert.equal(availabilityLabel('medium'), 'Medium availability');
});

import { competitionDates, teamSizeLabel, categoryLabel } from '../../binder/js/lib/format.js';

test('competitionDates formats date-only strings without timezone drift', () => {
  assert.equal(competitionDates('2027-03-12', '2027-04-20'), 'Register by 12 Mar 2027 · Event 20 Apr 2027');
  assert.equal(competitionDates('2027-12-01', '2028-01-05'), 'Register by 1 Dec 2027 · Event 5 Jan 2028');
});
test('competitionDates tolerates missing or invalid dates', () => {
  assert.equal(competitionDates(null, '2027-04-20'), 'Event 20 Apr 2027');
  assert.equal(competitionDates('2027-03-12', null), 'Register by 12 Mar 2027');
  assert.equal(competitionDates(null, null), '');
  assert.equal(competitionDates('garbage', '2027-04-20'), 'Event 20 Apr 2027');
});
test('teamSizeLabel', () => {
  assert.equal(teamSizeLabel(4), 'Teams up to 4');
  assert.equal(teamSizeLabel(null), '');
});
test('categoryLabel', () => {
  assert.equal(categoryLabel('tech'), 'Tech');
  assert.equal(categoryLabel('other'), 'Other');
  assert.equal(categoryLabel('weird'), 'Other');
});
