// ═══════════════════════════════════════════════════════════════
// tests/urgentes-2-servidor.test.js — segunda tanda de urgentes en el
// servidor (TASK 2026-12-28), con el doPost real y hojas falsas, como
// urgentes-servidor.test.js (hoja/mundo/sha copiadas de ahí).
//
// 1-2. estadoPedido: hecho · rechazado · enCurso · sinLlegar · cortado,
//      solo para el usuario de la sesión.
// 3.   agregar: mismo clientId → una sola fila; fila cambiada después → conflicto.
// 4-5. completarRegistro: solo INICIADO; repetir no cambia nada; citación o
//      bloqueo de documentos que fallan → ok:true + pendiente.
// 6.   _filaCitacion: CITADO manda sobre NOMBRE PERSONA ATIENDE.
//
// Ejecutar: node --test tests/urgentes-2-servidor.test.js
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const BACKEND = path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const hay = fs.existsSync(BACKEND);
const opts = { skip: hay ? false : 'apps_script_unificado.js no está en esta copia' };
const SRC = hay ? fs.readFileSync(BACKEND, 'utf8') : '';

function hoja(filas) {
  const s = {
    _v: filas,
    escrituras: 0,
    falla: false, // true: cualquier getRange lanza, como un corte del servicio
    getLastRow() { return s._v.length; },
    getLastColumn() { return Math.max(0, ...s._v.map(r => r.length)); },
    getDataRange() {
      return { getValues() {
        const w = s.getLastColumn();
        return s._v.map(r => { const c = r.slice(); while (c.length < w) c.push(''); return c; });
      } };
    },
    getRange(r, c, nr = 1, nc = 1) {
      if (s.falla) throw new Error('Se cortó la conexión');
      const enTexto = v => (v instanceof Date ? v.toISOString() : String(v == null ? '' : v));
      const rango = {
        getValues() {
          const out = [];
          for (let i = 0; i < nr; i++) {
            const row = [];
            for (let j = 0; j < nc; j++) { const v = (s._v[r - 1 + i] || [])[c - 1 + j]; row.push(v == null ? '' : v); }
            out.push(row);
          }
          return out;
        },
        getDisplayValues() { return this.getValues().map(row => row.map(enTexto)); },
        getValue() { const v = (s._v[r - 1] || [])[c - 1]; return v == null ? '' : v; },
        _set(rr, cc, v) { s.escrituras++; while (s._v.length < rr) s._v.push([]); const row = s._v[rr - 1]; while (row.length < cc) row.push(''); row[cc - 1] = v; },
        setValue(v) { this._set(r, c, v); return this; },
        setValues(matriz) {
          matriz.forEach((fila, i) => fila.forEach((v, j) => { if (v !== undefined && v !== null) this._set(r + i, c + j, v); }));
          return this;
        },
        setNumberFormat() { return rango; },
        setFontWeight() { return rango; },
        createTextFinder(texto) {
          return {
            matchEntireCell() { return this; },
            findAll() {
              const out = [];
              for (let i = 0; i < nr; i++) {
                if (String((s._v[r - 1 + i] || [])[c - 1] == null ? '' : (s._v[r - 1 + i] || [])[c - 1]).trim() === String(texto).trim()) {
                  out.push({ getRow: () => r + i });
                }
              }
              return out;
            },
          };
        },
      };
      return rango;
    },
    appendRow(r) { s._v.push(r.slice()); },
    setFrozenRows() {},
    protect() { return { setDescription() {} }; },
  };
  return s;
}

