'use strict';
// Pruebas de las reglas puras de «Procesos» (../../procesos_reglas.js, en PROYECTO CODE).
// Se carga el archivo entero con vm, como bloqueos-agenda-backend.test.js.
// Los Date que devuelve vienen de otro contexto: se comparan por año/mes/día, no por instanceof.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PF = require('./procesos-fuente');
// Sin apps_script_unificado.js al lado (GitHub Actions, otra copia) estas pruebas se saltan.
if (!PF.hayBackend()) {
  test('reglas de Procesos (backend no disponible aquí)', { skip: 'falta apps_script_unificado.js' }, () => {});
  return;
}

function cargar() {
  const src = PF.fuente('procesos_reglas.js');
  const ctx = vm.createContext({});
  vm.runInContext(src, ctx, { filename: 'procesos_reglas.js' });
  return name => vm.runInContext(name, ctx);
}

const R = cargar();
const _procFecha = R('_procFecha');
const _procTexto = R('_procTexto');
const _procEsHabil = R('_procEsHabil');
const _procMasHabiles = R('_procMasHabiles');
const _procLlevaNumero = R('_procLlevaNumero');
const _procPideNumeroNuevo = R('_procPideNumeroNuevo');
const _procSiguienteNumero = R('_procSiguienteNumero');
const _procApelacionPendiente = R('_procApelacionPendiente');
const _procMotivoNoDuplicidad = R('_procMotivoNoDuplicidad');
const _procMedidasPermitidas = R('_procMedidasPermitidas');
const _procValidarDecision = R('_procValidarDecision');
const _procValidarActuaciones = R('_procValidarActuaciones');

const HOY = '14/12/2026'; // lunes

// aaaammdd de un Date de cualquier contexto, o null.
function dia(x) {
  if (Object.prototype.toString.call(x) !== '[object Date]' || isNaN(x.getTime())) return null;
  return x.getFullYear() * 10000 + (x.getMonth() + 1) * 100 + x.getDate();
}
function dmy(dd, mm, aaaa) { return aaaa * 10000 + mm * 100 + dd; }
// Los arreglos y objetos que devuelven las funciones vienen del contexto de vm (otro
// prototipo): para compararlos con deepEqual se pasan primero a objetos de este lado.
function igual(actual, esperado, msg) {
  assert.deepEqual(JSON.parse(JSON.stringify(actual === undefined ? null : actual)), esperado, msg);
}

// Un proceso que ya tiene decisión (la ejecutoria la exige).
const CON_DEC = { DECISION: 'Multa' };
function validar(proceso, guardadas, nuevas, hoy, opts) {
  return _procValidarActuaciones(proceso || {}, guardadas || [], nuevas, hoy || HOY, opts);
}

// ─────────────────────────────────────────────────────────────────────────────
// 1) Fechas
// ─────────────────────────────────────────────────────────────────────────────

test('_procFecha: dd/mm/aaaa válido → Date a mediodía', () => {
  const f = _procFecha('14/12/2026');
  assert.equal(dia(f), dmy(14, 12, 2026));
  assert.equal(f.getHours(), 12);
  assert.equal(f.getMinutes(), 0);
  assert.equal(dia(_procFecha(' 07/01/2026 ')), dmy(7, 1, 2026), 'recorta espacios');
  assert.equal(dia(_procFecha('29/02/2028')), dmy(29, 2, 2028), 'bisiesto');
});

test('_procFecha: 31/02 y 29/02 de un año no bisiesto → null', () => {
  assert.equal(_procFecha('31/02/2026'), null);
  assert.equal(_procFecha('29/02/2026'), null);
  assert.equal(_procFecha('31/04/2026'), null);
  assert.equal(_procFecha('00/01/2026'), null);
  assert.equal(dia(_procFecha('30/04/2026')), dmy(30, 4, 2026), 'abril sí tiene 30');
});

test('_procFecha: otro formato o vacío → null', () => {
  ['', null, undefined, '2026-12-14', '7/12/2026', '14-12-2026', '14/12/26', 'abc', 20261214, '14/12/2026 hola'].forEach(x => {
    assert.equal(_procFecha(x), null, String(x));
  });
});

test('_procFecha: acepta un Date y lo devuelve a mediodía del mismo día', () => {
  const f = _procFecha(new Date(2026, 11, 14, 3, 5));
  assert.equal(dia(f), dmy(14, 12, 2026));
  assert.equal(f.getHours(), 12);
  assert.equal(_procFecha(new Date(NaN)), null);
});

test('_procTexto: Date o texto → dd/mm/aaaa; si no, vacío', () => {
  assert.equal(_procTexto(new Date(2026, 11, 14, 12)), '14/12/2026');
  assert.equal(_procTexto('14/12/2026'), '14/12/2026');
  assert.equal(_procTexto(new Date(2026, 0, 7)), '07/01/2026');
  assert.equal(_procTexto('31/02/2026'), '');
  assert.equal(_procTexto(null), '');
});

// ─────────────────────────────────────────────────────────────────────────────
// 2) Días hábiles
// ─────────────────────────────────────────────────────────────────────────────

test('_procEsHabil: lunes a viernes sí, sábado y domingo no', () => {
  assert.equal(_procEsHabil('14/12/2026'), true, 'lunes');
  assert.equal(_procEsHabil('11/12/2026'), true, 'viernes');
  assert.equal(_procEsHabil('12/12/2026'), false, 'sábado');
  assert.equal(_procEsHabil('13/12/2026'), false, 'domingo');
  assert.equal(_procEsHabil(new Date(2026, 11, 14)), true, 'también con Date');
});

test('_procEsHabil: festivos (8/12/2026 y 13/07/2026 no son hábiles)', () => {
  assert.equal(_procEsHabil('08/12/2026'), false, 'Inmaculada (martes)');
  assert.equal(_procEsHabil('13/07/2026'), false, 'Virgen de Chiquinquirá trasladada (lunes)');
  assert.equal(_procEsHabil('14/07/2026'), true, 'el martes siguiente sí');
  assert.equal(_procEsHabil('01/01/2026'), false, 'Año nuevo');
  assert.equal(_procEsHabil('02/04/2026'), false, 'Jueves Santo');
  assert.equal(_procEsHabil('03/04/2026'), false, 'Viernes Santo');
  assert.equal(_procEsHabil('12/01/2026'), false, 'Reyes trasladado');
  assert.equal(_procEsHabil('25/12/2026'), false, 'Navidad');
  assert.equal(_procEsHabil('31/02/2026'), false, 'fecha que no existe');
});

