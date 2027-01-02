import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCalendarRangeLayout,
  buildCalendarRangeLayoutForRows,
  calendarCellIndexAtGridPoint,
  calendarCellIndexAtPoint,
  isMultiDayRangeTask,
  resizeRangeByEdge,
  taskCoversDay,
  taskOverlapsMonth,
} from '../src/calendar-range.ts';
import type { TaskNode } from '../src/types.ts';

function makeTask(partial: Partial<TaskNode> & Pick<TaskNode, 'id' | 'start' | 'due'>): TaskNode {
  return {
    filePath: 'p/Project/Project.md',
    line: 1,
    rawLine: '- [ ] task',
    indent: 0,
    status: ' ',
    checked: false,
    text: 'task',
    displayText: 'task',
    timeStart: null,
    timeEnd: null,
    project: 'Project',
    projectPath: 'p/Project',
    noteTitle: 'Project',
    section: '',
    sectionPath: [],
    parentId: null,
    children: [],
    depth: 0,
    source: 'project',
    ...partial,
  };
}

test('splits multi-day tasks into week segments and tracks lanes', () => {
  const first = makeTask({ id: 'a', start: '2026-12-29', due: '2027-01-05', line: 1 });
  const second = makeTask({ id: 'b', start: '2026-12-30', due: '2026-12-31', line: 2 });
  const single = makeTask({ id: 'c', start: '2026-12-30', due: '2026-12-30', line: 3 });
  const layout = buildCalendarRangeLayout([first, second, single], '2026-12-28', 2);

  assert.equal(isMultiDayRangeTask(first), true);
  assert.equal(isMultiDayRangeTask(single), false);
  assert.equal(layout.segments.length, 3);
  assert.deepEqual(layout.lanesByWeek, [2, 1]);

  const firstWeek = layout.segments.filter((segment) => segment.week === 0);
  assert.equal(firstWeek[0]?.task.id, 'a');
  assert.equal(firstWeek[0]?.colStart, 1);
  assert.equal(firstWeek[0]?.colEnd, 6);
  assert.equal(firstWeek[0]?.continuesAfter, true);
  assert.equal(firstWeek[1]?.task.id, 'b');
  assert.equal(firstWeek[1]?.lane, 1);

  const secondWeek = layout.segments.find((segment) => segment.week === 1);
  assert.equal(secondWeek?.task.id, 'a');
  assert.equal(secondWeek?.colStart, 0);
  assert.equal(secondWeek?.colEnd, 1);
  assert.equal(secondWeek?.continuesBefore, true);
  assert.equal(secondWeek?.continuesAfter, false);
});

test('reuses a lane for non-overlapping segments in the same week', () => {
  const first = makeTask({ id: 'a', start: '2026-12-28', due: '2026-12-29', line: 1 });
  const second = makeTask({ id: 'b', start: '2026-12-31', due: '2027-01-01', line: 2 });
  const layout = buildCalendarRangeLayout([first, second], '2026-12-28', 1);
  assert.deepEqual(layout.lanesByWeek, [1]);
  assert.deepEqual(layout.segments.map((segment) => segment.lane), [0, 0]);
});

test('checks whether a task covers a day or overlaps a month', () => {
  const task = makeTask({ id: 'a', start: '2026-12-30', due: '2027-01-02' });
  assert.equal(taskCoversDay(task, '2026-12-29'), false);
  assert.equal(taskCoversDay(task, '2026-12-30'), true);
  assert.equal(taskCoversDay(task, '2027-01-01'), true);
  assert.equal(taskCoversDay(task, '2027-01-03'), false);
  assert.equal(taskOverlapsMonth(task, '2026-12'), true);
  assert.equal(taskOverlapsMonth(task, '2027-01'), true);
  assert.equal(taskOverlapsMonth(task, '2027-02'), false);

  const startOnly = makeTask({ id: 'b', start: '2026-12-31', due: null });
  assert.equal(taskCoversDay(startOnly, '2026-12-31'), true);
  assert.equal(isMultiDayRangeTask(startOnly), false);
});

