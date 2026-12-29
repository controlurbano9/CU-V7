// ═══════════════════════════════════════════════════════════════
// tests/pestanas-persona.test.js — pestañas por persona y «Hace audiencias»
// (2026-12-23): utils.js, procesos-logica.js y el backend con doPost real.
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const U = require('../utils.js');
const { hayBackend, UNIFICADO } = require('./procesos-fuente.js');
const opts = { skip: !hayBackend() };
const plano = x => JSON.parse(JSON.stringify(x));

const porRol = U.PERMISOS_POR_ROL_FRONT;
const catalogo = ['verTodo', 'radicar', 'asignar', 'editarAjenas', 'completar', 'reiterados', 'exportar', 'reglasAgenda', 'inspecciones',
  'cancelarInspeccion', 'pedirCita', 'cupos', 'observaciones', 'procesosVer', 'carpetas', 'procesosGestionar', 'administrar'].map(clave => ({ clave }));
const ses = (rol, pestanas, permisos) => ({ usuario: 'X', rol, permisos: permisos || porRol[rol], pestanas });
const menu = (s, mis) => U.menuPestanas(s, mis).map(p => p.label + (p.oculta ? '-' : '')).join(' · ');
const editar = (rol, quitadas) => ({ rol, marcados: U.permisosEfectivosPersona(rol, [], [], porRol, catalogo), quitadas: quitadas || [], porPestana: [] });
const vistas = e => U.PESTANAS.map(p => p[0]).filter(k => U.estadoPestana(k, e, porRol, catalogo).on).join();
const guardadas = e => U.quitadasParaGuardar(e, porRol, catalogo);
const alt = (k, e) => U.alternarPestana(k, e, porRol, catalogo);

test('menú: sin nada guardado, cada rol empieza por lo suyo y no pierde ninguna', () => {
  assert.equal(menu(ses('INSPECTOR')), 'Mis visitas · Buscar · Citaciones · Norma');
  assert.equal(menu(ses('RADICADOR')), 'Buscar');
  assert.equal(menu(ses('SUPERVISOR')), 'Inicio · Audiencias · Procesos · Buscar · Agenda de visitas · Norma · Tablero');
  assert.equal(menu(ses('ADMIN'), true), 'Inicio · Buscar · Agenda de visitas · Audiencias · Mis visitas · Procesos · Norma · Tablero');
  assert.equal(U.pantallaInicial(ses('INSPECTOR')), 'mis-visitas');
  assert.equal(U.pantallaInicial(ses('RADICADOR')), 'buscar');
  assert.equal(U.pantallaInicial(ses('ADMIN')), 'home');
});

test('quitada: sale del menú y de las rutas; Buscar y la Administración del ADMIN, nunca', () => {
  const s = ses('ADMIN', { quitadas: ['home', 'buscar', 'admin', 'audiencias', 'agenda'], ocultas: [], orden: [] });
  const a = U.screenAccess(s);
  assert.deepEqual([a.home, a.buscar, a.admin, a.audiencias, a.fullHearings, a.agenda, a.programacion, a.tablero],
    [false, true, true, false, false, false, false, true]);
  assert.equal(U.pantallaInicial(s), 'buscar');
  assert.equal(a['nueva-visita'], true, 'el formulario no es una pestaña');
});

test('oculta: solo sale del menú; el orden propio manda y una pestaña nueva entra en su sitio', () => {
  const s = ses('SUPERVISOR', { quitadas: [], ocultas: ['home', 'buscar', 'tablero'], orden: ['procesos', 'audiencias', 'buscar'] });
  assert.equal(U.screenAccess(s).home, true);
  assert.equal(menu(s), 'Inicio- · Procesos · Audiencias · Buscar · Agenda de visitas · Norma · Tablero-');
  const claves = U.menuPestanas(s).filter(p => !p.oculta).map(p => p.k);
  assert.ok(claves.indexOf('procesos') < claves.indexOf('audiencias') && claves.indexOf('audiencias') < claves.indexOf('buscar'));
  assert.equal(U.pantallaInicial(s), 'procesos');
  assert.equal(U.menuPestanas(ses('INSPECTOR', { quitadas: [], ocultas: ['tablero'], orden: ['tablero', 'home'] })).some(p => p.k === 'tablero'), false, 'nunca agrega');
});

