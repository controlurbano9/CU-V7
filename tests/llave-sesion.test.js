// La llave de la sesión (2026-12-29): el doPost y el doGet reales, con hojas falsas y reloj propio.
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
const sha = t => crypto.createHash('sha256').update(String(t), 'utf8').digest('hex');
const H = 3600000, ANA = 'ANA RUIZ', JEFE = 'JEFE PAZ';

function montar(props = {}) {
  const reloj = { t: 1798000000000 };
  const usuarios = [['NOMBRE', 'HASH', 'ACTIVO', 'CARGO', 'ROL'],
    [ANA, sha(sha('4826') + 'pimienta'), 'SI', 'Inspectora', 'INSPECTOR'], [JEFE, sha('7391'), 'SI', 'Jefe', 'ADMIN'], ['LUIS GIL', '', 'SI', 'x', 'INSPECTOR']];
  props = Object.assign({ PIN_PEPPER: 'pimienta' }, props);
  const cache = new Map(), logs = []; let lecturas = 0;
  const hoja = v => ({
    getLastRow: () => v.length, getLastColumn: () => Math.max(...v.map(r => r.length)),
    getDataRange() { return this.getRange(1, 1, v.length, this.getLastColumn()); },
    getRange(r, c, nr = 1, nc = 1) {
      const leer = () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (v[r - 1 + i] || [])[c - 1 + j] ?? ''));
      return { getValues: () => { lecturas++; return leer(); }, getValue: () => { lecturas++; return leer()[0][0]; }, setValue(x) { while (v[r - 1].length < c) v[r - 1].push(''); v[r - 1][c - 1] = x; } };
    },
    appendRow: f => { v.push(f); if (v !== usuarios) logs.push(f.join(' ')); },
  });
  const libro = { getSheetByName: n => n === 'USUARIOS' ? hoja(usuarios) : n === 'LOG_AUDITORIA' ? hoja([['USUARIO', 'ACCION', 'FECHA']]) : null };
  class Reloj extends Date { constructor(...a) { a.length ? super(...a) : super(reloj.t); } static now() { return reloj.t; } }
  const firmados = b => Array.from(b).map(x => x > 127 ? x - 256 : x);
  const ctx = vm.createContext({
    Date: Reloj, console: { log() {} }, Logger: { log() {} },
    SpreadsheetApp: { openById: () => libro },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, x) => { if (props._falla) throw new Error('sin propiedades'); props[k] = x; } }) },
    CacheService: { getScriptCache: () => ({ get: k => cache.get(k) ?? null, put: (k, x) => cache.set(k, x), remove: k => cache.delete(k) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: s => ({ s, setMimeType() { return this; } }) },
    Utilities: { DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, sleep() {}, getUuid: () => crypto.randomUUID(), formatDate: () => '29/12/2026 08:00',
      computeDigest: (a, t) => firmados(crypto.createHash('sha256').update(t, 'utf8').digest()),
      computeHmacSha256Signature: (t, s) => firmados(crypto.createHmac('sha256', s).update(t, 'utf8').digest()),
      base64EncodeWebSafe: b => Buffer.from(b.map(x => x & 255)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_') },
  });
  vm.runInContext(SRC, ctx);
  const post = d => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(d) } }).s);
  const m = {
    reloj, usuarios, props, cache, logs, ctx, post, lecturas: () => lecturas,
    get: p => JSON.parse(ctx.doGet({ parameter: p }).s),
    entra: (n, pin) => post({ accion: 'login', nombre: n, hash: sha(pin) }),
    usa: (n, cred, extra) => post(Object.assign({ accion: 'misPermisos', sesionUsuario: n, sesionHash: cred }, extra)),
  };
  return m;
}

test('entrar da una llave que sirve 24 h, no lleva el PIN y no se renueva sola', opts, () => {
  const m = montar(), r = m.entra(ANA, '4826');
  assert.match(r.llave, /^cu1\.\d{13}\.[A-Za-z0-9_-]{43}$/);
  assert.ok(!JSON.stringify(r).includes(sha('4826')) && !JSON.stringify(r).includes(m.usuarios[1][1]), 'ni el hash ni el guardado');
  assert.equal(m.usa(ANA, r.llave).ok, true);
  assert.equal(m.usa(ANA.toLowerCase(), r.llave).ok, true);
  m.reloj.t += 24 * H - 1000; assert.equal(m.usa(ANA, r.llave).ok, true);
  assert.equal(m.post({ accion: 'login', nombre: ANA, hash: r.llave }).ok, false, 'con una llave no se entra');
  m.reloj.t += 2000;
  const v = m.usa(ANA, r.llave);
  assert.deepEqual([v.ok, v.sesionVencida], [false, true]); assert.match(v.error, /^No autorizado: sesión/);
});

