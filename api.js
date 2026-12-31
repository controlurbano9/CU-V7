// ═══════════════════════════════════════════════════════════════
// v6/api.js — Cliente del webhook unificado (sin React)
// Reglas:
//   - Lecturas por POST sin requestId
//   - POSTs siempre con Content-Type: text/plain (evita CORS preflight)
//   - Devuelve siempre { ok, ... } o lanza Error
// ═══════════════════════════════════════════════════════════════

// env.js no cargo: avisar antes de caer al fallback (investigacion 2026-08-18).
// El fallback es load-bearing en produccion (Pages no sirve env.js) — NO eliminar,
// solo volverlo visible para que una prueba local nunca vaya a produccion en silencio.
if (typeof CU_WEBHOOK_URL === 'undefined') {
  console.warn('[api.js] CU_WEBHOOK_URL indefinida (env.js no cargo). Usando URL de PRODUCCION como fallback.');
}

const CFG = {
  webhook: (typeof CU_WEBHOOK_URL !== 'undefined' ? CU_WEBHOOK_URL : 'https://script.google.com/macros/s/AKfycbzKgiwc4AWAvNMMYWwU2Q0ir1V6R9GVbjQo7w2W4AowU9--0_IdJc6dSH8enBil54jr3w/exec'),
  hoja:    'BD VISITAS',
};


// ═══════════════════════════════════════════════════════════════
// CARGA PEREZOSA DE LIBRERÍAS PESADAS
//
// turf.js (149 KB gz) y el SDK JS de Google Maps (100 KB gz) estaban como
// <script> en index.html, o sea en la ruta crítica de TODO arranque —
// incluida la pantalla de login, donde ninguna de las dos se usa. Entre las
// dos eran el 54% de la descarga inicial.
//
// Ninguna hace falta hasta que el inspector abre Nueva visita o Consulta
// norma. El Service Worker ya las cachea en cache-first (CDN_PATTERNS en
// sw.js), así que a partir de la primera carga resuelven desde caché y el
// coste es una sola vez por dispositivo. Para no perder el offline-first,
// app.jsx las precalienta en segundo plano 3 s después del login
// (_precargarLibsPesadas), igual que hace con las capas POT.
// ═══════════════════════════════════════════════════════════════

const TURF_URL  = 'https://cdnjs.cloudflare.com/ajax/libs/Turf.js/6.5.0/turf.min.js';
const JSPDF_URL = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
const PDFLIB_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js';
// SheetJS (~900 KB): solo al exportar desde Buscar (E5d), nunca en la precarga.
const XLSX_URL = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';

// Promesa por URL: varias llamadas concurrentes comparten una sola descarga
// y una sola etiqueta <script>. Un fallo se olvida para permitir reintento.
const _scriptsEnVuelo = {};
// Timeout explícito: con señal marginal —el escenario normal en campo— una
// descarga puede quedarse colgada sin disparar `onerror` nunca, y entonces la
// promesa no se resuelve jamás. El escáner de órdenes se quedaba clavado en
// "Armando PDF..." sin mensaje ni forma de reintentar (auditoría 2026-09-09).
const _SCRIPT_TIMEOUT_MS = 20000;
function cargarScript(url) {
  if (_scriptsEnVuelo[url]) return _scriptsEnVuelo[url];
  _scriptsEnVuelo[url] = new Promise(function (resolve, reject) {
    const s = document.createElement('script');
    let listo = false;
    const fallar = function (msg) {
      if (listo) return;
      listo = true;
      clearTimeout(reloj);
      delete _scriptsEnVuelo[url]; // se olvida para permitir reintento
      reject(new Error(msg));
    };
    const reloj = setTimeout(function () {
      fallar('Tiempo agotado al cargar ' + url);
    }, _SCRIPT_TIMEOUT_MS);
    s.src = url;
    s.async = true;
    s.onload = function () {
      if (listo) return;
      listo = true;
      clearTimeout(reloj);
      resolve(true);
    };
    s.onerror = function () { fallar('No se pudo cargar ' + url); };
    document.head.appendChild(s);
  });
  return _scriptsEnVuelo[url];
}

// turf.js — solo lo usa consultarPOT().
async function cargarTurf() {
  if (typeof turf !== 'undefined') return true;
  await cargarScript(TURF_URL);
  return typeof turf !== 'undefined';
}

// jsPDF — solo lo usa el escáner de órdenes de policía (escaner-orden.jsx).
// Se precalienta tras el login junto a turf/Maps: el escaneo ocurre en campo,
// muchas veces sin señal, y sin la librería en caché el PDF no se puede armar
// (la subida sí sobrevive sin red — se encola —, la generación no).
// Devuelve el constructor, no un booleano: el UMD lo cuelga de window.jspdf.
async function cargarJsPDF() {
  if (window.jspdf && window.jspdf.jsPDF) return window.jspdf.jsPDF;
  await cargarScript(JSPDF_URL);
  if (!(window.jspdf && window.jspdf.jsPDF)) {
    throw new Error('jsPDF no quedó disponible tras cargar el script');
  }
  return window.jspdf.jsPDF;
}

// SDK JS de Google Maps. La URL (con la clave) vive en index.html, igual que
// antes, para no repartir la clave por varios archivos. El SDK se anuncia
// listo por su cuenta: quien lo espera usa _cuandoGoogleMapsListo().
function cargarMapsJS() {
  if (typeof google !== 'undefined' && google.maps) return Promise.resolve(true);
  const url = (typeof window !== 'undefined' && window.CU_MAPS_JS_URL) || '';
  if (!url) {
    console.warn('[api.js] CU_MAPS_JS_URL indefinida — el mapa no cargará.');
    return Promise.resolve(false);
  }
  return cargarScript(url).then(function () { return true; })
    .catch(function (e) { console.warn('[maps] ' + e.message); return false; });
}

// ── Hashing PIN (igual que app.js: SHA-256 hex) ────────────────
async function hashPin(pin) {
  const enc = new TextEncoder().encode(String(pin));
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ── Adjuntar credenciales de sesión a cada request ─────────────
// AP1 (auditoría 2026-07): el backend ahora exige sesionUsuario/sesionHash
// en casi toda acción del router. Nombres distintos de "usuario"/"hash"
// a propósito — varias acciones (ej. resetPin) ya usan "hash" con otro
// significado (el hash del PIN NUEVO a fijar, no el del que llama) y no
// deben pisarse. Sin sesión activa (pre-login) no se agrega nada.
// Lo que se encola para offline también pasa por aquí ANTES de guardarse en
// IndexedDB, no al enviarlo: el Service Worker reenvía la cola con la pestaña
// cerrada (BG Sync) y no tiene acceso a SESSION.
// sesionHash lleva la llave que entrega el login ([SEC:Llave] del backend): firmada, dura 24 h y
// de ella no se saca el PIN. Con un backend anterior no llega y va el hash del PIN, como antes.
function _conCredencialesSesion(obj) {
  const s = (typeof SESSION !== 'undefined') ? SESSION.leer() : null;
  if (!s || !s.usuario || !s.hash) return obj;
  return Object.assign({ sesionUsuario: s.usuario, sesionHash: s.hash }, obj);
}

// La persona de ESTA pestaña. La sesión guardada es una sola para todo el equipo: si en otra
// pestaña entra alguien más, sin esto lo que se guardara aquí salía a su nombre.
let _persona = null; // { usuario }
function _leerLocal(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
function entroOtraPersona() {
  const guardado = _leerLocal('cu_usuario');
  return !!(_persona && guardado && guardado !== _persona.usuario);
}
// Los datos del equipo son de otra persona (su dueño se conserva aunque ya haya salido).
function _datosAjenos() {
  const dueno = _leerLocal(_CLAVE_DUENO);
  return !!(_persona && dueno && dueno !== _persona.usuario);
}
// Dónde va un borrador o una lista de esta pestaña: si el equipo ya es de otra persona, aparte.
function claveDePersona(k) {
  return _datosAjenos() ? _PREFIJO_APARTE + _persona.usuario + '|' + k : k;
}

// Quién trabaja en esta pestaña, también si la sesión se acaba de vencer con el formulario
// abierto: lo que guarde sin señal sigue siendo suyo, no de quien entre después.
function _duenoLocal() {
  const s = (typeof SESSION !== 'undefined') ? SESSION.leer() : null;
  return (s && s.usuario) || (_persona && _persona.usuario) || _leerLocal('cu_usuario');
}
function envioEsMio(usuario) {
  const n = t => String(t || '').trim().toUpperCase();
  return n(usuario) === n(_duenoLocal());
}
function _conCredencialesCola(obj) {
  const r = _conCredencialesSesion(obj);
  if (r.sesionUsuario) return r;
  // Sin llave si la sesión guardada ya no es la suya: espera en la cola a que vuelva a entrar.
  const quien = _duenoLocal();
  return Object.assign({ sesionUsuario: quien, sesionHash: _leerLocal('cu_usuario') === quien ? _leerLocal('cu_hash') : '' }, obj);
}
// Con qué se manda un envío de la cola: la sesión abierta si es de la misma persona (la que quedó
// dentro del envío pudo vencer); si no, la suya.
function credencialDeEnvio(body) {
  const s = (typeof SESSION !== 'undefined') ? SESSION.leer() : null;
  const n = t => String(t || '').trim().toUpperCase();
  return (s && s.hash && n(s.usuario) === n(body && body.sesionUsuario)) ? s.hash : String((body && body.sesionHash) || '');
}
// El servidor rechazó la sesión, no el pedido: se guarda y sale cuando la persona vuelva a entrar.
function esRechazoSesion(e) {
  const r = e && e.respuesta;
  return !!(r && (r.sesionVencida || r.bloqueado || r.debeCambiarPin)) || /^No autorizado: sesión/.test((e && e.message) || '');
}
// Lo que tiene cola se guarda en el equipo si no hay señal o si la sesión ya no vale.
function _aLaCola(e) {
  return (typeof _offlineEsErrorDeRed === 'function' && _offlineEsErrorDeRed(e)) || esRechazoSesion(e);
}
// La cola, solo con lo de quien está usando la app.
async function offlineListarMios() {
  return (await offlineListar()).filter(it => it && it.body && envioEsMio(it.body.sesionUsuario));
}

// ── Resiliencia del webhook (2026-09-10) ───────────────────────
// Google pierde a veces la respuesta DESPUÉS de que el script terminó: /exec
// responde 302 en ~2 s y el salto a script.googleusercontent.com/macros/echo
// se cuelga ~30 s y da 404 (en el navegador suele llegar como "Failed to
// fetch", porque esa página de error no trae CORS). Medido el 2026-09-10:
// 13 de 141 peticiones, en ráfagas de hasta 8 de 14, con el panel de
// Ejecuciones mostrándolas todas Completadas. Antes cada una llegaba al
// inspector como "Error de conexión".
//
// Se reintenta solo lo que se puede repetir sin efectos:
//   - las lecturas de _ACCIONES_SOLO_LECTURA (login solo valida);
//   - las escrituras que llevan requestId o clientId: el backend reconoce el
//     reintento y devuelve el resultado ya guardado (_dedupRequestInicio en
//     Apps Script; 'agregar' con su dedup por clientId).
// El resto (generar actas, asignar, completar...) sigue con un solo intento.
const _PAUSAS_REINTENTO_MS = [1500, 4000]; // 3 intentos en total
const _ACCIONES_SOLO_LECTURA = {
  leerHoja: true, estadoAccesoGestor: true, listarInspectoresActivos: true, login: true, misPermisos: true,
  listarUsuariosAdmin: true, leerConfigAgenda: true, leerLogAuditoria: true,
  obtenerIdFotos: true, geocode: true, obtenerPdfsSolicitud: true,
  linksPdfReiterados: true, resumenPqr: true, estadoPedido: true, leerPendientesAdmin: true, leerReportesEvidencias: true,
  // El PDF de la PQR: el reintento solo repite la línea del log de auditoría.
  // Audiencias (TASK 3a): agenda completa y novedades se pueden repetir.
  agendaAudiencias: true, listarNovedades: true, listarCupos: true,
  // Procesos (2026-12-15): la base de procesos entera, con firma «sin cambios».
  listarProcesos: true, ordenesSinVisita: true, abrirActaAudiencia: true,
  // Citaciones y orden preventiva en Word (2026-12-28).
  documentosDelCaso: true, abrirDocumentoCaso: true,
};
// Tiempo límite por intento, solo en lecturas: abortar una escritura en curso
// no la cancela en el servidor. leerHoja trae la BD completa y en campo, con
// señal débil, tarda más en bajar.
const _TIMEOUT_LECTURA_MS = 20000;
const _TIMEOUT_POR_ACCION_MS = { login: 15000, estadoPedido: 15000, leerHoja: 45000, agendaAudiencias: 45000, listarProcesos: 45000, abrirActaAudiencia: 60000, documentosDelCaso: 45000, abrirDocumentoCaso: 60000 };

function _politicaReintento(body) {
  const accion = body && body.accion;
  if (_ACCIONES_SOLO_LECTURA[accion]) {
    return { reintentable: true, timeoutMs: _TIMEOUT_POR_ACCION_MS[accion] || _TIMEOUT_LECTURA_MS };
  }
  if (body && (body.requestId || body.clientId)) return { reintentable: true, timeoutMs: 0 };
  return { reintentable: false, timeoutMs: 0 };
}

// Fallo que puede no repetirse: red, tiempo agotado, error HTTP de la capa de
// Google, respuesta que no es JSON, o el backend avisando que el intento
// anterior con el mismo requestId sigue corriendo.
function _esFalloTransitorio(e) {
  const m = (e && e.message) || '';
  return /failed to fetch|networkerror|network error|load failed|aborted|timeout|^HTTP (404|408|429|5\d\d)$|respuesta no v[aá]lida|sigue en curso|todav[ií]a se est[aá] procesando/i.test(m);
}

// Identificador único por operación de escritura: el mismo body (y por tanto
// el mismo id) viaja en cada reintento y en la cola offline.
function _nuevoRequestId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
}

// ── Pedido de respaldo (hedging) para las lecturas que bloquean pantalla ──
// Medido 2026-09-11: el script responde en 2,6 s (p50) y 5 s como máximo, pero
// cuando el salto /macros/echo de Google se cuelga tarda ~30 s en dar 404. Con
// un solo pedido y 45 s de límite, Inicio podía quedarse ~140 s en "Cargando…".
// Ahora, si a los 8 s no hay respuesta sale un segundo pedido idéntico y gana
// el primero que llegue: un cuelgue cuesta ~12 s en vez de 45. Solo para
// lecturas puras — login queda fuera porque cada intento fallido suma al
// bloqueo por intentos (LOGIN_MAX_INTENTOS).
const _ACCIONES_CON_RESPALDO = { leerHoja: true, listarInspectoresActivos: true };
const _RESPALDO_TRAS_MS    = 8000;
// Límite hasta recibir la respuesta (cabeceras). El echo colgado da 404 ~30 s.
const _LIMITE_CABECERAS_MS = 30000;
// Ya en descarga, se aborta solo si pasan 12 s sin llegar ningún byte: con
// señal débil una BD de 1,1 MB puede tardar, y mientras avance no se corta.
const _LIMITE_SIN_BYTES_MS = 12000;

function _parsearRespuesta(texto) {
  let d;
  try { d = JSON.parse(texto); }
  catch (e) { throw new Error('Respuesta no válida del servidor'); } // página HTML de error de Google
  if (!d || !d.ok) {
    const err = new Error((d && d.error) || 'Apps Script error');
    err.definitivo = !(d && d.enCurso);
    err.respuesta = d;
    // Sesión con PIN temporal: el backend solo deja elegir el PIN propio.
    // app.jsx escucha el evento y muestra esa pantalla, venga de donde venga
    // el rechazo (p. ej. alguien que cerró la app sin cambiarlo y volvió).
    if (d && d.debeCambiarPin) {
      err.debeCambiarPin = true;
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('cu-debe-cambiar-pin'));
    }
    throw err;
  }
  return d;
}

// Lee el cuerpo reiniciando el vigía con cada trozo recibido.
async function _leerTextoVigilado(r, ctrl) {
  if (!r.body || typeof r.body.getReader !== 'function' || typeof TextDecoder === 'undefined') {
    const t = setTimeout(() => ctrl.abort(), _LIMITE_CABECERAS_MS);
    try { return await r.text(); } finally { clearTimeout(t); }
  }
  const lector = r.body.getReader();
  const dec = new TextDecoder();
  let texto = '';
  let vigia = setTimeout(() => ctrl.abort(), _LIMITE_SIN_BYTES_MS);
  try {
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      clearTimeout(vigia);
      vigia = setTimeout(() => ctrl.abort(), _LIMITE_SIN_BYTES_MS);
      texto += dec.decode(value, { stream: true });
    }
    return texto + dec.decode();
  } finally { clearTimeout(vigia); }
}

function _pedidoVigilado(hacerFetch) {
  const ctrl = new AbortController();
  const reloj = setTimeout(() => ctrl.abort(), _LIMITE_CABECERAS_MS);
  const promesa = (async () => {
    try {
      const r = await hacerFetch(ctrl.signal);
      clearTimeout(reloj);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return _parsearRespuesta(await _leerTextoVigilado(r, ctrl));
    } catch (e) {
      throw (e && e.name === 'AbortError') ? new Error('Tiempo de espera agotado (timeout)') : e;
    } finally { clearTimeout(reloj); }
  })();
  return { promesa, cancelar: () => ctrl.abort() };
}

function _conRespaldo(hacerFetch) {
  return new Promise((resolve, reject) => {
    const pedidos = [];
    let fallos = 0, terminado = false, relojRespaldo = null;
    const cerrar = () => { terminado = true; clearTimeout(relojRespaldo); };
    const lanzar = () => {
      const p = _pedidoVigilado(hacerFetch);
      pedidos.push(p);
      p.promesa.then(d => {
        if (terminado) return;
        cerrar();
        pedidos.forEach(o => { if (o !== p) o.cancelar(); });
        resolve(d);
      }, e => {
        if (terminado) return;
        fallos++;
        if (e && e.definitivo) { cerrar(); pedidos.forEach(o => o.cancelar()); reject(e); return; }
        // El primero cayó antes de que saliera el respaldo: sale ya.
        if (pedidos.length < 2) { clearTimeout(relojRespaldo); lanzar(); return; }
        if (fallos >= pedidos.length) { cerrar(); reject(e); }
      });
    };
    lanzar();
    relojRespaldo = setTimeout(() => { if (!terminado && pedidos.length < 2) lanzar(); }, _RESPALDO_TRAS_MS);
  });
}

async function _llamarWebhook(hacerFetch, body) {
  const pol = _politicaReintento(body);
  const intentos = pol.reintentable ? _PAUSAS_REINTENTO_MS.length + 1 : 1;
  const conRespaldo = !!(body && _ACCIONES_CON_RESPALDO[body.accion]) && typeof AbortController !== 'undefined';
  let ultimoError = null;
  for (let i = 0; i < intentos; i++) {
    if (i > 0 && _sinSenal()) break; // sin señal repetir no sirve: se dice ya
    if (i > 0) await new Promise(res => setTimeout(res, _PAUSAS_REINTENTO_MS[i - 1]));
    if (conRespaldo) {
      try { return await _conRespaldo(hacerFetch); }
      catch (e) {
        if (e.definitivo || !_esFalloTransitorio(e)) throw e;
        ultimoError = e;
        if (i < intentos - 1) console.warn('[webhook] ' + body.accion + ': ' + e.message + ' — reintento ' + (i + 1));
        continue;
      }
    }
    const ctrl  = (pol.timeoutMs && typeof AbortController !== 'undefined') ? new AbortController() : null;
    const reloj = ctrl ? setTimeout(() => ctrl.abort(), pol.timeoutMs) : null;
    try {
      const r = await hacerFetch(ctrl ? ctrl.signal : undefined);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      let d;
      try { d = await r.json(); }
      catch (eJson) {
        if (eJson && eJson.name === 'AbortError') throw eJson;
        // Página HTML de error de Google en vez del JSON del script.
        throw new Error('Respuesta no válida del servidor');
      }
      if (!d.ok) {
        const err = new Error(d.error || 'Apps Script error');
        // La hoja de inspecciones también se abre desde Audiencias.
        // Avisar a sus suscriptores si otra sesión tomó el último cupo.
        if (d.tope && body && body.accion === 'programarInspecciones') {
          invalidarCache('visitas');
          leerVisitas({ forzar: true }).catch(() => {});
          err.refreshStarted = true;
        }
        // Una respuesta del script es definitiva (credenciales, conflicto,
        // validación...), salvo el aviso de "sigue en curso" del dedup.
        err.definitivo = !d.enCurso;
        err.respuesta = d; // quien llama puede leer los demás campos (p. ej. sinPdf)
        throw err;
      }
      return d;
    } catch (e) {
      const err = (e && e.name === 'AbortError') ? new Error('Tiempo de espera agotado (timeout)') : e;
      if (err.definitivo || !_esFalloTransitorio(err)) throw err;
      ultimoError = err;
      if (i < intentos - 1) console.warn('[webhook] ' + (body && body.accion) + ': ' + err.message + ' — reintento ' + (i + 1));
    } finally {
      if (reloj) clearTimeout(reloj);
    }
  }
  throw ultimoError;
}

