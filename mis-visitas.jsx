// ═══════════════════════════════════════════════════════════════
// mis-visitas.jsx — Pantalla "Mis visitas" del inspector logueado
//
// Pantalla de entrada del inspector (arquitectura 2026-10-27, decisión 3):
// chips Pendientes · Semana · Completadas, abre en Pendientes. Arriba la
// siguiente visita de hoy (en el orden de la ruta del día); luego lo propio por
// hacer y en curso, de lo más atrasado a lo más reciente, y al final lo que
// acompaña a otros. Las completadas, por mes, en su chip.
//   - Desde 1200 px la lista ocupa un tercio y el resto es la ficha de la
//     visita elegida (FichaVisita, ficha-visita.jsx): lo básico fijo arriba
//     y un solo scroll con el caso entero, la PQR al lado y el mapa. Por
//     debajo, la lista sola y «Ver datos» abre el modal de siempre.
//   - La regla (quién ve qué, orden, faltantes, recorrido) vive en
//     utils.js y se prueba en tests/mis-visitas.test.js; aquí solo se pinta.
// ═══════════════════════════════════════════════════════════════
const { useState: useStateMV, useEffect: useEffectMV, useMemo: useMemoMV, useRef: useRefMV } = React;

// Cantidad inicial de completadas visibles
const COMPLETADAS_INICIAL = 20;
const COMPLETADAS_PASO = 20;

// El panel de detalle existe desde este ancho: mismo corte que .mv-2col en
// styles.css. Se decide en JS y no solo con CSS porque el panel monta un mapa
// y un visor de PDF que en un teléfono no deben ni cargarse.
const MV_ANCHO_PANEL = '(min-width: 1200px)';

function useAnchoPanelMV() {
  const hayMQ = typeof window.matchMedia === 'function';
  const [ancho, setAncho] = useStateMV(() => hayMQ && window.matchMedia(MV_ANCHO_PANEL).matches);
  useEffectMV(() => {
    if (!hayMQ) return;
    const mq = window.matchMedia(MV_ANCHO_PANEL);
    const alCambiar = () => setAncho(mq.matches);
    alCambiar();
    if (mq.addEventListener) mq.addEventListener('change', alCambiar); else mq.addListener(alCambiar);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', alCambiar); else mq.removeListener(alCambiar);
    };
  }, []);
  return ancho;
}

