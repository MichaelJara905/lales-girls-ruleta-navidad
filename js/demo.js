/**
 * Datos ficticios del modo demostración (se guardan aparte de los reales).
 */
import { createEntries } from './participants.js';

const PEOPLE = [
  ['Valentina Rojas (demo)', 3, 2], ['María José Díaz (demo)', 2, 0], ['Camila Torres (demo)', 1, 3],
  ['Daniela Ortiz (demo)', 2, 1], ['Sofía Cárdenas (demo)', 1, 0], ['Luisa Fernanda Peña (demo)', 1, 1],
  ['Isabella Moreno (demo)', 1, 2], ['Paula Andrea Gil (demo)', 2, 0], ['Natalia Ruiz (demo)', 1, 0],
  ['Juliana Castro (demo)', 1, 1],
];

export function demoData(now = new Date()) {
  let nextCode = 1;
  const entries = [];
  for (const [name, boletas, extras] of PEOPLE) {
    const created = createEntries({ name, boletas, extras }, nextCode, { now });
    entries.push(...created.entries);
    nextCode = created.nextCode;
  }
  return { entries, nextCode, draws: [] };
}
