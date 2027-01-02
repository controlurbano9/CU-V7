'use strict';
// Pruebas de la capa de datos de «Procesos» (../../procesos_hojas.js), que usa las reglas de
// ../../procesos_reglas.js. Se cargan los dos con vm en el mismo contexto, como en Apps Script.
// Lo puro se prueba directo; las acciones, con un Sheet falso en memoria.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RAIZ = path.join(__dirname, '..', '..');
const ARCHIVOS = ['procesos_reglas.js', 'procesos_hojas.js'];
const PF = require('./procesos-fuente');
const disponible = PF.hayBackend();

// Sheet falso: cada hoja es una matriz de textos.
function sheetFalso() {
  const hojas = {};
  const hoja = nombre => {
    const m = hojas[nombre];
    const ws = {
      _m: m,
      getSheetId: () => nombre,
      getLastRow: () => m.length,
      getLastColumn: () => (m[0] || []).length,
      getMaxRows: () => 1000,
      setFrozenRows() {},
      deleteRow: f => { m.splice(f - 1, 1); },
      getDataRange: () => ws.getRange(1, 1, m.length, (m[0] || []).length),
      getRange: (fila, col, nf, nc) => {
        nf = nf || 1; nc = nc || 1;
        const r = {
          setFontWeight: () => r,
          setNumberFormat: () => r,
          getDisplayValues: () => {
            const out = [];
            for (let i = 0; i < nf; i++) {
              const f = m[fila - 1 + i] || [];
              out.push(Array.from({ length: nc }, (_, j) => (f[col - 1 + j] === undefined ? '' : String(f[col - 1 + j]))));
            }
            return out;
          },
          getValues: () => r.getDisplayValues(),
          getValue: () => r.getDisplayValues()[0][0],
          setValue: v => r.setValues([[v]]),
          setValues: v => {
            for (let i = 0; i < v.length; i++) {
              const f = m[fila - 1 + i] || (m[fila - 1 + i] = []);
              for (let j = 0; j < v[i].length; j++) f[col - 1 + j] = v[i][j];
            }
            return r;
          }
        };
        return r;
      }
    };
    return ws;
  };
  return {
    hojas,
    ss: {
      getId: () => 'x',
      getSheetByName: n => (hojas[n] ? hoja(n) : null),
      insertSheet: n => { hojas[n] = []; return hoja(n); }
    }
  };
}

const BD = ['ATENCION PQR', 'RADICADO', 'ID_VISITA', 'EXPEDIENTE', 'RADICADOS REITERADOS', 'ESTADO VISITA', 'N° ORDEN DE POLICIA', 'DIRECCION INFRACCION'];
function ayudas() {
  const s = fs.readFileSync(PF.UNIFICADO, 'utf8');
  return ['_colIndex', '_normRadicadoFila', '_esRadicadoCasoBD', '_tokensReiterados', '_expedienteValido', '_escribirExpediente', '_normOrdenPolicia', '_procMinutosHoraAud', '_normNombre']
    .map(n => { const i = s.indexOf('\nfunction ' + n + '('); assert.ok(i > 0, n); return s.slice(i, s.indexOf('\n}', i) + 2); }).join('\n');
}

function cargar(opts) {
  const o = opts || {};
  const sh = sheetFalso();
  let uuid = 0;
  const props = Object.assign({ PROCESOS_SHEET_ID: 'x', PROCESOS_NUMERO_PISO: '2025-09-900' }, o.props || {});
  // Sheets v4 falso: aplica el lote sobre copias y solo al final las deja (todo o nada).
  const lotes = [];
  const Sheets = { Spreadsheets: { batchUpdate: (body) => {
    if (o.fallaLote) throw new Error('falla simulada del lote');
    lotes.push(body.requests);
    const copia = {};
    Object.keys(sh.hojas).forEach(n => { copia[n] = sh.hojas[n].map(f => f.slice()); });
    const texto = c => c.values.map(x => x.userEnteredValue.stringValue);
    body.requests.forEach(r => {
      if (r.updateCells) { const m = copia[r.updateCells.start.sheetId]; m[r.updateCells.start.rowIndex] = texto(r.updateCells.rows[0]); }
      else if (r.deleteDimension) { const d = r.deleteDimension.range; copia[d.sheetId].splice(d.startIndex, d.endIndex - d.startIndex); }
      else if (r.appendCells) { r.appendCells.rows.forEach(f => copia[r.appendCells.sheetId].push(texto(f))); }
      else throw new Error('pedido desconocido');
    });
    Object.keys(copia).forEach(n => { sh.hojas[n].length = 0; copia[n].forEach(f => sh.hojas[n].push(f)); });
  } } };
  const ctx = vm.createContext({
    Logger: { log() {} },
    Sheets: o.sinSheets ? undefined : Sheets,
    SpreadsheetApp: { openById: () => sh.ss, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => !o.ocupado, releaseLock() {} }) },
    Utilities: {
      getUuid: () => 'id' + (++uuid),
      // Hora fija: lunes 14/12/2026 a las 10:00.
      formatDate: (d, tz, f) => f === 'dd/MM/yyyy' ? '14/12/2026' : f === 'yyyy' ? '2026' : '14/12/2026 10:00:0' + (uuid % 10)
    }
  });
  // BD VISITAS (en el mismo libro falso) y lo del Apps Script que usa el cruce con las visitas.
  sh.hojas['BD VISITAS'] = [BD].concat((o.visitas || []).map(v => BD.map(c => v[c] || '')));
  vm.runInContext("var SHEETS_ID = 'x', HOJA_BD = 'BD VISITAS', ESTADO_REITERADO = 'REITERADO';\n" + ayudas(), ctx, { filename: 'ayudas.js' });
  ARCHIVOS.forEach(f => vm.runInContext(PF.fuente(f), ctx, { filename: f }));
  return { fn: n => vm.runInContext(n, ctx), sh, lotes };
}

const json = x => JSON.parse(JSON.stringify(x === undefined ? null : x));
const AUTH = { usuario: { nombre: 'DANIEL PEDRAZA', rol: 'ADMIN' } };
const CTX = () => { let n = 0; return { hoy: '14/12/2026', ahora: '14/12/2026 10:00:00', quien: 'DANIEL', anio: '2026', piso: '2025-09-900', id: () => 'n' + (++n) }; };
const VISITA = {
  idVisita: 'v-1', fechaRadicado: '02/11/2026', fechaVisita: '20/11/2026', direccion: 'CR 56 # 22-15', barrio: 'Zamora',
  comuna: '8', hechos: 'Construcción de un cuarto piso sin licencia.',
  quejosos: [{ NOMBRE: 'Quejosa de prueba' }], infractores: [{ NOMBRE: 'Citado de prueba', DOCUMENTO: '123' }]
};

test('procesos-hojas: los dos archivos existen', { skip: disponible ? false : 'procesos_*.js no están (solo en PROYECTO CODE)' }, () => {
  assert.ok(disponible);
});

const T = disponible ? test : test.skip;

T('_procFilaDesdeObjeto: orden de la hoja, vacíos en lo que falta', () => {
  const { fn } = cargar();
  assert.deepEqual(json(fn('_procFilaDesdeObjeto')(['ID', 'TIPO', 'CARPETA'], { TIPO: 'Proceso', ID: 'a', OTRO: 'x' })), ['a', 'Proceso', '']);
  const objs = json(fn('_procObjetosDesdeValores')([['ID', 'tipo'], ['a', 'Proceso'], ['', ''], ['b', 'Remitido']]));
  assert.deepEqual(objs, [{ _fila: 2, ID: 'a', TIPO: 'Proceso' }, { _fila: 4, ID: 'b', TIPO: 'Remitido' }]);
});

