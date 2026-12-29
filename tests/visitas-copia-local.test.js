// ═══════════════════════════════════════════════════════════════
// tests/visitas-copia-local.test.js — leerVisitas sirve la copia local al
// instante también después de una escritura, con lo guardado ya aplicado.
//
// Antes, tras cualquier guardado la copia quedaba «sucia» y Inicio esperaba la
// descarga completa de BD VISITAS (1,1 MB por el salto /macros/echo de Google)
// con el spinner a la vista. Ahora pinta la copia, parchada con la fila que el
// servidor acaba de confirmar, y refresca por detrás.
//
// Ejecutar: node --test tests/
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'api.js'), 'utf8');
const ini = src.indexOf('const CACHE_TTL_MS');
const fin = src.indexOf('// Las pantallas que listan visitas');
assert.ok(ini > 0 && fin > ini, 'no se encontró el bloque de caché de visitas en api.js');

const HEADERS = ['ATENCION PQR', 'RADICADO', 'ESTADO VISITA', 'OBS', 'ULTIMA_MODIFICACION'];

// Contexto nuevo por prueba: gasGet lo controla la prueba (pedidos en vuelo).
// resolve(values) simula al backend nuevo (values + firma); resolve(objeto)
// entrega esa respuesta tal cual (sinCambios, backend viejo sin firma...).
function montar() {
  const pedidos = [];
  const eventos = [];
  const ctx = vm.createContext({
    CFG: { hoja: 'BD VISITAS' }, _datosAjenos: () => false,
    console,
    CustomEvent: function (tipo) { this.type = tipo; },
    window: { dispatchEvent: e => eventos.push(e.type) },
    gasGet: params => new Promise((res, reject) => pedidos.push({
      params,
      reject,
      resolve: v => res(Array.isArray(v) ? { ok: true, values: v, firma: firmaDe(v) } : v),
    })),
  });
  vm.runInContext(src.slice(ini, fin), ctx);
  const f = n => vm.runInContext(n, ctx);
  return { pedidos, eventos, leerVisitas: f('leerVisitas'), invalidarCache: f('invalidarCache'),
    parchear: f('_parchearVisitaLocal'), fallo: () => f('_visitasFallo') };
}

const firmaDe = v => 'h' + JSON.stringify(v).length;

const BD = [HEADERS,
  ['', 'R-1', 'PENDIENTE', '', '2026-09-20T10:00:00.000Z'],
  ['', 'R-2', 'ASIGNADO', 'x', '']];

const tic = () => new Promise(r => setImmediate(r));

test('tras guardar, la copia se sirve sin esperar la red y con el cambio aplicado', async () => {
  const m = montar();
  const p0 = m.leerVisitas();
  await tic();
  m.pedidos[0].resolve(BD);
  assert.equal((await p0).datos.length, 2);

  m.invalidarCache('visitas');
  // valores arranca en la columna B: RADICADO, ESTADO VISITA, OBS
  m.parchear(2, ['R-1', 'INICIADO', 'obs nueva'], '2026-09-25T15:00:00.000Z');

  // Ningún pedido se resuelve: si leerVisitas esperara la red, esto vencería.
  const res = await Promise.race([m.leerVisitas(), new Promise((_, rej) =>
    setTimeout(() => rej(new Error('leerVisitas esperó la red con copia local disponible')), 500))]);
  const r1 = res.datos.find(o => o._idx === 2);
  assert.equal(r1['ESTADO VISITA'], 'INICIADO');
  assert.equal(r1['OBS'], 'obs nueva');
  assert.equal(r1[2], 'INICIADO');
  assert.equal(r1['ULTIMA_MODIFICACION'], '2026-09-25T15:00:00.000Z');
  assert.equal(r1['ATENCION PQR'], ''); // columna A: fuera del payload, intacta
  assert.equal(res.datos.find(o => o._idx === 3)['ESTADO VISITA'], 'ASIGNADO');
  assert.equal(m.pedidos.length, 2, 'debe lanzar el refresco por detrás');
  assert.ok(m.eventos.includes('cu-visitas-actualizadas'));
});

