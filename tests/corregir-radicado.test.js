'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { transformSync } = require('esbuild');
const ui = require('../utils.js');

const backend = process.env.CU_UNIFICADO || path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const opts = { skip: !fs.existsSync(backend) && 'Sin copia del backend' };
const number = '20261122334', other = '2026-001234';
const address = 'CL 50 # 32-10 AP 2', second = 'CL 50 # 32-10 AP 3';
const visit = { RADICADO: number, 'ESTADO VISITA': 'PENDIENTE', 'DIRECCION INFRACCION': address,
  'FECHA RADICADO': '02/01/2025', 'BARRIO/VEREDA': 'Centro', COMUNA: '4', _idx: 2 };

test('La gestión revisa el caso completo y excluye textos compartidos, oficios e inspecciones', () => {
  for (const state of ['PENDIENTE', 'PQR PENDIENTE', 'ASIGNADA', 'PROGRAMADA', 'ASIGNADO']) {
    assert.equal(ui.canCorrectCase({ ...visit, 'ESTADO VISITA': state }), true);
  }
  for (const state of ['INICIADO', 'INICIADA', 'COMPLETADA', 'COMPLETADO', 'CERRADO', '']) {
    assert.equal(ui.canCorrectCase(visit, [{ ...visit, RADICADO: '2026 1122334', 'ESTADO VISITA': state }]), false);
  }
  for (const key of ['OPERATIVO', 'QUEJA VERBAL', 'oficio-2026-09-121', '']) {
    assert.equal(ui.canCorrectCase({ ...visit, RADICADO: key }), false);
  }
  assert.equal(ui.canCorrectCase(visit, [{ ...visit, DILIGENCIA: 'Inspección al lugar' }]), false);
  assert.equal(ui.canCorrectCase(visit, [{ ...visit, 'ESTADO VISITA': 'CANCELADO', DILIGENCIA: 'Inspección al lugar' }]), true);
});

test('La corrección omite el denunciante recortado y admite borrar únicamente la referencia', () => {
  const original = ui.correctionFields({ ...visit, REFERENCIA_DIRECCION: 'Portón' });
  assert.equal(original.fechaRadicado, '2025-01-02');
  assert.deepEqual(ui.correctionChanges(original, { ...original, direccion: 'calle 50 32 10 ap 2', referencia: '' }), { referencia: '' });
  assert.deepEqual(ui.correctionChanges(original, { ...original, fechaRadicado: '2025-01-03' }), { fechaRadicado: '03/01/2025' });
  assert.deepEqual(ui.correctionChanges(original, { ...original, direccion: 'calle 50 32 14', barrio: 'Zamora', comuna: '11' }),
    { direccion: 'CL 50 # 32-14', barrio: 'Zamora', comuna: '11' });
});

function sheet(values) {
  const writes = [], formats = [];
  return {
    values, writes, formats,
    getLastRow: () => values.length, getLastColumn: () => values[0].length,
    getDataRange: () => ({ getValues: () => values.map(row => row.slice()) }),
    getRange(r, c, height = 1, width = 1) {
      return {
        getValues: () => values.slice(r - 1, r - 1 + height).map(row => row.slice(c - 1, c - 1 + width)),
        getValue: () => values[r - 1][c - 1],
        setNumberFormat(format) { formats.push([r, c, format]); return this; },
        setValue(value) { writes.push([r, c]); values[r - 1][c - 1] = value; return this; },
      };
    },
    appendRow: row => values.push(row),
    get: (r, col) => values[r - 1][values[0].indexOf(col)],
    put: (r, col, value) => { values[r - 1][values[0].indexOf(col)] = value; },
  };
}

