'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { senaPersona } = require('../utils.js');
const { colaGuardadoVisita } = require('../utils.js');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n');
function section(source, from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  if (start < 0 || end < 0) throw new Error('No se pudo cargar ' + from);
  return source.slice(start, end);
}
const endpoint = 'https://ejemplo.test/exec';
const quiet = { log() {}, warn() {}, error() {} };
const response = data => ({ ok: true, json: async () => data, text: async () => JSON.stringify(data) });
function storage() {
  const data = new Map();
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
}

// IndexedDB en memoria. Cada transacción trabaja sobre una copia y puede
// abortar por cuota después del éxito de las solicitudes individuales.
function database() {
  let rows = new Map(), next = 0;
  const db = {
    objectStoreNames: { contains: name => name === 'queue' },
    transaction(name, mode) {
      const tx = { objectStore: () => store, abort() { tx.error = new Error('Abort'); } };
      const pending = [];
      function request(run) {
        const req = {};
        pending.push(() => { req.result = run(); req.onsuccess?.(); });
        return req;
      }
      let copy;
      const store = {
        transaction: tx,
        getAll: () => request(() => [...copy.values()]),
        getKey: id => request(() => copy.has(id) ? id : undefined),
        add: item => request(() => {
          const id = ++next;
          copy.set(id, structuredClone({ ...item, id }));
          return id;
        }),
        delete: id => request(() => copy.delete(id)),
        put: item => request(() => copy.set(item.id, structuredClone(item))),
      };
      setImmediate(() => {
        copy = structuredClone(rows);
        for (const run of pending) if (!tx.error) run();
        if (mode === 'readwrite' && db.full) tx.error = new Error('QuotaExceededError');
        if (tx.error) return tx.onabort?.();
        if (mode === 'readwrite') rows = copy;
        tx.oncomplete?.();
      });
      return tx;
    },
    open() {
      const req = { result: db };
      queueMicrotask(() => req.onsuccess());
      return req;
    },
  };
  return db;
}

function client() {
  const serviceWorker = { addEventListener(type, fn) { this[type] = fn; } };
  const c = vm.createContext({
    CU_WEBHOOK_URL: endpoint, console: quiet, indexedDB: database(), localStorage: storage(),
    navigator: { onLine: false, serviceWorker }, addEventListener() {}, setInterval() {},
    setTimeout, clearTimeout, AbortController, fetch: async () => { throw new Error('Sin red'); },
  });
  c.window = c;
  vm.runInContext(read('api.js'), c);
  vm.runInContext(read('offline-queue.js'), c);
  c.SESSION_V6.leer = () => ({ usuario: 'Ana', hash: 'clave-prueba' });
  return c;
}

function worker(c, fetch) {
  const messages = [];
  const tab = { postMessage(data) {
    messages.push(structuredClone(data));
    c.navigator.serviceWorker.message({ data });
  } };
  const self = { addEventListener() {}, clients: { matchAll: async () => [tab] } };
  const sw = vm.createContext({ self, fetch, indexedDB: c.indexedDB, CU_WEBHOOK_URL: endpoint, console: quiet });
  vm.runInContext(read('sw.js'), sw);
  return { flush: sw._swFlushCola, messages };
}

function checkPost(url, options, hash) {
  assert.equal(url, endpoint);
  assert.equal(options.method, 'POST');
  assert.equal(options.headers['Content-Type'], 'text/plain;charset=UTF-8');
  const body = JSON.parse(options.body);
  assert.equal(body.sesionHash, hash);
  assert.equal(body.sesionUsuario, 'Ana');
  assert.ok(!('requestId' in body));
  return body;
}

test('gasGet conserva sesión, parámetros y respaldo sin exponer la clave en ninguna dirección', async () => {
  const c = client();
  const calls = [];
  c.fetch = async (url, options) => {
    calls.push({ url, options });
    if (calls.length === 1) throw new Error('Failed to fetch');
    return response({ ok: true });
  };
  await c.gasGet({ accion: 'leerHoja', hoja: 'BD VISITAS' });
  assert.equal(calls.length, 2);
  for (const { url, options } of calls) {
    const body = checkPost(url, options, 'clave-prueba');
    assert.equal(body.hoja, 'BD VISITAS');
    assert.equal(options.cache, 'no-store');
    assert.ok(options.signal);
  }
});

