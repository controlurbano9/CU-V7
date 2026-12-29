// ═══════════════════════════════════════════════════════════════
// tests/permisos-backend.test.js — permisos por persona en el servidor
// (TASK permisos 01, 2026-12-16; PROPUESTA-permisos.md).
//
// 1. _permisosDe: los defaults de cada rol son los de la tabla; extra suma,
//    quitados resta, lo desconocido se ignora, rol vacío = INSPECTOR y
//    procesosGestionar arrastra procesosVer.
// 2. Equivalencia con hoy: control por control, cada rol sin excepciones
//    obtiene con el nuevo cálculo lo mismo que con el rol que hoy lo permite.
// 3. Contrato: ningún case del router sigue decidiendo por rol lo que pasó a
//    permiso, y _soloAdminOSupervisor desapareció.
// 4. _planPermisosUsuario: normalización y rechazos.
// 5. De punta a punta con el doPost real: misPermisos, login,
//    listarUsuariosAdmin, guardarPermisosUsuario, cambiarRol, el radicador con
//    un permiso extra y la migración de los dos datos de la persona.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const BACKEND = path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const hay = fs.existsSync(BACKEND);
const opts = { skip: hay ? false : 'apps_script_unificado.js no está en esta copia' };
const SRC = hay ? fs.readFileSync(BACKEND, 'utf8') : '';

// Lo que sale del vm viene con otro Array.prototype: se pasa por JSON.
const plain = x => JSON.parse(JSON.stringify(x === undefined ? null : x));
const orden = a => plain(a).slice().sort();
const TODOS = ['verTodo', 'radicar', 'asignar', 'editarAjenas', 'completar', 'reiterados', 'exportar',
  'reglasAgenda', 'inspecciones', 'cancelarInspeccion', 'pedirCita', 'cupos', 'observaciones',
  'procesosVer', 'carpetas', 'procesosGestionar', 'administrar'];

// ── 1 y 4: funciones puras (la sección [INI:Permisos]…[FIN:Permisos]) ──
function cargar() {
  const marca = SRC.indexOf('[INI:Permisos]'), fin = SRC.indexOf('[FIN:Permisos]');
  assert.ok(marca > 0 && fin > marca, 'falta la sección [INI:Permisos]…[FIN:Permisos]');
  const piezas = [
    // La marca va dentro de la primera línea de comentario: se arranca en el principio de esa línea.
    SRC.slice(SRC.lastIndexOf('\n', marca) + 1, fin),
    /var ACCIONES_RADICADOR = \{[\s\S]*?\};/.exec(SRC)[0],
    /function _colIndex\([^)]*\) \{[\s\S]*?\n\}/.exec(SRC)[0],
  ];
  const ctx = vm.createContext({});
  vm.runInContext(piezas.join('\n'), ctx);
  return name => vm.runInContext(name, ctx);
}

const ROLES = ['', 'INSPECTOR', 'SUPERVISOR', 'RADICADOR', 'ADMIN'];

test('catálogo: 17 permisos con clave, grupo y nombre en español, como en la propuesta', opts, () => {
  const g = cargar();
  const cat = plain(g('PERMISOS_CATALOGO'));
  assert.equal(cat.length, 17);
  assert.deepEqual(orden(cat.map(p => p.clave)), orden(TODOS));
  cat.forEach(p => {
    assert.ok(p.clave && p.grupo && p.nombre, JSON.stringify(p));
    assert.ok(!/[a-z]/.test(p.nombre.slice(0, 1)), 'el nombre arranca en mayúscula');
  });
  assert.deepEqual(orden([...new Set(cat.map(p => p.grupo))]), orden(['Visitas', 'Agenda', 'Audiencias', 'Procesos', 'Administración']));
  // Cada clave del mapa de acciones y de los roles existe en el catálogo.
  const acciones = plain(g('ACCIONES_POR_PERMISO')), roles = plain(g('PERMISOS_POR_ROL'));
  Object.keys(acciones).forEach(c => assert.ok(cat.some(p => p.clave === c), 'acción sin permiso: ' + c));
  Object.keys(roles).forEach(r => roles[r].forEach(c => assert.ok(cat.some(p => p.clave === c), r + ' trae un permiso que no existe: ' + c)));
  assert.deepEqual(orden(Object.keys(roles)), orden(ROLES.slice(1)));
  assert.equal(g('_nombrePermiso')('cupos'), 'Administrar cupos y citas (liberar, reprogramar, Excel)');
  assert.equal(g('_nombrePermiso')('no-existe'), 'no-existe');
});

test('_permisosDe: los defaults de cada rol son los de la tabla de la propuesta', opts, () => {
  const f = cargar()('_permisosDe');
  assert.deepEqual(plain(f({ rol: '' })), ['pedirCita']);
  assert.deepEqual(plain(f({ rol: 'INSPECTOR' })), ['pedirCita']);
  assert.deepEqual(plain(f({ rol: 'JEFE' })), ['pedirCita'], 'rol desconocido = INSPECTOR');
  assert.deepEqual(plain(f({ rol: ' inspector ' })), ['pedirCita'], 'sin importar mayúsculas ni espacios');
  assert.deepEqual(plain(f({ rol: 'SUPERVISOR' })), ['verTodo', 'radicar', 'exportar', 'inspecciones', 'pedirCita', 'observaciones', 'procesosVer', 'carpetas', 'procesosGestionar']);
  assert.deepEqual(plain(f({ rol: 'RADICADOR' })), ['verTodo', 'radicar']);
  assert.deepEqual(plain(f({ rol: 'ADMIN' })), TODOS, 'el admin trae los 17, en el orden del catálogo');
  assert.deepEqual(plain(f(null)), []);
  assert.deepEqual(plain(f({})), ['pedirCita']);
});

test('_permisosDe: extra suma, quitados resta, lo desconocido se ignora; sale en orden del catálogo', opts, () => {
  const f = cargar()('_permisosDe');
  // La celda de la hoja: claves separadas por coma.
  assert.deepEqual(plain(f({ rol: 'INSPECTOR', permisosExtra: 'exportar, radicar' })), ['radicar', 'exportar', 'pedirCita']);
  // Lista, como la manda el cliente; canónico y sin repetir.
  assert.deepEqual(plain(f({ rol: 'INSPECTOR', permisosExtra: ['Exportar', ' RADICAR '] })), ['radicar', 'exportar', 'pedirCita']);
  // Quitado manda sobre extra, y extra que el rol ya trae no cambia nada.
  assert.deepEqual(plain(f({ rol: 'INSPECTOR', permisosExtra: ['exportar'], permisosQuitados: ['exportar'] })), ['pedirCita']);
  assert.deepEqual(plain(f({ rol: 'ADMIN', permisosExtra: ['verTodo'] })), plain(f({ rol: 'ADMIN' })));
  // Lo que no está en el catálogo no cuenta ni para sumar ni para restar.
  assert.deepEqual(plain(f({ rol: 'INSPECTOR', permisosExtra: ['volar', ''], permisosQuitados: ['volar'] })), ['pedirCita']);
});

test('_permisosDe: procesosGestionar exige procesosVer (si alguien tiene gestionar sin ver, se le suma ver)', opts, () => {
  const f = cargar()('_permisosDe');
  assert.deepEqual(plain(f({ rol: 'INSPECTOR', permisosExtra: ['procesosGestionar'] })), ['pedirCita', 'procesosVer', 'carpetas', 'procesosGestionar']);
  // Al supervisor quitarle solo ver no le quita nada mientras siga con gestionar.
  assert.deepEqual(plain(f({ rol: 'SUPERVISOR', permisosQuitados: 'exportar, procesosVer' })),
    ['verTodo', 'radicar', 'inspecciones', 'pedirCita', 'observaciones', 'procesosVer', 'carpetas', 'procesosGestionar']);
  // Sin gestionar, sí se quita ver.
  assert.deepEqual(plain(f({ rol: 'SUPERVISOR', permisosQuitados: ['procesosVer', 'procesosGestionar'] })),
    ['verTodo', 'radicar', 'exportar', 'inspecciones', 'pedirCita', 'observaciones']);
  // Al admin quitarle todo menos gestionar, ver vuelve por gestionar; sin gestionar, no.
  assert.deepEqual(plain(f({ rol: 'ADMIN', permisosQuitados: TODOS.filter(c => c !== 'procesosGestionar').join(', ') })),
    ['procesosVer', 'carpetas', 'procesosGestionar']);
  assert.deepEqual(plain(f({ rol: 'ADMIN', permisosQuitados: TODOS.join(', ') })), []);
});

