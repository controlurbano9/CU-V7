'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('esbuild');
const { tarjetaVisita, caseCardLines } = require('../utils.js');

// React simulado para comprobar los eventos y las propiedades de la tarjeta.
const source = fs.readFileSync(path.join(__dirname, '..', 'mis-visitas.jsx'), 'utf8');
const code = transformSync(source, { loader: 'jsx' }).code;

function render({ state = 'ASIGNADO', panel = false, companion = false, allowed = true } = {}) {
  const row = { _idx: 7, 'VISITADOR(ES)': 'ANA', 'ESTADO VISITA': state };
  const calls = [];
  const context = {
    React: { createElement: (type, props, ...children) => ({ type, props, children }) },
    window: { abrirVisitaDetail: f => calls.push(['abrir', f]) },
    CaseCard: 'CaseCard', tarjetaVisita, useAbriendoVisita: () => null,
    puedeDiligenciar: () => allowed,
  };
  vm.runInNewContext(code, context);
  const card = context.FilaMV({
    x: { f: row }, tipo: companion ? 'acompana' : 'hacer', self: 'ANA',
    conPanel: panel, elegida: true, onElegir: f => calls.push(['elegir', f]),
    onContinuar: (id, f) => calls.push(['continuar', id, f]),
  });
  return { card, calls, row };
}

test('Mis visitas usa la tarjeta de Inicio y abre la ficha sin panel', () => {
  const { card, calls, row } = render();
  assert.equal(card.type, 'CaseCard');
  assert.equal(card.props.density, 'bloque');
  assert.equal(card.props.options.self, 'ANA');
  assert.equal(caseCardLines(card.props.item, card.props.options).status, 'ASIGNADO');
  assert.equal(card.props['aria-current'], undefined);
  card.props.onOpen();
  assert.deepEqual(calls, [['abrir', row]]);
});

test('El panel distingue seleccionar de iniciar o continuar', () => {
  for (const [state, label] of [['ASIGNADO', 'Iniciar'], ['INICIADO', 'Continuar']]) {
    const { card, calls, row } = render({ state, panel: true });
    assert.match(card.props.className, /\bsel\b/);
    assert.equal(card.props['aria-current'], true);
    card.props.onOpen();
    const button = card.props.action;
    assert.equal(button.children[0], label);
    button.props.onClick({ stopPropagation: () => calls.push(['detener']) });
    assert.deepEqual(calls, [['elegir', row], ['detener'], ['continuar', 7, row]]);
  }
});

test('Sin acción al acompañar, al completar o sin permiso para diligenciar', () => {
  for (const options of [{ companion: true }, { state: 'COMPLETADO' }, { allowed: false }]) {
    assert.ok(!render(options).card.props.action);
  }
});

test('Semana usa el calendario de Inicio durante la carga y abre la ficha del inspector', () => {
  const rows = [{ _idx: 9 }];
  for (const loading of [true, false]) {
    const data = loading ? [] : rows;
    const state = [data, loading, '', 'semana', null, 20, false, 0];
    let opened;
    const context = {
      React: {
        createElement: (type, props, ...children) => ({ type, props, children }),
        useState: () => [state.shift(), () => {}],
        useEffect: () => {}, useMemo: fn => fn(),
      },
      window: { abrirVisitaDetail: f => { opened = f; } },
      Icon: { ChevronLeft: 'left', ChevronRight: 'right' },
      useSitio: () => [state.shift(), () => {}],
      SemanaInicio: 'SemanaInicio', AvisoEspera: 'AvisoEspera',
      veTodasLasVisitas: () => false, useEscalera: () => 0,
      agruparMisVisitas: () => ({ hechas: [] }), mesesMisVisitas: () => [],
      pendientesMisVisitas: () => ({ lista: [] }),
      rangoSemana: () => ({ dias: [] }), textoRangoSemana: () => '',
    };
    vm.runInNewContext(code, context);
    const screen = context.MisVisitasScreen({ usuario: { usuario: 'ana' } });
    const week = screen.children.flatMap(node => node?.children || [])
      .find(node => node?.type === 'SemanaInicio').props;
    assert.equal(week.cargando, loading);
    assert.equal(week.datos, data);
    assert.equal(week.esAdmin, false);
    assert.equal(week.miNombre, 'ANA');
    week.onAbrir(rows[0]);
    assert.equal(opened, rows[0]);
  }
});
