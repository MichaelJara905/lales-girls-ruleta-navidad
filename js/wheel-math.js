/**
 * Geometría y movimiento de la ruleta (sin DOM, para poder probarlo).
 *
 * Convención: los segmentos se dibujan en sentido horario desde el ángulo 0 (las 3 en
 * punto) y la ruleta gira `rotation` radianes en sentido horario. La flecha está fija
 * arriba (-90°).
 */

export const TAU = Math.PI * 2;
export const POINTER_ANGLE = -Math.PI / 2;

export function mod(value, n) {
  return ((value % n) + n) % n;
}

/** Índice del segmento que queda bajo la flecha con la rotación dada. */
export function indexAtPointer(rotation, n) {
  if (n <= 0) return -1;
  const local = mod(POINTER_ANGLE - rotation, TAU);
  return Math.min(n - 1, Math.floor(local / (TAU / n)));
}

/**
 * Rotación final (mayor que `from`) que deja el segmento `index` bajo la flecha,
 * en la posición `offset` (0 a 1) dentro del segmento, después de `turns` vueltas.
 */
export function targetRotation({ from, index, n, offset, turns }) {
  const local = (index + offset) * (TAU / n);
  const wanted = mod(POINTER_ANGLE - local, TAU);
  const delta = mod(wanted - mod(from, TAU), TAU);
  return from + turns * TAU + delta;
}

/* Perfil del giro: arranque suave (primer ACCEL del tiempo) y frenado largo hasta detenerse. */
const ACCEL = 0.14;
const BRAKE = 2.6;
const TOTAL_AREA = ACCEL / 2 + ((1 - ACCEL) * 2) / (BRAKE + 2);

/** Avance del giro (0 a 1) según el tiempo transcurrido (0 a 1). Continuo y sin saltos. */
export function spinProgress(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (t < ACCEL) {
    const x = t / ACCEL;
    return (ACCEL * (x ** 3 - x ** 4 / 2)) / TOTAL_AREA;
  }
  const u = 1 - (t - ACCEL) / (1 - ACCEL);
  const braked = 2 / (BRAKE + 2) - u ** (BRAKE + 1) + (BRAKE / (BRAKE + 2)) * u ** (BRAKE + 2);
  return (ACCEL / 2 + (1 - ACCEL) * braked) / TOTAL_AREA;
}

/**
 * Colores de cada segmento, sin que dos vecinos (tampoco el último y el primero)
 * queden del mismo color.
 */
export function segmentColors(n, palette) {
  const colors = [];
  for (let i = 0; i < n; i++) colors.push(palette[i % palette.length]);
  if (n > 1 && colors[n - 1] === colors[0]) {
    colors[n - 1] = palette.find((c) => c !== colors[n - 2] && c !== colors[0]) ?? colors[n - 1];
  }
  return colors;
}
