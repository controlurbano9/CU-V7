// ═══════════════════════════════════════════════════════════════
// tests/buscar-casos.test.js — buscar un caso desde «Nueva visita» por
// radicado, orden de policía o dirección, y el aviso de casos en la misma
// dirección u orden (utils.js → tipoBusquedaCaso, buscarCasos,
// casosRelacionados).
//
// Caso real (2026-09-29): la 2ª visita de OFICIO-2026-09-239 se abrió como
// «Visita de oficio» y nació como caso nuevo con N° visita 1.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { tipoBusquedaCaso, buscarCasos, casosRelacionados, oficioDesdeBuscar } = require('../utils.js');

const FILAS = [
  { _idx: 10, 'RADICADO': '20251143210', 'N° VISITA': '1', 'DIRECCION': 'CALLE 50 # 32-10', 'N° ORDEN DE POLICIA': '2025-09-015', 'ESTADO VISITA': 'COMPLETADO' },
  { _idx: 20, 'RADICADO': 'OFICIO-2026-09-239', 'N° VISITA': '1', 'DIRECCION': 'CR 68C # 59E-51', 'N° ORDEN DE POLICIA': '2026-09-239', 'ESTADO VISITA': 'COMPLETADO' },
  { _idx: 30, 'RADICADO': 'OFICIO-2026-09-239', 'N° VISITA': '2', 'DIRECCION': 'CR 68C # 59E-51', 'N° ORDEN DE POLICIA': 'N/A', 'ESTADO VISITA': 'INICIADO' },
  { _idx: 40, 'RADICADO': '20261099999', 'N° VISITA': '1', 'DIRECCION': 'CARRERA 68 C # 59 E - 51 APTO 201', 'N° ORDEN DE POLICIA': '', 'ESTADO VISITA': 'PENDIENTE' },
  { _idx: 50, 'RADICADO': '', 'N° VISITA': '1', 'DIRECCION': 'CR 68C # 59E-51' },  // sin radicado: no es caso
];

test('buscarCasos encuentra por expediente, con «Exp.» o el número solo', () => {
  const filas = [
    { _idx: 1, 'RADICADO': '20251004600', 'N° VISITA': '3', 'DIRECCION': 'CL 52 56A-13', 'EXPEDIENTE': '2254', 'ESTADO VISITA': 'ASIGNADO' },
    { _idx: 2, 'RADICADO': '20251004600', 'N° VISITA': '2', 'DIRECCION': 'CL 52 56A-13', 'ESTADO VISITA': 'COMPLETADO' },
    { _idx: 3, 'RADICADO': 'OFICIO-2026-09-254', 'N° VISITA': '1', 'DIRECCION': 'CR 50 # 10-10', 'N° ORDEN DE POLICIA': '2026-09-254', 'ESTADO VISITA': 'COMPLETADO' },
    { _idx: 4, 'RADICADO': '20261000001', 'N° VISITA': '1', 'DIRECCION': 'CR 60 # 1-1', 'EXPEDIENTE': 'NUEVO', 'ESTADO VISITA': 'PENDIENTE' },
    { _idx: 5, 'RADICADO': '20261000002', 'N° VISITA': '1', 'DIRECCION': 'CR 61 # 1-1', 'EXPEDIENTE': '12345', 'ESTADO VISITA': 'PENDIENTE' },
  ];
  assert.equal(tipoBusquedaCaso('Exp. 2254'), 'expediente');
  let r = buscarCasos(filas, 'Exp. 2254');
  assert.deepEqual(r.casos.map(c => c.radicado), ['20251004600']);
  assert.equal(r.casos[0].visitas.length, 2);
  assert.equal(r.casos[0].porExpediente, '2254');
  assert.deepEqual(buscarCasos(filas, 'exp2254').casos.map(c => c.radicado), ['20251004600']);
  // Número solo: la orden con ese consecutivo o el expediente.
  assert.deepEqual(buscarCasos(filas, '254').casos.map(c => c.radicado), ['OFICIO-2026-09-254']);
  assert.deepEqual(buscarCasos(filas, '2254').casos.map(c => c.radicado), ['20251004600']);
  // Cinco dígitos (se leía como dirección) y «NUEVO» no es expediente.
  assert.deepEqual(buscarCasos(filas, '12345').casos.map(c => c.radicado), ['20261000002']);
  assert.deepEqual(buscarCasos(filas, 'Exp. 0').casos, []);
});

