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

test('sin visita, el accionante sale de la persona suelta del caso y se puede registrar', () => {
  const c = { citado: 'Ana', radicado: '20261112233', sinVisita: true, direccion: '' };
  const sueltas = [{ ROL: 'Quejoso', NOMBRE: 'LUZ PRUEBA', RADICADO: '20261112233 ', DIRECCION_OBRA: '' }, { ROL: 'Presunto infractor', NOMBRE: 'Ana', RADICADO: '20261112233' },
    { ROL: 'Quejoso', NOMBRE: 'De otro caso', RADICADO: '20261119999' }];
  const luz = U.accionanteSuelto(sueltas, c);
  assert.equal(luz, 'LUZ PRUEBA'); assert.equal(U.accionanteSuelto(null, c), '');
  assert.equal(U.accionanteAudiencia(null, null, ADM, luz), 'Luz Prueba');
  assert.equal(U.accionantesAudiencias([], null, ADM, sueltas)({ cupo: c }), 'Luz Prueba');
  assert.deepEqual(U.personasCitaInicial(c, null, null, ADM, luz), { accionado: 'Ana', documento: '', accionante: 'LUZ PRUEBA', conocidoAccionante: 'LUZ PRUEBA' });
  const i = U.personasCitaInicial(c, null, null, ADM, '');
  assert.equal(i.accionante, '');
  assert.deepEqual(U.cambiosPersonasCita(c, i, { accionado: 'Ana', documento: '', accionante: 'Luz Prueba' }).cambios, { accionante: { nombre: 'Luz Prueba', conocido: '' } });
  assert.equal(U.personasCitaInicial(c, null, { quejoso: 'Uno · Dos' }, ADM, '').accionante, null, 'varios: en Procesos');
  assert.equal(U.personasCitaInicial(c, null, { deOficio: true }, ADM, '').accionante, null, 'de oficio');
  assert.equal(U.accionanteSuelto([{ ...sueltas[0], DIRECCION_OBRA: 'CL 50 # 10-20' }], { ...c, direccion: 'CR 70 # 30-40' }), '', 'otra dirección');
  const finca = d => U.accionanteSuelto([{ ...sueltas[0], DIRECCION_OBRA: 'Vereda Uno finca 1' }], { ...c, direccion: d });
  assert.equal(finca('Vereda Uno finca 2'), ''); assert.equal(finca('VEREDA UNO FINCA 1'), 'LUZ PRUEBA');
  assert.doesNotMatch(U.accionanteAudiencia(null, null, { usuario: 'Z', rol: 'VISITADOR' }, 'Luz 3001112233'), /300/);
});

test('un correo no se pone en mayúsculas', () => {
  assert.equal(U.nombrePropio('LUIS PRUEBA CORREO: Luis0482@Ejemplo.com'), 'Luis Prueba Correo: luis0482@ejemplo.com');
});
