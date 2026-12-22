/**
 * Sorteo: selección aleatoria justa del ganador.
 *
 * Reglas:
 *  - Cada espacio (registro) es una oportunidad. El sorteo se hace sobre el índice
 *    de los registros individuales, nunca sobre la lista de personas.
 *  - El azar viene de crypto.getRandomValues() y se usa muestreo por rechazo para
 *    que no exista sesgo de módulo: todos los índices tienen la misma probabilidad.
 *  - El ganador se decide ANTES de animar; la ruleta solo representa ese resultado.
 */
import { personKey } from './participants.js';
import { secureRandomInt } from './random.js';

export { secureRandomInt, secureRandomUnit } from './random.js';

/** Claves de las personas que ya ganaron (según el historial). */
export function previousWinnerKeys(draws) {
  return new Set(draws.map((draw) => personKey(draw.name)));
}

/**
 * Espacios que entran al sorteo. Por defecto entran TODOS; solo si se activa la
 * opción, salen los espacios de quienes ya ganaron antes.
 */
export function eligibleEntries(entries, draws, excludePreviousWinners = false) {
  if (!excludePreviousWinners) return entries.slice();
  const winners = previousWinnerKeys(draws);
  return entries.filter((entry) => !winners.has(personKey(entry.name)));
}

/** Elige el ganador entre los espacios elegibles. */
export function pickWinner(eligible, cryptoImpl = globalThis.crypto) {
  if (!eligible.length) throw new Error('No hay espacios para sortear.');
  const index = secureRandomInt(eligible.length, cryptoImpl);
  return { index, entry: eligible[index] };
}
