import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCalendarWindow,
  calendarDayPosition,
  calendarNavLabels,
  calendarWindowTitle,
  clampDateToCalendarWindow,
  isDayColumnMode,
  normalizeCalendarMode,
  shiftCalendarAnchor,
  taskOverlapsDateRange,
} from '../src/calendar-mode.ts';

const TODAY = '2027-01-03';

test('normalizes calendar modes and classifies day-column layouts', () => {
  assert.equal(normalizeCalendarMode('half'), 'half');
  assert.equal(normalizeCalendarMode('week5'), 'week5');
  assert.equal(normalizeCalendarMode('unknown'), 'month');
  assert.equal(normalizeCalendarMode(undefined), 'month');
  assert.equal(isDayColumnMode('month'), false);
  assert.equal(isDayColumnMode('half'), false);
  assert.equal(isDayColumnMode('week7'), true);
  assert.equal(isDayColumnMode('week5'), true);
  assert.equal(isDayColumnMode('three'), true);
  assert.equal(isDayColumnMode('day'), true);
});

test('builds the month window with a six-week grid', () => {
  const window = buildCalendarWindow('month', '2027-01-10', TODAY);
  assert.equal(window.columns, 7);
  assert.equal(window.rows, 6);
  assert.equal(window.cells.length, 42);
  assert.equal(window.start, '2026-12-28');
  assert.equal(window.end, '2027-02-07');
  assert.equal(window.focusStart, '2027-01-01');
  assert.equal(window.focusEnd, '2027-01-31');
  assert.equal(calendarWindowTitle(window, true), '2027年1月');
  assert.equal(calendarWindowTitle(window, false), 'January 2027');
});

test('builds first and second half-month grids scoped to 1–15 and 16–end', () => {
  const first = buildCalendarWindow('half', '2027-01-10', TODAY);
  assert.equal(first.half, 'first');
  assert.equal(first.focusStart, '2027-01-01');
  assert.equal(first.focusEnd, '2027-01-15');
  assert.equal(first.start, '2026-12-28');
  assert.equal(first.end, '2027-01-17');
  assert.equal(first.rows, 3);
  assert.equal(first.cells.filter((cell) => cell.inMonth).length, 15);
  assert.equal(calendarWindowTitle(first, true), '2027年1月 · 上半月');
  assert.equal(calendarWindowTitle(first, false), 'Jan 2027 · Days 1–15');

  const second = buildCalendarWindow('half', '2027-01-20', TODAY);
  assert.equal(second.half, 'second');
  assert.equal(second.focusStart, '2027-01-16');
  assert.equal(second.focusEnd, '2027-01-31');
  assert.equal(second.start, '2027-01-11');
  assert.equal(second.end, '2027-01-31');
  assert.equal(second.rows, 3);
  assert.equal(second.cells.filter((cell) => cell.inMonth).length, 16);
  assert.equal(calendarWindowTitle(second, true), '2027年1月 · 下半月');
  assert.equal(calendarWindowTitle(second, false), 'Jan 2027 · Second half');

  const feb = buildCalendarWindow('half', '2027-02-20', TODAY);
  assert.equal(feb.focusEnd, '2027-02-28');
});

