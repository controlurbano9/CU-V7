const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { decidirBorrador, estadoGuardadoVisita } = require('../utils.js');

const ANTES = '2026-12-20T15:00:00.000Z', DESPUES = '2026-12-21T15:00:00.000Z';

test('un borrador con cambios sin guardar vuelve como pendiente', () => {
  assert.deepEqual(decidirBorrador({ _pendiente: true, _baseMod: ANTES }, { mod: ANTES, por: 'ANA', usuario: 'ANA' }), { accion: 'poner', pendiente: true });
  // Sin saber de cuándo es (visita nueva o borrador viejo) también se pone.
  assert.deepEqual(decidirBorrador({ _pendiente: true }, { mod: '' }), { accion: 'poner', pendiente: true });
  assert.deepEqual(decidirBorrador({}, { mod: DESPUES }), { accion: 'poner', pendiente: false });
});

test('si otra persona guardó después, se pregunta', () => {
  const p = { mod: DESPUES, por: 'MAURICIO', usuario: 'ANA' };
  assert.equal(decidirBorrador({ _pendiente: true, _baseMod: ANTES }, p).accion, 'preguntar');
  assert.equal(decidirBorrador({ _enCola: true, _baseMod: ANTES }, p).accion, 'preguntar');
});

test('lo mío que ya se envió no pregunta; lo ya guardado no tapa lo nuevo', () => {
  const mio = { mod: DESPUES, por: 'Álvaro', usuario: 'ALVARO' };
  assert.deepEqual(decidirBorrador({ _pendiente: true, _baseMod: ANTES }, mio), { accion: 'poner', pendiente: true });
  assert.equal(decidirBorrador({ _enCola: true, _baseMod: ANTES }, mio).accion, 'omitir');
  assert.equal(decidirBorrador({ _baseMod: ANTES }, { mod: DESPUES, por: 'OTRO', usuario: 'ANA' }).accion, 'omitir');
});

test('sin espacio para la copia, «Sin guardar» sale como error', () => {
  const cola = { ids: [], fallo: false };
  assert.equal(estadoGuardadoVisita({ cambios: true, sinCopia: true, cola }).clase, 'bgs-error');
  assert.equal(estadoGuardadoVisita({ cambios: true, cola }).clase, 'bgs-pendiente');
});

test('el service worker precarga lo que pide index.html, sin env.js', () => {
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  const f = new Function(/function _archivosDe[\s\S]*?\n}/.exec(sw)[0].replace(/\r/g, '') + '; return _archivosDe;')();
  const lista = f(fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'));
  for (const x of ['bundle.min.js', 'utils.js', 'api.js', 'styles.css', 'procesos-logica.js', 'offline-queue.js']) {
    assert.ok(lista.some(u => u.startsWith('./' + x + '?v=')), x);
  }
  assert.ok(!lista.some(u => /env\.js/.test(u)));
});
