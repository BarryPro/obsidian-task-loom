import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMonthStats,
  buildProjectPeriodStats,
  buildPeriodSummary,
  carryOverTasks,
  completionDate,
  halfRange,
  monthOverlapCount,
  monthSpanForTask,
  periodMatrixTasks,
  quartersInRange,
  quarterRange,
  taskDateRange,
  taskCoversMonth,
  yearRange,
  yearScopeRange,
} from '../src/period.ts';
import type { TaskNode } from '../src/types.ts';

const TODAY = '2026-12-31';

function task(overrides: Partial<TaskNode> = {}): TaskNode {
  return {
    id: overrides.id ?? `note:${overrides.line ?? 0}`,
    filePath: 'note.md',
    line: 0,
    rawLine: '- [ ] task',
    indent: 0,
    status: ' ',
    checked: false,
    text: 'task',
    displayText: 'task',
    due: null,
    start: null,
    completedDate: null,
    timeStart: null,
    timeEnd: null,
    project: '示例项目',
    projectPath: '1-Projects/示例项目',
    noteTitle: '示例项目',
    section: '',
    sectionPath: [],
    parentId: null,
    children: [],
    depth: 0,
    source: 'project',
    ...overrides,
  };
}

test('quarter, half and year ranges follow calendar boundaries', () => {
  const q4 = quarterRange('2026-12-31');
  assert.equal(q4.start, '2026-10-01');
  assert.equal(q4.end, '2026-12-31');
  assert.equal(q4.year, 2026);
  assert.equal(q4.quarter, 4);
  assert.deepEqual(q4.months, ['2026-10-01', '2026-11-01', '2026-12-01']);

  const q1 = quarterRange('2026-12-31', 1);
  assert.equal(q1.start, '2027-01-01');
  assert.equal(q1.end, '2027-03-31');
  assert.equal(q1.quarter, 1);

  const q3 = quarterRange('2026-09-15', -1);
  assert.equal(q3.start, '2026-04-01');
  assert.equal(q3.end, '2026-06-30');

  const h2 = halfRange('2026-12-31');
  assert.equal(h2.start, '2026-07-01');
  assert.equal(h2.end, '2026-12-31');
  assert.equal(h2.months.length, 6);

  const y = yearRange('2026-12-31');
  assert.equal(y.start, '2026-01-01');
  assert.equal(y.end, '2026-12-31');
  assert.equal(y.months.length, 12);

  assert.equal(yearScopeRange('2026-12-31', 'h1').start, '2026-01-01');
  assert.equal(yearScopeRange('2026-12-31', 'h1').end, '2026-06-30');
  assert.equal(yearScopeRange('2026-12-31', 'full').end, '2026-12-31');
});

test('task ranges and completion dates include daily dates and explicit completion markers', () => {
  assert.deepEqual(
    taskDateRange(task({ due: '2027-01-03', start: '2026-12-29' })),
    { start: '2026-12-29', end: '2027-01-03' },
  );
  assert.deepEqual(
    taskDateRange(task({ start: '2026-12-29' })),
    { start: '2026-12-29', end: '2026-12-29' },
  );
  assert.deepEqual(
    taskDateRange(task({ dailyDate: '2026-12-30' })),
    { start: '2026-12-30', end: '2026-12-30' },
  );
  assert.equal(taskDateRange(task()), null);
  assert.equal(completionDate(task({ checked: true, completedDate: '2026-11-02' })), '2026-11-02');
  assert.equal(completionDate(task({ checked: true, due: '2026-12-20' })), '2026-12-20');
  assert.equal(completionDate(task({ checked: true })), null);
  assert.equal(completionDate(task({ checked: false, due: '2026-12-20' })), null);
});

test('period summary counts dated, completed and undated tasks without mixing them', () => {
  const range = quarterRange('2026-12-31');
  const tasks = [
    task({ id: 'open-in', due: '2026-11-10', line: 1 }),
    task({ id: 'open-overdue', due: '2026-09-20', line: 2 }),
    task({ id: 'done-in', checked: true, due: '2026-10-15', completedDate: '2026-10-14', line: 3 }),
    task({ id: 'done-by-date', checked: true, due: '2026-12-01', line: 4 }),
    task({ id: 'done-out', checked: true, due: '2026-12-01', completedDate: '2027-01-05', line: 5 }),
    task({ id: 'done-undated', checked: true, line: 6 }),
    task({ id: 'unscheduled', line: 7 }),
    task({ id: 'child', parentId: 'open-in', line: 8 }),
  ];

  const summary = buildPeriodSummary(tasks, range, TODAY);
  assert.deepEqual(summary.done.map((item) => item.id), ['done-in', 'done-by-date']);
  assert.deepEqual(summary.open.map((item) => item.id), ['open-in']);
  assert.deepEqual(summary.overdue.map((item) => item.id), ['open-in', 'open-overdue']);
  assert.deepEqual(summary.unscheduled.map((item) => item.id), ['unscheduled']);
  assert.deepEqual(summary.completedUndated.map((item) => item.id), ['done-undated']);
  assert.equal(summary.completionRate, 2 / 3);

  const matrix = periodMatrixTasks(tasks, range, TODAY, false);
  assert.deepEqual(
    matrix.map((item) => item.id).sort(),
    ['open-in', 'open-overdue', 'unscheduled'],
  );
  const matrixWithDone = periodMatrixTasks(tasks, range, TODAY, true);
  assert.ok(matrixWithDone.some((item) => item.id === 'done-in'));
});

