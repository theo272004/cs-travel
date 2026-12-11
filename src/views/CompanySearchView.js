/**
 * CompanySearchView.js
 * =============================================================================
 * MAQUETA del buscador para empleados de la empresa (reunión del 10 dic 2026).
 *
 *   El empleado busca vuelos, hoteles o tours, arma su viaje y al final aplica
 *   el código de su empresa para ver la tarifa de convenio. Al enviar, la
 *   selección entra como una solicitud normal («solicitud enviada»), así el
 *   equipo la confirma con la promesa de 15 minutos.
 *
 *   SOLO DEMO: precios de ejemplo (travelService en modo demo). Los precios
 *   reales llegan cuando se conecten proveedores, que es un trabajo aparte de
 *   la cotización 2. El menú la oculta en el portal desplegado (demoOnly).
 * =============================================================================
 */
import { authService } from '../services/authService.js';
import { travelService } from '../services/travelService.js';
import { codeService } from '../services/codeService.js';
import { requestService } from '../services/requestService.js';
import { formatCurrency } from '../utils/formatCurrency.js';
import { escapeHtml } from '../utils/escapeHtml.js';
import { icon } from '../utils/icons.js';
import { showToast } from '../utils/toast.js';
import { navigate } from '../router/router.js';
import { SLA_PROMISE } from '../utils/responseSla.js';

const CUR = 'USD';
const money = (v) => formatCurrency(Math.round(v), CUR);

/** Mercados de residencia: el proveedor real devuelve la tarifa de cada país. */
const MARKETS = [
  ['CO', 'Colombia'], ['MX', 'México'], ['PE', 'Perú'], ['CL', 'Chile'],
  ['AR', 'Argentina'], ['EC', 'Ecuador'], ['PA', 'Panamá'], ['US', 'Estados Unidos'],
];

const TOURS = [
  { name: 'City tour con guía local', duration: '4 h', base: 38 },
  { name: 'Excursión de día completo', duration: '9 h', base: 85 },
  { name: 'Traslado aeropuerto ↔ hotel', duration: '1 h', base: 29 },
  { name: 'Tour gastronómico', duration: '3 h', base: 54 },
];

const TABS = [
  { id: 'vuelos', label: 'Vuelos', icon: 'plane' },
  { id: 'hoteles', label: 'Hoteles', icon: 'inbox' },
  { id: 'tours', label: 'Tours y traslados', icon: 'sparkle' },
];

const plusDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

let state;
function resetState() {
  state = { tab: 'vuelos', results: [], cart: [], code: null };
}

export const CompanySearchView = {
  async render() {
    resetState();
    return `
      <div class="page-header">
        <div>
          <h1 class="page-title">Buscar y reservar</h1>
          <p class="page-subtitle">Arma tu viaje y aplica el código de tu empresa al final.</p>
        </div>
      </div>

      <div class="srch-demo">${icon('info')} <span><strong>Vista previa.</strong> Los precios son de ejemplo. Con la conexión a proveedores (trabajo aparte) aquí saldrán las tarifas reales de cada país.</span></div>

      <div class="srch">
        <section class="panel srch__main">
          <div class="srch__tabs" role="tablist">
            ${TABS.map((t, i) => `<button type="button" role="tab" class="srch__tab${i === 0 ? ' is-active' : ''}" data-tab="${t.id}">${icon(t.icon)} ${t.label}</button>`).join('')}
          </div>

          <form class="srch__form" id="srch-form" novalidate>
            <div class="form__group" data-only="vuelos"><label class="form__label">Origen</label><input class="form__input" name="origin" value="Bogota" /></div>
            <div class="form__group"><label class="form__label">Destino</label><input class="form__input" name="destination" value="Ciudad de Mexico" /></div>
            <div class="form__group"><label class="form__label" data-l-depart>Ida</label><input class="form__input" type="date" name="depart" value="${plusDays(21)}" /></div>
            <div class="form__group"><label class="form__label" data-l-return>Regreso</label><input class="form__input" type="date" name="ret" value="${plusDays(25)}" /></div>
            <div class="form__group"><label class="form__label">Viajeros</label><input class="form__input" type="number" min="1" max="9" name="adults" value="1" /></div>
            <div class="form__group"><label class="form__label">País de residencia</label>
              <select class="form__input" name="market">${MARKETS.map(([c, n]) => `<option value="${c}">${n}</option>`).join('')}</select>
            </div>
            <button type="submit" class="btn btn--primary srch__go">Buscar</button>
          </form>

          <div id="srch-results" class="srch__results">
            <p class="empty-state">Escribe tu viaje y pulsa <strong>Buscar</strong>.</p>
          </div>
        </section>

        <aside class="panel srch__cart" aria-label="Tu viaje">
          <h2 class="panel__title">Tu viaje</h2>
          <div id="srch-cart"></div>
        </aside>
      </div>
    `;
  },

  async afterRender() {
    const form = document.getElementById('srch-form');
    const resultsEl = document.getElementById('srch-results');

    document.querySelectorAll('.srch__tab').forEach((btn) => btn.addEventListener('click', () => {
      document.querySelectorAll('.srch__tab').forEach((b) => b.classList.toggle('is-active', b === btn));
      state.tab = btn.dataset.tab;
      state.results = [];
      form.querySelector('[data-only="vuelos"]').hidden = state.tab !== 'vuelos';
      form.querySelector('[data-l-depart]').textContent = state.tab === 'hoteles' ? 'Entrada' : state.tab === 'tours' ? 'Fecha' : 'Ida';
      form.querySelector('[data-l-return]').closest('.form__group').hidden = state.tab === 'tours';
      form.querySelector('[data-l-return]').textContent = state.tab === 'hoteles' ? 'Salida' : 'Regreso';
      resultsEl.innerHTML = '<p class="empty-state">Pulsa <strong>Buscar</strong> para ver opciones.</p>';
    }));

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      resultsEl.innerHTML = '<p class="empty-state">Buscando…</p>';
      state.query = f;
      state.results = await search(state.tab, f);
      renderResults(resultsEl);
    });

    resultsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-add]');
      if (!btn) return;
      const item = state.results.find((r) => r.id === btn.dataset.add);
      if (!item) return;
      // Un ítem por tipo: elegir otro vuelo reemplaza el anterior.
      state.cart = state.cart.filter((c) => c.kind !== item.kind).concat(item);
      renderResults(resultsEl);
      renderCart();
    });

    renderCart();
  },
};

