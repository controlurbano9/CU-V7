'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ui = require('../utils.js');

const fila = { _idx: 7, RADICADO: '20261010101', ID_VISITA: 'V7', COMUNA: '7',
  'FECHA RADICADO': '05/04/2027',
  'ESTADO VISITA': 'PENDIENTE', 'VISITADOR(ES)': 'LUIS', 'FECHA ASIGNACION VISITA': '7/4/2027' };
const cambio = { inspector: 'ANA', fecha: '08/04/2027' };
const antes = { estado: 'PENDIENTE', visitador: 'LUIS', fecha: '07/04/2027' };
const despues = { estado: 'ASIGNADO', visitador: 'ANA', fecha: cambio.fecha };
const libre = { estado: 'PENDIENTE', visitador: '', fecha: '' };

test('el constructor protege cada operación y su inversa con la identidad y el estado esperado', () => {
  const pendiente = { ...fila, 'VISITADOR(ES)': '', 'FECHA ASIGNACION VISITA': '' };
  const asignada = { ...fila, 'ESTADO VISITA': 'ASIGNADO' };
  const iniciada = { ...fila, 'ESTADO VISITA': 'INICIADA' };
  for (const [f, operacion, conocido] of [
    [pendiente, cambio, despues], [asignada, cambio, despues],
    [asignada, { ...cambio, inspector: 'LUIS' }, { ...despues, visitador: 'LUIS' }],
    [asignada, { quitar: true }, libre], [iniciada, cambio, null], [iniciada, { quitar: true }, null],
  ]) {
    const plan = ui.planAsignacionVisita(f, operacion);
    assert.deepEqual(plan.payload.conocido, ui.conocidoDeFila(f));
    assert.equal(plan.payload.accion, operacion.quitar ? 'desasignarRadicado' : 'asignarRadicado');
    if (conocido) assert.deepEqual(plan.deshacer.conocido, conocido);
    else assert.equal(plan.deshacer, null);
    for (const p of [plan.payload, plan.deshacer].filter(Boolean)) {
      assert.equal(p.fila, fila._idx);
      assert.equal(p.radicadoConocido, fila.RADICADO);
      assert.equal(p.idVisita, fila.ID_VISITA);
    }
  }
  assert.ok(ui.planAsignacionVisita(null, cambio).bloqueo);
  assert.ok(ui.planAsignacionVisita(fila, { fecha: cambio.fecha }).bloqueo);
  assert.ok(ui.planAsignacionVisita(fila, { ...cambio, fecha: '31/02/2027' }).bloqueo);
  assert.ok(ui.planAsignacionVisita({ ...asignada, DILIGENCIA: 'INSPECCIÓN AL LUGAR' }, cambio).bloqueo);
});

test('F06 ocupa su día, figura como asignada y no se ofrece de nuevo en Por agendar', () => {
  const datos = [fila];
  const caso = ui.buscarCasos(datos, fila.RADICADO).casos[0];
  assert.equal(ui.accionAgendarCaso(caso, 'ADMIN').accion, 'mover');
  assert.deepEqual(ui.valoresEdicionHoja(fila), { inspector: 'LUIS', fecha: antes.fecha, hora: '' });
  assert.equal(ui.candidatasAgenda(datos, new Date(2027, 3, 5)).totalPendientes, 0);
  assert.equal(ui.filasListaAgenda(datos)[0].estado, 'asignada');
  assert.equal(ui.filasProgramadasDesdeHoja(datos, '06/04/2027')[0].estado, 'asignada');
  assert.equal(ui.pasaFiltroAgenda(fila, { estado: 'asignada', inspector: 'LUIS' }), true);
  assert.equal(ui.semanaEquipo(datos, new Date(2027, 3, 5), ['LUIS']).filas[0].dias[2].total, 1);
  assert.equal(ui.filaRefleja(fila, { inspector: '', fecha: '' }), false);
  assert.deepEqual(ui.conocidoDeFila(fila), antes);
  for (const parcial of [{ 'VISITADOR(ES)': '  ' }, { 'FECHA ASIGNACION VISITA': '' }]) {
    const f = { ...fila, ...parcial };
    assert.equal(ui.accionAgendarCaso({ visitas: [f] }, 'ADMIN').accion, 'agendar');
    assert.deepEqual(ui.valoresEdicionHoja(f), { inspector: '', fecha: '', hora: '' });
    assert.equal(ui.planQuitarAsignacionHoja(f), null);
    assert.equal(ui.candidatasAgenda([f], new Date(2027, 3, 5)).totalPendientes, 1);
  }
});