test('month spans clip long tasks and count overlapping months', () => {
  const range = yearRange('2026-12-31');
  const spanning = task({ start: '2026-11-20', due: '2027-02-10' });
  const span = monthSpanForTask(range, spanning);
  assert.deepEqual(span, {
    startIndex: 10,
    endIndex: 11,
    clippedStart: false,
    clippedEnd: true,
  });
  assert.equal(monthSpanForTask(range, task()), null);
  assert.equal(monthSpanForTask(range, task({ due: '2027-01-05' })), null);
  assert.equal(monthOverlapCount('2026-12-01', [spanning, task({ due: '2026-12-31' })]), 2);
  assert.equal(monthOverlapCount('2026-11-01', [spanning]), 1);
});

test('quartersInRange splits years and half-years into calendar quarters', () => {
  assert.deepEqual(
    quartersInRange(yearRange('2026-12-31')).map((range) => `Q${range.quarter}`),
    ['Q1', 'Q2', 'Q3', 'Q4'],
  );
  assert.deepEqual(
    quartersInRange(yearScopeRange('2026-12-31', 'h1')).map((range) => `Q${range.quarter}`),
    ['Q1', 'Q2'],
  );
  assert.deepEqual(
    quartersInRange(yearScopeRange('2026-12-31', 'h2')).map((range) => `Q${range.quarter}`),
    ['Q3', 'Q4'],
  );
  const q3 = quarterRange('2026-08-15');
  assert.deepEqual(quartersInRange(q3), [q3]);
});

test('taskCoversMonth matches overlapping ranges, completion month and skips unscheduled tasks', () => {
  const spanning = task({ start: '2026-11-20', due: '2027-02-10' });
  assert.equal(taskCoversMonth(spanning, '2026-11-01'), true);
  assert.equal(taskCoversMonth(spanning, '2026-12-01'), true);
  assert.equal(taskCoversMonth(spanning, '2027-01-01'), true);
  assert.equal(taskCoversMonth(spanning, '2026-10-01'), false);
  assert.equal(taskCoversMonth(task(), '2026-12-01'), false);
  assert.equal(
    taskCoversMonth(task({ checked: true, completedDate: '2026-12-20' }), '2026-12-01'),
    true,
  );
  assert.equal(
    taskCoversMonth(task({ checked: true, completedDate: '2026-12-20' }), '2026-11-01'),
    false,
  );
});

test('carryOverTasks only returns unfinished tasks dated before the period', () => {
  const range = quarterRange('2026-12-31');
  const tasks = [
    task({ id: 'before', due: '2026-09-30', line: 1 }),
    task({ id: 'before-done', checked: true, due: '2026-09-30', line: 2 }),
    task({ id: 'in-quarter', due: '2026-10-01', line: 3 }),
    task({ id: 'undated', line: 4 }),
    task({ id: 'spanning', start: '2026-09-20', due: '2026-10-05', line: 5 }),
  ];
  assert.deepEqual(
    carryOverTasks(tasks, range).map((item) => item.id),
    ['before'],
  );
});

test('month, project stats roll up completion, open work and backlog', () => {
  const range = quarterRange('2026-12-31');
  const tasks = [
    task({ id: 'open-nov', project: 'A', due: '2026-11-10', line: 1 }),
    task({ id: 'open-jan', project: 'A', start: '2026-12-30', due: '2027-01-05', line: 2 }),
    task({ id: 'done-oct', project: 'A', checked: true, due: '2026-10-15', completedDate: '2026-10-14', line: 3 }),
    task({ id: 'done-dec', project: 'B', checked: true, due: '2026-12-01', completedDate: '2026-12-02', line: 4 }),
    task({ id: 'backlog-a', project: 'A', line: 5 }),
    task({ id: 'backlog-b', project: 'B', line: 6 }),
    task({ id: 'carry-a', project: 'A', due: '2026-09-20', line: 7 }),
  ];
  const summary = buildPeriodSummary(tasks, range, TODAY);
  const months = buildMonthStats(range, summary);
  assert.deepEqual(
    months.map((stat) => [stat.month.slice(0, 7), stat.done, stat.open]),
    [
      ['2026-10', 1, 0],
      ['2026-11', 0, 1],
      ['2026-12', 1, 1],
    ],
  );
  const stats = buildProjectPeriodStats(tasks, summary, range);
  const a = stats.find((entry) => entry.project === 'A');
  const b = stats.find((entry) => entry.project === 'B');
  assert.deepEqual(
    a && { done: a.done, open: a.open, backlog: a.backlog, carryOver: a.carryOver, rate: a.completionRate },
    { done: 1, open: 2, backlog: 1, carryOver: 1, rate: 1 / 3 },
  );
  assert.deepEqual(
    b && { done: b.done, open: b.open, backlog: b.backlog, carryOver: b.carryOver, rate: b.completionRate },
    { done: 1, open: 0, backlog: 1, carryOver: 0, rate: 1 },
  );
});
