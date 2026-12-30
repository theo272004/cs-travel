/**
 * EventStage.js
 * =============================================================================
 * PROPOSITO:
 *   Las piezas del panel de Eventos del administrador con el estilo de la web
 *   (versión dinámica): menú superior, foto de portada y el pasabordo, donde
 *   cada desprendible es una meta del plan de pagos. Una meta cumplida ya está
 *   sellada y desprendida.
 *
 * DATOS: los del resumen del evento (eventLedger.computeEvent). Aquí no se
 *   calcula dinero, solo se muestra.
 * ESTILOS: src/styles/events-vivo.css.
 * =============================================================================
 */

import { evIcon, fmtDay, money, moneyShort, pct, plural } from './EventKit.js';
import { escapeHtml } from '../utils/escapeHtml.js';
import logoCs from '../assets/logo-cs.png';
import cartagena from '../assets/eventos/cartagena.webp';
import boda from '../assets/eventos/boda.webp';
import promocion from '../assets/eventos/promocion.webp';
import empresa from '../assets/eventos/empresa.webp';
import otro from '../assets/eventos/otro.webp';

const BY_TYPE = { boda, promocion, empresa, otro };

/** Foto de portada: la del destino si la tenemos; si no, la del tipo de viaje. */
export function photoFor(event) {
  if (/cartagena/i.test(event.destination || '')) return cartagena;
  return BY_TYPE[event.type] || otro;
}

const NAV = [
  ['Panel', '#/admin/dashboard'],
  ['Operaciones', '#/admin/requests'],
  ['Eventos', '#/admin/events'],
  ['Aliados', '#/admin/allies'],
  ['Cobros', '#/admin/payments'],
];

/** Menú superior. «Menú» abre el lateral completo, que aquí queda guardado. */
export function stageNavHtml() {
  return `
    <nav class="evx-nav" aria-label="Secciones principales">
      <button type="button" class="evx-nav__menu" data-action="toggle-sidebar" aria-label="Abrir el menú completo"><i></i><i></i></button>
      <a class="evx-nav__logo" href="#/admin/dashboard" aria-label="Ir al panel"><img src="${escapeHtml(logoCs)}" alt="" /></a>
      <div class="evx-nav__links">
        ${NAV.map(([label, hash]) => `<a href="${hash}" ${label === 'Eventos' ? 'class="is-active" aria-current="page"' : ''}>${label}</a>`).join('')}
      </div>
    </nav>`;
}

/** El menú es transparente sobre la foto y blanco al bajar. */
export function bindStageNav(root) {
  const onScroll = () => {
    if (!root.isConnected) { window.removeEventListener('scroll', onScroll); return; }
    root.classList.toggle('is-down', window.scrollY > 40);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

const PLANE = 'M21.500 12c0-1-.9-1.600-2-1.600h-4.700L10.200 3H8l2.300 7.400H5.700L4 8.200H2.500L3.600 12l-1.100 3.800H4l1.700-2.200h4.600L8 21h2.200l4.600-7.400h4.700c1.100 0 2-.6 2-1.600z';

/** Un desprendible: cumplida, vencida, próxima o futura. */
function stubHtml(m, next) {
  const done = m.falta <= 0 && m.meta > 0;
  const isNext = !done && !m.vencida && next && next.key === m.key;
  const falta = isNext ? next.falta : m.falta;
  const state = done ? 'is-done' : m.vencida ? 'is-late' : isNext ? 'is-next' : '';
  const text = done ? 'Cumplida' : falta > 0 ? `Faltan ${moneyShort(falta)}` : 'Por venir';
  return `
    <li class="${state}">
      <span>${escapeHtml(fmtDay(m.date))}</span>
      <b>${m.pct} %</b>
      <i aria-hidden="true">${done ? evIcon('check') : m.vencida ? '!' : ''}</i>
      <small>${escapeHtml(text)}</small>
    </li>`;
}

/** El pasabordo del viaje: de lo recaudado al valor total, y sus metas. */
export function passHtml(event, summary) {
  const t = summary.totals;
  const p = summary.people;
  const link = `#/admin/events/${escapeHtml(event.id)}`;
  const stones = summary.milestones || [];
  const ratio = Math.max(0, Math.min(1, t.pctRecaudado || 0));
  return `
    <article class="evx-pass" aria-label="Recaudo de ${escapeHtml(event.title)}">
      <div class="evx-pass__top">
        <div class="evx-pass__route">
          <p><b>${escapeHtml(moneyShort(t.recaudado))}</b><small>recaudados</small></p>
          <span class="evx-pass__line" style="--p:${ratio.toFixed(3)}" role="img" aria-label="${pct(ratio)} recaudado">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PLANE}"/></svg><em>${pct(ratio)}</em>
          </span>
          <p><b>${escapeHtml(moneyShort(t.valor))}</b><small>vale el viaje</small></p>
        </div>
        <div class="evx-pass__facts">
          <a href="${link}?tab=personas"><small>Van al viaje</small><b>${p.confirmadas} de ${p.cupo || '—'}</b></a>
          <a href="${link}?tab=dinero"><small>Por recaudar</small><b>${money(t.porRecaudar)}</b></a>
          <a href="${link}?tab=personas&f=atrasados" class="${t.vencido > 0 ? 'is-late' : ''}"><small>Vencido</small><b>${money(t.vencido)}</b></a>
        </div>
      </div>
      ${stones.length ? `<ol style="--cols:${stones.length}" aria-label="Metas del plan de pagos">${stones.map((m) => stubHtml(m, summary.nextMilestone)).join('')}</ol>` : ''}
    </article>`;
}

/** Frase corta con el estado de las cuentas del viaje. */
export function lateText(summary) {
  const late = summary.byStatus.atrasado || 0;
  return late ? plural(late, 'cuenta atrasada', 'cuentas atrasadas') : 'Todos al día';
}
