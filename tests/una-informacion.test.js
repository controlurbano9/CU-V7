// tests/una-informacion.test.js — un dato no puede salir distinto en visitas, audiencias y procesos (2026-12-30).
//   1. La cita de una dirección no toma el expediente de otra del mismo radicado (pantalla y servidor).
//   2. La fecha vieja escrita en la visita no sale como otra audiencia si el caso ya tiene cupo.
//   3. Programar otra audiencia mira el expediente de esa cita, no el de otra dirección.
// Datos inventados. La parte del servidor se omite si apps_script_unificado.js no está en la carpeta de encima.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const L = require('../procesos-logica.js');
const U = require('../utils.js');

const GS = process.env.CU_UNIFICADO || path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const T = fs.existsSync(GS) ? test : test.skip;

const R = '20269990001', A = 'CL 50 # 32-10', B = 'CR 48 # 63-21', C = 'DG 55 # 40-12', HOY = new Date(2026, 11, 30);
const visita = (id, dir, x) => Object.assign({ RADICADO: R, ID_VISITA: id, 'ESTADO VISITA': 'COMPLETADO', 'FECHA DE VISITA': '01/10/2026',
  'DIRECCION INFRACCION': dir }, x);
const proceso = (ID, CARPETA, DIRECCION_OBRA, x) => Object.assign({ ID, TIPO: 'Proceso', CARPETA, RADICADO: R, DIRECCION_OBRA, ESTADO: 'Abierto' }, x);
const cita = x => Object.assign({ idCupo: 'X', radicado: R, fecha: '20/01/2027', hora: '9:00AM', estado: 'RESERVADO' }, x);
const S = '20261100077';   // reiterado de R
const DOS = [visita('va', A, { 'RADICADOS REITERADOS': S }), visita('vb', B)];

// Los mismos casos para la pantalla y el servidor: [qué, procesos, actuaciones, cita, carpetas esperadas]
const CASOS = [
  ['el único expediente es de la otra dirección', [proceso('P2', '2102', B)], [], { direccion: A }, []],
  ['aunque la cita guarde la visita de la otra', [proceso('P2', '2102', B, { ID_VISITA: 'vb' })], [], { direccion: A, idVisita: 'vb' }, []],
  ['es el suyo', [proceso('P2', '2102', B)], [], { direccion: B }, ['2102']],
  ['escrita de otra forma', [proceso('P2', '2102', B)], [], { direccion: 'CARRERA 48 N° 63 - 21' }, ['2102']],
  ['sin dirección en la cita no se descarta', [proceso('P2', '2102', B)], [], {}, ['2102']],
  ['sin placa que se reconozca tampoco', [proceso('P2', '2102', B)], [], { direccion: 'Vereda Tierradentro' }, ['2102']],
  ['la dirección del expediente no es de otra visita: pudo corregirse', [proceso('P3', '2103', C)], [], { direccion: A }, ['2103']],
  ['manda la carpeta que guarda la cita', [proceso('P2', '2102', B)], [], { direccion: A, expediente: '2102' }, ['2102']],
  ['manda lo ya anotado en el expediente', [proceso('P2', '2102', B)], [{ PROCESO: 'P2', TIPO: 'Audiencia', ID_CUPO: 'X', FECHA: '20/01/2027' }], { direccion: A }, ['2102']],
  ['con uno por dirección, el suyo', [proceso('P1', '2101', A), proceso('P2', '2102', B)], [], { direccion: A }, ['2101']],
  ['bajo un reiterado y con la visita de la otra, manda su carpeta', [proceso('P1', '2101', A), proceso('P2', '2102', B)], [], { radicado: S, direccion: A, expediente: '2101', idVisita: 'vb' }, ['2101']],
  ['un remitido en la otra dirección no tapa su proceso', [proceso('P1', '2101', A), proceso('P2', '', B, { TIPO: 'Remitido', ID_VISITA: 'vb' })], [], { direccion: A, expediente: '2101', idVisita: 'vb' }, ['2101']],
  ['uno sin dirección y otro de la otra: el primero', [proceso('P1', '2101', ''), proceso('P2', '2102', B)], [], { direccion: A }, ['2101']],
];

