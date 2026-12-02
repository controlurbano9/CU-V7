// ═══════════════════════════════════════════════════════════════
// tests/hoja-editar.test.js — editar en la hoja Visitas (paso 3 de la
// propuesta D, 2026-12-01): la fila es lo que se guarda, cada guardado lleva
// lo que se vio de la fila (`conocido`) y «Deshacer» es la acción inversa con
// el mismo control.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { conocidoDeFila, esInspeccionHoja, bloqueoEdicionHoja, faltaGuardadoHoja, planGuardadoHoja,
  planDevolverInspeccionHoja, opcionesFechaHoja, horasOcupadasHoja } = require('../utils.js');

const AH = 'ALEJANDRO HERNANDEZ', MH = 'MAURICIO HERRERA';
const V = o => Object.assign({ _idx: 10, RADICADO: '20261000010', ID_VISITA: 'V-10', 'ESTADO VISITA': 'PENDIENTE',
  COMUNA: '8', 'DIRECCION INFRACCION': 'CR 52 # 47-15' }, o);

test('conocido: lo que se vio de la fila, con la fecha en DD/MM/YYYY', () => {
  assert.deepEqual(conocidoDeFila(V({ 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MH, 'FECHA ASIGNACION VISITA': '2/12/2026' })),
    { estado: 'ASIGNADO', visitador: MH, fecha: '02/12/2026' });
  assert.deepEqual(conocidoDeFila(V()), { estado: 'PENDIENTE', visitador: '', fecha: '' });
});

test('quién edita: visitas solo el admin; inspecciones admin y supervisor; nada iniciado', () => {
  assert.equal(bloqueoEdicionHoja(V(), 'ADMIN'), '');
  assert.match(bloqueoEdicionHoja(V(), 'SUPERVISOR'), /Solo el admin/);
  const insp = V({ INSPECCION_DECRETADA: '25/11/2026 · PATRICIA LOPEZ', 'ESTADO VISITA': 'COMPLETADO' });
  assert.equal(esInspeccionHoja(insp), true);
  assert.equal(bloqueoEdicionHoja(insp, 'ADMIN'), '', 'decretada sobre una visita completada: se programa');
  assert.match(bloqueoEdicionHoja(insp, 'INSPECTOR'), /Solo admin y supervisores/);
  assert.match(bloqueoEdicionHoja(V({ 'ESTADO VISITA': 'COMPLETADO' }), 'ADMIN'), /completada/);
  const progr = V({ DILIGENCIA: 'INSPECCIÓN AL LUGAR', 'ESTADO VISITA': 'ASIGNADO' });
  assert.equal(bloqueoEdicionHoja(progr, 'SUPERVISOR'), '');
  assert.match(bloqueoEdicionHoja(V({ 'ESTADO VISITA': 'INICIADO' }), 'ADMIN'), /iniciada/);
});

test('lo que falta: fecha, inspector y, en una inspección, la hora', () => {
  assert.equal(faltaGuardadoHoja(V(), {}), 'fecha');
  assert.equal(faltaGuardadoHoja(V(), { fecha: '02/12/2026' }), 'inspector');
  assert.equal(faltaGuardadoHoja(V(), { fecha: '02/12/2026', inspector: MH }), '');
  assert.equal(faltaGuardadoHoja(V({ DILIGENCIA: 'INSPECCION AL LUGAR' }), { fecha: '02/12/2026', inspector: MH }), 'hora');
});

test('asignar una pendiente: asignarRadicado con conocido; deshacer = desasignar con lo que quedó', () => {
  const p = planGuardadoHoja(V(), { fecha: '02/12/2026', inspector: MH }, [], 'ADMIN');
  assert.equal(p.payload.accion, 'asignarRadicado');
  assert.equal(p.payload.fechaAsignacion, '02/12/2026');
  assert.equal(p.payload.idVisita, 'V-10');
  assert.deepEqual(p.payload.conocido, { estado: 'PENDIENTE', visitador: '', fecha: '' });
  assert.equal(p.deshacer.accion, 'desasignarRadicado');
  assert.deepEqual(p.deshacer.conocido, { estado: 'ASIGNADO', visitador: MH, fecha: '02/12/2026' });
});