T('_procMotivoNoAbrir: carpeta solo en proceso, sin repetir; radicado sin repetir', () => {
  const { fn } = cargar();
  const m = fn('_procMotivoNoAbrir');
  const hay = [{ TIPO: 'Proceso', RADICADO: '20261099003', CARPETA: '1310' }, { TIPO: 'Remitido', RADICADO: '20261000001' }];
  const base = { radicado: '20261095512', tipo: 'Proceso', carpeta: '1318', sustanciador: 'Víctor' };
  assert.equal(m(base, hay), '');
  assert.equal(m(Object.assign({}, base, { carpeta: '1310' }), hay), 'Esa carpeta ya está usada.');
  assert.equal(m(Object.assign({}, base, { carpeta: '' }), hay), 'Falta el número de carpeta.');
  assert.equal(m(Object.assign({}, base, { fechaAudiencia: '15/12/2026', hoy: '14/12/2026' }), hay), 'La primera audiencia no puede ser después de hoy.');
  assert.equal(m(Object.assign({}, base, { fechaAudiencia: '2026-12-14', hoy: '14/12/2026' }), hay), 'La fecha de la primera audiencia va como dd/mm/aaaa.');
  assert.equal(m(Object.assign({}, base, { fechaAudiencia: '14/12/2026', hoy: '14/12/2026' }), hay), '');
  assert.equal(m(Object.assign({}, base, { radicado: '20261099003' }), hay), 'Ese radicado ya tiene proceso (Exp. 1310).');
  assert.equal(m(Object.assign({}, base, { radicado: '2026109' }), hay).slice(0, 26), 'El radicado debe tener 11 ');
  // Sin infracción no pide carpeta; remitido y después proceso es válido (dos desenlaces).
  assert.equal(m({ radicado: '20261095512', tipo: 'Sin infracción' }, hay), '');
  assert.equal(m(Object.assign({}, base, { radicado: '20261000001' }), hay), '');
  assert.equal(m({ radicado: '20261000001', tipo: 'Remitido', dependencia: 'Espacio público' }, hay), 'Ese radicado ya está registrado como «Remitido».');
  assert.equal(m({ radicado: '20261095512', tipo: 'Remitido' }, hay), 'Falta la dependencia a la que se remite.');
});

T('_procArmarApertura: actuaciones y personas que trae la visita', () => {
  const { fn } = cargar();
  const r = json(fn('_procArmarApertura')({ radicado: '20261095512', tipo: 'Proceso', carpeta: '1318', sustanciador: 'Víctor', datosVisita: VISITA }, CTX()));
  assert.equal(r.proceso.CARPETA, '1318');
  assert.equal(r.proceso.ESTADO, 'Abierto');
  assert.equal(r.proceso.CARPETA_EN, 'Archivo');
  assert.equal(r.proceso.HECHOS, VISITA.hechos);
  assert.deepEqual(r.actuaciones.map(a => a.TIPO), ['Radicado', 'Visita técnica', 'Apertura del proceso', 'Movimiento de carpeta']);
  assert.ok(r.actuaciones.every(a => a.PROCESO === r.proceso.ID && !a.NUMERO_ACTO));
  assert.deepEqual(r.personas.map(p => [p.ROL, p.NOMBRE, p.ORIGEN]), [['Quejoso', 'Quejosa de prueba', 'Visita'], ['Presunto infractor', 'Citado de prueba', 'Visita']]);
  const s = json(fn('_procArmarApertura')({ radicado: '20261095512', tipo: 'Sin infracción' }, CTX()));
  assert.equal(s.proceso.CARPETA, '');
  assert.equal(s.proceso.ESTADO, 'Cerrado');
  assert.deepEqual(s.actuaciones, []);
});

T('_procAsignarNumeros: seguidos, sin la letra, con piso', () => {
  const { fn } = cargar();
  const a = fn('_procAsignarNumeros');
  assert.deepEqual(json(a([{}, {}, {}], [0, 2], ['2026-09-120', '2026-09-121R', '2025-09-900'], '2026')), ['2026-09-122', '', '2026-09-123']);
  assert.deepEqual(json(a([{}], [0], ['2026-09-120'], '2026', '2026-09-449')), ['2026-09-450']);
  assert.deepEqual(json(a([{}], [0], [], '2027')), ['2027-09-001']);
});

const PROC = { _fila: 2, ID: 'p1', TIPO: 'Proceso', CARPETA: '1310', RADICADO: '20261099003', NUMERALES: 'A-4', DECISION: 'Multa', VALOR_MULTA: '$ 14.300.000', MODIFICADO_EN: 'v1' };
const AUD = { _fila: 2, ID: 'a1', PROCESO: 'p1', TIPO: 'Audiencia', FECHA: '11/12/2026', RESULTADO: 'Se realizó' };

T('_procPlanGuardar: conflicto si otro cambió el proceso', () => {
  const { fn } = cargar();
  const r = json(fn('_procPlanGuardar')({ conocido: 'v0', nuevas: [] }, { proceso: PROC, actuaciones: [], personas: [] }, CTX()));
  assert.equal(r.conflicto, true);
});

T('_procPlanGuardar: una cita, una sola audiencia anotada, también entre expedientes', () => {
  const { fn } = cargar();
  if (!fn('_procPlanGuardar').toString().includes('cuposAnotados')) return;   // backend anterior a la etapa 3
  const plan = (nuevas, guardadas) => json(fn('_procPlanGuardar')({ conocido: 'v1', nuevas }, { proceso: PROC, actuaciones: guardadas, personas: [] }, CTX()));
  const nueva = { TIPO: 'Audiencia', FECHA: '11/12/2026', HORA: '9:00AM', RESULTADO: 'Se realizó', ID_CUPO: 'c1' };
  const mia = Object.assign({}, AUD, { ID_CUPO: 'c1' });
  assert.equal(plan([nueva], []).error, undefined);
  assert.match(plan([nueva], [mia]).error, /ya está anotada\. Para corregirla, cambia la que ya está/);
  assert.match(plan([nueva], [Object.assign({}, mia, { PROCESO: 'p9' })]).error, /ya está anotada en otro expediente/);
  assert.match(plan([nueva, nueva], []).error, /ya está anotada\./);
  assert.equal(plan([{ ID: 'a1', RESULTADO: 'Suspendida' }], [mia]).error, undefined, 'corregir la que está sí se puede');
  const sinCupo = Object.assign({}, nueva, { ID_CUPO: '' });
  assert.equal(plan([sinCupo], [AUD]).error, undefined, 'sin cupo no se compara por día y hora');
  // Dos importadas con el mismo cupo no impiden guardar otra cosa.
  const doble = [mia, Object.assign({}, mia, { ID: 'a2', _fila: 3 })];
  assert.equal(plan([{ TIPO: 'Citación', FECHA: '14/12/2026', DETALLE: 'x' }], doble).error, undefined);
});

T('_procPlanGuardar: la notificación de segunda instancia no es anterior a la resolución', () => {
  const { fn } = cargar();
  if (!fn('_procPlanGuardar').toString().includes('cuposAnotados')) return;
  const plan = (nuevas, guardadas) => json(fn('_procPlanGuardar')({ conocido: 'v1', nuevas }, { proceso: PROC, actuaciones: guardadas || [], personas: [] }, CTX())).error;
  const res = { ID: 'r', PROCESO: 'p1', TIPO: 'Resolución de segunda instancia', FECHA: '10/12/2026', RESULTADO: 'Confirma' };
  const not = (f, o) => Object.assign({ TIPO: 'Notificación de segunda instancia', FECHA: f }, o);
  assert.match(plan([not('09/12/2026')], [res]), /no puede ser anterior a la resolución \(10\/12\/2026\)/);
  assert.equal(plan([not('10/12/2026')], [res]), undefined);
  assert.match(plan([{ TIPO: 'Notificación', FECHA: '09/12/2026', DETALLE: 'De la segunda instancia' }], [res]), /anterior/);
  assert.match(plan([{ TIPO: res.TIPO, FECHA: res.FECHA, RESULTADO: 'Confirma' }, not('09/12/2026')]), /anterior/, 'las dos en el mismo guardado');
  // La resolución que llega después de una notificación mal fechada sí entra: la fecha guardada no se puede corregir.
  assert.equal(plan([{ TIPO: res.TIPO, FECHA: res.FECHA, RESULTADO: 'Confirma' }], [Object.assign({ ID: 'n', PROCESO: 'p1' }, not('09/12/2026'))]), undefined);
  // Una importada al revés no impide guardar otra cosa.
  assert.equal(plan([{ TIPO: 'Citación', FECHA: '14/12/2026', DETALLE: 'x' }], [res, Object.assign({ ID: 'n', PROCESO: 'p1' }, not('09/12/2026'))]), undefined);
});

