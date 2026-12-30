/*
 * =============================================================================
 * AdminTraceView.js — Recorrido del cliente (trazabilidad, TRZ-4)
 * =============================================================================
 * PROPOSITO:
 *   Cerrar el bloque de trazabilidad: ademas de saber de que aliado viene cada
 *   cliente (filtro en «Contactos web»), ver el CAMINO completo:
 *     contacto -> solicitud o caso -> cotizacion -> aprobacion -> pago.
 *
 *   Arriba, un embudo por aliado (con cuanto se ha pagado de lo que trajo cada
 *   uno). Abajo, el recorrido de cada reserva, filtrable por aliado.
 *
 *   Solo lectura y solo para administradores. No pide nada nuevo al servidor:
 *   usa /api/data (leads, requests, medicalCases, companies, doctors) y
 *   /api/pagos/cobros. En el demo de GitHub Pages muestra datos de ejemplo.
 * =============================================================================
 */
import { apiService } from '../services/apiService.js';
import { escapeHtml } from '../utils/escapeHtml.js';
import { formatDate } from '../utils/formatDate.js';
import { formatCurrency } from '../utils/formatCurrency.js';
import { downloadCsv } from '../utils/csv.js';
import { isDeployedBundle } from '../utils/env.js';
import { StatusBadge } from '../components/StatusBadge.js';
import { SectionTabs, bindSectionTabs } from '../components/SectionTabs.js';
import { buildJourneys, buildFunnel, journeySteps, pct, DIRECT } from '../utils/traceFunnel.js';

let journeys = [];
let funnel = { rows: [], total: {} };
let notes = [];
let demo = false;

const safe = (p) => p.then((v) => v || []).catch((e) => { notes.push(e.message || 'Error'); return []; });

async function loadOrders() {
  const res = await fetch('/api/pagos/cobros', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'list' }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(`Cobros: ${data.error || res.status}`);
  return data.items || [];
}

/** Datos de ejemplo para el demo (GitHub Pages / local): no hay servidor de cobros. */
function demoData(requests, medicalCases) {
  const codes = ['angopi', 'angopi-vip', 'clinicamar', '', 'angopi-team', 'clinicamar', ''];
  const tag = (r, i) => ({ ...r, leadOrigin: codes[i % codes.length], leadOriginAt: r.createdAt });
  const reqs = requests.map(tag);
  const cases = medicalCases.map((c, i) => tag(c, i + 3));
  const orders = [...reqs, ...cases]
    .filter((r) => ['aprobada', 'en gestion', 'finalizada'].includes(r.status))
    .map((r, i) => ({
      referenceType: r.caseCode ? 'case' : 'request',
      referenceId: String(r.id),
      publicCode: `CST-DEMO${i + 1}`,
      status: i % 3 === 2 ? 'created' : 'paid',
      amount: Number(r.finalPatientValue || r.estimatedCost || 1500000),
      createdAt: r.createdAt,
      paidAt: i % 3 === 2 ? '' : (r.updatedAt || r.createdAt),
    }));
  const leads = Array.from({ length: 14 }, (_, i) => ({ origin: ['angopi', 'angopi-vip', 'clinicamar', '', ''][i % 5] }));
  return { requests: reqs, medicalCases: cases, orders, leads };
}

function funnelRow(r) {
  const name = r.key === DIRECT ? 'Directo (sin aliado)' : r.key;
  const levels = Object.entries(r.levels).map(([k, v]) => `${escapeHtml(k)}: ${v}`).join(' · ');
  return `
    <tr data-origin="${escapeHtml(r.key)}" class="trz-row" tabindex="0" title="Ver el recorrido de los clientes de ${escapeHtml(name)}">
      <td><strong>${escapeHtml(name)}</strong>${levels ? `<div class="muted trz-small">${levels}</div>` : ''}</td>
      <td class="num" data-label="Contactos web">${r.contacts}</td>
      <td class="num" data-label="Reservas">${r.bookings}</td>
      <td class="num" data-label="Cotizadas">${r.quoted}<span class="trz-pct">${pct(r.quoted, r.bookings)}%</span></td>
      <td class="num" data-label="Aprobadas">${r.approved}<span class="trz-pct">${pct(r.approved, r.bookings)}%</span></td>
      <td class="num" data-label="Pagadas">${r.paid}<span class="trz-pct">${pct(r.paid, r.bookings)}%</span></td>
      <td class="num" data-label="Valor pagado">${formatCurrency(r.paidAmount)}${r.loosePaid ? `<div class="muted trz-small">${r.loosePaid} cobro${r.loosePaid > 1 ? 's' : ''} suelto${r.loosePaid > 1 ? 's' : ''}</div>` : ''}</td>
    </tr>`;
}

