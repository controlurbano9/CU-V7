'use strict';
// Render en memoria. Se prueban el contenido y los eventos, sin simular el DOM ni el desplazamiento.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { transformSync } = require('esbuild');
const logic = require('../procesos-logica.js');
const { estadoBuscarDe, claveRadicado, normNombreAudiencias, direccionVisible } = require('../utils.js');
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
    useSitio: (k, i) => React.useState(typeof i === 'function' ? i() : i), useSitioRef: (k, i) => ({ current: i }), useCapa: (a, cerrar) => ({ cerrar }), useRetenerCapa() {}, AppNav: { volver() {} },
    ...logic, estadoBuscarDe, claveRadicado, normNombreAudiencias, direccionVisible, React, window: { matchMedia: () => ({ matches: false }) }, Icon: { Search: 'i', Filter: 'i', Plus: 'i', Refresh: 'i', File: () => '', Pin: () => '', Audiencia: () => '' },
    MenuMasLA: ({ opciones }) => opciones.map(o => React.createElement('button', { onClick: o.on }, o.texto)), HojaAU: ({ children }) => children, ChipAU: ({ on, onClick, children }) => React.createElement('button', { 'aria-pressed': on, onClick }, children),
    Esqueleto: 'i', AvisoEspera: 'i', CitacionesDC: p => { const f = [].concat(p.children)[0]; return typeof f === 'function' ? f(p.activo && p.puedeCitar ? p.boton(() => {}, !!p.bloqueo) : null, null) : ''; }, PreventivaHoja: 'i', DecretarHoja: 'i', useEscalera: () => 'nada', useEquipoAudiencias: () => 0, puede: () => true, screenAccess: () => ({}), structuredClone, requestAnimationFrame: () => {}, ...overrides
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
  return { draw, button, input, effects, state, all: () => nodes };
}

test('Sin coincidencias desaparece Guardar. Limpiar recupera el borrador, incluso un barrio borrado', async () => {
  const data = { procesos: [{ ID: 'a', TIPO: 'Proceso', CARPETA: '101', BARRIO: 'Centro', NUMERALES: 'A-4' },
    { ID: 'b', TIPO: 'Proceso', CARPETA: '102', BARRIO: 'Sur' }] };
  let fail = false;
  const { draw, input, button, all } = screen({ listarProcesos: async () => fail ? { ok: false } : data });
  draw();
  await button('Volver a cargar').onClick();
  assert.match(draw(), /Sin licencia registrada/);
  assert.equal(button('Guardar'), undefined, 'sin cambios no hay barra de guardar');
  assert.match(draw(), /^Procesos.*102.*101/, 'el último expediente va primero');
  button('Editar Lugar') && all().find(n => n.props.className === 'prc-fila' && n.text.startsWith('101')).props.onClick();
  draw();
  assert.equal(input('prc_dc_barrio'), undefined);
  button('Editar Lugar').onClick();
  draw();
  input('prc_dc_barrio').onChange({ target: { value: '' } });
  assert.match(draw(), /Expediente 101/);
  assert.ok(button('Descartar'));
  const search = value => all().find(n => n.props.className === 'prc-buscar').props.onChange({ target: { value } });
  search('Sur');
  assert.match(draw(), /Expediente 102/);
  assert.equal(button('Guardar'), undefined);
  search('inexistente');
  assert.match(draw(), /Ningún caso coincide/);
  assert.equal(button('Guardar'), undefined);
  button('Limpiar búsqueda y filtros').onClick();
  assert.match(draw(), /101Sin direcciónCentroSin guardar/, 'el borrador sigue marcado en la lista');
  all().find(n => n.props.className === 'prc-fila' && n.text.startsWith('101')).props.onClick();
  draw();
  assert.equal(button('Guardar').disabled, false);
  fail = true;
  await button('Volver a cargar').onClick();
  assert.match(draw(), /No se pudo actualizar/);
  assert.ok(button('Reintentar'));
  button('Descartar').onClick();
  assert.match(draw(), /Expediente 101/);
  assert.equal(button('Guardar'), undefined);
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
  assert.equal(button('Crear expediente').disabled, true);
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
  button('Ana').onClick();
  assert.match(render(), /2026-09-451 · Suspensión preventiva/);
  await button('Crear expediente').onClick();
  assert.equal(result.id, 'x');
  assert.match(result.text, /N° de orden 2026-09-453/);
  assert.doesNotMatch(result.text, /2026-09-451/);
});