// doPost real, con dos libros de Sheets simulados y sesión inyectada.
function setup() {
  const headers = ['ATENCION PQR', 'COMUNA', 'ESTADO VISITA', 'RADICADO', 'DIRECCION INFRACCION',
    'BARRIO/VEREDA', 'FECHA RADICADO', 'REFERENCIA_DIRECCION', 'DENUNCIANTE/REMITENTE',
    'LATITUD', 'LONGITUD', 'MAPA', 'UBICACION_CONFIRMADA', 'LINK_PDF_RADICADO',
    'ULTIMA_MODIFICACION', 'ULTIMA_MODIFICACION_POR', 'DILIGENCIA', 'RADICADOS REITERADOS', 'ID_VISITA', 'FECHA CITACION'];
  const row = (id, dir, state = 'PENDIENTE', key = number) => ['Fórmula', '4', state, key, dir,
    'Centro', '02/01/2025', 'Portón', 'Dato privado', 6.3, -75.5, 'mapa', 'SI', 'pdf', '', '', '', '', id, ''];
  const bd = sheet([headers, row('a', address), row('b', 'calle 50 32 10 ap 2', 'ASIGNADO'), row('c', second),
    row('d', address, 'ANULADO'), row('e', address, 'REITERADO'), row('f', address, 'CANCELADO'),
    row('g', address, 'PENDIENTE', '20261100001')]);
  const pins = sheet([['RADICADO', 'FECHA', 'DIRECCION', 'BARRIO', 'COMUNA', 'LAT', 'LNG', 'DESCRIPCION'],
    ...[address, second].map(dir => [number, '02/01/2025', dir, 'Centro', '4', 6.3, -75.5, number + ' — ' + dir + ' — Centro'])]);
  const log = sheet([['FECHA', 'USUARIO', 'ACCION']]);
  const visits = { 'BD VISITAS': bd, PINES_MYMAPS: pins, LOG_AUDITORIA: log };
  const remote = { AUDIENCIAS: sheet([['ID_VISITA', 'RADICADO']]), PROCESOS: sheet([['RADICADO', 'ID_VISITA']]) };
  const cache = new Map(), lock = { busy: false, releases: 0, tryLock() { return !this.busy; }, releaseLock() { this.releases++; } };
  const ctx = vm.createContext({
    SpreadsheetApp: { openById: id => ({ getSheetByName: name => (id === 'remote' ? remote : visits)[name] || null }), flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: name => ({ PROCESOS_SHEET_ID: 'remote', AUDIENCIAS_EN_PROCESOS: 'SI' })[name] }) },
    CacheService: { getScriptCache: () => ({ get: k => cache.get(k), put: (k, v) => cache.set(k, v), remove: k => cache.delete(k) }) },
    LockService: { getScriptLock: () => lock },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ setMimeType: () => JSON.parse(text) }) },
    // computeDigest: la sesión que entra bien deja una marca en caché ([SEC:LoginPin], 2026-12-24).
    Utilities: { formatDate: d => d.toISOString(), DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (_a, t) => Array.from(crypto.createHash('sha256').update(t, 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)) },
    Logger: { log() {} },
  });
  vm.runInContext(fs.readFileSync(backend, 'utf8'), ctx);
  const user = { nombre: 'ANA', rol: 'SUPERVISOR' };
  ctx.buscarUsuarioActivo = () => user;
  const post = (changes, extra = {}) => ctx.doPost({ postData: { contents: JSON.stringify({
    accion: 'corregirRadicado', fila: 2, radicadoConocido: number, sesionUsuario: user.nombre, cambios: changes, ...extra,
  }) } });
  return { bd, pins, log, remote, lock, user, post };
}

test('El permiso radicar se puede dar o retirar y el radicador pasa el router', opts, () => {
  const { post, user, bd } = setup();
  user.rol = 'INSPECTOR';
  assert.match(post({ referencia: 'Otro' }).error, /Sin permiso/);
  user.permisosExtra = 'radicar';
  assert.equal(post({ referencia: 'Otro' }).ok, true);
  user.rol = 'RADICADOR';
  user.permisosExtra = '';
  assert.equal(post({ referencia: 'Casa' }).ok, true);
  user.permisosQuitados = 'radicar';
  assert.match(post({ referencia: 'Sin acceso' }).error, /Sin permiso/);
  assert.equal(bd.get(2, 'REFERENCIA_DIRECCION'), 'Casa');
});