test('una llave de otro, alargada o con la firma cambiada no vale, y no bloquea a la persona', opts, () => {
  const m = montar(), { llave } = m.entra(ANA, '4826');
  const [a, v, f] = llave.split('.');
  assert.equal(m.usa(JEFE, llave).ok, false);
  m.usuarios[2][1] = m.usuarios[1][1]; assert.equal(m.usa(JEFE, llave).ok, false, 'tampoco si los dos tienen el mismo PIN');
  assert.equal(m.usa(ANA, [a, Number(v) + 5 * H, f].join('.')).ok, false);
  for (let i = 0; i < 20; i++) assert.equal(m.usa(ANA, [a, v, String(i).padStart(2, '0') + f.slice(2)].join('.')).sesionVencida, true);
  assert.equal(m.usa(ANA, llave).ok, true);
  assert.equal(m.entra(ANA, '4826').ok, true, 'no cuentan como intentos de PIN');
});

test('el bloqueo por PIN de otro no frena a quien ya tiene llave', opts, () => {
  const m = montar(), { llave } = m.entra(ANA, '4826');
  m.cache.clear();
  for (let i = 0; i < 6; i++) m.entra(ANA, '000' + i);
  assert.equal(m.entra(ANA, '4826').bloqueado, true); assert.equal(m.usa(ANA, llave).ok, true);
});

test('cerrar sesiones: solo el administrador; saca los equipos y el PIN sigue', opts, () => {
  const m = montar(), ana = m.entra(ANA, '4826').llave, ana2 = m.entra(ANA, '4826').llave, jefe = m.entra(JEFE, '7391').llave;
  const p = { accion: 'cerrarSesiones', fila: 2, nombreConocido: ANA };
  assert.equal(m.usa(ANA, ana, p).ok, false); assert.equal(m.usa(ANA, ana).ok, true);
  assert.equal(m.usa(JEFE, jefe, { ...p, nombreConocido: 'OTRA' }).ok, false, 'la fila cambió');
  assert.equal(m.usa(JEFE, jefe, p).ok, true);
  assert.equal(m.usa(ANA, ana).sesionVencida, true); assert.equal(m.usa(ANA, ana2).ok, false);
  assert.match(m.usa(ANA, sha('4826')).error, /actualiza la app/, 'la forma vieja no se puede cerrar: deja de valer');
  assert.equal(m.usa(JEFE, jefe).ok, true); assert.equal(m.usa(JEFE, sha('7391')).ok, true, 'los demás siguen igual');
  assert.equal(m.usa(ANA, m.entra(ANA, '4826').llave).ok, true);
  assert.ok(m.logs.some(l => /Sesiones cerradas de: ANA RUIZ/.test(l)));
});

test('desactivar saca a la persona y al reactivarla la llave vieja no revive', opts, () => {
  const m = montar(), ana = m.entra(ANA, '4826').llave, jefe = m.entra(JEFE, '7391').llave;
  const estado = e => m.usa(JEFE, jefe, { accion: 'toggleActivo', fila: 2, estado: e }).ok;
  assert.ok(estado('NO')); assert.equal(m.usa(ANA, ana).ok, false);
  assert.ok(estado('SI')); assert.equal(m.usa(ANA, ana).ok, false); assert.equal(m.usa(ANA, m.entra(ANA, '4826').llave).ok, true);
});

test('cambiar el PIN: pide el actual, cierra los otros equipos y entrega llave nueva sin guardarla', opts, () => {
  const m = montar(), una = m.entra(ANA, '4826').llave; m.reloj.t += 1; const otra = m.entra(ANA, '4826').llave;
  const c = (actual, nuevo, id) => m.usa(ANA, una, { accion: 'cambiarMiPin', hashActual: sha(actual), hashNuevo: sha(nuevo), requestId: id });
  assert.match(c('1111', '5062', 'a').error, /actual no es correcto/);
  assert.match(c('4826', '4826', 'b').error, /distinto/); assert.match(c('4826', '1234', 'c').error, /fácil/);
  const r = c('4826', '5062', 'd');
  assert.equal(r.ok, true); assert.equal(m.usa(ANA, r.llave).ok, true);
  assert.equal(m.usa(ANA, una).ok, false); assert.equal(m.usa(ANA, otra).ok, false);
  assert.ok(![...m.cache.values()].some(x => String(x).includes(r.llave)));
  assert.equal(m.entra(ANA, '5062').ok, true); assert.equal(m.entra(ANA, '4826').ok, false);
});

