// ═══════════════════════════════════════════════════════════════
// tests/decretar-hoja-pantalla.test.js — lo que muestra la hoja «Decretar
// inspección al lugar» (audiencias.jsx → DecretarHoja) sobre la propuesta de
// inspector (2026-12-17): «Primera visita: X» arriba, las horas libres en cada
// día sugerido y, bajo el selector, una línea con el propuesto y su motivo.
// Al reprogramar, la propia fila no apaga su hora.
//
// La hoja se extrae del .jsx (método de fila-movida.test.js), se pasa por
// esbuild (JSX → React.createElement) y se pinta con un React simulado cuyo
// estado vive entre renders; «hoy» va fijo. La lógica es la de utils.js.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');
const ui = require('../utils.js');

const HOY = [2026, 10, 3]; // martes 03/11/2026 → primer miércoles de la zona 8 con anticipación: 11/11
const AH = 'ALEJANDRO HERNANDEZ', MH = 'MAURICIO HERRERA', DP = 'DANIEL PEDRAZA';
const EQUIPO = [{ nombre: AH, inspeccionesLugar: true }, { nombre: MH, inspeccionesLugar: true },
  { nombre: DP, inspeccionesLugar: true }];

// Un Date cuyo constructor sin argumentos es «hoy» fijo (el de utils.js recibe
// la instancia y la trata como Date).
class FechaFija extends Date {
  constructor(...a) { super(...(a.length ? a : HOY)); }
  static now() { return new Date(...HOY).getTime(); }
}

function funciones(nombres) {
  const fuente = fs.readFileSync(path.join(__dirname, '..', 'audiencias.jsx'), 'utf8');
  return nombres.map(nombre => {
    const m = new RegExp('^(?:async )?function ' + nombre + '\\([\\s\\S]*?\\n\\}', 'm').exec(fuente);
    assert.ok(m, nombre);
    return m[0];
  }).join('\n');
}
const CODIGO = esbuild.transformSync(funciones(['DecretarHoja', '_auInspTxt', '_auDiaMes']),
  { loader: 'jsx', jsx: 'transform' }).code;

// React simulado: createElement arma un árbol plano; useState guarda por
// posición y vive entre renders (los setters de la hoja cambian el próximo);
// useMemo calcula; useEffect se guarda para correrlo a mano.
function crearPintor() {
  const estado = []; let i = 0; const efectos = [];
  const React = {
    Fragment: 'fragment',
    createElement(type, p, ...children) { return { type, props: Object.assign({}, p, { children }) }; },
    useState(init) {
      const k = i++;
      if (!(k in estado)) estado[k] = typeof init === 'function' ? init() : init;
      return [estado[k], v => { estado[k] = typeof v === 'function' ? v(estado[k]) : v; }];
    },
    useMemo(fn) { return fn(); },
    useEffect(fn) { efectos.push(fn); },
  };
  return { React, render(Comp, props) { i = 0; efectos.length = 0; const tree = Comp(props); return { tree, efectos: efectos.slice() }; } };
}

