// ═══════════════════════════════════════════════════════════════
// tests/inspeccion-propuesta.test.js — a quién y cuándo proponer una
// inspección al lugar (2026-12-17, decisiones del usuario):
//   1. sugerenciasInspeccion: día sin hora libre no se ofrece; CANCELADO y
//      REITERADO no cuentan; al reprogramar la propia fila no ocupa su hora;
//      cada sugerencia dice cuántas horas libres quedan.
//   2. inspeccionDelCaso / primeraVisitaDelCaso: se propone al de la primera
//      visita (la de menor número iniciada o completada), no a la última.
//   3. proponerInspectorDia: primera visita del caso → alguien disponible,
//      por barrio, carga, comuna y nombre, con el motivo en palabras.
//   4. proponerInspectorInspeccion: ausencia del de la primera visita → otro,
//      «no está ese día», sin el motivo si es de salud.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { HORAS_INSPECCION, horasOcupadasHoja, inspeccionOcupaHora, sugerenciasInspeccion,
  inspeccionDelCaso, primeraVisitaDelCaso, proponerInspectorDia, proponerInspectorInspeccion,
  bloqueoEsSalud, horaAudienciasMin } = require('../utils.js');

const HOY = new Date(2026, 10, 3); // martes 03/11/2026 → 3 días hábiles: vie 06; miércoles de la zona 8: 11, 18, 25
const AH = 'ALEJANDRO HERNANDEZ', MH = 'MAURICIO HERRERA', DP = 'DANIEL PEDRAZA';
let _idx = 100;
// Inspección al lugar en BD.
const INS = (fecha, hora, vis, extra) => Object.assign({ _idx: _idx++, DILIGENCIA: 'INSPECCION AL LUGAR',
  'FECHA ASIGNACION VISITA': fecha, HORA_PROGRAMADA: hora, 'VISITADOR(ES)': vis, 'ESTADO VISITA': 'ASIGNADO' }, extra);
// Visita asignada (sin inspección) de alguien, en un barrio y comuna.
const VIS = (fecha, vis, barrio, comuna, extra) => Object.assign({ _idx: _idx++, RADICADO: 'R' + _idx,
  'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': fecha, 'VISITADOR(ES)': vis,
  'BARRIO/VEREDA': barrio, 'COMUNA': comuna }, extra);
// Visita del caso (la numeración mira N° VISITA y ESTADO VISITA).
const V = (o) => Object.assign({ _idx: _idx++, RADICADO: '20261020602', 'N° VISITA': '1', 'ESTADO VISITA': 'COMPLETADO' }, o);
const EQUIPO = () => [{ nombre: AH, inspeccionesLugar: true }, { nombre: MH, inspeccionesLugar: true },
  { nombre: DP, inspeccionesLugar: true }];
const CASO8 = { COMUNA: '8', 'BARRIO/VEREDA': 'NIQUÍA' };
// Las 8 horas de un día para un inspector.
const diaLleno = (fecha, vis) => HORAS_INSPECCION.map(h => INS(fecha, h, vis));

// ── 1. Días y horas sugeridos ────────────────────────────────────

test('inspeccionOcupaHora: no ocupan las completadas, canceladas ni reiteradas; sí el resto', () => {
  const oc = (e) => inspeccionOcupaHora({ 'ESTADO VISITA': e });
  assert.equal(oc('ASIGNADO'), true);
  assert.equal(oc('INICIADO'), true);
  assert.equal(oc('PENDIENTE'), true);
  assert.equal(oc('COMPLETADO'), false);
  assert.equal(oc('COMPLETADA'), false);
  assert.equal(oc('CANCELADO'), false);
  assert.equal(oc('REITERADO'), false);
  assert.equal(oc('reiterado'), false);
});

test('horasOcupadasHoja: REITERADO no ocupa; sin inspector cuenta las de cualquiera', () => {
  const rei = INS('11/11/2026', '9:00AM', MH, { 'ESTADO VISITA': 'REITERADO' });
  const can = INS('11/11/2026', '10:00AM', MH, { 'ESTADO VISITA': 'CANCELADO' });
  const asi = INS('11/11/2026', '8:00AM', AH);
  assert.deepEqual(horasOcupadasHoja([rei, can, asi], '11/11/2026', MH), {}, 'ni reiterada ni cancelada');
  assert.deepEqual(horasOcupadasHoja([rei, can, asi], '11/11/2026', AH), { 480: true });
  // Sin inspector: la primera hora que nadie tiene → 9 y 10 libres, 8 ocupada.
  assert.deepEqual(horasOcupadasHoja([rei, can, asi], '11/11/2026', ''), { 480: true });
});