test('F06 conserva el estado leído y Deshacer recupera inspector y día al mover o quitar', () => {
  const mover = ui.planGuardadoHoja(fila, cambio, [fila], 'ADMIN');
  const quitar = ui.planQuitarAsignacionHoja(fila);
  assert.equal(quitar.payload.accion, 'desasignarRadicado');
  for (const plan of [mover, quitar, ui.planQuitarAsignacionHoja(fila, antes)]) {
    assert.deepEqual(plan.payload.conocido, antes);
    assert.equal(plan.deshacer.accion, 'asignarRadicado');
    assert.equal(plan.deshacer.inspector, 'LUIS');
    assert.equal(plan.deshacer.fechaAsignacion, antes.fecha);
    assert.deepEqual(plan.deshacer.conocido, plan === mover ? despues : libre);
  }
});

// Ejecutar los manejadores reales de las pantallas con red y estado simulados.
function funciones(archivo, nombres) {
  const fuente = fs.readFileSync(path.join(__dirname, '..', archivo), 'utf8');
  return nombres.map(nombre => {
    const patron = new RegExp('^( *)(?:async )?function ' + nombre + '\\([\\s\\S]*?\\n\\1\\}', 'm');
    const encontrada = patron.exec(fuente);
    assert.ok(encontrada, nombre);
    return encontrada[0];
  }).join('\n');
}
const envio = funciones('visita-card.jsx', ['enviarAsignacionVisita', 'avisarErrorAsignacion']);
const semana = funciones('semana-visitas.jsx', ['moverDeDia', 'aplicarMovimiento']);
const agenda = funciones('programacion.jsx', ['enviar', 'guardarFila', 'recargarConflicto', 'deshacerFilas', 'deshacerFila']);

test('Semana mueve y deshace con el día recién guardado como conocido', async () => {
  const pedidos = [];
  let deshacer;
  const ctx = vm.createContext({ ...ui, datosEf: [], rules: {}, setAjustes() {}, setAviso() {}, invalidarCache() {},
    mostrarAviso: (_, fn) => { deshacer = fn; },
    gasPost: async p => { pedidos.push(p); return { ok: true }; } });
  vm.runInContext(envio + '\n' + semana, ctx);
  const f = { ...fila, 'ESTADO VISITA': 'ASIGNADO' };
  await ctx.moverDeDia(f, new Date(2027, 3, 8));
  await deshacer();
  assert.deepEqual(pedidos.map(p => p.fechaAsignacion), [cambio.fecha, antes.fecha]);
  assert.deepEqual(pedidos[0].conocido, ui.conocidoDeFila(f));
  assert.deepEqual(pedidos[1].conocido, { ...despues, visitador: 'LUIS' });
});

