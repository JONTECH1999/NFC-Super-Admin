import assert from 'node:assert/strict';
import test from 'node:test';
import { mergePreviewProfile } from './livePreviewProfile.js';

test('a saved local theme draft overrides the pending preview theme', () => {
  const preview = mergePreviewProfile(
    { name: 'Aljon', theme_mode: 'blue' },
    { name: 'Updated name', theme_mode: 'red' },
    true,
  );

  assert.deepEqual(preview, {
    name: 'Updated name',
    theme_mode: 'blue',
  });
});

test('pending preview theme stays visible without a local theme draft', () => {
  const preview = mergePreviewProfile(
    { name: 'Aljon', theme_mode: 'dark' },
    { theme_mode: 'red' },
    false,
  );

  assert.equal(preview.theme_mode, 'red');
});

test('form theme is used when there is no pending theme change', () => {
  const preview = mergePreviewProfile(
    { name: 'Aljon', theme_mode: 'blue' },
    {},
    false,
  );

  assert.equal(preview.theme_mode, 'blue');
});
