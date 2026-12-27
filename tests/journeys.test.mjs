// Recorridos: contenido completo y, sobre todo, que nunca escriban datos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { JOURNEYS, journeysFor } from '../src/data/journeys.js';

const steps = Object.entries(JOURNEYS).flatMap(([id, j]) => j.steps.map((s, i) => ({ id, i, s, j })));

test('cada recorrido tiene lo necesario y sus pasos apuntan a etapas que existen', () => {
  for (const [id, j] of Object.entries(JOURNEYS)) {
    assert.ok(j.version && j.title && j.desc && j.minutes && j.learned.length && j.cta.label, id);
    assert.equal(j.steps[0].stage, 0, id);
    assert.equal(j.steps.at(-1).stage, j.stages.length - 1, id);
  }
  for (const { id, i, s, j } of steps) {
    assert.ok(s.title && s.text, `${id} #${i}`);
    assert.ok(j.stages[s.stage], `${id} #${i}: etapa`);
  }
});

test('las rutas existen en el router y son del rol', () => {
  const router = fs.readFileSync(new URL('../src/router/router.js', import.meta.url), 'utf8');
  for (const { id, s, j } of steps.filter((x) => x.s.route)) {
    assert.ok(router.includes(`'${s.route}'`), `${id}: ${s.route}`);
    assert.ok(s.route.startsWith(`#/${j.role}/`), `${id}: ${s.route}`);
  }
});

test('ningun «Ahora tú» toca un boton que guarde, envie, apruebe o pague', () => {
  const prohibido = /submit|save|approve|sign|pay|charge|activate|delete|form__actions/i;
  for (const { id, i, s } of steps.filter((x) => x.s.do)) {
    assert.ok(['click', 'change', 'slide'].includes(s.do.type) && s.do.hint, `${id} #${i}`);
    assert.doesNotMatch(`${s.sel || ''} ${s.do.at || ''} ${s.find || ''}`, prohibido, `${id} #${i}`);
  }
});

test('las escenas existen', () => {
  const src = fs.readFileSync(new URL('../src/components/guideScenes.js', import.meta.url), 'utf8');
  for (const { id, s } of steps) {
    for (const name of [s.scene, s.alone?.scene].filter(Boolean)) {
      assert.match(src, new RegExp(`^  '?${name}'?: \\(\\) =>`, 'm'), `${id}: ${name}`);
    }
  }
});

test('el aliado temporal solo ve su convenio y los demas no lo ven', () => {
  for (const role of ['company', 'doctor']) {
    assert.deepEqual(journeysFor(role, true).map((j) => j.only), ['temporal']);
    assert.ok(journeysFor(role).length >= 2 && journeysFor(role).every((j) => !j.only));
  }
  assert.equal(journeysFor('event').length, 0);
});