test('barra del celular: hasta cinco, todas; si son más, cuatro y «Más»; Administración nunca en la barra', () => {
  const barra = (s, mis) => {
    const r = U.repartirBarra(U.menuPestanas(s, mis).filter(p => !p.oculta), U.screenAccess(s).admin);
    return r.barra.map(p => p.k).join() + ' | ' + r.mas.map(p => p.k).join();
  };
  assert.equal(barra(ses('ADMIN')), 'home,buscar,agenda,audiencias | procesos,consulta-norma,tablero,admin');
  assert.equal(barra(ses('ADMIN'), true), 'home,buscar,agenda,audiencias | mis-visitas,procesos,consulta-norma,tablero,admin', '«Mis visitas» llega tarde y no mueve la barra');
  assert.equal(barra(ses('SUPERVISOR')), 'home,audiencias,procesos,buscar | agenda,consulta-norma,tablero');
  assert.equal(barra(ses('INSPECTOR')), 'mis-visitas,buscar,audiencias,consulta-norma | ');
  assert.equal(barra(ses('RADICADOR')), 'buscar | ');
  const conOcultas = ses('SUPERVISOR', { quitadas: [], ocultas: ['tablero', 'consulta-norma'], orden: [] });
  assert.equal(barra(conOcultas), 'home,audiencias,procesos,buscar,agenda | ', 'cinco: todas, sin «Más»');
  const propio = ses('ADMIN', { quitadas: [], ocultas: [], orden: ['mis-visitas', 'procesos', 'buscar', 'home', 'agenda', 'audiencias', 'consulta-norma', 'tablero'] });
  assert.equal(barra(propio, true).split(' | ')[0], 'mis-visitas,procesos,buscar,home', 'quien ya guardó su orden lo conserva');
  const administra = ses('INSPECTOR', null, porRol.INSPECTOR.concat('administrar'));
  assert.equal(barra(administra), 'mis-visitas,buscar,audiencias,consulta-norma | admin');
});

test('acceso: marcar una pestaña agrega su permiso y abre solo esa; arrepentirse lo devuelve', () => {
  const e = editar('INSPECTOR');
  const t = alt('tablero', e);
  assert.ok(t.marcados.includes('verTodo'));
  assert.equal(vistas(t), 'mis-visitas,buscar,audiencias,consulta-norma,tablero');
  assert.deepEqual(guardadas(t), ['home', 'agenda']);
  // Un permiso marcado a mano que trae otro: la pestaña que abre se ve marcada.
  assert.equal(vistas(Object.assign({}, e, { marcados: e.marcados.concat('cupos') })), 'home,mis-visitas,buscar,agenda,audiencias,consulta-norma,tablero');
  const dos = alt('home', t);
  assert.equal(vistas(dos), 'home,mis-visitas,buscar,audiencias,consulta-norma,tablero');
  assert.ok(alt('tablero', dos).marcados.includes('verTodo'), 'Inicio lo sigue necesitando');
  const vuelta = alt('home', alt('tablero', dos));
  assert.deepEqual([vuelta.marcados, guardadas(vuelta)], [e.marcados, []]);
});

