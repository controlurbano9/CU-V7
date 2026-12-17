'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ui = require('../utils.js');

const backend = path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const source = fs.existsSync(backend) ? fs.readFileSync(backend, 'utf8') : '';
const options = { skip: source ? false : 'Falta apps_script_unificado.js en esta copia' };
const headers = ['RADICADO', 'ID_VISITA', 'ESTADO VISITA', 'VISITADOR(ES)', 'FECHA ASIGNACION VISITA',
  'DILIGENCIA', 'HORA_PROGRAMADA', 'NOTA_DILIGENCIA', 'INSPECCION_DECRETADA', 'LINK_PDF_ACTA', 'CONCLUSIONES', 'FECHA DE VISITA', 'N° VISITA'];
const auth = { usuario: { nombre: 'ANA' } };
const blocked = 'Este radicado ya tiene una visita abierta. Consulta esa visita antes de reabrir la anterior.';
const closed = { _idx: 2, RADICADO: 'Oficio-123', 'ESTADO VISITA': 'COMPLETADA', LINK_PDF_ACTA: 'pdf' };
const inspection = {
  _idx: 2, RADICADO: '20261234567', ID_VISITA: 'V2', 'ESTADO VISITA': 'ASIGNADO',
  'VISITADOR(ES)': 'LUIS', 'FECHA ASIGNACION VISITA': '07/04/2027',
  DILIGENCIA: ' Inspección al lugar ', HORA_PROGRAMADA: '9:00AM', NOTA_DILIGENCIA: 'Llamar al llegar',
  INSPECCION_DECRETADA: '01/04/2027 · LUZ',
};

// La hoja registra incluso una escritura que deje el mismo valor.
function setup(rows, available = true) {
  const writes = [], locks = [];
  const sheet = {
    getLastRow: () => rows.length + 1,
    getLastColumn: () => headers.length,
    getDataRange() { return this.getRange(1, 1, rows.length + 1, headers.length); },
    appendRow(values) {
      writes.push('nueva');
      rows.push(Object.fromEntries(headers.map((key, i) => [key, values[i]])));
    },
    getRange(r, c, height = 1, width = 1) {
      const values = () => Array.from({ length: height }, (_, i) =>
        headers.slice(c - 1, c - 1 + width).map(h => r + i === 1 ? h : rows[r + i - 2][h] ?? ''));
      return {
        getValues: values, getDisplayValues: values, getValue: () => values()[0][0],
        setNumberFormat() { writes.push('formato'); return this; },
        setValue(value) {
          const field = headers[c - 1];
          writes.push(field);
          rows[r - 2][field] = value;
          return this;
        },
      };
    },
  };
  const ss = { getSheetByName: () => sheet };
  const ctx = vm.createContext({
    SHEETS_ID: 'prueba', HOJA_BD: 'BD VISITAS', ss,
    SpreadsheetApp: { openById: () => ss, flush() {} },
    COL_ID_VISITA: 'ID_VISITA', ESTADOS_AGENDA: ['PENDIENTE'],
    LockService: { getScriptLock: () => ({
      tryLock(ms) { locks.push(ms); return available; },
      releaseLock() { locks.push('liberado'); },
    }) },
    Logger: { log() {} },
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [2027, 3, 5])); }
    },
    Utilities: { getUuid: () => 'prueba', formatDate: date => [date.getDate(), date.getMonth() + 1, date.getFullYear()]
      .map(value => String(value).padStart(2, '0')).join('/') },
    leerConfigAgenda: () => ({ visitasPorInspector: 3 }),
    _esDiaHabilCO: () => true, _leerBloqueosAgenda: () => [], _bloqueoAgendaPara: () => null,
    _estamparModificacion: () => writes.push('sello'), invalidarCacheAgenda: () => writes.push('caché'),
    _escribirExpediente() {}, registrarLog() {},
  });
  const functions = ['crearColLookup', '_colIndex', '_normNombre', '_normRadicadoFila', '_esRadicadoCasoBD',
    '_fechaAsignacionValida', '_fechaConocidaNorm', '_conocidoCoincideVisita', '_conocidoNorm',
    'asignarRadicado', 'confirmarAgendaVisitas', '_decisionAsignarAgenda', 'crearNuevaVisitaAsignada',
    '_agendaRows', '_agendaDay', '_cargaDiaInspector', '_decisionTopeAgenda', '_mismoVisitadorBD',
    '_decisionDevolverInspeccion', '_limpiarInspeccionDecretada', 'programarInspecciones',
    'desasignarRadicado', 'devolverInspeccion', 'reabrirVisita'];
  const pieces = functions.map(name => new RegExp('function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n\\}'));
  pieces.push(/var _ESTADOS_VIVOS_VISITA = \{[\s\S]*?\};/, /var DILIGENCIA_INSPECCION = .*;/,
    /var COL_INSPECCION_DECRETADA = .*;/, /var _MSG_CONFLICTO_VISITA = .*;/);
  vm.runInContext(pieces.map(pattern => {
    const match = pattern.exec(source);
    assert.ok(match, String(pattern));
    return match[0];
  }).join('\n'), ctx);
  return { ctx, writes, locks };
}

