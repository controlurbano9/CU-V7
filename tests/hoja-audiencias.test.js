// ═══════════════════════════════════════════════════════════════
// tests/hoja-audiencias.test.js — Programación · hoja Audiencias
// (propuesta D «La hoja», 2026-12-01): renglones de la tabla, la semana
// como cuadrícula, qué le falta a una visita para su audiencia, las
// columnas del Excel y la frase de arriba.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  diasSemanaHoja, faltantesAudiencia, filasHojaAudiencias, semanaHojaAudiencias, todasHojaAudiencias,
  COLUMNAS_EXCEL_AUDIENCIAS, celdasFilaExcel, fraseHojaAudiencias
} = require('../utils.js');

function cupo(extra) {
  return Object.assign({
    idCupo: '05/04/2027-0900-PATRICIA', fecha: '05/04/2027', hora: '9:00AM',
    sustanciador: 'PATRICIA LOPEZ', estado: 'RESERVADO', radicado: '20272041228',
    citado: 'Carlos Ramírez', reservadoPor: 'MAURICIO HERRERA', direccion: 'CR 48 # 63-21'
  }, extra);
}
function visita(extra) {
  return Object.assign({
    RADICADO: '20272041299', 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': 'ALEJANDRO HERNANDEZ',
    'DIRECCION INFRACCION': 'CL 50 # 32-10', 'BARRIO/VEREDA': 'Niquía',
    'FECHA CITACION': '08/04/2027 · 10:30 a. m.'
  }, extra);
}
const SEMANA = ['05/04/2027', '06/04/2027', '07/04/2027', '08/04/2027', '09/04/2027'];

test('diasSemanaHoja: los cinco días hábiles desde el lunes', () => {
  assert.deepEqual(diasSemanaHoja(new Date(2027, 3, 5)), SEMANA);
  assert.deepEqual(diasSemanaHoja('05/04/2027'), SEMANA);
  assert.deepEqual(diasSemanaHoja(''), []);
});

test('faltantesAudiencia: con acta o con informe basta', () => {
  assert.deepEqual(faltantesAudiencia(null), []);
  assert.deepEqual(faltantesAudiencia({}), ['acta o informe']);
  assert.deepEqual(faltantesAudiencia({ LINK_PDF_ACTA: 'x' }), []);
  assert.deepEqual(faltantesAudiencia({ LINK_XLSX_ACTA: 'x' }), []);
  assert.deepEqual(faltantesAudiencia({ LINK_DOCX_INFORME: 'x' }), []);
});

test('faltantesAudiencia: la orden escaneada solo si hay N° de orden real', () => {
  assert.deepEqual(faltantesAudiencia({ LINK_PDF_ACTA: 'x', 'N° ORDEN DE POLICIA': '2027-09-015' }), ['orden escaneada']);
  assert.deepEqual(faltantesAudiencia({ LINK_PDF_ACTA: 'x', 'N° ORDEN DE POLICIA': '2027-09-015', LINK_ORDEN_POLICIA: 'y' }), []);
  assert.deepEqual(faltantesAudiencia({ LINK_PDF_ACTA: 'x', 'N° ORDEN DE POLICIA': 'N/A' }), []);
});

test('filasHojaAudiencias: citas del bloque y a mano de la semana, en orden', () => {
  const cupos = [
    cupo({ idCupo: 'a', fecha: '06/04/2027', hora: '2:00PM', sustanciador: 'VICTOR QUIROZ' }),
    cupo({ idCupo: 'b' }),
    cupo({ idCupo: 'c', fecha: '12/04/2027' }) // otra semana
  ];
  const rows = filasHojaAudiencias([visita()], cupos, SEMANA);
  assert.deepEqual(rows.map(r => r.fecha + ' ' + r.tipo), ['05/04/2027 cita', '06/04/2027 cita', '08/04/2027 cita']);
  assert.equal(rows[0].cupo.idCupo, 'b');
  assert.equal(rows[2].cupo, null);
  assert.ok(rows[2].fila, 'la cita a mano trae su fila');
});