test('una visita nueva (agregar) aparece en la copia en su fila', async () => {
  const m = montar();
  const p0 = m.leerVisitas();
  await tic();
  m.pedidos[0].resolve(BD);
  await p0;
  m.invalidarCache('visitas');
  m.parchear(4, ['R-9', 'INICIADO', ''], '');
  const res = await m.leerVisitas();
  assert.deepEqual(res.datos.map(o => o._idx), [2, 3, 4]);
  assert.equal(res.datos[2]['RADICADO'], 'R-9');
  assert.equal(res.datos[2]['ULTIMA_MODIFICACION'], '');
});

test('sin radicado o sin copia no se inventa nada', async () => {
  const m = montar();
  m.parchear(2, ['R-1', 'INICIADO', ''], ''); // aún sin copia: no-op, no revienta
  const p0 = m.leerVisitas();
  await tic();
  m.pedidos[0].resolve(BD);
  await p0;
  m.parchear(9, ['', 'INICIADO', ''], '');
  const res = await m.leerVisitas();
  assert.equal(res.datos.length, 2);
});

test('la descarga posterior reemplaza la copia parchada por la del servidor', async () => {
  const m = montar();
  const p0 = m.leerVisitas();
  await tic();
  m.pedidos[0].resolve(BD);
  await p0;
  m.invalidarCache('visitas');
  m.parchear(2, ['R-1', 'INICIADO', 'local'], '');
  await m.leerVisitas();
  const servidor = BD.map(f => f.slice());
  servidor[1][2] = 'INICIADO'; servidor[1][3] = 'del servidor';
  m.pedidos[1].resolve(servidor);
  await tic(); await tic();
  const res = await m.leerVisitas();
  assert.equal(res.datos.find(o => o._idx === 2)['OBS'], 'del servidor');
});

// ── «¿Cambió algo?» ──────────────────────────────────────────────

async function conCopiaDeRed() {
  const m = montar();
  const p0 = m.leerVisitas();
  await tic();
  m.pedidos[0].resolve(BD);
  await p0;
  return m;
}

test('el refresco manda la firma de la copia y sinCambios la confirma sin re-pintar', async () => {
  const m = await conCopiaDeRed();
  assert.equal(m.pedidos[0].params.firma, undefined, 'sin copia no hay firma que mandar');
  const repintes = () => m.eventos.filter(t => t === 'cu-visitas-actualizadas').length;
  const eventos = repintes();
  const p = m.leerVisitas({ forzar: true });
  await tic();
  assert.equal(m.pedidos[1].params.firma, firmaDe(BD));
  m.pedidos[1].resolve({ ok: true, sinCambios: true, firma: firmaDe(BD) });
  const res = await p;
  assert.equal(res.datos.length, 2);
  assert.equal(repintes(), eventos, 'sin cambios no se re-pinta');
  assert.ok(m.eventos.includes('cu-visitas-estado'), 'sí avisa al botón que quedó confirmada');
  await m.leerVisitas(); // quedó confirmada: sirve de caché, sin pedido nuevo
  assert.equal(m.pedidos.length, 2);
});

test('con la copia parchada no se manda firma: se pide la hoja entera', async () => {
  const m = await conCopiaDeRed();
  m.invalidarCache('visitas');
  m.parchear(2, ['R-1', 'INICIADO', ''], '');
  m.leerVisitas({ forzar: true });
  await tic();
  assert.equal(m.pedidos[1].params.firma, undefined);
});

test('si la copia se parcha con el pedido en vuelo, un sinCambios no se acepta', async () => {
  const m = await conCopiaDeRed();
  const p = m.leerVisitas({ forzar: true });
  await tic();
  assert.equal(m.pedidos[1].params.firma, firmaDe(BD));
  m.parchear(2, ['R-1', 'INICIADO', ''], ''); // llega un guardado mientras viaja
  m.pedidos[1].resolve({ ok: true, sinCambios: true, firma: firmaDe(BD) });
  await tic();
  assert.equal(m.pedidos.length, 3, 'debe pedir la hoja completa');
  assert.equal(m.pedidos[2].params.firma, undefined);
  const servidor = BD.map(f => f.slice()); servidor[1][2] = 'INICIADO';
  m.pedidos[2].resolve(servidor);
  const res = await p;
  assert.equal(res.datos.find(o => o._idx === 2)['ESTADO VISITA'], 'INICIADO');
});