test('_tienePermiso / _exigePermiso: usan los permisos ya calculados o los sacan del rol', opts, () => {
  const g = cargar();
  assert.equal(g('_tienePermiso')({ usuario: { rol: 'ADMIN' } }, 'asignar'), true, 'sin permisos calculados: del rol');
  assert.equal(g('_tienePermiso')({ usuario: { rol: 'ADMIN', permisos: [] } }, 'asignar'), false, 'si vienen calculados, mandan');
  assert.equal(g('_tienePermiso')({ usuario: { rol: 'INSPECTOR', permisosExtra: 'asignar' } }, 'asignar'), true);
  assert.equal(g('_tienePermiso')(null, 'asignar'), false);
  assert.equal(g('_tienePermiso')({ usuario: { rol: 'ADMIN' } }, 'no-existe'), false);
  assert.equal(g('_exigePermiso')({ usuario: { rol: 'ADMIN' } }, 'asignar'), null);
  assert.deepEqual(plain(g('_exigePermiso')({ usuario: { rol: 'INSPECTOR' } }, 'asignar')),
    { ok: false, error: 'Sin permiso: Asignar, reasignar y quitar visitas.' });
  assert.deepEqual(plain(g('_exigePermiso')({}, 'cupos')),
    { ok: false, error: 'Sin permiso: Administrar cupos y citas (liberar, reprogramar, Excel).' });
});

// ── 2: equivalencia con lo que hoy permite el código ──
// Control por control, tal como está hoy (columna «Hoy» de la TASK): acción,
// permiso que lo cubre y roles que hoy lo pasan. '' = rol vacío (inspector).
const A = ['ADMIN'], AS = ['ADMIN', 'SUPERVISOR'], ASR = ['ADMIN', 'SUPERVISOR', 'RADICADOR'];
const TODO = ['ADMIN', 'SUPERVISOR', 'INSPECTOR', ''];
const HOY = [
  // _soloAdmin(auth) en el router
  ['asignarRadicado', 'asignar', A], ['desasignarRadicado', 'asignar', A], ['crearNuevaVisitaAsignada', 'asignar', A],
  // Acción nueva (2026-12-17): solo el admin, con el permiso de asignar.
  ['anularRadicado', 'asignar', A],
  ['completarRegistro', 'completar', A], ['reabrirVisita', 'completar', A], ['generarPdfActa', 'completar', A],
  ['generarSolicitudVigilancia', 'completar', A],
  ['bloquearDiaAgenda', 'reglasAgenda', A], ['quitarBloqueoAgenda', 'reglasAgenda', A],
  ['cancelarInspeccion', 'cancelarInspeccion', A],
  ['liberarCupo', 'cupos', A], ['reprogramarCupo', 'cupos', A], ['marcarPegadasExcel', 'cupos', A],
  ['agregarCupos', 'cupos', A], ['confirmarCuposApartados', 'cupos', A], ['eliminarCupos', 'cupos', A], ['bloquearCupos', 'cupos', A],
  ['leerPendientesAdmin', 'administrar', A], ['marcarHallazgoRevisado', 'administrar', A],
  ['generarReporteEvidencias', 'administrar', A], ['leerReportesEvidencias', 'administrar', A],
  // rol === 'ADMIN' en el router
  ['confirmarAgenda', 'asignar', A], ['guardarOrdenDia', 'asignar', A],
  ['agregar', 'completar', A], ['actualizar', 'completar', A],
  ['agregarReiterado', 'reiterados', A], ['quitarReiterado', 'reiterados', A],
  ['leerConfigAgenda', 'reglasAgenda', A], ['guardarConfigAgenda', 'reglasAgenda', A],
  // dentro de funciones
  ['actualizar', 'editarAjenas', A],             // _decisionGuardadoVisita (a.rol === 'ADMIN')
  ['actualizar', 'asignar', A],                  // fecha de asignación (rol === 'ADMIN')
  ['registrarExportacion', 'exportar', AS],      // _registrarExportacion
  ['registrarRadicado', 'radicar', ASR],         // admin, supervisor y radicador
  ['corregirRadicado', 'radicar', ASR],
  ['leerConfigAgenda', 'verTodo', AS],
  ['agendaAudiencias', 'verTodo', AS],           // el recorte a lo propio
  ['agendaAudiencias', 'cupos', A],              // completadas y pegadas del Excel (esAdmin)
  ['leerLogAuditoria', 'administrar', A],        // leerLogAuditoriaBackend (sin sesión: «Acceso restringido»)
  // _soloAdminOSupervisor
  ['decretarInspeccion', 'inspecciones', AS], ['programarInspecciones', 'inspecciones', AS],
  ['devolverInspeccion', 'inspecciones', AS],
  ['guardarObservacionAudiencia', 'observaciones', AS],
  ['listarProcesos', 'procesosVer', AS], ['abrirActaAudiencia', 'procesosVer', AS], ['guardarActaAudiencia', 'procesosGestionar', AS],
  ['abrirProceso', 'procesosGestionar', AS], ['guardarActuaciones', 'procesosGestionar', AS],
  ['moverCarpeta', 'carpetas', AS], ['marcarPendienteRevisado', 'procesosGestionar', AS], ['pedirNumeroSuelto', 'procesosGestionar', AS],
  // hoy: cualquiera menos RADICADOR (lo frena _requireAuth)
  ['reservarCupo', 'pedirCita', TODO], ['apartarCupos', 'pedirCita', TODO],
  // Citaciones y orden preventiva (2026-12-28): además, cada acción revisa que participe en el caso.
  ['documentosDelCaso', 'pedirCita', TODO], ['abrirDocumentoCaso', 'pedirCita', TODO], ['generarCitacion', 'pedirCita', TODO],
  ['guardarCopiaDocumento', 'pedirCita', TODO], ['documentosDelCaso', 'procesosVer', AS], ['abrirDocumentoCaso', 'procesosVer', AS],
  ['generarOrdenPreventiva', 'procesosGestionar', AS], ['editarPersonasCita', 'procesosGestionar', AS],
];

test('equivalencia: cada rol sin excepciones obtiene lo mismo que hoy, control por control', opts, () => {
  const g = cargar();
  const permisos = r => plain(g('_permisosDe')({ rol: r }));
  const gateRadicador = a => !!g('_accionesRadicador')({ rol: 'RADICADOR', permisosExtra: [] })[a];
  HOY.forEach(([accion, clave, hoy]) => {
    assert.ok(g('ACCIONES_POR_PERMISO')[clave].includes(accion), `ACCIONES_POR_PERMISO.${clave} no cubre ${accion}`);
    ROLES.forEach(rol => {
      // El radicador además pasa por su lista cerrada en _requireAuth.
      const nuevo = permisos(rol).includes(clave) && (rol !== 'RADICADOR' || gateRadicador(accion));
      assert.equal(nuevo, hoy.includes(rol), `${accion} (${clave}) con rol "${rol}": hoy ${hoy.includes(rol)}, nuevo ${nuevo}`);
    });
  });
});

