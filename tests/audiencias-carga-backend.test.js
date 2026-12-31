'use strict';
// Pruebas de la carga de las audiencias futuras del Excel (AUDIENCIAS_FUTURAS.csv → hoja AUDIENCIAS,
// [SEC:ProcesosCarga] del backend, 2026-12-21) con hoja y Drive falsos. Además de las tres secciones de
// Procesos se cargan, por nombre (como tests/audiencias-cupos.test.js), los helpers de Audiencias que la
// carga usa (_leerCupos, _hojaAudiencias, _ssAud, la clave de cupo…), que viven fuera de esas secciones.
// Nunca usar aquí los CSV de herramientas/importador-procesos/salida: tienen datos personales.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const PF = require('./procesos-fuente');
const disponible = PF.hayBackend();
const T = disponible ? test : test.skip;
const FUENTE = disponible ? fs.readFileSync(PF.UNIFICADO, 'utf8') : '';

// Trozos del backend fuera de las secciones: variables y funciones por nombre (cierran con } en columna 0).
function trozos(vars, fns) {
  let out = '';
  vars.forEach(re => { const m = re.exec(FUENTE); assert.ok(m, 'no se encontró ' + re); out += m[0] + '\n'; });
  fns.forEach(n => {
    const m = new RegExp('function ' + n + '\\([^)]*\\) \\{[\\s\\S]*?\\n\\}').exec(FUENTE);
    assert.ok(m, 'no se encontró ' + n); out += m[0] + '\n';
  });
  return out;
}
const HELPERS = () => trozos([
  /var HOJA_AUDIENCIAS\s*=\s*'AUDIENCIAS';/, /var _ssAudRemoto = null;/, /var AUD_BASE = \[[^\]]*\];/,
  /var AUD_ENCABEZADOS = AUD_BASE\.concat\(\[[\s\S]*?\]\);/, /var ESTADO_CUPO_RESERVADO = 'RESERVADO';/, /var AUD_COL_DIRECCION = 'DIRECCION';/, /var AUD_COL_LIBERADAS = 'LIBERADAS';/
], ['_colIndex', 'parsearFechaVisita', '_fechaRadicadoComoDate', '_normNombre', '_minutosHora', '_fechaTextoCupo',
  '_claveCupoAS', '_invalidarAgendaAudiencias', '_ssAud', '_hojaAudiencias', '_leerCupos']);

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
const BOM = String.fromCharCode(0xFEFF);   // el importador deja el archivo con BOM, como los de procesos
const csvDe = filas => BOM + aCsv([AUD].concat(filas.map(filaCupo)));
const dos = n => String(n).padStart(2, '0');

// Hoja falsa: cada hoja es una matriz de textos. `fmt` guarda «fila:formato» de cada setNumberFormat.
function sheetFalso(hojas, fmt) {
  const hoja = nombre => {
    const m = hojas[nombre];
    const ws = {
      getLastRow: () => m.length, getMaxRows: () => 1000, setFrozenRows() {},
      getLastColumn: () => m.reduce((w, r) => Math.max(w, r.length), 1),
      getDataRange: () => ws.getRange(1, 1, m.length, ws.getLastColumn()),
      getRange: (fila, col, nf, nc) => {
        nf = nf || 1; nc = nc || 1;
        const leer = () => Array.from({ length: nf }, (_, i) => Array.from({ length: nc }, (_, j) => {
          const v = (m[fila - 1 + i] || [])[col - 1 + j];
          return v instanceof Date ? dos(v.getDate()) + '/' + dos(v.getMonth() + 1) + '/' + v.getFullYear() : String(v ?? '');
        }));
        const r = {
          setFontWeight: () => r,
          setNumberFormat: f => { for (let i = 0; i < nf; i++) fmt.push((fila + i) + ':' + f); return r; },
          getValues: leer, getDisplayValues: leer,
          setValues: v => { v.forEach((f, i) => { while (m.length < fila + i) m.push([]); const x = m[fila - 1 + i]; f.forEach((c, j) => { x[col - 1 + j] = c; }); }); return r; }
        };
        return r;
      }
    };
    return ws;
  };
  return { ss: { getId: () => 'x', getSheetByName: n => (hojas[n] ? hoja(n) : null), insertSheet: n => { hojas[n] = []; return hoja(n); } } };
}

