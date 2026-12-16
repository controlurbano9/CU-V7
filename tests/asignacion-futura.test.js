// ═══════════════════════════════════════════════════════════════
// tests/asignacion-futura.test.js — visita asignada para un día futuro.
//
// Una asignación con fecha posterior a hoy daba diasSinIniciar = 0 y la
// tarjeta y la ficha lo leían como «hoy» (auditoría de diseño, 2026-12-16).
// Ahora dicen para qué día es («para el vie 18 dic») y no llevan demora.
// diasSinIniciar no cambia: 0 para lo futuro, como lo esperan las alertas.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { tarjetaVisita, asignacionFutura, fechaCortaDia, diasSinIniciar, formatearFecha } = require('../utils.js');

const HOY = new Date(2026, 11, 16); // miércoles 16/12/2026

function fila(extra) {
  return Object.assign({
    'DIRECCION INFRACCION': 'CL 53A # 64-86', 'BARRIO': 'Hato Viejo', 'COMUNA': '5',
    'RADICADO': '20261006648',
    'VISITADOR(ES)': 'DANIEL PEDRAZA',
  }, extra);
}

// ── asignacionFutura ───────────────────────────────────────────

test('asignacionFutura: solo si FECHA ASIGNACION VISITA es un día calendario posterior a hoy', () => {
  const f = (fecha) => fila({ 'FECHA ASIGNACION VISITA': fecha });
  assert.equal(asignacionFutura(f('16/12/2026'), HOY), null, 'hoy no es futuro');
  assert.equal(asignacionFutura(f('15/12/2026'), HOY), null, 'ayer tampoco');
  assert.equal(asignacionFutura(f(''), HOY), null, 'sin fecha');
  assert.equal(asignacionFutura(null, HOY), null, 'sin fila');
  const d = asignacionFutura(f('18/12/2026'), HOY);
  assert.ok(d instanceof Date);
  assert.equal(formatearFecha(d), '18/12/2026');
});

test('asignacionFutura: compara por día calendario, sin horas', () => {
  const f = fila({ 'FECHA ASIGNACION VISITA': '16/12/2026' });
  // Hoy a las 3:30 de la tarde: la asignación de hoy sigue sin ser futura.
  assert.equal(asignacionFutura(f, new Date(2026, 11, 16, 15, 30)), null);
  // La asignación llega como ISO con hora UTC: cuenta su día calendario.
  assert.equal(formatearFecha(asignacionFutura(fila({ 'FECHA ASIGNACION VISITA': '2026-12-18T05:00:00.000Z' }), HOY)), '18/12/2026');
});

test('asignacionFutura acepta hoy como texto DD/MM/YYYY', () => {
  assert.equal(formatearFecha(asignacionFutura(fila({ 'FECHA ASIGNACION VISITA': '18/12/2026' }), '16/12/2026')), '18/12/2026');
  assert.equal(asignacionFutura(fila({ 'FECHA ASIGNACION VISITA': '18/12/2026' }), '18/12/2026'), null);
});

test('diasSinIniciar no cambia: 0 para la asignación futura (alertas y pruebas lo esperan así)', () => {
  assert.equal(diasSinIniciar(fila({ 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '18/12/2026' }), HOY), 0);
});

// ── fechaCortaDia ──────────────────────────────────────────────

test('fechaCortaDia: día abreviado en minúscula, número y mes; año solo si no es el de hoy', () => {
  assert.equal(fechaCortaDia(new Date(2026, 11, 18), HOY), 'vie 18 dic');
  assert.equal(fechaCortaDia(new Date(2026, 11, 16), HOY), 'mié 16 dic');
  assert.equal(fechaCortaDia(new Date(2027, 11, 18), HOY), 'sáb 18 dic 2027');
  assert.equal(fechaCortaDia(new Date(2027, 0, 4), HOY), 'lun 4 ene 2027');
  assert.equal(fechaCortaDia(new Date(2027, 0, 4), new Date(2027, 0, 1)), 'lun 4 ene', 'mismo año: sin año');
  assert.equal(fechaCortaDia(null, HOY), '');
});

// ── tarjetaVisita ──────────────────────────────────────────────

test('asignada hoy: «hoy», sin demora, con acción Iniciar', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '16/12/2026' }), { hoy: HOY });
  assert.equal(t.estadoTxt, 'Asignada');
  assert.equal(t.tiempo, 'hoy');
  assert.equal(t.demora, false);
  assert.equal(t.accion, 'Iniciar');
  assert.equal(t.mapa, true);
});

test('asignada hoy para el viernes: «para el vie 18 dic», sin demora, con acción Iniciar', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '18/12/2026' }), { hoy: HOY });
  assert.equal(t.tiempo, 'para el vie 18 dic');
  assert.equal(t.demora, false);
  assert.equal(t.accion, 'Iniciar');
  assert.equal(t.mapa, true);
});

test('asignada para otro año: la fecha lleva el año', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '04/01/2027' }), { hoy: HOY });
  assert.equal(t.tiempo, 'para el lun 4 ene 2027');
  assert.equal(t.demora, false);
});

test('asignada ayer: sigue contando los días sin iniciar', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '15/12/2026' }), { hoy: HOY });
  assert.equal(t.tiempo, '1 día sin iniciar');
  assert.equal(t.demora, false);
});

test('pendiente con inspector y fecha futura: cuenta como asignada y dice para qué día (F06)', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'PENDIENTE', 'FECHA ASIGNACION VISITA': '18/12/2026' }), { hoy: HOY });
  assert.equal(t.estado, 'ASIGNADO');
  assert.equal(t.tiempo, 'para el vie 18 dic');
  assert.equal(t.demora, false);
  assert.equal(t.accion, 'Iniciar');
});

test('pendiente sin inspector: «sin asignar», aunque la fecha sea futura (no cambia)', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'PENDIENTE', 'FECHA ASIGNACION VISITA': '18/12/2026', 'VISITADOR(ES)': '' }), { hoy: HOY });
  assert.equal(t.tiempo, 'sin asignar');
  assert.equal(t.demora, false);
  assert.equal(t.accion, null);
  assert.equal(t.mapa, false);
});

test('iniciada con fecha de asignación futura: el reloj es el de completar, no cambia', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'INICIADO', 'FECHA ASIGNACION VISITA': '18/12/2026', 'FECHA DE VISITA': '15/12/2026' }), { hoy: HOY });
  assert.equal(t.tiempo, '1 día sin completar');
});
