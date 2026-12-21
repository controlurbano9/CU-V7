// ═══════════════════════════════════════════════════════════════
// tests/agenda-semana.test.js — Agenda unificada: la semana del
// equipo (2026-11-09). Lógica pura del borrador y la rejilla días ×
// inspectores antes de construir agenda-semana.jsx.
//
// utils.js → zonaDelDia, textoZonaDia, // datosConBorrador, semanaEquipo,
// porAgendarDia.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  zonaDelDia, textoZonaDia, datosConBorrador, semanaEquipo, porAgendarDia, candidatasAgenda, bandejaInspecciones, choqueZonaInspeccion, diaGrupoInspeccion,
} = require('../utils.js');

// Semana del lunes 23 al viernes 27 de noviembre de 2026 (sin festivos).
const LUN = new Date(2026, 10, 23);
const MAR = new Date(2026, 10, 24); // martes: comunas 4-5-6
const MIE = new Date(2026, 10, 25); // miércoles: comunas 7-8-9
const JUE = new Date(2026, 10, 26); // jueves: comunas 10-11-12
const VIE = new Date(2026, 10, 27); // viernes: rural
const ALEJANDRO = 'ALEJANDRO HERNANDEZ';
const MAURICIO = 'MAURICIO HERRERA LOPERA';
const INSPECTORES = [ALEJANDRO, MAURICIO, 'DANIEL PEDRAZA'];

// Fila de BD VISITAS como llega por leerVisitas (_idx = fila del Sheet).
const F = (o) => Object.assign({ _idx: 20, RADICADO: '20261100001', 'ESTADO VISITA': 'PENDIENTE',
  'FECHA RADICADO': '10/09/2026', 'DIRECCION INFRACCION': 'CL 50 # 32-10', BARRIO: 'Centro',
  COMUNA: '4' }, o);

test('zonaDelDia: lunes 1 … viernes 5, null el fin de semana; coincide con diaGrupoInspeccion', () => {
  assert.equal(zonaDelDia(LUN), 1);
  assert.equal(zonaDelDia(MAR), 2);
  assert.equal(zonaDelDia(MIE), 3);
  assert.equal(zonaDelDia(JUE), 4);
  assert.equal(zonaDelDia(VIE), 5);
  assert.equal(zonaDelDia(new Date(2026, 10, 28)), null);
  assert.equal(zonaDelDia(new Date(2026, 10, 29)), null);
  assert.equal(zonaDelDia('24/11/2026'), 2); // acepta texto DD/MM/YYYY
  // La zona del día es el grupo de las comunas que lo nombra.
  assert.equal(diaGrupoInspeccion({ COMUNA: '5' }), zonaDelDia(MAR));
  assert.equal(diaGrupoInspeccion({ COMUNA: '10' }), zonaDelDia(JUE));
  assert.equal(diaGrupoInspeccion({ COMUNA: 'RURAL', 'BARRIO/VEREDA': 'VDA HATO VIEJO' }), zonaDelDia(VIE));
});

test('textoZonaDia: largo, corto y rural', () => {
  assert.equal(textoZonaDia(1), 'Comunas 1 · 2 · 3');
  assert.equal(textoZonaDia(2), 'Comunas 4 · 5 · 6');
  assert.equal(textoZonaDia(4), 'Comunas 10 · 11 · 12');
  assert.equal(textoZonaDia(1, true), 'C 1-2-3');
  assert.equal(textoZonaDia(4, true), 'C 10-11-12');
  assert.equal(textoZonaDia(5), 'Rural');
  assert.equal(textoZonaDia(5, true), 'Rural');
  assert.equal(textoZonaDia(null), '');
});

test('semanaEquipo: 5 días con su zona e inspecciones primero por hora', () => {
  const datos = [
    F({ _idx: 71, 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MAURICIO, 'FECHA ASIGNACION VISITA': '25/11/2026', COMUNA: '8' }),
    F({ _idx: 72, RADICADO: '20261100072', 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MAURICIO,
      'FECHA ASIGNACION VISITA': '25/11/2026', COMUNA: '8', DILIGENCIA: 'INSPECCIÓN AL LUGAR', HORA_PROGRAMADA: '2:00PM' }),
    F({ _idx: 73, RADICADO: '20261100073', 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MAURICIO,
      'FECHA ASIGNACION VISITA': '25/11/2026', COMUNA: '9', DILIGENCIA: 'INSPECCIÓN AL LUGAR', HORA_PROGRAMADA: '9:00AM' }),
  ];
  const sem = semanaEquipo(datos, LUN, INSPECTORES);
  assert.deepEqual(sem.dias.map((d) => d.fecha),
    ['23/11/2026', '24/11/2026', '25/11/2026', '26/11/2026', '27/11/2026']);
  assert.deepEqual(sem.dias.map((d) => d.zona), [1, 2, 3, 4, 5]);
  assert.ok(sem.dias.every((d) => d.habil)); // esa semana no tiene festivos
  assert.deepEqual(sem.filas.map((f) => f.inspector), INSPECTORES);
  const mie = sem.filas[1].dias[2];
  // La de 9:00 abre, luego la de 2:00, la visita al final.
  assert.deepEqual(mie.items.map((x) => x.f._idx), [73, 72, 71]);
  assert.ok(mie.items.every((x) => !x.fueraZona));
  assert.ok(mie.items.every((x) => !x.nueva));
  assert.deepEqual({ visitas: mie.visitas, inspecciones: mie.inspecciones, total: mie.total },
    { visitas: 1, inspecciones: 2, total: 3 });
  assert.equal(sem.filas[0].dias[0].total, 0);
  // Aunque el lunes que llegue sea otro día, la semana arranca en su lunes.
  assert.equal(semanaEquipo([], MIE, INSPECTORES).dias[0].fecha, '23/11/2026');
});
