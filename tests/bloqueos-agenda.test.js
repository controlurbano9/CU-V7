// ═══════════════════════════════════════════════════════════════
// tests/bloqueos-agenda.test.js — días bloqueados en la Agenda de visitas
// (2026-12-09): la regla de la app, los cupos y las fechas sugeridas.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bloqueoDelDia, bloqueosDelDia, textoBloqueoDia, cuposDiaEquipo } = require('../utils.js');

const AH = 'ALEJANDRO HERNANDEZ', MH = 'MAURICIO HERRERA';
const B = [
  { id: 'm', desde: '15/12/2026', hasta: '18/12/2026', inspector: MH, motivo: 'Vacaciones' },
  { id: 'e', desde: '14/12/2026', hasta: '14/12/2026', inspector: '', motivo: 'Capacitación' },
];

test('bloqueoDelDia: equipo para todos, personal solo para esa persona', function () {
  assert.equal(bloqueoDelDia(B, '14/12/2026', AH).id, 'e');
  assert.equal(bloqueoDelDia(B, '14/12/2026', '').id, 'e');
  assert.equal(bloqueoDelDia(B, '16/12/2026', 'Mauricio Herrera').id, 'm');
  assert.equal(bloqueoDelDia(B, '16/12/2026', AH), null);
  assert.equal(bloqueoDelDia(B, '16/12/2026', ''), null);
  assert.equal(bloqueoDelDia(B, new Date(2026, 11, 19), MH), null);
  assert.equal(bloqueoDelDia(null, '14/12/2026', AH), null);
});

test('bloqueosDelDia pone primero el del equipo y textoBloqueoDia lo dice corto', function () {
  const dos = B.concat([{ id: 'a', desde: '14/12/2026', hasta: '14/12/2026', inspector: AH, motivo: 'Médico' }]);
  assert.deepEqual(bloqueosDelDia(dos, '14/12/2026').map(function (b) { return b.id; }), ['e', 'a']);
  assert.equal(textoBloqueoDia(B[1]), 'Bloqueado · Capacitación');
  assert.equal(textoBloqueoDia(B[0]), 'Mauricio: Vacaciones');
});

test('cuposDiaEquipo: sin cupo el día del equipo; la persona bloqueada no suma meta', function () {
  const sem = { dias: [{ fecha: '14/12/2026' }, { fecha: '15/12/2026' }],
    filas: [{ inspector: AH, dias: [{ total: 0 }, { total: 1 }] }, { inspector: MH, dias: [{ total: 0 }, { total: 2 }] }] };
  assert.deepEqual(cuposDiaEquipo(sem, 0, [AH, MH], 3, B), { total: 0, usados: 0, libres: 0 });
  assert.deepEqual(cuposDiaEquipo(sem, 1, [AH, MH], 3, B), { total: 3, usados: 3, libres: 0 });
  assert.deepEqual(cuposDiaEquipo(sem, 1, [AH, MH], 3), { total: 6, usados: 3, libres: 3 });
});
