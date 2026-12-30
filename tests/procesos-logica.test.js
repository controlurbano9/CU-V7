'use strict';
// Pruebas de la lógica pura de la pantalla «Procesos» (../procesos-logica.js) con datos inventados,
// con filas en la forma del backend (procesos_hojas.js). Al final, lo que arma procPlan pasa por
// _procPlanGuardar del backend (../../procesos_hojas.js + procesos_reglas.js, cargados con vm).
// Nunca usar aquí los CSV de herramientas/importador-procesos/salida: tienen datos personales.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const L = require('../procesos-logica.js');
const CORTE = '29/12/2026';
L._fijarResultadoDesde('01/01/2000');   // los datos inventados son de antes del corte; el corte tiene su prueba al final
const HOY = new Date(2026, 11, 14);   // lunes 14/12/2026

test('Recorrido: la suspensión importada sin fecha la toma de su orden o de la visita que dio el número', () => {
  const susp = { id: 's', tipo: 'Suspensión de obra', fecha: '', numero: '2026-09-360', detalle: '', resultado: '' };
  const orden = { id: 'o', tipo: 'Orden de policía', fecha: '08/09/2026', numero: '2026-09-360', detalle: 'SUSPENSÓN DE OBRA', resultado: '' };
  const acta = { id: 'a', tipo: 'Audiencia', fecha: '09/12/2026', numero: '', detalle: '', resultado: '' };
  const ver = (rec, vis) => L.procRecorrido(rec, vis).map(r => [r.id, r.fecha].join(' '));
  // La orden que solo repite la suspensión no sale dos veces.
  assert.deepEqual(ver([orden, acta, susp]), ['a 09/12/2026', 's 08/09/2026']);
  assert.equal(susp.fecha, '');
  // Una orden con otro contenido se conserva.
  assert.deepEqual(ver([{ ...orden, detalle: 'OPERATIVO' }, susp]), ['s 08/09/2026', 'o 08/09/2026']);
  // Sin orden: la primera visita con ese número (con o sin ceros).
  const vis = [{ fecha: '10/10/2026', orden: '2026-9-360' }, { fecha: '07/09/2026', orden: '2026-09-360' }];
  assert.deepEqual(ver([acta, susp], vis), ['a 09/12/2026', 's 07/09/2026']);
  // Otro número: no se supone y va al final.
  assert.deepEqual(ver([acta, susp], [{ fecha: '07/09/2026', orden: '2026-09-361', suspension: true }]), ['a 09/12/2026', 's ']);
  // Sin número: solo si una única visita suspendió.
  const sinN = { ...susp, numero: '' }, s1 = { fecha: '07/09/2026', orden: '', suspension: true };
  assert.deepEqual(ver([sinN], [s1]), ['s 07/09/2026']);
  assert.deepEqual(ver([sinN], [s1, { ...s1, fecha: '08/10/2026' }]), ['s ']);
});

test('Inicio compara históricos y directorio sin confundir dos nombres completos', () => {
  assert.equal(L.procMatchesSupervisor('VICTOR HUGO QUIROZ PORTILLA', 'Víctor Quiroz'), true);
  assert.equal(L.procMatchesSupervisor('Juanse Pinzón', 'JUAN SEBASTIAN PINZON GAONA'), true);
  assert.equal(L.procMatchesSupervisor('Víctor Hugo Quiroz Díaz', 'Víctor José Quiroz Cano'), false);
  assert.equal(L.procMatchesSupervisor('Víctor Quiroz', ''), false);
});

test('Inicio conserva orden, citado e id del cupo y deja las citas manuales sin responsable en Todas', () => {
  const days = require('../utils.js').rangoSemana(HOY, 0).dias;
  const slot = { fecha: '14/12/2026', estado: 'RESERVADO', hora: '11:00AM', citado: 'Ana',
    idCupo: 'c1', sustanciador: 'Víctor Quiroz', radicado: '20261012345' };
  const slots = [slot, { ...slot, hora: '8:00AM', idCupo: 'c2', sustanciador: 'VICTOR HUGO QUIROZ PORTILLA' },
    { ...slot, idCupo: 'c3', sustanciador: 'Otro Nombre' }, { ...slot, idCupo: 'c4', estado: 'LIBRE' }];
  const visits = [{ 'FECHA CITACION': slot.fecha, 'ESTADO VISITA': 'INICIADO', RADICADO: '20261056789' }];
  const week = name => L.procSupervisorWeek(visits, slots, days, [], name);
  const mine = week('Víctor Quiroz');
  assert.deepEqual(mine.map(day => day.length), [2, 0, 0, 0, 0]);
  assert.deepEqual(mine[0].map(c => c.cupo.idCupo), ['c2', 'c1']);
  assert.equal(mine[0][1].citado, 'Ana');
  assert.deepEqual(week('Otro Nombre')[0].map(c => c.cupo.idCupo), ['c3']);
  assert.deepEqual(week('')[0].map(c => c.fuente), ['bloque', 'bloque', 'bloque', 'visita']);
});

test('Inicio y Procesos unen por ID las actuaciones, personas y citas, incluso sin nombre en el cupo', () => {
  const days = require('../utils.js').rangoSemana(HOY, 0).dias;
  const slot = { fecha: '15/12/2026', hora: '9:00AM', estado: 'RESERVADO', idCupo: 'c1' };
  const data = { procesos: [{ ID: 'p1', SUSTANCIADOR: 'Juanse Pinzón' }, { ID: 'p2' }],
    actuaciones: { p1: [{ TIPO: 'Radicado', FECHA: '13/12/2026' }] },
    personas: { p1: [{ ROL: 'Quejoso', NOMBRE: 'Ana' }] }, citas: { p1: [slot] } };
  const views = L.procViews(data, HOY);
  views[0].rec.forEach(r => { delete r.idResumen; delete r.resumen; });
  assert.deepEqual(views[0], L.procVista(data.procesos[0], data.actuaciones.p1, data.personas.p1, HOY, [slot]));
  assert.deepEqual(views[1].rec, []);
  assert.deepEqual(L.procViews(null, HOY), []);
  const owner = 'JUAN SEBASTIAN PINZON GAONA';
  assert.equal(L.procSupervisorWeek([], [slot], days, views, owner)[1][0].cupo.idCupo, 'c1');
  assert.equal(L.procSupervisorWeek([], [slot], days, views, 'Víctor Quiroz')[1].length, 0);
  assert.deepEqual(L.avisosSustanciador({ procesos: views, audiencias: [slot], sustanciador: owner, hoy: HOY })
    .map(a => [a.tipo, a.ref.idProceso]), [['comprobarCitacion', 'p1']]);
});

test('El primer proceso ofrece solo supervisores activos, sin duplicados', () => {
  const team = [
    { nombre: 'Víctor Ruiz', rol: 'SUPERVISOR' }, { nombre: 'VICTOR  RUIZ', rol: 'SUPERVISOR' },
    { nombre: 'Ana', rol: 'supervisor' }, { nombre: 'Luis', rol: 'ADMIN' },
    { nombre: 'Sol', rol: 'INSPECTOR' }, { nombre: ' ', rol: 'SUPERVISOR' }, 'Sin rol'
  ];
  assert.deepEqual(L.procSupervisorNames(team, []), ['Ana', 'Víctor Ruiz']);
});

test('El filtro y la ficha reconocen variantes del directorio y nombres históricos', () => {
  const views = [{ sus: 'VICTOR RUIZ' }, { sus: 'Víctor Ruiz' }, { sus: 'Elena' }, { sus: '' }];
  const names = L.procSupervisorNames([{ nombre: 'Víctor Ruiz', rol: 'SUPERVISOR' }], views);
  assert.deepEqual(names, ['Elena', 'VICTOR RUIZ']);
  assert.equal(L.procSelectedName(names, views[1].sus), 'VICTOR RUIZ');
  assert.equal(L.procSelectedName(names, ''), '');
  assert.deepEqual(L.procFiltrar(views, { sus: 'víctor ruiz' }, HOY), views.slice(0, 2));
  assert.deepEqual(L.procSupervisorNames(['Sin rol'], views), ['Elena', 'VICTOR RUIZ']);
});

test('Sustanciadores: el directorio en forma corta y la forma histórica de la misma persona', () => {
  const team = [
    { nombre: 'VICTOR HUGO QUIROZ PORTILLA', rol: 'SUPERVISOR' },
    { nombre: 'JUAN SEBASTIAN PINZON GAONA', rol: 'SUPERVISOR' },
    { nombre: 'PATRICIA ELENA LOPEZ LOPEZ', rol: 'SUPERVISOR' },
    { nombre: 'DANIEL PEDRAZA ARANGO', rol: 'ADMIN' }
  ];
  // Base vacía: los tres supervisores, en forma corta; el admin no
  assert.deepEqual(L.procSupervisorNames(team, []), ['JUAN PINZON', 'PATRICIA LOPEZ', 'VICTOR QUIROZ']);
  // Con procesos importados: gana la forma histórica y nadie sale dos veces
  const views = [{ sus: 'Juanse Pinzon' }, { sus: 'Victor Quiroz' }, { sus: 'Jaime Arenas' }, { sus: 'Juan Pinzon' }];
  const names = L.procSupervisorNames(team, views);
  assert.deepEqual(names, ['Jaime Arenas', 'Juanse Pinzon', 'PATRICIA LOPEZ', 'Victor Quiroz']);
  // El filtro encuentra a la persona en sus dos formas
  assert.deepEqual(L.procFiltrar(views, { sus: 'Juanse Pinzon' }, HOY), [views[0], views[3]]);
  assert.equal(L.procSelectedName(names, 'Juan Pinzon'), 'Juanse Pinzon');
  assert.equal(L.procMismaPersona('Juan Guillermo', 'Juan Pinzon'), false);
});

test('Sustanciadores para elegir: los tres de hoy, el eventual y, en un caso viejo, también el suyo', () => {
  const tres = ['Juanse Pinzon', 'Patricia Lopez', 'Victor Quiroz'], hoy = [...tres, 'Carlos Mejia'];
  assert.deepEqual(L.procOpcionesSustanciador(''), hoy);
  assert.deepEqual(L.procOpcionesSustanciador('VICTOR QUIROZ'), hoy);
  assert.deepEqual(L.procOpcionesSustanciador('Juan Pinzon'), hoy);
  assert.deepEqual(L.procOpcionesSustanciador('Jaime Arenas'), [...hoy, 'Jaime Arenas']);
  assert.deepEqual(L.PROC_SUSTANCIADORES, tres, 'el eventual no sale en los filtros y pedir las opciones no cambia la lista');
  assert.equal(L.procSelectedName(L.procOpcionesSustanciador('Jaime Arenas'), 'Jaime Arenas'), 'Jaime Arenas');
});

test('procNumeroParaAbrir: la suspensión del libro, si no la de la visita, si no uno nuevo (como el backend)', () => {
  const sueltas = [
    { PROCESO: '', RADICADO: '20261097730', TIPO: 'Suspensión en campo', FECHA: '05/12/2026', NUMERO_ACTO: '2026-09-460' },
    { PROCESO: '', RADICADO: '20261097730', TIPO: 'Suspensión preventiva', FECHA: '01/12/2026', NUMERO_ACTO: '2026-09-451' },
    { PROCESO: 'p9', RADICADO: '20261097731', TIPO: 'Suspensión en campo', FECHA: '01/12/2026', NUMERO_ACTO: '2026-09-452' },
    { PROCESO: '', RADICADO: '20261097732', TIPO: 'Orden de policía', FECHA: '01/12/2026', NUMERO_ACTO: '2026-09-453' }];
  assert.deepEqual(L.procNumeroParaAbrir('2026 1097730', sueltas, '2026-09-300'),
    { numero: '2026-09-451', de: 'suspension', tipo: 'Suspensión preventiva', fecha: '01/12/2026' });
  assert.deepEqual(L.procNumeroParaAbrir('20261097731', sueltas, '2026-09-300'), { numero: '2026-09-300', de: 'visita', tipo: '' }, 'la de otro expediente no cuenta');
  assert.deepEqual(L.procNumeroParaAbrir('20261097732', sueltas, 'N/A'), { numero: '', de: '', tipo: '' }, 'solo suspensiones; la visita sin número real');
});

// ── Datos inventados (como los de la maqueta): Exp. 1310, obra en cuarto piso sin licencia ──
const PROCESO = {
  ID: 'P-1310', TIPO: 'Proceso', CARPETA: '1310', ESTADO: 'Abierto', RADICADO: '20261071310', FECHA_RADICADO: '02/09/2026',
  DE_OFICIO: 'FALSE', SUSTANCIADOR: 'DANIEL PEDRAZA', DIRECCION_OBRA: 'CR 56 # 22-15', BARRIO: 'Laureles', COMUNA: '4',
  ESTRATO: '5', HECHOS: 'Obra en cuarto piso sin licencia', NUMERALES: 'C-12 · A-4', DECISION: '', MOTIVO_ABSTENCION: '',
  MOTIVO_ABSTENCION_OTRO: '', ACTA_DECISION: '', FECHA_DECISION: '', VALOR_MULTA: '', PAGO: '', PAGO_VALOR: '', PAGO_FECHA: '',
  CARPETA_EN: 'Archivo', FOLIOS: '25', OBSERVACIONES: '', DEPENDENCIA: 'Inspección de Espacio Público', MODIFICADO_EN: '14/12/2026 08:00:00'
};
const ACTS = [
  { ID: 'A-1', PROCESO: 'P-1310', TIPO: 'Radicado', FECHA: '02/09/2026', DETALLE: '20261071310' },
  { ID: 'A-2', PROCESO: 'P-1310', TIPO: 'Citación', FECHA: '20/10/2026', NUMERO_ACTO: '2026-09-045', DETALLE: 'Para la audiencia del 11/12/2026' },
  { ID: 'A-3', PROCESO: 'P-1310', TIPO: 'Audiencia', FECHA: '11/12/2026', HORA: '9:00', DETALLE: '9:00' },
  { ID: 'A-4', PROCESO: 'P-1310', TIPO: 'Audiencia', FECHA: '18/12/2026', HORA: '10:00', DETALLE: '10:00' }
];
const PERSONAS = [
  { _fila: 2, ID: 'PE-1', PROCESO: 'P-1310', ROL: 'Quejoso', NOMBRE: 'Ana Ruiz', DOCUMENTO: '1.012.334.456', TELEFONO: '310 555 0100' },
  { _fila: 3, ID: 'PE-2', PROCESO: 'P-1310', ROL: 'Presunto infractor', NOMBRE: 'Luis Peña', DOCUMENTO: '98.765.432', DIRECCION: 'CR 56 # 22-15' },
  { _fila: 4, ID: 'PE-3', PROCESO: 'P-1310', ROL: 'Presunto infractor', NOMBRE: 'Jhon Jairo Restrepo', DOCUMENTO: '43.210.987' },
  { _fila: 5, ID: 'PE-4', PROCESO: 'P-1310', ROL: 'Apoderado', REPRESENTA: 'PE-2', NOMBRE: 'Laura Mejía', DOCUMENTO: '1.036.555.210', TARJETA_PROFESIONAL: '254.871' }
];
// Copia de la vista del Exp. 1310 (procPlan no debe cambiarla) con lo que se necesite encima
function vista(cambios, acts, pers) {
  const v = L.procVista(Object.assign({}, PROCESO, cambios || {}), acts || ACTS, pers || PERSONAS, HOY);
  return v;
}
const MULTA = 'Multa especial por infracción urbanística';
const CON_MULTA = { DECISION: MULTA, VALOR_MULTA: '5000000' };
const falta = (plan, t) => plan.faltas.find(f => f.t === t);
const faltasT = plan => plan.faltas.map(f => f.t);
const acto = (plan, tipo) => plan.nuevas.find(a => a.TIPO === tipo);

// ───────────────────────────────── Fechas ─────────────────────────────────
test('procPd/procFechaOk: dd/mm/aaaa partido a mano; fechas imposibles o en otro formato no se leen', () => {
  const d = L.procPd('14/12/2026');
  assert.equal(Object.prototype.toString.call(d), '[object Date]');
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate()], [2026, 11, 14]);
  assert.equal(L.procFechaOk('14/12/2026'), true);
  assert.equal(L.procFechaOk(' 14/12/2026 '), true);
  assert.equal(L.procPd('31/02/2026'), null);
  assert.equal(L.procFechaOk('29/02/2028'), true);
  assert.equal(L.procFechaOk('29/02/2026'), false);
  assert.equal(L.procPd('2026-12-14'), null, 'aaaa-mm-dd no es el formato');
  assert.equal(L.procPd('14/12/26'), null);
  assert.equal(L.procPd(''), null);
  assert.equal(L.procPd(null), null);
  assert.equal(L.procPd(14), null);
  assert.equal(L.procFechaOk('14/13/2026'), false);
  // Un Date entra tal cual (a medianoche local); uno inválido, null
  assert.equal(L.procDmy(L.procPd(new Date(2026, 11, 14, 15, 30))), '14/12/2026');
  assert.equal(L.procPd(new Date('no es fecha')), null);
});

test('procDmy/procCorta: texto dd/mm/aaaa y «lun 14/12/2026»', () => {
  assert.equal(L.procDmy(HOY), '14/12/2026');
  assert.equal(L.procDmy(new Date(2026, 0, 5)), '05/01/2026');
  assert.equal(L.procDmy('1/1/2026'), '', 'no es dd/mm/aaaa');
  assert.equal(L.procCorta(HOY), 'lun 14/12/2026');
  assert.equal(L.procCorta('16/12/2026'), 'mié 16/12/2026');
  assert.equal(L.procCorta('05/12/2026'), 'sáb 05/12/2026');
  assert.equal(L.procCorta('lunes'), '');
});

test('procEsHabil: lunes a viernes sin festivos (8/12 y 25/12/2026 son festivos en Colombia)', () => {
  assert.equal(L.procEsHabil(HOY), true);
  assert.equal(L.procEsHabil('08/12/2026'), false, 'Inmaculada');
  assert.equal(L.procEsHabil('12/12/2026'), false, 'sábado');
  assert.equal(L.procEsHabil('13/12/2026'), false, 'domingo');
  assert.equal(L.procEsHabil('25/12/2026'), false, 'Navidad');
  assert.equal(L.procEsHabil('01/01/2027'), false, 'Año nuevo');
  assert.equal(L.procEsHabil('31/12/2026'), true);
  assert.equal(L.procEsHabil('no es fecha'), false);
});

test('procMasHabiles: n días hábiles después, sin contar el de partida ni festivos', () => {
  assert.equal(L.procDmy(L.procMasHabiles('17/09/2026', 60)), '16/12/2026');
  assert.equal(L.procDmy(L.procMasHabiles('11/12/2026', 1)), '14/12/2026', 'del viernes al lunes');
  assert.equal(L.procDmy(L.procMasHabiles('07/12/2026', 1)), '09/12/2026', 'el 8 es festivo');
  assert.equal(L.procDmy(L.procMasHabiles('10/12/2026', 2)), '14/12/2026');
  assert.equal(L.procDmy(L.procMasHabiles('17/09/2026', 0)), '17/09/2026');
  assert.equal(L.procDmy(L.procMasHabiles('17/09/2026', 1.9)), '18/09/2026', 'n se redondea hacia abajo');
  assert.equal(L.procMasHabiles('abc', 3), null);
});

test('procHabilesEntre: días hábiles de a hasta b, con signo; 0 si son el mismo día', () => {
  assert.equal(L.procHabilesEntre('14/12/2026', '16/12/2026'), 2);
  assert.equal(L.procHabilesEntre('16/12/2026', '14/12/2026'), -2);
  assert.equal(L.procHabilesEntre(HOY, HOY), 0);
  assert.equal(L.procHabilesEntre('11/12/2026', '14/12/2026'), 1);
  assert.equal(L.procHabilesEntre('04/12/2026', '09/12/2026'), 2, 'el 8 es festivo');
  assert.equal(L.procHabilesEntre('', '14/12/2026'), 0);
});

// ───────────────────────────────── procVista ─────────────────────────────────
test('procVista: filas del backend → el objeto de la maqueta (numerales ordenados, decisión en texto → claves, rec por fecha)', () => {
  const v = vista({ DECISION: 'Multa especial por infracción urbanística / Demolición de obra', MOTIVO_ABSTENCION: 'Otro', MOTIVO_ABSTENCION_OTRO: 'Ya tenía licencia' },
    ACTS.concat([{ ID: 'A-5', PROCESO: 'P-1310', TIPO: 'Radicado adicional', FECHA: '15/10/2026', RADICADO_DOCUMENTO: '20261102222' },
                 { ID: 'A-6', PROCESO: 'P-1310', TIPO: 'Movimiento de carpeta', FECHA: '01/10/2026', DETALLE: 'Archivo → Ana Ruiz', POR: 'ANA' },
                 { ID: 'A-7', PROCESO: 'P-1310', TIPO: 'Movimiento de carpeta', FECHA: '20/10/2026', DETALLE: 'Ana Ruiz → Archivo', POR: 'ANA' }]));
  assert.equal(v.titulo, undefined, 'titulo se calcula aparte');
  assert.equal(v.id, 'P-1310');
  assert.equal(v.num, 'A-4 · C-12');
  assert.deepEqual(v.decision, ['multa', 'demolicion'], 'por el nombre, en el orden del texto');
  assert.equal(v.motivo, 'Otro');
  assert.equal(v.motivoOtro, 'Ya tenía licencia');
  assert.equal(v.deOficio, false);
  assert.equal(v.fechaRad, '02/09/2026');
  assert.deepEqual(v.radAd, ['20261102222']);
  assert.equal(v.conocido, '14/12/2026 08:00:00');
  assert.deepEqual(v.rec.map(r => r.id), ['A-1', 'A-6', 'A-5', 'A-2', 'A-7', 'A-3', 'A-4'], 'por fecha, de la más vieja a la más nueva');
  assert.deepEqual(v.mov.map(m => m.detalle), ['Ana Ruiz → Archivo', 'Archivo → Ana Ruiz'], 'del más nuevo al más viejo');
  assert.equal(v.mov[0].por, 'ANA');
  assert.equal(v.rec[0].por, '');
  assert.equal(L.procTitulo(v), 'Exp. 1310');
  // Un radicado adicional viejo sin RADICADO_DOCUMENTO: el radicado va al inicio del detalle
  const v2 = vista({}, [{ ID: 'B-1', PROCESO: 'P-1310', TIPO: 'Radicado adicional', FECHA: '15/10/2026', DETALLE: '20261103333 · Respuesta del municipio' }]);
  assert.deepEqual(v2.radAd, ['20261103333']);
  // Decisión con nombres cortes (alias) y con claves
  assert.deepEqual(vista({ DECISION: 'Multa / Reparación' }).decision, ['multa', 'reparacion']);
  assert.deepEqual(vista({ DECISION: 'multa·demolicion' }).decision, ['multa', 'demolicion']);
});

