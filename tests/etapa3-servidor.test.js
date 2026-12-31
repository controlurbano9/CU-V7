'use strict';
// Etapa 3 (2026-12-28): la audiencia vigente en cada visita, enlaces que se pueden editar, una carpeta
// por visita, permisos por visita y archivo. El doPost/doGet real con una hoja y un Drive de mentira.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const BACKEND = process.env.CU_UNIFICADO || path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const hay = fs.existsSync(BACKEND);
const opts = { skip: hay && fs.readFileSync(BACKEND, 'utf8').includes('_rechazoVisitaAjena') ? false : 'backend sin la etapa 3 en esta copia' };

const RAIZ = '1OyRWvGjhju_cLW8u5PiljXTK888B4ZPv';
const HV = ['ATENCION PQR', 'NOMBRE PERSONA ATIENDE', 'ID PERSONA ATIENDE', 'CITADO', 'RADICADO', 'DIRECCION INFRACCION', 'ESTADO VISITA', 'VISITADOR(ES)', 'RADICADOS REITERADOS', 'N° ORDEN DE POLICIA',
  'FECHA CITACION', 'LINK_DRIVE', 'LINK_XLSX_ACTA', 'LINK_REGISTRO_FOTOS', 'LINK_SOLICITUD_VIGILANCIA', 'LINK_PDF_ACTA', 'ID_VISITA', 'EXPEDIENTE'];
const HA = ['ID_CUPO', 'FECHA', 'DIA', 'HORA', 'SUSTANCIADOR', 'ESTADO', 'RADICADO', 'ORDEN_POLICIA', 'ID_VISITA', 'DIRECCION', 'EXPEDIENTE', 'CITADO', 'DOCUMENTO_CITADO'];
const HP = ['ID', 'TIPO', 'CARPETA', 'RADICADO', 'DIRECCION_OBRA'];
const R = n => '2026100000' + n;
const fila = o => HV.map(h => o[h] || '');
const cupo = o => HA.map(h => o[h] || '');
const link = x => 'https://drive.google.com/drive/folders/' + x;
const idDe = l => String(l).split('/').pop();

function hoja(v, cuenta) {
  return {
    v, getLastColumn: () => v[0].length, getLastRow: () => v.length, appendRow: r => v.push(r),
    getDataRange: () => ({ getValues: () => { if (cuenta) cuenta.n++; if (cuenta && cuenta.falla) throw new Error('sin AUDIENCIAS'); return v.map(r => r.slice()); } }),
    getRange: (f, c, nf = 1, nc = 1) => ({
      getValues: () => v.slice(f - 1, f - 1 + nf).map(r => r.slice(c - 1, c - 1 + nc)),
      getDisplayValues: () => v.slice(f - 1, f - 1 + nf).map(r => r.slice(c - 1, c - 1 + nc).map(String)),
      getDisplayValue: () => String((v[f - 1] || [])[c - 1] || ''),
      getValue: () => (v[f - 1] || [])[c - 1], setValue: x => { v[f - 1][c - 1] = x; },
      setValues(m) { m.forEach((r, i) => r.forEach((x, j) => { (v[f - 1 + i] = v[f - 1 + i] || [])[c - 1 + j] = x; })); return this; },
      setNumberFormat() { return this; }, setFontWeight() { return this; },
      createTextFinder: t => ({ matchEntireCell: () => ({ findAll: () => v.slice(f - 1, f - 1 + nf).map((r, i) => [r[c - 1], f + i]).filter(x => x[0] === t).map(x => ({ getRow: () => x[1] })) }) }),
    }),
  };
}

function armar({ visitas = [], cupos = [], procesos = null, hoy = '2027-01-04T15:00:00Z' } = {}) {
  const cuenta = { n: 0, falla: false };
  const bd = [HV].concat(visitas.map(fila)), aud = [HA].concat(cupos.map(cupo));
  const hojas = { 'BD VISITAS': hoja(bd), AUDIENCIAS: hoja(aud, cuenta), LOG_AUDITORIA: hoja([['FECHA', 'USUARIO', 'ACCION']]) };
  if (procesos) hojas.PROCESOS = hoja([HP].concat(procesos.map(p => ['p'].concat(p))));
  const ss = { getSheetByName: n => hojas[n] || null };
  Object.values(hojas).forEach(h => { h.getParent = () => ss; });
  // Drive
  const nodos = {}; let n = 0;
  const iter = l => { let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; };
  const hijos = (p, carpeta) => Object.values(nodos).filter(x => x.padre === p && x.carpeta === carpeta && !x.basura);
  const nodo = (id, nombre, padre, carpeta) => {
    const x = { id, nombre, padre, carpeta, desc: '', basura: false,
      getId: () => id, getName: () => nombre, getParents: () => iter(x.padre ? [nodos[x.padre]] : []), isTrashed: () => x.basura,
      getDescription: () => x.desc, setDescription: d => { x.desc = d; }, setSharing() {}, getMimeType: () => 'x',
      getFiles: () => iter(hijos(id, false)), getFolders: () => iter(hijos(id, true)), getFoldersByName: q => iter(hijos(id, true).filter(c => c.nombre === q)),
      createFolder: q => nodo('carpeta-nueva-' + (++n), q, id, true) };
    return (nodos[id] = x);
  };
  const traer = id => { if (!nodos[id]) throw new Error('No existe ' + id); return nodos[id]; };
  nodo(RAIZ, 'INSPECCIONES', null, true);
  const cache = new Map();
  const g = {
    console, Logger: { log() {} }, MimeType: { GOOGLE_SHEETS: 'sheet', GOOGLE_DOCS: 'doc' }, __hoy: hoy,
    SpreadsheetApp: { openById: () => ss, flush() {} },
    DriveApp: { Access: {}, Permission: {}, getFileById: traer, getFolderById: traer },
    CacheService: { getScriptCache: () => ({ get: k => cache.get(k) || null, put: (k, v) => cache.set(k, v), remove: k => cache.delete(k) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ setMimeType: () => t }) },
    Utilities: { DigestAlgorithm: {}, Charset: {}, base64Encode: b => Buffer.from(b).toString('base64'), computeDigest: (a, t) => [...crypto.createHash('md5').update(t).digest()],
      formatDate: (d, z, f) => { const p = d.toISOString().slice(0, 10).split('-'); return f.startsWith('yyyy-MM-dd') ? p.join('-') : p.reverse().join('/'); } },
  };
  const ctx = vm.createContext(g);
  vm.runInContext('Date = class extends Date { constructor(...a) { if (a.length) super(...a); else super(__hoy); } };', ctx);
  vm.runInContext(fs.readFileSync(BACKEND, 'utf8'), ctx);
  const hechas = [];
  g.__hecho = a => { hechas.push(a); return { ok: true }; };
  vm.runInContext(`_requireAuth = function () { return __auth; };
    ['subirFotoADrive','subirOrdenPoliciaADrive','subirInformeF43','leerBorradorInforme','guardarBorradorInforme','guardarImagenLocalizacion','generarInformeF43Doc',
     'generarActaCompleta','generarRegistroFotograficoDoc','recuperarEntregablesCarpeta','obtenerPdfsSolicitud','subirSolicitudUnificada','describirFotoDesdeId','describirFotos','obtenerIdCarpetaFotos']
     .forEach(function (n) { this[n] = function () { return __hecho(n); }; }, this);`, ctx);
  const como = (nombre, rol = 'INSPECTOR', mas = []) => {
    g.__auth = { ok: true, usuario: { nombre, rol, permisos: JSON.parse(vm.runInContext(`JSON.stringify(PERMISOS_POR_ROL['${rol}'] || [])`, ctx)).concat(mas) } };
  };
  como('ANA RUIZ');
  const post = b => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(b) } }));
  const get = p => JSON.parse(ctx.doGet({ parameter: p }));
  const leer = (mas = {}) => post(Object.assign({ accion: 'leerHoja', hoja: 'BD VISITAS', compacto: '1' }, mas));
  const col = (r, c) => r.values.slice(1).map(f => f[r.values[0].indexOf(c)]);
  return { ctx, bd, aud, cuenta, cache, nodo, nodos, hechas, como, post, get, leer, col, citas: () => col(leer(), 'CITA_VIGENTE'), log: hojas.LOG_AUDITORIA.v };
}
const RES = o => Object.assign({ ESTADO: 'RESERVADO', FECHA: '20/01/2027', HORA: '9:00AM' }, o);
const V = o => Object.assign({ 'ESTADO VISITA': 'INICIADO', 'VISITADOR(ES)': 'ANA RUIZ', 'DIRECCION INFRACCION': 'CL 50 # 40-10' }, o);