// Mundo: la carpeta de Drive con los CSV, la hoja AUDIENCIAS con cupos ya puestos y las propiedades.
function cargar(archivos, cupos, opts = {}) {
  const hojas = {}, fmt = [];
  if (cupos !== null) hojas.AUDIENCIAS = [(opts.encHoja || AUD).slice()].concat((cupos || []).map(filaCupo));
  const sh = sheetFalso(hojas, fmt);
  const props = Object.assign({ PROCESOS_SHEET_ID: 'x', PROCESOS_CARGA_CARPETA: 'c', AUDIENCIAS_EN_PROCESOS: 'SI' }, opts.props || {});
  const cache = [], log = [];
  const carpeta = {
    getFilesByName: n => {
      const hay = n in archivos; let dado = false;
      return { hasNext: () => hay && !dado, next: () => { dado = true; return { getBlob: () => ({ getDataAsString: () => archivos[n] }) }; } };
    }
  };
  const ctx = vm.createContext({
    Logger: { log: x => log.push('LOGGER: ' + x) },
    SHEETS_ID: 'visitas',
    registrarLog: (ss, quien, accion) => { log.push(quien + ' | ' + accion); },
    CacheService: { getScriptCache: () => ({ put: k => cache.push(k) }) },
    SpreadsheetApp: { openById: () => sh.ss, flush() {} },
    DriveApp: { getFolderById: () => carpeta },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => !opts.ocupado, releaseLock() {} }) },
    Utilities: { parseCsv, getUuid: () => 'u', formatDate: (d, tz, f) => f.replace('yyyy', d.getFullYear()).replace('MM', dos(d.getMonth() + 1)).replace('dd', dos(d.getDate())) }
  });
  vm.runInContext(HELPERS(), ctx, { filename: 'helpers-audiencias.js' });
  ['procesos_reglas.js', 'procesos_hojas.js', 'procesos_carga.js'].forEach(f => vm.runInContext(PF.fuente(f), ctx, { filename: f }));
  return { fn: n => vm.runInContext(n, ctx), hojas, fmt, cache, log, enc: Array.from(vm.runInContext('AUD_ENCABEZADOS', ctx)) };
}

const AUD = ['ID_CUPO', 'FECHA', 'DIA', 'HORA', 'SUSTANCIADOR', 'FILA_EXCEL',
  'ESTADO', 'RADICADO', 'ORDEN_POLICIA', 'ID_VISITA', 'EXPEDIENTE', 'CITADO',
  'RESERVADO_POR', 'RESERVADO_EN', 'MOTIVO', 'CUPO_ANTERIOR',
  'DOCUMENTO_CITADO', 'APARTADO_PARA', 'APARTADO_EN'];
const filaCupo = o => AUD.map(h => (o[h] == null ? '' : o[h]));

