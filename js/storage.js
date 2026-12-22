/**
 * Almacenamiento en el navegador (localStorage).
 *
 * Todo se guarda en un único documento versionado, así los participantes, el
 * historial y la configuración nunca quedan a medias. Lo que se lee siempre se
 * valida antes de usarlo, y si los datos guardados estuvieran dañados se apartan
 * sin borrarlos.
 */
import { cleanName, numberPicker } from './participants.js';

export const STORAGE_KEY = 'lalesgirls.ruleta.v1';
export const DEMO_KEY = 'lalesgirls.ruleta.demo.v1';
export const STATE_VERSION = 1;

export const DEFAULT_CONFIG = Object.freeze({
  raffleName: 'SORTEO CALENDARIO DE ADVIENTO BLOOMSHELL',
  businessName: "LALE'S GIRLS",
  headerText: 'Sorteo Calendario de Adviento Bloomshell',
  prizeName: 'CALENDARIO DE ADVIENTO BLOOMSHELL',
  spinSeconds: 10,
  sound: true,
  effects: true,
  confirmSpin: true,
  excludePreviousWinners: false,
});

export const SPIN_MIN = 8;
export const SPIN_MAX = 12;

export function emptyState(configOverrides = {}) {
  return {
    version: STATE_VERSION,
    entries: [],
    draws: [],
    config: { ...DEFAULT_CONFIG, ...configOverrides },
    meta: { lastChangeAt: null, lastBackupAt: null, imports: [] },
  };
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isoOrNull = (value) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null);
const positiveInt = (value) => (Number.isSafeInteger(value) && value > 0 ? value : null);

export function sanitizeConfig(raw, base = DEFAULT_CONFIG) {
  const config = { ...base };
  if (!isObject(raw)) return config;
  for (const key of ['raffleName', 'businessName', 'headerText', 'prizeName']) {
    if (typeof raw[key] === 'string' && raw[key].trim()) config[key] = raw[key].trim().slice(0, 120);
  }
  for (const key of ['sound', 'effects', 'confirmSpin', 'excludePreviousWinners']) {
    if (typeof raw[key] === 'boolean') config[key] = raw[key];
  }
  const seconds = Number(raw.spinSeconds);
  if (Number.isFinite(seconds)) config.spinSeconds = Math.min(SPIN_MAX, Math.max(SPIN_MIN, Math.round(seconds)));
  return config;
}

export function sanitizeEntry(raw) {
  if (!isObject(raw)) return null;
  const name = cleanName(raw.name);
  if (!name || typeof raw.id !== 'string' || !raw.id) return null;
  return {
    id: raw.id.slice(0, 64),
    code: positiveInt(raw.code),
    name,
    type: raw.type === 'extra' ? 'extra' : 'boleta',
    createdAt: isoOrNull(raw.createdAt),
  };
}

export function sanitizeDraw(raw, position = 0) {
  if (!isObject(raw)) return null;
  const name = cleanName(raw.name);
  const at = isoOrNull(raw.at);
  if (!name || !at) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `d${position}-${Date.parse(at)}`,
    number: positiveInt(raw.number) ?? position + 1,
    entryId: typeof raw.entryId === 'string' ? raw.entryId : '',
    code: positiveInt(raw.code),
    name,
    type: raw.type === 'extra' ? 'extra' : 'boleta',
    at,
    totalInDraw: positiveInt(raw.totalInDraw) ?? 0,
    personEntries: positiveInt(raw.personEntries) ?? 0,
    peopleInDraw: positiveInt(raw.peopleInDraw) ?? 0,
    excludedPrevious: raw.excludedPrevious === true,
    prize: typeof raw.prize === 'string' ? raw.prize.slice(0, 120) : '',
    revealed: raw.revealed !== false,
  };
}

/** Deja el estado en una forma segura: registros válidos, sin ids ni números de espacio repetidos. */
export function sanitizeState(raw, baseConfig = DEFAULT_CONFIG) {
  if (!isObject(raw)) throw new Error('El contenido no tiene el formato esperado.');
  const state = emptyState(baseConfig);
  state.config = sanitizeConfig(raw.config, state.config);

  const ids = new Set();
  const codes = new Set();
  const pending = [];
  for (const item of Array.isArray(raw.entries) ? raw.entries : []) {
    const entry = sanitizeEntry(item);
    if (!entry || ids.has(entry.id)) continue;
    ids.add(entry.id);
    if (entry.code && !codes.has(entry.code)) codes.add(entry.code);
    else pending.push(entry);
    state.entries.push(entry);
  }
  const repair = new Set(pending);
  const numbers = numberPicker(state.entries.filter((entry) => !repair.has(entry)));
  for (const entry of pending) entry.code = numbers.next(entry.name);

  state.draws = (Array.isArray(raw.draws) ? raw.draws : [])
    .map((draw, index) => sanitizeDraw(draw, index))
    .filter(Boolean);

  if (isObject(raw.meta)) {
    state.meta.lastChangeAt = isoOrNull(raw.meta.lastChangeAt);
    state.meta.lastBackupAt = isoOrNull(raw.meta.lastBackupAt);
    state.meta.imports = Array.isArray(raw.meta.imports) ? raw.meta.imports.slice(-20).filter(isObject) : [];
  }
  return state;
}

/**
 * Guarda el estado y avisa a la interfaz cuando cambia. Si el navegador no permite
 * guardar (modo privado antiguo, almacenamiento lleno) la app sigue funcionando en
 * memoria y `saveError` queda con la explicación.
 */
export class Store {
  constructor({ storage, key = STORAGE_KEY, configDefaults = {} }) {
    this.storage = storage;
    this.key = key;
    this.baseConfig = { ...DEFAULT_CONFIG, ...configDefaults };
    this.listeners = new Set();
    this.saveError = null;
    this.corruptKey = null;
    this.state = emptyState(this.baseConfig);
  }

  load() {
    let text = null;
    try {
      text = this.storage.getItem(this.key);
    } catch {
      this.saveError = 'Este navegador no permite guardar datos. Lo que registres se perderá al cerrar la página.';
      return this.state;
    }
    if (text === null) return this.state;
    try {
      this.state = sanitizeState(JSON.parse(text), this.baseConfig);
    } catch {
      this.corruptKey = `${this.key}.danado-${Date.now()}`;
      try {
        this.storage.setItem(this.corruptKey, text);
      } catch {
        /* sin espacio: el original sigue en su clave hasta el primer guardado */
      }
      this.state = emptyState(this.baseConfig);
    }
    return this.state;
  }

  /** Vuelve a leer lo guardado (por ejemplo, si se editó desde otra pestaña). */
  reload() {
    this.state = emptyState(this.baseConfig);
    this.load();
    this.notify();
  }

  save() {
    try {
      this.storage.setItem(this.key, JSON.stringify(this.state));
      this.saveError = null;
      return true;
    } catch {
      this.saveError =
        'No se pudo guardar: el almacenamiento del navegador está lleno o bloqueado. Descarga una copia de seguridad ahora.';
      return false;
    }
  }

  /** Aplica un cambio, lo guarda y avisa. `change` recibe el estado y devuelve las partes nuevas. */
  update(change, { touch = true } = {}) {
    const patch = change(this.state);
    this.state = { ...this.state, ...patch };
    if (touch) this.state.meta = { ...this.state.meta, lastChangeAt: new Date().toISOString() };
    this.save();
    this.notify();
    return this.state;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify() {
    for (const listener of this.listeners) listener(this.state);
  }
}
