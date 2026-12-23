'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ui = require('../utils.js');
const source = fs.readFileSync(path.join(__dirname, '..', 'gestion-visita.jsx'), 'utf8');
const card = fs.readFileSync(path.join(__dirname, '..', 'visita-card.jsx'), 'utf8');
const actionsSource = card.slice(card.indexOf('async function enviarAsignacionVisita('), card.indexOf('function _isoSumandoDias('))
  + /function useGestionVisita\([\s\S]*?\n\}/.exec(source)[0];
const visit = { _idx: 2, ID_VISITA: 'V2', RADICADO: '20261234567', 'ESTADO VISITA': 'INICIADO',
  'VISITADOR(ES)': 'LUIS', 'FECHA ASIGNACION VISITA': '07/04/2027' };

test('gestión de una ordinaria iniciada: desasignar requiere confirmar y envía lo que se vio', async () => {
  const requests = [], confirmations = [];
  const ctx = vm.createContext({
    ...ui, useRefGV: current => ({ current }), useStateGV: value => [value, () => {}],
    appConfirm: async text => { confirmations.push(text); return confirmations.length === 2; },
    gasPost: async request => { requests.push(request); return { ok: true }; },
    invalidarCache() {},
  });
  vm.runInContext(actionsSource, ctx);
  const actions = ctx.useGestionVisita({ datos: [visit], recargar() {} });
  await actions.desasignar(visit);
  assert.match(confirmations[0], /Vuelve a pendiente, sin inspector\. Lo que se haya diligenciado queda guardado\./);
  assert.equal(requests.length, 0);
  await actions.desasignar(visit);
  assert.equal(requests.length, 1);
  assert.deepEqual({ ...requests[0] }, { accion: 'desasignarRadicado', fila: visit._idx,
    radicadoConocido: visit.RADICADO, idVisita: visit.ID_VISITA, conocido: ui.conocidoDeFila(visit) });
});

test('reasignar una iniciada muestra origen y destino, cancelar no escribe y confirmar manda conocido', async () => {
  const pedidos = [], mensajes = [];
  const ctx = vm.createContext({
    ...ui, useRefGV: current => ({ current }), useStateGV: value => [value, () => {}],
    appConfirm: async texto => { mensajes.push(texto); return mensajes.length === 2; },
    gasPost: async pedido => { pedidos.push(pedido); return { ok: true }; },
    invalidarCache() {},
  });
  vm.runInContext(actionsSource, ctx);
  const acciones = ctx.useGestionVisita({ datos: [visit], recargar() {} });
  await acciones.asignar(2, 'ANA', visit, '08/04/2027');
  assert.equal(pedidos.length, 0);
  assert.match(mensajes[0], /LUIS · 07\/04\/2027 → ANA · 08\/04\/2027/);
  assert.ok(mensajes[0].includes('Se conserva lo guardado. El borrador pendiente de LUIS no se transfiere.'));
  await acciones.asignar(2, 'ANA', visit, '08/04/2027');
  assert.equal(pedidos.length, 1);
  assert.deepEqual(pedidos[0].conocido, ui.conocidoDeFila(visit));
  assert.equal(pedidos[0].idVisita, visit.ID_VISITA);
  assert.equal(pedidos[0].radicadoConocido, visit.RADICADO);
});

test('la ficha recarga y avisa una sola vez ante un conflicto al asignar o quitar', async () => {
  const pasos = [];
  const ctx = vm.createContext({
    ...ui, useRefGV: current => ({ current }), useStateGV: value => [value, () => {}],
    appConfirm: async () => true, appAlert: async texto => pasos.push(texto),
    gasPost: async () => { throw Object.assign(new Error('rechazo'), { respuesta: { conflicto: true } }); },
    invalidarCache: clave => pasos.push(clave),
  });
  vm.runInContext(actionsSource, ctx);
  const f = { ...visit, 'ESTADO VISITA': 'ASIGNADO' };
  const acciones = ctx.useGestionVisita({ datos: [f], recargar: () => pasos.push('recarga') });
  await acciones.asignar(2, 'ANA', f, '08/04/2027');
  await acciones.desasignar(f);
  const esperado = ['visitas', 'recarga', ui.avisoConflictoAsignacion({ conflicto: true })];
  assert.deepEqual(pasos, [...esperado, ...esperado]);
});