test('builds week, workweek, three-day and one-day windows', () => {
  const week = buildCalendarWindow('week7', '2027-01-03', TODAY);
  assert.equal(week.start, '2026-12-28');
  assert.equal(week.end, '2027-01-03');
  assert.equal(week.columns, 7);
  assert.equal(week.rows, 1);
  assert.equal(week.cells.length, 7);
  assert.equal(calendarWindowTitle(week, true), '2026年12月28日 – 2027年1月3日');

  const workweek = buildCalendarWindow('week5', '2027-01-03', TODAY);
  assert.equal(workweek.start, '2026-12-28');
  assert.equal(workweek.end, '2027-01-01');
  assert.equal(workweek.columns, 5);
  assert.equal(workweek.cells.length, 5);
  assert.equal(workweek.cells.every((cell) => !cell.isWeekend), true);
  assert.equal(calendarWindowTitle(workweek, true), '2026年12月28日 – 2027年1月1日');

  const three = buildCalendarWindow('three', '2027-01-03', TODAY);
  assert.equal(three.start, '2027-01-03');
  assert.equal(three.end, '2027-01-05');
  assert.equal(three.columns, 3);
  assert.equal(three.cells.length, 3);
  assert.equal(calendarWindowTitle(three, true), '1月3日 – 1月5日');

  const day = buildCalendarWindow('day', '2027-01-03', TODAY);
  assert.equal(day.start, '2027-01-03');
  assert.equal(day.end, '2027-01-03');
  assert.equal(day.columns, 1);
  assert.equal(day.cells.length, 1);
  assert.equal(calendarWindowTitle(day, true), '1月3日 周日');
});

test('shifts calendar anchors by the active view step', () => {
  assert.equal(shiftCalendarAnchor('month', '2027-01-31', 1), '2027-02-28');
  assert.equal(shiftCalendarAnchor('month', '2027-03-31', -1), '2027-02-28');
  assert.equal(shiftCalendarAnchor('half', '2027-01-10', 1), '2027-01-16');
  assert.equal(shiftCalendarAnchor('half', '2027-01-20', 1), '2027-02-01');
  assert.equal(shiftCalendarAnchor('half', '2027-01-20', -1), '2027-01-01');
  assert.equal(shiftCalendarAnchor('half', '2027-01-10', -1), '2026-12-16');
  assert.equal(shiftCalendarAnchor('week7', '2027-01-03', 1), '2027-01-10');
  assert.equal(shiftCalendarAnchor('week5', '2027-01-03', -1), '2026-12-27');
  assert.equal(shiftCalendarAnchor('three', '2027-01-03', 1), '2027-01-06');
  assert.equal(shiftCalendarAnchor('three', '2027-01-03', -1), '2026-12-31');
  assert.equal(shiftCalendarAnchor('day', '2027-01-03', 1), '2027-01-04');
  assert.equal(shiftCalendarAnchor('day', '2027-01-03', -1), '2027-01-02');
});

test('clamps a weekend selection into the workweek and labels navigation', () => {
  const workweek = buildCalendarWindow('week5', '2027-01-03', TODAY);
  assert.equal(clampDateToCalendarWindow(workweek, '2027-01-03'), '2027-01-01');
  assert.equal(clampDateToCalendarWindow(workweek, '2026-12-28'), '2026-12-28');
  assert.deepEqual(calendarNavLabels('month', true), {
    prev: '上个月',
    next: '下个月',
    today: '回到本月',
  });
  assert.deepEqual(calendarNavLabels('three', true), {
    prev: '前 3 天',
    next: '后 3 天',
    today: '今天',
  });
  assert.deepEqual(calendarNavLabels('day', true), {
    prev: '前一天',
    next: '后一天',
    today: '今天',
  });
});

test('checks task overlap with a displayed range and range position', () => {
  const rangeTask = { start: '2027-01-01', due: '2027-01-03' };
  assert.equal(taskOverlapsDateRange(rangeTask, '2026-12-28', '2027-01-01'), true);
  assert.equal(taskOverlapsDateRange(rangeTask, '2027-01-04', '2027-01-10'), false);
  assert.equal(taskOverlapsDateRange({ start: null, due: '2027-01-01' }, '2027-01-01', '2027-01-05'), true);
  assert.equal(taskOverlapsDateRange({ start: null, due: null }, '2027-01-01', '2027-01-05'), false);
  assert.deepEqual(calendarDayPosition(rangeTask, '2027-01-02'), { index: 2, total: 3 });
  assert.equal(calendarDayPosition(rangeTask, '2027-01-04'), null);
  assert.equal(calendarDayPosition({ start: null, due: '2027-01-02' }, '2027-01-02'), null);
});
