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
  diasSemanaHoja, faltantesAudiencia, filasHojaAudiencias, semanaHojaAudiencias, tablaHojaAudiencias, indiceHoyHojaAudiencias,
  COLUMNAS_EXCEL_AUDIENCIAS, celdasFilaExcel, pendientesExcelAudiencias, fraseHojaAudiencias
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

test('pendientesExcelAudiencias: seis por copiar y dos por apartar suman ocho, al copiar una quedan siete', () => {
  const filas = Array.from({ length: 6 }, (_, i) => ({ idCupo: 'v' + i, filaTSV: 'R' + i }));
  const cupos = [cupo({ idCupo: 'a', estado: 'POR_APARTAR' }), cupo({ idCupo: 'b', estado: 'POR_APARTAR' }),
    cupo({ reservadoEn: '05/04/2027 08:00' }), cupo({ idCupo: 'c', estado: 'LIBRE' })];
  const inicio = pendientesExcelAudiencias(filas, cupos, {}, {});
  assert.equal(inicio.total, 8);
  assert.equal(inicio.nCopiar, 6);
  assert.equal(inicio.vistaInicial, 'copiar');
  assert.deepEqual(inicio.porApartar.map(c => c.idCupo), ['a', 'b']);
  const despues = pendientesExcelAudiencias(filas, cupos, {}, { v0: { fila: 'R0' } });
  assert.equal(despues.total, 7);
  assert.deepEqual(despues.sinCopiar, filas.slice(1));
});

test('pendientesExcelAudiencias: una fila cambiada vuelve a contar sin entrar al marcado en bloque', () => {
  const fila = { idCupo: 'v', filaTSV: 'R1\t05/04/2027' };
  const pegadas = { v: { fila: fila.filaTSV } };
  assert.equal(pendientesExcelAudiencias([fila], [], pegadas, {}).total, 0);
  const editada = { ...fila, filaTSV: 'R1\t06/04/2027' };
  const cambio = pendientesExcelAudiencias([editada], [], pegadas, {});
  assert.equal(cambio.total, 1);
  assert.equal(cambio.nCopiar, 1);
  assert.equal(cambio.vistaInicial, 'copiar');
  assert.deepEqual(cambio.sinCopiar, []);
  const local = { v: { fila: editada.filaTSV } };
  assert.equal(pendientesExcelAudiencias([editada], [], pegadas, local).total, 0);
  assert.equal(pegadas.v.fila, fila.filaTSV, 'conserva la marca del servidor');
  assert.equal(pendientesExcelAudiencias([fila], [], pegadas, local).total, 1, 'también detecta cambios tras una copia local');
});

test('pendientesExcelAudiencias: al confirmar el último apartado queda Pedidas hoy como consulta', () => {
  const filas = [{ idCupo: 'v', filaTSV: 'R1' }];
  const pegadas = { v: { en: '05/04/2027 08:00' } }; // Marca antigua sin fila guardada.
  const apartado = cupo({ idCupo: 'a', estado: 'POR_APARTAR' });
  const pedida = cupo({ reservadoEn: '05/04/2027 09:00' });
  const antes = pendientesExcelAudiencias(filas, [apartado, pedida], pegadas, {});
  assert.equal(antes.total, 1);
  assert.equal(antes.vistaInicial, 'apartar');
  const despues = pendientesExcelAudiencias(filas, [{ ...apartado, estado: 'LIBRE' }, pedida], pegadas, {});
  assert.equal(despues.total, 0);
  assert.equal(despues.vistaInicial, 'pedidas');
  assert.equal(pendientesExcelAudiencias([], [], {}, {}).vistaInicial, 'pedidas');
});

