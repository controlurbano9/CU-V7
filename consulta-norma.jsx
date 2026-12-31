// ═══════════════════════════════════════════════════════════════
// v6/consulta-norma.jsx — Consulta norma POT con Google Maps Satellite
//
// Geocoding: Google Maps Geocoder (browser-side)
// Mapa: Google Maps (satellite)
// GPS: Geolocation API para capturar coordenadas
// POT: turf.js + GeoJSONs en GitHub (controlurbano9/pot-bello)
// ═══════════════════════════════════════════════════════════════
const { useState: useStateCN, useEffect: useEffectCN, useRef: useRefCN } = React;

// Reutiliza componentes catastrales definidos en nueva-visita.jsx.
// En el bundle final están en el mismo scope; en modo individual de dev,
// quedan expuestos vía window.X y son accesibles por nombre. No reasignamos
// aquí porque esbuild marca colisión al detectar la declaración previa.

const BELLO_BBOX = { latMin: 6.18, latMax: 6.55, lonMin: -75.75, lonMax: -75.40 };
const BELLO_CENTRO = { lat: 6.337, lng: -75.557 };
// Ejemplos tocables del estado vacío: la Alcaldía, por dirección y por punto.
const CN_EJEMPLOS = [
  { tipo: 'Dirección', valor: 'CR 50 # 51-00' },
  { tipo: 'Coordenadas', valor: '6.335529, -75.558507' },
];

function dentroDeBello(lat, lon) {
  return lat >= BELLO_BBOX.latMin && lat <= BELLO_BBOX.latMax &&
         lon >= BELLO_BBOX.lonMin && lon <= BELLO_BBOX.lonMax;
}

function geocodeConGoogle(direccion) {
  return new Promise(function(resolve, reject) {
    if (typeof google === 'undefined' || !google.maps || !google.maps.Geocoder) {
      reject(new Error('Google Maps no cargó'));
      return;
    }
    var geocoder = new google.maps.Geocoder();
    var variantes = [
      direccion + ', Bello, Antioquia, Colombia',
      normalizarDireccionGoogle(direccion) + ', Bello, Antioquia, Colombia',
      direccion + ', Bello, Colombia',
    ];
    var intentar = function(idx) {
      if (idx >= variantes.length) {
        reject(new Error('No se encontró la dirección'));
        return;
      }
      geocoder.geocode({ address: variantes[idx] }, function(results, status) {
        if (status === 'OK' && results && results.length > 0) {
          var loc = results[0].geometry.location;
          var lat = loc.lat(), lon = loc.lng();
          if (dentroDeBello(lat, lon)) {
            resolve({ lat: lat, lon: lon, formatted: results[0].formatted_address });
            return;
          }
        }
        intentar(idx + 1);
      });
    };
    intentar(0);
  });
}

