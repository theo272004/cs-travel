/**
 * AdminEventsView.js  ·  #/admin/events
 * =============================================================================
 * PROPOSITO:
 *   Portafolio de eventos de CS Travel Group: todas las bodas, promociones y viajes
 *   de empresa con sus cifras (confirmados, recaudo, vencido, saldos a favor)
 *   y las próximas metas de todos. Desde aquí se entra a cada evento.
 *   Cada evento es un tiquete; el elegido abre su ruta (EventFlight.js).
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
  evIcon, money, moneyShort, pct, plural, fmtRange, countdownText, TEMPLATE_ICON,
  emptyHtml, setHashQuery, dayParts, initials, remindAccount, setLoading,
} from '../components/EventKit.js';
import { flightHtml, flyTo, nextGoalHtml } from '../components/EventFlight.js';
import '../styles/events-ruta.css';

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

/** Tiquete de un evento: al tocarlo, su ruta se abre debajo. */
function ticketHtml({ event, summary }) {
  const on = String(event.id) === String(st.sel);
  const days = summary.daysToStart;
  const count = days > 0 ? `<b>${days}</b><small>${days === 1 ? 'día' : 'días'}</small>` : `<small class="evx-ticket__state">${escapeHtml(countdownText(event))}</small>`;
  const late = summary.byStatus.atrasado || 0;
  return `
    <button type="button" class="evx-ticket ${on ? 'is-active' : ''}" data-event="${escapeHtml(event.id)}" aria-pressed="${on}">
      <span class="evx-ticket__main">
        <span class="evx-ticket__type">${evIcon(TEMPLATE_ICON[event.type] || 'calendar')}${escapeHtml(getTemplate(event.type).label)}</span>
        <strong>${escapeHtml(event.destination || event.title)}</strong>
        <small>${escapeHtml(event.hostDisplayName || event.title)}</small>
        <span class="evx-ticket__bar"><i style="--w:${Math.round(Math.min(1, summary.totals.pctRecaudado) * 100)}%"></i></span>
        <span class="evx-ticket__foot"><span>${pct(summary.totals.pctRecaudado)} recaudado</span>${late ? `<span class="evx-ticket__late">${plural(late, 'atrasada')}</span>` : isActive(event) ? '<span>Al día</span>' : ''}</span>
      </span>
      <span class="evx-ticket__stub">${count}</span>
    </button>`;
}

/** La ruta del evento elegido: qué viaje es, cuánto falta y qué sigue. */
function routeHtml({ event, summary }) {
  const t = summary.totals;
  const p = summary.people;
  const link = `#/admin/events/${escapeHtml(event.id)}`;
  return `
    <article class="evx-route" aria-label="${escapeHtml(event.title)}">
      <div class="evx-route__info">
        <p class="evx-route__when">${escapeHtml(countdownText(event))}</p>
        <h2>${escapeHtml(event.destination || event.title)}</h2>
        <p class="evx-route__title">${escapeHtml(event.title)}</p>
        <p class="evx-route__meta">${escapeHtml(fmtRange(event.startDate, event.endDate))}</p>
        <a class="evx-cta" href="${link}">Abrir evento${evIcon('arrowRight')}</a>
      </div>
      <div class="evx-route__map">
        ${flightHtml(summary)}
        <p class="evx-route__goal">${nextGoalHtml(summary, money, plural)}</p>
      </div>
      <dl class="evx-route__nums">
        <a href="${link}?tab=personas"><dt>Van al viaje</dt><dd>${p.confirmadas}<small> de ${p.cupo || '—'}</small></dd></a>
        <a href="${link}?tab=dinero"><dt>Recaudado</dt><dd>${money(t.recaudado)}</dd></a>
        <a href="${link}?tab=dinero"><dt>Por recaudar</dt><dd>${money(t.porRecaudar)}</dd></a>
        <a href="${link}?tab=personas&f=atrasados"><dt>Vencido</dt><dd class="${t.vencido > 0 ? 'is-late' : ''}">${money(t.vencido)}</dd></a>
      </dl>
    </article>`;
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
              <small>${late ? `Debe ${money(c.exigible)} desde hace ${plural(c.diasAtraso, 'día')}` : `Tiene ${money(c.aFavor)} a favor por devolver`}</small>
            </a>
            <span class="evx-todo__trip">${escapeHtml(event.destination || event.title)}</span>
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
      rows.push({ date: m.date, trip: false, title: m.label, event, extra: falta > 0 ? `Faltan ${moneyShort(falta)}` : 'Meta cumplida' });
    });
    if (summary.daysToStart >= 0) rows.push({ date: event.startDate, trip: true, title: `Salida a ${event.destination || event.title}`, event, extra: plural(summary.people.confirmadas, 'viajero') });
  });
  rows.sort((a, b) => a.date.localeCompare(b.date));
  if (!rows.length) return emptyHtml('Sin fechas pendientes', 'Cuando haya eventos abiertos, aquí verás sus metas y salidas.');
  return `
    <ol class="evx-agenda">
      ${rows.slice(0, 6).map((r) => `
        <li class="${r.trip ? 'is-trip' : ''}">
          <span class="evx-agenda__date"><b>${escapeHtml(dayParts(r.date).day)}</b>${escapeHtml(dayParts(r.date).month)}</span>
          <i aria-hidden="true">${r.trip ? evIcon('plane') : ''}</i>
          <a href="#/admin/events/${escapeHtml(r.event.id)}${r.trip ? '' : '?tab=dinero'}">
            <strong>${escapeHtml(r.title)}</strong>
            <small>${r.trip ? '' : `${escapeHtml(r.event.destination || r.event.title)} · `}${escapeHtml(r.extra)}</small>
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

