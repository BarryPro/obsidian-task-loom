import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOARD_BUCKETS,
  boardBucketLabel,
  defaultBoardBucketLabel,
  normalizeBoardLabel,
  normalizeBoardLabels,
} from '../src/board.ts';

test('board labels fall back to localized defaults and accept overrides', () => {
  assert.equal(defaultBoardBucketLabel('overdue', true), '已逾期');
  assert.equal(defaultBoardBucketLabel('this-week', false), 'This week');
  assert.equal(
    boardBucketLabel('later', { later: '稍后' }, true),
    '稍后',
  );
  assert.equal(
    boardBucketLabel('no-date', { 'no-date': '   ' }, true),
    '未排期',
  );
});

test('board label overrides are trimmed, bounded, and restricted to known buckets', () => {
  assert.equal(normalizeBoardLabel('  本周   必做  '), '本周 必做');
  assert.equal(normalizeBoardLabel('a'.repeat(40)).length, 24);
  assert.deepEqual(
    normalizeBoardLabels({
      today: '  TODAY  ',
      later: '   ',
      unknown: '忽略',
    }),
    { today: 'TODAY' },
  );
  assert.deepEqual(normalizeBoardLabels(['today']), {});
  assert.equal(BOARD_BUCKETS.length, 7);
});
