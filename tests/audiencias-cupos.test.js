// ═══════════════════════════════════════════════════════════════
// tests/audiencias-cupos.test.js — backend de cupos de audiencia
// ([SEC:Audiencias] en apps_script_unificado.js, TASK 1 de
// herramientas/audiencias/README.md).
//
// Las funciones puras se extraen del backend con el mismo método de
// tests/fila-movida.test.js (regex + vm): cierran todas con `}` en columna 0.
//
// Festivos: no aplican en estas pruebas a propósito — los 530 cupos vienen
// del Excel ya sin festivos (el bloqueo `bloquear-cupos-cu.ts` solo marca
// filas precargadas y los festivos no tienen filas).
//
// Ejecutar: npm test
// ═══════════════════════════════════════════════════════════════
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const BACKEND = path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const hay = fs.existsSync(BACKEND);
const opts = { skip: hay ? false : 'apps_script_unificado.js no está en esta copia' };

// ── Contexto con las funciones puras del backend ──
function cargarBackend(stubs = {}) {
  const src = fs.readFileSync(BACKEND, 'utf8').replace("PROC_RESULTADO_DESDE = '29/12/2026'", "PROC_RESULTADO_DESDE = '01/01/2000'");
  const nombres = [
    'parsearFechaVisita', '_fechaRadicadoComoDate', '_normRadicadoFila',
    '_normNombre', '_franjaDeHora', '_minutosHora', '_horaCitacionBonita',
    '_novedadActiva', '_novedadCubre', '_cupoBloqueadoPorNovedad',
    '_cuposDisponibles', '_decisionReservaCupo', '_cuposAfectadosPorNovedad',
    // TASK 1b: apartados, citado, conservación en actualizar y lista Excel.
    '_calcularPascuaCO', '_alLunesCO', '_festivosColombiaCO', '_esDiaHabilCO',
    '_diasHabilesEntre', '_apartadoVencido', '_venceApartado', '_validarDatosCitado',
    '_visitaEstaCompletada',
    // TASK 3b: cita pedida en campo por radicado u orden, fila del Excel.
    '_normOrdenPolicia', '_cupoDelCaso', '_cuposDelCaso', '_direccionDeCupo', '_procPlaca', '_procOtroLugar', '_reservaVigenteDelCaso',
    '_direccionConBarrio', '_filaExcelCitacion', '_citadoDeCita', '_dejoCitacion', '_mismaPersonaCita', '_variasDirecciones', '_lugarDeCita', '_visitaDeCupo', '_documentoDelCitado',
    // TASK 3a: estado del cupo para la pestaña «Audiencias».
    '_estadoCupoAgenda',
    // «Cupos como lista» (2026-11-03): id del Office Script, plan de agregar,
    // decisión de eliminar.
    '_idCupoAS', '_idCupoUnico', '_claveCupoAS', '_planAgregarCupos', '_decisionEliminarCupo',
    // 2026-11-04: liberar y reprogramar.
    '_decisionLiberarCupo', '_decisionReprogramarCupo',
    '_hasHearingResult', '_checkHearingOrigin', '_veAudienciasTodas', '_casoParaCitar', '_citasVigentesDelCaso', '_textoYaCitado', '_citacionLiberada', '_minutosCita', '_anotarLiberada', '_textoCitacionCupo', '_fechaTextoCupo', '_procFecha', '_procEsDate', '_procClaveDia', '_procAudienciaVieja',
    '_procResultadoAudiencia', '_procTextoDe', '_procTipoDe', '_tienePermiso', '_sinAnticipacionAudiencia', 'reservarCupo', 'listarCupos',
    // 2026-12-21: emparejar por el cupo guardado y por la hora en cualquier forma.
    '_procStr', '_procMinutosHoraAud', '_procesosDeCita'
    // Llega con el permiso «carpetas»: puede no estar todavía en el backend.
  ].filter(n => n !== '_veAudienciasTodas' || src.includes('function _veAudienciasTodas('));
  let codigo = '';
  const mEstado = /var ESTADO_CUPO_RESERVADO = 'RESERVADO';/.exec(src);
  assert.ok(mEstado, 'no se encontró ESTADO_CUPO_RESERVADO');
  codigo += mEstado[0] + '\n';
  const mEstadoVars = [
    /var _PROC_RE_FECHA = .+;/,
    /var PROC_RESULTADO_DESDE = .+;/,
    /var _PROC_RE_RES_AUDIENCIA = .+;/,
    /var ESTADO_CUPO_APARTADO = 'APARTADO';/,
    /var ESTADO_CUPO_POR_APARTAR = 'POR_APARTAR';/,
    /var APARTADOS_MAX = 3;/,
    /var ANTICIPACION_MIN_HABILES = 3;/,
    /var DOCUMENTO_NO_APORTADO = 'NO APORTA';/
  ];
  mEstadoVars.forEach(re => {
    const m = re.exec(src);
    assert.ok(m, 'no se encontró ' + re);
    codigo += m[0] + '\n';
  });
  nombres.forEach(n => {
    const m = new RegExp('function ' + n + '\\([^)]*\\) \\{[\\s\\S]*?\\n}').exec(src);
    assert.ok(m, 'no se encontró ' + n);
    codigo += m[0] + '\n';
  });
  const ctx = vm.createContext(stubs);
  vm.runInContext(codigo, ctx);
  const out = { fijarCorte: d => vm.runInContext("PROC_RESULTADO_DESDE = '" + d + "'", ctx) };
  nombres.forEach(n => { out[n] = vm.runInContext(n, ctx); });
  // Fecha construida DENTRO del reino del vm: un Date del host no pasa el
  // `instanceof Date` de las funciones del backend (artefacto del vm, no bug).
  out.fechaEnVm = (y, m, d) => vm.runInContext('new Date(' + y + ',' + m + ',' + d + ')', ctx);
  return out;
}

// Cupo de prueba: los reales son '20270405-0900-VICTOR' / 05/04/2027 / 9:00AM.
function cupo(extra) {
  return Object.assign({
    idCupo: '20270405-0900-VICTOR',
    fecha: new Date(2027, 3, 5),
    fechaTexto: '05/04/2027',
    hora: '9:00AM',
    sustanciador: 'VICTOR QUIROZ',
    estado: 'LIBRE',
    radicado: ''
  }, extra);
}

const HOY = new Date(2026, 9, 19); // 19/10/2026, fija para que las pruebas no envejezcan

test('backend: la fecha DD/MM/YYYY se parsea por partes (05/09/2025 = 5 de septiembre)', opts, () => {
  const B = cargarBackend();
  const d = B._fechaRadicadoComoDate('05/09/2025');
  assert.equal(d.getDate(), 5);
  assert.equal(d.getMonth(), 8); // septiembre, no mayo (el fallo clásico de new Date(texto))
  assert.equal(d.getFullYear(), 2025);
  // La fecha de la celda puede llegar como Date de Sheets y da lo mismo.
  const celda = B._fechaRadicadoComoDate(B.fechaEnVm(2027, 3, 5));
  assert.equal(celda.getFullYear(), 2027);
  assert.equal(celda.getMonth(), 3);
  // Y la fecha del festivo nuevo que partió el cálculo: 12/07/2027.
  const f = B._fechaRadicadoComoDate('12/07/2027');
  assert.equal(f.getMonth(), 6);
  assert.equal(f.getDate(), 12);
});