test('con una llave ajena no se adivina el PIN: probar el actual cuenta y bloquea', opts, () => {
  const m = montar(), { llave } = m.entra(ANA, '4826');
  const c = pin => m.usa(ANA, llave, { accion: 'cambiarMiPin', hashActual: sha(pin), hashNuevo: sha('5062') });
  for (let i = 0; i < 5; i++) assert.match(c('900' + i).error, /no es correcto/);
  assert.equal(c('4826').bloqueado, true, 'bloqueado aunque acierte');
  assert.equal(m.usa(ANA, llave).ok, true, 'su trabajo sigue');
});

test('PIN temporal: la llave solo deja elegir el propio y vence con él', opts, () => {
  const m = montar(), jefe = m.entra(JEFE, '7391').llave, ana = m.entra(ANA, '4826').llave;
  const { pin } = m.usa(JEFE, jefe, { accion: 'generarPinTemporal', fila: 2, nombreConocido: ANA });
  assert.equal(m.usa(ANA, ana).ok, false, 'el PIN de antes ya no abre nada');
  m.reloj.t += 71 * H;
  const t = m.entra(ANA, pin); assert.equal(t.debeCambiarPin, true);
  const r = m.usa(ANA, t.llave); assert.deepEqual([r.debeCambiarPin, r.sesionVencida], [true, undefined]);
  const n = m.usa(ANA, t.llave, { accion: 'cambiarMiPin', hashNuevo: sha('5062') });
  assert.equal(n.ok, true); assert.equal(m.usa(ANA, n.llave).ok, true);
  const m2 = montar(), j2 = m2.entra(JEFE, '7391').llave;
  const p2 = m2.usa(JEFE, j2, { accion: 'generarPinTemporal', fila: 2, nombreConocido: ANA }).pin;
  m2.reloj.t += 71 * H; const t2 = m2.entra(ANA, p2).llave; m2.reloj.t += 2 * H;
  assert.equal(m2.usa(ANA, t2, { accion: 'cambiarMiPin', hashNuevo: sha('5062') }).sesionVencida, true);
});

test('la forma vieja sigue mientras no se exija la llave, y queda anotado quién la usa', opts, () => {
  const m = montar();
  assert.equal(m.usa(ANA, sha('4826')).ok, true);
  assert.match(m.ctx.verSesionesViejas(), /ANA RUIZ/); assert.ok(!m.props.SESION_FORMA_VIEJA.includes(sha('4826')));
  const { llave } = m.entra(ANA, '4826');
  m.props.SESION_SOLO_LLAVE = 'SI';
  const r = m.usa(ANA, sha('4826')); assert.equal(r.sesionVencida, true); assert.match(r.error, /actualiza la app/);
  assert.equal(m.usa(ANA, llave).ok, true); assert.equal(m.entra(ANA, '4826').ok, true);
  delete m.props.SESION_SOLO_LLAVE; assert.equal(m.usa(ANA, sha('4826')).ok, true, 'se puede volver atrás');
});

test('si no se puede firmar, se entra con la forma vieja; borrar el secreto cierra las sesiones de todos', opts, () => {
  const m = montar({ _falla: true }), r = m.entra(ANA, '4826');
  assert.deepEqual([r.ok, r.llave], [true, '']); assert.equal(m.usa(ANA, sha('4826')).ok, true);
  m.props.SESION_SOLO_LLAVE = 'SI'; assert.match(m.entra(ANA, '4826').error, /Inténtalo otra vez/, 'entrar para que todo falle no sirve');
  const n = montar(), { llave } = n.entra(ANA, '4826'); delete n.props.SESION_SECRETO;
  assert.equal(n.usa(ANA, llave).ok, false); assert.equal(n.usa(ANA, n.entra(ANA, '4826').llave).ok, true); assert.equal(n.usa(ANA, llave).ok, false);
});

test('por la dirección no se atiende nada con sesión; la llave no cuesta otra lectura de la hoja', opts, () => {
  const m = montar(), { llave } = m.entra(ANA, '4826');
  assert.equal(m.get({ accion: 'misPermisos', sesionUsuario: ANA, sesionHash: llave }).sesionVencida, true);
  assert.equal(m.get({ accion: 'listarInspectoresActivos' }).ok, true);
  const costo = f => { const a = m.lecturas(); f(); return m.lecturas() - a; };
  assert.equal(costo(() => m.usa(ANA, llave)), costo(() => m.usa(ANA, sha('4826')))); assert.equal(costo(() => m.entra(ANA, '4826')), 1);
  assert.equal(m.usa('LUIS GIL', 'cu1.' + (m.reloj.t + H) + '.' + 'A'.repeat(43)).ok, false, 'sin PIN guardado no hay llave');
});
