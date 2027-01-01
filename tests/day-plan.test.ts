import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDayPlan,
  collectDayTasks,
  countDayPlanStats,
  defaultTimeRange,
  durationBetweenDateTimes,
  endDateTimeFor,
  isSingleDayProjectTask,
  moveTimeTarget,
  placeTimeTarget,
  resizeTimeTarget,
  resolveTaskTime,
  selectionRangeFromDrag,
  sortUntimedDayTasks,
} from '../src/day-plan.ts';
import type { TaskNode } from '../src/types.ts';

function makeTask(
  partial: Partial<TaskNode> & Pick<TaskNode, 'id'>,
): TaskNode {
  return {
    filePath: 'daily/2026-12-31.md',
    line: 1,
    rawLine: '- [ ] task',
    indent: 0,
    status: ' ',
    checked: false,
    text: 'task',
    displayText: 'task',
    due: null,
    start: null,
    timeStart: null,
    timeEnd: null,
    project: '__daily__',
    projectPath: 'daily',
    noteTitle: '2026-12-31',
    section: '',
    sectionPath: [],
    parentId: null,
    children: [],
    depth: 0,
    source: 'daily',
    dailyKind: 'todo',
    dailyDate: '2026-12-31',
    ...partial,
  };
}

test('collects the day note tasks plus single-day project tasks', () => {
  const tasks = [
    makeTask({ id: 'daily-top', line: 1 }),
    makeTask({ id: 'daily-child', line: 2, parentId: 'daily-top' }),
    makeTask({ id: 'daily-timed-child', line: 3, parentId: 'daily-top', timeStart: '09:00' }),
    makeTask({ id: 'other-day', line: 4, dailyDate: '2026-12-30' }),
    makeTask({
      id: 'project-due',
      line: 5,
      source: 'project',
      project: '项目甲',
      dailyDate: undefined,
      due: '2026-12-31',
    }),
    makeTask({
      id: 'project-start-only',
      line: 6,
      source: 'project',
      project: '项目甲',
      dailyDate: undefined,
      start: '2026-12-31',
    }),
    makeTask({
      id: 'project-range',
      line: 7,
      source: 'project',
      project: '项目甲',
      dailyDate: undefined,
      start: '2026-12-30',
      due: '2026-12-31',
    }),
    makeTask({
      id: 'project-other-day',
      line: 8,
      source: 'project',
      project: '项目甲',
      dailyDate: undefined,
      due: '2027-01-01',
    }),
    makeTask({
      id: 'project-child',
      line: 9,
      source: 'project',
      project: '项目甲',
      dailyDate: undefined,
      due: '2026-12-31',
      parentId: 'project-due',
    }),
  ];
  const ids = collectDayTasks(tasks, '2026-12-31').map((task) => task.id);
  assert.deepEqual(ids, [
    'daily-top',
    'daily-timed-child',
    'project-due',
    'project-start-only',
    'project-range',
  ]);
  assert.equal(isSingleDayProjectTask(tasks[4]!, '2026-12-31'), true);
  assert.equal(isSingleDayProjectTask(tasks[6]!, '2026-12-31'), false);
});

test('keeps multi-day tasks visible on each day in their range', () => {
  const tasks = [
    makeTask({
      id: 'project-range',
      source: 'project',
      project: '项目甲',
      dailyDate: undefined,
      start: '2026-12-30',
      due: '2027-01-01',
      timeStart: '13:45',
      timeEnd: '15:30',
    }),
    makeTask({
      id: 'daily-range',
      dailyDate: '2026-12-30',
      start: '2026-12-30',
      due: '2027-01-01',
      timeStart: '09:00',
      timeEnd: '10:00',
    }),
    makeTask({
      id: 'outside',
      dailyDate: '2026-12-29',
    }),
  ];
  assert.deepEqual(
    collectDayTasks(tasks, '2026-12-31').map((task) => task.id),
    ['project-range', 'daily-range'],
  );
  assert.deepEqual(
    collectDayTasks(tasks, '2027-01-01').map((task) => task.id),
    ['project-range', 'daily-range'],
  );
  assert.deepEqual(
    collectDayTasks(tasks, '2026-12-29').map((task) => task.id),
    ['outside'],
  );
});

