// ═══════════════════════════════════════════════════════════════
// tests/recorte-datos-front.test.js — D01 (decisión del usuario
// 2026-12-21): el servidor deja vacías las columnas personales de BD
// VISITAS según quién lee. Una celda vacía puede significar «no te toca»,
// no «no hay dato»: el front no convierte ese vacío en un dato falso
// («Anónimo», «No se atiende», «No aporta», «Sin dato») ni en una
// coincidencia de búsqueda. Fija cómo se leen hoy esas filas.
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
const { test } = require('node:test');
const assert = require('node:assert/strict');
const U = require('../utils.js');

const HOY = new Date(2026, 11, 21);   // lunes 21 de diciembre de 2026
const INSP = { usuario: 'MIGUEL TORRES', rol: 'INSPECTOR', permisos: ['pedirCita'] };
const RAD = { usuario: 'NELSON', rol: 'RADICADOR', permisos: ['verTodo', 'radicar'] };

// Visita completada por otro inspector, con todos los datos personales.
const LLENA = {
  _idx: 7, RADICADO: '20261041285', 'ESTADO VISITA': 'COMPLETADO',
  'FECHA RADICADO': '01/08/2026', 'FECHA DE VISITA': '10/09/2026', 'FECHA DEVOLUCION': '12/09/2026',
  PRIORIDAD: '9 - Crítico', 'DIRECCION INFRACCION': 'CL 50 # 32-10', 'BARRIO/VEREDA': 'Paris', COMUNA: '2',
  'VISITADOR(ES)': 'OTRO PÉREZ', 'TIPO DE INFRACCION': 'A2', 'ESTADO OBRA': 'En proceso',
  'ACTUACION / OBSERVACIONES': 'Se constató obra sin licencia.',
  'NOMBRE PERSONA ATIENDE': 'Luis Gómez', 'ID PERSONA ATIENDE': '71', 'TELEFONO PERSONA ATIENDE': '300 000 0000',
  'DIR NOTIFICACION': 'CL 1 # 1-1', 'CORREO ELECTRONICO': 'luis@ejemplo.co', 'DENUNCIANTE/REMITENTE': 'Ana Ruiz',
  'RELACION CON EL EVENTO': 'Propietario',
};
const VACIO = { 'NOMBRE PERSONA ATIENDE': '', 'ID PERSONA ATIENDE': '', 'TELEFONO PERSONA ATIENDE': '',
  'DIR NOTIFICACION': '', 'CORREO ELECTRONICO': '', 'DENUNCIANTE/REMITENTE': '', DOCUMENTO_CITADO: '' };
// La misma fila como la recibe el inspector (ajena, terminada) y el radicador
// (todas; el denunciante y PRIORIDAD según el rol: denunciante sí, prioridad no).
const RECORTE_INSP = Object.assign({}, LLENA, VACIO);
const RECORTE_RAD = Object.assign({}, LLENA, VACIO, { 'DENUNCIANTE/REMITENTE': 'Ana Ruiz', PRIORIDAD: '' });

const FALSOS = /no se atiende|no aporta|sin dato|an[oó]nim|desconocid/i;
const textos = b => b.campos.map(c => c.v).concat(b.sinDato);
const caso = f => Object.assign(U.prepararCasoBuscar(f, null, HOY), { clave: 'k' + f._idx });

// ── Buscar ──────────────────────────────────────────────────────

test('prepararCasoBuscar: la fila recortada no inventa persona ni prioridad', () => {
  const i = caso(RECORTE_INSP), r = caso(RECORTE_RAD);
  assert.equal(i.atiende, '');
  assert.equal(i.nAtiende, '');
  assert.equal(r.atiende, '');
  assert.equal(i.prio, 'Crítica', 'la prioridad no se recorta al inspector');
  assert.equal(r.prio, 'Sin análisis', 'al radicador la prioridad le llega vacía');
  assert.ok(isNaN(r.prioN));
});

