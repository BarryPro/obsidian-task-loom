import assert from 'node:assert/strict';
import test from 'node:test';
import {
  dailyDateFromPath,
  isDailyDateInRange,
  parseDailyNote,
} from '../src/daily.ts';
import { directChildren, isRequirement, taskMap } from '../src/parser.ts';

test('parses daily #Todo and Thino checkboxes while skipping generated blocks', () => {
  const content = [
    '---',
    '运动: false',
    '---',
    '# 2026-12-28',
    '',
    '### Logseq & #Todo',
    '',
    '- [ ] 手写待办 📅 2026-12-29',
    '  - [ ] 子项',
    '',
    '<!-- agent-daily-todo:start:abc -->',
    '- 09:00 · 新会话',
    '  - [x] 自动会话任务',
    '<!-- agent-daily-todo:end:abc -->',
    '',
    '## GitHub 热门项目（自动汇总）',
    '<!-- gh-digest:2026-12-28 -->',
    '- [ ] 自动阅读任务',
    '<!-- /gh-digest:2026-12-28 -->',
    '',
    '## 其他手写',
    '- [ ] 其他手写任务',
    '',
    '- 17:10 万擎接口是否不实名就不让请求接口？',
    '- 17:35 ',
    '\t- [ ] 服务开通接口触发开通漏洞处理',
    '\t  - [ ] 确认影响范围',
  ].join('\n');

  const note = parseDailyNote(
    content,
    'daily/2026-12-28.md',
    '2026-12-28',
    'daily',
  );
  assert.equal(note.project, '__daily__');
  assert.equal(note.noteTitle, '2026-12-28');
  assert.equal(note.tasks.length, 5);
  assert.deepEqual(
    note.tasks.map((task) => task.displayText),
    [
      '手写待办',
      '子项',
      '其他手写任务',
      '服务开通接口触发开通漏洞处理',
      '确认影响范围',
    ],
  );

  const todo = note.tasks[0]!;
  assert.equal(todo.source, 'daily');
  assert.equal(todo.dailyKind, 'todo');
  assert.equal(todo.due, '2026-12-29');
  assert.equal(todo.dailyDate, '2026-12-28');
  assert.equal(isRequirement(todo), true);

  const map = taskMap(note.tasks);
  const children = directChildren(todo, map);
  assert.equal(children.length, 1);
  assert.equal(children[0]?.dailyKind, 'todo');

  const noteTask = note.tasks.find((task) => task.displayText === '其他手写任务');
  assert.equal(noteTask?.dailyKind, 'note');
  assert.equal(noteTask?.section, '其他手写');

  const thinoTask = note.tasks.find((task) => task.displayText === '服务开通接口触发开通漏洞处理');
  assert.ok(thinoTask);
  assert.equal(thinoTask.dailyKind, 'thino');
  assert.equal(thinoTask.memoTime, '17:35');
  assert.equal(thinoTask.memoText, '');
  assert.equal(isRequirement(thinoTask), true);
  assert.equal(directChildren(thinoTask, map).length, 1);

  assert.equal(note.tasks.some((task) => task.displayText.includes('自动')), false);
});

test('respects Thino and daily checkbox toggles', () => {
  const content = [
    '### Logseq & #Todo',
    '- [ ] todo task',
    '- 10:05 memo text',
    '\t- [ ] thino task',
    '## Notes',
    '- [ ] note task',
  ].join('\n');
  const noThino = parseDailyNote(content, '2026-12-28.md', '2026-12-28', '', {
    includeThino: false,
  });
  assert.equal(noThino.tasks.some((task) => task.dailyKind === 'thino'), false);
  assert.equal(noThino.tasks.length, 2);

  const noLogseq = parseDailyNote(content, '2026-12-28.md', '2026-12-28', '', {
    includeLogseq: false,
  });
  assert.equal(noLogseq.tasks.some((task) => task.dailyKind === 'todo'), false);
  assert.equal(noLogseq.tasks.length, 2);
});

test('detects daily note names and date ranges', () => {
  assert.equal(dailyDateFromPath('daily/2026-12-28.md'), '2026-12-28');
  assert.equal(dailyDateFromPath('daily/notes.md'), null);
  assert.equal(isDailyDateInRange('2026-12-01', '2026-12-30', 'recent-30'), true);
  assert.equal(isDailyDateInRange('2026-11-30', '2026-12-30', 'recent-30'), false);
  assert.equal(isDailyDateInRange('2025-01-01', '2026-12-30', 'all'), true);
});
