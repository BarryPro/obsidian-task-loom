import assert from 'node:assert/strict';
import test from 'node:test';
import {
  defaultStartForDate,
  endTimeFor,
  formatTimeToken,
  migrateLegacyDayPlanHours,
  minutesToTime,
  normalizeDayPlanActiveRange,
  normalizeDayPlanDefaultMinutes,
  normalizeEndTimeText,
  normalizeTimeText,
  parseDayPlanActiveEnd,
  parseDayPlanActiveStart,
  parseTaskTime,
  parseTaskTimePrefix,
  resolveDayPlanActiveMinutes,
  snapMinutes,
  stripTimePrefix,
  timeToMinutes,
} from '../src/time.ts';

test('normalizes time text and converts to minutes', () => {
  assert.equal(normalizeTimeText('9:05'), '09:05');
  assert.equal(normalizeTimeText('23:59'), '23:59');
  assert.equal(normalizeTimeText('24:00'), null);
  assert.equal(normalizeTimeText('25:00'), null);
  assert.equal(normalizeTimeText('09:60'), null);
  assert.equal(normalizeEndTimeText('24:00'), '24:00');
  assert.equal(timeToMinutes('09:30'), 570);
  assert.equal(timeToMinutes('24:00'), 1440);
  assert.equal(minutesToTime(570), '09:30');
  assert.equal(minutesToTime(1440), '24:00');
  assert.equal(minutesToTime(1439), '23:59');
  assert.equal(snapMinutes(547), 540);
  assert.equal(snapMinutes(553), 555);
});

test('parses leading HH:MM and range prefixes with common separators', () => {
  const single = parseTaskTimePrefix('08:30 民宿早餐');
  assert.deepEqual(single, { start: '08:30', end: null, length: 5 });

  const enDash = parseTaskTimePrefix('09:10–11:40 逛植物馆');
  assert.deepEqual(enDash, { start: '09:10', end: '11:40', length: 11 });

  assert.deepEqual(parseTaskTimePrefix('9:00-10:30 sync'), {
    start: '09:00',
    end: '10:30',
    length: 10,
  });
  assert.deepEqual(parseTaskTimePrefix('09:00 - 10:00 task'), {
    start: '09:00',
    end: '10:00',
    length: 13,
  });
  assert.deepEqual(parseTaskTimePrefix('09:00~10:00 task'), {
    start: '09:00',
    end: '10:00',
    length: 11,
  });
  assert.deepEqual(parseTaskTimePrefix('09:00 — 10:00 task'), {
    start: '09:00',
    end: '10:00',
    length: 13,
  });
  assert.deepEqual(parseTaskTimePrefix('09:00'), { start: '09:00', end: null, length: 5 });
  assert.equal(parseTaskTimePrefix('09:00开会'), null);
  assert.equal(parseTaskTimePrefix('24:00 截止'), null);
  assert.equal(parseTaskTimePrefix('普通任务 09:00'), null);
});

test('keeps the original text when a range has an invalid end', () => {
  const prefix = parseTaskTimePrefix('23:00–01:00 夜班');
  assert.deepEqual(prefix, { start: '23:00', end: null, length: 5 });
  assert.equal(stripTimePrefix('23:00–01:00 夜班'), '–01:00 夜班');
});

test('allows overnight times when the task spans multiple days', () => {
  assert.deepEqual(
    parseTaskTimePrefix('23:00–01:00 夜班', true),
    { start: '23:00', end: '01:00', length: 11 },
  );
  assert.deepEqual(
    parseTaskTime('23:00–01:00 夜班 ⏳ 2026-12-31 📅 2027-01-01'),
    { start: '23:00', end: '01:00' },
  );
  assert.deepEqual(
    parseTaskTime('23:00–01:00 夜班 📅 2026-12-31'),
    { start: '23:00', end: null },
  );
});

test('strips only the leading time token from titles', () => {
  assert.equal(stripTimePrefix('09:10–11:40 逛植物馆'), '逛植物馆');
  assert.equal(stripTimePrefix('08:30 民宿早餐'), '民宿早餐');
  assert.equal(stripTimePrefix('没有时间的任务'), '没有时间的任务');
  assert.deepEqual(parseTaskTime('13:00-15:00 ✅强制午睡'), {
    start: '13:00',
    end: '15:00',
  });
});

test('formats time tokens and computes default end times', () => {
  assert.equal(formatTimeToken('9:00'), '09:00');
  assert.equal(formatTimeToken('9:00', '10:30'), '09:00–10:30');
  assert.equal(endTimeFor('09:00', 30), '09:30');
  assert.equal(endTimeFor('09:00', 90), '10:30');
  assert.equal(endTimeFor('23:45', 30), '23:59');
});

test('normalizes daily active hours within valid bounds', () => {
  assert.deepEqual(normalizeDayPlanActiveRange(undefined, undefined), {
    start: '08:00',
    end: '24:00',
  });
  assert.deepEqual(normalizeDayPlanActiveRange('9:30', '18:15'), {
    start: '09:30',
    end: '18:15',
  });
  assert.deepEqual(normalizeDayPlanActiveRange('20:00', '10:00'), {
    start: '20:00',
    end: '21:00',
  });
  assert.deepEqual(normalizeDayPlanActiveRange('bad', '24:00'), {
    start: '08:00',
    end: '24:00',
  });
  assert.deepEqual(normalizeDayPlanActiveRange('08:00', 'bad'), {
    start: '08:00',
    end: '24:00',
  });
  assert.equal(parseDayPlanActiveStart('24:00'), null);
  assert.equal(parseDayPlanActiveStart('8:05'), '08:05');
  assert.equal(parseDayPlanActiveEnd('0:00'), '24:00');
  assert.equal(parseDayPlanActiveEnd('24:00'), '24:00');
  assert.deepEqual(resolveDayPlanActiveMinutes('09:30', '18:15'), {
    startMin: 9 * 60 + 30,
    endMin: 18 * 60 + 15,
  });
  assert.equal(normalizeDayPlanDefaultMinutes(45), 45);
  assert.equal(normalizeDayPlanDefaultMinutes(33), 30);
  assert.equal(normalizeDayPlanDefaultMinutes(undefined), 30);
});

test('migrates legacy hourly day plan settings to the active range', () => {
  assert.equal(migrateLegacyDayPlanHours(undefined, undefined), null);
  assert.deepEqual(migrateLegacyDayPlanHours(0, 24), {
    start: '08:00',
    end: '24:00',
  });
  assert.deepEqual(migrateLegacyDayPlanHours(9, 18), {
    start: '09:00',
    end: '18:00',
  });
  assert.deepEqual(migrateLegacyDayPlanHours(20, 10), {
    start: '20:00',
    end: '21:00',
  });
});

test('picks the next half-hour slot for today and 09:00 for other days', () => {
  const morning = new Date(2026, 11, 31, 10, 7);
  assert.equal(defaultStartForDate('2026-12-31', '2026-12-31', morning), '10:30');
  assert.equal(defaultStartForDate('2027-01-01', '2026-12-31', morning), '09:00');
  const late = new Date(2026, 11, 31, 23, 50);
  assert.equal(defaultStartForDate('2026-12-31', '2026-12-31', late), '23:30');
});