test('_procMasHabiles: salta fines de semana, festivos y el año', () => {
  assert.equal(dia(_procMasHabiles('11/12/2026', 1)), dmy(14, 12, 2026), 'viernes → lunes');
  assert.equal(dia(_procMasHabiles('04/12/2026', 1)), dmy(7, 12, 2026));
  assert.equal(dia(_procMasHabiles('07/12/2026', 1)), dmy(9, 12, 2026), 'salta el 8 de diciembre');
  assert.equal(dia(_procMasHabiles('10/07/2026', 1)), dmy(14, 7, 2026), 'salta el 13 de julio');
  assert.equal(dia(_procMasHabiles('28/12/2026', 5)), dmy(5, 1, 2027), 'salta el 1 de enero');
  assert.equal(dia(_procMasHabiles('17/09/2026', 60)), dmy(16, 12, 2026), '60 días hábiles: 16 de diciembre');
});

test('_procMasHabiles: n = 0 o negativo → el mismo día; fecha que no se lee → null', () => {
  assert.equal(dia(_procMasHabiles('14/12/2026', 0)), dmy(14, 12, 2026));
  assert.equal(dia(_procMasHabiles('14/12/2026', -3)), dmy(14, 12, 2026));
  assert.equal(dia(_procMasHabiles('14/12/2026', '2')), dmy(16, 12, 2026), 'n como texto');
  assert.equal(_procMasHabiles('31/02/2026', 1), null);
  assert.equal(_procMasHabiles(null, 1), null);
});

// ─────────────────────────────────────────────────────────────────────────────
// 3) Tipos y consecutivo
// ─────────────────────────────────────────────────────────────────────────────

test('_procLlevaNumero: la lista cerrada de TIPOS de la maqueta', () => {
  ['Acta de audiencia', 'Orden de policía', 'Suspensión de obra', 'Decreto de pruebas', 'Acta de ejecutoria',
    'Auto de archivo', 'Caducidad', 'Abstención', 'Revocatoria', 'Levantamiento de sellos', 'Nulidad',
    'Pérdida de fuerza ejecutoria', 'Reprogramación de visita'].forEach(t => {
    assert.equal(_procLlevaNumero(t), true, t);
  });
  ['Apelación', 'Otra', '', 'Duplicidad de la multa', 'Citación', 'Notificación', 'acta de audiencia', undefined, null].forEach(t => {
    assert.equal(_procLlevaNumero(t), false, String(t));
  });
});

test('_procPideNumeroNuevo: ningún acto recibe número nuevo al guardar (el número es del proceso, 2026-12-16)', () => {
  ['Acta de audiencia', 'Acta de ejecutoria', 'Orden de policía', 'Apelación', 'Caducidad', ''].forEach(t => assert.equal(_procPideNumeroNuevo(t), false, t));
  assert.equal(_procLlevaNumero('Suspensión en campo'), true);
  assert.equal(_procLlevaNumero('Suspensión preventiva'), true);
});

test('_procSiguienteNumero: máximo de la serie base del año + 1, sin contar sufijos R/E/A ni otros años', () => {
  const numeros = ['2026-09-448', '2026-09-120R', '2026-09-120E', '2026-09-120A', '2025-09-999', '2027-09-001', '2026-09-449', '2026-08-900'];
  assert.equal(_procSiguienteNumero(numeros, 2026), '2026-09-450');
  assert.equal(_procSiguienteNumero(numeros, '2026'), '2026-09-450', 'año como texto');
  assert.equal(_procSiguienteNumero(['2026-09-120R', '2026-09-120E'], 2026), '2026-09-121');
  assert.equal(_procSiguienteNumero(['2026-09-120r'], 2026), '2026-09-121', 'sufijo en minúscula');
  assert.equal(_procSiguienteNumero([' 2026-09-120R '], 2026), '2026-09-121', 'con espacios');
});

test('_procSiguienteNumero: salto de año, serie vacía, tres dígitos y más de 999', () => {
  assert.equal(_procSiguienteNumero(['2026-09-449', '2026-09-001'], 2027), '2027-09-001', 'el año nuevo arranca en 001');
  assert.equal(_procSiguienteNumero([], 2026), '2026-09-001');
  assert.equal(_procSiguienteNumero(['2026-09-007'], 2026), '2026-09-008', 'ceros a la izquierda');
  assert.equal(_procSiguienteNumero(['2026-09-999'], 2026), '2026-09-1000', 'pasa de 999 con cuatro dígitos');
  assert.equal(_procSiguienteNumero(['2026-09-1000', '2026-09-1001E'], 2026), '2026-09-1002');
});

test('_procSiguienteNumero: ignora lo que no tiene la forma; año inválido → null', () => {
  assert.equal(_procSiguienteNumero(['abc', null, undefined, '', '2026-09-', '2026-8-5', '120R', '09-120'], 2026), '2026-09-001');
  assert.equal(_procSiguienteNumero('2026-09-448', 2026), '2026-09-001', 'la serie no es un arreglo');
  assert.equal(_procSiguienteNumero(['2026-09-448'], 20260), null);
  assert.equal(_procSiguienteNumero(['2026-09-448'], '2026.0'), null);
  assert.equal(_procSiguienteNumero(['2026-09-448'], undefined), null);
});

// ─────────────────────────────────────────────────────────────────────────────
// 4) Apelación y duplicidad
// ─────────────────────────────────────────────────────────────────────────────

test('_procApelacionPendiente: apelación sin resolución y sin notificación de segunda instancia', () => {
  const ape = { TIPO: 'Apelación', FECHA: '01/12/2026' };
  const res = { TIPO: 'Resolución de segunda instancia', FECHA: '05/12/2026' };
  const not = { TIPO: 'Notificación de segunda instancia', FECHA: '08/12/2026' };
  assert.equal(_procApelacionPendiente([ape]), true);
  assert.equal(_procApelacionPendiente([ape, res]), true, 'resuelta pero sin notificar');
  assert.equal(_procApelacionPendiente([ape, not]), true, 'notificada pero sin resolución');
  assert.equal(_procApelacionPendiente([ape, res, not]), false, 'resuelta y notificada');
  assert.equal(_procApelacionPendiente([res, not]), false, 'sin apelación no hay nada pendiente');
  assert.equal(_procApelacionPendiente([]), false);
  assert.equal(_procApelacionPendiente(undefined), false);
});