test('procVista: personas con apoderado (ROL Apoderado con REPRESENTA) y nombres unidos con « · »', () => {
  const v = vista();
  assert.deepEqual(v.quejosos, [{ id: 'PE-1', nombre: 'Ana Ruiz', doc: '1.012.334.456', tp: '', tel: '310 555 0100', dir: '', correo: '', apo: null }]);
  assert.equal(v.infractores.length, 2);
  assert.deepEqual(v.infractores[0].apo, { id: 'PE-4', nombre: 'Laura Mejía', doc: '1.036.555.210', tp: '254.871', tel: '', correo: '' });
  assert.equal(v.infractores[1].apo, null);
  assert.equal(v.quejoso, 'Ana Ruiz');
  assert.equal(v.infractor, 'Luis Peña · Jhon Jairo Restrepo');
  assert.equal(vista({}, [], []).quejoso, '—');
  // Los apoderados no aparecen como personas propias
  assert.ok(!v.infractores.some(p => p.nombre === 'Laura Mejía'));
});

test('procVista: audiencia pendiente (fecha <= hoy sin RESULTADO) y próxima (fecha > hoy); resultado viejo en el DETALLE', () => {
  const v = vista();
  const por = id => v.rec.find(r => r.id === id);
  assert.equal(por('A-3').pend, true);
  assert.equal(por('A-3').prox, false);
  assert.equal(por('A-4').pend, false, 'es la próxima');
  assert.equal(por('A-4').prox, true);
  assert.equal(por('A-2').pend, false, 'no es audiencia');
  // Una fila vieja con el resultado al inicio del detalle ya tiene resultado
  const v2 = vista({}, [{ ID: 'C-1', PROCESO: 'P-1310', TIPO: 'Audiencia', FECHA: '01/12/2026', DETALLE: 'Se realizó · 9:00 · preside DANIEL PEDRAZA' },
                        { ID: 'C-2', PROCESO: 'P-1310', TIPO: 'Audiencia', FECHA: '02/12/2026', RESULTADO: 'Cancelada' },
                        { ID: 'C-3', PROCESO: 'P-1310', TIPO: 'Visita técnica', FECHA: '03/12/2026', DETALLE: 'Se realizó sin novedad' }]);
  assert.equal(v2.rec[0].resultado, 'Se realizó');
  assert.equal(v2.rec[0].pend, false);
  assert.equal(v2.rec[1].resultado, 'Cancelada');
  assert.equal(v2.rec[2].resultado, '', 'solo las audiencias');
  assert.equal(v2.rec[2].pend, false);
});

test('procVista: acta de la decisión (ACTA_DECISION), fechaRad del primer Radicado, sin datos todo vacío pero presente', () => {
  const acts = ACTS.concat([{ ID: 'A-8', PROCESO: 'P-1310', TIPO: 'Acta de audiencia', FECHA: '11/12/2026', NUMERO_ACTO: '2026-09-060', DETALLE: 'Decisión: multa especial…' }]);
  const v = vista({ DECISION: MULTA, ACTA_DECISION: 'A-8', FECHA_DECISION: '11/12/2026' }, acts);
  assert.equal(v.actaDecision.id, 'A-8');
  assert.equal(v.actaDecision.numero, '2026-09-060');
  assert.equal(v.fechaDec, '11/12/2026');
  assert.equal(vista({ ACTA_DECISION: 'no-existe' }).actaDecision, null);
  assert.equal(vista({ FECHA_RADICADO: '' }, [{ ID: 'Z-1', PROCESO: 'P-1310', TIPO: 'Radicado', FECHA: '05/09/2026' }], []).fechaRad, '05/09/2026', 'sin FECHA_RADICADO, la del primer Radicado');
  assert.equal(vista({ FECHA_RADICADO: '', DE_OFICIO: 'TRUE' }).fechaRad, '02/09/2026', 'PROCESO viene sin fecha pero las actuaciones no');
  assert.equal(vista({ DE_OFICIO: 'TRUE' }).deOficio, true);
  assert.equal(vista({ RADICADO: 'OFICIO-2026-11-003' }).deOficio, true);
  const vacio = L.procVista({}, [], [], HOY);
  assert.deepEqual([vacio.id, vacio.tipo, vacio.carpeta, vacio.estado, vacio.num, vacio.quejoso, vacio.infractor, vacio.actaDecision, vacio.conocido],
                   ['', '', '', '', '', '—', '—', null, '']);
  assert.deepEqual([vacio.decision, vacio.rec, vacio.mov, vacio.radAd, vacio.quejosos, vacio.infractores], [[], [], [], [], [], []]);
  assert.equal(L.procVista(null, null, null, HOY).rec.length, 0);
  assert.equal(L.procVista(PROCESO, null, null, HOY).num, 'A-4 · C-12', 'las actuaciones y las personas pueden no venir');
});

// ───────────────────────────────── Del caso ─────────────────────────────────
test('procTitulo, procTextoDec, procDondeCarpeta: como los rotulos de la maqueta', () => {
  assert.equal(L.procTitulo(vista()), 'Exp. 1310');
  assert.equal(L.procTitulo({ tipo: 'Sin infracción', carpeta: '1311' }), 'Sin infracción');
  assert.equal(L.procTextoDec(vista()), 'Sin decisión');
  assert.equal(L.procTextoDec({ tipo: 'Remitido', decision: [] }), '—');
  assert.equal(L.procTextoDec(vista({ DECISION: 'Multa especial por infracción urbanística / Demolición de obra' })), MULTA + ' + Demolición de obra');
  assert.equal(L.procTextoDec(vista({ DECISION: 'Se abstiene', MOTIVO_ABSTENCION: 'Aportó licencia' })), 'Se abstiene · aportó licencia');
  assert.equal(L.procTextoDec(vista({ DECISION: 'Se abstiene', MOTIVO_ABSTENCION: 'Otro', MOTIVO_ABSTENCION_OTRO: 'Falta de competencia' })), 'Se abstiene · falta de competencia');
  assert.equal(L.procTextoDec(vista({ DECISION: 'Se abstiene', MOTIVO_ABSTENCION: 'Otro', MOTIVO_ABSTENCION_OTRO: '' })), 'Se abstiene · otro');
  assert.equal(L.procDondeCarpeta(vista()), '');
  assert.equal(L.procDondeCarpeta(vista({ CARPETA_EN: '' })), '');
  assert.equal(L.procDondeCarpeta(vista({ CARPETA_EN: 'Apelación' })), 'carpeta en apelación');
  assert.equal(L.procDondeCarpeta(vista({ CARPETA_EN: 'No está en el archivo' })), 'carpeta fuera del archivo');
  assert.equal(L.procDondeCarpeta(vista({ CARPETA_EN: 'Ana Ruiz' })), 'carpeta con Ana Ruiz');
});

test('procNumerales y procMedidasProceso: qué medidas permiten los numerales (art. 135, par. 7)', () => {
  assert.deepEqual(L.procNumerales(vista()), [4, 12]);
  assert.deepEqual(L.procNumerales({ num: '' }), []);
  assert.deepEqual(L.procNumerales({ num: 'B-7 · D-18 · D-23' }), [7, 18, 23]);
  assert.deepEqual(L.procMedidasProceso(vista()), ['multa', 'demolicion', 'construccion', 'remMuebles']);
  assert.deepEqual(L.procMedidasProceso({ num: 'D-18' }), ['suspConstruccion', 'remBienes']);
  assert.deepEqual(L.procMedidasProceso({ num: 'C-9' }), ['multa', 'suspDefinitiva']);
  assert.deepEqual(L.procMedidasProceso({ num: '' }), []);
  assert.deepEqual(L.procMedidasProceso({ num: 'D-22 · A-2' }), ['multa', 'demolicion', 'construccion', 'remMuebles', 'suspConstruccion', 'reparacion'], 'desde el 13 va suspensión de construcción');
  // Constantes
  assert.equal(L.procNOMBRE_NUM['A-4'], 'Sin licencia o caducada');
  assert.equal(L.procDEC.multa, MULTA);
  assert.deepEqual(L.procSOLAS, ['abstiene', 'caducidad', 'archivo']);
  assert.equal(L.procMEDIDAS.length, 9);
  assert.ok(L.procMEDIDAS.every(m => Array.isArray(m) && m.length === 2));
  assert.deepEqual(L.procRESULTADOS_AUDIENCIA, ['Se realizó', 'No compareció el citado', 'Cancelada', 'Reprogramada']);
  assert.deepEqual(L.procDESTINOS_CARPETA_FIJOS, ['Archivo', 'Apelación', 'No está en el archivo']);
  assert.deepEqual(L.procListaNum('a-4 · Z-9 · C-12'), ['C-12'], 'solo los códigos que existen');
  assert.deepEqual(L.procOrdenNum(['C-12', 'A-4']), ['A-4', 'C-12']);
  assert.equal(L.procCodNum('Literal C', 12), 'C-12');
});

test('procApelacionPendiente: hay apelación y no están a la vez la resolución de segunda instancia y su notificación', () => {
  const ap = { rec: [{ tipo: 'Apelación', fecha: '01/12/2026' }] };
  assert.equal(L.procApelacionPendiente(ap), true);
  assert.equal(L.procApelacionPendiente(ap, {}), true);
  assert.equal(L.procApelacionPendiente({ rec: [] }), false);
  assert.equal(L.procApelacionPendiente(vista(CON_MULTA), { ape_fecha: '10/12/2026' }), true, 'la que se va a guardar');
  assert.equal(L.procApelacionPendiente(vista(), { 'a_A-3_res': 'Se realizó', 'a_A-3_repo': 'Sí', 'a_A-3_subs': '1' }), true, 'en subsidio en la audiencia');
  assert.equal(L.procApelacionPendiente({ rec: [] }, { 'a_A-3_subs': '0' }), false);
  assert.equal(L.procApelacionPendiente({ rec: [{ tipo: 'Apelación', fecha: '01/12/2026' }, { tipo: 'Resolución de segunda instancia', fecha: '05/12/2026' }] }), true, 'falta notificarla');
  assert.equal(L.procApelacionPendiente({ rec: [{ tipo: 'Apelación', fecha: '01/12/2026' }, { tipo: 'Resolución de segunda instancia', fecha: '05/12/2026' },
                                                 { tipo: 'Notificación de segunda instancia', fecha: '08/12/2026' }] }), false);
  assert.equal(L.procApelacionPendiente({ rec: [{ tipo: 'Apelación', fecha: '01/12/2026' }, { tipo: 'Resolución de segunda instancia', fecha: '05/12/2026' },
                                                 { tipo: 'Notificación', fecha: '08/12/2026', detalle: 'De qué acto: Segunda instancia' }] }), false, 'fila vieja');
  assert.equal(L.procApelacionPendiente({ decision: ['multa'], rec: [{ tipo: 'Apelación', fecha: '01/12/2026' }, { tipo: 'Remisión al superior' }] }, { seg_fecha: '05/12/2026', not2_fecha: '08/12/2026' }), false, 'se resuelve en este guardado');
});

test('procMotivoNoDuplicidad: término de 60 días concedido, vencido y sin licencia dentro de él', () => {
  const c = fecha => ({ rec: [{ tipo: 'Concesión del término de 60 días', fecha }] });
  assert.equal(L.procMotivoNoDuplicidad({ rec: [] }, HOY), 'No se concedió el término de 60 días (art. 135, par. 2).');
  assert.equal(L.procMotivoNoDuplicidad(c('17/09/2026'), HOY), 'El término de 60 días vence el mié 16/12/2026.');
  assert.equal(L.procMotivoNoDuplicidad(c('01/09/2026'), HOY), '');
  assert.equal(L.procMotivoNoDuplicidad({ rec: [{ tipo: 'Concesión del término de 60 días', fecha: '01/09/2026' }, { tipo: 'Licencia aportada', fecha: '10/11/2026' }] }, HOY),
               'Aportó licencia dentro del término.');
  assert.equal(L.procMotivoNoDuplicidad({ rec: [{ tipo: 'Concesión del término de 60 días', fecha: '01/09/2026' }, { tipo: 'Licencia aportada', fecha: '20/08/2026' }] }, HOY),
               '', 'la licencia es anterior a la concesión');
  assert.equal(L.procMotivoNoDuplicidad(c('abc'), HOY), 'La fecha en que se concedió el término no se lee (debe ir como dd/mm/aaaa).');
});

test('procOtrosQueAplican: qué actos pueden seguir según lo que ya tiene el proceso', () => {
  assert.deepEqual(L.procOtrosQueAplican(vista()), [
    ['Mientras se decide', ['Orden de policía', 'Suspensión de obra', 'Decreto de pruebas', 'Reprogramación de visita']],
    ['Terminar sin decidir el fondo', ['Auto de archivo', 'Caducidad', 'Abstención']],
    ['En cualquier momento', ['Nulidad', 'Notificación', 'Otra']]]);
  const conDec = L.procOtrosQueAplican(vista({ DECISION: MULTA }));
  assert.equal(conDec.length, 1);
  assert.deepEqual(conDec[0], ['Después de la decisión', ['Revocatoria', 'Pérdida de fuerza ejecutoria', 'Nulidad', 'Notificación', 'Otra']]);
  const susp = L.procOtrosQueAplican(vista({}, [{ ID: 'S-1', PROCESO: 'P-1310', TIPO: 'Suspensión de obra', FECHA: '01/10/2026', DETALLE: 'Suspendida la obra' }]));
  assert.ok(susp[2][1].includes('Levantamiento de sellos'));
});

// ───────────────────────────────── Avisos y pendientes ─────────────────────────────────
test('procAvisos: audiencia sin resultado sale (ámbar, «Anotar», agenda) y no sale cuando todas tienen resultado', () => {
  const a = L.procAvisos(vista(), HOY);
  assert.equal(a.length, 1);
  assert.deepEqual(a[0], { tipo: 'audienciaSinResultado', id: 'A-3', fecha: '11/12/2026', c: 'ambar', corto: 'Audiencia sin resultado', largo: 'Falta el resultado de la audiencia del 11/12/2026.', accion: 'Anotar', seccion: 'agenda' });
  const delDia = L.procVista(PROCESO, [], [], '11/12/2026', [{ idCupo: 'C', fecha: '11/12/2026' }]);
  assert.equal(delDia.rec[0].pend, true, 'se puede anotar hoy');
  assert.deepEqual(L.procAvisos(delDia, '11/12/2026'), []);
  assert.equal(L.procAvisos(delDia, '12/12/2026')[0].tipo, 'audienciaSinResultado', 'desde el sábado');
  const acts = [{ ID: 'C-1', PROCESO: 'P-1310', TIPO: 'Audiencia', FECHA: '11/12/2026', RESULTADO: 'Se realizó' }];
  assert.deepEqual(L.procAvisos(vista({}, acts), HOY), []);
  assert.deepEqual(L.procAvisos(vista({}, [{ ID: 'C-2', PROCESO: 'P-1310', TIPO: 'Audiencia', FECHA: '18/12/2026' }]), HOY), [], 'la próxima no cuenta');
  assert.deepEqual(L.procAvisos(vista(), null), []);
  assert.deepEqual(L.procAvisos(null, HOY), []);
});

test('procAvisos: remitir la apelación al superior en 2 días hábiles (vence hoy / falta 1 día / vencido) y no sale si ya se remitió o si ya hay resolución', () => {
  const ap = fecha => [{ ID: 'X', PROCESO: 'P-1310', TIPO: 'Apelación', FECHA: fecha }];
  const a = L.procAvisos(vista({}, ap('10/12/2026')), HOY);
  assert.equal(a.length, 1);
  assert.deepEqual(a[0], { tipo: 'remitirApelacion', fecha: '14/12/2026', c: 'rojo', corto: 'Remitir apelación · vence hoy', largo: 'Remitir la apelación al superior antes del lun 14/12/2026.', accion: 'Registrar', seccion: 'recursos' });
  assert.equal(L.procAvisos(vista({}, ap('11/12/2026')), HOY)[0].corto, 'Remitir apelación · falta 1 día');
  const vencido = L.procAvisos(vista({}, ap('07/12/2026')), HOY);
  assert.equal(vencido[0].c, 'rojo');
  assert.equal(vencido[0].corto, 'Remitir apelación · vencido');
  assert.equal(vencido[0].largo, 'Remitir la apelación al superior venció el jue 10/12/2026.', 'el 8 de diciembre es festivo');
  const remitida = ap('10/12/2026').concat([{ ID: 'X2', PROCESO: 'P-1310', TIPO: 'Remisión al superior', FECHA: '11/12/2026' }]);
  assert.deepEqual(L.procAvisos(vista({}, remitida), HOY), []);
  // Una resolución de segunda instancia también lo apaga: si el superior ya resolvió, la apelación llegó
  const resuelta = ap('10/12/2026').concat([{ ID: 'X3', PROCESO: 'P-1310', TIPO: 'Resolución de segunda instancia', FECHA: '11/12/2026' }]);
  assert.deepEqual(L.procAvisos(vista({}, resuelta), HOY).map(a => a.tipo), ['segundaSinNotificacion']);
});

function concesion(fecha) {
  return [{ TIPO: 'Audiencia', FECHA: fecha, RESULTADO: 'Se realizó' },
    { TIPO: 'Concesión del término de 60 días', FECHA: fecha, DETALLE: 'Para solicitar el reconocimiento (art. 135, par. 2)' }];
}

test('procAvisos: término de 60 días para pedir el reconocimiento (solo cuando faltan 10 días o menos)', () => {
  const actos = concesion('17/09/2026');
  const a = L.procAvisos(vista({}, actos), HOY);
  assert.equal(a.length, 1);
  assert.deepEqual(a[0], { tipo: 'termino60', fecha: '16/12/2026', c: 'ambar', corto: 'Término de 60 días · faltan 2 días', largo: 'Término de 60 días para pedir el reconocimiento: vence el mié 16/12/2026.', accion: '', seccion: 'decision' });
  assert.deepEqual(L.procAvisos(vista({}, actos), '30/11/2026'), [], 'faltan 11 hábiles');
  assert.equal(L.procAvisos(vista({}, actos), '01/12/2026')[0].c, 'ambar', 'faltan 10 hábiles');
  assert.deepEqual(L.procAvisos(vista(CON_MULTA, actos), HOY), a, 'sigue con decisión');
  assert.deepEqual(L.procAvisos(vista({ ESTADO: 'Cerrado' }, actos), HOY), [], 'proceso cerrado');
  assert.deepEqual(L.procAvisos(vista({ NUMERALES: 'A-3' }, actos), HOY), []);
  assert.deepEqual(L.procAvisos(vista({}, actos.slice(1)), HOY), [], 'sin audiencia');
  assert.deepEqual(L.procAvisos(vista({}, [{ ...actos[0], RESULTADO: 'Cancelada' }, actos[1]]), HOY), []);
  const vencido = L.procAvisos(vista({}, concesion('01/09/2026')), HOY);
  assert.equal(vencido[0].c, 'rojo');
  assert.equal(vencido[0].corto, 'Término de 60 días · vencido');
  assert.equal(vencido[0].largo, 'Término de 60 días para pedir el reconocimiento: venció el vie 27/11/2026.');
});

test('procAvisos: revisar duplicidad desde el vencimiento, una sola vez y exclusivamente con multa vigente', () => {
  const avisos = (extra, p = CON_MULTA) => L.procAvisos(vista(p, concesion('17/09/2026').concat(extra)), '16/12/2026');
  assert.deepEqual(avisos([]).map(a => [a.tipo, a.c]), [['termino60', 'rojo'], ['revisarDuplicidad', 'ambar']]);
  assert.deepEqual(avisos([], {}).map(a => a.tipo), ['termino60']);
  assert.deepEqual(avisos([{ TIPO: 'Acta de ejecutoria', FECHA: '10/12/2026' }], { ...CON_MULTA, ESTADO: 'Cerrado' })
    .map(a => a.tipo), ['revisarDuplicidad'], 'la ejecutoria cierra el proceso pero subsiste la multa');
  for (const TIPO of ['Duplicidad de la multa', 'Pérdida de fuerza ejecutoria']) {
    assert.deepEqual(avisos([{ TIPO, FECHA: '16/12/2026' }]).map(a => a.tipo), ['termino60']);
  }
  for (const TIPO of ['Licencia aportada', 'Reconocimiento', 'Reconocimiento aportado']) {
    assert.deepEqual(avisos([{ TIPO, FECHA: '14/12/2026' }]), []);
  }
  assert.equal(avisos([{ TIPO: 'Otra', DETALLE: 'Solicitud de reconocimiento', FECHA: '14/12/2026' }]).length, 2);
  assert.deepEqual(avisos([{ TIPO: 'Otra', DETALLE: 'Reconocimiento otorgado · 234', FECHA: '14/12/2026' }]), []);
});

