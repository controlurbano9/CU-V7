// El buscador de Audiencias trata igual el radicado con y sin guion (2025007730 = 2025-007730).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const U = require('../utils.js');

const cita = (id, radicado, extra = {}) => ({ idCupo: id, estado: 'RESERVADO', fecha: '05/01/2027', hora: '9:00 AM', radicado, citado: 'ANA RUIZ', direccion: 'CL 1 # 2-3', ...extra });
const CITAS = [cita('sin', '2025007730'), cita('con', '2025-007730'), cita('pqr', '20251078775', { direccion: 'CR 65 # 77-30' }), cita('otra', '2026-001234')];
const renglon = c => ({ ...c, caso: { radicado: c.radicado } });
const tres = q => {
  const indice = U.hearingSearchIndex(CITAS.map(renglon))(q).map(r => r.idCupo);
  const uno = CITAS.map(renglon).filter(r => U.coincideRenglonAudiencias(r, q)).map(r => r.idCupo);
  const lista = U.filtrarListaAudiencias(CITAS, { q }).map(r => r.idCupo);
  assert.deepEqual(uno, indice, 'renglón: ' + q); assert.deepEqual(lista, indice, 'lista: ' + q);
  return indice;
};

test('con y sin guion salen las mismas audiencias', () => {
  ['2025007730', '2025-007730', ' 2025-007730 ', '2025007', '2025-007', '007730'].forEach(q => assert.deepEqual(tres(q), ['sin', 'con'], q));
});
test('una placa no trae el memorando y un radicado de PQR se busca como siempre', () => {
  assert.deepEqual(tres('77-30'), ['pqr']);
  assert.deepEqual(tres('20251078775'), ['pqr']);
  assert.deepEqual(tres('2025-1078775'), []);
  assert.deepEqual(tres('2026001'), ['otra']);
  assert.equal(tres('').length, 4);
});
