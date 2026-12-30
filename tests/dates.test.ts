import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addDays,
  boardBucket,
  bucketDropDate,
  buildMonthGrid,
  endOfWeek,
  formatShortDate,
  isStaleCalendarMonth,
  isValidIsoDate,
  laterBucketStart,
  monthStart,
  normalizeThisWeekMode,
  parseIsoDate,
  shiftMonth,
  startOfWeek,
  thisWeekCutoff,
  weekdayIndex,
} from '../src/dates.ts';

const TODAY = '2026-12-28';

test('validates and shifts ISO dates using local calendar dates', () => {
  assert.equal(isValidIsoDate('2026-12-28'), true);
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(isValidIsoDate('2026-1-1'), false);
  assert.equal(parseIsoDate('2026-12-28')?.getDate(), 28);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(shiftMonth('2026-12-15', 1), '2027-01-01');
  assert.equal(shiftMonth('2026-12-15', -1), '2026-11-01');
  assert.equal(monthStart('2026-12-28'), '2026-12-01');
});

test('Monday-based weeks and month grid', () => {
  assert.equal(weekdayIndex(TODAY), 0);
  assert.equal(startOfWeek(TODAY), '2026-12-28');
  assert.equal(endOfWeek(TODAY), '2027-01-03');
  assert.equal(startOfWeek('2027-01-03'), '2026-12-28');

  const cells = buildMonthGrid('2026-12-01', TODAY);
  assert.equal(cells.length, 42);
  assert.equal(cells[0]?.iso, '2026-11-30');
  assert.equal(cells[0]?.inMonth, false);
  assert.equal(cells[41]?.iso, '2027-01-10');
  const todayCell = cells.find((cell) => cell.iso === TODAY);
  assert.equal(todayCell?.isToday, true);
  assert.equal(todayCell?.inMonth, true);
  assert.equal(formatShortDate(TODAY), '12-28');
});

test('board buckets and drop targets map to useful dates', () => {
  assert.equal(boardBucket({ checked: true, due: TODAY }, TODAY), 'done');
  assert.equal(boardBucket({ checked: false, due: null }, TODAY), 'no-date');
  assert.equal(boardBucket({ checked: false, due: '2026-12-27' }, TODAY), 'overdue');
  assert.equal(boardBucket({ checked: false, due: TODAY }, TODAY), 'today');
  assert.equal(boardBucket({ checked: false, due: '2026-12-29' }, TODAY), 'tomorrow');
  assert.equal(boardBucket({ checked: false, due: '2026-12-30' }, TODAY), 'this-week');
  assert.equal(boardBucket({ checked: false, due: '2027-01-03' }, TODAY), 'this-week');
  assert.equal(boardBucket({ checked: false, due: '2027-01-04' }, TODAY), 'later');

  assert.equal(bucketDropDate('today', TODAY), TODAY);
  assert.equal(bucketDropDate('tomorrow', TODAY), '2026-12-29');
  assert.equal(bucketDropDate('this-week', TODAY), '2027-01-03');
  assert.equal(bucketDropDate('later', TODAY), '2027-01-04');
  assert.equal(bucketDropDate('no-date', TODAY), null);
  assert.equal(bucketDropDate('overdue', TODAY), undefined);
  assert.equal(bucketDropDate('done', TODAY), undefined);
});

test('configurable this-week modes change grouping and drop boundaries', () => {
  assert.equal(thisWeekCutoff(TODAY, 'calendar-week'), '2027-01-03');
  assert.equal(thisWeekCutoff(TODAY, 'next-7'), '2027-01-03');
  assert.equal(thisWeekCutoff(TODAY, 'next-14'), '2027-01-10');
  assert.equal(thisWeekCutoff(TODAY, 'next-30'), '2027-01-26');
  assert.equal(laterBucketStart(TODAY, 'next-14'), '2027-01-11');

  assert.equal(boardBucket({ checked: false, due: '2027-01-05' }, TODAY, 'next-7'), 'later');
  assert.equal(boardBucket({ checked: false, due: '2027-01-05' }, TODAY, 'next-14'), 'this-week');
  assert.equal(bucketDropDate('this-week', TODAY, 'next-14'), '2027-01-10');
  assert.equal(bucketDropDate('later', TODAY, 'next-14'), '2027-01-11');

  const sunday = '2027-01-03';
  assert.equal(laterBucketStart(sunday, 'calendar-week'), '2027-01-05');
  assert.equal(bucketDropDate('later', sunday, 'calendar-week'), '2027-01-05');
  assert.equal(boardBucket({ checked: false, due: '2027-01-04' }, sunday, 'calendar-week'), 'tomorrow');
  assert.equal(boardBucket({ checked: false, due: '2027-01-05' }, sunday, 'calendar-week'), 'later');
});

test('normalizes persisted this-week mode values', () => {
  assert.equal(normalizeThisWeekMode('next-14'), 'next-14');
  assert.equal(normalizeThisWeekMode('next-30'), 'next-30');
  assert.equal(normalizeThisWeekMode('unknown'), 'calendar-week');
  assert.equal(normalizeThisWeekMode(undefined), 'calendar-week');
});

test('resets a restored calendar month only when it is in the past and empty', () => {
  const unscheduled = [{ due: null }, { due: '2026-12-30' }];
  assert.equal(isStaleCalendarMonth('2026-08-01', TODAY, unscheduled), true);
  assert.equal(isStaleCalendarMonth('2026-08-01', TODAY, [{ due: '2026-08-15' }]), false);
  assert.equal(
    isStaleCalendarMonth('2026-08-01', TODAY, [{ due: '2026-09-02', start: '2026-08-28' }]),
    false,
  );
  assert.equal(isStaleCalendarMonth('2026-12-01', TODAY, unscheduled), false);
  assert.equal(isStaleCalendarMonth('2027-01-01', TODAY, unscheduled), false);
  assert.equal(isStaleCalendarMonth('2026-08-01', TODAY, []), true);
  assert.equal(isStaleCalendarMonth('not-a-date', TODAY, unscheduled), false);
});
