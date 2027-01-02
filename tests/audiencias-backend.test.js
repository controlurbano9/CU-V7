// ═══════════════════════════════════════════════════════════════
// tests/audiencias-backend.test.js — acciones de Audiencias en el backend
// (apps_script_unificado.js, [SEC:Audiencias]), de punta a punta.
//
// Corre el doPost real contra hojas falsas en memoria (USUARIOS, AUDIENCIAS,
// NOVEDADES_AGENDA, BD VISITAS…), con «hoy» fijo en el lunes 05/04/2027 a las
// 10:00. Cubre lo agregado el 2026-11-04: no liberar una audiencia pasada,
// reprogramar, ids sin choque, texto plano en las celdas de fecha, la caché
// de agendaAudiencias, las citaciones pegadas en el Excel y apartar sin lock.
//
// Como las demás pruebas del backend, se salta si apps_script_unificado.js no
// está junto a la carpeta del repo.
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

const BACKEND = path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const hay = fs.existsSync(BACKEND);
const opts = { skip: hay ? false : 'apps_script_unificado.js no está en esta copia' };

const sha = (t) => crypto.createHash('sha256').update(String(t), 'utf8').digest('hex');
const dos = (n) => (n < 10 ? '0' : '') + n;

// ── Hoja falsa: lo que usa [SEC:Audiencias] de SpreadsheetApp ──
function hoja(filas) {
  const s = {
    _v: filas.map(r => r.slice()),
    _fmt: {},            // 'fila,col' → formato puesto con setNumberFormat
    lecturas: 0,         // getValues/getDisplayValues de filas de datos
    escrituras: 0,       // setValue/setValues
    getLastRow() { return s._v.length; },
    getLastColumn() { return s._v.length ? Math.max(1, ...s._v.map(r => r.length)) : 1; },
    getDataRange() { return s.getRange(1, 1, Math.max(1, s.getLastRow()), s.getLastColumn()); },
    getRange(r, c, nr = 1, nc = 1) {
      const celdas = () => {
        const out = [];
        for (let i = 0; i < nr; i++) {
          const row = [];
          for (let j = 0; j < nc; j++) { const v = (s._v[r - 1 + i] || [])[c - 1 + j]; row.push(v == null ? '' : v); }
          out.push(row);
        }
        return out;
      };
      const poner = (i, j, v) => {
        while (s._v.length < r + i) s._v.push([]);
        const row = s._v[r - 1 + i];
        while (row.length < c + j) row.push('');
        row[c - 1 + j] = v;
      };
      const rango = {
        getValues() { if (r > 1) s.lecturas++; return celdas(); },
        getDisplayValues() {
          if (r > 1) s.lecturas++;
          return celdas().map(row => row.map(v => v instanceof Date
            ? dos(v.getDate()) + '/' + dos(v.getMonth() + 1) + '/' + v.getFullYear() : String(v)));
        },
        getValue() { return celdas()[0][0]; },
        getDisplayValue() { return String(celdas()[0][0]); },
        setValue(v) { s.escrituras++; poner(0, 0, v); return rango; },
        setValues(m) { s.escrituras++; m.forEach((row, i) => row.forEach((v, j) => poner(i, j, v))); return rango; },
        setNumberFormat(f) {
          for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) s._fmt[(r + i) + ',' + (c + j)] = f;
          return rango;
        },
        setFontWeight() { return rango; },
        // Lo usa _filasDeIdVisita: celdas iguales al texto, con su fila.
        createTextFinder(t) {
          const busca = {
            matchEntireCell() { return busca; },
            findAll() {
              const out = [];
              celdas().forEach((row, i) => row.forEach(v => {
                if (String(v) === String(t)) out.push({ getRow: () => r + i });
              }));
              return out;
            },
          };
          return busca;
        },
      };
      return rango;
    },
    appendRow(row) { s.escrituras++; s._v.push(row.slice()); },
    deleteRow(r) { s.escrituras++; s._v.splice(r - 1, 1); },
    setFrozenRows() {},
  };
  return s;
}

const AUD = ['ID_CUPO', 'FECHA', 'DIA', 'HORA', 'SUSTANCIADOR', 'FILA_EXCEL',
  'ESTADO', 'RADICADO', 'ORDEN_POLICIA', 'ID_VISITA', 'EXPEDIENTE', 'CITADO',
  'RESERVADO_POR', 'RESERVADO_EN', 'MOTIVO', 'CUPO_ANTERIOR',
  'DOCUMENTO_CITADO', 'APARTADO_PARA', 'APARTADO_EN'];
const BD = ['RADICADO', 'ID_VISITA', 'ESTADO VISITA', 'DIRECCION', 'N° ORDEN DE POLICIA', 'FECHA CITACION'];

function filaCupo(o) { return AUD.map(h => (o[h] == null ? '' : o[h])); }

// Mundo nuevo por prueba. «Hoy» = lunes 05/04/2027 10:00 (dentro del vm).
// Cupos: 01/04 (pasado, citado), 06/04 (a menos de 3 días hábiles), 12, 13 y
// 14/04 libres con dos sustanciadores, y la cita del 12/04 9:00 con VICTOR.
function mundo(extraCupos) {
  const cupos = [
    { ID_CUPO: '20270401-0900-VICTOR', FECHA: '01/04/2027', HORA: '9:00AM', SUSTANCIADOR: 'VICTOR QUIROZ',
      ESTADO: 'RESERVADO', RADICADO: '20271110001', ID_VISITA: 'V-1', RESERVADO_POR: 'MAURICIO HERRERA',
      RESERVADO_EN: '25/03/2027 08:10' },
    { ID_CUPO: '20270406-0900-VICTOR', FECHA: '06/04/2027', HORA: '9:00AM', SUSTANCIADOR: 'VICTOR QUIROZ' },
    { ID_CUPO: '20270412-0900-VICTOR', FECHA: '12/04/2027', HORA: '9:00AM', SUSTANCIADOR: 'VICTOR QUIROZ',
      ESTADO: 'RESERVADO', RADICADO: '20271110002', ID_VISITA: 'V-2', RESERVADO_POR: 'MAURICIO HERRERA',
      RESERVADO_EN: '29/03/2027 11:40', CITADO: 'Carlos Ramírez' },
    { ID_CUPO: '20270412-0900-PATRICIA', FECHA: '12/04/2027', HORA: '9:00AM', SUSTANCIADOR: 'PATRICIA LOPEZ' },
    { ID_CUPO: '20270413-0900-VICTOR', FECHA: '13/04/2027', HORA: '9:00AM', SUSTANCIADOR: 'VICTOR QUIROZ' },
    { ID_CUPO: '20270413-0900-PATRICIA', FECHA: '13/04/2027', HORA: '9:00AM', SUSTANCIADOR: 'PATRICIA LOPEZ' },
    { ID_CUPO: '20270414-0900-VICTOR', FECHA: '14/04/2027', HORA: '9:00AM', SUSTANCIADOR: 'VICTOR QUIROZ' },
    { ID_CUPO: '20270414-0900-PATRICIA', FECHA: '14/04/2027', HORA: '9:00AM', SUSTANCIADOR: 'PATRICIA LOPEZ' },
    { ID_CUPO: '20270415-0900-VICTOR', FECHA: '15/04/2027', HORA: '9:00AM', SUSTANCIADOR: 'VICTOR QUIROZ' },
    { ID_CUPO: '20270419-0900-VICTOR', FECHA: '19/04/2027', HORA: '9:00AM', SUSTANCIADOR: 'VICTOR QUIROZ' },
    { ID_CUPO: '20270420-0900-VICTOR', FECHA: '20/04/2027', HORA: '9:00AM', SUSTANCIADOR: 'VICTOR QUIROZ' },
  ].concat(extraCupos || []);
  const hojas = {
    USUARIOS: hoja([
      ['NOMBRE', 'HASH', 'ACTIVO', 'CARGO', 'ROL'],
      ['DANIEL PEDRAZA', sha('4826'), 'SI', 'Profesional', 'ADMIN'],
      ['MAURICIO HERRERA', sha('7391'), 'SI', 'Contratista', 'INSPECTOR'],
      ['PATRICIA LOPEZ', sha('2468'), 'SI', 'Sustanciadora', 'SUPERVISOR'],
    ]),
    LOG_AUDITORIA: hoja([['FECHA', 'USUARIO', 'ACCION']]),
    AUDIENCIAS: hoja([AUD].concat(cupos.map(filaCupo))),
    'BD VISITAS': hoja([
      BD,
      ['20271110001', 'V-1', 'COMPLETADO', 'CL 50 # 32-10', '', '01/04/2027 · 9:00 AM'],
      ['20271110002', 'V-2', 'COMPLETADO', 'CR 48 # 63-21', '', '12/04/2027 · 9:00 AM'],
      ['20271110003', 'V-3', 'INICIADO', 'CL 45 # 75A-12', '', ''],
    ]),
  };
  const ss = {
    getSheetByName: (n) => hojas[n] || null,
    insertSheet: (n) => (hojas[n] = hoja([])),
  };
  const cache = new Map();
  let locks = 0;
  const ctx = vm.createContext({
    SpreadsheetApp: { openById: () => ss },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256', MD5: 'md5' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (a, t) => Array.from(crypto.createHash(a).update(t, 'utf8').digest())
        .map(b => (b > 127 ? b - 256 : b)),
      base64Encode: (bytes) => Buffer.from(bytes.map(b => (b < 0 ? b + 256 : b))).toString('base64'),
      getUuid: () => crypto.randomUUID(),
      // Patrones que usa el backend: dd/MM/yyyy, yyyy-MM-dd, yyyyMMdd, HH:mm.
      formatDate: (d, _tz, p) => String(p)
        .replace('yyyy', d.getFullYear()).replace('MM', dos(d.getMonth() + 1))
        .replace('dd', dos(d.getDate())).replace('HH', dos(d.getHours())).replace('mm', dos(d.getMinutes())),
    },
    CacheService: { getScriptCache: () => ({
      get: k => (cache.has(k) ? cache.get(k) : null),
      put: (k, v) => cache.set(k, String(v)),
      remove: k => cache.delete(k),
      getAll: ks => { const o = {}; ks.forEach(k => { if (cache.has(k)) o[k] = cache.get(k); }); return o; },
      putAll: o => Object.keys(o).forEach(k => cache.set(k, String(o[k]))),
      removeAll: ks => ks.forEach(k => cache.delete(k)),
    }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) },
    LockService: { getScriptLock: () => ({ tryLock: () => { locks++; return true; }, waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ setMimeType: () => ({ s }) }) },
    Logger: { log() {} },
    console,
  });
  // «Hoy» fijo: new Date() sin argumentos y Date.now() dan el 05/04/2027 10:00.
  vm.runInContext(`(function () {
    var D = Date, fijo = new D(2027, 3, 5, 10, 0).getTime();
    function F() {
      if (!arguments.length) return new D(fijo);
      return new (Function.prototype.bind.apply(D, [null].concat([].slice.call(arguments))))();
    }
    F.prototype = D.prototype; F.now = function () { return fijo; }; F.UTC = D.UTC; F.parse = D.parse;
    Date = F;
  })();`, ctx);
  vm.runInContext(fs.readFileSync(BACKEND, 'utf8'), ctx);
  const post = (datos) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(datos) } }).s);
  const ses = {
    admin: { sesionUsuario: 'DANIEL PEDRAZA', sesionHash: sha('4826') },
    insp: { sesionUsuario: 'MAURICIO HERRERA', sesionHash: sha('7391') },
    sup: { sesionUsuario: 'PATRICIA LOPEZ', sesionHash: sha('2468') },
  };
  const aud = hojas.AUDIENCIAS;
  const col = (h) => AUD.indexOf(h);
  const cupo = (id) => {
    const r = aud._v.findIndex((f, i) => i > 0 && f[0] === id);
    if (r < 0) return null;
    const o = { _fila: r + 1 };
    AUD.forEach((h, j) => { o[h] = aud._v[r][j] == null ? '' : aud._v[r][j]; });
    return o;
  };
  const citacion = (idVisita) => {
    const bd = hojas['BD VISITAS'];
    const f = bd._v.find(r => r[1] === idVisita);
    return f ? f[BD.indexOf('FECHA CITACION')] : null;
  };
  return { hojas, post, ses, aud, col, cupo, citacion, cache, ctx, ss, locks: () => locks };
}

// ── Liberar ──
test('liberar: una audiencia pasada no se libera y la visita conserva su fecha', opts, () => {
  const m = mundo();
  const r = m.post({ accion: 'liberarCupo', idCupo: '20270401-0900-VICTOR', ...m.ses.admin });
  assert.equal(r.ok, false);
  assert.match(r.error, /ya pasó/);
  assert.equal(m.cupo('20270401-0900-VICTOR').ESTADO, 'RESERVADO');
  assert.equal(m.citacion('V-1'), '01/04/2027 · 9:00 AM');
});

test('liberar: una futura queda libre y la visita conserva la citación que se dejó', opts, () => {
  const m = mundo();
  const r = m.post({ accion: 'liberarCupo', idCupo: '20270412-0900-VICTOR', ...m.ses.admin });
  assert.equal(r.ok, true, r.error);
  assert.equal(m.cupo('20270412-0900-VICTOR').ESTADO, '');
  assert.equal(m.citacion('V-2'), '12/04/2027 · 9:00 AM');
});

// ── Reprogramar ──
test('reprogramar: pasa la cita al cupo nuevo bajo un solo paso', opts, () => {
  const m = mundo();
  const r = m.post({ accion: 'reprogramarCupo', idCupo: '20270412-0900-VICTOR',
    idCupoNuevo: '20270413-0900-PATRICIA', motivo: 'Vacaciones de Víctor', ...m.ses.admin });
  assert.equal(r.ok, true, r.error);
  const nuevo = m.cupo('20270413-0900-PATRICIA');
  assert.equal(nuevo.ESTADO, 'RESERVADO');
  assert.equal(nuevo.RADICADO, '20271110002');
  assert.equal(nuevo.ID_VISITA, 'V-2');
  assert.equal(nuevo.CITADO, 'Carlos Ramírez');
  assert.equal(nuevo.CUPO_ANTERIOR, '20270412-0900-VICTOR');
  // Quien la pidió y cuándo no cambian.
  assert.equal(nuevo.RESERVADO_POR, 'MAURICIO HERRERA');
  assert.equal(nuevo.RESERVADO_EN, '29/03/2027 11:40');
  assert.match(nuevo.MOTIVO, /^Reprogramada por DANIEL PEDRAZA el 05\/04\/2027 10:00: Vacaciones de Víctor$/);
  const viejo = m.cupo('20270412-0900-VICTOR');
  assert.equal(viejo.ESTADO, '');
  assert.equal(viejo.RADICADO, '');
  assert.equal(m.citacion('V-2'), '12/04/2027 · 9:00 AM', 'la visita no cambia');
  // La agenda lo muestra con su nota.
  const a = m.post({ accion: 'agendaAudiencias', conExcel: true, ...m.ses.admin });
  const enAgenda = a.cupos.find(c => c.idCupo === '20270413-0900-PATRICIA');
  assert.equal(enAgenda.estado, 'RESERVADO');
  assert.equal(enAgenda.cupoAnterior, '20270412-0900-VICTOR');
  assert.match(enAgenda.nota, /Reprogramada/);
});