// Mundo por prueba (ver permisos-backend.test.js). extras.hojas suma hojas;
// extras.props, propiedades del script; extras.globales, objetos globales extra.
function mundo(extras) {
  const e = extras || {};
  const hojas = Object.assign({
    USUARIOS: hoja([
      ['NOMBRE', 'HASH', 'ACTIVO', 'CARGO', 'ROL'],
      ['DANIEL PEDRAZA', sha('4826'), 'SI', 'Profesional', 'ADMIN'],
      ['MAURICIO HERRERA', sha('7391'), 'SI', 'Contratista', 'INSPECTOR'],
    ]),
    LOG_AUDITORIA: hoja([['FECHA', 'USUARIO', 'ACCION']]),
  }, e.hojas || {});
  const ss = {
    getSheetByName: (n) => hojas[n] || null,
    insertSheet: (n) => (hojas[n] = hoja([])),
  };
  const cache = new Map(), logs = [], correos = [], locks = { tryLock: () => true, releaseLock() {} };
  const props = Object.assign({}, e.props || {});
  const ctx = vm.createContext({
    SpreadsheetApp: { openById: () => e.openById ? e.openById() : ss },
    ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {} },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (_a, t) => Array.from(crypto.createHash('sha256').update(t, 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)),
      getUuid: () => crypto.randomUUID(),
      formatDate: (d) => d.toISOString(),
      sleep() {},
    },
    CacheService: { getScriptCache: () => ({
      get: k => (cache.has(k) ? cache.get(k) : null), put: (k, v) => cache.set(k, v),
      remove: k => cache.delete(k), getAll: () => ({}), putAll() {}, removeAll() {},
    }) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); },
      deleteProperty: (k) => { delete props[k]; },
    }) },
    LockService: { getScriptLock: () => locks },
    MailApp: { sendEmail: (para, asunto, cuerpo) => correos.push({ para, asunto, cuerpo }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ setMimeType: () => ({ s }) }) },
    Logger: { log: (m) => logs.push(String(m)) },
    console,
  });
  if (e.globales) Object.assign(ctx, e.globales);
  vm.runInContext(SRC, ctx);
  const post = (datos) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(datos) } }).s);
  const ses = (nombre, pin) => ({ sesionUsuario: nombre, sesionHash: typeof pin === 'string' && /^[0-9a-f]{64}$/.test(pin) ? pin : sha(pin) });
  const log = () => hojas.LOG_AUDITORIA._v.slice(1).map(r => r[2]);
  return { hojas, post, ses, ctx, cache, logs, correos, props, locks, log, usuarios: hojas.USUARIOS };
}

function sha(t) { return crypto.createHash('sha256').update(String(t), 'utf8').digest('hex'); }
// Las fechas que escribe el servidor nacen en el realm del vm: `instanceof Date` de aquí no las reconoce.
const esFecha = (v) => Object.prototype.toString.call(v) === '[object Date]';
// Una fecha como la devuelve Sheets dentro del servidor (mismo realm que el código).
const fechaServidor = (m, ms) => vm.runInContext('new Date(' + ms + ')', m.ctx);

// ── BD VISITAS de las pruebas ──
// Columna A aparte: `agregar` escribe B..LINK_DRIVE (valores.length = índice de LINK_DRIVE).
const BD_HEAD = ['#', 'RADICADO', 'N° VISITA', 'ESTADO VISITA', 'FECHA CITACION', 'DENUNCIANTE/REMITENTE',
  'DIRECCION INFRACCION', 'BARRIO/VEREDA', 'LINK_DRIVE', 'ID_VISITA', 'ULTIMA_MODIFICACION',
  'ULTIMA_MODIFICACION_POR', 'FECHA DEVOLUCION', 'DIAS', 'CITADO', 'NOMBRE PERSONA ATIENDE',
  'LINK_XLSX_ACTA', 'LINK_SOLICITUD_VIGILANCIA'];
const I = (nombre) => BD_HEAD.indexOf(nombre);
function filaBd(campos) {
  const f = BD_HEAD.map(() => '');
  BD_HEAD.forEach((h, i) => { if (campos[h] !== undefined) f[i] = campos[h]; });
  return f;
}
const ADMIN = { sesionUsuario: 'DANIEL PEDRAZA', sesionHash: sha('4826') };
const MAURICIO = { sesionUsuario: 'MAURICIO HERRERA', sesionHash: sha('7391') };

