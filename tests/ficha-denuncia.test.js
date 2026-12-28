'use strict';
// «Lo que se denuncia» y «Otros casos en esta dirección» en la ficha (2026-12-28).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { denunciaFicha, otrosCasosFicha, audienciaPorOtraVia } = require('../utils.js');

test('lo que la PQR no dice no sale, y la licencia se atribuye a la queja', () => {
  const d = denunciaFicha({ texto: 'Construyen un tercer piso.', obra: 'No especificado', pisos: '3', licencia: 'No', riesgo: 'No', afectaciones: 'Ninguna' });
  assert.deepEqual(d, { texto: 'Construyen un tercer piso.', datos: [{ l: 'Pisos', v: '3' }, { l: 'Licencia', v: 'Dicen que no tiene' }] });
  assert.equal(denunciaFicha({ texto: 'X', licencia: 'Sí' }).datos[0].v, 'Dicen que tiene');
  assert.deepEqual(denunciaFicha({ texto: 'X', licencia: 'No especificado', riesgo: 'Probable' }).datos, [{ l: 'Riesgo', v: 'Posible peligro para personas' }]);
});
test('una frase real que empieza por «No» se conserva; sin nada, no hay sección', () => {
  assert.equal(denunciaFicha({ texto: 'No dejan paso por el andén' }).texto, 'No dejan paso por el andén');
  assert.equal(denunciaFicha({ texto: 'No especificado.', obra: 'N/A', riesgo: 'No' }), null);
  assert.equal(denunciaFicha(null), null);
  assert.deepEqual(denunciaFicha({ texto: 'Obra nueva', obra: 'Obra nueva.' }).datos, [], 'no repite el resumen');
});

const fila = (i, r, d, x) => Object.assign({ _idx: i, RADICADO: r, 'DIRECCION INFRACCION': d, 'ESTADO VISITA': 'PENDIENTE' }, x);
test('otros casos: la misma placa, sin el propio ni sus reiterados', () => {
  const f = fila(2, '20261000001', 'CL 53A # 64-86 INT 101', { 'RADICADOS REITERADOS': '20261000002' });
  const todas = [f, fila(3, '20261000002', 'CL 53A # 64-86'), fila(4, '20261000003', 'CL 53A # 64-86 INT 201'),
    fila(5, '20261000004', 'CL 53 # 64-86'), fila(6, '20261000001', 'CL 53A # 64-86')];
  assert.deepEqual(otrosCasosFicha(todas, f).map(c => c.radicado), ['20261000003']);
  assert.deepEqual(otrosCasosFicha(todas, fila(9, '20261000009', 'VEREDA EL TAMBO')), []);
});

test('otro radicado con dos direcciones abre la visita de esta placa', () => {
  const f = fila(2, '20261000001', 'CL 53A # 64-86');
  const c = otrosCasosFicha([f, fila(3, '20261000005', 'CL 53A # 64-86'), fila(4, '20261000005', 'CR 40 # 20-10', { 'N° VISITA': '2' })], f);
  assert.equal(c.length, 1);
  assert.equal(c[0].ultima._idx, 3);
});
test('audiencia por otra vía: la del reiterado y la escrita en la visita anterior; nunca una copia vieja del propio', () => {
  const d = 'CL 53A # 64-86', hoy = '28/12/2026';
  const f = fila(2, '20261000001', d, { 'RADICADOS REITERADOS': '20261000002' });
  const caso = { radicado: '20261000001', ordenPolicia: '', direccion: d };
  const cupo = r => ({ idCupo: 'A', estado: 'RESERVADO', fecha: '18/01/2027', hora: '9:00AM', radicado: r, ordenPolicia: '', direccion: d });
  assert.equal(audienciaPorOtraVia([cupo('20261000002')], [f], caso, hoy).idCupo, 'A');
  assert.equal(audienciaPorOtraVia([cupo('20261000001')], [f], caso, hoy), null);
  const previa = fila(1, '20261000001', d, { 'ESTADO VISITA': 'COMPLETADO', 'FECHA CITACION': '20/01/2027 · 9:00AM' });
  assert.equal(audienciaPorOtraVia([], [previa, f], caso, hoy).anotada, true);
  assert.equal(audienciaPorOtraVia([], [f], caso, hoy), null);
});

const back = path.join(__dirname, '..', '..', 'apps_script_unificado.js');
test('servidor: una fila, por nombre de columna y sin prioridad ni justificación', { skip: !fs.existsSync(back) }, () => {
  const src = fs.readFileSync(back, 'utf8');
  const trozo = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
  const v = [['JUSTIFICACIÓN', 'RADICADO', 'PUNTAJE', 'RESUMEN IA', 'TIENE LICENCIA'], ['secreto', '20261000001', 9, 'Tercer piso', 'No']];
  const ws = { getLastRow: () => v.length, getLastColumn: () => 5, getRange: (f, c, nf, nc) => ({
    getValues: () => v.slice(f - 1, f - 1 + nf).map(r => r.slice(c - 1, c - 1 + nc)),
    createTextFinder: t => ({ matchEntireCell: () => ({ findNext: () => { const i = v.findIndex((r, k) => k && String(r[c - 1]) === t); return i < 0 ? null : { getRow: () => i + 1 }; } }) }) }) };
  const ctx = { Logger: { log() {} }, _normRadicadoFila: x => String(x || '').trim(), _formaRadicadoValida: x => /^\d{8,}$/.test(x) };
  vm.runInNewContext(trozo('function _colIndex', '\n}\n') + '\n}\n' + trozo('var CAMPOS_RESUMEN_PQR', 'function linksPdfReiterados'), ctx);
  const ss = { getSheetByName: () => ws };
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.resumenPqr(ss, '20261000001'))),
    { ok: true, resumen: { texto: 'Tercer piso', obra: '', licencia: 'No', pisos: '', riesgo: '', afectaciones: '' } });
  assert.equal(ctx.resumenPqr(ss, '20261000002').resumen, null);
  assert.equal(ctx.resumenPqr({ getSheetByName: () => null }, '20261000001').resumen, null);
  assert.match(src, /'linksPdfReiterados': true, 'resumenPqr': true/);
});