function MisVisitasScreen({ usuario, onContinuar }) {
  const [datos, setDatos]       = useStateMV([]);
  const [cargando, setCargando] = useStateMV(true);
  const [error, setError]       = useStateMV('');

  // Pendientes · Semana · Completadas (arquitectura 2026-10-27, decisión 3).
  // Siempre abre en Pendientes: es la pantalla de entrada del inspector y lo
  // que importa al abrirla es lo que hay por hacer, no lo último que miró.
  const [vista, setVista] = useStateMV('pend');
  const [selIdx, setSelIdx] = useStateMV(null);

  // Paginación para completadas
  const [limiteCompletadas, setLimiteCompletadas] = useStateMV(COMPLETADAS_INICIAL);

  const conPanel = useAnchoPanelMV();
  const self = usuario.usuario.toUpperCase();
  const [offset, setOffset] = useStateMV(() => _svPrefs().offset || 0);
  const today = new Date();
  const openVisit = f => {
    if (typeof window.abrirVisitaDetail === 'function') return window.abrirVisitaDetail(f);
    onContinuar(f._idx, f);
  };
  // La prioridad se consulta solo en la ficha.
  const verPrioridad = veTodasLasVisitas(usuario);

  // ── Carga de datos ──
  useEffectMV(() => { cargar(); }, []);
  // Re-pinta sin spinner cuando la actualización en segundo plano trae cambios.
  useEffectMV(() => suscribirVisitas(() => cargar(false, true)), []);

  async function cargar(forzar, silencioso) {
    if (!silencioso) { setCargando(true); setError(''); }
    try {
      const { datos: all } = await leerVisitas(forzar ? { forzar: true } : undefined);
      setDatos(all);
    } catch (e) {
      if (!silencioso) setError(e.message);
    }
    setCargando(false);
  }

  // Regla del diligenciador, visibilidad por fecha de asignación y orden por
  // demora: agruparMisVisitas; la siguiente visita y los grupos de Pendientes:
  // pendientesMisVisitas (utils.js, tests/mis-visitas.test.js).
  const grupos = useMemoMV(() => agruparMisVisitas(datos, usuario.usuario), [datos, usuario]);
  const pend = useMemoMV(() => pendientesMisVisitas(grupos, usuario.usuario), [grupos, usuario]);
  const meses = useMemoMV(() => mesesMisVisitas(grupos.hechas, limiteCompletadas), [grupos, limiteCompletadas]);

  const nPend = pend.lista.length + (pend.siguiente ? 1 : 0);
  const nHechas = grupos.hechas.length;
  const ocultas = nHechas - limiteCompletadas;

  // Con panel (≥1200), la elegida es siempre una de las que están a la vista;
  // si no hay ninguna elegida, la primera.
  const visibles = vista === 'hechas'
    ? grupos.hechas.slice(0, limiteCompletadas).map(x => x.f)
    : vista === 'pend'
      ? [].concat(pend.siguiente ? [pend.siguiente.x.f] : [], pend.lista.map(x => x.f), pend.acompanas.map(x => x.f))
      : [];
  const sel = conPanel ? (visibles.find(f => f._idx === selIdx) || visibles[0] || null) : null;
  const elegir = (f) => setSelIdx(f._idx);

  const listo = !cargando && !error;
  // Primera carga sin copia local: desde los 3 s se dice qué se espera.
  const escalon = useEscalera(cargando);
  const fila = (x, tipo) => (
    <FilaMV key={x.f._idx} x={x} tipo={tipo} conPanel={conPanel} elegida={sel === x.f}
      self={self} onElegir={elegir} onContinuar={onContinuar} />
  );

  // ── Render ──
  return (
    <div className="pantalla activa pad-bottom mv-pantalla">
      <div className="titulo-fijo mv-cab">
        <div className="page-title">Mis visitas</div>
      </div>

      {error && <ErrorCarga titulo="No se pudieron cargar tus visitas." detalle={error} onReintentar={() => cargar(true)} />}

      {/* Una sola fila de chips: la Semana es una vista más, no otra capa.
          Mientras carga ya está, con «—» en los conteos: al llegar los datos
          la lista no salta. */}
      {!error && (
        <div className="ag-seg ph-seg mv-seg" role="group" aria-label="Vista">
          {[['pend', 'Pendientes', cargando ? '—' : nPend], ['semana', 'Semana', null], ['hechas', 'Completadas', cargando ? '—' : nHechas]]
            .filter(c => c[0] !== 'hechas' || cargando || nHechas > 0)
            .map(c => (
              <button key={c[0]} type="button" aria-pressed={vista === c[0]}
                onClick={() => setVista(c[0])}>{c[1]}{c[2] != null && <span className="ph-seg-n">{c[2]}</span>}</button>
            ))}
        </div>
      )}

      {cargando && vista !== 'semana' && (
        <div className="mv-2col" aria-busy="true">
          <div className="mv-lista">
            <AvisoEspera escalon={escalon} que="tus visitas" />
            <Esqueleto tipo={vista === 'pend' ? 'placa' : 'tarjeta'} />
            <Esqueleto tipo="tarjeta" n={3} />
          </div>
        </div>
      )}

      {/* Como en Inicio, la navegación entre semanas vive fuera del calendario.
          agruparSemana filtra las visitas del inspector. */}
      {!error && vista === 'semana' && (<>
        <div className="sv-nav">
          <button type="button" className="sv-nav-btn" aria-label="Semana anterior" onClick={() => setOffset(offset - 1)}><Icon.ChevronLeft size={16} /></button>
          <span className="sv-rango">{textoRangoSemana(rangoSemana(today, offset).dias, today)}</span>
          <button type="button" className="sv-nav-btn" aria-label="Semana siguiente" onClick={() => setOffset(offset + 1)}><Icon.ChevronRight size={16} /></button>
          {offset !== 0 && <button type="button" className="sv-hoy" onClick={() => setOffset(0)}>Hoy</button>}
        </div>
        {cargando && <AvisoEspera escalon={escalon} que="tus visitas" />}
        <SemanaInicio cargando={cargando} datos={datos} esAdmin={false} puedeGestionar={false}
          miNombre={self} inspectores={[]} offset={offset} onOffset={setOffset}
          onRecargar={() => cargar(true, true)} onAbrir={openVisit} />
      </>)}

      {listo && vista !== 'semana' && (
        <div className="mv-2col">
          <div className="mv-lista">
            {vista === 'pend' && (<>
              {!nPend && !pend.acompanas.length && (
                <div className="card" style={{ textAlign: 'center', color: 'var(--texto-suave)', padding: 32, fontSize: 13 }}>
                  No tienes visitas pendientes.
                </div>
              )}
              {pend.siguiente && (<>
                <div className="mv-grupo">Siguiente visita
                  <span>hoy{pend.siguiente.de > 1 && <> · {pend.siguiente.n} de {pend.siguiente.de} en la ruta</>}</span>
                </div>
                <SiguienteVisitaMV s={pend.siguiente} conPanel={conPanel} elegida={sel === pend.siguiente.x.f}
                  onElegir={elegir} onContinuar={onContinuar} />
              </>)}
              {pend.orden && <div className="mv-grupo"><span>{pend.orden}</span></div>}
              {pend.lista.map(x => fila(x, x.tipo))}
              {pend.acompanas.length > 0 && (<>
                <div className="mv-grupo">Acompañas a otros<span>{pend.acompanas.length}</span></div>
                {pend.acompanas.map(x => fila(x, 'acompana'))}
              </>)}
            </>)}

            {vista === 'hechas' && meses.map(g => (
              <React.Fragment key={g.clave || 'sin-fecha'}>
                {g.rotulo && <div className="mv-grupo">{g.rotulo}<span>{g.total}</span></div>}
                {g.items.map(x => fila(x, 'hecha'))}
              </React.Fragment>
            ))}
            {vista === 'hechas' && ocultas > 0 && (
              <button type="button" className="vc-btn mv-mas"
                onClick={() => setLimiteCompletadas(l => l + COMPLETADAS_PASO)}>
                Mostrar más <span>({limiteCompletadas} de {nHechas})</span>
              </button>
            )}
          </div>

          {sel && (
            <section className="mv-panel" aria-label={'Ficha de la visita ' + (sel['DIRECCION INFRACCION'] || sel['DIRECCION'] || '')}>
              <FichaVisita f={sel} usuario={usuario} verPrioridad={verPrioridad} onContinuar={onContinuar} />
            </section>
          )}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Siguiente visita: la primera de hoy en la ruta del día, destacada arriba
// (recoge la «placa de la siguiente visita» de TASK-valla-inicio-movil).
// «Iniciar» y «Cómo llegar» con texto, a 44 px: es lo que se toca en la calle.
// Tocar la placa abre la ficha (o la elige, con panel).
// ═══════════════════════════════════════════════════════════════
function SiguienteVisitaMV({ s, conPanel, elegida, onElegir, onContinuar }) {
  const f = s.x.f;
  const t = tarjetaVisita(f, { puede: puedeDiligenciar(f) });
  const line = caseCardLines(f);
  const abrir = () => conPanel ? onElegir(f) : (window.abrirVisitaDetail && window.abrirVisitaDetail(f));
  const abriendo = useAbriendoVisita() === f._idx;
  return (
    <article className={'mv-sig' + (conPanel ? ' con-panel' : '') + (conPanel && elegida ? ' sel' : '') + (abriendo ? ' abriendo' : '')}
      aria-current={(conPanel && elegida) || undefined} aria-busy={abriendo || undefined} onClick={abrir}>
      <button type="button" className="mv-sig-dir" title={t.dir}
        onClick={(e) => { e.stopPropagation(); abrir(); }}>{t.dirVisible}</button>
      <div className="tv-meta">{[line.time, line.inspection && 'Inspección', line.place, line.reference].filter(Boolean).join(' · ')}</div>
      <div className="mv-sig-acc" onClick={(e) => e.stopPropagation()}>
        {t.accion && (abriendo
          ? <button type="button" className="tv-btn" aria-busy="true" disabled><span className="spinner-btn" aria-hidden="true" />Abriendo</button>
          : <button type="button" className="tv-btn" onClick={() => onContinuar(f._idx, f)}>{t.accion}</button>)}
        <BotonMapaVisita f={f} variante="vc" />
      </div>
    </article>
  );
}

// ═══════════════════════════════════════════════════════════════
// Con panel el toque selecciona la visita. Al acompañar a otro inspector
// se puede consultar su ficha, pero no iniciar ni continuar su visita.
function FilaMV({ x, tipo, conPanel, elegida, self, onElegir, onContinuar }) {
  const f = x.f;
  const selected = conPanel && elegida;
  const busy = useAbriendoVisita() === f._idx;
  const action = tipo !== 'acompana' && tarjetaVisita(f, { puede: puedeDiligenciar(f) }).accion;
  return (
    <CaseCard item={f} density="bloque" options={{ self }}
      className={'mv-card' + (selected ? ' sel' : '')}
      aria-current={selected || undefined} aria-busy={busy || undefined}
      onOpen={() => conPanel ? onElegir(f) : window.abrirVisitaDetail?.(f)}
      action={action && (
        <button type="button" className="case-move" disabled={busy}
          onClick={e => { e.stopPropagation(); onContinuar(f._idx, f); }}>
          {busy ? 'Abriendo' : action}
        </button>
      )} />
  );
}

// Estados usados en Nueva visita y piezas compartidas con FichaVisita.
// ═══════════════════════════════════════════════════════════════
const _ESTADO_PANEL_MV = {
  PENDIENTE:  { cls: '',          label: 'Pendiente' },
  ASIGNADO:   { cls: '',          label: 'Asignada' },
  INICIADO:   { cls: ' mv-e-curso', label: 'Iniciada' },
  COMPLETADO: { cls: ' mv-e-hecha', label: 'Completada' },
};

// Entregables de la visita para el panel. Orden y vigilancia solo si aplican:
// la orden cuando hay N° real; la solicitud cuando ya existe (la genera el
// gestor al completar, no es algo que el inspector deba).
function _entregablesMV(f) {
  const orden = ordenPoliciaDe(f);
  // El informe solo si existe (decisión del usuario 2026-10-13): la mayoría
  // de las visitas no lo lleva y salía siempre como «Falta».
  const informe = f['LINK_DOCX_INFORME'] || f['LINK_INFORME_F43'];
  const items = [
    { n: 'Acta de Inspección Ocular', link: f['LINK_PDF_ACTA'] || f['LINK_XLSX_ACTA'] },
    { n: 'Registro fotográfico', link: f['LINK_REGISTRO_FOTOS'] },
  ];
  if (informe) items.splice(1, 0, { n: 'Informe técnico', link: informe });
  if (orden) items.push({ n: 'Orden de policía ' + orden, link: f['LINK_ORDEN_POLICIA'] });
  if (f['LINK_SOLICITUD_VIGILANCIA']) items.push({ n: 'Solicitud de vigilancia', link: f['LINK_SOLICITUD_VIGILANCIA'] });
  return items;
}

// ── Mapa del panel ─────────────────────────────────────────────
// Con coordenadas guardadas, ese punto; sin ellas, el predio de catastro si
// la dirección calza (puntoMapaCatastro: la misma regla de «Cómo llegar», que
// nunca descarga catastro.json por esto). Sin ninguno de los dos el bloque no
// aparece: un mapa de Bello entero no le dice nada al inspector.
// El componente queda montado aunque no haya punto, para conservar la
// instancia del mapa entre visitas. El SDK se pide solo cuando hay algo que
// mostrar, y el contorno del predio solo si catastro ya está a mano.
function MapaPanelMV({ f }) {
  const divRef = useRefMV(null);
  const mapRef = useRefMV(null);
  const markerRef = useRefMV(null);
  const polysRef = useRefMV([]);
  // null = esperando el SDK · true = listo · false = se rindió (sin señal)
  const [gm, setGm] = useStateMV(_googleMapsYaEsta() ? true : null);
  const [punto, setPunto] = useStateMV(null);   // { lat, lon, origen: 'bd' | 'catastro' }

  const dir = String(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '').trim();
  const lat = normalizarCoord(f['LATITUD'], 'lat');
  const lon = normalizarCoord(f['LONGITUD'], 'lon');

  useEffectMV(() => {
    if (lat != null && lon != null) { setPunto({ lat: lat, lon: lon, origen: 'bd' }); return; }
    // Dirección que es una coordenada: ese es el punto (catastro no la lee).
    const pc = puntoDesdeTextoCoord(dir);
    if (pc) { setPunto({ lat: pc.lat, lon: pc.lon, origen: 'bd' }); return; }
    setPunto(null);
    if (!filaNecesitaPuntoCatastro(f) || typeof puntoMapaCatastro !== 'function') return;
    let vivo = true;
    puntoMapaCatastro(dir)
      .then(p => { if (vivo && p) setPunto({ lat: p[0], lon: p[1], origen: 'catastro' }); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [f._idx, lat, lon, dir]);

  useEffectMV(() => {
    if (!punto || gm !== null) return;
    return _cuandoGoogleMapsListo(setGm);
  }, [punto, gm]);

  useEffectMV(() => {
    if (gm !== true || !punto || !divRef.current) return;
    const pos = { lat: punto.lat, lng: punto.lon };
    if (!mapRef.current) {
      mapRef.current = new google.maps.Map(divRef.current, {
        center: pos, zoom: 19, mapTypeId: 'hybrid',
        disableDefaultUI: true, zoomControl: true, clickableIcons: false,
        // 'cooperative': la rueda del ratón sigue desplazando el panel; para
        // acercar el mapa hay que usar Ctrl + rueda o los botones.
        gestureHandling: 'cooperative',
      });
      markerRef.current = new google.maps.Marker({ position: pos, map: mapRef.current });
    } else {
      mapRef.current.setCenter(pos);
      mapRef.current.setZoom(19);
      markerRef.current.setPosition(pos);
    }
    (polysRef.current || []).forEach(pg => pg.setMap(null));
    polysRef.current = [];
    let vivo = true;
    let cancelar = () => {};
    if (typeof _catastroDisponibleSinRed === 'function') {
      _catastroDisponibleSinRed().then(ok => {
        if (vivo && ok && mapRef.current) {
          cancelar = _resaltarPredioCatastral(mapRef.current, polysRef, punto.lat, punto.lon);
        }
      }).catch(() => {});
    }
    return () => { vivo = false; cancelar(); };
  }, [gm, punto]);

  useEffectMV(() => () => {
    if (mapRef.current && typeof google !== 'undefined' && google.maps) {
      google.maps.event.clearInstanceListeners(mapRef.current);
    }
    mapRef.current = null;
    markerRef.current = null;
  }, []);

  return (
    <div className="mv-bloque" hidden={!punto || gm === false}>
      <div className="mv-mapa" ref={divRef} />
      {punto && (
        <div className="mv-mapa-pie">
          {punto.origen === 'bd'
            ? punto.lat.toFixed(6) + ', ' + punto.lon.toFixed(6)
            : 'Predio de catastro para esa dirección; la ubicación se confirma en la visita'}
        </div>
      )}
    </div>
  );
}

// Exponer componente en el scope global
window.MisVisitasScreen = MisVisitasScreen;
