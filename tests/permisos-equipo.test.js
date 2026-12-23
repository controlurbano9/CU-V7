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
  planPermisosPersona, permisosDeMas, diferenciasAcceso,
  permisosEfectivosPersona, alternarPermiso,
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

test('la ficha dice en palabras en qué se sale del rol', () => {
  const cat = CATALOGO.concat([{ clave: 'carpetas', grupo: 'Procesos', nombre: 'x' }]);
  const dif = (rol, extra, quitados) => diferenciasAcceso(
    { rol, permisos: permisosEfectivosPersona(rol, extra, quitados, POR_ROL, cat) }, POR_ROL, cat);
  assert.deepEqual(dif('INSPECTOR', [], []), []);
  assert.deepEqual(dif('SUPERVISOR', [], []), []);
  assert.deepEqual(dif('SUPERVISOR', ['asignar'], ['exportar']), ['Además: asigna visitas y anula radicados', 'No exporta desde Buscar']);
  // Los pasos de Procesos que otro incluye no se repiten.
  assert.deepEqual(dif('INSPECTOR', ['carpetas'], []), ['Además: mueve carpetas']);
  assert.deepEqual(dif('INSPECTOR', ['procesosGestionar', 'exportar'], []), ['Además: exporta desde Buscar y gestiona procesos']);
});

test('obtiene / pierde: solo lo que cambia', () => {
  assert.deepEqual(permisosDeMas(['pedirCita', 'procesosVer', 'carpetas'], ['pedirCita']), ['carpetas']);
  assert.deepEqual(permisosDeMas(['pedirCita', 'procesosVer', 'carpetas'], ['pedirCita', 'procesosVer']), ['carpetas']);
  assert.deepEqual(permisosDeMas(['verTodo', 'cupos'], []), ['verTodo', 'cupos']);
  assert.deepEqual(permisosDeMas(['pedirCita'], ['pedirCita']), []);
});
