// ═══════════════════════════════════════════════════════════════
// tests/tarjeta-unica.test.js — La tarjeta única de visitas y audiencias
// (2026-12-18, decisión del usuario; maqueta propuesta-tarjeta-unica.html).
//
// Lo que se puede romper: que la tarjeta vuelva a mostrar dos referencias
// (expediente y radicado), que quien mira se vea a sí mismo como «responsable»,
// que una audiencia muestre estado, o que el filtro de inspecciones mezcle
// las citas cuando no hay sustanciador elegido.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { caseCardLines, caseReference, hearingFilters } = require('../utils.js');

const visita = (extra) => Object.assign({
  'RADICADO': '20261099001',
  'DIRECCION INFRACCION': 'CL 44 # 51-30',
  'BARRIO/VEREDA': 'CENTRO',
  'COMUNA': '6',
  'ESTADO VISITA': 'ASIGNADO',
  'VISITADOR(ES)': 'DANIEL PEDRAZA / ALEJANDRO HENAO',
}, extra || {});

test('caseReference — una sola referencia: el expediente si lo hay, si no el radicado', () => {
  assert.equal(caseReference(visita()), '20261099001');
  assert.match(caseReference(visita({ 'EXPEDIENTE': '2201' })), /2201/);
  assert.doesNotMatch(caseReference(visita({ 'EXPEDIENTE': '2201' })), /20261099001/);
});

test('caseCardLines — visita: dirección, lugar, estado y quién la diligencia', () => {
  const l = caseCardLines(visita());
  assert.equal(l.title, 'CL 44 # 51-30');
  assert.equal(l.status, 'ASIGNADO');
  assert.equal(l.label, 'Asignada');
  assert.equal(l.owner, 'DANIEL PEDRAZA');
  assert.ok(l.person, 'debe decir quién la lleva');
  assert.equal(l.inspection, false);
  assert.equal(l.time, '', 'una visita sin inspección no tiene hora');
});

test('caseCardLines — quien mira no se ve como responsable; con el filtro puesto tampoco se repite', () => {
  assert.equal(caseCardLines(visita(), { self: 'Daniel Pedraza' }).person, '');
  assert.equal(caseCardLines(visita(), { hideOwner: true }).person, '');
});

test('caseCardLines — sin faltantes ni avisos: la tarjeta solo trae sus piezas', () => {
  const l = caseCardLines(visita({ 'ESTADO VISITA': 'INICIADO' }));
  assert.deepEqual(Object.keys(l).sort(),
    ['complainant', 'inspection', 'label', 'owner', 'person', 'place', 'reference', 'status', 'time', 'title']);
});

test('caseCardLines — por agendar: sin persona ni hora', () => {
  const l = caseCardLines(visita(), { pending: true });
  assert.equal(l.person, '');
  assert.equal(l.label, 'Por agendar');
});

test('caseCardLines — audiencia: el citado de título, la dirección debajo, solo el nombre del sustanciador y sin estado', () => {
  const cita = { citado: 'Carlos Ramírez', direccion: 'CL 50 # 32-10', hora: '9:00 a. m.',
    sustanciador: 'PATRICIA LOPEZ', caso: { radicado: '20272041228', expediente: '2201' } };
  const l = caseCardLines(cita, { hearing: true });
  assert.equal(l.title, 'Carlos Ramírez');
  assert.equal(l.place, 'CL 50 # 32-10');
  assert.equal(l.status, '');
  assert.equal(l.person, 'Patricia');
  assert.equal(l.time, '9:00');
});

test('caseCardLines — chip del Mes: hora corta y solo el nombre', () => {
  const cita = { citado: 'Ana', direccion: 'CL 1', hora: '2:00 p. m.', sustanciador: 'VICTOR QUIROZ', caso: {} };
  const l = caseCardLines(cita, { hearing: true, chip: true });
  assert.equal(l.time, '2:00');
  assert.equal(l.person, 'Victor');
});

test('hearingFilters — inspecciones solas sin persona; con persona se suman a sus citas', () => {
  assert.deepEqual(hearingFilters('', false), { sustanciador: '', soloInspecciones: false, inspecciones: false });
  assert.deepEqual(hearingFilters('', true), { sustanciador: '', soloInspecciones: true, inspecciones: true });
  assert.deepEqual(hearingFilters('PATRICIA', true), { sustanciador: 'PATRICIA', soloInspecciones: false, inspecciones: true });
});
