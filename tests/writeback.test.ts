import assert from 'node:assert/strict';
import test from 'node:test';
import {
  removeTaskBlock,
  rewriteLine,
  setDueDateInLine,
  toggleCheckboxInLine,
} from '../src/writeback.ts';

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