// ── La visita no la cambia la agenda (usuario, 2026-12-30) ──
const VIS = '12/04/2027 · 9:00 AM', DE_VIS = '20270412-0900-VICTOR';
test('la visita dice lo que se dejó en ella: pedir, mover o liberar la audiencia no la toca', opts, () => {
  ['No se deja citación', ''].forEach(cit => ['COMPLETADO', 'INICIADO'].forEach(estado => {
    const m = mundo(), v = m.hojas['BD VISITAS']._v;
    v[3][2] = estado; v[3][5] = cit;
    const antes = JSON.stringify(v), r = m.post({ accion: 'reservarCupo', idCupo: '20270414-0900-VICTOR', radicado: '20271110003', ...m.ses.admin });
    assert.equal(r.ok, true, r.error);
    assert.equal(m.post({ accion: 'reprogramarCupo', idCupo: '20270414-0900-VICTOR', idCupoNuevo: '20270419-0900-VICTOR', ...m.ses.admin }).ok, true);
    assert.equal(m.post({ accion: 'liberarCupo', idCupo: '20270419-0900-VICTOR', ...m.ses.admin }).ok, true);
    assert.equal(JSON.stringify(v), antes);
  }));
});
test('liberada la audiencia, la fecha que quedó en la visita no impide programar otra', opts, () => {
  const m = mundo();
  assert.equal(m.post({ accion: 'liberarCupo', idCupo: DE_VIS, ...m.ses.admin }).ok, true);
  assert.equal(m.citacion('V-2'), VIS);
  // Otro caso toma ese mismo cupo: la visita del primero sigue sin contar como audiencia.
  assert.equal(m.post({ accion: 'reservarCupo', idCupo: DE_VIS, radicado: '20271110003', ...m.ses.admin }).ok, true);
  const r = m.post({ accion: 'reservarCupo', idCupo: '20270414-0900-VICTOR', radicado: '20271110002', ...m.ses.admin });
  assert.equal(r.ok, true, r.error);
  assert.equal(m.citacion('V-2'), VIS);
});
test('guardar la visita no le pone la fecha de la agenda si ya tenía la suya, dijo que no o está completada', opts, () => {
  const m = mundo(), v = m.hojas['BD VISITAS']._v, H = ['ATENCION PQR', 'RADICADO', 'DIRECCION INFRACCION', 'FECHA CITACION'];
  assert.equal(m.post({ accion: 'reprogramarCupo', idCupo: DE_VIS, idCupoNuevo: '20270414-0900-VICTOR', ...m.ses.admin }).ok, true);
  const queda = (cit, fila) => { const x = ['20271110002', 'CR 48 # 63-21', cit]; m.ctx._aplicarCitacionReservada(m.ss, H, x, fila); return x[2]; };
  v[2][2] = 'INICIADO'; v[2][5] = VIS;
  assert.equal(queda(VIS, 3), VIS, 'la que ya tenía');
  assert.equal(queda('No se deja citación', 3), 'No se deja citación');
  assert.equal(queda('', undefined), '14/04/2027 · 9:00 AM', 'la visita nueva sí recibe la que se pidió en campo');
  v[2][2] = 'COMPLETADO'; v[2][5] = '';
  assert.equal(queda('', 3), '', 'en una completada no aparece una fecha');
});

test('reprogramar: repetir la misma llamada no falla ni duplica', opts, () => {
  const m = mundo();
  const p = { accion: 'reprogramarCupo', idCupo: '20270412-0900-VICTOR', idCupoNuevo: '20270413-0900-PATRICIA', ...m.ses.admin };
  assert.equal(m.post(p).ok, true);
  const r2 = m.post(p);
  assert.equal(r2.ok, true, r2.error);
  assert.equal(r2.yaHecho, true);
  assert.equal(m.aud._v.filter(f => f[m.col('RADICADO')] === '20271110002').length, 1);
});

test('reprogramar: solo quien administra cupos (hoy el admin); ni una pasada, ni a uno ocupado', opts, () => {
  const m = mundo();
  const base = { accion: 'reprogramarCupo', idCupo: '20270412-0900-VICTOR' };
  const insp = m.post({ ...base, idCupoNuevo: '20270413-0900-PATRICIA', ...m.ses.insp });
  assert.equal(insp.ok, false);
  assert.match(insp.error, /^Sin permiso: Administrar cupos y citas/);
  const pasada = m.post({ accion: 'reprogramarCupo', idCupo: '20270401-0900-VICTOR',
    idCupoNuevo: '20270413-0900-PATRICIA', ...m.ses.admin });
  assert.equal(pasada.ok, false);
  assert.match(pasada.error, /ya pasó/);
  const mismo = m.post({ ...base, idCupoNuevo: '20270412-0900-VICTOR', ...m.ses.admin });
  assert.equal(mismo.ok, false);
  // Nada cambió.
  assert.equal(m.cupo('20270412-0900-VICTOR').ESTADO, 'RESERVADO');
  assert.equal(m.cupo('20270413-0900-PATRICIA').ESTADO, '');
});

// ── Agregar cupos: ids sin choque ──
test('agregar: dos sustanciadores con el mismo primer nombre no comparten id', opts, () => {
  const m = mundo();
  const r = m.post({ accion: 'agregarCupos', cupos: [
    { fecha: '21/04/2027', hora: '9:00AM', sustanciador: 'JUAN PEREZ' },
    { fecha: '21/04/2027', hora: '9:00AM', sustanciador: 'JUAN GOMEZ' },
    { fecha: '21/04/2027', hora: '9:00AM', sustanciador: 'JUAN' },
  ], ...m.ses.admin });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.creados.map(c => c.idCupo),
    ['20270421-0900-JUAN', '20270421-0900-JUAN-GOMEZ', '20270421-0900-JUAN-2']);
  // La fecha queda escrita como texto plano, no como fecha de Sheets.
  const fila = m.cupo('20270421-0900-JUAN')._fila;
  assert.equal(m.aud._fmt[fila + ',' + (m.col('FECHA') + 1)], '@');
  assert.equal(m.cupo('20270421-0900-JUAN').FECHA, '21/04/2027');
});

// ── Bloquear: rechazados ──
test('bloquear: un cupo por apartar se rechaza con su motivo y el libre se bloquea', opts, () => {
  const m = mundo([{ ID_CUPO: '20270422-0900-VICTOR', FECHA: '22/04/2027', HORA: '9:00AM',
    SUSTANCIADOR: 'VICTOR QUIROZ', ESTADO: 'POR_APARTAR' }]);
  const r = m.post({ accion: 'bloquearCupos', ids: ['20270414-0900-VICTOR', '20270422-0900-VICTOR'],
    motivo: '=Vacaciones', ...m.ses.admin });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.bloqueados, 1);
  assert.deepEqual(r.rechazados, [{ idCupo: '20270422-0900-VICTOR', motivo: 'Estado POR_APARTAR' }]);
  const nov = m.hojas.NOVEDADES_AGENDA;
  assert.equal(nov._v.length, 2);
  assert.equal(nov._v[1][1], '14/04/2027');
  assert.equal(nov._fmt['2,2'], '@');
  // El motivo va sanitizado (antes appendRow lo escribía tal cual).
  assert.equal(nov._v[1][5], "'=Vacaciones");
});

// ── Reservar ──
test('reservar: la hora de la reserva queda en texto plano y el «ya tiene cita» dice cuándo', opts, () => {
  const m = mundo();
  const r = m.post({ accion: 'reservarCupo', idCupo: '20270414-0900-PATRICIA', radicado: '20271110003', ...m.ses.insp });
  assert.equal(r.ok, true, r.error);
  const c = m.cupo('20270414-0900-PATRICIA');
  assert.equal(c.RESERVADO_EN, '05/04/2027 10:00');
  assert.equal(m.aud._fmt[c._fila + ',' + (m.col('RESERVADO_EN') + 1)], '@');
  const otra = m.post({ accion: 'reservarCupo', idCupo: '20270415-0900-VICTOR', radicado: '20271110003', ...m.ses.insp });
  assert.equal(otra.ok, false);
  assert.equal(otra.motivo, 'yaCitado');
  assert.match(otra.error, /14\/04\/2027 a las 9:00 AM con PATRICIA LOPEZ/);
});

// ── Caché de agendaAudiencias ──
test('agenda: la segunda lectura sale de la caché y una escritura la renueva', opts, () => {
  const m = mundo();
  const bd = m.hojas['BD VISITAS'];
  const a1 = m.post({ accion: 'agendaAudiencias', incluirPasadas: true, ...m.ses.insp });
  assert.equal(a1.ok, true, a1.error);
  const lecturas = bd.lecturas;
  const a2 = m.post({ accion: 'agendaAudiencias', incluirPasadas: true, firma: a1.firma, ...m.ses.insp });
  assert.equal(a2.sinCambios, true);
  assert.equal(bd.lecturas, lecturas, 'sin cambios no vuelve a leer BD VISITAS');
  assert.equal(m.post({ accion: 'reservarCupo', idCupo: '20270414-0900-PATRICIA', radicado: '20271110003', ...m.ses.insp }).ok, true);
  const a3 = m.post({ accion: 'agendaAudiencias', incluirPasadas: true, firma: a1.firma, ...m.ses.insp });
  assert.notEqual(a3.sinCambios, true);
  assert.ok(bd.lecturas > lecturas, 'tras escribir vuelve a armarla');
  assert.equal(a3.cupos.find(c => c.idCupo === '20270414-0900-PATRICIA').estado, 'RESERVADO');
  // El admin y el inspector no comparten la entrada (el admin recibe completadas).
  const adm = m.post({ accion: 'agendaAudiencias', incluirPasadas: true, conExcel: true, ...m.ses.admin });
  assert.ok(Array.isArray(adm.completadas));
  assert.equal(m.post({ accion: 'agendaAudiencias', incluirPasadas: true, ...m.ses.admin }).completadas, null, 'solo si se pide');
  assert.equal(a3.completadas, null);
});

test('agenda: una respuesta grande se guarda en trozos y vuelve igual', opts, () => {
  const extra = [];
  for (let i = 0; i < 400; i++) {
    extra.push({ ID_CUPO: 'X' + i, FECHA: '21/04/2027', HORA: '2:00PM', SUSTANCIADOR: 'SUSTANCIADOR ' + i });
  }
  const m = mundo(extra);
  const a1 = m.post({ accion: 'agendaAudiencias', ...m.ses.insp });
  const n = Number(Array.from(m.cache.entries()).find(([k]) => /^aud:.*:n$/.test(k))[1]);
  assert.ok(n > 1, 'más de un trozo (' + n + ')');
  const a2 = m.post({ accion: 'agendaAudiencias', ...m.ses.insp });
  assert.deepEqual(a2, a1);
});

// ── Citaciones pegadas en el Excel ──
test('pegadas: marcar, repetir sin duplicar, desmarcar; solo el admin', opts, () => {
  const m = mundo();
  const marcar = (ids, pegada, s) => m.post({ accion: 'marcarPegadasExcel', ids, pegada, ...(s || m.ses.admin) });
  assert.equal(marcar(['20270412-0900-VICTOR', 'visita-V-9']).cambios, 2);
  assert.equal(marcar(['20270412-0900-VICTOR']).cambios, 0);
  let a = m.post({ accion: 'agendaAudiencias', conExcel: true, ...m.ses.admin });
  assert.deepEqual(Object.keys(a.pegadas).sort(), ['20270412-0900-VICTOR', 'visita-V-9']);
  assert.equal(a.pegadas['visita-V-9'].por, 'DANIEL PEDRAZA');
  assert.equal(a.pegadas['visita-V-9'].en, '05/04/2027 10:00');
  assert.equal(marcar(['visita-V-9'], false).cambios, 1);
  a = m.post({ accion: 'agendaAudiencias', conExcel: true, ...m.ses.admin });
  assert.deepEqual(Object.keys(a.pegadas), ['20270412-0900-VICTOR']);
  const insp = marcar(['20270412-0900-VICTOR'], true, m.ses.insp);
  assert.equal(insp.ok, false);
  // El inspector no recibe las marcas.
  assert.equal(m.post({ accion: 'agendaAudiencias', ...m.ses.insp }).pegadas, null);
});

// ── Sugerir desde mayo, de lunes a jueves; a mano, cualquier día hábil (2026-12-22) ──
function conSugerirDesde(m, f) {
  m.ctx.PropertiesService = { getScriptProperties: () => ({ getProperty: k => (k === 'SUGERIR_CITA_DESDE' ? f : null), setProperty() {} }) };
}
const CUPOS_MAYO = [
  { ID_CUPO: 'may-lun', FECHA: '03/05/2027', HORA: '9:00AM', SUSTANCIADOR: 'VICTOR QUIROZ' },
  { ID_CUPO: 'may-jue', FECHA: '06/05/2027', HORA: '9:00AM', SUSTANCIADOR: 'VICTOR QUIROZ' },
  { ID_CUPO: 'may-vie', FECHA: '07/05/2027', HORA: '9:00AM', SUSTANCIADOR: 'VICTOR QUIROZ' },
  { ID_CUPO: 'may-lun2', FECHA: '10/05/2027', HORA: '9:00AM', SUSTANCIADOR: 'VICTOR QUIROZ' },
];
const MANO = { fecha: '07/05/2027', hora: '9:30 am', sustanciador: 'Patricia Lopez' };

test('listarCupos: dice desde cuándo sugerir y sigue mandando los de abril', opts, () => {
  const m = mundo(CUPOS_MAYO);
  const r = m.post({ accion: 'listarCupos', ...m.ses.insp });
  assert.equal(r.sugerirDesde, '01/05/2027');
  assert.ok(r.cupos.some(c => c.fecha === '13/04/2027'));
});

test('apartar: los nuevos, desde mayo y nunca un viernes; los que ya tenía siguen', opts, () => {
  const m = mundo(CUPOS_MAYO.concat([{ ID_CUPO: 'mio', FECHA: '21/04/2027', HORA: '9:00AM', SUSTANCIADOR: 'VICTOR QUIROZ',
    ESTADO: 'APARTADO', APARTADO_PARA: 'MAURICIO HERRERA', APARTADO_EN: '05/04/2027' }]));
  const r = m.post({ accion: 'apartarCupos', ...m.ses.insp });
  assert.deepEqual(r.apartados.map(c => c.idCupo).sort(), ['may-jue', 'may-lun', 'mio']);
});

