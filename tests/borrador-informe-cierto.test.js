'use strict';
// Guardado automático del editor del informe cuando se pierde la respuesta (2026-12-28), con las funciones reales.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const js = fs.readFileSync(path.join(__dirname, '..', 'informe', 'editor.js'), 'utf8').replace(/\r\n/g, '\n');
const corte = (a, b) => { const i = js.indexOf(a), j = js.indexOf(b, i); assert.ok(i > 0 && j > i, a); return js.slice(i, j); };
const espera = () => new Promise(r => setTimeout(r, 5));

// Servidor de mentira con versiones; `corta`: guarda pero la respuesta no llega.
function mundo(alm = {}, srv = { v: 0, json: '', pedidos: {} }) {
  const m = { alm, srv, corta: false, texto: '', conflictos: 0, alLeer: null };
  const c = { JSON, Promise, Math, Date, Error, V6_CTX: { idVisita: 'v1' }, clearTimeout() {}, setTimeout: () => 0,
    localStorage: { getItem: k => (k in alm ? alm[k] : null), setItem: (k, v) => { alm[k] = v; }, removeItem: k => { delete alm[k]; } },
    _claveEditor: () => 'E', _pintarGuardado() {}, _horaCorta: () => '', _horaServidor: () => '', _sincronizarObs() {}, _revisarCambioVisita() {},
    _mostrarConflicto() { m.conflictos++; }, _el: () => null, guardar: null,
    _snapshotEditor: () => ({ _ts: Math.random(), obs: m.texto }), _aplicarSnapshot: s => { m.texto = s.obs; },
    _postWebhook: async o => {
      await null;
      if (o.accion === 'estadoPedido') return { ok: true, estado: srv.pedidos[o.pedidoId] ? 'hecho' : 'sinLlegar', respuesta: srv.pedidos[o.pedidoId] };
      if (o.accion === 'leerBorradorInforme') { if (m.alLeer) m.alLeer(); return { ok: true, borrador: srv.json, version: srv.v }; }
      if (!o.forzar && o.versionBase !== srv.v) return { ok: false, conflicto: true, version: srv.v, borrador: srv.json };
      srv.v++; srv.json = o.borrador; srv.pedidos[o.requestId] = { ok: true, version: srv.v };
      if (m.corta) throw new Error('Failed to fetch');
      return srv.pedidos[o.requestId];
    } };
  const local = alm.E ? JSON.parse(alm.E) : null;
  c._srv = { version: (local && local._srvVersion) || 0, estado: '', pendiente: false, cargado: false };
  if (local) m.texto = local.obs;
  vm.createContext(c);
  vm.runInContext(corte('var _tGuardar = null;', '// ── Servidor ──') + corte('var _tSubir = null', 'function _mostrarConflicto'), c);
  return Object.assign(m, { c, escribir: t => { m.texto = t; c._guardarEditor(); }, subir: async () => { c._subirBorrador(false); await espera(); }, cargar: async () => { c._cargarServidor(); await espera(); } });
}

test('la anotación del pedido no usa la clave que se purga al abrir', () => {
  assert.ok(js.includes("'fggo43_pedido_' + V6_CTX.idVisita"));
});

test('respuesta perdida y se sigue escribiendo: sube lo nuevo sin acusar a otro equipo', async () => {
  const m = mundo(); await m.cargar();
  m.escribir('A'); m.corta = true; await m.subir();
  m.corta = false; m.escribir('B'); await m.subir(); await espera();
  assert.deepEqual([m.conflictos, m.srv.v, JSON.parse(m.srv.json).obs], [0, 2, 'B']);
});

test('se cierra sin respuesta con más texto: al reabrir no hay conflicto falso y sube lo último', async () => {
  const m = mundo(); await m.cargar();
  m.escribir('A'); m.corta = true; await m.subir(); m.escribir('B');
  m.c._subirBorrador(false, true); // el de despedida, sin que nadie vea su respuesta
  const n = mundo(Object.assign({}, m.alm), m.srv); await espera(); await n.cargar(); await espera();
  assert.deepEqual([n.conflictos, n.texto, JSON.parse(n.srv.json).obs], [0, 'B', 'B']);
});

test('si de verdad otro equipo guardó después, el conflicto sí sale y nada se pisa', async () => {
  const m = mundo(); await m.cargar();
  m.escribir('A'); m.corta = true; await m.subir(); m.escribir('B');
  m.srv.v++; m.srv.json = JSON.stringify({ obs: 'OTRO' });
  const n = mundo(m.alm, m.srv); await n.cargar();
  assert.deepEqual([n.conflictos, n.texto, JSON.parse(n.srv.json).obs], [1, 'B', 'OTRO']);
});

test('lo escrito mientras llega la lectura del servidor no se pierde', async () => {
  const m = mundo(); await m.cargar(); m.escribir('A'); await m.subir();
  const n = mundo(m.alm, m.srv);
  n.alLeer = () => { n.texto = 'A y más'; n.c._programarGuardar(); };
  await n.cargar(); await espera();
  assert.deepEqual([n.conflictos, n.texto, JSON.parse(n.srv.json).obs], [0, 'A y más', 'A y más']);
});

test('igual con el equipo sin espacio para guardar', async () => {
  const m = mundo(); await m.cargar(); m.escribir('A'); await m.subir();
  const n = mundo(m.alm, m.srv);
  n.c.localStorage.setItem = () => { throw new Error('QuotaExceeded'); };
  n.alLeer = () => { n.texto = 'A y más'; n.c._programarGuardar(); };
  await n.cargar(); await espera();
  assert.deepEqual([n.texto, JSON.parse(n.srv.json).obs], ['A y más', 'A y más']);
});