test('tipoBusquedaCaso distingue radicado, oficio, orden y dirección', () => {
  assert.equal(tipoBusquedaCaso('20251143210'), 'radicado');
  assert.equal(tipoBusquedaCaso('oficio-2026-09-239'), 'oficio');
  assert.equal(tipoBusquedaCaso('2026-9-239'), 'orden');
  assert.equal(tipoBusquedaCaso('239'), 'orden');
  assert.equal(tipoBusquedaCaso('CL 50 32 10'), 'direccion');
  assert.equal(tipoBusquedaCaso('  '), '');
});

test('radicado exacto: un caso, con todas sus visitas de la más reciente a la más vieja', () => {
  const r = buscarCasos(FILAS, 'Oficio-2026-09-239');
  assert.equal(r.casos.length, 1);
  assert.equal(r.casos[0].radicado, 'OFICIO-2026-09-239');
  assert.deepEqual(r.casos[0].visitas.map(f => f['N° VISITA']), ['2', '1']);
  assert.equal(r.casos[0].nVisitaSig, 3);
});

test('la orden de la 1ª visita encuentra el caso de oficio, con o sin ceros', () => {
  for (const q of ['2026-09-239', '2026-9-239', '239', '0239']) {
    const r = buscarCasos(FILAS, q);
    assert.equal(r.casos.length, 1, q);
    assert.equal(r.casos[0].radicado, 'OFICIO-2026-09-239', q);
  }
});

test('la orden de una visita PQR encuentra su radicado', () => {
  const r = buscarCasos(FILAS, '2025-9-15');
  assert.deepEqual(r.casos.map(c => c.radicado), ['20251143210']);
});

test('dirección escrita distinto encuentra los casos, más nuevo primero', () => {
  const r = buscarCasos(FILAS, 'cr 68c 59e 51');
  assert.equal(r.tipo, 'direccion');
  // La PQR de la misma placa (con apto y escrita en largo) también sale.
  assert.deepEqual(r.casos.map(c => c.radicado), ['20261099999', 'OFICIO-2026-09-239']);
  const r2 = buscarCasos(FILAS, 'CL 50 # 32 10');
  assert.deepEqual(r2.casos.map(c => c.radicado), ['20251143210']);
});

test('radicado PQR inexistente no cae a otras búsquedas', () => {
  assert.equal(buscarCasos(FILAS, '20269999999').casos.length, 0);
});

// ── Radicados reiterados (col AV) ──────────────────────────────
const { textoReiterados, radicadosReiterados, coincideReiterado } = require('../utils.js');
const FILAS_R = FILAS.concat([
  { _idx: 60, 'RADICADO': '20261050000', 'N° VISITA': '1', 'DIRECCION': 'CL 20 # 10-05',
    'RADICADOS REITERADOS': '20261060001, 20261070002 / oficio-2026-09-300 y 20261080003' },
  { _idx: 70, 'RADICADO': '20261050000', 'N° VISITA': '2', 'DIRECCION': 'CL 20 # 10-05', 'RADICADOS REITERADOS': '' },
]);

test('radicadosReiterados separa la celda de texto libre', () => {
  assert.deepEqual(radicadosReiterados(FILAS_R[5]),
    ['20261060001', '20261070002', 'OFICIO-2026-09-300', '20261080003']);
  assert.deepEqual(radicadosReiterados(FILAS_R[6]), []);
  assert.deepEqual(radicadosReiterados(null), []);
  // Encabezado escrito distinto en la hoja.
  assert.equal(textoReiterados({ 'Radicados reiterados ': ' 123 ' }), '123');
});

test('un radicado reiterado lleva al caso principal, con todas sus visitas', () => {
  for (const q of ['20261070002', 'Oficio-2026-09-300']) {
    const r = buscarCasos(FILAS_R, q);
    assert.equal(r.casos.length, 1, q);
    assert.equal(r.casos[0].radicado, '20261050000', q);
    assert.equal(r.casos[0].reiterado, q.toUpperCase(), q);
    assert.deepEqual(r.casos[0].visitas.map(f => f['N° VISITA']), ['2', '1'], q);
  }
});

