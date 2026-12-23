// ═══════════════════════════════════════════════════════════════
// tests/audiencias-pantalla.test.js — lógica de la pestaña
// «Audiencias» (TASK 3a, 2026-10-20). utils.js → agrupar por día y por
// sustanciador, próximo día con audiencias, filtro de «Lista» y fila TSV.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normNombreAudiencias, horaAudienciasMin, horaBonitaAudiencias,
  filtrarListaAudiencias,
  normOrdenAudiencias, mismoCasoAudiencias, opcionesPedirCita, audienciaAMano, HORAS_AUDIENCIA_MANO, diaParaAgendarAudiencia, casosAgendaHoyAudiencias,
  sugerirCasosAudiencias, citaVigenteDelCaso, pedidasHoyAudiencias, esErrorSinRed,
} = require('../utils.js');

// Cita de prueba con la forma de agendaAudiencias.
function cita(extra) {
  return Object.assign({
    idCupo: '20270405-0900-PATRICIA', fecha: '05/04/2027', dia: 'lunes', hora: '9:00AM',
    sustanciador: 'PATRICIA LÓPEZ', estado: 'RESERVADO', radicado: '20272041228',
    expediente: '2201', citado: 'Carlos Ramírez', documentoCitado: '',
    reservadoPor: 'Alejandro Hernandez', enviadoExcel: '', visitaCompletada: true,
    direccion: 'CL 50 # 32-10'
  }, extra);
}

test('normNombreAudiencias: mayúsculas sin tildes', () => {
  assert.equal(normNombreAudiencias('Juanse Pinzón'), 'JUANSE PINZON');
  assert.equal(normNombreAudiencias(' JUANSE PINZON '), 'JUANSE PINZON');
  assert.equal(normNombreAudiencias(''), '');
  assert.equal(normNombreAudiencias(null), '');
});

test('horaAudienciasMin y horaBonitaAudiencias: AM/PM y 24h', () => {
  assert.equal(horaAudienciasMin('9:00AM'), 540);
  assert.equal(horaAudienciasMin('2:00 PM'), 840);
  assert.equal(horaAudienciasMin('2:00PM'), 840);
  assert.equal(horaAudienciasMin('14:00'), 840);
  assert.equal(horaAudienciasMin('12:00PM'), 720);
  assert.ok(horaAudienciasMin('') >= 24 * 60); // ilegible al final
  assert.equal(horaBonitaAudiencias('9:00AM'), '9:00 a. m.');
  assert.equal(horaBonitaAudiencias('2:00PM'), '2:00 p. m.');
  assert.equal(horaBonitaAudiencias('12:00PM'), '12:00 p. m.');
});

test('filtrarListaAudiencias: solo citas, de hoy en adelante, búsqueda y estado', () => {
  const cupos = [
    cita({}), // 05/04, pasar
    cita({ idCupo: 'a2', fecha: '10/03/2027', radicado: '20272125870', expediente: '2312',
      citado: 'Diana Restrepo', visitaCompletada: false }),
    cita({ idCupo: 'a3', fecha: '12/04/2027', radicado: '20272146102', expediente: '2345',
      citado: 'Jorge Berrío', documentoCitado: '5566778', reservadoPor: 'Mauricio Herrera' }),
    { idCupo: 'a4', fecha: '05/04/2027', estado: 'LIBRE', sustanciador: 'VICTOR QUIROZ' }, // libre, fuera
  ];
  const hoy = '05/04/2027';
  // Por defecto: de hoy en adelante (la del 10/03 queda fuera), sin las libres.
  assert.deepEqual(filtrarListaAudiencias(cupos, { hoy }).map(c => c.idCupo), ['20270405-0900-PATRICIA', 'a3']);
  // Incluir pasadas la devuelve.
  assert.ok(filtrarListaAudiencias(cupos, { hoy, incluirPasadas: true })
    .some(c => c.idCupo === 'a2'));
  // Búsqueda por nombre, radicado, expediente y documento.
  const q = (t) => filtrarListaAudiencias(cupos, { hoy, incluirPasadas: true, q: t }).map(c => c.idCupo);
  assert.deepEqual(q('jorge'), ['a3']);
  assert.deepEqual(q('20272041228'), ['20270405-0900-PATRICIA']);
  assert.deepEqual(q('2201'), ['20270405-0900-PATRICIA']);
  assert.deepEqual(q('5566778'), ['a3']);
  assert.deepEqual(q('nada-que-calcule'), []);
  // «Mis citas» del inspector: solo las que reservó él.
  assert.deepEqual(
    filtrarListaAudiencias(cupos, { hoy, deQuien: 'MAURICIO HERRERA' }).map(c => c.idCupo), ['a3']);
});

// ── Pedir cita (TASK 3b) ──

