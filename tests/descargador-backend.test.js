// ═══════════════════════════════════════════════════════════════
// tests/descargador-backend.test.js — el descargador de PQR entrega los PDF
// al servidor con su clave ([SEC:Descargador], 2026-12-22).
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const BACKEND = path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const opts = { skip: fs.existsSync(BACKEND) ? false : 'apps_script_unificado.js no está en esta copia' };
const CLAVE = 'k'.repeat(40);

// Apps Script de mentira: hoja, dos carpetas, caché y propiedades.
function montar(op) {
  op = op || {};
  const src = fs.readFileSync(BACKEND, 'utf8');
  const fn = n => { const m = new RegExp('function ' + n + '\\([^)]*\\) \\{[\\s\\S]*?\\n\\}').exec(src); assert.ok(m, n); return m[0]; };
  const seccion = src.slice(src.indexOf('// [INI:Descargador]'), src.indexOf('// [FIN:Descargador]'));
  assert.ok(seccion.length > 500, 'falta la sección');
  const log = [], cache = {};
  let n = 0;
  const archivo = (nombre, cont) => ({ id: 'f' + (++n), nombre, cont, abierto: false,
    getId() { return this.id; }, getName() { return this.nombre; }, setContent(t) { this.cont = t; },
    getBlob() { return { getDataAsString: () => this.cont }; },
    setSharing(a, p) { if (ctx.fallaCompartir) { ctx.fallaCompartir = false; throw new Error('Drive ocupado'); } this.abierto = a + '/' + p; } });
  const carpeta = (nombre, archivos) => ({ nombre, archivos, getId: () => nombre, getName: () => nombre,
    getFilesByName(x) { const l = ctx.indiceAtrasado ? [] : archivos.filter(a => a.nombre === x); return { hasNext: () => l.length > 0, next: () => l.shift() }; },
    createFile(a, b) { const f = typeof a === 'string' ? archivo(a, b) : archivo(a.nombre, a.bytes); archivos.push(f); return f; } });
  const carpetas = [carpeta('RADICADOS DESCARGADOS', [archivo('20251000001.pdf')]), carpeta('RADICADOS PQRS', [])];
  const ctx = {
    log, carpetas, HOJA_BD: 'BD VISITAS', Logger: { log() {} }, fallaCompartir: false, indiceAtrasado: false,
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => k === 'DESCARGADOR_CLAVE' ? ('clave' in op ? op.clave : CLAVE) : '' }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => !op.ocupado, releaseLock() {} }) },
    DriveApp: { Access: { ANYONE_WITH_LINK: 'ENLACE' }, Permission: { VIEW: 'VER' },
      getFileById: id => carpetas.flatMap(c => c.archivos).find(a => a.id === id) },
    Drive: { Files: { list: p => ({ files: carpetas.find(c => p.q.includes("'" + c.nombre + "'")).archivos.filter(a => /\.pdf$/.test(a.nombre)).map(a => ({ name: a.nombre })) }) } },
    Utilities: { base64Decode: t => [...Buffer.from(t, 'base64')].map(b => b > 127 ? b - 256 : b),
      newBlob: (bytes, tipo, nombre) => ({ bytes, nombre }), formatDate: () => '22/12/2026 08:00' },
    registrarLog: (ss, quien, que) => log.push(quien + ': ' + que),
    _carpetasPdfsRadicados: () => carpetas,
    _buscarPdf: (cs, r) => { for (const c of cs) { const it = c.getFilesByName(r + '.pdf'); if (it.hasNext()) return it.next(); } return null; },
    ss: { getSheetByName: () => ({ getDataRange: () => ({ getDisplayValues: () => [
      ['ATENCION PQR', 'RADICADO', 'DENUNCIANTE/REMITENTE', 'RADICADOS REITERADOS'],
      ['12', '20261000002', 'Ana Pérez', '20261000003'], ['', '', '', ''], ['5', '20251000001', 'Luis', '']] }) }) },
  };
  vm.createContext(ctx);
  vm.runInContext([fn('_claveDePropiedades'), fn('_colIndex'), fn('_normRadicadoFila'), fn('_formaRadicadoValida'), seccion].join('\n'), ctx);
  ctx.pedir = d => JSON.parse(JSON.stringify(ctx._atenderDescargador(ctx.ss, Object.assign({ clave: CLAVE }, d))));
  return ctx;
}
module.exports = { montar, CLAVE };
const PDF = Buffer.from('%PDF-1.7 prueba').toString('base64');

