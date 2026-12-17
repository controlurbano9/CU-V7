// ═══════════════════════════════════════════════════════════════
// tests/reiterado-al-registrar.test.js — registrar un radicado en una placa
// con casos obliga a elegir «misma queja» o «caso aparte» (2026-12-17).
// La misma queja se anota como reiterado; también supervisor y radicador.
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
const { opcionesReiteradoRegistro, casosRelacionados } = require('../utils.js');

// CU_UNIFICADO: probar también la copia que se despliega (clasp-prod/Código.js).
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


const ENC = ['ATENCION PQR', 'RADICADO', 'FECHA RADICADO', 'DIRECCION INFRACCION', 'BARRIO/VEREDA',
  'ESTADO VISITA', 'VISITADOR(ES)', 'RADICADOS REITERADOS'];

function mundo() {
  const hojas = {
    USUARIOS: hoja([
      ['NOMBRE', 'HASH', 'ACTIVO', 'CARGO', 'ROL'],
      ['DANIEL PEDRAZA', sha('4826'), 'SI', 'Profesional', 'ADMIN'],
      ['MAURICIO HERRERA', sha('7391'), 'SI', 'Contratista', 'INSPECTOR'],
      ['NELSON CUERVO', sha('5062'), 'SI', 'Auxiliar', 'RADICADOR'],
      ['VICTOR', sha('1357'), 'SI', 'Inspector', 'SUPERVISOR'],
    ]),
    LOG_AUDITORIA: hoja([['FECHA', 'USUARIO', 'ACCION']]),
    'BD VISITAS': hoja([
      ENC,
      ['', '20261128148', '01/12/2026', 'CL 48 # 58A-25', 'Salento', 'PENDIENTE', '', ''],
      ['', '20261129826', '02/12/2026', 'CL 48 # 58A-25', 'Salento', 'PENDIENTE', '', ''],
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
  const reiteradosDe = (fila) => String(hojas['BD VISITAS']._v[fila - 1][7] || '');
  return { hojas, post, ses, reiteradosDe };
}

const NUEVO = { accion: 'agregarReiterado', radicadoPrincipal: '20261128148', reiterado: '20261135184',
  fechaReiterado: '05/12/2026' };

// ── Pantalla ──
test('opciones: un caso por radicado real, con la fecha y el plazo de 3 meses', () => {
  const filas = [
    { _idx: 2, RADICADO: '20261128148', 'FECHA RADICADO': '01/12/2026', 'DIRECCION INFRACCION': 'CL 48 # 58A-25' },
    { _idx: 3, RADICADO: 'OPERATIVO', 'FECHA RADICADO': '', 'DIRECCION INFRACCION': 'CL 48 # 58A-25' },
    { _idx: 4, RADICADO: '20251000001', 'FECHA RADICADO': '10/01/2025', 'DIRECCION INFRACCION': 'CL 48 # 58A-25 AP 201' },
  ];
  const casos = casosRelacionados(filas, { direccion: 'CL 48 # 58A-25', radicadoPropio: '20261135184' });
  const op = opcionesReiteradoRegistro(casos, '2026-12-05');
  const porRad = Object.fromEntries(op.map(o => [o.radicado, o]));
  assert.ok(!porRad.OPERATIVO, 'sin número no es caso: no se ofrece');
  assert.equal(porRad['20261128148'].fueraDePlazo, false);
  assert.equal(porRad['20261128148'].fechaRadicado, '01/12/2026');
  assert.equal(porRad['20251000001'].fueraDePlazo, true, 'radicado casi dos años después');
  // Sin fecha tecleada todavía no se sabe: no se descarta.
  assert.equal(opcionesReiteradoRegistro(casos, '').every(o => !o.fueraDePlazo), true);
  assert.deepEqual(opcionesReiteradoRegistro([], '2026-12-05'), []);
});

test('opciones: el límite es el mismo día tres meses después', () => {
  const casos = [{ clave: '20260901000', radicado: '20260901000',
    visitas: [{ RADICADO: '20260901000', 'FECHA RADICADO': '15/09/2026' }] }];
  assert.equal(opcionesReiteradoRegistro(casos, '2026-12-15')[0].fueraDePlazo, false);
  assert.equal(opcionesReiteradoRegistro(casos, '2026-12-16')[0].fueraDePlazo, true);
});

// ── Servidor ──
test('backend: el radicador y el supervisor lo anotan al registrar', opts, () => {
  for (const [nombre, pin] of [['NELSON CUERVO', '5062'], ['VICTOR', '1357']]) {
    const m = mundo();
    const r = m.post({ ...NUEVO, alRegistrar: true, ...m.ses(nombre, pin) });
    assert.equal(r.ok, true, nombre + ': ' + JSON.stringify(r));
    assert.match(m.reiteradosDe(2), /20261135184/, nombre);
  }
});

test('backend: sin alRegistrar sigue siendo solo del admin; quitar también', opts, () => {
  const m = mundo();
  const nel = m.ses('NELSON CUERVO', '5062');
  assert.equal(m.post({ ...NUEVO, ...nel }).ok, false);
  assert.equal(m.post({ ...NUEVO, accion: 'quitarReiterado', alRegistrar: true, ...nel }).ok, false);
  assert.equal(m.post({ ...NUEVO, accion: 'quitarReiterado', alRegistrar: true, ...m.ses('VICTOR', '1357') }).ok, false);
  // El inspector no registra: tampoco anota.
  assert.equal(m.post({ ...NUEVO, alRegistrar: true, ...m.ses('MAURICIO HERRERA', '7391') }).ok, false);
  assert.equal(m.reiteradosDe(2), '');
  // El admin, como siempre.
  assert.equal(m.post({ ...NUEVO, ...m.ses('DANIEL PEDRAZA', '4826') }).ok, true);
});

test('backend: al registrar no se anota un radicado que ya tiene fila', opts, () => {
  const m = mundo();
  const r = m.post({ ...NUEVO, reiterado: '20261129826', alRegistrar: true, ...m.ses('NELSON CUERVO', '5062') });
  assert.equal(r.ok, false);
  assert.equal(r.duplicado, true);
  assert.equal(m.reiteradosDe(2), '');
});

test('backend: fuera de plazo se rechaza también al registrar', opts, () => {
  const m = mundo();
  const r = m.post({ ...NUEVO, fechaReiterado: '05/04/2027', alRegistrar: true, ...m.ses('VICTOR', '1357') });
  assert.equal(r.ok, false);
  assert.equal(r.fueraDePlazo, true);
});