// ── 1. La audiencia vigente ──
test('la cita sale en su visita: por radicado, por orden, por reiterado y por ID', opts, () => {
  const s = armar({
    visitas: [V({ RADICADO: R(1), 'FECHA CITACION': '01/12/2026 · 9:00 AM' }), V({ RADICADO: R(2), 'N° ORDEN DE POLICIA': '2026-09-015' }),
      V({ RADICADO: R(3), 'RADICADOS REITERADOS': R(4) }), V({ RADICADO: R(5), ID_VISITA: 'v5' }), V({ RADICADO: R(6) })],
    cupos: [RES({ RADICADO: R(1) }), RES({ ORDEN_POLICIA: '2026-9-15', HORA: '2:00PM' }), RES({ RADICADO: R(4), FECHA: '21/01/2027' }), RES({ ID_VISITA: 'v5', FECHA: '22/01/2027' })],
  });
  assert.deepEqual(s.citas(), ['20/01/2027 · 9:00 AM', '20/01/2027 · 2:00 PM', '21/01/2027 · 9:00 AM', '22/01/2027 · 9:00 AM', '']);
  assert.equal(s.bd[1][HV.indexOf('FECHA CITACION')], '01/12/2026 · 9:00 AM', 'lo escrito en la visita no cambia');
  assert.equal(s.bd[0].includes('CITA_VIGENTE'), false, 'no es una columna de la hoja');
});

test('solo reservas de hoy en adelante, y la más próxima', opts, () => {
  const s = armar({ visitas: [V({ RADICADO: R(1) }), V({ RADICADO: R(2) }), V({ RADICADO: R(3) })],
    cupos: [RES({ RADICADO: R(1), FECHA: '03/01/2027' }), RES({ RADICADO: R(1), ESTADO: 'LIBRE' }), RES({ RADICADO: R(2), FECHA: '04/01/2027' }),
      RES({ RADICADO: R(3), FECHA: '02/02/2027' }), RES({ RADICADO: R(3), FECHA: '05/01/2027', HORA: '2:00PM' }), RES({ RADICADO: R(3), FECHA: '05/01/2027' })] });
  assert.deepEqual(s.citas(), ['', '04/01/2027 · 9:00 AM', '05/01/2027 · 9:00 AM']);
});

test('un radicado con dos direcciones: cada cita en la suya; si no se sabe de cuál es, en ninguna', opts, () => {
  const dos = [V({ RADICADO: R(1), ID_VISITA: 'a' }), V({ RADICADO: R(1), 'DIRECCION INFRACCION': 'CR 60 # 30-20', ID_VISITA: 'b' })];
  assert.deepEqual(armar({ visitas: dos, cupos: [RES({ RADICADO: R(1), DIRECCION: 'Carrera 60 N° 30 - 20' })] }).citas(), ['', '20/01/2027 · 9:00 AM']);
  assert.deepEqual(armar({ visitas: dos, cupos: [RES({ RADICADO: R(1) })] }).citas(), ['', '']);
  assert.deepEqual(armar({ visitas: dos, cupos: [RES({ RADICADO: R(1), ID_VISITA: 'a' })] }).citas(), ['20/01/2027 · 9:00 AM', '']);
  const rural = [V({ RADICADO: R(1) }), V({ RADICADO: R(1), 'DIRECCION INFRACCION': 'VEREDA HATO VIEJO' })];
  assert.deepEqual(armar({ visitas: rural, cupos: [RES({ RADICADO: R(1), DIRECCION: 'CL 50 # 40-10' })] }).citas(), ['20/01/2027 · 9:00 AM', '']);
});

test('una anulada no cuenta como otra dirección, y una cita de otro radicado no se cuela por el ID', opts, () => {
  const s = armar({ visitas: [V({ RADICADO: R(1) }), V({ RADICADO: R(1), 'DIRECCION INFRACCION': 'CR 60 # 30-20', 'ESTADO VISITA': 'ANULADO' }), V({ RADICADO: R(2), ID_VISITA: 'x' })],
    cupos: [RES({ RADICADO: R(1) }), RES({ RADICADO: R(7), ID_VISITA: 'x' })] });
  assert.deepEqual(s.citas(), ['20/01/2027 · 9:00 AM', '']);
});

test('reprogramar solo en Audiencias cambia la firma; sin cambios responde sinCambios sin leer otra vez', opts, () => {
  const s = armar({ visitas: [V({ RADICADO: R(1) })], cupos: [RES({ RADICADO: R(1) })] });
  const a = s.leer();
  assert.deepEqual(a.filas, [2]);
  assert.equal(s.leer({ firma: a.firma }).sinCambios, true);
  assert.equal(s.cuenta.n, 1, 'una lectura de AUDIENCIAS para las dos');
  s.aud[1][HA.indexOf('FECHA')] = '27/01/2027';
  vm.runInContext('_invalidarAgendaAudiencias()', s.ctx);
  const b = s.leer({ firma: a.firma });
  assert.ok(!b.sinCambios);
  assert.deepEqual(s.col(b, 'CITA_VIGENTE'), ['27/01/2027 · 9:00 AM']);
});

test('si AUDIENCIAS no se puede leer, las visitas salen y se dice «sin verificar»', opts, () => {
  const s = armar({ visitas: [V({ RADICADO: R(1) })], cupos: [RES({ RADICADO: R(1) })] });
  s.cuenta.falla = true;
  assert.deepEqual(s.citas(), ['SIN VERIFICAR']);
});

test('las filas omitidas no corren la cita de lugar', opts, () => {
  const s = armar({ visitas: [V({ RADICADO: R(3), 'ESTADO VISITA': 'REITERADO' }), V({ RADICADO: R(1) }), V({ RADICADO: '' }), V({ RADICADO: R(2) })], cupos: [RES({ RADICADO: R(2) })] });
  assert.deepEqual(s.citas(), ['', '20/01/2027 · 9:00 AM']);
});

// ── 2. Enlaces ──
test('iniciada: el enlace editable solo a quien participa, ve todo o puede completar', opts, () => {
  const e = { RADICADO: R(1), 'VISITADOR(ES)': 'LUIS GIL / ANA RUIZ', LINK_XLSX_ACTA: 'acta', LINK_DRIVE: link('x'), LINK_REGISTRO_FOTOS: 'rf', LINK_SOLICITUD_VIGILANCIA: 'of', LINK_PDF_ACTA: 'pdf' };
  const s = armar({ visitas: [V(e), V(Object.assign({}, e, { 'ESTADO VISITA': 'COMPLETADO' }))] });
  const ve = c => s.col(s.leer(), c);
  assert.deepEqual(ve('LINK_XLSX_ACTA'), ['acta', 'acta'], 'acompañante');
  s.como('EVA PAZ');
  ['LINK_XLSX_ACTA', 'LINK_REGISTRO_FOTOS', 'LINK_SOLICITUD_VIGILANCIA'].forEach(c => assert.equal(ve(c)[0], '', c));
  assert.equal(ve('LINK_DRIVE')[0], '');
  assert.deepEqual(ve('LINK_PDF_ACTA'), ['pdf', 'pdf']);
  assert.equal(ve('LINK_XLSX_ACTA')[1], 'acta', 'completada ya es de solo lectura');
  s.como('NELSON', 'RADICADOR'); assert.equal(ve('LINK_XLSX_ACTA')[0], '');
  s.como('EVA PAZ', 'INSPECTOR', ['completar']); assert.equal(ve('LINK_XLSX_ACTA')[0], 'acta');
  s.como('JEFE', 'SUPERVISOR'); assert.equal(ve('LINK_XLSX_ACTA')[0], 'acta');
});

