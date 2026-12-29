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
  normOrdenAudiencias, mismoCasoAudiencias, opcionesPedirCita, audienciaAMano, HORAS_AUDIENCIA_MANO, reglaDiaAudiencia, pocosDiasParaCitar, casosAgendaHoyAudiencias,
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

test('reglaDiaAudiencia: el gestor desde mañana, sin cupo; los demás con 3 días hábiles y cupo libre', () => {
  const hoy = new Date(2026, 11, 28);   // lunes
  const cupos = [{ fecha: '30/12/2026', estado: 'LIBRE' }, { fecha: '04/01/2027', estado: 'LIBRE' }, { fecha: '05/01/2027', estado: 'RESERVADO' }];
  const g = (f, o) => reglaDiaAudiencia(f, { gestor: true, cupos, hoy, ...o });
  const n = f => reglaDiaAudiencia(f, { cupos, reservables: cupos.filter(c => c.estado === 'LIBRE'), hoy });
  assert.deepEqual(g('30/12/2026'), { puede: true, motivo: '', primera: '30/12/2026' });
  assert.deepEqual(g('24/12/2026'), { puede: false, motivo: 'Ya pasó.', primera: '29/12/2026' });
  assert.deepEqual(g('28/12/2026'), { puede: false, motivo: 'Se agenda desde mañana.', primera: '29/12/2026' });
  assert.deepEqual(g('01/01/2027'), { puede: false, motivo: 'No es día hábil.', primera: '04/01/2027' });
  assert.equal(g('29/12/2027').primera, '');            // más de un año
  assert.equal(n('30/12/2026').puede, false);           // hay cupo, pero son 2 días hábiles
  assert.deepEqual(n('30/12/2026'), { puede: false, motivo: 'Se necesitan 3 días hábiles de anticipación.', primera: '04/01/2027' });
  assert.equal(n('04/01/2027').puede, true);
  assert.deepEqual(n('05/01/2027'), { puede: false, motivo: 'Sin cupos libres.', primera: '' });
});

test('reglaDiaAudiencia: un día con solo cupos apartados por otros no se ofrece', () => {
  const hoy = new Date(2026, 11, 28);
  // La agenda muestra como libres los apartados; `reservables` es lo que el servidor deja reservar.
  const cupos = [{ fecha: '05/01/2027', estado: 'LIBRE' }, { fecha: '06/01/2027', estado: 'LIBRE' }];
  const r = (f, o) => reglaDiaAudiencia(f, { cupos, hoy, reservables: [{ fecha: '06/01/2027' }], ...o });
  assert.deepEqual(r('05/01/2027'), { puede: false, motivo: 'Los cupos de este día están apartados.', primera: '06/01/2027' });
  assert.equal(r('06/01/2027').puede, true);
  assert.equal(r('07/01/2027').motivo, 'Sin cupos libres.');
  assert.equal(r('05/01/2027', { reservables: [] }).primera, '');
  // La agenda de quien solo ve lo suyo no trae cupos libres: manda la lista del servidor.
  assert.equal(r('06/01/2027', { cupos: [] }).puede, true);
  // Sin cargar todavía: ni ofrece ni inventa una causa. Al gestor no le hace falta.
  assert.deepEqual(r('06/01/2027', { reservables: null }), { puede: false, motivo: '', primera: '' });
  assert.equal(r('05/01/2027', { reservables: null, gestor: true }).puede, true);
});

test('reglaDiaAudiencia y audienciaAMano: los días marcados sin audiencias', () => {
  const hoy = new Date(2026, 11, 28), S = ['JUANSE PINZÓN', 'VICTOR QUIROZ'];
  const nov = (sustanciador, franja, x) => ({ desde: '30/12/2026', hasta: '30/12/2026', sustanciador, franja, ...x });
  const r = novedades => reglaDiaAudiencia('30/12/2026', { gestor: true, novedades, sustanciadores: S, hoy });
  assert.deepEqual(r([nov('TODOS', 'DIA')]), { puede: false, motivo: 'Día marcado sin audiencias.', primera: '31/12/2026' });
  assert.equal(r([nov('TODOS', 'DIA', { activa: false })]).puede, true);
  assert.equal(r([nov('TODOS', 'AM')]).puede, true);              // queda la tarde
  assert.equal(r([nov('JUANSE PINZON', 'DIA')]).puede, true);     // queda Víctor
  assert.equal(r([nov('JUANSE PINZON', 'DIA'), nov('VICTOR QUIROZ', 'AM'), nov('VICTOR QUIROZ', 'PM')]).puede, false);
  const m = (h, s, n) => audienciaAMano('2026-12-30', h, s, [], n);
  assert.equal(m('', '', [nov('TODOS', 'DIA')]).noHabil, true);
  assert.match(m('09:00', 'Juanse Pinzon', [nov('JUANSE PINZÓN', 'AM')]).falta, /no tiene audiencias/);
  assert.ok(m('14:00', 'Juanse Pinzon', [nov('JUANSE PINZÓN', 'AM')]).cupo);
  assert.ok(m('09:00', 'Victor Quiroz', [nov('JUANSE PINZÓN', 'DIA')]).cupo);
  // El que puso el propio sustanciador lleva su nombre completo y, en `agenda`, el de sus cupos.
  assert.match(m('09:00', 'Patricia Lopez', [nov('PATRICIA LOPEZ RAMIREZ', 'DIA', { agenda: 'PATRICIA LOPEZ' })]).falta, /no tiene audiencias/);
});

test('pocosDiasParaCitar: avisa con menos de 3 días hábiles', () => {
  const hoy = new Date(2026, 11, 28);
  assert.deepEqual(['28/12/2026', '29/12/2026', '30/12/2026', '31/12/2026'].map(f => pocosDiasParaCitar(f, hoy)), [0, 1, 2, 0]);
});

test('audienciaAMano: un viernes sí; festivo, fin de semana, hora rara o cruce no', () => {
  const s = 'Juanse Pinzon';
  assert.deepEqual(audienciaAMano('2027-05-14', '09:30', s, []).cupo,
    { manual: true, fecha: '14/05/2027', hora: '9:30AM', sustanciador: s });
  assert.equal(audienciaAMano('2027-05-14', '14:00', s, []).cupo.hora, '2:00PM');
  assert.equal(audienciaAMano('2027-05-15', '09:00', s, []).noHabil, true);
  const hoy14 = new Date(2027, 4, 13, 9, 30);   // hoy y ayer, no; mañana, sí
  assert.equal(audienciaAMano('2027-05-13', '09:00', s, [], [], hoy14).falta, 'Se agenda desde mañana.');
  assert.equal(audienciaAMano('2027-05-12', '09:00', s, [], [], hoy14).falta, 'Se agenda desde mañana.');
  assert.ok(audienciaAMano('2027-05-14', '09:00', s, [], [], hoy14).cupo);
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
