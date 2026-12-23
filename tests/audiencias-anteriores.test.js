'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../utils.js');
const { procHearingRows, procViews } = require('../procesos-logica.js');

const today = '23/12/2026';
const date = '10/12/2026';
const hearing = extra => ({ tipo: 'Audiencia', fecha: date, hora: '9:00', ...extra });
const view = extra => ({
  id: 'P1', rad: '2026-123456', carpeta: '2351', dir: 'CL 31 # 52-36',
  sus: 'Juanse Pinzón', infractor: 'LUIS DE LA CRUZ', quejoso: 'MARÍA LÓPEZ',
  rec: [hearing()], ...extra
});
const slot = extra => ({
  estado: 'RESERVADO', idCupo: 'C1', fecha: date, hora: '9:00AM',
  radicado: '2026-123456', expediente: '2351', ...extra
});

test('solo actuaciones de audiencia anteriores, con fecha real y proceso, sin copias de agenda', () => {
  const views = procViews({
    procesos: [{ ID: 'P', TIPO: 'Proceso', CARPETA: '2351', RADICADO: '2026-123456' }],
    actuaciones: {
      '': [{ TIPO: 'Audiencia', FECHA: date }],
      P: [
        { ID: 'A', TIPO: 'Audiencia', FECHA: date, RESULTADO: 'Se realizó', HORA: '2:00 p. m.' },
        { TIPO: 'Audiencia', FECHA: '31/02/2026' },
        { TIPO: 'Audiencia', FECHA: '' },
        { TIPO: 'Audiencia', FECHA: today },
        { TIPO: 'Audiencia', FECHA: '01/01/2027' },
        { TIPO: 'Visita', FECHA: '09/12/2026' }
      ]
    },
    citas: { P: [{ fecha: '21/12/2026', idCupo: 'C1' }] }
  }, today);
  const rows = procHearingRows(views.concat(view({ id: '' })), today, []);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].proceso, 'P');
  assert.equal(rows[0].resultado, 'Se realizó');
  assert.equal(rows[0].minutos, 840);
  assert.equal(rows[0].cupo, null);
  assert.equal(rows[0].fila, null);
  assert.equal(U.idObservacionHoja(rows[0]), 'act:A');
});

test('gana el cupo por ID aun en otro día, o por radicado o expediente el mismo día', () => {
  const base = U.tablaHojaAudiencias([], [slot()]);
  for (const entry of [
    view({ rad: '', carpeta: '', rec: [hearing({ fecha: '09/12/2026', idCupo: 'C1' })] }),
    view({ carpeta: '', rad: '2026- 123456' }),
    view({ rad: '', carpeta: 'Exp. 02351' }),
    view({ rec: [hearing({ hora: '' })] })
  ]) {
    assert.deepEqual(procHearingRows([entry], today, base), base);
  }
  const rows = procHearingRows([view({ rec: [
    hearing({ fecha: '09/12/2026' }), hearing({ hora: '14:00' }), hearing({ hora: '2:00PM' })
  ] })], today, base);
  assert.deepEqual(rows.map(r => [r.fecha, r.minutos]), [['09/12/2026', 540], [date, 540], [date, 840]]);
  assert.equal(rows[1], base[0]);
  assert.deepEqual(U.hearingSearchIndex(rows)('Luis'), [rows[0], rows[2]]);
});

test('la cita de visita sin hora gana a la actuación, las inspecciones y referencias genéricas no la ocultan', () => {
  const base = U.tablaHojaAudiencias([{
    RADICADO: '2026-123456', 'ESTADO VISITA': 'COMPLETADO', 'FECHA CITACION': date
  }], []);
  assert.equal(base.length, 1);
  // La de la visita toma la actuación: su resumen y su acta son los mismos en las dos pantallas.
  const same = procHearingRows([view({ rec: [hearing({ id: 'A1', enlace: 'x' })] })], today, base);
  assert.deepEqual(same, [{ ...base[0], idAct: 'A1', enlace: 'x', idProceso: 'P1' }]);
  assert.equal(U.idObservacionHoja(same[0]), 'act:A1');
  const inspection = { ...base[0], tipo: 'inspeccion' };
  assert.equal(procHearingRows([view()], today, [inspection]).length, 2);
  const generic = { rad: 'QUEJA VERBAL', carpeta: 'NUEVO' };
  assert.equal(procHearingRows([view(generic), view({ ...generic, id: 'P2' })], today, []).length, 2);
});