test('backend: la franja sale de la hora AM/PM', opts, () => {
  const B = cargarBackend();
  assert.equal(B._franjaDeHora('9:00AM'), 'AM');
  assert.equal(B._franjaDeHora('2:00PM'), 'PM');
  assert.equal(B._franjaDeHora('12:00PM'), 'PM');
  assert.equal(B._franjaDeHora(''), '');
});

test('backend: novedad TODOS · DIA bloquea todo el rango; inactiva no', opts, () => {
  const B = cargarBackend();
  const novedad = {
    desde: new Date(2027, 4, 10), hasta: new Date(2027, 4, 21),
    sustanciador: 'TODOS', franja: 'DIA', activa: true
  };
  // Dentro del rango (Patricia 9AM), fuera, y los bordes.
  assert.equal(B._cupoBloqueadoPorNovedad(cupo({
    idCupo: '20270510-0900-PATRICIA', fecha: new Date(2027, 4, 10),
    sustanciador: 'PATRICIA LÓPEZ', hora: '9:00AM'
  }), [novedad]), true);
  assert.equal(B._cupoBloqueadoPorNovedad(cupo({
    idCupo: '20270521-1400-VICTOR', fecha: new Date(2027, 4, 21),
    sustanciador: 'VICTOR QUIROZ', hora: '2:00PM'
  }), [novedad]), true);
  assert.equal(B._cupoBloqueadoPorNovedad(cupo({
    idCupo: '20270524-0900-VICTOR', fecha: new Date(2027, 4, 24) // lunes siguiente
  }), [novedad]), false);
  // Desactivar la novedad devuelve los cupos.
  assert.equal(B._cupoBloqueadoPorNovedad(cupo(), [Object.assign({}, novedad, { activa: false })]), false);
});

test('backend: novedad de un sustanciador y una sola franja (AM no toca la tarde)', opts, () => {
  const B = cargarBackend();
  const novedad = {
    desde: new Date(2027, 4, 10), hasta: new Date(2027, 4, 10),
    sustanciador: 'Patricia López', franja: 'AM', activa: true // sin tildes da igual
  };
  assert.equal(B._cupoBloqueadoPorNovedad(cupo({
    idCupo: '20270510-0900-PATRICIA', fecha: new Date(2027, 4, 10),
    sustanciador: 'PATRICIA LÓPEZ', hora: '9:00AM'
  }), [novedad]), true);
  // Su propia tarde sí queda libre, y la mañana de otro también.
  assert.equal(B._cupoBloqueadoPorNovedad(cupo({
    idCupo: '20270510-1400-PATRICIA', fecha: new Date(2027, 4, 10),
    sustanciador: 'PATRICIA LÓPEZ', hora: '2:00PM'
  }), [novedad]), false);
  assert.equal(B._cupoBloqueadoPorNovedad(cupo({
    idCupo: '20270510-0900-VICTOR', sustanciador: 'VICTOR QUIROZ'
  }), [novedad]), false);
});

test('backend: novedad que termina el mismo día del cupo sí lo cubre (HASTA inclusivo)', opts, () => {
  const B = cargarBackend();
  const novedad = {
    desde: new Date(2027, 3, 5), hasta: new Date(2027, 3, 5),
    sustanciador: 'TODOS', franja: 'DIA', activa: true
  };
  assert.equal(B._cupoBloqueadoPorNovedad(cupo(), [novedad]), true);
});

test('backend: _cuposDisponibles — libres y futuros, ordenados por fecha y hora', opts, () => {
  const B = cargarBackend();
  const cupos = [
    cupo({ idCupo: '20270412-0900-VICTOR', fecha: new Date(2027, 3, 12) }),
    cupo({ idCupo: '20270405-1400-VICTOR', fecha: new Date(2027, 3, 5), hora: '2:00PM' }),
    cupo({ idCupo: '20270405-0900-VICTOR' }),
    cupo({ idCupo: '20260301-0900-VICTOR', fecha: new Date(2026, 2, 1),
      fechaTexto: '01/03/2026' }), // pasado (antes de HOY)
    cupo({ idCupo: '20270405-0900-JUANSE', fecha: new Date(2027, 3, 5),
      sustanciador: 'JUANSE PINZÓN', estado: 'RESERVADO', radicado: '20261011111' }),
    cupo({ idCupo: '20270405-0900-SINFECHA', fecha: null }) // fecha ilegible
  ];
  const libres = B._cuposDisponibles(cupos, [], HOY);
  assert.deepEqual(Array.from(libres.map(c => c.idCupo)), [
    '20270405-0900-VICTOR',    // primero: 05/04 9:00
    '20270405-1400-VICTOR',    // mismo día, 2:00PM
    '20270412-0900-VICTOR'
  ]);
});

test('backend: empate de fecha y hora — primero el sustanciador con menos reservas del mes', opts, () => {
  const B = cargarBackend();
  const mes = new Date(2027, 3, 5);
  const cupos = [
    cupo({ idCupo: '20270405-0900-VICTOR', sustanciador: 'VICTOR QUIROZ' }),
    cupo({ idCupo: '20270405-0900-JUANSE', fecha: mes, sustanciador: 'JUANSE PINZÓN' }),
    // Víctor ya tiene 2 reservas en abril; Juanse ninguna.
    cupo({ idCupo: '20270401-0900-VICTOR', fecha: new Date(2027, 3, 1),
      sustanciador: 'VICTOR QUIROZ', estado: 'RESERVADO', radicado: '20261000001' }),
    cupo({ idCupo: '20270401-1400-VICTOR', fecha: new Date(2027, 3, 1), hora: '2:00PM',
      sustanciador: 'VICTOR QUIROZ', estado: 'RESERVADO', radicado: '20261000002' })
  ];
  const libres = B._cuposDisponibles(cupos, [], HOY);
  assert.equal(libres[0].idCupo, '20270405-0900-JUANSE');
  assert.equal(libres[1].idCupo, '20270405-0900-VICTOR');
});

test('backend: reservar un cupo libre y futuro → ok', opts, () => {
  const B = cargarBackend();
  const r = B._decisionReservaCupo(cupo(), '20261011111', [], [], HOY);
  // Los objetos vienen del reino del vm: se comparan por campo, no por estructura.
  assert.equal(r.ok, true);
  assert.equal(r.motivo, undefined);
});

test('backend: cupo reservado por otro → ocupado; reservado por el mismo radicado → idempotente', opts, () => {
  const B = cargarBackend();
  const ocupado = cupo({ estado: 'RESERVADO', radicado: '20261022222' });
  const r = B._decisionReservaCupo(ocupado, '20261011111', [], [], HOY);
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'ocupado');
  // Reintento del mismo radicado (se coló del dedup): no es error.
  const propio = B._decisionReservaCupo(ocupado, '20261022222', [], [], HOY);
  assert.equal(propio.ok, true);
  assert.equal(propio.yaEraSuyo, true);
  // CANCELADO tampoco se ofrece.
  assert.equal(B._decisionReservaCupo(cupo({ estado: 'CANCELADO' }), '20261011111', [], [], HOY).motivo, 'ocupado');
});