test('fraseHojaAudiencias: resume el día sin repetir los pendientes ni anunciar que el Excel está al día', () => {
  assert.equal(fraseHojaAudiencias({ hoy: 4, porCopiar: 3, porApartar: 6, esAdmin: true }),
    'Hoy hay 4 audiencias.');
  assert.equal(fraseHojaAudiencias({ hoy: 1, porCopiar: 1, porApartar: 0, esAdmin: true }),
    'Hoy hay 1 audiencia.');
  assert.equal(fraseHojaAudiencias({ hoy: 0, porCopiar: 0, porApartar: 0, esAdmin: true }),
    'Hoy no hay audiencias.');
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

// La tabla completa (2026-12-02): todas las audiencias e inspecciones, de la
// más vieja a la más nueva, y el botón «Hoy». Hoy = miércoles 07/04/2027.
test('tablaHojaAudiencias: pasadas y próximas en una sola lista, de la más vieja a la más nueva', () => {
  const cupos = [
    cupo({ idCupo: 'q', fecha: '09/04/2027', hora: '2:00PM', citado: 'Luis Gómez', radicado: '20272041232' }),
    cupo({ idCupo: 'r', fecha: '06/04/2027', hora: '2:00PM', sustanciador: 'VICTOR QUIROZ', radicado: '20272041230' }),
    cupo({ idCupo: 'v', fecha: '05/04/2027' }),
    cupo({ idCupo: 's', fecha: '06/04/2027', hora: '9:00AM', radicado: '20272041231' }),
    cupo({ idCupo: 'p', fecha: '08/04/2027', citado: 'Ana Torres' })
  ];
  const t = tablaHojaAudiencias([], cupos);
  assert.deepEqual(t.map(r => r.cupo.idCupo), ['v', 's', 'r', 'p', 'q'], 'por día y, dentro del día, por hora');
  // el renglón es el mismo de filasHojaAudiencias
  const deHoy = filasHojaAudiencias([], [cupos[4]], ['08/04/2027'])[0];
  assert.deepEqual(Object.keys(t[0]).sort(), Object.keys(deHoy).sort());
});

test('tablaHojaAudiencias: también las citas anotadas a mano en visitas viejas e inspecciones', () => {
  const vieja = visita({ 'FECHA CITACION': '02/03/2027 · 9:00 a. m.' });
  const insp = visita({ RADICADO: '20272041300', 'FECHA CITACION': '', 'ESTADO VISITA': 'ASIGNADO',
    DILIGENCIA: 'Inspección al lugar', 'FECHA ASIGNACION VISITA': '08/04/2027', HORA_PROGRAMADA: '9:00AM' });
  const t = tablaHojaAudiencias([vieja, insp], [cupo({ idCupo: 'p', fecha: '07/04/2027' })]);
  assert.deepEqual(t.map(r => r.fecha + ' ' + r.tipo), ['02/03/2027 cita', '07/04/2027 cita', '08/04/2027 inspeccion']);
  assert.equal(t[2].fila, insp);
});

test('tablaHojaAudiencias: la búsqueda y el filtro de sustanciador alcanzan lo pasado', () => {
  const cupos = [
    cupo({ idCupo: 'v', fecha: '05/04/2027' }), // Carlos Ramírez, de Patricia
    cupo({ idCupo: 'r', fecha: '06/04/2027', sustanciador: 'VICTOR QUIROZ', citado: 'Pedro Ruiz', radicado: '20272041230' }),
    cupo({ idCupo: 'p', fecha: '08/04/2027', citado: 'Ana Torres' })
  ];
  assert.deepEqual(tablaHojaAudiencias([], cupos, { q: 'Ramirez' }).map(r => r.cupo.idCupo), ['v']);
  assert.deepEqual(tablaHojaAudiencias([], cupos, { sustanciador: 'PATRICIA LOPEZ' }).map(r => r.cupo.idCupo), ['v', 'p']);
});

test('hoja Audiencias: con un sustanciador elegido no salen las inspecciones al lugar', () => {
  const insp = visita({ RADICADO: '20272041300', 'FECHA CITACION': '', 'ESTADO VISITA': 'ASIGNADO',
    DILIGENCIA: 'Inspección al lugar', 'FECHA ASIGNACION VISITA': '08/04/2027', HORA_PROGRAMADA: '9:00AM' });
  const cupos = [cupo({ idCupo: 'p', fecha: '07/04/2027' })];
  assert.deepEqual(tablaHojaAudiencias([insp], cupos).map(r => r.tipo), ['cita', 'inspeccion'], 'en «Todos» sí');
  assert.deepEqual(tablaHojaAudiencias([insp], cupos, { sustanciador: 'PATRICIA LOPEZ' }).map(r => r.tipo), ['cita']);
  assert.deepEqual(tablaHojaAudiencias([insp], cupos, { soloInspecciones: true }).map(r => r.tipo), ['inspeccion']);
  assert.deepEqual(filasHojaAudiencias([insp], cupos, SEMANA, { sustanciador: 'PATRICIA LOPEZ' }).map(r => r.tipo), ['cita'], 'ni en la Semana ni en el Mes');
  assert.deepEqual(filasHojaAudiencias([insp], cupos, SEMANA).map(r => r.tipo), ['cita', 'inspeccion']);
});

test('hoja Audiencias: «Inspecciones al lugar» también filtra la Semana y el Mes', () => {
  const { mesHojaAudiencias } = require('../utils.js');
  const insp = visita({ RADICADO: '20272041300', 'FECHA CITACION': '', 'ESTADO VISITA': 'ASIGNADO',
    DILIGENCIA: 'Inspección al lugar', 'FECHA ASIGNACION VISITA': '08/04/2027', HORA_PROGRAMADA: '9:00AM' });
  const cupos = [cupo({ idCupo: 'p', fecha: '07/04/2027' }), cupo({ idCupo: 'l', fecha: '07/04/2027', hora: '2:00PM', estado: 'LIBRE', radicado: '' })];
  assert.deepEqual(filasHojaAudiencias([insp], cupos, SEMANA, { soloInspecciones: true, conCupos: true }).map(r => r.tipo), ['inspeccion'],
    'sin citas ni cupos');
  const s = semanaHojaAudiencias([insp], cupos, SEMANA, { soloInspecciones: true });
  assert.deepEqual(s.dias.map(d => d.citas + '/' + d.inspecciones + '/' + d.libres), ['0/0/0', '0/0/0', '0/0/0', '0/1/0', '0/0/0']);
  const dias = mesHojaAudiencias([insp], cupos, 2027, 3, { soloInspecciones: true }).reduce((a, x) => a.concat(x), []);
  const mie = dias.find(d => d.fecha === '07/04/2027'), jue = dias.find(d => d.fecha === '08/04/2027');
  assert.equal(mie.citas + mie.libres, 0);
  assert.equal(jue.inspecciones, 1);
  assert.deepEqual(jue.items.map(r => r.tipo), ['inspeccion'], 'los renglones de la celda siguen el filtro');
  // Sin filtro: citas e inspecciones del día en su orden, sin los cupos libres.
  const todos = mesHojaAudiencias([insp], cupos, 2027, 3).reduce((a, x) => a.concat(x), []);
  assert.deepEqual(todos.find(d => d.fecha === '07/04/2027').items.map(r => r.cupo.idCupo), ['p']);
});

test('indiceHoyHojaAudiencias: la primera fila de hoy, o la del siguiente día con algo', () => {
  const rows = [{ fecha: '05/04/2027' }, { fecha: '07/04/2027' }, { fecha: '07/04/2027' }, { fecha: '09/04/2027' }];
  assert.equal(indiceHoyHojaAudiencias(rows, '07/04/2027'), 1);
  assert.equal(indiceHoyHojaAudiencias(rows, '08/04/2027'), 3, 'hoy no hay: el siguiente día');
  assert.equal(indiceHoyHojaAudiencias(rows, '12/04/2027'), -1, 'todo es pasado');
  assert.equal(indiceHoyHojaAudiencias([], '07/04/2027'), -1);
});

test('fraseHojaAudiencias: «Hay cupos solo hasta el …», solo para el admin', () => {
  assert.equal(fraseHojaAudiencias({ hoy: 2, esAdmin: true, cuposHasta: '15/01/2027' }),
    'Hoy hay 2 audiencias. Hay cupos solo hasta el 15/01/2027: hay que apartar más en el Excel.');
  assert.equal(fraseHojaAudiencias({ hoy: 1, porCopiar: 2, esAdmin: true, cuposHasta: '15/01/2027' }),
    'Hoy hay 1 audiencia. Hay cupos solo hasta el 15/01/2027: hay que apartar más en el Excel.');
  assert.equal(fraseHojaAudiencias({ hoy: 2, esAdmin: true }), 'Hoy hay 2 audiencias.');
  // y quien no es admin no ve el aviso, aunque venga la fecha
  assert.equal(fraseHojaAudiencias({ hoy: 2, esAdmin: false, cuposHasta: '15/01/2027' }), 'Hoy hay 2 audiencias.');
});

// Tabla de Audiencias (2026-12-03): nombres sin MAYÚSCULAS y la clave de la observación.
const { nombrePropio, idObservacionHoja } = require('../utils.js');

test('nombrePropio: mismo formato, siglas intactas, partículas en minúscula', () => {
  assert.equal(nombrePropio('LUIRIS DE ORO'), 'Luiris de Oro');
  assert.equal(nombrePropio('Inspeccion De Control Urbano'), 'Inspeccion de Control Urbano');
  assert.equal(nombrePropio('Sociedad S&A S.A.S'), 'Sociedad S&A S.A.S');
  assert.equal(nombrePropio('JUNTA DE ACCIÓN COMUNAL BARRIO 9'), 'Junta de Acción Comunal Barrio 9');
  assert.equal(nombrePropio('DE LA CRUZ PEREZ'), 'De la Cruz Perez');
  assert.equal(nombrePropio('  '), '');
});

test('idObservacionHoja: cupo + caso; cita a mano e inspección por visita y fecha', () => {
  const fila = { RADICADO: '20261000010', ID_VISITA: 'V-10' };
  assert.equal(idObservacionHoja({ tipo: 'cita', fecha: '07/04/2027', cupo: { idCupo: '07/04/2027-0900-PATRICIA' } }, fila),
    'cupo:07/04/2027-0900-PATRICIA:20261000010');
  assert.equal(idObservacionHoja({ tipo: 'cita', fecha: '07/04/2027', cupo: null, caso: {} }, fila), 'cita:V-10:07/04/2027');
  assert.equal(idObservacionHoja({ tipo: 'inspeccion', fecha: '08/04/2027', fila: fila, caso: {} }, fila), 'insp:V-10:08/04/2027');
  assert.equal(idObservacionHoja({ tipo: 'cita', fecha: '07/04/2027', caso: {} }, null), '');
});
