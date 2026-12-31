// ═══════════════════════════════════════════════════════════════
// v6/app.jsx — Shell V6: router + header + nav con iconos + FAB
// Pestañas: Inspector → Inicio, Mis visitas, Buscar, Norma
//           Admin    → Inicio, Mis visitas, Buscar, Agenda, Norma
// Admin panel → botón ⚙ en header (no pestaña)
// ═══════════════════════════════════════════════════════════════
const { useState: useStateApp, useEffect: useEffectApp, useRef: useRefApp } = React;

// ═══════════════════════════════════════════════════════════════
// Precarga automática de tiles Google Maps para uso offline.
// Crea un mapa oculto (256×256, fuera de pantalla) y recorre la
// zona urbana de Bello a zoom 16 (satellite). El SW intercepta
// cada tile y lo cachea con estrategia cache-first.
// Se ejecuta UNA VEZ tras el login; localStorage guarda el flag.
// ═══════════════════════════════════════════════════════════════
// v3 (2026-09-11): hasta sw.js v119 cada despliegue borraba la caché de tiles
// pero esta marca seguía en 'done' y no se volvían a precargar. Ahora viven en
// una caché que sobrevive a los despliegues (cu-tiles-v1); se bumpa una vez
// para repoblarla.
var MAP_PRECACHE_KEY = 'cu_map_precache_v3'; // bumpar si cambia la grilla
var BELLO_BOUNDS = { north: 6.395, south: 6.300, west: -75.600, east: -75.510 };

// ═══════════════════════════════════════════════════════════════
// Pre-cache de capas POT + catastro al login.
// Garantiza que los GeoJSONs y el catastro.json estén en el caché del SW
// antes de que el inspector salga a campo sin señal. El SW usa estrategia
// stale-while-revalidate, así que estas peticiones también lo poblan.
// Una vez completado, se guarda flag en localStorage para no repetir.
// ═══════════════════════════════════════════════════════════════
// v2: mismo motivo que MAP_PRECACHE_KEY — ahora en cu-datos-v1, que sobrevive a los despliegues.
var DATA_PRECACHE_KEY = 'cu_data_precache_v2'; // bumpar al cambiar la lista de capas
var POT_BASE_URL = 'https://raw.githubusercontent.com/controlurbano9/pot-bello/main/';
var CAPAS_POT_PRECACHE = [
  'ClasificacionSueloMunicipal.geojson',
  'Comunas.geojson',
  'SueloProteccion.geojson',
  'AmenazasNaturales.geojson',
  'Veredas.geojson',
  'RetirosCorrientesHidricas.geojson',
  'TratamientoUrbanistico.geojson',
  'DRMI_Quitasol_LaHolanda.geojson',
  'UsoGeneralSuelo.geojson',
  'Barrios.geojson',
  'Densidades.geojson',
];

async function _precacheDatos(onProgress) {
  // Si la vez pasada quedó algo sin bajar, solo se pide eso.
  var previa = '';
  try { previa = localStorage.getItem(DATA_PRECACHE_KEY) || ''; } catch (e) {}
  var soloFaltan = previa.indexOf('falta:') === 0 ? previa.slice(6).split(',') : null;
  var archivos = CAPAS_POT_PRECACHE.concat(['catastro.json'])
    .filter(function(a) { return !soloFaltan || soloFaltan.indexOf(a) >= 0; });
  var total = archivos.length;
  var hecho = 0;

  // Capas POT: en paralelo; un error no detiene a las demás.
  // `fallas`: sin todas las descargas no se marca «listo para usar sin señal».
  var fallas = [];
  // Hasta el final del archivo: con las cabeceras solas todavía se puede cortar.
  async function revisar(r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    if (!r.body || !r.body.getReader) { await r.arrayBuffer(); return; }
    var lector = r.body.getReader();
    while (!(await lector.read()).done) { /* se descarta: lo guarda el service worker */ }
  }
  await Promise.all(archivos.filter(function(a) { return a !== 'catastro.json'; }).map(function(capa) {
    return fetch(POT_BASE_URL + capa, { cache: 'reload' }).then(revisar)
      .catch(function(e) { fallas.push(capa); console.warn('[precache] ' + capa + ':', e.message); })
      .finally(function() { hecho++; onProgress(hecho, total); });
  }));

  // Catastro: archivo pesado (~37 MB) — después de las capas.
  if (archivos.indexOf('catastro.json') >= 0) await fetch('catastro.json', { cache: 'reload' }).then(revisar)
    .catch(function(e) { fallas.push('catastro.json'); console.warn('[precache] catastro:', e.message); })
    .finally(function() { hecho++; onProgress(hecho, total); });

  try { localStorage.setItem(DATA_PRECACHE_KEY, fallas.length ? 'falta:' + fallas.join(',') : 'done'); } catch (e) {}
  return !fallas.length;
}

async function _catastroEnCache() {
  try {
    if (typeof caches === 'undefined') return false;
    return !!(await caches.match(new URL('catastro.json', location.href).href));
  } catch (e) { return false; }
}

// Las precargas (catastro 37 MB, capas POT, librerías, ~140 vistas de mapa)
// comparten el ancho de banda con la descarga de la BD que espera Inicio.
// Arrancan cuando esa termina (o a los 45 s como máximo) + `ms`.
function _trasPrimeraCarga(ms) {
  var primera = (typeof esperarPrimeraCargaVisitas === 'function') ? esperarPrimeraCargaVisitas() : Promise.resolve();
  return Promise.race([primera, new Promise(function(r) { setTimeout(r, 45000); })])
    .then(function() { return new Promise(function(r) { setTimeout(r, ms); }); });
}

// Con ahorro de datos o conexión de 3G para abajo, las precargas de decenas de
// MB se dejan para una sesión con mejor señal.
function _redAguantaPrecargaPesada() {
  var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (!c) return true;
  if (c.saveData) return false;
  return ['slow-2g', '2g', '3g'].indexOf(c.effectiveType) === -1;
}

// ═══════════════════════════════════════════════════════════════
// Precalentado de turf.js + SDK de Google Maps.
// Salieron de index.html para no pagarlos en cada arranque (249 KB gz, el
// 54% de la descarga inicial, y ninguna de las dos se usa en el login).
// Aquí se traen en segundo plano tras el login, de modo que ya estén en el
// caché del SW cuando el inspector salga a campo sin señal — que era lo que
// garantizaba tenerlas en index.html.
//
// NO va detrás de DATA_PRECACHE_KEY: son cache-first en el SW, así que a
// partir de la segunda vez resuelven desde caché y no cuestan red. Ponerlo
// tras el flag obligaría a bumparlo y a rebajar los 38 MB de catastro.json.
// ═══════════════════════════════════════════════════════════════
function _precargarLibsPesadas() {
  if (typeof cargarTurf === 'function') {
    cargarTurf().catch(function (e) { console.warn('[precarga] turf:', e.message); });
  }
  // jsPDF (~360 KB): arma el PDF de la orden de policía escaneada. Igual que
  // turf, se precalienta aquí porque el escaneo ocurre en campo y sin la
  // librería en caché no hay documento que subir (la subida sí sobrevive sin
  // red — se encola —, la generación no).
  if (typeof cargarJsPDF === 'function') {
    cargarJsPDF().catch(function (e) { console.warn('[precarga] jsPDF:', e.message); });
  }
  if (typeof cargarMapsJS === 'function') {
    return cargarMapsJS();
  }
  return Promise.resolve(false);
}

function _precacheMapTiles(onProgress, onDone, cancelRef) {
  if (typeof google === 'undefined' || !google.maps) { onDone(false); return; }
  // Div oculto para el mapa de precarga
  var div = document.createElement('div');
  div.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:512px;height:512px;visibility:hidden;';
  document.body.appendChild(div);

  var map = new google.maps.Map(div, {
    center: { lat: 6.338, lng: -75.556 }, zoom: 16,
    mapTypeId: 'satellite', disableDefaultUI: true,
  });

  // Grilla de posiciones. A zoom 16 cada viewport de 512px cubre ~0.008° lat × ~0.011° lon
  var stepLat = 0.007, stepLon = 0.010;
  var posiciones = [];
  for (var la = BELLO_BOUNDS.south; la <= BELLO_BOUNDS.north; la += stepLat) {
    for (var lo = BELLO_BOUNDS.west; lo <= BELLO_BOUNDS.east; lo += stepLon) {
      posiciones.push({ lat: la, lng: lo });
    }
  }
  var total = posiciones.length;
  var idx = 0, fallas = 0;

  function siguiente() {
    if (cancelRef && cancelRef.current) {
      document.body.removeChild(div);
      onDone(false);
      return;
    }
    if (idx >= total) {
      document.body.removeChild(div);
      // Con vistas que no llegaron no está listo: se repite en la próxima entrada.
      var completo = navigator.onLine && fallas <= total * 0.1;
      if (completo) { try { localStorage.setItem(MAP_PRECACHE_KEY, 'done'); } catch(e) {} }
      onDone(completo);
      return;
    }
    map.setCenter(posiciones[idx]);
    idx++;
    onProgress(idx, total);
    // Esperar a que los tiles carguen, con timeout para red lenta
    var moved = false;
    google.maps.event.addListenerOnce(map, 'tilesloaded', function() {
      if (moved) return;
      moved = true;
      setTimeout(siguiente, 80);
    });
    // Fallback 4s si tilesloaded no dispara (offline parcial o error)
    setTimeout(function() { if (!moved) { moved = true; fallas++; siguiente(); } }, 4000);
  }

  // Esperar a que el primer set de tiles cargue antes de empezar
  google.maps.event.addListenerOnce(map, 'tilesloaded', function() {
    setTimeout(siguiente, 200);
  });
}