test('backend: cupo pasado → pasado', opts, () => {
  const B = cargarBackend();
  const r = B._decisionReservaCupo(
    cupo({ fecha: new Date(2026, 9, 12), fechaTexto: '12/10/2026' }), '20261011111', [], [], HOY);
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'pasado');
  // El mismo día ya no sirve: hacen falta 3 días hábiles de anticipación (2026-10-22).
  assert.equal(B._decisionReservaCupo(
    cupo({ fecha: new Date(2026, 9, 19), hora: '2:00PM' }), '20261011111', [], [], HOY).ok, false);
});

test('backend: cupo dentro de una novedad → novedad', opts, () => {
  const B = cargarBackend();
  const novedad = {
    desde: new Date(2027, 3, 5), hasta: new Date(2027, 3, 5),
    sustanciador: 'TODOS', franja: 'DIA', activa: true
  };
  const r = B._decisionReservaCupo(cupo(), '20261011111', [], [novedad], HOY);
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'novedad');
});

test('backend: el radicado ya tiene audiencia futura → yaCitado, con el cupo incluido', opts, () => {
  const B = cargarBackend();
  const propia = cupo({
    idCupo: '20270405-0900-JUANSE', fecha: new Date(2027, 3, 5),
    sustanciador: 'JUANSE PINZÓN', estado: 'RESERVADO', radicado: '20261011111'
  });
  const r = B._decisionReservaCupo(cupo(), '20261011111', [propia], [], HOY);
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'yaCitado');
  assert.equal(r.cupo.idCupo, '20270405-0900-JUANSE');
  // Una reserva ya pasada del mismo radicado no cuenta: se puede citar de nuevo.
  const vieja = cupo({
    idCupo: '20260901-0900-JUANSE', fecha: new Date(2026, 8, 1),
    estado: 'RESERVADO', radicado: '20261011111'
  });
  assert.equal(B._decisionReservaCupo(cupo(), '20261011111', [vieja], [], HOY).ok, true);
});

test('backend: _cuposAfectadosPorNovedad — solo reservas dentro del rango (no las libres)', opts, () => {
  const B = cargarBackend();
  const novedad = {
    desde: new Date(2027, 4, 10), hasta: new Date(2027, 4, 21),
    sustanciador: 'TODOS', franja: 'DIA', activa: true
  };
  const cupos = [
    cupo({ idCupo: '20270510-0900-VICTOR', fecha: new Date(2027, 4, 10),
      estado: 'RESERVADO', radicado: '20261011111' }),
    cupo({ idCupo: '20270517-1400-JUANSE', fecha: new Date(2027, 4, 17), hora: '2:00PM',
      sustanciador: 'JUANSE PINZÓN', estado: 'RESERVADO', radicado: '20261022222' }),
    cupo({ idCupo: '20270524-0900-VICTOR', fecha: new Date(2027, 4, 24) }), // fuera del rango
    cupo({ idCupo: '20270510-0900-PATRICIA', fecha: new Date(2027, 4, 10),
      sustanciador: 'PATRICIA LÓPEZ' }) // libre: no es una citación que mover
  ];
  const afectados = B._cuposAfectadosPorNovedad(cupos, novedad);
  assert.deepEqual(Array.from(afectados.map(c => c.idCupo)),
    ['20270510-0900-VICTOR', '20270517-1400-JUANSE']);
});

test('backend: _horaCitacionBonita da el formato con que el formulario escribe FECHA CITACION', opts, () => {
  const B = cargarBackend();
  assert.equal(B._horaCitacionBonita('9:00AM'), '9:00 AM');
  assert.equal(B._horaCitacionBonita('2:00PM'), '2:00 PM');
  assert.equal(B._horaCitacionBonita('10:00AM'), '10:00 AM');
});

// ── TASK 1b: festivos y días hábiles (vencimiento de apartados) ──

test('backend: _esDiaHabilCO conoce los festivos (Semana Santa y Chiquinquirá 2027)', opts, () => {
  const B = cargarBackend();
  assert.equal(B._esDiaHabilCO(new Date(2027, 2, 25)), false); // Jueves Santo
  assert.equal(B._esDiaHabilCO(new Date(2027, 2, 26)), false); // Viernes Santo
  assert.equal(B._esDiaHabilCO(new Date(2027, 6, 12)), false); // Chiquinquirá → lunes 12/07/2027
  assert.equal(B._esDiaHabilCO(new Date(2027, 0, 1)), false);  // Año Nuevo
  assert.equal(B._esDiaHabilCO(new Date(2027, 3, 24)), false); // sábado
  assert.equal(B._esDiaHabilCO(new Date(2027, 2, 24)), true);  // miércoles común
  assert.equal(B._esDiaHabilCO(new Date(2027, 6, 13)), true);  // martes tras el festivo
});

test('backend: _diasHabilesEntre cuenta hábiles estrictos entre las fechas', opts, () => {
  const B = cargarBackend();
  // De lunes 22/03/2027 a lunes 29/03: martes 23, miércoles 24 (jueves y
  // viernes son Semana Santa) y el propio lunes 29 = 3 hábiles.
  assert.equal(B._diasHabilesEntre(new Date(2027, 2, 22), new Date(2027, 2, 29)), 3);
  // Mismo día: 0. Hasta antes de desde: 0.
  assert.equal(B._diasHabilesEntre(new Date(2027, 2, 22), new Date(2027, 2, 22)), 0);
  assert.equal(B._diasHabilesEntre(new Date(2027, 2, 29), new Date(2027, 2, 22)), 0);
});

test('backend: _apartadoVencido — vence al pasar 2 días hábiles desde APARTADO_EN', opts, () => {
  const B = cargarBackend();
  const apartado = cupo({
    estado: 'APARTADO', apartadoPara: 'ALEJANDRO GIRALDO',
    apartadoEn: new Date(2027, 2, 22), // lunes
    fecha: new Date(2027, 4, 3)        // cupo lejano: la rama de 5 días no aplica
  });
  assert.equal(B._apartadoVencido(apartado, new Date(2027, 2, 23)), false); // martes (1 hábil)
  assert.equal(B._apartadoVencido(apartado, new Date(2027, 2, 24)), false); // miércoles (2 hábiles)
  // Jueves y viernes son Semana Santa: los festivos no descuentan margen.
  assert.equal(B._apartadoVencido(apartado, new Date(2027, 2, 25)), false);
  assert.equal(B._apartadoVencido(apartado, new Date(2027, 2, 26)), false);
  assert.equal(B._apartadoVencido(apartado, new Date(2027, 2, 29)), true);  // lunes siguiente (3 hábiles)
});