// Filas 2 PENDIENTE, 3 ASIGNADO, 4 INICIADO (radicado 2026-0003), 5 INICIADO (2026-0004).
function mundoConBd(extras) {
  const e = extras || {};
  return mundo(Object.assign({}, e, {
    hojas: Object.assign({
      'BD VISITAS': hoja([BD_HEAD.slice(),
        filaBd({ RADICADO: '2026-0001', 'ESTADO VISITA': 'PENDIENTE' }),
        filaBd({ RADICADO: '2026-0002', 'ESTADO VISITA': 'ASIGNADO' }),
        filaBd({ RADICADO: '2026-0003', 'ESTADO VISITA': 'INICIADO' }),
        filaBd({ RADICADO: '2026-0004', 'ESTADO VISITA': 'INICIADO' }),
      ]),
    }, e.hojas || {}),
  }));
}
const estadoPedido = (m, pedidoAccion, pedidoId, quien) =>
  m.post(Object.assign({ accion: 'estadoPedido', pedidoAccion, pedidoId }, quien));

// ── 1. estadoPedido: los cinco estados ──

test('1. estadoPedido: hecho con la respuesta guardada, rechazado con el motivo, enCurso, sinLlegar y cortado', opts, () => {
  const m = mundoConBd();
  const bd = m.hojas['BD VISITAS'];

  // rechazado: un PENDIENTE se rechaza; el motivo queda para quien pregunte.
  const r1 = m.post({ accion: 'completarRegistro', fila: 2, requestId: 'R1', ...ADMIN });
  assert.equal(r1.ok, false);
  const e1 = estadoPedido(m, 'completarRegistro', 'R1', ADMIN);
  assert.deepEqual([e1.ok, e1.estado], [true, 'rechazado']);
  assert.deepEqual(e1.respuesta, r1, 'la respuesta guardada es la que se dio');
  assert.match(e1.respuesta.error, /Solo se completa una visita iniciada/);

  // hecho: un INICIADO se completa; la respuesta guardada es esa.
  const r2 = m.post({ accion: 'completarRegistro', fila: 4, dias: 5, fecha: '28/12/2026', requestId: 'R2', ...ADMIN });
  assert.deepEqual([r2.ok, r2.yaCompletada], [true, false]);
  const e2 = estadoPedido(m, 'completarRegistro', 'R2', ADMIN);
  assert.deepEqual([e2.ok, e2.estado], [true, 'hecho']);
  assert.deepEqual(e2.respuesta, r2);
  assert.equal(e2.respuesta.deduplicado, undefined, 'sin la marca que pone el dedup al reintentar');
  assert.equal(bd._v[3][I('ESTADO VISITA')], 'COMPLETADO');

  // sinLlegar: un id que nunca llegó.
  const e3 = estadoPedido(m, 'completarRegistro', 'R9', ADMIN);
  assert.deepEqual([e3.ok, e3.estado, e3.respuesta], [true, 'sinLlegar', undefined]);

  // enCurso: la marca del pedido sigue puesta (otra ejecución lo está atendiendo).
  const clave = 'cu_req_actualizar_DANIEL PEDRAZA_R3';
  m.cache.set(clave, m.ctx.REQ_EN_CURSO);
  const e4 = estadoPedido(m, 'actualizar', 'R3', ADMIN);
  assert.deepEqual([e4.ok, e4.estado, e4.respuesta], [true, 'enCurso', undefined]);

  // cortado: el pedido llegó (quedó «visto») y la ejecución murió antes de terminar.
  m.locks.tryLock = () => { throw new Error('Se cortó la conexión'); };
  const r5 = m.post({ accion: 'actualizar', fila: 5, requestId: 'R5', ...ADMIN });
  assert.deepEqual([r5.ok, r5.error], [false, 'Se cortó la conexión']);
  const e5 = estadoPedido(m, 'actualizar', 'R5', ADMIN);
  assert.deepEqual([e5.ok, e5.estado, e5.respuesta], [true, 'cortado', undefined]);
});

// ── 2. estadoPedido: solo pedidos del usuario de la sesión ──