// ── 3. Carpeta por visita ──
const pedir = (s, mas) => s.post(Object.assign({ accion: 'crearCarpeta', comuna: '4', direccion: 'CL 50 # 40-10', fecha: '04-01-2027', nvisita: 1 }, mas));
test('dos visitas nuevas con la misma dirección, fecha y número no comparten carpeta; el reintento sí la repite', opts, () => {
  const s = armar();
  const a = pedir(s, { clientId: 'eph_aaa_111' }), b = pedir(s, { clientId: 'eph_bbb_222' });
  assert.notEqual(a.idCarpeta, b.idCarpeta);
  assert.equal(s.nodos[b.idCarpeta].nombre, 'Visita 1_04-01-2027 (2)');
  assert.equal(pedir(s, { clientId: 'eph_aaa_111' }).idCarpeta, a.idCarpeta);
  assert.equal(pedir(s, { clientId: 'eph_bbb_222' }).idCarpeta, b.idCarpeta);
  const v = pedir(s, {}).idCarpeta;
  assert.ok(v !== a.idCarpeta && v !== b.idCarpeta, 'una app vieja no recibe la reservada para otra visita');
  assert.equal(pedir(s, {}).idCarpeta, v, 'y su reintento repite la suya');
});
test('la visita que ya tiene carpeta sigue con esa; la vieja de otra visita no se toma; la vieja sin dueño sí', opts, () => {
  const s = armar({ visitas: [V({ RADICADO: R(1), ID_VISITA: 'visita-1' }), V({ RADICADO: R(2), ID_VISITA: 'visita-2' })] });
  const vieja = pedir(s, {}).idCarpeta;                       // sin marca, como las de antes
  s.bd[1][HV.indexOf('LINK_DRIVE')] = link(vieja);
  assert.equal(pedir(s, { idVisita: 'visita-1', direccion: 'otra' }).idCarpeta, vieja);
  const dos = pedir(s, { idVisita: 'visita-2' }).idCarpeta;
  assert.notEqual(dos, vieja);
  assert.equal(pedir(s, { idVisita: 'visita-2' }).idCarpeta, dos);
  const t = armar({ visitas: [V({ RADICADO: R(1), ID_VISITA: 'visita-1' })] });
  const suelta = pedir(t, {}).idCarpeta;
  assert.equal(pedir(t, { idVisita: 'visita-1' }).idCarpeta, suelta);
  s.como('EVA PAZ'); assert.equal(pedir(s, { idVisita: 'visita-1' }).noEsTuya, true, 'no entrega la carpeta de una iniciada ajena');
});
test('un guardado no borra la carpeta ni toma la de otra visita', opts, () => {
  const s = armar({ visitas: [V({ RADICADO: R(1), LINK_DRIVE: link('AAAAAAAAAAAA') }), V({ RADICADO: R(2) })] });
  const cuidar = (v, f) => { const x = fila(V({ LINK_DRIVE: v })).slice(1); s.ctx._cuidarLinkDrive(s.ctx.SpreadsheetApp.openById().getSheetByName('BD VISITAS'), HV, x, f); return x[HV.indexOf('LINK_DRIVE') - 1]; };
  assert.equal(cuidar('', 2), link('AAAAAAAAAAAA'));
  assert.equal(cuidar(link('AAAAAAAAAAAA'), 2), link('AAAAAAAAAAAA'));
  assert.equal(cuidar(link('AAAAAAAAAAAA'), 3), '');
  assert.equal(cuidar(link('AAAAAAAAAAAA'), 0), '');
  assert.equal(cuidar(link('BBBBBBBBBBBB'), 3), link('BBBBBBBBBBBB'));
  assert.equal(cuidar(link('BBBBBBBBBBBB'), 2), link('BBBBBBBBBBBB'), 'la suya sí se puede cambiar');
});

