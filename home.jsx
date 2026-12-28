// ═══════════════════════════════════════════════════════════════
// v6/home.jsx — Pantalla Inicio por rol, con el diseño de la
// maqueta (2026-12-18, decisiones del 2026-12-17; ref/propuesta-inicio-roles.html).
// Tres bloques (revisión de arquitectura 2026-10-27, decisión 2):
//   - Indicadores, en franja delgada: el recorrido de una visita (por realizar
//     → por completar → completadas del mes anterior y del actual)
//   - La tarjeta grande de la semana («Semana · Día», el total, «N por
//     gestionar ›»), con las visitas como bloques de texto que abren la ficha
//     (SemanaInicio, semana-visitas.jsx). El admin cambia entre Visitas y
//     Audiencias y filtra por inspector o sustanciador.
//   - El sustanciador abre sus audiencias y los avisos de sus expedientes.
//     En Visitas recupera los indicadores, la semana y Atención del equipo.
//   - Atención de visitas en un carril a la derecha: audiencia en ≤3 días hábiles, +5
//     días sin iniciar o completar. Una tarjeta por visita, texto nada más.
// En celular el acceso a las audiencias urgentes lleva a su única tarjeta en Atención.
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

// Los procesos se leen en paralelo con la agenda. Una excepción de permisos
// no impide consultar las citas ni los avisos que proceden de visitas.
function useHomeProcesses(enabled, today, visitas) {
  const [data, setData] = useStateH(null);
  const [error, setError] = useStateH('');
  const [attempt, setAttempt] = useStateH(0);
  useEffectH(() => {
    if (!enabled) return;
    let active = true;
    setError('');
    // La copia del equipo primero; el servidor la confirma por detrás.
    let fresh = false;
    copiaProcesos().then(copy => { if (active && copy && !fresh) setData(copy.r); }).catch(() => {});
    listarProcesos({}).then(result => {
      fresh = true;
      if (!active) return;
      if (!result || result.ok === false) throw new Error(result && result.error);
      setData(result);
    }).catch(e => {
      if (active) setError(e.message || 'No se pudieron leer los procesos.');
    });
    return () => { active = false; };
  }, [enabled, attempt]);
  const views = useMemoH(() => enabled && data ? procViews(Object.assign({}, data, { visitas }), today) : [], [enabled, data, today, visitas]);
  return { views, error, loading: enabled && !data && !error, retry: () => setAttempt(n => n + 1) };
}