test('mover una asignada: deshacer vuelve a la asignación anterior', () => {
  const f = V({ 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': AH, 'FECHA ASIGNACION VISITA': '01/12/2026' });
  const p = planGuardadoHoja(f, { fecha: '03/12/2026', inspector: MH }, [], 'ADMIN');
  assert.deepEqual(p.payload.conocido, { estado: 'ASIGNADO', visitador: AH, fecha: '01/12/2026' });
  assert.equal(p.deshacer.accion, 'asignarRadicado');
  assert.equal(p.deshacer.inspector, AH);
  assert.equal(p.deshacer.fechaAsignacion, '01/12/2026');
  assert.deepEqual(p.deshacer.conocido, { estado: 'ASIGNADO', visitador: MH, fecha: '03/12/2026' });
});

test('sin datos completos o sin permiso no hay pedido', () => {
  assert.deepEqual(planGuardadoHoja(V(), { fecha: '02/12/2026' }, [], 'ADMIN'), { falta: 'inspector' });
  assert.ok(planGuardadoHoja(V(), { fecha: '02/12/2026', inspector: MH }, [], 'SUPERVISOR').bloqueo);
});

test('inspección decretada: programarInspecciones en el modo de la Agenda, sin deshacer', () => {
  // Caso con visita completada y decreto: va como visita nueva (modo «nueva»).
  const f = V({ 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': MH, INSPECCION_DECRETADA: '25/11/2026 · PATRICIA LOPEZ' });
  const p = planGuardadoHoja(f, { fecha: '02/12/2026', inspector: MH, hora: '10:00AM' }, [f], 'SUPERVISOR');
  assert.equal(p.payload.accion, 'programarInspecciones');
  const it = p.payload.items[0];
  assert.equal(it.modo, 'nueva');
  assert.equal(it.fila, 10);
  // Con una visita pendiente del caso, se monta sobre ella.
  const viva = V({ _idx: 12, 'ESTADO VISITA': 'PENDIENTE' });
  const p2 = planGuardadoHoja(f, { fecha: '02/12/2026', inspector: MH, hora: '10:00AM' }, [f, viva], 'ADMIN');
  assert.equal(p2.payload.items[0].modo, 'montar');
  assert.equal(p2.payload.items[0].fila, 12);
  assert.equal(it.hora, '10:00AM');
  assert.equal(it.programadaConocida, '');
  assert.equal(p.deshacer, null);
});

test('inspección programada: se reprograma con lo que se vio', () => {
  const f = V({ 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MH, DILIGENCIA: 'INSPECCIÓN AL LUGAR',
    'FECHA ASIGNACION VISITA': '02/12/2026', HORA_PROGRAMADA: '10:00AM' });
  const p = planGuardadoHoja(f, { fecha: '03/12/2026', inspector: MH, hora: '9:00AM' }, [f], 'ADMIN');
  const it = p.payload.items[0];
  assert.equal(it.modo, 'reprogramar');
  assert.equal(it.programadaConocida, '02/12/2026 10:00AM');
  const d = planDevolverInspeccionHoja(f);
  assert.equal(d.accion, 'devolverInspeccion');
  assert.equal(d.programadaConocida, '02/12/2026 10:00AM');
  assert.equal(planDevolverInspeccionHoja(V()), null);
});

test('días que ofrece la celda Fecha: hábiles, el de su zona primero', () => {
  const o = opcionesFechaHoja(V({ COMUNA: '8' }), new Date(2026, 11, 1), 5); // martes 1
  assert.equal(o[0].suZona, true);
  assert.equal(o[0].dia, 'Mié 2');
  assert.equal(o[0].zona, 'C 7-8-9');
  assert.equal(o.length, 5);
  assert.ok(!o.some(x => /^(Sáb|Dom)/.test(x.dia)));
});

test('horas ocupadas del inspector ese día', () => {
  const otra = V({ _idx: 11, 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MH, DILIGENCIA: 'INSPECCIÓN AL LUGAR',
    'FECHA ASIGNACION VISITA': '02/12/2026', HORA_PROGRAMADA: '9:00AM' });
  const oc = horasOcupadasHoja([otra], '02/12/2026', 'Mauricio Herrera');
  assert.ok(oc[540], '9:00 ocupada');
  assert.deepEqual(horasOcupadasHoja([otra], '02/12/2026', AH), {});
  assert.deepEqual(horasOcupadasHoja([otra], '02/12/2026', MH, otra), {}, 'la propia no cuenta');
});

// ── Audiencias: «Cambiaron después de copiar» (backend @174 guarda la fila) ──
const { filaCopiadaAntes, cambiosFilaExcel, separarPegadasExcel } = require('../utils.js');
const FILA = (hora, sus) => ['20261000010', '01/11/2026', 'Juan', 'Ana - C.C. 1', 'CR 52 # 47-15', '07/04/2027', hora, sus, 'NUEVO', ''].join('\t');

test('fila copiada: avisa solo si la marca guardó otra fila', () => {
  const r = { idCupo: 'C1', filaTSV: FILA('9:00AM', 'VICTOR') };
  assert.equal(filaCopiadaAntes(r, { en: 'x', fila: FILA('9:00AM', 'VICTOR') }), '');
  assert.equal(filaCopiadaAntes(r, { en: 'x' }), '', 'marca vieja sin fila: no avisa');
  assert.equal(filaCopiadaAntes(r, null), '');
  assert.equal(filaCopiadaAntes(r, { en: 'x', fila: FILA('2:00PM', 'VICTOR') }), FILA('2:00PM', 'VICTOR'));
});

test('qué cambió: columna, antes y ahora', () => {
  const c = cambiosFilaExcel(FILA('2:00PM', 'VICTOR'), FILA('9:00AM', 'PATRICIA'));
  assert.deepEqual(c.map(x => x.columna), ['Hora', 'Sustanciador']);
  assert.equal(c[0].antes, '2:00PM');
  assert.equal(c[0].ahora, '9:00AM');
});

test('separar: la cambiada vuelve a por copiar, primero', () => {
  const lista = [{ idCupo: 'A', filaTSV: FILA('8:00AM', 'X') }, { idCupo: 'B', filaTSV: FILA('9:00AM', 'X') },
    { idCupo: 'C', filaTSV: FILA('10:00AM', 'X') }];
  const s = separarPegadasExcel(lista, { B: { en: 'e', fila: FILA('3:00PM', 'X') }, C: { en: 'e', fila: FILA('10:00AM', 'X') } });
  assert.deepEqual(s.pendientes.map(r => r.idCupo), ['B', 'A']);
  assert.equal(s.pendientes[0].cambio, true);
  assert.equal(s.pendientes[0].filaAntes, FILA('3:00PM', 'X'));
  assert.deepEqual(s.pegadas.map(r => r.idCupo), ['C']);
});

// ── Quitar la asignación y datos al día (revisión en producción, 2026-12-02) ──
const { planQuitarAsignacionHoja, filaRefleja } = require('../utils.js');

test('quitar la asignación: desasignar con lo visto; deshacer = asignar igual', () => {
  const f = V({ 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': AH, 'FECHA ASIGNACION VISITA': '03/12/2026' });
  const p = planQuitarAsignacionHoja(f);
  assert.equal(p.payload.accion, 'desasignarRadicado');
  assert.deepEqual(p.payload.conocido, { estado: 'ASIGNADO', visitador: AH, fecha: '03/12/2026' });
  assert.equal(p.deshacer.accion, 'asignarRadicado');
  assert.equal(p.deshacer.inspector, AH);
  assert.deepEqual(p.deshacer.conocido, { estado: 'PENDIENTE', visitador: '', fecha: '' });
  // Con datos aún viejos, lo visto en pantalla manda.
  const p2 = planQuitarAsignacionHoja(V(), { estado: 'ASIGNADO', visitador: MH, fecha: '04/12/2026' });
  assert.equal(p2.payload.conocido.visitador, MH);
  assert.equal(planQuitarAsignacionHoja(V()), null, 'pendiente: no hay nada que quitar');
  assert.equal(planQuitarAsignacionHoja(V({ 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MH, DILIGENCIA: 'INSPECCION AL LUGAR' })), null);
});

test('filaRefleja: la copia de antes no cuenta como guardado', () => {
  const asig = { fecha: '03/12/2026', inspector: AH, hora: '' };
  assert.equal(filaRefleja(V(), asig), false);
  assert.equal(filaRefleja(V({ 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': AH, 'FECHA ASIGNACION VISITA': '3/12/2026' }), asig), true);
  assert.equal(filaRefleja(V({ 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MH, 'FECHA ASIGNACION VISITA': '03/12/2026' }), asig), false);
  const quitada = { fecha: '', inspector: '', hora: '' };
  assert.equal(filaRefleja(V(), quitada), true);
  assert.equal(filaRefleja(V({ 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': AH }), quitada), false);
});

// ── Decretar y programar en un solo paso (2026-12-02) ──
const { planDecretarYProgramar, inspeccionesProgramadasCaso } = require('../utils.js');

test('decretar y programar: modo de la Agenda; pide fecha, inspector y hora', () => {
  const comp = V({ 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': MH, EXPEDIENTE: '2312' });
  assert.deepEqual(planDecretarYProgramar([comp], 'SUPERVISOR', { fecha: '10/12/2026' }), { falta: 'inspector' });
  const p = planDecretarYProgramar([comp], 'SUPERVISOR', { fecha: '10/12/2026', inspector: MH, hora: '9:00AM', expediente: ' 2312 ' });
  const it = p.payload.items[0];
  assert.equal(p.payload.accion, 'programarInspecciones');
  assert.equal(it.modo, 'nueva');
  assert.equal(it.fila, 10);
  assert.equal(it.expediente, '2312');
  assert.equal(it.programadaConocida, '');
  assert.ok(planDecretarYProgramar([comp], 'INSPECTOR', { fecha: '10/12/2026', inspector: MH, hora: '9:00AM' }).bloqueo !== undefined);
  const ini = V({ _idx: 11, 'ESTADO VISITA': 'INICIADO', 'VISITADOR(ES)': MH });
  assert.match(planDecretarYProgramar([comp, ini], 'ADMIN', { fecha: '10/12/2026', inspector: MH, hora: '9:00AM' }).bloqueo, /iniciada/);
});

test('inspecciones programadas por caso: solo las vivas con fecha', () => {
  const ins = V({ 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': AH, DILIGENCIA: 'INSPECCIÓN AL LUGAR',
    'FECHA ASIGNACION VISITA': '10/12/2026', HORA_PROGRAMADA: '9:00AM' });
  const m = inspeccionesProgramadasCaso([ins]);
  assert.deepEqual(m['20261000010'], { fecha: '10/12/2026', hora: '9:00AM', inspector: AH });
  assert.deepEqual(inspeccionesProgramadasCaso([Object.assign({}, ins, { 'ESTADO VISITA': 'COMPLETADO' })]), {});
});

// ── Mover desde la Semana: los datos con lo que se guarda (2026-12-02) ──
const { aplicarCambiosHoja } = require('../utils.js');

test('aplicarCambiosHoja: solo lo que se guarda, en su nuevo lugar', () => {
  const pend = V();
  const asig = V({ _idx: 11, 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': AH, 'FECHA ASIGNACION VISITA': '03/12/2026' });
  const datos = [pend, asig];
  assert.equal(aplicarCambiosHoja(datos, {}), datos, 'sin cambios: los mismos datos');
  assert.equal(aplicarCambiosHoja(datos, { 10: { fecha: '03/12/2026', inspector: MH, estado: 'medias' } }), datos);
  const r = aplicarCambiosHoja(datos, { 10: { fecha: '04/12/2026', inspector: MH, hora: '', estado: 'guardando' },
    11: { fecha: '', inspector: '', hora: '', estado: 'ok' } });
  assert.equal(r[0]['ESTADO VISITA'], 'ASIGNADO');
  assert.equal(r[0]['VISITADOR(ES)'], MH);
  assert.equal(r[0]['FECHA ASIGNACION VISITA'], '04/12/2026');
  assert.equal(r[1]['ESTADO VISITA'], 'PENDIENTE');
  assert.equal(pend['ESTADO VISITA'], 'PENDIENTE', 'no toca el original');
  const ins = V({ _idx: 12, 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MH, DILIGENCIA: 'INSPECCION AL LUGAR',
    'FECHA ASIGNACION VISITA': '02/12/2026', HORA_PROGRAMADA: '10:00AM' });
  const r2 = aplicarCambiosHoja([ins], { 12: { fecha: '03/12/2026', inspector: MH, hora: '2:00PM', estado: 'ok' } });
  assert.equal(r2[0].HORA_PROGRAMADA, '2:00PM');
});

// ── Vista «Todas»: lo programado de hoy en adelante (2026-12-02) ──
const { filasProgramadasDesdeHoja } = require('../utils.js');

test('filasProgramadasDesdeHoja: asignadas e iniciadas desde hoy, por fecha y hora', () => {
  const a = V({ _idx: 1, 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': AH, 'FECHA ASIGNACION VISITA': '05/12/2026' });
  const b = V({ _idx: 2, 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MH, DILIGENCIA: 'INSPECCION AL LUGAR',
    'FECHA ASIGNACION VISITA': '03/12/2026', HORA_PROGRAMADA: '2:00PM' });
  const c = V({ _idx: 3, 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MH, DILIGENCIA: 'INSPECCION AL LUGAR',
    'FECHA ASIGNACION VISITA': '03/12/2026', HORA_PROGRAMADA: '9:00AM' });
  const vieja = V({ _idx: 4, 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': AH, 'FECHA ASIGNACION VISITA': '01/11/2026' });
  const comp = V({ _idx: 5, 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': AH, 'FECHA DE VISITA': '04/12/2026' });
  const r = filasProgramadasDesdeHoja([a, b, c, vieja, comp], new Date(2026, 11, 2));
  assert.deepEqual(r.map(x => x.f._idx), [3, 2, 1]);
  assert.equal(r[0].tipo, 'inspeccion');
  assert.equal(r[2].estado, 'asignada');
});

// ── Nombre del caso en Programación: expediente o radicado con su fecha (2026-12-02) ──
const { casoHoja, conExpedienteDelCaso } = require('../utils.js');

test('casoHoja: expediente arriba y radicado con fecha debajo', () => {
  const c = casoHoja(V({ EXPEDIENTE: '2201', 'FECHA RADICADO': '22/1/2025' }));
  assert.equal(c.arriba, 'Exp. 2201');
  assert.equal(c.abajo, '20261000010 · rad. 22/01/2025');
  assert.equal(c.linea, 'Exp. 2201 · 20261000010');
  assert.match(c.texto, /22\/01\/2025/);
  assert.match(c.texto, /exp 2201/);
});

test('casoHoja: sin expediente (o NUEVO), el radicado arriba', () => {
  const c = casoHoja(V({ EXPEDIENTE: 'NUEVO', 'FECHA RADICADO': '05/03/2026' }));
  assert.equal(c.arriba, '20261000010');
  assert.equal(c.abajo, 'rad. 05/03/2026 · sin expediente');
  assert.equal(c.linea, '20261000010');
});

test('casoHoja: una cita sin fila usa lo que trae', () => {
  assert.equal(casoHoja(null, { radicado: '20271000001', expediente: '2312' }).linea, 'Exp. 2312 · 20271000001');
  assert.equal(casoHoja(null, { ordenPolicia: '2027-09-031' }).arriba, 'Orden 2027-09-031');
  assert.equal(casoHoja(null, {}).arriba, '');
});

test('casoHoja: la etiqueta dice «Sin expediente» cuando falta', () => {
  assert.equal(casoHoja(V({ EXPEDIENTE: '2201' })).etiqueta, 'Exp. 2201 · 20261000010');
  assert.equal(casoHoja(V({ EXPEDIENTE: 'NUEVO' })).etiqueta, 'Sin expediente · 20261000010');
  assert.equal(casoHoja(null, {}).etiqueta, '');
});

test('conExpedienteDelCaso: la visita sin expediente toma el de otra visita del caso', () => {
  const v1 = V({ _idx: 10, EXPEDIENTE: '2201' });
  const v2 = V({ _idx: 20, EXPEDIENTE: '' });
  const otro = V({ _idx: 30, RADICADO: '20261000099', EXPEDIENTE: '' });
  const r = conExpedienteDelCaso([v1, v2, otro]);
  assert.equal(r[1].EXPEDIENTE, '2201');
  assert.equal(r[0], v1, 'la que ya lo tiene es el mismo objeto');
  assert.equal(r[2], otro, 'sin expediente en su caso, igual');
  assert.equal(v2.EXPEDIENTE, '', 'no cambia la fila original');
});

test('conExpedienteDelCaso: con dos expedientes gana el de la visita más nueva; las V2 sin número no se juntan', () => {
  const r = conExpedienteDelCaso([V({ _idx: 5, EXPEDIENTE: '1100' }), V({ _idx: 9, EXPEDIENTE: '2300' }), V({ _idx: 12, EXPEDIENTE: 'NUEVO' })]);
  assert.equal(r[2].EXPEDIENTE, '2300');
  const v2 = conExpedienteDelCaso([V({ _idx: 1, RADICADO: 'OPERATIVO', EXPEDIENTE: '700' }), V({ _idx: 2, RADICADO: 'OPERATIVO', EXPEDIENTE: '' })]);
  assert.equal(v2[1].EXPEDIENTE, '');
});

// ── Fase 1 para retirar la Agenda: expediente al agendar y cancelar inspección (2026-12-02) ──
const { planCancelarInspeccionHoja } = require('../utils.js');

test('el guardado lleva el expediente (solo números; vacío no borra)', () => {
  const p = planGuardadoHoja(V(), { fecha: '03/12/2026', inspector: MH, expediente: ' 22-43x ' }, [], 'ADMIN');
  assert.equal(p.payload.expediente, '2243');
  assert.equal(planGuardadoHoja(V(), { fecha: '03/12/2026', inspector: MH }, [], 'ADMIN').payload.expediente, '');
  const comp = V({ 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': MH, INSPECCION_DECRETADA: '01/12/2026 · X' });
  const pi = planGuardadoHoja(comp, { fecha: '07/12/2026', inspector: MH, hora: '9:00AM', expediente: '2312' }, [comp], 'ADMIN');
  assert.equal(pi.payload.items[0].expediente, '2312');
});

test('cancelar inspección: pedido con lo que se vio; solo inspecciones vivas', () => {
  const ins = V({ 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MH, DILIGENCIA: 'INSPECCIÓN AL LUGAR',
    'FECHA ASIGNACION VISITA': '7/12/2026', HORA_PROGRAMADA: '9:00AM', ID_VISITA: 'V-10' });
  const p = planCancelarInspeccionHoja(ins);
  assert.equal(p.accion, 'cancelarInspeccion');
  assert.equal(p.programadaConocida, '07/12/2026 9:00AM');
  assert.equal(p.radicadoConocido, '20261000010');
  assert.equal(planCancelarInspeccionHoja(V()), null, 'una visita no se cancela así');
  assert.equal(planCancelarInspeccionHoja(Object.assign({}, ins, { 'ESTADO VISITA': 'INICIADO' })), null);
});

test('la cancelada sale de la Semana hasta que el refresco la confirma', () => {
  const ins = V({ 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': MH, DILIGENCIA: 'INSPECCIÓN AL LUGAR' });
  assert.equal(aplicarCambiosHoja([ins], { 10: { estado: 'ok', cancelada: true } }).length, 0);
  assert.equal(filaRefleja(ins, { cancelada: true }), false);
  assert.equal(filaRefleja(Object.assign({}, ins, { 'ESTADO VISITA': 'CANCELADO' }), { cancelada: true }), true);
  assert.equal(filaRefleja(undefined, { cancelada: true }), true);
});