test('filasHojaAudiencias: «Mías» filtra por sustanciador', () => {
  const cupos = [cupo({ idCupo: 'a' }), cupo({ idCupo: 'b', sustanciador: 'VICTOR QUIROZ', radicado: '20272041230' })];
  const rows = filasHojaAudiencias([], cupos, SEMANA, { sustanciador: 'PATRICIA LOPEZ' });
  assert.deepEqual(rows.map(r => r.cupo.idCupo), ['a']);
});

test('filasHojaAudiencias: con cupos suma libres, bloqueados y por apartar; soloLibres deja los libres', () => {
  const cupos = [
    cupo({ idCupo: 'r' }),
    cupo({ idCupo: 'l', estado: 'LIBRE', citado: '', radicado: '' }),
    cupo({ idCupo: 'x', estado: 'BLOQUEADO', motivoBloqueo: 'Comisión de servicio', hora: '2:00PM' }),
    cupo({ idCupo: 'p', estado: 'POR_APARTAR', fecha: '07/04/2027' })
  ];
  const todas = filasHojaAudiencias([], cupos, SEMANA, { conCupos: true });
  assert.deepEqual(todas.map(r => r.tipo), ['cita', 'libre', 'bloqueado', 'apartar']);
  assert.equal(todas[2].nota, 'Comisión de servicio');
  const libres = filasHojaAudiencias([], cupos, SEMANA, { soloLibres: true });
  assert.deepEqual(libres.map(r => r.cupo.idCupo), ['l']);
});

test('semanaHojaAudiencias: cuadrícula por hora; las 10:30 caen en las 10; días del despacho', () => {
  const cupos = [cupo({ idCupo: 'b' }), cupo({ idCupo: 'l', estado: 'LIBRE', hora: '2:00PM', citado: '', radicado: '' })];
  const s = semanaHojaAudiencias([visita()], cupos, SEMANA);
  assert.deepEqual(s.horas, [9, 10, 14]);
  const lun = s.dias[0], jue = s.dias[3];
  assert.equal(lun.celdas[9].length, 1);
  assert.equal(lun.celdas[14][0].tipo, 'libre');
  assert.equal(lun.citas, 1);
  assert.equal(lun.libres, 1);
  assert.equal(lun.delDespacho, false);
  assert.equal(jue.delDespacho, true);
  assert.equal(jue.celdas[10].length, 1, 'la cita a mano del jueves sale en la fila de las 10');
});

test('celdasFilaExcel: las diez columnas del Excel, en orden', () => {
  assert.equal(COLUMNAS_EXCEL_AUDIENCIAS.length, 10);
  assert.equal(COLUMNAS_EXCEL_AUDIENCIAS[3], 'Presunto infractor');
  const c = celdasFilaExcel('20272041228\t03/08/2026\tAnónimo\tCarlos - C.C. 1\tCL 50 - Niquía\t05/04/2027\t9:00AM\tPATRICIA LOPEZ\tNUEVO\t');
  assert.equal(c.length, 10);
  assert.equal(c[8], 'NUEVO');
  assert.deepEqual(celdasFilaExcel('a\tb'), ['a', 'b', '', '', '', '', '', '', '', '']);
});

test('fraseHojaAudiencias: el día y lo que falta en el Excel, en singular o plural', () => {
  assert.equal(fraseHojaAudiencias({ hoy: 4, porCopiar: 3, porApartar: 6, esAdmin: true }),
    'Hoy hay 4 audiencias. Para el Excel: 3 citaciones por copiar y 6 cupos por apartar.');
  assert.equal(fraseHojaAudiencias({ hoy: 1, porCopiar: 1, porApartar: 0, esAdmin: true }),
    'Hoy hay 1 audiencia. Para el Excel: 1 citación por copiar.');
  assert.equal(fraseHojaAudiencias({ hoy: 0, porCopiar: 0, porApartar: 0, esAdmin: true }),
    'Hoy no hay audiencias. El Excel está al día.');
  assert.equal(fraseHojaAudiencias({ hoy: 3, mias: true, porCopiar: 5, esAdmin: false }), 'Hoy tienes 3 audiencias.');
});

