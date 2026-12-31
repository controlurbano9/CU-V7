// tests/coherencia.test.js — la medición que dice qué no coincide entre visitas, citas y expedientes (_cohRevisar y
// simularCoherencia, servidor, 2026-12-30). Datos inventados. Se omite si apps_script_unificado.js no está encima.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const GS = process.env.CU_UNIFICADO || path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const hay = fs.existsSync(GS), T = hay ? test : test.skip;
const log = [];
const ctx = vm.createContext({ Logger: { log: x => log.push(x) }, SpreadsheetApp: {}, Utilities: {}, console,
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) } });
if (hay) vm.runInContext(fs.readFileSync(GS, 'utf8'), ctx);

const R = '20269990001', R2 = '20269990002', A = 'CL 50 # 32-10', B = 'CR 48 # 63-21';
const HOY = new Date(2026, 11, 30);
const V = x => ({ fila: 2, radicado: R, idVisita: 'va', expediente: '2101', estado: 'COMPLETADO', direccion: A, orden: '', citacion: '', citado: '', reiterados: [], ...x });
const C = x => {
  const c = { fila: 5, idCupo: 'X', estado: 'RESERVADO', fechaTexto: '20/01/2027', hora: '9:00AM', radicado: R, ordenPolicia: '', idVisita: 'va', expediente: '2101', direccion: A, citado: '', ...x };
  const [d, m, a] = c.fechaTexto.split('/').map(Number);
  return { ...c, fecha: new Date(a, m - 1, d) };
};
const P = x => ({ ID: 'P1', TIPO: 'Proceso', CARPETA: '2101', RADICADO: R, DIRECCION_OBRA: A, NUMERO_ORDEN: '', ID_VISITA: '', ...x });
const PB = P({ ID: 'P2', CARPETA: '2102', DIRECCION_OBRA: B });
const mirar = (v, c, p, a) => JSON.parse(JSON.stringify(ctx._cohRevisar(v, c, p, a || [], HOY)));
const tipos = (...x) => mirar(...x).casos.map(k => k.tipo + '@' + k.hoja).sort();
const es = (esperado, x, que) => assert.deepEqual(tipos(...x), esperado, que);

T('lo que coincide no se reporta; los conteos traen siempre los ocho', () => {
  const r = mirar([], [], [], []);
  assert.equal(Object.keys(r.conteos).length, 8);
  assert.ok(Object.values(r.conteos).every(n => n === 0));
  es([], [[V()], [C()], [P()]]);
  es([], [[V(), V({ fila: 3, idVisita: 'vb', expediente: '2102', direccion: B })], [C(), C({ idCupo: 'Y', idVisita: 'vb', expediente: '2102', direccion: B })], [P(), PB]], 'un expediente por dirección');
  es([], [[V({ estado: 'ANULADO', expediente: '9' })], [C({ estado: 'LIBRE', expediente: '9' })], [P()]], 'lo que no cuenta');
  mirar([{ fila: 2, radicado: '', estado: '', reiterados: [] }], [{ estado: 'RESERVADO' }], [{ TIPO: 'Proceso' }], [{}]);   // no falla con vacíos
});

T('el expediente: no existe, es de otro o falta', () => {
  es(['expedienteInexistente@BD VISITAS'], [[V({ expediente: '999' })], [], [P()]]);
  es(['expedienteInexistente@AUDIENCIAS'], [[V()], [C({ expediente: '999' })], [P()]]);
  es(['expedienteDeOtroLugar@BD VISITAS'], [[V({ expediente: '2102' })], [], [P(), PB]]);
  es(['expedienteDeOtroLugar@BD VISITAS'], [[V({ expediente: '3000' })], [], [P(), P({ ID: 'P3', CARPETA: '3000', RADICADO: '20269990009' })]], 'de otro radicado');
  es(['expedienteFaltante@BD VISITAS'], [[V({ expediente: 'NUEVO' })], [], [P()]]);
  es(['expedienteFaltante@BD VISITAS'], [[V({ expediente: '' })], [], [P(), PB]], 'el de su dirección');
  es([], [[V({ expediente: '', direccion: '' })], [], [P(), PB]], 'sin dirección y con dos, no se sabe');
  es([], [[V({ expediente: '', direccion: 'Vereda' }), V({ fila: 3, direccion: B, expediente: '' })], [], [P()]], 'el radicado tiene varios lugares');
  es([], [[V({ expediente: '', direccion: B })], [], [P()]], 'el único es de otra dirección');
});