test('_procApelacionPendiente: una «Notificación» que dice segunda instancia cuenta como tal', () => {
  const ape = { TIPO: 'Apelación', FECHA: '01/12/2026' };
  const res = { TIPO: 'Resolución de segunda instancia', FECHA: '05/12/2026' };
  assert.equal(_procApelacionPendiente([ape, res, { TIPO: 'Notificación', DETALLE: 'De qué acto: Segunda instancia' }]), false);
  assert.equal(_procApelacionPendiente([ape, res, { TIPO: 'Notificación', RESULTADO: 'segunda instancia' }]), false);
  assert.equal(_procApelacionPendiente([ape, res, { TIPO: 'Notificación', DETALLE: 'Del auto de pruebas' }]), true);
});

test('_procMotivoNoDuplicidad: sin término concedido → motivo', () => {
  assert.equal(_procMotivoNoDuplicidad([], HOY), 'No se concedió el término de 60 días (art. 135, par. 2).');
  assert.equal(_procMotivoNoDuplicidad(undefined, HOY), 'No se concedió el término de 60 días (art. 135, par. 2).');
  assert.equal(_procMotivoNoDuplicidad([{ TIPO: 'Audiencia', FECHA: '17/09/2026' }], HOY), 'No se concedió el término de 60 días (art. 135, par. 2).');
});

test('_procMotivoNoDuplicidad: término sin vencer → dice cuándo vence; vencido → cadena vacía', () => {
  const c = [{ TIPO: 'Concesión del término de 60 días', FECHA: '17/09/2026' }];
  assert.equal(_procMotivoNoDuplicidad(c, '14/12/2026'), 'El término de 60 días vence el mié 16/12/2026.');
  assert.equal(_procMotivoNoDuplicidad(c, '16/12/2026'), 'El término de 60 días vence el mié 16/12/2026.', 'vence hoy: aún no venció');
  assert.equal(_procMotivoNoDuplicidad(c, '17/12/2026'), '', 'ya venció');
  assert.equal(_procMotivoNoDuplicidad(c, new Date(2026, 11, 17)), '', 'hoy como Date');
  assert.equal(_procMotivoNoDuplicidad([{ TIPO: 'Concesión del término de 60 días', FECHA: '31/02/2026' }], HOY), 'La fecha en que se concedió el término no se lee (debe ir como dd/mm/aaaa).');
});

test('_procMotivoNoDuplicidad: licencia aportada dentro del término → motivo; antes de la concesión → no cuenta', () => {
  const c = { TIPO: 'Concesión del término de 60 días', FECHA: '17/09/2026' };
  assert.equal(_procMotivoNoDuplicidad([c, { TIPO: 'Licencia aportada', FECHA: '01/10/2026' }], '17/12/2026'), 'Aportó licencia dentro del término.');
  assert.equal(_procMotivoNoDuplicidad([c, { TIPO: 'Licencia aportada', FECHA: '10/09/2026' }], '17/12/2026'), '', 'la licencia es anterior a la concesión');
  assert.equal(_procMotivoNoDuplicidad([c, { TIPO: 'Licencia aportada', FECHA: '17/09/2026' }], '17/12/2026'), 'Aportó licencia dentro del término.', 'el mismo día cuenta');
});

// ─────────────────────────────────────────────────────────────────────────────
// 5) Medidas y decisión final
// ─────────────────────────────────────────────────────────────────────────────

test('_procMedidasPermitidas: las medidas del art. 135, par. 7 según los numerales', () => {
  igual(_procMedidasPermitidas('A-4'), ['multa', 'demolicion', 'construccion', 'remMuebles']);
  igual(_procMedidasPermitidas('C-9'), ['multa', 'suspDefinitiva']);
  igual(_procMedidasPermitidas('B-5'), ['multa', 'suspTemporal']);
  igual(_procMedidasPermitidas('D-18'), ['suspConstruccion', 'remBienes'], 'literal D no lleva multa');
  igual(_procMedidasPermitidas('D-22'), ['suspConstruccion', 'reparacion']);
  igual(_procMedidasPermitidas('D-23'), ['suspConstruccion', 'reparacion']);
  igual(_procMedidasPermitidas('C-12'), ['multa', 'demolicion', 'construccion']);
  igual(_procMedidasPermitidas(['A-1', 'D-23']), ['multa', 'demolicion', 'construccion', 'remMuebles', 'suspConstruccion', 'reparacion']);
  igual(_procMedidasPermitidas('A4 C12'), ['multa', 'demolicion', 'construccion', 'remMuebles']);
  igual(_procMedidasPermitidas(''), []);
  igual(_procMedidasPermitidas(undefined), []);
});

test('_procValidarDecision: pasa con medidas permitidas, con clave, con nombre o con «Se abstiene» sola', () => {
  igual(_procValidarDecision(['multa', 'demolicion'], 'A-4'), []);
  igual(_procValidarDecision(['abstiene'], 'A-4'), []);
  igual(_procValidarDecision([], 'A-4', undefined), ['Marca al menos una.']);
  igual(_procValidarDecision('Multa especial por infracción urbanística / Demolición de obra', 'A-4'), [], 'texto como se guarda en DECISION');
  igual(_procValidarDecision('Demolición', 'A-4'), [], 'nombre corto del PASO1');
  igual(_procValidarDecision('demolicion de obra / MULTA', 'A-4'), []);
  igual(_procValidarDecision(['suspTemporal'], 'B-5'), []);
  igual(_procValidarDecision(['multa', 'demolicion'], ['A-4'], { VALOR_MULTA: '$ 14.300.000' }), []);
  igual(_procValidarDecision(['abstiene'], 'A-4', { MOTIVO_ABSTENCION: 'Aportó licencia' }), []);
  igual(_procValidarDecision(['abstiene'], 'A-4', { MOTIVO_ABSTENCION: 'Otro', MOTIVO_ABSTENCION_OTRO: 'Ya se demolió' }), []);
});