test('reabrir coincide con la gestión en todos los estados vivos, incluso pendientes con inspector', options, () => {
  const { ctx } = setup([]);
  for (const status of Object.keys(ctx._ESTADOS_VIVOS_VISITA)) {
    const rows = [{ ...closed }, { _idx: 3, RADICADO: '999', 'ESTADO VISITA': 'INICIADO' },
      { _idx: 4, RADICADO: ' OFICIO- 123 ', 'ESTADO VISITA': ' ' + status.toLowerCase() + ' ',
        'VISITADOR(ES)': 'LUIS', 'ATENCION PQR': 'NO COMPETENCIA' }];
    const before = structuredClone(rows);
    const { ctx: server, writes } = setup(rows);
    assert.equal(ui.findOtherLiveVisit(rows[0], rows), rows[2], status);
    const result = server.reabrirVisita(2, auth);
    assert.equal(result.ok, false, status);
    assert.equal(result.error, blocked, status);
    assert.deepEqual(writes, []);
    assert.deepEqual(rows, before);
  }
});

test('reabrir sin otra viva vacía solo el PDF de la fila elegida y permite reintentos', options, () => {
  for (const [rad, otherRad, status] of [
    [123, '124', 'INICIADO'], [123, '123', 'CANCELADO'], [123, '123', 'COMPLETADO'],
    ['OPERATIVO', 'OPERATIVO', 'PENDIENTE'], ['', '', 'ASIGNADO'], ['6.33', '6.33', 'INICIADO'],
    ['A1', 'A1', 'DESCARGADA GESTION'],
  ]) {
    const other = { _idx: 2, RADICADO: otherRad, 'ESTADO VISITA': status, LINK_PDF_ACTA: 'otro' };
    const row = { ...closed, _idx: 3, RADICADO: rad };
    const rows = [other, row];
    const { ctx, writes } = setup(rows);
    assert.equal(ui.findOtherLiveVisit(row, rows), null);
    const result = ctx.reabrirVisita(3, auth);
    assert.equal(result.ok, true, result.error);
    assert.equal(row['ESTADO VISITA'], 'INICIADO');
    assert.equal(row.LINK_PDF_ACTA, '');
    assert.equal(other.LINK_PDF_ACTA, 'otro');
    assert.deepEqual(writes, ['ESTADO VISITA', 'LINK_PDF_ACTA', 'sello', 'caché']);
    writes.length = 0;
    assert.equal(ctx.reabrirVisita(3, auth).yaAbierta, true);
    assert.equal(ui.findOtherLiveVisit(row, rows), null);
    assert.deepEqual(writes, []);
  }
});

