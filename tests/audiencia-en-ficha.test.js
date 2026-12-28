'use strict';
// La ficha muestra la audiencia vigente del caso y no ofrece una segunda (2026-12-28).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { accionAudienciaFicha, palabraCita } = require('../utils.js');

const ADMIN = { usuario: 'ANA', rol: 'ADMIN' }, INSP = { usuario: 'LUIS', rol: 'INSPECTOR' };
const CITA = { idCupo: 'c1', fecha: '06/05/2027', hora: '9:00AM' };
const a = o => accionAudienciaFicha({ usuario: ADMIN, puede: true, hoyTxt: '28/12/2026', cita: null, ...o });

test('sin audiencia: el despacho la programa y en campo se pide', () => {
  assert.deepEqual(a({}), { modo: 'pedir', texto: 'Programar audiencia', espera: false });
  assert.equal(a({ usuario: INSP }).texto, 'Pedir cita');
  assert.equal(a({ consultando: true }).espera, true, 'no se ofrece hasta saber si ya tiene');
});

test('con una futura nunca se ofrece otra: se reprograma, y solo el despacho', () => {
  assert.equal(a({ cita: CITA }).modo, 'reprogramar');
  assert.equal(a({ cita: CITA, usuario: INSP }), null);
  assert.equal(a({ cita: { ...CITA, fecha: '28/12/2026' } }), null, 'la de hoy se resuelve en Audiencias');
  assert.equal(a({ cita: { ...CITA, enCola: true } }), null, 'en cola: todavía no hay cupo que mover');
  assert.equal(a({ anotada: true }), null);
  assert.equal(a({ puede: false, cita: CITA }), null);
});

test('las palabras del despacho', () => {
  assert.equal(palabraCita('Pedir orden y cita', ADMIN), 'Pedir orden y audiencia');
  assert.equal(palabraCita('Pedir orden y cita', INSP), 'Pedir orden y cita');
  assert.equal(palabraCita('Pedir orden', ADMIN), 'Pedir orden');
});

test('la ficha pregunta al servidor por la audiencia del caso y mueve la que ya tiene', () => {
  const t = fs.readFileSync(require.resolve('../ficha-visita.jsx'), 'utf8');
  assert.match(t, /listarCuposAudiencias\(caso\)/);
  assert.match(t, /origen=\{pidiendoCita\.origen\} reprogramar=/);
  assert.match(fs.readFileSync(require.resolve('../audiencias.jsx'), 'utf8'), /originSlotId=\{reprogramar \? origen\.idCupo : undefined\}/);
});