test('_procValidarDecision: medida no permitida por los numerales', () => {
  igual(_procValidarDecision(['demolicion'], 'C-9'), ['«Demolición de obra» no está prevista para los numerales de este proceso (art. 135, par. 7).']);
  assert.equal(_procValidarDecision(['suspDefinitiva'], 'A-4').length, 1);
  igual(_procValidarDecision(['multa'], 'D-18'), ['«Multa especial por infracción urbanística» no está prevista para los numerales de este proceso (art. 135, par. 7).']);
});

test('_procValidarDecision: las solas no se combinan; lo que no se conoce, error', () => {
  igual(_procValidarDecision(['abstiene', 'multa'], 'A-4'), ['«Se abstiene» no se combina con otra decisión.']);
  igual(_procValidarDecision(['caducidad', 'archivo'], 'A-4'), ['«Caducidad» no se combina con otra decisión.', '«Archivo» no se combina con otra decisión.']);
  igual(_procValidarDecision(['decomiso'], 'A-4'), ['«decomiso» no es una decisión válida.']);
  igual(_procValidarDecision(['caducidad'], 'A-4'), []);
});

test('_procValidarDecision: motivo de la abstención y valor de la multa', () => {
  igual(_procValidarDecision(['abstiene'], 'A-4', {}), ['Elige el motivo por el que se abstiene.']);
  igual(_procValidarDecision(['abstiene'], 'A-4', { MOTIVO_ABSTENCION: 'Porque sí' }), ['«Porque sí» no es un motivo válido para abstenerse.']);
  igual(_procValidarDecision(['abstiene'], 'A-4', { MOTIVO_ABSTENCION: 'Otro' }), ['Escribe el motivo.']);
  igual(_procValidarDecision(['multa'], 'A-4', { VALOR_MULTA: '' }), ['Escribe el valor de la multa.']);
});

// ─────────────────────────────────────────────────────────────────────────────
// 6) Lote de actuaciones
// ─────────────────────────────────────────────────────────────────────────────

const AUDIENCIA_HECHA = { TIPO: 'Audiencia', FECHA: '11/12/2026', RESULTADO: 'Se realizó' };
const ACTA = { TIPO: 'Acta de audiencia', FECHA: '14/12/2026', DECISION: ['multa', 'demolicion'] };
const PROCESO = { TIPO: 'Proceso', NUMERALES: 'A-4', VALOR_MULTA: '$ 14.300.000' };

test('_procValidarActuaciones: acta de audiencia con decisión, todo en orden → sin errores y pide número para el acta', () => {
  const r = validar(PROCESO, [AUDIENCIA_HECHA], [ACTA]);
  igual(r.errores, []);
  igual(r.conNumero, []);
});

test('_procValidarActuaciones: la decisión puede ir en la fila del proceso, sin repetirla en el acta', () => {
  const r = validar({ NUMERALES: 'A-4', DECISION: 'Multa especial por infracción urbanística / Demolición de obra', VALOR_MULTA: '$ 14.300.000' },
    [AUDIENCIA_HECHA], [{ TIPO: 'Acta de audiencia', FECHA: '14/12/2026' }]);
  igual(r.errores, []);
  const r2 = validar({ NUMERALES: 'C-9', DECISION: 'Demolición de obra' }, [AUDIENCIA_HECHA], [{ TIPO: 'Acta de audiencia', FECHA: '14/12/2026' }]);
  igual(r2.errores, ['Decisión final: «Demolición de obra» no está prevista para los numerales de este proceso (art. 135, par. 7).']);
});

test('_procValidarActuaciones: fecha ausente, inválida o posterior a hoy', () => {
  igual(validar({}, [], [{ TIPO: 'Citación', FECHA: '' }]).errores, ['Citación: escribe la fecha.']);
  igual(validar({}, [], [{ TIPO: 'Citación' }]).errores, ['Citación: escribe la fecha.']);
  igual(validar({}, [], [{ TIPO: 'Citación', FECHA: '31/02/2026' }]).errores, ['Citación: escribe la fecha como dd/mm/aaaa.']);
  igual(validar({}, [], [{ TIPO: 'Citación', FECHA: '2026-12-14' }]).errores, ['Citación: escribe la fecha como dd/mm/aaaa.']);
  igual(validar({}, [], [{ TIPO: 'Citación', FECHA: '15/12/2026' }]).errores, ['Citación: la fecha no puede ser posterior a hoy.']);
  igual(validar({}, [], [{ TIPO: 'Citación', FECHA: '14/12/2026' }]).errores, []);
  igual(validar({}, [], [{ TIPO: 'Citación', FECHA: '14/12/2026' }], new Date(2026, 11, 13)).errores, ['Citación: la fecha no puede ser posterior a hoy.'], 'hoy como Date');
});

test('_procValidarActuaciones: ejecutoria con apelación pendiente se rechaza; resuelta y notificada, pasa', () => {
  const eje = { TIPO: 'Acta de ejecutoria', FECHA: '14/12/2026' };
  const ape = { TIPO: 'Apelación', FECHA: '01/12/2026' };
  const res = { TIPO: 'Resolución de segunda instancia', FECHA: '05/12/2026' };
  const not = { TIPO: 'Notificación de segunda instancia', FECHA: '08/12/2026' };
  igual(validar(CON_DEC, [ape], [eje]).errores, ['Acta de ejecutoria: hay una apelación sin resolver: la decisión aún no está en firme.']);
  const ok = validar(CON_DEC, [ape, res, not], [eje]);
  igual(ok.errores, []);
  igual(ok.conNumero, []);
  igual(validar(CON_DEC, [ape], [eje], '17/12/2026').errores.length, 1, 'solo la fecha no cambia nada');
});

test('_procValidarActuaciones: también frenan verificación, duplicidad y cobro con apelación pendiente', () => {
  const ape = { TIPO: 'Apelación', FECHA: '01/12/2026' };
  const mensaje = 'hay una apelación sin resolver: la decisión aún no está en firme.';
  const casos = [
    [{}, [], { TIPO: 'Verificación de cumplimiento', FECHA: '14/12/2026', RESULTADO: 'Cumplida' }, { NUMERALES: 'A-4', DECISION: 'Demolición de obra' }],
    [{}, [{ TIPO: 'Acta de ejecutoria', FECHA: '01/12/2026', NUMERO_ACTO: '2026-09-160' }, { TIPO: 'Concesión del término de 60 días', FECHA: '17/09/2026' }],
      { TIPO: 'Duplicidad de la multa', FECHA: '14/12/2026' }, {}],
    [{}, [], { TIPO: 'Cobro persuasivo', FECHA: '14/12/2026' }, { DECISION: ['multa'] }],
    [{}, [], { TIPO: 'Remisión a cobro coactivo', FECHA: '14/12/2026' }, { DECISION: ['multa'] }]
  ];
  casos.forEach(([proc, guardadas, nueva, extra], i) => {
    const r = validar(Object.assign({ NUMERALES: 'A-4' }, extra), [ape].concat(guardadas), [nueva], '17/12/2026');
    assert.equal(r.errores.length, 1, 'caso ' + i);
    assert.ok(r.errores[0].indexOf(mensaje) > 0, r.errores[0]);
  });
});