// Aviso mientras se abre una visita (irContinuar): desde los 3 s dice qué
// espera y desde los 10 s ofrece volver a la lista. Marca el body para que las
// demás tarjetas se apaguen (styles.css, «VALLA DE OBRA · ESPERA»).
function AvisoAbriendo({ onCancelar }) {
  const abriendo = useAbriendoVisita();
  const escalon = useEscalera(abriendo != null);
  useEffectApp(() => {
    document.body.classList.toggle('abriendo-visita', abriendo != null);
    return () => document.body.classList.remove('abriendo-visita');
  }, [abriendo]);
  return <AvisoEspera escalon={escalon} que="la última versión de la visita" onCancelar={onCancelar} />;
}

// Descarga del mapa y del POT + catastro para usar sin señal. Va en el mismo
// pie de la barra lateral que «Actualizar»; en el celular, en el menú de las
// iniciales (en la cabecera no cabía, 2026-12-29), no flotando: tapaba los filtros de Mis visitas y parte de Inicio
// (auditoría F26, decisión del usuario 2026-12-16). Con las dos descargas a la
// vez muestra primero la del POT y catastro. Al terminar dice «listo» unos
// segundos (App lo limpia); con `siempre` (el menú) lo dice mientras esté listo.
function DescargaSinSenal({ mapa, datos, siempre }) {
  const activa = (x) => x && x !== 'done';
  const d = activa(datos) ? { x: datos, que: 'POT y catastro' }
    : activa(mapa) ? { x: mapa, que: 'el mapa' } : null;
  // «Listo» solo con las dos descargas completas, en esta entrada o en una anterior.
  const hecha = (x, clave) => { try { return x === 'done' || localStorage.getItem(clave) === 'done'; } catch (e) { return x === 'done'; } };
  const listo = !d && (siempre || datos === 'done' || mapa === 'done') && hecha(datos, DATA_PRECACHE_KEY) && hecha(mapa, MAP_PRECACHE_KEY);
  if (!d && !listo) return null;
  const pct = d && d.x.total ? Math.round(d.x.progreso / d.x.total * 100) : 0;
  return (
    <div className={'desc-sin-senal' + (listo ? ' listo' : '')} role="status">
      <b>{listo ? 'Listo para usar sin señal' : 'Descargando ' + d.que + ' para usar sin señal'}</b>
      {!listo && (
        <div className="aviso-progreso-fila">
          <div className="aviso-progreso-pista"><span style={{ width: pct + '%' }} /></div>
          <span>{pct} %</span>
        </div>
      )}
    </div>
  );
}

// Iconos: usar window.Icon de icons.jsx (Heroicons outline stroke 1.6).
// El sistema legacy Ico/ICO fue removido tras la migración H-06.

// ── Indicador de cola offline: muestra cuántas escrituras pendientes hay ──
// Se monta junto al banner offline; siempre visible si hay items en la cola
// (aún online, por si el flush periódico todavía no terminó).
// Al salir a la entrada cambia el contenedor de avisos (ModalHost): uno pedido en ese instante
// se perdía y la app volvía al PIN sin decir por qué.
function avisarEnLaEntrada(texto, opciones) {
  setTimeout(() => appAlert(texto, opciones), 300);
}
// Debe coincidir con MAX_INTENTOS de offline-queue.js. Si se cambia ahí, ajustar aquí.
const OFFLINE_MAX_INTENTOS = 5;

// Qué es y de qué visita: «Foto: IMG_1.jpg · 20261041285».
function _queEnvio(it) {
  const b = it.body || {};
  const visita = it.visita || b.radicadoConocido || (b.valores && b.valores[0]) || '';
  const que = it.descripcion || it.tipo;
  return que + (visita && que.indexOf(visita) < 0 ? ' · ' + visita : '');
}

