// ═══════════════════════════════════════════════════════════════
// tests/tarjeta-visita.test.js — tarjeta única de visita (utils.js).
//
// Contrato de TarjetaVisita (visita-card.jsx): la misma visita dice lo mismo
// en Semana, Alertas, Mis visitas y Buscar (arquitectura 2026-10-27,
// decisión 1). Lo que más se puede romper: que el tiempo de una asignada no
// sea el de las alertas, que una visita ajena ofrezca acción, o que «Cómo
// llegar» salga en una completada.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { tarjetaVisita, nombreCortoVisita, ubicacionCortaVisita, diasSinIniciar } = require('../utils.js');
const { prepararCasoBuscar, motivoFilaBuscar } = require('../utils.js');

const HOY = new Date(2026, 9, 27); // martes 27/10/2026

function fila(extra) {
  return Object.assign({
    'DIRECCION INFRACCION': 'CL 53A # 64-86', 'BARRIO': 'Hato Viejo', 'COMUNA': '5',
    'RADICADO': '20261006648', 'FECHA RADICADO': '23/01/2026',
    'VISITADOR(ES)': 'DANIEL PEDRAZA / ALEJANDRO HENAO',
  }, extra);
}

test('Buscar — la completada conserva ambos números y una sola fecha con año', () => {
  const f = fila({ 'ESTADO VISITA': 'COMPLETADO', 'EXPEDIENTE': '2201', 'FECHA DE VISITA': '2025-02-07' });
  const t = tarjetaVisita(f, { buscar: true, veTodo: true });
  assert.equal(t.estadoTxt, 'Completada');
  assert.equal(t.dirVisible, f['DIRECCION INFRACCION']);
  assert.deepEqual(t.ident, { principal: 'Exp. 2201', secundario: '20261006648' });
  assert.equal(t.tiempo, '07/02/2025');
  assert.equal(t.radicada, '');
  assert.equal(t.ubic, '');
  assert.equal(t.inspector, '');
  assert.equal(tarjetaVisita(f, { buscar: true, veTodo: true, porVisitador: true }).inspector, 'Daniel P.');
  assert.equal(tarjetaVisita(f, { fechaCompleta: true }).tiempo, '07/02/2025');
  assert.equal(tarjetaVisita(f, { veTodo: true }).ubic, 'Hato Viejo · C5');
});

test('Buscar — sin fecha de visita no se usa la de radicación ni se inventa expediente', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'COMPLETADO' }), { buscar: true });
  assert.equal(t.tiempo, 'Sin fecha de visita');
  assert.equal(t.radicada, '');
  assert.deepEqual(t.ident, { principal: '20261006648', secundario: '' });
});

test('Buscar — otras filas mantienen fechas, ubicación, responsable y acciones', () => {
  for (const estado of ['PENDIENTE', 'ASIGNADO', 'INICIADO', 'CERRADO']) {
    const f = fila({ 'FECHA ASIGNACION VISITA': '02/10/2026', 'FECHA DE VISITA': '08/10/2026' });
    const opts = { estado, veTodo: true, hoy: HOY };
    assert.deepEqual(tarjetaVisita(f, { ...opts, buscar: true }), tarjetaVisita(f, opts));
  }
});

test('Buscar — orden y persona aparecen solo si explican la coincidencia', () => {
  const c = prepararCasoBuscar(fila({
    'ESTADO VISITA': 'COMPLETADO', 'N° ORDEN DE POLICIA': '2026-09-015',
    'NOMBRE PERSONA ATIENDE': 'Lucía Ríos', 'EXPEDIENTE': '2201',
  }), null, HOY);
  for (const q of ['', '20261006648', '2201', 'Hato Viejo', 'CL 53A', 'sin coincidencia']) {
    assert.equal(motivoFilaBuscar(c, q), null);
  }
  assert.deepEqual(motivoFilaBuscar(c, '2026-09-015'), { texto: 'coincide en orden de policía:', valor: '2026-09-015' });
  assert.deepEqual(motivoFilaBuscar(c, 'lucia'), { texto: 'coincide en persona que atiende:', valor: 'Lucía Ríos' });
});

test('asignada: tiempo en días hábiles igual al de las alertas y acción Iniciar', () => {
  const f = fila({ 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '13/10/2026' });
  const t = tarjetaVisita(f, { hoy: HOY });
  assert.equal(t.estadoTxt, 'Asignada');
  assert.equal(t.tiempo, diasSinIniciar(f, HOY) + ' días sin iniciar');
  assert.equal(t.demora, true);
  assert.equal(t.accion, 'Iniciar');
  assert.equal(t.mapa, true);
});

test('asignada hoy: «hoy», sin demora', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '27/10/2026' }), { hoy: HOY });
  assert.equal(t.tiempo, 'hoy');
  assert.equal(t.demora, false);
});

test('iniciada: Continuar y sin «Cómo llegar» en la tarjeta', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'INICIADO', 'FECHA DE VISITA': '20/10/2026' }), { hoy: HOY });
  assert.equal(t.accion, 'Continuar');
});

