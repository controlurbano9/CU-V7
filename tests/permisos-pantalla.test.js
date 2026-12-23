'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {
  PERMISOS_POR_ROL_FRONT, puede, screenAccess, veTodasLasVisitas, universoBuscar,
  puedeRegistrarRadicado, bloqueoEdicionHoja, planGuardadoHoja, inspeccionDelCaso
} = require('../utils.js');

// La expectativa sale de los controles anteriores, sin usar el respaldo que se prueba.
const roles = ['INSPECTOR', 'SUPERVISOR', 'RADICADOR', 'ADMIN'];
for (const rol of roles) {
  test('equivalencia de las 16 claves y las pantallas sin excepciones · ' + rol, () => {
    const admin = rol === 'ADMIN';
    const overview = admin || rol === 'SUPERVISOR';
    const readOnly = rol === 'RADICADOR';
    const before = {
      verTodo: overview || readOnly, radicar: overview || readOnly, asignar: admin,
      editarAjenas: admin, completar: admin, reiterados: admin, exportar: overview,
      reglasAgenda: admin, inspecciones: overview, cancelarInspeccion: admin,
      pedirCita: !readOnly, cupos: admin, observaciones: overview,
      procesosVer: overview, procesosGestionar: overview, administrar: admin
    };
    const permissions = Object.keys(before).filter(key => before[key]);
    assert.deepEqual(PERMISOS_POR_ROL_FRONT[rol], permissions);
    for (const session of [{ rol }, { rol, permisos: permissions }]) {
      for (const [key, expected] of Object.entries(before)) {
        assert.equal(puede(key, session), expected, key);
      }
      const access = screenAccess(session);
      assert.equal(access.home, overview);
      assert.equal(access.tablero, overview);
      assert.equal(access.procesos, overview);
      assert.equal(access.agenda, overview);
      assert.equal(access.fullHearings, overview);
      assert.equal(access.audiencias, !readOnly);
      assert.equal(access.admin, admin);
      assert.equal(access['nueva-visita'], admin || rol === 'INSPECTOR');
      assert.equal(veTodasLasVisitas(session), overview);
    }
  });
}

test('la lista efectiva reemplaza al rol, incluso vacía, y Equipo sigue reservado', () => {
  const empty = { rol: 'ADMIN', permisos: [] };
  for (const key of PERMISOS_POR_ROL_FRONT.ADMIN) assert.equal(puede(key, empty), false);
  assert.equal(screenAccess(empty).admin, true);
  assert.equal(screenAccess(empty).audiencias, false);
  assert.equal(puede('pedirCita', { rol: 'desconocido' }), true);
  assert.equal(puede('otra', { rol: 'ADMIN' }), false);
  assert.equal(puede('pedirCita', null), false);
  assert.equal(puede('asignar'), false);
  for (const [screen, keys] of Object.entries({
    agenda: ['asignar', 'inspecciones', 'reglasAgenda', 'cancelarInspeccion', 'verTodo'],
    audiencias: ['cupos', 'observaciones', 'pedirCita', 'inspecciones', 'verTodo'],
    admin: ['administrar'], procesos: ['procesosVer']
  })) {
    for (const key of keys) {
      const session = { rol: 'INSPECTOR', permisos: [key] };
      assert.ok(screenAccess(session)[screen], key);
      assert.equal(puede('verTodo', session), key === 'verTodo');
    }
  }
});

test('Buscar separa ver todos los casos, ver la prioridad y registrar', () => {
  const cases = [{ estado: 'INICIADO', vis: ['OTRO'] }];
  const user = { rol: 'RADICADOR', permisos: ['verTodo'] };
  assert.equal(universoBuscar(cases, user, 'YO').length, 1);
  assert.equal(veTodasLasVisitas(user), false);
  assert.equal(puedeRegistrarRadicado('20261000001', [], user), false);
  const other = { rol: 'INSPECTOR', permisos: ['radicar'] };
  assert.equal(universoBuscar(cases, other, 'YO').length, 0);
  assert.equal(puedeRegistrarRadicado('20261000001', [], other), true);
  assert.equal(puedeRegistrarRadicado('20261000001', [{ RADICADO: '20261000001' }], other), false);
});