test('Cambios del caso, cambios por dirección, PDF, pines, auditoría y reintento por requestId', opts, () => {
  const { post, bd, pins, log, lock } = setup();
  const changes = { radicado: other, fechaRadicado: '4/2/2025', denunciante: 'luisa perez',
    direccion: 'calle 50 32 15', referencia: '', barrio: 'Zamora', comuna: '11' };
  const version = { requestId: 'cambio-1', ultimaModConocida: '', idVisita: 'a', direccionConocida: address };
  const result = post(changes, version);
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(result.filas, [2, 3, 4]);
  for (const r of result.filas) {
    assert.equal(bd.get(r, 'RADICADO'), other);
    assert.equal(bd.get(r, 'FECHA RADICADO'), '04/02/2025');
    assert.ok(bd.formats.some(([i, j, fmt]) => i === r && bd.values[0][j - 1] === 'FECHA RADICADO' && fmt === '@'));
    assert.equal(bd.get(r, 'DENUNCIANTE/REMITENTE'), 'Luisa Perez');
    assert.equal(bd.get(r, 'LINK_PDF_RADICADO'), '');
    assert.equal(bd.get(r, 'ULTIMA_MODIFICACION_POR'), 'ANA');
    assert.ok(bd.get(r, 'ULTIMA_MODIFICACION'));
    if (r === 4) continue;
    assert.equal(bd.get(r, 'DIRECCION INFRACCION'), 'CL 50 # 32-15');
    assert.equal(bd.get(r, 'BARRIO/VEREDA'), 'Zamora');
    assert.equal(bd.get(r, 'COMUNA'), '11');
    for (const col of ['LATITUD', 'LONGITUD', 'MAPA', 'UBICACION_CONFIRMADA', 'REFERENCIA_DIRECCION']) assert.equal(bd.get(r, col), '');
  }
  assert.equal(bd.get(3, 'ESTADO VISITA'), 'ASIGNADO');
  assert.equal(bd.get(4, 'DIRECCION INFRACCION'), second);
  assert.equal(bd.get(4, 'LATITUD'), 6.3);
  assert.equal(bd.get(4, 'REFERENCIA_DIRECCION'), 'Portón');
  assert.equal(bd.get(4, 'COMUNA'), '4');
  assert.ok(bd.writes.every(([r, c]) => c > 1 && r <= 4));
  assert.deepEqual(pins.values[1], [other, '04/02/2025', 'CL 50 # 32-15', 'Zamora', '11', '', '', other + ' — CL 50 # 32-15 — Zamora']);
  assert.equal(pins.get(3, 'RADICADO'), other);
  assert.equal(pins.get(3, 'LAT'), 6.3);
  assert.equal(log.values.length, 2);
  assert.match(log.get(2, 'ACCION'), /DENUNCIANTE/);
  assert.doesNotMatch(log.get(2, 'ACCION'), /luisa|privado/i);
  const count = bd.writes.length;
  assert.deepEqual(post(changes, version), { ...result, deduplicado: true });
  assert.equal(lock.releases, 1);
  assert.equal(bd.writes.length, count);
  assert.equal(log.values.length, 2);
});

test('Edición parcial, sin tocar el denunciante oculto, el punto ni la columna A', opts, () => {
  const { post, bd, log, pins } = setup();
  assert.equal(post({ referencia: 'Portón' }).sinCambios, true);
  assert.equal(log.values.length, 1);
  assert.equal(post({ referencia: '=nueva   referencia' }).ok, true);
  assert.equal(bd.get(2, 'REFERENCIA_DIRECCION'), "'=nueva referencia");
  assert.equal(bd.writes.length, 6);
  assert.equal(pins.writes.length, 0);
  assert.equal(bd.get(2, 'DENUNCIANTE/REMITENTE'), 'Dato privado');
  assert.equal(bd.get(2, 'UBICACION_CONFIRMADA'), 'SI');
  assert.equal(post({ denunciante: '  ' }).ok, false);
  assert.equal(post({ referencia: '' }, { ultimaModConocida: '' }).conflicto, true);
});

test('El predio nuevo en la misma zona conserva el barrio y la comuna sin reenviarlos ni reescribirlos', opts, () => {
  const { post, bd } = setup();
  const initial = ui.correctionFields(visit);
  const changes = ui.correctionChanges(initial, { ...initial, direccion: 'calle 50 32 14' });
  assert.deepEqual(changes, { direccion: 'CL 50 # 32-14' });
  assert.equal(post(changes, { ubicacionRevisada: true }).ok, true);
  assert.equal(bd.get(2, 'LATITUD'), '');
  assert.equal(bd.get(2, 'DIRECCION INFRACCION'), changes.direccion);
  assert.ok(bd.writes.every(([, col]) => !['COMUNA', 'BARRIO/VEREDA'].includes(bd.values[0][col - 1])));
});