test('procAvisos: cobro coactivo = decisión + 116 días (vence hoy / vencido / faltan N) y no sale sin multa, pagada, en apelación o ya remitida', () => {
  const d = (cambios, acts) => L.procAvisos(vista(Object.assign({ DECISION: MULTA }, cambios), acts || []), HOY);
  const hoy = d({ FECHA_DECISION: '20/08/2026' });
  assert.equal(hoy.length, 1);
  assert.deepEqual(hoy[0], { tipo: 'cobroCoactivo', fecha: '14/12/2026', c: 'rojo', corto: 'Cobro coactivo · vence hoy', largo: 'Enviar a cobro coactivo: vence el lun 14/12/2026.', accion: 'Registrar', seccion: 'cobro' });
  assert.equal(d({ FECHA_DECISION: '04/09/2026' })[0].c, 'ambar', 'exactamente 15 días antes');
  const antes = d({ FECHA_DECISION: '11/08/2026' });
  assert.equal(antes[0].c, 'rojo');
  assert.equal(antes[0].corto, 'Cobro coactivo vencido');
  assert.equal(antes[0].largo, 'Enviar a cobro coactivo: venció el sáb 05/12/2026, hace 9 días.');
  assert.match(d({ FECHA_DECISION: '19/08/2026' })[0].largo, /hace 1 día\.$/);
  assert.equal(d({ FECHA_DECISION: '21/08/2026' })[0].corto, 'Cobro coactivo · falta 1 día');
  assert.equal(d({ FECHA_DECISION: '01/09/2026' })[0].corto, 'Cobro coactivo · faltan 12 días');
  assert.deepEqual(d({ FECHA_DECISION: '05/09/2026' }), [], 'todavía faltan más de 15 días (vence el 30/12)');
  assert.deepEqual(d({ FECHA_DECISION: '20/08/2026', PAGO: 'TOTAL' }), []);
  assert.deepEqual(d({ FECHA_DECISION: '20/08/2026', ESTADO: 'En apelación' }), []);
  assert.deepEqual(d({ FECHA_DECISION: '20/08/2026' }, [{ ID: 'C-9', PROCESO: 'P-1310', TIPO: 'Remisión a cobro coactivo', FECHA: '01/12/2026' }]), []);
  assert.deepEqual(d({ DECISION: 'Demolición de obra', FECHA_DECISION: '20/08/2026' }), [], 'sin multa no hay cobro');
  assert.deepEqual(d({ FECHA_DECISION: '' }), [], 'sin fecha de decisión no se cuenta');
  // La fecha es la del acta donde consta la decisión
  assert.equal(L.procAvisos(vista({ DECISION: MULTA, ACTA_DECISION: 'A-8', FECHA_DECISION: '01/01/2026' }, [{ ID: 'A-8', PROCESO: 'P-1310', TIPO: 'Acta de audiencia', FECHA: '20/08/2026' }]), HOY)[0].corto, 'Cobro coactivo · vence hoy');
});

test('Segunda instancia: solo la notificación correspondiente habilita el cobro desde la decisión original', () => {
  const p = { ...CON_MULTA, FECHA_DECISION: '20/08/2026', ESTADO: 'Cerrado' };
  const actos = [{ TIPO: 'Apelación', FECHA: '21/08/2026' },
    { TIPO: 'Notificación de segunda instancia', FECHA: '02/09/2026' },
    { TIPO: 'Resolución de segunda instancia', FECHA: '11/12/2026', RESULTADO: 'Confirma la decisión' }];
  const pendiente = vista(p, actos);
  assert.deepEqual(L.procAvisos(pendiente, HOY).map(a => a.tipo), ['segundaSinNotificacion']);
  assert.deepEqual(L.procPendientes(pendiente), []);
  assert.deepEqual(L.procAvisos(vista(p, actos.slice(0, 1)), HOY).map(a => a.tipo), ['remitirApelacion']);
  for (const n of [{ TIPO: 'Notificación de segunda instancia' }, { TIPO: 'Notificación', DETALLE: 'De qué acto: Segunda instancia' }]) {
    const v = vista(p, actos.concat({ ...n, FECHA: '14/12/2026' }));
    assert.deepEqual(L.procPendientes(v), ['cobro']);
    assert.deepEqual(L.procAvisos(v, HOY).map(a => [a.tipo, a.fecha]), [['cobroCoactivo', '14/12/2026']]);
  }
});

test('Pago parcial: saldo positivo, cubierto, pago total y cobro remitido', () => {
  const p = { ...CON_MULTA, ESTADO: 'Cerrado', PAGO: 'PARCIAL', PAGO_VALOR: '$ 1.200.000', PAGO_FECHA: '10/12/2026' };
  const v = vista(p, []);
  const avisos = L.avisosSustanciador({ procesos: [v, v], hoy: HOY });
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].tipo, 'pagoParcial');
  assert.match(avisos[0].texto, /3\.800\.000/);
  assert.equal(avisos[0].fecha, p.PAGO_FECHA);
  for (const cambio of [{ PAGO: 'TOTAL' }, { PAGO_VALOR: '5000000' }, { PAGO_VALOR: '5100000' }, { DECISION: 'Archivo' }]) {
    const pagado = vista({ ...p, ...cambio, FECHA_DECISION: '20/08/2026' }, []);
    assert.deepEqual(L.procAvisos(pagado, HOY), []);
    assert.deepEqual(L.procPendientes(pagado), []);
  }
  assert.deepEqual(L.procPendientes(vista(p, [{ TIPO: 'Remisión a cobro coactivo', FECHA: '11/12/2026' }])), []);
});

test('procPendientes: lo que queda pendiente en un proceso cerrado', () => {
  assert.deepEqual(L.procPendientes(vista()), [], 'abierto');
  assert.deepEqual(L.procPendientes(vista({ ESTADO: 'Cerrado', DECISION: MULTA })), ['cobro'], 'la multa no es una medida que cumplir');
  assert.deepEqual(L.procPendientes(vista({ ESTADO: 'Cerrado', DECISION: MULTA, PAGO: 'TOTAL' })), []);
  assert.deepEqual(L.procPendientes(vista({ ESTADO: 'Cerrado', DECISION: 'Demolición de obra' })), ['cumplimiento']);
  const verificada = [{ ID: 'C-1', PROCESO: 'P-1310', TIPO: 'Verificación de cumplimiento', FECHA: '01/12/2026', RESULTADO: 'Cumplió' }];
  assert.deepEqual(L.procPendientes(vista({ ESTADO: 'Cerrado', DECISION: 'Demolición de obra' }, verificada)), []);
  const vieja = [{ ID: 'C-1', PROCESO: 'P-1310', TIPO: 'Verificación de cumplimiento', FECHA: '01/12/2026', DETALLE: 'Demolición de obra · Cumplió' }];
  assert.deepEqual(L.procPendientes(vista({ ESTADO: 'Cerrado', DECISION: 'Demolición de obra' }, vieja)), []);
  const noCumplio = [{ ID: 'C-1', PROCESO: 'P-1310', TIPO: 'Verificación de cumplimiento', FECHA: '01/12/2026', RESULTADO: 'No cumplió' }];
  assert.deepEqual(L.procPendientes(vista({ ESTADO: 'Cerrado', DECISION: 'Demolición de obra' }, noCumplio)), ['cumplimiento']);
  assert.deepEqual(L.procPendientes(vista({ ESTADO: 'Cerrado', DECISION: 'Archivo' })), []);
  assert.deepEqual(L.procPendientes({ tipo: 'Sin infracción', estado: 'Cerrado', decision: ['multa'] }), []);
});

test('Atención conserva cada orden sin verificar, incluso en un proceso cerrado y con verificaciones ambiguas', () => {
  const p = { DECISION: 'Demolición / Construcción', FECHA_DECISION: '01/12/2026', ESTADO: 'Cerrado' };
  const ver = { TIPO: 'Verificación de cumplimiento', FECHA: '04/12/2026', RESULTADO: 'Cumplió' };
  const dem = { ...ver, DETALLE: 'Demolición de obra · Cumplió' };
  const ordenes = (...actos) => L.avisosSustanciador({ procesos: [vista(p, actos)], hoy: HOY }).map(a => a.ref.medida);
  assert.deepEqual(ordenes(ver), ['demolicion', 'construccion']);
  assert.deepEqual(ordenes(dem, ver), ['construccion']);
  assert.deepEqual(ordenes({ ...dem, RESULTADO: 'No cumplió' }), ['demolicion', 'construccion']);
  assert.deepEqual(L.procPendientes(vista(p, [dem])), ['cumplimiento']);
  const antigua = { ...ver, RESULTADO: '', DETALLE: L.procDEC.construccion + ' · Cumplió' };
  assert.deepEqual(ordenes(dem, antigua), []);
  assert.deepEqual(L.procPendientes(vista(p, [dem, antigua])), []);
  assert.deepEqual(ordenes({ TIPO: 'Pérdida de fuerza ejecutoria', DETALLE: 'Demolición de obra' }), ['construccion']);
  assert.deepEqual(ordenes({ TIPO: 'Resolución de segunda instancia', FECHA: '11/12/2026', RESULTADO: 'Revoca la demolición' },
    { TIPO: 'Notificación de segunda instancia', FECHA: '11/12/2026' }), ['construccion']);
});

test('Revocación o pérdida de fuerza ejecutoria retiran las órdenes, el cobro y el saldo', () => {
  const p = { ...CON_MULTA, DECISION: 'Multa / Demolición', ESTADO: 'Cerrado', FECHA_DECISION: '20/08/2026',
    PAGO: 'PARCIAL', PAGO_VALOR: '1000000' };
  for (const baja of [{ TIPO: 'Pérdida de fuerza ejecutoria' },
    { TIPO: 'Resolución de segunda instancia', RESULTADO: 'Revoca la decisión' },
    { TIPO: 'Resolución de segunda instancia', DETALLE: 'Resolución 123 · Revoca la decisión' }]) {
    const v = vista(p, [{ ...baja, FECHA: '01/12/2026' }, { TIPO: 'Notificación de segunda instancia', FECHA: '02/12/2026' }]);
    assert.deepEqual(L.procPendientes(v), []);
    assert.deepEqual(L.avisosSustanciador({ procesos: [v], hoy: HOY }), []);
  }
});

const CITA_AVISO = { idCupo: 'c1', estado: 'RESERVADO', fecha: '14/12/2026', sustanciador: 'Víctor Ruiz', radicado: 'R-1' };
const VISITA_AVISO = { _idx: 5, ID_VISITA: 'v1', RADICADO: 'R-1' };

test('Documentos desde cinco hábiles y urgentes a tres, con fin de semana y festivo del 8 de diciembre', () => {
  const nivel = fecha => L.avisosSustanciador({ audiencias: [{ ...CITA_AVISO, fecha }], visitas: [VISITA_AVISO],
    sustanciador: 'VICTOR HUGO RUIZ LOPEZ', hoy: '04/12/2026' }).map(a => a.nivel);
  assert.deepEqual(nivel('03/12/2026'), []);
  assert.deepEqual(nivel('04/12/2026'), ['urgente']);
  assert.deepEqual(nivel('10/12/2026'), ['urgente'], '3 hábiles');
  assert.deepEqual(nivel('11/12/2026'), ['porHacer'], '4 hábiles');
  assert.deepEqual(nivel('14/12/2026'), ['porHacer'], '5 hábiles');
  assert.deepEqual(nivel('15/12/2026'), [], '6 hábiles');
});

test('Documentos: prima ID_VISITA, luego radicado u orden. Basta cualquiera de los documentos', () => {
  const avisos = (c, ...filas) => L.avisosSustanciador({ hoy: HOY, audiencias: [{ ...CITA_AVISO, ...c }], visitas: filas });
  const otra = { ...VISITA_AVISO, _idx: 8, ID_VISITA: 'v2', LINK_XLSX_ACTA: 'archivo' };
  assert.deepEqual(avisos({ idVisita: 'v1' }, VISITA_AVISO, otra)[0].ref, { idCupo: 'c1', idVisita: 'v1', fila: 5 });
  assert.deepEqual(avisos({}, VISITA_AVISO, otra), [], 'la más reciente del radicado');
  assert.deepEqual(avisos({ estado: 'LIBRE' }, VISITA_AVISO), []);
  assert.deepEqual(avisos({ radicado: 'R-3' }, VISITA_AVISO), [], 'sin visita no se supone que falten documentos');
  const orden = { ...VISITA_AVISO, 'N° ORDEN DE POLICIA': '2026-09-010' };
  assert.equal(avisos({ radicado: '', ordenPolicia: '2026-9-10' }, orden)[0].tipo, 'faltaActaInforme');
  for (const campo of ['LINK_XLSX_ACTA', 'LINK_PDF_ACTA', 'LINK_DOCX_INFORME']) {
    assert.deepEqual(avisos({}, { ...orden, [campo]: 'archivo' }), [], 'aunque falte la orden escaneada');
  }
});

test('Inspección decretada: una por caso, hasta programarla con fecha y hora', () => {
  const f = { ...VISITA_AVISO, INSPECCION_DECRETADA: '11/12/2026 · VÍCTOR RUIZ' };
  const agendada = { _idx: 8, RADICADO: 'R-1', DILIGENCIA: 'INSPECCIÓN AL LUGAR', 'ESTADO VISITA': 'ASIGNADO',
    'FECHA ASIGNACION VISITA': '18/12/2026', HORA_PROGRAMADA: '9:00AM' };
  const avisos = (sustanciador, adicional) => L.avisosSustanciador({ hoy: HOY, sustanciador, visitas: [f, { ...f, _idx: 7 }, adicional] });
  assert.deepEqual(avisos('Víctor Ruiz', { ...agendada, HORA_PROGRAMADA: '' }).map(a => [a.tipo, a.fecha, a.ref.idVisita]),
    [['inspeccionSinProgramar', '11/12/2026', 'v1']]);
  assert.deepEqual(avisos('Víctor Ruiz', agendada), []);
  assert.deepEqual(avisos('Ana Ruiz', {}), []);
});

test('Primera citación y reprogramación: se cruzan el recorrido y los cupos sin modificar los datos', () => {
  const c = { ...CITA_AVISO, radicado: PROCESO.RADICADO, fecha: '16/12/2026' };
  const previa = { TIPO: 'Audiencia', FECHA: '11/12/2026', RESULTADO: 'Reprogramada' };
  const tipos = (actos, audiencias, cambios) => {
    const datos = { procesos: [vista(cambios, actos)], audiencias, hoy: HOY };
    const copia = structuredClone(datos);
    const avisos = L.avisosSustanciador(datos);
    assert.deepEqual(datos, copia);
    return avisos.map(a => a.tipo);
  };
  assert.deepEqual(tipos([], [c]), ['comprobarCitacion']);
  // La citación entregada en campo: el cupo trae al citado o la visita la fecha de citación.
  assert.deepEqual(tipos([], [{ ...c, citado: 'Persona citada' }]), []);
  assert.ok(!L.avisosSustanciador({ procesos: [vista(undefined, [])], audiencias: [c], hoy: HOY,
    visitas: [{ RADICADO: PROCESO.RADICADO, 'FECHA CITACION': c.fecha }] }).some(a => a.tipo === 'comprobarCitacion'));
  assert.deepEqual(tipos([ACTS[1]], [c]), []);
  assert.deepEqual(tipos([previa], []), ['reprogramadaSinFecha']);
  assert.deepEqual(tipos([previa], [], { ESTADO: 'Cerrado' }), []);
  assert.deepEqual(tipos([previa], [{ ...c, estado: 'LIBRE' }]), ['reprogramadaSinFecha']);
  assert.deepEqual(tipos([previa], [c]), []);
  assert.deepEqual(tipos([ACTS[3], previa], []), []);
  assert.deepEqual(tipos([ACTS[3]], []), ['comprobarCitacion']);
  assert.deepEqual(tipos([], [{ ...c, fecha: '11/12/2026' }]), ['audienciaSinResultado']);
  assert.deepEqual(tipos([previa], [{ ...c, radicado: 'R-2' }]), ['reprogramadaSinFecha']);
});

test('El cupo ya anotado no repite el aviso y el resultado de hoy retira el pendiente documental', () => {
  const c = { ...CITA_AVISO, hora: '9:00AM' };
  const proceso = { ...PROCESO, RADICADO: c.radicado };
  const datos = { hoy: HOY, visitas: [VISITA_AVISO], audiencias: [c] };
  const tipos = actuaciones => L.avisosSustanciador({ ...datos,
    procesos: [L.procVista(proceso, actuaciones, [], HOY, [c])] }).map(a => a.tipo);
  assert.deepEqual(tipos([]), ['faltaActaInforme', 'comprobarCitacion']);
  assert.deepEqual(tipos([{ TIPO: 'Audiencia', FECHA: c.fecha, RESULTADO: 'Se realizó' }]), []);
});

test('El vencimiento marca en rojo el expediente y conserva los plazos en Por hacer', () => {
  const v = vista({ ...CON_MULTA, FECHA_DECISION: '22/08/2026' }, concesion('17/09/2026'));
  const datos = { hoy: '16/12/2026', procesos: [v] };
  assert.deepEqual(L.procAvisos(v, datos.hoy).map(a => a.c), ['rojo', 'ambar', 'rojo']);
  const avisos = L.avisosSustanciador(datos);
  assert.deepEqual(avisos.map(a => a.tipo), ['termino60', 'revisarDuplicidad', 'cobroCoactivo']);
  assert.ok(avisos.every(a => a.nivel === 'porHacer' && a.fecha === datos.hoy));
});

test('Atención: urgentes primero, luego fecha, un aviso por caso y motivo y filtro por responsable', () => {
  const v = vista({ SUSTANCIADOR: 'Juanse Pinzón' }, [{ TIPO: 'Apelación', FECHA: '14/12/2026' }]);
  const otro = vista({ ID: 'p2', SUSTANCIADOR: 'Víctor Ruiz', ESTADO: 'Cerrado', DECISION: 'Demolición', FECHA_DECISION: '01/12/2026' }, []);
  const datos = { procesos: [otro, v], visitas: [VISITA_AVISO], hoy: HOY,
    audiencias: [{ ...CITA_AVISO, fecha: '18/12/2026', idCupo: 'c2' }, CITA_AVISO] };
  const avisos = sustanciador => L.avisosSustanciador({ ...datos, sustanciador });
  assert.deepEqual(avisos('').map(a => [a.nivel, a.tipo, a.fecha]), [
    ['urgente', 'faltaActaInforme', '14/12/2026'], ['urgente', 'remitirApelacion', '16/12/2026'],
    ['porHacer', 'verificarCumplimiento', '01/12/2026']
  ]);
  assert.deepEqual(avisos('Juan Pinzon').map(a => a.ref), [{ idProceso: v.id }]);
  assert.deepEqual(avisos('Víctor Ruiz').map(a => a.tipo), ['faltaActaInforme', 'verificarCumplimiento']);
  assert.deepEqual(avisos('Otra Persona'), []);
  assert.deepEqual(L.avisosSustanciador({ ...datos, hoy: '31/02/2026' }), []);
});

test('procFiltrar: por texto sin tildes ni mayúsculas (carpeta, radicado, radicado adicional, dirección, barrio, personas, números de acto) y por tipo, estado, aviso, sustanciador y carpeta', () => {
  const acts = ACTS.concat([{ ID: 'A-5', PROCESO: 'P-1310', TIPO: 'Radicado adicional', FECHA: '15/10/2026', RADICADO_DOCUMENTO: '20261102222' }]);
  const lista = [
    vista({ CARPETA: '1310', CARPETA_EN: 'Ana Ruiz' }, acts),
    vista({ ID: 'P-2', CARPETA: '1311', ESTADO: 'Cerrado', RADICADO: '20261102001', SUSTANCIADOR: 'MARÍA GÓMEZ', BARRIO: 'Belén', HECHOS: 'x', DIRECCION_OBRA: 'CL 80 # 10-05' }, [], [PERSONAS[0]]),
    vista({ ID: 'P-3', TIPO: 'Sin infracción', CARPETA: 'VV-7', ESTADO: 'Cerrado', RADICADO: '', DIRECCION_OBRA: '', BARRIO: '' }, [], [])
  ];
  const f = (filtros, vs) => L.procFiltrar(vs || lista, filtros, HOY).map(v => v.id);
  assert.deepEqual(f({ q: 'peña' }), ['P-1310']);
  assert.deepEqual(f({ q: 'PENA' }), ['P-1310'], 'la tilde no importa');
  assert.deepEqual(f({ q: 'CR 56' }), ['P-1310'], 'dirección');
  assert.deepEqual(f({ q: 'belen' }), ['P-2'], 'barrio');
  assert.deepEqual(f({ q: '20261102222' }), ['P-1310'], 'radicado adicional');
  assert.deepEqual(f({ q: '2026-09-045' }), ['P-1310'], 'número de acto');
  assert.deepEqual(f({ q: '20261071310' }), ['P-1310'], 'radicado');
  assert.deepEqual(f({ q: 'ruiz' }), ['P-1310', 'P-2'], 'quejoso en uno, carpeta en el otro');
  assert.deepEqual(f({ q: 'exp' }), [], 'el título no se busca');
  assert.deepEqual(f({ q: '  laurEles  ' }), ['P-1310'], 'espacios de más');
  assert.deepEqual(f({ tipo: 'Sin infracción' }), ['P-3']);
  assert.deepEqual(f({ estado: 'Cerrado' }), ['P-2', 'P-3']);
  assert.deepEqual(f({ aviso: true }), ['P-1310'], 'solo el 1310 tiene avisos');
  assert.deepEqual(f({ sus: 'MARÍA GÓMEZ' }), ['P-2'], 'tal como viene de la hoja, como en la maqueta');
  assert.deepEqual(f({ carpeta: 'Ana Ruiz' }), ['P-1310']);
  assert.deepEqual(f({ q: '131', estado: 'Cerrado' }), ['P-2'], 'se combinan');
  assert.deepEqual(L.procFiltrar(lista, {}, HOY).length, 3);
  assert.deepEqual(L.procFiltrar(lista, null, HOY).length, 3);
  assert.deepEqual(L.procFiltrar(null, { q: 'x' }, HOY), []);
});