T('_procPlanGuardar: las actas ya no reciben número (es del proceso); la decisión queda en el proceso', () => {
  const { fn } = cargar();
  const dados = [{ ID: 'x', PROCESO: 'p9', TIPO: 'Acta de audiencia', NUMERO_ACTO: '2026-09-200' }];
  const r = json(fn('_procPlanGuardar')({
    conocido: 'v1',
    nuevas: [{ TIPO: 'Acta de audiencia', FECHA: '14/12/2026', DECISION: ['multa', 'demolicion'] },
             { TIPO: 'Citación', FECHA: '14/12/2026', DETALLE: 'Al presunto infractor' },
             { TIPO: 'Acta de audiencia', FECHA: '14/12/2026' }]
  }, { proceso: PROC, actuaciones: dados.concat([AUD]), personas: [] }, CTX()));
  assert.equal(r.error, undefined, r.error);
  assert.deepEqual(r.nuevas.map(a => a.NUMERO_ACTO || ''), ['', '', '']);
  assert.ok(r.nuevas.every(a => a.PROCESO === 'p1' && a.RADICADO === PROC.RADICADO));
  assert.equal(r.proceso.DECISION, 'Multa especial por infracción urbanística / Demolición de obra');
  assert.equal(r.proceso.ACTA_DECISION, r.nuevas[0].ID);
  assert.equal(r.proceso.MODIFICADO_EN, '14/12/2026 10:00:00');
});

T('_procPlanGuardar: la duplicidad lleva el número de orden del proceso; la ejecutoria no recibe número', () => {
  const { fn } = cargar();
  const con = { ID: 'c1', PROCESO: 'p1', TIPO: 'Concesión del término de 60 días', FECHA: '01/09/2026' };
  const lote = { conocido: 'v1', nuevas: [{ TIPO: 'Acta de ejecutoria', FECHA: '14/12/2026' }, { TIPO: 'Duplicidad de la multa', FECHA: '14/12/2026' }] };
  const r = json(fn('_procPlanGuardar')(lote, { proceso: Object.assign({}, PROC, { NUMERO_ORDEN: '2026-09-120' }), actuaciones: [con], personas: [] }, CTX()));
  assert.equal(r.error, undefined, r.error);
  assert.deepEqual(r.nuevas.map(a => [a.TIPO, a.NUMERO_ACTO || '', a.NUMERO_EN || '']),
    [['Acta de ejecutoria', '', ''], ['Duplicidad de la multa', '2026-09-120', '']]);
  // Sin número en el proceso ni en sus actuaciones: no se guarda.
  assert.match(json(fn('_procPlanGuardar')(lote, { proceso: PROC, actuaciones: [con], personas: [] }, CTX())).error, /no tiene número de orden/);
});

T('_procPlanGuardar: una actuación guardada se completa pero su tipo y su número no cambian', () => {
  const { fn } = cargar();
  const acta = { _fila: 3, ID: 'a2', PROCESO: 'p1', TIPO: 'Acta de audiencia', FECHA: '11/12/2026', NUMERO_ACTO: '2026-09-150' };
  const r = json(fn('_procPlanGuardar')({
    conocido: 'v1', nuevas: [{ ID: 'a2', TIPO: 'Otra', NUMERO_ACTO: '2026-09-999', DETALLE: 'Firmada' }]
  }, { proceso: PROC, actuaciones: [AUD, acta], personas: [] }, CTX()));
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.actualizaciones[0].TIPO, 'Acta de audiencia');
  assert.equal(r.actualizaciones[0].NUMERO_ACTO, '2026-09-150');
  assert.equal(r.actualizaciones[0].DETALLE, 'Firmada');
  assert.deepEqual(r.nuevas, []);
});

T('_procPlanGuardar: si una regla falla no se arma nada', () => {
  const { fn } = cargar();
  const r = json(fn('_procPlanGuardar')({ conocido: 'v1', nuevas: [{ TIPO: 'Citación', FECHA: '' }, { TIPO: 'Acta de audiencia', FECHA: '14/12/2026' }] },
    { proceso: PROC, actuaciones: [AUD], personas: [] }, CTX()));
  assert.equal(r.error, 'Citación: escribe la fecha.');
  assert.equal(r.nuevas, undefined);
});

T('_procPlanPersonas: apoderado con a quién representa; quitar; nombre obligatorio', () => {
  const { fn } = cargar();
  const p = fn('_procPlanPersonas');
  const guard = [{ _fila: 2, ID: 'q1', PROCESO: 'p1', ROL: 'Quejoso', NOMBRE: 'Ana' }, { _fila: 3, ID: 'i1', PROCESO: 'p1', ROL: 'Presunto infractor', NOMBRE: 'Constructora' },
                 { _fila: 4, ID: 'z1', PROCESO: 'p2', ROL: 'Quejoso', NOMBRE: 'De otro proceso' }];
  const r = json(p(guard, [
    { ID: 'i1', ROL: 'Presunto infractor', NOMBRE: 'Constructora', apoderado: { NOMBRE: 'Laura', TARJETA_PROFESIONAL: '254871' } },
    { ROL: 'Quejoso', NOMBRE: 'Pedro' }
  ], 'p1', CTX()));
  assert.deepEqual(r.agregar.map(x => [x.ROL, x.NOMBRE, x.REPRESENTA, x.ORIGEN]), [['Apoderado', 'Laura', 'i1', 'A mano'], ['Quejoso', 'Pedro', '', 'A mano']]);
  assert.equal(r.agregar[0].TARJETA_PROFESIONAL, '254871');
  assert.deepEqual(r.actualizar, [], 'la persona que no cambió no se reescribe');
  assert.deepEqual(r.quitar, [2], 'Ana no volvió: se quita; la del otro proceso no se toca');
  assert.equal(json(p(guard, [{ ROL: 'Quejoso', NOMBRE: 'Ana', apoderado: { NOMBRE: '' } }], 'p1', CTX())).error, 'Apoderado de Ana: escribe el nombre o quítalo.');
  assert.equal(json(p(guard, [{ ROL: 'Quejoso', NOMBRE: ' ' }], 'p1', CTX())).error, 'Quejoso: escribe el nombre o quítalo.');
});

T('_procPlanGuardar: en un proceso no se quitan todos los presuntos infractores', () => {
  const { fn } = cargar();
  const pers = [{ _fila: 2, ID: 'i1', PROCESO: 'p1', ROL: 'Presunto infractor', NOMBRE: 'Constructora' }];
  const r = json(fn('_procPlanGuardar')({ conocido: 'v1', nuevas: [], personas: [{ ROL: 'Quejoso', NOMBRE: 'Ana' }] },
    { proceso: PROC, actuaciones: [], personas: pers }, CTX()));
  assert.match(r.error, /al menos un presunto infractor/);
});

