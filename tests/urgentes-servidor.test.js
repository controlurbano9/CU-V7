// ═══════════════════════════════════════════════════════════════
// tests/urgentes-servidor.test.js — cuatro arreglos del servidor (TASK
// 2026-12-24), con el doPost real y hojas falsas, como permisos-backend.
//
// A1. Intentos de PIN en toda acción (verificarLogin y _requireAuth).
// A3. Reprogramar una audiencia futura no exige el resultado.
// A5. sincronizarSituacionDiaria no escribe y borra su activador.
// A6. backupBDVisitas respalda los dos libros, cada uno aparte.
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
const SRC = hay ? fs.readFileSync(BACKEND, 'utf8').replace("PROC_RESULTADO_DESDE = '29/12/2026'", "PROC_RESULTADO_DESDE = '01/01/2000'") : '';

const BLOQUEO = 'Demasiados intentos fallidos. Espera unos minutos antes de volver a intentar.';

function hoja(filas) {
  const s = {
    _v: filas,
    escrituras: 0,
    getLastRow() { return s._v.length; },
    getLastColumn() { return Math.max(0, ...s._v.map(r => r.length)); },
    getDataRange() {
      return { getValues() {
        const w = s.getLastColumn();
        return s._v.map(r => { const c = r.slice(); while (c.length < w) c.push(''); return c; });
      } };
    },
    getRange(r, c, nr = 1, nc = 1) {
      return {
        getValues() {
          const out = [];
          for (let i = 0; i < nr; i++) {
            const row = [];
            for (let j = 0; j < nc; j++) { const v = (s._v[r - 1 + i] || [])[c - 1 + j]; row.push(v == null ? '' : v); }
            out.push(row);
          }
          return out;
        },
        getValue() { const v = (s._v[r - 1] || [])[c - 1]; return v == null ? '' : v; },
        _set(rr, cc, v) { s.escrituras++; while (s._v.length < rr) s._v.push([]); const row = s._v[rr - 1]; while (row.length < cc) row.push(''); row[cc - 1] = v; },
        setValue(v) { this._set(r, c, v); return this; },
      };
    },
    appendRow(r) { s._v.push(r.slice()); },
    setFrozenRows() {},
    protect() { return { setDescription() {} }; },
  };
  return s;
}