test('Datos del Excel por revisar: etiqueta del campo, renglones de la ficha, conteo por caso y filtro «Con datos por revisar»', () => {
  assert.equal(L.procEtiquetaCampo('FECHA_RADICADO'), 'Fecha de radicado');
  assert.equal(L.procEtiquetaCampo('RADICADO'), 'Radicado');
  assert.equal(L.procEtiquetaCampo('NUMERALES'), 'Numerales');
  assert.equal(L.procEtiquetaCampo('FECHA'), 'Fecha de la audiencia');
  assert.equal(L.procEtiquetaCampo('DECISION'), 'Decisión');
  assert.equal(L.procEtiquetaCampo('CARPETA'), 'Carpeta');
  assert.equal(L.procEtiquetaCampo('fecha_radicado'), 'Fecha de radicado', 'sin mayúsculas también');
  assert.equal(L.procEtiquetaCampo(' MOTIVO_ABSTENCION_OTRO '), 'MOTIVO_ABSTENCION_OTRO', 'otro → tal cual');
  assert.equal(L.procEtiquetaCampo(''), '');
  assert.equal(L.procEtiquetaCampo(undefined), '');
  const filas = [
    { ID: 'IMP-N1', PROCESO: 'P-1', CAMPO: 'FECHA_RADICADO', MOTIVO: 'no es una fecha', ORIGINAL: '32/13/2026', HOJA_ORIGEN: 'PROCESOS', FILA_ORIGEN: '88' },
    { ID: 'IMP-N2', PROCESO: 'P-1', CAMPO: 'OTRO_CAMPO', MOTIVO: '', ORIGINAL: '', HOJA_ORIGEN: '', FILA_ORIGEN: '' },
    { ID: '', PROCESO: 'P-1', CAMPO: 'CARPETA' },
  ];
  assert.deepEqual(L.procPendientesVista(filas), [
    { id: 'IMP-N1', campo: 'Fecha de radicado', original: '32/13/2026', motivo: 'no es una fecha', origen: 'Fila 88 de PROCESOS' },
    { id: 'IMP-N2', campo: 'OTRO_CAMPO', original: '', motivo: '', origen: '' },
  ], 'sin ID no se muestra (no se podría marcar)');
  assert.deepEqual(L.procPendientesVista(null), []);
  assert.deepEqual(L.procPendientesVista(undefined), []);
  assert.deepEqual(L.procPendientesVista('x'), []);
  // procViews: cada vista lleva `revisar` solo si tiene; procVista sola no cambia.
  const data = { procesos: [{ ID: 'P-1', CARPETA: '1' }, { ID: 'P-2', CARPETA: '2' }], pendientes: { 'P-1': filas, 'P-2': [] } };
  const views = L.procViews(data, HOY);
  assert.equal(views[0].revisar, 3, 'cuenta las filas del backend, no las mostrables');
  assert.equal(views[1].revisar, undefined, 'sin pendientes no lleva la marca');
  assert.deepEqual(L.procViews({ procesos: [{ ID: 'P-1' }] }, HOY)[0], L.procVista({ ID: 'P-1' }, [], [], HOY, []), 'sin pendientes, igual que procVista');
  assert.equal(L.procViews({ procesos: [{ ID: 'P-1' }], pendientes: null }, HOY)[0].revisar, undefined);
  // El filtro.
  assert.deepEqual(L.procFiltrar(views, { revisar: true }, HOY).map(v => v.id), ['P-1']);
  assert.deepEqual(L.procFiltrar(views, { revisar: false }, HOY).map(v => v.id), ['P-1', 'P-2']);
  assert.deepEqual(L.procFiltrar(views, { revisar: true, tipo: 'Sin infracción' }, HOY), [], 'se combina con los demás');
  assert.deepEqual(L.procFiltrar(views, { revisar: true, q: '2' }, HOY), []);
});

// ───────────────────────────────── procPlan: faltas ─────────────────────────────────
test('procPlan: sin cambios no hay nada que guardar', () => {
  const v = vista();
  const p = L.procPlan(v, {}, HOY);
  assert.deepEqual([p.faltas, p.nuevas, p.resumen], [[], [], []]);
  assert.deepEqual(p.datos, {});
  assert.equal(p.personas, null);
  assert.equal(p.hay, false);
  assert.equal(p.dec, null);
  // Un borrador con los mismos valores que la vista tampoco es un cambio
  const p2 = L.procPlan(v, { dc_obs: '', dc_sus: 'DANIEL PEDRAZA', per: { q: v.quejosos, i: v.infractores }, otros: [{}], 'a_A-4_res': '' }, HOY);
  assert.equal(p2.hay, false);
  assert.deepEqual(p2.faltas, []);
  assert.deepEqual(L.procPlan(v, null, HOY).datos, {});
});

test('procPlan: fecha posterior a hoy, fecha que no se lee y fecha que falta', () => {
  const F = 'Acta de ejecutoria: la fecha no puede ser posterior a hoy.';
  let p = L.procPlan(vista(CON_MULTA), { eje_fecha: '15/12/2026' }, HOY);
  assert.deepEqual(falta(p, F), { t: F, k: 'eje_fecha', s: 'firmeza' });
  assert.equal(p.nuevas.length, 0);
  assert.equal(falta(L.procPlan(vista(CON_MULTA), { eje_fecha: '15/12/2026' }, '14/12/2026'), F).t, F, 'hoy también entra como texto');
  assert.equal(falta(L.procPlan(vista(CON_MULTA), { eje_fecha: '14/12/2026' }, HOY), F), undefined);
  assert.equal(falta(L.procPlan(vista(CON_MULTA), { eje_fecha: '31/02/2026' }, HOY), 'Acta de ejecutoria: escribe la fecha como dd/mm/aaaa.').k, 'eje_fecha');
  assert.equal(falta(L.procPlan(vista(CON_MULTA), { eje_fecha: '1/12/2026' }, HOY), 'Acta de ejecutoria: escribe la fecha como dd/mm/aaaa.').k, 'eje_fecha');
  assert.equal(falta(L.procPlan(vista(CON_MULTA), { per_doc: 'Oficio 12', per_fecha: '' }, HOY), 'Cobro persuasivo: escribe la fecha.').k, 'per_fecha');
  assert.equal(falta(L.procPlan(vista(CON_MULTA), { per_doc: 'Oficio 12', per_fecha: '' }, HOY), 'Cobro persuasivo: escribe la fecha.').s, 'cobro');
  // Solo con la fecha ya hace falta el valor del pago; un acto con solo el documento pide la fecha; vacío, nada
  assert.equal(L.procPlan(vista(), { per_fecha: '' }, HOY).hay, false);
});

test('procPlan: decisión sin motivo de abstención, multa sin valor, medida no prevista y decisión que va sola combinada', () => {
  let p = L.procPlan(vista(), { dec_abstiene: '1', dec_fecha: '11/12/2026' }, HOY);
  assert.equal(falta(p, 'Decisión final: elige el motivo por el que se abstiene.').k, 'dec_mot');
  assert.equal(falta(p, 'Decisión final: elige el motivo por el que se abstiene.').s, 'decision');
  assert.equal(falta(L.procPlan(vista(), { dec_abstiene: '1', dec_mot: 'Otro', dec_fecha: '11/12/2026' }, HOY), 'Decisión final: escribe el motivo.').k, 'dec_otro');
  assert.equal(falta(L.procPlan(vista(), { dec_abstiene: '1', dec_mot: 'Lo que sea', dec_fecha: '11/12/2026' }, HOY), 'Decisión final: «Lo que sea» no es un motivo válido para abstenerse.').k, 'dec_mot');
  p = L.procPlan(vista(), { dec_multa: '1', dec_fecha: '11/12/2026' }, HOY);
  assert.equal(falta(p, 'Decisión final: escribe el valor de la multa.').k, 'dec_valor');
  assert.equal(acto(p, 'Acta de audiencia'), undefined);
  p = L.procPlan(vista(), { dec_reparacion: '1', dec_fecha: '11/12/2026' }, HOY);
  assert.equal(falta(p, 'Decisión final: «Reparación de daños materiales» no está prevista para los numerales de este proceso (art. 135, par. 7).').k, 'dec_reparacion');
  // Cambiando los numerales en el mismo guardado, lo que se marque se mira contra los nuevos
  p = L.procPlan(vista(), { dc_num: 'C-22', dec_demolicion: '1', dec_fecha: '11/12/2026' }, HOY);
  assert.equal(falta(p, 'Decisión final: «Demolición de obra» no está prevista para los numerales de este proceso (art. 135, par. 7).').k, 'dec_demolicion');
  p = L.procPlan(vista(), { dec_abstiene: '1', dec_multa: '1', dec_mot: 'No se probó la infracción', dec_valor: '1000', dec_fecha: '10/12/2026' }, HOY);
  assert.equal(falta(p, 'Decisión final: «Se abstiene» no se combina con otra decisión.').k, 'dec_abstiene');
  assert.deepEqual(faltasT(p), ['Decisión final: «Se abstiene» no se combina con otra decisión.']);
  // «Corregir la decisión» abierta sin marcar nada
  const conActa = vista({ DECISION: MULTA, VALOR_MULTA: '5000000', ACTA_DECISION: 'A-9' }, ACTS.concat([{ ID: 'A-9', PROCESO: 'P-1310', TIPO: 'Acta de audiencia', FECHA: '01/12/2026' }]));
  assert.deepEqual(falta(L.procPlan(conActa, { dec_edit: '1' }, HOY), 'Decisión final: marca al menos una.'), { t: 'Decisión final: marca al menos una.', k: null, s: 'decision' });
  // Con la decisión ya guardada y sin «corregir», lo que se marque no cuenta
  assert.equal(L.procPlan(conActa, { dec_multa: '1', dec_valor: '9000000' }, HOY).hay, false);
});

test('procPlan: con una apelación sin resolver no se guarda ejecutoria, verificación, cobro ni duplicidad', () => {
  const conDec = { DECISION: MULTA, VALOR_MULTA: '5000000' };
  const ap = [{ ID: 'X-1', PROCESO: 'P-1310', TIPO: 'Apelación', FECHA: '10/12/2026' }];
  let p = L.procPlan(vista(conDec, ACTS.concat(ap)), { eje_fecha: '11/12/2026' }, HOY);
  assert.ok(p.form.pending);
  assert.equal(acto(p, 'Acta de ejecutoria'), undefined);
  for (const k of ['eje_fecha', 'ver_fecha', 'per_fecha', 'coa_fecha', 'dup_valor', 'dup_fecha']) {
    const plan = L.procPlan(vista(conDec, ACTS.concat(ap)), { [k]: '11/12/2026' }, HOY);
    assert.deepEqual(plan.faltas, [], k);
    assert.equal(plan.hay, false, k);
    assert.deepEqual(plan.nuevas, [], k);
  }
  assert.ok(acto(L.procPlan(vista(conDec, ACTS.concat(ap)), { dc_licAp: 'Sí', lic_n: '1', lic_fecha: '11/12/2026' }, HOY), 'Licencia aportada'));
  // También con la apelación que se anota en este mismo guardado (campo o en subsidio).
  const direct = L.procPlan(vista(conDec), { ape_fecha: '10/12/2026', eje_fecha: '11/12/2026' }, HOY);
  assert.deepEqual(direct.nuevas.map(a => a.TIPO), ['Apelación']);
  const hearing = L.procPlan(vista(conDec), { 'a_A-3_res': 'Se realizó', 'a_A-3_repo': 'Sí', 'a_A-3_repoRes': 'Se confirma', 'a_A-3_subs': '1', coa_fecha: '11/12/2026' }, HOY);
  assert.ok(acto(hearing, 'Apelación'));
  assert.equal(acto(hearing, 'Remisión a cobro coactivo'), undefined);
  // Si ya está resuelta y notificada, sí se guarda
  const resuelta = ap.concat([{ ID: 'X-2', PROCESO: 'P-1310', TIPO: 'Resolución de segunda instancia', FECHA: '11/12/2026', RESULTADO: 'Confirma' },
                              { ID: 'X-3', PROCESO: 'P-1310', TIPO: 'Notificación de segunda instancia', FECHA: '12/12/2026' }]);
  p = L.procPlan(vista(conDec, ACTS.concat(resuelta)), { eje_fecha: '14/12/2026' }, HOY);
  assert.deepEqual(p.faltas, []);
  assert.equal(acto(p, 'Acta de ejecutoria').FECHA, '14/12/2026');
  // Resuelta y notificada en este mismo guardado, también
  p = L.procPlan(vista(conDec, ACTS.concat(ap)), { rem_fecha: '10/12/2026', seg_fecha: '11/12/2026', seg_res: 'Confirma', not2_fecha: '12/12/2026', eje_fecha: '14/12/2026' }, HOY);
  assert.deepEqual(p.faltas, []);
  assert.ok(acto(p, 'Acta de ejecutoria'));
});

test('procPlan: duplicidad de la multa sin término vencido, sin concesión, con licencia dentro del término o sin acta de ejecutoria', () => {
  const conDec = { DECISION: MULTA, VALOR_MULTA: '5000000' };
  const conc = f => [{ ID: 'X-1', PROCESO: 'P-1310', TIPO: 'Concesión del término de 60 días', FECHA: f }];
  let p = L.procPlan(vista(conDec, ACTS.concat(conc('17/09/2026'))), { dup_valor: '5000000' }, HOY);
  assert.equal(p.form.blocked.dup, 'El término de 60 días vence el mié 16/12/2026.');
  assert.deepEqual(p.faltas, []);
  assert.equal(acto(p, 'Duplicidad de la multa'), undefined);
  assert.equal(L.procPlan(vista(conDec), { dup_valor: '5000000' }, HOY).form.blocked.dup, 'No se concedió el término de 60 días (art. 135, par. 2).');
  // Sin acta de ejecutoria no procede, aunque el término haya vencido
  p = L.procPlan(vista(conDec, ACTS.concat(conc('01/09/2026'))), { dup_valor: '5000000' }, HOY);
  assert.deepEqual(faltasT(p), ['Duplicidad: falta el acta de ejecutoria.']);
  // Con ejecutoria guardada y término vencido: se guarda con la fecha de la ejecutoria, sin número (lo pone el backend)
  const eje = conc('01/09/2026').concat([{ ID: 'X-2', PROCESO: 'P-1310', TIPO: 'Acta de ejecutoria', FECHA: '20/11/2026', NUMERO_ACTO: '2026-09-070' }]);
  p = L.procPlan(vista(conDec, ACTS.concat(eje)), { dup_valor: '5000000' }, HOY);
  assert.deepEqual(p.faltas, []);
  assert.deepEqual(acto(p, 'Duplicidad de la multa'), { TIPO: 'Duplicidad de la multa', FECHA: '20/11/2026', DETALLE: '5000000' });
  assert.deepEqual(p.resumen, ['duplicidad de la multa'], 'sin «N° al guardar»: el número es el del proceso');
  // La licencia aportada en este mismo guardado también cuenta
  assert.equal(falta(L.procPlan(vista(conDec, ACTS.concat(eje)), { dup_valor: '5000000', dc_licAp: 'Sí', lic_n: '1234', lic_fecha: '15/10/2026' }, HOY), 'Duplicidad: Aportó licencia dentro del término.').k, 'dup_valor');
  // Aportada después de vencer el término no la frena (como el backend).
  assert.equal(falta(L.procPlan(vista(conDec, ACTS.concat(eje)), { dup_valor: '5000000', dc_licAp: 'Sí', lic_n: '1234', lic_fecha: '01/12/2026' }, HOY), 'Duplicidad: Aportó licencia dentro del término.'), undefined);
  // Fecha propia de la duplicidad, o la ejecutoria del mismo guardado
  assert.equal(acto(L.procPlan(vista(conDec, ACTS.concat(eje)), { dup_valor: '5000000', dup_fecha: '11/12/2026' }, HOY), 'Duplicidad de la multa').FECHA, '11/12/2026');
  p = L.procPlan(vista(conDec, ACTS.concat(conc('01/09/2026'))), { eje_fecha: '11/12/2026', dup_valor: '5000000' }, HOY);
  assert.deepEqual(p.faltas, []);
  assert.equal(acto(p, 'Duplicidad de la multa').FECHA, '11/12/2026');
  assert.equal(falta(L.procPlan(vista(conDec, ACTS.concat(eje)), { dup_valor: '5000000', dup_fecha: 'mañana' }, HOY), 'Duplicidad de la multa: escribe la fecha como dd/mm/aaaa.').k, 'dup_fecha');
});

test('procPlan: con la multa pagada no se remite a cobro', () => {
  let p = L.procPlan(vista({ ...CON_MULTA, PAGO: 'TOTAL', PAGO_VALOR: '5000000', PAGO_FECHA: '01/12/2026' }), { coa_fecha: '11/12/2026' }, HOY);
  assert.deepEqual(p.faltas, []);
  assert.equal(p.form.blocked.coa, 'La multa está pagada.');
  assert.equal(acto(p, 'Remisión a cobro coactivo'), undefined);
  // También si el pago se anota en este mismo guardado
  const paid = L.procPlan(vista(CON_MULTA), { dc_pago: 'TOTAL', dc_pagoValor: '5000000', dc_pagoFecha: '10/12/2026', per_fecha: '11/12/2026' }, HOY);
  assert.deepEqual(paid.faltas, []);
  assert.deepEqual(paid.nuevas, []);
  assert.equal(paid.datos.PAGO, 'TOTAL');
  // Con pago parcial sí
  p = L.procPlan(vista({ DECISION: MULTA, VALOR_MULTA: '5000000', PAGO: 'PARCIAL', PAGO_VALOR: '1000000', PAGO_FECHA: '01/12/2026' }), { coa_fecha: '11/12/2026', coa_doc: 'Oficio 3' }, HOY);
  assert.deepEqual(p.faltas, []);
  assert.deepEqual(acto(p, 'Remisión a cobro coactivo'), { TIPO: 'Remisión a cobro coactivo', FECHA: '11/12/2026', DETALLE: 'Oficio 3' });
});

test('procPlan: reglas del pago (solo si se tocó): valor, «Pagó todo» menor que la multa, «Pagó una parte» que la cubre, fecha real y no futura, opción válida', () => {
  const conDec = { DECISION: MULTA, VALOR_MULTA: '5000000' };
  const P = b => L.procPlan(vista(conDec), b, HOY);
  assert.equal(falta(P({ dc_pago: 'TOTAL', dc_pagoValor: '100', dc_pagoFecha: '10/12/2026' }), 'Pago: 100 es menos que la multa (5000000). Marca «Pagó una parte».').k, 'dc_pago');
  assert.equal(falta(P({ dc_pago: 'PARCIAL', dc_pagoValor: '6000000', dc_pagoFecha: '10/12/2026' }), 'Pago: 6000000 cubre la multa (5000000). Marca «Pagó todo».').k, 'dc_pago');
  assert.equal(falta(P({ dc_pago: 'TOTAL', dc_pagoFecha: '10/12/2026' }), 'Pago: escribe el valor pagado.').k, 'dc_pagoValor');
  assert.equal(falta(P({ dc_pago: 'TOTAL', dc_pagoValor: '5000000', dc_pagoFecha: '32/12/2026' }), 'Pago: escribe una fecha real, como dd/mm/aaaa.').k, 'dc_pagoFecha');
  assert.equal(falta(P({ dc_pago: 'TOTAL', dc_pagoValor: '5000000', dc_pagoFecha: '15/12/2026' }), 'Pago: la fecha no puede ser posterior a hoy.').k, 'dc_pagoFecha');
  assert.equal(falta(P({ dc_pago: 'TOTAL', dc_pagoValor: '5000000' }), 'Pago: escribe una fecha real, como dd/mm/aaaa.').t, 'Pago: escribe una fecha real, como dd/mm/aaaa.', 'con pago hace falta la fecha');
  assert.equal(falta(P({ dc_pago: 'LO QUE SEA', dc_pagoFecha: '10/12/2026' }), 'Pago: «LO QUE SEA» no es una opción válida.').k, 'dc_pago');
  // Bien: «Pagó todo» con el valor y la fecha; «No pagó» no pide valor
  let p = P({ dc_pago: 'TOTAL', dc_pagoValor: '5.000.000', dc_pagoFecha: '10/12/2026' });
  assert.deepEqual(p.faltas, []);
  assert.deepEqual(p.datos, { PAGO: 'TOTAL', PAGO_VALOR: '5.000.000', PAGO_FECHA: '10/12/2026' });
  assert.deepEqual(p.resumen, ['3 datos del caso']);
  assert.deepEqual(P({ dc_pago: 'NO' }).faltas, []);
  assert.deepEqual(P({ dc_pago: 'ACUERDO DE PAGO', dc_pagoValor: '1000000', dc_pagoFecha: '10/12/2026' }).faltas, []);
  // Sin pago, la fecha no obliga a nada… pero sí a ser real
  assert.deepEqual(P({ dc_pago: '', dc_pagoFecha: '10/12/2026' }).faltas, []);
  assert.equal(falta(P({ dc_pago: 'NO', dc_pagoFecha: '10/13/2026' }), 'Pago: escribe una fecha real, como dd/mm/aaaa.').k, 'dc_pagoFecha');
  // Un pago viejo mal anotado no trava otros guardados: solo se revisa si se toca
  const viejo = vista(Object.assign({}, conDec, { PAGO: 'TOTAL', PAGO_VALOR: '', PAGO_FECHA: '' }));
  assert.deepEqual(L.procPlan(viejo, { dc_obs: 'nota' }, HOY).faltas, []);
  assert.equal(falta(L.procPlan(viejo, { dc_pagoFecha: '01/12/2026' }, HOY), 'Pago: escribe el valor pagado.').k, 'dc_pagoValor');
  // La multa es la de la decisión que se está marcando
  p = P({ dc_pago: 'TOTAL', dc_pagoValor: '5000000', dc_pagoFecha: '10/12/2026', dec_edit: '1', dec_corr: 'Corrección', dec_multa: '1', dec_valor: '8000000', dec_fecha: '01/12/2026' });
  assert.equal(falta(p, 'Pago: 5000000 es menos que la multa (8000000). Marca «Pagó una parte».').k, 'dc_pago');
});

test('procPlan: quitar todos los infractores o todos los quejosos no se deja guardar', () => {
  const v = vista();
  let p = L.procPlan(v, { per: { q: v.quejosos, i: [] } }, HOY);
  assert.equal(falta(p, 'Debe quedar al menos un presunto infractor. Si no se conoce, escribe «Sin individualizar».').s, 'datos');
  assert.equal(p.hay, true, 'sí hay cambio: por eso se avisa');
  assert.deepEqual(p.personas, [{ ID: 'PE-1', ROL: 'Quejoso', NOMBRE: 'Ana Ruiz', DOCUMENTO: '1.012.334.456', TARJETA_PROFESIONAL: '', TELEFONO: '310 555 0100', CORREO: '', DIRECCION: '' }]);
  assert.equal(falta(L.procPlan(v, { per: { q: [], i: v.infractores } }, HOY), 'Debe quedar al menos un quejoso. Si fue de oficio, escribe «De oficio».').s, 'datos');
  // En un caso que no es proceso no hace falta infractor
  const otro = L.procVista(Object.assign({}, PROCESO, { ID: 'P-2', TIPO: 'Sin infracción', ESTADO: 'Cerrado' }), [], PERSONAS.slice(0, 1), HOY);
  assert.deepEqual(L.procPlan(otro, { per: { q: otro.quejosos, i: [] } }, HOY).faltas, []);
});

test('procPlan: apoderado sin nombre y persona sin nombre', () => {
  const v = vista();
  const jhon = Object.assign({}, v.infractores[1], { apo: { nombre: '', doc: '1.111' } });
  let p = L.procPlan(v, { per: { q: v.quejosos.concat([{ nombre: '' }]), i: [v.infractores[0], jhon] } }, HOY);
  assert.equal(falta(p, 'Quejoso 2: escribe el nombre o quítalo.').s, 'datos');
  assert.equal(falta(p, 'Apoderado de Jhon Jairo Restrepo: escribe el nombre o quítalo.').s, 'datos');
  assert.deepEqual(faltasT(p), ['Quejoso 2: escribe el nombre o quítalo.', 'Apoderado de Jhon Jairo Restrepo: escribe el nombre o quítalo.']);
  p = L.procPlan(v, { per: { q: v.quejosos.concat([{ apo: { nombre: '' } }]), i: v.infractores } }, HOY);
  assert.deepEqual(faltasT(p), ['Quejoso 2: escribe el nombre o quítalo.', 'Apoderado de quejoso: escribe el nombre o quítalo.']);
  // Un quejoso solo no lleva «1»
  assert.equal(falta(L.procPlan(v, { per: { q: [{ nombre: '' }], i: v.infractores } }, HOY), 'Quejoso: escribe el nombre o quítalo.').t, 'Quejoso: escribe el nombre o quítalo.');
});

