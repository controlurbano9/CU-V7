// ═══════════════════════════════════════════════════════════════
// v6/sw.js — Service Worker: cache de assets estáticos
// Estrategia: copia del equipo + refresco por detrás para la app, Cache-first para CDN.
// No cachea datos dinámicos (webhook AS).
// ═══════════════════════════════════════════════════════════════

// v95: purga las respuestas de servicios de Maps que el patrón anterior había
// dejado cacheadas (Authenticate, gen_204, GetMapImage firmada).
const CACHE_NAME = 'cu-v6-cache-v514';

// Cachés de datos con nombre fijo: NO se borran al bumpar CACHE_NAME. Hasta
// v119 todo vivía en CACHE_NAME y cada despliegue (casi diario) tiraba
// catastro.json (37 MB), las capas POT y los tiles del mapa, mientras las
// marcas de precarga de app.jsx seguían en 'done': el modo offline quedaba
// roto sin aviso y el catastro se volvía a bajar al primer uso.
const DATA_CACHE  = 'cu-datos-v1';
const TILES_CACHE = 'cu-tiles-v1';
// React, turf, jsPDF y la letra llevan su versión en la dirección: no hay que
// bajarlos otra vez con cada publicación. El SDK de Maps no: Google lo cambia.
const CDN_CACHE   = 'cu-cdn-v1';
const CDN_FIJOS = ['unpkg.com/', 'cdnjs.cloudflare.com/', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const CACHES_VIGENTES = [CACHE_NAME, DATA_CACHE, TILES_CACHE, CDN_CACHE];

// El SWR revalidaba en CADA petición: cada consulta de catastro volvía a bajar
// 37 MB por detrás, compitiendo con el webhook. Ahora como mucho una vez al día.
const SWR_REVALIDAR_MS = 24 * 60 * 60 * 1000;
function _conMarcaDeTiempo(response) {
  const h = new Headers(response.headers);
  h.set('x-cu-guardado', String(Date.now()));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: h });
}

// URL del webhook unificado de Apps Script — única fuente: env.js
// (auditoría 2026-07, hallazgo Arch#6/MP1: antes vivía copiada 3 veces).
// env.js está en .gitignore y NUNCA existe en GitHub Pages (producción) —
// importScripts sin try/catch lanza en el 404 y revienta la evaluación
// COMPLETA del Service Worker (el navegador se queda con el SW anterior,
// sirviendo assets viejos desde caché para siempre). Mismo fallback que
// ya existe en api.js.
try { importScripts('./env.js'); } catch (e) { /* env.js no existe: usar fallback */ }
const WEBHOOK_URL = (typeof CU_WEBHOOK_URL !== 'undefined')
  ? CU_WEBHOOK_URL
  : 'https://script.google.com/macros/s/AKfycbzKgiwc4AWAvNMMYWwU2Q0ir1V6R9GVbjQo7w2W4AowU9--0_IdJc6dSH8enBil54jr3w/exec';

// IndexedDB compartida con offline-queue.js — mismo nombre/version/store.
const IDB_NAME = 'cu_offline_v1';
const IDB_VERSION = 1;
const IDB_STORE = 'queue';
const MAX_INTENTOS = 5;

// Assets locales que se pre-cachean en install
const PRECACHE_URLS = [
  './',
  './index.html',
  './logo.jpg',
  './logo-login.png',
  // Mapa de comunas de la Agenda (11 KB): sin él no se dibuja sin señal.
  './comunas-mapa.json',
  // Barrios del POT (Buscar, E5a): barrio oficial por punto o por nombre.
  './barrios-mapa.json',
  // Lo que index.html pide con ?v= se agrega en install (_archivosDe).
];

// CDN que se cachean al primer uso (cache-first)
const CDN_PATTERNS = [
  'unpkg.com/react@',
  'unpkg.com/react-dom@',
  // '@babel/standalone' eliminado: bundle.min.js viene pre-transpilado
  'cdnjs.cloudflare.com/ajax/libs/Turf.js',
  // jsPDF — arma el PDF de la orden de policía escaneada. Sin esto en caché,
  // el escaneo en campo sin señal no puede generar el documento.
  'cdnjs.cloudflare.com/ajax/libs/jspdf',
  'unpkg.com/leaflet@',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'tile.openstreetmap.org',
  // Los tiles de Google NO van aquí: se sirven desde /maps/vt con una URL
  // irrepetible entre sesiones. Tienen su propia rama (ver TILE_PREFIX).
  'maps.gstatic.com',
  // Google Maps JS SDK — sin esto el mapa no carga offline
  'maps.googleapis.com/maps/api/js',
  'maps.googleapis.com/maps-api-v3',
];

