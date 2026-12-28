'use strict';
// Regenerar un documento (2026-12-28): el anterior se retira solo cuando el nuevo quedó
// completo y con su enlace. Con las funciones reales del servidor y un Drive de mentira.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const BACKEND = path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const hay = fs.existsSync(BACKEND);
const opts = { skip: hay ? false : 'apps_script_unificado.js no está en esta copia' };

const nada = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : nada()), apply: () => nada() });
function mundo({ llenarFalla, enlaceFalla, faltan, enlazado, compartida } = {}) {
  const archivos = [];
  let n = 0;
  const crear = (nombre, mime) => {
    const f = { id: 'f' + (++n), nombre, mime, basura: false, getId: () => f.id, getName: () => nombre, getMimeType: () => mime,
      getUrl: () => 'u/' + f.id, setTrashed: v => { f.basura = v; }, setSharing() {}, getDescription: () => '', setDescription() {} };
    archivos.push(f);
    return f;
  };
  const iter = l => { let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; };
  const vivos = () => archivos.filter(f => !f.basura);
  const carpeta = { getId: () => 'C', getFiles: () => iter(vivos()), getFilesByName: x => iter(vivos().filter(f => f.nombre === x)), createFile: b => crear(b.nombre, b.mime) };
  const MimeType = { GOOGLE_SHEETS: 'sheet', GOOGLE_DOCS: 'doc' };
  const c = { console, Logger: { log() {} }, MimeType, PropertiesService: nada(), CacheService: nada(), LockService: nada(), SpreadsheetApp: { openById: nada, flush() {} }, DocumentApp: { openById: nada },
    DriveApp: { Access: {}, Permission: {}, getFolderById: () => carpeta, getFileById: () => ({ makeCopy: x => crear(x, /^F-GGO-46/.test(x) ? 'sheet' : 'doc'), setDescription() {}, getDescription: () => '' }) },
    Utilities: { base64Decode: x => x, newBlob: (d, mime, nombre) => ({ mime, nombre }) } };
  vm.createContext(c);
  vm.runInContext(fs.readFileSync(BACKEND, 'utf8'), c);
  const llenar = () => { if (llenarFalla) throw new Error('se cortó'); };
  c._idEnlazado = () => enlazado || '';
  c._carpetaCompartida = () => !!compartida;
  const fotos = () => { llenar(); return faltan || 0; };
  Object.assign(c, { llenarCaracterizacion: llenar, insertarFotosEnDoc: fotos, llenarMarcadoresDocRF() {}, _llenarMarcadoresF43: llenar,
    _vaciarMarcadoresBloque() {}, _removerBloqueEntreMarcadores() {}, _expandirParrafoMarcador() {}, _clonarFotosEnTabla: fotos, extractDriveId: x => x,
    escribirLinkEnBD: () => (enlaceFalla ? { ok: false, error: 'x' } : { ok: true }), _escribirLinkDocxF43EnBD: () => (enlaceFalla ? { ok: false, error: 'x' } : { ok: true }),
    _tipoRealPorMagicBytes: x => x });
  return { c, crear, vivos: () => vivos().map(f => f.id) };
}
const D = { idCarpetaVisita: 'C', fila: 5, radicado: '1', fechaVisita: '01/12/2026', fecha_visita: '01/12/2026', regenerar: true, fotos: [{ fileId: 'z' }], seleccionExplicita: true };
const CASOS = {
  acta: { nombre: 'F-GGO-46_1_01-12-2026', mime: 'sheet', correr: c => c.generarActaCompleta(D) },
  'registro fotográfico': { nombre: 'RF-F-GGO-46_1_01-12-2026', mime: 'doc', correr: c => c.generarRegistroFotograficoDoc(D) },
  informe: { nombre: 'F-GGO-43_1_01-12-2026', mime: 'doc', correr: c => c.generarInformeF43Doc({}, D) },
  'orden escaneada': { nombre: 'O.pdf', mime: 'application/pdf', sinLlenar: true, correr: c => c._subirPdfAVisita({}, 'C', 5, 'application/pdf', 'O.pdf', 'LINK_ORDEN_POLICIA') },
};
const intentar = (caso, c) => { try { return caso.correr(c); } catch (e) { return { ok: false, error: e.message }; } };