test('backend sin soporte (no devuelve firma): se sigue bajando la hoja sin romper nada', async () => {
  const m = montar();
  const p0 = m.leerVisitas();
  await tic();
  m.pedidos[0].resolve({ ok: true, values: BD });
  await p0;
  m.leerVisitas({ forzar: true });
  await tic();
  assert.equal(m.pedidos[1].params.firma, undefined);
});

// ── Respuesta compacta (sin filas vacías ni NO COMPETENCIA) ─────────────

test('pide la respuesta compacta y usa el número real de fila, no la posición', async () => {
  const m = montar();
  const p0 = m.leerVisitas();
  await tic();
  assert.equal(m.pedidos[0].params.compacto, '1');
  // El backend omitió las filas 3 y 4 del Sheet: la segunda visita es la 5.
  m.pedidos[0].resolve({ ok: true, values: BD, filas: [2, 5], firma: 'c1' });
  const res = await p0;
  assert.deepEqual(res.datos.map(o => o._idx), [2, 5]);
  assert.equal(res.datos[1]['RADICADO'], 'R-2');
  m.invalidarCache('visitas');
  m.parchear(5, ['R-2', 'INICIADO', ''], '');
  const res2 = await m.leerVisitas();
  assert.equal(res2.datos.find(o => o._idx === 5)['ESTADO VISITA'], 'INICIADO');
  assert.equal(res2.datos.find(o => o._idx === 2)['ESTADO VISITA'], 'PENDIENTE');
});

test('mismos values con otras filas omitidas cuenta como cambio', async () => {
  const m = montar();
  const p0 = m.leerVisitas();
  await tic();
  m.pedidos[0].resolve({ ok: true, values: BD, filas: [2, 5], firma: 'c1' });
  await p0;
  const p1 = m.leerVisitas({ forzar: true });
  await tic();
  m.pedidos[1].resolve({ ok: true, values: BD, filas: [2, 6], firma: 'c2' });
  const res = await p1;
  assert.deepEqual(res.datos.map(o => o._idx), [2, 6]);
});

test('NO COMPETENCIA queda fuera de `datos` y aparte en `noCompetencia` (solo para Buscar)', async () => {
  const m = montar();
  const p0 = m.leerVisitas();
  await tic();
  const bd = BD.map(f => f.slice());
  bd[2][0] = ' No competencia ';
  bd[2][2] = 'PENDIENTE'; // asignada o iniciada sigue viva (2026-11-05)
  m.pedidos[0].resolve(bd);
  const res = await p0;
  assert.deepEqual(res.datos.map(o => o['RADICADO']), ['R-1']);
  assert.equal(res.datos[0]._idx, 2);
  // Buscar las encuentra (2026-10-15): van aparte, con su número de fila.
  assert.deepEqual(res.noCompetencia.map(o => [o['RADICADO'], o._idx]), [['R-2', 3]]);
  // Un guardado parchado no las pierde.
  m.invalidarCache('visitas');
  m.parchear(2, ['R-1', 'INICIADO', ''], '');
  const res2 = await m.leerVisitas();
  assert.deepEqual(res2.noCompetencia.map(o => o['RADICADO']), ['R-2']);
});

for (const estado of ['INICIADO', 'ASIGNADO']) {
  test(`una visita ${estado} con NO COMPETENCIA en la columna A sigue en la app (2026-11-05)`, async () => {
    const m = montar();
    const p0 = m.leerVisitas();
    await tic();
    const bd = BD.map(f => f.slice());
    bd[2][0] = 'NO COMPETENCIA';
    bd[2][2] = estado;
    m.pedidos[0].resolve(bd);
    const res = await p0;
    assert.deepEqual(res.datos.map(o => o['RADICADO']), ['R-1', 'R-2']);
    assert.deepEqual(res.noCompetencia, []);
  });
}

test('un refresco fallido queda registrado y el siguiente que sale bien lo borra', async () => {
  const m = await conCopiaDeRed();
  const fallo = m.fallo;
  const p = m.leerVisitas({ forzar: true });
  await tic();
  m.pedidos[1].reject(Object.assign(new Error('No autorizado'), { definitivo: true }));
  await assert.rejects(p);
  assert.equal(fallo(), 'No autorizado');
  const p2 = m.leerVisitas({ forzar: true });
  await tic();
  m.pedidos[2].resolve({ ok: true, sinCambios: true, firma: firmaDe(BD) });
  await p2;
  assert.equal(fallo(), '');
});
