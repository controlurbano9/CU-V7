'use strict';
// Pruebas de marcarPendienteRevisado ([SEC:ProcesosHojas] del backend, 2026-12-21): un dato del Excel que el
// importador no pudo leer (PENDIENTES_IMPORTACION) queda revisado. Mismo arnés de hoja falsa que
// tests/procesos-carga-backend.test.js (el backend se carga por sección con CU_UNIFICADO), con el Sheets v4
// falso de tests/procesos-hojas-backend.test.js porque la escritura va por _procEscribirTodo.
// Nunca usar aquí los CSV de herramientas/importador-procesos/salida: tienen datos personales.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const PF = require('./procesos-fuente');
const disponible = PF.hayBackend();
const T = disponible ? test : test.skip;

// Hoja falsa: cada hoja es una matriz de textos. Devuelve lo mismo por getValues y getDisplayValues.
function sheetFalso() {
  const hojas = {};
  const hoja = nombre => {
    const m = hojas[nombre];
    const ws = {
      getLastRow: () => m.length, getLastColumn: () => (m[0] || []).length, getMaxRows: () => 1000, setFrozenRows() {},
      getSheetId: () => nombre,
      getDataRange: () => ws.getRange(1, 1, m.length, (m[0] || []).length),
      getRange: (fila, col, nf, nc) => {
        nf = nf || 1; nc = nc || 1;
        const leer = () => Array.from({ length: nf }, (_, i) => Array.from({ length: nc }, (_, j) => String((m[fila - 1 + i] || [])[col - 1 + j] ?? '')));
        const r = {
          setFontWeight: () => r, setNumberFormat: () => r,
          getDisplayValues: leer, getValues: leer,
          setValues: v => { v.forEach((f, i) => { const x = m[fila - 1 + i] || (m[fila - 1 + i] = []); f.forEach((c, j) => { x[col - 1 + j] = c; }); }); return r; }
        };
        return r;
      }
    };
    return ws;
  };
  return { hojas, ss: { getId: () => 'x', getSheetByName: n => (hojas[n] ? hoja(n) : null), insertSheet: n => { hojas[n] = []; return hoja(n); } } };
}

const dos = n => String(n).padStart(2, '0');
const ENC_PEND = ['ID', 'PROCESO', 'CAMPO', 'MOTIVO', 'ORIGINAL', 'HOJA_ORIGEN', 'FILA_ORIGEN', 'REVISADO_POR', 'REVISADO_EN'];

// Mundo con la hoja de pendientes ya cargada (la crea cargarProcesosImportados). `log` recibe lo que
// _procLog manda a registrarLog; `lotes`, los lotes de Sheets v4 (las escrituras de procesos).
function cargar(filas, opts = {}) {
  const sh = sheetFalso();
  if (filas) sh.hojas.PENDIENTES_IMPORTACION = [(opts.enc || ENC_PEND).slice()].concat(filas.map(f => f.slice()));
  const props = Object.assign({ PROCESOS_SHEET_ID: 'x' }, opts.props || {});
  const lotes = [], log = [];
  const Sheets = { Spreadsheets: { batchUpdate: body => {
    lotes.push(body.requests);
    body.requests.forEach(r => {
      if (!r.updateCells) throw new Error('pedido desconocido: ' + Object.keys(r)[0]);
      const celdas = r.updateCells.rows[0].values;
      celdas.forEach(c => assert.equal(c.userEnteredFormat.numberFormat.type, 'TEXT', 'todo como texto'));
      sh.hojas.PENDIENTES_IMPORTACION[r.updateCells.start.rowIndex] = celdas.map(c => c.userEnteredValue.stringValue);
    });
  } } };
  const ctx = vm.createContext({
    Logger: { log: x => log.push('LOGGER: ' + x) },
    Sheets: opts.sinSheets ? undefined : Sheets, SHEETS_ID: 'visitas', HOJA_AUDIENCIAS: 'AUDIENCIAS',
    registrarLog: (ss, quien, accion) => { log.push(quien + ' | ' + accion); },
    SpreadsheetApp: { openById: () => sh.ss, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => !opts.ocupado, releaseLock() {} }) },
    Utilities: {
      getUuid: () => 'u',
      formatDate: (d, tz, f) => f.replace('yyyy', d.getFullYear()).replace('MM', dos(d.getMonth() + 1)).replace('dd', dos(d.getDate()))
        .replace('HH', dos(d.getHours())).replace('mm', dos(d.getMinutes())).replace('ss', dos(d.getSeconds()))
    }
  });
  ['procesos_reglas.js', 'procesos_hojas.js'].forEach(f => vm.runInContext(PF.fuente(f), ctx, { filename: f }));
  return { fn: n => vm.runInContext(n, ctx), hojas: sh.hojas, lotes, log };
}