test('backend: _venceApartado — último día hábil garantizado (F04)', opts, () => {
  const B = cargarBackend();
  const dia = (d) => d && [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-');
  // Apartado el lunes 22/03/2027, cupo lejano: no vence hasta el lunes 29, pero
  // jueves 25 y viernes 26 son Semana Santa: lo garantizado es el miércoles 24.
  assert.equal(dia(B._venceApartado(cupo({ estado: 'APARTADO', apartadoPara: 'X',
    apartadoEn: new Date(2027, 2, 22), fecha: new Date(2027, 4, 3) }))), '2027-3-24');
  // Cupo el miércoles 14/07/2027, apartado el jueves 01/07: vence el martes
  // 06 (2 hábiles y faltan 5). El lunes 05 es festivo (San Pedro trasladado):
  // lo garantizado es el viernes 02.
  assert.equal(dia(B._venceApartado(cupo({ estado: 'APARTADO', apartadoPara: 'X',
    apartadoEn: new Date(2027, 6, 1), fecha: new Date(2027, 6, 14) }))), '2027-7-2');
  // Sin fecha de apartado no se promete nada.
  assert.equal(B._venceApartado(cupo({ estado: 'APARTADO', apartadoPara: 'X', fecha: new Date(2027, 6, 14) })), null);
  assert.equal(B._venceApartado(cupo({ estado: 'LIBRE', fecha: new Date(2027, 6, 14) })), null);
});

test('backend: _apartadoVencido — vence cuando faltan 5 días hábiles o menos para el cupo', opts, () => {
  const B = cargarBackend();
  // Cupo el miércoles 14/07/2027. El conteo llega hasta el día del cupo
  // inclusive: «faltan N días hábiles» cuenta los días de trabajo que quedan,
  // y el de la audiencia es el último. El apartado se renueva cada assert
  // para que la rama de los 2 días hábiles nunca dispare antes.
  const apartado = (hoy) => cupo({
    estado: 'APARTADO', apartadoPara: 'ALEJANDRO GIRALDO',
    apartadoEn: new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1),
    fecha: new Date(2027, 6, 14)
  });
  assert.equal(B._apartadoVencido(apartado(new Date(2027, 6, 2)), new Date(2027, 6, 2)), false);  // vie: faltan 7
  assert.equal(B._apartadoVencido(apartado(new Date(2027, 6, 5)), new Date(2027, 6, 5)), false);  // lun: faltan 6 (el 12/07 es festivo)
  assert.equal(B._apartadoVencido(apartado(new Date(2027, 6, 6)), new Date(2027, 6, 6)), true);   // mar: faltan 5 (borde)
  assert.equal(B._apartadoVencido(apartado(new Date(2027, 6, 13)), new Date(2027, 6, 13)), true); // la víspera
  assert.equal(B._apartadoVencido(apartado(new Date(2027, 6, 14)), new Date(2027, 6, 14)), true); // el propio día
});

test('backend: _apartadoVencido — sin APARTADO_EN o sin fecha del cupo se devuelve a LIBRE', opts, () => {
  const B = cargarBackend();
  assert.equal(B._apartadoVencido(cupo({ estado: 'APARTADO', apartadoPara: 'X', apartadoEn: null }), HOY), true);
  assert.equal(B._apartadoVencido(cupo({ estado: 'APARTADO', apartadoPara: 'X', apartadoEn: HOY, fecha: null }), HOY), true);
  // Un cupo no apartado no vence por esta regla.
  assert.equal(B._apartadoVencido(cupo(), HOY), false);
});

// ── TASK 1b: apartados y _decisionReservaCupo ──

test('backend: un cupo apartado no sale en _cuposDisponibles', opts, () => {
  const B = cargarBackend();
  const cupos = [
    cupo({ idCupo: '20270405-0900-VICTOR' }),
    cupo({ idCupo: '20270412-0900-VICTOR', fecha: new Date(2027, 3, 12),
      estado: 'APARTADO', apartadoPara: 'ALEJANDRO GIRALDO' })
  ];
  const libres = B._cuposDisponibles(cupos, [], HOY);
  assert.deepEqual(Array.from(libres.map(c => c.idCupo)), ['20270405-0900-VICTOR']);
});

test('backend: _decisionReservaCupo — el apartado propio reserva, el ajeno da ocupado', opts, () => {
  const B = cargarBackend();
  const apartado = cupo({ estado: 'APARTADO', apartadoPara: 'ALEJANDRO GIRALDO' });
  assert.equal(B._decisionReservaCupo(apartado, '20261011111', [], [], HOY, 'ALEJANDRO GIRALDO').ok, true);
  assert.equal(B._decisionReservaCupo(apartado, '20261011111', [], [], HOY, 'MAURICIO VÉLEZ').motivo, 'ocupado');
  // Sin nombre (sesión sin usuario) no se entrega a nadie.
  assert.equal(B._decisionReservaCupo(apartado, '20261011111', [], [], HOY, '').motivo, 'ocupado');
  // El apartado propio sigue pasando por fecha y novedades.
  assert.equal(B._decisionReservaCupo(
    cupo({ estado: 'APARTADO', apartadoPara: 'ALEJANDRO GIRALDO', fecha: new Date(2026, 9, 1) }),
    '20261011111', [], [], HOY, 'ALEJANDRO GIRALDO').motivo, 'pasado');
});

// ── TASK 1b: citado ──

test('backend: _validarDatosCitado — vacío = se cita a quien atendió', opts, () => {
  const B = cargarBackend();
  assert.equal(B._validarDatosCitado({ citado: '', documentoCitado: '' }).usarVisita, true);
  assert.equal(B._validarDatosCitado({}).usarVisita, true);
});

test('backend: _validarDatosCitado — documento de 5 a 12 dígitos, sin calidad', opts, () => {
  const B = cargarBackend();
  const r = B._validarDatosCitado({ citado: 'ANA GÓMEZ', documentoCitado: '12345678' });
  assert.equal(r.ok, true);
  assert.equal(r.documento, '12345678');
  assert.equal(r.calidad, undefined);
  assert.equal(B._validarDatosCitado({ citado: 'ANA', documentoCitado: '1234' }).ok, false);
  assert.equal(B._validarDatosCitado({ citado: 'ANA', documentoCitado: '1234567890123' }).ok, false);
  assert.equal(B._validarDatosCitado({ citado: 'ANA', documentoCitado: '12A4567' }).ok, false);
  assert.equal(B._validarDatosCitado({ citado: '', documentoCitado: '12345678' }).ok, false);
});

test('backend: _validarDatosCitado — «No aportó documento» deja constancia', opts, () => {
  const B = cargarBackend();
  const r = B._validarDatosCitado({ citado: 'ANA', documentoCitado: '', sinDocumento: true });
  assert.equal(r.ok, true);
  assert.equal(r.documento, 'NO APORTA');
  assert.equal(B._validarDatosCitado({ citado: 'ANA', documentoCitado: '' }).ok, false);
});

// ── TASK 3b: la cita se pide en campo por radicado o por N° de orden ──

test('backend: _normOrdenPolicia compara sin ceros a la izquierda', opts, () => {
  const B = cargarBackend();
  assert.equal(B._normOrdenPolicia('2026-09-015'), '2026-9-15');
  assert.equal(B._normOrdenPolicia(' 2026-9-15 '), '2026-9-15');
  assert.equal(B._normOrdenPolicia('N/A'), '');
  assert.equal(B._normOrdenPolicia('20261011111'), '');
});

test('backend: _cupoDelCaso — por radicado o por orden', opts, () => {
  const B = cargarBackend();
  const porOrden = cupo({ estado: 'RESERVADO', ordenPolicia: '2026-09-386' });
  assert.equal(B._cupoDelCaso(porOrden, '', '2026-9-386'), true);
  assert.equal(B._cupoDelCaso(porOrden, '20261011111', ''), false);
  const porRad = cupo({ estado: 'RESERVADO', radicado: '20261011111' });
  assert.equal(B._cupoDelCaso(porRad, '20261011111', ''), true);
});

