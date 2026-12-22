/**
 * La ruleta: dibuja los segmentos en un canvas (se pre-dibujan una vez y en cada
 * cuadro solo se rotan, así aguanta miles de espacios) y anima el giro hasta el
 * segmento que ya fue sorteado.
 */
import { TAU, mod, indexAtPointer, targetRotation, spinProgress, segmentColors } from './wheel-math.js';
import { formatCode, nameVariants } from './participants.js';

/** Rosa, rosa pastel, lila, pastel, malva y perla: vecinos siempre distinguibles. */
export const SEGMENT_PALETTE = ['#FF8FBD', '#FFECEF', '#D9A8FF', '#FFC2DB', '#C27A9E', '#FFF5F8'];
const INK = '#3E261C';
const FONT = "'Nunito', system-ui, sans-serif";
/** Radio de los segmentos respecto al ancho total (el borde dorado va por fuera). */
const RADIUS_RATIO = 0.452;

export class Wheel {
  constructor(canvas, { pointer = null, onSegment = () => {} } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.layer = document.createElement('canvas');
    this.pointer = pointer;
    this.onSegment = onSegment;
    this.entries = [];
    this.rotation = 0;
    this.highlight = -1;
    this.spinning = false;
    this.size = 0;

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    document.fonts?.ready.then(() => this.rebuild());
  }

  get count() {
    return this.entries.length;
  }

  setEntries(entries) {
    if (this.spinning) return;
    this.entries = entries.slice();
    this.highlight = -1;
    this.rebuild();
  }

  resize() {
    const css = this.canvas.clientWidth;
    if (!css) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const size = Math.round(css * dpr);
    if (size === this.size) return;
    this.size = size;
    this.scale = dpr;
    this.canvas.width = this.canvas.height = size;
    this.layer.width = this.layer.height = size;
    this.rebuild();
  }

