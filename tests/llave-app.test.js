// La llave de la sesión en la app (2026-12-29): entrada, cambio de PIN, cola de la pestaña y del
// service worker. api.js, offline-queue.js y sw.js reales, con IndexedDB, red y servidor inventados.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const leer = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const callado = { log() {}, warn() {}, error() {} };
const almacen = () => {
  const m = new Map();
  return new Proxy({ getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }, {
    ownKeys: () => [...m.keys()], getOwnPropertyDescriptor: (t, k) => m.has(k) ? { enumerable: true, configurable: true, value: m.get(k) } : undefined });
};
function baseLocal() {
  let filas = new Map(), n = 0;
  const db = { filas: () => [...filas.values()], objectStoreNames: { contains: () => true },
    transaction() {
      const tx = {}, cola = [];
      const pide = f => { const r = {}; cola.push(() => { r.result = f(); r.onsuccess?.(); }); return r; };
      const s = { transaction: tx, getAll: () => pide(() => structuredClone([...filas.values()])), getKey: id => pide(() => filas.has(id) ? id : undefined), count: () => pide(() => filas.size),
        add: it => pide(() => { const id = ++n; filas.set(id, structuredClone({ ...it, id })); return id; }),
        put: it => pide(() => { filas.set(it.id, structuredClone(it)); }), delete: id => pide(() => { filas.delete(id); }) };
      tx.objectStore = () => s;
      setImmediate(() => { for (const f of cola) f(); tx.oncomplete?.(); });
      return tx;
    },
    open() { const r = { result: db }; queueMicrotask(() => r.onsuccess()); return r; } };
  return db;
}
const NO = { ok: false, sesionVencida: true, error: 'No autorizado: sesión inválida o expirada. Inicia sesión de nuevo.' };
// `servidor(cuerpo)` → respuesta, o lanza (sin red).
function montar(servidor) {
  const enviados = [], cierres = [], db = baseLocal(), datos = almacen();
  const responder = async (u, o) => { const b = JSON.parse(o.body); enviados.push(b); const r = await servidor(b); return { ok: true, json: async () => r, text: async () => JSON.stringify(r) }; };
  const c = vm.createContext({ CU_WEBHOOK_URL: 'x', console: callado, indexedDB: db, localStorage: datos, sessionStorage: almacen(), structuredClone,
    navigator: { onLine: true }, addEventListener() {}, removeEventListener() {}, setInterval() {}, clearTimeout, AbortController, TextEncoder, crypto: require('node:crypto').webcrypto,
    setTimeout: (f, ms) => setTimeout(f, ms >= 8000 ? 9000 : ms === 900 ? 30 : 0).unref(), CustomEvent: class { constructor(t) { this.type = t; } },
    dispatchEvent: e => { if (e.type === 'cu-sesion-cerrada') cierres.push(1); }, fetch: responder });
  c.window = c;
  vm.runInContext(leer('api.js'), c); vm.runInContext(leer('offline-queue.js'), c);
  const sw = vm.createContext({ self: { addEventListener() {}, clients: { matchAll: async () => [] } }, fetch: responder, indexedDB: db, CU_WEBHOOK_URL: 'x', console: callado });
  vm.runInContext(leer('sw.js'), sw);
  const entra = (u, h) => c.SESSION_V6.guardar({ usuario: u, cargo: 'x', rol: 'INSPECTOR', permisos: [], hash: h });
  return { c, sw, db, datos, enviados, cierres, entra };
}
const foto = (u, h, extra) => Object.assign({ tipo: 'subirFoto', body: { accion: 'subirFoto', requestId: 'R-' + h, sesionUsuario: u, sesionHash: h }, descripcion: 'Foto' }, extra);
const un = ms => new Promise(r => setTimeout(r, ms));

test('al entrar se guarda la llave y nunca el PIN; con un servidor anterior, como antes', async () => {
  const m = montar(() => ({ ok: true, usuario: 'ANA', rol: 'INSPECTOR', permisos: [], llave: 'cu1.L' }));
  const pin = await m.c.hashPin('4826');
  m.c.SESSION_V6.guardar(await m.c.login('ANA', '4826'));
  assert.equal(m.datos.getItem('cu_hash'), 'cu1.L'); assert.ok(!Object.keys(m.datos).some(k => m.datos.getItem(k).includes(pin)));
  const v = montar(() => ({ ok: true, usuario: 'ANA', rol: 'INSPECTOR', permisos: [] }));
  assert.equal((await v.c.login('ANA', '4826')).hash, pin);
});

