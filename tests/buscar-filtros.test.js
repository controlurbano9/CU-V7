// ═══════════════════════════════════════════════════════════════
// tests/buscar-filtros.test.js — contrato de la pantalla Buscar (E5c1).
//
// La lógica de filtrado/orden vive en utils.js y se prueba en
// buscar-e5.test.js; aquí se vigila lo que se rompe en silencio en
// buscar.jsx:
//   · _claveGrupoBQ: solo un radicado con número agrupa; las filas V2
//     van sueltas (fase 0: «OPERATIVO · 20 visitas» agrupaba casos
//     distintos y «+ Nueva visita» clonaba una cualquiera).
//   · Cada chip parte del universo sin filtrar por estado y simula el toque
//     para contar los casos que quedarían, incluso al desmarcar.
//   · Enlaces y vistas aplican los permisos de la sesión actual.
//   · La gestión del admin no ofrece «+ Nueva visita» sobre un caso sin
//     radicado real.
//
// Ejecutar: node --test tests/
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const raizDir = path.join(__dirname, '..');
const srcBuscar = fs.readFileSync(path.join(raizDir, 'buscar.jsx'), 'utf8');

// _claveGrupoBQ es pura: recibe un caso preparado y devuelve la clave.
const mClave = /function _claveGrupoBQ\(c\) \{[\s\S]*?\n\}/.exec(srcBuscar);
assert.ok(mClave, 'no se encontró _claveGrupoBQ en buscar.jsx');
const ctx = vm.createContext({ String: String });
vm.runInContext(mClave[0], ctx);
const claveGrupo = vm.runInContext('_claveGrupoBQ', ctx);

// Un caso mínimo con lo que _claveGrupoBQ lee: tipo, id y nRad
// (el radicado normalizado en mayúsculas, como lo deja prepararCasoBuscar).
const caso = (rad, tipo, id) => ({
  rad: rad, nRad: String(rad || '').toUpperCase(),
  tipo: tipo != null ? tipo : 'PQR', id: id || 1,
});

// ── Agrupación por caso ────────────────────────────────────────
test('claveGrupo: solo un radicado con número agrupa; cada fila V2 va sola', () => {
  assert.equal(claveGrupo(caso('20261092195')), '20261092195');
  // «Oficio-…» y «OFICIO-…» son el mismo caso (fila 1662 corregida a mano).
  assert.equal(claveGrupo(caso('Oficio-2026-09-239', 'OFICIO', 5)),
    claveGrupo(caso('OFICIO-2026-09-239', 'OFICIO', 9)));
  for (const rad of ['OPERATIVO', 'QUEJA VERBAL', 'OFICIO', 'Sin radicado', 'SIN RADICADO', '',
    '6.345120, -75.561304', 'LAT 6.34 LON -75.56']) {
    const c = caso(rad, 'V2', 7);
    assert.notEqual(claveGrupo(c), claveGrupo(caso(rad, 'V2', 9)),
      '«' + rad + '» sin radicado real no puede agrupar filas distintas');
    assert.ok(String(claveGrupo(c)).indexOf('v2:') === 0, '«' + rad + '» debe llevar clave V2 propia');
  }
});

// La base para simular el toque deja pasar el historial del caso.
test('conteosEstado se calcula sobre el universo SIN la selección de estado', () => {
  const m = /const conteosEstado = useMemoB\(\(\) => \{[\s\S]*?\n  \}, \[universo, S\]\);/.exec(srcBuscar);
  assert.ok(m, 'no se encontró el useMemo de conteosEstado (deps [universo, S])');
  assert.ok(/filtrarBuscar\(universo, S, 'estado'\)/.test(m[0]),
    'conteosEstado debe partir de filtrarBuscar(universo, S, \'estado\'): el conteo de cada chip ignora la selección de estado');
});

