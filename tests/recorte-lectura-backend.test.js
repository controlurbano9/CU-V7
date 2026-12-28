// ═══════════════════════════════════════════════════════════════
// tests/recorte-lectura-backend.test.js — D01 (decisión del usuario
// 2026-12-21): qué datos personales de BD VISITAS no le llegan a cada sesión.
// Inspector: en las visitas que no son suyas e ya iniciadas o cerradas, sin
// persona que atiende, cédula del citado ni denunciante. Radicador: en todas,
// sin persona que atiende, cédula del citado ni prioridad (denunciante sí).
//
// Ejecutar: npm test   (CU_UNIFICADO=<ruta> para probar otra copia del backend)
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const BACKEND = process.env.CU_UNIFICADO || path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const hay = fs.existsSync(BACKEND);
const src = hay ? fs.readFileSync(BACKEND, 'utf8') : '';
const opts = { skip: hay && src.includes('_recortarBdVisitas') ? false : 'backend sin el recorte D01 en esta copia' };

function cargar() {
  const fn = n => new RegExp('function ' + n + '\\([^)]*\\) \\{[\\s\\S]*?\\n\\}').exec(src)[0];
  const vars = ['COLS_PERSONA_ATIENDE_BD', 'COLS_DENUNCIANTE_BD', 'COLS_ENLACE_EDITABLE_BD'].map(n => new RegExp('var ' + n + ' = [\\s\\S]*?\\];').exec(src)[0]);
  const piezas = vars.concat(['_normNombre', '_colIndex', '_mismoVisitadorBD', '_recorteLecturaBd', '_esVisitaSinIniciarBd',
    '_esVisitaDeBd', '_filaRecortadaBd', '_recortarBdVisitas'].map(fn));
  const ctx = vm.createContext({});
  vm.runInContext(piezas.join('\n'), ctx);
  return ctx;
}

const H = ['ATENCION PQR', 'RADICADO', 'DENUNCIANTE/REMITENTE', 'ESTADO VISITA', 'VISITADOR(ES)', 'NOMBRE PERSONA ATIENDE',
  'ID PERSONA ATIENDE', 'TELEFONO PERSONA ATIENDE', 'DIR NOTIFICACION', 'CORREO ELECTRONICO', 'DOCUMENTO_CITADO', 'PRIORIDAD'];
const fila = (est, vis) => ['', '1', 'Ana Ruiz', est, vis, 'Luis', '71', '300', 'CL 1', 'a@b.co', '98', '7 - Alto'];
const base = [H,
  fila('COMPLETADO', 'ALEJANDRO HERNANDEZ'),       // ajena cerrada
  fila('INICIADO', 'MAURICIO HERRERA / ALEJANDRO HERNANDEZ'), // la acompaña
  fila('ASIGNADO', 'ALEJANDRO HERNANDEZ'),         // sin iniciar
  fila('PENDIENTE', ''),
];
const v = (r, f, c) => r[f][H.indexOf(c)];

test('el admin y el supervisor reciben todo', opts, () => {
  const c = cargar();
  assert.equal(c._recorteLecturaBd({ rol: 'ADMIN', permisos: ['verTodo'] }), null);
  assert.equal(c._recorteLecturaBd({ rol: 'SUPERVISOR', permisos: ['verTodo'] }), null);
  assert.strictEqual(c._recortarBdVisitas(base, null), base);
});

test('inspector: ajena cerrada sin datos personales; la suya y las sin iniciar completas', opts, () => {
  const c = cargar();
  const r = c._recortarBdVisitas(base, c._recorteLecturaBd({ rol: 'INSPECTOR', permisos: ['pedirCita'], nombre: 'MAURICIO HERRERA' }));
  assert.equal(v(r, 1, 'NOMBRE PERSONA ATIENDE'), '');
  assert.equal(v(r, 1, 'CORREO ELECTRONICO'), '');
  assert.equal(v(r, 1, 'DOCUMENTO_CITADO'), '');
  assert.equal(v(r, 1, 'DENUNCIANTE/REMITENTE'), '');
  assert.equal(v(r, 1, 'PRIORIDAD'), '', 'la prioridad solo la ven admin y supervisores (@210)');
  assert.equal(v(r, 1, 'RADICADO'), '1');
  assert.equal(v(r, 2, 'NOMBRE PERSONA ATIENDE'), 'Luis', 'donde va de acompañante la ve');
  assert.equal(v(r, 3, 'DENUNCIANTE/REMITENTE'), 'Ana Ruiz');
  assert.equal(v(r, 4, 'DENUNCIANTE/REMITENTE'), 'Ana Ruiz');
  assert.equal(base[1][5], 'Luis', 'no toca la matriz original');
});

