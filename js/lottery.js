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

const UINT32_RANGE = 0x100000000; // 2^32

/** Entero uniforme en [0, maxExclusive). */
export function secureRandomInt(maxExclusive, cryptoImpl = globalThis.crypto) {
  if (!Number.isSafeInteger(maxExclusive) || maxExclusive < 1 || maxExclusive > UINT32_RANGE) {
    throw new RangeError(`secureRandomInt: rango inválido (${maxExclusive})`);
  }
  if (!cryptoImpl || typeof cryptoImpl.getRandomValues !== 'function') {
    throw new Error('Este navegador no permite generar números aleatorios seguros (crypto.getRandomValues).');
  }
  // Múltiplo más grande de maxExclusive que cabe en 32 bits: lo que pase de ahí se descarta.
  const limit = UINT32_RANGE - (UINT32_RANGE % maxExclusive);
  const buffer = new Uint32Array(1);
  do {
    cryptoImpl.getRandomValues(buffer);
  } while (buffer[0] >= limit);
  return buffer[0] % maxExclusive;
}

/** Decimal uniforme en [0, 1). Solo se usa para detalles visuales (dónde para dentro del segmento). */
export function secureRandomUnit(cryptoImpl = globalThis.crypto) {
  return secureRandomInt(1_000_000, cryptoImpl) / 1_000_000;
}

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