// Monta la hoja con equipo y bloqueos fijos y la deja pintada tras los efectos
// (equipo y bloqueos cargados). → { arbol, render(props), textos(), grupos() }
function montar(props, equipo, bloqueos, expediente) {
  const pedidos = [];
  const pintor = crearPintor();
  // Los armazones de la hoja, como tipos: el banco los reconoce por referencia.
  const AbrirExpedienteCitaPRC = function AbrirExpedienteCitaPRC() {};
  const HojaAU = function HojaAU() {}, ChipAU = function ChipAU() {}, FichaCasoAU = function FichaCasoAU() {};
  const ctx = Object.assign({}, ui, {
    React: pintor.React,
    useStateAU: pintor.React.useState, useMemoAU: pintor.React.useMemo, useEffectAU: pintor.React.useEffect,
    HojaAU, ChipAU, FichaCasoAU, AbrirExpedienteCitaPRC,
    // Expediente del caso (2026-12-22): lo simula la prueba; de fábrica, el caso ya lo tiene.
    _auExpedienteDe: (cita, fila) => (cita && cita.expediente !== 'NUEVO' && cita.expediente) || ui.expedienteDe(fila) || '',
    useExpedienteCasoAU: (cita, fila, usuario, activo) => { pedidos.push(activo); return (activo && expediente) || { estado: 'ok', carpeta: '' }; },
    useRetenerCapa() {}, puede: () => true, _auHoy: () => new FechaFija(),
    _MESES_CORTOS_HOJA: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
    casoDeVisitaAudiencias: f => ({ radicado: f.RADICADO || '', ordenPolicia: '', direccion: 'CL 1 # 1-1',
      barrio: f['BARRIO/VEREDA'] || '', expediente: '' }),
    _auCasoConVisita: base => Object.assign({}, base || {}),
    _auMayus: t => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t),
    nombreCorto: n => String(n || '').trim().split(/\s+/).slice(0, 2)
      .map(p => p.charAt(0) + p.slice(1).toLowerCase()).join(' '),
    nombrePila: n => { const p = String(n || '').trim().split(/\s+/)[0] || ''; return p.charAt(0) + p.slice(1).toLowerCase(); },
    listarInspectoresActivos: async () => equipo,
    leerConfigAgenda: async () => ({ bloqueos: bloqueos || [] }),
    veTodasLasVisitas: () => true,
    gasPost: async () => ({ resultados: [{ ok: true }] }),
    Date: FechaFija, console,
  });
  vm.createContext(ctx);
  vm.runInContext(CODIGO + '\nthis.DecretarHoja = DecretarHoja;', ctx);
  const Comp = ctx.DecretarHoja;
  const textoDe = function (nodo, out) {
    if (nodo == null || typeof nodo === 'boolean') return;
    if (typeof nodo === 'string' || typeof nodo === 'number') { out.push(String(nodo)); return; }
    if (Array.isArray(nodo)) { nodo.forEach(n => textoDe(n, out)); return; }
    textoDe(nodo.props && nodo.props.children, out);
  };
  // Todo el texto de un nodo (con el de sus hijos).
  const texto = n => { const out = []; textoDe(n, out); return out.join(''); };
  const buscar = function (nodo, pred, out) {
    if (nodo == null || typeof nodo !== 'object') return;
    if (Array.isArray(nodo)) { nodo.forEach(n => buscar(n, pred, out)); return; }
    if (pred(nodo)) out.push(nodo);
    buscar(nodo.props && nodo.props.children, pred, out);
  };
  // Pinta dos veces: la primera corre los efectos (equipo y bloqueos llegan
  // por promesa); tras un tick, la segunda ya los ve.
  const pintar = async p => {
    pintor.render(Comp, p).efectos.forEach(fn => fn());
    await new Promise(ok => setTimeout(ok, 0));
    return pintor.render(Comp, p).tree;
  };
  return {
    pedidos,
    render: pintar,
    texto,
    // Textos de spans, párrafos, chips y fichas (lo que la hoja dice).
    textos: arbol => { const out = []; buscar(arbol, n => n.type === 'span' || n.type === 'p' || n.type === ChipAU || n.type === FichaCasoAU, out); return out.map(texto); },
    grupos: arbol => { const out = []; buscar(arbol, n => n.type === 'div' && n.props.className === 'au-pgrupo', out); return out; },
    botones: arbol => { const out = []; buscar(arbol, n => n.type === 'button', out); return out; },
    chips: grupo => { const out = []; buscar(grupo, n => n.type === ChipAU, out); return out; },
    subtitulos: grupo => { const out = []; buscar(grupo, n => n.type === 'span' && n.props.className === 'au-dec-sub', out); return out; },
  };
}

let _idx = 100;
const V = o => Object.assign({ _idx: _idx++, RADICADO: '20261020602', 'N° VISITA': '1', 'ESTADO VISITA': 'COMPLETADO' }, o);
const INS = (fecha, hora, vis, extra) => Object.assign({ _idx: _idx++, RADICADO: '20269990001', DILIGENCIA: 'INSPECCION AL LUGAR',
  'FECHA ASIGNACION VISITA': fecha, HORA_PROGRAMADA: hora, 'VISITADOR(ES)': vis, 'ESTADO VISITA': 'ASIGNADO', COMUNA: '7' }, extra);
