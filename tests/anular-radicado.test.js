// ═══════════════════════════════════════════════════════════════
// tests/anular-radicado.test.js — «Anular radicado» (2026-12-17): el admin
// marca un radicado registrado por error; todas sus filas pasan a ANULADO con
// el motivo y salen de la app sin borrarse. Solo si ninguna visita se inició.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { puedeAnularCaso } = require('../utils.js');

const BACKEND = process.env.CU_UNIFICADO || path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const hay = fs.existsSync(BACKEND);
const opts = { skip: hay ? false : 'apps_script_unificado.js no está en esta copia' };

const sha = (t) => crypto.createHash('sha256').update(String(t), 'utf8').digest('hex');
function hoja(filas) {
  const s = {
    _v: filas,
    getLastRow() { return s._v.length; },
    getLastColumn() { return Math.max(...s._v.map(r => r.length)); },
    getDataRange() {
      return { getValues() {
        const w = s.getLastColumn();
        return s._v.map(r => { const c = r.slice(); while (c.length < w) c.push(''); return c; });
      } };
    },
    getRange(r, c, nr = 1, nc = 1) {
      return {
        getValues() {
          const out = [];
          for (let i = 0; i < nr; i++) {
            const row = [];
            for (let j = 0; j < nc; j++) { const v = (s._v[r - 1 + i] || [])[c - 1 + j]; row.push(v == null ? '' : v); }
            out.push(row);
          }
          return out;
        },
        getValue() { const v = (s._v[r - 1] || [])[c - 1]; return v == null ? '' : v; },
        setValues(m) { m.forEach((fila, i) => fila.forEach((v, j) => this._set(r + i, c + j, v))); return this; },
        _set(rr, cc, v) {
          while (s._v.length < rr) s._v.push([]);
          const row = s._v[rr - 1];
          while (row.length < cc) row.push('');
          row[cc - 1] = v;
        },
        setValue(v) {
          while (s._v.length < r) s._v.push([]);
          const row = s._v[r - 1];
          while (row.length < c) row.push('');
          row[c - 1] = v;
          return this;
        },
      };
    },
    appendRow(r) { s._v.push(r.slice()); },
    setFrozenRows() {},
    protect() { return { setDescription() {} }; },
  };
  return s;
}


const ENC = ['ATENCION PQR', 'RADICADO', 'FECHA RADICADO', 'DIRECCION INFRACCION', 'ESTADO VISITA',
  'VISITADOR(ES)', 'RADICADOS REITERADOS', 'DILIGENCIA'];

function mundo() {
  const hojas = {
    USUARIOS: hoja([
      ['NOMBRE', 'HASH', 'ACTIVO', 'CARGO', 'ROL'],
      ['DANIEL PEDRAZA', sha('4826'), 'SI', 'Profesional', 'ADMIN'],
      ['VICTOR', sha('1357'), 'SI', 'Inspector', 'SUPERVISOR'],
    ]),
    LOG_AUDITORIA: hoja([['FECHA', 'USUARIO', 'ACCION']]),
    'BD VISITAS': hoja([
      ENC,
      ['', '20261128148', '01/12/2026', 'CL 48 # 58A-25', 'PENDIENTE', '', '', ''],
      ['', '20261129826', '02/12/2026', 'CL 48 # 58A-25', 'PENDIENTE', '', '', ''],
      ['', '20261100001', '02/11/2026', 'CR 50 # 50-50', 'COMPLETADO', 'MAURICIO', '', ''],
      ['', '20261100001', '02/11/2026', 'CR 50 # 50-50', 'PENDIENTE', '', '', ''],
      ['', '20261100002', '03/11/2026', 'CR 51 # 50-50', 'ASIGNADO', 'MAURICIO', '', 'INSPECCION AL LUGAR'],
    ]),
  };
  const ss = { getSheetByName: (n) => hojas[n] || null, insertSheet: (n) => (hojas[n] = hoja([])) };
  const cache = new Map();
  const ctx = vm.createContext({
    SpreadsheetApp: { openById: () => ss },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (_a, t) => Array.from(crypto.createHash('sha256').update(t, 'utf8').digest())
        .map(b => (b > 127 ? b - 256 : b)),
      getUuid: () => crypto.randomUUID(),
      formatDate: (d) => d.toISOString().slice(0, 10),
    },
    CacheService: { getScriptCache: () => ({
      get: k => (cache.has(k) ? cache.get(k) : null), put: (k, v) => cache.set(k, v),
      remove: k => cache.delete(k), getAll: () => ({}), putAll() {}, removeAll() {},
    }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ setMimeType: () => ({ s }) }) },
    Logger: { log() {} },
    console,
  });
  vm.runInContext(fs.readFileSync(BACKEND, 'utf8'), ctx);
  const post = (datos) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(datos) } }).s);
  const ses = (nombre, pin) => ({ sesionUsuario: nombre, sesionHash: sha(pin) });
  const bd = hojas['BD VISITAS'];
  const col = (n) => bd._v[0].indexOf(n);
  return { hojas, post, ses, ctx, bd, col, admin: ses('DANIEL PEDRAZA', '4826') };
}