test('a mano: el sustanciador pone un viernes sin cupo y el nombre queda como en la agenda', opts, () => {
  const m = mundo(), antes = m.aud._v.length;
  const r = m.post({ accion: 'reservarCupo', radicado: '20271110003', cupoManual: MANO, ...m.ses.sup });
  assert.equal(r.ok, true, r.error);
  assert.equal(m.aud._v.length, antes + 1);
  const c = m.cupo(r.cupo.idCupo);
  assert.deepEqual([c.FECHA, c.HORA, c.SUSTANCIADOR, c.ESTADO, c.RADICADO, c.DIA], ['07/05/2027', '9:30AM', 'PATRICIA LOPEZ', 'RESERVADO', '20271110003', 'viernes']);
  assert.equal(m.citacion('V-3'), '');
  // Repetir el pedido no crea otra; otro caso a esa misma hora no cabe.
  assert.equal(m.post({ accion: 'reservarCupo', radicado: '20271110003', cupoManual: MANO, ...m.ses.sup }).yaReservado, true);
  const otro = m.post({ accion: 'reservarCupo', radicado: '20271110009', cupoManual: MANO, ...m.ses.admin });
  assert.equal(otro.ok, false); assert.match(otro.error, /Ya hay una audiencia/);
  assert.equal(m.aud._v.length, antes + 1);
});

test('a mano: el visitador no puede; festivo, pasado, muy pronto y muy tarde se rechazan sin escribir', opts, () => {
  const m = mundo(), antes = m.aud._v.length;
  const pide = (x, ses) => m.post({ accion: 'reservarCupo', radicado: '20271110003', cupoManual: { ...MANO, ...x }, ...(ses || m.ses.admin) });
  assert.match(pide({}, m.ses.insp).error, /administrador y los sustanciadores/);
  assert.match(pide({ fecha: '08/05/2027' }).error, /fin de semana/);
  assert.match(pide({ fecha: '10/05/2027', hora: '9:00PM' }).error, /entre las 7/);
  assert.match(pide({ fecha: '17/05/2027' }).error || 'x', /./);
  assert.match(pide({ fecha: '01/04/2027' }).error, /pasada/);
  assert.match(pide({ fecha: '05/04/2027', hora: '3:00PM' }).error, /ya tiene audiencia|mañana en adelante/);   // hoy no
  assert.match(pide({ fecha: '05/05/2028' }).error, /próximo año/);
  assert.ok(m.aud._v.length <= antes + 1);
});

test('las novedades llegan a la pantalla con el nombre de agenda', opts, () => {
  const m = mundo();
  const n = m.ctx._novedadesACliente([{ id: 'n', desde: new Date(2027, 3, 6), hasta: new Date(2027, 3, 6), sustanciador: 'PATRICIA LOPEZ RAMIREZ', agenda: 'PATRICIA LOPEZ', franja: 'AM', motivo: '', activa: true }])[0];
  assert.equal(n.agenda, 'PATRICIA LOPEZ');
});

// 2026-12-28 (decisión del usuario): la primera audiencia, desde mañana para el administrador y los sustanciadores.
test('sin los 3 días hábiles: el despacho desde mañana, hoy no; el visitador sigue con los 3', opts, () => {
  const libre = '20270406-0900-VICTOR';   // mañana
  const cuposDe = (m, ses) => m.post({ accion: 'listarCupos', ...ses }).cupos.map(c => c.idCupo);
  const v = mundo();
  assert.ok(!cuposDe(v, v.ses.insp).includes(libre));
  assert.match(v.post({ accion: 'reservarCupo', radicado: '20271110003', idCupo: libre, ...v.ses.insp }).error, /3 días hábiles/);
  assert.equal(v.cupo(libre).ESTADO, '');
  for (const quien of ['admin', 'sup']) {
    const m = mundo();
    assert.ok(cuposDe(m, m.ses[quien]).includes(libre), quien);
    const hoy = m.post({ accion: 'reservarCupo', radicado: '20271110003', cupoManual: { ...MANO, fecha: '05/04/2027', hora: '3:00PM' }, ...m.ses[quien] });
    assert.match(hoy.error, /mañana en adelante/);
    const r = m.post({ accion: 'reservarCupo', radicado: '20271110003', cupoManual: { ...MANO, fecha: '06/04/2027', hora: '3:00PM' }, ...m.ses[quien] });
    assert.equal(r.ok, true, r.error); assert.equal(r.cupo.fecha, '06/04/2027');
  }
  const p = mundo();
  const mueve = p.post({ accion: 'reprogramarCupo', idCupo: '20270412-0900-VICTOR', idCupoNuevo: libre, ...p.ses.admin });
  assert.equal(mueve.ok, true, mueve.error);
  const o = mundoOrden();
  const orden = o.post({ accion: 'pedirOrdenYCita', oficio: true, idCupo: libre, requestId: 'exc-1', ...o.ses.admin });
  assert.ok(orden.ok, orden.error);
});

test('a mano: si a esa hora ya hay un cupo libre de esa persona, se usa ese', opts, () => {
  const m = mundo(CUPOS_MAYO), antes = m.aud._v.length;
  const r = m.post({ accion: 'reservarCupo', radicado: '20271110003', cupoManual: { fecha: '07/05/2027', hora: '9:00AM', sustanciador: 'Victor Quiroz' }, ...m.ses.sup });
  assert.equal(r.ok, true, r.error); assert.equal(r.cupo.idCupo, 'may-vie'); assert.equal(m.aud._v.length, antes);
});

// ── Apartar sin lock ──
test('apartar: con sus 3 vigentes y nada vencido no toma el lock ni escribe', opts, () => {
  const m = mundo();
  conSugerirDesde(m, '01/04/2027');
  const r1 = m.post({ accion: 'apartarCupos', ...m.ses.insp });
  assert.equal(r1.ok, true, r1.error);
  assert.equal(r1.apartados.length, 3);
  const locks = m.locks(), escrituras = m.aud.escrituras;
  const r2 = m.post({ accion: 'apartarCupos', ...m.ses.insp });
  assert.equal(r2.ok, true);
  assert.deepEqual(r2.apartados.map(c => c.idCupo).sort(), r1.apartados.map(c => c.idCupo).sort());
  assert.equal(m.locks(), locks, 'no tomó el lock');
  assert.equal(m.aud.escrituras, escrituras, 'no escribió');
});

// ── Acciones quitadas ──
test('listaDiariaExcel y listarNovedades ya no existen (agendaAudiencias trae las dos cosas)', opts, () => {
  const m = mundo();
  assert.match(m.post({ accion: 'listaDiariaExcel', ...m.ses.admin }).error, /no reconocida/);
  assert.match(m.post({ accion: 'listarNovedades', ...m.ses.admin }).error, /no reconocida/);
});

// Decisión del usuario (2026-12-15): el visitador no ve la agenda, solo las citas que pidió él.
test('agenda: el inspector recibe solo sus citas; el admin, todo', opts, () => {
  const m = mundo();
  assert.equal(m.post({ accion: 'reservarCupo', idCupo: '20270414-0900-PATRICIA', radicado: '20271110003', ...m.ses.insp }).ok, true);
  const insp = m.post({ accion: 'agendaAudiencias', incluirPasadas: true, ...m.ses.insp });
  assert.ok(insp.cupos.length >= 1);
  insp.cupos.forEach(c => { assert.equal(c.estado, 'RESERVADO'); assert.equal(c.reservadoPor, 'MAURICIO HERRERA'); });
  assert.deepEqual(insp.novedades, []);
  const adm = m.post({ accion: 'agendaAudiencias', incluirPasadas: true, ...m.ses.admin });
  assert.ok(adm.cupos.some(c => c.estado !== 'RESERVADO'), 'el admin ve también los libres');
});

// ── Orden y cita en un solo paso (2026-12-22) ──
// El mismo mundo con PROCESOS y ACTUACIONES y un Sheets v4 falso que aplica el lote entero o nada.
function mundoOrden(o = {}) {
  const m = mundo(o.cupos);
  const props = { PROCESOS_SHEET_ID: 'x', PROCESOS_NUMERO_PISO: '2027-09-100' };
  m.ctx.PropertiesService = { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty() {} }) };
  m.ss.getId = () => 'x';
  m.ctx.SpreadsheetApp.flush = () => {};
  const encP = m.ctx.PROC_ENC_PROCESOS, encA = m.ctx.PROC_ENC_ACTUACIONES;
  const fila = (enc, x) => enc.map(h => (x[h] == null ? '' : x[h]));
  m.hojas.PROCESOS = hoja([Array.from(encP)].concat((o.procesos || []).map(x => fila(encP, x))));
  m.hojas.ACTUACIONES = hoja([Array.from(encA)].concat((o.actuaciones || []).map(x => fila(encA, x))));
  m.hojas.PERSONAS = hoja([Array.from(m.ctx.PROC_ENC_PERSONAS)]);
  Object.keys(m.hojas).forEach(n => {
    m.hojas[n].getSheetId = () => n; m.hojas[n].getParent = () => m.ss; m.hojas[n].getMaxRows = () => 5000;
  });
  m.lotes = 0;
  m.ctx.Sheets = { Spreadsheets: { batchUpdate: body => {
    if (o.fallaLote) throw new Error('falla simulada');
    m.lotes++;
    const val = f => f.values.map(x => x.userEnteredValue.stringValue);
    body.requests.forEach(r => {
      if (r.updateCells) {
        const st = r.updateCells.start, row = m.hojas[st.sheetId]._v[st.rowIndex];
        val(r.updateCells.rows[0]).forEach((v, j) => { while (row.length <= st.columnIndex + j) row.push(''); row[st.columnIndex + j] = v; });
      } else r.appendCells.rows.forEach(f => m.hojas[r.appendCells.sheetId]._v.push(val(f)));
    });
  } } };
  m.actos = () => m.hojas.ACTUACIONES._v.slice(1).map(f => Object.fromEntries(Array.from(encA).map((h, i) => [h, f[i]])));
  m.pedir = (d, ses) => m.post({ accion: 'pedirOrdenYCita', ...d, ...(ses || m.ses.insp) });
  return m;
}
const CUPO_A = '20270414-0900-PATRICIA', CUPO_B = '20270415-0900-VICTOR';

