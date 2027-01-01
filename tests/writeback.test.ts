import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearQuadrantInLine,
  extractTaskBlock,
  removeTaskBlock,
  rewriteLine,
  setDateRangeInLine,
  setQuadrantInLine,
  setDueDateInLine,
  setScheduleInLine,
  setTimeInLine,
  toggleCheckboxInLine,
} from '../src/writeback.ts';

test('quadrant writeback only touches task lines and keeps dates intact', () => {
  assert.equal(
    setQuadrantInLine('- [ ] 写周报 📅 2026-12-31', 'q3', false),
    '- [ ] 写周报 🔽 🔥 📅 2026-12-31',
  );
  assert.equal(setQuadrantInLine('not a task', 'q1', false), null);
  assert.equal(
    clearQuadrantInLine('- [ ] 写周报 🔽 🔥 📅 2026-12-31'),
    '- [ ] 写周报 📅 2026-12-31',
  );
  assert.equal(clearQuadrantInLine('not a task'), null);
});

test('toggles an open checkbox to checked and back', () => {
  const open = '- [ ] 需求一 #需求';
  const checked = toggleCheckboxInLine(open);
  assert.equal(checked, '- [x] 需求一 #需求');
  assert.equal(toggleCheckboxInLine(checked ?? ''), open);
  assert.equal(toggleCheckboxInLine('- [X] task', false), '- [ ] task');
  assert.equal(toggleCheckboxInLine('- [ ] task', true), '- [x] task');
  assert.equal(toggleCheckboxInLine('- [x] task', true), '- [x] task');
  assert.equal(toggleCheckboxInLine('not a task'), null);
});

test('adds, replaces and clears a due date without losing tags or block ids', () => {
  assert.equal(
    setDueDateInLine('- [ ] 需求一 #需求', '2026-12-30'),
    '- [ ] 需求一 #需求 📅 2026-12-30',
  );
  assert.equal(
    setDueDateInLine('- [ ] 需求一 📅 2026-12-30', '2027-01-05'),
    '- [ ] 需求一 📅 2027-01-05',
  );
  assert.equal(
    setDueDateInLine('- [ ] 需求一 📅 2026-12-30', null),
    '- [ ] 需求一',
  );
  assert.equal(
    setDueDateInLine('- [ ] 需求一 #需求 ^block-1', '2026-12-30'),
    '- [ ] 需求一 #需求 📅 2026-12-30 ^block-1',
  );
  assert.equal(
    setDueDateInLine('- [ ] 需求一 📅 2026-12-30 ^block-1', null),
    '- [ ] 需求一 ^block-1',
  );
  assert.equal(setDueDateInLine('- [ ] task', '2026-02-30'), null);
});

test('adds, replaces and clears a leading time range', () => {
  assert.equal(
    setTimeInLine('- [ ] 需求一', '9:00', '10:00'),
    '- [ ] 09:00–10:00 需求一',
  );
  assert.equal(
    setTimeInLine('- [ ] 需求一 #需求', '14:30', null),
    '- [ ] 14:30 需求一 #需求',
  );
  assert.equal(
    setTimeInLine('- [ ] 09:10–11:40 逛植物馆 📅 2026-12-30 ^block-1', '13:00', '15:00'),
    '- [ ] 13:00–15:00 逛植物馆 📅 2026-12-30 ^block-1',
  );
  assert.equal(
    setTimeInLine('- [ ] 09:00 开会', null),
    '- [ ] 开会',
  );
  assert.equal(
    setTimeInLine('  - [ ] 09:00–10:00 子项', '10:00', '11:00'),
    '  - [ ] 10:00–11:00 子项',
  );
  assert.equal(
    setTimeInLine('- [ ] 夜班', '23:00', '24:00'),
    '- [ ] 23:00–24:00 夜班',
  );
  assert.equal(setTimeInLine('- [ ] task', '10:00', '09:00'), null);
  assert.equal(setTimeInLine('- [ ] task', '25:00', null), null);
  assert.equal(setTimeInLine('not a task', '09:00', '10:00'), null);
});

test('edits date ranges between single-day and multi-day', () => {
  assert.equal(
    setDateRangeInLine('- [ ] 需求一', '2027-01-01', '2027-01-01'),
    '- [ ] 需求一 📅 2027-01-01',
  );
  assert.equal(
    setDateRangeInLine('- [ ] 需求一 📅 2027-01-01', '2027-01-01', '2027-01-03'),
    '- [ ] 需求一 ⏳ 2027-01-01 📅 2027-01-03',
  );
  assert.equal(
    setDateRangeInLine('- [ ] 需求一 ⏳ 2027-01-01 📅 2027-01-03', null, '2027-01-02'),
    '- [ ] 需求一 📅 2027-01-02',
  );
  assert.equal(
    setDueDateInLine('- [ ] 需求一 ⏳ 2027-01-01 📅 2027-01-03', '2027-01-04'),
    '- [ ] 需求一 📅 2027-01-04',
  );
  assert.equal(
    setDateRangeInLine('- [ ] 需求一 📅 2027-01-01 ^block-1', null, null),
    '- [ ] 需求一 ^block-1',
  );
  assert.equal(setDateRangeInLine('- [ ] 任务', '2027-01-03', '2027-01-01'), null);
  assert.equal(setDateRangeInLine('- [ ] 任务', null, '2027-02-30'), null);
});