test('filtros de persona, solo inspecciones y semana, nombres y datos reservados', () => {
  const views = [view({ rec: [hearing({ pend: true }), hearing({ fecha: '01/12/2026', sustancio: 'Patricia López' })] })];
  const list = options => procHearingRows(views, today, [], options);
  const rows = list({ sustanciador: 'JUAN PINZON' });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].citado, 'Luis de la Cruz');
  assert.equal(rows[0].accionante, 'María López');
  assert.equal(rows[0].resultado, '');
  assert.deepEqual(list({ sustanciador: 'Juan Sebastián Pinzón Gaona' }), rows);
  assert.deepEqual(list({ sustanciador: 'JUANSE' }), rows);
  assert.deepEqual(list({ days: new Set([date]) }), rows);
  assert.equal(list({ sustanciador: 'Patricia Lopez' })[0].fecha, '01/12/2026');
  assert.deepEqual(list({ soloInspecciones: true }), []);
  assert.deepEqual(procHearingRows(null, today, []), []);
  const reserved = [view({ quejoso: 'LUZ 3001112233' })];
  assert.equal(procHearingRows(reserved, today, [], { user: { rol: 'INSPECTOR' } })[0].accionante, '');
  assert.equal(procHearingRows(reserved, today, [], { user: { rol: 'ADMIN' } })[0].accionante, 'Luz 3001112233');
});

test('mes, día abierto y semana comparten las citas de la tabla y conservan los cupos libres', () => {
  const slots = [slot({ estado: 'LIBRE', hora: '14:00' })];
  const rows = procHearingRows([view()], today, U.tablaHojaAudiencias([], slots));
  const day = U.mesHojaAudiencias([], slots, 2026, 11, { rows }).flat().find(d => d.fecha === date);
  assert.equal(day.citas, 1);
  assert.equal(day.libres, 1);
  assert.equal(day.porSus['JUANSE PINZON'], 1);
  assert.deepEqual(day.items, rows);
  assert.deepEqual(U.filasHojaAudiencias([], slots, [date], { rows, conCupos: true }).map(r => r.tipo), ['cita', 'libre']);
  assert.equal(U.semanaHojaAudiencias([], slots, [date], { rows }).dias[0].citas, 1);
});

test('fechas completas, día y mes sin año, mes y año, bisiestos', () => {
  for (const q of ['10/12/2026', '10-12-2026', '10 dic 2026', ' 10 DE diciembre de 2026 ']) {
    assert.deepEqual(U.fechaBuscadaAudiencias(q), { dia: 10, mes: 12, anio: 2026 }, q);
  }
  for (const q of ['10/12', '10 de diciembre', '10 dic']) {
    assert.deepEqual(U.fechaBuscadaAudiencias(q), { dia: 10, mes: 12 }, q);
  }
  for (const q of ['diciembre 2026', '12/2026']) {
    assert.deepEqual(U.fechaBuscadaAudiencias(q), { mes: 12, anio: 2026 }, q);
  }
  assert.deepEqual(U.fechaBuscadaAudiencias('29/2'), { dia: 29, mes: 2 });
  assert.deepEqual(U.fechaBuscadaAudiencias('29 feb 2024'), { dia: 29, mes: 2, anio: 2024 });
});

test('fechas imposibles, direcciones, órdenes, radicados y carpetas no se interpretan como fechas', () => {
  for (const q of ['', '00/12', '32/01', '31 de abril', '29/02/2026', '31-02-2024', '12/0000', '13/2026',
    '10/00', '10/12-2026', '10/12/20261', '52-36', 'cl 31 52-36', '2026-09-301', '20261041205',
    '2026-123456', 'Oficio-2026-09-301', 'Exp. 2351', '2351', 'María López']) {
    assert.equal(U.fechaBuscadaAudiencias(q), null, q);
  }
});

