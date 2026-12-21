'use strict';
// Render en memoria. Se prueban el contenido y los eventos, sin simular el DOM ni el desplazamiento.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { transformSync } = require('esbuild');
const logic = require('../procesos-logica.js');
const code = transformSync(fs.readFileSync(require.resolve('../procesos.jsx'), 'utf8'), { loader: 'jsx' }).code;

function screen(overrides = {}) {
  let cursor, nodes;
  const state = [], effects = [];
  const React = {
    useState(initial) {
      const i = cursor++;
      if (!(i in state)) state[i] = initial;
      return [state[i], next => { state[i] = typeof next === 'function' ? next(state[i]) : next; }];
    },
    useRef: current => ({ current }), useMemo: fn => fn(), useEffect(fn) { effects.push(fn); }, useLayoutEffect() {},
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } })
  };
  const context = {
    ...logic, React, window: { matchMedia: () => ({ matches: false }) }, Icon: { Plus: 'i', Refresh: 'i' },
    Esqueleto: 'i', puede: () => true, screenAccess: () => ({}), structuredClone, ...overrides
  };
  vm.runInNewContext(code, context);
  function render(element) {
    if (Array.isArray(element)) return element.map(render).join('');
    if (!element || typeof element !== 'object') return String(element || '');
    const { type, props } = element;
    if (typeof type === 'function') return render(type(props));
    if (props.hidden) return '';
    const text = render(props.children);
    nodes.push({ type, props, text });
    return text;
  }
  function draw(name = 'ProcesosScreen', props = {}) {
    cursor = 0;
    nodes = [];
    return render(context[name](props));
  }
  const button = text => nodes.find(n => n.type === 'button' && (n.text === text || n.props['aria-label'] === text))?.props;
  const input = id => nodes.find(n => n.props.id === id)?.props;
  return { draw, button, input, effects, all: () => nodes };
}

test('Sin coincidencias desaparece Guardar. Limpiar recupera el borrador, incluso un barrio borrado', async () => {
  const data = { procesos: [{ ID: 'a', TIPO: 'Proceso', CARPETA: '101', BARRIO: 'Centro', NUMERALES: 'A-4' },
    { ID: 'b', TIPO: 'Proceso', CARPETA: '102', BARRIO: 'Sur' }] };
  let fail = false;
  const { draw, input, button, all } = screen({ listarProcesos: async () => fail ? { ok: false } : data });
  draw();
  await button('Volver a cargar').onClick();
  assert.match(draw(), /No hay licencia registrada/);
  assert.equal(input('prc_dc_barrio'), undefined);
  button('Editar Lugar').onClick();
  draw();
  input('prc_dc_barrio').onChange({ target: { value: '' } });
  assert.match(draw(), /Exp. 101 · Sin guardar/);
  assert.ok(button('Descartar'));
  const search = value => all().find(n => n.props.className === 'prc-buscar').props.onChange({ target: { value } });
  search('Sur');
  assert.match(draw(), /Exp. 102 · Sin cambios/);
  assert.equal(button('Guardar').disabled, true);
  search('inexistente');
  assert.match(draw(), /Ningún caso coincide/);
  assert.equal(button('Guardar'), undefined);
  button('Limpiar búsqueda y filtros').onClick();
  assert.match(draw(), /Exp. 101 · Sin guardar/);
  assert.equal(button('Guardar').disabled, false);
  fail = true;
  await button('Volver a cargar').onClick();
  assert.match(draw(), /No se pudo actualizar/);
  assert.ok(button('Reintentar'));
  button('Descartar').onClick();
  assert.match(draw(), /Exp. 101 · Sin cambios/);
});

test('Nuevo expediente empieza sin fecha, ofrece Hoy y distingue consulta fallida de radicado ausente', async () => {
  let failed = true;
  const { draw, button, input, effects } = screen({ leerVisitas: async () => failed ? { ok: false } : { datos: [] } });
  const render = () => draw('HojaAbrirPRC', { vistas: [], sueltas: [], sustanciadores: [], hoy: new Date(2026, 11, 21) });
  assert.match(render(), /Escribe el radicado para comprobar la orden/);
  assert.equal(input('prc_aFa').value, '');
  button('Hoy').onClick();
  input('prc_aRad').onChange({ target: { value: '20261000001' } });
  assert.match(render(), /Buscando el radicado/);
  assert.equal(input('prc_aFa').value, '21/12/2026');
  effects[0]();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(render(), /No se pudo consultar/);
  assert.doesNotMatch(render(), /no está en la base/);
  assert.equal(button('Abrir expediente').disabled, true);
  failed = false;
  await button('Reintentar').onClick();
  assert.match(render(), /no está en la base/);
});