// `usuario`: solo se listan, reintentan o eliminan los envíos de quien está dentro. De los
// demás (equipo compartido, 2026-12-28) se dice cuántos hay, sin decir de qué visita son.
// `cabecera`: en el celular va en la barra de arriba; flotando tapaba «Guardar».
function OfflineColaBadge({ usuario, cabecera }) {
  const [sincronizando, setSinc] = useStateApp(false);
  const [detalleAbierto, setDetalleAbierto] = useStateApp(false);
  const [items, setItems] = useStateApp([]);

  useEffectApp(() => {
    if (typeof offlineCount !== 'function') return;
    function actualizar() {
      offlineListar().then(lista => setItems(lista || [])).catch(() => {});
    }
    actualizar();
    const off = (typeof offlineOnChange === 'function')
      ? offlineOnChange(actualizar) : null;
    return () => { if (off) off(); };
  }, []);
  const persona = t => String(t || '').trim().toUpperCase();
  const esMio = it => !!usuario && persona(it.body && it.body.sesionUsuario) === persona(usuario);
  const mios = items.filter(esMio);
  const ajenos = items.length - mios.length;
  const count = mios.length;
  const atascados = mios.filter(i => (i.intentos || 0) >= OFFLINE_MAX_INTENTOS).length;

  async function sincronizarAhora() {
    if (sincronizando) return;
    if (!navigator.onLine) {
      appAlert('Se enviará al volver la señal.', { tono: 'aviso', titulo: 'Sin señal' });
      return;
    }
    setSinc(true);
    try {
      // Los detenidos vuelven a intentarse. Si todo salió, la caja desaparece: no hace falta aviso.
      const ids = (await offlineListar()).filter(esMio).filter(i => (i.intentos || 0) >= OFFLINE_MAX_INTENTOS).map(i => i.id);
      const r = await (ids.length ? offlineReintentar(ids) : offlineFlush());
      const quedan = (await offlineListar()).filter(esMio).length;
      if (quedan) {
        await appAlert((r.exito ? (r.exito === 1 ? 'Se envió 1. ' : 'Se enviaron ' + r.exito + '. ') : '')
          + (quedan === 1 ? 'Queda 1 sin enviar' : 'Quedan ' + quedan + ' sin enviar')
          + ': sigue en este equipo y se volverá a intentar.', { tono: 'aviso', titulo: 'Falta por enviar' });
      }
    } catch (e) {
      await appAlert('No se pudo enviar: ' + e.message, { tono: 'error', titulo: 'Falta por enviar' });
    }
    setSinc(false);
  }

  async function reintentar(it) {
    if (sincronizando) return;
    setSinc(true);
    try { await offlineReintentar([it.id]); } catch (e) { /* el motivo queda en el renglón */ }
    setSinc(false);
  }

  async function eliminar(it) {
    // La copia no lleva la sesión de nadie.
    const atasc = [Object.assign({}, it, { rechazada: undefined, body: Object.assign({}, it.body, { sesionHash: undefined }) })];
    const ok = await appConfirm(
      _queEnvio(it) + '\n\nNo llegó al servidor. Si lo eliminas, se pierde. Se descarga una copia en este equipo.',
      { titulo: 'Eliminar sin enviar', btnOk: 'Eliminar', btnCancel: 'Cancelar', peligro: true }
    );
    if (!ok) return;
    // Respaldo antes de borrar: el dato no vuelve una vez eliminado de la cola.
    try {
      const blob = new Blob([JSON.stringify(atasc, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'cu-cola-atascados-' + Date.now() + '.json';
      a.click();
      URL.revokeObjectURL(url);
    } catch (_) {}
    try { await offlineEliminar(it.id); } catch (_) {}
  }

  if (!items.length) return null;
  const deOtros = ajenos === 1 ? '1 envío de otra persona' : ajenos + ' envíos de otras personas';
  if (!count) {
    // En la barra del celular no cabe, y a quien está dentro no le toca hacer nada.
    return cabecera ? null : <div className="cola-offline"><span className="cola-offline-otros">{deOtros} por enviar desde este equipo</span></div>;
  }

  // Placa del sistema (propuesta de esperas, 2026-11-04): filete y tinta; el
  // rojo solo cuando hay atascados, que es un error que pide hacer algo. Antes:
  // estilos en línea con alias viejos, sombra y un botón lleno en ámbar.
  return (
    <div className={'cola-offline' + (atascados > 0 ? ' atascada' : '') + (cabecera ? ' en-cab' : '')}>
      <button type="button" className="cola-offline-cab" aria-expanded={detalleAbierto}
        onClick={() => setDetalleAbierto(!detalleAbierto)}>
        <span className={'cola-offline-ico' + (sincronizando ? ' icono-girando' : '')} aria-hidden="true">
          {sincronizando ? <Icon.Refresh size={14} /> : <Icon.ArrowUp size={14} />}
        </span>
        <span className="cola-offline-tit">
          {count} sin enviar{atascados > 0 && !cabecera && ' · ' + atascados + ' con error'}
        </span>
        {detalleAbierto ? <Icon.ChevronUp size={14} /> : <Icon.Chevron size={14} />}
      </button>
      {detalleAbierto && (
        <div className="cola-offline-det">
          <div className="cola-offline-lista">
            {mios.map(it => {
              const stuck = (it.intentos || 0) >= OFFLINE_MAX_INTENTOS;
              return (
                <div key={it.id} className={'cola-offline-item' + (stuck ? ' atascado' : '')}>
                  <div className="cola-offline-fila">
                    <span className="cola-offline-desc">
                      {stuck && <Icon.Alert size={12} />}
                      <span title={_queEnvio(it)}>{_queEnvio(it)}</span>
                    </span>
                  </div>
                  {it.ultimoError && <div className="cola-offline-err">{it.ultimoError}</div>}
                  {stuck && (
                    <div className="cola-offline-it-acc">
                      <button type="button" className="btn-texto" disabled={sincronizando || !navigator.onLine} onClick={() => reintentar(it)}>Reintentar</button>
                      <button type="button" className="btn-texto cola-offline-borrar" disabled={sincronizando} onClick={() => eliminar(it)}>Eliminar</button>
                    </div>
                  )}
                </div>
              );
            })}
            {ajenos > 0 && <div className="cola-offline-otros">Además, {deOtros}</div>}
          </div>
          <div className="cola-offline-acc">
            <button type="button" className="btn-neutro" onClick={sincronizarAhora}
              disabled={sincronizando || !navigator.onLine} aria-busy={sincronizando || undefined}>
              {sincronizando ? <><span className="spinner-btn" aria-hidden="true" />Enviando…</>
                : (navigator.onLine ? 'Enviar ahora' : 'Sin señal')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Se perdió la respuesta de un cambio y la app le está preguntando al servidor si quedó (gasPost, api.js).
// También lo que se está haciendo y ya no se ve donde se tocó (avisosHaciendo, utils.js). Manda «Comprobando».
function AvisoComprobando() {
  const haciendo = React.useSyncExternalStore(avisosHaciendo.suscribir, avisosHaciendo.actual);
  const lenta = useEscalera(!!haciendo) === 'lenta';
  const [n, setN] = useStateApp(0);
  useEffectApp(() => {
    const f = e => setN(x => Math.max(0, x + e.detail));
    window.addEventListener('cu-comprobando', f);
    return () => window.removeEventListener('cu-comprobando', f);
  }, []);
  return <div role="status">{(n > 0 || haciendo) && <div className={'aviso-comprobando' + (n > 0 ? '' : ' haciendo')}><span className="spinner-btn" aria-hidden="true" />
    <span>{n > 0 ? 'No llegó la respuesta. Comprobando si quedó…' : haciendo + (lenta && /…$/.test(haciendo) ? ' Está tardando más de lo normal.' : '')}</span></div>}</div>;
}

// ── Banner offline: detecta pérdida/recuperación de conexión ──
function OfflineBanner() {
  const [offline, setOffline] = useStateApp(!navigator.onLine);
  const [reconn, setReconn]   = useStateApp(false);

  useEffectApp(() => {
    const goOff = () => { setOffline(true); setReconn(false); document.body.classList.add('is-offline'); };
    const goOn  = () => {
      setReconn(true);
      setTimeout(() => { setOffline(false); setReconn(false); document.body.classList.remove('is-offline'); }, 1800);
    };
    window.addEventListener('offline', goOff);
    window.addEventListener('online',  goOn);
    if (!navigator.onLine) document.body.classList.add('is-offline');
    return () => {
      window.removeEventListener('offline', goOff);
      window.removeEventListener('online',  goOn);
    };
  }, []);

  if (!offline && !reconn) return null;

  return (
    <div className={'offline-banner' + (offline || reconn ? ' visible' : '')}>
      <span className="offline-dot" style={reconn ? { background: 'var(--verde)' } : undefined}></span>
      {reconn
        ? 'Conexión restablecida'
        : <>Sin conexión <span className="offline-reconn">— algunas funciones no estarán disponibles</span></>
      }
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
//   APP PRINCIPAL
// ══════════════════════════════════════════════════════════════
// Un enlace de Buscar (#f=…) o del Tablero abre esa pantalla.
function pantallaDelEnlace() {
  const h = window.location.hash || '';
  return /[#&]f=/.test(h) ? 'buscar' : /^#(%7B|\{)/i.test(h) ? 'tablero' : 'home';
}
// Al recargar (a mano, versión nueva, Android que descarta la pestaña) se vuelve a la
// pantalla y al caso donde estaba: guardarSitio() deja uno solo en sessionStorage y
// sitioAlArrancar() lo repone, una sola vez y solo con sesión y sin enlace en la
// dirección. Si el almacenamiento falla, abre como hoy.
var _sitioFallo = false;     // la app se rompió: no se guarda ni se repone en bucle
var _sitioRepuesto = null;   // { visita, entrada }: la ficha abierta al recargar, mientras se busca su fila
// La sesión con que se abrió esta pestaña: si en otra entra alguien más, lo de aquí no se le guarda.
var _sitioSesion = localStorage.getItem('cu_sesion_expira');
function sitioAlArrancar() {
  const k = pantallaDelEnlace();
  let repuesta = null;
  try {
    const texto = sessionStorage.getItem(CLAVE_SITIO);
    sessionStorage.removeItem(CLAVE_SITIO);   // un solo uso
    if (k === 'home' && texto && SESSION_V6.leer()) {
      repuesta = sitioGuardado(texto, localStorage.getItem('cu_sesion_expira'), AppNav.previo);
    }
  } catch (e) { repuesta = null; }
  AppNav.iniciar(k, repuesta);
  if (repuesta && repuesta.visita) _sitioRepuesto = { visita: repuesta.visita, entrada: AppNav.actual() };
}
sitioAlArrancar();
function guardarSitio() {
  try {
    if (_sitioFallo || !SESSION_V6.leer() || localStorage.getItem('cu_sesion_expira') !== _sitioSesion) return;
    const porAbrir = _sitioRepuesto && _sitioRepuesto.entrada === AppNav.actual() ? _sitioRepuesto.visita : '';
    const s = sitioParaGuardar(AppNav.actual(), AppNav.anterior(), window.visitaDetailAbiertaId() || porAbrir, _sitioSesion);
    if (s) sessionStorage.setItem(CLAVE_SITIO, JSON.stringify(s));
  } catch (e) { /* sin almacenamiento: la siguiente carga abre como hoy */ }
}
window.addEventListener('pagehide', guardarSitio);
document.addEventListener('visibilitychange', () => { if (document.hidden) guardarSitio(); });
// index.html pregunta antes de recargar con la versión nueva.
window.cuPuedeRecargar = () => AppNav.actual().k !== 'nueva-visita' && typeof window._cuGuardSalir !== 'function' && AppNav.quieta();

function AppV6() {
  const [usuario, setUsuario] = useStateApp(() => SESSION_V6.leer());
  // Pantalla elegida por navegación. La que se pinta es `pantalla` (más abajo):
  // el inspector no tiene Inicio y su 'home' se lee como Mis visitas.
  const [pantallaBase, setPantalla] = useStateApp(() => AppNav.actual().k);
  const [contextoNueva, setContextoNueva] = useStateApp(null);
  const [winW, setWinW] = useStateApp(window.innerWidth);
  // PIN temporal: cualquier respuesta con debeCambiarPin (api.js emite el
  // evento) lleva a elegir el PIN propio. Cubre a quien cerró la app sin
  // cambiarlo y volvió con la sesión temporal guardada.
  const [debeCambiarPin, setDebeCambiarPin] = useStateApp(false);
  const [cambiandoPin, setCambiandoPin] = useStateApp(false); // «Cambiar mi PIN» del menú de perfil
  const [editandoPestanas, setEditandoPestanas] = useStateApp(false); // «Mis pestañas»
  const [menuPerfil, setMenuPerfil] = useStateApp(false);    // cabecera móvil: iniciales → menú
  const [hojaMas, setHojaMas] = useStateApp(false);          // barra del celular: «Más»
  const [menuMas, setMenuMas] = useStateApp(false);          // «+» → Nueva visita / Pedir cita / Pedir orden
  const [pidiendoCita, setPidiendoCita] = useStateApp('');   // 'cita' | 'orden' | ''
  useCapa(menuPerfil, () => setMenuPerfil(false));
  useCapa(menuMas, () => setMenuMas(false));
  // Admin y supervisor: «Mis visitas» solo si figuran en alguna (punto 9 de la
  // revisión de arquitectura). Arranca oculta; la copia local responde al instante.
  const [conMisVisitas, setConMisVisitas] = useStateApp(false);
  useEffectApp(() => {
    if (!usuario || debeCambiarPin) return;
    const update = () => {
      setUsuario(SESSION_V6.leer());
      setMenuMas(false);
      setPidiendoCita('');
    };
    window.addEventListener('cu-permisos-actualizados', update);
    const stop = watchPermissions();
    return () => {
      if (stop) stop();
      window.removeEventListener('cu-permisos-actualizados', update);
    };
  }, [usuario?.usuario, usuario?.hash, debeCambiarPin]);
  // Quién hace audiencias sale del equipo: que ninguna pantalla se quede con una lista vieja.
  useEffectApp(() => {
    if (usuario) esperarPrimeraCargaVisitas().then(() => listarInspectoresActivos()).catch(() => {});
  }, [usuario?.usuario]);
  useEffectApp(() => {
    const f = () => setDebeCambiarPin(true);
    window.addEventListener('cu-debe-cambiar-pin', f);
    return () => window.removeEventListener('cu-debe-cambiar-pin', f);
  }, []);
  // El servidor ya no acepta esta sesión: se sale como con «Salir». Los borradores sin guardar y la
  // cola se quedan en el equipo a nombre de la persona.
  useEffectApp(() => {
    if (!usuario) return;
    const f = () => {
      cerrarBorradores(usuario.usuario);
      SESSION_V6.borrar();
      setDebeCambiarPin(false);
      setUsuario(null);
      avisarEnLaEntrada('Escribe tu PIN para seguir. Lo que faltaba por enviar sigue en este equipo.', { tono: 'aviso', titulo: 'Tu sesión se cerró' });
    };
    window.addEventListener('cu-sesion-cerrada', f);
    return () => window.removeEventListener('cu-sesion-cerrada', f);
  }, [usuario]);
  const cedidaRef = React.useRef(false); // otra persona tomó el equipo y aquí queda algo escrito
  const hayEscrito = () => !!(window._cuGuardSalir && window._cuGuardSalir.sucia && window._cuGuardSalir.sucia()) || AppNav.escrito();
  // En otra pestaña entró otra persona: esta vuelve a la entrada. La espera deja escribir el
  // borrador; lo que se alcance a guardar queda en la cola a nombre de quien estaba aquí.
  useEffectApp(() => {
    if (!usuario) return;
    let id = 0, avisado = false;
    const mirar = () => {
      if (SESSION_V6.leer()) { cedidaRef.current = false; return; }
      if (id || !(cedidaRef.current || entroOtraPersona())) return;
      // Fuera del formulario de la visita no hay borrador: lo escrito se deja a la vista hasta que se suelte.
      if (hayEscrito()) {
        cedidaRef.current = true;
        if (!avisado) appAlert('Lo que escribiste aquí no se ha guardado. Cópialo, descártalo y vuelve a entrar con tu PIN.', { tono: 'aviso', titulo: 'Otra persona entró en otra pestaña' });
        avisado = true;
        return;
      }
      id = setTimeout(() => {
        id = 0;
        if (SESSION_V6.leer()) return; // volvió la misma persona
        if (hayEscrito()) { mirar(); return; }
        cedidaRef.current = false;
        SESSION_V6.borrar();
        setDebeCambiarPin(false);
        setUsuario(null);
        avisarEnLaEntrada('Para seguir con lo tuyo, escribe tu PIN. Lo que no se había enviado sigue en este equipo.', { tono: 'aviso', titulo: 'Otra persona entró en otra pestaña' });
      }, 900);
    };
    mirar();
    const cada = setInterval(mirar, 5000); // por si el aviso del navegador no llega
    window.addEventListener('storage', mirar);
    window.addEventListener('focus', mirar);
    document.addEventListener('visibilitychange', mirar);
    return () => {
      clearTimeout(id);
      clearInterval(cada);
      window.removeEventListener('storage', mirar);
      window.removeEventListener('focus', mirar);
      document.removeEventListener('visibilitychange', mirar);
    };
  }, [usuario]);
  useEffectApp(() => {
    if (!usuario || !veTodasLasVisitas(usuario)) return;
    let vivo = true;
    const revisar = () => leerVisitas()
      .then(r => { if (vivo) setConMisVisitas(tieneVisitasPropias((r && r.datos) || [], usuario.usuario)); })
      .catch(() => {});
    revisar();
    // Si esa primera lectura falló (sin copia local y sin red), la pantalla que
    // sí logra bajar la BD no dispara la suscripción: se revisa al terminar la
    // primera descarga y con cada «Actualizar».
    esperarPrimeraCargaVisitas().then(revisar, () => {});
    const off = suscribirVisitas(revisar);
    window.addEventListener('cu-visitas-estado', revisar);
    return () => { vivo = false; off(); window.removeEventListener('cu-visitas-estado', revisar); };
  }, [usuario]);
  // Cupos apartados para pedir citas sin señal. Antes los apartaba la pestaña
  // Citaciones al abrirse; el inspector ya no la tiene, así que va al arranque
  // (se repite sin daño: el backend no aparta dos veces).
  useEffectApp(() => {
    if (!usuario || veTodasLasVisitas(usuario) || !puede('pedirCita', usuario) || !navigator.onLine) return;
    apartarCuposAudiencias().catch(() => {});
  }, [usuario]);
  // La ficha abierta al recargar vuelve a abrirse: por ID_VISITA, una sola vez y solo si
  // sigue siendo la entrada actual y no hay otra abierta. Si la fila no aparece, nada.
  const fichaRepuestaRef = React.useRef(false);
  useEffectApp(() => {
    const s = _sitioRepuesto;
    if (!usuario || debeCambiarPin || !s || fichaRepuestaRef.current) return;
    fichaRepuestaRef.current = true;
    leerVisitas().then(r => {
      const f = r && (r.datos || []).concat(r.noCompetencia || []).find(x => String(x.ID_VISITA || '').trim() === s.visita);
      if (f && SESSION_V6.leer() && AppNav.actual() === s.entrada && !window.visitaDetailAbierta()) window.abrirVisitaDetail(f);
    }).catch(() => {}).then(() => { _sitioRepuesto = null; });
  }, [usuario?.usuario, debeCambiarPin]);

  // ── «Atrás» del navegador / gesto atrás de Android ────────────
  // AppNav (crearNavApp, utils.js) lleva el historial: «atrás» cierra primero
  // lo que esté abierto encima y después vuelve a la pantalla anterior, que se
  // repone como quedó. Nada escrito sin guardar se descarta sin preguntar.
  const [entradaId, setEntradaId] = useStateApp(() => AppNav.actual().id);
  const [target, setTarget] = useStateApp(null);
  useEffectApp(() => { if (target) setTarget(null); }, [target]);
  // La que se pinta: con Inicio quitado u oculto, 'home' es otra (la primera de su menú).
  const pantallaRef = React.useRef('home');
  const inicialRef = React.useRef('home');
  const avisoSinPestanaRef = React.useRef(false), avisadoRef = React.useRef(false);
  useEffectApp(() => {
    if (avisoSinPestanaRef.current && !avisadoRef.current) appAlert('Ya no tienes la pestaña Procesos. Sigue abierta porque hay cambios sin guardar: guárdalos antes de salir.', { titulo: 'Procesos' });
    avisadoRef.current = avisoSinPestanaRef.current;
  });
  const saltarGuardRef = React.useRef(false);   // salida ya confirmada por el propio formulario
  const contextoRef = React.useRef(null);
  contextoRef.current = contextoNueva;
  // El guard es de la pantalla montada (formulario, Procesos, Administración).
  async function puedeDejar(destino) {
    if (typeof window._cuGuardSalir === 'function' && !(await window._cuGuardSalir())) return false;
    return AppNav.puedeSalir(destino);
  }
  function dejarFormulario() {
    const e = AppNav.actual();
    if (e.k !== 'nueva-visita') return;
    e.estado.contexto = contextoRef.current;
    setContextoNueva(null);
  }
  async function reponerEntrada(entrada) {
    const { contexto, ficha } = entrada.estado;
    if (entrada.k === 'nueva-visita' && contexto) {
      // La fila al día: con la de antes, guardar daría conflicto.
      const datos = contexto.fila ? await obtenerFilaVigente(contexto.fila, contexto.datos).catch(() => contexto.datos) : contexto.datos;
      if (AppNav.actual() !== entrada) return;
      setContextoNueva(Object.assign({}, contexto, { datos }));
    }
    setTarget(null);
    setEntradaId(entrada.id);
    setPantalla(entrada.k);
    setTimeout(() => reponerDesplazamiento(entrada.estado), 0);
    if (ficha != null) {
      delete entrada.estado.ficha;
      const r = await leerVisitas().catch(() => null);
      const f = r && r.datos.concat(r.noCompetencia || []).find(x => x._idx === ficha);
      if (f && AppNav.actual() === entrada) window.abrirVisitaDetail(f);
    }
  }
  useEffectApp(() => {
    async function onPop(e) {
      // Con el visor de fotos abierto, «atrás» solo cierra la foto (lo hace él).
      if (window._cuVisorFotos) return;
      const entrada = AppNav.pop(e.state);
      if (!entrada) return;
      const confirmada = saltarGuardRef.current;
      saltarGuardRef.current = false;
      if (!confirmada && !(await puedeDejar(entrada.k))) { AppNav.reponer(); return; }
      dejarFormulario();
      AppNav.aceptar(entrada);
      reponerEntrada(entrada);
    }
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // navegar() sustituye a setPantalla en todos los puntos de navegación. `id`:
  // lo que debe abrir la pantalla (un proceso, un cupo) o { cita } / { filtros }.
  async function navegar(destino, id) {
    if (destino === 'home') destino = inicialRef.current;
    if (destino === AppNav.actual().k) return;
    if (!(await puedeDejar(destino))) return;
    dejarFormulario();
    AppNav.ir(destino);
    setTarget(typeof id === 'string' || (id && (id.cita || id.filtros)) ? id : null);
    setEntradaId(AppNav.actual().id);
    setPantalla(destino);
    // Cada pantalla abre arriba: sin esto heredaba el desplazamiento de la
    // anterior y el formulario abría a media altura, sin su cabecera.
    window.scrollTo(0, 0);
    const cont = document.getElementById('content-desktop');
    if (cont) cont.scrollTop = 0;
  }

  useEffectApp(() => {
    const onR = () => setWinW(window.innerWidth);
    window.addEventListener('resize', onR);
    return () => window.removeEventListener('resize', onR);
  }, []);

  // Lo que se pinta queda como la pantalla actual: si no, con Inicio quitado, reducir la ventana o cambiar el
  // orden volvería a calcular la primera y cerraría Procesos a media edición.
  useEffectApp(() => {
    if (!usuario || debeCambiarPin || pantallaRef.current === pantallaBase) return;
    AppNav.actual().k = pantallaRef.current;
    setPantalla(pantallaRef.current);
  });
  // «Ver en Programación» / «Cambiar en Programación» (ficha y gestión de una
  // inspección al lugar): dejan la marca con la fecha y la fila y piden ir a
  // Programación › Visitas, que abre la Semana de esa fecha con el panel
  // «Mover» de la inspección (antes iba a la Agenda; 2026-12-02).
  const navegarRefApp = useRefApp(null);
  navegarRefApp.current = navegar;
  useEffectApp(() => {
    const ir = (e) => {
      try { sessionStorage.setItem('cu_prog_inspeccion', JSON.stringify(e.detail || {})); } catch (err) {}
      AppNav.dejarFicha(window.visitaDetailAbierta(), 'agenda');
      window.cerrarVisitaDetail();
      navegarRefApp.current('agenda');
      // Con Programación ya abierta navegar no hace nada: la hoja toma la marca
      // con este aviso (si no está montada, la lee al montar).
      window.dispatchEvent(new Event('cu-prog-marca'));
    };
    window.addEventListener('cu-ir-agenda-inspeccion', ir);
    return () => window.removeEventListener('cu-ir-agenda-inspeccion', ir);
  }, []);

  // «Ver proceso» desde la ficha de la visita (2026-12-22).
  useEffectApp(() => {
    const ir = (e) => {
      AppNav.dejarFicha(window.visitaDetailAbierta(), 'procesos');
      window.cerrarVisitaDetail();
      navegarRefApp.current('procesos', e.detail && e.detail.id);
    };
    window.addEventListener('cu-ir-proceso', ir);
    return () => window.removeEventListener('cu-ir-proceso', ir);
  }, []);

  // «Continuar la visita» tras pedir la orden (2026-12-22): la del caso, o un oficio nuevo con su número.
  const continuarOrdenRef = React.useRef(null);
  useEffectApp(() => {
    const ir = (e) => { if (continuarOrdenRef.current) continuarOrdenRef.current(e.detail || {}); };
    window.addEventListener('cu-continuar-orden', ir);
    return () => window.removeEventListener('cu-continuar-orden', ir);
  }, []);

  // ── Purga de borradores locales del formulario "Nueva visita" ──
  // Antes existía una clave compartida 'cu_draft_v1_nuevo' bajo la que
  // todas las visitas en blanco escribían el autoguardado. Eso provocaba
  // que datos de la persona que atiende se filtraran a visitas posteriores.
  // Migración: borrar inmediatamente esa clave legacy y limpiar cualquier
  // borrador huérfano con timestamp mayor a 7 días.
  useEffectApp(() => {
    try {
      localStorage.removeItem('cu_draft_v1_nuevo');
      const limite = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const aBorrar = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        // También los guardados a nombre de otra persona (_entraPersona, api.js).
        if (!k || !/^(cu_aparte_v1\|[^|]*\|)?cu_draft_v1_/.test(k)) continue;
        try {
          const obj = JSON.parse(localStorage.getItem(k) || '{}');
          // Uno sin guardar no se tira a la semana: es trabajo que no está en ninguna otra parte.
          const tope = obj && (obj._pendiente || obj._enCola) ? limite - 60 * 24 * 60 * 60 * 1000 : limite;
          if (!obj || typeof obj._ts !== 'number' || obj._ts < tope) aBorrar.push(k);
        } catch(_) { aBorrar.push(k); }
      }
      aBorrar.forEach(k => { try { localStorage.removeItem(k); } catch(_) {} });
      if (aBorrar.length) console.log('[autoguardado] purgados ' + aBorrar.length + ' borradores antiguos');
    } catch(_) { /* localStorage no disponible: silencio */ }
  }, []);

  // Vigilancia de expiración de sesión
  useEffectApp(() => {
    if (!usuario) return;
    const id = setInterval(() => {
      if (!cedidaRef.current && !entroOtraPersona() && !SESSION_V6.leer()) { setUsuario(null); avisarEnLaEntrada('Tu sesión ha expirado.', { tono: 'error', titulo: 'Sesión expirada' }); }
    }, 60000);
    return () => clearInterval(id);
  }, [usuario]);

  // ── Altura real de la barra superior → --header-h ──────────
  // La barra no tiene alto fijo: crece cuando el título o el nombre del
  // inspector envuelven (en 390 px ambos envuelven y mide ~111, no los 49
  // que declaraba la constante). Todo lo que se pega debajo usa esa
  // variable, así que con el valor vencido la cabecera fija de la visita
  // se metía bajo la barra y el botón «Volver» quedaba intocable en móvil.
  useEffectApp(() => {
    if (!usuario) return;
    const barra = document.querySelector('.header');
    if (!barra) return;
    const medir = () => {
      // Desde 900 px la barra no se muestra (marco 2026-10-13: el nombre,
      // PIN y «Salir» viven al pie del menú) y lo pegado debajo debe subir
      // hasta arriba: oculta cuenta 0. Visible y aún sin medir (0) no se toca.
      const oculta = getComputedStyle(barra).display === 'none';
      const alto = oculta ? 0 : Math.round(barra.getBoundingClientRect().height);
      if (oculta || alto > 0) document.documentElement.style.setProperty('--header-h', alto + 'px');
    };
    medir();
    // El alto cambia sin que cambie el viewport (el nombre del inspector
    // llega después del login y reenvuelve), de ahí el observador.
    const ro = new ResizeObserver(medir);
    ro.observe(barra);
    // Al cruzar los 900 px la barra se oculta o reaparece por CSS: el
    // observador debería avisarlo, pero el cambio de ventana es el disparo
    // seguro.
    window.addEventListener('resize', medir);
    return () => { ro.disconnect(); window.removeEventListener('resize', medir); };
  }, [usuario]);

  // ── Precarga automática de capas POT + catastro tras login ──
  // Garantiza disponibilidad offline en la primera salida a campo.
  // No bloquea la UI; corre con delay 3s tras login.
  const [dataPrecache, setDataPrecache] = useStateApp(null); // null | {progreso, total} | 'done'
  useEffectApp(() => {
    if (!usuario) return;
    var cancelado = false;
    // Antes arrancaba a los 3 s del login, en plena descarga de la BD que
    // espera Inicio. Ahora espera a que esa termine.
    _trasPrimeraCarga(2000).then(async function() {
      if (cancelado || !navigator.onLine) return;
      // turf + SDK de Maps: necesarias offline. Se traen siempre (son
      // cache-first en el SW, a partir de la 2ª vez no cuestan red).
      _precargarLibsPesadas();
      var hecho = false;
      try { hecho = localStorage.getItem(DATA_PRECACHE_KEY) === 'done'; } catch (e) {}
      // La marca no basta: el navegador puede desalojar la caché por su cuenta.
      if (hecho && await _catastroEnCache()) return;
      if (cancelado || !_redAguantaPrecargaPesada()) return;
      setDataPrecache({ progreso: 0, total: CAPAS_POT_PRECACHE.length + 1 });
      _precacheDatos(function(p, t) {
        if (!cancelado) setDataPrecache({ progreso: p, total: t });
      }).then(function(ok) {
        if (cancelado) return;
        // Incompleta: no se dice «listo»; se vuelve a intentar en la próxima entrada.
        if (!ok) { setDataPrecache(null); return; }
        setDataPrecache('done');
        setTimeout(function() { if (!cancelado) setDataPrecache(null); }, 4000);
      });
    });
    return function() { cancelado = true; };
  }, [usuario]);

  // ── Precarga automática de mapa offline (una vez tras login) ──
  // Solo corre si: hay usuario + hay conexión + localStorage no tiene 'done'
  // + no hay otro precache corriendo.
  const [mapPrecache, setMapPrecache] = useStateApp(null); // null | {progreso, total} | 'done'
  const precacheCancelRef = useRefApp(false);
  const precacheRunningRef = useRefApp(false); // evita doble ejecución
  const abriendoVisitaRef = useRefApp(false);  // evita doble apertura mientras se confirma la fila
  // La apertura en curso (un objeto por toque): «Cancelar» la suelta y lo que
  // responda después la red ya no navega.
  const aperturaRef = useRefApp(null);
  useEffectApp(() => {
    if (!usuario) return;
    // No repetir si ya se completó antes en este navegador
    try { if (localStorage.getItem(MAP_PRECACHE_KEY) === 'done') return; } catch(e) {}
    // No repetir si ya está en curso
    if (precacheRunningRef.current) return;
    // Espera a que termine la primera descarga de la BD (antes: 5 s fijos
    // tras el login, compitiendo con ella) y a una conexión que aguante
    // ~140 vistas satelitales.
    var cancelado = false;
    _trasPrimeraCarga(8000).then(async function() {
      if (cancelado || !navigator.onLine || !_redAguantaPrecargaPesada()) return;
      // Antes: `if (typeof google === 'undefined') return;` — un abandono
      // silencioso. Con el SDK cargándose bajo demanda esa rama se cumpliría
      // siempre y los tiles offline no se precargarían nunca.
      if (typeof google === 'undefined' || !google.maps) {
        if (typeof cargarMapsJS !== 'function') return;
        await cargarMapsJS();
        // cargarMapsJS resuelve con el <script> cargado; el SDK se inicializa
        // un instante después.
        for (var i = 0; i < 40 && (typeof google === 'undefined' || !google.maps); i++) {
          await new Promise(function(r) { setTimeout(r, 250); });
        }
        if (typeof google === 'undefined' || !google.maps) return;
      }
      if (cancelado) return;
      if (precacheRunningRef.current) return;
      precacheRunningRef.current = true;
      precacheCancelRef.current = false;
      setMapPrecache({ progreso: 0, total: 1 });
      _precacheMapTiles(
        function(prog, tot) { setMapPrecache({ progreso: prog, total: tot }); },
        function(ok) {
          precacheRunningRef.current = false;
          if (ok) {
            setMapPrecache('done');
            setTimeout(function() { setMapPrecache(null); }, 4000);
          } else {
            setMapPrecache(null);
          }
        },
        precacheCancelRef
      );
    });
    return function() { cancelado = true; precacheCancelRef.current = true; };
  }, [usuario]);

  if (!usuario) {
    return <>
      <OfflineBanner />
      <LoginScreen onLogin={u => {
        setUsuario(u);
        _sitioSesion = localStorage.getItem('cu_sesion_expira');
        _sitioRepuesto = null;
        AppNav.iniciar(pantallaDelEnlace());
        setEntradaId(AppNav.actual().id);
        setPantalla(AppNav.actual().k);
      }} />
      <ModalHost />
    </>;
  }

  // Salir desde aquí no usa salir(): esa función lee enFormulario, que se
  // declara después de este return (ReferenceError).
  if (debeCambiarPin) {
    return <>
      <CambiarPinScreen modo="temporal" nombre={usuario.usuario}
        onListo={() => {
          setDebeCambiarPin(false);
          invalidarCache();
          setUsuario(Object.assign({}, usuario, { hash: (SESSION_V6.leer() || usuario).hash }));
        }}
        onCancelar={() => { SESSION_V6.borrar(); setDebeCambiarPin(false); setUsuario(null); }} />
      <ModalHost />
    </>;
  }

  const access = screenAccess(usuario);
  const isDesktop = winW >= 900;
  const veTodas = veTodasLasVisitas(usuario);
  const permissionKey = JSON.stringify([usuario.rol, usuario.permisos]);
  const puedePedirCita = puede('pedirCita', usuario);
  const puedeNuevaVisita = access['nueva-visita'];
  // También cubre el historial y una pestaña cuyo permiso acaba de cambiar.
  const menu = menuPestanas(usuario, conMisVisitas).filter(p => !p.oculta);
  const inicial = pantallaInicial(usuario);
  // Le quitaron la pestaña Procesos a media edición: sigue abierta hasta que guarde o salga. Si perdió el permiso
  // no, porque ya no podría guardar.
  const guard = window._cuGuardSalir;
  const procesosSinPestana = pantallaBase === 'procesos' && pantallaRef.current === 'procesos' && !access.procesos
    && puede('procesosGestionar', usuario) && !!guard && !!guard.sucia && guard.sucia();
  avisoSinPestanaRef.current = procesosSinPestana;
  const pantalla = pantallaBase !== 'home' && (access[pantallaBase] || procesosSinPestana) ? pantallaBase : inicial;
  pantallaRef.current = pantalla;
  inicialRef.current = inicial;

  // El botón "Salir" vive en el header, que también se ve con el formulario
  // abierto: sin el guard, salir desde ahí se llevaba los cambios sin avisar.
  // Es la misma confirmación que ya usa popstate más arriba.
  async function salir() {
    if (!(await puedeDejar())) return;
    registrarLog(usuario.usuario, 'Logout V6');
    cerrarBorradores(usuario.usuario);
    SESSION_V6.borrar();
    // El enlace (p. ej. la búsqueda de una persona) no le queda en la dirección a la siguiente.
    if (window.location.hash) history.replaceState(history.state, '', location.pathname + location.search);
    setUsuario(null);
  }

  function irNueva() {
    setContextoNueva(null);
    navegar('nueva-visita');
  }

  // Salida desde el propio formulario: ya confirmó el usuario, así que se
  // retrocede en el historial en vez de apilar otra entrada (si no, "atrás"
  // reabriría el formulario recién cerrado).
  // «¿Es un seguimiento?» desde un oficio nuevo sin guardar: se descarta el
  // formulario en blanco y se vuelve a montar la pantalla con el modal ya
  // buscando ese caso. Remontar (key nueva) y no reciclar el formulario: el
  // estado local del formulario en blanco (GPS, catastro, orden…) se colaría
  // en la visita de seguimiento.
  function reabrirNuevaConBusqueda(busqueda) {
    setContextoNueva({ busqueda: busqueda, k: Date.now() });
  }

  function salirFormulario() {
    setContextoNueva(null);
    saltarGuardRef.current = true;
    history.back();
  }
  // Las listas pueden venir de la copia local (IndexedDB) mientras la red
  // confirma: obtenerFilaVigente() entrega la fila de BD al día para que el
  // formulario no abra con datos viejos.
  // Mientras tanto la tarjeta tocada dice «Abriendo» y corre la barra de
  // actividad (antes: hasta 12 s sin ninguna respuesta; propuesta de esperas
  // 2026-11-04). A los 3 s AvisoAbriendo dice qué espera y a los 10 s deja
  // cancelar.
  async function irContinuar(fila, datos) {
    if (abriendoVisitaRef.current) return;
    abriendoVisitaRef.current = true;
    const apertura = {};
    aperturaRef.current = apertura;
    marcarAbriendoVisita(fila);
    const terminar = iniciarActividad();
    try {
      const vigente = (typeof obtenerFilaVigente === 'function') ? await obtenerFilaVigente(fila, datos) : datos;
      if (aperturaRef.current !== apertura) return; // la cancelaron
      const decision = accionVisita(vigente, usuario, [], new Date());
      if (!['iniciar', 'continuar'].includes(decision.accion)) {
        window.abrirVisitaDetail(vigente);
        return;
      }
      setContextoNueva({ fila, datos: vigente, sinVerificar: typeof filaSinVerificar === 'function' && filaSinVerificar() });
      navegar('nueva-visita');
    } finally {
      terminar();
      if (aperturaRef.current === apertura) {
        aperturaRef.current = null;
        abriendoVisitaRef.current = false;
        marcarAbriendoVisita(null);
      }
    }
  }
  continuarOrdenRef.current = (det) => {
    if (det.fila) { irContinuar(det.fila._idx, det.fila); return; }
    setContextoNueva({ fila: null, datos: datosOficioConOrden(det.numero), k: Date.now() });
    navegar('nueva-visita');
  };
  function cancelarApertura() {
    AppNav.dejarFicha(null);
    aperturaRef.current = null;
    abriendoVisitaRef.current = false;
    marcarAbriendoVisita(null);
  }

  // "+ Nueva visita" desde la cabecera de un radicado en Buscar: abre el
  // formulario con los datos fijos clonados, sin pasar por el panel de
  // inspectores. La visita nace PENDIENTE y sin visitador; asignarla es la
  // otra acción, la de al lado.
  function irNuevaVisitaRadicado(filaBase, nVisita) {
    if (!filaBase) return;
    setContextoNueva({ fila: null, datos: clonarParaSeguimiento(filaBase, nVisita) });
    navegar('nueva-visita');
  }

  const ICONO_PESTANA = { home: Icon.Home, 'mis-visitas': Icon.Visits, buscar: Icon.Search, agenda: Icon.Agenda,
    audiencias: Icon.Audiencia, procesos: Icon.Folder, 'consulta-norma': Icon.Norma, tablero: Icon.Tablero, admin: Icon.Admin };
  const tabs = menu.map(p => ({ k: p.k, label: p.label, Icono: ICONO_PESTANA[p.k] }));
  const { barra, mas: enMas } = repartirBarra(tabs, access.admin);
  const pestanaActiva = pantalla === 'programacion' ? 'agenda' : pantalla;
  const actualEnMas = enMas.find(p => p.k === pestanaActiva);
  const puedeMisPestanas = !!usuario.pestanas && menuPestanas(usuario, conMisVisitas).length > 1;

  const enFormulario = pantalla === 'nueva-visita';
  const iniciales = titleCaseNombre(usuario.usuario).split(/\s+/).filter(Boolean)
    .slice(0, 2).map(p => p.charAt(0)).join('').toUpperCase() || '?';
  // Un botón para cada cosa (2026-12-28): la cita y el N° de orden de campo se piden aparte. El número lo pide
  // quien diligencia visitas o gestiona procesos.
  const puedePedirOrden = puedeNuevaVisita || puede('procesosGestionar', usuario);
  // El «+» del celular va en la cabecera: flotando tapaba «Iniciar» y «Asignar» al bajar por las listas
  // (2026-12-28). Con varias acciones abre su menú; con una sola, la hace directo.
  const accionesMas = [puedeNuevaVisita, puedePedirCita, puedePedirOrden].filter(Boolean).length;
  function abrirMas() {
    if (accionesMas > 1) setMenuMas(!menuMas);
    else if (puedePedirCita) setPidiendoCita('cita');
    else setPidiendoCita('orden');   // «Nueva visita» nunca va sola: trae el N° de orden
  }
  const etiquetaCita = palabraCita('Pedir cita', usuario);
  const etiquetaMas = accionesMas > 1 ? 'Nueva visita, cita u orden' : puedePedirCita ? etiquetaCita : 'Pedir orden';

  return (
    <div id="app-principal" style={{ display: 'block' }}>
      <OfflineBanner />
      {isDesktop && <OfflineColaBadge usuario={usuario.usuario} />}
      <AvisoComprobando />
      <BarraActividad />
      <AvisoAbriendo onCancelar={cancelarApertura} />
      <div id="app-wrapper">
        {/* ── HEADER (solo <900; en escritorio todo esto vive en la barra
            lateral) ── Un renglón (decisión 6 de la revisión de arquitectura):
            marca, «Actualizar» como icono y las iniciales, que abren el menú
            con nombre, Mis pestañas, PIN y Salir. «Salir» queda a dos toques
            a propósito: al lado de Actualizar se tocaba por error. */}
        <div className="header">
          <div className="header-top cab-movil">
            <img src="logo.jpg" alt="Alcaldía de Bello" className="cab-logo" />
            <b className="cab-titulo">Control Urbano</b>
            {!isDesktop && <OfflineColaBadge usuario={usuario.usuario} cabecera />}
            {!enFormulario && !isDesktop && <ActualizarDatos ancho={false} soloIcono />}
            {!enFormulario && !isDesktop && accionesMas > 0 && (
              <button type="button" className="cab-mas" onClick={abrirMas} title={etiquetaMas} aria-label={etiquetaMas}
                aria-haspopup={accionesMas > 1 ? 'menu' : undefined} aria-expanded={accionesMas > 1 ? menuMas : undefined}>
                <span><Icon.Plus size={22} /></span>
              </button>
            )}
            <button type="button" className="cab-perfil" aria-haspopup="menu" aria-expanded={menuPerfil}
              aria-label={'Menú de ' + titleCaseNombre(usuario.usuario)} title={titleCaseNombre(usuario.usuario)}
              onClick={() => setMenuPerfil(!menuPerfil)}>{iniciales}</button>
          </div>
        </div>
        {menuMas && accionesMas > 1 && !isDesktop && !enFormulario && (<>
          <div className="cab-velo" onClick={() => setMenuMas(false)}></div>
          <div className="cab-menu" role="menu">
            {puedeNuevaVisita && <button type="button" role="menuitem" onClick={() => { setMenuMas(false); irNueva(); }}>
              <Icon.Plus size={18} /> Nueva visita
            </button>}
            {puedePedirCita && <button type="button" role="menuitem" onClick={() => { setMenuMas(false); setPidiendoCita('cita'); }}>
              <Icon.Audiencia size={18} /> {etiquetaCita}
            </button>}
            {puedePedirOrden && <button type="button" role="menuitem" onClick={() => { setMenuMas(false); setPidiendoCita('orden'); }}>
              <Icon.File size={18} /> Pedir orden
            </button>}
          </div>
        </>)}
        {menuPerfil && !isDesktop && (<>
          <div className="cab-velo" onClick={() => setMenuPerfil(false)}></div>
          <div className="cab-menu" role="menu">
            <div className="cab-menu-yo">
              <b>{titleCaseNombre(usuario.usuario)}</b>
              {usuario.cargo && <small>{usuario.cargo}</small>}
              <DescargaSinSenal mapa={mapPrecache} datos={dataPrecache} siempre />
            </div>
            {puedeMisPestanas && (
              <button type="button" role="menuitem" onClick={() => { setMenuPerfil(false); setEditandoPestanas(true); }}>
                <Icon.Visits size={18} /> Mis pestañas
              </button>
            )}
            <button type="button" role="menuitem" onClick={() => { setMenuPerfil(false); setCambiandoPin(true); }}>
              <Icon.Lock size={18} /> Cambiar mi PIN
            </button>
            <button type="button" role="menuitem" onClick={() => { setMenuPerfil(false); salir(); }}>
              Salir
            </button>
          </div>
        </>)}

        {/* ── SIDEBAR DESKTOP ──
            Desde 2026-10-13 es todo el marco en escritorio: la barra superior
            se oculta por CSS ≥900 y su contenido (marca, «Actualizado», usuario,
            PIN y «Salir») vive aquí. Una franja menos y una caja menos.
            Es <nav> (auditoría de diseño, F25): el lector de pantalla salta a
            «Navegación principal». El CSS va por #id y .clase, no por etiqueta. */}
        {isDesktop && (
          <nav id="sidebar-desktop" aria-label="Navegación principal" style={{ display: 'flex' }}>
            <div className="sidebar-marca">
              <img src="logo.jpg" alt="Alcaldía de Bello" />
              <div>
                <b>Control Urbano</b>
                <small>Inspección N°9</small>
              </div>
            </div>
            {/* En escritorio «Nueva visita» va aquí con su nombre: el «+»
                flotante quedaba en la esquina, lejos del contenido. */}
            {!enFormulario && puedeNuevaVisita && (
              <button type="button" className="sidebar-nueva" onClick={irNueva}>
                <Icon.Plus size={18} /> Nueva visita
              </button>
            )}
            {!enFormulario && puedePedirCita && (
              <button type="button" className="sidebar-btn sidebar-pedir" onClick={() => setPidiendoCita('cita')}>
                <Icon.Audiencia size={18} /> {etiquetaCita}
              </button>
            )}
            {!enFormulario && puedePedirOrden && (
              <button type="button" className="sidebar-btn sidebar-pedir" onClick={() => setPidiendoCita('orden')}>
                <Icon.File size={18} /> Pedir orden
              </button>
            )}
            {tabs.map(t => (
              <SidebarBtn key={t.k} pantalla={pantalla} setPantalla={navegar}
                k={t.k} label={t.label} Icono={t.Icono} />
            ))}
            {access.admin && <>
              <div className="sidebar-sep"></div>
              <SidebarBtn pantalla={pantalla} setPantalla={navegar}
                k="admin" label="Administración" Icono={Icon.Admin} />
            </>}
            <div className="sidebar-pie">
              <DescargaSinSenal mapa={mapPrecache} datos={dataPrecache} />
              {!enFormulario && <ActualizarDatos ancho />}
              <div className="sidebar-usuario">
                <b>{titleCaseNombre(usuario.usuario)}</b>
                {usuario.cargo && <small>{usuario.cargo}</small>}
              </div>
              {puedeMisPestanas && <button type="button" className="btn-logout sidebar-pestanas" onClick={() => setEditandoPestanas(true)}>Mis pestañas</button>}
              <div className="sidebar-pie-acc">
                <button type="button" className="btn-logout btn-pin" onClick={() => setCambiandoPin(true)}
                  aria-label="Cambiar mi PIN" title="Cambiar mi PIN">
                  <Icon.Lock size={14} /><span>Cambiar PIN</span>
                </button>
                <button type="button" className="btn-logout" onClick={salir}>Salir</button>
              </div>
            </div>
          </nav>
        )}

        {/* ── CONTENT ──
            <main> (F25): un punto de salto «principal» para el lector de
            pantalla. Los modales van fuera, al nivel de #app-principal. */}
        <main id="content-desktop" key={entradaId}>
          {pantalla === 'home' && <HomeScreen usuario={usuario} onContinuar={irContinuar} onNavegar={navegar} />}
          {pantalla === 'mis-visitas' && <MisVisitasScreen usuario={usuario} onContinuar={irContinuar} />}
          {pantalla === 'buscar' && <BuscarScreen usuario={usuario} target={target}
            onContinuar={esRadicador(usuario.rol) ? null : irContinuar} onNuevaVisita={puedeNuevaVisita ? irNuevaVisitaRadicado : null} />}
          {(pantalla === 'agenda' || pantalla === 'programacion') && access.agenda && <HojaVisitas key={permissionKey} usuario={usuario} onNavegar={navegar} />}
          {pantalla === 'audiencias' && access.audiencias && (access.fullHearings
            ? <AudienciasScreen target={target} key={permissionKey} usuario={usuario} modo="hoja" onNavegar={navegar} />
            : <AudienciasScreen target={target} onNavegar={navegar} key={permissionKey} usuario={usuario} />)}
          {pantalla === 'procesos' && (access.procesos || procesosSinPestana) && <ProcesosScreen usuario={usuario} target={target} desde={(AppNav.anterior() || {}).k} onNavegar={navegar} />}
          {pantalla === 'tablero' && <TableroScreen usuario={usuario} onNavegar={navegar} onContinuar={irContinuar} />}
          {pantalla === 'nueva-visita' && <NuevaVisitaScreen
            usuario={usuario}
            filaInicial={contextoNueva?.fila || null}
            datosIniciales={contextoNueva?.datos || null}
            key={contextoNueva?.k || 'nv'}
            busquedaInicial={contextoNueva?.busqueda || ''}
            sinVerificar={!!contextoNueva?.sinVerificar}
            onReabrirConBusqueda={reabrirNuevaConBusqueda}
            onSalir={salirFormulario} />}
          {pantalla === 'consulta-norma' && <ConsultaNormaScreen />}
          {pantalla === 'admin' && <AdminScreen usuario={usuario} onNavegar={navegar} />}
        </main>

        {/* ── NAV INFERIOR (móvil) ── */}
        {!isDesktop && !enFormulario && barra.length + enMas.length > 1 && (
          <nav className="nav-inferior" aria-label="Navegación principal" style={{ display: 'flex' }}>
            {barra.map(t => (
              <BottomTab key={t.k} activo={t.k === pestanaActiva} onClick={() => navegar(t.k)}
                label={t.label} corto={t.k === 'agenda' ? 'Agenda' : ''} Icono={t.Icono} />
            ))}
            {enMas.length > 0 && <BottomTab activo={!!actualEnMas} onClick={() => setHojaMas(true)}
              label={actualEnMas ? 'Más pestañas, estás en ' + actualEnMas.label : 'Más pestañas'} corto="Más" Icono={Icon.More} hoja />}
          </nav>
        )}

      </div>

      {pidiendoCita && <PedirCitaGlobal key={pidiendoCita} modo={pidiendoCita} usuario={usuario} onCerrar={() => setPidiendoCita('')} />}

      {hojaMas && !isDesktop && !enFormulario && enMas.length > 0 && (
        <HojaAU titulo="Más" onCerrar={() => setHojaMas(false)}>
          <nav className="mas-lista" aria-label="Más pestañas">
            {enMas.map(p => {
              const Icono = ICONO_PESTANA[p.k];
              return (
                <button key={p.k} type="button" aria-current={p.k === pestanaActiva ? 'page' : undefined}
                  onClick={() => { setHojaMas(false); navegar(p.k); }}><Icono size={20} /> {p.label}</button>
              );
            })}
          </nav>
        </HojaAU>
      )}
      {editandoPestanas && <MisPestanas menu={menuPestanas(usuario, conMisVisitas)} onCerrar={() => setEditandoPestanas(false)} />}
      {cambiandoPin && (
        <CambiarPinScreen modo="voluntario" nombre={usuario.usuario}
          onCancelar={() => setCambiandoPin(false)}
          onListo={() => {
            setCambiandoPin(false);
            setUsuario(Object.assign({}, usuario, { hash: (SESSION_V6.leer() || usuario).hash }));
            appAlert('Tu PIN quedó cambiado.', { tono: 'exito', titulo: 'PIN cambiado' });
          }} />
      )}
      <ModalHost />
      <InformeModalHost />
      <VisitaDetailModalHost key={permissionKey} onContinuar={puedeNuevaVisita ? irContinuar : null}
        onNuevaVisita={puedeNuevaVisita ? irNuevaVisitaRadicado : null} />
      {/* La descarga para usar sin señal ya no flota: va con «Actualizar» (DescargaSinSenal). */}
    </div>
  );
}

// ── Botón sidebar desktop (icono + label horizontal) ──────────
// Un solo «Actualizar» para toda la app (E3): fuerza la descarga de BD VISITAS,
// que es una sola compartida por Inicio, Mis visitas, Buscar y Administración;
// las pantallas se re-pintan solas con suscribirVisitas si algo cambió. La hora
// es la de la última confirmación contra la red (ultimaDescargaVisitas), no la
// del último clic: el refresco silencioso del arranque también cuenta.
// `soloIcono`: la cabecera móvil de un renglón solo muestra el ↻; el texto
// aparece únicamente si falló (eso sí tiene que verse).
function ActualizarDatos({ ancho, soloIcono }) {
  const [, setLatido] = useStateApp(0);
  const [girando, setGirando] = useStateApp(false);
  useEffectApp(() => {
    const id = setInterval(() => setLatido(n => n + 1), 20000);
    const off = suscribirVisitas(() => setLatido(n => n + 1));
    const repintar = () => setLatido(n => n + 1);
    window.addEventListener('cu-visitas-estado', repintar);
    return () => { clearInterval(id); off(); window.removeEventListener('cu-visitas-estado', repintar); };
  }, []);
  async function actualizar() {
    if (girando) return;
    setGirando(true);
    const terminar = iniciarActividad();
    try { await leerVisitas({ forzar: true }); } catch (e) { /* el fallo lo registra api.js y se pinta abajo */ }
    terminar();
    setGirando(false);
  }
  const ts = ultimaDescargaVisitas();
  const min = ts ? Math.max(0, Math.floor((Date.now() - ts) / 60000)) : null;
  const hace = min == null ? 'sin actualizar'
    : min < 1 ? 'ahora'
    : min < 60 ? 'hace ' + min + ' min'
    : 'hace ' + Math.floor(min / 60) + ' h';
  // El último intento de actualizar falló: lo que se ve puede estar viejo, y
  // eso se dice en vez de seguir con «Actualizado hace…» como si nada.
  const fallo = falloDescargaVisitas();
  const texto = girando ? 'Actualizando…' : fallo ? (min == null || soloIcono ? 'Sin actualizar' : 'Sin actualizar · ' + hace)
    : (ancho ? 'Actualizado ' : '') + hace;
  const detalle = fallo
    ? 'No se pudo actualizar (' + fallo + '). Datos de ' + hace + ' · tocar para reintentar'
    : 'Actualizado ' + hace + ' · tocar para actualizar';
  return (
    <button type="button" className={'btn-actualizar' + (fallo ? ' btn-actualizar-fallo' : '') + (girando ? ' icono-girando' : '')}
      onClick={actualizar} disabled={girando} aria-busy={girando}
      title={detalle} aria-label={'Actualizar datos. ' + detalle}>
      {(!soloIcono || fallo) && <span>{texto}</span>}<Icon.Refresh size={soloIcono ? 18 : 14} />
    </button>
  );
}

// La pestaña activa se dice con aria-current="page" (auditoría de diseño,
// F25): la clase `activo` solo cambia el color y el lector de pantalla no
// sabía dónde estaba.
function SidebarBtn({ pantalla, setPantalla, k, label, Icono }) {
  const activo = pantalla === k;
  return (
    <button className={'sidebar-btn' + (activo ? ' activo' : '')} aria-current={activo ? 'page' : undefined}
      onClick={() => setPantalla(k)}>
      {Icono && <Icono size={18} />}
      {label}
    </button>
  );
}

// ── Botón nav inferior móvil (icono arriba + label abajo) ─────
function BottomTab({ activo, onClick, label, corto, Icono, hoja }) {
  return (
    <button type="button" onClick={onClick} className={'bottom-tab' + (activo ? ' activo' : '')}
      aria-current={activo && !hoja ? 'page' : undefined} aria-haspopup={hoja ? 'dialog' : undefined}
      aria-label={corto ? label : undefined}>
      {Icono && <Icono size={20} />}
      <span>{corto || label}</span>
    </button>
  );
}

// ── Error Boundary: red de seguridad ante errores no capturados en render ──
// Sin esto, un throw en cualquier componente deja la pantalla en blanco sin
// forma de recuperarse salvo recargar manualmente a ciegas.
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error('[ErrorBoundary]', error, info.componentStack);
    // Una pantalla que se rompe no se repone en bucle: no se guarda dónde estaba y se borra lo guardado.
    _sitioFallo = true;
    try { sessionStorage.removeItem(CLAVE_SITIO); } catch (e) { /* sin almacenamiento */ }
  }
  render() {
    if (this.state.error) {
      return (
        <div className="pantalla activa" style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center', minHeight: '100vh', padding: 24, textAlign: 'center',
        }}>
          <div style={{ fontSize: 'var(--fs-2)', fontWeight: 500, marginBottom: 8 }}>Algo salió mal</div>
          <div style={{ fontSize: 'var(--fs-1)', color: 'var(--texto-suave)', marginBottom: 16, maxWidth: 320 }}>
            La aplicación encontró un error inesperado. Recarga la página; si persiste, avisa al soporte.
          </div>
          <button className="btn btn-primary" onClick={() => window.location.reload()}>Recargar</button>
        </div>
      );
    }
    return this.props.children;
  }
}

// Montar
ReactDOM.createRoot(document.getElementById('root')).render(<ErrorBoundary><AppV6 /></ErrorBoundary>);
