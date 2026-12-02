// ═══════════════════════════════════════════════════════════════
// tests/programacion-backend.test.js — cambios de backend para editar en
// la hoja de Programación (propuesta D, 2026-12-01):
//   _conocidoCoincideVisita     → asignar/desasignar solo si la fila sigue
//                                 como la vio el cliente (Deshacer seguro)
//   _decisionDevolverInspeccion → devolver una inspección a «Por programar»
//   _cambioFilaExcel            → «Cambiaron después de copiar»
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const BACKEND = path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const hay = fs.existsSync(BACKEND);
const opts = { skip: hay ? false : 'apps_script_unificado.js no está en esta copia' };

function cargar() {
  const src = fs.readFileSync(BACKEND, 'utf8');
  const piezas = [
    /function _conocidoCoincideVisita\([^)]*\) \{[\s\S]*?\n\}/.exec(src),
    /function _decisionDevolverInspeccion\([^)]*\) \{[\s\S]*?\n\}/.exec(src),
    /function _cambioFilaExcel\([^)]*\) \{[\s\S]*?\n\}/.exec(src),
  ];
  piezas.forEach((p, i) => assert.ok(p, 'falta la pieza ' + i + ' en el backend'));
  const ctx = vm.createContext({});
  vm.runInContext(piezas.map(p => p[0]).join('\n'), ctx);
  return name => vm.runInContext(name, ctx);
}

test('conocido: sin dato del cliente no hay control (clientes de hoy)', opts, () => {
  const f = cargar()('_conocidoCoincideVisita');
  assert.equal(f({ estado: 'INICIADO', visitador: 'X', fecha: '01/12/2026' }, undefined), '');
  assert.equal(f({ estado: 'INICIADO' }, null), '');
});

test('conocido: coincide aunque cambien tildes, mayúsculas o espacios', opts, () => {
  const f = cargar()('_conocidoCoincideVisita');
  const actual = { estado: 'ASIGNADO', visitador: 'MAURICIO HERRERA LÓPERA', fecha: '02/12/2026' };
  assert.equal(f(actual, { estado: 'asignada', visitador: 'Mauricio  Herrera Lopera', fecha: '02/12/2026' }), '');
  assert.equal(f(actual, { estado: 'ASIGNADO' }), '', 'cada campo es opcional');
});

test('conocido: un Deshacer no pisa lo que otro cambió', opts, () => {
  const f = cargar()('_conocidoCoincideVisita');
  const vista = { estado: 'ASIGNADO', visitador: 'MAURICIO HERRERA', fecha: '02/12/2026' };
  // El inspector ya la inició
  assert.equal(f({ estado: 'INICIADO', visitador: 'MAURICIO HERRERA', fecha: '02/12/2026' }, vista), 'estado');
  // Otro admin la reasignó
  assert.equal(f({ estado: 'ASIGNADO', visitador: 'ALEJANDRO HERNANDEZ', fecha: '02/12/2026' }, vista), 'visitador');
  // La movieron de día
  assert.equal(f({ estado: 'ASIGNADO', visitador: 'MAURICIO HERRERA', fecha: '03/12/2026' }, vista), 'fecha');
});

test('devolver inspección: programada y sin iniciar, se devuelve', opts, () => {
  const f = cargar()('_decisionDevolverInspeccion');
  const v = { diligencia: 'INSPECCIÓN AL LUGAR', estado: 'ASIGNADO', fecha: '02/12/2026', hora: '10:00AM' };
  assert.deepEqual(JSON.parse(JSON.stringify(f(v, '02/12/2026 10:00AM'))), { ok: true });
  assert.deepEqual(JSON.parse(JSON.stringify(f(v, '02/12/2026 10:00 AM'))), { ok: true }, 'la hora con espacio también');
  assert.deepEqual(JSON.parse(JSON.stringify(f(v, ''))), { ok: true }, 'sin dato del cliente, sin control');
});

test('devolver inspección: no si cambió, si ya inició o si no es inspección', opts, () => {
  const f = cargar()('_decisionDevolverInspeccion');
  const v = { diligencia: 'INSPECCION AL LUGAR', estado: 'ASIGNADO', fecha: '02/12/2026', hora: '10:00AM' };
  const otraHora = f(v, '02/12/2026 9:00AM');
  assert.equal(otraHora.ok, false);
  assert.equal(otraHora.conflicto, true);
  assert.equal(f(Object.assign({}, v, { estado: 'INICIADO' }), '').ok, false);
  assert.equal(f(Object.assign({}, v, { estado: 'COMPLETADO' }), '').ok, false);
  assert.equal(f({ diligencia: '', estado: 'ASIGNADO' }, '').ok, false);
});

test('devolver inspección: dos veces no hace daño (ya está en «Por programar»)', opts, () => {
  const f = cargar()('_decisionDevolverInspeccion');
  const r = f({ diligencia: '', estado: 'PENDIENTE', fecha: '', hora: '' }, '');
  assert.equal(r.ok, true);
  assert.equal(r.yaDevuelta, true);
});

test('Excel: avisa solo si la fila copiada cambió', opts, () => {
  const f = cargar()('_cambioFilaExcel');
  assert.equal(f(undefined, 'a\tb'), false, 'sin copiar');
  assert.equal(f({ en: '01/12/2026 08:12', por: 'X' }, 'a\tb'), false, 'marca vieja sin fila: no se sabe');
  assert.equal(f({ fila: 'a\tb' }, 'a\tb'), false, 'igual');
  assert.equal(f({ fila: 'a\tb' }, 'a\tc'), true, 'cambió');
});