// ── Pantalla ──
test('puedeAnularCaso: solo un caso entero sin empezar', () => {
  const v = (e, x) => Object.assign({ RADICADO: '20261129826', 'ESTADO VISITA': e }, x || {});
  assert.equal(puedeAnularCaso([v('PENDIENTE')]), true);
  assert.equal(puedeAnularCaso([v('PQR PENDIENTE')]), true);
  assert.equal(puedeAnularCaso([v('ASIGNADO', { 'VISITADOR(ES)': 'MAURICIO', 'FECHA ASIGNACION VISITA': '01/12/2026' })]), true);
  assert.equal(puedeAnularCaso([v('PENDIENTE'), v('COMPLETADO')]), false, 'una visita ya hecha');
  assert.equal(puedeAnularCaso([v('INICIADO')]), false);
  assert.equal(puedeAnularCaso([v('PENDIENTE', { DILIGENCIA: 'INSPECCION AL LUGAR' })]), false);
  assert.equal(puedeAnularCaso([v('PENDIENTE', { 'RADICADOS REITERADOS': '20261135184' })]), false);
  assert.equal(puedeAnularCaso([{ RADICADO: 'OPERATIVO', 'ESTADO VISITA': 'PENDIENTE' }]), false, 'V2 sin número');
  assert.equal(puedeAnularCaso([]), false);
});

// ── Servidor ──
test('backend: el admin anula; la fila queda ANULADO con el motivo y sale de la lista compacta', opts, () => {
  const m = mundo();
  const r = m.post({ accion: 'anularRadicado', radicado: '20261129826', motivo: 'Registrado dos veces', ...m.admin });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(Array.from(r.filas), [3]);
  assert.equal(m.bd._v[2][m.col('ESTADO VISITA')], 'ANULADO');
  assert.match(String(m.bd._v[2][m.col('ANULACION')]), /DANIEL PEDRAZA · Registrado dos veces$/);
  assert.equal(m.bd._v[1][m.col('ESTADO VISITA')], 'PENDIENTE', 'la otra placa no se toca');
  const comp = m.ctx._compactarBdVisitas(m.bd._v);
  assert.ok(!comp.values.some(f => f[1] === '20261129826'));
  assert.ok(m.hojas.LOG_AUDITORIA._v.some(f => /Radicado ANULADO: 20261129826/.test(String(f[2]))));
  // Otra vez: no falla ni reescribe.
  assert.equal(m.post({ accion: 'anularRadicado', radicado: '20261129826', motivo: 'otra vez', ...m.admin }).yaAnulado, true);
});

test('backend: sin motivo, con visita hecha o con inspección no se anula', opts, () => {
  const m = mundo();
  assert.equal(m.post({ accion: 'anularRadicado', radicado: '20261128148', motivo: '', ...m.admin }).ok, false);
  const hecha = m.post({ accion: 'anularRadicado', radicado: '20261100001', motivo: 'Mal escrito', ...m.admin });
  assert.equal(hecha.ok, false);
  assert.match(hecha.error, /iniciada o completada/);
  assert.equal(m.bd._v[4][m.col('ESTADO VISITA')], 'PENDIENTE', 'no anula la pendiente del caso a medias');
  assert.match(m.post({ accion: 'anularRadicado', radicado: '20261100002', motivo: 'Mal escrito', ...m.admin }).error,
    /inspección al lugar/);
  assert.equal(m.post({ accion: 'anularRadicado', radicado: '20269999999', motivo: 'Mal escrito', ...m.admin }).ok, false);
});

test('backend: el supervisor no anula (permiso asignar)', opts, () => {
  const m = mundo();
  const r = m.post({ accion: 'anularRadicado', radicado: '20261128148', motivo: 'Mal escrito', ...m.ses('VICTOR', '1357') });
  assert.equal(r.ok, false);
  assert.equal(m.bd._v[1][m.col('ESTADO VISITA')], 'PENDIENTE');
});

test('backend: registrar otra vez un radicado anulado dice que está anulado', opts, () => {
  const m = mundo();
  m.post({ accion: 'anularRadicado', radicado: '20261129826', motivo: 'Mal escrito', ...m.admin });
  const r = m.ctx._registrarRadicadoNuevo(m.hojas.USUARIOS && { getSheetByName: (n) => m.hojas[n] },
    { radicado: '20261129826', fecha: '02/12/2026', direccion: 'CL 48 # 58A-25' }, 'DANIEL PEDRAZA', 'App');
  assert.equal(r.ok, false);
  assert.equal(r.anulado, true);
  assert.match(r.error, /fue anulado/);
});

test('cliente: las filas ANULADO no llegan a la app', () => {
  const api = fs.readFileSync(path.join(__dirname, '..', 'api.js'), 'utf8');
  const fn = /function _procesarVisitas\([^)]*\) \{[\s\S]*?\n\}/.exec(api)[0];
  assert.ok(fn.includes("'ANULADO'"));
});