test('resizes range start and end dates while keeping start before end', () => {
  assert.deepEqual(
    resizeRangeByEdge('start', '2027-01-01', '2027-01-03', '2026-12-30'),
    { start: '2026-12-30', end: '2027-01-03' },
  );
  assert.deepEqual(
    resizeRangeByEdge('start', '2027-01-01', '2027-01-03', '2027-01-06'),
    { start: '2027-01-03', end: '2027-01-03' },
  );
  assert.deepEqual(
    resizeRangeByEdge('end', '2027-01-01', '2027-01-03', '2027-01-05'),
    { start: '2027-01-01', end: '2027-01-05' },
  );
  assert.deepEqual(
    resizeRangeByEdge('end', '2027-01-01', '2027-01-03', '2026-12-30'),
    { start: '2027-01-01', end: '2027-01-01' },
  );
});

test('maps pointer coordinates to clamped 7-column calendar cells', () => {
  const rect = { left: 100, top: 50, width: 700, height: 600 };
  assert.equal(calendarCellIndexAtPoint(100, 50, rect), 0);
  assert.equal(calendarCellIndexAtPoint(250, 150, rect), 8);
  assert.equal(calendarCellIndexAtPoint(799, 649, rect), 41);
  assert.equal(calendarCellIndexAtPoint(40, 10, rect), 0);
  assert.equal(calendarCellIndexAtPoint(900, 900, rect), 41);
  assert.equal(calendarCellIndexAtPoint(100, 50, { ...rect, width: 0 }), -1);
});

test('maps pointer coordinates for arbitrary grid shapes', () => {
  const rect = { left: 0, top: 0, width: 300, height: 100 };
  assert.equal(calendarCellIndexAtGridPoint(10, 10, rect, 3, 1), 0);
  assert.equal(calendarCellIndexAtGridPoint(150, 10, rect, 3, 1), 1);
  assert.equal(calendarCellIndexAtGridPoint(290, 90, rect, 3, 1), 2);
  assert.equal(calendarCellIndexAtGridPoint(10, 90, rect, 1, 1), 0);
  assert.equal(calendarCellIndexAtGridPoint(10, 10, rect, 0, 1), -1);
});

test('lays out range bars on a Mon–Fri workweek row', () => {
  const row = [
    '2026-12-28',
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
  ];
  const fromWeekend = makeTask({ id: 'a', start: '2026-12-25', due: '2026-12-28', line: 1 });
  const intoWeekend = makeTask({ id: 'b', start: '2027-01-01', due: '2027-01-04', line: 2 });
  const weekendOnly = makeTask({ id: 'c', start: '2027-01-02', due: '2027-01-03', line: 3 });
  const mid = makeTask({ id: 'd', start: '2026-12-30', due: '2027-01-02', line: 4 });
  const layout = buildCalendarRangeLayoutForRows([fromWeekend, intoWeekend, weekendOnly, mid], [row]);

  assert.equal(layout.segments.length, 3);
  const a = layout.segments.find((segment) => segment.task.id === 'a');
  assert.equal(a?.colStart, 0);
  assert.equal(a?.colEnd, 0);
  assert.equal(a?.continuesBefore, true);
  assert.equal(a?.continuesAfter, false);
  const b = layout.segments.find((segment) => segment.task.id === 'b');
  assert.equal(b?.colStart, 4);
  assert.equal(b?.colEnd, 4);
  assert.equal(b?.continuesAfter, true);
  const d = layout.segments.find((segment) => segment.task.id === 'd');
  assert.equal(d?.colStart, 2);
  assert.equal(d?.colEnd, 4);
  assert.equal(d?.continuesAfter, true);
  assert.equal(layout.segments.some((segment) => segment.task.id === 'c'), false);
});
