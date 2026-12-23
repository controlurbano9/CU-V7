// ═══════════════════════════════════════════════════════════════
// tests/pdf-pqr.test.js — el PDF de la PQR (2026-11-05 · 2026-12-22)
//
// Desde el 2026-12-22 (decisión del usuario) se abre directo en Drive con su
// enlace. obtenerPdfPqr sigue en el backend para las apps sin actualizar.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RAIZ = path.join(__dirname, '..');
const BACKEND = path.join(RAIZ, '..', 'apps_script_unificado.js');
const hay = fs.existsSync(BACKEND);
const opts = { skip: hay ? false : 'apps_script_unificado.js no está en esta copia' };

function cargar(archivos) {
  const src = fs.readFileSync(BACKEND, 'utf8');
  const piezas = [
    /var PQR_PDF_MAX_BYTES\s*=[^\n]*/.exec(src),
    /function _normRadicadoFila\([^)]*\) \{[\s\S]*?\n\}/.exec(src),
    /function _formaRadicadoValida\([^)]*\) \{[\s\S]*?\n\}/.exec(src),
    /function obtenerPdfPqr\([^)]*\) \{[\s\S]*?\n\}/.exec(src),
  ];
  piezas.forEach((p, i) => assert.ok(p, 'falta la pieza ' + i + ' del backend'));
  const log = [];
  const pedidos = [];
  const ctx = {
    log, pedidos,
    Logger: { log() {} },
    Utilities: { base64Encode: b => Buffer.from(b).toString('base64') },
    registrarLog: (ss, quien, accion) => log.push(quien + ': ' + accion),
    _carpetasPdfsRadicados: () => ['carpeta'],
    _buscarPdf: (carpetas, r) => {
      pedidos.push(r);
      const a = archivos[r];
      return a ? { getSize: () => a.tam, getBlob: () => ({ getBytes: () => a.bytes }) } : null;
    },
  };
  vm.createContext(ctx);
  vm.runInContext(piezas.map(p => p[0]).join('\n'), ctx);
  return ctx;
}

const AUTH = { usuario: { nombre: 'MAURICIO HERRERA' } };

test('obtenerPdfPqr entrega el PDF por radicado y deja rastro de quién lo abrió', opts, () => {
  const c = cargar({ '20221071356': { tam: 3, bytes: [1, 2, 3] } });
  const r = c.obtenerPdfPqr({}, ' 20221071356 ', AUTH);
  assert.equal(r.ok, true);
  assert.equal(r.base64, Buffer.from([1, 2, 3]).toString('base64'));
  assert.deepEqual(c.log, ['MAURICIO HERRERA: Abrió el PDF de la PQR 20221071356']);
});

test('obtenerPdfPqr no acepta un id de archivo ni otra cosa que un radicado', opts, () => {
  const c = cargar({});
  for (const malo of ['1Gz7fi5NayAK3VjUgMFnFoOCV-mBqMdArDox90-Wjupo', '../x', '', 'OFICIO-2026-09-239']) {
    const r = c.obtenerPdfPqr({}, malo, AUTH);
    assert.equal(r.ok, false, malo);
  }
  assert.deepEqual(c.pedidos, [], 'no debe buscar en Drive');
  assert.deepEqual(c.log, []);
});

test('obtenerPdfPqr: sin PDF descargado lo dice; demasiado grande, no lo manda', opts, () => {
  const c = cargar({ '2023-004197': { tam: 20 * 1024 * 1024, bytes: [] } });
  const sin = c.obtenerPdfPqr({}, '20251143210', AUTH);
  assert.equal(sin.ok, false);
  assert.equal(sin.sinPdf, true);
  const grande = c.obtenerPdfPqr({}, '2023-004197', AUTH);
  assert.equal(grande.ok, false);
  assert.match(grande.error, /20 MB/);
  assert.deepEqual(c.log, [], 'solo se registra lo que se entregó');
});

test('el router atiende obtenerPdfPqr con la sesión', opts, () => {
  const src = fs.readFileSync(BACKEND, 'utf8');
  assert.match(src, /case 'obtenerPdfPqr':\s*\n\s*resultado = obtenerPdfPqr\(ss, datos\.radicado, auth\);/);
});

test('«Ver PQR» abre directo en Drive, sin visor propio (2026-12-22)', () => {
  const lee = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
  assert.equal(fs.existsSync(path.join(RAIZ, 'visor-pqr.jsx')), false);
  assert.match(lee('ficha-visita.jsx'), /href=\{linkPqr\} target="_blank"/);
  assert.match(lee('nueva-visita.jsx'), /href=\{d\.linkPdfRadicado\} target="_blank"/);
  assert.match(lee('audiencias.jsx'), /\['PQR', docs\.pqr\][\s\S]*href=\{d\[1\]\} target="_blank"/);
  assert.match(lee('visita-card.jsx'), /href=\{link\} target="_blank"/);
  assert.doesNotMatch(lee('api.js'), /obtenerPdfPqr|cargarPdfJs/);
});