test('procPlan: «Otros actos»: «Otra» sin detalle, sin fecha, sin tipo, número mal escrito o tipo que el backend no conoce', () => {
  const otros = (o, extra) => L.procPlan(vista(), Object.assign({ otros: [o] }, extra || {}), HOY);
  let p = otros({ tipo: 'Otra', fecha: '10/12/2026', det: '' });
  assert.deepEqual(falta(p, 'Otra: escribe en el detalle qué acto es.'), { t: 'Otra: escribe en el detalle qué acto es.', k: 'otros.0.det', s: 'otros', o: '0:det' });
  assert.equal(p.nuevas.length, 0);
  assert.deepEqual(falta(otros({ tipo: 'Orden de policía', fecha: '', det: 'Detener la obra' }), 'Orden de policía: escribe la fecha.'), { t: 'Orden de policía: escribe la fecha.', k: 'otros.0.fecha', s: 'otros', o: '0:fecha' });
  assert.equal(falta(otros({ tipo: 'Orden de policía', fecha: '15/12/2026' }), 'Orden de policía: la fecha no puede ser posterior a hoy.').o, '0:fecha');
  assert.equal(falta(otros({ tipo: 'Orden de policía', fecha: 'ayer' }), 'Orden de policía: escribe la fecha como dd/mm/aaaa.').o, '0:fecha');
  assert.equal(falta(otros({ tipo: '', fecha: '10/12/2026', det: 'Algo' }), 'Elige el tipo de actuación.').o, '0:tipo');
  assert.equal(falta(otros({ tipo: 'Re-expedición', fecha: '10/12/2026' }), '«Re-expedición» no es un tipo de actuación válido.').o, '0:tipo');
  assert.equal(falta(otros({ tipo: 'Auto de archivo', fecha: '10/12/2026', num: 'abc' }), 'Auto de archivo: el número «abc» no tiene la forma AAAA-09-NNN.').o, '0:num');
  assert.equal(falta(otros({ tipo: 'Licencia aportada', fecha: '10/12/2026', fl: '1/2/2026', n: '123' }), 'Licencia aportada: la fecha de la licencia va como dd/mm/aaaa.').o, '0:fl');
  assert.equal(falta(otros({ tipo: 'Licencia aportada', fecha: '10/12/2026' }), 'Licencia aportada: escribe el número de la licencia.').o, '0:n');
  assert.equal(falta(L.procPlan(vista({}, []), { otros: [{ tipo: 'Pérdida de fuerza ejecutoria', fecha: '10/12/2026' }] }, HOY), 'Pérdida de fuerza ejecutoria: no hay actos con números.').s, 'otros');
  assert.equal(falta(otros({ tipo: 'Verificación de cumplimiento', fecha: '10/12/2026' }), 'Verificación de cumplimiento: elige el resultado.').o, '0:res');
  // Bien: con detalle y con sus datos propios
  p = otros({ tipo: 'Notificación', fecha: '10/12/2026', de: 'Decisión de primera instancia', det: 'Personal' });
  assert.deepEqual(p.faltas, []);
  assert.deepEqual(p.nuevas, [{ TIPO: 'Notificación', FECHA: '10/12/2026', DETALLE: 'De qué acto: Decisión de primera instancia · Personal' }]);
  // Con un número que ya traía: se conserva (numeroPrevio) y no se pide uno nuevo
  p = otros({ tipo: 'Auto de archivo', fecha: '10/12/2026', num: '2026-09-077 R' });
  assert.deepEqual(p.nuevas, [{ TIPO: 'Auto de archivo', FECHA: '10/12/2026', DETALLE: '', NUMERO_ACTO: '2026-09-077 R', numeroPrevio: true }]);
  assert.deepEqual(p.datos, { ESTADO: 'Cerrado' });
  assert.deepEqual(p.resumen, ['auto de archivo']);
  // La pérdida de fuerza ejecutoria sí procede si hay actos con número (la citación 2026-09-045)
  assert.deepEqual(otros({ tipo: 'Pérdida de fuerza ejecutoria', fecha: '10/12/2026', det: 'Acto 2026-09-045' }).faltas, []);
  // Varias filas: cada una con su índice
  p = L.procPlan(vista(), { otros: [{ tipo: 'Otra', fecha: '10/12/2026' }, { tipo: 'Nulidad', fecha: '11/12/2026', det: 'Nulidad por vicio' }] }, HOY);
  assert.deepEqual(p.faltas.map(f => f.o), ['0:det']);
  assert.deepEqual(p.nuevas, [{ TIPO: 'Nulidad', FECHA: '11/12/2026', DETALLE: 'Nulidad por vicio' }]);
});

test('procPlan: la decisión no consta en el acta si antes hay que anotar una audiencia, o si la del mismo día no se realizó', () => {
  const AN = 'Anota primero cómo terminó la audiencia del 11/12/2026.';
  const NO = 'La audiencia del 11/12/2026 no se realizó: la decisión no puede constar en su acta.';
  let p = L.procPlan(vista(), { dec_multa: '1', dec_valor: '5000000', dec_fecha: '12/12/2026' }, HOY);
  assert.deepEqual(falta(p, AN), { t: AN, k: 'a_A-3_res', s: 'agenda' });
  assert.equal(acto(p, 'Acta de audiencia'), undefined);
  assert.equal(falta(L.procPlan(vista(), { 'a_A-3_res': 'Cancelada', dec_multa: '1', dec_valor: '5000000', dec_fecha: '11/12/2026' }, HOY), NO).k, 'dec_fecha');
  // Una audiencia ya guardada como cancelada el mismo día también lo impide (el backend mira todas)
  const cancelada = ACTS.map(a => a.ID === 'A-3' ? Object.assign({}, a, { RESULTADO: 'Cancelada' }) : a);
  assert.ok(falta(L.procPlan(vista({}, cancelada), { dec_multa: '1', dec_valor: '5000000', dec_fecha: '11/12/2026' }, HOY), NO));
  assert.deepEqual(L.procPlan(vista({}, cancelada), { dec_multa: '1', dec_valor: '5000000', dec_fecha: '12/12/2026' }, HOY).faltas, [], 'otro día sí puede');
  // Anotada como realizada el mismo día, sí; y las audiencias posteriores a la fecha no cuentan
  assert.deepEqual(L.procPlan(vista(), { 'a_A-3_res': 'Se realizó', dec_multa: '1', dec_valor: '5000000', dec_fecha: '11/12/2026' }, HOY).faltas, []);
  assert.deepEqual(L.procPlan(vista(), { dec_multa: '1', dec_valor: '5000000', dec_fecha: '01/12/2026' }, HOY).faltas, []);
  assert.equal(falta(L.procPlan(vista(), { dec_multa: '1', dec_valor: '5000000' }, HOY), 'Decisión final: escribe la fecha.').k, 'dec_fecha');
});

// ───────────────────────────────── procPlan: lo que arma ─────────────────────────────────
test('procPlan: caso completo (resultado de audiencia con reposición, apelación en subsidio y término, decisión, radicado adicional, licencia, dato del caso)', () => {
  const v = vista();
  const b = { 'a_A-3_res': 'Se realizó', 'a_A-3_repo': 'Sí', 'a_A-3_repoRes': 'Se confirma', 'a_A-3_subs': '1', 'a_A-3_conc': '1',
    dec_multa: '1', dec_valor: '5000000', dec_fecha: '11/12/2026', dc_obs: 'Cambio', radAd: '20261234567', dc_licAp: 'Sí', lic_n: '1234', lic_fecha: '01/12/2026' };
  const antes = JSON.stringify(v), antesB = JSON.stringify(b);
  const p = L.procPlan(v, b, HOY);
  assert.deepEqual(p.faltas, []);
  assert.equal(JSON.stringify(v), antes, 'no cambia la vista');
  assert.equal(JSON.stringify(b), antesB, 'ni el borrador');
  assert.equal(p.hay, true);
  assert.deepEqual(acto(p, 'Radicado adicional'), { TIPO: 'Radicado adicional', FECHA: '14/12/2026', RADICADO_DOCUMENTO: '20261234567', DETALLE: '20261234567' });
  assert.deepEqual(acto(p, 'Apelación'), { TIPO: 'Apelación', FECHA: '11/12/2026', DETALLE: 'En subsidio, en la audiencia' });
  assert.deepEqual(acto(p, 'Concesión del término de 60 días'), { TIPO: 'Concesión del término de 60 días', FECHA: '11/12/2026', DETALLE: 'Para solicitar el reconocimiento (art. 135, par. 2)' });
  assert.deepEqual(acto(p, 'Acta de audiencia'), { TIPO: 'Acta de audiencia', FECHA: '11/12/2026', DETALLE: 'Decisión: ' + MULTA.toLowerCase(), DECISION: ['multa'] });
  assert.deepEqual(acto(p, 'Licencia aportada'), { TIPO: 'Licencia aportada', FECHA: '01/12/2026', DETALLE: 'N° 1234' });
  assert.deepEqual(p.nuevas.find(a => a.ID === 'A-3'), { ID: 'A-3', RESULTADO: 'Se realizó', PRESIDE: 'DANIEL PEDRAZA', SUSTANCIO: 'DANIEL PEDRAZA',
    DETALLE: '9:00 · Resultado: se realizó · preside y sustanció DANIEL PEDRAZA · reposición: se confirma · apeló en subsidio' });
  assert.equal(p.nuevas.length, 6);
  assert.equal(p.nuevas[5].ID, 'A-3', 'las nuevas primero, la actualización al final');
  assert.deepEqual(p.datos, { OBSERVACIONES: 'Cambio', DECISION: MULTA, VALOR_MULTA: '5000000', ESTADO: 'En apelación' }, 'el motivo de abstenerse ya estaba vacío: no va');
  assert.equal(p.personas, null);
  assert.deepEqual(p.resumen, ['resultado de la audiencia del 11/12', 'radicado adicional', 'apelación', 'concesión del término de 60 días',
                               'acta de audiencia', 'licencia aportada', '1 dato del caso']);
  assert.deepEqual(p.dec, { keys: ['multa'], motivo: '', otro: '', valor: '5000000' });
  // El radicado adicional con menos o más de 11 dígitos no pasa
  assert.equal(falta(L.procPlan(v, { radAd: '2026123456' }, HOY), 'Radicado adicional: son 11 dígitos.').k, 'radAd');
  assert.equal(falta(L.procPlan(v, { radAd: '202612345678' }, HOY), 'Radicado adicional: son 11 dígitos.').k, 'radAd');
});

test('procPlan: corregir una decisión ya guardada (con acta): no se crea otra acta, van los datos de la decisión y el acta de corrección con el porqué', () => {
  const acts = ACTS.map(a => a.ID === 'A-3' ? Object.assign({}, a, { TIPO: 'Acta de audiencia', RESULTADO: 'Se realizó', NUMERO_ACTO: '2026-09-060', DETALLE: 'Decisión: multa especial…' }) : a);
  const v = vista({ DECISION: MULTA, VALOR_MULTA: '5000000', ACTA_DECISION: 'A-3', FECHA_DECISION: '11/12/2026' }, acts);
  let p = L.procPlan(v, { dec_edit: '1', dec_multa: '1', dec_valor: '6000000' }, HOY);
  assert.equal(falta(p, 'Decisión final: escribe por qué se corrige.').k, 'dec_corr');
  assert.equal(acto(p, 'Corrección de la decisión'), undefined);
  p = L.procPlan(v, { dec_edit: '1', dec_multa: '1', dec_valor: '6000000', dec_corr: 'Error de digitación' }, HOY);
  assert.deepEqual(p.faltas, []);
  assert.equal(acto(p, 'Acta de audiencia'), undefined, 'no se crea otra acta');
  assert.deepEqual(acto(p, 'Corrección de la decisión'), { TIPO: 'Corrección de la decisión', FECHA: '14/12/2026', editarDecision: true,
    DETALLE: 'Antes: ' + MULTA + ' · multa 5000000. Ahora: ' + MULTA + ' · multa 6000000. Motivo: Error de digitación' });
  assert.deepEqual(p.datos, { VALOR_MULTA: '6000000' });
  assert.deepEqual(p.resumen, ['corrección de la decisión']);
  // Cambiar la decisión por otra: DECISION también
  p = L.procPlan(v, { dec_edit: '1', dec_demolicion: '1', dec_corr: 'Era demolición' }, HOY);
  assert.deepEqual(p.datos, { DECISION: 'Demolición de obra', VALOR_MULTA: '' });
  // Decisión guardada sin acta ligada (viene del Excel): al corregir se crea el acta con la fecha elegida
  const sinActa = vista({ DECISION: 'Se abstiene', MOTIVO_ABSTENCION: 'Otro', MOTIVO_ABSTENCION_OTRO: 'Falta de competencia' }, ACTS.filter(a => a.ID !== 'A-3'));
  p = L.procPlan(sinActa, { dec_edit: '1', dec_abstiene: '1', dec_mot: 'No se probó la infracción', dec_fecha: '10/12/2026', dec_corr: 'Motivo correcto' }, HOY);
  assert.deepEqual(p.faltas, []);
  assert.deepEqual(acto(p, 'Acta de audiencia'), { TIPO: 'Acta de audiencia', FECHA: '10/12/2026', DETALLE: 'Decisión: se abstiene', DECISION: ['abstiene'], editarDecision: true });
  assert.equal(acto(p, 'Corrección de la decisión').DETALLE, 'Antes: Se abstiene · falta de competencia. Ahora: Se abstiene. Motivo: Motivo correcto');
  assert.deepEqual(p.datos, { MOTIVO_ABSTENCION: 'No se probó la infracción', MOTIVO_ABSTENCION_OTRO: '', ESTADO: 'Cerrado' }, 'la decisión sigue siendo abstenerse: solo cambia el motivo');
  assert.deepEqual(p.resumen, ['acta de audiencia', 'corrección de la decisión'], 'como en la maqueta: el acta nueva y, además, la corrección');
  // Con dos medidas, «y» en el detalle del acta; el motivo de abstenerse va en los datos
  p = L.procPlan(vista(), { dec_multa: '1', dec_demolicion: '1', dec_valor: '8000000', dec_fecha: '01/12/2026' }, HOY);
  assert.equal(acto(p, 'Acta de audiencia').DETALLE, 'Decisión: multa especial por infracción urbanística y demolición de obra');
  assert.deepEqual(p.datos, { DECISION: MULTA + ' / Demolición de obra', VALOR_MULTA: '8000000' });
});

test('procPlan: resultado de la audiencia: quien preside y sustancia, reposición sin resultado, apelación repetida, sin término sin A-4, la que aún no llega no se anota', () => {
  let p = L.procPlan(vista(), { 'a_A-3_res': 'Se realizó', 'a_A-3_pre': 'ANA RUIZ', 'a_A-3_sus': 'DANIEL PEDRAZA', 'a_A-3_repo': 'Sí' }, HOY);
  assert.equal(falta(p, 'Audiencia del 11/12/2026: elige qué se resolvió en la reposición.').k, 'a_A-3_repoRes');
  assert.equal(falta(p, 'Audiencia del 11/12/2026: elige qué se resolvió en la reposición.').s, 'agenda');
  assert.deepEqual(p.nuevas, [], 'con esa falta no se anota esa audiencia');
  p = L.procPlan(vista(), { 'a_A-3_res': 'Se realizó', 'a_A-3_pre': 'ANA RUIZ', 'a_A-3_sus': 'DANIEL PEDRAZA', 'a_A-3_repo': 'Sí', 'a_A-3_repoRes': 'Se confirma' }, HOY);
  assert.deepEqual(p.faltas, []);
  const upd = p.nuevas.find(a => a.ID === 'A-3');
  assert.equal(upd.PRESIDE, 'ANA RUIZ');
  assert.equal(upd.SUSTANCIO, 'DANIEL PEDRAZA');
  assert.equal(upd.DETALLE, '9:00 · Resultado: se realizó · preside ANA RUIZ · sustanció DANIEL PEDRAZA · reposición: se confirma');
  p = L.procPlan(vista(), { 'a_A-3_res': 'No compareció el citado' }, HOY);
  assert.deepEqual(p.faltas, []);
  assert.deepEqual(p.nuevas, [{ ID: 'A-3', RESULTADO: 'No compareció el citado', PRESIDE: '', SUSTANCIO: '', DETALLE: '9:00 · Resultado: no compareció el citado' }]);
  assert.deepEqual(p.resumen, ['resultado de la audiencia del 11/12']);
  assert.deepEqual(p.datos, {});
  // Reposición sin apelación en subsidio
  p = L.procPlan(vista(), { 'a_A-3_res': 'Se realizó', 'a_A-3_repo': 'Sí', 'a_A-3_repoRes': 'Se revoca' }, HOY);
  assert.equal(p.nuevas[0].DETALLE, '9:00 · Resultado: se realizó · preside y sustanció DANIEL PEDRAZA · reposición: se revoca');
  assert.equal(acto(p, 'Apelación'), undefined);
  // En subsidio cuando ya hay apelación: el backend solo acepta una
  const ap = ACTS.concat([{ ID: 'X-1', PROCESO: 'P-1310', TIPO: 'Apelación', FECHA: '01/12/2026' }]);
  p = L.procPlan(vista({}, ap), { 'a_A-3_res': 'Se realizó', 'a_A-3_repo': 'Sí', 'a_A-3_repoRes': 'Se revoca', 'a_A-3_subs': '1', ape_fecha: '02/12/2026' }, HOY);
  assert.equal(falta(p, 'Apelación: ya hay una apelación en este proceso.').k, 'a_A-3_subs');
  assert.deepEqual(p.faltas.map(f => f.k), ['a_A-3_subs']);
  assert.equal(acto(p, 'Apelación'), undefined);
  // La apelación en subsidio oculta la manual. Se guarda solamente la de audiencia.
  const single = L.procPlan(vista(CON_MULTA), { 'a_A-3_res': 'Se realizó', 'a_A-3_repo': 'Sí', 'a_A-3_repoRes': 'Se revoca', 'a_A-3_subs': '1', ape_fecha: '02/12/2026' }, HOY);
  assert.deepEqual(single.faltas, []);
  assert.deepEqual(single.nuevas.filter(a => a.TIPO === 'Apelación').map(a => a.FECHA), ['11/12/2026']);
  // El término de 60 días solo se concede si el proceso tiene el numeral A-4
  const c9 = vista({ NUMERALES: 'C-9' }, [{ ID: 'A-3', PROCESO: 'P-1310', TIPO: 'Audiencia', FECHA: '11/12/2026', DETALLE: '9:00' }]);
  assert.equal(acto(L.procPlan(c9, { 'a_A-3_res': 'Se realizó', 'a_A-3_conc': '1' }, HOY), 'Concesión del término de 60 días'), undefined);
  // La audiencia que aún no llega no se anota; una audiencia sin detalle guardado también recibe resultado
  assert.deepEqual(L.procPlan(vista(), { 'a_A-4_res': 'Se realizó' }, HOY).nuevas, []);
  const sinDetalle = vista({}, [{ ID: 'A-3', PROCESO: 'P-1310', TIPO: 'Audiencia', FECHA: '11/12/2026' }]);
  assert.deepEqual(L.procPlan(sinDetalle, { 'a_A-3_res': 'Reprogramada' }, HOY).nuevas, [{ ID: 'A-3', RESULTADO: 'Reprogramada', PRESIDE: '', SUSTANCIO: '', DETALLE: 'Resultado: reprogramada' }]);
});

