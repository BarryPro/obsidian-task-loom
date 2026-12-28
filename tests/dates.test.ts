import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addDays,
  boardBucket,
  bucketDropDate,
  buildMonthGrid,
  endOfWeek,
  formatShortDate,
  isValidIsoDate,
  monthStart,
  parseIsoDate,
  shiftMonth,
  startOfWeek,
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
