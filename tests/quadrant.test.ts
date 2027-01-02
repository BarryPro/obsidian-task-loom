import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyQuadrantToLine,
  dateUrgency,
  limitQuadrantTasks,
  normalizeQuadrantMaxItems,
  normalizeQuadrantUrgentDays,
  parseQuadrantMarkers,
  quadrantFromFlags,
  quadrantTitle,
  removeQuadrantFromLine,
  stripQuadrantMarkers,
  taskQuadrant,
} from '../src/quadrant.ts';
import type { TaskNode } from '../src/types.ts';

const TODAY = '2026-12-31';

function task(overrides: Partial<TaskNode> = {}): TaskNode {
  const text = overrides.text ?? '写周报';
  return {
    id: 'note:0',
    filePath: 'note.md',
    line: 0,
    rawLine: `- [ ] ${text}`,
    indent: 0,
    status: ' ',
    checked: false,
    text,
    displayText: text,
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

test('quadrant defaults: requirements are important and dates drive urgency', () => {
  assert.equal(normalizeQuadrantUrgentDays(3), 3);
  assert.equal(normalizeQuadrantUrgentDays('14'), 14);
  assert.equal(normalizeQuadrantUrgentDays(5), 7);
  assert.equal(normalizeQuadrantUrgentDays(undefined), 7);
  assert.equal(dateUrgency(task({ due: '2026-12-31' }), TODAY), true);
  assert.equal(dateUrgency(task({ due: '2027-01-06' }), TODAY), true);
  assert.equal(dateUrgency(task({ due: '2027-01-07' }), TODAY), false);
  assert.equal(dateUrgency(task({ due: '2026-12-20' }), TODAY), true);
  assert.equal(dateUrgency(task({ start: '2027-01-02' }), TODAY), true);
  assert.equal(dateUrgency(task({ dailyDate: '2026-12-30' }), TODAY), true);
  assert.equal(dateUrgency(task(), TODAY), false);
  assert.equal(dateUrgency(task({ due: '2027-01-01' }), TODAY, 3), true);
  assert.equal(dateUrgency(task({ due: '2027-01-03' }), TODAY, 3), false);

  assert.equal(taskQuadrant(task({ due: '2026-12-31' }), TODAY), 'q1');
  assert.equal(taskQuadrant(task({ due: '2027-02-01' }), TODAY), 'q2');
  assert.equal(taskQuadrant(task(), TODAY), 'q2');
});

test('quadrant display limit: defaults to 8 and supports 5/8/10/15/unlimited', () => {
  assert.equal(normalizeQuadrantMaxItems(undefined), 8);
  assert.equal(normalizeQuadrantMaxItems(5), 5);
  assert.equal(normalizeQuadrantMaxItems('10'), 10);
  assert.equal(normalizeQuadrantMaxItems(15), 15);
  assert.equal(normalizeQuadrantMaxItems(0), 0);
  assert.equal(normalizeQuadrantMaxItems(7), 8);

  const tasks = Array.from({ length: 12 }, (_, index) => index + 1);
  assert.deepEqual(limitQuadrantTasks(tasks, 0, false), { visible: tasks, hiddenCount: 0 });
  assert.deepEqual(limitQuadrantTasks(tasks, 8, false), {
    visible: [1, 2, 3, 4, 5, 6, 7, 8],
    hiddenCount: 4,
  });
  assert.deepEqual(limitQuadrantTasks(tasks, 8, true), { visible: tasks, hiddenCount: 4 });
  assert.deepEqual(limitQuadrantTasks(tasks, 15, false), { visible: tasks, hiddenCount: 0 });
});

test('explicit markers override date defaults', () => {
  assert.deepEqual(parseQuadrantMarkers('重要任务 ⏫'), { important: true, urgent: null });
  assert.deepEqual(parseQuadrantMarkers('低优先 🔽 🧊'), { important: false, urgent: false });
  assert.deepEqual(parseQuadrantMarkers('尖锐 🔺 🔥'), { important: true, urgent: true });
  assert.equal(taskQuadrant(task({ text: '紧急不重要 🔽 🔥' }), TODAY), 'q3');
  assert.equal(taskQuadrant(task({ text: '不重要也不紧急 🔽', due: '2027-02-01' }), TODAY), 'q4');
  assert.equal(taskQuadrant(task({ text: '手动不紧急 ⏫ 🧊', due: '2026-12-31' }), TODAY), 'q2');
  assert.equal(taskQuadrant(task({ text: '手动紧急 🔥' }), TODAY), 'q1');
  assert.equal(stripQuadrantMarkers('写周报 ⏫ 🔥 📅 2026-12-31').replace(/\s+/g, ' ').trim(), '写周报 📅 2026-12-31');
  assert.equal(quadrantFromFlags(false, true), 'q3');
  assert.equal(quadrantTitle('q4', true), '不重要不紧急');
});

test('dragging to a quadrant writes minimal markers before dates and keeps block ids', () => {
  assert.equal(
    applyQuadrantToLine('- [ ] 写周报', 'q1', false),
    '- [ ] 写周报 🔥',
  );
  assert.equal(
    applyQuadrantToLine('- [ ] 写周报', 'q2', false),
    '- [ ] 写周报',
  );
  assert.equal(
    applyQuadrantToLine('- [ ] 写周报 📅 2026-12-31', 'q2', true),
    '- [ ] 写周报 🧊 📅 2026-12-31',
  );
  assert.equal(
    applyQuadrantToLine('- [ ] 写周报 📅 2026-12-31', 'q1', true),
    '- [ ] 写周报 📅 2026-12-31',
  );
  assert.equal(
    applyQuadrantToLine('- [ ] 写周报 ⏫ 🔥 📅 2026-12-31', 'q2', true),
    '- [ ] 写周报 ⏫ 🧊 📅 2026-12-31',
  );
  assert.equal(
    applyQuadrantToLine('  - [ ] 子任务 ^abc123', 'q4', false),
    '  - [ ] 子任务 🔽 ^abc123',
  );
  assert.equal(
    applyQuadrantToLine('- [ ] 周报 ⏫ 🔥', 'q4', false),
    '- [ ] 周报 🔽',
  );
});

test('removing quadrant markers restores the plain task line', () => {
  assert.equal(
    removeQuadrantFromLine('- [ ] 写周报 ⏫ 🔥 📅 2026-12-31 ^id1'),
    '- [ ] 写周报 📅 2026-12-31 ^id1',
  );
  assert.equal(
    removeQuadrantFromLine('  - [ ] 子任务 🔽 🧊'),
    '  - [ ] 子任务',
  );
});
