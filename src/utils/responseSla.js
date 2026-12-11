/**
 * Promesa de respuesta de CS Travel Group: toda solicitud nueva se responde
 * con su cotización en máximo 15 minutos (pedido de Andrés, reunión del
 * 10 dic 2026). Aquí vive el número, el texto que ve el cliente y el
 * semáforo que ve el administrador en su cola.
 *
 * Solo cuenta mientras la solicitud está en «solicitud enviada»: en cuanto
 * sale la cotización, deja de correr el reloj.
 */
import { escapeHtml } from './escapeHtml.js';

export const SLA_MINUTES = 15;
/** Antes de esto el semáforo está en verde; de aquí a SLA_MINUTES, en ámbar. */
const WARN_MINUTES = 10;

export const SLA_PROMISE = `Te respondemos en máximo ${SLA_MINUTES} minutos`;

/** Minutos que lleva esperando respuesta, o null si ya no espera. */
export function waitingMinutes(item, now = Date.now()) {
  if (!item || item.status !== 'solicitud enviada') return null;
  const created = Date.parse(item.createdAt);
  if (!Number.isFinite(created)) return null;
  return Math.max(0, Math.floor((now - created) / 60000));
}

/** 'ok' (verde), 'warn' (ámbar) o 'late' (rojo, ya pasó la promesa). */
export function slaLevel(minutes) {
  if (minutes == null) return null;
  if (minutes < WARN_MINUTES) return 'ok';
  if (minutes < SLA_MINUTES) return 'warn';
  return 'late';
}

export function formatWait(minutes) {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m ? `${h} h ${m} min` : `${h} h`;
  }
  const d = Math.floor(minutes / 1440);
  return `${d} ${d === 1 ? 'día' : 'días'}`;
}

const TITLES = {
  ok: `Dentro de la promesa de ${SLA_MINUTES} minutos`,
  warn: `Quedan pocos minutos de la promesa de ${SLA_MINUTES}`,
  late: `Pasó la promesa de ${SLA_MINUTES} minutos`,
};

/** Chip del semáforo para la cola del administrador ('' si ya no espera). */
export function SlaChip(item, now = Date.now()) {
  const minutes = waitingMinutes(item, now);
  if (minutes == null) return '';
  const level = slaLevel(minutes);
  return `<span class="sla-chip sla-chip--${level}" data-sla-created="${escapeHtml(item.createdAt)}" title="${escapeHtml(TITLES[level])}">`
    + `<span class="sla-chip__dot" aria-hidden="true"></span>`
    + `<span class="sla-chip__text">${escapeHtml(formatWait(minutes))}</span></span>`;
}

/**
 * Mantiene vivos los chips de la página (los recalcula cada 30 s). Se detiene
 * solo cuando ya no queda ninguno en pantalla, p. ej. al cambiar de vista.
 */
let ticker = null;
export function startSlaTicker() {
  if (ticker) return;
  ticker = setInterval(() => {
    const chips = document.querySelectorAll('.sla-chip[data-sla-created]');
    if (!chips.length) { clearInterval(ticker); ticker = null; return; }
    const now = Date.now();
    chips.forEach((chip) => {
      const minutes = waitingMinutes({ status: 'solicitud enviada', createdAt: chip.dataset.slaCreated }, now);
      if (minutes == null) return;
      const level = slaLevel(minutes);
      chip.className = `sla-chip sla-chip--${level}`;
      chip.title = TITLES[level];
      const text = chip.querySelector('.sla-chip__text');
      if (text) text.textContent = formatWait(minutes);
    });
  }, 30000);
}