// Los que ya están en la hoja (pedidos en la app o pegados del Excel) y el archivo del importador.
const V = 'VICTOR QUIROZ', P = 'PATRICIA LOPEZ';
const CUPOS = [
  { ID_CUPO: '20270115-0900-VICTOR', FECHA: '15/01/2027', HORA: '9:00AM', SUSTANCIADOR: V },                        // libre → choque
  { ID_CUPO: '20270115-1000-VICTOR', FECHA: '15/01/2027', HORA: '10:00AM', SUSTANCIADOR: V, ESTADO: 'RESERVADO', RADICADO: '20271110001' }, // cita de la app
  { ID_CUPO: '20270115-1100-VICTOR', FECHA: '15/01/2027', HORA: '11:00AM', SUSTANCIADOR: V, ESTADO: 'RESERVADO', RADICADO: '20271110009' }, // otro caso → choque
  { ID_CUPO: '20270115-1400-PATRICIA', FECHA: '15/01/2027', HORA: '2:00PM', SUSTANCIADOR: P, ESTADO: 'APARTADO' },      // apartado → choque
  { ID_CUPO: '20270116-0900-VICTOR', FECHA: '16/01/2027', HORA: '9:00AM', SUSTANCIADOR: V, ESTADO: 'POR_APARTAR' },     // por apartar → choque
  { ID_CUPO: 'IMP-0001', FECHA: '20/01/2027', DIA: 'miércoles', HORA: '9:00AM', SUSTANCIADOR: V, ESTADO: 'RESERVADO', RADICADO: '20271110001' }, // ya cargada
];
const ARCHIVO = [
  { ID_CUPO: 'IMP-0005', FECHA: '15/01/2027', DIA: 'viernes', HORA: '9:00AM', SUSTANCIADOR: V, ESTADO: 'RESERVADO', RADICADO: '20271110005', CITADO: 'Ana, "la quejosa"' },
  { ID_CUPO: 'IMP-0006', FECHA: '15/01/2027', HORA: '10:00AM', SUSTANCIADOR: 'víctor Quiroz', ESTADO: 'RESERVADO', RADICADO: ' 2027 111 0001 ' },
  { ID_CUPO: 'IMP-0007', FECHA: '15/01/2027', HORA: '11:00AM', SUSTANCIADOR: V, ESTADO: 'RESERVADO', RADICADO: '20271110002' },
  { ID_CUPO: 'IMP-0008', FECHA: '15/01/2027', HORA: '2:00PM', SUSTANCIADOR: P, ESTADO: 'RESERVADO', RADICADO: '20271110008' },
  { ID_CUPO: 'IMP-0009', FECHA: '16/01/2027', HORA: '9:00AM', SUSTANCIADOR: V, ESTADO: 'RESERVADO', RADICADO: '20271110009' },
  { ID_CUPO: 'IMP-0001', FECHA: '20/01/2027', HORA: '9:00AM', SUSTANCIADOR: V, ESTADO: 'RESERVADO', RADICADO: '20271110001' },
  { ID_CUPO: 'IMP-0010', FECHA: '21/01/2027', DIA: 'jueves', HORA: '9:00AM', SUSTANCIADOR: V, ESTADO: 'RESERVADO', RADICADO: '20271110010', CITADO: 'Luis Pérez' },
  { ID_CUPO: 'IMP-0011', FECHA: '22/01/2027', DIA: 'viernes', HORA: '2:00PM', SUSTANCIADOR: P, ESTADO: 'RESERVADO', RADICADO: '20271110011' },
  { ID_CUPO: 'IMP-0010', FECHA: '21/01/2027', DIA: 'jueves', HORA: '9:00AM', SUSTANCIADOR: V, ESTADO: 'RESERVADO', RADICADO: '20271110010', CITADO: 'Luis Pérez' }, // repetido idéntico
];
const ARCHIVOS = () => ({ 'AUDIENCIAS_FUTURAS.csv': csvDe(ARCHIVO) });
const ids = hojas => hojas.AUDIENCIAS.slice(1).map(f => f[0]);
const UNA = { ID_CUPO: 'IMP-1', FECHA: '21/01/2027', HORA: '9:00AM', SUSTANCIADOR: V, ESTADO: 'RESERVADO', RADICADO: '1' };

test('audiencias-carga-backend: el backend está', { skip: disponible ? false : 'apps_script_unificado.js no está en esta copia' }, () => {
  assert.ok(disponible);
});

