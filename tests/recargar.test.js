'use strict';
// Al recargar se vuelve a la pantalla y al caso donde estaba (2026-12-28).
const test = require('node:test');
const assert = require('node:assert/strict');
const { crearNavApp, sitioParaGuardar, sitioGuardado } = require('../utils.js');

const PREVIO = { cuPantalla: 'procesos', cuId: 'm-2' };
const EXPIRA = 1700000000000;
const entrada = (k, estado, id = 'm-2') => ({ id: id, k: k, estado: estado });
const texto = o => JSON.stringify(o);

test('sin actual o sin expira no hay nada que guardar', () => {
  assert.equal(sitioParaGuardar(null, null, '', EXPIRA), null);
  assert.equal(sitioParaGuardar(entrada('home', {}), null, '', 0), null);
  assert.equal(sitioParaGuardar(entrada('home', {}), null, '', undefined), null);
});

test('ida y vuelta con las claves permitidas; las otras y las de otro tipo no cruzan', () => {
  const g = sitioParaGuardar(entrada('buscar', {
    bq_q: 'cl 50', bq_sel: 'R-1', home_modo: 'audiencias', prc_sel: 'P-9', prc_q: 'x', prc_oculta: true, prc_mano: { current: false },
    cn_Consulta: 'art 135', ficha: 12, contexto: { fila: 3 }, bq_otro: 'x',
  }), null, 'V-1', EXPIRA);
  assert.deepEqual(g, { v: 1, expira: String(EXPIRA), id: 'm-2', k: 'buscar', visita: 'V-1',
    estado: { bq_q: 'cl 50', bq_sel: 'R-1', home_modo: 'audiencias', prc_sel: 'P-9', prc_q: 'x', prc_oculta: true, prc_mano: false } });
  assert.deepEqual(sitioGuardado(texto(g), String(EXPIRA), PREVIO), { id: 'm-2', k: 'buscar', visita: 'V-1',
    estado: { bq_q: 'cl 50', bq_sel: 'R-1', home_modo: 'audiencias', prc_sel: 'P-9', prc_q: 'x', prc_oculta: true, prc_mano: { current: false } } });
  // Tipo equivocado: no se guarda…
  assert.deepEqual(sitioParaGuardar(entrada('buscar', { bq_q: {}, bq_sel: 7, prc_oculta: 'si', prc_mano: 'no' }), null, '', EXPIRA).estado, {});
  // …y tampoco se lee.
  const sucio = texto({ v: 1, expira: String(EXPIRA), id: 'm-2', k: 'consulta-norma', visita: '', estado: { cn_Consulta: 'art 135', bq_q: {}, home_modo: 'visitas', prc_mano: true, prc_sel: 3 } });
  assert.deepEqual(sitioGuardado(sucio, String(EXPIRA), PREVIO), { id: 'm-2', k: 'consulta-norma', visita: '', estado: { home_modo: 'visitas', prc_mano: { current: true } } });
});

test('lo guardado solo se lee de la misma sesión, de la entrada de arriba y con formato conocido', () => {
  const o = sitioParaGuardar(entrada('procesos', { prc_sel: 'P-9' }), null, '', EXPIRA);
  assert.deepEqual(sitioGuardado(texto(o), String(EXPIRA), PREVIO), { id: 'm-2', k: 'procesos', estado: { prc_sel: 'P-9' }, visita: '' });
  assert.equal(sitioGuardado(texto(o), EXPIRA, PREVIO).k, 'procesos');   // expira como número o texto
  assert.equal(sitioGuardado('no es json', String(EXPIRA), PREVIO), null);                 // texto inválido
  assert.equal(sitioGuardado(undefined, String(EXPIRA), PREVIO), null);                    // no había nada
  assert.equal(sitioGuardado('null', String(EXPIRA), PREVIO), null);
  assert.equal(sitioGuardado(texto({ ...o, v: 2 }), String(EXPIRA), PREVIO), null);        // otra versión
  assert.equal(sitioGuardado(texto(o), '456', PREVIO), null);                              // expira distinta
  assert.equal(sitioGuardado(texto(o), undefined, PREVIO), null);
  assert.equal(sitioGuardado(texto(o), String(EXPIRA), null), null);                       // sin entrada arriba
  assert.equal(sitioGuardado(texto(o), String(EXPIRA), { cuPantalla: 'home', cuId: 'otra' }), null);   // otra entrada
  assert.equal(sitioGuardado(texto({ ...o, k: 7 }), String(EXPIRA), PREVIO), null);        // k no es texto
  assert.deepEqual(sitioGuardado(texto({ ...o, estado: 'roto' }), String(EXPIRA), PREVIO).estado, {});
});