T('reiterado y radicado adicional son el mismo caso', () => {
  es([], [[V({ reiterados: [R2] })], [C({ radicado: R2 })], [P()]]);
  es([], [[V({ radicado: R2 })], [], [P()], [{ PROCESO: 'P1', TIPO: 'Radicado adicional', DETALLE: R2 + ' · otra queja' }]]);
});

T('la orden distinta y la cita en el expediente de otra dirección', () => {
  es(['ordenDistinta@BD VISITAS'], [[V({ orden: '2026-09-010' })], [], [P({ NUMERO_ORDEN: '2026-09-011' })]]);
  es([], [[V({ orden: '2026-9-10' })], [], [P({ NUMERO_ORDEN: '2026-09-010' })]], 'el mismo número escrito de otra forma');
  const v = [V({ idVisita: 'vb', direccion: B, expediente: '2102' })], c = [C({ idVisita: '', expediente: '' })];
  es(['citaEnOtroExpediente@AUDIENCIAS'], [v, c, [PB]]);
  const r = mirar(v, c, [PB], [{ PROCESO: 'P2', TIPO: 'Audiencia', ID_CUPO: 'X' }]);
  assert.match(r.casos[0].detalle, /ya anotada allí/);
});

T('la fecha de la visita contra la agenda', () => {
  const v = citacion => [V({ citacion })];
  es([], [v('14/01/2027 · 9:00 AM'), [C()], [P()]], 'la visita dice lo que se dejó ese día; la audiencia se movió');
  es([], [v('20/01/2027 · 9:00 AM'), [C()], [P()]]);
  es([], [v('25/01/2027 · 9:00 AM'), [C()], [P()]], 'la agenda va antes: no es una copia vieja');
  es(['citaSinCupo@BD VISITAS'], [v('14/01/2027 · 9:00 AM'), [], [P()]]);
  es([], [v('14/01/2027 · 9:00 AM'), [C({ estado: '', radicado: '', idVisita: '', expediente: '', fechaTexto: '14/01/2027', liberadas: R + '~~' + A })], [P()]], 'se liberó');
  es([], [v('14/01/2026 · 9:00 AM'), [], [P()]], 'pasada');
  es([], [v('No se deja citación'), [], [P()]]);
  es(['citaSinCupo@BD VISITAS'], [v('14/01/2027 · 9:00 AM'), [C({ fecha: new Date(2026, 0, 14), fechaTexto: '14/01/2026' })], [P()]], 'un cupo pasado no la respalda');
  const lib = C({ estado: '', radicado: '', idVisita: '', expediente: '', fechaTexto: '14/01/2027', liberadas: '20261100077~~' + A });
  es([], [[V({ citacion: '14/01/2027 · 9:00 AM', reiterados: ['20261100077'] }), V({ idVisita: 'v2', citacion: '14/01/2027 · 9:00 AM' })], [lib], [P()]], 'liberada bajo un reiterado que solo anota la otra visita');
  assert.doesNotMatch(JSON.stringify(mirar([V({ idVisita: 'vb', direccion: B })], [], [P({ CARPETA: '2102 Ana Toro', ID_VISITA: 'vb' })])), /Ana/, 'ni el de la carpeta');
  assert.doesNotMatch(JSON.stringify(mirar(v('14/01/2027 · 9:00 AM · Ana Toro'), [], [P()])), /Ana/, 'sin copiar el texto de la celda');
});