test('procPlan: recursos, licencia, segunda instancia, ejecutoria y verificación de cumplimiento', () => {
  let p = L.procPlan(vista(CON_MULTA), { ape_fecha: '10/12/2026' }, HOY);
  assert.deepEqual(p.nuevas, [{ TIPO: 'Apelación', FECHA: '10/12/2026', DETALLE: 'Interpuesta' }]);
  assert.deepEqual(p.datos, { ESTADO: 'En apelación' });
  assert.deepEqual(p.resumen, ['apelación']);
  const ap = [{ ID: 'X-1', PROCESO: 'P-1310', TIPO: 'Apelación', FECHA: '01/12/2026' }];
  assert.equal(L.procPlan(vista(CON_MULTA, ap), { ape_fecha: '10/12/2026' }, HOY).hay, false);
  const sent = ap.concat({ TIPO: 'Remisión al superior', FECHA: '02/12/2026' });
  p = L.procPlan(vista(CON_MULTA, ap), { rem_fecha: '11/12/2026', rem_doc: 'Oficio 22' }, HOY);
  assert.deepEqual(p.nuevas, [{ TIPO: 'Remisión al superior', FECHA: '11/12/2026', DETALLE: 'Oficio 22' }]);
  assert.deepEqual(p.resumen, ['envío de la apelación al superior']);
  assert.deepEqual(p.datos, {});
  assert.equal(falta(L.procPlan(vista(CON_MULTA, sent), { seg_fecha: '11/12/2026', seg_doc: '1122' }, HOY), 'Segunda instancia: elige el resultado.').k, 'seg_res');
  p = L.procPlan(vista({ ...CON_MULTA, ESTADO: 'En apelación' }, sent), { seg_fecha: '11/12/2026', seg_doc: '1122', seg_res: 'Confirma' }, HOY);
  assert.deepEqual(acto(p, 'Resolución de segunda instancia'), { TIPO: 'Resolución de segunda instancia', FECHA: '11/12/2026', DETALLE: 'Resolución 1122 · Confirma', RESULTADO: 'Confirma' });
  assert.deepEqual(p.datos, { ESTADO: 'Abierto' }, 'resuelta la segunda instancia, vuelve a Abierto');
  p = L.procPlan(vista(CON_MULTA, sent), { seg_res: 'Confirma' }, HOY);
  assert.equal(falta(p, 'Segunda instancia: escribe la fecha.').k, 'seg_fecha', 'el resultado elegido sin fecha también pide la fecha');
  p = L.procPlan(vista({ DECISION: MULTA + ' / Demolición de obra' }, [{ TIPO: 'Resolución de segunda instancia' }, { TIPO: 'Duplicidad de la multa' }]), { not2_fecha: '12/12/2026', notd_fecha: '12/12/2026', sscc_fecha: '12/12/2026', sscc_doc: 'Memo 3', fis_fecha: '', fis_doc: '12', rnmc_fecha: '10/12/2026', rnmc_doc: 'RN-1' }, HOY);
  assert.deepEqual(faltasT(p), ['Remisión a Fiscalía: escribe la fecha.']);
  assert.deepEqual(p.nuevas.map(a => a.TIPO + ' | ' + a.DETALLE), ['Notificación de segunda instancia | ', 'Notificación de la duplicidad | ', 'Remisión SSCC (demolición) | Memo 3', 'Cargue RNMC | RN-1']);
  // Licencia
  assert.equal(falta(L.procPlan(vista(), { dc_licAp: 'Sí' }, HOY), 'Licencia: escribe el número y la fecha de la licencia.').k, 'lic_n');
  assert.equal(falta(L.procPlan(vista(), { dc_licAp: 'Sí', lic_n: '1234' }, HOY), 'Licencia: escribe la fecha de la licencia.').k, 'lic_fecha');
  assert.equal(falta(L.procPlan(vista(), { dc_licAp: 'Sí', lic_n: '1234' }, HOY), 'Licencia: escribe la fecha de la licencia.').k, 'lic_fecha');
  assert.equal(falta(L.procPlan(vista(), { dc_licAp: 'Sí', lic_fecha: '01/12/2026' }, HOY), 'Licencia: escribe el número.').k, 'lic_n');
  assert.equal(falta(L.procPlan(vista({}, ap.concat([{ ID: 'L-1', PROCESO: 'P-1310', TIPO: 'Licencia aportada', FECHA: '01/10/2026' }])), { dc_licAp: 'Sí' }, HOY), 'Licencia: escribe el número y la fecha de la licencia.'), undefined, 'ya la aportó');
  p = L.procPlan(vista(), { dc_licAp: 'Sí', lic_n: '1234', lic_fecha: '01/12/2026', lic_cur: 'Curaduría 4' }, HOY);
  assert.deepEqual(acto(p, 'Licencia aportada'), { TIPO: 'Licencia aportada', FECHA: '01/12/2026', DETALLE: 'N° 1234 · Curaduría 4' });
  assert.equal(falta(L.procPlan(vista(), { dc_licAp: 'Sí', lic_n: '1234', lic_fecha: '15/12/2026' }, HOY), 'Licencia: la fecha no puede ser posterior a hoy.').k, 'lic_fecha');
  // Ejecutoria sin número propio
  p = L.procPlan(vista({ DECISION: MULTA, VALOR_MULTA: '5000000' }), { eje_fecha: '11/12/2026' }, HOY);
  assert.deepEqual(acto(p, 'Acta de ejecutoria'), { TIPO: 'Acta de ejecutoria', FECHA: '11/12/2026', DETALLE: '' });
  assert.deepEqual(p.resumen, ['acta de ejecutoria']);
  assert.deepEqual(p.datos, { ESTADO: 'Cerrado' });
  // Verificación de cumplimiento: hace falta una medida que cumplir y el resultado
  const soloMulta = vista({ DECISION: MULTA, VALOR_MULTA: '5000000' });
  for (const v of [soloMulta, vista()]) {
    const hidden = L.procPlan(v, { ver_fecha: '11/12/2026', ver_res: 'Cumplió' }, HOY);
    assert.deepEqual(hidden.faltas, []);
    assert.equal(hidden.hay, false);
  }
  const conDec = vista({ DECISION: 'Demolición de obra' });
  assert.equal(falta(L.procPlan(conDec, { ver_fecha: '11/12/2026' }, HOY), 'Verificación de cumplimiento: elige el resultado.').k, 'ver_res');
  p = L.procPlan(conDec, { ver_fecha: '11/12/2026', ver_res: 'Cumplió' }, HOY);
  assert.deepEqual(acto(p, 'Verificación de cumplimiento'), { TIPO: 'Verificación de cumplimiento', FECHA: '11/12/2026', RESULTADO: 'Cumplió', DETALLE: 'Demolición de obra · Cumplió' });
  // La medida que se está decidiendo en este guardado también cuenta
  p = L.procPlan(vista(), { dec_demolicion: '1', dec_fecha: '01/12/2026', ver_fecha: '11/12/2026', ver_res: 'Cumplió' }, HOY);
  assert.deepEqual(p.faltas, []);
  assert.equal(acto(p, 'Verificación de cumplimiento').DETALLE, 'Demolición de obra · Cumplió');
});

test('procPlan: datos del caso (solo los que cambian), numerales normalizados, y lo que la ficha no deja cambiar', () => {
  let p = L.procPlan(vista(), { dc_obs: 'Nota nueva', dc_folios: '25', dc_dir: ' CR 60 # 1-2 ', dc_estrato: 6, dc_pagoRef: 'x' }, HOY);
  assert.deepEqual(p.datos, { OBSERVACIONES: 'Nota nueva', DIRECCION_OBRA: 'CR 60 # 1-2', ESTRATO: '6' });
  assert.deepEqual(p.resumen, ['3 datos del caso']);
  assert.deepEqual(p.nuevas, []);
  assert.equal(p.hay, true);
  assert.equal(L.procPlan(vista(), { dc_obs: 'Nota' }, HOY).resumen[0], '1 dato del caso');
  assert.equal(faltasT(p).length, 0, 'dc_pagoRef no tiene columna: no es cambio ni error');
  p = L.procPlan(vista(), { dc_num: 'c12 · a4 · b7' }, HOY);
  assert.deepEqual(p.datos, { NUMERALES: 'A-4 · B-7 · C-12' });
  assert.deepEqual(p.faltas, []);
  assert.equal(falta(L.procPlan(vista(), { dc_num: '' }, HOY), 'Numerales: elige al menos uno.').k, 'dc_num');
  assert.equal(falta(L.procPlan(vista(), { dc_num: 'A-4 · Z-9' }, HOY), 'Numerales: escribe cada uno como A-4, C-12 (del 1 al 24).').k, 'dc_num');
  assert.deepEqual(L.procPlan(vista(), { dc_num: 'A-4, C-12' }, HOY).faltas, [], 'otro separador se normaliza sin falta');
  assert.equal(L.procPlan(vista(), { dc_num: 'A-4, C-12' }, HOY).hay, false, 'y si queda igual, no es cambio');
  assert.equal(falta(L.procPlan(vista(Object.assign({}, PROCESO, { TIPO: 'Sin infracción' })), { dc_num: '' }, HOY), 'Numerales: elige al menos uno.'), undefined, 'los casos que no son proceso pueden no tener');
  // El radicado y su fecha no se editan desde la ficha (el backend no los guarda)
  assert.equal(falta(L.procPlan(vista(), { dc_rad: '20261999999' }, HOY), 'El radicado no se cambia desde la ficha.').k, 'dc_rad');
  assert.equal(falta(L.procPlan(vista(), { dc_fechaRad: '03/09/2026' }, HOY), 'La fecha del radicado no se cambia desde la ficha.').k, 'dc_fechaRad');
  assert.deepEqual(L.procPlan(vista(), { dc_rad: '20261071310', dc_fechaRad: '02/09/2026', dc_pdf: 'NO' }, HOY).datos, {}, 'igual que lo guardado, o sin columna, no es cambio');
  // Los datos de otra persona (otro sustanciador) sí cambian
  assert.deepEqual(L.procPlan(vista(), { dc_sus: 'ANA RUIZ', dc_hechos: 'Obra en quinto piso' }, HOY).datos, { SUSTANCIADOR: 'ANA RUIZ', HECHOS: 'Obra en quinto piso' });
});

test('procPlan: personas cambiadas → la lista completa con la forma del backend (ID de las guardadas, apoderado dentro de quien representa)', () => {
  const v = vista();
  const nuevo = { nombre: 'Pedro Paz', doc: '1.222.333', tel: '310 000 0000', apo: { nombre: 'Marta León', tp: '12.345' } };
  const p = L.procPlan(v, { per: { q: v.quejosos.concat([nuevo]), i: v.infractores.map(x => x.id === 'PE-3' ? Object.assign({}, x, { doc: '43.210.988' }) : x) } }, HOY);
  assert.deepEqual(p.faltas, []);
  assert.deepEqual(p.personas, [
    { ID: 'PE-1', ROL: 'Quejoso', NOMBRE: 'Ana Ruiz', DOCUMENTO: '1.012.334.456', TARJETA_PROFESIONAL: '', TELEFONO: '310 555 0100', CORREO: '', DIRECCION: '' },
    { ROL: 'Quejoso', NOMBRE: 'Pedro Paz', DOCUMENTO: '1.222.333', TARJETA_PROFESIONAL: '', TELEFONO: '310 000 0000', CORREO: '', DIRECCION: '',
      apoderado: { NOMBRE: 'Marta León', DOCUMENTO: '', TARJETA_PROFESIONAL: '12.345', TELEFONO: '', CORREO: '' } },
    { ID: 'PE-2', ROL: 'Presunto infractor', NOMBRE: 'Luis Peña', DOCUMENTO: '98.765.432', TARJETA_PROFESIONAL: '', TELEFONO: '', CORREO: '', DIRECCION: 'CR 56 # 22-15',
      apoderado: { ID: 'PE-4', NOMBRE: 'Laura Mejía', DOCUMENTO: '1.036.555.210', TARJETA_PROFESIONAL: '254.871', TELEFONO: '', CORREO: '' } },
    { ID: 'PE-3', ROL: 'Presunto infractor', NOMBRE: 'Jhon Jairo Restrepo', DOCUMENTO: '43.210.988', TARJETA_PROFESIONAL: '', TELEFONO: '', CORREO: '', DIRECCION: '' }
  ]);
  assert.deepEqual(p.resumen, ['1 dato del caso']);
  assert.deepEqual(p.nuevas, []);
  assert.deepEqual(p.datos, {});
  assert.equal(p.hay, true);
  // Quitar un infractor: la lista va sin él; quitar el apoderado, igual
  const sin = L.procPlan(v, { per: { q: v.quejosos, i: v.infractores.slice(0, 1).map(x => Object.assign({}, x, { apo: null })) } }, HOY);
  assert.deepEqual(sin.faltas, []);
  assert.equal(sin.personas.length, 2);
  assert.equal('apoderado' in sin.personas[1], false);
  // Un apoderado nuevo para quien no tenía
  const conApo = L.procPlan(v, { per: { q: v.quejosos, i: [v.infractores[0], Object.assign({}, v.infractores[1], { apo: { nombre: 'Marta León' } })] } }, HOY);
  assert.deepEqual(conApo.personas[2].apoderado, { NOMBRE: 'Marta León', DOCUMENTO: '', TARJETA_PROFESIONAL: '', TELEFONO: '', CORREO: '' });
});

test('procPlan: el estado del proceso según los actos (apelación → En apelación; resolución → Abierto; ejecutoria, archivo, caducidad o abstención → Cerrado)', () => {
  const ap = ACTS.concat([{ ID: 'X-1', PROCESO: 'P-1310', TIPO: 'Apelación', FECHA: '01/12/2026' }]);
  let p = L.procPlan(vista({ ...CON_MULTA, ESTADO: 'En apelación' }, ap.concat({ TIPO: 'Remisión al superior', FECHA: '03/12/2026' })), { seg_fecha: '11/12/2026', seg_res: 'Confirma' }, HOY);
  assert.deepEqual(p.datos, { ESTADO: 'Abierto' });
  p = L.procPlan(vista({ ...CON_MULTA, ESTADO: 'Cerrado' }), { per_fecha: '11/12/2026' }, HOY);
  assert.deepEqual(p.datos, {}, 'un cobro no abre ni cierra');
  p = L.procPlan(vista(), { dec_archivo: '1', dec_fecha: '01/12/2026' }, HOY);
  assert.deepEqual(p.datos, { DECISION: 'Archivo', ESTADO: 'Cerrado' });
  p = L.procPlan(vista({ ...CON_MULTA, ESTADO: 'Cerrado' }), { ape_fecha: '10/12/2026', rem_fecha: '10/12/2026', seg_fecha: '11/12/2026', seg_res: 'Confirma' }, HOY);
  assert.deepEqual(p.faltas, []);
  assert.deepEqual(p.datos, { ESTADO: 'Abierto' }, 'la última manda: pasó por En apelación y vuelve a Abierto');
  p = L.procPlan(vista({}, ap), { ape_fecha: '10/12/2026' }, HOY);
  assert.deepEqual(p.datos, {}, 'la segunda apelación se omite, pero el estado no cambia');
  const noProceso = L.procVista(Object.assign({}, PROCESO, { TIPO: 'Sin infracción', ESTADO: 'Cerrado', DECISION: 'Archivo' }), [], [], HOY);
  assert.deepEqual(L.procPlan(noProceso, { eje_fecha: '11/12/2026' }, HOY).datos, {}, 'los casos que no son proceso no cambian de estado');
  assert.equal(L.procPlan(noProceso, { eje_fecha: '11/12/2026' }, HOY).hay, true);
});

// ───────────────────────────────── Bonus: el backend no lo rechaza ─────────────────────────────────
const RAIZ = path.join(__dirname, '..', '..');
const BACK = ['procesos_reglas.js', 'procesos_hojas.js'];
const PF = require('./procesos-fuente');
const backendOk = PF.hayBackend();
const TB = backendOk ? test : test.skip;
const json = x => JSON.parse(JSON.stringify(x === undefined ? null : x));
function cargarBackend() {
  let uuid = 0;
  const ctx = vm.createContext({
    Logger: { log() {} },
    SpreadsheetApp: { openById: () => ({}), flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: { getUuid: () => 'id' + (++uuid), formatDate: () => '14/12/2026 10:00:00' }
  });
  BACK.forEach(f => vm.runInContext(PF.fuente(f), ctx, { filename: f }));
  return n => vm.runInContext(n, ctx);
}
// Lo que arma procPlan → _procPlanGuardar, con el proceso y las filas de donde salió la vista
function porBackend(cambios, acts, pers, borrador) {
  const fn = cargarBackend();
  const proceso = Object.assign({}, PROCESO, cambios || {}), actuaciones = acts || ACTS, personas = pers || PERSONAS;
  const v = L.procVista(proceso, actuaciones, personas, HOY);
  const plan = L.procPlan(v, borrador, HOY);
  assert.deepEqual(plan.faltas, [], 'procPlan no debe dejar faltas en lo que manda al backend');
  let n = 0;
  return json(fn('_procPlanGuardar')(
    json({ conocido: v.conocido, nuevas: plan.nuevas, datos: plan.datos, personas: plan.personas }),
    json({ proceso, actuaciones, personas }),
    { hoy: '14/12/2026', ahora: '14/12/2026 10:00:00', quien: 'DANIEL', anio: '2026', piso: '2026-09-400', id: () => 'n' + (++n) }));
}

TB('_procPlanGuardar acepta lo de procPlan: caso completo (audiencia con subsidio y término, acta con la decisión, radicado adicional, licencia, dato)', { skip: backendOk ? false : 'apps_script_unificado.js no está (solo en PROYECTO CODE)' }, () => {
  const r = porBackend({}, null, null, { 'a_A-3_res': 'Se realizó', 'a_A-3_repo': 'Sí', 'a_A-3_repoRes': 'Se confirma', 'a_A-3_subs': '1', 'a_A-3_conc': '1',
    dec_multa: '1', dec_valor: '5000000', dec_fecha: '11/12/2026', dc_obs: 'Cambio', radAd: '20261234567', dc_licAp: 'Sí', dc_licAp: 'Sí', lic_n: '1234', lic_fecha: '01/12/2026' });
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.nuevas.length, 5);
  assert.equal(r.actualizaciones.length, 1);
  assert.equal(r.actualizaciones[0].RESULTADO, 'Se realizó');
  const acta = r.nuevas.find(a => a.TIPO === 'Acta de audiencia');
  assert.ok(!acta.NUMERO_ACTO, 'el acta no recibe número: es del proceso (2026-12-16)');
  assert.equal(r.proceso.DECISION, MULTA);
  assert.equal(r.proceso.ACTA_DECISION, acta.ID);
  assert.equal(r.proceso.ESTADO, 'En apelación');
  assert.equal(r.proceso.OBSERVACIONES, 'Cambio');
  assert.equal(r.proceso.VALOR_MULTA, '5000000');
  assert.equal(r.nuevas.find(a => a.TIPO === 'Apelación').FECHA, '11/12/2026');
  assert.equal(r.nuevas.find(a => a.TIPO === 'Radicado adicional').RADICADO_DOCUMENTO, '20261234567');
});

TB('_procPlanGuardar acepta lo de procPlan: corrección de la decisión, pago total, personas y otros actos con número previo', () => {
  const acts = ACTS.map(a => a.ID === 'A-3' ? Object.assign({}, a, { TIPO: 'Acta de audiencia', RESULTADO: 'Se realizó', NUMERO_ACTO: '2026-09-060' }) : a);
  let r = porBackend({ DECISION: MULTA, VALOR_MULTA: '5000000', ACTA_DECISION: 'A-3', FECHA_DECISION: '11/12/2026' }, acts, null,
    { dec_edit: '1', dec_multa: '1', dec_valor: '6000000', dec_corr: 'Error de digitación' });
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.proceso.VALOR_MULTA, '6000000');
  assert.equal(r.proceso.ACTA_DECISION, 'A-3', 'el acta no cambia');
  assert.equal(r.actualizaciones.length, 0);
  assert.equal(r.nuevas.length, 1);
  assert.equal(r.nuevas[0].TIPO, 'Corrección de la decisión');
  r = porBackend({ DECISION: MULTA, VALOR_MULTA: '5000000' }, null, null, { dc_pago: 'TOTAL', dc_pagoValor: '5.000.000', dc_pagoFecha: '10/12/2026' });
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.proceso.PAGO, 'TOTAL');
  assert.equal(r.proceso.PAGO_VALOR, '5.000.000');
  // Personas: un quejoso nuevo con apoderado y un documento corregido
  const v = vista();
  const nuevo = { nombre: 'Pedro Paz', doc: '1.222.333', apo: { nombre: 'Marta León', tp: '12.345' } };
  r = porBackend({}, null, null, { per: { q: v.quejosos.concat([nuevo]), i: v.infractores.map(x => x.id === 'PE-3' ? Object.assign({}, x, { doc: '43.210.988' }) : x) } });
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.personas.agregar.length, 2, 'Pedro Paz y su apoderado');
  assert.equal(r.personas.actualizar.length, 1, 'el documento de Jhon Jairo Restrepo');
  assert.equal(r.personas.quitar.length, 0);
  // Quitar al que sobra
  r = porBackend({}, null, null, { per: { q: v.quejosos, i: v.infractores.slice(0, 1) } });
  assert.equal(r.error, undefined, r.error);
  assert.deepEqual(r.personas.quitar, [4]);
  // Ejecutoria (número nuevo), verificación con resultado y otro acto con el número que ya traía
  r = porBackend({ DECISION: 'Demolición de obra', VALOR_MULTA: '' }, null, null, { eje_fecha: '11/12/2026', ver_fecha: '12/12/2026', ver_res: 'No cumplió', otros: [{ tipo: 'Auto de archivo', fecha: '10/12/2026', num: '2026-09-077' }] });
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.nuevas.length, 3);
  assert.ok(!r.nuevas.find(a => a.TIPO === 'Acta de ejecutoria').NUMERO_ACTO, 'la ejecutoria no recibe número');
  assert.equal(r.nuevas.find(a => a.TIPO === 'Auto de archivo').NUMERO_ACTO, '2026-09-077');
  assert.equal(r.proceso.ESTADO, 'Cerrado');
});

TB('_procPlanGuardar acepta lo de procPlan: apelación, segunda instancia con resultado y notificaciones; la duplicidad lleva el número del proceso', () => {
  let r = porBackend(CON_MULTA, null, null, { ape_fecha: '10/12/2026' });
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.proceso.ESTADO, 'En apelación');
  r = porBackend(CON_MULTA, ACTS.concat([{ ID: 'X-1', PROCESO: 'P-1310', TIPO: 'Apelación', FECHA: '01/12/2026' }]), null,
    { seg_fecha: '11/12/2026', seg_res: 'Confirma', not2_fecha: '12/12/2026', rem_fecha: '10/12/2026', rem_doc: 'Oficio 22' });
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.nuevas.length, 3, 'resolución, notificación y envío al superior');
  assert.equal(r.proceso.ESTADO, 'Abierto');
  const eje = [{ ID: 'X-1', PROCESO: 'P-1310', TIPO: 'Concesión del término de 60 días', FECHA: '01/09/2026' },
               { ID: 'X-2', PROCESO: 'P-1310', TIPO: 'Acta de ejecutoria', FECHA: '20/11/2026', NUMERO_ACTO: '2026-09-070' }];
  r = porBackend({ DECISION: MULTA, VALOR_MULTA: '5000000', ESTADO: 'Cerrado' }, ACTS.concat(eje), null, { dup_valor: '5000000' });
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.nuevas[0].NUMERO_ACTO, '2026-09-045', 'la duplicidad lleva el número de orden del proceso: el primero que tiene');
  // Control: lo mismo sin la concesión, mandado directo, el backend lo rechaza (procPlan lo evitó antes con la misma regla)
  const fn = cargarBackend();
  let n = 0;
  const directo = json(fn('_procPlanGuardar')(
    json({ conocido: PROCESO.MODIFICADO_EN, nuevas: [{ TIPO: 'Duplicidad de la multa', FECHA: '20/11/2026', DETALLE: 'x' }], datos: {}, personas: null }),
    json({ proceso: PROCESO, actuaciones: ACTS.concat(eje.slice(1)), personas: PERSONAS }),
    { hoy: '14/12/2026', ahora: '14/12/2026 10:00:00', quien: 'DANIEL', anio: '2026', piso: '2026-09-400', id: () => 'n' + (++n) }));
  assert.match(directo.error, /^Duplicidad: No se concedió/);
  const plan = L.procPlan(vista({ DECISION: MULTA, VALOR_MULTA: '5000000' }, ACTS.concat(eje.slice(1))), { dup_valor: '5000000' }, HOY);
  assert.equal('Duplicidad: ' + plan.form.blocked.dup, directo.error);
  assert.equal(plan.hay, false);
});

