import test from 'node:test';
import assert from 'node:assert/strict';
import { TAU, indexAtPointer, targetRotation, spinProgress, segmentColors } from '../js/wheel-math.js';

test('la flecha siempre termina sobre el segmento elegido', () => {
  for (const n of [1, 2, 3, 5, 10, 57, 100, 999, 5000]) {
    let rotation = 0;
    for (let trial = 0; trial < 400; trial++) {
      const index = Math.floor(Math.random() * n);
      const offset = 0.15 + Math.random() * 0.7;
      const turns = 8 + (trial % 4);
      const end = targetRotation({ from: rotation, index, n, offset, turns });
      assert.equal(indexAtPointer(end, n), index, `n=${n} index=${index}`);
      assert.ok(end - rotation >= turns * TAU - 1e-9 && end - rotation < (turns + 1) * TAU);
      rotation = end % TAU;
    }
  }
});

test('el giro empieza y termina suave, avanza sin saltos y nunca retrocede', () => {
  assert.equal(spinProgress(0), 0);
  assert.equal(spinProgress(1), 1);
  let previous = 0;
  let maxStep = 0;
  for (let i = 1; i <= 10_000; i++) {
    const value = spinProgress(i / 10_000);
    assert.ok(value >= previous, 'retrocede');
    maxStep = Math.max(maxStep, value - previous);
    previous = value;
  }
  assert.ok(maxStep < 0.0003, `salto ${maxStep}`);
  assert.ok(spinProgress(0.01) < 0.001, 'arranque brusco');
  assert.ok(1 - spinProgress(0.98) < 0.0005, 'frenado brusco');
});

test('ningún segmento queda junto a otro del mismo color (incluido el cierre)', () => {
  const palette = ['a', 'b', 'c', 'd', 'e'];
  for (let n = 2; n <= 60; n++) {
    const colors = segmentColors(n, palette);
    for (let i = 0; i < n; i++) assert.notEqual(colors[i], colors[(i + 1) % n], `n=${n} i=${i}`);
  }
});