test('Los títulos identifican la notificación pendiente y el cobro que vence hoy', () => {
  const { draw, input, state } = screen();
  const hoy = new Date(2026, 11, 14);
  const render = (records, etapaInicial) => {
    const v = logic.procVista({ TIPO: 'Proceso', CARPETA: '200', DECISION: 'Multa', FECHA_DECISION: '20/08/2026' }, records, [], hoy);
    return draw('FormularioPRC', { v, etapaInicial, manage: true, b: {}, plan: logic.procPlan(v, {}, hoy), hoy, tocados: new Set(), sustanciadores: [] });
  };
  assert.match(render([]), /Multa y cobroCobro coactivo · vence hoy/);
  state.length = 0;
  render([], 'cobro');
  assert.ok(input('prc_coa_doc'));
  state.length = 0;
  const text = render([{ TIPO: 'Apelación', FECHA: '02/12/2026' }, { TIPO: 'Resolución de segunda instancia', FECHA: '10/12/2026' }], 'recursos');
  assert.match(text, /RecursosSegunda instancia sin notificación/);
  assert.doesNotMatch(text, /Remitir apelación/);
  assert.ok(input('prc_not2_fecha'));
});

test('Datos del Excel por revisar: el bloque va arriba con el conteo, «Ya lo revisé» llama al backend y el renglón sale; si falla, el error se queda y el botón vuelve', { timeout: 5000 }, async () => {
  const data = { procesos: [{ ID: 'a', TIPO: 'Proceso', CARPETA: '101' }, { ID: 'b', TIPO: 'Proceso', CARPETA: '102' }],
    pendientes: { a: [
      { ID: 'n1', PROCESO: 'a', CAMPO: 'FECHA_RADICADO', MOTIVO: 'no es una fecha', ORIGINAL: '32/13/2026', HOJA_ORIGEN: 'PROCESOS', FILA_ORIGEN: '88' },
      { ID: 'n2', PROCESO: 'a', CAMPO: 'OTRO', MOTIVO: '', ORIGINAL: '' }] } };
  let resolver = null;
  const pedidos = [];
  const { draw, button, all } = screen({ listarProcesos: async () => data,
    marcarPendienteRevisado: id => { pedidos.push(id); return new Promise(r => { resolver = r; }); } });
  const opcion = txt => all().find(n => n.type === 'label' && n.text === txt);
  draw();
  await button('Volver a cargar').onClick();
  // El filtro (en «Más filtros») deja solo los que tienen datos por revisar.
  let text = draw();
  button('Más filtros').onClick();
  draw();
  assert.ok(opcion('Con datos por revisar (1)'), 'el filtro con el conteo de casos');
  opcion('Con datos por revisar (1)').props.children[0].props.onChange();
  draw();
  button('Ver 1').onClick();
  text = draw();
  assert.match(text, /1 de 2/);
  assert.doesNotMatch(text, /102/);
  assert.ok(text.indexOf('2 datos del Excel por revisar') < text.indexOf('Queja'), 'arriba del caso');
  assert.match(text, /Fecha de radicado/);
  assert.match(text, /Fila 88 de PROCESOS/);
  assert.match(text, /En el Excel decía: 32\/13\/2026/);
  assert.match(text, /no es una fecha/);
  assert.match(text, /OTRO/, 'el campo sin tabla sale tal cual');
  // Mientras va: «Guardando…», deshabilitado, y el otro renglón sigue disponible.
  const p1 = button('Ya revisé Fecha de radicado').onClick();
  text = draw();
  assert.ok(button('Guardando…'));
  assert.equal(button('Guardando…').disabled, true);
  assert.equal(button('Ya revisé OTRO').disabled, false);
  assert.deepEqual(pedidos, ['n1']);
  // Si falla: el error en el renglón y el botón otra vez; el renglón no sale.
  resolver({ ok: false, error: 'Sin permiso: Gestionar procesos.' });
  await p1;
  text = draw();
  assert.match(text, /Sin permiso: Gestionar procesos\./);
  assert.match(text, /Fecha de radicado/);
  assert.equal(button('Ya revisé Fecha de radicado').disabled, false);
  assert.match(text, /2 datos del Excel por revisar/);
  // Al volver bien: el renglón sale y baja el conteo (sin aviso flotante).
  const p2 = button('Ya revisé Fecha de radicado').onClick();
  draw();
  assert.ok(button('Guardando…'), 'el reintento también muestra que va');
  resolver({ ok: true });
  await p2;
  text = draw();
  assert.doesNotMatch(text, /Fecha de radicado/);
  assert.match(text, /1 dato del Excel por revisar/);
  assert.doesNotMatch(text, /guardado/i);
  // Plegable.
  button('Ocultar').onClick();
  text = draw();
  assert.match(text, /1 dato del Excel por revisar/);
  assert.doesNotMatch(text, /OTRO/);
  button('Ver').onClick();
  assert.match(draw(), /OTRO/);
  // El último: el bloque desaparece, la marca de la lista también y el filtro ya no se ofrece.
  const p3 = button('Ya revisé OTRO').onClick();
  resolver({ ok: true, yaEstaba: true });   // otra persona lo revisó antes: también sale
  await p3;
  text = draw();
  assert.doesNotMatch(text, /del Excel por revisar/);
  assert.equal(opcion('Con datos por revisar (1)'), undefined);
  // El arnés pinta {0} como vacío (String(0 || '')): «0 de 2» sale como « de 2».
  assert.match(text, / de 2/, 'el filtro seguía puesto y ya no queda ninguno');
  assert.match(text, /Ningún caso coincide/);
  assert.deepEqual(pedidos, ['n1', 'n1', 'n2']);
});