test('acceso: desmarcar no quita el permiso; fijas y lo que no va con el rol no se tocan', () => {
  const e = alt('tablero', editar('SUPERVISOR'));
  assert.ok(e.marcados.includes('verTodo'));
  assert.deepEqual(guardadas(e), ['tablero']);
  assert.equal(vistas(alt('tablero', e)), vistas(editar('SUPERVISOR')));
  const a = editar('ADMIN');
  assert.equal(alt('buscar', a), a); assert.equal(alt('admin', a), a);
  ['home', 'agenda', 'tablero', 'mis-visitas', 'consulta-norma'].forEach(k =>
    assert.equal(U.estadoPestana(k, editar('RADICADOR'), porRol, catalogo).posible, false, k));
  assert.equal(vistas(alt('procesos', editar('RADICADOR'))), 'buscar,procesos');
  assert.equal(vistas(alt('admin', editar('SUPERVISOR'))).endsWith('admin'), true);
});

test('Hace audiencias: helpers de la ficha', () => {
  assert.equal(U.hora24ACupo('14:30'), '2:30PM'); assert.equal(U.hora24ACupo('12:00'), '12:00PM'); assert.equal(U.hora24ACupo('06:59'), ''); assert.equal(U.hora24ACupo('18:01'), '');
  assert.equal(U.nombreCortoAudiencias('CARLOS ANDRES MEJIA PEREZ'), 'Carlos Mejia');
  const u = { haceAudiencias: 'SI', nombreAudiencias: 'Ana Gil', horarioAudiencias: [{ hora: '9:00AM', dias: [1, 2, 3, 4] }] };
  const v = U.audienciasParaEditar(u);
  assert.equal(U.audienciasCambio(u, v), false);
  v.horario[0].dias.push(5);
  assert.equal(U.audienciasCambio(u, v), true); assert.equal(U.audienciasFranjasNuevas(u, v), true);
  assert.equal(U.faltaAudiencias({}, { hace: 'SI', nombre: 'Ana', horario: [] }).includes('apellido'), true);
  assert.match(U.textoHorarioAudiencias(u.horarioAudiencias)[0], /lunes a jueves/);
  assert.match(U.textoHorarioAudiencias([{ hora: '9:00AM', dias: [1, 3] }])[0], /lunes y miércoles/);
});

test('nombre de agenda distinto al del primer nombre: sus audiencias y avisos siguen siendo suyos', () => {
  const L = require('../procesos-logica.js');
  const si = L.PROC_SUSTANCIADORES.slice(), ev = L.PROC_SUSTANCIADORES_EVENTUALES.slice(), M = 'MARIA ISABEL GOMEZ RUIZ';
  const equipo = si.map(n => ({ nombre: n, haceAudiencias: 'SI', nombreAudiencias: n })).concat(ev.map(n => ({ nombre: n, haceAudiencias: 'EVENTUAL', nombreAudiencias: n })));
  assert.equal(L.procMatchesSupervisor(M, 'Isabel Gomez'), false);
  assert.equal(L.procFijarSustanciadores(equipo.concat({ nombre: M, haceAudiencias: '', nombreAudiencias: 'Isabel Gomez' })), true, 'avisa aunque los filtros no cambien');
  assert.equal(L.procMatchesSupervisor(M, 'Isabel Gomez'), true);
  assert.equal(L.procMatchesSupervisor('Isabel Gomez', M), true);
  assert.equal(L.procMatchesSupervisor(M, 'Victor Quiroz'), false);
  assert.deepEqual(L.procSupervisorNames([{ nombre: M, rol: 'SUPERVISOR' }], []), ['Isabel Gomez']);
  L.procFijarSustanciadores(equipo);
});

