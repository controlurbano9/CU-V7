// ═══════════════════════════════════════════════════════════════
// tests/inicio-maqueta.test.js — Inicio con el diseño de la maqueta
// (2026-12-18, decisiones del 2026-12-17): la tarjeta grande de Inicio.
//
// Lo que se puede romper: que el rango de la semana pierda el mes largo o
// el año al cruzar de año, que dos personas del equipo compartan color o una
// cambie de color entre pantallas, que una visita sin hora diga una, o que una
// audiencia del bloque no aparezca en su día o abra una cita que no es.
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  textoRangoSemana, tituloDiaSemana, pluralEs, colorResponsable, COLORES_RESPONSABLE,
  horaSemanaVisita, resumenAudiencia, audienciasSemana, sustanciadoresDeCupos, saltarDiaSemana,
  rangoSemana, normNombreAudiencias
} = require('../utils.js');

const HOY = new Date(2026, 11, 17); // jueves 17/12/2026

// ── textoRangoSemana ───────────────────────────────────────────

test('textoRangoSemana — mismo mes: «14 – 18 de diciembre»', () => {
  assert.equal(textoRangoSemana(rangoSemana(HOY, 0).dias, HOY), '14 – 18 de diciembre');
});

test('textoRangoSemana — cruza de mes: «30 de noviembre – 4 de diciembre»', () => {
  const dias = rangoSemana(new Date(2026, 11, 3), 0).dias; // jue 3/12/2026
  assert.deepEqual(dias.map(d => d.getDate()), [30, 1, 2, 3, 4]);
  assert.equal(textoRangoSemana(dias, HOY), '30 de noviembre – 4 de diciembre');
});

test('textoRangoSemana — semana de otro año: lo dice al final, una sola vez', () => {
  const dias = rangoSemana(new Date(2027, 0, 7), 0).dias; // jue 7/1/2027
  assert.equal(textoRangoSemana(dias, HOY), '4 – 8 de enero de 2027');
  // Cruzando año: el año es el del viernes.
  const cruce = rangoSemana(new Date(2026, 11, 31), 0).dias.map((d, i) => i === 4 ? new Date(2027, 0, 1) : d);
  assert.equal(textoRangoSemana(cruce, HOY), '28 de diciembre – 1 de enero de 2027');
});

test('textoRangoSemana — sin días, nada', () => {
  assert.equal(textoRangoSemana([], HOY), '');
  assert.equal(textoRangoSemana(null, HOY), '');
});

// ── tituloDiaSemana · pluralEs ─────────────────────────────────

test('tituloDiaSemana — «Jueves 17 de diciembre» con la primera en mayúscula', () => {
  assert.equal(tituloDiaSemana(new Date(2026, 11, 17)), 'Jueves 17 de diciembre');
  assert.equal(tituloDiaSemana(new Date(2026, 11, 21)), 'Lunes 21 de diciembre');
  assert.equal(tituloDiaSemana(null), '');
});

test('pluralEs — «1 visita», «3 visitas», «0 citas»', () => {
  assert.equal(pluralEs(1, 'visita', 'visitas'), '1 visita');
  assert.equal(pluralEs(3, 'visita', 'visitas'), '3 visitas');
  assert.equal(pluralEs(0, 'cita', 'citas'), '0 citas');
});

// ── colorResponsable ───────────────────────────────────────────

test('colorResponsable — se decide por el primer nombre, sin tildes ni mayúsculas', () => {
  assert.equal(COLORES_RESPONSABLE.length, 6);
  // Juanse y Juan (Sebastián) son la misma persona, escrita como sea.
  assert.equal(colorResponsable('Juanse Pinzon'), 3);
  assert.equal(colorResponsable('JUAN SEBASTIAN PINZON GAONA'), 3);
  assert.equal(colorResponsable('juanse'), 3);
  assert.equal(colorResponsable('Víctor'), 5);
  assert.equal(colorResponsable('VICTOR'), 5);
  assert.equal(colorResponsable(' víctor  quiroz '), 5);
});

test('colorResponsable — un segundo argumento ya no cambia nada (cada pantalla pasaba una lista distinta)', () => {
  assert.equal(colorResponsable('DANIEL PEDRAZA', ['ALEJANDRO HENAO', 'DANIEL PEDRAZA']), 2);
  assert.equal(colorResponsable('DANIEL PEDRAZA', ['DANIEL PEDRAZA']), 2);
  assert.equal(colorResponsable('DANIEL PEDRAZA', []), colorResponsable('DANIEL PEDRAZA'));
  assert.equal(colorResponsable('DANIEL PEDRAZA', undefined), colorResponsable('daniel pedraza'));
});