test('mesHojaAudiencias: semanas de lunes a viernes, resumen por día y días de otros meses apagados', () => {
  const { mesHojaAudiencias } = require('../utils.js');
  const cupos = [
    cupo({ idCupo: 'a' }), // lun 05/04
    cupo({ idCupo: 'b', sustanciador: 'VICTOR QUIROZ', radicado: '20272041230' }),
    cupo({ idCupo: 'l', estado: 'LIBRE', hora: '2:00PM', citado: '', radicado: '' }),
    cupo({ idCupo: 'x', estado: 'BLOQUEADO', fecha: '06/04/2027' })
  ];
  const m = mesHojaAudiencias([visita()], cupos, 2027, 3); // abril de 2027 empieza en jueves
  assert.equal(m[0][0].fecha, '29/03/2027');
  assert.equal(m[0][0].fuera, true);
  assert.equal(m[0][3].fecha, '01/04/2027');
  assert.equal(m[0][3].fuera, false);
  assert.ok(m.every(s => s.length === 5));
  const lun5 = m[1][0];
  assert.equal(lun5.fecha, '05/04/2027');
  assert.equal(lun5.citas, 2);
  assert.equal(lun5.libres, 1);
  assert.deepEqual(lun5.porSus, { 'PATRICIA LOPEZ': 1, 'VICTOR QUIROZ': 1 });
  assert.equal(m[1][1].bloqueados, 1);
  assert.equal(m[1][3].delDespacho, true);
  assert.equal(m[4][0].fecha, '26/04/2027');
  assert.equal(m[4][0].sinCupos, true, 'lunes sin cupos cargados');
  assert.equal(m[4][0].delDespacho, false, 'un lunes no es del despacho');
  assert.equal(m[1][3].citas, 1, 'la cita a mano del jueves cuenta');
  assert.equal(m[m.length - 1][4].fecha, '30/04/2027');
});

test('festivos entre semana: ni «del despacho» ni «sin cupos cargados»', () => {
  const { mesHojaAudiencias, semanaHojaAudiencias, diasSemanaHoja } = require('../utils.js');
  const mes = mesHojaAudiencias([], [], 2026, 11);
  const dia = f => mes.flat().find(d => d.fecha === f);
  assert.equal(dia('08/12/2026').festivo, true, 'Inmaculada Concepción');
  assert.equal(dia('25/12/2026').festivo, true, 'Navidad, viernes');
  assert.equal(dia('09/12/2026').festivo, false);
  const sem = semanaHojaAudiencias([], [], diasSemanaHoja(new Date(2026, 11, 7)));
  assert.equal(sem.dias.find(d => d.fecha === '08/12/2026').festivo, true);
});

// «Todas» (H5): de hoy en adelante arriba, las pasadas de la Lista vieja
// debajo. Hoy = miércoles 07/04/2027 (SEMANA empieza el lunes 05/04).
test('todasHojaAudiencias: próximas ascendentes y pasadas de la más reciente a la más vieja', () => {
  const cupos = [
    cupo({ idCupo: 'v', fecha: '05/04/2027' }),                                          // pasada vieja
    cupo({ idCupo: 's', fecha: '06/04/2027', hora: '9:00AM', radicado: '20272041231' }), // pasada reciente
    cupo({ idCupo: 'r', fecha: '06/04/2027', hora: '2:00PM', sustanciador: 'VICTOR QUIROZ', radicado: '20272041230' }),
    cupo({ idCupo: 'p', fecha: '08/04/2027', citado: 'Ana Torres' }),
    cupo({ idCupo: 'q', fecha: '09/04/2027', hora: '2:00PM', citado: 'Luis Gómez', radicado: '20272041232' })
  ];
  const t = todasHojaAudiencias([], cupos, '07/04/2027');
  assert.deepEqual(t.proximas.map(r => r.fecha + ' ' + r.tipo), ['08/04/2027 cita', '09/04/2027 cita']);
  assert.deepEqual(t.pasadas.map(r => r.cupo.idCupo), ['s', 'r', 'v'], 'reciente primero; dentro del día, por hora');
  // el renglón de una pasada tiene la misma forma que el de filasHojaAudiencias
  const deHoy = filasHojaAudiencias([], [cupos[3]], ['08/04/2027'])[0];
  assert.deepEqual(Object.keys(t.pasadas[0]).sort(), Object.keys(deHoy).sort());
  assert.equal(t.pasadas[0].tipo, 'cita');
  assert.equal(t.pasadas[0].fila, null, 'TablaHojaAU la busca con _prFilaDe');
  assert.equal(t.pasadas[0].citado, 'Carlos Ramírez');
});

