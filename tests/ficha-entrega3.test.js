'use strict';
// La ficha y la gestión rediseñadas (2026-12-29): lo que decide la pantalla.
// React simulado como en corregir-radicado.test.js: el estado por orden de hook y los efectos
// guardados para correrlos a mano; el árbol se recorre llamando los componentes que encuentra.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('esbuild');
const ui = require('../utils.js');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const compile = source => transformSync(source, { loader: 'jsx' }).code;
// La gestión usa el panel de inspectores de la tarjeta; se cargan juntas.
const gestionCode = compile(read('gestion-visita.jsx') + '\n' + read('visita-card.jsx'));
const cardCode = compile(read('visita-card.jsx'));
const docsCode = compile(read('documentos-caso.jsx'));
// normalizarEstado vive en api.js (servidor) y el panel lo usa para el título.
const normalizarEstado = read('api.js').match(/function normalizarEstado\([\s\S]*?\n\}/)[0];
const ADMIN = { usuario: 'ANA', rol: 'ADMIN' };

function fakeReact() {
  const state = [], effects = [];
  let i = 0;
  return {
    Fragment: 'Fragment',
    createElement: (type, props, ...children) => ({ type, props: props || {}, children: children.flat() }),
    useMemo: fn => fn(), useContext: () => null, useRef: current => ({ current }),
    useEffect: fn => effects.push(fn),
    useState(init) {
      const k = i++;
      if (!(k in state)) state[k] = typeof init === 'function' ? init() : init;
      return [state[k], value => { state[k] = typeof value === 'function' ? value(state[k]) : value; }];
    },
    mount(component, props) { i = 0; return component(props); },
    runEffects() { effects.splice(0).forEach(fn => fn()); },
  };
}

// El árbol con los componentes ya llamados.
function walk(node, out = []) {
  if (Array.isArray(node)) node.forEach(n => walk(n, out));
  else if (node && typeof node === 'object') {
    if (typeof node.type === 'function') walk(node.type(node.props), out);
    else { out.push(node); walk(node.children, out); }
  }
  return out;
}
const text = node => Array.isArray(node) ? node.map(text).join('')
  : !node || typeof node !== 'object' ? (typeof node === 'string' || typeof node === 'number' ? String(node) : '')
  : typeof node.type === 'function' ? text(node.type(node.props))
  : node.children.map(text).join('');
const label = node => text(node).trim();
const byText = (nodes, t) => nodes.find(n => label(n) === t);
// Botones a la vista (fuera de «Más») y dentro de su menú; el «Más» que lo abre cuenta como vista.
// `tree` ya viene aplanado por walk: cada nodo sale una sola vez.
function botones(tree) {
  const dentro = new Set(tree.filter(n => n.type === 'details').flatMap(d => walk(d.children)));
  const vistas = tree.filter(n => n.type === 'summary' || (n.type === 'button' && !dentro.has(n)));
  const menu = tree.filter(n => n.type === 'button' && dentro.has(n));
  return { vistas, menu, vistasTxt: vistas.map(label), menuTxt: menu.map(label), todo: vistas.concat(menu).map(label) };
}
// Lo que recibe un clic dentro de «Más»: cierra el menú y llama a la acción.
const clic = { currentTarget: { closest: () => ({ open: true }) } };

// ── GestionVisita ──
const HECHA = { _idx: 2, ID_VISITA: 'V2', RADICADO: '20261234567', 'ESTADO VISITA': 'COMPLETADO', 'VISITADOR(ES)': 'LUIS' };
const VIVA = { _idx: 3, ID_VISITA: 'V3', RADICADO: '20261234567', 'ESTADO VISITA': 'PENDIENTE', 'VISITADOR(ES)': '' };

function mountGestion({ filas, onNuevaVisita }) {
  const React = fakeReact(), calls = [];
  const acciones = {
    datos: filas, busyFila: null, haciendo: '', asignandoFila: null,
    setAsignandoFila: value => { acciones.asignandoFila = value; calls.push(['setAsignandoFila', value]); },
    reabrir: idx => calls.push(['reabrir', idx]),
    completar: (idx, fecha) => calls.push(['completar', idx, fecha]),
    desasignar: f => calls.push(['desasignar', f]),
  };
  const ctx = vm.createContext({
    ...ui, React, ReactDOM: { createPortal: (...args) => args }, SlotGestionFV: null,
    Icon: { Check: 'Check', Edit: 'Edit', Chevron: 'Chevron' }, window: { dispatchEvent() {} },
    SESSION_V6: { leer: () => ADMIN }, usuario: ADMIN, puede: key => ui.puede(key, ADMIN),
  });
  vm.runInContext(gestionCode, ctx);
  const render = () => walk(React.mount(ctx.GestionVisita, { f: filas[0], todas: filas, inspectores: [], acciones, onNuevaVisita }));
  return { render, calls, botones: () => botones(render()) };
}

