'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { cuandoFicha, visitaAnteriorFicha, direccionFicha } = require('../utils.js');

const today = new Date(2026, 11, 23, 23, 59);
const assigned = {
  'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '2026-12-23',
  'VISITADOR(ES)': 'ANA RUIZ', 'FECHA RADICADO': '24/10/2026'
};
const scheduled = { rotulo: 'Cuándo', valor: 'Hoy', detalle: 'Miércoles 23 de diciembre' };
const filed = { rotulo: 'Radicada', valor: '24 oct 2026', detalle: '' };
const visited = { rotulo: 'Visitada', valor: '12 nov 2026', detalle: '' };

test('Cuándo usa el día local y muestra la hora solo en inspecciones al lugar', () => {
  const row = { ...assigned, HORA_PROGRAMADA: '09:00:00' };
  assert.deepEqual(cuandoFicha(row, today), scheduled);
  assert.equal(cuandoFicha(row, '22/12/2026').valor, 'Mañana');
  assert.equal(cuandoFicha(row, '24/12/2026').valor, 'Ayer');
  assert.equal(cuandoFicha(row, '20/12/2026').valor, 'Mié 23 dic');
  assert.deepEqual(cuandoFicha(row, '01/01/2027'), {
    rotulo: 'Cuándo', valor: 'Mié 23 dic 2026', detalle: ''
  });
  assert.deepEqual(cuandoFicha({ ...row, DILIGENCIA: 'Inspección al lugar' }, today),
    { ...scheduled, valor: 'Hoy · 9:00' });
});

test('Una pendiente requiere inspector y fecha para aparecer asignada', () => {
  const row = { ...assigned, 'ESTADO VISITA': 'PENDIENTE' };
  assert.deepEqual(cuandoFicha(row, today), scheduled);
  assert.deepEqual(cuandoFicha({ ...row, 'VISITADOR(ES)': '' }, today), filed);
  assert.deepEqual(cuandoFicha({ ...row, 'FECHA ASIGNACION VISITA': '' }, today), filed);
  assert.equal(cuandoFicha({ ...row, RADICADO: 'oficio-12', 'VISITADOR(ES)': '' }, today), null);
});

test('Visitada prima sobre asignación y radicación. Solo la completada muestra devolución válida', () => {
  for (const state of ['INICIADA', 'COMPLETADO', 'CERRADO']) {
    const row = { ...assigned, 'ESTADO VISITA': state, 'FECHA DEVOLUCION': '14/11/2026' };
    assert.deepEqual(cuandoFicha(row, today), state === 'CERRADO' ? filed : scheduled);
    row['FECHA DE VISITA'] = '12/11/2026 · 15:00';
    assert.deepEqual(cuandoFicha(row, today), state === 'COMPLETADO'
      ? { ...visited, detalle: 'Completada el 14 nov 2026' } : visited);
    for (const date of ['31/02/2026', '2026-02-31', 'pendiente', '']) {
      assert.deepEqual(cuandoFicha({ ...row, 'FECHA DEVOLUCION': date }, today), visited);
    }
  }
  assert.equal(cuandoFicha(null, today), null);
  assert.equal(cuandoFicha({ ...assigned, 'FECHA ASIGNACION VISITA': 'ilegible' }, today), null);
  assert.equal(cuandoFicha({ 'ESTADO VISITA': 'CERRADO' }, today), null);
});

const current = {
  RADICADO: 'PQ 123', 'DIRECCION INFRACCION': 'CL 40 # 59-23',
  'ESTADO VISITA': 'INICIADO', 'N° VISITA': 2, 'FECHA DE VISITA': '23/12/2026', _idx: 12
};
const first = {
  RADICADO: 'pq123', DIRECCION: 'CL 40 # 59-23 AP 301',
  'ESTADO VISITA': 'COMPLETADA', 'N° VISITA': 1, 'FECHA DE VISITA': '2026-11-03',
  'VISITADOR(ES)': 'ANA RUIZ / LUIS VEGA', _idx: 10,
  'ACTUACION / OBSERVACIONES': '  Se revisó la obra.\n══CONCLUSIONES══\nNo mostrar',
  'TIPO DE INFRACCION': 'A2: Diferente a lo aprobado | Otro'
};

test('La visita 2 ve solo la 1 del mismo radicado y placa, sin conclusiones', () => {
  const rows = Object.freeze([
    { ...first, _idx: 13, 'N° VISITA': 3 }, current, first,
    { ...first, _idx: 14, RADICADO: 'PQ124' }, { ...first, _idx: 15, DIRECCION: 'CL 40 # 59-25' },
    { ...first, _idx: 16, 'ESTADO VISITA': 'INICIADO' }, { ...first, _idx: current._idx },
    { ...first, _idx: 17, 'FECHA DE VISITA': '24/12/2026' }
  ]);
  assert.deepEqual(visitaAnteriorFicha(current, rows), {
    f: first, fecha: '03/11/2026', inspector: 'Ana Ruiz', texto: 'Se revisó la obra.',
    contravencion: 'A2: Desconociendo la licencia | Otro'
  });
});

