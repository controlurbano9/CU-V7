// ═══════════════════════════════════════════════════════════════
// tests/agenda-lista-dias.test.js — Agenda de visitas · Lista con todos los
// días (2026-12-09): los días de lunes a viernes sin nada salen como renglón
// vacío entre la semana anterior y la siguiente (o hasta el último con algo).
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { conDiasVaciosLista } = require('../utils.js');

const HOY = '09/12/2026'; // miércoles
const r = function (fecha) { return { fecha: fecha, f: { _idx: fecha } }; };

test('llena los días vacíos de la semana anterior a la siguiente, sin fines de semana', function () {
  const out = conDiasVaciosLista([r('09/12/2026')], HOY);
  const fechas = out.map(function (x) { return x.fecha; });
  assert.equal(fechas[0], '30/11/2026');
  assert.equal(fechas[fechas.length - 1], '18/12/2026');
  assert.equal(out.length, 15);
  assert.ok(fechas.indexOf('05/12/2026') === -1, 'sin sábado');
  assert.equal(out.filter(function (x) { return !x.vacio; }).length, 1);
});

test('conserva el orden y lo viejo solo con sus días con algo', function () {
  const out = conDiasVaciosLista([r('03/11/2026'), r('10/12/2026'), r('10/12/2026')], HOY);
  assert.equal(out[0].fecha, '03/11/2026');
  assert.equal(out[1].fecha, '30/11/2026');
  assert.ok(out[1].vacio);
  const i = out.findIndex(function (x) { return x.fecha === '10/12/2026'; });
  assert.ok(!out[i].vacio && !out[i + 1].vacio);
  assert.equal(out[i - 1].fecha, '09/12/2026');
});

test('llega hasta el último día con algo si va más lejos, y marca festivos', function () {
  const out = conDiasVaciosLista([r('11/01/2027')], HOY);
  assert.equal(out[out.length - 1].fecha, '11/01/2027');
  const navidad = out.filter(function (x) { return x.fecha === '25/12/2026'; })[0];
  assert.ok(navidad && navidad.vacio && navidad.festivo);
});

test('un renglón sin fecha legible no arrastra los días vacíos ni rompe el orden', function () {
  const out = conDiasVaciosLista([r('01/12/2026'), { fecha: '15/03/0022', f: { _idx: 'x' } }, r('10/12/2026')], HOY);
  const i = out.findIndex(function (x) { return x.f && x.f._idx === 'x'; });
  assert.equal(out[i - 1].fecha, '01/12/2026');
  assert.equal(out[0].fecha, '30/11/2026');
});
