// ═══════════════════════════════════════════════════════════════
// v6/home.jsx — Pantalla Inicio (admin y supervisor), con el diseño de la
// maqueta (2026-12-18, decisiones del 2026-12-17; ref/propuesta-inicio-roles.html).
// Tres bloques (revisión de arquitectura 2026-10-27, decisión 2):
//   - Indicadores, en franja delgada: el recorrido de una visita (por realizar
//     → por completar → completadas del mes anterior y del actual)
//   - La tarjeta grande de la semana («Semana · Día», el total, «N por
//     gestionar ›»), con las visitas como bloques de texto que abren la ficha
//     (SemanaInicio, semana-visitas.jsx). El admin cambia entre Visitas y
//     Audiencias y filtra por inspector o sustanciador.
//   - Atención en un carril a la derecha: audiencia en ≤3 días hábiles, +5
//     días sin iniciar o completar. Una tarjeta por visita, texto nada más.
// Salieron la franja «N urgentes» y «Audiencias de la semana»: repetían la
// misma visita de Atención.
// ═══════════════════════════════════════════════════════════════
const { useState: useStateH, useEffect: useEffectH, useMemo: useMemoH, useRef: useRefH } = React;

// Días hábiles que una asignada puede estar sin iniciarse, o una iniciada sin
// completarse, antes de alertar. Un solo umbral para las dos. En pantalla se
// lee «días» a secas (decisión del usuario 2026-10-02): la cuenta sigue hábil.
const DIAS_ALERTA_DEMORA = 5;
// El celular (<900) conserva la tira de días y la lista del día de siempre.
const HOME_MOVIL = '(max-width: 899px)';
// La agenda de audiencias se vuelve a leer al volver a «Audiencias» si la
// copia tiene más de este tiempo (ms).
const HOME_AUD_TTL = 60000;

// Abre Buscar con un filtro de estado ya puesto. Buscar restaura sus filtros
// de sessionStorage al montar, así que se le deja escrito lo que debe traer.
function _irBuscarConEstados(estados, onNavegar) {
  try { sessionStorage.setItem('cu_buscar_v2', JSON.stringify({ filtrosEstado: estados })); } catch (e) {}
  onNavegar('buscar');
}

// La Semana abre Programación › Visitas planeando el día tocado (antes, la
// Agenda; 2026-12-02). La fecha viaja por sessionStorage (`cu_prog_dia`)
// porque la hoja se monta después de navegar; con la hoja ya abierta la toma
// con el aviso `cu-prog-marca`. Mismo patrón que cu_buscar_v2.
function _abrirProgramacionEnDia(fecha, onNavegar) {
  const d = fecha instanceof Date ? fecha : parsearFecha(fecha);
  if (!d) return;
  try { sessionStorage.setItem('cu_prog_dia', formatearFecha(d)); } catch (e) {}
  onNavegar('agenda');
  window.dispatchEvent(new Event('cu-prog-marca'));
}

