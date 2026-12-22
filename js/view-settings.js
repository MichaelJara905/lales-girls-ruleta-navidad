/**
 * Ajustes: textos, giro, sonido y efectos, datos y restablecimiento.
 */
import { $, el, toast, openDialog, confirmDialog, plural } from './ui.js';
import { DEFAULT_CONFIG, emptyState } from './storage.js';
import { formatDateTime } from './history.js';
import { downloadBackup, restoreBackup, importPeople, exportPeople, exportHistory } from './data-actions.js';

const TEXT_FIELDS = ['raffleName', 'businessName', 'headerText', 'prizeName'];
const SWITCHES = { optConfirm: 'confirmSpin', optExclude: 'excludePreviousWinners', optSound: 'sound', optEffects: 'effects' };

export function createSettingsView(app) {
  const texts = $('#textsForm');
  const seconds = $('#spinSeconds');

  const setConfig = (patch) => {
    if (app.isBusy()) return;
    app.store.update((s) => ({ config: { ...s.config, ...patch } }));
  };

  function render(state) {
    const { config, meta, entries, draws } = state;
    for (const name of TEXT_FIELDS) {
      const input = texts.elements[name];
      if (document.activeElement !== input) input.value = config[name];
    }
    seconds.value = config.spinSeconds;
    showSeconds();
    for (const [id, key] of Object.entries(SWITCHES)) $(`#${id}`).checked = config[key];

    const backup = $('#backupState');
    const hasData = entries.length > 0 || draws.length > 0;
    const stale = hasData && (!meta.lastBackupAt || (meta.lastChangeAt ?? '') > meta.lastBackupAt);
    backup.classList.toggle('warning', stale);
    backup.textContent = meta.lastBackupAt
      ? `Última copia: ${formatDateTime(meta.lastBackupAt)}.${stale ? ' Hay cambios que todavía no están en una copia.' : ''}`
      : hasData ? 'Todavía no has descargado ninguna copia de seguridad.' : 'Aún no hay datos para copiar.';
  }

  /** Muestra los segundos y pinta la parte recorrida del deslizador. */
  function showSeconds() {
    $('#spinSecondsOutput').textContent = seconds.value;
    seconds.style.setProperty('--relleno', `${((seconds.value - seconds.min) / (seconds.max - seconds.min)) * 100}%`);
  }

  async function typedConfirm(title, message) {
    const input = el('input', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
    const value = await openDialog({
      title,
      body: [el('p', {}, message), el('label', { class: 'field' }, el('span', {}, 'Escribe BORRAR para confirmar'), input)],
      actions: [{ label: 'Cancelar', value: null }, { label: 'Borrar', value: 'ok', variant: 'danger', primary: true }],
      validate: () => (input.value.trim().toUpperCase() === 'BORRAR' ? null : 'Escribe BORRAR para continuar.'),
    });
    return value === 'ok';
  }

  texts.addEventListener('submit', (event) => event.preventDefault());
  texts.addEventListener('change', (event) => {
    const input = event.target;
    if (!TEXT_FIELDS.includes(input.name)) return;
    const value = input.value.trim() || DEFAULT_CONFIG[input.name];
    input.value = value;
    setConfig({ [input.name]: value });
    toast('Texto guardado.');
  });
  $('#restoreTexts').addEventListener('click', () => {
    setConfig(Object.fromEntries(TEXT_FIELDS.map((name) => [name, DEFAULT_CONFIG[name]])));
    toast('Textos originales restaurados.');
  });
  seconds.addEventListener('input', showSeconds);
  seconds.addEventListener('change', () => setConfig({ spinSeconds: Number(seconds.value) }));
  for (const [id, key] of Object.entries(SWITCHES)) {
    $(`#${id}`).addEventListener('change', (event) => setConfig({ [key]: event.target.checked }));
  }
  $('#testSound').addEventListener('click', () => {
    if (!app.store.state.config.sound) return toast('Activa los sonidos para probarlos.', { type: 'info' });
    app.sound.unlock();
    setTimeout(() => app.sound.celebrate(), 60);
  });

  $('#backupAll').addEventListener('click', () => downloadBackup(app));
  $('#restoreBackup').addEventListener('click', () => restoreBackup(app));
  $('#importPeople2').addEventListener('click', () => importPeople(app));
  $('#exportPeople2').addEventListener('click', () => exportPeople(app));
  $('#exportHistory2').addEventListener('click', () => exportHistory(app));
  $('#demoEnter').addEventListener('click', () => app.enterDemo());

  $('#clearHistory').addEventListener('click', async () => {
    const count = app.store.state.draws.length;
    if (!count) return toast('El historial ya está vacío.', { type: 'info' });
    const ok = await confirmDialog({
      title: '¿Borrar el historial?',
      message: `Se borrarán ${plural(count, 'sorteo', 'sorteos')}. Los participantes se conservan.`,
      confirmLabel: 'Borrar historial',
      danger: true,
    });
    if (!ok || app.isBusy()) return;
    app.store.update(() => ({ draws: [] }));
    toast('Historial borrado.');
  });
  $('#clearPeople').addEventListener('click', async () => {
    const count = app.store.state.entries.length;
    if (!count) return toast('No hay participantes que borrar.', { type: 'info' });
    if (!(await typedConfirm('¿Borrar participantes?', `Se borrarán ${plural(count, 'espacio', 'espacios')}. El historial y los ajustes se conservan.`))) return;
    if (app.isBusy()) return;
    app.store.update(() => ({ entries: [] }));
    toast('Participantes borrados.');
  });
  $('#resetAll').addEventListener('click', async () => {
    if (!(await typedConfirm('¿Restablecer todo?', 'Se borrarán participantes, historial y ajustes de este navegador.'))) return;
    if (app.isBusy()) return;
    app.store.update(() => emptyState(app.store.baseConfig), { touch: false });
    toast('La ruleta quedó como nueva.');
  });

  return { render };
}
