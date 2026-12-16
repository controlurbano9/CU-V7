// ═══════════════════════════════════════════════════════════════
// tests/rol-radicador.test.js — rol RADICADOR (2026-12-03): solo busca casos
// y registra PQR. Lógica de pantalla (utils.js) y el cierre del backend
// (ACCIONES_RADICADOR en _requireAuth, con el doPost real y una hoja falsa).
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
const { esRadicador, registraRadicados, puedeRegistrarRadicado, universoBuscar, veTodasLasVisitas } = require('../utils.js');

const BACKEND = path.join(__dirname, '..', '..', 'apps_script_unificado.js');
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

// Mundo nuevo por prueba: USUARIOS con un admin y dos inspectores (sin pepper:
// el hash guardado es el SHA-256 del PIN, como lo manda el cliente).
function mundo() {
  const hojas = {
    USUARIOS: hoja([
      ['NOMBRE', 'HASH', 'ACTIVO', 'CARGO', 'ROL'],
      ['DANIEL PEDRAZA', sha('4826'), 'SI', 'Profesional', 'ADMIN'],
      ['MAURICIO HERRERA', sha('7391'), 'SI', 'Contratista', 'INSPECTOR'],
      ['NELSON CUERVO', sha('5062'), 'SI', 'Auxiliar', 'RADICADOR '],
    ]),
    LOG_AUDITORIA: hoja([['FECHA', 'USUARIO', 'ACCION']]),
  };
  const ss = {
    getSheetByName: (n) => hojas[n] || null,
    insertSheet: (n) => (hojas[n] = hoja([])),
  };
  const cache = new Map();
  const ctx = vm.createContext({
    SpreadsheetApp: { openById: () => ss },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (_a, t) => Array.from(crypto.createHash('sha256').update(t, 'utf8').digest())
        .map(b => (b > 127 ? b - 256 : b)),
      getUuid: () => crypto.randomUUID(),
      formatDate: (d) => d.toISOString(),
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
  return { hojas, post, ses, cache, ctx, usuarios: hojas.USUARIOS };
}


test('esRadicador y registraRadicados', () => {
  assert.equal(esRadicador('RADICADOR'), true);
  assert.equal(esRadicador(' radicador '), true);
  assert.equal(esRadicador('INSPECTOR'), false);
  assert.equal(esRadicador(''), false);
  assert.equal(veTodasLasVisitas('RADICADOR'), false, 'no ve Inicio ni la semana global');
  ['ADMIN', 'SUPERVISOR', 'RADICADOR'].forEach(r => assert.equal(registraRadicados(r), true, r));
  assert.equal(registraRadicados('INSPECTOR'), false);
});

test('el radicador registra un radicado que no está, y nunca uno que ya está', () => {
  const filas = [{ RADICADO: '20261050000' }];
  assert.equal(puedeRegistrarRadicado('20261099999', filas, 'RADICADOR'), true);
  assert.equal(puedeRegistrarRadicado('20261050000', filas, 'RADICADOR'), false);
  assert.equal(puedeRegistrarRadicado('20261099999', filas, 'INSPECTOR'), false);
});

test('el radicador ve todos los casos en Buscar; el inspector no', () => {
  const casos = [
    { estado: 'INICIADO', vis: 'MAURICIO HERRERA' },
    { estado: 'ASIGNADO', vis: 'ALEJANDRO' },
    { estado: 'PENDIENTE', vis: '' },
  ];
  assert.equal(universoBuscar(casos, 'RADICADOR', 'NELSON CUERVO').length, 3);
  assert.equal(universoBuscar(casos, 'INSPECTOR', 'NELSON CUERVO').length, 1);
});

test('backend: el radicador sigue en la lista de visitadores (va a visitas)', opts, () => {
  const m = mundo();
  const r = m.ctx.listarInspectoresActivosBackend();
  assert.ok((r.inspectores || []).some(u => u.nombre === 'NELSON CUERVO'));
});

test('backend: el radicador entra, lee la base y cambia su PIN', opts, () => {
  const m = mundo();
  const l = m.post({ accion: 'login', nombre: 'NELSON CUERVO', hash: sha('5062') });
  assert.equal(l.ok, true);
  assert.equal(String(l.rol || '').trim(), 'RADICADOR');
  const nel = m.ses('NELSON CUERVO', '5062');
  assert.notEqual(m.post({ accion: 'cambiarMiPin', hashNuevo: sha('8604'), ...nel }).error,
    'Sin permiso: tu usuario solo registra PQR.');
});

test('backend: al radicador se le niega todo lo que no está en su lista', opts, () => {
  const m = mundo();
  const nel = m.ses('NELSON CUERVO', '5062');
  ['agregar', 'actualizar', 'subirFoto', 'asignarRadicado', 'completarRegistro', 'reservarCupo',
    'agendaAudiencias', 'generarActa', 'registrarExportacion', 'agregarReiterado', 'mejorarTexto'].forEach(a => {
    const r = m.post({ accion: a, fila: 2, ...nel });
    assert.equal(r.ok, false, a);
    assert.equal(r.error, 'Sin permiso: tu usuario solo registra PQR.', a);
  });
});

test('backend: registrarRadicado pasa el control de rol para el radicador', opts, () => {
  const m = mundo();
  const r = m.post({ accion: 'registrarRadicado', radicado: '', ...m.ses('NELSON CUERVO', '5062') });
  assert.notEqual(r.error, 'Sin permiso: tu usuario solo registra PQR.');
  assert.notEqual(r.error, 'Sin permiso: Registrar radicados.');
  // Un inspector sigue sin poder registrar (permiso `radicar`).
  const i = m.post({ accion: 'registrarRadicado', radicado: '', ...m.ses('MAURICIO HERRERA', '7391') });
  assert.equal(i.error, 'Sin permiso: Registrar radicados.');
});

test('backend: agregarUsuario y cambiarRol aceptan RADICADOR', opts, () => {
  const m = mundo();
  const admin = m.ses('DANIEL PEDRAZA', '4826');
  const r = m.post({ accion: 'cambiarRol', fila: 3, rol: 'RADICADOR', nombreConocido: 'MAURICIO HERRERA', ...admin });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(String(m.usuarios._v[2][4]).trim(), 'RADICADOR');
});