function HomeScreen({ usuario, onContinuar, onNavegar }) {
  const [datos, setDatos] = useStateH([]);
  const [cargando, setCargando] = useStateH(true);
  const [error, setError] = useStateH('');

  // Admin y supervisor ven todo (stats, alertas y semana globales); el resto,
  // la regla del diligenciador. Aquí no hay acciones de gestión que separar.
  const veTodo = veTodasLasVisitas(usuario);
  const miNombre = usuario.usuario.toUpperCase();
  // El selector «Visitas · Audiencias» (admin) solo si puede abrir Audiencias.
  const acceso = screenAccess(usuario);
  const puedeAudiencias = veTodo && !!acceso.audiencias;
  const [movil, setMovil] = useStateH(() => {
    try { return window.matchMedia(HOME_MOVIL).matches; } catch (e) { return false; }
  });

  // Filtro de inspector: uno solo para la Semana y para Atención, en la barra
  // común a las dos (no toca los indicadores). Arranca del que la Semana
  // recordaba. La semana visible también vive aquí: su navegación va en esa
  // misma barra.
  const [inspector, setInspector] = useStateH(() => _svPrefs().inspector || '');
  const [offsetSemana, setOffsetSemana] = useStateH(() => _svPrefs().offset || 0);
  // Admin: «Visitas» (las del equipo) o «Audiencias» (las citas del bloque);
  // nunca mezcladas. Arranca en Visitas. Con Audiencias, el selector «Todo el
  // equipo» filtra por sustanciador.
  const [modo, setModo] = useStateH('visitas');
  const [sustanciador, setSustanciador] = useStateH('');
  const [cupos, setCupos] = useStateH([]);
  const [cargandoAud, setCargandoAud] = useStateH(false);
  const [errorAud, setErrorAud] = useStateH('');
  const [reintAud, setReintAud] = useStateH(0);
  const audLeidaRef = useRefH(0);
  // En el celular Atención va arriba, plegada a un renglón si no hay urgentes;
  // se abre desde «N por gestionar ›» o desde el renglón.
  const [atencionAbierta, setAtencionAbierta] = useStateH(false);

  useEffectH(() => { cargar(); }, []);
  // La lista sale de la copia local al instante; si la red trae cambios se
  // re-pinta sin spinner.
  useEffectH(() => suscribirVisitas(() => cargar(false, true)), []);
  useEffectH(() => {
    let mq;
    try { mq = window.matchMedia(HOME_MOVIL); } catch (e) { return undefined; }
    const on = (ev) => setMovil(ev.matches);
    if (mq.addEventListener) mq.addEventListener('change', on); else mq.addListener(on);
    return () => { if (mq.removeEventListener) mq.removeEventListener('change', on); else mq.removeListener(on); };
  }, []);
  // El título «Inicio · fecha» es sticky y su alto cambia con el ancho: lo
  // fijo que va debajo (la cabecera de días, Atención) lo lee de --home-cab-h.
  // Mismo gesto que --header-h en app.jsx.
  const cabRef = useRefH(null);
  useEffectH(() => {
    const el = cabRef.current;
    if (!el) return undefined;
    const medir = () => {
      const alto = Math.round(el.getBoundingClientRect().height);
      if (alto > 0) document.documentElement.style.setProperty('--home-cab-h', alto + 'px');
    };
    medir();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  async function cargar(forzar, silencioso) {
    if (!silencioso) { setCargando(true); setError(''); }
    try {
      const { datos: all } = await leerVisitas(forzar ? { forzar: true } : undefined);
      setDatos(all);
    } catch (e) { if (!silencioso) setError(e.message); }
    setCargando(false);
  }

  // ── Audiencias del bloque (admin, selector «Audiencias») ──
  // Se leen al entrar en «Audiencias» y al cambiar de semana si la copia ya
  // tiene un minuto: lo mismo que lee la pestaña Audiencias (agendaAudiencias
  // con incluirPasadas), y el reparto por día lo hace audienciasSemana.
  useEffectH(() => {
    if (!puedeAudiencias || modo !== 'audiencias') return undefined;
    if (Date.now() - audLeidaRef.current < HOME_AUD_TTL) return undefined;
    let vivo = true;
    setCargandoAud(true);
    agendaAudiencias({ incluirPasadas: true })
      .then((r) => {
        if (!vivo) return;
        setCupos((r && r.cupos) || []);
        setErrorAud('');
        audLeidaRef.current = Date.now();
      })
      .catch((e) => { if (vivo) setErrorAud(e.message || 'No se pudo cargar la agenda de audiencias.'); })
      .then(() => { if (vivo) setCargandoAud(false); });
    return () => { vivo = false; };
  }, [puedeAudiencias, modo, reintAud]);

  // ── Estadísticas ──
  // Para inspector se aplica la regla diligenciador (igual que mis-visitas.jsx):
  //   PENDIENTE/ASIGNADO → cualquier co-asignado
  //   INICIADO/COMPLETADO → solo el diligenciador (primer nombre en VISITADOR(ES))
  // Para admin las stats son globales (vista de sistema). Antes todas eran
  // globales y daban inconsistencia con la sección "Asignadas hoy" debajo.
  // Cada visita abierta cae en una sola ficha: PENDIENTE (sin inspector) es
  // «por realizar»; ASIGNADO e INICIADO son «por completar».
  const stats = useMemoH(() => {
    const r = { porRealizar: 0, asignadas: 0, iniciadas: 0, mesActual: 0, mesAnterior: 0, casosPendientes: 0, casosAbiertos: 0 };
    // Filas de los indicadores que abren Buscar: se cuentan por caso al final.
    const pend = [], abiertas = [];
    if (!datos.length) return r;
    const hoy = new Date();
    const mesAnt = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);

    datos.forEach(f => {
      // Una PENDIENTE con inspector y fecha de asignación cuenta como asignada (F06).
      const e0 = normalizarEstado(f['ESTADO VISITA'] || f[13] || '');
      const e = e0 === 'PENDIENTE' && pendienteAsignada(f) ? 'ASIGNADO' : e0;
      // Filtro por rol — admin ve todo, inspector aplica regla diligenciador.
      if (!veTodo) {
        const vis = visitadoresBD(f).toUpperCase();
        if (!vis.includes(miNombre)) return;
        if (e === 'INICIADO' || e === 'COMPLETADO') {
          const principal = primerVisitador(vis);
          if (principal !== miNombre) return;
        }
        // Lo asignado para un día futuro no es trabajo de hoy y no se cuenta:
        // el inspector no puede verlo en sus listas, así que un contador que
        // lo sume manda a buscar una visita que no aparece por ninguna parte
        // (ver asignadaVisibleHoy en utils.js). El admin sí lo ve: sus stats
        // son la vista de sistema.
        if (!asignadaVisibleHoy(f)) return;
      }
      if (e === 'PENDIENTE') {
        r.porRealizar++; pend.push(f);
      } else if (e === 'ASIGNADO') {
        r.asignadas++; abiertas.push(f);
      } else if (e === 'INICIADO') {
        r.iniciadas++; abiertas.push(f);
      } else if (e === 'COMPLETADO') {
        // Por FECHA DE VISITA (el día que el inspector salió), no por FECHA
        // DEVOLUCION: una visita de fin de mes devuelta en el siguiente
        // contaba en el mes equivocado.
        const dVis = parsearFecha(f['FECHA DE VISITA'] || '');
        if (!dVis) return;
        if (dVis.getMonth() === hoy.getMonth() && dVis.getFullYear() === hoy.getFullYear()) r.mesActual++;
        else if (dVis.getMonth() === mesAnt.getMonth() && dVis.getFullYear() === mesAnt.getFullYear()) r.mesAnterior++;
      }
    });
    r.casosPendientes = contarCasos(pend);
    r.casosAbiertos = contarCasos(abiertas);
    return r;
  }, [datos, veTodo, miNombre]);

  // ── Atención ── La regla (qué entra, en qué orden, una tarjeta por visita)
  // vive en utils.js: atencionInicio, tests/atencion-inicio.test.js. La Semana
  // pone el motivo en una línea del bloque, sin repetir la visita.
  const atencion = useMemoH(() => atencionInicio(datos, { veTodo, miNombre, inspector }),
    [datos, veTodo, miNombre, inspector]);
  // _idx → el aviso de Atención, para la línea del bloque (y para saber si está).
  const enAtencion = useMemoH(() => new Map(atencion.map(a => [a.f._idx, a])), [atencion]);
  const hayUrgentes = atencion.some(a => a.cat === 'urgente');

  // Inspectores activos para el selector «Todo el equipo». Misma fuente
  // que Buscar (USUARIOS vía listarInspectoresActivos, cacheado 60 s): sacar
  // los nombres de las filas mostraría gente que ya no trabaja aquí.
  const [inspectores, setInspectores] = useStateH([]);
  useEffectH(() => {
    if (!veTodo) return;
    listarInspectoresActivos()
      // Sin nombre (fila de USUARIOS incompleta) no hay opción: salía en blanco.
      .then(l => setInspectores((l || []).map(u => u.nombre).filter(n => String(n || '').trim())))
      .catch(() => {});
  }, [veTodo]);
  // Con Audiencias, el selector filtra por sustanciador: los que tienen cita
  // en el bloque (mismo criterio que la pestaña Audiencias).
  const sustanciadores = useMemoH(() => sustanciadoresDeCupos(cupos), [cupos]);

  // La semana visible (para repartir las audiencias por día).
  const diasSemana = useMemoH(() => rangoSemana(new Date(), offsetSemana).dias, [offsetSemana]);
  const audienciasPorDia = useMemoH(() => audienciasSemana(datos, cupos, diasSemana, sustanciador ? { sustanciador } : {}),
    [datos, cupos, diasSemana, sustanciador]);

  // Reasignar desde la etiqueta de quien la lleva (solo ADMIN; el supervisor
  // ve, no gestiona). Misma acción y confirmación que Buscar.
  async function reasignarDesdeSemana(fila, nombre, f, fecha, rows, rules) {
    try {
      if (!(await asignarVisitaAdmin(fila, nombre, f, fecha, '', rows, rules))) return false;
      await cargar(true, true);
      return true;
    } catch (e) {
      await avisarErrorAsignacion(e, () => cargar(true, true));
      return false;
    }
  }

  // Tocar un bloque abre la ficha: allí están Iniciar/Continuar y Cómo llegar
  // (decisión del 2026-12-17: sin botones en la tarjeta). Sin la ficha a la
  // mano (bancos de QA sin el host montado), la ruta de siempre.
  function abrirFicha(f) {
    if (typeof window.abrirVisitaDetail === 'function') return window.abrirVisitaDetail(f);
    onContinuar(f._idx, f);
  }
  // Una audiencia del bloque abre su cita en Audiencias (por idCupo). Las
  // anotadas a mano en una visita no tienen cupo: se abre la visita.
  function abrirAudiencia(cita) {
    const r = resumenAudiencia(cita);
    if (r.idCupo) return onNavegar('audiencias', r.idCupo);
    if (cita && cita.fila) return abrirFicha(cita.fila);
    onNavegar('audiencias');
  }
  // «N por gestionar ›» lleva a Atención: en el celular lo abre si estaba
  // plegado y en todas las medidas lo trae a la vista.
  function irAtencion() {
    setAtencionAbierta(true);
    try {
      const al = document.querySelector('.home-al');
      if (al && al.scrollIntoView) al.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } catch (e) {}
  }

  // ── Render ──
  const hoyR = new Date();
  const fechaHoy = hoyR.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
  const mesNombre = d => d.toLocaleDateString('es-CO', { month: 'long' });
  const mesActualTxt = mesNombre(hoyR);
  const mesAnteriorTxt = mesNombre(new Date(hoyR.getFullYear(), hoyR.getMonth() - 1, 1));
  // Sin datos por un error de carga los indicadores dicen «—», no «0»: un
  // «0 Pendientes» junto al aviso de error se leía como «no hay trabajo»
  // (revisión móvil 2026-11-04).
  const num = n => (cargando || (error && !datos.length) ? '—' : n);
  // Primera carga sin copia local: desde los 3 s se dice qué se espera.
  const escalon = useEscalera(cargando);
  // Quien ve todo va a Buscar, que lista casos: se cuentan casos (F11). El
  // inspector va a Mis visitas, que lista visitas: se cuentan visitas.
  const porCompletar = veTodo ? stats.casosAbiertos : stats.asignadas + stats.iniciadas;
  const enAudiencias = modo === 'audiencias';
  // El celular pliega Atención a un renglón cuando no hay urgentes (con un
  // inspector elegido y nada pendiente no hay nada que plegar: se dice).
  const plegada = movil && !hayUrgentes && !atencionAbierta && atencion.length > 0;
  const opcionesEquipo = enAudiencias ? sustanciadores.map(s => ({ v: s.norm, t: titleCaseNombre(s.nombre) }))
    : inspectores.map(n => ({ v: n, t: titleCaseNombre(n) }));
  const equipoElegido = enAudiencias ? sustanciador : inspector;

  return (
    <div className="pantalla activa pad-bottom home-pantalla">
      {/* ── Título y fecha en un renglón (el «Actualizar» global vive en la
          barra superior de app.jsx desde E3) ── */}
      <div className="titulo-fijo home-cab" ref={cabRef}>
        <div className="page-title">Inicio</div>
        <span className="home-fecha">{fechaHoy.charAt(0).toUpperCase() + fechaHoy.slice(1)}</span>
      </div>

      {/* ── Indicadores: el recorrido de una visita. «Pendientes» es lo que
          no tiene inspector, así que solo lo ve quien ve todas las visitas.
          Sin «Mes anterior/actual»: el rótulo ya nombra el mes. Los que abren
          Buscar muestran una flecha al pasar el ratón. ── */}
      <div className={'ind-fila' + (veTodo ? '' : ' ind-3')}>
        {veTodo && (
          <button type="button" className="ind ind-realizar" title="Visitas sin inspector asignado. Abre Buscar"
            onClick={() => _irBuscarConEstados(['PENDIENTE'], onNavegar)}>
            <span className="ind-num">{num(stats.casosPendientes)}</span><span className="ind-rot">Pendientes</span>
            <span className="ind-flecha" aria-hidden="true">→</span>
          </button>
        )}
        <button type="button" className="ind ind-completar" title="Asignadas e iniciadas sin completar"
          onClick={() => veTodo ? _irBuscarConEstados(['ASIGNADO', 'INICIADO'], onNavegar) : onNavegar('mis-visitas')}>
          <span className="ind-num">{num(porCompletar)}</span><span className="ind-rot">Asignadas e iniciadas</span>
          <span className="ind-flecha" aria-hidden="true">→</span>
        </button>
        <div className="ind ind-hecho">
          <span className="ind-num">{num(stats.mesAnterior)}</span><span className="ind-rot">Completadas en {mesAnteriorTxt}</span>
        </div>
        <div className="ind ind-hecho">
          <span className="ind-num">{num(stats.mesActual)}</span><span className="ind-rot">Completadas en {mesActualTxt}</span>
        </div>
      </div>

      {error && <ErrorCarga titulo="No se pudieron cargar las visitas." detalle={error} onReintentar={() => cargar(true)} />}

      {/* ── Barra del área de trabajo: la semana a la izquierda («‹ 14 – 18 de
          diciembre ›», como la maqueta) y, a la derecha, los selectores del
          admin: «Visitas · Audiencias» (nunca mezcladas) y «Todo el equipo ▾»,
          que filtra por inspector o, en Audiencias, por sustanciador. El filtro
          alcanza a la semana y a Atención; a los indicadores no. ── */}
      <div className="home-barra">
        <div className="sv-nav">
          <button className="sv-nav-btn" aria-label="Semana anterior" onClick={() => setOffsetSemana(offsetSemana - 1)}><Icon.ChevronLeft size={16} /></button>
          <span className="sv-rango">{textoRangoSemana(diasSemana, hoyR)}</span>
          <button className="sv-nav-btn" aria-label="Semana siguiente" onClick={() => setOffsetSemana(offsetSemana + 1)}><Icon.ChevronRight size={16} /></button>
          {offsetSemana !== 0 && (
            <button className="sv-hoy" onClick={() => setOffsetSemana(0)}>Hoy</button>
          )}
        </div>
        {veTodo && (
          <div className="home-selectores">
            {puedeAudiencias && (
              <div className="ag-seg ph-seg home-modo" role="group" aria-label="Visitas o audiencias">
                <button type="button" aria-pressed={!enAudiencias} onClick={() => setModo('visitas')}>Visitas</button>
                <button type="button" aria-pressed={enAudiencias} onClick={() => setModo('audiencias')}>Audiencias</button>
              </div>
            )}
            {(!enAudiencias ? inspectores.length > 0 : true) && (
              <select className="home-select" aria-label={enAudiencias ? 'Filtrar por sustanciador' : 'Filtrar por inspector'}
                value={equipoElegido} onChange={(e) => (enAudiencias ? setSustanciador(e.target.value) : setInspector(e.target.value))}>
                <option value="">Todo el equipo</option>
                {opcionesEquipo.map(o => <option key={o.v} value={o.v}>{o.t}</option>)}
              </select>
            )}
          </div>
        )}
      </div>

      {/* ── Semana + Atención: la tarjeta de la semana y, a la derecha, el
          carril de Atención (fijo al bajar); por debajo de 1250 px Atención va
          encima, compacta, y en el celular, plegada si no hay urgentes ── */}
      <div className="home-2col">
      {/* En el celular, Atención va arriba: se pinta antes para que el orden
          del documento sea el mismo que el de la pantalla. */}
      {movil && !cargando && (atencion.length > 0 || (veTodo && inspector)) && (
        <div className="home-al">
          {plegada ? (
            <button type="button" className="home-al-plegada" aria-expanded={false} onClick={irAtencion}>
              <b>Atención</b><span>{atencion.length} por gestionar</span><span aria-hidden="true">›</span>
            </button>
          ) : (
            <AtencionCarril atencion={atencion} mostrarInspector={veTodo && !inspector} inspectores={inspectores}
              abrirFicha={abrirFicha} inspector={inspector} movil plegar={() => setAtencionAbierta(false)} />
          )}
        </div>
      )}

      {/* ── La tarjeta grande de la semana: cada visita se queda en SU día —
          registrar no es visitar, el inspector puede registrar al día
          siguiente, y reubicarla en hoy sería reagendarla. Tocar un bloque
          abre la ficha; lo demás (arrastrar, reordenar, reasignar, Ruta,
          inspecciones con su hora) se conserva. ── */}
      <div className="home-sem">
        <AvisoEspera escalon={escalon} que="las visitas" />
        {enAudiencias && errorAud && (
          <ErrorCarga titulo="No se pudo cargar la agenda de audiencias." detalle={errorAud}
            onReintentar={() => { audLeidaRef.current = 0; setErrorAud(''); setReintAud(reintAud + 1); }} />
        )}
        <SemanaInicio
          cargando={cargando}
          datos={datos}
          esAdmin={veTodo}
          onRecargar={() => cargar(true, true)}
          puedeGestionar={puede('asignar', usuario)}
          miNombre={miNombre}
          inspectores={inspectores}
          onAbrir={abrirFicha}
          onReasignar={puede('asignar', usuario) ? reasignarDesdeSemana : undefined}
          inspector={inspector}
          onInspector={setInspector}
          offset={offsetSemana}
          onOffset={setOffsetSemana}
          onAbrirDia={veTodo ? (f) => _abrirProgramacionEnDia(f, onNavegar) : undefined}
          enAtencion={enAtencion}
          onIrAtencion={irAtencion}
          nAtencion={atencion.length}
          modo={enAudiencias ? 'audiencias' : 'visitas'}
          audienciasPorDia={audienciasPorDia}
          onAbrirAudiencia={abrirAudiencia}
          cargandoAudiencias={cargandoAud}
        />
      </div>

      {/* ── Atención (decisión 2 de la revisión de arquitectura): una sola
          lista, una tarjeta por visita — audiencias a ≤3 días hábiles primero,
          luego lo que lleva ≥5 días sin iniciar o sin completar. La tarjeta
          dice el motivo; en rojo lo urgente y la demora, lo demás en tinta.
          Con un inspector elegido la columna se queda aunque esté vacía: si
          desapareciera, la rejilla saltaría de ancho al cambiar el filtro. */}
      {!movil && !cargando && (atencion.length > 0 || (veTodo && inspector)) && (
        <div className="home-al">
          <AtencionCarril atencion={atencion} mostrarInspector={veTodo && !inspector} inspectores={inspectores}
            abrirFicha={abrirFicha} inspector={inspector} />
        </div>
      )}
      </div>{/* .home-2col */}
    </div>
  );
}

// Lleva la rejilla de la semana a la fecha indicada. Va por evento y no por
// prop porque el offset es estado interno de la semana: subirlo hasta
// HomeScreen solo para esto obligaría a pasarlo por dos componentes que no lo
// usan para nada más.
function irASemana(fecha) {
  const off = offsetSemanaDe(fecha);
  if (off === null) return;
  window.dispatchEvent(new CustomEvent('cu-ir-semana', { detail: { offset: off, fecha: fecha } }));
  const rejilla = document.querySelector('.svi, .sv');
  if (rejilla && rejilla.scrollIntoView) rejilla.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// El carril de Atención: título con el conteo (en rojo solo si hay urgentes) y
// un renglón de texto por visita —el motivo, quién la lleva (equipo) y la
// dirección con el expediente—. Tocar el motivo abre la ficha; una visita
// ajena (supervisor) tampoco ofrece acción aquí: lo que hay que hacer está en
// la ficha. «Ver semana» lleva la semana a su día sin moverla de sitio.
function AtencionCarril({ atencion, mostrarInspector, inspectores, abrirFicha, inspector, movil, plegar }) {
  const hayUrg = atencion.some(a => a.cat === 'urgente');
  return (
    <React.Fragment>
      <div className="al-head">
        <h2 className="home-al-tit">
          Atención
          <span className={'home-al-n' + (hayUrg ? ' urg' : '')}>{atencion.length}</span>
        </h2>
        {movil && plegar && (
          <button type="button" className="home-al-plegar" aria-label="Plegar Atención" onClick={plegar}>‹</button>
        )}
      </div>
      {atencion.length === 0 && (
        <div className="sv-vacio">Nada pendiente de {titleCaseNombre(inspector).split(/\s+/)[0]}</div>
      )}
      {atencion.map((a, i) => (
        <AlertaFila key={a.cat + (a.f._idx || i)} alerta={a} mostrarInspector={mostrarInspector}
          inspectores={inspectores} abrirFicha={abrirFicha} />
      ))}
    </React.Fragment>
  );
}

// Un renglón de Atención. El motivo es el control de teclado (abre la ficha);
// el resto es texto. La etiqueta de quien la lleva usa el color del
// responsable de la semana (colorResponsable).
function AlertaFila({ alerta, mostrarInspector, inspectores, abrirFicha }) {
  const f = alerta.f;
  const t = tarjetaVisita(f, { veTodo: !!mostrarInspector, puede: false });
  const abrir = () => abrirFicha(f);
  const abrirParo = (e) => { e.stopPropagation(); abrir(); };
  const quien = primerVisitador(visitadoresBD(f));
  const color = colorResponsable(quien, inspectores);
  return (
    <article className={'svi-al' + (alerta.cat === 'urgente' ? ' urg' : '')} onClick={abrir}>
      <div className="svi-al-1">
        <button type="button" className="svi-al-motivo" onClick={abrirParo} title="Abrir la ficha">{alerta.motivo}</button>
        {mostrarInspector && (
          <span className={'svi-dueno' + (color < 0 ? '' : ' svi-dueno-' + color)}>
            {quien ? nombreCortoVisita(f) : 'Por asignar'}
          </span>
        )}
      </div>
      <div className="svi-al-2">
        <small className="svi-al-dir">{[t.ubic ? nombrePropio(t.ubic) : '', t.ident.principal].filter(Boolean).join(' · ')}</small>
        {alerta.irSemana && (
          <button type="button" className="tv-enlace" title="Ver en su semana"
            onClick={(e) => { e.stopPropagation(); irASemana(alerta.irSemana); }}>Ver semana</button>
        )}
      </div>
    </article>
  );
}

window.HomeScreen = HomeScreen;
