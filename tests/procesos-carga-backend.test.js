'use strict';
// Pruebas de la carga única del Excel (../../procesos_carga.js) con datos inventados.
// Nunca usar aquí los CSV de herramientas/importador-procesos/salida: tienen datos personales.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RAIZ = path.join(__dirname, '..', '..');
const ARCHIVOS = ['procesos_reglas.js', 'procesos_hojas.js', 'procesos_carga.js'];
const PF = require('./procesos-fuente');
const disponible = PF.hayBackend();
const T = disponible ? test : test.skip;

// CSV mínimo (comillas dobles, comas y saltos dentro de comillas), como Utilities.parseCsv.
function parseCsv(s) {
  const out = []; let row = [], f = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); out.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); out.push(row); }
  return out;
}
const aCsv = filas => filas.map(r => r.map(v => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v).join(',')).join('\n') + '\n';

function cargar(archivos) {
  const hojas = {};
  const hoja = n => {
    const m = hojas[n];
    const ws = {
      getLastRow: () => m.length, getLastColumn: () => (m[0] || []).length, getMaxRows: () => 1000, setFrozenRows() {},
      getDataRange: () => ws.getRange(1, 1, m.length, (m[0] || []).length),
      getRange: (fila, col, nf, nc) => {
        nf = nf || 1; nc = nc || 1;
        const r = {
          setFontWeight: () => r, setNumberFormat: () => r,
          getDisplayValues: () => Array.from({ length: nf }, (_, i) => Array.from({ length: nc }, (_, j) => String((m[fila - 1 + i] || [])[col - 1 + j] ?? ''))),
          setValues: v => { v.forEach((f, i) => { const x = m[fila - 1 + i] || (m[fila - 1 + i] = []); f.forEach((c, j) => { x[col - 1 + j] = c; }); }); return r; }
        };
        return r;
      }
    };
    return ws;
  };
  const ss = { getSheetByName: n => (hojas[n] ? hoja(n) : null), insertSheet: n => { hojas[n] = []; return hoja(n); } };
  const carpeta = {
    getFilesByName: n => {
      const hay = n in archivos; let dado = false;
      return { hasNext: () => hay && !dado, next: () => { dado = true; return { getBlob: () => ({ getDataAsString: () => archivos[n] }) }; } };
    }
  };
  const log = [];
  const ctx = vm.createContext({
    Logger: { log: x => log.push(x) },
    SpreadsheetApp: { openById: () => ss, flush() {} },
    DriveApp: { getFolderById: () => carpeta },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => ({ PROCESOS_SHEET_ID: 'x', PROCESOS_CARGA_CARPETA: 'c' })[k] || null }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: { parseCsv, getUuid: () => 'u', formatDate: () => '14/12/2026' }
  });
  ARCHIVOS.forEach(f => vm.runInContext(PF.fuente(f), ctx, { filename: f }));
  return { fn: n => vm.runInContext(n, ctx), hojas, log };
}

function archivosDe(fn, datos, sinApp) {
  const out = {};
  const soloApp = ['ULTIMO_PEDIDO', 'VERSION', 'NUMERO_ORDEN', 'PEDIDO'];
  [['PROCESOS', 'PROC_ENC_PROCESOS'], ['PERSONAS', 'PROC_ENC_PERSONAS'], ['ACTUACIONES', 'PROC_ENC_ACTUACIONES'],
   ['PENDIENTES_IMPORTACION', 'PROC_ENC_PENDIENTES']].forEach(([n, e]) => {
    const enc = Array.from(fn(e)).filter(c => !sinApp || soloApp.indexOf(c) < 0);
    out[n + '.csv'] = '﻿' + aCsv([enc].concat((datos[n] || []).map(o => enc.map(c => o[c] || ''))));
  });
  return out;
}

const DATOS = {
  PROCESOS: [{ ID: 'IMP-P00001', TIPO: 'Proceso', CARPETA: '1287', ESTADO: 'Abierto', RADICADO: '20261071234', HECHOS: 'Cuarto piso, "sin licencia", con coma' }],
  PERSONAS: [{ ID: 'IMP-PE00001', PROCESO: 'IMP-P00001', ROL: 'Quejoso', NOMBRE: 'Persona inventada' }],
  ACTUACIONES: [{ ID: 'IMP-A00001', PROCESO: 'IMP-P00001', TIPO: 'Orden de policía', NUMERO_ACTO: '2026-09-120', FECHA: '01/12/2026' },
                { ID: 'IMP-A00002', PROCESO: '', TIPO: 'Audiencia', FECHA: '02/12/2026', CASO_RADICADO: '20261000001' }],
  PENDIENTES_IMPORTACION: [{ ID: 'IMP-N00001', PROCESO: 'IMP-P00001', CAMPO: 'DECISION', MOTIVO: 'se abstiene sin motivo' }]
};

