/**
 * Efectos: sonidos (generados con Web Audio, sin archivos), nieve, guirnalda y confeti.
 */

export class SoundFX {
  constructor() {
    this.context = null;
    this.enabled = true;
    this.lastTick = 0;
  }

  /** Debe llamarse dentro de un toque/clic: así iPhone y Android permiten el audio. */
  unlock() {
    if (!this.enabled) return;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    this.context ??= new Context();
    if (this.context.state === 'suspended') this.context.resume();
  }

  tone({ freq, start = 0, duration = 0.2, gain = 0.15, type = 'sine', slideTo = null }) {
    const audio = this.context;
    if (!this.enabled || !audio || audio.state !== 'running') return;
    const at = audio.currentTime + start;
    const oscillator = audio.createOscillator();
    const volume = audio.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(freq, at);
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, at + duration);
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(gain, at + 0.008);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(volume).connect(audio.destination);
    oscillator.start(at);
    oscillator.stop(at + duration + 0.05);
  }

  /** "Clic" de la flecha; como máximo uno cada 45 ms. */
  tick(speed = 0) {
    const now = performance.now();
    if (now - this.lastTick < 45) return;
    this.lastTick = now;
    const pitch = 1100 + Math.min(700, speed * 2500);
    this.tone({ freq: pitch, slideTo: pitch * 0.55, duration: 0.045, gain: 0.09, type: 'triangle' });
  }

  /** Campanitas y acorde de celebración. */
  celebrate() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      this.tone({ freq, start: i * 0.12, duration: 0.9, gain: 0.13, type: 'sine' });
      this.tone({ freq: freq * 2.76, start: i * 0.12, duration: 0.4, gain: 0.025 });
    });
    notes.slice(0, 3).forEach((freq) => this.tone({ freq: freq * 2, start: 0.55, duration: 1.4, gain: 0.05, type: 'triangle' }));
    for (let i = 0; i < 9; i++) {
      this.tone({ freq: 2600 + (i % 3) * 420, start: 0.6 + i * 0.09, duration: 0.18, gain: 0.03 });
    }
  }
}

const SNOW_COLORS = ['#FF8FBD', '#D9A8FF', '#FFC2DB', '#E3C27A'];

/** Copos y destellos suaves cayendo por detrás del contenido. */
export function createSnow(layer, enabled) {
  layer.replaceChildren();
  if (!enabled) return;
  const count = window.matchMedia('(max-width: 720px)').matches ? 16 : 30;
  for (let i = 0; i < count; i++) {
    const flake = document.createElement('span');
    flake.className = i % 5 === 0 ? 'flake flake-star' : 'flake';
    const size = 4 + ((i * 7) % 9);
    flake.style.cssText = [
      `left:${(i * 100) / count + ((i * 37) % 7) - 3}%`,
      `--size:${size}px`,
      `--color:${SNOW_COLORS[i % SNOW_COLORS.length]}`,
      `--fall:${14 + ((i * 11) % 13)}s`,
      `--delay:-${(i * 2.3) % 24}s`,
      `--drift:${((i % 2 ? 1 : -1) * (12 + ((i * 13) % 30)))}px`,
    ].join(';');
    layer.append(flake);
  }
}

/** Guirnalda de luces en la parte superior. */
export function createGarland(holder) {
  const spans = 16;
  const width = 1600;
  const step = width / spans;
  const bulbColors = ['#FF8FBD', '#B8923F', '#C77DFF', '#C27A9E'];
  let path = 'M0 2';
  const bulbs = [];
  for (let i = 0; i < spans; i++) {
    const x = i * step;
    path += ` Q ${x + step / 2} 22 ${x + step} 2`;
    for (const [offset, y] of [[0.25, 9.5], [0.5, 12], [0.75, 9.5]]) {
      const index = bulbs.length;
      bulbs.push(
        `<g transform="translate(${x + step * offset} ${y})"><rect x="-2.5" y="-1" width="5" height="4" rx="1" fill="#B8923F"/>` +
          `<ellipse class="bulb" style="--i:${index % 7}" cy="8" rx="4.6" ry="6" fill="${bulbColors[index % 4]}"/></g>`,
      );
    }
  }
  holder.innerHTML =
    `<svg viewBox="0 0 ${width} 30" preserveAspectRatio="xMidYMin slice" aria-hidden="true">` +
    `<path d="${path}" fill="none" stroke="#7A5348" stroke-opacity="0.45" stroke-width="1.4"/>${bulbs.join('')}</svg>`;
}