test('colorResponsable — las seis personas fijas dan seis colores distintos: inspectores 0-2, sustanciadores 3-5', () => {
  const fijos = { ALEJANDRO: 0, MAURICIO: 1, DANIEL: 2, JUANSE: 3, PATRICIA: 4, VICTOR: 5 };
  const valores = Object.keys(fijos).map(n => colorResponsable(n));
  assert.deepEqual(valores, Object.values(fijos));
  assert.equal(new Set(valores).size, 6);
  // Alias de la tabla.
  assert.equal(colorResponsable('CARLOS'), 2);
  assert.equal(colorResponsable('JUAN'), 3);
});

test('colorResponsable — quien no está en la tabla tiene un color fijo por su primer nombre', () => {
  const a = colorResponsable('LAURA');
  assert.ok(Number.isInteger(a) && a >= 0 && a < 6);
  assert.equal(colorResponsable('LAURA ORTIZ'), a, 'corto o completo, lo mismo');
  assert.equal(colorResponsable('Laura Ortiz'), a);
  assert.notEqual(colorResponsable('LAURA'), -1);
  // Una clave que ya existe en Object.prototype no rompe la consulta a la tabla.
  const c = colorResponsable('constructor');
  assert.ok(Number.isInteger(c) && c >= 0 && c < 6);
  assert.equal(colorResponsable('CONSTRUCTOR'), c);
  assert.ok(Number.isInteger(colorResponsable('toString')) && colorResponsable('toString') >= 0);
});

test('colorResponsable — sin nombre es «Por asignar» (-1)', () => {
  assert.equal(colorResponsable(''), -1);
  assert.equal(colorResponsable(null), -1);
  assert.equal(colorResponsable(undefined), -1);
  assert.equal(colorResponsable('   '), -1);
});

test('COLORES_RESPONSABLE — seis tintes; ninguno es de estado ni de acción', () => {
  assert.deepEqual(COLORES_RESPONSABLE, ['#7A4B6E', '#6427A0', '#787878', '#AC288D', '#995DCF', '#393939']);
  const vedados = ['#C8261E', '#1E7A46', '#1F5FBF', '#A35200', '#15140F', '#F2C200'];
  COLORES_RESPONSABLE.forEach(c => assert.ok(!vedados.includes(c), c));
});

