// ═══════════════════════════════════════════════════════════════
// tests/agenda-lista.test.js — Programación · Agenda › Lista
// (TASK-agenda-lista-01, 2026-12-09): TODO lo programado en una sola
// tabla — asignadas, iniciadas y completadas, las anteriores incluidas —
// por fecha y hora; y el renglón donde la caja arranca (hoy).
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { filasListaAgenda, indiceHoyListaAgenda } = require('../utils.js');

const AH = 'ALEJANDRO HERNANDEZ', MH = 'MAURICIO HERRERA';
const HOY = '01/12/2026'; // martes 1 de diciembre de 2026
// Pendiente sugerible: radicado de 2026, comuna y prioridad.
const P = o => Object.assign({ 'ESTADO VISITA': 'PENDIENTE', 'FECHA RADICADO': '01/06/2026', COMUNA: '7',
  'DIRECCION INFRACCION': 'CL 1 # 2-3', 'BARRIO/VEREDA': 'Bellavista' }, o);

// Lo programado, en desorden: una completada anterior, hoy con dos
// inspecciones (8:00 y 10:00) y una iniciada sin hora, y una asignada
// posterior. Las tres primeras NO van: pendiente, cancelada y una
// asignada sin fecha de agenda.
const DATOS = [
  P({ _idx: 1, RADICADO: '20261000001' }),
  P({ _idx: 2, RADICADO: '20261000002', 'ESTADO VISITA': 'CANCELADO', 'VISITADOR(ES)': MH, 'FECHA ASIGNACION VISITA': '02/12/2026' }),
  P({ _idx: 3, RADICADO: '20261000003', 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MH }),
  P({ _idx: 4, RADICADO: '20261000004', 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MH, 'FECHA ASIGNACION VISITA': '03/12/2026', 'DIRECCION INFRACCION': 'CR 52 # 47-15' }),
  P({ _idx: 5, RADICADO: '20261000005', 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': AH, 'FECHA DE VISITA': '30/11/2026', 'FECHA ASIGNACION VISITA': '30/11/2026', 'DIRECCION INFRACCION': 'CL 28 # 47-05' }),
  P({ _idx: 6, RADICADO: '20261000006', 'ESTADO VISITA': 'INICIADO', 'VISITADOR(ES)': AH, 'FECHA DE VISITA': HOY, 'FECHA ASIGNACION VISITA': HOY }),
  P({ _idx: 7, RADICADO: '20261000007', 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': AH, 'FECHA ASIGNACION VISITA': HOY, DILIGENCIA: 'INSPECCIÓN AL LUGAR', HORA_PROGRAMADA: '8:00', 'DIRECCION INFRACCION': 'DG 56 # 45-37' }),
  P({ _idx: 8, RADICADO: '20261000008', 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MH, 'FECHA ASIGNACION VISITA': HOY, DILIGENCIA: 'INSPECCIÓN AL LUGAR', HORA_PROGRAMADA: '10:00' }),
];

test('filasListaAgenda: asignadas, iniciadas y completadas (las anteriores incluidas); sin pendientes, canceladas ni sin fecha', () => {
  const rows = filasListaAgenda(DATOS);
  // Sin hora dentro del día = fin del día (como filasProgramadasDesdeHoja).
  assert.deepEqual(rows.map(r => r.fecha + ' ' + r.inspector.split(' ')[0] + ' ' + r.tipo + (r.hora ? ' ' + r.hora : '') + ' ' + r.estado), [
    '30/11/2026 ALEJANDRO visita completada',
    HOY + ' ALEJANDRO inspeccion 8:00 asignada',
    HOY + ' MAURICIO inspeccion 10:00 asignada',
    HOY + ' ALEJANDRO visita iniciada',
    '03/12/2026 MAURICIO visita asignada',
  ]);
  assert.ok(!rows.some(r => [1, 2, 3].indexOf(r.f._idx) >= 0), 'pendiente, cancelada y sin fecha quedan fuera');
  assert.equal(rows[0].f._idx, 5, 'trae la fila para abrir la ficha');
  assert.equal(rows[1].hora, '8:00');
  assert.equal(rows[0].direccion, 'CL 28 # 47-05');
  assert.equal(rows[0].barrio, 'Bellavista');
});

test('filasListaAgenda: la completada de hoy cae en su día aunque la asignación sea vieja', () => {
  // fechaAgendaVisita: INICIADO/COMPLETADO viven en FECHA DE VISITA (fallback
  // asignación), así que una visita asignada el 01/11 y hecha HOY arranca hoy.
  const rows = filasListaAgenda([
    P({ _idx: 1, RADICADO: '20261000009', 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': MH, 'FECHA DE VISITA': HOY, 'FECHA ASIGNACION VISITA': '01/11/2026' }),
  ]);
  assert.deepEqual(rows.map(r => r.fecha), [HOY]);
});

test('indiceHoyListaAgenda: hoy arriba; sin hoy, el posterior; todo anterior, el último; vacía o sin fecha válida, −1', () => {
  const rows = filasListaAgenda(DATOS);
  assert.equal(indiceHoyListaAgenda(rows, HOY), 1, 'el primero de hoy');
  assert.equal(indiceHoyListaAgenda(rows, '02/12/2026'), 4, 'hoy no tiene nada: el primero posterior');
  assert.equal(indiceHoyListaAgenda(rows, '04/12/2026'), 4, 'todo es anterior: el último');
  assert.equal(indiceHoyListaAgenda([], HOY), -1, 'lista vacía (la caja no ancla)');
  assert.equal(indiceHoyListaAgenda(rows, ''), -1, 'hoy sin fecha válida (la caja no ancla)');
});

test('las fechas imposibles (año mal escrito) no entran a la Lista', function () {
  const { filasListaAgenda: fl } = require('../utils.js');
  const filas = [
    { _idx: 1, 'ESTADO VISITA': 'COMPLETADO', 'FECHA DE VISITA': '15/03/2022', 'VISITADOR(ES)': AH },
    { _idx: 2, 'ESTADO VISITA': 'COMPLETADO', 'FECHA DE VISITA': new Date(22, 2, 15), 'VISITADOR(ES)': AH },
    { _idx: 3, 'ESTADO VISITA': 'COMPLETADO', 'FECHA DE VISITA': new Date(20220, 2, 15), 'VISITADOR(ES)': AH }
  ];
  assert.deepEqual(fl(filas).map(function (x) { return x.f._idx; }), [1]);
});