test('sin la clave correcta no entra nadie, tampoco si falta la propiedad o es corta', opts, () => {
  const c = montar();
  for (const clave of ['', undefined, 'k'.repeat(39), 'k'.repeat(39) + 'x', null]) {
    assert.equal(c.pedir({ accion: 'descargadorPendientes', clave }).claveMala, true);
  }
  assert.equal(montar({ clave: '' }).pedir({ accion: 'descargadorPendientes', clave: '' }).ok, false);
  assert.equal(montar({ clave: 'corta' }).pedir({ accion: 'descargadorPendientes', clave: 'corta' }).ok, false);
});

test('pendientes: solo tres columnas, sin datos del denunciante, y los PDF que ya están', opts, () => {
  const r = montar().pedir({ accion: 'descargadorPendientes' });
  assert.deepEqual(r.encabezados, ['RADICADO', 'ATENCION PQR', 'RADICADOS REITERADOS']);
  assert.deepEqual(r.filas, [['20261000002', '12', '20261000003'], ['20251000001', '5', '']]);
  assert.deepEqual(r.pdfs, ['20251000001.pdf']);
  assert.deepEqual(r.noEncontrados, {});
  assert.doesNotMatch(JSON.stringify(r), /Ana|Luis/);
});

test('guardar: queda en RADICADOS PQRS, abierto con el enlace, y repetir no duplica', opts, () => {
  const c = montar();
  assert.deepEqual(c.pedir({ accion: 'descargadorGuardarPdf', radicado: '20261000002', base64: PDF }), { ok: true, radicado: '20261000002' });
  const a = c.carpetas[1].archivos;
  assert.equal(a[0].nombre, '20261000002.pdf');
  assert.equal(a[0].abierto, 'ENLACE/VER');
  c.indiceAtrasado = true; // Drive aún no lo muestra al buscar por nombre
  assert.equal(c.pedir({ accion: 'descargadorGuardarPdf', radicado: '20261000002', base64: PDF }).yaExistia, true);
  assert.equal(a.length, 1);
  assert.deepEqual(c.log, ['DESCARGADOR: PDF de la PQR 20261000002 descargado']);
});

test('guardar: si se corta antes de abrirlo, el reintento lo abre', opts, () => {
  const c = montar();
  c.fallaCompartir = true;
  assert.equal(c.pedir({ accion: 'descargadorGuardarPdf', radicado: '20261000002', base64: PDF }).ok, false);
  assert.equal(c.pedir({ accion: 'descargadorGuardarPdf', radicado: '20261000002', base64: PDF }).ok, true);
  assert.equal(c.carpetas[1].archivos.length, 1);
  assert.equal(c.carpetas[1].archivos[0].abierto, 'ENLACE/VER');
});

test('guardar: rechaza lo que no es un PDF o no tiene forma de radicado', opts, () => {
  const c = montar();
  assert.match(c.pedir({ accion: 'descargadorGuardarPdf', radicado: '20261000002', base64: Buffer.from('<html>').toString('base64') }).error, /no es un PDF/);
  assert.equal(c.pedir({ accion: 'descargadorGuardarPdf', radicado: '../x', base64: PDF }).ok, false);
  assert.equal(c.carpetas[1].archivos.length, 0);
  assert.equal(montar({ ocupado: true }).pedir({ accion: 'descargadorGuardarPdf', radicado: '20261000002', base64: PDF }).ocupado, true);
});

test('no encontrados: se guarda, se reemplaza y vuelve en pendientes', opts, () => {
  const c = montar();
  c.pedir({ accion: 'descargadorNoEncontrados', noEncontrados: { '20261000003': '2026-12-22T06:00:00', basura: 'x' } });
  assert.deepEqual(c.pedir({ accion: 'descargadorPendientes' }).noEncontrados, { '20261000003': '2026-12-22T06:00:00' });
  c.pedir({ accion: 'descargadorNoEncontrados', noEncontrados: {} });
  assert.deepEqual(c.pedir({ accion: 'descargadorPendientes' }).noEncontrados, {});
  assert.equal(c.carpetas[1].archivos.length, 1);
});

test('doPost atiende al descargador antes de pedir sesión, y solo sus acciones', opts, () => {
  const src = fs.readFileSync(BACKEND, 'utf8');
  const post = src.slice(src.indexOf('function doPost(e)'));
  assert.ok(post.indexOf('ACCIONES_DESCARGADOR[datos.accion]') < post.indexOf('_requireAuth(ss, datos)'));
  const c = montar();
  assert.deepEqual(Object.keys(c.ACCIONES_DESCARGADOR), ['descargadorPendientes', 'descargadorGuardarPdf', 'descargadorNoEncontrados']);
});
