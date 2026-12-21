// Opciones de entrada del registro (reunion con Andres, 20 dic 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { ENTRY_OPTIONS, readEntryParam } from '../src/utils/allyOnboarding.js';

test('hay tres opciones: empresa, bienestar y medico', () => {
  assert.deepEqual(ENTRY_OPTIONS.map((o) => o.key), ['empresa', 'bienestar', 'medico']);
  assert.ok(ENTRY_OPTIONS.every((o) => o.tip && o.hint && o.label));
});

test('empresa y bienestar usan el recorrido de empresa con planes distintos', () => {
  const by = Object.fromEntries(ENTRY_OPTIONS.map((o) => [o.key, o]));
  assert.equal(by.empresa.ally, 'empresa');
  assert.equal(by.bienestar.ally, 'empresa');
  assert.equal(by.empresa.plan, 'combo');
  assert.equal(by.bienestar.plan, 'bienestar');
  assert.equal(by.medico.ally, 'medico');
  assert.equal(by.medico.plan, '');
});

test('?perfil= en el hash o en la URL elige la opcion; lo demas se ignora', () => {
  assert.equal(readEntryParam('#/registro?perfil=medico', ''), 'medico');
  assert.equal(readEntryParam('#/registro?perfil=Bienestar', ''), 'bienestar');
  assert.equal(readEntryParam('#/registro', '?perfil=empresa'), 'empresa');
  assert.equal(readEntryParam('#/registro?perfil=admin', ''), '');
  assert.equal(readEntryParam('#/registro?perfil=<script>', ''), '');
  assert.equal(readEntryParam('#/registro', ''), '');
});
