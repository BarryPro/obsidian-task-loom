import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendThinoMemo,
  fillDailyTemplate,
  insertDailyScheduledTask,
  insertDailyTodoTask,
  insertProjectRequirement,
} from '../src/capture.ts';

test('appends a Thino memo or a nested task in Thino format', () => {
  const base = '# 2026-12-30\n\n### Logseq & #Todo\n';
  const memo = appendThinoMemo(base, {
    time: '09:15',
    text: '买牛奶',
    asTask: false,
  });
  assert.match(memo, /- 09:15 买牛奶\n$/);

  const task = appendThinoMemo(base, {
    time: '09:15',
    text: '跟进接口\n补充细节',
    asTask: true,
  });
  assert.match(task, /- 09:15\n\t- \[ \] 跟进接口\n\t {2}补充细节\n$/);
});

test('inserts a daily todo right below Logseq & #Todo and creates it if missing', () => {
  const existing = [
    '# 2026-12-30',
    '',
    '### Logseq & #Todo',
    '',
    '<!-- agent-daily-todo:start:x -->',
    '<!-- agent-daily-todo:end:x -->',
  ].join('\n');
  const next = insertDailyTodoTask(existing, '写周报');
  assert.match(
    next,
    /### Logseq & #Todo\n{2}- \[ \] 写周报\n{2}<!-- agent-daily-todo:start:x -->/,
  );

  const created = insertDailyTodoTask('# 2026-12-30\n', '写周报');
  assert.match(created, /### Logseq & #Todo\n{2}- \[ \] 写周报/);
});

test('inserts project requirements into the section with the most tasks', () => {
  const content = [
    '# 项目',
    '',
    '## 资料',
    '- 普通资料',
    '',
    '## 任务清单',
    '',
    '- [ ] 已有任务',
    '  - [ ] 子项',
    '',
    '## 记录',
    '普通文字',
  ].join('\n');
  const next = insertProjectRequirement(content, '新需求');
  assert.match(
    next,
    /## 任务清单\n{2}- \[ \] 已有任务\n {2}- \[ \] 子项\n{2}- \[ \] 新需求\n{2}## 记录/,
  );
});

test('preserves CRLF and ignores fenced examples when choosing a section', () => {
  const content = [
    '## 说明',
    '```md',
    '- [ ] 示例任务',
    '- [ ] 示例任务二',
    '```',
    '',
    '## 当前行动',
    '- [ ] 真实任务',
    '',
  ].join('\r\n');
  const next = insertProjectRequirement(content, '新增');
  assert.ok(next.includes('\r\n'));
  assert.match(next, /## 当前行动\r\n- \[ \] 真实任务\r\n\r\n- \[ \] 新增/);
  assert.ok(next.indexOf('- [ ] 新增') > next.indexOf('## 当前行动'));
});

test('adds start and due markers when creating a scheduled project requirement', () => {
  const content = [
    '## 任务清单',
    '',
    '- [ ] 已有任务',
    '',
  ].join('\n');
  const range = insertProjectRequirement(content, '规划两周迭代', {
    start: '2026-12-29',
    end: '2027-01-05',
  });
  assert.match(range, /- \[ \] 规划两周迭代 ⏳ 2026-12-29 📅 2027-01-05/);

  const single = insertProjectRequirement(content, '单日任务', {
    start: '2026-12-30',
    end: '2026-12-30',
  });
  assert.match(single, /- \[ \] 单日任务 📅 2026-12-30/);

  const reversed = insertProjectRequirement(content, '纠正顺序', {
    start: '2027-01-05',
    end: '2026-12-29',
  });
  assert.match(reversed, /- \[ \] 纠正顺序 ⏳ 2026-12-29 📅 2027-01-05/);
});

test('fills Obsidian date and time placeholders in a daily template', () => {
  const template = '# {{date:YYYY-MM-DD}}\n\n{{time}}\n{{date}}';
  assert.equal(
    fillDailyTemplate(template, '2026-12-30', '09:15'),
    '# 2026-12-30\n\n09:15\n2026-12-30',
  );
});

test('writes single-day and multi-day scheduled tasks into the daily #Todo section', () => {
  const base = [
    '# 2026-12-31',
    '',
    '### Logseq & #Todo',
    '',
    '- [ ] 已有待办',
    '',
  ].join('\n');

  const range = insertDailyScheduledTask(base, '跨天规划', '2026-12-31', '2027-01-03');
  assert.match(
    range,
    /### Logseq & #Todo\n{2}- \[ \] 跨天规划 ⏳ 2026-12-31 📅 2027-01-03\n{2}- \[ \] 已有待办/,
  );

  const single = insertDailyScheduledTask(base, '单日整理', '2027-01-01', '2027-01-01');
  assert.match(single, /- \[ \] 单日整理 📅 2027-01-01/);

  const reversed = insertDailyScheduledTask(base, '纠正顺序', '2027-01-03', '2026-12-31');
  assert.match(reversed, /- \[ \] 纠正顺序 ⏳ 2026-12-31 📅 2027-01-03/);
});