test('desasignar una inspección directamente no escribe y siempre libera el bloqueo', options, () => {
  for (const status of ['ASIGNADO', 'INICIADO']) {
    const row = { ...inspection, 'ESTADO VISITA': status };
    const { ctx, writes, locks } = setup([row]);
    const result = ctx.desasignarRadicado(2, auth);
    assert.equal(result.ok, false);
    assert.equal(result.error, 'Es una inspección al lugar: devuélvela a «Por programar» o cancélala desde la Agenda.');
    assert.deepEqual(writes, []);
    assert.deepEqual(locks, [10000, 'liberado']);
  }
});

test('el servidor acepta quitar una pendiente con inspector y fecha usando el estado real de la hoja', options, () => {
  const fila = { ...inspection, DILIGENCIA: '', INSPECCION_DECRETADA: '', HORA_PROGRAMADA: '',
    'ESTADO VISITA': 'PENDIENTE' };
  const { ctx } = setup([fila]);
  const { payload, deshacer } = ui.planQuitarAsignacionHoja(fila);
  assert.equal(ctx.desasignarRadicado(payload.fila, auth, payload.conocido).ok, true);
  assert.deepEqual(ui.conocidoDeFila(fila), deshacer.conocido);
});

test('desasignar una ordinaria iniciada respeta el bloqueo, lo visto y los datos diligenciados', options, () => {
  const row = { ...inspection, DILIGENCIA: '', INSPECCION_DECRETADA: '', HORA_PROGRAMADA: '',
    'ESTADO VISITA': 'INICIADO', CONCLUSIONES: 'Borrador' };
  const busy = setup([row], false);
  assert.equal(busy.ctx.desasignarRadicado(2, auth).ok, false);
  assert.deepEqual(busy.locks, [10000]);
  assert.deepEqual(busy.writes, []);
  const { ctx, writes, locks } = setup([row]);
  assert.equal(ctx.desasignarRadicado(2, auth, { estado: 'ASIGNADO' }).conflicto, true);
  assert.deepEqual(writes, []);
  assert.equal(ctx.desasignarRadicado(2, auth, ui.conocidoDeFila(row)).ok, true);
  assert.deepEqual(locks, [10000, 'liberado', 10000, 'liberado']);
  assert.equal(row['ESTADO VISITA'], 'PENDIENTE');
  assert.equal(row['VISITADOR(ES)'], '');
  assert.equal(row['FECHA ASIGNACION VISITA'], '');
  assert.equal(row.CONCLUSIONES, 'Borrador');
});

test('devolver conserva decreto y nota, limpia la programación y permite volver a montar en la misma fila', options, () => {
  const row = { ...inspection };
  const { ctx } = setup([row]);
  const request = ui.planDevolverInspeccionHoja(row);
  const result = ctx.devolverInspeccion(request.fila, request.programadaConocida, auth);
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(row, { ...inspection, 'ESTADO VISITA': 'PENDIENTE', 'VISITADOR(ES)': '',
    'FECHA ASIGNACION VISITA': '', DILIGENCIA: '', HORA_PROGRAMADA: '' });
  const change = { fecha: '08/04/2027', hora: '2:00PM', inspector: 'EVA' };
  const { payload } = ui.planGuardadoHoja(row, change, [row], 'ADMIN');
  assert.equal(payload.items[0].modo, 'montar');
  const response = ctx.programarInspecciones(ctx.ss, payload, auth);
  assert.equal(response.ok, true, response.error);
  const item = response.resultados[0];
  assert.equal(item.ok, true, item.error);
  assert.equal(item.fila, 2);
  assert.deepEqual(row, { ...inspection, 'VISITADOR(ES)': 'EVA', 'FECHA ASIGNACION VISITA': change.fecha,
    DILIGENCIA: 'INSPECCION AL LUGAR', HORA_PROGRAMADA: change.hora, INSPECCION_DECRETADA: '' });
});