test('2. estadoPedido: el mismo id de OTRO usuario da sinLlegar sin mostrar la respuesta ajena; sin sesión válida, rechazado', opts, () => {
  const m = mundoConBd();
  const hecho = m.post({ accion: 'completarRegistro', fila: 4, dias: 5, fecha: '28/12/2026', requestId: 'R2', ...ADMIN });
  assert.equal(hecho.ok, true);
  const rechazado = m.post({ accion: 'completarRegistro', fila: 2, requestId: 'R1', ...ADMIN });
  assert.equal(rechazado.ok, false);

  // Otro usuario pregunta por esos mismos ids: nunca le llegaron a su clave.
  for (const [id, ajena] of [['R2', hecho], ['R1', rechazado]]) {
    const r = estadoPedido(m, 'completarRegistro', id, MAURICIO);
    assert.deepEqual([r.ok, r.estado], [true, 'sinLlegar'], 'pedido ' + id);
    assert.equal(r.respuesta, undefined, 'no ve la respuesta de DANIEL');
    assert.equal(JSON.stringify(r).includes('Solo se completa'), false);
  }
  // El dueño sí los ve.
  assert.equal(estadoPedido(m, 'completarRegistro', 'R2', ADMIN).estado, 'hecho');
  assert.equal(estadoPedido(m, 'completarRegistro', 'R1', ADMIN).estado, 'rechazado');

  // Sin sesión válida (PIN equivocado) se rechaza antes de mirar el pedido.
  const sin = m.post({ accion: 'estadoPedido', pedidoAccion: 'completarRegistro', pedidoId: 'R2',
    sesionUsuario: 'DANIEL PEDRAZA', sesionHash: sha('0000') });
  assert.deepEqual([sin.ok, sin.estado, sin.respuesta], [false, undefined, undefined]);
  assert.match(sin.error, /No autorizado/);
  // Sin pedido (falta el id) tampoco hay respuesta.
  const nada = estadoPedido(m, 'completarRegistro', '', ADMIN);
  assert.deepEqual([nada.ok, nada.estado], [false, undefined]);
});

// ── 3. agregar: mismo clientId, una sola fila; fila cambiada después → conflicto ──

test('3. agregar: dos veces con el mismo clientId dejan una sola fila; si la fila cambió después → conflicto:true y no se toca', opts, () => {
  const m = mundoConBd();
  const bd = m.hojas['BD VISITAS'];
  const ultimoAntes = bd.getLastRow();
  // B..LINK_DRIVE: RADICADO en valores[0], ESTADO VISITA y N° VISITA en su lugar.
  const valores = BD_HEAD.slice(1, I('LINK_DRIVE') + 1).map(() => '');
  valores[I('RADICADO') - 1] = '2026-0100';
  valores[I('N° VISITA') - 1] = 1;
  valores[I('ESTADO VISITA') - 1] = 'INICIADO';
  valores[I('DENUNCIANTE/REMITENTE') - 1] = 'JUAN QUEJOSO';
  const agregar = (requestId) => Object.assign({ accion: 'agregar', clientId: 'C-1', requestId, valores: valores.slice() }, ADMIN);
  // Segundo guardado del mismo formulario: más datos diligenciados.
  const agregar2 = (requestId) => {
    const v = valores.slice(); v[I('DENUNCIANTE/REMITENTE') - 1] = 'JUAN QUEJOSO Y OTRO';
    return Object.assign({ accion: 'agregar', clientId: 'C-1', requestId, valores: v }, ADMIN);
  };

  const a1 = m.post(agregar('A1'));
  assert.deepEqual([a1.ok, a1.fila, a1.deduplicated], [true, ultimoAntes + 1, false]);
  assert.ok(a1.idVisita, 'la fila nueva recibe ID_VISITA');
  assert.equal(bd.getLastRow(), ultimoAntes + 1);

  // Sin cambios intermedios: reescribe la misma fila, no crea otra.
  const a2 = m.post(agregar2('A2'));
  assert.deepEqual([a2.ok, a2.fila, a2.deduplicated], [true, a1.fila, true]);
  assert.equal(bd.getLastRow(), ultimoAntes + 1, 'una sola fila');
  assert.equal(bd._v[a1.fila - 1][I('DENUNCIANTE/REMITENTE')], 'JUAN QUEJOSO Y OTRO', 'el guardado más nuevo queda encima');
  assert.equal(bd._v[a1.fila - 1][I('ID_VISITA')], a1.idVisita, 'conserva su ID_VISITA');
  assert.equal(m.log().filter(a => /Visita creada/.test(a)).length, 1);
  assert.equal(m.log().filter(a => /Visita reescrita por reintento/.test(a)).length, 1);

  // La fila se guardó después (otra persona, o el formulario con 'actualizar'):
  // el envío atrasado del mismo clientId no la pisa.
  bd._v[a1.fila - 1][I('ULTIMA_MODIFICACION')] = fechaServidor(m, Date.now() + 60000);
  bd._v[a1.fila - 1][I('DENUNCIANTE/REMITENTE')] = 'EDITADO DESPUÉS';
  const antes = bd._v[a1.fila - 1].slice(), escrituras = bd.escrituras;
  const a3 = m.post(agregar('A3'));
  assert.deepEqual([a3.ok, a3.conflicto, a3.fila], [false, true, a1.fila]);
  assert.match(a3.error, /cambios más nuevos/);
  assert.deepEqual(bd._v[a1.fila - 1], antes, 'la fila no cambia');
  assert.equal(bd.escrituras, escrituras);
  assert.equal(bd.getLastRow(), ultimoAntes + 1);
  assert.equal(m.log().filter(a => /Reenvío BLOQUEADO/.test(a)).length, 1);
  // El bloqueado no renovó la marca: la fila sigue más nueva y un cuarto envío se vuelve a bloquear.
  const a4 = m.post(agregar('A4'));
  assert.deepEqual([a4.ok, a4.conflicto], [false, true]);
});

