'use strict';
// Un mismo caso inventado sale con el mismo texto en Buscar (coincideBuscar), Nueva visita (buscarCasos),
// Pedir cita (procBuscarCasosCita) y la lista de Procesos (procFiltrar) (2026-12-29).
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../utils.js');
const P = require('../procesos-logica.js');

const HOY = '29/12/2026';
// El caso A y tres que se le parecen: B es otra placa de la misma vía que contiene la escrita (23-101),
// C otra orden del mismo año, D otra placa que no la contiene (23-19).
const proceso = (id, carpeta, rad, orden, dir) => ({ ID: id, TIPO: 'Proceso', CARPETA: carpeta, RADICADO: rad, NUMERO_ORDEN: orden, DIRECCION_OBRA: dir });
const fila = (idx, rad, exp, orden, dir) => ({ _idx: idx, RADICADO: rad, EXPEDIENTE: exp, 'N° ORDEN DE POLICIA': orden, 'DIRECCION INFRACCION': dir });
const filas = [
  fila(1, '2025-007730', '2315', '2026-09-015', 'CL 45 # 23-10'),
  fila(2, '20250077301', '2400', '2026-09-016', 'CL 45 # 23-101'),
  fila(3, '20250077302', '2401', '2026-09-016', 'CL 45 # 30-10'),
  fila(4, '20250077303', '2402', '2026-09-017', 'CL 45 # 23-19')
];
const vistas = P.procViews({ procesos: [
  proceso('A', '2315', '2025-007730', '2026-09-015', 'CL 45 # 23-10'),
  proceso('B', '2400', '20250077301', '2026-09-016', 'CL 45 # 23-101'),
  proceso('C', '2401', '20250077302', '2026-09-016', 'CL 45 # 30-10'),
  proceso('D', '2402', '20250077303', '2026-09-017', 'CL 45 # 23-19')
], actuaciones: {}, personas: {} }, U.parsearFecha(HOY));
const casoA = U.prepararCasoBuscar(filas[0]);

// ¿El texto `t` trae el caso A en cada buscador?
const buscadores = {
  coincideBuscar: t => !!U.coincideBuscar(casoA, t),
  buscarCasos: t => U.buscarCasos(filas, t).casos.some(c => c.visitas.indexOf(filas[0]) >= 0),
  procBuscarCasosCita: t => P.procBuscarCasosCita(filas, vistas, t).some(c => c.idProceso === 'A'),
  procFiltrar: t => P.procFiltrar(vistas, { q: t }, HOY).some(v => v.id === 'A')
};
const textos = [
  '2025007730', '2025-007730',                                  // radicado sin y con guion
  'calle 45 23 10', 'cl 45 23-10', 'CL 45 # 23-10', 'CLL 45 No. 23-10',   // dirección de cuatro formas
  '2026-9-15', '2026-09-015', 'OFICIO-2026-9-15',              // orden sin y con ceros
  '2315', 'Exp. 2315', 'exp 2315', 'Expediente 2315'           // expediente solo y con el prefijo
];

test('el mismo texto trae el mismo caso en los cuatro buscadores', () => {
  for (const t of textos) {
    for (const [nombre, busca] of Object.entries(buscadores)) assert.equal(busca(t), true, `${nombre} con «${t}»`);
  }
});

test('otra placa de la misma vía y otra orden del mismo año no lo traen', () => {
  for (const t of ['CL 45 # 23-19', 'cl 45 23-19', '2026-9-16', '2026-09-016']) {
    for (const [nombre, busca] of Object.entries(buscadores)) assert.equal(busca(t), false, `${nombre} con «${t}»`);
  }
});

test('una dirección que contiene lo escrito sí sale (búsqueda parcial) en los cuatro', () => {
  const traeB = {
    coincideBuscar: t => !!U.coincideBuscar(U.prepararCasoBuscar(filas[1]), t),
    buscarCasos: t => U.buscarCasos(filas, t).casos.some(c => c.visitas.indexOf(filas[1]) >= 0),
    procBuscarCasosCita: t => P.procBuscarCasosCita(filas, vistas, t).some(c => c.idProceso === 'B'),
    procFiltrar: t => P.procFiltrar(vistas, { q: t }, HOY).some(v => v.id === 'B')
  };
  for (const t of ['CL 45 # 23-10', 'cl 45 23-10']) {
    for (const [nombre, busca] of Object.entries(traeB)) assert.equal(busca(t), true, `${nombre} con «${t}»`);
  }
});

test('un número suelto sigue trayendo lo mismo que hoy en Procesos', () => {
  assert.equal(buscadores.procFiltrar('2399'), false, 'no es el consecutivo de ninguna orden');
  assert.equal(buscadores.procFiltrar('015'), true, 'pero sigue estando dentro del texto de la orden');
  assert.equal(buscadores.procFiltrar('15'), true);
});

test('«Exp. 231» no trae el 2315 en ningún buscador', () => {
  for (const t of ['Exp. 231', 'exp231', 'Expediente 231']) {
    for (const [nombre, busca] of Object.entries(buscadores)) assert.equal(busca(t), false, `${nombre} con «${t}»`);
  }
});

test('«2315» sigue trayendo el 2315 en los cuatro buscadores', () => {
  for (const [nombre, busca] of Object.entries(buscadores)) assert.equal(busca('2315'), true, `${nombre} con «2315»`);
});