test('equivalencia: el mapa de acciones no cubre más que la tabla, y el radicador no gana nada el día del despliegue', opts, () => {
  const g = cargar();
  const pares = new Set(HOY.map(h => h[0] + '|' + h[1]));
  const acciones = plain(g('ACCIONES_POR_PERMISO'));
  Object.keys(acciones).forEach(clave => acciones[clave].forEach(accion => {
    assert.ok(pares.has(accion + '|' + clave), `ACCIONES_POR_PERMISO tiene un par que no está en la tabla: ${accion} (${clave})`);
  }));
  // Su lista no cambia mientras no tenga extras: verTodo y radicar del rol no le abren leerConfigAgenda ni agendaAudiencias.
  const base = plain(g('_accionesRadicador')({ rol: 'RADICADOR', permisosExtra: [] }));
  assert.deepEqual(orden(Object.keys(base)), orden(Object.keys(g('ACCIONES_RADICADOR'))));
  ['leerConfigAgenda', 'agendaAudiencias', 'registrarExportacion', 'asignarRadicado'].forEach(a => assert.equal(base[a], undefined, a));
  // Con un permiso extra pasan las acciones de ese permiso, y solo esas.
  const conExtra = plain(g('_accionesRadicador')({ rol: 'RADICADOR', permisosExtra: 'exportar, inspecciones' }));
  assert.equal(conExtra.registrarExportacion, true);
  assert.equal(conExtra.programarInspecciones, true);
  assert.equal(conExtra.registrarRadicado, true, 'y las de su lista');
  assert.equal(conExtra.asignarRadicado, undefined);
  // Aunque alguien escriba a mano verTodo (que el rol ya trae) en PERMISOS_EXTRA, no abre nada.
  const manual = plain(g('_accionesRadicador')({ rol: 'RADICADOR', permisosExtra: 'verTodo, VER TODO' }));
  assert.deepEqual(orden(Object.keys(manual)), orden(Object.keys(g('ACCIONES_RADICADOR'))));
});

