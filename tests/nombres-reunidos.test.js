// Buscar y Procesos reúnen los nombres escritos a mano (2026-12-31).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const U = require('../utils.js');
const P = require('../procesos-logica.js');

const caso = v => U.prepararCasoBuscar({ 'VISITADOR(ES)': v, 'ESTADO VISITA': 'COMPLETADO' }, null, new Date());
const S = o => Object.assign(U.filtrosBuscarVacios(), o);
const EQUIPO = ['DANIEL PRUEBA', 'VICTOR MARIN'];

test('Buscar: el nombre del equipo trae todas las formas en que se escribió', () => {
  const casos = U.reunirVisitadoresBuscar(['Daniel', 'DANEL', 'Daniel Prueba', 'Victor / Daniel', 'Victor', 'Pedro Gil', ''].map(caso), EQUIPO);
  const n = v => casos.filter(c => U.pasaBuscar(c, S({ visitador: [v] }))).length;
  assert.equal(n('DANIEL PRUEBA'), 4);
  assert.equal(n('VICTOR MARIN'), 2);
  assert.equal(n('OTROS'), 1);
  assert.equal(n('DANEL'), 1, 'una vista guardada con el nombre de la hoja sigue sirviendo');
  assert.equal(casos.filter(c => U.pasaBuscar(c, S({ mias: true, yo: 'DANIEL PRUEBA' }))).length, 4);
  assert.deepEqual(casos[1].vis, ['DANEL'], 'lo de la hoja no se toca');
});

test('Buscar: sin la lista del equipo todo sigue como está escrito', () => {
  const casos = U.reunirVisitadoresBuscar([caso('Danel')], []);
  assert.deepEqual(casos[0].personas, ['DANEL']);
  assert.equal(U.visitaDeBuscar(caso('Danel'), 'DANEL'), true);
});

test('Procesos: la carpeta se filtra por persona o lugar, no por cómo se escribió', () => {
  const vistas = ['Archivo', 'ARCHIVO', 'Archivo central', 'victor', 'Víctor', 'con Victor Marin', 'Jurídica', 'JURIDICA', 'Jurídica', '']
    .map((carpetaEn, id) => ({ id, tipo: 'Proceso', carpetaEn }));
  const gente = ['Daniel Prueba', 'Victor Marin'];
  const lugares = P.procLugaresCarpeta(vistas, gente);
  assert.deepEqual(P.procOpcionesCarpeta(vistas, lugares, gente), [
    { nombre: 'Archivo', n: 2 }, { nombre: 'Victor Marin', n: 3 }, { nombre: 'Archivo central', n: 1 }, { nombre: 'Jurídica', n: 3 }]);
  const n = carpeta => P.procFiltrar(vistas, { carpeta }, '31/12/2026', lugares).length;
  assert.equal(n('Victor Marin'), 3);
  assert.equal(n('victor'), 3, 'un filtro recordado de antes');
  assert.equal(n('Archivo'), 2);
  assert.equal(P.procFiltrar(vistas, { carpeta: 'Archivo' }, '31/12/2026').length, 1, 'sin lugares, como está escrito');
});