test('Si falta la columna de referencia se crea al final, una sola vez', opts, () => {
  const { post, bd } = setup();
  bd.values[0][7] = 'OTRA COLUMNA';
  const size = bd.values[0].length;
  assert.equal(post({ referencia: 'Esquina' }).ok, true);
  assert.equal(bd.values[0].length, size + 1);
  assert.equal(bd.get(3, 'REFERENCIA_DIRECCION'), 'Esquina');
  assert.equal(bd.get(2, 'OTRA COLUMNA'), 'Portón');
});

test('En hojas antiguas la vereda recibe zona rural y se crean los sellos de modificación', opts, () => {
  const { post, bd } = setup();
  bd.values[0][14] = 'OTRO';
  bd.values[0][15] = 'OTRO MÁS';
  assert.equal(post({ barrio: 'Vda. Granizal' }).ok, true);
  assert.equal(bd.get(3, 'COMUNA'), 'Vereda');
  assert.equal(bd.get(3, 'ULTIMA_MODIFICACION_POR'), 'ANA');
  assert.ok(bd.get(3, 'ULTIMA_MODIFICACION'));
  assert.equal(bd.get(4, 'ULTIMA_MODIFICACION'), undefined);
});

test('Rechaza datos inválidos y campos no editables antes de escribir', opts, () => {
  const { post, bd } = setup();
  for (const changes of [{}, { radicado: '123' }, { fechaRadicado: '31/02/2025' }, { fechaRadicado: '01/01/2999' },
    { direccion: 'CR 51 20 30' }, { barrio: '' }, { comuna: '99' }, { estado: 'INICIADO' }, { referencia: ['texto'] }]) {
    assert.equal(post(changes).ok, false, JSON.stringify(changes));
  }
  assert.equal(bd.writes.length, 0);
});

test('El lock y los conflictos de identidad o de versión impiden corregir una fila distinta', opts, () => {
  const { post, bd, lock } = setup();
  const change = { referencia: 'Piso 3' };
  lock.busy = true;
  assert.match(post(change).error, /ocupado/);
  lock.busy = false;
  assert.equal(post(change, { idVisita: 'b' }).filaMovida, true);
  assert.equal(post(change, { fila: 8 }).filaMovida, true);
  assert.equal(post(change, { direccionConocida: second }).conflicto, true);
  assert.equal(post(change, { ultimaModConocida: 'vieja' }).conflicto, true);
  assert.equal(bd.writes.length, 0);
});

test('Estado e inspección se revisan en todas las direcciones y se omiten filas inactivas', opts, () => {
  const { post, bd } = setup();
  for (const state of ['INICIADO', 'COMPLETADO', 'COMPLETADA', 'CERRADO', '']) {
    bd.put(4, 'ESTADO VISITA', state);
    assert.equal(post({ referencia: 'Otra' }).ok, false);
  }
  bd.put(4, 'ESTADO VISITA', 'PROGRAMADA');
  bd.put(4, 'DILIGENCIA', 'Inspección al lugar');
  assert.match(post({ referencia: 'Otra' }).error, /inspección/);
  bd.put(4, 'ESTADO VISITA', 'CANCELADO');
  assert.equal(post({ referencia: 'Otra' }, { fila: 4 }).ok, false);
  for (const key of ['OFICIO-2026-09-012', 'QUEJA VERBAL', 'OPERATIVO']) {
    bd.put(2, 'RADICADO', key);
    assert.equal(post({ referencia: 'Otra' }, { radicadoConocido: key }).ok, false);
  }
  assert.equal(bd.writes.length, 0);
});