test('reiterado con forma AAAA-NNNNNN, en celda de varias líneas', () => {
  const filas = FILAS.concat([{ _idx: 80, 'RADICADO': '20261050009', 'N° VISITA': '1',
    'DIRECCION': 'CL 30 # 40-12', 'RADICADOS REITERADOS': '2025-123456\n20261060009 RPTA' }]);
  assert.deepEqual(radicadosReiterados(filas[5]), ['2025-123456', '20261060009']);
  const r = buscarCasos(filas, '2025-123456');
  assert.deepEqual(r.casos.map(c => c.radicado), ['20261050009']);
  assert.equal(r.casos[0].reiterado, '2025-123456');
});

test('el radicado propio gana sobre el reiterado y no lleva la marca', () => {
  const r = buscarCasos(FILAS_R, '20261050000');
  assert.equal(r.casos.length, 1);
  assert.equal(r.casos[0].reiterado, undefined);
});

test('coincideReiterado: parcial desde 4 caracteres (Buscar)', () => {
  assert.equal(coincideReiterado(FILAS_R[5], '2026107'), true);
  assert.equal(coincideReiterado(FILAS_R[5], '202'), false);
  assert.equal(coincideReiterado(FILAS_R[5], '20269999'), false);
  assert.equal(coincideReiterado(FILAS_R[6], '2026107'), false);
});

test('casosRelacionados: misma placa (sin mirar el apto) de otro radicado', () => {
  const c = casosRelacionados(FILAS, { direccion: 'CR 68C # 59E-51', radicadoPropio: '20261099999' });
  assert.deepEqual(c.map(x => x.radicado), ['OFICIO-2026-09-239']);
  assert.deepEqual(c[0].motivos, ['direccion']);
});

test('casosRelacionados: oficio nuevo con una orden ya usada', () => {
  const c = casosRelacionados(FILAS, { orden: '2026-09-239' });
  assert.deepEqual(c.map(x => x.radicado), ['OFICIO-2026-09-239']);
  assert.deepEqual(c[0].motivos, ['orden']);
});

test('casosRelacionados: excluye el caso propio y no avisa sin datos', () => {
  assert.equal(casosRelacionados(FILAS, { direccion: 'CR 68C # 59E-51', radicadoPropio: 'oficio-2026-09-239' })
    .filter(c => c.radicado === 'OFICIO-2026-09-239').length, 0);
  assert.deepEqual(casosRelacionados(FILAS, {}), []);
  assert.deepEqual(casosRelacionados(FILAS, { direccion: 'Vereda La China' }), []);
});

// ── «Radicados» de V2 sin número (2026-10-05) ──────────────────
// «OPERATIVO», «QUEJA VERBAL», «OFICIO»… los comparten casos distintos.
// Agruparlos traía las 20 filas «OPERATIVO» como visitas de un mismo caso
// y proponía la visita N° 21.
const { esRadicadoDeCaso } = require('../utils.js');
const V2 = [
  { _idx: 60, 'RADICADO': 'OPERATIVO', 'N° VISITA': '1', 'DIRECCION': 'CL 40 # 50-10', 'ESTADO VISITA': 'COMPLETADO' },
  { _idx: 61, 'RADICADO': 'OPERATIVO', 'N° VISITA': '1', 'DIRECCION': 'CL 41 # 51-11', 'ESTADO VISITA': 'COMPLETADO' },
  { _idx: 62, 'RADICADO': 'Operativo', 'N° VISITA': '1', 'DIRECCION': 'CR 68C # 59E-51 INT 2', 'ESTADO VISITA': 'COMPLETADO' },
  { _idx: 63, 'RADICADO': 'QUEJA VERBAL', 'N° VISITA': '1', 'DIRECCION': 'CL 40 # 50-10', 'ESTADO VISITA': 'COMPLETADO' },
];

test('esRadicadoDeCaso: solo con número, y no coordenadas', () => {
  for (const r of ['20261092195', 'OFICIO-2026-09-239', '2025-123456']) assert.equal(esRadicadoDeCaso(r), true, r);
  for (const r of ['OPERATIVO', 'QUEJA VERBAL', 'OFICIO', 'OFICIO-SIN ORDEN', 'SIN RADICADO', '', null, '6.345120, -75.561304', 'LAT 6.34 LON -75.56'])
    assert.equal(esRadicadoDeCaso(r), false, String(r));
});