async function search(tab, f) {
  const adults = Math.max(1, Number(f.adults) || 1);
  const market = MARKETS.find(([c]) => c === f.market)?.[1] || 'Colombia';
  if (tab === 'vuelos') {
    const { data } = await travelService.flights({ origin: f.origin, destination: f.destination, departureDate: f.depart, returnDate: f.ret, adults, currency: CUR });
    return data.map((x) => ({
      id: x.id, kind: 'vuelo', market,
      title: `${x.airline} · ${x.outbound.from} → ${x.outbound.to}`,
      meta: `${x.outbound.stops ? '1 escala' : 'Directo'} · ${x.outbound.durationLabel}${x.inbound ? ' · ida y regreso' : ''} · ${adults} viajero(s)`,
      price: x.price,
    }));
  }
  if (tab === 'hoteles') {
    const { data } = await travelService.hotels({ city: f.destination, checkInDate: f.depart, checkOutDate: f.ret, adults, currency: CUR });
    return data.map((x) => ({
      id: x.id, kind: 'hotel', market,
      title: x.name,
      meta: `${x.roomType} · ${x.nights} noche(s)`,
      price: x.price,
    }));
  }
  return TOURS.map((t, i) => ({
    id: `demo-tour-${i + 1}`, kind: 'tour', market,
    title: `${t.name} en ${f.destination || 'destino'}`,
    meta: `${t.duration} · ${adults} persona(s)`,
    price: t.base * adults,
  }));
}

function renderResults(el) {
  if (!state.results.length) {
    el.innerHTML = '<p class="empty-state">No hay opciones para esa búsqueda.</p>';
    return;
  }
  const picked = new Set(state.cart.map((c) => c.id));
  el.innerHTML = `
    <p class="srch__note">${state.results.length} opciones · tarifa para residentes de ${escapeHtml(state.results[0].market)}</p>
    <ul class="srch__list">
      ${state.results.map((r) => `
        <li class="srch__item${picked.has(r.id) ? ' is-picked' : ''}">
          <div class="srch__item-info">
            <strong>${escapeHtml(r.title)}</strong>
            <span class="muted">${escapeHtml(r.meta)}</span>
          </div>
          <div class="srch__item-buy">
            <span class="srch__price">${money(r.price)}</span>
            <button type="button" class="btn ${picked.has(r.id) ? 'btn--ghost' : 'btn--primary'}" data-add="${escapeHtml(r.id)}">${picked.has(r.id) ? `${icon('check')} Elegido` : 'Elegir'}</button>
          </div>
        </li>`).join('')}
    </ul>
  `;
}

function discountFor(subtotal) {
  const c = state.code;
  if (!c) return 0;
  const v = c.discountType === 'percent' ? subtotal * (Number(c.discountValue) || 0) / 100 : Number(c.discountValue) || 0;
  return Math.min(subtotal, v);
}