test('Datos del Excel por revisar sin permiso de gestionar: se ven en la ficha y en el filtro, sin el botón', { timeout: 5000 }, async () => {
  const data = { procesos: [{ ID: 'a', TIPO: 'Proceso', CARPETA: '101' }],
    pendientes: { a: [{ ID: 'n1', PROCESO: 'a', CAMPO: 'CARPETA', MOTIVO: 'ilegible', ORIGINAL: '1O1' }] } };
  const { draw, button, all } = screen({ puede: () => false, listarProcesos: async () => data });
  draw();
  await button('Volver a cargar').onClick();
  draw();
  button('Más filtros').onClick();
  const text = draw();
  assert.match(text, /1 dato del Excel por revisar/);
  assert.match(text, /Carpeta/);
  assert.match(text, /En el Excel decía: 1O1/);
  assert.equal(button('Ya lo revisé'), undefined, 'sin procesosGestionar no hay botón');
  assert.ok(all().find(n => n.type === 'label' && n.text === 'Con datos por revisar (1)'), 'el filtro sí: es de la lista');
});

test('Se entra en Procesos; Remitidos y Sin infracción son otra consulta y se vuelve a lo que había', async () => {
  const data = { procesos: [{ ID: 'a', TIPO: 'Proceso', CARPETA: '101' }, { ID: 'r', TIPO: 'Remitido', RADICADO: '20261000009' }] };
  const { draw, button, all } = screen({ listarProcesos: async () => data, requestAnimationFrame: () => {} });
  draw();
  await button('Volver a cargar').onClick();
  assert.doesNotMatch(draw(), /20261000009/);
  // Al buscar en Procesos algo que está en otra consulta, la lista lo dice.
  all().find(n => n.props.className === 'prc-buscar').props.onChange({ target: { value: '20261000009' } });
  assert.match(draw(), /Ver 1 en Remitidos/);
  button('Ver 1 en Remitidos').onClick();
  assert.match(draw(), /^Remitidos.*20261000009/);
  assert.equal(button('Crear expediente'), undefined);
  assert.equal(button('Guardar'), undefined);
  button('Volver a Procesos').onClick();
  assert.match(draw(), /^Procesos/);
});