T('_audCargaPlan: archivo mal formado → error (columnas, ID sin IMP-, repetido distinto, fecha u hora ilegibles, sin sustanciador, fila incompleta); repetido idéntico se toma una vez', () => {
  const { fn } = cargar({}, []);
  const plan = fn('_audCargaPlan');
  const j = x => JSON.parse(JSON.stringify(x));
  assert.match(j(plan([AUD.slice(0, 17)], [])).error, /faltan: APARTADO_PARA, APARTADO_EN/);
  assert.match(j(plan([AUD.concat('OTRA')], [])).error, /sobran: OTRA/);
  assert.match(j(plan([AUD.slice().reverse()], [])).error, /otro orden/);
  assert.match(j(plan([], [])).error, /vacío/);
  const csv = cambios => parseCsv(csvDe([Object.assign({}, UNA, cambios)]).slice(1));
  assert.match(j(plan(csv({ ID_CUPO: 'X-1' }), [])).error, /no viene del importador/);
  assert.match(j(plan(csv({ ID_CUPO: '' }), [])).error, /La fila 2 no tiene ID_CUPO/);
  assert.match(j(plan(csv({ FECHA: '32/13/2027' }), [])).error, /La fila 2 tiene una fecha que no se entiende: «32\/13\/2027»/);
  assert.match(j(plan(csv({ FECHA: 'enero 21' }), [])).error, /fecha que no se entiende/);
  assert.match(j(plan(csv({ HORA: '9:00' }), [])).error, /hora no válida: «9:00»/);
  assert.equal(plan(csv({ HORA: '09:00 AM' }), []).error, undefined, 'con espacio vale, como en _planAgregarCupos');
  assert.match(j(plan(csv({ SUSTANCIADOR: '  ' }), [])).error, /no tiene sustanciador/);
  const dosFilas = parseCsv(csvDe([Object.assign({}, UNA, { RADICADO: 'a' }), Object.assign({}, UNA, { RADICADO: 'b' })]));
  assert.match(j(plan(dosFilas, [])).error, /IMP-1 está dos veces con datos distintos \(fila 3\)/);
  assert.equal(j(plan(parseCsv(csvDe([UNA, UNA])), [])).filas.length, 1, 'repetido idéntico: una vez');
  const corta = [AUD, ['IMP-2', '21/01/2027', '', '9:00AM', V, '', 'RESERVADO', '1']];
  assert.match(j(plan(corta, [])).error, /La fila 2 tiene 8 columnas y deben ser 19\./);
  // El archivo sin BOM también vale.
  assert.equal(j(plan(parseCsv(aCsv([AUD, filaCupo(UNA)])), [])).filas.length, 1);
});

T('cargarAudienciasImportadas: el ensayo no escribe; la carga agrega al final como texto; repetirla no duplica', () => {
  const { fn, hojas, fmt, cache, log, enc } = cargar(ARCHIVOS(), CUPOS);
  const ensayo = fn('simularCargaAudiencias')();
  assert.match(ensayo, /^ENSAYO \(no escribe\): AUDIENCIAS_FUTURAS: 6 cupos ya en la hoja · 2 a cargar · 1 ya cargadas antes · 1 ya pedidas en la app \(se saltan\) · 4 choques \(no se escriben\): /);
  assert.deepEqual(ids(hojas), CUPOS.map(c => c.ID_CUPO), 'el ensayo no toca la hoja');
  assert.equal(fmt.length, 0);
  assert.equal(cache.length, 0);
  assert.ok(!log.some(l => /IMPORTACIÓN/.test(l)), 'el ensayo no deja log de importación');
  const texto = fn('cargarAudienciasImportadas')();
  assert.match(texto, /^Carga: AUDIENCIAS_FUTURAS: 6 cupos ya en la hoja · 2 a cargar · cargadas 2 · 1 ya cargadas antes/);
  assert.deepEqual(ids(hojas), CUPOS.map(c => c.ID_CUPO).concat(['IMP-0010', 'IMP-0011']));
  const fila = hojas.AUDIENCIAS[7];
  assert.equal(fila[enc.indexOf('ID_CUPO')], 'IMP-0010');
  assert.equal(fila[enc.indexOf('FECHA')], '21/01/2027', 'la fecha queda como texto');
  assert.equal(fila[enc.indexOf('DIA')], 'jueves');
  assert.equal(fila[enc.indexOf('HORA')], '9:00AM');
  assert.equal(fila[enc.indexOf('CITADO')], 'Luis Pérez');
  assert.equal(fila.length, 21, 'las 19 columnas de AUD_ENCABEZADOS, DIRECCION y LIBERADAS');
  assert.deepEqual(fmt, ['8:@', '9:@'], 'las filas nuevas con formato de texto');
  assert.deepEqual(cache, ['aud_ver'], 'invalida la caché de la agenda');
  assert.ok(log.some(l => /^IMPORTACIÓN \| Procesos: Carga: AUDIENCIAS_FUTURAS: 6 cupos ya en la hoja · 2 a cargar · cargadas 2/.test(l)), log.join('\n'));
  const otra = fn('cargarAudienciasImportadas')();
  assert.match(otra, /^Carga: AUDIENCIAS_FUTURAS: 8 cupos ya en la hoja · 0 a cargar · cargadas 0 · 3 ya cargadas antes/);
  assert.equal(hojas.AUDIENCIAS.length, 9, 'no duplica');
  assert.equal(fmt.length, 2, 'no volvió a escribir');
  assert.equal(cache.length, 1, 'sin escrituras no vuelve a invalidar');
});