test('_procValidarActuaciones: una apelación que va en el mismo lote también frena', () => {
  const r = validar(CON_DEC, [], [{ TIPO: 'Apelación', FECHA: '11/12/2026' }, { TIPO: 'Acta de ejecutoria', FECHA: '14/12/2026' }]);
  igual(r.errores, ['Acta de ejecutoria: hay una apelación sin resolver: la decisión aún no está en firme.']);
});

test('_procValidarActuaciones: duplicidad sin ejecutoria y sin término concedido', () => {
  igual(validar({}, [], [{ TIPO: 'Duplicidad de la multa', FECHA: '14/12/2026' }]).errores, [
    'Duplicidad: falta el acta de ejecutoria.',
    'Duplicidad: No se concedió el término de 60 días (art. 135, par. 2).'
  ]);
});

test('_procValidarActuaciones: duplicidad con ejecutoria y término vencido pasa; sin vencer, no', () => {
  const eje = { TIPO: 'Acta de ejecutoria', FECHA: '01/12/2026', NUMERO_ACTO: '2026-09-160' };
  const con = { TIPO: 'Concesión del término de 60 días', FECHA: '17/09/2026' };
  const dup = { TIPO: 'Duplicidad de la multa', FECHA: '14/12/2026' };
  igual(validar({}, [eje, con], [dup], '17/12/2026').errores, []);
  igual(validar({}, [eje, con], [dup], '14/12/2026').errores, ['Duplicidad: El término de 60 días vence el mié 16/12/2026.']);
  igual(validar({}, [eje, con, { TIPO: 'Licencia aportada', FECHA: '01/10/2026' }], [dup], '17/12/2026').errores, ['Duplicidad: Aportó licencia dentro del término.']);
});

test('_procValidarActuaciones: duplicidad y ejecutoria en el mismo lote; solo la ejecutoria recibe número', () => {
  const con = { TIPO: 'Concesión del término de 60 días', FECHA: '17/09/2026' };
  const r = validar(CON_DEC, [con], [{ TIPO: 'Acta de ejecutoria', FECHA: '14/12/2026' }, { TIPO: 'Duplicidad de la multa', FECHA: '14/12/2026' }], '17/12/2026');
  igual(r.errores, []);
  igual(r.conNumero, []);
});

test('_procValidarActuaciones: la duplicidad con el número de la ejecutoria va como número previo', () => {
  // La maqueta le copia a la duplicidad el número del acta de ejecutoria (línea 1230).
  const guardadas = [
    { TIPO: 'Acta de ejecutoria', FECHA: '01/12/2026', NUMERO_ACTO: '2026-09-160' },
    { TIPO: 'Concesión del término de 60 días', FECHA: '17/09/2026' }
  ];
  const dupCon = { TIPO: 'Duplicidad de la multa', FECHA: '14/12/2026', NUMERO_ACTO: '2026-09-160' };
  const r = validar({}, guardadas, [Object.assign({ numeroPrevio: true }, dupCon)], '17/12/2026');
  igual(r.errores, []);
  igual(r.conNumero, []);
  igual(validar({}, guardadas, [dupCon], '17/12/2026').errores,
    ['Duplicidad de la multa: este acto no recibe número del consecutivo. Si ya lo tenía, márcalo como número previo.']);
});

test('_procValidarActuaciones: cobro persuasivo o coactivo con la multa pagada por completo', () => {
  const pagado = { DECISION: ['multa'], VALOR_MULTA: '$ 14.300.000', PAGO: 'TOTAL', PAGO_VALOR: '$ 14.300.000', PAGO_FECHA: '10/12/2026' };
  igual(validar(pagado, [], [{ TIPO: 'Cobro persuasivo', FECHA: '14/12/2026' }]).errores, ['Cobro persuasivo: la multa está pagada, no se remite a cobro.']);
  igual(validar(pagado, [], [{ TIPO: 'Remisión a cobro coactivo', FECHA: '14/12/2026' }]).errores, ['Remisión a cobro coactivo: la multa está pagada, no se remite a cobro.']);
  const parcial = Object.assign({}, pagado, { PAGO: 'PARCIAL', PAGO_VALOR: '$ 5.000.000' });
  igual(validar(parcial, [], [{ TIPO: 'Cobro persuasivo', FECHA: '14/12/2026' }]).errores, []);
  igual(validar({ DECISION: ['multa'], PAGO: 'NO' }, [], [{ TIPO: 'Cobro persuasivo', FECHA: '14/12/2026' }]).errores, []);
  igual(validar({ DECISION: ['demolicion'], PAGO: 'NO' }, [], [{ TIPO: 'Cobro persuasivo', FECHA: '14/12/2026' }]).errores, ['Cobro persuasivo: la decisión no impone multa.'], 'sin multa no hay cobro');
});

test('_procValidarActuaciones: la decisión no se guarda si una audiencia anterior quedó sin resultado', () => {
  igual(validar(PROCESO, [{ TIPO: 'Audiencia', FECHA: '11/12/2026' }], [ACTA]).errores, ['Anota primero cómo terminó la audiencia del 11/12/2026.']);
  const r = validar(PROCESO, [{ TIPO: 'Audiencia', FECHA: '11/12/2026' }, AUDIENCIA_HECHA], [ACTA]);
  igual(r.errores, ['Anota primero cómo terminó la audiencia del 11/12/2026.'], 'cualquier audiencia anterior sin anotar');
  igual(validar(PROCESO, [{ TIPO: 'Audiencia', FECHA: '14/12/2026' }], [{ TIPO: 'Acta de audiencia', FECHA: '11/12/2026', DECISION: ['multa'] }]).errores, [], 'una audiencia posterior a la decisión no estorba');
});