T('el citado, sin mostrar nombres, y el proceso de otra dirección', () => {
  const r = mirar([V({ citado: 'Ana Toro Ruiz' })], [C({ citado: 'Luis Peña Gil' })], [P()]);
  assert.deepEqual(r.casos.map(x => x.tipo), ['citadoDistinto']);
  assert.doesNotMatch(JSON.stringify(r), /Ana|Peña/);
  es([], [[V({ citado: 'RUIZ, Ána Toro' })], [C({ citado: 'ana toro ruiz' })], [P()]]);
  es(['procesoOtraDireccion@PROCESOS'], [[V({ expediente: '' })], [], [{ ...PB, ID_VISITA: 'va' }]]);
});

T('simularCoherencia lee las hojas y no escribe', () => {
  const hoja = filas => {
    const rango = (f, c, n, k) => { const t = () => filas.slice(f - 1, f - 1 + n).map(x => x.slice(c - 1, c - 1 + k)); return { getValues: t, getDisplayValues: t }; };
    return { getLastRow: () => filas.length, getLastColumn: () => filas[0].length, getRange: rango, getDataRange: () => rango(1, 1, filas.length, filas[0].length) };
  };
  const enc = [...ctx.AUD_ENCABEZADOS, 'DIRECCION', 'LIBERADAS'], cita = { ID_CUPO: 'X', FECHA: '20/01/2027', HORA: '9:00AM', ESTADO: 'RESERVADO', RADICADO: R, ID_VISITA: 'va', EXPEDIENTE: '2101', DIRECCION: A };
  const hojas = {
    'BD VISITAS': hoja([['RADICADO', 'ID_VISITA', 'ESTADO VISITA', 'DIRECCION INFRACCION', 'EXPEDIENTE', 'FECHA CITACION', 'N° ORDEN DE POLICIA', 'CITADO'],
      [R, 'va', 'COMPLETADO', A, '', 'No se deja citación', '', '']]),
    AUDIENCIAS: hoja([enc, enc.map(k => cita[k] || '')]),
    PROCESOS: hoja([['ID', 'TIPO', 'CARPETA', 'RADICADO', 'DIRECCION_OBRA'], ['P1', 'Proceso', '2101', R, A]]),
    ACTUACIONES: hoja([['ID', 'PROCESO', 'TIPO'], ['a', 'P1', 'Audiencia']]),
  };
  const ss = { getSheetByName: n => hojas[n] || null };
  Object.assign(ctx, { SpreadsheetApp: { openById: () => ss }, _procSs: () => ss, _ssAud: () => ss, _hoyBogota: () => HOY });
  log.length = 0;
  const r = JSON.parse(JSON.stringify(ctx.simularCoherencia()));
  assert.equal(r.expedienteFaltante, 1);
  assert.equal(Object.values(r).reduce((a, b) => a + b), 1);
  assert.match(log[0], /^expedienteFaltante · BD VISITAS fila 2 · 20269990001/);
  assert.match(log[log.length - 1], /^SOLO LECTURA/);
});

T('con el tamaño real termina rápido', () => {
  const v = [], c = [], p = [];
  for (let i = 0; i < 3000; i++) v.push(V({ fila: i + 2, radicado: String(20260000000 + i), idVisita: 'v' + i, citacion: '14/01/2027 · 9:00 AM' }));
  for (let i = 0; i < 1000; i++) c.push(C({ fila: i + 2, idCupo: 'c' + i, radicado: String(20260000000 + i), idVisita: 'v' + i }));
  for (let i = 0; i < 700; i++) p.push(P({ ID: 'p' + i, CARPETA: String(i + 1), RADICADO: String(20260000000 + i) }));
  const t = Date.now();
  mirar(v, c, p);
  assert.ok(Date.now() - t < 3000);
});