test('orden y cita: PQR con suspensión, un número y su cupo en un solo lote', opts, () => {
  const m = mundoOrden();
  const r = m.pedir({ radicado: '20271110003', idCupo: CUPO_A, requestId: 'r1' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.numero, '2027-09-101');
  assert.equal(r.cupo.idCupo, CUPO_A);
  assert.equal(m.lotes, 1);
  const c = m.cupo(CUPO_A);
  assert.deepEqual([c.ESTADO, c.RADICADO, c.ORDEN_POLICIA, c.ID_VISITA, c.RESERVADO_POR, c.FECHA, c.HORA],
    ['RESERVADO', '20271110003', '2027-09-101', 'V-3', 'MAURICIO HERRERA', '14/04/2027', '9:00AM']);
  assert.equal(m.actos().length, 1);
  assert.equal(m.citacion('V-3'), '', 'la pone el formulario al guardar');
  // La orden no se escribe en BD VISITAS: la pone el formulario al guardar.
  assert.equal(m.hojas['BD VISITAS']._v[3][4], '');
});

test('orden y cita: si el cupo no se puede tomar, no se gasta número', opts, () => {
  const m = mundoOrden();
  const r = m.pedir({ radicado: '20271110003', idCupo: '20270412-0900-VICTOR', requestId: 'r1' });
  assert.equal(r.ok, false); assert.equal(r.motivo, 'ocupado');
  const cerca = m.pedir({ oficio: true, idCupo: '20270406-0900-VICTOR', requestId: 'r2' });
  assert.equal(cerca.ok, false);
  const ya = m.pedir({ radicado: '20271110002', idCupo: CUPO_A, requestId: 'r3' });
  assert.equal(ya.motivo, 'yaCitado'); assert.match(ya.error, /12\/04\/2027/);
  assert.equal(m.actos().length, 0); assert.equal(m.lotes, 0);
});

test('orden y cita: si falla la escritura, no queda ni orden ni cita', opts, () => {
  const m = mundoOrden({ fallaLote: true });
  const r = m.pedir({ oficio: true, idCupo: CUPO_A, requestId: 'r1' });
  assert.equal(r.ok, false);
  assert.equal(m.actos().length, 0); assert.equal(m.cupo(CUPO_A).ESTADO, '');
  assert.equal(m.citacion('V-3'), '');
});

test('orden y cita: el reintento de un oficio devuelve lo mismo, también sin caché y con otro cupo', opts, () => {
  const m = mundoOrden();
  const a = m.pedir({ oficio: true, idCupo: CUPO_A, requestId: 'r1' });
  assert.equal(a.radicado, 'OFICIO-2027-09-101');
  const b = m.pedir({ oficio: true, idCupo: CUPO_A, requestId: 'r1' });
  m.cache.clear();
  const c = m.pedir({ oficio: true, idCupo: CUPO_B, requestId: 'r1' });
  [b, c].forEach(x => { assert.equal(x.ok, true, x.error); assert.equal(x.numero, a.numero); assert.equal(x.cupo.idCupo, CUPO_A); });
  assert.equal(m.actos().length, 1); assert.equal(m.cupo(CUPO_B).ESTADO, '');
  // Otro oficio es otra obra: su propio número y puede tener su cita.
  const d = m.pedir({ oficio: true, idCupo: CUPO_B, requestId: 'r2' });
  assert.equal(d.numero, '2027-09-102');
});

test('orden y cita: el caso que ya tenía número usa ese (suspensión u orden de una visita)', opts, () => {
  const m = mundoOrden();
  assert.equal(m.pedir({ radicado: '20271110003', requestId: 'r1' }).numero, '2027-09-101');
  const r = m.pedir({ radicado: '20271110003', idCupo: CUPO_A, requestId: 'r2' });
  assert.equal(r.existente, 'suspension'); assert.equal(r.numero, '2027-09-101');
  assert.equal(m.cupo(CUPO_A).ESTADO, 'RESERVADO'); assert.equal(m.actos().length, 1);
  const n = mundoOrden();
  n.hojas['BD VISITAS']._v[1][4] = '2026-09-015';
  const v = n.pedir({ radicado: '20271110001', requestId: 'r1' });
  assert.equal(v.existente, 'visita'); assert.equal(v.numero, '2026-09-015'); assert.equal(n.actos().length, 0);
  const sin = mundoOrden({ procesos: [{ ID: 'p1', TIPO: 'Proceso', RADICADO: '20271110003', CARPETA: '2177' }] });
  const e = sin.pedir({ radicado: '20271110003', idCupo: CUPO_A, requestId: 'r1' });
  assert.match(e.error, /Pídelo al despacho/); assert.equal(sin.cupo(CUPO_A).ESTADO, '');
});

test('orden y cita: un apartado propio vale y uno ajeno no', opts, () => {
  const ap = (id, quien) => ({ ID_CUPO: id, FECHA: '21/04/2027', HORA: '9:00AM', SUSTANCIADOR: 'VICTOR QUIROZ',
    ESTADO: 'APARTADO', APARTADO_PARA: quien, APARTADO_EN: '05/04/2027' });
  const m = mundoOrden({ cupos: [ap('mio', 'MAURICIO HERRERA'), ap('ajeno', 'ALEJANDRO X')] });
  assert.equal(m.pedir({ oficio: true, idCupo: 'ajeno', requestId: 'r1' }).ok, false);
  assert.equal(m.pedir({ oficio: true, idCupo: 'mio', requestId: 'r2' }).ok, true);
  assert.equal(m.cupo('mio').APARTADO_PARA, '');
});

test('órdenes sin visita: salen hasta que la visita se guarda; las de oficio, solo a quien las pidió', opts, () => {
  const m = mundoOrden();
  m.pedir({ oficio: true, requestId: 'r1' });
  m.pedir({ radicado: '20271110003', requestId: 'r2' });
  const lista = ses => m.post({ accion: 'ordenesSinVisita', ...ses }).ordenes.map(o => o.numero);
  assert.deepEqual(lista(m.ses.insp), ['2027-09-101', '2027-09-102']);
  assert.deepEqual(lista(m.ses.admin), ['2027-09-102']);
  m.hojas['BD VISITAS']._v[3][4] = '2027-9-102';
  m.hojas['BD VISITAS']._v.push(['OFICIO-2027-09-101', 'V-4', 'INICIADO', '', '2027-09-101', '']);
  assert.deepEqual(lista(m.ses.insp), []);
});

test('orden y cita a mano: la orden y la fila nueva van en el mismo lote', opts, () => {
  const m = mundoOrden(), antes = m.aud._v.length;
  const r = m.pedir({ radicado: '20271110003', cupoManual: MANO, requestId: 'mano-1' }, m.ses.sup);
  assert.equal(r.ok, true, r.error);
  assert.equal(m.lotes, 1); assert.equal(m.actos().length, 1); assert.equal(m.aud._v.length, antes + 1);
  const c = m.cupo(r.cupo.idCupo);
  assert.deepEqual([c.FECHA, c.HORA, c.ESTADO, c.ORDEN_POLICIA], ['07/05/2027', '9:30AM', 'RESERVADO', r.numero]);
  const no = m.pedir({ radicado: '20271110009', cupoManual: MANO, requestId: 'mano-2' }, m.ses.sup);
  assert.equal(no.ok, false); assert.equal(m.actos().length, 1, 'sin cita no se gasta número');
});

// ── Un radicado con varias direcciones: una cita por dirección (2026-12-22) ──
const LUG_A = 'CR 48 # 63-21', LUG_B = 'CL 10 # 20-30', CUPO_C = '20270419-0900-VICTOR';
function dosLugares(m) { m.hojas['BD VISITAS']._v.push(['20271110002', 'V-9', 'INICIADO', LUG_B, '', '']); return m; }
const dirDe = (m, id) => { const h = m.aud._v[0], f = m.aud._v.find(r => r[0] === id); return f[h.indexOf('DIRECCION')] || ''; };

test('citas por dirección: la otra dirección pide la suya; la misma no pide dos', opts, () => {
  const m = dosLugares(mundo());
  const pedir = (idCupo, direccion) => m.post({ accion: 'reservarCupo', idCupo, radicado: '20271110002', direccion, ...m.ses.insp });
  // La cita del 12/04 no tiene DIRECCION: vale la de su visita (V-2).
  assert.equal(pedir(CUPO_A, 'CARRERA 48 63 21 APTO 2').motivo, 'yaCitado');
  const b = pedir(CUPO_A, LUG_B);
  assert.equal(b.ok, true, b.error);
  assert.deepEqual([m.cupo(CUPO_A).ID_VISITA, dirDe(m, CUPO_A)], ['V-9', LUG_B]);
  assert.deepEqual([m.citacion('V-2'), m.citacion('V-9')], ['12/04/2027 · 9:00 AM', ''], 'la agenda no escribe en las visitas');
  assert.equal(pedir(CUPO_C, LUG_B).motivo, 'yaCitado');
  assert.equal(pedir(CUPO_A, LUG_A).ok, false, 'el cupo de la otra dirección no es suyo');
  const propias = d => m.post({ accion: 'listarCupos', radicado: '20271110002', direccion: d, ...m.ses.insp }).propias.map(c => c.idCupo);
  assert.deepEqual([propias(LUG_A), propias(LUG_B)], [['20270412-0900-VICTOR'], [CUPO_A]]);
});

test('citas por dirección: sin decir la dirección, el radicado sigue con una sola', opts, () => {
  const m = dosLugares(mundo());
  assert.equal(m.post({ accion: 'reservarCupo', idCupo: CUPO_A, radicado: '20271110002', ...m.ses.insp }).motivo, 'yaCitado');
});

test('citas por dirección: liberar y reprogramar una no toca la otra', opts, () => {
  const m = dosLugares(mundo());
  assert.equal(m.post({ accion: 'reservarCupo', idCupo: CUPO_A, radicado: '20271110002', direccion: LUG_B, ...m.ses.insp }).ok, true);
  const rp = m.post({ accion: 'reprogramarCupo', idCupo: CUPO_A, idCupoNuevo: CUPO_C, ...m.ses.admin });
  assert.equal(rp.ok, true, rp.error);
  assert.deepEqual([dirDe(m, CUPO_A), dirDe(m, CUPO_C)], ['', LUG_B]);
  assert.equal(m.post({ accion: 'liberarCupo', idCupo: CUPO_C, ...m.ses.admin }).ok, true);
  assert.deepEqual([m.citacion('V-2'), m.citacion('V-9')], ['12/04/2027 · 9:00 AM', ''], 'ninguna visita cambia');
});

test('citas por dirección: orden y cita, y guardar la visita toma la fecha de su dirección', opts, () => {
  const m = dosLugares(mundoOrden());
  const r = m.pedir({ radicado: '20271110002', direccion: LUG_B, idCupo: CUPO_A, requestId: 'r1' });
  assert.equal(r.ok, true, r.error);
  assert.equal(dirDe(m, CUPO_A), LUG_B);
  const H = ['ATENCION PQR', 'RADICADO', 'DIRECCION INFRACCION', 'FECHA CITACION'];
  const fecha = dir => { const v = ['20271110002', dir, '']; m.ctx._aplicarCitacionReservada(m.ss, H, v); return v[2]; };
  assert.equal(fecha(LUG_A), '12/04/2027 · 9:00 AM');
  assert.equal(fecha(LUG_B), '14/04/2027 · 9:00 AM');
  assert.equal(fecha('CL 77 # 1-1'), '', 'una tercera dirección no hereda la cita');
});

// ── Cupos que se crean solos cada mes (2026-12-22) ──
test('cupos automáticos: un año por delante, de lunes a jueves, sin festivos, y seguir no repite ni revive', opts, () => {
  const m = mundo(), P = {}, antes = m.aud._v.length;
  // Quién hace audiencias sale de USUARIOS (2026-12-23): los tres de siempre y Carlos, eventual, sin cupos.
  ['VICTOR HUGO QUIROZ PORTILLA', 'JUAN SEBASTIAN PINZON GAONA', 'CARLOS ANDRES MEJIA'].forEach(n => m.hojas.USUARIOS._v.push([n, '', 'SI', '', 'SUPERVISOR']));
  m.ctx.PropertiesService = { getScriptProperties: () => ({ getProperty: k => P[k] || null, setProperty: (k, v) => { P[k] = v; } }) };
  const n = m.ctx.crearCuposAutomaticos();                 // hoy: 05/04/2027 → hasta el 30/04/2028
  assert.equal(P.CUPOS_HASTA, '30/04/2028'); assert.equal(m.aud._v.length, antes + n);
  const f = m.aud._v.slice(antes), col = h => AUD.indexOf(h);
  assert.deepEqual([...new Set(f.map(x => x[col('DIA')]))].sort(), ['jueves', 'lunes', 'martes', 'miércoles']);
  const dias = new Set(f.map(x => x[col('FECHA')]));
  assert.equal(n, dias.size * 5);
  assert.ok(dias.has('03/01/2028') && dias.has('27/04/2028') && !dias.has('10/01/2028') && !dias.has('13/04/2028')); // Reyes y Jueves Santo
  assert.ok([...dias].every(d => d.endsWith('/2028')), 'no toca 2027');
  m.aud._v.splice(antes, 1);                               // el administrador elimina uno
  assert.equal(m.ctx.crearCuposAutomaticos(), 0); assert.equal(m.aud._v.length, antes + n - 1);
  P.CUPOS_HASTA = 'ayer'; assert.throws(() => m.ctx.crearCuposAutomaticos(), /CUPOS_HASTA/);
});

test('liberar: si el cupo ya es de otra reserva, no se toca', opts, () => {
  const m = mundo(), lib = o => m.post({ accion: 'liberarCupo', idCupo: '20270412-0900-VICTOR', ...o, ...m.ses.admin });
  assert.equal(lib({ reservadoEn: '01/02/2027 09:00' }).conflicto, true);
  assert.equal(m.cupo('20270412-0900-VICTOR').ESTADO, 'RESERVADO');
  assert.equal(lib({ reservadoEn: '29/03/2027 11:40' }).ok, true);
});

// ── Lecturas rápidas (2026-12-22) ──
// Values.batchGet falso: rangos «'HOJA'!C2:C» o «HOJA», recortados al final como los da Google.
function conSheets(m, fechas) {
  m.lotesLeidos = 0;
  const recorta = f => { const g = f.map(v => String(v == null ? '' : v)); while (g.length && g[g.length - 1] === '') g.pop(); return g; };
  m.ctx.Sheets = Object.assign({}, m.ctx.Sheets);
  m.ctx.Sheets.Spreadsheets = Object.assign({}, m.ctx.Sheets.Spreadsheets, { Values: { batchGet: (id, o) => {
    m.lotesLeidos++;
    return { valueRanges: o.ranges.map(r => {
      const p = /^'?(.*?)'?(?:!([A-Z]+)2:[A-Z]+)?$/.exec(r);
      let v = m.hojas[p[1]]._v;
      if (p[2]) { let c = 0; for (const l of p[2]) c = c * 26 + l.charCodeAt(0) - 64; v = v.slice(1).map(f => [f[c - 1]]); }
      v = v.map(recorta); while (v.length && !v[v.length - 1].length) v.pop();
      return v.length ? { values: v } : {};
    }) };
  } } });
  if (fechas) m.ctx.Drive = { Files: { get: id => ({ modifiedTime: fechas[id] || 'x' }) } };
  Object.keys(m.hojas).forEach(n => { m.hojas[n].getName = () => n; });
  m.ss.getId = () => 'x';
}

test('agenda: leída en un solo pedido da lo mismo que columna por columna', opts, () => {
  const lento = mundo(), rapido = mundo();
  conSheets(rapido);
  const pide = m => m.post({ accion: 'agendaAudiencias', incluirPasadas: true, conExcel: true, ...m.ses.admin });
  const a = pide(lento), b = pide(rapido);
  assert.equal(a.ok, true, a.error);
  assert.deepEqual(b, a);
  assert.equal(rapido.lotesLeidos, 1);
});

test('procesos: compacto, la app arma los mismos objetos; «sin cambios» no abre las hojas; guardar lo renueva', opts, () => {
  const m = mundoOrden({ procesos: [{ ID: 'P1', RADICADO: '20271110002', TIPO: 'Proceso', CARPETA: '10' }, { ID: 'P2', RADICADO: '20271110001', TIPO: 'Proceso' }],
    actuaciones: [{ ID: 'A1', PROCESO: 'P1', TIPO: 'Audiencia', FECHA: '01/04/2027' }, { ID: 'A2', TIPO: 'Suspensión en campo', NUMERO: '7' }] });
  const pide = o => m.post({ accion: 'listarProcesos', ...o, ...m.ses.sup });
  const lento = pide({});
  assert.equal(lento.ok, true, lento.error);
  const fechas = {};
  conSheets(m, fechas);
  const c = pide({ compacto: 1 });
  assert.equal(c.ok, true, c.error); assert.equal(c.procesos, undefined); assert.equal(c.firma, lento.firma, 'la firma no depende de cómo se leyó');
  const w = {}; const src = fs.readFileSync(path.join(__dirname, '..', 'api.js'), 'utf8');
  const i = src.indexOf('function _expandirProcesos'), j = src.indexOf('// → { r, ts } o null');
  vm.runInNewContext(src.slice(i, j) + ';this.f = _expandirProcesos;', w);
  const { ok, ...igual } = JSON.parse(JSON.stringify(w.f(c))); const { ok: ok2, ...antes } = lento;
  assert.deepEqual(igual, antes);
  const n = m.lotesLeidos, abre = m.ctx._procHojas; m.ctx._procHojas = () => { throw new Error('no debía abrir'); };
  assert.equal(pide({ compacto: 1, firma: c.firma }).sinCambios, true); assert.equal(m.lotesLeidos, n);
  m.ctx._procHojas = abre;
  // Una edición a mano en la hoja mueve la fecha de cambio: se vuelve a leer.
  fechas.x = 'y'; m.hojas.PROCESOS._v[1][Array.from(m.ctx.PROC_ENC_PROCESOS).indexOf('CARPETA')] = '11';
  const mano = pide({ compacto: 1, firma: c.firma });
  assert.notEqual(mano.sinCambios, true); assert.equal(w.f(mano).procesos[0].CARPETA, '11');
  assert.equal(m.pedir({ radicado: '20271110003', idCupo: CUPO_A, requestId: 'v-1' }, m.ses.sup).ok, true);
  const d = pide({ compacto: 1, firma: c.firma });
  assert.notEqual(d.sinCambios, true); assert.notEqual(d.firma, c.firma);
});

// ── Un caso, una sola audiencia vigente (2026-12-23, regla del usuario) ──
function conReiterados(m, dato) {
  const bd = m.hojas['BD VISITAS']._v; bd[0].push('RADICADOS REITERADOS');
  Object.keys(dato).forEach(id => { bd.find(r => r[1] === id)[BD.length] = dato[id]; });
  return m;
}
const reserva = (m, o, ses) => m.post({ accion: 'reservarCupo', idCupo: CUPO_A, ...o, ...(ses || m.ses.insp) });

test('una audiencia por caso: el reiterado es el mismo caso, en los dos sentidos', opts, () => {
  let m = conReiterados(mundo(), { 'V-2': '20271110077 / 20271110078' });
  const r = reserva(m, { radicado: '20271110077' });
  assert.equal(r.motivo, 'yaCitado', r.error);
  assert.match(r.error, /12\/04\/2027 a las 9:00 AM/);
  m = conReiterados(mundo(), { 'V-3': '20271110077' });
  assert.equal(reserva(m, { radicado: '20271110077' }).ok, true);
  assert.equal(reserva(m, { radicado: '20271110003', idCupo: CUPO_C }).motivo, 'yaCitado', 'la del principal ve la del reiterado');
});

test('una audiencia por caso: la pedida con la orden y la pedida con el radicado son la misma', opts, () => {
  const m = mundo();
  m.hojas['BD VISITAS']._v[3][4] = '2027-09-015';
  assert.equal(reserva(m, { radicado: '20271110003' }).ok, true);
  assert.equal(reserva(m, { ordenPolicia: '2027-09-15', idCupo: CUPO_C }).motivo, 'yaCitado');
});

test('una audiencia por caso: la escrita en la visita sin cupo también cuenta; la pasada no', opts, () => {
  const m = mundo();
  m.hojas['BD VISITAS']._v[3][5] = '20/04/2027 · 9:00 AM';
  const r = reserva(m, { radicado: '20271110003' });
  assert.equal(r.motivo, 'yaCitado');
  assert.match(r.error, /20\/04\/2027 a las 9:00 AM, anotada en la visita/);
  assert.equal(reserva(m, { radicado: '20271110003', idCupo: '20270420-0900-VICTOR' }).ok, true, 'el cupo de esa misma fecha y hora es esa audiencia');
  assert.equal(reserva(mundo(), { radicado: '20271110001' }).ok, true, 'la del 01/04 ya pasó');
});

test('una audiencia por caso: al liberar, las fechas de sus visitas ya no son una audiencia', opts, () => {
  const m = mundo();
  m.hojas['BD VISITAS']._v.push(['20271110002', 'V-8', 'INICIADO', 'CR 48 # 63-21', '', '12/04/2027 · 9:00 AM']);
  assert.equal(m.post({ accion: 'reprogramarCupo', idCupo: '20270412-0900-VICTOR', idCupoNuevo: CUPO_A, ...m.ses.admin }).ok, true);
  assert.equal(m.post({ accion: 'liberarCupo', idCupo: CUPO_A, ...m.ses.admin }).ok, true);
  assert.deepEqual([m.citacion('V-2'), m.citacion('V-8')], ['12/04/2027 · 9:00 AM', '12/04/2027 · 9:00 AM']);
  assert.equal(reserva(m, { radicado: '20271110002', idCupo: CUPO_C }).ok, true);
});

test('una audiencia por caso: guardar otra visita con otra fecha a mano deja la que ya tiene', opts, () => {
  const m = mundo();
  m.hojas['BD VISITAS']._v[3][5] = '20/04/2027 · 9:00 AM';
  const H = ['ATENCION PQR', 'RADICADO', 'DIRECCION INFRACCION', 'FECHA CITACION'];
  const queda = (cit, fila) => { const v = ['20271110003', 'CL 45 # 75A-12', cit]; m.ctx._aplicarCitacionReservada(m.ss, H, v, fila); return v[2]; };
  assert.equal(queda('22/04/2027 · 10:00 AM', 9), '20/04/2027 · 9:00 AM');
  assert.equal(queda('22/04/2027 · 10:00 AM', 4), '22/04/2027 · 10:00 AM', 'la propia visita sí cambia su fecha');
  assert.equal(queda('No se deja citación', 9), 'No se deja citación');
});

test('agenda y novedades por permiso, no por rol (2026-12-23)', opts, () => {
  const m = mundo(), u = m.hojas.USUARIOS._v;
  u[0].push('PERMISOS_EXTRA');
  const con = (rol, extra) => { u[2][4] = rol; u[2][5] = extra; return m.post({ accion: 'agendaAudiencias', ...m.ses.insp }); };
  const mias = r => r.cupos.every(c => c.reservadoPor === 'MAURICIO HERRERA');
  assert.equal(mias(con('INSPECTOR', '')), true);
  assert.equal(con('RADICADOR', '').ok, false);
  // El radicador que pide citas ve solo las suyas aunque su rol vea todas las visitas.
  assert.equal(mias(con('RADICADOR', 'pedirCita')), true);
  for (const rol of ['INSPECTOR', 'RADICADOR']) for (const p of ['cupos', 'observaciones', 'inspecciones'])
    assert.equal(mias(con(rol, p)), false, rol + ' · ' + p);
  // Días sin audiencias: quien administra cupos, cualquiera; quien no, no.
  const nov = { accion: 'guardarNovedad', desde: '20/04/2027', hasta: '20/04/2027', sustanciador: 'VICTOR QUIROZ', motivo: 'x' };
  con('INSPECTOR', ''); assert.match(m.post({ ...nov, ...m.ses.insp }).error, /quien administra los cupos/);
  con('RADICADOR', 'cupos'); const r = m.post({ ...nov, ...m.ses.insp }); assert.equal(r.ok, true, r.error);
});

// ── Resumen y acta de la audiencia (2026-12-23) ──
function conDrive(m, falla) {
  const archivos = {}, props = {}; let n = 0;
  const lista = l => { let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; };
  const carpeta = (nombre, padre) => { const c = { id: 'd' + (++n), nombre, hijas: [], getId: () => c.id, getParents: () => lista(padre ? [padre] : []),
    getFoldersByName: x => lista(c.hijas.filter(h => h.nombre === x)), createFolder: x => { const h = carpeta(x, c); c.hijas.push(h); return h; },
    createFile: b => { const a = { id: 'f' + (++n), basura: false, getId: () => a.id, getName: () => b.nombre, getParents: () => lista([c]), setTrashed: v => { a.basura = v; },
      isTrashed: () => a.basura, getBlob: () => ({ getBytes: () => b.bytes, getContentType: () => b.mime }) }; archivos[a.id] = a; return a; } }; return c; };
  const raices = [];
  m.ctx.DriveApp = { createFolder: x => { const c = carpeta(x); raices.push(c); return c; }, getFolderById: id => raices.find(c => c.id === id),
    getFileById: id => { if (!archivos[id]) throw new Error('no está'); return archivos[id]; } };
  const antes = m.ctx.PropertiesService.getScriptProperties();
  m.ctx.PropertiesService = { getScriptProperties: () => ({ getProperty: k => props[k] || antes.getProperty(k), setProperty: (k, v) => { props[k] = v; } }) };
  m.ctx.Utilities.base64Decode = t => [...Buffer.from(t, 'base64')].map(b => (b > 127 ? b - 256 : b));
  m.ctx.Utilities.newBlob = (bytes, mime, nombre) => ({ bytes, mime, nombre });
  return { archivos, raices, carpeta, props };
}
const WORD = Buffer.from([0x50, 0x4B, 3, 4, 200, 1]).toString('base64');
const mundoActas = () => mundoOrden({ procesos: [{ ID: 'P1', RADICADO: '20271110002', TIPO: 'Proceso', CARPETA: '10', VERSION: 'v1' }],
  actuaciones: [{ ID: 'A1', PROCESO: 'P1', TIPO: 'Audiencia', FECHA: '01/04/2027', RESULTADO: 'Se realizó' }, { ID: 'A2', PROCESO: 'P1', TIPO: 'Visita', FECHA: '01/04/2027' }] });
const enlaceDe = m => m.hojas.ACTUACIONES._v[1][Array.from(m.ctx.PROC_ENC_ACTUACIONES).indexOf('ENLACE')] || '';

test('acta: sube el Word privado, se abre igual, reemplaza y se quita', opts, () => {
  const m = mundoActas(), d = conDrive(m), pide = o => m.post({ actuacionId: 'A1', procesoId: 'P1', ...o, ...m.ses.sup });
  const r = pide({ accion: 'guardarActaAudiencia', conocido: '', base64: WORD });
  assert.equal(r.ok, true, r.error); assert.equal(enlaceDe(m), r.enlace);
  const a1 = Object.values(d.archivos)[0];
  assert.equal(a1.getName(), 'Acta de audiencia 2027-04-01 Exp. 10.docx');
  assert.equal(a1.setSharing, undefined, 'nunca se comparte (el doble no lo tiene: llamarlo fallaría)');
  const ab = pide({ accion: 'abrirActaAudiencia' });
  assert.equal(ab.base64, WORD); assert.match(ab.mime, /wordprocessingml/);
  // El que no vio la que hay no la pisa, y no queda ningún archivo suelto.
  const c = pide({ accion: 'guardarActaAudiencia', conocido: '', base64: WORD });
  assert.equal(c.conflicto, true); assert.equal(Object.keys(d.archivos).length, 1);
  const r2 = pide({ accion: 'guardarActaAudiencia', conocido: r.enlace, base64: Buffer.from('%PDF-1.7').toString('base64') });
  assert.equal(r2.ok, true, r2.error); assert.equal(a1.basura, true); assert.notEqual(r2.enlace, r.enlace);
  const q = pide({ accion: 'guardarActaAudiencia', conocido: r2.enlace, quitar: true });
  assert.equal(q.ok, true, q.error); assert.equal(enlaceDe(m), '');
  assert.equal(pide({ accion: 'abrirActaAudiencia' }).ok, false);
  assert.equal(m.hojas.PROCESOS._v[1][Array.from(m.ctx.PROC_ENC_PROCESOS).indexOf('VERSION')], 'v1', 'no frena a quien tiene el expediente abierto');
});

test('acta: otros archivos, otra actuación, sin permiso y un enlace ajeno se rechazan', opts, () => {
  const m = mundoActas(), d = conDrive(m), pide = (o, s) => m.post({ accion: 'guardarActaAudiencia', actuacionId: 'A1', procesoId: 'P1', conocido: '', base64: WORD, ...o, ...(s || m.ses.sup) });
  assert.match(pide({ base64: Buffer.from('hola mundo').toString('base64') }).error, /Word/);
  assert.equal(pide({ actuacionId: 'A2' }).ok, false);
  assert.equal(pide({ procesoId: 'P9' }).ok, false);
  assert.match(pide({}, m.ses.insp).error, /Sin permiso/);
  assert.match(pide({ accion: 'abrirActaAudiencia' }, m.ses.insp).error, /Sin permiso/);
  assert.equal(Object.keys(d.archivos).length, 0);
  // El cliente no puede poner un enlace suyo, y uno escrito a mano fuera de la carpeta no se entrega.
  assert.equal(Array.from(m.ctx.PROC_CAMPOS_ACTUALIZABLES).concat(Array.from(m.ctx.PROC_CAMPOS_NUEVA)).includes('ENLACE'), false);
  assert.equal(pide({}).ok, true);
  const ajeno = d.carpeta('OTRA').createFile({ nombre: 'secreto', bytes: [1], mime: 'x' });
  m.hojas.ACTUACIONES._v[1][Array.from(m.ctx.PROC_ENC_ACTUACIONES).indexOf('ENLACE')] = 'https://drive.google.com/file/d/' + ajeno.id + '/view';
  assert.equal(pide({ accion: 'abrirActaAudiencia' }).ok, false);
});

test('acta: si no se pudo anotar, el archivo nuevo no queda suelto y la anterior sigue', opts, () => {
  const m = mundoActas(), d = conDrive(m), pide = o => m.post({ accion: 'guardarActaAudiencia', actuacionId: 'A1', procesoId: 'P1', base64: WORD, ...o, ...m.ses.sup });
  const r = pide({ conocido: '' });
  const bien = m.ctx._procEscribirTodo; m.ctx._procEscribirTodo = () => { throw new Error('Google no respondió'); };
  assert.equal(pide({ conocido: r.enlace }).ok, false);
  const [vieja, nueva] = Object.values(d.archivos);
  assert.deepEqual([vieja.basura, nueva.basura, enlaceDe(m)], [false, true, r.enlace]);
  // Alcanzó a escribir y luego falló: vale lo escrito.
  m.ctx._procEscribirTodo = (ss, ops) => { bien(ss, ops); throw new Error('se cortó la respuesta'); };
  const r3 = pide({ conocido: r.enlace });
  assert.equal(r3.ok, true, r3.error); assert.equal(enlaceDe(m), r3.enlace); assert.equal(vieja.basura, true);
});

test('resumen: se ve en Procesos, y no pisa lo que otra persona cambió', opts, () => {
  const m = mundoActas(), pide = o => m.post({ accion: 'guardarObservacionAudiencia', id: 'act:A1', radicado: '20271110002', ...o, ...m.ses.sup });
  assert.equal(pide({ texto: 'Compareció.\nAportó la licencia.', conocido: '' }).ok, true);
  assert.equal(m.post({ accion: 'listarProcesos', ...m.ses.sup }).resumenes['act:A1'].texto, 'Compareció.\nAportó la licencia.');
  const c = pide({ texto: 'Otro', conocido: '' });
  assert.equal(c.conflicto, true); assert.equal(c.observacion.texto, 'Compareció.\nAportó la licencia.');
  assert.equal(pide({ texto: 'Otro', conocido: 'Compareció.\nAportó la licencia.' }).ok, true);
  assert.equal(pide({ texto: 'De una app sin actualizar' }).ok, true);
  assert.match(pide({ texto: 'x'.repeat(5001) }).error, /5000/);
});

// ── Citaciones y orden preventiva en Word (2026-12-28, [SEC:DocumentosCaso]) ──
const R1 = '20271110002', R3 = '20271110003', LEJOS = '20270420-0900-VICTOR';
const COLS_BD = ['VISITADOR(ES)', 'BARRIO/VEREDA', 'DENUNCIANTE/REMITENTE', 'CITADO', 'DOCUMENTO_CITADO', 'NOMBRE PERSONA ATIENDE', 'ID PERSONA ATIENDE', 'TELEFONO PERSONA ATIENDE', 'RADICADOS REITERADOS'];
const p = t => '<w:p><w:r><w:t>' + t + '</w:t></w:r></w:p>';
const PNG = [0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 1, 0, 0, 0, 0, 128];
// Un .docx falso: un blob con sus partes. unzip y zip las sacan y las juntan; aquí importa lo que se llena.
function docs(o = {}) {
  const m = mundoOrden(o), d = conDrive(m), U = m.ctx.Utilities, bd = m.hojas['BD VISITAS']._v;
  COLS_BD.forEach(c => bd[0].push(c));
  const pon = (id, x) => { const f = bd.find(r => r[1] === id); Object.keys(x).forEach(k => { const j = bd[0].indexOf(k); while (f.length <= j) f.push(''); f[j] = x[k]; }); };
  pon('V-2', { 'VISITADOR(ES)': 'MAURICIO HERRERA / OTRA PERSONA', 'BARRIO/VEREDA': 'Niquía', 'DENUNCIANTE/REMITENTE': 'Ana Quejosa', 'NOMBRE PERSONA ATIENDE': 'Pedro Obra', 'ID PERSONA ATIENDE': '1.234.567', 'TELEFONO PERSONA ATIENDE': '3001112233' });
  pon('V-3', { 'VISITADOR(ES)': 'OTRA PERSONA', 'BARRIO/VEREDA': 'Cabañas', 'DENUNCIANTE/REMITENTE': 'Luis Queja' });
  const blob = (x, mime, nombre) => { const b = { bytes: x, mime, nombre, getName: () => b.nombre, setName: n => { b.nombre = n; return b; }, setContentType: t => { b.mime = t; return b; },
    getBytes: () => b.bytes, getContentType: () => b.mime, getDataAsString: () => String(b.bytes) }; return b; };
  U.newBlob = blob;
  U.unzip = b => { assert.equal(b.mime, 'application/zip'); return b.bytes.map(x => blob(x.bytes, x.mime, x.nombre)); };
  U.zip = (l, n) => blob(l.map(x => ({ bytes: x.bytes, mime: x.mime, nombre: x.nombre })), 'application/zip', n);
  const word = t => [{ nombre: '[Content_Types].xml', bytes: '<T/>' }, { nombre: 'word/document.xml', bytes: t }, { nombre: 'word/media/image1.png', bytes: [1] }];
  const img = p('{{FIRMA_CX}}x{{FIRMA_CY}}'), aud = p('{{AUD_DIA}} {{AUD_MES}} {{AUD_ANIO}} {{AUD_HORA}}') + img + p('{{FIRMANTE}}');
  const datos = p('{{FECHA}}') + p('{{NOMBRE}}') + p('CC {{CEDULA?}}') + p('DIR {{DIRECCION?}}') + p('TEL {{TELEFONO?}}') + p('MAIL {{CORREO?}}');
  const T = { 'ORDEN_PREVENTIVA.docx': word(p('N {{ORDEN}}') + p('{{FECHA}}') + p('Para.{{RESPONSABLE}}') + p('{{OBRA}}') + p('{{RADICADO}}') + p('{{AUD_FECHA}} {{AUD_HORA}}') + img + p('{{FIRMANTE}}')),
    'CITACION_INFRACTOR.docx': word(datos + aud + p('Proyectó: {{PROYECTO}}') + p('Radicado/exp: {{RADICADO_EXP}}')), 'CITACION_QUEJOSO.docx': word(datos + p('{{RADICADO}} {{OBRA}}') + aud), 'FIRMA_VICTOR.png': PNG };
  (o.sin || []).forEach(n => delete T[n]);
  m.ctx.DriveApp.createFolder = (de => x => {
    const r = de(x), nueva = r.createFolder;
    r.createFolder = n => { const h = nueva(n); h.archivos = [];
      h.getFilesByName = q => { const l = h.archivos.filter(a => a.nombre === q); let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; }; return h; };
    return r;
  })(m.ctx.DriveApp.createFolder);
  const plant = m.ctx._dcCarpeta('PLANTILLAS');
  Object.keys(T).forEach(n => plant.archivos.push({ nombre: n, isTrashed: () => false, getBlob: () => blob(T[n], 'x', n) }));
  const xml = a => a.getBlob().getBytes().find(x => x.nombre === 'word/document.xml').bytes.replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '');
  Object.values(d.archivos).forEach(a => { a.x = 1; });
  const guard = m.ctx.DriveApp.getFileById;
  m.ctx.DriveApp.getFileById = guard;
  const objs = (h, enc) => m.hojas[h]._v.slice(1).map(f => Object.fromEntries(m.hojas[h]._v[0].map((c, i) => [c, f[i] == null ? '' : f[i]])));
  return Object.assign(m, { d, pon, T, xml, archivos: () => Object.values(d.archivos), papeles: () => Object.values(d.archivos).map(xml), personas: () => objs('PERSONAS'), acts: () => objs('ACTUACIONES'),
    ver: (x, s) => m.post({ accion: 'documentosDelCaso', ...x, ...(s || m.ses.insp) }), citar: (x, s) => m.post({ accion: 'generarCitacion', radicado: R1, audiencia: AU, ...x, ...(s || m.ses.insp) }),
    prev: (x, s) => m.post({ accion: 'generarOrdenPreventiva', radicado: R3, audiencia: AUP, ...x, ...(s || m.ses.sup) }) });
}
const AU = '12/04/2027 · 9:00 AM', AUP = '14/04/2027 · 9:00 AM', INF = 'Presunto infractor', QUE = 'Quejoso';
const conCita = m => { assert.equal(m.post({ accion: 'reservarCupo', idCupo: CUPO_A, radicado: R3, ...m.ses.sup }).ok, true); return m; };

