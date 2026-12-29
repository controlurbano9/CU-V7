// ═══════════════════════════════════════════════════════════════
// offline-queue.js — Cola de escrituras pendientes (IndexedDB)
//
// Cuando guardarVisita / subirFotoConDescripcion fallan por red,
// se encolan aquí en lugar de perderse. Al recuperar conexión
// (evento 'online' o flush manual) se reintentan en orden.
//
// API global (window):
//   offlineEnqueue(item)      → Promise<id>
//   offlineReemplazar(item, idsViejos) → Promise<id>
//   offlineListar()           → Promise<Array>
//   offlineEliminar(id)      → Promise<void>
//   offlineReintentar(ids)    → Promise<{exito, fallo}> (los detenidos vuelven a empezar)
//   offlineRenovar(usuario, llave) → Promise<void> (al entrar: sus envíos salen con la sesión nueva)
//   offlineCount()            → Promise<number>
//   offlineFlush()            → Promise<{exito, fallo}>
//   offlineOnChange(fn)       → unsubscribe
//   offlineOnItemSynced(fn)   → unsubscribe (evento por-item al sincronizar)
//
// Estructura de item:
//   {
//     id: <auto>, tipo: 'guardarVisita'|'subirFoto'|'subirOrdenPolicia',
//     body: {...},           // payload completo para gasPost
//     descripcion: '...',    // texto para mostrar en UI
//     created: <timestamp>,
//     intentos: 0,
//     ultimoError: '',       // mensaje del último intento fallido
//     rechazada: ''          // la credencial que el servidor no aceptó: espera a que la persona entre
//   }
// ═══════════════════════════════════════════════════════════════