// ── 3: contrato sobre el texto del backend ──
function caso(src, accion) {
  let i = src.indexOf("case '" + accion + "':");
  assert.ok(i > 0, 'falta el case ' + accion);
  for (;;) {
    const fin = Math.min(...[src.indexOf('\n      case ', i + 1), src.indexOf('\n      default:', i + 1)].filter(x => x > 0));
    const bloque = src.slice(i, fin);
    // Dos case con el mismo cuerpo (agregarReiterado / quitarReiterado): el primero queda solo con la etiqueta.
    if (bloque.slice(bloque.indexOf(':') + 1).trim()) return bloque;
    i = fin + 1;
  }
}
function fn(src, nombre) {
  const m = new RegExp('function ' + nombre + '\\([^)]*\\) \\{[\\s\\S]*?\\n\\}').exec(src);
  assert.ok(m, 'no se encontró ' + nombre);
  return m[0];
}
const sinComentarios = s => s.replace(/\/\/[^\n]*/g, '');
const POR_ROL = /rol\s*[!=]==\s*'ADMIN'|_soloAdmin\(/;

test('contrato: ningún case del router sigue decidiendo por rol lo que pasó a permiso; _soloAdminOSupervisor desapareció', opts, () => {
  assert.ok(!/_soloAdminOSupervisor/.test(sinComentarios(SRC)), 'queda una referencia a _soloAdminOSupervisor');
  const router = SRC.slice(SRC.indexOf('function doPost(e)'), SRC.indexOf('function doGet(e)'));
  // Controles que viven dentro de la función (no en el case).
  const dentro = ['agregar', 'actualizar', 'guardarOrdenDia', 'registrarRadicado', 'registrarExportacion', 'agendaAudiencias', 'leerLogAuditoria'];
  const clavesDe = a => HOY.filter(h => h[0] === a).map(h => h[1]);
  new Set(HOY.map(h => h[0])).forEach(accion => {
    const bloque = caso(router, accion);
    assert.ok(!POR_ROL.test(bloque), `'${accion}' todavía decide por rol o con _soloAdmin:\n${bloque}`);
    if (dentro.includes(accion)) return;
    clavesDe(accion).forEach(clave => assert.ok(bloque.includes("_exigePermiso(auth, '" + clave + "')"), `'${accion}' no exige ${clave}`));
  });
  // Los de adentro: la función lleva el permiso y ningún rol (viven fuera del router).
  assert.ok(fn(SRC, '_registrarExportacion').includes("_exigePermiso(auth, 'exportar')"));
  assert.ok(fn(SRC, 'registrarRadicado').includes("_exigePermiso(auth, 'radicar')"));
  assert.ok(fn(SRC, 'guardarOrdenDia').includes("_tienePermiso(auth, 'asignar')"));
  ['guardarOrdenDia', 'registrarRadicado', '_registrarExportacion', 'liberarCupo', 'reprogramarCupo', 'agendaAudiencias', '_decisionGuardadoVisita', 'leerLogAuditoriaBackend']
    .forEach(n => assert.ok(!/rol\s*[!=]==?\s*'ADMIN'|\.rol\b/.test(sinComentarios(fn(SRC, n))), n + ' todavía mira el rol'));
  ['liberarCupo', 'reprogramarCupo'].forEach(n => assert.ok(fn(SRC, n).includes("_exigePermiso(auth, 'cupos')"), n));
  assert.ok(fn(SRC, '_decisionGuardadoVisita').includes('a.puedeEditarAjenas'));
  assert.ok(fn(SRC, 'agendaAudiencias').includes("_tienePermiso(auth, 'cupos')") && fn(SRC, 'agendaAudiencias').includes('_veAudienciasTodas(auth)') &&
    fn(SRC, '_veAudienciasTodas').includes("_tienePermiso(auth, 'verTodo')"));
  assert.ok(fn(SRC, '_armarAgendaAudiencias').includes('administraCupos'));
  assert.ok(fn(SRC, 'leerLogAuditoriaBackend').includes("'administrar'"));
  // El case 'actualizar': los tres permisos, y la fecha de asignación con asignar.
  const actualizar = caso(router, 'actualizar');
  ['completar', 'editarAjenas', 'asignar'].forEach(c => assert.ok(actualizar.includes("_tienePermiso(auth, '" + c + "')"), 'actualizar no usa ' + c));
  assert.ok(actualizar.includes('puedeEditarAjenas:'));
  assert.ok(!/rol:/.test(sinComentarios(actualizar)), 'actualizar no debe pasar el rol a _decisionGuardadoVisita');
  assert.ok(caso(router, 'agregar').includes("_tienePermiso(auth, 'completar')"));
  // Lo que se queda por rol ADMIN, sin permiso, sigue con _soloAdmin.
  ['resetPin', 'toggleActivo', 'generarPinTemporal', 'cambiarRol', 'agregarUsuario', 'guardarPermisosUsuario']
    .forEach(a => assert.match(caso(router, a), /_soloAdmin\(auth\)/, a));
  // 2026-12-24: decide la sesión ya validada (_soloAdmin), no datos.usuario/datos.hash.
  assert.match(fn(SRC, 'listarUsuariosAdminBackend'), /_soloAdmin\(auth\)/);
  // Lo que se queda igual: la regla del sustanciador y la lista del PIN temporal.
  assert.match(fn(SRC, '_permisoNovedades'), /_tienePermiso\(auth, 'cupos'\)/);
  assert.match(fn(SRC, '_permisoNovedades'), /u\.rol === 'SUPERVISOR'/);
  assert.match(SRC, /var ACCIONES_CON_PIN_TEMPORAL = \{ 'cambiarMiPin': true, 'log': true, 'estadoPedido': true \};/);
  // Su base sigue siendo la lista cerrada, ahora con misPermisos.
  assert.match(SRC, /var ACCIONES_RADICADOR = \{[\s\S]*?'misPermisos': true,[\s\S]*?\};/);
  assert.ok(!/ACCIONES_CON_PIN_TEMPORAL = \{[^}]*misPermisos/.test(SRC), 'misPermisos no entra con PIN temporal');
});

test('contrato: las acciones nuevas existen en el router', opts, () => {
  const router = SRC.slice(SRC.indexOf('function doPost(e)'), SRC.indexOf('function doGet(e)'));
  const mis = caso(router, 'misPermisos');
  ['rol', 'permisos', 'recibeVisitas', 'inspeccionesLugar'].forEach(k => assert.ok(mis.includes(k + ':'), 'misPermisos no devuelve ' + k));
  assert.ok(!/_soloAdmin|_exigePermiso/.test(mis), 'misPermisos es para cualquier sesión válida');
  assert.match(caso(router, 'guardarPermisosUsuario'), /_soloAdmin\(auth\) \|\| guardarPermisosUsuario\(ss, datos, auth\)/);
  // verificarLogin sigue devolviendo lo de antes y suma lo nuevo.
  const login = fn(SRC, 'verificarLogin');
  ['usuario: u.nombre', 'cargo: u.cargo', 'rol: u.rol', 'debeCambiarPin: u.pinTemporal', 'permisos: u.permisos', 'recibeVisitas:', 'inspeccionesLugar:']
    .forEach(k => assert.ok(login.includes(k), 'verificarLogin no devuelve ' + k));
});

// ── 4: _planPermisosUsuario ──
test('_planPermisosUsuario: normaliza contra el rol (en extra lo que el rol no trae; en quitados lo que sí)', opts, () => {
  const p = cargar()('_planPermisosUsuario');
  // Lo que el rol trae no va en extra; lo que no trae no va en quitados.
  let r = plain(p('INSPECTOR', ['exportar', 'radicar'], ['pedirCita', 'administrar']));
  assert.deepEqual(r, { ok: true, extra: ['exportar', 'radicar'], quitados: ['pedirCita'] });
  r = plain(p('ADMIN', [], TODOS));
  assert.deepEqual(r, { ok: true, extra: [], quitados: TODOS.filter(c => c !== 'carpetas') }, 'al admin todo lo que trae se le puede quitar');
  assert.equal(plain(p('SUPERVISOR', 'exportar', 'exportar')).ok, false, 'mismo permiso en extra y quitados se rechaza aunque el rol lo traiga');
  r = plain(p('RADICADOR ', 'radicar, exportar', 'verTodo'));
  assert.deepEqual(r, { ok: true, extra: ['exportar'], quitados: ['verTodo'] }, 'lo que el radicador ya trae no va en extra');
  assert.equal(plain(p('JEFE', ['asignar'], ['asignar'])).ok, false);
  // Un admin al que se le quita ver pero sigue con gestionar: se guarda tal cual; el cálculo le suma ver.
  assert.deepEqual(plain(p('ADMIN', [], ['procesosVer'])), { ok: true, extra: [], quitados: ['procesosVer'] });
  // Vacíos y nulos: plan vacío.
  assert.deepEqual(plain(p('INSPECTOR', null, undefined)), { ok: true, extra: [], quitados: [] });
});

test('_planPermisosUsuario: rechaza claves que no existen y el mismo permiso en extra y quitados', opts, () => {
  const p = cargar()('_planPermisosUsuario');
  assert.deepEqual(plain(p('INSPECTOR', ['exportar', 'volar'], [])), { ok: false, error: 'Permiso no válido: volar' });
  assert.equal(plain(p('INSPECTOR', [], ['pedirCita', 'x-y'])).error, 'Permiso no válido: x-y');
  assert.equal(plain(p('SUPERVISOR', ['asignar'], ['Asignar'])).error, 'Un permiso no puede estar agregado y quitado a la vez: Asignar, reasignar y quitar visitas');
  // Solo la normalización (la usa cambiarRolUsuario): lo desconocido no se cuela y los repetidos se van.
  assert.deepEqual(plain(cargar()('_normalizarExcepciones')('SUPERVISOR', 'asignar, ASIGNAR, volar', 'radicar, volar')),
    { extra: ['asignar'], quitados: ['radicar'] });
});

test('_resumenCambioPermisos: una línea con solo lo que cambió, o vacío si nada', opts, () => {
  const r = cargar()('_resumenCambioPermisos');
  const antes = { permisos: ['pedirCita', 'exportar'], recibeVisitas: false, inspeccionesLugar: true };
  assert.equal(r('X', antes, antes), '');
  assert.equal(r('X', antes, { permisos: ['pedirCita', 'exportar', 'asignar'], recibeVisitas: true, inspeccionesLugar: false }),
    'Permisos de X: obtiene Asignar, reasignar y quitar visitas; recibe visitas: sí; inspecciones al lugar: no');
  assert.equal(r('X', antes, { permisos: ['pedirCita'], recibeVisitas: false, inspeccionesLugar: true }),
    'Permisos de X: pierde Exportar desde Buscar');
  assert.equal(r('X', antes, { permisos: ['pedirCita', 'exportar'], recibeVisitas: true, inspeccionesLugar: true }),
    'Permisos de X: recibe visitas: sí');
  assert.equal(r('X', {}, { permisos: ['pedirCita'] }), 'Permisos de X: obtiene Pedir cita');
  assert.equal(r('X', { permisos: ['exportar'], recibeVisitas: true }, { permisos: ['exportar'], recibeVisitas: true, inspeccionesLugar: true }),
    'Permisos de X: inspecciones al lugar: sí');
});

// ── 5: de punta a punta con el doPost real y una hoja USUARIOS falsa ──
const sha = (t) => crypto.createHash('sha256').update(String(t), 'utf8').digest('hex');

function hoja(filas) {
  const s = {
    _v: filas,
    escrituras: 0,
    getLastRow() { return s._v.length; },
    getLastColumn() { return Math.max(0, ...s._v.map(r => r.length)); },
    getDataRange() {
      return { getValues() {
        const w = s.getLastColumn();
        return s._v.map(r => { const c = r.slice(); while (c.length < w) c.push(''); return c; });
      } };
    },
    getRange(r, c, nr = 1, nc = 1) {
      return {
        getValues() {
          const out = [];
          for (let i = 0; i < nr; i++) {
            const row = [];
            for (let j = 0; j < nc; j++) { const v = (s._v[r - 1 + i] || [])[c - 1 + j]; row.push(v == null ? '' : v); }
            out.push(row);
          }
          return out;
        },
        getValue() { const v = (s._v[r - 1] || [])[c - 1]; return v == null ? '' : v; },
        setValues(m) { m.forEach((fila, i) => fila.forEach((v, j) => this._set(r + i, c + j, v))); return this; },
        _set(rr, cc, v) { s.escrituras++; while (s._v.length < rr) s._v.push([]); const row = s._v[rr - 1]; while (row.length < cc) row.push(''); row[cc - 1] = v; },
        setValue(v) { this._set(r, c, v); return this; },
      };
    },
    appendRow(r) { s._v.push(r.slice()); },
    setFrozenRows() {},
    protect() { return { setDescription() {} }; },
  };
  return s;
}

// Mundo nuevo por prueba: USUARIOS con un admin (fila 2), un inspector (3),
// un radicador (4; con un espacio al final en el rol, como en la hoja real)
// y una supervisora (5).
function mundo(extraHojas) {
  const hojas = Object.assign({
    USUARIOS: hoja([
      ['NOMBRE', 'HASH', 'ACTIVO', 'CARGO', 'ROL'],
      ['DANIEL PEDRAZA', sha('4826'), 'SI', 'Profesional', 'ADMIN'],
      ['MAURICIO HERRERA', sha('7391'), 'SI', 'Contratista', 'INSPECTOR'],
      ['NELSON CUERVO', sha('5062'), 'SI', 'Auxiliar', 'RADICADOR '],
      ['PATRICIA LOPEZ', sha('2468'), 'SI', 'Sustanciadora', 'SUPERVISOR'],
    ]),
    LOG_AUDITORIA: hoja([['FECHA', 'USUARIO', 'ACCION']]),
  }, extraHojas || {});
  const ss = {
    getSheetByName: (n) => hojas[n] || null,
    insertSheet: (n) => (hojas[n] = hoja([])),
  };
  const cache = new Map(), logs = [];
  const ctx = vm.createContext({
    SpreadsheetApp: { openById: () => ss },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (_a, t) => Array.from(crypto.createHash('sha256').update(t, 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)),
      getUuid: () => crypto.randomUUID(),
      formatDate: (d) => d.toISOString(),
    },
    CacheService: { getScriptCache: () => ({
      get: k => (cache.has(k) ? cache.get(k) : null), put: (k, v) => cache.set(k, v),
      remove: k => cache.delete(k), getAll: () => ({}), putAll() {}, removeAll() {},
    }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ setMimeType: () => ({ s }) }) },
    Logger: { log: (m) => logs.push(String(m)) },
    console,
  });
  vm.runInContext(SRC, ctx);
  const post = (datos) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(datos) } }).s);
  const ses = (nombre, pin) => ({ sesionUsuario: nombre, sesionHash: sha(pin) });
  const col = (n) => hojas.USUARIOS._v[0].indexOf(n);
  // Solo las líneas de LOG_AUDITORIA (sin el encabezado).
  const log = () => hojas.LOG_AUDITORIA._v.slice(1).map(r => r[2]);
  // El cliente aún manda usuario/hash en listarUsuariosAdmin y leerLogAuditoria: el servidor ya no los mira.
  const admin = ses('DANIEL PEDRAZA', '4826');
  return { hojas, post, ses, ctx, cache, logs, usuarios: hojas.USUARIOS, col, log,
    admin, adminCred: Object.assign({ usuario: 'DANIEL PEDRAZA', hash: sha('4826') }, admin),
    insp: ses('MAURICIO HERRERA', '7391'), rad: ses('NELSON CUERVO', '5062'), sup: ses('PATRICIA LOPEZ', '2468') };
}