test('SW con la app cerrada: la sesión vencida no gasta intentos ni se repite; al entrar, sale', async () => {
  const m = montar(b => b.sesionHash === 'nueva' ? { ok: true } : NO);
  await m.c.offlineEnqueue(foto('ANA', 'vieja'));
  for (let i = 0; i < 7; i++) await m.sw._swFlushCola();
  assert.equal(m.enviados.length, 1); assert.equal(m.db.filas()[0].intentos, 0); assert.equal(m.db.filas()[0].ultimoError, '');
  m.entra('Ana ', 'nueva'); await un(60);
  assert.equal(m.db.filas().length, 0); assert.deepEqual([m.enviados.at(-1).sesionHash, m.enviados.at(-1).requestId], ['nueva', 'R-vieja']);
});

test('pestaña: lo propio sale con la sesión abierta; lo de otra persona espera sin usar la llave ajena', async () => {
  const m = montar(b => ({ LUIS: 'L2', ANA: 'A2' })[b.sesionUsuario] === b.sesionHash ? { ok: true } : NO);
  await m.c.offlineEnqueue(foto('ANA', 'A1')); await m.c.offlineEnqueue(foto('LUIS', 'L1'));
  m.entra('LUIS', 'L2'); await un(60); for (let i = 0; i < 6; i++) await m.c.offlineFlush();
  assert.deepEqual(m.db.filas().map(f => [f.body.sesionUsuario, f.body.sesionHash, f.intentos]), [['ANA', 'A1', 0]]);
  assert.ok(m.enviados.every(b => b.sesionUsuario !== 'ANA' || b.sesionHash === 'A1')); assert.equal(m.enviados.filter(b => b.sesionUsuario === 'ANA').length, 1);
  assert.equal(m.cierres.length, 0, 'el rechazo a Ana no saca a Luis');
  m.entra('ANA', 'A2'); await un(60); assert.equal(m.db.filas().length, 0);
});

test('un error de verdad sí cuenta; al entrar vuelven los detenidos por la sesión, no los demás', async () => {
  const m = montar(() => ({ ok: false, error: 'Otra persona guardó cambios' }));
  await m.c.offlineEnqueue(foto('ANA', 'A1')); m.entra('ANA', 'A2'); await un(60);
  for (let i = 0; i < 6; i++) await m.c.offlineFlush();
  assert.equal(m.db.filas()[0].intentos, 5);
  await m.c.offlineEnqueue(foto('ANA', 'A1', { intentos: 5, ultimoError: NO.error }));
  m.c.navigator.onLine = false; m.entra('ANA', 'A3'); await un(60);
  assert.deepEqual(m.db.filas().map(f => [f.intentos, f.ultimoError]), [[5, 'Otra persona guardó cambios'], [0, '']]);
});

test('entrar mientras el SW espera respuesta: la llave nueva no se pierde', async () => {
  let suelta; const m = montar(() => new Promise(r => { suelta = r; }));
  await m.c.offlineEnqueue(foto('ANA', 'A1')); m.c.navigator.onLine = false;
  const p = m.sw._swFlushCola(); await un(20);
  m.entra('ANA', 'A2'); await un(40); suelta({ ok: false, error: 'La visita cambió' }); await p;
  const f = m.db.filas()[0]; assert.deepEqual([f.body.sesionHash, f.intentos], ['A2', 1]);
});

test('si rechazan la sesión al guardar, el trabajo queda en la cola a su nombre y se vuelve a la entrada', async () => {
  const m = montar(() => NO); m.entra('ANA', 'A1');
  const r = await m.c.guardarVisita({ valores: ['x'], clientId: 'c1' });
  const f = await m.c.subirFotoConDescripcion('carpeta', 'AAA', 'image/jpeg', 'd', 'n.jpg');
  const o = await m.c.subirOrdenPolicia('carpeta', 3, 'AAA', 'o.pdf', '1', '2026', 'v');
  assert.ok(r.encolado && f.encolado && o.encolado); await un(60);
  const q = m.db.filas(); assert.deepEqual(q.map(x => x.body.sesionUsuario), ['ANA', 'ANA', 'ANA']); assert.ok(q[0].body.requestId && q[0].body.clientId === 'c1');
  assert.ok(m.cierres.length >= 1);
});

test('una llave anterior que llega tarde, un error del pedido o un bloqueo no sacan a nadie', async () => {
  let suelta; const m = montar(b => b.accion === 'misPermisos' ? new Promise(r => { suelta = r; }) : b.accion === 'x' ? { ok: false, error: 'Sin permiso' } : { ok: false, bloqueado: true, error: 'Demasiados intentos fallidos.' });
  m.entra('ANA', 'A1'); const p = m.c.gasGet({ accion: 'misPermisos' }).catch(e => e); await un(20);
  m.entra('ANA', 'A2'); suelta(NO); await p;
  await m.c.gasPost({ accion: 'x' }).catch(() => {}); await m.c.gasPost({ accion: 'y' }).catch(() => {});
  await un(60); assert.equal(m.cierres.length, 0);
});