// ── 4. completarRegistro: solo INICIADO; repetir no cambia nada ──

test('4. completarRegistro: PENDIENTE y ASIGNADO se rechazan sin cambiar nada; INICIADO queda COMPLETADO; repetir no cambia estado ni fechas', opts, () => {
  const m = mundoConBd();
  const bd = m.hojas['BD VISITAS'];
  const antes = bd._v.map(r => r.slice());
  const completar = (fila, requestId, extra) => Object.assign({ accion: 'completarRegistro', fila, dias: 5, fecha: '28/12/2026', requestId, ...ADMIN }, extra || {});

  for (const [fila, estado] of [[2, 'PENDIENTE'], [3, 'ASIGNADO']]) {
    const r = m.post(completar(fila, 'R' + fila));
    assert.equal(r.ok, false, estado);
    assert.match(r.error, new RegExp('Solo se completa una visita iniciada \\(esta está ' + estado + '\\)'));
    assert.equal(r.pendiente, undefined);
  }
  assert.deepEqual(bd._v, antes, 'ninguna fila cambió');
  assert.equal(bd.escrituras, 0);
  assert.equal(m.log().filter(a => /ESTADO → COMPLETADO/.test(a)).length, 0);

  const r4 = m.post(completar(4, 'R4'));
  assert.deepEqual([r4.ok, r4.yaCompletada, r4.pendiente], [true, false, []]);
  const f = bd._v[3];
  assert.equal(f[I('ESTADO VISITA')], 'COMPLETADO');
  assert.equal(f[I('FECHA DEVOLUCION')], '28/12/2026', 'la fecha del cliente');
  assert.equal(f[I('DIAS')], 5);
  assert.ok(esFecha(f[I('ULTIMA_MODIFICACION')]), 'estampa la modificación');
  assert.equal(f[I('ULTIMA_MODIFICACION_POR')], 'DANIEL PEDRAZA');
  const mod = +f[I('ULTIMA_MODIFICACION')], escrituras = bd.escrituras;
  assert.equal(m.log().filter(a => /ESTADO → COMPLETADO/.test(a)).length, 1);

  // Repetir (otro pedido, otra fecha y otros días): queda como estaba.
  const r5 = m.post(completar(4, 'R5', { dias: 99, fecha: '31/12/2026' }));
  assert.deepEqual([r5.ok, r5.yaCompletada, r5.pendiente], [true, true, []]);
  const f5 = bd._v[3];
  assert.equal(f5[I('ESTADO VISITA')], 'COMPLETADO');
  assert.equal(f5[I('FECHA DEVOLUCION')], '28/12/2026');
  assert.equal(f5[I('DIAS')], 5);
  assert.equal(+f5[I('ULTIMA_MODIFICACION')], mod, 'la estampa no se mueve');
  assert.equal(bd.escrituras, escrituras, 'no escribe nada');
  assert.equal(m.log().filter(a => /ESTADO → COMPLETADO/.test(a)).length, 1, 'no se vuelve a dejar constancia');
  // Fila que no existe.
  const r9 = m.post(completar(50, 'R9'));
  assert.deepEqual([r9.ok, r9.error], [false, 'No se encontró la visita. Recarga y vuelve a intentarlo.']);
  // El mismo pedido repetido devuelve la respuesta guardada, sin ejecutar.
  const r4b = m.post(completar(4, 'R4'));
  assert.deepEqual([r4b.ok, r4b.deduplicado, r4b.yaCompletada], [true, true, false]);
  assert.equal(bd.escrituras, escrituras);
});

