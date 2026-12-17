// ═══════════════════════════════════════════════════════════════
// tests/guardado-visita-backend.test.js — quién guarda el formulario de una
// visita en el servidor (`actualizar`) y qué no puede cambiar (2026-12-16,
// revisión de permisos D02/D04). Desde los permisos por persona la función
// recibe `puedeEditarAjenas` (el permiso editarAjenas) en vez del rol.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const BACKEND = path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const hay = fs.existsSync(BACKEND);
const opts = { skip: hay ? false : 'apps_script_unificado.js no está en esta copia' };

function cargar() {
  const src = fs.readFileSync(BACKEND, 'utf8');
  const piezas = [
    /function parsearFechaVisita\([^)]*\) \{[\s\S]*?\n\}/.exec(src),
    /function _fechaRadicadoComoDate\([^)]*\) \{[\s\S]*?\n\}/.exec(src),
    /function _normNombre\([^)]*\) \{[\s\S]*?\n\}/.exec(src),
    /function _primerVisitadorBD\([^)]*\) \{[\s\S]*?\n\}/.exec(src),
    /function _mismoVisitadorBD\([^)]*\) \{[\s\S]*?\n\}/.exec(src),
    /function _decisionGuardadoVisita\([^)]*\) \{[\s\S]*?\n\}/.exec(src),
  ];
  piezas.forEach((p, i) => assert.ok(p, 'falta la pieza ' + i + ' en el backend'));
  const ctx = vm.createContext({ Utilities: { formatDate: (_, zone) => { assert.equal(zone, 'America/Bogota'); return '17/12/2026'; } } });
  vm.runInContext(piezas.map(p => p[0]).join('\n'), ctx);
  return vm.runInContext('_decisionGuardadoVisita', ctx);
}

const base = {
  puedeEditarAjenas: false, nombre: 'ALEJANDRO HERNANDEZ',
  estadoAnterior: 'INICIADO', estadoNuevo: 'INICIADO',
  visitadoresAnteriores: 'ALEJANDRO HERNANDEZ / MAURICIO HERRERA',
  visitadoresNuevos: 'ALEJANDRO HERNANDEZ / MAURICIO HERRERA',
};
const con = o => Object.assign({}, base, o);

test('el diligenciador guarda su visita iniciada', opts, () => {
  assert.equal(cargar()(base), null);
});

test('el acompañante u otro inspector no guarda una iniciada ajena', opts, () => {
  const f = cargar();
  const r = f(con({ nombre: 'MAURICIO HERRERA' }));
  assert.equal(r.ok, false);
  assert.equal(r.noEsTuya, true);
  assert.match(r.error, /ALEJANDRO HERNANDEZ/);
  assert.equal(f(con({ nombre: 'DANIEL PEDRAZA' })).noEsTuya, true);
});

test('quien puede editar ajenas (hoy el admin) guarda cualquier visita y cambia lo que quiera', opts, () => {
  const f = cargar();
  assert.equal(f(con({ puedeEditarAjenas: true, nombre: 'DANIEL PEDRAZA', estadoNuevo: 'PENDIENTE', visitadoresNuevos: 'MAURICIO HERRERA' })), null);
  // El rol ya no decide: un ADMIN sin el permiso queda sujeto a las reglas del diligenciador.
  assert.equal(f(con({ rol: 'ADMIN', nombre: 'DANIEL PEDRAZA' })).noEsTuya, true);
});