test('1. Completada sin otra visita viva y con onNuevaVisita: a la vista «+ Nueva visita» y «Más»; «Asignar nueva visita» y «Reabrir» dentro de «Más»', () => {
  const nuevas = [];
  const g = mountGestion({ filas: [HECHA], onNuevaVisita: (base, n) => nuevas.push([base, n]) });
  const { vistasTxt, menuTxt, vistas, menu } = g.botones();
  assert.deepEqual(vistasTxt, ['+ Nueva visita', 'Más']);
  assert.ok(menuTxt.includes('Asignar nueva visita') && menuTxt.includes('Reabrir'), menuTxt.join(' | '));
  byText(vistas, '+ Nueva visita').props.onClick();
  byText(menu, 'Asignar nueva visita').props.onClick(clic);
  byText(menu, 'Reabrir').props.onClick(clic);
  assert.deepEqual(nuevas, [[HECHA, 2]], 'el seguimiento se apoya en la última visita y será la N° 2');
  assert.deepEqual(g.calls, [['setAsignandoFila', 'nueva:2'], ['reabrir', 2]]);
});

test('2. Lo mismo sin onNuevaVisita: «Reabrir» y «Asignar nueva visita» quedan a la vista y no se repiten en «Más»', () => {
  const g = mountGestion({ filas: [HECHA], onNuevaVisita: undefined });
  const { vistasTxt, menuTxt, vistas } = g.botones();
  assert.deepEqual(vistasTxt, ['Reabrir', 'Asignar nueva visita', 'Más']);
  assert.ok(!menuTxt.includes('Reabrir') && !menuTxt.includes('Asignar nueva visita'), menuTxt.join(' | '));
  byText(vistas, 'Reabrir').props.onClick();
  byText(vistas, 'Asignar nueva visita').props.onClick();
  assert.deepEqual(g.calls, [['reabrir', 2], ['setAsignandoFila', 'nueva:2']]);
});

test('3. Completada con otra visita viva del caso: ni «Nueva visita» ni «Asignar nueva visita» ni «Reabrir»', () => {
  for (const onNuevaVisita of [undefined, () => {}]) {
    const { todo } = mountGestion({ filas: [HECHA, VIVA], onNuevaVisita }).botones();
    assert.deepEqual(todo.filter(t => /Nueva visita|Reabrir/.test(t)), []);
  }
});

test('4. Iniciada: «Completar» lleno solo sin faltantes; «Desasignar» en «Más»', () => {
  const iniciada = { ...HECHA, 'ESTADO VISITA': 'INICIADO', 'FECHA ASIGNACION VISITA': '07/04/2027' };
  const llena = { ...iniciada, LINK_XLSX_ACTA: 'x', LINK_REGISTRO_FOTOS: 'x' };
  assert.ok(ui.entregablesFaltantes(iniciada).length && !ui.entregablesFaltantes(llena).length);
  const a = mountGestion({ filas: [iniciada] }), b = mountGestion({ filas: [llena] });
  const A = a.botones(), B = b.botones();
  assert.deepEqual(A.vistasTxt, ['Completar', 'Más']);
  assert.deepEqual(B.vistasTxt, ['Completar', 'Más']);
  assert.equal(byText(A.vistas, 'Completar').props.className, 'vc-btn');
  assert.equal(byText(B.vistas, 'Completar').props.className, 'vc-btn vc-btn-cta');
  assert.ok(A.menuTxt.includes('Desasignar'), A.menuTxt.join(' | '));
  byText(A.vistas, 'Completar').props.onClick();
  byText(A.menu, 'Desasignar').props.onClick(clic);
  assert.deepEqual(a.calls, [['completar', 2, '07/04/2027'], ['desasignar', iniciada]]);
});

// ── AudienciaOrdenDC ──
// El caso leído por documentosDelCaso, sin audiencia; la cita la sabe la ficha (prop `cita`).
function mountDC({ cita = null, viva = true }) {
  const React = fakeReact();
  const caso = { radicado: HECHA.RADICADO, direccion: 'CL 1 # 2-3', audiencia: null, personas: [], documentos: [] };
  const ctx = vm.createContext({
    ...ui, React, usuario: ADMIN, puede: key => ui.puede(key, ADMIN), FilaFV: 'FilaFV',
    window: { addEventListener() {}, removeEventListener() {} }, setTimeout: fn => fn(), clearTimeout() {},
    documentosDelCaso: async () => ({ caso }),
  });
  vm.runInContext(docsCode, ctx);
  const f = { _idx: 4, ID_VISITA: 'V4', RADICADO: HECHA.RADICADO, 'DIRECCION INFRACCION': 'CL 1 # 2-3' };
  const render = () => walk(React.mount(ctx.AudienciaOrdenDC, { f, usuario: ADMIN, viva, completa: false, participa: false, cita, citaTxt: '', ordenEnFicha: false, accCita: null }));
  // Corre el efecto que lee el caso y deja llegar la respuesta.
  return { render, leer: async () => { render(); React.runEffects(); await new Promise(r => setImmediate(r)); } };
}
const notas = tree => tree.filter(n => n.type === 'p' && n.props.className === 'fv-nota').map(label);

