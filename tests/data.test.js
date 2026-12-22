import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEntries, updateEntry, removeEntry, removePerson, renamePerson, personKey,
  summarizeByPerson, computeStats, filterEntries, nameVariants, numberPicker, renumber, arrangeForWheel,
} from '../js/participants.js';
import { Store, emptyState, sanitizeState } from '../js/storage.js';
import {
  entriesToCSV, parseParticipantsFile, planImport, buildBackup, parseBackup, parseCSV,
} from '../js/importexport.js';

function sample() {
  const list = createEntries({ name: 'Laura Gómez', boletas: 3, extras: 2 });
  list.push(...createEntries({ name: '  Ana   María ', boletas: 1 }, list));
  list.push(...createEntries({ name: 'Laura Gómez', boletas: 1 }, list));
  return list;
}

const unique = (entries) => new Set(entries.map((e) => e.code)).size === entries.length;
/** Dos números de la misma persona que sean consecutivos. */
const hasRun = (entries) => entries.some((a) => entries.some((b) => personKey(a.name) === personKey(b.name) && b.code === a.code + 1));
/** Vecinos en la rueda (incluido el último con el primero) de la misma persona. */
const clashes = (wheel) => wheel.filter((e, i) => wheel.length > 1 && personKey(e.name) === personKey(wheel[(i + 1) % wheel.length].name)).length;

test('cada boleta y cada espacio adicional es un registro independiente', () => {
  const entries = sample();
  assert.equal(entries.length, 7);
  assert.equal(new Set(entries.map((e) => e.id)).size, 7);
  assert.ok(unique(entries));
  assert.ok(entries.every((e) => e.code >= 1 && e.code <= 999));
  assert.deepEqual(computeStats(entries), { total: 7, people: 2, boletas: 5, extras: 2 });
  assert.equal(entries[5].name, 'Ana María');
  const [laura] = summarizeByPerson(entries);
  assert.deepEqual([laura.boletas, laura.extras, laura.total], [4, 2, 6]);
});

test('los números son al azar: sin repetir y sin quedar seguidos para la misma persona', () => {
  for (let round = 0; round < 50; round++) {
    const entries = createEntries({ name: 'Ana', boletas: 20, extras: 20 });
    entries.push(...createEntries({ name: 'Sofi', boletas: 40 }, entries));
    for (let i = 0; i < 10; i++) entries.push(...createEntries({ name: 'Ana', extras: 1 }, entries));
    assert.ok(unique(entries));
    assert.equal(hasRun(entries), false);
  }
  const first = createEntries({ name: 'Ana', boletas: 5 }).map((e) => e.code);
  assert.notDeepEqual(first, [1, 2, 3, 4, 5]);
});

test('los números respetan los reservados y crecen a 4 cifras cuando hace falta', () => {
  const picks = [4, 4, 9];
  const numbers = numberPicker([], { reserved: [5], randomInt: () => picks.shift() });
  assert.equal(numbers.next('Ana'), 10);
  const many = createEntries({ name: 'Ana', boletas: 1500 });
  assert.ok(unique(many));
  assert.ok(many.some((e) => e.code > 999));
});

test('revolver cambia solo los números', () => {
  const entries = sample();
  const shuffled = renumber(entries);
  const rest = ({ code, ...other }) => other;
  assert.deepEqual(shuffled.map(rest), entries.map(rest));
  assert.ok(unique(shuffled));
  assert.notDeepEqual(shuffled.map((e) => e.code), entries.map((e) => e.code));
});

test('la ruleta reparte los espacios de cada persona sin dejar dos seguidos', () => {
  for (let round = 0; round < 3000; round++) {
    const list = [];
    const people = 2 + (round % 9);
    for (let p = 0; p < people; p++) {
      list.push(...createEntries({ name: `P${p}`, boletas: 1 + ((round * 7 + p * 5) % (p === 0 ? 12 : 5)) }, list));
    }
    const wheel = arrangeForWheel(list);
    assert.deepEqual(wheel.map((e) => e.id).sort(), list.map((e) => e.id).sort(), 'los mismos espacios');
    const biggest = Math.max(...summarizeByPerson(list).map((p) => p.total));
    if (biggest * 2 <= list.length) assert.equal(clashes(wheel), 0, `ronda ${round}`);
    assert.deepEqual(arrangeForWheel(list), wheel, 'estable');
  }
});