test('sugerenciasInspeccion: un día sin ninguna hora libre no se ofrece; sigue con el de la zona', () => {
  const datos = diaLleno('11/11/2026', MH).concat([INS('18/11/2026', '8:00AM', MH), INS('18/11/2026', '1:00PM', MH)]);
  const s = sugerenciasInspeccion({ COMUNA: '8' }, datos, MH, HOY);
  assert.deepEqual(s.map(x => x.fecha), ['18/11/2026', '25/11/2026', '02/12/2026']); // el 11 lleno se salta
  assert.deepEqual([s[0].n, s[0].hora, s[0].libres], [2, '9:00AM', 6]);
  assert.deepEqual([s[1].n, s[1].hora, s[1].libres], [0, '8:00AM', 8]);
  // Antes devolvía HORAS_INSPECCION[0] aunque estuviera tomada: ya no ocurre.
  assert.ok(s.every(x => x.libres >= 1 && x.hora));
  // Sin inspector: el día lleno «de cualquiera» tampoco se ofrece.
  const todos = HORAS_INSPECCION.map((h, i) => INS('11/11/2026', h, i % 2 ? MH : AH));
  assert.deepEqual(sugerenciasInspeccion({ COMUNA: '8' }, todos, '', HOY).map(x => x.fecha), ['18/11/2026', '25/11/2026', '02/12/2026']);
});

test('sugerenciasInspeccion: a lo sumo 3 fechas en 60 días, aunque sobren días llenos', () => {
  // Miércoles 11, 18, 25 y dic 2 llenos; desde el vie 06 hay 60 días → hasta el 04/01/2027:
  // quedan 09/12, 16/12, 23/12, 30/12 (el 08/12 es festivo).
  const datos = ['11/11/2026', '18/11/2026', '25/11/2026', '02/12/2026'].reduce((a, f) => a.concat(diaLleno(f, MH)), []);
  const s = sugerenciasInspeccion({ COMUNA: '8' }, datos, MH, HOY);
  assert.deepEqual(s.map(x => x.fecha), ['09/12/2026', '16/12/2026', '23/12/2026']);
  // Todos los miércoles del plazo llenos: no se ofrece ninguno (la hoja deja «Otra fecha»).
  const todos = ['11/11/2026', '18/11/2026', '25/11/2026', '02/12/2026', '09/12/2026', '16/12/2026', '23/12/2026', '30/12/2026']
    .reduce((a, f) => a.concat(diaLleno(f, MH)), []);
  assert.deepEqual(sugerenciasInspeccion({ COMUNA: '8' }, todos, MH, HOY), []);
});

test('sugerenciasInspeccion: CANCELADO y REITERADO no cuentan; al reprogramar la propia fila no ocupa', () => {
  const datos = diaLleno('11/11/2026', MH);
  // Dos de esas horas están canceladas o reiteradas: quedan libres y el día vuelve a servir.
  datos[0]['ESTADO VISITA'] = 'CANCELADO';
  datos[1]['ESTADO VISITA'] = 'REITERADO';
  const s = sugerenciasInspeccion({ COMUNA: '8' }, datos, MH, HOY);
  assert.equal(s[0].fecha, '11/11/2026');
  assert.deepEqual([s[0].n, s[0].hora, s[0].libres], [6, '8:00AM', 2]);
  // La propia fila (reprogramar) tampoco: ocupa las 8, pero se ofrecen 8 libres y n = 0.
  const propia = datos[2];
  const r = sugerenciasInspeccion({ COMUNA: '8' }, datos, MH, HOY, null, propia);
  assert.deepEqual([r[0].fecha, r[0].n, r[0].hora, r[0].libres], ['11/11/2026', 5, '8:00AM', 3]);
  // Y para la hoja: la hora de la propia fila queda libre al elegirla.
  assert.deepEqual(horasOcupadasHoja(datos, '11/11/2026', MH, propia)[horaAudienciasMin(propia.HORA_PROGRAMADA)], undefined);
});

