// El aviso corresponde a la visita abierta, aunque la cola sea de toda la app.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { colaGuardadoVisita, estadoGuardadoVisita, avisoEntregablesVisita } = require('../utils.js');

const envio = (id, body, ultimoError = '') => ({ id, tipo: 'guardarVisita', body, ultimoError });
const local = '⇡ En cola';
const estado = (cola, datos) => estadoGuardadoVisita({ cola, ...datos });

test('sin guardados propios, una foto y el error de otra visita no cambian el indicador', () => {
  const lista = [envio(1, { fila: 3 }, 'Error'), { tipo: 'subirFoto', body: { fila: 8 } }, null];
  for (const items of [[], lista]) {
    const cola = colaGuardadoVisita(items, 8, 'nueva');
    assert.deepEqual(cola, { ids: [], fallo: false });
    assert.equal(estado(cola).texto, 'Sin cambios');
  }
});

test('dos guardados sin señal, reconexión y salida del último envío de la visita nueva', () => {
  const primero = envio(1, { clientId: 'a' });
  const segundo = envio(2, { clientId: 'a' });
  const ajeno = envio(3, { clientId: 'b' }, 'Error');
  for (const lista of [[primero], [primero, segundo, ajeno], [segundo, ajeno]]) {
    const cola = colaGuardadoVisita(lista, null, 'a');
    const e = estado(cola, { ultimoGuardadoMs: 123 });
    assert.equal(e.clase, 'bgs-cola');
    assert.equal(e.texto, local);
    assert.match(e.titulo, /este dispositivo/);
  }
  const enviada = colaGuardadoVisita([ajeno], null, 'a');
  assert.match(estado(enviada, { ultimoGuardadoMs: 456 }).texto, /^✓ Guardado · /);
});

test('sin señal y sin nada en cola lo dice; con algo en cola manda la cola', () => {
  const vacia = { ids: [], fallo: false };
  assert.equal(estado(vacia, { enLinea: false, ultimoGuardadoMs: 1 }).texto, 'Sin señal');
  assert.equal(estado({ ids: [4], fallo: false }, { enLinea: false }).texto, '⇡ En cola');
});

test('una visita existente distingue el error de envío de un error al guardar', () => {
  const cola = colaGuardadoVisita([envio(1, { fila: 7 }), envio(2, { fila: 8 }, 'Error')], 8);
  assert.deepEqual(cola, { ids: [2], fallo: true });
  assert.equal(estado(cola).clase, 'bgs-error');
  assert.equal(estado(cola).texto, '⇡ Sin enviar');
  assert.match(estado(cola).titulo, /falló el envío/);
  assert.equal(estado(cola, { errorGuardar: 'Conflicto' }).texto, '✕ Error al guardar');
  const reemplazo = colaGuardadoVisita([envio(3, { fila: 8 })], 8);
  assert.equal(estado(reemplazo).texto, local);
  assert.equal(estado(reemplazo, { cambios: true }).texto, '● Sin guardar');
  assert.equal(estado(reemplazo, { guardando: true, cambios: true }).texto, 'Guardando…');
});

test('Entregables pide crear la carpeta solo si todavía falta al terminar el envío', () => {
  const datos = { fila: 8, sinCarpeta: true, enLinea: true };
  assert.match(avisoEntregablesVisita(datos), /Guarda con conexión.*Drive/);
  assert.doesNotMatch(avisoEntregablesVisita({ ...datos, enLinea: false }), /Guarda/);
  assert.equal(avisoEntregablesVisita({ ...datos, sinCarpeta: false }), '');
  assert.match(avisoEntregablesVisita({ ...datos, fila: null }), /abrir.*Drive/);
  assert.doesNotMatch(avisoEntregablesVisita({ ...datos, fila: null, sinCarpeta: false }), /Drive/);
  assert.match(avisoEntregablesVisita({ ...datos, sinIniciar: true }), /iniciarla/);
  for (const fila of [null, 8]) {
    const enCola = avisoEntregablesVisita({ ...datos, fila, enCola: true });
    assert.match(enCola, /al sincronizar/);
    assert.doesNotMatch(enCola, /Drive|Guarda|abrir/);
  }
});
