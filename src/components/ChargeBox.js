/**
 * ChargeBox.js
 *   Caja «Cobro» en la ficha de una operación (solo admin): crea el cobro con el
 *   valor guardado, da el enlace para el cliente y dice si ya pagó. Cuando paga,
 *   el servidor pasa la operación a «en gestión» (markReferencePaid).
 */
import { CHARGE_STATUS, createOperationCharge, getOperationCharge, publicPayLink } from '../services/chargeService.js';
import { escapeHtml } from '../utils/escapeHtml.js';
import { formatCurrency } from '../utils/formatCurrency.js';
import { formatDate } from '../utils/formatDate.js';
import { showToast } from '../utils/toast.js';

const MEDIOS = { bold: 'en línea (Bold)', wompi: 'en línea (Wompi)', refacil: 'en línea (Refácil)', manual_transfer: 'por transferencia' };

/** Antes de aprobarse no hay nada que cobrar, y una cancelada tampoco se cobra. */
const conCobro = (status) => ['aprobada', 'en gestion', 'finalizada'].includes(status);

export function chargeBoxHtml(op) {
  if (!conCobro(op.status)) return '';
  return `
    <section class="panel charge-box" id="charge-box" aria-live="polite">
      <h2 class="panel__title">Cobro</h2>
      <div id="charge-box-body"><p class="muted">Buscando el cobro…</p></div>
    </section>`;
}

function body(op, { order, amount, blocked }) {
  const row = (text, actions) => `<div class="charge-box__row"><div>${text}</div>${actions ? `<div class="charge-box__actions">${actions}</div>` : ''}</div>`;
  const verTodos = '<a class="btn btn--ghost" href="#/admin/payments">Ver en Cobros</a>';
  if (order && order.status === 'paid') {
    const medio = MEDIOS[order.provider] ? ` ${MEDIOS[order.provider]}` : '';
    return row(`<span class="badge badge--green">Pagado</span> <strong>${formatCurrency(order.amount)}</strong>
      <p class="muted">Pagó${medio} el ${formatDate(order.paidAt)}.</p>`, verTodos);
  }
  if (order) {
    const st = CHARGE_STATUS[order.status] || CHARGE_STATUS.created;
    return row(`<span class="badge ${st.badge}">${st.label}</span> <strong>${formatCurrency(order.amount)}</strong>
      <span class="code-chip nowrap">${escapeHtml(order.publicCode)}</span>
      <p class="muted">Vence el ${formatDate(order.expiresAt)}. Si paga por transferencia, márcalo pagado en Cobros.</p>`,
    `<button type="button" class="btn btn--primary" id="charge-copy" data-code="${escapeHtml(order.publicCode)}">Copiar enlace</button>${verTodos}`);
  }
  if (blocked) return `<p class="muted">${escapeHtml(blocked)}</p>`;
  if (op.status === 'finalizada') return '<p class="muted">Esta operación no tiene un pago registrado.</p>';
  return row(`<strong>${formatCurrency(amount)}</strong>
    <p class="muted">${op.status === 'en gestion'
      ? 'No hay un pago registrado. Crea el cobro solo si el cliente todavía debe este valor.'
      : 'El cliente paga con un enlace, sin entrar al portal. Al pagar, la operación pasa sola a «en gestión».'}</p>`,
  '<button type="button" class="btn btn--primary" id="charge-create">Crear cobro</button>');
}

async function copiar(code, aviso) {
  const link = publicPayLink(code);
  const ok = await Promise.resolve(navigator.clipboard?.writeText(link)).then(() => Boolean(navigator.clipboard), () => false);
  showToast(ok ? aviso : `Copia este enlace: ${link}`, ok ? 'success' : 'info');
}

export async function loadChargeBox(op) {
  const host = document.getElementById('charge-box-body');
  if (!host) return;
  const pintar = async () => {
    try {
      host.innerHTML = body(op, await getOperationCharge(op));
    } catch (error) {
      host.innerHTML = `<p class="muted">No pudimos consultar el cobro: ${escapeHtml(error.message)}</p>`;
    }
  };
  host.addEventListener('click', async (event) => {
    const btn = event.target.closest('button');
    if (!btn) return;
    if (btn.id === 'charge-copy') return void copiar(btn.dataset.code, 'Enlace de pago copiado. Envíaselo al cliente.');
    if (btn.id !== 'charge-create') return;
    btn.disabled = true;
    btn.textContent = 'Creando…';
    try {
      const order = await createOperationCharge(op);
      host.innerHTML = body(op, { order, amount: order.amount, blocked: '' });
      await copiar(order.publicCode, `Cobro ${order.publicCode} listo. El enlace quedó copiado.`);
    } catch (error) {
      showToast(error.message, 'error');
      await pintar();
    }
  });
  await pintar();
}