test('la lista parte de filtrarBuscar con TODOS los grupos (sin excepciones)', () => {
  const m = /const lista = useMemoB\(\(\) => \{[\s\S]*?\n  \}, \[universo, S, orden\]\);/.exec(srcBuscar);
  assert.ok(m, 'no se encontró el useMemo de lista');
  assert.ok(/filtrarBuscar\(universo, S\)/.test(m[0]),
    'la lista visible sí debe aplicar la selección de estado');
  assert.ok(/ordenarCasosBuscar\(/.test(m[0]), 'la lista se ordena con ordenarCasosBuscar (utils.js)');
});

// ── Gestión del admin ───────────────────────────────────────────
// Vive en gestion-visita.jsx desde 2026-11-03 (la comparten Buscar y el modal
// «Ver datos» de Inicio).
test('la gestión no ofrece «+ Nueva visita» sobre un caso sin radicado real', () => {
  const srcGestion = fs.readFileSync(path.join(raizDir, 'gestion-visita.jsx'), 'utf8');
  const m = /const radicadoReal = [^;]*;/.exec(srcGestion);
  assert.ok(m, 'no se encontró radicadoReal en gestion-visita.jsx (GestionVisita)');
  assert.ok(/esRadicadoDeCaso\(/.test(m[0]),
    'puedeNueva debe descartar los casos sin radicado real con esRadicadoDeCaso');
});

// Las funciones puras de Buscar se ejecutan con almacenamiento y portapapeles
// en memoria, sin montar React. Se usa el catálogo real de columnas.
const U = require('../utils.js');
function searchContext() {
  const storage = new Map();
  const env = vm.createContext({
    ...U, location: { hash: '', href: 'https://ejemplo.test/' },
    localStorage: { getItem: k => storage.get(k) || null, setItem: (k, v) => storage.set(k, v) },
    sessionStorage: { getItem: () => JSON.stringify({ filtrosEstado: ['PENDIENTE'], filtrosVisitador: ['ANA'], orden: 'urg' }) },
    navigator: {}, history: { replaceState: (state, unused, hash) => {
      env.location.hash = hash;
      env.location.href = 'https://ejemplo.test/' + hash;
    } }
  });
  function block(start, end) {
    const from = srcBuscar.indexOf(start);
    const to = srcBuscar.indexOf(end, from);
    assert.ok(from >= 0 && to > from, start);
    return srcBuscar.slice(from, to);
  }
  vm.runInContext([
    block('const BQ_VISTAS_KEY', 'const BQ_LIMITE_INICIAL'),
    block('function _normBQ', 'function _interpretarFechaBQ'),
    block('function _nGruposBQ', 'function BuscarScreen'),
    block('function detailsBQ', 'function FilaBQ'),
    block('const BQ_EXP_COLS', 'const BQ_EXP_PRESETS'),
    'this.columns = BQ_EXP_COLS'
  ].join('\n'), env);
  return env;
}

function visit(id, rad, status, extra) {
  const c = U.prepararCasoBuscar({ _idx: id, RADICADO: rad, 'ESTADO VISITA': status, ...extra });
  c.clave = claveGrupo(c);
  return c;
}

test('cada estado cuenta los radicados de ese estado con los demás filtros, marcado o no', () => {
  const env = searchContext();
  const rows = [
    visit(1, '20261001111', 'INICIADA'), visit(2, '20261001111', 'COMPLETADA'),
    visit(3, '20261001111', 'COMPLETADA'), visit(4, '20261002222', 'PENDIENTE'),
    visit(5, '', 'COMPLETADO'), visit(6, '', 'COMPLETADO')
  ];
  const initial = U.filtrosBuscarVacios();
  const counts = env.stateCountsBQ(rows);
  assert.equal(counts.INICIADO, 1);
  assert.equal(counts.COMPLETADO, 3);
  assert.equal(counts.ASIGNADO, 0);
  for (const estados of [[], ['PENDIENTE'], ['INICIADO', 'COMPLETADO']]) {
    for (const q of ['', '20261001111', '2026100']) {
      const filters = { ...initial, estados, q };
      const result = env.stateCountsBQ(U.filtrarBuscar(rows, filters, 'estado'));
      for (const state of U.BUSCAR_ESTADOS) {
        const enEstado = U.filtrarBuscar(rows, { ...filters, estados: [] }).filter(c => c.estado === state);
        assert.equal(result[state], new Set(enEstado.map(c => c.clave)).size);
      }
    }
  }
});

test('un radicado exacto cuenta solo en su estado, aunque salga con cualquier filtro', () => {
  const env = searchContext();
  const rows = [visit(1, '20261001111', 'COMPLETADA'), visit(2, '20261002222', 'PENDIENTE')];
  const filters = { ...U.filtrosBuscarVacios(), q: '20261001111', estados: ['PENDIENTE'] };
  const counts = env.stateCountsBQ(U.filtrarBuscar(rows, filters, 'estado'));
  assert.deepEqual(U.BUSCAR_ESTADOS.filter(e => counts[e]), ['COMPLETADO']);
  assert.equal(counts.COMPLETADO, 1);
  assert.equal(U.filtrarBuscar(rows, filters).length, 1);   // la lista lo sigue mostrando
});

test('el enlace reemplaza preferencias, descarta filtros retirados y respeta permisos e identidad', () => {
  const env = searchContext();
  const admin = { usuario: 'Ana', rol: 'ADMIN' };
  assert.deepEqual([...env._initSBQ(admin).estados], ['PENDIENTE']);
  env.location.hash = '#f=' + encodeURIComponent(JSON.stringify({
    barrios: ['Los Sauces'], yo: 'OTRA', falta: ['rf'], listas: true, prio: ['Alta'], mias: true
  }));
  const filters = env._initSBQ(admin);
  assert.deepEqual([...filters.estados], []);
  assert.deepEqual([...filters.visitador], []);
  assert.deepEqual([...filters.barrios], ['Los Sauces']);
  assert.equal(filters.yo, 'ANA');
  assert.equal('falta' in filters, false);
  assert.equal(filters.listas, true);
  assert.equal(env._initSBQ({ ...admin, permisos: ['verTodo'] }).listas, false);
  const readOnly = env._initSBQ({ usuario: 'Otra', rol: 'RADICADOR' });
  assert.deepEqual([...readOnly.prio], []);
  assert.equal(readOnly.listas, false);
  assert.equal(readOnly.mias, false);
  env.location.hash = '#f=%7B%7D';
  assert.equal(env._initSBQ(admin).estados.length, 0);
  env.location.hash = '#f=%';
  assert.equal(env._initSBQ(admin).yo, 'ANA');
});

test('solo se confirma el enlace después del portapapeles y se informa el rechazo', async () => {
  const env = searchContext();
  const messages = [];
  const filters = { ...U.filtrosBuscarVacios(), yo: 'ANA', q: 'París' };
  let resolveWrite;
  env.navigator.clipboard = { writeText: () => new Promise(resolve => { resolveWrite = resolve; }) };
  const pending = env.copyLinkBQ(filters, message => messages.push(message));
  assert.deepEqual(messages, []);
  resolveWrite();
  await pending;
  assert.match(messages[0], /^Enlace copiado/);
  assert.deepEqual(JSON.parse(decodeURIComponent(env.location.hash.slice(3))), { q: 'París' });
  env.navigator.clipboard.writeText = () => Promise.reject(new Error('Sin acceso'));
  await env.copyLinkBQ(filters, message => messages.push(message));
  assert.match(messages[1], /^No se pudo copiar/);
});

test('Mías cuenta y aplica el mismo filtro para la sesión, incluidos acompañantes', () => {
  const env = searchContext();
  const rows = [
    visit(1, '20261001111', 'INICIADO', { 'VISITADOR(ES)': 'LUIS / ANA' }),
    visit(2, '20261002222', 'COMPLETADO', { 'VISITADOR(ES)': 'LUIS' })
  ];
  const view = env.prepareViewBQ({ s: { mias: true, yo: 'LUIS', listas: true, visitador: ['LUIS'] } },
    { usuario: 'Ana', rol: 'INSPECTOR' }, rows);
  assert.equal(view.count, 1);
  assert.equal(view.filters.yo, 'ANA');
  assert.equal(view.filters.visitador.length, 0);
  assert.deepEqual(U.filtrarBuscar(rows, view.filters), [rows[0]]);
});

test('las vistas son personales y al leerlas se retiran campos ajenos al rol', () => {
  const env = searchContext();
  const user = { usuario: 'Ana', rol: 'ADMIN' };
  const saved = [{ id: '1', n: 'Equipo', s: { prio: ['Alta'], visitador: ['ANA'], listas: true, falta: ['rf'] },
    t: { cols: ['rad', 'prio', 'atiende'] } }];
  env._guardarVistasPropiasBQ(user, saved);
  assert.equal(env._leerVistasPropiasBQ({ ...user, usuario: 'Luis' }).length, 0);
  const [view] = env._leerVistasPropiasBQ({ ...user, rol: 'INSPECTOR' });
  assert.equal(JSON.stringify(view.s), '{}');
  assert.deepEqual([...view.t.cols], ['rad']);
  assert.equal(env._leerVistasPropiasBQ(user)[0].s.listas, true);
});

test('las vistas antiguas sin autor no se atribuyen a otra cuenta y las identificadas respetan permisos', () => {
  const env = searchContext();
  const old = [
    { id: '1', n: 'Privada', s: { q: 'Nombre' } },
    { id: '2', n: 'Usuario', usuario: 'Ana', s: { prio: ['Alta'], falta: ['rf'], mias: true } }
  ];
  env.localStorage.setItem('cu_buscar_vistas_v1', JSON.stringify(old));
  const user = { usuario: 'Ana', rol: 'INSPECTOR' };
  const saved = env._leerVistasPropiasBQ(user);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].id, '2');
  assert.deepEqual({ ...saved[0].s }, { mias: true });
  assert.equal(env._leerVistasPropiasBQ({ ...user, usuario: 'Luis' }).length, 0);
});

test('tarjeta, ficha y tabla comparten lugar y distinguen radicado, expediente y acompañante', () => {
  const env = searchContext();
  const c = visit(1, '20261001111', 'INICIADO', {
    'VISITADOR(ES)': 'ANA DÍAZ PÉREZ / LUIS RÍOS TORO', EXPEDIENTE: '2345',
    'BARRIO/VEREDA': 'París', COMUNA: '2'
  });
  const cell = key => env.columns.find(col => col[1] === key)[3](c);
  const card = q => U.caseCardLines(c.f, env.cardOptionsBQ(c, q, [c.vis[1]], false, c.vis[1], true));
  assert.equal(card('1001111').reference, c.rad);
  assert.equal(card('2345').reference, 'Exp. 2345');
  assert.equal(card('').person, 'Luis R.');
  assert.equal(cell('exp'), '2345');
  assert.equal(cell('vis'), 'Ana Díaz Pérez / Luis Ríos Toro');
  assert.equal(env.detailsBQ(c).visitors.join(' / '), cell('vis'));
  assert.equal(env.detailsBQ(c).location.barrio, cell('barrio'));
  assert.equal(card('').place, cell('barrio') + ' · C' + cell('comuna'));
});
