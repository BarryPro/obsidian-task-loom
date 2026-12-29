import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SETTINGS } from '../src/types.ts';
import {
  isDroppableBoardBucket,
  normalizeTouchDragSetting,
} from '../src/views/touch-drag.ts';

test('touch drag defaults on and only an explicit false disables it', () => {
  assert.equal(DEFAULT_SETTINGS.touchDrag, true);
  assert.equal(normalizeTouchDragSetting(undefined), true);
  assert.equal(normalizeTouchDragSetting(true), true);
  assert.equal(normalizeTouchDragSetting('false'), true);
  assert.equal(normalizeTouchDragSetting(false), false);
});

test('touch drag accepts all board drop buckets except overdue', () => {
  assert.equal(isDroppableBoardBucket('today'), true);
  assert.equal(isDroppableBoardBucket('this-week'), true);
  assert.equal(isDroppableBoardBucket('no-date'), true);
  assert.equal(isDroppableBoardBucket('done'), true);
  assert.equal(isDroppableBoardBucket('overdue'), false);
  assert.equal(isDroppableBoardBucket('unknown'), false);
  assert.equal(isDroppableBoardBucket(undefined), false);
});