// ───────────────────── Citas de AUDIENCIAS en el recorrido (2026-12-15) ─────────────────────
const CITAS = [
  { idCupo: 'C-1', fecha: '11/12/2026', hora: '9:00', sustanciador: 'Juanse', citado: 'Luis Peña' },   // ese día ya hay «Audiencia»
  { idCupo: 'C-2', fecha: '10/12/2026', hora: '2:00', sustanciador: 'Víctor', citado: 'Luis Peña' },  // ya pasó, sin actuación
  { idCupo: 'C-3', fecha: '22/12/2026', hora: '9:00', sustanciador: 'Víctor', citado: '' }           // todavía no llega
];
const SOLO_RADICADO = ACTS.filter(a => a.TIPO !== 'Audiencia');

test('procVista: las citas de Audiencias entran al recorrido salvo si ese día ya hay una «Audiencia»', () => {
  const v = L.procVista(PROCESO, ACTS, PERSONAS, HOY, CITAS);
  const deAgenda = v.rec.filter(r => r.deAgenda);
  assert.deepEqual(deAgenda.map(r => r.id), ['cupo:C-2', 'cupo:C-3']);
  const c2 = deAgenda[0];
  assert.equal(c2.tipo, 'Audiencia');
  assert.equal(c2.pend, true, 'ya pasó y no tiene resultado');
  assert.equal(c2.sustancio, 'Víctor');
  assert.equal(c2.detalle, 'Ante Víctor · citado Luis Peña');
  assert.equal(deAgenda[1].prox, true);
  assert.equal(deAgenda[1].detalle, 'Ante Víctor');
  const fechas = v.rec.map(r => r.fecha);
  assert.ok(fechas.indexOf('10/12/2026') < fechas.indexOf('11/12/2026'), 'van en orden de fecha');
  assert.ok(L.procAvisos(L.procVista(PROCESO, SOLO_RADICADO, PERSONAS, HOY, [CITAS[1]]), HOY).some(a => a.corto === 'Audiencia sin resultado'));
  assert.equal(L.procVista(PROCESO, ACTS, PERSONAS, HOY).rec.some(r => r.deAgenda), false, 'sin citas, nada cambia');
});

test('procPlan: el resultado de una cita de Audiencias se guarda como «Audiencia» nueva, no como actualización', () => {
  const v = L.procVista(PROCESO, SOLO_RADICADO, PERSONAS, HOY, [CITAS[1]]);
  const plan = L.procPlan(v, { 'a_cupo:C-2_res': 'Se realizó', 'a_cupo:C-2_pre': 'Víctor', 'a_cupo:C-2_sus': 'Víctor' }, HOY);
  assert.deepEqual(plan.faltas, []);
  const aud = plan.nuevas.filter(a => a.TIPO === 'Audiencia');
  assert.equal(aud.length, 1);
  assert.equal(aud[0].FECHA, '10/12/2026');
  assert.equal(aud[0].HORA, '2:00');
  assert.equal(aud[0].RESULTADO, 'Se realizó');
  assert.equal(aud[0].PRESIDE, 'Víctor');
  assert.equal(plan.nuevas.some(a => a.ID), false, 'no lleva ID: es nueva');
  assert.equal(plan.hay, true);
});

TB('_procPlanGuardar acepta el resultado de una cita de Audiencias (crea la actuación con su resultado)', () => {
  const fn = cargarBackend();
  const v = L.procVista(PROCESO, SOLO_RADICADO, PERSONAS, HOY, [CITAS[1]]);
  const plan = L.procPlan(v, { 'a_cupo:C-2_res': 'No compareció el citado' }, HOY);
  assert.deepEqual(plan.faltas, []);
  let n = 0;
  const r = json(fn('_procPlanGuardar')(json({ conocido: v.conocido, nuevas: plan.nuevas, datos: plan.datos }),
    json({ proceso: PROCESO, actuaciones: SOLO_RADICADO, personas: PERSONAS }),
    { hoy: '14/12/2026', ahora: '14/12/2026 10:00:00', quien: 'DANIEL', anio: '2026', piso: '2026-09-400', id: () => 'n' + (++n) }));
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.nuevas.length, 1);
  assert.equal(r.nuevas[0].TIPO, 'Audiencia');
  assert.equal(r.nuevas[0].RESULTADO, 'No compareció el citado');
  assert.equal(r.nuevas[0].ID_CUPO, 'C-2', 'guarda el cupo que anota (2026-12-21)');
  assert.ok(!r.nuevas[0].NUMERO_ACTO, 'una audiencia no recibe número');
});

// ── Revisión externa del 2026-12-15 ──
test('procVista: dos citas el mismo día; se esconde solo la que ya tiene su «Audiencia» a esa hora', () => {
  const dos = [
    { idCupo: 'D-1', fecha: '11/12/2026', hora: '9:00', sustanciador: 'Ana', citado: '' },   // A las 9:00 ya hay «Audiencia»
    { idCupo: 'D-2', fecha: '11/12/2026', hora: '2:00', sustanciador: 'Ana', citado: '' }
  ];
  const acts = ACTS.map(a => a.TIPO === 'Audiencia' ? Object.assign({}, a, { HORA: '9:00' }) : a);
  const records = L.procVista(PROCESO, acts, PERSONAS, HOY, dos).rec;
  assert.equal(records.filter(r => r.idCupo === 'D-1' && !r.deAgenda).length, 1);
  const ids = records.filter(r => r.deAgenda).map(r => r.id);
  assert.deepEqual(ids, ['cupo:D-2']);
});

// ── Emparejar cita y audiencia anotada (2026-12-21, errores que encontró la revisión de GPT) ──
test('procVista: 8:00 y 08:00 son la misma hora (la audiencia anotada no vuelve a salir pendiente)', () => {
  const acts = ACTS.map(a => a.TIPO === 'Audiencia' ? Object.assign({}, a, { HORA: '08:00' }) : a);
  const cita = [{ idCupo: 'H-1', fecha: '11/12/2026', hora: '8:00AM', sustanciador: 'Ana', citado: '' }];
  const rec = L.procVista(PROCESO, acts, PERSONAS, HOY, cita).rec;
  assert.equal(rec.some(r => r.deAgenda), false);
  assert.equal(rec.filter(r => r.idCupo === 'H-1').length, 1);
  assert.equal(L.procMinutosHora('2:00'), L.procMinutosHora('2:00PM'));
  assert.equal(L.procMinutosHora('9:00 a. m.'), L.procMinutosHora('09:00'));
  assert.equal(L.procMinutosHora(''), null);
});

test('procVista: una audiencia sin hora no se come dos citas del mismo día', () => {
  const acts = ACTS.map(a => a.TIPO === 'Audiencia' ? Object.assign({}, a, { HORA: '' }) : a);
  const dos = [
    { idCupo: 'S-1', fecha: '11/12/2026', hora: '9:00AM', sustanciador: 'Ana', citado: '' },
    { idCupo: 'S-2', fecha: '11/12/2026', hora: '2:00PM', sustanciador: 'Ana', citado: '' }
  ];
  const rec = L.procVista(PROCESO, acts, PERSONAS, HOY, dos).rec;
  // Con duda no se empareja: las dos citas siguen a la vista (antes una desaparecía).
  assert.deepEqual(rec.filter(r => r.deAgenda).map(r => r.id), ['cupo:S-1', 'cupo:S-2']);
  // Con una sola cita ese día, la audiencia sin hora sí es la suya.
  assert.equal(L.procVista(PROCESO, acts, PERSONAS, HOY, [dos[0]]).rec.some(r => r.deAgenda), false);
});

test('procVista y procPlan: el cupo guardado (ID_CUPO) manda sobre la hora', () => {
  const acts = ACTS.map(a => a.TIPO === 'Audiencia' ? Object.assign({}, a, { HORA: '9:00', ID_CUPO: 'K-2' }) : a);
  const dos = [
    { idCupo: 'K-1', fecha: '11/12/2026', hora: '9:00AM', sustanciador: 'Ana', citado: '' },
    { idCupo: 'K-2', fecha: '11/12/2026', hora: '2:00PM', sustanciador: 'Ana', citado: '' }
  ];
  const rec = L.procVista(PROCESO, acts, PERSONAS, HOY, dos).rec;
  assert.deepEqual(rec.filter(r => r.deAgenda).map(r => r.id), ['cupo:K-1']);
  const v = L.procVista(PROCESO, SOLO_RADICADO, PERSONAS, HOY, [CITAS[1]]);
  const plan = L.procPlan(v, { 'a_cupo:C-2_res': 'No compareció el citado' }, HOY);
  assert.equal(plan.nuevas.find(a => a.TIPO === 'Audiencia').ID_CUPO, 'C-2');
});

test('procAvisos: un aviso por cada audiencia pasada sin resultado', () => {
  const v = L.procVista(PROCESO, SOLO_RADICADO, PERSONAS, HOY, [CITAS[1], { idCupo: 'C-4', fecha: '07/12/2026', hora: '9:00', sustanciador: 'Ana' }]);
  assert.equal(L.procAvisos(v, HOY).filter(a => a.tipo === 'audienciaSinResultado').length, 2);
});

test('procPlan: una multa nueva vuelve a revisar el pago total ya anotado', () => {
  const pagado = { DECISION: MULTA, VALOR_MULTA: '5000000', PAGO: 'TOTAL', PAGO_VALOR: '5000000', PAGO_FECHA: '10/12/2026' };
  const realizada = ACTS.map(a => a.TIPO === 'Audiencia' ? Object.assign({}, a, { RESULTADO: 'Se realizó' }) : a);
  const p = L.procPlan(vista(pagado, realizada), { dec_edit: 'SI', dec_multa: 'SI', dec_valor: '20000000', dec_corr: 'Error de cálculo', dec_fecha: '11/12/2026' }, HOY);
  assert.ok(faltasT(p).some(t => /^Pago: 5000000 es menos que la multa/.test(t)), faltasT(p).join(' | '));
});

test('procPlan: el pago con valor que no es número se frena', () => {
  const conDec = { DECISION: MULTA, VALOR_MULTA: '5000000' };
  const p = L.procPlan(vista(conDec), { dc_pago: 'TOTAL', dc_pagoValor: 'abc', dc_pagoFecha: '10/12/2026' }, HOY);
  assert.ok(faltasT(p).indexOf('Pago: el valor pagado debe ser un número mayor que cero.') >= 0);
});

test('procPlan: campos ocultos no se guardan (licencia con «No», ejecutoria sin decisión)', () => {
  const p = L.procPlan(vista(), { dc_licAp: 'No', lic_n: '1234', lic_fecha: '01/12/2026' }, HOY);
  assert.equal(acto(p, 'Licencia aportada'), undefined);
  assert.equal(acto(L.procPlan(vista(), { eje_fecha: '11/12/2026' }, HOY), 'Acta de ejecutoria'), undefined);
  assert.ok(acto(L.procPlan(vista(CON_MULTA), { eje_fecha: '11/12/2026' }, HOY), 'Acta de ejecutoria'));
});

test('La búsqueda por orden propia, carpeta o radicado adicional nunca deja una ficha fuera de los resultados', () => {
  const a = vista({ NUMERO_ORDEN: '2026-09-301' });
  const b = vista({ ID: 'P-2', CARPETA: '500B' }, [{ TIPO: 'Radicado adicional', RADICADO_DOCUMENTO: '20261123456' }]);
  const find = q => L.procVisibleCase(L.procFiltrar([a, b], { q }, HOY), a.id);
  assert.equal(find('2026-09-301'), a);
  assert.equal(find('500b'), b);
  assert.equal(find('20261123456'), b);
  assert.equal(find('inexistente'), null);
  assert.equal(L.procExistingCase([a, b], '20261123456', 'Proceso'), b);
  assert.equal(L.procVisibleCase(L.procFiltrar([a], { estado: 'Cerrado' }, HOY), a.id), null);
  assert.equal(find(''), a);
});

test('Apertura informa del origen de la orden y distingue espera, fallo y ausencia sin anticipar números', () => {
  const rad = '20261012345', visit = { ordenPolicia: '2026-09-305' };
  const preview = (orders, data, status) => L.procOrderPreview(rad, null, orders, data, status);
  assert.equal(L.procOrderPreview('', null, [], null), 'Escribe el radicado para comprobar la orden');
  for (const status of ['Buscando…', 'Falló la consulta']) assert.equal(preview([], null, status), status);
  assert.equal(preview([], null), 'El radicado no está en la base de visitas.');
  assert.equal(preview([], {}), 'Se asignará al crear');
  assert.equal(preview([], visit), '2026-09-305');
  for (const type of ['Suspensión preventiva', 'Suspensión en campo']) {
    const order = { TIPO: type, RADICADO: rad, NUMERO_ACTO: '2026-09-137', FECHA: '04/12/2026' };
    assert.equal(preview([order], visit), '2026-09-137 · ' + type + ' del 04/12/2026');
  }
});

test('Al desmarcar la decisión se excluyen los campos ocultos, incluidos documentos, pagos y cambios de estado', () => {
  const draft = { dec_demolicion: '', dec_fecha: '01/12/2026', ape_fecha: '02/12/2026', rem_doc: 'A',
    rem_fecha: '03/12/2026', seg_fecha: 'ayer', seg_res: 'Confirma', not2_fecha: 'ayer', eje_fecha: 'ayer',
    dc_pago: 'TOTAL', dc_pagoFecha: 'ayer', dc_pagoValor: '500', ver_res: 'Cumplió', ver_fecha: 'ayer',
    sscc_doc: 'B', rnmc_doc: 'C', per_doc: 'D', coa_fecha: 'ayer', dup_valor: '500', notd_fecha: 'ayer',
    fis_fecha: '04/12/2026', dc_barrio: '' };
  const plan = L.procPlan(vista(), Object.freeze(draft), HOY);
  assert.deepEqual(plan.nuevas.map(a => a.TIPO), ['Remisión a Fiscalía']);
  assert.deepEqual(plan.datos, { BARRIO: '' });
  assert.deepEqual(plan.faltas.map(f => f.s), ['decision']);
  assert.equal(plan.form.pending, false);
  const restored = L.procPlan(vista(), { ...draft, dec_demolicion: '1' }, HOY);
  assert.equal(acto(restored, 'Apelación').FECHA, draft.ape_fecha);
  assert.equal(restored.datos.ESTADO, 'En apelación');
  assert.ok(restored.faltas.some(f => f.k === 'seg_fecha'));
  const clean = L.procPlan(vista(), { ape_fecha: '10/12/2026', rem_doc: 'X', dc_pago: 'TOTAL' }, HOY);
  assert.deepEqual(clean.faltas, []);
  assert.equal(clean.hay, false);
});

test('Al revertir la reposición o el resultado, el subsidio oculto deja de bloquear la ejecutoria', () => {
  const v = vista(CON_MULTA);
  const draft = { 'a_A-3_res': 'Se realizó', 'a_A-3_repo': 'Sí', 'a_A-3_subs': '1',
    'a_A-3_repoRes': 'Confirma la decisión', eje_fecha: '12/12/2026' };
  for (const override of [{ 'a_A-3_repo': 'No' }, { 'a_A-3_res': 'Reprogramada' }]) {
    const b = { ...draft, ...override };
    const plan = L.procPlan(v, b, HOY);
    assert.equal(L.procApelacionPendiente(v, b), false);
    assert.deepEqual(plan.faltas, []);
    assert.ok(acto(plan, 'Acta de ejecutoria'));
    assert.equal(acto(plan, 'Apelación'), undefined);
    assert.equal(plan.datos.ESTADO, 'Cerrado');
  }
});

test('Los numerales del borrador actualizan las medidas y señalan cuál dejó de aplicar', () => {
  const p = L.procPlan(vista(), { dc_num: 'D-13', dec_demolicion: '1', dec_fecha: '10/12/2026' }, HOY);
  assert.deepEqual(p.form.measures, L.procMedidasProceso({ num: 'D-13' }));
  assert.deepEqual(p.form.invalid, ['demolicion']);
  assert.equal(p.faltas[0].k, 'dec_demolicion');
  assert.equal(p.datos.DECISION, undefined);
});

test('Anotar identifica la audiencia exacta y el vencimiento tiene prioridad en la tarjeta', () => {
  const v = vista({ ...CON_MULTA, FECHA_DECISION: '20/08/2026' });
  const alerts = L.procSortedAlerts(v, HOY);
  assert.equal(alerts[0].corto, 'Cobro coactivo · vence hoy');
  assert.equal(alerts.find(a => a.tipo === 'audienciaSinResultado').id, 'A-3');
  const per = { q: [{ nombre: 'Ana', apo: { nombre: '' } }], i: [{ nombre: '' }] };
  const plan = L.procPlan(v, { per, otros: [{ tipo: 'Otra' }] }, HOY);
  assert.deepEqual(plan.faltas.map(f => f.k), ['pk_q_0_apo_nombre', 'pk_i_0_nombre', 'otros.0.fecha']);
});

// ── Rediseño de la pantalla (2026-12-22) ──
test('procOrdenar: el expediente exacto va primero, después el radicado exacto y luego lo parcial, del último al primero', () => {
  const v = (id, carpeta, rad) => ({ id, carpeta, rad, numOrden: '', radAd: [] });
  const list = [v('a', '1', '20260000001'), v('b', '2310', '1'), v('c', '310', '20260000002'), v('d', '', 'x')];
  const ids = o => L.procOrdenar(list, o, HOY).map(x => x.id);
  assert.deepEqual(ids({ q: '1' }), ['a', 'b', 'c', 'd']);
  assert.deepEqual(ids({}), ['b', 'c', 'a', 'd']);
  assert.deepEqual(list.map(x => x.id), ['a', 'b', 'c', 'd'], 'no toca la lista original');
});

test('procOrdenar por plazo: lo más cercano a hoy primero y lo que no tiene plazo al final', () => {
  const hoy = '20/12/2026', list = ['1', '2', '3', '4'].map(n => ({ id: n, carpeta: n }));
  const alerts = new Map([['1', [{ tipo: 'cobroCoactivo', fecha: '01/01/2016' }]], ['2', [{ tipo: 'termino60', fecha: '22/12/2026' }]],
    ['3', [{ tipo: 'remitirApelacion', fecha: '19/12/2026' }]], ['4', [{ tipo: 'audienciaSinResultado', fecha: '20/12/2026' }]]]);
  assert.deepEqual(L.procOrdenar(list, { orden: 'plazo', alerts }, hoy).map(v => v.id), ['3', '2', '1', '4']);
});

test('procAvisoLista: una audiencia vieja o de un caso cerrado no llega a la tarjeta; un cobro pendiente sí', () => {
  const hoy = '20/12/2026', aud = fecha => ({ tipo: 'audienciaSinResultado', fecha });
  assert.equal(L.procAvisoLista({ estado: 'Abierto' }, [aud('10/12/2026')], hoy).fecha, '10/12/2026');
  assert.equal(L.procAvisoLista({ estado: 'Abierto' }, [aud('10/01/2024')], hoy), null);
  assert.equal(L.procAvisoLista({ estado: 'Cerrado' }, [aud('10/12/2026')], hoy), null);
  assert.equal(L.procAvisoLista({ estado: 'Cerrado' }, [aud('10/12/2026'), { tipo: 'cobroCoactivo' }], hoy).tipo, 'cobroCoactivo');
});

test('procResumenEtapas: sin decisión, lo posterior espera; con historial se puede consultar', () => {
  const hoy = '14/12/2026';
  const etapas = (p, recs, b = {}) => {
    const v = L.procVista(Object.assign({ TIPO: 'Proceso', CARPETA: '1', NUMERALES: 'A-4' }, p), recs, [], hoy);
    return Object.fromEntries(L.procResumenEtapas(v, L.procFormState(v, b, hoy), b, hoy).map(e => [e.id, e]));
  };
  let e = etapas({}, [{ ID: 'x', TIPO: 'Audiencia', FECHA: '10/12/2026' }], { a_x_res: 'Se realizó' });
  assert.equal(e.agenda.alerta, 'Sin resultado: 10/12/2026');
  assert.equal(e.agenda.borrador, true);
  assert.equal(e.decision.borrador, false);
  // «per» son las personas; «per_…», el cobro persuasivo.
  assert.equal(etapas({ DECISION: 'Multa', FECHA_DECISION: '01/12/2026' }, [], { per: { q: [], i: [] } }).cobro.borrador, false);
  assert.equal(etapas({ DECISION: 'Multa', FECHA_DECISION: '01/12/2026' }, [], { per_doc: 'x' }).cobro.borrador, true);
  assert.deepEqual([e.recursos.luego, e.firmeza.luego, e.cobro.luego], Array(3).fill('Después de la decisión'));
  assert.equal(e.remisiones.luego, '');
  e = etapas({}, [{ TIPO: 'Acta de ejecutoria', FECHA: '01/02/2020' }, { TIPO: 'Nulidad', FECHA: '03/02/2020' }]);
  assert.equal(e.firmeza.luego, '');
  assert.match(e.firmeza.texto, /01\/02\/2020/);
  assert.match(e.otros.texto, /Nulidad/);
  e = etapas({ DECISION: 'Archivo', FECHA_DECISION: '01/12/2026' }, []);
  assert.equal(e.cobro.luego, 'La decisión no trae multa');
  assert.match(e.decision.texto, /^Archivo/);
});

test('procFiltrar: «Audiencia sin resultado» trae también las viejas', () => {
  const v = (id, fecha, resultado) => Object.assign(L.procVista({ ID: id, TIPO: 'Proceso', CARPETA: id }, [{ TIPO: 'Audiencia', FECHA: fecha, RESULTADO: resultado }], [], HOY));
  assert.deepEqual(L.procFiltrar([v('1', '10/01/2020', ''), v('2', '10/01/2020', 'Se realizó')], { audiencia: true }, HOY).map(x => x.id), ['1']);
});

test('Inicio › Audiencias: los tres sustanciadores siempre se pueden elegir, sin repetir a quien ya tiene citas', () => {
  assert.deepEqual(L.procSustanciadoresAudiencias([]).map(s => s.nombre), ['Juanse Pinzon', 'Patricia Lopez', 'Victor Quiroz']);
  const con = L.procSustanciadoresAudiencias([{ sustanciador: 'VICTOR QUIROZ' }, { sustanciador: 'JUANSE' }, { sustanciador: 'CARLOS MEJIA' }]);
  assert.deepEqual(con.map(s => s.nombre), ['JUANSE', 'Patricia Lopez', 'VICTOR QUIROZ']);
});

