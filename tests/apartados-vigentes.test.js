// Cupos apartados que todavía están garantizados (auditoría F04, 2026-12-16).
const test = require('node:test');
const assert = require('node:assert/strict');
const { apartadosVigentes } = require('../utils.js');

test('apartadosVigentes — deja fuera los vencidos y conserva los de ese día', () => {
  const hoy = new Date(2027, 2, 24, 15, 30);
  const l = [
    { idCupo: 'a', venceApartado: '23/03/2027' },
    { idCupo: 'b', venceApartado: '24/03/2027' },
    { idCupo: 'c', venceApartado: '26/03/2027' },
  ];
  assert.deepEqual(apartadosVigentes(l, hoy).map(c => c.idCupo), ['b', 'c']);
});

test('apartadosVigentes — sin fecha (servidor anterior) se conserva', () => {
  assert.equal(apartadosVigentes([{ idCupo: 'x' }], new Date(2027, 2, 24)).length, 1);
  assert.deepEqual(apartadosVigentes(null, new Date()), []);
});