test('backend: reservado por la misma orden → idempotente; por otra → ocupado', opts, () => {
  const B = cargarBackend();
  const c = cupo({ estado: 'RESERVADO', ordenPolicia: '2026-09-386' });
  assert.equal(B._decisionReservaCupo(c, '', [], [], HOY, 'ANA', '2026-9-386').ok, true);
  assert.equal(B._decisionReservaCupo(c, '', [], [], HOY, 'ANA', '2026-09-401').motivo, 'ocupado');
});

test('backend: _reservaVigenteDelCaso — la más próxima, de hoy en adelante, por radicado u orden', opts, () => {
  const B = cargarBackend();
  const a = cupo({ idCupo: 'a', estado: 'RESERVADO', ordenPolicia: '2026-09-386', fecha: new Date(2027, 3, 12) });
  const b = cupo({ idCupo: 'b', estado: 'RESERVADO', ordenPolicia: '2026-09-386', fecha: new Date(2027, 3, 5) });
  const vieja = cupo({ idCupo: 'v', estado: 'RESERVADO', radicado: '20261011111', fecha: new Date(2026, 9, 1) });
  assert.equal(B._reservaVigenteDelCaso([a, b], '', HOY, '2026-9-386').idCupo, 'b');
  assert.equal(B._reservaVigenteDelCaso([vieja], '20261011111', HOY, ''), null);
  assert.equal(B._reservaVigenteDelCaso([a], '', HOY, ''), null);
});

// La lista de audiencias decía «Sin documento» cuando se citaba a quien atendió
// (CITADO vacío): solo se miraba DOCUMENTO_CITADO (2026-11-03).
test('backend: _documentoDelCitado — el del citado, o la cédula de quien atendió', opts, () => {
  const B = cargarBackend();
  // Se citó a otra persona: su documento, tal cual (NO APORTA incluido).
  assert.equal(B._documentoDelCitado({ citado: 'PEDRO', documentoCitado: '43123456', atiende: 'ANA', idAtiende: '70327988' }), '43123456');
  assert.equal(B._documentoDelCitado({ citado: 'PEDRO', documentoCitado: 'NO APORTA', atiende: 'ANA', idAtiende: '70327988' }), 'NO APORTA');
  assert.equal(B._documentoDelCitado({ citado: 'PEDRO', documentoCitado: '', atiende: 'ANA', idAtiende: '70327988' }), '');
  // Se cita a quien atendió: su cédula, con o sin puntos.
  assert.equal(B._documentoDelCitado({ citado: '', atiende: 'ANA', idAtiende: '70327988' }), '70327988');
  assert.equal(B._documentoDelCitado({ citado: '', atiende: 'ANA', idAtiende: '1.000.564.849' }), '1000564849');
  // Lo que no es una cédula no cuenta.
  for (const id of ['No aporta', 'No se atiende / No suministra datos', '900123456-7', 'PPT 123456', '1234', '']) {
    assert.equal(B._documentoDelCitado({ citado: '', atiende: 'ANA', idAtiende: id }), '', '«' + id + '»');
  }
  // Sin nadie a quien citar, o sin visita, nada.
  assert.equal(B._documentoDelCitado({ citado: '', atiende: '', idAtiende: '70327988' }), '');
  assert.equal(B._documentoDelCitado(null), '');
});

test('backend: _filaExcelCitacion — 10 columnas en el orden del Excel, citado de la visita', opts, () => {
  const B = cargarBackend();
  const c = cupo({ estado: 'RESERVADO', radicado: '20261011111', reservadoPor: 'ALEJANDRO GIRALDO' });
  const visita = { radicado: '20261011111', fechaRadicado: '02/03/2026', quejoso: 'JUAN PÉREZ',
    atiende: 'MARÍA GÓMEZ', citado: '', citacion: '05/04/2027 · 9:00 AM', direccion: 'CL 50 # 32-10', barrio: 'NIQUÍA', expediente: '' };
  const f = B._filaExcelCitacion(c, visita);
  assert.equal(f.length, 10);
  assert.equal(f[9], ''); // OBSERVACIONES vacía
  assert.deepEqual(Array.from(f.slice(0, 9)), ['20261011111', '02/03/2026', 'JUAN PÉREZ', 'MARÍA GÓMEZ',
    'CL 50 # 32-10 - NIQUÍA', '05/04/2027', '9:00AM', 'VICTOR QUIROZ', 'NUEVO']);
  // Citado distinto de quien atendió, con documento; expediente numérico.
  const g = B._filaExcelCitacion(c, Object.assign({}, visita,
    { citado: 'PEDRO RUIZ', documentoCitado: '43123456', expediente: '2201' }));
  assert.equal(g[3], 'PEDRO RUIZ - C.C. 43123456');
  assert.equal(g[8], '2201');
  // «No aportó documento»: solo el nombre.
  assert.equal(B._filaExcelCitacion(c, Object.assign({}, visita,
    { citado: 'PEDRO RUIZ', documentoCitado: 'NO APORTA' }))[3], 'PEDRO RUIZ');
  // Se cita a quien atendió: su cédula sale de ID PERSONA ATIENDE, sin puntos.
  assert.equal(B._filaExcelCitacion(c, Object.assign({}, visita, { idAtiende: '43.123.456' }))[3],
    'MARÍA GÓMEZ - C.C. 43123456');
  assert.equal(B._filaExcelCitacion(c, Object.assign({}, visita, { citacion: 'No se deja citación' }))[3], '', 'no se le dejó citación');
  assert.equal(B._visitaEstaCompletada({ estado: 'COMPLETADA' }), true);
  assert.equal(B._visitaEstaCompletada(null), false);
});

// ── TASK 3a: _estadoCupoAgenda (estado para la pestaña «Audiencias») ──
test('backend: _estadoCupoAgenda — RESERVADO tal cual, APARTADO sale LIBRE', opts, () => {
  const B = cargarBackend();
  assert.equal(B._estadoCupoAgenda(cupo({ estado: 'RESERVADO' }), []).estado, 'RESERVADO');
  assert.equal(B._estadoCupoAgenda(cupo({ estado: 'APARTADO' }), []).estado, 'LIBRE');
  assert.equal(B._estadoCupoAgenda(cupo({ estado: '' }), []).estado, 'LIBRE');
});