test('una cita no toma el expediente de otra dirección del radicado (pantalla)', () => {
  CASOS.forEach(([que, procesos, acts, c, espera]) => {
    const actuaciones = {};
    acts.forEach(a => { (actuaciones[a.PROCESO] = actuaciones[a.PROCESO] || []).push(a); });
    const v = L.procViews({ procesos, actuaciones, visitas: DOS }, HOY);
    assert.deepEqual(L.procRelacion(v)(cita(c)).views.map(p => p.carpeta), espera, que);
  });
});

test('la lista de audiencias no le pone a la cita el expediente de otra dirección', () => {
  const v = L.procViews({ procesos: [proceso('P2', '2102', B)], visitas: DOS }, HOY), de = L.procIndiceCitas(v);
  assert.equal(de(cita({ direccion: A }), '30/12/2026').estado, 'sinExpediente');
  assert.equal(de(cita({ direccion: A }), '20/01/2027').estado, 'abrir');
  assert.equal(de(cita({ direccion: B }), '30/12/2026').view.carpeta, '2102');
});

test('decretar la inspección mira el expediente de esa dirección', () => {
  const uno = L.procViews({ procesos: [proceso('P2', '2102', B)], visitas: DOS }, HOY);
  const dos = L.procViews({ procesos: [proceso('P1', '2101', A), proceso('P2', '2102', B)], visitas: DOS }, HOY);
  assert.equal(L.procExpedienteDelCaso(uno, { radicado: R, idVisita: 'va', direccion: A }), '');
  assert.equal(L.procExpedienteDelCaso(uno, { radicado: R, idVisita: 'vb', direccion: B }), '2102');
  assert.equal(L.procExpedienteDelCaso(dos, { radicado: R, idVisita: 'va', direccion: A }), '2101');
  assert.equal(L.procExpedienteDelCaso(dos, { radicado: R }), 'sí', 'sin dirección no se adivina');
  const pantalla = fs.readFileSync(path.join(__dirname, '..', 'audiencias.jsx'), 'utf8');
  assert.match(pantalla, /procExpedienteDelCaso\(procViews\(datos, _auHoy\(\)\), \{[^}]*direccion:/, 'la pantalla le manda la dirección');
});

// ── La fecha vieja de la visita ──
const hoyMas = n => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return U.formatearFecha(d); };
const nota = (n, x) => visita('va', A, Object.assign({ 'FECHA CITACION': hoyMas(n) + ' · 9:00 AM' }, x));
const dias = (filas, cupos, opts) => U.diasConAudiencias(filas, cupos, '', opts);

test('la audiencia movida no sale además en la fecha vieja de la visita', () => {
  const movida = cita({ fecha: hoyMas(21), direccion: A });
  assert.deepEqual(dias([nota(14)], [movida]), [hoyMas(21)]);
  assert.deepEqual(U.audienciasDelDia([nota(14)], [movida], hoyMas(14)), []);
  assert.deepEqual(dias([nota(14)], [cita({ fecha: hoyMas(21), radicado: '', idVisita: 'va' })]), [hoyMas(21)], 'por la visita');
  assert.deepEqual(dias([nota(14, { 'RADICADOS REITERADOS': '20269990002' })], [cita({ fecha: hoyMas(21), radicado: '20269990002', direccion: A })]),
    [hoyMas(21)], 'citada con el radicado reiterado');
  assert.deepEqual(dias([nota(14, { CITA_VIGENTE: hoyMas(21) + ' · 9:00 AM' })], []), [], 'el cupo es de otro y el visitador no lo recibe');
  assert.deepEqual(dias([nota(14, { 'VISITADOR(ES)': 'ANA' })], [cita({ fecha: hoyMas(21), direccion: A, reservadoPor: 'OTRA PERSONA' })], { soloDe: 'ANA' }), [], 'aunque la cita sea de otro');
});

