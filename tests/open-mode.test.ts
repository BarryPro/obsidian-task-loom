import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hasOpenModifier,
  normalizeOpenFileMode,
  shouldOpenInDrawer,
} from '../src/open-mode.ts';

test('normalizes open mode and defaults to drawer', () => {
  assert.equal(normalizeOpenFileMode('drawer'), 'drawer');
  assert.equal(normalizeOpenFileMode('tab'), 'tab');
  assert.equal(normalizeOpenFileMode('unknown'), 'drawer');
  assert.equal(normalizeOpenFileMode(undefined), 'drawer');
});

test('plain click uses the configured mode and modifier click forces a tab', () => {
  assert.equal(shouldOpenInDrawer('drawer'), true);
  assert.equal(shouldOpenInDrawer('drawer', { metaKey: false, ctrlKey: false }), true);
  assert.equal(shouldOpenInDrawer('drawer', { metaKey: true }), false);
  assert.equal(shouldOpenInDrawer('drawer', { ctrlKey: true }), false);
  assert.equal(shouldOpenInDrawer('drawer', { shiftKey: true }), false);
  assert.equal(shouldOpenInDrawer('drawer', { altKey: true }), false);
  assert.equal(shouldOpenInDrawer('tab'), false);
  assert.equal(shouldOpenInDrawer('tab', { metaKey: true }), false);
});

test('detects modifier keys', () => {
  assert.equal(hasOpenModifier(null), false);
  assert.equal(hasOpenModifier({}), false);
  assert.equal(hasOpenModifier({ metaKey: true }), true);
  assert.equal(hasOpenModifier({ ctrlKey: true }), true);
  assert.equal(hasOpenModifier({ shiftKey: true }), true);
  assert.equal(hasOpenModifier({ altKey: true }), true);
});