T('pedirOrdenVisita: el visitador pide la suspensión en campo; un caso lleva un solo número', () => {
  const { fn } = cargar({ props: { PROCESOS_NUMERO_PISO: '2026-09-449' } });
  const ab = json(fn('abrirProceso')({ radicado: '20261095512', tipo: 'Proceso', carpeta: '1318', sustanciador: 'Víctor', datosVisita: VISITA }, AUTH));
  assert.equal(ab.proceso.NUMERO_ORDEN, '2026-09-450');
  const e = json(fn('pedirOrdenVisita')({ radicado: '20261095512' }, AUTH));
  assert.equal(e.ok, true, e.error);
  assert.equal(e.existente, 'expediente');
  assert.equal(e.numero, '2026-09-450', 'con expediente: el del proceso');
  assert.equal(e.carpeta, '1318');

  const n1 = json(fn('pedirOrdenVisita')({ radicado: '2026 1097730', requestId: 'V-1' }, AUTH));
  assert.equal(n1.ok, true, n1.error);
  assert.equal(n1.numero, '2026-09-451');
  assert.equal(n1.radicado, '20261097730');
  assert.equal(n1.existente, undefined);
  const n2 = json(fn('pedirOrdenVisita')({ radicado: '20261097730', requestId: 'V-1' }, AUTH));
  assert.equal(n2.deduplicado, true, 'el reintento devuelve el mismo');
  assert.equal(n2.numero, '2026-09-451');
  const n3 = json(fn('pedirOrdenVisita')({ radicado: '20261097730' }, AUTH));
  assert.equal(n3.existente, 'suspension', 'otra visita del caso: el que ya tiene');
  assert.equal(n3.numero, '2026-09-451');
  assert.equal(n3.tipo, 'Suspensión en campo');

  const o = json(fn('pedirOrdenVisita')({ oficio: true, requestId: 'V-2' }, AUTH));
  assert.equal(o.ok, true, o.error);
  assert.equal(o.numero, '2026-09-452');
  assert.equal(o.radicado, 'OFICIO-2026-09-452', 'en oficio el radicado se forma con el número');

  assert.match(json(fn('pedirOrdenVisita')({}, AUTH)).error, /Escribe el radicado/);
  assert.match(json(fn('pedirOrdenVisita')({ radicado: 'CL 45 # 50-12' }, AUTH)).error, /radicado debe tener/);

  // El expediente que se abra después toma el número pedido en la visita.
  const ab2 = json(fn('abrirProceso')({ radicado: '20261097730', tipo: 'Proceso', carpeta: '1320', sustanciador: 'Víctor' }, AUTH));
  assert.equal(ab2.proceso.NUMERO_ORDEN, '2026-09-451');
  const ab3 = json(fn('abrirProceso')({ radicado: 'OFICIO-2026-09-452', tipo: 'Proceso', carpeta: '1321', sustanciador: 'Víctor' }, AUTH));
  assert.equal(ab3.proceso.NUMERO_ORDEN, '2026-09-452');

  const sin = cargar({ props: { PROCESOS_NUMERO_PISO: '' } });
  assert.match(json(sin.fn('pedirOrdenVisita')({ radicado: '20261097739' }, AUTH)).error, /falta fijar el arranque/);
});

T('acciones: abrir da el número del proceso, guardar no da números, la suspensión pasa al expediente', () => {
  const { fn, sh } = cargar({ props: { PROCESOS_NUMERO_PISO: '2026-09-449' } });
  const ab = json(fn('abrirProceso')({ radicado: '20261095512', tipo: 'Proceso', carpeta: '1318', sustanciador: 'Víctor', datosVisita: VISITA }, AUTH));
  assert.equal(ab.ok, true, ab.error);
  assert.equal(ab.proceso.NUMERO_ORDEN, '2026-09-450', 'sin suspensión: número nuevo al abrir, sobre el piso');
  assert.equal(ab.numeroNuevo, true);
  const apert = ab.actuaciones.find(a => a.TIPO === 'Apertura del proceso');
  assert.equal(apert.NUMERO_ACTO, '2026-09-450');
  assert.match(apert.DETALLE, /antes de la primera audiencia/);
  // Abierto antes de la audiencia (2026-12-29): con la fecha de hoy y sin decir que se instaló.
  assert.doesNotMatch(apert.DETALLE, /instalación/);
  const armar = f => fn('_procArmarApertura')({ radicado: '20261120049', tipo: 'Proceso', carpeta: '2400', sustanciador: 'X', fechaAudiencia: f },
    { hoy: '29/12/2026', ahora: '', quien: 'X', id: () => 'i' }).actuaciones.find(a => a.TIPO === 'Apertura del proceso');
  assert.equal(armar('').FECHA, '29/12/2026');
  assert.equal(armar('28/12/2026').FECHA, '28/12/2026');
  assert.match(armar('28/12/2026').DETALLE, /instalación de la primera audiencia/);
  assert.equal(json(fn('abrirProceso')({ radicado: '20261095512', tipo: 'Proceso', carpeta: '1319', sustanciador: 'Víctor' }, AUTH)).error,
    'Ese radicado ya tiene proceso (Exp. 1318).');
  assert.equal(json(fn('abrirProceso')({ radicado: '20261095513', tipo: 'Proceso', carpeta: '1318', sustanciador: 'Víctor' }, AUTH)).error,
    'Esa carpeta ya está usada.');

  const id = ab.proceso.ID;
  let lista = json(fn('listarProcesos')({}, AUTH));
  assert.equal(lista.procesos.length, 1);
  assert.equal(lista.actuaciones[id].length, 4);
  assert.equal(lista.personas[id].length, 2);

  // Conflicto: el cliente vio otra versión.
  const conf = json(fn('guardarActuaciones')({ procesoId: id, conocido: 'viejo', nuevas: [] }, AUTH));
  assert.equal(conf.conflicto, true);

  const audiencia = { TIPO: 'Audiencia', FECHA: '11/12/2026', RESULTADO: 'Se realizó' };
  const g = json(fn('guardarActuaciones')({ procesoId: id, conocido: ab.proceso.VERSION, datos: { NUMERALES: 'A-4' },
    nuevas: [audiencia, { TIPO: 'Acta de audiencia', FECHA: '14/12/2026' }] }, AUTH));
  assert.equal(g.ok, true, g.error);
  assert.equal(g.actuaciones.find(a => a.TIPO === 'Acta de audiencia').NUMERO_ACTO || '', '', 'el acta no recibe otro número');

  // Suspensión en campo antes del expediente: número aparte, que después toma el expediente. La preventiva no
  // se da por aquí (2026-12-28): sale con su audiencia y su papel.
  assert.match(fn('pedirNumeroSuelto')({ tipo: 'Suspensión preventiva', referencia: '20261097730' }, AUTH).error, /Orden preventiva/);
  const s = json(fn('pedirNumeroSuelto')({ tipo: 'Suspensión en campo', referencia: '2026 1097730', detalle: 'La notifica el quejoso' }, AUTH));
  assert.equal(s.numero, '2026-09-451');
  assert.equal(s.actuacion.PROCESO, '');
  assert.equal(s.actuacion.RADICADO, '20261097730');
  assert.match(json(fn('pedirNumeroSuelto')({ tipo: 'Suspensión en campo', referencia: '20261097730' }, AUTH)).error, /ya tiene la orden N° 2026-09-451/);
  assert.match(json(fn('pedirNumeroSuelto')({ tipo: 'Suspensión en campo', referencia: '20261095512' }, AUTH)).error, /ya tiene expediente \(Exp. 1318\) con el N° de orden 2026-09-450/);
  assert.equal(json(fn('pedirNumeroSuelto')({ tipo: 'Acta de audiencia', referencia: '20261097731' }, AUTH)).ok, false, 'solo las suspensiones');
  assert.match(json(fn('pedirNumeroSuelto')({ tipo: 'Suspensión en campo', referencia: 'CL 45 # 50-12' }, AUTH)).error, /radicado debe tener/);
  const ab2 = json(fn('abrirProceso')({ radicado: '20261097730', tipo: 'Proceso', carpeta: '1320', sustanciador: 'Víctor' }, AUTH));
  assert.equal(ab2.ok, true, ab2.error);
  assert.equal(ab2.proceso.NUMERO_ORDEN, '2026-09-451', 'toma el de la suspensión');
  assert.equal(ab2.numeroNuevo, false);
  assert.ok(ab2.actuaciones.every(a => !a.NUMERO_ACTO), 'no se da otro número');

  // El N° de orden que traía la visita (dado antes): tampoco se da otro.
  const ab3 = json(fn('abrirProceso')({ radicado: '20261097740', tipo: 'Proceso', carpeta: '1321', sustanciador: 'Víctor',
    datosVisita: Object.assign({}, VISITA, { ordenPolicia: '2026-09-300' }) }, AUTH));
  assert.equal(ab3.proceso.NUMERO_ORDEN, '2026-09-300');
  assert.equal(ab3.numeroNuevo, false);

  const pv = json(fn('listarProcesos')({}, AUTH)).procesos[0];
  const mv = json(fn('moverCarpeta')({ procesoId: id, conocido: pv.VERSION || pv.MODIFICADO_EN, a: 'Juanse', entregadaPor: 'Daniel' }, AUTH));
  assert.equal(mv.ok, true, mv.error);
  assert.equal(mv.proceso.CARPETA_EN, 'Juanse');
  assert.match(mv.actuacion.DETALLE, /^De Archivo a Juanse/);

  lista = json(fn('listarProcesos')({}, AUTH));
  assert.equal((lista.actuaciones[''] || []).length, 0, 'la suspensión ya es del expediente');
  assert.ok(lista.actuaciones[ab2.proceso.ID].some(a => a.TIPO === 'Suspensión en campo' && a.NUMERO_ACTO === '2026-09-451'));
  assert.ok(lista.firma === '' || typeof lista.firma === 'string');
  // Las hojas se crearon con sus encabezados, en el orden del modelo.
  assert.equal(sh.hojas.PERSONAS[0][3], 'REPRESENTA');
});

