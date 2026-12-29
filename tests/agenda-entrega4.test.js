'use strict';
// Entrega 4 del rediseño (2026-12-29): lo que decide la pantalla en Citaciones, cupos y Agenda.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('esbuild');
const ui = require('../utils.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const au = read('audiencias.jsx'), ag = read('programacion.jsx'), css = read('styles.css');
const trozo = (s, a, b) => s.slice(s.indexOf(a), s.indexOf(b, s.indexOf(a)));

const React = { Fragment: 'F', createElement: (type, props, ...ch) => ({ type, props: props || {}, children: ch.flat(9) }) };
const walk = (n, out = []) => { if (Array.isArray(n)) n.forEach(x => walk(x, out)); else if (n && typeof n === 'object') { out.push(n); walk(n.children, out); } return out; };
const text = n => Array.isArray(n) ? n.map(text).join('') : n && typeof n === 'object' ? n.children.map(text).join('') : typeof n === 'string' || typeof n === 'number' ? String(n) : '';

function lista(props) {
  const src = trozo(au, 'function ListaCitaciones(', '\nfunction _auPedidasTodas(');
  const ctx = vm.createContext({ ...ui, React, PersonDot: 'i',
    _auPrimerNombre: n => String(n).split(' ')[0], _auDocTxt: c => c.documentoCitado ? 'C.C. ' + c.documentoCitado : 'Sin documento', _laFecha: f => f });
  vm.runInContext(transformSync(src, { loader: 'jsx' }).code + '\nthis.L = ListaCitaciones;', ctx);
  return walk(ctx.L({ proximas: [], pasadas: [], hoyTxt: '29/12/2026', clicableCita: c => !c.pending, ...props }));
}
const cita = (id, fecha, x) => ({ idCupo: id, fecha, hora: '9:00AM', sustanciador: 'ANA PRUEBA', citado: 'LUIS PRUEBA', radicado: '20261000001', direccion: 'CL 5 # 6-7', statusLabel: 'Confirmada', ...x });

test('Citaciones: un renglón por cita, con su fecha; solo avisa lo que falta', () => {
  const t = lista({ proximas: [cita('a', '30/12/2026'), cita('b', '30/12/2026', { statusLabel: 'En cola', pending: true }), cita('c', '04/01/2027')] });
  const filas = t.filter(n => n.type === 'li');
  assert.equal(filas.length, 3);
  assert.match(text(filas[1]), /En cola/);
  assert.match(text(filas[0]), /30\/12\/2026.*CL 5 # 6-7/);
  assert.doesNotMatch(filas.map(text).join(' '), /Confirmada/);
});

test('Citaciones: la que está en cola no se abre; las demás sí, con teclado', () => {
  let abierta = '';
  const t = lista({ proximas: [cita('a', '30/12/2026'), cita('b', '30/12/2026', { pending: true })], onAbrirCita: c => { abierta = c.idCupo; } });
  const [f1, f2] = t.filter(n => n.type === 'li');
  const b = walk(f1).find(n => n.type === 'button');
  assert.match(b.props['aria-label'], /^Abrir la cita del 30\/12\/2026/);
  b.props.onClick();
  assert.equal(abierta, 'a');
  assert.equal(walk(f2).some(n => n.type === 'button'), false);
});

test('Citaciones: las anteriores van plegadas, se cuentan y al buscar se ven', () => {
  const pasadas = [cita('p', '01/12/2026')];
  const plegada = lista({ pasadas });
  assert.equal(plegada.filter(n => n.type === 'li').length, 0);
  assert.ok(plegada.some(n => n.type === 'button' && text(n) === 'Ver las anteriores · 1'));
  assert.equal(lista({ pasadas, pasadasAbiertas: true, buscando: true }).filter(n => n.type === 'li').length, 1);
});

test('Agenda: al pulsar «Agendar» los candidatos salen antes de lo ya agendado', () => {
  const s = trozo(ag, 'const lista = function () {', '// ── La Semana ──');
  assert.ok(s.indexOf('porAgendar(true)') > 0 && s.indexOf('porAgendar(true)') < s.indexOf('d.rows.map(renglon)'));
});

test('Agenda: el celular filtra por persona y estado en su hoja, y puede quitarlos', () => {
  assert.match(ag, /name="av-filtro-insp"/);
  assert.match(ag, /name="av-filtro-est"/);
  assert.match(ag, /setFiltroAg\(\{ inspector: '', estado: '' \}\)/);
});

test('Cupos: en el celular cada turno dice su hora y su sustanciador', () => {
  assert.match(au, /data-turno=\{horaBonitaAudiencias\(col\.hora\) \+ ' · ' \+ _auPrimerNombre\(col\.sustanciador\)\}/);
  assert.match(css, /td::before \{ content: attr\(data-turno\)/);
});

test('Agenda: al abrir un día los casos no quedan escondidos arriba', () => {
  assert.match(css, /\.av-lista:has\(\.av-por\) \{ overflow-anchor: none; \}/);
  assert.match(ag, /caja\.scrollTop \+= dia\.getBoundingClientRect\(\)\.top - Math\.max\(antes/);
});