test('normOrdenAudiencias y mismoCasoAudiencias: por radicado o por orden', () => {
  assert.equal(normOrdenAudiencias('2026-09-015'), '2026-9-15');
  assert.equal(normOrdenAudiencias('N/A'), '');
  assert.equal(mismoCasoAudiencias(cita({ radicado: '', ordenPolicia: '2026-09-386' }),
    { radicado: '', ordenPolicia: '2026-9-386' }), true);
  assert.equal(mismoCasoAudiencias(cita({}), { radicado: '20272041228' }), true);
  assert.equal(mismoCasoAudiencias(cita({}), { radicado: '20272041229' }), false);
});

test('opcionesPedirCita: los 5 primeros cupos, también los de la misma hora', () => {
  const cupos = [
    cita({ idCupo: 'v', estado: 'LIBRE', sustanciador: 'VICTOR' }),
    cita({ idCupo: 'j', estado: 'LIBRE', sustanciador: 'JUANSE' }),       // misma fecha y hora
    cita({ idCupo: 't', estado: 'LIBRE', hora: '2:00PM' }),
    cita({ idCupo: 'm1', estado: 'LIBRE', fecha: '06/04/2027' }),
    cita({ idCupo: 'm2', estado: 'LIBRE', fecha: '06/04/2027', hora: '2:00PM' }),
    cita({ idCupo: 'x1', estado: 'LIBRE', fecha: '07/04/2027' }),
    cita({ idCupo: 'x2', estado: 'LIBRE', fecha: '12/04/2027' }),
  ];
  assert.deepEqual(opcionesPedirCita(cupos, 5).map(c => c.idCupo), ['v', 'j', 't', 'm1', 'm2']);
});

test('casosAgendaHoyAudiencias: asignadas o iniciadas del inspector con fecha de hoy', () => {
  const hoy = new Date(2027, 3, 5);
  const filas = [
    { 'RADICADO': '20272041228', 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': 'ALEJANDRO',
      'FECHA ASIGNACION VISITA': '05/04/2027', 'DIRECCION INFRACCION': 'CL 50 # 32-10', 'BARRIO/VEREDA': 'NIQUÍA' },
    { 'RADICADO': '20272041229', 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': 'MAURICIO',
      'FECHA ASIGNACION VISITA': '05/04/2027' },
    { 'RADICADO': '20272041230', 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': 'ALEJANDRO',
      'FECHA ASIGNACION VISITA': '06/04/2027' },
    { 'RADICADO': 'OFICIO-2027-09-012', 'ESTADO VISITA': 'INICIADO', 'VISITADOR(ES)': 'ALEJANDRO',
      'FECHA DE VISITA': '05/04/2027', 'N° ORDEN DE POLICIA': '2027-09-012' },
    { 'RADICADO': '20272041231', 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': 'ALEJANDRO',
      'FECHA DE VISITA': '05/04/2027' },
  ];
  const r = casosAgendaHoyAudiencias(filas, 'ALEJANDRO', hoy);
  assert.deepEqual(r.map(c => c.radicado), ['20272041228', 'OFICIO-2027-09-012']);
  assert.equal(r[0].direccion, 'CL 50 # 32-10');
  assert.equal(r[1].ordenPolicia, '2027-09-012');
});

test('sugerirCasosAudiencias: por radicado o por orden sin ceros', () => {
  const filas = [
    { 'RADICADO': '20272041228' }, { 'RADICADO': '20272041228' }, // hermanas: una sola
    { 'RADICADO': 'OFICIO-2026-09-386', 'N° ORDEN DE POLICIA': '2026-09-386' },
  ];
  assert.deepEqual(sugerirCasosAudiencias(filas, '204122').map(c => c.radicado), ['20272041228']);
  assert.deepEqual(sugerirCasosAudiencias(filas, '2026-9-386').map(c => c.ordenPolicia), ['2026-09-386']);
  assert.deepEqual(sugerirCasosAudiencias(filas, '20'), []);
});

test('citaVigenteDelCaso y pedidasHoyAudiencias', () => {
  const cupos = [
    cita({ idCupo: 'vieja', fecha: '28/02/2027' }),
    cita({ idCupo: 'buena', reservadoEn: '01/03/2027 10:20' }),
    cita({ idCupo: 'otra', radicado: '1', reservadoEn: '01/03/2027 09:05', reservadoPor: 'Mauricio' }),
    cita({ idCupo: 'ayer', radicado: '2', reservadoEn: '28/02/2027 16:00' }),
    cita({ idCupo: 'libre', estado: 'LIBRE', reservadoEn: '' }),
  ];
  assert.equal(citaVigenteDelCaso(cupos, { radicado: '20272041228' }, '01/03/2027').idCupo, 'buena');
  assert.equal(citaVigenteDelCaso(cupos, { radicado: '99' }, '01/03/2027'), null);
  assert.deepEqual(pedidasHoyAudiencias(cupos, '01/03/2027').map(c => c.idCupo), ['buena', 'otra']);
});