test('Las actas importadas conservan su número y las demás se leen por fecha', () => {
  const { draw } = screen();
  const rs = [{ tipo: 'Acta de ejecutoria', fecha: '02/12/2026', por: 'IMPORTACIÓN' },
    { tipo: 'Acta de ejecutoria', fecha: '03/12/2026', numero: '2026-09-100' }];
  const text = draw('ListaRecPRC', { rs, sinNombre: true });
  assert.match(text, /Acta del 02\/12\/2026/);
  assert.match(text, /Registro importado/);
  assert.match(text, /Acta N° 2026-09-100 del 03\/12\/2026/);
});

test('Deshacer repone la persona y mantiene las demás ediciones del expediente', async () => {
  const data = { procesos: [{ ID: 'a', TIPO: 'Proceso', CARPETA: '101', BARRIO: 'Centro' }],
    personas: { a: [{ ID: '1', ROL: 'Quejoso', NOMBRE: 'Ana' }, { ID: '2', ROL: 'Presunto infractor', NOMBRE: 'Luis' }] } };
  const { draw, button, input } = screen({ listarProcesos: async () => data });
  draw();
  await button('Volver a cargar').onClick();
  draw();
  button('Editar Personas').onClick();
  draw();
  input('prc_pk_i_0_nombre').onChange({ target: { value: 'Luis Pérez' } });
  draw();
  button('Quitar a Ana').onClick();
  draw();
  assert.equal(button('Guardar').disabled, true);
  button('Deshacer').onClick();
  draw();
  assert.equal(input('prc_pk_q_0_nombre').value, 'Ana');
  assert.equal(input('prc_pk_i_0_nombre').value, 'Luis Pérez');
  assert.equal(button('Guardar').disabled, false);
});

test('La apertura confirma la orden devuelta por el servidor aunque difiera de la previsión', async () => {
  const rad = '20261000001';
  const { draw, button, input, effects } = screen({
    leerVisitas: async () => ({ datos: [{ RADICADO: rad }] }),
    abrirProceso: async () => ({ ok: true, proceso: { ID: 'x', NUMERO_ORDEN: '2026-09-453' } })
  });
  const orders = [{ RADICADO: rad, TIPO: 'Suspensión preventiva', NUMERO_ACTO: '2026-09-451' }];
  let result;
  const render = () => draw('HojaAbrirPRC', { vistas: [], sueltas: orders, sustanciadores: ['Ana'],
    hoy: new Date(2026, 11, 21), onHecho: (id, text) => { result = { id, text }; } });
  render();
  effects[0]();
  await new Promise(resolve => setImmediate(resolve));
  input('prc_aRad').onChange({ target: { value: rad } });
  button('Hoy').onClick();
  input('prc_aSus').onChange({ target: { value: 'Ana' } });
  assert.match(render(), /2026-09-451 · Suspensión preventiva/);
  await button('Abrir expediente').onClick();
  assert.equal(result.id, 'x');
  assert.match(result.text, /N° de orden 2026-09-453/);
  assert.doesNotMatch(result.text, /2026-09-451/);
});

test('Los títulos identifican la notificación pendiente y el cobro que vence hoy', () => {
  const { draw, input } = screen();
  const hoy = new Date(2026, 11, 14);
  const render = records => {
    const v = logic.procVista({ TIPO: 'Proceso', CARPETA: '200', DECISION: 'Multa', FECHA_DECISION: '20/08/2026' }, records, [], hoy);
    return draw('FormularioPRC', { v, b: {}, plan: logic.procPlan(v, {}, hoy), hoy, tocados: new Set(), sustanciadores: [] });
  };
  assert.match(render([]), /Multa y cobroCobro coactivo · vence hoy/);
  assert.ok(input('prc_coa_doc'));
  const text = render([{ TIPO: 'Apelación', FECHA: '02/12/2026' }, { TIPO: 'Resolución de segunda instancia', FECHA: '10/12/2026' }]);
  assert.match(text, /RecursosSegunda instancia sin notificación/);
  assert.doesNotMatch(text, /Remitir apelación/);
  assert.ok(input('prc_not2_fecha'));
});