test('resolves overnight cross-day times on start and end dates', () => {
  const task = makeTask({
    id: 'overnight',
    source: 'project',
    start: '2026-12-31',
    due: '2027-01-01',
    timeStart: '23:00',
    timeEnd: '01:00',
  });
  assert.deepEqual(resolveTaskTime(task, 30, '2026-12-31'), {
    startMin: 23 * 60,
    endMin: 24 * 60,
  });
  assert.deepEqual(resolveTaskTime(task, 30, '2027-01-01'), {
    startMin: 0,
    endMin: 60,
  });
  const layout = buildDayPlan([task], '2027-01-01', 8 * 60, 24 * 60, 30);
  assert.equal(layout.windowStartMin, 0);
  assert.equal(layout.blocks[0]?.startMin, 0);
  assert.equal(layout.blocks[0]?.endMin, 60);
});

test('computes cross-day durations and end dates', () => {
  assert.equal(
    durationBetweenDateTimes('2026-12-31', '22:00', '2027-01-01', '01:30'),
    210,
  );
  assert.equal(
    durationBetweenDateTimes('2026-12-31', '10:00', '2026-12-31', '09:00'),
    null,
  );
  assert.deepEqual(endDateTimeFor('2026-12-31', '23:00', 120), {
    endDate: '2027-01-01',
    endTime: '01:00',
  });
  assert.deepEqual(endDateTimeFor('2026-12-31', '09:00', 90), {
    endDate: '2026-12-31',
    endTime: '10:30',
  });
});

test('lays out overlapping blocks in lanes and reuses freed lanes', () => {
  const tasks = [
    makeTask({ id: 'a', timeStart: '09:00', timeEnd: '10:00' }),
    makeTask({ id: 'b', timeStart: '09:30', timeEnd: '10:30' }),
    makeTask({ id: 'c', timeStart: '10:00', timeEnd: '11:00' }),
    makeTask({ id: 'd', timeStart: '11:00', timeEnd: '12:00' }),
  ];
  const layout = buildDayPlan(tasks, '2026-12-31', 0, 24 * 60, 30);
  const byId = new Map(layout.blocks.map((block) => [block.task.id, block]));
  assert.equal(byId.get('a')?.lane, 0);
  assert.equal(byId.get('b')?.lane, 1);
  assert.equal(byId.get('c')?.lane, 0);
  assert.equal(byId.get('a')?.lanes, 2);
  assert.equal(byId.get('b')?.lanes, 2);
  assert.equal(byId.get('c')?.lanes, 2);
  assert.equal(byId.get('d')?.lane, 0);
  assert.equal(byId.get('d')?.lanes, 1);
  assert.equal(layout.blocks.length, 4);
});

test('uses default duration and expands the window for early or late tasks', () => {
  const tasks = [
    makeTask({ id: 'early', timeStart: '07:30' }),
    makeTask({ id: 'late', timeStart: '19:15', timeEnd: '19:45' }),
    makeTask({ id: 'untimed' }),
  ];
  const layout = buildDayPlan(tasks, '2026-12-31', 9 * 60, 18 * 60, 45);
  assert.equal(layout.windowStartMin, 7 * 60);
  assert.equal(layout.windowEndMin, 20 * 60);
  const early = layout.blocks.find((block) => block.task.id === 'early');
  assert.equal(early?.endMin, 8 * 60 + 15);
  assert.equal(layout.blocks.find((block) => block.task.id === 'late')?.endMin, 19 * 60 + 45);
  assert.deepEqual(layout.untimed.map((task) => task.id), ['untimed']);
  assert.deepEqual(countDayPlanStats(layout), { timed: 2, untimed: 1, done: 0 });
});

test('uses the configured daily active hours and keeps minute precision', () => {
  const empty = buildDayPlan([], '2026-12-31', 8 * 60, 24 * 60, 30);
  assert.equal(empty.windowStartMin, 8 * 60);
  assert.equal(empty.windowEndMin, 24 * 60);

  const tasks = [
    makeTask({ id: 'inside', timeStart: '08:45', timeEnd: '09:30' }),
    makeTask({ id: 'untimed' }),
  ];
  const layout = buildDayPlan(tasks, '2026-12-31', 8 * 60 + 30, 24 * 60, 30);
  assert.equal(layout.windowStartMin, 8 * 60 + 30);
  assert.equal(layout.windowEndMin, 24 * 60);
  assert.equal(layout.blocks.length, 1);
  assert.equal(layout.blocks[0]?.startMin, 8 * 60 + 45);
});