test('la ruleta también se arma cuando alguien tiene más de la mitad', () => {
  const list = createEntries({ name: 'Ana', boletas: 8 });
  list.push(...createEntries({ name: 'Sofi', boletas: 2 }, list));
  const wheel = arrangeForWheel(list);
  assert.equal(wheel.length, 10);
  assert.equal(clashes(wheel), 6); // lo mínimo posible: 8 - 2
  assert.deepEqual(arrangeForWheel([]), []);
  assert.equal(arrangeForWheel(list.slice(0, 1)).length, 1);
});

test('editar y eliminar conserva los demás registros', () => {
  const entries = sample();
  const edited = updateEntry(entries, entries[1].id, { name: 'Laura G.' });
  assert.equal(edited[1].name, 'Laura G.');
  assert.deepEqual(edited.filter((_, i) => i !== 1), entries.filter((_, i) => i !== 1));
  const removed = removeEntry(entries, entries[0].id);
  assert.deepEqual(removed, entries.slice(1));
  assert.deepEqual(removePerson(entries, personKey('laura gómez')).map((e) => e.name), ['Ana María']);
  const renamed = renamePerson(entries, personKey('ana maría'), 'Ana M. Díaz');
  assert.equal(renamed.filter((e) => e.name === 'Ana M. Díaz').length, 1);
});

test('valida el formulario', () => {
  assert.throws(() => createEntries({ name: '   ', boletas: 1 }));
  assert.throws(() => createEntries({ name: 'X', boletas: 0, extras: 0 }));
  assert.throws(() => createEntries({ name: 'X', boletas: -1 }));
  assert.throws(() => createEntries({ name: 'X', boletas: 1.5 }));
});

test('buscar no depende de tildes ni mayúsculas y permite buscar por número', () => {
  const entries = sample();
  assert.equal(filterEntries(entries, { query: 'GOMEZ' }).length, 6);
  assert.equal(filterEntries(entries, { query: `#${entries[5].code}` })[0].name, 'Ana María');
  assert.equal(filterEntries(entries, { type: 'extra' }).length, 2);
  assert.equal(filterEntries(entries, { sort: 'az' })[0].name, 'Ana María');
  assert.deepEqual(filterEntries(entries), entries);
  assert.deepEqual(filterEntries(entries, { sort: 'recientes' }), entries.slice().reverse());
  const byNumber = filterEntries(entries, { sort: 'numero' }).map((e) => e.code);
  assert.deepEqual(byNumber, byNumber.slice().sort((a, b) => a - b));
});

test('CSV: exportar y volver a importar no duplica nada', () => {
  const entries = sample();
  const csv = entriesToCSV(entries);
  const parsed = parseParticipantsFile(csv, 'participantes.csv');
  assert.equal(parsed.errors.length, 0);
  const plan = planImport(parsed.rows, entries);
  assert.equal(plan.additions.length, 0);
  assert.equal(plan.skipped, 7);
  const fresh = planImport(parsed.rows, []);
  assert.deepEqual(fresh.additions.map((e) => [e.id, e.code, e.name, e.type]),
    entries.map((e) => [e.id, e.code, e.name, e.type]));
});

test('CSV hecho a mano: los nombres repetidos siempre se agregan', () => {
  const text = 'nombre,tipo,cantidad\nLaura Gómez,boleta,2\nLaura Gómez,boleta,1\nLaura Gómez,adicional\n';
  const parsed = parseParticipantsFile(text, 'lista.csv');
  const existing = sample();
  const plan = planImport(parsed.rows, existing);
  assert.equal(plan.additions.length, 4);
  assert.equal(plan.skipped, 0);
  assert.ok(unique([...existing, ...plan.additions]));
  const split = parseParticipantsFile('nombre;boletas;adicionales\nSofi;3;2\n', 'x.csv');
  assert.equal(planImport(split.rows, []).additions.length, 5);
  const noHeader = parseParticipantsFile('Sofi\nSofi\nCami;3\n', 'x.csv');
  assert.equal(planImport(noHeader.rows, []).additions.length, 5);
});

