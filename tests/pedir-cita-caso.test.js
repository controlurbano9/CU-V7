'use strict';
// «Pedir cita» busca el caso por expediente, radicado, orden, dirección o nombre (2026-12-23).
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../utils.js');
const P = require('../procesos-logica.js');

const HOY = '23/12/2026';
const vistas = P.procViews({
  procesos: [
    { ID: 'P1', TIPO: 'Proceso', CARPETA: '2315', RADICADO: '20261094354', NUMERO_ORDEN: '2026-09-311', DIRECCION_OBRA: 'Carrera 44 No. 20E - 56', SUSTANCIADOR: 'Juanse Pinzón' },
    { ID: 'P2', TIPO: 'Proceso', CARPETA: '2400', RADICADO: '20261111111', DIRECCION_OBRA: 'CL 50 # 32-10' },
    { ID: 'P3', TIPO: 'Proceso', CARPETA: '2401', RADICADO: '20261111111', DIRECCION_OBRA: 'CL 50 # 40-22' },
    { ID: 'P4', TIPO: 'Remitido', CARPETA: '', RADICADO: '20262222222', DIRECCION_OBRA: 'CL 1 # 1-1' }
  ],
  actuaciones: { P1: [
    { ID: 'A1', TIPO: 'Audiencia', FECHA: '15/10/2026', HORA: '2:00PM' },
    { ID: 'A2', TIPO: 'Audiencia', FECHA: '23/11/2026', HORA: '3:00PM', RESULTADO: 'Reprogramada' }] },
  personas: { P1: [{ ID: 'x', ROL: 'Presunto infractor', NOMBRE: 'ANA PRUEBA GÓMEZ' }] }
}, U.parsearFecha(HOY));
const filas = [
  { _idx: 2, RADICADO: 'OFICIO-2026-09-311', 'N° ORDEN DE POLICIA': '2026-09-311', 'DIRECCION INFRACCION': 'CR 44 N 20E-56' },
  { _idx: 3, RADICADO: '20263333333', 'DIRECCION INFRACCION': 'CL 60 # 45-10' }
];
const buscar = t => P.procBuscarCasosCita(filas, vistas, t);
const escrito = t => P.procCasoEscrito(buscar(t), t);

test('por expediente sale el proceso, con su radicado, su orden y su última audiencia', () => {
  for (const t of ['2315', 'Exp. 2315', 'exp 2315']) {
    const c = buscar(t)[0];
    assert.equal(c.idProceso, 'P1', t);
    assert.equal(c.radicado, '20261094354');
    assert.equal(c.ordenPolicia, '2026-09-311');
    assert.equal(c.exacto, 'exp');
    assert.equal(c.ultima.id, 'A2');
    assert.equal(c.proxima, null);
  }
});

test('un expediente escrito suelto no se toma por radicado: hay que elegir el caso', () => {
  assert.deepEqual(escrito('2315'), { caso: null, varios: false });
  assert.deepEqual(escrito('99999'), { caso: null, varios: false });
  assert.deepEqual(escrito('cualquier cosa'), { caso: null, varios: false });
});

test('por nombre y por dirección, escrita de otra forma', () => {
  assert.deepEqual(buscar('ana gomez').map(c => c.idProceso), ['P1']);
  assert.deepEqual(buscar('cr 44 20e-56').map(c => c.idProceso), ['P1']);
  assert.deepEqual(buscar('cl 60 45-10').map(c => c.radicado), ['20263333333']);
});

test('la visita cuyo caso ya tiene proceso sale una vez, como el proceso', () => {
  assert.deepEqual(buscar('OFICIO-2026-09-311').map(c => c.idProceso), ['P1']);
  assert.equal(escrito('2026-09-311').caso.idProceso, 'P1');
  assert.equal(escrito('20261094354').caso.expediente, '2315');
});

test('un radicado con dos expedientes hay que elegirlo', () => {
  assert.deepEqual(escrito('20261111111'), { caso: null, varios: true });
  assert.equal(buscar('20261111111').length, 2);
});

test('un radicado u orden completos que no están en la base se aceptan', () => {
  assert.equal(escrito('20269999999').caso.radicado, '20269999999');
  assert.equal(escrito('2026-09-999').caso.ordenPolicia, '2026-09-999');
});

test('lo remitido no sale y sin Procesos se busca solo en las visitas', () => {
  assert.equal(buscar('20262222222').length, 0);
  assert.deepEqual(P.procBuscarCasosCita(filas, [], '20263333333').map(c => c.exacto), ['caso']);
});

test('audienciasDelDiaMano: solo las citas de ese día, por hora', () => {
  const l = U.audienciasDelDiaMano([
    { estado: 'RESERVADO', fecha: '09/02/2027', hora: '2:00PM' }, { estado: 'RESERVADO', fecha: '09/02/2027', hora: '9:00AM' },
    { estado: 'LIBRE', fecha: '09/02/2027', hora: '8:00AM' }, { estado: 'RESERVADO', fecha: '10/02/2027', hora: '9:00AM' }], '2027-02-09');
  assert.deepEqual(l.map(c => c.hora), ['9:00AM', '2:00PM']);
});
