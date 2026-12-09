// ═══════════════════════════════════════════════════════════════
// tests/bloqueos-agenda-backend.test.js — días bloqueados de la Agenda
// (2026-12-09): la regla del backend que rechaza asignar o programar.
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
    /function _normNombre\([^)]*\) \{[\s\S]*?\n\}/.exec(src),
    /function _fechaBloqDate\([^)]*\) \{[\s\S]*?\n\}/.exec(src),
    /function _bloqueoAgendaPara\([^)]*\) \{[\s\S]*?\n\}/.exec(src),
    /function _textoBloqueo\([^)]*\) \{[\s\S]*?\n\}/.exec(src),
  ];
  piezas.forEach((p, i) => assert.ok(p, 'falta la pieza ' + i + ' en el backend'));
  const ctx = vm.createContext({});
  vm.runInContext(piezas.map(p => p[0]).join('\n'), ctx);
  return name => vm.runInContext(name, ctx);
}

const B = [
  { id: 'e', desde: '14/12/2026', hasta: '14/12/2026', inspector: '', motivo: 'Capacitación' },
  { id: 'm', desde: '15/12/2026', hasta: '18/12/2026', inspector: 'MAURICIO HERRERA', motivo: 'Vacaciones' },
];

test('un bloqueo del equipo cae para cualquiera ese día', opts, () => {
  const f = cargar()('_bloqueoAgendaPara');
  assert.equal(f(B, '14/12/2026', 'ALEJANDRO HERNANDEZ').id, 'e');
  assert.equal(f(B, '14/12/2026', '').id, 'e');
  assert.equal(f(B, '13/12/2026', 'ALEJANDRO HERNANDEZ'), null);
});

test('un bloqueo personal cae solo para esa persona y en todo el tramo', opts, () => {
  const f = cargar()('_bloqueoAgendaPara');
  assert.equal(f(B, '16/12/2026', 'Mauricio Herrera').id, 'm');
  assert.equal(f(B, '18/12/2026', 'MAURICIO / ALEJANDRO').id, 'm');
  assert.equal(f(B, '16/12/2026', 'ALEJANDRO HERNANDEZ'), null);
  assert.equal(f(B, '19/12/2026', 'MAURICIO HERRERA'), null);
});

test('fechas ilegibles no bloquean y el texto dice día, persona y motivo', opts, () => {
  const g = cargar();
  assert.equal(g('_fechaBloqDate')('31/02/2026'), null);
  assert.equal(g('_bloqueoAgendaPara')(B, '2026-12-14', 'ALEJANDRO'), null);
  assert.equal(g('_textoBloqueo')(B[1], '16/12/2026'), 'El 16/12/2026 está bloqueado para MAURICIO HERRERA: Vacaciones.');
});
