// Cuando se pierde la respuesta de una escritura, la app pregunta si quedó y dice la verdad (U5, 2026-12-28).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const U = require('../utils.js');
const src = fs.readFileSync(path.join(__dirname, '..', 'api.js'), 'utf8').replace(/\r\n/g, '\n');
const corte = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return src.slice(i, j); };

// `servidor(cuerpo)` devuelve la respuesta, o lanza (respuesta perdida).
function montar(servidor, { enLinea = true } = {}) {
  const enviados = [], avisos = [], guardado = {};
  let n = 0;
  const c = vm.createContext({
    console: { warn() {} }, Date, JSON, Math, Object, Error, Promise, String,
    navigator: { onLine: enLinea }, AbortController, clearTimeout,
    // Solo se sueltan los plazos largos, como en llave-app: si no, Node 22 (GitHub) termina antes que la prueba.
    setTimeout: (f, ms) => { const t = setTimeout(f, ms >= 15000 ? ms : 0); return ms >= 15000 ? t.unref() : t; },
    window: { dispatchEvent: e => avisos.push(e.detail) }, CustomEvent: class { constructor(t, o) { this.detail = o && o.detail; } },
    sessionStorage: { getItem: k => guardado[k] || null, setItem: (k, v) => { guardado[k] = v; } },
    CFG: { webhook: 'x' }, _conCredencialesSesion: o => o, _persona: null, crypto: { randomUUID: () => 'ID' + (++n) },
    invalidarCache() {}, vencerProcesos() {}, leerVisitas: async () => ({}),
    fetch: async (u, op) => { const b = JSON.parse(op.body); enviados.push(b); const r = servidor(b); return { ok: true, json: async () => r }; },
  });
  vm.runInContext(corte('const _PAUSAS_REINTENTO_MS', 'const _ACCIONES_CON_RESPALDO') + 'const _ACCIONES_CON_RESPALDO = {};' +
    corte('async function _llamarWebhook', '// ── Leer hoja →'), c);
  return { c, enviados, avisos };
}
const perdida = () => { throw new TypeError('Failed to fetch'); };
const falla = p => p.then(() => assert.fail('debía fallar'), e => e);

test('si quedó hecho, sigue como si la respuesta hubiera llegado', async () => {
  const { c, enviados, avisos } = montar(b => b.accion === 'estadoPedido' ? { ok: true, estado: 'hecho', respuesta: { ok: true, pin: '4821' } } : perdida());
  const r = await c.gasPost({ accion: 'generarPinTemporal', fila: 3 });
  assert.equal(r.pin, '4821');
  const p = enviados.at(-1);
  assert.deepEqual([p.accion, p.pedidoAccion, p.pedidoId], ['estadoPedido', 'generarPinTemporal', 'ID1']);
  assert.deepEqual(avisos, [1, -1]);
});

test('rechazado: el motivo real; sin llegar: «No quedó»; cortado o sin poder preguntar: «No sabemos»', async () => {
  for (const [estado, re, marca] of [['rechazado', /Ese día está completo/, 'respuesta'], ['sinLlegar', /^No quedó/, 'noQuedo'], ['cortado', /^No sabemos/, 'incierto'], [null, /^No sabemos/, 'incierto']]) {
    const { c } = montar(b => b.accion === 'estadoPedido' && estado ? { ok: true, estado, respuesta: { ok: false, error: 'Ese día está completo' } } : perdida());
    const e = await falla(c.gasPost({ accion: 'asignarRadicado', fila: 3 }));
    assert.match(e.message, re); assert.ok(e[marca], marca);
    assert.doesNotMatch(U.textoFallo('No se guardó', e), /Failed|No se guardó: No/);
  }
});

test('«Mis pestañas»: A sin confirmar, B guardada y otra vez A: la última A es un pedido nuevo', async () => {
  let caido = true;
  const { c, enviados } = montar(() => caido ? perdida() : { ok: true });
  const A = () => c.gasPost({ accion: 'guardarMisPestanas', ocultas: ['tablero'], orden: [] });
  await falla(A());
  caido = false;
  await c.gasPost({ accion: 'guardarMisPestanas', ocultas: [], orden: [] });
  await A();
  const ids = enviados.filter(b => b.accion === 'guardarMisPestanas').map(b => b.requestId);
  assert.equal(new Set(ids).size, 3);
});

test('volver a tocar tras quedar sin confirmar manda el mismo pedido; tras confirmarse, uno nuevo', async () => {
  let caido = true;
  const { c, enviados } = montar(() => caido ? perdida() : { ok: true });
  const datos = () => ({ accion: 'pedirNumeroSuelto', referencia: '2026' });
  await falla(c.gasPost(datos()));
  caido = false;
  await c.gasPost(datos());
  await c.gasPost(datos());
  await c.gasPost({ accion: 'pedirNumeroSuelto', referencia: 'otra' });
  assert.deepEqual(enviados.filter(b => b.accion === 'pedirNumeroSuelto').slice(-3).map(b => b.requestId), ['ID1', 'ID2', 'ID3']);
});

test('sin señal se dice que no se envió, sin repetir; un rechazo normal no pregunta nada', async () => {
  const a = montar(perdida, { enLinea: false });
  const e = await falla(a.c.gasPost({ accion: 'completarRegistro', fila: 2 }));
  assert.match(e.message, /^Sin señal: no se envió/); assert.equal(a.enviados.length, 1); assert.ok(U.esErrorSinRed(e));
  const b = montar(() => ({ ok: false, error: 'Sin permiso' }));
  assert.equal((await falla(b.c.gasPost({ accion: 'completarRegistro', fila: 2 }))).message, 'Sin permiso');
  assert.equal(b.enviados.length, 1);
});