test('5. Audiencia y orden sin cita: ni «Generar citación» ni «Orden preventiva», y el aviso de pedir primero', async () => {
  const d = mountDC({});
  await d.leer();
  const tree = d.render();
  const { todo } = botones(tree);
  assert.ok(!todo.includes('Generar citación') && !todo.includes('Orden preventiva'), todo.join(' | '));
  assert.deepEqual(notas(tree), ['Para la orden preventiva o la citación, primero programa la audiencia.']);
});

test('5b. Con cita: salen los dos botones y no el aviso', async () => {
  const d = mountDC({ cita: { fecha: '03/05/2027', hora: '9:00 a. m.' } });
  await d.leer();
  const tree = d.render();
  const { todo } = botones(tree);
  assert.ok(todo.includes('Generar citación') && todo.includes('Orden preventiva'), todo.join(' | '));
  assert.deepEqual(notas(tree).filter(t => /^Para la /.test(t)), []);
});

// ── PanelSeleccionInspector ──
const GENTE = [{ nombre: 'ANA', cargo: 'Inspectora', recibeVisitas: true }, { nombre: 'LUIS', cargo: 'Inspector', recibeVisitas: true }];
const HOY = '29/12/2026';
function mountPSI(rules) {
  const React = fakeReact(), calls = [];
  const ctx = vm.createContext({ ...ui, React, window: {}, hoyDDMMAAAA: () => HOY, leerConfigAgenda: async () => ({}) });
  vm.runInContext(normalizarEstado + '\n' + cardCode, ctx);
  const f = { _idx: 5, 'ESTADO VISITA': 'PENDIENTE' };
  const config = rules || { visitasPorInspector: 3 };
  const tree = walk(React.mount(ctx.PanelSeleccionInspector, {
    f, busy: false, abierto: true, inspectores: GENTE, rows: [],
    rules, accion: 'asignar', conFecha: false, conExpediente: false,
    onAsignar: (...args) => calls.push(args),
  }));
  return { tree: opciones(tree), calls, f, config };
}
const opciones = tree => tree.filter(n => n.type === 'button' && n.props.className === 'psi-op');
const filaDe = (b, tipo) => b.children.find(n => n && n.type === tipo);
const nombre = b => label(filaDe(filaDe(b, 'span'), 'b'));
const cargo = b => label(filaDe(filaDe(b, 'span'), 'small'));
const cupo = b => label(b.children.find(n => n && n.props.className === 'psi-cupo'));

test('6. Panel de inspectores: cada persona es un botón con su nombre, su cargo y su cupo', () => {
  const rules = { visitasPorInspector: 3 };
  const { tree: ops, calls, f, config } = mountPSI(rules);
  assert.deepEqual(ops.map(nombre), [ui.nombrePropio('ANA'), ui.nombrePropio('LUIS')]);
  assert.deepEqual(ops.map(cargo), ['· Inspectora', '· Inspector']);
  assert.deepEqual(ops.map(cupo), ['0 de 3', '0 de 3']);
  assert.ok(ops.every(b => b.props.disabled === false));
  ops[1].props.onClick();
  assert.deepEqual(calls, [[5, 'LUIS', f, HOY, '', config]], 'tocar a alguien asigna esa fila a su nombre, hoy, con los cupos leídos');
});

test('6b. Sin cupo configurado va deshabilitado con el motivo; un día bloqueado, igual', () => {
  const sinCupo = mountPSI(null).tree;
  assert.ok(sinCupo.every(b => b.props.disabled === true));
  assert.deepEqual(sinCupo.map(cupo), ['Consultando cupos…', 'Consultando cupos…']);
  const bloqueo = { inspector: 'LUIS', desde: HOY, hasta: HOY, motivo: 'Capacitación' };
  const [ana, luis] = mountPSI({ visitasPorInspector: 3, bloqueos: [bloqueo] }).tree;
  assert.equal(ana.props.disabled, false);
  assert.equal(cupo(ana), '0 de 3');
  assert.equal(luis.props.disabled, true);
  assert.equal(luis.props.title, ui.textoBloqueoDia(bloqueo));
  assert.equal(cupo(luis), ui.textoBloqueoDia(bloqueo));
});
