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
const { avisoOrdenVisita } = require('../utils.js');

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