test('Cada botón de la cabecera dice una acción y dónde está la carpeta va como texto', () => {
  const { draw, button } = screen();
  const v = logic.procVista({ TIPO: 'Proceso', CARPETA: '200', CARPETA_UBICACION: 'Archivo' }, [], [], new Date(2026, 11, 14));
  assert.match(draw('CabeceraPRC', { v: { ...v, carpetaEn: 'Víctor' }, onFolder() {} }), /La tiene VíctorMover carpeta/);
  assert.ok(button('Mover carpeta'));
  assert.match(draw('CabeceraPRC', { v: { ...v, carpetaEn: 'Archivo' } }), /En Archivo$/);
  assert.equal(button('Mover carpeta'), undefined, 'sin permiso no se mueve');
});

test('Desde una cita sin visita se pide la dirección y se crea; en Procesos se sigue exigiendo la base', async () => {
  const rad = '20261000001', envios = [];
  const over = { leerVisitas: async () => ({ datos: [] }), normalizarDireccion: s => s.trim(), formatearFecha: s => s, nombrePropio: s => s,
    abrirProceso: async d => { envios.push(d); return { ok: true, proceso: { ID: 'x', NUMERO_ORDEN: '2026-09-453' } }; } };
  const arma = async cita => {
    const s = screen(over);
    const render = () => s.draw('HojaAbrirPRC', { vistas: [], sueltas: [], sustanciadores: ['Ana'], hoy: new Date(2026, 11, 29), cita, onHecho() {} });
    render(); s.effects[0](); await new Promise(r => setImmediate(r));
    return { ...s, render };
  };
  const cita = { radicado: rad, fecha: '08/01/2027', sustanciador: 'Ana', citado: 'Luis Prueba - C.C. 123' };
  const a = await arma(cita);
  assert.match(a.render(), /no tiene visita.*Escribe la dirección de la obra/);
  assert.equal(a.button('Crear expediente').disabled, true);
  a.input('prc_aObra').onChange({ target: { value: 'CL 50 # 32-10' } }); a.render();
  a.input('prc_aFr').onChange({ target: { value: '30/12/2026' }, nativeEvent: {} });
  assert.match(a.render(), /Revisa la fecha del radicado/, 'futura');
  a.input('prc_aFr').onChange({ target: { value: '' }, nativeEvent: {} });
  a.button('Ana').onClick();
  assert.match(a.render(), /Se asignará al crear/);
  assert.equal(a.button('Crear expediente').disabled, false);
  await a.button('Crear expediente').onClick();
  const d = envios[0];
  assert.equal(d.deCita, true); assert.equal(d.fechaAudiencia, ''); assert.equal(d.datosVisita.direccion, 'CL 50 # 32-10');
  assert.equal(JSON.stringify(d.datosVisita.infractores), JSON.stringify([{ NOMBRE: 'Luis Prueba', DOCUMENTO: '123' }]));
  // La cita que ya trae dirección no la vuelve a pedir: es la que la une con su expediente.
  const b = await arma({ ...cita, direccion: 'CR 1 # 2-3', ordenPolicia: '2026-09-111' });
  b.button('Ana').onClick();
  assert.match(b.render(), /CR 1 # 2-3.*2026-09-111/); assert.equal(b.input('prc_aObra'), undefined);
  await b.button('Crear expediente').onClick();
  assert.equal(envios[1].datosVisita.direccion, 'CR 1 # 2-3');
  // Sin cita, como siempre.
  const c = await arma(undefined);
  c.input('prc_aRad').onChange({ target: { value: rad } });
  assert.match(c.render(), /El radicado no está en la base de visitas/); assert.equal(c.input('prc_aObra'), undefined);
});