  /** Dibuja los segmentos, las líneas y los nombres en la capa que luego rota. */
  rebuild() {
    if (!this.size) return;
    const ctx = this.layer.getContext('2d');
    const size = this.size;
    const px = this.scale; // 1px de CSS en píxeles del canvas
    const c = size / 2;
    const R = size * RADIUS_RATIO;
    const n = this.entries.length;
    ctx.clearRect(0, 0, size, size);

    const slots = n || 12;
    const slice = TAU / slots;
    const colors = n ? segmentColors(n, SEGMENT_PALETTE) : segmentColors(12, ['#FFECEF', '#FFF5F8']);

    for (let i = 0; i < slots; i++) {
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.arc(c, c, R, i * slice, (i + 1) * slice + (slots > 400 ? 0.002 : 0));
      ctx.closePath();
      ctx.fillStyle = colors[i];
      ctx.fill();
    }

    // Separadores: solo cuando los segmentos son lo bastante anchos para que se vean bien.
    const arc = R * slice;
    if (slots > 1 && arc >= 3 * px) {
      ctx.strokeStyle = arc >= 10 * px ? '#FFFFFF' : 'rgba(255,255,255,0.55)';
      ctx.lineWidth = (arc >= 10 * px ? 2 : 0.75) * px;
      ctx.beginPath();
      for (let i = 0; i < slots; i++) {
        ctx.moveTo(c, c);
        ctx.lineTo(c + R * Math.cos(i * slice), c + R * Math.sin(i * slice));
      }
      ctx.stroke();
    }

    // Volumen: un poco de sombra hacia el borde.
    const shade = ctx.createRadialGradient(c, c, R * 0.55, c, c, R);
    shade.addColorStop(0, 'rgba(62,38,28,0)');
    shade.addColorStop(1, 'rgba(62,38,28,0.16)');
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(c, c, R, 0, TAU);
    ctx.fill();

    if (n) this.drawLabels(ctx, c, R, slice);

    // Perlas doradas en cada división (como las de una caja de regalo).
    if (slots > 1 && slots <= 48) {
      for (let i = 0; i < slots; i++) {
        const x = c + (R - 9 * px) * Math.cos(i * slice);
        const y = c + (R - 9 * px) * Math.sin(i * slice);
        ctx.beginPath();
        ctx.arc(x, y, 4 * px, 0, TAU);
        ctx.fillStyle = '#B8923F';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x - px, y - px, 1.4 * px, 0, TAU);
        ctx.fillStyle = '#FFF1C7';
        ctx.fill();
      }
    }
    this.render();
  }

  drawLabels(ctx, c, R, slice) {
    const px = this.scale;
    const n = this.entries.length;
    const nameArc = R * 0.66 * slice;
    const nameFont = n === 1 ? R * 0.11 : Math.min(R * (n <= 8 ? 0.1 : 0.08), nameArc * 0.56);
    const codeArc = R * 0.9 * slice;
    const showNames = nameFont >= 9 * px;
    const codeFont = Math.min(12 * px, codeArc * 0.72);
    const showCodes = !showNames && codeFont >= 8 * px;
    if (!showNames && !showCodes) return;

    ctx.save();
    ctx.translate(c, c);
    ctx.fillStyle = INK;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = showNames ? `800 ${nameFont}px ${FONT}` : `700 ${codeFont}px ${FONT}`;
    const margin = (showNames ? 19 : 13) * px; // deja libres las perlas del borde
    const maxWidth = R - margin - R * 0.35; // el botón central y el moño tapan lo de adentro
    for (let i = 0; i < n; i++) {
      const entry = this.entries[i];
      ctx.save();
      ctx.rotate(i * slice + slice / 2);
      const text = showNames ? fitName(ctx, entry.name, maxWidth) : String(entry.code);
      ctx.fillText(text, R - margin, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  render() {
    if (!this.size) return;
    const { ctx, size } = this;
    const c = size / 2;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(this.rotation);
    ctx.drawImage(this.layer, -c, -c);
    if (this.highlight >= 0 && this.count) this.drawHighlight(ctx);
    ctx.restore();
  }

  /** Oscurece los demás segmentos y rodea al ganador con un contorno dorado y luminoso. */
  drawHighlight(ctx) {
    const px = this.scale;
    const R = this.size * RADIUS_RATIO;
    const slice = TAU / this.count;
    const mid = this.highlight * slice + slice / 2;
    const half = Math.max(slice / 2, 0.012);
    if (half * 2 < TAU) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, R, mid + half, mid - half + TAU);
      ctx.closePath();
      ctx.fillStyle = 'rgba(62,18,48,0.38)';
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, R - 2 * px, mid - half, mid + half);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(199,125,255,0.95)';
    ctx.shadowBlur = 18 * px;
    ctx.strokeStyle = '#B8923F';
    ctx.lineWidth = 5 * px;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#FFF1C7';
    ctx.lineWidth = 1.5 * px;
    ctx.stroke();
  }

  clearHighlight() {
    if (this.highlight === -1) return;
    this.highlight = -1;
    this.render();
  }

  /**
   * Gira hasta el segmento `index` (ya sorteado). `offset` es la posición dentro del
   * segmento donde queda la flecha y `turns` las vueltas completas; ninguno de los
   * dos cambia quién gana.
   */
  spin({ index, offset, turns, durationMs }) {
    if (this.spinning) return Promise.reject(new Error('La ruleta ya está girando.'));
    const n = this.count;
    const from = this.rotation;
    const to = targetRotation({ from, index, n, offset, turns });
    this.spinning = true;
    this.highlight = -1;

    return new Promise((resolve) => {
      let start = null;
      let last = indexAtPointer(from, n);
      let done = false;

      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(safety);
        this.rotation = mod(to, TAU);
        this.spinning = false;
        this.highlight = index;
        this.render();
        this.onSegment(index, { speed: 0, final: true });
        resolve();
      };
      // Si el navegador pausa la animación (pestaña en segundo plano), el resultado igual se muestra.
      const safety = setTimeout(finish, durationMs + 1500);

      const frame = (now) => {
        if (done) return;
        if (start === null) start = now;
        const t = Math.min(1, (now - start) / durationMs);
        const previous = this.rotation;
        this.rotation = from + (to - from) * spinProgress(t);
        this.render();
        const current = indexAtPointer(this.rotation, n);
        if (current !== last) {
          last = current;
          const speed = this.rotation - previous;
          this.flickPointer(speed);
          this.onSegment(current, { speed, final: false });
        }
        if (t < 1) requestAnimationFrame(frame);
        else finish();
      };
      requestAnimationFrame(frame);
    });
  }

  /** La flecha "rebota" cada vez que pasa una división. */
  flickPointer(speed) {
    if (!this.pointer?.animate) return;
    this.flick?.cancel();
    const angle = -Math.min(22, 8 + speed * 90);
    this.flick = this.pointer.animate(
      [{ transform: `translateX(-50%) rotate(${angle}deg)` }, { transform: 'translateX(-50%) rotate(0deg)' }],
      { duration: 130, easing: 'ease-out' },
    );
  }

  /** Texto para lectores de pantalla. */
  describe() {
    if (!this.count) return 'Ruleta vacía';
    return `Ruleta con ${this.count} ${this.count === 1 ? 'espacio' : 'espacios'}`;
  }

  entryLabel(index) {
    const entry = this.entries[index];
    return entry ? { name: entry.name, code: formatCode(entry.code), type: entry.type } : null;
  }
}

/** La versión más completa del nombre que cabe a lo largo del radio. */
function fitName(ctx, name, maxWidth) {
  const variants = nameVariants(name);
  const fits = variants.find((text) => ctx.measureText(text).width <= maxWidth);
  return fits ?? fitText(ctx, variants.at(-1), maxWidth);
}

/** Recorta con "…" cuando ni la versión corta cabe. */
function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let low = 1;
  let high = text.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (ctx.measureText(text.slice(0, middle).trimEnd() + '…').width <= maxWidth) low = middle;
    else high = middle - 1;
  }
  return text.slice(0, low).trimEnd() + '…';
}