test('procFijarSustanciadores: sin el dato no cambia; con el dato manda Equipo, también vacío', () => {
  const L = require('../procesos-logica.js');
  const si = L.PROC_SUSTANCIADORES.slice(), ev = L.PROC_SUSTANCIADORES_EVENTUALES.slice();
  assert.equal(L.procFijarSustanciadores([{ nombre: 'X' }]), false);
  assert.equal(L.procFijarSustanciadores(null), false);
  assert.deepEqual(L.PROC_SUSTANCIADORES, si);
  assert.equal(L.procFijarSustanciadores([{ haceAudiencias: 'SI', nombreAudiencias: 'Zoe Paz' }, { haceAudiencias: 'SI', nombreAudiencias: 'Ana Gil' }, { haceAudiencias: '' }]), true);
  assert.deepEqual([L.PROC_SUSTANCIADORES, L.PROC_SUSTANCIADORES_EVENTUALES], [['Ana Gil', 'Zoe Paz'], []]);
  assert.deepEqual(L.procSustanciadoresAudiencias([]).map(s => s.nombre), ['Ana Gil', 'Zoe Paz']);
  assert.equal(L.procFijarSustanciadores([{ haceAudiencias: '' }]), true);
  assert.deepEqual(L.PROC_SUSTANCIADORES, []);
  L.procFijarSustanciadores(si.map(n => ({ haceAudiencias: 'SI', nombreAudiencias: n })).concat(ev.map(n => ({ haceAudiencias: 'EVENTUAL', nombreAudiencias: n }))));
  assert.deepEqual([L.PROC_SUSTANCIADORES, L.PROC_SUSTANCIADORES_EVENTUALES], [si, ev]);
});