T('acciones: sin PROCESOS_SHEET_ID, error claro; lock ocupado, aviso', () => {
  const sin = cargar({ props: { PROCESOS_SHEET_ID: null } });
  assert.match(json(sin.fn('listarProcesos')({}, AUTH)).error, /Falta configurar PROCESOS_SHEET_ID/);
  const ocup = cargar({ ocupado: true });
  assert.match(json(ocup.fn('abrirProceso')({ radicado: '20261095512', tipo: 'Sin infracción' }, AUTH)).error, /ocupado/);
});

// ── Revisión externa del 2026-12-15 ──
T('abrir un expediente sin el arranque del consecutivo no da número', () => {
  const { fn } = cargar();
  const r = json(fn('_procNumeroApertura')({ radicado: '20261095512' }, [], Object.assign(CTX(), { piso: '' })));
  assert.match(r.error, /arranque del consecutivo/);
  // Con la suspensión o el número de la visita no hace falta el arranque.
  const susp = [{ _fila: 2, ID: 's1', PROCESO: '', RADICADO: '20261095512', TIPO: 'Suspensión en campo', FECHA: '01/12/2026', NUMERO_ACTO: '2026-09-010' }];
  assert.equal(json(fn('_procNumeroApertura')({ radicado: '20261095512' }, susp, Object.assign(CTX(), { piso: '' }))).numero, '2026-09-010');
  assert.equal(json(fn('_procNumeroApertura')({ radicado: '20261095512', datosVisita: { ordenPolicia: '2026-09-020' } }, [], Object.assign(CTX(), { piso: '' }))).numero, '2026-09-020');
});

T('_procPlanGuardar: un número previo que todavía no se ha dado se rechaza', () => {
  const { fn } = cargar();
  const ctx = Object.assign(CTX(), { piso: '2026-09-150' });
  const nueva = n => ({ conocido: 'v1', nuevas: [{ TIPO: 'Auto de archivo', FECHA: '14/12/2026', NUMERO_ACTO: n, numeroPrevio: true }] });
  assert.match(json(fn('_procPlanGuardar')(nueva('2026-09-900'), { proceso: PROC, actuaciones: [], personas: [] }, ctx)).error, /todavía no se ha dado/);
  assert.equal(json(fn('_procPlanGuardar')(nueva('2026-09-120'), { proceso: PROC, actuaciones: [], personas: [] }, ctx)).error, undefined);
});

T('_procPlanGuardar: la duplicidad lleva el número de la ejecutoria aunque el cliente mande otro', () => {
  const { fn } = cargar();
  const con = { ID: 'c1', PROCESO: 'p1', TIPO: 'Concesión del término de 60 días', FECHA: '01/09/2026' };
  const eje = { ID: 'e1', PROCESO: 'p1', TIPO: 'Acta de ejecutoria', FECHA: '10/12/2026', NUMERO_ACTO: '2026-09-070' };
  const r = json(fn('_procPlanGuardar')({ conocido: 'v1',
    nuevas: [{ TIPO: 'Duplicidad de la multa', FECHA: '14/12/2026', NUMERO_ACTO: '2026-09-001', numeroPrevio: true }] },
  { proceso: PROC, actuaciones: [con, eje], personas: [] }, CTX()));
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.nuevas[0].NUMERO_ACTO, '2026-09-070');
});

T('_procPlanGuardar: la decisión no cambia sin el acta ni la corrección', () => {
  const { fn } = cargar();
  const r = json(fn('_procPlanGuardar')({ conocido: 'v1', nuevas: [], datos: { DECISION: 'Demolición' } },
    { proceso: PROC, actuaciones: [], personas: [] }, CTX()));
  assert.match(r.error, /acta de audiencia que la trae/);
});

T('_procPlanGuardar: los tipos de la app y el término sin A-4 se rechazan', () => {
  const { fn } = cargar();
  const g = nuevas => json(fn('_procPlanGuardar')({ conocido: 'v1', nuevas }, { proceso: Object.assign({}, PROC, { NUMERALES: 'C-9' }), actuaciones: [], personas: [] }, CTX()));
  assert.match(g([{ TIPO: 'Movimiento de carpeta', FECHA: '14/12/2026' }]).error, /lo registra la app/);
  assert.match(g([{ TIPO: 'Concesión del término de 60 días', FECHA: '14/12/2026' }]).error, /numeral A-4/);
});

T('un reintento con el mismo pedido devuelve lo ya hecho y no da otro número', () => {
  const { fn } = cargar({ props: { PROCESOS_NUMERO_PISO: '2026-09-449' } });
  const ab = json(fn('abrirProceso')({ radicado: '20261095512', tipo: 'Proceso', carpeta: '1318', sustanciador: 'Víctor', datosVisita: VISITA, requestId: 'R-1' }, AUTH));
  assert.equal(ab.ok, true, ab.error);
  const ab2 = json(fn('abrirProceso')({ radicado: '20261095512', tipo: 'Proceso', carpeta: '1318', sustanciador: 'Víctor', requestId: 'R-1' }, AUTH));
  assert.equal(ab2.deduplicado, true, 'abrir otra vez con el mismo pedido no choca con «ya tiene proceso»');
  const id = ab.proceso.ID;
  const pedido = { procesoId: id, conocido: ab.proceso.VERSION, datos: { NUMERALES: 'A-4' }, requestId: 'R-2',
    nuevas: [{ TIPO: 'Audiencia', FECHA: '11/12/2026', RESULTADO: 'Se realizó' }, { TIPO: 'Acta de audiencia', FECHA: '14/12/2026' }] };
  const g1 = json(fn('guardarActuaciones')(pedido, AUTH));
  assert.equal(g1.ok, true, g1.error);
  const g2 = json(fn('guardarActuaciones')(pedido, AUTH));
  assert.equal(g2.deduplicado, true);
  assert.deepEqual(g2.actuaciones.map(a => a.NUMERO_ACTO).filter(Boolean), []);
  assert.equal(ab.proceso.NUMERO_ORDEN, '2026-09-450');
  const s1 = json(fn('pedirNumeroSuelto')({ tipo: 'Suspensión en campo', referencia: '20261097730', requestId: 'R-3' }, AUTH));
  const s2 = json(fn('pedirNumeroSuelto')({ tipo: 'Suspensión en campo', referencia: '20261097730', requestId: 'R-3' }, AUTH));
  assert.equal(s1.numero, '2026-09-451');
  assert.equal(s2.numero, '2026-09-451', 'el mismo número, no otro');
  const lista = json(fn('listarProcesos')({}, AUTH));
  const numeros = [].concat(...Object.values(lista.actuaciones)).map(a => a.NUMERO_ACTO).filter(Boolean);
  assert.deepEqual(numeros.sort(), ['2026-09-450', '2026-09-451']);
});