test('Procesos en otra consulta no guarda prc_*; con un proceso, prc_mano va y vuelve', () => {
  const base = { prc_sel: 'P-9', prc_q: 'ab', prc_mano: { current: true }, prc_oculta: true };
  assert.deepEqual(sitioParaGuardar(entrada('procesos', { ...base, prc_filtro: { tipo: 'Oficio' } }), null, '', 1).estado, {});
  assert.deepEqual(sitioParaGuardar(entrada('procesos', { ...base, prc_consulta: { current: { q: '' } } }), null, '', 1).estado, {});
  const ok = sitioParaGuardar(entrada('procesos', { ...base, prc_filtro: { tipo: 'Proceso' }, prc_consulta: { current: null }, prc_filtro_otro: 'x' }), null, '', 1);
  assert.deepEqual(ok.estado, { prc_sel: 'P-9', prc_q: 'ab', prc_oculta: true, prc_mano: true });
  assert.deepEqual(sitioGuardado(texto(ok), '1', PREVIO).estado, { prc_sel: 'P-9', prc_q: 'ab', prc_oculta: true, prc_mano: { current: true } });
});

test('el formulario queda como la pantalla anterior, con el id de su entrada y sin visita', () => {
  const f = sitioParaGuardar(entrada('nueva-visita', { contexto: { fila: 3 } }, 'm-3'), entrada('buscar', { bq_q: 'cl 50' }, 'm-2'), 'V-1', 1);
  assert.deepEqual(f, { v: 1, expira: '1', id: 'm-3', k: 'buscar', estado: {}, visita: '' });
  assert.equal(sitioParaGuardar(entrada('nueva-visita', {}, 'm-1'), null, '', 1).k, 'home');
});

// Historial de navegador con `state`: tras una recarga, arriba quedó la entrada de la
// carga anterior (con `cuCapa` si había algo abierto). back() mueve y avisa como popstate.
function navegadorRecargado(conCapa = true) {
  const pila = [{ cuPantalla: 'home', cuId: 'viejo-1' }, { cuPantalla: 'procesos', cuId: 'viejo-2' }];
  if (conCapa) pila.push({ cuPantalla: 'procesos', cuId: 'viejo-2', cuCapa: true });
  let i = pila.length - 1, app = '', nav;
  const h = {
    get state() { return pila[i]; },
    pushState(s) { pila.length = i + 1; pila.push(s); i++; },
    replaceState(s) { pila[i] = s; },
    back() { if (i > 0) { i--; avisar(); } else app = 'cerrada'; }
  };
  nav = crearNavApp(h, async () => true);
  function avisar() { const e = nav.pop(pila[i]); if (e) { nav.aceptar(e); } }
  return { nav, atras: () => h.back(), arriba: () => pila[i], cerrada: () => app === 'cerrada' };
}
const tick = () => new Promise(r => setTimeout(r, 1));