// Auditoría de diseño, F30: la hoja «Pedir cita» trataba cualquier error al
// leer los cupos como «sin señal». Sin red de verdad (el fetch no llegó) sí;
// lo que el servidor respondió es un fallo del servicio y lleva «Reintentar».
test('esErrorSinRed: solo sin conexión o fetch sin red; lo que respondió el servidor, no', () => {
  assert.equal(esErrorSinRed(new TypeError('Failed to fetch')), true);
  assert.equal(esErrorSinRed(new TypeError('NetworkError when attempting to fetch resource.')), true);
  assert.equal(esErrorSinRed(new TypeError('Load failed')), true);
  // Respondió el servidor (api.js: _llamarWebhook): HTTP 5xx, página de error
  // de Google, ok:false del script, timeout tras los reintentos.
  assert.equal(esErrorSinRed(new Error('HTTP 500')), false);
  assert.equal(esErrorSinRed(new Error('HTTP 404')), false);
  assert.equal(esErrorSinRed(new Error('Respuesta no válida del servidor')), false);
  const delScript = new Error('Sin permisos para leer los cupos'); delScript.definitivo = true;
  assert.equal(esErrorSinRed(delScript), false);
  assert.equal(esErrorSinRed(new Error('Tiempo de espera agotado (timeout)')), false);
  assert.equal(esErrorSinRed(null), false);
});

test('opcionesPedirCita: desde la fecha del servidor y nunca un viernes', () => {
  const cupos = ['28/04/2027', '03/05/2027', '06/05/2027', '07/05/2027', '10/05/2027']
    .map(f => cita({ idCupo: f, estado: 'LIBRE', fecha: f }));
  assert.deepEqual(opcionesPedirCita(cupos, 5, '01/05/2027').map(c => c.idCupo), ['03/05/2027', '06/05/2027', '10/05/2027']);
  assert.deepEqual(opcionesPedirCita(cupos, 5, '').map(c => c.idCupo), ['28/04/2027', '03/05/2027', '06/05/2027', '10/05/2027']);
});

test('diaParaAgendarAudiencia: hábil, con 3 días de anticipación, y con cupo si no se pone a mano', () => {
  const hoy = new Date(2026, 11, 23);
  const cupos = [{ fecha: '08/04/2027', estado: 'LIBRE' }, { fecha: '06/04/2027', estado: 'RESERVADO' }];
  assert.equal(diaParaAgendarAudiencia('08/04/2027', cupos, false, hoy), true);
  assert.equal(diaParaAgendarAudiencia('06/04/2027', cupos, false, hoy), false);   // sin cupo libre
  assert.equal(diaParaAgendarAudiencia('06/04/2027', cupos, true, hoy), true);     // a mano
  assert.equal(diaParaAgendarAudiencia('28/12/2026', cupos, true, hoy), false);    // 2 días hábiles
  assert.equal(diaParaAgendarAudiencia('29/12/2026', cupos, true, hoy), true);
  assert.equal(diaParaAgendarAudiencia('25/03/2027', cupos, true, hoy), false);    // Jueves Santo
  assert.equal(diaParaAgendarAudiencia('22/12/2026', cupos, true, hoy), false);
  assert.equal(diaParaAgendarAudiencia('24/12/2027', cupos, true, hoy), false);    // más de un año
});

test('audienciaAMano: un viernes sí; festivo, fin de semana, hora rara o cruce no', () => {
  const s = 'Juanse Pinzon';
  assert.deepEqual(audienciaAMano('2027-05-14', '09:30', s, []).cupo,
    { manual: true, fecha: '14/05/2027', hora: '9:30AM', sustanciador: s });
  assert.equal(audienciaAMano('2027-05-14', '14:00', s, []).cupo.hora, '2:00PM');
  assert.equal(audienciaAMano('2027-05-15', '09:00', s, []).noHabil, true);
  assert.equal(audienciaAMano('2027-03-25', '09:00', s, []).noHabil, true);   // Jueves Santo
  assert.match(audienciaAMano('2027-05-14', '21:00', s, []).falta, /entre las 7/);
  assert.match(audienciaAMano('2027-05-14', '16:30', s, []).falta, /4:00 p. m./);
  assert.match(audienciaAMano('2027-05-14', '09:15', s, []).falta, /Elige una hora/);
  assert.equal(HORAS_AUDIENCIA_MANO.length, 19);
  assert.equal(HORAS_AUDIENCIA_MANO[0], '07:00');
  assert.equal(HORAS_AUDIENCIA_MANO[18], '16:00');
  assert.ok(HORAS_AUDIENCIA_MANO.every(h => audienciaAMano('2027-05-14', h, s, []).cupo));
  assert.match(audienciaAMano('2027-05-14', '09:00', '', []).falta, /sustanciador/);
  const agenda = [cita({ fecha: '14/05/2027', hora: '9:00AM', sustanciador: 'JUANSE PINZÓN' })];
  assert.match(audienciaAMano('2027-05-14', '09:00', s, agenda).falta, /ya tiene una audiencia/);
  assert.ok(audienciaAMano('2027-05-14', '09:00', 'Patricia Lopez', agenda).cupo);
});