T('_procPedidosLote: reescribe, borra de abajo hacia arriba y agrega, todo como texto', () => {
  const { fn } = cargar();
  const ws = {};
  const reqs = json(fn('_procPedidosLote')([{ ws, enc: ['ID', 'FECHA'], reescribir: [{ fila: 3, obj: { ID: 'a', FECHA: '14/12/2026' } }],
    borrar: [2, 5], agregar: [{ ID: 'b', FECHA: '=1+1' }] }], () => 7));
  assert.deepEqual(reqs.map(r => Object.keys(r)[0]), ['updateCells', 'deleteDimension', 'deleteDimension', 'appendCells']);
  assert.equal(reqs[0].updateCells.start.rowIndex, 2);
  assert.deepEqual(reqs.slice(1, 3).map(r => r.deleteDimension.range.startIndex), [4, 1]);
  assert.deepEqual(reqs[3].appendCells.rows[0].values[1].userEnteredValue, { stringValue: '=1+1' }, 'texto, nunca fórmula');
});

T('_procNumeroYaDado: año futuro no; año en curso sin números no; año anterior sin números sí', () => {
  const { fn } = cargar();
  assert.equal(fn('_procNumeroYaDado')('2027-09-001', [], '2025-09-900', '2026'), false);
  assert.equal(fn('_procNumeroYaDado')('2026-09-001', [], '2025-09-900', '2026'), false, 'el nuevo empezaría en 001 y lo repetiría');
  assert.equal(fn('_procNumeroYaDado')('2024-09-050', [], '2025-09-900', '2026'), true);
  assert.equal(fn('_procNumeroYaDado')('2026-09-010', ['2026-09-020'], '2025-09-900', '2026'), true);
  assert.equal(fn('_procNumeroYaDado')('2026-09-030', ['2026-09-020'], '2025-09-900', '2026'), false);
});

// ── Regresiones de la segunda revisión externa (2026-12-15) ──
T('P1-01: un número previo del año en curso sin números dados se rechaza; no se repite en el lote', () => {
  const { fn } = cargar();
  const ctx = Object.assign(CTX(), { piso: '2025-09-900' });
  const r = json(fn('_procPlanGuardar')({ conocido: 'v1', nuevas: [
    { TIPO: 'Orden de policía', FECHA: '14/12/2026', NUMERO_ACTO: '2026-09-001', numeroPrevio: true },
    { TIPO: 'Audiencia', FECHA: '14/12/2026', RESULTADO: 'Se realizó' },
    { TIPO: 'Acta de audiencia', FECHA: '14/12/2026' }] }, { proceso: PROC, actuaciones: [], personas: [] }, ctx));
  assert.match(r.error || '', /todavía no se ha dado/);
});

T('P1-02: sin el servicio avanzado de Sheets no se escribe nada; un lote que falla no deja nada', () => {
  const sin = cargar({ sinSheets: true });
  const r1 = json(sin.fn('abrirProceso')({ radicado: '20261095512', tipo: 'Proceso', carpeta: '1318', sustanciador: 'Víctor', datosVisita: VISITA }, AUTH));
  assert.equal(r1.ok, false);
  assert.match(r1.error, /servicio avanzado de Sheets/);
  assert.equal((sin.sh.hojas.PROCESOS || []).length <= 1, true);
  const falla = cargar({ fallaLote: true });
  assert.equal(json(falla.fn('abrirProceso')({ radicado: '20261095512', tipo: 'Proceso', carpeta: '1318', sustanciador: 'Víctor', datosVisita: VISITA }, AUTH)).ok, false);
  assert.equal(falla.sh.hojas.PROCESOS.length, 1, 'solo el encabezado');
  assert.equal(falla.sh.hojas.ACTUACIONES.length, 1);
});

T('P1-04: cada escritura cambia VERSION; la versión vieja da conflicto aunque MODIFICADO_EN sea igual', () => {
  const { fn } = cargar({ props: { PROCESOS_NUMERO_PISO: '2026-09-449' } });
  const ab = json(fn('abrirProceso')({ radicado: '20261095512', tipo: 'Proceso', carpeta: '1318', sustanciador: 'Víctor', datosVisita: VISITA }, AUTH));
  const v0 = ab.proceso.VERSION;
  assert.ok(v0);
  const g = json(fn('guardarActuaciones')({ procesoId: ab.proceso.ID, conocido: v0, datos: { OBSERVACIONES: 'uno' } }, AUTH));
  assert.equal(g.ok, true, g.error);
  assert.notEqual(g.proceso.VERSION, v0);
  const viejo = json(fn('guardarActuaciones')({ procesoId: ab.proceso.ID, conocido: v0, datos: { OBSERVACIONES: 'dos' } }, AUTH));
  assert.equal(viejo.conflicto, true);
  const conFecha = json(fn('guardarActuaciones')({ procesoId: ab.proceso.ID, conocido: g.proceso.MODIFICADO_EN, datos: { OBSERVACIONES: 'dos' } }, AUTH));
  assert.equal(conFecha.conflicto, true, 'con VERSION ya no vale la fecha');
});

T('P1-08: un acta con DECISION vacía no borra la decisión; una corrección con decisión inválida se rechaza', () => {
  const { fn } = cargar();
  const aud = { ID: 'a1', PROCESO: 'p1', TIPO: 'Audiencia', FECHA: '11/12/2026', RESULTADO: 'Se realizó' };
  const r = json(fn('_procPlanGuardar')({ conocido: 'v1', nuevas: [{ TIPO: 'Acta de audiencia', FECHA: '14/12/2026', DECISION: [] }] },
    { proceso: PROC, actuaciones: [aud], personas: [] }, CTX()));
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.proceso.DECISION, 'Multa', 'sigue la decisión que tenía');
  const c = json(fn('_procPlanGuardar')({ conocido: 'v1', datos: { DECISION: 'Algo que no existe' },
    nuevas: [{ TIPO: 'Corrección de la decisión', FECHA: '14/12/2026', DETALLE: 'x', editarDecision: true }] },
    { proceso: PROC, actuaciones: [aud], personas: [] }, CTX()));
  assert.match(c.error || '', /Decisión final/);
  const sinDec = json(fn('_procPlanGuardar')({ conocido: 'v1', datos: { DECISION: 'Multa' },
    nuevas: [{ TIPO: 'Corrección de la decisión', FECHA: '14/12/2026', DETALLE: 'x', editarDecision: true }] },
    { proceso: Object.assign({}, PROC, { DECISION: '' }), actuaciones: [aud], personas: [] }, CTX()));
  assert.ok((sinDec.errores || [sinDec.error]).some(e => /todavía no tiene decisión/.test(e)));
});

T('P2-03: la dirección del apoderado (que la pantalla no manda) se conserva', () => {
  const { fn } = cargar();
  const pers = [{ _fila: 2, ID: 'q1', PROCESO: 'p1', ROL: 'Quejoso', NOMBRE: 'Ana' },
    { _fila: 3, ID: 'ap1', PROCESO: 'p1', ROL: 'Apoderado', REPRESENTA: 'q1', NOMBRE: 'Abogada', DIRECCION: 'CL 1 # 2-3' }];
  const r = json(fn('_procPlanPersonas')(pers, [{ ID: 'q1', ROL: 'Quejoso', NOMBRE: 'Ana', TELEFONO: '300',
    apoderado: { ID: 'ap1', NOMBRE: 'Abogada', DOCUMENTO: '', TARJETA_PROFESIONAL: '', TELEFONO: '', CORREO: '' } }], 'p1', CTX()));
  const ap = r.actualizar.map(x => x.persona).find(p => p.ID === 'ap1');
  assert.equal(ap ? ap.DIRECCION : 'CL 1 # 2-3', 'CL 1 # 2-3');
});

