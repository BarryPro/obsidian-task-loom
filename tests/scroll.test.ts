import test from 'node:test';
import assert from 'node:assert/strict';
import { centerScrollTop } from '../src/scroll.ts';

test('centerScrollTop centers an item inside the scroll container', () => {
  assert.equal(centerScrollTop(0, 600, 2000, 1000, 40), 720);
});

test('centerScrollTop clamps to the top and bottom', () => {
  assert.equal(centerScrollTop(0, 600, 2000, 100, 40), 0);
  assert.equal(centerScrollTop(0, 600, 2000, 2200, 40), 1400);
});

test('centerScrollTop handles content shorter than the viewport', () => {
  assert.equal(centerScrollTop(0, 600, 400, 100, 40), 0);
});
