// tests/medir-cedulas.test.js — la medición de cédulas mezcladas (_cedRevisar y simularCedulas, servidor, 2027-01-02).
// Datos inventados. Se omite si apps_script_unificado.js no está encima.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const GS = process.env.CU_UNIFICADO || path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const T = fs.existsSync(GS) ? test : test.skip;
const log = [];
const ctx = vm.createContext({ Logger: { log: x => log.push(x) }, SpreadsheetApp: {}, Utilities: {}, console,
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) } });
if (fs.existsSync(GS)) vm.runInContext(fs.readFileSync(GS, 'utf8'), ctx);

const R = '20269990001', R2 = '20269990002', INF = 'Presunto infractor', QUE = 'Quejoso';
const V = x => ({ fila: 2, radicado: R, idVisita: 'va', estado: 'COMPLETADO', direccion: '', reiterados: [], citado: '', documentoCitado: '', atiende: '', idAtiende: '', ...x });
const G = x => ({ _fila: 5, ID: 'g1', PROCESO: 'P1', ROL: INF, NOMBRE: 'José Pérez', DOCUMENTO: '1022222', ...x });
const C = x => ({ fila: 9, radicado: R, citado: '', documentoCitado: '', ...x });
const PR = [{ ID: 'P1', TIPO: 'Proceso', CARPETA: '2101', RADICADO: R }];
const mirar = (v, g, { c = [], a = [], l = [] } = {}) => JSON.parse(JSON.stringify(ctx._cedRevisar(v, c, PR, g, a, l)));
const tipos = (...x) => mirar(...x).casos.map(k => k.tipo);

T('lo que coincide no se reporta', () => {
  assert.deepEqual(Object.values(mirar([], []).conteos), [0, 0, 0, 0, 0]);
  const igual = [['PEREZ JOSE', '1.022.222'], ['José Pérez Gómez', 'CC 1022222'], ['José Pérez - C.C. 1022222', '1022222'], ['No se atiende', '1022222'], ['Ana Toro', ''], ['Ana Toro', 'NO APORTA']];
  for (const [citado, documentoCitado] of igual) assert.deepEqual(tipos([V({ citado, documentoCitado })], [G()]), [], citado);
  assert.deepEqual(tipos([V({ citado: 'Ana Toro', documentoCitado: '1022222', estado: 'ANULADO' })], [G()]), [], 'anulada');
  assert.deepEqual(tipos([V({ citado: 'Ana Toro', documentoCitado: '11111' })], [G({ DOCUMENTO: '11111' })]), [], 'de relleno');
  assert.deepEqual(tipos([V({ citado: 'José Pérez', documentoCitado: '900123456' })], [G({ DOCUMENTO: '900123456-1' })]), [], 'NIT');
  mirar([{ fila: 2, radicado: '', estado: '', reiterados: [] }], [{}], { c: [{}], a: [{}], l: ['', 'otra cosa'] });   // no falla con vacíos
});

T('una cédula con dos nombres, en el caso o en otro, sin mostrar a nadie', () => {
  const r = mirar([V({ citado: 'Ana Toro', documentoCitado: '1022222' })], [G()]);
  assert.deepEqual(r.casos, [{ tipo: 'cedulaOtroNombre', radicado: R, detalle: 'PERSONAS fila 5 (Exp. 2101) ≠ BD VISITAS fila 2' }]);
  assert.deepEqual(tipos([V({ citado: 'Carlos Pérez', documentoCitado: '1022222' })], [G()]), ['cedulaNombreParecido']);
  const otro = mirar([], [G()], { c: [C({ radicado: R2, citado: 'Ana Toro', documentoCitado: '1022222' })] });
  assert.match(otro.casos[0].detalle, new RegExp('AUDIENCIAS fila 9 de ' + R2));
  assert.deepEqual(tipos([V({ atiende: 'Ana Toro', idAtiende: '1022222' })], [G()]), ['cedulaOtroNombre'], 'quien atendió');
  assert.doesNotMatch(JSON.stringify([r, otro]), /Ana|Toro|Pérez|1022222/i);
});

T('la misma persona con dos cédulas cuenta solo dentro del caso', () => {
  const v = x => [V({ citado: 'José Pérez', documentoCitado: '1033333', ...x })];
  assert.deepEqual(tipos(v(), [G()]), ['dosCedulas']);
  assert.deepEqual(tipos(v({ radicado: R2 }), [G()]), [], 'un homónimo en otro caso');
  assert.deepEqual(tipos([V({ reiterados: [R2] })], [G()], { c: [C({ radicado: R2, citado: 'José Pérez', documentoCitado: '1033333' })] }), ['dosCedulas'], 'un reiterado es el mismo caso');
});

