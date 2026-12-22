/**
 * Utilidades de interfaz: crear elementos, avisos, diálogos y descargas.
 * Los nombres que escribe la gente SIEMPRE se insertan como texto (nunca como HTML).
 */
import { icon } from './icons.js';

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

/** el('button', { class: 'btn', onClick }, 'Texto', otroNodo) */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'class') node.className = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key in node && typeof value !== 'string') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function button(label, { iconName, variant = 'secondary', type = 'button', ...props } = {}) {
  return el(
    'button',
    { type, class: `btn btn-${variant}`, ...props },
    iconName ? icon(iconName, { size: 18 }) : null,
    el('span', {}, label),
  );
}

export function iconButton(label, iconName, props = {}) {
  return el('button', { type: 'button', class: 'icon-btn', 'aria-label': label, title: label, ...props }, icon(iconName));
}

const TOAST_ICONS = { success: 'check', error: 'circle-alert', info: 'info' };

/** Aviso breve. `action` permite, por ejemplo, "Deshacer". */
export function toast(message, { type = 'success', action = null, duration = action ? 7000 : 3800 } = {}) {
  const region = $('#toasts');
  const node = el('div', { class: `toast toast-${type}`, role: type === 'error' ? 'alert' : 'status' },
    icon(TOAST_ICONS[type] ?? 'info'), el('p', {}, message));
  if (action) {
    node.append(el('button', { type: 'button', class: 'toast-action', onClick: () => { node.remove(); action.run(); } }, action.label));
  }
  node.append(iconButton('Cerrar aviso', 'x', { onClick: () => node.remove() }));
  region.append(node);
  while (region.children.length > 3) region.firstElementChild.remove();
  setTimeout(() => node.remove(), duration);
}

/**
 * Abre el diálogo genérico y devuelve el `value` del botón elegido (o null si se cierra).
 * `validate(value)` puede devolver un texto de error para impedir el cierre.
 */
export function openDialog({ title, body = [], actions, validate = null }) {
  const dialog = $('#dialog');
  if (dialog.open) return Promise.resolve(null);
  const error = el('p', { class: 'field-error', role: 'alert' });
  return new Promise((resolve) => {
    let result = null;
    const form = el(
      'form',
      {
        class: 'dialog-form',
        novalidate: true,
        onSubmit: (event) => {
          event.preventDefault();
          const value = event.submitter?.value ?? actions.find((a) => a.primary)?.value;
          const problem = validate?.(value);
          if (problem) {
            error.textContent = problem;
            return;
          }
          result = value;
          dialog.close();
        },
      },
      el('h2', { id: 'dialogTitle', class: 'dialog-title' }, title),
      el('div', { class: 'dialog-body' }, ...[body].flat()),
      error,
      el(
        'div',
        { class: 'dialog-actions' },
        ...actions.map(({ label, value, variant = 'secondary', autofocus = false }) =>
          el('button', { type: value === null ? 'button' : 'submit', value: value ?? '', class: `btn btn-${variant}`,
            autofocus, onClick: value === null ? () => dialog.close() : null }, label),
        ),
      ),
    );
    dialog.replaceChildren(form);
    dialog.addEventListener('close', () => resolve(result), { once: true });
    dialog.showModal();
  });
}

export async function confirmDialog({ title, message, confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', danger = false, extra = null }) {
  const value = await openDialog({
    title,
    body: [el('p', {}, message), extra],
    actions: [
      { label: cancelLabel, value: null, autofocus: danger },
      { label: confirmLabel, value: 'ok', variant: danger ? 'danger' : 'primary', autofocus: !danger, primary: true },
    ],
  });
  return value === 'ok';
}

export function downloadFile(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = el('a', { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Abre el selector de archivos y devuelve el archivo elegido (o null). */
export function pickFile(accept) {
  return new Promise((resolve) => {
    const input = el('input', { type: 'file', accept, class: 'visually-hidden' });
    input.addEventListener('change', () => { resolve(input.files[0] ?? null); input.remove(); }, { once: true });
    input.addEventListener('cancel', () => { resolve(null); input.remove(); }, { once: true });
    document.body.append(input);
    input.click();
  });
}

/** "2026-12-22" para nombres de archivo. */
export function fileStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}`;
}

export const plural = (count, one, many) => `${new Intl.NumberFormat('es-CO').format(count)} ${count === 1 ? one : many}`;