// ── 4. Permisos ──
function conCarpetas(estado = 'INICIADO', quienes = 'LUIS GIL / ANA RUIZ') {
  const s = armar({ visitas: [V({ RADICADO: R(1), ID_VISITA: 'visita-1', 'ESTADO VISITA': estado, 'VISITADOR(ES)': quienes, LINK_DRIVE: link('carpeta-visita-1') }),
    V({ RADICADO: R(2), ID_VISITA: 'visita-2', LINK_DRIVE: link('carpeta-visita-2') })] });
  [1, 2].forEach(i => { s.nodo('carpeta-visita-' + i, 'Visita 1', RAIZ, true); s.nodo('carpeta-fotos-' + i, 'Fotos', 'carpeta-visita-' + i, true); s.nodo('foto-de-visita-' + i, 'f', 'carpeta-fotos-' + i, false); });
  return s;
}
const ID = { fila: 2, radicadoConocido: R(1), idVisita: 'visita-1' };
const PEDIDOS = {
  subirFoto: { idCarpeta: 'carpeta-fotos-1' }, subirOrdenPolicia: { ...ID, idCarpeta: 'carpeta-visita-1' }, subirInformeF43: { ...ID, idCarpeta: 'carpeta-visita-1' },
  guardarImagenLocalizacion: { idCarpeta: 'carpeta-visita-1' }, leerBorradorInforme: { idVisita: 'visita-1' }, guardarBorradorInforme: { idVisita: 'visita-1' },
  generarInformeF43Doc: { ...ID, idCarpetaVisita: 'carpeta-visita-1', fotos: [{ fileId: 'foto-de-visita-1' }] }, generarActa: { ...ID, idCarpetaVisita: 'carpeta-visita-1' },
  generarRegistroFotos: { ...ID, idCarpetaVisita: 'carpeta-visita-1', fotos: [{ fileId: 'foto-de-visita-1' }] }, recuperarEntregables: { ...ID, idCarpetaVisita: 'carpeta-visita-1' },
  obtenerPdfsSolicitud: ID, subirSolicitudUnificada: { ...ID, idCarpetaVisita: 'carpeta-visita-1' }, describirFotoDesdeId: { fileId: 'foto-de-visita-1' },
  describirFotos: { ids: ['foto-de-visita-1'] }, obtenerIdFotos: { idCarpeta: 'carpeta-visita-1' },
};
test('iniciada: cada acción solo la hace el diligenciador o quien edita ajenas', opts, () => {
  const s = conCarpetas();
  Object.keys(PEDIDOS).forEach(accion => {
    const p = Object.assign({ accion }, PEDIDOS[accion]);
    s.como('LUIS GIL'); assert.equal(s.post(p).ok, true, accion + ' diligenciador');
    s.como('ANA RUIZ'); const r = s.post(p); assert.equal(r.noEsTuya, true, accion + ' acompañante'); assert.match(r.error, /LUIS GIL/);
    s.como('EVA PAZ'); assert.equal(s.post(p).noEsTuya, true, accion + ' ajeno');
    s.como('JEFE', 'ADMIN'); assert.equal(s.post(p).ok, true, accion + ' admin');
  });
  assert.equal(s.hechas.length, 2 * Object.keys(PEDIDOS).length, 'lo rechazado no llegó a ejecutarse');
  assert.ok(s.log.some(f => /subirFoto BLOQUEADO/.test(f[2])));
});
test('sin iniciar, también el co-asignado; sin asignado no se bloquea; completada, el diligenciador', opts, () => {
  const p = { accion: 'subirFoto', idCarpeta: 'carpeta-fotos-1' };
  const a = conCarpetas('ASIGNADO'); assert.equal(a.post(p).ok, true); a.como('EVA PAZ'); assert.match(a.post(p).error, /asignada a LUIS GIL/);
  const b = conCarpetas('INICIADO', ''); assert.equal(b.post(p).ok, true);
  const c = conCarpetas('COMPLETADO'); assert.equal(c.post(p).noEsTuya, true); c.como('LUIS GIL'); assert.equal(c.post(p).ok, true);
});
test('el permiso propio de la acción vale; ver todo no deja escribir', opts, () => {
  const s = conCarpetas();
  s.como('EVA PAZ', 'INSPECTOR', ['completar']);
  assert.equal(s.post({ accion: 'subirSolicitudUnificada', ...PEDIDOS.subirSolicitudUnificada }).ok, true);
  assert.equal(s.post({ accion: 'subirFoto', ...PEDIDOS.subirFoto }).noEsTuya, true);
  s.como('SUP', 'SUPERVISOR');
  assert.equal(s.post({ accion: 'leerBorradorInforme', idVisita: 'visita-1' }).ok, true);
  assert.equal(s.post({ accion: 'guardarBorradorInforme', idVisita: 'visita-1' }).noEsTuya, true);
});
test('la carpeta y las fotos tienen que ser de esa visita, también para el administrador', opts, () => {
  const s = conCarpetas(); s.como('JEFE', 'ADMIN');
  const cruzada = { ...ID, idCarpetaVisita: 'carpeta-visita-2' };
  assert.equal(s.post({ accion: 'generarActa', ...cruzada }).carpetaAjena, true);
  assert.equal(s.post({ accion: 'generarRegistroFotos', ...PEDIDOS.generarRegistroFotos, fotos: [{ fileId: 'foto-de-visita-1' }, { fileId: 'foto-de-visita-2' }] }).carpetaAjena, true);
  assert.equal(s.post({ accion: 'actualizarLinks', ...ID, linkPdfActa: 'https://drive.google.com/file/d/foto-de-visita-2/view' }).carpetaAjena, true);
  assert.equal(s.post({ accion: 'actualizarLinks', ...ID, linkPdfActa: 'https://drive.google.com/file/d/foto-de-visita-1/view' }).ok, true);
  s.como('ANA RUIZ');   // la visita 2 es suya, la 1 no
  assert.equal(s.post({ accion: 'describirFotos', ids: ['foto-de-visita-2', 'foto-de-visita-1'] }).noEsTuya, true, 'no basta con que una sea suya');
  assert.equal(s.post({ accion: 'describirFotos', ids: ['foto-de-visita-2'] }).ok, true);
  assert.equal(s.hechas.length, 1);
});
test('por GET no se entrega nada; una carpeta recién creada sirve antes de guardar; un archivo ajeno no', opts, () => {
  const s = conCarpetas(); s.como('EVA PAZ');
  assert.equal(s.get({ accion: 'obtenerIdFotos', idCarpeta: 'carpeta-visita-1' }).ok, false);
  assert.equal(s.post({ accion: 'obtenerIdFotos', idCarpeta: 'carpeta-visita-1' }).noEsTuya, true);
  assert.equal(s.post({ accion: 'describirFotoDesdeId', fileId: 'foto-de-visita-1' }).noEsTuya, true);
  const nueva = pedir(s, { clientId: 'eph_ccc_333' });
  assert.equal(s.post({ accion: 'subirFoto', idCarpeta: nueva.idFotos }).ok, true);
  s.nodo('carpeta-personal', 'Mía', null, true); s.nodo('archivo-personal', 'x', 'carpeta-personal', false);
  assert.equal(s.post({ accion: 'subirFoto', idCarpeta: 'carpeta-personal' }).ok, false);
  assert.equal(s.post({ accion: 'describirFotoDesdeId', fileId: 'archivo-personal' }).ok, false);
});
test('la fila y el ID que no son de la misma visita se rechazan', opts, () => {
  const s = conCarpetas();   // Ana diligencia la 2, no la 1
  const p = { accion: 'leerBorradorInforme', idVisita: 'visita-1', fila: 3, radicadoConocido: R(2) };
  assert.equal(s.post(p).ok, false);
  // Su ID con la fila de otro: manda el ID y se lee la suya, no la de la fila.
  const visto = s.post({ accion: 'leerBorradorInforme', idVisita: 'visita-2', fila: 2, radicadoConocido: R(1) });
  assert.equal(visto.ok, true); assert.ok(!JSON.stringify(visto).includes(R(1)) && !JSON.stringify(visto).includes('visita-1'));
  assert.equal(s.post({ ...p, idVisita: '', fila: 2, radicadoConocido: R(2) }).ok, false, 'radicado de otra fila');
  assert.ok(s.hechas.length <= 1);
});
test('la carpeta de fotos y las fotos por enlace también se revisan; el oficio y el PDF del acta', opts, () => {
  const s = conCarpetas(); s.como('JEFE', 'ADMIN');
  const rf = { accion: 'generarRegistroFotos', ...PEDIDOS.generarRegistroFotos };
  assert.equal(s.post({ ...rf, idCarpetaFotos: 'carpeta-fotos-2' }).carpetaAjena, true);
  assert.equal(s.post({ ...rf, idCarpetaFotos: 'carpeta-fotos-1' }).ok, true);
  s.nodo('foto-larga-de-la-visita-2', 'f', 'carpeta-fotos-2', false);
  assert.equal(s.post({ ...rf, fotos: [{ fileId: 'https://drive.google.com/file/d/foto-larga-de-la-visita-2/view' }] }).carpetaAjena, true);
  s.como('EVA PAZ');
  ['generarSolicitudVigilancia', 'generarPdfActa'].forEach(accion => assert.equal(s.post({ accion, ...ID, idCarpetaVisita: 'carpeta-visita-1' }).noEsTuya, true, accion));
});
test('un pedido ya hecho se responde aunque la visita cambie de manos; el fallo de otro no borra su marca', opts, () => {
  const s = conCarpetas(); s.como('LUIS GIL');
  const p = { accion: 'subirFoto', idCarpeta: 'carpeta-fotos-1', requestId: 'req-1234567890' };
  assert.equal(s.post(p).ok, true);
  s.bd[1][HV.indexOf('VISITADOR(ES)')] = 'EVA PAZ';
  assert.equal(s.post(p).ok, true); assert.equal(s.hechas.length, 1, 'no se sube dos veces');
  assert.equal(s.post({ ...p, requestId: 'req-otro-000001' }).noEsTuya, true, 'uno nuevo sí se rechaza');
  const antes = [...s.cache.entries()].length;
  s.ctx.DriveApp.getFolderById = () => { throw new Error('Drive caído'); };
  assert.equal(s.post(p).ok, true); assert.equal([...s.cache.entries()].length, antes);
});
test('si Drive falla al revisar el permiso, no se borra la marca del mismo pedido que sigue en curso', opts, () => {
  const s = conCarpetas(); s.como('LUIS GIL');
  const p = { accion: 'subirFoto', idCarpeta: 'carpeta-fotos-1', requestId: 'req-en-curso-01' }, k = s.ctx._claveRequest(p);
  s.cache.set(k, s.ctx.REQ_EN_CURSO);
  s.ctx.DriveApp.getFolderById = () => { throw new Error('Drive caído'); };
  assert.equal(s.post(p).ok, false); assert.equal(s.cache.get(k), s.ctx.REQ_EN_CURSO);
});
test('la cita pedida solo con la orden sale también en la otra visita del mismo caso', opts, () => {
  const s = armar({ visitas: [V({ RADICADO: R(1), 'N° ORDEN DE POLICIA': '2026-09-100' }), V({ RADICADO: R(1), 'ESTADO VISITA': 'COMPLETADO' }), V({ RADICADO: R(2) })],
    cupos: [RES({ ID_CUPO: 'c', ORDEN_POLICIA: '2026-09-100' })] });
  const c = s.citas(); assert.ok(c[0]); assert.equal(c[1], c[0]); assert.equal(c[2], '');
});
test('una carpeta de fuera o reservada para otra visita no queda enlazada', opts, () => {
  const s = armar({ visitas: [V({ RADICADO: R(1) })] });
  const cuidar = (v, claves) => { const x = fila(V({ LINK_DRIVE: v })).slice(1); s.ctx._cuidarLinkDrive(s.ctx.SpreadsheetApp.openById().getSheetByName('BD VISITAS'), HV, x, 0, claves); return x[HV.indexOf('LINK_DRIVE') - 1]; };
  const mia = pedir(s, { clientId: 'eph_aaa_111' }).idCarpeta;
  assert.equal(cuidar(link(mia), ['eph_aaa_111']), link(mia));
  assert.equal(cuidar(link(mia), ['eph_bbb_222']), '');
  s.nodo('carpeta-de-afuera', 'x', null, true);
  assert.equal(cuidar(link('carpeta-de-afuera'), []), '');
});
test('iniciada en femenino se recorta igual, y su carpeta no sale por otra visita que la comparta', opts, () => {
  const c = { LINK_DRIVE: link('x'), LINK_XLSX_ACTA: 'acta', 'VISITADOR(ES)': 'LUIS GIL' };
  const s = armar({ visitas: [V({ RADICADO: R(1), ...c, 'ESTADO VISITA': 'INICIADA' }), V({ RADICADO: R(2), ...c, 'ESTADO VISITA': 'COMPLETADO' })] });
  assert.deepEqual(s.col(s.leer(), 'LINK_DRIVE'), ['', '']);
  assert.deepEqual(s.col(s.leer(), 'LINK_XLSX_ACTA'), ['', 'acta']);
});
test('dos visitas viejas en la misma carpeta: quien tiene una puede subir su foto', opts, () => {
  const s = conCarpetas(); s.bd[2][HV.indexOf('LINK_DRIVE')] = link('carpeta-visita-1');
  assert.equal(s.post({ accion: 'subirFoto', idCarpeta: 'carpeta-fotos-1' }).ok, true);
  assert.equal(s.post({ accion: 'generarActa', ...PEDIDOS.generarActa }).noEsTuya, true, 'si dice cuál, manda esa');
  s.como('EVA PAZ'); assert.equal(s.post({ accion: 'subirFoto', idCarpeta: 'carpeta-fotos-1' }).noEsTuya, true);
  assert.equal(idDe(link('x')), 'x');
});