test('si falta el decreto se marca la devolución una sola vez', options, () => {
  const row = { ...inspection, INSPECCION_DECRETADA: '' };
  const { ctx, writes } = setup([row]);
  assert.equal(ctx.devolverInspeccion(2, '', auth).ok, true);
  assert.match(row.INSPECCION_DECRETADA, / · ANA \(devuelta\)$/);
  writes.length = 0;
  assert.equal(ctx.devolverInspeccion(2, '', auth).yaDevuelta, true);
  assert.deepEqual(writes, []);
});

const day = '07/04/2027', nextDay = '08/04/2027';
function visit(id, status = 'ASIGNADO', name = 'LUIS', date = day) {
  return { _idx: id, RADICADO: String(20270000000 + id), 'ESTADO VISITA': status,
    'VISITADOR(ES)': name, 'FECHA ASIGNACION VISITA': date };
}
const pending = id => visit(id, 'PENDIENTE', '', '');
const item = (row, hour, date = day, mode = 'montar') => ({
  modo: mode, inspector: 'LUIS', fecha: date, hora: hour, fila: row._idx, radicadoConocido: row.RADICADO,
});

test('tope compartido entre visitas e inspecciones, misma carga en pantalla y servidor', options, () => {
  const rows = [inspection,
    { ...visit(3, 'INICIADO', 'LUÍS / ANA', nextDay), 'FECHA DE VISITA': '7/4/2027' },
    { ...visit(4, 'COMPLETADA', 'LUIS', nextDay), 'FECHA DE VISITA': day },
    visit(5, 'CANCELADO'), visit(6, 'PENDIENTE', '', ''), visit(7, 'ASIGNADO', 'ANA'),
    visit(8, 'COMPLETADO', 'LUIS', nextDay), { _idx: 9, tipo: 'audiencia', fecha: day, inspector: 'LUIS' }];
  const { ctx } = setup(rows);
  const before = structuredClone(rows);
  for (const count of [ui.cargaDiaInspector, ctx._cargaDiaInspector]) {
    assert.equal(count(rows, day, 'Luis Pérez'), 3);
    assert.equal(count(rows, day, 'Ana'), 1);
    assert.equal(count(rows, nextDay, 'LUIS'), 1);
    assert.equal(count(rows, day, 'LUIS', { ...inspection }), 2);
    assert.equal(count(rows, day, 'LUIS', 3), 2);
  }
  assert.equal(ctx._decisionTopeAgenda(rows, day, 'Luis', null).tope, true);
  assert.equal(ctx._decisionTopeAgenda(rows, day, 'Luis', null, 4).ok, true);
  assert.equal(ctx._decisionTopeAgenda(rows, day, 'Luis', 2, 2).ok, true);
  assert.equal(ui.agendaCapacity(rows, day, 'Luis', 2, { visitasPorInspector: 2 }).reason, '');
  assert.deepEqual(rows, before);
});

test('asignarRadicado frena al sumar, permite trasladar y respeta el día de una iniciada', options, () => {
  const rows = [visit(2), visit(3), pending(4),
    { ...visit(5, 'INICIADO', 'ANA', nextDay), 'FECHA DE VISITA': day }];
  const { ctx, writes } = setup(rows);
  ctx.leerConfigAgenda = () => ({ visitasPorInspector: 2 });
  const message = 'Luis ya tiene 2 de 2 visitas el ' + day + '.';
  for (const [id, date] of [[4, day], [5, nextDay]]) {
    const result = ctx.asignarRadicado(id, 'LUIS', date, auth);
    assert.deepEqual({ ...result }, { ok: false, tope: true, error: message });
    assert.equal(ui.assignmentCapacity(rows, rows[id - 2], date, 'LUIS', ctx.leerConfigAgenda()).reason, message);
  }
  assert.deepEqual(writes, []);
  assert.equal(ctx.asignarRadicado(2, 'LUIS', nextDay, auth).ok, true);
  assert.equal(ctx.asignarRadicado(4, 'LUIS', day, auth).ok, true);
  assert.equal(ctx.asignarRadicado(5, 'LUIS', nextDay, auth).tope, true);
});