function renderCart() {
  const el = document.getElementById('srch-cart');
  if (!el) return;
  if (!state.cart.length) {
    el.innerHTML = '<p class="muted srch__cart-empty">Elige un vuelo, un hotel o un tour y aparece aquí.</p>';
    return;
  }
  const subtotal = state.cart.reduce((s, c) => s + c.price, 0);
  const discount = discountFor(subtotal);
  el.innerHTML = `
    <ul class="srch__cart-list">
      ${state.cart.map((c) => `
        <li><span><small>${escapeHtml(c.kind)}</small>${escapeHtml(c.title)}</span>
          <span>${money(c.price)} <button type="button" class="srch__rm" data-rm="${escapeHtml(c.id)}" aria-label="Quitar">${icon('x')}</button></span></li>`).join('')}
    </ul>
    <div class="srch__code">
      <label class="form__label" for="srch-code">Código de tu empresa</label>
      <div class="srch__code-row">
        <input id="srch-code" class="form__input" autocomplete="off" placeholder="Ej. TECH50" value="${escapeHtml(state.code?.code || '')}" ${state.code ? 'disabled' : ''} />
        <button type="button" class="btn btn--ghost" id="srch-code-btn">${state.code ? 'Quitar' : 'Aplicar'}</button>
      </div>
      <small class="srch__code-msg" id="srch-code-msg">${state.code ? `${icon('check')} Tarifa de convenio de ${escapeHtml(state.code.ownerName || 'tu empresa')}` : ''}</small>
    </div>
    <dl class="srch__totals">
      <div><dt>Subtotal</dt><dd>${money(subtotal)}</dd></div>
      ${discount ? `<div class="srch__totals-disc"><dt>Convenio empresa</dt><dd>− ${money(discount)}</dd></div>` : ''}
      <div class="srch__totals-total"><dt>Total</dt><dd>${money(subtotal - discount)}</dd></div>
    </dl>
    <button type="button" class="btn btn--primary srch__send" id="srch-send">Solicitar reserva</button>
    <p class="muted srch__sla">${SLA_PROMISE} para confirmar disponibilidad.</p>
  `;

  el.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => {
    state.cart = state.cart.filter((c) => c.id !== b.dataset.rm);
    renderCart();
    const resultsEl = document.getElementById('srch-results');
    if (state.results.length) renderResults(resultsEl);
  }));

  el.querySelector('#srch-code-btn').addEventListener('click', async () => {
    if (state.code) { state.code = null; renderCart(); return; }
    const typed = el.querySelector('#srch-code').value.trim().toUpperCase();
    const msg = el.querySelector('#srch-code-msg');
    if (!typed) { msg.textContent = 'Escribe el código que te dio tu empresa.'; return; }
    const all = await codeService.getAll().catch(() => []);
    const hit = (all || []).find((c) => String(c.code).toUpperCase() === typed && c.status === 'active');
    if (!hit) { msg.textContent = 'Ese código no existe o ya no está activo.'; return; }
    state.code = hit;
    renderCart();
  });

  el.querySelector('#srch-send').addEventListener('click', sendRequest);
}

async function sendRequest() {
  const q = state.query || {};
  const kinds = [...new Set(state.cart.map((c) => c.kind))];
  const subtotal = state.cart.reduce((s, c) => s + c.price, 0);
  const discount = discountFor(subtotal);
  const lines = state.cart.map((c) => `• ${c.kind}: ${c.title} (${c.meta}) – ${money(c.price)}`);
  lines.push(`Total de referencia: ${money(subtotal - discount)}${discount ? ` (convenio −${money(discount)})` : ''}`);
  lines.push(`Residencia: ${state.cart[0]?.market || ''}. Armado en el buscador (precios de ejemplo).`);
  try {
    const created = await requestService.create({
      companyId: authService.getCompanyId(),
      requestType: kinds.join(', '),
      origin: q.origin || '',
      destination: q.destination || '',
      travelDate: q.depart,
      returnDate: kinds.includes('tour') && kinds.length === 1 ? '' : q.ret,
      peopleCount: Math.max(1, Number(q.adults) || 1),
      travelClass: 'turista',
      observations: lines.join('\n'),
      referralCode: state.code?.code || '',
    });
    showToast(`Recibimos tu viaje. ${SLA_PROMISE} para confirmarlo.`, 'success', { title: 'Solicitud enviada' });
    navigate(`#/company/requests/${created.id}`);
  } catch (err) {
    showToast(err?.message || 'No se pudo enviar. Intenta de nuevo.', 'error');
  }
}