test('backend: _estadoCupoAgenda — novedad activa bloquea con su motivo; inactiva no', opts, () => {
  const B = cargarBackend();
  const vacaciones = {
    desde: new Date(2027, 4, 10), hasta: new Date(2027, 4, 21),
    sustanciador: 'PATRICIA LÓPEZ', franja: 'DIA', motivo: 'Vacaciones', activa: true
  };
  const dentro = B._estadoCupoAgenda(cupo({
    fecha: new Date(2027, 4, 12), sustanciador: 'Patricia Lopez', hora: '9:00AM'
  }), [vacaciones]);
  assert.equal(dentro.estado, 'BLOQUEADO');
  assert.equal(dentro.motivoBloqueo, 'Vacaciones');
  // Otro sustanciador u otro día: LIBRE.
  assert.equal(B._estadoCupoAgenda(cupo({
    fecha: new Date(2027, 4, 12), sustanciador: 'VICTOR QUIROZ', hora: '9:00AM'
  }), [vacaciones]).estado, 'LIBRE');
  assert.equal(B._estadoCupoAgenda(cupo({
    fecha: new Date(2027, 4, 25), sustanciador: 'PATRICIA LÓPEZ', hora: '9:00AM'
  }), [vacaciones]).estado, 'LIBRE');
  // Inactiva no bloquea (quitar la novedad devuelve los cupos).
  assert.equal(B._estadoCupoAgenda(cupo({
    fecha: new Date(2027, 4, 12), sustanciador: 'PATRICIA LÓPEZ', hora: '9:00AM'
  }), [Object.assign({}, vacaciones, { activa: false })]).estado, 'LIBRE');
  // Sin motivo la línea no queda vacía.
  const sinMotivo = B._estadoCupoAgenda(cupo({
    fecha: new Date(2027, 4, 12), sustanciador: 'PATRICIA LÓPEZ', hora: '9:00AM'
  }), [Object.assign({}, vacaciones, { motivo: '' })]);
  assert.equal(sinMotivo.estado, 'BLOQUEADO');
  assert.equal(sinMotivo.motivoBloqueo, 'Día sin audiencias');
});

// ── 2026-10-22: anticipación, hora con espacio, fila limpia, cita del caso ──

test('backend: no se ofrecen cupos a menos de 3 días hábiles', opts, () => {
  const B = cargarBackend();
  const hoy = B.fechaEnVm(2027, 3, 5); // lun 05/04/2027
  const cerca = cupo({ idCupo: 'cerca', fecha: B.fechaEnVm(2027, 3, 7) });  // 2 hábiles
  const justo = cupo({ idCupo: 'justo', fecha: B.fechaEnVm(2027, 3, 8) });  // 3 hábiles
  assert.deepEqual(Array.from(B._cuposDisponibles([cerca, justo], [], hoy).map(c => c.idCupo)), ['justo']);
  assert.equal(B._decisionReservaCupo(cerca, '20261011111', [], [], hoy, 'ANA').motivo, 'pasado');
  // Un apartado propio sí se reserva aunque esté cerca (se apartó con tiempo).
  const ap = cupo({ idCupo: 'ap', fecha: B.fechaEnVm(2027, 3, 7), estado: 'APARTADO', apartadoPara: 'ANA' });
  assert.equal(B._decisionReservaCupo(ap, '20261011111', [], [], hoy, 'ANA').ok, true);
});

test('backend: la hora con espacio («9:00 AM») se entiende', opts, () => {
  const B = cargarBackend();
  assert.equal(B._minutosHora('9:00 AM'), 540);
  assert.equal(B._franjaDeHora('2:00 PM'), 'PM');
});

test('backend: la fila del Excel no lleva tabuladores ni saltos de línea', opts, () => {
  const B = cargarBackend();
  const f = B._filaExcelCitacion(cupo({ estado: 'RESERVADO', radicado: '1' }),
    { radicado: '1', direccion: 'CL 50\n# 32-10', quejoso: 'JUAN\tPÉREZ', atiende: 'ANA' });
  assert.equal(f[2], 'JUAN PÉREZ');
  assert.ok(f.join('').indexOf('\n') < 0);
});

test('backend: la cita es del caso — gana la visita completada', opts, () => {
  const B = cargarBackend();
  const comp = { radicado: '20261011111', completada: true };
  const viva = { radicado: '20261011111', completada: false };
  const vis = { porRadicado: { '20261011111': viva }, compRadicado: { '20261011111': comp },
    porIdVisita: {}, porOrden: {}, compOrden: {} };
  assert.equal(B._visitaDeCupo(vis, { radicado: '20261011111' }), comp);
  const sinComp = { porRadicado: { '20261011111': viva }, compRadicado: {}, porIdVisita: {}, porOrden: {}, compOrden: {} };
  assert.equal(B._visitaDeCupo(sinComp, { radicado: '20261011111' }), viva);
});

// 2026-12-03 (caso OFICIO-2026-09-301): la cita pedida en la visita 2, aún
// INICIADO, no toma la visita 1 completada ni sale «Por copiar».
test('backend: el cupo con ID_VISITA es de esa visita, no de la completada del caso', opts, () => {
  const B = cargarBackend();
  const v1 = { radicado: 'OFICIO-2026-09-301', completada: true };
  const v2 = { radicado: 'OFICIO-2026-09-301', completada: false };
  const vis = { porRadicado: { 'OFICIO-2026-09-301': v2 }, compRadicado: { 'OFICIO-2026-09-301': v1 },
    porIdVisita: { 'id-v1': v1, 'id-v2': v2 }, porOrden: {}, compOrden: {} };
  assert.equal(B._visitaDeCupo(vis, { radicado: 'OFICIO-2026-09-301', idVisita: 'id-v2' }), v2);
  assert.equal(B._visitaDeCupo(vis, { radicado: 'OFICIO-2026-09-301', idVisita: 'id-v1' }), v1);
  // ID que ya no está en la hoja: vuelve a la regla del caso.
  assert.equal(B._visitaDeCupo(vis, { radicado: 'OFICIO-2026-09-301', idVisita: 'id-borrado' }), v1);
});

// ── «Cupos como lista» (2026-11-03) ──

test('backend: _idCupoAS — el mismo id que arma el Office Script', opts, () => {
  const B = cargarBackend();
  const f = B.fechaEnVm(2027, 3, 5); // 05/04/2027
  assert.equal(B._idCupoAS(f, '9:00AM', 'VICTOR QUIROZ'), '20270405-0900-VICTOR');
  assert.equal(B._idCupoAS(f, '2:00PM', 'VICTOR QUIROZ'), '20270405-1400-VICTOR');
  assert.equal(B._idCupoAS(f, '12:00PM', 'VICTOR QUIROZ'), '20270405-1200-VICTOR');
  // El primer nombre, sin tildes: 'JUANSE PINZÓN' → JUANSE.
  assert.equal(B._idCupoAS(f, '9:00AM', 'JUANSE PINZÓN'), '20270405-0900-JUANSE');
});

