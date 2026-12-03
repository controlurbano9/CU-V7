// ═══════════════════════════════════════════════════════════════
// tests/hoja-visitas.test.js — Programación · hoja Visitas (paso 2 de la
// propuesta D, 2026-12-01): el día que se planea, «Por agendar» en grupos
// con la zona, lo programado de la semana y el mes contra la meta.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { diaPlanHoja, diaDeComunaHoja, filasPorAgendarHoja, filasProgramadasHoja, mesHojaVisitas,
  candidatasAgenda, semanaEquipo } = require('../utils.js');

const AH = 'ALEJANDRO HERNANDEZ', MH = 'MAURICIO HERRERA';
const HOY = new Date(2026, 11, 1); // martes 1 de diciembre de 2026
// Pendiente sugerible: radicado de 2026, comuna y prioridad.
const P = o => Object.assign({ 'ESTADO VISITA': 'PENDIENTE', 'FECHA RADICADO': '01/06/2026', COMUNA: '7',
  'DIRECCION INFRACCION': 'CL 1 # 2-3', 'BARRIO/VEREDA': 'Bellavista' }, o);

test('diaPlanHoja: el siguiente día hábil (el viernes planea el lunes)', () => {
  assert.equal(diaPlanHoja(HOY).getDate(), 2);
  const lunes = diaPlanHoja(new Date(2026, 11, 4)); // viernes 4
  assert.equal(lunes.getDay(), 1);
  assert.equal(lunes.getDate(), 7);
});

test('diaDeComunaHoja: el día de la zona de cada comuna', () => {
  assert.equal(diaDeComunaHoja('2'), 'Lun');
  assert.equal(diaDeComunaHoja(8), 'Mié');
  assert.equal(diaDeComunaHoja('RURAL'), 'Vie');
  assert.equal(diaDeComunaHoja(''), '');
});

test('filasPorAgendarHoja: inspecciones decretadas primero, luego vencidas y por antigüedad', () => {
  const datos = [
    P({ _idx: 1, RADICADO: '20261000001', PRIORIDAD: '9 - Crítico', 'FECHA RADICADO': '01/01/2026', 'DIRECCION INFRACCION': 'CL 32D # 43B-98' }),
    P({ _idx: 2, RADICADO: '20261000002', 'FECHA RADICADO': '01/02/2026', 'DIRECCION INFRACCION': 'CR 57 # 41-08' }),
    P({ _idx: 3, RADICADO: '20261000003', COMUNA: '2', 'DIRECCION INFRACCION': 'CL 28 # 47-05' }),
    P({ _idx: 4, RADICADO: '20261000004', 'ESTADO VISITA': 'COMPLETADO', COMUNA: '9',
      INSPECCION_DECRETADA: '25/11/2026 · PATRICIA LOPEZ', 'DIRECCION INFRACCION': 'DG 56 # 45-37' }),
  ];
  const cand = candidatasAgenda(datos, HOY);
  const todas = filasPorAgendarHoja(datos, cand, { fecha: new Date(2026, 11, 2), soloZona: false });
  assert.deepEqual(todas.map(r => r.grupo + ':' + r.direccion),
    ['insp:DG 56 # 45-37', 'vencida:CL 32D # 43B-98', 'antiguedad:CR 57 # 41-08', 'antiguedad:CL 28 # 47-05']);
  assert.equal(todas[0].porque, '25/11/2026 · Patricia Lopez');
  assert.equal(todas[1].nivel, 'Crítica');
  assert.match(todas[1].porque, /^vencida hace \d+ días$/);
  assert.equal(todas[1].suDia, 'Mié');
  assert.ok(todas[1].f, 'trae la fila para abrir la ficha');
  // Solo la zona del miércoles (comunas 7-8-9): fuera la de la comuna 2.
  const zona = filasPorAgendarHoja(datos, cand, { fecha: new Date(2026, 11, 2), soloZona: true });
  assert.ok(!zona.some(r => r.direccion === 'CL 28 # 47-05'));
  assert.ok(zona.some(r => r.direccion === 'CL 32D # 43B-98'));
  // Búsqueda
  const q = filasPorAgendarHoja(datos, cand, { soloZona: false, q: 'cr 57' });
  assert.deepEqual(q.map(r => r.direccion), ['CR 57 # 41-08']);
});

test('filasProgramadasHoja: lo de la semana por día, inspector y hora', () => {
  const datos = [
    P({ _idx: 1, 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MH, 'FECHA ASIGNACION VISITA': '02/12/2026', 'DIRECCION INFRACCION': 'CR 52 # 47-15' }),
    P({ _idx: 2, 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': AH, 'FECHA ASIGNACION VISITA': '02/12/2026', DILIGENCIA: 'INSPECCIÓN AL LUGAR', HORA_PROGRAMADA: '10:00', 'DIRECCION INFRACCION': 'DG 56 # 45-37' }),
    P({ _idx: 3, 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': AH, 'FECHA DE VISITA': '30/11/2026', 'FECHA ASIGNACION VISITA': '30/11/2026', 'DIRECCION INFRACCION': 'CL 28 # 47-05' }),
  ];
  const sem = semanaEquipo(datos, HOY, [AH, MH]);
  const todas = filasProgramadasHoja(sem);
  assert.deepEqual(todas.map(r => r.fecha + ' ' + r.inspector.split(' ')[0] + ' ' + r.tipo + ' ' + r.estado),
    ['30/11/2026 ALEJANDRO visita completada', '02/12/2026 ALEJANDRO inspeccion asignada', '02/12/2026 MAURICIO visita asignada']);
  assert.equal(todas[1].hora, '10:00');
  assert.equal(filasProgramadasHoja(sem, 2).length, 2, 'solo el miércoles');
});

test('mesHojaVisitas: semanas de lunes a viernes, lo programado contra los cupos', () => {
  const datos = [
    P({ _idx: 1, 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MH, 'FECHA ASIGNACION VISITA': '02/12/2026' }),
    P({ _idx: 2, 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': AH, 'FECHA DE VISITA': '02/12/2026', 'FECHA ASIGNACION VISITA': '02/12/2026' }),
  ];
  const m = mesHojaVisitas(datos, 2026, 11, [AH, MH], [AH, MH], 2); // diciembre de 2026 empieza en martes
  assert.equal(m[0][0].fecha, '30/11/2026');
  assert.equal(m[0][0].fuera, true);
  assert.ok(m.every(s => s.length === 5));
  const mie = m[0][2];
  assert.equal(mie.fecha, '02/12/2026');
  assert.equal(mie.total, 2);
  assert.equal(mie.hechas, 1);
  assert.deepEqual(mie.cupos, { total: 4, usados: 2, libres: 2 });
  assert.equal(mie.zona, 'C 7-8-9');
  assert.deepEqual(mie.porInspector, [{ inspector: AH, total: 1 }, { inspector: MH, total: 1 }], 'cuánto lleva cada uno');
  assert.deepEqual(m[0][3].porInspector, [], 'sin nada, nadie');
  assert.equal(m[m.length - 1][3].fecha, '31/12/2026');
});