test('buscar une fecha y texto, conserva direcciones, personas, órdenes y expedientes', () => {
  assert.equal(U.tablaHojaAudiencias([], [slot()], { q: '10 dic 2026' }).length, 1);
  const base = U.tablaHojaAudiencias([], [slot({
    fecha: '11/12/2026', radicado: '2026-123457', expediente: '2352', citado: 'Caso 10/12', ordenPolicia: '2026-09-301'
  })]);
  const rows = procHearingRows([view({ rec: [hearing(), hearing({ fecha: '10/12/2017' })] })], today, base);
  const search = U.hearingSearchIndex(rows);
  for (const q of ['10/12/2026', '10-12-2026', '10 dic 2026']) assert.deepEqual(search(q), [rows[1]], q);
  for (const q of ['10 de diciembre', '52-36', 'cl 31 52-36', '2026-123456', '2351', 'Exp. 2351', 'maria lopez', 'luis']) {
    assert.deepEqual(search(q), rows.slice(0, 2), q);
  }
  assert.deepEqual(search('10/12'), rows);
  assert.deepEqual(search('12/2026'), rows.slice(1));
  assert.deepEqual(search('diciembre 2026'), rows.slice(1));
  assert.deepEqual(search('2026-09-301'), base);
  assert.deepEqual(search('01/01/2016'), []);
});

test('el día se ordena por hora y sustanciador con las horas desconocidas al final', () => {
  const views = ['', '14:00', '9:00', '9:00'].map((hour, i) => view({
    id: String(i), rad: 'R' + i, carpeta: '', sus: i === 3 ? 'Ana' : 'Víctor', rec: [hearing({ hora: hour })]
  }));
  assert.deepEqual(procHearingRows(views, today, []).map(r => r.proceso), ['3', '2', '1', '0']);
});

test('4.000 audiencias ordenadas y consultables, tramos de 60 y resultados de 200', t => {
  const views = Array.from({ length: 4000 }, (_, i) => view({
    id: 'P' + i, carpeta: String(1000 + i), rad: 'R' + i,
    rec: [hearing({ fecha: U.formatearFecha(new Date(2026, 11, 22 - i)) })]
  }));
  const base = U.tablaHojaAudiencias([], [slot({ fecha: today }), slot({ fecha: '04/01/2027', idCupo: 'C2' })]);
  const start = performance.now();
  const rows = procHearingRows(views, today, base);
  const search = U.hearingSearchIndex(rows);
  const matches = search('maría');
  const elapsed = performance.now() - start;
  t.diagnostic('Mezcla, orden, índice y búsqueda en ' + Math.round(elapsed) + ' ms');
  assert.ok(elapsed < 2000);
  assert.equal(rows.length, 4002);
  assert.equal(matches.length, 4000);
  assert.equal(rows[0].proceso, 'P3999');
  assert.equal(rows[3999].proceso, 'P0');
  assert.ok(rows.every((row, i) => !i || U.parsearFecha(rows[i - 1].fecha) <= U.parsearFecha(row.fecha)));
  const first = U.hearingPage(rows, today, false, 1);
  assert.equal(first.earlier, true);
  assert.equal(first.rows.length, 62);
  assert.equal(first.rows[60].fecha, today);
  assert.deepEqual(U.hearingPage(rows, today, false, 2).rows.slice(60), first.rows);
  assert.equal(U.hearingPage(matches, today, false, 1).rows.length, 60);
  assert.equal(U.hearingPage(matches, today, true, 1).rows.length, 200);
  assert.equal(U.hearingPage(matches, today, true, 2).rows.length, 400);
  assert.equal(U.hearingPage(matches, today, true, 20).more, false);
});

test('el sustanciador se nombra como en el selector y un nombre viejo se conserva', () => {
  const view = (id, sustancio) => ({ id, rad: '2025100000' + id, rec: [{ tipo: 'Audiencia', fecha: '01/10/2026', sustancio }] });
  const rows = procHearingRows([view(1, 'Victor Quiroz'), view(2, 'Jaime Arenas')], '23/12/2026', [], { owners: ['Juanse', 'Victor'] });
  assert.deepEqual(rows.map(r => r.sustanciador).sort(), ['Jaime Arenas', 'Victor']);
});
