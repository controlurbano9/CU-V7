// ═══════════════════════════════════════════════════════════════
// tests/permisos-equipo.test.js — permisos por persona en Administración ›
// Equipo y fin de la lista fija de inspectores (2026-12-16).
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  inspectoresAsignables, inspectoresInspeccion, hayMarcaRecibeVisitas,
  gruposPermisos, marcaExcepcionesPermisos, planPermisosPersona,
  permisosEfectivosPersona, resumenCambioPermisos, alternarPermiso,
} = require('../utils.js');

const CATALOGO = [
  { clave: 'verTodo', grupo: 'Visitas', nombre: 'Ver todas las visitas' },
  { clave: 'asignar', grupo: 'Visitas', nombre: 'Asignar' },
  { clave: 'exportar', grupo: 'Visitas', nombre: 'Exportar' },
  { clave: 'pedirCita', grupo: 'Audiencias', nombre: 'Pedir cita' },
  { clave: 'procesosVer', grupo: 'Procesos', nombre: 'Ver procesos' },
  { clave: 'procesosGestionar', grupo: 'Procesos', nombre: 'Gestionar procesos' },
];
const POR_ROL = {
  INSPECTOR: ['pedirCita'],
  SUPERVISOR: ['verTodo', 'exportar', 'pedirCita', 'procesosVer', 'procesosGestionar'],
};

test('sin casillas en nadie: la lista fija de siempre', () => {
  const lista = [{ nombre: 'ALEJANDRO PEREZ' }, { nombre: 'VICTOR GOMEZ' }, { nombre: 'DANIEL ROJAS' }];
  assert.deepEqual(inspectoresAsignables(lista).map(i => i.nombre), ['ALEJANDRO PEREZ', 'DANIEL ROJAS']);
  assert.deepEqual(inspectoresInspeccion(lista).map(i => i.nombre), ['ALEJANDRO PEREZ', 'DANIEL ROJAS']);
  assert.equal(hayMarcaRecibeVisitas(lista), false);
});

test('con casillas: manda la casilla, no el nombre', () => {
  const lista = [
    { nombre: 'ALEJANDRO PEREZ', recibeVisitas: true, inspeccionesLugar: false },
    { nombre: 'VICTOR GOMEZ', recibeVisitas: false, inspeccionesLugar: true },
    { nombre: 'DANIEL ROJAS', recibeVisitas: false, inspeccionesLugar: false },
  ];
  assert.deepEqual(inspectoresAsignables(lista).map(i => i.nombre), ['ALEJANDRO PEREZ']);
  assert.deepEqual(inspectoresInspeccion(lista).map(i => i.nombre), ['VICTOR GOMEZ']);
  assert.equal(hayMarcaRecibeVisitas(lista), true);
});

test('lo que puede hacer, agrupado y en el orden del catálogo', () => {
  assert.deepEqual(gruposPermisos(CATALOGO, ['pedirCita', 'verTodo']), [
    { grupo: 'Visitas', nombres: ['Ver todas las visitas'] },
    { grupo: 'Audiencias', nombres: ['Pedir cita'] },
  ]);
  assert.deepEqual(gruposPermisos(CATALOGO, []), []);
});

test('marca +N/−N junto al nombre', () => {
  assert.equal(marcaExcepcionesPermisos({}), '');
  assert.equal(marcaExcepcionesPermisos({ permisosExtra: ['asignar', 'verTodo'] }), '+2');
  assert.equal(marcaExcepcionesPermisos({ permisosQuitados: 'exportar' }), '−1');
  assert.equal(marcaExcepcionesPermisos({ permisosExtra: 'asignar', permisosQuitados: ['exportar'] }), '+1 −1');
});