test('lo que no es una copia vieja se sigue viendo', () => {
  assert.deepEqual(dias([nota(14)], []), [hoyMas(14)], 'solo está en la visita');
  assert.deepEqual(dias([nota(14, { CITA_VIGENTE: 'SIN VERIFICAR' })], []), [hoyMas(14)], 'el servidor no pudo leer la agenda');
  assert.deepEqual(dias([nota(14)], [cita({ fecha: hoyMas(21), direccion: B })]), [hoyMas(14), hoyMas(21)], 'el cupo es de otra dirección');
  assert.deepEqual(dias([nota(14)], [cita({ fecha: hoyMas(21), direccion: B, idVisita: 'va' })]), [hoyMas(14), hoyMas(21)], 'aunque guarde esta visita');
  assert.deepEqual(dias([nota(14)], [cita({ fecha: hoyMas(-7), direccion: A })]), [hoyMas(-7), hoyMas(14)], 'el cupo ya pasó: puede ser la siguiente');
  assert.deepEqual(dias([nota(-7)], [cita({ fecha: hoyMas(21), direccion: A })]), [hoyMas(-7), hoyMas(21)], 'la pasada es historia');
  assert.deepEqual(dias([nota(14)], [cita({ fecha: hoyMas(21), direccion: A, estado: 'LIBRE' })]), [hoyMas(14)], 'un cupo libre no cuenta');
});

// ── Servidor ──
function cargar(extra) {
  const ctx = vm.createContext(Object.assign({ Logger: { log() {} }, SpreadsheetApp: {}, Utilities: {}, console,
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) } }, extra));
  vm.runInContext(fs.readFileSync(GS, 'utf8'), ctx);
  Object.assign(ctx, extra);
  return ctx;
}
const json = x => JSON.parse(JSON.stringify(x));
const deBD = v => ({ fila: 2, radicado: v.RADICADO, idVisita: v.ID_VISITA, expediente: '', reiterados: v['RADICADOS REITERADOS'] ? [v['RADICADOS REITERADOS']] : [], estado: 'COMPLETADO', direccion: v['DIRECCION INFRACCION'] });

T('una cita no toma el expediente de otra dirección del radicado (servidor, los mismos casos)', () => {
  const ctx = cargar(), casos = ctx._procCasosBD(DOS.map(deBD));
  CASOS.forEach(([que, procesos, acts, c, espera]) => {
    assert.deepEqual(json(ctx._procIndiceCitas(procesos, acts, casos)(cita(c)).map(p => p.CARPETA)), espera, que);
  });
});

T('el expediente de una cita: su carpeta, su dirección y, si no, su visita', () => {
  const ctx = cargar();
  const de = (procs, c) => json(ctx._procesosDeCita(cita(c), procs).map(p => p.CARPETA));
  const dos = [proceso('P1', '2101', A, { ID_VISITA: 'va' }), proceso('P2', '2102', B, { ID_VISITA: 'vb' })];
  assert.deepEqual(de(dos, { expediente: '2102' }), ['2102']);
  assert.deepEqual(de(dos, { direccion: A, idVisita: 'vb' }), ['2101'], 'la visita guardada puede ser la de la otra dirección');
  assert.deepEqual(de(dos, { idVisita: 'vb' }), ['2102']);
  assert.deepEqual(de(dos, {}), ['2101', '2102'], 'sin nada que decida, varios');
  assert.deepEqual(de([dos[1]], { direccion: A }), [], 'el único es de otra dirección');
  const corregido = [proceso('P3', '2103', C)], sinC = () => ({ [R + ' x']: 1 });
  assert.deepEqual(json(ctx._procesosDeCita(cita({ direccion: A }), corregido, sinC).map(p => p.CARPETA)), ['2103'], 'ninguna visita es de esa dirección: pudo corregirse');
  const enC = () => ctx._procCasosBD([visita('vc', C)].map(deBD)).lugares;
  assert.deepEqual(json(ctx._procesosDeCita(cita({ direccion: A }), corregido, enC)), [], 'es la de otra visita');
  assert.deepEqual(de([dos[1], proceso('P9', '', '', { TIPO: 'Remitido' })], {}), ['2102'], 'un remitido no es expediente');
});