// ── Respuestas ciertas (2026-12-28) ────────────────────────────
// Una escritura cuya respuesta no llega pudo quedar hecha. Antes la app decía «No se
// guardó: Failed to fetch». Ahora le pregunta al servidor por ese mismo pedido (accion
// estadoPedido, por requestId) y dice la verdad:
//   hecho → sigue como si la respuesta hubiera llegado · rechazado → el motivo real ·
//   sinLlegar → «No quedó» · lo demás → «No sabemos si quedó».
// El Error lleva: red (fallo de conexión), y una de sinEnviar · noQuedo · incierto.
// Las que ya van a la cola (con su requestId) no preguntan: se encolan.
const _ACCIONES_CON_COLA = { agregar: true, actualizar: true, subirFoto: true, subirOrdenPolicia: true };
function _sinSenal() { return typeof navigator !== 'undefined' && navigator.onLine === false; }
function _errorRed(mensaje, causa, marcas) {
  const err = new Error(mensaje);
  err.causa = causa;
  return Object.assign(err, { red: true }, marcas);
}

// El mismo pedido (misma acción y mismos datos) que quedó sin confirmar conserva su
// requestId si la persona vuelve a tocar el botón: el servidor lo reconoce y no duplica.
const _CLAVE_INCIERTOS = 'cu_pedidos_inciertos_v1';
// La pantalla y el caso donde estaba al recargar (app.jsx): un solo uso, y no sobrevive al logout.
const CLAVE_SITIO = 'cu_sitio_v1';
function _huellaPedido(payload) {
  const t = JSON.stringify(Object.assign({}, payload, { requestId: undefined }));
  let a = 5381, b = 52711;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; }
  return payload.accion + ':' + t.length + ':' + (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
function _leerInciertos() {
  try {
    const o = JSON.parse(sessionStorage.getItem(_CLAVE_INCIERTOS) || '{}') || {};
    Object.keys(o).forEach(k => { if (!(Date.now() - o[k].ts < 6 * 3600000)) delete o[k]; }); // lo que recuerda el servidor
    return o;
  } catch (e) { return {}; }
}
// Al quedar bien otro cambio sobre lo mismo (la visita, el cupo, el proceso), el incierto
// anterior ya no se repite: volver a pedirlo es un cambio nuevo.
function _anotarIncierto(huella, id, payload) {
  if (payload.accion === 'cambiarMiPin') return; // de la huella saldría el PIN; ese cambio se comprueba entrando
  try {
    const o = _leerInciertos();
    const de = payload.accion === 'guardarMisPestanas' ? payload.accion   // todas son la misma preferencia
      : [payload.fila, payload.idCupo, payload.procesoId].filter(Boolean).join('|');
    if (id) o[huella] = { id, ts: Date.now(), de };
    else {
      const sobran = Object.keys(o).filter(k => k === huella || (de && o[k].de === de));
      if (!sobran.length) return;
      sobran.forEach(k => { delete o[k]; });
    }
    sessionStorage.setItem(_CLAVE_INCIERTOS, JSON.stringify(o));
  } catch (e) { /* sin almacenamiento: el siguiente toque es un pedido nuevo */ }
}

function _avisarComprobando(v) {
  try { window.dispatchEvent(new CustomEvent('cu-comprobando', { detail: v })); } catch (e) { /* sin ventana (pruebas) */ }
}
async function _preguntarPedido(accion, id) {
  for (let i = 0; i < 8; i++) {
    const r = await _leerWebhook({ accion: 'estadoPedido', pedidoAccion: accion, pedidoId: id });
    if (r.estado !== 'enCurso') return r;
    await new Promise(res => setTimeout(res, 3000));
  }
  return { estado: 'cortado' };
}
async function _comprobarPedido(payload, causa) {
  let r = null;
  _avisarComprobando(1);
  try { r = await _preguntarPedido(payload.accion, payload.requestId); }
  catch (e) { /* tampoco se pudo preguntar, o el servidor es viejo: no se sabe */ }
  finally { _avisarComprobando(-1); }
  if (r && r.estado === 'hecho' && r.respuesta) return Object.assign({}, r.respuesta, { deduplicado: true });
  if (r && r.estado === 'rechazado' && r.respuesta) {
    const err = new Error(r.respuesta.error || 'El servidor no aceptó el cambio.');
    err.definitivo = true;
    err.respuesta = r.respuesta;
    throw err;
  }
  if (r && r.estado === 'sinLlegar') throw _errorRed('No quedó: el servidor no recibió el cambio. Inténtalo otra vez.', causa, { noQuedo: true });
  // Lo que hay en pantalla puede no ser lo que quedó: la siguiente lectura va a la red.
  invalidarCache('visitas');
  vencerProcesos();
  throw _errorRed('No sabemos si quedó: se perdió la conexión. Revisa cómo está antes de repetirlo.', causa, { incierto: true });
}

// Rechazaron la sesión que está abierta (la cerró el administrador o venció): app.jsx vuelve a la
// entrada. Una llave anterior que llegó tarde no la cierra. La espera deja encolar lo que se estaba
// guardando y escribir el borrador (500 ms).
const _CLAVE_CAMBIANDO_PIN = 'cu_cambiando_pin';
function _siRechazanSesion(e, enviada) {
  // Por el texto también: un servidor anterior no manda sesionVencida.
  if (!(e && e.respuesta && (e.respuesta.sesionVencida || /^No autorizado: sesión/.test(e.message)))) return;
  setTimeout(() => {
    const s = SESSION.leer();
    if (!s || s.hash !== enviada.sesionHash || s.usuario !== enviada.sesionUsuario) return;
    // Mientras cambia el PIN, la llave vieja se rechaza y la nueva viene en camino (también en otra pestaña).
    if (Date.now() - (Number(localStorage.getItem(_CLAVE_CAMBIANDO_PIN)) || 0) < 120000) return;
    window.dispatchEvent(new CustomEvent('cu-sesion-cerrada'));
  }, 900);
}

// Esta pestaña ya no tiene sesión (venció, se cerró o entró otra persona): no se manda nada; lo
// que tiene cola se guarda a nombre de su persona.
const _ACCIONES_SIN_SESION = { login: true, listarInspectoresActivos: true };
function _exigirSesion(cuerpo) {
  if (!_persona || cuerpo.sesionHash || _ACCIONES_SIN_SESION[cuerpo.accion]) return;
  const e = new Error('No autorizado: sesión cerrada en este equipo. Escribe tu PIN para seguir.');
  e.respuesta = { ok: false, sesionVencida: true };
  throw e;
}
// Escrituras en camino: al entrar otra persona en esta pestaña se esperan antes de recargarla.
let _enCamino = 0;
// Un trabajo de varios pasos (un lote de fotos que se está comprimiendo) también cuenta.
async function contarEnvio(trabajo) {
  _enCamino++;
  try { return await trabajo; } finally { _enCamino--; }
}
async function esperarEnvios(tope) {
  const fin = Date.now() + (tope || 20000);
  // Un guardado tiene varios pasos: se espera a que no haya ninguno por un momento.
  for (let quieto = 0; quieto < 3 && Date.now() < fin;) {
    await new Promise(r => setTimeout(r, 150));
    quieto = _enCamino ? 0 : quieto + 1;
  }
}

async function _enviarWebhook(payload, extra) {
  const conSesion = _conCredencialesSesion(payload);
  _exigirSesion(conSesion);
  const escribe = !_ACCIONES_SOLO_LECTURA[payload.accion];
  if (escribe) _enCamino++;
  const cuerpo = JSON.stringify(conSesion);
  try {
    return await _llamarWebhook(signal => fetch(CFG.webhook, Object.assign({
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: cuerpo,
      signal,
    }, extra)), payload);
  } catch (e) { _siRechazanSesion(e, conSesion); throw e; }
  finally { if (escribe) _enCamino--; }
}

// Las lecturas también llevan la sesión en el cuerpo, sin agregar requestId.
async function _leerWebhook(params) {
  try { return await _enviarWebhook(params, { cache: 'no-store' }); }
  catch (e) {
    if (e.definitivo || !_esFalloTransitorio(e)) throw e;
    // `sinRed` conserva la distinción de esErrorSinRed (utils.js): red caída, no servidor lento.
    throw _errorRed(_sinSenal() ? 'Sin señal.' : 'El servidor no respondió. Inténtalo otra vez.', e,
      { sinRed: /failed to fetch|network ?error|load failed/i.test(e.message || '') });
  }
}
async function gasGet(params) { return _leerWebhook(params); }

// ── POST text/plain (sin preflight) ────────────────────────────
async function gasPost(payload) {
  if (_ACCIONES_SOLO_LECTURA[payload.accion]) return _leerWebhook(payload);
  if (_ACCIONES_CON_COLA[payload.accion]) return _enviarWebhook(payload);
  // Toda escritura viaja con requestId: es lo único que vuelve seguro el
  // reintento (el backend devuelve el resultado ya guardado en vez de volver a
  // escribir). Se pone aquí, no en cada llamada, para que una acción nueva quede
  // cubierta sin acordarse de nada.
  const huella = _huellaPedido(payload);
  const previo = _leerInciertos()[huella];
  if (previo && payload.requestId) payload.requestId = previo.id; // quien llama lo guarda (reservarCupo lo encola)
  else if (!payload.requestId) payload = Object.assign({}, payload, { requestId: previo ? previo.id : _nuevoRequestId() });
  const sinSenal = _sinSenal();
  try {
    let d;
    try { d = await _enviarWebhook(payload); }
    catch (e) {
      if (e.definitivo || !_esFalloTransitorio(e)) throw e;
      if (sinSenal && _sinSenal()) throw _errorRed('Sin señal: no se envió. Inténtalo cuando vuelva la señal.', e, { sinEnviar: true, sinRed: true });
      d = await _comprobarPedido(payload, e);
    }
    _anotarIncierto(huella, '', payload);
    return d;
  } catch (e) {
    if (!e.red) _anotarIncierto(huella, '', payload);
    else if (!e.sinEnviar) _anotarIncierto(huella, payload.requestId, payload);
    throw e;
  }
}

// ── Leer hoja → array de filas crudas ──────────────────────────
async function leerHoja(nombreHoja) {
  const d = await gasGet({ accion: 'leerHoja', hoja: nombreHoja });
  return d.values || [];
}

// ── CACHÉ en memoria con TTL ───────────────────────────────────
// Evita refetch innecesario al cambiar de pantalla (Home ↔ Buscar) y al
// abrir el wizard de informe. Vive en memoria de la pestaña: se borra
// al recargar y al cerrar sesión. Mutaciones (admin) invalidan la key
// correspondiente; el botón "Recargar" pasa { forzar: true }.
const CACHE_TTL_MS = 60 * 1000; // 60 segundos
const CACHE = {
  visitas:     { data: null, expiraEn: 0 },
  inspectores: { data: null, expiraEn: 0 },
};
function _cacheGet(key) {
  const c = CACHE[key];
  if (c && c.data && Date.now() < c.expiraEn) return c.data;
  return null;
}
function _cacheSet(key, data) {
  CACHE[key] = { data, expiraEn: Date.now() + CACHE_TTL_MS };
}
function invalidarCache(key) {
  const claves = key ? [key] : Object.keys(CACHE);
  claves.forEach(k => { CACHE[k] = { data: null, expiraEn: 0 }; });
  // Tras una escritura la copia local ya no refleja la BD: la siguiente
  // lectura va primero a la red (con la copia solo como plan B sin conexión).
  if (claves.indexOf('visitas') >= 0) { _genVisitas++; _visitasSucias = true; }
  // Solo por clave explícita: el logout (sin clave) no cambia la lista pública.
  if (key === 'inspectores') _inspectoresSucios = true;
}

// ── Copia local de datos (IndexedDB) ───────────────────────────
// Base propia, separada de cu_offline_v1: esa la versionan offline-queue.js
// y el Service Worker, y compartirla obligaría a coordinar sus upgrades.
const _SNAP_DB = 'cu_datos_v1';
const _SNAP_STORE = 'kv';
const _SNAP_VISITAS = 'bd_visitas';
// Hora de la última confirmación contra la red, aparte de la copia: un
// «sin cambios» la renueva sin reescribir los 1,1 MB. Sin ella, al reabrir la
// app el botón decía la hora del último CAMBIO bajado («hace 15 h»).
const _SNAP_VISITAS_TS = 'bd_visitas_ts';
let _snapDbPromesa = null;
function _snapDb() {
  if (!_snapDbPromesa) {
    _snapDbPromesa = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('sin IndexedDB')); return; }
      const req = indexedDB.open(_SNAP_DB, 1);
      req.onupgradeneeded = () => { req.result.createObjectStore(_SNAP_STORE); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).catch(e => { _snapDbPromesa = null; throw e; });
  }
  return _snapDbPromesa;
}
async function _snapOperar(modo, fn) {
  if (_datosAjenos()) return null; // la copia es de quien entró en otra pestaña
  try {
    const db = await _snapDb();
    if (_datosAjenos()) return null;
    return await new Promise(res => {
      const req = fn(db.transaction(_SNAP_STORE, modo).objectStore(_SNAP_STORE));
      req.onsuccess = () => res(req.result === undefined ? null : req.result);
      req.onerror = () => res(null);
    });
  } catch (e) { return null; }
}
const _snapLeer    = clave        => _snapOperar('readonly',  s => s.get(clave));
const _snapGuardar = (clave, val) => _snapOperar('readwrite', s => s.put(val, clave));
const _snapBorrar  = clave        => _snapOperar('readwrite', s => s.delete(clave));

// ── Estado de BD VISITAS en la pestaña ─────────────────────────
// Inicio pinta al instante con la última copia conocida (memoria o IndexedDB)
// y la refresca por detrás; si la BD cambió, avisa con el evento
// 'cu-visitas-actualizadas' (ver suscribirVisitas). Antes cada arranque bajaba
// 1,1 MB por el salto de Google que se cuelga, sin nada que mostrar mientras.
let _visitasUltimas = null;   // último resultado servido (red o copia local)
let _visitasDeRed = false;    // _visitasUltimas vino de la red en esta pestaña
let _firmaVisitas = '';       // JSON de values + filas de _visitasUltimas (detecta cambios)
let _hashVisitas = '';        // firma (MD5) que dio el servidor para esos values; '' = no mandarla
let _visitasSucias = false;   // hubo escritura desde la última descarga
let _visitasTs = 0;           // cuándo se confirmó la copia contra la red (o el snapshot local)
let _visitasFallo = '';       // mensaje del último refresco fallido; '' = el último salió bien
let _genVisitas = 0;          // sube con cada invalidarCache('visitas')
let _visitasEnVuelo = null;   // { gen, promesa } — una sola descarga compartida
let _snapVisitasLeida = null; // promesa de la lectura única de IndexedDB
let _resolverPrimeraCarga = null;
const _primeraCargaVisitas = new Promise(res => { _resolverPrimeraCarga = res; });

// `nums` (respuesta compacta del backend): número real de fila en el Sheet de
// cada fila de datos. Sin él la hoja vino entera y la fila es la posición.
// Es el número donde se escribe al guardar: nunca deducirlo de la posición
// si el backend filtró filas.
function _procesarVisitas(filas, nums) {
  if (!filas || !filas.length) return { headers: [], datos: [], noCompetencia: [] };
  const headers = filas[0];
  const conNums = Array.isArray(nums) && nums.length === filas.length - 1;
  const jAt = headers.findIndex(h => (h || '').toString().trim().toUpperCase() === 'ATENCION PQR');
  const jEst = headers.findIndex(h => (h || '').toString().trim().toUpperCase() === 'ESTADO VISITA');
  const todas = filas.slice(1)
    .map((fila, i) => {
      const obj = { _idx: conNums ? nums[i] : i + 2 };
      headers.forEach((h, j) => {
        const val = (fila[j] !== undefined && fila[j] !== null) ? fila[j].toString().trim() : '';
        obj[(h || '').toString().trim()] = val;
        obj[j] = val;
      });
      return obj;
    })
    .filter(o => o['RADICADO'] && o['RADICADO'].trim() !== '')
    // Fila propia de una PQR marcada como reiterada de otro caso: no es una
    // visita por hacer (mismo criterio que _compactarBdVisitas del backend).
    .filter(o => jEst < 0 || (o[jEst] || '').toUpperCase() !== 'REITERADO')
    // Inspección al lugar cancelada desde la Agenda (2026-11-24): no se hará.
    // La fila queda en el Sheet; en la app no sale en ninguna pantalla.
    .filter(o => jEst < 0 || (o[jEst] || '').toUpperCase() !== 'CANCELADO')
    // Radicado anulado por el admin (2026-12-17): registrado por error.
    .filter(o => jEst < 0 || (o[jEst] || '').trim().toUpperCase() !== 'ANULADO');
  // NO COMPETENCIA fuera de la app (decisión del usuario, 2026-09-25), salvo
  // Buscar: un radicado viejo tiene que encontrarse (2026-10-15). Van aparte,
  // en `noCompetencia`, y solo Buscar las junta con `datos`.
  // Una inspección al lugar no es caducidad: el despacho tiene el proceso
  // abierto (2026-11-03). Sin esto, la de un radicado de hace más de 3 años
  // quedaba escondida al visitador que tiene que ir.
  // Tampoco una visita ASIGNADA o INICIADA (2026-11-05): la columna A solo mira
  // la fecha de radicado, y la visita por hacer desaparecía de Mis visitas.
  const esNC = o => jAt >= 0 && _esNoCompetencia(o[jAt]) &&
    !/INSPECCI[OÓ]N AL LUGAR/i.test(String(o['DILIGENCIA'] || '')) &&
    !/^(INICIAD|ASIGNAD)[OA]$/.test(String(jEst >= 0 ? o[jEst] : '').trim().toUpperCase());
  return { headers, datos: todas.filter(o => !esNC(o)), noCompetencia: todas.filter(esNC) };
}

function _esNoCompetencia(v) {
  return /NO\s+COMPETENCIA/.test(String(v == null ? '' : v).toUpperCase());
}

// Clave de cambio: values + números de fila (misma hoja con otras filas
// omitidas también es un cambio, porque mueve los _idx).
function _claveVisitas(json, nums) {
  return json + '#' + (Array.isArray(nums) ? nums.join(',') : '');
}

// Última copia conocida sin tocar la red: memoria o, al arrancar, IndexedDB.
function _visitasLocales() {
  if (_visitasUltimas) return Promise.resolve(_visitasUltimas);
  if (!_snapVisitasLeida) {
    _snapVisitasLeida = Promise.all([_snapLeer(_SNAP_VISITAS), _snapLeer(_SNAP_VISITAS_TS)]).then(([reg, tsConf]) => {
      if (_visitasUltimas) return _visitasUltimas; // la red ganó mientras se leía
      if (!reg || typeof reg.json !== 'string') return null;
      const nums = Array.isArray(reg.filas) ? reg.filas : null;
      _visitasUltimas = _procesarVisitas(JSON.parse(reg.json), nums);
      _firmaVisitas = _claveVisitas(reg.json, nums);
      _hashVisitas = typeof reg.firma === 'string' ? reg.firma : '';
      // La confirmación solo vale si es de esta copia (misma firma del servidor).
      const tsCopia = typeof reg.ts === 'number' ? reg.ts : 0;
      const conf = tsConf && tsConf.firma === _hashVisitas && typeof tsConf.ts === 'number' ? tsConf.ts : 0;
      _visitasTs = Math.max(tsCopia, conf);
      return _visitasUltimas;
    }).catch(() => null);
  }
  return _snapVisitasLeida;
}

// «¿Cambió algo?»: con copia en mano se manda su firma y, si la BD no cambió,
// el backend responde sinCambios (~100 bytes) en vez de los 1,1 MB de la hoja.
// Si la copia se tocó mientras el pedido viajaba (parche local), un sinCambios
// ya no la describe: se pide la hoja entera. Backend sin soporte: ignora la
// firma y manda values como siempre.
async function _pedirHojaVisitas() {
  const firma = _visitasUltimas ? _hashVisitas : '';
  const params = { accion: 'leerHoja', hoja: CFG.hoja, compacto: '1' };
  if (firma) params.firma = firma;
  const d = await gasGet(params);
  if (d.sinCambios) {
    if (firma && firma === _hashVisitas && _visitasUltimas) return { sinCambios: true, firma };
    return _pedirHojaCompleta();
  }
  return _respuestaHoja(d);
}
async function _pedirHojaCompleta() {
  return _respuestaHoja(await gasGet({ accion: 'leerHoja', hoja: CFG.hoja, compacto: '1' }));
}
function _respuestaHoja(d) {
  return { values: d.values || [], filas: Array.isArray(d.filas) ? d.filas : null, firma: d.firma || '' };
}

function _avisarEstadoVisitas() {
  try { window.dispatchEvent(new CustomEvent('cu-visitas-estado')); } catch (e) {}
}
// La copia quedó confirmada contra la red: hora en memoria y en IndexedDB
// (atada a la firma, para no prestársela a otra copia).
function _confirmarVisitas() {
  _visitasTs = Date.now();
  _visitasFallo = '';
  _snapGuardar(_SNAP_VISITAS_TS, { ts: _visitasTs, firma: _hashVisitas });
  _avisarEstadoVisitas();
}