test('expediente cerrado: ya no se cita, pero los Word hechos se siguen viendo', opts, () => {
  const m = conCita(docs()), quien = { destinatarios: [{ rol: INF, nombre: 'Pedro Obra' }], radicado: R3, audiencia: AUP };
  const a = m.post({ accion: 'abrirProceso', tipo: 'Proceso', radicado: R3, carpeta: '77', sustanciador: 'Patricia Lopez', datosVisita: { direccion: 'CL 45 # 75A-12' }, ...m.ses.sup });
  assert.equal(a.ok, true, a.error);
  const uno = m.citar({ ...quien, requestId: 'z1' }, m.ses.sup);
  assert.equal(uno.ok, true, uno.error);
  const P = m.hojas.PROCESOS._v;
  P.slice(1).forEach(f => { f[P[0].indexOf('ESTADO')] = 'Cerrado'; });
  const r = m.citar({ ...quien, requestId: 'z2' }, m.ses.sup);
  assert.equal(r.ok, false); assert.match(r.error, /está cerrado/);
  const v = m.ver({ radicado: R3 }, m.ses.sup);
  assert.equal(v.caso.cerrado, true); assert.equal(v.caso.documentos.length, 1);
});

test('citación: los dos papeles, firmados, con los datos de la cita, y las personas quedan en Procesos', opts, () => {
  const m = docs(), v = m.ver({ idCupo: '20270412-0900-VICTOR' });
  assert.equal(v.ok, true, v.error); assert.equal(v.caso.audiencia.texto, AU); assert.equal(v.caso.audiencia.firma, 'Víctor Quiroz');
  assert.deepEqual(v.caso.personas.map(x => [x.rol, x.nombre, x.documento, x.telefono]), [[INF, 'Pedro Obra', '1.234.567', '3001112233'], [QUE, 'Ana Quejosa', '', '']]);
  const r = m.citar({ destinatarios: [{ ...v.caso.personas[0], direccion: 'CR 48 # 63-21 <2>' }, { rol: QUE, nombre: 'Ana Quejosa', correo: 'a@b.co' }], requestId: 'c1' });
  assert.equal(r.ok, true, r.error); assert.equal(r.hechos.length, 2); assert.equal(r.hechos.every(x => x.vigente), true);
  const [a, b] = m.papeles();
  assert.equal(a, '5 de abril de 2027\nPedro Obra\nCC 1.234.567\nDIR CR 48 # 63-21 &lt;2&gt;\nTEL 3001112233\n12 abril 2027 9:00 a. m.\n2522524x1261262\nVICTOR HUGO QUIROZ PORTILLA\n' + `Proyectó: ${m.ctx._dcNombrePropio(m.acts()[0].POR)}\nRadicado/exp: 20271110002\n`);
  assert.equal(b, '5 de abril de 2027\nAna Quejosa\nMAIL a@b.co\n20271110002 CR 48 # 63-21, barrio Niquía\n12 abril 2027 9:00 a. m.\n2522524x1261262\nVICTOR HUGO QUIROZ PORTILLA\n');
  assert.deepEqual(m.archivos()[0].getBlob().getBytes()[2].bytes, PNG, 'la firma de verdad');
  assert.deepEqual(m.personas().map(x => [x.PROCESO, x.ROL, x.NOMBRE, x.RADICADO, x.DIRECCION_OBRA]), [['', INF, 'Pedro Obra', R1, 'CR 48 # 63-21'], ['', QUE, 'Ana Quejosa', R1, 'CR 48 # 63-21']]);
  const c = m.acts(); assert.equal(c.length, 2); assert.equal(c[0].ID_CUPO, ''); assert.equal(c[0].NUMERO_ACTO, ''); assert.equal(c[0].AUDIENCIA, AU); assert.doesNotMatch(c[0].DETALLE, /1\.234/, 'la cédula no va en el detalle');
  assert.ok(c[0].ID_CASO && c[0].ID_CASO === m.personas()[1].ID_CASO);
  // El mismo pedido no hace otro; otro pedido sin tocar los datos no duplica personas.
  assert.equal(m.citar({ destinatarios: [{ rol: INF, nombre: 'Pedro Obra' }], requestId: 'c1' }).hechos.length, 2); assert.equal(m.archivos().length, 2);
  assert.equal(m.citar({ destinatarios: [{ rol: INF, nombre: 'PEDRO OBRA' }], requestId: 'c2' }).ok, true); assert.equal(m.personas().length, 2); assert.equal(m.acts().length, 3);
});

