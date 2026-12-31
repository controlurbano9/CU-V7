// ── [SEC:ProcesosLogica] Procesos: lógica pura de la pantalla (2026-12-15) ──────────
// Lo que la maqueta aprobada (propuesta-procesos.html) calcula en el navegador, pero
// leyendo las filas tal como las devuelve el backend (procesos_hojas.js: listarProcesos)
// y armando lo que guardarActuaciones espera recibir. Sin React, sin DOM, sin red.
//
// Puerto de: fechas y días hábiles, NUMERALES/MEDIDAS/SOLAS/DEC, avisos(), pendientes(),
// titulo/textoDec/dondeCarpeta, el filtro de pintarLista() y, sobre todo, plan(): cada
// fal(...) de ahí es una falta de aquí. El backend (procesos_reglas.js) vuelve a validar
// todo: lo que ese rechaza y la maqueta dejaba pasar se añadió aquí como falta, para que
// el usuario no lo descubra tarde (ver INFORME-procesos-front-01.md).
//
// Fechas: siempre texto dd/mm/aaaa, partido a mano (nunca new Date('texto')).
// ES2019, sin ?. ni ??. Se carga como <script> normal y en Node con require.
(function () {
'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// 1) Fechas y días hábiles
// ─────────────────────────────────────────────────────────────────────────────
var _DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

// Festivos: en el navegador los pone utils.js en window; en Node, require('./utils.js').
// _festivosColombia(anio) devuelve un arreglo de Date (no claves), uno por festivo.
var _utils;
try { _utils = typeof window !== 'undefined' ? window : require('./utils.js'); } catch (e) { _utils = {}; }
var _fest = _utils._festivosColombia;

// Copia de la regla (por si utils.js no cargó): fijos, Emiliani al lunes y Pascua.
function _procFestivosSinUtils(anio) {
  var out = [];
  [[0, 1], [4, 1], [6, 20], [7, 7], [11, 8], [11, 25]].forEach(function (f) { out.push(new Date(anio, f[0], f[1])); });
  [[0, 6], [2, 19], [5, 29], [6, 9], [7, 15], [9, 12], [10, 1], [10, 11]].forEach(function (f) {
    var d = new Date(anio, f[0], f[1]), dia = d.getDay();
    out.push(dia === 1 ? d : new Date(anio, f[0], f[1] + (dia === 0 ? 1 : 8 - dia)));
  });
  var a = anio % 19, b = Math.floor(anio / 100), c = anio % 100, d = Math.floor(b / 4), e = b % 4;
  var f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  var h = (19 * a + b - d - g + 15) % 30, j = Math.floor(c / 4), k = c % 4;
  var l = (32 + 2 * e + 2 * j - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  var pascua = new Date(anio, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
  out.push(new Date(pascua.getTime() - 3 * 86400000), new Date(pascua.getTime() - 2 * 86400000));
  [43, 64, 71].forEach(function (n) {
    var d2 = new Date(pascua.getTime() + n * 86400000), dia = d2.getDay();
    out.push(dia === 1 ? d2 : new Date(d2.getFullYear(), d2.getMonth(), d2.getDate() + (dia === 0 ? 1 : 8 - dia)));
  });
  return out;
}

function _esDate(x) { return Object.prototype.toString.call(x) === '[object Date]'; }
function _dia(d) { return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
function _pad(n) { return String(n).padStart(2, '0'); }
function _str(v) { return v === undefined || v === null ? '' : String(v).trim(); }

// Festivos del año como tabla aaaammdd → true.
var _festCache = {};
function _festivosAnio(anio) {
  var t = _festCache[anio];
  if (t) return t;
  t = {};
  var lista = typeof _fest === 'function' ? _fest(anio) : _procFestivosSinUtils(anio);
  (lista || []).forEach(function (d) { if (_esDate(d) && !isNaN(d.getTime())) t[_dia(d)] = true; });
  _festCache[anio] = t;
  return t;
}

// dd/mm/aaaa (o un Date) → Date a medianoche local, o null si no es una fecha real.
function procPd(txt) {
  if (_esDate(txt)) return isNaN(txt.getTime()) ? null : new Date(txt.getFullYear(), txt.getMonth(), txt.getDate());
  if (typeof txt !== 'string') return null;
  var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(txt.trim());
  if (!m) return null;
  var d = +m[1], mo = +m[2], a = +m[3], f = new Date(a, mo - 1, d);
  return (f.getDate() === d && f.getMonth() === mo - 1 && f.getFullYear() === a) ? f : null;
}

// ¿Es una fecha real escrita dd/mm/aaaa? (31/02 → false)
function procFechaOk(txt) {
  return typeof txt === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(txt.trim()) && procPd(txt) !== null;
}

// Date (o dd/mm/aaaa) → 'dd/mm/aaaa'; '' si no es fecha.
function procDmy(d) {
  var f = procPd(d);
  return f ? _pad(f.getDate()) + '/' + _pad(f.getMonth() + 1) + '/' + f.getFullYear() : '';
}

// Lunes a viernes que no sean festivo.
function procEsHabil(d) {
  var f = procPd(d);
  if (!f) return false;
  var dia = f.getDay();
  if (dia === 0 || dia === 6) return false;
  return !_festivosAnio(f.getFullYear())[_dia(f)];
}

// n días hábiles después (no cuenta el día de partida); null si la fecha no se lee.
function procMasHabiles(d, n) {
  var x = procPd(d);
  if (!x) return null;
  var falta = Math.floor(Number(n) || 0);
  if (falta < 0) falta = 0;
  while (falta > 0) { x.setDate(x.getDate() + 1); if (procEsHabil(x)) falta--; }
  return x;
}

// Días hábiles de a hasta b: positivos si b es posterior, negativos si es anterior,
// 0 si son el mismo día (cuenta los días intermedios, no los extremos).
function procHabilesEntre(a, b) {
  var da = procPd(a), db = procPd(b);
  if (!da || !db) return 0;
  var x = new Date(da.getTime()), s = db > da ? 1 : -1, n = 0;
  while (_dia(x) !== _dia(db)) { x.setDate(x.getDate() + s); if (procEsHabil(x)) n += s; }
  return n;
}

// 'lun 14/12/2026'
function procCorta(d) {
  var f = procPd(d);
  return f ? _DIAS[f.getDay()] + ' ' + procDmy(f) : '';
}

// ─────────────────────────────────────────────────────────────────────────────
// 2) Constantes (copias de la maqueta)
// ─────────────────────────────────────────────────────────────────────────────
// Numerales del art. 135 (Ley 1801): los nombres cortos de la visita.
var procNUMERALES = [
  ['Literal A', [[1, 'Área protegida o afectada'], [2, 'Desconociendo la licencia'], [3, 'Bien de uso público o espacio público'], [4, 'Sin licencia o caducada']]],
  ['Literal B', [[5, 'Demoler un bien de interés cultural sin licencia'], [6, 'Intervenir un bien de interés cultural sin licencia'], [7, 'Incumplir la conservación del bien'], [8, 'Impactos negativos en el bien']]],
  ['Literal C', [[9, 'Uso diferente al de la licencia'], [10, 'Ubicación diferente a la de la licencia'], [11, 'Contravenir usos del suelo'], [12, 'Facilitar usos del suelo no autorizados']]],
  ['Literal D', [[13, 'Materiales o escombros en espacio público'], [14, 'Sin unidades sanitarias'], [15, 'Sin protecciones ni señalización'], [16, 'Sin limpiar llantas'], [17, 'Sin limpiar residuos en espacio público'], [18, 'Sin retirar andamios ni escombros'], [19, 'Sin casco ni equipo de seguridad'], [20, 'Sin controlar partículas'], [21, 'Sin aislar de fuentes de agua'], [22, 'Sin reparar daños en lo público'], [23, 'Sin reparar daños a colindantes'], [24, 'Obra en horario no permitido']]]
];
function procCodNum(lit, n) { return lit.slice(-1) + '-' + n; }
// 'A-4' → 'Sin licencia o caducada'
var procNOMBRE_NUM = {};
procNUMERALES.forEach(function (par) { par[1].forEach(function (x) { procNOMBRE_NUM[procCodNum(par[0], x[0])] = x[1]; }); });
// 'A-4 · C-12' → ['A-4','C-12'] (solo los códigos que existen, en el orden escrito)
function procListaNum(s) {
  return String(s === undefined || s === null ? '' : s).split('·').map(function (x) { return x.trim(); }).filter(function (x) { return !!procNOMBRE_NUM[x]; });
}
// ['C-12','A-4'] → ['A-4','C-12']
function procOrdenNum(a) {
  return a.slice().sort(function (x, y) { return parseInt(x.split('-')[1], 10) - parseInt(y.split('-')[1], 10); });
}

// Medidas del art. 135, par. 7 (por numeral del proceso). [clave, nombre]
var _LIT_A = function (n) { return n <= 4; }, _A_Y_12 = function (n) { return n <= 4 || n === 12; };
var _MEDIDAS_FN = [
  ['multa', function (n) { return n <= 12; }],
  ['demolicion', _A_Y_12],
  ['construccion', _A_Y_12],
  ['remMuebles', _LIT_A],
  ['suspTemporal', function (n) { return n >= 5 && n <= 8; }],
  ['suspDefinitiva', function (n) { return n >= 9 && n <= 11; }],
  ['suspConstruccion', function (n) { return n >= 13; }],
  ['remBienes', function (n) { return n === 18; }],
  ['reparacion', function (n) { return n === 22 || n === 23; }]
];
var procMEDIDAS = [
  ['multa', 'Multa especial por infracción urbanística'],
  ['demolicion', 'Demolición de obra'],
  ['construccion', 'Construcción, cerramiento, reparación o mantenimiento del inmueble'],
  ['remMuebles', 'Remoción de muebles'],
  ['suspTemporal', 'Suspensión temporal de la actividad'],
  ['suspDefinitiva', 'Suspensión definitiva de la actividad'],
  ['suspConstruccion', 'Suspensión de construcción o demolición'],
  ['remBienes', 'Remoción de bienes'],
  ['reparacion', 'Reparación de daños materiales']
];
// Decisiones que van solas (no se combinan entre sí ni con una medida)
var procSOLAS = ['abstiene', 'caducidad', 'archivo'];
// clave → nombre como se escribe la decisión
var procDEC = {};
procMEDIDAS.forEach(function (m) { procDEC[m[0]] = m[1]; });
procDEC.abstiene = 'Se abstiene';
procDEC.caducidad = 'Caducidad';
procDEC.archivo = 'Archivo';
// Motivo por el que se abstiene (cerrado, como el formulario de la maqueta)
var procMOTIVOS_ABSTENCION = ['Aportó licencia', 'Restableció el orden urbanístico', 'No se probó la infracción', 'Otro'];
// Nombres cortos con los que también viene escrito cada decisión (PASO1 usa «Demolición»)
var _ALIAS_DEC = {
  multa: ['Multa especial', 'Multa'], demolicion: ['Demolición'], construccion: ['Construcción'],
  remMuebles: ['Remoción de muebles'], suspTemporal: ['Suspensión temporal'], suspDefinitiva: ['Suspensión definitiva'],
  suspConstruccion: ['Suspensión de construcción'], remBienes: ['Remoción de bienes'], reparacion: ['Reparación de daños', 'Reparación']
};
// nombre (sin tildes, en minúsculas) → clave
var _DEC_POR_NOMBRE = {};
Object.keys(procDEC).forEach(function (k) {
  _DEC_POR_NOMBRE[k.toLowerCase()] = k;
  _DEC_POR_NOMBRE[_sinTildes(procDEC[k]).toLowerCase()] = k;
  (_ALIAS_DEC[k] || []).forEach(function (n) { _DEC_POR_NOMBRE[_sinTildes(n).toLowerCase()] = k; });
});

// [['', 'Sin dato'], ['TOTAL', 'Pagó todo'], …] — el pago es un dato del proceso
var procPAGO_OPS = [['', 'Sin dato'], ['TOTAL', 'Pagó todo'], ['PARCIAL', 'Pagó una parte'], ['NO', 'No pagó'], ['ACUERDO DE PAGO', 'Acuerdo de pago']];
var _PAGO_CON_PAGO = ['TOTAL', 'PARCIAL', 'ACUERDO DE PAGO'];

// Actos que existen en el libro del consecutivo y pueden traer número (TIPOS de la maqueta).
// Regla del despacho (2026-12-16): UN número de orden por proceso, el inicial — el de la suspensión
// (en campo o preventiva) o, si no la hubo, uno nuevo al abrir el expediente (instalación de la 1.ª
// audiencia). Ningún acto recibe número al guardar. Copia de PROC_TIPOS_SUELTO del backend.
var procTIPOS_SUELTO = ['Suspensión en campo'];
var procTIPOS_SUSPENSION = ['Suspensión en campo', 'Suspensión preventiva', 'Suspensión de obra'];
var procTIPOS_NUMERADOS = [
  'Acta de audiencia', 'Orden de policía', 'Suspensión de obra', 'Suspensión en campo', 'Suspensión preventiva', 'Decreto de pruebas',
  'Acta de ejecutoria', 'Auto de archivo', 'Caducidad', 'Abstención', 'Revocatoria',
  'Levantamiento de sellos', 'Levantamiento de la suspensión', 'Nulidad', 'Pérdida de fuerza ejecutoria', 'Reprogramación de visita'
];
// Datos propios de algunos «Otros actos»: [clave del borrador, etiqueta, opciones?]
var procCAMPOS_OTRO = {
  'Orden de policía': [['qué', 'Qué ordena']],
  'Suspensión de obra': [['qué', 'Alcance']],
  'Licencia aportada': [['n', 'N° de licencia'], ['fl', 'Fecha de la licencia', 'dd/mm/aaaa'], ['cur', 'Curaduría']],
  'Notificación': [['de', 'De qué acto', ['Decisión de primera instancia', 'Segunda instancia', 'Duplicidad de la multa', 'Otro']]],
  'Remisión SSCC (demolición)': [['doc', 'Memorando']],
  'Remisión a Fiscalía': [['doc', 'Radicado']],
  'Cargue RNMC': [['doc', 'N° en el RNMC']]
};
// Las secciones del formulario, en orden
var procSECCIONES = [['datos', 'Datos'], ['agenda', 'Audiencias'], ['licencia', 'Licencia'], ['decision', 'Decisión'], ['recursos', 'Recursos'], ['firmeza', 'Ejecutoria'], ['cobro', 'Cobro'], ['remisiones', 'Remisiones'], ['otros', 'Otros actos'], ['carpeta', 'Carpeta']];
var procRESULTADOS_AUDIENCIA = ['Se realizó', 'No compareció el citado', 'Cancelada', 'Reprogramada'];
var procDEPENDENCIAS = ['Inspección de Espacio Público', 'Otra inspección de policía', 'Secretaría de Medio Ambiente', 'Secretaría de Planeación'];
// Los destinos fijos de «Mover carpeta»; las personas de la oficina se agregan entre medio.
var procDESTINOS_CARPETA_FIJOS = ['Archivo', 'Apelación', 'No está en el archivo'];

// ─────────────────────────────────────────────────────────────────────────────
// 3) Utilidades internas
// ─────────────────────────────────────────────────────────────────────────────
// Sin tildes: NFD y fuera los diacríticos combinantes (U+0300 a U+036F).
function _sinTildes(txt) {
  var s = String(txt).normalize('NFD'), out = '', i, c;
  for (i = 0; i < s.length; i++) { c = s.charCodeAt(i); if (c < 0x300 || c > 0x36f) out += s.charAt(i); }
  return out;
}
// Para buscar: sin tildes, sin mayúsculas, espacios simples.
function _norm(s) { return _sinTildes(_str(s)).toLowerCase().replace(/\s+/g, ' '); }
// '$ 14.300.000' → 14300000 (solo dígitos)
function _numeroDe(txt) { return Number(String(txt === undefined || txt === null ? '' : txt).replace(/[^\d]/g, '')) || 0; }
function _enLista(lista, x) { return x !== undefined && x !== null && lista.indexOf(String(x).trim()) >= 0; }
function _esSi(v) { return /^(si|sí|true|verdadero|1|x)$/i.test(_str(v)); }
function _tiene(v, tipo) { return (v.rec || []).some(function (r) { return r.tipo === tipo; }); }

// Lo que se marcó → claves. Acepta un arreglo o el texto guardado en DECISION (nombres
// separados por « / »), con claves o con nombres. → { claves: [...sin repetir], invalidas: [...] }
function _decisionClaves(marcadas) {
  var piezas = Array.isArray(marcadas) ? marcadas
    : String(marcadas === undefined || marcadas === null ? '' : marcadas).split(/\s*(?:\/|·|;|\||\+|\n)\s*/);
  var res = { claves: [], invalidas: [] };
  piezas.forEach(function (p) {
    var txt = String(p === undefined || p === null ? '' : p).trim();
    if (!txt) return;
    var k = _DEC_POR_NOMBRE[_sinTildes(txt).toLowerCase()];
    if (k) { if (res.claves.indexOf(k) < 0) res.claves.push(k); } else res.invalidas.push(txt);
  });
  return res;
}
// Claves → texto como se guarda en DECISION (nombres separados por « / »)
function _decisionTexto(claves) {
  return (Array.isArray(claves) ? claves : []).map(function (k) { return procDEC[k] || k; }).join(' / ');
}
// Numerales del proceso como números absolutos de la ley: 'A-4 · C-12', ['A-4','C-12'], 'A4' → [4, 12]
function _numeralesDe(numerales) {
  var piezas = Array.isArray(numerales) ? numerales : String(numerales === undefined || numerales === null ? '' : numerales).split(/[·,;/|\n]+/);
  var out = [];
  piezas.forEach(function (p) {
    var txt = String(p === undefined || p === null ? '' : p).trim();
    if (!txt) return;
    var m = /^([ABCD])[\s._-]*(\d{1,2})$/i.exec(txt);
    if (m) { out.push(parseInt(m[2], 10)); return; }
    txt.split(/\s+/).forEach(function (t) { var m2 = /^([ABCD])[\s._-]*(\d{1,2})$/i.exec(t); if (m2) out.push(parseInt(m2[2], 10)); });
  });
  return out;
}
// ¿La decisión exige algo que cumplir (distinto de la multa y de las que van solas)?
function _porCumplir(k) { return k !== 'multa' && procSOLAS.indexOf(k) < 0; }
// Sección del formulario donde vive cada clave del borrador (para llevar a la falta).
function _secDeClave(k) {
  if (/^dc_pago/.test(k)) return 'cobro';
  if (/^dc_|^radAd$/.test(k)) return 'datos';
  if (/^a_/.test(k)) return 'agenda';
  if (/^dec_/.test(k)) return 'decision';
  if (/^lic_/.test(k)) return 'licencia';
  if (/^(ape_|rem_|seg_|not2_)/.test(k)) return 'recursos';
  if (/^(eje_|ver_)/.test(k)) return 'firmeza';
  if (/^(dup_|notd_|per_|coa_)/.test(k)) return 'cobro';
  if (/^(sscc_|fis_|rnmc_)/.test(k)) return 'remisiones';
  return 'datos';
}
// Resultado de una audiencia guardada: RESULTADO, o lo que arranca el DETALLE de una fila vieja
var _RE_RES_AUDIENCIA = /^(se realizó|no compareció el citado|no asistió el citado|cancelada|reprogramada)/i;
function _resultadoAudiencia(r) {
  if (_str(r.resultado)) return _str(r.resultado);
  if (r.tipo !== 'Audiencia') return '';
  var m = _RE_RES_AUDIENCIA.exec(_str(r.detalle));
  return m ? m[1] : '';
}
// El resultado solo se pide de las audiencias de este día en adelante (2026-12-29, decisión del usuario): las
// anteriores se quedan como están. Copia de PROC_RESULTADO_DESDE del backend: cambian juntas.
var _resultadoDesde = '29/12/2026';
function procAudienciaVieja(fecha) {
  var f = procPd(fecha);
  return !!f && _dia(f) < _dia(procPd(_resultadoDesde));
}
// Una «Notificación» a secas cuenta como la de segunda instancia si lo dice (filas viejas)
function _esNotifSegundaInstancia(r) {
  return r.tipo === 'Notificación de segunda instancia' ||
    (r.tipo === 'Notificación' && /segunda instancia/i.test(_str(r.detalle) + ' ' + _str(r.resultado)));
}

// ─────────────────────────────────────────────────────────────────────────────
// 4) procVista: filas del backend (claves en MAYÚSCULA) → el objeto que la maqueta llama p
// ─────────────────────────────────────────────────────────────────────────────
// `citas` (opcional, 2026-12-15): las citas reservadas en AUDIENCIAS para este proceso
// ({ idCupo, fecha, hora, sustanciador, citado, expediente }, de listarProcesos). Cada una que no
// tenga ya una «Audiencia» ese mismo día entra al recorrido como audiencia con id «cupo:<idCupo>»
// y `deAgenda: true`; su resultado se guarda como actuación nueva (procPlan).
// Hora de audiencia en minutos, o null si no hay hora legible (2026-12-21). Acepta '9:00AM' (cupos),
// '9:00 a. m.', '08:00', '14:00'. Sin a. m./p. m., de 1 a 6 es de la tarde (horario del despacho:
// la agenda escribe «2:00» para las 2 p. m.).
function procMinutosHora(hora) {
  var m = /^(\d{1,2})[:.](\d{2})\s*(?:([ap])\.?\s*m\b\.?)?/i.exec(_str(hora));
  if (!m) return null;
  var h = parseInt(m[1], 10), mi = parseInt(m[2], 10);
  if (h > 23 || mi > 59) return null;
  if (m[3]) { h = h % 12; if (m[3].toLowerCase() === 'p') h += 12; }
  else if (h >= 1 && h <= 6) h += 12;
  return h * 60 + mi;
}

function procVista(proceso, actuaciones, personas, hoy, citas) {
  var P = proceso || {}, H = procPd(hoy);
  var filas = Array.isArray(actuaciones) ? actuaciones : [];

  var rec = filas.map(function (a) {
    var tipo = _str(a.TIPO), f = procPd(a.FECHA);
    var resultado = _resultadoAudiencia({ tipo: tipo, resultado: a.RESULTADO, detalle: a.DETALLE });
    return {
      id: _str(a.ID), fecha: _str(a.FECHA), hora: _str(a.HORA), tipo: tipo,
      numero: _str(a.NUMERO_ACTO), numeroEn: _str(a.NUMERO_EN), detalle: _str(a.DETALLE),
      resultado: resultado, valor: _str(a.VALOR), preside: _str(a.PRESIDE), sustancio: _str(a.SUSTANCIO),
      por: _str(a.REALIZADA_POR) || _str(a.POR), enlace: _str(a.ENLACE), idCupo: _str(a.ID_CUPO),
      // pend: audiencia cuya fecha ya llegó y le falta el resultado; vieja: no lo tiene y ya no se pide; prox: aún no llega
      pend: tipo === 'Audiencia' && !resultado && !!f && !!H && _dia(f) <= _dia(H) && !procAudienciaVieja(f),
      vieja: tipo === 'Audiencia' && !resultado && procAudienciaVieja(f),
      prox: !!f && !!H && _dia(f) > _dia(H)
    };
  });
  // Cada cita se empareja con una sola «Audiencia» anotada (2026-12-21): primero por el cupo guardado
  // (ID_CUPO); en lo anotado antes de eso, ese día a la misma hora (8:00 = 08:00 = 8:00AM); y una
  // anotación sin hora solo si es la única libre ese día y la cita es la única de ese día sin pareja.
  var lista = (Array.isArray(citas) ? citas : []).filter(function (c) { return procPd(c.fecha) && _str(c.idCupo); });
  var usadas = [], pareja = {};
  var libres = function (dia) {
    return rec.filter(function (r) {
      var fr = procPd(r.fecha);
      return r.tipo === 'Audiencia' && usadas.indexOf(r) < 0 && !r.idCupo && fr && _dia(fr) === dia;
    });
  };
  var emparejar = function (c, r) { pareja[c.idCupo] = r; usadas.push(r); };
  lista.forEach(function (c) {
    var ya = rec.find(function (r) { return r.tipo === 'Audiencia' && r.idCupo && r.idCupo === _str(c.idCupo); });
    if (ya) emparejar(c, ya);
  });
  lista.forEach(function (c) {
    if (pareja[c.idCupo]) return;
    var mc = procMinutosHora(c.hora);
    var ya = mc !== null && libres(_dia(procPd(c.fecha))).find(function (r) { return procMinutosHora(r.hora) === mc; });
    if (ya) emparejar(c, ya);
  });
  lista.forEach(function (c) {
    if (pareja[c.idCupo]) return;
    var dia = _dia(procPd(c.fecha));
    var sinHora = libres(dia).filter(function (r) { return procMinutosHora(r.hora) === null; });
    var otras = lista.filter(function (o) { return !pareja[o.idCupo] && _dia(procPd(o.fecha)) === dia; });
    if (sinHora.length === 1 && otras.length === 1) emparejar(c, sinHora[0]);
  });
  lista.forEach(function (c) {
    var f = procPd(c.fecha);
    var ya = pareja[c.idCupo];
    if (ya) {
      ya.idCupo = _str(c.idCupo);
      return;
    }
    rec.push({
      idCupo: _str(c.idCupo),
      id: 'cupo:' + _str(c.idCupo), fecha: procDmy(f), hora: _str(c.hora), tipo: 'Audiencia',
      numero: '', numeroEn: '', detalle: ['Ante ' + _str(c.sustanciador), _str(c.citado) ? 'citado ' + _str(c.citado) : ''].filter(function (x) { return x && x !== 'Ante '; }).join(' · '),
      resultado: '', valor: '', preside: '', sustancio: _str(c.sustanciador), por: '', enlace: '', deAgenda: true,
      pend: !!H && _dia(f) <= _dia(H) && !procAudienciaVieja(f), vieja: procAudienciaVieja(f), prox: !!H && _dia(f) > _dia(H)
    });
  });
  // Por fecha, de la más vieja a la más nueva; las que no se leen, al final.
  rec.sort(function (a, b) {
    var fa = procPd(a.fecha), fb = procPd(b.fecha);
    if (!fa || !fb) return (!fa && !fb) ? 0 : (!fa ? 1 : -1);
    return (fa > fb) - (fa < fb);
  });

  // Numerales normalizados y ordenados: 'A-4 · C-12'. El numeral basta para saber el literal.
  var num = _leerNumerales(P.NUMERALES).codigos.join(' · ');

  var actaDecision = null;
  if (_str(P.ACTA_DECISION)) {
    actaDecision = rec.filter(function (r) { return r.id === _str(P.ACTA_DECISION); })[0] || null;
  }

  // Personas: quejosos e infractores; los apoderados van dentro de quien representan.
  var pers = Array.isArray(personas) ? personas : [];
  function persona(p) {
    var id = _str(p.ID), apo = null, k;
    if (id) {
      for (k = 0; k < pers.length; k++) {
        var x = pers[k];
        if (_str(x.ROL) === 'Apoderado' && _str(x.REPRESENTA) === id) {
          apo = { id: _str(x.ID), nombre: _str(x.NOMBRE), doc: _str(x.DOCUMENTO), tp: _str(x.TARJETA_PROFESIONAL), tel: _str(x.TELEFONO), correo: _str(x.CORREO) };
          break;
        }
      }
    }
    return { id: id, nombre: _str(p.NOMBRE), doc: _str(p.DOCUMENTO), tp: _str(p.TARJETA_PROFESIONAL), tel: _str(p.TELEFONO),
      dir: _str(p.DIRECCION), correo: _str(p.CORREO), apo: apo };
  }
  var quejosos = pers.filter(function (p) { return _str(p.ROL) === 'Quejoso'; }).map(persona);
  var infractores = pers.filter(function (p) { return _str(p.ROL) === 'Presunto infractor'; }).map(persona);
  function nombresDe(l) { return l.map(function (x) { return x.nombre; }).filter(Boolean).join(' · ') || '—'; }

  var fechaRad = _str(P.FECHA_RADICADO);
  if (!fechaRad) rec.some(function (r) { if (r.tipo === 'Radicado') { fechaRad = r.fecha; return true; } return false; });
  // N° de orden del proceso: NUMERO_ORDEN o, en lo importado, el primer número de sus actuaciones.
  var numOrden = _str(P.NUMERO_ORDEN);
  if (!numOrden) {
    var fo = null;
    rec.forEach(function (r) { if (!r.numero) return; var f = procPd(r.fecha); if (!numOrden || (f && (!fo || f < fo))) { numOrden = r.numero; fo = f; } });
  }

  return {
    id: _str(P.ID), tipo: _str(P.TIPO), carpeta: _str(P.CARPETA), estado: _str(P.ESTADO),
    rad: _str(P.RADICADO),
    radAd: filas.filter(function (a) { return _str(a.TIPO) === 'Radicado adicional'; }).map(function (a) {
      return _str(a.RADICADO_DOCUMENTO) || _str(a.DETALLE).split(' · ')[0].trim();
    }),
    fechaRad: fechaRad,
    deOficio: _esSi(P.DE_OFICIO) || /^OFICIO-/i.test(_str(P.RADICADO)),
    sus: _str(P.SUSTANCIADOR), dir: _str(P.DIRECCION_OBRA), barrio: _str(P.BARRIO), comuna: _str(P.COMUNA), estrato: _str(P.ESTRATO),
    hechos: _str(P.HECHOS), num: num, numOrden: numOrden,
    decision: _decisionClaves(P.DECISION).claves, motivo: _str(P.MOTIVO_ABSTENCION), motivoOtro: _str(P.MOTIVO_ABSTENCION_OTRO),
    valorMulta: _str(P.VALOR_MULTA), pago: _str(P.PAGO), pagoValor: _str(P.PAGO_VALOR), pagoFecha: _str(P.PAGO_FECHA),
    carpetaEn: _str(P.CARPETA_EN), carpetaDesde: _str(P.CARPETA_EN_FECHA), carpetaEntrego: _str(P.CARPETA_ENTREGADA_POR),
    folios: _str(P.FOLIOS), obs: _str(P.OBSERVACIONES), dependencia: _str(P.DEPENDENCIA),
    respuestaRad: _str(P.RESPUESTA_RADICADO), respuestaFecha: _str(P.RESPUESTA_FECHA),
    idVisita: _str(P.ID_VISITA), conocido: _str(P.VERSION || P.MODIFICADO_EN),
    rec: rec, actaDecision: actaDecision,
    fechaDec: actaDecision ? actaDecision.fecha : _str(P.FECHA_DECISION),
    mov: rec.filter(function (r) { return r.tipo === 'Movimiento de carpeta'; }).map(function (r) {
      return { fecha: r.fecha, detalle: r.detalle, por: r.por };
    }).reverse(),
    quejosos: quejosos, infractores: infractores,
    quejoso: nombresDe(quejosos), infractor: nombresDe(infractores)
  };
}

// Las visitas del caso (filas de BD VISITAS) como las necesita el recorrido (2026-12-22): las hechas, la
// inspección al lugar programada y la decretada que espera fecha. Solo lectura: Procesos no las copia.
function procVisitasRecorrido(filas) {
  var out = [];
  (filas || []).forEach(function (f) {
    var est = _utils.estadoBuscarDe(f), insp = _utils.esInspeccionLugar(f);
    var quien = _str(f['VISITADOR(ES)']).split('/')[0].trim();
    var n = _str(f['N° VISITA'] || f['N VISITA']);
    var x = { id: _str(f.ID_VISITA) || 'fila:' + f._idx, tipo: insp ? 'Inspección al lugar' : 'Visita técnica',
      orden: _utils.ordenPoliciaDe(f), suspension: /^s[ií]$/i.test(_str(f['SUSPENSION DE LA OBRA'])),
      acta: _str(f.LINK_PDF_ACTA || f.LINK_XLSX_ACTA), informe: _str(f.LINK_DOCX_INFORME) };
    var de = [n ? 'Visita ' + n : '', quien ? _utils.nombrePropio(quien.split(/\s+/)[0]) : ''].filter(Boolean);
    if (est === 'INICIADO' || est === 'COMPLETADO') {
      x.fecha = _utils.formatearFecha(f['FECHA DE VISITA']) || '';
      if (!procPd(x.fecha)) return;
      x.hecha = true; x.detalle = de.join(' · ');
      out.push(x);
    } else if (insp && est === 'ASIGNADO') {
      x.fecha = _utils.formatearFecha(f['FECHA ASIGNACION VISITA']) || '';
      x.detalle = ['Programada', _utils.horaCortaInspeccion(_utils.horaProgramadaDe(f))].concat(de.slice(-1)).filter(Boolean).join(' · ');
      out.push(x);
    }
    var dec = _str(f.INSPECCION_DECRETADA);
    if (dec && !insp) out.push({ id: x.id + ':dec', tipo: 'Inspección al lugar decretada', fecha: dec.split(' · ')[0], detalle: 'Falta programarla' });
  });
  return out;
}
// La visita ya anotada en el proceso (mismo día) se muestra con lo de la app: quién la hizo, acta e informe; las
// demás se agregan. El Excel anotaba una misma salida como visita y como inspección: la fila importada que sobra
// ese día no se repite, solo deja su hora (2026-12-29). No cambia `rec`.
var _TIPOS_VISITA = ['Visita técnica', 'Inspección al lugar'];
function _conVisitasDelCaso(rec, visitas) {
  var lista = (visitas || []).filter(function (x) { return x.tipo; });
  if (!lista.length) return rec || [];
  var esVisita = function (r) { return _TIPOS_VISITA.indexOf(r.tipo) >= 0; };
  var importada = function (r) { return /^IMPORTACI[OÓ]N$/i.test(_str(r.por)); };
  var delDia = function (f) { return lista.filter(function (y) { return y.hecha && y.fecha === f; }); };
  var usadas = [], pareja = new Map();
  // Primero las que coinciden también en el tipo; después, cualquiera de ese día.
  [true, false].forEach(function (mismoTipo) {
    (rec || []).forEach(function (r) {
      if (!esVisita(r) || pareja.has(r)) return;
      var x = delDia(r.fecha).filter(function (y) { return usadas.indexOf(y) < 0 && (!mismoTipo || y.tipo === r.tipo); })[0];
      if (x) { usadas.push(x); pareja.set(r, x); }
    });
  });
  var sobra = function (r) { return esVisita(r) && !pareja.has(r) && importada(r) && delDia(r.fecha).length > 0; };
  var out = (rec || []).filter(function (r) { return !sobra(r); }).map(function (r) {
    var x = pareja.get(r);
    if (!x) return r;
    // Al abrir se guardaba el identificador de la visita como detalle: se muestra cuál visita fue y quién la hizo.
    var propio = _str(r.detalle) === 'Visita ' + x.id ? '' : _str(r.detalle);
    var otras = (rec || []).filter(function (o) { return sobra(o) && o.fecha === r.fecha; });
    return Object.assign({}, r, { detalle: [x.detalle, propio].filter(Boolean).join(' · '), acta: x.acta, informe: x.informe, deVisita: true,
      hora: r.hora || (delDia(r.fecha).length === 1 && otras[0] && otras[0].hora) || '',
      resultado: /^sin resultado/i.test(_str(r.resultado)) ? '' : r.resultado, por: importada(r) ? '' : r.por });
  });
  return out.concat(lista.filter(function (x) { return usadas.indexOf(x) < 0; }).map(function (x) {
    return { id: 'visita:' + x.id, tipo: x.tipo, fecha: x.fecha, hora: '', numero: '', detalle: x.detalle, resultado: '', por: '', deVisita: true,
      acta: x.acta, informe: x.informe };
  }));
}

// Recorrido para mostrar, de lo más nuevo a lo más viejo (2026-12-22). El Excel no tenía fecha para la
// suspensión (solo «SI» y el número): sale de la orden con ese mismo número en el expediente y, si no,
// de la visita del caso que dio ese número (`visitas`: [{ fecha, orden, suspension }] del radicado). Sin
// número, solo si una única visita suspendió la obra. Si nada lo dice, sigue sin fecha: no se supone.
// La orden que solo repite la suspensión (mismo número y fecha) no sale dos veces. No cambia `rec`.
function procRecorrido(rec, visitas) {
  rec = _conVisitasDelCaso(rec, visitas);
  var igual = function (a, b) {
    var n = function (x) { return _str(x).toUpperCase().split('-').map(function (t) { return t.trim().replace(/^0+(?=\d)/, ''); }).join('-'); };
    return !!_str(a) && n(a) === n(b);
  };
  var vis = (visitas || []).filter(function (x) { return procPd(x.fecha); });
  var repetidas = [];
  var out = (rec || []).map(function (r) {
    if (procTIPOS_SUSPENSION.indexOf(r.tipo) < 0) return r;
    var orden = (rec || []).filter(function (o) { return o.tipo === 'Orden de policía' && procPd(o.fecha) && igual(o.numero, r.numero); })[0];
    var fecha = r.fecha, nota = '';
    if (!procPd(fecha)) {
      var suyas = r.numero ? vis.filter(function (x) { return igual(x.orden, r.numero); })
        : vis.filter(function (x) { return x.suspension; });
      // El mismo número en varias visitas: lo dio la primera.
      suyas.sort(function (a, b) { return procPd(a.fecha) - procPd(b.fecha); });
      if (orden) fecha = orden.fecha;
      else if (suyas.length && (r.numero || suyas.length === 1)) { fecha = suyas[0].fecha; nota = 'fecha de la visita'; }
    }
    if (orden && orden.fecha === fecha && (!orden.detalle || /suspen/i.test(orden.detalle)) && !orden.resultado) repetidas.push(orden);
    if (fecha === r.fecha) return r;
    var c = {}; for (var k in r) c[k] = r[k];
    c.fecha = fecha; if (nota) c.detalle = [r.detalle, nota].filter(Boolean).join(' · ');
    return c;
  }).filter(function (r) { return repetidas.indexOf(r) < 0 && !r.prox && !r.pend; });
  // Mismo orden que las demás listas: de la más nueva a la más vieja; el mismo día, por hora.
  return procDeNuevoAViejo(out);
}

// ─────────────────────────────────────────────────────────────────────────────
// 5) Del caso
// ─────────────────────────────────────────────────────────────────────────────
function procTitulo(v) { return v.tipo === 'Proceso' ? 'Exp. ' + v.carpeta : v.tipo; }

// 'Multa especial… + Demolición de obra' o 'Sin decisión' ('—' si no es proceso)
function procTextoDec(v) {
  var d = v.decision || [];
  if (!d.length) return v.tipo === 'Proceso' ? 'Sin decisión' : '—';
  var out = d.map(function (k) { return procDEC[k] || k; }).join(' + ');
  if (v.motivo) out += ' · ' + (v.motivo === 'Otro' ? (v.motivoOtro || 'otro') : v.motivo).toLowerCase();
  return out;
}

// '' si está en Archivo (o sin dato); si no, dónde está la carpeta
function procDondeCarpeta(v) {
  var c = v.carpetaEn || '';
  if (!c || c === 'Archivo') return '';
  if (c === 'Apelación') return 'carpeta en apelación';
  if (c === 'No está en el archivo') return 'carpeta fuera del archivo';
  return 'carpeta con ' + c;
}

// Numerales como números absolutos de la ley: 'A-4 · C-12' → [4, 12]
function procNumerales(v) { return _numeralesDe(v.num); }

// Medidas que los numerales del proceso permiten imponer (claves, en el orden de MEDIDAS)
function procMedidasProceso(v) {
  var nums = procNumerales(v), out = [];
  _MEDIDAS_FN.forEach(function (m) {
    for (var i = 0; i < nums.length; i++) if (m[1](nums[i])) { out.push(m[0]); break; }
  });
  return out;
}

// Audiencias en las que pudo tomarse la decisión (2026-12-23, decisión del usuario: la fecha de la decisión es
// la de la audiencia y no se escribe). Cuentan las realizadas —también la que se está anotando en `b`—, las
// viejas sin resultado y las que ya tienen su acta (lo importado trae a veces solo el acta). → [{ fecha, hora, sus }], de la más vieja a la
// más nueva, una por día. Vacío: el proceso no tiene ninguna y la fecha se escribe a mano.
function procAudienciasDecision(v, b) {
  var out = [], otras = {};
  function res(r) { return r.pend ? _str((b || {})['a_' + r.id + '_res']) : r.resultado; }
  (v.rec || []).forEach(function (r) {
    if (r.tipo === 'Audiencia' && procFechaOk(r.fecha) && res(r) && res(r) !== 'Se realizó') otras[r.fecha] = true;
  });
  (v.rec || []).forEach(function (r) {
    if (!procFechaOk(r.fecha) || r.prox || otras[r.fecha]) return;   // si ese día otra no se realizó, el servidor no lo acepta
    var aud = r.tipo === 'Audiencia' && (r.vieja || res(r) === 'Se realizó');
    if (!aud && r.tipo !== 'Acta de audiencia') return;
    var ya = out.filter(function (x) { return x.fecha === r.fecha; })[0];
    if (!ya) out.push(ya = { fecha: r.fecha, hora: '', sus: '' });
    if (aud) { ya.hora = ya.hora || r.hora; ya.sus = ya.sus || r.sustancio; }
  });
  return out;
}

// ¿En esta audiencia se tomó la decisión vigente?
function procAudienciaDecidio(v, r) {
  return !!(v.decision || []).length && r.tipo === 'Audiencia' && (r.vieja || r.resultado === 'Se realizó') && !!v.fechaDec && r.fecha === v.fechaDec;
}

// Por qué no se puede marcar la decisión `k` con lo ya marcado ('' = se puede)
function procRazonDecision(marcadas, k) {
  if (marcadas.indexOf(k) >= 0) return '';
  var sola = marcadas.filter(function (x) { return procSOLAS.indexOf(x) >= 0; })[0];
  if (sola) return 'No se combina con «' + procDEC[sola] + '».';
  return procSOLAS.indexOf(k) >= 0 && marcadas.length ? 'No se combina con otra decisión.' : '';
}

// Una sola regla para la ficha y el envío. Se trabaja sobre una copia para que
// al revertir la respuesta reaparezcan los valores del borrador original.
function procFormState(v, draft, today) {
  var b = Object.assign({}, draft), blocked = {}, hidden = [];
  var rec = v.rec || [], saved = v.decision || [];
  var codes = _leerNumerales(b.dc_num === undefined ? v.num : b.dc_num).codigos;
  var measures = procMedidasProceso({ num: codes });
  var editing = !saved.length || _esSi(b.dec_edit);
  var selected = editing ? measures.concat(procSOLAS).filter(function (k) { return _esSi(b['dec_' + k]); }) : [];
  var decisions = editing ? selected : saved;
  var invalid = procMEDIDAS.map(function (m) { return m[0]; }).filter(function (k) {
    return measures.indexOf(k) < 0 && (editing ? _esSi(b['dec_' + k]) : b.dc_num !== undefined && saved.indexOf(k) >= 0);
  });
  var missing = decisions.length ? '' : 'Primero la decisión final.';
  var noFine = missing || (decisions.indexOf('multa') < 0 ? 'La decisión no trae multa.' : '');
  var compliance = decisions.filter(_porCumplir);
  function omit(key) {
    var field = _CAMPOS_DC[key];
    if (key in b && _str(b[key]) !== (field ? _str(v[field[1]]) : '')) hidden.push(key);
    delete b[key];
  }
  function row(prefix, type, reason) {
    blocked[prefix] = reason || '';
    if (reason || (type && _tiene(v, type))) {
      Object.keys(b).forEach(function (key) { if (key.indexOf(prefix + '_') === 0) omit(key); });
    }
  }
  var subsidy = false, hearings = {};
  rec.forEach(function (r) {
    if (r.tipo !== 'Audiencia' || !r.pend) return;
    var key = 'a_' + r.id + '_', held = b[key + 'res'] === 'Se realizó';
    var appeal = held && _esSi(b[key + 'repo']);
    var term = held && codes.indexOf('A-4') >= 0 && procFechaOk(r.fecha);
    hearings[r.id] = { held: held, appeal: appeal, term: term };
    if (!held) ['pre', 'sus', 'repo'].forEach(function (k) { omit(key + k); });
    if (!appeal) { omit(key + 'repoRes'); omit(key + 'subs'); }
    if (!term) omit(key + 'conc');
    if (_esSi(b[key + 'subs'])) subsidy = true;
  });
  if (selected.indexOf('abstiene') < 0) omit('dec_mot');
  if (b.dec_mot !== 'Otro') omit('dec_otro');
  if (selected.indexOf('multa') < 0) omit('dec_valor');
  if (!editing || v.actaDecision) omit('dec_fecha');
  else {
    // Con audiencias realizadas la fecha es la de una de ellas: la elegida o, si no, la última.
    var held = procAudienciasDecision(v, b);
    if (held.length && !held.some(function (x) { return x.fecha === _str(b.dec_fecha); })) {
      delete b.dec_fecha;
      if (selected.length) b.dec_fecha = held[held.length - 1].fecha;
    }
  }
  if (_tiene(v, 'Licencia aportada')) delete b.dc_licAp;
  row('lic', 'Licencia aportada', b.dc_licAp !== 'Sí' ? 'No hay licencia registrada' : '');
  row('ape', 'Apelación', missing || (subsidy ? 'Apelada en subsidio en la audiencia.' : ''));
  var appealed = _tiene(v, 'Apelación') || subsidy || !!_str(b.ape_fecha);
  row('rem', 'Remisión al superior', missing || (!appealed && 'Sin apelación.'));
  row('seg', 'Resolución de segunda instancia', missing || (!_tiene(v, 'Remisión al superior') && !_str(b.rem_fecha) && 'Sin envío al superior.'));
  var resolved = _tiene(v, 'Resolución de segunda instancia') || !!_str(b.seg_fecha);
  var notified = rec.some(_esNotifSegundaInstancia);
  row('not2', 'Notificación de segunda instancia', missing || (!resolved && 'Sin resolución de segunda instancia.') || (notified && 'Ya notificada.'));
  var pending = appealed && !(resolved && (notified || _str(b.not2_fecha)));
  var wait = pending ? 'Espera la segunda instancia y su notificación.' : '';
  row('eje', 'Acta de ejecutoria', missing || wait);
  row('ver', '', missing || wait || (!compliance.length && 'La decisión no ordena una medida que cumplir.'));
  if (compliance.indexOf(b.ver_med) < 0) delete b.ver_med;
  if (noFine) ['dc_pago', 'dc_pagoValor', 'dc_pagoFecha'].forEach(omit);
  var paid = (b.dc_pago === undefined ? v.pago : b.dc_pago) === 'TOTAL' ? 'La multa está pagada.' : '';
  row('dup', 'Duplicidad de la multa', noFine || wait || procMotivoNoDuplicidad(v, today));
  row('notd', 'Notificación de la duplicidad', noFine || (!_tiene(v, 'Duplicidad de la multa') && !_str(b.dup_valor) && 'Sin duplicidad.'));
  row('per', 'Cobro persuasivo', noFine || wait || paid);
  row('coa', 'Remisión a cobro coactivo', noFine || wait || paid);
  row('sscc', 'Remisión SSCC (demolición)', missing || (decisions.indexOf('demolicion') < 0 && 'La decisión no ordena demolición.'));
  row('fis', 'Remisión a Fiscalía', '');
  row('rnmc', 'Cargue RNMC', missing);
  return { fields: b, blocked: blocked, hidden: hidden, codes: codes, measures: measures, invalid: invalid,
    editing: editing, selected: selected, missing: missing, noFine: noFine, compliance: compliance,
    pending: pending, hearings: hearings };
}

function procApelacionPendiente(v, b) {
  if (b) return procFormState(v, b).pending;
  return _tiene(v, 'Apelación') && !(_tiene(v, 'Resolución de segunda instancia') && (v.rec || []).some(_esNotifSegundaInstancia));
}

// ¿Por qué no procede la duplicidad de la multa? '' si procede. Hace falta la concesión del
// término (art. 135, par. 2), que no se haya vencido (60 días hábiles) y que no se haya
// aportado licencia dentro de él.
function procMotivoNoDuplicidad(v, hoy) {
  var rec = v.rec || [], c = null, k;
  for (k = 0; k < rec.length; k++) if (rec[k].tipo === 'Concesión del término de 60 días') { c = rec[k]; break; }
  if (!c) return 'No se concedió el término de 60 días (art. 135, par. 2).';
  var fc = procPd(c.fecha), H = procPd(hoy);
  if (!fc || !H) return 'La fecha en que se concedió el término no se lee (debe ir como dd/mm/aaaa).';
  var vence = procMasHabiles(fc, 60);
  if (_dia(vence) >= _dia(H)) return 'El término de 60 días vence el ' + procCorta(vence) + '.';
  for (k = 0; k < rec.length; k++) {
    if (rec[k].tipo !== 'Licencia aportada') continue;
    var fl = procPd(rec[k].fecha);
    if (fl && _dia(fl) >= _dia(fc) && _dia(fl) <= _dia(vence)) return 'Aportó licencia dentro del término.';
  }
  return '';
}

// Qué actos pueden seguir en este proceso, según lo que ya tiene: [[título, [tipos]]]
function procOtrosQueAplican(v) {
  var rec = v.rec || [], conDec = (v.decision || []).length > 0;
  // La preventiva se da antes de la visita y sin sellos: se levanta con su propio acto (2026-12-28).
  var orden = rec.filter(function (r) { return procTIPOS_SUSPENSION.indexOf(r.tipo) >= 0; });
  var sellos = rec.some(function (r) { return r.tipo !== 'Suspensión preventiva' && r.tipo !== 'Citación' && r.tipo !== 'Levantamiento de la suspensión' && /suspensi/i.test(r.tipo + ' ' + r.detalle); });
  var g = [];
  if (!conDec) g.push(['Mientras se decide', ['Orden de policía', 'Suspensión de obra', 'Decreto de pruebas', 'Reprogramación de visita']]);
  if (!conDec) g.push(['Terminar sin decidir el fondo', ['Auto de archivo', 'Caducidad', 'Abstención']]);
  var sig2 = [];
  if (orden.length) sig2.push('Levantamiento de la suspensión');
  if (sellos) sig2.push('Levantamiento de sellos');
  if (conDec) sig2.push('Revocatoria', 'Pérdida de fuerza ejecutoria');
  sig2.push('Nulidad', 'Notificación', 'Otra');
  g.push([conDec ? 'Después de la decisión' : 'En cualquier momento', sig2]);
  return g;
}

// Base del cobro pendiente de confirmación del despacho. La notificación habilita
// el aviso, pero no vuelve a iniciar los 116 días calendario.
function _fechaBaseCobro(v) { return v.actaDecision ? v.actaDecision.fecha : (v.fechaDec || ''); }
function _plazoTxt(f) { return f < 0 ? 'vencido' : f === 0 ? 'vence hoy' : f === 1 ? 'falta 1 día' : 'faltan ' + f + ' días'; }

// procPlan guarda «Nombre de la medida · Cumplió». Se comparan nombres
// completos y alias para no confundir «Demolición» con «Suspensión de
// construcción o demolición».
function _medidasDelActo(r) {
  var texto = _str(r.detalle || r.resultado);
  return _decisionClaves(texto.replace(/(^|·\s*)(?:Medida:\s*|Revoca (?:la )?)/gi, '$1')).claves;
}

function _medidasVigentes(v) {
  var vigentes = v.decision || [];
  (v.rec || []).forEach(function (r) {
    var revoca = r.tipo === 'Resolución de segunda instancia' &&
      /(^|·\s*)revoca\b/.test(_norm(r.resultado || r.detalle));
    if (!revoca && r.tipo !== 'Pérdida de fuerza ejecutoria') return;
    var bajas = _medidasDelActo(r);
    // Sin medida individualizada, el acto afecta la decisión completa.
    vigentes = bajas.length ? vigentes.filter(function (k) { return bajas.indexOf(k) < 0; }) : [];
  });
  return vigentes;
}

function _ordenesPendientes(v) {
  var ordenes = (v.decision || []).filter(_porCumplir);
  var pendientes = _medidasVigentes(v).filter(_porCumplir);
  (v.rec || []).forEach(function (r) {
    if (r.tipo !== 'Verificación de cumplimiento') return;
    var detalle = _str(r.detalle).split('·').map(_str);
    if (_norm(r.resultado || detalle[detalle.length - 1]) !== 'cumplio') return;
    var claves = _medidasDelActo(r);
    // Una verificación sin nombre solo es inequívoca si la decisión original
    // tenía una única orden. Nunca inferir que se refiere a la última pendiente.
    if (!claves.length && ordenes.length === 1 && (!detalle[0] || _norm(detalle[0]) === 'cumplio')) claves = ordenes;
    if (claves.length === 1) pendientes = pendientes.filter(function (k) { return k !== claves[0]; });
  });
  return pendientes;
}

function _seguimientoMulta(v) {
  var rec = v.rec || [], segunda = null;
  rec.forEach(function (r) { if (r.tipo === 'Resolución de segunda instancia') segunda = r; });
  var fechaResolucion = segunda && procPd(segunda.fecha);
  var sinNotificar = segunda && !rec.some(function (r) {
    if (!_esNotifSegundaInstancia(r)) return false;
    var fecha = procPd(r.fecha);
    return fecha && (!fechaResolucion || fecha >= fechaResolucion);
  });
  var multa = _medidasVigentes(v).indexOf('multa') >= 0;
  var valor = _numeroDe(v.valorMulta), pagado = _numeroDe(v.pagoValor);
  var parcial = v.pago === 'PARCIAL';
  var debe = multa && v.pago !== 'TOTAL' && !(parcial && valor && pagado >= valor);
  return {
    multa: multa, sinNotificar: sinNotificar ? segunda : null,
    saldo: debe && parcial && valor && pagado ? valor - pagado : 0,
    cobro: debe && !sinNotificar && v.estado !== 'En apelación' && !procApelacionPendiente(v) &&
      !_tiene(v, 'Remisión a cobro coactivo')
  };
}

function _venceTermino(v) {
  var rec = v.rec || [];
  if (procListaNum(v.num).indexOf('A-4') < 0) return null;
  var conc = rec.find(function (r) { return r.tipo === 'Concesión del término de 60 días'; });
  var fecha = conc && procPd(conc.fecha);
  if (!fecha || !rec.some(function (r) {
    return r.tipo === 'Audiencia' && _norm(_resultadoAudiencia(r)) === 'se realizo';
  })) return null;
  // La solicitud por sí sola no acredita el reconocimiento.
  if (rec.some(function (r) {
    return r.tipo === 'Licencia aportada' || /^reconocimiento( (aportado|otorgado|concedido))?$/.test(_norm(r.tipo)) ||
      (r.tipo === 'Otra' && /^reconocimiento (aportado|otorgado|concedido)\b/.test(_norm(r.detalle)));
  })) return null;
  return procMasHabiles(fecha, 60);
}

// El tipo y la fecha permiten ordenar «Atención» sin interpretar el texto de la pantalla.
function procAvisos(v, hoy) {
  var out = [], H = procPd(hoy), rec = (v && v.rec) || [], i;
  if (!v || !H) return out;
  // Una por cada audiencia pasada sin resultado (antes salía solo la primera).
  rec.filter(function (r) {
    var fecha = procPd(r.fecha);
    return r.tipo === 'Audiencia' && !_resultadoAudiencia(r) && fecha && fecha < H && !procAudienciaVieja(fecha);
  }).forEach(function (pendA) {
    out.push({ tipo: 'audienciaSinResultado', id: pendA.id, fecha: pendA.fecha, c: 'ambar', corto: 'Audiencia sin resultado',
      largo: 'Falta el resultado de la audiencia del ' + pendA.fecha + '.', accion: 'Anotar', seccion: 'agenda' });
  });
  // Remitir la apelación al superior: 2 días hábiles desde que se interpuso. Se apaga con una
  // «Remisión al superior» o una «Resolución de segunda instancia» posterior (si ya resolvió, ya llegó).
  var iA = -1;
  for (i = 0; i < rec.length; i++) if (rec[i].tipo === 'Apelación') iA = i;
  if (iA >= 0 && !rec.slice(iA + 1).some(function (r) { return r.tipo === 'Remisión al superior' || r.tipo === 'Resolución de segunda instancia'; })) {
    var vence = procMasHabiles(rec[iA].fecha, 2), f = procHabilesEntre(H, vence);
    out.push({ tipo: 'remitirApelacion', fecha: procDmy(vence), c: 'rojo', corto: 'Remitir apelación · ' + _plazoTxt(f),
      largo: 'Remitir la apelación al superior ' + (f < 0 ? 'venció el ' : 'antes del ') + procCorta(vence) + '.',
      accion: 'Registrar', seccion: 'recursos' });
  }
  var seguimiento = _seguimientoMulta(v), vence2 = _venceTermino(v);
  if (vence2) {
    var f2 = procHabilesEntre(H, vence2);
    if (v.estado !== 'Cerrado' && f2 <= 10) out.push({ tipo: 'termino60', fecha: procDmy(vence2), c: f2 <= 0 ? 'rojo' : 'ambar', corto: 'Término de 60 días · ' + _plazoTxt(f2),
      largo: 'Término de 60 días para pedir el reconocimiento: ' + (f2 < 0 ? 'venció el ' : 'vence el ') + procCorta(vence2) + '.',
      accion: '', seccion: 'decision' });
    // La ejecutoria cierra el proceso, pero puede quedar la multa por revisar.
    if (H >= vence2 && seguimiento.multa && !_tiene(v, 'Duplicidad de la multa')) {
      out.push({ tipo: 'revisarDuplicidad', fecha: procDmy(vence2), c: 'ambar', corto: 'Revisar duplicidad',
        largo: 'Revisar la procedencia de la duplicidad de la multa.', accion: 'Revisar', seccion: 'cobro' });
    }
  }
  if (seguimiento.sinNotificar) out.push({ tipo: 'segundaSinNotificacion', fecha: seguimiento.sinNotificar.fecha,
    c: 'ambar', corto: 'Segunda instancia sin notificación', largo: 'Comprobar y registrar la notificación de segunda instancia.',
    accion: 'Registrar', seccion: 'recursos' });
  if (seguimiento.saldo) out.push({ tipo: 'pagoParcial', fecha: v.pagoFecha || v.fechaDec || '', c: 'ambar',
    corto: 'Pago parcial con saldo', largo: 'Pago parcial con saldo de $' + seguimiento.saldo.toLocaleString('es-CO') + '.',
    accion: 'Revisar', seccion: 'cobro' });
  var vence3 = procPd(_fechaBaseCobro(v));
  if (seguimiento.cobro && vence3) {
    vence3.setDate(vence3.getDate() + 116);
    var dias = Math.round((vence3 - H) / 864e5);
    if (dias <= 15) out.push({ tipo: 'cobroCoactivo', fecha: procDmy(vence3), c: dias <= 0 ? 'rojo' : 'ambar',
      corto: dias < 0 ? 'Cobro coactivo vencido' : dias === 0 ? 'Cobro coactivo · vence hoy' :
        dias === 1 ? 'Cobro coactivo · falta 1 día' : 'Cobro coactivo · faltan ' + dias + ' días',
      largo: 'Enviar a cobro coactivo: ' + (dias < 0 ? 'venció el ' + procCorta(vence3) + ', hace ' + (-dias) + (dias === -1 ? ' día' : ' días') : 'vence el ' + procCorta(vence3)) + '.',
      accion: 'Registrar', seccion: 'cobro' });
  }
  return out;
}

// Lo que queda pendiente en un proceso cerrado: ['cobro', 'cumplimiento']
function procPendientes(v) {
  if (v.tipo !== 'Proceso' || v.estado !== 'Cerrado') return [];
  var o = [];
  if (_seguimientoMulta(v).cobro) o.push('cobro');
  if (_ordenesPendientes(v).length) o.push('cumplimiento');
  return o;
}

// ── De qué caso es cada visita (2026-12-22) ──
// `filas` = BD VISITAS. → { principal: Map(reiterado → radicado del caso), reits: Map(radicado → [reiterados]),
// filas: Map(radicado → visitas), radDeVisita: Map(ID_VISITA → radicado) }, con claveRadicado. Un radicado con
// visitas propias es su propio caso, aunque esté anotado como reiterado de otro.
function procCasosVisitas(filas) {
  var out = { principal: new Map(), reits: new Map(), filas: new Map(), radDeVisita: new Map() };
  if (!filas || !filas.length) return out;
  filas.forEach(function (f) {
    if (!f || !_utils.esRadicadoDeCaso(f.RADICADO)) return;
    var k = _utils.claveRadicado(f.RADICADO);
    if (out.filas.has(k)) out.filas.get(k).push(f); else out.filas.set(k, [f]);
    if (_str(f.ID_VISITA)) out.radDeVisita.set(_str(f.ID_VISITA), k);
  });
  out.filas.forEach(function (suyas, k) {
    suyas.forEach(function (f) {
      _utils.radicadosReiterados(f).forEach(function (r) {
        if (r === k || out.filas.has(r)) return;
        out.principal.set(r, k);
        var l = out.reits.get(k) || [];
        if (l.indexOf(r) < 0) out.reits.set(k, l.concat(r));
      });
    });
  });
  return out;
}

function _placa(dir) { return (_utils.claveDireccionCatastro(dir) || {}).base || ''; }
function _dirVisita(f) { return _str(f['DIRECCION INFRACCION'] || f.DIRECCION); }
// Las direcciones distintas de las visitas de un radicado, solo si son varias (con placa reconocida). Un mismo
// radicado puede denunciar varias y cada una lleva su expediente (2026-12-22, regla del despacho).
// → [{ placa, direccion }]
function procLugares(filas) {
  var out = [];
  (filas || []).forEach(function (f) {
    var p = _placa(_dirVisita(f));
    if (p && !out.some(function (x) { return x.placa === p; })) out.push({ placa: p, direccion: _dirVisita(f) });
  });
  return out.length > 1 ? out : [];
}
// De esas visitas, las de la dirección `dir`. Una sin placa se queda; y si ninguna es de `dir`, se quedan las
// que no son de otro proceso del radicado (`ajenas`: sus placas): puede ser la misma dirección mal escrita.
function procVisitasDelLugar(filas, dir, ajenas) {
  var p = _placa(dir);
  if (!p) return filas || [];
  var hay = (filas || []).some(function (f) { return _placa(_dirVisita(f)) === p; });
  return (filas || []).filter(function (f) {
    var x = _placa(_dirVisita(f));
    return !x || x === p || (!hay && (ajenas || []).indexOf(x) < 0);
  });
}

// Una sola regla para saber de qué proceso es una cita o una visita (2026-12-22). Manda el primer dato que
// calce: el cupo ya anotado en sus actuaciones, la visita, el radicado (o uno adicional), el caso del que es
// reiterado y, con menos certeza, el N° de orden y la carpeta. Un proceso va antes que «Sin infracción» o
// «Remitido». Con varios procesos en el radicado (varias direcciones), una visita va al de su dirección, y una
// cita va al expediente que tiene guardado; si no es ninguno de ellos, se elige: la visita que guarda la cita
// es la última del radicado, no la de esa dirección. Un expediente que es de la dirección de otra visita no es
// el de esta cita, aunque sea el único (2026-12-30), salvo que la cita guarde su carpeta o ya esté anotada en él.
// El servidor usa la misma (_procIndiceCitas): si cambia aquí, se cambia allá.
// → funcion(c) → { views: [..], seguro } (seguro = no salió del N° de orden ni de la carpeta).
function procRelacion(vistas) {
  var anotados = new Map(), agenda = new Map(), visitas = new Map(), radicados = new Map(), reits = new Map(), ordenes = new Map(), expedientes = new Map(), lugares = new Map();
  function meter(m, k, v) { if (!k) return; var l = m.get(k); if (!l) m.set(k, [v]); else if (l.indexOf(v) < 0) l.push(v); }
  (vistas || []).forEach(function (v) {
    (v.rec || []).forEach(function (r) { if (r.idCupo) meter(r.deAgenda ? agenda : anotados, r.idCupo, v); });
    meter(visitas, v.idVisita, v);
    [v.rad].concat(v.radAd || []).forEach(function (rad) {
      if (_utils.esRadicadoDeCaso(rad)) meter(radicados, _utils.claveRadicado(rad), v);
    });
    (v.visitas || []).forEach(function (f) { if (_str(f.ID_VISITA)) meter(reits, 'v:' + _str(f.ID_VISITA), v); });
    (v.delRadicado || []).forEach(function (f) { if (_str(f.ID_VISITA)) lugares.set(_str(f.ID_VISITA), _placa(_dirVisita(f))); });
    (v.reits || []).forEach(function (r) { meter(reits, r, v); });
    meter(ordenes, _utils.normOrdenAudiencias(v.numOrden), v);
    meter(expedientes, _str(v.carpeta).toUpperCase(), v);
  });
  return function (c) {
    var rad = _utils.esRadicadoDeCaso(c.radicado) ? _utils.claveRadicado(c.radicado) : '', id = _str(c.idVisita);
    var delRad = radicados.get(rad) || reits.get(rad) || [];   // el radicado de la cita o el caso del que es reiterado
    var esProc = function (v) { return v.tipo === 'Proceso'; }, n = delRad.filter(esProc).length;
    // Lo de su visita. De una cita: solo si el radicado no tiene varios procesos, ni uno que un remitido taparía.
    var deId = id && visitas.get(id);
    if (deId && c.idCupo && (n > 1 || (n && !deId.some(esProc)))) deId = null;
    var anotada = c.idCupo && anotados.get(c.idCupo);
    var l = anotada || deId || (delRad.length && delRad) || (id && reits.get('v:' + id)) ||
      (c.idCupo && agenda.get(c.idCupo));
    var seguro = !!l;
    if (!l) l = ordenes.get(_utils.normOrdenAudiencias(c.ordenPolicia)) || expedientes.get(_str(c.expediente).toUpperCase()) || [];
    if (!c.idCupo && id && lugares.get(id)) l = _delLugar(l, lugares.get(id), id);
    if (c.idCupo && !anotada && _placa(c.direccion)) l = l.filter(function (v) {
      return _str(v.carpeta).toUpperCase() === (_str(c.expediente).toUpperCase() || '-') || !_deOtraVisita(v, _placa(c.direccion));
    });
    var solo = l.filter(function (v) { return v.tipo === 'Proceso'; });
    // Con varios expedientes, manda el que guarda la cita (2026-12-28).
    var exp = c.idCupo && solo.length > 1 ? _str(c.expediente).toUpperCase() : '';
    var suyo = exp ? solo.filter(function (v) { return _str(v.carpeta).toUpperCase() === exp; }) : [];
    // Sin carpeta que decida, la dirección que guarda la cita (2026-12-28).
    var placa = c.idCupo && suyo.length !== 1 && solo.length > 1 ? _placa(c.direccion) : '';
    if (placa) suyo = solo.filter(function (v) { return _placa(v.dir) === placa; });
    if (suyo.length === 1) solo = suyo;
    return { views: solo.length ? solo : l, seguro: seguro };
  };
}
// Los procesos de la dirección de una visita: los de su placa; si no hay, los que no son de otra dirección
// conocida del radicado (otra visita suya la tiene).
function _delLugar(l, placa, id) {
  var mismos = l.filter(function (v) { return _placa(v.dir) === placa; });
  if (mismos.length) return mismos;
  return l.filter(function (v) { return v.idVisita === id || !_deOtraVisita(v, placa); });
}
// ¿El proceso es de una dirección distinta de `placa`, y esa dirección es la de otra visita del radicado? Si
// ninguna visita la tiene, no se sabe: pudo corregirse después de abrirlo.
function _deOtraVisita(v, placa) {
  var p = _placa(v.dir);
  return !!p && p !== placa && (v.delRadicado || []).some(function (f) { return _placa(_dirVisita(f)) === p; });
}
// Para lo que necesita uno solo (avisos, sustanciador de una cita): el último de los suyos.
function _indiceProcesos(vistas) {
  var de = procRelacion(vistas);
  return function (c) { var l = de(c).views; return l[l.length - 1]; };
}

// Qué tiene cada cita en Procesos, para la lista de audiencias, con la regla de procRelacion.
// procIndiceCitas(vistas) → (cupo, hoy) → { estado, view, rec }:
//   'anotado' · 'pendiente' (ya llegó y le falta el resultado) · 'vieja' (no lo tiene y no se pide) · 'futura' · 'varios'
//   'abrir' (ya llegó y el caso no tiene expediente: se puede abrir con su radicado) · 'sinExpediente'
//   'otro' (el caso está en Procesos, pero no como proceso o por otra referencia)
var _RE_RADICADO_ABRIR = /^(\d{11}|\d{4}-\d{6}|OFICIO-\d{4}-\d{2}-\d{3})$/;
function procIndiceCitas(vistas) {
  var de = procRelacion(vistas);
  return function (c, hoy) {
    // Una inspección al lugar no es una cita: solo se dice de qué expediente es, si es de uno solo.
    if (c && c.soloVisita) { var suyos = de(c).views; return suyos.length === 1 ? { estado: 'visita', view: suyos[0] } : null; }
    if (!c || !c.idCupo) return null;
    var f = procPd(c.fecha), H = procPd(hoy), llego = !!f && !!H && _dia(f) <= _dia(H);
    var rel = de(c), v = rel.views[0];
    if (rel.views.length > 1) return { estado: 'varios', llego: llego && !procAudienciaVieja(f) };
    if (!v) {
      var rad = _utils.claveRadicado(c.radicado);
      return { estado: llego && _RE_RADICADO_ABRIR.test(rad) ? 'abrir' : 'sinExpediente' };
    }
    if (!rel.seguro || v.tipo !== 'Proceso') return { estado: 'otro', view: v };
    var rec = (v.rec || []).find(function (r) { return r.tipo === 'Audiencia' && r.idCupo === c.idCupo; });
    return { estado: rec && rec.resultado ? 'anotado' : rec && llego ? (procAudienciaVieja(f) ? 'vieja' : 'pendiente') : 'futura', view: v, rec: rec };
  };
}

// ¿El caso ya tiene expediente? Para decretar la inspección al lugar: la carpeta y el N° de orden se dan
// al instalar la primera audiencia y la inspección se decreta después (regla del despacho, 2026-12-22).
// → el número de carpeta, 'sí' si está en Procesos sin carpeta escrita (o en varios), o ''.
// Un caso en «Sin infracción» o «Remitidos» no cuenta.
function procExpedienteDelCaso(vistas, caso) {
  var soloProcesos = (vistas || []).filter(function (v) { return v.tipo === 'Proceso'; });
  var x = procIndiceCitas(soloProcesos)(Object.assign({}, caso, { idCupo: caso.idCupo || '-' }), caso.fecha);
  if (x.estado === 'varios') return 'sí';
  return x.view ? _str(x.view.carpeta) || 'sí' : '';
}

function _actuacionDeCita(v, c) {
  return (v.rec || []).find(function (r) {
    if (r.tipo !== 'Audiencia') return false;
    if (c.idCupo && r.idCupo) return r.idCupo === c.idCupo;
    var mr = procMinutosHora(r.hora), mc = procMinutosHora(c.hora);
    return r.fecha === c.fecha && (mr === null || mc === null || mr === mc);
  });
}

// La audiencia tiene citado (cupo con nombre) o en la visita del caso se dejó citación (no «No se deja citación»).
function _citadoConocido(aud, v, visitas) {
  if (_str(aud.citado) || /(^|·\s*)citado\s/i.test(_str(aud.detalle))) return true;
  var rads = [v.rad].concat(v.radAd || []).filter(_utils.esRadicadoDeCaso).map(_utils.claveRadicado);
  return (visitas || []).some(function (f) {
    var mismo = (v.idVisita && _str(f.ID_VISITA) === _str(v.idVisita)) ||
      (_utils.esRadicadoDeCaso(f.RADICADO) && rads.indexOf(_utils.claveRadicado(f.RADICADO)) >= 0);
    return mismo && /\d/.test(_str(f['FECHA CITACION']));
  });
}

// ── Datos del Excel por revisar (PENDIENTES_IMPORTACION, 2026-12-21) ──
// Lo que el importador no pudo leer, por proceso: listarProcesos lo devuelve en `pendientes` (solo los que
// nadie ha marcado revisados). El campo de la hoja en palabras; lo que no está en la tabla sale tal cual.
var procCAMPOS_PENDIENTE = { FECHA_RADICADO: 'Fecha de radicado', RADICADO: 'Radicado', NUMERALES: 'Numerales',
  FECHA: 'Fecha de la audiencia', DECISION: 'Decisión', CARPETA: 'Carpeta' };
function procEtiquetaCampo(campo) {
  var c = _str(campo);
  return procCAMPOS_PENDIENTE[c.toUpperCase()] || c;
}
// Las filas de un proceso como las muestra la ficha: { id, campo (en palabras), original, motivo, origen
// («Fila N de <hoja>») }. Las que no tienen ID no se muestran (no se podrían marcar).
function procPendientesVista(filas) {
  return (Array.isArray(filas) ? filas : []).map(function (p) {
    var hoja = _str(p.HOJA_ORIGEN), fila = _str(p.FILA_ORIGEN);
    return { id: _str(p.ID), campo: procEtiquetaCampo(p.CAMPO), original: _str(p.ORIGINAL), motivo: _str(p.MOTIVO),
      origen: [fila ? 'Fila ' + fila : '', hoja ? 'de ' + hoja : ''].filter(Boolean).join(' ') };
  }).filter(function (x) { return !!x.id; });
}

// La misma lectura de listarProcesos alimenta Procesos e Inicio. Las citas
// reservadas también forman parte del recorrido de cada expediente.
// Con `data.visitas` (BD VISITAS), cada caso lleva además sus visitas (`visitas`) y sus reiterados (`reits`).
// Armar las vistas de todos los procesos cuesta; Procesos, Inicio y Audiencias comparten la misma respuesta,
// así que se arman una vez por respuesta y día.
var _procVistasHechas = typeof WeakMap === 'function' ? new WeakMap() : null;
function procViews(data, today) {
  if (!data || !data.procesos) return [];
  var f = procPd(today), dia = f ? [f.getFullYear(), f.getMonth(), f.getDate()].join('-') : String(today);
  var hecha = _procVistasHechas && _procVistasHechas.get(data);
  if (hecha && hecha.dia === dia) return hecha.vistas;
  var vistas = _procArmarVistas(data, today);
  if (_procVistasHechas) _procVistasHechas.set(data, { dia: dia, vistas: vistas });
  return vistas;
}
// El resumen de una audiencia de Procesos: con la misma clave que en Audiencias (idObservacionHoja). Con
// cupo, el cupo y el caso; la cita pudo pedirse con otro radicado del caso (un reiterado) o con la orden.
function _procPonerResumen(v, citas, resumenes) {
  v.rec.forEach(function (r) {
    if (r.tipo !== 'Audiencia') return;
    var ids = ['act:' + r.id];
    if (r.idCupo) {
      var cita = citas.find(function (c) { return _str(c.idCupo) === r.idCupo; }) || {};
      ids = [v.rad, _str(cita.radicado)].filter(function (x, i, a) { return x && a.indexOf(x) === i; })
        .map(function (x) { return 'cupo:' + r.idCupo + ':' + x; });
    }
    r.idResumen = ids.find(function (id) { return resumenes[id]; }) || ids[0] || '';
    r.resumen = resumenes[r.idResumen] || null;
  });
}
function _procArmarVistas(data, today) {
  var casos = procCasosVisitas(data.visitas), placas = new Map();
  if (data.visitas) data.procesos.forEach(function (p) {
    var k = _utils.claveRadicado(p.RADICADO), x = _placa(p.DIRECCION_OBRA);
    if (x && _str(p.TIPO) === 'Proceso') placas.set(k, (placas.get(k) || []).concat(x));
  });
  var actions = data.actuaciones || {}, people = data.personas || {}, slots = data.citas || {}, pend = data.pendientes || {};
  return data.procesos.map(function (p) {
    var v = procVista(p, actions[p.ID] || [], people[p.ID] || [], today, slots[p.ID] || []);
    // Cuántos datos del Excel tiene por revisar (para la marca de la lista y el filtro); solo si tiene.
    _procPonerResumen(v, slots[p.ID] || [], data.resumenes || {});
    var porRevisar = (pend[p.ID] || []).length;
    if (porRevisar) v.revisar = porRevisar;
    if (!data.visitas) return v;
    var k = _utils.esRadicadoDeCaso(v.rad) ? _utils.claveRadicado(v.rad) : casos.radDeVisita.get(v.idVisita);
    v.delRadicado = casos.filas.get(k) || [];
    v.visitas = procVisitasDelLugar(v.delRadicado, v.dir, placas.get(k));
    v.reits = casos.reits.get(k) || [];
    return v;
  });
}

// El directorio trae nombres completos y los históricos, la forma corta.
// No acortar a la vez dos nombres completos distintos.
// Primero, el nombre de agenda que tiene en Equipo: MARIA ISABEL GOMEZ RUIZ puede ser «Isabel Gomez».
var _nombreEnAgenda = {};
function _deAgenda(nombre) { return _nombreEnAgenda[_norm(nombre)] || nombre; }
function procMatchesSupervisor(name, owner) {
  return procMismaPersona(_deAgenda(name), _deAgenda(owner)) || procMismaPersona(name, owner) || procMismaPersona(procNombreCorto(name), owner) ||
    procMismaPersona(name, procNombreCorto(owner));
}

// Las citas ya visibles tienen prioridad. Se indexan antes de buscar por texto
// para que una consulta nunca vuelva a mostrar una actuación duplicada.
function procHearingRows(views, today, rows, options = {}) {
  const limit = procPd(today);
  if (!limit || !views || !views.length || options.soloInspecciones) return rows;
  const slots = new Set(), byCase = new Map(), past = [], manual = new Map();
  // El selector puede tomar del cupo solo el primer nombre de uno de los tres titulares.
  function fullOwner(name) {
    if (!name || name.includes(' ')) return name;
    return PROC_SUSTANCIADORES.find(person => _norm(person.split(' ')[0]) === _norm(name)) || name;
  }
  const selected = fullOwner(options.sustanciador);
  // El mismo nombre que en el selector: así cada persona conserva su color.
  function shownOwner(name) {
    return (options.owners || []).find(person => procMismaPersona(fullOwner(person), fullOwner(name))) || name;
  }
  const twins = new Map();
  function remember(slot, keys, minutes) {
    if (slot) slots.add(slot);
    for (const key of keys) {
      if (!byCase.has(key)) byCase.set(key, new Set());
      byCase.get(key).add(minutes);
    }
  }
  for (const row of rows) {
    if (row.tipo !== 'cita') continue;
    const keys = _utils.hearingCaseKeys(row.fecha, row.caso || {});
    remember(row.cupo && row.cupo.idCupo, keys, procMinutosHora(row.hora));
    if (!row.cupo) keys.forEach(key => manual.set(key, row));
  }
  for (const view of views) {
    if (!_str(view.id)) continue;
    const info = { radicado: view.rad || '', expediente: view.carpeta || '', ordenPolicia: view.numOrden || '' };
    for (const rec of view.rec || []) {
      if (rec.tipo !== 'Audiencia' || rec.deAgenda || slots.has(rec.idCupo)) continue;
      const date = _str(rec.fecha);
      if (options.days && !options.days.has(date)) continue;
      const day = procPd(date);
      if (!day || day >= limit) continue;
      const owner = _str(rec.sustancio) || _str(view.sus);
      if (selected && !procMatchesSupervisor(fullOwner(owner), selected)) continue;
      const keys = _utils.hearingCaseKeys(date, info);
      const minutes = procMinutosHora(rec.hora);
      if (keys.some(key => {
        const times = byCase.get(key);
        return times && (minutes === null || times.has(null) || times.has(minutes));
      })) {
        // La anotada a mano en la visita es esta misma audiencia: toma su resumen y su acta.
        const row = manual.get(keys.find(key => manual.has(key)));
        if (row && !twins.has(row)) twins.set(row, { idAct: rec.id, enlace: rec.enlace, idProceso: view.id });
        continue;
      }
      remember(rec.idCupo, keys, minutes);
      // La misma reserva de datos de contacto y la misma leyenda de oficio que en la agenda.
      const complaint = { RADICADO: view.rad, DENUNCIANTE: view.quejoso === '—' ? '' : view.quejoso };
      past.push({
        fecha: date, hora: minutes === null ? '' : _pad(Math.floor(minutes / 60)) + ':' + _pad(minutes % 60),
        minutos: minutes, tipo: 'cita', sustanciador: shownOwner(owner),
        citado: view.infractor === '—' ? '' : _utils.nombrePropio(view.infractor),
        accionante: _utils.accionanteAudiencia(complaint, { deOficio: view.deOficio }, options.user),
        caso: info, direccion: view.dir || '', inspector: '', cupo: null, fila: null, nota: '',
        proceso: view.id, resultado: _str(rec.resultado), idAct: rec.id, enlace: rec.enlace
      });
    }
  }
  const base = twins.size ? rows.map(row => twins.has(row) ? { ...row, ...twins.get(row) } : row) : rows;
  return past.length ? _utils.sortHearingRows(base.concat(past)) : base;
}

// La cita que abre la ficha de una audiencia que solo está en su expediente (las anteriores a la
// agenda, 2026-12-23): el proceso y la actuación van fijos, así no hay que adivinar de cuál caso es.
// `manual`: no hay cupo que liberar ni reprogramar.
function procCitaDeRenglon(r) {
  var caso = r.caso || {};
  return { idCupo: 'act-' + _str(r.idAct), fecha: r.fecha, hora: r.hora, sustanciador: r.sustanciador || '', estado: 'RESERVADO',
    radicado: caso.radicado || '', ordenPolicia: caso.ordenPolicia || '', expediente: caso.expediente || '', citado: r.citado || '',
    direccion: r.direccion || '', reservadoPor: '', manual: true, idAct: r.idAct || '', enlace: r.enlace || '', idProceso: r.proceso };
}

// Se filtra después de unir y deduplicar las dos fuentes. Las citas manuales
// sin responsable se ven en «Todas». En un cupo sin nombre manda el proceso,
// igual que en los avisos.
function procSupervisorWeek(visits, slots, days, views, owner) {
  var lookup = _indiceProcesos(views || []);
  return _utils.audienciasSemana(visits, slots, days).map(function (day) {
    return day.map(function (entry) { return _conSustanciador(entry, lookup); })
      .filter(function (entry) { return !owner || procMatchesSupervisor(owner, entry.sustanciador); });
  });
}
// La cita anotada en una visita no trae sustanciador: lo dice el expediente del caso, si lo tiene.
function _conSustanciador(entry, lookup) {
  if (entry.sustanciador) return entry;
  var f = entry.fila || {};
  var view = lookup(entry.cupo || Object.assign({ idVisita: f.ID_VISITA }, entry.caso));
  return view && view.sus ? Object.assign({}, entry, { sustanciador: view.sus }) : entry;
}

// Los sustanciadores para filtrar audiencias: los tres del despacho siempre, tengan o no citas cargadas,
// con el nombre que traen las citas (completo o solo «Juanse»). Los eventuales no salen en los filtros.
function procSustanciadoresAudiencias(slots) {
  var enCitas = _utils.sustanciadoresDeCupos(slots);
  return PROC_SUSTANCIADORES.map(function (fijo) {
    return enCitas.find(function (x) { return procMatchesSupervisor(x.nombre, fijo); }) ||
      enCitas.find(function (x) { return x.norm === _utils.normNombreAudiencias(fijo.split(' ')[0]); }) ||
      { nombre: fijo, norm: _utils.normNombreAudiencias(fijo) };
  });
}

// procesos = vistas de procVista, audiencias = cupos de agendaAudiencias,
// visitas = filas de BD VISITAS. Las referencias conservan las claves de origen.
function avisosSustanciador(datos) {
  datos = datos || {};
  var H = procPd(datos.hoy);
  if (!H) return [];
  var procesos = datos.procesos || [], visitas = datos.visitas || [], nombre = _str(datos.sustanciador);
  var buscar = _indiceProcesos(procesos), nuevasCitas = new Map(), resultados = new Map();
  var limite = procMasHabiles(H, 5);
  function propio(sus) {
    return !nombre || procMatchesSupervisor(nombre, sus);
  }
  function agregar(caso, tipo, texto, fecha, ref, urgente) {
    var clave = JSON.stringify([caso, tipo, ref.medida]);
    var anterior = resultados.get(clave);
    // De varias citas del mismo caso interesa primero la más cercana.
    if (anterior && procPd(anterior.fecha) && (!procPd(fecha) || procPd(anterior.fecha) <= procPd(fecha))) return;
    resultados.set(clave, { nivel: urgente ? 'urgente' : 'porHacer', tipo: tipo, texto: texto, fecha: procDmy(fecha), ref: ref });
  }
  function referenciaVisita(f) {
    var ref = {};
    if (f.ID_VISITA) ref.idVisita = _str(f.ID_VISITA);
    if (f._idx != null) ref.fila = f._idx;
    return ref;
  }
  (datos.audiencias || []).forEach(function (c) {
    var fecha = procPd(c.fecha);
    if (!fecha || (c.estado && c.estado !== 'RESERVADO')) return;
    var v = buscar(c), anotada = v && _actuacionDeCita(v, c);
    if (anotada && _resultadoAudiencia(anotada)) return;
    if (v && !anotada) {
      if (!nuevasCitas.has(v)) nuevasCitas.set(v, []);
      nuevasCitas.get(v).push({ tipo: 'Audiencia', fecha: c.fecha, hora: c.hora, idCupo: c.idCupo, citado: _str(c.citado) });
    }
    if (!propio(c.sustanciador || (v && v.sus)) || fecha < H || fecha > limite) return;
    var f = _utils.visitaDeCitaAudiencias(visitas, c);
    if (!f || _utils.faltantesAudiencia(f).indexOf('acta o informe') < 0) return;
    var ref = referenciaVisita(f);
    if (c.idCupo) ref.idCupo = c.idCupo;
    var caso = (v && v.id) || _utils.claveCasoInspeccion(f) || ref.idVisita || c.idCupo;
    agregar(caso, 'faltaActaInforme', 'Falta el acta o el informe para la audiencia del ' + c.fecha + '.',
      c.fecha, ref, procHabilesEntre(H, fecha) <= 3);
  });

  procesos.forEach(function (v) {
    if (!propio(v.sus)) return;
    var ref = { idProceso: v.id }, caso = v.id || v.rad || v.carpeta;
    if (nuevasCitas.has(v)) {
      var rec = (v.rec || []).concat(nuevasCitas.get(v));
      rec.sort(function (a, b) { return procPd(a.fecha) - procPd(b.fecha); });
      v = Object.assign({}, v, { rec: rec });
    }
    procAvisos(v, H).forEach(function (a) {
      agregar(caso, a.tipo, a.largo, a.fecha, ref, a.tipo === 'remitirApelacion');
    });
    _ordenesPendientes(v).forEach(function (k) {
      agregar(caso, 'verificarCumplimiento', 'Verificar el cumplimiento de la medida «' + procDEC[k] + '».',
        v.fechaDec, { idProceso: v.id, medida: k });
    });
    if (v.estado === 'Cerrado') return;
    var aud = (v.rec || []).filter(function (r) { return r.tipo === 'Audiencia' && procPd(r.fecha); });
    if (!aud.length) return;
    aud.sort(function (a, b) {
      return procPd(a.fecha) - procPd(b.fecha) || _utils.horaAudienciasMin(a.hora) - _utils.horaAudienciasMin(b.hora);
    });
    var primera = aud[0], ultima = aud[aud.length - 1];
    if (_norm(_resultadoAudiencia(ultima)) === 'reprogramada') {
      agregar(caso, 'reprogramadaSinFecha', 'Audiencia reprogramada sin fecha nueva.', ultima.fecha, ref);
    }
    // En la app la citación no se registra como actuación: la entrega el inspector en campo al
    // pedir la cita, y el cupo o la visita guardan al citado. Solo se avisa si no hay rastro de ella.
    if (procPd(primera.fecha) >= H && !_resultadoAudiencia(primera) && !_tiene(v, 'Citación') &&
        !_citadoConocido(primera, v, visitas)) {
      agregar(caso, 'comprobarCitacion', 'Comprobar la citación para la primera audiencia.', primera.fecha, ref);
    }
  });

  var programadas = _utils.inspeccionesProgramadasCaso(visitas);
  _utils.bandejaInspecciones(visitas).forEach(function (item) {
    var f = item.f, caso = _utils.claveCasoInspeccion(f);
    var prog = _utils.delLugarInspeccion(programadas, caso, _dirVisita(f));
    if (prog && prog.hora) return;
    var v = buscar({ idVisita: f.ID_VISITA, radicado: f.RADICADO, ordenPolicia: _utils.ordenPoliciaDe(f) });
    if (!propio((v && v.sus) || item.quien)) return;
    agregar(caso, 'inspeccionSinProgramar', 'Programar la inspección al lugar decretada.', item.fecha, referenciaVisita(f));
  });
  return Array.from(resultados.values()).sort(function (a, b) {
    if (a.nivel !== b.nivel) return a.nivel === 'urgente' ? -1 : 1;
    var fa = procPd(a.fecha), fb = procPd(b.fecha);
    return fa && fb ? fa - fb : Number(!!fb) - Number(!!fa);
  });
}

// Sustanciadores: supervisores activos del directorio + los que ya aparecen en procesos.
// Los procesos (y el Excel importado) usan la forma corta «Nombre Apellido» («Victor Quiroz»); el
// directorio trae el nombre completo («VICTOR HUGO QUIROZ PORTILLA»), que se pasa a esa forma. Si ya hay
// una forma histórica de la misma persona («Juanse Pinzon» para «JUAN SEBASTIAN PINZON GAONA») se usa
// esa, para que el filtro siga encontrando los procesos viejos. Una persona sale una sola vez.
function procNombreCorto(nombre) {
  var t = _str(nombre).replace(/\s+/g, ' ').split(' ').filter(Boolean);
  if (t.length >= 4) return t[0] + ' ' + t[2];
  if (t.length === 3) return t[0] + ' ' + t[1];
  return t.join(' ');
}
// Misma persona: mismo texto, o mismo apellido y un nombre que empieza por el otro (Juan / Juanse).
function procMismaPersona(a, b) {
  var na = _norm(a), nb = _norm(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  var x = na.split(' '), y = nb.split(' ');
  if (x.length < 2 || y.length < 2 || x[x.length - 1] !== y[y.length - 1]) return false;
  return x[0].indexOf(y[0]) === 0 || y[0].indexOf(x[0]) === 0;
}
function procSupervisorNames(team, views) {
  var names = [];
  function add(value) {
    var name = _str(value).replace(/\s+/g, ' ');
    if (!_norm(name)) return;
    if (names.some(function (n) { return procMismaPersona(n, name); })) return;
    names.push(name);
  }
  var historicos = (views || []).map(function (view) { return _str(view.sus); }).filter(Boolean);
  (team || []).forEach(function (user) {
    if (!user || _norm(user.rol || user.ROL) !== 'supervisor') return;
    var completo = user.nombre || user.NOMBRE, corto = _nombreEnAgenda[_norm(completo)] || procNombreCorto(completo);
    add(historicos.filter(function (h) { return procMismaPersona(h, corto); })[0] || corto);
  });
  historicos.forEach(add);
  return names.sort(function (a, b) { return a.localeCompare(b, 'es'); });
}
// N° de orden que tomará un expediente al abrirse (igual que _procNumeroApertura del backend):
// la suspensión del libro sin proceso de ese radicado, la más antigua; si no, el N° de orden de la
// visita; si no, uno nuevo. → { numero, de: 'suspension' | 'visita' | '' , tipo }.
function procNumeroParaAbrir(rad, sueltas, ordenVisita, dir) {
  var r = _utils.claveRadicado(rad), mejor = null, fm = null;
  (sueltas || []).forEach(function (a) {
    if (_str(a.PROCESO) || !_str(a.NUMERO_ACTO) || procTIPOS_SUSPENSION.indexOf(_str(a.TIPO)) < 0) return;
    if (_utils.claveRadicado(a.RADICADO) !== r) return;
    if (_utils.otroLugar(dir, _str(a.DETALLE).split(' · ').pop())) return;   // pedida para otra dirección
    var f = procPd(a.FECHA);
    if (!mejor || (f && (!fm || f < fm))) { mejor = a; fm = f; }
  });
  if (mejor) return { numero: _str(mejor.NUMERO_ACTO), de: 'suspension', tipo: _str(mejor.TIPO), fecha: _str(mejor.FECHA) };
  var ov = _str(ordenVisita);
  if (_RE_NUMERO_ACTO.test(ov)) return { numero: ov, de: 'visita', tipo: '' };
  return { numero: '', de: '', tipo: '' };
}
// Lo que lleva a la apertura una cita sin visita: no hay barrio, hechos ni numerales. El accionante suelto del
// caso lo pasa el servidor (_dcAlExpediente).
function procDatosDeCita(cita, direccion, fechaRadicado) {
  var c = cita || {}, nombre = _str(c.citado).replace(/\s*-\s*C\.?\s*C\.?.*$/i, ''), doc = _str(c.documentoCitado) || (/-\s*C\.?\s*C\.?\s*([\d.]+)/i.exec(_str(c.citado)) || [])[1] || '';
  return { idVisita: '', fechaRadicado: _str(fechaRadicado), fechaVisita: '', direccion: _str(direccion), barrio: '', comuna: '', hechos: '',
    quejosos: [], infractores: nombre ? [{ NOMBRE: nombre, DOCUMENTO: /\d/.test(doc) ? doc : '' }] : [], numerales: '', ordenPolicia: _str(c.ordenPolicia) };
}
// La consulta puede estar pendiente o fallar. En ninguno de esos casos se
// anticipa un consecutivo ni se confunde el fallo con un radicado ausente.
function procOrderPreview(rad, existing, loose, visit, status) {
  if (!_str(rad)) return 'Escribe el radicado para comprobar la orden';
  if (existing) return existing.numOrden ? existing.numOrden + ' · ' + procTitulo(existing) : 'Ya existe el expediente';
  var order = procNumeroParaAbrir(rad, loose, visit && visit.ordenPolicia, visit && visit.direccion);
  if (!order.numero && status) return status;
  if (!order.numero && !visit) return 'El radicado no está en la base de visitas.';
  if (!order.numero) return 'Se asignará al crear';
  return order.numero + (order.de === 'visita' ? '' : ' · ' + order.tipo + (order.fecha ? ' del ' + order.fecha : ''));
}
// ¿Ya está en Procesos? Uno de otra dirección no cuenta: con placa se compara; sin ella (rural), lo dice quien
// abre (`otra`) y el texto debe ser distinto. La misma regla de _procMotivoNoAbrir (servidor).
function procExistingCase(views, rad, type, dir, otra) {
  var txt = function (s) { return _str(s).toUpperCase().replace(/\s+/g, ''); };
  var key = _utils.claveRadicado(rad);
  if (!key) return null;
  return views.find(function (v) {
    if (_utils.otroLugar(dir, v.dir) || (otra && txt(dir) && !(_placa(dir) && _placa(v.dir)) && txt(dir) !== txt(v.dir))) return false;
    return (v.tipo === 'Proceso' || v.tipo === type) && [v.rad].concat(v.radAd || [], v.reits || []).some(function (x) {
      return _utils.claveRadicado(x) === key;
    });
  }) || null;
}
function procVisibleCase(visible, id) {
  return visible.find(function (v) { return v.id === id; }) || visible[0] || null;
}
// Los vencimientos preceden a los avisos informativos. Dentro del grupo,
// primero el más urgente y luego el que vence antes.
function procSortedAlerts(v, today) {
  function rank(a) {
    if (a.c === 'rojo') return 0;
    return ['termino60', 'cobroCoactivo', 'remitirApelacion'].indexOf(a.tipo) >= 0 ? 1 : 2;
  }
  return procAvisos(v, today).sort(function (a, b) {
    return rank(a) - rank(b) || ((procPd(a.fecha) || Infinity) - (procPd(b.fecha) || Infinity));
  });
}

// Quienes hacen audiencias: «Hace audiencias» en Equipo (2026-12-23). El rol no lo dice (hay un sustanciador
// ADMIN y supervisores que no sustancian). Arrancan con los de siempre, que valen mientras el servidor no mande
// el dato; procFijarSustanciadores los reemplaza en el mismo arreglo. Con la forma corta de los procesos.
var PROC_SUSTANCIADORES = ['Juanse Pinzon', 'Patricia Lopez', 'Victor Quiroz'];
// Hace audiencias solo de vez en cuando: se puede elegir en los formularios, no sale en los filtros.
var PROC_SUSTANCIADORES_EVENTUALES = ['Carlos Mejia'];
// lista: la de listarInspectoresActivos. Sin el dato (servidor anterior o copia vieja) no cambia nada; con el
// dato y nadie marcado, quedan vacías. → true si cambió algo.
function procFijarSustanciadores(lista) {
  var con = (lista || []).filter(function (u) { return u && typeof u.haceAudiencias === 'string'; });
  if (!con.length) return false;
  var de = function (modo) {
    return con.filter(function (u) { return u.haceAudiencias === modo && _str(u.nombreAudiencias); })
      .map(function (u) { return _str(u.nombreAudiencias); }).sort(function (a, b) { return a.localeCompare(b, 'es'); });
  };
  var alias = {};
  con.forEach(function (u) { if (_str(u.nombre) && _str(u.nombreAudiencias)) alias[_norm(u.nombre)] = _str(u.nombreAudiencias); });
  var cambio = JSON.stringify(alias) !== JSON.stringify(_nombreEnAgenda);
  _nombreEnAgenda = alias;
  [[PROC_SUSTANCIADORES, de('SI')], [PROC_SUSTANCIADORES_EVENTUALES, de('EVENTUAL')]].forEach(function (p) {
    if (p[0].join('|') === p[1].join('|')) return;
    cambio = true;
    p[0].splice.apply(p[0], [0, p[0].length].concat(p[1]));
  });
  return cambio;
}
// Las opciones de un formulario: los de hoy, los eventuales y, si el proceso ya tiene otro nombre (casos viejos), también ese,
// para que no se vea vacío ni se borre al guardar.
function procOpcionesSustanciador(actual) {
  var a = _str(actual).replace(/\s+/g, ' ');
  var todos = PROC_SUSTANCIADORES.concat(PROC_SUSTANCIADORES_EVENTUALES);
  return !a || todos.some(function (n) { return procMismaPersona(n, a); }) ? todos : todos.concat(a);
}
function procSelectedName(names, value) {
  var key = _norm(value);
  return names.find(function (name) { return _norm(name) === key; })
    || names.find(function (name) { return procMismaPersona(name, value); }) || '';
}

// La lista de la izquierda: las que pasan los filtros. q busca sin tildes ni mayúsculas en
// carpeta, radicado, radicados adicionales, dirección, barrio, quejosos, infractores y números de acto.
// `revisar` (2026-12-21): solo los que tienen datos del Excel por revisar.
// Una dirección escrita de otra forma («calle 45 23 10») o una orden sin ceros («2026-9-15»)
// encuentran lo mismo que en Buscar y Nueva visita (2026-12-29).
// Dónde está la carpeta, reunido (2026-12-31): se escribió a mano y «Víctor», «victor» y «Víctor Marín» eran tres
// opciones. Lo que no es del equipo solo se junta si dice lo mismo sin mirar tildes ni mayúsculas: «Archivo central»
// no es «Archivo». `personas` = los nombres cortos del equipo. → Map(lo escrito → cómo se muestra).
var _LUGARES_CARPETA = ['Archivo', 'Apelación', 'No está en el archivo'];
function procLugaresCarpeta(vistas, personas) {
  var veces = new Map(), out = new Map(), porClave = {};
  (vistas || []).forEach(function (v) { if (v.carpetaEn) veces.set(v.carpetaEn, (veces.get(v.carpetaEn) || 0) + 1); });
  var sinCon = function (s) { return _str(s).replace(/^(con|la tiene)\s+/i, ''); };
  _LUGARES_CARPETA.concat(personas || []).forEach(function (n) { porClave[_norm(n)] = n; });
  var escritos = Array.from(veces.keys()).sort(function (a, b) { return veces.get(b) - veces.get(a); });
  var gente = (personas || []).length
    ? _utils.reunirInspectores(escritos.map(sinCon).filter(function (s) { return !porClave[_norm(s)]; }), personas) : new Map();
  escritos.forEach(function (raw) {
    var s = sinCon(raw), k = _norm(s), persona = gente.get(s);
    if (!porClave[k]) porClave[k] = persona && persona !== 'Otros' ? persona : s;
    out.set(raw, porClave[k]);
  });
  return out;
}
// Las opciones del filtro, con cuántas hay: primero los lugares, luego el equipo y al final lo demás.
function procOpcionesCarpeta(vistas, lugares, personas) {
  var n = {}, orden = _LUGARES_CARPETA.concat(personas || []);
  (vistas || []).forEach(function (v) { var l = lugares.get(v.carpetaEn); if (l) n[l] = (n[l] || 0) + 1; });
  var pos = function (x) { var i = orden.indexOf(x); return i < 0 ? orden.length : i; };
  return Object.keys(n).sort(function (a, b) { return pos(a) - pos(b) || a.localeCompare(b, 'es'); })
    .map(function (k) { return { nombre: k, n: n[k] }; });
}

// `lugares` (procLugaresCarpeta) es opcional: sin él, la carpeta se compara como está escrita.
function procFiltrar(vistas, filtros, hoy, lugares) {
  var o = filtros || {}, q = _norm(o.q), tipo = _str(o.tipo), estado = _str(o.estado), sus = _norm(o.sus), carp = _str(o.carpeta);
  // Dirección: la clave de lo escrito, solo si trae letras y números y llega a 4 caracteres.
  var kDir = /[a-z]/.test(q) && /\d/.test(q) ? _utils.claveBusquedaDireccion(o.q) : '';
  if (kDir.length < 4) kDir = '';
  // Orden con año, con o sin ceros ni «OFICIO-» delante; un número suelto no.
  var mOrd = /^(?:OFICIO-?)?(\d{4}-\d{1,3}-\d{1,4})$/i.exec(_str(o.q).replace(/\s+/g, ''));
  var kOrd = mOrd ? _utils.normOrdenAudiencias(mOrd[1]) : '';
  // «Exp. 2315» / «Expediente 2315»: ese expediente exacto, sin ceros a la izquierda, y nada más.
  var expQ = _utils.expedienteExplicito(o.q);
  return (vistas || []).filter(function (v) {
    if (tipo && v.tipo !== tipo) return false;
    if (estado && v.estado !== estado) return false;
    if (o.aviso && !procAvisos(v, hoy).length) return false;
    if (o.audiencia && !procAvisos(v, hoy).some(function (a) { return a.tipo === 'audienciaSinResultado'; })) return false;
    if (o.revisar && !(v.revisar > 0)) return false;
    if (sus && !procMismaPersona(v.sus, o.sus)) return false;
    if (carp && ((lugares && lugares.get(v.carpetaEn)) || v.carpetaEn) !== ((lugares && lugares.get(carp)) || carp)) return false;
    if (q) {
      if (expQ) return _str(v.carpeta).toUpperCase().replace(/^0+/, '') === expQ;
      var h = [v.carpeta, v.numOrden, v.rad].concat(v.radAd || [], v.reits || [], [v.dir, v.barrio, v.quejoso, v.infractor], (v.rec || []).map(function (r) { return r.numero; })).join(' ');
      if (_norm(h).indexOf(q) < 0 && ![v.rad].concat(v.radAd || [], v.reits || []).some(function (r) { return _utils.radicadoContiene(r, o.q); })
        && !(kDir && _claveDirVista(v).indexOf(kDir) >= 0) && !(kOrd && _utils.normOrdenAudiencias(v.numOrden) === kOrd)) return false;
    }
    return true;
  });
}

// El aviso que merece la tarjeta de la lista (2026-12-22): lo que tiene plazo o dinero pendiente. Una
// audiencia sin resultado solo si es reciente y el caso sigue vivo: en lo importado del Excel sale en
// casi todos y no dice nada (el filtro «Audiencia sin resultado» las trae todas).
var DIAS_AUDIENCIA_RECIENTE = 30;
function procAvisoLista(v, alerts, today) {
  var H = procPd(today);
  return (alerts || []).find(function (a) {
    if (a.tipo !== 'audienciaSinResultado') return true;
    var f = procPd(a.fecha);
    return v.estado !== 'Cerrado' && !!f && !!H && (H - f) / 864e5 <= DIAS_AUDIENCIA_RECIENTE;
  }) || null;
}

// Orden de la lista. Con texto: primero el expediente exacto, luego el radicado u orden exactos y después
// lo parcial (buscar «1» ponía el expediente 1 entre miles). Sin texto: el último expediente arriba o,
// con 'plazo', la fecha límite más cercana a hoy — lo recién vencido y lo que está por vencer antes que
// las deudas de hace años.
function _numeroExpediente(v) { var m = /\d+/.exec(_str(v.carpeta)); return m ? +m[0] : -1; }
function procOrdenar(list, opts, today) {
  var o = opts || {}, q = _norm(o.q), H = procPd(today), alerts = o.alerts || new Map();
  function exact(v) {
    if (!q) return 0;
    if (_norm(v.carpeta) === q) return 2;
    return [v.rad, v.numOrden].concat(v.radAd || [], v.reits || []).some(function (x) { return _norm(x) === q; }) ? 1 : 0;
  }
  function distance(v) {
    if (q || o.orden !== 'plazo' || !H) return 0;
    var d = Infinity;
    (alerts.get(v.id) || []).forEach(function (a) {
      var f = a.tipo !== 'audienciaSinResultado' && procPd(a.fecha);
      if (f) d = Math.min(d, Math.abs(f - H));
    });
    return d;
  }
  return (list || []).map(function (v) { return { v: v, e: exact(v), d: distance(v), n: _numeroExpediente(v) }; })
    .sort(function (a, b) { return b.e - a.e || (a.d === b.d ? 0 : a.d - b.d) || b.n - a.n; })
    .map(function (x) { return x.v; });
}

// ── Las etapas de la ficha en un renglón (2026-12-22) ──
// id de la sección · nombre · prefijos de sus claves en el borrador
var procETAPAS = [
  ['agenda', 'Audiencias', ['a']], ['licencia', 'Licencia', ['lic', 'dc_licAp']], ['decision', 'Decisión', ['dec']],
  ['recursos', 'Recursos', ['ape', 'rem', 'seg', 'not2']], ['firmeza', 'Ejecutoria', ['eje', 'ver']],
  ['cobro', 'Multa y cobro', ['dc_pago', 'dc_pagoValor', 'dc_pagoFecha', 'dup', 'notd', 'per', 'coa']],
  ['remisiones', 'Remisiones', ['sscc', 'fis', 'rnmc']], ['otros', 'Otros actos', ['otros']]
];
var _ACTOS_ETAPA = {
  agenda: ['Visita técnica', 'Inspección al lugar', 'Audiencia', 'Citación'],
  licencia: ['Licencia aportada'],
  decision: ['Acta de audiencia', 'Corrección de la decisión'],
  recursos: ['Apelación', 'Remisión al superior', 'Resolución de segunda instancia', 'Notificación de segunda instancia'],
  firmeza: ['Acta de ejecutoria', 'Verificación de cumplimiento'],
  cobro: ['Duplicidad de la multa', 'Notificación de la duplicidad', 'Cobro persuasivo', 'Remisión a cobro coactivo'],
  remisiones: ['Remisión SSCC (demolición)', 'Remisión a Fiscalía', 'Cargue RNMC']
};
var _ACTOS_SIN_ETAPA = ['Radicado', 'Radicado adicional', 'Concesión del término de 60 días', 'Movimiento de carpeta', 'Apertura del proceso'];
// Para leer: lo más nuevo arriba, como en Recorrido (usuario, 2026-12-29: la programada salía de primera y lo
// demás de lo más viejo a lo más nuevo). Mismo día, por hora y lo que no la tiene, debajo; sin fecha, al final.
function procDeNuevoAViejo(recs) {
  return (recs || []).map(function (r, i) {
    var h = procMinutosHora(r.hora); // 0 = medianoche; sin hora va debajo
    return { r: r, i: i, f: procPd(r.fecha), h: h === null ? -1 : h };
  }).sort(function (a, b) {
    if (!a.f || !b.f) return (!a.f && !b.f) ? b.i - a.i : (a.f ? -1 : 1);
    return (b.f - a.f) || (b.h - a.h) || (b.i - a.i);
  }).map(function (x) { return x.r; });
}
function procActosEtapa(v, id) {
  var todos = _ACTOS_SIN_ETAPA.concat.apply(_ACTOS_SIN_ETAPA, Object.keys(_ACTOS_ETAPA).map(function (k) { return _ACTOS_ETAPA[k]; }));
  var rec = v.rec || [];
  // Las visitas hechas salen de la base de visitas, cada una en su fecha (2026-12-29). La inspección
  // programada va aparte (`procInspeccion`).
  if (id === 'agenda') {
    var hechas = procVisitasRecorrido(v.visitas).filter(function (x) { return x.hecha; });
    if (hechas.length) rec = _conVisitasDelCaso(rec, hechas).map(function (r, i) { return { r: r, i: i, f: procPd(r.fecha) }; })
      .sort(function (a, b) { return (a.f && b.f ? a.f - b.f : (a.f ? 0 : 1) - (b.f ? 0 : 1)) || a.i - b.i; }).map(function (x) { return x.r; });
  }
  return rec.filter(function (r) {
    return id === 'otros' ? todos.indexOf(r.tipo) < 0 : (_ACTOS_ETAPA[id] || []).indexOf(r.tipo) >= 0;
  });
}
// ¿El borrador tiene algo escrito en esa etapa? («Sin guardar» en su renglón)
function _etapaConBorrador(b, prefixes) {
  return Object.keys(b || {}).some(function (k) {
    var val = b[k];
    if (Array.isArray(val) ? !val.length : !_str(val)) return false;
    return prefixes.some(function (p) { return p === 'otros' || p.indexOf('dc_') === 0 ? k === p : k.indexOf(p + '_') === 0; });
  });
}
// → [{ id, nombre, punto: 'ambar'|'rojo'|'hecho'|'', texto, alerta, luego, borrador }]
// `alerta` va resaltada antes del texto. `luego` = todavía no aplica y no hay nada que consultar: la
// pantalla junta en un solo renglón las etapas con el mismo motivo.
function procResumenEtapas(v, form, draft, today) {
  var alerts = procSortedAlerts(v, today), H = procPd(today);
  return procETAPAS.map(function (def) {
    var id = def[0], recs = procActosEtapa(v, id), last = recs[recs.length - 1];
    var out = { id: id, nombre: def[1], punto: '', texto: '', alerta: '', luego: '', borrador: _etapaConBorrador(draft, def[2]) };
    var alert = alerts.find(function (a) { return id === 'licencia' ? a.tipo === 'termino60' : a.tipo !== 'termino60' && a.seccion === id; });
    if (alert) { out.punto = alert.c; out.alerta = alert.corto; }
    if (id === 'agenda') {
      var pend = recs.filter(function (r) { return r.tipo === 'Audiencia' && r.pend; });
      var next = recs.find(function (r) { return r.prox; });
      var past = recs.filter(function (r) { return !r.pend && !r.prox; }).pop();
      if (pend.length) { out.punto = 'ambar'; out.alerta = pend.length > 1 ? pend.length + ' audiencias sin resultado' : 'Sin resultado: ' + pend[0].fecha; }
      else { out.alerta = ''; out.punto = past ? 'hecho' : ''; }
      out.texto = next ? 'Próxima: ' + next.fecha + (next.hora ? ' · ' + next.hora : '')
        : pend.length ? '' : past ? [past.fecha, past.tipo, past.resultado || past.detalle].filter(Boolean).join(' · ') : 'Sin audiencias ni visitas';
    } else if (id === 'licencia') {
      var conc = (v.rec || []).find(function (r) { return r.tipo === 'Concesión del término de 60 días'; });
      if (last) { out.punto = 'hecho'; out.alerta = ''; out.texto = ['Aportada', last.fecha, last.detalle].filter(Boolean).join(' · '); }
      else if (!alert && conc && procFechaOk(conc.fecha)) {
        var until = procMasHabiles(procPd(conc.fecha), 60);
        out.texto = 'Término de 60 días ' + (H && _dia(until) < _dia(H) ? 'vencido el ' : 'hasta el ') + procDmy(until);
      } else out.texto = alert ? '' : 'Sin licencia registrada';
    } else if (id === 'decision') {
      var decided = (v.decision || []).length > 0;
      out.punto = decided ? 'hecho' : ''; out.alerta = '';
      out.texto = decided ? [procTextoDec(v), v.fechaDec].filter(Boolean).join(' · ') : 'Sin decisión';
    } else {
      if (last && !alert) out.punto = 'hecho';
      if (last) out.texto = [last.tipo, last.fecha].filter(Boolean).join(' · ');
      var reason = id === 'recursos' ? form.missing : id === 'firmeza' ? (form.missing || form.blocked.eje) : id === 'cobro' ? form.noFine : '';
      if (reason && !last) out.luego = reason === form.missing ? 'Después de la decisión' : reason.replace(/\.$/, '');
      if (!last && !reason) out.texto = { recursos: 'Sin recursos', firmeza: 'Sin acta de ejecutoria', cobro: '', remisiones: 'Sin remisiones', otros: 'Sin otros actos' }[id];
      if (id === 'cobro' && !reason) {
        var paid = (procPAGO_OPS.find(function (o) { return o[0] && o[0] === v.pago; }) || [])[1];
        out.texto = [paid || (v.valorMulta ? 'Multa de ' + v.valorMulta : 'Sin pago registrado'), out.texto].filter(Boolean).join(' · ');
        if (!alert) out.punto = v.pago === 'TOTAL' || last ? 'hecho' : '';
      }
    }
    return out;
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 6) procPlan: lo que se va a guardar y lo que falta para poder guardarlo (copia de plan())
// ─────────────────────────────────────────────────────────────────────────────
// dc_<campo> del borrador → [columna del proceso, campo de la vista]. Solo las columnas que
// el backend guarda (PROC_CAMPOS_EDITABLES): dc_pdf, dc_pagoRef y dc_licAp no tienen columna.
var _CAMPOS_DC = {
  dc_sus: ['SUSTANCIADOR', 'sus'], dc_hechos: ['HECHOS', 'hechos'], dc_num: ['NUMERALES', 'num'],
  dc_dir: ['DIRECCION_OBRA', 'dir'], dc_barrio: ['BARRIO', 'barrio'], dc_comuna: ['COMUNA', 'comuna'],
  dc_estrato: ['ESTRATO', 'estrato'], dc_obs: ['OBSERVACIONES', 'obs'], dc_folios: ['FOLIOS', 'folios'],
  dc_pago: ['PAGO', 'pago'], dc_pagoValor: ['PAGO_VALOR', 'pagoValor'], dc_pagoFecha: ['PAGO_FECHA', 'pagoFecha']
};
// La maqueta los deja editar (líneas 1117–1118), pero el backend no los guarda: se avisa en vez de callar.
var _DC_NO_EDITABLE = { dc_rad: 'El radicado no se cambia desde la ficha.', dc_fechaRad: 'La fecha del radicado no se cambia desde la ficha.' };
// Lo que el backend acepta como tipo de actuación (copia de _PROC_TIPOS_VALIDOS).
var _TIPOS_SIN_NUMERO = [
  'Citación', 'Audiencia', 'Visita técnica', 'Inspección al lugar', 'Radicado adicional',
  'Apelación', 'Remisión al superior', 'Resolución de segunda instancia', 'Notificación',
  'Verificación de cumplimiento', 'Licencia aportada', 'Duplicidad de la multa',
  'Cobro persuasivo', 'Remisión a cobro coactivo', 'Remisión SSCC (demolición)', 'Remisión a Fiscalía',
  'Cargue RNMC', 'Otra'
];
var _TIPOS_SISTEMA = [
  'Radicado', 'Concesión del término de 60 días', 'Corrección de la decisión',
  'Notificación de segunda instancia', 'Notificación de la duplicidad',
  'Apertura del proceso', 'Movimiento de carpeta', 'Remisión', 'Respuesta al quejoso'
];
var procTIPOS_VALIDOS = _TIPOS_SIN_NUMERO.concat(procTIPOS_NUMERADOS, _TIPOS_SISTEMA);
// AAAA-09-NNN, con o sin letra al final (como _procNumeroValido)
var _RE_NUMERO_ACTO = /^(\d{4})-09-(\d{1,6})\s*([A-Za-z]*)$/;


// Estado del proceso después de un acto (estadoTras de la maqueta)
function _estadoTras(estado, tipo) {
  if (tipo === 'Apelación') return 'En apelación';
  if (tipo === 'Resolución de segunda instancia') return 'Abierto';
  if (tipo === 'Acta de ejecutoria' || tipo === 'Auto de archivo' || tipo === 'Caducidad' || tipo === 'Abstención') return 'Cerrado';
  return estado;
}

// ¿Las personas del borrador son las mismas que las guardadas? Campo por campo (no por JSON).
function _apoIgual(a, b) {
  if (!a || !b) return !a && !b;
  return _str(a.id) === _str(b.id) && _str(a.nombre) === _str(b.nombre) && _str(a.doc) === _str(b.doc) &&
         _str(a.tp) === _str(b.tp) && _str(a.tel) === _str(b.tel) && _str(a.correo) === _str(b.correo);
}
function _personaIgual(a, b) {
  a = a || {}; b = b || {};
  return _str(a.id) === _str(b.id) && _str(a.nombre) === _str(b.nombre) && _str(a.doc) === _str(b.doc) &&
         _str(a.tp) === _str(b.tp) && _str(a.tel) === _str(b.tel) && _str(a.dir) === _str(b.dir) &&
         _str(a.correo) === _str(b.correo) && _apoIgual(a.apo, b.apo);
}
function _perIgual(per, v) {
  var q = Array.isArray(per && per.q) ? per.q : [], i = Array.isArray(per && per.i) ? per.i : [];
  var qg = v.quejosos || [], ig = v.infractores || [];
  if (q.length !== qg.length || i.length !== ig.length) return false;
  return q.every(function (x, j) { return _personaIgual(x, qg[j]); }) && i.every(function (x, j) { return _personaIgual(x, ig[j]); });
}

// Lo que tipificó la visita («A4: Sin licencia… | C12: …») como numerales del proceso: 'A-4 · C-12'.
function procNumeralesDeVisita(infraccion) {
  var cods = _utils._infraccionSoloCatalogo(infraccion).split(' | ').map(function (x) {
    var m = /^([A-D])\s*(\d{1,2})\s*:/.exec(x.trim());
    return m ? m[1] + '-' + m[2] : '';
  }).filter(function (c, i, a) { return !!procNOMBRE_NUM[c] && a.indexOf(c) === i; });
  return procOrdenNum(cods).join(' · ');
}

// En qué va el proceso, en una línea, para la ficha de la visita: el estado y la audiencia que viene o, si no
// hay, la última. → 'Abierto · audiencia el 12/11/2026: se realizó'
// Lo mismo en datos sueltos, para la sección «Expediente» de la ficha de la
// visita: estado, decisión si la hay y la audiencia que viene o la última.
function procDatosCaso(v, today) {
  var H = procPd(today), aud = (v.rec || []).filter(function (r) { return r.tipo === 'Audiencia' && procPd(r.fecha); });
  var prox = aud.filter(function (r) { return r.prox; })[0], a = prox || aud[aud.length - 1];
  return {
    estado: v.tipo === 'Proceso' ? _str(v.estado) : '',
    decision: v.decision && v.decision.length ? procTextoDec(v) : '',
    audiencia: a ? { fecha: _str(a.fecha), proxima: !!prox,
      resultado: prox ? '' : _str(a.resultado) || (H && _dia(procPd(a.fecha)) === _dia(H) ? 'Es hoy' : a.vieja ? '' : 'Sin resultado') } : null
  };
}
function procResumenCaso(v, today) {
  var H = procPd(today), aud = (v.rec || []).filter(function (r) { return r.tipo === 'Audiencia' && procPd(r.fecha); });
  var prox = aud.filter(function (r) { return r.prox; })[0], ult = aud.filter(function (r) { return !r.prox; }).pop();
  var a = prox || ult, txt = '';
  if (a) {
    var res = _str(a.resultado);
    txt = 'audiencia el ' + a.fecha + (prox || (a.vieja && !res) ? '' : ': ' + (res ? res.charAt(0).toLowerCase() + res.slice(1) : H && _dia(procPd(a.fecha)) === _dia(H) ? 'hoy' : 'sin resultado'));
  }
  return [v.tipo === 'Proceso' ? v.estado : v.tipo, v.decision && v.decision.length ? 'con decisión' : '', txt].filter(Boolean).join(' · ');
}

// Numerales escritos en el borrador → { codigos: ['A-4','C-12'] ordenados, mal: alguna pieza no se lee }
function _leerNumerales(txt) {
  var piezas = Array.isArray(txt) ? txt.map(function (x) { return _str(x); }).filter(Boolean)
    : String(txt === undefined || txt === null ? '' : txt).split(/[·,;/|\n]+/).map(function (x) { return x.trim(); }).filter(Boolean);
  var codigos = [], mal = false;
  piezas.forEach(function (p) {
    var ns = _numeralesDe(p);
    if (!ns.length) { mal = true; return; }
    ns.forEach(function (n) {
      var c = procCodNum('Literal ' + (n <= 4 ? 'A' : n <= 8 ? 'B' : n <= 12 ? 'C' : 'D'), n);
      if (!procNOMBRE_NUM[c]) mal = true; else if (codigos.indexOf(c) < 0) codigos.push(c);
    });
  });
  return { codigos: procOrdenNum(codigos), mal: mal };
}

// v = vista (procVista), b = borrador del formulario, hoy = Date. → { faltas, nuevas, datos, personas, resumen, hay, dec }
//   faltas: [{ t, k (clave del borrador o null), s (sección), o? ('<índice de otros>:<campo>') }]
//   nuevas: actuaciones nuevas (PROC_CAMPOS_NUEVA + DECISION/editarDecision/numeroPrevio) y
//           actualizaciones de audiencias guardadas ({ID, RESULTADO, PRESIDE, SUSTANCIO, DETALLE})
// No cambia v ni b.
function procPlan(v, b, hoy) {
  v = v || {};
  var form = procFormState(v, b, hoy);
  b = form.fields;
  var H = procPd(hoy), dmyH = procDmy(H);
  var faltas = [], acts = [], updates = [], nuevasRec = [], updFechas = [], datos = {}, personas = null;
  var dec = null, hayActa = false, hayCorr = false, apelEnLote = false, nDatos = 0;
  function fal(t, k, s, o) {
    var f = { t: t, k: k || null, s: s || (k ? _secDeClave(k) : 'datos') };
    if (o) { f.o = o; f.k = 'otros.' + o.replace(':', '.'); }
    faltas.push(f);
  }
  function F(k) { return _str(b[k]); }
  function tiene(k) { return Object.prototype.hasOwnProperty.call(b, k); }
  function push(a) { acts.push(a); nuevasRec.push({ tipo: a.TIPO, fecha: a.FECHA }); }
  // Fecha obligatoria, real y no posterior a hoy → 'dd/mm/aaaa' o null
  function fecha(k, nombre) {
    var s = F(k);
    if (!s) { fal(nombre + ': escribe la fecha.', k); return null; }
    if (!procFechaOk(s)) { fal(nombre + ': escribe la fecha como dd/mm/aaaa.', k); return null; }
    if (H && procPd(s) > H) { fal(nombre + ': la fecha no puede ser posterior a hoy.', k); return null; }
    return s;
  }
  // Un acto con fecha (y documento): si no se llenó nada, no pasa nada; si se llenó algo, la fecha es obligatoria.
  function acto(kf, kd, tipo, nombre, det, extra) {
    if (!F(kf) && !(kd && F(kd))) return;
    if (!F(kf)) { fal(nombre + ': escribe la fecha.', kf); return; }
    var f = fecha(kf, nombre);
    if (!f) return;
    var a = { TIPO: tipo, FECHA: f, DETALLE: det !== undefined ? det : (kd ? F(kd) : '') };
    if (extra) Object.keys(extra).forEach(function (c) { a[c] = extra[c]; });
    push(a);
  }
  // Un dato del caso tal como queda: lo del borrador si viene, si no lo guardado
  function ef(k, campo) { return tiene(k) ? F(k) : _str(v[campo]); }

  // ── Datos del caso: solo lo que cambió y solo lo que el backend guarda ──
  Object.keys(_CAMPOS_DC).forEach(function (k) {
    var c = _CAMPOS_DC[k];
    if (!tiene(k)) return;
    var val = F(k);
    if (c[0] === 'NUMERALES') {
      var ln = _leerNumerales(val);
      val = ln.codigos.join(' · ');
      if (val !== _str(v[c[1]])) {
        if (ln.mal) fal('Numerales: escribe cada uno como A-4, C-12 (del 1 al 24).', k);
        if (v.tipo === 'Proceso' && !ln.codigos.length) fal('Numerales: elige al menos uno.', k);
      }
    }
    if (val === _str(v[c[1]])) return;
    datos[c[0]] = val; nDatos++;
  });
  Object.keys(_DC_NO_EDITABLE).forEach(function (k) {
    if (tiene(k) && F(k) !== _str(v[k === 'dc_rad' ? 'rad' : 'fechaRad'])) fal(_DC_NO_EDITABLE[k], k);
  });

  // ── Quejosos e infractores: la lista completa, solo si cambió ──
  if (b.per && !_perIgual(b.per, v)) {
    var q = Array.isArray(b.per.q) ? b.per.q : [], inf = Array.isArray(b.per.i) ? b.per.i : [];
    personas = [];
    [['Quejoso', q], ['Presunto infractor', inf]].forEach(function (t) {
      t[1].forEach(function (x, j) {
        x = x || {};
        var key = 'pk_' + (t[0] === 'Quejoso' ? 'q' : 'i') + '_' + j + '_';
        if (!_str(x.nombre)) fal(t[0] + (t[1].length > 1 ? ' ' + (j + 1) : '') + ': escribe el nombre o quítalo.', key + 'nombre', 'datos');
        var apo = x.apo;
        if (apo && !_str(apo.nombre)) fal('Apoderado de ' + (_str(x.nombre) || t[0].toLowerCase()) + ': escribe el nombre o quítalo.', key + 'apo_nombre', 'datos');
        var p = { ROL: t[0], NOMBRE: _str(x.nombre), DOCUMENTO: _str(x.doc), TARJETA_PROFESIONAL: _str(x.tp),
          TELEFONO: _str(x.tel), CORREO: _str(x.correo), DIRECCION: _str(x.dir) };
        if (_str(x.id)) p.ID = _str(x.id);
        if (apo && (_str(apo.nombre) || _str(apo.id))) {
          var a = { NOMBRE: _str(apo.nombre), DOCUMENTO: _str(apo.doc), TARJETA_PROFESIONAL: _str(apo.tp), TELEFONO: _str(apo.tel), CORREO: _str(apo.correo) };
          if (_str(apo.id)) a.ID = _str(apo.id);
          p.apoderado = a;
        }
        personas.push(p);
      });
    });
    if (!q.length) fal('Debe quedar al menos un quejoso. Si fue de oficio, escribe «De oficio».', 'pk_q_add', 'datos');
    if (v.tipo === 'Proceso' && !inf.length) fal('Debe quedar al menos un presunto infractor. Si no se conoce, escribe «Sin individualizar».', 'pk_i_add', 'datos');
    nDatos++;
  }

  // ── Decisión: lo marcado (las faltas y el acta van más abajo, como en la maqueta) ──
  var marcadas = form.selected, editando = form.editing;

  // ── Pago (dato del proceso): si se tocó o si cambian la decisión o la multa, como el backend (_procValidarPago) ──
  var pagoRevisado = false;
  function revisarPago() {
    pagoRevisado = true;
    var pago = ef('dc_pago', 'pago'), valorTxt = ef('dc_pagoValor', 'pagoValor'), fechaTxt = ef('dc_pagoFecha', 'pagoFecha');
    var conPago = _enLista(_PAGO_CON_PAGO, pago);
    // La multa contra la que se compara es la que queda (la de la decisión que se está marcando, si hay)
    var multaTxt = marcadas.length ? (marcadas.indexOf('multa') >= 0 ? F('dec_valor') : '') : _str(v.valorMulta);
    var vm = _numeroDe(multaTxt), vp = _numeroDe(valorTxt);
    if (pago && !conPago && pago !== 'NO') fal('Pago: «' + pago + '» no es una opción válida.', 'dc_pago');
    if (conPago) {
      if (!valorTxt) fal('Pago: escribe el valor pagado.', 'dc_pagoValor');
      else if (!vp || /-/.test(valorTxt)) fal('Pago: el valor pagado debe ser un número mayor que cero.', 'dc_pagoValor');
      if (vm && vp && pago === 'TOTAL' && vp < vm) fal('Pago: ' + valorTxt + ' es menos que la multa (' + multaTxt + '). Marca «Pagó una parte».', 'dc_pago');
      if (vm && vp && pago === 'PARCIAL' && vp >= vm) fal('Pago: ' + valorTxt + ' cubre la multa (' + multaTxt + '). Marca «Pagó todo».', 'dc_pago');
    }
    if (fechaTxt || conPago) {
      if (!procFechaOk(fechaTxt)) fal('Pago: escribe una fecha real, como dd/mm/aaaa.', 'dc_pagoFecha');
      else if (H && procPd(fechaTxt) > H) fal('Pago: la fecha no puede ser posterior a hoy.', 'dc_pagoFecha');
    }
  }
  if (['dc_pago', 'dc_pagoValor', 'dc_pagoFecha'].some(tiene)) revisarPago();
  // ── Radicado adicional: el radicado va en RADICADO_DOCUMENTO (y en el detalle, para verlo) ──
  if (F('radAd')) {
    if (!/^\d{11}$/.test(F('radAd'))) fal('Radicado adicional: son 11 dígitos.', 'radAd');
    else push({ TIPO: 'Radicado adicional', FECHA: dmyH, RADICADO_DOCUMENTO: F('radAd'), DETALLE: F('radAd') });
  }

  // ── Resultado de las audiencias guardadas que no lo tienen (claves a_<ID de la actuación>_…) ──
  (v.rec || []).forEach(function (r) {
    if (!(r.tipo === 'Audiencia' && r.pend)) return;
    function k(s) { return 'a_' + r.id + '_' + s; }
    var res = F(k('res'));
    if (!res) return;
    var nF = faltas.length, extras = [], partes = [r.detalle, 'Resultado: ' + res.toLowerCase()], pr = '', su = '';
    if (res === 'Se realizó') {
      pr = F(k('pre')) || _str(v.sus); su = F(k('sus')) || _str(v.sus);
      partes.push(pr === su ? 'preside y sustanció ' + pr : 'preside ' + pr + ' · sustanció ' + su);
      if (_esSi(b[k('repo')])) {
        var rr = F(k('repoRes'));
        if (!rr) fal('Audiencia del ' + r.fecha + ': elige qué se resolvió en la reposición.', k('repoRes'));
        partes.push('reposición: ' + rr.toLowerCase() + (_esSi(b[k('subs')]) ? ' · apeló en subsidio' : ''));
        if (_esSi(b[k('subs')])) {
          if (_tiene(v, 'Apelación') || apelEnLote) fal('Apelación: ya hay una apelación en este proceso.', k('subs'));
          else extras.push({ TIPO: 'Apelación', FECHA: r.fecha, DETALLE: 'En subsidio, en la audiencia' });
        }
      }
      if (_esSi(b[k('conc')])) {
        extras.push({ TIPO: 'Concesión del término de 60 días', FECHA: r.fecha, DETALLE: 'Para solicitar el reconocimiento (art. 135, par. 2)' });
      }
    }
    // Motivo opcional de una audiencia reprogramada o cancelada (2026-12-21).
    if ((res === 'Reprogramada' || res === 'Cancelada') && F(k('mot'))) partes.push('motivo: ' + F(k('mot')));
    // Con una falta en esta audiencia no se anota nada de ella (iría incompleto)
    if (faltas.length > nF) return;
    if (extras.some(function (a) { return a.TIPO === 'Apelación'; })) apelEnLote = true;
    // Una cita de AUDIENCIAS (id «cupo:…») aún no es actuación: el resultado la crea.
    if (r.deAgenda) push({ TIPO: 'Audiencia', FECHA: r.fecha, HORA: r.hora, ID_CUPO: r.idCupo || '', RESULTADO: res, PRESIDE: pr, SUSTANCIO: su, DETALLE: partes.filter(Boolean).join(' · ') });
    extras.forEach(push);
    if (!r.deAgenda) updates.push({ ID: r.id, RESULTADO: res, PRESIDE: pr, SUSTANCIO: su, DETALLE: partes.filter(Boolean).join(' · ') });
    if (!r.deAgenda) updFechas.push(r.fecha.slice(0, 5));
  });

  // ── Decisión final: lo marcado contra los numerales (el backend lo repite: _procValidarDecision).
  //    Con una falta en lo marcado o en la fecha no se arma el acta ni la corrección. ──
  var nFDec = faltas.length;
  form.invalid.forEach(function (key) {
    fal('Decisión final: «' + procDEC[key] + '» no está prevista para los numerales de este proceso (art. 135, par. 7).', editando ? 'dec_' + key : 'dc_num');
  });
  if (editando && !marcadas.length && F('dec_fecha') && !form.invalid.length && !_esSi(b.dec_edit)) fal('Decisión final: marca al menos una.', null, 'decision');
  if (editando && marcadas.length) {
    var mot = F('dec_mot'), valor = F('dec_valor');
    var sola = marcadas.filter(function (x) { return procSOLAS.indexOf(x) >= 0; });
    if (sola.length && marcadas.length > 1) fal('Decisión final: «' + procDEC[sola[0]] + '» no se combina con otra decisión.', 'dec_' + sola[0]);
    if (marcadas.indexOf('abstiene') >= 0) {
      if (!mot) fal('Decisión final: elige el motivo por el que se abstiene.', 'dec_mot');
      else if (procMOTIVOS_ABSTENCION.indexOf(mot) < 0) fal('Decisión final: «' + mot + '» no es un motivo válido para abstenerse.', 'dec_mot');
      else if (mot === 'Otro' && !F('dec_otro')) fal('Decisión final: escribe el motivo.', 'dec_otro');
    }
    if (marcadas.indexOf('multa') >= 0 && !_numeroDe(valor)) fal('Decisión final: escribe el valor de la multa.', 'dec_valor');
    dec = { keys: marcadas, motivo: marcadas.indexOf('abstiene') >= 0 ? mot : '', otro: F('dec_otro'), valor: marcadas.indexOf('multa') >= 0 ? valor : '' };
    // El acta donde consta la decisión: si el proceso no la tiene, se crea con la fecha elegida
    if (!v.actaDecision) {
      var f = fecha('dec_fecha', 'Decisión final'), fD = procPd(f);
      if (fD) (v.rec || []).forEach(function (r) {
        if (r.tipo !== 'Audiencia') return;
        var fr = procPd(r.fecha);
        if (!fr || _dia(fr) > _dia(fD)) return;
        var res = r.pend ? F('a_' + r.id + '_res') : r.resultado;
        if (r.vieja) return;
        if (!res) fal('Anota primero cómo terminó la audiencia del ' + r.fecha + '.', 'a_' + r.id + '_res');
        else if (res !== 'Se realizó' && _dia(fr) === _dia(fD)) fal('La audiencia del ' + r.fecha + ' no se realizó: la decisión no puede constar en su acta.', 'dec_fecha');
      });
      if (f && faltas.length === nFDec) {
        var acta = { TIPO: 'Acta de audiencia', FECHA: f, DETALLE: 'Decisión: ' + marcadas.map(function (x) { return procDEC[x].toLowerCase(); }).join(' y '), DECISION: marcadas };
        if (_esSi(b.dec_edit)) acta.editarDecision = true;
        push(acta); hayActa = true;
      }
      if (!hayActa) dec = null;   // sin acta no queda dónde conste
    }
    // Corregir una decisión ya guardada: queda el porqué
    if ((v.decision || []).length && _esSi(b.dec_edit)) {
      if (!F('dec_corr')) fal('Decisión final: escribe por qué se corrige.', 'dec_corr');
      else if (dec) {
        hayCorr = true;
        push({ TIPO: 'Corrección de la decisión', FECHA: dmyH, editarDecision: true,
          DETALLE: 'Antes: ' + procTextoDec(v) + (v.valorMulta ? ' · multa ' + v.valorMulta : '') + '. Ahora: ' +
                   marcadas.map(function (x) { return procDEC[x]; }).join(' + ') + (dec.valor ? ' · multa ' + dec.valor : '') + '. Motivo: ' + F('dec_corr') });
      }
    }
    // La decisión y lo que la acompaña son datos del proceso (solo si cambiaron)
    if (dec) {
      var decTxt = _decisionTexto(marcadas), decAntes = (v.decision || []).map(function (x) { return procDEC[x] || x; }).join(' / ');
      if (decTxt !== decAntes) datos.DECISION = decTxt;
      if (dec.motivo !== _str(v.motivo)) datos.MOTIVO_ABSTENCION = dec.motivo;
      if ((dec.motivo === 'Otro' ? dec.otro : '') !== _str(v.motivoOtro)) datos.MOTIVO_ABSTENCION_OTRO = dec.motivo === 'Otro' ? dec.otro : '';
      if (dec.valor !== _str(v.valorMulta)) datos.VALOR_MULTA = dec.valor;
    }
  } else if (_esSi(b.dec_edit)) {
    fal('Decisión final: marca al menos una.', null, 'decision');
  }
  // Una decisión o una multa nueva vuelven a revisar el pago ya anotado (el backend también).
  if (!form.noFine && !pagoRevisado && (datos.DECISION !== undefined || datos.VALOR_MULTA !== undefined)) revisarPago();

  // ── Recursos ──
  if (F('ape_fecha')) {
    if (_tiene(v, 'Apelación') || apelEnLote) fal('Apelación: ya hay una apelación en este proceso.', 'ape_fecha');
    else { var fA = fecha('ape_fecha', 'Apelación'); if (fA) { apelEnLote = true; push({ TIPO: 'Apelación', FECHA: fA, DETALLE: 'Interpuesta' }); } }
  }

  // ── Licencia aportada ──
  // Solo cuenta si se abrió el registro de la licencia.
  var licSi = !form.blocked.lic;
  if (licSi && !F('lic_n') && !F('lic_fecha') && !F('lic_cur')) fal('Licencia: escribe el número y la fecha de la licencia.', 'lic_n');
  if (licSi && (F('lic_n') || F('lic_fecha') || F('lic_cur'))) {
    if (!F('lic_n')) fal('Licencia: escribe el número.', 'lic_n');
    else if (!F('lic_fecha')) fal('Licencia: escribe la fecha de la licencia.', 'lic_fecha');
    else acto('lic_fecha', null, 'Licencia aportada', 'Licencia', 'N° ' + F('lic_n') + (F('lic_cur') ? ' · ' + F('lic_cur') : ''));
  }
  acto('rem_fecha', 'rem_doc', 'Remisión al superior', 'Envío al superior');
  if (F('seg_fecha') || F('seg_doc') || F('seg_res')) {
    if (!F('seg_res')) fal('Segunda instancia: elige el resultado.', 'seg_res');
    else if (!F('seg_fecha')) fal('Segunda instancia: escribe la fecha.', 'seg_fecha');
    else acto('seg_fecha', 'seg_doc', 'Resolución de segunda instancia', 'Segunda instancia',
      (F('seg_doc') ? 'Resolución ' + F('seg_doc') + ' · ' : '') + F('seg_res'), { RESULTADO: F('seg_res') });
  }
  // Se notifica lo ya resuelto (el mismo día sí); el backend lo repite en _procValidarActuaciones.
  var resueltas = (v.rec || []).filter(function (r) { return r.tipo === 'Resolución de segunda instancia'; })
    .map(function (r) { return r.fecha; }).concat(F('seg_fecha')).filter(procPd)
    .sort(function (x, y) { return _dia(procPd(x)) - _dia(procPd(y)); });
  if (resueltas.length && procPd(F('not2_fecha')) && _dia(procPd(F('not2_fecha'))) < _dia(procPd(resueltas[0]))) {
    fal('Notificación de segunda instancia: no puede ser anterior a la resolución (' + resueltas[0] + ').', 'not2_fecha');
  } else acto('not2_fecha', null, 'Notificación de segunda instancia', 'Notificación de segunda instancia', '');
  acto('notd_fecha', null, 'Notificación de la duplicidad', 'Notificación de la duplicidad', '');
  acto('sscc_fecha', 'sscc_doc', 'Remisión SSCC (demolición)', 'Remisión SSCC');
  acto('fis_fecha', 'fis_doc', 'Remisión a Fiscalía', 'Remisión a Fiscalía');
  acto('rnmc_fecha', 'rnmc_doc', 'Cargue RNMC', 'Cargue RNMC');

  // ── Ejecutoria y cumplimiento ──
  // Se usan las medidas que dejó disponibles el formulario.
  if (F('eje_fecha') && (!editando || dec)) { var fE = fecha('eje_fecha', 'Acta de ejecutoria'); if (fE) push({ TIPO: 'Acta de ejecutoria', FECHA: fE, DETALLE: '' }); }
  var porCumplir = form.compliance;
  if (F('ver_fecha') || F('ver_res') || (F('ver_med') && F('ver_med') !== porCumplir[0])) {
    var fV = fecha('ver_fecha', 'Verificación de cumplimiento');
    if (!F('ver_res')) fal('Verificación de cumplimiento: elige el resultado.', 'ver_res');
    else if (fV) {
      var med = F('ver_med') || porCumplir[0];
      push({ TIPO: 'Verificación de cumplimiento', FECHA: fV, RESULTADO: F('ver_res'), DETALLE: (procDEC[med] || med) + ' · ' + F('ver_res') });
    }
  }

  // ── Cobro: duplicidad (lleva el número de orden del proceso), persuasivo, coactivo ──
  if (F('dup_fecha') && !F('dup_valor')) fal('Duplicidad: escribe el valor.', 'dup_valor');
  if (F('dup_valor')) {
    var ejs = (v.rec || []).filter(function (r) { return r.tipo === 'Acta de ejecutoria'; });
    var ej = ejs.length ? ejs[ejs.length - 1] : acts.filter(function (a) { return a.TIPO === 'Acta de ejecutoria'; })[0];
    if (!ej) fal('Duplicidad: falta el acta de ejecutoria.', 'dup_valor');
    var fd = F('dup_fecha') ? fecha('dup_fecha', 'Duplicidad de la multa') : (ej ? (ej.fecha || ej.FECHA || '') : null);
    if (ej && !fd && !F('dup_fecha')) fal('Duplicidad de la multa: escribe la fecha.', 'dup_fecha');
    var motivo = procMotivoNoDuplicidad({ rec: (v.rec || []).concat(nuevasRec) }, hoy);
    if (motivo) fal('Duplicidad: ' + motivo, 'dup_valor');
    if (ej && fd && !motivo) push({ TIPO: 'Duplicidad de la multa', FECHA: fd, DETALLE: F('dup_valor') });
  }
  acto('per_fecha', 'per_doc', 'Cobro persuasivo', 'Cobro persuasivo');
  acto('coa_fecha', 'coa_doc', 'Remisión a cobro coactivo', 'Remisión a cobro coactivo');

  // ── Otros actos: [{tipo, fecha, num, det, …}] ──
  var conNumero = function (lista) { return !!v.numOrden || lista.some(function (x) { return !!_str(x.numero || x.NUMERO_ACTO) || !!x.numeroPrevio; }); };
  (Array.isArray(b.otros) ? b.otros : []).forEach(function (o, oi) {
    o = o || {};
    var tipo = _str(o.tipo), s = _str(o.fecha), det = _str(o.det), num = _str(o.num), oF = oi + ':fecha';
    if (!tipo && !s && !det && !num) return;   // fila sin llenar
    if (!tipo) { fal('Elige el tipo de actuación.', null, 'otros', oi + ':tipo'); return; }
    if (!_enLista(procTIPOS_VALIDOS, tipo)) { fal('«' + tipo + '» no es un tipo de actuación válido.', null, 'otros', oi + ':tipo'); return; }
    if (!s) { fal(tipo + ': escribe la fecha.', null, 'otros', oF); return; }
    if (!procFechaOk(s)) { fal(tipo + ': escribe la fecha como dd/mm/aaaa.', null, 'otros', oF); return; }
    if (H && procPd(s) > H) { fal(tipo + ': la fecha no puede ser posterior a hoy.', null, 'otros', oF); return; }
    if (tipo === 'Otra' && !det) { fal('Otra: escribe en el detalle qué acto es.', null, 'otros', oi + ':det'); return; }
    if (_str(o.fl) && !procFechaOk(_str(o.fl))) { fal('Licencia aportada: la fecha de la licencia va como dd/mm/aaaa.', null, 'otros', oi + ':fl'); return; }
    var ex = (procCAMPOS_OTRO[tipo] || []).map(function (c) { var val = _str(o[c[0]]); return val ? c[1] + ': ' + val : ''; }).filter(Boolean);
    var a = { TIPO: tipo, FECHA: s, DETALLE: ex.concat(det ? [det] : []).join(' · ') };
    if (tipo === 'Licencia aportada' && !a.DETALLE) { fal('Licencia aportada: escribe el número de la licencia.', null, 'otros', oi + ':n'); return; }
    if ((tipo === 'Verificación de cumplimiento' || tipo === 'Resolución de segunda instancia') && !_str(o.res)) {
      fal((tipo === 'Resolución de segunda instancia' ? 'Segunda instancia' : tipo) + ': elige el resultado.', null, 'otros', oi + ':res'); return;
    }
    if (_str(o.res)) a.RESULTADO = _str(o.res);
    if (tipo === 'Pérdida de fuerza ejecutoria' && !conNumero(v.rec || []) && !conNumero(acts)) { fal('Pérdida de fuerza ejecutoria: no hay actos con números.', null, 'otros', oi + ':tipo'); return; }
    if (num) {
      if (!_RE_NUMERO_ACTO.test(num)) { fal(tipo + ': el número «' + num + '» no tiene la forma AAAA-09-NNN.', null, 'otros', oi + ':num'); return; }
      a.NUMERO_ACTO = num; a.numeroPrevio = true;
    }
    push(a);
  });

  // ── Estado del proceso: lo que dejan los actos (estadoTras) y las decisiones que van solas ──
  var estado = _str(v.estado);
  acts.forEach(function (a) { estado = _estadoTras(estado, a.TIPO); });
  if (dec && dec.keys.some(function (x) { return procSOLAS.indexOf(x) >= 0; })) estado = 'Cerrado';
  if (v.tipo === 'Proceso' && estado !== _str(v.estado)) datos.ESTADO = estado;

  // ── Resumen del pie («Se guarda: …») ──
  var min = function (x) { return x.charAt(0).toLowerCase() + x.slice(1); };
  var resumen = updFechas.map(function (f) { return 'resultado de la audiencia del ' + f; });
  acts.forEach(function (a) {
    resumen.push(min(a.TIPO === 'Remisión al superior' ? 'Envío de la apelación al superior' : a.TIPO));
  });
  if (dec && !hayActa && !hayCorr) resumen.push('corrección de la decisión');
  if (nDatos) resumen.push(nDatos + ' ' + (nDatos === 1 ? 'dato del caso' : 'datos del caso'));
  // Hay algo que guardar cuando el usuario llenó algo, aunque tenga faltas (se avisan antes de guardar)
  var hay = !!acts.length || !!updates.length || !!dec || nDatos > 0 || !!faltas.length;
  return { form: form, faltas: faltas, nuevas: acts.concat(updates), datos: datos, personas: personas, resumen: resumen, hay: hay, dec: dec };
}

// ─────────────────────────────────────────────────────────────────────────────
// 7) Exportación: <script> en el navegador, require() en Node (como utils.js)
// ─────────────────────────────────────────────────────────────────────────────
// ── Buscar el caso al que se le programa una audiencia (2026-12-23, pedido del usuario) ──
// Un proceso como caso de «Pedir cita»: lo que se manda (radicado, orden, dirección) y lo que ayuda a
// reconocerlo (expediente, presunto infractor, última audiencia).
// La inspección al lugar del caso para su ficha (2026-12-28): la agendada; la audiencia ya hecha desde la que
// se programa, y la visita de la que sale. `v.visitas` ya es solo de su dirección.
// La audiencia de hoy, o una sin resultado, sirve: se programa en la misma audiencia. Una cancelada, no.
// `fila` prefiere la de su placa: una visita sin dirección podría ser de otro predio del radicado.
// → { programada: { fecha, hora, inspector, fila }|null, audiencia: renglón|null, fila: la última visita|null, delCaso: [visitas de ese radicado] }
function procInspeccion(v, hoy) {
  var filas = (v && v.visitas) || [], H = procPd(hoy), programada = null;
  filas.forEach(function (f) {
    var m = programada ? {} : _utils.inspeccionesProgramadasCaso([f]), k = Object.keys(m)[0];
    if (k) programada = Object.assign({}, m[k], { fila: f });
  });
  var hechas = ((v && v.rec) || []).filter(function (r) {
    var d = r.tipo === 'Audiencia' && procPd(r.fecha), res = _resultadoAudiencia(r);
    if (res && !/^se realiz/i.test(res)) return false;
    return !!d && !!H && d <= H;
  }).sort(function (a, b) { return procPd(a.fecha) - procPd(b.fecha); });
  var placa = _placa(v && v.dir), suyas = filas.filter(function (f) { return placa && _placa(_dirVisita(f)) === placa; });
  var fila = (suyas.length ? suyas : filas).slice().sort(function (a, b) { return b._idx - a._idx; })[0] || null;
  return { programada: programada, audiencia: hechas[hechas.length - 1] || null, fila: fila,
    delCaso: fila ? filas.filter(function (f) { return f === fila || (_utils.claveRadicado(f.RADICADO) && _utils.claveRadicado(f.RADICADO) === _utils.claveRadicado(fila.RADICADO)); }) : [] };
}
function procCasoDeVista(v) {
  var aud = (v.rec || []).filter(function (r) { return r.tipo === 'Audiencia' && procPd(r.fecha); });
  var pasadas = aud.filter(function (r) { return !r.prox; });
  return { idProceso: v.id, expediente: v.carpeta || '', radicado: _utils.esRadicadoDeCaso(v.rad) ? v.rad : '',
    ordenPolicia: _utils.normOrdenAudiencias(v.numOrden) ? v.numOrden : '', direccion: _utils.direccionVisible(v.dir) || '',
    barrio: v.barrio || '', persona: v.infractor === '—' ? '' : _utils.nombrePropio(v.infractor), sustanciador: v.sus || '',
    ultima: pasadas[pasadas.length - 1] || null, proxima: aud.filter(function (r) { return r.prox; })[0] || null };
}
var _dirBuscada = typeof WeakMap === 'function' ? new WeakMap() : null;
function _claveDirVista(v) {
  var k = _dirBuscada && _dirBuscada.get(v);
  if (k === undefined || k === null) { k = v.dir ? _utils.claveBusquedaDireccion(v.dir) : ''; if (_dirBuscada) _dirBuscada.set(v, k); }
  return k;
}
// Lo escrito (expediente, radicado, N° de orden, dirección o nombre) → casos, primero los exactos.
// `exacto`: 'caso' = ese radicado u orden completos; 'exp' = ese expediente. Una visita cuyo caso ya tiene
// proceso sale como el proceso. Los nombres solo se buscan en Procesos.
function procBuscarCasosCita(filas, vistas, texto) {
  var q = _str(texto).trim();
  if (q.length < 2) return [];
  var procs = (vistas || []).filter(function (v) { return v.tipo === 'Proceso'; });
  var qRad = _utils.claveRadicado(q), qOrd = _utils.normOrdenAudiencias(q.replace(/^oficio-?/i, ''));
  var exp = /^(?:EXP(?:EDIENTE)?\.?)?0*(\d{1,6}[A-Z]?)$/.exec(q.toUpperCase().replace(/\s+/g, ''));
  var num = /^[\d\s-]+$/.test(q), dir = !num && /\d/.test(q) && !exp ? _utils.claveBusquedaDireccion(q) : '';
  var palabras = !/\d/.test(q) && q.length >= 3 ? _norm(q).split(' ') : [];
  function radsDe(v) { return [v.rad].concat(v.radAd || [], v.reits || []).filter(Boolean).map(_utils.claveRadicado); }
  function calza(v) {
    if (exp && _str(v.carpeta).toUpperCase().replace(/^0+/, '') === exp[1]) return 'exp';
    var rads = radsDe(v);
    if (qRad.length >= 8 && rads.indexOf(qRad) >= 0) return 'caso';
    if (qOrd && _utils.normOrdenAudiencias(v.numOrden) === qOrd) return 'caso';
    if (num && qRad.length >= 5 && rads.some(function (r) { return _utils.radicadoContiene(r, q); })) return 'parte';
    if (dir.length >= 4 && _claveDirVista(v).indexOf(dir) >= 0) return 'parte';
    if (palabras.length) {
      var n = _norm(v.infractor + ' ' + v.quejoso);
      if (palabras.every(function (p) { return n.indexOf(p) >= 0; })) return 'parte';
    }
    return '';
  }
  var out = [], usados = new Set();
  function meterProceso(v, c) {
    if (usados.has(v.id)) return;
    usados.add(v.id);
    out.push(Object.assign(procCasoDeVista(v), { exacto: c === 'parte' ? '' : c }));
  }
  procs.forEach(function (v) { var c = calza(v); if (c) meterProceso(v, c); });
  // Las visitas: lo mismo que encuentra «Nueva visita», más un pedazo del radicado; una por dirección.
  var visitas = [];
  _utils.buscarCasos(filas, q).casos.forEach(function (c) { c.visitas.forEach(function (f) { visitas.push(_utils.casoDeVisitaAudiencias(f)); }); });
  if (num && qRad.length >= 5) visitas = visitas.concat(_utils.sugerirCasosAudiencias(filas, q, 40));
  var vistos = [];
  visitas.forEach(function (c) {
    var rad = _utils.claveRadicado(c.radicado), ord = _utils.normOrdenAudiencias(c.ordenPolicia);
    if (!_utils.esRadicadoDeCaso(c.radicado) && !ord) return;
    if (vistos.some(function (x) { return x.rad === rad && !_utils.otroLugar(x.c.direccion, c.direccion); })) return;
    vistos.push({ rad: rad, c: c });
    var ex = (qRad.length >= 8 && rad === qRad) || (qOrd && ord === qOrd) ? 'caso'
      : exp && _str(c.expediente).toUpperCase().replace(/^0+/, '') === exp[1] ? 'exp' : 'parte';
    var suyo = procs.filter(function (v) {
      if (ord && _utils.normOrdenAudiencias(v.numOrden) === ord) return true;
      return !_utils.otroLugar(v.dir, c.direccion) && ((rad && radsDe(v).indexOf(rad) >= 0) || (c.expediente && _str(v.carpeta) === _str(c.expediente)));
    });
    if (suyo.length) suyo.forEach(function (v) { meterProceso(v, ex); });
    else out.push(Object.assign({}, c, { radicado: _utils.esRadicadoDeCaso(c.radicado) ? c.radicado : '', exacto: ex === 'parte' ? '' : ex }));
  });
  var peso = { exp: 2, caso: 2, '': 0 };
  return out.map(function (c, i) { return { c: c, i: i, n: _numeroExpediente({ carpeta: c.expediente }) }; })
    .sort(function (a, b) { return peso[b.c.exacto] - peso[a.c.exacto] || b.n - a.n || a.i - b.i; }).map(function (x) { return x.c; });
}
// El caso de lo escrito sin tocar un resultado: ese radicado u orden completos. → { caso, varios }. Un radicado
// bien escrito que no está en la base también vale (la visita puede registrarse después); lo demás, no.
function procCasoEscrito(resultados, texto) {
  var q = _str(texto).trim();
  var ex = (resultados || []).filter(function (c) { return c.exacto === 'caso'; });
  if (ex.length) return ex.length > 1 ? { caso: null, varios: true } : { caso: ex[0], varios: false };
  if (_utils.normOrdenAudiencias(q)) return { caso: { radicado: '', ordenPolicia: q }, varios: false };
  if (_RE_RADICADO_ABRIR.test(_utils.claveRadicado(q))) return { caso: { radicado: _utils.claveRadicado(q), ordenPolicia: '' }, varios: false };
  return { caso: null, varios: false };
}

var _procFront = {
  procCasoDeVista, procInspeccion, procBuscarCasosCita, procCasoEscrito,
  procCitaDeRenglon, procHearingRows,
  procOrderPreview: procOrderPreview, procExistingCase: procExistingCase, procVisibleCase: procVisibleCase, procSortedAlerts: procSortedAlerts,
  procRecorrido: procRecorrido, procVisitasRecorrido: procVisitasRecorrido, procCasosVisitas: procCasosVisitas, procRelacion: procRelacion,
  procLugares: procLugares, procVisitasDelLugar: procVisitasDelLugar,
  procNumeralesDeVisita: procNumeralesDeVisita, procResumenCaso: procResumenCaso, procDatosCaso: procDatosCaso,
  procNumeroParaAbrir: procNumeroParaAbrir, procDatosDeCita: procDatosDeCita, procTIPOS_SUSPENSION: procTIPOS_SUSPENSION,
  procFijarSustanciadores: procFijarSustanciadores, PROC_SUSTANCIADORES: PROC_SUSTANCIADORES, PROC_SUSTANCIADORES_EVENTUALES: PROC_SUSTANCIADORES_EVENTUALES, procOpcionesSustanciador: procOpcionesSustanciador,
  procSupervisorNames: procSupervisorNames, procSelectedName: procSelectedName, procNombreCorto: procNombreCorto, procMismaPersona: procMismaPersona,
  // constantes
  procNUMERALES: procNUMERALES, procNOMBRE_NUM: procNOMBRE_NUM, procMEDIDAS: procMEDIDAS, procSOLAS: procSOLAS, procDEC: procDEC,
  procPAGO_OPS: procPAGO_OPS, procMOTIVOS_ABSTENCION: procMOTIVOS_ABSTENCION, procCAMPOS_OTRO: procCAMPOS_OTRO,
  procTIPOS_NUMERADOS: procTIPOS_NUMERADOS, procTIPOS_SUELTO: procTIPOS_SUELTO, procTIPOS_VALIDOS: procTIPOS_VALIDOS, procSECCIONES: procSECCIONES,
  procRESULTADOS_AUDIENCIA: procRESULTADOS_AUDIENCIA, procDEPENDENCIAS: procDEPENDENCIAS, procDESTINOS_CARPETA_FIJOS: procDESTINOS_CARPETA_FIJOS,
  // numerales
  procCodNum: procCodNum, procListaNum: procListaNum, procOrdenNum: procOrdenNum,
  // fechas
  procFechaOk: procFechaOk, procPd: procPd, procDmy: procDmy, procEsHabil: procEsHabil, procMasHabiles: procMasHabiles,
  procHabilesEntre: procHabilesEntre, procCorta: procCorta,
  // vista y caso
  procVista: procVista, procViews: procViews, procAudienciaVieja: procAudienciaVieja,
  procMatchesSupervisor: procMatchesSupervisor, procIndiceCitas: procIndiceCitas, procExpedienteDelCaso: procExpedienteDelCaso, procSustanciadoresAudiencias: procSustanciadoresAudiencias, procSupervisorWeek: procSupervisorWeek,
  procTitulo: procTitulo, procTextoDec: procTextoDec, procDondeCarpeta: procDondeCarpeta, procNumerales: procNumerales,
  procAudienciasDecision: procAudienciasDecision, procAudienciaDecidio: procAudienciaDecidio, procRazonDecision: procRazonDecision,
  procMedidasProceso: procMedidasProceso, procApelacionPendiente: procApelacionPendiente, procMotivoNoDuplicidad: procMotivoNoDuplicidad,
  procOtrosQueAplican: procOtrosQueAplican, procAvisos: procAvisos, procMinutosHora: procMinutosHora, procPendientes: procPendientes, procFiltrar: procFiltrar, procLugaresCarpeta: procLugaresCarpeta, procOpcionesCarpeta: procOpcionesCarpeta,
  procAvisoLista: procAvisoLista, procOrdenar: procOrdenar, procETAPAS: procETAPAS, procActosEtapa: procActosEtapa, procDeNuevoAViejo: procDeNuevoAViejo, procResumenEtapas: procResumenEtapas,
  procEtiquetaCampo: procEtiquetaCampo, procPendientesVista: procPendientesVista,
  avisosSustanciador: avisosSustanciador,
  // plan
  procFormState: procFormState, procPlan: procPlan
};
if (typeof window !== 'undefined') {
  Object.assign(window, _procFront);
  // La última lista de Equipo, para no arrancar con la fija.
  try { procFijarSustanciadores(JSON.parse(localStorage.getItem('cu_inspectores_v1'))); } catch (e) { /* sin copia local */ }
}
// Solo para las pruebas: mover el día desde el que se pide el resultado.
else if (typeof module !== 'undefined' && module.exports) module.exports = Object.assign(_procFront, { _fijarResultadoDesde: function (d) { _resultadoDesde = d; } });
})();