test('el informe abre enlaces cortos y largos sin sesión y descarga con la sesión local o la antigua', async () => {
  const modal = read('informe-modal.jsx'), html = read('informe/index.html'), editor = read('informe/editor.js');
  const localStorage = storage(), links = [];
  const window = { innerWidth: 400, open(url) { links.push(url); return {}; } };
  vm.runInNewContext(section(modal, 'const INFORME_PATH', 'function InformeModalHost') +
    section(modal, 'function _toQuery', 'window.InformeModalHost ='), {
    window, URLSearchParams, localStorage, SESSION_V6: { leer: () => ({ usuario: 'Ana', hash: 'clave-prueba' }) }, senaPersona,
  });
  for (const length of [1, 3000]) {
    window.abrirInformeF43({ fila: 3, radicado: 'R', texto: 'x'.repeat(length), sesionHash: 'antigua', sesionUsuario: 'Ana' });
  }
  assert.equal(links.length, 2);
  for (const link of links) assert.doesNotMatch(link, /sesionHash|sesionUsuario|clave-prueba|antigua/);

  const calls = [];
  const sessionStorage = storage();
  const legacy = new URL('https://x/cu-v5-dev/informe/index.html?fila=3&sesionUsuario=Ana&sesionHash=antigua');
  let redirect;
  vm.runInNewContext(section(html, '(function () {\n  if (!/^\\/cu-v5-dev', '</script>'), {
    location: { pathname: legacy.pathname, search: legacy.search, hash: '', replace(url) { redirect = url; } },
    URLSearchParams, sessionStorage, navigator: {}, window: { stop() {} }, setTimeout() {},
  });
  assert.doesNotMatch(redirect, /sesionHash|sesionUsuario|antigua/);
  for (const link of [redirect, legacy.href, links[1]]) {
    const location = new URL(link, 'https://x/');
    const hash = link === redirect ? 'antigua' : 'local';
    if (hash === 'local') {
      localStorage.setItem('cu_usuario', 'Ana');
      localStorage.setItem('cu_hash', hash);
    }
    const c = vm.createContext({
      window: { location }, URLSearchParams, URL, localStorage, sessionStorage, WH: endpoint, senaPersona,
      history: { replaceState(state, title, url) { location.href = url; } }, _qgis: {}, CATALOGO_HALLAZGOS: null,
      fetch: async (url, options) => { calls.push({ url, options, hash }); return response({ ok: true, values: [['A'], ['B']] }); },
    });
    vm.runInContext(section(html, 'var _INFORME_QS =', 'var BARRIO_COMUNA') +
      section(html, 'async function cargarCatalogoHallazgos', 'function onInspectorChange') +
      section(editor, 'function _postWebhook', 'function _horaCorta') +
      section(editor, 'function _restaurarQgis', 'function _subirQgis'), c);
    assert.doesNotMatch(location.href, /sesionHash|sesionUsuario|antigua/);
    if (link === links[1]) assert.equal(c._INFORME_QS.get('texto').length, 3000);
    await c.cargarCatalogoHallazgos();
    c._restaurarQgis('foto');
  }
  assert.deepEqual(calls.map(({ url, options, hash }) => checkPost(url, options, hash).accion),
    ['leerHoja', 'obtenerFotoBase64', 'leerHoja', 'obtenerFotoBase64', 'leerHoja', 'obtenerFotoBase64']);
});

test('un reemplazo abortado al confirmar conserva lo viejo y no anuncia el cambio', async () => {
  const c = client();
  const first = await c.guardarVisita({ fila: 7, valores: ['R'], referenciaDireccion: 'puente' });
  let changes = 0;
  c.offlineOnChange(() => changes++);
  c.indexedDB.full = true;
  await assert.rejects(c.guardarVisita({ fila: 7, valores: ['otro'] }), {
    message: 'No se pudo guardar en este equipo (sin espacio). No cierres la visita: libera espacio o busca señal y toca Guardar otra vez.',
  });
  assert.equal(changes, 0);
  const rows = await c.offlineListar();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, first.localId);
  assert.equal(rows[0].body.valores[0], 'R');
  c.indexedDB.full = false;
  await c.guardarVisita({ fila: '7', valores: ['nuevo'] });
  const updated = await c.offlineListar();
  assert.equal(updated.length, 1);
  assert.equal(updated[0].body.referenciaDireccion, 'puente');
  assert.equal(updated[0].body.valores[0], 'nuevo');
});

