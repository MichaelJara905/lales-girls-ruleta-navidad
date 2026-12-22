/**
 * Pantalla del sorteo: ruleta, panel informativo y anuncio del ganador.
 */
import { $, toast, confirmDialog, plural } from './ui.js';
import { Wheel } from './wheel.js';
import { eligibleEntries, pickWinner, secureRandomInt, secureRandomUnit } from './lottery.js';
import { arrangeForWheel, computeStats, formatCode, formatChance, TYPE_LABEL } from './participants.js';
import { createDrawRecord, formatDateTime } from './history.js';
import { launchConfetti } from './effects.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const number = new Intl.NumberFormat('es-CO');
const signatureOf = (entries) => entries.map((e) => `${e.id}:${e.code}:${e.name}`).join('|');

export function createDrawView(app) {
  const wheelBox = $('#wheel');
  const dialog = $('#winnerDialog');
  const spinButtons = [$('#spinButton'), $('#spinHub')];
  buildRim($('#wheelRim'));

  const wheel = new Wheel($('#wheelCanvas'), {
    pointer: $('#wheelPointer'),
    onSegment: (index, { speed, final }) => {
      const info = wheel.entryLabel(index);
      if (!info) return;
      setTicker(final ? 'Ganador' : 'En la flecha', info.name, info.code, final ? 'won' : 'spinning');
      if (!final) app.sound.tick(speed);
    },
  });

  let signature = null;
  let spinning = false;
  let holdWheel = false; // mientras se anuncia el ganador, la ruleta se queda donde paró
  let result = null;
  let stopConfetti = null;

  function setTicker(label, name, code = '', state = 'idle') {
    $('#ticker').dataset.state = state;
    $('#tickerLabel').textContent = label;
    $('#tickerName').textContent = name;
    $('#tickerCode').textContent = code;
  }

  function setStatus(state, text) {
    const chip = $('#statusChip');
    chip.dataset.state = state;
    chip.textContent = text;
  }

  function eligibleNow(state) {
    return eligibleEntries(state.entries, state.draws, state.config.excludePreviousWinners);
  }

  function render(state) {
    if (spinning) return; // durante el giro no cambia nada en pantalla
    const eligible = eligibleNow(state);
    const next = signatureOf(eligible);
    if (next !== signature && !holdWheel) {
      signature = next;
      wheel.setEntries(arrangeForWheel(eligible));
      result = null;
      wheelBox.classList.remove('won');
    }

    const { total, people, boletas, extras } = computeStats(state.entries);
    const draws = state.draws.filter((d) => d.revealed);
    for (const [id, value] of Object.entries({ statTotal: total, statPeople: people, statTickets: boletas, statExtras: extras, statDraws: draws.length })) {
      $(`#${id}`).textContent = number.format(value);
    }
    $('#statLast').textContent = draws.length ? draws.at(-1).name : '—';
    $('#prizeName').textContent = state.config.prizeName;
    $('#headerCounts').textContent = total
      ? `${plural(total, 'espacio', 'espacios')} · ${plural(people, 'persona', 'personas')}`
      : 'Aún no hay participantes';
    $('#wheelCanvas').setAttribute('aria-label', wheel.describe());

    const empty = eligible.length === 0;
    $('#wheelEmpty').hidden = !empty || holdWheel;
    $('#wheelEmptyText').textContent = total
      ? 'Todos los espacios son de ganadores anteriores. Apaga la exclusión en Ajustes o registra más.'
      : 'Registra participantes para llenar la ruleta.';
    for (const button of spinButtons) button.disabled = empty;

    const excluded = total - eligible.length;
    const note = $('#stageNote');
    note.hidden = !(state.config.excludePreviousWinners && excluded > 0);
    note.textContent = `Excluyendo ganadores anteriores: ${plural(excluded, 'espacio queda', 'espacios quedan')} fuera de este sorteo.`;

    if (result) {
      setStatus('won', '¡Ganador anunciado!');
    } else {
      if (empty) {
        setStatus('empty', total ? 'Sin espacios en juego' : 'Sin participantes');
        setTicker('En la ruleta', 'Aún no hay espacios');
      } else {
        setStatus('ready', 'Listo para girar');
        setTicker('En la ruleta', plural(eligible.length, 'espacio en juego', 'espacios en juego'));
      }
    }
    $('#spinButtonLabel').textContent = draws.length ? 'Girar de nuevo' : 'Girar la ruleta';
  }

  async function startSpin() {
    if (spinning || holdWheel) return;
    app.sound.unlock(); // dentro del clic, para que el celular permita el sonido
    const state = app.store.state;
    const eligible = eligibleNow(state);
    if (!eligible.length) {
      toast('Registra al menos un espacio antes de girar.', { type: 'info' });
      return;
    }
    if (state.config.confirmSpin) {
      const { people } = computeStats(eligible);
      const number = state.draws.reduce((max, d) => Math.max(max, d.number), 0) + 1;
      const ok = await confirmDialog({
        title: `¿Todo listo para el sorteo n.º ${number}?`,
        message: `Participan ${plural(eligible.length, 'espacio', 'espacios')} de ${plural(people, 'persona', 'personas')}. El ganador se elige al azar al pulsar el botón y queda guardado en el historial.`,
        confirmLabel: 'Girar ahora',
      });
      if (!ok || spinning) return;
    }
    await runSpin();
  }

  async function runSpin() {
    const { entries, draws, config } = app.store.state;
    const eligible = eligibleEntries(entries, draws, config.excludePreviousWinners);
    if (!eligible.length || spinning) return;
    const pool = arrangeForWheel(eligible); // el índice sorteado es el del segmento

    // 1) Se sortea y se guarda el resultado. 2) La ruleta lo representa.
    const { index, entry } = pickWinner(pool);
    const draw = createDrawRecord({
      draws,
      winner: entry,
      eligible: pool,
      excludedPrevious: config.excludePreviousWinners,
      prize: config.prizeName,
    });

    spinning = true;
    app.setBusy(true);
    result = null;
    wheel.setEntries(pool);
    signature = signatureOf(eligible);
    app.store.update((s) => ({ draws: [...s.draws, draw] }));

    wheelBox.classList.remove('won');
    wheelBox.classList.add('spinning');
    setStatus('spinning', 'Girando…');
    for (const button of spinButtons) button.disabled = true;
    $('#spinButtonLabel').textContent = 'Girando…';
    wheelBox.scrollIntoView({ block: 'center', behavior: 'smooth' });

    const seconds = config.spinSeconds;
    await wheel.spin({
      index,
      turns: Math.round(seconds * 0.9) + secureRandomInt(3),
      offset: 0.15 + 0.7 * secureRandomUnit(),
      durationMs: seconds * 1000,
    });

    wheelBox.classList.remove('spinning');
    wheelBox.classList.add('won');
    holdWheel = true;
    result = draw;
    app.sound.celebrate();
    app.store.update((s) => ({ draws: s.draws.map((d) => (d.id === draw.id ? { ...d, revealed: true } : d)) }), { touch: false });
    await wait(1100);
    spinning = false;
    app.setBusy(false);
    render(app.store.state);
    showWinner(draw);
  }

  function showWinner(draw, { recovered = false } = {}) {
    $('#winnerName').textContent = draw.name;
    $('#winnerEntry').textContent = `Espacio ${formatCode(draw.code)} · ${draw.type === 'extra' ? TYPE_LABEL.extra : 'Boleta comprada'}`;
    $('#winnerChance').textContent = draw.totalInDraw
      ? `Participaba con ${plural(draw.personEntries, 'espacio', 'espacios')} de ${draw.totalInDraw} (${formatChance(draw.personEntries, draw.totalInDraw)})`
      : '';
    $('#winnerPrize').textContent = draw.prize || app.store.state.config.prizeName;
    const when = [`Sorteo n.º ${draw.number}`, formatDateTime(draw.at), recovered ? 'decidido antes de recargar la página' : null];
    $('#winnerMeta').textContent = `${app.store.state.config.raffleName}\n${when.filter(Boolean).join(' · ')}`;
    $('#winnerDemo').hidden = !app.isDemo;

    if (!dialog.open) dialog.showModal();
    dialog.classList.remove('play');
    void dialog.offsetWidth; // reinicia la animación del regalo
    dialog.classList.add('play');
    $('#winnerClose').focus({ preventScroll: true });
    stopConfetti?.();
    stopConfetti = app.store.state.config.effects ? launchConfetti($('#confetti')) : null;
  }

  /** Si la página se recargó a mitad de un giro, muestra el resultado que ya estaba decidido. */
  function revealPending() {
    const pending = app.store.state.draws.filter((d) => !d.revealed);
    if (!pending.length) return;
    app.store.update((s) => ({ draws: s.draws.map((d) => ({ ...d, revealed: true })) }), { touch: false });
    showWinner(pending.at(-1), { recovered: true });
  }

  for (const button of spinButtons) button.addEventListener('click', startSpin);
  $('#winnerClose').addEventListener('click', () => dialog.close());
  $('#winnerHistory').addEventListener('click', () => {
    dialog.close();
    app.navigate('historial');
  });
  dialog.addEventListener('close', () => {
    stopConfetti?.();
    stopConfetti = null;
    holdWheel = false;
    render(app.store.state);
  });

  return {
    render,
    revealPending,
    showWinner,
    resize: () => wheel.resize(),
    get spinning() {
      return spinning;
    },
  };
}