test('Orden por número y luego fecha incluso si falta la fila actual en la lista', () => {
  const second = { ...first, _idx: 11, 'N° VISITA': 2 };
  const later = { ...second, _idx: 9, 'FECHA DE VISITA': '04/11/2026' };
  const row = { ...current, 'N° VISITA': 3 };
  assert.equal(visitaAnteriorFicha(row, [later, first, second]).f, later);
  assert.equal(visitaAnteriorFicha(row, [second, first, later]).f, later);
  assert.equal(visitaAnteriorFicha({ ...row, 'N° VISITA': '' }, [second, first]).f, second);
  const pending = { RADICADO: current.RADICADO, 'ESTADO VISITA': 'PENDIENTE', _idx: 12 };
  assert.equal(visitaAnteriorFicha(pending, [{ ...first, _idx: 13 }]), null);
  assert.equal(visitaAnteriorFicha(pending, [first]).f, first);
});

test('Solo para casos identificables y visitas vivas', () => {
  assert.equal(visitaAnteriorFicha(current), null);
  assert.equal(visitaAnteriorFicha(null, [first]), null);
  assert.equal(visitaAnteriorFicha(current, [null, current]), null);
  for (const state of ['CERRADO', 'COMPLETADO']) {
    assert.equal(visitaAnteriorFicha({ ...current, 'ESTADO VISITA': state }, [first]), null);
  }
  for (const RADICADO of ['', 'S/N', 'LAT 6.33']) {
    assert.equal(visitaAnteriorFicha({ ...current, RADICADO }, [{ ...first, RADICADO }]), null);
  }
});

test('Una conclusión sola o una carpeta no bastan. Cada documento sí basta', () => {
  const empty = { ...first, 'ACTUACION / OBSERVACIONES': '\n══CONCLUSIONES══\nFin', LINK_DRIVE: 'carpeta' };
  assert.equal(visitaAnteriorFicha(current, [empty]), null);
  assert.equal(visitaAnteriorFicha(current, [{ ...empty, 'ACTUACION / OBSERVACIONES': '══CONCLUSIONES══\r\nFin' }]), null);
  for (const key of ['LINK_PDF_ACTA', 'LINK_XLSX_ACTA', 'LINK_DOCX_INFORME', 'LINK_INFORME_F43',
    'LINK_ORDEN_POLICIA', 'LINK_REGISTRO_FOTOS']) {
    const row = { ...empty, [key]: 'documento' };
    assert.equal(visitaAnteriorFicha(current, [row]).texto, '');
  }
});

test('La placa urbana se muestra con numeral y conserva la vía y el complemento', () => {
  assert.equal(direccionFicha('CL 40 N 59DD 23'), 'CL 40 # 59DD-23');
  assert.equal(direccionFicha('CL 40 N°59DD-23'), 'CL 40 # 59DD-23');
  assert.equal(direccionFicha('AVENIDA 38A N 42EB-43'), 'AVENIDA 38A # 42EB-43');
  for (const marker of ['N', 'N°', 'No.', 'Nro', 'nro.']) {
    assert.equal(direccionFicha('CR 52 ' + marker + ' 64-134 AP 301'), 'CR 52 # 64-134 AP 301');
  }
  for (const address of ['CL 50 N # 20-10', 'CR 45 N 20', 'VEREDA N 20 10', 'FINCA CL 40 N 59 23',
    'CL 40 N 59 23 # 301', '4.6, -74.08', '', null]) {
    assert.equal(direccionFicha(address), address);
  }
  assert.equal(direccionFicha('6.3456, -75.5612'), 'Punto GPS');
});

test('La placa sin guion se completa solo al mostrar', () => {
  assert.equal(direccionFicha('CL 24A # 58DD 67'), 'CL 24A # 58DD-67');
  assert.equal(direccionFicha('CL 24A # 58DD 67 AP 301'), 'CL 24A # 58DD-67 AP 301');
  assert.equal(direccionFicha('CL 24A # 58DD-67 201'), 'CL 24A # 58DD-67 201');
  assert.equal(direccionFicha('CL 24A # 58 INTERIOR 2'), 'CL 24A # 58 INTERIOR 2');
});

test('Los datos del expediente: la audiencia que viene manda sobre la última', () => {
  const { procDatosCaso } = require('../procesos-logica.js');
  const v = { tipo: 'Proceso', estado: 'Abierto', decision: [], rec: [{ tipo: 'Audiencia', fecha: '07/12/2026', resultado: '' }] };
  assert.deepEqual(procDatosCaso(v, '23/12/2026'),
    { estado: 'Abierto', decision: '', audiencia: { fecha: '07/12/2026', proxima: false, resultado: 'Sin resultado' } });
  v.rec.push({ tipo: 'Audiencia', fecha: '10/02/2027', prox: true });
  assert.equal(procDatosCaso(v, '23/12/2026').audiencia.fecha, '10/02/2027');
});