function _descargarVisitas() {
  const gen = _genVisitas;
  // Todas las pantallas (y "Recargar") comparten la descarga en curso, salvo
  // que haya habido una escritura después de lanzarla: esa podría no incluirla.
  if (_visitasEnVuelo && _visitasEnVuelo.gen === gen) return _visitasEnVuelo.promesa;
  const promesa = _pedirHojaVisitas().then(r => {
    if (r.sinCambios) {
      // La BD sigue siendo la que describe la copia: queda confirmada de red.
      if (gen === _genVisitas) {
        _visitasDeRed = true;
        _visitasSucias = false;
        _confirmarVisitas();
        _cacheSet('visitas', _visitasUltimas);
      }
      return _visitasUltimas;
    }
    const values = r.values;
    if (gen !== _genVisitas) return _procesarVisitas(values, r.filas); // se entrega, no se guarda como vigente
    const json = JSON.stringify(values);
    const clave = _claveVisitas(json, r.filas);
    const cambio = clave !== _firmaVisitas || !_visitasUltimas;
    const firmaNueva = r.firma !== _hashVisitas;
    if (cambio) _visitasUltimas = _procesarVisitas(values, r.filas);
    _firmaVisitas = clave;
    _hashVisitas = r.firma;
    _visitasDeRed = true;
    _visitasSucias = false;
    _confirmarVisitas();
    _cacheSet('visitas', _visitasUltimas);
    if (cambio || firmaNueva) _snapGuardar(_SNAP_VISITAS, { json, filas: r.filas, firma: r.firma, ts: Date.now() });
    if (cambio) {
      try { window.dispatchEvent(new CustomEvent('cu-visitas-actualizadas')); } catch (e) {}
    }
    return _visitasUltimas;
  }, e => {
    // Antes el fallo solo iba a la consola: la app seguía mostrando la copia
    // vieja (visitas ya iniciadas como asignadas) sin decir nada.
    _visitasFallo = (e && e.message) || 'sin respuesta';
    _avisarEstadoVisitas();
    throw e;
  }).finally(() => {
    if (_visitasEnVuelo && _visitasEnVuelo.promesa === promesa) _visitasEnVuelo = null;
    _resolverPrimeraCarga();
  });
  _visitasEnVuelo = { gen, promesa };
  return promesa;
}

// ── Leer BD VISITAS con headers → datos[{header:val, _idx}] ────
// Sin opciones: copia de red de hace <60 s, o la última copia conocida al
// instante (refrescándola por detrás). { forzar:true } espera a la red.
// La copia se sirve también cuando está sucia (hubo una escritura): antes eso
// dejaba Inicio en "Cargando…" justo al volver de guardar. Lo guardado desde
// este dispositivo ya viene aplicado (_parchearVisitaLocal) y lo demás llega
// con el refresco; abrir el formulario sigue esperando la red (obtenerFilaVigente).
async function leerVisitas(opts) {
  if (opts && opts.forzar) return _descargarVisitas();
  const hit = _cacheGet('visitas');
  if (hit) return hit;
  const local = await _visitasLocales();
  if (local) {
    _descargarVisitas().catch(e => console.warn('[visitas] actualización en segundo plano: ' + e.message));
    return local;
  }
  return _descargarVisitas();
}

// Aplica a la copia en memoria lo que acaba de confirmar el servidor, para que
// la lista muestre el guardado sin esperar la descarga completa. `valores` es
// el payload posicional de guardarVisita (arranca en la columna B). No toca
// _firmaVisitas: la próxima descarga trae la fila real y re-pinta si difiere.
// `porNombre`: columnas que viajan fuera de `valores` ({ ENCABEZADO: valor }).
function _parchearVisitaLocal(fila, valores, ultimaMod, porNombre) {
  const base = _visitasUltimas;
  fila = parseInt(fila, 10);
  if (!base || !base.headers.length || !fila || !Array.isArray(valores)) return;
  const headers = base.headers;
  const previa = base.datos.find(o => o._idx === fila);
  const obj = Object.assign({ _idx: fila }, previa);
  if (!previa) headers.forEach((h, j) => { obj[(h || '').toString().trim()] = ''; obj[j] = ''; });
  const poner = (j, v) => {
    const val = (v !== undefined && v !== null) ? v.toString().trim() : '';
    obj[(headers[j] || '').toString().trim()] = val;
    obj[j] = val;
  };
  valores.forEach((v, i) => { if (i + 1 < headers.length) poner(i + 1, v); });
  const jMod = headers.findIndex(h => (h || '').toString().trim() === 'ULTIMA_MODIFICACION');
  if (jMod >= 0 && ultimaMod) poner(jMod, ultimaMod);
  Object.keys(porNombre || {}).forEach(nombre => {
    const j = headers.findIndex(h => (h || '').toString().trim() === nombre);
    if (j >= 0) poner(j, porNombre[nombre]);
    else obj[nombre] = String(porNombre[nombre] || '').trim(); // la columna aún no existía
  });
  if (!obj['RADICADO']) return;
  const datos = previa
    ? base.datos.map(o => (o === previa ? obj : o))
    : base.datos.concat([obj]).sort((a, b) => a._idx - b._idx);
  _visitasUltimas = { headers, datos, noCompetencia: base.noCompetencia || [] };
  _hashVisitas = ''; // la copia ya no es la que firmó el servidor
  try { window.dispatchEvent(new CustomEvent('cu-visitas-actualizadas')); } catch (e) {}
}

// Las pantallas que listan visitas se re-pintan cuando la actualización en
// segundo plano trae cambios. Devuelve la función para desuscribirse.
function suscribirVisitas(fn) {
  const h = () => fn();
  window.addEventListener('cu-visitas-actualizadas', h);
  return () => window.removeEventListener('cu-visitas-actualizadas', h);
}

// Lo que otro equipo cambió (el admin completa desde su escritorio, el
// inspector tiene Inicio abierto en el teléfono) solo llegaba al volver a
// entrar a una pantalla. Al volver a la app y cada 5 min con ella a la vista
// se pregunta «¿cambió algo?»: con la firma, si no cambió la respuesta es de
// ~100 bytes; si cambió, las pantallas se re-pintan por 'cu-visitas-actualizadas'.
// Si el último refresco falló, se reintenta cada minuto en vez de cada 5.
const VISITAS_REFRESCO_MS = 5 * 60 * 1000;
function _refrescarVisitasSiViejas(e) {
  if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
  if (!_visitasUltimas || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  const tope = (e && e.type === 'visibilitychange') || _visitasFallo ? CACHE_TTL_MS : VISITAS_REFRESCO_MS;
  if (Date.now() - _visitasTs < tope) return;
  _descargarVisitas().catch(err => console.warn('[visitas] refresco: ' + err.message));
}
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('visibilitychange', _refrescarVisitasSiViejas);
  setInterval(_refrescarVisitasSiViejas, 60 * 1000);
}

// Resuelve cuando termina (bien o mal) la primera descarga de la BD: las
// precargas pesadas de app.jsx esperan a esto para no quitarle ancho de banda.
function esperarPrimeraCargaVisitas() { return _primeraCargaVisitas; }

// Cuándo (ms epoch) quedó confirmada la copia de BD VISITAS contra la red —
// 0 si todavía no hay ninguna en esta pestaña. Lo pinta el «Actualizado hace
// N min» de la barra superior; también cuenta el snapshot local del arranque,
// que es lo que la primera pantalla sirve.
function ultimaDescargaVisitas() { return _visitasTs; }
// Mensaje del último refresco fallido ('' si salió bien). Cambia con el
// evento 'cu-visitas-estado'.
function falloDescargaVisitas() { return _visitasFallo; }

// Fila con la que se abre el formulario. Si la lista se pintó con la copia
// local y la red aún no confirmó, espera la descarga en curso (máx. 12 s):
// abrir el formulario con datos viejos haría que el Guardar chocara con el
// control de conflictos. Sin red, sigue con la fila que se tocó.
let _filaSinVerificar = false;   // la última fila entregada salió de la copia, sin confirmar
function filaSinVerificar() { return _filaSinVerificar; }
async function obtenerFilaVigente(fila, respaldo) {
  _filaSinVerificar = false;
  const buscar = res => {
    const f = res && res.datos.find(x => x._idx === fila);
    // Si alguien borró u ordenó filas en el Sheet, el _idx ya es otra visita.
    return (f && respaldo && f['RADICADO'] === respaldo['RADICADO'] &&
      (!(respaldo.ID_VISITA || f.ID_VISITA) || f.ID_VISITA === respaldo.ID_VISITA)) ? f : respaldo;
  };
  if (!fila) return respaldo;
  if (_visitasDeRed && !_visitasSucias) return buscar(_visitasUltimas);
  // En campo sin señal no hay nada que confirmar: los reintentos solo
  // retrasarían ~6 s la apertura.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { _filaSinVerificar = true; return respaldo; }
  try {
    const res = await Promise.race([
      _descargarVisitas(),
      new Promise((_, rej) => setTimeout(() => rej(new Error('espera agotada')), 12000)),
    ]);
    return buscar(res);
  } catch (e) { _filaSinVerificar = true; return respaldo; }
}

function _olvidarVisitasLocales() {
  _visitasUltimas = null; _visitasDeRed = false; _firmaVisitas = ''; _hashVisitas = '';
  _snapVisitasLeida = null;
  _visitasTs = 0; _visitasFallo = '';
  _snapBorrar(_SNAP_VISITAS);
  _snapBorrar(_SNAP_VISITAS_TS);
  _snapBorrar(_SNAP_PROCESOS);
  _snapBorrar(_SNAP_PROCESOS_TS);
  _procMem = null; _procVuelo = null; _procGen++;
}

// ── Normalizar estado (igual que app.js) ───────────────────────
function normalizarEstado(s) {
  return (s || '').toString().toUpperCase().replace(/[ÁÀÄ]/g, 'A').replace(/[ÉÈË]/g, 'E')
    .replace(/[ÍÌÏ]/g, 'I').replace(/[ÓÒÖ]/g, 'O').replace(/[ÚÙÜ]/g, 'U').trim();
}

// ── LOGIN (server-side) ────────────────────────────────────────
// El cliente nunca ve la tabla USUARIOS. Envía el hash y recibe solo
// los campos públicos del usuario verificado.
async function login(nombre, pin) {
  const pinHash = await hashPin(pin);
  try {
    const d = await gasPost({ accion: 'login', nombre, hash: pinHash });
    return {
      ok:      true,
      usuario: d.usuario,
      cargo:   d.cargo || 'Inspector',
      rol:     (d.rol || 'INSPECTOR').toUpperCase(),
      ...sessionPermissions(d),
      hash:    d.llave || pinHash, // lo que se guarda en el equipo: la llave, no el PIN
      // PIN temporal (lo generó el admin): hay que elegir el propio antes de entrar.
      debeCambiarPin: !!d.debeCambiarPin,
    };
  } catch (e) {
    // gasPost lanza con el mensaje del backend cuando la respuesta llegó
    // (ej. 'Credenciales inválidas' o el aviso de rate-limit): ese mensaje
    // es útil y debe llegar al usuario. Antes el catch devolvía siempre
    // "Error de conexión" — un PIN equivocado parecía un problema de red.
    // Para llegar aquí gasPost ya reintentó 3 veces (ver _llamarWebhook).
    const m = (e && e.message) || '';
    const esRed = !m || (e && e.red) || /HTTP \d/.test(m) || _esFalloTransitorio(e);
    return { ok: false, red: !!esRed, error: esRed ? (_sinSenal() ? 'Sin señal. Se necesita conexión para entrar.' : 'El servidor no respondió. Inténtalo otra vez.') : m };
  }
}

// ── Inspectores activos (público, para combo del login) ────────
// El backend devuelve solo {nombre, cargo, rol} — sin hashes.
// Cacheado en memoria (TTL 60s). { forzar:true } para refetch.
// También en localStorage (son datos públicos: nombre, cargo, rol): la pantalla
// de login quedaba con el combo deshabilitado hasta que respondiera el webhook.
// Ahora sale al instante con la última lista y la refresca por detrás;
// { onActualizado } recibe la lista nueva si cambió.
const _LS_INSPECTORES = 'cu_inspectores_v1';
let _inspectoresSucios = false;
let _inspectoresEnVuelo = null;

function _descargarInspectores() {
  if (_inspectoresEnVuelo) return _inspectoresEnVuelo;
  _inspectoresEnVuelo = gasGet({ accion: 'listarInspectoresActivos' }).then(d => {
    const lista = d.inspectores || [];
    _cacheSet('inspectores', lista);
    _inspectoresSucios = false;
    try { localStorage.setItem(_LS_INSPECTORES, JSON.stringify(lista)); } catch (e) {}
    // «Hace audiencias» de Equipo: los filtros y formularios abiertos se ponen al día.
    if (typeof window !== 'undefined' && window.procFijarSustanciadores && window.procFijarSustanciadores(lista)) {
      window.dispatchEvent(new CustomEvent('cu-equipo-audiencias'));
    }
    return lista;
  }).finally(() => { _inspectoresEnVuelo = null; });
  return _inspectoresEnVuelo;
}

async function listarInspectoresActivos(opts) {
  const forzar = !!(opts && opts.forzar);
  if (!forzar) {
    const hit = _cacheGet('inspectores');
    if (hit) return hit;
    let local = null;
    try { local = JSON.parse(localStorage.getItem(_LS_INSPECTORES) || 'null'); } catch (e) {}
    if (Array.isArray(local) && local.length && !_inspectoresSucios) {
      const cb = opts && opts.onActualizado;
      _descargarInspectores().then(lista => {
        if (cb && JSON.stringify(lista) !== JSON.stringify(local)) cb(lista);
      }).catch(() => {});
      return local;
    }
  }
  return _descargarInspectores();
}

// ── ADMIN: usuarios completos ──────────────────────────────────
// Solo ADMIN: decide la sesión, que ya va en el pedido.
async function listarUsuariosAdmin() {
  const s = SESSION.leer();
  if (!s || !s.hash) throw new Error('Sesión inválida');
  const d = await gasPost({ accion: 'listarUsuariosAdmin' });
  // Catálogo de permisos y lo que trae cada rol (backend de permisos por
  // persona, 2026-12-16). Con un backend viejo no llegan: Equipo no muestra
  // el bloque de permisos.
  _permisosCatalogo = { catalogo: d.catalogo || null, porRol: d.permisosPorRol || null };
  return d.usuarios || [];
}
// Lo último que mandó listarUsuariosAdmin: { catalogo, porRol } o nulls.
let _permisosCatalogo = { catalogo: null, porRol: null };
function catalogoPermisos() { return _permisosCatalogo; }

// Permisos de una persona (solo ADMIN, nunca sobre sí mismo). Lo que no se
// manda se conserva en el servidor. → { ok, sinCambios?, usuario }
async function guardarPermisosUsuario(fila, nombreConocido, cambios) {
  const d = await gasPost(Object.assign({ accion: 'guardarPermisosUsuario', fila, nombreConocido }, cambios || {}));
  if (d && d.ok === false) throw new Error(d.error || 'No se pudieron guardar los permisos.');
  // Un servidor anterior al 2026-12-23 ignora `rol`: no se da por guardado.
  if (cambios && cambios.rol && d && d.usuario && d.usuario.rol !== cambios.rol) {
    throw new Error('El rol no cambió. Recarga la app y vuelve a intentarlo.');
  }
  // «Recibe visitas» e «Inspecciones al lugar» salen en la lista pública.
  invalidarCache('inspectores');
  return d;
}

// «Mis pestañas»: ocultar y ordenar las propias. Quedan en la sesión de este equipo y, por el servidor, en los demás.
async function guardarMisPestanas(ocultas, orden) {
  const d = await gasPost({ accion: 'guardarMisPestanas', ocultas, orden });
  if (!d || !d.ok || !d.pestanas) throw new Error((d && d.error) || 'No se guardaron tus pestañas.');
  const s = SESSION.leer();
  if (s) {
    localStorage.setItem('cu_permissions', JSON.stringify(sessionPermissions(Object.assign({}, s, { pestanas: d.pestanas }))));
    window.dispatchEvent(new CustomEvent('cu-permisos-actualizados'));
  }
  return d;
}

// «Hace audiencias» de una persona y sus cupos (solo ADMIN). Con `simular` solo cuenta qué cambiaría.
async function guardarAudienciasPersona(u, cambios) {
  const d = await gasPost(Object.assign({ accion: 'guardarAudienciasPersona', fila: u.fila, nombreConocido: u.nombre,
    conocido: u.audienciasVersion }, cambios));
  if (!d || d.ok === false) throw new Error((d && d.error) || 'No se guardó.');
  if (!cambios.simular) { invalidarCache('inspectores'); listarInspectoresActivos({ forzar: true }).catch(() => {}); }
  return d;
}

async function toggleActivo(fila, nuevoEstado) {
  const r = await gasPost({ accion: 'toggleActivo', fila, estado: nuevoEstado });
  // Activar/desactivar cambia la lista pública de inspectores: invalidamos.
  invalidarCache('inspectores');
  return r;
}

// ── ADMIN fase 2: PIN temporal, rol y Bandeja (backend @134) ─────
// El admin ya no teclea el PIN de nadie: genera uno temporal que ve una sola
// vez. El requestId que gasPost agrega hace que un reintento devuelva el MISMO
// PIN (dedup del backend) en vez de generar otro.
async function generarPinTemporal(fila, nombreConocido) {
  const d = await gasPost({ accion: 'generarPinTemporal', fila, nombreConocido });
  return { pin: d.pin, nombre: d.nombre, vence: d.vence };
}
// Para un celular perdido: saca a la persona de todos sus equipos. Su PIN no cambia.
async function cerrarSesiones(fila, nombreConocido) {
  return gasPost({ accion: 'cerrarSesiones', fila, nombreConocido });
}

// Cambia el PIN de quien usa la app. pinActual se omite con un PIN temporal.
async function cambiarMiPin(pinNuevo, pinActual) {
  const hashNuevo = await hashPin(pinNuevo);
  const payload = { accion: 'cambiarMiPin', hashNuevo };
  if (pinActual) payload.hashActual = await hashPin(pinActual);
  payload.requestId = _nuevoRequestId();
  const usuario = _duenoLocal();
  let nueva = '';
  try { localStorage.setItem(_CLAVE_CAMBIANDO_PIN, String(Date.now())); } catch (e) { /* sin almacenamiento */ }
  try {
    try { nueva = (await gasPost(payload)).llave || hashNuevo; }
    catch (e) {
      // Si el cambio entró y se perdió la respuesta, la llave vieja ya no sirve ni para
      // reintentar ni para preguntar: se prueba a entrar con el PIN nuevo.
      if (!e.red && !esRechazoSesion(e)) throw e;
      if (e.respuesta && e.respuesta.bloqueado) throw e;
      const r = await login(usuario, pinNuevo);
      if (!r.ok) throw e.incierto || r.red ? new Error('No sabemos si el PIN cambió: se perdió la conexión. Cuando vuelva, entra con el nuevo; si no sirve, sigue siendo el de antes.') : e;
      nueva = r.hash;
    }
    // Si entretanto salió o entró otra persona en este equipo, la sesión guardada no se toca.
    if (_duenoLocal() === usuario && _leerLocal('cu_usuario') === usuario) SESSION.actualizarHash(nueva);
  } finally { try { localStorage.removeItem(_CLAVE_CAMBIANDO_PIN); } catch (e) { /* sin almacenamiento */ } }
  return { ok: true };
}

// Agrega una persona a USUARIOS. Con conPin la respuesta trae su PIN temporal
// en claro ({pin, vence}): se muestra una vez y no se guarda en ningún lado.
async function agregarUsuario({ nombre, cargo, rol, conPin }) {
  const d = await gasPost({ accion: 'agregarUsuario', nombre, cargo, rol, conPin: !!conPin });
  invalidarCache('inspectores'); // la lista pública de inspectores cambia
  return { fila: d.fila, nombre: d.nombre, rol: d.rol, pin: d.pin || '', vence: d.vence || '' };
}

// Acceso al gestor documental (solo ADMIN). La clave viaja una vez al servidor
// y nunca vuelve: la app solo sabe quién la cambió y si el gestor la aceptó.
async function estadoAccesoGestor() {
  return gasPost({ accion: 'estadoAccesoGestor' });
}
async function guardarAccesoGestor(usuarioGestor, claveGestor) {
  return gasPost({ accion: 'guardarAccesoGestor', usuarioGestor, claveGestor });
}

async function leerPendientesAdmin() {
  const d = await gasPost({ accion: 'leerPendientesAdmin' });
  return { hallazgos: d.hallazgos || [], informesRechazados: d.informesRechazados || [] };
}

// Exportar desde Buscar (E5d): el backend deja la exportación en LOG_AUDITORIA
// (solo admin y supervisor). Si falla, el cliente no arma el archivo.
async function registrarExportacion(filas, columnas, personales, filtros) {
  return gasPost({ accion: 'registrarExportacion', filas, columnas, personales, filtros });
}
async function cargarXLSX() {
  if (window.XLSX && window.XLSX.utils) return window.XLSX;
  await cargarScript(XLSX_URL);
  if (!(window.XLSX && window.XLSX.utils)) throw new Error('No se pudo cargar el generador de Excel');
  return window.XLSX;
}

async function marcarHallazgoRevisado(filaHoja, radicado, estado) {
  return gasPost({ accion: 'marcarHallazgoRevisado', filaHoja, radicado, estado });
}

// ── ADMIN: reporte mensual de evidencias ([SEC:ReporteEvidencias]) ──
// Historial: filas de la hoja REPORTES_EVIDENCIAS (una por visita reportada).
async function leerReportesEvidencias() {
  const d = await gasPost({ accion: 'leerReportesEvidencias' });
  return d.filas || [];
}