test('_procValidarActuaciones: la decisión no puede constar en el acta de una audiencia que no se realizó', () => {
  const cancelada = { TIPO: 'Audiencia', FECHA: '14/12/2026', RESULTADO: 'Cancelada' };
  igual(validar(PROCESO, [cancelada], [ACTA]).errores, ['La audiencia del 14/12/2026 no se realizó: la decisión no puede constar en su acta.']);
  igual(validar(PROCESO, [{ TIPO: 'Audiencia', FECHA: '14/12/2026', RESULTADO: 'No asistió el citado' }], [ACTA]).errores.length, 1);
  igual(validar(PROCESO, [cancelada], [{ TIPO: 'Acta de audiencia', FECHA: '11/12/2026', DECISION: ['multa'] }]).errores, [], 'de otro día sí');
});

test('_procValidarActuaciones: el resultado de la audiencia puede venir en el mismo lote (actualización por ID)', () => {
  const pendiente = { ID: 'a1', TIPO: 'Audiencia', FECHA: '14/12/2026' };
  const actaHoy = { TIPO: 'Acta de audiencia', FECHA: '14/12/2026', DECISION: ['multa'] };
  const ok = validar(PROCESO, [pendiente], [{ ID: 'a1', RESULTADO: 'Se realizó' }, actaHoy]);
  igual(ok.errores, []);
  igual(ok.conNumero, [], 'ningún acto recibe número nuevo');
  igual(validar(PROCESO, [pendiente], [{ ID: 'a1', RESULTADO: 'Cancelada' }, actaHoy]).errores, ['La audiencia del 14/12/2026 no se realizó: la decisión no puede constar en su acta.']);
  igual(validar(PROCESO, [{ _fila: 7, TIPO: 'Audiencia', FECHA: '14/12/2026' }], [{ _fila: 7, RESULTADO: 'Se realizó' }, actaHoy]).errores, [], 'también por _fila');
});

test('_procValidarActuaciones: una decisión que no va con los numerales, sin motivo o sin valor de multa', () => {
  igual(validar({ NUMERALES: 'C-9', VALOR_MULTA: '$ 1' }, [AUDIENCIA_HECHA], [ACTA]).errores, ['Decisión final: «Demolición de obra» no está prevista para los numerales de este proceso (art. 135, par. 7).']);
  igual(validar({ NUMERALES: 'C-9' }, [AUDIENCIA_HECHA], [ACTA]).errores, [
    'Decisión final: «Demolición de obra» no está prevista para los numerales de este proceso (art. 135, par. 7).',
    'Decisión final: escribe el valor de la multa.'
  ], 'dos faltas a la vez');
  igual(validar({ NUMERALES: 'A-4' }, [AUDIENCIA_HECHA], [ACTA]).errores, ['Decisión final: escribe el valor de la multa.']);
  igual(validar({ NUMERALES: 'A-4' }, [AUDIENCIA_HECHA], [{ TIPO: 'Acta de audiencia', FECHA: '14/12/2026', DECISION: ['abstiene'] }]).errores, ['Decisión final: elige el motivo por el que se abstiene.']);
  igual(validar({ NUMERALES: 'A-4' }, [AUDIENCIA_HECHA], [{ TIPO: 'Acta de audiencia', FECHA: '14/12/2026', DECISION: [] }]).errores, [],
    'sin decisión tocada, la maqueta no dice nada (línea 1161–1177: solo avisa con dec_edit)');
  igual(validar({ NUMERALES: 'A-4' }, [AUDIENCIA_HECHA], [{ TIPO: 'Acta de audiencia', FECHA: '14/12/2026', DECISION: [], editarDecision: true }]).errores,
    ['Decisión final: marca al menos una.'], 'con «corregir la decisión» abierta y nada marcado');
});

test('_procValidarActuaciones: pago total menor que la multa, parcial que la cubre, sin valor o con fecha futura', () => {
  const base = { VALOR_MULTA: '$ 14.300.000', PAGO_FECHA: '10/12/2026' };
  igual(validar(Object.assign({}, base, { PAGO: 'TOTAL', PAGO_VALOR: '$ 5.000.000' }), [], []).errores,
    ['Pago: $ 5.000.000 es menos que la multa ($ 14.300.000). Marca «Pagó una parte».']);
  igual(validar(Object.assign({}, base, { PAGO: 'PARCIAL', PAGO_VALOR: '$ 14.300.000' }), [], []).errores,
    ['Pago: $ 14.300.000 cubre la multa ($ 14.300.000). Marca «Pagó todo».']);
  igual(validar(Object.assign({}, base, { PAGO: 'TOTAL', PAGO_VALOR: '5.000.000' }), [], []).errores,
    ['Pago: 5.000.000 es menos que la multa ($ 14.300.000). Marca «Pagó una parte».'], 'el valor tal como se escribió');
  igual(validar({ VALOR_MULTA: '$ 14.300.000', PAGO: 'TOTAL' }, [], []).errores,
    ['Pago: escribe el valor pagado.', 'Pago: escribe una fecha real, como dd/mm/aaaa.']);
  igual(validar({ VALOR_MULTA: '$ 14.300.000', PAGO: 'TOTAL', PAGO_VALOR: '$ 14.300.000', PAGO_FECHA: '15/12/2026' }, [], []).errores,
    ['Pago: la fecha no puede ser posterior a hoy.']);
  igual(validar({ VALOR_MULTA: '$ 14.300.000', PAGO: 'TOTAL', PAGO_VALOR: '$ 14.300.000', PAGO_FECHA: '10/12' }, [], []).errores,
    ['Pago: escribe una fecha real, como dd/mm/aaaa.']);
  igual(validar(Object.assign({}, base, { PAGO: 'PARCIAL', PAGO_VALOR: '$ 10.000.000' }), [], []).errores, []);
  igual(validar(Object.assign({}, base, { PAGO: 'ACUERDO DE PAGO', PAGO_VALOR: '$ 10.000.000' }), [], []).errores, []);
  igual(validar({ PAGO: 'NO' }, [], []).errores, []);
  igual(validar({ PAGO: 'LO QUE SEA' }, [], []).errores, ['Pago: «LO QUE SEA» no es una opción válida.']);
  igual(validar({}, [], []).errores, []);
  // La maqueta solo mira el pago cuando se tocó (línea 1128): un guardado que no lo toca no se traba por un pago viejo mal anotado.
  const pagoViejo = { VALOR_MULTA: '$ 14.300.000', PAGO: 'TOTAL' };
  igual(validar(pagoViejo, [], [{ TIPO: 'Apelación', FECHA: '14/12/2026' }]).errores,
    ['Pago: escribe el valor pagado.', 'Pago: escribe una fecha real, como dd/mm/aaaa.']);
  igual(validar(pagoViejo, [], [{ TIPO: 'Apelación', FECHA: '14/12/2026' }], HOY, { pago: false }).errores, [], 'sin revisar el pago');
  igual(validar(pagoViejo, [], [], HOY, { pago: true }).errores.length, 2, 'pago: true explícito');
});

