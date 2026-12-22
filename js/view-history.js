/**
 * Historial de sorteos.
 */
import { $, el, button, plural } from './ui.js';
import { TYPE_LABEL, formatCode } from './participants.js';
import { formatDateTime } from './history.js';
import { exportHistory } from './data-actions.js';

export function createHistoryView(app) {
  const body = $('#historyBody');

  function render(state) {
    const draws = state.draws.filter((d) => d.revealed).slice().reverse();
    $('#exportHistory').disabled = draws.length === 0;
    if (!draws.length) {
      body.replaceChildren(
        el('div', { class: 'card empty' },
          el('p', { class: 'empty-title' }, 'Aún no hay sorteos'),
          el('p', {}, 'Cuando gires la ruleta, cada resultado quedará aquí con su fecha, hora y los espacios que participaban.'),
          el('a', { class: 'btn btn-primary', href: '#sorteo' }, 'Ir a la ruleta')),
      );
      return;
    }
    const cell = (label, ...children) => el('td', { dataset: { label } }, ...children);
    body.replaceChildren(
      el('div', { class: 'card' },
        el('table', { class: 'data data-history' },
          el('thead', {}, el('tr', {},
            ...['Sorteo', 'Ganador', 'Espacio', 'Fecha y hora', 'En juego'].map((h) => el('th', { scope: 'col' }, h)),
            el('th', { scope: 'col' }, el('span', { class: 'visually-hidden' }, 'Acciones')))),
          el('tbody', {}, ...draws.map((draw) => el('tr', {},
            cell('Sorteo', `n.º ${draw.number}`),
            cell('Ganador', el('span', { class: 'person' }, draw.name)),
            cell('Espacio', el('span', { class: 'code' }, formatCode(draw.code)), ' ', el('span', { class: `badge badge-${draw.type}` }, TYPE_LABEL[draw.type])),
            cell('Fecha y hora', el('time', { datetime: draw.at }, formatDateTime(draw.at))),
            cell('En juego', `${plural(draw.totalInDraw, 'espacio', 'espacios')}${draw.excludedPrevious ? ' (sin ganadores anteriores)' : ''}`),
            el('td', { class: 'row-actions' },
              button('Ver', { iconName: 'eye', variant: 'mini', 'aria-label': `Ver de nuevo el ganador del sorteo ${draw.number}`, onClick: () => app.showWinner(draw) })))))))
    );
  }

  $('#exportHistory').addEventListener('click', () => exportHistory(app));
  return { render };
}