T('P1-05: el número suelto no toma por repetido un pedido de otro tipo', () => {
  const { fn, sh } = cargar({ props: { PROCESOS_NUMERO_PISO: '2026-09-449' } });
  const a = json(fn('pedirNumeroSuelto')({ tipo: 'Suspensión en campo', referencia: '20261097730', requestId: 'R-9' }, AUTH));
  // La fila guardada con ese pedido es de otro tipo (una preventiva de antes).
  const [enc, f] = sh.hojas.ACTUACIONES; f[enc.indexOf('TIPO')] = 'Suspensión preventiva';
  const b = json(fn('pedirNumeroSuelto')({ tipo: 'Suspensión en campo', referencia: '20261097731', requestId: 'R-9' }, AUTH));
  assert.equal(a.ok, true, a.error);
  assert.notEqual(b.numero, a.numero);
});

// ── Cruce con las visitas (2026-12-22, bloque 3) ──
const RA = '20261095512', RB = '20261095599';

T('abrir el expediente deja la carpeta en las visitas del caso que no la tienen, también con letra', () => {
  const { fn, sh } = cargar({ visitas: [
    { RADICADO: RA, ID_VISITA: 'v-1' }, { RADICADO: RA, EXPEDIENTE: 'NUEVO' }, { RADICADO: RA, EXPEDIENTE: '77' }, { RADICADO: RB }] });
  const r = json(fn('abrirProceso')({ radicado: RA, tipo: 'Proceso', carpeta: '331A', sustanciador: 'Víctor',
    datosVisita: Object.assign({}, VISITA, { numerales: 'A-4 · C-12' }) }, AUTH));
  assert.equal(r.ok, true, r.error);
  assert.equal(r.visitasAnotadas, 2);
  assert.deepEqual(sh.hojas['BD VISITAS'].slice(1).map(f => f[3]), ['331A', '331A', '77', ''], 'la que tiene otra no se toca');
  assert.equal(r.proceso.NUMERALES, 'A-4 · C-12');
  const s = json(fn('abrirProceso')({ radicado: RB, tipo: 'Sin infracción', datosVisita: { numerales: 'A-4' } }, AUTH));
  assert.equal(s.visitasAnotadas, 0);
  assert.equal(s.proceso.NUMERALES, '');
});

T('si la carpeta no se pudo escribir en una visita, no se dice que quedó', () => {
  const { fn } = cargar({ visitas: [{ RADICADO: RA }] }), celda = falla => ({ getLastColumn: () => 1, getRange: () => ({
    getValue: () => '', setNumberFormat() { return this; }, setValue() { if (falla) throw new Error('falla simulada'); } }) });
  const escribir = (falla, v) => fn('_escribirExpediente')(celda(falla), ['EXPEDIENTE'], 2, v);
  assert.deepEqual([escribir(false, '77'), escribir(true, '77'), escribir(false, '')], [true, false, false]);
  const anotar = bien => { const c = cargar({ visitas: [{ RADICADO: RA }, { RADICADO: RA }] }); let n = 0;
    c.fn('(function (f) { _escribirExpediente = f; })')(() => ++n <= bien); const p = { RADICADO: RA, CARPETA: '77', TIPO: 'Proceso' }; return c.fn('_procAnotarCarpetaEnVisitas')(p, [p]); };
  assert.equal(anotar(2), 2); assert.equal(anotar(1), null); assert.equal(anotar(0), null);
});

T('un reiterado no abre expediente propio, salvo que tenga visitas suyas', () => {
  const abrir = visitas => json(cargar({ visitas }).fn('abrirProceso')({ radicado: RB, tipo: 'Sin infracción' }, AUTH));
  assert.match(abrir([{ RADICADO: RA, 'RADICADOS REITERADOS': RB }]).error, new RegExp('reiterado de ' + RA));
  assert.match(abrir([{ RADICADO: RA, 'RADICADOS REITERADOS': RB }, { RADICADO: RB, 'ESTADO VISITA': 'REITERADO' }]).error, /reiterado de/);
  assert.equal(abrir([{ RADICADO: RA, 'RADICADOS REITERADOS': RB }, { RADICADO: RB, 'ESTADO VISITA': 'COMPLETADO' }]).ok, true);
});

T('pedir la orden desde la visita devuelve la de otra visita del mismo caso', () => {
  const { fn, lotes } = cargar({ props: { PROCESOS_NUMERO_PISO: '2026-09-449' }, visitas: [{ RADICADO: RA, 'N° ORDEN DE POLICIA': '2026-09-120' }] });
  const r = json(fn('pedirOrdenVisita')({ radicado: RA }, AUTH));
  assert.deepEqual([r.ok, r.existente, r.numero], [true, 'visita', '2026-09-120']);
  assert.equal(lotes.length, 0, 'no se gasta número');
});

T('_procPlanCarpetas: llena lo vacío, avisa lo distinto y no decide entre varios', () => {
  const { fn } = cargar();
  const P = (r, c, t) => ({ RADICADO: r, CARPETA: c, TIPO: t || 'Proceso' });
  const v = (fila, radicado, expediente) => ({ fila, radicado, expediente });
  const r = json(fn('_procPlanCarpetas')([P(RA, '10'), P(RB, '11'), P(RB, '12'), P('20261000001', '', 'Remitido'), P('OPERATIVO', '13')],
    [v(2, RA, ''), v(3, RA, 'NUEVO'), v(4, RA, '10'), v(5, RA, '9'), v(6, RB, ''), v(7, '20261000001', ''), v(8, 'OPERATIVO', '')]));
  assert.deepEqual(r.escribir.map(x => [x.fila, x.carpeta]), [[2, '10'], [3, '10']]);
  assert.deepEqual(r.distintas.map(x => [x.fila, x.tiene, x.carpeta]), [[5, '9', '10']]);
  assert.deepEqual(r.varios, [RB]);
});

T('_procIndiceCitas: con dos expedientes en el radicado decide la dirección que guarda la cita', () => {
  const { fn } = cargar();
  const p = (ID, CARPETA, DIRECCION_OBRA) => ({ ID, TIPO: 'Proceso', CARPETA, RADICADO: '20269990001', ID_VISITA: '', DIRECCION_OBRA });
  const de = c => json(fn('_procIndiceCitas')([p('P1', '2101', 'CL 50 # 32-10'), p('P2', '2102', 'CR 48 # 63-21')], [], { deVisita: {}, principal: {} })(
    { idCupo: 'X', idVisita: '', radicado: '20269990001', expediente: '', ...c }).map(x => x.ID));
  assert.deepEqual(de({ direccion: 'CR 48 # 63-21' }), ['P2']);
  assert.deepEqual(de({}), ['P1', 'P2']);
  assert.deepEqual(de({ direccion: 'CR 48 # 63-21', expediente: '2101' }), ['P1']);
});

T('_procIndiceCitas: cupo anotado, visita, radicado, reiterado; un proceso va antes que un remitido', () => {
  const { fn } = cargar();
  const casos = fn('_procCasosBD')([
    { radicado: RA, idVisita: 'v-1', reiterados: [RB], estado: 'COMPLETADO' }, { radicado: RA, idVisita: 'v-2', reiterados: [], estado: 'ASIGNADO' }]);
  const P = (ID, RADICADO, x) => Object.assign({ ID, RADICADO, TIPO: 'Proceso', ID_VISITA: '' }, x);
  const ids = (procs, acts, c) => json(fn('_procIndiceCitas')(procs, acts || [], casos)(c).map(p => p.ID));
  const uno = [P('1', RA, { ID_VISITA: 'v-1' }), P('9', RA, { TIPO: 'Remitido' })];
  assert.deepEqual(ids(uno, [], { radicado: RA }), ['1']);
  assert.deepEqual(ids(uno, [], { idVisita: 'v-2' }), ['1'], 'por la visita de seguimiento');
  assert.deepEqual(ids(uno, [], { radicado: RB }), ['1'], 'por el reiterado');
  assert.deepEqual(ids(uno, [], { radicado: '20261000009' }), []);
  const dos = [P('1', RA), P('2', RA)];
  assert.deepEqual(ids(dos, [], { radicado: RA, idCupo: 'c1' }), ['1', '2'], 'nadie ha elegido');
  const conExp = [P('1', RA, { CARPETA: '10' }), P('2', RA, { CARPETA: '11' })];
  assert.deepEqual(ids(conExp, [], { radicado: RA, idCupo: 'c1', expediente: '11' }), ['2'], 'manda el expediente de la cita');
  assert.deepEqual(ids(conExp, [], { radicado: RA, idCupo: 'c1', expediente: '99' }), ['1', '2']);
  assert.deepEqual(ids(dos, [{ PROCESO: '2', TIPO: 'Audiencia', ID_CUPO: 'c1' }], { radicado: RA, idCupo: 'c1' }), ['2'], 'ya se anotó en el 2');
});