const VIS = (fecha, vis, barrio, comuna) => ({ _idx: _idx++, RADICADO: '20269990002', 'ESTADO VISITA': 'ASIGNADO',
  'FECHA ASIGNACION VISITA': fecha, 'VISITADOR(ES)': vis, 'BARRIO/VEREDA': barrio, COMUNA: comuna });
const FILA = { _idx: 5, RADICADO: '20261020602', 'ESTADO VISITA': 'COMPLETADO', 'N° VISITA': '2', 'VISITADOR(ES)': 'ALEJANDRO',
  COMUNA: '8', 'BARRIO/VEREDA': 'NIQUÍA', INSPECCION_DECRETADA: '03/11/2026 · VICTOR' };
const PRIMERA_MAU = V({ _idx: 4, 'N° VISITA': '1', 'VISITADOR(ES)': 'MAURICIO HERRERA' });
const PROPS = (fila, visitas) => ({ cita: null, fila, visitas, usuario: 'ADMIN', onCerrar() {}, onListo() {}, onSoloDecretar() {} });

test('la hoja dice «Primera visita: X» y propone a X con su motivo; los días dicen cuántas horas libres quedan', async () => {
  const visitas = [FILA, PRIMERA_MAU, INS('11/11/2026', '8:00AM', MH)];
  const h = montar(PROPS(FILA, visitas), EQUIPO, []);
  const arbol = await h.render(PROPS(FILA, visitas));
  const t = h.textos(arbol);
  assert.ok(t.includes('Primera visita: Mauricio Herrera'), t.join(' | '));
  assert.ok(!t.some(x => /Visita anterior/.test(x)), 'ya no dice «Visita anterior»');
  const [dia, inspector] = h.grupos(arbol);
  assert.deepEqual(h.chips(dia).map(h.texto), ['Mié 11 nov · 7 horas libres', 'Mié 18 nov · 8 horas libres', 'Mié 25 nov · 8 horas libres']);
  assert.equal(h.chips(inspector).map(h.texto)[0], 'Alejandro Hernandez'); // el selector sigue siendo libre: quien agenda elige
  assert.deepEqual(h.subtitulos(inspector).map(h.texto), ['Propuesto: Mauricio Herrera · Hizo la primera visita']);
});

test('ausencia: el de la primera visita bloqueado ese día → otro, «no está ese día», sin el motivo si es de salud', async () => {
  const visitas = [FILA, PRIMERA_MAU, VIS('11/11/2026', DP, 'NIQUÍA', '8')];
  const bq = motivo => [{ id: 'm', desde: '11/11/2026', hasta: '11/11/2026', inspector: MH, motivo }];
  let h = montar(PROPS(FILA, visitas), EQUIPO, bq('Vacaciones'));
  let arbol = await h.render(PROPS(FILA, visitas));
  let [dia, inspector] = h.grupos(arbol);
  assert.ok(h.textos(arbol).includes('Primera visita: Mauricio Herrera'));
  assert.deepEqual(h.subtitulos(inspector).map(h.texto), ['Propuesto: Daniel Pedraza · Mauricio no está ese día (Vacaciones)']);
  // De salud: solo «(bloqueado)».
  h = montar(PROPS(FILA, visitas), EQUIPO, bq('Incapacidad'));
  arbol = await h.render(PROPS(FILA, visitas));
  [dia, inspector] = h.grupos(arbol);
  assert.deepEqual(h.subtitulos(inspector).map(h.texto), ['Propuesto: Daniel Pedraza · Mauricio no está ese día (bloqueado)']);
  // Arriba sigue diciendo quién hizo la primera visita (es un dato del caso, no el motivo del bloqueo).
  assert.ok(h.textos(arbol).includes('Primera visita: Mauricio Herrera'));
  assert.ok(!h.textos(arbol).some(x => /Incapacidad/.test(x)), 'el motivo de salud no aparece en ninguna parte de la hoja');
});