// Crea (o reemplaza) la carpeta del mes en Drive con una subcarpeta por
// visita —nombre = dirección— con el acta y el registro fotográfico en PDF.
// `visitas` en el orden del reporte: [{ idVisita, fila, radicado }].
// `reemplaza`: marca del reporte que la persona aceptó reemplazar. Si el mes tiene otro, el servidor
// no toca nada y aquí vuelve { yaExiste: true, marca, fecha, por } (2026-12-23).
// Escritura con requestId (gasPost): un reintento por el 404 de /macros/echo
// devuelve el mismo resultado en vez de generar dos veces.
async function generarReporteEvidencias(mes, visitas, reemplaza) {
  let r;
  try { r = await gasPost({ accion: 'generarReporteEvidencias', mes, visitas, reemplaza: reemplaza || '' }); }
  catch (e) {
    if (e && e.respuesta && e.respuesta.yaExiste) return e.respuesta;
    throw e;
  }
  // Si un acta no tenía PDF, el backend lo genera y llena LINK_PDF_ACTA.
  invalidarCache('visitas');
  return r;
}

// ── ADMIN: reglas de agenda (hoja CONFIG_AGENDA) ────────────────
// Leer requiere verTodo. Guardar y bloquear días requieren reglasAgenda.
// Reglas de la agenda (meta por inspector e inspectores que reciben visitas).
// Cambian solo desde ⚙ Reglas, así que la última copia se sirve al instante y
// se confirma por detrás (como listarInspectoresActivos): Agenda ya no espera
// un viaje al servidor para leer dos valores. `onActualizado(cfg)` avisa si
// la del servidor era otra. { forzar: true } espera a la red.
const _LS_CONFIG_AGENDA = 'cu_config_agenda_v1';
async function _descargarConfigAgenda() {
  const d = await gasPost({ accion: 'leerConfigAgenda' });
  const cfg = d.config || null;
  if (cfg) { try { localStorage.setItem(_LS_CONFIG_AGENDA, JSON.stringify(cfg)); } catch (e) {} }
  return cfg;
}
async function leerConfigAgenda(opts) {
  if (!(opts && opts.forzar)) {
    let local = null;
    try { local = JSON.parse(localStorage.getItem(_LS_CONFIG_AGENDA) || 'null'); } catch (e) {}
    if (local && typeof local === 'object') {
      const cb = opts && opts.onActualizado;
      _descargarConfigAgenda().then(cfg => {
        if (cb && cfg && JSON.stringify(cfg) !== JSON.stringify(local)) cb(cfg);
      }).catch(() => {});
      return local;
    }
  }
  return _descargarConfigAgenda();
}

async function guardarConfigAgenda(config) {
  const r = await gasPost(Object.assign({ accion: 'guardarConfigAgenda' }, config));
  invalidarCache('inspectores'); // el filtro de agenda.jsx depende de esta config
  // La copia local queda con lo que se acaba de guardar, normalizado como lo
  // guarda el backend (guardarConfigAgendaBackend: número y nombres en
  // mayúsculas).
  if (r && r.ok !== false) {
    try {
      const prev = JSON.parse(localStorage.getItem(_LS_CONFIG_AGENDA) || 'null') || {};
      localStorage.setItem(_LS_CONFIG_AGENDA, JSON.stringify({
        visitasPorInspector: parseInt(config.visitasPorInspector, 10),
        inspectoresAgenda: (config.inspectoresAgenda || []).map(x => String(x || '').trim().toUpperCase()).filter(Boolean),
        bloqueos: prev.bloqueos || [] }));
    } catch (e) {}
  }
  return r;
}

// Días bloqueados de la Agenda (2026-12-09; solo ADMIN). El backend devuelve
// la lista vigente, que queda en la copia local de las reglas.
function _guardarBloqueosLocal(bloqueos) {
  try {
    const prev = JSON.parse(localStorage.getItem(_LS_CONFIG_AGENDA) || 'null') || {};
    prev.bloqueos = bloqueos || [];
    localStorage.setItem(_LS_CONFIG_AGENDA, JSON.stringify(prev));
  } catch (e) {}
}
// { desde, hasta, inspector ('' = todo el equipo), motivo }
async function bloquearDiaAgenda(datos) {
  const r = await gasPost(Object.assign({ accion: 'bloquearDiaAgenda' }, datos));
  if (r && r.ok !== false && r.bloqueos) _guardarBloqueosLocal(r.bloqueos);
  return r;
}
async function quitarBloqueoAgenda(id) {
  const r = await gasPost({ accion: 'quitarBloqueoAgenda', id: id });
  if (r && r.ok !== false && r.bloqueos) _guardarBloqueosLocal(r.bloqueos);
  return r;
}

// ── Procesos (2026-12-15): base de procesos, audiencias y consecutivo ──
// Contrato: procesos_hojas.js (PROYECTO CODE). Ver y gestionar son permisos distintos.
// Las escrituras viajan con requestId
// (gasPost): un reintento devuelve el mismo número, no reparte otro.
// Copia en el equipo (2026-12-22): la lista pesa varios MB y casi nunca cambia
// entre dos entradas. Se guarda con su firma y a nombre de quien la leyó; el
// servidor responde «sin cambios» y se usa la copia. Se borra al cerrar sesión.
const _SNAP_PROCESOS = 'procesos';
function _duenoCopiaProcesos() {
  const s = SESSION.leer();
  return s && s.usuario ? s.usuario : '';
}
// Lo guardado es la respuesta tal como llega (compacta, un tercio del tamaño); la hora en que se confirmó va
// aparte para no reescribir varios MB cada vez que el servidor dice «sin cambios».
const _SNAP_PROCESOS_TS = 'procesos_ts';
let _procMem = null;     // { quien, r, ts }: lo último ya armado; las pantallas comparten el mismo objeto
let _procVuelo = null;   // { quien, gen, p }: la descarga en curso, una para todas las pantallas
let _procGen = 0;        // sube con cada cambio: una descarga que empezó antes no se comparte
// Las tablas compactas (_procTabla, servidor) → los objetos de siempre, con todas sus columnas.
function _expandirProcesos(r) {
  if (!r || !r.tablas) return r;
  const filas = t => ((t && t.filas) || []).map(f => {
    const o = {};
    t.enc.forEach((k, j) => { if (k) o[k] = f[j] ? f[j] : ''; });
    return o;
  });
  const porProceso = l => {
    const out = {};
    l.forEach(x => { const k = x.PROCESO || ''; (out[k] = out[k] || []).push(x); });
    return out;
  };
  const t = r.tablas;
  return { ok: true, firma: r.firma, citas: r.citas || {}, citasError: !!r.citasError, resumenes: r.resumenes || {}, procesos: filas(t.procesos),
    actuaciones: porProceso(filas(t.actuaciones)), personas: porProceso(filas(t.personas)),
    pendientes: porProceso(filas(t.pendientes).filter(x => !String(x.REVISADO_EN || '').trim())) };
}
// → { r, ts } o null. `r` es la última respuesta completa de listarProcesos.
async function copiaProcesos() {
  const quien = _duenoCopiaProcesos();
  if (!quien || !puede('procesosVer')) return null;
  if (_procMem && _procMem.quien === quien) return _procMem;
  const [c, t] = await Promise.all([_snapLeer(_SNAP_PROCESOS), _snapLeer(_SNAP_PROCESOS_TS)]);
  if (!c || c.quien !== quien || !c.r || !c.r.firma || quien !== _duenoCopiaProcesos()) return null;
  if (_procMem && _procMem.quien === quien) return _procMem;   // llegó una más nueva mientras se leía
  const r = _expandirProcesos(c.r);
  if (!r.procesos) return null;
  _procMem = { quien: quien, r: r, ts: Math.max(c.ts || 0, t && t.firma === r.firma ? t.ts : 0) };
  return _procMem;
}
async function listarProcesos(opts) {
  if (!puede('procesosVer')) throw new Error('Sin permiso: Ver procesos.');
  const quien = _duenoCopiaProcesos(), gen = _procGen;
  if (_procVuelo && _procVuelo.quien === quien && _procVuelo.gen === gen) return _procVuelo.p;
  const vuelo = { quien: quien, gen: gen, p: _pedirProcesos(quien, gen) };
  _procVuelo = vuelo;
  try { return await vuelo.p; } finally { if (_procVuelo === vuelo) _procVuelo = null; }
}
// Lo confirmado hace menos de un minuto sirve sin volver a preguntar (abrir varias citas seguidas).
async function procesosRecientes() {
  const m = _procMem;
  if (m && m.quien && m.quien === _duenoCopiaProcesos() && m.gen === _procGen && Date.now() - m.ts < 60000 && puede('procesosVer')) return m.r;
  return listarProcesos();
}
function vencerProcesos() { _procGen++; }
async function _pedirProcesos(quien, gen) {
  const propia = await copiaProcesos();
  const p = { accion: 'listarProcesos', compacto: 1 };
  if (propia) p.firma = propia.r.firma;
  const cruda = await gasPost(p);
  if (quien !== _duenoCopiaProcesos()) throw new Error('La sesión cambió. Vuelve a entrar.');
  // Algo se guardó mientras llegaba: esta respuesta ya puede ser vieja y taparía lo nuevo.
  if (gen !== _procGen) return listarProcesos();
  if (cruda && cruda.sinCambios && propia) {
    if (_procMem === propia) {
      _procMem = { quien: quien, r: propia.r, ts: Date.now(), gen: gen };
      _snapGuardar(_SNAP_PROCESOS_TS, { firma: propia.r.firma, ts: _procMem.ts });
    }
    return propia.r;
  }
  const r = _expandirProcesos(cruda);
  if (r && r.ok !== false && r.procesos && r.firma && quien) {
    _procMem = { quien: quien, r: r, ts: Date.now(), gen: gen };
    _snapGuardar(_SNAP_PROCESOS, { quien: quien, r: cruda, ts: _procMem.ts });
  }
  return r;
}
// Avisa a lo que muestra datos de Procesos (la cita, la lista de audiencias, Inicio) para que se vuelva a leer.
function _avisarCambioProcesos() {
  _procGen++;
  try { window.dispatchEvent(new CustomEvent('cu-procesos-cambio')); } catch (e) { /* sin ventana (pruebas) */ }
}
async function sendProcessChange(action, data) {
  if (action === 'moverCarpeta') {
    if (!puede('carpetas')) throw new Error('Sin permiso: Mover la carpeta física.');
  } else if (!puede('procesosGestionar')) throw new Error('Sin permiso: Gestionar procesos.');
  let r;
  try { r = await gasPost(Object.assign({ accion: action }, data)); }
  catch (e) {
    // gasPost lanza con ok:false. Un conflicto no es un error de conexión: quien llama lo resuelve (2026-12-22).
    if (e && e.respuesta && e.respuesta.conflicto) { _procGen++; return e.respuesta; }
    throw e;
  }
  if (r && r.ok !== false) _avisarCambioProcesos();
  return r;
}
async function abrirProceso(datos) {
  return sendProcessChange('abrirProceso', datos);
}
// Accionado y accionante, desde la cita (2026-12-29). Cambian la visita, la cita y la persona de Procesos.
async function editarPersonasCita(datos) {
  const r = await sendProcessChange('editarPersonasCita', datos);
  _docsCaso.clear(); _docsCasoGen++;
  invalidarCache('visitas');
  return r;
}
async function guardarActuaciones(datos) {
  return sendProcessChange('guardarActuaciones', datos);
}
// El visitador pide desde la visita el N° de orden de la suspensión en campo (2026-12-16). Solo con
// señal: no se encola (el número hay que escribirlo en la orden en papel en ese momento).
async function pedirOrdenVisita(datos) {
  _ordenesSV = null;   // también si se pierde la respuesta: el número pudo quedar dado y «Continuar la orden» lo ofrece
  const r = await gasPost(Object.assign({ accion: 'pedirOrdenVisita' }, datos));
  _ordenesSV = null;
  _avisarCambioProcesos();
  return r;
}
// «Pedir orden» (2026-12-28): solo el número. Sin señal no se encola. `requestId` lo pone quien llama y lo
// repite si no llegó la respuesta: el servidor devuelve el mismo número.
async function pedirOrden(datos) {
  const r = await gasPost(Object.assign({ accion: 'pedirOrdenVisita' }, datos));
  // El caso ya tenía orden preventiva: ese número no es de una orden de campo ni dice que se suspendió.
  if (r.tipo === 'Suspensión preventiva') { _avisarCambioProcesos(); return r; }
  const nueva = { numero: r.numero, radicado: r.radicado, oficio: !!datos.oficio, fecha: r.fecha || '', direccion: datos.direccion || '' };
  _ordenesSV = { u: _usuarioOrdenesSV(), ts: Date.now(),
    lista: ((_ordenesSV && _ordenesSV.u === _usuarioOrdenesSV() && _ordenesSV.lista) || []).filter(function (o) { return o.numero !== nueva.numero; }).concat([nueva]),
    parcial: !_ordenesSV };
  _avisarCambioProcesos();
  return r;
}
// Órdenes ya pedidas que ninguna visita guardada tiene todavía. Con copia de 5 minutos; sin señal o si
// falla, lo que haya. Una visita guardada sin señal sigue en la cola: su orden no se ofrece otra vez.
let _ordenesSV = null;
function _usuarioOrdenesSV() {
  try { return String((SESSION_V6.leer() || {}).usuario || ''); } catch (e) { return ''; }
}
async function ordenesSinVisita() {
  const u = _usuarioOrdenesSV();
  const copia = _ordenesSV && _ordenesSV.u === u ? _ordenesSV : null;
  let lista = copia ? copia.lista : [];
  if (!copia || copia.parcial || Date.now() - copia.ts > 300000) {
    try {
      const r = await gasPost({ accion: 'ordenesSinVisita' });
      const srv = r.ordenes || [];
      // Lo pedido en este equipo se conserva: puede ser un número que el caso ya tenía.
      lista = srv.concat(lista.filter(function (o) { return !o.oficio && !srv.some(function (x) { return x.numero === o.numero; }); }));
      _ordenesSV = { u: u, ts: Date.now(), lista: lista };
    } catch (e) { /* sin señal o backend viejo: lo que haya */ }
  }
  try {
    const cola = JSON.stringify((await offlineListar()).map(function (x) { return x.body; }));
    lista = lista.filter(function (o) { return cola.indexOf(o.numero) < 0; });
  } catch (e) {}
  return lista;
}
// ── Citaciones y orden preventiva en Word (2026-12-28) ──
// `ref` = { procesoId | idCupo | idVisita | radicado, ordenPolicia, direccion }. Copia corta en memoria: la
// misma ficha se abre varias veces seguidas.
const _docsCaso = new Map();
let _docsCasoGen = 0;
function _claveDocsCaso(ref) { return _usuarioOrdenesSV() + '|' + JSON.stringify(ref); }
async function documentosDelCaso(ref, forzar) {
  const k = _claveDocsCaso(ref), c = _docsCaso.get(k), gen = _docsCasoGen;
  if (!forzar && c && Date.now() - c.ts < 120000) return c.r;
  const r = await gasPost(Object.assign({ accion: 'documentosDelCaso' }, ref));
  if (gen === _docsCasoGen) _docsCaso.set(k, { ts: Date.now(), r: r });
  return r;
}
function _avisarDocsCaso() {
  _docsCasoGen++; _docsCaso.clear();
  try { window.dispatchEvent(new CustomEvent('cu-documentos-caso')); } catch (e) { /* sin ventana (pruebas) */ }
}
// Un conflicto o una persona parecida no son fallos: vuelven como respuesta y la hoja los resuelve.
async function _generarDocumento(accion, datos) {
  try {
    const r = await gasPost(Object.assign({ accion: accion }, datos));
    _avisarDocsCaso(); _avisarCambioProcesos();
    return r;
  } catch (e) {
    const x = e && e.respuesta;
    if (x && (x.conflicto || x.parecida || x.motivo)) { _docsCaso.clear(); _docsCasoGen++; return x; }
    throw e;
  }
}
async function generarCitacion(datos) { return _generarDocumento('generarCitacion', datos); }
async function generarOrdenPreventiva(datos) {
  const r = await _generarDocumento('generarOrdenPreventiva', datos);
  // La marca «Orden preventiva» viene con las visitas.
  if (r && r.ok) { invalidarCache('visitas'); leerVisitas({ forzar: true }).catch(function () {}); }
  return r;
}
async function abrirDocumentoCaso(id, copia) {
  return gasPost({ accion: 'abrirDocumentoCaso', id: id, copia: !!copia });
}
async function guardarCopiaDocumento(id, conocido, base64) {
  // También si falla: otra persona pudo guardar una copia y la lista tiene que mostrarla.
  try { return await gasPost({ accion: 'guardarCopiaDocumento', id: id, conocido: conocido || '', base64: base64 }); }
  finally { _avisarDocsCaso(); }
}
async function moverCarpeta(datos) {
  return sendProcessChange('moverCarpeta', datos);
}
// «Ya lo revisé» en un dato del Excel que el importador no pudo leer (PENDIENTES_IMPORTACION, 2026-12-21).
// Idempotente en el servidor: un reintento (mismo requestId, o ya revisado) no reescribe nada.
async function marcarPendienteRevisado(id) {
  return sendProcessChange('marcarPendienteRevisado', { id: id });
}

// ── Audiencias (TASK 3a): agenda de cupos, novedades y lista del Excel ──
// Contrato del backend: INFORME-1.md / INFORME-1b.md de
// herramientas/audiencias. agendaAudiencias y listarNovedades son lecturas.
async function agendaAudiencias(opts) {
  const p = { accion: 'agendaAudiencias' };
  if (opts && opts.desde) p.desde = opts.desde;
  if (opts && opts.hasta) p.hasta = opts.hasta;
  if (opts && opts.incluirPasadas) p.incluirPasadas = true;
  // ¿Cambió algo? Con la firma de la copia guardada el backend responde
  // sinCambios en ~100 bytes (como leerHoja con BD VISITAS).
  if (opts && opts.firma) p.firma = opts.firma;
  return gasPost(p);
}

async function guardarNovedadAudiencias(novedad) {
  return gasPost(Object.assign({ accion: 'guardarNovedad' }, novedad));
}

async function desactivarNovedadAudiencias(id) {
  return gasPost({ accion: 'desactivarNovedad', id });
}

// Mover o liberar una cita cambia qué citaciones escritas en las visitas siguen siendo audiencia (CITA_LIBERADA,
// que llega con las visitas): sin releerlas, la que se acaba de liberar seguía en la lista como «Sin sustanciador».
// También si falló: la respuesta pudo perderse con el cambio ya hecho.
async function _moviendoCita(cuerpo) {
  try { return await gasPost(cuerpo); }
  finally { invalidarCache('visitas'); leerVisitas({ forzar: true }).catch(function () {}); }
}

async function liberarCupoAudiencias(idCupo, motivo, reservadoEn) {
  const p = { accion: 'liberarCupo', idCupo, motivo: motivo || '' };
  // Cuál reserva vio quien libera: el servidor no toca otra que haya tomado el mismo cupo.
  if (typeof reservadoEn === 'string') p.reservadoEn = reservadoEn;
  return _moviendoCita(p);
}

// Reprogramar (2026-11-04, solo admin): la cita `idCupo` pasa al cupo
// `idCupoNuevo` en un solo paso del servidor, bajo un solo lock.
async function reprogramarCupoAudiencias(idCupo, idCupoNuevo, motivo) {
  return _moviendoCita({ accion: 'reprogramarCupo', idCupo, idCupoNuevo, motivo: motivo || '' });
}

// Observación de una audiencia (2026-12-03; admin y supervisores). Texto vacío la borra.
// El resumen de la audiencia. `conocido` = lo que se tenía a la vista: si otro lo cambió, vuelve { conflicto, observacion }.
async function _enviarDeAudiencia(cuerpo) {
  try { return await gasPost(cuerpo); }
  catch (e) { if (e && e.respuesta && e.respuesta.conflicto) return e.respuesta; throw e; }
  finally { vencerProcesos(); }   // Procesos lo muestra: la copia de memoria ya no vale
}
async function guardarObservacionAudiencia(id, texto, radicado, conocido) {
  return _enviarDeAudiencia({ accion: 'guardarObservacionAudiencia', id: id, texto: texto || '', radicado: radicado || '', conocido: conocido });
}
// El acta de la audiencia (2026-12-23): Word o PDF, privada. Se sube y se abre solo por aquí.
async function guardarActaAudiencia(datos) {
  return _enviarDeAudiencia(Object.assign({ accion: 'guardarActaAudiencia' }, datos));
}
async function abrirActaAudiencia(actuacionId) {
  return gasPost({ accion: 'abrirActaAudiencia', actuacionId: actuacionId });
}

// ── «Cupos» como lista (2026-11-03): escrituras del admin sobre la hoja
// AUDIENCIAS. Escrituras (no van en _ACCIONES_SOLO_LECTURA): gasPost les
// agrega requestId, así un reintento no duplica nada.
// `cupos` = [{ fecha: 'DD/MM/YYYY', hora: '9:00AM', sustanciador }]
async function agregarCuposAudiencias(cupos) {
  return gasPost({ accion: 'agregarCupos', cupos: cupos || [] });
}
async function confirmarCuposAudiencias(ids) {
  return gasPost({ accion: 'confirmarCuposApartados', ids: ids || [] });
}
async function eliminarCuposAudiencias(ids) {
  return gasPost({ accion: 'eliminarCupos', ids: ids || [] });
}
async function bloquearCuposAudiencias(ids, motivo) {
  return gasPost({ accion: 'bloquearCupos', ids: ids || [], motivo: motivo || '' });
}

