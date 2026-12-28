'use strict';
// El informe no sale sin fotos por un fallo de lectura: se detiene y se decide.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { enviarPedidoCierto } = require('../utils.js');
const html = fs.readFileSync(path.join(__dirname, '..', 'informe', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const corte = (desde, hasta) => {
  const i = html.indexOf(desde), j = html.indexOf(hasta, i);
  assert.ok(i > 0 && j > i, desde);
  return html.slice(i, j);
};
function montar(respuesta) {
  const enviados = [];
  const el = () => ({ style: {}, disabled: false, textContent: '', innerHTML: '', classList: { remove() {} } });
  const c = {
    document: { getElementById: el, querySelectorAll: () => [] }, URLSearchParams, JSON, Error,
    V6_CTX: { fila: 5, idCarpeta: 'X', radicado: '1' }, WH: 'https://x', fotoCount: 0,
    _bodyConSesion: o => o, _construirPayloadF43Plantilla: () => ({}),
    enviarPedidoCierto, setTimeout, clearTimeout, _emisionEnCurso: false, crearTarjetaFoto() {}, _nFotosEnLista: () => 0, _avisarInformeSubido() {},
    fetch: async (url, op) => {
      const { accion } = JSON.parse(op.body);
      if (accion === 'generarInformeF43Doc') { enviados.push(accion); return { json: async () => ({ ok: true, link: 'L' }) }; }
      return { json: async () => respuesta(accion) };
    },
  };
  vm.createContext(c);
  vm.runInContext(corte('var _pedidoInforme', 'var BARRIO_COMUNA') +
    corte('async function _cargarFotosDeVisita()', '// ── Analisis IA bajo demanda') +
    '\nvar cargarFotosDeVisita = _cargarFotosDeVisita;\n' +
    corte('async function generarInformeF43ViaPlantilla', '// Avisa a V6 que el informe'), c);
  return { c, enviados };
}
const lista = fotos => accion => (accion === 'obtenerIdFotos' ? { ok: true, idFotos: 'F' } : fotos);

test('si no se pudieron leer las fotos, no se genera; «Generar sin fotos» sí', async () => {
  const { c, enviados } = montar(lista({ ok: false, error: 'Drive' }));
  await assert.rejects(c.generarInformeF43ViaPlantilla('t'), e => e.codigo === 'FOTOS');
  assert.deepEqual(enviados, []);
  c.generarInformeF43ViaPlantilla.sinFotos = true;
  await c.generarInformeF43ViaPlantilla('t');
  assert.deepEqual(enviados, ['generarInformeF43Doc']);
});

test('una carpeta sin fotos no es un fallo: el informe sale', async () => {
  const { c, enviados } = montar(lista({ ok: true, fotos: [] }));
  await c.generarInformeF43ViaPlantilla('t');
  assert.deepEqual(enviados, ['generarInformeF43Doc']);
});