// ── Backend ──
const sha = t => crypto.createHash('sha256').update(String(t), 'utf8').digest('hex');
function hoja(filas) {
  const s = { _v: filas, getSheetId: () => 7, setFrozenRows() {},
    getLastRow: () => s._v.length, getLastColumn: () => Math.max(0, ...s._v.map(r => r.length)),
    getDataRange: () => s.getRange(1, 1, s.getLastRow(), s.getLastColumn()),
    getRange(r, c, nr = 1, nc = 1) {
      const set = (i, j, v) => { while (s._v.length < i) s._v.push([]); const f = s._v[i - 1]; while (f.length < j) f.push(''); f[j - 1] = v; };
      const g = { getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => { const v = (s._v[r - 1 + i] || [])[c - 1 + j]; return v == null ? '' : v; })),
        getValue: () => g.getValues()[0][0], setValue(v) { set(r, c, v); return g; },
        setValues(m) { m.forEach((f, i) => f.forEach((v, j) => set(r + i, c + j, v))); return g; }, setFontWeight: () => g, setNumberFormat: () => g };
      return g;
    },
    appendRow(f) { s._v.push(f.slice()); } };
  return s;
}
const AUD = ['ID_CUPO', 'FECHA', 'DIA', 'HORA', 'SUSTANCIADOR', 'ESTADO', 'RADICADO', 'APARTADO_PARA', 'APARTADO_EN'];
// Hoy es miércoles 23/12/2026 y hay cupos hasta el 29/01/2027.
function mundo(cupos) {
  const hojas = {
    USUARIOS: hoja([['NOMBRE', 'HASH', 'ACTIVO', 'CARGO', 'ROL'],
      ['DANIEL PEDRAZA', sha('1'), 'SI', '', 'ADMIN'], ['JUAN SEBASTIAN PINZON GAONA', sha('2'), 'SI', '', 'SUPERVISOR'],
      ['PATRICIA ELENA LOPEZ LOPEZ', '', 'SI', '', 'SUPERVISOR'], ['VICTOR HUGO QUIROZ PORTILLA', '', 'SI', '', 'ADMIN'],
      ['CARLOS ANDRES MEJIA', '', 'SI', '', 'SUPERVISOR'], ['NELSON CUERVO', sha('3'), 'SI', '', 'RADICADOR'], ['JUANITA PINZON', '', 'SI', '', 'SUPERVISOR']]),
    LOG_AUDITORIA: hoja([['FECHA', 'USUARIO', 'ACCION']]),
    AUDIENCIAS: hoja([AUD.slice()].concat(cupos || [])),
  };
  const ss = { getId: () => 'S', getSheetByName: n => hojas[n] || null, insertSheet: n => (hojas[n] = hoja([])) };
  const P = { CUPOS_HASTA: '29/01/2027' }, cache = new Map(), pedidos = [];
  class Fecha extends Date { constructor(...a) { if (a.length) super(...a); else super(2026, 11, 23, 10); } static now() { return new Fecha().getTime(); } }
  const dos = x => String(x).padStart(2, '0');
  const ctx = vm.createContext({ console, Date: Fecha,
    SpreadsheetApp: { openById: () => ss, flush() {} },
    // Aplica el lote como Google: en orden y todo o nada.
    Sheets: { Spreadsheets: { batchUpdate({ requests }) {
      if (ctx.falla) throw new Error('Google no respondió');
      pedidos.push(requests.length);
      requests.forEach(q => {
        if (q.deleteDimension) hojas.AUDIENCIAS._v.splice(q.deleteDimension.range.startIndex, 1);
        if (q.appendCells) q.appendCells.rows.forEach(r => hojas.AUDIENCIAS._v.push(r.values.map(v => v.userEnteredValue.stringValue)));
      });
    } } },
    Utilities: { DigestAlgorithm: { SHA_256: 'sha256', MD5: 'md5' }, Charset: { UTF_8: 'utf8' }, getUuid: () => crypto.randomUUID(),
      base64Encode: b => Buffer.from(b).toString('base64'),
      computeDigest: (a, t) => Array.from(crypto.createHash(a).update(t, 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)),
      formatDate: (d, z, f) => f.replace('yyyy', d.getFullYear()).replace('dd', dos(d.getDate())).replace('MM', dos(d.getMonth() + 1)).replace('HH', '10').replace('mm', '00') },
    CacheService: { getScriptCache: () => ({ get: k => cache.get(k) || null, put: (k, v) => cache.set(k, v), remove: k => cache.delete(k), getAll: () => ({}), putAll() {}, removeAll() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => P[k] || null, setProperty: (k, v) => { P[k] = v; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ setMimeType: () => ({ s }) }) }, Logger: { log() {} } });
  vm.runInContext(fs.readFileSync(UNIFICADO, 'utf8'), ctx);
  const s = (n, p) => ({ sesionUsuario: n, sesionHash: sha(p) });
  const m = { ctx, hojas, P, pedidos, admin: s('DANIEL PEDRAZA', '1'), sup: s('JUAN SEBASTIAN PINZON GAONA', '2'), rad: s('NELSON CUERVO', '3'),
    post: d => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(d) } }).s),
    lista: () => plano(ctx.listarInspectoresActivosBackend().inspectores),
    aud: (fila, x) => m.post(Object.assign({ accion: 'guardarAudienciasPersona', fila, nombreConocido: hojas.USUARIOS._v[fila - 1][0], ...m.admin }, x)),
    cupos: n => hojas.AUDIENCIAS._v.slice(1).filter(f => f[4] === n), log: () => hojas.LOG_AUDITORIA._v.slice(1).map(f => f[2]) };
  return m;
}
const L4 = [{ hora: '9:00AM', dias: [1, 2, 3, 4] }];

test('backend: sin columnas valen los de siempre; el primer cambio los deja escritos a todos', opts, () => {
  const m = mundo();
  const quien = () => m.lista().filter(x => x.haceAudiencias).map(x => x.nombreAudiencias + ' ' + x.haceAudiencias);
  const antes = ['Juanse Pinzon SI', 'Patricia Lopez SI', 'Victor Quiroz SI', 'Carlos Mejia EVENTUAL'];
  // JUANITA PINZON no es Juanse: «JUANITA» no empieza por «JUANSE» ni al revés.
  assert.deepEqual(quien(), antes);
  assert.equal(m.lista()[0].horarioAudiencias, undefined, 'el horario no va en la lista pública');
  assert.equal(m.hojas.USUARIOS._v[0].length, 5, 'leer no escribe');
  const r = m.aud(6, { hace: '', eliminarLibres: true });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(quien(), antes.slice(0, 3));
  const c = m.hojas.USUARIOS._v[0].indexOf('HORARIO_AUDIENCIAS');
  assert.equal(m.hojas.USUARIOS._v[2][c], '9:00AM: L M X J | 2:00PM: L M X J');
  assert.equal(m.hojas.USUARIOS._v[3][c], '9:00AM: L M X J');
  assert.equal(m.hojas.USUARIOS._v[5][m.hojas.USUARIOS._v[0].indexOf('NOMBRE_AUDIENCIAS')], 'Carlos Mejia', 'el nombre se conserva');
  assert.match(m.log().pop(), /Audiencias de CARLOS ANDRES MEJIA: no/);
});

