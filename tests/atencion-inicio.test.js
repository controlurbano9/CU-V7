// ═══════════════════════════════════════════════════════════════
// tests/atencion-inicio.test.js — bloque «Atención» de Inicio (utils.js,
// arquitectura 2026-10-27, decisión 2).
//
// Lo que se puede romper: que una visita salga dos veces (la audiencia y la
// demora), que las urgentes no vayan primero o que el filtro de inspector deje
// pasar visitas ajenas.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { atencionInicio, tarjetaVisita, estadoBuscarDe } = require('../utils.js');

const HOY = new Date(2026, 9, 27); // martes 27/10/2026
let n = 0;
const fila = (extra) => Object.assign({ _idx: ++n, 'VISITADOR(ES)': 'DANIEL PEDRAZA', 'RADICADO': 'R' + n }, extra);

test('audiencia cercana primero; la demora después, de la más atrasada a la menos', () => {
  const aud = fila({ 'ESTADO VISITA': 'INICIADO', 'FECHA DE VISITA': '26/10/2026', 'FECHA CITACION': '28/10/2026 · 9:00 a. m.' });
  const vieja = fila({ 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '01/09/2026' });
  const menos = fila({ 'ESTADO VISITA': 'INICIADO', 'FECHA DE VISITA': '13/10/2026' });
  const al = atencionInicio([menos, vieja, aud], { veTodo: true, hoy: HOY });
  assert.deepEqual(al.map(a => a.cat), ['urgente', 'sinIniciar', 'sinCompletar']);
  assert.equal(al[0].motivo, 'Audiencia mañana · 9:00 a. m.');
  assert.match(al[1].motivo, /^\d+ días sin iniciar$/);
});

test('una visita con audiencia cercana y demora sale una sola vez, como urgente', () => {
  const f = fila({ 'ESTADO VISITA': 'INICIADO', 'FECHA DE VISITA': '01/09/2026', 'FECHA CITACION': '28/10/2026' });
  const al = atencionInicio([f], { veTodo: true, hoy: HOY });
  assert.equal(al.length, 1);
  assert.equal(al[0].cat, 'urgente');
});

test('una PENDIENTE sin inspector o sin fecha de asignación no entra por demora', () => {
  const sinInsp = fila({ 'ESTADO VISITA': 'PENDIENTE', 'VISITADOR(ES)': '', 'FECHA ASIGNACION VISITA': '01/09/2026' });
  const sinFecha = fila({ 'ESTADO VISITA': 'PENDIENTE', 'FECHA ASIGNACION VISITA': '' });
  assert.equal(atencionInicio([sinInsp, sinFecha], { veTodo: true, hoy: HOY }).length, 0);
  assert.equal(tarjetaVisita(sinInsp, { hoy: HOY }).tiempo, 'sin asignar');
  const t = tarjetaVisita(sinFecha, { hoy: HOY });
  assert.equal(t.tiempo, 'sin fecha de asignación');
  assert.equal(t.demora, false);
});

test('una PENDIENTE con inspector y fecha de asignación cuenta como asignada (F06)', () => {
  const f = fila({ 'ESTADO VISITA': 'PENDIENTE', 'FECHA ASIGNACION VISITA': '01/09/2026' });
  const al = atencionInicio([f], { veTodo: true, hoy: HOY });
  assert.equal(al.length, 1);
  assert.equal(al[0].cat, 'sinIniciar');
  const t = tarjetaVisita(f, { hoy: HOY });
  assert.equal(t.estado, 'ASIGNADO');
  assert.equal(t.demora, true);
  assert.equal(estadoBuscarDe(f), 'ASIGNADO');
});

test('lo reciente no entra (umbral de 5 días hábiles)', () => {
  const f = fila({ 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '23/10/2026' });
  assert.equal(atencionInicio([f], { veTodo: true, hoy: HOY }).length, 0);
});

test('filtro de inspector: solo las de ese inspector', () => {
  const mia = fila({ 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '01/09/2026' });
  const otra = fila({ 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '01/09/2026', 'VISITADOR(ES)': 'ALEJANDRO HENAO' });
  const al = atencionInicio([mia, otra], { veTodo: true, inspector: 'ALEJANDRO HENAO', hoy: HOY });
  assert.deepEqual(al.map(a => a.f), [otra]);
});

test('sin veTodo: lo asignado a futuro no alerta', () => {
  const futura = fila({ 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '30/10/2026' });
  assert.equal(atencionInicio([futura], { miNombre: 'DANIEL PEDRAZA', hoy: HOY }).length, 0);
});

// Auditoría de diseño, F15: Atención pinta el motivo en rojo por la demora de
// la tarjeta (t.demora), la misma clasificación que Buscar. Para que eso
// alcance, toda demora de Atención tiene que ser demora también para
// tarjetaVisita — si un umbral se mueve y el otro no, esta prueba lo dice.
test('toda demora de Atención está en demora para la tarjeta, y lo que no entra no lo está', () => {
  const sinIniciar = fila({ 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '01/09/2026' });
  const sinCompletar = fila({ 'ESTADO VISITA': 'INICIADO', 'FECHA DE VISITA': '13/10/2026' });
  const reciente = fila({ 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '23/10/2026' });
  const al = atencionInicio([sinIniciar, sinCompletar, reciente], { veTodo: true, hoy: HOY });
  assert.deepEqual(al.map(a => a.cat), ['sinIniciar', 'sinCompletar']);
  al.forEach(a => assert.equal(tarjetaVisita(a.f, { hoy: HOY, veTodo: true }).demora, true, a.cat));
  assert.equal(tarjetaVisita(reciente, { hoy: HOY, veTodo: true }).demora, false);
});
