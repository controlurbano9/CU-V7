// tests/contar-casos.test.js — los indicadores de Inicio cuentan casos, como
// Buscar (auditoría F11, decisión del usuario 2026-12-16).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { contarCasos } = require('../utils.js');

test('contarCasos — dos visitas del mismo radicado cuentan una vez', () => {
  const filas = [
    { RADICADO: '20261094702', _idx: 10 },
    { RADICADO: '20261094702', _idx: 11 },
    { RADICADO: '20261090455', _idx: 12 },
  ];
  assert.equal(contarCasos(filas), 2);
});

test('contarCasos — el radicado se compara sin espacios ni mayúsculas', () => {
  assert.equal(contarCasos([{ RADICADO: 'OFICIO-2026-09-239', _idx: 1 }, { RADICADO: 'oficio-2026-09-239 ', _idx: 2 }]), 1);
});

test('contarCasos — filas de V2 sin número cuentan cada una', () => {
  assert.equal(contarCasos([{ RADICADO: 'OPERATIVO', _idx: 1 }, { RADICADO: 'OPERATIVO', _idx: 2 }, { RADICADO: '', _idx: 3 }]), 3);
});

test('contarCasos — vacío o nada da 0', () => {
  assert.equal(contarCasos([]), 0);
  assert.equal(contarCasos(null), 0);
});
