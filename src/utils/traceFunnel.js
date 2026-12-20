/*
 * =============================================================================
 * traceFunnel.js — Recorrido del cliente por origen (trazabilidad, TRZ-4)
 * =============================================================================
 * Junta en un solo lugar lo que ya se guarda por separado:
 *   - leads (LeadSubmissions): quien escribio desde el sitio, con `origin`.
 *   - requests y medicalCases: la reserva, con `leadOrigin` (inmutable).
 *   - cobros (PaymentOrders): con `leadOrigin` (o `origin` en los viejos) y
 *     `referenceType` + `referenceId` cuando el cobro sale de una reserva.
 *
 * Con eso arma:
 *   1) un embudo por aliado: contactos -> solicitudes -> cotizadas ->
 *      aprobadas -> pagadas, y el valor pagado;
 *   2) el recorrido de cada reserva, paso a paso, con las fechas que existen.
 *
 * Funciones puras (sin DOM): se prueban en tests/traceFunnel.test.mjs.
 * =============================================================================
 */

export const DIRECT = 'directo';

/** Igual que cleanOrigin() del servidor (src/lib/origin.ts de cstravelgroup). */
export function cleanOrigin(value) {
  let v = String(value ?? '');
  try { v = decodeURIComponent(v); } catch { /* valor sin codificar */ }
  return v.trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);
}

/** Codigo base del aliado: `angopi-vip` y `angopi-team` cuentan para `angopi`. */
export function baseCode(origin) {
  const o = cleanOrigin(origin);
  return o.replace(/-(vip|team)$/, '') || '';
}

/** Nivel del enlace: Comunidad, Ejecutivo o Colaboradores. */
export function levelOf(origin) {
  const o = cleanOrigin(origin);
  if (o.endsWith('-vip')) return 'Ejecutivo';
  if (o.endsWith('-team')) return 'Colaboradores';
  return o ? 'Comunidad' : '';
}

export const leadOriginOf = (lead) => cleanOrigin(lead?.origin);
export const recordOriginOf = (record) => cleanOrigin(record?.leadOrigin);
/** Los cobros anteriores al 25 oct 2026 guardaban el aliado en `origin`. */
export const orderOriginOf = (order) => cleanOrigin(order?.leadOrigin) || cleanOrigin(order?.origin);

const QUOTED = new Set(['cotizacion enviada', 'en cotizacion', 'aprobada', 'en gestion', 'finalizada']);
const APPROVED = new Set(['aprobada', 'en gestion', 'finalizada']);
const PAID = new Set(['paid']);

