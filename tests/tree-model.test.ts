import assert from 'node:assert/strict';
import test from 'node:test';
import { parseDailyNote } from '../src/daily.ts';
import { isRequirement, parseMarkdownTasks } from '../src/parser.ts';
import {
  groupDailyRequirementsByDate,
  groupRequirementsBySection,
  projectCollapseKey,
  sectionPathOf,
} from '../src/views/tree-model.ts';

test('groups requirements by the deepest heading while preserving document order', () => {
  const content = [
    '## 任务清单',
    '',
    '### 主线 A · 底座',
    '- [ ] A1',
    '- [ ] A2',
    '  - [ ] A2 child',
    '',
    '### 主线 B · 接入',
    '- [ ] B1',
  ].join('\n');
  const note = parseMarkdownTasks(content, 'p/Proj/Proj.md', 'Proj', 'p/Proj');
  const requirements = note.tasks.filter(isRequirement);
  const groups = groupRequirementsBySection(requirements, 'Proj');

  assert.equal(groups.length, 2);
  assert.deepEqual(groups.map((group) => group.label), ['主线 A · 底座', '主线 B · 接入']);
  assert.equal(groups[0]?.fullLabel, '任务清单 / 主线 A · 底座');
  assert.deepEqual(groups[0]?.tasks.map((task) => task.displayText), ['A1', 'A2']);
  assert.deepEqual(groups[1]?.tasks.map((task) => task.displayText), ['B1']);
  assert.deepEqual(sectionPathOf(requirements[0]!), ['任务清单', '主线 A · 底座']);
  assert.notEqual(projectCollapseKey('Proj'), groups[0]?.key);
});

test('keeps headingless tasks unlabeled and prefixes note titles from other notes', () => {
  const home = parseMarkdownTasks(
    ['- [ ] 无章节任务'].join('\n'),
    'p/Proj/Proj.md',
    'Proj',
    'p/Proj',
  );
  const homeGroups = groupRequirementsBySection(home.tasks.filter(isRequirement), 'Proj');
  assert.equal(homeGroups.length, 1);
  assert.equal(homeGroups[0]?.label, '');

  const extra = parseMarkdownTasks(
    ['## 推进中', '- [ ] 外部笔记任务'].join('\n'),
    'p/Proj/任务清单.md',
    'Proj',
    'p/Proj',
  );
  const extraGroups = groupRequirementsBySection(extra.tasks.filter(isRequirement), 'Proj');
  assert.equal(extraGroups.length, 1);
  assert.equal(extraGroups[0]?.label, '推进中');
  assert.equal(extraGroups[0]?.fullLabel, '任务清单 / 推进中');
});

test('defaults old nodes without sectionPath by splitting section text', () => {
  const note = parseMarkdownTasks(
    ['## 当前行动', '- [ ] 任务'].join('\n'),
    'p/Proj/Proj.md',
    'Proj',
    'p/Proj',
  );
  const task = note.tasks[0]!;
  task.sectionPath = [];
  assert.deepEqual(sectionPathOf(task), ['当前行动']);
});

test('groups daily and Thino tasks by date in descending order', () => {
  const older = parseDailyNote(
    ['- 10:00 memo', '\t- [ ] old task'].join('\n'),
    'daily/2026-12-27.md',
    '2026-12-27',
    'daily',
  );
  const newer = parseDailyNote(
    [
      '### Logseq & #Todo',
      '- [ ] new todo',
      '- 11:30 memo',
      '\t- [ ] new thino task',
    ].join('\n'),
    'daily/2026-12-28.md',
    '2026-12-28',
    'daily',
  );
  const tasks = [...older.tasks, ...newer.tasks].filter(isRequirement);
  const groups = groupDailyRequirementsByDate(tasks);
  assert.deepEqual(groups.map((group) => group.label), ['2026-12-28', '2026-12-27']);
  assert.deepEqual(
    groups[0]?.tasks.map((task) => task.displayText),
    ['new todo', 'new thino task'],
  );
  assert.equal(groups[0]?.notePath, 'daily/2026-12-28.md');
});