function HomeScreen({ usuario, onContinuar, onNavegar }) {
  const [datos, setDatos] = useStateH([]);
  const [cargando, setCargando] = useStateH(true);
  const [error, setError] = useStateH('');

  // En Visitas, admin y supervisor ven el equipo. El resto sigue la regla
  // del diligenciador. El supervisor arranca en su propia agenda.
  const veTodo = veTodasLasVisitas(usuario);
  const miNombre = usuario.usuario.toUpperCase();
  // El selector «Visitas · Audiencias» (admin) solo si puede abrir Audiencias.
  const acceso = screenAccess(usuario);
  const puedeAudiencias = veTodo && !!acceso.audiencias;
  const supervisor = usuario.rol === 'SUPERVISOR' && puedeAudiencias;
  const [movil, setMovil] = useStateH(() => {
    try { return window.matchMedia(HOME_MOVIL).matches; } catch (e) { return false; }
  });

  // Filtro de inspector: uno solo para la Semana y para Atención, en la barra
  // común a las dos (no toca los indicadores). Arranca del que la Semana
  // recordaba. La semana visible también vive aquí: su navegación va en esa
  // misma barra.
  const [inspector, setInspector] = useStateH(() => _svPrefs().inspector || '');
  const [offsetSemana, setOffsetSemana] = useSitio('home_semana', () => supervisor ? 0 : (_svPrefs().offset || 0));
  // Admin: «Visitas» (las del equipo) o «Audiencias» (las citas del bloque);
  // nunca mezcladas. Arranca en Visitas. Con Audiencias, el selector «Todo el
  // equipo» filtra por sustanciador.
  const [modoElegido, setModo] = useSitio('home_modo', supervisor ? 'audiencias' : 'visitas');
  const [sustanciador, setSustanciador] = useSitio('home_sus', supervisor ? miNombre : '');
  const modo = puedeAudiencias ? modoElegido : 'visitas';   // le pueden quitar Audiencias con esa vista abierta
  const enAudiencias = modo === 'audiencias';
  const supervisorAgenda = supervisor && enAudiencias;
  const today = formatearFecha(new Date());
  const processes = useHomeProcesses(enAudiencias && acceso.procesos, today, datos);
  const [cupos, setCupos] = useStateH([]);
  const [observaciones, setObservaciones] = useStateH({});
  // Al guardar un resultado o abrir un expediente desde la Lista, se releen los procesos.
  const releerProcesosRef = useRefH(null);
  releerProcesosRef.current = processes.retry;
  useEffectH(() => {
    const releer = () => releerProcesosRef.current();
    window.addEventListener('cu-procesos-cambio', releer);
    return () => window.removeEventListener('cu-procesos-cambio', releer);
  }, []);
  const [cargandoAud, setCargandoAud] = useStateH(supervisor);
  const [errorAud, setErrorAud] = useStateH('');
  const [reintAud, setReintAud] = useStateH(0);
  const audLeidaRef = useRefH(0);
  // En el celular Atención se pliega a un renglón si no hay urgentes,
  // se abre desde «N por gestionar ›» o desde el renglón.
  const [atencionAbierta, setAtencionAbierta] = useSitio('home_atencion', false);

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

  // ── Audiencias del bloque ──
  // Se leen al entrar en «Audiencias» si la copia ya
  // tiene un minuto: lo mismo que lee la pestaña Audiencias (agendaAudiencias
  // con incluirPasadas), y el reparto por día lo hace audienciasSemana.
  useEffectH(() => {
    if (!puedeAudiencias || modo !== 'audiencias') return undefined;
    if (Date.now() - audLeidaRef.current < HOME_AUD_TTL) return undefined;
    let vivo = true;
    setCargandoAud(true);
    // La misma copia de la pestaña Audiencias: se ve al instante y se confirma por detrás.
    const clave = hearingCacheKey(usuario), copia = _auLeerCopia(clave);
    if (copia && copia.cupos) { setCupos(copia.cupos); setObservaciones(copia.observaciones || {}); setCargandoAud(false); }
    agendaAudiencias({ incluirPasadas: true, firma: copia && copia.firma })
      .then((r) => {
        if (!vivo) return;
        if (!r || r.ok === false) throw new Error(r && r.error);
        if (r.sinCambios) { setErrorAud(''); audLeidaRef.current = Date.now(); return; }
        _auGuardarCopia(clave, r);
        setCupos(r.cupos || []);
        setObservaciones(r.observaciones || {});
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
  const atencion = useMemoH(() => supervisorAgenda ? [] : atencionInicio(datos, { veTodo, miNombre, inspector }),
    [supervisorAgenda, datos, veTodo, miNombre, inspector]);
  const pending = supervisorAgenda && (cargando || cargandoAud || processes.loading);
  const notices = useMemoH(() => supervisorAgenda && !pending ? avisosSustanciador({
    procesos: processes.views, audiencias: cupos, visitas: datos, sustanciador, hoy: today
  }) : [], [supervisorAgenda, pending, processes.views, cupos, datos, sustanciador, today]);
  // _idx → el aviso de Atención, para la línea del bloque (y para saber si está).
  const enAtencion = useMemoH(() => new Map(atencion.map(a => [a.f._idx, a])), [atencion]);
  // Una apelación también puede ser urgente, pero no es una audiencia.
  const urgentHearings = supervisorAgenda
    ? notices.filter(a => a.nivel === 'urgente' && a.tipo === 'faltaActaInforme').length
    : atencion.filter(a => a.cat === 'urgente').length;
  const hayUrgentes = urgentHearings > 0;

  // Inspectores activos para el selector «Todo el equipo». Misma fuente
  // que Buscar (USUARIOS vía listarInspectoresActivos, cacheado 60 s): sacar
  // los nombres de las filas mostraría gente que ya no trabaja aquí.
  const [inspectores, setInspectores] = useStateH([]);
  useEffectH(() => {
    if (!veTodo) return;
    listarInspectoresActivos()
      // Solo quienes hacen visitas («Recibe visitas» en Equipo), como la Agenda y
      // «Asignar a». Un filtro guardado de alguien que ya no está se quita.
      .then(l => {
        const nombres = inspectoresAsignables(l).map(u => u.nombre);
        setInspectores(nombres);
        setInspector(actual => !actual || !nombres.length || nombres.includes(actual) ? actual : '');
      })
      .catch(() => {});
  }, [veTodo]);
  // Con Audiencias, el selector filtra por sustanciador: los tres del
  // despacho, tengan o no citas.
  const equipoAud = useEquipoAudiencias();
  const sustanciadores = useMemoH(() => procSustanciadoresAudiencias(cupos), [cupos, equipoAud]);

  // La semana visible (para repartir las audiencias por día).
  const diasSemana = useMemoH(() => rangoSemana(new Date(), offsetSemana).dias, [offsetSemana]);
  const indiceAud = useMemoH(() => (enAudiencias && !processes.loading && !processes.error ? procIndiceCitas(processes.views) : null),
    [enAudiencias, processes.views, processes.loading, processes.error]);
  // La semana y su Lista parten de las mismas citas, incluidas las actuaciones del período.
  const filasAud = useMemoH(() => (enAudiencias ? conExpedienteDelCaso(datos) : []), [enAudiencias, datos]);
  const rowsAud = useMemoH(() => {
    if (!enAudiencias) return [];
    const dates = diasSemana.map(formatearFecha);
    const accionante = accionantesAudiencias(filasAud, indiceAud, usuario);
    const week = procSupervisorWeek(filasAud, cupos, diasSemana, processes.views, sustanciador);
    const base = _renglonesHojaAudiencias(week.map((day, i) => ({
      fecha: dates[i], citas: day.map(r => ({ ...r, accionante: accionante(r) }))
    })));
    return procHearingRows(processes.views, today, base, { user: usuario, sustanciador, days: new Set(dates), owners: sustanciadores.map(s => s.nombre) });
  }, [enAudiencias, diasSemana, filasAud, cupos, processes.views, sustanciador, indiceAud, usuario, today, sustanciadores]);
  const audienciasPorDia = useMemoH(() => diasSemana.map(day => {
    const date = formatearFecha(day);
    return rowsAud.filter(row => row.fecha === date);
  }), [diasSemana, rowsAud]);

  // Los que tienen cita y los sustanciadores de hoy, no los nombres viejos de los procesos.
  const otherOwners = useMemoH(() => {
    if (!supervisorAgenda) return [];
    const names = [];
    for (const name of [...sustanciadores.map(s => s.nombre), ...PROC_SUSTANCIADORES]) {
      if (name && !procMatchesSupervisor(miNombre, name) && !names.some(n => procMatchesSupervisor(n, name))) names.push(name);
    }
    return names.sort((a, b) => a.localeCompare(b, 'es'));
  }, [supervisorAgenda, sustanciadores, miNombre, equipoAud]);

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
    if (cita.proceso) return onNavegar('audiencias', { cita: procCitaDeRenglon(cita) });
    const r = resumenAudiencia(cita);
    if (r.idCupo) return onNavegar('audiencias', r.idCupo);
    if (cita && cita.fila) return abrirFicha(cita.fila);
    onNavegar('audiencias');
  }
  // «N por gestionar ›» lleva a Atención: en el celular lo abre si estaba
  // plegado y en todas las medidas lo trae a la vista.
  function irAtencion() {
    setAtencionAbierta(true);
    // Esperar a que se monte el título al desplegar el carril.
    requestAnimationFrame(() => {
      const target = document.querySelector(movil ? '.home-al-tit' : '.home-al');
      if (!target) return;
      if (movil) target.focus({ preventScroll: true });
      target.scrollIntoView({ block: movil ? 'start' : 'nearest', behavior: 'smooth' });
    });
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
  // El celular pliega Atención a un renglón cuando no hay urgentes (con un
  // inspector elegido y nada pendiente no hay nada que plegar: se dice).
  const plegada = movil && !hayUrgentes && !atencionAbierta && atencion.length > 0;
  const owners = sustanciadores.map(s => s.nombre);
  const options = enAudiencias
    ? [
      ...(supervisorAgenda ? [{ key: miNombre, text: 'Mis audiencias' }] : []),
      { key: '', text: 'Todas' },
      ...(supervisorAgenda ? otherOwners.map(name => ({ key: name, name }))
        : sustanciadores.map(s => ({ key: s.norm, name: s.nombre }))),
    ]
    : [{ key: '', text: 'Todo el equipo' }, ...inspectores.map(name => ({ key: name, name }))];
  const modes = supervisor ? ['audiencias', 'visitas'] : ['visitas', 'audiencias'];

  const selectorsRef = useRefH(null);
  useEffectH(() => {
    if (!movil || !selectorsRef.current) return;
    const row = selectorsRef.current.querySelector('.person-filter');
    if (!row) return;
    // Desplazar solo la fila para que la página no salte al restaurar la selección.
    const reveal = () => {
      const selected = row.querySelector('[aria-pressed="true"]');
      if (!selected) return;
      const box = row.getBoundingClientRect();
      const item = selected.getBoundingClientRect();
      if (item.left < box.left + 3) row.scrollLeft += item.left - box.left - 3;
      else if (item.right > box.right - 3) row.scrollLeft += item.right - box.right + 3;
    };
    reveal();
    window.addEventListener('resize', reveal);
    return () => window.removeEventListener('resize', reveal);
  }, [movil, enAudiencias, inspector, sustanciador, inspectores, sustanciadores, otherOwners]);

  const attention = supervisorAgenda ? (
    <SupervisorAttention key={sustanciador} notices={notices} slots={cupos}
      visits={datos} loading={pending} incomplete={error || errorAud} processes={processes}
      mobile={movil} showOwner={!sustanciador} expanded={atencionAbierta} onExpand={irAtencion}
      onCollapse={() => setAtencionAbierta(false)} onVisit={abrirFicha} onNavigate={onNavegar} />
  ) : !cargando && (atencion.length > 0 || (veTodo && inspector)) ? (
    <div className="home-al">
      {plegada ? (
        <button type="button" className="home-al-plegada" aria-expanded={false} onClick={irAtencion}>
          <b>Atención</b><span>{atencion.length} por gestionar</span><span aria-hidden="true">›</span>
        </button>
      ) : (
        <AtencionCarril atencion={atencion} datos={datos}
          onReasignar={puede('asignar', usuario) ? reasignarDesdeSemana : undefined} mostrarInspector={veTodo && !inspector} inspectores={inspectores}
          abrirFicha={abrirFicha} inspector={inspector} movil={movil} plegar={() => setAtencionAbierta(false)} />
      )}
    </div>
  ) : null;

  return (
    <div className={'pantalla activa pad-bottom home-pantalla' + (supervisorAgenda ? ' home-supervisor' : supervisor ? ' home-supervisor-visits' : '')}>
      {/* ── Título y fecha en un renglón (el «Actualizar» global vive en la
          barra superior de app.jsx desde E3) ── */}
      <div className="titulo-fijo home-cab" ref={cabRef}>
        <div className="page-title">Inicio</div>
        <span className="home-fecha">{fechaHoy.charAt(0).toUpperCase() + fechaHoy.slice(1)}</span>
      </div>

      {movil && attention && urgentHearings > 0 && (
        <button type="button" className="home-urg" onClick={irAtencion}>
          Ver {pluralEs(urgentHearings, 'audiencia urgente', 'audiencias urgentes')}
          <Icon.Chevron size={16} />
        </button>
      )}

      {/* Solo si dejaron de bajar las PQR (admin.jsx) */}
      {usuario.rol === 'ADMIN' && <GestorAcceso soloAviso />}

      {/* ── Indicadores: el recorrido de una visita. «Pendientes» es lo que
          no tiene inspector, así que solo lo ve quien ve todas las visitas.
          Sin «Mes anterior/actual»: el rótulo ya nombra el mes. Los que abren
          Buscar muestran una flecha al pasar el ratón. ── */}
      {!supervisorAgenda && <div className={'ind-fila' + (veTodo ? '' : ' ind-3')}>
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
      </div>}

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
          <div className="home-selectores" ref={selectorsRef}>
            {puedeAudiencias && (
              <div className="ag-seg ph-seg home-modo" role="group" aria-label="Visitas o audiencias">
                {modes.map(mode => (
                  <button key={mode} type="button" aria-pressed={modo === mode}
                    onClick={() => { setModo(mode); if (supervisor) setAtencionAbierta(false); }}>
                    {mode === 'visitas' ? 'Visitas' : 'Audiencias'}
                  </button>
                ))}
              </div>
            )}
            {(enAudiencias || inspectores.length > 0) && (
              <PersonFilter label={enAudiencias ? 'Filtrar por sustanciador' : 'Filtrar por inspector'}
                value={enAudiencias ? sustanciador : inspector} options={options}
                people={enAudiencias ? owners : inspectores}
                onChange={key => {
                  if (enAudiencias) setSustanciador(key);
                  else setInspector(key);
                  setAtencionAbierta(false);
                }} />
            )}
          </div>
        )}
      </div>

      {/* Una sola lista después de los días conserva el orden de tabulación móvil. */}
      <div className="home-2col">

      {/* ── La tarjeta grande de la semana: cada visita se queda en SU día —
          registrar no es visitar, el inspector puede registrar al día
          siguiente, y reubicarla en hoy sería reagendarla. Tocar un bloque
          abre la ficha; lo demás (arrastrar, reordenar, reasignar, Ruta,
          inspecciones con su hora) se conserva. ── */}
      <div className="home-sem">
        <AvisoEspera escalon={escalon} que="las visitas" />
        {enAudiencias && processes.loading && <p className="au-copia" role="status">Consultando audiencias anteriores…</p>}
        {enAudiencias && processes.error && !errorAud && <p className="au-copia" role="alert">No se pudieron actualizar las audiencias anteriores.
          <button type="button" className="btn-neutro" onClick={processes.retry}>Reintentar</button></p>}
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
          onAbrirDia={acceso.agenda ? (f) => _abrirProgramacionEnDia(f, onNavegar) : undefined}
          enAtencion={enAtencion}
          onIrAtencion={irAtencion}
          nAtencion={supervisorAgenda ? (pending ? null : notices.length) : atencion.length}
          supervisorAgenda={supervisorAgenda}
          showOwner={!sustanciador} owners={owners}
          modo={enAudiencias ? 'audiencias' : 'visitas'}
          audienciasPorDia={audienciasPorDia}
          onAbrirAudiencia={acceso.audiencias ? abrirAudiencia : null}
          cargandoAudiencias={cargandoAud}
          listaAudiencias={enAudiencias ? (
            <ListaAudienciasLA onNavegar={onNavegar} rows={rowsAud} filas={filasAud} people={owners} hoyTxt={today} indice={indiceAud}
              onAbrir={r => abrirAudiencia(r)} puedeAbrir={() => acceso.audiencias}
              puedeAnotar={puede('procesosGestionar', usuario)}
              observaciones={observaciones} puedeObs={puede('observaciones', usuario)}
              onObsGuardada={(id, o) => setObservaciones(prev => ({ ...prev, [id]: o }))}
              vacio="No hay audiencias esta semana." />
          ) : null}
        />
      </div>

      {attention}
      </div>{/* .home-2col */}
    </div>
  );
}

// La prioridad y el orden vienen de avisosSustanciador. Se resuelve la
// referencia de origen para mostrar el caso y abrir la ficha correspondiente.
function SupervisorAttention({ notices, slots, visits, loading, incomplete, processes,
  mobile, showOwner, expanded, onExpand, onCollapse, onVisit, onNavigate }) {
  const { views } = processes;
  const index = useMemoH(() => ({
    process: new Map(views.map(v => [v.id, v])),
    slot: new Map(slots.map(c => [c.idCupo, c])),
    visit: new Map(visits.filter(f => f.ID_VISITA).map(f => [String(f.ID_VISITA).trim(), f])),
    row: new Map(visits.map(f => [f._idx, f]))
  }), [views, slots, visits]);
  const urgentCount = notices.filter(a => a.nivel === 'urgente').length;
  const partial = incomplete || processes.error;
  const folded = mobile && !expanded && !urgentCount && !loading && !partial;

  if (folded) return (
    <div className="home-al">
      <button type="button" className="home-al-plegada" aria-expanded={false} onClick={onExpand} disabled={!notices.length}>
        <b>Atención</b><span>{notices.length ? notices.length + ' por gestionar' : 'Sin pendientes'}</span>
        {!!notices.length && <span aria-hidden="true">›</span>}
      </button>
    </div>
  );

  return (
    <aside className="home-al" aria-label="Atención" aria-busy={loading}>
      <div className="al-head">
        <h2 className="home-al-tit" tabIndex={-1}>Atención <span className="home-al-n">{loading ? '—' : notices.length}</span></h2>
        {mobile && expanded && !urgentCount && !partial && (
          <button type="button" className="home-al-plegar" aria-label="Plegar Atención" onClick={onCollapse}>‹</button>
        )}
      </div>
      {processes.error && <ErrorCarga compacto titulo="No se pudieron leer los procesos."
        detalle={processes.error} onReintentar={processes.retry} />}
      {loading ? <div className="sv-vacio">Cargando avisos…</div> : (
        <React.Fragment>
          {!notices.length && <div className="sv-vacio">{partial ? 'Faltan datos para revisar los avisos.' : 'Sin pendientes'}</div>}
          {notices.map(notice => {
            const { ref } = notice;
            const view = ref.idProceso && index.process.get(ref.idProceso);
            const slot = ref.idCupo && index.slot.get(ref.idCupo);
            const visit = index.visit.get(ref.idVisita) || (ref.fila != null && index.row.get(ref.fila));
            const owner = view ? view.sus : slot ? slot.sustanciador : visit && String(visit.INSPECCION_DECRETADA || '').split(' · ')[1];
            const parts = view ? [view.carpeta && procTitulo(view), view.rad || view.dir || view.numOrden] : [
              slot && slot.hora && horaBonitaAudiencias(slot.hora),
              slot && slot.expediente && slot.expediente !== 'NUEVO' && 'Exp. ' + slot.expediente,
              (slot && (slot.radicado || slot.ordenPolicia)) || (visit && (visit.RADICADO || visit['DIRECCION INFRACCION']))
            ];
            const label = parts.filter(Boolean).join(' · ');
            const open = () => {
              if (ref.idProceso) onNavigate('procesos', ref.idProceso);
              else if (ref.idCupo) onNavigate('audiencias', String(ref.idCupo));
              else if (visit) onVisit(visit);
            };
            return (
              <div className="home-notice" key={notice.tipo + JSON.stringify(ref)}>
                <button type="button" className="home-notice-main" onClick={open}>
                  {notice.nivel === 'urgente' && <b className="home-urgent">Urgente</b>}
                  <strong>{notice.texto}</strong>
                  <span>{label}</span>
                  {showOwner && owner && <span>{titleCaseNombre(procNombreCorto(owner))}</span>}
                </button>
                {ref.idCupo && visit && <button type="button" className="home-notice-link"
                  aria-label={'Ver visita de ' + label} onClick={() => onVisit(visit)}>Ver visita ›</button>}
              </div>
            );
          })}
        </React.Fragment>
      )}
    </aside>
  );
}

// El carril de Atención: título con el conteo (en rojo solo si hay urgentes) y
// un renglón de texto por visita —el motivo, quién la lleva (equipo) y la
// dirección con el expediente—. Tocar el motivo abre la ficha; una visita
// ajena (supervisor) tampoco ofrece acción aquí: lo que hay que hacer está en
// la ficha. «Reprogramar» (2026-12-28, en lugar de «Ver semana», que solo movía el
// calendario): quien asigna le da otro día u otra persona a la que sigue sin iniciar.
function AtencionCarril({ atencion, datos, onReasignar, mostrarInspector, inspectores, abrirFicha, inspector, movil, plegar }) {
  const hayUrg = atencion.some(a => a.cat === 'urgente');
  return (
    <React.Fragment>
      <div className="al-head">
        <h2 className="home-al-tit" tabIndex={-1}>
          Atención
          <span className={'home-al-n' + (hayUrg ? ' urg' : '')}>{atencion.length}</span>
        </h2>
        {movil && plegar && !hayUrg && atencion.length > 0 && (
          <button type="button" className="home-al-plegar" aria-label="Plegar Atención" onClick={plegar}>‹</button>
        )}
      </div>
      {atencion.length === 0 && (
        <div className="sv-vacio">Nada pendiente de {titleCaseNombre(inspector).split(/\s+/)[0]}</div>
      )}
      {atencion.map((a, i) => (
        <AlertaFila key={a.cat + (a.f._idx || i)} alerta={a} mostrarInspector={mostrarInspector}
          inspectores={inspectores} abrirFicha={abrirFicha} datos={datos} onReasignar={onReasignar} />
      ))}
    </React.Fragment>
  );
}

// Un renglón de Atención. El motivo es el control de teclado (abre la ficha);
// el resto es texto. La etiqueta de quien la lleva usa el color del
// responsable de la semana (colorResponsable).
function AlertaFila({ alerta, datos, onReasignar, mostrarInspector, inspectores, abrirFicha }) {
  const [abierto, setAbierto] = useStateH(false);
  const [ocupada, setOcupada] = useStateH(false);
  const f = alerta.f;
  // La hora de una inspección al lugar se cambia en su hoja, no aquí (como en la semana).
  const puedeMover = !!onReasignar && alerta.cat === 'sinIniciar' && !esInspeccionLugar(f) && !!(inspectores && inspectores.length);
  async function reasignar(fila, nombre, fv, fecha, _exp, rules) {
    setOcupada(true);
    const hecho = await onReasignar(fila, nombre, fv, fecha, datos, rules);
    setOcupada(false);
    if (hecho) setAbierto(false);
  }
  const t = tarjetaVisita(f, { veTodo: !!mostrarInspector, puede: false });
  const abrir = () => abrirFicha(f);
  const abrirParo = (e) => { e.stopPropagation(); abrir(); };
  const quien = primerVisitador(visitadoresBD(f));
  const color = colorResponsable(quien, inspectores);
  return (
    <React.Fragment>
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
        {puedeMover && (
          <button type="button" className="tv-enlace" aria-expanded={abierto} disabled={ocupada}
            aria-label={'Reprogramar ' + queVisita(f)}
            onClick={(e) => { e.stopPropagation(); setAbierto(!abierto); }}>{abierto ? 'Cerrar' : 'Reprogramar'}</button>
        )}
      </div>
    </article>
    {puedeMover && abierto && (
      <div className="svi-al-panel">
        <PanelSeleccionInspector f={f} busy={ocupada} abierto rows={datos}
          inspectores={inspectores.map(x => ({ nombre: x, recibeVisitas: true }))} accion="asignar" conFecha onAsignar={reasignar} />
      </div>
    )}
    </React.Fragment>
  );
}

window.HomeScreen = HomeScreen;