// ── Pedir cita (TASK 3b): la cita se pide en campo ──
// `caso` = { radicado, ordenPolicia }: uno de los dos.
async function listarCuposAudiencias(caso, originSlotId) {
  const p = { accion: 'listarCupos' };
  if (originSlotId) p.originSlotId = originSlotId;
  if (caso && caso.radicado) p.radicado = caso.radicado;
  if (caso && caso.ordenPolicia) p.ordenPolicia = caso.ordenPolicia;
  if (caso && caso.direccion) p.direccion = caso.direccion;
  return gasPost(p);
}

// Cupos apartados para reservar sin señal: se piden al abrir la pestaña con
// señal y se guardan en el equipo para usarlos en campo.
const _CLAVE_APARTADOS = 'cu_cupos_apartados_v1';
// Día ('DD/MM/YYYY') en que este equipo apartó por última vez.
const _CLAVE_APARTADOS_DIA = 'cu_apartados_dia_v1';
const _APARTADOS_MAX = 3;   // APARTADOS_MAX del backend

// ¿Hay que pedir apartados al servidor? (2026-11-04) Sí si hoy todavía no se
// pidieron en este equipo o si quedan menos de los 3. apartarCupos toma el lock
// de todo el script: antes cada inspector lo pedía en cada arranque de la app,
// aunque ya tuviera los suyos. Pura (tests/audiencias-correcciones.test.js).
function _hayQueApartarCupos(ultimoDia, hoyTxt, nGuardados) {
  return ultimoDia !== hoyTxt || nGuardados < _APARTADOS_MAX;
}

function _hoyTxtApartados() {
  const d = new Date();
  return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
}

// `forzar`: pedirlos aunque ya se hayan pedido hoy.
async function apartarCuposAudiencias(opciones) {
  const hoy = _hoyTxtApartados();
  let ultimo = '';
  try { ultimo = localStorage.getItem(_CLAVE_APARTADOS_DIA) || ''; } catch (e) {}
  const guardados = cuposApartadosGuardados();
  if (!(opciones && opciones.forzar) && !_hayQueApartarCupos(ultimo, hoy, guardados.length)) {
    return { ok: true, apartados: guardados, sinPedir: true };
  }
  const r = await gasPost({ accion: 'apartarCupos' });
  try {
    localStorage.setItem(claveDePersona(_CLAVE_APARTADOS), JSON.stringify(r.apartados || []));
    localStorage.setItem(claveDePersona(_CLAVE_APARTADOS_DIA), hoy);
  } catch (e) {}
  return r;
}
// Sin los vencidos (F04): un apartado vencido ya pudo tomarlo otro.
function cuposApartadosGuardados() {
  let l = [];
  try { l = JSON.parse(localStorage.getItem(claveDePersona(_CLAVE_APARTADOS)) || '[]') || []; } catch (e) { return []; }
  return typeof apartadosVigentes === 'function' ? apartadosVigentes(l, new Date()) : l;
}

// Citas pedidas sin señal que la cola todavía no confirmó: el formulario y
// «Pedidas hoy» las muestran como «En cola» aunque el servidor no las tenga.
const _CLAVE_CITAS_PENDIENTES = 'cu_citas_pendientes_v1';
function _leerCitasPendientes() {
  try { return JSON.parse(localStorage.getItem(claveDePersona(_CLAVE_CITAS_PENDIENTES)) || '[]') || []; } catch (e) { return []; }
}
function _escribirCitasPendientes(l) {
  try { localStorage.setItem(claveDePersona(_CLAVE_CITAS_PENDIENTES), JSON.stringify(l)); } catch (e) {}
}
function _guardarCitaPendiente(p) { _escribirCitasPendientes(_leerCitasPendientes().concat([p])); }
// Cada una con su estado: 'cola' o 'fallo' (el servidor la rechazó: el cupo
// lo tomó otro o se liberó). La confirmada sale de la lista sola (abajo).
async function citasPendientes() {
  const pend = _leerCitasPendientes();
  if (!pend.length) return [];
  let items = [];
  try { items = typeof offlineListar === 'function' ? await offlineListar() : []; } catch (e) {}
  return pend.map(function (p) {
    const it = items.find(function (x) { return x.body && x.body.requestId === p.requestId; });
    // Sin ítem en la cola y sin confirmación: se descarta (se borró a mano).
    if (!it) return null;
    return Object.assign({}, p, { owner: it.body.sesionUsuario, estado: it.ultimoError ? 'fallo' : 'cola', error: it.ultimoError || '' });
  }).filter(Boolean);
}
if (typeof offlineOnItemSynced === 'function') {
  offlineOnItemSynced(function (ev) {
    try {
      // El ítem sincronizó: su cita queda confirmada y sale de las pendientes.
      offlineListar().then(function (items) {
        const vivos = {};
        items.forEach(function (x) { if (x.body && x.body.requestId) vivos[x.body.requestId] = 1; });
        _escribirCitasPendientes(_leerCitasPendientes().filter(function (p) { return vivos[p.requestId]; }));
      }).catch(function () {});
    } catch (e) {}
  });
}

// Reserva un cupo para el caso. Sin señal, un cupo apartado se encola (es del
// inspector: no choca con nadie) y sale del equipo; uno libre no se puede.
// `opts` (2026-12-21, «Programar nueva audiencia»): { liberarOrigen, motivo } de la cita de origen.
async function reservarCupoAudiencias(caso, cupo, originSlotId, opts) {
  const body = { accion: 'reservarCupo', requestId: _nuevoRequestId() };
  // Puesta a mano (audienciaAMano, utils.js): no hay cupo, el servidor lo crea y lo reserva.
  if (cupo.manual) body.cupoManual = { fecha: cupo.fecha, hora: cupo.hora, sustanciador: cupo.sustanciador };
  else body.idCupo = cupo.idCupo;
  if (originSlotId) body.originSlotId = originSlotId;
  if (originSlotId && opts) {
    if (opts.liberarOrigen) body.liberarOrigen = true;
    if (opts.motivo) body.motivo = String(opts.motivo);
  }
  if (caso.radicado) body.radicado = caso.radicado;
  if (caso.ordenPolicia) body.ordenPolicia = caso.ordenPolicia;
  if (caso.direccion) body.direccion = caso.direccion;
  if (caso.expediente) body.expediente = caso.expediente; // puede estar solo en Procesos
  const quien = _conCredencialesCola({}); // antes de enviar: es de quien la pidió
  try {
    return await (originSlotId ? _moviendoCita(body) : gasPost(body));
  } catch (e) {
    // Una audiencia posterior requiere verificar el resultado en el servidor.
    if (originSlotId) throw e;
    const apartados = cuposApartadosGuardados();
    const esApartado = apartados.some(function (c) { return c.idCupo === cupo.idCupo; });
    if (esApartado && _aLaCola(e)) {
      await offlineEnqueue({
        tipo: 'gasPost',
        body: Object.assign({}, quien, body),
        descripcion: 'Cita ' + cupo.fecha + ' ' + cupo.hora + ' · ' + (caso.radicado || caso.ordenPolicia),
      });
      _guardarCitaPendiente({ requestId: body.requestId, caso: caso, cupo: cupo, ts: Date.now() });
      try {
        localStorage.setItem(claveDePersona(_CLAVE_APARTADOS), JSON.stringify(
          apartados.filter(function (c) { return c.idCupo !== cupo.idCupo; })));
      } catch (e2) {}
      return { ok: true, encolado: true, cupo: cupo };
    }
    throw e;
  }
}

// «Decretar inspección al lugar» desde la cita (2026-11-03): marca la visita
// para la bandeja «Por programar» de la Agenda › Inspecciones.
async function decretarInspeccionAudiencias(fila) {
  const r = await gasPost({ accion: 'decretarInspeccion', fila: fila._idx, radicadoConocido: fila['RADICADO'] });
  invalidarCache('visitas');
  return r;
}

// Lo que Audiencias deja en el equipo: la copia de la agenda por rol (trae
// nombre y cédula de cada citado), los cupos apartados del inspector y sus
// citas en cola. Mismo criterio que los borradores y la copia de la BD: no
// sobrevive al cierre de sesión. Sin esto, en un equipo compartido quedaban
// las cédulas y otro inspector veía como suyos los apartados del anterior.
// El prefijo de la copia es _AU_CLAVE_COPIA de audiencias.jsx.
function _olvidarAudienciasLocales() {
  if (_datosAjenos()) return;
  try {
    const aBorrar = [_CLAVE_APARTADOS, _CLAVE_APARTADOS_DIA, _CLAVE_CITAS_PENDIENTES];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf('cu_audiencias_v1_') === 0) aBorrar.push(k);
    }
    aBorrar.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
  } catch (e) { /* localStorage no disponible */ }
}

async function registrarLog(usuario, texto, sesion) {
  const fecha = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' });
  try {
    await gasGet(Object.assign({ accion: 'log', usuario, accion_texto: texto, fecha }, sesion));
  } catch (e) { /* silencioso, igual que app.js */ }
}

// ── Solicitud Vigilancia Policía (solo visitas con orden de suspensión) ──
// Llama al webhook para generar el oficio desde la plantilla, guardarlo
// en la carpeta de la visita y registrar el link en BD (LINK_SOLICITUD_VIGILANCIA).
// Retorna { ok, linkDoc, docId, yaExistia? }
async function generarSolicitudVigilancia(params) {
  const r = await gasPost(Object.assign({ accion: 'generarSolicitudVigilancia' }, params));
  // El link cambia en BD: invalidamos caché de visitas para que el siguiente fetch lo traiga.
  invalidarCache('visitas');
  return r;
}

// ── Un solo PDF: solicitud primero, orden de policía después ────
// Lo que se envía a la policía es un archivo, no dos. El backend entrega el
// Doc de la solicitud exportado a PDF y el PDF de la orden en base64 (Drive
// no manda CORS, el navegador no puede bajarlos solo) y aquí se unen con
// pdf-lib. Ver [SEC:SolicitudUnificada] en el backend.
// Retorna { ok, solicitud, orden, hayOrden, nombre }.
// `radicadoConocido` (aquí y en las demás acciones que van por número de
// fila): el radicado que el cliente cree que hay en esa fila. Si en el Sheet
// se borró una fila de más arriba, todas se corren y el número apunta a la
// visita de otro; el backend compara y se niega (_controlFilaVisita).
// `idVisita` (2026-10-14): con él el backend encuentra la fila real aunque se
// haya corrido (_resolverFilaPorId); radicadoConocido queda de segunda red.
async function obtenerPdfsSolicitud(fila, radicadoConocido, idVisita) {
  return gasPost({ accion: 'obtenerPdfsSolicitud', fila, radicadoConocido: radicadoConocido || '', idVisita: idVisita || '' });
}

async function subirSolicitudUnificada(params) {
  const r = await gasPost(Object.assign({ accion: 'subirSolicitudUnificada' }, params));
  invalidarCache('visitas'); // LINK_SOLICITUD_PDF cambia en BD
  return r;
}

// ── Radicados reiterados de un caso ────────────────────────────
// Solo ADMIN (lo exige el backend), salvo `alRegistrar`: al registrar un
// radicado nuevo en una placa con casos, quien registra (supervisor y
// radicador también) lo anota como reiterado, si aún no está en la base
// (2026-12-17). `fechaReiterado` en DD/MM/YYYY: el servidor rechaza el que se
// radicó más de 3 meses después del principal (ese es un caso nuevo, con su
// fila). Devuelve { ok, reiterados, aviso }.
async function agregarReiterado(radicadoPrincipal, reiterado, fechaReiterado, opts) {
  const r = await gasPost(Object.assign(
    { accion: 'agregarReiterado', radicadoPrincipal, reiterado, fechaReiterado: fechaReiterado || '' },
    opts && opts.alRegistrar ? { alRegistrar: true } : {}));
  invalidarCache('visitas');
  return r;
}

async function quitarReiterado(radicadoPrincipal, reiterado) {
  const r = await gasPost({ accion: 'quitarReiterado', radicadoPrincipal, reiterado });
  invalidarCache('visitas');
  return r;
}

// Radicado registrado por error (2026-12-17): todas sus filas pasan a ANULADO
// con el motivo y salen de la app, sin borrarse del Sheet. Solo el admin
// (permiso `asignar`) y solo si ninguna visita se inició: el backend lo revisa
// (_decisionAnularRadicado). Devuelve { ok, filas } | { ok: false, error }.
async function anularRadicado(radicado, motivo) {
  const r = await gasPost({ accion: 'anularRadicado', radicado, motivo });
  invalidarCache('visitas');
  return r;
}

async function corregirRadicado(row, changes) {
  const result = await gasPost({
    accion: 'corregirRadicado', fila: row._idx, idVisita: row.ID_VISITA || '',
    radicadoConocido: row.RADICADO, ultimaModConocida: row.ULTIMA_MODIFICACION || '',
    // La consulta o la elección manual ya terminó. Si coincidió el
    // barrio o la comuna, no se reenvía el valor de la ficha.
    ubicacionRevisada: changes.direccion || changes.barrio ? true : undefined,
    direccionConocida: row['DIRECCION INFRACCION'] || row.DIRECCION || '', cambios: changes,
  });
  invalidarCache('visitas');
  return result;
}

// Enlaces a los PDF de los reiterados, buscados por nombre en Drive. No hay
// columna en la BD para ellos: se piden al abrir el detalle del caso.
// Devuelve { ok, links: { <radicado>: <url> } } (sin entrada = aún sin PDF).
// Lo que denuncia la PQR (ficha de la visita). Se recuerda mientras la app está abierta: no cambia.
const _resumenesPqr = new Map();
function resumenPqr(radicado) {
  const k = claveRadicado(radicado);
  if (!_resumenesPqr.has(k)) {
    const p = gasPost({ accion: 'resumenPqr', radicado: k }).then(r => {
      // Sin analizar todavía: la próxima vez se vuelve a preguntar.
      if (!r || !r.resumen) _resumenesPqr.delete(k);
      return (r && r.resumen) || null;
    });
    _resumenesPqr.set(k, p);
    p.catch(() => _resumenesPqr.delete(k));
  }
  return _resumenesPqr.get(k);
}

async function linksPdfReiterados(radicados) {
  return gasPost({ accion: 'linksPdfReiterados', radicados: radicados || [] });
}

// pdf-lib — solo para unir la solicitud con la orden. A diferencia de jsPDF
// NO se precalienta: esto se hace con señal (los dos PDFs vienen del
// servidor), así que no tiene sentido ocupar caché en campo por ella.
async function cargarPdfLib() {
  if (window.PDFLib && window.PDFLib.PDFDocument) return window.PDFLib;
  await cargarScript(PDFLIB_URL);
  if (!(window.PDFLib && window.PDFLib.PDFDocument)) {
    throw new Error('pdf-lib no quedó disponible tras cargar el script');
  }
  return window.PDFLib;
}

function _b64ABytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function _bytesAB64(bytes) {
  // En trozos: `apply` con un array de ~200k elementos revienta la pila.
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  }
  return btoa(s);
}

// Arma (o rearma) el PDF único de la solicitud de vigilancia. Best-effort,
// como generarPdfActaDesdeSheet: si falla, la solicitud y la orden siguen
// existiendo por separado y esto se puede repetir. Devuelve el link o ''.
//
// Sin orden escaneada no se arma nada: un "PDF unificado" con una sola pieza
// no aporta, y dejarlo sin generar es lo que hace que al escanear la orden
// más tarde se arme por primera vez.
async function armarSolicitudUnificada(fila, idCarpetaVisita, radicadoConocido, idVisita) {
  try {
    if (!fila || !idCarpetaVisita) return '';
    const r = await obtenerPdfsSolicitud(fila, radicadoConocido, idVisita);
    if (!r || !r.ok || !r.hayOrden) return '';

    const { PDFDocument } = await cargarPdfLib();
    const salida = await PDFDocument.create();
    // El orden importa: primero la solicitud, después la orden (criterio del
    // usuario). Se copian TODAS las páginas de cada uno.
    for (const b64 of [r.solicitud, r.orden]) {
      const doc = await PDFDocument.load(_b64ABytes(b64));
      const paginas = await salida.copyPages(doc, doc.getPageIndices());
      paginas.forEach(p => salida.addPage(p));
    }

    const res = await subirSolicitudUnificada({
      fila, idCarpetaVisita,
      radicadoConocido: radicadoConocido || '',
      idVisita: idVisita || '',
      base64: _bytesAB64(await salida.save()),
      nombre: r.nombre,
    });
    return (res && res.link) || '';
  } catch (e) {
    console.warn('[solicitud unificada] ' + (e.message || e));
    return '';
  }
}