// Mundo por prueba (ver permisos-backend.test.js). extras.hojas suma hojas;
// extras.props, propiedades del script; extras.triggers, activadores instalados.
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
  // El correo de avisos sale de una propiedad desde el 2027-01-02 (_correoAlertas).
  const props = Object.assign({ CORREO_ALERTAS: 'avisos@prueba.test' }, e.props || {});
  const triggers = (e.triggers || []).slice();
  const ctx = vm.createContext({
    SpreadsheetApp: { openById: () => e.openById ? e.openById() : ss },
    ScriptApp: {
      getProjectTriggers: () => triggers.map(nombre => ({ getHandlerFunction: () => nombre })),
      deleteTrigger: (t) => { triggers.splice(triggers.indexOf(t.getHandlerFunction()), 1); },
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (_a, t) => Array.from(crypto.createHash('sha256').update(t, 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)),
      getUuid: () => crypto.randomUUID(),
      formatDate: (d) => d.toISOString(),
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
  return { hojas, post, ses, ctx, cache, logs, correos, props, triggers, locks, log, usuarios: hojas.USUARIOS };
}

function sha(t) { return crypto.createHash('sha256').update(String(t), 'utf8').digest('hex'); }

// ── A1. Intentos de PIN en toda acción ──

test('A1: cinco PIN distintos fallidos por una acción cualquiera bloquean, en la acción y en el login', opts, () => {
  const m = mundo();
  const accion = (hash) => m.post({ accion: 'misPermisos', sesionUsuario: 'MAURICIO HERRERA', sesionHash: hash });
  // Cinco valores distintos (hashes inventados): cada uno responde lo de siempre.
  for (let i = 0; i < 5; i++) { const r = accion(sha('malo' + i)); assert.deepEqual([r.ok, r.bloqueado], [false, undefined]); }
  // El sexto envío, cualquiera que sea el PIN, recibe el bloqueo.
  const sesta = accion(sha('malo5'));
  assert.deepEqual([sesta.ok, sesta.bloqueado, sesta.error], [false, true, BLOQUEO]);
  // Es la misma lista: el login de ese usuario también está bloqueado.
  const l = m.post({ accion: 'login', nombre: 'Mauricio Herrera ', hash: sha('7391') });
  assert.deepEqual([l.ok, l.bloqueado, l.error], [false, true, BLOQUEO]);
  // Otro usuario no se ve afectado.
  assert.equal(m.post({ accion: 'misPermisos', ...m.ses('DANIEL PEDRAZA', '4826') }).ok, true);
  // En la caché no quedó ningún valor de PIN: solo resúmenes.
  const guardado = m.cache.get('cu_pin_fallos_MAURICIO HERRERA');
  assert.equal(Object.keys(JSON.parse(guardado).fallos).length, 5);
  [sha('malo0'), sha('7391')].forEach(v => assert.ok(!guardado.includes(v)));
});

test('A1: el mismo PIN repetido 20 veces no bloquea', opts, () => {
  const m = mundo();
  const accion = () => m.post({ accion: 'misPermisos', sesionUsuario: 'MAURICIO HERRERA', sesionHash: sha('mismo') });
  for (let i = 0; i < 20; i++) assert.equal(accion().ok, false);
  assert.equal(accion().bloqueado, undefined);
  // Un usuario que no existe responde igual que un PIN malo.
  const raro = m.post({ accion: 'login', nombre: 'NADIE', hash: sha('0000') });
  assert.deepEqual([raro.ok, raro.error], [false, 'Credenciales inválidas']);
  const malo = m.post({ accion: 'login', nombre: 'MAURICIO HERRERA', hash: sha('0000') });
  assert.deepEqual([malo.ok, malo.error], [false, 'Credenciales inválidas']);
  // Y el correcto entra y limpia la lista.
  const l = m.post({ accion: 'login', nombre: 'MAURICIO HERRERA', hash: sha('7391') });
  assert.equal(l.ok, true);
  assert.equal(m.cache.get('cu_pin_fallos_MAURICIO HERRERA'), undefined);
});

test('A1: una sesión que ya entró bien sigue trabajando aunque otro esté probando PIN con su nombre', opts, () => {
  // La inspectora entra (queda marcada) y después alguien prueba cinco PIN con su nombre.
  const m = mundo();
  assert.equal(m.post({ accion: 'login', nombre: 'MAURICIO HERRERA', hash: sha('7391') }).ok, true);
  for (let i = 0; i < 5; i++) m.post({ accion: 'misPermisos', sesionUsuario: 'MAURICIO HERRERA', sesionHash: sha('malo' + i) });
  const buena = m.ses('MAURICIO HERRERA', '7391');
  assert.equal(m.post({ accion: 'misPermisos', ...buena }).ok, true);
  assert.equal(m.post({ accion: 'misPermisos', ...buena }).rol, 'INSPECTOR');
  // El atacante, con otro valor, sigue bloqueado; la marca no lo salva.
  const malo = m.post({ accion: 'misPermisos', sesionUsuario: 'MAURICIO HERRERA', sesionHash: sha('otro') });
  assert.deepEqual([malo.bloqueado, malo.error], [true, BLOQUEO]);
  // Un login correcto durante el bloqueo tampoco se delata.
  const l = m.post({ accion: 'login', nombre: 'MAURICIO HERRERA', hash: sha('7391') });
  assert.deepEqual([l.ok, l.bloqueado, l.error], [false, true, BLOQUEO]);
  // La marca solo evita el bloqueo: el PIN se valida siempre contra USUARIOS.
  m.usuarios._v[2][1] = sha('9999');
  assert.equal(m.post({ accion: 'misPermisos', ...buena }).ok, false);
});

test('A1: el PIN temporal vencido conserva su mensaje y no cuenta', opts, () => {
  const m = mundo();
  const admin = m.ses('DANIEL PEDRAZA', '4826');
  const g = m.post({ accion: 'generarPinTemporal', fila: 3, nombreConocido: 'MAURICIO HERRERA', ...admin });
  m.usuarios._v[2][m.usuarios._v[0].indexOf('PIN_TEMPORAL_VENCE')] = Date.now() - 1000;
  const l = m.post({ accion: 'login', nombre: 'MAURICIO HERRERA', hash: sha(g.pin) });
  assert.match(l.error, /venció/);
  assert.equal(m.cache.get('cu_pin_fallos_MAURICIO HERRERA'), undefined);
});

test('A1: listarUsuariosAdmin y leerLogAuditoria deciden por la sesión, no por usuario/hash del envío', opts, () => {
  const m = mundo();
  // Una inspectora con sesión manda el nombre y el PIN del administrador.
  const adminCred = { usuario: 'DANIEL PEDRAZA', hash: sha('4826') };
  const insp = m.ses('MAURICIO HERRERA', '7391');
  assert.equal(m.post({ accion: 'listarUsuariosAdmin', ...adminCred, ...insp }).error, 'Acceso restringido');
  // Con sesión válida pero sin el permiso: el rechazo de siempre del permiso, no el del admin.
  assert.match(m.post({ accion: 'leerLogAuditoria', ...adminCred, ...insp }).error, /^Sin permiso: /);
  // Probar ahí no cuenta como intento del administrador: su login sigue entrando.
  assert.equal(m.post({ accion: 'login', nombre: 'DANIEL PEDRAZA', hash: sha('4826') }).ok, true);
  // El administrador, con su sesión, ve el equipo aunque el envío ya no traiga usuario/hash.
  const r = m.post({ accion: 'listarUsuariosAdmin', ...m.ses('DANIEL PEDRAZA', '4826') });
  assert.equal(r.ok, true);
  assert.equal(r.usuarios.length, 2);
});

// ── A3. Reprogramar una audiencia futura ──

test('A3: con expediente, la audiencia de un día posterior pasa sin resultado y la de hoy no', opts, () => {
  const nombres = ['_normRadicadoFila', '_normOrdenPolicia', '_cupoDelCaso', '_cuposDelCaso', '_direccionDeCupo',
    '_tienePermiso', '_veAudienciasTodas', '_hasHearingResult', '_checkHearingOrigin', '_procesosDeCita', '_procPlaca', '_procOtroLugar',
    '_procTipoDe', '_procStr', '_horaCitacionBonita', '_procAudienciaVieja', '_procFecha', '_procEsDate', '_procClaveDia'];
  let codigo = /var ESTADO_CUPO_RESERVADO = 'RESERVADO';/.exec(SRC)[0] + '\n' + /var _PROC_RE_FECHA = .+;/.exec(SRC)[0] + '\n' + /var PROC_RESULTADO_DESDE = .+;/.exec(SRC)[0] + '\n';
  nombres.forEach(n => {
    const m = new RegExp('function ' + n + '\\([^)]*\\) \\{[\\s\\S]*?\\n}').exec(SRC);
    assert.ok(m, 'no se encontró ' + n);
    codigo += m[0] + '\n';
  });
  const radicado = '20261094702';
  const processes = [{ ID: 'P', ID_VISITA: 'V', RADICADO: radicado }];
  const ctx = vm.createContext({
    _procSs: () => ({ getSheetByName: x => x }), PROC_HOJA_PROCESOS: 'P', PROC_HOJA_ACTUACIONES: 'A',
    _procLeer: key => ({ filas: key === 'P' ? processes : [] }),
    _visitaParaCupo: () => null,
  });
  vm.runInContext(codigo, ctx);
  const check = (fecha) => {
    const source = { idCupo: 'A', fecha, fechaTexto: '26/10/2026', hora: '9:00AM', estado: 'RESERVADO', radicado, idVisita: 'V' };
    return JSON.parse(JSON.stringify(vm.runInContext('_checkHearingOrigin', ctx)(
      [source], 'A', radicado, '', new Date(2026, 9, 19), { usuario: { nombre: 'ANA', permisos: ['verTodo', 'pedirCita'] } }, null, {})));
  };
  const futura = check(new Date(2026, 9, 26));
  assert.deepEqual([futura.ok, futura.origin.idCupo], [true, 'A']);
  const hoy = check(new Date(2026, 9, 19));
  assert.deepEqual([hoy.ok, hoy.motivo], [false, 'sinResultado']);
  assert.match(hoy.error, /qué pasó/);
  const pasada = check(new Date(2026, 9, 12));
  assert.equal(pasada.motivo, 'sinResultado');
});

// ── A5. Tarea diaria que borraba conclusiones ──

test('A5: sincronizarSituacionDiaria no escribe nada y borra su activador', opts, () => {
  const conclusion = 'Se citó al responsable. Pendiente acta de visita del 12/10.';
  let m;
  // Cualquier libro (el Sheet principal y el acta) devuelve hojas falsas; el acta tiene A30.
  const hojasDe = () => ({
    'BD VISITAS': m.hojas['BD VISITAS'], LOG_AUDITORIA: m.hojas.LOG_AUDITORIA, USUARIOS: m.hojas.USUARIOS,
    CARACTERIZACIÓN: { getRange: () => ({ getValue: () => 'Situación hallada: venta de comida' }) },
  });
  m = mundo({
    hojas: { 'BD VISITAS': hoja([['RADICADO', 'ACTUACION / OBSERVACIONES', 'LINK_XLSX_ACTA'],
      ['20261094702', conclusion, 'https://docs.google.com/spreadsheets/d/ACTA1/edit']]) },
    triggers: ['backupBDVisitas', 'sincronizarSituacionDiaria'],
    openById: () => { const h = hojasDe(); return { getSheetByName: n => h[n] || null, insertSheet: n => (h[n] = hoja([])) }; },
  });
  const r = m.ctx.sincronizarSituacionDiaria();
  assert.deepEqual([r.ok, r.borrados], [true, 1]);
  assert.equal(m.hojas['BD VISITAS']._v[1][1], conclusion, 'la conclusión sigue intacta');
  assert.equal(m.hojas['BD VISITAS'].escrituras, 0);
  assert.deepEqual(m.triggers, ['backupBDVisitas'], 'los demás activadores no se tocan');
  assert.match(m.log()[0], /SYNC_SITUACION.*retirada/);
  // Sin activador instalado: tampoco escribe y deja una línea.
  const r2 = m.ctx.sincronizarSituacionDiaria();
  assert.equal(r2.borrados, 0);
  assert.equal(m.log().length, 2);
});

// ── A6. Respaldo de los dos libros ──

function drive(files) {
  // files: { id: { nombre, creado, falla? } }. makeCopy agrega un archivo nuevo; el viejo se marca en borrado.
  Object.values(files).forEach(f => { f.borrado = false; });
  const archivo = (f) => ({ getName: () => f.nombre, getDateCreated: () => f.creado, setTrashed: () => { f.borrado = true; } });
  const carpeta = {
    getFiles: () => { const lista = Object.values(files); let i = 0; return { hasNext: () => i < lista.length, next: () => archivo(lista[i++]) }; },
  };
  return {
    carpeta,
    getFileById: (id) => {
      if (!files[id]) throw new Error('no existe ' + id);
      const f = files[id];
      return { makeCopy: (nombre) => {
        if (f.falla) throw new Error('sin permiso');
        const idNuevo = 'C' + Object.keys(files).length;
        files[idNuevo] = { nombre, creado: new Date() };
        return { getId: () => idNuevo };
      } };
    },
  };
}

const carpetaStub = (d) => ({ DriveApp: {
  getFolderById: () => ({ getFoldersByName: () => ({ hasNext: () => true, next: () => d.carpeta }) }),
  getFileById: d.getFileById,
} });

test('A6: con PROCESOS_SHEET_ID copia los dos libros; si uno falla, el otro se hace y se avisa', opts, () => {
  const viejo = new Date(2020, 0, 1);
  const files = {
    P: { nombre: 'Procesos' },
    v1: { nombre: 'PROCESOS_backup_20200101_030000', creado: viejo },
    v2: { nombre: 'BD_VISITAS_backup_20200101_030000', creado: viejo },
  };
  const d = drive(files);
  const m = mundo({
    props: { PROCESOS_SHEET_ID: 'P' },
    hojas: { 'BD VISITAS': hoja([['RADICADO']]) },
    globales: carpetaStub(d),
  });
  const idBD = vm.runInContext('SHEETS_ID', m.ctx);
  files[idBD] = { nombre: 'BD', falla: true };
  const r = m.ctx.backupBDVisitas();
  assert.equal(r.ok, false, 'solo es verdadero si salieron los dos');
  assert.match(r.error, /BD VISITAS/);
  assert.equal(r.backupId, '', 'el de BD VISITAS falló');
  assert.match(r.backupIdProcesos, /^C/);
  assert.equal(m.correos.length, 1);
  assert.equal(m.correos[0].asunto, '⚠ Falló el backup automático de BD VISITAS');
  // La purga de PROCESOS corrió (su copia salió bien); la de BD VISITAS no (su copia falló).
  assert.deepEqual([files.v1.borrado, files.v2.borrado, r.borrados], [true, false, 1]);
  assert.match(files[r.backupIdProcesos].nombre, /^PROCESOS_backup_\d{4}/, 'nombre PROCESOS_backup_<fecha>');
  // Al revés: falla PROCESOS, BD VISITAS sale y conserva su backupId.
  const files2 = { P: { nombre: 'Procesos', falla: true }, v3: { nombre: 'BD_VISITAS_backup_20200101_030000', creado: viejo } };
  const m2 = mundo({ props: { PROCESOS_SHEET_ID: 'P' }, hojas: { 'BD VISITAS': hoja([['RADICADO']]) }, globales: carpetaStub(drive(files2)) });
  files2[vm.runInContext('SHEETS_ID', m2.ctx)] = { nombre: 'BD' };
  const r2 = m2.ctx.backupBDVisitas();
  assert.deepEqual([r2.ok, r2.borrados, files2.v3.borrado], [false, 1, true]);
  assert.match(r2.backupId, /^C/);
  assert.equal(m2.correos[0].asunto, '⚠ Falló el backup automático de PROCESOS');
});

test('A6: sin PROCESOS_SHEET_ID copia solo BD VISITAS, como antes, y conserva backupId y borrados', opts, () => {
  const viejo = new Date(2020, 0, 1);
  const files = { v2: { nombre: 'BD_VISITAS_backup_20200101_030000', creado: viejo },
    v3: { nombre: 'OTRO_backup_20200101_030000', creado: viejo } };
  const m = mundo({
    hojas: { 'BD VISITAS': hoja([['RADICADO']]) },
    globales: carpetaStub(drive(files)),
  });
  files[vm.runInContext('SHEETS_ID', m.ctx)] = { nombre: 'BD' };
  const r = m.ctx.backupBDVisitas();
  assert.deepEqual([r.ok, r.borrados, r.backupIdProcesos, files.v2.borrado, files.v3.borrado, m.correos.length], [true, 1, '', true, false, 0]);
  assert.match(r.backupId, /^C/);
  assert.equal(Object.values(files).filter(f => /^PROCESOS_backup_/.test(f.nombre)).length, 0);
});

test('A1: que la persona trabaje no le borra la cuenta a quien prueba PIN con su nombre', opts, () => {
  const m = mundo();
  const buena = m.ses('MAURICIO HERRERA', '7391');
  for (let i = 0; i < 5; i++) {
    m.post({ accion: 'misPermisos', sesionUsuario: 'MAURICIO HERRERA', sesionHash: sha('malo' + i) });
    assert.equal(m.post({ accion: 'misPermisos', ...buena }).ok, true);
  }
  assert.equal(m.post({ accion: 'misPermisos', sesionUsuario: 'MAURICIO HERRERA', sesionHash: sha('malo9') }).bloqueado, true);
  // Sin sesión no se cuenta ni se bloquea: responde lo de siempre.
  for (let i = 0; i < 8; i++) assert.match(m.post({ accion: 'misPermisos' }).error, /No autorizado/);
});