// ── Segunda revisión ──
const pon = (s, f, c, v) => { s.bd[f][HV.indexOf(c)] = v; };
test('la marca de otra visita no abre su carpeta, ni siquiera sin su enlace guardado', opts, () => {
  const s = conCarpetas(); s.nodos['carpeta-visita-1'].desc = 'cu-visita:visita-1';
  pon(s, 1, 'LINK_DRIVE', '');                                  // reservada, enlace sin guardar
  const subir = mas => s.post({ accion: 'generarActa', idCarpetaVisita: 'carpeta-visita-1', ...mas });
  assert.equal(s.post({ accion: 'subirFoto', idCarpeta: 'carpeta-fotos-1' }).noEsTuya, true, 'sin decir la visita');
  pon(s, 2, 'LINK_DRIVE', '');
  assert.equal(subir({ fila: 3, radicadoConocido: R(2), idVisita: 'visita-2' }).carpetaAjena, true, 'diciendo otra');
  s.como('LUIS GIL'); assert.equal(subir(ID).ok, true, 'el suyo sí');
});
test('pedir una carpeta con el ID de otra visita como id del formulario no la entrega', opts, () => {
  const s = armar({ visitas: [V({ RADICADO: R(1), ID_VISITA: 'visita-1', 'VISITADOR(ES)': 'LUIS GIL' })] });
  s.como('LUIS GIL'); const de = pedir(s, { idVisita: 'visita-1' }).idCarpeta; pon(s, 1, 'LINK_DRIVE', link(de));
  s.como('EVA PAZ'); assert.notEqual(pedir(s, { clientId: 'visita-1' }).idCarpeta, de);
});
test('al guardar no se enlaza la de fotos, la de la dirección, la raíz ni la reservada por ID; y se avisa cuál quedó', opts, () => {
  const s = armar({ visitas: [V({ RADICADO: R(1), ID_VISITA: 'visita-1' }), V({ RADICADO: R(2), ID_VISITA: 'visita-2' })] });
  const a = pedir(s, { idVisita: 'visita-1' });
  const cuidar = (id, f) => { const x = fila(V({ LINK_DRIVE: id && link(id) })).slice(1); const r = s.ctx._cuidarLinkDrive(s.ctx.SpreadsheetApp.openById().getSheetByName('BD VISITAS'), HV, x, f); return [idDe(x[HV.indexOf('LINK_DRIVE') - 1]), r]; };
  assert.deepEqual(cuidar(a.idCarpeta, 2), [a.idCarpeta, undefined]);
  assert.deepEqual(cuidar(a.idCarpeta, 3), ['', '']);
  [a.idFotos, s.nodos[a.idCarpeta].padre, RAIZ].forEach(id => assert.deepEqual(cuidar(id, 2), ['', '']));
  const b = pedir(s, { clientId: 'eph_bbb_222' }).idCarpeta;
  assert.equal(cuidar(b, 3)[0], b, 'la que reservó el formulario antes de tener ID');
  pon(s, 1, 'LINK_DRIVE', link(a.idCarpeta)); assert.deepEqual(cuidar('', 2), [a.idCarpeta, link(a.idCarpeta)]);
});
test('con el ID repetido, permiso y carpeta salen de la misma fila', opts, () => {
  const s = conCarpetas(); pon(s, 2, 'ID_VISITA', 'visita-1');   // Ana tiene la 2; la carpeta 1 es de Luis
  const p = { accion: 'guardarImagenLocalizacion', idVisita: 'visita-1' };
  assert.equal(s.post({ ...p, idCarpeta: 'carpeta-visita-1' }).noEsTuya, true);
  assert.equal(s.post({ ...p, idCarpeta: 'carpeta-visita-2' }).ok, true);
});
test('carpeta de dos visitas: no se enlaza el documento de la otra', opts, () => {
  const s = conCarpetas(); s.como('JEFE', 'ADMIN'); pon(s, 2, 'LINK_DRIVE', link('carpeta-visita-1'));
  ['a', 'b'].forEach(x => s.nodo('acta-de-la-visita-' + x, 'F-GGO-46', 'carpeta-visita-1', false));
  const url = x => 'https://docs.google.com/spreadsheets/d/acta-de-la-visita-' + x + '/edit';
  pon(s, 2, 'LINK_XLSX_ACTA', url('b'));
  const enlazar = x => s.post({ accion: 'actualizarLinks', ...ID, linkXlsxActa: url(x) });
  assert.equal(enlazar('b').carpetaAjena, true); assert.equal(enlazar('a').ok, true);
});
test('si Drive falla no se da por bueno un archivo; uno que ya no existe no frena los demás', opts, () => {
  const s = conCarpetas(); s.como('LUIS GIL');
  const p = { accion: 'generarRegistroFotos', ...PEDIDOS.generarRegistroFotos, fotos: [{ fileId: 'foto-de-visita-1' }, { fileId: 'foto-borrada-del-todo' }] };
  assert.equal(s.post(p).ok, true);
  s.ctx.DriveApp.getFileById = () => { throw new Error('Service error: Drive'); };
  const r = s.post(p); assert.equal(r.ok, false); assert.match(r.error, /Drive no respondió/); assert.equal(s.hechas.length, 1);
});
test('un pedido ya hecho se responde aunque después corrijan el radicado', opts, () => {
  const s = conCarpetas(); s.como('LUIS GIL');
  const p = { accion: 'subirOrdenPolicia', ...PEDIDOS.subirOrdenPolicia, idVisita: '', requestId: 'req-orden-000001' };
  assert.equal(s.post(p).ok, true); pon(s, 1, 'RADICADO', R(9));
  assert.equal(s.post(p).ok, true); assert.equal(s.hechas.length, 1);
  assert.equal(s.post({ ...p, requestId: 'req-orden-000002' }).ok, false);
});
test('iniciada en femenino: otro no la guarda; quien la diligencia sí, sin que cuente como cambio de estado', opts, () => {
  const s = armar(), d = o => s.ctx._decisionGuardadoVisita(Object.assign({ estadoAnterior: 'INICIADA', estadoNuevo: 'INICIADO', visitadoresAnteriores: 'LUIS GIL', visitadoresNuevos: 'LUIS GIL', nombre: 'LUIS GIL' }, o));
  assert.equal(d({}), null); assert.equal(d({ nombre: 'EVA PAZ' }).noEsTuya, true);
});
test('el enlace de la carpeta compartida se reconoce aunque esté escrito distinto', opts, () => {
  const c = { 'VISITADOR(ES)': 'LUIS GIL' };
  const s = armar({ visitas: [V({ RADICADO: R(1), ...c, LINK_DRIVE: link('x') }), V({ RADICADO: R(2), ...c, 'ESTADO VISITA': 'COMPLETADO', LINK_DRIVE: link('x') + '?usp=sharing' })] });
  assert.deepEqual(s.col(s.leer(), 'LINK_DRIVE'), ['', '']);
});
test('sin iniciar, el segundo asignado también anota los enlaces', opts, () => {
  const p = { accion: 'actualizarLinks', ...ID, linkXlsxActa: 'https://drive.google.com/file/d/foto-de-visita-1/view' };
  assert.equal(conCarpetas('ASIGNADO').post(p).ok, true); assert.equal(conCarpetas().post(p).noEsTuya, true);
});
test('dos direcciones: la orden o el ID dicen de cuál es la cita, y sale en una sola', opts, () => {
  const D = 'CL 80 # 20-30', v = [V({ RADICADO: R(1), ID_VISITA: 'visita-1', 'N° ORDEN DE POLICIA': '2026-09-100' }), V({ RADICADO: R(1), 'ESTADO VISITA': 'COMPLETADO' }), V({ RADICADO: R(1), 'DIRECCION INFRACCION': D })];
  const a = armar({ visitas: v, cupos: [RES({ ID_CUPO: 'c', RADICADO: R(1), ORDEN_POLICIA: '2026-09-100' })] }).citas();
  assert.ok(a[0]); assert.equal(a[1], a[0]); assert.equal(a[2], '');
  const b = armar({ visitas: v, cupos: [RES({ ID_CUPO: 'c', RADICADO: R(1), ID_VISITA: 'visita-1', DIRECCION: D })] }).citas();
  assert.ok(b[0]); assert.equal(b[2], '');
});