test('agregar se reemplaza solo por clientId y hereda campos sin pisar un borrado explícito', async () => {
  const c = client();
  await c.guardarVisita({ clientId: 'a', valores: ['R'], documentoVisita: 'ACTA', conclusionBase: 'antes' });
  await c.guardarVisita({ clientId: 'b', valores: ['R'] });
  const last = await c.guardarVisita({ clientId: 'a', valores: ['S'], conclusionBase: '' });
  const rows = await c.offlineListar();
  assert.equal(rows.length, 2);
  assert.equal(rows[0].body.clientId, 'b');
  assert.equal(rows[1].id, last.localId);
  assert.equal(rows[1].body.valores[0], 'S');
  assert.equal(rows[1].body.documentoVisita, 'ACTA');
  assert.equal(rows[1].body.conclusionBase, '');
});

test('dos guardados simultáneos de la visita nueva dejan una sola copia con sus campos extra', async () => {
  const c = client();
  await Promise.all([
    c.guardarVisita({ clientId: 'a', valores: ['R'], documentoVisita: 'ACTA' }),
    c.guardarVisita({ clientId: 'a', valores: ['S'], ubicacionConfirmada: 'GPS' }),
  ]);
  const rows = await c.offlineListar();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].body.valores[0], 'S');
  assert.equal(rows[0].body.documentoVisita, 'ACTA');
  assert.equal(rows[0].body.ubicacionConfirmada, 'GPS');
});

test('una cola antigua con varios envíos hereda el último valor por campo y se limpia al guardar con señal', async () => {
  const c = client();
  for (const extra of [{ documentoVisita: 'ACTA', referenciaDireccion: 'antes' }, { referenciaDireccion: 'después' }]) {
    await c.offlineEnqueue({ tipo: 'guardarVisita', created: 5, body: { accion: 'actualizar', fila: 4, sesionUsuario: 'Ana', ...extra } });
  }
  await c.guardarVisita({ fila: 4, valores: ['R'] });
  const rows = await c.offlineListar();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].body.documentoVisita, 'ACTA');
  assert.equal(rows[0].body.referenciaDireccion, 'después');
  c.navigator.onLine = true;
  c.fetch = async () => response({ ok: true, fila: 4 });
  await c.guardarVisita({ fila: 4, valores: ['R'] });
  assert.equal((await c.offlineListar()).length, 0);
});

for (const background of [false, true]) {
  test((background ? 'SW' : 'offlineFlush') + ' no revive un id reemplazado mientras se enviaba', async () => {
    const c = client();
    const old = await c.guardarVisita({ clientId: 'a', valores: ['R'] });
    c.navigator.onLine = true;
    let next;
    c.fetch = async () => {
      next = await c.offlineReemplazar({ tipo: 'guardarVisita', body: { clientId: 'a' } }, [old.localId]);
      return response({ ok: false, error: 'Rechazado' });
    };
    if (background) await worker(c, c.fetch).flush();
    else await c.offlineFlush();
    const rows = await c.offlineListar();
    assert.ok(next);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, next);
    assert.equal(rows[0].intentos, 0);
  });
}

