import assert from 'node:assert/strict';
import test from 'node:test';
import { formatRangeLabel } from '../src/dates.ts';
import {
  overlapsWindow,
  shiftDateRange,
  taskDateRange,
  timelineDays,
  timelineWeeksForWidth,
} from '../src/views/timeline-model.ts';

test('builds a 4-week Monday-based window and shifts by weeks', () => {
  const days = timelineDays('2026-12-28', 0);
  assert.equal(days.length, 28);
  assert.equal(days[0], '2026-12-28');
  assert.equal(days[27], '2027-01-24');

  const shifted = timelineDays('2026-12-28', 1);
  assert.equal(shifted[0], '2027-01-04');
  assert.equal(shifted[27], '2027-01-31');
});

test('builds 1-week and 2-week windows for mobile and foldable panes', () => {
  assert.deepEqual(timelineDays('2026-12-28', 0, 1), [
    '2026-12-28',
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
    '2027-01-03',
  ]);
  const twoWeeks = timelineDays('2026-12-28', 0, 2);
  assert.equal(twoWeeks.length, 14);
  assert.equal(twoWeeks[0], '2026-12-28');
  assert.equal(twoWeeks[13], '2027-01-10');
});

test('selects timeline density from the pane width', () => {
  assert.equal(timelineWeeksForWidth(0), 4);
  assert.equal(timelineWeeksForWidth(360), 1);
  assert.equal(timelineWeeksForWidth(579), 1);
  assert.equal(timelineWeeksForWidth(580), 2);
  assert.equal(timelineWeeksForWidth(800), 2);
  assert.equal(timelineWeeksForWidth(939), 2);
  assert.equal(timelineWeeksForWidth(940), 4);
});

test('normalizes single-day and range dates for requirements', () => {
  assert.equal(taskDateRange({ start: null, due: null }), null);
  assert.deepEqual(
    taskDateRange({ start: null, due: '2026-12-30' }),
    { start: '2026-12-30', end: '2026-12-30' },
  );
  assert.deepEqual(
    taskDateRange({ start: '2026-12-29', due: '2027-01-09' }),
    { start: '2026-12-29', end: '2027-01-09' },
  );
  assert.deepEqual(
    taskDateRange({ start: '2026-12-29', due: null }),
    { start: '2026-12-29', end: '2026-12-29' },
  );
});

test('filters scheduled requirements by whether they overlap the visible window', () => {
  const windowStart = '2026-12-28';
  const windowEnd = '2027-01-24';
  assert.equal(
    overlapsWindow({ start: '2026-12-20', due: '2026-12-29' }, windowStart, windowEnd),
    true,
  );
  assert.equal(
    overlapsWindow({ start: '2027-01-20', due: '2027-02-01' }, windowStart, windowEnd),
    true,
  );
  assert.equal(
    overlapsWindow({ start: null, due: '2027-01-24' }, windowStart, windowEnd),
    true,
  );
  assert.equal(
    overlapsWindow({ start: '2026-12-01', due: '2026-12-27' }, windowStart, windowEnd),
    false,
  );
  assert.equal(
    overlapsWindow({ start: '2027-01-25', due: '2027-01-30' }, windowStart, windowEnd),
    false,
  );
  assert.equal(overlapsWindow({ start: null, due: null }, windowStart, windowEnd), false);
});

test('formats compact range labels without leading zeros', () => {
  assert.equal(formatRangeLabel('2026-12-28', '2027-01-24', true), '12月28日 – 1月24日');
  assert.equal(formatRangeLabel('2026-12-28', '2027-01-24', false), 'Dec 28 – Jan 24');
});

test('shifts a scheduled range while keeping its duration', () => {
  assert.deepEqual(
    shiftDateRange({ start: '2026-12-31', due: '2027-01-02' }, '2027-01-05'),
    { start: '2027-01-05', end: '2027-01-07' },
  );
  assert.deepEqual(
    shiftDateRange({ start: null, due: '2027-01-02' }, '2027-01-09'),
    { start: '2027-01-09', end: '2027-01-09' },
  );
  assert.equal(shiftDateRange({ start: null, due: null }, '2027-01-09'), null);
});
