'use strict';
// Etapa 2 (2026-12-28): el informe dice la verdad si se pierde la respuesta; una cita, un expediente.
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../utils.js');
const L = require('../procesos-logica.js');

// `guion`: lo que responde cada envío ('X' = se cayó la conexión).
function banco(guion, extra) {
  const enviados = [], comprobando = [];
  let n = 0;
  const o = Object.assign({
    memoria: {}, id: () => 'id' + (++n), esperar: async () => {}, sinSenal: () => false,
    alComprobar: v => comprobando.push(v),
    enviar: async c => {
      enviados.push(c);
      const r = guion.shift();
      if (r === 'X' || r === undefined) throw new Error('Failed to fetch');
      return r;
    },
  }, extra);
  return { o, enviados, comprobando, pedir: (d = { a: 1 }) => U.enviarPedidoCierto('generarInformeF43Doc', d, o) };
}
const EST = (estado, respuesta) => ({ ok: true, estado, respuesta });

test('informe: la respuesta llega → sin preguntar nada', async () => {
  const b = banco([{ ok: true, link: 'L' }]);
  assert.equal((await b.pedir()).link, 'L');
  assert.equal(b.enviados.length, 1);
  assert.deepEqual(b.comprobando, []);
});

test('informe: se pierde la respuesta y sí quedó → espera a que termine y devuelve el enlace', async () => {
  const b = banco(['X', EST('enCurso'), 'X', EST('hecho', { ok: true, link: 'L' })]);
  assert.equal((await b.pedir()).link, 'L');
  assert.deepEqual(b.enviados.slice(1).map(e => [e.accion, e.pedidoId]), [1, 2, 3].map(() => ['estadoPedido', 'id1']));
  assert.deepEqual(b.comprobando, [true, false]);
});

test('informe: rechazado, sin llegar y sin saber se dicen distinto', async () => {
  await assert.rejects(banco(['X', EST('rechazado', { ok: false, error: 'Falta la carpeta' })]).pedir(), /^Error: Falta la carpeta$/);
  await assert.rejects(banco(['X', EST('sinLlegar')]).pedir(), e => e.noQuedo && /No quedó/.test(e.message));
  await assert.rejects(banco(['X', EST('cortado')]).pedir(), e => e.incierto && /No sabemos/.test(e.message));
  await assert.rejects(banco(['X']).pedir(), e => e.incierto && !/fetch/i.test(U.textoFallo('No se pudo', e)));
  await assert.rejects(banco(['X'], { sinSenal: () => true }).pedir(), e => e.sinEnviar);
});

test('informe: repetir lo mismo sin confirmar conserva el número; otro contenido u otro éxito, no', async () => {
  const b = banco(['X', EST('cortado'), { ok: true, link: 'L' }, { ok: true, link: 'M' }]);
  await assert.rejects(b.pedir());
  await b.pedir();
  await b.pedir();
  assert.deepEqual(b.enviados.filter(e => e.accion !== 'estadoPedido').map(e => e.requestId), ['id1', 'id1', 'id2']);
  const c = banco(['X', EST('cortado'), { ok: true }]);
  await assert.rejects(c.pedir());
  await c.pedir({ a: 2 });
  assert.equal(c.enviados[2].requestId, 'id2');
});

test('el servidor dice que sigue en curso → se le pregunta, no se da por fallido', async () => {
  const b = banco([{ ok: false, enCurso: true }, EST('hecho', { ok: true, link: 'L' })]);
  assert.equal((await b.pedir()).link, 'L');
});

test('textoSinRespuesta y queVisita', () => {
  assert.match(U.textoSinRespuesta(new Error('Failed to fetch')), /no respondió/);
  assert.match(U.textoSinRespuesta(new Error('Unexpected token < in JSON')), /no respondió/);
  assert.equal(U.textoSinRespuesta(new Error('Sin permiso')), 'Sin permiso');
  assert.equal(U.queVisita(null), '');
  assert.match(U.queVisita({ RADICADO: '20261084452', 'DIRECCION INFRACCION': 'CL 50 # 27-88' }), /27-88 · Radicado 20261084452$/);
});

test('una cita va al expediente que guarda; si no es de ninguno, se elige', () => {
  const HOY = new Date(2026, 11, 28), R = '20261000001';
  const v = ['10', '11'].map(x => L.procVista({ ID: x, TIPO: 'Proceso', CARPETA: x, RADICADO: R }, [], [], HOY, []));
  const de = x => L.procRelacion(v)(Object.assign({ idCupo: 'c1', radicado: R }, x)).views.map(p => p.id);
  assert.deepEqual(de({ expediente: '11' }), ['11']);
  assert.deepEqual([de({ expediente: '99' }), de({ expediente: 'NUEVO' }), de({})], [['10', '11'], ['10', '11'], ['10', '11']]);
});

test('Atención ya no manda a la semana', () => {
  const a = U.atencionInicio([{ _idx: 2, RADICADO: '1', 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': 'ANA', 'FECHA ASIGNACION VISITA': '01/12/2026' }],
    { veTodo: true, hoy: new Date(2026, 11, 28) });
  assert.equal(a[0].cat, 'sinIniciar');
  assert.equal('irSemana' in a[0], false);
});