/** Borde dorado con luces alrededor de la ruleta. */
function buildRim(holder) {
  const lamps = 32;
  const colors = ['#FFF6DC', '#FFD3E6', '#EBD3FF'];
  let content = '';
  for (let i = 0; i < lamps; i++) {
    const angle = (i / lamps) * Math.PI * 2 - Math.PI / 2 + Math.PI / lamps;
    const x = (500 + 473 * Math.cos(angle)).toFixed(1);
    const y = (500 + 473 * Math.sin(angle)).toFixed(1);
    content +=
      `<g transform="translate(${x} ${y})"><circle class="glow" style="--i:${i}" r="23" fill="url(#lampGlow)"/>` +
      `<circle r="9.5" fill="${colors[i % 3]}"/><circle cx="-3" cy="-3" r="3" fill="#fff"/></g>`;
  }
  holder.innerHTML = `<svg viewBox="0 0 1000 1000">
    <defs>
      <linearGradient id="rimGold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#F3DFA6"/><stop offset="0.28" stop-color="#B8923F"/>
        <stop offset="0.5" stop-color="#FFF1C7"/><stop offset="0.72" stop-color="#A37A2C"/>
        <stop offset="1" stop-color="#E7C983"/>
      </linearGradient>
      <radialGradient id="lampGlow">
        <stop offset="0" stop-color="#fff"/><stop offset="0.4" stop-color="#FFF1C7" stop-opacity="0.85"/>
        <stop offset="1" stop-color="#FFF1C7" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="500" cy="500" r="473" fill="none" stroke="url(#rimGold)" stroke-width="47"/>
    <circle cx="500" cy="500" r="497" fill="none" stroke="#8C6620" stroke-width="3"/>
    <circle cx="500" cy="500" r="449" fill="none" stroke="#8C6620" stroke-width="2.5"/>
    ${content}
  </svg>`;
}
