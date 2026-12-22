/**
 * Exportar, importar y copias de seguridad (CSV y JSON). Sin DOM: recibe y entrega texto.
 */
import { TYPE_LABEL, MAX_PER_OPERATION, cleanName, newId, numberPicker } from './participants.js';
import { sanitizeState, STATE_VERSION } from './storage.js';

export const APP_ID = 'lales-girls-ruleta';
/** Separador ';' para que Excel en español (Colombia) abra las columnas correctamente. */
export const CSV_SEPARATOR = ';';
const BOM = '\uFEFF';
const FORMULA_START = /^[=+\-@\t\r]/;

function csvCell(value) {
  let text = String(value ?? '');
  if (FORMULA_START.test(text)) text = "'" + text; // evita que Excel lo ejecute como fórmula
  return /["\r\n;,]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCSV(rows) {
  return BOM + rows.map((row) => row.map(csvCell).join(CSV_SEPARATOR)).join('\r\n') + '\r\n';
}

const typeForFile = (type) => (type === 'extra' ? 'adicional' : 'boleta');

export function entriesToCSV(entries) {
  return toCSV([
    ['id', 'espacio', 'nombre', 'tipo', 'fecha_registro'],
    ...entries.map((e) => [e.id, e.code, e.name, typeForFile(e.type), e.createdAt ?? '']),
  ]);
}

export function drawsToCSV(draws) {
  return toCSV([
    ['sorteo', 'ganador', 'espacio', 'tipo', 'fecha_hora', 'espacios_en_juego', 'espacios_del_ganador', 'premio'],
    ...draws.map((d) => [d.number, d.name, d.code ?? '', TYPE_LABEL[d.type], d.at, d.totalInDraw, d.personEntries, d.prize]),
  ]);
}

/** Lee un CSV (separado por ; , o tabulación, con comillas) y devuelve filas de texto. */
export function parseCSV(text) {
  const source = text.replace(/^\uFEFF/, '');
  const firstLine = source.split(/\r?\n/, 1)[0] ?? '';
  const count = (sep) => firstLine.replace(/"[^"]*"/g, '').split(sep).length - 1;
  const separator = [';', '\t', ','].sort((a, b) => count(b) - count(a))[0];

  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === separator) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const HEADER_ALIASES = {
  id: ['id', 'uid', 'identificador'],
  code: ['espacio', 'codigo', 'numero', 'code'],
  name: ['nombre', 'name', 'participante', 'nombre completo', 'nombre_completo'],
  type: ['tipo', 'type', 'tipo de participacion', 'tipo_participacion'],
  quantity: ['cantidad', 'quantity', 'espacios', 'participaciones'],
  boletas: ['boletas', 'tickets'],
  extras: ['extras', 'adicionales', 'espacios adicionales', 'espacios_adicionales'],
  createdAt: ['fecha_registro', 'fecha', 'createdat', 'fecha de registro'],
};

const normalizeHeader = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase();

function fieldFor(header) {
  const wanted = normalizeHeader(header);
  return Object.keys(HEADER_ALIASES).find((field) => HEADER_ALIASES[field].includes(wanted)) ?? null;
}

const TYPE_WORDS = {
  boleta: ['', 'boleta', 'boletas', 'comprada', 'boleta comprada', 'ticket', 'compra'],
  extra: ['extra', 'adicional', 'espacio adicional', 'premio', 'actividad', 'premio de actividad'],
};

export function parseType(value) {
  const word = normalizeHeader(value);
  if (TYPE_WORDS.boleta.includes(word)) return 'boleta';
  if (TYPE_WORDS.extra.includes(word)) return 'extra';
  return null;
}

function parseCount(value, fallback) {
  const text = String(value ?? '').trim();
  if (text === '') return fallback;
  const number = Number(text);
  return Number.isInteger(number) && number >= 0 && number <= MAX_PER_OPERATION ? number : null;
}

const unprotect = (text) => String(text ?? '').replace(/^'(?=[=+\-@])/, '');

/** Convierte un objeto (fila CSV o elemento JSON) en filas de importación validadas. */
function readRecord(record, line, out) {
  const name = cleanName(unprotect(record.name));
  if (!name) {
    out.errors.push({ line, message: 'falta el nombre' });
    return;
  }
  const base = {
    name,
    id: typeof record.id === 'string' && /^[\w-]{4,64}$/.test(record.id.trim()) ? record.id.trim() : null,
    code: Number.isSafeInteger(Number(record.code)) && Number(record.code) > 0 ? Number(record.code) : null,
    createdAt: typeof record.createdAt === 'string' && !Number.isNaN(Date.parse(record.createdAt)) ? record.createdAt : null,
  };

  const hasSplit = String(record.boletas ?? '').trim() !== '' || String(record.extras ?? '').trim() !== '';
  if (hasSplit) {
    const boletas = parseCount(record.boletas, 0);
    const extras = parseCount(record.extras, 0);
    if (boletas === null || extras === null || boletas + extras === 0) {
      out.errors.push({ line, message: `cantidades no válidas para "${name}"` });
      return;
    }
    if (boletas) out.rows.push({ ...base, id: null, code: null, type: 'boleta', quantity: boletas });
    if (extras) out.rows.push({ ...base, id: null, code: null, type: 'extra', quantity: extras });
    return;
  }

  const type = parseType(record.type);
  if (!type) {
    out.errors.push({ line, message: `tipo desconocido "${record.type}" (usa boleta o adicional)` });
    return;
  }
  const quantity = parseCount(record.quantity, 1);
  if (quantity === null || quantity === 0) {
    out.errors.push({ line, message: `cantidad no válida para "${name}"` });
    return;
  }
  const single = quantity === 1;
  out.rows.push({ ...base, id: single ? base.id : null, code: single ? base.code : null, type, quantity });
}

function fromJSON(data, out) {
  let list = null;
  if (Array.isArray(data)) list = data;
  else if (data && typeof data === 'object') {
    list = data.state?.entries ?? data.entries ?? data.participantes ?? data.participants ?? null;
  }
  if (!Array.isArray(list)) throw new Error('El archivo JSON no contiene una lista de participantes.');
  list.forEach((item, index) => {
    if (typeof item === 'string') return readRecord({ name: item }, index + 1, out);
    if (!item || typeof item !== 'object') return out.errors.push({ line: index + 1, message: 'registro vacío' });
    const record = {};
    for (const [key, value] of Object.entries(item)) {
      const field = fieldFor(key);
      if (field) record[field] = value;
    }
    readRecord(record, index + 1, out);
  });
}

function fromCSV(text, out) {
  const rows = parseCSV(text);
  if (!rows.length) throw new Error('El archivo está vacío.');
  const header = rows[0].map(fieldFor);
  const hasHeader = header.includes('name');
  const columns = hasHeader ? header : ['name', 'type', 'quantity'];
  rows.forEach((cells, index) => {
    if (hasHeader && index === 0) return;
    if (cells.every((cell) => cell.trim() === '')) return;
    const record = {};
    columns.forEach((field, column) => {
      if (field) record[field] = cells[column] ?? '';
    });
    // Sin encabezado, un número en la segunda columna es la cantidad.
    if (!hasHeader && /^\s*\d+\s*$/.test(record.type ?? '') && !record.quantity) {
      record.quantity = record.type;
      record.type = '';
    }
    readRecord(record, index + 1, out);
  });
}

/** Lee un archivo de participantes. Devuelve las filas válidas y los errores por línea. */
export function parseParticipantsFile(text, fileName = '') {
  const out = { rows: [], errors: [] };
  const trimmed = String(text ?? '').replace(/^\uFEFF/, '').trim();
  if (!trimmed) throw new Error('El archivo está vacío.');
  if (/\.json$/i.test(fileName) || /^[[{]/.test(trimmed)) {
    let data;
    try {
      data = JSON.parse(trimmed);
    } catch {
      throw new Error('El archivo JSON está dañado o incompleto.');
    }
    fromJSON(data, out);
  } else {
    fromCSV(trimmed, out);
  }
  if (!out.rows.length && !out.errors.length) throw new Error('No se encontraron participantes en el archivo.');
  return out;
}

/** Huella del contenido, para avisar si el mismo archivo se importa dos veces. */
export function fingerprint(text) {
  let hash = 0x811c9dc5;
  const source = String(text).replace(/\r\n/g, '\n').trim();
  for (let i = 0; i < source.length; i++) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0') + '-' + source.length;
}

/**
 * Decide qué se agrega. Los registros cuyo identificador ya existe se omiten (es el
 * mismo espacio, p. ej. al volver a importar tu propio archivo). Los nombres
 * repetidos con identificadores distintos o sin identificador SIEMPRE se agregan.
 * El número del archivo se respeta si está libre; si no, se asigna uno al azar.
 */
export function planImport(rows, existing, { now = new Date(), makeId = newId, reserved = [], randomInt } = {}) {
  const ids = new Set(existing.map((e) => e.id));
  const claimed = new Set(existing.map((e) => e.code));
  // Los números que trae el archivo se apartan para que el azar no los ocupe antes.
  const wanted = rows.filter((row) => row.code && !ids.has(row.id)).map((row) => row.code);
  const numbers = numberPicker(existing, { reserved: [...reserved, ...wanted], randomInt });
  const additions = [];
  let skipped = 0;
  for (const row of rows) {
    if (row.id && ids.has(row.id)) {
      skipped += row.quantity;
      continue;
    }
    for (let i = 0; i < row.quantity; i++) {
      const id = row.id ?? makeId();
      ids.add(id);
      const code = row.code && !claimed.has(row.code) ? numbers.claim(row.name, row.code) : numbers.next(row.name);
      claimed.add(code);
      additions.push({ id, code, name: row.name, type: row.type, createdAt: row.createdAt ?? now.toISOString() });
    }
  }
  return { additions, skipped };
}

export function buildBackup(state, now = new Date()) {
  return JSON.stringify({ app: APP_ID, version: STATE_VERSION, exportedAt: now.toISOString(), state }, null, 2);
}

/** Lee una copia de seguridad completa. Lanza un error explicando qué pasa si no sirve. */
export function parseBackup(text, baseConfig) {
  let data;
  try {
    data = JSON.parse(String(text).replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('El archivo está dañado: no es un JSON válido.');
  }
  if (!data || data.app !== APP_ID || !data.state || !Array.isArray(data.state.entries)) {
    throw new Error('Este archivo no es una copia de seguridad de la ruleta de Lale\'s Girls.');
  }
  if (data.version > STATE_VERSION) throw new Error('La copia es de una versión más nueva de la ruleta.');
  return { state: sanitizeState(data.state, baseConfig), exportedAt: data.exportedAt ?? null };
}