T('cargarAudienciasImportadas: la cita pedida en la app se salta; los choques no se escriben y salen en el registro con el estado del cupo', () => {
  const { fn, hojas } = cargar(ARCHIVOS(), CUPOS);
  const texto = fn('cargarAudienciasImportadas')();
  assert.match(texto, /1 ya pedidas en la app \(se saltan\)/);
  assert.match(texto, /4 choques \(no se escriben\): 15\/01\/2027 9:00AM · VICTOR QUIROZ · rad\. 20271110005 → cupo 20270115-0900-VICTOR \(LIBRE\)/);
  assert.match(texto, /15\/01\/2027 11:00AM · VICTOR QUIROZ · rad\. 20271110002 → cupo 20270115-1100-VICTOR \(RESERVADO, rad\. 20271110009\)/);
  assert.match(texto, /15\/01\/2027 2:00PM · PATRICIA LOPEZ · rad\. 20271110008 → cupo 20270115-1400-PATRICIA \(APARTADO\)/);
  assert.match(texto, /16\/01\/2027 9:00AM · VICTOR QUIROZ · rad\. 20271110009 → cupo 20270116-0900-VICTOR \(POR_APARTAR\)/);
  assert.ok(!ids(hojas).some(id => /^IMP-000[5-9]$/.test(id)), 'ninguno de los choques ni la cita de la app se escribió');
  // El radicado de la app con espacios, y el sustanciador en minúscula y con tilde, son la misma cita
  // (_normNombre y _procNormRadicado): se saltó, no chocó.
  assert.ok(!/IMP-0006/.test(texto));
  // Dos espacios en el sustanciador NO son la misma clave de _normNombre (así es _planAgregarCupos): el hueco
  // cuenta como libre y se agrega. El importador escribe el sustanciador tal cual está en el Excel.
  const esp = { 'AUDIENCIAS_FUTURAS.csv': csvDe([Object.assign({}, ARCHIVO[1], { SUSTANCIADOR: 'VICTOR  QUIROZ' })]) };
  const e = cargar(esp, CUPOS);
  assert.match(e.fn('cargarAudienciasImportadas')(), /1 a cargar · cargadas 1$/);
});

T('cargarAudienciasImportadas: un RESERVADO sin radicado en el archivo no cuenta como la misma cita: es choque', () => {
  const archivo = [Object.assign({}, UNA, { ID_CUPO: 'IMP-0020', FECHA: '15/01/2027', HORA: '10:00AM', RADICADO: '' })];
  const { fn } = cargar({ 'AUDIENCIAS_FUTURAS.csv': csvDe(archivo) }, CUPOS);
  const texto = fn('cargarAudienciasImportadas')();
  assert.match(texto, /0 a cargar · cargadas 0 · 1 choques \(no se escriben\): 15\/01\/2027 10:00AM · VICTOR QUIROZ · rad\. — → cupo 20270115-1000-VICTOR \(RESERVADO, rad\. 20271110001\)/);
});

T('cargarAudienciasImportadas: sin AUDIENCIAS_EN_PROCESOS = SI, error «Primero corre pasarAudienciasAProcesos()» y no toca nada', () => {
  const { fn, hojas, cache, fmt } = cargar(ARCHIVOS(), CUPOS, { props: { AUDIENCIAS_EN_PROCESOS: null } });
  assert.throws(() => fn('cargarAudienciasImportadas')(), /Primero corre pasarAudienciasAProcesos\(\)/);
  assert.throws(() => fn('simularCargaAudiencias')(), /Primero corre pasarAudienciasAProcesos\(\)/);
  assert.deepEqual(ids(hojas), CUPOS.map(c => c.ID_CUPO));
  assert.equal(cache.length, 0);
  assert.equal(fmt.length, 0);
});

