'use strict';
// «Programar inspección» desde Procesos, y dos predios de un mismo radicado que no se confunden (2026-12-28).
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../utils.js');
const L = require('../procesos-logica.js');

const ADMIN = { usuario: 'ANA', rol: 'ADMIN' }, RAD = '20269990001', A = 'CL 50 # 32-10', B = 'CR 48 # 63-21';
const fila = (idx, dir, x) => ({ _idx: idx, RADICADO: RAD, 'DIRECCION INFRACCION': dir, 'ESTADO VISITA': 'COMPLETADO', 'N° VISITA': '1', ...x });
const insp = (idx, dir, x) => fila(idx, dir, { 'ESTADO VISITA': 'ASIGNADO', DILIGENCIA: 'INSPECCION AL LUGAR', 'FECHA ASIGNACION VISITA': '12/01/2027',
  HORA_PROGRAMADA: '9:00AM', 'VISITADOR(ES)': 'LUIS PEREZ', ...x });

test('visitasDelLugar: solo las de su predio, y la que no dice dirección se queda', () => {
  const a = fila(2, A), datos = [a, fila(3, B), fila(4, ''), fila(5, 'CLL 50 32 10')];
  assert.deepEqual(U.visitasDelLugar(datos, a).map(x => x._idx), [2, 4, 5]);
});

test('programar la de un predio no abre como cambio la del otro', () => {
  const b = fila(3, B), datos = [fila(2, A), insp(4, A), b];
  assert.equal(U.inspeccionDelCaso(U.visitasDelLugar(datos, b), ADMIN).modo, 'nueva');
  assert.equal(U.inspeccionDelCaso(U.visitasDelLugar(datos, datos[0]), ADMIN).modo, 'reprogramar');
});

test('la cita de un predio no muestra la inspección del otro', () => {
  const m = U.inspeccionesProgramadasCaso([insp(4, A)]);
  assert.equal(U.delLugarInspeccion(m, RAD, A).fecha, '12/01/2027');
  assert.equal(U.delLugarInspeccion(m, RAD, B), undefined);
  assert.equal(U.delLugarInspeccion(m, RAD, '').fecha, '12/01/2027', 'sin dirección, la del radicado');
  assert.equal(U.delLugarInspeccion(U.inspeccionesProgramadasCaso([insp(4, '')]), RAD, B).fecha, '12/01/2027', 'fila sin dirección: puede ser esa');
  const marca = { INSPECCION_DECRETADA: '01/12/2026 · ANA' };
  assert.equal(U.bandejaInspecciones([fila(2, A, marca), fila(3, B, marca)]).length, 2);
});

test('procInspeccion: la agendada, la última audiencia ya hecha y la visita de la que sale', () => {
  const rec = [{ id: 'n', tipo: 'Audiencia', fecha: '15/02/2027', prox: true }, { id: 'v', tipo: 'Audiencia', fecha: '12/11/2026' }, { id: 'w', tipo: 'Audiencia', fecha: '01/10/2026' }];
  const r = L.procInspeccion({ rec, visitas: [fila(2, A), fila(7, A)] }, '28/12/2026');
  assert.equal(r.audiencia.id, 'v'); assert.equal(r.fila._idx, 7); assert.equal(r.programada, null);
  assert.equal(L.procInspeccion({ rec: [rec[0]], visitas: [] }, '28/12/2026').audiencia, null, 'sin audiencia hecha no se programa');
  const p = L.procInspeccion({ rec, visitas: [fila(2, A), insp(9, A)] }, '28/12/2026').programada;
  assert.equal(p.hora, '9:00AM'); assert.equal(p.fila._idx, 9);
});

// ── Revisión de GPT (2026-12-28) ──
test('procInspeccion prefiere la visita de su placa y entrega solo las suyas', () => {
  const v = { dir: A, visitas: [fila(2, A), fila(9, ''), fila(10, A, { RADICADO: '20268880001' })], rec: [] };
  const r = L.procInspeccion({ ...v, visitas: v.visitas.slice(0, 2) }, '28/12/2026');
  assert.equal(r.fila._idx, 2, 'la 9 no dice dirección: podría ser del otro predio');
  assert.deepEqual(r.delCaso.map(x => x._idx), [2, 9]);
  assert.deepEqual(L.procInspeccion(v, '28/12/2026').delCaso.map(x => x._idx), [10], 'no mezcla radicados');
});

test('procInspeccion: una cancelada no cuenta; la de hoy y una sin resultado, sí', () => {
  const aud = (id, fecha, resultado) => ({ id, tipo: 'Audiencia', fecha, resultado });
  const de = rec => (L.procInspeccion({ rec, visitas: [] }, '28/12/2026').audiencia || {}).id;
  assert.equal(de([aud('a', '01/10/2026', 'Se realizó'), aud('b', '12/11/2026', 'Cancelada')]), 'a');
  assert.equal(de([aud('b', '12/11/2026', 'Reprogramada')]), undefined);
  assert.equal(de([aud('c', '28/12/2026', '')]), 'c');
});

test('separarCasosPorLugar: buscar el predio A no devuelve el B; por radicado salen los dos', () => {
  const datos = [fila(2, A), fila(3, B, { 'N° VISITA': '2' })];
  const de = q => U.separarCasosPorLugar(U.buscarCasos(datos, q).casos, q);
  assert.deepEqual(de(A).map(c => c.ultima._idx), [2]);
  assert.deepEqual(de(RAD).map(c => c.ultima._idx).sort(), [2, 3]);
  assert.equal(new Set(de(RAD).map(c => c.clave)).size, 2);
  const uno = U.buscarCasos([fila(2, A), fila(4, '')], RAD).casos;
  assert.equal(U.separarCasosPorLugar(uno, RAD)[0], uno[0], 'con una sola dirección no cambia nada');
});

test('la inspección decretada en un predio no esconde la visita pendiente del otro', () => {
  const datos = [fila(2, A, { INSPECCION_DECRETADA: '01/12/2026 · ANA', COMUNA: '4' }), fila(3, B, { 'ESTADO VISITA': 'PENDIENTE', COMUNA: '4' }), fila(4, A, { 'ESTADO VISITA': 'PENDIENTE', COMUNA: '4' })];
  const cand = { comunas: [{ comuna: '4', visitas: [{ fila: 3, score: 1 }, { fila: 4, score: 2 }] }] };
  assert.deepEqual(U.porAgendarDia(datos, cand, '12/01/2027').visitas.map(v => v.fila), [3]);
  assert.deepEqual(U.filasPorAgendarHoja(datos, cand, {}).filter(x => x.tipo !== 'inspeccion' && x.f && x.f._idx !== 2).map(x => x.f._idx), [3]);
});

test('una cita que guarda su dirección va al expediente de esa dirección (igual en el servidor: _procIndiceCitas)', () => {
  const proc = (ID, CARPETA, DIRECCION_OBRA) => ({ ID, TIPO: 'Proceso', CARPETA, RADICADO: RAD, DIRECCION_OBRA, ESTADO: 'Abierto' });
  const P = [proc('P1', '2101', A), proc('P2', '2102', B)], c = { idCupo: 'X', radicado: RAD, expediente: '' };
  const de = L.procRelacion(L.procViews({ procesos: P }, new Date(2026, 11, 28)));
  assert.deepEqual(de({ ...c, direccion: B }).views.map(v => v.carpeta), ['2102']);
  assert.equal(de(c).views.length, 2, 'sin dirección no se adivina');
  assert.deepEqual(de({ ...c, direccion: B, expediente: '2101' }).views.map(v => v.carpeta), ['2101'], 'manda la carpeta guardada');
});