test('confirmarAgendaVisitas acepta solo lo que cabe, aunque el inspector aparezca en dos grupos', options, () => {
  const rows = [visit(2), visit(3), pending(4), pending(5), pending(6)];
  const { ctx } = setup(rows);
  const result = ctx.confirmarAgendaVisitas(rows.slice(2).map(row => ({
    inspector: row._idx === 6 ? 'ANA' : 'LUIS', fechaAsignacion: day,
    visitas: [{ fila: row._idx, radicado: row.RADICADO }],
  })), auth.usuario);
  assert.equal(result.actualizados, 2, result.error);
  assert.equal(result.omitidas.length, 1);
  assert.equal(result.omitidas[0].motivo, 'Luis ya tiene 3 de 3 visitas el ' + day + '.');
  assert.deepEqual(rows[3], pending(5));
  assert.equal(rows[4]['VISITADOR(ES)'], 'ANA');
});

test('seguimiento y nueva inspección cuentan la completada original, sin crear filas al rechazar', options, () => {
  const rows = [visit(2, 'COMPLETADO'), visit(3), visit(4)];
  const { ctx } = setup(rows);
  assert.equal(ctx.crearNuevaVisitaAsignada(2, 'LUIS', day).tope, true);
  const result = ctx.programarInspecciones(ctx.ss, { items: [item(rows[0], '9:00AM', day, 'nueva')] }, auth);
  assert.equal(result.ok, false);
  assert.equal(result.tope, true);
  assert.equal(result.resultados[0].tope, true);
  assert.equal(rows.length, 3);
  const created = ctx.crearNuevaVisitaAsignada(2, 'ANA', day);
  assert.equal(created.ok, true, created.error);
  assert.equal(rows.length, 4);
});

test('inspecciones del mismo lote consumen cupo en orden y cambiar solo de hora no duplica', options, () => {
  const rows = [{ ...inspection }, visit(3), pending(4), pending(5)];
  const { ctx, locks } = setup(rows);
  const result = ctx.programarInspecciones(ctx.ss, { items: [
    item(rows[2], '10:00AM'), item(rows[3], '11:00AM'),
    item(rows[0], '2:00PM', day, 'reprogramar'),
    item(rows[0], '2:00PM', nextDay, 'reprogramar'), item(rows[3], '11:00AM'),
  ] }, auth);
  assert.deepEqual(Array.from(result.resultados, x => x.ok), [true, false, true, true, true]);
  assert.equal(result.resultados[1].tope, true);
  assert.equal(ui.cargaDiaInspector(rows, day, 'LUIS'), 3);
  assert.equal(ui.cargaDiaInspector(rows, nextDay, 'LUIS'), 1);
  assert.deepEqual(locks, [20000, 'liberado']);
});

test('reprogramar a un día lleno conserva el origen y una cancelación libera hora y cupo', options, () => {
  const rows = [{ ...inspection }, visit(3, 'ASIGNADO', 'LUIS', nextDay)];
  const { ctx } = setup(rows);
  ctx.leerConfigAgenda = () => ({ visitasPorInspector: 1 });
  const change = item(rows[0], '9:00AM', nextDay, 'reprogramar');
  assert.equal(ctx.programarInspecciones(ctx.ss, { items: [change] }, auth).tope, true);
  assert.deepEqual(rows[0], inspection);
  Object.assign(rows[1], { 'ESTADO VISITA': 'CANCELADO', DILIGENCIA: inspection.DILIGENCIA, HORA_PROGRAMADA: '9:00AM' });
  assert.equal(ctx.programarInspecciones(ctx.ss, { items: [change] }, auth).resultados[0].ok, true);
  assert.equal(ui.cargaDiaInspector(rows, day, 'LUIS'), 0);
});