T('programar otra audiencia con un expediente por dirección no obliga a ir a Procesos', () => {
  const dia = new Date(2027, 0, 20);
  const probar = (c, acts) => {
    const origen = Object.assign({ idCupo: 'X', estado: 'RESERVADO', radicado: R, ordenPolicia: '', fecha: dia, fechaTexto: '20/01/2027', hora: '9:00AM', idVisita: '', direccion: '', expediente: '' }, c);
    const ctx = cargar({ _visitaParaCupo: () => null, _direccionDeCupo: (ss, x) => x.direccion, _hoyBogota: () => dia,
      _procSs: () => ({ getSheetByName: n => n }),
      _procLeer: n => ({ filas: n === 'PROCESOS' ? [proceso('P1', '2101', A), proceso('P2', '2102', B)] : acts }) });
    return json(ctx._checkHearingOrigin([origen], 'X', R, '', dia, { usuario: { nombre: 'ANA', permisos: ['verTodo', 'pedirCita'] } }, null, {}));
  };
  const hecha = [{ PROCESO: 'P1', TIPO: 'Audiencia', FECHA: '20/01/2027', HORA: '9:00AM', RESULTADO: 'Se realizó' }];
  assert.equal(probar({ direccion: A }, hecha).ok, true);
  assert.equal(probar({ expediente: '2101' }, hecha).ok, true);
  assert.equal(probar({ direccion: B }, hecha).motivo, 'sinResultado', 'el resultado es del otro expediente');
  assert.match(probar({}, hecha).error, /más de un expediente/);
});

T('la audiencia que se movió o se liberó no se confunde con otra', () => {
  const ctx = cargar(), dia = new Date(2027, 0, 20), otro = new Date(2027, 0, 21);
  const caso = { rads: { [R]: 1 }, ords: {} };
  const cupo = (dir, mas) => ({ fecha: dia, hora: '9:00AM', liberadas: ctx._anotarLiberada(Object.assign({ radicado: R, ordenPolicia: '' }, mas), dir) });
  const es = (c, x) => ctx._citacionLiberada([c], caso, Object.assign({ fecha: dia, hora: '9:00 AM', dir: A }, x));
  assert.equal(es(cupo(A)), true);
  assert.equal(es(cupo(A), { hora: '9:00 a. m.' }), true);
  assert.equal(es(cupo(A), { hora: '2:00 PM' }), false);
  assert.equal(es(cupo(A), { fecha: otro }), false);
  assert.equal(es(cupo(A), { dir: B }), false, 'la de otra dirección sigue');
  assert.equal(es(cupo(A, { dirDeExpediente: true }), { dir: B }), true, 'sin saber la dirección, todas');
  assert.equal(ctx._citacionLiberada([cupo(A)], { rads: {}, ords: {} }, { fecha: dia, hora: '9:00AM', dir: A }), false);
  const v = ctx._liberadasPorFila([['RADICADO', 'DIRECCION INFRACCION', 'FECHA CITACION'], [R, A, '20/01/2027 · 9:00 AM'], [R, B, '20/01/2027 · 9:00 AM'], [R, A, 'No se deja citación']],
    [{ lib: cupo(A).liberadas, t: +dia, hora: '9:00AM' }]);
  assert.deepEqual(json(v), ['CITA_LIBERADA', 'SI', '', '']);
});

