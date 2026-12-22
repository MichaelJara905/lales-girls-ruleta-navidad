import test from 'node:test';
import assert from 'node:assert/strict';
import { secureRandomInt, pickWinner, eligibleEntries } from '../js/lottery.js';
import { createEntries } from '../js/participants.js';

/** Valor crítico aproximado de chi-cuadrado (Wilson–Hilferty) para p ≈ 0,0001. */
const chiCritical = (df) => df * (1 - 2 / (9 * df) + 3.72 * Math.sqrt(2 / (9 * df))) ** 3;

function chiSquare(counts, draws) {
  const expected = draws / counts.length;
  return counts.reduce((sum, count) => sum + (count - expected) ** 2 / expected, 0);
}

for (const [n, draws] of [[2, 100_000], [7, 140_000], [100, 500_000]]) {
  test(`secureRandomInt es uniforme para ${n} opciones (${draws} sorteos)`, () => {
    const counts = new Array(n).fill(0);
    for (let i = 0; i < draws; i++) counts[secureRandomInt(n)] += 1;
    assert.ok(chiSquare(counts, draws) < chiCritical(n - 1), `chi2 = ${chiSquare(counts, draws)}`);
  });
}

test('descarta los valores que causarían sesgo de módulo', () => {
  // Para n = 3, el límite es 2^32 - 1: el valor 0xFFFFFFFF debe descartarse.
  const values = [0xffffffff, 0xffffffff, 4];
  const fakeCrypto = { getRandomValues: (buffer) => ((buffer[0] = values.shift()), buffer) };
  assert.equal(secureRandomInt(3, fakeCrypto), 1);
  assert.equal(values.length, 0);
});

test('rechaza rangos no válidos', () => {
  for (const bad of [0, -1, 1.5, NaN, 2 ** 32 + 1]) assert.throws(() => secureRandomInt(bad), RangeError);
});

test('cada espacio tiene la misma probabilidad: 5 espacios de 100 ganan ~5 %', () => {
  let code = 1;
  const make = (name, boletas) => {
    const created = createEntries({ name, boletas }, code);
    code = created.nextCode;
    return created.entries;
  };
  const entries = [...make('Laura Gómez', 5), ...make('Ana Ruiz', 1)];
  for (let i = 0; entries.length < 100; i++) entries.push(...make(`Persona ${i}`, 1));
  const draws = 200_000;
  let laura = 0;
  let ana = 0;
  for (let i = 0; i < draws; i++) {
    const { name } = pickWinner(entries).entry;
    if (name === 'Laura Gómez') laura++;
    if (name === 'Ana Ruiz') ana++;
  }
  assert.ok(Math.abs(laura / draws - 0.05) < 0.003, `Laura: ${laura / draws}`);
  assert.ok(Math.abs(ana / draws - 0.01) < 0.0015, `Ana: ${ana / draws}`);
});

test('por defecto los ganadores anteriores siguen participando; con exclusión, no', () => {
  const entries = createEntries({ name: 'Laura Gómez', boletas: 2 }, 1).entries.concat(
    createEntries({ name: 'Ana', boletas: 1 }, 3).entries,
  );
  const draws = [{ name: '  laura   gómez ' }];
  assert.equal(eligibleEntries(entries, draws).length, 3);
  assert.deepEqual(eligibleEntries(entries, draws, true).map((e) => e.name), ['Ana']);
});

test('sin espacios no hay sorteo', () => {
  assert.throws(() => pickWinner([]));
});