// ── 5. completarRegistro: citación o bloqueo de documentos que fallan → pendiente ──

test('5. completarRegistro: si falla la citación o el bloqueo de documentos, ok:true y pendiente con la clave correcta', opts, () => {
  const driveCaido = { Drive: { Permissions: {
    list() { throw new Error('Drive no responde'); },
    update() { throw new Error('Drive no responde'); },
  } } };
  const CIT_HEAD = ['# RADICADO', 'FECHA RADICADO', 'QUEJOSO/SOLICITANTE', 'PRESUNTO INFRACTOR', 'DIRECCION', 'FECHA CITACION', 'HORA', 'SUSTANCIADOR', 'EXPEDIENTE'];
  const completar = (m, fila, requestId) => Object.assign({ accion: 'completarRegistro', fila, dias: 2, fecha: '28/12/2026', requestId, ...ADMIN });

  // a) La citación falla (CITACIONES no deja escribir); no hay documentos que bloquear.
  const mA = mundoConBd({ hojas: { CITACIONES: hoja([CIT_HEAD]) } });
  const bdA = mA.hojas['BD VISITAS'];
  bdA._v[3][I('FECHA CITACION')] = '28/12/2026 · 9:00 AM';
  mA.hojas.CITACIONES.appendRow = () => { throw new Error('CITACIONES bloqueada'); };
  const a = mA.post(completar(mA, 4, 'A1'));
  assert.deepEqual([a.ok, a.yaCompletada, a.pendiente], [true, false, ['citacion']]);
  assert.equal(bdA._v[3][I('ESTADO VISITA')], 'COMPLETADO', 'la visita igual queda cerrada');
  assert.equal(mA.hojas.CITACIONES._v.length, 1, 'no entró el renglón');
  assert.ok(mA.logs.some(l => /registro de citación falló: CITACIONES bloqueada/.test(l)));

  // b) El bloqueo de documentos falla (Drive no responde para el acta); la citación salió bien.
  const mB = mundoConBd({ hojas: { CITACIONES: hoja([CIT_HEAD]) }, globales: driveCaido });
  const bdB = mB.hojas['BD VISITAS'];
  bdB._v[3][I('FECHA CITACION')] = '28/12/2026 · 9:00 AM';
  bdB._v[3][I('LINK_XLSX_ACTA')] = 'https://docs.google.com/spreadsheets/d/ACTA-123/edit';
  const b = mB.post(completar(mB, 4, 'B1'));
  assert.deepEqual([b.ok, b.yaCompletada, b.pendiente], [true, false, ['documentos']]);
  assert.equal(bdB._v[3][I('ESTADO VISITA')], 'COMPLETADO');
  assert.equal(mB.hojas.CITACIONES._v.length, 2, 'la citación sí quedó registrada');
  assert.equal(mB.hojas.CITACIONES._v[1][3], '', 'sin CITADO ni NOMBRE PERSONA ATIENDE, el presunto infractor va vacío');
  assert.ok(mB.logs.some(l => /FALLO .*Drive no responde/.test(l)));

  // c) Las dos fallan: las dos claves, en ese orden.
  const mC = mundoConBd({ hojas: { CITACIONES: hoja([CIT_HEAD]) }, globales: driveCaido });
  const bdC = mC.hojas['BD VISITAS'];
  bdC._v[4][I('FECHA CITACION')] = '29/12/2026 · 2:00 PM';
  bdC._v[4][I('LINK_XLSX_ACTA')] = 'https://docs.google.com/spreadsheets/d/ACTA-456/edit';
  mC.hojas.CITACIONES.appendRow = () => { throw new Error('CITACIONES bloqueada'); };
  const c = mC.post(completar(mC, 5, 'C1'));
  assert.deepEqual([c.ok, c.yaCompletada, c.pendiente], [true, false, ['citacion', 'documentos']]);
  assert.equal(bdC._v[4][I('ESTADO VISITA')], 'COMPLETADO');
  // Repetir sobre la ya completada repite solo esas dos partes: sigue ok y sigue pendiente.
  const c2 = mC.post(completar(mC, 5, 'C2'));
  assert.deepEqual([c2.ok, c2.yaCompletada, c2.pendiente], [true, true, ['citacion', 'documentos']]);

  // d) Sin citación y sin documentos: nada pendiente.
  const mD = mundoConBd({ hojas: { CITACIONES: hoja([CIT_HEAD]) } });
  const d = mD.post(completar(mD, 4, 'D1'));
  assert.deepEqual([d.ok, d.pendiente], [true, []]);
});