test('en pantalla, la citación de una audiencia liberada no es una audiencia', () => {
  const f = { 'ESTADO VISITA': 'COMPLETADO', RADICADO: R, 'FECHA CITACION': '20/01/2027 · 9:00 AM' };
  assert.equal(U.citaDeVisita(f).texto, '20/01/2027 · 9:00 AM');
  assert.equal(U.citaDeVisita({ ...f, CITA_LIBERADA: 'SI' }).texto, '');
  const campo = x => [].concat(...U.bloquesFicha(x, { rol: 'ADMIN' }).map(b => b.campos)).filter(c => c.l === 'Citación dejada en la visita').map(c => c.v);
  assert.equal(campo({ ...f, CITA_VIGENTE: '25/01/2027 · 9:00 AM', CITA_LIBERADA: 'SI' }).length, 1);
  assert.match(campo({ ...f, CITA_VIGENTE: '25/01/2027 · 9:00 AM' })[0], /^20\/01\/2027/, 'la de la visita, no la de la agenda');
  assert.deepEqual(campo({ ...f, 'FECHA CITACION': 'No se deja citación', CITA_VIGENTE: '25/01/2027 · 9:00 AM' }), ['No se dejó citación']);
});

T('sin citación dejada, quien atendió queda por confirmar y no como accionado', () => {
  const ctx = cargar(), v = { atiende: 'Ana Toro', idAtiende: '43.123.456', citado: '', citacion: 'No se deja citación' };
  const de = (c, x) => json(ctx._citadoDeCita(Object.assign({ idVisita: 'va', citado: '', radicado: R }, c), x === undefined ? v : x, {}));
  assert.deepEqual(de({}), { nombre: '', documento: '', atendio: 'Ana Toro', documentoAtendio: '43123456' });
  assert.equal(de({}, { ...v, citacion: '' }).atendio, 'Ana Toro', 'en blanco tampoco se dejó');
  assert.deepEqual(de({}, { ...v, citacion: '20/01/2027 · 9:00 AM' }), { nombre: 'Ana Toro', documento: '43123456' }, 'se le dejó citación');
  assert.equal(de({}, { ...v, citado: 'Luis Peña' }).nombre, 'Luis Peña');
  assert.equal(de({ citado: 'Luis Peña' }).nombre, 'Luis Peña', 'el de la cita');
  assert.deepEqual(de({ citado: 'ANA TORO' }), { nombre: 'Ana Toro', documento: '43123456' }, 'la cita ya la nombra');
  assert.equal(de({}, { ...v, atiende: 'No se atiende' }).atendio, '');
  assert.deepEqual(de({}, null), { nombre: '', documento: '', atendio: '', documentoAtendio: '' });
});

T('en «Generar citación» manda el citado; quien atendió va marcado', () => {
  const ctx = cargar(), vis = x => Object.assign({ atiende: '', idAtiende: '', citado: '', citacion: '', documentoCitado: '', denunciante: '', notificacion: '', telefono: '', correo: '' }, x);
  const de = visitas => json(ctx._dcPersonasParaHoja({ personas: [], visitas })).map(p => [p.nombre, !!p.porConfirmar]);
  assert.deepEqual(de([vis({ atiende: 'Ana Toro' })]), [['Ana Toro', true]]);
  assert.deepEqual(de([vis({ atiende: 'Ana Toro' }), vis({ citado: 'Luis Peña' })]), [['Luis Peña', false]]);
  assert.deepEqual(de([vis({ atiende: 'Ana Toro', citacion: '20/01/2027' })]), [['Ana Toro', false]]);
  const p = { rol: 'Presunto infractor', nombre: 'Ana Toro', porConfirmar: true };
  assert.equal(U.personaDocInicial({ personas: [p] }, p.rol).nombre, '', 'no se pone sola');
  assert.equal(U.personaDocInicial({ personas: [{ ...p, porConfirmar: false }] }, p.rol).nombre, 'Ana Toro');
});