test('la Agenda solo devuelve o cancela inspecciones sin iniciar y nunca las desasigna', () => {
  const row = { ...visit, DILIGENCIA: 'INSPECCIÓN AL LUGAR', HORA_PROGRAMADA: '9:00AM' };
  for (const status of ['ASIGNADO', 'ASIGNADA', 'PENDIENTE']) {
    const scheduled = { ...row, 'ESTADO VISITA': status };
    assert.equal(ui.planQuitarAsignacionHoja(scheduled), null);
    assert.equal(ui.planDevolverInspeccionHoja(scheduled).accion, 'devolverInspeccion');
    assert.equal(ui.planCancelarInspeccionHoja(scheduled).accion, 'cancelarInspeccion');
  }
  for (const status of ['INICIADO', 'INICIADA', 'COMPLETADO', 'CANCELADO']) {
    const started = { ...row, 'ESTADO VISITA': status };
    assert.equal(ui.planDevolverInspeccionHoja(started), null);
    assert.equal(ui.planCancelarInspeccionHoja(started), null);
    assert.equal(ui.planQuitarAsignacionHoja(started), null);
  }
});

test('con otra visita viva no se reabre y la ficha enlaza esa visita, aunque Buscar separe el radicado por espacios', () => {
  const row = { ...visit, 'ESTADO VISITA': 'COMPLETADO' };
  const other = { ...visit, _idx: 3, ID_VISITA: 'V3', RADICADO: '2026 1234567', 'ESTADO VISITA': 'PENDIENTE' };
  assert.equal(ui.findOtherLiveVisit(row, [row, other]), other);
  assert.equal(ui.findOtherLiveVisit(row, [row, { ...other, RADICADO: 'OPERATIVO' }]), null);
  assert.match(source, /findOtherLiveVisit\(f, acciones\.datos \|\| todas\)/);
  // Tarjeta única (2026-12-18): sin el aviso de dos renglones en la gestión;
  // la ficha muestra «Ver visita N · Iniciada» junto al selector.
  assert.doesNotMatch(source, /Este radicado ya tiene una visita abierta/);
  const ficha = require('fs').readFileSync(require('path').join(__dirname, '..', 'ficha-visita.jsx'), 'utf8');
  assert.match(ficha, /const otraViva = /);
});

// El máximo de visitas por día no frena (2026-12-21, decisión del usuario).
test('Buscar y ficha asignan y crean el seguimiento aunque el destino pase el máximo', async () => {
  const messages = [];
  const pedidos = [];
  const day = '07/04/2027';
  const rows = [visit, { ...visit, _idx: 3, 'ESTADO VISITA': 'PENDIENTE', 'VISITADOR(ES)': '' }];
  const ctx = vm.createContext({ ...ui, useRefGV: current => ({ current }), useStateGV: value => [value, () => {}],
    invalidarCache() {}, appAlert: async message => messages.push(message),
    gasPost: async p => { pedidos.push(p.accion); return { ok: true, nVisita: 2 }; } });
  vm.runInContext(actionsSource, ctx);
  const actions = ctx.useGestionVisita({ datos: rows, recargar() {} });
  const rules = { visitasPorInspector: 1 };
  await actions.asignar(3, 'LUIS', rows[1], day, '', rules);
  await actions.asignarNuevaVisita(2, 'LUIS', day, '', rules);
  assert.deepEqual(pedidos, ['asignarRadicado', 'crearNuevaVisitaAsignada']);
  assert.ok(!messages.some(message => message.includes('ya tiene')));
});


// Inspección al lugar sin iniciar (2026-12-23): la barra sale y su botón abre
// el panel «Mover» de la Agenda. Se comprueba el código, que es JSX.
test('la barra de gestión sale en una inspección al lugar sin iniciar', () => {
  assert.match(source, /const conPrincipal = conInspeccion \|\|/);
  assert.match(source, /conInspeccion = inspSinIniciar[\s\S]{0,120}!bloqueoEdicionHoja\(f, SESSION_V6\.leer\(\)\)/);
  assert.match(source, /'cu-ir-agenda-inspeccion'/);
  assert.match(source, /Cambiar día, hora o inspector/);
  const insp = { _idx: 9, 'ESTADO VISITA': 'ASIGNADO', DILIGENCIA: 'INSPECCION AL LUGAR' };
  assert.equal(ui.bloqueoEdicionHoja(insp, 'ADMIN'), '');
  assert.equal(ui.bloqueoEdicionHoja(insp, 'SUPERVISOR'), '');
  assert.ok(ui.bloqueoEdicionHoja(insp, 'INSPECTOR'));
});