// Intenta parsear un texto como coordenadas. Soporta:
//   Grados decimales (DD): 6.337, -75.557
//   DMS: 6d20m13.2sN 75d33m25.2sW
//   DMM: 6d20.220mN 75d33.420mW
//   Google Maps URL: @6.337,-75.557,17z
// Retorna {lat,lon} o null si no es coordenada.
function _parsearCoordenadas(texto) {
  var txt = texto.trim();
  if (!txt) return null;

  // 0. Formatos que ya entiende utils.js, incluido el DMS sin «°» que trae la BD
  //    («6 21'3,858"N 75 33'28,272"W»), que los patrones de abajo no leen.
  var pc = puntoDesdeTextoCoord(txt);
  if (pc) return pc;

  // 1. Extraer de URL de Google Maps (...@lat,lon,zoom...)
  var urlMatch = txt.match(/@(-?\d+\.?\d*),(-?\d+\.?\d*)/);
  if (urlMatch) {
    var la = parseFloat(urlMatch[1]), lo = parseFloat(urlMatch[2]);
    if (!isNaN(la) && !isNaN(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180) return { lat: la, lon: lo };
  }

  // 2. DMS: grados minutos segundos con cardinal N/S/E/W/O
  var dmsRe = new RegExp('(\\d+)[\\u00b0\\u00ba]\\s*(\\d+)[\\u0027\\u2018\\u2019\\u2032]\\s*([\\d.]+)[\\u0022\\u201c\\u201d\\u2033]?\\s*([NSns])\\s*[,;]?\\s*(\\d+)[\\u00b0\\u00ba]\\s*(\\d+)[\\u0027\\u2018\\u2019\\u2032]\\s*([\\d.]+)[\\u0022\\u201c\\u201d\\u2033]?\\s*([EWOewo])');
  var dmsM = txt.match(dmsRe);
  if (dmsM) {
    var lat = parseInt(dmsM[1]) + parseInt(dmsM[2]) / 60 + parseFloat(dmsM[3]) / 3600;
    if (dmsM[4].toUpperCase() === 'S') lat = -lat;
    var lon = parseInt(dmsM[5]) + parseInt(dmsM[6]) / 60 + parseFloat(dmsM[7]) / 3600;
    if (dmsM[8].toUpperCase() === 'W' || dmsM[8].toUpperCase() === 'O') lon = -lon;
    return { lat: lat, lon: lon };
  }

  // 3. DMM: grados minutos decimales con cardinal
  var dmmRe = new RegExp('(\\d+)[\\u00b0\\u00ba]\\s*([\\d.]+)[\\u0027\\u2018\\u2019\\u2032]\\s*([NSns])\\s*[,;]?\\s*(\\d+)[\\u00b0\\u00ba]\\s*([\\d.]+)[\\u0027\\u2018\\u2019\\u2032]\\s*([EWOewo])');
  var dmmM = txt.match(dmmRe);
  if (dmmM) {
    var lat = parseInt(dmmM[1]) + parseFloat(dmmM[2]) / 60;
    if (dmmM[3].toUpperCase() === 'S') lat = -lat;
    var lon = parseInt(dmmM[4]) + parseFloat(dmmM[5]) / 60;
    if (dmmM[6].toUpperCase() === 'W' || dmmM[6].toUpperCase() === 'O') lon = -lon;
    return { lat: lat, lon: lon };
  }

  // 4. Grados decimales: "6.337, -75.557" o "6.337 -75.557"
  //    También acepta con N/S/E/W/O: "6.337N 75.557W"
  var ddCardinal = txt.match(/([\d.]+)\s*([NSns])\s*[,;\s]+\s*([\d.]+)\s*([EWOewo])/);
  if (ddCardinal) {
    var lat = parseFloat(ddCardinal[1]);
    if (ddCardinal[2].toUpperCase() === 'S') lat = -lat;
    var lon = parseFloat(ddCardinal[3]);
    if (ddCardinal[4].toUpperCase() === 'W' || ddCardinal[4].toUpperCase() === 'O') lon = -lon;
    if (!isNaN(lat) && !isNaN(lon)) return { lat: lat, lon: lon };
  }

  // 5. DD simple: dos números separados por coma/espacio
  var partes = txt.split(/[,;\s]+/).filter(Boolean);
  if (partes.length >= 2) {
    var a = parseFloat(partes[0]), b = parseFloat(partes[1]);
    if (!isNaN(a) && !isNaN(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180) {
      return { lat: a, lon: b };
    }
  }

  return null;
}

// Comuna como la pinta «Norma POT»: la del Comunas.geojson y, si falta, la
// derivada del barrio. En rural no hay comuna (las 12 del POT son urbanas).
function _comunaLabelCN(resultado) {
  if (!resultado) return '—';
  if (resultado.ambito === 'Rural') return 'No aplica (rural)';
  var comuna = resultado.comuna ||
    ((typeof window._lookupComunaPorBarrio === 'function')
      ? window._lookupComunaPorBarrio(resultado.barrioSugerido) : '');
  return comuna ? (comuna === 'Vereda' ? 'Vereda' : 'Comuna ' + comuna) : valorCapaPOT(resultado, 'comuna', '', '—');
}

// Espera dentro de una tarjeta de Norma: qué se consulta y, si se alarga, por qué.
function EsperaCN({ que }) {
  const escalon = useEscalera(true);
  return (
    <div role="status" className="cn-espera">
      <span className="spinner-btn" aria-hidden="true" />
      <span>{que}{escalon === 'lenta' ? ' Está tardando más de lo normal; la primera vez se descargan los mapas.' : ''}</span>
    </div>
  );
}

// ── Hoja impresa (2026-11-09, decisión del usuario) ──────────────
// La pantalla no se imprime: «Imprimir» arma esta hoja carta con lo ya
// consultado y la monta en un portal directo bajo <body>; con
// `body.cn-imprimiendo` el CSS de impresión esconde todo lo demás.
// Maqueta aprobada: propuesta-impresion-norma.html (no versionada).
// Marco del mapa: 104 × 96 mm → 640 × 590 px lógicos (scale=2 en la URL).
const CN_MAPA_ANCHO = 640, CN_MAPA_ALTO = 590;

function _claveMapsCN() {
  var m = String(window.CU_MAPS_JS_URL || '').match(/[?&]key=([^&]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}

// Precarga la imagen fija para que el diálogo de impresión no la encuentre a
// medio bajar. Sin red o con error, la hoja sale sin mapa (y lo dice).
function _precargarImagenCN(src, ms) {
  return new Promise(function (resolve) {
    var img = new Image(), listo = false;
    var fin = function (ok) { if (!listo) { listo = true; resolve(ok); } };
    img.onload = function () { fin(true); };
    img.onerror = function () { fin(false); };
    setTimeout(function () { fin(false); }, ms || 10000);
    img.src = src;
  });
}

function _HojaImpresionNorma({ d }) {
  return ReactDOM.createPortal(
    <article className="cn-hoja-print" aria-hidden="true">
      <header className="cnp-cab">
        <img className="cnp-escudo" src="logo.jpg" alt="" />
        <div className="cnp-ent">
          <b>Alcaldía de Bello</b>
          <span>Inspección de Control Urbano N°9</span>
          <div className="cnp-titulo">Consulta de norma POT</div>
        </div>
        <div className="cnp-meta">
          <b>{d.fecha}</b>
          {d.usuario && <span>Consultó: {d.usuario}</span>}
          {d.buscado && <span>Búsqueda: {d.buscado}</span>}
        </div>
      </header>

      <section className="cnp-ubic">
        <div>
          <div className="cnp-dir">{d.direccion}</div>
          {d.sub && <div className="cnp-dir-sub">{d.sub}</div>}
        </div>
        <div className="cnp-coord">Coordenadas<b>{d.coord}</b></div>
      </section>

      {d.aviso && (
        <div className={'cnp-aviso' + (d.aviso.nivel === 'info' ? ' info' : '')}>
          <span className="cnp-aviso-ic">{d.aviso.nivel === 'info' ? 'i' : '!'}</span>
          <span><b>{d.aviso.titulo}.</b> {d.aviso.detalle}</span>
        </div>
      )}

      <div className="cnp-cond">
        <span className="cnp-rot">Condiciona</span>
        {d.condiciona.length
          ? d.condiciona.map((c, i) => <React.Fragment key={c}>{i > 0 && ' · '}<b>{c}</b></React.Fragment>)
          : 'Nada de lo consultado restringe el predio'}
      </div>

      <section className="cnp-medio">
        <div>
          <div className="cnp-mapa">
            {d.mapa
              ? <>
                  <img src={d.mapa.src} alt="" />
                  <span className="cnp-norte" aria-hidden="true">
                    <svg viewBox="-12 -12 24 24"><circle r="11" /><path d="M0 -8 L4 3 L0 1 L-4 3 Z" /><text y="9.5">N</text></svg>
                  </span>
                  <span className="cnp-escala">
                    <i style={{ width: (d.mapa.escala.fraccion * 100) + '%' }}></i>
                    <span>{d.mapa.escala.metros} m</span>
                  </span>
                </>
              : <div className="cnp-sin-mapa">El mapa no se pudo cargar (sin conexión).<br />Coordenadas: {d.coord}</div>}
          </div>
          {d.mapa && (
            <div className="cnp-leyenda">
              {d.mapa.conContorno && <span><i className="cnp-lz-predio"></i>Predio (catastro)</span>}
              <span><i className="cnp-lz-pin"></i>Punto consultado</span>
              <span>Imagen © Google</span>
            </div>
          )}
        </div>

        <div>
          <div className="cnp-sec-t">Catastro <em>{d.ficha ? d.fichasTexto : 'Sin ficha'}</em></div>
          {d.ficha ? (
            <dl className="cnp-kv">
              <dt>Ficha</dt><dd>{d.ficha.ficha || '—'}</dd>
              <dt>Uso</dt><dd>{d.ficha.destinacion || '—'}</dd>
              <dt>Dirección</dt><dd>{d.ficha.direccion || '—'}</dd>
              <dt>{d.ficha.esRazonSocial ? 'Razón social' : 'Titular'}</dt><dd>{d.ficha.propietario || '—'}</dd>
              <dt>NPN</dt><dd className="cnp-num">{d.ficha.catastral || '—'}</dd>
              <dt>Matrícula</dt><dd>{d.ficha.matricula || '—'}</dd>
              <dt>Avalúo</dt><dd>{typeof formatearCOP === 'function' ? formatearCOP(d.ficha.avaluo) : (d.ficha.avaluo || '—')}</dd>
            </dl>
          ) : (
            <div className="cnp-mas">El punto no cae dentro de ningún predio del catastro 2026.</div>
          )}
          {d.nMas > 0 && (
            <div className="cnp-mas">
              {d.nMas === 1 ? 'Otra ficha en el mismo predio.' : d.nMas + ' fichas más en el mismo predio.'} Se imprime
              {d.delMunicipio ? ' la del Municipio, titular del predio.'
                : d.coincide ? ' la que coincide con la búsqueda.'
                : d.delTerreno ? ' la del terreno.' : ' la primera.'}
            </div>
          )}
        </div>
      </section>

      <section>
        <div className="cnp-sec-t">Norma POT <em>Las filas con barra condicionan el predio</em></div>
        <dl className="cnp-norma">
          {d.filas.map(f => (
            <div key={f.etiqueta} className={'cnp-nr' + (f.condiciona ? ' cond' : '') + (f.ancho ? ' ancho' : '')}>
              <dt>{f.etiqueta}</dt><dd>{f.valor}</dd>
            </div>
          ))}
        </dl>
      </section>

      <footer className="cnp-pie">
        <div><b>Consulta informativa.</b> Se generó con las capas del POT y la base catastral cargadas en el sistema.</div>
        <div className="der">Página 1 de 1</div>
        <div>Fuentes: capas POT de Bello · catastro municipal 2026 · imagen de Google.</div>
        <div className="der">Control Urbano · Inspección N°9</div>
      </footer>
    </article>,
    document.body
  );
}

function ConsultaNormaScreen() {
  const [consulta, setConsulta] = useSitio('cn_Consulta', '');
  const [punto, setPunto] = useSitio('cn_Punto', null);
  const [resultado, setResultado] = useSitio('cn_Resultado', null);
  const [busyGeo, setBusyGeo] = useStateCN(false);
  const [busyGPS, setBusyGPS] = useStateCN(false);
  const [busyPOT, setBusyPOT] = useStateCN(false);
  const [busyCat, setBusyCat] = useStateCN(false);
  const [catastro, setCatastro] = useSitio('cn_Catastro', null);  // array de fichas o null
  const [catastroOpen, setCatastroOpen] = useSitio('cn_CatastroOpen', true);
  const [error, setError] = useStateCN('');
  // Aviso neutro (no error): la placa no está en catastro y el pin se puso en el vecino.
  const [aviso, setAviso] = useSitio('cn_Aviso', '');
  // Búsqueda por ficha, matrícula o código catastral (buscarCatastroPorDato).
  // `candidatos`: el dato está en varios predios y el usuario elige cuál.
  // `hallado`: { etiqueta, tcod, catastrales } del predio que se está viendo,
  // para destacar la ficha que calzó sobre el resto de las del predio.
  const [candidatos, setCandidatos] = useSitio('cn_Candidatos', null);
  const [hallado, setHallado] = useSitio('cn_Hallado', null);
  const resultadosRef = useRefCN(null);
  // Hoja impresa: datos armados al tocar «Imprimir»; null = no se imprime.
  const [hojaImp, setHojaImp] = useStateCN(null);
  const [preparandoImp, setPreparandoImp] = useStateCN(false);

  const mapDivRef = useRefCN(null);
  const mapRef = useRefCN(null);
  const markerRef = useRefCN(null);
  // null = esperando el script `async` de Maps · true = listo · false = se rindió.
  // Antes este efecto corría con deps [] y, si Maps aún no había cargado,
  // dejaba el error fijo "Google Maps no cargó. Recarga la página." sin volver
  // a intentarlo nunca. `_cuandoGoogleMapsListo` vive en nueva-visita.jsx
  // (build.js concatena los .jsx en un solo scope, en ese orden).
  const [gmListoCN, setGmListoCN] = useStateCN(
    (typeof google !== 'undefined' && google.maps) ? true : null
  );
  useEffectCN(() => {
    if (gmListoCN !== null) return;
    return _cuandoGoogleMapsListo(setGmListoCN);
  }, [gmListoCN]);
  useEffectCN(() => {
    if (gmListoCN === false) setError('Google Maps no cargó. Revisa la conexión y recarga la página.');
  }, [gmListoCN]);

  // Montar Google Maps (satellite)
  useEffectCN(() => {
    if (gmListoCN !== true) return;
    if (mapRef.current || !mapDivRef.current) return;

    var map = new google.maps.Map(mapDivRef.current, {
      center: BELLO_CENTRO,
      zoom: 13,
      mapTypeId: 'hybrid',
      mapTypeControl: true,
      mapTypeControlOptions: {
        style: google.maps.MapTypeControlStyle.HORIZONTAL_BAR,
        position: google.maps.ControlPosition.TOP_RIGHT,
        mapTypeIds: ['hybrid', 'roadmap'],
      },
      streetViewControl: false,
      fullscreenControl: false,
      zoomControl: true,
      gestureHandling: 'greedy',
      // Íconos de negocios no tocables: el click traería la coordenada del
      // negocio, no la del toque.
      clickableIcons: false,
    });

    map.addListener('click', function(e) {
      var lat = e.latLng.lat(), lon = e.latLng.lng();
      if (!dentroDeBello(lat, lon)) {
        setError('El punto está fuera del municipio de Bello.');
        return;
      }
      colocarPin(lat, lon, true);
    });

    mapRef.current = map;
    // Al volver a la pantalla, el pin de la consulta que quedó.
    if (punto) { colocarPin(punto.lat, punto.lon, !resultado); setAviso(aviso); }
    return () => {
      google.maps.event.clearInstanceListeners(map);
      if (markerRef.current) google.maps.event.clearInstanceListeners(markerRef.current);
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [gmListoCN]);

  // Contorno catastral del predio bajo el pin (helper en nueva-visita.jsx).
  const predioCNRef = useRefCN([]);
  useEffectCN(() => {
    if (gmListoCN !== true || !mapRef.current) return;
    return _resaltarPredioCatastral(mapRef.current, predioCNRef,
      punto ? punto.lat : null, punto ? punto.lon : null);
  }, [punto, gmListoCN]);

  // Afectaciones POT alrededor del pin (helper en nueva-visita.jsx).
  const potCNRef = useRefCN(null);
  const [leyendaPOT, setLeyendaPOT] = useStateCN([]);
  useEffectCN(() => {
    if (gmListoCN !== true || !mapRef.current) return;
    return _pintarAfectacionesPOT(mapRef.current, potCNRef,
      punto ? punto.lat : null, punto ? punto.lon : null, setLeyendaPOT);
  }, [punto, gmListoCN]);

  function colocarPin(lat, lon, consultar) {
    setError(''); setAviso('');
    setPunto({ lat, lon });
    var map = mapRef.current;
    if (!map) return;
    if (markerRef.current) {
      markerRef.current.setPosition({ lat, lng: lon });
    } else {
      var m = new google.maps.Marker({
        position: { lat, lng: lon },
        map: map,
        draggable: true,
      });
      m.addListener('dragend', function() {
        var pos = m.getPosition();
        var lt = pos.lat(), ln = pos.lng();
        if (!dentroDeBello(lt, ln)) {
          setError('Punto fuera de Bello.');
          m.setPosition(BELLO_CENTRO);
          setPunto({ lat: BELLO_CENTRO.lat, lon: BELLO_CENTRO.lng });
          return;
        }
        setPunto({ lat: lt, lon: ln });
        setAviso('');
        consultarNorma(lt, ln);
      });
      markerRef.current = m;
    }
    map.setCenter({ lat, lng: lon });
    if (map.getZoom() < 17) map.setZoom(17);
    if (consultar) consultarNorma(lat, lon);
  }

  // Capturar coordenadas GPS — directo, sin paso de confirmación.
  // Para la pestaña Norma (consulta rápida) preferimos getCurrentPosition:
  // un solo intento, sin refinamiento progresivo. El usuario toca el botón
  // → llega la lectura → se consulta la norma de inmediato.
  // En el formulario de Nueva Visita sí usamos watchPosition refinado.
  const [gpsAccCN, setGpsAccCN] = useStateCN(null);
  // getCurrentPosition no se puede cancelar; este ref se mantiene para
  // limpiar en el desmontaje (consistencia con el flujo watchPosition del
  // formulario) — no hay botón de cancelar en esta pantalla.
  const geoWatchCNRef = useRefCN(null);
  const consultaSeqRef = useRefCN(0);
  const [falloPOT, setFalloPOT] = useStateCN(false);
  const [falloCat, setFalloCat] = useStateCN(false);
  function _detenerGeoCN() {
    if (geoWatchCNRef.current != null) {
      try { navigator.geolocation.clearWatch(geoWatchCNRef.current); } catch (e) {}
      geoWatchCNRef.current = null;
    }
  }
  useEffectCN(function() { return _detenerGeoCN; }, []);

  function capturarGPS() {
    if (!navigator.geolocation) {
      setError('Tu dispositivo no soporta geolocalización.');
      return;
    }
    if (busyGPS) return;   // doble-click defensivo
    setBusyGPS(true); setError(''); setGpsAccCN(null);
    navigator.geolocation.getCurrentPosition(
      function(pos) {
        setBusyGPS(false);
        var lat = pos.coords.latitude;
        var lon = pos.coords.longitude;
        var acc = pos.coords.accuracy;
        setGpsAccCN(Math.round(acc));
        if (!dentroDeBello(lat, lon)) {
          setError('Tu ubicación está fuera de Bello.');
          return;
        }
        colocarPin(lat, lon, true);   // consulta norma inmediatamente
      },
      function(err) {
        setBusyGPS(false);
        var msg = err.code === 1 ? 'Permiso de ubicación denegado. Habilítalo en los ajustes del navegador.' :
                  err.code === 2 ? 'GPS no disponible. Verifica que la ubicación esté encendida y estás al aire libre.' :
                  err.code === 3 ? 'Tiempo de espera agotado. Intenta en un lugar con mejor señal.' :
                  'No se pudo obtener la ubicación: ' + (err.message || '');
        setError(msg);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  // Búsqueda unificada: detecta automáticamente si es coordenada o dirección
  // `texto` llega de los ejemplos del estado vacío; desde el botón llega el evento.
  async function buscar(texto) {
    setError(''); setAviso(''); setResultado(null);
    setCandidatos(null); setHallado(null);
    var txt = (typeof texto === 'string' ? texto : consulta).trim();
    if (!txt) { setError('Ingresa una dirección, coordenadas o un dato catastral.'); return; }

    // Dato catastral antes que coordenadas: un código escrito con espacios
    // (`05 088 01 …`) se leería como latitud y longitud.
    var claveCat = claveBusquedaCatastral(txt);
    if (claveCat) { await buscarPorDatoCatastral(claveCat, txt); return; }

    // Intentar parsear como coordenadas
    var coords = _parsearCoordenadas(txt);
    if (coords) {
      if (!dentroDeBello(coords.lat, coords.lon)) {
        setError('Las coordenadas están fuera del municipio de Bello.');
        return;
      }
      colocarPin(coords.lat, coords.lon, true);
      return;
    }

    // No son coordenadas → geocodificar como dirección
    setBusyGeo(true);
    // Catastro primero: si la dirección está tal cual, el pin va dentro de su
    // predio (exacto y sin red). Si la placa no existe pero hay vecinas en la
    // misma cuadra, el pin va al vecino del mismo costado: el geocoder de
    // Google interpola sobre la vía y se iba decenas de metros (DG 58 45-16
    // caía en 45-84, a 63 m). Solo sin nada en catastro se usa el geocoder.
    if (typeof buscarCatastroPorDireccion === 'function') {
      try {
        var pc = await buscarCatastroPorDireccion(txt);
        var t0 = null;
        if (pc && pc.exacta && pc.terrenos.length) t0 = pc.terrenos[0];
        else if (pc && pc.terrenos.length) t0 = terrenoVecinoPreferido(claveDireccionCatastro(txt), pc.terrenos);
        var q0 = t0 && puntoInteriorAnillo(t0.anillo);
        if (q0) {
          colocarPin(q0[0], q0[1], true);
          if (!pc.exacta) {
            setAviso('La placa no está en catastro. El pin quedó en el predio vecino ' +
              t0.direccion + '; si no es el de la visita, toca el mapa sobre el correcto.');
          }
          setBusyGeo(false);
          return;
        }
      } catch (eCat) { /* sin catastro.json: se sigue con el geocoder */ }
    }
    try {
      var res = await geocodeConGoogle(txt);
      colocarPin(res.lat, res.lon, true);
    } catch (e1) {
      try {
        var variantes = [
          normalizarDireccionGoogle(txt) + ', Bello, Antioquia, Colombia',
          txt + ', Bello, Antioquia, Colombia',
          txt + ', Bello',
        ];
        var encontrado = null;
        for (var q of variantes) {
          var r = await geocodeDireccion(q);
          var c = r.data || r;
          if (c && c.lat && c.lng && dentroDeBello(c.lat, c.lng)) {
            encontrado = { lat: c.lat, lon: c.lng };
            break;
          }
        }
        if (encontrado) {
          colocarPin(encontrado.lat, encontrado.lon, true);
        } else {
          setError('No se encontró dentro de Bello. Verifica la dirección (ej: CL 50 32-10) o pega coordenadas (ej: 6.337, -75.557).');
        }
      } catch (e2) {
        // e2 (fallback del webhook) es más específico que e1 (el geocoder del
        // navegador, siempre "No se encontró la dirección"): mostrar e2 primero.
        setError('Error buscando: ' + (e2.message || e1.message));
      }
    }
    setBusyGeo(false);
  }

  // Ficha, matrícula o código catastral → predio. Con un solo predio va
  // directo; con varios (matrícula repetida, o un número que es ficha de uno
  // y matrícula de otro) se listan para elegir.
  async function buscarPorDatoCatastral(clave, txt) {
    setBusyGeo(true);
    try {
      var res = await buscarCatastroPorDato(clave);
      var que = clave.tipo === 'matricula' ? 'matrícula'
        : clave.tipo === 'numero' ? 'ficha o matrícula' : 'código catastral';
      if (!res.predios.length) {
        // Sin resultado no queda a la vista el predio de la consulta anterior:
        // se leería como si fuera el del dato que se acaba de teclear.
        quitarPin(); setCatastro(null);
        setError(clave.tipo === 'codigo'
          ? 'Ese código catastral no está en el catastro 2026. Revisa los dígitos: son 30 (o los 21 del terreno).'
          : 'No hay ningún predio con ' + que + ' ' + txt + ' en el catastro 2026.');
      } else if (res.predios.length === 1) {
        irAPredio(res.predios[0], res.unidadNoHallada
          ? 'Esa unidad no está en catastro, pero el terreno sí: se muestran todas sus fichas.'
          : '');
      } else {
        setCandidatos({ titulo: res.predios.length + ' predios con ' + que + ' ' + txt, predios: res.predios });
      }
    } catch (e) {
      setError('No se pudo consultar el catastro. Revisa la conexión e intenta de nuevo.');
    }
    setBusyGeo(false);
  }

  // En una columna (móvil) la ficha y la norma quedan debajo del mapa: al
  // elegir un candidato no se veía cambiar nada. Si ya están a la vista
  // (dos columnas), no se mueve la pantalla.
  function mostrarResultados() {
    setTimeout(function () {
      var el = resultadosRef.current;
      if (el && el.getBoundingClientRect().top > window.innerHeight * 0.6) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 0);
  }

  function quitarPin() {
    setPunto(null);
    if (markerRef.current) { markerRef.current.setMap(null); markerRef.current = null; }
  }

  function irAPredio(p, avisoExtra) {
    var numero = function (campo) {
      var f = p.fichas.filter(function (r) { return p.halladas.indexOf(r.catastral) >= 0; })[0];
      return f ? ' ' + f[campo] : '';
    };
    setHallado({
      tcod: p.tcod,
      catastrales: p.halladas,
      etiqueta: p.por === 'ficha' ? 'Ficha' + numero('ficha')
        : p.por === 'matricula' ? 'Matrícula' + numero('matricula') : 'Código catastral',
    });
    setCatastroOpen(true);
    var q = p.anillo && puntoInteriorAnillo(p.anillo);
    if (q) {
      colocarPin(q[0], q[1], false);
      consultarNorma(q[0], q[1], p);
      if (avisoExtra) setAviso(avisoExtra);
      return;
    }
    // Terreno sin contorno en catastro.json: hay ficha, pero no dónde poner
    // el pin ni con qué punto cruzar el POT.
    setError(''); setResultado(null);
    quitarPin();
    setCatastro(p.fichas);
    setAviso('Este predio está en catastro pero sin contorno en el mapa: se muestra su ficha. ' +
      'Para la norma POT, toca el mapa sobre el predio.');
  }

  // `predio` (búsqueda por dato catastral): sus fichas ya se conocen, no se
  // vuelven a buscar por el punto. Sin él —mapa, GPS, dirección— la consulta
  // deja de ser la de ese dato y se olvidan el destacado y los candidatos.
  async function consultarNorma(lat, lon, predio) {
    // Solo vale la última consulta: al tocar dos predios seguidos, la respuesta
    // del primero no puede pintarse sobre el segundo.
    var seq = ++consultaSeqRef.current;
    var vigente = () => seq === consultaSeqRef.current;
    setFalloPOT(false); setFalloCat(false); setCatastro(null);
    _consultarPOTCN(lat, lon, vigente);
    if (predio) { setCatastro(predio.fichas); setBusyCat(false); return; }
    setHallado(null); setCandidatos(null);
    _consultarCatastroCN(lat, lon, vigente);
  }
  function _consultarPOTCN(lat, lon, vigente) {
    setBusyPOT(true); setResultado(null); setFalloPOT(false);
    consultarPOT(lat, lon)
      .then(r => { if (vigente()) setResultado(r); })
      .catch(e => { console.warn('POT:', e); if (vigente()) setFalloPOT(true); })
      .finally(() => { if (vigente()) setBusyPOT(false); });
  }
  // Un fallo no es «sin predio»: antes se mostraba lo mismo en los dos casos.
  function _consultarCatastroCN(lat, lon, vigente) {
    setBusyCat(true); setFalloCat(false);
    buscarCatastroGPS(lat, lon)
      .then(r => { if (vigente()) setCatastro(r); })
      .catch(e => { console.warn('Catastro:', e); if (vigente()) setFalloCat(true); })
      .finally(() => { if (vigente()) setBusyCat(false); });
  }
  function reintentarCN(cual) {
    if (!punto) return;
    var seq = consultaSeqRef.current;
    var vigente = () => seq === consultaSeqRef.current;
    if (cual === 'pot') _consultarPOTCN(punto.lat, punto.lon, vigente);
    else _consultarCatastroCN(punto.lat, punto.lon, vigente);
  }

  function limpiar() {
    consultaSeqRef.current++;
    setBusyPOT(false); setBusyCat(false); setFalloPOT(false); setFalloCat(false);
    setConsulta(''); setError(''); setAviso('');
    setPunto(null); setResultado(null); setCatastro(null);
    setCandidatos(null); setHallado(null);
    if (markerRef.current) {
      markerRef.current.setMap(null);
      markerRef.current = null;
    }
    if (mapRef.current) {
      mapRef.current.setCenter(BELLO_CENTRO);
      mapRef.current.setZoom(13);
    }
  }

  // «Imprimir»: arma la hoja con lo que ya está en pantalla, precarga el mapa
  // fijo y abre el diálogo del navegador. Una carga de Static Maps por hoja.
  async function imprimir() {
    if (!punto || !resultado || preparandoImp) return;
    setPreparandoImp(true);
    try {
      var anillos = [];
      try {
        if (typeof poligonosCatastroGPS === 'function') {
          anillos = (await poligonosCatastroGPS(punto.lat, punto.lon)).map(t => t.anillo);
        }
      } catch (e) { /* sin catastro.json: la hoja sale con el pin solo */ }
      var mapa = null;
      var clave = _claveMapsCN();
      if (clave) {
        var m = urlMapaEstatico({ lat: punto.lat, lon: punto.lon, anillos: anillos,
          ancho: CN_MAPA_ANCHO, alto: CN_MAPA_ALTO, clave: clave });
        if (await _precargarImagenCN(m.url, 10000)) {
          mapa = { src: m.url, escala: m.escala, conContorno: anillos.length > 0 };
        }
      }
      // Ficha a imprimir: si el terreno es del Municipio, la suya (titular
      // real, no un poseedor); si no, la que coincidió con la búsqueda o la
      // del terreno. Una mejora o unidad del Municipio no hace público el predio.
      var fichas = catastro || [];
      var catsHallado = (hallado && hallado.catastrales) || [];
      var elegida = fichaImpresionNorma(fichas, catsHallado);
      var ficha = elegida.ficha;
      var avisoMuni = avisoMunicipalPredio(situacionMunicipalPredio(fichas), catsHallado);
      var filas = filasNormaImpresion(resultado, _comunaLabelCN(resultado));
      var s = (typeof SESSION !== 'undefined') ? SESSION.leer() : null;
      // Sin dirección en la ficha («S.N»), la escrita en la búsqueda; nunca una
      // ficha, matrícula o código, que no son direcciones.
      var direccion = direccionCatastroValida(ficha && ficha.direccion) ||
        (consulta && !_parsearCoordenadas(consulta) && !claveBusquedaCatastral(consulta) ? consulta.trim() : '') ||
        'Punto GPS';
      setHojaImp({
        fecha: new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota',
          day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
          .replace(',', ' ·'),
        usuario: s && s.usuario ? titleCaseNombre(s.usuario) : '',
        buscado: (consulta || '').trim(),
        direccion: direccion,
        sub: [resultado.barrioSugerido ? titleCaseNombre(resultado.barrioSugerido) : '',
          _comunaLabelCN(resultado) !== '—' ? _comunaLabelCN(resultado) : '',
          resultado.clasificacion || ''].filter(Boolean).join(' · '),
        coord: punto.lat.toFixed(6) + ', ' + punto.lon.toFixed(6),
        aviso: avisoMuni,
        condiciona: condicionaNorma(filas, avisoMuni && avisoMuni.nivel === 'publico' ? avisoMuni.corto : ''),
        mapa: mapa,
        ficha: ficha,
        fichasTexto: fichas.length > 1 ? '1 de ' + fichas.length + ' fichas' : '1 ficha',
        nMas: Math.max(0, fichas.length - 1),
        coincide: elegida.coincide,
        delMunicipio: elegida.municipal,
        // Lote con mejoras (o PH): se imprime la ficha del terreno, no «la primera».
        delTerreno: !elegida.municipal && !elegida.coincide && !!ficha &&
          '03478'.indexOf(condicionPropiedadNPN(ficha.catastral) || '-') >= 0,
        filas: filas,
      });
    } finally {
      setPreparandoImp(false);
    }
  }

  // Con la hoja montada: esconder el resto e imprimir; al cerrar el diálogo,
  // desmontarla. Dos cuadros de espera para que el portal ya esté pintado.
  useEffectCN(() => {
    if (!hojaImp) return;
    document.body.classList.add('cn-imprimiendo');
    var fin = function () { setHojaImp(null); };
    window.addEventListener('afterprint', fin);
    var id2 = 0;
    var id = requestAnimationFrame(function () {
      id2 = requestAnimationFrame(function () { window.print(); });
    });
    return function () {
      cancelAnimationFrame(id); cancelAnimationFrame(id2);
      window.removeEventListener('afterprint', fin);
      document.body.classList.remove('cn-imprimiendo');
    };
  }, [hojaImp]);

  return (
    <div className="pantalla activa pad-bottom cn-pantalla">
      {/* Dos columnas ≥1440 (ver .cn-pantalla en styles.css): búsqueda y
          mapa a la izquierda, resultados (alerta municipal, catastro y
          norma POT) a la derecha. Solo JSX movido, la lógica no cambia. */}
      <h1 className="page-title" style={{ marginBottom: 6 }}>Consultar norma POT</h1>
      <div style={{ fontSize: 'var(--fs-1)', color: 'var(--texto-suave)', marginBottom: 14 }}>
        Busca por dirección, coordenadas, ficha, matrícula o código catastral; captura tu ubicación GPS o toca el mapa.
      </div>

      <div className="cn-col">

      {/* Campo unificado: dirección, coordenadas o dato catastral */}
      <div className="card" style={{ marginBottom: 12 }}>
        <label htmlFor="cn-direccion-coordenadas" style={{ display: 'block', fontSize: 'var(--fs-1)', color: 'var(--texto-suave)', marginBottom: 4 }}>
          Dirección, coordenadas o dato catastral
        </label>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            id="cn-direccion-coordenadas"
            value={consulta}
            onChange={e => setConsulta(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') buscar(); }}
            placeholder="CL 50 32-10, ficha o matrícula"
            aria-describedby="cn-busqueda-ayuda"
            style={{
              flex: 1, padding: '10px 12px', borderRadius: 'var(--r-card)',
              border: '1px solid var(--borde)', background: 'var(--superficie)',
              fontFamily: 'inherit', fontSize: 'var(--fs-2)',
            }}
          />
          <button onClick={buscar} disabled={busyGeo} aria-busy={busyGeo || undefined} className="btn-principal"
            style={{ padding: '0 18px', fontSize: 'var(--fs-1)', width: 'auto' }}>
            {busyGeo ? 'Buscando…' : 'Buscar'}
          </button>
        </div>
        <div id="cn-busqueda-ayuda" style={{ fontSize: 'var(--fs-1)', color: 'var(--texto-suave)', marginTop: 4 }}>
          Catastro: ficha, matrícula (con o sin 01N-) o código de 30 dígitos. Coordenadas: decimales, DMS, DMM o link de Google Maps.
        </div>
        <button type="button" onClick={capturarGPS} disabled={busyGPS} className="btn-accion"
          style={{ marginTop: 8, width: '100%', cursor: busyGPS ? 'wait' : 'pointer' }}>
          {busyGPS
            ? <><Icon.Clock size={16} /> Capturando ubicación…</>
            : <><Icon.Pin size={16} /> Capturar mis coordenadas</>}
        </button>
        {/* Precisión solo se muestra tras una captura exitosa */}
        {!busyGPS && gpsAccCN != null && React.createElement('div', {
          style: { textAlign: 'center', marginTop: 4, fontSize: 'var(--fs-1)', fontWeight: 500,
            color: gpsAccCN <= 10 ? 'var(--verde-dark)' : gpsAccCN <= 25 ? 'var(--cafe)' : 'var(--rojo)' }
        }, 'Precisión: ±' + gpsAccCN + 'm')}
      </div>

      {/* El dato catastral está en varios predios: se elige uno. La lista se
          queda a la vista para poder pasar de uno a otro sin volver a buscar. */}
      {candidatos && (
        <div className="card" style={{ marginBottom: 12, padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px 10px' }}>
            <div className="card-titulo" style={{ margin: 0 }}>{candidatos.titulo}</div>
            <div style={{ fontSize: 'var(--fs-1)', color: 'var(--texto-suave)', marginTop: 2 }}>
              Elige el predio que buscas.
            </div>
          </div>
          <div className="cn-cand-lista">
            {candidatos.predios.map(p => {
              var f = p.fichas.filter(r => p.halladas.indexOf(r.catastral) >= 0)[0] || p.fichas[0];
              var activo = !!hallado && hallado.tcod === p.tcod;
              return (
                <button type="button" key={p.tcod} className="cn-cand"
                  aria-pressed={activo} onClick={() => { irAPredio(p); mostrarResultados(); }}>
                  <span className="cn-cand-txt">
                    <span className="cn-cand-dir">{f.direccion || 'Sin dirección'}</span>
                    <span className="cn-cand-meta">
                      {p.por === 'ficha' ? 'Ficha ' + f.ficha : 'Matrícula ' + f.matricula}
                      {p.por === 'ficha' ? (f.matricula ? ' · Matrícula ' + f.matricula : '') : ' · Ficha ' + f.ficha}
                      {p.halladas.length > 1 ? ' · ' + p.halladas.length + ' fichas' : ''}
                    </span>
                  </span>
                  <span className="cn-cand-ir"><Icon.Chevron size={14} /></span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Mapa Google Maps */}
      <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 12 }}>
        <div ref={mapDivRef} className="mapa-norma"></div>
        {punto && leyendaPOT.length > 0 && (
          <div className="mapa-leyenda" aria-hidden="true" style={{ padding: '6px 12px 0', marginTop: 0 }}>
            <_LeyendaPOT items={leyendaPOT} />
          </div>
        )}
        {punto && (
          <div style={{
            padding: '8px 12px', borderTop: '1px solid var(--borde)',
            fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-1)', color: 'var(--texto-suave)',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8,
          }}>
            <span>{punto.lat.toFixed(6)}, {punto.lon.toFixed(6)}</span>
            <a href={`https://maps.google.com/?q=${punto.lat},${punto.lon}`} target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--brand-accent)', textDecoration: 'none', fontSize: 'var(--fs-1)' }}>
              Abrir en Google Maps ↗
            </a>
          </div>
        )}
      </div>

      {aviso && !error && (
        <div className="card" style={{
          color: 'var(--cafe)', background: 'var(--amarillo-bg)',
          marginBottom: 12, fontSize: 'var(--fs-1)',
        }}>
          {aviso}
        </div>
      )}
      {error && (
        <div className="card" style={{
          color: 'var(--rojo)', background: 'var(--rojo-bg)',
          borderColor: 'transparent', marginBottom: 12, fontSize: 'var(--fs-1)',
        }}>
          {error}
        </div>
      )}
      </div>{/* .cn-col */}

      {/* Alerta predio municipal: fuera del panel de catastro, justo después del mapa */}
      <div className="cn-col cn-col-der" ref={resultadosRef} style={{ scrollMarginTop: 12 }}>
      {!busyCat && catastro && catastro.length > 0 && (
        <AvisoMunicipal style={{ marginBottom: 12 }}
          aviso={avisoMunicipalPredio(situacionMunicipalPredio(catastro), hallado ? hallado.catastrales : [])} />
      )}

      {/* Consulta Catastro — acordeón, encima del panel POT */}
      {(busyCat || catastro || falloCat) && (
        <div className="card" style={{ marginBottom: 12, padding: 0, overflow: 'hidden' }}>
          <button type="button" className="btn-cabecera"
            onClick={() => setCatastroOpen(!catastroOpen)}
            aria-expanded={catastroOpen}
            style={{
              padding: '14px 16px',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              borderBottom: catastroOpen ? '1px solid var(--borde)' : 'none',
              userSelect: 'none',
            }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="card-titulo" style={{ margin: 0 }}>Consulta Catastro</span>
              {catastro && catastro.length > 0 && (
                <span style={{
                  fontSize: 'var(--fs-1)', fontWeight: 400, padding: '2px 8px', borderRadius: 'var(--r-card)',
                  background: 'var(--surface-2)', color: 'var(--ink-2)',
                }}>{catastro.length} {catastro.length === 1 ? 'ficha' : 'fichas'}</span>
              )}
            </span>
            <span style={{ color: 'var(--texto-suave)', display: 'inline-flex' }}>
              {catastroOpen ? <Icon.ChevronUp size={14} /> : <Icon.Chevron size={14} />}
            </span>
          </button>
          {catastroOpen && (
            <div style={{ padding: '12px 16px' }}>
              {busyCat && (
                <EsperaCN que="Consultando catastro…" />
              )}
              {!busyCat && falloCat && (
                <ErrorCarga compacto titulo="No se pudo consultar catastro."
                  onReintentar={() => reintentarCN('cat')} />
              )}
              {!busyCat && catastro && catastro.length === 0 && (
                <div style={{ color: 'var(--texto-suave)', fontSize: 'var(--fs-1)', textAlign: 'center', padding: '14px 0' }}>
                  El punto no cae dentro de ningún predio del catastro 2026.
                </div>
              )}
              {!busyCat && catastro && catastro.length > 0 && (() => {
                // Búsqueda por ficha o matrícula en una PH: la que calzó va
                // arriba y abierta; el resto del predio, debajo y aparte.
                var cats = hallado ? hallado.catastrales : [];
                var halladas = catastro.filter(r => cats.indexOf(r.catastral) >= 0);
                if (!halladas.length) {
                  return catastro.length === 1
                    ? <_TarjetaFichaCatastral r={catastro[0]} expandida={true} />
                    : <_ListaFichasCatastrales fichas={fichasMunicipalPrimero(catastro)} maxAlto={420} />;
                }
                var resto = fichasMunicipalPrimero(catastro.filter(r => cats.indexOf(r.catastral) < 0));
                return (
                  <>
                    <div className="cn-cat-rotulo">Coincide con tu búsqueda · {hallado.etiqueta}</div>
                    {halladas.map(r => (
                      <_TarjetaFichaCatastral key={r.catastral} r={r} expandida={halladas.length <= 3} />
                    ))}
                    {resto.length > 0 && (
                      <>
                        <div className="cn-cat-rotulo" style={{ marginTop: 12 }}>
                          {resto.length === 1 ? 'Otra ficha del mismo predio' : 'Otras ' + resto.length + ' fichas del mismo predio'}
                        </div>
                        <_ListaFichasCatastrales key={hallado.tcod} fichas={resto} maxAlto={320} />
                      </>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* Resultado POT — siempre visible */}
      <div className="card">
        <div className="card-titulo" style={{ marginBottom: 12 }}>Norma POT</div>
        {!resultado && !busyPOT && !falloPOT && (
          catastro && catastro.length > 0 && !punto
            ? <div className="cn-vacio">Sin punto en el mapa — toca el mapa sobre el predio para ver su norma.</div>
            : <div className="cn-vacio">
                Busca un predio, toca el mapa o prueba un ejemplo:
                <div className="cn-ejemplos">
                  {CN_EJEMPLOS.map(ej => (
                    <button key={ej.valor} type="button" className="cn-ejemplo"
                      onClick={() => { setConsulta(ej.valor); buscar(ej.valor); }}>
                      <span className="cn-ejemplo-tipo">{ej.tipo}</span>{ej.valor}
                    </button>
                  ))}
                </div>
              </div>
        )}
        {busyPOT && (
          <EsperaCN que="Consultando la norma del POT…" />
        )}
        {!busyPOT && (falloPOT || textoFallasPOT(resultado)) && (
          <div style={{ marginBottom: resultado ? 12 : 0 }}>
            <ErrorCarga compacto titulo={falloPOT ? 'No se pudo consultar el POT.' : textoFallasPOT(resultado)}
              onReintentar={() => reintentarCN('pot')} />
          </div>
        )}
        {resultado && !busyPOT && (() => {
          // Comuna: preferir el valor del Comunas.geojson (point-in-polygon, más exacto);
          // si no está, derivar del barrio sugerido.
          // En rural no hay comuna: las 12 comunas del POT son urbanas. El
          // fallback por barrio también se salta (devolvería la comuna de una
          // vereda homónima).
          var comunaLabel = _comunaLabelCN(resultado);
          return (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 'var(--fs-1)' }}>
            <CampoResultado label="Clasificación del suelo" valor={valorCapaPOT(resultado, 'clasificacion', resultado.clasificacion, '—')} />
            <CampoResultado label="Polígono uso suelo" valor={valorCapaPOT(resultado, 'poligono', resultado.poligono, '—')} />
            <CampoResultado label="Tratamiento urbanístico" valor={valorCapaPOT(resultado, 'tratamiento', resultado.tratamiento, '—')} />
            <CampoResultado label="Franja de intensidad" valor={valorCapaPOT(resultado, 'densidad', resultado.intensidad, '—')} />
            <CampoResultado
              label="Suelo de protección"
              valor={resultado.sueloProt === 'SI'
                ? (resultado.sueloProtCategoria || 'SI')
                : valorCapaPOT(resultado, 'proteccion', '', 'NO')}
            />
            <CampoResultado
              label="Amenaza natural"
              valor={resultado.amenaza === 'SI'
                ? (resultado.amenazaTipo
                    ? (resultado.amenazaTipo + (resultado.amenazaCategoria ? ' (' + resultado.amenazaCategoria + ')' : ''))
                    : 'SI')
                : valorCapaPOT(resultado, 'amenaza', '', 'NO')}
            />
            <CampoResultado label="Retiro corrientes" valor={valorCapaPOT(resultado, 'retiro', resultado.enRetiro, 'NO')} />
            <CampoResultado label="Comuna" valor={comunaLabel} />
            <CampoResultado label="Barrio / Vereda" valor={valorCapaPOT(resultado, 'barrio', resultado.barrioSugerido, '—')} />
            {/* DRMI: solo se muestra cuando el predio cae dentro */}
            {resultado.enDRMI === 'SI' && (
              <CampoResultado
                label="DRMI"
                valor={resultado.drmiNombre || 'Cerro Quitasol - La Holanda'}
                span={2}
              />
            )}
          </div>
          );
        })()}

        {(consulta || punto || resultado || catastro) && (
          <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            {punto && resultado && !busyPOT && (
              <button type="button" onClick={imprimir} disabled={preparandoImp} aria-busy={preparandoImp || undefined}
                className="btn-neutro cn-limpiar cn-imprimir">
                <Icon.Printer size={16} />{preparandoImp ? 'Preparando…' : 'Imprimir'}
              </button>
            )}
            <button type="button" onClick={limpiar} className="btn-neutro cn-limpiar">Limpiar</button>
          </div>
        )}
        {hojaImp && <_HojaImpresionNorma d={hojaImp} />}
      </div>
      </div>{/* .cn-col-der */}
    </div>
  );
}

function CampoResultado({ label, valor, span }) {
  var positivo = valor === 'SI';
  var negativo = valor === 'NO';
  return (
    <div style={{
      padding: '10px 12px', borderRadius: 'var(--r-card)', background: 'var(--gris-bg)',
      border: '1px solid var(--borde)', gridColumn: span === 2 ? 'span 2' : undefined,
    }}>
      <div style={{ fontSize: 'var(--fs-1)', color: 'var(--texto-suave)', marginBottom: 4 }}>
        {label}
      </div>
      <div style={{
        fontSize: 'var(--fs-2)', fontWeight: 500,
        color: positivo ? 'var(--rojo)' : negativo ? 'var(--verde)' : 'var(--texto)',
      }}>
        {valor}
      </div>
    </div>
  );
}

function normalizarDireccionGoogle(dir) {
  var d = String(dir || '').trim().toUpperCase();
  d = d.replace(/^CL\s+/i, 'Calle ')
       .replace(/^CR\s+/i, 'Carrera ')
       .replace(/^KR\s+/i, 'Carrera ')
       .replace(/^TV\s+/i, 'Transversal ')
       .replace(/^AV\s+/i, 'Avenida ')
       .replace(/^DG\s+/i, 'Diagonal ')
       .replace(/^CQ\s+/i, 'Circular ');
  d = d.replace(/(\d+[A-Z]?)\s+(\d+[A-Z]?-\d+)/, '$1 #$2');
  return d;
}

window.ConsultaNormaScreen = ConsultaNormaScreen;