test('COLORES_RESPONSABLE — styles.css trae los mismos seis tintes en --resp-0..5 y .svi-dueno-0..5', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  const vars = Array.from(css.matchAll(/--resp-(\d):\s*(#[0-9A-F]{6})/g));
  assert.deepEqual(vars.map(m => Number(m[1])), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(vars.map(m => m[2]), COLORES_RESPONSABLE);
  COLORES_RESPONSABLE.forEach((_, i) =>
    assert.ok(css.includes('.svi-dueno-' + i + ' { --owner-color: var(--resp-' + i + '); }'), 'falta .svi-dueno-' + i));
  // Las variables viejas de Inicio ya no existen.
  assert.ok(!/--home-(plum|teal|slate)/.test(css));
});

// ── horaSemanaVisita ───────────────────────────────────────────

test('horaSemanaVisita — solo la inspección al lugar lleva hora (HORA_PROGRAMADA)', () => {
  const inspeccion = { DILIGENCIA: 'Inspección al lugar', HORA_PROGRAMADA: '9:00AM' };
  assert.equal(horaSemanaVisita(inspeccion), '9:00');
  assert.equal(horaSemanaVisita({ DILIGENCIA: 'Inspección al lugar' }), '', 'sin hora en la fila');
  assert.equal(horaSemanaVisita({ 'ESTADO VISITA': 'ASIGNADO', HORA_PROGRAMADA: '2:00PM' }), '', 'una visita común no dice hora');
  assert.equal(horaSemanaVisita(null), '');
});

// ── resumenAudiencia ───────────────────────────────────────────

test('resumenAudiencia — hora bonita, ante el sustanciador, el caso y la dirección', () => {
  const r = resumenAudiencia({
    hora: '9:00AM', sustanciador: 'PATRICIA LOPEZ', direccion: 'CL 50 # 32-10',
    caso: { radicado: '20271034512', expediente: '2201' }, fuente: 'bloque', cupo: { idCupo: 'c1' }
  });
  assert.deepEqual(r, { hora: '9:00 a. m.', ante: 'Patricia Lopez', caso: 'Exp. 2201', direccion: 'CL 50 # 32-10', idCupo: 'c1', fuente: 'bloque' });
});

test('resumenAudiencia — sin expediente dice el radicado; con orden, la orden; sin sustanciador no dice ante quién', () => {
  assert.equal(resumenAudiencia({ caso: { radicado: '20271034512' }, fuente: 'visita' }).caso, '20271034512');
  assert.equal(resumenAudiencia({ caso: { expediente: 'NUEVO', ordenPolicia: '123' } }).caso, 'Orden 123');
  const v = resumenAudiencia({ hora: '2:00PM', caso: { radicado: '1' }, sustanciador: '', fuente: 'visita', fila: {} });
  assert.equal(v.ante, '');
  assert.equal(v.hora, '2:00 p. m.');
  assert.equal(v.idCupo, '', 'las citas anotadas en la visita no tienen cupo');
  assert.equal(resumenAudiencia(null).caso, '');
});

// ── audienciasSemana ───────────────────────────────────────────

function cupo(extra) {
  return Object.assign({
    idCupo: 'c1', fecha: '16/12/2026', hora: '9:00AM', sustanciador: 'PATRICIA LOPEZ', estado: 'RESERVADO',
    radicado: '20271034512', expediente: '2201', citado: 'Carlos Ramírez', reservadoPor: 'ALEJANDRO HERNANDEZ',
    direccion: 'CL 50 # 32-10'
  }, extra);
}

test('audienciasSemana — un arreglo por día, cada cita en su día y ordenadas por hora', () => {
  const dias = rangoSemana(HOY, 0).dias; // lun 14 … vie 18 de diciembre
  const cupos = [
    cupo({ idCupo: 'm2', fecha: '16/12/2026', hora: '2:00PM' }),   // miércoles
    cupo({ idCupo: 'm1', fecha: '16/12/2026', hora: '10:00AM' }),
    cupo({ idCupo: 'otra', fecha: '23/12/2026' }) // semana siguiente: no entra
  ];
  const porDia = audienciasSemana([], cupos, dias, {});
  assert.equal(porDia.length, 5);
  assert.deepEqual(porDia.map(l => l.length), [0, 0, 2, 0, 0]);
  assert.deepEqual(porDia[2].map(c => c.cupo.idCupo), ['m1', 'm2']);
  assert.equal(porDia[2][0].sustanciador, 'PATRICIA LOPEZ');
});

test('audienciasSemana — el sustanciador elegido filtra el bloque; la cita anotada en la visita sale sin él', () => {
  const dias = rangoSemana(HOY, 0).dias; // lun 14 … vie 18 de diciembre
  const cupos = [cupo({}), cupo({ idCupo: 'v', fecha: '16/12/2026', hora: '2:00PM', sustanciador: 'VICTOR QUIROZ' })];
  const filas = [{ _idx: 3, 'ESTADO VISITA': 'INICIADO', 'VISITADOR(ES)': 'DANIEL PEDRAZA', 'RADICADO': '20261090002',
    'FECHA CITACION': '18/12/2026 · 9:00 a. m.' }];   // viernes
  const todo = audienciasSemana(filas, cupos, dias, {});
  assert.deepEqual(todo.map(l => l.length), [0, 0, 2, 0, 1]);
  const solo = audienciasSemana(filas, cupos, dias, { sustanciador: normNombreAudiencias('Víctor Quiroz') });
  assert.deepEqual(solo.map(l => l.length), [0, 0, 1, 0, 0]);
  assert.equal(solo[2][0].cupo.idCupo, 'v');
  assert.equal(todo[4][0].fuente, 'visita');
});

test('audienciasSemana — sin cupos ni filas, cinco días vacíos', () => {
  assert.deepEqual(audienciasSemana(null, null, rangoSemana(HOY, 0).dias).map(l => l.length), [0, 0, 0, 0, 0]);
});

// ── sustanciadoresDeCupos ──────────────────────────────────────

test('sustanciadoresDeCupos — cada sustanciador una vez, sin tildes para comparar, vacíos fuera', () => {
  const lista = sustanciadoresDeCupos([
    cupo({}), cupo({ idCupo: 'b', sustanciador: 'Victor Quiroz' }),
    cupo({ idCupo: 'c', sustanciador: 'VÍCTOR QUIROZ' }), cupo({ idCupo: 'd', sustanciador: '' }), null
  ]);
  assert.deepEqual(lista, [{ nombre: 'PATRICIA LOPEZ', norm: 'PATRICIA LOPEZ' }, { nombre: 'Victor Quiroz', norm: 'VICTOR QUIROZ' }]);
  assert.deepEqual(sustanciadoresDeCupos(null), []);
});

// ── saltarDiaSemana ────────────────────────────────────────────

test('saltarDiaSemana — dentro de la semana se queda en ella', () => {
  assert.deepEqual(saltarDiaSemana(2, 1), { semana: 0, dia: 3 });
  assert.deepEqual(saltarDiaSemana(2, -1), { semana: 0, dia: 1 });
  assert.deepEqual(saltarDiaSemana(0, 0), { semana: 0, dia: 0 });
});

test('saltarDiaSemana — del lunes hacia atrás va al viernes anterior; del viernes hacia adelante, al lunes siguiente', () => {
  assert.deepEqual(saltarDiaSemana(0, -1), { semana: -1, dia: 4 });
  assert.deepEqual(saltarDiaSemana(4, 1), { semana: 1, dia: 0 });
});