const idOf = (r) => String(r?._id || r?.id || '');
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Cobros pagados atados a una reserva (`case` o `request`) por su id. */
function paymentsByRecord(orders) {
  const map = new Map();
  for (const o of orders || []) {
    const type = String(o?.referenceType || '');
    const ref = String(o?.referenceId || '');
    if (!ref || (type !== 'case' && type !== 'request')) continue;
    const key = `${type}:${ref}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(o);
  }
  return map;
}

/**
 * Reservas (solicitudes de empresa y casos medicos) en un solo formato, con
 * sus cobros. `names` traduce `company:<id>` y `doctor:<id>` a un nombre
 * legible (los ids de empresas y medicos pueden repetirse entre si).
 */
export function buildJourneys({ requests = [], medicalCases = [], orders = [], names = {} } = {}) {
  const byRecord = paymentsByRecord(orders);
  const one = (record, kind) => {
    const id = idOf(record);
    const pays = byRecord.get(`${kind === 'case' ? 'case' : 'request'}:${id}`) || [];
    const paid = pays.filter((p) => PAID.has(String(p.status)));
    const origin = recordOriginOf(record) || cleanOrigin(pays.map(orderOriginOf).find(Boolean));
    const ownerId = kind === 'case' ? record.doctorId : record.companyId;
    return {
      id,
      kind,
      code: String((kind === 'case' ? record.caseCode : record.requestCode) || id),
      client: String(record.fullName || record.patientName || ''),
      owner: names[`${kind === 'case' ? 'doctor' : 'company'}:${ownerId}`] || '',
      route: [record.origin, record.destination].filter(Boolean).join(' → '),
      status: String(record.status || ''),
      origin,
      base: baseCode(origin),
      level: levelOf(origin),
      originAt: String(record.leadOriginAt || ''),
      createdAt: String(record.createdAt || record._createdDate || ''),
      updatedAt: String(record.updatedAt || record._updatedDate || ''),
      quoted: QUOTED.has(String(record.status)) || paid.length > 0,
      approved: APPROVED.has(String(record.status)) || paid.length > 0,
      payments: pays.map((p) => ({
        code: String(p.publicCode || p.reference || ''),
        status: String(p.status || ''),
        amount: num(p.amount),
        createdAt: String(p.createdAt || ''),
        paidAt: String(p.paidAt || ''),
      })),
      paidAmount: paid.reduce((s, p) => s + num(p.amount), 0),
      paid: paid.length > 0,
    };
  };
  return [
    ...requests.map((r) => one(r, 'request')),
    ...medicalCases.map((c) => one(c, 'case')),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Embudo por aliado (codigo base). Los cobros sueltos (creados a mano, sin
 * reserva) con origen tambien suman al valor pagado de su aliado.
 */
export function buildFunnel({ leads = [], journeys = [], orders = [] } = {}) {
  const rows = new Map();
  const row = (base) => {
    const key = base || DIRECT;
    if (!rows.has(key)) {
      rows.set(key, { key, contacts: 0, bookings: 0, quoted: 0, approved: 0, paid: 0, paidAmount: 0, levels: {} });
    }
    return rows.get(key);
  };
  for (const l of leads) row(baseCode(leadOriginOf(l))).contacts += 1;
  for (const j of journeys) {
    const r = row(j.base);
    r.bookings += 1;
    if (j.level) r.levels[j.level] = (r.levels[j.level] || 0) + 1;
    if (j.quoted) r.quoted += 1;
    if (j.approved) r.approved += 1;
    if (j.paid) { r.paid += 1; r.paidAmount += j.paidAmount; }
  }
  for (const o of orders) {
    const type = String(o?.referenceType || '');
    if (type === 'case' || type === 'request') continue; // ya contados en su reserva
    if (!PAID.has(String(o?.status))) continue;
    const r = row(baseCode(orderOriginOf(o)));
    r.paidAmount += num(o.amount);
    r.loosePaid = (r.loosePaid || 0) + 1;
  }
  const list = [...rows.values()].sort((a, b) => {
    if (a.key === DIRECT) return 1;
    if (b.key === DIRECT) return -1;
    return b.paidAmount - a.paidAmount || b.bookings - a.bookings || a.key.localeCompare(b.key);
  });
  const total = list.reduce((t, r) => ({
    contacts: t.contacts + r.contacts,
    bookings: t.bookings + r.bookings,
    quoted: t.quoted + r.quoted,
    approved: t.approved + r.approved,
    paid: t.paid + r.paid,
    paidAmount: t.paidAmount + r.paidAmount,
  }), { contacts: 0, bookings: 0, quoted: 0, approved: 0, paid: 0, paidAmount: 0 });
  return { rows: list, total };
}

/** Pasos del recorrido de una reserva, en orden, solo con lo que se sabe. */
export function journeySteps(j) {
  const steps = [];
  if (j.origin) {
    steps.push({ label: `Llegó por el enlace del aliado ${j.origin}${j.level ? ` (${j.level})` : ''}`, at: j.originAt, done: true });
  } else {
    steps.push({ label: 'Llegó directo (sin enlace de aliado)', at: '', done: true });
  }
  steps.push({ label: j.kind === 'case' ? `Caso ${j.code} creado` : `Solicitud ${j.code} creada`, at: j.createdAt, done: true });
  steps.push({ label: 'Cotización enviada', at: '', done: j.quoted });
  steps.push({ label: 'Aprobada por el cliente', at: '', done: j.approved });
  const paid = j.payments.filter((p) => p.status === 'paid');
  if (paid.length) {
    for (const p of paid) steps.push({ label: `Pagado ${p.code ? `(${p.code})` : ''}`.trim(), at: p.paidAt, done: true, amount: p.amount });
  } else {
    const open = j.payments.find((p) => p.status !== 'cancelled');
    steps.push({ label: open ? `Cobro ${open.code} creado, sin pagar` : 'Pago', at: open ? open.createdAt : '', done: false });
  }
  if (j.status === 'cancelada') steps.push({ label: 'Cancelada', at: j.updatedAt, done: true, cancelled: true });
  return steps;
}

/** Porcentaje entero de a sobre b (0 si b es 0). */
export const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
