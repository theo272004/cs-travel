/**
 * EventFlight.js
 * =============================================================================
 * PROPOSITO:
 *   La «ruta» de un evento: el recaudo contado como un vuelo. El arco va de
 *   0 % a 100 % del valor del viaje, cada meta del plan de pagos es una escala
 *   y el avión está donde va el recaudo de hoy. De un vistazo se ve qué tan
 *   lejos está la próxima meta, sin leer una tabla.
 *
 * DATOS: los del resumen del evento (eventLedger.computeEvent). Aquí no se
 *   calcula dinero: solo se dibuja totals.pctRecaudado y milestones[].pct.
 * ESTILOS: src/styles/events-ruta.css.
 * =============================================================================
 */

import { evIcon, fmtDay, pct, moneyShort } from './EventKit.js';
import { escapeHtml } from '../utils/escapeHtml.js';

// Arco cuadrático simétrico: con el control en el centro, x avanza lineal con t.
const A = { x0: 48, x1: 712, y: 214, cy: -112 };
const pointAt = (t) => ({
  x: A.x0 + (A.x1 - A.x0) * t,
  y: (1 - t) ** 2 * A.y + 2 * t * (1 - t) * A.cy + t ** 2 * A.y,
});
const angleAt = (t) => (Math.atan2(2 * (1 - 2 * t) * (A.cy - A.y), A.x1 - A.x0) * 180) / Math.PI;
const PATH = `M${A.x0} ${A.y} Q${(A.x0 + A.x1) / 2} ${A.cy} ${A.x1} ${A.y}`;
const clamp = (n) => Math.max(0, Math.min(1, Number(n) || 0));

// Avión visto desde arriba, apuntando a la derecha y centrado en (0, 0).
const PLANE = 'M17 0c0-1.7-2.2-2.7-5-2.7H5.4L-2.6-13h-3.7l3.6 10.3h-6.1l-3-3.8h-2.7L-12.6 0l-1.9 6.5h2.7l3-3.8h6.1L-6.3 13h3.7L5.4 2.7H12c2.8 0 5-1 5-2.7Z';

/** Estado de una escala: cumplida, atrasada (venció y aún falta), próxima o futura. */
function stopState(m, next) {
  if (m.falta <= 0 && m.meta > 0) return 'is-done';
  if (m.vencida) return 'is-late';
  return next && next.key === m.key ? 'is-next' : 'is-ahead';
}

/** Dibujo de la ruta. El avión arranca en 0 y vuela con flyTo(). */
export function flightHtml(summary) {
  const ratio = clamp(summary.totals.pctRecaudado);
  const stops = (summary.milestones || []).map((m) => {
    const p = pointAt(clamp(m.pct / 100));
    const end = m.pct >= 100;
    const state = stopState(m, summary.nextMilestone);
    return `
      <g class="evx-stop ${state}">
        <circle class="evx-stop__halo" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="13"/>
        <circle class="evx-stop__dot" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="6"/>
        <text class="evx-stop__pct" x="${p.x.toFixed(1)}" y="${(p.y + 34).toFixed(1)}" text-anchor="${end ? 'end' : 'middle'}" ${end ? 'dx="14"' : ''}>${m.pct} %</text>
        <text class="evx-stop__date" x="${p.x.toFixed(1)}" y="${(p.y + 52).toFixed(1)}" text-anchor="${end ? 'end' : 'middle'}" ${end ? 'dx="14"' : ''}>${escapeHtml(fmtDay(m.date))}</text>
      </g>`;
  }).join('');
  const alt = `Recaudado ${pct(ratio)}. ${(summary.milestones || []).map((m) => `${m.label}: ${fmtDay(m.date)}`).join('. ')}`;
  return `
    <svg class="evx-flight" viewBox="0 -18 760 292" role="img" aria-label="${escapeHtml(alt)}" data-ratio="${ratio.toFixed(4)}">
      <path class="evx-flight__sky" d="${PATH}"/>
      <path class="evx-flight__trail" d="${PATH}" pathLength="1000"/>
      <circle class="evx-flight__origin" cx="${A.x0}" cy="${A.y}" r="5"/>
      ${stops}
      <g class="evx-flight__plane">
        <g class="evx-flight__body"><circle r="24"/><path d="${PLANE}"/></g>
        <g class="evx-flight__tag"><rect x="-62" y="-66" width="124" height="30" rx="15"/><text y="-46" text-anchor="middle">${pct(ratio)} · ${escapeHtml(moneyShort(summary.totals.recaudado))}</text></g>
      </g>
    </svg>`;
}

function place(svg, t) {
  const p = pointAt(t);
  svg.querySelector('.evx-flight__plane').setAttribute('transform', `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)})`);
  svg.querySelector('.evx-flight__body').setAttribute('transform', `rotate(${angleAt(t).toFixed(2)})`);
  svg.querySelector('.evx-flight__trail').style.strokeDasharray = `${(arcShare(t) * 1000).toFixed(1)} 1000`;
}

// Largo del arco hasta t: pathLength mide longitud, no el parámetro de la curva.
const LUT = (() => {
  const out = [0];
  for (let i = 1; i <= 200; i += 1) {
    const a = pointAt((i - 1) / 200);
    const b = pointAt(i / 200);
    out.push(out[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  return out;
})();
const arcShare = (t) => LUT[Math.round(clamp(t) * 200)] / LUT[200];

/** Hace volar el avión hasta el recaudo de hoy (directo con «reducir movimiento»). */
export function flyTo(root = document) {
  root.querySelectorAll('.evx-flight').forEach((svg) => {
    const to = Number(svg.dataset.ratio) || 0;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { place(svg, to); return; }
    const start = performance.now();
    const step = (now) => {
      if (!svg.isConnected) return;
      const k = Math.max(0, Math.min(1, (now - start) / 1100));
      place(svg, to * (1 - (1 - k) ** 4));
      if (k < 1) requestAnimationFrame(step);
    };
    place(svg, 0);
    requestAnimationFrame(step);
  });
}

/** Frase de la próxima meta, en lenguaje claro. */
export function nextGoalHtml(summary, money, plural) {
  const n = summary.nextMilestone;
  if (!n) return `${evIcon('checkCircle')}<span>No quedan metas en el plan de pagos.</span>`;
  if (n.falta <= 0) return `${evIcon('checkCircle')}<span>La meta del <b>${escapeHtml(fmtDay(n.date))}</b> ya está cumplida.</span>`;
  const when = n.daysLeft === 0 ? 'hoy' : n.daysLeft === 1 ? 'mañana' : `en ${n.daysLeft} días`;
  return `${evIcon('flag')}<span>Próxima meta ${when}: faltan <b>${money(n.falta)}</b> de ${plural(n.cuentas, 'cuenta')}.</span>`;
}