T('_procCargaPlan: columnas distintas, ID que no es del importador, repetidos y ya cargados', () => {
  const { fn } = cargar({});
  const plan = fn('_procCargaPlan');
  assert.match(plan(['ID', 'TIPO'], [['ID', 'OTRA']], {}).error, /faltan: TIPO; sobran: OTRA/);
  assert.match(plan(['ID', 'TIPO'], [['TIPO', 'ID']], {}).error, /otro orden/);
  assert.match(plan(['ID', 'TIPO'], [['ID', 'TIPO'], ['P1', 'x']], {}).error, /no viene del importador/);
  const r = JSON.parse(JSON.stringify(plan(['ID', 'TIPO'], [['﻿id', 'tipo'], ['IMP-1', 'a'], ['IMP-1', 'a'], ['IMP-2', 'c'], ['']], { 'IMP-2': true })));
  assert.deepEqual(r, { filas: [['IMP-1', 'a']], repetidas: 1, yaEstaban: 1 }, 'repetido idéntico: se toma una vez');
  assert.match(plan(['ID', 'TIPO'], [['ID', 'TIPO'], ['IMP-1', 'a'], ['IMP-1', 'b']], {}).error, /dos veces con datos distintos/, 'repetido distinto: no se carga');
  assert.match(plan(['ID', 'TIPO'], [['ID', 'TIPO'], ['IMP-1']], {}).error, /columnas/, 'fila incompleta: no se carga');
});

T('cargarProcesosImportados: ensayo no escribe; la carga escribe las cuatro hojas; repetirla no duplica', () => {
  const g = cargar({});
  const { fn, hojas } = cargar(archivosDe(g.fn, DATOS));
  const ensayo = fn('simularCargaProcesos')();
  assert.match(ensayo, /^ENSAYO/);
  assert.match(ensayo, /ACTUACIONES: 0 ya en la hoja · 2 nuevas/);
  assert.equal(hojas.PROCESOS, undefined, 'el ensayo no crea hojas');
  fn('cargarProcesosImportados')();
  assert.equal(hojas.PROCESOS.length, 2);
  assert.equal(hojas.ACTUACIONES.length, 3);
  assert.equal(hojas.PERSONAS.length, 2);
  assert.equal(hojas.PENDIENTES_IMPORTACION.length, 2);
  const enc = hojas.PROCESOS[0];
  assert.equal(hojas.PROCESOS[1][enc.indexOf('HECHOS')], 'Cuarto piso, "sin licencia", con coma');
  const otra = fn('cargarProcesosImportados')();
  assert.match(otra, /PROCESOS: 1 ya en la hoja · 0 nuevas/);
  assert.equal(hojas.ACTUACIONES.length, 3);
});

T('cargarProcesosImportados: si falta un archivo o uno está mal, no carga ninguno', () => {
  const g = cargar({});
  const arch = archivosDe(g.fn, DATOS);
  const sinPersonas = Object.assign({}, arch); delete sinPersonas['PERSONAS.csv'];
  const a = cargar(sinPersonas);
  assert.throws(() => a.fn('cargarProcesosImportados')(), /Falta PERSONAS\.csv/);
  assert.equal((a.hojas.PROCESOS || []).length <= 1, true);
  const malo = Object.assign({}, arch, { 'ACTUACIONES.csv': 'ID,TIPO\nIMP-1,x\n' });
  const b = cargar(malo);
  assert.throws(() => b.fn('cargarProcesosImportados')(), /ACTUACIONES\.csv: Las columnas no son las de la hoja/);
  assert.equal(b.hojas.PROCESOS.length, 1, 'PROCESOS no se cargó');
});

T('cargarProcesosImportados: un CSV sin las columnas que solo escribe la app (VERSION, ULTIMO_PEDIDO, PEDIDO) se carga con ellas vacías', () => {
  const g = cargar({});
  const { fn, hojas } = cargar(archivosDe(g.fn, DATOS, true));
  assert.match(fn('simularCargaProcesos')(), /^ENSAYO/);
  fn('cargarProcesosImportados')();
  const enc = hojas.PROCESOS[0];
  assert.ok(enc.indexOf('VERSION') >= 0);
  assert.equal(hojas.PROCESOS[1].length, enc.length);
  assert.equal(hojas.PROCESOS[1][enc.indexOf('VERSION')], '');
  assert.equal(hojas.ACTUACIONES[1][hojas.ACTUACIONES[0].indexOf('PEDIDO')], '');
});
