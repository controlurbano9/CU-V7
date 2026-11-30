// ═══════════════════════════════════════════════════════════════
// tests/elegir-fotos.test.js — elegir las fotos del registro fotográfico
// antes de describirlas (utils.js, 2026-11-30).
// Lo que más se puede romper: que volver a elegir con el registro abierto
// pierda el orden o los pies editados, o que el tramo con Shift marque mal.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  RF_FOTOS_CON_RECUADRO, rfNecesitaElegir, rfSeleccionInicial, rfAplicarTramo, rfFotosElegidas,
} = require('../utils.js');

const ids = n => Array.from({ length: n }, (_, i) => 'f' + (i + 1));

test('caben 30 con recuadro: elegir solo hace falta desde 31', () => {
  assert.equal(RF_FOTOS_CON_RECUADRO, 30);
  assert.equal(rfNecesitaElegir(30), false);
  assert.equal(rfNecesitaElegir(31), true);
  assert.equal(rfNecesitaElegir(0), false);
});

test('al abrir: con 30 o menos entran todas; con más, ninguna', () => {
  assert.deepEqual(rfSeleccionInicial(ids(3)), ['f1', 'f2', 'f3']);
  assert.deepEqual(rfSeleccionInicial(ids(105)), []);
});

test('al volver: conserva lo elegido que sigue en la carpeta, en su orden', () => {
  assert.deepEqual(rfSeleccionInicial(ids(40), ['f9', 'f2', 'f77']), ['f2', 'f9']);
});

test('Shift + clic: el tramo toma el estado de la ancla', () => {
  const todo = ids(10);
  // ancla elegida → marca el tramo
  assert.deepEqual(rfAplicarTramo(['f2'], todo, 1, 4), ['f2', 'f3', 'f4', 'f5']);
  // hacia atrás también
  assert.deepEqual(rfAplicarTramo(['f6'], todo, 5, 3), ['f4', 'f5', 'f6']);
  // ancla sin elegir → quita el tramo
  assert.deepEqual(rfAplicarTramo(['f1', 'f2', 'f3', 'f4'], todo, 4, 1), ['f1']);
});

test('pasan al registro en el orden de la carpeta', () => {
  const lista = ids(5).map(id => ({ id, descripcion: '' }));
  assert.deepEqual(rfFotosElegidas(lista, ['f4', 'f1']).map(f => f.id), ['f1', 'f4']);
});

test('volver a elegir conserva orden y pies del registro; las nuevas van al final', () => {
  const lista = ids(6).map(id => ({ id, descripcion: '' }));
  const actuales = [{ id: 'f5', descripcion: 'Fachada' }, { id: 'f2', descripcion: 'Losa' }, { id: 'f3', descripcion: 'Viga' }];
  const r = rfFotosElegidas(lista, ['f2', 'f5', 'f6', 'f1'], actuales);
  assert.deepEqual(r.map(f => f.id), ['f5', 'f2', 'f1', 'f6']);   // f3 se quitó
  assert.equal(r[0].descripcion, 'Fachada');
  assert.equal(r[1].descripcion, 'Losa');
});
