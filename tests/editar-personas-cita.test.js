'use strict';
// «Editar» accionado y accionante en la cita (2026-12-29).
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../utils.js');
const ADM = { usuario: 'X', rol: 'ADMIN' };

test('abre con los nombres; lo que no es un nombre va vacío', () => {
  const i = U.personasCitaInicial({ citado: 'No se atiende / No suministra datos', documentoCitado: 'NO APORTA' }, { RADICADO: '20261120049', 'DENUNCIANTE/REMITENTE': 'Anonimo' }, null, ADM);
  assert.deepEqual(i, { accionado: '', documento: '', accionante: 'Anonimo', conocidoAccionante: 'Anonimo' });
  assert.equal(U.personasCitaInicial({ citado: 'Ana' }, null, null, ADM).accionante, null, 'sin visita');
  assert.equal(U.personasCitaInicial({}, { RADICADO: 'OFICIO-2026-09-301' }, null, ADM).accionante, null, 'de oficio');
});

test('solo viaja lo que cambió, y lo inválido dice qué falta', () => {
  const c = { citado: 'No se atiende', documentoCitado: 'NO APORTA' }, i = { accionado: '', documento: '', accionante: 'Anonimo', conocidoAccionante: 'Anonimo' };
  const f = x => U.cambiosPersonasCita(c, i, { accionado: '', documento: '', accionante: 'Anonimo', ...x });
  assert.deepEqual(f({}), {});
  assert.deepEqual(f({ accionado: ' Luis  Gómez ' }).cambios, { accionado: { nombre: 'Luis Gómez', documento: 'NO APORTA', conocido: 'No se atiende' } });
  assert.equal(f({ accionado: 'Luis', documento: '70.123.456' }).cambios.accionado.documento, '70123456');
  assert.deepEqual(f({ accionante: 'Ana Ruiz' }).cambios, { accionante: { nombre: 'Ana Ruiz', conocido: 'Anonimo' } });
  assert.match(f({ documento: '70123456' }).error, /accionado/); assert.match(f({ accionado: 'Luis', documento: '12' }).error, /5 a 12/); assert.match(f({ accionante: '' }).error, /accionante/);
});