test('backend: misPermisos devuelve rol, permisos y los dos datos de la persona; no con PIN temporal', opts, () => {
  const m = mundo();
  const a = m.post({ accion: 'misPermisos', ...m.admin });
  assert.equal(a.ok, true);
  assert.equal(a.rol, 'ADMIN');
  assert.deepEqual(a.permisos, TODOS);
  assert.equal(a.recibeVisitas, false);
  assert.equal(a.inspeccionesLugar, false);
  const i = m.post({ accion: 'misPermisos', ...m.insp });
  assert.deepEqual([i.ok, i.rol, i.permisos, i.recibeVisitas, i.inspeccionesLugar], [true, 'INSPECTOR', ['pedirCita'], false, false]);
  // El radicador puede pedirlo (está en su lista) y el rol le llega sin el espacio de la hoja.
  const r = m.post({ accion: 'misPermisos', ...m.rad });
  assert.deepEqual([r.ok, r.rol, r.permisos], [true, 'RADICADOR', ['verTodo', 'radicar']]);
  // Con PIN temporal la sesión solo sirve para elegir el PIN.
  const g = m.post({ accion: 'generarPinTemporal', fila: 3, nombreConocido: 'MAURICIO HERRERA', ...m.admin });
  const tmp = m.post({ accion: 'misPermisos', ...m.ses('MAURICIO HERRERA', g.pin) });
  assert.deepEqual([tmp.ok, tmp.debeCambiarPin], [false, true]);
  // Sin sesión, nada.
  assert.equal(m.post({ accion: 'misPermisos' }).ok, false);
});

test('backend: el login trae permisos, recibeVisitas e inspeccionesLugar sin quitar nada', opts, () => {
  const m = mundo();
  const l = m.post({ accion: 'login', nombre: 'PATRICIA LOPEZ', hash: sha('2468') });
  assert.deepEqual([l.ok, l.usuario, l.cargo, l.rol, l.debeCambiarPin], [true, 'PATRICIA LOPEZ', 'Sustanciadora', 'SUPERVISOR', false]);
  assert.deepEqual(l.permisos, ['verTodo', 'radicar', 'exportar', 'inspecciones', 'pedirCita', 'observaciones', 'procesosVer', 'carpetas', 'procesosGestionar']);
  assert.deepEqual([l.recibeVisitas, l.inspeccionesLugar], [false, false]);
  // Lo que hay en las columnas nuevas se refleja al instante.
  m.usuarios._v[0].push('PERMISOS_EXTRA', 'PERMISOS_QUITADOS', 'RECIBE_VISITAS', 'INSPECCIONES_LUGAR');
  m.usuarios._v[4].push('asignar', 'observaciones', 'SI', 'SI');
  const l2 = m.post({ accion: 'login', nombre: 'PATRICIA LOPEZ', hash: sha('2468') });
  assert.deepEqual(l2.permisos, ['verTodo', 'radicar', 'asignar', 'exportar', 'inspecciones', 'pedirCita', 'procesosVer', 'carpetas', 'procesosGestionar']);
  assert.deepEqual([l2.recibeVisitas, l2.inspeccionesLugar], [true, true]);
});

test('backend: el radicador con un permiso extra pasa a las acciones de ese permiso; sin extra, igual que hoy', opts, () => {
  let m = mundo();
  const denied = m.post({ accion: 'registrarExportacion', filas: 1, columnas: ['RADICADO'], ...m.rad });
  assert.deepEqual([denied.ok, denied.error], [false, 'Sin permiso: tu usuario solo registra PQR.']);
  assert.equal(m.log().length, 0, 'no llegó a registrar la exportación');
  m = mundo();
  m.usuarios._v[0].push('PERMISOS_EXTRA');
  m.usuarios._v[3].push('exportar, cupos');
  const ok = m.post({ accion: 'registrarExportacion', filas: 1, columnas: ['RADICADO'], ...m.rad });
  assert.equal(ok.ok, true, ok.error);
  assert.equal(m.log().filter(x => /^EXPORTAR Buscar/.test(x)).length, 1);
  // liberarCupo pasa el gate del radicador y luego exige cupos, que también tiene como extra.
  const lib = m.post({ accion: 'liberarCupo', idCupo: 'no-existe', ...m.rad });
  assert.notEqual(lib.error, 'Sin permiso: tu usuario solo registra PQR.');
  assert.notEqual(lib.error, 'Sin permiso: Administrar cupos');
  // misPermisos le muestra el permiso extra.
  assert.deepEqual(orden(m.post({ accion: 'misPermisos', ...m.rad }).permisos), orden(['verTodo', 'radicar', 'exportar', 'cupos']));
  // Lo que el rol ya le trae (verTodo) no abre nada nuevo.
  m = mundo();
  m.usuarios._v[0].push('PERMISOS_EXTRA');
  m.usuarios._v[3].push('verTodo');
  assert.equal(m.post({ accion: 'agendaAudiencias', ...m.rad }).error, 'Sin permiso: tu usuario solo registra PQR.');
});