function filtered() {
  const q = st.q.trim().toLowerCase();
  return cache.portfolio.filter(({ event }) => (st.type === 'todos' || event.type === st.type)
    && STATUS_TEST[st.status](event)
    && (!q || `${event.title} ${event.hostDisplayName} ${event.destination}`.toLowerCase().includes(q)));
}

/** Tiquetes y ruta del elegido. Si el filtro lo esconde, se elige el primero. */
function stageHtml() {
  const list = filtered();
  if (!list.length && st.q.trim().length >= 2) return matchesHtml();
  if (!list.length) return `<div class="evx-panel">${emptyHtml('No hay eventos con esos filtros', 'Cambia el tipo, el estado o la búsqueda.')}</div>`;
  const chosen = list.find(({ event }) => String(event.id) === String(st.sel)) || list[0];
  st.sel = String(chosen.event.id);
  return `
    ${matchesHtml()}
    <div class="evx-tickets" role="group" aria-label="Elige un evento">${list.map(ticketHtml).join('')}</div>
    <div id="evx-route">${routeHtml(chosen)}</div>`;
}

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
    return `
      <div class="evp evx">
        <header class="evx-head">
          <div>
            <h1 class="page-title">Eventos</h1>
            <p class="page-subtitle">${active.length ? `<b>${plural(active.length, 'viaje')}</b> en marcha, <b>${plural(confirmed, 'persona')}</b> y <b>${escapeHtml(moneyShort(recaudado))}</b> recaudados.` : 'Crea el primer viaje de grupo y mira aquí cómo avanza.'}</p>
          </div>
          <a class="evx-cta evx-head__new" href="#/admin/events/new">${evIcon('plus')}Nuevo evento</a>
        </header>

        <div class="evx-tools">
          <label class="ev-search">
            ${evIcon('search')}
            <input type="search" class="form__input" id="ev-pf-q" placeholder="Busca un viaje, una familia o una persona" aria-label="Buscar" autocomplete="off" />
          </label>
          <div class="evx-seg" role="group" aria-label="Estado">
            ${STATUS_FILTERS.map((f) => `<button type="button" class="${st.status === f.key ? 'is-active' : ''}" data-status="${escapeHtml(f.key)}" aria-pressed="${st.status === f.key}">${escapeHtml(f.label)}</button>`).join('')}
          </div>
          <select class="form__input evx-type" id="evx-type" aria-label="Tipo de evento">
            ${TYPE_FILTERS.map((f) => `<option value="${escapeHtml(f.key)}" ${st.type === f.key ? 'selected' : ''}>${escapeHtml(f.label)}</option>`).join('')}
          </select>
        </div>

        <section id="evx-stage">${stageHtml()}</section>

        <section class="evx-cols">
          <article class="evx-panel evx-panel--todo">
            <h2>Por atender${todo ? ` <span>${todo}</span>` : ''}</h2>
            <div id="evx-todo">${todoRowsHtml()}</div>
          </article>
          <article class="evx-panel evx-panel--agenda">
            <h2>Lo que viene</h2>
            ${agendaHtml(active)}
          </article>
        </section>
      </div>`;
  },

  async afterRender() {
    const root = document.querySelector('.evx');
    const stage = root.querySelector('#evx-stage');
    const paint = () => { stage.innerHTML = stageHtml(); flyTo(stage); };
    flyTo(stage);

    stage.addEventListener('click', (e) => {
      const ticket = e.target.closest('[data-event]');
      if (!ticket || ticket.dataset.event === st.sel) return;
      st.sel = ticket.dataset.event;
      stage.querySelectorAll('[data-event]').forEach((x) => { x.classList.toggle('is-active', x === ticket); x.setAttribute('aria-pressed', String(x === ticket)); });
      const route = stage.querySelector('#evx-route');
      route.innerHTML = routeHtml(cache.portfolio.find(({ event }) => String(event.id) === st.sel));
      flyTo(route);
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
        if (stage.isConnected) paint();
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
    version: 2,
    title: 'Eventos',
    intro: {
      que: 'Todos los viajes de grupo: bodas, promociones de colegio y viajes de incentivo de empresas.',
      para: 'Ver de un vistazo cómo va cada viaje y resolver lo pendiente sin entrar a cada uno.',
      como: 'Toca un tiquete para ver su ruta de pagos. Abajo está lo que hay que atender y las fechas que vienen.',
    },
    steps: [
      { sel: '.evx-tickets', title: 'Tus viajes', text: 'Un tiquete por evento, del más cercano al más lejano, con los días que faltan y cuánto va recaudado.' },
      { sel: '.evx-route', title: 'La ruta del viaje', text: 'El avión está donde va el recaudo de hoy. Cada punto es una meta del plan de pagos, con su fecha.' },
      { sel: '.evx-panel--todo', title: 'Por atender', text: 'Cuentas atrasadas y saldos por devolver de todos los viajes. «Recordar» abre WhatsApp con el enlace personal y queda registrado.' },
      { sel: '.evx-panel--agenda', title: 'Lo que viene', text: 'Las próximas metas de pago y las salidas, en orden.' },
    ],
  },
});