test('el primer nombre solo de filas viejas cuenta como suyo', opts, () => {
  const c = cargar();
  const r = c._recortarBdVisitas([H, fila('COMPLETADO', 'MAURICIO')], c._recorteLecturaBd({ rol: 'INSPECTOR', permisos: [], nombre: 'MAURICIO HERRERA' }));
  assert.equal(v(r, 1, 'NOMBRE PERSONA ATIENDE'), 'Luis');
});

test('radicador: en todas sin persona que atiende ni prioridad; el denunciante sí', opts, () => {
  const c = cargar();
  const r = c._recortarBdVisitas(base, c._recorteLecturaBd({ rol: 'RADICADOR', permisos: ['verTodo', 'radicar'], nombre: 'NELSON' }));
  [1, 2, 3, 4].forEach(i => {
    assert.equal(v(r, i, 'NOMBRE PERSONA ATIENDE'), '');
    assert.equal(v(r, i, 'PRIORIDAD'), '');
    assert.equal(v(r, i, 'DENUNCIANTE/REMITENTE'), 'Ana Ruiz');
  });
});

test('un inspector con verTodo de extra recibe todo', opts, () => {
  const c = cargar();
  assert.equal(c._recorteLecturaBd({ rol: 'INSPECTOR', permisos: ['pedirCita', 'verTodo'], nombre: 'X' }), null);
});

test('la visita de seguimiento de quien no recibe el denunciante lo toma del caso', opts, () => {
  const c = cargar();
  vm.runInContext(new RegExp('function _heredarDenuncianteAg\\([^)]*\\) \\{[\\s\\S]*?\\n\\}').exec(src)[0], c);
  const hdr = ['ATENCION PQR', 'RADICADO', 'DENUNCIANTE/REMITENTE', 'ESTADO VISITA'];
  const hoja = [hdr, ['', 'r1', 'Ana Ruiz', 'COMPLETADO'], ['', 'r2', '', 'PENDIENTE']];
  const sheet = { getLastRow: () => hoja.length,
    getRange: (r, col, n) => ({ getValues: () => hoja.slice(r - 1, r - 1 + n).map(f => [f[col - 1]]) }) };
  const rec = c._recorteLecturaBd({ rol: 'INSPECTOR', permisos: [], nombre: 'X' });
  const v = ['r1', '', 'INICIADO'];                 // desde la columna B
  c._heredarDenuncianteAg(sheet, hdr, v, rec);
  assert.equal(v[1], 'Ana Ruiz');
  const otra = ['r1', 'Pedro', 'INICIADO'];
  c._heredarDenuncianteAg(sheet, hdr, otra, rec);
  assert.equal(otra[1], 'Pedro', 'lo que manda el formulario no se pisa');
  const admin = ['r1', '', 'INICIADO'];
  c._heredarDenuncianteAg(sheet, hdr, admin, null);
  assert.equal(admin[1], '', 'quien recibe todo manda lo suyo');
  assert.ok(/_heredarDenuncianteAg\(sheetAg, headersAg, datos\.valores, _recorteLecturaBd\(auth\.usuario\)\)/.test(src));
});

test('guardar conserva de la hoja solo en las filas recortadas', opts, () => {
  assert.ok(/_filaRecortadaBd\(recorteAc, estadoAnteriorAc, visAntAc\)/.test(src), 'actualizar usa la misma regla');
  assert.ok(/leerHojaPorNombre\(ss, params\.hoja \|\| HOJA_BD, params\.firma, params\.compacto === '1', auth\.usuario\)/.test(src));
});