// ── 6. _filaCitacion: CITADO manda sobre NOMBRE PERSONA ATIENDE ──

test('6. _filaCitacion: con CITADO usa el citado; sin columna CITADO usa NOMBRE PERSONA ATIENDE', opts, () => {
  const m = mundo();
  const ctx = m.ctx;
  const H = ['RADICADO', 'FECHA RADICADO', 'DENUNCIANTE/REMITENTE', 'NOMBRE PERSONA ATIENDE', 'CITADO', 'DIRECCION INFRACCION', 'BARRIO/VEREDA', 'FECHA CITACION'];
  const col = ctx.crearColLookup(H);
  const datos = ['2026-123', '01/09/2026', 'JUAN QUEJOSO', 'PEDRO ATIENDE', 'CARLOS CITADO', 'CL 50 # 32-10', 'Centro', '17/09/2026 · 02:30 PM'];
  const f = ctx._filaCitacion(col, datos);
  assert.ok(f, 'hay citación');
  assert.equal(f[3], 'CARLOS CITADO', 'CITADO manda');
  assert.equal(f[0], '2026-123');
  assert.equal(f[5], '17/09/2026');
  assert.equal(f[6], '02:30 PM');

  // CITADO vacío (celda sin texto): cae en NOMBRE PERSONA ATIENDE.
  const f2 = ctx._filaCitacion(col, ['2026-123', '01/09/2026', 'JUAN QUEJOSO', 'PEDRO ATIENDE', '', 'CL 50 # 32-10', 'Centro', '17/09/2026 · 02:30 PM']);
  assert.equal(f2[3], 'PEDRO ATIENDE');

  // Sin columna CITADO (hoja vieja): NOMBRE PERSONA ATIENDE.
  const H2 = H.filter(h => h !== 'CITADO');
  const col2 = ctx.crearColLookup(H2);
  const datos2 = ['2026-123', '01/09/2026', 'JUAN QUEJOSO', 'PEDRO ATIENDE', 'CL 50 # 32-10', 'Centro', '17/09/2026 · 02:30 PM'];
  const f3 = ctx._filaCitacion(col2, datos2);
  assert.equal(f3[3], 'PEDRO ATIENDE');
  // Con CITADO y sin NOMBRE PERSONA ATIENDE.
  const H3 = H.filter(h => !/PERSONA ATIENDE/.test(h));
  const col3 = ctx.crearColLookup(H3);
  const f4 = ctx._filaCitacion(col3, ['2026-123', '01/09/2026', 'JUAN QUEJOSO', 'CARLOS CITADO', 'CL 50 # 32-10', 'Centro', '17/09/2026 · 02:30 PM']);
  assert.equal(f4[3], 'CARLOS CITADO');
});

// ── Lo que encontró la revisión de GPT ──

