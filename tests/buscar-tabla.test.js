// tests/buscar-tabla.test.js — Buscar en tabla (2026-12-04): orden por columna,
// una fila por visita y columnas por rol. Ejecutar: npm test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const U = require('../utils.js');

// Catálogo mínimo con la forma de BQ_EXP_COLS: [grupo, clave, nombre, valor, personal].
const CAT = [
  ['Caso', 'rad', 'Radicado', c => c.rad],
  ['Caso', 'frad', 'Fecha de radicado', c => c.frad],
  ['Caso', 'prio', 'Prioridad', c => c.prio],
  ['Caso', 'nvis', 'N° de visita', c => c.nvis],
  ['Ubicación', 'dir', 'Dirección', c => c.dir],
  ['Datos personales', 'tel', 'Teléfono', c => c.tel, 1],
];
const claves = cols => cols.map(c => c[1]);

test('claveOrdenTablaBuscar: fechas, números, texto y vacíos', () => {
  assert.equal(U.claveOrdenTablaBuscar('05/03/2026'), new Date(2026, 2, 5).getTime());
  assert.equal(U.claveOrdenTablaBuscar('05/03/2026 · 9:00 AM'), new Date(2026, 2, 5).getTime());
  assert.equal(U.claveOrdenTablaBuscar('12'), 12);
  assert.equal(U.claveOrdenTablaBuscar('2,5'), 2.5);
  assert.equal(U.claveOrdenTablaBuscar('Niquía'), 'niquia');
  assert.equal(U.claveOrdenTablaBuscar(''), null);
  assert.equal(U.claveOrdenTablaBuscar('—'), null);
  assert.equal(U.claveOrdenTablaBuscar(null), null);
});

test('ordenarTablaBuscar: fechas como fechas y vacíos al final en los dos sentidos', () => {
  const filas = [{ f: '' }, { f: '02/01/2026' }, { f: '15/12/2025' }, { f: '10/01/2026' }, { f: '' }];
  const asc = U.ordenarTablaBuscar(filas, x => x.f, 1).map(x => x.f);
  assert.deepEqual(asc, ['15/12/2025', '02/01/2026', '10/01/2026', '', '']);
  const desc = U.ordenarTablaBuscar(filas, x => x.f, -1).map(x => x.f);
  assert.deepEqual(desc, ['10/01/2026', '02/01/2026', '15/12/2025', '', '']);
});

test('ordenarTablaBuscar: estable y con números «naturales» en texto', () => {
  const filas = [{ id: 1, v: 'CL 10' }, { id: 2, v: 'CL 9' }, { id: 3, v: 'CL 10' }];
  assert.deepEqual(U.ordenarTablaBuscar(filas, x => x.v, 1).map(x => x.id), [2, 1, 3]);
  assert.deepEqual(U.ordenarTablaBuscar(filas, x => x.v, -1).map(x => x.id), [1, 3, 2]);
});

test('filasTablaBuscar: por caso, los representantes en su orden', () => {
  const a = { rad: 'A', f: { _idx: 5 } }, b = { rad: 'B', f: { _idx: 2 } };
  assert.deepEqual(U.filasTablaBuscar([a, b], false), [a, b]);
});

test('filasTablaBuscar: por visita, las que pasaron, juntas y por N° de visita', () => {
  const a2 = { rad: 'A', nvis: 2, f: { _idx: 9 } }, a1 = { rad: 'A', nvis: 1, f: { _idx: 4 } };
  const repA = Object.assign({ pasan: [a2, a1] }, a2);
  const repB = { rad: 'B', nvis: 1, f: { _idx: 2 } };   // sin `pasan`: va el representante
  const out = U.filasTablaBuscar([repA, repB], true);
  assert.deepEqual(out.map(x => x.rad + x.nvis), ['A1', 'A2', 'B1']);
});

test('columnasTablaBuscar: admin ve todo en el orden del catálogo', () => {
  const cols = U.columnasTablaBuscar(CAT, ['tel', 'dir', 'rad', 'prio'], { veTodo: true });
  assert.deepEqual(claves(cols), ['rad', 'prio', 'dir', 'tel']);
});

test('columnasTablaBuscar: sin ver todo, fuera datos personales y prioridad', () => {
  const cols = U.columnasTablaBuscar(CAT, ['tel', 'dir', 'rad', 'prio'], { veTodo: false });
  assert.deepEqual(claves(cols), ['rad', 'dir']);
});

test('columnasTablaBuscar: por visita, N° de visita siempre y tras Radicado', () => {
  const cols = U.columnasTablaBuscar(CAT, ['dir', 'frad', 'rad'], { veTodo: true, porVisita: true });
  assert.deepEqual(claves(cols), ['rad', 'nvis', 'frad', 'dir']);
});

test('columnasTablaBuscar: sin ninguna permitida queda Radicado', () => {
  assert.deepEqual(claves(U.columnasTablaBuscar(CAT, ['tel'], { veTodo: false })), ['rad']);
  assert.deepEqual(claves(U.columnasTablaBuscar(CAT, [], {})), ['rad']);
});
