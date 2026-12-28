// El memorando escrito sin guion es el mismo radicado (2025007730 = 2025-007730), en la app y en el servidor.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const u = require('../utils.js');
const pl = require('../procesos-logica.js');

const RUTA = process.env.CU_UNIFICADO || path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const opts = { skip: !fs.existsSync(RUTA) && 'falta apps_script_unificado.js' };
const CASOS = {
  '2025007730': '2025-007730', '2025-007730': '2025-007730', ' 2025 007730 ': '2025-007730', '2025 - 007730': '2025-007730',
  // A una PQR le falta un dígito: no se adivina.
  '2025105782': '2025105782', '2061010143': '2061010143', '20251078775': '20251078775',
  '2025007': '2025007', '20250077301': '20250077301', 'Oficio-2026-09-239': 'OFICIO-2026-09-239', 'QUEJA VERBAL': 'QUEJAVERBAL', '': '',
};
const fila = (r, x) => Object.assign({ RADICADO: r, 'DIRECCION INFRACCION': 'CL 1 # 2-3', 'ESTADO VISITA': 'PENDIENTE', _idx: 0 }, x);

test('la clave de un radicado sin guion es la del que lo tiene', () => {
  for (const k in CASOS) assert.equal(u.claveRadicado(k), CASOS[k], k);
  assert.equal(u.claveRadicado(2025007730), '2025-007730');
  assert.deepEqual(u.radicadosReiterados({ 'RADICADOS REITERADOS': '2025007730, 2025-007730 y 20251078775' }), ['2025-007730', '20251078775']);
});

test('el servidor da la misma clave', opts, () => {
  const ctx = vm.createContext({ console, Logger: { log() {} }, PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) } });
  vm.runInContext(fs.readFileSync(RUTA, 'utf8'), ctx);
  for (const k in CASOS) {
    assert.equal(ctx._normRadicadoFila(k), CASOS[k], k);
    assert.equal(ctx._procNormRadicado(k), CASOS[k], k);
  }
  assert.equal(ctx._normRadicadoFila(2025007730), '2025-007730');
  assert.deepEqual([...ctx._tokensReiterados('2025007730, 2025-007730 y 20251078775')], ['2025-007730', '20251078775']);
});

test('no se ofrece registrar un radicado que ya está sin guion, ni al revés', () => {
  assert.equal(u.radicadoDisponible('2025-007730', [fila('2025007730')]), false);
  assert.equal(u.radicadoDisponible('2025007730', [fila('2025-007730')]), false);
  assert.equal(u.radicadoDisponible('2025-007731', [fila('2025007730')]), true);
  assert.equal(u.radicadoDisponible('20250077', []), false, 'a medio escribir no es un radicado');
});

test('Buscar lo encuentra con guion, sin guion y a medio escribir', () => {
  for (const guardado of ['2025007730', '2025-007730']) {
    const c = u.prepararCasoBuscar(fila(guardado), null, new Date(2026, 11, 28));
    for (const q of ['2025007730', '2025-007730', '2025007', '2025-007', '2025', '007730', '25007']) assert.equal(u.coincideBuscar(c, q), 'rad', guardado + ' ← ' + q);
    assert.ok(u.esExactaBuscar(c, '2025007730') && u.esExactaBuscar(c, '2025-007730'));
    assert.notEqual(u.coincideBuscar(c, '2025008'), 'rad');
    assert.equal(u.sugerirCasosAudiencias([fila(guardado)], '2025007', 5).length, 1);
    assert.equal(u.coincideReiterado({ 'RADICADOS REITERADOS': guardado }, '2025007'), true);
  }
});

test('las visitas escritas de las dos formas son un solo caso', () => {
  const a = fila('2025007730', { _idx: 0 }), b = fila('2025-007730', { _idx: 1 });
  assert.equal(u.contarCasos([a, b]), 1);
  assert.equal(u.visitasDelCaso([a, b], a).length, 2);
  assert.equal(pl.procCasosVisitas([a, b]).filas.get('2025-007730').length, 2);
});

test('buscar a medias no esconde una PQR de 11 dígitos', () => {
  assert.equal(u.radicadoContiene('20250077301', '2025007'), true);
  assert.equal(u.radicadoContiene('20251078775', '2025-107'), false);
  assert.equal(u.radicadoContiene('2025-007730', '2025007', true), true);
  assert.equal(u.radicadoContiene('2025-007730', '007730', true), false);
  assert.equal(u.radicadoContiene('2025-007730', '-'), true);
  assert.equal(u.radicadoContiene('20251078775', '-'), false);
});

test('Procesos: lo encuentra sin guion y ve el expediente que ya existe', () => {
  const v = { id: 'P1', tipo: 'Proceso', rad: '2025-007730', dir: 'CL 1 # 2-3', radAd: [], reits: ['2024-009296'], rec: [] };
  for (const q of ['2025007730', '2025007', '2025-007730', '2024009296']) assert.equal(pl.procFiltrar([v], { q }, '28/12/2026').length, 1, q);
  assert.equal(pl.procFiltrar([v], { q: '2025008' }, '28/12/2026').length, 0);
  assert.equal(pl.procExistingCase([v], '2025007730', 'Proceso', 'CL 1 # 2-3'), v);
  assert.equal(pl.procExistingCase([Object.assign({}, v, { rad: '2025007730' })], '2025-007730', 'Proceso', 'CL 1 # 2-3').id, 'P1');
});

test('el resumen de la audiencia queda con la clave que busca Procesos', () => {
  assert.equal(u.idObservacionHoja({ cupo: { idCupo: 'X' }, caso: {} }, { RADICADO: '2025007730' }), 'cupo:X:2025-007730');
});