test('backend: listarUsuariosAdmin trae el catálogo, lo de cada rol y los permisos de cada persona (solo ADMIN)', opts, () => {
  const m = mundo();
  // Sigue siendo por rol ADMIN (no es permiso): quien tiene `administrar` sin ser admin no ve el equipo.
  m.usuarios._v[0].push('PERMISOS_EXTRA');
  m.usuarios._v[2].push('administrar');
  assert.equal(m.post({ accion: 'listarUsuariosAdmin', usuario: 'MAURICIO HERRERA', hash: sha('7391'), ...m.insp }).error, 'Acceso restringido');
  const r = m.post({ accion: 'listarUsuariosAdmin', ...m.adminCred });
  assert.equal(r.ok, true);
  assert.deepEqual(orden(r.catalogo.map(p => p.clave)), orden(TODOS));
  assert.deepEqual(orden(Object.keys(r.permisosPorRol)), orden(['ADMIN', 'SUPERVISOR', 'INSPECTOR', 'RADICADOR']));
  const porNombre = Object.fromEntries(r.usuarios.map(u => [u.nombre, u]));
  const mau = porNombre['MAURICIO HERRERA'];
  assert.deepEqual([mau.fila, mau.rol, mau.activo, mau.conPin], [3, 'INSPECTOR', true, true]);
  assert.deepEqual([mau.permisosExtra, mau.permisosQuitados, mau.permisos, mau.recibeVisitas, mau.inspeccionesLugar],
    [['administrar'], [], ['pedirCita', 'administrar'], false, false]);
  assert.deepEqual(porNombre['NELSON CUERVO'].permisos, ['verTodo', 'radicar']);
  assert.deepEqual(porNombre['DANIEL PEDRAZA'].permisos, TODOS);
  // Nunca el hash.
  r.usuarios.forEach(u => assert.equal(u.hash, undefined));
});

test('backend: guardarPermisosUsuario exige ADMIN, nunca sobre sí mismo, y rechaza lo inválido', opts, () => {
  const m = mundo();
  assert.equal(m.post({ accion: 'guardarPermisosUsuario', fila: 3, extra: [], quitados: [], ...m.insp }).error, 'Acceso restringido');
  assert.equal(m.post({ accion: 'guardarPermisosUsuario', fila: 2, nombreConocido: 'DANIEL PEDRAZA', extra: ['exportar'], ...m.admin }).error,
    'No puedes cambiar tus propios permisos.');
  assert.equal(m.post({ accion: 'guardarPermisosUsuario', fila: 3, extra: ['volar'], ...m.admin }).error, 'Permiso no válido: volar');
  assert.equal(m.post({ accion: 'guardarPermisosUsuario', fila: 3, extra: ['exportar'], quitados: ['exportar'], ...m.admin }).error,
    'Un permiso no puede estar agregado y quitado a la vez: Exportar desde Buscar');
  assert.equal(m.post({ accion: 'guardarPermisosUsuario', fila: 3, nombreConocido: 'OTRO', extra: [], ...m.admin }).ok, false, 'la fila ya no es de quien creía');
  assert.equal(m.usuarios._v[0].length, 5, 'un rechazo no crea columnas ni escribe');
  assert.equal(m.log().length, 0);
});

test('backend: guardarPermisosUsuario normaliza, crea las columnas, escribe SI o vacío, deja log y devuelve el usuario', opts, () => {
  const m = mundo();
  const r = m.post({ accion: 'guardarPermisosUsuario', fila: 3, nombreConocido: 'MAURICIO HERRERA',
    extra: ['exportar', 'radicar'], quitados: ['pedirCita', 'administrar'],
    recibeVisitas: true, inspeccionesLugar: false, ...m.admin });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.sinCambios, undefined);
  assert.deepEqual(m.usuarios._v[0].slice(5), ['PERMISOS_EXTRA', 'PERMISOS_QUITADOS', 'RECIBE_VISITAS', 'INSPECCIONES_LUGAR'],
    'las 4 columnas al final; A–E intactas');
  const fila = m.usuarios._v[2];
  assert.deepEqual(fila.slice(0, 5), ['MAURICIO HERRERA', sha('7391'), 'SI', 'Contratista', 'INSPECTOR']);
  assert.equal(fila[m.col('PERMISOS_EXTRA')], 'exportar, radicar');
  assert.equal(fila[m.col('PERMISOS_QUITADOS')], 'pedirCita', 'administrar no va: el inspector no lo trae');
  assert.equal(fila[m.col('RECIBE_VISITAS')], 'SI');
  assert.equal(fila[m.col('INSPECCIONES_LUGAR')], '');
  // La respuesta es el usuario como lo da listarUsuariosAdmin.
  const u = r.usuario;
  assert.deepEqual([u.fila, u.nombre, u.rol, u.permisosExtra, u.permisosQuitados, u.permisos, u.recibeVisitas, u.inspeccionesLugar],
    [3, 'MAURICIO HERRERA', 'INSPECTOR', ['exportar', 'radicar'], ['pedirCita'], ['radicar', 'exportar'], true, false]);
  const lista = m.post({ accion: 'listarUsuariosAdmin', ...m.adminCred }).usuarios.find(x => x.fila === 3);
  assert.deepEqual(u, lista);
  // El log: una línea legible con solo lo que cambió, sin motivo.
  assert.deepEqual(m.log(), ['Permisos de MAURICIO HERRERA: obtiene Registrar radicados, Exportar desde Buscar; pierde Pedir cita; recibe visitas: sí']);
  // Y el permiso vale en el servidor al instante, con la misma sesión abierta.
  const exp = m.post({ accion: 'registrarExportacion', filas: 1, columnas: ['RADICADO'], ...m.insp });
  assert.equal(exp.ok, true, exp.error);
  assert.equal(m.post({ accion: 'reservarCupo', idCupo: 'x', ...m.insp }).error, 'Sin permiso: Pedir cita.');
  assert.deepEqual(m.post({ accion: 'misPermisos', ...m.insp }).permisos, ['radicar', 'exportar']);
  // Guardar lo mismo otra vez: sinCambios y sin segunda línea.
  const r2 = m.post({ accion: 'guardarPermisosUsuario', fila: 3, nombreConocido: 'MAURICIO HERRERA',
    extra: ['exportar', 'radicar'], quitados: ['pedirCita', 'administrar'], recibeVisitas: true, inspeccionesLugar: false, ...m.admin });
  assert.equal(r2.sinCambios, true);
  assert.equal(m.log().length, 2, 'solo la línea de permisos y la de la exportación');
  // Solo «Trabajo»: lo que no se manda se conserva.
  const r3 = m.post({ accion: 'guardarPermisosUsuario', fila: 3, nombreConocido: 'MAURICIO HERRERA', recibeVisitas: false, inspeccionesLugar: true, ...m.admin });
  assert.deepEqual([r3.usuario.permisosExtra, r3.usuario.permisosQuitados, r3.usuario.recibeVisitas, r3.usuario.inspeccionesLugar],
    [['exportar', 'radicar'], ['pedirCita'], false, true]);
  assert.equal(m.log().slice(-1)[0], 'Permisos de MAURICIO HERRERA: recibe visitas: no; inspecciones al lugar: sí');
  // Volver a lo del rol: vacía las dos columnas.
  const r4 = m.post({ accion: 'guardarPermisosUsuario', fila: 3, nombreConocido: 'MAURICIO HERRERA', extra: [], quitados: [], ...m.admin });
  assert.deepEqual(r4.usuario.permisos, ['pedirCita']);
  assert.equal(m.usuarios._v[2][m.col('PERMISOS_EXTRA')], '');
});

test('backend: guardarPermisosUsuario solo deja log cuando cambia algo efectivo', opts, () => {
  const m = mundo();
  // Un supervisor con exportar «agregado» (ya lo trae) y asignar quitado (no lo trae): no cambia nada efectivo.
  const r = m.post({ accion: 'guardarPermisosUsuario', fila: 5, nombreConocido: 'PATRICIA LOPEZ', extra: ['exportar'], quitados: ['asignar'], ...m.admin });
  assert.equal(r.ok, true);
  assert.equal(r.sinCambios, true);
  assert.deepEqual([r.usuario.permisosExtra, r.usuario.permisosQuitados], [[], []], 'normalizado contra el rol');
  assert.deepEqual(r.usuario.permisos, ['verTodo', 'radicar', 'exportar', 'inspecciones', 'pedirCita', 'observaciones', 'procesosVer', 'carpetas', 'procesosGestionar']);
  assert.equal(m.log().length, 0, 'sin cambios no hay log');
});