test('tras recargar con algo abierto, atrás cierra la capa y no sale; el siguiente atrás no queda muerto', async () => {
  const t = navegadorRecargado();
  assert.deepEqual(t.nav.previo, { cuPantalla: 'procesos', cuId: 'viejo-2', cuCapa: true });
  t.nav.iniciar('home', { id: 'viejo-2', k: 'procesos', estado: { prc_sel: 'P-9' } });
  assert.equal(t.nav.actual().k, 'procesos'); assert.equal(t.nav.actual().id, 'viejo-2'); assert.equal(t.nav.actual().estado.prc_sel, 'P-9');
  assert.equal(t.nav.anterior(), null);
  assert.equal(t.arriba().cuId, 'viejo-2'); assert.equal(t.arriba().cuCapa, true);   // la entrada extra ya estaba: no se apila otra
  let abierta = true;
  const c = t.nav.abrirCapa(() => { abierta = false; c.fuera(); });
  t.atras(); await tick(); await tick();
  assert.equal(abierta, false); assert.equal(t.nav.actual().k, 'procesos'); assert.equal(t.cerrada(), false);
  assert.equal(t.arriba().cuCapa, undefined);
  t.atras();   // la de abajo es de la carga anterior: se abre limpia y no deja el historial muerto
  assert.equal(t.nav.actual().k, 'home'); assert.equal(t.arriba().cuPantalla, 'home'); assert.equal(t.arriba().cuId, t.nav.actual().id);
  t.atras(); assert.equal(t.cerrada(), true);
});

test('repuesto sin capa arriba, la capa que se abre después apila su entrada y atrás la cierra', async () => {
  const t = navegadorRecargado(false);
  assert.deepEqual(t.nav.previo, { cuPantalla: 'procesos', cuId: 'viejo-2' });
  t.nav.iniciar('home', { id: 'viejo-2', k: 'procesos', estado: {} });
  assert.equal(t.arriba().cuCapa, undefined);
  let abierta = true;
  const c = t.nav.abrirCapa(() => { abierta = false; c.fuera(); });
  assert.equal(t.arriba().cuCapa, true); assert.equal(t.arriba().cuId, 'viejo-2');
  t.atras(); await tick(); await tick();
  assert.equal(abierta, false); assert.equal(t.nav.actual().k, 'procesos');
  t.atras(); assert.equal(t.nav.actual().k, 'home');
});

test('sin repuesta, iniciar arranca limpio como antes; sin state, previo es null', () => {
  const t = navegadorRecargado();
  t.nav.iniciar('buscar');
  assert.equal(t.nav.actual().k, 'buscar'); assert.deepEqual(t.nav.actual().estado, {});
  assert.equal(t.arriba().cuPantalla, 'buscar'); assert.equal(t.arriba().cuId, t.nav.actual().id); assert.equal(t.arriba().cuCapa, undefined);
  t.atras(); assert.equal(t.nav.actual().k, 'procesos');   // la de abajo es ajena, como en volver.test.js
  const sin = crearNavApp({ pushState() {}, replaceState() {}, back() {} }, async () => true);
  assert.equal(sin.previo, null); assert.equal(sin.actual().k, 'home');
});

test('vuelve el expediente que se veía, no el que un filtro escondió', () => {
  const g = e => sitioParaGuardar(entrada('procesos', e), null, '', 1).estado;
  assert.deepEqual(g({ prc_sel: 'A', prc_visto: { current: 'B' } }), { prc_sel: 'B' });
  assert.deepEqual(g({ prc_sel: 'A', prc_visto: { current: null } }), { prc_sel: 'A' });   // aún sin cargar
  assert.deepEqual(g({ prc_visto: { current: 'B' }, prc_filtro: { tipo: 'Remitido' } }), {});
});

test('Buscar no recuerda un caso sin radicado: su clave es el número de fila', () => {
  const o = sitioParaGuardar(entrada('buscar', { bq_q: 'operativo', bq_sel: 'v2:128' }), null, '', 1);
  assert.deepEqual(o.estado, { bq_q: 'operativo' });
  assert.deepEqual(sitioGuardado(texto({ ...o, estado: { bq_sel: 'v2:128' } }), '1', PREVIO).estado, {});
});
