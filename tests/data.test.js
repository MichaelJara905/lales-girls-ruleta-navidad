import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEntries, updateEntry, removeEntry, removePerson, renamePerson, personKey,
  summarizeByPerson, computeStats, filterEntries, nameVariants,
} from '../js/participants.js';
import { Store, emptyState, sanitizeState } from '../js/storage.js';
import {
  entriesToCSV, parseParticipantsFile, planImport, buildBackup, parseBackup, parseCSV,
} from '../js/importexport.js';

function sample() {
  const a = createEntries({ name: 'Laura Gómez', boletas: 3, extras: 2 }, 1);
  const b = createEntries({ name: '  Ana   María ', boletas: 1 }, a.nextCode);
  const c = createEntries({ name: 'Laura Gómez', boletas: 1 }, b.nextCode);
  return [...a.entries, ...b.entries, ...c.entries];
}

test('cada boleta y cada espacio adicional es un registro independiente', () => {
  const entries = sample();
  assert.equal(entries.length, 7);
  assert.equal(new Set(entries.map((e) => e.id)).size, 7);
  assert.deepEqual(entries.map((e) => e.code), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(computeStats(entries), { total: 7, people: 2, boletas: 5, extras: 2 });
  assert.equal(entries[5].name, 'Ana María');
  const [laura] = summarizeByPerson(entries);
  assert.deepEqual([laura.boletas, laura.extras, laura.total], [4, 2, 6]);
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
  assert.throws(() => createEntries({ name: '   ', boletas: 1 }, 1));
  assert.throws(() => createEntries({ name: 'X', boletas: 0, extras: 0 }, 1));
  assert.throws(() => createEntries({ name: 'X', boletas: -1 }, 1));
  assert.throws(() => createEntries({ name: 'X', boletas: 1.5 }, 1));
});

test('buscar no depende de tildes ni mayúsculas y permite buscar por número', () => {
  const entries = sample();
  assert.equal(filterEntries(entries, { query: 'GOMEZ' }).length, 6);
  assert.equal(filterEntries(entries, { query: '#6' })[0].name, 'Ana María');
  assert.equal(filterEntries(entries, { type: 'extra' }).length, 2);
  assert.equal(filterEntries(entries, { sort: 'az' })[0].name, 'Ana María');
});

test('CSV: exportar y volver a importar no duplica nada', () => {
  const entries = sample();
  const csv = entriesToCSV(entries);
  const parsed = parseParticipantsFile(csv, 'participantes.csv');
  assert.equal(parsed.errors.length, 0);
  const plan = planImport(parsed.rows, entries, 8);
  assert.equal(plan.additions.length, 0);
  assert.equal(plan.skipped, 7);
  const fresh = planImport(parsed.rows, [], 1);
  assert.deepEqual(fresh.additions.map((e) => [e.id, e.code, e.name, e.type]),
    entries.map((e) => [e.id, e.code, e.name, e.type]));
  assert.equal(fresh.nextCode, 8);
});

test('CSV hecho a mano: los nombres repetidos siempre se agregan', () => {
  const text = 'nombre,tipo,cantidad\nLaura Gómez,boleta,2\nLaura Gómez,boleta,1\nLaura Gómez,adicional\n';
  const parsed = parseParticipantsFile(text, 'lista.csv');
  const plan = planImport(parsed.rows, sample(), 8);
  assert.equal(plan.additions.length, 4);
  assert.equal(plan.skipped, 0);
  assert.deepEqual(plan.additions.map((e) => e.code), [8, 9, 10, 11]);
  const split = parseParticipantsFile('nombre;boletas;adicionales\nSofi;3;2\n', 'x.csv');
  assert.equal(planImport(split.rows, [], 1).additions.length, 5);
  const noHeader = parseParticipantsFile('Sofi\nSofi\nCami;3\n', 'x.csv');
  assert.equal(planImport(noHeader.rows, [], 1).additions.length, 5);
});

test('CSV: comillas, separadores y fórmulas quedan intactos como texto', () => {
  const entries = createEntries({ name: '=HYPERLINK("x";"y")', boletas: 1 }, 1).entries;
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
  state.nextCode = 8;
  state.draws = [{ id: 'd1', number: 1, entryId: state.entries[0].id, code: 1, name: 'Laura Gómez', type: 'boleta',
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
  assert.deepEqual(state.entries.map((e) => [e.name, e.code]), [['Ana', 1], ['Sofi', 2]]);
  assert.equal(state.nextCode, 3);
});

test('el almacenamiento persiste, y los datos dañados se apartan sin borrarse', () => {
  const memory = new Map();
  const storage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)) };
  const first = new Store({ storage, key: 'k' });
  first.load();
  first.update(() => ({ entries: sample(), nextCode: 8 }));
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