T('la cédula de alguien guardado no vuelve de la visita: se muestra aparte', () => {
  const ctx = cargar(), INF = 'Presunto infractor';
  const vis = (doc, tel) => ({ atiende: 'José Pérez', idAtiende: '', citado: 'José Pérez', citacion: '', documentoCitado: doc, denunciante: '', notificacion: '', telefono: tel || '', correo: '' });
  const de = (personas, visitas) => json(ctx._dcPersonasParaHoja({ personas, visitas }))[0];
  const g = { ID: 'g1', ROL: INF, NOMBRE: 'José Pérez', DOCUMENTO: '' };
  const p = de([g], [vis('22222'), vis('33333', '300')]);
  assert.deepEqual([p.documento, p.cedulaVisita, p.telefono], ['', '22222', ''], 'ni el teléfono de quien tiene otra cédula');
  assert.equal(de([{ ...g, DOCUMENTO: '11111' }], [vis('11111')]).cedulaVisita, undefined);
  assert.equal(de([], [vis('22222')]).documento, '22222', 'si no hay nadie guardado, sale la de la visita');
  const caso = { personas: [p] }, x = U.personaDocInicial(caso, INF);
  assert.equal(U.cedulaDeVisitaDoc(x, caso), '22222');
  assert.equal(U.personaParaServidor(x, caso).documento, '', 'no viaja sola');
  assert.equal(U.cedulaDeVisitaDoc({ ...x, documento: '1' }, caso), ''); assert.equal(U.cedulaDeVisitaDoc({ ...x, nombre: 'Otro' }, caso), '');
});

T('corregir el accionado desde la cita no le deja a uno la cédula del otro', () => {
  const ctx = cargar(), INF = 'Presunto infractor', P = { ID: 'g1', ROL: INF, NOMBRE: 'José Pérez', DOCUMENTO: '22222', TELEFONO: '300' };
  const de = (nombre, doc, x, antes = '22222', era = 'José Pérez') => json(ctx._dcCorregirPersona({ proceso: { ID: 'p1' }, personas: [{ ...P, ...x }] }, INF, era, nombre, doc, { quien: 'X', ahora: 'Y' }, antes));
  const queda = r => r.persona && [r.persona.NOMBRE, r.persona.DOCUMENTO];
  for (const doc of ['NO APORTA', '33333']) { const r = de('Carlos Pérez', doc); assert.equal(r.persona, undefined); assert.match(r.aviso, /sigue con José Pérez/); }
  const misma = de('Carlos Pérez', '22222'); assert.deepEqual(queda(misma), ['Carlos Pérez', '22222']); assert.match(misma.aviso, /con la misma cédula/);
  const completa = de('José Pérez Gómez', '22222'); assert.deepEqual(queda(completa), ['José Pérez Gómez', '22222']); assert.equal(completa.aviso, undefined);
  assert.deepEqual(queda(de('José Pérez', '33333')), ['José Pérez', '33333'], 'corregir la cédula');
  const borra = de('José Pérez', 'NO APORTA'); assert.equal(borra.persona, undefined); assert.match(borra.aviso, /conserva la cédula/);
  assert.deepEqual(queda(de('José Pérez Gómez', '22222', { DOCUMENTO: '' })), ['José Pérez Gómez', ''], 'la borrada no vuelve');
  assert.deepEqual(queda(de('Carlos Pérez', 'NO APORTA', { DOCUMENTO: '', TELEFONO: '' }, '')), ['Carlos Pérez', ''], 'sin datos que mezclar, se corrige');
  assert.deepEqual(queda(de('José Pérez', '22222', { NOMBRE: 'No se atiende', DOCUMENTO: '' }, '', 'No se atiende')), ['José Pérez', '22222']);
});