test('procSupervisorWeek: la cita anotada en una visita toma el sustanciador del expediente del caso', () => {
  const days = [new Date(2026, 11, 14)];
  const visit = { _idx: 1, ID_VISITA: 'V1', RADICADO: '20261000001', 'ESTADO VISITA': 'COMPLETADO', 'FECHA CITACION': '14/12/2026 9:00 a. m.' };
  const views = [L.procVista({ ID: 'P', TIPO: 'Proceso', CARPETA: '7', RADICADO: '20261000001', SUSTANCIADOR: 'Patricia Lopez' }, [], [], HOY)];
  const week = (v, owner) => L.procSupervisorWeek([visit], [], days, v, owner)[0];
  assert.equal(week(views)[0].sustanciador, 'Patricia Lopez');
  assert.equal(week(views, 'PATRICIA LOPEZ').length, 1);
  assert.equal(week(views, 'Victor Quiroz').length, 0);
  assert.equal(week([])[0].sustanciador || '', '', 'sin expediente no se inventa');
});

test('procIndiceCitas: qué le falta a cada audiencia en la lista', () => {
  const cupo = (id, fecha, rad, extra) => Object.assign({ idCupo: id, fecha, hora: '9:00AM', radicado: rad, estado: 'RESERVADO' }, extra);
  const c1 = cupo('c1', '14/12/2026', '20261000001'), c2 = cupo('c2', '14/12/2026', '20261000002'), c3 = cupo('c3', '14/12/2030', '20261000001');
  const P = (id, rad, tipo) => ({ ID: id, TIPO: tipo || 'Proceso', CARPETA: '7' + id, RADICADO: rad });
  const views = [
    L.procVista(P('1', '20261000001'), [], [], new Date(2026, 11, 14), [c1, c3]),
    L.procVista(P('2', '20261000002'), [{ ID: 'A', TIPO: 'Audiencia', FECHA: '14/12/2026', HORA: '9:00', RESULTADO: 'Se realizó', ID_CUPO: 'c2' }], [], new Date(2026, 11, 14), [c2]),
    L.procVista(P('3', '20261000003', 'Sin infracción'), [], [], new Date(2026, 11, 14)),
  ];
  const de = L.procIndiceCitas(views), hoy = '14/12/2026';
  assert.equal(de(c1, hoy).estado, 'pendiente');
  assert.equal(de(c2, hoy).estado, 'anotado');
  assert.equal(de(c3, hoy).estado, 'futura');
  assert.equal(de(cupo('c4', '14/12/2026', '20261000003'), hoy).estado, 'otro');
  assert.equal(de(cupo('c5', '14/12/2026', '20261000009'), hoy).estado, 'abrir', 'llegó el día y no tiene expediente');
  assert.equal(de(cupo('c6', '15/12/2026', '20261000009'), hoy).estado, 'sinExpediente', 'antes de la audiencia no se abre');
  assert.equal(de(cupo('c7', '14/12/2026', 'OPERATIVO'), hoy).estado, 'sinExpediente');
  assert.equal(de(null, hoy), null);
  // Decretar la inspección exige expediente.
  assert.equal(L.procExpedienteDelCaso(views, { radicado: '20261000001' }), '71');
  assert.equal(L.procExpedienteDelCaso(views, { radicado: '20261000003' }), '', 'sin infracción no es expediente');
  assert.equal(L.procExpedienteDelCaso(views, { radicado: '20261000009' }), '');
  assert.equal(L.procExpedienteDelCaso([], {}), '');
});

// ── Cruce con las visitas (2026-12-22, bloque 3) ──
const CASO_A = '20261000001', CASO_B = '20261000002';
const VIS = [
  { RADICADO: CASO_A, ID_VISITA: 'v1', 'N° VISITA': '1', 'ESTADO VISITA': 'COMPLETADO', 'FECHA DE VISITA': '01/10/2026', 'VISITADOR(ES)': 'ANA RUIZ / LUIS', LINK_PDF_ACTA: 'acta1', 'RADICADOS REITERADOS': CASO_B },
  { RADICADO: CASO_A, ID_VISITA: 'v2', 'N° VISITA': '2', 'ESTADO VISITA': 'COMPLETADO', 'FECHA DE VISITA': '10/11/2026', 'VISITADOR(ES)': 'LUIS', DILIGENCIA: 'INSPECCION AL LUGAR', LINK_DOCX_INFORME: 'inf2' },
  { RADICADO: CASO_A, ID_VISITA: 'v3', 'N° VISITA': '3', 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '20/12/2026', HORA_PROGRAMADA: '9:00AM', 'VISITADOR(ES)': 'LUIS', DILIGENCIA: 'INSPECCION AL LUGAR' },
];
const datosCaso = visitas => ({ procesos: [{ ID: 'p1', TIPO: 'Proceso', CARPETA: '71', ESTADO: 'Abierto', RADICADO: CASO_A, ID_VISITA: 'v1' }],
  actuaciones: { p1: [{ ID: 'a1', TIPO: 'Visita técnica', FECHA: '01/10/2026' }] }, visitas });

test('El recorrido lee las visitas del caso: no repite la anotada, agrega las demás y la programada', () => {
  const v = L.procViews(datosCaso(VIS), HOY)[0];
  const r = L.procRecorrido(v.rec, L.procVisitasRecorrido(v.visitas));
  assert.deepEqual(r.map(x => [x.fecha, x.tipo, x.acta || x.informe || '']), [
    ['20/12/2026', 'Inspección al lugar', ''], ['10/11/2026', 'Inspección al lugar', 'inf2'], ['01/10/2026', 'Visita técnica', 'acta1']]);
  assert.match(r[0].detalle, /^Programada · 9:00 · Luis$/);
  assert.equal(v.rec.length, 1, 'no cambia lo del proceso');
  const dec = L.procVisitasRecorrido([Object.assign({}, VIS[0], { INSPECCION_DECRETADA: '05/12/2026 · Ana' })]);
  assert.deepEqual([dec[1].tipo, dec[1].fecha], ['Inspección al lugar decretada', '05/12/2026']);
});

test('Audiencias muestra la visita de la app y no repite la del Excel', () => {
  const act = (ID, TIPO, FECHA, x) => Object.assign({ ID, TIPO, FECHA, POR: 'IMPORTACIÓN' }, x);
  const d = datosCaso(VIS);
  d.actuaciones.p1 = [act('a1', 'Visita técnica', '01/10/2026'),
    act('a2', 'Inspección al lugar', '01/10/2026', { HORA: '10:00AM', RESULTADO: 'Sin resultado · caso nuevo' }),
    act('a3', 'Audiencia', '20/11/2026', { HORA: '9:00AM', RESULTADO: 'Se realizó' }),
    act('a4', 'Inspección al lugar', '24/11/2026')];
  const v = L.procViews(d, HOY)[0], r = L.procActosEtapa(v, 'agenda');
  assert.deepEqual(r.map(x => [x.fecha, x.tipo, x.acta || x.informe || '', x.por]), [
    ['01/10/2026', 'Visita técnica', 'acta1', ''],
    ['10/11/2026', 'Inspección al lugar', 'inf2', ''],
    ['20/11/2026', 'Audiencia', '', 'IMPORTACIÓN'],
    ['24/11/2026', 'Inspección al lugar', '', 'IMPORTACIÓN']], 'la del Excel sin visita ese día se conserva; la programada va aparte');
  assert.match(r[0].detalle, /Ana$/);
  assert.equal(r[0].resultado, '');
  assert.equal(r[0].hora, r[2].hora.replace('9', '10'), 'conserva la hora de la fila que no se repite');
  assert.equal(v.rec.length, 4, 'no cambia lo guardado');
  assert.equal(L.procRecorrido(v.rec, L.procVisitasRecorrido(v.visitas)).filter(x => x.fecha === '01/10/2026').length, 1, 'el Recorrido tampoco la repite');
  // Sin visitas leídas (cargando o sin señal) sale lo guardado; lo anotado a mano no se quita.
  assert.equal(L.procActosEtapa(L.procViews(Object.assign({}, d, { visitas: [] }), HOY)[0], 'agenda').length, 4);
  d.actuaciones.p1[1].POR = 'Víctor Quiroz';
  assert.equal(L.procActosEtapa(L.procViews(Object.assign({}, d), HOY)[0], 'agenda').filter(x => x.fecha === '01/10/2026').length, 2);
});

test('Un reiterado encuentra el caso principal, y uno con visitas propias es su propio caso', () => {
  const views = L.procViews(datosCaso(VIS), HOY);
  assert.deepEqual(L.procFiltrar(views, { q: CASO_B }, HOY).length, 1);
  assert.equal(L.procExistingCase(views, CASO_B, 'Proceso').id, 'p1');
  assert.equal(L.procRelacion(views)({ radicado: CASO_B }).views[0].id, 'p1');
  assert.equal(L.procRelacion(views)({ idVisita: 'v2' }).views[0].id, 'p1', 'por la visita de seguimiento');
  const propio = L.procViews(datosCaso(VIS.concat({ RADICADO: CASO_B, ID_VISITA: 'v9' })), HOY);
  assert.equal(L.procExistingCase(propio, CASO_B, 'Proceso'), null);
});

test('procRelacion: con el radicado en dos procesos se elige; el cupo ya anotado decide', () => {
  const c = { idCupo: 'c1', fecha: '14/12/2026', hora: '9:00AM', radicado: CASO_A };
  const P = id => ({ ID: id, TIPO: 'Proceso', CARPETA: id, RADICADO: CASO_A });
  const dos = [L.procVista(P('1'), [], [], HOY, [c]), L.procVista(P('2'), [], [], HOY, [c])];
  assert.equal(L.procIndiceCitas(dos)(c, '14/12/2026').estado, 'varios');
  dos[1] = L.procVista(P('2'), [{ ID: 'a', TIPO: 'Audiencia', FECHA: '14/12/2026', ID_CUPO: 'c1', RESULTADO: 'Se realizó' }], [], HOY, []);
  assert.deepEqual([L.procIndiceCitas(dos)(c, '14/12/2026').estado, L.procIndiceCitas(dos)(c, '14/12/2026').view.id], ['anotado', '2']);
});

test('Numerales de la visita y resumen del caso para la ficha', () => {
  assert.equal(L.procNumeralesDeVisita('C12: Destinación no autorizada | A4: Sin licencia o caducada'), 'A-4 · C-12');
  assert.equal(L.procNumeralesDeVisita('No se evidencia infracción'), '');
  const v = acts => L.procVista({ ID: 'p', TIPO: 'Proceso', ESTADO: 'Abierto' }, acts, [], HOY);
  assert.equal(L.procResumenCaso(v([{ TIPO: 'Audiencia', FECHA: '12/11/2026', RESULTADO: 'Se realizó' }]), HOY), 'Abierto · audiencia el 12/11/2026: se realizó');
  assert.equal(L.procResumenCaso(v([{ TIPO: 'Audiencia', FECHA: '12/11/2030' }]), HOY), 'Abierto · audiencia el 12/11/2030');
  assert.equal(L.procResumenCaso(v([]), HOY), 'Abierto');
});

test('Un radicado con varias direcciones: cada visita va a su expediente y el recorrido no las mezcla', () => {
  const d1 = 'CL 50 # 32-10', d2 = 'CR 61 # 47-30';
  const V = (id, dir, x) => Object.assign({ RADICADO: CASO_A, ID_VISITA: id, 'ESTADO VISITA': 'COMPLETADO', 'FECHA DE VISITA': '01/10/2026', 'DIRECCION INFRACCION': dir }, x);
  const P = (id, dir) => ({ ID: id, TIPO: 'Proceso', CARPETA: id, RADICADO: CASO_A, DIRECCION_OBRA: dir });
  const visitas = [V('v1', d1), V('v2', d2)];
  const dos = L.procViews({ procesos: [P('1', d1), P('2', d2)], visitas }, HOY);
  assert.deepEqual(dos.map(v => v.visitas.map(f => f.ID_VISITA)), [['v1'], ['v2']]);
  const de = id => L.procRelacion(dos)({ idVisita: id, radicado: CASO_A }).views.map(v => v.id);
  assert.deepEqual([de('v1'), de('v2')], [['1'], ['2']]);
  const cita = { idCupo: 'c1', fecha: '14/12/2026', hora: '9:00AM', radicado: CASO_A, idVisita: 'v2' };
  assert.equal(L.procIndiceCitas(dos)(cita, '14/12/2026').estado, 'varios', 'una cita se elige');
  const uno = L.procViews({ procesos: [P('1', d1)], visitas }, HOY);
  assert.deepEqual(L.procRelacion(uno)({ idVisita: 'v2', radicado: CASO_A }).views, [], 'la otra dirección aún no tiene');
  assert.equal(L.procExistingCase(uno, CASO_A, 'Proceso', d2), null);
  assert.equal(L.procExistingCase(uno, CASO_A, 'Proceso', 'CALLE 50 32 10').id, '1');
  assert.equal(L.procExistingCase(uno, CASO_A, 'Proceso', 'Finca El Roble').id, '1');
  assert.equal(L.procExistingCase(uno, CASO_A, 'Proceso', 'Finca El Roble', true), null);
  assert.deepEqual(L.procLugares(visitas).map(x => x.direccion), [d1, d2]);
  assert.deepEqual(L.procLugares([V('v1', d1), V('v3', d1 + ' AP 301')]), []);
  const mal = L.procViews({ procesos: [P('1', 'CL 50 # 32-12')], visitas: [V('v1', d1)] }, HOY);
  assert.deepEqual(mal[0].visitas.length, 1, 'una sola dirección mal escrita sigue siendo el caso');
  const { conExpedienteDelCaso } = require('../utils.js');
  assert.deepEqual(conExpedienteDelCaso([V('v1', d1, { EXPEDIENTE: '10' }), V('v2', d2), V('v3', d1)]).map(f => f.EXPEDIENTE || ''), ['10', '', '10']);
});

test('La decisión es de una audiencia: la fecha sale de ella y no se escribe', () => {
  const realizada = (id, fecha, extra) => Object.assign({ ID: id, PROCESO: 'P-1310', TIPO: 'Audiencia', FECHA: fecha, HORA: '9:00', RESULTADO: 'Se realizó', SUSTANCIO: 'Víctor' }, extra);
  const dec = { dec_multa: '1', dec_valor: '5000000' };
  // Sin ninguna realizada no hay de cuál tomarla; la que se está anotando ya cuenta
  assert.deepEqual(L.procAudienciasDecision(vista(), {}), []);
  assert.deepEqual(L.procAudienciasDecision(vista(), { 'a_A-3_res': 'Se realizó' }).map(x => x.fecha), ['11/12/2026']);
  let p = L.procPlan(vista(), Object.assign({ 'a_A-3_res': 'Se realizó' }, dec), HOY);
  assert.deepEqual(p.faltas, []);
  assert.equal(acto(p, 'Acta de audiencia').FECHA, '11/12/2026');
  // Varias: la última, o la elegida; una fecha que no es de audiencia no vale
  const dos = vista({}, [realizada('B-1', '01/10/2026'), realizada('B-2', '02/11/2026')]);
  assert.equal(acto(L.procPlan(dos, dec, HOY), 'Acta de audiencia').FECHA, '02/11/2026');
  assert.equal(acto(L.procPlan(dos, Object.assign({ dec_fecha: '01/10/2026' }, dec), HOY), 'Acta de audiencia').FECHA, '01/10/2026');
  assert.equal(acto(L.procPlan(dos, Object.assign({ dec_fecha: '05/11/2026' }, dec), HOY), 'Acta de audiencia').FECHA, '02/11/2026');
  // Sin marcar nada no hay cambios pendientes
  assert.deepEqual(L.procPlan(dos, {}, HOY).nuevas, []);
  assert.deepEqual(L.procPlan(dos, {}, HOY).faltas, []);
  // Un acta importada sin su audiencia también dice cuándo fue; un día con otra audiencia no realizada, no
  assert.deepEqual(L.procAudienciasDecision(vista({}, [{ ID: 'C-1', TIPO: 'Acta de audiencia', FECHA: '03/11/2026' }]), {}).map(x => x.fecha), ['03/11/2026']);
  assert.deepEqual(L.procAudienciasDecision(vista({}, [realizada('B-1', '01/10/2026'), realizada('B-2', '01/10/2026', { HORA: '14:00', RESULTADO: 'Cancelada' })]), {}), []);
});

test('procAudienciaDecidio y procRazonDecision', () => {
  const v = L.procVista(Object.assign({}, PROCESO, CON_MULTA, { ACTA_DECISION: 'C-1' }), [
    { ID: 'B-1', TIPO: 'Audiencia', FECHA: '01/10/2026', RESULTADO: 'Se realizó' }, { ID: 'B-2', TIPO: 'Audiencia', FECHA: '02/11/2026', RESULTADO: 'Se realizó' },
    { ID: 'C-1', TIPO: 'Acta de audiencia', FECHA: '02/11/2026' }], PERSONAS, HOY);
  assert.deepEqual(v.rec.filter(r => L.procAudienciaDecidio(v, r)).map(r => r.id), ['B-2']);
  assert.equal(L.procRazonDecision([], 'multa'), '');
  assert.equal(L.procRazonDecision(['multa'], 'demolicion'), '');
  assert.match(L.procRazonDecision(['multa'], 'archivo'), /No se combina/);
  assert.match(L.procRazonDecision(['archivo'], 'multa'), /«Archivo»/);
});

test('El resumen de la audiencia se busca con la clave de Audiencias', () => {
  const data = { procesos: [{ ID: 'p1', RADICADO: '20261000001' }], personas: {},
    actuaciones: { p1: [{ ID: 'A1', TIPO: 'Audiencia', FECHA: '01/10/2026', RESULTADO: 'Se realizó' },
      { ID: 'A2', TIPO: 'Audiencia', FECHA: '02/10/2026', ID_CUPO: 'c1' }, { ID: 'A3', TIPO: 'Visita', FECHA: '01/10/2026' }] },
    citas: { p1: [{ idCupo: 'c1', fecha: '02/10/2026', hora: '9:00', radicado: '20261000009' }] },
    resumenes: { 'act:A1': { texto: 'Compareció.' }, 'cupo:c1:20261000009': { texto: 'Con el reiterado.' }, 'cupo:c1:20269999999': { texto: 'De otro caso.' } } };
  const rec = L.procViews(data, HOY)[0].rec, de = id => rec.find(r => r.id === id);
  assert.equal(de('A1').resumen.texto, 'Compareció.');
  assert.equal(de('A2').resumen.texto, 'Con el reiterado.');
  assert.equal(de('A3').idResumen, undefined);
  // Sin resumen todavía, se escribe con el radicado del proceso; nunca se toma el de otro caso.
  const sin = L.procViews({ ...data, resumenes: { 'cupo:c1:20269999999': { texto: 'De otro caso.' } } }, HOY)[0].rec.find(r => r.id === 'A2');
  assert.equal(sin.idResumen, 'cupo:c1:20261000001'); assert.equal(sin.resumen, null);
});

test('El resultado solo se pide de las audiencias del 29/12/2026 en adelante (decisión del usuario)', () => {
  L._fijarResultadoDesde(CORTE);
  try {
    const hoy = '04/01/2027';
    const citas = ['18/06/2026', '28/12/2026', '29/12/2026'].map((fecha, i) => ({ idCupo: 'C' + i, fecha, hora: '9:00AM', sustanciador: 'JUANSE' }));
    const v = L.procVista({ ...PROCESO, DECISION: '', ACTA_DECISION: '' }, [], [], hoy, citas);
    assert.deepEqual(v.rec.map(r => [r.fecha, r.pend, r.vieja]),
      [['18/06/2026', false, true], ['28/12/2026', false, true], ['29/12/2026', true, false]]);
    assert.deepEqual(L.procAvisos(v, hoy).filter(a => a.tipo === 'audienciaSinResultado').map(a => a.fecha), ['29/12/2026']);
    const estado = i => L.procIndiceCitas([{ ...v, tipo: 'Proceso' }])({ ...citas[i], radicado: v.rad }, hoy).estado;
    assert.deepEqual([estado(0), estado(1), estado(2)], ['vieja', 'vieja', 'pendiente']);
    // En los textos no se dice «sin resultado» de una vieja, y su día sirve para la decisión.
    const sola = L.procVista({ ...PROCESO, DECISION: '', ACTA_DECISION: '' }, [], [], hoy, citas.slice(0, 1));
    assert.equal(L.procDatosCaso(sola, hoy).audiencia.resultado, '');
    assert.match(L.procResumenCaso(sola, hoy), /audiencia el 18\/06\/2026$/);
    assert.deepEqual(L.procAudienciasDecision(sola, {}).map(a => a.fecha), ['18/06/2026']);
  } finally { L._fijarResultadoDesde('01/01/2000'); }
});

test('procDeNuevoAViejo: la programada, luego lo último; mismo día por hora; sin fecha al final', () => {
  const r = (fecha, hora, prox) => ({ fecha, hora, prox });
  const l = [r('16/11/2026'), r('18/11/2026'), r('09/12/2026', '3:30PM'), r('', '9:00AM'), r('22/12/2026', '11:00AM'), r('22/12/2026', '2:00PM'), r('29/03/2027', '2:00PM', true)];
  assert.deepEqual(L.procDeNuevoAViejo(l).map(x => x.fecha + ' ' + (x.hora || '')),
    ['29/03/2027 2:00PM', '22/12/2026 2:00PM', '22/12/2026 11:00AM', '09/12/2026 3:30PM', '18/11/2026 ', '16/11/2026 ', ' 9:00AM']);
  assert.equal(l[0].fecha, '16/11/2026', 'no cambia la lista original');
  assert.deepEqual(L.procDeNuevoAViejo([r('22/12/2026', '3:00PM'), r('22/12/2026', ''), r('22/12/2026', '9:00AM')].reverse()).map(x => x.hora), ['3:00PM', '9:00AM', ''], 'la que no tiene hora no desordena el día');
  assert.deepEqual(L.procDeNuevoAViejo([r('22/12/2026', '12:00AM'), r('22/12/2026', '')]).map(x => x.hora), ['12:00AM', ''], 'medianoche no es «sin hora»');
});

test('procRecorrido: el mismo día ordena por hora, como la Agenda', () => {
  const rec = [{ tipo: 'Audiencia', fecha: '22/12/2026', hora: '4:00PM' }, { tipo: 'Audiencia', fecha: '22/12/2026', hora: '9:00AM' }];
  assert.deepEqual(L.procRecorrido(rec, []).map(x => x.hora), ['4:00PM', '9:00AM']);
  assert.deepEqual(L.procRecorrido(rec.slice().reverse(), []).map(x => x.hora), ['4:00PM', '9:00AM'], 'no depende del orden guardado');
});
