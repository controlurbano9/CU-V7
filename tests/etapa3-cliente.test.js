'use strict';
// Etapa 3 (2026-12-28), la pantalla: la cita vigente que manda el servidor y la notificación de segunda instancia.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const U = require('../utils.js');
const { procViews, procPlan } = require('../procesos-logica.js');
const leer = f => fs.readFileSync(require.resolve('../' + f), 'utf8');
const HOY = new Date(2027, 0, 4);
const V = o => Object.assign({ _idx: 2, RADICADO: '20261000001', 'ESTADO VISITA': 'INICIADO', 'VISITADOR(ES)': 'ANA RUIZ', 'FECHA DE VISITA': '04/01/2027' }, o);

test('manda la cita vigente; sin ella, la escrita en la visita', () => {
  const t = o => U.citaDeVisita(V(o));
  assert.deepEqual(t({ CITA_VIGENTE: '06/01/2027 · 9:00 AM', 'FECHA CITACION': '01/12/2026 · 2:00 PM' }), { texto: '06/01/2027 · 9:00 AM', sinVerificar: false });
  assert.deepEqual(t({ CITA_VIGENTE: '', 'FECHA CITACION': '08/01/2027' }), { texto: '08/01/2027', sinVerificar: false });
  assert.deepEqual(t({ CITA_VIGENTE: 'SIN VERIFICAR', 'FECHA CITACION': '' }), { texto: '', sinVerificar: true });
  assert.equal(t({ 'FECHA CITACION': 'No se deja citación' }).texto, 'No se deja citación', 'copia guardada de antes, sin el campo');
});

test('una audiencia que solo está en Audiencias llega a la tarjeta y a Atención', () => {
  const f = V({ CITA_VIGENTE: '05/01/2027 · 9:00 AM', 'FECHA CITACION': '01/12/2026 · 9:00 AM' });
  assert.match(U.citaVisitaTexto(f, HOY).texto, /^Audiencia mañana/);
  assert.equal(U.audienciasProximas([f], 'ANA RUIZ', HOY).length, 1);
  assert.equal(U.atencionInicio([f], { miNombre: 'ANA RUIZ', hoy: HOY })[0].cat, 'urgente');
  assert.equal(U.citaVisitaTexto(V({ CITA_VIGENTE: 'SIN VERIFICAR' }), HOY), null);
});

test('la cita vigente no entra al formulario ni al acta', () => {
  assert.equal(/CITA_VIGENTE|citaDeVisita/.test(leer('nueva-visita.jsx') + leer('informe/index.html') + leer('informe/editor.js')), false);
});

test('la carpeta se pide diciendo de qué visita es', () => {
  const nv = leer('nueva-visita.jsx');
  assert.equal(nv.split('await crearCarpetaVisita(').length - 1, 2);
  assert.equal((nv.match(/idVisita: _idVisitaRef\.current,\r?\n\s+clientId,/g) || []).length, 2);
});

test('la segunda instancia no se notifica antes de resolverse', () => {
  const libro = rec => ({ procesos: [{ ID: 'P1', TIPO: 'Proceso', CARPETA: '1', RADICADO: '20261000001', DECISION: 'Multa' }], actuaciones: { P1: rec }, personas: { P1: [{ ROL: 'Presunto infractor', NOMBRE: 'X' }] } });
  const plan = (rec, b) => procPlan(procViews(libro(rec), HOY)[0], b, HOY);
  const base = [{ ID: 'A0', TIPO: 'Apelación', FECHA: '01/11/2026' }, { ID: 'A2', TIPO: 'Remisión al superior', FECHA: '05/11/2026' }, { ID: 'A1', TIPO: 'Resolución de segunda instancia', FECHA: '10/12/2026', RESULTADO: 'Confirma' }];
  const falta = p => p.faltas.some(x => /no puede ser anterior a la resolución \(10\/12\/2026\)/.test(x.txt || x.t || x.texto || JSON.stringify(x)));
  assert.equal(falta(plan(base, { not2_fecha: '09/12/2026' })), true);
  assert.equal(falta(plan(base, { not2_fecha: '10/12/2026' })), false);
  assert.equal(falta(plan(base.slice(0, 2), { seg_fecha: '10/12/2026', seg_res: 'Confirma', not2_fecha: '09/12/2026' })), true);
});

test('sin poder leer la agenda, la tarjeta dice «sin verificar»', () => {
  const f = V({ CITA_VIGENTE: 'SIN VERIFICAR', 'FECHA CITACION': f1() });
  assert.match(U.citaVisitaTexto(f, HOY).texto, /^Audiencia mañana.* · sin verificar$/);
  assert.doesNotMatch(U.citaVisitaTexto(V({ CITA_VIGENTE: f1() }), HOY).texto, /verificar/);
});
test('el formulario sigue con la carpeta que dejó el servidor', () => {
  const l = x => 'https://drive.google.com/drive/folders/' + x;
  assert.equal(U.carpetaTrasGuardar({ ok: true }, l('a')), null);
  assert.equal(U.carpetaTrasGuardar({ linkDrive: l('a') }, l('a')), null);
  assert.equal(U.carpetaTrasGuardar(null, ''), null);
  assert.deepEqual(U.carpetaTrasGuardar({ linkDrive: l('b') }, l('a')), { linkDrive: l('b'), idCarpetaVisita: 'b', idCarpetaFotos: '' });
  assert.equal(U.carpetaTrasGuardar({ linkDrive: '' }, l('a')).idCarpetaVisita, '');
});
function f1() { const d = new Date(HOY); d.setDate(d.getDate() + 1); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); }