const CONFETTI_COLORS = ['#FF8FBD', '#C77DFF', '#FFECEF', '#B8923F', '#F3DFA6', '#C27A9E', '#FFFFFF'];

/** Confeti desde las dos esquinas y lluvia desde arriba. Devuelve una función para detenerlo. */
export function launchConfetti(canvas, { duration = 6500 } = {}) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.clientWidth || window.innerWidth;
  const height = canvas.clientHeight || window.innerHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.scale(dpr, dpr);

  const amount = width < 720 ? 150 : 260;
  const particles = [];
  const add = (x, y, vx, vy, delay) => {
    particles.push({
      x, y, vx, vy, delay,
      size: 6 + Math.random() * 7,
      color: CONFETTI_COLORS[particles.length % CONFETTI_COLORS.length],
      shape: ['rect', 'rect', 'circle', 'star', 'ribbon'][particles.length % 5],
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.3,
      wobble: Math.random() * Math.PI * 2,
    });
  };
  const power = Math.min(1.25, height / 700);
  for (let i = 0; i < amount; i++) {
    const side = i % 2;
    const x = side ? width + 10 : -10;
    const direction = side ? -1 : 1;
    if (i < amount * 0.65) {
      add(x, height * 0.85, direction * (3 + Math.random() * (width / 90)), -(9 + Math.random() * 13) * power, i * 2);
    } else {
      add(Math.random() * width, -20 - Math.random() * height * 0.5, (Math.random() - 0.5) * 2, 1 + Math.random() * 2, i * 6);
    }
  }

  let frameId = 0;
  let start = null;
  const draw = (particle) => {
    const { size } = particle;
    ctx.save();
    ctx.translate(particle.x, particle.y);
    ctx.rotate(particle.angle);
    ctx.fillStyle = ctx.strokeStyle = particle.color;
    if (particle.shape === 'rect') ctx.fillRect(-size / 2, -size / 4, size, (size / 2) * Math.abs(Math.cos(particle.wobble)) + 1);
    else if (particle.shape === 'circle') {
      ctx.beginPath();
      ctx.arc(0, 0, size / 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (particle.shape === 'star') {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const radius = i % 2 ? size * 0.18 : size * 0.6;
        ctx.lineTo(Math.cos((i * Math.PI) / 4) * radius, Math.sin((i * Math.PI) / 4) * radius);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-size, 0);
      ctx.quadraticCurveTo(-size / 2, -size / 1.5, 0, 0);
      ctx.quadraticCurveTo(size / 2, size / 1.5, size, 0);
      ctx.stroke();
    }
    ctx.restore();
  };

  const tick = (now) => {
    start ??= now;
    const elapsed = now - start;
    ctx.clearRect(0, 0, width, height);
    let alive = 0;
    for (const particle of particles) {
      if (elapsed < particle.delay) {
        alive++;
        continue;
      }
      particle.vy = Math.min(particle.vy + 0.28, 3.4);
      particle.vx *= 0.975;
      particle.wobble += 0.12;
      particle.x += particle.vx + Math.sin(particle.wobble) * 0.8;
      particle.y += particle.vy;
      particle.angle += particle.spin;
      if (particle.y < height + 30) {
        alive++;
        draw(particle);
      }
    }
    if (alive && elapsed < duration) frameId = requestAnimationFrame(tick);
    else ctx.clearRect(0, 0, width, height);
  };
  frameId = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(frameId);
    ctx.clearRect(0, 0, width, height);
  };
}