test('primera visita del caso (nadie lo ha visitado): propone por el criterio del día y no dice «Primera visita»', async () => {
  const fila = Object.assign({}, FILA, { _idx: 6, 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': 'LUIS' });
  const visitas = [fila, VIS('11/11/2026', DP, 'Niquía', '8')];
  const h = montar(PROPS(fila, visitas), EQUIPO, []);
  const arbol = await h.render(PROPS(fila, visitas));
  const t = h.textos(arbol);
  assert.ok(!t.some(x => /Primera visita:/.test(x)), t.join(' | '));
  const [dia, inspector] = h.grupos(arbol);
  assert.deepEqual(h.subtitulos(inspector).map(h.texto), ['Propuesto: Daniel Pedraza · Ya visita Niquía ese día']);
});

test('reprogramar: la propia fila no apaga su hora ni cuenta en el día', async () => {
  const fila = Object.assign({}, INS('18/11/2026', '9:00AM', MH, { _idx: 50, RADICADO: '20261020602', COMUNA: '8', 'BARRIO/VEREDA': 'NIQUÍA' }));
  const visitas = [fila, PRIMERA_MAU, INS('18/11/2026', '8:00AM', MH)];
  const h = montar(PROPS(fila, visitas), EQUIPO, []);
  let arbol = await h.render(PROPS(fila, visitas));
  let [dia, inspector] = h.grupos(arbol);
  // Sin inspector: el 18 tiene tomadas las 8 (otra fila); las 9 son de la propia → 7 libres.
  assert.deepEqual(h.chips(dia).map(h.texto), ['Mié 11 nov · 8 horas libres', 'Mié 18 nov · 7 horas libres', 'Mié 25 nov · 8 horas libres']);
  // Elige el 18 y a Mauricio (los onClick reales de los chips) y vuelve a pintar.
  h.chips(dia)[1].props.onClick();
  h.chips(inspector).find(c => /^Mauricio/.test(h.texto(c))).props.onClick();
  arbol = await h.render(PROPS(fila, visitas));
  [dia, inspector] = h.grupos(arbol);
  const horas = h.botones(h.grupos(arbol)[2]).map(b => [h.texto(b), !!b.props.disabled]);
  assert.deepEqual(horas, [['8:00', true], ['9:00', false], ['10:00', false], ['11:00', false], ['1:00', false], ['2:00', false], ['3:00', false], ['4:00', false]]);
  assert.equal(h.chips(dia).map(h.texto)[1], 'Mié 18 nov · 7 horas libres');
  assert.deepEqual(h.subtitulos(inspector).map(h.texto), ['Propuesto: Mauricio Herrera · Hizo la primera visita']);
});

test('decretar exige expediente: sin él no se elige día y se ofrece abrirlo; lo ya decretado se programa igual', async () => {
  const sinMarca = Object.assign({}, FILA, { INSPECCION_DECRETADA: '' });
  const props = Object.assign(PROPS(sinMarca, [PRIMERA_MAU, sinMarca]), { cita: { radicado: '20261020602', fecha: '03/11/2026' } });
  const h = montar(props, EQUIPO, [], { estado: 'falta', carpeta: '' });
  const arbol = await h.render(props);
  assert.equal(h.grupos(arbol).length, 0);
  assert.deepEqual(h.botones(arbol).map(h.texto), ['Crear expediente']);
  // La audiencia aún no llega: también se puede abrir (2026-12-29).
  const futura = Object.assign({}, props, { cita: { radicado: '20261020602', fecha: '10/11/2026' } });
  const f = await montar(futura, EQUIPO, [], { estado: 'falta', carpeta: '' });
  const arbolF = await f.render(futura);
  assert.deepEqual(f.botones(arbolF).map(f.texto), ['Crear expediente']);
  assert.doesNotMatch(f.textos(arbolF).join(' '), /día de la primera audiencia/);
  // Decretada antes de la regla.
  const vieja = PROPS(FILA, [PRIMERA_MAU, FILA]);
  const v = montar(vieja, EQUIPO, [], { estado: 'falta', carpeta: '' });
  assert.equal(v.grupos(await v.render(vieja)).length, 3);
  assert.equal(v.pedidos.every(a => a === false), true);
});
