// «Siguiente pendiente» del formulario de la visita (2026-12-29): orden y que cada faltante tenga su campo.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const U = require('../utils.js');
const src = fs.readFileSync(path.join(__dirname, '..', 'nueva-visita.jsx'), 'utf8');

test('siguiente: hacia abajo desde el último; al final vuelve al primero; lo que no está en pantalla no cuenta', () => {
  const s = U.siguientePendiente;
  assert.equal(s([8, 2, 5], -1), 2);
  assert.equal(s([8, 2, 5], 2), 5);
  assert.equal(s([8, 2], 5), 8, 'el 5 ya se llenó: sigue el de más abajo, no el primero');
  assert.equal(s([8, 2, 5], 8), 2);
  assert.equal(s([4], 4), 4, 'si solo queda ese, se queda en él');
  assert.equal(s([-1, 3], -1), 3);
  assert.equal(s([-1], -1), -1);
  assert.equal(s([], 3), -1);
});

test('lugar del último: si ese campo desapareció, sigue desde el anterior que quede', () => {
  const l = U.lugarUltimoPendiente;
  assert.equal(l(['a', 'b', 'c'], ['a', 'b']), 1);
  assert.equal(l(['quebrada', 'estadoObra', 'usos'], ['quebrada', 'atiendeNombre']), 0, 'no salta «Estado de la obra»');
  assert.equal(l(['x'], []), -1);
});

test('contradicciones: cada una lleva a donde se corrige', () => {
  assert.equal(U.campoDeRegla('R03'), 'area');
  assert.equal(U.campoDeRegla('R10'), 'estadoObra', 'con la obra terminada la suspensión no se ve');
  assert.equal(U.campoDeRegla('R11'), 'infraccion');
});

test('formulario: todo dato obligatorio dice en qué campo se llena, y ese campo existe', () => {
  const ini = src.indexOf('function _evaluarFormulario('), fin = src.indexOf('if (opts && opts.acta', ini);
  const cuerpo = src.slice(ini, fin);
  const existe = new Set([...src.matchAll(/(?:data-)?campo="(\w+)"/g)].map(m => m[1]));
  const reqs = cuerpo.split(/\breq\(/).slice(2);   // [0] antes, [1] la definición
  assert.ok(reqs.length > 40, 'se leyeron ' + reqs.length);
  reqs.forEach(r => {
    const llamada = r.slice(0, r.indexOf(');') + 1);
    if (/campoDeRegla\(/.test(llamada)) return;
    const campos = /(?:'(\w+)'|\[([^\]]+)\])\)$/.exec(llamada);
    assert.ok(campos, 'sin campo: ' + llamada.slice(0, 90));
    (campos[1] || campos[2]).replace(/'/g, '').split(/,\s*/).forEach(c => assert.ok(existe.has(c), 'no existe el campo ' + c));
  });
  ['area', 'estadoObra', 'infraccion'].forEach(c => assert.ok(existe.has(c)));
});