test('Semana descarta la fecha local y recarga una vez ante conflicto al mover o deshacer', async () => {
  for (const alDeshacer of [false, true]) {
    let ajustes = { 8: { orden: 'otro' } }, deshacer, intentos = 0;
    const pasos = [];
    const ctx = vm.createContext({ ...ui,
      datosEf: [], rules: {}, setAjustes: aplicar => { ajustes = aplicar(ajustes); }, setAviso: () => { deshacer = null; },
      mostrarAviso: (_, fn) => { deshacer = fn; },
      gasPost: async () => {
        intentos++;
        if (!alDeshacer) return { ok: false, conflicto: true };
        if (intentos === 1) return { ok: true };
        throw Object.assign(new Error('cambió'), { respuesta: { conflicto: true } });
      },
      invalidarCache: clave => pasos.push(clave),
      onRecargar: () => { assert.equal(ajustes[7], undefined); pasos.push('recarga'); },
      appAlert: async texto => pasos.push(texto),
    });
    vm.runInContext(envio + '\n' + semana, ctx);
    await ctx.moverDeDia({ ...fila, 'ESTADO VISITA': 'ASIGNADO' }, new Date(2027, 3, 8));
    if (alDeshacer) { pasos.length = 0; await deshacer(); }
    assert.equal(deshacer, null);
    assert.equal(ajustes[8].orden, 'otro');
    assert.deepEqual(pasos, ['visitas', 'recarga', ui.avisoConflictoAsignacion({ conflicto: true })]);
  }
});

test('un refresco con el panel abierto no sustituye lo que vio la persona al elegir Mover', () => {
  const actual = { ...fila, 'VISITADOR(ES)': 'MARTA', 'FECHA ASIGNACION VISITA': '09/04/2027' };
  let enviado;
  const ctx = vm.createContext({ ...ui, rol: 'ADMIN', usuario: { rol: 'ADMIN' }, d0: [actual], ov: {}, bloqueos: [],
    slotFor: () => ({ reason: '' }), fresca: () => actual, guardarFila: (_, __, plan) => { enviado = plan; } });
  vm.runInContext(funciones('programacion.jsx', ['ponerCambio', 'valoresDe']), ctx);
  ctx.ponerCambio(fila, cambio);
  assert.deepEqual(enviado.payload.conocido, antes);
  assert.equal(enviado.deshacer.inspector, 'LUIS');
});

test('Agenda borra el cambio local y fuerza la lectura en conflictos de guardado y Deshacer', async () => {
  const plan = ui.planGuardadoHoja(fila, cambio, [fila], 'ADMIN');
  for (const deshacer of [false, true]) {
    let marca = { estado: 'ok' }, aviso;
    const recargas = [];
    const ctx = vm.createContext({ ...ui, retener() {}, textoHaciendo: () => 'Moviendo…', encolar: (_, tarea) => tarea(),
      ponerOv: (_, valor) => { marca = valor; }, setAviso: valor => { aviso = valor; },
      gasPost: async () => ({ ok: false, conflicto: true }), invalidarCache() {},
      cargar: forzar => recargas.push(forzar) });
    vm.runInContext(envio + '\n' + agenda, ctx);
    if (deshacer) await ctx.deshacerFilas([{ f: fila, deshacer: plan.deshacer }]);
    else await ctx.guardarFila(fila, cambio, plan);
    assert.equal(marca, null);
    assert.deepEqual(recargas, [true]);
    assert.equal(aviso.texto, ui.avisoConflictoAsignacion({ conflicto: true }));
    assert.ok(!aviso.reintentar);
  }
});

test('el encabezado de Semana abre la Agenda en la fecha elegida, incluso sin visitas', () => {
  const marcas = new Map();
  const ctx = vm.createContext({ ...ui, Date, Event, sessionStorage: {
    getItem: k => marcas.get(k), setItem: (k, v) => marcas.set(k, v), removeItem: k => marcas.delete(k),
  }, window: { dispatchEvent: e => assert.equal(e.type, 'cu-prog-marca') },
  _PR_MARCAS: ['cu_prog_dia'], setQ() {}, setFiltroAgRaw() {}, setDiaPlan() {},
  setModo: modo => assert.equal(modo, 'tabla'), anclarLista: fecha => { ctx.fecha = fecha; } });
  vm.runInContext(funciones('home.jsx', ['_abrirProgramacionEnDia']) + '\n' +
    funciones('programacion.jsx', ['_prTomarMarcas', 'tomar']), ctx);
  for (const fecha of ['08/12/2025', '12/03/2027']) {
    ctx._abrirProgramacionEnDia(ui.parsearFecha(fecha), destino => assert.equal(destino, 'agenda'));
    assert.equal(marcas.get('cu_prog_dia'), fecha);
    ctx.tomar();
    assert.equal(ctx.fecha, fecha);
    assert.equal(marcas.size, 0);
    const dias = ui.conDiasVaciosLista([], '15/12/2026', fecha);
    assert.equal(dias[ui.indiceHoyListaAgenda(dias, fecha)].fecha, fecha);
  }
});

