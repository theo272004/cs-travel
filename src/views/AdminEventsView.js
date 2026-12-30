/**
 * AdminEventsView.js  ·  #/admin/events
 * =============================================================================
 * PROPOSITO:
 *   Portafolio de eventos de CS Travel Group: todas las bodas, promociones y viajes
 *   de empresa con sus cifras (confirmados, recaudo, vencido, saldos a favor)
 *   y las próximas metas de todos. Desde aquí se entra a cada evento.
 *   El viaje elegido se abre al lado, como pasabordo (EventStage.js).
 *
 * DATOS: eventService.getPortfolio() (resúmenes calculados del libro) y, para
 *   el buscador de cuentas y personas, getEventView() de cada evento. Solo el admin entra aquí (ruta con role 'admin').
 *
 * DEMO: el ítem «Eventos» del menú va marcado demoOnly: en el portal
 *   desplegado no aparece hasta que exista el backend.
 * =============================================================================
 */

import { eventService } from '../services/eventServiceClient.js';
import { authService } from '../services/authService.js';
import { showToast } from '../utils/toast.js';
import * as L from '../utils/eventLedger.js';
import { getTemplate } from '../utils/eventTemplates.js';
import { escapeHtml } from '../utils/escapeHtml.js';
import { registerTours } from '../components/Tour.js';
import {
  evIcon, money, moneyShort, plural, fmtRange, countdownText, TEMPLATE_ICON,
  emptyHtml, setHashQuery, dayParts, initials, remindAccount, setLoading,
} from '../components/EventKit.js';
import { photoFor, bindStageBar, passHtml, lateText } from '../components/EventStage.js';
import '../styles/events-vivo.css';

const TYPE_FILTERS = [
  { key: 'todos', label: 'Todos los tipos' },
  { key: 'boda', label: 'Bodas' },
  { key: 'promocion', label: 'Promociones' },
  { key: 'empresa', label: 'Empresa' },
  { key: 'otro', label: 'Otros' },
];
const STATUS_FILTERS = [
  { key: 'activos', label: 'Activos' },
  { key: 'borrador', label: 'Borradores' },
  { key: 'terminados', label: 'Terminados' },
  { key: 'todos', label: 'Todos' },
];
const STATUS_TEST = {
  activos: (e) => ['abierto', 'cerrado', 'en_viaje'].includes(e.status),
  borrador: (e) => e.status === 'borrador',
  terminados: (e) => ['finalizado', 'cancelado'].includes(e.status),
  todos: () => true,
};

let cache = null;
const st = { type: 'todos', status: 'activos', q: '', sel: null, allTodos: false };
const TODO_VISIBLE = 5;

const isActive = STATUS_TEST.activos;

/** Sobre la foto del pasabordo: el destino, cuánto falta y la entrada al viaje. */
function tripHeadHtml(event) {
  return `
    <div class="evx-trip__tx">
      <h2>${escapeHtml(event.destination || event.title)}</h2>
      <p>${escapeHtml(event.title)} · ${escapeHtml(fmtRange(event.startDate, event.endDate))}</p>
    </div>
    <a class="evx-btn evx-btn--sun" href="#/admin/events/${escapeHtml(event.id)}">Abrir viaje${evIcon('arrowRight')}</a>`;
}

/** Miniatura de un viaje en el carril: al tocarla se abre su pasabordo. */
function cardHtml({ event, summary }) {
  const on = String(event.id) === String(st.sel);
  const days = summary.daysToStart;
  return `
    <button type="button" class="evx-card ${on ? 'is-active' : ''}" data-event="${escapeHtml(event.id)}" aria-pressed="${on}">
      <img src="${escapeHtml(photoFor(event))}" alt="" />
      <span class="evx-card__tx"><strong>${escapeHtml(event.destination || event.title)}</strong><small>${isActive(event) ? escapeHtml(lateText(summary)) : escapeHtml(event.title)}</small>
        <span class="evx-card__bar"><i style="--w:${Math.round(Math.min(1, summary.totals.pctRecaudado) * 100)}%"></i></span></span>
      <span class="evx-card__days">${days > 0 && !STATUS_TEST.terminados(event) ? `<b>${days}</b>${days === 1 ? 'día' : 'días'}` : escapeHtml(event.status === 'cancelado' ? 'Cancelado' : countdownText(event))}</span>
    </button>`;
}