test('backend: cambiarRol conserva las excepciones y las vuelve a normalizar contra el rol nuevo', opts, () => {
  const m = mundo();
  m.post({ accion: 'guardarPermisosUsuario', fila: 3, nombreConocido: 'MAURICIO HERRERA', extra: ['exportar', 'asignar'], quitados: ['pedirCita'], ...m.admin });
  // A supervisor: exportar ya lo trae (sale de extra); pedirCita lo trae (se queda en quitados); asignar queda.
  const r = m.post({ accion: 'cambiarRol', fila: 3, nombreConocido: 'MAURICIO HERRERA', rol: 'SUPERVISOR', ...m.admin });
  assert.equal(r.ok, true, r.error);
  let f = m.usuarios._v[2];
  assert.equal(f[4], 'SUPERVISOR');
  assert.equal(f[m.col('PERMISOS_EXTRA')], 'asignar');
  assert.equal(f[m.col('PERMISOS_QUITADOS')], 'pedirCita');
  // De supervisor a radicador: asignar queda (no lo trae); exportar, procesosVer y pedirCita salen de quitados (no los trae).
  m.post({ accion: 'guardarPermisosUsuario', fila: 3, nombreConocido: 'MAURICIO HERRERA', extra: ['asignar'], quitados: ['exportar', 'procesosVer', 'pedirCita'], ...m.admin });
  m.post({ accion: 'cambiarRol', fila: 3, nombreConocido: 'MAURICIO HERRERA', rol: 'RADICADOR', ...m.admin });
  f = m.usuarios._v[2];
  assert.equal(f[m.col('PERMISOS_EXTRA')], 'asignar');
  assert.equal(f[m.col('PERMISOS_QUITADOS')], '');
  assert.deepEqual(m.post({ accion: 'misPermisos', ...m.insp }).permisos, ['verTodo', 'radicar', 'asignar']);
  // El log del rol sigue igual que antes.
  assert.match(m.log().slice(-1)[0], /^Rol de MAURICIO HERRERA: SUPERVISOR → RADICADOR$/);
  // Sin las columnas creadas, cambiar de rol no las crea.
  const m2 = mundo();
  assert.equal(m2.post({ accion: 'cambiarRol', fila: 3, nombreConocido: 'MAURICIO HERRERA', rol: 'SUPERVISOR', ...m2.admin }).ok, true);
  assert.equal(m2.usuarios._v[0].length, 5);
});

test('backend: listarInspectoresActivos trae los dos datos de la persona', opts, () => {
  const m = mundo();
  m.usuarios._v[0].push('RECIBE_VISITAS', 'INSPECCIONES_LUGAR');
  m.usuarios._v[2].push('SI', '');
  const r = m.ctx.listarInspectoresActivosBackend();
  const mau = r.inspectores.find(u => u.nombre === 'MAURICIO HERRERA');
  assert.deepEqual([mau.recibeVisitas, mau.inspeccionesLugar], [true, false]);
  assert.deepEqual([r.inspectores.find(u => u.nombre === 'DANIEL PEDRAZA').recibeVisitas], [false]);
});

test('backend: _nombreCasaConInspector casa por palabra completa y no por un carácter de diferencia', opts, () => {
  // Lo usa la migración (palabras clave de la config) y guardarConfigAgenda. Un nombre de un
  // carácter más largo que la palabra no contiene « PALABRA»: no casa (antes sí, por el -1 del lastIndexOf).
  const m = /function _nombreCasaConInspector\([^)]*\) \{[\s\S]*?\n\}/.exec(SRC);
  assert.ok(m, 'no se encontró _nombreCasaConInspector');
  const ctx = vm.createContext({});
  vm.runInContext(m[0], ctx);
  const casa = vm.runInContext('_nombreCasaConInspector', ctx);
  assert.equal(casa('Mauricio Pérez', 'MAURICIO'), true);
  assert.equal(casa('ANA MAURICIO', 'MAURICIO'), true);
  assert.equal(casa('MAURICIO', 'mauricio'), true);
  assert.equal(casa('VICTOR Y', 'MAURICIO'), false);
  assert.equal(casa('DANIELA RUIZ', 'DANIEL'), false);
  assert.equal(casa('JUAN', 'MA'), false);
  assert.equal(casa('', 'MAURICIO'), false);
  assert.equal(casa('MAURICIO', ''), false);
});