test('completada: fecha corta, sin acción ni «Cómo llegar»', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'COMPLETADO', 'FECHA DE VISITA': '29/09/2026',
    'LINK_PDF_ACTA': 'https://x' }), { hoy: HOY });
  assert.equal(t.tiempo, '29 sep');
  assert.equal(t.accion, null);
  assert.equal(t.mapa, false);
});

// Auditoría de diseño, F13: en Buscar conviven visitas de varios años y
// «20 mar» no decía de cuál. El año solo cuando no es el de hoy.
test('completada: la fecha corta lleva el año si no es el de hoy', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'COMPLETADO', 'FECHA DE VISITA': '20/03/2025' }), { hoy: HOY });
  assert.equal(t.tiempo, '20 mar 2025');
  // La del año en curso sigue sin año, y el año se compara con `hoy`, no con el reloj.
  const actual = tarjetaVisita(fila({ 'ESTADO VISITA': 'COMPLETADO', 'FECHA DE VISITA': '20/03/2026' }), { hoy: HOY });
  assert.equal(actual.tiempo, '20 mar');
  const futura = tarjetaVisita(fila({ 'ESTADO VISITA': 'COMPLETADO', 'FECHA DE VISITA': '20/03/2026' }), { hoy: new Date(2025, 2, 20) });
  assert.equal(futura.tiempo, '20 mar 2026');
});

test('completada sin acta (V2 en papel): la tarjeta no dice «Falta»', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'COMPLETADO' }), { hoy: HOY });
});

test('pendiente sin asignar: sin reloj (no cuenta desde el radicado), sin acción propia', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'PENDIENTE', 'FECHA RADICADO': '20/10/2026', 'VISITADOR(ES)': '' }), { hoy: HOY });
  assert.equal(t.tiempo, 'sin asignar');
  assert.equal(t.accion, null);
  assert.equal(t.mapa, false);
});

test('pendiente con fecha de asignación: cuenta desde ella, como Atención', () => {
  const f = fila({ 'ESTADO VISITA': 'PENDIENTE', 'FECHA ASIGNACION VISITA': '13/10/2026' });
  const t = tarjetaVisita(f, { hoy: HOY });
  assert.equal(t.tiempo, diasSinIniciar(f, HOY) + ' días sin iniciar');
  assert.equal(t.demora, true);
});

test('iniciada: días sin completar', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'INICIADO', 'FECHA DE VISITA': '20/10/2026' }), { hoy: HOY });
  assert.equal(t.tiempo, '5 días sin completar');
});

test('pendiente con inspector: se inicia y tiene «Cómo llegar», como una asignada', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'PENDIENTE' }), { hoy: HOY });
  assert.equal(t.estadoTxt, 'Pendiente');
  assert.equal(t.accion, 'Iniciar');
  assert.equal(t.mapa, true);
});

test('visita ajena (puede: false): sin acción', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'INICIADO' }), { hoy: HOY, puede: false });
  assert.equal(t.accion, null);
});

test('inspector solo para quien ve a todo el equipo', () => {
  const f = fila({ 'ESTADO VISITA': 'ASIGNADO' });
  assert.equal(tarjetaVisita(f, { hoy: HOY }).inspector, '');
  assert.equal(tarjetaVisita(f, { hoy: HOY, veTodo: true }).inspector, 'Daniel P.');
  assert.equal(nombreCortoVisita(f), 'Daniel P.');
});

test('estado forzado por la pantalla (Buscar: cerrada sin visita)', () => {
  const t = tarjetaVisita(fila({ 'ESTADO VISITA': 'NO COMPETENCIA' }), { hoy: HOY, estado: 'CERRADO' });
  assert.equal(t.estadoTxt, 'Cerrada sin visita');
  assert.equal(t.accion, null);
});

test('ubicación corta: barrio y comuna, o Rural', () => {
  assert.equal(ubicacionCortaVisita(fila({})), 'Hato Viejo · C5');
  assert.equal(ubicacionCortaVisita({ 'DIRECCION INFRACCION': 'Vda. La China', 'COMUNA': 'RURAL' }), 'Rural');
  assert.equal(ubicacionCortaVisita({ 'BARRIO/VEREDA': 'Prado', 'COMUNA': '3' }), 'Prado · C3');
});

test('dirección que es coordenada: se ve «Punto GPS»', () => {
  const t = tarjetaVisita(fila({ 'DIRECCION INFRACCION': '6.3456, -75.5512', 'ESTADO VISITA': 'ASIGNADO' }), { hoy: HOY });
  assert.equal(t.dirVisible, 'Punto GPS');
  assert.equal(t.dir, '6.3456, -75.5512');
});

test('la tarjeta no dice lo que falta: eso va en la ficha', () => {
  const t = tarjetaVisita({ 'ESTADO VISITA': 'INICIADO' }, { hoy: new Date(2026, 9, 30), puede: true });
  assert.equal(t.falta, undefined);
});

test('iniciada: la tarjeta no ofrece el mapa', () => {
  const t = tarjetaVisita({ 'ESTADO VISITA': 'INICIADO' }, { hoy: new Date(2026, 9, 30), puede: true });
  assert.equal(t.mapa, false);
  assert.equal(t.accion, 'Continuar');
});
