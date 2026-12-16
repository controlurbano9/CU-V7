'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ui = require('../utils.js');
const source = fs.readFileSync(path.join(__dirname, '..', 'gestion-visita.jsx'), 'utf8');
const visit = { _idx: 2, ID_VISITA: 'V2', RADICADO: '20261234567', 'ESTADO VISITA': 'INICIADO',
  'VISITADOR(ES)': 'LUIS', 'FECHA ASIGNACION VISITA': '07/04/2027' };

test('gestión de una ordinaria iniciada: desasignar requiere confirmar y envía lo que se vio', async () => {
  const requests = [], confirmations = [];
  const hook = /function useGestionVisita\([\s\S]*?\n\}/.exec(source)[0];
  const ctx = vm.createContext({
    ...ui, useRefGV: current => ({ current }), useStateGV: value => [value, () => {}],
    appConfirm: async text => { confirmations.push(text); return confirmations.length === 2; },
    gasPost: async request => { requests.push(request); return { ok: true }; },
    invalidarCache() {},
  });
  vm.runInContext(hook, ctx);
  const actions = ctx.useGestionVisita({ datos: [visit], recargar() {} });
  await actions.desasignar(visit);
  assert.match(confirmations[0], /Vuelve a pendiente, sin inspector\. Lo que se haya diligenciado queda guardado\./);
  assert.equal(requests.length, 0);
  await actions.desasignar(visit);
  assert.equal(requests.length, 1);
  assert.deepEqual({ ...requests[0] }, { accion: 'desasignarRadicado', fila: visit._idx,
    radicadoConocido: visit.RADICADO, idVisita: visit.ID_VISITA, conocido: ui.conocidoDeFila(visit) });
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

test('la gestión explica el bloqueo de reapertura aunque Buscar separe el radicado por espacios', () => {
  const row = { ...visit, 'ESTADO VISITA': 'COMPLETADO' };
  const other = { ...visit, _idx: 3, RADICADO: '2026 1234567', 'ESTADO VISITA': 'PENDIENTE' };
  assert.equal(ui.findOtherLiveVisit(row, [row, other]), other);
  assert.equal(ui.findOtherLiveVisit(row, [row, { ...other, RADICADO: 'OPERATIVO' }]), null);
  assert.match(source, /findOtherLiveVisit\(f, acciones\.datos \|\| todas\)/);
  assert.match(source, /Este radicado ya tiene una visita abierta\. Consulta esa visita antes de reabrir la anterior\./);
});