/** Lo que alguien tiene que hacer hoy, de todos los eventos: primero lo más atrasado. */
function todoItems(portfolio) {
  const items = [];
  portfolio.forEach(({ event, summary }) => {
    summary.accounts.forEach((c) => {
      if (c.kind !== 'anfitrion' && c.status === 'atrasado') items.push({ kind: 'late', event, c, rank: c.diasAtraso });
    });
    summary.alerts.saldosAFavor.forEach((c) => items.push({ kind: 'refund', event, c, rank: 0 }));
  });
  return items.sort((x, y) => y.rank - x.rank);
}

function todoRowsHtml() {
  const items = todoItems(cache.portfolio.filter(({ event }) => isActive(event)));
  if (!items.length) return emptyHtml('Todo al día', 'Nadie está atrasado y no hay saldos por devolver.');
  const shown = st.allTodos ? items : items.slice(0, TODO_VISIBLE);
  return `
    <ul class="evx-todo">
      ${shown.map(({ kind, event, c }) => {
        const late = kind === 'late';
        const open = `#/admin/events/${escapeHtml(event.id)}?tab=${late ? 'personas' : 'dinero'}&cuenta=${escapeHtml(c.accountId)}`;
        return `
          <li>
            <span class="evx-todo__ico ${late ? 'is-late' : ''}">${late ? escapeHtml(initials(c.displayName)) : evIcon('undo')}</span>
            <a class="evx-todo__txt" href="${open}">
              <strong>${escapeHtml(c.displayName)}</strong>
              <small>${late ? `Debe ${money(c.exigible)} desde hace ${plural(c.diasAtraso, 'día')}` : `Tiene ${money(c.aFavor)} a favor por devolver`} · ${escapeHtml(event.destination || event.title)}</small>
            </a>
            ${late ? `<button type="button" class="evx-act" data-remind="${escapeHtml(c.accountId)}" data-of="${escapeHtml(event.id)}">${evIcon('message')}Recordar</button>` : `<a class="evx-act" href="${open}">${evIcon('undo')}Devolver</a>`}
          </li>`;
      }).join('')}
    </ul>
    ${items.length > TODO_VISIBLE ? `<button type="button" class="evx-more" id="evx-todo-more">${st.allTodos ? 'Ver menos' : `Ver las otras ${items.length - TODO_VISIBLE}`}</button>` : ''}`;
}

/** Línea de tiempo de todos los eventos: metas de pago y salidas. */
function agendaHtml(portfolio) {
  const rows = [];
  portfolio.forEach(({ event, summary }) => {
    const next = summary.nextMilestone;
    (summary.milestones || []).filter((m) => !m.vencida).forEach((m) => {
      const falta = next && next.key === m.key ? next.falta : m.falta;
      rows.push({ date: m.date, trip: false, title: m.label, event, extra: falta > 0 ? `Faltan ${moneyShort(falta)}` : m.meta > 0 ? 'Meta cumplida' : 'Por venir' });
    });
    if (summary.daysToStart >= 0) rows.push({ date: event.startDate, trip: true, title: `Salida a ${event.destination || event.title}`, event, extra: plural(summary.people.confirmadas, 'viajero') });
  });
  rows.sort((a, b) => a.date.localeCompare(b.date));
  if (!rows.length) return emptyHtml('Sin fechas pendientes', 'Cuando haya eventos abiertos, aquí verás sus metas y salidas.');
  return `
    <ol class="evx-days" tabindex="0" aria-label="Próximas fechas">
      ${rows.slice(0, 8).map((r) => `
        <li class="${r.trip ? 'is-trip' : ''}">
          <a href="#/admin/events/${escapeHtml(r.event.id)}${r.trip ? '' : '?tab=dinero'}">
            <span class="evx-days__date">${r.trip ? evIcon('plane') : ''}<b>${escapeHtml(dayParts(r.date).day)}</b><small>${escapeHtml(dayParts(r.date).month)}</small></span>
            <strong>${escapeHtml(r.title)}</strong>
            <small>${r.trip ? '' : `${escapeHtml(r.event.destination || r.event.title)}<br>`}${escapeHtml(r.extra)}</small>
          </a>
        </li>`).join('')}
    </ol>`;
}

/**
 * Cuentas y personas para el buscador. Se piden evento por evento al servidor
 * (en el portal real las colecciones no se leen sueltas) y solo cuando alguien
 * busca: así la página abre sin esperar por ellas.
 */
function loadPeople() {
  if (!cache.people) {
    const actor = authService.getSession();
    cache.people = Promise.all(cache.portfolio.map(({ event }) => eventService.getEventView(event.id, { actor })))
      .then((views) => {
        cache.accounts = views.flatMap((v) => v.accounts);
        cache.guests = views.flatMap((v) => v.guests);
      })
      .catch((error) => { cache.people = null; throw error; });
  }
  return cache.people;
}

function matchesHtml() {
  const q = st.q.trim().toLowerCase();
  if (q.length < 2 || !cache.accounts) return '';
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const nq = norm(q);
  const evById = new Map(cache.portfolio.map((x) => [String(x.event.id), x.event]));
  const hits = [];
  cache.accounts.forEach((a) => {
    if (a.kind === 'anfitrion') return;
    const people = cache.guests.filter((g) => L.sameId(g.accountId, a.id));
    const person = people.find((g) => norm(L.guestName(g)).includes(nq));
    if (norm(`${a.displayName} ${a.contactName} ${a.groupTag}`).includes(nq) || person) {
      hits.push({ a, person, event: evById.get(String(a.eventId)) });
    }
  });
  if (!hits.length) return `<p class="ev-empty">Ninguna cuenta ni persona coincide con «${escapeHtml(st.q)}».</p>`;
  return `
    <div class="ev-matches">
      <span class="ev-matches__title">Cuentas y personas</span>
      <ul class="ev-rows">
        ${hits.slice(0, 8).map(({ a, person, event }) => `
          <li><a class="ev-acclist__row" href="#/admin/events/${escapeHtml(a.eventId)}?tab=personas&cuenta=${escapeHtml(a.id)}">
            <span class="ev-acclist__name"><strong>${escapeHtml(person ? L.guestName(person) : a.displayName)}</strong><small>${escapeHtml(person ? `${a.displayName} · ` : '')}${escapeHtml(event ? event.title : '')}</small></span>
            <span></span>
            <span class="ev-acclist__amt">${evIcon('arrowRight')}</span>
          </a></li>`).join('')}
      </ul>
    </div>`;
}

/** Viajes del carril. Si lo buscado es una persona, los viajes no se mueven. */
function filtered() {
  const q = st.q.trim().toLowerCase();
  const base = cache.portfolio.filter(({ event }) => (st.type === 'todos' || event.type === st.type) && STATUS_TEST[st.status](event));
  const hits = base.filter(({ event }) => `${event.title} ${event.hostDisplayName} ${event.destination}`.toLowerCase().includes(q));
  return q && !hits.length ? base : hits;
}

/** Viaje elegido. Si el filtro lo esconde, pasa el primero de la lista. */
function chosenOf(list) {
  const chosen = list.find(({ event }) => String(event.id) === String(st.sel)) || list[0];
  if (chosen) st.sel = String(chosen.event.id);
  return chosen;
}

/** Sin viajes en marcha y sin filtrar: la entrada para crear uno. */
const startHtml = () => `
  <div class="evx-start">
    <img src="${escapeHtml(photoFor({ destination: 'Cartagena' }))}" alt="" />
    <div>
      <h2>Crea un viaje de grupo</h2>
      <p>Elige una plantilla de boda, colegio o empresa. Aquí verás quién va, cuánto se ha pagado y qué falta.</p>
      <a class="evx-btn evx-btn--sun" href="#/admin/events/new">Crear evento${evIcon('arrowRight')}</a>
    </div>
  </div>`;
const isStart = () => st.status === 'activos' && st.type === 'todos' && !st.q.trim()
  && !cache.portfolio.some(({ event }) => isActive(event));

const tripHtml = (item) => (item
  ? passHtml(item.event, item.summary, tripHeadHtml(item.event))
  : isStart() ? startHtml() : `<div class="evx-panel">${emptyHtml('No hay eventos con esos filtros', 'Cambia el estado o el tipo, o crea uno nuevo.')}</div>`);

const railHtml = (list) => list.map(cardHtml).join('');

export const AdminEventsView = {
  async render(ctx) {
    const portfolio = await eventService.getPortfolio();
    portfolio.sort((a, b) => String(a.event.startDate).localeCompare(String(b.event.startDate)));
    cache = { portfolio, people: null };
    st.type = TYPE_FILTERS.some((f) => f.key === ctx.query.tipo) ? ctx.query.tipo : 'todos';
    st.status = STATUS_TEST[ctx.query.estado] ? ctx.query.estado : 'activos';
    st.q = '';
    st.allTodos = false;
    const active = portfolio.filter(({ event }) => isActive(event));
    const todo = todoItems(active).length;
    const confirmed = active.reduce((s, x) => s + x.summary.people.confirmadas, 0);
    const recaudado = active.reduce((s, x) => s + x.summary.totals.recaudado, 0);
    const list = filtered();
    const chosen = chosenOf(list);
    return `
      <div class="evp evx">
        <header class="evx-head">
          <h1>Eventos</h1>
          <p>${active.length ? `${plural(active.length, 'viaje')} en marcha · ${plural(confirmed, 'persona')} · ${escapeHtml(moneyShort(recaudado))} recaudados` : 'No hay viajes en marcha'}</p>
        </header>

        <div class="evx-tools">
          <div class="evx-find">
            <label class="evx-q">${evIcon('search')}<input type="search" id="ev-pf-q" placeholder="Busca un viaje o una persona" aria-label="Buscar" autocomplete="off" /></label>
            <div id="evx-found"></div>
          </div>
          <div class="evx-seg" role="group" aria-label="Estado">
            ${STATUS_FILTERS.map((f) => `<button type="button" class="${st.status === f.key ? 'is-active' : ''}" data-status="${escapeHtml(f.key)}" aria-pressed="${st.status === f.key}">${escapeHtml(f.label)}</button>`).join('')}
          </div>
          <div class="evx-type">
            <select class="form__input" id="evx-type" aria-label="Tipo de evento">
              ${TYPE_FILTERS.map((f) => `<option value="${escapeHtml(f.key)}" ${st.type === f.key ? 'selected' : ''}>${escapeHtml(f.label)}</option>`).join('')}
            </select>
          </div>
          <a class="evx-btn evx-btn--navy" href="#/admin/events/new">${evIcon('plus')}Nuevo evento</a>
        </div>

        <div class="evx-rail" role="group" aria-label="Elige un viaje">${railHtml(list)}</div>

        <div class="evx-work ${active.length ? '' : 'is-solo'}">
          <section id="evx-trip" aria-live="polite">${tripHtml(chosen)}</section>
          <section class="evx-panel evx-panel--todo" ${active.length ? '' : 'hidden'}>
            <h2>Por resolver${todo ? ` <span>${todo}</span>` : ''}</h2>
            <div id="evx-todo">${todoRowsHtml()}</div>
          </section>
        </div>

        <section class="evx-panel" ${active.length ? '' : 'hidden'}>
          <h2>Lo que viene</h2>
          ${agendaHtml(active)}
        </section>
      </div>`;
  },

  async afterRender() {
    const root = document.querySelector('.evx');
    const trip = root.querySelector('#evx-trip');
    const rail = root.querySelector('.evx-rail');
    const found = root.querySelector('#evx-found');
    bindStageBar(root);
    const show = (item) => { trip.innerHTML = tripHtml(item); };
    const paint = () => {
      const list = filtered();
      const before = st.sel;
      const chosen = chosenOf(list);
      rail.innerHTML = railHtml(list);
      found.innerHTML = matchesHtml();
      if (!chosen || String(before) !== st.sel || !trip.querySelector('.evx-pass')) show(chosen);
    };

    rail.addEventListener('click', (e) => {
      const card = e.target.closest('[data-event]');
      if (!card || card.dataset.event === st.sel) return;
      st.sel = card.dataset.event;
      rail.querySelectorAll('[data-event]').forEach((x) => { x.classList.toggle('is-active', x === card); x.setAttribute('aria-pressed', String(x === card)); });
      show(cache.portfolio.find(({ event }) => String(event.id) === st.sel));
    });
    root.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', () => {
      st.status = b.dataset.status;
      root.querySelectorAll('[data-status]').forEach((x) => { x.classList.toggle('is-active', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      setHashQuery({ estado: st.status === 'activos' ? null : st.status });
      paint();
    }));
    root.querySelector('#evx-type').addEventListener('change', (e) => {
      st.type = e.target.value;
      setHashQuery({ tipo: st.type });
      paint();
    });
    let t = null;
    root.querySelector('#ev-pf-q').addEventListener('input', (e) => {
      clearTimeout(t);
      t = setTimeout(async () => {
        st.q = e.target.value;
        if (st.q.trim().length >= 2) {
          try { await loadPeople(); } catch { showToast('No se pudieron cargar las personas. Intenta de nuevo.', 'error'); }
        }
        if (root.isConnected) paint();
      }, 180);
    });
    const todo = root.querySelector('#evx-todo');
    todo.addEventListener('click', async (e) => {
      if (e.target.closest('#evx-todo-more')) { st.allTodos = !st.allTodos; todo.innerHTML = todoRowsHtml(); return; }
      const btn = e.target.closest('[data-remind]');
      if (!btn) return;
      const { event } = cache.portfolio.find((x) => String(x.event.id) === btn.dataset.of) || {};
      if (!event) return;
      // La cuenta sale del evento: el resumen no trae su enlace ni su último recordatorio.
      let account = null;
      setLoading(btn, true);
      try {
        const data = await eventService.getEventView(event.id, { actor: authService.getSession() });
        account = data.accounts.find((a) => L.sameId(a.id, btn.dataset.remind));
      } catch (error) {
        showToast(error.message || 'No se pudo abrir la cuenta.', 'error');
      } finally {
        setLoading(btn, false);
      }
      if (!account) return;
      const updated = await remindAccount({ event, account, button: btn });
      if (updated) {
        btn.classList.add('is-done');
        btn.innerHTML = `${evIcon('check')}Enviado`;
      }
    });
  },
};

registerTours({
  '#/admin/events': {
    version: 4,
    title: 'Eventos',
    intro: {
      que: 'Todos los viajes de grupo: bodas, promociones de colegio y viajes de incentivo de empresas.',
      para: 'Ver de un vistazo cómo va cada viaje y resolver lo pendiente sin entrar a cada uno.',
      como: 'Toca la foto de un viaje para ver su pasabordo. Abajo está lo que hay que atender y las fechas que vienen.',
    },
    steps: [
      { sel: '.evx-rail', title: 'Tus viajes', text: 'Una foto por viaje, del más cercano al más lejano. La línea amarilla es lo que va recaudado.' },
      { sel: '.evx-pass', title: 'El pasabordo', text: 'El avión va de lo recaudado al valor del viaje. Cada desprendible es una meta de pago: la que ya se cumplió queda sellada.' },
      { sel: '.evx-tools', title: 'Buscar y crear', text: 'Encuentra un viaje, una familia o una persona, filtra por estado o tipo, o crea un evento nuevo.' },
      { sel: '#evx-todo', title: 'Por resolver', text: 'Cuentas atrasadas y saldos por devolver de todos los viajes. «Recordar» abre WhatsApp con el enlace personal y queda registrado.' },
      { sel: '.evx-days', title: 'Lo que viene', text: 'Las próximas metas de pago y las salidas, en orden.' },
    ],
  },
});