function stepsHtml(j) {
  return `<ol class="trz-steps">${journeySteps(j).map((s) => `
    <li class="${s.done ? 'is-done' : 'is-todo'}${s.cancelled ? ' is-cancel' : ''}">
      <span class="trz-dot" aria-hidden="true"></span>
      <span>${escapeHtml(s.label)}${s.amount ? ` · <strong>${formatCurrency(s.amount)}</strong>` : ''}</span>
      ${s.at ? `<time class="muted">${escapeHtml(formatDate(s.at))}</time>` : ''}
    </li>`).join('')}</ol>`;
}

function journeyHtml(j) {
  const href = j.kind === 'case' ? `#/admin/medical-cases/${encodeURIComponent(j.id)}` : `#/admin/requests/${encodeURIComponent(j.id)}`;
  return `
    <li class="trz-card">
      <div class="trz-card__head">
        <div>
          <a href="${href}"><strong>${escapeHtml(j.code)}</strong></a>
          <span class="muted"> · ${j.kind === 'case' ? 'Caso médico' : 'Solicitud de empresa'}${j.owner ? ` · ${escapeHtml(j.owner)}` : ''}</span>
          <div class="muted trz-small">${escapeHtml([j.client, j.route].filter(Boolean).join(' · '))}</div>
        </div>
        <div class="trz-card__meta">
          <span class="badge ${j.origin ? 'badge--teal' : 'badge--outline'}">${j.origin ? `Aliado: ${escapeHtml(j.origin)}` : 'Directo'}</span>
          ${StatusBadge(j.status)}
        </div>
      </div>
      ${stepsHtml(j)}
    </li>`;
}

const PASO = 6; // reservas que se muestran de una vez; el resto con «Ver más»

function listHtml(items, limit = PASO) {
  if (!items.length) return '<p class="empty-state">No hay reservas con ese filtro.</p>';
  const faltan = items.length - limit;
  return `<ul class="trz-list">${items.slice(0, limit).map(journeyHtml).join('')}</ul>
    ${faltan > 0 ? `<div style="text-align:center;margin-top:14px"><button type="button" class="btn btn--ghost" id="trz-mas">Ver más (${faltan})</button></div>` : ''}`;
}

const matches = (j, origin, q) => {
  if (origin === DIRECT && j.base) return false;
  if (origin && origin !== DIRECT && origin !== 'todos' && j.base !== origin) return false;
  if (!q) return true;
  return [j.code, j.client, j.owner, j.route, j.origin].join(' ').toLowerCase().includes(q);
};

