// ═══════════════════════════════════════════════════════════════
// tests/agendar-caso-buscado.test.js — agendar un caso desde el buscador de
// la Agenda de visitas (2026-12-10): cualquier zona y año, sobre la visita
// que se pueda tocar.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { accionAgendarCaso, buscarCasos } = require('../utils.js');

function fila(idx, extra) {
  return Object.assign({ _idx: idx, 'RADICADO': '20241010101', 'FECHA RADICADO': '03/02/2024', 'N VISITA': '1',
    'DIRECCION INFRACCION': 'CL 50 # 32-10', 'COMUNA': '7', 'ESTADO VISITA': 'PENDIENTE' }, extra || {});
}

test('pendiente de 2024 en otra zona: el admin la agenda', function () {
  const c = buscarCasos([fila(10)], '20241010101').casos[0];
  const a = accionAgendarCaso(c, 'ADMIN');
  assert.equal(a.accion, 'agendar');
  assert.equal(a.f._idx, 10);
});

test('pendiente: el supervisor ve el motivo, no la acción', function () {
  const c = buscarCasos([fila(10)], '20241010101').casos[0];
  const a = accionAgendarCaso(c, 'SUPERVISOR');
  assert.equal(a.accion, '');
  assert.match(a.motivo, /admin/i);
});

test('asignada sin iniciar: se mueve', function () {
  const c = buscarCasos([fila(10, { 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '14/12/2026' })], '20241010101').casos[0];
  assert.equal(accionAgendarCaso(c, 'ADMIN').accion, 'mover');
});

test('iniciada o completada: sin acción y con el motivo', function () {
  const ini = buscarCasos([fila(10, { 'ESTADO VISITA': 'INICIADO' })], '20241010101').casos[0];
  assert.equal(accionAgendarCaso(ini, 'ADMIN').accion, '');
  assert.match(accionAgendarCaso(ini, 'ADMIN').motivo, /iniciada/);
  const comp = buscarCasos([fila(10, { 'ESTADO VISITA': 'COMPLETADO' })], '20241010101').casos[0];
  assert.match(accionAgendarCaso(comp, 'ADMIN').motivo, /completada/);
});

test('inspección decretada en una visita completada: se agenda (admin y supervisor)', function () {
  const f = fila(10, { 'ESTADO VISITA': 'COMPLETADO', 'INSPECCION_DECRETADA': '05/12/2026 · VICTOR' });
  const c = buscarCasos([f], '20241010101').casos[0];
  assert.equal(accionAgendarCaso(c, 'ADMIN').accion, 'agendar');
  assert.equal(accionAgendarCaso(c, 'SUPERVISOR').accion, 'agendar');
});

test('dos visitas: actúa sobre la que se puede tocar (la más nueva primero)', function () {
  const v1 = fila(10, { 'ESTADO VISITA': 'COMPLETADO' });
  const v2 = fila(11, { 'N VISITA': '2', 'ESTADO VISITA': 'PENDIENTE' });
  const c = buscarCasos([v1, v2], '20241010101').casos[0];
  const a = accionAgendarCaso(c, 'ADMIN');
  assert.equal(a.accion, 'agendar');
  assert.equal(a.f._idx, 11);
});

test('inspección decretada con otra visita iniciada: sin acción y con el motivo', function () {
  // Regla 3 de inspeccionDelCaso: la visita iniciada manda; la decretada de la
  // completada no se agenda hasta completar aquella.
  const v1 = fila(10, { 'ESTADO VISITA': 'COMPLETADO', 'INSPECCION_DECRETADA': '05/12/2026 · VICTOR' });
  const v2 = fila(11, { 'N VISITA': '2', 'ESTADO VISITA': 'INICIADO' });
  const c = buscarCasos([v1, v2], '20241010101').casos[0];
  const a = accionAgendarCaso(c, 'ADMIN');
  assert.equal(a.accion, '');
  assert.equal(a.f._idx, 10);
  assert.match(a.motivo, /iniciada/);
  assert.ok(a.motivo.length > 0);
});

test('sin caso: sin acción ni error', function () {
  assert.deepEqual(accionAgendarCaso(null, 'ADMIN'), { f: null, accion: '', motivo: '' });
});