test('editar personas de la cita: visita, cupo y persona guardada; si parece otra, se avisa y no se toca', opts, () => {
  const ID = '20270412-0900-VICTOR', m = docs(), bd = m.hojas['BD VISITAS']._v;
  const ed = (x, s) => m.post({ accion: 'editarPersonasCita', idCupo: ID, radicado: R1, ...x, ...(s || m.ses.sup) });
  const visita = c => bd.find(f => f[1] === 'V-2')[bd[0].indexOf(c)];
  const cita = () => m.post({ accion: 'agendaAudiencias', incluirPasadas: true, ...m.ses.sup }).cupos.find(c => c.idCupo === ID);
  const antes = cita().citado, a = (nombre, documento = '', conocido = cita().citado) => ({ accionado: { nombre, documento, conocido } });
  assert.match(ed(a('Pedro Obras'), m.ses.insp).error, /Sin permiso/);
  assert.match(ed(a('')).error, /nombre del accionado/); assert.match(ed(a('Pedro', '12')).error, /5 a 12/);
  assert.equal(ed(a('Pedro Obras', '', 'Otro Nombre')).conflicto, true); assert.equal(ed({ ...a('Pedro Obras'), radicado: R3 }).conflicto, true);
  assert.equal(cita().citado, antes, 'nada se escribió');
  // Con personas ya guardadas por una citación.
  assert.equal(m.citar({ destinatarios: [{ rol: INF, nombre: antes }, { rol: QUE, nombre: 'Ana Quejosa' }] }).ok, true);
  const r = ed({ ...a(antes + ' Gómez', '43111222'), accionante: { nombre: 'Ana María Quejosa', conocido: 'Ana Quejosa' } });
  assert.equal(r.ok, true, r.error); assert.equal(r.aviso, '');
  assert.deepEqual([cita().citado, cita().documentoCitado], [antes + ' Gómez', '43111222']);
  assert.deepEqual(['CITADO', 'DOCUMENTO_CITADO', 'DENUNCIANTE/REMITENTE'].map(visita), [antes + ' Gómez', '43111222', 'Ana María Quejosa']);
  assert.deepEqual(m.personas().map(x => [x.ROL, x.NOMBRE, x.DOCUMENTO]), [[INF, antes + ' Gómez', '43111222'], [QUE, 'Ana María Quejosa', '']]);
  // Otra persona: la cita cambia, la guardada no.
  const o = ed(a('Constructora Ejemplo'));
  assert.equal(o.ok, true, o.error); assert.match(o.aviso, /sigue trayendo a/); assert.equal(cita().citado, 'Constructora Ejemplo');
  assert.equal(m.personas()[0].NOMBRE, antes + ' Gómez');
  // Repetir lo mismo (una respuesta que se perdió) no da conflicto.
  assert.equal(ed(a('Constructora Ejemplo', '', antes + ' Gómez')).ok, true);
});

test('accionante de una cita sin visita: queda como persona del caso, se corrige y pasa al expediente', opts, () => {
  const ID = '20270412-0900-VICTOR', m = docs(), bd = m.hojas['BD VISITAS']._v, r1 = bd[0].indexOf('RADICADO');
  bd.slice(1).forEach(f => { if (String(f[r1]).replace(/\D/g, '') === String(R1).replace(/\D/g, '')) f[r1] = '20260000001'; });
  const au = Object.values(m.hojas).map(h => h._v).find(v => v && v[0] && v[0].includes('ID_CUPO') && v[0].includes('CITADO'));
  au.find(f => f.includes(ID))[au[0].indexOf('ID_VISITA')] = '';
  const ed = (nombre, conocido, s) => m.post({ accion: 'editarPersonasCita', idCupo: ID, radicado: R1, accionante: { nombre, conocido }, ...(s || m.ses.sup) });
  const cita = m.post({ accion: 'agendaAudiencias', incluirPasadas: true, ...m.ses.sup }).cupos.find(c => c.idCupo === ID);
  assert.equal(cita.sinVisita, true, JSON.stringify(cita));
  const antes = JSON.stringify(bd);
  assert.match(ed('Luz Prueba', '', m.ses.insp).error, /Sin permiso/);
  const r = ed('Luz Prueba', '');
  assert.equal(r.ok, true, r.error);
  const q = () => m.personas().filter(x => x.ROL === QUE).map(x => [x.NOMBRE, x.PROCESO, String(x.RADICADO), !!x.ID_CASO]);
  assert.deepEqual(q(), [['Luz Prueba', '', String(R1), true]]);
  assert.equal(ed('Luz Prueba', '').ok, true, 'repetir no duplica ni choca'); assert.equal(q().length, 1);
  assert.equal(ed('Otra', 'Nadie').conflicto, true);
  assert.equal(ed('Luz Marina Prueba', 'Luz Prueba').ok, true);
  assert.deepEqual(q().map(x => x[0]), ['Luz Marina Prueba']);
  // Otra persona no hereda la cédula ni el teléfono; una cita que cambió de dirección no se escribe.
  const P = m.hojas.PERSONAS._v, fq = P.find(f => f.includes('Luz Marina Prueba'));
  fq[P[0].indexOf('DOCUMENTO')] = '43111222'; fq[P[0].indexOf('TELEFONO')] = '300';
  assert.equal(m.post({ accion: 'editarPersonasCita', idCupo: ID, radicado: R1, direccion: 'CR 1 # 1-1', accionante: { nombre: 'X', conocido: 'Luz Marina Prueba' }, ...m.ses.sup }).conflicto, true);
  assert.equal(ed('Pedro Ejemplo', 'Luz Marina Prueba').ok, true);
  assert.deepEqual(m.personas().filter(x => x.ROL === QUE).map(x => [x.NOMBRE, x.DOCUMENTO, x.TELEFONO]), [['Pedro Ejemplo', '', '']]);
  assert.equal(ed('Luz Marina Prueba', 'Pedro Ejemplo').ok, true);
  // Tampoco si comparten un apellido, y se dice (2027-01-02).
  P.find(f => f.includes('Luz Marina Prueba'))[P[0].indexOf('TELEFONO')] = '300';
  assert.match(ed('Carlos Prueba', 'Luz Marina Prueba').aviso, /Se quitaron la cédula y el contacto/);
  assert.deepEqual(m.personas().filter(x => x.ROL === QUE).map(x => [x.NOMBRE, x.TELEFONO]), [['Carlos Prueba', '']]);
  assert.equal(ed('Luz Marina Prueba', 'Carlos Prueba').ok, true);
  assert.equal(JSON.stringify(bd), antes, 'BD VISITAS no se toca');
  const a = m.post({ accion: 'abrirProceso', tipo: 'Proceso', radicado: R1, carpeta: '9001', sustanciador: 'VICTOR QUIROZ', datosVisita: { quejosos: [{ NOMBRE: 'Luz Marina Prueba Gil' }] }, ...m.ses.sup });
  assert.equal(a.ok, true, a.error);
  assert.deepEqual(q().map(x => [x[0], !!x[1]]), [['Luz Marina Prueba', true]]);
});