T('_procCitasSinAnotar: dos audiencias el mismo día son dos', () => {
  const { fn } = cargar();
  const faltan = (citas, acts) => json(fn('_procCitasSinAnotar')(citas, acts).map(c => c.idCupo));
  const c1 = { idCupo: 'c1', fecha: '11/12/2026', hora: '9:00AM' }, c2 = { idCupo: 'c2', fecha: '11/12/2026', hora: '2:00PM' };
  const A = x => Object.assign({ TIPO: 'Audiencia', FECHA: '11/12/2026' }, x);
  assert.deepEqual(faltan([c1, c2], [A({ ID_CUPO: 'c1' })]), ['c2']);
  assert.deepEqual(faltan([c1, c2], [A({ HORA: '14:00' })]), ['c1']);
  assert.deepEqual(faltan([c1, c2], [A({})]), ['c1', 'c2'], 'sin hora no se sabe cuál');
  assert.deepEqual(faltan([c1], [A({})]), []);
  assert.deepEqual(faltan([c1], []), ['c1']);
});

// ── Un radicado, varias direcciones: un expediente por dirección (2026-12-22) ──
const D1 = 'CL 50 # 32-10', D2 = 'CARRERA 61 N 47-030 INT 201';

T('_procPlaca es la misma base de claveDireccionCatastro', () => {
  const { fn } = cargar(), { claveDireccionCatastro } = require('../utils.js');
  [D1, D2, 'CALLE 54 A # 45-085', 'CL 54A N 45-85 AP 402', 'CR 66BB 55-51', 'DG 55 No. 33-12', 'Cra. 50 A N° 32 - 10', '12 - CR 50 # 32-10', 'CL 20 BIS # 10A-05',
    'VEREDA LA UNION FINCA 3', '6.33, -75.55', '', 'CL 50', 'CL 50 # 32'].forEach(d =>
    assert.equal(fn('_procPlaca')(d), (claveDireccionCatastro(d) || {}).base || '', d));
});

T('el segundo expediente del radicado se abre por otra dirección, con su número y su carpeta', () => {
  const { fn, sh } = cargar({ props: { PROCESOS_NUMERO_PISO: '2026-09-449' }, visitas: [
    { RADICADO: RA, 'DIRECCION INFRACCION': D1 }, { RADICADO: RA, 'DIRECCION INFRACCION': D2 }] });
  const abrir = (carpeta, direccion, x) => json(fn('abrirProceso')(Object.assign({ radicado: RA, tipo: 'Proceso', carpeta, sustanciador: 'Víctor',
    datosVisita: Object.assign({}, VISITA, { direccion }) }, x), AUTH));
  const a = abrir('10', D1), b = abrir('11', D2);
  assert.equal(b.ok, true, b.error);
  assert.notEqual(a.proceso.NUMERO_ORDEN, b.proceso.NUMERO_ORDEN);
  assert.deepEqual([a.visitasAnotadas, b.visitasAnotadas], [1, 1]);
  assert.deepEqual(sh.hojas['BD VISITAS'].slice(1).map(f => f[3]), ['10', '11']);
  assert.match(abrir('12', 'CALLE 50 32 10 APTO 3').error, /ya tiene proceso \(Exp\. 10\)/, 'la misma placa no');
  assert.match(abrir('12', 'Finca El Roble').error, /ya tiene proceso/, 'sin placa, solo si lo dice quien abre');
  assert.equal(abrir('12', 'Finca El Roble', { otraDireccion: true }).ok, true);
  assert.match(abrir('13', 'FINCA EL ROBLE', { otraDireccion: true }).error, /Exp\. 12/);
});

T('el número de orden es de la dirección: el de otra no se reutiliza', () => {
  const { fn } = cargar({ props: { PROCESOS_NUMERO_PISO: '2026-09-449' }, visitas: [{ RADICADO: RB, 'N° ORDEN DE POLICIA': '2026-09-120', 'DIRECCION INFRACCION': D1 }] });
  const pedir = (radicado, direccion) => json(fn('pedirOrdenVisita')({ radicado, direccion }, AUTH));
  assert.equal(pedir(RB, D1).numero, '2026-09-120');
  assert.equal(pedir(RB, D2).existente, undefined);
  const n1 = pedir(RA, D1), n2 = pedir(RA, D2);
  assert.notEqual(n1.numero, n2.numero);
  assert.equal(pedir(RA, D2).numero, n2.numero);
  const ab = json(fn('abrirProceso')({ radicado: RA, tipo: 'Proceso', carpeta: '10', sustanciador: 'Víctor', datosVisita: Object.assign({}, VISITA, { direccion: D2 }) }, AUTH));
  assert.equal(ab.proceso.NUMERO_ORDEN, n2.numero, 'toma la suspensión de su dirección');
  assert.equal(pedir(RA, D1).numero, n1.numero, 'la otra sigue libre para la suya');
});

T('_procPlanCarpetas por dirección', () => {
  const { fn } = cargar();
  const P = (c, d) => ({ RADICADO: RA, CARPETA: c, TIPO: 'Proceso', DIRECCION_OBRA: d });
  const v = (fila, direccion) => ({ fila, radicado: RA, expediente: '', direccion });
  const plan = (ps, vs) => { const r = json(fn('_procPlanCarpetas')(ps, vs)); return [r.escribir.map(x => [x.fila, x.carpeta]), r.varios.length]; };
  assert.deepEqual(plan([P('10', D1), P('11', D2)], [v(2, D1), v(3, D2), v(4, 'CL 1 # 2-3')]), [[[2, '10'], [3, '11']], 1]);
  assert.deepEqual(plan([P('10', D1)], [v(2, D1), v(3, D2)]), [[[2, '10']], 0], 'la visita de la otra dirección queda sin expediente');
  assert.deepEqual(plan([P('10', D1)], [v(2, 'CL 50 # 32-12')]), [[[2, '10']], 0], 'una sola dirección, escrita distinto');
  // Dos fincas sin placa (2027-01-02): la carpeta de una no se anota en la otra; en la duda no se escribe.
  const V1 = 'Vereda Tierradentro finca El Roble', V2 = 'Vereda Tierradentro finca La Palma';
  assert.deepEqual(plan([P('10', V1)], [v(2, V1.toUpperCase()), v(3, V2)]), [[[2, '10']], 1]);
  assert.deepEqual(plan([P('10', V1), P('11', V2)], [v(2, V1), v(3, V2)]), [[[2, '10'], [3, '11']], 0]);
  assert.deepEqual(plan([P('10', '')], [v(2, V1), v(3, V2)]), [[], 1], 'el expediente no dice de cuál es');
  assert.deepEqual(plan([P('10', 'CL 1 # 2-3')], [v(2, D1), v(3, D2)]), [[], 1], 'ninguna de las dos es la suya');
  assert.deepEqual(plan([P('10', '')], [v(2, V1), v(3, V1)]), [[[2, '10'], [3, '10']], 0], 'dos visitas al mismo lugar');
  assert.deepEqual(plan([P('10', V1)], [v(2, V1), v(3, '')]), [[[2, '10'], [3, '10']], 0], 'sin dirección, como hoy');
  const conBarrio = { fila: 2, radicado: RA, expediente: '', direccion: 'Finca Sol - Centro', barrio: 'Centro' };
  assert.deepEqual(plan([P('10', 'Finca Sol - Centro')], [conBarrio, v(3, 'Finca Luna')]), [[[2, '10']], 1], 'el barrio pegado a la dirección no estorba');
});