test('backend: _planAgregarCupos — crea y omite por cada motivo', opts, () => {
  const B = cargarBackend();
  const hoy = new Date(2027, 3, 5); // lunes 05/04/2027
  const existentes = [cupo()]; // 05/04/2027 · 9:00AM · VICTOR QUIROZ
  const p = (extra) => Object.assign({
    fecha: '06/04/2027', hora: '9:00AM', sustanciador: 'VICTOR QUIROZ'
  }, extra);
  const plan = B._planAgregarCupos(existentes, [
    p({}),                                   // crea (martes 06/04)
    p({ fecha: 'nada' }),                    // fecha no válida
    p({ hora: '9:00' }),                     // hora no válida (sin AM/PM)
    p({ sustanciador: ' ' }),                // sin sustanciador
    p({ fecha: '04/04/2027' }),              // fecha pasada (domingo anterior a hoy)
    p({ fecha: '10/04/2027' }),              // fin de semana (sábado)
    p({ fecha: '12/07/2027' }),              // festivo: Chiquinquirá → lunes 12/07/2027
    p({ hora: '2:00PM' }),                   // crea (mismo día, otra hora)
    p({}),                                   // ya existe: repetido dentro del pedido
    p({ fecha: '05/04/2027' }),              // ya existe contra los cupos existentes
    p({ fecha: '13/07/2027', hora: '9:00 am', sustanciador: 'patricia lópez' }) // crea
  ], hoy);
  assert.equal(plan.crear.length, 3);
  // Fecha como Date por partes (06/04/2027), texto DD/MM/YYYY y día en minúscula.
  assert.equal(plan.crear[0].fecha.getDate(), 6);
  assert.equal(plan.crear[0].fecha.getMonth(), 3);
  assert.equal(plan.crear[0].fecha.getFullYear(), 2027);
  assert.equal(plan.crear[0].fechaTexto, '06/04/2027');
  assert.equal(plan.crear[0].dia, 'martes');
  assert.equal(plan.crear[0].idCupo, '20270406-0900-VICTOR');
  assert.equal(plan.crear[1].idCupo, '20270406-1400-VICTOR');
  assert.equal(plan.crear[2].idCupo, '20270713-0900-PATRICIA');
  assert.deepEqual(Array.from(plan.omitidos.map(o => o.motivo)), [
    'fecha no válida', 'hora no válida', 'sin sustanciador',
    'fecha pasada', 'fin de semana', 'festivo', 'ya existe', 'ya existe'
  ]);
  // El omitido conserva los datos del pedido (para el reporte al admin).
  assert.equal(plan.omitidos[5].fecha, '12/07/2027');
  assert.equal(plan.omitidos[5].sustanciador, 'VICTOR QUIROZ');
});

test('backend: _decisionEliminarCupo — libre y POR_APARTAR se pueden, lo demás no', opts, () => {
  const B = cargarBackend();
  assert.equal(B._decisionEliminarCupo('LIBRE'), null);
  assert.equal(B._decisionEliminarCupo(''), null);
  assert.equal(B._decisionEliminarCupo('POR_APARTAR'), null);
  assert.equal(B._decisionEliminarCupo('RESERVADO'), 'Tiene una cita: libérala primero');
  assert.equal(B._decisionEliminarCupo('APARTADO'), 'Está apartado por un inspector');
  assert.equal(B._decisionEliminarCupo('CANCELADO'), 'Estado CANCELADO');
});

test('backend: un POR_APARTAR no sale en _cuposDisponibles', opts, () => {
  const B = cargarBackend();
  const libres = B._cuposDisponibles([
    cupo(),
    cupo({ idCupo: '20270412-0900-VICTOR', fecha: new Date(2027, 3, 12),
      estado: 'POR_APARTAR' })
  ], [], HOY);
  assert.deepEqual(Array.from(libres.map(c => c.idCupo)), ['20270405-0900-VICTOR']);
});

test('backend: _estadoCupoAgenda — POR_APARTAR sale tal cual; BLOQUEADO trae novedadId', opts, () => {
  const B = cargarBackend();
  const porApartar = B._estadoCupoAgenda(cupo({ estado: 'POR_APARTAR' }), []);
  assert.equal(porApartar.estado, 'POR_APARTAR');
  assert.equal(porApartar.motivoBloqueo, '');
  const novedad = { id: 'NOV-1', desde: new Date(2027, 3, 5), hasta: new Date(2027, 3, 5),
    sustanciador: 'TODOS', franja: 'DIA', motivo: 'Capacitación', activa: true };
  const bloqueado = B._estadoCupoAgenda(cupo(), [novedad]);
  assert.equal(bloqueado.estado, 'BLOQUEADO');
  assert.equal(bloqueado.motivoBloqueo, 'Capacitación');
  assert.equal(bloqueado.novedadId, 'NOV-1');
  // Un cupo libre no trae novedadId.
  assert.equal(B._estadoCupoAgenda(cupo(), []).novedadId, undefined);
});

test('D07: se omite la cita de origen (de cualquier día), nunca una segunda reserva', () => {
  const { citaVigenteDelCaso } = require('../utils.js');
  const source = { radicado: '20261094702', idCupo: 'A', estado: 'RESERVADO', fecha: '19/10/2026' };
  const next = { ...source, idCupo: 'B', fecha: '27/10/2026' };
  const check = (rows, id) => citaVigenteDelCaso(rows, source, source.fecha, id);
  assert.equal(check([source]), source);
  assert.equal(check([source], 'A'), null);
  assert.equal(check([source, next], 'A'), next);
  assert.equal(check([next], 'B'), null, 'el origen futuro tampoco cuenta (2026-12-21)');
  assert.equal(check([source, next], 'B'), source);
  assert.equal(check([source, {...source, idCupo:'C'}], 'A').idCupo, 'C');
});

test('D07: reserva con resultado, reintento, competencia y origen incorrecto', opts, () => {
  const radicado = '20261094702';
  const source = cupo({ idCupo:'A', fecha:HOY, fechaTexto:'19/10/2026', radicado, estado:'RESERVADO', idVisita:'V', fila:2 });
  const before = {...source};
  const next = cupo({ idCupo:'B', fila:3 });
  const slots = [source, next, cupo({ idCupo:'C', fila:4 })];
  const records = [{ PROCESO:'P', TIPO:'Audiencia', FECHA:source.fechaTexto, HORA:source.hora, RESULTADO:'' }];
  const processes = [{ ID:'P', ID_VISITA:'V', RADICADO:radicado }];
  let writes = 0, locked = false;
  const B = cargarBackend({
    LockService:{getScriptLock:()=>({tryLock:()=>locked=true, releaseLock:()=>{locked=false;}})},
    _leerCupos:()=>({cupos:slots}), _leerNovedades:()=>[], _hoyBogota:()=>HOY,
    _liberarApartadosVencidos:()=>false, _visitaParaCupo:()=>null,
    _procSs:()=>({getSheetByName:x=>x}), PROC_HOJA_PROCESOS:'P', PROC_HOJA_ACTUACIONES:'A',
    _procLeer:key=>({filas:key==='P'?processes:records}),
    _escribirCamposCupo:(_,headers,row,fields)=>{
      assert.ok(locked);
      writes++;
      Object.assign(slots.find(s=>s.fila===row), {estado:fields.ESTADO,radicado:fields.RADICADO});
    },
    Logger:{log(){}}, _cupoACliente:c=>c, _invalidarAgendaAudiencias:()=>{}, registrarLog:()=>{},
    Utilities:{formatDate:()=>source.fechaTexto}
  });
  const auth = {usuario:{nombre:'ANA', permisos:['verTodo','pedirCita']}};
  const data = {idCupo:'B', radicado, originSlotId:'A'};
  const reserve = (patch={}, actor=auth) => B.reservarCupo({}, {...data,...patch}, actor);
  assert.equal(B.listarCupos({},data,auth).ok, true, 'ver los cupos no exige el resultado: se anota en la misma hoja');
  assert.match(reserve().error, /qué pasó/);
  records[0].RESULTADO = 'Se realizó';
  assert.equal(B.listarCupos({},data,auth).ok,true);
  assert.equal(reserve({originSlotId:''}).motivo,'yaCitado');
  assert.equal(reserve({originSlotId:'X'}).ok,false);
  assert.equal(reserve({radicado:'20261099999'}).ok,false);
  assert.equal(reserve({idCupo:'A'}).ok,false);
  assert.equal(reserve({}, {usuario:{permisos:['pedirCita']}}).ok,false);
  assert.equal(reserve({}, {usuario:{permisos:['verTodo']}}).ok,false);
  // 2026-12-21: la cita de origen ya no tiene que ser de hoy.
  assert.equal(B._checkHearingOrigin(slots,'A',radicado,'',next.fecha,auth).ok,true);
  assert.equal(B._hasHearingResult(source,processes,[{...records[0],HORA:'2:00PM'}]),false);
  assert.equal(B._hasHearingResult(source,processes,[{...records[0],PROCESO:'OTRO'}]),false);
  assert.equal(B._hasHearingResult(source,processes,[{...records[0],RESULTADO:'',DETALLE:'Cancelada · registro anterior'}]),true);
  // 2026-12-21: la hora en otra forma es la misma hora; el cupo guardado manda sobre la hora.
  const horaOtra = B._procMinutosHoraAud(source.hora) === 540 ? '09:00' : source.hora;
  assert.equal(B._hasHearingResult(source,processes,[{...records[0],HORA:horaOtra}]),true);
  assert.equal(B._hasHearingResult(source,processes,[{...records[0],HORA:'4:00PM',ID_CUPO:'A'}]),true);
  assert.equal(B._hasHearingResult(source,processes,[{...records[0],ID_CUPO:'OTRO'}]),false);
  assert.equal(writes,0);
  assert.equal(reserve().ok,true);
  assert.equal(reserve().yaReservado,true);
  const collision = reserve({idCupo:'C'});
  assert.equal(collision.motivo,'yaCitado');
  assert.match(collision.error,/05\/04\/2027/);
  assert.equal(writes,1);
  assert.deepEqual(source,before);
  assert.equal(locked,false);
});

