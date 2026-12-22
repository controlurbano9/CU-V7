'use strict';
// La copia de Procesos en el equipo: el servidor dice «sin cambios» y se usa la guardada;
// es de quien la leyó y se va al cerrar sesión.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function api() {
  const kv = {}, pedidos = [];
  let quien = 'ANA';
  const c = {
    console: { warn() {}, log() {}, error() {} }, setTimeout, clearTimeout, Promise, URL,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {}, length: 0, key: () => null },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    crypto: require('node:crypto').webcrypto, TextEncoder,
    addEventListener() {}, dispatchEvent() {},
  };
  c.window = c; c.self = c;
  vm.createContext(c);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'api.js'), 'utf8'), c, { filename: 'api.js' });
  let hoja = { firma: 'f1', procesos: [{ ID: 'a' }] };
  c.puede = () => true;
  c._t = {
    leer: async k => (kv[k] ? JSON.parse(kv[k]) : null), guardar: async (k, v) => { kv[k] = JSON.stringify(v); },
    borrar: async k => { delete kv[k]; }, sesion: () => (quien ? { usuario: quien } : null),
    post: async p => { pedidos.push(p); return p.firma === hoja.firma ? { ok: true, sinCambios: true, firma: p.firma } : Object.assign({ ok: true }, hoja); },
  };
  vm.runInContext(`_snapOperar = async (modo, fn) => { let r; fn({ get: k => { r = _t.leer(k); }, put: (v, k) => { r = _t.guardar(k, v); }, delete: k => { r = _t.borrar(k); } }); return r; };
    SESSION.leer = () => _t.sesion(); gasPost = p => _t.post(p);`, c);
  return { c, kv, pedidos, hoja: h => { hoja = h; }, usuario: u => { quien = u; }, olvidar: () => vm.runInContext('_olvidarVisitasLocales()', c) };
}

test('la segunda lectura manda la firma y usa la copia; si cambió, llega la hoja nueva', async () => {
  const x = api();
  await x.c.listarProcesos();
  assert.equal(x.pedidos[0].firma, undefined);
  const r = await x.c.listarProcesos({});
  assert.equal(x.pedidos[1].firma, 'f1');
  assert.equal(r.procesos[0].ID, 'a');
  x.hoja({ firma: 'f2', procesos: [{ ID: 'a' }, { ID: 'b' }] });
  assert.equal((await x.c.listarProcesos({})).procesos.length, 2);
  assert.equal((await x.c.copiaProcesos()).r.firma, 'f2');
});

test('la copia es de quien la leyó y no sobrevive al cierre de sesión', async () => {
  const x = api();
  await x.c.listarProcesos();
  x.usuario('LUIS');
  assert.equal(await x.c.copiaProcesos(), null);
  x.usuario('ANA');
  assert.ok(await x.c.copiaProcesos());
  x.olvidar();
  await new Promise(r => setTimeout(r, 5));
  assert.equal(await x.c.copiaProcesos(), null);
});

test('dos pantallas a la vez comparten una sola descarga; tras un cambio se pide otra', async () => {
  const x = api();
  const [a, b] = await Promise.all([x.c.listarProcesos(), x.c.listarProcesos({})]);
  assert.equal(x.pedidos.length, 1); assert.equal(a, b);
  const vieja = x.c.listarProcesos();
  await x.c.sendProcessChange('guardarActuaciones', {});
  const nueva = x.c.listarProcesos();
  assert.equal(await vieja, await nueva);
  // Una lectura que empezó antes de guardar no devuelve lo de antes: se repite.
  let soltar; const post = x.c._t.post;
  x.c._t.post = p => (p.accion === 'listarProcesos' ? new Promise(ok => { soltar = () => ok({ ok: true, firma: 'vieja', procesos: [] }); }) : post(p));
  const lenta = x.c.listarProcesos();
  await new Promise(r => setTimeout(r, 5));
  await x.c.sendProcessChange('guardarActuaciones', {});
  x.c._t.post = post; x.hoja({ firma: 'f9', procesos: [{ ID: 'n' }] }); soltar();
  assert.equal((await lenta).firma, 'f9');
  // Lo confirmado hace un momento sirve sin preguntar, hasta que algo cambie o entre otra persona.
  const n = x.pedidos.length;
  await x.c.procesosRecientes(); assert.equal(x.pedidos.length, n);
  x.c.vencerProcesos(); await x.c.procesosRecientes(); assert.equal(x.pedidos.length, n + 1);
  x.usuario('LUIS'); await x.c.procesosRecientes(); assert.equal(x.pedidos.length, n + 2);
});

test('un conflicto llega como respuesta, no como error; lo demás sigue siendo error', async () => {
  const x = api();
  const falla = resp => { x.c._t.post = async () => { throw Object.assign(new Error('x'), { respuesta: resp }); }; };
  falla({ ok: false, conflicto: true, error: 'cambió' });
  assert.equal((await x.c.sendProcessChange('guardarActuaciones', {})).conflicto, true);
  falla({ ok: false, error: 'otra cosa' });
  await assert.rejects(x.c.sendProcessChange('guardarActuaciones', {}));
});