test('un «radicado» V2 sin número: cada fila es su propio caso, sin seguimiento', () => {
  const r = buscarCasos(FILAS.concat(V2), 'operativo');
  assert.equal(r.casos.length, 3);
  for (const c of r.casos) {
    assert.equal(c.visitas.length, 1);
    assert.equal(c.sinRadicado, true);
    assert.equal(c.nVisitaSig, 2);
  }
  assert.equal(new Set(r.casos.map(c => c.clave)).size, 3, 'cada caso con su clave (keys de React)');
});

test('por dirección, una fila V2 no arrastra a las demás que comparten el texto', () => {
  const r = buscarCasos(FILAS.concat(V2), 'CL 40 # 50-10');
  assert.deepEqual(r.casos.map(c => c.ultima._idx).sort(), [60, 63]);
  assert.ok(r.casos.every(c => c.visitas.length === 1));
});

test('un radicado real sigue agrupando sus visitas y no lleva la marca', () => {
  const r = buscarCasos(FILAS.concat(V2), 'OFICIO-2026-09-239');
  assert.equal(r.casos.length, 1);
  assert.equal(r.casos[0].visitas.length, 2);
  assert.equal(r.casos[0].sinRadicado, false);
});

test('casosRelacionados: una fila V2 en la misma placa avisa como caso aparte', () => {
  const c = casosRelacionados(FILAS.concat(V2), { direccion: 'CR 68C # 59E-51', radicadoPropio: '20261099999' });
  const v2 = c.filter(x => x.sinRadicado);
  assert.equal(v2.length, 1);
  assert.equal(v2[0].visitas.length, 1);
  assert.deepEqual(v2[0].motivos, ['direccion']);
});

test('casosRelacionados: un «radicado» propio sin número no esconde otras filas con ese texto', () => {
  // Otra fila «OPERATIVO» en la misma placa: es otro caso y debe avisar.
  const otra = { _idx: 64, 'RADICADO': 'OPERATIVO', 'N° VISITA': '1', 'DIRECCION': 'CL 40 # 50-10', 'ESTADO VISITA': 'COMPLETADO' };
  const c = casosRelacionados(FILAS.concat(V2, [otra]), { direccion: 'CL 40 # 50-10', radicadoPropio: 'OPERATIVO', filaPropia: 60 });
  assert.deepEqual(c.map(x => x.ultima._idx), [64, 63]);
});

// Buscar sin resultados con una dirección (2026-12-01): atajo para abrir un
// caso de oficio ahí, y aviso de los casos de la misma placa con otra unidad.
test('oficioDesdeBuscar: dirección sin casos → ofrece el oficio con la dirección normalizada', () => {
  const r = oficioDesdeBuscar('dg 56 21a-04', FILAS);
  assert.equal(r.direccion, 'DG 56 # 21A-04');
  assert.deepEqual(r.casos, []);
});

test('oficioDesdeBuscar: no se ofrece si la dirección ya tiene caso (en cualquier formato)', () => {
  assert.equal(oficioDesdeBuscar('calle 50 32 10', FILAS), null);
  assert.equal(oficioDesdeBuscar('CR 68C 59E-51', FILAS), null);
});

test('oficioDesdeBuscar: misma placa con otra unidad → ofrece y avisa los casos de la placa', () => {
  const r = oficioDesdeBuscar('CR 68C # 59E-51 AP 302', FILAS);
  assert.ok(r);
  assert.deepEqual(r.casos.map(c => c.radicado).sort(), ['20261099999', 'OFICIO-2026-09-239']);
});

test('oficioDesdeBuscar: sin placa completa, radicado u orden → no aplica', () => {
  assert.equal(oficioDesdeBuscar('niquia', FILAS), null);
  assert.equal(oficioDesdeBuscar('CL 50', FILAS), null);
  assert.equal(oficioDesdeBuscar('20261012345', FILAS), null);
  assert.equal(oficioDesdeBuscar('2026-09-15', FILAS), null);
  assert.equal(oficioDesdeBuscar('', FILAS), null);
});
