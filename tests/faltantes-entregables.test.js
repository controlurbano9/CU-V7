// ═══════════════════════════════════════════════════════════════
// tests/faltantes-entregables.test.js — una sola regla de qué falta.
//
// La cabecera del formulario (nueva-visita.jsx, _pendientesPanel) traía su
// propia copia de la regla y exigía el documento elegido sin aceptar el otro:
// con «Informe técnico» y el acta ya generada decía «Falta: Informe» mientras
// Buscar (entregablesFaltantes) decía «Lista para cerrar». Ahora los dos
// llaman a faltantesEntregables (utils.js). Estas pruebas cuidan que la
// función pura y la de la fila digan lo mismo en todos los casos.
//
// Regla vigente (decisión del usuario 2026-10-25): acta o informe, con uno
// basta; orden escaneada solo con N° de orden real; registro fotográfico
// siempre que la visita se documente con acta.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { faltantesEntregables, entregablesFaltantes } = require('../utils.js');

// La fila de BD equivalente a `p`, armada como la fila que lee
// entregablesFaltantes (y como el formulario arma `p` desde su borrador:
// _actaGeneradaD = LINK_XLSX_ACTA || LINK_PDF_ACTA, _hayOrdenReal = N/A no
// cuenta, igual que ordenPoliciaDe).
function filaDe(p, extra) {
  return Object.assign({
    'ESTADO VISITA': 'INICIADO',
    'DOCUMENTO_VISITA': p.documento,
    'LINK_XLSX_ACTA': p.tieneActa ? 'https://drive/x' : '',
    'LINK_DOCX_INFORME': p.tieneInforme ? 'https://drive/i' : '',
    'N° ORDEN DE POLICIA': p.ordenRelevante ? '2026-12-015' : 'N/A',
    'LINK_ORDEN_POLICIA': p.ordenEscaneada ? 'https://drive/o' : '',
    'LINK_REGISTRO_FOTOS': p.tieneRF ? 'https://drive/rf' : '',
  }, extra || {});
}

// Las 8 combinaciones con el registro fotográfico presente y sin orden.
const COMBINACIONES = [
  // documento, acta, informe → lo que falta
  ['ACTA',    false, false, ['Acta']],
  ['ACTA',    true,  false, []],
  ['ACTA',    false, true,  []],
  ['ACTA',    true,  true,  []],
  ['INFORME', false, false, ['Informe']],
  ['INFORME', true,  false, []],
  ['INFORME', false, true,  []],
  ['INFORME', true,  true,  []],
];

test('faltantesEntregables: las 8 combinaciones de documento × acta × informe, con registro y sin orden', () => {
  for (const [documento, tieneActa, tieneInforme, esperado] of COMBINACIONES) {
    const p = { documento, tieneActa, tieneInforme, ordenRelevante: false, ordenEscaneada: false, tieneRF: true };
    assert.deepEqual(faltantesEntregables(p), esperado, `${documento} · acta ${tieneActa} · informe ${tieneInforme}`);
  }
});

test('faltantesEntregables y entregablesFaltantes dan lo mismo en las 8 combinaciones (con y sin orden, con y sin registro)', () => {
  for (const [documento, tieneActa, tieneInforme] of COMBINACIONES) {
    for (const ordenRelevante of [false, true]) {
      for (const tieneRF of [false, true]) {
        const p = { documento, tieneActa, tieneInforme, ordenRelevante, ordenEscaneada: false, tieneRF };
        assert.deepEqual(faltantesEntregables(p), entregablesFaltantes(filaDe(p)),
          `${documento} · acta ${tieneActa} · informe ${tieneInforme} · orden ${ordenRelevante} · rf ${tieneRF}`);
      }
    }
  }
});

test('con INFORME elegido y solo el acta: nada falta (el acta también documenta la visita)', () => {
  const p = { documento: 'INFORME', tieneActa: true, tieneInforme: false, ordenRelevante: false, ordenEscaneada: false, tieneRF: true };
  assert.deepEqual(faltantesEntregables(p), []);
  // Es el caso del fallo: antes el panel decía «Falta: Informe».
  assert.deepEqual(entregablesFaltantes(filaDe(p)), []);
  // Con la fila tal como la pinta el formulario al elegir informe: el acta
  // en Sheet cuenta; en PDF también.
  assert.deepEqual(entregablesFaltantes(filaDe(p, { 'LINK_XLSX_ACTA': '', 'LINK_PDF_ACTA': 'https://drive/p' })), []);
});