// ── La cita sin dirección se ubica por su expediente (2026-12-28) ──
const DOS = (o1, o2) => [V({ RADICADO: R(1), 'DIRECCION INFRACCION': 'CL 83A 66B-01 (INT 103)', ...o1 }), V({ RADICADO: R(1), 'DIRECCION INFRACCION': 'CR 65 66-37', ...o2 })];
const conExp = (visitas, dirs, c) => armar({ visitas, cupos: [RES({ ID_CUPO: 'c', RADICADO: R(1), EXPEDIENTE: '1982', ...c })], procesos: dirs.map(d => Array.isArray(d) ? d : ['Proceso', '1982', R(1), d]) }).citas().map(Boolean);
test('varias direcciones: la del expediente dice de cuál visita es la cita', opts, () => {
  assert.deepEqual(conExp(DOS(), ['CALLE 83A # 66B-01']), [true, false]);
  assert.deepEqual(conExp(DOS(), ['CARRERA 65 # 66-37']), [false, true]);
  assert.deepEqual(conExp(DOS(), ['CALLE 83A # 66B01 INT 103']), [true, false], 'sin guion');
  assert.deepEqual(conExp(DOS(), ['CARRERA 65 #66--37']), [false, true], 'con dos guiones');
  assert.deepEqual(conExp(DOS({ EXPEDIENTE: '1982' }), []), [true, false], 'por el expediente de la visita');
});
test('si el expediente no lo aclara, la cita no se muestra', opts, () => {
  assert.deepEqual(conExp(DOS(), []), [false, false], 'sin expediente en Procesos');
  assert.deepEqual(conExp(DOS(), ['CL 1 # 2-3']), [false, false], 'otra dirección');
  assert.deepEqual(conExp(DOS(), [['Proceso', '1982', R(9), 'CARRERA 65 # 66-37']]), [false, false], 'mismo número, otro radicado');
  assert.deepEqual(conExp(DOS(), [['Remisión', '1982', R(1), 'CARRERA 65 # 66-37']]), [false, false], 'no es un proceso');
  assert.deepEqual(conExp(DOS(), ['CARRERA 65 # 66-37', 'CALLE 83A # 66B-01']), [false, false], 'dos expedientes iguales');
  assert.deepEqual(conExp(DOS({ EXPEDIENTE: '1982' }), ['CARRERA 65 # 66-37']), [false, false], 'la visita y Procesos se contradicen');
  assert.deepEqual(conExp(DOS({ EXPEDIENTE: '1982' }, { EXPEDIENTE: '1982' }), []), [false, false]);
});
test('la dirección de la cita manda sobre el expediente, y con una sola dirección nada cambia', opts, () => {
  assert.deepEqual(conExp(DOS(), ['CALLE 83A # 66B-01'], { DIRECCION: 'CR 65 # 66-37 - Bellavista' }), [false, true]);
  assert.deepEqual(conExp(DOS().slice(0, 1), ['CL 1 # 2-3']), [true]);
});
test('si PROCESOS falla, las demás citas salen igual', opts, () => {
  const s = armar({ visitas: DOS().concat(V({ RADICADO: R(2) })), cupos: [RES({ ID_CUPO: 'c', RADICADO: R(1), EXPEDIENTE: '1982' }), RES({ ID_CUPO: 'd', RADICADO: R(2) })], procesos: [['Proceso', '1982', R(1), 'CARRERA 65 # 66-37']] });
  s.ctx.SpreadsheetApp.openById().getSheetByName('PROCESOS').getLastRow = () => { throw new Error('sin PROCESOS'); };
  assert.deepEqual(s.citas().map(Boolean), [false, false, true]);
});

test('visita sin guion y cita con guion: es el mismo memorando', opts, () => {
  const v = DOS().map(x => ({ ...x, RADICADO: '2025007730' }));
  assert.deepEqual(conExp(v, [['Proceso', '1982', '2025-007730', 'CALLE 83A # 66B-01']], { RADICADO: '2025-007730' }), [true, false]);
  assert.deepEqual(conExp(v.slice(0, 1), [], { RADICADO: '2025-007730' }), [true]);
  assert.deepEqual(conExp(v.slice(0, 1).map(x => ({ ...x, RADICADO: 2025007730 })), [], { RADICADO: '2025-007730' }), [true], 'la celda es un número');
});