test('coincideBuscar: el nombre de quien atiende no encuentra una fila recortada', () => {
  assert.equal(U.coincideBuscar(caso(LLENA), 'gómez'), 'atiende');
  assert.equal(U.coincideBuscar(caso(RECORTE_INSP), 'gómez'), '');
  assert.equal(U.coincideBuscar(caso(RECORTE_RAD), 'gómez'), '');
  // Y la lista no dice que coincidió en un dato que no llegó.
  assert.deepEqual(U.motivoFilaBuscar(caso(RECORTE_INSP), 'gómez'), null);
  assert.deepEqual(U.motivoFilaBuscar(caso(RECORTE_RAD), 'gómez'), null);
  const m = U.motivoFilaBuscar(caso(LLENA), 'gómez');
  assert.equal(m.valor, 'Luis Gómez');
});

test('ordenarCasosBuscar «urg»: sin prioridad las pendientes quedan por antigüedad', () => {
  const p = (rad, dias, prio) => caso(Object.assign({}, LLENA, {
    RADICADO: rad, 'ESTADO VISITA': 'PENDIENTE', 'VISITADOR(ES)': '',
    'FECHA RADICADO': new Date(HOY.getTime() - dias * 86400000).toLocaleDateString('es-CO'), PRIORIDAD: prio }));
  // Inspector (con PRIORIDAD): la crítica de hace 3 días va antes que la mínima de hace 100.
  const con = U.ordenarCasosBuscar([p('20261000002', 100, '1 - Mínima'), p('20261000001', 3, '9 - Crítico')], 'urg', '');
  assert.deepEqual(con.map(c => c.rad), ['20261000001', '20261000002']);
  assert.deepEqual(con.map(c => c.tier), [1, 0]);
  // Radicador (PRIORIDAD vacía): todas en el mismo escalón; la más antigua primero.
  const sin = U.ordenarCasosBuscar([p('20261000001', 3, ''), p('20261000002', 100, '')], 'urg', '');
  assert.deepEqual(sin.map(c => c.rad), ['20261000002', '20261000001']);
  assert.deepEqual(sin.map(c => c.tier), [0, 0]);
});

test('universoBuscar: al inspector sin verTodo le llegan las terminadas ajenas (recortadas)', () => {
  const uni = U.universoBuscar([caso(RECORTE_INSP), caso(RECORTE_RAD)], INSP, 'MIGUEL TORRES');
  assert.equal(uni.length, 2, 'completadas ajenas: en Buscar se consultan');
  const propia = U.universoBuscar([Object.assign(caso(RECORTE_INSP), { estado: 'INICIADO' })], INSP, 'MIGUEL TORRES');
  assert.equal(propia.length, 0, 'una iniciada ajena no está en su universo');
});

// ── Ficha (seccionesFicha / bloquesFicha) ───────────────────────

test('seccionesFicha: inspector ajeno — la persona y el denunciante vacíos no se mencionan', () => {
  const ss = U.seccionesFicha(RECORTE_INSP, INSP);
  const s3 = ss.find(s => s.n === 3), s1 = ss.find(s => s.n === 1);
  // De la persona solo queda lo que no se recorta (la relación con el evento).
  assert.deepEqual(s3.campos.map(c => c.l), ['Relación con el evento']);
  // Sin participación ni verTodo, el contacto no aplica ni como faltante.
  for (const l of ['Identificación', 'Teléfono', 'Correo electrónico']) {
    assert.ok(!s3.sinDato.includes(l), l);
  }
  assert.ok(!s1.campos.some(c => c.l === 'Denunciante'));
  assert.ok(!textos(s3).concat(textos(s1)).some(t => FALSOS.test(t)));
  // Completada: bloquesFicha no lleva «Sin dato» y ningún texto falso.
  const bs = U.bloquesFicha(RECORTE_INSP, INSP);
  assert.ok(bs.every(b => b.sinDato.length === 0));
  assert.ok(bs.every(b => textos(b).every(t => !FALSOS.test(t))));
  assert.ok(!bs.some(b => b.campos.some(c => /^(Nombre|Dirección notificación)$/.test(c.l))));
});

