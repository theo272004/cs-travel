/**
 * chargeService.js
 *   Cobros del administrador (/api/pagos/cobros). Lo usan la vista de Cobros y
 *   la caja «Cobro» de cada operación (components/ChargeBox.js).
 *   En el demo de GitHub Pages no hay servidor: los cobros viven en memoria.
 */
import { isDeployedBundle } from '../utils/env.js';

export const CHARGE_STATUS = {
  created: { label: 'Pendiente', badge: 'badge--blue' },
  processing: { label: 'En pasarela', badge: 'badge--amber' },
  paid: { label: 'Pagado', badge: 'badge--green' },
  cancelled: { label: 'Anulado', badge: 'badge--gray' },
  failed: { label: 'Rechazado', badge: 'badge--red' },
  refunded: { label: 'Reversado', badge: 'badge--violet' },
};

export async function chargeApi(action, extra = {}) {
  const res = await fetch('/api/pagos/cobros', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...extra }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

export const publicPayLink = (code) => `${window.location.origin}/pago?codigo=${encodeURIComponent(code)}`;

/** Ficha de la operación a la que pertenece un cobro ('' si es un cobro suelto). */
export function operationHref(charge) {
  const base = { request: '#/admin/requests/', case: '#/admin/medical-cases/' }[charge?.referenceType];
  return base && charge.referenceId ? base + encodeURIComponent(charge.referenceId) : '';
}

/** Cobros de operaciones creados en el demo (se ven también en Cobros). */
export const demoOperationCharges = [];

const PAYABLE = ['aprobada', 'en gestion'];

/** Mismas reglas del servidor (lib/portalCheckout.ts), en memoria, para el demo. */
function demoOperation({ type, id, status, amount }) {
  const order = demoOperationCharges.find((o) => o.referenceType === type && o.referenceId === String(id) && o.amount === amount);
  if (order) return { order, amount, blocked: '' };
  return { order: null, amount, blocked: PAYABLE.includes(status) && amount >= 1000 ? '' : 'La cotización todavía no está habilitada para pago.' };
}

export async function getOperationCharge(op) {
  if (!isDeployedBundle()) return demoOperation(op);
  return chargeApi('operation', { reference: `${op.type}:${op.id}` });
}

export async function createOperationCharge(op) {
  if (isDeployedBundle()) return (await chargeApi('create-for', { reference: `${op.type}:${op.id}` })).item;
  const found = demoOperation(op);
  if (found.blocked) throw new Error(found.blocked);
  if (found.order) return found.order;
  const item = {
    orderId: `demo-op-${demoOperationCharges.length + 1}`,
    publicCode: `CST-DEMO${String(demoOperationCharges.length + 1).padStart(2, '0')}`,
    referenceType: op.type, referenceId: String(op.id), referenceCode: op.code, concept: op.concept,
    payerName: op.payerName || '', amount: op.amount, status: 'created', requiresInvoice: false, billingJson: '',
    createdAt: new Date().toISOString(), paidAt: null, expiresAt: new Date(Date.now() + 30 * 864e5).toISOString(),
  };
  demoOperationCharges.unshift(item);
  return item;
}