test('cambiar el PIN: guarda la llave nueva, también si se pierde la respuesta; si no quedó, lo dice', async () => {
  let pin = '4826', llave = 'A1', modo = 'bien'; let H;
  const m = montar(async b => {
    if (b.accion === 'login') return b.hash === await H(pin) ? { ok: true, usuario: 'ANA', permisos: [], llave } : { ok: false, error: 'Credenciales inválidas' };
    if (b.sesionHash !== llave) return NO;
    if (b.accion !== 'cambiarMiPin') return { ok: true, estado: 'sinLlegar' };
    if (modo === 'noLlega') throw new TypeError('Failed to fetch');
    pin = '5062'; llave = 'A' + (Number(llave.slice(1)) + 1);
    if (modo === 'pierde') throw new TypeError('Failed to fetch');
    return { ok: true, llave };
  });
  H = m.c.hashPin; m.entra('ANA', 'A1');
  await m.c.cambiarMiPin('5062', '4826'); assert.equal(m.datos.getItem('cu_hash'), 'A2');
  modo = 'pierde'; await m.c.cambiarMiPin('5062', '5062'); assert.equal(m.datos.getItem('cu_hash'), 'A3');
  modo = 'noLlega'; await assert.rejects(m.c.cambiarMiPin('7391', '5062')); assert.equal(m.datos.getItem('cu_hash'), 'A3');
  await un(60); assert.equal(m.cierres.length, 0); assert.equal(m.datos.getItem('cu_cambiando_pin'), null);
});

test('cambio de PIN: no deja huella del PIN y no toca la sesión de quien entró después', async () => {
  let suelta; const m = montar(b => { if (b.accion === 'cambiarMiPin' && !suelta) return new Promise(r => { suelta = r; }); throw new TypeError('Failed to fetch'); });
  m.entra('ANA', 'A1'); const p = m.c.cambiarMiPin('5062', '4826'); await un(20);
  m.entra('LUIS', 'L1'); suelta({ ok: true, llave: 'A2' }); await p; assert.equal(m.datos.getItem('cu_hash'), 'L1');
  await assert.rejects(m.c.cambiarMiPin('7391', '5062')); assert.equal(m.c.sessionStorage.getItem('cu_pedidos_inciertos_v1'), null);
});

test('servidor anterior: rechaza la llave sin marca y también se vuelve a la entrada; el rechazo a otro con la misma clave no', async () => {
  const m = montar(() => ({ ok: false, error: NO.error })); m.entra('ANA', 'A1');
  await m.c.gasGet({ accion: 'misPermisos', sesionUsuario: 'LUIS' }).catch(() => {}); await un(60); assert.equal(m.cierres.length, 0);
  await m.c.gasGet({ accion: 'misPermisos' }).catch(() => {}); await un(60); assert.equal(m.cierres.length, 1);
});

test('SW: un bloqueo pide otro intento; un rechazo que llega tarde no guarda la llave vieja', async () => {
  const b = montar(() => ({ ok: false, bloqueado: true, error: 'Demasiados intentos fallidos.' }));
  await b.c.offlineEnqueue(foto('ANA', 'A1')); await assert.rejects(b.sw._swFlushCola()); assert.equal(b.db.filas()[0].intentos, 0);
  let suelta; const m = montar(() => new Promise(r => { suelta = r; }));
  await m.c.offlineEnqueue(foto('ANA', 'A1', { intentos: 5, ultimoError: 'Elige tu PIN para continuar.' })); await m.c.offlineEnqueue(foto('ANA', 'A1')); m.c.navigator.onLine = false;
  const p = m.sw._swFlushCola(); await un(20); m.entra('ANA', 'A2'); await un(40); suelta(NO); await p;
  assert.ok(!JSON.stringify(m.db.filas()).includes('"A1"')); assert.equal(m.db.filas()[0].intentos, 0);
});

test('«Cerrar sesiones» en Equipo, el informe con la llave vigente y la copia sin credencial', () => {
  assert.match(leer('admin.jsx'), /await cerrarSesiones\(u\.fila, u\.nombre\)/);
  assert.match(leer('app.jsx'), /addEventListener\('cu-sesion-cerrada'/); assert.match(leer('app.jsx'), /sesionHash: undefined/);
  assert.match(leer('informe/index.html'), /SESION_HASH = llave/);
  assert.doesNotMatch(leer('api.js'), /usuario: s\.usuario, hash: s\.hash \}/);
});