test('con ACTA elegido y solo el informe: nada falta (con uno de los dos basta)', () => {
  const p = { documento: 'ACTA', tieneActa: false, tieneInforme: true, ordenRelevante: false, ordenEscaneada: false, tieneRF: true };
  assert.deepEqual(faltantesEntregables(p), []);
  assert.deepEqual(entregablesFaltantes(filaDe(p)), []);
});

test('orden escaneada: solo con N° de orden real, después del documento, y en ambos modos', () => {
  const base = { tieneActa: true, tieneInforme: false, tieneRF: true };
  assert.deepEqual(faltantesEntregables({ ...base, documento: 'ACTA', ordenRelevante: true, ordenEscaneada: false }), ['Orden escaneada']);
  assert.deepEqual(faltantesEntregables({ ...base, documento: 'ACTA', ordenRelevante: true, ordenEscaneada: true }), []);
  assert.deepEqual(faltantesEntregables({ ...base, documento: 'ACTA', ordenRelevante: false, ordenEscaneada: false }), []);
  assert.deepEqual(faltantesEntregables({ ...base, documento: 'INFORME', ordenRelevante: true, ordenEscaneada: false }), ['Orden escaneada']);
  assert.deepEqual(faltantesEntregables({ ...base, documento: 'INFORME', ordenRelevante: true, ordenEscaneada: true }), []);
  // Sin documento y sin orden escaneada: la orden va después de «Informe» / «Acta».
  assert.deepEqual(faltantesEntregables({ documento: 'INFORME', tieneActa: false, tieneInforme: false, ordenRelevante: true, ordenEscaneada: false, tieneRF: true }),
    ['Informe', 'Orden escaneada']);
  assert.deepEqual(faltantesEntregables({ documento: 'ACTA', tieneActa: false, tieneInforme: false, ordenRelevante: true, ordenEscaneada: false, tieneRF: true }),
    ['Acta', 'Orden escaneada']);
});

test('orden escaneada: «N/A» no es un N° real, igual en la fila y en los datos sueltos', () => {
  const p = { documento: 'ACTA', tieneActa: true, tieneInforme: false, ordenRelevante: false, ordenEscaneada: false, tieneRF: true };
  assert.deepEqual(entregablesFaltantes(filaDe(p)), []);
  assert.deepEqual(entregablesFaltantes(filaDe(p, { 'N° ORDEN DE POLICIA': 'NO APLICA' })), []);
  // La columna sin el símbolo también cuenta.
  assert.deepEqual(entregablesFaltantes(filaDe(p, { 'N° ORDEN DE POLICIA': '', 'N ORDEN DE POLICIA': '2026-12-015' })),
    ['Orden escaneada']);
});

test('registro fotográfico: se pide con acta (al final), nunca con informe', () => {
  assert.deepEqual(faltantesEntregables({ documento: 'ACTA', tieneActa: true, tieneInforme: false, ordenRelevante: true, ordenEscaneada: false, tieneRF: false }),
    ['Orden escaneada', 'Registro fotográfico']);
  assert.deepEqual(faltantesEntregables({ documento: 'INFORME', tieneActa: false, tieneInforme: true, ordenRelevante: false, ordenEscaneada: false, tieneRF: false }),
    []);
  // Documentada con acta aunque el modo sea informe: el registro tampoco se pide.
  assert.deepEqual(faltantesEntregables({ documento: 'INFORME', tieneActa: true, tieneInforme: false, ordenRelevante: false, ordenEscaneada: false, tieneRF: false }),
    []);
});

test('documento vacío o desconocido es acta', () => {
  const p = { tieneActa: false, tieneInforme: false, ordenRelevante: false, ordenEscaneada: false, tieneRF: false };
  assert.deepEqual(faltantesEntregables({ ...p, documento: 'ACTA' }), faltantesEntregables({ ...p, documento: '' }));
  assert.deepEqual(entregablesFaltantes({ 'ESTADO VISITA': 'INICIADO' }), ['Acta', 'Registro fotográfico']);
});

test('entregablesFaltantes no cambia: solo aplica a las iniciadas', () => {
  assert.deepEqual(entregablesFaltantes({ 'ESTADO VISITA': 'ASIGNADO' }), []);
  assert.deepEqual(entregablesFaltantes({ 'ESTADO VISITA': 'COMPLETADO' }), []);
  assert.deepEqual(entregablesFaltantes(null), []);
});

test('faltantesEntregables es pura: no toca los datos que recibe', () => {
  const p = Object.freeze({ documento: 'ACTA', tieneActa: false, tieneInforme: false, ordenRelevante: true, ordenEscaneada: false, tieneRF: false });
  assert.deepEqual(faltantesEntregables(p), ['Acta', 'Orden escaneada', 'Registro fotográfico']);
});
