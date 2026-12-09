// ═══════════════════════════════════════════════════════════════
// tests/agenda-filtros.test.js — Agenda de visitas: filtros de estado e
// inspector (2026-12-09).
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { pasaFiltroAgenda, hayFiltroAgenda } = require('../utils.js');

const AH = 'ALEJANDRO HERNANDEZ', MH = 'MAURICIO HERRERA';
const fila = function (estado, vis, extra) {
  return Object.assign({ 'ESTADO VISITA': estado, 'VISITADOR(ES)': vis }, extra || {});
};

test('sin filtro pasa todo y hayFiltroAgenda lo dice', function () {
  assert.equal(pasaFiltroAgenda(fila('COMPLETADO', AH), {}), true);
  assert.equal(hayFiltroAgenda({}), false);
  assert.equal(hayFiltroAgenda({ estado: 'iniciada' }), true);
  assert.equal(hayFiltroAgenda({ inspector: MH }), true);
});

test('el estado acepta las dos formas de la base', function () {
  assert.equal(pasaFiltroAgenda(fila('ASIGNADA', AH), { estado: 'asignada' }), true);
  assert.equal(pasaFiltroAgenda(fila('INICIADO', AH), { estado: 'asignada' }), false);
  assert.equal(pasaFiltroAgenda(fila('Completada', AH), { estado: 'completada' }), true);
});

test('el inspector casa con el primero de VISITADOR(ES), sin importar mayúsculas', function () {
  assert.equal(pasaFiltroAgenda(fila('INICIADO', MH + ' / ' + AH), { inspector: 'Mauricio Herrera' }), true);
  assert.equal(pasaFiltroAgenda(fila('INICIADO', MH + ' / ' + AH), { inspector: AH }), false);
});

test('«Inspecciones al lugar» deja solo las inspecciones, en cualquier estado', function () {
  const insp = fila('ASIGNADO', MH, { DILIGENCIA: 'INSPECCION AL LUGAR', HORA_PROGRAMADA: '9:00' });
  assert.equal(pasaFiltroAgenda(insp, { estado: 'inspeccion' }), true);
  assert.equal(pasaFiltroAgenda(fila('ASIGNADO', MH), { estado: 'inspeccion' }), false);
  assert.equal(pasaFiltroAgenda(insp, { estado: 'inspeccion', inspector: AH }), false);
});