test('7. agregar: un guardado anterior del mismo formulario que llega tarde no pisa al más nuevo', opts, () => {
  const m = mundoConBd(), bd = m.hojas['BD VISITAS'];
  const envia = (quien, revision) => {
    const v = BD_HEAD.slice(1, I('LINK_DRIVE') + 1).map(() => '');
    v[I('RADICADO') - 1] = '2026-0200'; v[I('N° VISITA') - 1] = 1; v[I('ESTADO VISITA') - 1] = 'INICIADO'; v[I('DENUNCIANTE/REMITENTE') - 1] = quien;
    return m.post(Object.assign({ accion: 'agregar', clientId: 'C-9', requestId: 'Q' + revision, revision, valores: v }, ADMIN));
  };
  const nuevo = envia('NUEVO', 200), viejo = envia('VIEJO', 100);
  assert.deepEqual([nuevo.ok, viejo.ok, viejo.conflicto], [true, false, true]);
  assert.equal(bd._v[nuevo.fila - 1][I('DENUNCIANTE/REMITENTE')], 'NUEVO');
  assert.equal(envia('ULTIMO', 300).ok, true);
  assert.equal(bd._v[nuevo.fila - 1][I('DENUNCIANTE/REMITENTE')], 'ULTIMO');
});

test('8. dos envíos simultáneos del mismo pedido: el segundo espera, no ejecuta', opts, () => {
  let tomado = 0, suelto = 0;
  const m = mundoConBd();
  m.ctx.LockService.getUserLock = () => ({ tryLock: () => { tomado++; return true; }, releaseLock: () => { suelto++; } });
  const p = { accion: 'completarRegistro', requestId: 'S1', sesionUsuario: 'DANIEL PEDRAZA' };
  assert.equal(m.ctx._dedupRequestInicio(p), null);
  assert.equal(m.ctx._dedupRequestInicio(p).enCurso, true);
  assert.equal(tomado, suelto); assert.ok(tomado >= 2);
});

test('10. reintentar lo pendiente no cierra una visita que reabrieron entre tanto', opts, () => {
  const m = mundoConBd(), bd = m.hojas['BD VISITAS'];
  const r = m.post({ accion: 'completarRegistro', fila: 4, soloPendientes: true, requestId: 'T1', ...ADMIN });
  assert.equal(r.ok, false); assert.match(r.error, /se reabrió/);
  assert.equal(bd._v[3][I('ESTADO VISITA')], 'INICIADO');
});

test('11. si el cierre se corta a la mitad la visita sigue iniciada y al repetir queda completa', opts, () => {
  const m = mundoConBd(), bd = m.hojas['BD VISITAS'];
  const real = m.ctx._estamparModificacion;
  m.ctx._estamparModificacion = () => { throw new Error('Sheets no responde'); };
  const p = (id) => ({ accion: 'completarRegistro', fila: 4, dias: 5, fecha: '28/12/2026', requestId: id, ...ADMIN });
  assert.equal(m.post(p('U1')).ok, false);
  assert.equal(bd._v[3][I('ESTADO VISITA')], 'INICIADO');
  m.ctx._estamparModificacion = real;
  assert.equal(m.post(p('U2')).ok, true);
  assert.deepEqual([bd._v[3][I('ESTADO VISITA')], bd._v[3][I('FECHA DEVOLUCION')]], ['COMPLETADO', '28/12/2026']);
});

test('12. si el intento anterior falló, dos reintentos en espera no ejecutan los dos; sin candado no se ejecuta', opts, () => {
  const m = mundoConBd(), p = { accion: 'completarRegistro', requestId: 'V1', sesionUsuario: 'DANIEL PEDRAZA' };
  let libre = true; m.ctx.LockService.getUserLock = () => ({ tryLock: () => libre, releaseLock() {} });
  assert.equal(m.ctx._dedupRequestInicio(p), null);
  let n = 0; m.ctx.Utilities.sleep = () => { if (++n === 1) { m.ctx._dedupRequestFin(p, { ok: false, error: 'x' }); assert.equal(m.ctx._dedupRequestInicio(p), null); } };
  assert.equal(m.ctx._dedupRequestInicio(p).enCurso, true);
  libre = false; assert.equal(m.ctx._dedupRequestInicio({ ...p, requestId: 'V2' }).enCurso, true);
});
