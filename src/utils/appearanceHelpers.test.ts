import assert from 'node:assert/strict';
import test from 'node:test';
import { COLOR_PALETTES, getPaletteSpec } from './appearanceHelpers';

test('COLOR_PALETTES provides all six light and dark color variations with distinct tokens', () => {
  const expectedIds = ['emerald', 'indigo', 'ocean', 'plum', 'rose', 'amber'];
  assert.deepEqual(
    COLOR_PALETTES.map((p) => p.id),
    expectedIds
  );

  for (const palette of COLOR_PALETTES) {
    assert.ok(palette.label.length > 0);
    assert.ok(palette.swatchLight.startsWith('#'));
    assert.ok(palette.swatchDark.startsWith('#'));
    assert.notEqual(palette.light.bg, palette.dark.bg);
    assert.notEqual(palette.light.surface, palette.dark.surface);
    assert.ok(palette.light.accent.startsWith('#'));
    assert.ok(palette.dark.accent.startsWith('#'));
    assert.ok(palette.light.accentText.startsWith('#'));
    assert.ok(palette.dark.accentText.startsWith('#'));
  }
});

test('getPaletteSpec returns matching palette or falls back to emerald default', () => {
  assert.equal(getPaletteSpec('ocean').id, 'ocean');
  assert.equal(getPaletteSpec('plum').id, 'plum');
  assert.equal(getPaletteSpec(undefined).id, 'emerald');
});