test('Bloquea colisiones incluso con una fila anulada y protege los vínculos de reiteración', opts, () => {
  const { post, bd } = setup();
  bd.put(8, 'ESTADO VISITA', 'ANULADO');
  assert.equal(post({ radicado: '2026 1100001' }).duplicado, true);
  bd.put(8, 'RADICADOS REITERADOS', '20261111111, ' + other);
  assert.equal(post({ radicado: other }).reiterado, true);
  bd.put(8, 'RADICADOS REITERADOS', number);
  assert.equal(post({ radicado: other }).reiterado, true);
  bd.put(8, 'RADICADOS REITERADOS', '');
  bd.put(3, 'RADICADOS REITERADOS', '20261111111');
  assert.equal(post({ radicado: other }).reiterado, true);
  assert.equal(bd.writes.length, 0);
  assert.equal(post({ denunciante: 'Luisa' }).ok, true);
});

test('Citas y procesos se comprueban en el otro libro por número e ID antes de renumerar', opts, () => {
  const { post, bd, remote } = setup();
  const change = { radicado: other, denunciante: 'Luisa' };
  bd.put(4, 'FECHA CITACION', '19/12/2026');
  assert.match(post(change).error, /cita/);
  bd.put(4, 'FECHA CITACION', '');
  for (const value of [['c', ''], ['', number], ['', other]]) {
    remote.AUDIENCIAS.values[1] = value;
    assert.match(post(change).error, /cita/);
  }
  remote.AUDIENCIAS.values.pop();
  for (const value of [[number, ''], ['', 'b'], [other, '']]) {
    remote.PROCESOS.values[1] = value;
    assert.match(post(change).error, /proceso/);
  }
  assert.equal(bd.writes.length, 0);
  assert.equal(post({ denunciante: 'Luisa' }).ok, true);
});

// Banco sin navegador. Monta el JSX de la barra y el panel con los permisos
// de la sesión, el umbral real de Buscar y la API sobre un transporte falso.
test('Con cita o proceso no se cambia la placa, pero sí la unidad y la referencia', opts, () => {
  const { post, bd, remote } = setup();
  remote.AUDIENCIAS.values[1] = ['', number];
  const move = { direccion: 'CL 50 # 32-15', barrio: 'Zamora', comuna: '11' };
  assert.match(post(move).error, /cita.*placa/);
  assert.equal(bd.writes.length, 0);
  assert.equal(post({ direccion: 'CL 50 # 32-10 AP 5' }, { ubicacionRevisada: true }).ok, true);
  assert.equal(post({ referencia: 'Esquina' }).ok, true);
  remote.AUDIENCIAS.values.pop();
  remote.PROCESOS.values[1] = [number, ''];
  assert.match(post(move).error, /proceso.*placa/);
});

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const search = read('buscar.jsx');
const viewCode = transformSync([
  search.match(/const BQ_ANCHO_PANEL = [^;]+;/)[0],
  search.match(/function useMinAnchoBQ[\s\S]*?\n\}/)[0],
  search.match(/const gestionDe = [\s\S]*?\n  \);/)[0],
  search.match(/async function lookupRegistrationPlace[\s\S]*?\n\}/)[0],
  read('gestion-visita.jsx'),
  read('api.js').match(/async function corregirRadicado\([\s\S]*?\n\}/)[0],
].join('\n'), { loader: 'jsx' }).code;