T('cargarAudienciasImportadas: archivo con otras columnas (o una fila que no vale) no carga nada; falta el archivo o la carpeta, error claro', () => {
  const malo = { 'AUDIENCIAS_FUTURAS.csv': aCsv([AUD.slice(0, 6)].concat(ARCHIVO.map(o => AUD.slice(0, 6).map(h => o[h] || '')))) };
  const a = cargar(malo, CUPOS);
  assert.throws(() => a.fn('cargarAudienciasImportadas')(), /AUDIENCIAS_FUTURAS\.csv: Las columnas no son las de la hoja AUDIENCIAS; faltan: ESTADO/);
  assert.deepEqual(ids(a.hojas), CUPOS.map(c => c.ID_CUPO), 'no se escribió nada');
  assert.equal(a.cache.length, 0);
  const sinFecha = { 'AUDIENCIAS_FUTURAS.csv': csvDe(ARCHIVO.map((o, i) => i === 2 ? { ...o, FECHA: '' } : o)) };
  const b = cargar(sinFecha, CUPOS);
  assert.throws(() => b.fn('cargarAudienciasImportadas')(), /AUDIENCIAS_FUTURAS\.csv: La fila 4 tiene una fecha que no se entiende/);
  assert.deepEqual(ids(b.hojas), CUPOS.map(c => c.ID_CUPO), 'si una fila está mal, no carga ninguna');
  const c = cargar({}, CUPOS);
  assert.throws(() => c.fn('simularCargaAudiencias')(), /Falta AUDIENCIAS_FUTURAS\.csv en la carpeta/);
  const d = cargar(ARCHIVOS(), CUPOS, { props: { PROCESOS_CARGA_CARPETA: null } });
  assert.throws(() => d.fn('simularCargaAudiencias')(), /Falta la propiedad PROCESOS_CARGA_CARPETA/);
});

T('cargarAudienciasImportadas: escribe por nombre de columna aunque la hoja las tenga en otro orden o con una de más; sin la hoja, la crea _hojaAudiencias como cualquier lectura', () => {
  // Hoja real: las columnas se fueron agregando con el tiempo (otro orden) y puede tener una extra.
  const otra = AUD.slice(0, 6).concat(AUD.slice(6).reverse(), ['OTRA_COLUMNA']);
  const a = cargar(ARCHIVOS(), CUPOS, { encHoja: otra });
  a.fn('cargarAudienciasImportadas')();
  const enc = a.hojas.AUDIENCIAS[0];
  const nuevas = a.hojas.AUDIENCIAS.slice(1 + CUPOS.length);
  assert.ok(nuevas.length > 0);
  nuevas.forEach(f => {
    assert.equal(f.length, enc.length);
    assert.equal(f[enc.indexOf('ESTADO')], 'RESERVADO');
    assert.match(String(f[enc.indexOf('ID_CUPO')]), /^IMP-/);
    assert.equal(f[enc.indexOf('OTRA_COLUMNA')], '');
  });
  // Sin hoja AUDIENCIAS (no debería pasar con AUDIENCIAS_EN_PROCESOS = SI): _leerCupos la crea con sus columnas.
  const b = cargar(ARCHIVOS(), null);
  const texto = b.fn('cargarAudienciasImportadas')();
  assert.match(texto, /^Carga: AUDIENCIAS_FUTURAS: 0 cupos ya en la hoja · 8 a cargar · cargadas 8/);
  assert.deepEqual(b.hojas.AUDIENCIAS[0].slice(0, 19), AUD);
  assert.equal(b.hojas.AUDIENCIAS.length, 1 + 8);
});

T('cargarAudienciasImportadas: con el candado ocupado no corre', () => {
  const { fn, hojas } = cargar(ARCHIVOS(), CUPOS, { ocupado: true });
  assert.throws(() => fn('cargarAudienciasImportadas')(), /El sistema está ocupado guardando/);
  assert.deepEqual(ids(hojas), CUPOS.map(c => c.ID_CUPO));
});