test('una pendiente o asignada la toma cualquiera (pasa a INICIADO)', opts, () => {
  const f = cargar();
  assert.equal(f(con({ estadoAnterior: 'PENDIENTE', estadoNuevo: 'INICIADO', visitadoresAnteriores: '', nombre: 'MAURICIO HERRERA', visitadoresNuevos: 'MAURICIO HERRERA' })), null);
  // Asignada a otro: quien la inicia queda primero (ponerDiligenciadorPrimero).
  assert.equal(f(con({ estadoAnterior: 'ASIGNADO', estadoNuevo: 'INICIADO', visitadoresAnteriores: 'ALEJANDRO HERNANDEZ', nombre: 'MAURICIO HERRERA', visitadoresNuevos: 'MAURICIO HERRERA / ALEJANDRO HERNANDEZ' })), null);
  // Estados viejos de V2 también se toman.
  assert.equal(f(con({ estadoAnterior: 'PQR PENDIENTE', estadoNuevo: 'INICIADO' })), null);
  // Guardar sin cambiar el estado (carpeta creada al reabrir) se permite.
  assert.equal(f(con({ estadoAnterior: 'ASIGNADO', estadoNuevo: 'ASIGNADO' })), null);
});

test('quien no puede editar ajenas no devuelve una visita a PENDIENTE ni la asigna', opts, () => {
  const f = cargar();
  assert.equal(f(con({ estadoNuevo: 'PENDIENTE' })).ok, false);
  assert.equal(f(con({ estadoNuevo: 'ASIGNADO' })).ok, false);
  assert.equal(f(con({ estadoAnterior: 'PENDIENTE', estadoNuevo: 'ASIGNADO' })).ok, false);
  assert.equal(f(con({ estadoAnterior: 'PENDIENTE', estadoNuevo: 'CANCELADO' })).ok, false);
});

test('el diligenciador no se quita el primer lugar desde el formulario', opts, () => {
  const f = cargar();
  assert.equal(f(con({ visitadoresNuevos: 'MAURICIO HERRERA / ALEJANDRO HERNANDEZ' })).ok, false);
  assert.equal(f(con({ visitadoresNuevos: '' })).ok, false);
  // Agregar o quitar acompañantes sí.
  assert.equal(f(con({ visitadoresNuevos: 'ALEJANDRO HERNANDEZ' })), null);
  assert.equal(f(con({ visitadoresNuevos: 'ALEJANDRO HERNANDEZ / MAURICIO HERRERA / DANIEL PEDRAZA' })), null);
});

test('completada: solo su diligenciador y sin cambiar el estado', opts, () => {
  const f = cargar();
  assert.equal(f(con({ estadoAnterior: 'COMPLETADO', estadoNuevo: 'COMPLETADO' })), null);
  assert.equal(f(con({ estadoAnterior: 'COMPLETADA', estadoNuevo: 'COMPLETADA', nombre: 'MAURICIO HERRERA' })).noEsTuya, true);
  assert.equal(f(con({ estadoAnterior: 'COMPLETADO', estadoNuevo: 'INICIADO' })).ok, false);
});

test('nombres con tildes, espacios o solo el primer nombre (filas viejas)', opts, () => {
  const f = cargar();
  assert.equal(f(con({ visitadoresAnteriores: 'ALEJANDRO  HERNÁNDEZ', visitadoresNuevos: 'ALEJANDRO HERNANDEZ' })), null);
  assert.equal(f(con({ nombre: 'MAURICIO HERRERA', visitadoresAnteriores: 'MAURICIO', visitadoresNuevos: 'MAURICIO' })), null);
  // Primer nombre igual pero apellido distinto: no es la misma persona.
  assert.equal(f(con({ nombre: 'ALEJANDRO GOMEZ' })).noEsTuya, true);
});

test('iniciada sin diligenciador en la hoja no se bloquea (como la pantalla)', opts, () => {
  assert.equal(cargar()(con({ visitadoresAnteriores: '', visitadoresNuevos: 'MAURICIO HERRERA', nombre: 'MAURICIO HERRERA' })), null);
});

test('fecha futura en Bogotá incluso con permiso de editar ajenas', opts, () => {
  const decide = cargar();
  for (const puedeEditarAjenas of [true,false]) {
    const args = {...base, puedeEditarAjenas, estadoAnterior:'ASIGNADO'};
    assert.equal(decide({...args, assignmentDate:'17/12/2026'}), null);
    assert.equal(decide({...args, assignmentDate:'18/12/2026'}).futura, true);
  }
});