test('sorts untimed tasks with open daily tasks first', () => {
  const sorted = sortUntimedDayTasks([
    makeTask({ id: 'project', source: 'project', project: '甲', dailyDate: undefined, line: 1 }),
    makeTask({ id: 'daily-done', checked: true, line: 2 }),
    makeTask({ id: 'daily-open', line: 3 }),
    makeTask({ id: 'daily-open-2', line: 4 }),
  ]);
  assert.deepEqual(sorted.map((task) => task.id), [
    'daily-open',
    'daily-open-2',
    'project',
    'daily-done',
  ]);
});

test('snaps move, resize and placement targets to 15-minute slots', () => {
  assert.deepEqual(moveTimeTarget(9 * 60, 10 * 60, 30), {
    start: '09:30',
    end: '10:30',
  });
  assert.deepEqual(moveTimeTarget(9 * 60, 10 * 60, -600), {
    start: '00:00',
    end: '01:00',
  });
  assert.deepEqual(resizeTimeTarget(9 * 60, 10 * 60, 20), {
    start: '09:00',
    end: '10:15',
  });
  assert.deepEqual(resizeTimeTarget(9 * 60, 10 * 60, -120), {
    start: '09:00',
    end: '09:15',
  });
  assert.deepEqual(placeTimeTarget(14 * 60 + 7, 45), {
    start: '14:00',
    end: '14:45',
  });
});

test('derives the default create range from the date and current time', () => {
  const now = new Date(2026, 11, 31, 10, 7);
  assert.deepEqual(defaultTimeRange('2026-12-31', '2026-12-31', 30, now), {
    start: '10:30',
    end: '11:00',
  });
  assert.deepEqual(defaultTimeRange('2027-01-01', '2026-12-31', 60, now), {
    start: '09:00',
    end: '10:00',
  });
});

test('selectionRangeFromDrag uses the default duration for a click', () => {
  assert.deepEqual(selectionRangeFromDrag(9 * 60 + 7, 9 * 60 + 7, false, 30), {
    startMin: 9 * 60,
    endMin: 9 * 60 + 30,
  });
  assert.deepEqual(selectionRangeFromDrag(14 * 60 + 40, 14 * 60 + 40, false, 45), {
    startMin: 14 * 60 + 45,
    endMin: 15 * 60 + 30,
  });
  assert.deepEqual(selectionRangeFromDrag(23 * 60 + 40, 23 * 60 + 40, false, 45), {
    startMin: 23 * 60 + 15,
    endMin: 24 * 60,
  });
});

test('selectionRangeFromDrag selects a snapped span in either direction', () => {
  assert.deepEqual(selectionRangeFromDrag(9 * 60, 10 * 60 + 32, true, 30), {
    startMin: 9 * 60,
    endMin: 10 * 60 + 30,
  });
  assert.deepEqual(selectionRangeFromDrag(10 * 60 + 5, 9 * 60 + 20, true, 30), {
    startMin: 9 * 60 + 15,
    endMin: 10 * 60,
  });
  assert.deepEqual(selectionRangeFromDrag(9 * 60, 9 * 60 + 5, true, 30), {
    startMin: 9 * 60,
    endMin: 9 * 60 + 30,
  });
  assert.deepEqual(selectionRangeFromDrag(9 * 60 + 30, 9 * 60 + 16, true, 30), {
    startMin: 9 * 60 + 15,
    endMin: 9 * 60 + 30,
  });
  assert.deepEqual(selectionRangeFromDrag(23 * 60 + 55, 24 * 60, true, 30), {
    startMin: 23 * 60 + 45,
    endMin: 24 * 60,
  });
  assert.deepEqual(selectionRangeFromDrag(0, 9, true, 30), {
    startMin: 0,
    endMin: 15,
  });
});