test('backend: los días sin audiencias que un supervisor pone para sí bloquean sus cupos y solo los suyos', opts, () => {
  const m = mundo(), fecha = '18/01/2027';
  const cab = m.hojas.AUDIENCIAS._v[0];
  const fila = o => cab.map(c => o[c] || '');
  [['D1', 'JUANSE PINZÓN', '9:00AM'], ['D2', 'VICTOR QUIROZ', '9:00AM'], ['D3', 'JUANSE PINZÓN', '2:00PM']].forEach(([id, q, h]) =>
    m.hojas.AUDIENCIAS._v.push(fila({ ID_CUPO: id, FECHA: fecha, HORA: h, SUSTANCIADOR: q, ESTADO: id === 'D3' ? 'RESERVADO' : '', RADICADO: id === 'D3' ? '20261000001' : '' })));
  const r = m.post({ accion: 'guardarNovedad', desde: fecha, hasta: fecha, sustanciador: 'JUAN SEBASTIAN PINZON GAONA', franja: 'DIA', ...m.sup });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.afectadas.map(c => c.idCupo), ['D3'], 'avisa la cita que cae dentro');
  const est = id => m.post({ accion: 'agendaAudiencias', incluirPasadas: true, ...m.admin }).cupos.find(c => c.idCupo === id).estado;
  assert.deepEqual(['D1', 'D2', 'D3'].map(est), ['BLOQUEADO', 'LIBRE', 'RESERVADO']);
  assert.equal(m.post({ accion: 'guardarNovedad', desde: fecha, hasta: fecha, sustanciador: 'VICTOR QUIROZ', ...m.sup }).ok, false, 'los de otro, no');
});

test('backend: alguien nuevo recibe cupos hasta donde ya hay, viernes incluido; simular no escribe', opts, () => {
  const m = mundo();
  const x = { hace: 'SI', nombre: 'Nelson Cuervo', horario: [{ hora: '9:00AM', dias: [1, 5] }], crearDesde: '24/12/2026' };
  const s = m.aud(7, { ...x, simular: true });
  // Lunes 28/12, 04, 18 y 25/01 (el 11 es festivo) y viernes 08, 15, 22 y 29/01 (25/12 y 01/01 festivos).
  assert.deepEqual([s.crear, s.eliminar, s.citas, s.hasta], [8, 0, 0, '29/01/2027']);
  assert.equal(m.cupos('NELSON CUERVO').length + m.pedidos.length, 0);
  const r = m.aud(7, x);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual([r.crear, m.cupos('NELSON CUERVO').length, m.pedidos.length], [8, 8, 1]);
  assert.equal(r.usuario.haceAudiencias, 'SI');
  // El mes siguiente sigue con su horario.
  m.P.CUPOS_HASTA = '27/12/2027';
  m.ctx.crearCuposAutomaticos();
  assert.ok(m.hojas.AUDIENCIAS._v.some(f => f[4] === 'NELSON CUERVO' && f[2] === 'viernes' && /2027$/.test(f[1])));
});

