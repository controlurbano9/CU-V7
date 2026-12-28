// Permiso por visita y por archivo, y lecturas por POST (2026-12-24): se ejecuta
// el doPost/doGet real con una hoja y un Drive simulados.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const BACKEND = process.env.CU_UNIFICADO || path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const hay = fs.existsSync(BACKEND);
const opts = { skip: hay ? false : 'apps_script_unificado.js no está en esta copia' };

const RAIZ = '1OyRWvGjhju_cLW8u5PiljXTK888B4ZPv';
const VISTAS = ['ATENCION PQR', 'RADICADO', 'VISITADOR(ES)', 'LINK_DRIVE', 'LINK_PDF_ACTA', 'LINK_XLSX_ACTA'];
const id = x => (x + '_____________').slice(0, 14);

function armar(rol = 'INSPECTOR', nombre = 'ANA RUIZ') {
  const bd = [VISTAS,
    ['', '20261000001', 'ANA RUIZ / LUIS GIL', '', '', ''],
    ['', '20261000002', 'LUIS GIL', 'https://drive.google.com/drive/folders/' + id('vieja'), 'original', ''],
    ['', '20261000003', '', '', '', '']];
  const hoja = {
    getLastColumn: () => VISTAS.length, getLastRow: () => bd.length,
    getDataRange: () => ({ getValues: () => bd }),
    getRange: (f, c, nf = 1, nc = 1) => ({
      getValues: () => bd.slice(f - 1, f - 1 + nf).map(r => r.slice(c - 1, c - 1 + nc)),
      getValue: () => bd[f - 1][c - 1],
      setValue: v => { bd[f - 1][c - 1] = v; },
    }),
  };
  // Árbol de Drive: hijo → [nombre, padre].
  const arbol = {
    [RAIZ]: ['INSPECCIONES', null], [id('comuna')]: ['COMUNA 4', RAIZ], [id('visita')]: ['Visita 1', id('comuna')],
    [id('fotos')]: ['Fotos', id('visita')], [id('respaldos')]: ['Backups BD VISITAS', RAIZ],
    [id('otra')]: ['Personal', id('mio')], [id('mio')]: ['Mi unidad', null],
    [id('vieja')]: ['Visita V2', id('mio')], [id('suelto')]: ['Libro', RAIZ],
    [id('copia')]: ['BD', id('respaldos')], [id('ajeno')]: ['Contrato', id('otra')], [id('f-vieja')]: ['foto', id('vieja')],
  };
  for (let i = 0; i < 30; i++) arbol[id('foto' + i)] = ['foto', id('fotos')];
  let subidas = 0;
  const nodo = k => {
    if (!arbol[k]) throw new Error('No existe ' + k);
    return { getId: () => k, getName: () => arbol[k][0],
      getFiles: () => { const l = Object.keys(arbol).filter(x => arbol[x][1] === k); return { hasNext: () => l.length > 0, next: () => nodo(l.shift()) }; },
      getDescription: () => '', getParents: () => { subidas++; let p = arbol[k][1]; return { hasNext: () => !!p, next: () => { const n = nodo(p); p = null; return n; } }; } };
  };
  const cache = new Map();
  const g = {
    console, Logger: { log() {} },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => hoja }) },
    DriveApp: { getFileById: nodo, getFolderById: nodo },
    CacheService: { getScriptCache: () => ({ get: k => cache.get(k) || null, put: (k, v) => cache.set(k, v), remove: k => cache.delete(k) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ setMimeType: () => t }) },
  };
  const ctx = vm.createContext(g);
  vm.runInContext(fs.readFileSync(BACKEND, 'utf8'), ctx);
  const permisos = JSON.parse(vm.runInContext(`JSON.stringify(PERMISOS_POR_ROL['${rol}'] || [])`, ctx));
  g.__auth = { ok: true, usuario: { nombre, rol, permisos } };
  vm.runInContext(`_requireAuth = function () { return __auth; };
    obtenerFotoBase64 = function (i) { return { ok: true, id: i }; };
    describirFotos = function (ids) { return { ok: true, n: ids.length }; };
    geocodificar = function (p) { return { ok: true, eco: p.address }; };`, ctx);
  const post = b => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(b) } }));
  const get = p => JSON.parse(ctx.doGet({ parameter: p }));
  return { bd, post, get, subidas: () => subidas };
}

test('una lectura responde lo mismo por POST que por GET', opts, () => {
  const s = armar();
  assert.deepEqual(s.post({ accion: 'geocode', address: 'CL 50' }), { ok: true, eco: 'CL 50' });
  assert.deepEqual(s.get({ accion: 'geocode', address: 'CL 50' }), { ok: true, eco: 'CL 50' });
  assert.match(s.post({ accion: 'noExiste' }).error, /Acción no reconocida: noExiste/);
});

test('los documentos de una visita los cambia quien la diligencia o quien edita ajenas', opts, () => {
  const s = armar();
  const r = s.post({ accion: 'actualizarLinks', fila: 3, radicadoConocido: '20261000002', linkPdfActa: 'falso' });
  assert.equal(r.ok, false); assert.equal(r.noEsTuya, true); assert.match(r.error, /LUIS GIL/);
  assert.equal(s.bd[2][4], 'original');
  assert.equal(s.post({ accion: 'actualizarLinks', fila: 2, radicadoConocido: '20261000001', linkPdfActa: 'mio' }).ok, true);
  assert.equal(s.bd[1][4], 'mio');
  assert.equal(s.post({ accion: 'actualizarLinks', fila: 4, linkPdfActa: 'x' }).ok, true, 'sin diligenciador no se bloquea');
  const adm = armar('ADMIN', 'JEFE');
  assert.equal(adm.post({ accion: 'actualizarLinks', fila: 3, linkPdfActa: 'nuevo' }).ok, true);
});

test('el acompañante no cambia los documentos: solo el primero de la lista', opts, () => {
  const s = armar('INSPECTOR', 'LUIS GIL');
  assert.equal(s.post({ accion: 'actualizarLinks', fila: 2, linkPdfActa: 'x' }).noEsTuya, true);
});

test('solo se entregan archivos de las visitas', opts, () => {
  const s = armar();
  const foto = f => s.post({ accion: 'obtenerFotoBase64', fileId: f }).ok;
  assert.equal(foto(id('foto1')), true);
  assert.equal(foto(id('f-vieja')), true, 'visita vieja de otra raíz, por LINK_DRIVE');
  ['ajeno', 'copia', 'suelto', 'noexiste'].forEach(x => assert.equal(foto(id(x)), false, x));
  assert.equal(foto(''), false);
  assert.equal(s.get({ accion: 'obtenerFotoBase64', fileId: id('ajeno') }).ok, false, 'tampoco por GET');
  assert.equal(s.post({ accion: 'listarFotosActa', idCarpeta: id('respaldos') }).error, 'Ese archivo no es de una visita.');
  assert.equal(s.post({ accion: 'listarFotosActa', idCarpeta: RAIZ }).error, 'Ese archivo no es de una visita.');
  assert.equal(s.post({ accion: 'describirFotos', ids: [id('foto1'), id('ajeno')] }).ok, false);
  assert.equal(s.post({ accion: 'describirFotos', ids: [id('foto1'), id('foto2')] }).n, 2);
});

test('30 fotos de una carpeta suben el árbol una sola vez', opts, () => {
  const s = armar();
  for (let i = 0; i < 30; i++) assert.equal(s.post({ accion: 'obtenerFotoBase64', fileId: id('foto' + i) }).ok, true);
  assert.equal(s.subidas(), 33); // una por foto + 3 carpetas la primera vez
});