// El máximo de visitas por día no frena (2026-12-21, decisión del usuario).
test('Semana de Inicio mueve a un día que ya pasa el máximo sin frenar', async () => {
  const pedidos = [];
  const destination = { ...fila, _idx: 8, 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': cambio.fecha };
  const ctx = vm.createContext({ ...ui, datosEf: [fila, destination], rules: { visitasPorInspector: 1 },
    setAjustes() {}, setAviso() {}, invalidarCache() {}, mostrarAviso() {},
    appAlert: async message => assert.fail('No debe avisar: ' + message),
    gasPost: async p => { pedidos.push(p); return { ok: true }; } });
  vm.runInContext(envio + '\n' + semana, ctx);
  await ctx.moverDeDia(fila, cambio.fecha);
  assert.equal(pedidos.length, 1);
  assert.equal(pedidos[0].fechaAsignacion, cambio.fecha);
});

test('Agenda muestra «Completo» pero no frena el cambio ni la propuesta', () => {
  const assigned = { ...fila, 'ESTADO VISITA': 'ASIGNADO' };
  const destination = { ...assigned, _idx: 8, 'FECHA ASIGNACION VISITA': cambio.fecha };
  const ctx = vm.createContext({ ...ui, cfg: { visitasPorInspector: 1 }, meta: 1, ov: {}, bloqueos: [],
    rowsByDay: { [cambio.fecha]: [destination], [antes.fecha]: [assigned] },
  });
  vm.runInContext(funciones('programacion.jsx', ['slotFor', 'capacityLabel', 'batchReason']), ctx);
  const slot = ctx.slotFor(cambio.fecha, 'LUIS', assigned);
  assert.equal(slot.reason, '');
  assert.match(ctx.capacityLabel(slot), /Completo/);
  const change = { fecha: cambio.fecha, inspector: 'LUIS' };
  assert.equal(ctx.batchReason([change, change, change]), '');
  // Un día bloqueado sí frena.
  ctx.cfg.bloqueos = [{ desde: cambio.fecha, hasta: cambio.fecha, inspector: '', motivo: 'Capacitación' }];
  assert.match(ctx.batchReason([change]), /Capacitación/);
});

test('Agenda y Semana vuelven a leer y muestran el motivo exacto del tope del servidor', async () => {
  const response = { ok: false, tope: true, error: 'Ana ya tiene 3 de 3 visitas el 08/04/2027.' };
  for (const screen of ['semana', 'agenda']) {
    const events = [];
    const ctx = vm.createContext({ ...ui, datosEf: [], rules: {}, setAjustes() {}, ponerOv() {}, retener() {}, textoHaciendo: () => 'Moviendo…',
      encolar: (_, task) => task(), gasPost: async () => response, invalidarCache() {},
      setAviso: value => { if (value) events.push(value.texto); }, appAlert: message => events.push(message),
      cargar: force => events.push(force), onRecargar: () => events.push(true) });
    vm.runInContext(envio + '\n' + semana + '\n' + agenda, ctx);
    if (screen === 'semana') await ctx.moverDeDia(fila, cambio.fecha);
    else await ctx.guardarFila(fila, cambio, ui.planGuardadoHoja(fila, cambio, [fila], 'ADMIN'));
    assert.deepEqual(events, [true, response.error]);
  }
});

test('la hoja de inspecciones recibe el motivo de tope y actualiza las visitas sin reintentar la escritura', async () => {
  const events = [];
  const response = { ok: false, tope: true, error: 'Ana ya tiene 3 de 3 visitas el 08/04/2027.' };
  const ctx = vm.createContext({ _politicaReintento: () => ({}), _ACCIONES_CON_RESPALDO: {},
    invalidarCache: key => events.push(key), leerVisitas: async opts => events.push(opts.forzar) });
  vm.runInContext(funciones('api.js', ['_llamarWebhook']), ctx);
  await assert.rejects(ctx._llamarWebhook(async () => {
    events.push('programar');
    return { ok: true, json: async () => response };
  }, { accion: 'programarInspecciones' }), error => error.message === response.error &&
    error.respuesta.tope && error.refreshStarted);
  assert.deepEqual(events, ['programar', 'visitas', true]);
});

test('el orden del día: el aviso cubre el envío, y si falla vuelve el orden de antes aunque sea la ruta sugerida', async () => {
  for (const sugerida of [false, true]) {
    let ajustes = { [fila._idx]: { orden: '06/04/2027#1' } }, visto = '';
    const ctx = vm.createContext({ ...ui, colaOrdenRef: { current: {} }, setAjustes: f => { ajustes = f(ajustes); },
      invalidarCache() {}, appAlert() { assert.equal(ui.avisosHaciendo.actual(), ''); }, textoFallo: t => t,
      gasPost: async () => { visto = ui.avisosHaciendo.actual(); throw new Error('sin red'); } });
    Object.defineProperty(ctx, 'ajustes', { get: () => ajustes });
    vm.runInContext(funciones('semana-visitas.jsx', ['guardarOrden']), ctx);
    await ctx.guardarOrden(new Date(2027, 3, 6), [fila], sugerida);
    assert.match(visto, sugerida ? /ruta sugerida…$/ : /^Guardando el orden…$/);
    assert.equal(ajustes[fila._idx].orden, '06/04/2027#1');
  }
  assert.equal(ui.avisosHaciendo.actual(), '');
});

test('dos órdenes seguidos del mismo día: van uno tras otro y al fallar vuelve el último confirmado, sin tocar la fecha', async () => {
  for (const [resultados, queda] of [[['mal', 'mal'], 'A'], [['ok', 'mal'], '06/04/2027#1'], [['mal', 'ok'], '']]) {
    let ajustes = { [fila._idx]: { orden: 'A' } }, enCurso = 0;
    const pendientes = resultados.slice();
    const ctx = vm.createContext({ ...ui, colaOrdenRef: { current: {} }, setAjustes: f => { ajustes = f(ajustes); },
      invalidarCache() {}, appAlert() {}, textoFallo: t => t,
      gasPost: async () => {
        assert.equal(++enCurso, 1);
        await new Promise(r => setTimeout(r, 2));
        enCurso--;
        if (pendientes.shift() === 'mal') throw new Error('sin red');
        return {};
      } });
    Object.defineProperty(ctx, 'ajustes', { get: () => ajustes });
    vm.runInContext(funciones('semana-visitas.jsx', ['guardarOrden']), ctx);
    const uno = ctx.guardarOrden(new Date(2027, 3, 6), [fila]);
    const dos = ctx.guardarOrden(new Date(2027, 3, 6), [fila], true);
    ajustes = { ...ajustes, [fila._idx]: { ...ajustes[fila._idx], fecha: '08/04/2027' } };
    await Promise.all([uno, dos]);
    assert.deepEqual({ ...ajustes[fila._idx] }, { orden: queda, fecha: '08/04/2027' });
    assert.deepEqual(Object.keys(ctx.colaOrdenRef.current), []);
  }
});