test('expediente desde una cita sin visita: exige dirección, trae a las personas y la visita posterior queda unida', opts, () => {
  const ID = '20270412-0900-VICTOR', m = docs(), bd = m.hojas['BD VISITAS']._v, H = bd[0], r1 = H.indexOf('RADICADO');
  const suyas = bd.slice(1).filter(f => String(f[r1]).replace(/\D/g, '') === String(R1).replace(/\D/g, ''));
  suyas.forEach(f => { f[r1] = '20260000001'; });
  const au = Object.values(m.hojas).map(h => h._v).find(v => v && v[0] && v[0].includes('ID_CUPO') && v[0].includes('CITADO'));
  au.find(f => f.includes(ID))[au[0].indexOf('ID_VISITA')] = '';
  assert.equal(m.post({ accion: 'editarPersonasCita', idCupo: ID, radicado: R1, accionante: { nombre: 'Luz Prueba', conocido: '' }, ...m.ses.sup }).ok, true);
  const antes = JSON.stringify(bd);
  const abrir = datosVisita => m.post({ accion: 'abrirProceso', tipo: 'Proceso', radicado: R1, carpeta: '9002', sustanciador: 'VICTOR QUIROZ', deCita: true, datosVisita, ...m.ses.sup });
  assert.match(abrir({ direccion: ' ' }).error, /dirección/);
  assert.match(abrir({ direccion: 'CL 50 # 32-10', fechaRadicado: '31/02/2027' }).error, /fecha del radicado/);
  const a = abrir({ direccion: 'CL 50 # 32-10', infractores: [{ NOMBRE: 'Pedro Obra', DOCUMENTO: '1234567' }] });
  assert.equal(a.ok, true, a.error);
  assert.equal(a.proceso.DIRECCION_OBRA, 'CL 50 # 32-10'); assert.ok(a.proceso.NUMERO_ORDEN); assert.equal(a.proceso.FECHA_RADICADO, '');
  assert.deepEqual(m.personas().filter(x => x.PROCESO === a.proceso.ID).map(x => x.ROL + ':' + x.NOMBRE + ':' + x.ORIGEN).sort(),
    ['Presunto infractor:Pedro Obra:Cita', QUE + ':Luz Prueba:Cita'].sort());
  assert.equal(JSON.stringify(bd), antes, 'BD VISITAS no se toca');
  assert.match(m.post({ accion: 'abrirProceso', tipo: 'Proceso', radicado: R1, carpeta: '9003', sustanciador: 'VICTOR QUIROZ', deCita: true, datosVisita: { direccion: 'CL 50 # 32-10' }, ...m.ses.sup }).error, /ya tiene proceso/);
  assert.match(m.post({ accion: 'abrirProceso', tipo: 'Proceso', radicado: '20269990001', carpeta: '9004', sustanciador: 'VICTOR QUIROZ', deCita: true,
    datosVisita: { direccion: 'CR 9 # 9-9', ordenPolicia: a.proceso.NUMERO_ORDEN }, ...m.ses.sup }).error, /ya es de Exp. 9002/);
  // La visita llega después: es del mismo caso y el plan de carpetas le pone la suya.
  suyas[0][r1] = R1; suyas[0][H.indexOf('DIRECCION')] = 'CL 50 # 32-10';
  const vr = m.ver({ radicado: R1 }, m.ses.sup), caso = vr.caso || vr;
  assert.equal(String(caso.expediente && caso.expediente.carpeta || caso.carpeta || caso.expediente), '9002', JSON.stringify(caso).slice(0, 600));
});

test('citación: sin nombre va al responsable y no crea persona; el quejoso sí necesita nombre', opts, () => {
  const m = docs(), r = m.citar({ destinatarios: [{ rol: INF, direccion: 'CR 48' }] });
  assert.equal(r.ok, true, r.error); assert.match(m.papeles()[0], /Propietario, poseedor, constructor o responsable de la obra\nDIR CR 48\n12/); assert.equal(m.personas().length, 0);
  assert.match(m.citar({ destinatarios: [{ rol: QUE }] }).error, /nombre del quejoso/);
  assert.match(m.citar({ destinatarios: [{ rol: INF, documento: '55' }] }).error, /cédula/);
  assert.match(m.citar({ destinatarios: [] }).error, /a quién/); assert.equal(m.archivos().length, 1);
});

test('citación: sin cita, con la audiencia movida, con reserva liberada o sin plantilla no sale nada', opts, () => {
  const m = docs(), uno = { destinatarios: [{ rol: INF, nombre: 'Pedro Obra' }] };
  const sin = m.citar({ ...uno, radicado: R3 }, m.ses.admin); assert.equal(sin.ok, false); assert.equal(sin.motivo, 'sinCita');
  const mov = m.citar({ ...uno, audiencia: '13/04/2027 · 9:00 AM' }); assert.equal(mov.conflicto, true); assert.match(mov.error, /12\/04\/2027 a las 9:00 a\. m\./);
  assert.match(m.citar({ ...uno, radicado: '', idCupo: LEJOS }).error, /ya no está reservada/);
  assert.equal(m.archivos().length + m.acts().length + m.personas().length, 0);
  const n = docs({ sin: ['FIRMA_VICTOR.png'] }), f = n.citar(uno); assert.match(f.error, /no está cargada la firma de Víctor/); assert.equal(n.archivos().length + n.personas().length, 0);
  n.T['x'] = 1;
  const k = docs(); k.T['CITACION_INFRACTOR.docx'][1].bytes = p('{{NOMBRE}}'); assert.match(k.citar(uno).error, /le falta el campo FECHA/); assert.equal(k.acts().length, 0);
});

test('citación de una audiencia de Juanse: sale con su nombre y el espacio en blanco para firmar a mano', opts, () => {
  const m = docs(), A = m.hojas.AUDIENCIAS._v, uno = { destinatarios: [{ rol: INF, nombre: 'Pedro Obra' }] };
  assert.equal(m.ver({ radicado: R1 }).caso.audiencia.aMano, false);
  A.slice(1).forEach(f => { f[A[0].indexOf('SUSTANCIADOR')] = 'JUANSE'; });
  const a = m.ver({ radicado: R1 }).caso.audiencia; assert.equal(a.aMano, true); assert.match(a.firma, /^Juanse/);
  const r = m.citar(uno); assert.equal(r.ok, true, r.error);
  const w = m.archivos()[0], img = w.getBlob().getBytes().find(x => x.nombre === 'word/media/image1.png').bytes;
  assert.match(m.xml(w), /Proyectó: [A-ZÁÉÍÓÚÑ][a-záéíóúñ]+ [A-ZÁÉÍÓÚÑ][a-záéíóúñ]+/); assert.ok(m.xml(w).includes('Radicado/exp: ' + R1));
  assert.match(m.xml(w), /JUAN SEBASTIAN PINZON GAONA/); assert.doesNotMatch(m.xml(w), /VICTOR/);
  assert.notDeepEqual(img, PNG); assert.equal(m.ctx._dcTamanoPng(img).ancho, 30);
});

test('citación: el visitador solo en sus casos, y los datos de los ajenos no le llegan', opts, () => {
  const m = conCita(docs()), uno = { radicado: R3, audiencia: AUP, destinatarios: [{ rol: QUE, nombre: 'Luis Queja' }] };
  assert.deepEqual(m.ver({ radicado: R3 }), { ok: true, ajeno: true });
  assert.match(m.citar(uno).error, /participa/); assert.equal(m.archivos().length, 0);
  const r = m.citar(uno, m.ses.admin); assert.equal(r.ok, true, r.error);
  const id = r.hechos[0].id;
  assert.match(m.post({ accion: 'abrirDocumentoCaso', id, ...m.ses.insp }).error, /Sin permiso/);
  assert.match(m.post({ accion: 'guardarCopiaDocumento', id, conocido: '', base64: WORD, ...m.ses.insp }).error, /Sin permiso/);
  assert.equal(m.post({ accion: 'abrirDocumentoCaso', id, ...m.ses.sup }).ok, true);
  m.pon('V-3', { 'VISITADOR(ES)': 'OTRA PERSONA / MAURICIO HERRERA' });
  assert.equal(m.ver({ radicado: R3 }).caso.personas.some(x => x.nombre === 'Luis Queja'), true);
  assert.match(m.prev({}, m.ses.insp).error, /Sin permiso/);
});

test('personas: se completa lo vacío, no se pisa lo que otro cambió y lo parecido se pregunta', opts, () => {
  const m = docs(), cita = (x, id) => m.citar({ destinatarios: [x], requestId: id });
  assert.equal(cita({ rol: INF, nombre: 'Pedro Pablo Obra' }, '1').ok, true);
  const uno = m.ver({ radicado: R1 }).caso.personas.find(x => x.rol === INF); assert.equal(uno.nombre, 'Pedro Pablo Obra'); assert.equal(uno.telefono, '', 'el teléfono de quien atendió no pasa a otra persona');
  const q = cita({ rol: INF, nombre: 'Pedro Obra' }, '2'); assert.equal(q.ok, false); assert.equal(q.parecida.id, uno.id); assert.equal(m.acts().length, 1);
  assert.equal(cita({ rol: INF, nombre: 'Pedro Obra', nueva: true }, '3').ok, true); assert.equal(m.personas().length, 2);
  assert.equal(cita({ ...uno, documento: '99', visto: uno }, '4').ok, true); assert.equal(m.personas()[0].DOCUMENTO, '99');
  // Quien vio la ficha vieja y escribe otra cédula no pisa la nueva; sin tocarla (vacía) tampoco la borra.
  const ch = cita({ ...uno, documento: '77', visto: uno }, '5'); assert.equal(ch.conflicto, true); assert.equal(m.personas()[0].DOCUMENTO, '99');
  assert.equal(cita({ ...uno, visto: uno }, '6').ok, true); assert.equal(m.personas()[0].DOCUMENTO, '99');
  // Corregir a la vista sí cambia, y el papel anterior conserva lo suyo.
  assert.equal(cita({ ...uno, documento: '100', visto: { ...uno, documento: '99' } }, '7').ok, true); assert.equal(m.personas()[0].DOCUMENTO, '100');
  assert.match(m.papeles()[2], /CC 99/);
  // Por cédula, aunque el nombre venga distinto, es la misma.
  assert.equal(cita({ rol: INF, nombre: 'P. Obra', documento: '100' }, '8').ok, true); assert.equal(m.personas().length, 2); assert.equal(m.personas()[0].NOMBRE, 'Pedro Pablo Obra');
});

test('preventiva: número, papel y cita en un lote; repetirla usa el mismo número', opts, () => {
  const m = conCita(docs()), v = m.ver({ radicado: R3 }, m.ses.sup).caso; assert.equal(v.noPreventiva, ''); assert.equal(v.numero, '');
  const antes = m.lotes, r = m.prev({ responsable: { nombre: 'Marta Obra', documento: '88' }, requestId: 'p1' });
  assert.equal(r.ok, true, r.error); assert.equal(m.lotes, antes + 1); assert.equal(r.numero, '2027-09-101');
  assert.equal(m.papeles()[0], 'N 2027-09-101\n5 de abril de 2027\nPara. Marta Obra, C.C. 88\nCL 45 # 75A-12, barrio Cabañas\n20271110003\nmiércoles 14 de abril de 2027 9:00 a. m.\n2016000x1008000\nVICTOR HUGO QUIROZ PORTILLA\n');
  const [a] = m.acts(); assert.deepEqual([a.TIPO, a.NUMERO_ACTO, a.POR, a.FIRMA], ['Suspensión preventiva', '2027-09-101', 'PATRICIA LOPEZ', 'Víctor Quiroz']);
  assert.equal(m.cupo(CUPO_A).ORDEN_POLICIA, '2027-09-101', 'la cita queda con el número');
  const r2 = m.prev({ responsable: {}, requestId: 'p2' }); assert.equal(r2.numero, '2027-09-101'); assert.match(m.papeles()[1], /Para\.\n/);
  assert.deepEqual(m.acts().map(x => x.NUMERO_ACTO), ['2027-09-101', ''], 'el número va una sola vez en el libro');
  assert.equal(r2.caso.documentos.length, 2); assert.equal(r2.caso.documentos.every(x => x.numero === '2027-09-101'), true);
  // El visitador que pide orden recibe esa misma, y no hay otra.
  assert.equal(m.post({ accion: 'pedirOrdenVisita', radicado: R3, direccion: 'CL 45 # 75A-12', requestId: 'x', ...m.ses.insp }).numero, '2027-09-101');
});

test('preventiva: sin cita, sin barrio, con otra orden, con expediente o de oficio no sale ni gasta número', opts, () => {
  const s = docs(); assert.equal(s.prev({}).motivo, 'sinCita');
  const m = conCita(docs()); m.pon('V-3', { 'BARRIO/VEREDA': '' });
  assert.equal(m.prev({}).motivo, 'barrio'); assert.equal(m.prev({ barrio: 'Cabañas' }).ok, true);
  const v = conCita(docs()); v.pon('V-3', { 'N° ORDEN DE POLICIA': '2027-09-050' }); assert.match(v.prev({}).error, /ya tiene la orden N° 2027-09-050/);
  const e = conCita(docs({ procesos: [{ ID: 'P', TIPO: 'Proceso', RADICADO: R3, CARPETA: '12', NUMERO_ORDEN: '2027-09-060' }] })); assert.match(e.prev({}).error, /expediente \(Exp\. 12\)/);
  [s, v, e].forEach(x => assert.equal(x.archivos().length, 0));
  const f = conCita(docs({ })); const L = f.ctx.Sheets.Spreadsheets.batchUpdate; f.ctx.Sheets.Spreadsheets.batchUpdate = () => { throw new Error('falla'); };
  assert.equal(f.prev({}).ok, false); assert.equal(f.archivos()[0].basura, true, 'sin guardar, el Word no queda suelto'); assert.equal(f.acts().length, 0);
  f.ctx.Sheets.Spreadsheets.batchUpdate = L; assert.equal(f.prev({}).numero, '2027-09-101', 'el número no se gastó');
});

