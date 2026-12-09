// ═══════════════════════════════════════════════════════════════
// tests/agenda-casos-de.test.js — Agenda de visitas · «Casos de»
// (TASK-agenda-lista-03, 2026-12-09): el filtro de comunas de «Por agendar»
// con tres modos (las del día, las del día y otras, todas). Las inspecciones
// decretadas pasan siempre.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { filtrarPorAgendarComunas } = require('../utils.js');

const filas = [
  { grupo: 'insp', comuna: '2', direccion: 'insp C2' },
  { grupo: 'vencida', comuna: '7', direccion: 'v C7' },
  { grupo: 'antiguedad', comuna: '8', direccion: 'v C8' },
  { grupo: 'antiguedad', comuna: '10', direccion: 'v C10' },
  { grupo: 'antiguedad', comuna: 'RURAL', direccion: 'v rural' },
  { grupo: 'antiguedad', comuna: '', direccion: 'sin comuna' }
];
const dirs = function (rs) { return rs.map(function (r) { return r.direccion; }); };
const DIA = ['7', '8', '9'];

test('modo dia: solo las comunas del día y las inspecciones', function () {
  assert.deepEqual(dirs(filtrarPorAgendarComunas(filas, 'dia', DIA, ['10'])), ['insp C2', 'v C7', 'v C8']);
});

test('modo mas: las del día y la comuna elegida', function () {
  assert.deepEqual(dirs(filtrarPorAgendarComunas(filas, 'mas', DIA, ['10'])), ['insp C2', 'v C7', 'v C8', 'v C10']);
});

test('modo todas: todo, también sin comuna', function () {
  assert.equal(filtrarPorAgendarComunas(filas, 'todas', DIA, []).length, filas.length);
});

test('rural: día rural y rural como comuna extra', function () {
  assert.deepEqual(dirs(filtrarPorAgendarComunas(filas, 'dia', ['RURAL'], [])), ['insp C2', 'v rural']);
  assert.deepEqual(dirs(filtrarPorAgendarComunas(filas, 'mas', DIA, ['Rural'])), ['insp C2', 'v C7', 'v C8', 'v rural']);
});

test('las inspecciones decretadas pasan en todos los modos', function () {
  ['dia', 'mas', 'todas'].forEach(function (m) {
    assert.ok(dirs(filtrarPorAgendarComunas(filas, m, ['11'], [])).indexOf('insp C2') !== -1, m);
  });
});