test('_procValidarActuaciones: un acto que trae número nuevo se rechaza; el número que ya tenía se acepta con numeroPrevio', () => {
  igual(validar({}, [], [{ TIPO: 'Apelación', FECHA: '14/12/2026', NUMERO_ACTO: '2026-09-500' }]).errores,
    ['Apelación: este acto no recibe número del consecutivo. Si ya lo tenía, márcalo como número previo.']);
  igual(validar({}, [], [{ TIPO: 'Orden de policía', FECHA: '14/12/2026', NUMERO_ACTO: '2026-09-500' }]).errores,
    ['Orden de policía: este acto no recibe número nuevo. Si ya lo tenía, márcalo como número previo.']);
  igual(validar(CON_DEC, [AUDIENCIA_HECHA], [{ TIPO: 'Acta de ejecutoria', FECHA: '14/12/2026', NUMERO_ACTO: '2026-09-500' }]).errores,
    ['Acta de ejecutoria: este acto no recibe número nuevo. Si ya lo tenía, márcalo como número previo.']);
  igual(validar({}, [], [{ TIPO: 'Orden de policía', FECHA: '14/12/2026', NUMERO_ACTO: '2026-09-500', numeroPrevio: true }]).errores, []);
  igual(validar({}, [], [{ TIPO: 'Apelación', FECHA: '14/12/2026', NUMERO_ACTO: '2026-09-500', numeroPrevio: true }]).errores, []);
  igual(validar({}, [], [{ TIPO: 'Orden de policía', FECHA: '14/12/2026', NUMERO_ACTO: 'abc', numeroPrevio: true }]).errores,
    ['Orden de policía: el número «abc» no tiene la forma AAAA-09-NNN.']);
});

test('_procValidarActuaciones: ningún acto pide número nuevo (el número es del proceso)', () => {
  igual(validar({}, [], [{ TIPO: 'Orden de policía', FECHA: '14/12/2026' }]), { errores: [], conNumero: [] });
  igual(validar({}, [AUDIENCIA_HECHA], [ACTA]).conNumero, []);
  igual(validar(CON_DEC, [], [{ TIPO: 'Acta de ejecutoria', FECHA: '14/12/2026' }]).conNumero, []);
  igual(validar(CON_DEC, [], [{ TIPO: 'Acta de ejecutoria', FECHA: '14/12/2026', NUMERO_ACTO: '2026-09-160', numeroPrevio: true }]).conNumero, [], 'ya con número, no repite');
  const dos = validar(CON_DEC, [], [{ TIPO: 'Acta de ejecutoria', FECHA: '14/12/2026' }, { TIPO: 'Citación', FECHA: '14/12/2026' }, { TIPO: 'Acta de audiencia', FECHA: '14/12/2026', DECISION: ['multa'] }], '14/12/2026');
  igual(dos.conNumero, [], 'tampoco en lote');
});

test('_procValidarActuaciones: tipo vacío o desconocido, «Otra» sin detalle', () => {
  igual(validar({}, [], [{ FECHA: '14/12/2026' }]).errores, ['Elige el tipo de actuación.']);
  igual(validar({}, [], [{ TIPO: 'Foo', FECHA: '14/12/2026' }]).errores, ['«Foo» no es un tipo de actuación válido.']);
  igual(validar({}, [], [{ TIPO: 'Otra', FECHA: '14/12/2026' }]).errores, ['Otra: escribe en el detalle qué acto es.']);
  igual(validar({}, [], [{ TIPO: 'Otra', FECHA: '14/12/2026', DETALLE: 'Auto que declara la nulidad' }]).errores, []);
  igual(validar({}, [], [{ TIPO: 'Movimiento de carpeta', FECHA: '14/12/2026' }]).errores, ['Movimiento de carpeta: lo registra la app sola, no se agrega a mano.'], 'los registra la app, no el formulario');
});

test('_procValidarActuaciones: verificación de cumplimiento exige medida que cumplir y resultado', () => {
  const ver = { TIPO: 'Verificación de cumplimiento', FECHA: '14/12/2026', RESULTADO: 'Cumplida' };
  igual(validar({ NUMERALES: 'A-4', DECISION: ['multa'] }, [], [ver]).errores, ['Verificación de cumplimiento: no hay una medida que cumplir.']);
  igual(validar({ NUMERALES: 'A-4', DECISION: ['abstiene'] }, [], [ver]).errores, ['Verificación de cumplimiento: no hay una medida que cumplir.']);
  igual(validar({ NUMERALES: 'A-4', DECISION: ['demolicion'] }, [], [ver]).errores, []);
  igual(validar({ NUMERALES: 'A-4', DECISION: ['demolicion'] }, [], [Object.assign({}, ver, { RESULTADO: '' })]).errores, ['Verificación de cumplimiento: elige el resultado.']);
  // la decisión fijada en este mismo lote también vale
  const lote = [{ TIPO: 'Acta de audiencia', FECHA: '11/12/2026', DECISION: ['demolicion'] }, ver];
  igual(validar({ NUMERALES: 'A-4', VALOR_MULTA: '$ 1' }, [], lote).errores, []);
});

test('_procValidarActuaciones: segunda instancia y licencia tienen que decir qué', () => {
  igual(validar({}, [], [{ TIPO: 'Resolución de segunda instancia', FECHA: '14/12/2026' }]).errores, ['Segunda instancia: elige el resultado.']);
  igual(validar({}, [], [{ TIPO: 'Resolución de segunda instancia', FECHA: '14/12/2026', RESULTADO: 'Confirma' }]).errores, []);
  igual(validar({}, [], [{ TIPO: 'Licencia aportada', FECHA: '14/12/2026' }]).errores, ['Licencia: escribe el número de la licencia.']);
  igual(validar({}, [], [{ TIPO: 'Licencia aportada', FECHA: '14/12/2026', DETALLE: 'N° 1234-2026 · Curaduría 1' }]).errores, []);
});

