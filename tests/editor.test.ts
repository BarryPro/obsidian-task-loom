import assert from 'node:assert/strict';
import test from 'node:test';
import { changeIndent } from '../src/editor.ts';

test('indents a collapsed line and keeps the caret at the end of the text', () => {
  const state = { value: '- [ ] 需求\n- [ ] 另一条', selectionStart: 6, selectionEnd: 6 };
  const next = changeIndent(state, false);
  assert.equal(next.value, '  - [ ] 需求\n- [ ] 另一条');
  assert.equal(next.selectionStart, 8);
  assert.equal(next.selectionEnd, 8);
});

test('indents every line touched by a multi-line selection', () => {
  const value = 'head\n- [ ] a\n  - [ ] b\ntail';
  const start = value.indexOf('- [ ] a');
  const end = value.indexOf('- [ ] b') + '- [ ] b'.length;
  const next = changeIndent({ value, selectionStart: start, selectionEnd: end }, false);
  assert.equal(next.value, 'head\n  - [ ] a\n    - [ ] b\ntail');
  assert.equal(next.value.slice(next.selectionStart, next.selectionEnd), '- [ ] a\n    - [ ] b');
});

test('outdents spaces and tabs up to one indent unit', () => {
  const value = '    - [ ] a\n\t- [ ] b\n- [ ] c';
  const next = changeIndent(
    { value, selectionStart: 0, selectionEnd: value.length },
    true,
  );
  assert.equal(next.value, '  - [ ] a\n- [ ] b\n- [ ] c');
  assert.equal(next.selectionStart, 0);
  assert.equal(next.selectionEnd, next.value.length);
});

test('outdent without leading whitespace is a no-op', () => {
  const state = { value: '- [ ] a\n- [ ] b', selectionStart: 3, selectionEnd: 15 };
  const next = changeIndent(state, true);
  assert.deepEqual(next, state);
});

test('indenting the final line without a trailing newline updates the whole value', () => {
  const next = changeIndent({ value: '- [ ] last', selectionStart: 0, selectionEnd: 10 }, false);
  assert.equal(next.value, '  - [ ] last');
  assert.equal(next.selectionStart, 2);
  assert.equal(next.selectionEnd, 12);
});