const AUTH = { usuario: { nombre: 'DANIEL PEDRAZA', rol: 'ADMIN' } };
const json = x => JSON.parse(JSON.stringify(x === undefined ? null : x));
const FILAS = [
  ['IMP-N00001', 'IMP-P00001', 'FECHA_RADICADO', 'no es una fecha', '32/13/2026', 'PROCESOS', '88', '', ''],
  ['IMP-N00002', 'IMP-P00001', 'DECISION', 'se abstiene sin motivo', 'se abstiene', 'PROCESOS', '88', '', ''],
  ['IMP-N00003', 'IMP-P00002', 'NUMERALES', 'literal sin número', 'A-', 'PROCESOS', '91', 'ANA', '14/12/2026 09:10'],
];

test('procesos-pendientes-backend: el backend está', { skip: disponible ? false : 'apps_script_unificado.js no está en esta copia' }, () => {
  assert.ok(disponible);
});

T('marcarPendienteRevisado: escribe REVISADO_POR y REVISADO_EN como texto en la fila del ID, sin tocar lo demás, y deja la línea del log', () => {
  const { fn, hojas, lotes, log } = cargar(FILAS);
  const r = json(fn('marcarPendienteRevisado')({ id: 'IMP-N00002' }, AUTH));
  assert.equal(r.ok, true);
  assert.equal(r.pendiente.REVISADO_POR, 'DANIEL PEDRAZA');
  assert.match(r.pendiente.REVISADO_EN, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/, 'dd/MM/yyyy HH:mm');
  const enc = hojas.PENDIENTES_IMPORTACION[0], fila = hojas.PENDIENTES_IMPORTACION[2];
  assert.equal(fila[enc.indexOf('ID')], 'IMP-N00002');
  assert.equal(fila[enc.indexOf('CAMPO')], 'DECISION');
  assert.equal(fila[enc.indexOf('ORIGINAL')], 'se abstiene');
  assert.equal(fila[enc.indexOf('FILA_ORIGEN')], '88');
  assert.equal(fila[enc.indexOf('REVISADO_POR')], 'DANIEL PEDRAZA', 'por nombre de columna');
  assert.match(fila[enc.indexOf('REVISADO_EN')], /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
  assert.equal(hojas.PENDIENTES_IMPORTACION[1][enc.indexOf('REVISADO_EN')], '', 'la otra fila no se toca');
  assert.equal(hojas.PENDIENTES_IMPORTACION.length, 4, 'no agrega filas');
  assert.equal(lotes.length, 1);
  assert.equal(lotes[0][0].updateCells.start.rowIndex, 2, 'reescribe la fila 3 (0-based)');
  assert.ok(log.some(l => l === 'DANIEL PEDRAZA | Procesos: revisó el dato importado IMP-N00002 (DECISION) del proceso IMP-P00001'), log.join('\n'));
});

T('marcarPendienteRevisado: idempotente (ya revisado → ok sin reescribir ni volver a dejar log) y listarProcesos deja de devolverlo', () => {
  const { fn, lotes, log } = cargar(FILAS);
  const antes = json(fn('listarProcesos')({}, AUTH));
  assert.deepEqual(antes.pendientes['IMP-P00001'].map(p => p.ID), ['IMP-N00001', 'IMP-N00002']);
  assert.equal(antes.pendientes['IMP-P00002'], undefined, 'la fila 3 ya estaba revisada: no sale');
  const ya = json(fn('marcarPendienteRevisado')({ id: 'IMP-N00003' }, AUTH));
  assert.equal(ya.ok, true);
  assert.equal(ya.yaEstaba, true);
  assert.equal(ya.pendiente.REVISADO_POR, 'ANA', 'conserva quien la revisó');
  assert.equal(lotes.length, 0, 'ya revisado: no escribe');
  assert.equal(json(fn('marcarPendienteRevisado')({ id: 'IMP-N00001' }, AUTH)).ok, true);
  assert.equal(lotes.length, 1);
  const logLen = log.length;
  assert.equal(json(fn('marcarPendienteRevisado')({ id: 'IMP-N00001' }, AUTH)).yaEstaba, true);
  assert.equal(lotes.length, 1, 'la segunda vez no reescribe');
  assert.equal(log.length, logLen, 'ni vuelve a dejar log');
  const despues = json(fn('listarProcesos')({}, AUTH));
  assert.deepEqual(despues.pendientes['IMP-P00001'].map(p => p.ID), ['IMP-N00002']);
  // Las columnas en otro orden en la hoja: se encuentra por nombre igual.
  assert.equal(fn('_procFilaDesdeObjeto')(['REVISADO_EN', 'ID', 'REVISADO_POR'], { ID: 'x', REVISADO_POR: 'a', REVISADO_EN: 'b' }).join(','), 'b,x,a');
});

T('marcarPendienteRevisado: ID inexistente, sin id, hoja que no existe o sin las columnas → ok:false con mensaje claro y sin escribir', () => {
  const a = cargar(FILAS);
  const r1 = json(a.fn('marcarPendienteRevisado')({ id: 'IMP-N99999' }, AUTH));
  assert.equal(r1.ok, false); assert.match(r1.error, /IMP-N99999|no está en la hoja/);
  assert.equal(a.lotes.length, 0);
  const r2 = json(a.fn('marcarPendienteRevisado')({}, AUTH));
  assert.equal(r2.ok, false); assert.match(r2.error, /Falta el dato/);
  const r2b = json(a.fn('marcarPendienteRevisado')(null, AUTH));
  assert.equal(r2b.ok, false); assert.match(r2b.error, /Falta el dato/);
  const b = cargar(null);
  const r3 = json(b.fn('marcarPendienteRevisado')({ id: 'IMP-N1' }, AUTH));
  assert.equal(r3.ok, false); assert.match(r3.error, /no existe la hoja/);
  assert.equal(b.hojas.PENDIENTES_IMPORTACION, undefined, 'no crea la hoja');
  const c = cargar(FILAS, { enc: ['ID', 'PROCESO', 'CAMPO', 'MOTIVO', 'ORIGINAL', 'HOJA_ORIGEN', 'FILA_ORIGEN'] });
  const r4 = json(c.fn('marcarPendienteRevisado')({ id: 'IMP-N00001' }, AUTH));
  assert.equal(r4.ok, false); assert.match(r4.error, /REVISADO_POR y REVISADO_EN/);
  assert.equal(c.lotes.length, 0);
});

T('marcarPendienteRevisado: con el candado ocupado responde el aviso de ocupado, sin escribir; sin Sheets v4 tampoco guarda', () => {
  const { fn, lotes } = cargar(FILAS, { ocupado: true });
  const r = json(fn('marcarPendienteRevisado')({ id: 'IMP-N00001' }, AUTH));
  assert.equal(r.ok, false); assert.match(r.error, /ocupado/);
  assert.equal(lotes.length, 0);
  const d = cargar(FILAS, { sinSheets: true });
  const r2 = json(d.fn('marcarPendienteRevisado')({ id: 'IMP-N00001' }, AUTH));
  assert.equal(r2.ok, false); assert.match(r2.error, /servicio avanzado de Sheets/);
  assert.equal(d.hojas.PENDIENTES_IMPORTACION[1][ENC_PEND.indexOf('REVISADO_EN')], '', 'no quedó a medias');
});

T('doPost: el case marcarPendienteRevisado exige procesosGestionar y está junto a case listarProcesos', { skip: disponible ? false : 'backend no está' }, () => {
  const src = fs.readFileSync(PF.UNIFICADO, 'utf8');
  const caso = /case 'marcarPendienteRevisado':\s*\n\s*resultado = _exigePermiso\(auth, 'procesosGestionar'\) \|\| marcarPendienteRevisado\(datos, auth\);\s*\n\s*break;/.exec(src);
  assert.ok(caso, 'falta el case en doPost');
  const listar = src.indexOf("case 'listarProcesos':");
  assert.ok(listar > 0 && Math.abs(listar - caso.index) < 1500, 'debe estar al lado de case listarProcesos');
  // Solo el case real cuenta (la copia de referencia en la cabecera de ProcesosHojas va como comentario).
  assert.equal((src.match(/^\s*case 'marcarPendienteRevisado':/gm) || []).length, 1, 'un solo case en doPost');
});
