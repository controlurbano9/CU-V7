// ═══════════════════════════════════════════════════════════════
// tests/orden-visita.test.js — el visitador pide desde la visita el N° de
// orden de la suspensión en campo (2026-12-16; utils.js → avisoOrdenVisita).
// Un caso lleva un solo número: si ya lo tenía, se usa ese y se avisa.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { avisoOrdenVisita, ordenAnteriorDelCaso, ordenSoloPorApp } = require('../utils.js');

test('número nuevo: sin aviso', () => {
  assert.equal(avisoOrdenVisita({ ok: true, numero: '2026-09-451' }), '');
  assert.equal(avisoOrdenVisita({ ok: false, error: 'x' }), '');
  assert.equal(avisoOrdenVisita(null), '');
});

test('el caso ya tenía expediente: dice cuál y su número', () => {
  const t = avisoOrdenVisita({ ok: true, existente: 'expediente', numero: '2026-09-450', carpeta: '1318' });
  assert.match(t, /expediente \(Exp\. 1318\) con el N° de orden 2026-09-450/);
  assert.match(t, /un caso lleva uno solo/);
});

test('el caso ya tenía suspensión: dice el tipo y la fecha', () => {
  const t = avisoOrdenVisita({ ok: true, existente: 'suspension', numero: '2026-09-451', tipo: 'Suspensión preventiva', fecha: '10/12/2026' });
  assert.match(t, /orden N° 2026-09-451 \(suspensión preventiva del 10\/12\/2026\)/);
});

// Solo la app reparte números (2026-12-17): un seguimiento usa la orden que ya tenía el caso.
test('ordenAnteriorDelCaso: la de la visita anterior más nueva del mismo radicado', () => {
  const datos = [
    { _idx: 10, RADICADO: '20261000001', 'N° VISITA': '1', 'N° ORDEN DE POLICIA': '2026-09-100' },
    { _idx: 11, RADICADO: '20261000001', 'N° VISITA': '2', 'N° ORDEN DE POLICIA': '2026-09-100' },
    { _idx: 12, RADICADO: '20261000001', 'N° VISITA': '3', 'N° ORDEN DE POLICIA': '' },
    { _idx: 13, RADICADO: '20261000002', 'N° VISITA': '1', 'N° ORDEN DE POLICIA': '2026-09-200' },
  ];
  assert.equal(ordenAnteriorDelCaso({ nVisita: 3, radicado: '20261000001', fila: 12 }, datos), '2026-09-100');
  assert.equal(ordenAnteriorDelCaso({ nVisita: 2, radicado: '20261000002', fila: 14 }, datos), '2026-09-200');
});

test('ordenAnteriorDelCaso: primera visita, sin orden previa o «N/A» → vacío', () => {
  const datos = [
    { _idx: 20, RADICADO: '20261000003', 'N° VISITA': '1', 'N° ORDEN DE POLICIA': 'N/A' },
    { _idx: 21, RADICADO: '20261000003', 'N° VISITA': '2', 'N° ORDEN DE POLICIA': '' },
  ];
  assert.equal(ordenAnteriorDelCaso({ nVisita: 2, radicado: '20261000003', fila: 21 }, datos), '');
  assert.equal(ordenAnteriorDelCaso({ nVisita: 1, radicado: '20261000003', fila: 20 }, datos), '');
  assert.equal(ordenAnteriorDelCaso({ nVisita: 2, radicado: '20261000003' }, null), '');
});

test('ordenSoloPorApp: a mano solo con fecha de visita anterior al 22/12/2026', () => {
  assert.equal(ordenSoloPorApp('2026-12-21'), false);
  assert.equal(ordenSoloPorApp('2025-03-04'), false);
  assert.equal(ordenSoloPorApp('2026-12-22'), true);
  assert.equal(ordenSoloPorApp('2027-01-05'), true);
  assert.equal(ordenSoloPorApp(''), true);
  assert.equal(ordenSoloPorApp(null), true);
});