test('lo marcado se vuelve extra y quitados respecto del rol', () => {
  // Inspector con «Asignar» de más
  assert.deepEqual(planPermisosPersona('INSPECTOR', ['pedirCita', 'asignar'], POR_ROL),
    { extra: ['asignar'], quitados: [] });
  // Supervisor sin exportar
  assert.deepEqual(planPermisosPersona('SUPERVISOR', ['verTodo', 'pedirCita', 'procesosGestionar'], POR_ROL),
    { extra: [], quitados: ['exportar'] });
  // Gestionar procesos incluye verlos: ver no cuenta como quitado
  assert.deepEqual(planPermisosPersona('SUPERVISOR', ['verTodo', 'exportar', 'pedirCita', 'procesosGestionar'], POR_ROL),
    { extra: [], quitados: [] });
  // Inspector con gestionar procesos: ver va implícito, no cuenta como extra
  assert.deepEqual(planPermisosPersona('INSPECTOR', ['pedirCita', 'procesosGestionar'], POR_ROL),
    { extra: ['procesosGestionar'], quitados: [] });
  // Volver a lo del rol = sin excepciones
  assert.deepEqual(planPermisosPersona('INSPECTOR', POR_ROL.INSPECTOR, POR_ROL), { extra: [], quitados: [] });
});

test('efectivos: rol + extra − quitados; gestionar arrastra ver', () => {
  assert.deepEqual(permisosEfectivosPersona('INSPECTOR', ['procesosGestionar'], [], POR_ROL, CATALOGO),
    ['pedirCita', 'procesosVer', 'procesosGestionar']);
  assert.deepEqual(permisosEfectivosPersona('SUPERVISOR', [], ['exportar', 'procesosVer', 'procesosGestionar'], POR_ROL, CATALOGO),
    ['verTodo', 'pedirCita']);
});

test('resumen «Obtiene / Pierde» con los nombres del catálogo', () => {
  const r = resumenCambioPermisos(['pedirCita', 'exportar'], ['pedirCita', 'asignar'], CATALOGO);
  assert.equal(r.texto, 'Obtiene: Asignar · Pierde: Exportar');
  assert.equal(resumenCambioPermisos(['pedirCita'], ['pedirCita'], CATALOGO).texto, '');
});

test('Procesos por escalones: lo incluido no se guarda como excepción', () => {
  const plan = m => planPermisosPersona('INSPECTOR', m, POR_ROL);
  assert.deepEqual(plan(['pedirCita', 'carpetas']), { extra: ['carpetas'], quitados: [] });
  assert.deepEqual(plan(['pedirCita', 'procesosVer', 'carpetas']), { extra: ['carpetas'], quitados: [] });
  assert.deepEqual(plan(['pedirCita', 'procesosVer', 'carpetas', 'procesosGestionar']), { extra: ['procesosGestionar'], quitados: [] });
  // A un supervisor se le cambia gestionar por mover la carpeta.
  assert.deepEqual(planPermisosPersona('SUPERVISOR', ['verTodo', 'exportar', 'pedirCita', 'carpetas'], POR_ROL),
    { extra: ['carpetas'], quitados: ['procesosGestionar'] });
});

test('quitar un permiso quita lo que solo venía incluido en él', () => {
  assert.deepEqual(alternarPermiso('cupos', ['verTodo', 'pedirCita', 'cupos'], ['pedirCita']), ['pedirCita']);
  // Otro permiso marcado lo sigue trayendo, o lo trae el rol: se queda.
  assert.deepEqual(alternarPermiso('cupos', ['verTodo', 'cupos', 'inspecciones'], ['pedirCita']), ['verTodo', 'inspecciones']);
  assert.deepEqual(alternarPermiso('cupos', ['verTodo', 'cupos'], ['verTodo']), ['verTodo']);
  assert.deepEqual(alternarPermiso('procesosGestionar', ['procesosVer', 'carpetas', 'procesosGestionar'], []), []);
  assert.deepEqual(alternarPermiso('exportar', ['pedirCita'], ['pedirCita']), ['pedirCita', 'exportar']);
});