const C = (id, fecha, hora, estado, extra) => [id, fecha, '', hora, 'JUANSE PINZÓN', estado || '', ...(extra || [])];
test('backend: quitar una hora elimina sus cupos libres y respeta citas, apartados, pasados y lo demás', opts, () => {
  const m = mundo([C('a', '04/01/2027', '2:00PM'), C('b', '05/01/2027', '2:00PM', 'RESERVADO', ['1']), C('c', '18/01/2027', '2:00PM', 'APARTADO', ['', 'X', '23/12/2026']),
    C('v', '19/01/2027', '2:00PM', 'APARTADO', ['', 'X', '01/12/2026']), C('d', '04/01/2027', '9:00AM'), C('e', '08/01/2027', '10:00AM'), C('f', '01/12/2026', '2:00PM'), ['g', '04/01/2027', '', '2:00PM', 'VICTOR QUIROZ', '']]);
  const x = { hace: 'SI', horario: L4 };
  assert.deepEqual((({ crear, eliminar, citas, apartados }) => [crear, eliminar, citas, apartados])(m.aud(3, { ...x, simular: true })), [0, 2, 1, 1]);
  const r = m.aud(3, { ...x, crearDesde: '24/12/2026', eliminarLibres: true });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.crear, 0, 'lo que ya tenía no se vuelve a crear: un cupo eliminado no revive');
  assert.deepEqual(m.hojas.AUDIENCIAS._v.slice(1).map(f => f[0]), ['b', 'c', 'd', 'e', 'f', 'g']);
  // Dejar de hacer audiencias quita todos los libres, también los puestos aparte.
  assert.equal(m.aud(3, { hace: '', eliminarLibres: true }).eliminar, 2);
  assert.deepEqual(m.hojas.AUDIENCIAS._v.slice(1).map(f => f[0]), ['b', 'c', 'f', 'g']);
});

test('backend: si Google falla no queda nada a medias y repetir funciona', opts, () => {
  const m = mundo();
  const x = { hace: 'SI', nombre: 'Nelson Cuervo', horario: L4, crearDesde: '24/12/2026' };
  m.ctx.falla = true;
  assert.equal(m.aud(7, x).ok, false);
  assert.equal(m.lista()[5].haceAudiencias, '');
  m.ctx.falla = false;
  const r = m.aud(7, x);
  assert.equal(r.ok, true, r.error); assert.equal(m.cupos('NELSON CUERVO').length, r.crear);
});

test('backend: solo ADMIN, con nombre, sin homónimos, sin horarios vacíos y sin pisar a otro', opts, () => {
  const m = mundo();
  assert.equal(m.aud(3, { hace: '', ...m.sup }).error, 'Acceso restringido');
  assert.equal(m.aud(3, { hace: '', nombreConocido: '' }).ok, false);
  assert.equal(m.aud(3, { hace: '', nombreConocido: 'OTRO' }).ok, false);
  assert.match(m.aud(8, { hace: 'EVENTUAL', nombre: 'Juan Pinzon' }).error, /se confunde/);
  assert.match(m.aud(7, { hace: 'SI', nombre: 'Nelson', horario: L4 }).error, /apellido/);
  assert.match(m.aud(3, { hace: 'SI', horario: [] }).error, /al menos un día/);
  assert.match(m.aud(3, { hace: 'SI', horario: [{ hora: '5:00AM', dias: [1] }] }).error, /Hora no válida/);
  assert.match(m.aud(7, { hace: 'SI', nombre: 'Nelson Cuervo', horario: L4, crearDesde: '23/12/2026' }).error, /mañana/);
  const u = m.post({ accion: 'listarUsuariosAdmin', usuario: 'DANIEL PEDRAZA', hash: sha('1'), ...m.admin }).usuarios[1];
  assert.equal(m.aud(3, { hace: 'EVENTUAL', conocido: u.audienciasVersion }).ok, true);
  assert.equal(m.aud(3, { hace: '', conocido: u.audienciasVersion }).conflicto, true);
  assert.equal(m.pedidos.length, 0);
});

