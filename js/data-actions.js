/**
 * Acciones sobre los datos que comparten Participantes y Ajustes:
 * exportar, importar, copia de seguridad y restaurar.
 */
import { el, toast, openDialog, confirmDialog, downloadFile, pickFile, fileStamp, plural, button } from './ui.js';
import {
  entriesToCSV, drawsToCSV, buildBackup, parseBackup, parseParticipantsFile, planImport, fingerprint,
} from './importexport.js';
import { computeStats } from './participants.js';
import { formatDateTime } from './history.js';

const CSV_TYPE = 'text/csv;charset=utf-8';
const MAX_FILE_BYTES = 5 * 1024 * 1024;

export function exportPeople(app) {
  const { entries } = app.store.state;
  if (!entries.length) return toast('Aún no hay participantes para exportar.', { type: 'info' });
  downloadFile(`participantes-lales-girls-${fileStamp()}.csv`, entriesToCSV(entries), CSV_TYPE);
  toast(`Lista exportada: ${plural(entries.length, 'espacio', 'espacios')}.`);
}

export function exportHistory(app) {
  const draws = app.store.state.draws.filter((d) => d.revealed);
  if (!draws.length) return toast('Todavía no hay sorteos en el historial.', { type: 'info' });
  downloadFile(`historial-sorteos-${fileStamp()}.csv`, drawsToCSV(draws), CSV_TYPE);
  toast('Historial exportado.');
}

export function downloadBackup(app) {
  const name = `copia-seguridad-lales-girls-${app.isDemo ? 'demo-' : ''}${fileStamp()}.json`;
  downloadFile(name, buildBackup(app.store.state), 'application/json');
  app.store.update((s) => ({ meta: { ...s.meta, lastBackupAt: new Date().toISOString() } }), { touch: false });
  toast('Copia de seguridad descargada. Guárdala fuera de este equipo.');
}

/** Lee texto aunque Excel haya guardado el CSV en formato ANSI (Windows). */
async function readText(file) {
  if (file.size > MAX_FILE_BYTES) throw new Error('El archivo es demasiado grande (máximo 5 MB).');
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export async function importPeople(app) {
  if (app.isBusy()) return;
  const file = await pickFile('.csv,.json,.txt,text/csv,application/json');
  if (!file) return;

  let text;
  let parsed;
  try {
    text = await readText(file);
    parsed = parseParticipantsFile(text, file.name);
  } catch (error) {
    toast(error.message, { type: 'error' });
    return;
  }

  const { entries, nextCode, meta } = app.store.state;
  const plan = planImport(parsed.rows, entries, nextCode);
  const replacement = planImport(parsed.rows, [], 1);
  const print = fingerprint(text);
  const before = meta.imports.find((item) => item.print === print);
  const stats = computeStats(plan.additions);

  const body = [
    el('p', { class: 'import-file' }, file.name),
    plan.additions.length
      ? el('p', {}, `Se agregarán ${plural(stats.total, 'espacio', 'espacios')} (${plural(stats.boletas, 'boleta', 'boletas')}, ${plural(stats.extras, 'adicional', 'adicionales')}) de ${plural(stats.people, 'persona', 'personas')}.`)
      : el('p', {}, 'El archivo no trae espacios nuevos.'),
    plan.skipped ? el('p', {}, `Se omiten ${plural(plan.skipped, 'espacio', 'espacios')} que ya estaban registrados (mismo identificador).`) : null,
    before && plan.additions.length
      ? el('p', { class: 'warning' }, `Ya importaste este mismo archivo el ${formatDateTime(before.at)}. Si lo agregas otra vez, esos espacios quedarán repetidos.`)
      : null,
    parsed.errors.length
      ? el('div', { class: 'warning' },
          el('p', {}, `${plural(parsed.errors.length, 'fila no se puede leer', 'filas no se pueden leer')}:`),
          el('ul', {}, ...parsed.errors.slice(0, 5).map((e) => el('li', {}, `Línea ${e.line}: ${e.message}`))))
      : null,
  ];

  const actions = [{ label: 'Cancelar', value: null }];
  if (entries.length && replacement.additions.length) actions.push({ label: 'Reemplazar lista', value: 'replace', variant: 'danger-outline' });
  if (plan.additions.length) actions.push({ label: 'Agregar', value: 'add', variant: 'primary', primary: true, autofocus: true });

  const choice = await openDialog({ title: 'Importar participantes', body, actions });
  if (!choice || app.isBusy()) return;
  if (choice === 'replace') {
    const ok = await confirmDialog({
      title: '¿Reemplazar toda la lista?',
      message: `La lista actual (${plural(app.store.state.entries.length, 'espacio', 'espacios')}) se borrará y quedará la del archivo (${plural(replacement.additions.length, 'espacio', 'espacios')}).`,
      confirmLabel: 'Reemplazar',
      danger: true,
    });
    if (!ok) return;
  }

  app.store.update((s) => {
    const fresh = choice === 'replace'
      ? planImport(parsed.rows, [], 1)
      : planImport(parsed.rows, s.entries, s.nextCode);
    return {
      entries: choice === 'replace' ? fresh.additions : [...s.entries, ...fresh.additions],
      nextCode: choice === 'replace' ? Math.max(fresh.nextCode, s.nextCode) : fresh.nextCode,
      meta: { ...s.meta, imports: [...s.meta.imports.filter((i) => i.print !== print), { print, at: new Date().toISOString(), file: file.name }] },
    };
  });
  toast(choice === 'replace' ? 'Lista reemplazada.' : `${plural(stats.total, 'espacio importado', 'espacios importados')}.`);
}

export async function restoreBackup(app) {
  if (app.isBusy()) return;
  const file = await pickFile('.json,application/json');
  if (!file) return;

  let backup;
  try {
    backup = parseBackup(await readText(file), app.store.baseConfig);
  } catch (error) {
    toast(error.message, { type: 'error' });
    return;
  }

  const incoming = computeStats(backup.state.entries);
  const current = app.store.state;
  const ok = await confirmDialog({
    title: '¿Restaurar esta copia?',
    message: `La copia${backup.exportedAt ? ` del ${formatDateTime(backup.exportedAt)}` : ''} tiene ${plural(incoming.total, 'espacio', 'espacios')} de ${plural(incoming.people, 'persona', 'personas')} y ${plural(backup.state.draws.length, 'sorteo', 'sorteos')}. Reemplaza TODO lo de este equipo (${plural(current.entries.length, 'espacio', 'espacios')}, ${plural(current.draws.length, 'sorteo', 'sorteos')}).`,
    confirmLabel: 'Restaurar',
    danger: true,
    extra: current.entries.length || current.draws.length
      ? button('Descargar primero lo actual', { iconName: 'download', variant: 'secondary', onClick: () => downloadBackup(app) })
      : null,
  });
  if (!ok || app.isBusy()) return;

  app.store.update(
    () => ({ ...backup.state, meta: { ...backup.state.meta, lastBackupAt: backup.exportedAt ?? backup.state.meta.lastBackupAt } }),
    { touch: false },
  );
  toast('Copia restaurada.');
}