// Patrones stale-while-revalidate: sirven caché instantáneo y refrescan
// en segundo plano. Para datos que pueden cambiar pero deben estar
// disponibles offline (capas POT, catastro).
const SWR_PATTERNS = [
  'raw.githubusercontent.com/controlurbano9/pot-bello',  // GeoJSONs POT
  '/catastro.json',                                       // Catastro 2026 (37 MB)
];

// Patrones que NUNCA se cachean (datos dinámicos del webhook)
const NO_CACHE_PATTERNS = [
  'script.google.com',
  'script.googleusercontent.com',
  // Servicios internos de la API de Maps. Cuelgan de /maps/api/js/ y por eso
  // caían en el cache-first de CDN_PATTERNS ('maps.googleapis.com/maps/api/js'),
  // que está pensado para el bootstrap y los módulos versionados. No son
  // assets: Authenticate valida la clave, QuotaService reporta uso y
  // GetMapImage viene firmada con un token que caduca. Servir una respuesta
  // vieja de Authenticate rompe el mapa cuando el token rota.
  '/maps/api/js/AuthenticationService',
  '/maps/api/js/QuotaService',
  '/maps/api/js/StaticMapService',
  '/maps/api/js/ViewportInfoService',
  '/maps/api/mapsjs/gen_204',
];

// ── Tiles de Google Maps ────────────────────────────────────────
// Hasta v103 se filtraban por `khms0-3` / `mt0-3`: hosts que la API JS ya no
// usa. Hoy pide `maps.googleapis.com/maps/vt?pb=...`, que no casaba con
// ningún patrón y caía en la rama network-first de assets locales — o sea
// NUNCA se cacheó un tile: sin red el mapa satelital quedaba gris (síntoma
// reportado al abrir una visita iniciada en campo) y `_precacheMapTiles()`
// de app.jsx no precargaba nada.
//
// La URL no sirve como clave: el `pb=` lleva los IDs de experimento del
// release de Maps, que rotan entre sesiones. Se normaliza a zoom/x/y/capa,
// que es lo único que identifica al tile.
const TILE_PREFIX = 'https://maps.googleapis.com/__cu_tile/';

function claveTile(url) {
  if (url.indexOf('maps.googleapis.com/maps/vt') === -1) return null;
  const pb = url.split('pb=')[1];
  if (!pb) return null;
  const xyz = /!1m4!1i(\d+)!2i(\d+)!3i(\d+)!4i(\d+)/.exec(pb);
  if (!xyz) return null;
  const capa = /!2m1!1e(\d+)/.exec(pb);
  return TILE_PREFIX + (capa ? capa[1] : '0') + '/' +
    xyz[1] + '/' + xyz[2] + '/' + xyz[3] + '/' + xyz[4];
}

function isCDN(url) {
  return CDN_PATTERNS.some(p => url.includes(p));
}

function isSWR(url) {
  return SWR_PATTERNS.some(p => url.includes(p));
}

function isNoCache(url) {
  return NO_CACHE_PATTERNS.some(p => url.includes(p));
}

// ═══════════════════════════════════════════════════════════════
// Background Sync: reintenta la cola offline incluso con pestaña cerrada.
// El navegador dispara el evento 'sync' cuando recupera conexión.
// ═══════════════════════════════════════════════════════════════

function _idbAbrir() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      // No crear store aquí — offline-queue.js lo crea desde la pestaña.
      // Si el SW corre antes que el cliente, el sync simplemente no encontrará items.
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

async function _idbListar() {
  let db;
  try { db = await _idbAbrir(); }
  catch (e) { return []; }
  if (!db.objectStoreNames.contains(IDB_STORE)) return [];
  return new Promise((resolve) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).getAll();
    req.onsuccess = () => {
      const lista = (req.result || []).slice().sort((a, b) => a.created - b.created);
      resolve(lista);
    };
    req.onerror = () => resolve([]);
  });
}

async function _idbEliminar(id) {
  const db = await _idbAbrir();
  if (!db.objectStoreNames.contains(IDB_STORE)) return;
  return new Promise((resolve) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const req = tx.objectStore(IDB_STORE).delete(id);
    req.onsuccess = () => resolve();
    req.onerror   = () => resolve();
  });
}

// Solo los campos del intento: mientras salía, la persona pudo entrar y renovar la llave del envío.
async function _idbAnotar(id, campos) {
  const db = await _idbAbrir();
  if (!db.objectStoreNames.contains(IDB_STORE)) return;
  return new Promise((resolve) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    // Un guardado más reciente pudo reemplazar este id durante el envío.
    const req = store.getAll();
    req.onsuccess = () => {
      const actual = req.result.find(it => it.id === id);
      // Si ya se renovó, el rechazo era de la llave anterior: no se anota ni se guarda.
      if (!actual || (campos.rechazada && campos.rechazada !== actual.body.sesionHash)) return;
      store.put(Object.assign({}, actual, campos));
    };
    tx.oncomplete = tx.onabort = () => resolve();
  });
}

