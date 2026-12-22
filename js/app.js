/**
 * Arranque de la aplicación: datos, pantallas, navegación y ajustes globales.
 */
import { $, $$, el, toast, downloadFile } from './ui.js';
import { icon, hydrateIcons } from './icons.js';
import { Store, STORAGE_KEY, DEMO_KEY } from './storage.js';
import { SoundFX, createSnow, createGarland } from './effects.js';
import { createDrawView } from './view-draw.js';
import { createPeopleView } from './view-participants.js';
import { createHistoryView } from './view-history.js';
import { createSettingsView } from './view-settings.js';
import { demoData } from './demo.js';

const TABS = ['sorteo', 'participantes', 'historial', 'ajustes'];

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    // Navegación muy restringida: se trabaja en memoria y se avisa.
    const memory = new Map();
    return {
      getItem: (key) => memory.get(key) ?? null,
      setItem: () => { throw new Error('sin almacenamiento'); },
    };
  }
}

const isDemo = new URLSearchParams(location.search).has('demo');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = new Store({
  storage: safeStorage(),
  key: isDemo ? DEMO_KEY : STORAGE_KEY,
  configDefaults: { effects: !reducedMotion },
});
store.load();
if (isDemo && !store.state.entries.length && !store.state.draws.length) store.update(() => demoData(), { touch: false });

const sound = new SoundFX();
let busy = false;

const app = {
  store,
  sound,
  isDemo,
  isBusy: () => busy,
  setBusy(value) {
    busy = value;
    document.body.classList.toggle('is-spinning', value);
    for (const link of $$('.tabs a')) link.setAttribute('aria-disabled', String(value));
  },
  navigate(tab) {
    location.hash = tab;
  },
  enterDemo() {
    location.href = `${location.pathname}?demo=1#sorteo`;
  },
  showWinner: (draw) => drawView.showWinner(draw),
};

hydrateIcons();
createGarland($('#garland'));

const drawView = createDrawView(app);
const views = [drawView, createPeopleView(app), createHistoryView(app), createSettingsView(app)];

let effectsOn = null;
function renderChrome(state) {
  const { config } = state;
  sound.enabled = config.sound;
  $('#headerText').textContent = config.headerText;
  $('#brandLogo').alt = config.businessName;
  document.title = `${config.headerText} · ${config.businessName}`;

  const soundToggle = $('#soundToggle');
  soundToggle.setAttribute('aria-pressed', String(config.sound));
  soundToggle.title = config.sound ? 'Silenciar' : 'Activar sonido';
  soundToggle.setAttribute('aria-label', config.sound ? 'Silenciar' : 'Activar sonido');
  soundToggle.replaceChildren(icon(config.sound ? 'volume-2' : 'volume-x'));

  if (effectsOn !== config.effects) {
    effectsOn = config.effects;
    document.body.classList.toggle('no-effects', !config.effects);
    createSnow($('#snow'), config.effects);
  }

  const banner = $('#storageBanner');
  banner.hidden = !store.saveError;
  banner.textContent = store.saveError ?? '';
}

function renderAll(state) {
  renderChrome(state);
  for (const view of views) view.render(state);
}

store.subscribe(renderAll);

/* ---------- Navegación ---------- */
function currentTab() {
  const tab = location.hash.replace('#', '');
  return TABS.includes(tab) ? tab : 'sorteo';
}

function route() {
  let tab = currentTab();
  if (busy && tab !== 'sorteo') {
    history.replaceState(null, '', '#sorteo');
    tab = 'sorteo';
  }
  if (tab !== 'sorteo') exitPresentation();
  for (const name of TABS) $(`#view-${name}`).hidden = name !== tab;
  for (const link of $$('.tabs a')) {
    if (link.dataset.tab === tab) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.body.dataset.tab = tab;
  if (tab === 'sorteo') drawView.resize();
  window.scrollTo({ top: 0 });
}

window.addEventListener('hashchange', route);
for (const link of $$('.tabs a')) {
  link.addEventListener('click', (event) => {
    if (busy) event.preventDefault();
  });
}

/* ---------- Sonido y pantalla completa ---------- */
$('#soundToggle').addEventListener('click', () => {
  const next = !store.state.config.sound;
  sound.enabled = next;
  if (next) sound.unlock();
  store.update((s) => ({ config: { ...s.config, sound: next } }), { touch: false });
});

const presentToggle = $('#presentToggle');
function setPresentation(on) {
  document.body.classList.toggle('presenting', on);
  presentToggle.setAttribute('aria-pressed', String(on));
  presentToggle.title = on ? 'Salir de pantalla completa' : 'Pantalla completa';
  presentToggle.setAttribute('aria-label', presentToggle.title);
  presentToggle.replaceChildren(icon(on ? 'minimize' : 'maximize'));
  drawView.resize();
}
function exitPresentation() {
  if (!document.body.classList.contains('presenting')) return;
  setPresentation(false);
  if (document.fullscreenElement) document.exitFullscreen?.();
}
presentToggle.addEventListener('click', async () => {
  if (document.body.classList.contains('presenting')) return exitPresentation();
  if (currentTab() !== 'sorteo') location.hash = 'sorteo';
  setPresentation(true);
  try {
    await document.documentElement.requestFullscreen?.();
  } catch {
    /* iPhone no permite pantalla completa: queda el modo presentación */
  }
});
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) exitPresentation();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !$('dialog[open]')) exitPresentation();
});

/* ---------- Demo y otras pestañas ---------- */
if (isDemo) {
  $('#demoBanner').hidden = false;
  document.body.classList.add('demo');
  $('#demoExit').addEventListener('click', () => { location.href = `${location.pathname}#sorteo`; });
  $('#demoReset').addEventListener('click', () => {
    if (busy) return;
    store.update(() => demoData(), { touch: false });
    toast('Datos de demostración reiniciados.');
  });
}

// Cambios hechos en otra pestaña: se leen de inmediato (así no se pisan al guardar).
// Durante un giro no se ve nada raro: la pantalla del sorteo espera a que termine.
window.addEventListener('storage', (event) => {
  if (event.key === store.key || event.key === null) store.reload();
});

window.addEventListener('beforeunload', (event) => {
  // El resultado ya está guardado, pero avisa para no cortar el momento en vivo.
  if (busy) event.preventDefault();
});

/* ---------- Inicio ---------- */
presentToggle.replaceChildren(icon('maximize'));
renderAll(store.state);
route();

if (store.corruptKey) {
  const raw = safeStorage().getItem(store.corruptKey);
  const banner = $('#storageBanner');
  banner.hidden = false;
  banner.replaceChildren(
    'Los datos guardados estaban dañados y se apartaron sin borrarlos. Restaura una copia de seguridad desde Ajustes. ',
    el('button', { type: 'button', class: 'btn btn-small btn-secondary', onClick: () => downloadFile('datos-danados.json', raw ?? '', 'application/json') }, 'Descargar datos dañados'),
  );
}

drawView.revealPending();
document.body.classList.add('ready');