test('writes a complete date and time range in one pass', () => {
  assert.equal(
    setScheduleInLine('- [ ] 09:00–10:00 任务一 📅 2027-01-01', {
      startDate: '2027-01-01',
      endDate: '2027-01-03',
      startTime: '13:45',
      endTime: '15:30',
    }),
    '- [ ] 13:45–15:30 任务一 ⏳ 2027-01-01 📅 2027-01-03',
  );
  assert.equal(
    setScheduleInLine('- [ ] 13:45–15:30 任务一 ⏳ 2027-01-01 📅 2027-01-03', {
      startDate: null,
      endDate: '2027-01-03',
      startTime: null,
      endTime: null,
    }),
    '- [ ] 任务一 📅 2027-01-03',
  );
  assert.equal(
    setScheduleInLine('- [ ] 任务一 ⏳ 2027-01-01 📅 2027-01-02', {
      startDate: '2027-01-01',
      endDate: '2027-01-02',
      startTime: '23:00',
      endTime: '01:00',
    }),
    '- [ ] 23:00–01:00 任务一 ⏳ 2027-01-01 📅 2027-01-02',
  );
  assert.equal(
    setScheduleInLine('- [ ] 任务一 📅 2027-01-01', {
      startDate: '2027-01-01',
      endDate: '2027-01-01',
      startTime: '23:00',
      endTime: '01:00',
    }),
    null,
  );
});

test('extracts a task block while removing it from the source note', () => {
  const content = [
    '### Logseq & #Todo',
    '- [ ] 需求一',
    '  - [ ] checklist 1',
    '- [ ] 需求二',
  ].join('\n');
  const extracted = extractTaskBlock(content, 1, '- [ ] 需求一');
  assert.deepEqual(extracted, {
    content: '### Logseq & #Todo\n- [ ] 需求二',
    block: ['- [ ] 需求一', '  - [ ] checklist 1'],
  });
  assert.equal(extractTaskBlock(content, 1, '- [ ] stale'), null);
});

test('rewrites only the matching line and preserves CRLF', () => {
  const content = 'head\r\n- [ ] task\r\ntail\r\n';
  const next = rewriteLine(content, 1, '- [ ] task', (line) => toggleCheckboxInLine(line));
  assert.equal(next, 'head\r\n- [x] task\r\ntail\r\n');

  const unchangedOtherLines = rewriteLine(
    'head\r\n- [ ] task\r\n- [ ] task\r\n',
    1,
    '- [x] stale',
    (line) => toggleCheckboxInLine(line),
  );
  assert.equal(unchangedOtherLines, null);
});

test('falls back to a unique matching line when line numbers shifted', () => {
  const content = [
    'new line inserted',
    '## 需求',
    '- [ ] unique task',
    '- [ ] other task',
  ].join('\n');
  const next = rewriteLine(
    content,
    0,
    '- [ ] unique task',
    (line) => setDueDateInLine(line, '2026-12-31'),
  );
  assert.equal(
    next,
    [
      'new line inserted',
      '## 需求',
      '- [ ] unique task 📅 2026-12-31',
      '- [ ] other task',
    ].join('\n'),
  );
});

test('removes a task line together with its indented checklist subtree', () => {
  const content = [
    '## 当前需求',
    '- [ ] 需求一',
    '  - [ ] checklist 1',
    '    - [ ] checklist 1.1',
    '  - [ ] checklist 2',
    '- [ ] 需求二 📅 2027-01-02',
  ].join('\n');
  assert.equal(
    removeTaskBlock(content, 1, '- [ ] 需求一'),
    [
      '## 当前需求',
      '- [ ] 需求二 📅 2027-01-02',
    ].join('\n'),
  );
});

test('removes only the selected checklist item and its nested children', () => {
  const content = [
    '- [ ] 需求一',
    '  - [ ] checklist 1',
    '    - [ ] 子项',
    '  - [ ] checklist 2',
  ].join('\n');
  assert.equal(
    removeTaskBlock(content, 2, '    - [ ] 子项'),
    [
      '- [ ] 需求一',
      '  - [ ] checklist 1',
      '  - [ ] checklist 2',
    ].join('\n'),
  );
});

test('removes blank lines inside a deleted subtree but keeps the following separator', () => {
  const content = [
    '## 当前需求',
    '- [ ] 需求一',
    '',
    '  - [ ] checklist 1',
    '',
    '- [ ] 需求二',
  ].join('\n');
  assert.equal(
    removeTaskBlock(content, 1, '- [ ] 需求一'),
    ['## 当前需求', '', '- [ ] 需求二'].join('\n'),
  );
});

test('removes a task line while preserving CRLF and other daily content', () => {
  const content = '### Logseq & #Todo\r\n- [ ] 测试 ⏳ 2026-12-31 📅 2027-01-02\r\n- [ ] 另一条\r\n';
  assert.equal(
    removeTaskBlock(content, 1, '- [ ] 测试 ⏳ 2026-12-31 📅 2027-01-02'),
    '### Logseq & #Todo\r\n- [ ] 另一条\r\n',
  );
});

test('refuses to delete non-task lines or ambiguous stale lines', () => {
  assert.equal(removeTaskBlock('just text\nplain line', 0, 'just text'), null);
  assert.equal(
    removeTaskBlock('- [ ] same\n- [ ] same', 0, '- [ ] stale'),
    null,
  );
  assert.equal(removeTaskBlock('- [ ] only', 5, '- [ ] only'), '');
});

test('does not write when the target line cannot be matched uniquely', () => {
  const content = '- [ ] a\n- [ ] b';
  assert.equal(
    rewriteLine(content, 0, '- [ ] missing', (line) => toggleCheckboxInLine(line)),
    null,
  );
  assert.equal(
    rewriteLine('- [ ] a\n- [ ] a', 0, '- [x] stale', (line) => toggleCheckboxInLine(line)),
    null,
  );
});