Object.keys(CASOS).forEach(k => {
  const caso = CASOS[k];
  test(k + ': sale bien → queda solo el nuevo', opts, () => {
    const m = mundo(); m.crear(caso.nombre, caso.mime); m.crear(caso.nombre, caso.mime);
    assert.equal(intentar(caso, m.c).ok, true);
    assert.deepEqual(m.vivos(), ['f3']);
  });
  test(k + ': el enlace no se anotó → el anterior no se retira', opts, () => {
    const m = mundo({ enlaceFalla: true }); m.crear(caso.nombre, caso.mime);
    intentar(caso, m.c);
    assert.deepEqual(m.vivos(), ['f1', 'f2']);
  });
  if (!caso.sinLlenar) test(k + ': falla a mitad → queda el anterior y no el incompleto', opts, () => {
    const m = mundo({ llenarFalla: true }); m.crear(caso.nombre, caso.mime);
    assert.equal(intentar(caso, m.c).ok, false);
    assert.deepEqual(m.vivos(), ['f1']);
  });
});

test('en una carpeta compartida se retira la propia, no la de otro caso', opts, () => {
  const m = mundo(); m.crear('F-GGO-46_2_01-12-2026', 'sheet'); m.crear(CASOS.acta.nombre, 'sheet');
  CASOS.acta.correr(m.c);
  assert.deepEqual(m.vivos(), ['f1', 'f3']);
});

test('sin una propia, no se toca la del otro caso; la enlazada con otra fecha sí se retira', opts, () => {
  const ajena = mundo(); ajena.crear('F-GGO-43_2_01-12-2026', 'doc');
  CASOS.informe.correr(ajena.c);
  assert.deepEqual(ajena.vivos(), ['f1', 'f2']);
  const vieja = mundo({ enlazado: 'f1' }); vieja.crear('F-GGO-43_1_30-11-2026', 'doc');
  CASOS.informe.correr(vieja.c);
  assert.deepEqual(vieja.vivos(), ['f2']);
});

test('si faltaron fotos se avisa y el anterior se queda', opts, () => {
  ['informe', 'registro fotográfico'].forEach(k => {
    const m = mundo({ faltan: 2 }); m.crear(CASOS[k].nombre, 'doc');
    const r = CASOS[k].correr(m.c);
    assert.equal(r.ok, true);
    assert.match(r.aviso, /2 fotos no se pudieron.*sigue con el anterior/);
    assert.equal(r.sinEnlazar, true, 'la visita sigue enlazada al anterior');
    assert.deepEqual(m.vivos(), ['f1', 'f2']);
  });
});

test('_filaVigente: sigue a la visita por su ID; si ya no está, 0', opts, () => {
  const { c } = mundo(), H = ['RADICADO', 'ID_VISITA'];
  const real = vm.runInContext('_filaVigente', c);
  let filas = [9]; c._filasDeIdVisita = () => filas;
  assert.equal(real({}, H, 5, 'v'), 9);
  filas = []; assert.equal(real({}, H, 5, 'v'), 0);
  filas = [4, 9]; assert.equal(real({}, H, 5, 'v'), 5);
  assert.equal(real({}, ['RADICADO'], 5, 'v'), 5);
});

test('carpeta de dos visitas: solo cuenta el documento enlazado, aunque el nombre sea el mismo', opts, () => {
  Object.keys(CASOS).forEach(k => {
    const caso = CASOS[k];
    const m = mundo({ compartida: true, enlazado: 'f2' }); m.crear(caso.nombre, caso.mime); m.crear(caso.nombre, caso.mime);
    assert.equal(intentar(caso, m.c).ok, true, k);
    assert.deepEqual(m.vivos(), ['f1', 'f3'], k);
  });
  const sin = mundo({ compartida: true }); sin.crear(CASOS.acta.nombre, 'sheet');
  const r = sin.c.generarActaCompleta(Object.assign({}, D, { regenerar: false }));
  assert.ok(!r.yaExistia, 'no toma la de la otra visita');
  assert.deepEqual(sin.vivos(), ['f1', 'f2']);
  const rec = mundo({ compartida: true }); rec.crear(CASOS.acta.nombre, 'sheet');
  assert.equal(rec.c.recuperarEntregablesCarpeta({ idCarpetaVisita: 'C', fila: 5 }).linkXlsxActa, '');
});

test('sin regenerar se devuelve la que ya existe', opts, () => {
  const m = mundo(); m.crear(CASOS.acta.nombre, 'sheet');
  const r = m.c.generarActaCompleta(Object.assign({}, D, { regenerar: false }));
  assert.equal(r.yaExistia, true);
  assert.deepEqual(m.vivos(), ['f1']);
});