T('las huellas del fallo: papel a otro nombre y corrección desde una cita', () => {
  const papel = DESTINATARIO => [{ ID_PERSONA: 'g1', DESTINATARIO, FECHA: '30/12/2026' }];
  assert.deepEqual(tipos([], [G()], { a: papel('Carlos Pérez') }), ['papelAOtroNombre']);
  assert.deepEqual(tipos([], [G()], { a: papel('José Pérez Gómez') }), []);
  const l = (q, r = R) => ['30/12/2026 · X · Procesos: corrigió ' + q + ' del radicado ' + r + ' desde la cita del 12/04/2027'];
  assert.deepEqual(tipos([], [G()], { l: l('el accionado').concat(l('el accionado')) }), ['corregidaEnCita'], 'una vez');
  assert.deepEqual(tipos([], [G()], { l: l('el accionante') }), []);
  assert.deepEqual(tipos([], [G(), G({ _fila: 6, ID: 'g2', ROL: QUE, NOMBRE: 'Luz Gil', DOCUMENTO: '', TELEFONO: '300' })], { l: l('el accionado y el accionante') }), ['corregidaEnCita', 'corregidaEnCita']);
  assert.deepEqual(tipos([], [G({ DOCUMENTO: '' })], { l: l('el accionado') }), [], 'sin datos que mezclar');
  assert.deepEqual(tipos([], [G()], { l: l('el accionado', R2) }), [], 'otro radicado');
});

T('simularCedulas lee las hojas, no escribe y no muestra nombres ni cédulas', () => {
  const hoja = filas => {
    const rango = (f, c, n, k) => { const t = () => filas.slice(f - 1, f - 1 + n).map(x => x.slice(c - 1, c - 1 + k)); return { getValues: t, getDisplayValues: t }; };
    return { getLastRow: () => filas.length, getLastColumn: () => filas[0].length, getRange: rango, getDataRange: () => rango(1, 1, filas.length, filas[0].length) };
  };
  const hojas = {
    'BD VISITAS': hoja([['RADICADO', 'ID_VISITA', 'ESTADO VISITA', 'DIRECCION INFRACCION', 'CITADO', 'DOCUMENTO_CITADO'], [R, 'va', 'COMPLETADO', '', 'Ana Toro', '1022222']]),
    AUDIENCIAS: hoja([[...ctx.AUD_ENCABEZADOS, 'DIRECCION', 'LIBERADAS'], [...ctx.AUD_ENCABEZADOS.map(() => ''), '', '']]),
    PROCESOS: hoja([['ID', 'TIPO', 'CARPETA', 'RADICADO'], ['P1', 'Proceso', '2101', R]]),
    PERSONAS: hoja([['ID', 'PROCESO', 'ROL', 'NOMBRE', 'DOCUMENTO'], ['g1', 'P1', INF, 'José Pérez', '1022222']]),
    ACTUACIONES: hoja([['ID', 'PROCESO', 'TIPO'], ['a', 'P1', 'Audiencia']]),
    LOG_AUDITORIA: hoja([['FECHA', 'USUARIO', 'ACCION'], ['30/12/2026', 'X', 'Procesos: corrigió el accionado del radicado ' + R + ' desde la cita del 12/04/2027']]),
  };
  const ss = { getSheetByName: n => hojas[n] || null };
  Object.assign(ctx, { SpreadsheetApp: { openById: () => ss }, _procSs: () => ss, _ssAud: () => ss });
  log.length = 0;
  assert.deepEqual({ ...ctx.simularCedulas() }, { corregidaEnCita: 1, papelAOtroNombre: 0, cedulaOtroNombre: 1, cedulaNombreParecido: 0, dosCedulas: 0 });
  assert.match(log.at(-1), /^SOLO LECTURA/);
  assert.doesNotMatch(log.join('\n'), /Ana|Pérez|1022222/);
});

T('con el tamaño real termina rápido', () => {
  const v = [], g = [], l = [];
  for (let i = 0; i < 3000; i++) v.push(V({ fila: i + 2, radicado: String(20260000000 + i), citado: 'Persona ' + i, documentoCitado: String(1000000 + i) }));
  for (let i = 0; i < 1500; i++) g.push(G({ _fila: i + 2, ID: 'g' + i, PROCESO: '', RADICADO: String(20260000000 + i), NOMBRE: 'Persona ' + i, DOCUMENTO: String(1000000 + i) }));
  for (let i = 0; i < 20000; i++) l.push('x · Procesos: ' + (i % 100 ? 'otra cosa' : 'corrigió el accionado del radicado ' + (20260000000 + i) + ' desde la cita'));
  const t = Date.now();
  mirar(v, g, { l });
  assert.ok(Date.now() - t < 20000);   // sola tarda menos de 1 s; con la suite entera a la vez, varios
});