(function() {
  'use strict';

  const DB_NAME = 'cu_offline_v1';
  const DB_VERSION = 1;
  const STORE = 'queue';
  const MAX_INTENTOS = 5;

  let _dbPromise = null;
  function _abrirDB() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise(function(resolve, reject) {
      if (!('indexedDB' in window)) {
        reject(new Error('IndexedDB no disponible en este navegador'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function() {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
          store.createIndex('created', 'created', { unique: false });
        }
      };
      req.onsuccess = function() { resolve(req.result); };
      req.onerror   = function() { reject(req.error); };
    });
    return _dbPromise;
  }

  function _tx(modo) {
    return _abrirDB().then(function(db) {
      const tx = db.transaction(STORE, modo);
      return tx.objectStore(STORE);
    });
  }

  // ── Listeners para notificar a la UI cuando cambia la cola ──
  const _listeners = new Set();
  function _emitirCambio() {
    _listeners.forEach(function(fn) { try { fn(); } catch (e) {} });
  }

  function offlineOnChange(fn) {
    _listeners.add(fn);
    return function() { _listeners.delete(fn); };
  }

  // ── Listeners para notificar cuando un item individual se sincroniza ──
  const _itemListeners = new Set();
  function _emitirItemSincronizado(item, resultado) {
    _itemListeners.forEach(function(fn) {
      try { fn({ id: item.id, tipo: item.tipo, resultado: resultado, dueno: item.dueno || (item.body && item.body.sesionUsuario) || '' }); } catch (e) {}
    });
  }
  function offlineOnItemSynced(fn) {
    _itemListeners.add(fn);
    return function() { _itemListeners.delete(fn); };
  }

  // ── Operaciones CRUD ──
  function offlineEnqueue(item) {
    return offlineReemplazar(item, []);
  }

  async function offlineReemplazar(item, idsViejos) {
    const store = await _tx('readwrite');
    const tx = store.transaction;
    const registro = Object.assign({
      created: Date.now(),
      intentos: 0,
      ultimoError: '',
    }, item);
    return new Promise(function(resolve, reject) {
      // El alta puede tener éxito y la transacción fallar después por espacio.
      tx.onabort = function() { reject(tx.error || new Error('No se pudo guardar en la cola')); };
      let req;
      function replace(items) {
        try {
          const ids = typeof idsViejos === 'function' ? idsViejos(items) : idsViejos;
          req = store.add(registro);
          ids.forEach(function(id) { store.delete(id); });
        } catch (e) {
          tx.abort();
          reject(e);
        }
      }
      // Si hay que buscar los ids, hacerlo aquí para que dos guardados
      // simultáneos no lean ambos la misma versión anterior.
      if (typeof idsViejos === 'function') {
        const read = store.getAll();
        read.onsuccess = function() { replace(read.result); };
      } else {
        replace();
      }
      tx.oncomplete = function() {
        console.log('[offline-queue] encolado #' + req.result, registro.tipo, '-', registro.descripcion);
        _emitirCambio();
        _registrarBgSync();   // pedir al SW que reintente cuando vuelva la red, aunque la pestaña esté cerrada
        resolve(req.result);
      };
    });
  }

  // Background Sync: cuando la pestaña se cierra, el SW puede seguir
  // reintentando al recuperar conexión. Si el browser no lo soporta,
  // confiamos en el flush periódico mientras la app esté abierta.
  function _registrarBgSync() {
    if (!('serviceWorker' in navigator)) return;
    if (!navigator.serviceWorker.ready) return;
    navigator.serviceWorker.ready.then(function(reg) {
      if (!reg.sync) return;   // BackgroundSync no soportado (Safari, FF)
      reg.sync.register('cu-flush-cola').catch(function(e) {
        console.warn('[offline-queue] no se pudo registrar bg-sync:', e.message);
      });
    }).catch(function() {});
  }

  async function offlineListar() {
    const store = await _tx('readonly');
    return new Promise(function(resolve, reject) {
      const req = store.getAll();
      req.onsuccess = function() {
        const lista = (req.result || []).slice().sort(function(a, b) {
          return a.created - b.created;
        });
        resolve(lista);
      };
      req.onerror = function() { reject(req.error); };
    });
  }

  async function offlineEliminar(id) {
    const store = await _tx('readwrite');
    return new Promise(function(resolve, reject) {
      const req = store.delete(id);
      req.onsuccess = function() { _emitirCambio(); resolve(); };
      req.onerror   = function() { reject(req.error); };
    });
  }

  async function offlineActualizar(item) {
    const store = await _tx('readwrite');
    return new Promise(function(resolve, reject) {
      const tx = store.transaction;
      // Si otro guardado lo reemplazó durante el envío, no recrear el id.
      const req = store.getKey(item.id);
      req.onsuccess = function() {
        if (req.result !== undefined) store.put(item);
      };
      tx.onabort = function() { reject(tx.error); };
      tx.oncomplete = function() {
        if (req.result !== undefined) _emitirCambio();
        resolve();
      };
    });
  }

  // Anota el resultado de un intento sin reescribir el envío: mientras salía, la persona pudo
  // entrar de nuevo (offlineRenovar) y la copia en memoria trae la llave vieja.
  async function _anotar(id, campos) {
    const store = await _tx('readwrite');
    return new Promise(function(resolve, reject) {
      const tx = store.transaction;
      const req = store.getAll();
      req.onsuccess = function() {
        const actual = req.result.find(function(it) { return it.id === id; });
        if (actual) store.put(Object.assign({}, actual, campos));
      };
      tx.onabort = function() { reject(tx.error); };
      tx.oncomplete = function() { _emitirCambio(); resolve(); };
    });
  }

  // La persona entró (o cambió su PIN): lo suyo queda con la llave nueva y se manda. Lo que se
  // había detenido por la sesión vuelve a empezar; lo rechazado por otra cosa se queda como estaba.
  const _DETENIDO_POR_SESION = /^No autorizado: (sesión|actualiza)|^Demasiados intentos fallidos|^Elige tu PIN/;
  async function offlineRenovar(usuario, llave) {
    const persona = function(t) { return String(t || '').trim().toUpperCase(); };
    if (!persona(usuario) || !llave) return;
    if (_flushPromise) await _flushPromise;
    const store = await _tx('readwrite');
    let suyos = 0;
    await new Promise(function(resolve, reject) {
      const tx = store.transaction;
      const req = store.getAll();
      req.onsuccess = function() {
        req.result.forEach(function(it) {
          if (!it.body || persona(it.body.sesionUsuario) !== persona(usuario)) return;
          suyos++;
          const nuevo = Object.assign({}, it, { body: Object.assign({}, it.body, { sesionHash: llave }), rechazada: '' });
          if (_DETENIDO_POR_SESION.test(it.ultimoError || '')) { nuevo.intentos = 0; nuevo.ultimoError = ''; }
          store.put(nuevo);
        });
      };
      tx.onabort = function() { reject(tx.error); };
      tx.oncomplete = resolve;
    });
    if (!suyos) return;
    _emitirCambio();
    _registrarBgSync();
    offlineFlush();
  }

  // Un envío detenido (MAX_INTENTOS) vuelve a la fila y se manda ya.
  async function offlineReintentar(ids) {
    if (_flushPromise) await _flushPromise;
    for (const item of await offlineListar()) {
      if (ids.indexOf(item.id) >= 0) await offlineActualizar(Object.assign({}, item, { intentos: 0 }));
    }
    return offlineFlush();
  }

  async function offlineCount() {
    const store = await _tx('readonly');
    return new Promise(function(resolve, reject) {
      const req = store.count();
      req.onsuccess = function() { resolve(req.result || 0); };
      req.onerror   = function() { reject(req.error); };
    });
  }

  // ── Flush: reintenta cada item en orden ──
  // Si la red vuelve a caer a media, rompe el loop y deja el resto encolado.
  // Errores no-de-red (validación AS) se cuentan como intento; tras MAX_INTENTOS
  // el item queda marcado pero no bloquea el resto.
  let _flushPromise = null;
  function offlineFlush() {
    if (_flushPromise) return _flushPromise;
    if (!navigator.onLine) return Promise.resolve({ exito: 0, fallo: 0, omitido: 'sin conexión' });

    _flushPromise = (async function() {
      let exito = 0, fallo = 0;
      try {
        const items = await offlineListar();
        for (const item of items) {
          if (!navigator.onLine) { console.log('[offline-queue] perdió conexión a media flush'); break; }
          if ((item.intentos || 0) >= MAX_INTENTOS) {
            console.warn('[offline-queue] item #' + item.id + ' excedió MAX_INTENTOS, omitido');
            continue;
          }
          // La sesión abierta si es de la misma persona; si no, la que lleva dentro.
          const llave = typeof credencialDeEnvio === 'function' ? credencialDeEnvio(item.body) : ((item.body && item.body.sesionHash) || '');
          if (!llave && item.body && item.body.sesionUsuario) continue; // de alguien que ya salió
          if (item.rechazada && item.rechazada === llave) continue; // espera a que la persona entre
          try {
            const resultado = await _ejecutarItem(item, llave);
            _emitirItemSincronizado(item, resultado);
            await offlineEliminar(item.id);
            exito++;
            console.log('[offline-queue] sincronizado #' + item.id);
          } catch (e) {
            // Si fue por red, salimos del bucle y reintentamos en el próximo flush
            if (_esErrorDeRed(e)) {
              console.warn('[offline-queue] red caída a media flush, deteniendo');
              break;
            }
            // No aceptaron la sesión: el envío está bien y no gasta intentos.
            if (typeof esRechazoSesion === 'function' && esRechazoSesion(e)) {
              if (!(e.respuesta && e.respuesta.bloqueado)) await _anotar(item.id, { rechazada: llave });
              continue;
            }
            // Error persistente (validación AS): registramos y seguimos con el resto
            const intentos = (item.intentos || 0) + 1, ultimoError = (e && e.message) || String(e);
            await _anotar(item.id, { intentos: intentos, ultimoError: ultimoError });
            fallo++;
            console.warn('[offline-queue] item #' + item.id + ' falló (' + intentos + '/' + MAX_INTENTOS + '):', ultimoError);
          }
        }
      } finally {
        _flushPromise = null;
        // Invalidar caché de visitas para que la próxima lectura traiga lo recién sincronizado.
        if (exito > 0 && typeof invalidarCache === 'function') {
          try { invalidarCache('visitas'); } catch (e) {}
        }
        _emitirCambio();
      }
      return { exito: exito, fallo: fallo };
    })();
    return _flushPromise;
  }

  async function _ejecutarItem(item, llave) {
    // gasPost vive en api.js y ya está en window.
    if (typeof gasPost !== 'function') {
      throw new Error('gasPost no disponible');
    }
    switch (item.tipo) {
      case 'guardarVisita':
      case 'subirFoto':
      case 'subirOrdenPolicia': // PDF de la orden escaneada en campo
      case 'gasPost':           // genérico por si encolamos otras acciones
        return await gasPost(llave ? Object.assign({}, item.body, { sesionHash: llave }) : item.body);
      default:
        throw new Error('Tipo de cola desconocido: ' + item.tipo);
    }
  }

  // ── Helper público: ¿es error de red? ──
  // Lo exportamos para que api.js pueda decidir si encolar o relanzar.
  // Incluye los fallos de la capa de Google (HTTP 404/5xx, página HTML en vez
  // de JSON) y el aviso "sigue en curso" del dedup por requestId: antes
  // contaban como error persistente y, tras 5, dejaban el ítem atascado —
  // con el trabajo de campo en riesgo de "Eliminar atascados" — aunque la
  // escritura ya se hubiera hecho. Reencolar es seguro porque las escrituras
  // de la cola llevan requestId/clientId (ver _llamarWebhook en api.js).
  function _esErrorDeRed(e) {
    if (!navigator.onLine || (e && e.red)) return true;
    const m = (e && e.message) || '';
    return /failed to fetch|networkerror|network error|load failed|aborted|timeout|^HTTP (404|408|429|5\d\d)$|respuesta no v[aá]lida|todav[ií]a se est[aá] procesando/i.test(m);
  }

  // ── Auto-flush ──
  // 1. Al recuperar conexión.
  // 2. Cada 60s mientras la app está abierta y online.
  // 3. ~2s después de cargar la app (por si hay cola previa de una sesión anterior).
  // 4. Cuando el SW notifica que sincronizó la cola en background.
  window.addEventListener('online', function() {
    console.log('[offline-queue] online → flush');
    offlineFlush();
  });
  setInterval(function() {
    if (navigator.onLine) offlineFlush();
  }, 60000);
  window.addEventListener('load', function() {
    setTimeout(function() { if (navigator.onLine) offlineFlush(); }, 2000);
  });

  // El SW avisa a las pestañas abiertas antes de refrescar el indicador.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', function(e) {
      if (e.data && e.data.type === 'OFFLINE_COLA_SYNCED') {
        console.log('[offline-queue] SW notificó sync completado');
        (e.data.items || []).forEach(function(item) {
          _emitirItemSincronizado(item, item.resultado);
        });
        if (typeof invalidarCache === 'function') {
          try { invalidarCache('visitas'); } catch (err) {}
        }
        _emitirCambio();
      }
    });
  }

  // ── Export ──
  Object.assign(window, {
    offlineEnqueue: offlineEnqueue,
    offlineReemplazar: offlineReemplazar,
    offlineListar: offlineListar,
    offlineActualizar: offlineActualizar,
    offlineRenovar: offlineRenovar,
    offlineEliminar: offlineEliminar,
    offlineReintentar: offlineReintentar,
    offlineCount: offlineCount,
    offlineFlush: offlineFlush,
    offlineOnChange: offlineOnChange,
    offlineOnItemSynced: offlineOnItemSynced,
    _offlineEsErrorDeRed: _esErrorDeRed,
  });
})();