T('la visita de una cita es la de su dirección, aunque guarde la de otra (servidor y pantalla)', () => {
  const ctx = cargar(), a = { direccion: A }, b = { direccion: B }, k = d => R + ' ' + ctx._procPlaca(d);
  const de = (c, lugares) => ctx._visitaDeCupo({ porIdVisita: { vb: b }, porLugar: lugares }, cita(c));
  assert.equal(de({ idVisita: 'vb', direccion: A }, { [k(A)]: a }), a);
  assert.equal(de({ idVisita: 'vb', direccion: B }, { [k(A)]: a }), b);
  assert.equal(de({ idVisita: 'vb', direccion: A }, {}), b, 'sin visita de esa dirección: pudo corregirse');
  assert.equal(U.visitaDeCitaAudiencias(DOS, cita({ idVisita: 'vb', direccion: A })), DOS[0]);
  assert.equal(U.visitaDeCitaAudiencias(DOS, cita({ idVisita: 'vb', direccion: B })), DOS[1]);
  assert.equal(U.visitaDeCitaAudiencias([DOS[1]], cita({ idVisita: 'vb', direccion: A })), DOS[1]);
});

T('lo que se liberó bajo un reiterado cuenta para todas las visitas de esa dirección', () => {
  const ctx = cargar(), h = ['RADICADO', 'RADICADOS REITERADOS', 'DIRECCION INFRACCION', 'FECHA CITACION'], f = '20/01/2027 · 9:00 AM';
  const libres = [{ lib: S + '~~' + A, t: +new Date(2027, 0, 20), hora: '9:00AM' }];
  assert.deepEqual(json(ctx._liberadasPorFila([h, [R, S, A, f], [R, '', A, f], [R, '', B, f]], libres)), ['CITA_LIBERADA', 'SI', 'SI', '']);
  assert.deepEqual(json(ctx._liberadasPorFila([h, [R, S, A, f], [S, '', A, f]], libres)), ['CITA_LIBERADA', '', 'SI'], 'S tiene visitas propias: la de R sigue');
});