test('backend: migrarAtributosEquipoUnaVez marca a los de la lista fija y a los de la config; con dryRun solo registra', opts, () => {
  const m = mundo({
    USUARIOS: hoja([
      ['NOMBRE', 'HASH', 'ACTIVO', 'CARGO', 'ROL'],
      ['DANIEL PEDRAZA', sha('4826'), 'SI', 'Profesional', 'ADMIN'],
      ['ALEJANDRO HERNANDEZ', sha('1357'), 'SI', 'Contratista', 'INSPECTOR'],
      ['MAURICIO HERRERA', sha('7391'), 'SI', 'Contratista', 'INSPECTOR'],
      ['DANIELA RUIZ', sha('1111'), 'SI', 'Contratista', 'INSPECTOR'],
      ['DANIEL GOMEZ', sha('2222'), 'NO', 'Contratista', 'INSPECTOR'],
      ['NELSON CUERVO', sha('5062'), 'SI', 'Auxiliar', 'RADICADOR'],
      ['VICTOR HUGO PARRA', sha('3333'), 'SI', 'Sustanciador', 'SUPERVISOR'],
    ]),
    CONFIG_AGENDA: hoja([['CLAVE', 'VALOR'], ['VISITAS_POR_INSPECTOR', 3], ['INSPECTORES_AGENDA', '["VICTOR"]']]),
  });
  // dryRun: nada escrito, sin columnas, y el Logger dice lo que haría.
  const d = m.ctx.migrarAtributosEquipoUnaVez(true);
  assert.deepEqual([d.ok, d.dryRun, d.marcados], [true, true, 4], 'DANIEL, ALEJANDRO, MAURICIO (lista fija) y VICTOR (config)');
  assert.equal(m.usuarios._v[0].length, 5);
  assert.equal(m.usuarios.escrituras, 0);
  assert.ok(m.logs.some(l => /fila 3 ALEJANDRO HERNANDEZ: RECIBE_VISITAS = SI, INSPECCIONES_LUGAR = SI \(dryRun/.test(l)), m.logs.join('\n'));
  // En serio: crea las dos columnas y marca a los cuatro activos; a DANIELA (no empieza por DANIEL) no.
  const r = m.ctx.migrarAtributosEquipoUnaVez(false);
  assert.deepEqual([r.ok, r.dryRun, r.marcados], [true, false, 4]);
  const cR = m.col('RECIBE_VISITAS'), cI = m.col('INSPECCIONES_LUGAR');
  assert.deepEqual(m.usuarios._v[0].slice(5), ['RECIBE_VISITAS', 'INSPECCIONES_LUGAR']);
  const marcados = m.usuarios._v.slice(1).filter(f => f[cR] === 'SI' && f[cI] === 'SI').map(f => f[0]);
  assert.deepEqual(marcados, ['DANIEL PEDRAZA', 'ALEJANDRO HERNANDEZ', 'MAURICIO HERRERA', 'VICTOR HUGO PARRA']);
  // A–E de todos siguen igual (los marcados quedan con 7 columnas, los demás como estaban) y el inactivo no se toca.
  const orig = [['DANIEL PEDRAZA', 'SI'], ['ALEJANDRO HERNANDEZ', 'SI'], ['MAURICIO HERRERA', 'SI'], ['DANIELA RUIZ', 'SI'],
    ['DANIEL GOMEZ', 'NO'], ['NELSON CUERVO', 'SI'], ['VICTOR HUGO PARRA', 'SI']];
  m.usuarios._v.slice(1).forEach((f, i) => {
    assert.deepEqual([f[0], f[2]], orig[i]);
    assert.equal(f[4], ['ADMIN', 'INSPECTOR', 'INSPECTOR', 'INSPECTOR', 'INSPECTOR', 'RADICADOR', 'SUPERVISOR'][i]);
    assert.equal(f.length, marcados.includes(f[0]) ? 7 : 5);
  });
  assert.equal(m.usuarios._v[5][2], 'NO');
  assert.equal(m.usuarios._v[4][cR] || '', '', 'DANIELA no es DANIEL');
  assert.equal(m.log().length, 0, 'la migración no escribe en LOG_AUDITORIA');
  // Segunda pasada: nada que hacer.
  assert.equal(m.ctx.migrarAtributosEquipoUnaVez(false).marcados, 0);
  // Sin hoja de config valen las de fábrica (ALEJANDRO y MAURICIO).
  const m2 = mundo({ USUARIOS: hoja([['NOMBRE', 'HASH', 'ACTIVO', 'CARGO', 'ROL'], ['ALEJANDRO X', sha('1'), 'SI', 'C', 'INSPECTOR'], ['VICTOR Y', sha('2'), 'SI', 'C', 'INSPECTOR']]) });
  assert.equal(m2.ctx.migrarAtributosEquipoUnaVez(true).marcados, 1, 'solo ALEJANDRO: sin config, la lista de fábrica');
});

// ── Mover la carpeta física sin gestionar procesos (2026-12-23) ──
test('carpetas: trae ver, no trae gestionar, y viene incluido en gestionar', opts, () => {
  const g = cargar(), f = u => plain(g('_permisosDe')(u));
  assert.deepEqual(f({ rol: 'INSPECTOR', permisosExtra: 'carpetas' }), ['pedirCita', 'procesosVer', 'carpetas']);
  assert.deepEqual(f({ rol: 'RADICADOR', permisosExtra: 'carpetas' }), ['verTodo', 'radicar', 'procesosVer', 'carpetas']);
  // A quien ya se le había quitado gestionar no le aparece mover carpetas.
  assert.equal(f({ rol: 'SUPERVISOR', permisosQuitados: 'procesosGestionar' }).includes('carpetas'), false);
  // Ningún rol lo trae escrito: siempre viene de gestionar o se da a la persona.
  const roles = plain(g('PERMISOS_POR_ROL'));
  Object.keys(roles).forEach(r => assert.equal(roles[r].includes('carpetas'), false, r));
});

test('carpetas: el radicador del archivo ve y mueve, y nada más de Procesos', opts, () => {
  const a = plain(cargar()('_accionesRadicador')({ rol: 'RADICADOR', permisosExtra: 'carpetas' }));
  assert.equal(a.listarProcesos, true);
  assert.equal(a.moverCarpeta, true);
  ['abrirProceso', 'guardarActuaciones', 'pedirNumeroSuelto', 'marcarPendienteRevisado', 'asignarRadicado', 'actualizar', 'reservarCupo']
    .forEach(x => assert.equal(a[x], undefined, x));
});

test('carpetas: en el router solo moverCarpeta lo pide; lo demás de Procesos sigue en gestionar', opts, () => {
  assert.match(caso(SRC, 'moverCarpeta'), /_exigePermiso\(auth, 'carpetas'\)/);
  ['abrirProceso', 'guardarActuaciones', 'pedirNumeroSuelto', 'marcarPendienteRevisado'].forEach(x =>
    assert.match(caso(SRC, x), /_exigePermiso\(auth, 'procesosGestionar'\)/, x));
});

// ── Permisos que quedaban a medias (2026-12-23) ──
test('cupos, observaciones e inspecciones traen ver todas las visitas', opts, () => {
  const f = u => plain(cargar()('_permisosDe')(u));
  ['cupos', 'observaciones', 'inspecciones'].forEach(p =>
    assert.deepEqual(f({ rol: 'INSPECTOR', permisosExtra: p }).slice().sort(), ['verTodo', 'pedirCita', p].sort(), p));
  ['asignar', 'pedirCita', 'exportar', 'reglasAgenda', 'cancelarInspeccion'].forEach(p =>
    assert.equal(f({ rol: 'INSPECTOR', permisosExtra: p }).includes('verTodo'), false, p));
});

test('radicador: cada permiso agregado abre también lo que su pantalla necesita, y nada de otro', opts, () => {
  const g = cargar(), base = Object.keys(plain(g('ACCIONES_RADICADOR')));
  const de = p => Object.keys(plain(g('_accionesRadicador')({ rol: 'RADICADOR', permisosExtra: p }))).filter(a => !base.includes(a)).sort();
  assert.deepEqual(de('pedirCita'), ['abrirDocumentoCaso', 'agendaAudiencias', 'apartarCupos', 'documentosDelCaso', 'generarCitacion', 'guardarCopiaDocumento', 'listarCupos', 'reservarCupo']);
  assert.deepEqual(de('observaciones'), ['agendaAudiencias', 'guardarObservacionAudiencia']);
  assert.deepEqual(de('inspecciones'), ['agendaAudiencias', 'decretarInspeccion', 'devolverInspeccion', 'leerConfigAgenda', 'programarInspecciones']);
  assert.deepEqual(de('procesosGestionar'), ['abrirActaAudiencia', 'abrirDocumentoCaso', 'abrirProceso', 'documentosDelCaso', 'editarPersonasCita', 'generarOrdenPreventiva', 'guardarActaAudiencia', 'guardarActuaciones', 'listarProcesos', 'marcarPendienteRevisado', 'moverCarpeta', 'pedirNumeroSuelto']);
  ['agendaAudiencias', 'listarCupos', 'liberarCupo', 'guardarNovedad', 'desactivarNovedad'].forEach(a => assert.ok(de('cupos').includes(a), a));
  assert.deepEqual(de(''), []);
  // Ninguna acción de apoyo es una escritura de otro permiso: o es lectura, o la función exige cupos.
  const apoyo = plain(g('ACCIONES_DE_APOYO'));
  Object.keys(apoyo).forEach(k => apoyo[k].forEach(a =>
    assert.ok(/^(leer|listar|agenda)/.test(a) || (k === 'cupos' && /Novedad$/.test(a)), k + ' → ' + a)));
});

test('backend: «Cambiar acceso» guarda rol y permisos en una sola operación', opts, () => {
  const m = mundo();
  const pide = x => m.post({ accion: 'guardarPermisosUsuario', fila: 3, nombreConocido: 'MAURICIO HERRERA', ...x, ...m.admin });
  const r = pide({ rol: 'RADICADOR', extra: ['carpetas'], quitados: ['radicar'] });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.usuario.rol, 'RADICADOR');
  assert.deepEqual(r.usuario.permisos, ['verTodo', 'procesosVer', 'carpetas']);
  assert.match(m.log()[0], /^Rol de MAURICIO HERRERA: INSPECTOR → RADICADOR$/);
  assert.match(m.log()[1], /^Permisos de MAURICIO HERRERA: obtiene /);
  // Un permiso inválido o un rol inválido no dejan el rol cambiado a medias.
  assert.equal(pide({ rol: 'ADMIN', extra: ['volar'], quitados: [] }).ok, false);
  assert.equal(pide({ rol: 'JEFE', extra: [], quitados: [] }).ok, false);
  assert.equal(m.usuarios._v[2][4], 'RADICADOR');
  // Sin rol se conserva el que tiene.
  assert.equal(pide({ extra: [], quitados: [] }).usuario.rol, 'RADICADOR');
  // Nunca sobre uno mismo.
  assert.equal(m.post({ accion: 'guardarPermisosUsuario', fila: 2, nombreConocido: 'DANIEL PEDRAZA', rol: 'INSPECTOR', ...m.admin }).ok, false);
  assert.equal(m.usuarios._v[1][4], 'ADMIN');
});
