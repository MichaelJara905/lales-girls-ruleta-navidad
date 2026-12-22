/**
 * Administración de participantes: registrar, buscar, filtrar, editar y eliminar.
 */
import { $, $$, el, toast, openDialog, confirmDialog, iconButton, button, plural } from './ui.js';
import {
  ACTIVITY_CHANCES_PER_TICKET, TYPE_LABEL, cleanName, personKey, createEntries, updateEntry, renamePerson,
  removeEntry, removePerson, renumber, summarizeByPerson, filterEntries, searchFold, sortRecords, paginate, formatCode, formatChance,
} from './participants.js';
import { formatShortDate } from './history.js';
import { exportPeople, importPeople, downloadBackup } from './data-actions.js';

const PAGE_SIZE = 50;

export function createPeopleView(app) {
  const view = { mode: 'espacios', type: 'todos', sort: 'registro', query: '', page: 1 };
  const form = $('#addForm');
  const nameInput = $('#addName');
  const ticketsInput = $('#addTickets');
  const extrasInput = $('#addExtras');
  const error = $('#addError');

  const readCount = (input) => {
    const text = input.value.trim();
    if (text === '') return 0;
    const value = Number(text);
    return Number.isInteger(value) && value >= 0 ? value : NaN;
  };

  const exceedsChances = (boletas, extras) => extras > boletas * ACTIVITY_CHANCES_PER_TICKET;

  function updatePreview() {
    const preview = $('#addPreview');
    preview.classList.remove('warning');
    const boletas = readCount(ticketsInput);
    const extras = readCount(extrasInput);
    if (Number.isNaN(boletas) || Number.isNaN(extras)) {
      preview.textContent = 'Usa números enteros, 0 o más.';
      return;
    }
    const added = boletas + extras;
    const name = cleanName(nameInput.value);
    const { entries } = app.store.state;
    const person = name ? summarizeByPerson(entries).find((p) => p.key === personKey(name)) : null;
    const parts = [];
    if (person) parts.push(`${person.name} ya tiene ${plural(person.boletas, 'boleta', 'boletas')} y ${plural(person.extras, 'adicional', 'adicionales')}.`);
    if (added && name) {
      const own = (person?.total ?? 0) + added;
      const all = entries.length + added;
      parts.push(`Quedará con ${own} de ${all} espacios (${formatChance(own, all)}).`);
    } else if (added) {
      parts.push(`${added === 1 ? 'Se creará' : 'Se crearán'} ${plural(added, 'espacio independiente', 'espacios independientes')}.`);
    }
    const tickets = (person?.boletas ?? 0) + boletas;
    const won = (person?.extras ?? 0) + extras;
    if (name && exceedsChances(tickets, won)) {
      parts.push(`Ojo: serían ${won} adicionales con ${plural(tickets, 'boleta', 'boletas')} (hay ${ACTIVITY_CHANCES_PER_TICKET} oportunidades por boleta).`);
      preview.classList.add('warning');
    }
    preview.textContent = parts.join(' ');
  }

  /** Agrega espacios y ofrece deshacer. */
  function addEntries(request) {
    let created = [];
    app.store.update((s) => {
      created = createEntries(request, s.entries, { reserved: s.draws.map((d) => d.code) });
      return { entries: [...s.entries, ...created] };
    });
    const ids = new Set(created.map((e) => e.id));
    const shown = created.slice(0, 6).map((e) => formatCode(e.code)).join(', ');
    const codes = created.length > 6 ? `${shown} y ${created.length - 6} más` : shown;
    toast(`${created[0].name}: ${plural(created.length, 'espacio registrado', 'espacios registrados')} (${codes}).`, {
      action: {
        label: 'Deshacer',
        run: () => {
          if (app.isBusy()) return;
          app.store.update((s) => ({ entries: s.entries.filter((e) => !ids.has(e.id)) }));
          toast('Registro deshecho.', { type: 'info' });
        },
      },
    });
  }

  async function submit(event) {
    event.preventDefault();
    error.textContent = '';
    if (app.isBusy()) return;
    const request = { name: nameInput.value, boletas: readCount(ticketsInput), extras: readCount(extrasInput) };
    try {
      createEntries(request); // valida antes de preguntar nada
    } catch (problem) {
      error.textContent = problem.message;
      (cleanName(request.name) ? ticketsInput : nameInput).focus();
      return;
    }

    const person = summarizeByPerson(app.store.state.entries).find((p) => p.key === personKey(request.name));
    const tickets = (person?.boletas ?? 0) + request.boletas;
    const won = (person?.extras ?? 0) + request.extras;
    if (request.extras > 0 && exceedsChances(tickets, won)) {
      const ok = await confirmDialog({
        title: 'Más adicionales de lo esperado',
        message: `${cleanName(request.name)} quedaría con ${won} espacios adicionales y ${plural(tickets, 'boleta', 'boletas')}. Cada boleta da ${ACTIVITY_CHANCES_PER_TICKET} oportunidades en actividades. ¿Registrar de todos modos?`,
        confirmLabel: 'Registrar',
      });
      if (!ok) return;
    }
    if (request.boletas + request.extras > 100) {
      const ok = await confirmDialog({
        title: '¿Son tantos espacios?',
        message: `Vas a crear ${request.boletas + request.extras} espacios para ${cleanName(request.name)}.`,
        confirmLabel: 'Sí, registrar',
      });
      if (!ok) return;
    }
    if (app.isBusy()) return;
    addEntries(request);
    form.reset();
    updatePreview();
    nameInput.focus();
  }

  async function editEntry(entry) {
    const same = app.store.state.entries.filter((e) => personKey(e.name) === personKey(entry.name)).length;
    const name = el('input', { type: 'text', value: entry.name, maxlength: '80', list: 'knownNames', autocomplete: 'off' });
    const type = el('select', {},
      el('option', { value: 'boleta' }, TYPE_LABEL.boleta),
      el('option', { value: 'extra' }, TYPE_LABEL.extra));
    type.value = entry.type;
    const all = el('input', { type: 'checkbox' });
    const saved = await openDialog({
      title: `Editar espacio ${formatCode(entry.code)}`,
      body: [
        el('label', { class: 'field' }, el('span', {}, 'Nombre completo'), name),
        el('label', { class: 'field' }, el('span', {}, 'Tipo de participación'), type),
        same > 1 ? el('label', { class: 'check' }, all, el('span', {}, `Cambiar el nombre en los ${same} espacios de ${entry.name}`)) : null,
      ],
      actions: [{ label: 'Cancelar', value: null }, { label: 'Guardar', value: 'save', variant: 'primary', primary: true }],
      validate: () => (cleanName(name.value) ? null : 'El nombre no puede quedar vacío.'),
    });
    if (saved !== 'save' || app.isBusy()) return;
    app.store.update((s) => {
      let entries = all.checked ? renamePerson(s.entries, personKey(entry.name), name.value) : s.entries;
      entries = updateEntry(entries, entry.id, { name: name.value, type: type.value });
      return { entries };
    });
    toast('Cambios guardados.');
  }

  async function deleteEntry(entry) {
    const ok = await confirmDialog({
      title: '¿Eliminar este espacio?',
      message: `Se eliminará el espacio ${formatCode(entry.code)} de ${entry.name}. Sus demás espacios se conservan.`,
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!ok || app.isBusy()) return;
    app.store.update((s) => ({ entries: removeEntry(s.entries, entry.id) }));
    toast(`Espacio ${formatCode(entry.code)} eliminado.`);
  }

  async function deletePerson(person) {
    const ok = await confirmDialog({
      title: '¿Eliminar a esta persona?',
      message: `${person.total === 1 ? `Se eliminará el único espacio de ${person.name}.` : `Se eliminarán los ${person.total} espacios de ${person.name}.`} No se puede deshacer.`,
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!ok || app.isBusy()) return;
    app.store.update((s) => ({ entries: removePerson(s.entries, person.key) }));
    toast(`Se eliminó a ${person.name} de la lista.`);
  }

  async function renameAll(person) {
    const name = el('input', { type: 'text', value: person.name, maxlength: '80', autocomplete: 'off' });
    const saved = await openDialog({
      title: 'Cambiar nombre',
      body: [el('label', { class: 'field' }, el('span', {}, person.total === 1 ? 'Nombre en su espacio' : `Nombre en sus ${person.total} espacios`), name)],
      actions: [{ label: 'Cancelar', value: null }, { label: 'Guardar', value: 'save', variant: 'primary', primary: true }],
      validate: () => (cleanName(name.value) ? null : 'El nombre no puede quedar vacío.'),
    });
    if (saved !== 'save' || app.isBusy()) return;
    app.store.update((s) => ({ entries: renamePerson(s.entries, person.key, name.value) }));
    toast('Nombre actualizado.');
  }

  async function shuffleNumbers() {
    if (app.isBusy()) return;
    const total = app.store.state.entries.length;
    if (!total) {
      toast('Aún no hay espacios para numerar.', { type: 'info' });
      return;
    }
    const ok = await confirmDialog({
      title: '¿Revolver los números?',
      message: `${total === 1 ? 'El espacio recibirá un número nuevo' : `Los ${total} espacios recibirán números nuevos`} al azar. Si ya compartiste los números, tendrás que avisar los nuevos. El historial conserva el número con el que se sorteó.`,
      confirmLabel: 'Revolver',
    });
    if (!ok || app.isBusy()) return;
    app.store.update((s) => ({ entries: renumber(s.entries, { reserved: s.draws.map((d) => d.code) }) }));
    toast('Listo: números nuevos al azar.');
  }

  const typeBadge = (type) => el('span', { class: `badge badge-${type}` }, TYPE_LABEL[type]);
  const cell = (label, ...children) => el('td', { dataset: { label } }, ...children);

  function emptyState(hasEntries) {
    return el('div', { class: 'empty' },
      el('p', { class: 'empty-title' }, hasEntries ? 'Nada coincide con la búsqueda' : 'Todavía no hay participantes'),
      el('p', {}, hasEntries
        ? 'Prueba con otro nombre o quita los filtros.'
        : 'Registra la primera persona con el formulario, o importa una lista en CSV o JSON.'),
      hasEntries ? button('Quitar filtros', { variant: 'secondary', onClick: clearFilters }) : null);
  }

  function clearFilters() {
    Object.assign(view, { type: 'todos', query: '', page: 1 });
    $('#listSearch').value = '';
    render(app.store.state);
  }

  function entriesTable(items) {
    return el('table', { class: 'data data-entries' },
      el('thead', {}, el('tr', {},
        el('th', { scope: 'col' }, 'Espacio'), el('th', { scope: 'col' }, 'Nombre'), el('th', { scope: 'col' }, 'Tipo'),
        el('th', { scope: 'col' }, 'Registro'), el('th', { scope: 'col' }, el('span', { class: 'visually-hidden' }, 'Acciones')))),
      el('tbody', {}, ...items.map((entry) => el('tr', {},
        cell('Espacio', el('span', { class: 'code' }, formatCode(entry.code))),
        cell('Nombre', el('span', { class: 'person' }, entry.name)),
        cell('Tipo', typeBadge(entry.type)),
        cell('Registro', el('time', { datetime: entry.createdAt ?? '' }, formatShortDate(entry.createdAt))),
        el('td', { class: 'row-actions' },
          iconButton(`Editar espacio ${formatCode(entry.code)} de ${entry.name}`, 'pencil', { onClick: () => editEntry(entry) }),
          iconButton(`Eliminar espacio ${formatCode(entry.code)} de ${entry.name}`, 'trash-2', { class: 'icon-btn danger', onClick: () => deleteEntry(entry) }))))));
  }

  function peopleTable(items, total) {
    return el('table', { class: 'data data-people' },
      el('thead', {}, el('tr', {},
        el('th', { scope: 'col' }, 'Nombre'), el('th', { scope: 'col' }, 'Boletas'), el('th', { scope: 'col' }, 'Adicionales'),
        el('th', { scope: 'col' }, 'Espacios'), el('th', { scope: 'col' }, 'Probabilidad'),
        el('th', { scope: 'col' }, el('span', { class: 'visually-hidden' }, 'Acciones')))),
      el('tbody', {}, ...items.map((person) => {
        const max = person.boletas * ACTIVITY_CHANCES_PER_TICKET;
        return el('tr', {},
          cell('Nombre', el('span', { class: 'person' }, person.name)),
          cell('Boletas', String(person.boletas)),
          cell('Adicionales', el('span', { class: person.extras > max ? 'over' : null, title: `${person.extras} ganados de ${max} oportunidades` }, `${person.extras} de ${max}`)),
          cell('Espacios', el('strong', {}, String(person.total))),
          cell('Probabilidad', formatChance(person.total, total)),
          el('td', { class: 'row-actions' },
            button('Boleta', { iconName: 'plus', variant: 'mini', 'aria-label': `Agregar una boleta a ${person.name}`, onClick: () => !app.isBusy() && addEntries({ name: person.name, boletas: 1 }) }),
            button('Adicional', { iconName: 'plus', variant: 'mini', 'aria-label': `Agregar un espacio adicional a ${person.name}`, onClick: () => !app.isBusy() && addEntries({ name: person.name, extras: 1 }) }),
            iconButton(`Cambiar nombre de ${person.name}`, 'pencil', { onClick: () => renameAll(person) }),
            iconButton(`Eliminar todos los espacios de ${person.name}`, 'trash-2', { class: 'icon-btn danger', onClick: () => deletePerson(person) })));
      })));
  }

  function renderList(state) {
    const { entries } = state;
    let records;
    if (view.mode === 'personas') {
      const needle = searchFold(view.query);
      const people = summarizeByPerson(entries).filter((p) =>
        (view.type === 'todos' || (view.type === 'boleta' ? p.boletas : p.extras) > 0) &&
        (!needle || searchFold(p.name).includes(needle)));
      records = sortRecords(people, view.sort);
    } else {
      records = filterEntries(entries, view);
    }
    const page = paginate(records, view.page, PAGE_SIZE);
    view.page = page.page;

    const body = $('#listBody');
    if (!records.length) body.replaceChildren(emptyState(entries.length > 0));
    else body.replaceChildren(view.mode === 'personas' ? peopleTable(page.items, entries.length) : entriesTable(page.items));

    const noun = view.mode === 'personas' ? ['persona', 'personas'] : ['espacio', 'espacios'];
    $('#listCount').textContent = records.length
      ? `${page.start + 1}–${page.start + page.items.length} de ${plural(records.length, ...noun)}`
      : '';
    $('#pager').hidden = page.pages <= 1;
    $('#pageInfo').textContent = `${page.page} / ${page.pages}`;
    $('#pagePrev').disabled = page.page <= 1;
    $('#pageNext').disabled = page.page >= page.pages;
  }

  function render(state) {
    const names = summarizeByPerson(state.entries).map((p) => p.name).slice(0, 1000);
    $('#knownNames').replaceChildren(...names.map((name) => el('option', { value: name })));
    renderList(state);
    updatePreview();
  }

  form.addEventListener('submit', submit);
  for (const input of [nameInput, ticketsInput, extrasInput]) input.addEventListener('input', () => { error.textContent = ''; updatePreview(); });
  for (const step of $$('.step', form)) {
    step.addEventListener('click', () => {
      const input = $(`#${step.dataset.for}`);
      const value = readCount(input);
      input.value = Math.max(0, (Number.isNaN(value) ? 0 : value) + Number(step.dataset.step));
      updatePreview();
    });
  }
  $('#listSearch').addEventListener('input', (event) => {
    view.query = event.target.value;
    view.page = 1;
    renderList(app.store.state);
  });
  $('#listSort').addEventListener('change', (event) => {
    view.sort = event.target.value;
    view.page = 1;
    renderList(app.store.state);
  });
  const pressGroup = (selector, key, attribute) => {
    for (const option of $$(selector)) {
      option.addEventListener('click', () => {
        view[key] = option.dataset[attribute];
        view.page = 1;
        for (const other of $$(selector)) other.setAttribute('aria-pressed', String(other === option));
        renderList(app.store.state);
      });
    }
  };
  pressGroup('[data-view]', 'mode', 'view');
  pressGroup('#typeFilter button', 'type', 'type');
  $('#pagePrev').addEventListener('click', () => { view.page -= 1; renderList(app.store.state); });
  $('#pageNext').addEventListener('click', () => { view.page += 1; renderList(app.store.state); });
  $('#importPeople').addEventListener('click', () => importPeople(app));
  $('#exportPeople').addEventListener('click', () => exportPeople(app));
  $('#backupQuick').addEventListener('click', () => downloadBackup(app));
  $('#shuffleNumbers').addEventListener('click', shuffleNumbers);

  return { render };
}