function mount(width, role) {
  const user = { rol: role }, state = [], messages = [];
  let i = 0, effect, timer;
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children: children.flat() }),
    useMemo: fn => fn(), useContext: () => null, useEffect: fn => { effect = fn; },
    useState(init) {
      const k = i++;
      if (!(k in state)) state[k] = typeof init === 'function' ? init() : init;
      return [state[k], value => { state[k] = typeof value === 'function' ? value(state[k]) : value; }];
    },
  };
  const actions = {
    datos: [visit], setAsignandoFila: value => { actions.asignandoFila = value; },
    correct: (row, changes) => ctx.corregirRadicado(row, changes),
  };
  const ctx = vm.createContext({
    useSitio: (k, i) => React.useState(typeof i === 'function' ? i() : i), useSitioRef: (k, i) => ({ current: i }), useCapa: (a, cerrar) => ({ cerrar }), AppNav: { volver() {} },
    ...ui, React, SlotGestionFV: null, Icon: {}, window: { matchMedia: query => ({ matches: width >= Number(query.match(/\d+/)[0]) }) },
    SESSION_V6: { leer: () => user }, usuario: user, puede: key => ui.puede(key, user),
    canRegister: ui.puede('radicar', user), canAssign: false, canComplete: false,
    useStateB: React.useState, useEffectB: React.useEffect,
    inspectores: [], gestionAdmin: actions, onNuevaVisita: null,
    _isoBQ: () => '2026-12-23', barriosAlfabetico: () => [], BARRIOS_POR_COMUNA: [],
    setTimeout: fn => { timer = fn; }, clearTimeout() {},
    _cargarIdxBarriosBQ: async () => ({}), _LISTA_BARRIOS: ['Zamora'], _ALIAS_BARRIO_POT: {},
    ubicarDireccionRegistro: async dir => dir === 'CR 30 # 10-20' ? { puntoBarrio: [6.3, -75.5] } : null,
    barrioPotPorPunto: () => ({ n: 'Zamora', c: '11' }),
    gasPost: async body => { messages.push(body); return { ok: true }; }, invalidarCache() {},
    rep: { f: visit, todas: [{ f: visit }] },
  });
  vm.runInContext(viewCode, ctx);
  const wide = vm.runInContext('useMinAnchoBQ(BQ_ANCHO_PANEL)', ctx);
  const render = () => {
    i = 1;
    const element = vm.runInContext('gestionDe(rep)', ctx);
    const tree = [];
    function walk(node) {
      if (!node?.type) return;
      if (node.type === ctx.CorrectionPanel) return walk(node.type(node.props));
      tree.push(node);
      node.children.forEach(walk);
    }
    if (element) walk(element.type(element.props));
    return tree;
  };
  return { wide, render, messages, runEffect: () => effect(), lookup: () => timer() };
}

test('Al cambiar de dirección se espera a catastro, se ignora la consulta anterior y se recalculan barrio y comuna', async () => {
  const view = mount(375, 'RADICADOR');
  view.render().find(n => n.type === 'button').props.onClick({ currentTarget: { closest: () => null } });
  const change = (from, to) => view.render().find(n => n.props.value === from).props.onChange({ target: { value: to } });
  change(address, 'Finca sin placa');
  const pending = view.render();
  assert.ok(pending.find(n => n.props.type === 'submit').props.disabled);
  const cancel = view.runEffect();
  const old = view.lookup();
  change('Finca sin placa', 'carrera 30 10 20');
  cancel();
  view.render();
  view.runEffect();
  await view.lookup();
  await old;
  const ready = view.render();
  assert.deepEqual(ready.filter(n => n.type === 'select').map(n => n.props.value), ['Zamora', '11']);
  await ready.find(n => n.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.deepEqual({ ...view.messages[0].cambios }, { direccion: 'CR 30 # 10-20', barrio: 'Zamora', comuna: '11' });
});

for (const [width, role] of [[1440, 'SUPERVISOR'], [375, 'RADICADOR']]) {
  test('Banco JSX a ' + width + ' px con ' + role + ' abre Más y envía solo la edición', async () => {
    const view = mount(width, role);
    assert.equal(view.wide, width === 1440);
    const buttons = tree => tree.filter(n => n.type === 'button');
    const menu = buttons(view.render());
    assert.deepEqual(menu.map(n => n.children[0]), ['Editar datos']);
    menu[0].props.onClick({ currentTarget: { closest: () => ({ open: true }) } });
    const tree = view.render();
    assert.equal(tree.filter(n => ['input', 'select'].includes(n.type)).length, 7);
    assert.equal(buttons(tree).filter(n => n.props.className?.includes('vc-btn-cta')).length, 1);
    assert.equal(buttons(tree).find(n => n.props.type === 'submit').props.disabled, true);
    tree.find(n => n.props.maxLength === 500).props.onChange({ target: { value: 'Portón azul' } });
    const edited = view.render();
    assert.equal(buttons(edited).find(n => n.props.type === 'submit').props.disabled, false);
    await edited.find(n => n.type === 'form').props.onSubmit({ preventDefault() {} });
    assert.deepEqual(JSON.parse(JSON.stringify(view.messages)), [{
      accion: 'corregirRadicado', fila: 2, idVisita: '', radicadoConocido: number, ultimaModConocida: '',
      direccionConocida: address, cambios: { referencia: 'Portón azul' },
    }]);
    assert.equal(mount(width, 'INSPECTOR').render().length, 0);
  });
}
