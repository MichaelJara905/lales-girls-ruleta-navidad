/**
 * Participantes y espacios. Funciones puras: reciben la lista y devuelven una nueva,
 * sin tocar los demás registros.
 *
 * Un "espacio" (entry) es una participación independiente:
 *   { id, code, name, type: 'boleta' | 'extra', createdAt }
 * El mismo nombre puede repetirse las veces que sea necesario. `code` es el número
 * visible del espacio: se asigna al azar y no se repite.
 */
import { secureRandomInt } from './random.js';

export const TYPE_LABEL = Object.freeze({ boleta: 'Boleta', extra: 'Espacio adicional' });
export const NAME_MAX = 80;
/** Tope de seguridad por operación (evita que un error de tecleo congele el navegador). No limita el total. */
export const MAX_PER_OPERATION = 5000;
/** Oportunidades en actividades de redes que da cada boleta. */
export const ACTIVITY_CHANCES_PER_TICKET = 4;

/** Limpia un nombre: quita controles y espacios sobrantes. No cambia mayúsculas ni tildes. */
export function cleanName(name) {
  return String(name ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX)
    .trim();
}

/** Clave para saber si dos registros son de la misma persona (sin distinguir mayúsculas ni espacios). */
export function personKey(name) {
  return cleanName(name).toLocaleLowerCase('es');
}

/** Texto sin tildes para buscar con comodidad ("gomez" encuentra "Gómez"). */
export function searchFold(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es')
    .trim();
}

