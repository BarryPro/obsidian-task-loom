import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPeriodSummary,
  completionDate,
  halfRange,
  monthOverlapCount,
  monthSpanForTask,
  periodMatrixTasks,
  quarterRange,
  taskDateRange,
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