export const AdminTraceView = {
  async render() {
    notes = [];
    demo = !isDeployedBundle();
    const [leadsRaw, requests, medicalCases, companies, doctors] = await Promise.all([
      safe(apiService.get('leads')),
      safe(apiService.get('requests')),
      safe(apiService.get('medicalCases')),
      safe(apiService.get('companies')),
      safe(apiService.get('doctors')),
    ]);
    let data = { leads: leadsRaw, requests, medicalCases, orders: [] };
    if (demo) { data = demoData(requests, medicalCases); notes = []; }
    else data.orders = await safe(loadOrders());

    const names = {};
    for (const c of companies) names[`company:${c._id || c.id}`] = c.name;
    for (const d of doctors) names[`doctor:${d._id || d.id}`] = d.name;
    journeys = buildJourneys({ ...data, names });
    funnel = buildFunnel({ leads: data.leads, journeys, orders: data.orders });
    const t = funnel.total;
    const allies = funnel.rows.filter((r) => r.key !== DIRECT);

    return `
      <style>
        .trz-table { width: 100%; border-collapse: collapse; font-size: .92rem; }
        .trz-table th, .trz-table td { padding: 10px 8px; border-bottom: 1px solid #e6ecf4; text-align: left; vertical-align: top; }
        .trz-table th { font-size: .78rem; text-transform: uppercase; letter-spacing: .04em; color: #5b6b80; font-weight: 700; }
        .trz-table .num { text-align: right; white-space: nowrap; }
        .trz-table td:first-child { min-width: 170px; }
        .trz-table tfoot td { font-weight: 700; border-bottom: 0; }
        .trz-row { cursor: pointer; }
        .trz-row:hover, .trz-row:focus, .trz-row.is-active { background: #f3f7fc; outline: none; }
        .trz-pct { display: block; font-size: .75rem; color: #7a8899; }
        .trz-small { font-size: .8rem; }
        .trz-scroll { overflow-x: auto; }
        .trz-filters { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin: 14px 0; }
        .trz-filters .btn { margin-left: auto; }
        .trz-filters .form__input { flex: 1 1 200px; max-width: 320px; }
        .trz-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
        .trz-card { border: 1px solid #e6ecf4; border-radius: 12px; padding: 14px 16px; }
        .trz-card__head { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
        .trz-card__meta { display: flex; gap: 6px; align-items: flex-start; flex-wrap: wrap; }
        .trz-steps { list-style: none; margin: 16px 0 0; padding: 0; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); }
        .trz-steps li { position: relative; display: grid; gap: 3px; align-content: start; padding: 22px 14px 0 0; font-size: .84rem; line-height: 1.35; }
        .trz-steps li:not(:last-child)::after { content: ''; position: absolute; top: 6px; left: 18px; right: 4px; height: 2px; border-radius: 2px; background: #dde5ee; }
        .trz-steps li.is-done:not(:last-child):has(+ .is-done)::after { background: #12a37f; }
        .trz-steps time { font-size: .78rem; }
        .trz-dot { position: absolute; top: 0; left: 0; width: 14px; height: 14px; border-radius: 50%; border: 2px solid #b3c0cf; background: #fff; }
        .is-done .trz-dot { background: #12a37f; border-color: #12a37f; }
        .is-todo { color: #66758a; }
        .is-cancel .trz-dot { background: #d64545; border-color: #d64545; }
        @media (max-width: 700px) {
          .trz-steps { grid-auto-flow: row; }
          .trz-steps li { padding: 0 0 14px 26px; }
          .trz-steps li:last-child { padding-bottom: 0; }
          .trz-steps .trz-dot { top: 2px; }
          .trz-steps li:not(:last-child)::after { top: 18px; bottom: 0; left: 6px; right: auto; width: 2px; height: auto; }
        }
      </style>
      ${SectionTabs('operaciones', '#/admin/recorrido')}
      <div class="qb-page-hero adm-hero">
        <div>
          <h1 class="page-title">Recorrido del cliente</h1>
          <p class="page-subtitle">De qué aliado llega cada cliente y hasta dónde avanza: contacto, solicitud, cotización, aprobación y pago.</p>
        </div>
        <div class="qb-hero-kpis">
          <div class="qb-hero-kpi"><strong>${t.bookings}</strong><span>Reservas</span></div>
          <div class="qb-hero-kpi qb-hero-kpi--sep"><strong>${allies.length}</strong><span>Aliados con clientes</span></div>
          <div class="qb-hero-kpi qb-hero-kpi--sep"><strong>${formatCurrency(t.paidAmount)}</strong><span>Pagado</span></div>
        </div>
      </div>
      ${demo ? '<section class="panel"><p class="empty-state">Demo: estos recorridos son de ejemplo. En el portal real salen de las reservas y los cobros.</p></section>' : ''}
      ${notes.length ? `<p class="empty-state">Parte de los datos no cargó: ${escapeHtml(notes.join(' · '))}</p>` : ''}

      <section class="panel">
        <h2 class="panel__title">Embudo por aliado</h2>
        <p class="muted trz-small" style="margin:4px 0 10px">Haz clic en un aliado para ver el recorrido de sus clientes. Los porcentajes son sobre sus reservas.</p>
        <div class="trz-scroll">
          <table class="trz-table">
            <thead><tr><th>Origen</th><th class="num">Contactos web</th><th class="num">Reservas</th><th class="num">Cotizadas</th><th class="num">Aprobadas</th><th class="num">Pagadas</th><th class="num">Valor pagado</th></tr></thead>
            <tbody>${funnel.rows.length ? funnel.rows.map(funnelRow).join('') : '<tr><td colspan="7" class="empty-state">Todavía no hay datos.</td></tr>'}</tbody>
            <tfoot><tr><td>Total</td><td class="num">${t.contacts}</td><td class="num">${t.bookings}</td><td class="num">${t.quoted}</td><td class="num">${t.approved}</td><td class="num">${t.paid}</td><td class="num">${formatCurrency(t.paidAmount)}</td></tr></tfoot>
          </table>
        </div>
      </section>

      <section class="panel">
        <h2 class="panel__title">Recorrido de cada reserva</h2>
        <div class="trz-filters">
          <input id="trz-q" class="form__input" type="search" placeholder="Buscar código, cliente, empresa…" aria-label="Buscar reserva" />
          <select id="trz-origin" class="form__input" style="flex:0 1 220px" aria-label="Filtrar por aliado">
            <option value="todos">Todos los orígenes</option>
            <option value="${DIRECT}">Directo</option>
            ${allies.map((r) => `<option value="${escapeHtml(r.key)}">${escapeHtml(r.key)}</option>`).join('')}
          </select>
          <span class="muted" id="trz-count">${journeys.length} de ${journeys.length}</span>
          <button type="button" class="btn btn--ghost btn--sm" id="trz-csv">Exportar CSV</button>
        </div>
        <div id="trz-rows">${listHtml(journeys)}</div>
      </section>`;
  },

  async afterRender() {
    bindSectionTabs();
    const q = document.getElementById('trz-q');
    const origin = document.getElementById('trz-origin');
    if (!q || !origin) return;
    const filtered = () => journeys.filter((j) => matches(j, origin.value, q.value.trim().toLowerCase()));
    let limit = PASO;
    const paint = () => {
      const items = filtered();
      document.getElementById('trz-rows').innerHTML = listHtml(items, limit);
      document.getElementById('trz-count').textContent = `${items.length} de ${journeys.length}`;
      document.querySelectorAll('.trz-row').forEach((tr) => tr.classList.toggle('is-active', tr.dataset.origin === origin.value));
    };
    const reset = () => { limit = PASO; paint(); };
    q.addEventListener('input', reset);
    origin.addEventListener('change', reset);
    document.getElementById('trz-rows').addEventListener('click', (e) => {
      if (!e.target.closest('#trz-mas')) return;
      limit += PASO;
      paint();
    });
    document.querySelectorAll('.trz-row').forEach((tr) => {
      const pick = () => {
        origin.value = origin.value === tr.dataset.origin ? 'todos' : tr.dataset.origin;
        reset();
        document.getElementById('trz-rows').scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
      tr.addEventListener('click', pick);
      tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    });
    document.getElementById('trz-csv')?.addEventListener('click', () => {
      downloadCsv(`recorrido-${new Date().toISOString().slice(0, 10)}.csv`, [
        ['Código', (j) => j.code],
        ['Tipo', (j) => (j.kind === 'case' ? 'Caso médico' : 'Solicitud')],
        ['Aliado (cuenta)', (j) => j.owner],
        ['Cliente', (j) => j.client],
        ['Origen', (j) => j.origin || 'Directo'],
        ['Nivel', (j) => j.level],
        ['Creada', (j) => j.createdAt],
        ['Estado', (j) => j.status],
        ['Cotizada', (j) => (j.quoted ? 'Sí' : 'No')],
        ['Aprobada', (j) => (j.approved ? 'Sí' : 'No')],
        ['Pagada', (j) => (j.paid ? 'Sí' : 'No')],
        ['Valor pagado', (j) => j.paidAmount],
      ], filtered());
    });
  },
};
