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
// `equipo`: otra pestaña del mismo equipo (misma sesión guardada y misma cola).
function montar(servidor, equipo) {
  const enviados = [], cierres = [], db = equipo ? equipo.db : baseLocal(), datos = equipo ? equipo.datos : almacen();
  const responder = async (u, o) => { const b = JSON.parse(o.body); enviados.push(b); const r = await servidor(b); return { ok: true, json: async () => r, text: async () => JSON.stringify(r) }; };
  const c = vm.createContext({ CU_WEBHOOK_URL: 'x', console: callado, indexedDB: db, localStorage: datos, sessionStorage: almacen(), structuredClone,
    navigator: { onLine: true }, addEventListener() {}, removeEventListener() {}, setInterval() {}, clearTimeout, AbortController, TextEncoder, crypto: require('node:crypto').webcrypto,
    // Solo se sueltan los plazos largos: si se sueltan todos, Node 22 (GitHub) termina antes que la prueba.
    setTimeout: (f, ms) => { const t = setTimeout(f, ms >= 8000 ? 9000 : ms === 900 ? 30 : 0); return ms >= 8000 ? t.unref() : t; }, CustomEvent: class { constructor(t) { this.type = t; } },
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
// Espera a que algo ocurra (p. ej. que salga la petición). Con un tiempo fijo fallaba si el equipo estaba cargado.
const hasta = async ya => { for (let i = 0; i < 600 && !ya(); i++) await un(5); assert.ok(ya(), 'no ocurrió en 3 s'); };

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
  m.entra('Ana ', 'nueva'); await hasta(() => !m.db.filas().length);
  assert.equal(m.db.filas().length, 0); assert.deepEqual([m.enviados.at(-1).sesionHash, m.enviados.at(-1).requestId], ['nueva', 'R-vieja']);
});

test('pestaña: lo propio sale con la sesión abierta; lo de otra persona espera sin usar la llave ajena', async () => {
  const m = montar(b => ({ LUIS: 'L2', ANA: 'A2' })[b.sesionUsuario] === b.sesionHash ? { ok: true } : NO);
  await m.c.offlineEnqueue(foto('ANA', 'A1')); await m.c.offlineEnqueue(foto('LUIS', 'L1'));
  m.entra('LUIS', 'L2'); await hasta(() => m.db.filas().length === 1); for (let i = 0; i < 6; i++) await m.c.offlineFlush();
  assert.deepEqual(m.db.filas().map(f => [f.body.sesionUsuario, f.body.sesionHash, f.intentos]), [['ANA', 'A1', 0]]);
  assert.ok(m.enviados.every(b => b.sesionUsuario !== 'ANA' || b.sesionHash === 'A1')); assert.equal(m.enviados.filter(b => b.sesionUsuario === 'ANA').length, 1);
  assert.equal(m.cierres.length, 0, 'el rechazo a Ana no saca a Luis');
  m.entra('ANA', 'A2'); await hasta(() => !m.db.filas().length);
});

test('un error de verdad sí cuenta; al entrar vuelven los detenidos por la sesión, no los demás', async () => {
  const m = montar(() => ({ ok: false, error: 'Otra persona guardó cambios' }));
  await m.c.offlineEnqueue(foto('ANA', 'A1')); m.entra('ANA', 'A2'); await hasta(() => m.db.filas()[0].intentos === 1);
  for (let i = 0; i < 6; i++) await m.c.offlineFlush();
  assert.equal(m.db.filas()[0].intentos, 5);
  await m.c.offlineEnqueue(foto('ANA', 'A1', { intentos: 5, ultimoError: NO.error }));
  m.c.navigator.onLine = false; m.entra('ANA', 'A3'); await hasta(() => m.db.filas()[1].intentos === 0);
  assert.deepEqual(m.db.filas().map(f => [f.intentos, f.ultimoError]), [[5, 'Otra persona guardó cambios'], [0, '']]);
});

test('entrar mientras el SW espera respuesta: la llave nueva no se pierde', async () => {
  let suelta; const m = montar(() => new Promise(r => { suelta = r; }));
  await m.c.offlineEnqueue(foto('ANA', 'A1')); m.c.navigator.onLine = false;
  const p = m.sw._swFlushCola(); await hasta(() => suelta);
  m.entra('ANA', 'A2'); await hasta(() => m.db.filas()[0].body.sesionHash === 'A2'); suelta({ ok: false, error: 'La visita cambió' }); await p;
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
  m.entra('ANA', 'A1'); const p = m.c.gasGet({ accion: 'misPermisos' }).catch(e => e); await hasta(() => suelta);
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
  m.entra('ANA', 'A1'); const p = m.c.cambiarMiPin('5062', '4826'); await hasta(() => suelta);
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
  const p = m.sw._swFlushCola(); await hasta(() => suelta); m.entra('ANA', 'A2'); await hasta(() => !JSON.stringify(m.db.filas()).includes('"A1"')); suelta(NO); await p;
  assert.ok(!JSON.stringify(m.db.filas()).includes('"A1"')); assert.equal(m.db.filas()[0].intentos, 0);
});

// Ana tiene la app abierta y en otra pestaña entra Luis.
async function dosPestanas(servidor, cambiandoPin) {
  const a = montar(servidor || (() => ({ ok: true }))); a.entra('ANA', 'A1'); assert.equal(a.c.SESSION_V6.leer().usuario, 'ANA');
  if (cambiandoPin) { a.cambio = a.c.cambiarMiPin('5062', '4826'); await hasta(() => a.enviados.some(b => b.accion === 'cambiarMiPin')); }
  const l = montar(() => ({ ok: true }), a); assert.equal(l.c.SESSION_V6.leer().usuario, 'ANA', 'una pestaña nueva abre con la sesión que hay');
  l.entra('LUIS', 'L1'); await un(40);
  return { a, l };
}

test('dos pestañas: lo de Ana no sale con la sesión de Luis; queda en la cola a su nombre y sale cuando vuelve', async () => {
  const { a, l } = await dosPestanas();
  assert.ok(a.c.entroOtraPersona()); assert.ok(!l.c.entroOtraPersona()); assert.equal(a.c.SESSION_V6.leer(), null);
  const antes = a.enviados.length;
  await assert.rejects(a.c.gasPost({ accion: 'asignarRadicado', fila: 2 }), /Escribe tu PIN/); await assert.rejects(a.c.gasGet({ accion: 'misPermisos' }));
  assert.ok((await a.c.guardarVisita({ valores: ['x'], clientId: 'c1' })).encolado); assert.ok((await a.c.subirFotoConDescripcion('carpeta', 'AAA', 'image/jpeg', 'd', 'n.jpg')).encolado);
  assert.deepEqual(a.db.filas().map(f => [f.body.sesionUsuario, f.body.sesionHash]), [['ANA', ''], ['ANA', '']]);
  await l.c.offlineFlush(); await a.c.offlineFlush(); await a.sw._swFlushCola(); assert.equal(a.enviados.length, antes); assert.equal(l.enviados.filter(b => b.sesionUsuario === 'ANA').length, 0);
  await l.c.gasPost({ accion: 'asignarRadicado', fila: 3 }); assert.deepEqual([l.enviados.at(-1).sesionUsuario, l.enviados.at(-1).sesionHash], ['LUIS', 'L1']);
  const e = montar(() => ({ ok: true })); await e.c.offlineEnqueue(foto('ANA', '')); await e.c.offlineFlush(); assert.equal(e.enviados.length, 0, 'en la entrada tampoco: contaría como PIN fallido');
  await un(60); assert.equal(l.c.SESSION_V6.leer().usuario, 'LUIS'); assert.equal(a.cierres.length, 0);
  a.entra('ANA', 'A2'); await hasta(() => !a.db.filas().length); assert.ok(a.enviados.slice(antes).every(b => b.sesionUsuario === 'ANA' && b.sesionHash === 'A2'));
});

test('dos pestañas: la de Ana, al salir o cambiar el PIN, no toca la sesión, los borradores ni las citas de Luis', async () => {
  let suelta; const { a, l } = await dosPestanas(() => new Promise(r => { suelta = r; }), true);
  suelta({ ok: true, llave: 'A2' }); await a.cambio;
  l.datos.setItem('cu_draft_v1_7', JSON.stringify({ _pendiente: false })); l.datos.setItem('cu_citas_pendientes_v1', '["Luis"]'); l.datos.setItem('cu_audiencias_v1_X', '{}');
  assert.equal(a.c.claveDePersona('cu_draft_v1_7'), 'cu_aparte_v1|ANA|cu_draft_v1_7'); assert.equal(l.c.claveDePersona('cu_draft_v1_7'), 'cu_draft_v1_7');
  a.datos.setItem(a.c.claveDePersona('cu_draft_v1_9'), 'de Ana');
  a.c.cerrarBorradores('ANA'); a.c.SESSION_V6.borrar();
  assert.deepEqual(['cu_usuario', 'cu_hash', 'cu_draft_v1_7', 'cu_citas_pendientes_v1', 'cu_audiencias_v1_X'].map(k => l.datos.getItem(k)), ['LUIS', 'L1', '{"_pendiente":false}', '["Luis"]', '{}']);
  assert.equal(l.c.SESSION_V6.leer().usuario, 'LUIS');
  const n = a.enviados.length; await assert.rejects(a.c.gasPost({ accion: 'asignarRadicado', fila: 2 })); assert.equal(a.enviados.length, n, 'después de salir no se usa la llave de nadie');
  a.entra('ANA', 'A3'); assert.equal(a.datos.getItem('cu_draft_v1_9'), 'de Ana'); assert.equal(a.datos.getItem('cu_draft_v1_7'), null);
  assert.ok(l.c.entroOtraPersona(), 'ahora la que cede es la de Luis');
});

test('dos pestañas: la de Ana no usa la llave de Luis, no escribe en su copia y no le muestra lo suyo', async () => {
  const { a } = await dosPestanas(), ve = t => vm.runInContext(t, a.c);
  ve('var abiertas = 0; _snapDb = async () => { abiertas++; throw new Error("x"); }');
  await ve('_snapGuardar("bd_visitas", {})'); assert.equal(a.c.abiertas, 0);
  a.c.SESSION_V6.borrar();
  assert.equal(JSON.stringify(ve('_conCredencialesCola({})')), '{"sesionUsuario":"ANA","sesionHash":""}');
  assert.ok(a.c.cambiaDePersona('LUIS')); assert.ok(!a.c.cambiaDePersona('ANA')); a.entra('LUIS', 'L2');
  await ve('_snapGuardar("bd_visitas", {})'); assert.ok(a.c.abiertas > 0);
});

test('cerrar sesión en una pestaña con otra guardando: queda a su nombre; la misma persona en dos pestañas sigue igual', async () => {
  const a = montar(() => NO); a.entra('ANA', 'A1'); a.c.SESSION_V6.leer();
  const b = montar(() => ({ ok: true }), a); b.c.SESSION_V6.leer(); b.entra('ANA', 'A2');
  assert.ok(!a.c.entroOtraPersona()); assert.equal(a.c.SESSION_V6.leer().hash, 'A2');
  b.c.SESSION_V6.borrar(); assert.equal(a.c.SESSION_V6.leer(), null);
  assert.ok((await a.c.guardarVisita({ valores: ['x'], clientId: 'c1' })).encolado); assert.equal(a.db.filas()[0].body.sesionUsuario, 'ANA');
});

test('entrar otra persona en la misma pestaña espera lo que se está guardando', async () => {
  let suelta; const m = montar(b => b.accion === 'actualizar' ? new Promise(r => { suelta = r; }) : { ok: true }); m.entra('ANA', 'A1');
  const g = m.c.guardarVisita({ valores: ['x'], fila: 3 }); await hasta(() => suelta);
  let listo = false; const p = m.c.esperarEnvios().then(() => { listo = true; }); await un(60); assert.ok(!listo);
  suelta({ ok: true }); await g; await p; assert.ok(listo); assert.equal(m.enviados.find(b => b.accion === 'actualizar').sesionUsuario, 'ANA');
  // Hasta recargar, lo que siga corriendo (una foto que se estaba comprimiendo) es de Ana.
  let lote; const q = m.c.contarEnvio(new Promise(r => { lote = r; })); listo = false; const e = m.c.esperarEnvios().then(() => { listo = true; }); await un(40); assert.ok(!listo); lote(); await q; await e;
  m.c.SESSION_V6.guardarYCeder({ usuario: 'LUIS', cargo: 'x', rol: 'INSPECTOR', permisos: [], hash: 'L1' });
  assert.ok((await m.c.subirFotoConDescripcion('carpeta', 'AAA', 'image/jpeg', 'd', 'n.jpg')).encolado); assert.deepEqual(m.db.filas().map(f => [f.body.sesionUsuario, f.body.sesionHash]), [['ANA', '']]);
  await m.c.registrarLog('LUIS', 'Login V6', { sesionUsuario: 'LUIS', sesionHash: 'L1' }); assert.deepEqual([m.enviados.at(-1).accion, m.enviados.at(-1).sesionUsuario], ['log', 'LUIS']);
  assert.match(leer('nueva-visita.jsx'), /contarEnvio\(subirTodos\(\)\)/); assert.match(leer('nueva-visita.jsx'), /while \(\(montadoRef\.current \|\| !SESSION_V6\.leer\(\)\)/);
  const l = leer('login.jsx'); assert.ok(l.indexOf('await esperarEnvios()') > 0 && l.indexOf('await esperarEnvios()') < l.indexOf('SESSION_V6.guardarYCeder(usuario)')); assert.match(l, /location\.reload\(\)/);
});

test('al volver, entre el borrador apartado y uno más nuevo queda el más nuevo', () => {
  const m = montar(() => ({ ok: true })), pone = (k, ts) => m.datos.setItem(k, JSON.stringify({ _ts: ts })); m.entra('ANA', 'A1');
  pone('cu_aparte_v1|ANA|cu_draft_v1_1', 5); pone('cu_draft_v1_1', 9); pone('cu_aparte_v1|ANA|cu_draft_v1_2', 9); pone('cu_draft_v1_2', 5);
  m.entra('ANA', 'A2'); assert.deepEqual([1, 2].map(i => JSON.parse(m.datos.getItem('cu_draft_v1_' + i))._ts), [9, 9]); assert.ok(!Object.keys(m.datos).some(k => /aparte/.test(k)));
});

test('dos pestañas: las pantallas usan lo de su persona', () => {
  assert.doesNotMatch(leer('nueva-visita.jsx'), /localStorage\.\w+\((_draftKey|_prevDraftKeyRef)/);
  assert.match(leer('app.jsx'), /addEventListener\('storage', mirar\)/);
  const f = /function _claveDePersona\(clave\) \{[\s\S]*?\n\}/.exec(leer('informe/index.html'))[0] + /function _claveEditor\(\) \{[\s\S]*?\n\}/.exec(leer('informe/editor.js'))[0], ls = almacen();
  assert.doesNotMatch(leer('informe/index.html') + leer('informe/editor.js'), /return 'fggo43_(datos|borrador|editor|pedido)/);
  assert.match(leer('informe/editor.js'), /tipo: 'informe-obs', de: SESION_USUARIO/); assert.match(leer('nueva-visita.jsx'), /m\.de && !envioEsMio\(m\.de\)/);
  assert.match(leer('informe-modal.jsx'), /if \(!SESSION_V6\.leer\(\)\)/); assert.match(leer('informe-modal.jsx'), /de: senaPersona\(/);
  const { senaPersona } = require('../utils.js'); assert.equal(senaPersona('ana '), senaPersona('ANA')); assert.notEqual(senaPersona('ANA'), senaPersona('LUIS')); assert.doesNotMatch(senaPersona('ANA PEREZ'), /ana/i);
  const abre = (quien, de) => { const t = /var SESION_USUARIO = ''[\s\S]*?\n\}\)\(\);/.exec(leer('informe/index.html'))[0], d = almacen(), va = []; d.setItem('cu_usuario', quien); d.setItem('cu_hash', 'H');
    const x = vm.createContext({ localStorage: d, sessionStorage: almacen(), senaPersona, location: { replace: u => va.push(u) }, _SESION_QS: new URLSearchParams(de ? { de } : {}), history: { replaceState() {} }, URL });
    try { vm.runInContext(t, x); } catch (e) { /* se detiene ahí */ } return [x.SESION_USUARIO, va.length]; };
  assert.deepEqual([abre('ANA', senaPersona('ANA')), abre('LUIS', senaPersona('ANA')), abre('LUIS', '')], [['ANA', 0], ['', 1], ['LUIS', 0]]);
  const c = vm.createContext({ localStorage: ls, V6_CTX: { fila: 5 }, SESION_USUARIO: 'ANA' }); vm.runInContext(f, c);
  ls.setItem('cu_datos_de', 'ANA'); assert.equal(c._claveEditor(), 'fggo43_editor_5');
  ls.setItem('cu_datos_de', 'LUIS'); assert.equal(c._claveEditor(), 'cu_aparte_v1|ANA|fggo43_editor_5');
});

test('«Cerrar sesiones» en Equipo, el informe con la llave vigente y la copia sin credencial', () => {
  assert.match(leer('admin.jsx'), /await cerrarSesiones\(u\.fila, u\.nombre\)/);
  assert.match(leer('app.jsx'), /addEventListener\('cu-sesion-cerrada'/); assert.match(leer('app.jsx'), /sesionHash: undefined/);
  assert.match(leer('informe/index.html'), /SESION_HASH = llave/);
  assert.doesNotMatch(leer('api.js'), /usuario: s\.usuario, hash: s\.hash \}/);
});

test('orden de oficio: el reintento repite el pedido del formulario y otro oficio no hereda el que quedó sin respuesta', async () => {
  const ids = [];
  const m = montar(b => { if (b.accion === 'pedirOrdenVisita') ids.push(b.requestId); throw new TypeError('Failed to fetch'); });
  m.entra('ANA', 'A1');
  const pedir = f => assert.rejects(m.c.pedirOrdenVisita({ oficio: true, formulario: f, requestId: 'oficio-' + f }));
  await pedir('F1'); await pedir('F2'); await pedir('F1');
  assert.deepEqual([...new Set(ids)], ['oficio-F1', 'oficio-F2']);
  assert.equal(ids[ids.length - 1], 'oficio-F1');
});