test('Agenda separa asignaciones, inspecciones y cancelación', () => {
  const row = { _idx: 2, RADICADO: '20261000001', 'ESTADO VISITA': 'PENDIENTE' };
  const inspection = { ...row, INSPECCION_DECRETADA: 'SI' };
  const assign = { rol: 'INSPECTOR', permisos: ['asignar'] };
  const inspect = { rol: 'INSPECTOR', permisos: ['inspecciones'] };
  const cancel = { rol: 'ADMIN', permisos: ['cancelarInspeccion'] };
  assert.equal(bloqueoEdicionHoja(row, assign), '');
  assert.ok(bloqueoEdicionHoja(inspection, assign));
  assert.ok(planGuardadoHoja(row, {}, [row], inspect).bloqueo);
  assert.equal(bloqueoEdicionHoja(inspection, inspect), '');
  assert.ok(bloqueoEdicionHoja(inspection, cancel));
  assert.equal(inspeccionDelCaso([row], cancel).puede, false);
});

// Ejecutar los dos scripts reales con almacenamiento y red en memoria.
function client() {
  const store = new Map();
  const storage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key)
  };
  const events = new EventTarget();
  const ctx = vm.createContext({
    CU_WEBHOOK_URL: 'local', localStorage: storage, sessionStorage: storage,
    navigator: { onLine: true }, TextEncoder, crypto: require('node:crypto').webcrypto,
    CustomEvent: Event, addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events)
  });
  ctx.window = ctx;
  for (const file of ['api.js', 'utils.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), ctx);
  }
  return ctx;
}
const tick = () => new Promise(resolve => setImmediate(resolve));

test('iniciar una ajena es directo y continuar requiere editarAjenas', () => {
  const c = client();
  const row = { 'VISITADOR(ES)': 'OTRO', 'ESTADO VISITA': 'ASIGNADO' };
  const started = { ...row, 'ESTADO VISITA': 'INICIADO' };
  const save = (rol, permisos) => c.SESSION_V6.guardar({ usuario: 'YO', hash: 'h', rol, permisos });
  save('INSPECTOR', ['asignar']);
  assert.equal(c.puedeDiligenciar(row), true);
  assert.equal(c.puedeDiligenciar(started), false);
  save('ADMIN', ['editarAjenas']);
  assert.equal(c.puedeDiligenciar(row), true);
  assert.equal(c.puedeDiligenciar(started), true);
  save('ADMIN', []);
  assert.equal(c.puedeDiligenciar({ ...started, 'VISITADOR(ES)': 'YO' }), true);
  for (const role of ['SUPERVISOR', 'RADICADOR']) {
    save(role, ['asignar', 'editarAjenas']);
    assert.equal(c.puedeDiligenciar({}), false);
    assert.equal(c.puedeDiligenciar(started), false);
  }
});

test('login, primera carga y reconexión actualizan solo los cambios sin renovar la sesión', async () => {
  const c = client();
  const session = c.SESSION_V6;
  const calls = [];
  let data = { ok: true, usuario: 'YO', rol: 'ADMIN', permisos: [], recibeVisitas: true, inspeccionesLugar: false };
  c.gasPost = async body => { calls.push(body.accion); return data; };
  session.guardar(await c.login('YO', 'prueba'));
  assert.equal(c.puede('administrar'), false);
  assert.equal(session.leer().recibeVisitas, true);
  const expiry = String(Date.now() + 60000);
  c.localStorage.setItem('cu_sesion_expira', expiry);
  let changes = 0;
  c.addEventListener('cu-permisos-actualizados', () => changes++);
  const stop = c.watchPermissions();
  await tick();
  assert.deepEqual(calls, ['login']);
  assert.ok(vm.runInContext('_ACCIONES_SOLO_LECTURA.misPermisos', c));
  vm.runInContext('_resolverPrimeraCarga()', c);
  await tick();
  assert.deepEqual(calls, ['login', 'misPermisos']);
  assert.equal(changes, 0);
  data = { ok: true, rol: 'INSPECTOR', permisos: ['radicar'], recibeVisitas: false, inspeccionesLugar: true };
  c.dispatchEvent(new Event('online'));
  await tick();
  assert.equal(changes, 1);
  assert.equal(c.puede('radicar'), true);
  assert.equal(session.leer().rol, 'INSPECTOR');
  assert.equal(session.leer().recibeVisitas, false);
  assert.equal(session.leer().inspeccionesLugar, true);
  assert.equal(c.localStorage.getItem('cu_sesion_expira'), expiry);
  c.gasPost = async () => { throw Error('sin conexión'); };
  c.dispatchEvent(new Event('online'));
  await tick();
  assert.equal(changes, 1);
  assert.equal(c.puede('radicar'), true);
  stop();
  session.borrar();
  assert.equal(c.localStorage.getItem('cu_permissions'), null);
  assert.equal(c.puede('radicar'), false);
});