// ── La misma regla en la agenda, la ficha y el bloqueo de «una sola audiencia» (2026-12-28) ──
const ADM = { usuario: { nombre: 'DANIEL', rol: 'ADMIN' }, rol: 'ADMIN' };
const VS = () => [V({ RADICADO: R(1), 'DIRECCION INFRACCION': 'CL 83A 66B-01 (INT 103)', ID_VISITA: 'v1' }), V({ RADICADO: R(1), 'DIRECCION INFRACCION': 'CR 65 66-37', ID_VISITA: 'v2' })];
function conCita({ visitas = VS(), dir = 'CALLE 83A # 66B01', cita = {}, mas = [] } = {}) {
  const s = armar({ visitas, cupos: [RES({ ID_CUPO: 'c', FECHA: '20/01/2027', RADICADO: R(1), EXPEDIENTE: '1982', ...cita })].concat(mas), procesos: dir ? [['Proceso', '1982', R(1), dir]] : [] });
  const ss = s.ctx.SpreadsheetApp.openById();
  return { s, ss, agenda: () => s.ctx._armarAgendaAudiencias(ss, {}, false).cupos.find(c => c.idCupo === 'c'),
    ficha: direccion => s.ctx.listarCupos(ss, { radicado: R(1), direccion }, ADM).propias.length,
    vigentes: d => s.ctx._citasVigentesDelCaso(ss, s.ctx._leerCupos(ss).cupos, s.ctx._casoParaCitar(ss, R(1), '', d, s.ctx._hoyBogota()), R(1), '', d, s.ctx._hoyBogota()).length };
}
test('la agenda muestra la dirección del expediente, no la última visita del radicado', opts, () => {
  assert.match(conCita().agenda().direccion, /^CL 83A 66B-01/);
  assert.match(conCita({ dir: 'CARRERA 65 #66--37' }).agenda().direccion, /^CR 65 66-37/);
  assert.equal(conCita().agenda().sinVisita, false);
  const sin = conCita({ dir: '' }).agenda().direccion;
  assert.equal(conCita({ dir: 'CL 1 # 2-3' }).agenda().direccion, sin, 'si no se sabe, como antes');
  const choca = VS(); choca[1].EXPEDIENTE = '1982';
  assert.equal(conCita({ visitas: choca }).agenda().direccion, sin, 'la visita y Procesos se contradicen');
});
test('entre las visitas de esa dirección, la completada', opts, () => {
  const v = VS(); v[0]['ESTADO VISITA'] = 'COMPLETADO';
  v.push(V({ RADICADO: R(1), 'DIRECCION INFRACCION': 'CL 83A 66B-01', 'ESTADO VISITA': 'PENDIENTE', ID_VISITA: 'v3' }));
  assert.equal(conCita({ visitas: v }).agenda().visitaCompletada, true);
});
test('la dirección o la visita de la cita mandan sobre el expediente en la agenda', opts, () => {
  assert.match(conCita({ cita: { DIRECCION: 'CR 65 # 66-37' } }).agenda().direccion, /^CR 65 66-37/);
  assert.match(conCita({ cita: { ID_VISITA: 'v2' } }).agenda().direccion, /^CR 65 66-37/);
});
test('la ficha: la audiencia sale en su dirección y no en la otra; sin saberlo, en las dos', opts, () => {
  const c = conCita();
  assert.deepEqual([c.ficha('CL 83A 66B-01 (INT 103)'), c.ficha('CR 65 66-37')], [1, 0]);
  const d = conCita({ dir: 'CL 1 # 2-3' });
  assert.deepEqual([d.ficha('CL 83A 66B-01 (INT 103)'), d.ficha('CR 65 66-37')], [1, 1]);
  assert.equal(c.ficha(''), 1, 'sin dirección, todas las del radicado');
});
test('el bloqueo dice lo mismo que la ficha', opts, () => {
  const c = conCita();
  assert.deepEqual([c.vigentes('CL 83A 66B-01 (INT 103)'), c.vigentes('CR 65 66-37')], [1, 0]);
  const d = conCita({ dir: '' });
  assert.deepEqual([d.vigentes('CL 83A 66B-01 (INT 103)'), d.vigentes('CR 65 66-37')], [1, 1], 'sin saberlo no se permite una segunda');
});
test('al guardar una visita, la fecha de la cita va solo a la de su dirección', opts, () => {
  const c = conCita(), cupos = c.s.ctx._cuposLivianos(c.ss);
  assert.equal(cupos[0].expediente, '1982');
  assert.equal(c.s.ctx._cuposDelCaso(c.ss, cupos, R(1), '', 'CR 65 66-37').length, 0);
  assert.equal(c.s.ctx._cuposDelCaso(c.ss, c.s.ctx._cuposLivianos(c.ss), R(1), '', 'CL 83A 66B-01').length, 1);
});
test('si PROCESOS falla, la agenda y la ficha siguen como antes', opts, () => {
  const c = conCita(); c.ss.getSheetByName('PROCESOS').getLastRow = () => { throw new Error('sin PROCESOS'); };
  assert.ok(c.agenda().direccion);
  assert.equal(c.ficha('CR 65 66-37'), 1);
});
test('si Procesos dice una placa que nadie ha visitado, no se cree la de la visita', opts, () => {
  const v = VS(); v[0].EXPEDIENTE = '1982';
  const c = conCita({ visitas: v, dir: 'CL 1 # 2-3' });
  assert.deepEqual(['CL 83A 66B-01', 'CR 65 66-37', 'CL 1 # 2-3'].map(d => c.vigentes(d)), [1, 1, 1], 'ninguna puede tener una segunda');
});
test('con N° de orden manda la orden', opts, () => {
  const v = VS(); v[1]['N° ORDEN DE POLICIA'] = '2026-09-015';
  const c = conCita({ visitas: v, cita: { ORDEN_POLICIA: '2026-09-015' } });
  assert.match(c.agenda().direccion, /^CR 65 66-37/);
  assert.equal(c.ficha('CR 65 66-37'), 1);
});
test('liberar la cita no cambia ninguna visita y su fecha deja de contar en todas las direcciones', opts, () => {
  const f = 'FECHA CITACION', suya = '20/01/2027 · 9:00 AM', v = VS().map(x => ({ ...x, 'ESTADO VISITA': 'COMPLETADO', [f]: suya }));
  v.push(V({ RADICADO: R(1), 'DIRECCION INFRACCION': 'CR 65 66-37', 'ESTADO VISITA': 'COMPLETADO', [f]: '20/01/2027 · 2:00 PM' }));
  v.splice(1, 0, V({ RADICADO: R(1), 'DIRECCION INFRACCION': 'CL 83A 66B-01', 'ESTADO VISITA': 'CANCELADO', [f]: '10/01/2025' }));
  const c = conCita({ visitas: v });
  const r = c.s.ctx.liberarCupo(c.ss, { idCupo: 'c' }, { ok: true, usuario: { nombre: 'DANIEL', rol: 'ADMIN', permisos: ['cupos'] } });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(c.s.bd.slice(1).map(x => x[HV.indexOf(f)]), [suya, '10/01/2025', suya, '20/01/2027 · 2:00 PM']);
  assert.deepEqual(c.s.col(c.s.leer(), 'CITA_LIBERADA'), ['SI', 'SI', '']);
});
test('las citas pasadas no obligan a leer Procesos', opts, () => {
  const mas = [1, 2, 3].map(n => RES({ ID_CUPO: 'p' + n, FECHA: '0' + n + '/12/2026', RADICADO: R(1), EXPEDIENTE: '1982' }));
  const c = conCita({ mas }); let n = 0; const ws = c.ss.getSheetByName('PROCESOS'), leer = ws.getLastRow;
  ws.getLastRow = () => { n++; return leer(); };
  assert.equal(c.ficha('CL 83A 66B-01'), 1); assert.equal(n, 1);
});