// gasPost mínimo replicado para el SW (sin acceso a api.js).
async function _swGasPost(body) {
  const r = await fetch(WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  let d;
  try { d = await r.json(); }
  catch (e) { throw new Error('Respuesta no válida del servidor'); } // página HTML de error de Google
  if (!d.ok) {
    const err = new Error(d.error || 'Apps Script error');
    // Mismo criterio que esRechazoSesion de api.js.
    err.sesion = !!(d.sesionVencida || d.bloqueado || d.debeCambiarPin) || /^No autorizado: sesión/.test(err.message);
    err.bloqueado = !!d.bloqueado;
    throw err;
  }
  return d;
}

// Mismo criterio que _esErrorDeRed de offline-queue.js: los fallos de la capa
// de Google no son errores persistentes y no deben sumar intentos.
function _esErrorDeRedSW(e) {
  const m = (e && e.message) || '';
  return /failed to fetch|networkerror|network error|load failed|aborted|timeout|^HTTP (404|408|429|5\d\d)$|respuesta no v[aá]lida|todav[ií]a se est[aá] procesando/i.test(m);
}

// Procesa la cola completa, devuelve true si todo se sincronizó.
async function _swFlushCola() {
  const items = await _idbListar();
  if (!items.length) return true;
  console.log('[sw-sync] procesando', items.length, 'items en cola');
  const enviados = [];
  let errorRed;
  for (const item of items) {
    if ((item.intentos || 0) >= MAX_INTENTOS) continue;
    const llave = (item.body && item.body.sesionHash) || '';
    if (!llave && item.body && item.body.sesionUsuario) continue; // de alguien que ya salió
    if (item.rechazada && item.rechazada === llave) continue; // espera a que la persona entre
    try {
      const resultado = await _swGasPost(item.body);
      await _idbEliminar(item.id);
      enviados.push({ id: item.id, tipo: item.tipo, resultado, dueno: (item.body && item.body.sesionUsuario) || '' });
      console.log('[sw-sync] sincronizado #' + item.id);
    } catch (e) {
      if (_esErrorDeRedSW(e)) {
        // Avisar primero de los que sí salieron y luego pedir el reintento.
        errorRed = e;
        break;
      }
      // No aceptaron la sesión: el envío está bien y no gasta intentos.
      if (e.sesion) {
        if (e.bloqueado) errorRed = e; // pasa solo en minutos: se pide otro intento al terminar
        else await _idbAnotar(item.id, { rechazada: llave });
        continue;
      }
      // Error persistente: contar intento pero no bloquear el resto.
      await _idbAnotar(item.id, { intentos: (item.intentos || 0) + 1, ultimoError: (e && e.message) || String(e) });
    }
  }
  // Notificar a cualquier cliente abierto (para que refresque badge / lista de visitas).
  const clientes = await self.clients.matchAll({ includeUncontrolled: true });
  clientes.forEach(c => c.postMessage({ type: 'OFFLINE_COLA_SYNCED', items: enviados }));
  if (errorRed) throw errorRed;
  return true;
}

self.addEventListener('sync', event => {
  if (event.tag === 'cu-flush-cola') {
    console.log('[sw-sync] evento sync recibido');
    event.waitUntil(_swFlushCola());
  }
});

// ── Mensajes del cliente: SKIP_WAITING para activar SW nuevo sin esperar ──
// index.html hace reg.waiting.postMessage({type:'SKIP_WAITING'}); este
// listener lo recibe y promueve el SW pendiente a active de inmediato.
// Sin esto, los bumps de CACHE_NAME y ?v= no se reflejan en la pestaña
// hasta que el usuario cierre todas las ventanas.
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Archivos propios que pide la página («bundle.min.js?v=455»). env.js no: no existe en producción.
function _archivosDe(html) {
  return Array.from(html.matchAll(/(?:src|href)="([^":]+\?v=\d+)"/g), m => './' + m[1])
    .filter(u => u.indexOf('/env.js') < 0);
}

// Copia del equipo al instante + refresco por detrás. Antes era la red primero:
// con mala señal la app esperaba cada archivo aunque ya lo tuviera.
async function _propio(event) {
  const req = event.request;
  const nav = req.mode === 'navigate';
  // El informe lleva los datos de la visita en la dirección: una sola copia, sin ellos.
  const clave = nav ? req.url.split(/[?#]/)[0] : req.url;
  const cache = await caches.open(CACHE_NAME);
  const copia = await cache.match(clave);
  const red = fetch(nav ? clave : req, { cache: 'no-cache' }).then(async r => {
    // Sin env.js (producción) responde 404 en cada arranque: se guarda vacío.
    if (r.status === 404 && /\/env\.js(\?|$)/.test(req.url)) r = new Response('', { headers: { 'Content-Type': 'text/javascript' } });
    if (r.ok && !r.redirected) await cache.put(clave, r.clone()).catch(() => {});
    return r;
  });
  if (copia) { event.waitUntil(red.catch(() => {})); return copia; }
  return red;
}

// ── Install: pre-cachear assets esenciales ──
self.addEventListener('install', event => {
  event.waitUntil(
    // cache:'reload': la copia del navegador (10 min en Pages) puede ser la anterior.
    caches.open(CACHE_NAME)
      .then(async cache => {
        const traer = urls => cache.addAll(urls.map(u => new Request(u, { cache: 'reload' })));
        await traer(PRECACHE_URLS);
        // La versión completa antes de tomar el control: abre al instante y sin señal.
        await traer(_archivosDe(await (await cache.match('./index.html')).text()));
      })
      .then(() => self.skipWaiting())
  );
});

// ── Activate: limpiar caches viejos ──
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys
        .filter(k => CACHES_VIGENTES.indexOf(k) === -1)
        .map(k => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

// ── Fetch: estrategia según tipo de recurso ──
self.addEventListener('fetch', event => {
  const url = event.request.url;

  // No interceptar requests dinámicos (webhook, POSTs)
  if (event.request.method !== 'GET' || isNoCache(url)) return;

  // Tiles de Maps: cache-first contra la clave normalizada.
  // El <img> del SDK los pide en no-cors, y una respuesta opaca no se puede
  // cachear (`response.ok` es false). /maps/vt sí responde con CORS, así que
  // se re-pide en modo cors sólo cuando hay que ir a la red.
  // ponytail: la caché de tiles crece sin tope y ya no se purga con los bumps
  // de CACHE_NAME (acotada por la grilla de Bello). Si crece de más, hace
  // falta LRU por fecha de uso.
  const claveT = claveTile(url);
  if (claveT) {
    event.respondWith(
      caches.open(TILES_CACHE).then(cache =>
        cache.match(claveT).then(cached => {
          if (cached) return cached;
          return fetch(new Request(url, { mode: 'cors', credentials: 'omit' }))
            .then(response => {
              if (response.ok) cache.put(claveT, response.clone());
              return response;
            })
            .catch(() => fetch(event.request));
        })
      )
    );
    return;
  }

  // SWR: sirve caché si existe + refresca en background.
  // Para GeoJSONs POT y catastro.json: imprescindible que estén disponibles
  // offline, pero también deben actualizarse cuando llegan cambios.
  if (isSWR(url)) {
    event.respondWith(
      caches.open(DATA_CACHE).then(cache =>
        cache.match(event.request).then(cached => {
          const edad = cached ? Date.now() - Number(cached.headers.get('x-cu-guardado') || 0) : Infinity;
          if (cached && edad < SWR_REVALIDAR_MS) return cached;
          const red = fetch(event.request).then(response => {
            const guardado = response.ok
              ? cache.put(event.request, _conMarcaDeTiempo(response.clone())).catch(() => {})
              : Promise.resolve();
            return { response, guardado };
          });
          // waitUntil: sin él el navegador puede matar el SW antes de terminar
          // de guardar un archivo de 37 MB.
          if (cached) {
            event.waitUntil(red.then(x => x.guardado).catch(() => {}));
            return cached;
          }
          return red.then(x => { event.waitUntil(x.guardado); return x.response; })
            .catch(() => cached);  // sin red ni copia: error de red, igual que antes
        })
      )
    );
    return;
  }

  // CDN: cache-first (rara vez cambian, tienen hash en URL)
  if (isCDN(url)) {
    event.respondWith(
      caches.match(event.request).then(cached => {
        if (cached) return cached;
        return fetch(event.request).then(response => {
          if (response.ok) {
            const clone = response.clone();
            const donde = CDN_FIJOS.some(p => url.includes(p)) ? CDN_CACHE : CACHE_NAME;
            caches.open(donde).then(c => c.put(event.request, clone));
          }
          return response;
        });
      })
    );
    return;
  }

  // La app: copia del equipo primero. En localhost no, para ver lo recién editado.
  if (url.indexOf(self.location.origin + '/') === 0 && self.location.hostname !== 'localhost') {
    event.respondWith(_propio(event));
    return;
  }

  // Lo demás: network-first con fallback a cache
  event.respondWith(
    fetch(event.request)
      .then(response => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(c => c.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
