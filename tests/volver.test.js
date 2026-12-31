'use strict';
// «Atrás» cierra lo de encima antes de salir, y cada entrada recuerda su pantalla (2026-12-23).
const test = require('node:test');
const assert = require('node:assert/strict');
const { crearNavApp } = require('../utils.js');

// Historial de navegador: back() mueve y avisa como popstate.
function navegador(responder = true) {
  const pila = [null]; let i = 0, app = '';
  const h = {
    pushState(s) { pila.length = i + 1; pila.push(s); i++; },
    replaceState(s) { pila[i] = s; },
    back() { if (i > 0) { i--; avisar(); } else app = 'cerrada'; }
  };
  const vistas = [];
  const nav = crearNavApp(h, async () => responder);
  function avisar() { const e = nav.pop(pila[i]); if (e) { nav.aceptar(e); vistas.push(e.k); } }
  return { nav, atras: () => h.back(), adelante() { if (i < pila.length - 1) { i++; avisar(); } }, vistas, cerrada: () => app === 'cerrada' };
}
const tick = () => new Promise(r => setTimeout(r, 1));

test('la pantalla de antes vuelve como estaba y una navegación nueva empieza limpia', () => {
  const t = navegador();
  t.nav.ir('buscar'); t.nav.actual().estado.q = 'cl 50';
  t.nav.ir('procesos'); assert.deepEqual(t.nav.actual().estado, {});
  t.atras();
  assert.equal(t.nav.actual().k, 'buscar'); assert.equal(t.nav.actual().estado.q, 'cl 50');
  t.adelante(); assert.equal(t.nav.actual().k, 'procesos');
  t.atras(); t.nav.ir('buscar'); assert.equal(t.nav.actual().estado.q, undefined);
});

test('con algo abierto, atrás lo cierra y no sale de la pantalla', async () => {
  const t = navegador(); t.nav.ir('audiencias');
  let abierta = true;
  const c = t.nav.abrirCapa(() => { abierta = false; c.fuera(); });
  t.atras(); await tick();
  assert.equal(abierta, false); assert.equal(t.nav.actual().k, 'audiencias');
  t.atras(); assert.equal(t.nav.actual().k, 'home');
});

test('tres capas se cierran de a una, de arriba abajo', async () => {
  const t = navegador(); t.nav.ir('buscar');
  const orden = [];
  ['ficha', 'hoja', 'aviso'].forEach(k => { const c = t.nav.abrirCapa(() => { orden.push(k); c.fuera(); }); });
  for (let i = 0; i < 3; i++) { t.atras(); await tick(); }
  assert.deepEqual(orden, ['aviso', 'hoja', 'ficha']);
  t.atras(); assert.equal(t.nav.actual().k, 'home');
});

test('cerrada con la ×, el siguiente atrás sale de una vez', () => {
  const t = navegador(); t.nav.ir('buscar');
  t.nav.abrirCapa(() => {}).fuera();
  t.atras(); assert.equal(t.nav.actual().k, 'home');
  t.atras(); assert.equal(t.cerrada(), true);
});

test('de una hoja a otra pantalla no queda un paso vacío', () => {
  const t = navegador(); t.nav.ir('audiencias');
  t.nav.abrirCapa(() => {}).fuera();
  t.nav.ir('procesos'); t.atras();
  assert.equal(t.nav.actual().k, 'audiencias');
  t.atras(); assert.equal(t.nav.actual().k, 'home');
});

test('lo escrito sin guardar se pregunta: si no se descarta, sigue abierto', async () => {
  for (const [responde, cierra] of [[false, false], [true, true]]) {
    const t = navegador(responde); t.nav.ir('audiencias');
    let cerro = false;
    const c = t.nav.abrirCapa(() => { cerro = true; c.fuera(); }, () => true);
    t.atras(); await tick(); await tick();
    assert.equal(cerro, cierra); assert.equal(t.nav.actual().k, 'audiencias');
    assert.equal(await t.nav.puedeSalir(), cierra);
  }
});

test('la ficha se repone solo si se cerró para ir a esa pantalla', () => {
  const t = navegador(); t.nav.ir('buscar');
  t.nav.dejarFicha(12, 'procesos'); t.nav.ir('procesos'); t.atras();
  assert.equal(t.nav.actual().estado.ficha, 12);
  const o = navegador(); o.nav.ir('buscar');
  o.nav.dejarFicha(12, 'procesos'); o.nav.ir('agenda'); o.atras();
  assert.equal(o.nav.actual().estado.ficha, undefined);
});

test('una entrada de otra carga de la página se abre limpia', () => {
  const t = navegador(); const e = t.nav.pop({ cuPantalla: 'agenda', cuId: 'vieja-3' });
  t.nav.aceptar(e); assert.equal(t.nav.actual().k, 'agenda');
});

test('atrás sobre la pregunta de salida la cancela y no sale', async () => {
  const pila = [null]; let i = 0, preguntas = 0, nav;
  const h = { pushState(s) { pila.length = i + 1; pila.push(s); i++; }, replaceState(s) { pila[i] = s; }, back() { i--; avisar(); } };
  // La pregunta es ella misma una capa, como en la app.
  nav = crearNavApp(h, () => new Promise(ok => { preguntas++; const c = nav.abrirCapa(() => { c.fuera(); ok(false); }); }));
  async function avisar() {
    const e = nav.pop(pila[i]);
    if (!e) return;
    if (!(await nav.puedeSalir(e.k))) { nav.reponer(); return; }
    nav.aceptar(e);
  }
  nav.ir('formulario'); nav.guardar(() => true);
  h.back(); await tick();
  h.back(); await tick(); await tick();
  assert.equal(preguntas, 1); assert.equal(nav.actual().k, 'formulario'); assert.equal(pila[i].cuId, nav.actual().id);
  h.back(); await tick(); assert.equal(preguntas, 2);
});

test('mientras se envía, la hoja no se cierra con atrás, Esc ni ×; al soltarla, sí', async () => {
  const t = navegador(); t.nav.ir('audiencias');
  let abierta = true;
  const c = t.nav.abrirCapa(() => { abierta = false; c.fuera(); });
  const suelta = t.nav.retener();
  t.atras(); await tick(); await tick();
  assert.equal(abierta, true); assert.equal(t.nav.actual().k, 'audiencias');
  await t.nav.cerrarCapa(); await c.cerrar();
  assert.equal(abierta, true);
  suelta(); suelta();
  t.atras(); await tick();
  assert.equal(abierta, false); assert.equal(t.nav.actual().k, 'audiencias');
});

test('un diálogo encima de la hoja retenida se cierra; un paso de la pantalla no se retiene', async () => {
  const t = navegador(); t.nav.ir('audiencias');
  let hoja = true, dialogo = true;
  const h = t.nav.abrirCapa(() => { hoja = false; h.fuera(); });
  t.nav.retener();
  const d = t.nav.abrirCapa(() => { dialogo = false; d.fuera(); });
  await t.nav.cerrarCapa();
  assert.deepEqual([hoja, dialogo], [true, false]);
  const t2 = navegador(); let vista = true;
  const v = t2.nav.abrirCapa(() => { vista = false; v.fuera(); }, null, true);
  t2.nav.retener(); await t2.nav.cerrarCapa();
  assert.equal(vista, false);
});
