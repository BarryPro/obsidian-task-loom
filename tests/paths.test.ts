import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isExcludedPath,
  isPathInside,
  normalizeFolderPath,
  projectOfPath,
} from '../src/paths.ts';
import { DEFAULT_SETTINGS } from '../src/types.ts';

test('normalizes folder paths and respects path boundaries', () => {
  assert.equal(normalizeFolderPath('/1-Projects 项目//A/'), '1-Projects 项目/A');
  assert.equal(normalizeFolderPath(''), '');
  assert.equal(isPathInside('1-Projects 项目/A/A.md', '1-Projects 项目'), true);
  assert.equal(isPathInside('1-Projects 项目2/A.md', '1-Projects 项目'), false);
  assert.equal(isPathInside('anything.md', ''), true);
});

test('extracts the first folder as the project and skips root-level notes', () => {
  assert.equal(
    projectOfPath('1-Projects 项目/示例项目/示例项目.md', '1-Projects 项目'),
    '示例项目',
  );
  assert.equal(
    projectOfPath('1-Projects 项目/项目日程.base', '1-Projects 项目'),
    null,
  );
  assert.equal(
    projectOfPath('2-Areas 领域/A/x.md', '1-Projects 项目'),
    null,
  );
});

test('always skips hidden directories and default privacy/template exclusions', () => {
  const excluded = DEFAULT_SETTINGS.excludedFolders;
  assert.equal(isExcludedPath('2-Areas 领域/260-Finance 财务/bill.md', excluded), true);
  assert.equal(isExcludedPath('2-Areas 领域/280-Relationship 人脉/person.md', excluded), true);
  assert.equal(isExcludedPath('5-Template 模板/项目模板.md', excluded), true);
  assert.equal(isExcludedPath('2-Areas 领域/260-Finance 财务2/ok.md', excluded), false);
  assert.equal(isExcludedPath('.obsidian/plugins/task-loom/main.js', []), true);
  assert.equal(isExcludedPath('1-Projects 项目/A/A.md', excluded), false);
});