test('todasHojaAudiencias: la búsqueda alcanza una cita pasada', () => {
  const cupos = [
    cupo({ idCupo: 'v', fecha: '05/04/2027' }), // pasada: Carlos Ramírez
    cupo({ idCupo: 'p', fecha: '08/04/2027', citado: 'Ana Torres' })
  ];
  const t = todasHojaAudiencias([], cupos, '07/04/2027', { q: 'Ramirez' });
  assert.deepEqual(t.proximas, []);
  assert.deepEqual(t.pasadas.map(r => r.cupo.idCupo), ['v']);
});

test('todasHojaAudiencias: el filtro de sustanciador se aplica a las dos partes', () => {
  const cupos = [
    cupo({ idCupo: 'v', fecha: '05/04/2027' }), // pasada de Patricia
    cupo({ idCupo: 'r', fecha: '06/04/2027', sustanciador: 'VICTOR QUIROZ', radicado: '20272041230' }),
    cupo({ idCupo: 'p', fecha: '08/04/2027' }), // próxima de Patricia
    cupo({ idCupo: 'q', fecha: '09/04/2027', hora: '2:00PM', sustanciador: 'VICTOR QUIROZ', radicado: '20272041231' })
  ];
  const t = todasHojaAudiencias([], cupos, '07/04/2027', { sustanciador: 'PATRICIA LOPEZ' });
  assert.deepEqual(t.proximas.map(r => r.cupo.idCupo), ['p']);
  assert.deepEqual(t.pasadas.map(r => r.cupo.idCupo), ['v']);
});

test('todasHojaAudiencias: una inspección al lugar de mañana sale en próximas', () => {
  const insp = visita({ 'FECHA CITACION': '', DILIGENCIA: 'Inspección al lugar',
    'FECHA ASIGNACION VISITA': '08/04/2027', HORA_PROGRAMADA: '9:00AM' });
  const t = todasHojaAudiencias([insp], [], '07/04/2027');
  const fila = t.proximas.find(r => r.tipo === 'inspeccion');
  assert.ok(fila, 'la inspección sale en próximas');
  assert.equal(fila.fecha, '08/04/2027');
  assert.equal(fila.hora, '9:00AM');
  assert.equal(fila.fila, insp);
  assert.deepEqual(t.pasadas, []);
});

test('fraseHojaAudiencias: «Hay cupos solo hasta el …», solo para el admin', () => {
  assert.equal(fraseHojaAudiencias({ hoy: 2, esAdmin: true, cuposHasta: '15/01/2027' }),
    'Hoy hay 2 audiencias. El Excel está al día. Hay cupos solo hasta el 15/01/2027: hay que apartar más en el Excel.');
  assert.equal(fraseHojaAudiencias({ hoy: 1, porCopiar: 2, esAdmin: true, cuposHasta: '15/01/2027' }),
    'Hoy hay 1 audiencia. Para el Excel: 2 citaciones por copiar. Hay cupos solo hasta el 15/01/2027: hay que apartar más en el Excel.');
  // sin cuposHasta la frase queda igual que hoy
  assert.equal(fraseHojaAudiencias({ hoy: 2, esAdmin: true }), 'Hoy hay 2 audiencias. El Excel está al día.');
  // y quien no es admin no ve el aviso, aunque venga la fecha
  assert.equal(fraseHojaAudiencias({ hoy: 2, esAdmin: false, cuposHasta: '15/01/2027' }), 'Hoy hay 2 audiencias.');
});