// ── PDF del acta F-GGO-46 al COMPLETAR ─────────────────────────
// La acción backend 'generarPdfActa' existía ("llamado al marcar COMPLETADO")
// pero nadie la invocaba: LINK_PDF_ACTA nunca se poblaba y el botón "Acta"
// de los entregables abría el Sheet editable en vez del PDF. Se invoca
// best-effort tras completar una visita con acta generada (Sheet): un fallo
// aquí no debe bloquear el cierre, el Sheet sigue disponible.
async function generarPdfActaDesdeSheet(fila, linkActaSheet, radicado, idCarpetaVisita, idVisita) {
  try {
    const m = String(linkActaSheet || '').match(/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (!m) return '';
    const r = await gasPost({
      accion: 'generarPdfActa',
      ssId: m[1],
      radicado: radicado || '',
      idCarpetaVisita: idCarpetaVisita || '',
      // De qué visita es: el servidor comprueba que el acta y la carpeta sean las suyas.
      fila: fila,
      radicadoConocido: radicado || '',
      idVisita: idVisita || '',
    });
    if (!r || !r.linkPdf) return '';
    // Persistir LINK_PDF_ACTA en BD — best-effort, el PDF ya quedó en Drive.
    gasPost({
      accion: 'actualizarLinks',
      fila: fila,
      radicadoConocido: radicado || '',
      idVisita: idVisita || '',
      linkPdfActa: r.linkPdf,
    }).catch(e => console.warn('[generarPdfActa] no se pudo persistir linkPdfActa:', e.message));
    invalidarCache('visitas');
    return r.linkPdf;
  } catch (e) {
    console.warn('[generarPdfActa] best-effort falló:', e.message);
    return '';
  }
}

// ── NUEVA VISITA ───────────────────────────────────────────────
// Geocoding (forward o reverse) — la API key vive en Apps Script.
async function geocodeDireccion(query) {
  // Una «dirección» que es una coordenada no va al geocoder: los llamadores le
  // pegan «, Bello, Antioquia» y Google no la resuelve. El punto ya está ahí.
  if (typeof puntoDesdeTextoCoord === 'function') {
    const pc = puntoDesdeTextoCoord(String(query || '').replace(/,\s*Bello\b.*$/i, ''));
    if (pc) return { ok: true, data: { lat: pc.lat, lng: pc.lon, formatted: '' } };
  }
  // query puede ser "Cl 50 # 32-10, Bello" o "lat,lng"
  const params = /^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(query)
    ? { accion: 'geocode', latlng: query.replace(/\s+/g, '') }
    : { accion: 'geocode', address: query };
  const d = await gasGet(params);
  // El backend devuelve la respuesta CRUDA de Google (data.results[...]) —
  // sin aplanar, todo consumidor que espera lat/lng planos (nueva-visita,
  // consulta-norma) fallaba en silencio con "No se encontró la ubicación".
  if (d && d.data && Array.isArray(d.data.results) && d.data.results.length) {
    const loc = d.data.results[0].geometry && d.data.results[0].geometry.location;
    if (loc && loc.lat != null && loc.lng != null) {
      return { ok: true, data: {
        lat: loc.lat, lng: loc.lng,
        formatted: d.data.results[0].formatted_address || '',
      } };
    }
  }
  // ok:true sin resultados (REQUEST_DENIED por restricción de la clave Maps,
  // ZERO_RESULTS real, etc.): traducirlo a un error honesto en vez de dejar
  // que el caller diga "no se encontró dentro de Bello" cuando ni se buscó.
  if (d && d.data && d.data.results && d.data.results.length === 0) {
    const st = (d.data.status || 'SIN_RESULTADOS');
    throw new Error(st === 'ZERO_RESULTS'
      ? 'Google no encontró esa dirección.'
      : 'El servicio de geocodificación no está disponible'
        + (st === 'REQUEST_DENIED' ? ' (la clave de Maps no tiene permiso de Geocoding).' : ' (' + st + ').'));
  }
  return d;
}

// Crea carpeta de la visita en Drive y devuelve { linkCarpeta, idFotos }.
async function crearCarpetaVisita(comuna, direccion, fechaVisita, nvisita, opts) {
  var p = {
    accion: 'crearCarpeta',
    comuna,
    direccion,
    fecha: fechaVisita,
    nvisita: nvisita || 1,
  };
  // Datos extra para carpetas rurales
  if (opts) {
    if (opts.barrio)  p.barrio  = opts.barrio;
    if (opts.persona) p.persona = opts.persona;
    if (opts.lat)     p.lat     = opts.lat;
    if (opts.lon)     p.lon     = opts.lon;
    // De qué visita es: la carpeta queda reservada para ella.
    if (opts.idVisita) p.idVisita = opts.idVisita;
    if (opts.clientId) p.clientId = opts.clientId;
  }
  return gasGet(p);
}

// Recupera el id de la subcarpeta de fotos a partir de la carpeta de visita.
// Necesario al reabrir una visita INICIADA: la BD solo guarda LINK_DRIVE
// (carpeta visita), no la subcarpeta de fotos.
async function obtenerIdFotos(idCarpetaVisita) {
  if (!idCarpetaVisita) return '';
  try {
    const r = await gasGet({ accion: 'obtenerIdFotos', idCarpeta: idCarpetaVisita });
    return (r && r.idFotos) || '';
  } catch (e) { return ''; }
}

// Campos que van fuera de `valores` y que un guardado puede no traer (sin la
// clave, el backend no toca la columna). Al reemplazar un guardado encolado
// por uno más nuevo se heredan los que el nuevo no trae.
const _CAMPOS_EXTRA_GUARDADO = ['ubicacionConfirmada', 'revisionTexto', 'documentoVisita', 'licenciaExtra', 'citadoVisita', 'referenciaDireccion', 'conclusionBase'];

// `body.sesionUsuario` manda si viene: es quien empezó el guardado, aunque ya haya entrado otro.
function _guardadosEnCola(items, body) {
  const quien = String(body.sesionUsuario || _duenoLocal()).trim().toUpperCase();
  if (!body.fila && !body.clientId) return [];
  return items.filter(it => it && it.tipo === 'guardarVisita' && it.body && String(it.body.sesionUsuario || '').trim().toUpperCase() === quien &&
    it.body.accion === body.accion && (body.fila
      ? String(it.body.fila) === String(body.fila)
      : it.body.clientId === body.clientId));
}

function _previousSaveIds(items, body) {
  const previous = _guardadosEnCola(items, body).sort((a, b) => b.created - a.created || b.id - a.id);
  // Si falta un campo, gana el último guardado que sí lo traía.
  for (const item of previous) {
    for (const key of _CAMPOS_EXTRA_GUARDADO) {
      if (body[key] === undefined && item.body[key] !== undefined) body[key] = item.body[key];
    }
  }
  return previous.map(item => item.id);
}

// Guarda una visita. Si pasa filaExistente actualiza; si no, agrega.
// payload.valores es el array de 60 valores (cols B → BD) ya armado.
// Si el POST falla por error de red, encola en IndexedDB y devuelve
// { ok:true, encolado:true, localId } para que el frontend muestre éxito
// optimista. La cola se sincroniza al recuperar conexión.
// Orden de los guardados de este equipo: siempre crece, aunque corrijan el reloj. Un alta
// que llegue tarde no pisa a la siguiente.
let _revision = 0;
function _siguienteRevision() {
  let antes = _revision;
  try { antes = Math.max(antes, Number(localStorage.getItem('cu_revision')) || 0); } catch (e) { /* sin almacenamiento */ }
  _revision = Math.max(Date.now(), antes + 1);
  try { localStorage.setItem('cu_revision', String(_revision)); } catch (e) { /* queda en memoria */ }
  return _revision;
}
async function guardarVisita(payload) {
  _ordenesSV = null; // su orden deja de estar «sin visita»
  const quien = _conCredencialesCola({});
  const accion = payload.fila ? 'actualizar' : 'agregar';
  const body = { accion, valores: payload.valores };
  if (payload.fila) body.fila = payload.fila;
  // AP2: timestamp de la última modificación que el cliente conoce — el
  // backend lo compara contra el valor actual en BD para detectar si otro
  // co-asignado guardó cambios en el medio (ver ULTIMA_MODIFICACION).
  if (payload.fila && payload.ultimaModConocida) body.ultimaModConocida = payload.ultimaModConocida;
  // Radicado que el cliente cree que vive en esa fila. El backend no escribe
  // si ahí hay otro: el número de fila se corre cuando borran una fila en el
  // Sheet, y ULTIMA_MODIFICACION no lo detecta si la fila de destino nunca se
  // estampó (así se perdió 20261084284 el 2026-09-25). Backend viejo lo ignora.
  if (payload.fila && payload.radicadoConocido) body.radicadoConocido = payload.radicadoConocido;
  // ID_VISITA: el backend escribe en la fila real de la visita aunque se corra.
  if (payload.fila && payload.idVisita) body.idVisita = payload.idVisita;
  // Si Google pierde la respuesta de un guardado que sí se escribió, el reintento (o
  // la cola) recibe el resultado ya hecho: sin conflicto falso por ULTIMA_MODIFICACION
  // y, en 'agregar', sin volver a escribir encima de lo que se guardó después.
  body.requestId = _nuevoRequestId();
  body.revision = _siguienteRevision();
  // clientId solo aplica para 'agregar': permite a AS deduplicar reintentos
  // offline (misma sesión → mismo clientId → siempre devuelve la misma fila).
  if (!payload.fila && payload.clientId) body.clientId = payload.clientId;
  // UBICACION_CONFIRMADA (origen GPS/MAPA/DIRECCION, o '' si ya no vale).
  // Fuera de `valores` como ultimaModConocida: el backend la escribe por
  // nombre. Sin el campo (autoguardado de la carpeta), no se toca la columna.
  if (payload.ubicacionConfirmada !== undefined) body.ubicacionConfirmada = payload.ubicacionConfirmada;
  // Revisión del texto ({ modo, huella, justificacion? }): el backend la sella
  // por nombre en REVISION_DESCRIPCION. Sin el campo no toca la columna.
  if (payload.revisionTexto) body.revisionTexto = payload.revisionTexto;
  // DOCUMENTO_VISITA ('ACTA' | 'INFORME'): con qué documento se cierra la
  // visita. Por nombre, como los dos de arriba; sin el campo no se toca.
  if (payload.documentoVisita) body.documentoVisita = payload.documentoVisita;
  // LICENCIA_TITULAR / _AREA_APROBADA / _CURADURIA: las escribe por nombre
  // el backend; '' borra, clave ausente no se toca.
  if (payload.licenciaExtra) body.licenciaExtra = payload.licenciaExtra;
  // CITADO / DOCUMENTO_CITADO (audiencias): { mismaPersona } o el citado.
  if (payload.citadoVisita) body.citadoVisita = payload.citadoVisita;
  // REFERENCIA_DIRECCION: por nombre; '' borra, clave ausente no se toca.
  if (payload.referenciaDireccion !== undefined) body.referenciaDireccion = payload.referenciaDireccion;
  // CONCLUSION_BASE (2026-11-11): párrafo armado del que partió el inspector
  // al editarlo; '' = el párrafo se arma solo. Por nombre, como la referencia.
  if (payload.conclusionBase !== undefined) body.conclusionBase = payload.conclusionBase;
  try {
    const d = await gasPost(body);
    invalidarCache('visitas');
    const porNombre = {};
    if (body.referenciaDireccion !== undefined) porNombre.REFERENCIA_DIRECCION = body.referenciaDireccion;
    if (body.conclusionBase !== undefined) porNombre.CONCLUSION_BASE = body.conclusionBase;
    _parchearVisitaLocal(body.fila || d.fila, body.valores, d.ultimaModConocida, porNombre);
    // La fila entera ya quedó escrita: los guardados de esta visita que
    // seguían en cola son versiones anteriores. Si salieran después, chocarían
    // con este mismo guardado (conflicto de ULTIMA_MODIFICACION) y quedarían
    // atascados — o, peor, pisarían lo nuevo con lo viejo.
    if (d && d.ok !== false && typeof offlineListar === 'function') {
      try {
        for (const it of _guardadosEnCola(await offlineListar(), Object.assign({}, body, quien))) await offlineEliminar(it.id);
      } catch (e) { /* La base ya confirmó el guardado. */ }
    }
    return d;
  } catch (e) {
    if (_aLaCola(e)) {
      // Cada guardado lleva la fila completa: el más nuevo reemplaza a los
      // anteriores de la misma visita. Todos se encolan con el mismo
      // ultimaModConocida, así que mandar varios daba conflicto desde el 2.º.
      try {
        const item = {
          tipo: 'guardarVisita',
          body: Object.assign({}, quien, body),
          descripcion: body.fila ? 'Datos de la visita' : 'Visita nueva',
        };
        const localId = await offlineReemplazar(item, items => _previousSaveIds(items, item.body));
        return { ok: true, encolado: true, localId, fila: body.fila || null };
      } catch (err) {
        throw new Error('No se pudo guardar en este equipo (sin espacio). No cierres la visita: libera espacio o busca señal y toca Guardar otra vez.');
      }
    }
    throw e;
  }
}

// Mejora un texto con IA (claude/deepseek) vía webhook.
// `perfil` elige el prompt del backend: 'actuacion' para la descripción de la
// situación encontrada (desarma prosa inflada y acorta). Sin perfil queda el
// prompt genérico, que es el que necesita el JSON del informe F-GGO-43.
// `comportamientos` (solo perfil 'actuacion'): los chips del art. 135 en la
// forma de comportamientosParaIA() (utils.js). Con ellos la IA conserva una
// calificación del texto solo si coincide con lo marcado. Backend viejo lo
// ignora.
// `maxCaracteres` (opcional): lo que cabe en la celda del acta; el backend
// condensa hasta ahí. `contexto` (opcional, perfil 'conclusionActa'): la
// situación y las casillas, para que unas conclusiones vacías se propongan
// desde lo diligenciado. Backend viejo ignora los dos.
async function mejorarTexto(texto, perfil, comportamientos, maxCaracteres, contexto) {
  const body = { accion: 'mejorarTexto', texto, perfil };
  if (Array.isArray(comportamientos)) body.comportamientos = comportamientos;
  if (maxCaracteres > 0) body.maxCaracteres = Math.floor(maxCaracteres);
  if (contexto) body.contexto = contexto;
  const d = await gasPost(body);
  return d.texto || '';
}

// El flujo F-GGO-46 son DOS pasos independientes (igual que producción):
//   1. gasPost({ accion: 'generarActa',           ...datos })  → Sheet caracterización
//   2. gasPost({ accion: 'generarRegistroFotos',  ...datos })  → Doc registro fotos
// El componente NuevaVisitaScreen los llama directo desde dos botones distintos.
// No envolvemos en un wrapper consolidado para preservar la separación.

// Sube una foto a la subcarpeta Fotos de la visita.
// Si falla por red, encola para sincronizar después.
// `orden`: lugar de la foto en el registro fotográfico (ms epoch + índice de
// selección). Hace falta porque las fotos suben en paralelo y la fecha de
// creación en Drive ya no respeta el orden elegido. Backend viejo lo ignora.
async function subirFotoConDescripcion(idCarpetaFotos, base64, mime, descripcion, nombre, orden, visita) {
  const body = {
    accion: 'subirFoto',
    idCarpeta: idCarpetaFotos,
    nombre: nombre || ('Foto_' + new Date().toISOString().replace(/[:.]/g, '-') + '.jpg'),
    base64: base64,
    mime: mime,
    descripcion: descripcion || '',
    requestId: _nuevoRequestId(), // un reintento no duplica la foto en Drive
  };
  if (orden != null) body.orden = orden;
  const quien = _conCredencialesCola({});
  try {
    return await gasPost(body);
  } catch (e) {
    if (_aLaCola(e)) {
      const localId = await offlineEnqueue({
        tipo: 'subirFoto',
        body: Object.assign({}, quien, body),
        descripcion: 'Foto: ' + body.nombre,
        visita: visita || '',
      });
      return { ok: true, encolado: true, localId: localId, nombre: body.nombre, link: '', descripcion: body.descripcion };
    }
    throw e;
  }
}

// Sube el PDF de la orden de policía escaneada a la carpeta de la visita
// (raíz, no /Fotos) y deja el link en BD col LINK_ORDEN_POLICIA.
// El PDF llega ya armado desde el cliente (escaner-orden.jsx). Mismo trato
// offline que las fotos: sin red se encola y sube al recuperar conexión.
async function subirOrdenPolicia(idCarpetaVisita, fila, base64, nombre, orden, radicadoConocido, idVisita) {
  const body = {
    accion: 'subirOrdenPolicia',
    idCarpeta: idCarpetaVisita,
    fila: fila,
    radicadoConocido: radicadoConocido || '',
    idVisita: idVisita || '',
    base64: base64,
    nombre: nombre,
    orden: orden || '',
    requestId: _nuevoRequestId(),
  };
  const quien = _conCredencialesCola({});
  try {
    return await gasPost(body);
  } catch (e) {
    if (_aLaCola(e)) {
      const localId = await offlineEnqueue({
        tipo: 'subirOrdenPolicia',
        body: Object.assign({}, quien, body),
        descripcion: 'Orden de policía ' + (orden || nombre),
      });
      return { ok: true, encolado: true, localId: localId, nombre: nombre, link: '' };
    }
    throw e;
  }
}

// Lista las fotos de una carpeta de Drive (sin base64, solo metadata).
async function listarFotosActa(idCarpetaFotos) {
  return gasGet({ accion: 'listarFotosActa', idCarpeta: idCarpetaFotos });
}

// Describe una foto por fileId usando Gemini Vision (thumbnail 600px).
// POST porque lleva la situación encontrada, que puede traer nombres y no
// debe ir en la URL. `forzar` salta la caché de Drive (↻ del modal).
// NO pasa por gasPost: _llamarWebhook lanza al ver ok:false y se llevaba el
// flag rateLimited que el caller usa para reintentar con backoff 4s/8s.
async function describirFotoDesdeId(fileId, situacion, forzar) {
  const cuerpo = JSON.stringify(_conCredencialesSesion({
    accion: 'describirFotoDesdeId', fileId, situacion: situacion || '', forzar: !!forzar,
  }));
  const r = await fetch(CFG.webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: cuerpo,
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return await r.json();
}

// Describe varias fotos en UNA llamada (el backend baja miniaturas y pide a
// Gemini en paralelo): el salto /exec → /macros/echo se paga una vez y no
// una por foto. `ids` (modal del RF) o `idCarpeta` (solo las que no tienen
// descripción). Responde { ok, resultados: [{ id, ok, descripcion, rateLimited }] }.
// Mismo trato que describirFotoDesdeId: fetch directo, sin gasPost.
async function describirFotos(opciones) {
  const o = opciones || {};
  const cuerpo = JSON.stringify(_conCredencialesSesion({
    accion: 'describirFotos',
    ids: o.ids || [], idCarpeta: o.idCarpeta || '',
    situacion: o.situacion || '', forzar: !!o.forzar,
  }));
  const r = await fetch(CFG.webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: cuerpo,
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return await r.json();
}

// Pre-descripción en segundo plano al terminar una subida de fotos: cuando
// el inspector abre el registro fotográfico, las descripciones ya están en la
// caché de Drive. Una por carpeta a la vez: si llega otra subida mientras
// corre, la siguiente espera a la anterior (no se describe dos veces lo mismo).
// El modal del RF consulta `descripcionesEnCurso` para esperarla en vez de
// lanzar pedidos duplicados.
const _descFotosEnCurso = {};
function preDescribirFotosCarpeta(idCarpeta, situacion) {
  if (!idCarpeta) return Promise.resolve(null);
  const previo = _descFotosEnCurso[idCarpeta] || Promise.resolve();
  const p = previo
    .catch(function() {})
    .then(function() { return describirFotos({ idCarpeta: idCarpeta, situacion: situacion }); })
    .catch(function(e) { return { ok: false, error: e.message }; });
  _descFotosEnCurso[idCarpeta] = p;
  p.then(function() { if (_descFotosEnCurso[idCarpeta] === p) delete _descFotosEnCurso[idCarpeta]; });
  return p;
}
function descripcionesEnCurso(idCarpeta) {
  return (idCarpeta && _descFotosEnCurso[idCarpeta]) || null;
}

// ── Consulta POT (100% cliente, igual que producción V2) ───────────
// Cruza un punto (lat,lon) contra los GeoJSONs publicados en GitHub
// `controlurbano9/pot-bello/main/*.geojson` usando turf.js (cargado
// vía CDN en VERSION_6_REACT.html). El backend NO interviene.
// Devuelve { poligono, sueloProt, amenaza, barrioSugerido, enRetiro }.
// Campos vacíos / false cuando no se detecta.
const POT_BASE = 'https://raw.githubusercontent.com/controlurbano9/pot-bello/main/';
const POT_CACHE = {};

async function _cargarGeoJSON(nombre) {
  if (POT_CACHE[nombre]) return POT_CACHE[nombre];
  try {
    const r = await fetch(POT_BASE + nombre);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const data = await r.json();
    POT_CACHE[nombre] = data;
    return data;
  } catch (e) {
    console.warn('[POT] cargando ' + nombre, e.message);
    return null;
  }
}

async function consultarPOT(lat, lon) {
  // turf ya no viene en index.html: se descarga aquí, la primera vez que
  // alguien consulta el POT. La función ya era async (baja GeoJSONs pesados),
  // así que el await no añade una espera perceptible.
  if (!(await cargarTurf())) {
    throw new Error('No se pudo cargar turf.js. Revisa la conexión e intenta de nuevo.');
  }
  const punto = turf.point([Number(lon), Number(lat)]);
  // `fallidas`: capas que no se pudieron leer. Su dato queda vacío, nunca en
  // «NO»: antes, sin señal, el predio salía como «sin protección ni amenaza».
  const result = { fallidas: [], poligono: '', sueloProt: 'NO', sueloProtCategoria: '', amenaza: 'NO', amenazaTipo: '', amenazaCategoria: '', barrioSugerido: '', enRetiro: 'NO', clasificacion: '', tratamiento: '', intensidad: '', comuna: '', enDRMI: 'NO', drmiNombre: '', ambito: '' };

  // ── PASADA A: capas pequeñas que definen el ámbito (rural/urbano) ──
  // Clasificación + Comunas son chicas; cargarlas primero permite saltarse
  // las capas urbanas pesadas (Barrios, UsoGeneralSuelo, Densidades) cuando
  // el punto es rural — útil en campo con mala señal.
  const [clasifSuelo, comunas] = await Promise.all([
    _cargarGeoJSON('ClasificacionSueloMunicipal.geojson')
      .then(r => r || _cargarGeoJSON('ClasificacionSuelo.geojson')),
    _cargarGeoJSON('Comunas.geojson'),
  ]);
  if (!clasifSuelo) result.fallidas.push('clasificacion');

  if (clasifSuelo) {
    for (const feat of clasifSuelo.features) {
      try {
        if (turf.booleanPointInPolygon(punto, feat)) {
          const p = feat.properties || {};
          result.clasificacion = p.CLASE || p.clase || p.CLASIFICAC || p.clasificac ||
            p.TIPO || p.tipo || p.NOMBRE || p.nombre || p.MOMBRE || '';
          break;
        }
      } catch (e) {}
    }
  }

  // Comuna (point-in-polygon)
  if (comunas) {
    for (const feat of comunas.features) {
      try {
        if (turf.booleanPointInPolygon(punto, feat)) {
          const p = feat.properties || {};
          var cod = p.CODIGO_COM || p.codigo_com || p.CODIGO || p.codigo || '';
          var nom = p.Nombre || p.NOMBRE || p.nombre || '';
          if (cod) {
            result.comuna = String(cod).replace(/^0+/, '') || cod;
          } else if (nom) {
            var m = String(nom).match(/(\d+)/);
            result.comuna = m ? m[1] : nom;
          }
          result.comunaNombre = nom;
          break;
        }
      } catch (e) {}
    }
  }

  // Determinar ámbito a partir de clasificación.
  // 'rural' → omite capas urbanas (Barrios, UsoGeneralSuelo, Densidades).
  // Sin clasificación detectada → asumimos urbano (carga completa, conservador).
  const _clas = (result.clasificacion || '').toString().toLowerCase();
  const esRural = _clas.includes('rural');
  result.ambito = esRural ? 'Rural' : (_clas ? 'Urbano' : '');

  // Las 12 comunas de Comunas.geojson son urbanas por definición. Un punto
  // rural puede caer dentro de un polígono que se desborda del perímetro, y
  // entonces Norma mostraba "Comuna N" para una vereda. En rural se descarta.
  if (esRural) { result.comuna = ''; result.comunaNombre = ''; }
  else if (!comunas) result.fallidas.push('comuna');

  // ── PASADA B: capas comunes (aplican a ambos ámbitos) ──
  const tareasComunes = [
    // UsoGeneralSuelo NO es una capa urbana: su bbox es el municipio completo
    // y trae categorías rurales/suburbanas (ZCV-SUB-*, COMUNA:'No aplica').
    // Mientras estuvo en `tareasUrbanas` ningún punto rural obtenía polígono.
    _cargarGeoJSON('UsoGeneralSuelo.geojson'),
    _cargarGeoJSON('SueloProteccion.geojson'),
    _cargarGeoJSON('AmenazasNaturales.geojson'),
    _cargarGeoJSON('Veredas.geojson'),
    _cargarGeoJSON('RetirosCorrientesHidricas.geojson')
      .then(r => r || _cargarGeoJSON('Retiros_Corrientes_Hidricas.geojson'))
      .then(r => r || _cargarGeoJSON('RetiroQuebradas.geojson')),
    _cargarGeoJSON('TratamientoUrbanistico.geojson'),
    _cargarGeoJSON('DRMI_Quitasol_LaHolanda.geojson'),
  ];

  // ── PASADA B (extra): capas urbanas — solo si NO es rural ──
  // Estas son las pesadas. En zona rural quedan en null y se saltan los loops.
  const tareasUrbanas = esRural
    ? [Promise.resolve(null), Promise.resolve(null)]
    : [
      _cargarGeoJSON('Barrios.geojson'),
      _cargarGeoJSON('Densidades.geojson')
        .then(r => r || _cargarGeoJSON('FranjaIntensidad.geojson')),
    ];

  const [
    usoSuelo, sueloProtec, amenazas, veredas, retiros, tratUrb, drmi,
    barrios, franjaInt,
  ] = await Promise.all([...tareasComunes, ...tareasUrbanas]);
  if (!usoSuelo) result.fallidas.push('poligono');
  if (!sueloProtec) { result.fallidas.push('proteccion'); result.sueloProt = ''; }
  if (!amenazas) { result.fallidas.push('amenaza'); result.amenaza = ''; }
  if (!retiros) { result.fallidas.push('retiro'); result.enRetiro = ''; }
  if (!tratUrb) result.fallidas.push('tratamiento');
  if (!drmi) { result.fallidas.push('drmi'); result.enDRMI = ''; }
  if (!esRural && !franjaInt) result.fallidas.push('densidad');

  // 1. Polígono uso del suelo (urbano y rural)
  if (usoSuelo) {
    for (const feat of usoSuelo.features) {
      try {
        if (turf.booleanPointInPolygon(punto, feat)) {
          const p = feat.properties || {};
          result.poligono = p.CATEG_1 || p.Categ_1 || p.categ_1 ||
                            p.CODIGO  || p.USO    || p.SIMBOLO ||
                            p.CLASIFICA ||
                            Object.values(p).find(v => v && typeof v === 'string' && v.length < 20) || '';
          break;
        }
      } catch (e) {}
    }
  }

  // 2. Suelo de protección (categoría: ZCA, ZPA, ZIM, ZPM, ZPAP, etc.)
  if (sueloProtec) {
    for (const feat of sueloProtec.features) {
      try {
        if (turf.booleanPointInPolygon(punto, feat)) {
          var pSP = feat.properties || {};
          result.sueloProt = 'SI';
          result.sueloProtCategoria = pSP.CATEGORIA || pSP.categoria ||
            pSP.Tipo_Suelo_Proteccion || pSP.Nmg || pSP.NMG || '';
          break;
        }
      } catch (e) {}
    }
  }

  // 3. Amenaza (polígonos con tipo: Fenomeno + Categoria_Amenaza)
  if (amenazas) {
    for (const feat of amenazas.features) {
      try {
        var dentro = false;
        if (feat.geometry.type === 'Point') {
          dentro = turf.distance(punto, turf.point(feat.geometry.coordinates)) < 0.05;
        } else {
          dentro = turf.booleanPointInPolygon(punto, feat);
        }
        if (dentro) {
          var pA = feat.properties || {};
          result.amenaza          = 'SI';
          result.amenazaTipo      = pA.Fenomeno || pA.FENOMENO || pA.fenomeno || pA.CATEGORIA || pA.categoria || '';
          result.amenazaCategoria = pA.Categoria_Amenaza || pA.categoria_amenaza || pA.CATEGORIA_AMENAZA || '';
          break;
        }
      } catch (e) {}
    }
  }

  // 4. Barrio (urbano) o vereda (rural) — texto crudo del GeoJSON
  if (barrios) {
    for (const feat of barrios.features) {
      try {
        if (turf.booleanPointInPolygon(punto, feat)) {
          const p = feat.properties || {};
          result.barrioSugerido = p.NOM_BARRIO || p.nom_barrio ||
                                  p.NOMBRE || p.nombre ||
                                  p.BARRIO || p.barrio ||
                                  p.NAME   || p.name   ||
                                  p.NOMB_BARRI || p.nomb_barri || '';
          break;
        }
      } catch (e) {}
    }
  }
  if (!result.barrioSugerido && veredas) {
    for (const feat of veredas.features) {
      try {
        if (turf.booleanPointInPolygon(punto, feat)) {
          const p = feat.properties || {};
          result.barrioSugerido = p.NOMBRE || p.nombre || '';
          break;
        }
      } catch (e) {}
    }
  }
  if (!result.barrioSugerido && (!veredas || (!esRural && !barrios))) result.fallidas.push('barrio');

  // 5. Retiro corrientes hídricas (polígono o línea con buffer 30m)
  if (retiros) {
    for (const feat of retiros.features) {
      try {
        const t = feat.geometry.type;
        if (t === 'Polygon' || t === 'MultiPolygon') {
          if (turf.booleanPointInPolygon(punto, feat)) { result.enRetiro = 'SI'; break; }
        } else if (t === 'LineString' || t === 'MultiLineString') {
          const linea = turf.feature(feat.geometry);
          if (turf.pointToLineDistance(punto, linea, { units: 'meters' }) < 30) {
            result.enRetiro = 'SI'; break;
          }
        }
      } catch (e) {}
    }
  }

  // 6. DRMI Quitasol-La Holanda (Corantioquia, 1 polígono)
  if (drmi) {
    for (const feat of drmi.features) {
      try {
        if (turf.booleanPointInPolygon(punto, feat)) {
          var pD = feat.properties || {};
          result.enDRMI = 'SI';
          result.drmiNombre = pD.NOMBRE || pD.nombre || pD.CATEGORIA || 'DRMI Quitasol-La Holanda';
          break;
        }
      } catch (e) {}
    }
  }

  // 7. Tratamiento urbanístico (urbano + rural fusionados en TratamientoUrbanistico.geojson)
  //    Atributos del export: TRATAMIENTO, TIPO, CODIGO_TRAT, COMUNA, AMBITO ('Urbano'|'Rural')
  if (tratUrb) {
    for (const feat of tratUrb.features) {
      try {
        if (turf.booleanPointInPolygon(punto, feat)) {
          const p = feat.properties || {};
          result.tratamiento = p.TRATAMIENTO || p.tratamiento || p.TRATAMIENT ||
            p.tratamient || p.NOMBRE || p.nombre || p.DESCRIPCION || p.descripcion ||
            p.TIPO || p.tipo || '';
          result.tratamientoTipo = p.TIPO || p.tipo || p.Tipo_Tratamiento_Urbanistico || '';
          result.tratamientoCodigo = p.CODIGO_TRAT || p.Codigo_Tratamiento || '';
          result.tratamientoAmbito = p.AMBITO || p.ambito || '';
          break;
        }
      } catch (e) {}
    }
  }

  // 8. Densidades / Franja de intensidad (urbano)
  //    Densidades.geojson (3651 features) usa atributo Layer = "DENSIDAD ALTA/MEDIA/BAJA"
  //    FranjaIntensidad.geojson (legado) usa NMG + Densidad_Vivha
  if (franjaInt) {
    for (const feat of franjaInt.features) {
      try {
        if (turf.booleanPointInPolygon(punto, feat)) {
          const p = feat.properties || {};
          var nombre = p.Layer || p.LAYER || p.NMG || p.nmg || p.FRANJA || p.franja || p.INTENSIDAD ||
            p.intensidad || p.NOMBRE || p.nombre || '';
          var dens = p.Densidad_Vivha != null ? p.Densidad_Vivha
                   : (p.DENSIDAD_VIVHA != null ? p.DENSIDAD_VIVHA : null);
          result.intensidad = nombre + (dens != null ? ' (' + dens + ' viv/ha)' : '');
          result.intensidadNombre = nombre;
          result.intensidadDensidad = dens;
          break;
        }
      } catch (e) {}
    }
  }

  return result;
}

// ── Afectaciones POT alrededor de un punto (para pintarlas en los mapas) ──
// Mismas capas que consultarPOT usa para los SI/NO de la norma, recortadas a
// una caja de `radioM` alrededor del punto: SueloProteccion pesa 16 MB y un
// solo polígono de retiro recorre el municipio entero; pintarlos completos
// traba el mapa en un Android barato. El relleno va sin borde y el borde se
// dibuja aparte, recortado de los anillos reales, para que el corte de la caja
// no aparezca como un lindero que no existe.
// `z`: orden de pintado. El retiro va encima de todo para que su azul se lea
// como quebrada (el suelo de protección suele cubrir el mismo cauce en verde);
// luego amenaza, protección y el DRMI, que es el más extenso, al fondo.
const AFECTACIONES_POT = [
  { capa: 'retiro', color: '#2F80ED', z: 4,
    archivos: ['RetirosCorrientesHidricas.geojson', 'Retiros_Corrientes_Hidricas.geojson', 'RetiroQuebradas.geojson'],
    etiqueta: function () { return 'Retiro de corriente hídrica'; } },
  { capa: 'amenaza', color: '#FF3B30', z: 3, archivos: ['AmenazasNaturales.geojson'],
    etiqueta: function (p) { return p.Fenomeno || p.FENOMENO || p.fenomeno || 'Amenaza natural'; } },
  { capa: 'proteccion', color: '#34C759', z: 2, archivos: ['SueloProteccion.geojson'],
    etiqueta: function (p) { return p.CATEGORIA || p.categoria || p.SIMBOLO || 'Suelo de protección'; } },
  { capa: 'drmi', color: '#AF52DE', z: 1, archivos: ['DRMI_Quitasol_LaHolanda.geojson'],
    etiqueta: function (p) { return 'DRMI ' + (p.NOMBRE || p.nombre || 'Quitasol-La Holanda'); } },
];
const _bboxGeom = new WeakMap();

async function _cargarPrimerGeoJSON(nombres) {
  for (const n of nombres) {
    const gj = await _cargarGeoJSON(n);
    if (gj) return gj;
  }
  return null;
}

// Polígonos sueltos de una geometría (las GeometryCollection de Amenazas
// traen polígonos mezclados); puntos y líneas no se pintan.
function _poligonosDeGeom(g) {
  if (!g) return [];
  if (g.type === 'Polygon' || g.type === 'MultiPolygon') return [g];
  if (g.type === 'GeometryCollection') {
    return (g.geometries || []).reduce(function (acc, x) { return acc.concat(_poligonosDeGeom(x)); }, []);
  }
  return [];
}

async function afectacionesPOTCerca(lat, lon, radioM) {
  if (!(await cargarTurf()) || typeof turf.bboxClip !== 'function') return [];
  // 500 m: a zoom 17 el borde de la caja queda fuera de la vista del formulario.
  const r = radioM || 500;
  const dLat = r / 111320, dLon = r / (111320 * Math.cos(lat * Math.PI / 180));
  const caja = [lon - dLon, lat - dLat, lon + dLon, lat + dLat];
  const punto = turf.point([lon, lat]);
  const capas = await Promise.all(AFECTACIONES_POT.map(function (c) { return _cargarPrimerGeoJSON(c.archivos); }));
  const porEtiqueta = {};
  const salida = [];
  capas.forEach(function (gj, i) {
    if (!gj) return;
    const def = AFECTACIONES_POT[i];
    gj.features.forEach(function (feat) {
      _poligonosDeGeom(feat.geometry).forEach(function (geom) {
        try {
          let bb = _bboxGeom.get(geom);
          if (!bb) { bb = turf.bbox(geom); _bboxGeom.set(geom, bb); }
          if (bb[0] > caja[2] || bb[2] < caja[0] || bb[1] > caja[3] || bb[3] < caja[1]) return;
          const relleno = turf.bboxClip(turf.feature(geom), caja).geometry;
          const anillos = geom.type === 'Polygon' ? geom.coordinates
            : geom.coordinates.reduce(function (acc, p) { return acc.concat(p); }, []);
          const borde = turf.bboxClip(turf.multiLineString(anillos), caja).geometry;
          const feats = [];
          if (relleno && relleno.coordinates && relleno.coordinates.length) {
            // bboxClip deja anillos degenerados donde el polígono solo roza la caja.
            const limpio = relleno.type === 'Polygon'
              ? { type: 'Polygon', coordinates: relleno.coordinates.filter(function (a) { return a.length >= 4; }) }
              : { type: 'MultiPolygon', coordinates: relleno.coordinates
                  .map(function (p) { return p.filter(function (a) { return a.length >= 4; }); })
                  .filter(function (p) { return p.length; }) };
            if (limpio.coordinates.length) {
              feats.push({ type: 'Feature', geometry: limpio, properties: { _tipo: 'relleno', _color: def.color, _z: def.z } });
            }
          }
          if (!feats.length) return;
          if (borde && borde.coordinates && borde.coordinates.length) {
            const lineas = borde.type === 'LineString' ? [borde.coordinates] : borde.coordinates;
            const utiles = lineas.filter(function (l) { return l.length >= 2; });
            if (utiles.length) {
              feats.push({ type: 'Feature', geometry: { type: 'MultiLineString', coordinates: utiles },
                properties: { _tipo: 'borde', _color: def.color, _z: def.z } });
            }
          }
          const etiqueta = def.etiqueta(feat.properties || {});
          const clave = def.capa + '|' + etiqueta;
          let item = porEtiqueta[clave];
          if (!item) {
            item = { capa: def.capa, etiqueta: etiqueta, color: def.color, contiene: false, features: [] };
            porEtiqueta[clave] = item;
            salida.push(item);
          }
          item.features = item.features.concat(feats);
          if (!item.contiene && turf.booleanPointInPolygon(punto, geom)) item.contiene = true;
        } catch (e) {}
      });
    });
  });
  // Lo que toca el punto primero: es lo que pesa en la visita; el resto es contexto.
  return salida.sort(function (a, b) { return (b.contiene ? 1 : 0) - (a.contiene ? 1 : 0); });
}

// limite: solo las últimas N filas (más el encabezado). total = filas de la
// hoja; un backend anterior a @134 no lo manda y se toma lo recibido.
async function leerLogAuditoria(limite) {
  const s = SESSION.leer();
  if (!s || !s.hash) throw new Error('Sesión inválida');
  const p = { accion: 'leerLogAuditoria' };
  if (limite) p.limite = limite;
  const d = await gasPost(p);
  const values = d.values || [];
  return { values, total: d.total != null ? d.total : Math.max(0, values.length - 1) };
}

// ── Sesión (localStorage) — mismas keys que app.js para coexistir.
// El hash va en localStorage junto al usuario y con el mismo vencimiento
// (2026-09-29). Antes vivía en sessionStorage: al reabrir la PWA o abrir
// otra pestaña dentro de las 4 h, la app daba la sesión por válida pero
// mandaba el hash vacío, y cada llamada volvía «No autorizado» (y lo
// encolado sin señal quedaba sin credenciales → atascado). Decisión del
// usuario: es el SHA-256 de un PIN de 4 dígitos, sessionStorage no lo
// protegía de verdad y dejaba al inspector afuera en campo.
// Una lista vacía también es una respuesta válida. Si el servidor todavía no
// envía la lista, puede() usará el respaldo del rol.
function sessionPermissions(data) {
  return {
    permisos: Array.isArray(data.permisos) ? data.permisos : undefined,
    recibeVisitas: !!data.recibeVisitas,
    inspeccionesLugar: !!data.inspeccionesLugar,
    // Sin el dato (servidor anterior) no hay «Mis pestañas».
    pestanas: data.pestanas && typeof data.pestanas === 'object' ? data.pestanas : undefined
  };
}

// La primera descarga de visitas tiene prioridad. Una respuesta tardía no
// debe cambiar la cuenta que entró después ni ampliar la duración de la sesión.
function watchPermissions() {
  const initial = SESSION.leer();
  if (!initial) return;
  let generation = 0;
  let active = true;
  async function refresh() {
    if (!active || navigator.onLine === false) return;
    const request = ++generation;
    try {
      const data = await gasPost({ accion: 'misPermisos' });
      if (!active || request !== generation || !Array.isArray(data.permisos)) return;
      const current = SESSION.leer();
      if (!current || current.usuario !== initial.usuario || current.hash !== initial.hash) return;
      const role = (data.rol || current.rol).toUpperCase();
      const next = sessionPermissions(data);
      if (current.rol === role && JSON.stringify(sessionPermissions(current)) === JSON.stringify(next)) return;
      localStorage.setItem('cu_permissions', JSON.stringify(next));
      localStorage.setItem('cu_rol', role);
      window.dispatchEvent(new CustomEvent('cu-permisos-actualizados'));
    } catch (e) { /* Sin red o servidor anterior: conservar la última sesión válida. */ }
  }
  esperarPrimeraCargaVisitas().then(refresh);
  window.addEventListener('online', refresh);
  // Una app que se queda abierta también se entera: al volver a ella, como mucho cada 10 minutos.
  let ultima = Date.now();
  function alVolver() {
    if (document.visibilityState !== 'visible' || Date.now() - ultima < 600000) return;
    ultima = Date.now();
    refresh();
    listarInspectoresActivos({ forzar: true }).catch(function () { /* sin red: vale la copia */ });
  }
  if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', alVolver);
  return function () {
    active = false;
    if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('visibilitychange', alVolver);
    window.removeEventListener('online', refresh);
  };
}

// Equipo compartido (2026-12-28): si entra otra persona sin que la anterior cerrara
// sesión (se le venció), lo de la anterior no se le muestra. Las copias de datos se
// borran; lo que aún no llegó al servidor (borradores, citas en cola, apartados) se
// guarda aparte a su nombre y vuelve cuando ella entre.
const _CLAVE_DUENO = 'cu_datos_de', _PREFIJO_APARTE = 'cu_aparte_v1|';
const _PREFIJOS_PERSONALES = ['cu_draft_v1_', 'fggo43_', 'cu_citas_pendientes_v1'];
// Con el equipo casi lleno no caben las dos copias: se quita y se pone; si ni así cabe, vuelve a su sitio.
function _apartar(dueno, k, v) {
  localStorage.removeItem(k);
  const aparte = _PREFIJO_APARTE + dueno + '|' + k;
  try { localStorage.setItem(aparte, v); }
  catch (e) {
    // La lista de nombres de la entrada se vuelve a bajar: su lugar alcanza de sobra.
    localStorage.removeItem(_LS_INSPECTORES);
    try { localStorage.setItem(aparte, v); } catch (e2) { localStorage.setItem(k, v); }
  }
}
// Al salir: los borradores ya guardados se borran (llevan datos de terceros) y los que faltan
// por guardar quedan aparte, a nombre de quien sale. Antes se borraban todos.
function cerrarBorradores(usuario) {
  if (_datosAjenos()) return; // los suyos ya están aparte; los que se ven son de otra persona
  try {
    Object.keys(localStorage).filter(k => k.indexOf('cu_draft_v1_') === 0).forEach(k => {
      const v = localStorage.getItem(k);
      let falta = false;
      try { const o = JSON.parse(v); falta = !!(o._pendiente || o._enCola); } catch (e) { /* dañado: se borra */ }
      if (falta && usuario) _apartar(usuario, k, v); else localStorage.removeItem(k);
    });
    // Sus citas pedidas sin señal siguen en la cola: la lista vuelve con ella.
    const citas = localStorage.getItem(_CLAVE_CITAS_PENDIENTES);
    if (citas && usuario) _apartar(usuario, _CLAVE_CITAS_PENDIENTES, citas);
  } catch (e) { /* sin almacenamiento */ }
}
function _tsDe(v) { try { return Number(JSON.parse(v)._ts) || 0; } catch (e) { return 0; } }
// ¿Esta pestaña ya la usó otra persona? login.jsx la recarga: nada de la anterior queda en memoria.
function cambiaDePersona(usuario) { return !!(_persona && _persona.usuario !== usuario); }
function _entraPersona(usuario) {
  _persona = { usuario };
  try {
    const antes = localStorage.getItem(_CLAVE_DUENO) || localStorage.getItem('cu_usuario') || '';
    const claves = Object.keys(localStorage);
    // Primero el dueño: desde aquí otra pestaña abierta guarda lo suyo aparte.
    try { localStorage.setItem(_CLAVE_DUENO, usuario); } catch (e) { /* equipo lleno: se repite al final */ }
    if (antes && antes !== usuario) {
      const suyos = claves.filter(k => _PREFIJOS_PERSONALES.some(p => k.indexOf(p) === 0) || k === _CLAVE_APARTADOS || k === _CLAVE_APARTADOS_DIA)
        .map(k => [k, localStorage.getItem(k)]);
      invalidarCache();
      _olvidarVisitasLocales();
      _olvidarAudienciasLocales(); // libera espacio antes de mover
      suyos.forEach(([k, v]) => _apartar(antes, k, v));
    }
    if (antes !== usuario) sessionStorage.removeItem(_CLAVE_INCIERTOS);
    const mio = _PREFIJO_APARTE + usuario + '|';
    claves.filter(k => k.indexOf(mio) === 0).forEach(k => {
      const v = localStorage.getItem(k);
      localStorage.removeItem(k);
      // Otra pestaña suya pudo seguir escribiendo después de apartarlo: queda lo más nuevo.
      if (_tsDe(localStorage.getItem(k.slice(mio.length))) > _tsDe(v)) return;
      try { localStorage.setItem(k.slice(mio.length), v); } catch (e) { localStorage.setItem(k, v); }
    });
    localStorage.setItem(_CLAVE_DUENO, usuario);
  } catch (e) { console.warn('[sesión] datos por persona:', e.message); }
}

const SESSION = {
  guardar(s) {
    _entraPersona(s.usuario);
    const expira = Date.now() + 4 * 60 * 60 * 1000;
    localStorage.setItem('cu_usuario', s.usuario);
    localStorage.setItem('cu_cargo', s.cargo);
    localStorage.setItem('cu_rol', s.rol);
    localStorage.setItem('cu_permissions', JSON.stringify(sessionPermissions(s)));
    localStorage.setItem('cu_sesion_expira', expira.toString());
    if (s.hash) this.actualizarHash(s.hash);
  },
  // Entra otra persona en esta pestaña, que se va a recargar: hasta entonces, lo que siga corriendo
  // aquí es de la anterior y va a la cola a su nombre.
  guardarYCeder(s) {
    const anterior = _persona;
    this.guardar(s);
    _persona = anterior;
  },
  // Al entrar y tras cambiar el PIN: la llave nueva, aquí y en lo que esa persona tenga en la cola.
  // No toca la expiración de la sesión.
  actualizarHash(h) {
    sessionStorage.removeItem('cu_hash');
    localStorage.setItem('cu_hash', h);
    if (typeof offlineRenovar === 'function') {
      offlineRenovar(localStorage.getItem('cu_usuario'), h).catch(e => console.warn('[sesión] cola:', e.message));
    }
  },
  leer() {
    const expira = parseInt(localStorage.getItem('cu_sesion_expira') || '0', 10);
    if (!expira || Date.now() > expira) return null;
    // sessionStorage: sesiones iniciadas antes de este cambio.
    const hash = localStorage.getItem('cu_hash') || sessionStorage.getItem('cu_hash') || '';
    // Sin hash el backend rechaza todo: mejor pedir el PIN que dejar
    // entrar a una app que no puede hacer nada.
    if (!hash) return null;
    if (entroOtraPersona()) return null;
    _persona = { usuario: localStorage.getItem('cu_usuario') };
    let permissions;
    try { permissions = JSON.parse(localStorage.getItem('cu_permissions')); }
    catch (e) { /* Sesión anterior o datos locales dañados. */ }
    return {
      ...sessionPermissions(permissions || {}),
      usuario: localStorage.getItem('cu_usuario'),
      cargo:   localStorage.getItem('cu_cargo'),
      rol:     localStorage.getItem('cu_rol'),
      hash,
    };
  },
  borrar() {
    // Si en otra pestaña entró otra persona, la sesión guardada es la suya.
    if (!entroOtraPersona()) ['cu_usuario', 'cu_cargo', 'cu_rol', 'cu_permissions', 'cu_sesion_expira', 'cu_hash'].forEach(k => localStorage.removeItem(k));
    sessionStorage.removeItem('cu_hash');
    sessionStorage.removeItem(_CLAVE_INCIERTOS);
    sessionStorage.removeItem(CLAVE_SITIO);
    // Higiene: el caché de datos del usuario actual no debe vivir a la sesión.
    invalidarCache();
    // La copia local de la BD lleva datos de denunciantes: mismo criterio que
    // los borradores, no sobrevive al logout explícito (sí al vencimiento de
    // la sesión, que no pasa por aquí).
    _olvidarVisitasLocales();
    _olvidarAudienciasLocales();
  },
};

// ── CATASTRO — búsqueda por GPS ───────────────────────────────
// catastro.json: array de [lat, lon, ficha, catastral_sin_05088, direccion]
// Estructura del JSON:
//   { p: [[tcod, lat_min, lon_min, lat_max, lon_max, [[lat,lon],...]], ...],
//     f: { tcod: [[ficha, npn_sufijo, direccion], ...] } }
// Búsqueda: filtro por bbox (rápido) + point-in-polygon estricto con turf.
let _catastroData = null;
let _catastroLoading = null;

async function _cargarCatastro() {
  if (_catastroData) return _catastroData;
  if (_catastroLoading) return _catastroLoading;
  _catastroLoading = fetch('catastro.json').then(r => {
    if (!r.ok) throw new Error('No se pudo cargar catastro.json');
    return r.json();
  }).then(data => { _catastroData = data; _catastroLoading = null; return data; },
    // Sin soltar la promesa fallida, «Reintentar» repetía el mismo error
    // hasta recargar la página.
    e => { _catastroLoading = null; throw e; });
  return _catastroLoading;
}

// Point-in-polygon ray casting (sin dependencias).
// poly: [[lat,lon], [lat,lon], ...]
function _pointInPolygon(lat, lon, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const lat_i = poly[i][0], lon_i = poly[i][1];
    const lat_j = poly[j][0], lon_j = poly[j][1];
    const intersect = ((lat_i > lat) !== (lat_j > lat)) &&
      (lon < (lon_j - lon_i) * (lat - lat_i) / (lat_j - lat_i) + lon_i);
    if (intersect) inside = !inside;
  }
  return inside;
}

// Devuelve TODAS las fichas del polígono que contiene exactamente el punto GPS.
// En propiedades horizontales (PH), un mismo polígono tiene N unidades (apartamentos)
// — devuelve todas para que el inspector elija la correcta.
async function buscarCatastroGPS(lat, lon) {
  const data = await _cargarCatastro();
  const polys = data.p, fichasMap = data.f;

  // Filtro por bbox: descarta rápidamente los polígonos que no contienen el punto.
  const candidatos = [];
  for (let i = 0; i < polys.length; i++) {
    const p = polys[i];
    // p = [tcod, lat_min, lon_min, lat_max, lon_max, [[lat,lon],...]]
    if (lat < p[1] || lat > p[3] || lon < p[2] || lon > p[4]) continue;
    if (_pointInPolygon(lat, lon, p[5])) {
      candidatos.push(p[0]); // terreno_codigo
    }
  }

  // Para cada terreno encontrado, expandir todas sus fichas con datos completos.
  // Formato del registro en data.f: [ficha, npn_sufijo, dir, prop, matric, dest, avaluo, municipal]
  // prop con prefijo '@' = razón social; sin prefijo = persona natural (Nombres + Apellidos).
  const results = [];
  for (const tcod of candidatos) results.push(..._fichasDeTerreno(data, tcod));
  return results;
}

// Fichas completas de un terreno, en el formato de buscarCatastroGPS.
function _fichasDeTerreno(data, tcod) {
  return (data.f[tcod] || []).map(function (rec) {
    const [ficha, npnSufijo, direccion, prop, matric, dest, avaluo, municipal] = rec;
    const esRazonSocial = (prop || '').startsWith('@');
    return {
      ficha: ficha,
      catastral: tcod + npnSufijo,  // NPN completo 30 chars
      direccion: direccion || '',
      propietario: esRazonSocial ? prop.slice(1) : prop,
      esRazonSocial: esRazonSocial,
      matricula: matric || null,
      destinacion: dest || '',
      avaluo: avaluo || 0,
      municipal: !!municipal,
      terrenoCodigo: tcod,
      npnSufijo: npnSufijo,
    };
  });
}

// Fichas de un terreno por su código (21 dígitos). La usa el formulario para
// tomar la ficha del predio de la dirección cuando el pin cayó en la calle o
// en el vecino.
async function fichasCatastroTerreno(tcod) {
  const data = await _cargarCatastro();
  return _fichasDeTerreno(data, tcod);
}

// ── CATASTRO — búsqueda por dirección ─────────────────────────
// Índice clave de dirección → fichas, sobre el mismo catastro.json. Son
// ~225.000 fichas: armarlo de un tirón tomó 326 ms en un PC de escritorio y
// en un Android barato congelaría la pantalla segundos, así que se arma por
// tramos cediendo el hilo. La clave la da claveDireccionCatastro (utils.js).
let _indiceDir = null, _indiceDirPromesa = null, _anilloPorTcod = null;
function _indiceDireccionesCatastro() {
  if (_indiceDir) return Promise.resolve(_indiceDir);
  if (_indiceDirPromesa) return _indiceDirPromesa;
  _indiceDirPromesa = _cargarCatastro().then(function (data) {
    return new Promise(function (resolve) {
      const idx = new Map();
      const tcods = Object.keys(data.f);
      let i = 0;
      (function tramo() {
        // 500 terrenos ≈ 2.200 fichas ≈ 18 ms en escritorio (medido): en un
        // Android barato queda por debajo de lo que se nota al tocar.
        const fin = Math.min(i + 500, tcods.length);
        for (; i < fin; i++) {
          const tcod = tcods[i], fs = data.f[tcod];
          for (let k = 0; k < fs.length; k++) {
            const c = claveDireccionCatastro(fs[k][2]);
            if (!c) continue;
            let a = idx.get(c.base);
            if (!a) { a = []; idx.set(c.base, a); }
            a.push({ tcod: tcod, k: k, unidad: c.unidad });
          }
        }
        if (i < tcods.length) { setTimeout(tramo, 0); return; }
        _anillosCatastro(data);
        _indiceDir = idx;
        _indiceDirPromesa = null;
        resolve(idx);
      })();
    });
  }).catch(function (e) { _indiceDirPromesa = null; throw e; });
  return _indiceDirPromesa;
}

// Busca el predio de una dirección en catastro.
//   null → la dirección no se reconoce (rural, referencia, sin placa)
//   { exacta: true,  terrenos: [...] } → misma dirección en catastro (todos los terrenos; con unidad, solo los que la tienen)
//   { exacta: false, terrenos: [...] } → no está, pero hay placas a ±10 en la
//     misma cuadra: son candidatos, el inspector elige (nunca se preseleccionan)
//   { exacta: false, terrenos: [] }    → ni eso
// Cada terreno: { tcod, anillo, direccion, dif } (dif = distancia de placa).
// `fichaUnidad`: catastral de la unidad si la dirección trae `AP 402` y calza
// con una sola ficha.
async function buscarCatastroPorDireccion(dir) {
  const clave = claveDireccionCatastro(dir);
  if (!clave) return null;
  const idx = await _indiceDireccionesCatastro();
  const data = await _cargarCatastro();
  let exacta = true;
  let hits = (idx.get(clave.base) || []).map(function (h) { return Object.assign({ dif: 0 }, h); });
  if (!hits.length) {
    exacta = false;
    clavesCercanasCatastro(clave, 10).forEach(function (c) {
      (idx.get(c.base) || []).forEach(function (h) { hits.push(Object.assign({ dif: c.dif }, h)); });
    });
  }
  // Con unidad escrita (`AP 402`, `(129)`), los terrenos son solo los que
  // la tienen: en una misma placa catastro reparte interiores en terrenos
  // distintos (CR 62 # 52-27: IN 129 e IN 131 son predios aparte).
  let conUnidad = [];
  if (exacta && clave.unidad) {
    conUnidad = hits.filter(function (h) { return unidadCatastroCalza(h.unidad, clave.unidad); });
    const conAnillo = conUnidad.filter(function (h) { return _anilloPorTcod.get(h.tcod); });
    if (conAnillo.length) hits = conAnillo;
  }
  const porTcod = new Map();
  hits.forEach(function (h) {
    if (porTcod.has(h.tcod) || !_anilloPorTcod.get(h.tcod)) return;
    porTcod.set(h.tcod, {
      tcod: h.tcod,
      anillo: _anilloPorTcod.get(h.tcod),
      direccion: data.f[h.tcod][h.k][2] || '',
      dif: h.dif,
    });
  });
  // Exacta, sin tope: con el pin, compararUbicacion toma el terreno donde cae
  // si es uno de estos. Con tope 4, el del pin podía quedar fuera y se tomaba
  // el vecino de la misma placa a 2 m.
  const terrenos = Array.from(porTcod.values())
    .sort(function (a, b) { return a.dif - b.dif; })
    .slice(0, exacta ? Infinity : 6);
  let fichaUnidad = null;
  if (exacta && clave.unidad) {
    if (conUnidad.length === 1) {
      const h = conUnidad[0];
      fichaUnidad = h.tcod + data.f[h.tcod][h.k][1];
    }
  }
  return { exacta: exacta, terrenos: terrenos, fichaUnidad: fichaUnidad };
}

// ── «Cómo llegar»: punto del predio según catastro ────────────
// Para las visitas sin coordenadas guardadas. Devuelve [lat, lon] o null
// (null = el botón manda el texto de la dirección a Google, como siempre).
// La regla de cuándo sirve el predio vive en puntoMapaDesdeCatastro (utils.js).
//
// Nunca descarga catastro.json por esto: solo lo usa si ya está en memoria o
// en la caché del SW (lo deja ahí la precarga de app.jsx). Un botón de lista
// no justifica bajar 37 MB por datos móviles.
const _puntoMapaCache = new Map();
let _catastroLocalPromesa = null, _catastroLocalTs = 0;
function _catastroDisponibleSinRed() {
  if (_catastroData) return Promise.resolve(true);
  if (_catastroLocalPromesa && Date.now() - _catastroLocalTs < 60000) return _catastroLocalPromesa;
  _catastroLocalTs = Date.now();
  _catastroLocalPromesa = (async function () {
    try {
      // Después de la BD: leer y parsear 37 MB compite con lo que Inicio espera.
      await Promise.race([esperarPrimeraCargaVisitas(), new Promise(function (r) { setTimeout(r, 8000); })]);
      if (typeof caches === 'undefined') return false;
      return !!(await caches.match(new URL('catastro.json', location.href).href));
    } catch (e) { return false; }
  })();
  return _catastroLocalPromesa;
}
async function puntoMapaCatastro(dir) {
  const clave = claveDireccionCatastro(dir);
  if (!clave) return null;
  if (_puntoMapaCache.has(clave.base)) return _puntoMapaCache.get(clave.base);
  if (!(await _catastroDisponibleSinRed())) return null;
  if (_puntoMapaCache.has(clave.base)) return _puntoMapaCache.get(clave.base);
  const p = (async function () {
    const r = await buscarCatastroPorDireccion(dir);
    if (!r || !r.exacta || r.terrenos.length !== 1) return null;
    const data = await _cargarCatastro();
    return puntoMapaDesdeCatastro(r, (data.f[r.terrenos[0].tcod] || []).length);
  })();
  _puntoMapaCache.set(clave.base, p);
  p.catch(function () { _puntoMapaCache.delete(clave.base); });
  return p;
}

// ── «Registrar radicado» (Buscar, 2026-10-29) ─────────────────
// Dónde cae la dirección según catastro, para sacar barrio y comuna del POT.
//   null → la dirección no está en catastro (o no se reconoce)
//   { puntoBarrio, puntoGuardar } → puntoBarrio: un punto dentro del predio
//     (sirve para el barrio aunque el predio sea grande); puntoGuardar: el que
//     se guarda como ubicación aproximada, solo con la misma regla de «Cómo
//     llegar» (un predio chico), o null.
// A diferencia de puntoMapaCatastro, sí descarga catastro.json si hace falta:
// es una acción explícita, en la oficina.
async function ubicarDireccionRegistro(dir) {
  const r = await buscarCatastroPorDireccion(dir);
  if (!r || !r.exacta || !r.terrenos.length) return null;
  const data = await _cargarCatastro();
  const t = r.terrenos[0];
  return {
    puntoBarrio: puntoInteriorAnillo(t.anillo),
    puntoGuardar: puntoMapaDesdeCatastro(r, (data.f[t.tcod] || []).length),
  };
}

// Vereda del POT en un punto (capa Veredas). barrios-mapa.json no trae sus
// nombres, así que para lo rural se consulta la capa. '' si no cae en ninguna.
async function veredaDePunto(lat, lon) {
  if (!(await cargarTurf())) return '';
  const veredas = await _cargarGeoJSON('Veredas.geojson');
  if (!veredas) return '';
  const punto = turf.point([Number(lon), Number(lat)]);
  for (const feat of veredas.features) {
    try {
      if (turf.booleanPointInPolygon(punto, feat)) {
        const p = feat.properties || {};
        return p.NOMBRE || p.nombre || '';
      }
    } catch (e) {}
  }
  return '';
}

// Crea la fila del radicado (estado PENDIENTE), como el Formulario de Google.
// datos: { radicado, fechaRadicado, direccion, barrio, comuna, denunciante, lat, lon }
async function registrarRadicado(datos) {
  const r = await gasPost(Object.assign({ accion: 'registrarRadicado' }, datos));
  invalidarCache('visitas');
  return r;
}

function _anillosCatastro(data) {
  if (!_anilloPorTcod) _anilloPorTcod = new Map(data.p.map(function (p) { return [p[0], p[5]]; }));
  return _anilloPorTcod;
}

// ── CATASTRO — búsqueda por ficha, matrícula o código ─────────
// `clave` viene de claveBusquedaCatastral (utils.js). Devuelve
//   { predios: [{ tcod, anillo, fichas, halladas, por }], unidadNoHallada }
// `fichas` = todas las del terreno (formato de buscarCatastroGPS); `halladas`
// = códigos catastrales de las que calzaron; `por` = 'ficha' | 'matricula' |
// 'codigo'. `anillo` es null en los terrenos sin contorno (714 de 49.719).
// Un número suelto se busca como ficha Y como matrícula; una matrícula puede
// estar en varios predios (133 repetidas), así que puede volver más de uno.
// Sin índice: recorrer las ~225.000 fichas comparando enteros toma
// milisegundos, a diferencia de las direcciones, que hay que normalizar.
async function buscarCatastroPorDato(clave) {
  const data = await _cargarCatastro();
  const anillos = _anillosCatastro(data);
  const porTcod = new Map();
  let unidadNoHallada = false;
  function anotar(tcod, rec, por) {
    let p = porTcod.get(tcod);
    if (!p) {
      p = { tcod: tcod, anillo: anillos.get(tcod) || null, fichas: _fichasDeTerreno(data, tcod), halladas: [], por: por };
      porTcod.set(tcod, p);
    }
    if (rec) p.halladas.push(tcod + rec[1]);
  }
  if (clave && clave.tipo === 'codigo') {
    const fs = data.f[clave.tcod];
    if (fs) {
      const rec = clave.sufijo ? fs.find(function (r) { return r[1] === clave.sufijo; }) : null;
      unidadNoHallada = !!clave.sufijo && !rec;
      anotar(clave.tcod, rec, 'codigo');
    }
  } else if (clave && (clave.tipo === 'numero' || clave.tipo === 'matricula')) {
    const n = clave.numero, soloMatricula = clave.tipo === 'matricula';
    for (const tcod in data.f) {
      const fs = data.f[tcod];
      for (let k = 0; k < fs.length; k++) {
        if (!soloMatricula && fs[k][0] === n) anotar(tcod, fs[k], 'ficha');
        else if (fs[k][4] === n) anotar(tcod, fs[k], 'matricula');
      }
    }
  }
  return { predios: Array.from(porTcod.values()), unidadNoHallada: unidadNoHallada };
}

// Contorno del terreno (o terrenos, si se traslapan) que contiene el punto,
// para resaltarlo en el mapa. Mismo filtro bbox + ray casting que
// buscarCatastroGPS; devuelve [{ tcod, anillo: [[lat,lon],...] }]. Comparte la descarga
// de catastro.json, así que no suma red si ya se consultó la ficha.
async function poligonosCatastroGPS(lat, lon) {
  const data = await _cargarCatastro();
  const out = [];
  for (const p of data.p) {
    if (lat < p[1] || lat > p[3] || lon < p[2] || lon > p[4]) continue;
    if (_pointInPolygon(lat, lon, p[5])) out.push({ tcod: p[0], anillo: p[5] });
  }
  return out;
}

// Formateador de moneda colombiana (sin decimales para avalúos grandes)
function formatearCOP(valor) {
  if (!valor || valor <= 0) return '—';
  return '$' + Number(valor).toLocaleString('es-CO');
}

// Exportar al global para que los componentes JSX (cada uno con su scope)
// los puedan usar sin imports.
Object.assign(window, {
  CFG_V6: CFG,
  hashPin, gasGet, gasPost, leerHoja, leerVisitas, normalizarEstado,
  login, listarInspectoresActivos, listarUsuariosAdmin,
  toggleActivo, registrarLog, leerLogAuditoria,
  estadoAccesoGestor, guardarAccesoGestor,
  generarPinTemporal, cerrarSesiones, cambiarMiPin, credencialDeEnvio, esRechazoSesion, leerPendientesAdmin, marcarHallazgoRevisado,
  leerReportesEvidencias, generarReporteEvidencias,
  registrarExportacion, cargarXLSX,
  leerConfigAgenda, guardarConfigAgenda, bloquearDiaAgenda, quitarBloqueoAgenda,
  agendaAudiencias, guardarNovedadAudiencias,
  desactivarNovedadAudiencias, liberarCupoAudiencias,
  reprogramarCupoAudiencias, guardarObservacionAudiencia,
  editarPersonasCita, pedirOrden, documentosDelCaso, generarCitacion, generarOrdenPreventiva, abrirDocumentoCaso, guardarCopiaDocumento, ordenesSinVisita,
  listarCuposAudiencias, apartarCuposAudiencias, cuposApartadosGuardados, reservarCupoAudiencias,
  offlineListarMios, envioEsMio, cerrarBorradores,
  citasPendientes, copiaProcesos, procesosRecientes, vencerProcesos, filaSinVerificar,
  generarSolicitudVigilancia, generarPdfActaDesdeSheet,
  geocodeDireccion, crearCarpetaVisita, guardarVisita,
  mejorarTexto,
  subirFotoConDescripcion,
  subirOrdenPolicia, cargarJsPDF,
  obtenerPdfsSolicitud, subirSolicitudUnificada, armarSolicitudUnificada,
  agregarReiterado, quitarReiterado, anularRadicado, corregirRadicado, linksPdfReiterados,
  listarFotosActa, describirFotoDesdeId,
  describirFotos, preDescribirFotosCarpeta, descripcionesEnCurso,
  consultarPOT,
  buscarCatastroGPS, poligonosCatastroGPS, formatearCOP,
  fichasCatastroTerreno, buscarCatastroPorDireccion, buscarCatastroPorDato,
  puntoMapaCatastro,
  SESSION_V6: SESSION, entroOtraPersona, claveDePersona, cambiaDePersona, esperarEnvios, contarEnvio, watchPermissions, guardarMisPestanas, guardarAudienciasPersona,
  invalidarCache,
});