test('_procValidarActuaciones: una sola apelación por proceso', () => {
  igual(validar({}, [{ TIPO: 'Apelación', FECHA: '01/12/2026' }], [{ TIPO: 'Apelación', FECHA: '14/12/2026' }]).errores, ['Apelación: ya hay una apelación en este proceso.']);
  igual(validar({}, [], [{ TIPO: 'Apelación', FECHA: '11/12/2026' }, { TIPO: 'Apelación', FECHA: '14/12/2026' }]).errores, ['Apelación: ya hay una apelación en este proceso.'], 'dos en el mismo lote: la segunda sobra');
  igual(validar({}, [], [{ TIPO: 'Apelación', FECHA: '14/12/2026' }]).errores, [], 'la primera no estorba');
  igual(validar({}, [{ TIPO: 'Apelación', FECHA: '01/12/2026' }], [{ TIPO: 'Notificación', FECHA: '14/12/2026' }]).errores, []);
});

test('_procValidarActuaciones: pérdida de fuerza ejecutoria sin actos con número', () => {
  igual(validar({}, [], [{ TIPO: 'Pérdida de fuerza ejecutoria', FECHA: '14/12/2026' }]).errores, ['Pérdida de fuerza ejecutoria: no hay actos con números.']);
  igual(validar({}, [{ TIPO: 'Acta de audiencia', FECHA: '01/12/2026', NUMERO_ACTO: '2026-09-160' }], [{ TIPO: 'Pérdida de fuerza ejecutoria', FECHA: '14/12/2026' }]).errores, []);
  igual(validar(CON_DEC, [], [{ TIPO: 'Pérdida de fuerza ejecutoria', FECHA: '14/12/2026' }, { TIPO: 'Acta de ejecutoria', FECHA: '11/12/2026', NUMERO_ACTO: '2026-09-160', numeroPrevio: true }]).errores, [], 'el número puede venir en el lote');
});

test('_procValidarActuaciones: sin repetidos, sin lote no hay errores, y no explota sin proceso', () => {
  const r = _procValidarActuaciones(undefined, undefined, undefined, HOY);
  igual(r, { errores: [], conNumero: [] });
  const dos = _procValidarActuaciones({}, [], [{ TIPO: 'Citación', FECHA: '' }, { TIPO: 'Citación', FECHA: '' }], HOY);
  igual(dos.errores, ['Citación: escribe la fecha.']);
});

test('_procValidarActuaciones: lo que la maqueta deja pasar también pasa aquí', () => {
  // Otros actos válidos con fecha, sin más.
  const lote = [
    { TIPO: 'Citación', FECHA: '14/12/2026' }, { TIPO: 'Apelación', FECHA: '14/12/2026' },
    { TIPO: 'Remisión al superior', FECHA: '14/12/2026' }, { TIPO: 'Notificación', FECHA: '14/12/2026', DETALLE: 'Al quejoso' },
    { TIPO: 'Auto de archivo', FECHA: '14/12/2026' }, { TIPO: 'Cargue RNMC', FECHA: '14/12/2026' }
  ];
  igual(validar({}, [], lote), { errores: [], conNumero: [] });
});

test('_procValidarActuaciones: el acta de ejecutoria exige una decisión (en el proceso o en el lote)', () => {
  igual(validar({}, [], [{ TIPO: 'Acta de ejecutoria', FECHA: '14/12/2026' }]).errores, ['Acta de ejecutoria: el proceso todavía no tiene decisión.']);
  igual(validar(CON_DEC, [], [{ TIPO: 'Acta de ejecutoria', FECHA: '14/12/2026' }]).errores, []);
});


test('Resultado y decisión en un solo guardado desde la cita: lo que arma la pantalla pasa las reglas del servidor', () => {
  const L = require('../procesos-logica.js');
  L._fijarResultadoDesde('01/01/2000');
  const proceso = { ID: 'P1', TIPO: 'Proceso', ESTADO: 'Abierto', CARPETA: '12', RADICADO: '20261071310', NUMERALES: 'A-4' };
  const hoy = new Date(2026, 11, 14);
  const cita = { idCupo: 'CU1', fecha: '14/12/2026', hora: '9:00', sustanciador: 'Víctor' };
  const v = L.procVista(proceso, [], [], hoy, [cita]);
  const p = L.procPlan(v, { 'a_cupo:CU1_res': 'Se realizó', dec_multa: '1', dec_valor: '5000000' }, hoy);
  igual(p.faltas, []);
  igual(p.nuevas.map(a => a.TIPO + ' ' + a.FECHA), ['Audiencia 14/12/2026', 'Acta de audiencia 14/12/2026']);
  igual(_procValidarActuaciones(Object.assign({}, proceso, p.datos), [], p.nuevas, hoy, { citas: [cita] }).errores, []);
});

test('_procValidarActuaciones: una audiencia de antes del 29/12/2026 sin resultado no frena la decisión', () => {
  const src = fs.readFileSync(PF.UNIFICADO, 'utf8');
  const corte = /var PROC_RESULTADO_DESDE = '([^']+)'/.exec(src)[1];
  assert.equal(corte, /var _resultadoDesde = '([^']+)'/.exec(fs.readFileSync(path.join(__dirname, '..', 'procesos-logica.js'), 'utf8'))[1], 'app y servidor con el mismo día');
  R("PROC_RESULTADO_DESDE = '" + corte + "'");
  try {
    const acta = { ...ACTA, FECHA: '04/01/2027' };
    igual(validar(PROCESO, [{ TIPO: 'Audiencia', FECHA: '18/06/2026' }], [acta], '04/01/2027', { citas: [{ idCupo: 'x', fecha: '28/12/2026', hora: '9:00AM' }] }).errores, []);
    igual(validar(PROCESO, [{ TIPO: 'Audiencia', FECHA: '29/12/2026' }], [acta], '04/01/2027').errores, ['Anota primero cómo terminó la audiencia del 29/12/2026.']);
  } finally { R("PROC_RESULTADO_DESDE = '01/01/2000'"); }
});
