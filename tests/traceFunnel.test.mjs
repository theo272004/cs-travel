import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseCode, levelOf, buildJourneys, buildFunnel, journeySteps, cleanOrigin, DIRECT } from '../src/utils/traceFunnel.js';

test('codigo base y nivel', () => {
  assert.equal(baseCode('Angopi-VIP'), 'angopi');
  assert.equal(baseCode('angopi-team'), 'angopi');
  assert.equal(levelOf('angopi-vip'), 'Ejecutivo');
  assert.equal(levelOf('angopi-team'), 'Colaboradores');
  assert.equal(levelOf('angopi'), 'Comunidad');
  assert.equal(levelOf(''), '');
  assert.equal(cleanOrigin('%20Ang<o>pi '), 'angopi');
});

const requests = [
  { _id: 'r1', requestCode: 'REQ-1', companyId: 'c1', status: 'finalizada', leadOrigin: 'angopi-vip', createdAt: '2026-11-01' },
  { _id: 'r2', requestCode: 'REQ-2', companyId: 'c1', status: 'solicitud enviada', leadOrigin: 'angopi', createdAt: '2026-11-03' },
  { _id: 'r3', requestCode: 'REQ-3', companyId: 'c2', status: 'cotizacion enviada', createdAt: '2026-11-02' },
];
const medicalCases = [
  { _id: 'm1', caseCode: 'CASE-1', doctorId: 'd1', status: 'aprobada', createdAt: '2026-11-04' },
];
const orders = [
  { referenceType: 'request', referenceId: 'r1', status: 'paid', amount: 2000000, publicCode: 'CST-A', paidAt: '2026-11-05' },
  // El caso no tiene leadOrigin pero su cobro viejo si (campo `origin`).
  { referenceType: 'case', referenceId: 'm1', status: 'paid', amount: 500000, origin: 'clinicamar' },
  // Cobro suelto con aliado.
  { referenceType: 'manual', status: 'paid', amount: 100000, leadOrigin: 'angopi' },
  // Cobro suelto sin pagar: no suma.
  { referenceType: 'manual', status: 'created', amount: 999, leadOrigin: 'angopi' },
];
const leads = [{ origin: 'angopi' }, { origin: 'angopi-team' }, { origin: '' }];

test('recorridos: origen, cotizada, aprobada y pago', () => {
  const js = buildJourneys({ requests, medicalCases, orders, names: { 'company:c1': 'Acme', 'doctor:d1': 'Dra. Ruiz', 'doctor:c1': 'Otro' } });
  const by = Object.fromEntries(js.map((j) => [j.code, j]));
  assert.equal(by['REQ-1'].base, 'angopi');
  assert.equal(by['REQ-1'].level, 'Ejecutivo');
  assert.equal(by['REQ-1'].paidAmount, 2000000);
  assert.equal(by['REQ-1'].owner, 'Acme');
  assert.equal(by['REQ-2'].quoted, false);
  assert.equal(by['REQ-3'].quoted, true);
  assert.equal(by['REQ-3'].approved, false);
  assert.equal(by['CASE-1'].origin, 'clinicamar', 'hereda el origen del cobro viejo');
  assert.equal(by['CASE-1'].kind, 'case');
  assert.equal(by['CASE-1'].owner, 'Dra. Ruiz');
  assert.equal(js[0].code, 'CASE-1', 'mas reciente primero');
});

test('embudo por aliado con cobros sueltos y directos al final', () => {
  const journeys = buildJourneys({ requests, medicalCases, orders });
  const { rows, total } = buildFunnel({ leads, journeys, orders });
  const by = Object.fromEntries(rows.map((r) => [r.key, r]));
  assert.deepEqual(
    [by.angopi.contacts, by.angopi.bookings, by.angopi.quoted, by.angopi.approved, by.angopi.paid, by.angopi.paidAmount],
    [2, 2, 1, 1, 1, 2100000],
  );
  assert.equal(by.angopi.loosePaid, 1);
  assert.deepEqual(by.angopi.levels, { Ejecutivo: 1, Comunidad: 1 });
  assert.equal(by.clinicamar.paidAmount, 500000);
  assert.equal(by[DIRECT].bookings, 1);
  assert.equal(by[DIRECT].contacts, 1);
  assert.equal(rows.at(-1).key, DIRECT);
  assert.equal(total.paidAmount, 2600000);
  assert.equal(total.bookings, 4);
});

test('pasos del recorrido', () => {
  const [j] = buildJourneys({ requests: [requests[0]], orders });
  const steps = journeySteps(j);
  assert.match(steps[0].label, /angopi-vip \(Ejecutivo\)/);
  assert.ok(steps.every((s) => s.done));
  assert.equal(steps.at(-1).amount, 2000000);
  const [pend] = buildJourneys({ requests: [{ ...requests[1], status: 'cancelada' }] });
  const ps = journeySteps(pend);
  assert.equal(ps.find((s) => s.label === 'Pago').done, false);
  assert.ok(ps.at(-1).cancelled);
});