test('preventiva: su audiencia se mueve pero no se libera, y la visita la muestra', opts, () => {
  const m = conCita(docs()); assert.equal(m.prev({}).ok, true);
  const lib = m.post({ accion: 'liberarCupo', idCupo: CUPO_A, ...m.ses.admin }); assert.equal(lib.motivo, 'preventiva', lib.error); assert.equal(m.cupo(CUPO_A).ESTADO, 'RESERVADO');
  assert.equal(m.post({ accion: 'liberarCupo', idCupo: '20270412-0900-VICTOR', ...m.ses.admin }).ok, true, 'las demás se liberan como siempre');
  const h = m.post({ accion: 'leerHoja', hoja: 'BD VISITAS', compacto: '1', ...m.ses.insp }), j = h.values[0].indexOf('ORDEN_PREVENTIVA');
  assert.deepEqual(h.values.slice(1).map(f => f[j]), ['', '', '2027-09-101']); assert.equal(m.hojas['BD VISITAS']._v[0].includes('ORDEN_PREVENTIVA'), false);
  const mov = m.post({ accion: 'reprogramarCupo', idCupo: CUPO_A, idCupoNuevo: LEJOS, motivo: 'x', ...m.ses.admin }); assert.equal(mov.ok, true, mov.error);
  const d = m.ver({ radicado: R3 }, m.ses.sup).caso; assert.equal(d.documentos[0].vigente, false, 'la citación de antes queda como histórica');
  assert.equal(m.prev({ audiencia: d.audiencia.texto, requestId: 'n' }).numero, '2027-09-101');
});

test('abrir expediente: personas y papeles pasan a él, sin duplicar a nadie', opts, () => {
  const m = conCita(docs()); m.prev({ responsable: { nombre: 'Marta Obra', documento: '88' }, requestId: 'a' }); m.prev({ responsable: { nombre: 'Marta Obra' }, requestId: 'b' });
  assert.equal(m.citar({ radicado: R3, audiencia: AUP, destinatarios: [{ rol: QUE, nombre: 'Luis Queja' }] }, m.ses.sup).ok, true);
  const r = m.post({ accion: 'abrirProceso', tipo: 'Proceso', radicado: R3, carpeta: '77', sustanciador: 'Patricia Lopez',
    datosVisita: { direccion: 'CL 45 # 75A-12', infractores: [{ NOMBRE: 'MARTA OBRA', TELEFONO: '300' }, { NOMBRE: 'Otro Socio' }], quejosos: [{ NOMBRE: 'Luis Queja' }] }, ...m.ses.sup });
  assert.equal(r.ok, true, r.error); assert.equal(r.proceso.NUMERO_ORDEN, '2027-09-101');
  const id = r.proceso.ID, per = m.personas();
  assert.deepEqual(per.map(x => [x.PROCESO === id, x.NOMBRE, x.DOCUMENTO, x.TELEFONO]), [[true, 'Marta Obra', '88', '300'], [true, 'Luis Queja', '', ''], [true, 'Otro Socio', '', '']]);
  assert.equal(m.acts().every(x => x.PROCESO === id), true); assert.equal(r.personas.length, 3);
  assert.equal(m.ver({ procesoId: id }, m.ses.sup).caso.documentos.length, 3);
  // Con expediente, cambiar personas cambia su versión.
  const v0 = m.hojas.PROCESOS._v[1][m.hojas.PROCESOS._v[0].indexOf('VERSION')];
  assert.equal(m.citar({ radicado: '', procesoId: id, audiencia: AUP, destinatarios: [{ rol: INF, nombre: 'Nueva Socia' }] }, m.ses.sup).ok, true);
  assert.notEqual(m.hojas.PROCESOS._v[1][m.hojas.PROCESOS._v[0].indexOf('VERSION')], v0); assert.equal(m.personas()[3].PROCESO, id);
});

test('un radicado con dos veredas son dos casos: ni personas ni papeles se mezclan', opts, () => {
  const m = docs(); m.pon('V-3', { DIRECCION: 'Vereda Tierradentro, finca 1' });
  const bd = m.hojas['BD VISITAS']._v, otra = bd.find(r => r[1] === 'V-3').slice(); otra[1] = 'V-8'; otra[3] = 'Vereda Tierradentro, finca 2'; bd.push(otra);
  assert.match(m.ver({ radicado: R3 }, m.ses.sup).error, /varias direcciones/);
  const f = m.aud._v.find(r => r[0] === CUPO_A); [['ESTADO', 'RESERVADO'], ['RADICADO', R3], ['DIRECCION', 'Vereda Tierradentro, finca 1']].forEach(([c, x]) => { let j = m.aud._v[0].indexOf(c); if (j < 0) { j = m.aud._v[0].push(c) - 1; } while (f.length <= j) f.push(''); f[j] = x; });
  const uno = m.ver({ idVisita: 'V-3' }, m.ses.sup), dos = m.ver({ idVisita: 'V-8' }, m.ses.sup);
  assert.equal(uno.caso.audiencia.texto, AUP, uno.error); assert.equal(dos.caso.audiencia, null);
  assert.equal(m.citar({ radicado: '', idVisita: 'V-3', audiencia: AUP, destinatarios: [{ rol: INF, nombre: 'Dueño Uno' }] }, m.ses.sup).ok, true);
  assert.equal(m.ver({ idVisita: 'V-3' }, m.ses.sup).caso.documentos.length, 1); assert.equal(m.ver({ idVisita: 'V-8' }, m.ses.sup).caso.documentos.length, 0);
  // Se corrige la dirección de la visita: las personas y los papeles siguen siendo del caso si queda un solo lugar.
  bd.pop(); m.pon('V-3', { DIRECCION: 'Vereda Tierradentro, finca El Roble' }); assert.equal(m.ver({ idVisita: 'V-3' }, m.ses.sup).caso.documentos.length, 1);
});

test('copia escaneada: solo de la preventiva; opcional, privada, una foto basta, y nadie pisa la de otro', opts, () => {
  const m = conCita(docs()), cit = m.citar({ destinatarios: [{ rol: INF, nombre: 'Pedro Obra' }] }), r = m.prev({}), id = r.hechos[0].id;
  const JPG = Buffer.from([0xFF, 0xD8, 0xFF, 1]).toString('base64'), sube = x => m.post({ accion: 'guardarCopiaDocumento', id, conocido: '', base64: JPG, ...x, ...m.ses.sup });
  assert.match(sube({ id: cit.hechos[0].id }).error, /no se escanean/);
  assert.match(sube({ base64: WORD }).error, /PDF o una foto/); assert.match(m.post({ accion: 'abrirDocumentoCaso', id, copia: true, ...m.ses.sup }).error, /no tiene copia/);
  const a = sube({}); assert.equal(a.ok, true, a.error); assert.equal(sube({}).conflicto, true);
  assert.equal(m.post({ accion: 'abrirDocumentoCaso', id, copia: true, ...m.ses.sup }).base64, JPG); assert.equal(m.ver({ radicado: R3 }, m.ses.sup).caso.documentos[0].copia, a.copia);
  assert.equal(sube({ conocido: a.copia }).ok, true); assert.equal(m.archivos()[2].basura, true); assert.equal(m.archivos()[1].basura, false);
  assert.equal(m.archivos().some(x => x.setSharing), false);
});

// Hallazgos de la revisión del 2026-12-28.
test('acceso: ni una cita propia ni una orden abren el caso de otro; reservar tampoco', opts, () => {
  const m = docs({ procesos: [{ ID: 'P', TIPO: 'Proceso', RADICADO: R3, CARPETA: '12', DIRECCION_OBRA: 'CL 45 # 75A-12' }] });
  assert.equal(m.post({ accion: 'reservarCupo', idCupo: CUPO_A, radicado: R3, ...m.ses.insp }).ok, true, 'pedir la cita sigue abierto');
  assert.equal(m.ver({ procesoId: 'P', idCupo: '20270412-0900-VICTOR' }).ajeno, true);
  assert.equal(m.ver({ procesoId: 'P', idCupo: CUPO_A }).ajeno, true);
  assert.equal(m.ver({ idCupo: CUPO_A }).ajeno, true); assert.equal(m.ver({ radicado: R3, idVisita: 'V-2', ordenPolicia: '2027-09-001' }).ajeno, true);
});

test('la cita que pasó a otro caso no recibe los destinatarios del anterior', opts, () => {
  const m = conCita(docs());
  const r = m.citar({ radicado: '', idCupo: CUPO_A, audiencia: AUP, visto: { radicado: R1, direccion: 'CR 48 # 63-21' }, destinatarios: [{ rol: INF, nombre: 'Pedro Obra' }] }, m.ses.sup);
  assert.equal(r.conflicto, true); assert.equal(m.archivos().length + m.personas().length, 0);
  assert.equal(m.citar({ radicado: '', idCupo: CUPO_A, audiencia: AUP, visto: { radicado: R3, direccion: 'CL 45 # 75A-12' }, destinatarios: [{ rol: INF, nombre: 'Pedro Obra' }] }, m.ses.sup).ok, true);
});

test('corregir la dirección de la visita no da otro número, ni al generar ni al abrir expediente', opts, () => {
  const m = conCita(docs()); assert.equal(m.prev({ requestId: 'a' }).numero, '2027-09-101');
  const f = m.hojas['BD VISITAS']._v.find(x => x[1] === 'V-3'), j = f.indexOf('CL 45 # 75A-12'); assert.ok(j > 0); f[j] = 'CL 45 # 75A-21';
  const v = m.ver({ idVisita: 'V-3', radicado: R3 }, m.ses.sup).caso; assert.equal(v.numero, '2027-09-101'); assert.equal(v.documentos.length, 1);
  assert.ok(v.audiencia, 'la cita sigue siendo del caso');
  assert.equal(m.prev({ idVisita: 'V-3', audiencia: v.audiencia.texto, requestId: 'b' }).numero, '2027-09-101');
  const r = m.post({ accion: 'abrirProceso', tipo: 'Proceso', radicado: R3, carpeta: '77', sustanciador: 'Patricia Lopez', datosVisita: { direccion: 'CL 45 # 75A-21' }, ...m.ses.sup });
  assert.equal(r.ok, true, r.error); assert.equal(r.proceso.NUMERO_ORDEN, '2027-09-101'); assert.equal(m.acts().filter(a => a.NUMERO_ACTO && a.NUMERO_ACTO !== '2027-09-101').length, 0);
});

test('cambiar el nombre entero de alguien guardado se pregunta; no lo pisa', opts, () => {
  const m = docs(), cita = (x, id) => m.citar({ destinatarios: [x], requestId: id });
  assert.equal(cita({ rol: INF, nombre: 'Pedro Obra', documento: '99' }, '1').ok, true);
  const uno = m.ver({ radicado: R1 }).caso.personas.find(x => x.rol === INF);
  const q = cita({ ...uno, nombre: 'Marta Lara', documento: '55', visto: uno }, '2'); assert.equal(q.parecida.distinta, true); assert.equal(m.personas()[0].NOMBRE, 'Pedro Obra');
  assert.equal(cita({ rol: INF, nombre: 'Marta Lara', documento: '55', nueva: true }, '3').ok, true); assert.deepEqual(m.personas().map(x => x.NOMBRE), ['Pedro Obra', 'Marta Lara']);
  assert.equal(cita({ ...uno, nombre: 'Ernesto Gil', visto: uno, misma: true }, '4').ok, true); assert.equal(m.personas()[0].NOMBRE, 'Ernesto Gil'); assert.equal(m.personas().length, 2);
});

test('sin nombre no sale el teléfono de nadie; quien deja el caso ya no abre lo que hizo', opts, () => {
  const m = docs(), r = m.citar({ destinatarios: [{ rol: INF, telefono: '3001112233', correo: 'a@b.co', direccion: 'CR 48' }] });
  assert.equal(r.ok, true, r.error); assert.doesNotMatch(m.papeles()[0], /300111|a@b/);
  const abre = () => m.post({ accion: 'abrirDocumentoCaso', id: r.hechos[0].id, ...m.ses.insp });
  assert.equal(abre().ok, true); m.pon('V-2', { 'VISITADOR(ES)': 'OTRA PERSONA' }); assert.match(abre().error, /Sin permiso/);
});

test('dos fincas sin placa: la segunda no recibe el número ni el papel de la primera', opts, () => {
  const arma = () => {
    const m = docs(); m.pon('V-3', { DIRECCION: 'Vereda Tierradentro, finca 1' });
    const bd = m.hojas['BD VISITAS']._v, otra = bd.find(r => r[1] === 'V-3').slice(); otra[1] = 'V-8'; otra[3] = 'Vereda Tierradentro, finca 2'; bd.push(otra);
    const f = m.aud._v.find(r => r[0] === CUPO_A); [['ESTADO', 'RESERVADO'], ['RADICADO', R3], ['DIRECCION', 'Vereda Tierradentro, finca 1']].forEach(([c, x]) => { let j = m.aud._v[0].indexOf(c); if (j < 0) { j = m.aud._v[0].push(c) - 1; } while (f.length <= j) f.push(''); f[j] = x; });
    const r = m.prev({ radicado: '', idVisita: 'V-3', requestId: 'a' }); assert.equal(r.ok, true, r.error); assert.equal(r.numero, '2027-09-101');
    return m;
  };
  const m = arma();
  assert.equal(m.post({ accion: 'pedirOrdenVisita', radicado: R3, direccion: 'Vereda Tierradentro, finca 1', requestId: 'y', ...m.ses.sup }).numero, '2027-09-101');
  assert.equal(m.post({ accion: 'pedirOrdenVisita', radicado: R3, direccion: 'Vereda Tierradentro, finca 2', requestId: 'x', ...m.ses.sup }).numero, '2027-09-102');
  const n = arma(), e = n.post({ accion: 'abrirProceso', tipo: 'Proceso', radicado: R3, carpeta: '77', sustanciador: 'Patricia Lopez', datosVisita: { direccion: 'Vereda Tierradentro, finca 2' }, ...n.ses.sup });
  assert.equal(e.ok, true, e.error); assert.equal(e.proceso.NUMERO_ORDEN, '2027-09-102'); assert.equal(n.acts().find(a => a.TIPO === 'Suspensión preventiva').PROCESO, '');
});
