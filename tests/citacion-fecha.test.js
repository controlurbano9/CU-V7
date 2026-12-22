// ═══════════════════════════════════════════════════════════════
// tests/citacion-fecha.test.js — la citación no puede ser anterior a la
// visita (utils.js → citacionAntesDeVisita).
//
// Caso real (2026-11-05): visita del 21/10/2026 con citación del 02/03/2026.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { citacionAntesDeVisita } = require('../utils.js');

test('el caso real: citación meses antes de la visita se rechaza', () => {
  assert.equal(citacionAntesDeVisita('2026-03-02', '2026-10-21'), true);
});

test('citación el mismo día o después de la visita vale', () => {
  assert.equal(citacionAntesDeVisita('2026-10-21', '2026-10-21'), false);
  assert.equal(citacionAntesDeVisita('2027-03-02', '2026-10-21'), false);
});

test('sin alguna de las dos fechas no hay nada que comparar', () => {
  assert.equal(citacionAntesDeVisita('', '2026-10-21'), false);
  assert.equal(citacionAntesDeVisita('2026-03-02', ''), false);
  assert.equal(citacionAntesDeVisita(undefined, undefined), false);
  assert.equal(citacionAntesDeVisita('02/03/2026', '2026-10-21'), false);
});