test('una respuesta tardía no modifica a quien entra después', async () => {
  const c = client();
  const session = c.SESSION_V6;
  session.guardar({ usuario: 'UNO', rol: 'SUPERVISOR', hash: 'h1' });
  assert.equal(c.puede('exportar'), true);
  let resolve;
  c.gasPost = () => new Promise(done => { resolve = done; });
  const stop = c.watchPermissions();
  vm.runInContext('_resolverPrimeraCarga()', c);
  await tick();
  session.guardar({ usuario: 'DOS', rol: 'INSPECTOR', hash: 'h2' });
  resolve({ rol: 'ADMIN', permisos: ['administrar'] });
  await tick();
  assert.equal(c.puede('administrar'), false);
  assert.equal(session.leer().rol, 'INSPECTOR');
  stop();
});

test('Procesos en consulta no envía escrituras ni impide el número de orden de campo', async () => {
  const c = client();
  const calls = [];
  c.gasPost = async body => calls.push(body.accion);
  c.SESSION_V6.guardar({ usuario: 'YO', rol: 'INSPECTOR', hash: 'h', permisos: ['procesosVer'] });
  await c.listarProcesos();
  const actions = ['abrirProceso', 'guardarActuaciones', 'pedirNumeroSuelto', 'moverCarpeta'];
  for (const action of actions) await assert.rejects(c[action]({}), /Sin permiso/);
  await c.pedirOrdenVisita({});
  assert.deepEqual(calls, ['listarProcesos', 'pedirOrdenVisita']);
  c.SESSION_V6.guardar({ usuario: 'YO', rol: 'SUPERVISOR', hash: 'h' });
  for (const action of actions) await c[action]({});
  assert.deepEqual(calls.slice(2), actions);
});

test('carpetas: quien lleva el archivo ve Procesos sin gestionarlos; gestionar lo incluye', () => {
  const archivo = { rol: 'RADICADOR', permisos: ['verTodo', 'radicar', 'procesosVer', 'carpetas'] };
  assert.equal(screenAccess(archivo).procesos, true);
  assert.equal(puede('carpetas', archivo), true);
  assert.equal(puede('procesosGestionar', archivo), false);
  // Sesión guardada antes de este permiso, y sesión sin lista de permisos.
  assert.equal(puede('carpetas', { rol: 'SUPERVISOR', permisos: ['procesosVer', 'procesosGestionar'] }), true);
  assert.equal(puede('carpetas', { rol: 'SUPERVISOR' }), true);
  assert.equal(puede('carpetas', { rol: 'SUPERVISOR', permisos: ['procesosVer'] }), false);
  assert.equal(puede('carpetas', { rol: 'INSPECTOR' }), false);
});

test('radicador con permisos agregados: la pantalla que abre es la que el servidor le llena', () => {
  const s = (...p) => ({ rol: 'RADICADOR', permisos: ['verTodo', 'radicar', ...p] });
  const a = (...p) => { const x = screenAccess(s(...p)); return [x.audiencias, x.fullHearings, x.agenda]; };
  assert.deepEqual(a(), [false, false, false]);
  assert.deepEqual(a('pedirCita'), [true, false, false]);
  assert.deepEqual(a('cupos'), [true, true, false]);
  assert.deepEqual(a('observaciones'), [true, true, false]);
  assert.deepEqual(a('inspecciones'), [true, true, true]);
  assert.equal(screenAccess(s('cupos')).tablero, false, 'sigue sin Tablero ni prioridad');
});