test('lo que va a la cola no pregunta; una lectura caída no muestra el error técnico', async () => {
  const { c, enviados } = montar(perdida);
  assert.match((await falla(c.gasPost({ accion: 'actualizar', requestId: 'R' }))).message, /Failed to fetch/);
  assert.ok(enviados.every(b => b.accion === 'actualizar'));
  const e = await falla(c.gasGet({ accion: 'leerHoja' }));
  assert.equal(e.message, 'El servidor no respondió. Inténtalo otra vez.'); assert.ok(U.esErrorSinRed(e));
});

test('equipo compartido: lo de la persona anterior se aparta y vuelve con ella', () => {
  const m = new Map([['cu_usuario', 'ANA'], ['cu_draft_v1_7', 'de Ana'], ['cu_citas_pendientes_v1', '[1]'], ['cu_buscar_v2', 'x']]);
  const ls = new Proxy({ getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }, {
    ownKeys: () => [...m.keys()], getOwnPropertyDescriptor: (t, k) => m.has(k) ? { enumerable: true, configurable: true, value: m.get(k) } : undefined });
  let olvidos = 0;
  const c = vm.createContext({ localStorage: ls, _persona: null, _datosAjenos: () => false, sessionStorage: { removeItem() {} }, console, Object, JSON, invalidarCache() {}, _olvidarVisitasLocales() { olvidos++; },
    _olvidarAudienciasLocales() { m.delete('cu_citas_pendientes_v1'); }, _CLAVE_INCIERTOS: 'x', _CLAVE_CITAS_PENDIENTES: 'cu_citas_pendientes_v1', _LS_INSPECTORES: 'cu_inspectores_v1', _CLAVE_APARTADOS: 'cu_cupos_apartados_v1', _CLAVE_APARTADOS_DIA: 'cu_apartados_dia_v1' });
  vm.runInContext(corte("const _CLAVE_DUENO = 'cu_datos_de'", 'const SESSION = {'), c);
  c._entraPersona('ANA'); assert.equal(olvidos, 0); assert.equal(m.get('cu_draft_v1_7'), 'de Ana');
  c._entraPersona('LUIS'); assert.equal(olvidos, 1);
  assert.ok(!m.has('cu_draft_v1_7') && !m.has('cu_citas_pendientes_v1')); assert.equal(m.get('cu_buscar_v2'), 'x');
  m.set('cu_draft_v1_7', 'de Luis');
  c._entraPersona('ANA');
  assert.equal(m.get('cu_draft_v1_7'), 'de Ana'); assert.equal(m.get('cu_citas_pendientes_v1'), '[1]');

  // Al salir: lo guardado se borra y lo que falta por guardar queda aparte a su nombre.
  m.set('cu_draft_v1_8', JSON.stringify({ _pendiente: true })); m.set('cu_draft_v1_9', JSON.stringify({ _pendiente: false }));
  c.cerrarBorradores('ANA');
  assert.ok(!m.has('cu_draft_v1_8') && !m.has('cu_draft_v1_9'));
  c._entraPersona('ANA'); assert.ok(m.has('cu_draft_v1_8'), 'vuelve si entra la misma persona'); c.cerrarBorradores('ANA');
  c._entraPersona('LUIS'); assert.ok(!m.has('cu_draft_v1_8'));
  c._entraPersona('ANA'); assert.ok(m.has('cu_draft_v1_8') && !m.has('cu_draft_v1_9'));

  // Sin espacio ni para la clave más larga: el borrador no se pierde.
  const pone = ls.setItem; c.localStorage = new Proxy(ls, { get: (t, k) => k === 'setItem' ? (a, b) => { if (/aparte/.test(a)) throw new Error('lleno'); pone(a, b); } : t[k] });
  c._apartar('ANA', 'cu_draft_v1_8', 'x'); assert.equal(m.get('cu_draft_v1_8'), 'x');
});

test('asignar a A sin confirmar, luego a B, y otra vez a A es un pedido nuevo', async () => {
  let caido = true;
  const { c, enviados } = montar(() => caido ? perdida() : { ok: true });
  const a = inspector => ({ accion: 'asignarRadicado', fila: 7, inspector });
  await falla(c.gasPost(a('A'))); caido = false;
  await c.gasPost(a('B')); await c.gasPost(a('A'));
  assert.deepEqual(enviados.filter(b => b.accion === 'asignarRadicado').slice(-2).map(b => b.requestId), ['ID2', 'ID3']);
});

test('lo guardado con la sesión recién vencida queda a nombre de quien lo escribió', () => {
  const c = vm.createContext({ SESSION: { leer: () => null }, localStorage: { getItem: k => ({ cu_usuario: 'ANA', cu_hash: 'h' })[k] }, String, Object,
    offlineListar: async () => [] });
  vm.runInContext(corte('function _conCredencialesSesion', '// ── Resiliencia del webhook'), c);
  const b = c._conCredencialesCola({ accion: 'actualizar' });
  assert.deepEqual([b.sesionUsuario, b.sesionHash], ['ANA', 'h']);
  assert.ok(c.envioEsMio('Ana ')); assert.ok(!c.envioEsMio('LUIS')); assert.ok(!c.envioEsMio(''));
});

test('la revisión de los guardados siempre crece, aunque atrasen el reloj', () => {
  let t = 1000; const m = {};
  const c = vm.createContext({ Date: { now: () => t }, Math, Number, String, localStorage: { getItem: k => m[k] || null, setItem: (k, v) => { m[k] = v; } } });
  vm.runInContext(corte('let _revision = 0', 'async function guardarVisita'), c);
  const a = c._siguienteRevision(); t = 500; const b = c._siguienteRevision();
  assert.ok(b > a);
});