test('el SW comunica los éxitos aunque luego se corte la red y el formulario migra el borrador sin recargarlo', async () => {
  const c = client();
  const other = await c.guardarVisita({ clientId: 'b', valores: ['otro'] });
  const own = await c.guardarVisita({ clientId: 'a', valores: ['enviado'] });
  await c.offlineEnqueue({ tipo: 'subirFoto', body: { accion: 'foto' } });
  const screen = read('nueva-visita.jsx');
  const oldKey = 'cu_draft_v1_rad_editado';
  c.localStorage.setItem(oldKey, 'anterior');
  const events = [];
  c.offlineOnItemSynced(event => { const { dueno, ...resto } = structuredClone(event); assert.ok(c.envioEsMio(dueno)); events.push(resto); });
  let refreshed;
  Object.assign(c, {
    React: { useEffect: fn => fn(), useMemo: fn => fn(), useRef: v => ({ current: v }) },
    fase: 'formulario', filaEditando: null, clientId: 'a', colaGuardadoVisita,
    setColaGuardado(value) { c.colaGuardado = value; refreshed(); },
    _idVisitaRef: {}, _radicadoFilaRef: {}, _pendingAddRef: {}, _prevDraftKeyRef: { current: oldKey },
    _restauradoRef: { current: true }, _usuarioTocoRef: { current: true }, _descartadoRef: {},
    _hayCambiosSinGuardar: () => true, dirty: true, barrioOtro: '', draftEphemeralId: 'tmp',
    d: { radicado: 'editado', direccion: 'cambio posterior' },
    setD(fn) { c.d = fn(c.d); }, setFE(value) { c.filaEditando = value; },
    setUltimoGuardadoMs() {}, setSinCopia(value) { c.sinCopia = value; },
  });
  const initial = new Promise(resolve => { refreshed = resolve; });
  vm.runInContext(section(screen, '// (6) Al reemplazar', '// (7) El informe'), c);
  await initial;
  vm.runInContext(section(screen, '// (9) Un guardado', '// (10) Casos'), c);
  const result = { ok: true, fila: 23, idVisita: 'VIS-23', ultimaModConocida: 'hoy' };
  const foreign = { ok: true, fila: 35, idVisita: 'VIS-35', ultimaModConocida: 'ayer' };
  const sw = worker(c, async (url, options) => {
    const body = JSON.parse(options.body);
    if (body.accion === 'foto') {
      // La pestaña refresca el indicador antes de recibir los resultados.
      const empty = new Promise(resolve => { refreshed = resolve; });
      c.navigator.serviceWorker.message({ data: { type: 'OFFLINE_COLA_SYNCED' } });
      await empty;
      assert.equal(c.colaGuardado.ids.length, 0);
      throw new Error('Failed to fetch');
    }
    return response(body.clientId === 'a' ? result : foreign);
  });
  await assert.rejects(sw.flush(), /Failed to fetch/);
  assert.deepEqual(events, [
    { id: other.localId, tipo: 'guardarVisita', resultado: foreign },
    { id: own.localId, tipo: 'guardarVisita', resultado: result },
  ]);
  assert.deepEqual(sw.messages.map(m => ({ type: m.type, items: m.items.map(({ dueno, ...resto }) => resto) })), [{ type: 'OFFLINE_COLA_SYNCED', items: events }]);
  assert.equal(c.filaEditando, 23);
  assert.equal(c._idVisitaRef.current, 'VIS-23');
  assert.equal(c._radicadoFilaRef.current, 'enviado');
  assert.equal(c.d.ultimaModConocida, 'hoy');
  assert.equal(c.d.radicado, 'editado');
  assert.equal(c.colaGuardado.ids.length, 0);
  c.setTimeout = fn => fn();
  vm.runInContext(section(screen, 'const _draftKey =', '// Refs para que el setInterval') +
    section(screen, '// (1) Restaurar borrador', '// (3) Autoguardado remoto'), c);
  assert.equal(c.sinCopia, false);
  const draft = JSON.parse(c.localStorage.getItem('cu_draft_v1_fila_23'));
  assert.equal(draft._d.direccion, 'cambio posterior');
  assert.equal(draft._pendiente, true);
  assert.equal(draft._radicadoFila, 'enviado');
  assert.equal(draft._baseMod, 'hoy');
  assert.equal(c.localStorage.getItem(oldKey), null);
});

test('abrir expediente y mover carpeta distinguen rechazo y pérdida de respuesta', async () => {
  const source = read('procesos.jsx');
  for (const [action, message] of [
    ['abrir', 'No sabemos si quedó'],
    ['mover', 'No sabemos si quedó'],
  ]) {
    for (const rejected of [false, true]) {
      let displayed;
      const fail = async () => {
        const error = new Error(rejected ? 'Radicado duplicado' : 'No sabemos si quedó');
        if (rejected) error.respuesta = { ok: false }; else error.incierto = true;
        throw error;
      };
      const c = vm.createContext({
        textoFallo: require('../utils.js').textoFallo, abrirProceso: fail, moverCarpeta: fail, setError(value) { displayed = value; }, setEnviando() {},
        motivo: '', enviando: false, dv: {}, sinBase: false, sinNum: false, sinTel: false, tipo: 'Proceso',
        r: '1', c: 'A', sus: '', dep: '', fa: '', otra: '', v: {}, lugar: 'Archivo', quien: 'Ana',
      });
      vm.runInContext(section(source, 'async function ' + action + '() {', '\n  return <>'), c);
      await c[action]();
      assert.equal(displayed, rejected ? (action === 'mover' ? 'No se movió: ' : '') + 'Radicado duplicado' : message);
    }
  }
});
