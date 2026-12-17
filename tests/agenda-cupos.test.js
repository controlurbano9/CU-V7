// ═══════════════════════════════════════════════════════════════
// tests/agenda-cupos.test.js — Agenda rediseñada (2026-11-10): cupos del
// día por inspector (cuentan visitas e inspecciones), fecha con año en la confirmación, agrupar
// por barrio y «Proponer».
//
// utils.js → cuposDiaEquipo, fechaLargaConAnio, horaLargaInspeccion,
// agruparPorBarrioAgenda, proponerDiaAgenda.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { cuposDiaEquipo, fechaLargaConAnio, horaLargaInspeccion, agruparPorBarrioAgenda,
  proponerDiaAgenda } = require('../utils.js');

const AH = 'ALEJANDRO HERNANDEZ MUÑOZ', MH = 'MAURICIO HERRERA LOPERA', DP = 'DANIEL PEDRAZA';
const semana = { filas: [
  { inspector: AH, dias: [{ total: 2 }, { total: 1 }, { total: 0 }, { total: 3 }, { total: 0 }] },
  { inspector: MH, dias: [{ total: 2 }, { total: 0 }, { total: 1 }, { total: 2 }, { total: 0 }] },
  { inspector: DP, dias: [{ total: 1 }, { total: 4 }, { total: 0 }, { total: 0 }, { total: 0 }] },
] };

test('cupos: 2 por visitador de la agenda, sin contar a quien no está en Reglas', () => {
  assert.deepEqual(cuposDiaEquipo(semana, 0, [AH, MH], 2), { total: 4, usados: 4, libres: 0 });
  assert.deepEqual(cuposDiaEquipo(semana, 1, [AH, MH], 2), { total: 4, usados: 1, libres: 3 });
  assert.deepEqual(cuposDiaEquipo(semana, 4, [AH, MH], 2), { total: 4, usados: 0, libres: 4 });
});

test('cupos: el exceso histórico de uno no resta cupos a los demás', () => {
  assert.deepEqual(cuposDiaEquipo(semana, 3, [AH, MH], 2), { total: 4, usados: 5, libres: 0 });
  assert.deepEqual(cuposDiaEquipo(semana, 1, [AH, DP], 2), { total: 4, usados: 5, libres: 1 });
  assert.deepEqual(cuposDiaEquipo(null, 0, [AH], 2), { total: 2, usados: 0, libres: 2 });
});

test('fecha de la confirmación con año; hora con a. m. / p. m.', () => {
  assert.equal(fechaLargaConAnio('09/11/2026'), 'Lunes 9 de noviembre de 2026');
  assert.equal(fechaLargaConAnio(new Date(2027, 0, 4)), 'Lunes 4 de enero de 2027');
  assert.equal(fechaLargaConAnio(''), '');
  assert.equal(horaLargaInspeccion('9:00AM'), '9:00 a. m.');
  assert.equal(horaLargaInspeccion('2:00PM'), '2:00 p. m.');
  assert.equal(horaLargaInspeccion('10:00 am'), '10:00 a. m.');
  assert.equal(horaLargaInspeccion(''), '');
});

test('agrupar por barrio: en el orden de urgencia del primer caso de cada barrio', () => {
  const g = agruparPorBarrioAgenda([
    { fila: 1, barrio: 'PARÍS' }, { fila: 2, barrio: 'NIQUÍA' }, { fila: 3, barrio: 'parís ' }, { fila: 4, barrio: '' },
  ]);
  assert.deepEqual(g.map(x => [x.barrio, x.visitas.map(v => v.fila)]),
    [['PARÍS', [1, 3]], ['NIQUÍA', [2]], ['Sin barrio', [4]]]);
});

test('proponer: llena lo que falta de la meta, prefiere el barrio que ya visita', () => {
  const visitas = [
    { fila: 10, radicado: 'A', barrio: 'PARÍS' },
    { fila: 11, radicado: 'B', barrio: 'NIQUÍA' },
    { fila: 12, radicado: 'C', barrio: 'LA FLORIDA' },
    { fila: 13, radicado: 'D', barrio: 'PARÍS' },
    { fila: 14, radicado: 'E', barrio: 'LA FLORIDA' },
  ];
  // Alejandro ya va a La Florida (1 de 2); Mauricio no lleva nada.
  const r = proponerDiaAgenda(visitas, { [AH]: { n: 1, barrios: ['La Florida'] } }, [AH, MH], 2);
  assert.deepEqual(r, [
    { fila: 12, radicado: 'C', inspector: AH },
    { fila: 10, radicado: 'A', inspector: MH },
    { fila: 13, radicado: 'D', inspector: MH },
  ]);
});

test('proponer: nada si ya cumplieron la meta o no hay sugeridas', () => {
  assert.deepEqual(proponerDiaAgenda([{ fila: 1, barrio: 'X' }], { [AH]: { n: 2, barrios: [] } }, [AH], 2), []);
  assert.deepEqual(proponerDiaAgenda([], {}, [AH, MH], 2), []);
});

// ── Revisión 2026-11-10: lo del borrador que ya no está como cuando se armó ──
const { itemBorradorVigente } = require('../utils.js');