test('backend: nadie toca los cupos de otro, un homónimo no hereda y no se borra más de lo contado', opts, () => {
  const m = mundo([C('a', '04/01/2027', '2:00PM'), C('b', '05/01/2027', '2:00PM')]);
  m.hojas.USUARIOS._v.push(['JUAN CARLOS PINZON', '', 'SI', '', 'INSPECTOR']);
  assert.equal(m.lista().find(x => x.nombre === 'JUAN CARLOS PINZON').haceAudiencias, '');
  assert.equal(m.aud(7, { hace: '', nombre: 'Juanse Pinzon', eliminarLibres: true }).eliminar, 0);
  assert.equal(m.lista().find(x => x.nombre === 'NELSON CUERVO').nombreAudiencias, '');
  const r = m.aud(3, { hace: '', eliminarLibres: true, contado: { crear: 0, eliminar: 1 } });
  assert.deepEqual([r.ok, r.recontar, m.hojas.AUDIENCIAS._v.length], [false, true, 3]);
  assert.equal(m.aud(3, { hace: '', eliminarLibres: true, contado: { crear: 0, eliminar: 2 } }).eliminar, 2);
});

test('backend: una audiencia a mano solo para quien las hace, siempre o eventualmente', opts, () => {
  const m = mundo();
  const p = s => m.ctx._cupoManual({ fecha: '08/01/2027', hora: '10:00AM', sustanciador: s }, [], new Date(2026, 11, 23), { usuario: { rol: 'ADMIN', permisos: ['procesosGestionar'] } });
  assert.equal(p('Carlos Mejia').error, undefined);
  assert.match(p('Nelson Cuervo').error, /no hace audiencias/);
});

test('backend: pestañas quitadas por el ADMIN y propias de cada quien', opts, () => {
  const m = mundo();
  const p = (fila, x, s) => m.post({ accion: 'guardarPermisosUsuario', fila, nombreConocido: m.hojas.USUARIOS._v[fila - 1][0], ...x, ...(s || m.admin) });
  const mias = s => m.post({ accion: 'misPermisos', ...s }).pestanas;
  assert.deepEqual(mias(m.sup), { quitadas: [], ocultas: [], orden: [] });
  const r = p(3, { pestanasQuitadas: ['tablero', 'buscar', 'nada'] });
  assert.deepEqual(r.usuario.pestanasQuitadas, ['tablero']);
  assert.match(m.log().pop(), /pestañas que ya no ve: Tablero/);
  assert.equal(p(3, { recibeVisitas: true }).ok, true);
  assert.deepEqual(mias(m.sup).quitadas, ['tablero'], 'cambiar otra cosa no las toca');
  assert.equal(p(2, { pestanasQuitadas: [] }).error, 'No puedes cambiar tus propios permisos.');
  assert.deepEqual(p(5, { pestanasQuitadas: ['admin', 'home'] }).usuario.pestanasQuitadas, ['home']);
  const v = m.post({ accion: 'listarUsuariosAdmin', usuario: 'DANIEL PEDRAZA', hash: sha('1'), ...m.admin }).usuarios[1].accesoVersion;
  assert.equal(p(3, { extra: ['cupos'], conocido: v }).ok, true);
  assert.equal(p(3, { extra: [], conocido: v }).conflicto, true, 'dos administradores a la vez');
  // Las propias: cualquiera, también el radicador; nunca tocan las quitadas.
  const g = m.post({ accion: 'guardarMisPestanas', ocultas: ['buscar', 'home'], orden: ['procesos', 'home', 'admin'], quitadas: [], ...m.sup });
  assert.deepEqual(g.pestanas, { quitadas: ['tablero'], ocultas: ['home'], orden: ['procesos', 'home'] });
  assert.deepEqual(mias(m.sup), g.pestanas);
  assert.equal(m.post({ accion: 'guardarMisPestanas', ocultas: [], orden: [], ...m.rad }).ok, true);
  assert.equal(m.post({ accion: 'guardarMisPestanas', ocultas: [], orden: [] }).ok, false);
});