test('Programar nueva audiencia (2026-12-21): de cualquier día, sin expediente, liberando la de origen y con reintento', opts, () => {
  const radicado = '20261094702';
  const MANANA = new Date(2026, 9, 20);
  // Cita de origen futura (se aplaza), pedida por otra persona, con citado.
  const source = cupo({ idCupo:'A', fecha:new Date(2026, 9, 26), fechaTexto:'26/10/2026', radicado, estado:'RESERVADO',
    idVisita:'V', fila:2, reservadoPor:'OTRA PERSONA', citado:'Luis Peña', documentoCitado:'123', expediente:'0412-2026' });
  const next = cupo({ idCupo:'B', fecha:MANANA, fechaTexto:'20/10/2026', fila:3 });   // mañana: sin anticipación
  const slots = [source, next];
  let processes = [];
  const records = [];
  const escritos = {};
  const B = cargarBackend({
    LockService:{getScriptLock:()=>({tryLock:()=>true, releaseLock:()=>{}})},
    _leerCupos:()=>({cupos:slots}), _leerNovedades:()=>[], _hoyBogota:()=>HOY,
    _liberarApartadosVencidos:()=>false, _visitaParaCupo:()=>null,
    _procSs:()=>({getSheetByName:x=>x}), PROC_HOJA_PROCESOS:'P', PROC_HOJA_ACTUACIONES:'A',
    _procLeer:key=>({filas:key==='P'?processes:records}),
    _escribirCamposCupo:(_,headers,row,fields)=>{
      escritos[row] = fields;
      const s = slots.find(x=>x.fila===row);
      Object.assign(s, {estado:fields.ESTADO, radicado:fields.RADICADO, cupoAnterior:fields.CUPO_ANTERIOR});
    },
    Logger:{log(){}}, _cupoACliente:c=>c, _invalidarAgendaAudiencias:()=>{}, registrarLog:()=>{},
    Utilities:{formatDate:()=>'19/10/2026 10:00'}
  });
  const auth = {usuario:{nombre:'ANA', permisos:['verTodo','pedirCita']}};
  const data = {idCupo:'B', radicado, originSlotId:'A', liberarOrigen:true, motivo:'Lo pidió el citado'};
  // Sin expediente: no se pide resultado; mañana sirve (sin días de anticipación).
  const r = B.reservarCupo({}, data, auth);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.liberada, true);
  assert.equal(escritos[3].CUPO_ANTERIOR, 'A');
  assert.equal(escritos[3].CITADO, 'Luis Peña');
  assert.match(escritos[3].MOTIVO, /Lo pidió el citado/);
  assert.equal(escritos[2].ESTADO, '', 'la cita de origen queda libre');
  // Reintento: la nueva ya viene de A → idempotente aunque A ya no esté reservada.
  assert.equal(B.reservarCupo({}, data, auth).yaReservado, true);
  // Con expediente y sin resultado anotado: lo pide si la cita de origen ya llegó (hoy o pasada, 2026-12-24).
  Object.assign(source, {estado:'RESERVADO', radicado}); Object.assign(next, {estado:'LIBRE', radicado:'', cupoAnterior:''});
  processes = [{ ID:'P', ID_VISITA:'V', RADICADO:radicado }];
  assert.equal(B._checkHearingOrigin(slots,'A',radicado,'',HOY,auth).ok, true, 'la de origen es futura (26/10): se aplaza sin resultado');
  source.fecha = HOY;
  assert.equal(B.reservarCupo({}, data, auth).motivo, 'sinResultado');
  // De una audiencia anterior al día de corte ya no se pide el resultado (2026-12-29).
  B.fijarCorte('29/12/2026');
  assert.equal(B._checkHearingOrigin(slots,'A',radicado,'',HOY,auth).ok, true, 'vieja: no se pide');
  B.fijarCorte('01/01/2000');
  source.fecha = new Date(2026, 9, 26);
  records.push({ PROCESO:'P', TIPO:'Audiencia', FECHA:'26/10/2026', HORA:'', ID_CUPO:'A', RESULTADO:'Reprogramada' });
  assert.equal(B.reservarCupo({}, {...data, liberarOrigen:false}, auth).ok, true);
  assert.equal(source.estado, '', 'la que aún no llega se libera aunque no se pida: nunca quedan dos (2026-12-23)');
});

test('cuposOtroDiaPedirCita: cupos del día elegido y el día con cupo más cercano', () => {
  const U = require('../utils.js');
  const c = [
    { idCupo: 'a', fecha: '05/04/2027', hora: '09:00' },
    { idCupo: 'b', fecha: '06/04/2027', hora: '09:00' },
    { idCupo: 'c', fecha: '20/04/2027', hora: '14:00' },
    { idCupo: 'd', fecha: '20/04/2027', hora: '09:00' },
  ];
  const r = U.cuposOtroDiaPedirCita(c, '2027-04-20');
  assert.deepEqual(r.cupos.map((x) => x.idCupo), ['c', 'd']);
  assert.equal(r.antes, '06/04/2027');
  assert.equal(r.despues, '');
  const sin = U.cuposOtroDiaPedirCita(c, '2027-04-12');
  assert.equal(sin.cupos.length, 0);
  assert.equal(sin.antes, '06/04/2027');
  assert.equal(sin.despues, '20/04/2027');
  assert.deepEqual(U.cuposOtroDiaPedirCita(c, '06/04/2027').cupos.map((x) => x.idCupo), ['b']);
  assert.equal(U.cuposOtroDiaPedirCita([], '2027-04-12').cupos.length, 0);
});