test('borrador: un cambio de día viejo no reabre una visita completada', () => {
  const mover = { tipo: 'mover', fila: 5, radicado: '20261100001', inspector: AH, fecha: '12/11/2026' };
  assert.equal(itemBorradorVigente(mover, { RADICADO: '20261100001', 'ESTADO VISITA': 'ASIGNADO' }), true);
  assert.equal(itemBorradorVigente(mover, { RADICADO: '20261100001', 'ESTADO VISITA': 'COMPLETADO' }), false);
  assert.equal(itemBorradorVigente(mover, { RADICADO: '20261100001', 'ESTADO VISITA': 'INICIADO' }), false);
});

test('borrador: visita nueva solo si sigue pendiente; inspección según su modo', () => {
  const v = { tipo: 'visita', fila: 6, radicado: '20261100002' };
  assert.equal(itemBorradorVigente(v, { RADICADO: 20261100002, 'ESTADO VISITA': 'PENDIENTE' }), true);
  assert.equal(itemBorradorVigente(v, { RADICADO: '20261100002', 'ESTADO VISITA': 'ASIGNADO' }), false);
  const montar = { tipo: 'insp', modo: 'montar', fila: 7, radicado: '20261100003' };
  assert.equal(itemBorradorVigente(montar, { RADICADO: '20261100003', 'ESTADO VISITA': 'ASIGNADO' }), true);
  assert.equal(itemBorradorVigente(montar, { RADICADO: '20261100003', 'ESTADO VISITA': 'INICIADO' }), false);
  const nueva = { tipo: 'insp', modo: 'nueva', fila: 8, radicado: '20261100004' };
  assert.equal(itemBorradorVigente(nueva, { RADICADO: '20261100004', 'ESTADO VISITA': 'COMPLETADO' }), true);
});

test('borrador: fila que ya es de otro radicado o que no existe, fuera', () => {
  const v = { tipo: 'visita', fila: 6, radicado: '20261100002' };
  assert.equal(itemBorradorVigente(v, { RADICADO: '20261199999', 'ESTADO VISITA': 'PENDIENTE' }), false);
  assert.equal(itemBorradorVigente(v, null), false);
});

const fsB = require('node:fs'), pathB = require('node:path');
const BACK = pathB.join(__dirname, '..', '..', 'apps_script_unificado.js');
test('backend: asignarRadicado no reasigna una visita completada', { skip: fsB.existsSync(BACK) ? false : 'sin backend en esta copia' }, () => {
  const src = fsB.readFileSync(BACK, 'utf8');
  const ini = src.indexOf('function asignarRadicado(');
  const cuerpo = src.slice(ini, src.indexOf("setValue('ASIGNADO')", ini));
  assert.match(cuerpo, /estadoActual === 'COMPLETADO' \|\| estadoActual === 'COMPLETADA'/);
  assert.match(cuerpo, /return \{ ok: false/);
});

test('borrador y propuesta dejan intacto al inspector con exceso y respetan el último cupo', () => {
  const { armarBorradorAgenda } = require('../utils.js');
  const visits = [1, 2, 3, 4].map(fila => ({ fila, barrio: 'Centro' }));
  const draft = armarBorradorAgenda([{ comuna: 1, visitas: visits }], [AH, MH], 3, { [AH]: 4, [MH]: 2 });
  assert.deepEqual(draft[AH], []);
  assert.equal(draft[MH].length, 1);
  const proposal = proponerDiaAgenda(visits, { [AH]: { n: 4 }, [MH]: { n: 2 } }, [AH, MH], 3);
  assert.deepEqual(proposal.map(x => x.inspector), [MH]);
});

test('las reservas locales conservan el origen hasta la confirmación y nunca duplican un seguimiento', () => {
  const { aplicarCambiosHoja, cargaDiaInspector } = require('../utils.js');
  const day = '07/04/2027', next = '08/04/2027';
  const source = { _idx: 2, 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': AH, 'FECHA ASIGNACION VISITA': day };
  const change = { inspector: MH, fecha: next, estado: 'guardando' };
  const held = aplicarCambiosHoja([source], { 2: change }, true);
  assert.equal(cargaDiaInspector(held, day, AH), 1);
  assert.equal(cargaDiaInspector(held, next, MH), 1);
  assert.equal(cargaDiaInspector(aplicarCambiosHoja([source], { 2: { ...change, estado: 'ok' } }, true), day, AH), 0);
  const closed = { ...source, 'ESTADO VISITA': 'COMPLETADO' };
  const overlay = { 2: { ...change, createsRow: true, createdId: 3, estado: 'ok' } };
  const newRow = { ...source, _idx: 3, 'VISITADOR(ES)': MH, 'FECHA ASIGNACION VISITA': next };
  for (const rows of [[closed], [closed, newRow]]) {
    const current = aplicarCambiosHoja(rows, overlay, true);
    assert.equal(cargaDiaInspector(current, day, AH), 1);
    assert.equal(cargaDiaInspector(current, next, MH), 1);
    assert.deepEqual(aplicarCambiosHoja(rows, overlay), rows);
  }
});
