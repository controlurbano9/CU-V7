// ═══════════════════════════════════════════════════════════════
// utils.js — Utilidades compartidas: fechas, días hábiles, festivos CO
// Cargado antes de cualquier JSX.
// ═══════════════════════════════════════════════════════════════

// ── Formatear cualquier fecha a DD/MM/AAAA ────────────────────
// Acepta: ISO (2025-06-15T05:00:00.000Z), YYYY-MM-DD, DD/MM/YYYY,
//         DD/MM/YYYY · hora, Date objects, vacío/null.
// Lo que la app está haciendo cuando ya no se ve donde se tocó (la hoja se cerró, la fila quedó lejos).
// Lo pinta AvisoComprobando (app.jsx). Puede haber varios a la vez y terminar en otro orden: se ve el último
// que siga en curso. `poner` devuelve la función que lo quita; va en un finally, y antes de mostrar un error.
function crearAvisosHaciendo() {
  var lista = [], subs = [];
  function avisar() { subs.slice().forEach(function (f) { f(); }); }
  return {
    poner: function (texto) {
      var a = { texto: texto };
      lista.push(a); avisar();
      return function () { var i = lista.indexOf(a); if (i >= 0) { lista.splice(i, 1); avisar(); } };
    },
    actual: function () { return lista.length ? lista[lista.length - 1].texto : ''; },
    suscribir: function (f) { subs.push(f); return function () { subs = subs.filter(function (x) { return x !== f; }); }; }
  };
}
var avisosHaciendo = crearAvisosHaciendo();

function formatearFecha(valor) {
  if (!valor) return '';
  if (valor instanceof Date) {
    if (isNaN(valor.getTime())) return '';
    return _padFecha(valor.getDate(), valor.getMonth() + 1, valor.getFullYear());
  }
  var s = String(valor).trim();
  if (!s) return '';
  // Quitar parte de hora si viene con separador " · "
  s = s.split(' · ')[0].trim();
  // Formato DD/MM/YYYY (ya correcto, solo validar)
  var m1 = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (m1) return _padFecha(+m1[1], +m1[2], +m1[3]);
  // Formato YYYY-MM-DD o ISO completo
  var m2 = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m2) return _padFecha(+m2[3], +m2[2], +m2[1]);
  // Intentar con Date nativo
  var d = new Date(s);
  if (!isNaN(d.getTime())) return _padFecha(d.getDate(), d.getMonth() + 1, d.getFullYear());
  return s; // devolver tal cual si no se pudo parsear
}

// Fecha + hora local (America/Bogota) para timestamps del backend, que
// llegan como ISO. Devuelve "DD/MM/YYYY HH:mm" o '' si no es parseable.
// También acepta el texto de LOG_AUDITORIA («dd/MM/yyyy HH:mm» o
// «d/M/yyyy, h:mm a. m.»): con new Date(texto), «03/10/2026 08:52» salía 10
// de marzo y con día > 12 se perdía la hora.
function formatearFechaHora(valor) {
  if (!valor) return '';
  var d = parsearFechaHora(valor);
  if (!d) return formatearFecha(valor);
  var f = new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d).reduce(function(a, p) { a[p.type] = p.value; return a; }, {});
  return f.day + '/' + f.month + '/' + f.year + ' ' + f.hour + ':' + f.minute;
}

// "ALEJANDRO HERNANDEZ MUÑOZ" → "Alejandro Hernandez" (los nombres de
// USUARIOS vienen en mayúsculas sin tildes).
function titleCaseNombre(nombre) {
  return String(nombre || '').trim().split(/\s+/).slice(0, 2)
    .map(function(t) { return t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : ''; })
    .join(' ');
}

// ── PIN temporal: mensaje para compartir (2026-11-26) ──
// Enlace oficial de la app, el que usa el equipo, sea cual sea la copia desde
// la que el admin genera el PIN. Sin nada agregado (decisión del usuario): la
// persona elige su nombre en la lista. El PIN va solo en el texto del mensaje,
// que el admin envía desde su WhatsApp o su correo.
var URL_APP_OFICIAL = 'https://controlurbano9.github.io/CU-V7/';

// Texto que el admin le envía a quien recibe un PIN temporal. `vence` llega
// como 'dd/MM/yyyy HH:mm' del backend.
function mensajePinTemporal(o) {
  var nombre = String((o && o.nombre) || '').trim();
  var primer = nombre.split(/\s+/)[0] || '';
  primer = primer ? primer.charAt(0).toUpperCase() + primer.slice(1).toLowerCase() : '';
  var v = String((o && o.vence) || '').trim().split(/\s+/);
  var vence = v[0] ? ('el ' + v[0] + (v[1] ? ' a las ' + v[1] : '')) : 'en 72 horas';
  return [
    'Hola' + (primer ? ', ' + primer : '') + '. Ya tienes usuario en la app de Control Urbano – Inspección N°9.',
    '',
    '1. Entra a ' + URL_APP_OFICIAL,
    '2. Elige tu nombre en la lista' + (nombre ? ' (' + nombre.toUpperCase() + ')' : '') +
      ' y escribe este PIN temporal: ' + o.pin,
    '3. La app te pedirá crear tu propio PIN de 4 dígitos. Ese es el que usarás desde ahora; no se lo compartas a nadie.',
    '',
    'El PIN temporal vence ' + vence + '. Si se vence antes de que entres, pídeme otro.'
  ].join('\n');
}

function _padFecha(dia, mes, anio) {
  return String(dia).padStart(2, '0') + '/' + String(mes).padStart(2, '0') + '/' + anio;
}

// ── Parsear fecha a Date (sin hora, medianoche local) ─────────
function parsearFecha(valor) {
  if (!valor) return null;
  if (valor instanceof Date) return isNaN(valor.getTime()) ? null : valor;
  var s = String(valor).trim().split(' · ')[0].trim();
  var m1 = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (m1) {
    var dd = +m1[1], mm = +m1[2], aa = +m1[3];
    var dt1 = new Date(aa, mm - 1, dd);
    // new Date() normaliza desbordes (31/02 → 3 de marzo) en vez de fallar;
    // si el resultado no coincide con lo pedido, la fecha no era real.
    if (dt1.getFullYear() !== aa || dt1.getMonth() !== mm - 1 || dt1.getDate() !== dd) return null;
    return dt1;
  }
  var m2 = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m2) return new Date(+m2[1], +m2[2] - 1, +m2[3]);
  var d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

// ── Festivos colombianos 2025-2026 (Ley Emiliani) ────────────
// Festivos fijos + movibles calculados.
// Ley 51/1983: ciertos festivos se trasladan al lunes siguiente.
function _festivosColombia(anio) {
  var fijos = [
    [0, 1],   // 1 ene — Año nuevo
    [4, 1],   // 1 may — Día del trabajo
    [6, 20],  // 20 jul — Independencia
    [7, 7],   // 7 ago — Batalla de Boyacá
    [11, 8],  // 8 dic — Inmaculada Concepción
    [11, 25], // 25 dic — Navidad
  ];
  // Festivos que se mueven al lunes (Ley Emiliani)
  var emiliani = [
    [0, 6],   // 6 ene — Reyes Magos
    [2, 19],  // 19 mar — San José
    [5, 29],  // 29 jun — San Pedro y San Pablo
    [6, 9],   // 9 jul — Virgen de Chiquinquirá (Ley 2578 de 2026; quitar si la Corte la tumba)
    [7, 15],  // 15 ago — Asunción
    [9, 12],  // 12 oct — Día de la Raza
    [10, 1],  // 1 nov — Todos los Santos
    [10, 11], // 11 nov — Independencia de Cartagena
  ];

  var festivos = [];

  // Agregar fijos (no se mueven)
  fijos.forEach(function(f) { festivos.push(new Date(anio, f[0], f[1])); });

  // Agregar Emiliani (se mueven al lunes siguiente si no caen lunes)
  emiliani.forEach(function(f) {
    var d = new Date(anio, f[0], f[1]);
    var dia = d.getDay(); // 0=dom, 1=lun, ... 6=sab
    if (dia === 1) { festivos.push(d); return; } // ya es lunes
    // Mover al siguiente lunes
    var offset = dia === 0 ? 1 : (8 - dia);
    festivos.push(new Date(anio, f[0], f[1] + offset));
  });

  // Festivos basados en Pascua (movibles por definición)
  var pascua = _calcularPascua(anio);
  // Jueves Santo: Pascua - 3
  festivos.push(new Date(pascua.getTime() - 3 * 86400000));
  // Viernes Santo: Pascua - 2
  festivos.push(new Date(pascua.getTime() - 2 * 86400000));
  // Ascensión: Pascua + 43 días (se mueve al lunes)
  var ascension = new Date(pascua.getTime() + 43 * 86400000);
  festivos.push(_alLunes(ascension));
  // Corpus Christi: Pascua + 64 días (se mueve al lunes)
  var corpus = new Date(pascua.getTime() + 64 * 86400000);
  festivos.push(_alLunes(corpus));
  // Sagrado Corazón: Pascua + 71 días (se mueve al lunes)
  var sagrado = new Date(pascua.getTime() + 71 * 86400000);
  festivos.push(_alLunes(sagrado));

  return festivos;
}

// Mover una fecha al lunes siguiente (si no es lunes)
function _alLunes(d) {
  var dia = d.getDay();
  if (dia === 1) return d;
  var offset = dia === 0 ? 1 : (8 - dia);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset);
}

// Algoritmo de Gauss para Pascua
function _calcularPascua(anio) {
  var a = anio % 19;
  var b = Math.floor(anio / 100);
  var c = anio % 100;
  var d = Math.floor(b / 4);
  var e = b % 4;
  var f = Math.floor((b + 8) / 25);
  var g = Math.floor((b - f + 1) / 3);
  var h = (19 * a + b - d - g + 15) % 30;
  var i = Math.floor(c / 4);
  var k = c % 4;
  var l = (32 + 2 * e + 2 * i - h - k) % 7;
  var m = Math.floor((a + 11 * h + 22 * l) / 451);
  var mes = Math.floor((h + l - 7 * m + 114) / 31);
  var dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(anio, mes - 1, dia);
}

// Cache de festivos por año
var _cacheFestivos = {};
function _getFestivos(anio) {
  if (!_cacheFestivos[anio]) {
    _cacheFestivos[anio] = _festivosColombia(anio);
  }
  return _cacheFestivos[anio];
}

// ── ¿Es día hábil? ───────────────────────────────────────────
function esDiaHabil(fecha) {
  if (!fecha) return false;
  var d = fecha instanceof Date ? fecha : parsearFecha(fecha);
  if (!d) return false;
  var dia = d.getDay();
  if (dia === 0 || dia === 6) return false; // sáb, dom
  // Verificar festivos
  var festivos = _getFestivos(d.getFullYear());
  var ts = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  return !festivos.some(function(f) {
    return f.getFullYear() * 10000 + (f.getMonth() + 1) * 100 + f.getDate() === ts;
  });
}

// ── Días hábiles desde hoy hasta una fecha ────────────────────
// Positivo = la fecha está en el futuro, negativo = en el pasado.
function diasHabilesHasta(fechaTarget) {
  var target = fechaTarget instanceof Date ? fechaTarget : parsearFecha(fechaTarget);
  if (!target) return null;
  var hoy = new Date();
  hoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  target = new Date(target.getFullYear(), target.getMonth(), target.getDate());

  return _diasHabilesEntre(hoy, target);
}

// Hábiles en el intervalo (desde, hasta]. Positivo si hasta es posterior,
// negativo si es anterior. Separado de diasHabilesHasta porque ese toma "hoy"
// del reloj: no se puede probar ni usar con otra referencia.
function _diasHabilesEntre(desde, hasta) {
  var a = new Date(desde.getFullYear(), desde.getMonth(), desde.getDate());
  var b = new Date(hasta.getFullYear(), hasta.getMonth(), hasta.getDate());
  if (a.getTime() === b.getTime()) return 0;
  var adelante = b > a;
  var inicio = adelante ? a : b;
  var fin = adelante ? b : a;
  var count = 0;
  var cursor = new Date(inicio.getTime() + 86400000); // día siguiente
  while (cursor <= fin) {
    if (esDiaHabil(cursor)) count++;
    cursor = new Date(cursor.getTime() + 86400000);
  }
  return adelante ? count : -count;
}

// ── Días calendario desde una fecha hasta hoy ─────────────────
// Nunca negativo: con asignación programada a futuro (el admin asigna hoy
// para el martes) una visita completada antes de ese día daría días
// negativos, y ese número va tal cual a la columna DIAS de BD al completar.
function diasDesde(fecha) {
  var d = fecha instanceof Date ? fecha : parsearFecha(fecha);
  if (!d) return null;
  var hoy = new Date();
  hoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  d = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.max(0, Math.floor((hoy - d) / 86400000));
}

// ── Hoy en DD/MM/AAAA ────────────────────────────────────────
function hoyDDMMAAAA() {
  var d = new Date();
  return _padFecha(d.getDate(), d.getMonth() + 1, d.getFullYear());
}

// ── VISITADOR(ES): lectura tolerante a mayúsculas + separador unificado ──
// Encabezado case-insensitive (evita fallo silencioso si alguien retitula
// la columna en el Sheet, ej. "Visitador(es)"); conserva el fallback
// posicional [17] para respuestas que no traen el nombre de columna.
function visitadoresBD(fila) {
  if (!fila) return '';
  if (fila['VISITADOR(ES)'] != null && fila['VISITADOR(ES)'] !== '') return String(fila['VISITADOR(ES)']);
  var clave = Object.keys(fila).find(function(k) { return k.toUpperCase() === 'VISITADOR(ES)'; });
  if (clave && fila[clave] != null && fila[clave] !== '') return String(fila[clave]);
  return String(fila[17] || '');
}

// Primer visitador (= diligenciador) de una lista separada por "/" o ","
function primerVisitador(visitadores) {
  return String(visitadores || '').split(/\s*[\/,]\s*/)[0].trim();
}

// Quien inicia la visita queda como diligenciador: se mueve (o se agrega) al
// primer lugar de VISITADOR(ES) y el resto sigue como acompañante, en su orden.
// Sin esto, abrir una visita asignada a otro y guardarla la dejaba a nombre
// del asignado, que nunca la empezó. Formato de salida: "A / B" (col R).
function ponerDiligenciadorPrimero(visitadores, nombre) {
  var partes = String(visitadores || '').split(/\s*[\/,]\s*/)
    .map(function(s) { return s.trim(); }).filter(Boolean);
  var n = String(nombre || '').trim();
  if (!n) return partes.join(' / ');
  var nU = n.toUpperCase();
  var resto = partes.filter(function(p) { return p.toUpperCase() !== nU; });
  return [n].concat(resto).join(' / ');
}

// ¿El borrador local guardado bajo `cu_draft_v1_fila_<N>` es de la visita que
// hoy vive en la fila N? El número de fila NO identifica una visita: si alguien
// borra una fila en el Sheet, todas las de abajo suben una posición y el
// borrador queda apuntando a otra visita. Caso real (2026-09-25): el borrador
// de 20261079955 se restauró sobre la fila de 20261084284 y la carpeta
// automática la guardó sola — esa visita desapareció de la BD.
//   - `_radicadoFila`: radicado de BD que tenía la fila al escribir el borrador.
//   - Borradores viejos (sin ese campo): se compara el radicado del formulario.
//   - Si falta alguno de los dos no hay con qué comparar: se acepta.
function _normRadicado(r) {
  return radicadoConGuion(String(r == null ? '' : r).replace(/\s+/g, '').toUpperCase());
}
// Un memorando escrito sin guion es el mismo (2025007730 = 2025-007730). Su consecutivo empieza en 0: así no
// se confunde con una PQR de 11 dígitos a la que le falta uno (2025105782). Copia: _radicadoConGuion (backend).
function radicadoConGuion(k) { return String(k).replace(/^(20[1-4]\d)(0\d{5})$/, '$1-$2'); }
// ¿El radicado contiene lo tecleado (o empieza por eso)? En un memorando el guion no cuenta: «2025007» está
// en 2025-007730.
function radicadoContiene(rad, q, alInicio) {
  var k = claveRadicado(rad), n = claveRadicado(q);
  var esta = function (a, b) { var i = a.indexOf(b); return alInicio ? i === 0 : i >= 0; };
  if (!n) return false;
  return esta(k, n) || (/^\d{4}-\d+$/.test(k) && /\d/.test(n) && /^[\d-]+$/.test(n) && esta(k.replace('-', ''), n.replace(/-/g, '')));
}
// Clave para comparar/agrupar radicados: sin espacios y en mayúsculas.
// Caso real (2026-09-29): el inspector tecleó «Oficio-2026-09-239» en el
// modal de nueva visita, la búsqueda exacta no encontró «OFICIO-2026-09-239»
// y la 2ª visita nació como radicado aparte, con N° visita 1.
function claveRadicado(r) { return _normRadicado(r); }

// ¿El RADICADO identifica un caso? Solo si tiene número. Las filas migradas
// de V2 traen textos como «QUEJA VERBAL», «OPERATIVO», «OFICIO» o «SIN
// RADICADO» que comparten casos distintos: agrupar por ellos juntaba visitas
// sin relación («OPERATIVO · 20 visitas») y proponía la visita N° 21.
// Coordenadas pegadas en la celda tampoco son radicado. La usan Buscar
// (_claveGrupo) y la búsqueda de casos de «Nueva visita» (_claveCaso).
function esRadicadoDeCaso(r) {
  var k = String(r == null ? '' : r).trim().toUpperCase();
  return /\d/.test(k) && !/^(LAT|6\.|-75)/.test(k) && k.length <= 60;
}

// RADICADO que se guarda para una visita de oficio. La 1ª visita lo deriva
// de su orden de policía (OFICIO-<orden>). Una visita de seguimiento (N° > 1)
// conserva el del caso: si lo recalculara, una orden nueva (o ninguna) le
// cambiaría el radicado y la sacaría del grupo de la 1ª visita.
// Pedir el N° de orden desde la visita (2026-12-16): un caso lleva un solo número. Si el radicado ya
// tenía expediente o suspensión, el backend devuelve ese (`existente`) y la visita lo usa; esto es lo
// que se le dice al visitador. Número nuevo: '' (sin aviso de éxito, el campo se llena solo).
function avisoOrdenVisita(res) {
  if (!res || res.ok === false || !res.existente) return '';
  const fin = ' Se usa ese número: un caso lleva uno solo.';
  if (res.existente === 'expediente') {
    return 'Este caso ya tiene expediente' + (res.carpeta ? ' (Exp. ' + res.carpeta + ')' : '') + ' con el N° de orden ' + res.numero + '.' + fin;
  }
  if (res.existente === 'visita') return 'Este caso ya tiene la orden N° ' + res.numero + ' de una visita anterior.' + fin;
  const tipo = String(res.tipo || 'suspensión').toLowerCase();
  return 'Este caso ya tiene la orden N° ' + res.numero + ' (' + tipo + (res.fecha ? ' del ' + res.fecha : '') + ').' + fin;
}

// N° de orden que ya tiene el caso en BD VISITAS (cualquiera de sus visitas; la más nueva), o ''.
function ordenDelCaso(filas, caso) {
  const k = claveRadicado(caso && caso.radicado);
  if (!k) return '';
  let mejor = '', idx = -1;
  (filas || []).forEach(function (f) {
    if (claveRadicado(f && f['RADICADO']) !== k || otroLugar(caso.direccion, _direccionDeFila(f))) return;
    const o = ordenPoliciaDe(f);
    if (normOrdenAudiencias(o) && (f._idx || 0) > idx) { mejor = o; idx = f._idx || 0; }
  });
  return mejor;
}

// Datos con los que abre el formulario de un caso de oficio nuevo; con `orden`, la que ya se pidió.
function datosOficioConOrden(orden) {
  return orden ? { _oficio: true, _ordenPedida: true, 'N° ORDEN DE POLICIA': orden, 'SUSPENSION DE LA OBRA': 'SI' } : { _oficio: true };
}

// «Pedir cita» y «Pedir orden» son dos hojas (2026-12-28, decisión del usuario: un botón para cada cosa).
// Por qué no se puede todavía ('' = listo).
function faltaPedir(modo, o) {
  if (!o.caso) return 'Elige el caso';
  if (modo === 'orden') return o.ordenCaso ? 'Este caso ya tiene orden' : o.sinSenal ? 'El N° de orden necesita señal'
    : o.radicadoValido || o.oficio ? '' : 'Escribe el radicado completo';
  return o.yaTiene ? 'Este caso ya tiene cita' : o.cupo ? '' : 'Elige la fecha de audiencia';
}

// ── Orden preventiva y citaciones en Word (2026-12-28) ──
// N° de la orden preventiva del caso (ORDEN_PREVENTIVA, campo de lectura del servidor), o ''.
function ordenPreventivaDe(f) {
  const n = String((f && f['ORDEN_PREVENTIVA']) || '').trim();
  return normOrdenAudiencias(n) ? n : '';
}
// ¿Ese N° de orden es el de la preventiva? Su papel no se escanea para el acta ni para cerrar la visita.
function esOrdenPreventiva(orden, preventiva) {
  const o = normOrdenAudiencias(orden);
  return !!o && o === normOrdenAudiencias(preventiva);
}
// La preventiva del caso de la visita que se diligencia, por radicado y dirección.
function preventivaDelCaso(filas, caso) {
  const k = claveRadicado(caso && caso.radicado);
  if (!k) return '';
  const f = (filas || []).filter(function (x) {
    return claveRadicado(x && x['RADICADO']) === k && ordenPreventivaDe(x) && !otroLugar(caso.direccion, _direccionDeFila(x));
  })[0];
  return f ? ordenPreventivaDe(f) : '';
}
const ROL_INFRACTOR = 'Presunto infractor', ROL_QUEJOSO = 'Quejoso';
const CAMPOS_PERSONA_DOC = ['nombre', 'documento', 'direccion', 'telefono', 'correo'];
function personaDocVacia(rol) {
  return { rol: rol, id: '', nombre: '', documento: '', direccion: '', telefono: '', correo: '' };
}
// Con qué abre cada papel: la primera persona guardada de ese rol. La obra es la dirección del infractor
// mientras no se sepa otra.
// Quien atendió la visita sin que se le dejara citación (`porConfirmar`) se ofrece, pero no se pone solo (2026-12-30).
function personaDocInicial(caso, rol, sinObra) {
  const p = ((caso && caso.personas) || []).filter(function (x) { return x.rol === rol && !x.porConfirmar; })[0];
  const x = Object.assign(personaDocVacia(rol), p || {});
  if (rol === ROL_INFRACTOR && !x.direccion && caso && !sinObra) x.direccion = obraDelCaso(caso);
  return x;
}
function obraDelCaso(caso) { return [caso && caso.direccion, caso && caso.barrio].filter(Boolean).join(', '); }
// Sin nombre, el papel del infractor va al responsable de la obra: la cédula, el teléfono y el correo que haya
// son de otra persona y no salen. Lo mismo que se ve en la hoja es lo que se manda.
function personaDocVista(p, caso) {
  if (p.rol !== ROL_INFRACTOR || String(p.nombre || '').trim()) return p;
  return Object.assign({}, p, { documento: '', telefono: '', correo: '', direccion: p.direccion ? obraDelCaso(caso) : '' });
}
// La cédula que anotó la visita, si la persona guardada no tiene: se muestra, no se pone sola (pudo borrarse a propósito).
function cedulaDeVisitaDoc(p, caso) {
  if (!p.id || String(p.documento || '').trim()) return '';
  const g = ((caso && caso.personas) || []).filter(function (x) { return x.id === p.id && x.nombre === p.nombre; })[0];
  return (g && g.cedulaVisita) || '';
}
function faltaPersonaDoc(p) {
  return p.rol === ROL_QUEJOSO && !String(p.nombre || '').trim() ? 'Escribe el nombre del quejoso' : '';
}
// Lo que falta para generar la citación. `elegidas` = las personas marcadas.
function faltaCitacion(caso, elegidas) {
  if (!caso || !caso.audiencia) return 'Primero pide la cita';
  if (!elegidas.length) return 'Elige a quién se cita';
  return elegidas.map(faltaPersonaDoc).filter(Boolean)[0] || '';
}
// La persona como la recibe el servidor. `visto` = lo guardado que se tenía a la vista: si otro lo cambió, avisa.
function personaParaServidor(p, caso) {
  const out = { rol: p.rol, id: p.id || '' };
  p = personaDocVista(p, caso);
  CAMPOS_PERSONA_DOC.forEach(function (k) { out[k] = String(p[k] || '').trim(); });
  // Sin nombre no hay persona que guardar: el papel va al propietario o responsable, solo con la dirección.
  if (!out.nombre) out.id = '';
  const suya = out.id && ((caso && caso.personas) || []).filter(function (x) { return x.id === out.id; })[0];
  if (suya) { out.visto = {}; CAMPOS_PERSONA_DOC.forEach(function (k) { out.visto[k] = suya[k] || ''; }); }
  if (p.nueva && !out.id) out.nueva = true;
  if (p.misma && out.id) out.misma = true;
  return out;
}
// Las personas escritas (rol → persona) al volver a leer el caso: queda lo escrito, salvo lo que otro cambió.
function refrescarPersonasDoc(per, antes, ahora) {
  const out = {};
  Object.keys(per).forEach(function (rol) {
    const p = Object.assign({}, per[rol]);
    const de = function (c) { return ((c && c.personas) || []).filter(function (x) { return p.id && x.id === p.id; })[0]; };
    const a = de(antes), b = de(ahora);
    if (p.id && !b) p.id = '';
    if (a && b) CAMPOS_PERSONA_DOC.forEach(function (k) { if ((a[k] || '') !== (b[k] || '')) p[k] = b[k] || ''; });
    out[rol] = p;
  });
  return out;
}
// «Sí, es la misma»: manda lo guardado y lo escrito solo llena lo que no había.
// «No, es otra»: queda lo que se escribió; lo que seguía igual era de la persona anterior.
function separarPersonaDoc(escrita, guardada, caso) {
  const out = Object.assign({}, escrita, { id: '', nueva: true, misma: false });
  CAMPOS_PERSONA_DOC.forEach(function (k) { if (k !== 'nombre' && guardada && out[k] === guardada[k] && out[k] !== obraDelCaso(caso)) out[k] = ''; });
  return out;
}
function unirPersonaDoc(escrita, guardada) {
  const out = Object.assign({}, escrita, { id: guardada.id, nueva: false });
  CAMPOS_PERSONA_DOC.forEach(function (k) { out[k] = guardada[k] || escrita[k] || ''; });
  return out;
}

// Desde el corte del Excel (2026-12-22) solo la app reparte números de orden. Las visitas con fecha
// anterior llevan números que ya se dieron en papel: esos se siguen escribiendo a mano (decisión del
// usuario). El corte es fijo, no «hoy». Sin fecha de visita (o sin entenderla) cuenta como nueva.
const FECHA_ORDEN_SOLO_APP = '2026-12-22';
function ordenSoloPorApp(fechaVisitaIso) {
  const v = String(fechaVisitaIso || '').trim();
  return !(/^\d{4}-\d{2}-\d{2}$/.test(v) && v < FECHA_ORDEN_SOLO_APP);
}

function radicadoDeOficio(radicadoBD, orden, nVisita) {
  var bd = String(radicadoBD == null ? '' : radicadoBD).trim().toUpperCase();
  if ((parseInt(nVisita, 10) || 1) > 1 && /^OFICIO-/.test(bd)) return bd;
  var o = String(orden == null ? '' : orden).trim();
  return o ? 'OFICIO-' + o : '';
}

// ── Buscar un caso desde «Nueva visita» (2026-09-30) ───────────
// Un caso = todas las visitas con el mismo RADICADO (PQR u OFICIO-<orden>).
// El inspector llega con uno de tres datos: el radicado, el N° de la orden de
// policía (el papel que tiene en la mano) o la dirección. La orden y el
// radicado de oficio son el mismo dato escrito distinto: `2026-09-239`,
// `2026-9-239`, `239` y `OFICIO-2026-09-239` llevan al mismo caso. Sin esto
// la 2ª visita de un caso de oficio se abría como caso nuevo (fila 1662).
function _ordenDeFila(f) {
  var s = String((f && (f['N° ORDEN DE POLICIA'] || f['N ORDEN DE POLICIA'])) || '').trim();
  var u = s.toUpperCase();
  return (u === 'N/A' || u === 'NA' || u === 'NO APLICA') ? '' : s;
}
// Sin ceros a la izquierda en cada tramo numérico (mismo criterio que Buscar).
function _sinCerosTramos(s) {
  return String(s == null ? '' : s).replace(/\d+/g, function (n) { return String(parseInt(n, 10)); });
}
function _nVisitaDeFila(f) {
  return parseInt(f && (f['N° VISITA'] || f['N VISITA']), 10) || 1;
}
function _direccionDeFila(f) {
  return String((f && (f['DIRECCION INFRACCION'] || f['DIRECCION'])) || '');
}
// Órdenes con que se puede reconocer la fila: la suya y, en un caso de
// oficio, la de la 1ª visita (va dentro del radicado).
function _ordenesDeFila(f) {
  var out = [];
  var o = _ordenDeFila(f);
  if (o) out.push(_sinCerosTramos(o.replace(/\s+/g, '')));
  var rad = String((f && f['RADICADO']) || '').trim().toUpperCase();
  if (/^OFICIO-/.test(rad)) out.push(_sinCerosTramos(rad.slice(7).replace(/\s+/g, '')));
  return out;
}

// ── Radicados reiterados (col AV de BD VISITAS) ────────────────
// Otros radicados que llegaron por el mismo caso, anotados a mano en la fila
// del caso principal. Buscar uno de ellos debe llevar a esa fila, y guardar
// desde la app no puede borrarlos (hasta 2026-10-01 el payload mandaba ''
// en esa posición).
function textoReiterados(f) {
  if (!f) return '';
  var v = f['RADICADOS REITERADOS'];
  if (v == null) v = f['RADICADO REITERADO'];
  if (v == null) {
    // Encabezado escrito distinto en la hoja: cualquiera que diga «REITERAD».
    for (var k in f) {
      if (/REITERAD/i.test(k)) { v = f[k]; break; }
    }
  }
  return String(v == null ? '' : v).trim();
}
// Como claves comparables (claveRadicado). La celda es texto libre: los
// radicados van separados por coma, espacio, salto de línea, «/» o «y».
function radicadosReiterados(f) {
  var t = textoReiterados(f);
  if (!t) return [];
  var out = [];
  t.toUpperCase().split(/[^0-9A-Z-]+/).map(radicadoConGuion).forEach(function (p) {
    // Sin dígitos es una palabra suelta («Y», «RAD»), no un radicado.
    if (/\d/.test(p) && out.indexOf(p) === -1) out.push(p);
  });
  return out;
}
// Forma de un radicado que puede anotarse como reiterado: 11 dígitos (PQR) o
// AAAA-NNNNNN (memorando). La misma que valida el backend (_formaRadicadoValida)
// y la que sabe descargar el scraper.
function formaRadicadoValida(r) {
  var k = claveRadicado(r);
  return /^\d{11}$/.test(k) || /^\d{4}-\d{4,}$/.test(k);
}
// «Registrar radicado» en el estado vacío de Buscar (2026-10-29): admin,
// supervisores y radicador (2026-12-03), solo si lo tecleado tiene forma de radicado y no está en la
// base ni como radicado ni como reiterado de otro caso. `filas`: todas las de
// la BD que tiene Buscar (también las NO COMPETENCIA), sin filtros.
function puedeRegistrarRadicado(texto, filas, session) {
  return puede('radicar', session) && radicadoDisponible(texto, filas);
}
function radicadoDisponible(texto, filas) {
  var k = claveRadicado(texto);
  if (!formaRadicadoValida(k)) return false;
  return !(filas || []).some(function (f) {
    return claveRadicado(f && f['RADICADO']) === k || radicadosReiterados(f).indexOf(k) !== -1;
  });
}
// Barrio del POT (barrioPotPorPunto) con el nombre que usa la lista del
// formulario de la visita, para que la fila registrada se vea igual que una
// diligenciada. `lista`: barrios del formulario; `alias`: clave canónica del
// POT → nombre de la lista (los que la clave no salva). null si no hay barrio.
function barrioRegistroDesdePot(pot, lista, alias) {
  if (!pot || !pot.n) return null;
  var k = claveBarrioPot(pot.n);
  var nombre = (alias && alias[k]) ||
    (lista || []).find(function (b) { return claveBarrioPot(b) === k; }) || pot.n;
  return { barrio: nombre, comuna: String(pot.c || '') };
}
// ¿La fila tiene `texto` entre sus reiterados? En Buscar se teclea a medias,
// así que basta que un reiterado lo contenga (mínimo 4 caracteres).
function coincideReiterado(f, texto) {
  var q = claveRadicado(texto);
  if (q.length < 4) return false;
  return radicadosReiterados(f).some(function (r) { return radicadoContiene(r, q); });
}

// Qué tecleó el inspector: 'radicado' (8+ dígitos), 'oficio' (OFICIO-…),
// 'expediente' («Exp. 2327»), 'orden' (AAAA-MM-NNN o solo el consecutivo)
// o 'direccion'.
function tipoBusquedaCaso(texto) {
  var t = String(texto == null ? '' : texto).trim().toUpperCase();
  if (!t) return '';
  var compacto = t.replace(/\s+/g, '');
  if (/^OFICIO-?\d/.test(compacto)) return 'oficio';
  if (/^EXP(EDIENTE)?\.?\d/.test(compacto)) return 'expediente';
  if (/^\d{8,}$/.test(compacto)) return 'radicado';
  if (/^\d{4}-\d{1,2}-\d{1,4}$/.test(compacto) || /^\d{1,4}$/.test(compacto)) return 'orden';
  return 'direccion';
}

// Número de expediente que se puede estar buscando (2026-11-24, decisión del
// usuario: la Agenda busca también por expediente): «Exp. 2327», «exp2327»
// o el número solo, hasta 6 dígitos, sin ceros a la izquierda. '' si no.
function _expedienteBuscado(texto) {
  var m = /^(?:EXP(?:EDIENTE)?\.?)?0*(\d{1,6}[A-Z]?)$/.exec(String(texto == null ? '' : texto).toUpperCase().replace(/\s+/g, ''));
  return m ? m[1] : '';
}
function _expedienteComparable(f) {
  return expedienteDe(f).toUpperCase().replace(/\s+/g, '').replace(/^0+/, '');
}
// «Exp. 2315» o «Expediente 2315» (punto y espacio opcionales): el número pedido, sin
// ceros a la izquierda. '' si no lleva el prefijo o no trae número («EXP» solo, busca como hoy).
function _expedienteExplicito(texto) {
  var s = String(texto == null ? '' : texto).toUpperCase().replace(/\s+/g, '');
  return /^EXP(?:EDIENTE)?\.?/.test(s) ? _expedienteBuscado(s) : '';
}

// Las dos referencias son independientes. «NUEVO» y «QUEJA VERBAL» no identifican un caso.
function hearingCaseKeys(date, info) {
  const keys = [];
  if (esRadicadoDeCaso(info.radicado)) keys.push(date + ':r:' + claveRadicado(info.radicado));
  const file = _expedienteBuscado(info.expediente) || claveRadicado(info.expediente);
  if (/\d/.test(file)) keys.push(date + ':e:' + file);
  return keys;
}

// Clave de caso de una fila: su radicado si identifica un caso; si no (V2
// sin número), la fila sola — no tiene visitas hermanas.
function _claveCaso(f) {
  var k = claveRadicado(f && f['RADICADO']);
  return esRadicadoDeCaso(k) ? k : '#fila' + (f && f._idx);
}

// Cuántos casos hay en unas filas: dos visitas del mismo radicado cuentan
// una vez; una fila de V2 sin número cuenta sola. Los indicadores de Inicio
// cuentan así porque abren Buscar, que lista casos (auditoría F11,
// decisión del usuario 2026-12-16: decía 7 y abría 5).
// Cupos apartados que todavía están garantizados (auditoría F04, 2026-12-16).
// `venceApartado` ('DD/MM/YYYY') lo manda el servidor: el último día hábil en
// que nadie más puede tomar ese cupo. Uno vencido ya no se ofrece sin señal;
// sin la fecha (servidor anterior) se conserva, pero la app no promete nada.
function apartadosVigentes(lista, hoy) {
  var ref = hoy ? new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) : null;
  return (lista || []).filter(function (c) {
    if (!c || !c.venceApartado || !ref) return true;
    var v = parsearFecha(c.venceApartado);
    return !v || v >= ref;
  });
}

function contarCasos(filas) {
  var vistas = {};
  var n = 0;
  (filas || []).forEach(function (f) {
    var k = _claveCaso(f);
    if (!vistas[k]) { vistas[k] = true; n++; }
  });
  return n;
}

// Agrupa por caso: de cada radicado que coincidió trae TODAS sus visitas (la
// coincidencia pudo ser por la orden de la 1ª y el caso ya va en la 3ª), de
// la más reciente a la más vieja. Casos más nuevos primero (fila más baja).
// `sinRadicado`: fila de V2 sin número, que no admite visita de seguimiento.
function _agruparCasos(coincidentes, todas) {
  var claves = [];
  coincidentes.forEach(function (f) {
    var k = _claveCaso(f);
    if (claves.indexOf(k) === -1) claves.push(k);
  });
  var casos = claves.map(function (k) {
    var visitas = todas.filter(function (f) { return _claveCaso(f) === k; })
      .sort(function (a, b) { return _nVisitaDeFila(b) - _nVisitaDeFila(a); });
    var ultima = visitas[0];
    var maxIdx = Math.max.apply(null, visitas.map(function (f) { return Number(f._idx) || 0; }));
    return {
      radicado: String(ultima['RADICADO']).trim().toUpperCase(),
      clave: k,
      sinRadicado: k.charAt(0) === '#',
      visitas: visitas,
      ultima: ultima,
      nVisitaSig: _nVisitaDeFila(ultima) + 1,
      _maxIdx: maxIdx,
    };
  });
  casos.sort(function (a, b) { return b._maxIdx - a._maxIdx; });
  return casos;
}

// Para programar, un radicado con varios predios son varios casos (2026-12-28): cada uno con sus visitas y solo los
// que calzan con lo escrito. Buscar los sigue mostrando juntos.
function separarCasosPorLugar(casos, texto) {
  var out = [];
  (casos || []).forEach(function (c) {
    var placa = function (f) { var d = claveDireccionCatastro(_direccionDeFila(f)); return d ? d.base : ''; };
    var placas = c.visitas.map(placa).filter(function (p, i, l) { return p && l.indexOf(p) === i; });
    if (placas.length < 2) { out.push(c); return; }
    placas.forEach(function (p) {
      var suyo = buscarCasos(c.visitas.filter(function (f) { return !placa(f) || placa(f) === p; }), texto).casos[0];
      if (suyo) out.push(Object.assign({}, suyo, { clave: c.clave + '|' + p }));
    });
  });
  return out;
}

function buscarCasos(filas, texto) {
  var tipo = tipoBusquedaCaso(texto);
  if (!tipo) return { tipo: '', casos: [] };
  var t = String(texto).trim().toUpperCase();
  var lista = (filas || []).filter(function (f) { return f && claveRadicado(f['RADICADO']); });
  // 1) Radicado exacto, siempre primero (PQR u OFICIO-…).
  var clave = claveRadicado(t);
  var exactas = lista.filter(function (f) { return claveRadicado(f['RADICADO']) === clave; });
  if (exactas.length) return { tipo: tipo, casos: _agruparCasos(exactas, lista) };
  // 2) Radicado reiterado: no tiene fila propia, está anotado en la del caso
  // principal. `reiterado` le dice al modal por qué salió otro radicado.
  // Sin mirar `tipo`: en la BD hay reiterados `2025-123456` (36 celdas,
  // medido 2026-10-01), que tipoBusquedaCaso toma por dirección.
  if (clave.length >= 8) {
    var conReiterado = lista.filter(function (f) { return radicadosReiterados(f).indexOf(clave) !== -1; });
    if (conReiterado.length) {
      var casosR = _agruparCasos(conReiterado, lista);
      casosR.forEach(function (c) { c.reiterado = clave; });
      return { tipo: tipo, casos: casosR };
    }
  }
  var coincide = null;
  // Expediente: con «Exp.» delante, solo expediente; un número solo (1 a 6
  // dígitos) puede ser el consecutivo de la orden o el expediente, y se
  // buscan los dos (los expedientes van por los miles y los consecutivos de
  // orden por los cientos: casi no se cruzan).
  var expQ = _expedienteBuscado(t);
  var porExp = expQ ? function (f) { return _expedienteComparable(f) === expQ; } : null;
  if (tipo === 'expediente') {
    coincide = porExp;
  } else if (tipo === 'oficio' || tipo === 'orden') {
    var q = _sinCerosTramos(t.replace(/\s+/g, '').replace(/^OFICIO-?/, ''));
    var soloConsecutivo = /^\d+$/.test(q);
    coincide = function (f) {
      return _ordenesDeFila(f).some(function (o) {
        return soloConsecutivo ? o.split('-').pop() === q : o === q;
      });
    };
  } else if (tipo === 'direccion') {
    var k = claveBusquedaDireccion(t);
    if (k.length < 4 && !porExp) return { tipo: tipo, casos: [] };
    coincide = k.length < 4 ? function () { return false; } : function (f) {
      var d = _direccionDeFila(f);
      return !!d && claveBusquedaDireccion(d).indexOf(k) !== -1;
    };
  }
  if (!coincide) return { tipo: tipo, casos: [] };  // 'radicado' sin coincidencia exacta
  if (porExp && tipo !== 'expediente') {
    var base = coincide;
    coincide = function (f) { return base(f) || porExp(f); };
  }
  var casos = _agruparCasos(lista.filter(coincide), lista);
  // porExpediente: el caso salió por su expediente (la lista lo muestra).
  if (porExp) casos.forEach(function (c) { if (c.visitas.some(porExp)) c.porExpediente = expQ; });
  return { tipo: tipo, casos: casos };
}

// Casos de OTRO radicado en la misma dirección (misma placa, sin mirar la
// unidad) o con la misma orden de policía. Solo avisa: dos infracciones
// distintas en el mismo predio son casos distintos (decisión del usuario
// 2026-09-30). `motivos` dice por qué salió cada caso.
function casosRelacionados(filas, opts) {
  var o = opts || {};
  // Un «radicado» V2 sin número no es caso: no excluye a las demás filas que
  // lo comparten (la fila propia la excluye filaPropia).
  var propio = claveRadicado(o.radicadoPropio);
  if (!esRadicadoDeCaso(propio)) propio = '';
  var filaPropia = o.filaPropia != null ? Number(o.filaPropia) : null;
  var cDir = o.direccion ? claveDireccionCatastro(o.direccion) : null;
  var orden = o.orden ? _sinCerosTramos(String(o.orden).replace(/\s+/g, '')) : '';
  if (!cDir && !orden) return [];
  var lista = (filas || []).filter(function (f) { return f && claveRadicado(f['RADICADO']); });
  var motivosPorCaso = {};
  var coincidentes = lista.filter(function (f) {
    var k = _claveCaso(f);
    if (propio && k === propio) return false;
    if (filaPropia != null && Number(f._idx) === filaPropia) return false;
    var m = [];
    if (cDir) {
      var cf = claveDireccionCatastro(_direccionDeFila(f));
      if (cf && cf.base === cDir.base) m.push('direccion');
    }
    if (orden && _ordenesDeFila(f).indexOf(orden) !== -1) m.push('orden');
    if (!m.length) return false;
    motivosPorCaso[k] = (motivosPorCaso[k] || []).concat(m.filter(function (x) {
      return (motivosPorCaso[k] || []).indexOf(x) === -1;
    }));
    return true;
  });
  return _agruparCasos(coincidentes, lista).map(function (c) {
    c.motivos = motivosPorCaso[c.clave] || [];
    return c;
  });
}

// Registrar un radicado en una placa que ya tiene casos (2026-12-17, decisión
// del usuario): no basta un aviso, quien registra elige «es la misma queja de
// …» (va como reiterado de ese caso, sin fila propia) o «caso aparte».
// `casos`: los de casosRelacionados; `fechaIso`: aaaa-mm-dd del radicado nuevo
// (o ''). Una opción por caso con radicado real; `fueraDePlazo` = se radicó
// más de 3 meses después del caso (el servidor lo rechaza como reiterado:
// _evaluarReiterado), y entonces solo cabe «caso aparte».
var REITERADO_MESES_MAX_CLIENTE = 3;
function opcionesReiteradoRegistro(casos, fechaIso) {
  var fr = fechaIso ? parsearFecha(fechaIso) : null;
  return (casos || []).filter(function (c) {
    return c && !c.sinRadicado && esRadicadoDeCaso(c.radicado);
  }).map(function (c) {
    var fp = null;
    (c.visitas || [c.ultima]).some(function (f) {
      fp = f ? parsearFecha(f['FECHA RADICADO']) : null;
      return !!fp;
    });
    var fuera = false;
    if (fr && fp) {
      var limite = new Date(fp.getFullYear(), fp.getMonth() + REITERADO_MESES_MAX_CLIENTE, fp.getDate());
      fuera = new Date(fr.getFullYear(), fr.getMonth(), fr.getDate()) > limite;
    }
    return { clave: c.clave, radicado: c.radicado, caso: c, fechaRadicado: fp ? formatearFecha(fp) : '', fueraDePlazo: fuera };
  });
}

// «Anular radicado» (2026-12-17, decisión del usuario): ¿lo ofrece la gestión
// del admin? Mismo criterio que _decisionAnularRadicado del backend: un caso
// con número de radicado cuyas visitas están todas sin empezar (pendiente o
// asignada), sin inspección al lugar y sin reiterados anotados. `visitas`: las
// del caso, como llegan a la app (sin REITERADO, CANCELADO ni ANULADO).
var MOTIVOS_ANULAR_RADICADO = ['Radicado mal escrito', 'Registrado dos veces', 'No es de Control Urbano'];
function puedeAnularCaso(visitas) {
  var lista = (visitas || []).filter(Boolean);
  if (!lista.length) return false;
  if (!esRadicadoDeCaso(claveRadicado(lista[0]['RADICADO']))) return false;
  return lista.every(function (f) {
    var e = estadoBuscarDe(f);
    if (e !== 'PENDIENTE' && e !== 'ASIGNADO') return false;
    var crudo = _normEstadoVisitaBD(f['ESTADO VISITA'] || '');
    if (crudo === 'INICIADO' || crudo === 'INICIADA') return false;
    return !esInspeccionLugar(f) && !radicadosReiterados(f).length;
  });
}

// Misma lista de estados que ESTADOS_ANULABLES. Se revisan todas las
// direcciones y también las variantes con espacios en el radicado.
function canCorrectCase(row, rows) {
  const key = claveRadicado(row && row.RADICADO);
  if (!esRadicadoDeCaso(key) || /^OFICIO-/.test(key)) return false;
  const allowed = ['PENDIENTE', 'PENDIENTES', 'ASIGNADO', 'ASIGNADA', 'PROGRAMADA',
    'PQR PENDIENTE', 'PQR PENDIENTES', 'PQR PROGRAMADA'];
  const eligible = f => allowed.includes(_normBuscar(f['ESTADO VISITA'])) && !esInspeccionLugar(f);
  return eligible(row) && (rows || []).every(f => !f || claveRadicado(f.RADICADO) !== key ||
    ['ANULADO', 'REITERADO', 'CANCELADO'].includes(_normBuscar(f['ESTADO VISITA'])) || eligible(f));
}

function correctionFields(row) {
  const date = formatearFecha(row['FECHA RADICADO']);
  return {
    radicado: claveRadicado(row.RADICADO),
    fechaRadicado: /^\d{2}\/\d{2}\/\d{4}$/.test(date) ? date.split('/').reverse().join('-') : '',
    direccion: String(row['DIRECCION INFRACCION'] || row.DIRECCION || '').trim(),
    referencia: _colBuscar(row, 'REFERENCIA_DIRECCION'),
    barrio: String(row['BARRIO/VEREDA'] || row.BARRIO || '').trim(),
    comuna: _colBuscar(row, 'COMUNA'),
    denunciante: String(row['DENUNCIANTE/REMITENTE'] || row.DENUNCIANTE || '').trim(),
  };
}

function correctionChanges(initial, edited) {
  const changes = {};
  const normalize = v => normalizarDireccion(v).toUpperCase().replace(/\s+/g, ' ');
  for (const field of Object.keys(initial)) {
    const value = edited[field].trim();
    if (field === 'direccion') {
      if (normalize(value) !== normalize(initial.direccion)) changes.direccion = normalize(value);
    } else if (field === 'radicado') {
      if (claveRadicado(value) !== initial.radicado) changes.radicado = claveRadicado(value);
    } else if (value !== initial[field]) {
      changes[field] = field === 'fechaRadicado' ? value.split('-').reverse().join('/') : value;
    }
  }
  return changes;
}

// Buscar sin resultados con una dirección (2026-12-01, decisión del usuario):
// se ofrece abrir un caso de oficio en esa dirección. Solo si lo tecleado es
// una dirección con placa completa (vía, número y placa) y ningún caso de la
// base cae en ella. `casos`: los de la misma placa con otra unidad (AP, IN…),
// que la búsqueda por texto no encuentra; solo se avisan. null si no aplica.
function oficioDesdeBuscar(texto, filas) {
  if (tipoBusquedaCaso(texto) !== 'direccion') return null;
  var dir = normalizarDireccion(String(texto)).toUpperCase().replace(/\s+/g, ' ').trim();
  if (!claveDireccionCatastro(dir)) return null;
  if (buscarCasos(filas, texto).casos.length) return null;
  return { direccion: dir, casos: casosRelacionados(filas, { direccion: dir }) };
}

function borradorEsDeLaFila(borrador, radicadoFila) {
  var actual = _normRadicado(radicadoFila);
  if (!borrador || !actual) return true;
  var suyo = _normRadicado(borrador._radicadoFila || (borrador._d && borrador._d.radicado));
  if (!suyo) return true;
  return suyo === actual;
}

// La asignación se puede tomar. Una vez iniciada manda el primer visitador.
function accionVisita(row, user, rows, today) {
  const view = motivo => ({ accion: 'ver', motivo: motivo || '' });
  const action = accion => ({ accion, motivo: '' });
  if (!row || !user || !screenAccess(user)['nueva-visita']) return view();
  const state = estadoBuscarDe(row);
  if (state === 'COMPLETADO') {
    if (findOtherLiveVisit(row, rows)) return action('verAbierta');
    return puede('completar', user) ? action('reabrir') : view();
  }
  if (state === 'ASIGNADO' || state === 'PENDIENTE') {
    const date = state === 'ASIGNADO' && asignacionFutura(row, today);
    if (date) return view('Asignada para el ' + fechaCortaDia(date, today) + ': para adelantarla cambia la fecha en la Agenda.');
    return action('iniciar');
  }
  if (state !== 'INICIADO') return view();
  const owner = primerVisitador(visitadoresBD(row));
  return (owner && _normBuscar(owner) === _normBuscar(user.usuario)) || puede('editarAjenas', user)
    ? action('continuar') : view(owner ? 'La diligencia ' + owner + '.' : 'Sin diligenciador asignado.');
}

function textoAccionFormulario(decision) {
  return decision.accion === 'iniciar' ? 'Iniciar' : decision.accion === 'continuar' ? 'Continuar' : '';
}

function puedeDiligenciar(row, user, today) {
  if (arguments.length < 2 && typeof SESSION_V6 !== 'undefined') {
    try { user = SESSION_V6.leer(); } catch (e) { return false; }
  }
  return !!textoAccionFormulario(accionVisita(row, user, [], today || new Date()));
}

function canViewContact(row, user) {
  const name = _normBuscar(user && user.usuario);
  return puede('verTodo', user) || (!!name && visitadoresBD(row).split(/[\/,]/).some(n => _normBuscar(n) === name));
}

// DENUNCIANTE/REMITENTE es texto libre. Si trae números o un correo junto
// al nombre, se reserva la celda entera en vez de intentar separar sus datos.
function denuncianteFicha(row, user) {
  const value = String(row['DENUNCIANTE/REMITENTE'] || row.DENUNCIANTE || '').trim();
  return /[\d@]/.test(value) && !canViewContact(row, user) ? '' : value;
}

// ── Primer guardado manual ────────────────────────────────────
// PENDIENTE y ASIGNADO son visitas que nadie ha iniciado: pasan a INICIADO
// solo cuando el inspector pulsa «Guardar» (primer guardado de guardar() en
// nueva-visita.jsx). Mientras sigan así, el formulario no se escribe en BD por
// su cuenta y no se habilitan los entregables. Antes el autoguardado de 60 s
// guardaba el formulario SIN cambiar el estado y la cabecera decía
// «✓ Guardado», así que una visita podía quedar diligenciada por completo y
// seguir ASIGNADA (reportado el 2026-10-05 con el radicado 2026-015246).
function visitaSinIniciar(estado) {
  var e = _normEstadoVisitaBD(estado);
  return !!_PENDIENTE_BUSCAR[e] || e === 'ASIGNADO' || e === 'ASIGNADA';
}

// Una visita nueva aún no tiene fila. Sus reintentos comparten clientId.
// Solo se conserva el estado de los envíos, nunca el contenido de la cola.
function colaGuardadoVisita(lista, fila, clientId) {
  var propios = (lista || []).filter(function (it) {
    return it && it.tipo === 'guardarVisita' && it.body &&
      ((fila && it.body.fila === fila) || (clientId && it.body.clientId === clientId));
  });
  return {
    ids: propios.map(function (it) { return it.id; }),
    fallo: propios.some(function (it) { return !!it.ultimoError; }),
  };
}

// La conexión por sí sola no confirma el envío. El indicador local se queda
// hasta que salga de la cola el último guardado de esta visita.
// `texto` cabe en los 126 px del celular (auditoría F20); `titulo` lo explica.
// Qué hacer con el borrador del equipo al reabrir una visita. `p`: { mod, por, usuario }
// = último guardado en la base y quién lo hizo. → { accion, pendiente }:
//   'poner'     el borrador va al formulario (pendiente = falta guardarlo)
//   'preguntar' tiene cambios sin guardar, pero otra persona guardó después
//   'omitir'    ya se había guardado y la base trae algo más nuevo
function decidirBorrador(b, p) {
  var base = Date.parse(b._baseMod || ''), mod = Date.parse((p && p.mod) || '');
  var masNuevo = isFinite(base) && isFinite(mod) && mod > base;
  var clave = function (s) { return String(s || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };
  var mio = !!p && !!p.por && clave(p.por) === clave(p.usuario);
  if (masNuevo && !mio && (b._pendiente || b._enCola)) return { accion: 'preguntar', pendiente: true };
  if (masNuevo && !b._pendiente) return { accion: 'omitir', pendiente: false };
  return { accion: 'poner', pendiente: !!b._pendiente };
}

function estadoGuardadoVisita(p) {
  if (p.guardando) return { clase: 'bgs-guardando', texto: 'Guardando…', titulo: '' };
  if (p.errorGuardar) return { clase: 'bgs-error', texto: '✕ Error al guardar',
    titulo: 'No se pudo guardar: reintenta con el botón Guardar' };
  if (p.cambios && p.sinCopia) return { clase: 'bgs-error', texto: '● Sin guardar',
    titulo: 'El equipo no tiene espacio para la copia: guarda antes de cerrar' };
  if (p.cambios) return { clase: 'bgs-pendiente', texto: '● Sin guardar',
    titulo: 'Hay cambios que todavía no se han guardado' };
  if (p.cola.fallo) return { clase: 'bgs-error', texto: '⇡ Sin enviar',
    titulo: 'Guardada en este dispositivo, pero falló el envío. Revisa la cola.' };
  if (p.cola.ids.length) return { clase: 'bgs-cola', texto: '⇡ En cola',
    titulo: 'Guardada en este dispositivo: se envía al volver la señal' };
  if (p.enLinea === false) return { clase: '', texto: 'Sin señal',
    titulo: 'Sin señal: guarda y se enviará al volver la señal' };
  if (p.sinIniciar) return { clase: 'bgs-pendiente', texto: '● Sin iniciar',
    titulo: 'La visita todavía no está iniciada: guarda para iniciarla' };
  if (p.ultimoGuardadoMs) {
    var hora = new Date(p.ultimoGuardadoMs).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
    return { clase: '', texto: '✓ Guardado · ' + hora, titulo: '' };
  }
  return { clase: '', texto: 'Sin cambios', titulo: '' };
}

// La carpeta se intenta crear automáticamente al recuperar la señal.
// Pedir otro guardado solo si la visita ya se envió y aún falta la carpeta.
function avisoEntregablesVisita(p) {
  if (p.enCola) return 'Los entregables se habilitan al sincronizar la visita.';
  if (p.sinIniciar) return 'Guarda la visita para iniciarla y habilitar los entregables.';
  if (!p.fila) return p.sinCarpeta
    ? 'Vuelve a abrir la visita con conexión para crear la carpeta en Drive.'
    : 'Vuelve a abrir la visita para acceder a los entregables.';
  if (!p.sinCarpeta) return '';
  return p.enLinea
    ? 'Guarda con conexión para crear la carpeta en Drive y habilitar los entregables.'
    : 'Se necesita conexión para crear la carpeta en Drive.';
}

// Respaldo de PERMISOS_POR_ROL para sesiones anteriores al cambio.
// El servidor ya aplicó las excepciones, incluso si la lista quedó vacía.
var PERMISOS_POR_ROL_FRONT = {
  INSPECTOR: ['pedirCita'],
  SUPERVISOR: ['verTodo', 'radicar', 'exportar', 'inspecciones', 'pedirCita',
    'observaciones', 'procesosVer', 'procesosGestionar'],
  RADICADOR: ['verTodo', 'radicar'],
  ADMIN: ['verTodo', 'radicar', 'asignar', 'editarAjenas', 'completar', 'reiterados',
    'exportar', 'reglasAgenda', 'inspecciones', 'cancelarInspeccion', 'pedirCita',
    'cupos', 'observaciones', 'procesosVer', 'procesosGestionar', 'administrar']
};

function puede(key, session) {
  if (arguments.length < 2) {
    try { session = typeof SESSION_V6 !== 'undefined' && SESSION_V6.leer(); }
    catch (e) { return false; }
  }
  if (session == null || session === false) return false;
  // Las funciones puras de Agenda y Buscar aceptan también el antiguo argumento de rol.
  var role = String(typeof session === 'string' ? session : session.rol || '').trim().toUpperCase();
  var permissions = Array.isArray(session.permisos) ? session.permisos
    : PERMISOS_POR_ROL_FRONT[role] || PERMISOS_POR_ROL_FRONT.INSPECTOR;
  // Gestionar procesos incluye mover la carpeta (2026-12-23), también en sesiones de antes de ese permiso.
  return permissions.indexOf(key) !== -1
    || (key === 'carpetas' && permissions.indexOf('procesosGestionar') !== -1);
}

// El radicador ve el universo completo de Buscar en solo lectura, sin prioridad ni Tablero.
function veTodasLasVisitas(session) {
  var role = typeof session === 'string' ? session : session && session.rol;
  return !esRadicador(role) && puede('verTodo', session);
}

// Quién ve la agenda de audiencias entera (igual que _veAudienciasTodas en el servidor): el
// radicador no, salvo que tenga un permiso que la trabaja (2026-12-23).
function veTodasLasAudiencias(session) {
  return veTodasLasVisitas(session) || puede('cupos', session) || puede('observaciones', session)
    || puede('inspecciones', session);
}

// ── Pestañas por persona (2026-12-23, decisión del usuario) ──
// Tres pasos: lo que dan rol y permisos (_accesoBase) − lo que quitó el administrador = lo autorizado
// (screenAccess); − lo que la persona oculta, en su orden = su menú (menuPestanas). Mismas claves que
// PESTANAS_APP en el backend. Administración va aparte: siempre al final.
var PESTANAS = [['home', 'Inicio'], ['mis-visitas', 'Mis visitas'], ['buscar', 'Buscar'], ['agenda', 'Agenda de visitas'],
  ['audiencias', 'Audiencias'], ['procesos', 'Procesos'], ['consulta-norma', 'Norma'], ['tablero', 'Tablero'], ['admin', 'Administración']];
// Con qué empieza el menú de cada rol si la persona no ha guardado su orden (2026-12-29, decisión del usuario);
// las demás siguen en el orden de PESTANAS. En el celular las cuatro primeras son la barra.
var PRIMERAS_PESTANAS = { ADMIN: ['home', 'buscar', 'agenda', 'audiencias'], SUPERVISOR: ['home', 'audiencias', 'procesos', 'buscar'] };
// El permiso que trae cada una; Mis visitas y Norma dependen solo del rol.
var PERMISO_DE_PESTANA = { home: 'verTodo', agenda: 'verTodo', tablero: 'verTodo', audiencias: 'pedirCita',
  procesos: 'procesosVer', admin: 'administrar' };
function _pestanasDe(session, lista) {
  var p = session && session.pestanas;
  return p && Array.isArray(p[lista]) ? p[lista] : [];
}
function pestanaFija(k, rol) { return k === 'buscar' || (k === 'admin' && rol === 'ADMIN'); }

// Las rutas directas y los enlaces entre pantallas miran aquí.
function screenAccess(session) {
  var a = _accesoBase(session);
  _pestanasDe(session, 'quitadas').forEach(function (k) {
    if (pestanaFija(k, session.rol)) return;
    a[k] = false;
    if (k === 'agenda') a.programacion = false;
    if (k === 'audiencias') a.fullHearings = false;
  });
  return a;
}
// El menú: [{k, label, oculta}] en el orden de la persona. Lo que no está en su orden (una pestaña que ganó
// después) entra donde va por defecto. conMisVisitas: quien ve todo solo la tiene si figura en alguna visita.
function menuPestanas(session, conMisVisitas) {
  var a = screenAccess(session), ocultas = _pestanasDe(session, 'ocultas');
  var primeras = PRIMERAS_PESTANAS[session && session.rol] || [];
  var claves = primeras.concat(PESTANAS.map(function (p) { return p[0]; }).filter(function (k) { return k !== 'admin' && primeras.indexOf(k) < 0; }));
  var orden = _pestanasDe(session, 'orden').filter(function (k, i, l) { return claves.indexOf(k) >= 0 && l.indexOf(k) === i; });
  claves.forEach(function (k, i) {
    if (orden.indexOf(k) >= 0) return;
    var previa = claves.slice(0, i).reverse().find(function (x) { return orden.indexOf(x) >= 0; });
    orden.splice(previa ? orden.indexOf(previa) + 1 : 0, 0, k);
  });
  return orden.filter(function (k) {
    return a[k] && (k !== 'mis-visitas' || !veTodasLasVisitas(session) || conMisVisitas);
  }).map(function (k) {
    return { k: k, label: k === 'audiencias' && !a.fullHearings ? 'Citaciones' : PESTANAS.find(function (p) { return p[0] === k; })[1],
      oculta: k !== 'buscar' && ocultas.indexOf(k) >= 0 };
  });
}
// La barra del celular: hasta cinco pestañas van todas; si son más, las cuatro primeras y el resto en «Más».
// Administración nunca va en la barra. `visibles`: el menú sin las ocultas.
function repartirBarra(visibles, conAdmin) {
  var n = !conAdmin && visibles.length <= 5 ? 5 : 4;
  return { barra: visibles.slice(0, n), mas: visibles.slice(n).concat(conAdmin ? [{ k: 'admin', label: 'Administración' }] : []) };
}
// La pantalla con la que abre la app: Inicio o, sin ella, la primera de su menú. «Mis visitas» de quien ve
// todo llega tarde: no se abre sola.
function pantallaInicial(session) {
  var menu = menuPestanas(session, false).filter(function (p) { return !p.oculta; });
  if (menu.some(function (p) { return p.k === 'home'; })) return 'home';
  return menu.length ? menu[0].k : 'buscar';
}

// ── En «Cambiar acceso» ── e = { rol, marcados (permisos efectivos), quitadas, porPestana (permisos que se
// agregaron al marcar una pestaña en esta edición) }.
function _pestanasQueAbre(rol, permisos) {
  var a = _accesoBase({ rol: rol, permisos: permisos });
  return PESTANAS.map(function (p) { return p[0]; }).filter(function (k) { return a[k]; });
}
// Los permisos con los que quedaría: también los que trae otro (cupos trae «Ver todas las visitas»).
function _permisosDeEdicion(e, porRol, catalogo) {
  var plan = planPermisosPersona(e.rol, e.marcados, porRol);
  return permisosEfectivosPersona(e.rol, plan.extra, plan.quitados, porRol, catalogo);
}
function estadoPestana(k, e, porRol, catalogo) {
  var abre = _pestanasQueAbre(e.rol, _permisosDeEdicion(e, porRol, catalogo)).indexOf(k) >= 0;
  var perm = PERMISO_DE_PESTANA[k];
  var posible = abre || (!!perm && _pestanasQueAbre(e.rol, _conPermiso(e, perm, porRol, catalogo)).indexOf(k) >= 0);
  return { on: abre && (pestanaFija(k, e.rol) || e.quitadas.indexOf(k) < 0), fija: abre && pestanaFija(k, e.rol), posible: posible };
}
function _conPermiso(e, perm, porRol, catalogo) {
  var plan = planPermisosPersona(e.rol, clavesPermiso(e.marcados).concat(perm), porRol);
  return permisosEfectivosPersona(e.rol, plan.extra, plan.quitados, porRol, catalogo);
}
// Marcar una pestaña que no tiene agrega el permiso que la trae y deja quitadas las demás que ese permiso
// abriría: se marca una y aparece una. Desmarcarla sin haber guardado devuelve el permiso.
function alternarPestana(k, e, porRol, catalogo) {
  var est = estadoPestana(k, e, porRol, catalogo), perm = PERMISO_DE_PESTANA[k];
  if (est.fija || !est.posible) return e;
  var puestos = clavesPermiso(e.porPestana);
  if (est.on) {
    var quitadas = e.quitadas.filter(function (x) { return x !== k; }).concat(k);
    var sigue = _pestanasQueAbre(e.rol, _permisosDeEdicion(e, porRol, catalogo)).some(function (x) { return PERMISO_DE_PESTANA[x] === perm && quitadas.indexOf(x) < 0; });
    if (puestos.indexOf(perm) < 0 || sigue) return Object.assign({}, e, { quitadas: quitadas });
    var delRol = permisosEfectivosPersona(e.rol, [], [], porRol, catalogo);
    var menos = permisoIncluidoEn(perm, e.marcados) ? e.marcados : alternarPermiso(perm, e.marcados, delRol);
    var quedan = _pestanasQueAbre(e.rol, menos);
    return Object.assign({}, e, { marcados: menos, porPestana: puestos.filter(function (x) { return x !== perm; }),
      quitadas: quitadas.filter(function (x) { return quedan.indexOf(x) >= 0; }) });
  }
  var antes = _pestanasQueAbre(e.rol, _permisosDeEdicion(e, porRol, catalogo));
  var q = e.quitadas.filter(function (x) { return x !== k; });
  if (antes.indexOf(k) >= 0) return Object.assign({}, e, { quitadas: q });
  var mas = _conPermiso(e, perm, porRol, catalogo);
  _pestanasQueAbre(e.rol, mas).forEach(function (x) {
    if (x !== k && antes.indexOf(x) < 0 && q.indexOf(x) < 0) q.push(x);
  });
  return Object.assign({}, e, { marcados: mas, quitadas: q, porPestana: puestos.concat(perm) });
}
// Lo que se guarda: solo quitadas que la persona tendría (si gana la pestaña después, la ve).
function quitadasParaGuardar(e, porRol, catalogo) {
  var abre = _pestanasQueAbre(e.rol, _permisosDeEdicion(e, porRol, catalogo));
  return PESTANAS.map(function (p) { return p[0]; })
    .filter(function (k) { return abre.indexOf(k) >= 0 && !pestanaFija(k, e.rol) && e.quitadas.indexOf(k) >= 0; });
}

function nombrePestana(k) { return (PESTANAS.find(function (p) { return p[0] === k; }) || [k, k])[1]; }

// ── «Hace audiencias» en Equipo (2026-12-23) ──
function mananaIso(hoy) {
  var d = hoy ? new Date(hoy) : new Date();
  d.setDate(d.getDate() + 1);
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
function isoADdmm(iso) { return String(iso || '').split('-').reverse().join('/'); }
// '14:30' → '2:30PM', la forma de los cupos; '' fuera de 7:00 a 18:00.
function hora24ACupo(t) {
  var m = /^(\d{2}):(\d{2})$/.exec(String(t || ''));
  if (!m || +m[1] < 7 || +m[1] * 60 + +m[2] > 18 * 60) return '';
  return (+m[1] % 12 || 12) + ':' + m[2] + (+m[1] < 12 ? 'AM' : 'PM');
}
function _franjasAud(horario) {
  return (horario || []).reduce(function (l, h) { return l.concat(h.dias.map(function (d) { return h.hora + '|' + d; })); }, []).sort();
}
// Nombre y apellido para la agenda: el segundo nombre se salta con cuatro palabras.
function nombreCortoAudiencias(nombre) {
  var t = String(nombre || '').trim().split(/\s+/);
  return titleCaseNombre(t.length >= 4 ? t[0] + ' ' + t[2] : t.slice(0, 2).join(' '));
}
function audienciasParaEditar(u) {
  return { hace: u.haceAudiencias || '', nombre: u.nombreAudiencias || nombreCortoAudiencias(u.nombre),
    horario: (u.horarioAudiencias || []).map(function (h) { return { hora: h.hora, dias: h.dias.slice() }; }),
    desde: mananaIso(), crear: true, eliminar: true };
}
function audienciasCambio(u, v) {
  if (v.hace !== (u.haceAudiencias || '')) return true;
  return v.hace === 'SI' && _franjasAud(v.horario).join() !== _franjasAud(u.horarioAudiencias).join();
}
function audienciasFranjasNuevas(u, v) {
  var antes = u.haceAudiencias === 'SI' ? _franjasAud(u.horarioAudiencias) : [];
  return _franjasAud(v.horario).some(function (f) { return antes.indexOf(f) < 0; });
}
function faltaAudiencias(u, v) {
  if (v.hace && !u.nombreAudiencias && String(v.nombre).trim().split(/\s+/).length < 2) return 'Escribe el nombre y el apellido para la agenda.';
  return v.hace === 'SI' && !_franjasAud(v.horario).length ? 'Marca al menos un día y una hora.' : '';
}
// ['9:00 a. m. · lunes a jueves', …]
function textoHorarioAudiencias(horario) {
  var D = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes'];
  return (horario || []).map(function (h) {
    var d = h.dias.slice().sort(), seguidos = d.length > 2 && d[d.length - 1] - d[0] === d.length - 1;
    return horaBonitaAudiencias(h.hora) + ' · ' + (seguidos ? D[d[0]] + ' a ' + D[d[d.length - 1]] : listaConY(d.map(function (x) { return D[x]; })));
  });
}

function _accesoBase(session) {
  var readOnly = esRadicador(session.rol);
  var overview = veTodasLasVisitas(session);
  var schedule = overview || ['asignar', 'reglasAgenda', 'inspecciones', 'cancelarInspeccion']
    .some(function (key) { return puede(key, session); });
  var hearings = veTodasLasAudiencias(session);
  return {
    home: overview, tablero: overview, agenda: schedule, programacion: schedule,
    audiencias: hearings || puede('pedirCita', session), fullHearings: hearings,
    procesos: puede('procesosVer', session),
    admin: session.rol === 'ADMIN' || puede('administrar', session),
    'mis-visitas': !readOnly && session.rol !== 'SUPERVISOR',
    'nueva-visita': !readOnly && session.rol !== 'SUPERVISOR',
    'consulta-norma': !readOnly, buscar: true
  };
}

// Rol RADICADOR (2026-12-03, decisión del usuario): en la app solo busca casos
// (todos, en solo lectura) y registra PQR; no diligencia, no pide citas ni
// gestiona. Sigue en las listas de visitadores: también va a visitas como
// acompañante y firma el acta. El backend le cierra todo lo demás
// (ACCIONES_RADICADOR en _requireAuth).
function esRadicador(rol) {
  return String(rol || '').trim().toUpperCase() === 'RADICADOR';
}
// Quién puede registrar un radicado nuevo desde Buscar.
function registraRadicados(session) {
  return puede('radicar', session);
}

// Extrae el ID de carpeta Drive desde un link "https://drive.google.com/.../folders/<id>..."
// Antes duplicada de forma idéntica en informe-modal.jsx y buscar.jsx: al concatenar
// el bundle, la segunda declaración pisaba silenciosamente a la primera (mismo scope global).
function extraerIdCarpetaDrive(link) {
  if (!link) return '';
  var m = String(link).match(/folders\/([a-zA-Z0-9_-]+)/);
  return m ? m[1] : '';
}

// Link al PDF de la PQR tal como la radicó el ciudadano (columna
// LINK_PDF_RADICADO de BD VISITAS, que llena la sincronización del módulo de
// priorización desde las carpetas de Drive donde el scraper deja los PDFs).
//
// Se lee por nombre de columna y con variantes toleradas: la hoja lleva años
// recibiendo columnas de distintos flujos y el encabezado exacto no es un
// contrato estable. Devuelve '' cuando no hay PDF — que es lo normal en las
// visitas de oficio (no nacen de una PQR) y en los radicados que el scraper
// nunca alcanzó a descargar.
function linkPdfRadicado(f) {
  if (!f) return '';
  var claves = ['LINK_PDF_RADICADO', 'LINK PDF RADICADO', 'LINK_PDF_PQR'];
  for (var i = 0; i < claves.length; i++) {
    var v = f[claves[i]];
    if (v != null && String(v).trim() !== '') return String(v).trim();
  }
  return '';
}

// ── Coordenadas de BD ─────────────────────────────────────────
// Durante años lat/lon se escribieron en el Sheet como TEXTO
// ("6.345587"). En una hoja cuyo locale toma el punto como separador de
// miles, Sheets lo interpreta al escribirlo y se come el decimal:
// 6.345587 → 6345587. Cada guardado posterior repite la operación
// (6345587 → 6345587000000), y con esas cifras el mapa queda en gris.
// Desde 2026-09-10 se escriben como número (nueva-visita.jsx y
// actualizarCoordenadasEnBD), así que esto solo repara filas viejas:
// se reescala por potencias de 10 hasta caer en el rango de Bello, que
// es lo bastante estrecho para que solo una potencia encaje.
var _RANGO_COORD = { lat: [5.8, 6.8], lon: [-76.5, -75.0] };
function normalizarCoord(v, tipo) {
  var n = parseFloat(String(v == null ? '' : v).replace(',', '.'));
  if (!isFinite(n) || n === 0) return null;
  var r = _RANGO_COORD[tipo === 'lat' ? 'lat' : 'lon'];
  for (var i = 0; i < 15 && (n < r[0] || n > r[1]); i++) n /= 10;
  if (n >= r[0] && n <= r[1]) return n;
  // Fuera de Bello pero geográficamente posible (visita en el límite,
  // dato cargado a mano): se devuelve tal cual, no se inventa nada.
  var orig = parseFloat(String(v).replace(',', '.'));
  return Math.abs(orig) <= (tipo === 'lat' ? 90 : 180) ? orig : null;
}

// Coordenadas escritas como dirección (visitas rurales sin nomenclatura):
// «6°25'33.0"N 75°35'25.0"W», «6° 25´33.0 N 75° 35´25.0 W», «6.3456, -75.5612».
// → { lat, lon } o null. Sin hemisferio la longitud se toma oeste (Bello).
// Solo se acepta lo que cae en el rango de Bello: el texto libre de una
// dirección no debe convertirse en un punto inventado.
function puntoDesdeTextoCoord(texto) {
  var s = String(texto || '');
  if (!s) return null;
  var num = function (x) { return x == null || x === '' ? 0 : parseFloat(String(x).replace(',', '.')); };
  var lat = null, lon = null;
  if (s.indexOf('°') !== -1 || s.indexOf('º') !== -1) {
    var re = /(\d{1,3}(?:[.,]\d+)?)\s*[°º]\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*['´’′]?\s*)?(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:["”″]|['´’′]{2})?\s*)?([NSEWOnsewo])?/g;
    var ms = [], m;
    while ((m = re.exec(s)) && ms.length < 2) ms.push(m);
    if (ms.length < 2) return null;
    var dec = function (g) { return num(g[1]) + num(g[2]) / 60 + num(g[3]) / 3600; };
    var hem = function (g) { return String(g[4] || '').toUpperCase(); };
    lat = dec(ms[0]) * (hem(ms[0]) === 'S' ? -1 : 1);
    lon = dec(ms[1]) * (hem(ms[1]) === 'E' ? 1 : -1);
  } else {
    // Grados, minutos y segundos sin el símbolo de grado («6 21'3,858"N
    // 75 33'28,272"W», visto en BD). Exige los dos hemisferios y que el texto
    // sea solo la coordenada: «CL 29 # 55-22» no debe leerse como punto.
    var g = /^\s*(\d{1,3})\s+(\d{1,2})\s*['´’′]\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:["”″]|['´’′]{2})?\s*([NS])\s*[,;]?\s*(\d{1,3})\s+(\d{1,2})\s*['´’′]\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:["”″]|['´’′]{2})?\s*([EWO])\s*$/i.exec(s);
    if (g) {
      lat = (num(g[1]) + num(g[2]) / 60 + num(g[3]) / 3600) * (g[4].toUpperCase() === 'S' ? -1 : 1);
      lon = (num(g[5]) + num(g[6]) / 60 + num(g[7]) / 3600) * (g[8].toUpperCase() === 'E' ? 1 : -1);
    } else {
      var d = /^\s*(-?\d{1,2}\.\d{3,})\s*[,;\s]\s*(-?\d{2,3}\.\d{3,})\s*$/.exec(s);
      if (!d) {
        // Decimales con hemisferio o el punto repetido («6.361722N, -75.573306W//
        // 6.361481N, -75.573305W»): vale si el texto no trae nada más.
        var p = _partirCoordTexto(s);
        return p && !p.resto ? p.punto : null;
      }
      lat = parseFloat(d[1]);
      lon = -Math.abs(parseFloat(d[2]));
    }
  }
  if (!isFinite(lat) || !isFinite(lon)) return null;
  if (lat < _RANGO_COORD.lat[0] || lat > _RANGO_COORD.lat[1] ||
      lon < _RANGO_COORD.lon[0] || lon > _RANGO_COORD.lon[1]) return null;
  return { lat: lat, lon: lon };
}

// ══════════════════════════════════════════════════════════════
// Navegación con memoria (2026-12-23, pedido del usuario: «cómo se vuelve al
// punto anterior cuando se toque algo»). Tres reglas para toda la app:
//   1. «Atrás» retrocede un nivel: cierra lo que esté abierto encima (ficha,
//      hoja, diálogo, menú) antes de salir de la pantalla.
//   2. Cada entrada del historial guarda cómo quedó su pantalla (`estado`).
//      Al volver se repone; una navegación nueva empieza limpia.
//   3. Lo escrito sin guardar no se descarta sin preguntar.
// Vive en memoria. Al recargar la página se repone la pantalla y el caso donde
// estaba: app.jsx guarda uno solo (sitioParaGuardar) y lo devuelve a `iniciar`.
//
// Con algo abierto hay UNA entrada extra en el historial (`cuCapa`), sin
// importar cuántas capas haya. Cerrar con la × no toca el historial: la
// entrada extra se reutiliza o se salta sola en el siguiente «atrás». Así no
// hay un history.back() compitiendo con la navegación que dispara el cierre.
// ══════════════════════════════════════════════════════════════
function crearNavApp(h, confirmar, limpia) {
  // `limpia()`: la dirección sin los filtros de un enlace; una pantalla nueva no los hereda.
  var url = limpia || function () { return undefined; };
  var base = Date.now().toString(36) + '-', n = 0;
  var entradas = [], pos = 0, extra = false, capas = [], guardas = [], alSalir = [], ficha = null, directo = false;
  function nueva(k) { return { id: base + (++n), k: k, estado: {} }; }
  function marca(e, capa) { return Object.assign({ cuPantalla: e.k, cuId: e.id }, capa ? { cuCapa: true } : null); }
  function capturar() {
    var e = entradas[pos];
    alSalir.forEach(function (f) { Object.assign(e.estado, f() || {}); });
  }
  function ponerExtra() {
    if (extra) return;
    h.pushState(marca(entradas[pos], true), '');
    extra = true;
  }
  // Lo que el navegador tenía arriba antes de arrancar: tras una recarga es la
  // entrada de la carga anterior (con `cuCapa` si había algo abierto).
  var previo = null;
  try { previo = h.state || null; } catch (e) { previo = null; }
  var nav = {
    // La primera pantalla, o la que queda tras iniciar sesión. Con `repuesta`
    // ({ id, k, estado }, de sitioGuardado) la única entrada es esa, con su id;
    // si arriba había una capa, la entrada extra sigue en el historial y esta es la suya.
    iniciar: function (k, repuesta) {
      entradas = [repuesta ? { id: repuesta.id, k: repuesta.k, estado: repuesta.estado || {} } : nueva(k)];
      pos = 0; ficha = null;
      extra = !!(repuesta && previo && previo.cuCapa);
      h.replaceState(marca(entradas[0], extra), '');
    },
    previo: previo,
    actual: function () { return entradas[pos]; },
    // «Volver a …»: a la pantalla anterior, aunque haya algo desplegado.
    volver: function () { directo = true; h.back(); },
    anterior: function () { return entradas[pos - 1] || null; },
    // A otra pantalla. Lo que había «adelante» se descarta.
    ir: function (k) {
      capturar();
      if (ficha && ficha.destino === k) entradas[pos].estado.ficha = ficha.idx;
      ficha = null;
      entradas = entradas.slice(0, pos + 1).concat([nueva(k)]);
      pos++;
      // La entrada extra de una capa ya cerrada se vuelve la de la pantalla nueva.
      if (extra) h.replaceState(marca(entradas[pos]), '', url()); else h.pushState(marca(entradas[pos]), '', url());
      extra = false;
    },
    // La ficha de una visita se cierra al ir a otra pantalla: se repone al volver.
    dejarFicha: function (idx, destino) { ficha = idx != null ? { idx: idx, destino: destino } : null; },
    // popstate. → null si ya quedó atendido (una capa, una entrada extra), o la entrada a la que se quiere ir.
    pop: function (estado) {
      var st = estado || {}, e = entradas[pos];
      if (st.cuCapa && !extra) { h.back(); return null; }   // «adelante» sobre una capa que ya no existe
      if (extra) {
        extra = false;
        // Sin mirar en qué entrada cayó: la pregunta de salida se abre cuando el navegador ya retrocedió.
        if (capas.length && !directo) { nav.cerrarCapa(); return null; }
        if (st.cuId === e.id) { h.back(); return null; }
      } else if (st.cuId === e.id) return null;
      extra = false; directo = false;
      var i = entradas.findIndex(function (x) { return x.id === st.cuId; });
      return i >= 0 ? entradas[i] : Object.assign(nueva(st.cuPantalla || 'home'), { ajena: true });
    },
    // Se confirmó la salida: la entrada pasa a ser la actual.
    aceptar: function (entrada) {
      capturar();
      if (entrada.ajena) { delete entrada.ajena; entradas = [entrada]; pos = 0; h.replaceState(marca(entrada), ''); }
      else {
        pos = entradas.indexOf(entrada);
        // La pregunta de salida dejó su entrada extra encima: queda como extra de esta pantalla.
        if (extra) h.replaceState(marca(entrada, true), '');
      }
    },
    // No se quiso salir: vuelve la entrada que el navegador acaba de consumir.
    reponer: function () { if (extra) h.replaceState(marca(entradas[pos]), ''); else h.pushState(marca(entradas[pos]), ''); extra = false; },
    // Algo abierto encima. `cerrar` lo cierra; `sucia` (opcional) dice si hay algo escrito sin guardar.
    // `vista`: un paso dentro de la pantalla (el mes del que se vino); Esc no lo deshace.
    // Mientras se envía, la hoja de arriba no se cierra (×, velo, Esc ni atrás): se perdería el error.
    // → la función que la suelta. Un paso de la pantalla (`vista`) no se retiene.
    retener: function () {
      var c = capas[capas.length - 1], suelta = false;
      if (!c || c.vista) return function () {};
      c.retenida = (c.retenida || 0) + 1;
      return function () { if (!suelta) { suelta = true; c.retenida--; } };
    },
    abrirCapa: function (cerrar, sucia, vista) {
      var c = { cerrar: cerrar, sucia: sucia, vista: vista };
      capas.push(c);
      ponerExtra();
      return {
        // Su ×: la cierra a ella y a lo que tenga encima, preguntando una sola vez.
        cerrar: async function () {
          var i = capas.indexOf(c);
          if (capas.slice(Math.max(i, 0)).some(function (x) { return x.retenida; })) return;
          var hay = i >= 0 && capas.slice(i).some(function (x) { return x.sucia && x.sucia(); });
          if (i >= 0 && (!hay || await confirmar())) c.cerrar();
        },
        fuera: function () { var i = capas.indexOf(c); if (i >= 0) capas.splice(i, 1); } };
    },
    // Nada abierto encima ni escrito sin guardar.
    // ¿Hay algo escrito sin guardar, en la pantalla o en lo que esté abierto encima?
    escrito: function () { return guardas.concat(capas.map(function (c) { return c.sucia; })).some(function (f) { return f && f(); }); },
    quieta: function () { return !capas.length && !guardas.some(function (f) { return f && f(); }); },
    hayCapa: function () { return capas.length > 0 && !capas[capas.length - 1].vista; },
    // La de más arriba; si tiene algo escrito, pregunta antes.
    cerrarCapa: async function () {
      var c = capas[capas.length - 1];
      if (!c) return;
      if (!c.retenida && (!c.sucia || !c.sucia() || await confirmar())) { if (capas.indexOf(c) >= 0) c.cerrar(); }
      // Si debajo quedan más, «atrás» debe seguir cerrándolas.
      setTimeout(function () { if (capas.length) ponerExtra(); }, 0);
    },
    guardar: function (sucia) { guardas.push(sucia); return function () { guardas.splice(guardas.indexOf(sucia), 1); }; },
    antesDeSalir: function (f) { alSalir.push(f); return function () { alSalir.splice(alSalir.indexOf(f), 1); }; },
    // ¿Se puede dejar la pantalla? Los formularios que no son capa (registrar, editar datos) y los que sí.
    puedeSalir: async function (destino) {
      var hay = guardas.concat(capas.map(function (c) { return c.sucia; })).some(function (f) { return f && f(destino); });
      return !hay || !!(await confirmar());
    }
  };
  nav.iniciar('home');
  return nav;
}

// Dónde estaba al recargar (2026-12-28). Solo cruzan las claves de esta lista y
// solo con su tipo: el resto (el contexto del formulario, la ficha por _idx…)
// no. `prc_mano` en la entrada es { current } y guardado, sí/no.
function _sitioOtraConsulta(estado) {
  var f = estado.prc_filtro, c = estado.prc_consulta;
  return (!!f && f.tipo !== 'Proceso') || !!(c && c.current);   // oficios, visitas…: al volver se abriría otro expediente
}
function _sitioEstado(estado, alGuardar) {
  var out = {};
  ['home_modo', 'bq_q', 'bq_sel', 'prc_sel', 'prc_q'].forEach(function (c) { if (typeof estado[c] === 'string') out[c] = estado[c]; });
  // El caso que se veía: si un filtro escondió el elegido, la pantalla muestra otro.
  if (alGuardar && estado.prc_visto && typeof estado.prc_visto.current === 'string') out.prc_sel = estado.prc_visto.current;
  if (/^v2:/.test(out.bq_sel || '')) delete out.bq_sel;   // lleva el número de fila, que no identifica una visita
  if (typeof estado.prc_oculta === 'boolean') out.prc_oculta = estado.prc_oculta;
  var mano = alGuardar ? estado.prc_mano && estado.prc_mano.current : estado.prc_mano;
  if (typeof mano === 'boolean') out.prc_mano = alGuardar ? mano : { current: mano };
  if (alGuardar && _sitioOtraConsulta(estado)) {
    Object.keys(out).forEach(function (c) { if (c.indexOf('prc_') === 0) delete out[c]; });
  }
  return out;
}
// → lo que se guarda en sessionStorage, o null sin `actual` o sin `expira` (la sesión).
// En el formulario queda la pantalla anterior con el id de esta entrada: el
// formulario tiene su propio borrador.
function sitioParaGuardar(actual, anterior, idVisita, expira) {
  if (!actual || !expira) return null;
  var k = actual.k, estado = _sitioEstado(actual.estado || {}, true), visita = idVisita || '';
  if (k === 'nueva-visita') { k = anterior ? anterior.k : 'home'; estado = {}; visita = ''; }
  return { v: 1, expira: String(expira), id: actual.id, k: k, estado: estado, visita: visita };
}
// → { id, k, estado, visita } para `iniciar(k, repuesta)`, o null: no es JSON, no
// es la versión 1, la sesión cambió (expira), no había entrada arriba o es otra.
function sitioGuardado(texto, expira, previo) {
  var o = null;
  try { o = JSON.parse(texto); } catch (e) { return null; }
  if (!o || typeof o !== 'object' || o.v !== 1 || o.expira !== String(expira)) return null;
  if (!previo || previo.cuId !== o.id || typeof o.k !== 'string') return null;
  return { id: o.id, k: o.k, estado: _sitioEstado(o.estado || {}, false), visita: typeof o.visita === 'string' ? o.visita : '' };
}

// Dirección para PINTAR en listas y tarjetas: si el texto es una coordenada
// dentro de Bello se dice «Punto GPS» (la coordenada cruda no cabe en una
// fila y no dice nada al inspector; el title conserva el texto original).
// Solo presentación: búsqueda, Maps y payloads siguen usando la dirección
// tal cual. No toca ''/null: el texto por defecto lo pone quien llama.
function direccionVisible(dir) {
  if (!dir) return dir;
  if (puntoDesdeTextoCoord(dir)) return 'Punto GPS';
  // Coordenada al comienzo y texto después («6.326444-75 538885 PREDIO EPM
  // TANQUE MACHADO»): se dice «Punto GPS» y se deja el texto, que sí orienta.
  var p = _partirCoordTexto(dir);
  return p ? 'Punto GPS' + (p.resto ? ' · ' + p.resto : '') : dir;
}

// La dirección y el barrio por separado, sin decirlo dos veces: «CL 49A # 43-71 - Niquía» con
// barrio Niquía → { dir: 'CL 49A # 43-71', barrio: 'Niquía' }. Solo se quita del final y si no
// es un número (sería la placa); en cualquier otro caso se dicen los dos. Solo para mostrar.
function direccionYBarrio(dir, barrio) {
  var d = String(dir || '').trim(), b = String(barrio || '').trim();
  if (!d || !b || !/[a-záéíóúñ]/i.test(b)) return { dir: d, barrio: b };
  var plano = function (t) { return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim(); };
  var m = /^(.*\S)\s*(?:\s-|[,·])\s*([^,·]+)$/.exec(d);
  return { dir: m && plano(m[2]) === plano(b) ? m[1] : d, barrio: b };
}

// La dirección como la dice la ficha: además, la «N» suelta de los registros
// viejos se lee como numeral («CL 40 N 59DD 23» → «CL 40 # 59DD-23»). Aparte
// de direccionVisible a propósito: esa también sirve para comparar y reservar
// en Audiencias (casoDeVisitaAudiencias). No cambia lo guardado.
function direccionFicha(dir) {
  var txt = direccionVisible(dir);
  if (typeof txt !== 'string' || txt !== dir) return txt;
  // Placa sin guion («CL 24A # 58DD 67»): también se completa.
  if (txt.indexOf('#') !== -1) return txt.replace(/^([^#]*#\s*\d+[a-z]*)\s+(\d+[a-z]*)(?=\s|$)/i, '$1-$2');
  // Solo vías urbanas con placa completa: una N sin placa puede ser norte.
  var upper = txt.trim().toUpperCase();
  if (!_VIAS_DIR.some(function(via) { return via[0].test(upper); })) return txt;
  return txt.replace(/^(\s*[a-z]+\.?\s+\d+[a-z]*)\s+N(?:\s+|(?:[°º]|(?:ro|o)\.?)\s*)(\d+[a-z]*)(?:\s*-\s*|\s+)(\d+[a-z]*)\b/i,
    '$1 # $2-$3');
}

// Coordenada en grados decimales al comienzo de un texto, como la escriben a
// mano: hemisferio pegado («6.361722N, -75.573306W»), longitud con espacio
// en vez de punto («6.326444-75 538885»), el punto repetido tras «//».
// → { punto: { lat, lon }, resto } o null. resto = lo que queda sin las
// coordenadas ni los separadores ('' si no queda nada). Solo vale dentro de
// Bello y con ≥ 3 decimales en cada número: «CL 6 # 5-30» no es un punto.
var _RE_COORD_INICIO = /^\s*(-?\d{1,2}[.,]\d{3,})\s*°?\s*([NS])?\s*[,;\/\s]*\s*(-?\d{2,3})(?:[.,]|\s+)(\d{3,})\s*°?\s*([WOE])?(?![A-Za-z0-9])/i;
function _partirCoordTexto(texto) {
  var s = String(texto || '');
  var m = _RE_COORD_INICIO.exec(s);
  if (!m) return null;
  var lat = parseFloat(m[1].replace(',', '.')) * (String(m[2] || '').toUpperCase() === 'S' ? -1 : 1);
  var lon = Math.abs(parseFloat(m[3] + '.' + m[4])) * (String(m[5] || '').toUpperCase() === 'E' ? 1 : -1);
  if (!isFinite(lat) || !isFinite(lon)) return null;
  if (lat < _RANGO_COORD.lat[0] || lat > _RANGO_COORD.lat[1] ||
      lon < _RANGO_COORD.lon[0] || lon > _RANGO_COORD.lon[1]) return null;
  var resto = s.slice(m[0].length);
  // Más puntos repetidos detrás («// 6.361481N, -75.573305W»).
  for (var i = 0; i < 5; i++) {
    var r = resto.replace(/^[\s,;\/\-–]+/, '');
    var m2 = _RE_COORD_INICIO.exec(r);
    if (!m2) break;
    resto = r.slice(m2[0].length);
  }
  resto = resto.replace(/^[\s,;\/\-–·.]+/, '').replace(/\s+$/, '');
  return { punto: { lat: lat, lon: lon }, resto: resto };
}

// ── Numeración de visitas de un radicado (Buscar) ─────────────
// Una fila PENDIENTE es la queja sin atender, no una visita: sale con
// n = null y nunca lleva el rótulo "Visita N de M". Solo ASIGNADO,
// INICIADO y COMPLETADO son visitas reales y se numeran.
// El N° VISITA explícito de BD se respeta tal cual; a las filas sin
// número (migradas de V2) se les asigna el primer número libre del
// radicado — nunca posición+1 a ciegas, que duplicaba números cuando
// otra fila ya traía el suyo.
// El estado se lee SOLO por nombre de columna ('ESTADO VISITA'), nunca
// por índice: insertar una columna en el Sheet no debe cambiar la lectura.
var _ESTADOS_VISITA_REAL = { ASIGNADO: 1, INICIADO: 1, COMPLETADO: 1 };

// Normalización local de estado (misma regla que normalizarEstado de
// api.js, que no está cargada en Node al correr los tests).
function _normEstadoVisitaBD(s) {
  return (s || '').toString().toUpperCase()
    .replace(/[ÁÀÄ]/g, 'A').replace(/[ÉÈË]/g, 'E').replace(/[ÍÌÏ]/g, 'I')
    .replace(/[ÓÒÖ]/g, 'O').replace(/[ÚÙÜ]/g, 'U').trim();
}

// filas: array de filas de BD VISITAS del mismo radicado (con _idx).
// Devuelve [{ f, n }] ordenado por n (las no-visitas al final, desempate
// por _idx): n = número de visita o null si la fila no es visita real.
function numerarVisitasRadicado(filas) {
  if (!Array.isArray(filas)) return [];
  var conN = filas.map(function(f) {
    return {
      f: f,
      esVisita: !!_ESTADOS_VISITA_REAL[_normEstadoVisitaBD(f['ESTADO VISITA'])],
      n: parseInt(f['N° VISITA'] || f['N VISITA'] || 0, 10) || 0,
    };
  });
  // Números ya ocupados explícitamente por otra fila del radicado.
  var usados = {};
  conN.forEach(function(x) { if (x.esVisita && x.n > 0) usados[x.n] = true; });
  // A las visitas sin número: primer número libre, en orden de creación
  // (_idx = fila del Sheet), para que el resultado no dependa del orden
  // en que lleguen las filas.
  var libre = 1;
  conN.slice().sort(function(a, b) { return (a.f._idx || 0) - (b.f._idx || 0); })
    .forEach(function(x) {
      if (!x.esVisita) { x.n = null; return; }
      if (x.n > 0) return;
      while (usados[libre]) libre++;
      x.n = libre; usados[libre] = true;
    });
  conN.sort(function(a, b) {
    var na = a.n == null ? Infinity : a.n, nb = b.n == null ? Infinity : b.n;
    return (na - nb) || ((a.f._idx || 0) - (b.f._idx || 0));
  });
  return conN.map(function(x) { return { f: x.f, n: x.n }; });
}

// ── Normalización de direcciones urbanas ───────────────────────
// Objetivo: que BD guarde siempre `CL 50 # 32-10` / `CR 50 # 32-10` y no las
// diez grafías que hoy conviven (CALLE, CLL, Cra., No., N°, sin separador).
//
// NO afecta la búsqueda de carpetas en Drive: `_normDir` del backend
// normaliza LAS DOS partes que compara (el nombre entrante y el de la carpeta
// existente) y ahí el `#` y la palabra completa se descartan igual, así que
// `CALLE 50 # 32-10` y `CL 50 # 32-10` producen la misma clave `CL 50 32-10`.
// Por eso se puede reescribir la dirección sin que ninguna carpeta se pierda.
//
// Se aplica SOLO a direcciones urbanas reconocibles: si no empieza por un tipo
// de vía conocido (caso rural: veredas, sectores, referencias) se devuelve tal
// cual. Mejor dejarla intacta que inventarle una forma.
var _VIAS_DIR = [
  [/^(CL|CLL|CLLE|CALLE)\b\.?/, 'CL'],
  [/^(CR|CRA|CRRA|KR|KRA|CARRERA)\b\.?/, 'CR'],
  [/^(DG|DIAG|DIAGONAL)\b\.?/, 'DG'],
  [/^(TV|TRANS|TRANSV|TRANSVERSAL)\b\.?/, 'TV'],
  [/^(AV|AVE|AVENIDA)\b\.?/, 'AV'],
  [/^(CQ|CIRCULAR)\b\.?/, 'CQ'],
];
function normalizarDireccion(dir) {
  var s = (dir == null ? '' : String(dir)).trim().toUpperCase().replace(/\s+/g, ' ');
  if (!s) return '';
  var via = null;
  for (var i = 0; i < _VIAS_DIR.length; i++) {
    if (_VIAS_DIR[i][0].test(s)) {
      via = _VIAS_DIR[i][1];
      s = s.replace(_VIAS_DIR[i][0], '').trim();
      break;
    }
  }
  if (!via) return (dir == null ? '' : String(dir)).trim();  // rural u otra cosa: no tocar
  // Separador único `#`. `No.`, `Nro`, `N°` y el guion suelto entre los dos
  // tramos son la misma cosa escrita distinto. Solo antes de un número:
  // «(NO EXISTE)» es texto, no separador.
  s = s.replace(/\b(NO|NRO|NUM|NUMERO)\b\.?(?=\s*\d)/g, '#')
       .replace(/[N#]\s*[°º]/g, '#')
       .replace(/[°º]/g, '#')
       .replace(/#+/g, '#');
  // Un `#` como mucho: si no hay ninguno, se pone donde arranca el segundo
  // tramo numérico (`CL 50 32-10` → `CL 50 # 32-10`).
  if (s.indexOf('#') === -1) s = s.replace(/^(\S+)\s+(\d)/, '$1 # $2');
  s = s.replace(/\s*#\s*/, ' # ').replace(/\s+/g, ' ').trim();
  // Placa sin guion: dos números puros seguidos tras el `#` (`# 32 10`,
  // `# 32 10 INT 201`) se unen con guion. Solo dígitos puros: `32A 10`,
  // `32 BIS 10`, `32 SUR 10` y `# 3210` quedan intactos. Idempotente (un
  // solo reemplazo, sin `g`: `32-10` ya no calza en el patrón).
  s = s.replace(/(#\s*)(\d+)\s+(\d+)(?=\s|$)/, '$1$2-$3');
  return (via + ' ' + s).trim();
}

// ¿La dirección amerita la confirmación explícita del inspector («¿Es
// correcta?») antes del primer guardado? Solo para direcciones urbanas con
// formato reconocible: el rural (veredas, referencias, coordenadas) no tiene
// forma canónica que validar, así que no se le pregunta. La consume
// nueva-visita.jsx para la fila de confirmación y el bloqueo en guardar().
function direccionRequiereConfirmar(dir, comuna, barrio) {
  const s = (dir == null ? '' : String(dir)).trim();
  if (!s) return false;
  // En el formulario la comuna rural es 'Vereda'; 'RURAL' por datos viejos.
  var c = String(comuna || '').trim().toUpperCase();
  if (c === 'RURAL' || c === 'VEREDA') return false;
  if (/^VDA\./i.test(String(barrio || '').trim())) return false;
  // Coordenadas pegadas en el campo: no es una dirección para normalizar.
  if (/-?\d{1,2}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/.test(s)) return false;
  return _VIAS_DIR.some(function(e) { return e[0].test(s.toUpperCase()); });
}

// Clave para BUSCAR por dirección, no para guardar: tipo de vía unificado y
// sin ningún separador. El inspector teclea `CL 50 # 32 10`, `50 32-10` o
// `# 3210` y en BD está `CALLE 50 # 32-10`: todas dan `CL503210` / `503210`,
// que se comparan con includes. Cubre las filas viejas sin tocar la BD.
function claveBusquedaDireccion(dir) {
  return normalizarDireccion(dir).toUpperCase().replace(/[^0-9A-Z]/g, '');
}

// ── Ubicación del predio: dirección + GPS + catastro ───────────
// Plan: docs/PLAN_2026-09-29_ubicacion-predio.md (raíz de PROYECTO CODE).
// Lógica pura, sin catastro.json ni Maps: api.js arma el índice y el
// formulario pinta; lo que decide si la dirección y el GPS son el mismo
// predio vive aquí para poder probarlo con node.

// Tipos de vía que aparecen en catastro y en BD. Mismo criterio que
// _VIAS_DIR (catastro además escribe KR).
var _VIAS_CAT = [
  [/^(CL|CLL|CLLE|CALLE)\b\.?/, 'CL'],
  [/^(CR|CRA|CRRA|KR|KRA|CARRERA)\b\.?/, 'CR'],
  [/^(DG|DIAG|DIAGONAL)\b\.?/, 'DG'],
  [/^(TV|TRANS|TRANSV|TRANSVERSAL)\b\.?/, 'TV'],
  [/^(AV|AVE|AVENIDA)\b\.?/, 'AV'],
  [/^(CQ|CIRCULAR)\b\.?/, 'CQ'],
];
// Tipos de unidad: catastro escribe `AP 402`, `IN 148`, `CA 48`, `PI1`; el
// inspector `APTO 402`, `INT 148`, `CASA 48`.
var _UNIDADES_CAT = [
  [/\b(APTO|APARTAMENTO)\b\.?/g, 'AP'],
  [/\b(INT|INTERIOR)\b\.?/g, 'IN'],
  [/\b(CA|CASA)\b\.?/g, 'CS'],
  [/\b(LOCAL)\b\.?/g, 'LC'],
  [/\b(PISO)\b\.?/g, 'PI'],
  [/\b(TORRE)\b\.?/g, 'TO'],
  [/\b(BLOQUE)\b\.?/g, 'BL'],
];

// Clave para cruzar una dirección con las de catastro. Devuelve null si no se
// reconoce (rural, referencias, sin placa). Ejemplos:
//   'CL 54A N 45-85 AP 402'  (catastro)  → base 'CL|54A|45|85', unidad 'AP402'
//   'CALLE 54 A # 45-085'    (inspector) → base 'CL|54A|45|85', unidad ''
// `cuadra` = base sin el último número: la usa la búsqueda aproximada
// (placas cercanas en la misma cuadra). Sin ceros a la izquierda: la BD trae
// `45-085` y catastro `45-85`.
function claveDireccionCatastro(dir) {
  var s = (dir == null ? '' : String(dir))
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/\s+/g, ' ').trim();
  // `12 - CR 50 # 32-10 …`: consecutivo pegado delante (visto en BD); se
  // descarta si detrás viene texto.
  s = s.replace(/^\d+\s*-\s*(?=[A-Z])/, '');
  var via = null;
  for (var i = 0; i < _VIAS_CAT.length; i++) {
    if (_VIAS_CAT[i][0].test(s)) {
      via = _VIAS_CAT[i][1];
      s = s.replace(_VIAS_CAT[i][0], '').trim();
      break;
    }
  }
  if (!via) return null;
  // Separador único `#`: catastro usa `N`, el inspector `#`, `No.`, `N°`.
  s = s.replace(/[N#]\s*[°º]/g, ' # ').replace(/[°º]/g, ' # ')
       .replace(/\b(N|NO|NRO|NUM|NUMERO)\b\.?/g, ' # ')
       .replace(/#(\s*#)+/g, '#');
  var izq, der;
  var k = s.indexOf('#');
  if (k >= 0) {
    izq = s.slice(0, k); der = s.slice(k + 1);
  } else {
    // Sin separador: `CL 50 32-10`, `CR 66BB 55-51`. Corta antes del segundo número.
    var m = s.match(/^(\d+\s*[A-Z]{0,2}(?:\s*BIS)?(?:\s*[A-Z])?)\s+(\d.*)$/);
    if (!m) return null;
    izq = m[1]; der = m[2];
  }
  var vm = izq.trim().match(/^(\d+)\s*([A-Z]{0,2})\s*(BIS)?\s*([A-Z]?)$/);
  if (!vm) return null;
  var pm = der.trim().match(/^(\d+)\s*([A-Z]{0,2})\s*(BIS)?\s*[-\s]\s*(\d+)\s*(.*)$/);
  if (!pm) return null;
  var numVia = String(parseInt(vm[1], 10)) + vm[2] + (vm[3] || '') + vm[4];
  var placa1 = String(parseInt(pm[1], 10)) + pm[2] + (pm[3] || '');
  var placa2 = parseInt(pm[4], 10);
  var cuadra = via + '|' + numVia + '|' + placa1;
  var resto = pm[5] || '';
  for (var u = 0; u < _UNIDADES_CAT.length; u++) {
    resto = resto.replace(_UNIDADES_CAT[u][0], _UNIDADES_CAT[u][1]);
  }
  return {
    base: cuadra + '|' + placa2,
    cuadra: cuadra,
    placa: placa2,
    unidad: resto.replace(/[^0-9A-Z]/g, ''),
  };
}

// Dirección con el formato de la app a partir de la clave de catastro:
// 'CL|54A|45|85' → 'CL 54A # 45-85'. La usa «Usar el del punto» para ofrecer
// la dirección que catastro tiene para el predio donde está el pin.
function direccionDesdeClave(base) {
  var p = String(base || '').split('|');
  if (p.length !== 4) return '';
  var sep = function (t) { return t.replace(/BIS/, ' BIS'); };
  return p[0] + ' ' + sep(p[1]) + ' # ' + sep(p[2]) + '-' + p[3];
}

// Claves de la misma cuadra con placa a ±rango, de la más cercana a la más
// lejana (`45-85` → `45-84`, `45-86`, `45-83`…). La búsqueda aproximada solo
// ofrece candidatos: nunca se preseleccionan.
function clavesCercanasCatastro(clave, rango) {
  if (!clave) return [];
  var r = rango == null ? 10 : rango;
  var out = [];
  for (var d = 1; d <= r; d++) {
    if (clave.placa - d >= 0) out.push({ base: clave.cuadra + '|' + (clave.placa - d), dif: d });
    out.push({ base: clave.cuadra + '|' + (clave.placa + d), dif: d });
  }
  return out;
}

// Entre los candidatos de la búsqueda aproximada (placa inexistente en
// catastro), el vecino más probable: primero el del MISMO costado de la vía
// (misma paridad de placa: pares a un lado, impares al otro), y dentro de él
// el de placa más cercana. `DG 58 # 45-16` no existe → `45-14` (par, dif 2)
// antes que `45-15` (impar, dif 1), que está en la acera de enfrente.
// Lo usa Consulta norma para ubicar el pin; el formulario no preselecciona.
function terrenoVecinoPreferido(clave, terrenos) {
  if (!clave || !terrenos || !terrenos.length) return null;
  var par = clave.placa % 2;
  var mejor = null, mejorPeso = Infinity;
  terrenos.forEach(function (t) {
    var ct = claveDireccionCatastro(t.direccion);
    var dif = ct && ct.cuadra === clave.cuadra ? Math.abs(ct.placa - clave.placa) : (t.dif || 99);
    var otroLado = ct && ct.cuadra === clave.cuadra ? (ct.placa % 2 !== par) : true;
    var peso = (otroLado ? 1000 : 0) + dif;
    if (peso < mejorPeso) { mejorPeso = peso; mejor = t; }
  });
  return mejor;
}

// ¿La unidad que escribió el inspector es la de esta ficha? Catastro suele
// agregar el piso (`AP 102 PI2`) que el inspector no escribe (`APTO 102`):
// calza si la de catastro empieza por la del inspector y lo que sigue es otra
// etiqueta (letra), nunca otro dígito (`AP10` no es `AP102`).
// Solo el número (`CR 62 52-27 (129)`): vale con cualquier tipo de catastro
// (`IN 129`, `AP 129`).
function unidadCatastroCalza(unidadCatastro, unidadInspector) {
  var c = String(unidadCatastro || ''), u = String(unidadInspector || '');
  if (!u || !c) return false;
  if (/^\d+$/.test(u)) c = c.replace(/^[A-Z]+/, '');
  if (c === u) return true;
  return c.indexOf(u) === 0 && /^[A-Z]/.test(c.slice(u.length));
}

// Anillos en el formato de catastro.json: [[lat, lon], ...].
function puntoEnAnillo(lat, lon, anillo) {
  var dentro = false;
  for (var i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    var ai = anillo[i], aj = anillo[j];
    if (((ai[0] > lat) !== (aj[0] > lat)) &&
        (lon < (aj[1] - ai[1]) * (lat - ai[0]) / (aj[0] - ai[0]) + ai[1])) {
      dentro = !dentro;
    }
  }
  return dentro;
}

// Metros del punto al borde más cercano del anillo (0 si está dentro).
// Proyección equirectangular local: a escala de un predio el error es de
// milímetros, y así no depende de turf (que se carga lazy solo para POT).
function distanciaPuntoAnilloM(lat, lon, anillo) {
  if (!anillo || anillo.length < 3) return Infinity;
  if (puntoEnAnillo(lat, lon, anillo)) return 0;
  var kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110540;
  var mejor = Infinity;
  for (var i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    var ax = (anillo[j][1] - lon) * kx, ay = (anillo[j][0] - lat) * ky;
    var bx = (anillo[i][1] - lon) * kx, by = (anillo[i][0] - lat) * ky;
    var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    var t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
    var d = Math.sqrt(Math.pow(ax + t * dx, 2) + Math.pow(ay + t * dy, 2));
    if (d < mejor) mejor = d;
  }
  return mejor;
}

// Un punto garantizado DENTRO del anillo, para poner el pin en el predio de
// la dirección. El centroide sirve casi siempre; en un lote en L o en U cae
// afuera, y entonces se toma el centro del tramo más ancho de la horizontal
// que pasa por él. Devuelve [lat, lon].
function puntoInteriorAnillo(anillo) {
  if (!anillo || !anillo.length) return null;
  // Relativo al primer vértice: con coordenadas absolutas (−75,56 × 6,33)
  // la fórmula resta productos de ~480 para obtener áreas de ~1e-8 y el
  // centroide se corre metros.
  var oLat = anillo[0][0], oLon = anillo[0][1];
  var a = 0, cx = 0, cy = 0;
  for (var i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    var xj = anillo[j][1] - oLon, yj = anillo[j][0] - oLat;
    var xi = anillo[i][1] - oLon, yi = anillo[i][0] - oLat;
    var f = xj * yi - xi * yj;
    a += f;
    cx += (xj + xi) * f;
    cy += (yj + yi) * f;
  }
  var lat0, lon0;
  if (Math.abs(a) > 1e-18) {
    lon0 = oLon + cx / (3 * a); lat0 = oLat + cy / (3 * a);
  } else {
    lat0 = 0; lon0 = 0;
    anillo.forEach(function (p) { lat0 += p[0]; lon0 += p[1]; });
    lat0 /= anillo.length; lon0 /= anillo.length;
  }
  if (puntoEnAnillo(lat0, lon0, anillo)) return [lat0, lon0];
  var cortes = [];
  for (var m = 0, n = anillo.length - 1; m < anillo.length; n = m++) {
    var p = anillo[m], q = anillo[n];
    if ((p[0] > lat0) !== (q[0] > lat0)) {
      cortes.push(p[1] + (lat0 - p[0]) * (q[1] - p[1]) / (q[0] - p[0]));
    }
  }
  cortes.sort(function (x, y) { return x - y; });
  var mejor = null, ancho = -1;
  for (var c = 0; c + 1 < cortes.length; c += 2) {
    if (cortes[c + 1] - cortes[c] > ancho) {
      ancho = cortes[c + 1] - cortes[c];
      mejor = (cortes[c] + cortes[c + 1]) / 2;
    }
  }
  return mejor == null ? [anillo[0][0], anillo[0][1]] : [lat0, mejor];
}

// ¿La dirección y el pin son el mismo predio?
//   terrenosDir: [{ tcod, anillo }] — lo que encontró la dirección (1 a 4)
//   lat, lon:    el pin (GPS o mapa), o vacío
// Coinciden si el pin cae dentro de alguno o a ≤ umbralM de su borde: con el
// pin en la calle frente al predio, o en el lindero del vecino, el predio
// inspeccionado es el de la dirección (Fase 0: 66 de 206 visitas 2025+ caían
// así, y la ficha tomada del pin era la del vecino o ninguna). `tcod` es
// siempre el terreno de la dirección más cercano al pin.
function compararUbicacion(terrenosDir, lat, lon, umbralM) {
  var umbral = umbralM == null ? 10 : umbralM;
  var hayDir = !!(terrenosDir && terrenosDir.length);
  var hayPin = lat != null && lon != null && lat !== '' && lon !== '' &&
    isFinite(Number(lat)) && isFinite(Number(lon));
  if (!hayDir) return { estado: 'sin-dir', tcod: null, distM: null };
  if (!hayPin) {
    return { estado: 'sin-pin', tcod: terrenosDir.length === 1 ? terrenosDir[0].tcod : null, distM: null };
  }
  var la = Number(lat), lo = Number(lon);
  var mejor = null, dMin = Infinity;
  terrenosDir.forEach(function (t) {
    var d = distanciaPuntoAnilloM(la, lo, t.anillo);
    if (d < dMin) { dMin = d; mejor = t.tcod; }
  });
  return {
    estado: dMin <= umbral ? 'coincide' : 'distinto',
    tcod: mejor,
    distM: isFinite(dMin) ? Math.round(dMin) : null,
  };
}

// Columna UBICACION_CONFIRMADA: `GPS · 29/09/2026 · NOMBRE`. El servidor
// estampa fecha y nombre; aquí solo se lee el origen.
var ORIGENES_UBICACION = ['GPS', 'MAPA', 'DIRECCION'];
function origenUbicacionConfirmada(valor) {
  var o = String(valor == null ? '' : valor).split('·')[0].trim().toUpperCase();
  return ORIGENES_UBICACION.indexOf(o) >= 0 ? o : '';
}

// La confirmación vale mientras dirección, punto y ficha sean los que se
// confirmaron. Se compara en vez de borrarla en cada evento de edición: así
// ningún camino (arrastrar, tocar, GPS, escribir, elegir ficha) se olvida de
// invalidarla. BD devuelve las coordenadas como texto y el formulario como
// número: se comparan como números con tolerancia (~1 cm).
function ubicacionConfirmadaVigente(conf, d) {
  if (!conf || !conf.origen || !d) return false;
  function mismoNum(a, b) {
    if (a == null || a === '' || b == null || b === '') return false;
    var x = Number(String(a).replace(',', '.')), y = Number(String(b).replace(',', '.'));
    return isFinite(x) && isFinite(y) && Math.abs(x - y) < 1e-7;
  }
  function txt(v) { return String(v == null ? '' : v).trim().toUpperCase().replace(/\s+/g, ' '); }
  return mismoNum(conf.lat, d.lat) && mismoNum(conf.lon, d.lon) &&
    txt(conf.direccion) === txt(d.direccion) &&
    txt(conf.catastral) !== '' && txt(conf.catastral) === txt(d.catastral);
}

// ── Predio en PH sin la unidad identificada ────────────────
// Cuando el inspector no logra saber cuál apartamento o local es (la placa no
// trae interior, nadie atiende), se confirma con el código del predio matriz y
// sin ficha. NPN de 30: 21 del terreno + condición «9» (PH) + 8 ceros de
// edificio/piso/unidad — la misma forma que catastro usa para la matriz.
function codigoPredioMatriz(tcod) {
  var t = String(tcod == null ? '' : tcod).replace(/\D/g, '');
  return t.length === 21 ? t + '900000000' : '';
}
function esCodigoPredioMatriz(catastral) {
  return /^\d{21}900000000$/.test(String(catastral == null ? '' : catastral).trim());
}

// ── Búsqueda por dato catastral (Consulta norma) ───────────
// ¿Lo que se tecleó es un dato de catastro y no una dirección ni coordenadas?
//   '15093'                  → { tipo: 'numero', numero }    ficha O matrícula
//   '01N-5358461'            → { tipo: 'matricula', numero } con círculo registral
//   30 dígitos (NPN)         → { tipo: 'codigo', tcod, sufijo }
//   21 dígitos (terreno)     → { tipo: 'codigo', tcod, sufijo: '' }
// Ficha y matrícula son números del mismo largo (medido en catastro.json:
// fichas de 5 a 9 dígitos, matrículas hasta 7, y 1.127 números existen como
// las dos cosas): un número suelto no se puede clasificar, se busca en ambas.
// El código admite espacios y guiones (así viene impreso) y la forma sin el
// `05088` del municipio. Nada con punto o coma: eso son coordenadas. Menos de
// 4 dígitos no se toma: sería el número de una vía a medio escribir.
function claveBusquedaCatastral(texto) {
  var s = String(texto == null ? '' : texto).trim().toUpperCase();
  if (!s) return null;
  // El círculo registral empieza con 0 (01N, 001); una vía nunca: así «50A 3210»
  // (placa sin tipo de vía) no se toma por matrícula.
  var mm = s.match(/^0\d{1,2}[A-Z]\s*-?\s*(\d{1,9})$/);
  if (mm) return { tipo: 'matricula', numero: Number(mm[1]) };
  if (/^\d{4,9}$/.test(s)) return { tipo: 'numero', numero: Number(s) };
  if (!/^\d[\d\s-]*\d$/.test(s)) return null;
  var d = s.replace(/[\s-]/g, '');
  if (d.length === 25 || d.length === 16) d = '05088' + d;
  if (d.length === 30) return { tipo: 'codigo', tcod: d.slice(0, 21), sufijo: d.slice(21) };
  if (d.length === 21) return { tipo: 'codigo', tcod: d, sufijo: '' };
  return null;
}

// ── Visibilidad por fecha de asignación ───────────────────
// Una visita programada para el jueves no es trabajo del martes: el visitador
// solo debe verla a partir del día de su asignación. Antes aparecían todas
// juntas en "Asignadas" y la lista no distinguía lo de hoy de lo de la otra
// semana, que es justo lo que hay que saber al abrir la app.
//
// Sin fecha legible se muestra igual: las filas viejas (y las migradas de V2)
// no siempre la traen, y ocultar una visita real es peor que mostrar una de
// más. La comparación es por día, nunca por instante.
//
// Dónde se aplica: Mis visitas la usa para todos (esa lista es la jornada
// propia, también la del admin) e Inicio solo para el inspector — las stats
// y alertas del admin son la vista de sistema. Buscar y Agenda NO la usan:
// ahí el admin tiene que ver lo que programó para la semana.
// Tampoco toca INICIADO/COMPLETADO: una visita ya empezada no puede estar
// "en el futuro".
function asignadaVisibleHoy(fila, hoy) {
  if (!fila) return true;
  var d = parsearFecha(fila['FECHA ASIGNACION VISITA'] || '');
  if (!d) return true;
  var ref = null;
  if (hoy instanceof Date) ref = hoy;
  else if (hoy) ref = parsearFecha(hoy);
  if (!ref) ref = new Date();
  var asig = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  var base = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate()).getTime();
  return asig <= base;
}

// ── Ubicación de la visita en Google Maps ──────────────────
// El visitador sale a campo con la dirección y lo que necesita es llegar.
// Con coordenadas se abre el punto exacto (las visitas de seguimiento heredan
// el GPS de la anterior, ver clonarParaSeguimiento); sin ellas — el caso
// normal de una asignada que nadie ha visitado todavía — se manda la
// dirección como búsqueda, acotada a Bello para que Maps no la resuelva en
// otro municipio del valle (hay CL 50 en todos).
//
// Formato `search/?api=1&query=`: es la URL universal de Google Maps — abre
// la app nativa en el teléfono y la web en escritorio, y deja "Cómo llegar" a
// un toque. `dir/?api=1&destination=` arrancaría la navegación de una vez,
// que es demasiado para un enlace de lista.
//
// Devuelve '' cuando no hay ni coordenadas ni dirección: el botón no se pinta.
//
// `puntoCatastro` ([lat, lon], opcional): el predio que catastro tiene para
// esa dirección (puntoMapaDesdeCatastro). Va DESPUÉS de las coordenadas
// guardadas — esas las fijó alguien — y ANTES del texto, que Google interpola
// sobre la cuadra o resuelve en otro municipio.
function linkMapaVisita(fila, puntoCatastro) {
  if (!fila) return '';
  var base = 'https://www.google.com/maps/search/?api=1&query=';
  var lat = normalizarCoord(fila['LATITUD'], 'lat');
  var lon = normalizarCoord(fila['LONGITUD'], 'lon');
  if (lat != null && lon != null) return base + lat.toFixed(6) + ',' + lon.toFixed(6);
  var dir = String(fila['DIRECCION INFRACCION'] || fila['DIRECCION'] || '').trim();
  if (!dir) return '';
  // Dirección que es una coordenada («6 21'3,858"N 75 33'28,272"W»): se manda
  // el punto tal cual. Con «, Bello, Antioquia…» detrás Google no la resuelve.
  var pc = puntoDesdeTextoCoord(dir);
  if (pc) return base + pc.lat.toFixed(6) + ',' + pc.lon.toFixed(6);
  if (puntoCatastro && isFinite(puntoCatastro[0]) && isFinite(puntoCatastro[1])) {
    return base + Number(puntoCatastro[0]).toFixed(6) + ',' + Number(puntoCatastro[1]).toFixed(6);
  }
  // El barrio NO va en la consulta, aunque parezca que ayuda: medido contra
  // Google Maps el 2026-09-18, mandarlo empeora o rompe la resolucion.
  //   "CR 52 # 64-134, Niquia, Bello, Antioquia, Colombia" -> Medellin
  //   "CR 52 # 64-134, Bello, Antioquia, Colombia"         -> Bello, Hatonuevo
  //   "CL 50 # 32-10, Paris, Bello, ..."   -> no resuelve, mapa a zoom 13
  //   "CL 50 # 32-10, Bello, ..."          -> Cl. 50, Perez, Bello
  // En rural da igual (la vereda ya viene en la direccion) y encima acerca el
  // zoom. El barrio le da al geocodificador un termino mas que interpretar y
  // termina reencuadrando la cadena entera en el area metropolitana.
  // Si se vuelve a tocar esto, medirlo con direcciones reales, no suponerlo.
  return base + encodeURIComponent(dir + ', Bello, Antioquia, Colombia');
}

// ¿«Cómo llegar» de esta fila puede mejorar con catastro? Solo sin
// coordenadas guardadas y con una dirección urbana que se deje leer.
function filaNecesitaPuntoCatastro(fila) {
  if (!fila) return false;
  if (normalizarCoord(fila['LATITUD'], 'lat') != null &&
      normalizarCoord(fila['LONGITUD'], 'lon') != null) return false;
  if (puntoDesdeTextoCoord(fila['DIRECCION INFRACCION'] || fila['DIRECCION'] || '')) return false;
  return !!claveDireccionCatastro(fila['DIRECCION INFRACCION'] || fila['DIRECCION'] || '');
}

// Punta a punta del predio (diagonal de su caja), en metros.
function diagonalAnilloM(anillo) {
  if (!anillo || !anillo.length) return 0;
  var la0 = Infinity, la1 = -Infinity, lo0 = Infinity, lo1 = -Infinity;
  anillo.forEach(function (p) {
    if (p[0] < la0) la0 = p[0]; if (p[0] > la1) la1 = p[0];
    if (p[1] < lo0) lo0 = p[1]; if (p[1] > lo1) lo1 = p[1];
  });
  var kx = 111320 * Math.cos(((la0 + la1) / 2) * Math.PI / 180), ky = 110540;
  return Math.sqrt(Math.pow((la1 - la0) * ky, 2) + Math.pow((lo1 - lo0) * kx, 2));
}

// Punto de catastro para «Cómo llegar», o null si debe ir el texto a Google.
//   resultado: lo que devuelve buscarCatastroPorDireccion (api.js)
//   nFichas:   fichas del terreno hallado
// Solo dirección EXACTA en UN predio: las placas vecinas son candidatas para
// que el inspector elija en el formulario, no para mandarlo sin preguntar.
// Y solo predio chico: en una urbanización que ocupa la manzana (o varias) el
// centro cae lejos de la portería y la dirección puede estar sobre otra vía;
// ahí Google por texto llega mejor (decisión del usuario 2026-10-01).
// Medido ese día: de 150 visitas por hacer sin coordenadas, 82 calzan exacto
// en un predio y 17 de esas son grandes → 65 usan este punto.
var MAPA_PREDIO_MAX_DIAG_M = 100;
var MAPA_PREDIO_MAX_FICHAS = 50;
function puntoMapaDesdeCatastro(resultado, nFichas) {
  if (!resultado || !resultado.exacta) return null;
  var ts = resultado.terrenos || [];
  if (ts.length !== 1 || !ts[0].anillo || ts[0].anillo.length < 3) return null;
  if ((nFichas || 0) > MAPA_PREDIO_MAX_FICHAS) return null;
  if (diagonalAnilloM(ts[0].anillo) > MAPA_PREDIO_MAX_DIAG_M) return null;
  return puntoInteriorAnillo(ts[0].anillo);
}

// ── Semana de visitas (calendario de Inicio) ────────────────
// Lunes a viernes: la inspección no agenda fines de semana, y una columna de
// sábado vacía en todas las semanas es ruido.
function rangoSemana(ref, offsetSemanas) {
  var base = ref instanceof Date ? ref : (parsearFecha(ref) || new Date());
  base = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  // getDay(): 0 = domingo. El domingo cierra la semana que termina, no abre la
  // siguiente, así que retrocede 6 días y no 0.
  var dow = base.getDay();
  var aLunes = dow === 0 ? -6 : 1 - dow;
  var off = (offsetSemanas || 0) * 7;
  var lunes = new Date(base.getFullYear(), base.getMonth(), base.getDate() + aLunes + off);
  var dias = [];
  for (var i = 0; i < 5; i++) {
    dias.push(new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + i));
  }
  return { lunes: lunes, dias: dias };
}

// Día en que la visita se planta en el calendario. Programado y realizado son
// cosas distintas: una asignada vive en su fecha de asignación y una que ya
// empezó vive en el día en que se hizo. Registrar NO es visitar — el inspector
// puede registrar al día siguiente o en el transcurso de la semana — así que
// una visita nunca se reubica en "hoy": moverla ahí sería reagendarla.
function fechaAgendaVisita(fila) {
  if (!fila) return null;
  var e = _normEstadoVisitaBD(fila['ESTADO VISITA'] || fila[13] || '');
  if (/^(INICIAD|COMPLETAD)[OA]$/.test(e)) {
    return parsearFecha(fila['FECHA DE VISITA'] || '') ||
           parsearFecha(fila['FECHA ASIGNACION VISITA'] || '');
  }
  return parsearFecha(fila['FECHA ASIGNACION VISITA'] || '');
}

// Regla del diligenciador para un nombre dado: en PENDIENTE/ASIGNADO la ve
// cualquier co-asignado; en INICIADO/COMPLETADO solo el primero de
// VISITADOR(ES). Sin nombre no filtra (vista de sistema del admin).
function _esVisitaDe(fila, nombre) {
  var n = String(nombre || '').toUpperCase().trim();
  if (!n) return true;
  var vis = visitadoresBD(fila).toUpperCase();
  if (vis.indexOf(n) === -1) return false;
  var e = _normEstadoVisitaBD(fila['ESTADO VISITA'] || fila[13] || '');
  if (e === 'INICIADO' || e === 'COMPLETADO') return primerVisitador(vis) === n;
  return true;
}

// Reparte las filas en los 5 días de `dias`. Devuelve también cuántas quedaron
// fuera por no tener fecha ubicable: esas no desaparecen (siguen en Buscar),
// pero la rejilla debe poder decirlo en vez de tragárselas en silencio.
// Las PENDIENTE sin fecha de asignación no cuentan: son la bandeja de entrada,
// no un hueco de agenda.
function agruparSemana(filas, dias, opciones) {
  var o = opciones || {};
  var quien = o.esAdmin ? (o.inspector || '') : (o.miNombre || '');
  var porDia = [];
  var i;
  for (i = 0; i < dias.length; i++) porDia.push([]);
  var claves = {};
  for (i = 0; i < dias.length; i++) {
    claves[new Date(dias[i].getFullYear(), dias[i].getMonth(), dias[i].getDate()).getTime()] = i;
  }
  var sinFecha = 0;
  (filas || []).forEach(function(f) {
    if (!_esVisitaDe(f, quien)) return;
    var d = fechaAgendaVisita(f);
    if (!d) {
      var e = _normEstadoVisitaBD(f['ESTADO VISITA'] || f[13] || '');
      if (e !== 'PENDIENTE') sinFecha++;
      return;
    }
    var k = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    if (claves[k] === undefined) return;
    porDia[claves[k]].push(f);
  });
  // Dentro del día: por comuna (agrupa el recorrido) y luego por radicado.
  porDia.forEach(function(lista) {
    lista.sort(function(a, b) {
      var ca = String(a['COMUNA'] || ''), cb = String(b['COMUNA'] || '');
      if (ca !== cb) return ca.localeCompare(cb, 'es');
      return String(a['RADICADO'] || '').localeCompare(String(b['RADICADO'] || ''), 'es');
    });
  });
  return { porDia: porDia, sinFecha: sinFecha };
}

// Días hábiles que lleva una visita asignada sin que nadie la inicie. null si
// no aplica (ya empezó, o no tiene fecha de asignación legible); 0 si la
// asignación es a futuro. Alimenta la alerta de Inicio: hasta ahora ninguna
// asignada podía alertar, porque el memo de alertas descarta de entrada todo
// lo que no esté en INICIADO.
function diasSinIniciar(fila, hoy) {
  if (!fila) return null;
  var e = _normEstadoVisitaBD(fila['ESTADO VISITA'] || fila[13] || '');
  if (e !== 'ASIGNADO' && e !== 'PENDIENTE') return null;
  var d = parsearFecha(fila['FECHA ASIGNACION VISITA'] || '');
  if (!d) return null;
  var ref = hoy instanceof Date ? hoy : (parsearFecha(hoy) || new Date());
  var n = _diasHabilesEntre(d, ref);
  return n > 0 ? n : 0;
}

// La fecha de asignación si todavía no llegó: el día calendario (sin horas)
// de FECHA ASIGNACION VISITA cuando es posterior a `hoy`; null si es hoy, ya
// pasó o no se lee. diasSinIniciar da 0 para las futuras (las alertas y las
// pruebas lo esperan así), pero la tarjeta de una visita asignada para el
// viernes no puede decir «hoy» por ese 0: dice para qué día es.
function asignacionFutura(fila, hoy) {
  if (!fila) return null;
  var d = parsearFecha(fila['FECHA ASIGNACION VISITA'] || '');
  if (!d) return null;
  var ref = hoy instanceof Date ? hoy : (parsearFecha(hoy) || new Date());
  var dia = _soloFecha(d);
  return dia > _soloFecha(ref) ? dia : null;
}

// Días hábiles que lleva una visita INICIADA sin completarse, desde la fecha
// de visita (o la de asignación si aquella falta). Misma unidad que
// diasSinIniciar: las dos alertas se ordenan juntas en Inicio y antes esta
// contaba días calendario, así que «145» y «142» no eran comparables.
function diasSinCompletar(fila, hoy) {
  if (!fila) return null;
  var e = _normEstadoVisitaBD(fila['ESTADO VISITA'] || fila[13] || '');
  if (e !== 'INICIADO') return null;
  var d = parsearFecha(fila['FECHA DE VISITA'] || '') ||
          parsearFecha(fila['FECHA ASIGNACION VISITA'] || '');
  if (!d) return null;
  var ref = hoy instanceof Date ? hoy : (parsearFecha(hoy) || new Date());
  var n = _diasHabilesEntre(d, ref);
  return n > 0 ? n : 0;
}

// ── Inicio con el diseño de la maqueta (2026-12-18, decisiones del
//    2026-12-17) ──────────────────────────────────────────────────
// Reglas puras de la tarjeta grande de Inicio (semana-visitas.jsx, SemanaInicio
// y home.jsx): el rango de la semana, los rótulos de día, la etiqueta de color
// del responsable, la hora del bloque, las audiencias de la semana y las
// flechas ‹ › entre días. Pruebas: tests/inicio-maqueta.test.js.
var _DIAS_LARGOS_ES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
// Rótulos de la cabecera de días: «Lun 14 · 3 visitas».
var DIAS_ROTULO_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'];

// «14 – 18 de diciembre»; «29 de diciembre – 2 de enero» cuando la semana
// cruza de mes; con el año si la semana no es de la de `hoy` («4 – 8 de enero
// de 2027»). Así lo escribe la maqueta, en vez del «14 – 18 dic» de antes.
function textoRangoSemana(dias, hoy) {
  if (!dias || !dias.length) return '';
  var a = dias[0], b = dias[dias.length - 1];
  var ref = hoy instanceof Date ? hoy : new Date();
  var anio = function (d) { return d.getFullYear() !== ref.getFullYear() ? ' de ' + d.getFullYear() : ''; };
  var diaMes = function (d) { return d.getDate() + ' de ' + _MESES_ES[d.getMonth()]; };
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) {
    return a.getDate() + ' – ' + diaMes(b) + anio(b);
  }
  return diaMes(a) + ' – ' + diaMes(b) + anio(b);
}

// «Jueves 17 de diciembre»: el título del día en la vista «Día».
function tituloDiaSemana(d) {
  if (!d) return '';
  var w = _DIAS_LARGOS_ES[d.getDay()];
  return w.charAt(0).toUpperCase() + w.slice(1) + ' ' + d.getDate() + ' de ' + _MESES_ES[d.getMonth()];
}

// «3 visitas», «1 visita»: el conteo con su palabra.
function pluralEs(n, singular, plural) {
  return n + ' ' + (n === 1 ? singular : plural);
}

// Color de una persona en toda la app: el punto junto a su nombre. Se decide
// por el primer nombre con una tabla fija, porque cada pantalla le pasaba una
// lista distinta y la misma persona cambiaba de color. Los inspectores (0-2) y
// los sustanciadores (3-5) quedan cada grupo junto y con tintes distintos.
// Quien entra al equipo se agrega aquí. El que no está usa un hash de su primer
// nombre: mismo nombre, mismo color. Sin nombre devuelve -1 (neutro).
// Ningún tinte es de estado ni de acción (rojo, verde, azul, ocre, café).
var COLORES_RESPONSABLE = ['#7A4B6E', '#6427A0', '#787878', '#AC288D', '#995DCF', '#393939'];
var COLOR_POR_NOMBRE = { ALEJANDRO: 0, MAURICIO: 1, DANIEL: 2, JUANSE: 3, JUAN: 3, PATRICIA: 4, VICTOR: 5, CARLOS: 2 };
function colorResponsable(nombre) {
  var n = String(nombre || '').trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\s+/)[0];
  if (!n) return -1;
  if (Object.prototype.hasOwnProperty.call(COLOR_POR_NOMBRE, n)) return COLOR_POR_NOMBRE[n];
  var h = 0;
  for (var k = 0; k < n.length; k++) h = (h * 31 + n.charCodeAt(k)) >>> 0;
  return h % COLORES_RESPONSABLE.length;
}

// La hora del bloque de la semana: solo las inspecciones al lugar la tienen
// (HORA_PROGRAMADA, cita fija con las partes). Las demás visitas no llevan hora.
function horaSemanaVisita(f) {
  if (!esInspeccionLugar(f)) return '';
  var h = horaProgramadaDe(f);
  return h ? horaCortaInspeccion(h) : '';
}

// Lo que dice el bloque de una audiencia en Inicio: hora, ante quién (el
// sustanciador del bloque; las citas anotadas a mano en la visita no lo
// traen), el caso («Exp. N», el radicado o la orden) y la dirección.
// `idCupo` es lo que abre la cita en Audiencias (navegar('audiencias', id)).
function resumenAudiencia(cita) {
  var c = (cita && cita.caso) || {};
  var exp = String(c.expediente || '').trim();
  var caso = exp && exp !== 'NUEVO' ? 'Exp. ' + exp
    : (c.radicado || (c.ordenPolicia ? 'Orden ' + c.ordenPolicia : ''));
  var cupo = cita && cita.cupo;
  return {
    hora: cita && cita.hora ? horaBonitaAudiencias(cita.hora) : '',
    ante: cita && cita.sustanciador ? titleCaseNombre(cita.sustanciador) : '',
    caso: caso,
    direccion: String((cita && cita.direccion) || '').trim(),
    idCupo: cupo ? (cupo.idCupo || '') : '',
    fuente: (cita && cita.fuente) || ''
  };
}

// Una sola referencia visible, también en las celdas editables de Agenda.
function caseReference(row, extra) {
  const source = extra || {};
  const order = source.ordenPolicia || (row && ordenPoliciaDe(row));
  return casoHoja(row, { ...source, ordenPolicia: normOrdenAudiencias(order) ? order : '' }).arriba;
}

// La visita viene de la base y la cita puede venir de Inicio o de la hoja.
// Una inspección por programar no hereda datos de la visita que la originó.
function caseCardLines(item, opts = {}) {
  const hearing = !!opts.hearing;
  const row = hearing ? (opts.row || item.fila) : item;
  const info = hearing ? (item.caso || {}) : casoDeVisitaAudiencias(row);
  const inspection = hearing ? item.tipo === 'inspeccion' || item.fuente === 'inspeccion'
    : (opts.pending ? esInspeccionHoja(row) : esInspeccionLugar(row));
  const address = direccionVisible(String((hearing && item.direccion) || info.direccion || '').trim());
  const cited = hearing ? String(item.citado || '').trim() : '';
  const owner = hearing ? (inspection ? item.inspector : item.sustanciador)
    : opts.pending ? '' : opts.owner || primerVisitador(visitadoresBD(row));
  const visible = owner && !opts.hideOwner && normNombreAudiencias(owner) !== normNombreAudiencias(opts.self);
  const name = visible ? nombrePropio(owner).split(' ')[0] : '';
  const status = hearing ? '' : opts.pending ? 'PENDIENTE' : estadoBuscarDe(row);
  const time = hearing ? horaBonitaAudiencias(item.hora) : opts.pending ? '' : horaSemanaVisita(row);
  const place = hearing ? (cited && address !== cited ? address : '') : nombrePropio(ubicacionCortaVisita(row, opts.location));
  return {
    time: opts.chip ? time.replace(/\s*[ap]\.\s*m\.$/i, '') : time.replace(/\s*a\.\s*m\.$/i, ''),
    inspection,
    title: cited || address || 'Sin dirección',
    complainant: hearing && !inspection ? String(item.accionante || '') : '',
    place,
    reference: opts.reference || caseReference(row, info),
    owner: visible ? owner : '',
    person: !name ? '' : opts.chip || hearing ? name : nombreCortoVisita(row, owner),
    status,
    label: opts.pending ? 'Por agendar' : _TV_ESTADO_TXT[status] || ''
  };
}

// Las inspecciones no tienen sustanciador. Con persona se suman a sus
// citas, sin persona el botón permite consultar solo las inspecciones.
function hearingFilters(owner, inspections) {
  return { sustanciador: owner || '', soloInspecciones: !!inspections && !owner, inspecciones: !!inspections };
}

// Las audiencias de cada día de la semana para Inicio (admin, selector
// «Audiencias»): un arreglo por día con las citas de audienciasDelDia (las del
// bloque y las anotadas en la visita, sin repetir), con los filtros de la
// Agenda (sustanciador).
function audienciasSemana(filas, cupos, dias, opts) {
  return (dias || []).map(function (d) {
    return audienciasDelDia(filas, cupos, formatearFecha(d), opts);
  });
}

// Sustanciadores con cita en el bloque, sin repetir: las opciones del selector
// «Todo el equipo» cuando Inicio muestra Audiencias (mismo criterio que
// AudienciasScreen).
function sustanciadoresDeCupos(cupos) {
  var vistos = {}, out = [];
  (cupos || []).forEach(function (c) {
    var s = String((c && c.sustanciador) || '').trim();
    var n = normNombreAudiencias(s);
    if (!s || vistos[n]) return;
    vistos[n] = 1;
    out.push({ nombre: s, norm: n });
  });
  return out;
}

// ── Agenda: jornada agrupada por barrio (2026-10-02) ───────────
// Clave para comparar barrios: en BD el mismo barrio aparece como «LA
// GABRIELA» y «La Gabriela», «Vda. La Union» y «VDA. LA UNIÓN». Medido el
// 2026-10-02 sobre las 161 pendientes sugeribles: 98 textos distintos quedan
// en 77 barrios solo con mayúsculas, tildes y puntuación.
function claveBarrio(texto) {
  var s = String(texto == null ? '' : texto).toUpperCase();
  if (s.normalize) s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return s.replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Arma la jornada de una comuna poniendo juntas las visitas cercanas.
// `visitas` llega en orden de urgencia. La primera es el ancla: su barrio es
// el sugerido, así lo urgente nunca espera por agrupar. Se toman primero las
// del barrio (elegido o sugerido) y, si no alcanzan para `n`, las más
// urgentes del resto de la comuna; lo elegido se pinta con cada barrio junto.
// Una visita sin barrio no forma grupo ni sale como opción.
function armarJornadaPorBarrio(visitas, n, barrioElegido) {
  var lista = visitas || [];
  var barrios = [];
  var porClave = {};
  lista.forEach(function (v) {
    var k = claveBarrio(v && v.barrio);
    if (!k) return;
    if (!porClave[k]) {
      porClave[k] = { clave: k, nombre: String(v.barrio).trim(), total: 0 };
      barrios.push(porClave[k]);
    }
    porClave[k].total++;
  });
  var sugerido = lista.length ? claveBarrio(lista[0].barrio) : '';
  var barrio = (barrioElegido && porClave[barrioElegido]) ? barrioElegido : sugerido;
  var propias = [], resto = [];
  lista.forEach(function (v) {
    (barrio && claveBarrio(v.barrio) === barrio ? propias : resto).push(v);
  });
  var tope = Math.max(0, n || 0);
  var elegidas = propias.concat(resto).slice(0, tope);
  // Cada barrio junto, en el orden en que aparece su primera visita.
  var orden = [];
  var grupos = {};
  elegidas.forEach(function (v, i) {
    var k = claveBarrio(v.barrio) || ('\u0000' + i);
    if (!grupos[k]) { grupos[k] = []; orden.push(k); }
    grupos[k].push(v);
  });
  var items = [];
  orden.forEach(function (k) { items = items.concat(grupos[k]); });
  return { barrios: barrios, barrio: barrio, sugerido: sugerido, items: items };
}

// ── Agenda por inspector (2026-10-03) ───────────────────────────
// Regla del usuario: sin mañana/tarde. Cada inspector tiene su día (máximo editable,
// aunque salgan juntos), cada visita va a uno solo y la ruta empieza en la
// visita más lejana de la Alcaldía. agenda.jsx solo pinta;
// tests/agenda-inspector.test.js.
var AGENDA_OFICINA = { lat: 6.335529, lon: -75.558507 }; // Alcaldía de Bello, CR 50 # 51-00 (catastro)

// Nivel de la prioridad de la PQR (1-10) y el plazo de visita de esa escala
// (niveles de _nivelDesdePuntaje en priorizacion_radicados.gs).
function nivelPrioridad(bc) {
  if (bc === null || bc === undefined || bc === '') return null;
  var n = Number(bc);
  if (isNaN(n)) return null;
  if (n >= 9) return { nivel: 'Crítica', plazo: 5 };
  if (n >= 7) return { nivel: 'Alta', plazo: 20 };
  if (n >= 5) return { nivel: 'Media', plazo: 30 };
  if (n >= 3) return { nivel: 'Baja', plazo: null };
  return { nivel: 'Mínima', plazo: null };
}

// El porqué de una sugerida, en vez del puntaje: «Alta · vencida hace 158
// días», «Baja · radicada hace 163 días», «Sin análisis · radicada hace 101
// días» (`dias` = antigüedad del radicado). `c` = candidata de
// obtenerAgenda ({ prioridad, dias }).
function motivoPrioridad(c) {
  var p = nivelPrioridad(c && c.prioridad);
  var nivel = p ? p.nivel : 'Sin análisis';
  var dias = c && typeof c.dias === 'number' && c.dias >= 0 ? c.dias : null;
  if (dias === null) return { nivel: nivel, texto: '', vencida: false };
  if (p && p.plazo !== null && dias > p.plazo) {
    var v = dias - p.plazo;
    return { nivel: nivel, texto: 'vencida hace ' + v + (v === 1 ? ' día' : ' días'), vencida: true };
  }
  return { nivel: nivel, texto: 'radicada hace ' + dias + (dias === 1 ? ' día' : ' días'), vencida: false };
}

// Distancia aproximada en metros (equirrectangular: sobra a escala de Bello).
function _distanciaM(a, b) {
  var k = Math.cos((a.lat + b.lat) / 2 * Math.PI / 180);
  var dx = (a.lon - b.lon) * k, dy = a.lat - b.lat;
  return Math.sqrt(dx * dx + dy * dy) * 111320;
}

// Orden del recorrido: primero la más lejana de la oficina; el resto, el
// orden que suma menos trayecto volviendo a la oficina (todas las
// permutaciones hasta 7 restantes; con más, vecino más cercano). Las paradas
// sin punto van al final, en su orden de entrada.
// `paradas`: [{ punto: { lat, lon } | null, ... }].
function ordenarRuta(paradas, oficina) {
  var con = [], sin = [];
  (paradas || []).forEach(function (p) { (p && p.punto ? con : sin).push(p); });
  if (con.length < 2) return con.concat(sin);
  var of = oficina || AGENDA_OFICINA;
  var iLejos = 0;
  con.forEach(function (p, i) {
    if (_distanciaM(p.punto, of) > _distanciaM(con[iLejos].punto, of)) iLejos = i;
  });
  var primera = con[iLejos];
  var resto = con.filter(function (_, i) { return i !== iLejos; });
  var mejor = [];
  if (resto.length <= 7) {
    var mejorCosto = Infinity;
    (function permutar(prefijo, quedan) {
      if (!quedan.length) {
        var costo = 0, prev = primera.punto;
        prefijo.forEach(function (p) { costo += _distanciaM(prev, p.punto); prev = p.punto; });
        costo += _distanciaM(prev, of);
        if (costo < mejorCosto) { mejorCosto = costo; mejor = prefijo; }
        return;
      }
      quedan.forEach(function (p, i) {
        permutar(prefijo.concat([p]), quedan.slice(0, i).concat(quedan.slice(i + 1)));
      });
    })([], resto);
  } else {
    var actual = primera.punto, pendientes = resto.slice();
    while (pendientes.length) {
      var j = 0;
      pendientes.forEach(function (p, i) {
        if (_distanciaM(actual, p.punto) < _distanciaM(actual, pendientes[j].punto)) j = i;
      });
      mejor.push(pendientes[j]);
      actual = pendientes[j].punto;
      pendientes.splice(j, 1);
    }
  }
  return [primera].concat(mejor, sin);
}

// ── Ruta del día (Semana de visitas, 2026-10-14) ────────────────
// Decisiones del usuario: arranca en la ubicación actual del inspector y
// sigue el recorrido más corto (no vuelve a la oficina, a diferencia de
// ordenarRuta, que es el orden de la Agenda). Sin ubicación, desde la Alcaldía.
// Recorrido abierto exacto hasta 8 paradas; con más, vecino más cercano.
// ponytail: vecino más cercano puede quedar ~20 % arriba del óptimo; 2-opt si
// algún día hay días de >8 paradas con punto.
function rutaMasCortaDesde(paradas, origen) {
  var con = [], sin = [];
  (paradas || []).forEach(function (p) { (p && p.punto ? con : sin).push(p); });
  var o = origen || AGENDA_OFICINA;
  if (con.length < 2) return con.concat(sin);
  var mejor = null;
  if (con.length <= 8) {
    var mejorCosto = Infinity;
    (function permutar(prefijo, quedan, costo, prev) {
      if (costo >= mejorCosto) return;
      if (!quedan.length) { mejorCosto = costo; mejor = prefijo; return; }
      quedan.forEach(function (p, i) {
        permutar(prefijo.concat([p]), quedan.slice(0, i).concat(quedan.slice(i + 1)),
          costo + _distanciaM(prev, p.punto), p.punto);
      });
    })([], con, 0, o);
  } else {
    mejor = [];
    var actual = o, pendientes = con.slice();
    while (pendientes.length) {
      var j = 0;
      pendientes.forEach(function (p, i) {
        if (_distanciaM(actual, p.punto) < _distanciaM(actual, pendientes[j].punto)) j = i;
      });
      mejor.push(pendientes[j]);
      actual = pendientes[j].punto;
      pendientes.splice(j, 1);
    }
  }
  return mejor.concat(sin);
}

// Enlaces de Google Maps para un recorrido ya ordenado. Sin `origin`: Maps
// sale de donde está el teléfono. Maps acepta 9 paradas intermedias + destino,
// así que más de 10 paradas se parten en tramos (el 2.º sale de donde termina
// el 1.º, que es donde estará el inspector al abrirlo).
// Parada = { punto: {lat, lon} | null, dir }. Sin punto va la dirección en
// texto, sin barrio (ver linkMapaVisita: el barrio empeora la resolución).
var RUTA_MAX_PARADAS_TRAMO = 10;
function linksRutaMaps(paradas) {
  var lugar = function (p) {
    if (p.punto) return p.punto.lat.toFixed(6) + ',' + p.punto.lon.toFixed(6);
    return String(p.dir || '').trim() + ', Bello, Antioquia, Colombia';
  };
  var validas = (paradas || []).filter(function (p) { return p && (p.punto || String(p.dir || '').trim()); });
  var tramos = [];
  for (var i = 0; i < validas.length; i += RUTA_MAX_PARADAS_TRAMO) {
    var t = validas.slice(i, i + RUTA_MAX_PARADAS_TRAMO).map(lugar);
    var url = 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' +
      encodeURIComponent(t[t.length - 1]);
    if (t.length > 1) url += '&waypoints=' + t.slice(0, -1).map(encodeURIComponent).join('%7C');
    tramos.push({ desde: i + 1, hasta: i + t.length, url: url });
  }
  return tramos;
}

// ── Candidatas de la agenda, calculadas en el equipo (2026-11-04) ──
// Réplica de obtenerAgendaDiaria (Apps Script, [SEC:Agenda]) sobre la copia
// local de BD VISITAS: Agenda abre en milisegundos y sin señal, en vez de
// esperar a que el servidor lea la base entera y reescriba la hoja PRIORIDAD.
// Misma regla, mismo orden y misma forma de respuesta:
//   { fecha, totalPendientes, comunas: [{ comuna, total, visitas: [candidata] }] }
// Si la regla cambia en el backend, cambia aquí (tests/agenda-cliente.test.js
// fija los casos). Asignar sigue siendo seguro: confirmarAgendaVisitas revisa
// en el servidor que cada visita siga pendiente y que su radicado calce.
var AGENDA_ESTADOS = ['PENDIENTE', 'PQR PENDIENTE', 'PENDIENTES'];
var AGENDA_COMUNAS_PRIORITARIAS = [2, 3, 4, 5, 8];
var AGENDA_ANIO_MIN = 2025;

// «8 - Alto» → 8 (extraerBcNum del backend); null si no trae número.
function _agendaBcNum(raw) {
  var m = String(raw == null ? '' : raw).trim().match(/^(\d+)\s*[-–]/);
  if (!m) return null;
  var n = parseInt(m[1], 10);
  return n > 0 ? n : null;
}

// FECHA RADICADO como Date local (parsearFechaVisita + _fechaRadicadoComoDate
// del backend): DD/MM/YYYY o DD-MM-YYYY, YYYY-MM-DD o YYYY/M/D y el ISO con
// hora en que llega una celda Date. null si no es una fecha real.
function _agendaFechaRad(valor) {
  if (valor instanceof Date) return isNaN(valor.getTime()) ? null : valor;
  var s = String(valor == null ? '' : valor).trim();
  var dia, mes, anio, m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (m) { dia = +m[1]; mes = +m[2]; anio = +m[3]; }
  else {
    m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
    if (!m) return null;
    dia = +m[3]; mes = +m[2]; anio = +m[1];
  }
  var d = new Date(anio, mes - 1, dia);
  return (d.getMonth() === mes - 1 && d.getDate() === dia) ? d : null;
}

function _agendaDosDecimales(n) { return Math.round(n * 100) / 100; }

function candidatasAgenda(filas, hoy) {
  var ahora = hoy instanceof Date ? hoy : new Date();
  var registros = [];
  (filas || []).forEach(function (f) {
    if (!f) return;
    var estado = String(f['ESTADO VISITA'] || '').trim().toUpperCase();
    if (estado === 'PENDIENTES') estado = 'PENDIENTE';
    if (AGENDA_ESTADOS.indexOf(estado) === -1) return;
    if (estadoVisitaAgenda(f) === 'ASIGNADO') return;
    // NO COMPETENCIA fuera de la agenda, sin excepciones (como el backend).
    if (/NO\s+COMPETENCIA/.test(String(f['ATENCION PQR'] || '').toUpperCase())) return;
    var comunaRaw = String(f['COMUNA'] || '').trim().toUpperCase();
    var comuna;
    if (comunaRaw === 'RURAL') comuna = 'RURAL';
    else {
      var n = parseFloat(comunaRaw);
      if (isNaN(n)) return; // sin comuna no se sugiere
      comuna = Math.round(n);
    }
    var bc = _agendaBcNum(f['PRIORIDAD']);
    var fecha = _agendaFechaRad(f['FECHA RADICADO']);
    var dias = fecha ? Math.floor((ahora - fecha) / 86400000) : null;
    var antScore = fecha ? Math.max(0, Math.min(10, dias / 730 * 10)) : 0;
    var comunaScore = comuna === 'RURAL' ? 3 : (AGENDA_COMUNAS_PRIORITARIAS.indexOf(comuna) !== -1 ? 10 : 6);
    var score = _agendaDosDecimales(bc !== null
      ? 0.50 * bc + 0.30 * antScore + 0.20 * comunaScore
      : 0.70 * antScore + 0.30 * comunaScore);
    registros.push({
      fila: f._idx,
      radicado: String(f['RADICADO'] || '').replace(/\.0$/, ''),
      fechaRad: fecha ? _padFecha(fecha.getDate(), fecha.getMonth() + 1, fecha.getFullYear()) : '',
      anio: fecha ? fecha.getFullYear() : null,
      direccion: String(f['DIRECCION INFRACCION'] || ''),
      barrio: String(f['BARRIO/VEREDA'] || ''),
      comuna: comuna,
      score: score,
      prioridad: bc,
      dias: dias,
    });
  });
  // Orden estable, como el sort de V8 en Apps Script: empates en orden de fila.
  registros.sort(function (a, b) { return b.score - a.score; });
  var comunas = [], porComuna = {};
  registros.forEach(function (r) {
    if (r.anio === null || r.anio < AGENDA_ANIO_MIN) return;
    var g = porComuna[r.comuna];
    if (!g) { g = porComuna[r.comuna] = { comuna: r.comuna, total: 0, visitas: [] }; comunas.push(g); }
    g.total++;
    g.visitas.push({ fila: r.fila, radicado: r.radicado, fechaRad: r.fechaRad, direccion: r.direccion,
      barrio: r.barrio, comuna: r.comuna, score: r.score, prioridad: r.prioridad, dias: r.dias });
  });
  var total = comunas.reduce(function (t, g) { return t + g.total; }, 0);
  return {
    fecha: _padFecha(ahora.getDate(), ahora.getMonth() + 1, ahora.getFullYear()),
    totalPendientes: total,
    comunas: comunas,
  };
}

// Comuna como clave comparable: 'RURAL', '5' (de 5, '5', '05', '5.0') o ''.
// Mismo criterio que obtenerAgendaDiaria del backend.
function claveComunaAgenda(c) {
  var s = String(c == null ? '' : c).trim().toUpperCase();
  if (s === 'RURAL') return 'RURAL';
  var n = parseFloat(s);
  return isNaN(n) ? '' : String(Math.round(n));
}

function _soloFecha(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }

// Día hábil siguiente (delta > 0) o anterior (delta < 0); salta fines de
// semana y festivos.
function moverDiaHabil(fecha, delta) {
  var d = _soloFecha(fecha);
  var paso = delta < 0 ? -1 : 1;
  for (var i = 0; i < 30; i++) {
    d.setDate(d.getDate() + paso);
    if (esDiaHabil(d)) return d;
  }
  return d;
}

var _DIAS_LARGOS_ES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
// «Lunes 5 de octubre».
function fechaLargaAgenda(fecha) {
  return _DIAS_LARGOS_ES[fecha.getDay()] + ' ' + fecha.getDate() + ' de ' + _MESES_ES[fecha.getMonth()];
}

// Lo que un inspector ya tiene ese día: asignadas o iniciadas cuya fecha de
// agenda es esa, con la regla del diligenciador. Cuenta para su máximo diario.
// conCompletadas (la Agenda, 2026-11-26): también las completadas de ese día
// (fechaAgendaVisita = FECHA DE VISITA), para ver lo que se hizo y que cuenten
// en la carga del día.
function visitasDelDia(filas, fecha, nombre, conCompletadas) {
  var t = _soloFecha(fecha).getTime();
  return (filas || []).filter(function (f) {
    var e = estadoVisitaAgenda(f);
    var comp = e === 'COMPLETADO' || e === 'COMPLETADA';
    var assigned = e === 'ASIGNADO' || e === 'ASIGNADA';
    if (!assigned && e !== 'INICIADO' && e !== 'INICIADA' && !(conCompletadas && comp)) return false;
    var d = fechaAgendaVisita(f);
    return !!d && _soloFecha(d).getTime() === t && matchesAgendaInspector(f, nombre, assigned);
  });
}

// ── Mis visitas: lista de deuda + panel de detalle (2026-10-02) ─
// La pantalla dejó de ser un archivador por estado: es lo que el inspector
// debe, ordenado por antigüedad. Toda la regla vive aquí; mis-visitas.jsx
// solo pinta. tests/mis-visitas.test.js.

// N° de orden de policía de la fila, '' si no tiene. El encabezado llega con
// y sin "°" según la hoja, y las filas migradas de V2 traen 'N/A' en vez de
// vacío (mismo criterio que _hayOrdenReal de nueva-visita.jsx). Vivía en
// visita-card.jsx; se movió aquí porque entregablesFaltantes la necesita.
// La lista del día tras soltar la visita `idx` antes de `antesDe` (null = al
// final). null si queda igual o la visita no está en la lista.
function reordenarVisitaDia(lista, idx, antesDe) {
  var f = lista.filter(function (x) { return x._idx === idx; })[0];
  if (!f) return null;
  var resto = lista.filter(function (x) { return x._idx !== idx; });
  var k = antesDe == null ? resto.length : resto.findIndex(function (x) { return x._idx === antesDe; });
  if (k < 0) k = resto.length;
  var nueva = resto.slice(0, k).concat([f], resto.slice(k));
  return nueva.every(function (x, i) { return x._idx === lista[i]._idx; }) ? null : nueva;
}

// «Asignar a»: solo quienes reciben visitas (2026-10-30, decisión del usuario).
// Por primer nombre, como los inspectores de la agenda. Acepta filas {nombre}.
// Desde los permisos por persona (2026-12-16) lo decide la casilla «Recibe
// visitas» de Equipo (`recibeVisitas` en listarInspectoresActivos). Si nadie
// la tiene todavía (backend viejo o migración sin correr), la lista fija.
var INSPECTORES_ASIGNABLES = ['ALEJANDRO', 'MAURICIO', 'DANIEL'];
function _inspectoresPorMarca(lista, marca) {
  lista = lista || [];
  if (lista.some(function (i) { return i && i[marca] === true; })) {
    return lista.filter(function (i) { return i && i[marca] === true; });
  }
  return lista.filter(function (i) {
    var primero = String((i && i.nombre) || '').trim().split(/\s+/)[0].toUpperCase();
    return INSPECTORES_ASIGNABLES.indexOf(primero) !== -1;
  });
}
function inspectoresAsignables(lista) { return _inspectoresPorMarca(lista, 'recibeVisitas'); }
// Quién hace inspecciones al lugar: casilla «Hace inspecciones al lugar».
function inspectoresInspeccion(lista) { return _inspectoresPorMarca(lista, 'inspeccionesLugar'); }
// ¿Alguien ya tiene la casilla «Recibe visitas»? Sin eso la Agenda sigue con
// las palabras clave guardadas en sus reglas.
function hayMarcaRecibeVisitas(lista) {
  return (lista || []).some(function (i) { return i && i.recibeVisitas === true; });
}

// ── Permisos por persona en Equipo (2026-12-16) ─────────────────
// Claves de una celda o lista: 'a, b' o ['a','b'].
function clavesPermiso(v) {
  if (Array.isArray(v)) return v.map(function (x) { return String(x || '').trim(); }).filter(Boolean);
  return String(v || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
}
// Procesos va por escalones: gestionar trae mover la carpeta y mover la carpeta trae ver.
// Cupos, observaciones e inspecciones traen ver todas las visitas (igual que _permisosDe).
// → la clave del permiso marcado que ya incluye a `clave`, o ''.
function permisoIncluidoEn(clave, marcados) {
  var tiene = function (c) { return (marcados || []).indexOf(c) >= 0; };
  if (clave === 'verTodo') return ['inspecciones', 'cupos', 'observaciones'].filter(tiene)[0] || '';
  if ((clave === 'procesosVer' || clave === 'carpetas') && tiene('procesosGestionar')) return 'procesosGestionar';
  return clave === 'procesosVer' && tiene('carpetas') ? 'carpetas' : '';
}
// Cómo se dice cada permiso en Equipo: en su casilla y dentro de una frase («Además: …»).
var TEXTO_PERMISO = {
  verTodo: ['Ver todas las visitas y el Tablero', 've todas las visitas'],
  radicar: ['Registrar radicados', 'registra radicados'],
  asignar: ['Asignar visitas y anular radicados', 'asigna visitas y anula radicados'],
  editarAjenas: ['Diligenciar visitas de otros', 'diligencia visitas de otros'],
  completar: ['Completar y reabrir', 'completa y reabre visitas'],
  reiterados: ['Agregar y quitar reiterados', 'agrega y quita reiterados'],
  exportar: ['Exportar desde Buscar', 'exporta desde Buscar'],
  reglasAgenda: ['Cambiar reglas y bloquear días', 'cambia reglas y bloquea días de la Agenda'],
  inspecciones: ['Programar inspecciones al lugar', 'programa inspecciones al lugar'],
  cancelarInspeccion: ['Cancelar inspecciones al lugar', 'cancela inspecciones al lugar'],
  pedirCita: ['Pedir cita', 'pide citas'],
  cupos: ['Administrar cupos y citas', 'administra cupos y citas'],
  observaciones: ['Escribir el resumen de las audiencias', 'escribe el resumen de las audiencias'],
  procesosVer: ['Ver procesos', 've los procesos'],
  carpetas: ['Mover carpetas', 'mueve carpetas'],
  procesosGestionar: ['Gestionar procesos', 'gestiona procesos'],
  administrar: ['Bandeja, Evidencias y Actividad', 'entra a Bandeja, Evidencias y Actividad']
};
function textoPermiso(p, enFrase) {
  var t = TEXTO_PERMISO[p.clave];
  return t ? t[enFrase ? 1 : 0] : p.nombre;
}
function listaConY(l) {
  return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1];
}
// Lo que hay en `a` y no en `b`, sin repetir los pasos de Procesos que otro ya incluye.
function permisosDeMas(a, b) {
  var mas = clavesPermiso(a).filter(function (c) { return clavesPermiso(b).indexOf(c) < 0; });
  return mas.filter(function (c) { return c === 'verTodo' || !permisoIncluidoEn(c, mas); });
}
// En qué se sale una persona de lo que trae su rol: ['Además: mueve carpetas', 'No exporta desde Buscar'].
function diferenciasAcceso(u, porRol, catalogo) {
  var base = permisosEfectivosPersona(u.rol, [], [], porRol, catalogo);
  var frase = function (cs) {
    return listaConY((catalogo || []).filter(function (p) { return cs.indexOf(p.clave) >= 0; })
      .map(function (p) { return textoPermiso(p, true); }));
  };
  var mas = frase(permisosDeMas(u.permisos, base)), menos = frase(permisosDeMas(base, u.permisos));
  return [mas ? 'Además: ' + mas : '', menos ? 'No ' + menos : ''].filter(Boolean);
}

// Tocar una casilla. Al quitar un permiso se van también los que solo estaban por venir
// incluidos en él (si su rol no los trae): dejarlos marcados los daría sin que nadie lo decida.
function alternarPermiso(clave, marcados, delRol) {
  var m = clavesPermiso(marcados);
  if (m.indexOf(clave) < 0) return m.concat([clave]);
  var queda = m.filter(function (c) { return c !== clave; });
  // En cadena: sin «gestionar» se va «mover la carpeta», y sin ella, «ver procesos».
  for (var n = -1; n !== queda.length;) {
    n = queda.length;
    queda = queda.filter(function (c) {
      return !permisoIncluidoEn(c, m) || permisoIncluidoEn(c, queda) || clavesPermiso(delRol).indexOf(c) >= 0;
    });
  }
  return queda;
}
// Lo marcado en la lista → lo que se guarda: extra = marcado que el rol no trae;
// quitados = lo que el rol trae y no está marcado. Lo que viene incluido en otro
// permiso (permisoIncluidoEn) no cuenta como agregado ni como quitado: lo suma el servidor.
function planPermisosPersona(rol, marcados, porRol) {
  var delRol = clavesPermiso((porRol || {})[String(rol || '').toUpperCase()] || (porRol || {}).INSPECTOR);
  var m = clavesPermiso(marcados);
  return {
    extra: m.filter(function (c) { return delRol.indexOf(c) < 0 && !permisoIncluidoEn(c, m); }),
    quitados: delRol.filter(function (c) { return m.indexOf(c) < 0 && !permisoIncluidoEn(c, m); })
  };
}
// Lo que efectivamente tiene con un plan: lo del rol + extra − quitados.
function permisosEfectivosPersona(rol, extra, quitados, porRol, catalogo) {
  var delRol = clavesPermiso((porRol || {})[String(rol || '').toUpperCase()] || (porRol || {}).INSPECTOR);
  var ex = clavesPermiso(extra), qu = clavesPermiso(quitados);
  var tiene = {};
  (catalogo || []).forEach(function (p) {
    tiene[p.clave] = qu.indexOf(p.clave) < 0 && (delRol.indexOf(p.clave) >= 0 || ex.indexOf(p.clave) >= 0);
  });
  if (tiene.procesosGestionar) tiene.carpetas = true;
  if (tiene.carpetas) tiene.procesosVer = true;
  if (tiene.cupos || tiene.observaciones || tiene.inspecciones) tiene.verTodo = true;
  return (catalogo || []).map(function (p) { return p.clave; }).filter(function (c) { return tiene[c]; });
}

function ordenPoliciaDe(f) {
  var s = String((f && (f['N° ORDEN DE POLICIA'] || f['N ORDEN DE POLICIA'])) || '').trim();
  var u = s.toUpperCase();
  return (u === 'N/A' || u === 'NA' || u === 'NO APLICA') ? '' : s;
}

// ¿El documento de la visita (acta o informe) espera la orden de policía
// escaneada? (decisiones del usuario 2026-11-03): sí con toda orden nueva —
// un N° de orden real que ninguna visita anterior del mismo radicado tenía —
// mientras no esté en Drive. Con o sin suspensión: en oficio hay orden
// aunque no se suspenda. Un seguimiento que repite la orden de una visita
// anterior no la exige (ese papel es de la otra visita). Sin la lista de
// visitas (null) un seguimiento la exige igual: en la duda, se espera la
// orden. Medido el 2026-11-03: desde el escáner (09/09), 12 de 30 visitas
// con orden la dejaron sin escanear (6 de oficio sin suspensión).
//   v = { orden, linkOrden, nVisita, radicado, fila, preventiva }
// La orden preventiva se hace en la oficina: su papel nunca se exige (2026-12-28).
function faltaOrdenEscaneada(v, datos) {
  var orden = ordenPoliciaDe({ 'N° ORDEN DE POLICIA': v && v.orden });
  if (!orden || String(v.linkOrden || '').trim() || esOrdenPreventiva(orden, v.preventiva)) return false;
  var n = parseInt(v.nVisita, 10) || 1;
  if (n <= 1 || !Array.isArray(datos)) return true;
  // «2026-9-386» y «2026-09-386» son la misma orden.
  var clave = normOrdenAudiencias(orden) || orden.toUpperCase();
  var esta = { RADICADO: v.radicado, _idx: v.fila };
  return !visitasDelCaso(datos, esta).some(function (x) {
    if (x === esta || (parseInt(x['N° VISITA'] || x['N VISITA'], 10) || 1) >= n) return false;
    var o = ordenPoliciaDe(x);
    return !!o && (normOrdenAudiencias(o) || o.toUpperCase()) === clave;
  });
}

// Orden de policía que ya tenía una visita anterior del mismo caso (2026-12-17): solo la app reparte
// números y un caso lleva uno solo, así que una visita de seguimiento usa esa en vez de pedir otro.
// La más nueva gana; la de otra dirección no cuenta. '' si no hay. tests/orden-visita.test.js.
function ordenAnteriorDelCaso(v, datos) {
  var n = parseInt(v && v.nVisita, 10) || 1;
  if (n <= 1 || !Array.isArray(datos)) return '';
  var esta = { RADICADO: v.radicado, _idx: v.fila };
  var mejor = '', nMejor = 0;
  visitasDelCaso(datos, esta).forEach(function (x) {
    if (x === esta) return;
    var nx = parseInt(x['N° VISITA'] || x['N VISITA'], 10) || 1;
    if (nx >= n || otroLugar(v.direccion, _direccionDeFila(x))) return;
    var o = ordenPoliciaDe(x);
    if (o && nx > nMejor) { mejor = o; nMejor = nx; }
  });
  return mejor;
}

// Expediente del caso (col EXPEDIENTE, 2026-10-19): dígitos o vacío. 'NUEVO'
// no es un expediente, es «aún sin expediente» — misma lectura que el campo
// al asignar, donde vacío significa NUEVO. tests/expediente.test.js.
function expedienteDe(f) {
  var s = String((f && f['EXPEDIENTE']) == null ? '' : f['EXPEDIENTE']).trim();
  var u = s.toUpperCase();
  return (!s || u === 'NUEVO') ? '' : s;
}

// El expediente del caso para las filas que no lo tienen anotado (decisión del
// usuario 2026-12-02): si otra visita del mismo radicado lo tiene, la fila lo
// muestra (Programación). Solo radicados de caso (esRadicadoDeCaso: las filas
// V2 «OPERATIVO», «QUEJA VERBAL»… no se juntan). Con varios expedientes en el
// caso gana el de la visita más nueva (_idx mayor). Devuelve copias solo de
// las filas que cambian; las demás son el mismo objeto.
function conExpedienteDelCaso(filas) {
  var porCaso = {};
  (filas || []).forEach(function (f, i) {
    var exp = expedienteDe(f);
    var rad = String((f && f['RADICADO']) || '').trim();
    if (!exp || !esRadicadoDeCaso(rad)) return;
    var k = claveRadicado(rad);
    var orden = f._idx != null ? Number(f._idx) : i;
    (porCaso[k] = porCaso[k] || []).push({ exp: exp, orden: orden, dir: _direccionDeFila(f) });
  });
  Object.keys(porCaso).forEach(function (k) { porCaso[k].sort(function (a, b) { return b.orden - a.orden; }); });
  return (filas || []).map(function (f) {
    if (!f || expedienteDe(f)) return f;
    var rad = String(f['RADICADO'] || '').trim();
    var x = esRadicadoDeCaso(rad) ? (porCaso[claveRadicado(rad)] || []).filter(function (o) { return !otroLugar(o.dir, _direccionDeFila(f)); })[0] : null;
    return x ? Object.assign({}, f, { EXPEDIENTE: x.exp }) : f;
  });
}

// Un radicado puede denunciar varias direcciones y cada una lleva su expediente y su N° de orden (2026-12-22,
// regla del despacho). Son lugares distintos solo si las dos placas se reconocen; si no, no se separa.
function otroLugar(a, b) {
  var x = claveDireccionCatastro(a), y = claveDireccionCatastro(b);
  return !!x && !!y && x.base !== y.base;
}

// Cómo se identifica la visita en pantalla (decisión del usuario 2026-10-19):
// con expediente, la tarjeta muestra «Exp. 2201» en lugar del radicado y el
// radicado pasa al title; sin expediente, el radicado como siempre. En la
// ficha y «Ver datos» se muestran los dos porque ahí se gestiona. `secundario`
// es '' cuando principal ya es el radicado.
function identificadorVisita(f) {
  var exp = expedienteDe(f);
  var rad = String((f && f['RADICADO']) || '').trim();
  return exp ? { principal: 'Exp. ' + exp, secundario: rad } : { principal: rad, secundario: '' };
}

// Id de un archivo de Drive a partir de su enlace (`/d/<id>/` o `?id=<id>`),
// '' si no es un enlace de archivo. Para armar la vista previa embebida.
function idArchivoDrive(link) {
  var s = String(link || '');
  var m = /\/d\/([a-zA-Z0-9_-]{20,})/.exec(s) || /[?&]id=([a-zA-Z0-9_-]{20,})/.exec(s);
  return m ? m[1] : '';
}

// Qué le falta a una visita INICIADA para poder cerrarse: acta, orden
// escaneada (solo si la visita tiene N° de orden real) y registro
// fotográfico. La lista la arma faltantesEntregables, que es la misma que
// pinta la cabecera del formulario: antes cada lado traía su copia y no
// coincidían. El registro cuenta siempre que no exista, porque la fila no
// dice si ya hay fotos subidas (2026-10-02; el panel se alineó el 2026-10-29).
function entregablesFaltantes(fila) {
  if (!fila) return [];
  if (estadoBuscarDe(fila) !== 'INICIADO') return [];
  return faltantesEntregables({
    documento: documentoVisita(fila),
    // El acta cuenta en Sheet o en PDF.
    tieneActa: !!(fila['LINK_XLSX_ACTA'] || fila['LINK_PDF_ACTA']),
    tieneInforme: !!fila['LINK_DOCX_INFORME'],
    ordenRelevante: !!ordenPoliciaDe(fila) && !esOrdenPreventiva(ordenPoliciaDe(fila), ordenPreventivaDe(fila)),
    ordenEscaneada: !!fila['LINK_ORDEN_POLICIA'],
    tieneRF: !!fila['LINK_REGISTRO_FOTOS'],
  });
}

// La regla de los entregables, a partir de los datos sueltos, para que el
// formulario (cabecera de nueva-visita.jsx), Buscar, la ficha y la gestión
// pidan exactamente lo mismo:
//   · acta **o** informe: con uno de los dos basta (ficha v2, 2026-10-25) —
//     el que existe documenta la visita y el otro no se pide;
//   · la orden escaneada solo si la visita tiene N° de orden real;
//   · el registro fotográfico siempre que la visita se documente con acta
//     (con informe técnico no lleva: decisión del usuario 2026-10-15).
//   p = { documento: 'ACTA'|'INFORME', tieneActa, tieneInforme,
//         ordenRelevante, ordenEscaneada, tieneRF }
function faltantesEntregables(p) {
  p = p || {};
  var out = [];
  if (p.documento === 'INFORME') {
    if (!p.tieneInforme && !p.tieneActa) out.push('Informe');
    if (p.ordenRelevante && !p.ordenEscaneada) out.push('Orden escaneada');
    return out;
  }
  if (!p.tieneActa && !p.tieneInforme) out.push('Acta');
  if (p.ordenRelevante && !p.ordenEscaneada) out.push('Orden escaneada');
  if (!p.tieneRF) out.push('Registro fotográfico');
  return out;
}

// Con qué documento se cierra la visita (columna DOCUMENTO_VISITA, decisión
// del usuario 2026-10-15): 'INFORME' (no lleva acta; el texto no tiene el
// tope de la celda del acta) o 'ACTA', que es lo de siempre y lo que vale
// con la columna vacía. Acepta la fila de BD o el valor suelto.
function documentoVisita(fila) {
  var v = fila && typeof fila === 'object' ? fila['DOCUMENTO_VISITA'] : fila;
  return String(v || '').trim().toUpperCase() === 'INFORME' ? 'INFORME' : 'ACTA';
}

// Las visitas de `miNombre` en tres grupos:
//   hacer  [{ f, dias }]          PENDIENTE/ASIGNADO visibles hoy (asignadaVisibleHoy)
//   curso  [{ f, dias, faltan }]  INICIADO
//   hechas [{ f, fecha }]         COMPLETADO, la más reciente primero
// `dias` son días hábiles (diasSinIniciar / diasSinCompletar): la misma
// cuenta de las alertas de Inicio, para que una visita diga el mismo número
// en las dos pantallas. En hacer y curso va primero la más demorada; la que
// no tiene fecha legible (dias null) va al final, no desaparece.
// Regla del diligenciador vía _esVisitaDe. Sin nombre no devuelve nada: aquí
// «sin filtro» serían las visitas de todos.
function agruparMisVisitas(filas, miNombre, hoy) {
  var out = { hacer: [], curso: [], hechas: [] };
  if (!String(miNombre || '').trim()) return out;
  var ref = hoy instanceof Date ? hoy : (parsearFecha(hoy) || new Date());
  (filas || []).forEach(function (f) {
    if (!f || !_esVisitaDe(f, miNombre)) return;
    var e = _normEstadoVisitaBD(f['ESTADO VISITA'] || f[13] || '');
    if (e === 'PENDIENTE' || e === 'ASIGNADO') {
      if (!asignadaVisibleHoy(f, ref)) return;
      out.hacer.push({ f: f, dias: diasSinIniciar(f, ref) });
    } else if (e === 'INICIADO') {
      out.curso.push({ f: f, dias: diasSinCompletar(f, ref), faltan: entregablesFaltantes(f) });
    } else if (e === 'COMPLETADO') {
      out.hechas.push({ f: f, fecha: parsearFecha(f['FECHA DE VISITA'] || '') || parsearFecha(f['FECHA DEVOLUCION'] || '') });
    }
  });
  var porDemora = function (a, b) {
    return (b.dias == null ? -1 : b.dias) - (a.dias == null ? -1 : a.dias);
  };
  out.hacer.sort(porDemora);
  out.curso.sort(porDemora);
  out.hechas.sort(function (a, b) {
    return (b.fecha ? b.fecha.getTime() : 0) - (a.fecha ? a.fecha.getTime() : 0);
  });
  return out;
}

// Completadas por mes de visita, en el orden en que llegan (la más reciente
// primero). `limite` corta cuántas se pintan en total, pero `total` cuenta
// todas las del mes: el rótulo no puede decir «3» porque el resto esté tras
// «Mostrar más». El año solo se escribe si no es el actual.
var _MESES_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function mesesMisVisitas(hechas, limite, hoy) {
  var ref = hoy instanceof Date ? hoy : (parsearFecha(hoy) || new Date());
  var tope = limite == null ? Infinity : limite;
  var out = [], idx = {};
  (hechas || []).forEach(function (h, i) {
    var d = h.fecha;
    var k = d ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') : '';
    if (idx[k] === undefined) {
      idx[k] = out.length;
      var mes = d && _MESES_ES[d.getMonth()];
      out.push({
        clave: k, total: 0, items: [],
        rotulo: hechas.length === 1 ? '' : d
          ? mes.charAt(0).toUpperCase() + mes.slice(1) + (d.getFullYear() !== ref.getFullYear() ? ' de ' + d.getFullYear() : '')
          : 'Sin fecha de visita',
      });
    }
    out[idx[k]].total++;
    if (i < tope) out[idx[k]].items.push(h);
  });
  return out.filter(function (g) { return g.items.length > 0; });
}

// Recorrido del caso para el panel: radicada → asignada → visita → completada.
// Cada paso: { clave, rotulo, valor, hecho, espera, dias }. `espera` marca el
// paso donde el caso está detenido (uno solo, o ninguno si ya se completó) y
// `dias` los días hábiles que lleva ahí. `valor` es la fecha DD/MM/AAAA, o
// «Sin iniciar» / «Sin completar» en el paso detenido, o '' si no hay dato.
function recorridoVisita(fila, hoy) {
  if (!fila) return [];
  var e = _normEstadoVisitaBD(fila['ESTADO VISITA'] || fila[13] || '');
  var empezada = e === 'INICIADO' || e === 'COMPLETADO';
  var completa = e === 'COMPLETADO';
  var fRad = formatearFecha(fila['FECHA RADICADO'] || '');
  var fAsig = formatearFecha(fila['FECHA ASIGNACION VISITA'] || '');
  var pasos = [
    { clave: 'radicada', rotulo: 'Radicada', valor: fRad, hecho: !!fRad },
    { clave: 'asignada', rotulo: 'Asignada', valor: fAsig, hecho: !!fAsig },
    { clave: 'visita', rotulo: 'Visita', valor: empezada ? formatearFecha(fila['FECHA DE VISITA'] || '') : '', hecho: empezada },
    { clave: 'completada', rotulo: 'Completada', valor: completa ? formatearFecha(fila['FECHA DEVOLUCION'] || '') : '', hecho: completa },
  ];
  pasos.forEach(function (p) { p.espera = false; p.dias = null; });
  if (!empezada) {
    pasos[2].espera = true; pasos[2].valor = 'Sin iniciar'; pasos[2].dias = diasSinIniciar(fila, hoy);
  } else if (!completa) {
    pasos[3].espera = true; pasos[3].valor = 'Sin completar'; pasos[3].dias = diasSinCompletar(fila, hoy);
  }
  return pasos;
}

// ── Inicio del inspector: lo que Mis visitas hereda de Inicio (2026-10-05) ──
// Misma regla que los indicadores de Inicio para que las dos pantallas no
// puedan decir números distintos por una visita que cuenta en una y no en la
// otra.

// Completadas del mes actual y del anterior, por FECHA DE VISITA (el día que
// el inspector salió, no el de devolución: una visita de fin de mes devuelta
// al siguiente contaba en el mes equivocado). Recibe las `hechas` de
// agruparMisVisitas — la regla del diligenciador ya está aplicada.
function completadasMesesVisita(hechas, hoy) {
  var ref = hoy instanceof Date ? hoy : (parsearFecha(hoy) || new Date());
  var ant = new Date(ref.getFullYear(), ref.getMonth() - 1, 1);
  var out = { actual: 0, anterior: 0 };
  (hechas || []).forEach(function (h) {
    var d = parsearFecha((h && h.f && h.f['FECHA DE VISITA']) || '');
    if (!d) return;
    if (d.getMonth() === ref.getMonth() && d.getFullYear() === ref.getFullYear()) out.actual++;
    else if (d.getMonth() === ant.getMonth() && d.getFullYear() === ant.getFullYear()) out.anterior++;
  });
  return out;
}

// Audiencia (FECHA CITACION) a ≤DIAS_ALERTA_AUDIENCIA días hábiles: la única
// alerta urgente que queda. Franja de Inicio y de Mis visitas — una sola regla.
// Solo visitas INICIADO (sin visita no hay citación pendiente de cierre).
// Devuelve [{ f, dias }] con la más próxima primero; 0 = hoy.
var DIAS_ALERTA_AUDIENCIA = 3;
// La cita de una visita (2026-12-28), «DD/MM/YYYY · 9:00 AM»: la vigente que manda el servidor
// (CITA_VIGENTE, un campo de lectura: no se guarda ni va al formulario ni al acta) y, si no hay, la
// escrita en la visita, que es la citación que se dejó ese día y no cambia cuando la audiencia se mueve.
// CITA_LIBERADA = 'SI': esa audiencia se movió o se liberó, ya no es una audiencia (2026-12-30).
// `sinVerificar`: el servidor no pudo leer la agenda, que no es lo mismo que no tener audiencia.
function citaDeVisita(f) {
  var vigente = String((f && f['CITA_VIGENTE']) || '').trim();
  var escrita = f && f['CITA_LIBERADA'] === 'SI' ? '' : String((f && f['FECHA CITACION']) || '').trim();
  return parsearFecha(vigente.split(' · ')[0]) ? { texto: vigente, sinVerificar: false }
    : { texto: escrita, sinVerificar: vigente === 'SIN VERIFICAR' };
}
// Lo que cambia en el formulario si el servidor dejó otra carpeta (la enviada era de otra visita, o esta
// ya tenía una); null si quedó la que se envió. La de fotos se vuelve a pedir.
function carpetaTrasGuardar(r, enviada) {
  if (!r || typeof r.linkDrive !== 'string' || r.linkDrive === (enviada || '')) return null;
  var m = r.linkDrive.match(/folders\/([A-Za-z0-9_-]+)|[?&]id=([A-Za-z0-9_-]+)/);
  return { linkDrive: r.linkDrive, idCarpetaVisita: m ? m[1] || m[2] : '', idCarpetaFotos: '' };
}
function audienciasProximas(filas, nombre, hoy) {
  var ref = hoy instanceof Date ? hoy : (parsearFecha(hoy) || new Date());
  var out = [];
  (filas || []).forEach(function (f) {
    if (!f || !_esVisitaDe(f, nombre)) return;
    if (_normEstadoVisitaBD(f['ESTADO VISITA'] || f[13] || '') !== 'INICIADO') return;
    var d = parsearFecha(citaDeVisita(f).texto.split(' · ')[0]);
    if (!d) return;
    var n = _diasHabilesEntre(ref, d);
    if (n == null || n < 0 || n > DIAS_ALERTA_AUDIENCIA) return;
    out.push({ f: f, dias: n });
  });
  out.sort(function (a, b) { return a.dias - b.dias; });
  return out;
}

// ── Barrio oficial del POT de cada visita (E5 «Buscar» y E7 «Tablero», 2026-10-08) ──
// Base compartida; salió de herramientas/barrio-pot (ver su INFORME.md: regla, cifras y
// casos a revisar). Lógica pura. Regla:
//   1. Con coordenadas dentro de un barrio del POT → ese barrio (fuente 'punto'). El punto manda.
//   2. Sin punto (o punto fuera de toda capa) → por el nombre escrito, con clave canónica + alias
//      (fuente 'nombre'). Si el nombre existe en dos comunas (Guasimalito 9 y 10), decide la
//      comuna de la fila.
//   3. Con punto y un nombre escrito que es otro barrio del POT, se informa `conflictoM` (metros
//      del punto al barrio escrito); `revisar` si pasa de UMBRAL_REVISAR_BARRIO_M.
// Datos: barrios-mapa.json (arreglo `barrios`) + `proj` de comunas-mapa.json. claveBarrioPot NO
// es claveBarrio (arriba): esta quita «Vda.» y «Nº» y junta los espacios para comparar con el POT.

var UMBRAL_REVISAR_BARRIO_M = 1000;

// Misma clave que `_canonBarrio` de nueva-visita.jsx: sin tildes, sin «Vda.», sin «Nº», sin signos ni espacios.
// Así 'Zona Industrial #1' ≡ 'Zona Industrial Nº1' y 'Hatoviejo' ≡ 'Hato Viejo' sin alias.
function claveBarrioPot(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
    .replace(/^VDA\.?\s*/, '')
    .replace(/N[º°]/g, '')
    .replace(/[^A-Z0-9]+/g, '');
}

// Lo que la clave no salva: artículos, plurales, abreviaturas y nombres de uso común.
// Clave canónica de lo escrito (BD o lista del formulario) → nombre exacto en el POT.
// Cada alias está respaldado por dónde caen los puntos de esas filas (INFORME.md).
var ALIAS_BARRIO_POT = {
  ELCONGOLO: 'Congolo',
  LANAVARRA: 'Navarra',
  GRANAVENIDA: 'La Gran Avenida',
  NIQUIABIFAMILIARES: 'Niquia Bifamiliar',
  NAZARET: 'Nazareth',
  RINCONSANTOS: 'Rincon Santo',
  JOSEANTONIOGALAN: 'Jose A. Galan',
  VILLASDEOCCIDENTE: 'Villa de Occidente',
  ROSALESDETERRANOVA: 'Terranova',
};
// Nombres que no se pueden resolver sin punto: abarcan varios barrios del POT.
var NOMBRES_BARRIO_AMBIGUOS = new Set(['NIQUIA']);

function _bpAnillos(d) {
  return String(d).split('M').filter(Boolean)
    .map(seg => seg.replace(/Z/gi, '').split('L').map(p => p.trim().split(/[ ,]+/).map(Number)));
}
function _bpDentro(x, y, rings) {
  let ok = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ok = !ok;
    }
  }
  return ok;
}
function _bpDistSegmento(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

// barrios: arreglo de barrios-mapa.json (`n`, `c`, `d`, `b`); proj: `proj` de comunas-mapa.json.
function crearIndiceBarriosPot(barrios, proj) {
  const lista = barrios.map((b, i) => ({
    i, n: b.n, c: String(b.c), clave: claveBarrioPot(b.n), bb: b.b, rings: _bpAnillos(b.d),
  }));
  const porClave = new Map();
  lista.forEach(b => {
    if (!porClave.has(b.clave)) porClave.set(b.clave, []);
    porClave.get(b.clave).push(b);
  });
  // 1° de latitud ≈ 110,57 km; la proyección usa la misma escala en x (lon·cos lat), así que vale para ambos ejes.
  return { lista, porClave, proj, metrosPorUnidad: 110574 / proj.s };
}

function _bpProyectar(idx, lat, lon) {
  const p = idx.proj;
  return [(lon * p.k - p.minX) * p.s, (p.maxY - lat) * p.s];
}

function _bpCoordValida(lat, lon) {
  return Number.isFinite(lat) && Number.isFinite(lon) && lat > 6.2 && lat < 6.45 && lon > -75.65 && lon < -75.45;
}

function barrioPotPorPunto(idx, lat, lon) {
  if (!_bpCoordValida(lat, lon)) return null;
  const [x, y] = _bpProyectar(idx, lat, lon);
  return idx.lista.find(b => x >= b.bb[0] && x <= b.bb[2] && y >= b.bb[1] && y <= b.bb[3] && _bpDentro(x, y, b.rings)) || null;
}

// comuna: la de la fila, para desempatar nombres repetidos en el POT.
function barrioPotPorNombre(idx, nombre, comuna) {
  let k = claveBarrioPot(nombre);
  if (!k || NOMBRES_BARRIO_AMBIGUOS.has(k)) return null;
  if (ALIAS_BARRIO_POT[k]) k = claveBarrioPot(ALIAS_BARRIO_POT[k]);
  const cands = idx.porClave.get(k);
  if (!cands) return null;
  if (cands.length === 1) return cands[0];
  return cands.find(b => b.c === String(comuna || '')) || cands[0];
}

// Metros desde el punto hasta el borde del barrio (0 si cae _bpDentro).
function distanciaABarrioPotM(idx, lat, lon, barrio) {
  const [x, y] = _bpProyectar(idx, lat, lon);
  if (_bpDentro(x, y, barrio.rings)) return 0;
  let m = Infinity;
  for (const r of barrio.rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) m = Math.min(m, _bpDistSegmento(x, y, r[j][0], r[j][1], r[i][0], r[i][1]));
  }
  return Math.round(m * idx.metrosPorUnidad);
}

// fila: { lat, lon, barrio, comuna } (números o textos con coma decimal).
// Devuelve { barrio, comuna, fuente: 'punto'|'nombre'|null, conflictoM: número|null, revisar: bool }.
function barrioPotDe(idx, fila) {
  const lat = typeof fila.lat === 'string' ? parseFloat(fila.lat.replace(',', '.')) : fila.lat;
  const lon = typeof fila.lon === 'string' ? parseFloat(fila.lon.replace(',', '.')) : fila.lon;
  const porNombre = barrioPotPorNombre(idx, fila.barrio, fila.comuna);
  const porPunto = barrioPotPorPunto(idx, lat, lon);
  if (porPunto) {
    let conflictoM = null;
    if (porNombre && porNombre.clave !== porPunto.clave) conflictoM = distanciaABarrioPotM(idx, lat, lon, porNombre);
    return { barrio: porPunto.n, comuna: porPunto.c, fuente: 'punto', conflictoM, revisar: conflictoM != null && conflictoM >= UMBRAL_REVISAR_BARRIO_M };
  }
  if (porNombre) return { barrio: porNombre.n, comuna: porNombre.c, fuente: 'nombre', conflictoM: null, revisar: false };
  return { barrio: '', comuna: '', fuente: null, conflictoM: null, revisar: false };
}

// ── Buscar (E5): caso preparado, filtros con facetas y orden «Más urgente» (2026-10-08) ──
// Lógica pura: la pantalla solo pinta. Sale de la maqueta aprobada (propuesta-buscar.html),
// que trabajaba con datos inventados; aquí cada «caso» se arma desde una fila real de
// BD VISITAS (por nombre de columna, nunca por índice).
//   prepararCasoBuscar(f, idxBarrios, hoy)   → caso con todo lo derivado, una sola vez por fila
//   visitasDelCaso(datos, f)                 → las filas del caso de f (misma clave del grupo)
//   filtrosBuscarVacios()                    → estado inicial (todos los estados, completadas incluidas)
//   filtrarBuscar(casos, S, excepto)         → casos que pasan; `excepto` deja fuera un grupo
//                                              (así cada faceta cuenta sus alternativas, no «0»)
//   conteoFacetaBuscar(casos, S, grupo, fn)  → Map(valor → cuántos verías si lo eliges)
//   ordenarCasosBuscar(lista, orden, q)      → 'urg' | 'rec' | 'rad' | 'dir' | 'mod'
var BUSCAR_ESTADOS = ['PENDIENTE', 'ASIGNADO', 'INICIADO', 'COMPLETADO', 'CERRADO'];
var BUSCAR_ESTADOS_VIVOS = ['PENDIENTE', 'ASIGNADO', 'INICIADO'];

// Estado de una fila tal como la agrupa Buscar (2026-10-15). La BD trae, sobre
// todo en radicados viejos, estados de V2 que no son ninguno de los cuatro
// (COMPLETADA, PQR PENDIENTE, DESCARGADA GESTION, PQR CADUCIDAD, OPERATIVO,
// NO APLICA, vacío…): antes no pasaban el filtro de estado y Buscar no los
// encontraba nunca. Las variantes se pliegan al estado de la app; lo cerrado
// por otra vía y lo que la columna A da por «NO COMPETENCIA» (más de 3 años
// sin completar) es 'CERRADO', «Cerradas sin visita»: se encuentra, pero no se
// gestiona.
var _PENDIENTE_BUSCAR = { 'PENDIENTE': 1, 'PENDIENTES': 1, 'PROGRAMADA': 1, 'PQR PENDIENTE': 1, 'PENDIENTE PQR': 1 };
function esNoCompetenciaFila(f) {
  // La inspección al lugar de un radicado viejo es un proceso abierto, no caducidad.
  // Una visita ASIGNADA o INICIADA tampoco (2026-11-05, decisión del usuario):
  // la columna A solo mira la fecha de radicado y la marcaba «NO COMPETENCIA»
  // con la visita asignada o a medio diligenciar, y nadie podía hacerla.
  return /NO\s+COMPETENCIA/.test(String((f && f['ATENCION PQR']) || '').toUpperCase()) &&
    !esInspeccionLugar(f) && !_visitaEnCursoFila(f);
}
function _visitaEnCursoFila(f) {
  var e = _normEstadoVisitaBD((f && (f['ESTADO VISITA'] || f[13])) || '');
  return e === 'INICIADO' || e === 'INICIADA' || e === 'ASIGNADO' || e === 'ASIGNADA';
}
// Una PENDIENTE que ya tiene inspector Y fecha de asignación es, en la
// práctica, una asignada (casi siempre filas de V2, o «Iniciar» sin asignar):
// cuenta como ASIGNADA en todas partes —Buscar, la tarjeta, Atención e Inicio—
// (auditoría de diseño, F06, decisión del usuario 2026-12-16). Antes salía
// atrasada en Mis visitas y no aparecía en Atención. Sin fecha de asignación
// sigue PENDIENTE y sin reloj de demora. No toca la BD.
function pendienteAsignada(f) {
  if (!f) return false;
  var e = _normEstadoVisitaBD(f['ESTADO VISITA'] || f[13] || '');
  if (!_PENDIENTE_BUSCAR[e]) return false;
  return !!visitadoresBD(f) && !!parsearFecha(f['FECHA ASIGNACION VISITA'] || '');
}


// Igual que _ESTADOS_VIVOS_VISITA del servidor. Para reabrir manda el estado
// de la visita, aunque ATENCION PQR diga «NO COMPETENCIA» o ya tenga inspector.
function findOtherLiveVisit(row, rows) {
  if (!esRadicadoDeCaso(row.RADICADO)) return null;
  var key = claveRadicado(row.RADICADO);
  return (rows || []).find(function (other) {
    if (other === row || claveRadicado(other.RADICADO) !== key) return false;
    if (row.ID_VISITA && other.ID_VISITA ? other.ID_VISITA === row.ID_VISITA
      : row._idx != null && other._idx === row._idx) return false;
    var status = String(other['ESTADO VISITA'] || other[13] || '').trim().toUpperCase();
    return _PENDIENTE_BUSCAR[status] || _visitaEnCursoFila(other);
  }) || null;
}
function estadoBuscarDe(f) {
  var e = _normEstadoVisitaBD((f && (f['ESTADO VISITA'] || f[13])) || '');
  if (e === 'COMPLETADO' || e === 'COMPLETADA') return 'COMPLETADO';
  if (esNoCompetenciaFila(f)) return 'CERRADO';
  if (_PENDIENTE_BUSCAR[e]) return pendienteAsignada(f) ? 'ASIGNADO' : 'PENDIENTE';
  if (e === 'ASIGNADO' || e === 'ASIGNADA') return 'ASIGNADO';
  if (e === 'INICIADO' || e === 'INICIADA') return 'INICIADO';
  return 'CERRADO';
}
// Por qué una fila está «cerrada sin visita», en palabras de la BD.
function motivoCierreBuscar(f) {
  if (esNoCompetenciaFila(f)) return 'No competencia';
  var e = String((f && (f['ESTADO VISITA'] || f[13])) || '').trim();
  if (!e) return 'Sin estado';
  return e.charAt(0).toUpperCase() + e.slice(1).toLowerCase();
}
function _normBuscar(s) {
  var t = String(s == null ? '' : s).toUpperCase();
  if (t.normalize) t = t.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return t.replace(/\s+/g, ' ').trim();
}
function _sinCerosBuscar(s) { return String(s).replace(/\d+/g, function (n) { return String(parseInt(n, 10)); }); }
function _colBuscar(f, nombre) { return String((f && f[nombre]) == null ? '' : f[nombre]).trim(); }

// Nivel de la prioridad de la PQR → texto de filtro. Mismos cortes de nivelPrioridad.
function prioridadClaveBuscar(prioN) {
  if (!isFinite(prioN)) return 'Sin análisis';
  var p = nivelPrioridad(prioN);
  return p ? (p.nivel === 'Mínima' ? 'Baja' : p.nivel) : 'Sin análisis';
}

// Las visitas del caso de `f` dentro de `datos`, con la misma clave con que
// Buscar agrupa (_claveGrupoBQ): el radicado normalizado. Una fila sin
// radicado real (V2: «OPERATIVO», «QUEJA VERBAL»…) es un caso sola. `f` va
// primero y una sola vez, aunque `datos` traiga otra copia de su fila. La
// usa la gestión del admin en «Ver datos» (visita-detail-modal.jsx).
function visitasDelCaso(datos, f) {
  if (!f) return [];
  var rad = _colBuscar(f, 'RADICADO');
  if (!esRadicadoDeCaso(rad)) return [f];
  var k = claveRadicado(rad);
  return [f].concat((datos || []).filter(function (x) {
    return x && x._idx !== f._idx && claveRadicado(_colBuscar(x, 'RADICADO')) === k;
  }));
}

// Las mismas, pero solo las de su dirección: un radicado puede tener varios predios, cada uno con su inspección
// (2026-12-28). Una sin placa no se descarta.
function visitasDelLugar(datos, f) {
  return visitasDelCaso(datos, f).filter(function (x) { return x === f || !otroLugar(_direccionDeFila(f), _direccionDeFila(x)); });
}

function prepararCasoBuscar(f, idxBarrios, hoy) {
  var ref = hoy instanceof Date ? hoy : new Date();
  var refDia = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  var c = { id: f._idx, f: f };
  c.estado = estadoBuscarDe(f);
  c.motivoCierre = c.estado === 'CERRADO' ? motivoCierreBuscar(f) : '';

  // Radicado y tipo de caso
  c.rad = _colBuscar(f, 'RADICADO');
  c.nRad = radicadoConGuion(_normBuscar(c.rad));
  // Expediente: la casilla de texto libre también lo encuentra (TASK 2).
  c.exp = expedienteDe(f);
  c.nExp = _normBuscar(c.exp);
  c.tipo = !esRadicadoDeCaso(c.rad) ? 'V2' : (/^OFICIO-/i.test(c.rad) ? 'OFICIO' : 'PQR');
  var principal = claveRadicado(c.rad);
  c.reit = radicadosReiterados(f).filter(function (r) { return r !== principal; });
  c.nReit = c.reit;   // ya vienen como claves comparables (mayúsculas)
  c.nvis = parseInt(f['N° VISITA'] || f['N VISITA'] || 1, 10) || 1;
  var prioN = parseInt(_colBuscar(f, 'PRIORIDAD'), 10);
  c.prioN = prioN;
  c.prio = prioridadClaveBuscar(prioN);

  // Lugar: el punto manda; sin punto, el nombre escrito (barrioPotDe, E5a)
  c.dir = _colBuscar(f, 'DIRECCION INFRACCION') || _colBuscar(f, 'DIRECCION');
  c.nDir = _normBuscar(c.dir);
  c.kDir = claveBusquedaDireccion(c.dir);
  c.barrioTxt = _colBuscar(f, 'BARRIO/VEREDA') || _colBuscar(f, 'BARRIO');
  c.nBarrio = _normBuscar(c.barrioTxt);
  var originalDistrict = _colBuscar(f, 'COMUNA');
  c.lat = normalizarCoord(f['LATITUD'], 'lat');
  c.lon = normalizarCoord(f['LONGITUD'], 'lon');
  c.pot = idxBarrios ? barrioPotDe(idxBarrios, {
    lat: c.lat, lon: c.lon, barrio: c.barrioTxt, comuna: originalDistrict
  }) : null;
  var byPoint = c.pot && c.pot.fuente === 'punto';
  c.rural = !byPoint && (/^VDA\.?/i.test(c.barrioTxt) || /rural/i.test(originalDistrict));
  c.vereda = c.rural ? c.barrioTxt.replace(/^VDA\.?\s*/i, '').trim() : '';
  c.barrio = !c.rural && c.pot ? c.pot.barrio : '';
  c.comuna = c.rural ? '' : byPoint ? String(c.pot.comuna) : originalDistrict;
  // Se comparte solo la presentación. La fila original sigue intacta para editarla.
  c.location = {
    barrio: c.rural && c.vereda ? 'Vda. ' + c.vereda : c.barrio || c.barrioTxt,
    comuna: c.rural ? 'Rural' : c.comuna, rural: c.rural
  };
  c.nPot = _normBuscar(c.barrio);
  c.nDistrict = [originalDistrict, c.comuna].filter(Boolean).map(function (value) {
    return 'COMUNA ' + _normBuscar(value);
  });

  // Quién
  c.vis = String(visitadoresBD(f) || '').toUpperCase().split(/\s*[\/,]\s*/)
    .map(function (s) { return s.trim(); }).filter(Boolean);

  // Cuándo
  c.fRad = parsearFecha(f['FECHA RADICADO'] || '');
  c.fAsig = parsearFecha(f['FECHA ASIGNACION VISITA'] || '');
  c.fVis = parsearFecha(f['FECHA DE VISITA'] || '');
  c.fCierre = parsearFecha(f['FECHA DEVOLUCION'] || '');
  c.fCit = parsearFecha(citaDeVisita(f).texto.split(' · ')[0]);
  var t = Date.parse(f['ULTIMA_MODIFICACION'] || '');
  c.mod = isNaN(t) ? 0 : t;
  c.dCal = c.fRad ? Math.max(0, Math.round((refDia - new Date(c.fRad.getFullYear(), c.fRad.getMonth(), c.fRad.getDate())) / 86400000)) : 0;

  // Lo encontrado en la visita
  // Un chip del catálogo va entero y con su nombre vigente (el de A2 lleva
  // comas); el texto libre de V2 se parte como antes.
  c.infr = _colBuscar(f, 'TIPO DE INFRACCION').split('|').reduce(function (acc, s) {
    var v = nombreChipVigente(s);
    return acc.concat(_CONTRAVENCION_VALIDAS.has(v) ? [v] : v.split(/[·,;\n]+/));
  }, []).map(function (s) { return s.trim(); }).filter(Boolean);
  c.susp = _normBuscar(f['SUSPENSION DE LA OBRA']) === 'SI';
  c.orden = ordenPoliciaDe(f);
  c.nOrden = _normBuscar(c.orden);
  c.lic = _normBuscar(f['SE APORTO LICENCIA']);
  c.obra = _colBuscar(f, 'ESTADO OBRA');
  c.atiende = _colBuscar(f, 'NOMBRE PERSONA ATIENDE');
  c.nAtiende = _normBuscar(c.atiende);
  c.referencia = _colBuscar(f, 'REFERENCIA_DIRECCION');
  c.nRef = _normBuscar(c.referencia);

  // La vista de cierre usa los mismos entregables que el botón Completar.
  c.faltanCierre = entregablesFaltantes(f);
  c.lista = c.estado === 'INICIADO' && c.faltanCierre.length === 0;

  // «Más urgente»: nivel y días pasados de su propio plazo.
  //   3 = PQR crítica/alta vencida, o visita asignada/iniciada con 5+ días hábiles
  //   2 = PQR media vencida, o visita asignada/iniciada dentro del umbral
  //   1 = PQR con plazo aún vigente · 0 = PQR sin plazo · -1 = completada
  // Misma regla de la Agenda: antes de 2025 el radicado no compite.
  c.tier = -1; c.exceso = null;
  if (c.estado === 'PENDIENTE') {
    var plazo = (c.fRad && c.fRad.getFullYear() < 2025) ? 0 : (c.prioN >= 9 ? 5 : c.prioN >= 7 ? 20 : c.prioN >= 5 ? 30 : 0);
    if (plazo) { c.exceso = c.dCal - plazo; c.tier = c.exceso > 0 ? (c.prioN >= 7 ? 3 : 2) : 1; }
    else { c.exceso = c.dCal; c.tier = 0; }
  } else if (c.estado === 'ASIGNADO' || c.estado === 'INICIADO') {
    var d = c.estado === 'ASIGNADO' ? diasSinIniciar(f, ref) : diasSinCompletar(f, ref);
    d = d == null ? 0 : d;
    c.exceso = (d - 5) * 1.4;           // ×1,4 ≈ hábiles a calendario
    c.tier = d >= 5 ? 3 : 2;
  }
  return c;
}

// Estado inicial: todos los estados (decisión del usuario 2026-10-15), pero
// con ningún chip marcado (2026-10-25): sin selección se ve todo y tocar un
// chip deja solo ese estado. Antes arrancaban los cinco marcados y para ver
// uno había que desmarcar los otros cuatro.
function filtrosBuscarVacios() {
  return {
    q: '', estados: [],
    comunas: [], barrios: [], veredas: [], rural: false, sinPot: false,
    campo: 'rad', desde: '', hasta: '',            // campo: rad | asig | vis | cierre | cit
    visitador: [], mias: false, yo: '', tipo: [], nvis: [], reit: false, prio: [],
    infr: [], susp: false, orden: false, lic: [], obra: [], listas: false,
  };
}

// Marcar los cinco estados es lo mismo que no filtrar: se guarda vacío para que
// los chips no queden todos encendidos (selecciones guardadas antes de 2026-10-25).
function normEstadosBuscar(estados) {
  var e = (estados || []).filter(function (x) { return BUSCAR_ESTADOS.indexOf(x) !== -1; });
  return BUSCAR_ESTADOS.every(function (x) { return e.indexOf(x) !== -1; }) ? [] : e;
}

// ¿Qué parte de la fila coincide con el texto? '' si ninguna. Un radicado completo
// o un reiterado exacto sale siempre, sea cual sea su estado (ver esExactaBuscar).
function coincideBuscar(c, q) {
  var n = _normBuscar(q); if (!n) return '';
  // «Exp. 2315»: ese expediente exacto, sin ceros a la izquierda, y nada más.
  var expQ = _expedienteExplicito(n);
  if (expQ) return _expedienteComparable(c.f) === expQ ? 'exp' : '';
  if (c.nRad.indexOf(n) !== -1 || radicadoContiene(c.rad, n)) return 'rad';
  // El expediente son dígitos: cualquier número suelto podría calzar, así que
  // se exige coincidencia por subcadena en el número normalizado, igual que
  // el radicado, pero solo si la fila tiene expediente.
  if (c.nExp && c.nExp.indexOf(n) !== -1) return 'exp';
  if (c.nDir.indexOf(n) !== -1) return 'dir';
  var k = claveBusquedaDireccion(n);
  if (k && k.length >= 3 && c.kDir.indexOf(k) !== -1) return 'dirk';
  if (c.nBarrio.indexOf(n) !== -1 || (c.nPot && c.nPot.indexOf(n) !== -1)) return 'barrio';
  if (c.nDistrict && c.nDistrict.indexOf(n) !== -1) return 'comuna';
  // El radicado de oficio repite el N° de orden: «OFICIO-2026-9-15» también busca la orden.
  var nOrd = n.replace(/^OFICIO-?(?=\d)/, '');
  if (c.nOrden && (c.nOrden.indexOf(nOrd) !== -1 || _sinCerosBuscar(c.nOrden).indexOf(_sinCerosBuscar(nOrd)) !== -1)) return 'orden';
  if (c.nAtiende.indexOf(n) !== -1) return 'atiende';
  if (c.nRef && c.nRef.indexOf(n) !== -1) return 'ref';
  if (coincideReiterado(c.f, n)) return 'reit';
  return '';
}

// En la lista solo se explica una coincidencia si el dato buscado no está
// en la identificación habitual de la visita. Sin texto no hay motivo.
function motivoFilaBuscar(c, q) {
  var donde = coincideBuscar(c, q);
  if (donde === 'orden' && caseReference(c.f) === 'Orden ' + c.orden) return null;
  if (donde === 'orden') return { texto: 'coincide en orden de policía:', valor: c.orden };
  if (donde === 'atiende') return { texto: 'coincide en persona que atiende:', valor: c.atiende };
  if (donde === 'ref') return { texto: 'coincide en referencia:', valor: c.referencia };
  if (donde === 'reit') {
    var r = c.reit.find(function (x) { return radicadoContiene(x, q); });
    return { texto: 'coincide en reiterado:', valor: r || c.reit[0] };
  }
  return null;
}

function esExactaBuscar(c, q) {
  var n = _normBuscar(q); if (!n) return false;
  return c.nRad === radicadoConGuion(n) || c.nReit.indexOf(claveRadicado(n)) !== -1;
}

function _lugarBuscar(c, S) {
  if (!(S.comunas.length || S.barrios.length || S.veredas.length || S.rural || S.sinPot)) return true;
  if (c.rural) return S.veredas.length
    ? S.veredas.some(function (v) { return _normBuscar(v) === _normBuscar(c.vereda); })
    : S.rural;
  if (c.barrio && S.barrios.indexOf(c.barrio) !== -1) return true;
  if (!c.barrio && S.sinPot && (!S.comunas.length || S.comunas.indexOf(c.comuna) !== -1)) return true;
  // Comuna elegida: vale entera, salvo que se haya elegido algún barrio suyo (entonces acota).
  if (S.comunas.indexOf(c.comuna) !== -1) {
    return !S.barrios.some(function (b) { return _comunaDeBarrioBuscar(b) === c.comuna; });
  }
  return false;
}
// Comuna de un barrio del POT: se llena con registrarBarriosBuscar(barrios) al cargar barrios-mapa.json.
var _COMUNA_BARRIO_BUSCAR = {};
function registrarBarriosBuscar(barrios) {
  _COMUNA_BARRIO_BUSCAR = {};
  (barrios || []).forEach(function (b) { if (!_COMUNA_BARRIO_BUSCAR[b.n]) _COMUNA_BARRIO_BUSCAR[b.n] = String(b.c); });
}
function _comunaDeBarrioBuscar(n) { return _COMUNA_BARRIO_BUSCAR[n] || ''; }

var _CAMPO_FECHA_BUSCAR = { rad: 'fRad', asig: 'fAsig', vis: 'fVis', cierre: 'fCierre', cit: 'fCit' };
function _fechaISOaDate(s) {
  if (!s) return null;
  var p = String(s).split('-').map(Number);
  return new Date(p[0], p[1] - 1, p[2]);
}

function matchesSearchState(c, filters) {
  return !filters.estados.length || filters.estados.includes(c.estado) || esExactaBuscar(c, filters.q);
}

// Un predicado por grupo de filtro. El orden de las claves es el de BUSCAR_GRUPOS.
var BUSCAR_PREDICADOS = {
  estado: matchesSearchState,
  q: function (c, S) { return !S.q || !!coincideBuscar(c, S.q); },
  lugar: _lugarBuscar,
  fecha: function (c, S) {
    if (!S.desde && !S.hasta) return true;
    var d = c[_CAMPO_FECHA_BUSCAR[S.campo] || 'fRad']; if (!d) return false;
    var dia = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    if (S.desde && dia < _fechaISOaDate(S.desde)) return false;
    if (S.hasta && dia > _fechaISOaDate(S.hasta)) return false;
    return true;
  },
  visitador: function (c, S) { return !S.visitador.length || S.visitador.some(function (v) { return visitaDeBuscar(c, v); }); },
  mias: function (c, S) { return !S.mias || !S.yo || visitaDeBuscar(c, S.yo); },
  tipo: function (c, S) { return !S.tipo.length || S.tipo.indexOf(c.tipo) !== -1; },
  nvis: function (c, S) { return !S.nvis.length || S.nvis.indexOf(c.nvis > 1 ? 'seg' : 'pri') !== -1; },
  reit: function (c, S) { return !S.reit || c.reit.length > 0; },
  prio: function (c, S) { return !S.prio.length || S.prio.indexOf(c.prio) !== -1; },
  infr: function (c, S) { return !S.infr.length || S.infr.some(function (x) { return c.infr.indexOf(x) !== -1; }); },
  susp: function (c, S) { return !S.susp || c.susp; },
  orden: function (c, S) { return !S.orden || !!c.orden; },
  lic: function (c, S) { return !S.lic.length || S.lic.indexOf(c.lic) !== -1; },
  obra: function (c, S) { return !S.obra.length || S.obra.indexOf(c.obra) !== -1; },
  listas: function (c, S) { return !S.listas || c.lista; },
};
var BUSCAR_GRUPOS = Object.keys(BUSCAR_PREDICADOS);

// `excepto`: un grupo (texto) o varios (arreglo) que se dejan fuera del cálculo.
function pasaBuscar(c, S, excepto) {
  var ex = excepto == null ? [] : (Array.isArray(excepto) ? excepto : [excepto]);
  for (var i = 0; i < BUSCAR_GRUPOS.length; i++) {
    var g = BUSCAR_GRUPOS[i];
    if (ex.indexOf(g) === -1 && !BUSCAR_PREDICADOS[g](c, S)) return false;
  }
  return true;
}
function filtrarBuscar(casos, S, excepto) {
  return (casos || []).filter(function (c) { return pasaBuscar(c, S, excepto); });
}
// Cuántos casos verías si eliges cada valor de una faceta, con todos los demás filtros puestos
// pero SIN el de esa faceta (convención de GitHub/Linear). `valoresDe(c)` → arreglo de valores.
function conteoFacetaBuscar(casos, S, grupo, valoresDe) {
  var m = new Map();
  filtrarBuscar(casos, S, grupo).forEach(function (c) {
    valoresDe(c).forEach(function (v) { m.set(v, (m.get(v) || 0) + 1); });
  });
  return m;
}
// Filtros puestos en cada bloque del panel (sin texto ni estado, que siempre están a la vista).
function activosBuscar(S) {
  var o = {
    donde: S.comunas.length + S.barrios.length + S.veredas.length + (S.rural ? 1 : 0) + (S.sinPot ? 1 : 0),
    cuando: (S.desde || S.hasta) ? 1 : 0,
    quien: S.visitador.length + (S.mias ? 1 : 0) + S.tipo.length + S.nvis.length + (S.reit ? 1 : 0) + S.prio.length,
    que: S.infr.length + (S.susp ? 1 : 0) + (S.orden ? 1 : 0) + S.lic.length + S.obra.length,
    listas: S.listas ? 1 : 0,
  };
  o.total = o.donde + o.cuando + o.quien + o.que + o.listas;
  return o;
}
// Buscar reúne los nombres como el Tablero (2026-12-31): en c.personas queda el del equipo, u «OTROS».
// c.vis sigue como está en la hoja: de él dependen los permisos y lo que se muestra.
function reunirVisitadoresBuscar(casos, activos) {
  var nombres = [];
  (casos || []).forEach(function (c) { c.vis.forEach(function (v) { nombres.push(v); }); });
  var mapa = reunirInspectores(nombres, activos);
  (casos || []).forEach(function (c) {
    c.personas = c.vis.map(function (v) { return String(mapa.get(v) || v).toUpperCase().trim(); })
      .filter(function (v, i, l) { return l.indexOf(v) === i; });
  });
  return (casos || []).slice();
}
// También vale el nombre de la hoja: así vienen los enlaces y las vistas guardadas de antes.
function visitaDeBuscar(c, v) {
  return c.vis.indexOf(v) !== -1 || (c.personas || []).indexOf(v) !== -1;
}
// El inspector ve lo suyo, las pendientes y lo terminado (completadas y
// cerradas sin visita), como el historial que es.
function universoBuscar(casos, session, nombre) {
  if (puede('verTodo', session)) return casos || [];
  var yo = String(nombre || '').toUpperCase().trim();
  return (casos || []).filter(function (c) {
    return c.estado === 'PENDIENTE' || c.estado === 'COMPLETADO' || c.estado === 'CERRADO' ||
      (!!yo && c.vis.indexOf(yo) !== -1);
  });
}

function _fechaDeEstadoBuscar(c) {
  var d = c.estado === 'COMPLETADO' ? (c.fCierre || c.fVis) : c.estado === 'INICIADO' ? c.fVis
    : c.estado === 'ASIGNADO' ? c.fAsig : c.fRad;
  return d ? d.getTime() : 0;
}
// «Más urgente» es la regla de la Agenda (tier/exceso, ver prepararCasoBuscar): una sola forma de decir
// qué se atiende primero. Las completadas, al final y por cierre; detrás, las cerradas sin visita, la
// radicada más reciente primero. Un radicado escrito completo, arriba.
function ordenarCasosBuscar(lista, orden, q) {
  var l = (lista || []).slice();
  var v2 = function (c) { return c.tipo === 'V2' ? 1 : 0; };
  var ts = function (d) { return d ? d.getTime() : 0; };
  switch (orden) {
    case 'rec': l.sort(function (a, b) { return _fechaDeEstadoBuscar(b) - _fechaDeEstadoBuscar(a); }); break;
    // Por fecha de radicado, no por el texto: «OFICIO-…» no queda antes que «2026…»; los V2 sin número, al final.
    case 'rad': l.sort(function (a, b) {
      return (v2(a) - v2(b)) || (ts(b.fRad) - ts(a.fRad)) || b.rad.localeCompare(a.rad, 'es', { numeric: true });
    }); break;
    case 'dir': l.sort(function (a, b) { return a.dir.localeCompare(b.dir, 'es', { numeric: true }); }); break;
    case 'mod': l.sort(function (a, b) { return b.mod - a.mod; }); break;
    default: l.sort(function (a, b) {
      var grupo = function (c) { return c.estado === 'CERRADO' ? 2 : c.estado === 'COMPLETADO' ? 1 : 0; };
      var ga = grupo(a), gb = grupo(b);
      if (ga !== gb) return ga - gb;
      if (ga === 2) return ts(b.fRad) - ts(a.fRad);
      if (ga === 1) return ts(b.fCierre || b.fVis) - ts(a.fCierre || a.fVis);
      return (b.tier - a.tier) || ((b.exceso || 0) - (a.exceso || 0));
    });
  }
  if (q) {
    var i = -1;
    for (var k = 0; k < l.length; k++) { if (esExactaBuscar(l[k], q)) { i = k; break; } }
    if (i > 0) l.unshift(l.splice(i, 1)[0]);
  }
  return l;
}

// ── Buscar en tabla (2026-12-04, decisiones del usuario) ──
// Propuesta: docs/PROPUESTA_2026-12-04_buscar-tabla.md. La tabla muestra los
// mismos casos que la lista; aquí solo vive lo que se puede probar sin pantalla.
//
// Clave para ordenar una celda ya escrita como texto (lo que pinta la tabla):
// «DD/MM/AAAA» (con o sin « · hora» detrás) → fecha; número → número; el resto,
// texto sin tildes ni mayúsculas. Vacío o «—» → null, que siempre va al final.
function claveOrdenTablaBuscar(v) {
  if (v == null) return null;
  if (typeof v === 'number') return isNaN(v) ? null : v;
  if (v instanceof Date) return isNaN(v) ? null : v.getTime();
  var s = String(v).trim();
  if (!s || s === '—') return null;
  var m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]).getTime();
  if (/^-?\d+(?:[.,]\d+)?$/.test(s)) return parseFloat(s.replace(',', '.'));
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// Ordena las filas por el valor de una columna (`valorDe(fila)`), dir 1 = de
// menor a mayor y -1 = al revés. Los vacíos quedan al final en los dos sentidos
// (como en Excel). Estable: a igual valor se conserva el orden de «Ordenar».
// Números antes que texto si una columna mezcla los dos.
function ordenarTablaBuscar(filas, valorDe, dir) {
  var d = dir === -1 ? -1 : 1;
  var conClave = (filas || []).map(function (f, i) { return { f: f, i: i, k: claveOrdenTablaBuscar(valorDe(f)) }; });
  conClave.sort(function (a, b) {
    if (a.k === null || b.k === null) return a.k === b.k ? a.i - b.i : (a.k === null ? 1 : -1);
    var ta = typeof a.k, tb = typeof b.k;
    if (ta !== tb) return (ta === 'number' ? -1 : 1) * d;
    if (ta === 'string') {
      var c = a.k.localeCompare(b.k, 'es', { numeric: true });
      return c ? c * d : a.i - b.i;
    }
    return a.k !== b.k ? (a.k - b.k) * d : a.i - b.i;
  });
  return conClave.map(function (x) { return x.f; });
}

// Renglones de la tabla. De entrada uno por caso: los representantes, en el
// orden de la lista. Con «Una fila por visita», cada visita del caso que pasó
// los filtros (`rep.pasan`; sin él, el representante), juntas bajo su caso y en
// orden de N.° de visita, como en la hoja.
function filasTablaBuscar(reps, porVisita) {
  var l = reps || [];
  if (!porVisita) return l.slice();
  var out = [];
  l.forEach(function (rep) {
    var vs = (rep.pasan && rep.pasan.length ? rep.pasan : [rep]).slice();
    vs.sort(function (a, b) { return (a.nvis || 1) - (b.nvis || 1) || ((a.f && a.f._idx) || 0) - ((b.f && b.f._idx) || 0); });
    vs.forEach(function (v) { out.push(v); });
  });
  return out;
}

// Columnas que muestra la tabla, en el orden del catálogo. `catalogo` son los
// renglones de BQ_EXP_COLS (buscar.jsx): [grupo, clave, nombre, valor, personal].
// - Sin ver todo (inspector, radicador): ni datos personales ni prioridad
//   (misma regla de Mis visitas y de Exportar).
// - Con «Una fila por visita», «N.° de visita» va siempre, justo tras «Radicado».
// - Sin ninguna marcada, al menos «Radicado».
function columnasTablaBuscar(catalogo, claves, opts) {
  var o = opts || {};
  var marcadas = {};
  (claves || []).forEach(function (k) { marcadas[k] = true; });
  if (o.porVisita) marcadas.nvis = true;
  var permitida = function (c) { return o.veTodo || (!c[4] && c[1] !== 'prio'); };
  var cols = (catalogo || []).filter(function (c) { return marcadas[c[1]] && permitida(c); });
  if (!cols.length) cols = (catalogo || []).filter(function (c) { return c[1] === 'rad'; });
  if (o.porVisita) {
    var iN = -1, iR = -1;
    cols.forEach(function (c, i) { if (c[1] === 'nvis') iN = i; if (c[1] === 'rad') iR = i; });
    if (iN !== -1 && iR !== -1 && iN !== iR + 1) cols.splice(iR + 1, 0, cols.splice(iN, 1)[0]);
  }
  return cols;
}

// ── Catálogo: Tipo de contravención (mudado de nueva-visita.jsx, E7) ──
// Los chips del formulario y el tablero (hallazgosTablero) leen el mismo
// catálogo: una sola definición para que lo marcado en pantalla, lo que va
// al acta/informe y lo que cuenta el tablero no puedan divergir.
const CONTRAVENCION_GRUPOS = [
  { literal: 'Literal A', opciones: [
    { val: 'A1: Área protegida o afectada', l: 'A1: Área protegida o afectada' },
    { val: 'A2: Desconociendo la licencia', l: 'A2: Desconociendo la licencia' },
    { val: 'A3: Bien de uso público o espacio público', l: 'A3: Bien de uso público o espacio público' },
    { val: 'A4: Sin licencia o caducada', l: 'A4: Sin licencia o caducada' },
  ]},
  { literal: 'Literal C', opciones: [
    { val: 'C9: Uso diferente al de la licencia', l: 'C9: Uso diferente al de la licencia' },
    { val: 'C10: Ubicación diferente a la de la licencia', l: 'C10: Ubicación diferente a la de la licencia' },
    { val: 'C11: Contravenir usos del suelo', l: 'C11: Contravenir usos del suelo' },
    { val: 'C12: Facilitar usos del suelo no autorizados', l: 'C12: Facilitar usos del suelo no autorizados' },
  ]},
  { literal: 'Literal D', opciones: [
    { val: 'D13: Materiales o escombros en espacio público', l: 'D13: Materiales o escombros en espacio público' },
    { val: 'D14: Sin unidades sanitarias', l: 'D14: Sin unidades sanitarias' },
    { val: 'D15: Sin protecciones ni señalización', l: 'D15: Sin protecciones ni señalización' },
    { val: 'D16: Sin limpiar llantas', l: 'D16: Sin limpiar llantas' },
    { val: 'D17: Sin limpiar residuos en espacio público', l: 'D17: Sin limpiar residuos en espacio público' },
    { val: 'D18: Sin retirar andamios ni escombros', l: 'D18: Sin retirar andamios ni escombros' },
    { val: 'D19: Sin casco ni equipo de seguridad', l: 'D19: Sin casco ni equipo de seguridad' },
    { val: 'D20: Sin controlar partículas', l: 'D20: Sin controlar partículas' },
    { val: 'D21: Sin aislar de fuentes de agua', l: 'D21: Sin aislar de fuentes de agua' },
    { val: 'D22: Sin reparar daños en lo público', l: 'D22: Sin reparar daños en lo público' },
    { val: 'D23: Sin reparar daños a colindantes', l: 'D23: Sin reparar daños a colindantes' },
    { val: 'D24: Obra en horario no permitido', l: 'D24: Obra en horario no permitido' },
  ]},
];
const CONTRAVENCION_ESPECIAL = 'No se evidencia infracción';
// 2026-10-27 (decisión del usuario): cuando en Verificación documental «¿Las
// obras requieren licencia?» = No se pudo determinar, no se puede afirmar que
// no hay infracción ni marcar A4. Excluyente con todo, como la anterior; solo
// se ofrece con esa respuesta (R17/R18 en reglasBloqueoActa). En el acta, F36
// lleva además el motivo (infraccionParaActa). Sin seguimiento aparte: basta
// lo que dice el acta.
const CONTRAVENCION_INDETERMINADA = 'No se pudo determinar';
const _CONTRAVENCION_EXCLUYENTES = [CONTRAVENCION_ESPECIAL, CONTRAVENCION_INDETERMINADA];

// Deja en TIPO DE INFRACCION solo lo que es un chip del catálogo. Filas
// migradas de V2 o editadas a mano traen textos como "#9,11 Y 12" que no se
// pintan como chip: el inspector no los ve, no los puede quitar, y aun así
// salían en el acta y el informe. Lo que llega a los documentos tiene que ser
// exactamente lo que está marcado en pantalla.
const _CONTRAVENCION_VALIDAS = new Set(
  CONTRAVENCION_GRUPOS.flatMap(g => g.opciones.map(o => o.val)).concat(_CONTRAVENCION_EXCLUYENTES)
);
// Nombres anteriores al 2026-10-29 (decisión del usuario, informe de
// 20231121436): «C12: Destinación no autorizada» se marcaba por las unidades
// de más, porque el formulario llama «destinaciones» a las unidades; C12 es
// de usos del suelo. Lo guardado con el nombre viejo se lee con el nuevo, que
// es el que sale en el acta. La huella de la revisión (_normChipsRevision) y
// la del informe siguen con el viejo: renombrar no vence lo ya revisado.
const _CONTRAVENCION_RENOMBRADAS = {
  'A2: Diferente a lo aprobado': 'A2: Desconociendo la licencia',
  'C9: Uso distinto licencia': 'C9: Uso diferente al de la licencia',
  'C10: Ubicación incorrecta': 'C10: Ubicación diferente a la de la licencia',
  'C11: Usos suelo prohibidos': 'C11: Contravenir usos del suelo',
  'C12: Destinación no autorizada': 'C12: Facilitar usos del suelo no autorizados',
};
// 2026-10-30 (decisión del usuario): los nombres dicen lo que dice la ley.
Object.assign(_CONTRAVENCION_RENOMBRADAS, {
  'A1: Áreas protegidas': 'A1: Área protegida o afectada',
  'A2: Distinto a la licencia (pisos, unidades, áreas)': 'A2: Desconociendo la licencia',
  'A3: Bienes uso público (Antejardín)': 'A3: Bien de uso público o espacio público',
  'C9: Uso distinto al de la licencia': 'C9: Uso diferente al de la licencia',
  'C10: Ubicación distinta a la licencia': 'C10: Ubicación diferente a la de la licencia',
  'C11: Uso del suelo no permitido': 'C11: Contravenir usos del suelo',
  'D13: Materiales en vía': 'D13: Materiales o escombros en espacio público',
  'D14: Sanitarios provisionales': 'D14: Sin unidades sanitarias',
  'D15: Protecciones seguridad': 'D15: Sin protecciones ni señalización',
  'D16: Llantas sucias': 'D16: Sin limpiar llantas',
  'D17: Residuos inmediatos': 'D17: Sin limpiar residuos en espacio público',
  'D18: Retiro escombros': 'D18: Sin retirar andamios ni escombros',
  'D19: Seguridad personal': 'D19: Sin casco ni equipo de seguridad',
  'D20: Emisión partículas': 'D20: Sin controlar partículas',
  'D21: Contaminación agua': 'D21: Sin aislar de fuentes de agua',
  'D22: Reparar daños públicos': 'D22: Sin reparar daños en lo público',
  'D23: Reparar daños vecinos': 'D23: Sin reparar daños a colindantes',
  'D24: Horario restringido': 'D24: Obra en horario no permitido',
});
// El nombre sellado es el más antiguo de cada chip: va primero en la lista.
const _CONTRAVENCION_NOMBRE_SELLADO = Object.keys(_CONTRAVENCION_RENOMBRADAS)
  .reduce((m, viejo) => {
    const nuevo = _CONTRAVENCION_RENOMBRADAS[viejo];
    if (!m[nuevo]) m[nuevo] = viejo;
    return m;
  }, {});
function nombreChipVigente(s) {
  const t = String(s || '').trim();
  return _CONTRAVENCION_RENOMBRADAS[t] || t;
}
// Lista de chips (' | ') con el nombre con que se sellaron las huellas.
function chipsConNombreSellado(v) {
  return String(v || '').split(' | ')
    .map(s => { const t = nombreChipVigente(s); return _CONTRAVENCION_NOMBRE_SELLADO[t] || t; }).join(' | ');
}
function _infraccionSoloCatalogo(v) {
  const chips = String(v || '').split(' | ').map(nombreChipVigente)
    .filter(s => _CONTRAVENCION_VALIDAS.has(s));
  // A1 primero (prioridad, ver alternarContravencion): filas guardadas antes.
  return chips.filter(s => /^A1:/.test(s)).concat(chips.filter(s => !/^A1:/.test(s))).join(' | ');
}

// Marca o desmarca `val` en la lista de chips y devuelve la lista nueva.
// «No se evidencia infracción» y «No se pudo determinar» desmarcan todo lo
// demás, y viceversa.
// A1 tiene prioridad (decisión del usuario 2026-10-21): va siempre primero,
// también en el acta y el informe, que toman el orden de aquí. A1 + A4 en
// un lote mixto se permite con justificación (R16, revisarTextoLocal); que
// A1 sea obligatorio cuando aplica lo exige R11 (reglasBloqueoActa).
function alternarContravencion(seleccionados, val) {
  const sel = (seleccionados || []).slice();
  if (_CONTRAVENCION_EXCLUYENTES.includes(val)) {
    return sel.includes(val) ? [] : [val];
  }
  const base = sel.filter(s => !_CONTRAVENCION_EXCLUYENTES.includes(s));
  if (base.includes(val)) return base.filter(s => s !== val);
  return /^A1:/.test(val) ? [val].concat(base) : base.concat(val);
}

// Texto de F36 del acta. «No se pudo determinar» suelto no dice qué: se le
// suma el motivo que el inspector escribió en Verificación documental
// (REQUIERE_LICENCIA_DETALLE). Solo en el acta; en BD queda el chip tal cual.
// `infraccion` ya pasado por _infraccionSoloCatalogo; `motivo` = texto libre.
function infraccionParaActa(infraccion, motivo) {
  const v = String(infraccion || '').trim();
  if (v !== CONTRAVENCION_INDETERMINADA) return v;
  const m = String(motivo || '').trim().replace(/[.\s]+$/, '');
  return 'No se pudo determinar si las obras requieren licencia' + (m ? ': ' + m : '') + '.';
}

// ── Tablero territorial (E7): lógica pura (2026-10-16) ────────
// Especificación: docs/ESPEC_E7_tablero.md §3-§4. La pantalla (tablero.jsx,
// parte 2) solo pinta; toda la regla vive aquí y se prueba en
// tests/tablero.test.js. Referencia de comportamiento: la maqueta
// herramientas/tablero/propuesta-tablero.html.
// Estados plegados a una letra (§3): PENDIENTE/PROGRAMADA → P, ASIGNADO → A,
// INICIADO → I, COMPLETADO → C, lo demás → X «Cerrada sin visita».
// estadoBuscarDe ya pliega las variantes de V2 (COMPLETADA, PQR PENDIENTE…)
// y NO COMPETENCIA, que de todos modos no llega en la lectura compacta.
var TB_ESTADO_LETRA = { PENDIENTE: 'P', ASIGNADO: 'A', INICIADO: 'I', COMPLETADO: 'C' };
function _tbVivo(est) { return est === 'P' || est === 'A' || est === 'I'; }

// Bitmask de entregables (§3, mismo orden que la maqueta): acta 1, RF 2,
// informe 4, orden escaneada 8, vigilancia 16, PDF de la PQR 32.
function _tbEnt(f) {
  var e = 0;
  if (f['LINK_PDF_ACTA'] || f['LINK_XLSX_ACTA']) e |= 1;
  if (f['LINK_REGISTRO_FOTOS']) e |= 2;
  if (f['LINK_DOCX_INFORME'] || f['LINK_INFORME_F43']) e |= 4;
  if (f['LINK_ORDEN_POLICIA']) e |= 8;
  if (f['LINK_SOLICITUD_VIGILANCIA'] || f['LINK_SOLICITUD_PDF']) e |= 16;
  if (linkPdfRadicado(f)) e |= 32;
  return e;
}

function _tbDiasEntre(desde, hasta) {
  if (!desde || !hasta) return null;
  return Math.round((new Date(hasta.getFullYear(), hasta.getMonth(), hasta.getDate())
    - new Date(desde.getFullYear(), desde.getMonth(), desde.getDate())) / 86400000);
}

// Mediana de números (ignora null/vacío); null si no hay datos.
function _tbMediana(vals) {
  var v = (vals || []).filter(function (x) { return x != null; })
    .sort(function (a, b) { return a - b; });
  if (!v.length) return null;
  var m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
}

function _tbRef(hoy) {
  return hoy instanceof Date ? hoy : (parsearFecha(hoy) || new Date());
}

// Fila preparada (§3): todo lo derivado, una vez por versión de datos.
// Además de las columnas del spec lleva `f` (la fila cruda: la ficha de la
// visita y entregablesFaltantes la leen), `dir`, `rural`, `vereda` e
// `infTxt` (el texto bruto de TIPO DE INFRACCION, para separar en
// hallazgosTablero lo «sin dato» de lo que es texto libre de V2).
function prepararFilaTablero(f, idxBarrios, hoy) {
  var barrioTxt = String((f['BARRIO/VEREDA'] || f['BARRIO']) || '').trim();
  var rural = claveComunaAgenda(f['COMUNA']) === 'RURAL' || /^VDA\.?/i.test(barrioTxt);
  var com = rural ? '12' : claveComunaAgenda(f['COMUNA']);
  var lat = normalizarCoord(f['LATITUD'], 'lat');
  var lon = normalizarCoord(f['LONGITUD'], 'lon');
  var bar = '', fuenteBar = null, conflictoM = null;
  if (idxBarrios && !rural) {
    var pot = barrioPotDe(idxBarrios, { lat: lat, lon: lon, barrio: barrioTxt, comuna: com });
    bar = pot.barrio || '';
    fuenteBar = pot.fuente;
    conflictoM = pot.conflictoM;
    if (pot.fuente === 'punto' && pot.comuna) com = pot.comuna;   // decisión 2026-10-07
  }
  var est = TB_ESTADO_LETRA[estadoBuscarDe(f)] || 'X';
  var fr = parsearFecha(f['FECHA RADICADO'] || '');
  var fa = parsearFecha(f['FECHA ASIGNACION VISITA'] || '');
  var fv = parsearFecha(f['FECHA DE VISITA'] || '');
  var susp = String(f['SUSPENSION DE LA OBRA'] || '').trim().toUpperCase();
  var prio = parseInt(String(f['PRIORIDAD'] == null ? '' : f['PRIORIDAD']).trim(), 10);
  return {
    id: f._idx, f: f,
    rad: String(f['RADICADO'] || '').trim(),
    est: est,
    fr: fr, fa: fa, fv: fv,
    // La espera se cuenta desde el radicado, vivos y cerrados por otra vía;
    // un radicado futuro no espera negativo.
    edad: fr ? Math.max(0, _tbDiasEntre(fr, _tbRef(hoy))) : null,
    aVisita: (est === 'C' && fv && fr && fv >= fr) ? _tbDiasEntre(fr, fv) : null,
    com: com, bar: bar, fuenteBar: fuenteBar, conflictoM: conflictoM,
    rural: rural,
    vereda: rural ? barrioTxt.replace(/^VDA\.?\s*/i, '').trim() : '',
    dir: String(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '').trim(),
    lat: lat, lon: lon,
    ins: primerVisitador(visitadoresBD(f)),
    inf: _infraccionSoloCatalogo(f['TIPO DE INFRACCION']).split(' | ').filter(Boolean),
    infTxt: String(f['TIPO DE INFRACCION'] || '').trim(),
    susp: susp === 'SI' ? 'SI' : (susp === 'NO' ? 'NO' : ''),
    orden: ordenPoliciaDe(f),
    lic: String(f['SE APORTO LICENCIA'] || '').trim().toUpperCase(),
    obra: String(f['ESTADO OBRA'] || '').trim().toUpperCase(),
    prio: isNaN(prio) ? null : prio,
    ent: _tbEnt(f),
  };
}

// Aplica periodo (sobre `dim`: 'fr' radicado | 'fv' visita), comuna, barrio,
// inspector y estados. `sin` excluye esa dimensión — es lo que deja a cada
// vista/faceta mostrar sus alternativas (convención de la maqueta: quitar
// 'com' libera comuna Y barrio). `desde`/`hasta` del periodo viajan en ms
// (por el hash de la URL) o como Date. `hoy` inyectable para los periodos
// relativos ('90', 'anio').
function filtrarTablero(filas, S, sin, hoy) {
  var ex = sin == null ? [] : (Array.isArray(sin) ? sin : [sin]);
  var rg = null;
  if (ex.indexOf('per') === -1) {
    var ref = _tbRef(hoy);
    if (S.desde != null || S.hasta != null) rg = [S.desde, S.hasta];
    else if (S.per === '2025') rg = [new Date(2025, 0, 1).getTime(), +ref];
    else if (S.per === 'anio') rg = [new Date(ref.getFullYear(), 0, 1).getTime(), +ref];
    else if (S.per === '90') rg = [new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - 90).getTime(), +ref];
  }
  return (filas || []).filter(function (f) {
    if (rg && ex.indexOf('per') === -1) {
      var d = S.dim === 'fv' ? f.fv : f.fr;
      if (!d) return false;
      if (rg[0] != null && d.getTime() < rg[0]) return false;
      if (rg[1] != null && d.getTime() > rg[1]) return false;
    }
    if (ex.indexOf('com') === -1) {
      if (S.com && f.com !== S.com) return false;
      if (S.bar != null && f.bar !== S.bar) return false;
    }
    if (ex.indexOf('ins') === -1 && S.ins && f.ins !== S.ins) return false;
    if (ex.indexOf('est') === -1 && S.est && S.est.length && S.est.indexOf(f.est) === -1) return false;
    return true;
  });
}

// Indicadores de la cabecera. Cada uno define su propio universo dentro de lo
// que recibe. Desde 2026-12-16 quien llama pasa la base CON todos los filtros,
// la misma de «N de M casos en la vista» (auditoría de diseño, F09: antes
// ignoraban el filtro de estado y no correspondían a la cabecera).
function kpisTablero(filas, hoy) {
  var base = filas || [];
  var vivos = base.filter(function (f) { return _tbVivo(f.est); });
  var sinAsignar = vivos.filter(function (f) { return f.est === 'P'; }).length;
  // «Más de 30 días sin visita» cuenta solo lo que no tiene visita: pendientes
  // y asignadas. Una iniciada ya se visitó y va aparte, como «iniciadas sin
  // completar» con más de 30 días (auditoría de diseño, F02: el indicador
  // decía «sin visita» y contaba también las iniciadas).
  var viejos = vivos.filter(function (f) { return f.est !== 'I' && f.edad != null && f.edad > 30; });
  var iniciadasViejas = vivos.filter(function (f) { return f.est === 'I' && f.edad != null && f.edad > 30; });
  var comp = base.filter(function (f) { return f.aVisita != null; });
  var ref = _tbRef(hoy);
  // Serie de 12 meses: mediana radicado → visita por mes de FECHA DE VISITA.
  var serieMedVisita = [];
  for (var i = 11; i >= 0; i--) {
    var d = new Date(ref.getFullYear(), ref.getMonth() - i, 1);
    serieMedVisita.push(_tbMediana(comp.filter(function (f) {
      return f.fv.getFullYear() === d.getFullYear() && f.fv.getMonth() === d.getMonth();
    }).map(function (f) { return f.aVisita; })));
  }
  var cs = base.filter(function (f) { return f.est === 'C' && f.fv; });
  var ant = new Date(ref.getFullYear(), ref.getMonth() - 1, 1);
  var csAnt = cs.filter(function (f) {
    return f.fv.getFullYear() === ant.getFullYear() && f.fv.getMonth() === ant.getMonth();
  });
  // Suspensión SI + orden real (ordenPoliciaDe ya descarta 'N/A') + sin
  // oficio de vigilancia + visita iniciada o completada + radicado desde 2025.
  var sinVig = base.filter(function (f) {
    return f.susp === 'SI' && f.orden && !(f.ent & 16) && (f.est === 'I' || f.est === 'C') &&
      f.fr && f.fr >= new Date(2025, 0, 1);
  });
  return {
    vivos: vivos.length,
    sinAsignar: sinAsignar,
    mas30: viejos.length,
    iniciadas30: iniciadasViejas.length,
    medEspera: _tbMediana(viejos.map(function (f) { return f.edad; })),
    medVisita: _tbMediana(comp.map(function (f) { return f.aVisita; })),
    serieMedVisita: serieMedVisita,
    visitadasMes: cs.filter(function (f) {
      return f.fv.getFullYear() === ref.getFullYear() && f.fv.getMonth() === ref.getMonth();
    }).length,
    visitadasMesAntAFecha: csAnt.filter(function (f) { return f.fv.getDate() <= ref.getDate(); }).length,
    visitadasMesAnt: csAnt.length,
    ordenesSinVigilancia: sinVig.length,
  };
}

// Map(area → valor) para pintar el mapa. Métricas: 'vivos', 'mas30',
// 'medVisita'. En 'bar' quedan fuera las filas sin barrio POT («Sin barrio
// POT» vive en Calidad del dato).
function agregarPorArea(filas, area, metrica) {
  var g = new Map();
  (filas || []).forEach(function (f) {
    var k = area === 'bar' ? f.bar : f.com;
    if (!k) return;
    var o = g.get(k);
    if (!o) { o = { vivos: 0, mas30: 0, aVis: [] }; g.set(k, o); }
    if (_tbVivo(f.est)) {
      o.vivos++;
      if (f.edad != null && f.edad > 30) o.mas30++;
    }
    if (f.aVisita != null) o.aVis.push(f.aVisita);
  });
  var out = new Map();
  g.forEach(function (v, k) {
    out.set(k, metrica === 'mas30' ? v.mas30
      : metrica === 'medVisita' ? _tbMediana(v.aVis)
      : v.vivos);
  });
  return out;
}

// Sin dato queda fuera de la rampa. El cero sí es una medición.
// Un máximo aislado no debe quedarse con casi toda la escala. Unimos
// los intervalos vecinos de menor amplitud conjunta, empezando por
// arriba en los empates para conservar el detalle de los valores bajos.
function escalaMapa(values) {
  var steps = Array.from(new Set((values || []).filter(Number.isFinite)))
    .sort(function (a, b) { return a - b; })
    .map(function (value) { return { min: value, max: value }; });
  while (steps.length > 5) {
    var pair = 0, width = Infinity;
    for (var i = 1; i < steps.length; i++) {
      var span = steps[i].max - steps[i - 1].min;
      if (span <= width) { width = span; pair = i - 1; }
    }
    steps[pair].max = steps[pair + 1].max;
    steps.splice(pair + 1, 1);
  }
  steps.forEach(function (step, index) {
    step.color = steps.length === 1 ? (step.min === 0 ? 1 : 3)
      : 1 + Math.round(4 * index / (steps.length - 1));
  });
  function colorDe(value) {
    if (!steps.length || !Number.isFinite(value)) return 0;
    var step = steps.find(function (item) { return value <= item.max; });
    return (step || steps[steps.length - 1]).color;
  }
  return { steps: steps, colorDe: colorDe };
}

// Barrios con más casos vivos: primero por los rezagados (+30 días), luego
// por vivos. «Sin barrio POT» no entra (vive en Calidad del dato); las
// veredas rurales sí, agrupadas por su nombre escrito (§3).
function rankingBarrios(filas, n) {
  var g = new Map();
  (filas || []).forEach(function (f) {
    if (!_tbVivo(f.est) || !f.bar) return;
    var o = g.get(f.bar);
    if (!o) { o = { nombre: f.bar, com: f.com, vivos: 0, mas30: 0 }; g.set(f.bar, o); }
    o.vivos++;
    if (f.edad != null && f.edad > 30) o.mas30++;
  });
  return Array.from(g.values())
    .sort(function (a, b) { return b.mas30 - a.mas30 || b.vivos - a.vivos; })
    .slice(0, n == null ? Infinity : n);
}

// Radicadas (por fr) y visitadas (C con fv) por mes, en un solo eje.
// `mes` es 'YYYY-MM'. Rango inclusivo desde/hasta (Date o texto).
function serieMensual(filas, desde, hasta) {
  var d0 = desde instanceof Date ? desde : parsearFecha(desde);
  var d1 = hasta instanceof Date ? hasta : parsearFecha(hasta);
  var out = [];
  if (!d0 || !d1) return out;
  var a = d0.getFullYear(), m = d0.getMonth();
  while (true) {
    var rad = 0, vis = 0;
    (filas || []).forEach(function (f) {
      if (f.fr && f.fr.getFullYear() === a && f.fr.getMonth() === m) rad++;
      if (f.est === 'C' && f.fv && f.fv.getFullYear() === a && f.fv.getMonth() === m) vis++;
    });
    out.push({ mes: a + '-' + String(m + 1).padStart(2, '0'), radicadas: rad, visitadas: vis });
    if (a === d1.getFullYear() && m === d1.getMonth()) break;
    m++; if (m > 11) { m = 0; a++; }
  }
  return out;
}

// Recorrido del caso: medianas de cada tramo con su n. En asignación → visita
// se excluye fa == fv: la tomaron sin asignar y el payload copió la fecha de
// visita (no es una asignación real). En radicado → asignación, fa < fr es
// dato sucio y no cuenta.
function recorridoTablero(filas) {
  var base = filas || [];
  var comp = base.filter(function (f) { return f.est === 'C'; });
  var radAsig = comp.filter(function (f) { return f.fa && f.fr && f.fa >= f.fr; });
  var asigVis = comp.filter(function (f) { return f.fa && f.fv && f.fv > f.fa; });
  var radVis = comp.filter(function (f) { return f.aVisita != null; });
  return {
    radAsig: { med: _tbMediana(radAsig.map(function (f) { return _tbDiasEntre(f.fr, f.fa); })), n: radAsig.length },
    asigVis: { med: _tbMediana(asigVis.map(function (f) { return _tbDiasEntre(f.fa, f.fv); })), n: asigVis.length },
    radVis: { med: _tbMediana(radVis.map(function (f) { return f.aVisita; })), n: radVis.length },
    detenidas: ['P', 'A', 'I'].map(function (est) {
      var fs = base.filter(function (f) { return f.est === est; });
      return { est: est, n: fs.length, medEdad: _tbMediana(fs.map(function (f) { return f.edad; })) };
    }),
  };
}

// Los inspectores de la hoja, reunidos por persona del equipo (2026-12-31). La celda se escribió a mano durante años:
// «Daniel», «Danel» y «DANIEL PEDRAZA» son la misma persona, y el filtro mostraba cuarenta nombres. Quien no es del
// equipo de hoy, o no se sabe quién es, va en «Otros»: nunca se adivina.
// `nombres` = los de las filas; `activos` = los del equipo. → Map(nombre de la hoja → nombre del equipo u 'Otros').
// Sin la lista del equipo no hay con qué reunir: cada nombre queda como está.
function reunirInspectores(nombres, activos) {
  var partes = function (n) {
    return String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z]+/g, ' ').trim()
      .replace(/^(INSPECTORA?|INSP|ING|ARQ|DRA?) (?=[A-Z])/, '').split(' ').filter(Boolean);
  };
  // Iguales, o con una sola letra de más, de menos, cambiada o corrida, en palabras de cinco letras o más.
  var igual = function (a, b) {
    if (a === b) return true;
    if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
    var i = 0; while (i < a.length && a[i] === b[i]) i++;
    var x = a.slice(i), y = b.slice(i);
    if (x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1)) return true;
    return x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2);
  };
  var equipo = (activos || []).map(function (n) { return { n: n, p: partes(n) }; }).filter(function (e) { return e.p.length; });
  var out = new Map(), lista = [], solos = [];
  (nombres || []).forEach(function (n) { if (n && !out.has(n)) { out.set(n, equipo.length ? 'Otros' : n); lista.push({ n: n, p: partes(n) }); } });
  if (!equipo.length) return out;
  var dePila = function (t) { return equipo.filter(function (e) { return igual(t, e.p[0]); }); };
  var ajenos = [];   // nombres completos de otras personas: con ellos, el nombre de pila solo ya no basta
  lista.forEach(function (x) {
    if (!x.p.length) return;
    if (x.p.length === 1) { solos.push(x); return; }
    // Uno de los dos puede traer más apellidos: basta con que el más corto quepa en el otro, con un apellido entero.
    var suyo = equipo.filter(function (e) {
      if (!igual(x.p[0], e.p[0])) return false;
      var corto = x.p.slice(1), largo = e.p.slice(1), enteros = 0;
      if (corto.length > largo.length) { var c = corto; corto = largo; largo = c; }
      return corto.every(function (t) {
        return largo.some(function (r) {
          if (t.length === 1 || r.length === 1) return t[0] === r[0];
          if (!igual(t, r)) return false;
          enteros++; return true;
        });
      }) && (enteros > 0 || (corto.length > 0 && corto[0].length === 1));
    });
    if (suyo.length === 1) { out.set(x.n, suyo[0].n); return; }
    // «Mauricio. Alejandro»: dos personas del equipo; la primera es quien diligencia.
    var varios = x.p.map(dePila);
    if (varios.every(function (v) { return v.length === 1; }) && varios[0][0] !== varios[1][0]) { out.set(x.n, varios[0][0].n); return; }
    ajenos.push(x.p[0]);
  });
  solos.forEach(function (x) {
    var suyo = dePila(x.p[0]);
    if (suyo.length === 1 && !ajenos.some(function (t) { return igual(t, x.p[0]); })) out.set(x.n, suyo[0].n);
  });
  return out;
}

// Carga por inspector. NO es un ranking: orden por carga actual (enCurso =
// asignadas + iniciadas, como la maqueta), «Otros» siempre al final.
// `activos` = nombres de listarInspectoresActivos(): lo que no calce va a
// «Otros» (sin la lista, se agrupa solo por el nombre de la fila). Las
// iniciadas con entregablesFaltantes van en conFaltantes (filas preparadas,
// para el cajón de lista). Quien solo tiene pendientes no entra: no tiene
// carga ni visitas.
function equipoTablero(filas, activos) {
  var set = activos && activos.length
    ? new Set(activos.map(function (a) { return String(a).toUpperCase().trim(); })) : null;
  var g = new Map();
  (filas || []).forEach(function (f) {
    var k = f.ins && (!set || set.has(f.ins.toUpperCase())) ? f.ins : 'Otros';
    var o = g.get(k);
    if (!o) { o = { ins: k, enCurso: 0, visitadas: 0, aVis: [], conFaltantes: [] }; g.set(k, o); }
    if (f.est === 'A' || f.est === 'I') o.enCurso++;
    if (f.est === 'C') o.visitadas++;
    if (f.aVisita != null) o.aVis.push(f.aVisita);
    if (f.est === 'I' && entregablesFaltantes(f.f).length > 0) o.conFaltantes.push(f);
  });
  var out = [];
  g.forEach(function (o) {
    if (!o.enCurso && !o.visitadas) return;
    o.medVisita = _tbMediana(o.aVis);
    delete o.aVis;
    out.push(o);
  });
  out.sort(function (a, b) {
    var oa = a.ins === 'Otros', ob = b.ins === 'Otros';
    if (oa !== ob) return oa ? 1 : -1;
    return b.enCurso - a.enCurso || b.visitadas - a.visitadas;
  });
  return out;
}

// Qué se encuentra en las visitas iniciadas y completadas (universo de la
// maqueta). porTipo cuenta chips por literal (A1..A4), «No se evidencia
// infracción» como NO y el texto libre de V2 como X; sinDato es la celda
// vacía. Cada porcentaje lleva su n (el denominador: solo filas con dato).
function hallazgosTablero(filas) {
  var base = (filas || []).filter(function (f) { return f.est === 'I' || f.est === 'C'; });
  var porTipo = { A1: 0, A2: 0, A3: 0, A4: 0, NO: 0, X: 0 };
  var sinDato = 0;
  base.forEach(function (f) {
    if (!f.infTxt) { sinDato++; return; }
    if (!f.inf.length) { porTipo.X++; return; }        // texto libre de V2
    f.inf.forEach(function (chip) {
      var m = /^(A[1-4]):/.exec(chip);
      if (m) porTipo[m[1]]++;
      else if (chip === CONTRAVENCION_ESPECIAL) porTipo.NO++;
      else porTipo.X++;
    });
  });
  var pct = function (num, den) { return den ? Math.round(100 * num / den) : null; };
  var num = function (pred) { return base.filter(pred).length; };
  return {
    porTipo: porTipo,
    sinDato: sinDato,
    pctSusp: { pct: pct(num(function (f) { return f.susp === 'SI'; }), num(function (f) { return f.susp; })), n: num(function (f) { return f.susp; }) },
    pctLic: { pct: pct(num(function (f) { return f.lic === 'SI'; }), num(function (f) { return f.lic; })), n: num(function (f) { return f.lic; }) },
    pctObraProceso: { pct: pct(num(function (f) { return f.obra.indexOf('PROCESO') !== -1; }), num(function (f) { return f.obra; })), n: num(function (f) { return f.obra; }) },
  };
}

// Calidad del dato (§4): vivos sin coordenadas · vivos sin barrio POT · vivos
// sin comuna · punto a ≥ 1 km del barrio escrito · vivos desde 2025 sin PDF
// de la PQR · completadas sin inspector · completadas sin fecha de visita.
// «Sin barrio POT» no cuenta a las rurales: la vereda no tiene barrio POT.
function calidadTablero(filas) {
  var base = filas || [];
  var viv = base.filter(function (f) { return _tbVivo(f.est); });
  return [
    { id: 'sinCoord', titulo: 'Vivos sin coordenadas',
      filas: viv.filter(function (f) { return f.lat == null || f.lon == null; }) },
    { id: 'sinBarrio', titulo: 'Vivos sin barrio POT',
      filas: viv.filter(function (f) { return !f.bar && !f.rural; }) },
    { id: 'sinComuna', titulo: 'Vivos sin comuna',
      filas: viv.filter(function (f) { return !f.com; }) },
    { id: 'conflicto', titulo: 'Punto a más de 1 km del barrio escrito',
      filas: base.filter(function (f) { return f.conflictoM != null && f.conflictoM >= UMBRAL_REVISAR_BARRIO_M; }) },
    { id: 'sinPdfPqr', titulo: 'Vivos desde 2025 sin PDF de la PQR',
      filas: viv.filter(function (f) {
        return f.fr && f.fr >= new Date(2025, 0, 1) && !(f.ent & 32) && /^\d{11}$/.test(f.rad);
      }) },
    { id: 'sinInspector', titulo: 'Completadas sin inspector',
      filas: base.filter(function (f) { return f.est === 'C' && !f.ins; }) },
    { id: 'sinFechaVisita', titulo: 'Completadas sin fecha de visita',
      filas: base.filter(function (f) { return f.est === 'C' && !f.fv; }) },
  ];
}

// Ficha de un área (comuna o barrio) para el panel del tablero: total y
// conteo por estado (la barra apilada), vivos con su espera mediana,
// mediana radicado → visita y casos vivos por inspector (ordenados por
// carga viva, que no es un ranking de competencia).
function fichaAreaTablero(filas) {
  var base = filas || [];
  var porEst = { P: 0, A: 0, I: 0, C: 0, X: 0 };
  base.forEach(function (f) { porEst[f.est]++; });
  var vivos = base.filter(function (f) { return _tbVivo(f.est); });
  var ins = new Map();
  vivos.forEach(function (f) { if (f.ins) ins.set(f.ins, (ins.get(f.ins) || 0) + 1); });
  return {
    n: base.length,
    porEst: porEst,
    vivos: vivos.length,
    medEspera: _tbMediana(vivos.map(function (f) { return f.edad; })),
    medVisita: _tbMediana(base.filter(function (f) { return f.aVisita != null; }).map(function (f) { return f.aVisita; })),
    porInspector: Array.from(ins, function (par) { return { ins: par[0], vivos: par[1] }; })
      .sort(function (a, b) { return b.vivos - a.vivos; }),
  };
}

// ── Administración: Bandeja · Equipo · Actividad (2026-10-03) ──
// La pantalla de admin pinta; la regla vive aquí y se prueba en
// tests/admin-equipo.test.js.

// Fecha + hora a Date, o null si no es parseable. Acepta un Date, un ISO
// (2026-10-02T19:40:00.000Z, los timestamps del backend), «dd/MM/yyyy HH:mm»
// (lo que escribe el backend en LOG_AUDITORIA) y «d/M/yyyy, h:mm:ss a. m.»
// (toLocaleString('es-CO', America/Bogota), ver registrarLog en api.js).
// dd/MM/yyyy se lee como día/mes a mano, nunca con new Date(texto): con día
// ≤ 12 voltea día y mes sin avisar.
// Qué decir del acceso al gestor documental (respuesta de estadoAccesoGestor).
// La descarga corre de lunes a viernes: más de 4 días sin terminar una es una
// falla. `alerta` = no están bajando PQR.
function avisoGestor(e, ahora) {
  e = e || {};
  var hoy = ahora == null ? Date.now() : ahora;
  if (e.resultado === 'rechazada') {
    return { alerta: true, texto: 'No aceptó el usuario o la clave: no están bajando PQR nuevas.', boton: 'Escribir la clave nueva' };
  }
  if (e.resultado === 'vencida') {
    return { alerta: true, texto: 'La clave venció: no están bajando PQR nuevas. Cámbiala primero en el gestor y escríbela aquí.', boton: 'Escribir la clave nueva' };
  }
  if (e.resultado === 'dudosa') {
    return { alerta: true, texto: 'No dejó entrar y no dijo por qué: no están bajando PQR nuevas. Prueba tu clave en el gestor; si cambió, escríbela aquí.', boton: 'Escribir la clave nueva' };
  }
  var desde = e.ultimaCompleta || e.vigilaDesde;
  if (desde && hoy - desde > 4 * 86400000) {
    return { alerta: true, texto: (e.ultimaCompleta ? 'La última descarga de PQR completa fue el ' + formatearFecha(new Date(desde))
      : 'Ninguna descarga de PQR ha terminado desde el ' + formatearFecha(new Date(desde))) + '. Hay que revisar la descarga.', boton: '' };
  }
  if (e.resultado === 'ok') {
    return { alerta: false, texto: 'Clave aceptada el ' + e.probadaEn + (e.por ? ' · la escribió ' + nombrePropio(e.por) : ''), boton: 'Cambiar la clave' };
  }
  if (e.usuario) {
    return { alerta: false, texto: 'Clave guardada el ' + e.en + '. Se prueba en la próxima descarga (lunes a viernes, 6 a. m.).', boton: 'Cambiar la clave' };
  }
  return { alerta: false, texto: 'Escribe aquí el usuario y la clave con que se descargan las PQR.', boton: 'Escribir la clave' };
}

function parsearFechaHora(valor) {
  if (!valor) return null;
  if (valor instanceof Date) return isNaN(valor.getTime()) ? null : valor;
  var s = String(valor).trim();
  if (!s) return null;
  // ISO: lo resuelve Date nativo (en UTC, que es lo que el timestamp es).
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    var dz = new Date(s);
    return isNaN(dz.getTime()) ? null : dz;
  }
  var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[^\d]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
  if (!m) return null;
  var d = +m[1], mo = +m[2], y = +m[3];
  var h = m[4] == null ? 0 : +m[4], mi = m[5] == null ? 0 : +m[5], se = m[6] == null ? 0 : +m[6];
  // sufijo a. m. / p. m. del formato del cliente (12 → 0 / 12 p. m. → 12).
  var ap = /[ap]\.?\s*m/i.exec(s.slice(m[0].length));
  if (m[4] != null && ap) {
    h = h % 12;
    if (ap[0].charAt(0).toLowerCase() === 'p') h += 12;
  }
  var dt = new Date(y, mo - 1, d, h, mi, se);
  // Igual que parsearFecha: si new Date normalizó un desborde (32/13), la
  // fecha no era real.
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d ||
      dt.getHours() !== h || dt.getMinutes() !== mi) return null;
  return dt;
}

// Umbral de demora de Administración. Es el mismo que las alertas de Inicio
// (DIAS_ALERTA_DEMORA en home.jsx): una visita no puede estar «en rojo» aquí
// y no alertar allá. Constante propia para que el archivo no importe entero.
var DIAS_DEMORA_ADMIN = 5;

// Carga de trabajo de una persona para la pestaña Equipo. Parte de
// agruparMisVisitas (regla del diligenciador + visibilidad por fecha de
// asignación) y agrega lo que la tarjeta y el panel necesitan:
//   hacer / curso        totales abiertos de hoy
//   demoradas            abiertas con dias >= DIAS_DEMORA_ADMIN (y por grupo)
//   futuras              ASIGNADO suyas que asignadaVisibleHoy aún no muestra;
//                        solo avisan al desactivar a la persona
//   completadasMes(_Anterior)  por FECHA DE VISITA contra el mes de `hoy`
//   masDemoradas         hasta 5 abiertas, la más demorada primero
function cargaUsuario(filas, nombre, hoy) {
  var g = agruparMisVisitas(filas, nombre, hoy);
  var ref = hoy instanceof Date ? hoy : (parsearFecha(hoy) || new Date());
  var esDemorada = function (x) { return x.dias != null && x.dias >= DIAS_DEMORA_ADMIN; };
  var demoradasHacer = g.hacer.filter(esDemorada).length;
  var demoradasCurso = g.curso.filter(esDemorada).length;
  var n = String(nombre || '').trim().toUpperCase();
  var futuras = 0;
  if (n) (filas || []).forEach(function (f) {
    if (!f) return;
    if (_normEstadoVisitaBD(f['ESTADO VISITA'] || f[13] || '') !== 'ASIGNADO') return;
    if (_esVisitaDe(f, nombre) && !asignadaVisibleHoy(f, ref)) futuras++;
  });
  // Meses como un número continuo: enero → diciembre del año anterior sale
  // solo con restar 1.
  var mesHoy = ref.getFullYear() * 12 + ref.getMonth();
  var completadasMes = 0, completadasMesAnterior = 0;
  g.hechas.forEach(function (h) {
    if (!h.fecha) return;
    var k = h.fecha.getFullYear() * 12 + h.fecha.getMonth();
    if (k === mesHoy) completadasMes++;
    else if (k === mesHoy - 1) completadasMesAnterior++;
  });
  var abiertas = g.hacer.map(function (x) { return { f: x.f, dias: x.dias, tipo: 'hacer' }; })
    .concat(g.curso.map(function (x) { return { f: x.f, dias: x.dias, tipo: 'curso' }; }));
  abiertas.sort(function (a, b) {
    return (b.dias == null ? -1 : b.dias) - (a.dias == null ? -1 : a.dias);
  });
  return {
    hacer: g.hacer.length,
    curso: g.curso.length,
    demoradas: demoradasHacer + demoradasCurso,
    demoradasHacer: demoradasHacer,
    demoradasCurso: demoradasCurso,
    futuras: futuras,
    completadasMes: completadasMes,
    completadasMesAnterior: completadasMesAnterior,
    masDemoradas: abiertas.slice(0, 5),
  };
}

// Última actividad conocida de una persona: el máximo entre la última visita
// que guardó (ULTIMA_MODIFICACION por ULTIMA_MODIFICACION_POR) y su última
// fila del log. null si no hay ninguna de las dos.
function ultimaActividad(filas, log, nombre) {
  var n = String(nombre || '').trim().toUpperCase();
  if (!n) return null;
  var max = null;
  var mirar = function (d) {
    if (d && (!max || d.getTime() > max.getTime())) max = d;
  };
  (filas || []).forEach(function (f) {
    if (!f) return;
    if (String(f['ULTIMA_MODIFICACION_POR'] || '').trim().toUpperCase() !== n) return;
    mirar(parsearFechaHora(f['ULTIMA_MODIFICACION']));
  });
  (log || []).forEach(function (f) {
    if (!f) return; // el encabezado no tiene fecha: no cuenta
    if (String(f[1] || '').trim().toUpperCase() !== n) return;
    mirar(parsearFechaHora(f[0]));
  });
  return max;
}

// Categoría de una fila del log para el filtro de Actividad. Se evalúa en
// este orden: lo que es seguridad nunca se pierde en «visitas» aunque la
// acción mencione un radicado.
function categoriaLog(usuario, accion) {
  var a = String(accion || '').toLowerCase();
  if (a.indexOf('bloqueado') !== -1) return 'seguridad';
  if (String(usuario || '').trim().toUpperCase() === 'SISTEMA') return 'sistema';
  if (/^login|^logout/.test(a)) return 'accesos';
  // Quién entra y qué puede hacer.
  if (/^(pin |eligió su pin|cambió su pin|rol de |permisos de |usuario (activado|desactivado|agregado)|cambió la clave)/.test(a)) return 'seguridad';
  if (/^procesos: /.test(a)) return 'procesos';
  if (/^(cupos? |cita |citaciones|novedad agenda)/.test(a)) return 'audiencias';
  if (a.indexOf('visita') !== -1 || a.indexOf('reiterado') !== -1 || a.indexOf('radicado') !== -1) return 'visitas';
  return 'otros';
}

// Texto del log para la pantalla: { texto, detalle }. El log guarda frases
// internas («Login V6», «Visita fila 1614: ESTADO ASIGNADO → INICIADO»); aquí
// se dicen como hechos. El número de fila NO identifica la visita (borrar una
// fila corre las de abajo), así que nunca se traduce a un radicado: si el
// registro trae el radicado (backend @136 en adelante) se muestra ese; si no,
// la fila queda como dato de la época. Lo que no se reconoce va tal cual.
var _ESTADO_LOG = { PENDIENTE: 'pendiente', PENDIENTES: 'pendiente', ASIGNADO: 'asignada',
  INICIADO: 'iniciada', COMPLETADO: 'completada', COMPLETADA: 'completada', REITERADO: 'reiterado' };
// Desde 2026-10-27 (revisión de arquitectura, punto 8) cubre todas las clases
// de mensaje que escribe el backend (registrarLog en apps_script_unificado.js)
// y devuelve además `tipo`: 'visita' (lo que la persona hizo con una visita o
// su cita: lo único que muestra el panel de cada persona), 'gestion', 'acceso',
// 'seguridad' (lo que el sistema evitó) o 'sistema' (automático y
// mantenimiento). Si el backend agrega un mensaje nuevo, sale tal cual.
function describirLog(accion) {
  var r = _describirLogBase(String(accion || '').trim());
  if (!r.tipo) r.tipo = 'otro';
  if (/\bfila\s+\d+/i.test(r.texto)) {
    const ref = String(accion).match(/radicado\s+([0-9]+)/i);
    // Se quita solo el número de fila (pudo correrse); la acción se conserva.
    r.texto = r.texto.replace(/\s*(?:en |de )?(?:la )?fila\s+\d+(?: de la hoja)?/ig, '').trim() || 'Actualizó la visita';
    if (!r.detalle || /fila/i.test(r.detalle)) r.detalle = ref ? 'Radicado ' + ref[1] : 'Sin referencia del caso';
  }
  return r;
}
var _MANT_LOG = { normalizarDireccionesBD: 'direcciones normalizadas', repararCoordenadasBD: 'coordenadas reparadas',
  emparejarReiterados: 'reiterados emparejados', regenerarPdfsActas: 'PDF de actas regenerados' };
function _describirLogBase(a) {
  var x;
  if (/^login v\d+$/i.test(a)) return { texto: 'Inició sesión', detalle: '', tipo: 'acceso' };
  if (/^logout v\d+$/i.test(a)) return { texto: 'Cerró sesión', detalle: '', tipo: 'acceso' };
  if (/^(Eligió su PIN|Cambió su PIN)/.test(a)) return { texto: 'Cambió su PIN', detalle: '', tipo: 'acceso' };
  // Lo que el sistema evitó (seguridad). Siempre se nombra el caso esperado.
  if ((x = a.match(/^Guardado BLOQUEADO: fila \d+ tiene el radicado (.+?), el formulario esperaba (.+)$/)))
    return { texto: 'Se evitó guardar en el caso equivocado', detalle: 'Radicado ' + x[2] + ' (la fila ya tenía ' + x[1] + ')', tipo: 'seguridad' };
  // Formato viejo del mismo bloqueo (filas antiguas de LOG_AUDITORIA).
  if ((x = a.match(/^Guardado BLOQUEADO: fila \d+ tiene el radicado (\S+) y llegó (\S+)/)))
    return { texto: 'Se evitó guardar en el caso equivocado', detalle: 'Radicado ' + x[2] + ' (la fila ya tenía ' + x[1] + ')', tipo: 'seguridad' };
  if ((x = a.match(/^Reintento offline BLOQUEADO: la fila \d+ ya no es del radicado (.+?) y/)))
    return { texto: 'Se evitó repetir un guardado sin señal en el caso equivocado', detalle: 'Radicado ' + x[1], tipo: 'seguridad' };
  if ((x = a.match(/^DUPLICADO bloqueado: radicado (\S+) \(visita N°(\d+)\)/)))
    return { texto: 'Se evitó duplicar una visita', detalle: 'Radicado ' + x[1] + ' · visita N° ' + x[2], tipo: 'seguridad' };
  if ((x = a.match(/^\w+ BLOQUEADO: fila \d+ tiene el radicado (.+?), se esperaba (.+)$/)))
    return { texto: 'Se evitó escribir en el caso equivocado', detalle: 'Radicado ' + x[2] + ' (la fila ya tenía ' + x[1] + ')', tipo: 'seguridad' };
  if (/^\w+ BLOQUEADO: no existe la visita/.test(a))
    return { texto: 'Se evitó escribir en una visita que ya no existe', detalle: '', tipo: 'seguridad' };
  if ((x = a.match(/^\w+: la visita \S+ pasó de la fila (\d+) a la (\d+)/)))
    return { texto: 'Encontró la visita en su fila nueva y escribió ahí', detalle: 'Sin referencia del caso', tipo: 'sistema' };
  // Visitas.
  if ((x = a.match(/^Visita reescrita por reintento offline — fila (\d+)(?: \(radicado ([^)]+)\))?$/)))
    return { texto: 'Guardó una visita hecha sin señal', detalle: x[2] ? 'Radicado ' + x[2] : 'Sin referencia del caso', tipo: 'visita' };
  if ((x = a.match(/^Revisión del texto cerrada con justificación — fila (\d+)(?: \(radicado ([^)]+)\))?: ([\s\S]*)$/)))
    return { texto: 'Cerró la revisión del texto con justificación', detalle: (x[2] ? 'Radicado ' + x[2] : 'Sin referencia del caso') + ' · ' + x[3], tipo: 'visita' };
  if ((x = a.match(/^Reiterado AGREGADO: (\S+) (?:\(radicado el [^)]+\) al caso|en) (\S+)/)))
    return { texto: 'Agregó un reiterado', detalle: 'Radicado ' + x[2] + ' · reiterado ' + x[1], tipo: 'visita' };
  if ((x = a.match(/^Reiterado QUITADO: (\S+) del caso (\S+)/)))
    return { texto: 'Quitó un reiterado', detalle: 'Radicado ' + x[2] + ' · reiterado ' + x[1], tipo: 'visita' };
  if ((x = a.match(/^Cupo RESERVADO \S+ \((.+)\) para el (radicado|orden) (.+)$/)))
    return { texto: 'Pidió una cita', detalle: (x[2] === 'radicado' ? 'Radicado ' : 'Orden ') + x[3] + ' · ' + x[1], tipo: 'visita' };
  if ((x = a.match(/^Cupo LIBERADO \S+ \((.+?)\)(?: del (radicado|orden) (\S+))?(?: · motivo: ([\s\S]+))?$/)))
    return { texto: 'Liberó una cita', detalle: [x[2] ? (x[2] === 'radicado' ? 'Radicado ' : 'Orden ') + x[3] : '', x[1], x[4] ? 'motivo: ' + x[4] : ''].filter(Boolean).join(' · '), tipo: 'visita' };
  if ((x = a.match(/^Procesos: ([\s\S]+)$/)))
    return { texto: x[1].charAt(0).toUpperCase() + x[1].slice(1), detalle: '', tipo: 'gestion' };
  // Gestión.
  if ((x = a.match(/^Permisos de (.+?): ([\s\S]+)$/)))
    return { texto: 'Cambió los permisos de ' + titleCaseNombre(x[1]), detalle: x[2], tipo: 'gestion' };
  if ((x = a.match(/^Usuario (ACTIVADO|DESACTIVADO): (.+)$/)))
    return { texto: (x[1] === 'ACTIVADO' ? 'Activó a ' : 'Desactivó a ') + titleCaseNombre(x[2]), detalle: '', tipo: 'gestion' };
  if ((x = a.match(/^Usuario agregado: (.+?) \((\w+)\)$/)))
    return { texto: 'Agregó a ' + titleCaseNombre(x[1]), detalle: x[2].toLowerCase(), tipo: 'gestion' };
  if ((x = a.match(/^PIN temporal generado para: (.+)$/)))
    return { texto: 'Generó un PIN temporal para ' + titleCaseNombre(x[1]), detalle: '', tipo: 'gestion' };
  if ((x = a.match(/^Rol de (.+?): (.+?) → (.+)$/)))
    return { texto: 'Cambió el rol de ' + titleCaseNombre(x[1]), detalle: x[2].toLowerCase() + ' → ' + x[3].toLowerCase(), tipo: 'gestion' };
  if ((x = a.match(/^Hallazgo pendiente del radicado (\S+) marcado (.+)$/)))
    return { texto: 'Revisó un hallazgo para el catálogo', detalle: 'Radicado ' + x[1] + ' · ' + x[2].toLowerCase(), tipo: 'gestion' };
  if ((x = a.match(/^Orden del día (\S+): (\d+) visitas/)))
    return { texto: 'Ordenó las visitas del ' + x[1], detalle: x[2] + ' visitas', tipo: 'gestion' };
  if ((x = a.match(/^CONFIG_AGENDA actualizada: (\d+) visitas por inspector/)))
    return { texto: 'Cambió las reglas de la agenda', detalle: x[1] + ' visitas por inspector', tipo: 'gestion' };
  if (/^CONFIG_AGENDA actualizada/.test(a))   // formato viejo (jornadas)
    return { texto: 'Cambió las reglas de la agenda', detalle: '', tipo: 'gestion' };
  if ((x = a.match(/^PIN reseteado para: (.+)$/)))   // antes del PIN temporal (2026-10-04)
    return { texto: 'Reseteó el PIN de ' + titleCaseNombre(x[1]), detalle: '', tipo: 'gestion' };
  if ((x = a.match(/^Agenda confirmada: ([\s\S]*)$/)))
    return { texto: 'Confirmó la agenda', detalle: x[1], tipo: 'gestion' };
  if ((x = a.match(/^EXPORTAR Buscar: (\d+) filas/)))
    return { texto: 'Exportó ' + x[1] + ' casos de Buscar a Excel', detalle: /DATOS PERSONALES/.test(a) ? 'con datos personales' : '', tipo: 'gestion' };
  if ((x = a.match(/^Novedad agenda DESACTIVADA: (.+?) \(/)))
    return { texto: 'Quitó días sin audiencias de ' + titleCaseNombre(x[1]), detalle: '', tipo: 'gestion' };
  if ((x = a.match(/^Novedad agenda: (.+?) · (.+?) a (.+?) · /)))
    return { texto: 'Marcó días sin audiencias de ' + titleCaseNombre(x[1]), detalle: x[2] + ' a ' + x[3], tipo: 'gestion' };
  // Automático y mantenimiento.
  if (/^Cupos APARTADOS para reservar sin señal: /.test(a))
    return { texto: 'Apartó cupos para pedir citas sin señal', detalle: '', tipo: 'sistema' };
  if ((x = a.match(/^Forms → Radicado: (\S+) \| .*? \| (.*)$/)))
    return { texto: 'Entró una PQR por el formulario', detalle: 'Radicado ' + x[1] + ' · ' + x[2], tipo: 'sistema' };
  if ((x = a.match(/^PDF radicado (\S+) copiado/)))
    return { texto: 'Copió el PDF de la PQR a la carpeta de la visita', detalle: 'Radicado ' + x[1], tipo: 'sistema' };
  if ((x = a.match(/^Error copiando PDF radicado (\S+): ([\s\S]*)$/)))
    return { texto: 'No se pudo copiar el PDF de la PQR', detalle: 'Radicado ' + x[1] + ' · ' + x[2], tipo: 'sistema' };
  if ((x = a.match(/^DUPLICADO ignorado: (\S+)/)))
    return { texto: 'Se ignoró una PQR repetida', detalle: 'Radicado ' + x[1], tipo: 'sistema' };
  if (/^onFormSubmit ABORTADO/.test(a))
    return { texto: 'No se pudo registrar una PQR del formulario', detalle: 'cambiaron las columnas de la hoja', tipo: 'sistema' };
  if ((x = a.match(/^(\w+): ([\s\S]*)$/)) && _MANT_LOG[x[1]])
    return { texto: 'Mantenimiento: ' + _MANT_LOG[x[1]], detalle: x[2], tipo: 'sistema' };
  if (/^ID_VISITA: /.test(a))
    return { texto: 'Mantenimiento: identificadores de visita', detalle: a.replace(/^ID_VISITA: /, ''), tipo: 'sistema' };
  if (/^\[SYNC_SITUACION\]/.test(a))
    return { texto: 'Mantenimiento: situación encontrada sincronizada', detalle: a.replace(/^\[SYNC_SITUACION\]\s*/, ''), tipo: 'sistema' };
  var est = function (e) {
    var k = String(e || '').trim().toUpperCase();
    return _ESTADO_LOG[k] || String(e || '').trim().toLowerCase();
  };
  var cual = function (fila, rad) { return rad ? 'Radicado ' + rad : 'Sin referencia del caso'; };
  var m = a.match(/^Visita fila (\d+)(?: \(radicado ([^)]+)\))?: (.*)$/);
  if (m) {
    var resto = m[3];
    var e = resto.match(/^ESTADO (?:(.+?) )?→ (.+)$/);
    if (e) {
      var nuevo = String(e[2]).trim().toUpperCase();
      var texto = nuevo === 'INICIADO' ? 'Inició una visita'
        : (nuevo === 'COMPLETADO' || nuevo === 'COMPLETADA') ? 'Completó una visita'
        : 'Visita pasó a ' + est(nuevo);
      var paso = e[1] && e[1] !== '(vacío)' ? ' · ' + est(e[1]) + ' → ' + est(nuevo) : '';
      return { texto: texto, detalle: cual(m[1], m[2]) + paso, tipo: 'visita' };
    }
    var r = resto.match(/^(?:REASIGNADA de (.+?)|ASIGNADA) → (.+?)(?: \(estado .*\))?$/);
    if (r) {
      return {
        texto: r[1] ? 'Reasignó una visita de ' + titleCaseNombre(r[1]) + ' a ' + titleCaseNombre(r[2])
                    : 'Asignó una visita a ' + titleCaseNombre(r[2]),
        detalle: cual(m[1], m[2]), tipo: 'visita',
      };
    }
    if (/^ASIGNADA$/i.test(resto.trim()))   // formato viejo, sin «→ inspector»
      return { texto: 'Asignó una visita', detalle: cual(m[1], m[2]), tipo: 'visita' };
    return { texto: 'Visita: ' + resto, detalle: cual(m[1], m[2]), tipo: 'visita' };
  }
  var c = a.match(/^Visita creada — fila (\d+)(?: \(radicado ([^)]+)\))?$/);
  if (c) return { texto: 'Creó una visita', detalle: cual(c[1], c[2]), tipo: 'visita' };
  return { texto: a, detalle: '' };
}

// PINes que se rechazan al elegir el propio: los mismos que PINES_DEBILES del
// backend (cambiarMiPin), que vuelve a validar. Esto solo ahorra el viaje.
var PINES_DEBILES = ['0000', '1111', '2222', '3333', '4444', '5555', '6666', '7777',
  '8888', '9999', '1234', '4321', '0123', '1212', '2580', '1010'];

// '' si el PIN nuevo vale; si no, el texto del error para mostrar tal cual.
// pinActual solo llega al cambiarlo por voluntad (con uno temporal no se pide).
function validarPinNuevo(pin, pin2, pinActual) {
  var p = String(pin || '');
  if (!/^\d{4}$/.test(p)) return 'El PIN debe tener 4 dígitos.';
  if (p !== String(pin2 || '')) return 'Los dos PIN no coinciden.';
  if (pinActual && p === String(pinActual)) return 'El PIN nuevo debe ser distinto del actual.';
  if (PINES_DEBILES.indexOf(p) !== -1) return 'Ese PIN es muy fácil de adivinar. Elige otro.';
  return '';
}

// ── Ficha de la visita (E2) — qué secciones y campos mostrar ──
// Lógica pura que sustituye la lista fija de campos de VisitaDetailUI:
// devuelve QUÉ mostrar y la vista (FichaVisita, otro TASK) solo pinta.
//
//   seccionesFicha(f, rol) → [{ n, clave, titulo, campos, sinDato, resumen }]
//
//   n        número de la sección del formulario; se conserva aunque una
//            vecina quede reducida u omitida
//   clave    slug estable para la vista y los estilos
//   campos   [{ l, v, ancho?, largo? }] — solo los que aplican y tienen dato
//   sinDato  etiquetas de los que aplican y están vacíos («Sin dato: …» al
//            pie de la sección; sin filas de «—»)
//   resumen  solo en «sin visita» (FECHA DE VISITA vacía y PENDIENTE/ASIGNADO):
//            las secciones 3, 4, 5, 6, 7 y 9 se reducen a una línea
//
// Reglas (PLAN_2026-10-05 § E2): lo que está en la cabecera fija no se
// repite abajo; lo que no aplica no se menciona; lectura por nombre de
// columna, nunca por índice (los índices numéricos van de últimos, igual
// que en el _g del modal, como último recurso para encabezados variantes).

function _gFicha(f) {
  for (var i = 1; i < arguments.length; i++) {
    var k = arguments[i];
    if (f && f[k] != null && f[k] !== '') return f[k];
  }
  return '';
}

function _siNoFicha(v) {
  if (v == null || v === '') return '';
  var s = String(v).toUpperCase().trim();
  if (s === 'SI' || s === 'SÍ') return 'Sí';
  if (s === 'NO') return 'No';
  return String(v);
}

function seccionesFicha(f, usuario) {
  if (!f) return [];

  // Separar actuación y conclusiones (van juntas en BD col AU, con el
  // mismo marcador que separa VisitaDetailUI).
  var partes = String(_gFicha(f, 'ACTUACION / OBSERVACIONES', 'ACTUACION', 46) || '')
    .split('\n══CONCLUSIONES══\n');
  var actuacion = (partes[0] || '').trim();
  var obsConclusion = (partes[1] || '').trim();

  // «Sin visita»: aún no se hizo. Las secciones 3–7 y 9 se reducen a línea.
  var sinVisita = !String(f['FECHA DE VISITA'] || '').trim()
    && visitaSinIniciar(f['ESTADO VISITA']);

  var secciones = [];
  function seccion(n, clave, titulo) {
    var s = { n: n, clave: clave, titulo: titulo, campos: [], sinDato: [], resumen: '' };
    secciones.push(s);
    return s;
  }
  // Aplica y vacío → sinDato; aplica y con dato → campos. Lo que no aplica
  // ni siquiera se construye (no se menciona).
  function campo(s, l, v, extra) {
    if (v == null || v === '') { s.sinDato.push(l); return; }
    var c = { l: l, v: String(v) };
    if (extra) Object.assign(c, extra);
    s.campos.push(c);
  }

  // 1. Identificación del caso — radicado, Atención PQR y fecha de visita
  // van en la cabecera fija; no se repiten.
  var s1 = seccion(1, 'identificacion', 'Identificación del caso');
  campo(s1, 'Fecha radicado', formatearFecha(_gFicha(f, 'FECHA RADICADO', 2)));
  const complainant = denuncianteFicha(f, usuario);
  if (complainant) campo(s1, 'Denunciante', complainant);
  campo(s1, 'N° visita', _gFicha(f, 'N° VISITA', 'N VISITA', 16));
  // ordenPoliciaDe descarta el «N/A» de las filas migradas de V2: sin orden real, va a «Sin dato».
  campo(s1, 'N° orden policía', ordenPoliciaDe(f));

  // 2. Ubicación del inmueble — dirección, barrio y comuna van en la
  // cabecera. Coordenadas con el mismo saneo que _coordsVD del modal.
  var s2 = seccion(2, 'ubicacion', 'Ubicación del inmueble');
  var lat = normalizarCoord(_gFicha(f, 'LATITUD', 48), 'lat');
  var lon = normalizarCoord(_gFicha(f, 'LONGITUD', 49), 'lon');
  campo(s2, 'Coordenadas', (lat != null && lon != null) ? lat.toFixed(6) + ', ' + lon.toFixed(6) : '');
  campo(s2, 'Código catastral', _gFicha(f, 'CODIGO CATASTRAL', 'CATASTRAL', 32));
  campo(s2, 'N° ficha predial', _gFicha(f, 'N° FICHA PREDIAL', 'N FICHA PREDIAL', 33));

  const showContact = canViewContact(f, usuario);
  var s3 = seccion(3, 'persona', 'Persona que atiende');
  campo(s3, 'Quien atendió', _gFicha(f, 'NOMBRE PERSONA ATIENDE', 7));
  if (showContact) campo(s3, 'Identificación', f['ID PERSONA ATIENDE']);
  if (showContact) campo(s3, 'Teléfono', f['TELEFONO PERSONA ATIENDE']);
  campo(s3, 'Relación con el evento', _gFicha(f, 'RELACION CON EL EVENTO', 10));
  campo(s3, 'Dirección notificación', _gFicha(f, 'DIR NOTIFICACION', 11));
  if (showContact) campo(s3, 'Correo electrónico', f['CORREO ELECTRONICO']);
  // «No se atiende / No suministra datos» copiado en cada casilla: una sola
  // línea en vez de seis repeticiones. Solo pantalla; la BD queda igual.
  var _sinAtencion = /^\s*no\s+se\s+atiende|no\s+suministr/i;
  if (s3.campos.length && s3.campos.every(function (c) { return _sinAtencion.test(c.v); })) {
    s3.campos = [{ l: '', v: 'No se atendió ni suministró datos.', largo: true }];
    s3.sinDato = [];
  }

  // 4. Características de la edificación
  var s4 = seccion(4, 'edificacion', 'Características de la edificación');
  campo(s4, 'Estado de la obra', _gFicha(f, 'ESTADO OBRA', 22));
  campo(s4, 'Reparación locativa', _siNoFicha(_gFicha(f, 'REPARACION LOCATIVA', 26)));
  campo(s4, 'Habitado', _siNoFicha(_gFicha(f, 'HABITADO', 27)));
  campo(s4, 'Altura en pisos', _gFicha(f, 'ALTURA EN PISOS', 28));
  campo(s4, 'Destinaciones actuales', _gFicha(f, 'N° DESTINACIONES ACTUALES', 'N DESTINACIONES ACTUALES', 29));
  campo(s4, 'Usos actuales', _gFicha(f, 'USOS ACTUALES', 30));
  campo(s4, 'Tipo cubierta actual', _gFicha(f, 'TIPO CUBIERTA ACTUAL', 31));

  // 5. Verificación documental (licencia) — sin aporte, todo el detalle
  // (N° licencia … Observaciones licencia) se omite.
  var s5 = seccion(5, 'licencia', 'Verificación documental (licencia)');
  var aportada = String(_gFicha(f, 'SE APORTO LICENCIA', 35)).toUpperCase().trim();
  campo(s5, 'Se aportó licencia', _siNoFicha(aportada));
  if (aportada === 'SI' || aportada === 'SÍ') {
    campo(s5, 'N° licencia', _gFicha(f, 'N° LICENCIA', 'N LICENCIA', 34));
    campo(s5, 'Fecha licencia', formatearFecha(_gFicha(f, 'FECHA LICENCIA', 36)));
    campo(s5, 'Tipo y modalidad', _gFicha(f, 'TIPO Y MODALIDAD LICENCIA', 'TIPO Y MODALIDAD', 37));
    campo(s5, 'Pisos aprobados', _gFicha(f, 'PISOS APROBADOS', 38));
    campo(s5, 'Destinaciones', _gFicha(f, 'DESTINACIONES LICENCIA', 39));
    campo(s5, 'Cubierta', _gFicha(f, 'CUBIERTA LICENCIA', 40));
    campo(s5, 'Sistema estructural', _gFicha(f, 'SISTEMA ESTRUCTURAL', 'SISTEMA ESTRUCT', 41));
    campo(s5, 'Observaciones licencia', _gFicha(f, 'OBS LICENCIA', 42), { ancho: true });
  }

  // 6. Descripción de la situación encontrada (texto largo, sin etiqueta
  // visible en la vista; l vacía = párrafo).
  var s6 = seccion(6, 'descripcion', 'Descripción de la situación encontrada');
  campo(s6, 'Descripción', actuacion, { largo: true });

  // 7. Conclusiones — el área solo con contravención; la fecha de citación
  // solo con suspensión SI o si ya hay fecha.
  var s7 = seccion(7, 'conclusiones', 'Conclusiones');
  var infraccion = String(_gFicha(f, 'TIPO DE INFRACCION', 23)).split(' | ')
    .map(nombreChipVigente).join(' | ').trim();
  campo(s7, 'Tipo de contravención', infraccion, { ancho: true });
  if (infraccion) {
    campo(s7, 'Área contravención (m²)', _gFicha(f, 'AREA CONTRAVENCION m2', 'AREA CONTRAVENCION M2', 24));
  }
  var suspRaw = String(_gFicha(f, 'SUSPENSION DE LA OBRA', 43)).toUpperCase().trim();
  campo(s7, 'Suspensión de obra', _siNoFicha(suspRaw));
  campo(s7, 'Cumple retiro quebrada', _siNoFicha(_gFicha(f, 'CUMPLE RETIRO QUEBRADA', 25)));
  // Lo que quedó en la visita, no la audiencia de hoy: esa va arriba en la ficha.
  var fechaCit = String(_gFicha(f, 'FECHA CITACION', 45)).trim();
  if (suspRaw === 'SI' || suspRaw === 'SÍ' || fechaCit !== '') {
    campo(s7, 'Citación dejada en la visita', /^no se dej/i.test(fechaCit) ? 'No se dejó citación' : formatearFecha(fechaCit));
  }

  // 8. Funcionarios — visitador(es) va en la cabecera (inspector).
  var s8 = seccion(8, 'funcionarios', 'Funcionarios');
  campo(s8, 'Fecha asignación', formatearFecha(_gFicha(f, 'FECHA ASIGNACION VISITA', 14)));
  campo(s8, 'Fecha devolución', formatearFecha(_gFicha(f, 'FECHA DEVOLUCION', 20)));

  // 9. Norma POT — solo los campos con dato (los vacíos no son dato faltante
  // del inspector: es que la consulta POT no se guardó). Si con visita hecha
  // ninguno tiene dato, la sección entera no se menciona.
  var s9 = seccion(9, 'pot', 'Norma POT');
  var poligono = String(_gFicha(f, 'POLIGONO USO SUELO', 51)).trim();
  var amenaza = _siNoFicha(String(_gFicha(f, 'AMENAZA', 52)).trim());
  var proteccion = _siNoFicha(String(_gFicha(f, 'SUELO DE PROTECCION', 53)).trim());
  if (poligono) campo(s9, 'Polígono uso suelo', poligono);
  if (amenaza) campo(s9, 'Amenaza natural', amenaza);
  if (proteccion) campo(s9, 'Suelo de protección', proteccion);

  // 10. Observaciones y conclusiones — solo si hay texto tras el marcador.
  if (obsConclusion) {
    var s10 = seccion(10, 'observaciones', 'Observaciones y conclusiones');
    campo(s10, 'Conclusiones', obsConclusion, { largo: true });
  }

  // «Sin visita»: secciones 3–7 y 9 reducidas a una línea, conservando
  // número y título.
  if (sinVisita) {
    var REDUCIR = { 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 9: 1 };
    secciones.forEach(function(s) {
      if (REDUCIR[s.n]) {
        s.campos = []; s.sinDato = []; s.resumen = 'Se llena en la visita.';
      }
    });
    // Sin visita todavía no toca la orden de policía: no cuenta como faltante.
    s1.sinDato = s1.sinDato.filter(function(l) { return l !== 'N° orden policía'; });
  }

  // POT sin ningún dato (y con visita hecha): nada que mostrar.
  secciones = secciones.filter(function(s) {
    return !(s.n === 9 && !s.resumen && !s.campos.length);
  });

  return secciones;
}

// ── Ficha v2: los tres bloques del cuerpo (2026-10-25) ─────────
// Agrupa las secciones de seccionesFicha en los tres bloques de la maqueta
// propuesta-ficha.html. Fuera: identificación (1) y funcionarios (8), que ya
// están en la cabecera; ubicación (2) va a la columna del lugar.
//   bloquesFicha(f, usuario) → [{ clave, titulo, campos, sinDato }]
// «Sin dato» solo en la iniciada: la completada (y la cerrada sin visita)
// muestra únicamente lo que existe, y un bloque sin nada no se menciona.
var _GRUPOS_FICHA = [
  { clave: 'encontrado', titulo: 'Lo encontrado',   ns: [3, 4, 6] },
  { clave: 'licencia',   titulo: 'Licencia y norma', ns: [5, 9] },
  { clave: 'decision',   titulo: 'Decisión',         ns: [7, 10] },
];
function bloquesFicha(f, usuario) {
  var secciones = seccionesFicha(f, usuario);
  if (!secciones.length) return [];
  // Asignada sin visita: el cuerpo es solo el predio y el mapa.
  if (secciones.some(function(s) { return s.resumen; })) return [];
  var est = estadoBuscarDe(f);
  var conFaltantes = est !== 'COMPLETADO' && est !== 'CERRADO';
  var out = [];
  _GRUPOS_FICHA.forEach(function(g) {
    var campos = [], faltan = [];
    secciones.forEach(function(s) {
      if (g.ns.indexOf(s.n) !== -1) {
        campos = campos.concat(s.campos);
        faltan = faltan.concat(s.sinDato);
      }
    });
    if (!conFaltantes) faltan = [];
    if (!campos.length && !faltan.length) return;
    out.push({ clave: g.clave, titulo: g.titulo, campos: campos, sinDato: faltan });
  });
  return out;
}

// «Lo que se denuncia» (2026-12-28): el análisis de la PQR que ya hace la priorización. Es lo que dice el
// ciudadano, no lo comprobado: lo que la PQR no dice no sale, y la licencia se atribuye a la queja.
// → null | { texto, datos: [{ l, v }] }
function denunciaFicha(r) {
  if (!r) return null;
  var limpio = function (v) {
    var t = String(v == null ? '' : v).trim();
    return /^(no (especifica|determina|aplica|indica|menciona|reporta|registra)\w*|ningun[oa]?s?|n\/?a|error.*|-+)\.?$/i.test(t.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) ? '' : t;
  };
  var siNo = function (v) { var t = _normBuscar(limpio(v)); return t === 'SI' ? 'si' : t === 'NO' ? 'no' : t === 'PROBABLE' ? 'probable' : ''; };
  var texto = limpio(r.texto), datos = [];
  var poner = function (l, v) { if (v && _normBuscar(v).replace(/\W+$/, '') !== _normBuscar(texto).replace(/\W+$/, '')) datos.push({ l: l, v: v }); };
  var lic = siNo(r.licencia), rie = siNo(r.riesgo);
  poner('Obra', limpio(r.obra));
  poner('Pisos', limpio(r.pisos));
  poner('Licencia', lic === 'si' ? 'Dicen que tiene' : lic === 'no' ? 'Dicen que no tiene' : '');
  poner('Afectaciones', limpio(r.afectaciones));
  poner('Riesgo', rie === 'si' ? 'Reportan peligro para personas' : rie === 'probable' ? 'Posible peligro para personas' : '');
  return texto || datos.length ? { texto: texto, datos: datos } : null;
}

// Otros casos en la misma placa, sin el propio ni sus reiterados; los más nuevos primero.
function otrosCasosFicha(filas, f) {
  var dir = _direccionDeFila(f);
  if (!claveDireccionCatastro(dir)) return [];
  var reits = radicadosReiterados(f);
  var base = claveDireccionCatastro(dir).base;
  return casosRelacionados(filas, { direccion: dir, radicadoPropio: f['RADICADO'], filaPropia: f._idx }).filter(function (c) {
    return !c.sinRadicado && reits.indexOf(claveRadicado(c.radicado)) < 0;
  }).map(function (c) {
    // Un radicado con varias direcciones: solo sus visitas de esta placa.
    var aqui = c.visitas.filter(function (v) { var k = claveDireccionCatastro(_direccionDeFila(v)); return !!k && k.base === base; });
    return aqui.length ? Object.assign({}, c, { visitas: aqui, ultima: aqui[0] }) : c;
  });
}

// El servidor no halló cupo con el radicado ni la orden de la visita: puede estar con el número de un reiterado
// o escrita en otra visita del caso. Los cupos de este mismo caso no se miran: la copia puede estar vieja.
function audienciaPorOtraVia(cupos, filas, caso, hoyTxt) {
  var principal = casoPrincipalAudiencias(filas, caso);
  var suya = (filas || []).filter(function (f) { return mismoCasoAudiencias(casoDeVisitaAudiencias(f), principal); });
  var reits = [];
  suya.forEach(function (f) { reits = reits.concat(radicadosReiterados(f)); });
  for (var i = 0; i < reits.length; i++) {
    var c = citaVigenteDelCaso(cupos, { radicado: reits[i], direccion: caso.direccion }, hoyTxt);
    if (c && !mismoCasoAudiencias(c, caso)) return c;
  }
  return audienciaVigenteDelCaso({ filas: filas, caso: caso, hoyTxt: hoyTxt });
}

// Validar también las fechas ISO por la ruta DD/MM/AAAA, que rechaza desbordes.
function _fechaValidaFicha(value) {
  return parsearFecha(formatearFecha(value));
}

function cuandoFicha(f, hoy) {
  if (!f) return null;
  var state = estadoBuscarDe(f);
  function shortDate(date) {
    return date.getDate() + ' ' + _MESES_ES[date.getMonth()].slice(0, 3) + ' ' + date.getFullYear();
  }
  if (state === 'INICIADO' || state === 'COMPLETADO' || state === 'CERRADO') {
    var visit = _fechaValidaFicha(f['FECHA DE VISITA']);
    if (visit) {
      var returned = state === 'COMPLETADO' && _fechaValidaFicha(f['FECHA DEVOLUCION']);
      return { rotulo: 'Visitada', valor: shortDate(visit), detalle: returned ? 'Completada el ' + shortDate(returned) : '' };
    }
  }
  if (state === 'PENDIENTE' || state === 'CERRADO') {
    if (state === 'PENDIENTE' && /^OFICIO/i.test(String(f.RADICADO || '').trim())) return null;
    var filed = _fechaValidaFicha(f['FECHA RADICADO']);
    return filed ? { rotulo: 'Radicada', valor: shortDate(filed), detalle: '' } : null;
  }
  var scheduled = _fechaValidaFicha(f['FECHA ASIGNACION VISITA']);
  if (!scheduled) return null;
  var today = parsearFecha(hoy) || new Date();
  var days = _tbDiasEntre(today, scheduled);
  var label = days === 0 ? 'Hoy' : days === 1 ? 'Mañana' : days === -1 ? 'Ayer' : fechaCortaDia(scheduled, today);
  var time = esInspeccionLugar(f) && horaCortaInspeccion(horaProgramadaDe(f));
  // La fecha larga solo aclara «Hoy», «Mañana» o «Ayer»; con «Mar 29 dic» repetiría.
  var detail = Math.abs(days) <= 1 ? fechaLargaAgenda(scheduled) : '';
  if (detail && scheduled.getFullYear() !== today.getFullYear()) detail += ' de ' + scheduled.getFullYear();
  return { rotulo: 'Cuándo', valor: label.charAt(0).toUpperCase() + label.slice(1) + (time ? ' · ' + time : ''), detalle: detail };
}

function visitaAnteriorFicha(f, visitas) {
  if (!f || !Array.isArray(visitas) || !esRadicadoDeCaso(f.RADICADO)) return null;
  var state = estadoBuscarDe(f);
  if (state === 'COMPLETADO' || state === 'CERRADO') return null;
  var key = claveRadicado(f.RADICADO), address = _direccionDeFila(f);
  var currentNumber = parseInt(f['N° VISITA'] || f['N VISITA'], 10) || 0;
  var currentDate = _fechaValidaFicha(f['FECHA DE VISITA']) || _fechaValidaFicha(f['FECHA ASIGNACION VISITA']);
  var previous = null, bestNumber = 0, bestDate = null;
  visitas.forEach(function(row) {
    if (!row || row === f || (f._idx != null && row._idx === f._idx) ||
        (f.ID_VISITA && row.ID_VISITA === f.ID_VISITA)) return;
    if (estadoBuscarDe(row) !== 'COMPLETADO' || claveRadicado(row.RADICADO) !== key ||
        otroLugar(address, _direccionDeFila(row))) return;
    var number = _nVisitaDeFila(row), date = _fechaValidaFicha(row['FECHA DE VISITA']);
    if (currentNumber && number >= currentNumber) return;
    if (currentDate && date && date > currentDate) return;
    // Si no hay cómo comparar número ni fecha, usar el orden de creación de la hoja.
    if (!currentNumber && !(currentDate && date) && f._idx != null && row._idx > f._idx) return;
    // El número manda. Las migradas pueden compartirlo y se desempatan por fecha y fila.
    if (previous) {
      var order = number - bestNumber || date - bestDate || (row._idx || 0) - (previous._idx || 0);
      if (order <= 0) return;
    }
    previous = row;
    bestNumber = number;
    bestDate = date;
  });
  if (!previous) return null;
  var text = String(_gFicha(previous, 'ACTUACION / OBSERVACIONES', 'ACTUACION', 46))
    .split(/(?:^|\r?\n)══CONCLUSIONES══(?:\r?\n|$)/)[0].trim();
  var links = ['LINK_PDF_ACTA', 'LINK_XLSX_ACTA', 'LINK_DOCX_INFORME', 'LINK_INFORME_F43',
    'LINK_ORDEN_POLICIA', 'LINK_REGISTRO_FOTOS'];
  if (!text && !links.some(function(k) { return String(previous[k] || '').trim(); })) return null;
  return {
    f: previous, fecha: formatearFecha(bestDate),
    inspector: titleCaseNombre(primerVisitador(visitadoresBD(previous))),
    texto: text,
    contravencion: String(_gFicha(previous, 'TIPO DE INFRACCION', 23)).split(' | ').map(nombreChipVigente).join(' | ').trim()
  };
}

// ── Artículo 135 de la Ley 1801 de 2016: cita literal ─────────
// Encabezados de literal y numerales (numeración absoluta de la ley),
// tomados del Anexo A del AGENTE EXPERTO URBANÍSTICO, que los cotejó contra
// el PDF oficial. Copia de ART135_LITERALES / ART135_TEXTO del generador del
// informe (informe/index.html): la fase 2 de
// docs/PROPUESTA_2026-10-14_coherencia-acta.md deja una sola, esta.
var ART135_LITERALES = {
  A: 'Parcelar, urbanizar, demoler, intervenir o construir',
  B: 'Actuaciones en los inmuebles declarados de conservación e interés cultural, histórico, urbanístico, paisajístico y arquitectónico',
  C: 'Usar o destinar un inmueble a',
  D: 'Incumplir cualquiera de las siguientes obligaciones'
};
var ART135_TEXTO = {
  1: 'En áreas protegidas o afectadas por el plan vial o de infraestructura de servicios públicos domiciliarios, y las destinadas a equipamientos públicos',
  2: 'Con desconocimiento a lo preceptuado en la licencia',
  3: 'En bienes de uso público y terrenos afectados al espacio público',
  4: 'En terrenos aptos para estas actuaciones, sin licencia o cuando esta hubiere caducado',
  5: 'Demoler sin previa autorización o licencia',
  6: 'Intervenir o modificar sin la licencia',
  7: 'Incumplir las obligaciones para su adecuada conservación',
  8: 'Realizar acciones que puedan generar impactos negativos en el bien de interés cultural',
  9: 'Uso diferente al señalado en la licencia de construcción',
  10: 'Ubicación diferente a la señalada en la licencia de construcción',
  11: 'Contravenir los usos específicos del suelo',
  12: 'Facilitar, en cualquier clase de inmueble, el desarrollo de usos o destinaciones del suelo no autorizados en licencia de construcción o con desconocimiento de las normas urbanísticas sobre usos específicos',
  13: 'Destinar un lugar al interior de la construcción para guardar materiales, maquinaria, escombros o residuos y no ocupar con ellos, ni siquiera de manera temporal, el andén, las vías o espacios públicos circundantes',
  14: 'Proveer de unidades sanitarias provisionales para el personal que labora y visita la obra y adoptar las medidas requeridas para mantenerlas aseadas, salvo que exista una solución viable, cómoda e higiénica en el área',
  15: 'Instalar protecciones o elementos especiales en los frentes y costados de la obra y señalización, semáforos o luces nocturnas para la seguridad de quienes se movilizan por el lugar y evitar accidentes o incomodidades',
  16: 'Limpiar las llantas de los vehículos que salen de la obra para evitar que se arroje barro o cemento en el espacio público',
  17: 'Limpiar el material, cemento y los residuos de la obra, de manera inmediata, cuando caigan en el espacio público',
  18: 'Retirar los andamios, barreras, escombros y residuos de cualquier clase una vez terminada la obra, cuando esta se suspenda por más de dos (2) meses, o cuando sea necesario por seguridad de la misma',
  19: 'Exigir a quienes trabajan y visitan la obra, el uso de cascos e implementos de seguridad industrial y contar con el equipo necesario para prevenir y controlar incendios o atender emergencias de acuerdo con esta ley',
  20: 'Tomar las medidas necesarias para evitar la emisión de partículas en suspensión, provenientes de materiales de construcción, demolición o desecho, de conformidad con las leyes vigentes',
  21: 'Aislar completamente las obras de construcción que se desarrollen aledañas a canales o fuentes de agua, para evitar la contaminación del agua con materiales e implementar las acciones de prevención y mitigación que disponga la autoridad ambiental respectiva',
  22: 'Reparar los daños o averías que en razón de la obra se realicen en el andén, las vías, espacios y redes de servicios públicos',
  23: 'Reparar los daños, averías o perjuicios causados a bienes colindantes o cercanos',
  24: 'Demoler, construir o reparar obras en el horario comprendido entre las 6 de la tarde y las 8 de la mañana, como también los días festivos, en zonas residenciales'
};

// 'A', 3 → 'literal A «Parcelar, …», numeral 3 «En bienes de uso público …»'.
// '' si el literal o el numeral no existen.
function citaArt135(literal, numeral) {
  var enc = ART135_LITERALES[literal], n = parseInt(numeral, 10), txt = ART135_TEXTO[n];
  if (!enc || !txt) return '';
  return 'literal ' + literal + ' «' + enc + '», numeral ' + n + ' «' + txt + '»';
}

// 'C12: …' → 'Usar o destinar un inmueble a facilitar, en cualquier clase de
// inmueble, …' (encabezado del literal + numeral, como se lee en la ley; sin
// punto final: va entre comillas). Va bajo el chip marcado (2026-10-29): el
// nombre corto no basta para decidir.
// El literal D es una lista de obligaciones: va con dos puntos.
function textoLeyChip(val) {
  var m = /^([ABCD])(\d{1,2}):/.exec(String(val || ''));
  if (!m) return '';
  var enc = ART135_LITERALES[m[1]], txt = ART135_TEXTO[parseInt(m[2], 10)];
  if (!enc || !txt) return '';
  return enc + (m[1] === 'D' ? ': ' : ' ') + txt.charAt(0).toLowerCase() + txt.slice(1);
}

var COMPORTAMIENTO_INDETERMINADO_IA ='Ninguno: el inspector marcó «No se pudo determinar» ' +
  '(no pudo determinar si las obras requieren licencia). No hay comportamiento calificado ni se ' +
  'puede afirmar que no hay infracción.';

// Los chips de «Tipificación y medidas» (TIPO DE INFRACCION, separados por
// ' | ', p. ej. 'A3: Bien de uso público o espacio público | D13: Materiales en
// vía') en la forma que necesita «Mejorar con IA» para comparar la
// calificación del texto contra lo marcado:
//   []                → no hay nada marcado todavía
//   ['NINGUNO']       → se marcó «No se evidencia infracción»
//   [COMPORTAMIENTO_INDETERMINADO_IA] → se marcó «No se pudo determinar»
//   ['A3 — literal A «…», numeral 3 «…»', …] → un renglón por comportamiento
// Lo que no es un chip con código (textos de V2) se ignora: la IA solo
// compara contra lo que el inspector ve marcado en pantalla.
function comportamientosParaIA(infraccion) {
  var chips = String(infraccion || '').split(' | ')
    .map(function(s) { return s.trim(); }).filter(Boolean);
  if (chips.indexOf('No se evidencia infracción') >= 0) return ['NINGUNO'];
  // El backend pinta cada elemento como un renglón del bloque «comportamientos
  // marcados»: este se explica solo, sin cambio en el backend.
  if (chips.indexOf(CONTRAVENCION_INDETERMINADA) >= 0) return [COMPORTAMIENTO_INDETERMINADO_IA];
  var out = [];
  chips.forEach(function(c) {
    var m = /^([ABCD])(\d{1,2}):/.exec(c);
    if (!m) return;
    var cita = citaArt135(m[1], m[2]);
    if (cita) out.push(m[1] + parseInt(m[2], 10) + ' — ' + cita);
  });
  return out;
}

// La calificación jurídica del art. 135 no va en la situación encontrada
// (2026-11-11, decisión del usuario): la escribe la app en las conclusiones
// (párrafo armado, conclusionDeterminativa). La IA la agregaba como último
// párrafo aunque el original no la trajera, así que la propuesta de «Revisar»
// pasa por aquí: se quita cada oración que califica y quedan los hechos. Se
// conservan los saltos de línea; un párrafo que queda vacío se va con su
// separación. Solo para la propuesta: el texto propio del inspector no se toca.
var _CALIFICACION_ART135_RE = /integridad\s+urban[ií]stica|art[ií]culo\s+135|\bart\.\s*135|ley\s+1801|literal\s+[ABCD]\b[^.]{0,60}numeral/i;
function quitarCalificacionArt135(texto) {
  var t = String(texto == null ? '' : texto);
  if (!_CALIFICACION_ART135_RE.test(t)) return t;
  var partes = t.split(/(\n[ \t]*\n+|\n)/);   // [párrafo, separador, párrafo, …]
  var salida = [];
  for (var i = 0; i < partes.length; i += 2) {
    var par = partes[i];
    if (_CALIFICACION_ART135_RE.test(par)) {
      // Fin de oración = . ! ? seguido de espacio y mayúscula o comilla:
      // «art. 135» o «No. 12» no cortan.
      par = par.replace(/([.!?])\s+(?=[A-ZÁÉÍÓÚÑ¿«"“])/g, '$1\u0001').split('\u0001')
        .filter(function(o) { return !_CALIFICACION_ART135_RE.test(o); })
        .join(' ').trim();
    }
    if (par.trim()) salida.push({ par: par, sep: partes[i + 1] || '' });
  }
  return salida.map(function(s, k) {
    return s.par + (k < salida.length - 1 ? (s.sep || '\n\n') : '');
  }).join('');
}

// ── Capacidad de las celdas del acta F-GGO-46 ─────────────────
// La celda no crece: lo que no cabe no sale en el PDF, y nadie se entera.
// Medido el 2026-10-15 en PDF reales: la situación (A30) se cortó en el
// renglón 23 (fila 1552, 2025-020054) y las conclusiones (A38) en el 6
// (fila 1698, 20191038116, con la frase del art. 135 ocupando 3). Un
// renglón son ≈ 152 caracteres; cada salto de línea abre renglón y una
// línea vacía ocupa uno. Si cambia la plantilla, se vuelve a medir aquí.
var ACTA_CAPACIDAD = {
  situacion:    { renglones: 22, porRenglon: 152 },
  conclusiones: { renglones: 5,  porRenglon: 152 }
};

function renglonesActa(texto, porRenglon) {
  var t = String(texto == null ? '' : texto).replace(/\s+$/, '');
  if (!t.trim()) return 0;
  return t.split('\n').reduce(function(n, linea) {
    return n + Math.max(1, Math.ceil(linea.replace(/\s+$/, '').length / porRenglon));
  }, 0);
}

// `celda`: 'situacion' | 'conclusiones'. `caracteres` ≈ los que aún caben
// (positivo) o los que sobran (negativo).
function capacidadActa(texto, celda) {
  var c = ACTA_CAPACIDAD[celda] || ACTA_CAPACIDAD.situacion;
  var r = renglonesActa(texto, c.porRenglon);
  return { renglones: r, max: c.renglones, cabe: r <= c.renglones,
           caracteres: (c.renglones - r) * c.porRenglon };
}

// Largo al que «Revisar» condensa un texto que no cabe en su celda.
// `ocupados`: renglones que ya usa otra cosa en la celda. Cada párrafo
// después del primero cuesta una línea vacía y un renglón a medias; 10 % de margen por el ajuste de
// palabras. 0 = no queda espacio. Hasta 5 párrafos (2026-11-11): la propuesta
// puede traer 4 de hechos y uno de conclusión, y antes solo se descontaban 4
// (el quinto se comía 2 renglones que el tope no contaba).
function caracteresParaActa(celda, ocupados, parrafos) {
  var c = ACTA_CAPACIDAD[celda] || ACTA_CAPACIDAD.situacion;
  var p = Math.min(5, Math.max(1, parrafos || 1));
  var libres = c.renglones - (ocupados || 0) - 2 * (p - 1);
  return libres > 0 ? Math.floor(libres * c.porRenglon * 0.9) : 0;
}

// Tope del segundo intento cuando la propuesta no cupo (2026-11-11): la IA no
// cuenta caracteres, así que «Revisar» mide la propuesta y, si se pasa, la
// pide otra vez sobre ella misma con el largo que le sobró descontado y un
// 10 % de margen. `textoCelda`: lo que ocupa la celda con la propuesta (en
// conclusiones lleva delante el párrafo armado). `maxPrevio`: el tope del
// primer intento; el segundo nunca pide más que él. Devuelve 0 si ya cabe o
// si no queda espacio que pedir.
function topeReintentoActa(propuesta, celda, textoCelda, maxPrevio) {
  var prop = String(propuesta == null ? '' : propuesta);
  var c = capacidadActa(textoCelda == null ? prop : textoCelda, celda);
  if (c.cabe || !prop.trim()) return 0;
  var max = Math.floor((prop.length - Math.abs(c.caracteres)) * 0.9);
  if (maxPrevio > 0) max = Math.min(max, Math.floor(maxPrevio * 0.9));
  return max >= 50 ? max : 0;
}

// Tope que «Revisar» manda para la situación encontrada cuando la visita va
// a acta (2026-10-26). La propuesta sale en párrafos por tema (hasta 4 de
// hechos y uno de conclusión, que se permite en esta casilla) separados por
// una línea en blanco (2026-10-27, decisión del usuario): cada párrafo
// después del primero cuesta la línea vacía y un renglón a medias, lo de
// caracteresParaActa. Antes solo viajaba el largo del original.
var PARRAFOS_REVISION_MAX = 5;
function topeSituacionRevision(texto) {
  var p = String(texto == null ? '' : texto).split(/\n+/).filter(function (s) { return s.trim(); }).length;
  return caracteresParaActa('situacion', 0, Math.max(p, PARRAFOS_REVISION_MAX));
}

// Marcadores para completar que no pueden llegar al acta (2026-10-26):
// corchetes («[área]», «[ ]») y rayas bajas («__ m²»). Devuelve los que hay,
// tal como aparecen, para nombrarlos en el aviso.
function marcadoresPendientes(texto) {
  var m = String(texto == null ? '' : texto).match(/\[[^\]\n]{0,80}\]|_{2,}/g) || [];
  return m.filter(function (x, i) { return m.indexOf(x) === i; });
}

// Resumen de lo que hace la propuesta de «Revisar» frente al texto del
// inspector. Lo perdido va primero porque es lo que cambia el sentido (caso
// 20251084835: «no evidencian, por sí mismas, una intervención que requiera
// licencia» → «no requieren licencia»). Después, como mucho 2 motivos que
// explican qué hace la propuesta, sin decir que es «mejor» (decisión del
// usuario 2026-10-17).
//   [{ tipo: 'pierde' | 'motivo', texto }]
// Fuentes de regex sobre el texto sin tildes y en minúscula. Con límite de
// palabra: «segun» no puede atrapar «segundo piso».
// «aparente(mente)» salió el 2026-10-29: quitarlo es lo que pide la regla «la
// visita es la verificación» (aplazamientosTexto). La duda con motivo sigue
// protegida por «tuvo acceso», «no se pudo», «no fue posible».
var SALVEDADES_REVISION = [
  '\\bpor si mism\\w*', '\\bpor si sol\\w*', '\\bsiempre que\\b', '\\bsalvo\\b', '\\bexcepto\\b',
  '\\ba menos que\\b', '\\ben las areas\\b', '\\btuvo acceso\\b', '\\bvisibles?\\b',
  '\\bno fue posible\\b', '\\bno se pudo\\b', '\\bno se logro\\b', '\\bpresunt\\w*',
  '\\bsegun\\b', '\\bmanifest\\w*'
];
// Frases que marcan una recomendación o la conclusión del inspector (mismo
// formato que SALVEDADES_REVISION).
var RECOMENDACION_REVISION = ['\\bse (?:le |les )?recomi?end\\w*', '\\brecomienda\\w*'];
var CONCLUSION_REVISION = [
  '\\bno se evidencia (?:ninguna )?infracci\\w*', '\\bse concluye\\b', '\\bconstituy\\w*',
  '\\bcomportamiento contrario\\b', '\\bse configura\\w*'
];
function resumenCambios(orig, prop, opts) {
  opts = opts || {};
  orig = String(orig || ''); prop = String(prop || '');
  var out = [];
  var on = _sinTildesRev(orig), pn = _sinTildesRev(prop);
  var cuenta = function(t, src) { return (t.match(new RegExp(src, 'g')) || []).length; };
  // La calificación del art. 135 sale de la propuesta a propósito (va en las
  // conclusiones, quitarCalificacionArt135): sus cifras (135, 1801, 2016) y su
  // «constituye» no cuentan como perdidos; se dice el motivo.
  var quitaCalif = _CALIFICACION_ART135_RE.test(orig) && !_CALIFICACION_ART135_RE.test(prop);
  var origCmp = quitaCalif ? quitarCalificacionArt135(orig) : orig;
  var onCmp = _sinTildesRev(origCmp);
  // Cita el fragmento tal como lo escribió el inspector: sin tildes el texto
  // conserva el largo (NFC → base + marcas → base), así que el índice sirve.
  var cita = function(src) {
    var m = new RegExp(src).exec(on);
    if (!m) return '';
    var trozo = on.length === orig.length ? orig.substr(m.index, m[0].length) : m[0];
    return '«' + trozo.toLowerCase() + '»';
  };

  // Cifras del original que no aparecen en la propuesta (medidas, pisos…).
  // Se comparan solo por sus dígitos («1.500» = «1500», «2,5» = «2.5»: el
  // punto y la coma van de miles o de decimales según quien escriba) y se
  // muestran como las escribió el inspector.
  var crudos = function(t) { return t.match(/\d+(?:[.,]\d+)*/g) || []; };
  var norm = function(n) { return n.replace(/[.,]/g, ''); };
  var numsProp = crudos(prop).map(norm);
  var vistos = {};
  var perdidas = crudos(origCmp).filter(function(n) {
    var k = norm(n);
    if (vistos[k] || numsProp.indexOf(k) >= 0) return false;
    return (vistos[k] = true);
  });
  if (perdidas.length) out.push({ tipo: 'pierde', texto: 'No aparecen estas cifras: ' + perdidas.slice(0, 6).join(', ') + '.' });

  // Salvedades y atribuciones que la propuesta quita o reduce.
  var quitadas = SALVEDADES_REVISION.filter(function(p) { return cuenta(on, p) > cuenta(pn, p); });
  if (quitadas.length) out.push({ tipo: 'pierde', texto: 'Quita o reduce salvedades: ' + quitadas.slice(0, 4).map(cita).join(', ') + '. Confirma que el sentido no cambia.' });

  // Recomendaciones y conclusión que la propuesta quita (2026-11-05): en un
  // informe la corrección borró de Observaciones las dos recomendaciones y el
  // «no se evidencia infracción… toda vez que…», y la pantalla solo decía
  // «se quitan expresiones de relleno».
  var quitaRec = RECOMENDACION_REVISION.filter(function(p) { return cuenta(onCmp, p) > cuenta(pn, p); });
  if (quitaRec.length) out.push({ tipo: 'pierde', texto: 'Quita recomendaciones (' + quitaRec.slice(0, 1).map(cita).join(', ') + '). Confirma que estén en otra parte.' });
  var quitaConc = CONCLUSION_REVISION.filter(function(p) { return cuenta(onCmp, p) > cuenta(pn, p); });
  if (quitaConc.length) out.push({ tipo: 'pierde', texto: 'Quita la conclusión (' + quitaConc.slice(0, 1).map(cita).join(', ') + '). Confirma que esté en otra parte.' });

  // Motivos: máximo 2, por prioridad (2026-10-17).
  var motivos = [];
  if (quitaCalif) motivos.push('La calificación del artículo 135 sale de aquí: va en las conclusiones del acta.');

  // 1. Quitó expresiones de IA (las de orig que ya no están en la propuesta).
  var enProp = {};
  expresionesIA(prop).forEach(function (x) { enProp[_sinTildesRev(x.frase)] = true; });
  var iaFuera = expresionesIA(orig).filter(function (x) { return !enProp[_sinTildesRev(x.frase)]; });
  if (iaFuera.length) {
    var citas = iaFuera.slice(0, 2).map(function (x) { return '«' + x.frase.toLowerCase() + '»'; });
    motivos.push('Se quitan expresiones de relleno (' + citas.join(', ') + ').');
  }

  // 2. Reordenó: cada oración de orig con la de prop que más palabras suyas
  // (> 3 letras) contiene (≥ 60 %); si las emparejadas cambiaron de orden.
  var oraciones = function (t) { return t.split(/[.!?]+(?:\s+|$)/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length > 3; }); };
  var palabrasLargas = function (s) {
    var set = {};
    _sinTildesRev(s).split(/[^a-z0-9ñ]+/).forEach(function (w) { if (w.length > 3) set[w] = true; });
    return set;
  };
  var oo = oraciones(orig).map(palabrasLargas), pp = oraciones(prop).map(palabrasLargas);
  var parejas = [];
  oo.forEach(function (po, i) {
    var claves = Object.keys(po);
    if (!claves.length) return;
    var mejor = -1, comunes = 0;
    pp.forEach(function (pq, j) {
      var n2 = claves.filter(function (w) { return pq[w]; }).length;
      if (n2 > comunes && n2 / claves.length >= 0.6) { mejor = j; comunes = n2; }
    });
    if (mejor >= 0) parejas.push(mejor);
  });
  if (parejas.length >= 2 && parejas.some(function (j, i) { return i && j <= parejas[i - 1]; })) {
    motivos.push('Se ordenan los hechos como ocurrieron en la visita.');
  }

  // 3. Partió oraciones largas (> 35 palabras) y quedan menos.
  var largas = function (tt) { return oraciones(tt).filter(function (s) { return s.split(/\s+/).length > 35; }).length; };
  if (largas(orig) > largas(prop)) motivos.push('Se parten las oraciones muy largas para que se lean de una vez.');

  // 4. Condensó (la propuesta se pidió con tope del acta).
  if (opts.condensa === true) motivos.push('Se condensa para que quepa en el acta.');

  // 5. Cambió otra cosa.
  if (!motivos.length && orig.trim() !== prop.trim()) motivos.push(MOTIVO_GENERICO_REVISION);

  motivos.slice(0, 2).forEach(function (t) { out.push({ tipo: 'motivo', texto: t }); });
  return out;
}

// ── Segunda revisión sin propuestas innecesarias (2026-10-17) ──────────
// Palabras comparables: minúsculas, sin tildes, solo [a-z0-9] (mismo
// criterio que _normTexto de informe/editor.js).
function _palabrasRevision(t) {
  return String(t == null ? '' : t).toLowerCase()
    .replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i')
    .replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u')
    .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
}
function _jaccardConjuntos(a, b) {
  var sa = {}, sb = {};
  a.forEach(function (w) { sa[w] = true; });
  b.forEach(function (w) { sb[w] = true; });
  var na = Object.keys(sa).length, nb = Object.keys(sb).length;
  if (!na || !nb) return 0;
  var inter = 0;
  for (var k in sa) if (sb[k]) inter++;
  return inter / (na + nb - inter);
}

// ¿El retoque de un texto ya revisado es menor? (no amerita otra propuesta).
// Decisión del usuario 2026-10-17: coma, tilde o una palabra cambiada en un
// texto largo → el texto se queda como está y la revisión se sella en silencio.
// No es menor si aparece una cifra nueva o una oración más.
function cambioMenorRevision(revisado, actual) {
  revisado = String(revisado == null ? '' : revisado).trim();
  actual = String(actual == null ? '' : actual).trim();
  if (!revisado || !actual) return false;
  if (_jaccardConjuntos(_palabrasRevision(revisado), _palabrasRevision(actual)) < 0.85) return false;
  var cifras = function (t) { var s = {}; (t.match(/\d+([.,]\d+)?/g) || []).forEach(function (n) { s[n] = true; }); return s; };
  var cr = cifras(revisado), ca = cifras(actual);
  for (var k in ca) if (!cr[k]) return false;
  var oraciones = function (t) { return t.split(/[.!?]+\s+/).filter(function (s) { return s.trim().length > 3; }).length; };
  return oraciones(actual) <= oraciones(revisado);
}

// ¿La propuesta aporta algo frente al texto? (si no, no se muestra como
// opción): casi idéntica y sin pérdidas → no aporta.
// Aporta también (2026-10-26) si resuelve lo que el panel le señala al texto
// (parte oraciones largas, quita expresiones de IA, reordena) o corrige 3+
// palabras: la edición mínima casi no cambia el conjunto de palabras, y con
// solo el Jaccard se descartaba la propuesta que partía oraciones de 37
// palabras y corregía «terraza que cubierta» / «efecto la humedad».
var MOTIVO_GENERICO_REVISION = 'Se corrigen ortografía y redacción.';
function _palabrasCambiadasRevision(a, b) {
  var tok = function (t) { return String(t).toLowerCase().split(/[^a-z0-9áéíóúüñ]+/).filter(Boolean); };
  var cuenta = {};
  tok(a).forEach(function (w) { cuenta[w] = (cuenta[w] || 0) + 1; });
  var agregadas = 0;
  tok(b).forEach(function (w) { if (cuenta[w] > 0) cuenta[w]--; else agregadas++; });
  var quitadas = 0;
  for (var k in cuenta) quitadas += cuenta[k];
  return agregadas + quitadas;
}
function propuestaAporta(original, propuesta) {
  original = String(original == null ? '' : original);
  propuesta = String(propuesta == null ? '' : propuesta);
  if (!original.trim()) return !!propuesta.trim();
  if (!propuesta.trim()) return false;
  if (resumenCambios(original, propuesta).some(function (r) {
    return r.tipo === 'pierde' || r.texto !== MOTIVO_GENERICO_REVISION;
  })) return true;
  if (_palabrasCambiadasRevision(original, propuesta) >= 3) return true;
  return _jaccardConjuntos(_palabrasRevision(original), _palabrasRevision(propuesta)) < 0.95;
}

// ── Reglas de coherencia que bloquean el acta (fase 1) ────────
// docs/PROPUESTA_2026-10-14_coherencia-acta.md § 4, con las decisiones del
// usuario: contradicciones entre casillas que no se pasan con justificación.
// _evaluarFormulario las convierte en faltantes, así frenan acta, regenerar
// e informe. Las que admiten justificación van en revisarTextoLocal.
// `e`: { infraccion, areaNoAplica, repLocativa, licenciaAportada, estadoObra,
//        suspension, sueloProt, quebrada }
function reglasBloqueoActa(e) {
  e = e || {};
  var out = [];
  function add(id, mensaje) { out.push({ id: id, mensaje: mensaje }); }
  var chips = String(e.infraccion || '').split(' | ')
    .map(function(s) { return s.trim(); }).filter(Boolean);
  var ninguno = chips.indexOf('No se evidencia infracción') >= 0;
  var indeterminado = chips.indexOf(CONTRAVENCION_INDETERMINADA) >= 0;
  var cod = {};
  chips.forEach(function(c) {
    var m = /^([ABCD])(\d{1,2}):/.exec(c);
    if (m) cod[m[1] + parseInt(m[2], 10)] = true;
  });
  var codigos = Object.keys(cod);
  var literalA = codigos.some(function(c) { return c.charAt(0) === 'A'; });
  var si = function(v) { return String(v || '').trim().toUpperCase() === 'SI'; };

  // R02: «No se evidencia infracción» es excluyente con cualquier otro chip.
  if (ninguno && codigos.length) {
    add('R02', 'Tipificación: «No se evidencia infracción» no puede ir junto con otros comportamientos.');
  }
  if (indeterminado && (codigos.length || ninguno)) {
    add('R02', 'Tipificación: «No se pudo determinar» no puede ir junto con otra opción.');
  }
  // R17 / R18 (2026-10-27): la tipificación contra «¿Las obras requieren
  // licencia?». Sin la respuesta (visitas viejas, acción sin el dato) no se
  // juzga: la pregunta ya es obligatoria para el acta.
  var req = String(e.requiereLicencia || '').trim().toUpperCase();
  if (indeterminado && req && req !== REQUIERE_INDETERMINADO) {
    add('R17', 'Tipificación: «No se pudo determinar» solo vale si en Verificación documental «¿Las obras requieren licencia?» = No se pudo determinar.');
  }
  if (req === REQUIERE_INDETERMINADO && (ninguno || cod.A4)) {
    add('R18', 'En Verificación documental no se pudo determinar si las obras requieren licencia, y en Tipificación está ' +
      (ninguno ? '«No se evidencia infracción»' : 'A4 (sin licencia)') + ': marca «No se pudo determinar» o corrige la respuesta.');
  }
  // R03: con un comportamiento marcado, el área no es «No aplica».
  if (codigos.length && e.areaNoAplica) {
    add('R03', 'Área en contravención: hay comportamientos marcados; pon los m² o marca «No se pudo medir».');
  }
  // R04: una reparación locativa no requiere licencia; no puede ser a la vez
  // construir o intervenir (literal A).
  if (si(e.repLocativa) && literalA) {
    add('R04', 'En Verificación documental, las obras no requieren licencia por ser reparación locativa, y en Tipificación hay un comportamiento del literal A (construir o intervenir): una de las dos sobra.');
  }
  // R09: A2, C9 y C10 comparan contra una licencia aportada (sin excepción).
  var contraLicencia = ['A2', 'C9', 'C10'].filter(function(c) { return cod[c]; });
  if (contraLicencia.length && !si(e.licenciaAportada)) {
    add('R09', contraLicencia.join(', ') + ' compara' + (contraLicencia.length > 1 ? 'n' : '') +
      ' contra una licencia, y no se aportó licencia: corresponde A4 o C11.');
  }
  // R10: no se suspende una obra terminada.
  if (String(e.estadoObra || '').trim() === 'Terminada' && si(e.suspension)) {
    add('R10', 'La obra está terminada y la suspensión dice SI: no se suspende una obra terminada.');
  }
  // R11: suelo de protección o retiro de quebrada con construcción → A1.
  // Regla fundamental: sin justificación. O se marca A1, o se mueve el pin.
  if ((si(e.sueloProt) || si(e.quebrada)) && literalA && !cod.A1) {
    add('R11', 'El predio está en ' + (si(e.sueloProt) ? 'suelo de protección' : 'retiro de quebrada') +
      ' y hay un comportamiento del literal A sin A1: marca A1, o mueve el pin si el punto está mal.');
  }
  return out;
}

// ── Revisión obligatoria del texto del acta ───────────────────
// docs/PROPUESTA_2026-10-14_coherencia-acta.md § 8. Sin una revisión vigente
// no se genera ni el acta ni el informe. «Vigente» = la huella de la
// descripción, las conclusiones y los chips es la misma que se selló al
// cerrar la revisión: cualquier cambio de contenido la vence (decisión del
// usuario). Espacios y saltos de línea no cuentan como cambio.

function _normTextoRevision(s) {
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
}
function _normChipsRevision(infraccion) {
  return chipsConNombreSellado(infraccion).split(' | ')
    .map(function(c) { return c.trim(); }).filter(Boolean).sort().join(' | ');
}

// Las casillas que leen las reglas con justificación de revisarTextoLocal
// (reparación locativa, área, licencia, pisos, destinaciones, usos): si
// cambian después de revisar, la justificación ya no habla del acta que sale,
// así que también vencen la revisión. `d` = estado del formulario.
function camposRevision(d) {
  d = d || {};
  return ['repLocativa', 'area', 'areaNoAplica', 'areaNoMedible', 'licenciaAportada',
          'alturaPisos', 'pisos', 'destActuales', 'destinaciones', 'usos']
    .map(function(k) { return _normTextoRevision(d[k] === true ? 'si' : d[k] === false ? '' : d[k]); })
    .join('|');
}

// FNV-1a de 32 bits en hexadecimal (8 caracteres). No es criptográfica: solo
// distingue «el texto que se revisó» de «otro texto».
// `campos` = camposRevision(d); vacío en las llamadas que no lo usan.
function _fnv8(s) {
  var h = 0x811c9dc5;
  for (var i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ('0000000' + h.toString(16)).slice(-8);
}
function huellaRevision(actuacion, conclusion, infraccion, campos) {
  var s = _normTextoRevision(actuacion) + '\u0001' + _normTextoRevision(conclusion) +
    '\u0001' + _normChipsRevision(infraccion) + (campos ? '\u0001' + campos : '');
  return _fnv8(s);
}

// ── Revisión por campo (2026-10-17) ─────────────────────────────
// La huella única vencía la revisión por una coma, una tilde o un chip que no
// toca el texto. Ahora cada parte (descripción, conclusiones, datos) lleva su
// propia huella, calculada sobre texto «suave»: minúscula, sin tildes, signos
// fuera y espacios colapsados. La ñ se conserva (NFD la descompondría).
function _normTextoSuave(s) {
  return String(s == null ? '' : s).toLowerCase()
    .replace(/ñ/g, '\u0001').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\u0001/g, 'ñ')
    .replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
}
function partesRevision(actuacion, conclusion, infraccion, campos) {
  return {
    desc: _fnv8(_normTextoSuave(actuacion)),
    conc: _fnv8(_normTextoSuave(conclusion)),
    datos: _fnv8(_normChipsRevision(infraccion) + '|' + (campos || '')),
  };
}
// Lo que va en la celda: el sello extendido solo si hay partes (los sellos
// viejos siguen escribiéndose como hoy).
function huellaParaBD(rev) {
  if (!rev) return '';
  if (!rev.partes) return rev.huella;
  return rev.huella + '.' + rev.partes.desc + '.' + rev.partes.conc + '.' + rev.partes.datos;
}
// Qué partes cambiaron desde el sello. Sello viejo (sin partes): la
// comparación de siempre — vigente → [], vencido → las tres (revisión
// completa, como hoy). Sin sello → las tres.
function partesCambiadas(rev, actuacion, conclusion, infraccion, campos) {
  var TODAS = ['desc', 'conc', 'datos'];
  if (!rev || !rev.huella) return TODAS;
  if (!rev.partes) {
    return rev.huella === huellaRevision(actuacion, conclusion, infraccion, campos) ? [] : TODAS;
  }
  var ahora = partesRevision(actuacion, conclusion, infraccion, campos);
  return TODAS.filter(function(k) { return rev.partes[k] !== ahora[k]; });
}

// Columna REVISION_DESCRIPCION: 'IA · 1a2b3c4d · 14/10/2026 · NOMBRE' o, con
// partes, 'IA · 1a2b3c4d.desc.conc.datos · 14/10/2026 · NOMBRE'.
// MODO = IA (usó la versión de la IA) | PROPIO (conservó su texto) | LOCAL
// (la IA no respondió y se cerró solo con el chequeo local).
var MODOS_REVISION = ['IA', 'PROPIO', 'LOCAL'];
function leerSelloRevision(valor) {
  var partes = String(valor || '').split('·').map(function(p) { return p.trim(); });
  var modo = (partes[0] || '').toUpperCase();
  if (MODOS_REVISION.indexOf(modo) < 0) return null;
  var grupos = (partes[1] || '').split('.');
  if ((grupos.length !== 1 && grupos.length !== 4) ||
      grupos.some(function(g) { return !/^[0-9a-f]{8}$/.test(g); })) return null;
  var out = { modo: modo, huella: grupos[0], fecha: partes[2] || '', nombre: partes[3] || '' };
  if (grupos.length === 4) out.partes = { desc: grupos[1], conc: grupos[2], datos: grupos[3] };
  return out;
}

// `sinSenalesCoherencia`: solo cambia `datos` (chips/casillas) y el chequeo
// local no ve contradicción con los textos → la revisión sigue vigente
// (decisión del usuario 2026-10-17: marcar un chip que no contradice el
// texto no obliga a revisar). Sin el 6.º argumento, `['datos']` vence.
function revisionVigente(rev, actuacion, conclusion, infraccion, campos, sinSenalesCoherencia) {
  if (!rev) return false;
  if (!rev.partes) {
    return !!(rev.huella && rev.huella === huellaRevision(actuacion, conclusion, infraccion, campos));
  }
  var cambiadas = partesCambiadas(rev, actuacion, conclusion, infraccion, campos);
  if (!cambiadas.length) return true;
  return cambiadas.length === 1 && cambiadas[0] === 'datos' && sinSenalesCoherencia === true;
}

// Expresiones evidentes de textos generados por IA, medidas en BD VISITAS
// (2026-10-17). `conector: true` = solo cuenta al empezar una oración (inicio
// del texto o tras «.», «;», «:» o salto de línea). Patrones sin tildes y en
// minúscula (se comparan con _sinTildesRev), con límite de palabra.
// Naturales, que NO entran (para que nadie las agregue después): «toda vez
// que», «con el fin de» (suelta), «dicho/dicha», «no obstante», «sin
// embargo», «lo cual», «lo anterior», «se procedió a», «se evidencia»,
// «se observa», «se constató», «durante la visita», «al momento de la
// visita», «respectivamente», «evidenciando».
var EXPRESIONES_IA = [
  // Conectores: solo al empezar la oración.
  { rx: '\\basimismo\\b', conector: true },
  { rx: '\\badicionalmente\\b', conector: true },
  { rx: '\\bde igual manera\\b', conector: true },
  { rx: '\\bde igual forma\\b', conector: true },
  { rx: '\\bigualmente\\b', conector: true },
  { rx: '\\ben consecuencia\\b', conector: true },
  { rx: '\\bpor otro lado\\b', conector: true },
  { rx: '\\bcabe destacar\\b', conector: true },
  { rx: '\\bcabe resaltar\\b', conector: true },
  { rx: '\\bes importante senalar\\b', conector: true },
  { rx: '\\bes fundamental\\b', conector: true },
  { rx: '\\ben este orden de ideas\\b', conector: true },
  { rx: '\\ben sintesis\\b', conector: true },
  { rx: '\\ben conclusion\\b', conector: true },
  // En cualquier parte.
  { rx: '\\bcon el proposito de\\b' },
  { rx: '\\bcon el fin de garantizar\\b' },
  { rx: '\\bcon el fin de salvaguardar\\b' },
  { rx: '\\bsalvaguardar\\b' },
  { rx: '\\bgarantiz\\w*\\b' },
  // «integral» salvo «reparación integral» (modalidad de licencia).
  { rx: '\\bintegral\\b', salvoPrevio: 'reparacion ' },
  { rx: '\\bsignificativ[oa]s?\\b' },
  { rx: '\\bdebidamente\\b' },
  { rx: '\\bpertinente\\b' },
  { rx: '\\bclaramente\\b' },
  { rx: '\\bcontundente\\b' },
  { rx: '\\brobust[oa]s?\\b' },
  { rx: '\\bcrucial\\b' },
  { rx: '\\ben el marco de\\b' },
  { rx: '\\ben virtud de\\b' },
  { rx: '\\blo que permite establecer\\b' },
  { rx: '\\bque permiten establecer\\b' },
  { rx: '\\bsituacion que\\b' },
  { rx: '\\bresulta evidente\\b' },
  { rx: '\\bse procede a\\b' },
  { rx: '\\bel suscrito\\b' },
  { rx: '\\bse permite informar\\b' },
  { rx: '\\ben atencion a lo anteriormente expuesto\\b' },
  { rx: '\\bobjeto de la presente\\b' },
  // Relleno de texto generado (2026-10-17, el prompt también lo prohíbe).
  { rx: '\\bse deja constancia de\\b' },
  { rx: '\\ba que haya lugar\\b' },
  { rx: '\\ben terminos generales\\b' },
  { rx: '\\bcon posterioridad a\\b' },
  // Traslado genérico y categoría que no es de la ley (el prompt las prohíbe).
  { rx: '\\bdependencias correspondientes\\b' },
  { rx: '\\bafectacion publica\\b' }
];
// Esta lista viaja también al backend (apps_script_unificado.js), que la usa
// para nombrarle a la IA las expresiones de cada texto: la copia la escribe
// herramientas/probar-mejora-texto/sincronizar.js. No editar allá a mano.

// ¿Empieza oración en `i`? Inicio del texto o justo tras «.», «;», «:» o
// salto de línea (solo espacios entre el separador y `i`).
function _inicioOracionIA(n, i) {
  if (i === 0) return true;
  var antes = n.slice(0, i);
  var j = Math.max(antes.lastIndexOf('.'), antes.lastIndexOf(';'),
                   antes.lastIndexOf(':'), antes.lastIndexOf('\n'));
  return !/\S/.test(antes.slice(j + 1));
}

// Cada expresión evidente de IA en el texto: [{ inicio, fin, frase }] con
// posiciones sobre el texto original (para tachar). NFD conserva el largo, así
// que el índice del texto normalizado sirve en el original. Con solapes gana
// el match más largo («con el fin de garantizar» traga «garantizar»).
function expresionesIA(texto) {
  var t = String(texto || '');
  var n = _sinTildesRev(t);
  var todos = [];
  EXPRESIONES_IA.forEach(function (e) {
    var m, re = new RegExp(e.rx, 'g');
    while ((m = re.exec(n))) {
      if (e.conector && !_inicioOracionIA(n, m.index)) continue;
      if (e.salvoPrevio && n.slice(Math.max(0, m.index - e.salvoPrevio.length), m.index) === e.salvoPrevio) continue;
      todos.push({ inicio: m.index, fin: m.index + m[0].length, frase: t.substr(m.index, m[0].length) });
    }
  });
  todos.sort(function (a, b) { return a.inicio - b.inicio || (b.fin - b.inicio) - (a.fin - a.inicio); });
  var out = [], ultimoFin = -1;
  todos.forEach(function (x) {
    if (x.inicio >= ultimoFin) { out.push(x); ultimoFin = x.fin; }
  });
  return out;
}
// ── La visita es la verificación (2026-10-29, decisión del usuario) ──
// Informe de 20231121436: «esta circunstancia deberá ser objeto de
// verificación mediante la revisión de la licencia», «deberán ser
// contrastadas con los documentos urbanísticos», «aparentemente». La visita es
// la que verifica: dejarlo para después o dudar de lo que se vio le quita al
// documento su valor de prueba. `aplaza` = deja la verificación para otro;
// `duda` = pone en duda lo observado. «Presunto» no entra (es la forma
// jurídica de nombrar un incumplimiento), ni «aproximadamente» con medidas
// (sin cinta, una medida es aproximada); con un conteo de unidades o pisos sí.
// Patrones sin tildes y en minúscula (se comparan con _sinTildesRev).
var APLAZAMIENTOS_VERIFICACION = [
  { rx: '\\b(?:debera|deberan|deberia|deberian|sera|seran) ser objeto de (?:verificacion|revision|estudio|analisis|confrontacion)\\b', tipo: 'aplaza' },
  { rx: '\\b(?:debera|deberan|deberia|deberian) (?:ser )?(?:contrastad|verificad|confrontad|corroborad|validad|revisad|cotejad)[oa]s?\\b', tipo: 'aplaza' },
  { rx: '\\b(?:debera|deberan|deberia|deberian) (?:contrastarse|verificarse|confrontarse|corroborarse|validarse|cotejarse|efectuarse|establecerse|determinarse)\\b', tipo: 'aplaza' },
  { rx: '\\bcuya (?:verificacion|confrontacion|comprobacion|revision)\\b', tipo: 'aplaza' },
  { rx: '\\bquedan? pendientes? (?:la |de |por )?(?:verificacion|verificar|confirmacion|confirmar|revision|revisar|establecer)\\b', tipo: 'aplaza' },
  { rx: '\\b(?:se requiere|es necesario|sera necesario|se hace necesario|se debe|se deben) (?:verificar|contrastar|confrontar|corroborar|establecer si|determinar si)\\b', tipo: 'aplaza' },
  { rx: '\\baparentemente\\b', tipo: 'duda' },
  { rx: '\\baparentes?\\b', tipo: 'duda' },
  { rx: '\\bal parecer\\b', tipo: 'duda' },
  { rx: '\\bpresumiblemente\\b', tipo: 'duda' },
  { rx: '\\bpareciera\\b', tipo: 'duda' },
  { rx: '\\bposibles? (?:diferencias?|inconsistencias?|discrepancias?|irregularidad(?:es)?|modificaci(?:on|ones)|ampliaci(?:on|ones)|unidad(?:es)?|destinaci(?:on|ones))\\b', tipo: 'duda' },
  { rx: '\\b(?:aproximadamente|alrededor de|cerca de) (?:[a-z]+ )?\\(?\\d+\\)? (?:destinaciones|unidades|apartamentos|viviendas|locales|pisos|niveles)\\b', tipo: 'duda' }
];
// Si la oración dice por qué no se pudo verificar, la duda es honesta.
var _MOTIVO_SIN_VERIFICAR = /no se (?:tuvo|permitio|pudo|logro) (?:el )?(?:acceso|acceder|ingres|ingresar|entrar)|sin acceso|no fue posible (?:acceder|ingresar|entrar)|no se permitio el ingreso|no hubo acceso|estaba cerrad|se encontraba cerrad/;

// [{ inicio, fin, frase, tipo }] con posiciones sobre el texto original, como
// expresionesIA (para marcarlas en «Tu texto»).
function aplazamientosTexto(texto) {
  var t = String(texto || '');
  var n = _sinTildesRev(t);
  var todos = [];
  APLAZAMIENTOS_VERIFICACION.forEach(function (e) {
    var m, re = new RegExp(e.rx, 'g');
    while ((m = re.exec(n))) {
      var ini = Math.max(n.lastIndexOf('.', m.index), n.lastIndexOf('\n', m.index)) + 1;
      var finO = n.indexOf('.', m.index);
      var oracion = n.slice(ini, finO < 0 ? n.length : finO);
      if (e.tipo === 'duda' && _MOTIVO_SIN_VERIFICAR.test(oracion)) continue;
      todos.push({ inicio: m.index, fin: m.index + m[0].length, frase: t.substr(m.index, m[0].length), tipo: e.tipo });
    }
  });
  todos.sort(function (a, b) { return a.inicio - b.inicio || (b.fin - b.inicio) - (a.fin - a.inicio); });
  var out = [], ultimoFin = -1;
  todos.forEach(function (x) {
    if (x.inicio >= ultimoFin) { out.push(x); ultimoFin = x.fin; }
  });
  return out;
}

var _NUMERALES_LITERAL = { A: [1, 4], B: [5, 8], C: [9, 12], D: [13, 24] };

function _sinTildesRev(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// Comportamientos del art. 135 que cita un texto: por código («A3», «D13»)
// y por cita completa («literal A … numeral 3»). Se quita antes el polígono
// POT, que trae códigos con la misma forma («ZDI-1-C5»).
function _comportamientosCitados(texto, poligono) {
  var t = String(texto || '');
  if (poligono && String(poligono).trim()) t = t.split(String(poligono).trim()).join(' ');
  var out = {};
  function valido(lit, num) {
    var r = _NUMERALES_LITERAL[lit];
    return r && num >= r[0] && num <= r[1];
  }
  // Sin lookbehind a propósito: Safari anterior a 16.4 no lo entiende y un
  // error de sintaxis aquí tumbaría utils.js entero.
  var rxCod = /(^|[^-\w])([ABCD])\.?\s?(\d{1,2})\b/g, mc;
  while ((mc = rxCod.exec(t))) {
    if (valido(mc[2], parseInt(mc[3], 10))) out[mc[2] + parseInt(mc[3], 10)] = true;
  }
  var rx = /literal\s+([abcd])\b[^.;]{0,400}?numeral\s+(\d{1,2})\b/gi, m;
  var tn = _sinTildesRev(t);
  while ((m = rx.exec(tn))) {
    var lit = m[1].toUpperCase(), num = parseInt(m[2], 10);
    if (valido(lit, num)) out[lit + num] = true;
  }
  return Object.keys(out);
}

// Chequeo local de la revisión (sin IA, sin red). Devuelve las señales:
//   [{ id, tipo: 'coherencia' | 'forma', donde: 'descripcion' | 'conclusion' | 'area', mensaje }]
// Solo las de coherencia (el texto contradice una casilla) piden
// justificación al cerrar; las de forma son avisos (decisión del usuario
// 2026-10-15: a Alejandro se le pidió justificar el largo de la propuesta
// de la propia IA, y escribió una conclusión en la casilla).
// `e`: { actuacion, conclusion, infraccion, poligono, area, areaNoAplica, areaNoMedible }
var SENALES_DE_FORMA = ['externo', 'categoria', 'traslado', 'infractor', 'alcance', 'R06', 'R06b', 'aplaza', 'juicio', 'R23'];
// Avisos de datos que la app no puede decidir (2026-11-05, decisión del
// usuario): se muestran en la revisión con su «Ir a…», pero no piden
// justificación, no bloquean «Aplicar» ni vencen la revisión. R13: la app no
// sabe si el uso comercial está permitido en el polígono. R23: el verbo que
// toca lo decide quien escribe; R31: la copropiedad no es la licencia, pero
// mencionarla no hace daño.
// 2026-11-05 (usuario): no entorpecer. Lo que la propuesta de «Revisar» puede
// arreglar va como forma o aviso; solo R22 (A2 con la licencia vencida y la
// obra en ejecución) pide justificación. R22b es la misma regla con la obra
// terminada o la licencia en tiempo de prórroga: aviso.
var SENALES_AVISO = ['R13', 'R31', 'R22b', 'R24', 'R25', 'R27', 'R28', 'R29'];
// Cifra de un área como se escribe en Colombia: decimales con coma
// («58.75» → «58,75»). Un punto con 3 cifras detrás es de miles y se deja.
function numeroAreaCO(n) {
  var s = String(n == null ? '' : n).trim();
  return /^\d+\.\d{1,2}$/.test(s) ? s.replace('.', ',') : s;
}

// ── Reglas del 2026-11-05 (actas mejor sustentadas) ───────────
// R23: el verbo rector de cada modalidad, en el tiempo del estado de la
// obra (docs/PROPUESTA_2026-11-05 § 6.3). Nombres sin tildes para buscar
// en el texto normalizado; los ejemplos del mensaje sí las llevan.
var _R23_NOMBRE_MODALIDAD = {
  'Obra nueva': 'obra nueva|edificacion nueva|construccion nueva',
  'Ampliación': 'ampliacion',
  'Cerramiento': 'cerramiento',
  'Modificación': 'modificacion',
  'Adecuación': 'adecuacion',
  'Restauración': 'restauracion',
  'Reforzamiento estructural': 'reforzamiento',
  'Demolición total': 'demolicion',
  'Demolición parcial': 'demolicion',
  'Intervención del espacio público': 'espacio publico|anden|antejardin|zona verde|via publica',
};
var _R23_FORMAS_VERBO = {
  construir: {
    pasado: /constru(yo|yeron|id[oa]s?)\b/,
    presente: /(esta(n)?|vienen?|siguen?) construyendo|se constru(ye|yen)\b|adelanta(n)? la construccion/,
    pasadoEj: 'se construyó', presenteEj: 'se está construyendo',
  },
  intervenir: {
    pasado: /interv(ino|inieron|enid[oa]s?)\b/,
    presente: /(esta(n)?|vienen?|siguen?) interviniendo|se intervienen?\b|adelanta(n)? la intervencion/,
    pasadoEj: 'se intervino', presenteEj: 'se está interviniendo',
  },
  demoler: {
    pasado: /demol(io|ieron|id[oa]s?)\b/,
    presente: /(esta(n)?|vienen?|siguen?) demoliendo|se demuelen?\b|adelanta(n)? la demolicion/,
    pasadoEj: 'se demolió', presenteEj: 'se está demoliendo',
  },
};
// R25: chips cuyo hecho tiene que estar en el texto (palabras sin tildes).
var _R25_CHIPS = {
  A3:  { re: /antejardin|anden|espacio publico|zona verde|via publica|uso publico|parque|calzada|retiro (a|frontal)/, pista: 'qué parte del espacio público se ocupa' },
  C11: { re: /uso|funciona|establecimiento|local|taller|bodega|comercio|comercial|industria/, pista: 'qué uso funciona en el inmueble' },
  C12: { re: /uso|funciona|establecimiento|local|taller|bodega|comercio|comercial|industria/, pista: 'qué uso funciona en el inmueble' },
  D13: { re: /material|escombro|arena|ladrillo|acopio/, pista: 'qué materiales o escombros y dónde' },
  D14: { re: /sanitari|bano/, pista: 'la falta de unidades sanitarias' },
  D15: { re: /senaliz|proteccion|polisombra|malla|aislamiento/, pista: 'la falta de protección o señalización' },
  D16: { re: /llanta|vehiculo/, pista: 'los vehículos sin limpiar' },
  D17: { re: /escombro|residuo|andamio|material/, pista: 'qué residuos, escombros o andamios' },
  D18: { re: /escombro|residuo|andamio|material/, pista: 'qué residuos, escombros o andamios' },
  D19: { re: /casco|equipo de seguridad|proteccion personal|arnes|epp/, pista: 'la falta de equipo de seguridad' },
  D20: { re: /particula|polvo/, pista: 'las partículas o el polvo' },
  D21: { re: /fuente de agua|quebrada|cauce|canal|rio/, pista: 'la fuente de agua sin aislar' },
  D22: { re: /dano|deterior|rotur/, pista: 'el daño en lo público' },
  D23: { re: /colindante|vecin|dano|grieta|fisura/, pista: 'el daño a los colindantes' },
  D24: { re: /horario|hora|noche|domingo|festivo/, pista: 'el horario de la obra' },
};
// Cita literal de un pedazo del texto: el match (`m`) viene de una regex
// corrida sobre el texto sin tildes, que conserva el largo (ver
// resumenCambios), así que el índice sirve sobre el texto original tal como
// lo escribió el inspector. Devuelve la cita en minúscula.
function _citaTextoRev(texto, textoNorm, m) {
  if (!m) return '';
  var trozo = textoNorm.length === String(texto).length ? String(texto).substr(m.index, m[0].length) : m[0];
  return '«' + trozo.toLowerCase() + '»';
}

function revisarTextoLocal(e) {
  e = e || {};
  var senales = [];
  function add(id, donde, mensaje) {
    senales.push({ id: id, tipo: SENALES_DE_FORMA.indexOf(id) >= 0 ? 'forma'
                             : SENALES_AVISO.indexOf(id) >= 0 ? 'aviso' : 'coherencia',
                   donde: donde, mensaje: mensaje });
  }
  var lista = comportamientosParaIA(e.infraccion);
  var ninguno = lista[0] === 'NINGUNO';
  var indeterminado = lista[0] === COMPORTAMIENTO_INDETERMINADO_IA;
  var marcados = (ninguno || indeterminado) ? [] : lista.map(function(c) { return c.split(' — ')[0]; });
  // `nombre` encabeza el mensaje («En la descripción: …») para no tener que
  // concordar el verbo con cada casilla.
  var textos = [
    { donde: 'descripcion', nombre: 'En la descripción:', t: String(e.actuacion || '') },
    { donde: 'conclusion', nombre: 'En las conclusiones:', t: String(e.conclusion || '') }
  ];

  // Prosa de otra herramienta (solo la descripción: es la larga). El largo ya
  // no cuenta: lo mide capacidadActa contra la celda real.
  var desc = textos[0].t.trim();
  if (desc) {
    var ia = expresionesIA(desc).map(function(x) { return x.frase.toLowerCase(); });
    var oraciones = desc.split(/[.!?]+\s+/).filter(function(s) { return s.trim().length > 3; });
    var ppo = desc.split(/\s+/).length / Math.max(1, oraciones.length);
    if (ia.length >= 3 || ppo > 35) {
      add('externo', 'descripcion', 'La descripción tiene ' +
        (ia.length >= 3 ? ia.length + ' expresiones de textos generados por IA («' + ia.slice(0, 3).join('», «') + '»)'
                        : 'oraciones de ' + Math.round(ppo) + ' palabras en promedio') + '.');
    }
  }

  var todoR31 = textos[0].t + ' ' + textos[1].t;
  textos.forEach(function(x) {
    if (!x.t.trim()) return;
    var n = _sinTildesRev(x.t);
    var citados = _comportamientosCitados(x.t, e.poligono);
    if (ninguno) {
      if (citados.length || /\b(configura|constituye)n?\b[^.]{0,80}\b(comportamiento|infraccion|contravencion)/.test(n)) {
        add('califica-sin-chip', x.donde, x.nombre + ' se califica un comportamiento, pero se marcó «No se evidencia infracción».');
      }
    } else if (indeterminado) {
      if (citados.length || /\b(configura|constituye)n?\b[^.]{0,80}\b(comportamiento|infraccion|contravencion)/.test(n)) {
        add('califica-sin-chip', x.donde, x.nombre + ' se califica un comportamiento, pero se marcó «No se pudo determinar».');
      }
      if (/no se evidencia (ninguna )?(infraccion|comportamiento)|no presenta(n)? (ninguna )?infraccion/.test(n)) {
        add('niega-con-chips', x.donde, x.nombre + ' dice que no hay infracción, pero se marcó «No se pudo determinar».');
      }
    } else if (marcados.length) {
      var sobran = citados.filter(function(c) { return marcados.indexOf(c) < 0; });
      if (sobran.length) {
        add('cita-no-marcada', x.donde, x.nombre + ' se cita ' + sobran.join(', ') + ', que no está marcado en la tipificación.');
      }
      if (/no se evidencia (ninguna )?(infraccion|comportamiento)|no presenta(n)? (ninguna )?infraccion/.test(n)) {
        add('niega-con-chips', x.donde, x.nombre + ' dice que no hay infracción, pero hay comportamientos marcados.');
      }
    }
    if (/afectacion publica|califica como/.test(n)) {
      add('categoria', x.donde, x.nombre + ' hay una calificación que no es de la ley («califica como», «afectación pública»).');
    }
    if (/\btraslad(ar|ado|ada|o|a)\b|dependencias? correspondientes?|autoridad(es)? competentes?/.test(n)) {
      add('traslado', x.donde, x.nombre + ' se traslada el caso a otra dependencia; la inspección es la que lo conoce.');
    }
    if (/\binfractor(a|es)?\b/.test(n)) {
      add('infractor', x.donde, x.nombre + ' dice «infractor»: es el propietario o el responsable.');
    }
    // juicio (2026-11-05): el acta describe hechos; la sanción la decide el
    // inspector de policía, no se anuncia desde la visita.
    // La sanción dicha en condicional («podrán iniciarse») se queda: el
    // prompt la permite. Solo cuenta la que se anuncia como segura.
    var mJuicio = /\bilegal(es|mente)?\b|flagrante|grave infraccion|de forma perentoria/.exec(n);
    if (!mJuicio) {
      var offJ = 0;
      n.split(/[.;\n]+/).some(function(o) {
        var off = n.indexOf(o, offJ); offJ = off + o.length;
        if (/(acciones|actuaciones|procesos?) [^.]{0,30}sancionatori/.test(o) &&
            !/\bpodr(a|an|ia|ian)\b/.test(o) && /iniciar(a|an)\b|procedera/.test(o)) {
          mJuicio = /(acciones|actuaciones|procesos?) [^.]{0,30}sancionatori\w*/.exec(o);
          if (mJuicio) mJuicio.index += off;
        }
        return !!mJuicio;
      });
    }
    if (mJuicio) {
      add('juicio', x.donde, x.nombre + ' hay un juicio o una advertencia de sanción (' +
        _citaTextoRev(x.t, n, mJuicio) + '): el acta describe hechos; la decisión es del inspector de policía.');
    }
    // R31 (2026-11-05): la aprobación de la copropiedad no es la licencia.
    if (/\b(administracion del conjunto|copropiedad|propiedad horizontal|reglamento de propiedad)\b/.test(n) &&
        /\b(aprob|autoriz|permiso)/.test(n) && !/\blicencia/.test(_sinTildesRev(todoR31))) {
      add('R31', x.donde, 'El texto menciona la aprobación de la copropiedad. Eso no es la licencia urbanística: di si se pidió la licencia y si se aportó.');
    }
    if (/exhaustiv|total ausencia|en su totalidad/.test(n)) {
      add('alcance', x.donde, x.nombre + ' hay un alcance absoluto («exhaustivo», «total ausencia»): decir qué se recorrió.');
    }
  });

  // Área: el texto trae m² y la casilla está vacía o en «No aplica».
  // 2026-10-26 (decisión del usuario): con «No se evidencia infracción» y
  // «¿Las obras requieren licencia?» = NO, el «No aplica» es lo coherente y
  // los m² son la medida de la obra: no se avisa. Con «No aplica», el aviso
  // es una pregunta con respuesta de un toque (`rapida`: el panel llena la
  // justificación con ese texto).
  var todo = textos[0].t + ' ' + textos[1].t;
  var mArea = /(\d+(?:[.,]\d+)?)\s*(m2|m²|mts2|metros cuadrados)/i.exec(todo);
  var areaVacia = !String(e.area || '').trim() && !e.areaNoMedible;
  var sinObraLicenciable = ninguno && String(e.requiereLicencia || '').trim().toUpperCase() === 'NO';
  if (mArea && areaVacia && !(e.areaNoAplica && sinObraLicenciable)) {
    var cifra = numeroAreaCO(mArea[1]) + ' m²';
    if (e.areaNoAplica) {
      add('area', 'area', 'El texto menciona ' + cifra + ' y el área en contravención dice «No aplica». ¿Esa área está en contravención?');
      senales[senales.length - 1].rapida = {
        no: 'No, es el área de la obra',
        si: 'Sí, ir a Tipificación y medidas',
        justificacion: 'Los ' + cifra + ' corresponden al área de la obra; no hay área en contravención.'
      };
    } else {
      add('area', 'area', 'El texto menciona ' + cifra + ' y el área en contravención está vacía: pon los m² en contravención o marca «No aplica».');
    }
  }

  // Comportamiento de construcción marcado y la descripción no dice dónde.
  if (desc && marcados.some(function(c) { return c.charAt(0) === 'A'; }) &&
      !/antejardin|retiro|fachada|cubierta|terraza|piso|nivel|interior|patio|voladizo|anden|lote|azotea|sotano|culata|muro|losa/.test(_sinTildesRev(desc))) {
    add('falta-donde', 'descripcion', 'La descripción no dice dónde está la intervención (antejardín, retiro, piso, fachada…).');
  }

  // ── Reglas de la fase 1 que admiten justificación ─────────────
  // (las que no, en reglasBloqueoActa). Ids con el número de la propuesta.
  var tiene = function(c) { return marcados.indexOf(c) >= 0; };
  var si = function(v) { return String(v || '').trim().toUpperCase() === 'SI'; };
  var num = function(v) { var m = String(v || '').replace(',', '.').match(/\d+(\.\d+)?/); return m ? parseFloat(m[0]) : NaN; };

  // R05: una reparación locativa no agrega área.
  if (si(e.repLocativa) && num(e.area) > 0 && !e.areaNoAplica) {
    add('R05', 'area', 'En Verificación documental, las obras no requieren licencia por ser reparación locativa, y en Tipificación hay ' + String(e.area).trim() + ' m² en contravención: una reparación locativa no agrega área.');
  }

  // R16: A1 y A4 juntos solo en un lote mixto: parte de la obra en suelo de
  // protección o retiro (A1) y parte en terreno apto sin licencia (A4). Pide
  // justificación (decisión del usuario 2026-10-21).
  if (tiene('A1') && tiene('A4')) {
    add('R16', 'descripcion', 'En Tipificación están A1 y A4: explica qué parte de la obra está en suelo de protección o retiro (A1) y qué parte está fuera, sin licencia (A4).');
  }

  // R06 / R06b: el antejardín, según lo que diga el texto. Construir o
  // intervenir ahí es A3; materiales o escombros, D13 (decisión del usuario).
  // Son aviso (no piden justificación) porque la detección por texto falla
  // 5 de 7 (fase 0); con el catálogo en el acta (fase 2) pasará a bloquear.
  var oracionesAnte = _sinTildesRev(todo).split(/[.;\n]+/).filter(function(s) {
    return /antejardin/.test(s) && !/intencion|pretende|quiere|planea|proyecta/.test(s);
  });
  var construyeAnte = oracionesAnte.some(function(s) {
    // Con límite de palabra: «antejardín» contiene «teja».
    return /\b(cubiertas?|cubrimiento|techos?|tejas?|cerramientos?|estructuras?|losas?|placas?|muros?|columnas?|ampliaci\w*|constru\w*|voladizos?|rejas?|pergolas?|marquesinas?)\b/.test(s);
  });
  var acopiaAnte = oracionesAnte.some(function(s) {
    return /\b(materiales|material|escombros?|acopi\w*|residuos?|arena|ladrillos?|cemento|agregados?)\b/.test(s);
  });
  // Vale también con «No se evidencia infracción»: es justo el caso del acta
  // 20261083449 (cubierta de 16 m² en el antejardín sin comportamiento).
  if (construyeAnte && !tiene('A3')) {
    add('R06', 'descripcion', 'El texto describe una construcción o intervención en el antejardín y no está marcado A3. Si solo hay materiales, es D13.');
  }
  if (acopiaAnte && !tiene('D13') && !(construyeAnte && tiene('A3'))) {
    add('R06b', 'descripcion', 'El texto describe materiales o escombros en el antejardín y no está marcado D13.');
  }

  // R07: lo construido en el antejardín no es licenciable: la medida es
  // restituir, nunca tramitar la licencia.
  if (tiene('A3')) {
    var recomiendaLicencia = _sinTildesRev(textos[1].t + '. ' + textos[0].t).split(/[.;\n]+/).some(function(s) {
      // «recomienda» y «recomendó»: la raíz cambia.
      return /recomi?end|\bdeben?\b|\bdebera/.test(s) && /(tramit|solicit|obten|gestion|legaliz)\w*[^.]{0,60}licencia/.test(s);
    });
    if (recomiendaLicencia) {
      add('R07', 'conclusion', 'Está marcado A3 y se recomienda tramitar licencia: el antejardín no es licenciable, la medida es restituirlo.');
    }
  }

  // Vigencia de la licencia aportada (vigenciaLicencia): la leen R08 y R22.
  var vig = (e.fechaLicencia || e.tipoLicencia || e.obsLicencia)
    ? vigenciaLicencia({ fecha: e.fechaLicencia, tipo: e.tipoLicencia, obs: e.obsLicencia, fechaVisita: e.fechaVisita })
    : null;

  // R08: A4 es «sin licencia o caducada». Con la vigencia computada en
  // VENCIDA ya es coherente: no se pregunta (2026-11-05).
  if (si(e.licenciaAportada) && tiene('A4') && !(vig && vig.estado === 'VENCIDA')) {
    add('R08', 'area', 'Se aportó licencia y está marcado A4 (sin licencia o caducada): confirma que está caducada o que no ampara lo construido.');
  }

  // R22 (2026-11-05): A2 es distinto a la licencia, pero solo mientras esta
  // seguía vigente. Vencida, lo que se ejecuta es A4; en prórroga, A2 solo
  // cubre lo ejecutado durante la vigencia original.
  if (tiene('A2') && si(e.licenciaAportada) && vig && vig.estado !== 'SIN_DATO') {
    if (vig.estado === 'VENCIDA') {
      var cuando = vig.venceProrroga || vig.vence;
      var termR22 = String(e.estadoObra || '').trim() === 'Terminada';
      add(termR22 ? 'R22b' : 'R22', 'area', termR22
        ? 'La licencia aportada venció el ' + cuando + ', según su fecha. A2 aplica solo si las obras se ejecutaron mientras la licencia estaba vigente: indica cuándo se ejecutaron, o marca A4.'
        : 'La licencia aportada venció el ' + cuando + ', según su fecha, y la obra sigue en ejecución: lo que se ejecuta con la licencia vencida es A4 (sin licencia o caducada), no A2. Si hubo una prórroga excepcional, indícalo.');
    } else if (vig.estado === 'PRORROGA') {
      add('R22b', 'area', 'La licencia aportada tiene más de ' + vig.meses + ' meses: solo seguía vigente si se prorrogó. A2 aplica únicamente a obras ejecutadas durante la vigencia: confirma la prórroga o marca A4.');
    }
  }

  // R12: más pisos o destinaciones que los aprobados, sin A2.
  if (si(e.licenciaAportada) && !tiene('A2')) {
    var pa = num(e.alturaPisos), pl = num(e.pisos), da = num(e.destActuales), dl = num(e.destinaciones);
    if ((pa > pl) || (da > dl)) {
      add('R12', 'area', 'Hay ' + (pa > pl ? pa + ' pisos y la licencia aprueba ' + pl : da + ' destinaciones y la licencia aprueba ' + dl) +
        ', y no está marcado A2 (distinto a la licencia).');
    }
  }

  // R19 (2026-10-29, informe de 20231121436): el literal C es de usos del
  // suelo. Con usos actuales solo residenciales, un C9-C12 suele ser una
  // vivienda con más unidades que las aprobadas, que es A2: el formulario
  // llama «destinaciones» a las unidades y el chip C12 decía «Destinación no
  // autorizada».
  var usosAct = String(e.usos || '').split(/\s*[·,]\s*/).map(function(u) { return _sinTildesRev(u).trim(); }).filter(Boolean);
  var cUsos = marcados.filter(function(c) { return /^C(9|1[0-2])$/.test(c); });
  if (cUsos.length && usosAct.length && usosAct.every(function(u) { return /^(residencial|vivienda|habitacional)$/.test(u); })) {
    add('R19', 'area', 'Los usos actuales son solo residenciales y está marcado ' + cUsos.join(', ') +
      '. El literal C es de usos del suelo (comercio, taller, bodega…). Más unidades de vivienda que las aprobadas es A2 (distinto a la licencia).');
  }

  // R20 / aplaza (2026-10-29): la visita es la verificación (aplazamientosTexto).
  // Con licencia aportada, contrastarla era el trabajo de la visita: pide
  // justificación. Sin licencia, aviso.
  textos.forEach(function(x) {
    var ap = aplazamientosTexto(x.t);
    if (!ap.length) return;
    var frases = ap.slice(0, 3).map(function(a) { return '«' + a.frase.toLowerCase() + '»'; }).join(', ') +
      (ap.length > 3 ? ' y ' + (ap.length - 3) + ' más' : '');
    add(si(e.licenciaAportada) ? 'R20' : 'aplaza', x.donde, x.nombre + ' ' + frases + '. La visita es la verificación: ' +
      'si lo contaste o lo mediste, escríbelo como hecho («la licencia aprueba 11 destinaciones; se contaron 15»). ' +
      'Si algo no se pudo verificar, di qué y por qué.');
  });

  // R21 (2026-10-29): el texto cuenta otras destinaciones que la casilla
  // (caso 20231121436: la casilla decía 13 y el texto «quince (15)»). No
  // cuentan la cifra de la licencia, la diferencia ni las «adicionales».
  var dAct = num(e.destActuales);
  if (desc && !isNaN(dAct)) {
    var dLic = num(e.destinaciones);
    var rxDest = /(\d+)\)?\s+destinaciones\b(?!\s+(?:adicional|mas\b|de mas|nuevas|no contemplad))/g, mD, otras = [];
    var descN = _sinTildesRev(desc);
    while ((mD = rxDest.exec(descN))) {
      var nD = parseInt(mD[1], 10);
      if (nD !== dAct && nD !== dLic && nD !== Math.abs(dAct - dLic) && otras.indexOf(nD) < 0) otras.push(nD);
    }
    if (otras.length) {
      add('R21', 'descripcion', 'La descripción dice ' + otras.join(' y ') + ' destinaciones, y en Características de la edificación «N° destinaciones actuales» = ' + dAct + '.');
    }
  }

  // R13: uso no residencial sin C11/C12. La app no sabe si el uso está
  // permitido en el polígono: lo decide el inspector. Es aviso: no pide
  // justificación ni bloquea (SENALES_AVISO).
  var usosNo = (String(e.usos || '').match(/comercial|industrial|servicios/gi) || []);
  if (usosNo.length && !tiene('C11') && !tiene('C12')) {
    add('R13', 'area', 'Usos actuales: ' + usosNo.join(', ').toLowerCase() + '. Si el uso no está permitido en el polígono' +
      (e.poligono ? ' ' + e.poligono : '') + ', marca C11.');
  }

  // R14 / R15 (2026-10-15): «¿Las obras requieren licencia?» contra A4.
  var req = String(e.requiereLicencia || '').trim().toUpperCase();
  // Con A1 no se pide A4: la obra en suelo de protección o retiro no es
  // licenciable y A1 tiene prioridad; los dos juntos solo en lote mixto (R16).
  // Con A3 tampoco (2026-12-14, decisión del usuario): lo hecho en bienes de
  // uso público es A3, no A4, igual que en conclusionDeterminativa.
  if (req === 'SI' && String(e.licenciaAportada || '').trim().toUpperCase() === 'NO' && !tiene('A4') && !tiene('A1') && !tiene('A3')) {
    add('R14', 'area', 'En Verificación documental: «¿Las obras requieren licencia?» = SI y «¿Se aportó licencia?» = NO, pero en Tipificación no está marcado A4 (sin licencia o caducada).');
  }
  if (req === 'NO' && tiene('A4')) {
    add('R15', 'area', 'En Verificación documental, «¿Las obras requieren licencia?» = NO, y en Tipificación está marcado A4 (sin licencia): una de las dos sobra.');
  }

  // ── Reglas del 2026-11-05 (actas mejor sustentadas) ─────────────
  var descN = desc ? _sinTildesRev(desc) : '';
  var todoN = _sinTildesRev(todo);
  var terminada = String(e.estadoObra || '').trim() === 'Terminada';

  // R23: nombre de la modalidad y verbo rector en el tiempo que toca. Aviso:
  // el ejemplo de cómo escribirlo, no un requisito de la revisión.
  if (desc && !ninguno && !indeterminado && Array.isArray(e.modalidades) && e.modalidades.length && e.estadoObra) {
    var modsR23 = e.modalidades.filter(function(m) { return _R23_NOMBRE_MODALIDAD[m]; });
    if (modsR23.length) {
      var verbosR23 = Object.keys(_R23_FORMAS_VERBO).filter(function(v) {
        return _VERBO_MODALIDADES[v].some(function(m) { return modsR23.indexOf(m) >= 0; });
      });
      var faltanNombres = modsR23.filter(function(m) { return !new RegExp(_R23_NOMBRE_MODALIDAD[m]).test(descN); });
      var forma = terminada ? 'pasado' : 'presente';
      var faltanVerbos = verbosR23.filter(function(v) { return !_R23_FORMAS_VERBO[v][forma].test(descN); });
      if (faltanNombres.length || faltanVerbos.length) {
        var ejVerbo = _R23_FORMAS_VERBO[verbosR23[0]][terminada ? 'pasadoEj' : 'presenteEj'];
        var msg = 'La descripción debe nombrar la intervención como ' +
          _unirConY(modsR23.map(function(m) { return m.toLowerCase(); })) +
          ' y usar el verbo ' + _unirConY(verbosR23) + ' en ' +
          (terminada ? 'pasado («' + ejVerbo + '»)' : 'presente («' + ejVerbo + '»)') +
          ', porque la obra está ' + (terminada ? 'terminada' : 'en proceso') + '.';
        // Terminada y el texto en presente progresivo: se cita lo que dice hoy.
        if (terminada) {
          var rxHoy = new RegExp(verbosR23.map(function(v) { return _R23_FORMAS_VERBO[v].presente.source; }).join('|'));
          var mHoy = rxHoy.exec(descN);
          if (mHoy) {
            var ini = mHoy.index;
            if (descN.slice(Math.max(0, ini - 3), ini) === 'se ') ini -= 3;
            var fraseHoy = descN.length === desc.length ? desc.substr(ini, mHoy.index + mHoy[0].length - ini) : mHoy[0];
            msg += ' Hoy dice «' + fraseHoy.toLowerCase() + '».';
          }
        }
        add('R23', 'descripcion', msg);
      }
    }
  }

  // R24: la descripción describe una ampliación y Verificación documental
  // no la cuenta como tal.
  // Excepciones (2026-11-05): oraciones con negación («no fue desarrollado»)
  // o que hablan de lo aprobado («contemplado en la licencia»); con
  // Modificación, subir muros o alzar la cubierta no es ampliación por sí solo.
  if (desc) {
    var conModif = Array.isArray(e.modalidades) && e.modalidades.indexOf('Modificación') >= 0;
    var rxAmplia = [/(nuevo|otro|adicional) (piso|nivel)/, /area adicional/];
    if (!conModif) rxAmplia.push(/(se )?(subieron|elevaron|levantaron|alzaron) (los )?muros/, /alz\w* (la )?cubierta/);
    var mR24 = null, offR24 = 0;
    descN.split(/[.;\n]+/).some(function(o) {
      var off = descN.indexOf(o, offR24); offR24 = off + o.length;
      if (/\b(no|sin|nunca)\b|contemplad|aprobad|autorizad|licencia aprueba/.test(o)) return false;
      for (var i = 0; i < rxAmplia.length && !mR24; i++) mR24 = rxAmplia[i].exec(o);
      if (!mR24 && /(tercer|cuarto|quinto|segundo) (piso|nivel)/.test(o) && /construy|levant|subi|agreg|ampli/.test(o))
        mR24 = /(tercer|cuarto|quinto|segundo) (piso|nivel)/.exec(o);
      if (mR24) mR24.index += off;
      return !!mR24;
    });
    var sinAmpliacion = Array.isArray(e.modalidades) &&
      e.modalidades.indexOf('Ampliación') < 0 && e.modalidades.indexOf('Obra nueva') < 0;
    if (mR24 && (req === 'NO' || (req === 'SI' && sinAmpliacion))) {
      add('R24', 'descripcion', 'La descripción dice ' + _citaTextoRev(desc, descN, mR24) +
        ', que aumenta área o altura (ampliación), y en Verificación documental ' +
        (req === 'NO' ? '«las obras no requieren licencia»' : '«la modalidad marcada es ' + e.modalidades.join(', ') + '»') + '.');
    }
  }

  // R25: un chip marcado cuyo hecho no aparece en el texto (uno por chip).
  var chipsValR25 = {};
  String(e.infraccion || '').split(' | ').forEach(function(c) {
    var m = /^([ABCD])(\d{1,2}):/.exec(String(c).trim());
    if (m) chipsValR25[m[1] + parseInt(m[2], 10)] = String(c).trim();
  });
  var nombreCortoChip = function(val) { return String(val || '').replace(/^[ABCD]\d{1,2}:\s*/, ''); };
  var usosNoSabidos = String(e.usos || '').split(/\s*[·,]\s*/)
    .map(function(u) { return _sinTildesRev(u).trim(); }).filter(Boolean);
  var usosDesconocidos = !usosNoSabidos.length || usosNoSabidos.every(function(u) { return u === 'se desconoce'; });
  Object.keys(_R25_CHIPS).forEach(function(k) {
    if (!tiene(k) || !todoN.trim()) return;
    var dato = _R25_CHIPS[k];
    var sinHecho = !dato.re.test(todoN);
    // C11/C12 con usos sin dato: el hecho queda sin describir aunque el
    // texto mencione un uso (nadie sabe cuál funciona).
    if ((k === 'C11' || k === 'C12') && usosDesconocidos)
      sinHecho = true;
    if (sinHecho) {
      var pista = dato.pista + ((k === 'C11' || k === 'C12') && usosDesconocidos ? ' (Usos actuales dice «Se desconoce»)' : '');
      add('R25', 'descripcion', 'Está marcado ' + k + ' (' + nombreCortoChip(chipsValR25[k]) + ') y el texto no describe el hecho: ' + pista + '.');
    }
  });

  // R27: sin acceso no hay tipificación de lo que no se vio.
  var rxSinAcceso = /no (fue|se) (posible|pudo) (ingresar|acceder|el ingreso|verificar)|no se (tuvo|permitio) (el )?(acceso|ingreso)|sin acceso al|no permitio establecer/;
  // Excepciones (2026-11-05): no haber entrado a una parte («al tercer
  // nivel») no impide ver el resto; lo visto desde afuera sí se describe; A1,
  // A3 y el literal D se ven desde la calle.
  var mR27 = rxSinAcceso.exec(todoN);
  if (mR27 && !/no permitio establecer/.test(mR27[0])) {
    var trasR27 = todoN.slice(mR27.index + mR27[0].length, mR27.index + mR27[0].length + 40);
    if (!/^\s*(al|a la|a el) (inmueble|predio|vivienda|edificacion|lugar|propiedad|casa|obra)\b/.test(trasR27) &&
        !/^\s*([.,;]|$)/.test(trasR27)) mR27 = null;
  }
  if (mR27 && /desde (el |la )?(exterior|afuera|calle|via|anden|fachada)/.test(todoN)) mR27 = null;
  if (mR27 && (ninguno || tiene('A2') || tiene('A4'))) {
    add('R27', 'descripcion', 'El texto dice ' + _citaTextoRev(todo, todoN, mR27) +
      '. Si no se vio la intervención, marca «No se pudo determinar» y di qué faltó verificar; si se vio desde afuera, describe lo que se vio.');
  }

  // R28: el texto decreta la suspensión y la casilla no.
  var rxSuspende = /se (suspende|suspendio|impone|impuso)[^.]{0,60}suspensi|medida de suspensi|se suspende(n)? (la|las) (obra|intervenci|construcci)/;
  // Seguimiento (visita 2 en adelante): el texto habla de la suspensión de la
  // primera visita y la casilla de esta visita está bien en NO (medido el
  // 2026-11-05: 6 de 7 avisos eran seguimientos). Tampoco cuenta verificar
  // la medida ya impuesta («impuesta», «caso omiso», «sello»).
  var seguimientoR28 = (parseInt(e.nVisita, 10) || 1) > 1;
  var suspendeR28 = !seguimientoR28 && todoN.split(/[.;\n]+/).some(function(o) {
    return rxSuspende.test(o) &&
      !/\b(no|sin|ni)\b[^.]{0,40}(suspend|suspensi)|amerit|anterior|previa|se habia|encontraba(n)? suspendid|impuesta|caso omiso|incumpli|sello|vigente/.test(o);
  });
  if (suspendeR28 && String(e.suspension || '').trim().toUpperCase() !== 'SI') {
    add('R28', 'area', 'El texto dice que se suspende la obra y en Tipificación y medidas «¿Se decreta suspensión?» no es SI.');
  }

  // R29: «No se pudo medir» y el texto trae una medida.
  // Solo m²: alturas, retiros y centímetros no son área (2026-11-05).
  var rxMedida = /\d+([.,]\d+)?\s*(m2|m²|mts2|metros cuadrados)/;
  var mR29 = rxMedida.exec(todoN);
  if (e.areaNoMedible && mR29) {
    add('R29', 'area', 'El área en contravención dice «No se pudo medir» y el texto menciona ' +
      _citaTextoRev(todo, todoN, mR29) + '. Si esa medida es del área en contravención, ponla; si no, di qué no se pudo medir.');
  }

  return senales;
}

// ── Licencia: catálogo común visita ↔ informe F-GGO-43 ──────────
// La visita los guarda como un solo texto en la columna AL
// («TIPO Y MODALIDAD LICENCIA»): "Trámite 1, Trámite 2 — Modalidad 1".
// Antes era un select de una sola opción y lo que no casaba con las
// listas del informe se perdía en silencio en su prefill.
var LICENCIA_TRAMITES = [
  'Licencia de construcción',
  'Reconocimiento',
  'Modificación de licencia',
  'Licencia de urbanización',
  'Licencia de parcelación',
  'Licencia de subdivisión',
  'Licencia de intervención y ocupación del espacio público',
];
var LICENCIA_MODALIDADES = [
  'Obra nueva',
  'Ampliación',
  'Adecuación',
  'Modificación',
  'Restauración',
  'Reforzamiento estructural',
  'Demolición total',
  'Demolición parcial',
  'Cerramiento',
];
// La licencia de intervención y ocupación del espacio público (Decreto 1077
// de 2015, art. 2.2.6.1.1.12) no es modalidad de la de construcción: es otra
// licencia. Va solo en «Modalidad que exige» de «¿Las obras requieren
// licencia?» (2026-12-14, decisión del usuario); la licencia aportada la
// registra como trámite.
var MODALIDAD_ESPACIO_PUBLICO = 'Intervención del espacio público';
var MODALIDADES_EXIGIBLES = LICENCIA_MODALIDADES.concat([MODALIDAD_ESPACIO_PUBLICO]);

// Normaliza sin tildes ni mayúsculas para comparar contra el catálogo.
function _normCatalogoLic(s) {
  return (s || '').toString().toLowerCase()
    .replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i')
    .replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u')
    .replace(/\s+/g, ' ').trim();
}

// Texto de la columna AL → { tramites, modalidades, otros }. Lee también
// los valores viejos del select de una sola opción. Lo que no casa con el
// catálogo (p. ej. el viejo «Demolición» sin total/parcial) va a `otros`
// sin adivinar, para no perder datos al volver a guardar.
function parsearTipoModalidad(texto) {
  var out = { tramites: [], modalidades: [], otros: [] };
  var t = (texto || '').toString().trim();
  if (!t) return out;
  var tramNorm = {}, modNorm = {};
  LICENCIA_TRAMITES.forEach(function (o) { tramNorm[_normCatalogoLic(o)] = o; });
  LICENCIA_MODALIDADES.forEach(function (o) { modNorm[_normCatalogoLic(o)] = o; });
  t.split(/\s*—\s*|\s+-\s+/).forEach(function (lado) {
    lado.split(/\s*,\s*/).forEach(function (tok) {
      var n = _normCatalogoLic(tok);
      if (!n) return;
      var valor = tramNorm[n] || modNorm[n] || tok.trim();
      var grupo = tramNorm[n] ? out.tramites : (modNorm[n] ? out.modalidades : out.otros);
      // Sin duplicados: el mismo token no se apila dos veces.
      if (grupo.indexOf(valor) < 0) grupo.push(valor);
    });
  });
  return out;
}

// { tramites, modalidades, otros } → texto de la columna AL. Los `otros`
// van al final de las modalidades para no perder datos. Sin modalidades
// (ni otros) no va el «—».
function formatearTipoModalidad(o) {
  o = o || {};
  var mods = (o.modalidades || []).concat(o.otros || []);
  var partes = [];
  if ((o.tramites || []).length) partes.push(o.tramites.join(', '));
  if (mods.length) partes.push(mods.join(', '));
  return partes.join(' — ');
}

// ── ¿Las obras requieren licencia? (2026-10-15, decisión del usuario) ──
// Reemplaza en pantalla a «¿Reparación locativa?»: la reparación locativa es
// uno de los motivos del NO. Se guarda en REQUIERE_LICENCIA (SI | NO | NO SE
// PUDO DETERMINAR) y REQUIERE_LICENCIA_DETALLE (modalidades exigibles, motivos
// del NO separados por « | », o por qué no se pudo determinar). La columna AA
// (REPARACION LOCATIVA) se sigue llenando derivada: la leen el acta y R04/R05.
var REQUIERE_INDETERMINADO = 'NO SE PUDO DETERMINAR';
var MOTIVOS_NO_REQUIERE = [
  'Reparación locativa',
  'Mantenimiento o cambio de acabados',
  'Obra amparada por licencia o reconocimiento anterior',
  'Otro',
];

function _respuestaRequiere(v) {
  var n = _normCatalogoLic(v);
  if (n === 'si') return 'SI';
  if (n === 'no') return 'NO';
  if (n === _normCatalogoLic(REQUIERE_INDETERMINADO)) return REQUIERE_INDETERMINADO;
  return '';
}

// { respuesta, modalidades, motivos, otro, motivoIndeterminado } → columnas.
function formatearRequiereLicencia(o) {
  o = o || {};
  var r = _respuestaRequiere(o.respuesta);
  var detalle = '';
  if (r === 'SI') detalle = (o.modalidades || []).join(', ');
  else if (r === 'NO') {
    detalle = (o.motivos || []).map(function (m) {
      return m === 'Otro' ? 'Otro: ' + String(o.otro || '').trim() : m;
    }).join(' | ');
  } else if (r === REQUIERE_INDETERMINADO) detalle = String(o.motivoIndeterminado || '').trim();
  return { requiere: r, detalle: detalle };
}

// Columnas → objeto de pantalla. Visitas anteriores a la pregunta: con la
// AA vieja en SI se lee como NO por reparación locativa.
function parsearRequiereLicencia(requiere, detalle, repLocativaVieja) {
  var out = { respuesta: _respuestaRequiere(requiere), modalidades: [], motivos: [], otro: '', motivoIndeterminado: '' };
  var t = String(detalle || '').trim();
  if (out.respuesta === 'SI') {
    var modNorm = {};
    MODALIDADES_EXIGIBLES.forEach(function (m) { modNorm[_normCatalogoLic(m)] = m; });
    t.split(/\s*,\s*/).forEach(function (tok) {
      var m = modNorm[_normCatalogoLic(tok)];
      if (m && out.modalidades.indexOf(m) < 0) out.modalidades.push(m);
    });
  } else if (out.respuesta === 'NO') {
    t.split(/\s*\|\s*/).forEach(function (tok) {
      if (!tok) return;
      if (/^otro\s*:/i.test(tok)) {
        if (out.motivos.indexOf('Otro') < 0) out.motivos.push('Otro');
        out.otro = tok.replace(/^otro\s*:\s*/i, '');
        return;
      }
      var m = MOTIVOS_NO_REQUIERE.filter(function (x) { return _normCatalogoLic(x) === _normCatalogoLic(tok); })[0];
      if (m && out.motivos.indexOf(m) < 0) out.motivos.push(m);
    });
  } else if (out.respuesta === REQUIERE_INDETERMINADO) {
    out.motivoIndeterminado = t;
  } else if (_normCatalogoLic(repLocativaVieja) === 'si') {
    out.respuesta = 'NO';
    out.motivos = ['Reparación locativa'];
  }
  return out;
}

// Valor de la columna AA a partir de la respuesta.
function repLocativaDesdeRequiere(o) {
  if (!o || !o.respuesta) return '';
  return (o.respuesta === 'NO' && (o.motivos || []).indexOf('Reparación locativa') >= 0) ? 'SI' : 'NO';
}

// Campo del formulario donde se corrige cada contradicción de reglasBloqueoActa; las demás, en la tipificación.
// R10: con la obra terminada la suspensión no se ve, así que se corrige en el estado de la obra.
var CAMPO_DE_REGLA = { R03: 'area', R10: 'estadoObra' };
function campoDeRegla(id) { return CAMPO_DE_REGLA[id] || 'infraccion'; }

// «Siguiente pendiente»: `lugares` son las posiciones en la página de los campos que faltan y `ultimo` la del
// último al que se fue (-1 si ninguno). Devuelve el que sigue hacia abajo; al terminar, vuelve al primero.
function siguientePendiente(lugares, ultimo) {
  var l = lugares.filter(function (x) { return x >= 0; }).sort(function (a, b) { return a - b; });
  if (!l.length) return -1;
  var sigue = l.filter(function (x) { return x > ultimo; });
  return sigue.length ? sigue[0] : l[0];
}

// Lugar del último campo al que se fue, en la página de ahora (`claves`). `recorridos`: los que había hasta ese,
// en orden. Si ya no está (p. ej. se marcó «No se atiende»), cuenta el anterior que siga en pantalla.
function lugarUltimoPendiente(claves, recorridos) {
  for (var i = recorridos.length - 1; i >= 0; i--) {
    var k = claves.indexOf(recorridos[i]);
    if (k >= 0) return k;
  }
  return -1;
}

// Faltantes para el acta/informe (nombres como los muestra el formulario).
function faltantesRequiereLicencia(o) {
  o = o || {};
  if (!o.respuesta) return ['¿Las obras requieren licencia?'];
  if (o.respuesta === 'SI' && !(o.modalidades || []).length) return ['Modalidad que exige la licencia'];
  if (o.respuesta === 'NO') {
    if (!(o.motivos || []).length) return ['Por qué no requieren licencia'];
    if (o.motivos.indexOf('Otro') >= 0 && !String(o.otro || '').trim()) return ['Motivo «Otro» de por qué no requieren licencia'];
  }
  if (o.respuesta === REQUIERE_INDETERMINADO && !String(o.motivoIndeterminado || '').trim()) {
    return ['Por qué no se pudo determinar si requieren licencia'];
  }
  return [];
}

// ── Vigencia de la licencia (2026-11-05) ──────────────────────
// Plazos del Decreto 1077 de 2015, art. 2.2.6.1.2.4.1; desde el
// 20/12/2021 según el Decreto 1783 de 2021 (cotejados contra la norma en
// AGENTE EXPERTO URBANISTICO/backend/seccu/modelo.py).
// `o`: { fecha, tipo, obs, fechaVisita } →
// { estado: 'VIGENTE'|'PRORROGA'|'VENCIDA'|'SIN_DATO', meses, vence,
//   venceProrroga } con las fechas en DD/MM/YYYY ('' si no se pueden
// calcular). La PRORROGA es la vigente solo si se prorrogó: la app no
// sabe si hubo prórroga excepcional, por eso ninguna regla bloquea con
// este dato.
function _agregarMeses(f, meses) {
  // Mismo día del mes de destino; si no lo tiene, último día (31/01 + 1 → 28/02).
  var d = new Date(f.getFullYear(), f.getMonth() + meses, 1);
  var ultimo = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(f.getDate(), ultimo));
  return d;
}

function vigenciaLicencia(o) {
  o = o || {};
  var sinDato = { estado: 'SIN_DATO', meses: 0, vence: '', venceProrroga: '' };
  var fecha = parsearFecha(o.fecha);
  // R1: el inspector ya constató la caducidad; manda sobre el cómputo.
  var obsN = _sinTildesRev(o.obs);
  var porObs = /caducad|vencid/.test(obsN) && !/\b(no|sin)\b[^.]{0,25}(caducad|vencid)|sin vencer/.test(obsN);
  // Revalidada: el plazo cambia y la app no lo sabe. Prorrogada: vale hasta
  // el fin de la prórroga (2026-11-05).
  if (!porObs && /revalid/.test(obsN)) return sinDato;
  var prorrogada = !porObs && /prorrog/.test(obsN);
  if (!porObs) {
    // R2: sin fecha no hay cómputo; el reconocimiento no tiene plazo de ejecución.
    var tm = parsearTipoModalidad(o.tipo);
    if (!fecha || (tm.tramites.length === 1 && tm.tramites[0] === 'Reconocimiento')) return sinDato;
  }
  if (!fecha) return { estado: 'VENCIDA', meses: 0, vence: '', venceProrroga: '' };
  // R3: término por trámite según la fecha de la licencia (antes / desde
  // el 20/12/2021). Varios trámites: el mayor de los términos.
  var despues1783 = fecha >= new Date(2021, 11, 20);
  var tm = parsearTipoModalidad(o.tipo);
  var obraNueva = tm.modalidades.indexOf('Obra nueva') >= 0;
  var terminos = [];
  tm.tramites.forEach(function(t) {
    if (t === 'Licencia de subdivisión') terminos.push({ meses: despues1783 ? 12 : 6, prorroga: 0 });
    else if (t === 'Licencia de urbanización' || t === 'Licencia de parcelación')
      terminos.push({ meses: despues1783 ? 36 : 24, prorroga: 12 });
    else if (t !== 'Reconocimiento')
      terminos.push({ meses: (obraNueva && despues1783) ? 36 : 24, prorroga: 12 });
  });
  // Sin trámite (o solo reconocimiento): la regla de construcción.
  if (!terminos.length) terminos.push({ meses: (obraNueva && despues1783) ? 36 : 24, prorroga: 12 });
  terminos.sort(function(a, b) { return b.meses - a.meses; });
  var termino = terminos[0];
  var vence = _agregarMeses(fecha, termino.meses);
  var venceProrroga = termino.prorroga ? _agregarMeses(vence, termino.prorroga) : null;
  var fv = parsearFecha(o.fechaVisita) || new Date();
  var estado = porObs ? 'VENCIDA'
    : fv <= vence ? 'VIGENTE'
    : venceProrroga && fv <= venceProrroga ? (prorrogada ? 'VIGENTE' : 'PRORROGA')
    : 'VENCIDA';
  return { estado: estado, meses: termino.meses,
           vence: _padFecha(vence.getDate(), vence.getMonth() + 1, vence.getFullYear()),
           venceProrroga: venceProrroga ? _padFecha(venceProrroga.getDate(), venceProrroga.getMonth() + 1, venceProrroga.getFullYear()) : '' };
}

// ── Conclusión que abre la casilla A38 del acta (2026-11-05) ──
// El párrafo determinativo se arma con lo diligenciado, sin IA: actuación,
// licencia, verbo rector y vía de regularización (decisión del usuario
// 2026-11-05; docs/PROPUESTA_2026-11-05_actas-informes-sustentacion.md § 6.1,
// 6.1-b y 6.3). '' si no hay chips. Pruebas: tests/actas-sustento.test.js.
var _MOD_NOMBRE_ART = {
  'Obra nueva': 'una obra nueva',
  'Ampliación': 'una ampliación',
  'Cerramiento': 'un cerramiento',
  'Modificación': 'una modificación',
  'Adecuación': 'una adecuación',
  'Restauración': 'una restauración',
  'Reforzamiento estructural': 'un reforzamiento estructural',
  'Demolición total': 'una demolición total',
  'Demolición parcial': 'una demolición parcial',
  'Intervención del espacio público': 'una intervención del espacio público',
};
// «…de la edificación existente» salvo cuando la modalidad la reemplaza.
var _MOD_SIN_SUFIJO = ['Obra nueva', 'Cerramiento', 'Demolición total', MODALIDAD_ESPACIO_PUBLICO];
// Verbo rector por modalidad (tabla del § 6.3): orden construir → intervenir → demoler.
var _VERBO_MODALIDADES = {
  construir: ['Obra nueva', 'Ampliación', 'Cerramiento'],
  intervenir: ['Modificación', 'Adecuación', 'Restauración', 'Reforzamiento estructural', MODALIDAD_ESPACIO_PUBLICO],
  demoler: ['Demolición total', 'Demolición parcial'],
};

// «construir e intervenir»: «e» antes de palabra que empieza por «i».
function _unirConY(lista) {
  if (lista.length <= 1) return lista.join('');
  var ultima = lista[lista.length - 1];
  var conj = /^[ií]/.test(ultima) ? 'e' : 'y';
  return lista.slice(0, -1).join(', ') + ' ' + conj + ' ' + ultima;
}

function conclusionDeterminativa(o) {
  o = o || {};
  var chips = String(o.infraccion || '').split(' | ')
    .map(function(s) { return s.trim(); }).filter(Boolean);
  if (!chips.length) return '';
  var si = function(v) { return String(v || '').trim().toUpperCase() === 'SI'; };
  var num = function(v) { var m = String(v || '').replace(',', '.').match(/\d+(\.\d+)?/); return m ? parseFloat(m[0]) : NaN; };
  var nombreChip = function(val) { var s = String(val || '').replace(/^[ABCD]\d{1,2}:\s*/, ''); return s.charAt(0).toLowerCase() + s.slice(1); };
  var cod = {};
  chips.forEach(function(c) {
    var m = /^([ABCD])(\d{1,2}):/.exec(c);
    if (m) cod[m[1] + parseInt(m[2], 10)] = c;
  });
  var codigos = Object.keys(cod).sort();
  var req = String(o.requiere || '').trim().toUpperCase();
  var mods = (Array.isArray(o.modalidades) ? o.modalidades : [])
    .filter(function(m) { return _MOD_NOMBRE_ART[m]; });
  // En orden del catálogo, para que salga siempre igual.
  mods = MODALIDADES_EXIGIBLES.filter(function(m) { return mods.indexOf(m) >= 0; });
  var nombres = mods.map(function(m) { return _MOD_NOMBRE_ART[m]; });
  if (mods.length && !mods.some(function(m) { return _MOD_SIN_SUFIJO.indexOf(m) >= 0; }))
    nombres = [_unirConY(nombres) + ' de la edificación existente'];
  else nombres = [_unirConY(nombres)];
  var nombresTxt = nombres[0];
  // Licencia que exigen: la de construcción por sus modalidades y, aparte, la
  // de intervención y ocupación del espacio público (art. 2.2.6.1.1.12).
  var modsCons = mods.filter(function(m) { return m !== MODALIDAD_ESPACIO_PUBLICO; });
  var conEP = mods.length > modsCons.length;
  var esa = modsCons.length === 1 ? 'esa modalidad' : 'esas modalidades';
  var LIC_CONS_ART = ' (Decreto 1077 de 2015, art. 2.2.6.1.1.7)';
  var LIC_EP = 'licencia de intervención y ocupación del espacio público (Decreto 1077 de 2015, art. 2.2.6.1.1.12)';
  var licExige = (modsCons.length ? 'licencia de construcción en ' + esa + LIC_CONS_ART : '') +
    (conEP ? (modsCons.length ? ' y ' : '') + LIC_EP : '');
  var licExigeCorta = (modsCons.length ? 'licencia de construcción' + LIC_CONS_ART : '') +
    (conEP ? (modsCons.length ? ' y ' : '') + LIC_EP : '');
  var requiereConc = mods.length === 1 ? 'requiere' : 'requieren';
  var verbos = Object.keys(_VERBO_MODALIDADES).filter(function(v) {
    return _VERBO_MODALIDADES[v].some(function(m) { return mods.indexOf(m) >= 0; });
  });
  var vig = vigenciaLicencia({ fecha: o.fechaLicencia, tipo: o.tipoLicencia, obs: o.obsLicencia, fechaVisita: o.fechaVisita });
  var fLic = parsearFecha(o.fechaLicencia);
  var fechaLicTxt = fLic ? _padFecha(fLic.getDate(), fLic.getMonth() + 1, fLic.getFullYear()) : '';
  // «la licencia C1L-369-2026 del 29/05/2026», sin lo que falte.
  var licTxt = '';
  if (String(o.licenciaN || '').trim() || fechaLicTxt)
    licTxt = 'la licencia' + (String(o.licenciaN || '').trim() ? ' ' + String(o.licenciaN).trim() : '') +
             (fechaLicTxt ? ' del ' + fechaLicTxt : '');
  if (!licTxt) licTxt = 'la licencia aportada';
  var cierre = 'No se configura comportamiento contrario a la integridad urbanística del artículo 135 de la Ley 1801 de 2016.';

  // § 3.d: «No se pudo determinar».
  if (chips.indexOf(CONTRAVENCION_INDETERMINADA) >= 0)
    return 'Por lo anterior, no se califica comportamiento contrario a la integridad urbanística del artículo 135 de la Ley 1801 de 2016.';

  // § 3.c: «No se evidencia infracción».
  if (chips.indexOf('No se evidencia infracción') >= 0) {
    var previa = '';
    var motivos = Array.isArray(o.motivosNo) ? o.motivosNo : [];
    if (req === 'NO' && motivos.indexOf('Reparación locativa') >= 0)
      previa = 'Las obras observadas corresponden a reparaciones locativas, que no requieren licencia (Decreto 1077 de 2015, art. 2.2.6.1.1.10). ';
    else if (motivos.indexOf('Mantenimiento o cambio de acabados') >= 0)
      previa = 'Las obras observadas corresponden a mantenimiento o cambio de acabados, que no requieren licencia (Decreto 1077 de 2015, art. 2.2.6.1.1.10). ';
    else if (motivos.indexOf('Otro') >= 0)
      previa = 'Las obras observadas no requieren licencia (' + String(o.otroNo || '').trim() + '). ';
    else if (si(o.licenciaAportada) &&
             (req === 'SI' || motivos.indexOf('Obra amparada por licencia o reconocimiento anterior') >= 0)) {
      var pa = num(o.alturaPisos), pl = num(o.pisos), da = num(o.destActuales), dl = num(o.destinaciones);
      var coincide = [pa, pl, da, dl].every(function(n) { return !isNaN(n); }) && pa <= pl && da <= dl;
      previa = 'Las obras observadas corresponden a ' + (mods.length ? nombresTxt : 'obras') +
        ', amparadas por ' + licTxt +
        (vig.estado === 'VIGENTE' ? ', vigente a la fecha de la visita' : '') +
        (coincide ? ', y lo construido coincide con los pisos y destinaciones aprobados' : '') + '. ';
    }
    return previa + cierre;
  }

  if (!codigos.length) return '';
  var chipsA = ['A1', 'A2', 'A3', 'A4'].filter(function(k) { return cod[k]; });
  var otros = codigos.filter(function(c) { return c.charAt(0) !== 'A'; });

  // § 3.b: solo literales B, C o D.
  if (!chipsA.length) {
    var citasBCD = otros.map(function(c) {
      return 'en el literal ' + c.charAt(0) + ', numeral ' + c.slice(1) + ' («' + nombreChip(cod[c]) + '»)';
    });
    return otros.length === 1
      ? 'En lo observado se configura el comportamiento previsto ' + citasBCD[0] + ', del artículo 135 de la Ley 1801 de 2016.'
      : 'En lo observado se configuran los comportamientos previstos ' + citasBCD.join(' y en ') + ', del artículo 135 de la Ley 1801 de 2016.';
  }

  // § 3.a: con literal A.
  var oraciones = [];
  var a13 = chipsA.indexOf('A1') >= 0 || chipsA.indexOf('A3') >= 0;
  var a24 = chipsA.indexOf('A2') >= 0 || chipsA.indexOf('A4') >= 0;
  // Lugar del A1: la categoría del suelo de protección que da el POT en el
  // punto (ZIM-4, ZPAP-3…), nunca el polígono de uso del suelo, que es otra
  // capa (2026-11-09). La amenaza acompaña, no sustenta sola el A1.
  var catProt = String(o.sueloProtCategoria || '').trim();
  var enAmenaza = '';
  if (si(o.amenaza)) {
    var catAm = String(o.amenazaCategoria || '').trim().toLowerCase();
    var tipoAm = String(o.amenazaTipo || '').trim().toLowerCase();
    enAmenaza = ' y en zona de amenaza' + (catAm ? ' ' + catAm : '') + (tipoAm ? ' por ' + tipoAm : '');
  }
  var lugarA1 = si(o.sueloProt) ? 'en suelo de protección' + (catProt ? ' (' + catProt + ')' : '') + enAmenaza
    : si(o.quebrada) ? 'en el retiro de una fuente hídrica' + enAmenaza : '';
  // Solo A1/A3 y sin licencia aportada (2026-11-12, decisión del usuario):
  // «requiere licencia… y no se aportó» hacía creer que la falta era no
  // traerla (y que faltaba marcar A4). La oración 1 dice que la modalidad
  // exige licencia pero aquí no se puede otorgar, y por qué.
  var noLicenciable = a13 && !a24 && req === 'SI' && mods.length > 0 && !si(o.licenciaAportada);
  // Oración 1: la actuación y la licencia (solo si requiere con modalidades).
  if (noLicenciable) {
    var lugares = [];
    if (cod.A1) lugares.push(lugarA1 || 'en un área protegida');
    if (cod.A3) lugares.push('sobre bienes de uso público');
    oraciones.push('Las obras corresponden a ' + nombresTxt + ', ' +
      (mods.length === 1 ? 'modalidad que exige' : 'modalidades que exigen') +
      ' ' + licExigeCorta + ', pero no pueden licenciarse ni reconocerse por haberse ejecutado ' +
      lugares.join(' y ') + '.');
  } else if (req === 'SI' && mods.length) {
    var s1 = 'Las obras corresponden a ' + nombresTxt + ', que ' + requiereConc +
      ' ' + licExige;
    if (!si(o.licenciaAportada)) s1 += ', y no se aportó licencia.';
    else if (vig.estado === 'VENCIDA')
      s1 += licTxt === 'la licencia aportada'
        ? ', y la licencia aportada en la visita se encontraba vencida a la fecha de la visita.'
        : ', y ' + licTxt + ', aportada en la visita, se encontraba vencida a la fecha de la visita.';
    else if (cod.A2) {
      var pa2 = num(o.alturaPisos), pl2 = num(o.pisos), da2 = num(o.destActuales), dl2 = num(o.destinaciones);
      var difP = !isNaN(pa2) && !isNaN(pl2) && pa2 !== pl2;
      var difD = !isNaN(da2) && !isNaN(dl2) && da2 !== dl2;
      if (difP && difD)
        s1 += ', y ' + licTxt + ' aprueba ' + pl2 + ' pisos y ' + dl2 + ' destinaciones, mientras en sitio se encontraron ' + pa2 + ' y ' + da2 + '.';
      else if (difP)
        s1 += ', y ' + licTxt + ' aprueba ' + pl2 + ' pisos, mientras en sitio se encontraron ' + pa2 + '.';
      else if (difD)
        s1 += ', y ' + licTxt + ' aprueba ' + dl2 + ' destinaciones, mientras en sitio se encontraron ' + da2 + '.';
      else
        s1 += ', y lo ejecutado no corresponde a lo aprobado en ' + licTxt + '.';
    } else s1 += licTxt === 'la licencia aportada' ? ', y se aportó licencia.' : ', y se aportó ' + licTxt + '.';
    oraciones.push(s1);
  }

  // Oración 2: el comportamiento del literal A (+ B/C/D si los hay).
  var s2 = '';
  var verbo0 = verbos.length ? verbos[0] : 'construir';
  // El lugar va aquí solo si la oración 1 no lo dijo ya.
  if (chipsA.length === 1 && chipsA[0] === 'A1' && lugarA1 && !noLicenciable)
    s2 = 'Por ' + verbo0 + 'se ' + lugarA1 + ', ';
  var frasesA = {
    A1: 'en áreas protegidas',
    A2: 'con desconocimiento de lo preceptuado en la licencia',
    A3: 'en bienes de uso público y terrenos afectados al espacio público',
    A4: (si(o.licenciaAportada) && vig.estado === 'VENCIDA') ? 'con la licencia caducada' : 'sin licencia',
  };
  var variosA = chipsA.length > 1;
  var cuerpo = variosA
    ? 'constituyen los comportamientos de ' + chipsA.map(function(k) { return verbo0 + ' ' + frasesA[k]; }).join(' y de ')
    : 'constituyen el comportamiento de ' + verbo0 + ' ' + frasesA[chipsA[0]];
  cuerpo += ', previsto' + (variosA ? 's' : '') + ' en el artículo 135, literal A, ' + (variosA ? 'numerales' : 'numeral') +
    ' ' + chipsA.map(function(k) { return k.slice(1); }).join(' y ') + ', de la Ley 1801 de 2016';
  s2 += s2 ? cuerpo : 'C' + cuerpo.slice(1);
  if (otros.length) {
    var citasOtros = otros.map(function(c) {
      return 'en el literal ' + c.charAt(0) + ', numeral ' + c.slice(1) + ' («' + nombreChip(cod[c]) + '»)';
    });
    s2 += otros.length === 1 ? ', y el previsto ' + citasOtros[0] : ', y los previstos ' + citasOtros.join(' y en ');
  }
  if (noLicenciable) {
    oraciones.push(s2 + '.');
  } else if (a13 && !a24) {
    oraciones.push(s2 + ', y no pueden legalizarse mediante licencia ni reconocimiento.');
  } else {
    oraciones.push(s2 + '.');
    if (a13) {
      var sitios = [];
      if (chipsA.indexOf('A1') >= 0) sitios.push('suelo de protección');
      if (chipsA.indexOf('A3') >= 0) sitios.push('bienes de uso público');
      oraciones.push('Lo ejecutado en ' + sitios.join(' y en ') + ' no puede legalizarse mediante licencia ni reconocimiento.');
    }
  }

  // Oración 3: la vía de regularización (solo A2/A4 con requiere y modalidades).
  if (a24 && req === 'SI' && mods.length) {
    var via, terminada = String(o.estadoObra || '').trim() === 'Terminada';
    // El reconocimiento es de la edificación: no alcanza a la intervención del espacio público.
    var viaCons = modsCons.length ? 'licencia de construcción en ' + esa : '';
    var viaEP = conEP ? 'licencia de intervención y ocupación del espacio público' : '';
    if (cod.A4 || (cod.A2 && vig.estado === 'VENCIDA'))
      via = terminada
        ? 'Para legalizarlas se requiere ' +
          (viaCons ? viaCons + ' o, si procede, el reconocimiento de la edificación' + (viaEP ? ', y ' + viaEP : '') : viaEP) + '.'
        : 'Para continuarlas se requiere ' + [viaCons, viaEP].filter(Boolean).join(' y ') + '.';
    else
      via = 'Para legalizarlas se requiere la modificación de la licencia aportada.';
    if (a13) via = via.replace(/^Para (continuarlas|legalizarlas) se requiere/, 'Para el resto, se requiere');
    oraciones.push(via);
  }
  return oraciones.join(' ');
}

// ── Párrafo armado editado por el inspector (2026-11-11) ──────
// Decisión del usuario: el párrafo de conclusionDeterminativa se puede
// editar. Al tocar «Editar» pasa a la casilla del inspector, encima de lo que
// ya tenía (un salto de línea, como en A38), y la columna CONCLUSION_BASE
// guarda el párrafo del que partió: desde ahí la app no lo antepone. El
// «párrafo armado» dentro del texto es su primer párrafo (hasta el primer
// salto de línea). Pruebas: tests/conclusion-editable.test.js.
function _normParrafoConclusion(s) {
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
}
// El texto de la casilla al empezar a editar.
function textoConParrafoArmado(armado, propio) {
  return [armado, propio].map(function(s) { return String(s || '').trim(); })
    .filter(Boolean).join('\n');
}
// Lo que queda de la casilla sin su primer párrafo («Volver al armado»).
function quitarParrafoArmado(texto) {
  var t = String(texto || '').replace(/^\s+/, '');
  var i = t.indexOf('\n');
  return i < 0 ? '' : t.slice(i + 1).trim();
}
// La casilla con el primer párrafo cambiado por `nuevo` («Usar el nuevo»).
function cambiarParrafoArmado(texto, nuevo) {
  return textoConParrafoArmado(nuevo, quitarParrafoArmado(texto));
}
// Corrección de escritura del párrafo armado que el inspector editó
// (2026-11-12): «Revisar» no lo mandaba a la IA y sus errores llegaban al
// acta. Se pide con el perfil 'ortografiaActa' y aquí se decide si sirve:
// '' si la respuesta no cambia nada, cambia más que un retoque, parte el
// párrafo, pierde una cifra o una norma, o deja de nombrar un comportamiento
// que el original sí nombraba (también protege de un backend sin el perfil,
// que reescribiría el párrafo entero). Pruebas: tests/conclusion-editable.test.js.
function correccionParrafoConclusion(original, corregido, infraccion) {
  var o = String(original == null ? '' : original).trim();
  var c = String(corregido == null ? '' : corregido).trim().replace(/^[«"“]+|[»"”]+$/g, '').trim();
  if (!o || !c || c.indexOf('\n') >= 0) return '';
  if (_normParrafoConclusion(o) === _normParrafoConclusion(c)) return '';
  if (!cambioMenorRevision(o, c)) return '';
  var cifras = function (t) { return (t.match(/\d+([.,]\d+)*/g) || []).join(' '); };
  if (cifras(o) !== cifras(c)) return '';
  var faltan = comportamientosSinNombrar(c, infraccion);
  var faltaban = comportamientosSinNombrar(o, infraccion);
  if (faltan.some(function (k) { return faltaban.indexOf(k) < 0; })) return '';
  return c;
}

// ¿Con lo diligenciado, el párrafo armado ya no es aquel del que partió la
// edición? Sin edición o sin párrafo armado, no hay nada que avisar.
function parrafoArmadoCambio(base, armado) {
  var b = _normParrafoConclusion(base), a = _normParrafoConclusion(armado);
  return !!(b && a && b !== a);
}
// Comportamientos marcados que el texto editado ya no nombra: cada uno debe
// seguir citado con el artículo 135, su literal y su numeral, como lo deja el
// párrafo armado («artículo 135, literal A, numerales 1 y 4»; «en el literal
// C, numeral 12»). Devuelve los códigos que faltan (['A4'], …).
function comportamientosSinNombrar(texto, infraccion) {
  var codigos = [];
  String(infraccion || '').split(' | ').forEach(function(c) {
    var m = /^([ABCD])(\d{1,2}):/.exec(c.trim());
    if (m && codigos.indexOf(m[1] + parseInt(m[2], 10)) < 0) codigos.push(m[1] + parseInt(m[2], 10));
  });
  if (!codigos.length) return [];
  var n = _sinTildesRev(texto).replace(/\s+/g, ' ');
  var tiene135 = /\b135\b/.test(n);
  return codigos.filter(function(k) {
    if (!tiene135) return true;
    var L = k.charAt(0).toLowerCase(), N = k.slice(1);
    var lit = new RegExp('\\bliteral(es)?\\s+([a-d]\\s*(,|y|e)\\s*)*' + L + '\\b').test(n);
    var num = new RegExp('\\bnumeral(es)?\\s+(\\d+\\s*(,|y|e)\\s*)*' + N + '\\b').test(n);
    return !(lit && num);
  });
}

// Lo que «Revisar» manda a la IA con la descripción (2026-11-05): la
// modalidad exigible, su verbo rector y el tiempo según el estado de la obra.
// La IA cambia solo la oración que describe la obra (prompt-actuacion.txt,
// «La intervención y su nombre»). '' si no hay modalidades, si no hay
// comportamiento o si no se pudo determinar (R23 tampoco aplica ahí).
function pistaIntervencion(o) {
  o = o || {};
  var chips = String(o.infraccion || '');
  if (!chips.trim() || chips.indexOf('No se evidencia infracción') >= 0 ||
      chips.indexOf(CONTRAVENCION_INDETERMINADA) >= 0) return '';
  var mods = MODALIDADES_EXIGIBLES.filter(function(m) {
    return Array.isArray(o.modalidades) && o.modalidades.indexOf(m) >= 0 && _MOD_NOMBRE_ART[m];
  });
  if (!mods.length || !o.estadoObra) return '';
  var nombres = _unirConY(mods.map(function(m) { return _MOD_NOMBRE_ART[m]; }));
  if (!mods.some(function(m) { return _MOD_SIN_SUFIJO.indexOf(m) >= 0; })) nombres += ' de la edificación existente';
  var verbos = Object.keys(_VERBO_MODALIDADES).filter(function(v) {
    return _VERBO_MODALIDADES[v].some(function(m) { return mods.indexOf(m) >= 0; });
  });
  var term = String(o.estadoObra).trim() === 'Terminada';
  // Solo el espacio público entre las de intervenir: no hay edificación que intervenir.
  var soloEP = mods.indexOf(MODALIDAD_ESPACIO_PUBLICO) >= 0 &&
    !_VERBO_MODALIDADES.intervenir.some(function(m) { return m !== MODALIDAD_ESPACIO_PUBLICO && mods.indexOf(m) >= 0; });
  var ej = {
    construir: term ? 'se construyó ' + nombres : 'se está construyendo ' + nombres,
    intervenir: soloEP ? (term ? 'se intervino el espacio público' : 'se está interviniendo el espacio público')
      : term ? 'se intervino la edificación existente mediante ' + nombres.replace(/ de la edificación existente$/, '')
                     : 'se está interviniendo la edificación existente mediante ' + nombres.replace(/ de la edificación existente$/, ''),
    demoler: term ? 'se demolió la edificación' : 'se está demoliendo la edificación'
  }[verbos[0]];
  return nombres + '; verbo «' + _unirConY(verbos) + '»; la obra está ' + (term ? 'terminada' : 'en proceso') +
    ': «' + ej + '».';
}

// ═══════════════════════════════════════════════════════════════
// Audiencias (TASK 3a) — lógica de la pestaña «Audiencias». Solo
// funciones puras sobre la respuesta de agendaAudiencias; la pantalla
// (audiencias.jsx) pinta. Pruebas: tests/audiencias-pantalla.test.js.
// ═══════════════════════════════════════════════════════════════

// Mayúsculas sin tildes, como _normNombre del backend: 'Juanse Pinzón' ===
// 'JUANSE PINZON'. Compara sustanciador, quien reservó y quién mira.
function normNombreAudiencias(n) {
  return String(n || '').trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// '9:00AM' / '2:00 PM' / '14:00' → minutos desde 00:00 (para ordenar).
function horaAudienciasMin(hora) {
  var m = /^(\d{1,2}):(\d{2})\s*(AM|PM)?/i.exec(String(hora == null ? '' : hora).trim());
  if (!m) return 24 * 60;
  var h = parseInt(m[1], 10);
  if (m[3] && m[3].toUpperCase() === 'PM') h = (h % 12) + 12;
  return h * 60 + parseInt(m[2], 10);
}

// '9:00AM' → '9:00 a. m.', '2:00PM' → '2:00 p. m.' (como la maqueta v4).
function horaBonitaAudiencias(hora) {
  var min = horaAudienciasMin(hora);
  var m = /^(\d{1,2}):(\d{2})/.exec(String(hora == null ? '' : hora).trim());
  if (!m) return String(hora || '').trim();
  var h24 = Math.floor(min / 60);
  var ap = h24 < 12 ? 'a. m.' : 'p. m.';
  var h12 = h24 % 12 || 12;
  return h12 + ':' + m[2] + ' ' + ap;
}

// ── Búsqueda de Audiencias (2026-11-11): un solo buscador para Agenda y Lista ──
// Sin tildes ni mayúsculas, y sin puntos: «43.123.456» encuentra 43123456 y
// «Exp. 2201» encuentra el expediente 2201.
function _normBusquedaAudiencias(s) {
  return String(s == null ? '' : s).toLowerCase().normalize('NFD')
    .replace(/[̀-ͯ]/g, '').replace(/\./g, '').replace(/\s+/g, ' ');
}
// ¿Alguno de `campos` contiene `q`? Sin q, todo coincide.
function coincideTextoAudiencias(campos, q) {
  var t = _normBusquedaAudiencias(q).trim();
  if (!t) return true;
  return (campos || []).some(function (v) { return v != null && v !== '' && _normBusquedaAudiencias(v).indexOf(t) >= 0; });
}
// Direcciones escritas de cualquier forma (2026-12-23): «cl 31 52-36», «Calle 31
// No 52 36» y «31 52-36» encuentran «CL 31 # 52-36 - BARRIO». Se compara por
// tramos enteros desde el primero («1 52» no encuentra «CL 31 # 52»); el último
// puede ir a medio escribir. Un número suelto no es dirección: es expediente.
function _tramosDireccion(s) {
  var t = String(s == null ? '' : s).trim().replace(/^([a-z]+)(\d)/i, '$1 $2');
  return normalizarDireccion(t).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d)([A-Z])/g, '$1 $2').replace(/([A-Z])(\d)/g, '$1 $2')
    .replace(/[^0-9A-Z]+/g, ' ').trim();
}
// ¿Es el radicado que se busca, con o sin guion? (2025007730 = 2025-007730). Solo si lo escrito tiene forma de
// radicado: «77-30» es una placa.
function coincideRadicadoAudiencias(radicado, q) {
  const text = String(q || '').trim();
  return /^(\d{5,}|20\d\d-\d*)$/.test(text) && radicadoContiene(radicado, text);
}
function hearingAddressQuery(q) {
  const parts = _tramosDireccion(q);
  return /^(CL|CR|DG|TV|AV|CQ) \d|^\d+( [A-Z]+)* \d/.test(parts) ? ' ' + parts : '';
}
function coincideDireccionAudiencias(direccion, q) {
  const address = hearingAddressQuery(q);
  return !!(direccion && address && (' ' + _tramosDireccion(direccion)).includes(address));
}
// Solo se interpreta la consulta completa. Un número suelto puede ser carpeta,
// y una placa o un radicado pueden contener fragmentos parecidos a fechas.
function fechaBuscadaAudiencias(q) {
  const text = String(q || '').trim().toLowerCase().replace(/\s+/g, ' ');
  let day, month, year;
  let match = /^(\d{1,2})([/-])(\d{1,2})(?:\2(\d{4}))?$/.exec(text);
  if (match) {
    [, day, , month, year] = match;
  } else if ((match = /^(\d{1,2})\/(\d{4})$/.exec(text))) {
    [, month, year] = match;
  } else {
    match = /^(?:(\d{1,2}) (?:de )?)?([a-z]+)\.?(?: (?:de )?(\d{4}))?$/.exec(text);
    if (!match || (!match[1] && !match[3])) return null;
    [, day, , year] = match;
    month = _MESES_ES.findIndex(name => name === match[2] || name.slice(0, 3) === match[2]) + 1;
  }
  if (+month < 1 || +month > 12 || (year && +year < 1000)) return null;
  // Sin año, el 29 de febrero también es posible.
  if (day && (+day < 1 || +day > new Date(+(year || 2000), +month, 0).getDate())) return null;
  const date = { mes: +month };
  if (day) date.dia = +day;
  if (year) date.anio = +year;
  return date;
}

// Lo que se busca en un renglón de la Agenda: del bloque, de una cita anotada
// en la visita o de una inspección al lugar.
function hearingSearchFields(r) {
  var c = r.caso || {}, cupo = r.cupo || {};
  return [r.citado, r.accionado, r.accionante, c.radicado, c.ordenPolicia, c.expediente ? 'exp ' + c.expediente : '',
    cupo.documentoCitado, cupo.atendio, r.direccion, r.barrio || c.barrio, r.nota, r.sustanciador, r.inspector,
    r.fuente === 'inspeccion' || r.tipo === 'inspeccion' ? 'inspeccion al lugar' : ''];
}
function coincideRenglonAudiencias(r, q) {
  return !q || coincideDireccionAudiencias(r.direccion, q) || coincideRadicadoAudiencias((r.caso || {}).radicado, q) || coincideTextoAudiencias(hearingSearchFields(r), q);
}

// Se normaliza una vez por cambio de datos, nunca por tecla. El mismo renglón
// puede coincidir por su fecha y por texto, y se devuelve una sola vez.
function hearingSearchIndex(rows) {
  const index = rows.map(row => ({
    row,
    text: hearingSearchFields(row).map(_normBusquedaAudiencias).join('\n'),
    address: row.direccion ? ' ' + _tramosDireccion(row.direccion) : ''
  }));
  return function (q) {
    const query = _normBusquedaAudiencias(q).trim();
    if (!query) return rows;
    const date = fechaBuscadaAudiencias(q);
    const address = hearingAddressQuery(q);
    return index.filter(item => {
      const d = item.row.fecha;
      return (date && +d.slice(3, 5) === date.mes && (!date.dia || +d.slice(0, 2) === date.dia)
        && (!date.anio || +d.slice(6) === date.anio)) || item.text.includes(query)
        || coincideRadicadoAudiencias((item.row.caso || {}).radicado, q)
        || (address && item.address.includes(address));
    }).map(item => item.row);
  };
}

function hearingCacheKey(user) {
  return encodeURIComponent(user.usuario) + '_' + user.rol + '_' + ['verTodo','cupos','observaciones','inspecciones'].map(k => Number(puede(k,user))).join('');
}

function ownHearings(slots, queue, user) {
  const name = normNombreAudiencias(user.usuario);
  if (!name) return [];
  const confirmed = slots.filter(c => c.estado === 'RESERVADO' && normNombreAudiencias(c.reservadoPor) === name)
    .map(c => ({...c, statusLabel:'Confirmada'}));
  return confirmed.concat(queue.filter(p => normNombreAudiencias(p.owner) === name &&
    !confirmed.some(c => c.idCupo === p.cupo.idCupo)).map(p => ({
      ...p.caso, ...p.cupo, reservadoPor:user.usuario, estado:'RESERVADO', pending:true,
      statusLabel:p.estado === 'fallo' ? 'No se pudo' : 'En cola'
    })));
}

// Lista: lo de hoy en adelante (más próximo primero) y lo pasado (más reciente
// primero, plegado en la pantalla salvo cuando se busca). Antes la Lista
// arrancaba por la cita más vieja del año.
function partirListaAudiencias(rows, hoyTxt) {
  var h = parsearFecha(hoyTxt);
  var proximas = [], pasadas = [];
  (rows || []).forEach(function (c) {
    var d = parsearFecha(c.fecha);
    (h && d && d < h ? pasadas : proximas).push(c);
  });
  // Día más reciente primero; dentro del día, por hora.
  pasadas.sort(function (a, b) {
    return (parsearFecha(b.fecha) - parsearFecha(a.fecha)) || (horaAudienciasMin(a.hora) - horaAudienciasMin(b.hora));
  });
  return { proximas: proximas, pasadas: pasadas };
}

// Filtro de «Lista»: solo citas (RESERVADO), de hoy en adelante salvo
// incluirPasadas, con búsqueda por nombre/radicado/orden/expediente/documento
// y, para el inspector, solo las suyas (deQuien normalizado).
// (2026-11-11) También filtra por sustanciador (`opts.sustanciador`, normalizado
// como los chips: antes los chips se veían en la Lista y no hacían nada) y la
// búsqueda alcanza sustanciador, quien la pidió y dirección (coincideTextoAudiencias).
function filtrarListaAudiencias(cupos, opts) {
  opts = opts || {};
  var hoyT = String(opts.hoy || '');
  return (cupos || []).filter(function (c) {
    if (c.estado !== 'RESERVADO') return false;
    if (!opts.incluirPasadas && hoyT && parsearFecha(c.fecha) && parsearFecha(c.fecha) < parsearFecha(hoyT)) return false;
    if (opts.deQuien && normNombreAudiencias(c.reservadoPor) !== opts.deQuien) return false;
    if (opts.sustanciador && normNombreAudiencias(c.sustanciador) !== opts.sustanciador) return false;
    return coincideDireccionAudiencias(c.direccion, opts.q) || coincideRadicadoAudiencias(c.radicado, opts.q) || coincideTextoAudiencias([c.citado, c.radicado, c.ordenPolicia, c.expediente, c.documentoCitado, c.atendio,
      c.sustanciador, c.reservadoPor, c.direccion], opts.q);
  }).sort(function (a, b) {
    var da = parsearFecha(a.fecha), db = parsearFecha(b.fecha);
    if (da && db && da - db) return da - db;
    return horaAudienciasMin(a.hora) - horaAudienciasMin(b.hora);
  });
}

// ── «Cupos» como lista (2026-11-03) — lógica de la vista del admin ──

// Clave de duplicado: día + minutos de la hora + sustanciador normalizado
// (la misma que _claveCupoAS del backend: '9:00AM' === '9:00 a. m.').
function _claveCupoLista(fechaTxt, minutos, sustN) {
  var d = parsearFecha(fechaTxt);
  if (!d) return String(fechaTxt) + '|' + minutos + '|' + sustN;
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate() + '|' + minutos + '|' + sustN;
}

// Vista previa de «Agregar cupos»: las mismas reglas que _planAgregarCupos
// del backend, calculadas en el cliente para enseñar el resultado antes de
// escribir. `existentes` = cupos de agendaAudiencias; `seleccion` =
// { desde, hasta ('DD/MM/YYYY'), dias: [0-6], horas: ['9:00AM'],
// sustanciadores: [nombre] }; `hoy` = Date. Se omiten fecha pasada, fin de
// semana, festivo, los que ya existen y los repetidos en el propio pedido.
// Devuelve { crear: [{fecha, hora, sustanciador}], omitidos: [{..., motivo}] }
// con lo de `crear` listo para el POST.
function previsualizarCupos(existentes, seleccion, hoy) {
  var out = { crear: [], omitidos: [] };
  var sel = seleccion || {};
  var d1 = parsearFecha(sel.desde), d2 = parsearFecha(sel.hasta);
  if (!d1 || !d2 || d2 < d1) return out;
  var vistos = {};
  (existentes || []).forEach(function (c) {
    if (!c || !c.fecha || !c.hora || !c.sustanciador) return;
    vistos[_claveCupoLista(c.fecha, horaAudienciasMin(c.hora), normNombreAudiencias(c.sustanciador))] = true;
  });
  var ref = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  var dias = sel.dias || [], horas = sel.horas || [], susts = sel.sustanciadores || [];
  for (var f = new Date(d1.getFullYear(), d1.getMonth(), d1.getDate());
       f <= d2; f.setDate(f.getDate() + 1)) {
    var fechaTxt = _padFecha(f.getDate(), f.getMonth() + 1, f.getFullYear());
    var dow = f.getDay();
    for (var i = 0; i < dias.length; i++) {
      if (dias[i] !== dow) continue;
      for (var j = 0; j < horas.length; j++) {
        for (var k = 0; k < susts.length; k++) {
          var pedido = { fecha: fechaTxt, hora: String(horas[j]), sustanciador: String(susts[k]) };
          var omitir = function (motivo) { pedido.motivo = motivo; out.omitidos.push(pedido); };
          var min = horaAudienciasMin(pedido.hora);
          if (min >= 24 * 60) { omitir('hora no válida'); continue; }
          if (f < ref) { omitir('fecha pasada'); continue; }
          if (dow === 0 || dow === 6) { omitir('fin de semana'); continue; }
          if (!esDiaHabil(f)) { omitir('festivo'); continue; }
          var clave = _claveCupoLista(fechaTxt, min, normNombreAudiencias(pedido.sustanciador));
          if (vistos[clave]) { omitir('ya existe'); continue; }
          vistos[clave] = true;
          out.crear.push({ fecha: fechaTxt, hora: pedido.hora, sustanciador: pedido.sustanciador });
        }
      }
    }
  }
  return out;
}

// 'DD/MM/YYYY' → 'YYYY-MM' para el filtro de mes ('' si ilegible).
function _mesCupoLista(fechaTxt) {
  var d = parsearFecha(fechaTxt);
  return d ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') : '';
}

// Filtro de la lista de cupos: mes ('YYYY-MM'), estado ('' = todos) y
// sustanciador (se compara normalizado). Orden por fecha y hora.
function filtrarCuposLista(cupos, opts) {
  opts = opts || {};
  var mes = String(opts.mes || ''), estado = String(opts.estado || '');
  var sust = normNombreAudiencias(opts.sustanciador || '');
  return (cupos || []).filter(function (c) {
    if (mes && _mesCupoLista(c.fecha) !== mes) return false;
    if (estado && c.estado !== estado) return false;
    if (sust && normNombreAudiencias(c.sustanciador) !== sust) return false;
    return true;
  }).slice().sort(function (a, b) {
    var da = parsearFecha(a.fecha), db = parsearFecha(b.fecha);
    if (da && db && da - db) return da - db;
    return horaAudienciasMin(a.hora) - horaAudienciasMin(b.hora);
  });
}

// Resumen de una línea: conteos por estado y la última fecha del grupo.
function resumenCuposLista(cupos) {
  var r = { libres: 0, citados: 0, bloqueados: 0, porApartar: 0, hasta: '' };
  var hastaD = null;
  (cupos || []).forEach(function (c) {
    if (c.estado === 'RESERVADO') r.citados++;
    else if (c.estado === 'BLOQUEADO') r.bloqueados++;
    else if (c.estado === 'POR_APARTAR') r.porApartar++;
    else r.libres++;
    // Por fecha, no por texto: '30/04/2027' > '12/06/2027' como texto.
    var d = parsearFecha(c.fecha);
    if (d && (!hastaD || d > hastaD)) { hastaD = d; r.hasta = String(c.fecha); }
  });
  return r;
}

// ¿Tiene sentido «Bloquear el día»? Solo si queda algún cupo que se pueda pedir
// (libre o sin habilitar): un día ya bloqueado o lleno de citados no gana nada.
function puedeBloquearDiaCupos(dia) {
  return (dia || []).some(function (c) { return c.estado === 'LIBRE' || c.estado === 'POR_APARTAR'; });
}

// Lo seleccionado que se ve con los filtros de ahora, en el orden de la lista.
// Las acciones en lote solo tocan esto: un cupo elegido y luego escondido por
// un filtro ya no se bloquea ni se elimina sin verlo.
function seleccionCuposVisible(sel, visibles) {
  return (visibles || []).filter(function (c) { return !!(sel && sel[c.idCupo]); });
}

// Horas de «Agregar cupos»: las marcadas ('9:00AM') y, con «Otra hora», la del
// input time ('14:30' → '2:30PM'). Una «Otra hora» ilegible no suma nada.
function horasAgregarCupos(marcadas, otra, otraHora) {
  var out = (marcadas || []).slice();
  if (otra) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(otraHora || '').trim());
    if (m && +m[1] < 24 && +m[2] < 60) {
      var h24 = +m[1];
      var h = (h24 % 12 || 12) + ':' + m[2] + (h24 < 12 ? 'AM' : 'PM');
      if (out.indexOf(h) === -1) out.push(h);
    }
  }
  return out;
}

// Rango máximo de «Agregar cupos» en una sola vez. La vista previa se calcula en
// cada pulsación: sin tope, tres años eran 4.380 cupos por tecla.
var MAX_DIAS_AGREGAR_CUPOS = 366;

// El servidor acepta hasta 400 cupos por pedido (AUD_MAX_CUPOS_POR_PEDIDO del
// backend). Con el tope de un año la vista previa podía pasar de ahí y el
// servidor rechazaba todo el pedido.
var MAX_CUPOS_POR_PEDIDO = 400;
function problemaCantidadCupos(n) {
  if (n > MAX_CUPOS_POR_PEDIDO) {
    return 'Son ' + n + ' cupos y se pueden crear hasta ' + MAX_CUPOS_POR_PEDIDO +
      ' por vez: acorta el rango o agrégalos por partes.';
  }
  return '';
}

// El motivo de un cupo que el servidor no bloqueó o no eliminó, en palabras
// (bloquearCupos / eliminarCupos devuelven `rechazados`). Antes la pantalla los
// ignoraba y el admin creía que se habían bloqueado.
function textoRechazoCupo(motivo) {
  var m = String(motivo || '').trim();
  if (/^Estado APARTADO$/i.test(m) || /apartado por un inspector/i.test(m)) {
    return 'apartado por un inspector para pedir citas sin señal (se libera solo)';
  }
  if (/^Estado POR_APARTAR$/i.test(m)) return 'está sin habilitar: habilítalo o elimínalo';
  if (/^Estado RESERVADO$/i.test(m) || /tiene una cita/i.test(m)) return 'tiene una cita: libérala primero';
  if (/^No existe$/i.test(m)) return 'ya no existe';
  return m.replace(/^Estado /, 'estado ').toLowerCase() || 'no se pudo';
}

// Qué le falta a la selección de «Agregar cupos» ('' = está completa). Mismo
// formato de previsualizarCupos.
function problemaSeleccionCupos(sel) {
  sel = sel || {};
  var d1 = parsearFecha(sel.desde), d2 = parsearFecha(sel.hasta);
  if (!d1 || !d2) return 'Elige las fechas «Desde» y «Hasta».';
  if (d2 < d1) return '«Hasta» es anterior a «Desde».';
  if (Math.round((d2 - d1) / 86400000) + 1 > MAX_DIAS_AGREGAR_CUPOS) {
    return 'El rango pasa de un año: agrégalos por partes.';
  }
  if (!(sel.dias || []).length) return 'Elige al menos un día de la semana.';
  if (!(sel.horas || []).length) return 'Elige al menos una hora.';
  if (!(sel.sustanciadores || []).length) return 'Elige al menos un sustanciador.';
  return '';
}

// ── «Pedir cita» (TASK 3b, 2026-10-21) ──
// La cita se pide en campo por radicado o por N° de Orden de Policía.

// N° de orden comparable, como el backend: '2026-09-015' = '2026-9-15'.
function normOrdenAudiencias(v) {
  var t = String(v == null ? '' : v).trim();
  if (!/^\d{4}-\d{1,3}-\d{1,4}$/.test(t)) return '';
  return t.split('-').map(function (x) { return String(parseInt(x, 10)); }).join('-');
}

// ¿La cita `c` es del caso {radicado, ordenPolicia}?
function mismoCasoAudiencias(c, caso) {
  if (!c || !caso) return false;
  var oa = normOrdenAudiencias(c.ordenPolicia), ob = normOrdenAudiencias(caso.ordenPolicia);
  if (oa && ob && oa === ob) return true;
  // Un radicado puede denunciar varias direcciones: cada una es su caso y tiene su cita (2026-12-22).
  var ra = claveRadicado(c.radicado), rb = claveRadicado(caso.radicado);
  return !!(ra && rb && ra === rb) && !otroLugar(c.direccion, caso.direccion);
}

// Un caso, una sola audiencia vigente (2026-12-23, regla del usuario). El radicado que se escribe puede ser un
// reiterado: su caso es el del principal. → el mismo caso, o el del principal con `reiterado`.
function casoPrincipalAudiencias(filas, caso) {
  var k = claveRadicado(caso && caso.radicado);
  if (k.length < 8 || (filas || []).some(function (f) { return claveRadicado(f['RADICADO']) === k; })) return caso;
  var suyas = (filas || []).filter(function (f) { return radicadosReiterados(f).indexOf(k) >= 0; });
  if (!suyas.length) return caso;
  var f = suyas[suyas.length - 1], c = casoDeVisitaAudiencias(f);
  return Object.assign({}, c, { direccion: caso.direccion || c.direccion, reiterado: caso.radicado });
}
// La audiencia vigente del caso, esté donde esté: en un cupo, en la cola sin señal o escrita en la visita
// (`anotada`). La misma regla que _citasVigentesDelCaso del servidor, que es quien manda.
//   o: { cupos, pendientes, filas, caso, hoyTxt, originSlotId }
function audienciaVigenteDelCaso(o) {
  var caso = casoPrincipalAudiencias(o.filas, o.caso);
  if (!caso) return null;
  var c = citaVigenteDelCaso(o.cupos, caso, o.hoyTxt, o.originSlotId) || citaVigenteDelCaso(o.cupos, o.caso, o.hoyTxt, o.originSlotId);
  if (c) return c;
  var h = parsearFecha(o.hoyTxt);
  var viva = function (fecha) { var f = parsearFecha(fecha); return !!f && (!h || f >= h); };
  var p = (o.pendientes || []).find(function (x) {
    return x.estado !== 'fallo' && x.cupo && viva(x.cupo.fecha) && (mismoCasoAudiencias(x.caso, caso) || mismoCasoAudiencias(x.caso, o.caso));
  });
  if (p) return Object.assign({}, p.cupo, { enCola: true });
  // Desde otra cita la fecha escrita puede ser la de esa: lo comprueba el servidor.
  if (o.originSlotId) return null;
  var v = _citasVisitaViejas(o.filas, {}).filter(function (x) { return viva(x.fechaTxt) && mismoCasoAudiencias(x.caso, caso); })
    .sort(function (a, b) { return parsearFecha(a.fechaTxt) - parsearFecha(b.fechaTxt); })[0];
  return v ? { fecha: v.fechaTxt, hora: v.hora, sustanciador: '', anotada: true, _idx: v.fila._idx } : null;
}
// La fecha de citación que se escribe en la visita `fila` choca con la de otra visita del caso → esa otra, o null.
function otraCitacionDelCaso(filas, caso, fila, fechaTxt, hoyTxt, horaTxt) {
  var d = parsearFecha(fechaTxt), h = parsearFecha(hoyTxt);
  if (!d || (h && d < h)) return null;
  var propia = (filas || []).filter(function (f) { return fila && String(f._idx) === String(fila); })[0];
  // La fecha que ya tenía, de una audiencia que se movió o se liberó: es historia, no se está dejando otra.
  var suHora = propia && String(propia['FECHA CITACION'] || '').split(' · ')[1];
  if (propia && propia['CITA_LIBERADA'] === 'SI' && +parsearFecha(propia['FECHA CITACION'] || '') === +d &&
    (!suHora || !horaTxt || horaAudienciasMin(suHora.replace(/[\s.]/g, '')) === horaAudienciasMin(horaTxt))) return null;
  var otras = (filas || []).filter(function (f) { return f !== propia; });
  var c = audienciaVigenteDelCaso({ filas: otras, caso: caso, hoyTxt: hoyTxt });
  return c && +parsearFecha(c.fecha) !== +d ? c : null;
}
function textoAudienciaVigente(c) {
  var d = parsearFecha(c.fecha);
  return [d ? formatearFecha(d) : c.fecha, c.hora ? horaBonitaAudiencias(c.hora) : '', c.sustanciador ? titleCaseNombre(c.sustanciador) : '',
    c.enCola ? 'en cola' : c.anotada ? 'anotada en la visita' : ''].filter(Boolean).join(' · ');
}

// Las `n` primeras opciones de cupo, tal como vienen (por fecha y hora, y en la
// misma hora primero el sustanciador con menos citas del mes). Cada cupo es una
// opción: el inspector elige también con quién (decisión del usuario 2026-10-22).
// Solo de lunes a jueves (los viernes no se sugieren) y, para un caso nuevo, desde
// `desde` ('DD/MM/YYYY', lo manda el servidor en `sugerirDesde`): lo de antes se
// elige en «Otro día» (decisión del usuario 2026-12-22).
function opcionesPedirCita(cupos, n, desde) {
  var min = desde ? parsearFecha(desde) : null;
  return (cupos || []).filter(function (c) {
    var d = parsearFecha(c.fecha);
    return !!d && d.getDay() >= 1 && d.getDay() <= 4 && (!min || d >= min);
  }).slice(0, n || 5);
}

// Audiencia puesta a mano en «Pedir cita» (2026-12-22, decisión del usuario): cualquier día hábil, también un
// viernes, a la hora que se escriba y sin que haya cupo. `iso` 'AAAA-MM-DD', `hora` 'HH:MM', `cupos` = la
// agenda que tenga la pantalla (para avisar el cruce antes; el servidor lo vuelve a revisar).
//   → { falta } (qué falta o por qué no se puede) o { cupo: { manual, fecha, hora: '9:30AM', sustanciador } }
// Horas que se ofrecen: cada media hora, de 7:00 a. m. a 4:00 p. m. (2026-12-23, decisión del usuario).
var HORAS_AUDIENCIA_MANO = (function () {
  var l = [];
  for (var m = 7 * 60; m <= 16 * 60; m += 30) l.push(String(Math.floor(m / 60)).padStart(2, '0') + ':' + (m % 60 ? '30' : '00'));
  return l;
})();
// Las audiencias ya puestas en un día ('AAAA-MM-DD'), por hora.
function audienciasDelDiaMano(cupos, iso) {
  var f = String(iso || '').split('-').reverse().join('/');
  return (cupos || []).filter(function (c) { return c.estado === 'RESERVADO' && formatearFecha(c.fecha) === f; })
    .sort(function (a, b) { return horaAudienciasMin(a.hora) - horaAudienciasMin(b.hora); });
}
// `hoy`: la fecha escrita con el teclado se salta el mínimo del campo; se agenda desde mañana.
function audienciaAMano(iso, hora, sustanciador, cupos, novedades, hoy) {
  var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!p) return { falta: '' };
  var d = new Date(+p[1], +p[2] - 1, +p[3]), fecha = formatearFecha(d);
  if (hoy && d <= _soloFecha(hoy)) return { falta: 'Se agenda desde mañana.', noHabil: true };
  if (!esDiaHabil(d)) return { falta: 'El ' + fecha + ' no es día hábil.', noHabil: true };
  if (cerradoAudiencia(novedades, fecha, 'TODOS', '')) return { falta: 'El ' + fecha + ' está marcado sin audiencias.', noHabil: true };
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(hora || ''));
  if (!m) return { falta: '' };
  var min = +m[1] * 60 + +m[2];
  if (min < 7 * 60 || min > 16 * 60 || min % 30) return { falta: 'Elige una hora entre las 7:00 a. m. y las 4:00 p. m.' };
  if (!sustanciador) return { falta: 'Elige el sustanciador.' };
  var ocupada = (cupos || []).some(function (c) {
    return c.estado === 'RESERVADO' && formatearFecha(c.fecha) === fecha && horaAudienciasMin(c.hora) === min &&
      normNombreAudiencias(c.sustanciador) === normNombreAudiencias(sustanciador);
  });
  if (cerradoAudiencia(novedades, fecha, sustanciador, min < 720 ? 'AM' : 'PM')) return { falta: titleCaseNombre(sustanciador) + ' no tiene audiencias ese día a esa hora.' };
  if (ocupada) return { falta: titleCaseNombre(sustanciador) + ' ya tiene una audiencia ese día a esa hora.' };
  return { cupo: { manual: true, fecha: fecha, sustanciador: sustanciador,
    hora: (+m[1] % 12 || 12) + ':' + m[2] + (+m[1] < 12 ? 'AM' : 'PM') } };
}

// Los días marcados sin audiencias (novedades): ¿cierran esa fecha para ese sustanciador y franja ('AM' | 'PM')?
// La misma regla del servidor (_novedadCubre).
function cerradoAudiencia(novedades, fecha, sustanciador, franja) {
  var d = parsearFecha(fecha), s = normNombreAudiencias(sustanciador);
  return !!d && (novedades || []).some(function (n) {
    var a = parsearFecha(n.desde), b = parsearFecha(n.hasta), de = normNombreAudiencias(n.sustanciador), f = String(n.franja || 'DIA').toUpperCase();
    return n.activa !== false && a && b && d >= a && d <= b && (!de || de === 'TODOS' || de === s || (n.agenda && normNombreAudiencias(n.agenda) === s)) &&
      (f === 'DIA' || f === franja);
  });
}

// ¿Se puede agendar una audiencia ese día? (2026-12-28, decisión del usuario). Día hábil y dentro del próximo
// año. El gestor (administrador y sustanciadores, `procesosGestionar`) la pone a mano desde mañana, aunque no
// haya cupo, salvo que todos tengan el día cerrado. Los demás necesitan un cupo libre y los 3 días hábiles de
// anticipación. El servidor revisa lo mismo (_decisionReservaCupo).
//   o = { gestor, cupos, reservables, novedades, sustanciadores: [nombres], hoy }
//   `reservables`: los cupos que el servidor le deja reservar a esa persona (listarCupos), los mismos que
//   ofrece la hoja. En `cupos` (la agenda) los apartados por otros salen libres. Sin cargar, no dice nada.
//   → { puede, motivo, primera }: por qué no, y el primer día que sí (DD/MM/AAAA, desde esa fecha), o ''
function reglaDiaAudiencia(fecha, o) {
  o = o || {};
  var d = parsearFecha(fecha), hoy = _soloFecha(o.hoy || new Date());
  if (!d || (!o.gestor && !o.reservables)) return { puede: false, motivo: '', primera: '' };
  var tope = new Date(hoy.getFullYear() + 1, hoy.getMonth(), hoy.getDate());
  var libres = {}, apartados = {};
  if (!o.gestor) {
    o.reservables.forEach(function (c) { libres[formatearFecha(c.fecha)] = 1; });
    (o.cupos || []).forEach(function (c) { if (c.estado === 'LIBRE') apartados[formatearFecha(c.fecha)] = 1; });
  }
  function motivoDe(x) {
    var txt = formatearFecha(x);
    if (x < hoy) return 'Ya pasó.';
    if (x > tope) return 'Se agenda hasta un año adelante.';
    if (!esDiaHabil(x)) return 'No es día hábil.';
    if (+x === +hoy) return o.gestor ? 'Se agenda desde mañana.' : 'Se necesitan 3 días hábiles de anticipación.';
    if (o.gestor) {
      var quienes = o.sustanciadores && o.sustanciadores.length ? o.sustanciadores : ['TODOS'];
      return quienes.every(function (s) { return cerradoAudiencia(o.novedades, txt, s, 'AM') && cerradoAudiencia(o.novedades, txt, s, 'PM'); })
        ? 'Día marcado sin audiencias.' : '';
    }
    if (_diasHabilesEntre(hoy, x) < 3) return 'Se necesitan 3 días hábiles de anticipación.';
    return libres[txt] ? '' : apartados[txt] ? 'Los cupos de este día están apartados.' : 'Sin cupos libres.';
  }
  var motivo = motivoDe(_soloFecha(d)), primera = '';
  if (!motivo) return { puede: true, motivo: '', primera: formatearFecha(d) };
  for (var x = d > hoy ? _soloFecha(d) : hoy; !primera && x <= tope; x = new Date(x.getFullYear(), x.getMonth(), x.getDate() + 1)) {
    if (!motivoDe(x)) primera = formatearFecha(x);
  }
  return { puede: false, motivo: motivo, primera: primera };
}

// Días hábiles que quedan para citar, si son menos de los 3 de siempre; si no, 0.
function pocosDiasParaCitar(fecha, hoy) {
  var d = parsearFecha(fecha), h = _soloFecha(hoy || new Date());
  var n = d && d > h ? _diasHabilesEntre(h, d) : 0;
  return n < 3 ? n : 0;
}

// «Otro día» en «Pedir cita» (2026-12-17, decisión del usuario: la app sugiere
// los cupos, pero el sustanciador siempre puede elegir otro día que tenga cupo).
// `todos` = todos los cupos libres que mandó el servidor (ya filtrados por sus
// reglas: anticipación, novedades, bloqueos). `dia` = 'AAAA-MM-DD' (casilla de
// fecha) o 'DD/MM/AAAA'.
//   → { cupos: los de ese día, dias: fechas con cupo (DD/MM/AAAA, en orden),
//       antes, despues: el día con cupo más cercano antes y después (o '') }
function cuposOtroDiaPedirCita(todos, dia) {
  var lista = todos || [];
  var clave = function (f) { var d = parsearFecha(f); return d ? d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate() : 0; };
  var dias = [];
  lista.forEach(function (c) { var f = formatearFecha(c.fecha); if (f && dias.indexOf(f) < 0) dias.push(f); });
  dias.sort(function (a, b) { return clave(a) - clave(b); });
  var d = /^\d{4}-\d{2}-\d{2}$/.test(String(dia || ''))
    ? (function (p) { return p[2] + '/' + p[1] + '/' + p[0]; })(String(dia).split('-'))
    : formatearFecha(dia);
  var k = clave(d);
  var cupos = k ? lista.filter(function (c) { return clave(c.fecha) === k; }) : [];
  var antes = '', despues = '';
  dias.forEach(function (f) {
    if (clave(f) < k) antes = f;
    else if (clave(f) > k && !despues) despues = f;
  });
  return { cupos: cupos, dias: dias, antes: antes, despues: despues };
}

// Seña corta de una persona para una dirección, sin su nombre: el informe comprueba que lo abre
// la misma que lo pidió.
function senaPersona(nombre) {
  var t = String(nombre || '').trim().toUpperCase(), h = 5381;
  for (var i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

// ¿El fallo de una lectura es «sin red de verdad»? Solo cuando el navegador
// dice que no hay conexión o el fetch no llegó a ningún lado (el TypeError con
// que rechaza fetch sin red). Lo que el servidor respondió —HTTP 5xx, su
// página de error en vez del JSON, ok:false— es un fallo del servicio y se
// dice con «Reintentar», no como «sin señal» (auditoría de diseño, F30: la
// hoja «Pedir cita» trataba cualquier error como sin señal). Más estrecho que
// _esErrorDeRed (offline-queue.js), que cuenta esos como red porque reencolar
// una escritura es seguro. El timeout también queda fuera: ya lo reintentó
// _llamarWebhook y «Revisa la conexión y vuelve a intentar» le queda bien.
function esErrorSinRed(e) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (e && e.red) return !!e.sinRed;
  return /failed to fetch|networkerror|network error|load failed/i.test((e && e.message) || '');
}

// Mensaje de una acción que falló. Si se perdió la conexión, api.js ya dice la verdad («No
// quedó…», «No sabemos si quedó…») y anteponerle «No se guardó» la contradice.
function textoFallo(prefijo, e) {
  var m = String((e && e.message) || (typeof e === 'string' ? e : '') || '').trim();
  if (e && (e.incierto || e.noQuedo || e.sinEnviar)) return m;
  return m ? prefijo + ': ' + m : prefijo + '.';
}
function tituloFallo(titulo, e) { return e && e.incierto ? 'Sin confirmar' : titulo; }

// ── Envío con respuesta cierta para el generador del informe (2026-12-28) ──
// La misma regla de gasPost (api.js), que en esa página no se carga: si se pierde la
// respuesta se pregunta por ese pedido (estadoPedido) en vez de decir «no se generó».
//   o.enviar(cuerpo) → promesa de la respuesta; rechaza si se cayó la conexión
//   o.memoria: {} que vive en la página. El mismo pedido sin confirmar conserva su número
//              al repetirlo, y el servidor devuelve lo que ya hizo.
//   o.alComprobar(true|false) · o.esperar(ms) · o.sinSenal() · o.id()
// El Error lleva las marcas que lee textoFallo.
var _ESPERA_PEDIDO = { cada: 4000, tope: 6 * 60000, fallos: 5 };
async function enviarPedidoCierto(accion, datos, o) {
  var huella = accion + ':' + JSON.stringify(datos), mem = o.memoria;
  var id = mem.huella === huella ? mem.id : o.id();
  var sinSenal = o.sinSenal || function () { return typeof navigator !== 'undefined' && navigator.onLine === false; };
  var esperar = o.esperar || function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var avisar = o.alComprobar || function () {};
  function olvidar() { mem.huella = ''; mem.id = ''; }
  function falla(texto, marcas) { return Object.assign(new Error(texto), { red: true }, marcas); }
  function cerrar(d) {
    olvidar();
    if (d.ok) return d;
    throw Object.assign(new Error(d.error || 'El servidor no aceptó el pedido.'), { respuesta: d });
  }
  var empezoSinSenal = sinSenal(), d = null;
  try { d = await o.enviar(Object.assign({}, datos, { accion: accion, requestId: id })); } catch (e) { d = null; }
  if (d && typeof d.ok === 'boolean' && !d.enCurso) return cerrar(d);
  if (!d && empezoSinSenal && sinSenal()) throw falla('Sin señal: no se envió. Inténtalo cuando vuelva la señal.', { sinEnviar: true, sinRed: true });
  mem.huella = huella; mem.id = id;
  avisar(true);
  var r = null;
  try {
    for (var t = 0, fallos = 0; t < _ESPERA_PEDIDO.tope && fallos < _ESPERA_PEDIDO.fallos; t += _ESPERA_PEDIDO.cada) {
      try { r = await o.enviar({ accion: 'estadoPedido', pedidoAccion: accion, pedidoId: id }); } catch (e2) { r = null; }
      if (r && r.ok && r.estado !== 'enCurso') break;
      if (!r || !r.ok) fallos++;
      r = null;
      await esperar(_ESPERA_PEDIDO.cada);
    }
  } finally { avisar(false); }
  if (r && (r.estado === 'hecho' || r.estado === 'rechazado') && r.respuesta) return cerrar(r.respuesta);
  if (r && r.estado === 'sinLlegar') throw falla('No quedó: el servidor no recibió el pedido. Inténtalo otra vez.', { noQuedo: true });
  throw falla('No sabemos si quedó: se perdió la conexión. Puedes reintentar: si ya quedó, no se repite.', { incierto: true });
}
// Una lectura que falló, dicha sin el error técnico del navegador.
function textoSinRespuesta(e) {
  var m = String((e && e.message) || '');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'Sin señal. Inténtalo cuando vuelva.';
  return !m || /failed to fetch|network ?error|load failed|abort|HTTP \d|JSON|Unexpected/i.test(m)
    ? 'El servidor no respondió. Inténtalo otra vez.' : m;
}

// «CL 50 # 27-88 · Radicado 20261084452»: para nombrar la visita antes de confirmar algo.
function queVisita(f) {
  if (!f) return '';
  var dir = direccionVisible(String(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '').trim());
  var rad = String(f['RADICADO'] || '').trim();
  return [dir, rad ? (/^\d/.test(rad) ? 'Radicado ' : '') + rad : ''].filter(Boolean).join(' · ');
}

// El despacho programa audiencias; en campo se pide la cita (2026-12-28, decisión del usuario).
function palabraCita(texto, usuario) {
  if (!veTodasLasAudiencias(usuario || {})) return texto;
  return ({ 'Pedir cita': 'Programar audiencia', 'Pedir orden o cita': 'Pedir orden o audiencia',
    'Pedir orden y cita': 'Pedir orden y audiencia' })[texto] || texto;
}
// Qué ofrece la ficha sobre la audiencia del caso (2026-12-28): un caso no tiene dos, así que con una por
// venir se reprograma. `cita`: la vigente, o null. `anotada`: la fecha futura escrita en la visita, sin cupo
// que mover. Mientras se consulta, el botón espera. Reprogramar lo valida el servidor (_checkHearingOrigin):
// solo el despacho, y la de hoy se resuelve en Audiencias. → null | { modo, texto, espera }
function accionAudienciaFicha(o) {
  if (!o.puede) return null;
  var c = o.cita;
  if (c) {
    var d = parsearFecha(c.fecha), h = parsearFecha(o.hoyTxt);
    return c.idCupo && !c.enCola && d && h && d > h && puede('verTodo', o.usuario) && veTodasLasAudiencias(o.usuario)
      ? { modo: 'reprogramar', texto: 'Reprogramar audiencia', espera: !!o.consultando } : null;
  }
  // La lista ya dice que tiene: el botón espera a saber cuál es.
  if (o.anotada) return o.consultando && puede('verTodo', o.usuario) ? { modo: 'reprogramar', texto: 'Reprogramar audiencia', espera: true } : null;
  return { modo: 'pedir', texto: palabraCita('Pedir cita', o.usuario), espera: !!o.consultando };
}

// Caso de una fila de BD VISITAS para la hoja «Pedir cita».
function casoDeVisitaAudiencias(f) {
  var orden = ordenPoliciaDe(f);
  return {
    radicado: String(f['RADICADO'] || '').trim(),
    ordenPolicia: normOrdenAudiencias(orden) ? orden : '',
    direccion: direccionVisible(String(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '').trim()),
    barrio: String(f['BARRIO/VEREDA'] || f['BARRIO'] || '').trim(),
    expediente: expedienteDe(f)
  };
}

// Visitas del inspector con fecha de hoy (asignadas o iniciadas): lo primero
// que ofrece «Pedir cita». Misma regla del diligenciador que la Semana.
function casosAgendaHoyAudiencias(filas, miNombre, hoy) {
  var h = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime();
  return (filas || []).filter(function (f) {
    var e = _normEstadoVisitaBD(f['ESTADO VISITA'] || '');
    if (e !== 'ASIGNADO' && e !== 'INICIADO') return false;
    if (!_esVisitaDe(f, miNombre)) return false;
    var d = fechaAgendaVisita(f);
    return !!d && new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() === h;
  }).map(casoDeVisitaAudiencias);
}

// Sugerencias mientras se escribe el radicado o el N° de orden (máx. `max`).
function sugerirCasosAudiencias(filas, texto, max) {
  var q = String(texto || '').trim();
  if (q.length < 3) return [];
  var qOrd = normOrdenAudiencias(q);
  var vistos = {}, out = [];
  (filas || []).forEach(function (f) {
    if (out.length >= (max || 5)) return;
    var c = casoDeVisitaAudiencias(f);
    var porRad = c.radicado && radicadoContiene(c.radicado, q);
    var porOrd = qOrd ? normOrdenAudiencias(c.ordenPolicia) === qOrd
      : (c.ordenPolicia && c.ordenPolicia.indexOf(q) >= 0);
    if (!porRad && !porOrd) return;
    // Uno por dirección si el radicado tiene varias.
    var k = claveRadicado(c.radicado) || normOrdenAudiencias(c.ordenPolicia);
    if ((vistos[k] || []).some(function (d) { return !otroLugar(d, c.direccion); })) return;
    (vistos[k] = vistos[k] || []).push(c.direccion);
    out.push(c);
  });
  return out;
}

// La cita vigente (de hoy en adelante) del caso, o null.
function citaVigenteDelCaso(cupos, caso, hoyTxt, originSlotId) {
  var h = parsearFecha(hoyTxt);
  var vig = (cupos || []).filter(function (c) {
    var f = parsearFecha(c.fecha);
    // La cita de la que sale la nueva audiencia no cuenta, sea del día que sea (2026-12-21).
    if (originSlotId && c.idCupo === originSlotId) return false;
    return c.estado === 'RESERVADO' && f && (!h || f >= h) && mismoCasoAudiencias(c, caso);
  }).sort(function (a, b) { return parsearFecha(a.fecha) - parsearFecha(b.fecha); });
  return vig[0] || null;
}

// La visita de BD VISITAS de una cita: primero por ID_VISITA y, si no, el mismo
// caso por radicado o por N° de orden (mismoCasoAudiencias); entre varias del
// caso, la última fila. Antes «Ver visita» y «Decretar inspección» solo
// buscaban por radicado y una cita pedida por N° de orden no encontraba nada.
function visitaDeCitaAudiencias(filas, cita) {
  if (!cita) return null;
  var idv = String(cita.idVisita || '').trim();
  if (idv) {
    var porId = (filas || []).filter(function (f) { return String(f['ID_VISITA'] || '').trim() === idv; });
    // Si guarda la visita de otra dirección y hay una de la suya, es esa (2026-12-30; como _visitaDeCupo del servidor).
    if (porId.length && !(otroLugar(cita.direccion, _direccionDeFila(porId[0])) && (filas || []).some(function (f) {
      return claveRadicado(f['RADICADO']) === claveRadicado(cita.radicado) && claveDireccionCatastro(_direccionDeFila(f)) && !otroLugar(cita.direccion, _direccionDeFila(f));
    }))) return porId[0];
  }
  var caso = { radicado: cita.radicado, ordenPolicia: cita.ordenPolicia, direccion: cita.direccion };
  var delCaso = (filas || []).filter(function (f) { return mismoCasoAudiencias(casoDeVisitaAudiencias(f), caso); });
  if (!delCaso.length) return null;
  return delCaso.slice().sort(function (a, b) { return (b._idx || 0) - (a._idx || 0); })[0];
}

// Quién puso la queja, para saber a quiénes se cita (2026-12-22, decisión del
// usuario). Sale de la visita y, si no lo trae, del expediente (`vista` de
// procViews). De oficio no hay accionante.
function accionanteAudiencia(fila, vista, usuario, suelto) {
  var f = fila || {}, v = vista || {};
  var nombre = denuncianteFicha(f, usuario) || (v.quejoso && v.quejoso !== '—' ? v.quejoso : '') ||
    (suelto ? denuncianteFicha({ RADICADO: f['RADICADO'], 'DENUNCIANTE/REMITENTE': suelto }, usuario) : '');
  if (v.deOficio || /^OFICIO-/i.test(String(f['RADICADO'] || '').trim()) || /^inspecci[oó]n de control urbano$/i.test(nombre.trim())) return 'De oficio';
  return nombrePropio(nombre);
}

// «Editar» en la cita (2026-12-29): con qué abre el formulario. Lo que no es un nombre («No se atiende») va
// vacío. El accionante solo si la cita tiene visita, no es de oficio y se puede ver entero.
// Sin visita ni expediente, el accionante es la persona suelta del caso en Procesos (PROCESO vacío).
// → sus nombres, o ''.
function accionanteSuelto(sueltas, cita) {
  var r = claveRadicado((cita && cita.radicado) || ''), dir = String((cita && cita.direccion) || '').trim();
  if (!r) return '';
  return (sueltas || []).filter(function (p) {
    var suya = String(p.DIRECCION_OBRA || '').trim();
    return p.ROL === 'Quejoso' && claveRadicado(p.RADICADO || '') === r && (!dir || !suya || normNombreAudiencias(dir) === normNombreAudiencias(suya) ||
      (!!claveDireccionCatastro(dir) && !!claveDireccionCatastro(suya) && !otroLugar(dir, suya)));
  }).map(function (p) { return String(p.NOMBRE || '').trim(); }).filter(function (n, i, a) { return n && a.indexOf(n) === i; }).join(' · ');
}
function personasCitaInicial(cita, fila, vista, usuario, suelto) {
  var c = cita || {}, v = vista || {}, f = fila || null;
  var limpio = function (n) { n = String(n || '').trim(); return n === '—' || /^(no (se )?(atiende|aport|suministr|identific)|n\/?a$)/i.test(n) ? '' : n; };
  var den = f ? String(f['DENUNCIANTE/REMITENTE'] || f.DENUNCIANTE || '').trim() : '';
  var conQ = !!f && canViewContact(f, usuario) && accionanteAudiencia(f, vista, usuario) !== 'De oficio';
  // Sin visita se guarda en Procesos; con varios accionantes se corrige allá.
  if (!f && c.sinVisita && accionanteAudiencia({ RADICADO: c.radicado }, vista, usuario) !== 'De oficio') {
    den = v.quejoso && v.quejoso !== '—' ? v.quejoso : String(suelto || '');
    conQ = den.indexOf(' · ') < 0;
  }
  return { accionado: limpio(c.citado || v.infractor), documento: /^\d+$/.test(String(c.documentoCitado || '').trim()) ? String(c.documentoCitado).trim() : '',
    accionante: conQ ? den || limpio(v.quejoso) : null, conocidoAccionante: den };
}
// → { error } | { cambios } | {} sin cambios. Solo viaja lo que cambió.
function cambiosPersonasCita(cita, inicial, form) {
  var limpio = function (t) { return String(t || '').replace(/\s+/g, ' ').trim(); };
  var a = limpio(form.accionado), d = String(form.documento || '').replace(/[.\s]/g, ''), q = limpio(form.accionante), out = {};
  if (a !== limpio(inicial.accionado) || d !== inicial.documento) {
    if (!a) return { error: 'Escribe el nombre del accionado.' };
    if (d && !/^\d{5,12}$/.test(d)) return { error: 'La cédula tiene de 5 a 12 dígitos.' };
    // El «No aportó documento» se conserva si solo se corrigió el nombre.
    var antes = String(cita.documentoCitado || '').trim();
    out.accionado = { nombre: a, documento: d || (inicial.documento ? '' : antes), conocido: String(cita.citado || '') };
  }
  if (inicial.accionante !== null && q !== limpio(inicial.accionante)) {
    if (!q) return { error: 'Escribe el nombre del accionante.' };
    out.accionante = { nombre: q, conocido: inicial.conocidoAccionante };
  }
  return out.accionado || out.accionante ? { cambios: out } : {};
}

// → (renglón) → accionante. `indice` = procIndiceCitas(...) o null. Cada cita
// se busca una sola vez mientras no cambien los datos.
// `.personas(renglon)` da los dos nombres; en las inspecciones al lugar (2026-12-29) el accionado sale
// de la visita o del expediente, y sin dato va vacío. `accionado` solo se llena en las inspecciones.
function accionantesAudiencias(filas, indice, usuario, sueltas) {
  var vistos = new Map();
  function inspeccion(f) {
    if (!f) return { accionante: '', accionado: '' };
    if (!vistos.has(f)) {
      var caso = casoDeVisitaAudiencias(f), x = indice ? indice({ soloVisita: true, idVisita: f.ID_VISITA, radicado: caso.radicado, ordenPolicia: caso.ordenPolicia, expediente: caso.expediente, direccion: caso.direccion }) : null;
      var v = (x && x.view) || {}, inf = v.infractor && v.infractor !== '—' ? v.infractor : '';
      vistos.set(f, { accionante: accionanteAudiencia(f, v, usuario), accionado: nombrePropio(String(f['CITADO'] || '').trim() || inf) });
    }
    return vistos.get(f);
  }
  function deInspeccion(r) { return r.fuente === 'inspeccion' || r.tipo === 'inspeccion'; }
  function accionante(r) {
    if (!r) return '';
    if (deInspeccion(r)) return inspeccion(r.fila).accionante;
    var k = r.cupo || r.fila;
    if (!k) return '';
    if (!vistos.has(k)) {
      var x = r.cupo && indice ? indice(r.cupo, r.cupo.fecha) : null;
      vistos.set(k, accionanteAudiencia(r.fila || visitaDeCitaAudiencias(filas, r.cupo), x && x.view, usuario, r.cupo && accionanteSuelto(sueltas, r.cupo)));
    }
    return vistos.get(k);
  }
  accionante.personas = function (r) {
    return { accionante: accionante(r), accionado: r && deInspeccion(r) ? inspeccion(r.fila).accionado : '' };
  };
  return accionante;
}

// «Pedidas hoy»: lo que reservaron hoy todos los inspectores (RESERVADO_EN
// empieza por la fecha de hoy), la más reciente primero.
function pedidasHoyAudiencias(cupos, hoyTxt) {
  return (cupos || []).filter(function (c) {
    return c.estado === 'RESERVADO' && String(c.reservadoEn || '').indexOf(hoyTxt) === 0;
  }).sort(function (a, b) { return String(b.reservadoEn).localeCompare(String(a.reservadoEn)); });
}

// ── Vista «Hoy» (2026-10-25) ─────────────────────────────────────
// Las audiencias citadas de UN día llegan de dos fuentes: los cupos
// RESERVADO del bloque nuevo (traen sustanciador) y las citas viejas
// anotadas a mano en FECHA CITACION de BD VISITAS (no tienen
// sustanciador y no se inventa: varios sustanciadores comparten las
// 9:00 y las 2:00). Una visita en las dos fuentes sale una sola vez,
// la del bloque.

// Cupos RESERVADO que pasan los filtros de la vista (soloDe = nombre de
// usuario como «Mis citas»; sustanciador = norm del chip elegido).
function _cuposBloqueFiltrados(cupos, opts) {
  var solo = opts && opts.soloDe ? normNombreAudiencias(opts.soloDe) : '';
  var sus = (opts && opts.sustanciador) || '';
  return (cupos || []).filter(function (c) {
    if (c.estado !== 'RESERVADO') return false;
    // La misma persona puede venir como «Juanse» y como «Juanse Pinzon».
    if (sus && normNombreAudiencias(c.sustanciador) !== normNombreAudiencias(sus) &&
      !(typeof procMatchesSupervisor === 'function' && procMatchesSupervisor(sus, c.sustanciador))) return false;
    if (solo && normNombreAudiencias(c.reservadoPor) !== solo) return false;
    return true;
  });
}

// ¿El cupo `c` y la fila `f` son la misma visita? Por ID_VISITA o porque
// son el mismo caso (radicado u orden, como mismoCasoAudiencias).
function _mismaCitaBloqueVisita(c, f) {
  var idv = String((f && f['ID_VISITA']) || '').trim(), suId = !!idv && String(c.idVisita || '').trim() === idv;
  // La cita puede guardar la visita de otra dirección: entonces es la misma solo si coinciden el día y la hora.
  if (suId && !otroLugar(c.direccion, casoDeVisitaAudiencias(f).direccion)) return true;
  // «QUEJA VERBAL» no identifica un caso, y dos órdenes distintas son dos casos.
  var ra = claveRadicado(c.radicado), oa = normOrdenAudiencias(c.ordenPolicia), ob = normOrdenAudiencias(casoDeVisitaAudiencias(f).ordenPolicia);
  if (!suId && !(oa && oa === ob) && ((ra && !esRadicadoDeCaso(ra)) || (oa && ob && otroLugar(c.direccion, casoDeVisitaAudiencias(f).direccion)))) return false;
  // La misma cita anotada en la visita de otra dirección (antes la fecha se ponía por radicado): no se repite.
  var t = String((f && f['FECHA CITACION']) || ''), fc = parsearFecha(t), fb = parsearFecha(c.fecha), i = t.indexOf(' · ');
  if (fc && fb && +fc === +fb && i > 0 && horaAudienciasMin(t.slice(i + 3).replace(/[\s.]/g, '')) === horaAudienciasMin(c.hora) &&
      (suId || (ra && ra === claveRadicado(f['RADICADO'])))) return true;
  return mismoCasoAudiencias(c, casoDeVisitaAudiencias(f));
}

// Citas viejas de `filas` (todas las fechas): solo INICIADO/COMPLETADO con
// FECHA CITACION legible. Celdas como «No se deja citación» no traen fecha
// (parsearFecha devuelve null) y se ignoran. La hora va normalizada
// ('2:00pm') para que ordenar y pintar no dependan del formato de la celda.
function _citasVisitaViejas(filas, opts) {
  // Con un sustanciador elegido las viejas no salen: no tienen y no se deduce.
  if (opts && opts.sustanciador) return [];
  var nombre = (opts && opts.soloDe) || '';
  return (filas || []).filter(function (f) {
    var e = _normEstadoVisitaBD(f['ESTADO VISITA'] || '');
    if (e !== 'INICIADO' && e !== 'COMPLETADO') return false;
    if (nombre && !_esVisitaDe(f, nombre)) return false;
    if (f['CITA_LIBERADA'] === 'SI') return false;   // se movió o se liberó: solo dice qué se dejó en la visita
    return !!parsearFecha(f['FECHA CITACION'] || '');
  }).map(function (f) {
    var t = String(f['FECHA CITACION'] || '');
    var sep = t.indexOf(' · ');
    var caso = casoDeVisitaAudiencias(f);
    return {
      fechaTxt: formatearFecha(parsearFecha(t)),
      hora: sep === -1 ? '' : t.slice(sep + 3).replace(/[\s.]/g, ''),
      citado: String(f['CITADO'] || '').trim() ||
        String(f['NOMBRE PERSONA ATIENDE'] || '').trim().replace(/^no se atiende.*$/i, ''),
      caso: caso,
      direccion: caso.direccion,
      inspector: primerVisitador(visitadoresBD(f)),
      sustanciador: '',
      fuente: 'visita',
      fila: f
    };
  });
}

// Las citas escritas en las visitas, sin las copias viejas (2026-12-30): si el caso tiene un cupo vigente, la
// audiencia es la del cupo y una fecha futura distinta en la visita es de antes de moverla. La misma regla de
// _citasVigentesDelCaso (servidor). El visitador solo recibe sus cupos: el de otro se sabe por CITA_VIGENTE, que
// viene en la fila. Lo pasado no se quita: es historia.
// `filas`: BD VISITAS, para no tomar por reiterado un radicado con visitas propias. `delDia`: los cupos que ya se
// muestran ese día; si el del caso es uno de ellos, la hora escrita en la visita no sale aparte.
function _sinCopiasViejas(citas, cupos, filas, delDia) {
  if (!citas.length) return citas;
  var propios = {}, reits = {};   // reits: los que anotó cualquier visita del radicado
  (filas || []).forEach(function (f) {
    var k = claveRadicado(f['RADICADO']);
    if (_normEstadoVisitaBD(f['ESTADO VISITA'] || '') !== 'REITERADO') propios[k] = 1;
    if (esRadicadoDeCaso(k)) reits[k] = (reits[k] || []).concat(radicadosReiterados(f));
  });
  var hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  var vivos = (cupos || []).filter(function (c) { return c.estado === 'RESERVADO' && parsearFecha(c.fecha) >= hoy; });
  return citas.filter(function (v) {
    if (parsearFecha(v.fechaTxt) < hoy) return true;
    var vigente = citaDeVisita(v.fila).texto.split(' · ');
    if (formatearFecha(parsearFecha(vigente[0])) !== v.fechaTxt) return false;
    if (vigente[1]) v.hora = vigente[1].replace(/[\s.]/g, '');   // movida a otra hora del mismo día
    var idv = String(v.fila['ID_VISITA'] || '').trim(), reit = reits[claveRadicado(v.fila['RADICADO'])] || radicadosReiterados(v.fila);
    return !vivos.some(function (c) {
      if (formatearFecha(c.fecha) === v.fechaTxt && (delDia || []).indexOf(c) < 0) return false;
      var r = claveRadicado(c.radicado), oa = normOrdenAudiencias(c.ordenPolicia);
      if (oa && oa === normOrdenAudiencias(v.caso.ordenPolicia)) return true;
      return !otroLugar(c.direccion, v.caso.direccion) && ((esRadicadoDeCaso(r) && r === claveRadicado(v.caso.radicado)) ||
        (!!idv && String(c.idVisita || '').trim() === idv) || (!propios[r] && reit.indexOf(r) >= 0));
    });
  });
}

// Como mismoCasoAudiencias, pero el radicado cuenta solo si identifica un caso
// (esRadicadoDeCaso): dos filas V2 con «QUEJA VERBAL» a la misma hora son dos
// audiencias distintas, no la misma anotada dos veces.
function _mismoCasoRealAudiencias(a, b) {
  if (!a || !b) return false;
  var ra = esRadicadoDeCaso(a.radicado) ? claveRadicado(a.radicado) : '';
  var rb = esRadicadoDeCaso(b.radicado) ? claveRadicado(b.radicado) : '';
  if (ra && rb && ra === rb) return true;
  var oa = normOrdenAudiencias(a.ordenPolicia), ob = normOrdenAudiencias(b.ordenPolicia);
  return !!(oa && ob && oa === ob);
}

// Audiencias citadas de `fechaTxt` ('DD/MM/YYYY'), ordenadas por hora (sin
// hora al final). Del bloque traen sustanciador; de la visita, no. Pruebas:
// tests/audiencias-hoy.test.js.
function audienciasDelDia(filas, cupos, fechaTxt, opts) {
  var delBloque = _cuposBloqueFiltrados(cupos, opts).filter(function (c) {
    return c.fecha === fechaTxt;
  });
  var viejas = _sinCopiasViejas(_citasVisitaViejas(filas, opts).filter(function (v) {
    return v.fechaTxt === fechaTxt &&
      // Una visita que también tiene cupo ese día sale una sola vez: la del bloque.
      !delBloque.some(function (c) { return _mismaCitaBloqueVisita(c, v.fila); });
  }), cupos, filas, delBloque);
  // Dos filas del mismo caso con la misma cita (p. ej. la visita 1 y la 2 con
  // la misma FECHA CITACION) son una sola audiencia: queda la fila más nueva
  // (_idx mayor; sin _idx, la última). Antes salía repetida en la Agenda.
  viejas = viejas.filter(function (v, i) {
    var m = horaAudienciasMin(v.hora);
    return !viejas.some(function (w, j) {
      if (j === i || horaAudienciasMin(w.hora) !== m || !_mismoCasoRealAudiencias(w.caso, v.caso)) return false;
      var a = v.fila._idx, b = w.fila._idx;
      return (a != null && b != null && a !== b) ? b > a : j > i;
    });
  });
  return delBloque.map(function (c) {
    return {
      hora: String(c.hora || ''), minutos: horaAudienciasMin(c.hora), citado: c.citado,
      caso: { radicado: c.radicado, ordenPolicia: c.ordenPolicia, expediente: c.expediente },
      direccion: c.direccion, inspector: c.reservadoPor, sustanciador: c.sustanciador,
      fuente: 'bloque', cupo: c
    };
  }).concat(viejas.map(function (v) {
    return Object.assign({}, v, { minutos: v.hora ? horaAudienciasMin(v.hora) : null });
  })).sort(function (a, b) {
    return (a.minutos == null ? 24 * 60 : a.minutos) - (b.minutos == null ? 24 * 60 : b.minutos);
  });
}

// Fechas 'DD/MM/YYYY' con al menos una cita (mismos filtros), de `desdeTxt`
// en adelante y ordenadas. Para las flechas de «Hoy» y su estado vacío.
function diasConAudiencias(filas, cupos, desdeTxt, opts) {
  var desde = parsearFecha(desdeTxt);
  var fechas = {};
  _cuposBloqueFiltrados(cupos, opts).forEach(function (c) {
    var f = String(c.fecha || '').trim();
    if (f) fechas[formatearFecha(f)] = 1;
  });
  _sinCopiasViejas(_citasVisitaViejas(filas, opts), cupos, filas).forEach(function (v) { fechas[v.fechaTxt] = 1; });
  return Object.keys(fechas).filter(function (f) {
    var d = parsearFecha(f);
    return !!d && (!desde || d >= desde);
  }).sort(function (a, b) { return parsearFecha(a) - parsearFecha(b); });
}

// Vista «Agenda» de Audiencias (arquitectura 2026-10-27, punto 5): une «Hoy» y
// «Programadas». De `desdeTxt` en adelante, un grupo por día con audiencias
// (cupos del bloque + FECHA CITACION de las visitas, mismas reglas de
// audienciasDelDia: una visita en las dos fuentes sale una vez). Si hoy no
// hay, el primer grupo es el siguiente día con audiencias.
//
// (2026-11-11, decisiones del usuario) Opciones nuevas:
//   opts.q                → búsqueda (coincideRenglonAudiencias), la misma de la Lista.
//   opts.inspecciones     → suma las inspecciones al lugar del día, por hora.
//   opts.soloInspecciones → solo las inspecciones (chip «Inspecciones al lugar»).
// Con un sustanciador elegido las inspecciones se siguen viendo: no son de
// ningún sustanciador, y así la supervisora (que entra filtrada por su nombre)
// también las ve. `soloDe` («Mis citas») sí las filtra: las de su inspector.
function agendaAudienciasDias(filas, cupos, desdeTxt, opts) {
  opts = opts || {};
  var soloInsp = !!opts.soloInspecciones;
  var porFecha = {};
  if (!soloInsp) {
    diasConAudiencias(filas, cupos, desdeTxt, opts).forEach(function (f) {
      porFecha[f] = audienciasDelDia(filas, cupos, f, opts);
    });
  }
  if (opts.inspecciones || soloInsp) {
    var desde = parsearFecha(desdeTxt);
    inspeccionesAgendaAudiencias(filas, opts).forEach(function (r) {
      var d = parsearFecha(r.fechaTxt);
      if (!d || (desde && d < desde)) return;
      (porFecha[r.fechaTxt] = porFecha[r.fechaTxt] || []).push(r);
    });
  }
  if (opts.accionante) {
    Object.keys(porFecha).forEach(function (f) {
      porFecha[f] = porFecha[f].map(function (r) { return Object.assign({}, r, opts.accionante.personas ? opts.accionante.personas(r) : { accionante: opts.accionante(r) }); });
    });
  }
  var porMin = function (x) { return x.minutos == null ? 24 * 60 : x.minutos; };
  return Object.keys(porFecha).sort(function (a, b) { return parsearFecha(a) - parsearFecha(b); })
    .map(function (f) {
      var citas = porFecha[f].filter(function (r) { return coincideRenglonAudiencias(r, opts.q); })
        .map(function (r, i) { return { r: r, i: i }; })
        .sort(function (a, b) { return porMin(a.r) - porMin(b.r) || a.i - b.i; })
        .map(function (x) { return x.r; });
      return { fecha: f, citas: citas };
    }).filter(function (g) { return g.citas.length > 0; });
}

// Inspecciones al lugar como renglones de la Agenda de Audiencias (2026-11-11):
// la fila de BD VISITAS con DILIGENCIA «Inspección al lugar», su día
// (FECHA ASIGNACION VISITA) y su hora (HORA_PROGRAMADA; sin hora, al final del
// día). Las decretadas sin día no salen: viven en la bandeja de la Agenda.
// `opts.soloDe`: solo las del inspector (misma regla del diligenciador).
function inspeccionesAgendaAudiencias(filas, opts) {
  var nombre = (opts && opts.soloDe) || '';
  return (filas || []).filter(function (f) {
    return esInspeccionLugar(f) && !!parsearFecha(f['FECHA ASIGNACION VISITA'] || '') &&
      (!nombre || _esVisitaDe(f, nombre));
  }).map(function (f) {
    var caso = casoDeVisitaAudiencias(f);
    var hora = horaProgramadaDe(f);
    return {
      fechaTxt: formatearFecha(parsearFecha(f['FECHA ASIGNACION VISITA'])),
      hora: hora, minutos: hora ? horaAudienciasMin(hora) : null,
      citado: '', caso: caso, direccion: caso.direccion, barrio: caso.barrio,
      inspector: primerVisitador(visitadoresBD(f)),
      nota: String(f['NOTA_DILIGENCIA'] || '').trim(),
      sustanciador: '', fuente: 'inspeccion', fila: f
    };
  });
}

// La citación no puede ser anterior a la visita (2026-11-05, decisión del
// usuario). Caso real: una visita del 21/10/2026 quedó con citación del
// 02/03/2026 (error de tipeo). El mismo día sí vale. Fechas en ISO (AAAA-MM-DD), como las guarda el formulario; si falta
// alguna, no hay nada que comparar.
function citacionAntesDeVisita(citacionIso, visitaIso) {
  var iso = /^\d{4}-\d{2}-\d{2}$/;
  var c = String(citacionIso || '').trim().slice(0, 10);
  var v = String(visitaIso || '').trim().slice(0, 10);
  return iso.test(c) && iso.test(v) && c < v;
}

// ── Programación · hoja Audiencias (2026-12-01, propuesta D «La hoja») ───
// La pantalla Programación muestra las audiencias como una hoja de cálculo
// (tabla o semana) con filtros con nombre. Toda la lógica vive aquí para
// probarla; el componente solo pinta. docs/AUDITORIA_2026-12-01_agenda-audiencias.md.

// Los 5 días hábiles (lunes a viernes) de la semana que empieza en `lunes`,
// como 'DD/MM/YYYY'.
function diasSemanaHoja(lunes) {
  var l = lunes instanceof Date ? lunes : parsearFecha(lunes);
  if (!l) return [];
  return [0, 1, 2, 3, 4].map(function (k) {
    return formatearFecha(new Date(l.getFullYear(), l.getMonth(), l.getDate() + k));
  });
}

// Qué le falta a una visita para su audiencia. Regla vigente: el acta o el
// informe (con uno basta) y la orden escaneada solo si la visita tiene N° de
// orden real (ordenPoliciaDe descarta el «N/A» de V2). Sin fila: nada que decir.
function faltantesAudiencia(fila) {
  if (!fila) return [];
  var out = [];
  var tieneActa = !!(fila['LINK_XLSX_ACTA'] || fila['LINK_PDF_ACTA']);
  if (!tieneActa && !fila['LINK_DOCX_INFORME']) out.push('acta o informe');
  if (ordenPoliciaDe(fila) && !fila['LINK_ORDEN_POLICIA']) out.push('orden escaneada');
  return out;
}

// Los grupos de agendaAudienciasDias aplanados en renglones de la hoja, con el
// orden de la tabla (día, hora, sustanciador). Es el mapeo que hacía
// filasHojaAudiencias en su bucle; lo usan esa función y las próximas de
// todasHojaAudiencias, para que el renglón sea el mismo en las dos.
function _renglonesHojaAudiencias(grupos) {
  var out = [];
  (grupos || []).forEach(function (g) {
    (g.citas || []).forEach(function (r) {
      out.push({
        fecha: g.fecha, hora: String(r.hora || ''), minutos: r.minutos == null ? null : r.minutos,
        tipo: r.fuente === 'inspeccion' ? 'inspeccion' : 'cita',
        sustanciador: r.sustanciador || '', citado: r.citado || '', accionado: r.accionado || '', accionante: r.accionante || '', caso: r.caso || {},
        direccion: r.direccion || '', inspector: r.inspector || '',
        cupo: r.fuente === 'bloque' ? r.cupo : null, fila: r.fila || null, nota: r.nota || ''
      });
    });
  });
  return sortHearingRows(out);
}

// Calcular el día una sola vez por fila, también al mezclar miles de actuaciones.
function sortHearingRows(rows) {
  const minutes = r => r.minutos == null ? 24 * 60 : r.minutos;
  return rows.map(row => ({ row, day: +parsearFecha(row.fecha) }))
    .sort((a, b) => a.day - b.day || minutes(a.row) - minutes(b.row) ||
      String(a.row.sustanciador).localeCompare(String(b.row.sustanciador)))
    .map(item => item.row);
}

// La lista sin búsqueda se amplía hacia atrás. Los resultados crecen hacia abajo.
function hearingPage(rows, today, searching, page) {
  if (searching) {
    const end = page * 200;
    return { rows: rows.slice(0, end), more: rows.length > end };
  }
  const day = parsearFecha(today);
  const index = rows.findIndex(row => parsearFecha(row.fecha) >= day);
  let start = Math.max(0, (index < 0 ? rows.length : index) - page * 60);
  // El tramo empieza con el día completo: su encabezado cuenta las audiencias que muestra.
  while (start > 0 && rows[start] && rows[start - 1].fecha === rows[start].fecha) start--;
  return { rows: rows.slice(start), earlier: start > 0 };
}

// Renglones de la hoja Audiencias para los días `dias` ('DD/MM/YYYY').
//   opts.sustanciador → norm del sustanciador (vista «Mías» de la sustanciadora)
//   opts.q            → búsqueda (la misma de la Agenda y la Lista)
//   opts.conCupos     → suma los cupos que no son cita: libres, bloqueados y
//                       por apartar (solo con sustanciador si se filtra)
//   opts.soloLibres   → solo los cupos libres
//   opts.soloInspecciones → solo las inspecciones al lugar, sin citas ni cupos
//                       (filtro «Inspecciones al lugar», también en Semana y Mes)
// Las citas salen de las mismas fuentes que el resto de Audiencias (cupos del
// bloque + FECHA CITACION de las visitas, sin repetir) y las inspecciones al
// lugar del día. Orden: día, hora, sustanciador.
function filasHojaAudiencias(filas, cupos, dias, opts) {
  opts = opts || {};
  var enDias = {};
  (dias || []).forEach(function (d) { enDias[d] = 1; });
  if (!dias || !dias.length) return [];
  var out = [];
  var sus = opts.sustanciador || '';
  var soloInsp = !!opts.soloInspecciones;
  if (!opts.soloLibres) {
    // Mes, día y semana reutilizan la tabla completa con los mismos filtros.
    const rows = opts.rows || _renglonesHojaAudiencias(agendaAudienciasDias(filas, cupos, dias[0],
      { sustanciador: soloInsp ? '' : sus, q: opts.q || '', inspecciones: !sus || soloInsp || opts.inspecciones, soloInspecciones: soloInsp, accionante: opts.accionante }));
    rows.forEach(function (r) { if (enDias[r.fecha]) out.push(r); });
  }
  if ((opts.conCupos || opts.soloLibres) && !soloInsp) {
    var q = String(opts.q || '').trim();
    (cupos || []).forEach(function (c) {
      var est = String(c.estado || '');
      if (est === 'RESERVADO') return;
      if (opts.soloLibres && est !== 'LIBRE') return;
      var f = formatearFecha(c.fecha);
      if (!enDias[f]) return;
      if (sus && normNombreAudiencias(c.sustanciador) !== sus) return;
      if (q && !coincideRenglonAudiencias({ sustanciador: c.sustanciador, caso: {} }, q)) return;
      out.push({
        fecha: f, hora: String(c.hora || ''), minutos: horaAudienciasMin(c.hora),
        tipo: est === 'LIBRE' ? 'libre' : est === 'BLOQUEADO' ? 'bloqueado' : est === 'POR_APARTAR' ? 'apartar' : 'otro',
        sustanciador: c.sustanciador || '', citado: '', caso: {}, direccion: '', inspector: '',
        cupo: c, fila: null, nota: String(c.motivoBloqueo || c.motivo || '').trim()
      });
    });
  }
  return sortHearingRows(out);
}

// La Tabla de la hoja Audiencias (2026-12-02, decisión del usuario): una sola
// tabla completa, como el Excel, con todas las audiencias e inspecciones al
// lugar de la más vieja a la más nueva (antes: vistas Hoy · Esta semana ·
// Cupos libres · Todas). Las mismas fuentes que la Agenda de Audiencias, sin
// fecha de inicio: cupos del bloque y FECHA CITACION de las visitas (también
// las viejas) más las inspecciones. La pantalla se coloca en hoy.
//   opts.sustanciador, opts.q → como en filasHojaAudiencias
//   opts.soloInspecciones → solo las inspecciones al lugar (filtro de la hoja)
// Con un sustanciador elegido no salen las inspecciones al lugar (2026-12-03).
function tablaHojaAudiencias(filas, cupos, opts) {
  opts = opts || {};
  const rows = _renglonesHojaAudiencias(agendaAudienciasDias(filas, cupos, '',
    { sustanciador: opts.sustanciador || '', inspecciones: !opts.sustanciador || opts.inspecciones, soloInspecciones: !!opts.soloInspecciones, accionante: opts.accionante }));
  return opts.q ? hearingSearchIndex(rows)(opts.q) : rows;
}

// Nombres con el mismo formato en la tabla de Audiencias (2026-12-03, decisión
// del usuario: sin MAYÚSCULAS): cada palabra con inicial mayúscula; «de», «del»,
// «la», «y»… en minúscula salvo al empezar; las siglas (con punto, «&» o
// número, o sin vocales: S.A.S, S&A, SAS, EPM, JAC) se quedan como están.
var _NOMBRE_MINUSCULA = { de: 1, del: 1, la: 1, las: 1, los: 1, y: 1, e: 1, el: 1, en: 1 };
var _NOMBRE_SIGLAS = { SAS: 1, SA: 1, EPM: 1, JAC: 1, ESP: 1, NIT: 1, LTDA: 0 };
function nombrePropio(texto) {
  var s = String(texto == null ? '' : texto).replace(/\s+/g, ' ').trim();
  if (!s) return '';
  return s.split(' ').map(function (w, i) {
    var u = w.toUpperCase();
    if (w.indexOf('@') > 0) return w.toLowerCase();
    if (/[.&\d]/.test(w) || _NOMBRE_SIGLAS[u] || (w.length > 1 && w === u && !/[AEIOUÁÉÍÓÚ]/.test(u))) return u;
    var l = w.toLowerCase();
    if (i > 0 && _NOMBRE_MINUSCULA[l]) return l;
    return l.replace(/(^|[-'])([a-záéíóúñü])/g, function (m, a, b) { return a + b.toUpperCase(); });
  }).join(' ');
}

// Clave de la observación de una fila de la tabla de Audiencias (2026-12-03).
// Cita del bloque: el cupo y el caso (si el cupo se libera y lo toma otro caso,
// la observación no pasa). Cita anotada en la visita o inspección al lugar: la
// visita y la fecha (una nueva audiencia del caso empieza en blanco).
function idObservacionHoja(r, fila) {
  if (!r) return '';
  // Anotada en Procesos y sin cupo (las anteriores a la agenda): su actuación.
  if (r.idAct) return 'act:' + r.idAct;
  if (r.proceso) return '';
  var caso = r.caso || {};
  var rad = String((fila && fila['RADICADO']) || caso.radicado || caso.ordenPolicia || '').trim();
  // Como lo busca Procesos (_procPonerResumen), aunque la visita lo tenga sin guion.
  rad = radicadoConGuion(rad);
  if (r.cupo && r.cupo.idCupo) return 'cupo:' + r.cupo.idCupo + ':' + rad;
  var idv = String((fila && fila['ID_VISITA']) || (r.fila && r.fila['ID_VISITA']) || '').trim();
  var base = idv || rad;
  if (!base) return '';
  return (r.tipo === 'inspeccion' ? 'insp:' : 'cita:') + base + ':' + String(r.fecha || '');
}

// La semana como cuadrícula: para cada día, las horas con algo (citas, cupos e
// inspecciones) y sus renglones. Las horas son las del bloque (9:00 y 2:00) más
// las que aparezcan; una cita a mano de las 10:30 cae en la fila de las 10.
// `delDespacho`: el día no tiene cupos de la inspección (jueves y viernes, o un
// día sin cargar): ahí solo salen las citas anotadas a mano.
function semanaHojaAudiencias(filas, cupos, dias, opts) {
  var rows = filasHojaAudiencias(filas, cupos, dias, Object.assign({}, opts, { conCupos: true }));
  var hora = function (r) { return r.minutos == null ? null : Math.floor(r.minutos / 60); };
  var horas = { 9: 1, 14: 1 };
  rows.forEach(function (r) { var h = hora(r); if (h != null) horas[h] = 1; });
  var listaHoras = Object.keys(horas).map(Number).sort(function (a, b) { return a - b; });
  var conCupos = {};
  (cupos || []).forEach(function (c) { conCupos[formatearFecha(c.fecha)] = 1; });
  return {
    horas: listaHoras,
    dias: (dias || []).map(function (d) {
      var delDia = rows.filter(function (r) { return r.fecha === d; });
      var celdas = {};
      listaHoras.forEach(function (h) { celdas[h] = []; });
      var sinHora = [];
      delDia.forEach(function (r) { var h = hora(r); if (h == null) sinHora.push(r); else celdas[h].push(r); });
      var dow = (parsearFecha(d) || new Date(0)).getDay();
      return {
        fecha: d, celdas: celdas, sinHora: sinHora,
        // Jueves y viernes son del despacho; un lunes a miércoles sin cupos es que faltan cargarlos.
        // Un festivo entre semana no es ninguna de las dos cosas.
        festivo: !!parsearFecha(d) && dow >= 1 && dow <= 5 && !esDiaHabil(parsearFecha(d)),
        sinCupos: !conCupos[d], delDespacho: !conCupos[d] && (dow === 4 || dow === 5),
        citas: delDia.filter(function (r) { return r.tipo === 'cita'; }).length,
        libres: delDia.filter(function (r) { return r.tipo === 'libre'; }).length,
        inspecciones: delDia.filter(function (r) { return r.tipo === 'inspeccion'; }).length
      };
    })
  };
}

// El mes como cuadrícula de lunes a viernes (vista «Mes» de la hoja; los fines
// de semana no hay audiencias ni visitas). Cada día resume, no lista: cuántas
// citas, cuántos cupos libres, citas por sustanciador e inspecciones. Las
// semanas empiezan el lunes; los días de los meses vecinos van marcados
// `fuera` para pintarlos apagados. `mes` va de 0 (enero) a 11.
// `items` (2026-12-03): las citas e inspecciones del día en su orden (hora,
// sustanciador), para que la celda muestre cada una en un renglón.
function mesHojaAudiencias(filas, cupos, anio, mes, opts) {
  var primero = new Date(anio, mes, 1);
  var ultimo = new Date(anio, mes + 1, 0);
  var lunes = new Date(primero);
  var dow = lunes.getDay(); // 0 domingo
  lunes.setDate(lunes.getDate() - (dow === 0 ? 6 : dow - 1));
  var semanas = [];
  for (var l = new Date(lunes); l <= ultimo; l.setDate(l.getDate() + 7)) {
    semanas.push(diasSemanaHoja(new Date(l)));
  }
  var todos = semanas.reduce(function (a, s) { return a.concat(s); }, []);
  var rows = filasHojaAudiencias(filas, cupos, todos, Object.assign({}, opts, { conCupos: true }));
  var conCupos = {};
  (cupos || []).forEach(function (c) { conCupos[formatearFecha(c.fecha)] = 1; });
  return semanas.map(function (dias) {
    return dias.map(function (d) {
      var delDia = rows.filter(function (r) { return r.fecha === d; });
      var porSus = {};
      delDia.forEach(function (r) {
        if (r.tipo !== 'cita' || !r.sustanciador) return;
        var k = normNombreAudiencias(r.sustanciador);
        porSus[k] = (porSus[k] || 0) + 1;
      });
      var f = parsearFecha(d);
      return {
        fecha: d, dia: f ? f.getDate() : null, fuera: !f || f.getMonth() !== mes,
        citas: delDia.filter(function (r) { return r.tipo === 'cita'; }).length,
        libres: delDia.filter(function (r) { return r.tipo === 'libre'; }).length,
        bloqueados: delDia.filter(function (r) { return r.tipo === 'bloqueado'; }).length,
        inspecciones: delDia.filter(function (r) { return r.tipo === 'inspeccion'; }).length,
        items: delDia.filter(function (r) { return r.tipo === 'cita' || r.tipo === 'inspeccion'; }),
        porSus: porSus, festivo: !!f && f.getDay() >= 1 && f.getDay() <= 5 && !esDiaHabil(f),
        sinCupos: !conCupos[d], delDespacho: !conCupos[d] && !!f && (f.getDay() === 4 || f.getDay() === 5)
      };
    });
  });
}

// ── Programación · hoja Visitas (2026-12-01, paso 2 de la propuesta D) ───
// Lectura: la tabla, la semana y el mes de las visitas e inspecciones al
// lugar, con la zona y el máximo de la Agenda. Editar en la celda llega en el
// paso 3 (necesita los cambios de backend del documento de la auditoría).
// Se apoya en lo que ya usa la Agenda: candidatasAgenda, porAgendarDia,
// bandejaInspecciones, semanaEquipo, motivoPrioridad, zonaDelDia.

// El día que se planea: el siguiente día hábil después de `hoy` (mañana, o el
// lunes si hoy es viernes; salta festivos).
function diaPlanHoja(hoy) {
  var d = _soloFecha(hoy || new Date());
  for (var i = 0; i < 15; i++) {
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    if (esDiaHabil(d)) return d;
  }
  return d;
}

// El día de la semana de una comuna, corto: 'Lun' … 'Vie' ('' sin comuna).
function diaDeComunaHoja(comuna) {
  var g = DIAS_GRUPO_INSPECCION[claveComunaAgenda(comuna)];
  return g ? ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie'][g] : '';
}

// Cómo se nombra un caso en Programación (2026-12-02, decisión del usuario):
// para ubicar el proceso hace falta el expediente o el radicado con su fecha
// de radicación. Arriba el expediente si lo hay; debajo el radicado y
// «rad. DD/MM/AAAA». Sin expediente: arriba el radicado y debajo la fecha y
// «sin expediente». `f` = fila de BD (puede faltar); `extra` = lo que trae
// una cita ({ radicado, expediente, ordenPolicia }).
//   → { expediente, radicado, fecha, arriba, abajo, linea, texto }
//   linea = «Exp. 2201 · 20251096000» (tarjetas angostas); texto = para buscar.
function casoHoja(f, extra) {
  var x = extra || {};
  var exp = f ? expedienteDe(f) : '';
  var xe = String(x.expediente || '').trim();
  if (!exp && xe && xe.toUpperCase() !== 'NUEVO') exp = xe;
  var rad = String((f && f['RADICADO']) || x.radicado || '').trim();
  var orden = String(x.ordenPolicia || '').trim();
  var id = rad || (orden ? 'Orden ' + orden : '');
  var d = f ? parsearFecha(f['FECHA RADICADO'] || '') : null;
  var fecha = d ? formatearFecha(d) : '';
  var arriba, abajo;
  if (exp) {
    arriba = 'Exp. ' + exp;
    abajo = [id, fecha ? 'rad. ' + fecha : ''].filter(Boolean).join(' · ');
  } else {
    arriba = id;
    abajo = [fecha ? 'rad. ' + fecha : '', id ? 'sin expediente' : ''].filter(Boolean).join(' · ');
  }
  return { expediente: exp, radicado: rad, fecha: fecha, arriba: arriba, abajo: abajo,
    linea: [exp ? 'Exp. ' + exp : '', id].filter(Boolean).join(' · '),
    // Para tarjetas y paneles: dice «Sin expediente» cuando falta, para que se note.
    etiqueta: id || exp ? [exp ? 'Exp. ' + exp : 'Sin expediente', id].filter(Boolean).join(' · ') : '',
    texto: [exp, exp ? 'exp ' + exp : '', rad, orden, fecha].filter(Boolean).join(' ') };
}

// «Por agendar» como renglones de la hoja, en tres grupos (las inspecciones
// decretadas primero; luego las visitas vencidas; luego por antigüedad).
//   opts.fecha     → el día que se planea (para la zona)
//   opts.soloZona  → solo la zona de ese día (como la Agenda); si no, todas
//   opts.q         → búsqueda en dirección, barrio, radicado, expediente y fecha de radicación
// Cada renglón: { grupo, tipo, f, direccion, barrio, comuna, nivel, porque,
//   vencida, espera, suDia }. `f` es la fila de BD (para abrir su ficha).
function filasPorAgendarHoja(datos, candidatas, opts) {
  opts = opts || {};
  var porIdx = {};
  (datos || []).forEach(function (f) { if (f && f._idx != null) porIdx[f._idx] = f; });
  var inspecciones, visitas;
  if (opts.soloZona) {
    var p = porAgendarDia(datos, candidatas, opts.fecha);
    inspecciones = p.inspecciones; visitas = p.visitas;
  } else {
    inspecciones = bandejaInspecciones(datos);
    var decretados = inspeccionesDecretadas(datos);
    visitas = [];
    (((candidatas || {}).comunas) || []).forEach(function (g) {
      (g.visitas || []).forEach(function (v) {
        var f = porIdx[v.fila];
        if (f && delLugarInspeccion(decretados, claveCasoInspeccion(f), _direccionDeFila(f))) return;
        visitas.push(v);
      });
    });
    visitas.sort(function (a, b) { return b.score - a.score; });
  }
  var q = String(opts.q || '').trim().toUpperCase();
  var pasa = function (dir, bar, rad, f) {
    return !q || (String(dir) + ' ' + String(bar) + ' ' + String(rad) + ' ' + (f ? casoHoja(f).texto : ''))
      .toUpperCase().indexOf(q) !== -1;
  };
  var out = [];
  inspecciones.forEach(function (it) {
    var f = it.f, caso = casoDeVisitaAudiencias(f);
    if (!pasa(caso.direccion, caso.barrio, caso.radicado, f)) return;
    var hace = (function () {
      var d = parsearFecha(it.fecha);
      if (!d) return '';
      var n = Math.floor((_soloFecha(new Date()) - _soloFecha(d)) / 86400000);
      return n === 0 ? 'decretada hoy' : n > 0 ? 'decretada hace ' + n + (n === 1 ? ' día' : ' días') : '';
    })();
    out.push({ grupo: 'insp', tipo: 'inspeccion', f: f, radicado: caso.radicado, direccion: caso.direccion, barrio: caso.barrio,
      comuna: claveComunaAgenda(f['COMUNA']), nivel: 'Decretada',
      porque: (it.fecha ? it.fecha : '') + (it.quien ? ' · ' + titleCaseNombre(it.quien) : ''),
      vencida: false, espera: hace, suDia: diaDeComunaHoja(f['COMUNA']) });
  });
  var g = gruposUrgenciaAgenda(visitas);
  [['vencida', g.vencidas], ['antiguedad', g.resto]].forEach(function (par) {
    par[1].forEach(function (v) {
      if (!pasa(v.direccion, v.barrio, v.radicado, porIdx[v.fila])) return;
      var m = motivoPrioridad(v);
      out.push({ grupo: par[0], tipo: 'visita', f: porIdx[v.fila] || null, radicado: v.radicado || '', direccion: v.direccion, barrio: v.barrio,
        comuna: claveComunaAgenda(v.comuna), nivel: m.nivel, porque: m.vencida ? m.texto : '',
        vencida: m.vencida, espera: typeof v.dias === 'number' ? 'radicada hace ' + v.dias + (v.dias === 1 ? ' día' : ' días') : '',
        suDia: diaDeComunaHoja(v.comuna) });
    });
  });
  return out;
}

// Filtro «Casos de» de «Por agendar» (2026-12-09, decisión del usuario):
//   modo 'dia'   → solo las comunas del día que se planea (comunasDia)
//   modo 'mas'   → las del día más las que la persona eligió (extra)
//   modo 'todas' → todas las zonas
// rows = filasPorAgendarHoja(..., { soloZona: false }). Las inspecciones
// decretadas (grupo 'insp') pasan siempre: se programan en la zona de su caso.
// La pantalla usa este filtro para 'mas'; en 'dia' sigue con soloZona: true
// (el mismo resultado, con las inspecciones de la zona primero).
function filtrarPorAgendarComunas(rows, modo, comunasDia, extra) {
  var lista = rows || [];
  if (modo === 'todas') return lista.slice();
  var ok = {};
  (comunasDia || []).concat(modo === 'mas' ? (extra || []) : []).forEach(function (c) {
    var k = claveComunaAgenda(c);
    if (k) ok[k] = true;
  });
  return lista.filter(function (r) { return r && (r.grupo === 'insp' || !!ok[claveComunaAgenda(r.comuna)]); });
}

// Lo ya programado de la semana como renglones: día, inspector, tipo, hora y
// estado (semana = semanaEquipo). `soloDia`: un día (0–4) o todos.
function filasProgramadasHoja(semana, soloDia) {
  var out = [];
  ((semana && semana.dias) || []).forEach(function (d, k) {
    if (soloDia != null && soloDia !== k) return;
    (semana.filas || []).forEach(function (fila) {
      ((fila.dias[k] && fila.dias[k].items) || []).forEach(function (it) {
        var caso = casoDeVisitaAudiencias(it.f);
        out.push({ fecha: d.fecha, inspector: fila.inspector, tipo: it.tipo === 'insp' ? 'inspeccion' : 'visita',
          hora: it.hora || '', estado: it.estado, f: it.f, direccion: caso.direccion, barrio: caso.barrio,
          comuna: claveComunaAgenda(it.f['COMUNA']) });
      });
    });
  });
  return out.sort(function (a, b) {
    return (parsearFecha(a.fecha) - parsearFecha(b.fecha)) || String(a.inspector).localeCompare(String(b.inspector)) ||
      (a.tipo === b.tipo ? 0 : a.tipo === 'inspeccion' ? -1 : 1) ||
      (horaAudienciasMin(a.hora) || 0) - (horaAudienciasMin(b.hora) || 0);
  });
}

// El mes de visitas, de lunes a viernes: por día, lo programado de todo el
// equipo (visitas e inspecciones; las completadas cuentan, como en la Agenda)
// contra la suma de cupos disponibles por inspector.
//   → [semana: [{ fecha, dia, fuera, zona, total, hechas, inspecciones,
//                 cupos, habil, porInspector: [{ inspector, total }] }]]
// `porInspector` (2026-12-03): cuánto lleva cada uno ese día, en el orden de
// la semana del equipo y solo quien tiene algo.
function mesHojaVisitas(datos, anio, mes, inspectores, visitadores, meta, bloqueos) {
  var primero = new Date(anio, mes, 1), ultimo = new Date(anio, mes + 1, 0);
  var l = lunesInspecciones(primero);
  if (l > primero) l = new Date(l.getFullYear(), l.getMonth(), l.getDate() - 7);
  var semanas = [];
  for (var s = new Date(l); s <= ultimo; s = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 7)) {
    var sem = semanaEquipo(datos, s, inspectores);
    semanas.push(sem.dias.map(function (d, k) {
      var c = cuposDiaEquipo(sem, k, visitadores, meta, bloqueos);
      var total = 0, hechas = 0, insp = 0, porInspector = [], items = [];
      sem.filas.forEach(function (fila) {
        var x = fila.dias[k];
        total += x.total; hechas += x.hechas; insp += x.inspecciones;
        items.push(...x.items);
        if (x.total > 0) porInspector.push({ inspector: fila.inspector, total: x.total });
      });
      return { fecha: d.fecha, dia: d.date.getDate(), fuera: d.date.getMonth() !== mes, zona: textoZonaDia(d.zona, true),
        total: total, hechas: hechas, inspecciones: insp, cupos: c, habil: d.habil, porInspector: porInspector, items,
        bloqueos: bloqueosDelDia(bloqueos, d.fecha) };
    }));
  }
  return semanas;
}

// ── Programación · editar en la hoja Visitas (paso 3, 2026-12-01) ─────────
// La fila es lo que se guarda (no la celda): una visita con fecha e inspector,
// una inspección con fecha, inspector y hora. Cada guardado lleva lo que el
// cliente vio de la fila (`conocido`, backend @174): si otro la cambió, el
// servidor no escribe. «Deshacer» es la acción inversa con el mismo control.

// Lo que se vio de la fila: estado, visitador y fecha de asignación.
function conocidoDeFila(f) {
  if (!f) return null;
  var fa = f['FECHA ASIGNACION VISITA'];
  var d = fa ? parsearFecha(fa) : null;
  return {
    estado: String(f['ESTADO VISITA'] || '').trim(),
    visitador: String(f['VISITADOR(ES)'] || '').trim(),
    fecha: d ? formatearFecha(d) : String(fa || '').trim()
  };
}

// En la Agenda una pendiente con responsable y día ya ocupa su cupo.
// El estado que viaja al servidor sigue siendo el que se leyó en la hoja.
function estadoVisitaAgenda(f, visto) {
  var e = _normEstadoVisitaBD(visto ? visto.estado : f && f['ESTADO VISITA']);
  if (_PENDIENTE_BUSCAR[e]) {
    var inspector = visto ? visto.visitador : f['VISITADOR(ES)'];
    var fecha = visto ? visto.fecha : f['FECHA ASIGNACION VISITA'];
    if (String(inspector || '').trim() && parsearFecha(fecha) && !esInspeccionHoja(f)) return 'ASIGNADO';
  }
  return e;
}

// Valores de las celdas y del panel. Una decretada no hereda la cita de
// la visita anterior. La edición local puede vaciar un campo explícitamente.
function valoresEdicionHoja(f, edicion) {
  var o = edicion || {};
  var inspeccion = esInspeccionLugar(f);
  var decretada = !inspeccion && !!String(f['INSPECCION_DECRETADA'] || '').trim();
  var propia = !decretada && !_PENDIENTE_BUSCAR[estadoVisitaAgenda(f)];
  return {
    fecha: o.fecha !== undefined ? o.fecha : (propia ? formatearFecha(parsearFecha(f['FECHA ASIGNACION VISITA'])) : ''),
    inspector: o.inspector !== undefined ? o.inspector : (propia ? primerVisitador(visitadoresBD(f)) : ''),
    hora: o.hora !== undefined ? o.hora : (inspeccion ? horaProgramadaDe(f) : '')
  };
}

// El cambio y su inverso comparten identidad. Para deshacer se compara
// contra lo que acaba de quedar, nunca contra una lectura posterior.
function planAsignacionVisita(f, cambio, visto) {
  if (!f || f._idx == null) return { bloqueo: 'Faltan los datos de la visita.' };
  var antes = visto || conocidoDeFila(f);
  var estado = estadoVisitaAgenda(f, antes);
  var iniciada = estado === 'INICIADO' || estado === 'INICIADA';
  var quitar = !!(cambio && cambio.quitar);
  if (esInspeccionLugar(f) && (!iniciada || quitar)) {
    return { bloqueo: 'La inspección al lugar se cambia en la Agenda de visitas, donde se revisa la hora.' };
  }
  var inspector = String((cambio && cambio.inspector) || '').trim();
  var fecha = formatearFecha(parsearFecha(cambio && cambio.fecha));
  if (!quitar && !inspector) return { bloqueo: 'Falta el inspector.' };
  if (!quitar && !fecha) return { bloqueo: 'Falta una fecha válida.' };

  function pedido(conocido, nombre, dia) {
    var p = { accion: nombre ? 'asignarRadicado' : 'desasignarRadicado', fila: f._idx,
      radicadoConocido: String(f['RADICADO'] || ''), idVisita: String(f['ID_VISITA'] || ''), conocido: conocido };
    if (nombre) { p.inspector = nombre; p.fechaAsignacion = dia; }
    return p;
  }
  var payload = quitar ? pedido(antes) : pedido(antes, inspector, fecha);
  if (!quitar) payload.expediente = _expedienteCambio(cambio);
  if (iniciada) {
    if (quitar) return { payload: payload, deshacer: null };
    var actual = primerVisitador(antes.visitador) || 'Responsable sin registrar';
    var confirmacion = actual + ' · ' + (antes.fecha || 'Sin fecha') + ' → ' + inspector + ' · ' + fecha +
      '\n\nSe conserva lo guardado. El borrador pendiente' +
      (antes.visitador ? ' de ' + actual : '') + ' no se transfiere.';
    return { payload: payload, deshacer: null, confirmacion: confirmacion };
  }
  var despues = quitar ? { estado: 'PENDIENTE', visitador: '', fecha: '' }
    : { estado: 'ASIGNADO', visitador: inspector, fecha: fecha };
  var restaurar = antes.visitador && antes.fecha && (estado === 'ASIGNADO' || estado === 'ASIGNADA');
  var deshacer = restaurar ? pedido(despues, antes.visitador, antes.fecha) : quitar ? null : pedido(despues);
  return { payload: payload, deshacer: deshacer };
}

function avisoConflictoAsignacion(error) {
  var r = error && (error.respuesta || error);
  if (r && r.tope) return r.error || 'El inspector ya está completo ese día.';
  return r && r.conflicto ? 'Otra persona cambió la visita. Revisa los datos actuales.' : '';
}

// ¿La fila es (o será) una inspección al lugar? La programada (DILIGENCIA) o
// la decretada que espera hora (INSPECCION_DECRETADA).
function esInspeccionHoja(f) {
  return !!f && (esInspeccionLugar(f) || !!String(f['INSPECCION_DECRETADA'] || '').trim());
}

// Las visitas requieren asignar y las inspecciones, inspecciones.
// Nada iniciado ni completado (ni cerrado) se mueve desde la hoja.
//   → '' si se puede; si no, el motivo.
function bloqueoEdicionHoja(f, session) {
  if (!f) return 'Sin datos de la visita.';
  // Decretada y sin programar: se programa aunque la visita esté completada
  // (lo normal: el decreto sale de la audiencia de una visita cerrada; la
  // Agenda la monta como visita nueva). inspeccionDelCaso dice si se puede.
  if (!esInspeccionLugar(f) && String(f['INSPECCION_DECRETADA'] || '').trim()) {
    return puede('inspecciones', session) ? '' : 'Solo admin y supervisores programan inspecciones.';
  }
  var e = _normEstadoVisitaBD(f['ESTADO VISITA'] || '');
  if (e === 'INICIADO' || e === 'INICIADA') return 'Está iniciada: no se mueve desde aquí.';
  if (e === 'COMPLETADO' || e === 'COMPLETADA') return 'Está completada.';
  var viva = e === 'ASIGNADO' || e === 'ASIGNADA' || !!_PENDIENTE_BUSCAR[e];
  if (!viva && !esInspeccionHoja(f)) return 'Esta visita está cerrada.';
  if (esInspeccionHoja(f)) return puede('inspecciones', session) ? '' : 'Solo admin y supervisores programan inspecciones.';
  return puede('asignar', session) ? '' : 'Solo el admin asigna visitas.';
}

// Agendar un caso buscado (2026-12-10, decisión del usuario): el buscador de la
// Agenda de visitas encuentra cualquier caso (otra zona, radicado de antes de
// 2025) y lo agenda desde ahí. `caso` = uno de buscarCasos(); se actúa sobre la
// visita más nueva que se pueda tocar (las visitas vienen de la más nueva a la
// más vieja).
//   → { f, accion: 'agendar' | 'mover' | '', motivo }
//   'agendar': sin día (pendiente o inspección decretada sin programar);
//   'mover': ya tiene día (asignada o inspección programada sin iniciar);
//   '': no se puede desde la Agenda, con el motivo: el de bloqueoEdicionHoja o
//   el de inspeccionDelCaso en una decretada sin programar (el caso no está en
//   condiciones de montar la inspección). En pantalla, `movible(f)` sigue
//   siendo la puerta final: este motivo es lo que se enseña cuando tampoco se
//   puede.
function accionAgendarCaso(caso, session) {
  var visitas = (caso && caso.visitas) || [];
  for (var i = 0; i < visitas.length; i++) {
    var f = visitas[i];
    if (bloqueoEdicionHoja(f, session)) continue;
    var decretada = !esInspeccionLugar(f) && !!String(f['INSPECCION_DECRETADA'] || '').trim();
    // Decretada sin programar: el caso tiene que poder montar la inspección
    // (inspeccionDelCaso); si hay una visita iniciada, no se agenda.
    if (decretada) {
      var pl = inspeccionDelCaso(visitas, session);
      if (pl && pl.puede === false) return { f: f, accion: '', motivo: pl.motivo || bloqueoEdicionHoja(f, session) };
    }
    var e = estadoVisitaAgenda(f);
    var asignada = !decretada && (e === 'ASIGNADO' || e === 'ASIGNADA');
    return { f: f, accion: asignada ? 'mover' : 'agendar', motivo: '' };
  }
  var ult = (caso && caso.ultima) || visitas[0] || null;
  return { f: ult, accion: '', motivo: ult ? bloqueoEdicionHoja(ult, session) : '' };
}

// Qué falta para guardar la fila, en el orden en que se pide.
function faltaGuardadoHoja(f, cambio) {
  var c = cambio || {};
  if (!c.fecha) return 'fecha';
  if (!c.inspector) return 'inspector';
  if (esInspeccionHoja(f) && !c.hora) return 'hora';
  return '';
}

// El pedido para guardar la fila con `cambio` = { fecha, inspector, hora }.
// `datos` (BD entera) y `session` deciden el modo de una inspección, igual que la
// Agenda (inspeccionDelCaso). → { payload, deshacer } o { falta } o { bloqueo }.
// `deshacer` es el pedido inverso (null en las inspecciones: se cambian en su
// celda o se devuelven a «Por programar»).
function planGuardadoHoja(f, cambio, datos, session) {
  var bloqueo = bloqueoEdicionHoja(f, session);
  if (bloqueo) return { bloqueo: bloqueo };
  var falta = faltaGuardadoHoja(f, cambio);
  if (falta) return { falta: falta };
  var rad = String(f['RADICADO'] || '');
  if (esInspeccionHoja(f)) {
    var plan = esInspeccionLugar(f)
      ? { modo: 'reprogramar', fila: f._idx, radicado: rad,
          actual: { fecha: f['FECHA ASIGNACION VISITA'] || '', hora: horaProgramadaDe(f) } }
      : inspeccionDelCaso(visitasDelLugar(datos || [], f), session);
    if (!plan || plan.puede === false) return { bloqueo: (plan && plan.motivo) || 'No se puede programar esta inspección.' };
    var pc = plan.actual
      ? ((parsearFecha(plan.actual.fecha) ? formatearFecha(parsearFecha(plan.actual.fecha)) : '') + ' ' + (plan.actual.hora || '')).trim()
      : '';
    return {
      payload: { accion: 'programarInspecciones', items: [{ modo: plan.modo, fila: plan.fila,
        radicadoConocido: plan.radicado || rad, inspector: cambio.inspector, fecha: cambio.fecha,
        hora: cambio.hora, expediente: _expedienteCambio(cambio), programadaConocida: pc }] },
      deshacer: null
    };
  }
  return planAsignacionVisita(f, cambio);
}

// Quitar la asignación de una visita ASIGNADA (vuelve a PENDIENTE), desde el
// menú de su celda Fecha: sirve de «Deshacer» cuando el aviso ya se fue.
// `vio` = lo que se ve de la fila (por defecto, lo de la BD). Deshacer = volver
// a asignarla igual. → { payload, deshacer } o null si no está asignada.
function planQuitarAsignacionHoja(f, vio) {
  if (!f || esInspeccionHoja(f)) return null;
  var v = vio || conocidoDeFila(f);
  var e = estadoVisitaAgenda(f, v);
  if ((e !== 'ASIGNADO' && e !== 'ASIGNADA') || !v.visitador) return null;
  return planAsignacionVisita(f, { quitar: true }, v);
}

// ¿Los datos de la fila ya traen lo que se guardó? (`cambio` = { fecha,
// inspector, hora }; inspector '' = se quitó la asignación). Mientras no, la
// pantalla sigue mostrando lo guardado: un refresco con la copia de antes no
// debe hacer que la fila «vuelva» a verse como estaba.
function filaRefleja(f, cambio) {
  if (cambio && cambio.cancelada) return !f || _normEstadoVisitaBD(f['ESTADO VISITA'] || '') === 'CANCELADO';
  if (!f || !cambio) return false;
  var e = estadoVisitaAgenda(f);
  var asignada = e === 'ASIGNADO' || e === 'ASIGNADA';
  if (!cambio.inspector) return !asignada || (!esInspeccionLugar(f) && !!String(f['INSPECCION_DECRETADA'] || '').trim());
  if (!asignada) return false;
  if (_primerNombreInsp(primerVisitador(visitadoresBD(f))) !== _primerNombreInsp(cambio.inspector)) return false;
  if (formatearFecha(f['FECHA ASIGNACION VISITA'] || '') !== cambio.fecha) return false;
  if (cambio.hora && horaAudienciasMin(horaProgramadaDe(f)) !== horaAudienciasMin(cambio.hora)) return false;
  return true;
}

// Los datos con lo que se está guardando ya aplicado (Semana de la hoja
// Visitas): una tarjeta que se arrastra queda en su nuevo día e inspector
// apenas se suelta, sin esperar el refresco. `ov` = { fila: { fecha,
// inspector, hora, estado } }; solo cuentan 'guardando' y 'ok' (lo «a medias»
// y la propuesta no se han guardado). inspector '' = asignación quitada.
function aplicarCambiosHoja(datos, ov, forCapacity) {
  var hay = ov && Object.keys(ov).some(function (k) { return ov[k].estado === 'guardando' || ov[k].estado === 'ok'; });
  if (!hay) return datos || [];
  var reservations = [];
  var rows = (datos || []).map(function (f) {
    var o = f && ov[f._idx];
    // No cambiar la visita completada que dio origen a una inspección nueva.
    // Reservar su cupo solo para el cálculo hasta recibir la nueva fila de BD.
    if (o && o.createsRow) {
      if (forCapacity && !(o.createdId && datos.some(function (row) { return row._idx === o.createdId; }))) {
        reservations.push({ 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': o.inspector,
          'FECHA ASIGNACION VISITA': o.fecha, DILIGENCIA: 'INSPECCIÓN AL LUGAR', HORA_PROGRAMADA: o.hora });
      }
      return f;
    }
    if (forCapacity && o && o.estado === 'guardando') {
      if (o.cancelada || !o.inspector) return f;
      // Hasta confirmar un traslado también se conserva el cupo de origen.
      if (!cargaDiaInspector([f], o.fecha, o.inspector)) reservations.push(f);
    }
    if (o && o.cancelada && (o.estado === 'guardando' || o.estado === 'ok')) return null;
    if (!o || (o.estado !== 'guardando' && o.estado !== 'ok') || o.fecha === undefined) return f;
    var c = Object.assign({}, f);
    if (!o.inspector) {
      c['ESTADO VISITA'] = 'PENDIENTE'; c['VISITADOR(ES)'] = ''; c['FECHA ASIGNACION VISITA'] = '';
      return c;
    }
    var e = _normEstadoVisitaBD(f['ESTADO VISITA'] || '');
    if (e !== 'INICIADO' && e !== 'INICIADA') c['ESTADO VISITA'] = 'ASIGNADO';
    c['VISITADOR(ES)'] = o.inspector;
    c['FECHA ASIGNACION VISITA'] = o.fecha;
    if (o.hora && esInspeccionHoja(f)) { c.HORA_PROGRAMADA = o.hora; if (!esInspeccionLugar(f)) c.DILIGENCIA = 'INSPECCIÓN AL LUGAR'; }
    return c;
  }).filter(Boolean);
  return rows.concat(reservations);
}

// Vista «Todas» de la hoja Visitas: lo programado de `desde` en adelante, en
// cualquier fecha (asignadas e iniciadas), por fecha y hora. Mismo renglón que
// filasProgramadasHoja.
function filasProgramadasDesdeHoja(datos, desde) {
  var d0 = _soloFecha(desde instanceof Date ? desde : (parsearFecha(desde) || new Date()));
  var out = [];
  (datos || []).forEach(function (f) {
    if (!f) return;
    var e = estadoVisitaAgenda(f);
    var est = (e === 'ASIGNADO' || e === 'ASIGNADA') ? 'asignada' : (e === 'INICIADO' || e === 'INICIADA') ? 'iniciada' : '';
    if (!est) return;
    var d = fechaAgendaVisita(f);
    if (!d || d < d0) return;
    var caso = casoDeVisitaAudiencias(f);
    out.push({ fecha: formatearFecha(d), _t: d.getTime(), inspector: primerVisitador(visitadoresBD(f)),
      tipo: esInspeccionLugar(f) ? 'inspeccion' : 'visita', hora: esInspeccionLugar(f) ? horaProgramadaDe(f) : '',
      estado: est, f: f, direccion: caso.direccion, barrio: caso.barrio, comuna: claveComunaAgenda(f['COMUNA']) });
  });
  return out.sort(function (a, b) {
    return a._t - b._t || (horaAudienciasMin(a.hora) || 0) - (horaAudienciasMin(b.hora) || 0);
  });
}

// Lista de la Agenda (modo «Lista» de la hoja Visitas, 2026-12-09): TODO lo
// programado — asignadas, iniciadas y completadas, las anteriores incluidas —
// de la más antigua a la más nueva y por hora dentro del día. Mismo renglón
// que filasProgramadasDesdeHoja (que sigue exportada para las pruebas).
function filasListaAgenda(datos) {
  var out = [];
  (datos || []).forEach(function (f) {
    if (!f) return;
    var e = estadoVisitaAgenda(f);
    var est = (e === 'ASIGNADO' || e === 'ASIGNADA') ? 'asignada'
      : (e === 'INICIADO' || e === 'INICIADA') ? 'iniciada'
      : (e === 'COMPLETADO' || e === 'COMPLETADA') ? 'completada' : '';
    if (!est) return;
    var d = fechaAgendaVisita(f);
    // Una fecha que no se puede ubicar en un día (año mal escrito en filas
    // viejas de V2) no entra: rompía el orden y la Lista no abría en hoy.
    if (!d || isNaN(d.getTime()) || d.getFullYear() < 2000 || d.getFullYear() > 2100) return;
    if (!parsearFecha(formatearFecha(d))) return;
    var caso = casoDeVisitaAudiencias(f);
    out.push({ fecha: formatearFecha(d), _t: d.getTime(), inspector: primerVisitador(visitadoresBD(f)),
      tipo: esInspeccionLugar(f) ? 'inspeccion' : 'visita', hora: esInspeccionLugar(f) ? horaProgramadaDe(f) : '',
      estado: est, f: f, direccion: caso.direccion, barrio: caso.barrio, comuna: claveComunaAgenda(f['COMUNA']) });
  });
  return out.sort(function (a, b) {
    return a._t - b._t || (horaAudienciasMin(a.hora) || 0) - (horaAudienciasMin(b.hora) || 0);
  });
}

// Índice del renglón donde arranca la lista: el primero de hoy o, si hoy no
// tiene nada, el primero posterior; si todo es anterior, el último (la caja
// se pega al final, que es lo más cercano a hoy). Lista vacía → -1.
function indiceHoyListaAgenda(rows, hoyTxt) {
  var h = parsearFecha(hoyTxt);
  if (!h) return -1;
  for (var i = 0; i < (rows || []).length; i++) {
    var d = parsearFecha(rows[i].fecha);
    if (d && d.getTime() >= h.getTime()) return i;
  }
  return (rows || []).length - 1;
}

// La Lista con todos los días (2026-12-09, decisión del usuario): entre el
// lunes de la semana anterior y el viernes de la semana siguiente (o el último
// día con algo, si va más lejos), cada día de lunes a viernes sale aunque no
// tenga nada: un renglón { vacio: true, fecha, festivo }. Más atrás solo salen
// los días con algo (la historia vieja no se llena de días vacíos).
// Filtros de la Agenda de visitas (Lista, Semana y Mes; 2026-12-09, decisión
// del usuario). `filtro` = { estado, inspector }; vacío = todos.
//   estado: 'asignada' (también la inspección programada), 'iniciada',
//           'completada' o 'inspeccion' (solo inspecciones al lugar).
//   inspector: nombre completo; casa con el primero de VISITADOR(ES).
function pasaFiltroAgenda(f, filtro) {
  if (!f) return false;
  var est = (filtro && filtro.estado) || '', ins = (filtro && filtro.inspector) || '';
  if (est) {
    if (est === 'inspeccion') { if (!esInspeccionLugar(f)) return false; }
    else {
      var e = estadoVisitaAgenda(f);
      var k = (e === 'ASIGNADO' || e === 'ASIGNADA') ? 'asignada'
        : (e === 'INICIADO' || e === 'INICIADA') ? 'iniciada'
        : (e === 'COMPLETADO' || e === 'COMPLETADA') ? 'completada' : '';
      if (k !== est) return false;
    }
  }
  if (ins && String(primerVisitador(visitadoresBD(f)) || '').toUpperCase().trim() !== String(ins).toUpperCase().trim()) return false;
  return true;
}
function hayFiltroAgenda(filtro) { return !!(filtro && (filtro.estado || filtro.inspector)); }

function conDiasVaciosLista(rows, hoyTxt, anclaFecha) {
  var lista = rows || [];
  var h = parsearFecha(hoyTxt);
  if (!h) return lista.slice();
  var lunes = new Date(h.getFullYear(), h.getMonth(), h.getDate() - ((h.getDay() + 6) % 7));
  var desde = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() - 7);
  var hasta = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + 11);
  var hay = {};
  lista.forEach(function (r) {
    var d = parsearFecha(r.fecha);
    if (!d) return;
    hay[formatearFecha(d)] = true;
    if (d.getTime() > hasta.getTime()) hasta = d;
  });
  var vacios = [];
  // La Semana puede abrir un día vacío fuera del intervalo habitual.
  var ancla = parsearFecha(anclaFecha);
  if (ancla && (ancla < desde || ancla > hasta) && !hay[formatearFecha(ancla)]) {
    vacios.push({ vacio: true, fecha: formatearFecha(ancla), festivo: !esDiaHabil(ancla), _t: ancla.getTime() });
  }
  for (var d = new Date(desde); d.getTime() <= hasta.getTime(); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    if (d.getDay() === 0 || d.getDay() === 6) continue;
    var t = formatearFecha(d);
    if (!hay[t]) vacios.push({ vacio: true, fecha: t, festivo: !esDiaHabil(d), _t: d.getTime() });
  }
  if (!vacios.length) return lista.slice();
  if (ancla) vacios.sort(function (a, b) { return a._t - b._t; });
  var out = [], i = 0;
  lista.forEach(function (r) {
    var d = parsearFecha(r.fecha);
    if (d) { while (i < vacios.length && vacios[i]._t < d.getTime()) out.push(vacios[i++]); }
    out.push(r);
  });
  while (i < vacios.length) out.push(vacios[i++]);
  return out;
}

// Expediente que acompaña un guardado (panel «Agendar / Mover», 2026-12-02):
// solo números, hasta 6; vacío no borra el que ya tenga (el backend lo ignora).
function _expedienteCambio(cambio) {
  return limpiarExpediente(cambio && cambio.expediente);
}
// Lo tecleado en una casilla de expediente: hasta 6 dígitos y una letra al final si la lleva (331A).
function limpiarExpediente(txt) {
  var m = /^\d{1,6}[A-Z]?/.exec(String(txt == null ? '' : txt).toUpperCase().replace(/[^0-9A-Z]+/g, '').replace(/^[A-Z]+/, ''));
  return m ? m[0] : '';
}

// Devolver y cancelar solo se admiten antes de iniciar la inspección.
function isUnstartedInspection(row) {
  if (!esInspeccionLugar(row)) return false;
  var status = _normEstadoVisitaBD(row['ESTADO VISITA'] || '');
  return status === 'ASIGNADO' || status === 'ASIGNADA' || !!_PENDIENTE_BUSCAR[status];
}

// Cancelar una inspección al lugar programada (Programación, 2026-12-02; antes
// solo la Agenda). Misma acción y control que la Agenda: `cancelarInspeccion`
// con la fecha y hora que se vieron. → pedido o null si no es una inspección viva.
function planCancelarInspeccionHoja(f) {
  if (!isUnstartedInspection(f)) return null;
  var d = parsearFecha(f['FECHA ASIGNACION VISITA'] || '');
  var hora = horaProgramadaDe(f);
  var fecha = d ? formatearFecha(d) : String(f['FECHA ASIGNACION VISITA'] || '').trim();
  return { accion: 'cancelarInspeccion', fila: f._idx, radicadoConocido: String(f['RADICADO'] || '').trim(),
    idVisita: String(f['ID_VISITA'] || ''), programadaConocida: (hora ? fecha + ' ' + hora : fecha).trim() };
}

// Pedido para devolver una inspección programada a «Por programar» (backend @174).
function planDevolverInspeccionHoja(f) {
  if (!isUnstartedInspection(f)) return null;
  var d = parsearFecha(f['FECHA ASIGNACION VISITA'] || '');
  return { accion: 'devolverInspeccion', fila: f._idx, radicadoConocido: String(f['RADICADO'] || ''),
    idVisita: String(f['ID_VISITA'] || ''),
    programadaConocida: ((d ? formatearFecha(d) : '') + ' ' + horaProgramadaDe(f)).trim() };
}

// Los días que ofrece la celda Fecha: los próximos `n` días hábiles desde `hoy`
// (incluido, si es hábil), con su zona; el de la zona de la fila primero.
//   → [{ fecha, dia, zona, suZona }]
function opcionesFechaHoja(f, hoy, n) {
  var d = _soloFecha(hoy || new Date());
  var g = f ? diaGrupoInspeccion(f) : null;
  var out = [];
  for (var i = 0; i < 40 && out.length < (n || 10); i++) {
    if (esDiaHabil(d)) {
      out.push({ fecha: formatearFecha(d), dia: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][d.getDay()] + ' ' + d.getDate(),
        zona: textoZonaDia(zonaDelDia(d), true), suZona: !!g && d.getDay() === g });
    }
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  }
  return out.filter(function (o) { return o.suZona; }).concat(out.filter(function (o) { return !o.suZona; }));
}

// «Otro día…» del panel Agendar/Mover y de la celda Fecha (2026-12-15,
// decisión del usuario): una fecha del calendario, más allá de los días que se
// ofrecen. Mismas reglas que esos días: de hoy en adelante y hábil (ni fin de
// semana ni festivo), y como mucho a un año. `iso` = 'AAAA-MM-DD' del
// <input type="date">. → { fecha, dia, zona, suZona } (la forma de
// opcionesFechaHoja, con el mes en `dia`) o { error }.
var DIAS_MAX_OTRO_DIA_HOJA = 366;
var _MESES_CORTOS_HOJA = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function opcionFechaLibreHoja(f, iso, hoy) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
  if (!m) return { error: 'Elige una fecha.' };
  var d = new Date(+m[1], +m[2] - 1, +m[3]);
  if (d.getFullYear() !== +m[1] || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) return { error: 'Esa fecha no existe.' };
  var h = _soloFecha(hoy || new Date());
  var fecha = formatearFecha(d);
  if (d < h) return { error: 'El ' + fecha + ' ya pasó.' };
  if (Math.round((d - h) / 86400000) > DIAS_MAX_OTRO_DIA_HOJA) return { error: 'Elige una fecha dentro del próximo año.' };
  if (!esDiaHabil(d)) return { error: 'El ' + fecha + ' no es día hábil.' };
  var g = f ? diaGrupoInspeccion(f) : null;
  return { fecha: fecha,
    dia: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][d.getDay()] + ' ' + d.getDate() + ' ' + _MESES_CORTOS_HOJA[d.getMonth()] +
      (d.getFullYear() !== h.getFullYear() ? ' ' + d.getFullYear() : ''),
    zona: textoZonaDia(zonaDelDia(d), true), suZona: !!g && d.getDay() === g };
}

// Una inspección al lugar no se guarda en un día que ya pasó: el servidor lo
// rechaza (programarInspecciones) aunque solo se cambie el inspector o el
// expediente. Las visitas sí admiten fecha anterior.
//   → motivo para mostrar, o '' si la fecha sirve (o no hay fecha).
function fechaVencidaInspeccionHoja(f, fecha, hoy) {
  var d = esInspeccionHoja(f) && fecha ? parsearFecha(fecha) : null;
  if (!d || _soloFecha(d) >= _soloFecha(hoy || new Date())) return '';
  return 'El ' + formatearFecha(d) + ' ya pasó: elige otro día.';
}

// 'DD/MM/YYYY' → 'AAAA-MM-DD' para el value de un <input type="date">; '' si no se lee.
function isoDeFechaHoja(fecha) {
  var d = fecha instanceof Date ? fecha : parsearFecha(fecha);
  if (!d) return '';
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

// Horas de inspección ocupadas por `inspector` el día `fecha` (otras filas:
// `excepto` es la propia, que al reprogramar no se ocupa a sí misma). Sin
// inspector, las de cualquiera («la primera hora que nadie tiene»). Las
// canceladas y las reiteradas no ocupan hora (2026-12-17: mismo criterio que
// los días sugeridos, sugerenciasInspeccion).
function horasOcupadasHoja(datos, fecha, inspector, excepto) {
  var yo = _primerNombreInsp(inspector);
  var out = {};
  (datos || []).forEach(function (x) {
    if (!x || x === excepto || !esInspeccionLugar(x)) return;
    if (formatearFecha(x['FECHA ASIGNACION VISITA'] || '') !== fecha) return;
    if (!inspeccionOcupaHora(x)) return;
    if (yo && _primerNombreInsp(primerVisitador(visitadoresBD(x))) !== yo) return;
    out[horaAudienciasMin(horaProgramadaDe(x))] = true;
  });
  return out;
}

// ¿La inspección `x` ocupa su hora? No la hecha (COMPLETADO), ni la
// cancelada, ni la reiterada (el caso siguió en otro radicado). Es el único
// criterio de estados para horas y días: lo usan la hoja (horasOcupadasHoja)
// y las fechas sugeridas (sugerenciasInspeccion).
function inspeccionOcupaHora(x) {
  var e = _normEstadoVisitaBD((x && x['ESTADO VISITA']) || '');
  return e !== 'COMPLETADO' && e !== 'COMPLETADA' && e !== 'CANCELADO' && e !== 'REITERADO';
}

// ── Orden del día en la Semana (2026-10-22) ──────────────────────
// ORDEN_DIA = 'DD/MM/YYYY#n': el orden que el admin o el inspector le dieron a
// la visita ese día. Solo vale para ese día: si la visita cambia de día, se ignora.
function ordenDiaDe(f, fechaTxt) {
  var m = /^(\d{2}\/\d{2}\/\d{4})#(\d+)$/.exec(String((f && f['ORDEN_DIA']) || '').trim());
  return m && m[1] === fechaTxt ? parseInt(m[2], 10) : null;
}

function _puntoVisitaSemana(f) {
  var lat = normalizarCoord(f['LATITUD'], 'lat'), lon = normalizarCoord(f['LONGITUD'], 'lon');
  if (lat != null && lon != null) return { lat: lat, lon: lon };
  return puntoDesdeTextoCoord(String(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '')) || null;
}

// Orden en que se muestran (y se recorren) las visitas de un día: primero las
// ordenadas a mano, en su orden; las demás, por el recorrido más corto desde la
// Alcaldía (decisión del usuario: sin ordenar, las tarjetas van como la ruta sugerida).
// Las inspecciones al lugar van primero, por hora: tienen cita con las partes.
function ordenarVisitasDia(lista, fechaTxt) {
  var fijas = [], manual = [], resto = [];
  (lista || []).forEach(function (f) {
    (esInspeccionLugar(f) && horaProgramadaDe(f) ? fijas : ordenDiaDe(f, fechaTxt) != null ? manual : resto).push(f);
  });
  fijas.sort(function (a, b) { return horaAudienciasMin(horaProgramadaDe(a)) - horaAudienciasMin(horaProgramadaDe(b)); });
  manual.sort(function (a, b) { return ordenDiaDe(a, fechaTxt) - ordenDiaDe(b, fechaTxt); });
  var ruta = rutaMasCortaDesde(resto.map(function (f) { return { f: f, punto: _puntoVisitaSemana(f) }; }))
    .map(function (p) { return p.f; });
  return fijas.concat(manual, ruta);
}

// ═══════════════════════════════════════════════════════════════
// Inspecciones al lugar (2026-11-03, decisiones del usuario). Son una prueba
// del proceso, con fecha y hora fijas, y se vuelven visitas del caso:
// columnas DILIGENCIA, HORA_PROGRAMADA y NOTA_DILIGENCIA de BD VISITAS.
// Las agenda el despacho; la importación del Excel se hizo una sola vez y
// después se programan en la app (admin y supervisores, ProgramarInspeccion
// en ficha-visita.jsx): si el caso ya tuvo visita, va el mismo inspector; si
// no, lo elige quien programa. A veces se documentan con acta: el documento
// no cambia por ser inspección.
// Pruebas: tests/inspecciones-lugar.test.js.
// ═══════════════════════════════════════════════════════════════
function esInspeccionLugar(f) {
  return /INSPECCI[OÓ]N AL LUGAR/i.test(String((f && f['DILIGENCIA']) || ''));
}
function horaProgramadaDe(f) {
  return String((f && f['HORA_PROGRAMADA']) || '').trim();
}

// «Inspección al lugar · mié 4 · 9:00 a. m.» para la tarjeta; `sinDia` (la
// Semana, donde el día ya es la columna) lo deja en la hora. Completada: null.
function inspeccionVisitaTexto(f, opts) {
  if (!esInspeccionLugar(f)) return null;
  if (_normEstadoVisitaBD(f['ESTADO VISITA'] || '').indexOf('COMPLETAD') === 0) return null;
  opts = opts || {};
  var partes = ['Inspección al lugar'];
  if (!opts.sinDia) {
    var d = parsearFecha(f['FECHA ASIGNACION VISITA'] || '');
    if (d) {
      var ref = opts.hoy instanceof Date ? opts.hoy : (parsearFecha(opts.hoy) || new Date());
      var base = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
      var dc = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - base) / 86400000);
      partes.push(dc === 0 ? 'hoy' : dc === 1 ? 'mañana'
        : _DIAS_CORTOS[d.getDay()] + ' ' + d.getDate() + (dc < 0 || dc > 60 ? ' ' + _MESES_ES[d.getMonth()].slice(0, 3) : ''));
    }
  }
  var hora = horaProgramadaDe(f);
  // Sin a. m./p. m.: las horas de inspección van de 8 a 4 (decisión del usuario).
  if (hora) partes.push(horaCortaInspeccion(hora));
  return { texto: partes.join(' · '), nota: String(f['NOTA_DILIGENCIA'] || '').trim() };
}

// '14:30' → '2:30PM': el <input type="time"> habla HH:mm y la columna
// HORA_PROGRAMADA guarda el formato del Excel ('9:00AM').
function horaParaBD(hhmm) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm == null ? '' : hhmm).trim());
  if (!m) return '';
  var h = parseInt(m[1], 10), mi = parseInt(m[2], 10);
  if (h > 23 || mi > 59) return '';
  return (h % 12 || 12) + ':' + m[2] + (h < 12 ? 'AM' : 'PM');
}

// '2:30PM' → '14:30', para el <input type="time">. Acepta la hora sin
// AM/PM y las 12 de cada mitad del día ('12:30AM' → '00:30', '12:30PM' →
// '12:30'), que horaAudienciasMin no distingue.
function horaParaInput(hora) {
  var m = /^(\d{1,2}):(\d{2})\s*(AM|PM)?/i.exec(String(hora == null ? '' : hora).trim());
  if (!m) return '';
  var h = parseInt(m[1], 10);
  if (m[3] && m[3].toUpperCase() === 'PM' && h < 12) h += 12;
  if (m[3] && m[3].toUpperCase() === 'AM' && h === 12) h = 0;
  if (h > 23 || parseInt(m[2], 10) > 59) return '';
  return String(h).padStart(2, '0') + ':' + m[2];
}

// Primera visita realizada del caso (2026-12-17, decisión del usuario): la de
// menor número (numerarVisitasRadicado) que fue iniciada o completada y tuvo
// quién la diligenciara. Las canceladas, las reiteradas y las asignaciones sin
// diligenciar no cuentan. `visitas` = visitasDelCaso(datos, f).
//   → { inspector, nVisita, fila } | null (nadie lo ha visitado)
function primeraVisitaDelCaso(visitas) {
  var ord = numerarVisitasRadicado((visitas || []).filter(Boolean));
  for (var i = 0; i < ord.length; i++) {
    var e = _normEstadoVisitaBD(ord[i].f['ESTADO VISITA'] || '');
    if (e !== 'INICIADO' && e !== 'INICIADA' && e !== 'COMPLETADO' && e !== 'COMPLETADA') continue;
    var quien = primerVisitador(visitadoresBD(ord[i].f));
    if (!quien) continue;
    return { inspector: quien, nVisita: ord[i].n, fila: ord[i].f._idx };
  }
  return null;
}

// Qué se puede hacer con la inspección al lugar de un caso, mirando todas sus
// visitas (`visitasDelCaso(datos, f)`). La programa en la app quien ve todas
// las visitas (ProgramarInspeccion, ficha-visita.jsx); las reglas son las
// decisiones del usuario del 2026-11-03, en este orden:
//   1. sin permiso de inspecciones → puede:false, sin motivo (no se muestra nada)
//   2. hay una inspección PENDIENTE/ASIGNADA → se reprograma esa fila,
//      `actual` la precarga; el inspector es el de esa fila (se cambia solo
//      si no hubo primera visita)
//   3. hay una visita INICIADA → puede:false, se completa antes
//   4. hay una visita PENDIENTE/ASIGNADA (sin diligencia) → se monta en ella
//   5. si no → visita nueva, sobre la última del caso
// Inspector propuesto: el de la PRIMERA visita del caso (primeraVisitaDelCaso;
// hasta el 2026-12-17 primaba la última). Es una propuesta: quien agenda
// confirma o cambia (la hoja lo dice como «Primera visita: X»). Si existe →
// fijo:true (= viene del historial, no se inventa). Nada se reasigna al abrir.
// Devuelve { puede, motivo, modo: 'nueva'|'montar'|'reprogramar', fila,
// radicado, nVisita, inspector, fijo, actual: { fecha, hora } } — `fila` es
// el destino (montar/reprogramar) o el origen (nueva: la última del caso).
function inspeccionDelCaso(visitas, session) {
  var base = { puede: false, motivo: '', modo: null, fila: null, radicado: '',
    nVisita: null, inspector: '', fijo: false, actual: null };
  if (!puede('inspecciones', session)) return base;
  var lista = (visitas || []).filter(Boolean);
  if (!lista.length) return base;
  // Estado de la fila sin la caducidad de la columna A: una visita viva de un
  // radicado viejo sigue viva para el backend (no deja abrir otra al lado).
  var estadoDe = function (f) {
    var e = _normEstadoVisitaBD(f['ESTADO VISITA'] || '');
    if (e === 'COMPLETADO' || e === 'COMPLETADA') return 'COMPLETADO';
    if (_PENDIENTE_BUSCAR[e]) return 'PENDIENTE';
    if (e === 'ASIGNADO' || e === 'ASIGNADA') return 'ASIGNADO';
    if (e === 'INICIADO' || e === 'INICIADA') return 'INICIADO';
    return 'CERRADO';
  };
  var rad = function (f) { return String(f['RADICADO'] || '').trim(); };
  // En orden de visita (numerarVisitasRadicado): la última del caso y el
  // número de la nueva salen de la numeración, igual que en la gestión. Las
  // filas que no son visita (n=null) van al final y no cuentan como última.
  var ord = numerarVisitasRadicado(lista);
  var conN = ord.filter(function (x) { return x.n != null; });
  var nDe = {};
  ord.forEach(function (x) { nDe[x.f._idx] = x.n; });
  var nDeF = function (f) { return nDe[f._idx] || parseInt(f['N° VISITA'] || f['N VISITA'], 10) || 1; };
  var ultima = conN.length ? conN[conN.length - 1].f : lista[0];
  var primera = primeraVisitaDelCaso(lista);
  var inspPrevio = primera ? primera.inspector : '';

  var vivaInsp = ord.filter(function (x) {
    var e = estadoDe(x.f);
    return esInspeccionLugar(x.f) && (e === 'PENDIENTE' || e === 'ASIGNADO');
  })[0];
  if (vivaInsp) return { puede: true, motivo: '', modo: 'reprogramar', fila: vivaInsp.f._idx,
    radicado: rad(vivaInsp.f), nVisita: nDeF(vivaInsp.f),
    inspector: primerVisitador(visitadoresBD(vivaInsp.f)) || inspPrevio || '',
    fijo: !!inspPrevio,
    actual: { fecha: vivaInsp.f['FECHA ASIGNACION VISITA'] || '', hora: horaProgramadaDe(vivaInsp.f) } };

  var iniciada = ord.filter(function (x) { return estadoDe(x.f) === 'INICIADO'; })[0];
  if (iniciada) return Object.assign(base, {
    motivo: 'La visita ' + nDeF(iniciada.f) + ' está iniciada: complétala antes de programar.' });

  var viva = ord.filter(function (x) {
    var e = estadoDe(x.f);
    return e === 'PENDIENTE' || e === 'ASIGNADO';
  })[0];
  if (viva) return { puede: true, motivo: '', modo: 'montar', fila: viva.f._idx,
    // Sin visita anterior se propone a quien ya la tiene asignada.
    radicado: rad(viva.f), nVisita: nDeF(viva.f), inspector: inspPrevio || primerVisitador(visitadoresBD(viva.f)),
    fijo: !!inspPrevio, actual: null };

  var nMax = Math.max.apply(null, conN.map(function (x) { return x.n || 0; }).concat([0]));
  return { puede: true, motivo: '', modo: 'nueva', fila: ultima._idx, radicado: rad(ultima),
    nVisita: nMax + 1, inspector: inspPrevio, fijo: !!inspPrevio, actual: null };
}

// ── Día y hora sugeridos para la inspección (2026-11-03, decisiones del
// usuario): las inspecciones se agrupan por cercanía. Cada grupo de comunas
// vecinas tiene su día (lunes 1-2-3, martes 4-5-6, miércoles 7-8-9, jueves
// 10-11-12, viernes rurales; ninguna espera más de una semana) y las horas son
// 8, 9, 10, 11, 1, 2, 3 y 4, que se dicen sin a. m./p. m. (se sabe la franja).
// Es sugerencia: quien programa puede elegir otro día. En BD la hora va con
// AM/PM, el formato del Excel del despacho.
var HORAS_INSPECCION = ['8:00AM', '9:00AM', '10:00AM', '11:00AM', '1:00PM', '2:00PM', '3:00PM', '4:00PM'];
var DIAS_GRUPO_INSPECCION = { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 2, 7: 3, 8: 3, 9: 3, 10: 4, 11: 4, 12: 4, RURAL: 5 };
var ANTICIPACION_INSPECCION = 3; // días hábiles para citar a las partes

// '9:00AM' → '9:00'; '1:00PM' → '1:00'. Sin hora legible: tal cual.
function horaCortaInspeccion(hora) {
  var m = /^(\d{1,2}):(\d{2})/.exec(String(hora == null ? '' : hora).trim());
  return m ? parseInt(m[1], 10) + ':' + m[2] : String(hora || '').trim();
}

// Día de la semana (1 = lunes … 5 = viernes) que le toca a la comuna de la
// visita; null sin comuna conocida.
function diaGrupoInspeccion(f) {
  var c = String((f && f['COMUNA']) || '').trim().toUpperCase();
  var barrio = String((f && (f['BARRIO/VEREDA'] || f['BARRIO'])) || '').trim();
  if (c === 'RURAL' || c === 'VEREDA' || /^v(da|ereda)\b/i.test(barrio)) return DIAS_GRUPO_INSPECCION.RURAL;
  return DIAS_GRUPO_INSPECCION[claveComunaAgenda(c)] || null;
}

// Fechas sugeridas para la inspección del caso: las 3 próximas del día de su
// grupo, hábiles y con la anticipación mínima, cada una con cuántas
// inspecciones ocupa ya, cuántas horas libres quedan y la primera libre (del
// inspector, si se sabe; si no, de nadie). Un día sin ninguna hora libre no
// se ofrece: se busca el siguiente de la zona, hasta 3 fechas en los 60 días
// (2026-12-17: antes devolvía igual HORAS_INSPECCION[0], una hora ocupada).
// Sin comuna: las 3 próximas fechas hábiles.
//   → [{ fecha: 'DD/MM/YYYY', n, hora, libres }]
// `bloqueos` (opcional, 2026-12-09): salta los días bloqueados para ese inspector.
// `excepto` (opcional): la propia fila al reprogramar; no ocupa su hora ni
// cuenta en el día (horasOcupadasHoja).
function sugerenciasInspeccion(f, datos, inspector, hoy, bloqueos, excepto) {
  var ref = hoy instanceof Date ? hoy : (parsearFecha(hoy) || new Date());
  var dia = diaGrupoInspeccion(f);
  var d = _soloFecha(ref);
  for (var k = 0; k < ANTICIPACION_INSPECCION; k++) d = moverDiaHabil(d, 1);
  var out = [];
  for (var i = 0; i < 60 && out.length < 3; i++) {
    if (esDiaHabil(d) && (!dia || d.getDay() === dia) && !bloqueoDelDia(bloqueos, d, inspector)) {
      var fecha = formatearFecha(d);
      var ocupadas = horasOcupadasHoja(datos, fecha, inspector, excepto);
      var libres = HORAS_INSPECCION.filter(function (h) { return !ocupadas[horaAudienciasMin(h)]; });
      // Sin ninguna hora libre el día no se ofrece: sigue con el próximo de la zona.
      if (libres.length) {
        out.push({ fecha: fecha, n: _inspeccionesVivasDia(datos, fecha, excepto).length,
          hora: libres[0], libres: libres.length });
      }
    }
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  }
  return out;
}

// Inspecciones del día `fecha` que ocupan lugar (inspeccionOcupaHora), de
// cualquiera, sin la propia (`excepto`).
function _inspeccionesVivasDia(datos, fecha, excepto) {
  return (datos || []).filter(function (x) {
    return x && x !== excepto && esInspeccionLugar(x) && inspeccionOcupaHora(x) &&
      formatearFecha(x['FECHA ASIGNACION VISITA'] || '') === fecha;
  });
}

// ── Inspector propuesto para la inspección (2026-12-17, decisiones del
// usuario). La app propone; quien agenda confirma o cambia. Nada se
// reasigna al abrir. Para un seguimiento, el de la primera visita del caso;
// si ese día no está (bloqueo por vacaciones, incapacidad o lo que sea),
// otro con el criterio de la primera visita. En la primera visita del caso
// (nadie lo ha visitado), alguien del equipo disponible ese día. El motivo
// va en palabras, para decirlo en la hoja. Pruebas:
// tests/inspeccion-propuesta.test.js.
// ═══════════════════════════════════════════════════════════════

// ¿El motivo de un bloqueo es de salud (incapacidad, cita médica…)? Es texto
// libre con opciones («Vacaciones», «Incapacidad»). Si se lee a salud no se
// muestra: la app solo dice que no está ese día.
function bloqueoEsSalud(motivo) {
  return /incapacid|salud|m[eé]dic|enferm|\beps\b|licencia|hospital|cl[ií]nica|odont|terapia|psic/i
    .test(String(motivo || ''));
}

// Lo que dice la propuesta sobre el bloqueo del de la primera visita: el
// motivo si no es de salud; si lo es (o no se escribió), solo «bloqueado».
function _motivoBloqueoPropuesta(b) {
  var m = String((b && b.motivo) || '').trim();
  return !m || bloqueoEsSalud(m) ? 'bloqueado' : m;
}

// 'NIQUÍA' → 'Niquía'; 'VDA. HATO VIEJO' → 'Vda. Hato Viejo' (todas las
// palabras: titleCaseNombre corta en la segunda).
function _tituloBarrio(texto) {
  return String(texto || '').trim().split(/\s+/).map(function (p) {
    return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : '';
  }).join(' ');
}

// Quién del equipo conviene para una inspección en `f` el día `fecha`.
// Solo quienes hacen inspecciones al lugar (`equipo` = lo que devuelve
// listarInspectoresActivos; inspectoresInspeccion) y no tienen bloqueo ese
// día (bloqueoDelDia). Entre ellos: quien ya tiene algo ese día en el mismo
// barrio del caso, siempre que no pase por más de una visita al menos ocupado
// (la ruta queda junta); si nadie cumple, el menos ocupado; desempate por
// misma comuna y luego por nombre. «Algo ese día» = lo que la Agenda le
// cuenta (visitasDelDia: visitas e inspecciones asignadas o iniciadas).
// El tope diario por inspector lo resuelve cargaDiaInspector (pendiente):
// cuando exista, la carga pasa a ser la suya.
//   → { inspector, motivo } | { inspector: '', motivo: '' } (sin fecha o sin candidatos)
//   motivo: «Ya visita Niquía ese día» · «Ya tiene visitas en la comuna 8 ese
//           día» · «Tiene menos visitas ese día»
// `limite` = máximo de visitas por inspector y día (⚙ Reglas): quien ya llegó
// no se propone (2026-12-17, el tope frena al programar).
function proponerInspectorDia(f, datos, equipo, fecha, bloqueos, limite) {
  var dia = fecha ? parsearFecha(fecha) : null;
  if (!dia) return { inspector: '', motivo: '' };
  var candidatos = inspectoresInspeccion(equipo || []).map(function (i) { return i.nombre; })
    .filter(function (n) { return !bloqueoDelDia(bloqueos, fecha, n); })
    .filter(function (n) { return !limite || cargaDiaInspector(datos, fecha, n) < limite; });
  if (!candidatos.length) return { inspector: '', motivo: '' };
  var barrioTxt = String((f && (f['BARRIO/VEREDA'] || f['BARRIO'])) || '').trim();
  var barrio = claveBarrio(barrioTxt);
  var comuna = claveComunaAgenda(f && f['COMUNA']);
  var info = candidatos.map(function (n) {
    var vis = visitasDelDia(datos, dia, n, true);
    return { nombre: n, carga: vis.length,
      barrio: !!barrio && vis.some(function (x) { return claveBarrio(x['BARRIO/VEREDA'] || x['BARRIO']) === barrio; }),
      comuna: !!comuna && vis.some(function (x) { return claveComunaAgenda(x['COMUNA']) === comuna; }) };
  });
  var min = Math.min.apply(null, info.map(function (i) { return i.carga; }));
  var cerca = info.filter(function (i) { return i.barrio && i.carga <= min + 1; });
  var elegido = (cerca.length ? cerca : info).slice().sort(function (a, b) {
    return (a.carga - b.carga) || ((b.comuna ? 1 : 0) - (a.comuna ? 1 : 0)) ||
      (a.nombre < b.nombre ? -1 : a.nombre > b.nombre ? 1 : 0);
  })[0];
  return { inspector: elegido.nombre,
    motivo: elegido.barrio ? 'Ya visita ' + _tituloBarrio(barrioTxt) + ' ese día'
      : elegido.comuna ? 'Ya tiene visitas en la comuna ' + comuna + ' ese día'
      : 'Tiene menos visitas ese día' };
}

// Inspector que se propone para la inspección al lugar de `f` el día `fecha`,
// con el motivo en palabras (la hoja de decretar lo muestra bajo el
// selector). `delCaso` = visitasDelCaso(datos, f); `equipo` =
// listarInspectoresActivos. Es una propuesta: quien agenda confirma o cambia.
//   → { inspector, motivo } — inspector '' si no hay a quién proponer; el
//     motivo dice por qué (sin fecha no hay nada que decir: vacío).
//   1. El caso ya tuvo visita → su primer visitador («Hizo la primera visita»).
//      Si ese día tiene bloqueo → otro (proponerInspectorDia) y «Mauricio no
//      está ese día (Vacaciones)»; de salud, solo «(bloqueado)». Si ya no hace
//      inspecciones (inactivo o sin la casilla), otro, y se dice.
//   2. Nadie lo ha visitado → proponerInspectorDia.
function proponerInspectorInspeccion(f, delCaso, datos, equipo, fecha, bloqueos, limite) {
  var primera = primeraVisitaDelCaso(delCaso);
  if (!primera) return proponerInspectorDia(f, datos, equipo, fecha, bloqueos, limite);
  var quien = primera.inspector;
  var pila = titleCaseNombre(quien).split(' ')[0];
  var enEquipo = inspectoresInspeccion(equipo || []).filter(function (i) {
    return _primerNombreInsp(i.nombre) === _primerNombreInsp(quien);
  })[0];
  var bloqueo = fecha ? bloqueoDelDia(bloqueos, fecha, quien) : null;
  var usados = enEquipo && fecha && limite ? cargaDiaInspector(datos, fecha, enEquipo.nombre) : 0;
  var lleno = !!limite && usados >= limite;
  if (enEquipo && !bloqueo && !lleno) return { inspector: enEquipo.nombre, motivo: 'Hizo la primera visita' };
  var otro = proponerInspectorDia(f, datos, equipo, fecha, bloqueos, limite);
  var por = !enEquipo ? pila + ' hizo la primera visita, pero no hace inspecciones ahora'
    : bloqueo ? pila + ' no está ese día (' + _motivoBloqueoPropuesta(bloqueo) + ')'
    : pila + ' hizo la primera visita, pero ya tiene ' + usados + ' de ' + limite + ' ese día';
  // Sin nadie que pueda ese día se dice, y el motivo explica por qué no el de la primera visita.
  return { inspector: otro.inspector,
    motivo: fecha && !otro.inspector ? por + ' y no queda nadie disponible ese día' : por };
}

// ── Tablero de inspecciones (Agenda › Inspecciones, 2026-11-03; maqueta
// propuesta-inspecciones.html). La semana es una rejilla días × horas: cada
// día es la zona de su grupo de comunas y cada casilla, una hora. El
// componente (inspecciones-agenda.jsx) solo pinta.
function _primerNombreInsp(n) {
  return normNombreAudiencias(String(n || '').trim().split(/\s+/)[0]);
}

// Lunes de la semana de `d` (sábado y domingo saltan al lunes siguiente).
function lunesInspecciones(d) {
  var x = _soloFecha(d instanceof Date ? d : (parsearFecha(d) || new Date()));
  var dia = x.getDay();
  x.setDate(x.getDate() + (dia === 0 ? 1 : dia === 6 ? 2 : 1 - dia));
  return x;
}

// Clave del caso de una fila para las inspecciones decretadas: el radicado si
// identifica un caso (esRadicadoDeCaso, como visitasDelCaso); si no, el N° de
// orden ('ORDEN 2026-9-15'); si no, la fila sola ('FILA 12'). Antes era
// claveRadicado a secas: las filas V2 con «QUEJA VERBAL» u «OPERATIVO»
// compartían clave (decretar una marcaba todas y la bandeja mostraba una sola)
// y un caso sin radicado no salía en la bandeja.
function claveCasoInspeccion(f) {
  if (!f) return '';
  var k = claveRadicado(f['RADICADO']);
  if (k && esRadicadoDeCaso(k)) return k;
  var o = normOrdenAudiencias(ordenPoliciaDe(f));
  if (o) return 'ORDEN ' + o;
  return f._idx != null ? 'FILA ' + f._idx : '';
}

// La misma clave para una cita del bloque de Audiencias: su radicado si
// identifica un caso; si no (cita pedida por N° de orden), la de su visita.
function claveCasoInspeccionCita(filas, cita) {
  if (!cita) return '';
  var k = claveRadicado(cita.radicado);
  if (k && esRadicadoDeCaso(k)) return k;
  var f = visitaDeCitaAudiencias(filas, cita);
  if (f) return claveCasoInspeccion(f);
  var o = normOrdenAudiencias(cita.ordenPolicia);
  return o ? 'ORDEN ' + o : '';
}

// Un radicado con varios predios (2026-12-28): los dos mapas de abajo guardan además cada caso con su placa
// («radicado|placa»). `delLugarInspeccion` da lo de esa dirección, o lo de una fila que no la dice.
function claveLugarInspeccion(clave, dir) {
  var d = claveDireccionCatastro(dir);
  return clave + '|' + (d ? d.base : '');
}
function delLugarInspeccion(mapa, clave, dir) {
  if (!mapa || !clave) return undefined;
  var k = claveLugarInspeccion(clave, dir);
  return k === clave + '|' ? mapa[clave] : mapa[k] || mapa[clave + '|'];
}

// Casos (claveCasoInspeccion) con la inspección al lugar ya decretada: la fila
// de la cita en Audiencias dice «Inspección decretada» en lugar del botón.
//   → { '20261102233': '03/11/2026 · JUAN SEBASTIAN PINZON', … }
function inspeccionesDecretadas(datos) {
  var out = {};
  (datos || []).forEach(function (f) {
    var marca = String((f && f['INSPECCION_DECRETADA']) || '').trim();
    var k = marca ? claveCasoInspeccion(f) : '';
    if (!k) return;
    var kl = claveLugarInspeccion(k, _direccionDeFila(f));
    if (!out[k]) out[k] = marca;
    if (!out[kl]) out[kl] = marca;
  });
  return out;
}

// Casos (claveCasoInspeccion) con una inspección al lugar ya programada y
// viva (pendiente o asignada, con fecha): la cita en Audiencias dice
// «Inspección: jue 10/12 · 9:00 · Alejandro» en lugar de ofrecer decretarla.
//   → { '20261102233': { fecha: 'DD/MM/YYYY', hora: '9:00AM', inspector }, … }
function inspeccionesProgramadasCaso(datos) {
  var out = {};
  (datos || []).forEach(function (f) {
    if (!f || !esInspeccionLugar(f)) return;
    var e = _normEstadoVisitaBD(f['ESTADO VISITA'] || '');
    if (e !== 'ASIGNADO' && e !== 'ASIGNADA' && !_PENDIENTE_BUSCAR[e]) return;
    var d = parsearFecha(f['FECHA ASIGNACION VISITA'] || '');
    var k = claveCasoInspeccion(f);
    var kl = claveLugarInspeccion(k, _direccionDeFila(f));
    if (!k || !d || out[kl]) return;
    out[kl] = { fecha: formatearFecha(d), hora: horaProgramadaDe(f), inspector: primerVisitador(visitadoresBD(f)) };
    if (!out[k]) out[k] = out[kl];
  });
  return out;
}

// Decretar y programar en un solo paso (2026-12-02, decisión del usuario: la
// inspección se programa en la misma audiencia en que se decreta). Mismo
// pedido que la Agenda (programarInspecciones, modo de inspeccionDelCaso).
// `c` = { fecha, inspector, hora, expediente }.
//   → { payload, plan } | { falta: 'fecha'|'inspector'|'hora' } | { bloqueo }
function planDecretarYProgramar(visitas, session, c) {
  var plan = inspeccionDelCaso(visitas, session);
  if (!plan.puede) return { bloqueo: plan.motivo || 'Solo admin y supervisores programan inspecciones.' };
  var x = c || {};
  if (!x.fecha) return { falta: 'fecha' };
  if (!x.inspector) return { falta: 'inspector' };
  if (!x.hora) return { falta: 'hora' };
  var pc = '';
  if (plan.actual) {
    var d = parsearFecha(plan.actual.fecha);
    pc = ((d ? formatearFecha(d) : '') + ' ' + (plan.actual.hora || '')).trim();
  }
  return { plan: plan, payload: { accion: 'programarInspecciones', items: [{ modo: plan.modo, fila: plan.fila,
    radicadoConocido: plan.radicado, inspector: x.inspector, fecha: x.fecha, hora: x.hora,
    expediente: String(x.expediente || '').trim(), programadaConocida: pc }] } };
}

// Bandeja «Por programar»: casos con la inspección decretada en Audiencias
// (INSPECCION_DECRETADA = 'DD/MM/YYYY · Nombre') que aún no tienen hora. Un
// renglón por caso (claveCasoInspeccion), de lo más viejo a lo más nuevo.
function bandejaInspecciones(datos) {
  var vistos = {}, out = [];
  (datos || []).forEach(function (f) {
    var marca = String((f && f['INSPECCION_DECRETADA']) || '').trim();
    if (!marca) return;
    var k = claveCasoInspeccion(f);
    if (k) k = claveLugarInspeccion(k, _direccionDeFila(f));
    if (!k || vistos[k]) return;
    vistos[k] = 1;
    var p = marca.split(' · ');
    out.push({ f: f, fecha: p[0], quien: p.slice(1).join(' · ') });
  });
  out.sort(function (a, b) { return (parsearFecha(a.fecha) || 0) - (parsearFecha(b.fecha) || 0); });
  return out;
}

// ── Inspecciones y visitas no se cruzan (2026-11-09, decisión del usuario) ──
// El día con inspección al lugar es de la zona de la inspección (su grupo de
// comunas, diaGrupoInspeccion): ese día el inspector solo lleva visitas de
// esa zona, y la inspección cuenta como una visita más para la meta
// (visitasDelDia ya la cuenta). Desde 2026-11-25 NO bloquea nada (decisión
// del usuario): solo la usa «Proponer» de la Agenda (vía choqueZonaDia) para
// no sugerirle visitas de la zona del día a quien tiene inspección en otra.
// tests/inspecciones-visitas.test.js.
var ZONAS_INSPECCION_TEXTO = { 1: 'las comunas 1, 2 y 3', 2: 'las comunas 4, 5 y 6',
  3: 'las comunas 7, 8 y 9', 4: 'las comunas 10, 11 y 12', 5: 'la zona rural' };

// Motivo por el que `inspector` no puede llevar `f` el día `fecha`; '' si puede.
//   opts.inspeccion — `f` va como inspección al lugar (programarla); sin
//   indicarlo, se lee de la fila. Una inspección choca con las visitas de
//   otra zona ese día; una visita, con las inspecciones de otra zona.
// Las visitas del mismo caso no cuentan (montar la inspección sobre la visita
// asignada de ese caso no es un cruce). Inspección contra inspección tampoco:
// el tablero ya deja programar fuera de zona (urgencias) y lo marca.
function choqueZonaInspeccion(datos, inspector, fecha, f, opts) {
  var d = fecha instanceof Date ? fecha : parsearFecha(fecha);
  if (!d || !inspector || !f) return '';
  var grupo = diaGrupoInspeccion(f);
  if (!grupo) return '';
  var comoInsp = opts && opts.inspeccion != null ? !!opts.inspeccion : esInspeccionLugar(f);
  var caso = claveCasoInspeccion(f);
  var otros = visitasDelDia(datos, d, inspector).filter(function (x) {
    if (x === f || (f._idx != null && x._idx === f._idx)) return false;
    if (caso && claveCasoInspeccion(x) === caso) return false;
    if (comoInsp === esInspeccionLugar(x)) return false;
    var g = diaGrupoInspeccion(x);
    return !!g && g !== grupo;
  });
  if (!otros.length) return '';
  var quien = titleCaseNombre(inspector).split(' ')[0];
  var zona = ZONAS_INSPECCION_TEXTO[diaGrupoInspeccion(otros[0])];
  var dia = _DIAS_CORTOS[d.getDay()] + ' ' + d.getDate();
  if (comoInsp) {
    return quien + ' ya tiene ' + (otros.length === 1 ? '1 visita' : otros.length + ' visitas') +
      ' el ' + dia + ' en ' + zona + ': la inspección iría en otra zona. Mueve esas visitas o elige otro día.';
  }
  var hora = horaProgramadaDe(otros[0]);
  return quien + ' tiene inspección al lugar el ' + dia + (hora ? ' a las ' + horaCortaInspeccion(hora) : '') +
    ' en ' + zona + ': ese día solo lleva visitas de esa zona.';
}

// Por qué `inspector` no recibe visitas de la zona del día `fecha` (tiene
// una inspección al lugar en otra zona ese día); '' si las recibe. Es el
// mismo motivo que apaga su «+» en cada visita sugerida de la Agenda, dicho
// una vez para todo el día.
function choqueZonaDia(datos, inspector, fecha) {
  var z = zonaDelDia(fecha);
  if (!z) return '';
  var com = z === 5 ? 'RURAL' : (COMUNAS_ZONA_EQUIPO[z] || [])[0];
  if (!com) return '';
  return choqueZonaInspeccion(datos, inspector, fecha, { _idx: '__zona__', COMUNA: com }, { inspeccion: false });
}

// ── Agenda unificada: la semana del equipo (2026-11-09) ──
// Una sola pantalla de Agenda (agenda-semana.jsx, TASK 01–06): un renglón por
// inspector, una columna por día (lunes a viernes) y cada día es su zona para
// todo, visitas e inspecciones (maqueta propuesta-agenda-unificada.html).
// Nada se escribe hasta «Asignar»: la pantalla arma un borrador y toda la
// lógica de abajo es pura (el .jsx solo pinta). tests/agenda-semana.test.js.

// Zona del día (1 = lunes … 5 = viernes, la de DIAS_GRUPO_INSPECCION); null
// sábado y domingo. Coincide con diaGrupoInspeccion: el lunes es el día de
// las comunas 1-2-3, etc., así que la zona de un día es el grupo de su comuna.
function zonaDelDia(fecha) {
  var d = fecha instanceof Date ? fecha : parsearFecha(fecha);
  var dia = d ? d.getDay() : 0;
  return dia >= 1 && dia <= 5 ? dia : null;
}

// Comunas de cada zona: la misma regla de DIAS_GRUPO_INSPECCION vista al
// revés (día → sus comunas). La zona 5 es rural.
var COMUNAS_ZONA_EQUIPO = { 1: ['1', '2', '3'], 2: ['4', '5', '6'],
  3: ['7', '8', '9'], 4: ['10', '11', '12'] };

// Las comunas de una zona como claves de claveComunaAgenda; la 5 es ['RURAL'].
function comunasDeZonaDia(zona) {
  if (zona === 5) return ['RURAL'];
  return (COMUNAS_ZONA_EQUIPO[zona] || []).slice();
}

// «Comunas 1 · 2 · 3» … «Comunas 10 · 11 · 12», corto «C 1-2-3» … «C
// 10-11-12»; «Rural» en los dos. '' si la zona no existe (fin de semana).
function textoZonaDia(zona, corto) {
  if (zona === 5) return 'Rural';
  var cs = COMUNAS_ZONA_EQUIPO[zona];
  if (!cs) return '';
  return corto ? 'C ' + cs.join('-') : 'Comunas ' + cs.join(' · ');
}

// `datos` con el borrador aplicado: arreglo nuevo donde toda la lógica
// existente (visitasDelDia, choqueZonaInspeccion, semanaEquipo, la bandeja)
// ve el borrador como si ya estuviera en BD. No muta `datos` ni sus filas.
function datosConBorrador(datos, b) {
  var out = (datos || []).slice();
  ((b && b.items) || []).forEach(function (item) {
    if (!item || item.fila == null) return;
    var i = out.findIndex(function (f) { return f && f._idx === item.fila; });
    if (i < 0) return;
    var origen = out[i];
    if (item.tipo === 'insp') {
      // El caso sale de la bandeja: la marca de decretada se limpia en la
      // fila origen y en sus hermanas del caso.
      var caso = claveCasoInspeccion(origen);
      out = out.map(function (f) {
        if (!f) return f;
        var hermana = !!(caso && claveCasoInspeccion(f) === caso);
        if (f._idx !== item.fila && !hermana) return f;
        var copia = Object.assign({}, f, { INSPECCION_DECRETADA: '' });
        if (item.modo !== 'nueva' && f._idx === item.fila) {
          Object.assign(copia, { 'ESTADO VISITA': 'ASIGNADO', 'VISITADOR(ES)': item.inspector,
            'FECHA ASIGNACION VISITA': item.fecha, DILIGENCIA: 'INSPECCIÓN AL LUGAR',
            HORA_PROGRAMADA: item.hora || '', _borrador: true });
        }
        return copia;
      });
      // Visita nueva: fila virtual aparte ('b:' + fila); la origen queda
      // igual (sin la marca, que ya se limpió arriba).
      if (item.modo === 'nueva') {
        out.push(Object.assign({}, origen, { _idx: 'b:' + item.fila, 'ESTADO VISITA': 'ASIGNADO',
          'VISITADOR(ES)': item.inspector, 'FECHA ASIGNACION VISITA': item.fecha,
          DILIGENCIA: 'INSPECCIÓN AL LUGAR', HORA_PROGRAMADA: item.hora || '',
          INSPECCION_DECRETADA: '', _borrador: true }));
      }
      return;
    }
    if (item.tipo === 'mover') {
      var movida = Object.assign({}, origen, { 'VISITADOR(ES)': item.inspector,
        'FECHA ASIGNACION VISITA': item.fecha, _borrador: true });
      if (item.hora) movida.HORA_PROGRAMADA = item.hora;
      out[i] = movida;
      return;
    }
    // visita: la candidata PENDIENTE pasa a ASIGNADA a ese inspector ese día.
    out[i] = Object.assign({}, origen, { 'ESTADO VISITA': 'ASIGNADO',
      'VISITADOR(ES)': item.inspector, 'FECHA ASIGNACION VISITA': item.fecha, _borrador: true });
  });
  return out;
}

// La semana del equipo: un renglón por inspector, un día por columna. Cada
// día lleva su zona (zonaDelDia) y si es hábil; cada celda, lo que el
// inspector tiene ese día (visitasDelDia: la inspección cuenta para la meta).
// Los items van ordenados: inspecciones primero por hora, luego las visitas
// tal como llegan.
//   → { dias: [{ fecha, date, zona, habil }],
//       filas: [{ inspector, dias: [{ items, visitas, inspecciones, total }] }] }
// Cada item: { f, tipo: 'insp'|'visita', hora, fueraZona, nueva, estado }. Desde
// 2026-11-26 entran también las completadas del día (hechas), que cuentan
// para la meta: el día se planea con lo que ya se hizo en él.
function semanaEquipo(datos, lunes, inspectores) {
  var l = lunesInspecciones(lunes);
  var dias = [0, 1, 2, 3, 4].map(function (k) {
    var d = new Date(l.getFullYear(), l.getMonth(), l.getDate() + k);
    return { fecha: formatearFecha(d), date: d, zona: zonaDelDia(d), habil: esDiaHabil(d) };
  });
  var filas = (inspectores || []).map(function (nombre) {
    return {
      inspector: nombre,
      dias: dias.map(function (d) {
        var items = visitasDelDia(datos, d.date, nombre, true).map(function (f) {
          var g = diaGrupoInspeccion(f);
          var it = { f: f, tipo: esInspeccionLugar(f) ? 'insp' : 'visita',
            hora: horaProgramadaDe(f), fueraZona: !!g && g !== d.zona, nueva: !!f._borrador };
          it.estado = estadoItemAgenda(it);
          return it;
        });
        items.sort(function (a, b) {
          if (a.tipo !== b.tipo) return a.tipo === 'insp' ? -1 : 1;
          return a.tipo === 'insp' ? horaAudienciasMin(a.hora) - horaAudienciasMin(b.hora) : 0;
        });
        var inspecciones = items.filter(function (x) { return x.tipo === 'insp'; }).length;
        var hechas = items.filter(function (x) { return x.estado === 'completada'; }).length;
        return { items: items, inspecciones: inspecciones, visitas: items.length - inspecciones,
          hechas: hechas, total: items.length };
      }),
    };
  });
  return { dias: dias, filas: filas };
}

// «Por agendar» del día elegido: las inspecciones decretadas sin hora
// (bandejaInspecciones, las de la zona del día primero, orden estable) y las
// visitas sugeridas de la zona del día, sin las filas que el borrador ya usa
// ni los casos decretados (ya están arriba, en la bandeja: un caso decretado
// se programa como inspección, no se asigna como visita sin más).
// `datos` viene con el borrador aplicado (datosConBorrador) y `candidatas` es
// la respuesta de candidatasAgenda sobre esos mismos datos.
//   → { inspecciones: [item de bandeja], visitas: [candidata por score ↓] }
function porAgendarDia(datos, candidatas, fecha) {
  var d = fecha instanceof Date ? fecha : parsearFecha(fecha);
  var zona = zonaDelDia(d);
  var enZona = function (f) { return !!zona && diaGrupoInspeccion(f) === zona; };
  var inspecciones = bandejaInspecciones(datos).slice().sort(function (a, b) {
    return (enZona(a.f) ? 0 : 1) - (enZona(b.f) ? 0 : 1);
  });
  var usadas = {}, decretada = {};
  var decretados = inspeccionesDecretadas(datos);
  (datos || []).forEach(function (f) {
    if (!f || f._idx == null) return;
    decretada[f._idx] = !!delLugarInspeccion(decretados, claveCasoInspeccion(f), _direccionDeFila(f));
    if (f._borrador) usadas[f._idx] = true;
  });
  var visitas = [];
  ((((candidatas || {}).comunas) || [])).forEach(function (g) {
    if (!zona || !g || DIAS_GRUPO_INSPECCION[claveComunaAgenda(g.comuna)] !== zona) return;
    (g.visitas || []).forEach(function (v) {
      if (usadas[v.fila] || decretada[v.fila]) return;
      visitas.push(v);
    });
  });
  visitas.sort(function (a, b) { return b.score - a.score; });
  return { inspecciones: inspecciones, visitas: visitas };
}

// En una asignación cuentan los coasignados. Tras iniciar, solo cuenta el
// diligenciador. Las filas antiguas a veces guardan únicamente el nombre de pila.
function matchesAgendaInspector(row, inspector, assigned) {
  var name = normNombreAudiencias(inspector).replace(/\s+/g, ' ');
  if (!name) return true;
  var names = visitadoresBD(row).split(/[/,]/);
  if (!assigned) names = names.slice(0, 1);
  return names.some(function (part) {
    var other = normNombreAudiencias(part).replace(/\s+/g, ' ');
    return name === other || ((name.indexOf(' ') < 0 || other.indexOf(' ') < 0) &&
      name.split(' ')[0] === other.split(' ')[0]);
  });
}

// excepto admite la fila original, una copia o su número en la hoja.
function cargaDiaInspector(datos, fecha, inspector, excepto) {
  var date = parsearFecha(fecha);
  if (!date || !inspector) return 0;
  var rows = visitasDelDia(datos, date, inspector, true);
  if (!excepto) return rows.length;
  var id = excepto._idx || excepto;
  return rows.filter(function (row) { return row !== excepto && row._idx !== id; }).length;
}

function remainingVisits(limit, used) {
  return Math.max(0, (Number(limit) || 3) - (Number(used) || 0));
}

// Una reserva que permanece en la misma persona y día no necesita cupo
// adicional, aunque se haya reducido el máximo desde que se creó.
// El máximo no bloquea (2026-12-21, decisión del usuario): `reason` es solo el
// día bloqueado; pasar el máximo va en `aviso` y se puede asignar igual.
function agendaCapacity(rows, date, inspector, except, config) {
  var limit = Number(config && config.visitasPorInspector) || 3;
  var day = formatearFecha(parsearFecha(date));
  var used = cargaDiaInspector(rows, day, inspector);
  var free = remainingVisits(limit, used);
  var block = day && bloqueoDelDia(config && config.bloqueos, day, inspector);
  var keepsSlot = except && used && cargaDiaInspector(rows, day, inspector, except) < used;
  var reason = '', aviso = '';
  if (!keepsSlot && block) reason = textoBloqueoDia(block);
  else if (!keepsSlot && !free) aviso = titleCaseNombre(inspector.split(/\s+/)[0]) +
    ' ya tiene ' + used + ' de ' + limit + ' visitas el ' + day + '.';
  return { used: used, limit: limit, free: block ? 0 : free, reason: reason, aviso: aviso };
}

// La reasignación de una iniciada conserva su día efectivo. Al crear un
// seguimiento la fila anterior sí ocupa su propio cupo.
function assignmentCapacity(rows, row, date, inspector, config) {
  var started = row && /^INICIAD[OA]$/.test(estadoVisitaAgenda(row));
  var day = (started && fechaAgendaVisita(row)) || date;
  var names = String(inspector || '').split(/[/,]/);
  var result;
  for (var i = 0; i < names.length; i++) {
    result = agendaCapacity(rows, day, names[i].trim(), row, config);
    if (result.reason || started) break;
  }
  return result;
}

// ── Días bloqueados de la Agenda (2026-12-09, decisiones del usuario) ──
// `bloqueos` = [{ id, desde, hasta, inspector ('' = todo el equipo), motivo }],
// como los manda leerConfigAgenda. Misma regla que el backend
// (_bloqueoAgendaPara): por primer nombre, y uno del equipo gana.
function _primerNombreBloq(n) {
  return String(n || '').split('/')[0].trim().toUpperCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\s+/)[0];
}
// El bloqueo que cae en `fecha` para `inspector`, o null. Sin inspector, solo
// el del equipo.
function bloqueoDelDia(bloqueos, fecha, inspector) {
  var d = fecha instanceof Date ? fecha : parsearFecha(fecha);
  if (!d || !bloqueos || !bloqueos.length) return null;
  var t = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  var yo = _primerNombreBloq(inspector);
  var personal = null;
  for (var i = 0; i < bloqueos.length; i++) {
    var b = bloqueos[i];
    var de = parsearFecha(b.desde), a = parsearFecha(b.hasta);
    if (!de || !a || t < de.getTime() || t > a.getTime()) continue;
    if (!b.inspector) return b;
    if (yo && _primerNombreBloq(b.inspector) === yo && !personal) personal = b;
  }
  return personal;
}
// Todos los bloqueos que tocan `fecha` (el del equipo y los personales), para pintarlos.
function bloqueosDelDia(bloqueos, fecha) {
  var d = fecha instanceof Date ? fecha : parsearFecha(fecha);
  if (!d || !bloqueos || !bloqueos.length) return [];
  var t = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return bloqueos.filter(function (b) {
    var de = parsearFecha(b.desde), a = parsearFecha(b.hasta);
    return de && a && t >= de.getTime() && t <= a.getTime();
  }).sort(function (a, b) { return (a.inspector ? 1 : 0) - (b.inspector ? 1 : 0); });
}
// Texto corto para el día: 'Bloqueado · Capacitación' o 'Mauricio: Vacaciones'.
function textoBloqueoDia(b) {
  if (!b) return '';
  return b.inspector ? titleCaseNombre(String(b.inspector).split(/\s+/)[0]) + ': ' + b.motivo : 'Bloqueado · ' + b.motivo;
}

// `bloqueos` (opcional): un día bloqueado para el equipo no tiene cupo, y una
// persona bloqueada no aporta cupos libres (lo que ya tenga sigue contando).
function cuposDiaEquipo(semana, k, visitadores, meta, bloqueos) {
  var lista = visitadores || [];
  var diaK = semana && semana.dias && semana.dias[k];
  if (bloqueos && diaK) {
    lista = lista.filter(function (n) { return !bloqueoDelDia(bloqueos, diaK.fecha, n); });
  }
  var total = (Number(meta) || 3) * lista.length;
  var usados = 0, libres = 0;
  (visitadores || []).forEach(function (name) {
    var row = ((semana && semana.filas) || []).find(function (item) { return item.inspector === name; });
    var day = row && row.dias && row.dias[k];
    var used = day && day.total || 0;
    usados += used;
    if (lista.indexOf(name) >= 0) libres += remainingVisits(meta, used);
  });
  return { total: total, usados: usados, libres: libres };
}

// ── Agenda v3 (2026-11-26, decisiones del usuario; maqueta
// propuesta-agenda-audiencias-v3.html; tests/agenda-v3.test.js) ──

// Estado de una tarjeta de «El día», con el código de la Semana de Inicio:
// 'nueva' (del borrador), 'asignada', 'iniciada' o 'completada'.
function estadoItemAgenda(it) {
  if (!it) return 'asignada';
  if (it.nueva) return 'nueva';
  var e = _normEstadoVisitaBD((it.f && it.f['ESTADO VISITA']) || '');
  if (e === 'COMPLETADO' || e === 'COMPLETADA') return 'completada';
  if (e === 'INICIADO' || e === 'INICIADA') return 'iniciada';
  return 'asignada';
}

// «Más urgente» en dos grupos (decisión del usuario): primero las vencidas
// (pasaron el plazo de su prioridad, motivoPrioridad), en el orden en que
// llegan (puntaje); después el resto, de la más antigua a la más nueva (sin
// antigüedad, al final). Antes una Crítica vencida salía detrás de casos sin
// prioridad, porque la antigüedad pesa más en el puntaje.
//   → { vencidas: [candidata], resto: [candidata] }
function gruposUrgenciaAgenda(visitas) {
  var vencidas = [], resto = [];
  (visitas || []).forEach(function (v, i) {
    (motivoPrioridad(v).vencida ? vencidas : resto).push({ v: v, i: i });
  });
  resto.sort(function (a, b) {
    var da = typeof a.v.dias === 'number' ? a.v.dias : -1;
    var db = typeof b.v.dias === 'number' ? b.v.dias : -1;
    return (db - da) || (a.i - b.i);
  });
  var solo = function (x) { return x.v; };
  return { vencidas: vencidas.map(solo), resto: resto.map(solo) };
}

// «Lunes 9 de noviembre de 2026»: la fecha con año de la confirmación de una
// inspección (se le comunica a las partes; sin año se presta a errores).
function fechaLargaConAnio(fecha) {
  var d = fecha instanceof Date ? fecha : parsearFecha(fecha);
  return d ? fechaLargaAgenda(d) + ' de ' + d.getFullYear() : '';
}

// '9:00AM' → '9:00 a. m.'; '2:00PM' → '2:00 p. m.'. Sin hora legible, tal cual.
function horaLargaInspeccion(hora) {
  var m = /^\s*(\d{1,2}:\d{2})\s*([AP])\.?\s*M\.?\s*$/i.exec(String(hora || ''));
  return m ? m[1] + (m[2].toUpperCase() === 'A' ? ' a. m.' : ' p. m.') : String(hora || '').trim();
}

// «Proponer» de la Agenda: usa los cupos libres de cada visitador
// para lo más urgente, prefiriendo un barrio que ese visitador ya visita
// ese día (o el que va tomando), para que la ruta quede junta. Solo propone:
// lo propuesto va al borrador.
//   visitas    — sugeridas del día, por urgencia: [{ fila, radicado, barrio }]
//   ocupados   — { inspector: { n, barrios: ['PARÍS', …] } } lo que ya lleva
//   visitadores — en orden; quien no deba recibir (cruce de zona) no va aquí
//   → [{ fila, radicado, inspector }]
function proponerDiaAgenda(visitas, ocupados, visitadores, meta) {
  var libres = (visitas || []).slice();
  var norm = function (b) { return String(b || '').trim().toUpperCase(); };
  var out = [];
  (visitadores || []).forEach(function (n) {
    var o = (ocupados && ocupados[n]) || { n: 0, barrios: [] };
    var barrios = (o.barrios || []).map(norm);
    var faltan = remainingVisits(meta, o.n);
    while (faltan > 0 && libres.length) {
      var i = -1;
      for (var j = 0; j < libres.length; j++) {
        if (barrios.indexOf(norm(libres[j].barrio)) >= 0) { i = j; break; }
      }
      if (i < 0) i = 0;
      var v = libres.splice(i, 1)[0];
      out.push({ fila: v.fila, radicado: v.radicado, inspector: n });
      barrios.push(norm(v.barrio));
      faltan--;
    }
  });
  return out;
}

// Exportar al scope global (navegador) o CommonJS (Node, tests)
// ── Tarjeta única de visita (arquitectura 2026-10-27, decisión 1) ──
// Lo que dice cualquier tarjeta de visita de la app, siempre en el mismo
// orden: estado y tiempo → dirección → radicado · barrio · comuna → lo que
// falta → una acción. TarjetaVisita (visita-card.jsx) solo pinta.
//   opts.estado → estado ya resuelto por la pantalla (Buscar: CERRADO)
//   opts.veTodo → con el nombre corto del inspector (quien ve a todo el equipo)
//   opts.puede  → false si no puede diligenciarla: entonces no hay acción
//   opts.buscar → en las completadas, solo la fecha de visita y los identificadores
//   opts.porVisitador → se filtró por responsable o por las visitas propias
//   opts.fechaCompleta → conserva el año cuando no hay cabecera mensual
//   opts.hoy    → fecha de referencia (pruebas)
// Los días de asignada e iniciada son hábiles (los mismos de las alertas); el
// texto dice «días» a secas (decisión 2026-10-02).
var _TV_DEMORA = 5;
var _TV_ESTADO_TXT = { PENDIENTE: 'Pendiente', ASIGNADO: 'Asignada', INICIADO: 'Iniciada',
  COMPLETADO: 'Completada', CERRADO: 'Cerrada sin visita' };

// "MAURICIO RESTREPO GOMEZ" → "Mauricio R.": en la tarjeta no cabe el nombre
// completo y el apellido inicial basta para distinguir a dos.
function nombreCortoVisita(f, owner) {
  var n = titleCaseNombre(owner || primerVisitador(visitadoresBD(f)));
  if (!n) return '';
  var p = n.split(/\s+/);
  return p.length > 1 ? p[0] + ' ' + p[1].charAt(0) + '.' : p[0];
}

// «Hato Viejo · C5»; «Rural» en vereda (la dirección ya dice cuál).
function ubicacionCortaVisita(f, location) {
  if (location && location.rural) return 'Rural';
  var dir = String(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '').trim();
  var barrio = location ? location.barrio : String(f['BARRIO/VEREDA'] || f['BARRIO'] || '').trim();
  var comuna = location ? location.comuna : String(f['COMUNA'] || '').trim();
  if (/rural/i.test(comuna) || (!barrio && /^v(da|ereda)\b/i.test(dir))) return 'Rural';
  return [barrio, /^\d+$/.test(comuna) ? 'C' + comuna : comuna].filter(Boolean).join(' · ');
}

// Un solo reloj en toda la app (2026-10-28, decisión del usuario): los días
// cuentan desde la asignación y el texto dice qué cuentan, igual que Atención
// en Inicio («136 días sin iniciar»). Antes la pendiente decía «radicada hace
// 278 días» y Atención «136 días sin iniciar» para la misma visita.
function _tvDias(n, que) {
  if (n == null) return '';
  return n === 0 ? 'hoy' : n + (n === 1 ? ' día ' : ' días ') + que;
}

// «vie 18 dic» para la tarjeta; con el año si no es el de `hoy` («vie 18 dic
// 2027»). Día de la semana abreviado en minúscula, como las citas.
function fechaCortaDia(d, hoy) {
  if (!d) return '';
  var ref = hoy instanceof Date ? hoy : (parsearFecha(hoy) || new Date());
  return _DIAS_CORTOS[d.getDay()] + ' ' + d.getDate() + ' ' + _MESES_ES[d.getMonth()].slice(0, 3) +
    (d.getFullYear() !== ref.getFullYear() ? ' ' + d.getFullYear() : '');
}

function tarjetaVisita(f, opts) {
  opts = opts || {};
  var ref = opts.hoy instanceof Date ? opts.hoy : new Date();
  var estado = opts.estado || _normEstadoVisitaBD(f['ESTADO VISITA'] || f[13] || '') || 'PENDIENTE';
  if (estado === 'PENDIENTE' && pendienteAsignada(f)) estado = 'ASIGNADO';   // F06
  var dir = String(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '').trim();
  var t = { estado: estado, estadoTxt: _TV_ESTADO_TXT[estado] || estado, tiempo: '', demora: false,
    dir: dir || 'Sin dirección', dirVisible: dir ? direccionVisible(dir) : 'Sin dirección',
    ident: identificadorVisita(f), ubic: ubicacionCortaVisita(f), accion: null,
    // Iniciada: ya se fue al predio; «Cómo llegar» sigue en la ficha (2026-10-30).
    mapa: estado === 'ASIGNADO',
    inspector: opts.veTodo ? nombreCortoVisita(f) : '',
    radicada: formatearFecha(f['FECHA RADICADO'] || '') };
  var n = null;
  // Asignada para un día que todavía no llegó (asignada, o pendiente con
  // inspector): la tarjeta dice cuál en vez de «hoy», que era lo que salía
  // porque diasSinIniciar da 0 para lo futuro. Sin demora: nada está atrasado.
  var futura = (estado === 'ASIGNADO' || (estado === 'PENDIENTE' && visitadoresBD(f).length))
    ? asignacionFutura(f, ref) : null;
  if (estado === 'PENDIENTE') {
    // Sin asignación no hay reloj: la antigüedad de la PQR la dice su prioridad.
    // Sin inspector tampoco cuenta una fecha de asignación que quedó en la fila.
    // Con inspector y sin fecha de asignación (con fecha ya es ASIGNADO, F06):
    // no hay desde cuándo contar, así que no lleva reloj.
    n = null;
    t.tiempo = visitadoresBD(f).length ? 'sin fecha de asignación' : 'sin asignar';
    t.demora = n != null && n >= _TV_DEMORA;
    // Pendiente que ya tiene inspector (filas viejas, o «Iniciar» sin asignar
    // en Buscar): para él es una visita por hacer, como una asignada.
    if (visitadoresBD(f).length) { t.accion = 'Iniciar'; t.mapa = true; }
  } else if (estado === 'ASIGNADO') {
    n = diasSinIniciar(f, ref);
    t.tiempo = _tvDias(n, 'sin iniciar');
    t.demora = n != null && n >= _TV_DEMORA;
    t.accion = 'Iniciar';
  } else if (estado === 'INICIADO') {
    n = diasSinCompletar(f, ref);
    t.tiempo = _tvDias(n, 'sin completar');
    t.demora = n != null && n >= _TV_DEMORA;
    t.accion = 'Continuar';
  } else if (estado === 'COMPLETADO') {
    var fv = parsearFecha(f['FECHA DE VISITA'] || '');
    // Buscar muestra la fecha completa; el resto, con el año si no es el de
    // hoy («20 mar 2025»), como fechaCortaDia (auditoría de diseño, F13).
    if (opts.buscar || opts.fechaCompleta) t.tiempo = formatearFecha(fv) || 'Sin fecha de visita';
    else if (fv) t.tiempo = fv.getDate() + ' ' + _MESES_ES[fv.getMonth()].slice(0, 3) +
      (fv.getFullYear() !== ref.getFullYear() ? ' ' + fv.getFullYear() : '');
    if (opts.buscar) {
      t.ubic = '';
      t.radicada = '';
      if (!opts.porVisitador) t.inspector = '';
    }
    // Sin «Falta» en la completada: las de V2 tienen el acta en papel y en
    // Buscar todas salían en rojo. Los documentos se ven en la ficha.
  }
  if (futura) { t.tiempo = 'para el ' + fechaCortaDia(futura, ref); t.demora = false; }
  if (opts.puede === false) t.accion = null;
  return t;
}

// ── Mis visitas: lo pendiente (arquitectura 2026-10-27, decisión 3) ──
// A partir de los grupos de agruparMisVisitas:
//   siguiente   la primera visita asignada para HOY, en el orden de la ruta
//               del día (ordenarVisitasDia: orden a mano o recorrido desde la
//               Alcaldía), con su puesto («1 de 3»). Sin visitas hoy, null.
//   lista       el resto de lo propio por hacer y en curso, de la fecha más
//               reciente a la más antigua (sin la siguiente)
//   acompanas   las asignadas en las que figura pero que diligencia otro
// «Propia» = el primer nombre de VISITADOR(ES) es el suyo (regla del
// diligenciador); por nombre y no por rol, para que el admin también vea aparte
// lo que acompaña.
function pendientesMisVisitas(grupos, nombre, hoy) {
  var ref = hoy instanceof Date ? hoy : (parsearFecha(hoy) || new Date());
  var yo = String(nombre || '').toUpperCase().trim();
  var propia = function (x) {
    var p = primerVisitador(visitadoresBD(x.f)).toUpperCase();
    return !p || p === yo;
  };
  var hacer = ((grupos && grupos.hacer) || []).map(function (x) { return Object.assign({ tipo: 'hacer' }, x); });
  var curso = ((grupos && grupos.curso) || []).map(function (x) { return Object.assign({ tipo: 'curso' }, x); });
  var mismoDia = function (d) {
    return d && d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth() && d.getDate() === ref.getDate();
  };
  var deHoy = hacer.filter(function (x) {
    return propia(x) && mismoDia(parsearFecha(x.f['FECHA ASIGNACION VISITA'] || ''));
  });
  var ruta = ordenarVisitasDia(deHoy.map(function (x) { return x.f; }), formatearFecha(ref));
  var siguiente = ruta.length
    ? { x: deHoy.filter(function (x) { return x.f === ruta[0]; })[0], n: 1, de: ruta.length }
    : null;
  var lista = hacer.concat(curso).filter(function (x) {
    return propia(x) && !(siguiente && x.f === siguiente.x.f);
  });
  // Por fecha, la más reciente primero (decisión del usuario 2026-12-21): la
  // tarjeta ya no dice la demora, así que «Mayor demora primero» no se
  // entendía. Asignada → fecha de asignación; iniciada → fecha de visita
  // (fechaAgendaVisita). Sin fecha, al final.
  var tFecha = function (x) { var d = fechaAgendaVisita(x.f); return d ? d.getTime() : -Infinity; };
  lista.sort(function (a, b) { return tFecha(b) - tFecha(a); });
  return {
    siguiente: siguiente,
    orden: lista.length > 1 ? 'Más recientes primero' : '',
    lista: lista,
    acompanas: hacer.concat(curso).filter(function (x) { return !propia(x); }),
  };
}

// La cita de una visita para su tarjeta: «Audiencia mié 28 · 9:00 a. m.»,
// «Audiencia mañana · …», «Audiencia hoy · …». Solo de hoy en adelante;
// urgente (en rojo) a ≤3 días hábiles, la regla de las alertas. null si no hay.
var _DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
function citaVisitaTexto(f, hoy) {
  var cita = citaDeVisita(f), raw = cita.texto;
  var d = parsearFecha(raw.split(' · ')[0]);
  if (!d) return null;
  var ref = hoy instanceof Date ? hoy : (parsearFecha(hoy) || new Date());
  var base = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  var dia = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  var dc = Math.round((dia - base) / 86400000);
  if (dc < 0) return null;
  var cuando = dc === 0 ? 'hoy' : dc === 1 ? 'mañana' : _DIAS_CORTOS[dia.getDay()] + ' ' + dia.getDate();
  var hora = raw.split(' · ')[1] || '';
  var habiles = _diasHabilesEntre(base, dia);
  return {
    texto: 'Audiencia ' + cuando + (hora ? ' · ' + hora : '') + (cita.sinVerificar ? ' · sin verificar' : ''),
    urgente: habiles != null && habiles <= DIAS_ALERTA_AUDIENCIA,
  };
}

// ── Inicio: Atención (arquitectura 2026-10-27, decisión 2) ──
// Una sola lista, una tarjeta por visita: primero las audiencias a ≤3 días
// hábiles (urgentes, por cercanía) y después lo que lleva ≥5 días hábiles sin
// iniciar o sin completar, de lo más atrasado a lo menos. Reemplaza a las
// Alertas con chips, la franja «N urgentes» y «Audiencias de la semana», que
// repetían la misma visita hasta tres veces.
//   opts.veTodo    admin/supervisor: todo el equipo (o `inspector`, si eligió uno)
//   opts.miNombre  sin veTodo: regla del diligenciador y solo lo ya entregado
//   opts.inspector filtro de inspector de la Semana
// Cada ítem: { f, cat: 'urgente'|'sinIniciar'|'sinCompletar', dias, motivo } — `motivo` es lo que dice la tarjeta en lugar del tiempo.
var DIAS_DEMORA_ATENCION = 5;
function atencionInicio(datos, opts) {
  opts = opts || {};
  var ref = opts.hoy instanceof Date ? opts.hoy : new Date();
  var yo = String(opts.miNombre || '').toUpperCase();
  var entra = function (f) {
    if (opts.veTodo) return !opts.inspector || _esVisitaDe(f, opts.inspector);
    return _esVisitaDe(f, yo) && asignadaVisibleHoy(f, ref);
  };
  var vistas = {};
  var clave = function (f) { return f._idx != null ? 'i' + f._idx : 'r' + (f['RADICADO'] || ''); };
  var urgentes = audienciasProximas(datos, opts.veTodo ? (opts.inspector || '') : yo, ref)
    .filter(function (a) { return entra(a.f); })
    .map(function (a) {
      vistas[clave(a.f)] = true;
      var c = citaVisitaTexto(a.f, ref);
      return { f: a.f, cat: 'urgente', dias: a.dias, motivo: c ? c.texto : 'Audiencia próxima' };
    });
  var demoras = [];
  (datos || []).forEach(function (f) {
    if (!f || vistas[clave(f)] || !entra(f)) return;
    // Una PENDIENTE no se ha asignado: no hay a quién reclamarle la demora
    // (2026-10-30). Salvo la que ya tiene inspector y fecha de asignación, que
    // cuenta como asignada (F06, decisión del usuario 2026-12-16).
    if (_normEstadoVisitaBD(f['ESTADO VISITA'] || f[13] || '') === 'PENDIENTE' && !pendienteAsignada(f)) return;
    var si = diasSinIniciar(f, ref);
    if (si != null && si >= DIAS_DEMORA_ATENCION) {
      demoras.push({ f: f, cat: 'sinIniciar', dias: si, motivo: si + ' días sin iniciar' });
      return;
    }
    var sc = diasSinCompletar(f, ref);
    if (sc != null && sc >= DIAS_DEMORA_ATENCION) {
      demoras.push({ f: f, cat: 'sinCompletar', dias: sc, motivo: sc + ' días sin completar' });
    }
  });
  demoras.sort(function (a, b) { return b.dias - a.dias; });
  return urgentes.concat(demoras);
}

// ¿Le sale la pestaña «Mis visitas» a un admin o supervisor? Solo si figura
// como inspector en alguna visita por hacer o en curso, o en una completada
// este año (arquitectura 2026-10-27, punto 9): antes un supervisor la veía
// siempre vacía. Misma regla de pertenencia que Mis visitas (_esVisitaDe).
function tieneVisitasPropias(filas, nombre, hoy) {
  if (!String(nombre || '').trim()) return false;
  var anio = (hoy instanceof Date ? hoy : new Date()).getFullYear();
  return (filas || []).some(function (f) {
    if (!f || !visitadoresBD(f) || !_esVisitaDe(f, nombre)) return false;
    var e = _normEstadoVisitaBD(f['ESTADO VISITA'] || f[13] || '');
    if (e === 'PENDIENTE' || e === 'ASIGNADO' || e === 'INICIADO') return true;
    if (e !== 'COMPLETADO') return false;
    var d = parsearFecha(f['FECHA DE VISITA'] || '');
    return !!d && d.getFullYear() === anio;
  });
}

// Id de Drive de una foto: `listarFotosActa` lo trae; de una recién subida se
// saca del link (`.../d/<id>/view`). Una foto en cola todavía no tiene.
function idFotoDrive(f) {
  if (!f || f.pendiente) return '';
  if (f.id) return f.id;
  var m = String(f.link || '').match(/[-\w]{25,}/);
  return m ? m[0] : '';
}

// Las fotos que el visor puede mostrar (sin las que siguen en cola), con su id.
function fotosParaVisor(fotos) {
  return (fotos || []).map(function (f) {
    return Object.assign({}, f, { id: idFotoDrive(f) });
  }).filter(function (f) { return f.id; });
}

// ── Elegir fotos del registro fotográfico (2026-11-30, decisión del usuario) ──
// La plantilla del RF trae 15 tablas de 2 fotos: 30 con recuadro. Las que pasan
// van al final del documento, dos por página y sin recuadro (insertarFotosEnDoc).
// Con más de 30 en la carpeta se elige primero en una rejilla y solo se
// describen las elegidas; con 30 o menos entran todas, como antes.
var RF_FOTOS_CON_RECUADRO = 30;

function rfNecesitaElegir(total) {
  return (total || 0) > RF_FOTOS_CON_RECUADRO;
}

// Ids marcados al abrir la rejilla. `previa` = lo que ya estaba elegido (al
// volver desde el registro): se conserva lo que siga en la carpeta. Sin previa,
// con más de 30 arranca sin ninguna (tocar 30 es más rápido que quitar 75).
function rfSeleccionInicial(ids, previa) {
  ids = ids || [];
  if (previa) {
    var en = {};
    previa.forEach(function (id) { en[id] = true; });
    return ids.filter(function (id) { return en[id]; });
  }
  return rfNecesitaElegir(ids.length) ? [] : ids.slice();
}

// Shift + clic: el tramo entre `ancla` e `i` (índices en `ids`) toma el estado
// de la ancla. Devuelve la selección nueva en el orden de la carpeta.
function rfAplicarTramo(elegidas, ids, ancla, i) {
  var en = {};
  (elegidas || []).forEach(function (id) { en[id] = true; });
  var valor = !!en[ids[ancla]];
  var a = Math.min(ancla, i), z = Math.max(ancla, i);
  for (var k = a; k <= z; k++) {
    if (ids[k] == null) continue;
    if (valor) en[ids[k]] = true; else delete en[ids[k]];
  }
  return ids.filter(function (id) { return en[id]; });
}

// Fotos que pasan al registro. `lista` = todas las de la carpeta (en su orden);
// `actuales` = las del registro abierto, si se vuelve a elegir con él abierto:
// conservan su orden y el pie editado, y las recién elegidas van al final en el
// orden de la carpeta.
function rfFotosElegidas(lista, elegidas, actuales) {
  var en = {};
  (elegidas || []).forEach(function (id) { en[id] = true; });
  var salida = [], ya = {};
  (actuales || []).forEach(function (f) {
    if (en[f.id] && !ya[f.id]) { salida.push(f); ya[f.id] = true; }
  });
  (lista || []).forEach(function (f) {
    if (en[f.id] && !ya[f.id]) { salida.push(f); ya[f.id] = true; }
  });
  return salida;
}

// ── Escalera de espera (propuesta de esperas, 2026-11-04) ──────
// Los mismos peldaños para toda la app. Antes de 0,4 s no se pinta nada (una
// respuesta rápida no hace parpadear ningún indicador); desde 0,4 s se ve la
// forma (esqueleto o spinner); desde 3 s se dice qué se espera; desde 10 s,
// que la señal está lenta. El tope lo pone api.js (20 o 45 s): ahí manda el
// error de cada pantalla.
// Una pestaña que se abre antes de saber la dirección (después, el navegador la
// bloquea) no se deja en blanco: dice qué se está buscando.
function escribirEnPestana(w, texto) {
  try {
    if (!w || !w.document || !w.document.body) return;
    var doc = w.document, vp = doc.createElement('meta'), p = doc.createElement('p');
    vp.name = 'viewport'; vp.content = 'width=device-width, initial-scale=1';
    doc.head.appendChild(vp);
    doc.title = texto;
    p.textContent = texto;
    p.setAttribute('role', 'status');
    p.style.cssText = 'font:600 17px system-ui,sans-serif;color:#15140F;text-align:center;margin:30vh 24px 0';
    doc.body.appendChild(p);
  } catch (e) { /* pestaña ajena o bloqueada */ }
}
var ESPERA_PELDANOS = { forma: 400, dice: 3000, lenta: 10000 };
function escalonEspera(ms) {
  var t = Number(ms) || 0;
  if (t >= ESPERA_PELDANOS.lenta) return 'lenta';
  if (t >= ESPERA_PELDANOS.dice) return 'dice';
  if (t >= ESPERA_PELDANOS.forma) return 'forma';
  return 'nada';
}

// ── Reporte mensual de evidencias (Admin › Evidencias, 2026-11-04) ──
// Cada mes se entregan carpetas de visitas COMPLETADAS con acta y registro
// fotográfico, normalmente 4 y de las más representativas: con orden de
// suspensión. Decisiones del usuario (2026-11-04): el mes es el de FECHA DE
// VISITA; si no hay 4 con suspensión se completa con otras; solo ADMIN.
// Aquí se decide qué visita puede ir y en qué orden se sugieren; el backend
// (generarReporteEvidencias) vuelve a validar y copia los PDF a Drive.
var EVIDENCIAS_POR_MES = 4;
var EVIDENCIAS_MAX = 8;   // mismo tope que MAX_VISITAS_REPORTE_EVIDENCIAS del backend

// 'YYYY-MM' de una fecha.
function claveMesEvidencias(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

// 'YYYY-MM' → 'Octubre 2026'.
function nombreMesEvidencias(clave) {
  var m = /^(\d{4})-(\d{2})$/.exec(String(clave || ''));
  if (!m) return String(clave || '');
  var nom = _MESES_ES[parseInt(m[2], 10) - 1] || '';
  return nom.charAt(0).toUpperCase() + nom.slice(1) + ' ' + m[1];
}

// Los últimos `n` meses (el actual primero), como claves 'YYYY-MM'.
function mesesRecientesEvidencias(hoy, n) {
  var ref = hoy instanceof Date ? hoy : new Date();
  var out = [];
  for (var i = 0; i < (n || 12); i++) {
    out.push(claveMesEvidencias(new Date(ref.getFullYear(), ref.getMonth() - i, 1)));
  }
  return out;
}

// Mes del reporte por defecto: el anterior (el reporte se pasa a mes cerrado).
function mesPorDefectoEvidencias(hoy) {
  var ref = hoy instanceof Date ? hoy : new Date();
  return claveMesEvidencias(new Date(ref.getFullYear(), ref.getMonth() - 1, 1));
}

// Dirección para comparar (misma dirección escrita distinto = una sola).
function _dirEvid(f) {
  return String(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '').trim();
}
function _claveDirEvid(dir) {
  return normalizarDireccion(dir).toUpperCase().replace(/[^A-Z0-9]+/g, '');
}

// Nivel de la visita para el reporte (lo que más pesa): 3 suspensión con
// orden de policía, 2 suspensión sin orden, 1 orden sin suspensión, 0 nada.
function _nivelEvid(susp, orden) {
  return susp && orden ? 3 : susp ? 2 : orden ? 1 : 0;
}

// Una visita evaluada para el mes `mes` ('YYYY-MM'); null si no es de ese
// mes o no está completada. `dirsReportadas` = { claveDir: 'YYYY-MM' } de
// reportes de OTROS meses.
function evaluarEvidencia(f, mes, dirsReportadas) {
  if (!f || estadoBuscarDe(f) !== 'COMPLETADO') return null;
  var fv = parsearFecha(f['FECHA DE VISITA'] || '');
  if (!fv || claveMesEvidencias(fv) !== mes) return null;
  var dir = _dirEvid(f);
  var susp = String(f['SUSPENSION DE LA OBRA'] || '').trim().toUpperCase() === 'SI';
  var orden = ordenPoliciaDe(f);
  var infr = _infraccionSoloCatalogo(f['TIPO DE INFRACCION']).split(' | ').filter(Boolean);
  var faltas = [];
  if (!(f['LINK_PDF_ACTA'] || f['LINK_XLSX_ACTA'])) faltas.push('Acta');
  if (!f['LINK_REGISTRO_FOTOS']) faltas.push('Registro fotográfico');
  var claveDir = _claveDirEvid(dir);
  var yaEn = (claveDir && dirsReportadas && dirsReportadas[claveDir]) || '';
  // Puntos de desempate dentro del mismo nivel.
  var extra = 0, motivos = [];
  if (susp && orden) motivos.push('Suspensión · orden ' + orden);
  else if (susp) motivos.push('Suspensión sin N° de orden');
  else if (orden) motivos.push('Orden ' + orden + ' sin suspensión');
  if (orden && f['LINK_ORDEN_POLICIA']) { extra += 10; motivos.push('Orden escaneada'); }
  if (infr.length) { extra += 10; motivos.push(infr[0].replace(/:.*/, '') + (infr.length > 1 ? ' +' + (infr.length - 1) : '')); }
  if (yaEn) { extra -= 15; motivos.push('Dirección ya reportada en ' + nombreMesEvidencias(yaEn)); }
  return {
    clave: String(f['ID_VISITA'] || '').trim() || ('fila-' + f._idx),
    f: f,
    rad: String(f['RADICADO'] || '').trim(),
    dir: dir, claveDir: claveDir,
    fv: fv,
    ins: primerVisitador(visitadoresBD(f)).toUpperCase(),
    com: claveComunaAgenda(f['COMUNA']),
    susp: susp, orden: orden,
    nivel: _nivelEvid(susp, orden),
    extra: extra,
    motivos: motivos,
    faltas: faltas,
    elegible: faltas.length === 0,
  };
}

function _ordenEvid(a, b) {
  return (b.nivel - a.nivel) || (b.extra - a.extra) ||
    ((b.fv ? b.fv.getTime() : 0) - (a.fv ? a.fv.getTime() : 0)) ||
    a.rad.localeCompare(b.rad);
}

// Sugerencia de `n` visitas: el nivel manda siempre (una con suspensión le
// gana a cualquiera sin ella); dentro del nivel se prefiere variedad —otro
// inspector (−20 por cada una ya elegida suya), otra comuna (−10)— y nunca
// la misma dirección dos veces mientras haya otra opción.
function sugerirEvidencias(elegibles, n) {
  var quedan = elegibles.slice(), elegidas = [];
  var porIns = {}, porCom = {}, dirs = {};
  while (elegidas.length < (n || EVIDENCIAS_POR_MES) && quedan.length) {
    var hayDirNueva = quedan.some(function (c) { return !c.claveDir || !dirs[c.claveDir]; });
    var mejor = null, mejorVal = 0;
    quedan.forEach(function (c) {
      if (hayDirNueva && c.claveDir && dirs[c.claveDir]) return;
      var val = c.extra - 20 * (porIns[c.ins] || 0) - 10 * (porCom[c.com] || 0);
      if (!mejor || c.nivel > mejor.nivel ||
          (c.nivel === mejor.nivel && (val > mejorVal || (val === mejorVal && _ordenEvid(c, mejor) < 0)))) {
        mejor = c; mejorVal = val;
      }
    });
    elegidas.push(mejor);
    quedan.splice(quedan.indexOf(mejor), 1);
    if (mejor.ins) porIns[mejor.ins] = (porIns[mejor.ins] || 0) + 1;
    if (mejor.com) porCom[mejor.com] = (porCom[mejor.com] || 0) + 1;
    if (mejor.claveDir) dirs[mejor.claveDir] = true;
  }
  return elegidas;
}

// Candidatas del mes:
//   { elegibles: [...] (ordenadas), noElegibles: [...] (les falta acta o RF),
//     sugeridas: [clave, ...], conSuspension: n }
// `historial` = filas de REPORTES_EVIDENCIAS (leerReportesEvidencias).
function candidatasEvidencias(visitas, mes, historial, n) {
  var dirsReportadas = {};
  (historial || []).forEach(function (h) {
    var m = String(h.MES || '').trim();
    if (!m || m === mes) return;
    var k = _claveDirEvid(h.DIRECCION);
    if (k && (!dirsReportadas[k] || dirsReportadas[k] < m)) dirsReportadas[k] = m;
  });
  var todas = [];
  (visitas || []).forEach(function (f) {
    var e = evaluarEvidencia(f, mes, dirsReportadas);
    if (e) todas.push(e);
  });
  todas.sort(_ordenEvid);
  var elegibles = todas.filter(function (e) { return e.elegible; });
  return {
    elegibles: elegibles,
    noElegibles: todas.filter(function (e) { return !e.elegible; }),
    sugeridas: sugerirEvidencias(elegibles, n).map(function (e) { return e.clave; }),
    conSuspension: elegibles.filter(function (e) { return e.susp; }).length,
  };
}

// Historial (filas de REPORTES_EVIDENCIAS) agrupado por mes, el más
// reciente primero: [{ mes, nombre, fecha, por, linkCarpeta, visitas: [fila] }].
function historialEvidenciasPorMes(filas) {
  var porMes = {};
  (filas || []).forEach(function (h) {
    var m = String(h.MES || '').trim();
    if (!m) return;
    var g = porMes[m] || (porMes[m] = {
      mes: m, nombre: nombreMesEvidencias(m), fecha: h.FECHA_GENERACION || '',
      por: h.GENERADO_POR || '', linkCarpeta: h.LINK_CARPETA_MES || '', visitas: [],
    });
    g.visitas.push(h);
  });
  return Object.keys(porMes).sort().reverse().map(function (m) {
    var g = porMes[m];
    g.visitas.sort(function (a, b) { return (parseInt(a.ORDEN, 10) || 0) - (parseInt(b.ORDEN, 10) || 0); });
    return g;
  });
}

// ── Hoja impresa de Consulta norma (2026-11-09, decisión del usuario) ──
// La pantalla no se imprime: «Imprimir» arma una hoja carta con lo ya
// consultado. El mapa va como imagen fija de Google (Static Maps) con el
// contorno del predio y el pin: el mapa interactivo imprime con sus controles
// y, a veces, con cuadros sin cargar. Maqueta: propuesta-impresion-norma.html.

// Polilínea codificada de Google (puntos [lat, lon]): acorta la URL ~5 veces.
function codificarPolilinea(puntos) {
  var salida = '', pLat = 0, pLon = 0;
  function cod(v) {
    v = v < 0 ? ~(v << 1) : (v << 1);
    var s = '';
    while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; }
    return s + String.fromCharCode(v + 63);
  }
  (puntos || []).forEach(function (p) {
    var la = Math.round(p[0] * 1e5), lo = Math.round(p[1] * 1e5);
    salida += cod(la - pLat) + cod(lo - pLon);
    pLat = la; pLon = lo;
  });
  return salida;
}

// Deja como mucho `max` vértices repartidos y cierra el anillo: una URL de
// Static Maps no puede pasar de 16.384 caracteres.
function simplificarAnillo(anillo, max) {
  var a = (anillo || []).filter(function (p) { return p && isFinite(p[0]) && isFinite(p[1]); });
  max = max || 120;
  if (a.length > max) {
    var paso = a.length / max, r = [];
    for (var i = 0; i < max; i++) r.push(a[Math.floor(i * paso)]);
    a = r;
  }
  if (a.length > 1) {
    var f = a[0], u = a[a.length - 1];
    if (f[0] !== u[0] || f[1] !== u[1]) a = a.concat([f]);
  }
  return a;
}

// Metros por píxel (lógico, escala 1) en Web Mercator.
function _metrosPorPixel(lat, zoom) {
  return 156543.03392 * Math.cos(lat * Math.PI / 180) / Math.pow(2, zoom);
}

// Zoom entero que deja los puntos en ~60 % del marco; entre 15 y 20 (más
// lejos, el predio no se ve). Con un solo punto (sin contorno), 18: algo de
// cuadra alrededor para ubicarse.
function zoomMapaEstatico(puntos, anchoPx, altoPx) {
  var ps = (puntos || []).filter(function (p) { return p && isFinite(p[0]) && isFinite(p[1]); });
  if (ps.length < 2) return 18;
  var minLa = Infinity, maxLa = -Infinity, minLo = Infinity, maxLo = -Infinity;
  ps.forEach(function (p) {
    minLa = Math.min(minLa, p[0]); maxLa = Math.max(maxLa, p[0]);
    minLo = Math.min(minLo, p[1]); maxLo = Math.max(maxLo, p[1]);
  });
  var latC = (minLa + maxLa) / 2;
  var anchoM = (maxLo - minLo) * 111320 * Math.cos(latC * Math.PI / 180);
  var altoM = (maxLa - minLa) * 110574;
  for (var z = 20; z > 15; z--) {
    var mpp = _metrosPorPixel(latC, z);
    if (anchoM / mpp <= anchoPx * 0.6 && altoM / mpp <= altoPx * 0.6) return z;
  }
  return 15;
}

// Barra de escala: longitud redonda que ocupe cerca de un quinto del ancho.
function escalaMapaEstatico(lat, zoom, anchoPx) {
  var mpp = _metrosPorPixel(lat, zoom);
  var objetivo = anchoPx * 0.2 * mpp;
  var redondos = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
  var metros = redondos[0];
  redondos.forEach(function (m) { if (m <= objetivo) metros = m; });
  return { metros: metros, fraccion: (metros / mpp) / anchoPx };
}

// URL de la imagen fija: híbrido, contorno con doble trazo (tinta por fuera,
// amarillo por dentro: se lee también en blanco y negro) y el pin.
function urlMapaEstatico(o) {
  var ancho = o.ancho || 640, alto = o.alto || 590;
  var anillos = (o.anillos || []).map(function (a) { return simplificarAnillo(a, 120); })
    .filter(function (a) { return a.length >= 3; });
  var todos = [[o.lat, o.lon]];
  anillos.forEach(function (a) { todos = todos.concat(a); });
  var zoom = zoomMapaEstatico(todos, ancho, alto);
  var partes = [
    'center=' + o.lat.toFixed(6) + ',' + o.lon.toFixed(6),
    'zoom=' + zoom, 'size=' + ancho + 'x' + alto, 'scale=2', 'maptype=hybrid',
    // Sin íconos de negocios ni transporte: tapan el predio y no dicen nada de la norma.
    'style=' + encodeURIComponent('feature:poi|visibility:off'),
    'style=' + encodeURIComponent('feature:transit|visibility:off'),
  ];
  anillos.forEach(function (a) {
    var enc = codificarPolilinea(a);
    partes.push('path=' + encodeURIComponent('fillcolor:0xF2C2006B|color:0x15140FFF|weight:6|enc:' + enc));
    partes.push('path=' + encodeURIComponent('color:0xF2C200FF|weight:3|enc:' + enc));
  });
  partes.push('markers=' + encodeURIComponent('color:red|' + o.lat.toFixed(6) + ',' + o.lon.toFixed(6)));
  partes.push('key=' + encodeURIComponent(o.clave || ''));
  return {
    url: 'https://maps.googleapis.com/maps/api/staticmap?' + partes.join('&'),
    zoom: zoom,
    escala: escalaMapaEstatico(o.lat, zoom, ancho),
  };
}

// Filas de «Norma POT» con el mismo texto de la pantalla; `condiciona` marca
// lo que restringe el predio (barra de tinta en la hoja y renglón «Condiciona»).
// Capas del POT que consultarPOT no pudo leer (`fallidas`), con el nombre que
// ve el usuario. `solo`: las que esa pantalla usa.
var NOMBRES_CAPAS_POT = {
  clasificacion: 'clasificación del suelo', comuna: 'comuna', poligono: 'polígono de uso',
  proteccion: 'suelo de protección', amenaza: 'amenaza natural', retiro: 'retiro de quebrada',
  barrio: 'barrio', tratamiento: 'tratamiento urbanístico', densidad: 'franja de intensidad', drmi: 'DRMI',
};
function capaPOTFallida(r, capa) {
  return !!(r && r.fallidas && r.fallidas.indexOf(capa) >= 0);
}
function textoFallasPOT(r, solo) {
  var n = ((r && r.fallidas) || []).filter(function (c) { return !solo || solo.indexOf(c) >= 0; })
    .map(function (c) { return NOMBRES_CAPAS_POT[c] || c; });
  if (!n.length) return '';
  return 'No se pudo consultar en el POT: ' +
    (n.length > 1 ? n.slice(0, -1).join(', ') + ' y ' + n[n.length - 1] : n[0]) + '.';
}
// El valor de un dato de la norma: el del POT, `vacio` si el punto no cae en la
// capa, o «Sin consultar» si la capa no se pudo leer (no es lo mismo que «NO»).
function valorCapaPOT(r, capa, valor, vacio) {
  return valor || (capaPOTFallida(r, capa) ? 'Sin consultar' : vacio);
}

function filasNormaImpresion(r, comunaLabel) {
  if (!r) return [];
  var si = function (v) { return String(v || '').toUpperCase() === 'SI'; };
  var tratamiento = r.tratamiento || '';
  var filas = [
    { etiqueta: 'Clasificación del suelo', valor: valorCapaPOT(r, 'clasificacion', r.clasificacion, '—') },
    { etiqueta: 'Polígono uso del suelo', valor: valorCapaPOT(r, 'poligono', r.poligono, '—') },
    { etiqueta: 'Tratamiento urbanístico', valor: valorCapaPOT(r, 'tratamiento', tratamiento, '—'),
      condiciona: /^P\b|protecci/i.test(tratamiento), corto: 'Tratamiento de protección' },
    { etiqueta: 'Franja de intensidad', valor: valorCapaPOT(r, 'densidad', r.intensidad, '—') },
    { etiqueta: 'Suelo de protección',
      valor: si(r.sueloProt) ? (r.sueloProtCategoria || 'SI') : valorCapaPOT(r, 'proteccion', '', 'NO'),
      condiciona: si(r.sueloProt),
      corto: 'Suelo de protección' + (r.sueloProtCategoria ? ' (' + String(r.sueloProtCategoria).split(':')[0].trim() + ')' : '') },
    { etiqueta: 'Amenaza natural',
      valor: si(r.amenaza)
        ? (r.amenazaTipo ? r.amenazaTipo + (r.amenazaCategoria ? ' (' + r.amenazaCategoria + ')' : '') : 'SI')
        : valorCapaPOT(r, 'amenaza', '', 'NO'),
      condiciona: si(r.amenaza),
      corto: 'Amenaza' + (r.amenazaTipo ? ' por ' + String(r.amenazaTipo).toLowerCase() : '') +
        (r.amenazaCategoria ? ' (' + String(r.amenazaCategoria).toLowerCase() + ')' : '') },
    { etiqueta: 'Retiro de corrientes', valor: valorCapaPOT(r, 'retiro', r.enRetiro, 'NO'),
      condiciona: si(r.enRetiro), corto: 'Retiro de corriente' },
    { etiqueta: 'Comuna', valor: comunaLabel || '—' },
    { etiqueta: 'Barrio / vereda', valor: valorCapaPOT(r, 'barrio', r.barrioSugerido, '—') },
  ];
  if (si(r.enDRMI)) {
    filas.push({ etiqueta: 'DRMI', valor: r.drmiNombre || 'Cerro Quitasol - La Holanda',
      condiciona: true, corto: 'DRMI', ancho: true });
  }
  return filas;
}

// Un predio del Municipio es público: no se licencia ni se construye en él,
// diga lo que diga el POT. Por eso va primero en «Condiciona» y la hoja no
// puede decir que «nada restringe el predio».
var PREDIO_PUBLICO_CONSECUENCIA = 'No se licencia ni se puede construir en él.';

// Que una ficha sea del Municipio no hace público el terreno. El dígito 22 del
// NPN (condición de propiedad, IGAC) dice qué es la ficha: 0 predio no
// reglamentado en PH, 3 bien de uso público, 4 vía, 7 parque cementerio y
// 8 condominio son el TERRENO; 2 informal, 5 y 6 mejoras en terreno ajeno y
// 9 una unidad de PH no lo son. Caso real (2026-12-11): la escuela I.E. La
// Unión es una mejora (5) del Municipio en un terreno de una sociedad privada
// con 222 mejoras más; la app marcaba el lote entero «Predio público». Así
// estaban 68 terrenos de Bello (44 con mejoras del Municipio, 24 con unidades).
var CONDICION_TERRENO_NPN = '03478';
var CONDICION_MEJORA_NPN = '256';

function condicionPropiedadNPN(catastral) {
  var s = String(catastral == null ? '' : catastral).replace(/\D/g, '');
  return s.length >= 22 ? s.charAt(21) : '';
}

// Ficha que es el terreno (o sin código legible: se trata como terreno, que
// era la regla de antes y no deja pasar un predio público).
function _esFichaTerreno(r) {
  var c = condicionPropiedadNPN(r && r.catastral);
  return !c || CONDICION_TERRENO_NPN.indexOf(c) >= 0;
}

// Ficha del Municipio que hace público el terreno.
function fichaEsPublica(r) {
  return !!(r && r.municipal) && _esFichaTerreno(r);
}

// Qué tiene el Municipio en el terreno de estas fichas:
//   'publico' → el terreno es suyo (predio público);
//   'mejora'  → solo una edificación en terreno ajeno;
//   'unidad'  → solo unidades de una propiedad horizontal;
//   ''        → nada.
// `terreno` = la ficha del dueño del terreno (null si catastro no la trae).
function situacionMunicipalPredio(fichas) {
  var lista = (fichas || []).filter(Boolean);
  var munis = lista.filter(function (r) { return r.municipal; });
  var tipo = '';
  if (munis.some(fichaEsPublica)) tipo = 'publico';
  else if (munis.some(function (r) { return CONDICION_MEJORA_NPN.indexOf(condicionPropiedadNPN(r.catastral)) >= 0; })) tipo = 'mejora';
  else if (munis.length) tipo = 'unidad';
  var terreno = tipo && tipo !== 'publico'
    ? (lista.find(function (r) { return !r.municipal && _esFichaTerreno(r); }) || null)
    : null;
  return {
    tipo: tipo,
    municipales: munis.map(function (r) { return String(r.catastral); }),
    fichasMunicipio: munis,
    terreno: terreno,
  };
}

function _catastralesElegidos(elegidos) {
  if (elegidos == null || elegidos === '') return [];
  return (Array.isArray(elegidos) ? elegidos : [elegidos]).map(String);
}

// ¿Lo que se inspecciona es del Municipio? Sí si el terreno es suyo o si la
// ficha elegida (la edificación o la unidad) es la del Municipio.
function predioPublicoMunicipal(sit, elegidos) {
  if (!sit || !sit.tipo) return false;
  if (sit.tipo === 'publico') return true;
  var cats = _catastralesElegidos(elegidos);
  return sit.municipales.some(function (c) { return cats.indexOf(c) >= 0; });
}

// Aviso para pantalla y hoja impresa. nivel 'publico' = rojo (y A3 en la
// visita); 'info' = solo se informa: el predio no es público.
function avisoMunicipalPredio(sit, elegidos) {
  if (!sit || !sit.tipo) return null;
  if (sit.tipo === 'publico') {
    return { nivel: 'publico', corto: 'Predio público',
      titulo: 'Predio público del Municipio de Bello', detalle: PREDIO_PUBLICO_CONSECUENCIA };
  }
  var dueno = sit.terreno && sit.terreno.propietario
    ? 'El terreno es de ' + nombrePropio(sit.terreno.propietario) + '.'
    : 'El dueño del terreno no aparece en catastro.';
  var cats = _catastralesElegidos(elegidos);
  var elegida = sit.fichasMunicipio.find(function (r) { return cats.indexOf(String(r.catastral)) >= 0; });
  var dirs = sit.fichasMunicipio.map(function (r) { return direccionCatastroValida(r.direccion); })
    .filter(Boolean);
  var donde = dirs.length
    ? dirs.slice(0, 2).join(', ') + (dirs.length > 2 ? ' y ' + (dirs.length - 2) + ' más' : '') + '. '
    : '';
  if (sit.tipo === 'mejora') {
    if (elegida) {
      return { nivel: 'publico', corto: 'Edificación del Municipio',
        titulo: 'Edificación del Municipio de Bello',
        detalle: 'Esta edificación es del Municipio, en terreno ajeno. ' + dueno };
    }
    return { nivel: 'info', corto: '',
      titulo: 'El Municipio tiene una edificación en este terreno',
      detalle: donde + dueno + ' No es un predio público.' };
  }
  if (elegida) {
    return { nivel: 'publico', corto: 'Unidad del Municipio',
      titulo: 'Unidad del Municipio de Bello',
      detalle: 'Esta unidad es del Municipio; el resto de la propiedad horizontal no es público.' };
  }
  var n = sit.fichasMunicipio.length;
  return { nivel: 'info', corto: '',
    titulo: n === 1 ? 'El Municipio tiene una unidad en esta propiedad horizontal'
      : 'El Municipio tiene ' + n + ' unidades en esta propiedad horizontal',
    detalle: donde + 'El predio no es público.' };
}

// `municipal`: true → «Predio público»; un texto → ese rótulo (p. ej.
// «Edificación del Municipio»); falso → nada.
function condicionaNorma(filas, municipal) {
  var lista = (filas || []).filter(function (f) { return f.condiciona; })
    .map(function (f) { return f.corto; });
  if (municipal) lista.unshift(typeof municipal === 'string' ? municipal : 'Predio público');
  return lista;
}

// En un predio del Municipio, catastro trae también las fichas de quienes lo
// ocupan (poseedores, mejoras en predio ajeno). El titular real es el
// Municipio: su ficha va primero y es la que se imprime, aunque la búsqueda
// haya calzado con la de un poseedor. Solo si el TERRENO es del Municipio:
// una mejora o unidad suya no lo vuelve titular del predio.
function fichasMunicipalPrimero(fichas) {
  var lista = fichas || [];
  return lista.filter(fichaEsPublica)
    .concat(lista.filter(function (r) { return !fichaEsPublica(r); }));
}

// Catastro marca con «S.N» (sin nomenclatura) los predios sin dirección, como
// muchos del Municipio: eso no es una dirección para el encabezado de la hoja.
function direccionCatastroValida(texto) {
  var s = String(texto == null ? '' : texto).trim();
  return /^(S\s*[.\/]?\s*N\.?|SIN\s+(DIRECCI[OÓ]N|NOMENCLATURA))$/i.test(s) ? '' : s;
}

function fichaImpresionNorma(fichas, catastrales) {
  var lista = fichas || [];
  var cats = catastrales || [];
  var hallada = lista.find(function (r) { return cats.indexOf(r.catastral) >= 0; }) || null;
  var muni = lista.find(fichaEsPublica) || null;
  // Sin terreno del Municipio: la que calzó o, si no, la del terreno (no una
  // mejora cualquiera de las que ocupan el lote).
  var ficha = muni ? (hallada && fichaEsPublica(hallada) ? hallada : muni)
    : (hallada || lista.find(function (r) { return !r.municipal && _esFichaTerreno(r); }) ||
      lista.find(function (r) { return !r.municipal; }) || lista[0] || null);
  return { ficha: ficha, coincide: !!hallada && ficha === hallada, municipal: !!muni };
}

var _cuUtilsExports = {
  caseReference, caseCardLines, hearingFilters,
  conDiasVaciosLista: conDiasVaciosLista,
  pasaFiltroAgenda: pasaFiltroAgenda,
  bloqueoDelDia: bloqueoDelDia,
  bloqueosDelDia: bloqueosDelDia,
  textoBloqueoDia: textoBloqueoDia,
  hayFiltroAgenda: hayFiltroAgenda,
  comunasDeZonaDia: comunasDeZonaDia,
  filtrarPorAgendarComunas: filtrarPorAgendarComunas,
  PREDIO_PUBLICO_CONSECUENCIA: PREDIO_PUBLICO_CONSECUENCIA,
  condicionPropiedadNPN: condicionPropiedadNPN,
  fichaEsPublica: fichaEsPublica,
  situacionMunicipalPredio: situacionMunicipalPredio,
  predioPublicoMunicipal: predioPublicoMunicipal,
  avisoMunicipalPredio: avisoMunicipalPredio,
  condicionaNorma: condicionaNorma,
  fichasMunicipalPrimero: fichasMunicipalPrimero,
  fichaImpresionNorma: fichaImpresionNorma,
  direccionCatastroValida: direccionCatastroValida,
  codificarPolilinea: codificarPolilinea,
  simplificarAnillo: simplificarAnillo,
  zoomMapaEstatico: zoomMapaEstatico,
  escalaMapaEstatico: escalaMapaEstatico,
  urlMapaEstatico: urlMapaEstatico,
  filasNormaImpresion: filasNormaImpresion,
  capaPOTFallida: capaPOTFallida,
  textoFallasPOT: textoFallasPOT,
  valorCapaPOT: valorCapaPOT,
  candidatasAgenda: candidatasAgenda,
  ESPERA_PELDANOS: ESPERA_PELDANOS,
  escalonEspera: escalonEspera, crearAvisosHaciendo: crearAvisosHaciendo, avisosHaciendo: avisosHaciendo, queVisita: queVisita, enviarPedidoCierto: enviarPedidoCierto, textoSinRespuesta: textoSinRespuesta,
  // Reporte mensual de evidencias (Admin › Evidencias)
  EVIDENCIAS_POR_MES: EVIDENCIAS_POR_MES,
  EVIDENCIAS_MAX: EVIDENCIAS_MAX,
  claveMesEvidencias: claveMesEvidencias,
  nombreMesEvidencias: nombreMesEvidencias,
  mesesRecientesEvidencias: mesesRecientesEvidencias,
  mesPorDefectoEvidencias: mesPorDefectoEvidencias,
  evaluarEvidencia: evaluarEvidencia,
  sugerirEvidencias: sugerirEvidencias,
  candidatasEvidencias: candidatasEvidencias,
  historialEvidenciasPorMes: historialEvidenciasPorMes,
  idFotoDrive: idFotoDrive,
  fotosParaVisor: fotosParaVisor,
  RF_FOTOS_CON_RECUADRO: RF_FOTOS_CON_RECUADRO,
  rfNecesitaElegir: rfNecesitaElegir,
  rfSeleccionInicial: rfSeleccionInicial,
  rfAplicarTramo: rfAplicarTramo,
  rfFotosElegidas: rfFotosElegidas,
  tieneVisitasPropias: tieneVisitasPropias,
  pendientesMisVisitas: pendientesMisVisitas,
  atencionInicio: atencionInicio,
  agendaAudienciasDias: agendaAudienciasDias,
  inspeccionesAgendaAudiencias: inspeccionesAgendaAudiencias,
  coincideTextoAudiencias: coincideTextoAudiencias, coincideRadicadoAudiencias: coincideRadicadoAudiencias,
  coincideRenglonAudiencias: coincideRenglonAudiencias,
  fechaBuscadaAudiencias, hearingSearchIndex, sortHearingRows, hearingCaseKeys, hearingPage,
  coincideDireccionAudiencias: coincideDireccionAudiencias,
  personasCitaInicial: personasCitaInicial, cambiosPersonasCita: cambiosPersonasCita, accionanteSuelto: accionanteSuelto, accionanteAudiencia: accionanteAudiencia, accionantesAudiencias: accionantesAudiencias,
  partirListaAudiencias: partirListaAudiencias,
  citaVisitaTexto: citaVisitaTexto,
  citaDeVisita: citaDeVisita,
  carpetaTrasGuardar: carpetaTrasGuardar,
  palabraCita: palabraCita,
  denunciaFicha: denunciaFicha,
  audienciaPorOtraVia: audienciaPorOtraVia,
  otrosCasosFicha: otrosCasosFicha,
  accionAudienciaFicha: accionAudienciaFicha,
  esInspeccionLugar: esInspeccionLugar,
  horaProgramadaDe: horaProgramadaDe,
  inspeccionVisitaTexto: inspeccionVisitaTexto,
  inspeccionDelCaso: inspeccionDelCaso,
  primeraVisitaDelCaso: primeraVisitaDelCaso,
  inspeccionOcupaHora: inspeccionOcupaHora,
  proponerInspectorDia: proponerInspectorDia,
  proponerInspectorInspeccion: proponerInspectorInspeccion,
  bloqueoEsSalud: bloqueoEsSalud,
  HORAS_INSPECCION: HORAS_INSPECCION,
  horaCortaInspeccion: horaCortaInspeccion,
  diaGrupoInspeccion: diaGrupoInspeccion,
  sugerenciasInspeccion: sugerenciasInspeccion, inspeccionesProgramadasCaso: inspeccionesProgramadasCaso, planDecretarYProgramar: planDecretarYProgramar,
  lunesInspecciones: lunesInspecciones,
  bandejaInspecciones: bandejaInspecciones,
  inspeccionesDecretadas: inspeccionesDecretadas,
  claveCasoInspeccion: claveCasoInspeccion, claveLugarInspeccion: claveLugarInspeccion, delLugarInspeccion: delLugarInspeccion,
  visitasDelLugar: visitasDelLugar, separarCasosPorLugar: separarCasosPorLugar,
  claveCasoInspeccionCita: claveCasoInspeccionCita,
  choqueZonaInspeccion: choqueZonaInspeccion,
  choqueZonaDia: choqueZonaDia,
  // Agenda unificada: la semana del equipo (TASK 01)
  zonaDelDia: zonaDelDia,
  textoZonaDia: textoZonaDia,
  datosConBorrador: datosConBorrador,
  semanaEquipo: semanaEquipo,
  porAgendarDia: porAgendarDia,
  cargaDiaInspector: cargaDiaInspector,
  agendaCapacity: agendaCapacity,
  assignmentCapacity: assignmentCapacity,
  cuposDiaEquipo: cuposDiaEquipo,
  estadoItemAgenda: estadoItemAgenda,
  gruposUrgenciaAgenda: gruposUrgenciaAgenda,
  fechaLargaConAnio: fechaLargaConAnio,
  horaLargaInspeccion: horaLargaInspeccion,
  proponerDiaAgenda: proponerDiaAgenda,
  horaParaBD: horaParaBD,
  horaParaInput: horaParaInput,
  tarjetaVisita: tarjetaVisita,
  fechaCortaDia: fechaCortaDia,
  nombreCortoVisita: nombreCortoVisita,
  ubicacionCortaVisita: ubicacionCortaVisita,
  ART135_LITERALES: ART135_LITERALES,
  ART135_TEXTO: ART135_TEXTO,
  // Audiencias (TASK 3a)
  normNombreAudiencias: normNombreAudiencias,
  horaAudienciasMin: horaAudienciasMin,
  horaBonitaAudiencias: horaBonitaAudiencias,
  filtrarListaAudiencias: filtrarListaAudiencias,
  // Cupos como lista (2026-11-03)
  previsualizarCupos: previsualizarCupos,
  filtrarCuposLista: filtrarCuposLista,
  resumenCuposLista: resumenCuposLista,
  puedeBloquearDiaCupos: puedeBloquearDiaCupos,
  seleccionCuposVisible: seleccionCuposVisible,
  horasAgregarCupos: horasAgregarCupos,
  MAX_DIAS_AGREGAR_CUPOS: MAX_DIAS_AGREGAR_CUPOS,
  problemaSeleccionCupos: problemaSeleccionCupos,
  MAX_CUPOS_POR_PEDIDO: MAX_CUPOS_POR_PEDIDO,
  problemaCantidadCupos: problemaCantidadCupos,
  textoRechazoCupo: textoRechazoCupo,

  visitaDeCitaAudiencias: visitaDeCitaAudiencias,
  // Pedir cita (TASK 3b)
  normOrdenAudiencias: normOrdenAudiencias,
  mismoCasoAudiencias: mismoCasoAudiencias,
  opcionesPedirCita: opcionesPedirCita,
  audienciaAMano: audienciaAMano, audienciasDelDiaMano: audienciasDelDiaMano, HORAS_AUDIENCIA_MANO: HORAS_AUDIENCIA_MANO, reglaDiaAudiencia: reglaDiaAudiencia, cerradoAudiencia: cerradoAudiencia, pocosDiasParaCitar: pocosDiasParaCitar,
  cuposOtroDiaPedirCita: cuposOtroDiaPedirCita,
  esErrorSinRed: esErrorSinRed,
  senaPersona: senaPersona,
  textoFallo: textoFallo,
  tituloFallo: tituloFallo,
  casosAgendaHoyAudiencias: casosAgendaHoyAudiencias, casoDeVisitaAudiencias: casoDeVisitaAudiencias,
  sugerirCasosAudiencias: sugerirCasosAudiencias,
  citaVigenteDelCaso: citaVigenteDelCaso,
  casoPrincipalAudiencias: casoPrincipalAudiencias,
  audienciaVigenteDelCaso: audienciaVigenteDelCaso,
  textoAudienciaVigente: textoAudienciaVigente,
  otraCitacionDelCaso: otraCitacionDelCaso,
  pedidasHoyAudiencias: pedidasHoyAudiencias,
  // Vista «Hoy»
  audienciasDelDia: audienciasDelDia,
  diasConAudiencias: diasConAudiencias,
  expedienteDe: expedienteDe,
  identificadorVisita: identificadorVisita,
  citaArt135: citaArt135,
  textoLeyChip: textoLeyChip,
  vigenciaLicencia: vigenciaLicencia,
  conclusionDeterminativa: conclusionDeterminativa,
  textoConParrafoArmado: textoConParrafoArmado,
  quitarParrafoArmado: quitarParrafoArmado,
  cambiarParrafoArmado: cambiarParrafoArmado,
  parrafoArmadoCambio: parrafoArmadoCambio,
  correccionParrafoConclusion: correccionParrafoConclusion,
  comportamientosSinNombrar: comportamientosSinNombrar,
  pistaIntervencion: pistaIntervencion,
  comportamientosParaIA: comportamientosParaIA,
  quitarCalificacionArt135: quitarCalificacionArt135,
  reglasBloqueoActa: reglasBloqueoActa,
  camposRevision: camposRevision,
  huellaRevision: huellaRevision,
  partesRevision: partesRevision,
  huellaParaBD: huellaParaBD,
  partesCambiadas: partesCambiadas,
  _normTextoSuave: _normTextoSuave,
  leerSelloRevision: leerSelloRevision,
  revisionVigente: revisionVigente,
  revisarTextoLocal: revisarTextoLocal,
  SENALES_DE_FORMA: SENALES_DE_FORMA,
  SENALES_AVISO: SENALES_AVISO,
  ACTA_CAPACIDAD: ACTA_CAPACIDAD,
  renglonesActa: renglonesActa,
  capacidadActa: capacidadActa,
  caracteresParaActa: caracteresParaActa,
  documentoVisita: documentoVisita,
  resumenCambios: resumenCambios,
  cambioMenorRevision: cambioMenorRevision,
  propuestaAporta: propuestaAporta,
  topeSituacionRevision: topeSituacionRevision,
  topeReintentoActa: topeReintentoActa,
  numeroAreaCO: numeroAreaCO,
  marcadoresPendientes: marcadoresPendientes,
  SALVEDADES_REVISION: SALVEDADES_REVISION,
  EXPRESIONES_IA: EXPRESIONES_IA,
  expresionesIA: expresionesIA,
  aplazamientosTexto: aplazamientosTexto,
  AGENDA_OFICINA: AGENDA_OFICINA,
  nivelPrioridad: nivelPrioridad,
  motivoPrioridad: motivoPrioridad,
  ordenarRuta: ordenarRuta,
  ordenDiaDe: ordenDiaDe,
  ordenarVisitasDia: ordenarVisitasDia,
  rutaMasCortaDesde: rutaMasCortaDesde,
  linksRutaMaps: linksRutaMaps,
  moverDiaHabil: moverDiaHabil,
  fechaLargaAgenda: fechaLargaAgenda,
  visitasDelDia: visitasDelDia,
  ordenPoliciaDe: ordenPoliciaDe,
  reordenarVisitaDia: reordenarVisitaDia,
  inspectoresAsignables: inspectoresAsignables,
  inspectoresInspeccion: inspectoresInspeccion,
  hayMarcaRecibeVisitas: hayMarcaRecibeVisitas,
  clavesPermiso: clavesPermiso,
  alternarPermiso: alternarPermiso, textoPermiso: textoPermiso, listaConY: listaConY, permisosDeMas: permisosDeMas,
  diferenciasAcceso: diferenciasAcceso, veTodasLasAudiencias: veTodasLasAudiencias,
  planPermisosPersona: planPermisosPersona,
  permisosEfectivosPersona: permisosEfectivosPersona,
  idArchivoDrive: idArchivoDrive,
  entregablesFaltantes: entregablesFaltantes,
  contarCasos: contarCasos,
  apartadosVigentes: apartadosVigentes,
  pendienteAsignada: pendienteAsignada,
  faltantesEntregables: faltantesEntregables,
  agruparMisVisitas: agruparMisVisitas,
  mesesMisVisitas: mesesMisVisitas,
  recorridoVisita: recorridoVisita,
  completadasMesesVisita: completadasMesesVisita,
  audienciasProximas: audienciasProximas,
  DIAS_ALERTA_AUDIENCIA: DIAS_ALERTA_AUDIENCIA,
  claveBarrio: claveBarrio,
  UMBRAL_REVISAR_BARRIO_M: UMBRAL_REVISAR_BARRIO_M,
  ALIAS_BARRIO_POT: ALIAS_BARRIO_POT,
  NOMBRES_BARRIO_AMBIGUOS: NOMBRES_BARRIO_AMBIGUOS,
  claveBarrioPot: claveBarrioPot,
  crearIndiceBarriosPot: crearIndiceBarriosPot,
  barrioPotPorPunto: barrioPotPorPunto,
  barrioPotPorNombre: barrioPotPorNombre,
  distanciaABarrioPotM: distanciaABarrioPotM,
  barrioPotDe: barrioPotDe,
  // Buscar E5: lógica pura del rediseño
  BUSCAR_ESTADOS: BUSCAR_ESTADOS,
  BUSCAR_ESTADOS_VIVOS: BUSCAR_ESTADOS_VIVOS,
  estadoBuscarDe: estadoBuscarDe,
  findOtherLiveVisit: findOtherLiveVisit,
  motivoCierreBuscar: motivoCierreBuscar,
  esNoCompetenciaFila: esNoCompetenciaFila,
  BUSCAR_GRUPOS: BUSCAR_GRUPOS,
  prioridadClaveBuscar: prioridadClaveBuscar,
  prepararCasoBuscar: prepararCasoBuscar,
  visitasDelCaso: visitasDelCaso,
  faltaOrdenEscaneada: faltaOrdenEscaneada,
  filtrosBuscarVacios: filtrosBuscarVacios,
  normEstadosBuscar: normEstadosBuscar,
  matchesSearchState,
  coincideBuscar: coincideBuscar,
  motivoFilaBuscar: motivoFilaBuscar,
  esExactaBuscar: esExactaBuscar,
  registrarBarriosBuscar: registrarBarriosBuscar,
  pasaBuscar: pasaBuscar,
  filtrarBuscar: filtrarBuscar,
  conteoFacetaBuscar: conteoFacetaBuscar,
  activosBuscar: activosBuscar,
  universoBuscar: universoBuscar,
  ordenarCasosBuscar: ordenarCasosBuscar,
  claveOrdenTablaBuscar: claveOrdenTablaBuscar,
  ordenarTablaBuscar: ordenarTablaBuscar,
  filasTablaBuscar: filasTablaBuscar,
  columnasTablaBuscar: columnasTablaBuscar,
  armarJornadaPorBarrio: armarJornadaPorBarrio,
  normalizarDireccion: normalizarDireccion,
  direccionRequiereConfirmar: direccionRequiereConfirmar,
  claveBusquedaDireccion: claveBusquedaDireccion,
  claveDireccionCatastro: claveDireccionCatastro,
  clavesCercanasCatastro: clavesCercanasCatastro,
  terrenoVecinoPreferido: terrenoVecinoPreferido,
  direccionDesdeClave: direccionDesdeClave,
  unidadCatastroCalza: unidadCatastroCalza,
  puntoEnAnillo: puntoEnAnillo,
  distanciaPuntoAnilloM: distanciaPuntoAnilloM,
  puntoInteriorAnillo: puntoInteriorAnillo,
  compararUbicacion: compararUbicacion,
  origenUbicacionConfirmada: origenUbicacionConfirmada,
  ubicacionConfirmadaVigente: ubicacionConfirmadaVigente,
  codigoPredioMatriz: codigoPredioMatriz,
  esCodigoPredioMatriz: esCodigoPredioMatriz,
  claveBusquedaCatastral: claveBusquedaCatastral,
  formatearFecha: formatearFecha,
  formatearFechaHora: formatearFechaHora,
  titleCaseNombre: titleCaseNombre,
  URL_APP_OFICIAL: URL_APP_OFICIAL, mensajePinTemporal: mensajePinTemporal,
  parsearFecha: parsearFecha,
  esDiaHabil: esDiaHabil,
  diasHabilesHasta: diasHabilesHasta,
  diasDesde: diasDesde,
  hoyDDMMAAAA: hoyDDMMAAAA,
  visitadoresBD: visitadoresBD,
  primerVisitador: primerVisitador,
  ponerDiligenciadorPrimero: ponerDiligenciadorPrimero,
  borradorEsDeLaFila: borradorEsDeLaFila,
  claveRadicado: claveRadicado, radicadoConGuion: radicadoConGuion, radicadoContiene: radicadoContiene,
  esRadicadoDeCaso: esRadicadoDeCaso,
  radicadoDeOficio: radicadoDeOficio,
  avisoOrdenVisita: avisoOrdenVisita,
  ordenSoloPorApp: ordenSoloPorApp,
  ordenAnteriorDelCaso: ordenAnteriorDelCaso,
  ordenDelCaso: ordenDelCaso, faltaPedir: faltaPedir, ordenPreventivaDe: ordenPreventivaDe, esOrdenPreventiva: esOrdenPreventiva, preventivaDelCaso: preventivaDelCaso, ROL_INFRACTOR: ROL_INFRACTOR, ROL_QUEJOSO: ROL_QUEJOSO, CAMPOS_PERSONA_DOC: CAMPOS_PERSONA_DOC, personaDocVacia: personaDocVacia, personaDocInicial: personaDocInicial, faltaPersonaDoc: faltaPersonaDoc, cedulaDeVisitaDoc: cedulaDeVisitaDoc, faltaCitacion: faltaCitacion, personaParaServidor: personaParaServidor, unirPersonaDoc: unirPersonaDoc, separarPersonaDoc: separarPersonaDoc, personaDocVista: personaDocVista, refrescarPersonasDoc: refrescarPersonasDoc, datosOficioConOrden: datosOficioConOrden,
  textoReiterados: textoReiterados,
  radicadosReiterados: radicadosReiterados,
  coincideReiterado: coincideReiterado,
  formaRadicadoValida: formaRadicadoValida,
  puedeRegistrarRadicado: puedeRegistrarRadicado,
  avisoGestor: avisoGestor,
  barrioRegistroDesdePot: barrioRegistroDesdePot,
  tipoBusquedaCaso: tipoBusquedaCaso,
  buscarCasos: buscarCasos, expedienteExplicito: _expedienteExplicito,
  casosRelacionados: casosRelacionados,
  opcionesReiteradoRegistro: opcionesReiteradoRegistro,
  puedeAnularCaso: puedeAnularCaso, MOTIVOS_ANULAR_RADICADO: MOTIVOS_ANULAR_RADICADO,
  canCorrectCase, correctionFields, correctionChanges,
  oficioDesdeBuscar: oficioDesdeBuscar,
  PERMISOS_POR_ROL_FRONT: PERMISOS_POR_ROL_FRONT,
  puede: puede,
  campoDeRegla: campoDeRegla, siguientePendiente: siguientePendiente, lugarUltimoPendiente: lugarUltimoPendiente, screenAccess: screenAccess, PESTANAS: PESTANAS, PERMISO_DE_PESTANA: PERMISO_DE_PESTANA, menuPestanas: menuPestanas,
  pantallaInicial: pantallaInicial, repartirBarra: repartirBarra, estadoPestana: estadoPestana, alternarPestana: alternarPestana,
  quitadasParaGuardar: quitadasParaGuardar, pestanaFija: pestanaFija, nombrePestana: nombrePestana,
  mananaIso: mananaIso, isoADdmm: isoADdmm, hora24ACupo: hora24ACupo, nombreCortoAudiencias: nombreCortoAudiencias,
  audienciasParaEditar: audienciasParaEditar, audienciasCambio: audienciasCambio, audienciasFranjasNuevas: audienciasFranjasNuevas,
  faltaAudiencias: faltaAudiencias, textoHorarioAudiencias: textoHorarioAudiencias,
  radicadoDisponible: radicadoDisponible,
  ownHearings, hearingCacheKey, limpiarExpediente, otroLugar,
  accionVisita, visitAction: accionVisita, textoAccionFormulario, canViewContact, denuncianteFicha,
  puedeDiligenciar: puedeDiligenciar,
  visitaSinIniciar: visitaSinIniciar,
  colaGuardadoVisita: colaGuardadoVisita,
  estadoGuardadoVisita: estadoGuardadoVisita,
  decidirBorrador: decidirBorrador,
  avisoEntregablesVisita: avisoEntregablesVisita,
  veTodasLasVisitas: veTodasLasVisitas,
  esRadicador: esRadicador,
  registraRadicados: registraRadicados,
  extraerIdCarpetaDrive: extraerIdCarpetaDrive,
  linkPdfRadicado: linkPdfRadicado,
  asignadaVisibleHoy: asignadaVisibleHoy,
  linkMapaVisita: linkMapaVisita,
  filaNecesitaPuntoCatastro: filaNecesitaPuntoCatastro,
  diagonalAnilloM: diagonalAnilloM,
  puntoMapaDesdeCatastro: puntoMapaDesdeCatastro,
  normalizarCoord: normalizarCoord,
  numerarVisitasRadicado: numerarVisitasRadicado,
  rangoSemana: rangoSemana,
  fechaAgendaVisita: fechaAgendaVisita,
  agruparSemana: agruparSemana,
  diasSinIniciar: diasSinIniciar,
  asignacionFutura: asignacionFutura,
  diasSinCompletar: diasSinCompletar,
  // Inicio con el diseño de la maqueta (2026-12-18)
  textoRangoSemana: textoRangoSemana, tituloDiaSemana: tituloDiaSemana, pluralEs: pluralEs,
  DIAS_ROTULO_SEMANA: DIAS_ROTULO_SEMANA,
  colorResponsable: colorResponsable, COLORES_RESPONSABLE: COLORES_RESPONSABLE,
  horaSemanaVisita: horaSemanaVisita, resumenAudiencia: resumenAudiencia,
  audienciasSemana: audienciasSemana, sustanciadoresDeCupos: sustanciadoresDeCupos,
  parsearFechaHora: parsearFechaHora,
  DIAS_DEMORA_ADMIN: DIAS_DEMORA_ADMIN,
  cargaUsuario: cargaUsuario,
  ultimaActividad: ultimaActividad,
  categoriaLog: categoriaLog,
  describirLog: describirLog,
  puntoDesdeTextoCoord: puntoDesdeTextoCoord,
  direccionVisible: direccionVisible,
  direccionYBarrio: direccionYBarrio,
  crearNavApp: crearNavApp,
  sitioParaGuardar: sitioParaGuardar, sitioGuardado: sitioGuardado,
  claveComunaAgenda: claveComunaAgenda,
  validarPinNuevo: validarPinNuevo,
  seccionesFicha: seccionesFicha,
  bloquesFicha: bloquesFicha,
  cuandoFicha: cuandoFicha,
  direccionFicha: direccionFicha,
  visitaAnteriorFicha: visitaAnteriorFicha,
  LICENCIA_TRAMITES: LICENCIA_TRAMITES,
  LICENCIA_MODALIDADES: LICENCIA_MODALIDADES,
  MODALIDAD_ESPACIO_PUBLICO: MODALIDAD_ESPACIO_PUBLICO,
  MODALIDADES_EXIGIBLES: MODALIDADES_EXIGIBLES,
  parsearTipoModalidad: parsearTipoModalidad,
  formatearTipoModalidad: formatearTipoModalidad,
  REQUIERE_INDETERMINADO: REQUIERE_INDETERMINADO,
  MOTIVOS_NO_REQUIERE: MOTIVOS_NO_REQUIERE,
  formatearRequiereLicencia: formatearRequiereLicencia,
  parsearRequiereLicencia: parsearRequiereLicencia,
  repLocativaDesdeRequiere: repLocativaDesdeRequiere,
  faltantesRequiereLicencia: faltantesRequiereLicencia,
  // Tablero territorial (E7): lógica pura
  prepararFilaTablero: prepararFilaTablero,
  filtrarTablero: filtrarTablero,
  kpisTablero: kpisTablero,
  agregarPorArea: agregarPorArea,
  escalaMapa: escalaMapa,
  rankingBarrios: rankingBarrios,
  serieMensual: serieMensual,
  recorridoTablero: recorridoTablero,
  equipoTablero: equipoTablero,
  reunirInspectores: reunirInspectores,
  reunirVisitadoresBuscar: reunirVisitadoresBuscar,
  visitaDeBuscar: visitaDeBuscar,
  hallazgosTablero: hallazgosTablero,
  calidadTablero: calidadTablero,
  fichaAreaTablero: fichaAreaTablero,
  citacionAntesDeVisita: citacionAntesDeVisita,
  diasSemanaHoja: diasSemanaHoja,
  faltantesAudiencia: faltantesAudiencia,
  filasHojaAudiencias: filasHojaAudiencias,
  semanaHojaAudiencias: semanaHojaAudiencias,
  mesHojaAudiencias: mesHojaAudiencias,
  tablaHojaAudiencias: tablaHojaAudiencias,
  nombrePropio: nombrePropio,
  idObservacionHoja: idObservacionHoja,
  conExpedienteDelCaso: conExpedienteDelCaso,
  diaPlanHoja: diaPlanHoja,
  diaDeComunaHoja: diaDeComunaHoja,
  filasPorAgendarHoja: filasPorAgendarHoja,
  filasProgramadasHoja: filasProgramadasHoja,
  mesHojaVisitas: mesHojaVisitas,
  conocidoDeFila: conocidoDeFila,
  estadoVisitaAgenda: estadoVisitaAgenda, planAsignacionVisita: planAsignacionVisita,
  valoresEdicionHoja: valoresEdicionHoja,
  avisoConflictoAsignacion: avisoConflictoAsignacion,
  esInspeccionHoja: esInspeccionHoja,
  bloqueoEdicionHoja: bloqueoEdicionHoja,
  accionAgendarCaso: accionAgendarCaso,
  faltaGuardadoHoja: faltaGuardadoHoja,
  planGuardadoHoja: planGuardadoHoja,
  planDevolverInspeccionHoja: planDevolverInspeccionHoja, planQuitarAsignacionHoja: planQuitarAsignacionHoja, planCancelarInspeccionHoja: planCancelarInspeccionHoja, aplicarCambiosHoja: aplicarCambiosHoja, filasProgramadasDesdeHoja: filasProgramadasDesdeHoja, filasListaAgenda: filasListaAgenda, indiceHoyListaAgenda: indiceHoyListaAgenda, casoHoja: casoHoja, filaRefleja: filaRefleja,
  opcionesFechaHoja: opcionesFechaHoja,
  fechaVencidaInspeccionHoja: fechaVencidaInspeccionHoja, opcionFechaLibreHoja: opcionFechaLibreHoja, isoDeFechaHoja: isoDeFechaHoja, DIAS_MAX_OTRO_DIA_HOJA: DIAS_MAX_OTRO_DIA_HOJA,
  horasOcupadasHoja: horasOcupadasHoja,
  CONTRAVENCION_GRUPOS: CONTRAVENCION_GRUPOS,
  CONTRAVENCION_ESPECIAL: CONTRAVENCION_ESPECIAL,
  CONTRAVENCION_INDETERMINADA: CONTRAVENCION_INDETERMINADA,
  _infraccionSoloCatalogo: _infraccionSoloCatalogo,
  nombreChipVigente: nombreChipVigente,
  chipsConNombreSellado: chipsConNombreSellado,
  alternarContravencion: alternarContravencion,
  infraccionParaActa: infraccionParaActa,
  nombrePOTLimpio: nombrePOTLimpio,
  leyendaPOTPorCapa: leyendaPOTPorCapa,
  // expuestas para pruebas unitarias (auditoría 2026-07, QA#3/MP7)
  _festivosColombia: _festivosColombia,
  _calcularPascua: _calcularPascua,
  _alLunes: _alLunes,
};
if (typeof window !== 'undefined') {
  Object.assign(window, _cuUtilsExports);
} else if (typeof module !== 'undefined' && module.exports) {
  module.exports = _cuUtilsExports;
}

// ── Clonar un radicado para una visita de seguimiento ─────────
// Copia los datos fijos del radicado (dirección, barrio, GPS, denunciante…)
// y limpia todo lo que pertenece a la visita anterior. Vive acá porque la
// usan dos entradas distintas: el modal de nueva visita (buscar radicado) y
// ── Leyenda POT del mapa (formulario y Consulta norma) ──────────
// Las capas traen las categorías tal cual las escribió quien hizo el POT:
// «ZRCA-7: Zona de Recuperacion para la Conservacion Ambiental». Para la
// leyenda: sin el código, en minúscula salvo la primera letra y con tildes.
var _TILDES_POT = {
  recuperacion: 'recuperación', proteccion: 'protección', conservacion: 'conservación',
  hidrologica: 'hidrológica', hidrica: 'hídrica', hidricas: 'hídricas', publicos: 'públicos',
  publico: 'público', sedimentacion: 'sedimentación', colmatacion: 'colmatación',
  inundacion: 'inundación', socavacion: 'socavación', area: 'área', areas: 'áreas',
  geologica: 'geológica', geotecnica: 'geotécnica', erosion: 'erosión', remocion: 'remoción',
};
function nombrePOTLimpio(etiqueta) {
  var t = String(etiqueta || '').trim()
    // Código al comienzo: «ZRCA-7:», «ZSP-4:», «ZRNPA:».
    .replace(/^[A-ZÁÉÍÓÚÑ]{2,}[A-Z0-9-]*\s*:\s*/, '')
    .replace(/\s+/g, ' ').toLowerCase();
  t = t.replace(/[a-záéíóúñ]+/g, function (w) { return _TILDES_POT[w] || w; });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// Una entrada por capa (cada capa se pinta con un solo color, así que una
// entrada por categoría daba renglones del mismo color imposibles de
// emparejar con el mapa) y, por capa, solo las categorías que caen en el pin:
// es lo que pesa en la visita. `items` = salida de afectacionesPOTCerca.
var _CAPAS_POT_LEYENDA = [
  { capa: 'retiro', nombre: 'Retiro de corriente hídrica' },
  { capa: 'amenaza', nombre: 'Amenaza natural' },
  { capa: 'proteccion', nombre: 'Suelo de protección' },
  { capa: 'drmi', nombre: 'DRMI Quitasol-La Holanda' },
];
function leyendaPOTPorCapa(items) {
  var porCapa = {};
  (items || []).forEach(function (it) {
    if (!it || !it.capa) return;
    var c = porCapa[it.capa] || (porCapa[it.capa] = { capa: it.capa, color: it.color, enPin: [] });
    if (!it.contiene) return;
    var n = nombrePOTLimpio(it.etiqueta);
    // El retiro solo tiene una categoría, que es el nombre de la capa.
    if (n && n.toLowerCase() !== 'retiro de corriente hídrica' && c.enPin.indexOf(n) < 0) c.enPin.push(n);
    c.contiene = true;
  });
  var salida = [];
  _CAPAS_POT_LEYENDA.forEach(function (d) {
    var c = porCapa[d.capa];
    if (c) salida.push({ capa: d.capa, nombre: d.nombre, color: c.color, contiene: !!c.contiene, enPin: c.enPin });
  });
  // Lo que toca el pin primero.
  return salida.sort(function (a, b) { return (b.contiene ? 1 : 0) - (a.contiene ? 1 : 0); });
}

// el botón "+ Nueva visita" de la cabecera de grupo en Buscar. Duplicar la
// lista de campos a limpiar era garantía de que una se quedara corta.
function clonarParaSeguimiento(filaBase, nVisita) {
  var n = String(nVisita || 2);
  var d = Object.assign({}, filaBase);
  d['N° VISITA'] = n;
  d['N VISITA']  = n;
  d['ESTADO VISITA'] = 'PENDIENTE';
  // No heredar el visitador de la visita anterior, ni prefijar al que la
  // crea: una visita de seguimiento se ASIGNA, siempre hay que elegir a
  // quién. `_seguimiento` apaga el prefijado automático.
  d['VISITADOR(ES)'] = '';
  d['_seguimiento'] = true;
  ['FECHA DE VISITA', 'FECHA ASIGNACION VISITA', 'LINK_DRIVE',
   'ACTUACION / OBSERVACIONES', 'TIPO DE INFRACCION',
   'AREA CONTRAVENCION m2', 'AREA CONTRAVENCION M2',
   'SUSPENSION DE LA OBRA', 'N° ORDEN DE POLICIA', 'N ORDEN DE POLICIA',
   'FECHA CITACION',
   // Entregables de la visita anterior: si viajan, la visita nueva nace
   // apuntando al acta y al informe de la otra.
   'LINK_PDF_ACTA', 'LINK_XLSX_ACTA', 'LINK_DOCX_INFORME', 'LINK_INFORME_F43',
   'LINK_REGISTRO_FOTOS', 'LINK_SOLICITUD_VIGILANCIA', 'LINK_SOLICITUD_PDF',
   'LINK_ORDEN_POLICIA', 'ULTIMA_MODIFICACION', 'ULTIMA_MODIFICACION_POR',
   // La confirmación de ubicación es de la visita anterior: la nueva la vuelve a pedir.
   'UBICACION_CONFIRMADA',
   // La revisión del texto es de los textos de la visita anterior.
   'REVISION_DESCRIPCION', 'JUSTIFICACIONES_COHERENCIA',
  ].forEach(function (k) { d[k] = ''; });
  return d;
}