export function newId(cryptoImpl = globalThis.crypto) {
  const bytes = cryptoImpl.getRandomValues(new Uint8Array(9));
  return 'e' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Formas de escribir un nombre, de la más larga a la más corta, para que quepa en la ruleta:
 * "María José Díaz" → "María José D." → "María J." → "María".
 */
export function nameVariants(name) {
  const words = name.split(' ').filter((word) => !/^[([]/.test(word));
  const initial = (word) => `${[...word][0]}.`;
  const variants = [name];
  if (words.length >= 3) variants.push(`${words[0]} ${words[1]} ${initial(words[2])}`);
  if (words.length >= 2) variants.push(`${words[0]} ${initial(words[1])}`, words[0]);
  return variants;
}

/** Código visible del espacio: 7 -> "#007". */
export function formatCode(code) {
  return '#' + String(code).padStart(3, '0');
}

function assertCount(value, label) {
  if (!Number.isInteger(value) || value < 0) throw new Error(`${label} debe ser un número entero (0 o más).`);
  if (value > MAX_PER_OPERATION) throw new Error(`${label}: máximo ${MAX_PER_OPERATION} por operación.`);
}

/**
 * Reparte números de espacio al azar: nunca repetidos y, para una misma persona,
 * tampoco seguidos. Van del 001 al 999; si se llena la mitad, pasan a 4 cifras.
 * `reserved` son números que tampoco se deben usar (p. ej. los ya sorteados).
 */
export function numberPicker(entries = [], { reserved = [], randomInt = secureRandomInt } = {}) {
  const used = new Set(reserved.filter(Boolean));
  const mine = new Map(); // persona -> sus números
  let max = 999;

  const claim = (name, code) => {
    const key = personKey(name);
    if (!mine.has(key)) mine.set(key, new Set());
    mine.get(key).add(code);
    used.add(code);
    return code;
  };
  for (const entry of entries) if (entry.code) claim(entry.name, entry.code);

  return {
    claim,
    next(name) {
      while (used.size >= max / 2) max = max * 10 + 9;
      const own = mine.get(personKey(name));
      for (let attempt = 0; ; attempt++) {
        const code = 1 + randomInt(max);
        if (used.has(code)) continue;
        // Se evita que quede pegado a otro número suyo (12 junto a 13).
        if (attempt < 50 && own && (own.has(code - 1) || own.has(code + 1))) continue;
        return claim(name, code);
      }
    },
  };
}

/**
 * Crea los espacios de una persona: `boletas` compradas y `extras` ganados en
 * actividades. Devuelve solo los registros nuevos, con números que no usa `existing`.
 */
export function createEntries({ name, boletas = 0, extras = 0 }, existing = [], { now = new Date(), makeId = newId, reserved, randomInt } = {}) {
  const clean = cleanName(name);
  if (!clean) throw new Error('Escribe el nombre completo de la persona.');
  assertCount(boletas, 'La cantidad de boletas');
  assertCount(extras, 'La cantidad de espacios adicionales');
  if (boletas + extras === 0) throw new Error('Indica al menos una boleta o un espacio adicional.');

  const createdAt = now.toISOString();
  const numbers = numberPicker(existing, { reserved, randomInt });
  const entries = [];
  const push = (type) => entries.push({ id: makeId(), code: numbers.next(clean), name: clean, type, createdAt });
  for (let i = 0; i < boletas; i++) push('boleta');
  for (let i = 0; i < extras; i++) push('extra');
  return entries;
}

/** Da números nuevos al azar a todos los espacios, sin cambiar nada más. */
export function renumber(entries, options) {
  const numbers = numberPicker([], options);
  return entries.map((entry) => ({ ...entry, code: numbers.next(entry.name) }));
}

/**
 * Orden de los segmentos en la ruleta: reparte los espacios de cada persona por
 * toda la vuelta, sin dejar dos seguidos (salvo que alguien tenga más de la mitad,
 * donde es imposible). No cambia las probabilidades, porque el sorteo sigue
 * eligiendo entre los mismos espacios, y es estable: con la misma lista, la
 * ruleta queda igual.
 */
export function arrangeForWheel(entries) {
  const people = new Map();
  for (const entry of entries) {
    const key = personKey(entry.name);
    if (!people.has(key)) people.set(key, []);
    people.get(key).push(entry);
  }

  // Cada persona pone sus espacios a distancias iguales, desde un punto de partida propio.
  const slots = [];
  for (const [key, own] of people) {
    own.sort((a, b) => a.code - b.code);
    const start = (own[0].code * 0.6180339887) % 1;
    own.forEach((entry, i) => slots.push({ entry, key, at: (i + start) / own.length }));
  }
  slots.sort((a, b) => a.at - b.at || a.entry.code - b.entry.code);

  // Si aún quedan vecinos de la misma persona, uno se muda al hueco más alejado de los suyos.
  // Siempre hay hueco cuando tiene la mitad de los espacios o menos.
  const total = slots.length;
  const separable = (key) => people.get(key).length * 2 <= total;
  for (let moves = 0; moves < total; moves++) {
    const clash = slots.findIndex((slot, i) => slot.key === slots[(i + 1) % total].key && separable(slot.key));
    if (clash < 0) break;
    const [moved] = slots.splice((clash + 1) % total, 1);
    slots.splice(widestGap(slots, moved.key) + 1, 0, moved);
  }
  return slots.map((slot) => slot.entry);
}

/** Índice tras el cual hay un hueco lo más lejos posible de los espacios de `key`. */
function widestGap(slots, key) {
  const size = slots.length;
  const distance = new Array(size).fill(Infinity); // hasta el espacio suyo más cercano
  for (const step of [1, -1]) {
    let since = Infinity;
    for (let n = 0; n < 2 * size; n++) {
      const i = step === 1 ? n % size : size - 1 - (n % size);
      since = slots[i].key === key ? 0 : since + 1;
      distance[i] = Math.min(distance[i], since);
    }
  }
  let best = 0;
  let width = 0;
  for (let i = 0; i < size; i++) {
    const room = Math.min(distance[i], distance[(i + 1) % size]);
    if (room > width) {
      width = room;
      best = i;
    }
  }
  return best;
}

/** Cambia nombre (y opcionalmente tipo) de un solo espacio. */
export function updateEntry(entries, id, { name, type }) {
  const clean = cleanName(name);
  if (!clean) throw new Error('El nombre no puede quedar vacío.');
  return entries.map((entry) =>
    entry.id === id ? { ...entry, name: clean, type: TYPE_LABEL[type] ? type : entry.type } : entry,
  );
}

/** Cambia el nombre en todos los espacios de una persona. */
export function renamePerson(entries, key, newName) {
  const clean = cleanName(newName);
  if (!clean) throw new Error('El nombre no puede quedar vacío.');
  return entries.map((entry) => (personKey(entry.name) === key ? { ...entry, name: clean } : entry));
}

export function removeEntry(entries, id) {
  return entries.filter((entry) => entry.id !== id);
}

export function removePerson(entries, key) {
  return entries.filter((entry) => personKey(entry.name) !== key);
}

/** Resumen por persona, en orden de primera aparición. */
export function summarizeByPerson(entries) {
  const people = new Map();
  for (const entry of entries) {
    const key = personKey(entry.name);
    let person = people.get(key);
    if (!person) {
      person = { key, name: entry.name, boletas: 0, extras: 0, total: 0, minCode: entry.code };
      people.set(key, person);
    }
    person.minCode = Math.min(person.minCode, entry.code);
    if (entry.type === 'extra') person.extras += 1;
    else person.boletas += 1;
    person.total += 1;
  }
  return [...people.values()];
}

export function computeStats(entries) {
  const people = new Set();
  let boletas = 0;
  let extras = 0;
  for (const entry of entries) {
    people.add(personKey(entry.name));
    if (entry.type === 'extra') extras += 1;
    else boletas += 1;
  }
  return { total: entries.length, people: people.size, boletas, extras };
}

const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

/**
 * Ordena por 'registro' | 'recientes' | 'numero' | 'az' | 'za' (vale para espacios y
 * para resumen por persona). La lista llega en orden de registro.
 */
export function sortRecords(records, sort = 'registro') {
  const codeOf = (r) => r.code ?? r.minCode;
  const list = records.slice();
  if (sort === 'az') list.sort((a, b) => collator.compare(a.name, b.name) || codeOf(a) - codeOf(b));
  else if (sort === 'za') list.sort((a, b) => collator.compare(b.name, a.name) || codeOf(a) - codeOf(b));
  else if (sort === 'numero') list.sort((a, b) => codeOf(a) - codeOf(b));
  else if (sort === 'recientes') list.reverse();
  return list;
}

/** Busca por nombre (o por número de espacio, p. ej. "#12") y filtra por tipo. */
export function filterEntries(entries, { query = '', type = 'todos', sort = 'registro' } = {}) {
  const needle = searchFold(query);
  const codeQuery = /^#\s*(\d+)$/.exec(needle);
  const filtered = entries.filter((entry) => {
    if (type !== 'todos' && entry.type !== type) return false;
    if (!needle) return true;
    if (codeQuery) return entry.code === Number(codeQuery[1]);
    return searchFold(entry.name).includes(needle);
  });
  return sortRecords(filtered, sort);
}

export function paginate(records, page, pageSize) {
  const pages = Math.max(1, Math.ceil(records.length / pageSize));
  const current = Math.min(Math.max(1, page), pages);
  const start = (current - 1) * pageSize;
  return { items: records.slice(start, start + pageSize), page: current, pages, total: records.length, start };
}

/** Probabilidad como texto: 5 de 100 -> "5 %". */
export function formatChance(part, total) {
  if (!total) return '0 %';
  const value = (part / total) * 100;
  const digits = value >= 10 || Number.isInteger(value) ? 0 : value >= 1 ? 1 : 2;
  return `${new Intl.NumberFormat('es-CO', { maximumFractionDigits: digits }).format(value)} %`;
}