test('seccionesFicha: radicador con verTodo — contacto vacío en sinDato, nunca como dato', () => {
  const ss = U.seccionesFicha(RECORTE_RAD, RAD);
  const s3 = ss.find(s => s.n === 3), s1 = ss.find(s => s.n === 1);
  assert.deepEqual(s3.campos.map(c => c.l), ['Relación con el evento']);
  assert.deepEqual(s3.sinDato, ['Quien atendió', 'Identificación', 'Teléfono', 'Dirección notificación', 'Correo electrónico']);
  // El denunciante sí le llega al radicador.
  assert.equal(s1.campos.find(c => c.l === 'Denunciante').v, 'Ana Ruiz');
  assert.ok(!textos(s3).some(t => FALSOS.test(t)));
  // Iniciada ajena: los faltantes van en sinDato (la ficha solo pinta campos).
  const ini = Object.assign({}, RECORTE_RAD, { 'ESTADO VISITA': 'INICIADO' });
  const b = U.bloquesFicha(ini, RAD).find(x => x.clave === 'encontrado');
  assert.ok(b.sinDato.includes('Quien atendió'));
  assert.ok(!b.campos.some(c => /^(Nombre|Identificación|Teléfono|Dirección notificación|Correo electrónico)$/.test(c.l)));
  assert.ok(textos(b).every(t => !FALSOS.test(t)));
});

test('seccionesFicha: la fila con datos sigue mostrando persona y denunciante', () => {
  const s3 = U.seccionesFicha(LLENA, INSP).find(s => s.n === 3);
  assert.ok(s3.campos.some(c => c.l === 'Quien atendió' && c.v === 'Luis Gómez'));
  assert.ok(s3.campos.some(c => c.l === 'Dirección notificación' && c.v === 'CL 1 # 1-1'));
  assert.ok(U.seccionesFicha(LLENA, INSP).find(s => s.n === 1).campos.some(c => c.l === 'Denunciante' && c.v === 'Ana Ruiz'));
});

// ── Columnas de la tabla y de Exportar ──────────────────────────

test('columnasTablaBuscar: quien no ve todo no recibe las columnas recortadas', () => {
  // La forma de BQ_EXP_COLS (buscar.jsx): [grupo, clave, nombre, valor, personal].
  const CAT = [
    ['Caso', 'rad', 'Radicado', c => c.rad],
    ['Caso', 'prio', 'Prioridad', c => c.prio],
    ['Datos personales', 'denun', 'Denunciante', c => c.denun, 1],
    ['Datos personales', 'atiende', 'Persona que atiende', c => c.atiende, 1],
    ['Datos personales', 'cc', 'Cédula de quien atiende', c => c.cc, 1],
    ['Datos personales', 'tel', 'Teléfono', c => c.tel, 1],
    ['Datos personales', 'mail', 'Correo', c => c.mail, 1],
    ['Datos personales', 'notif', 'Dirección de notificación', c => c.notif, 1],
    ['Visita', 'vis', 'Visitador(es)', c => c.vis],
  ];
  const todas = ['rad', 'prio', 'denun', 'atiende', 'cc', 'tel', 'mail', 'notif', 'vis'];
  const claves = cols => cols.map(c => c[1]);
  assert.deepEqual(claves(U.columnasTablaBuscar(CAT, todas, { veTodo: true })), todas);
  assert.deepEqual(claves(U.columnasTablaBuscar(CAT, todas, { veTodo: false })), ['rad', 'vis']);
});

test('columnasTablaBuscar: una selección guardada por un admin no abre columnas al inspector', () => {
  const CAT = [['Caso', 'rad', 'Radicado', c => c.rad], ['Datos personales', 'cc', 'Cédula', c => c.cc, 1]];
  assert.deepEqual(U.columnasTablaBuscar(CAT, ['cc'], { veTodo: false }).map(c => c[1]), ['rad']);
});
