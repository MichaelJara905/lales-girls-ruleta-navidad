/**
 * Historial de sorteos. Cada resultado se guarda en el momento en que se decide
 * (antes de la animación), así recargar la página a mitad de giro no permite
 * "repetir" un sorteo.
 */
import { personKey, newId } from './participants.js';

export function createDrawRecord({ draws, winner, eligible, excludedPrevious, prize, now = new Date(), makeId = newId }) {
  const winnerKey = personKey(winner.name);
  const people = new Set(eligible.map((entry) => personKey(entry.name)));
  return {
    id: 'd' + makeId().slice(1),
    number: draws.reduce((max, draw) => Math.max(max, draw.number), 0) + 1,
    entryId: winner.id,
    code: winner.code,
    name: winner.name,
    type: winner.type,
    at: now.toISOString(),
    totalInDraw: eligible.length,
    personEntries: eligible.filter((entry) => personKey(entry.name) === winnerKey).length,
    peopleInDraw: people.size,
    excludedPrevious,
    prize,
    revealed: false,
  };
}

const dateTime = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
const dateOnly = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short' });

export function formatDateTime(iso) {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? '—' : dateTime.format(new Date(time));
}

export function formatShortDate(iso) {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? '—' : dateOnly.format(new Date(time));
}
