import assert from 'node:assert/strict';
import test from 'node:test';
import {
  directChildren,
  displayTextFromTaskText,
  isRequirement,
  parseMarkdownTasks,
  taskMap,
  taskProgress,
} from '../src/parser.ts';

test('parses multiple checkbox tasks in one file into project hierarchy', () => {
  const content = [
    '# 示例项目',
    '',
    '## 当前行动',
    '',
    '- [ ] 需求：完成首页改版 📅 2026-12-30 #需求',
    '  - [ ] 确认各页面负责人',
    '  - [ ] 输出改版排期 ⏳ 2026-12-29',
    '    - [x] 定稿视觉稿',
    '- [x] 需求：上线新版本',
    '',
    '```md',
    '- [ ] 代码块里的示例不算任务',
    '```',
    '',
    '### 子节',
    '1. [ ] 需求：整理复盘',
  ].join('\n');

  const note = parseMarkdownTasks(
    content,
    '1-Projects 项目/示例项目/示例项目.md',
    '示例项目',
    '1-Projects 项目/示例项目',
  );

  assert.equal(note.noteTitle, '示例项目');
  assert.equal(note.tasks.length, 6);
  const requirements = note.tasks.filter(isRequirement);
  assert.equal(requirements.length, 3);
  assert.deepEqual(
    requirements.map((task) => task.displayText),
    ['需求：完成首页改版', '需求：上线新版本', '需求：整理复盘'],
  );

  const first = requirements[0];
  assert.ok(first);
  assert.equal(first.due, '2026-12-30');
  assert.equal(first.completedDate, null);
  assert.equal(first.section, '当前行动');
  assert.equal(first.checked, false);

  const second = requirements[1];
  assert.ok(second);
  assert.equal(second.checked, true);

  const third = requirements[2];
  assert.ok(third);
  assert.equal(third.section, '当前行动 / 子节');

  const map = taskMap(note.tasks);
  const children = directChildren(first, map);
  assert.equal(children.length, 2);
  assert.equal(children[0]?.due, null);
  assert.equal(children[1]?.start, '2026-12-29');
  assert.equal(children[1]?.depth, 1);

  const grandchild = note.tasks.find((task) => task.displayText === '定稿视觉稿');
  assert.ok(grandchild);
  assert.equal(grandchild.checked, true);
  assert.equal(grandchild.depth, 2);
  assert.equal(grandchild.parentId, children[1]?.id);

  assert.deepEqual(taskProgress(first, map), { done: 1, total: 3 });
  assert.equal(taskProgress(second, map).total, 0);
});

test('ignores fenced code and keeps dates only when valid', () => {
  const content = [
    '~~~',
    '- [ ] fenced with tildes',
    '~~~',
    '- [ ] 有效日期 📅 2026-02-28 🛫 2026-02-01',
    '- [ ] 无效日期 📅 2026-02-30',
  ].join('\n');
  const note = parseMarkdownTasks(content, 'p/Project/Project.md', 'Project', 'p/Project');
  assert.equal(note.tasks.length, 2);
  assert.equal(note.tasks[0]?.due, '2026-02-28');
  assert.equal(note.tasks[0]?.start, '2026-02-01');
  assert.equal(note.tasks[1]?.due, null);
});

test('simplifies wikilinks, markdown links and inline formatting for display', () => {
  const text = displayTextFromTaskText(
    '跟进 [[notes/topic|知识管理]] 与 **重点** [文档](https://example.com) #需求',
  );
  assert.equal(text, '跟进 知识管理 与 重点 文档');
});

test('parses completion dates and strips quadrant markers from display text', () => {
  const content = [
    '- [x] 已完成的需求 ✅ 2026-12-20 ⏫ 🔥',
    '- [ ] 低优先任务 🔽 🧊 📅 2026-12-31',
  ].join('\n');
  const note = parseMarkdownTasks(content, 'p/Project/Project.md', 'Project', 'p/Project');
  assert.equal(note.tasks[0]?.completedDate, '2026-12-20');
  assert.equal(note.tasks[0]?.displayText, '已完成的需求');
  assert.equal(note.tasks[1]?.displayText, '低优先任务');
  assert.equal(note.tasks[1]?.due, '2026-12-31');
});

test('a task indented under another task belongs to its parent; headings reset the stack', () => {
  const content = [
    '## A',
    '- [ ] parent',
    '  - [ ] child',
    '## B',
    '  - [ ] still top-level after heading reset',
  ].join('\n');
  const note = parseMarkdownTasks(content, 'p/Project/Project.md', 'Project', 'p/Project');
  assert.equal(note.tasks.length, 3);
  assert.equal(note.tasks[1]?.parentId, note.tasks[0]?.id);
  assert.equal(note.tasks[2]?.parentId, null);
  assert.equal(note.tasks[2]?.section, 'B');
});

test('parses leading time prefixes without treating mid-title times as schedules', () => {
  const content = [
    '- [ ] 09:00–10:00 需求评审 📅 2026-12-31',
    '- [ ] 14:30 写周报',
    '- [ ] 截止时间 18:00 提交',
  ].join('\n');
  const note = parseMarkdownTasks(content, 'p/Project/Project.md', 'Project', 'p/Project');
  assert.equal(note.tasks[0]?.timeStart, '09:00');
  assert.equal(note.tasks[0]?.timeEnd, '10:00');
  assert.equal(note.tasks[0]?.due, '2026-12-31');
  assert.equal(note.tasks[1]?.timeStart, '14:30');
  assert.equal(note.tasks[1]?.timeEnd, null);
  assert.equal(note.tasks[2]?.timeStart, null);
});