test('al importar, el azar no ocupa un número que el archivo trae más abajo', () => {
  const parsed = parseParticipantsFile('id;espacio;nombre;tipo\n;;Ana;boleta\nabcd1234;5;Sofi;boleta\n', 'x.csv');
  const picks = [4, 9]; // el azar propone primero el 5, que es de Sofi
  const plan = planImport(parsed.rows, [], { randomInt: () => picks.shift() });
  assert.deepEqual(plan.additions.map((e) => [e.name, e.code]), [['Ana', 10], ['Sofi', 5]]);
});

test('CSV: comillas, separadores y fórmulas quedan intactos como texto', () => {
  const entries = createEntries({ name: '=HYPERLINK("x";"y")', boletas: 1 });
  const csv = entriesToCSV(entries);
  assert.match(csv, /"'=HYPERLINK/);
  assert.equal(parseParticipantsFile(csv, 'a.csv').rows[0].name, '=HYPERLINK("x";"y")');
  assert.deepEqual(parseCSV('a;"b;c";"d""e"\r\n'), [['a', 'b;c', 'd"e']]);
});

test('errores de importación por línea', () => {
  const parsed = parseParticipantsFile('nombre;tipo\n;boleta\nAna;regalo\nSofi;boleta\n', 'x.csv');
  assert.equal(parsed.rows.length, 1);
  assert.deepEqual(parsed.errors.map((e) => e.line), [2, 3]);
  assert.throws(() => parseParticipantsFile('{"a":', 'x.json'));
  assert.throws(() => parseParticipantsFile('   ', 'x.csv'));
});

test('copia de seguridad completa: ida y vuelta', () => {
  const state = emptyState();
  state.entries = sample();
  state.draws = [{ id: 'd1', number: 1, entryId: state.entries[0].id, code: state.entries[0].code, name: 'Laura Gómez', type: 'boleta',
    at: '2026-12-22T20:00:00.000Z', totalInDraw: 7, personEntries: 6, peopleInDraw: 2, excludedPrevious: false,
    prize: 'Calendario', revealed: true }];
  const { state: restored } = parseBackup(buildBackup(state));
  assert.deepEqual(restored.entries, state.entries);
  assert.deepEqual(restored.draws, state.draws);
  assert.deepEqual(restored.config, state.config);
  assert.throws(() => parseBackup('{"entries":[]}'));
});

test('al cargar datos se descartan registros rotos y se reparan números repetidos', () => {
  const state = sanitizeState({ entries: [
    { id: 'a', code: 1, name: 'Ana', type: 'boleta' },
    { id: 'b', code: 1, name: 'Sofi', type: 'extra' },
    { id: 'a', code: 3, name: 'Duplicado' },
    { id: 'c', name: '' },
  ], nextCode: 1 });
  assert.deepEqual(state.entries.map((e) => e.name), ['Ana', 'Sofi']);
  assert.equal(state.entries[0].code, 1);
  assert.ok(unique(state.entries));
});

test('el almacenamiento persiste, y los datos dañados se apartan sin borrarse', () => {
  const memory = new Map();
  const storage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)) };
  const first = new Store({ storage, key: 'k' });
  first.load();
  first.update(() => ({ entries: sample() }));
  const second = new Store({ storage, key: 'k' });
  second.load();
  assert.equal(second.state.entries.length, 7);

  memory.set('k', '{esto no es json');
  const third = new Store({ storage, key: 'k' });
  third.load();
  assert.equal(third.state.entries.length, 0);
  assert.equal(memory.get(third.corruptKey), '{esto no es json');
});

test('los nombres largos se abrevian sin perder a quién pertenecen', () => {
  assert.deepEqual(nameVariants('Laura Gómez'), ['Laura Gómez', 'Laura G.', 'Laura']);
  assert.deepEqual(nameVariants('María José Díaz'), ['María José Díaz', 'María José D.', 'María J.', 'María']);
  assert.deepEqual(nameVariants('Valentina Rojas (demo)'), ['Valentina Rojas (demo)', 'Valentina R.', 'Valentina']);
  assert.deepEqual(nameVariants('Sara'), ['Sara']);
});
