// ═══════════════════════════════════════════════════════════════
// tests/agenda-otro-dia.test.js — «Otro día…» del panel Agendar/Mover y de la
// celda Fecha de la Agenda de visitas (2026-12-15, decisión del usuario): una
// fecha del calendario más allá de los días que se ofrecen, con las mismas
// reglas (de hoy en adelante, hábil, como mucho a un año).
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fechaVencidaInspeccionHoja, opcionFechaLibreHoja, isoDeFechaHoja, opcionesFechaHoja } = require('../utils.js');

// Martes 15/12/2026.
const HOY = new Date(2026, 11, 15);
// Comuna 8 → zona del miércoles (C 7-8-9).
const F = { _idx: 10, RADICADO: '20231076388', COMUNA: '8', 'ESTADO VISITA': 'ASIGNADO' };

test('un día hábil lejano sirve, con su zona y el mes en el texto', () => {
  const r = opcionFechaLibreHoja(F, '2027-01-13', HOY);
  assert.equal(r.error, undefined);
  assert.equal(r.fecha, '13/01/2027');
  assert.equal(r.dia, 'Mié 13 ene 2027');
  assert.equal(r.zona, 'C 7-8-9');
  assert.equal(r.suZona, true);
  const j = opcionFechaLibreHoja(F, '2026-12-31', HOY);
  assert.equal(j.dia, 'Jue 31 dic');
  assert.equal(j.suZona, false);
});

test('queda por fuera de los 8 días del panel', () => {
  const ocho = opcionesFechaHoja(F, HOY, 8).map(o => o.fecha);
  assert.ok(!ocho.includes('13/01/2027'));
});

test('fin de semana, festivo, pasado y más de un año no sirven', () => {
  assert.match(opcionFechaLibreHoja(F, '2027-01-09', HOY).error, /no es día hábil/);
  assert.match(opcionFechaLibreHoja(F, '2026-12-25', HOY).error, /no es día hábil/);
  assert.match(opcionFechaLibreHoja(F, '2027-01-11', HOY).error, /no es día hábil/); // Reyes, trasladado
  assert.match(opcionFechaLibreHoja(F, '2026-12-14', HOY).error, /ya pasó/);
  assert.match(opcionFechaLibreHoja(F, '2028-01-14', HOY).error, /próximo año/);
  assert.match(opcionFechaLibreHoja(F, '2027-02-30', HOY).error, /no existe/);
  assert.match(opcionFechaLibreHoja(F, '', HOY).error, /Elige/);
});

test('hoy sirve si es hábil', () => {
  assert.equal(opcionFechaLibreHoja(F, '2026-12-15', HOY).fecha, '15/12/2026');
});

test('isoDeFechaHoja: DD/MM/YYYY → AAAA-MM-DD', () => {
  assert.equal(isoDeFechaHoja('5/1/2027'), '2027-01-05');
  assert.equal(isoDeFechaHoja(new Date(2026, 11, 15)), '2026-12-15');
  assert.equal(isoDeFechaHoja(''), '');
});

test('una inspección no se guarda en un día que ya pasó; una visita sí admite fecha anterior', () => {
  const insp = Object.assign({}, F, { DILIGENCIA: 'INSPECCIÓN AL LUGAR', HORA_PROGRAMADA: '9:00AM' });
  assert.equal(fechaVencidaInspeccionHoja(insp, '14/12/2026', HOY), 'El 14/12/2026 ya pasó: elige otro día.');
  assert.equal(fechaVencidaInspeccionHoja(insp, '15/12/2026', HOY), '');
  assert.equal(fechaVencidaInspeccionHoja(insp, '', HOY), '');
  assert.equal(fechaVencidaInspeccionHoja(F, '14/12/2026', HOY), '');
});