// ── La persona citada decide antes que la dirección del expediente (2026-12-28) ──
const con = (ati, extra = {}) => VS().map((x, i) => ({ ...x, 'NOMBRE PERSONA ATIENDE': ati[i], ...extra }));
test('la cita es de la visita de la persona citada, aunque el expediente diga la otra dirección', opts, () => {
  const c = conCita({ visitas: con(['ELKIN AGUIRRE TABARES', 'Humberto de Jesús Sepúlveda Valencia']), cita: { CITADO: 'HUMBERTO DE JESUS SEPULVEDA VALENCIA' } });
  assert.match(c.agenda().direccion, /^CR 65 66-37/);
  assert.match(c.agenda().citado, /sep[uú]lveda/i);
  assert.deepEqual(['CL 83A 66B-01', 'CR 65 66-37'].map(d => c.vigentes(d)), [1, 1], 'se contradicen: no se permite otra en ninguna');
});
test('persona y expediente de acuerdo: la otra dirección queda libre', opts, () => {
  const c = conCita({ visitas: con(['Besaida Betancur Bermudez', 'Digner Velez']), cita: { CITADO: 'BESAIDA BETANCUR BERMUDEZ' } });
  assert.match(c.agenda().direccion, /^CL 83A 66B-01/);
  assert.deepEqual(['CL 83A 66B-01', 'CR 65 66-37'].map(d => c.vigentes(d)), [1, 0]);
});
test('sin expediente, la persona también ubica la cita', opts, () => {
  const c = conCita({ dir: '', visitas: con(['Ana Ruiz', 'Luis Mora']), cita: { CITADO: 'ANA RUIZ', EXPEDIENTE: '' } });
  assert.match(c.agenda().direccion, /^CL 83A 66B-01/);
});
test('en la misma placa, la visita de la persona citada (casa 147 y casa 159)', opts, () => {
  const v = con(['Edgar Escudero Ibarra', 'No atiende']); v[0]['DIRECCION INFRACCION'] = 'DG 55 32-64 (CASA 147)'; v[1]['DIRECCION INFRACCION'] = 'DG 55 32-64 (CASA 159)';
  v.push(V({ RADICADO: R(1), 'DIRECCION INFRACCION': 'AV 33 55-30', ID_VISITA: 'v3' }));
  const a = conCita({ dir: 'DG 55 # 32-64 CASA 147', visitas: v, cita: { CITADO: 'EDGAR WILLIAM ESCUDERO IBARRA' } }).agenda();
  assert.match(a.direccion, /CASA 147/); assert.match(a.citado, /Edgar/);
});
test('el citado de la cita no se cambia por quien atendió; con la visita guardada en la cita, sí manda la visita', opts, () => {
  const una = ati => [{ ...VS()[0], 'NOMBRE PERSONA ATIENDE': ati, 'ID PERSONA ATIENDE': '43123456' }];
  const cit = (ati, cita, extra = {}) => conCita({ visitas: una(ati).map(x => ({ ...x, ...extra })), cita }).agenda();
  assert.equal(cit('No se atiende / No suministra datos', { CITADO: 'YUBERLEY GIRALDO' }).citado, 'YUBERLEY GIRALDO');
  const otra = cit('Un Vecino Cualquiera', { CITADO: 'YUBERLEY GIRALDO' });
  assert.equal(otra.citado, 'YUBERLEY GIRALDO'); assert.equal(otra.documentoCitado, '', 'no lleva la cédula del vecino');
  assert.equal(cit('Yuberley Giraldo', { CITADO: 'YUBERLEY GIRALDO' }).citado, 'Yuberley Giraldo');
  const sin = cit('Un Vecino', { CITADO: '' }); assert.deepEqual([sin.citado, sin.atendio], ['', 'Un Vecino'], 'sin citación dejada, por confirmar');
  assert.equal(cit('Un Vecino', { CITADO: '' }, { 'FECHA CITACION': '20/01/2027 · 9:00 AM' }).citado, 'Un Vecino');
  assert.equal(cit('Un Vecino', { CITADO: 'YUBERLEY GIRALDO' }, { CITADO: 'Marta Solis' }).citado, 'Marta Solis', 'el CITADO escrito en la visita');
  assert.equal(cit('Un Vecino', { CITADO: 'YUBERLEY GIRALDO', ID_VISITA: 'v1' }, { 'FECHA CITACION': '20/01/2027 · 9:00 AM' }).citado, 'Un Vecino');
  assert.equal(cit('Un Vecino', { CITADO: 'YUBERLEY GIRALDO', ID_VISITA: 'v1' }).citado, 'YUBERLEY GIRALDO', 'al vecino no se le dejó citación');
});
test('la misma persona escrita de otra manera, y dos distintas', opts, () => {
  const m = conCita().s.ctx._mismaPersonaCita;
  assert.equal(m('PATRICIA HELENA MAZO', 'Patricia Helena Mazo Cuartas'), true);
  assert.equal(m('LUISA PELAEZ/JUAN CAMILO AGUDELO', 'Juan Camilo Agudelo Rojas'), true);
  assert.equal(m('CASTAÑEDA ARLEY', 'Arley Castañeda'), true);
  assert.equal(m('JUAN CARLOS PEREZ', 'Juan Carlos Gomez'), false);
  assert.equal(m('No atiende', 'No atiende'), false);
  assert.equal(m('Elkin', 'Elkin'), false, 'un solo nombre no identifica');
  assert.equal(m('', ''), false);
});
test('la lista de visitas pone la audiencia en la visita de la persona citada', opts, () => {
  const v = con(['Elkin Aguirre Tabares', 'Humberto Sepulveda Valencia']);
  assert.deepEqual(conExp(v, ['CALLE 83A # 66B-01'], { CITADO: 'HUMBERTO SEPULVEDA VALENCIA' }), [false, true]);
  assert.deepEqual(conExp(v, ['CALLE 83A # 66B-01'], { CITADO: 'OTRA PERSONA' }), [true, false], 'sin persona conocida, el expediente');
});
test('la fila para el Excel lleva al citado de la cita, sin la cédula de quien atendió', opts, () => {
  const f = conCita().s.ctx._filaExcelCitacion, v = { atiende: 'Un Vecino', citado: '', citacion: '20/01/2027 · 9:00 AM', idAtiende: '43123456', direccion: 'CL 1 # 2-3' };
  const c = { citado: 'YUBERLEY GIRALDO', idVisita: '', radicado: R(1), fechaTexto: '20/01/2027', hora: '9:00 AM' };
  assert.equal(f(c, v, {})[3], 'YUBERLEY GIRALDO');
  assert.equal(f({ ...c, idVisita: 'v1' }, v, {})[3], 'Un Vecino - C.C. 43123456');
});
test('casas de una misma unidad: la lista muestra la audiencia en la del citado y no en las vecinas', opts, () => {
  const D = [['CASA 147', 'Edgar Escudero Ibarra'], ['CASA 158', 'Alba Lopera'], ['CASA 159', 'No atiende'], ['', '']]
    .map(([casa, ati], i) => V({ RADICADO: R(1), 'DIRECCION INFRACCION': ('DG 55 32-64 (' + casa + ') UNIDAD').replace('() ', ''), 'NOMBRE PERSONA ATIENDE': ati, ID_VISITA: 'k' + i }));
  D.push(V({ RADICADO: R(1), 'DIRECCION INFRACCION': 'AV 33 55-30', ID_VISITA: 'k9', EXPEDIENTE: '1982' }));
  assert.deepEqual(conExp(D, ['DG 55 # 32-64 CASA 147'], { CITADO: 'EDGAR WILLIAM ESCUDERO IBARRA' }), [true, false, false, true, false]);
});