// ── 2. Inspector propuesto = el de la primera visita ──────────────

test('primeraVisitaDelCaso: la de menor número iniciada o completada con visitador', () => {
  const r = primeraVisitaDelCaso([
    V({ _idx: 20, 'N° VISITA': '2', 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': 'MAURICIO / DANIEL' }),
    V({ _idx: 10, 'N° VISITA': '1', 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': 'ALEJANDRO' }),
  ]);
  assert.deepEqual(r, { inspector: 'ALEJANDRO', nVisita: 1, fila: 10 });
  // Iniciada cuenta; cancelada, reiterada, asignada y sin visitador no.
  assert.equal(primeraVisitaDelCaso([
    V({ _idx: 11, 'N° VISITA': '1', 'ESTADO VISITA': 'CANCELADO', 'VISITADOR(ES)': 'ALEJANDRO' }),
    V({ _idx: 12, 'N° VISITA': '2', 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': 'MAURICIO' }),
    V({ _idx: 13, 'N° VISITA': '3', 'ESTADO VISITA': 'REITERADO', 'VISITADOR(ES)': 'MAURICIO' }),
    V({ _idx: 14, 'N° VISITA': '4', 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': '' }),
    V({ _idx: 15, 'N° VISITA': '5', 'ESTADO VISITA': 'INICIADO', 'VISITADOR(ES)': 'DANIEL / MAURICIO' }),
  ]).inspector, 'DANIEL');
  // Sin número: la numeración se lo pone por orden de fila.
  assert.equal(primeraVisitaDelCaso([
    V({ _idx: 31, 'N° VISITA': '', 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': 'MAURICIO' }),
  ]).nVisita, 1);
  assert.equal(primeraVisitaDelCaso([V({ _idx: 16, 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': 'MAURICIO' })]), null);
  assert.equal(primeraVisitaDelCaso([]), null);
  assert.equal(primeraVisitaDelCaso(null), null);
});

test('inspeccionDelCaso: propone al de la primera visita, no al de la última (visita nueva)', () => {
  const bd = [
    V({ _idx: 10, 'N° VISITA': '1', 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': 'ANA' }),
    V({ _idx: 11, 'N° VISITA': '2', 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': 'LUIS' }),
  ];
  const r = inspeccionDelCaso(bd, 'ADMIN');
  assert.equal(r.modo, 'nueva');
  assert.equal(r.fila, 11);          // el origen sigue siendo la última del caso
  assert.equal(r.nVisita, 3);
  assert.equal(r.inspector, 'ANA');  // la propuesta, la de la primera visita
  assert.equal(r.fijo, true);        // viene del historial
});

test('inspeccionDelCaso: montar y reprogramar también proponen al de la primera visita', () => {
  const base = [
    V({ _idx: 10, 'N° VISITA': '1', 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': 'ANA' }),
    V({ _idx: 11, 'N° VISITA': '2', 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': 'LUIS' }),
  ];
  const montar = inspeccionDelCaso(base.concat([
    V({ _idx: 12, 'N° VISITA': '3', 'ESTADO VISITA': 'PENDIENTE', 'VISITADOR(ES)': '' }),
  ]), 'ADMIN');
  assert.equal(montar.modo, 'montar');
  assert.equal(montar.inspector, 'ANA');
  assert.equal(montar.fijo, true);
  // Reprogramar: el de la fila manda (quien agendó lo confirmó), y «fijo» porque hubo visita.
  const rep = inspeccionDelCaso(base.concat([
    V({ _idx: 13, 'N° VISITA': '3', 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': 'LUIS',
      DILIGENCIA: 'INSPECCIÓN AL LUGAR', HORA_PROGRAMADA: '10:00AM', 'FECHA ASIGNACION VISITA': '18/11/2026' }),
  ]), 'ADMIN');
  assert.equal(rep.modo, 'reprogramar');
  assert.equal(rep.inspector, 'LUIS');
  assert.equal(primeraVisitaDelCaso(base).inspector, 'ANA'); // la hoja usa esto para «Primera visita: Ana»
  // Sin visita anterior (solo asignadas): no hay propuesta de historial.
  const sin = inspeccionDelCaso([V({ _idx: 14, 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': 'LUIS' })], 'ADMIN');
  assert.deepEqual([sin.modo, sin.inspector, sin.fijo], ['montar', 'LUIS', false]);
});

// ── 3. Primera visita del caso: alguien disponible, por barrio, carga, comuna y nombre ──

test('proponerInspectorDia: solo quienes hacen inspecciones y no tienen bloqueo ese día', () => {
  const equipo = [{ nombre: AH, inspeccionesLugar: true }, { nombre: 'VICTOR QUIROZ', inspeccionesLugar: false },
    { nombre: MH, inspeccionesLugar: true }, { nombre: DP, inspeccionesLugar: true }];
  const bloqueos = [{ id: 'a', desde: '11/11/2026', hasta: '11/11/2026', inspector: AH, motivo: 'Capacitación' }];
  const r = proponerInspectorDia(CASO8, [], equipo, '11/11/2026', bloqueos);
  assert.equal(r.inspector, DP);     // Alejandro bloqueado, Victor no hace inspecciones; sin carga, por nombre (Daniel < Mauricio)
  assert.equal(r.motivo, 'Tiene menos visitas ese día');
  // Bloqueo de todo el equipo: nadie.
  assert.deepEqual(proponerInspectorDia(CASO8, [], equipo, '11/11/2026',
    [{ id: 'e', desde: '11/11/2026', hasta: '11/11/2026', inspector: '', motivo: 'Operativo' }]), { inspector: '', motivo: '' });
  // Sin fecha, nada que decir.
  assert.deepEqual(proponerInspectorDia(CASO8, [], equipo, '', bloqueos), { inspector: '', motivo: '' });
});

test('proponerInspectorDia: quien ya visita el mismo barrio ese día, si no pasa por más de una al menos ocupado', () => {
  // Mauricio ya visita Niquía (1) y Daniel no tiene nada (0): 1 ≤ 0+1 → Mauricio.
  const datos = [VIS('11/11/2026', MH, 'NIQUÍA', '8')];
  const r = proponerInspectorDia(CASO8, datos, EQUIPO(), '11/11/2026');
  assert.equal(r.inspector, MH);
  assert.equal(r.motivo, 'Ya visita Niquía ese día');
  // Con dos en Niquía y alguien en 0, pasa por más de una: el menos ocupado.
  const dos = [VIS('11/11/2026', MH, 'Niquía', '8'), VIS('11/11/2026', MH, 'NIQUÍA', '8')];
  const r2 = proponerInspectorDia(CASO8, dos, EQUIPO(), '11/11/2026');
  assert.equal(r2.inspector, AH);
  assert.equal(r2.motivo, 'Tiene menos visitas ese día');
  // Si todos tienen una, Mauricio (el del barrio) empata y gana.
  const empate = dos.slice(0, 1).concat([VIS('11/11/2026', AH, 'Playa Rica', '8'), VIS('11/11/2026', DP, 'El Carmen', '5')]);
  assert.equal(proponerInspectorDia(CASO8, empate, EQUIPO(), '11/11/2026').inspector, MH);
  // Las canceladas no pesan en la carga.
  const can = [VIS('11/11/2026', MH, 'NIQUÍA', '8', { 'ESTADO VISITA': 'CANCELADO' })];
  assert.equal(proponerInspectorDia(CASO8, can, EQUIPO(), '11/11/2026').inspector, AH);
});

test('proponerInspectorDia: sin nadie del barrio, el menos ocupado; desempate misma comuna y luego nombre', () => {
  // Todos con una: misma comuna que el caso (8) gana.
  const comuna = [VIS('11/11/2026', MH, 'Granjas', '5'), VIS('11/11/2026', AH, 'Playa Rica', '8'), VIS('11/11/2026', DP, 'El Carmen', '5')];
  const r = proponerInspectorDia(CASO8, comuna, EQUIPO(), '11/11/2026');
  assert.deepEqual([r.inspector, r.motivo], [AH, 'Ya tiene visitas en la comuna 8 ese día']);
  // Sin comuna en juego (todos empatados): por nombre.
  const nombre = [VIS('11/11/2026', DP, 'El Carmen', '5'), VIS('11/11/2026', AH, 'Otras', '5'), VIS('11/11/2026', MH, 'Granjas', '5')];
  assert.equal(proponerInspectorDia(CASO8, nombre, EQUIPO(), '11/11/2026').inspector, AH);
  // Menor carga manda sobre comuna y barrio: Daniel con 0 le gana a Alejandro con 1 en la comuna 8.
  const carga = [VIS('11/11/2026', AH, 'Playa Rica', '8')];
  assert.deepEqual(proponerInspectorDia(CASO8, carga, EQUIPO(), '11/11/2026'), { inspector: DP, motivo: 'Tiene menos visitas ese día' });
  // Otra fecha: lo de ese día, no el de otro.
  assert.equal(proponerInspectorDia(CASO8, [VIS('18/11/2026', MH, 'NIQUÍA', '8')], EQUIPO(), '11/11/2026').inspector, AH);
});

// ── 4. Ausencias y motivo en palabras ────────────────────────────

test('proponerInspectorInspeccion: seguimiento → el de la primera visita, con su motivo', () => {
  const delCaso = [V({ _idx: 10, 'N° VISITA': '1', 'VISITADOR(ES)': 'MAURICIO / DANIEL' })];
  assert.deepEqual(proponerInspectorInspeccion(CASO8, delCaso, [], EQUIPO(), '11/11/2026'),
    { inspector: MH, motivo: 'Hizo la primera visita' });
  // Acepta el nombre corto de VISITADOR(ES) y lo devuelve como está en el equipo.
  const corto = [V({ _idx: 11, 'N° VISITA': '1', 'VISITADOR(ES)': 'MAURICIO' })];
  assert.equal(proponerInspectorInspeccion(CASO8, corto, [], EQUIPO(), '11/11/2026').inspector, MH);
  // Sin fecha todavía se puede decir (no hay bloqueo que mirar).
  assert.deepEqual(proponerInspectorInspeccion(CASO8, delCaso, [], EQUIPO(), ''),
    { inspector: MH, motivo: 'Hizo la primera visita' });
});

test('proponerInspectorInspeccion: el de la primera visita bloqueado → otro, «no está ese día»', () => {
  const delCaso = [V({ _idx: 10, 'N° VISITA': '1', 'VISITADOR(ES)': 'MAURICIO HERRERA' })];
  const bq = (motivo) => [{ id: 'm', desde: '11/11/2026', hasta: '13/11/2026', inspector: MH, motivo }];
  const r = proponerInspectorInspeccion(CASO8, delCaso, [VIS('11/11/2026', AH, 'NIQUÍA', '8')], EQUIPO(), '11/11/2026', bq('Vacaciones'));
  assert.deepEqual(r, { inspector: AH, motivo: 'Mauricio no está ese día (Vacaciones)' });
  // De salud: solo «(bloqueado)», nunca el motivo.
  assert.equal(proponerInspectorInspeccion(CASO8, delCaso, [], EQUIPO(), '11/11/2026', bq('Incapacidad')).motivo,
    'Mauricio no está ese día (bloqueado)');
  assert.equal(proponerInspectorInspeccion(CASO8, delCaso, [], EQUIPO(), '11/11/2026', bq('Cita médica')).motivo,
    'Mauricio no está ese día (bloqueado)');
  assert.equal(proponerInspectorInspeccion(CASO8, delCaso, [], EQUIPO(), '11/11/2026', bq('')).motivo,
    'Mauricio no está ese día (bloqueado)');
  // Bloqueado otro día: ese día sí va él.
  const otroDia = [{ id: 'm', desde: '12/11/2026', hasta: '13/11/2026', inspector: MH, motivo: 'Vacaciones' }];
  assert.deepEqual(proponerInspectorInspeccion(CASO8, delCaso, [], EQUIPO(), '11/11/2026', otroDia),
    { inspector: MH, motivo: 'Hizo la primera visita' });
  // Nadie más disponible ese día: se dice, y por qué no él.
  const todos = bq('Operativo').concat([{ id: 'x', desde: '11/11/2026', hasta: '11/11/2026', inspector: AH, motivo: 'Operativo' },
    { id: 'y', desde: '11/11/2026', hasta: '11/11/2026', inspector: DP, motivo: 'Operativo' }]);
  assert.deepEqual(proponerInspectorInspeccion(CASO8, delCaso, [], EQUIPO(), '11/11/2026', todos),
    { inspector: '', motivo: 'Mauricio no está ese día (Operativo) y no queda nadie disponible ese día' });
});

test('proponerInspectorInspeccion: el de la primera visita ya no hace inspecciones → otro, y se dice', () => {
  const delCaso = [V({ _idx: 10, 'N° VISITA': '1', 'VISITADOR(ES)': 'ANA' })];
  const r = proponerInspectorInspeccion(CASO8, delCaso, [VIS('11/11/2026', DP, 'NIQUÍA', '8')], EQUIPO(), '11/11/2026');
  assert.deepEqual(r, { inspector: DP, motivo: 'Ana hizo la primera visita, pero no hace inspecciones ahora' });
  assert.equal(proponerInspectorInspeccion(CASO8, delCaso, [], EQUIPO(), '').motivo,
    'Ana hizo la primera visita, pero no hace inspecciones ahora');
});

test('proponerInspectorInspeccion: primera visita del caso → el criterio del día, con el motivo', () => {
  const sinVisita = [V({ _idx: 10, 'N° VISITA': '1', 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': '' })];
  const r = proponerInspectorInspeccion(CASO8, sinVisita, [VIS('11/11/2026', DP, 'Niquía', '8')], EQUIPO(), '11/11/2026');
  assert.deepEqual(r, { inspector: DP, motivo: 'Ya visita Niquía ese día' });
  // Es lo mismo que proponerInspectorDia.
  assert.deepEqual(proponerInspectorInspeccion(CASO8, [], [], EQUIPO(), '11/11/2026'), proponerInspectorDia(CASO8, [], EQUIPO(), '11/11/2026'));
  // Sin equipo con la casilla: nada (la lista fija de tres, si nadie la tiene).
  assert.deepEqual(proponerInspectorInspeccion(CASO8, [], [], [], '11/11/2026'), { inspector: '', motivo: '' });
});

test('bloqueoEsSalud: incapacidad y motivos de salud sí; vacaciones, capacitación u operativo no', () => {
  assert.equal(bloqueoEsSalud('Incapacidad'), true);
  assert.equal(bloqueoEsSalud('INCAPACIDAD EPS'), true);
  assert.equal(bloqueoEsSalud('Cita médica'), true);
  assert.equal(bloqueoEsSalud('Licencia de salud'), true);
  assert.equal(bloqueoEsSalud('Vacaciones'), false);
  assert.equal(bloqueoEsSalud('Capacitación'), false);
  assert.equal(bloqueoEsSalud('Operativo'), false);
  assert.equal(bloqueoEsSalud(''), false);
  assert.equal(bloqueoEsSalud(null), false);
});

test('proponerInspector*: con el máximo del día no se propone a quien ya llegó', () => {
  const delCaso = [V({ _idx: 10, 'N° VISITA': '1', 'VISITADOR(ES)': 'MAURICIO HERRERA' })];
  const llenoMH = [1, 2, 3].map(() => VIS('11/11/2026', MH, 'Paris', '1'));
  // Sin máximo, como antes: el de la primera visita.
  assert.equal(proponerInspectorInspeccion(CASO8, delCaso, llenoMH, EQUIPO(), '11/11/2026').inspector, MH);
  // Con máximo 3 y Mauricio en 3: otro, y se dice por qué.
  const r = proponerInspectorInspeccion(CASO8, delCaso, llenoMH, EQUIPO(), '11/11/2026', [], 3);
  assert.notEqual(r.inspector, MH);
  assert.equal(r.motivo, 'Mauricio hizo la primera visita, pero ya tiene 3 de 3 ese día');
  // Sin visita previa: el lleno no es candidato aunque visite el mismo barrio.
  const niquia = [1, 2, 3].map(() => VIS('11/11/2026', AH, 'NIQUÍA', '8'));
  assert.notEqual(proponerInspectorDia(CASO8, niquia, EQUIPO(), '11/11/2026', [], 3).inspector, AH);
});
