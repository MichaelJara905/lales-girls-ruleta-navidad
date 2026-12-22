/**
 * Azar seguro: crypto.getRandomValues() con muestreo por rechazo, para que no haya
 * sesgo de módulo y todos los valores tengan la misma probabilidad.
 */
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