T('medir no completa columnas en la hoja de audiencias', () => {
  const ctx = cargar({ _hojaAudiencias: () => { throw new Error('no debe abrirla para escribir'); } });
  const hoja = { getLastColumn: () => 2, getLastRow: () => 1, getRange: () => ({ getValues: () => [['ID_CUPO', 'FECHA']] }) };
  assert.deepEqual(json(ctx._leerCupos({}, hoja).cupos), []);
  assert.match(fs.readFileSync(GS, 'utf8'), /_cohRevisar\(visitas, _leerCupos\(ss, hojaAud\)/);
});

test('las audiencias del día: ni se pierden ni se repiten', () => {
  const v = (id, dir, cita, x) => visita(id, dir, Object.assign({ 'ESTADO VISITA': 'COMPLETADO', 'FECHA CITACION': cita }, x));
  const horas = (filas, cupos, dia, opts) => U.audienciasDelDia(filas, cupos, dia || '20/01/2099', opts).map(x => x.fuente + ' ' + U.horaAudienciasMin(x.hora) / 60);
  const c = x => cita(Object.assign({ fecha: '20/01/2099', hora: '2:00PM', direccion: A }, x));
  const f9 = '20/01/2099 · 9:00 AM';
  assert.deepEqual(horas([v('va', A, f9)], [c({ direccion: B, idVisita: 'va' })]), ['visita 9', 'bloque 14'], 'el cupo es de otra dirección');
  assert.deepEqual(horas([v('va', A, f9, { 'RADICADOS REITERADOS': S })], [c({ radicado: S })]), ['bloque 14'], 'movida ese mismo día');
  assert.deepEqual(horas([v('va', A, f9, { 'RADICADOS REITERADOS': S }), v('vs', A, '', { RADICADO: S })], [c({ radicado: S })]), ['visita 9', 'bloque 14'], 'S tiene visitas propias');
  assert.deepEqual(horas([v('va', A, f9, { CITA_VIGENTE: '20/01/2099 · 2:00 PM' })], []), ['visita 14'], 'el cupo es de otro y no se recibe');
  const qv = { RADICADO: 'QUEJA VERBAL' };
  assert.deepEqual(horas([v('q1', 'Vereda La Unión', f9, qv)], [c({ radicado: 'QUEJA VERBAL', direccion: 'Vereda Tierradentro', fecha: '21/01/2099' })]), ['visita 9'], 'dos quejas verbales son dos casos');
  assert.deepEqual(horas([v('q1', 'Vereda La Unión', f9, qv)], [c({ radicado: 'QUEJA VERBAL', direccion: 'Vereda Tierradentro' })]), ['visita 9', 'bloque 14'], 'también el mismo día');
  assert.deepEqual(horas([v('va', A, f9, { 'N° ORDEN DE POLICIA': '2026-9-1' })], [c({ hora: '9:00AM', direccion: B, ordenPolicia: '2026-9-2' })]).length, 2, 'dos direcciones con su orden, a la misma hora');
  assert.deepEqual(horas([v('va', A, '', { 'RADICADOS REITERADOS': S }), v('v2', A, f9, { CITA_VIGENTE: '20/01/2099 · 2:00 PM' })], [c({ radicado: S })]), ['bloque 14'], 'el reiterado lo anota la otra visita');
  assert.deepEqual(horas([v('va', A, f9)], [c({ fecha: '21/01/2099' })]), [], 'la copia de antes de moverla');
});

test('la fecha liberada que ya tenía la visita no bloquea corregirla', () => {
  const x = (idx, cita, m) => visita('v' + idx, A, Object.assign({ _idx: idx, 'ESTADO VISITA': 'INICIADO', 'FECHA CITACION': cita }, m));
  const caso = { radicado: R, direccion: A }, otra = x(3, '21/01/2099 · 9:00 AM');
  const de = (m, f) => U.otraCitacionDelCaso([x(2, '14/01/2099 · 9:00 AM', m), otra], caso, 2, f || '14/01/2099', '30/12/2098');
  assert.equal(de({ CITA_LIBERADA: 'SI' }), null);
  assert.equal(de({}).fecha, '21/01/2099');
  const hora = h => U.otraCitacionDelCaso([x(2, '14/01/2099 · 9:00 AM', { CITA_LIBERADA: 'SI' }), otra], caso, 2, '14/01/2099', '30/12/2098', h);
  assert.equal(hora('09:00'), null); assert.equal(hora('14:00').fecha, '21/01/2099', 'otra hora es otra citación');
  assert.equal(de({ CITA_LIBERADA: 'SI' }, '15/01/2099').fecha, '21/01/2099', 'si la cambia, sí se revisa');
});

test('cerrar «Pedir cita» sin reservar no cambia lo que la visita ya tenía', () => {
  const s = fs.readFileSync(require('path').join(__dirname, '..', 'nueva-visita.jsx'), 'utf8');
  assert.match(s, /onReservada=\{\(\) => setCitaVuelta\(n => n \+ 1\)\} onCerrar=\{\(\) => setPidiendoCitaNV\(false\)\}/);
  assert.equal(s.split('setCitaVuelta(').length, 2, 'solo al reservar');
});

test('al programar la inspección va la carpeta de la cita', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'audiencias.jsx'), 'utf8');
  const f = vm.runInNewContext('(' + /function _auExpedienteDe\([^\n]+/.exec(s)[0] + ')', { expedienteDe: x => (x && x.EXPEDIENTE) || '' });
  assert.equal(f({ expediente: '2101' }, { EXPEDIENTE: '2102' }), '2101');
  assert.equal(f({ expediente: 'NUEVO' }, { EXPEDIENTE: '2102' }), '2102');
  assert.equal(f(null, null), '');
  assert.equal(s.split('_auExpedienteDe(cita, fila)').length, 4, 'la usan la búsqueda y la casilla');
});
