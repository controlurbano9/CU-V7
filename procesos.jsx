// ═══════════════════════════════════════════════════════════════
// procesos.jsx — Pestaña «Procesos» (2026-12-15)
// Base de procesos, audiencias y consecutivo del despacho, en la app.
// Maqueta aprobada: propuesta-procesos.html (no versionada). Backend:
// procesos_hojas.js / procesos_reglas.js (PROYECTO CODE), Sheet aparte.
//
// Solo admin y supervisores, solo en escritorio. La lógica pura (vista de las
// filas del backend, avisos, qué se guarda y qué falta) vive en
// procesos-logica.js (`procVista`, `procAvisos`, `procPlan`…): aquí solo se pinta.
// Cada proceso conserva una sola orden desde su apertura.
//
// Rediseño 2026-12-22 (maqueta propuesta-procesos-v2.html, docs/PROPUESTA_2026-12-22_procesos-rediseno.md):
// se entra en «Procesos»; «Remitidos» y «Sin infracción» son «Otras consultas», de solo lectura. La ficha
// es para leer: el caso a la izquierda y una etapa por renglón a la derecha, que se abre ahí mismo.
// ═══════════════════════════════════════════════════════════════
const { useState: useStatePRC, useEffect: useEffectPRC, useRef: useRefPRC, useMemo: useMemoPRC } = React;

const PRC_RES_REPO = ['Confirma la decisión', 'Revoca la decisión', 'Modifica la decisión'];
const PRC_TIPO_ABRIR = [
  ['Proceso', 'Se abre expediente', 'Lleva carpeta y N° de orden', 'Crear expediente'],
  ['Sin infracción', 'Sin infracción', 'Se responde al quejoso sin abrir proceso', 'Registrar sin infracción'],
  ['Remitido', 'Se remite', 'A otra dependencia (Espacio Público, otra inspección…)', 'Registrar remisión'],
];

function _prcHoy() { const d = new Date(); d.setHours(12, 0, 0, 0); return d; }
function _prcEsFechaPh(ph) { return ph === 'dd/mm/aaaa'; }
// 8 dígitos se vuelven dd/mm/aaaa al teclear; d/m/aaaa se completa al salir.
function _prcMascara(v, insertando) {
  if (/^\d{8}$/.test(v)) return v.slice(0, 2) + '/' + v.slice(2, 4) + '/' + v.slice(4);
  if (insertando && /^(\d{2}|\d{2}\/\d{2})$/.test(v)) return v + '/';
  return v;
}
function _prcCompletar(v) {
  const m = String(v || '').trim().match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
  return m ? m[1].padStart(2, '0') + '/' + m[2].padStart(2, '0') + '/' + m[3] : v;
}
function _prcCopiaPer(v) {
  const una = x => ({ id: x.id || '', nombre: x.nombre || '', doc: x.doc || '', tp: x.tp || '', tel: x.tel || '', dir: x.dir || '', correo: x.correo || '',
    apo: x.apo ? { id: x.apo.id || '', nombre: x.apo.nombre || '', doc: x.apo.doc || '', tp: x.apo.tp || '', tel: x.apo.tel || '', correo: x.apo.correo || '' } : null });
  return { q: (v.quejosos || []).map(una), i: (v.infractores || []).map(una) };
}
// Resultado + detalle de una actuación, sin repetir el resultado si el detalle ya lo trae («Resultado: …»).
function _prcDetalleRec(r) {
  const res = r.resultado && !/resultado:/i.test(r.detalle || '') ? r.resultado : '';
  return [res, r.detalle === r.hora ? '' : r.detalle].filter(Boolean).join(' · ');
}
function _prcByline(name) { return /^IMPORTACI[OÓ]N$/i.test(name || '') ? 'Registro importado' : 'Registró ' + _prcProp(name); }
// Acta e informe de una visita de la app.
function DocsVisitaPRC({ r }) {
  if (!r.acta && !r.informe) return null;
  return <small className="r-docs">{r.acta && <a href={r.acta} target="_blank" rel="noopener noreferrer">Acta</a>}
    {r.informe && <a href={r.informe} target="_blank" rel="noopener noreferrer">Informe</a>}</small>;
}
function _prcActLabel(record) { return 'Acta' + (record.numero ? ' N° ' + record.numero : '') + (record.fecha ? ' del ' + record.fecha : ''); }
// 'lun 14/12/2026 · 9:00 · Víctor'
function _prcAudDec(x) { return [procCorta(x.fecha), x.hora, x.sus && _prcProp(x.sus)].filter(Boolean).join(' · '); }
function _prcFolder(location) {
  if (!location) return 'Carpeta sin ubicación';
  if (/^no está en el archivo$/i.test(location)) return 'Carpeta fuera del archivo';
  if (/^archivo$/i.test(location)) return 'Carpeta en Archivo';
  return location === 'Apelación' ? 'Carpeta en Apelación' : 'Carpeta con ' + location;
}
// `tipo` es la vista: Proceso al entrar; los otros dos, desde «Otras consultas».
const PRC_EMPTY_FILTERS = { tipo: 'Proceso', estado: '', aviso: false, audiencia: false, sus: '', carpeta: '', revisar: false };
// Los botones dicen lo que hacen; dónde está la carpeta va como texto junto a «Mover carpeta».
function _prcDonde(location) {
  if (!location) return 'Carpeta sin ubicación';
  if (/^no está en el archivo$/i.test(location)) return 'No está en el archivo';
  return /^(archivo|apelación)$/i.test(location) ? 'En ' + location : 'La tiene ' + location;
}
const PRC_CONSULTAS = [['Sin infracción', 'Sin infracción'], ['Remitido', 'Remitidos']];
const PRC_TRAMO = 100;   // renglones que se pintan de a una vez: son más de 2.500 procesos
function _prcCopiar(txt) { try { navigator.clipboard && navigator.clipboard.writeText(txt); } catch (e) { /* nada */ } }
// «de hoy a las 10:20 a. m.» / «del 21/12/2026»: la hora de la copia que se ve.
function _prcCuando(ts) {
  const d = new Date(ts || 0), hoy = new Date();
  if (!ts) return 'guardados en este equipo';
  return d.toDateString() === hoy.toDateString()
    ? 'de hoy a las ' + d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })
    : 'del ' + formatearFecha(d);
}
function _prcNombre(x) { return typeof x === 'string' ? x : (x && (x.nombre || x.NOMBRE)) || ''; }
// Nombre propio corto para listas («VICTOR HUGO …» → «Victor Hugo …»)
function _prcProp(s) { return typeof nombrePropio === 'function' ? nombrePropio(s) : s; }

// ─────────────────────────────────────────────────────────────
// Pantalla
// ─────────────────────────────────────────────────────────────
// La respuesta de listarProcesos con las visitas de la base (las de más de 3 años incluidas): de ahí salen los
// reiterados, las visitas y las inspecciones de cada caso. Si no se pueden leer, el resto sigue igual.
async function procesosConVisitas(pedido) {
  const [r, bd] = await Promise.all([pedido, leerVisitas().catch(() => null)]);
  return bd && Array.isArray(bd.datos) ? Object.assign({}, r, { visitas: bd.datos.concat(bd.noCompetencia || []) }) : r;
}

// Quien llega a un caso desde otra pantalla vuelve a ella como la dejó (2026-12-23).
const PRC_VOLVER = { audiencias: 'Audiencias', home: 'Inicio', buscar: 'Buscar', agenda: 'Agenda de visitas', 'mis-visitas': 'Mis visitas', tablero: 'Tablero' };

// Hasta aquí la lista y el caso no caben lado a lado: se ve uno o el otro.
const PRC_ANGOSTA = '(max-width: 1199px)';

function ProcesosScreen({ usuario, target, desde, onNavegar }) {
  const [volverA] = useSitio('prc_volver', target && PRC_VOLVER[desde] || '');
  const manage = puede('procesosGestionar', usuario);
  const canMove = puede('carpetas', usuario);   // quien lleva el archivo: mueve la carpeta sin editar (2026-12-23)
  const openSlot = screenAccess(usuario).audiencias && onNavegar
    ? id => onNavegar('audiencias', id) : null;
  const [datos, setDatos] = useStatePRC(null);
  const [error, setError] = useStatePRC('');
  const [cargando, setCargando] = useStatePRC(false);
  const [sel, setSel] = useSitio('prc_sel', target || null);
  const [q, setQ] = useSitio('prc_q', '');
  const [filtro, setFiltro] = useSitio('prc_filtro', PRC_EMPTY_FILTERS);
  const [orden, setOrden] = useSitio('prc_orden', 'num');
  const [tope, setTope] = useSitio('prc_tope', PRC_TRAMO);
  const [verFiltros, setVerFiltros] = useStatePRC(false);
  const [etapaInicial, setEtapaInicial] = useStatePRC(null);   // { id, etapa } al seguir con la siguiente audiencia
  const [restore, setRestore] = useSitio('prc_antes', null);
  const [destination, setDestination] = useStatePRC(target ? { id: target } : null);
  const listRef = useRefPRC(null);
  const position = useSitioRef('prc_pos', 0);
  const aMano = useSitioRef('prc_mano', false);   // la lista se ocultó al tocar un caso (celular)
  const topeVuelta = useRefPRC(0), entrando = useRefPRC(true);
  const requestId = useRefPRC(0);
  const procesosRef = useSitioRef('prc_consulta', null);   // cómo estaba «Procesos» al salir a otra consulta
  const [listaOculta, setListaOculta] = useSitio('prc_oculta', !!target);
  const [borr, setBorr] = useStatePRC({});
  const [tocados, setTocados] = useStatePRC({});
  const [nuevaAud, setNuevaAud] = useStatePRC(null);   // «Programar nueva audiencia»: { caso, origen }
  const [preventiva, setPreventiva] = useStatePRC(null);   // el caso de la orden preventiva
  // «Programar inspección»: { idProceso, cita, fila, suyas, visitas }. Se queda con las visitas que había al abrirla: si
  // llega la inspección de otra persona, el servidor avisa en vez de cambiarla.
  const [inspeccion, setInspeccion] = useStatePRC(null);
  const [inspNueva, setInspNueva] = useStatePRC(null);     // la recién programada, hasta que vuelvan las visitas
  const [hoja, setHoja] = useStatePRC(null);       // { tipo: 'abrir'|'suelto'|'mover', ... }
  const [aviso, setAviso] = useStatePRC('');
  const [guardando, setGuardando] = useStatePRC(false);
  const [guardandoId, setGuardandoId] = useStatePRC('');
  const [team, setTeam] = useStatePRC([]);
  const personasEquipo = useMemoPRC(() => team.map(_prcNombre).filter(Boolean).map(_prcProp), [team]);
  // La copia del equipo se ve al instante mientras el servidor confirma. `copiaTs`:
  // cuándo se confirmó lo que se ve, hasta que esta entrada lo confirme de nuevo.
  const [copiaTs, setCopiaTs] = useStatePRC(0);
  const [confirmado, setConfirmado] = useStatePRC(false);
  const escalon = useEscalera(cargando && !datos);
  const hoy = useMemoPRC(_prcHoy, []);

  async function cargar(primera) {
    const request = ++requestId.current;
    setCargando(true);
    try {
      const copia = primera && typeof copiaProcesos === 'function' ? await copiaProcesos() : null;
      if (request !== requestId.current) return;
      if (copia) { setDatos(copia.r); setCopiaTs(copia.ts); }
      const r = await listarProcesos();
      if (request !== requestId.current) return;
      if (!r || r.ok === false || !r.procesos) throw new Error((r && r.error) || 'No se pudieron leer los procesos.');
      setDatos(r); setConfirmado(true);
      setError(''); setCargando(false);
      return r;
    } catch (e) { if (request === requestId.current) setError(e.message || String(e)); }
    if (request === requestId.current) setCargando(false);
    return null;
  }
  useEffectPRC(() => { cargar(true); }, []);   // «true»: la primera vez enseña la copia
  useEffectPRC(() => {
    if (typeof listarInspectoresActivos !== 'function') return;
    const updateTeam = list => setTeam(list || []);
    listarInspectoresActivos({ onActualizado: updateTeam }).then(updateTeam).catch(() => {});
  }, []);
  useEffectPRC(() => { if (!aviso) return; const t = setTimeout(() => setAviso(''), 3500); return () => clearTimeout(t); }, [aviso]);

  // null = leyendo · false = no se pudieron leer (la ficha lo dice).
  const [visitas, setVisitas] = useStatePRC(null);
  function leerBase(forzar) {
    return leerVisitas(forzar === true ? { forzar: true } : undefined).then(x => {
      if (!x || !Array.isArray(x.datos)) throw new Error();
      setVisitas(x.datos.concat(x.noCompetencia || []));
      if (forzar === true) setInspNueva(null);
    }).catch(() => setVisitas(v => v || false));
  }
  useEffectPRC(() => { leerBase(); return suscribirVisitas(() => leerBase()); }, []);
  const vistas = useMemoPRC(() => procViews(datos && Object.assign({}, datos, { visitas: visitas || [] }), hoy), [datos, visitas, hoy]);
  // Números del libro sin expediente (las suspensiones, sobre todo): los da listarProcesos con clave ''.
  const sueltas = useMemoPRC(() => (datos && datos.actuaciones && datos.actuaciones['']) || [], [datos]);
  const equipoAud = useEquipoAudiencias();
  const sustanciadores = useMemoPRC(() => PROC_SUSTANCIADORES.map(_prcProp), [equipoAud]);
  const alerts = useMemoPRC(() => new Map(vistas.map(v => [v.id, procSortedAlerts(v, hoy)])), [vistas, hoy]);
  const lugares = useMemoPRC(() => procLugaresCarpeta(vistas, personasEquipo), [vistas, personasEquipo]);
  const opcionesCarpeta = useMemoPRC(() => procOpcionesCarpeta(vistas.filter(v => v.tipo === filtro.tipo), lugares, personasEquipo), [vistas, lugares, personasEquipo, filtro.tipo]);
  const visibles = useMemoPRC(() => procOrdenar(
    // Al buscar no cuentan los filtros: quien escribe un expediente lo quiere encontrar esté como esté.
    procFiltrar(vistas, q.trim() ? { q, tipo: filtro.tipo } : filtro, hoy, lugares), { q, orden, alerts }, hoy),
    [vistas, q, filtro, orden, alerts, hoy, lugares]);
  const deLaVista = useMemoPRC(() => vistas.filter(v => v.tipo === filtro.tipo).length, [vistas, filtro.tipo]);
  // Al buscar en Procesos, lo que está en las otras consultas se ofrece al pie de la lista.
  const enOtras = useMemoPRC(() => (q.trim() && filtro.tipo === 'Proceso'
    ? PRC_CONSULTAS.map(([tipo, nombre]) => [tipo, nombre, procFiltrar(vistas, { q, tipo }, hoy).length]).filter(x => x[2]) : []), [vistas, q, filtro.tipo, hoy]);
  // Casos con datos del Excel por revisar (PENDIENTES_IMPORTACION): el conteo del filtro y la marca de la lista.
  const porRevisar = vistas.filter(v => v.revisar > 0).length;
  const actual = procVisibleCase(visibles, sel);
  const vistoRef = useSitioRef('prc_visto', null);   // el que se ve, para volver a él al recargar
  React.useEffect(() => { if (actual) vistoRef.current = actual.id; }, [actual, vistoRef]);
  const plans = useMemoPRC(() => {
    const result = new Map();
    for (const v of vistas) if (borr[v.id]) result.set(v.id, procPlan(v, borr[v.id], hoy));
    return result;
  }, [vistas, borr, hoy]);
  const dirty = id => plans.get(id)?.hay;
  const b = borr[actual?.id] || { otros: [] };
  const filters = q.trim() ? [q.trim()] : [filtro.estado, filtro.sus, filtro.aviso && 'Con aviso', filtro.audiencia && 'Audiencia sin resultado',
    filtro.revisar && 'Con datos por revisar', filtro.carpeta && _prcFolder(filtro.carpeta)].filter(Boolean);
  const consulta = filtro.tipo !== 'Proceso';
  function clearFilters() {
    setQ(''); setFiltro(f => ({ ...PRC_EMPTY_FILTERS, tipo: f.tipo })); setListaOculta(false); setRestore(null);
  }
  function abrirConsulta(tipo, texto = '') {
    if (!consulta) procesosRef.current = { q, filtro, sel, tope, mano: true, scroll: listRef.current?.scrollTop || 0 };
    setQ(texto); setFiltro({ ...PRC_EMPTY_FILTERS, tipo }); setSel(null); setRestore(null); setListaOculta(false);
  }
  function volverAProcesos() {
    const antes = procesosRef.current;
    procesosRef.current = null;
    topeVuelta.current = antes?.tope || 0;
    setQ(antes?.q || ''); setFiltro(antes?.filtro || PRC_EMPTY_FILTERS); setSel(antes?.sel || null); setRestore(null); setListaOculta(false);
    if (antes) setTimeout(() => { if (listRef.current) listRef.current.scrollTop = antes.scroll; }, 60);
  }
  function collapse() {
    position.current = listRef.current?.scrollTop || 0;
    aMano.current = true;
    setListaOculta(true);
  }
  function choose(id, etapa) {
    setSel(id);
    setEtapaInicial(etapa ? { id, etapa } : null);
    if (!listaOculta && window.matchMedia(PRC_ANGOSTA).matches) collapse();
  }
  // «Atrás»: del caso a la lista (celular) y de otra consulta a Procesos, antes de salir.
  useCapa(consulta && !!procesosRef.current?.mano, volverAProcesos, { vista: true });
  useCapa(listaOculta && aMano.current && window.matchMedia(PRC_ANGOSTA).matches, () => setListaOculta(false), { vista: true });
  React.useLayoutEffect(() => {
    if (!listaOculta && listRef.current) listRef.current.scrollTop = position.current;
  }, [listaOculta, listRef, position]);
  useEffectPRC(() => {
    if (!destination) return;
    const opened = vistas.find(v => v.id === destination.id);
    if (!opened) return;
    if (destination.confirmOrder && opened.numOrden) setAviso(procTitulo(opened) + ' creado con el N° de orden ' + opened.numOrden + '.');
    if (!visibles.includes(opened)) {
      if (filters.length) setRestore({ q, filtro, filters, sel });
      if (!consulta && opened.tipo !== 'Proceso') procesosRef.current = { q, filtro, sel, scroll: 0 };
      setQ(''); setFiltro({ ...PRC_EMPTY_FILTERS, tipo: opened.tipo });
    }
    choose(opened.id);
    setDestination(null);
    requestAnimationFrame(() => {
      const row = listRef.current?.querySelector('[aria-current="true"]');
      if (row) row.scrollIntoView({ block: 'nearest' });
    });
  }, [destination, vistas, visibles]);
  // Otra búsqueda u otro filtro: la lista vuelve arriba y al primer tramo.
  useEffectPRC(() => {
    if (entrando.current) { entrando.current = false; return; }
    setTope(topeVuelta.current || PRC_TRAMO); topeVuelta.current = 0;
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [q, filtro, orden]);
  useEffectPRC(() => {
    window._cuGuardSalir = async () => !guardando && (![...plans.values()].some(plan => plan.hay) ||
      await appConfirm('Hay cambios sin guardar. ¿Salir de Procesos y descartarlos?'));
    // Sin preguntar: ¿hay algo que se perdería? (app.jsx, si le quitan la pestaña a media edición)
    window._cuGuardSalir.sucia = () => guardando || [...plans.values()].some(plan => plan.hay);
    return () => { delete window._cuGuardSalir; };
  }, [plans, guardando]);

  function cambiarB(f) {
    // Mientras se guarda no se edita: al terminar se descarta el borrador enviado (revisión 2026-12-15).
    if (!actual || guardando) return;
    // El borrador recuerda sobre qué versión del proceso se hizo (_base): si otra persona guarda
    // entre medias, el servidor lo nota aunque la pantalla ya haya recargado.
    setBorr(prev => {
      const current = prev[actual.id] || { otros: [], _base: actual.conocido };
      const next = f({ ...current, otros: current.otros.slice() });
      return { ...prev, [actual.id]: next };
    });
  }
  function tocar(k) { if (!actual || !k) return; setTocados(prev => { const s = new Set(prev[actual.id] || []); s.add(k); return Object.assign({}, prev, { [actual.id]: s }); }); }
  function descartar() {
    if (!actual) return;
    setBorr(prev => { const n = Object.assign({}, prev); delete n[actual.id]; return n; });
    setTocados(prev => { const n = Object.assign({}, prev); delete n[actual.id]; return n; });
  }

  // `seguir`: el proceso que se abre después, en Audiencias (una jornada de resultados sin buscar cada uno).
  async function guardar(plan, seguir) {
    if (!actual || guardando) return;
    setGuardando(seguir ? 'seguir' : 'aqui'); setGuardandoId(actual.id);
    try {
      const body = { procesoId: actual.id, conocido: b._base || actual.conocido, nuevas: plan.nuevas, datos: plan.datos };
      if (plan.personas) body.personas = plan.personas;
      const r = await guardarActuaciones(body);
      if (r && r.conflicto) {
        // El borrador pasa a la versión nueva. Quejosos e infractores viajan como lista completa:
        // lo editado ahí se quita, para no borrar a quien otra persona agregó.
        const id = actual.id, tocoPer = !!b.per;
        setBorr(prev => { const cur = prev[id]; if (!cur) return prev; const n = Object.assign({}, cur); if (n.per) n.perAnterior = n.per; delete n.per; delete n.removed; return Object.assign({}, prev, { [id]: n }); });
        // Desde aquí el borrador va sobre la versión que se acaba de leer. Si no se pudo leer, conserva la vieja y
        // el servidor vuelve a frenar.
        const nueva = await cargar(), v = nueva && procViews(nueva, hoy).find(x => x.id === id);
        if (v) setBorr(prev => (prev[id] ? Object.assign({}, prev, { [id]: Object.assign({}, prev[id], { _base: v.conocido }) }) : prev));
        await appAlert((r.error || 'Otra persona cambió este proceso.') + (tocoPer ? '\n\nLo que cambiaste en quejosos e infractores quedó copiado en «Personas»: vuelve a hacerlo sobre la versión nueva.' : ''),
          { titulo: 'El proceso cambió', tono: 'aviso' });
        setGuardando(false); return;
      }
      if (!r || r.ok === false) {
        await appAlert((r && r.errores && r.errores.length > 1 ? r.errores.join('\n') : (r && r.error)) || 'No se pudo guardar.', { titulo: 'No se guardó', tono: 'error' });
        setGuardando(false); return;
      }
      descartar();
      await cargar();
      if (seguir) choose(seguir, 'agenda');
      setAviso(r.sinCambios ? 'Sin cambios.' : procTitulo(actual) + ' guardado.');
    } catch (e) {
      await appAlert(textoFallo('No se pudo guardar', e), { titulo: tituloFallo('No se guardó', e), tono: 'error' });
    }
    setGuardando(false);
  }

  // «Ya lo revisé» (datos del Excel por revisar): el servidor marca la fila y, al volver bien, el renglón sale
  // de la respuesta en memoria; la próxima carga ve la hoja nueva por la firma. Sin aviso flotante: el renglón
  // que desaparece ya es el aviso. Devuelve la respuesta para que el renglón muestre el error si falló.
  async function revisarPendiente(id) {
    const r = await marcarPendienteRevisado(id);
    if (r && r.ok !== false) setDatos(prev => {
      const pendientes = {};
      Object.keys(prev.pendientes || {}).forEach(k => { pendientes[k] = prev.pendientes[k].filter(p => p.ID !== id); });
      return Object.assign({}, prev, { pendientes });
    });
    return r;
  }

  const alternar = (k, v) => setFiltro(f => ({ ...f, [k]: f[k] === v ? PRC_EMPTY_FILTERS[k] : v }));
  const chip = (k, v, txt) => (
    <button type="button" key={k + v} className="prc-f" aria-pressed={filtro[k] === v} onClick={() => alternar(k, v)}>{txt}</button>);
  // Lo elegido en «Filtros» queda a la vista y se quita con su ×.
  const puestos = [filtro.aviso && ['aviso', true, 'Con aviso'], filtro.audiencia && ['audiencia', true, 'Audiencia sin resultado'],
    filtro.revisar && ['revisar', true, 'Con datos por revisar'], filtro.sus && !sustanciadores.includes(filtro.sus) && ['sus', filtro.sus, _prcProp(filtro.sus)],
    filtro.carpeta && ['carpeta', filtro.carpeta, _prcFolder(filtro.carpeta)]].filter(Boolean);
  const conFiltros = !consulta && !q.trim();
  const nFiltros = ['estado', 'sus', 'aviso', 'audiencia', 'revisar', 'carpeta'].filter(k => filtro[k]).length;
  const textoFiltros = [filtro.sus && _prcProp(filtro.sus).split(' ')[0], filtro.estado, ...puestos.filter(x => x[0] !== 'sus').map(x => x[2])].filter(Boolean).join(' · ');
  const nuevaHoja = tipo => { if (confirmado) setHoja({ tipo }); };
  const opcionesMas = (manage && !consulta && confirmado ? [{ texto: 'Crear expediente', on: () => nuevaHoja('abrir'), cel: true }, { texto: 'Orden preventiva', on: () => nuevaHoja('preventiva'), cel: true }] : [])
    .filter(x => !x.cel || window.matchMedia('(max-width: 899px)').matches)
    .concat(datos && !consulta ? PRC_CONSULTAS.map(([tipo, nombre]) => ({ texto: nombre, on: () => abrirConsulta(tipo) })) : []);
  const i0 = visibles.indexOf(actual);
  const pintadas = visibles.slice(0, Math.max(tope, i0 < tope ? 0 : i0 + 20));
  const siguiente = filtro.audiencia && !q.trim() && actual ? visibles[i0 + 1] || visibles.find(v => v !== actual) || null : null;
  const nombreVista = consulta ? PRC_CONSULTAS.find(x => x[0] === filtro.tipo)?.[1] || filtro.tipo : 'Procesos';

  return (
    <div className={'prc ds' + (listaOculta && actual ? ' con-caso' : '')}>
      {volverA && <button type="button" className="prc-enl prc-volver" onClick={() => AppNav.volver()}><Icon.ArrowLeft size={16} />Volver a {volverA}</button>}
      <div className="ds-cab prc-cab">
        <h1>{nombreVista}</h1>
        {consulta && <button type="button" className="ds-btn" onClick={volverAProcesos}>Volver a Procesos</button>}
        <label className="ds-buscar"><Icon.Search size={18} />
          <input className="prc-buscar" type="search" value={q} onChange={e => { setQ(e.target.value); setSel(null); setListaOculta(false); }}
            placeholder={consulta ? 'Radicado, nombre o dirección' : 'Expediente, orden, radicado, nombre o dirección'}
            aria-label={'Buscar en ' + nombreVista} title={consulta ? undefined : 'Expediente, N° de orden, radicado, nombre o dirección'} /></label>
        {datos && conFiltros && <button type="button" className={'ds-btn suave ds-cel ds-filtros-b' + (nFiltros ? ' on' : '')} aria-haspopup="dialog"
          aria-label={'Filtros' + (nFiltros ? ': ' + textoFiltros : '')} onClick={() => setVerFiltros(true)}>
          <Icon.Filter size={18} /><span>{nFiltros ? textoFiltros : 'Filtros'}</span></button>}
        {manage && !consulta && <><button type="button" className="ds-btn suave ds-pc" disabled={!confirmado} onClick={() => nuevaHoja('preventiva')}>Orden preventiva</button>
          <button type="button" className="ds-btn suave ds-pc" disabled={!confirmado} onClick={() => nuevaHoja('abrir')}>
            <Icon.Plus size={18} aria-hidden="true" />Crear expediente</button></>}
        <button type="button" className="ds-btn icono prc-recargar" disabled={cargando} onClick={() => cargar()} aria-label="Volver a cargar" title="Volver a cargar">
          <span className={cargando ? 'icono-girando' : ''}><Icon.Refresh size={18} /></span></button>
        <MenuMasLA icono opciones={opcionesMas} />
      </div>
      {restore && <div className="prc-note">Filtros suspendidos · {restore.filters.join(' · ')}
        <button type="button" className="prc-enl" onClick={() => {
          setFiltro(restore.filtro); setQ(restore.q); procesosRef.current = null; setSel(restore.sel); setRestore(null); setListaOculta(false);
        }}>Restaurar filtros</button></div>}
      {datos && !confirmado && !error && <div className="prc-note" role="status"><span className="spinner-btn" aria-hidden="true" /> Actualizando… Se ven los datos {_prcCuando(copiaTs)}</div>}
      {datos && error && <div className="prc-note prc-err" role="alert">No se pudo actualizar{!confirmado && copiaTs ? '. Se ven los datos ' + _prcCuando(copiaTs) : ''} ·
        <button type="button" className="prc-enl" disabled={cargando} onClick={() => cargar()}>Reintentar</button></div>}
      {error && !datos && <ErrorCarga titulo="No se pudieron leer los procesos" detalle={error} onReintentar={() => cargar()} />}
      {!datos && !error && <div className="prc-cargando" aria-busy="true"><AvisoEspera escalon={escalon} que="los procesos" /><Esqueleto tipo="renglon" n={6} /></div>}

      {datos && <div className={'prc-cuerpo' + (listaOculta ? ' sin-lista' : '')}>
        <div className="prc-lista">
          {listaOculta
            ? <button type="button" className="prc-lista-abrir" onClick={() => setListaOculta(false)} aria-label="Mostrar la lista de casos">
                <Icon.ArrowLeft size={18} /><Icon.ChevronRight size={18} /><span className="prc-lista-abrir-t">Lista · {visibles.length}</span></button>
            : <>
              {conFiltros && <div className="ds-pc prc-filtros">
                <div className="prc-fs" role="group" aria-label="Estado">
                  {chip('estado', 'Abierto', 'Abiertos')}{chip('estado', 'En apelación', 'En apelación')}{chip('estado', 'Cerrado', 'Cerrados')}</div>
                <div className="prc-fs" role="group" aria-label="Sustanciador y otros filtros">
                  {sustanciadores.map(s => chip('sus', s, procNombreCorto(s).split(' ')[0]))}
                  <button type="button" className="prc-f" aria-haspopup="dialog" onClick={() => setVerFiltros(true)}>Más filtros</button>
                  {puestos.map(([k, val, txt]) => <button type="button" key={k} className="prc-f" aria-pressed="true" aria-label={'Quitar el filtro ' + txt}
                    onClick={() => alternar(k, val)}>{txt}<span aria-hidden="true">×</span></button>)}
                </div></div>}
              <div className="prc-cuenta"><span>{visibles.length === deLaVista ? visibles.length : visibles.length + ' de ' + deLaVista}</span>
                {conFiltros && <button type="button" className="prc-enl" title="Cambiar el orden de la lista" onClick={() => setOrden(orden === 'num' ? 'plazo' : 'num')}>
                  {orden === 'num' ? 'Del último al primero' : 'Plazos más cercanos'}</button>}
                {filters.length > 0 && <button type="button" className="prc-enl" onClick={clearFilters}>Limpiar</button>}
                <button type="button" className="prc-btn-ico ds-pc" onClick={collapse} aria-label="Ocultar la lista" title="Ocultar la lista"><Icon.ChevronLeft size={18} /></button></div>
              <div className="prc-filas" ref={listRef} onScroll={e => {
                const el = e.currentTarget;
                if (pintadas.length < visibles.length && el.scrollHeight - el.scrollTop - el.clientHeight < 600) setTope(pintadas.length + PRC_TRAMO);
              }}>
                {pintadas.map(v => <FilaListaPRC key={v.id} v={v} on={v === actual} dirty={dirty(v.id)} alert={procAvisoLista(v, alerts.get(v.id), hoy)} onClick={() => choose(v.id)} />)}
                {!visibles.length && <p className="prc-vacia">{deLaVista ? 'Ningún caso coincide.' : 'Todavía no hay casos.'}</p>}
                {enOtras.map(([tipo, nombre, n]) => <button type="button" key={tipo} className="prc-enl prc-otras" onClick={() => abrirConsulta(tipo, q)}>Ver {n} en {nombre}</button>)}
              </div>
            </>}
        </div>
        <div className="prc-ficha" key={actual?.id || "empty"}>
          {actual
            ? (actual.tipo === 'Proceso'
              ? <FormularioPRC etapaInicial={etapaInicial?.id === actual.id ? etapaInicial.etapa : ''} siguiente={siguiente} openSlot={openSlot} onNuevaAud={puede('pedirCita', usuario) ? (caso, origen) => setNuevaAud({ caso, origen }) : null}
                  onInspeccion={puede('inspecciones', usuario) ? (cita, insp) => setInspeccion({ idProceso: actual.id, cita, fila: insp.fila, suyas: insp.delCaso, visitas: visitas || [] }) : null}
                  inspNueva={inspNueva && inspNueva.id === actual.id ? inspNueva : null}
                  verAgenda={screenAccess(usuario).agenda ? p => window.dispatchEvent(new CustomEvent('cu-ir-agenda-inspeccion', { detail: { fecha: p.fecha, fila: p.fila._idx, radicado: p.fila['RADICADO'] } })) : null} key={actual.id} v={actual} b={b} plan={plans.get(actual.id) || procPlan(actual, b, hoy)} hoy={hoy} sheetOpen={!!hoja} tocados={tocados[actual.id] || new Set()}
                  cambiarB={cambiarB} tocar={tocar} descartar={descartar} guardar={guardar} guardando={guardando} guardandoEste={guardandoId === actual.id && guardando}
                  citasError={!!(datos && datos.citasError)} onMover={canMove ? () => setHoja({ tipo: 'mover', v: actual }) : null}
                  pendientes={(datos.pendientes || {})[actual.id] || []} manage={manage} onRevisar={revisarPendiente}
                  base={visitas} onBase={() => { setVisitas(null); leerBase(); }} />
              : <FichaSimplePRC openSlot={openSlot} v={actual} hoy={hoy} pendientes={(datos.pendientes || {})[actual.id] || []} manage={manage} onRevisar={revisarPendiente} />)
            : <div className="prc-empty" role="status">{filters.length || deLaVista
              ? <><h2>Ningún caso coincide</h2><button type="button" className="prc-btn" onClick={clearFilters}>Limpiar búsqueda y filtros</button></>
              : <p>Todavía no hay procesos.</p>}</div>}
        </div>
      </div>}

      {verFiltros && <HojaAU titulo="Filtros" clase="ds ds-filtros prc-hoja-f" onCerrar={() => setVerFiltros(false)}>
        {[['sus', 'Sustanciador', [['', 'Todos'], ...sustanciadores.map(s => [s, _prcProp(s)])]],
          ['estado', 'Estado', [['', 'Todos'], ['Abierto', 'Abiertos'], ['En apelación', 'En apelación'], ['Cerrado', 'Cerrados']]]].map(([k, t, ops]) => <fieldset key={k}><legend>{t}</legend>
          {ops.map(([val, txt]) => <label key={val} className="ds-op"><input type="radio" name={'prc-f-' + k} checked={filtro[k] === val} onChange={() => setFiltro(f => ({ ...f, [k]: val }))} />{txt}</label>)}</fieldset>)}
        <fieldset><legend>Mostrar solo</legend>
          {[['aviso', 'Con aviso'], ['audiencia', 'Audiencia sin resultado'], (porRevisar > 0 || filtro.revisar) && ['revisar', 'Con datos por revisar (' + porRevisar + ')']].filter(Boolean).map(([k, txt]) =>
            <label key={k} className="ds-op"><input type="checkbox" checked={!!filtro[k]} onChange={() => alternar(k, true)} />{txt}</label>)}</fieldset>
        <div className="prc-campo"><label htmlFor="prc_fCarpeta">Dónde está la carpeta</label>
          <select id="prc_fCarpeta" value={filtro.carpeta} onChange={e => { const carpeta = e.target.value; setFiltro(f => ({ ...f, carpeta })); }}>
            <option value="">En cualquier parte</option>
            {filtro.carpeta && !opcionesCarpeta.some(o => o.nombre === filtro.carpeta) && <option value={filtro.carpeta}>{filtro.carpeta}</option>}
            {opcionesCarpeta.map(o => <option key={o.nombre} value={o.nombre}>{o.nombre} ({o.n.toLocaleString('es-CO')})</option>)}
          </select></div>
        <div className="ds-pie">
          <button type="button" className="ds-btn suave" disabled={!nFiltros} onClick={() => setFiltro(f => ({ ...PRC_EMPTY_FILTERS, tipo: f.tipo }))}>Quitar filtros</button>
          <button type="button" className="btn-principal" onClick={() => setVerFiltros(false)}>Ver {visibles.length}</button>
        </div>
      </HojaAU>}
      {preventiva && <PreventivaHoja refCaso={preventiva} onCerrar={() => { setPreventiva(null); cargar(); }} />}
      {inspeccion && <DecretarHoja cita={inspeccion.cita} fila={inspeccion.fila} suyas={inspeccion.suyas} visitas={inspeccion.visitas} usuario={usuario}
        onCerrar={() => setInspeccion(null)} onListo={info => { setInspNueva({ ...info, id: inspeccion.idProceso }); invalidarCache('visitas'); leerBase(true); }}
        onSoloDecretar={async () => {
          const r = await decretarInspeccionAudiencias(inspeccion.fila);
          if (r && r.ok === false) throw new Error(r.error || 'No se pudo guardar.');
          setInspeccion(null); leerBase(true);
        }} />}
      {nuevaAud && <PedirCitaGlobal usuario={usuario} casoInicial={nuevaAud.caso} origen={nuevaAud.origen}
        onReservada={() => cargar()} onCerrar={() => { setNuevaAud(null); cargar(); }} />}
      {hoja && <HojaPRC onCerrar={() => setHoja(null)}>
        {hoja.tipo === 'preventiva' && <HojaPreventivaPRC visitas={visitas || []} onCerrar={() => setHoja(null)}
          onSeguir={ref => { setHoja(null); setPreventiva(ref); }} />}
        {hoja.tipo === 'mover' && <HojaMoverPRC v={hoja.v} personas={personasEquipo} usuario={usuario} onCerrar={() => setHoja(null)}
          onHecho={async txt => { await cargar(); setHoja(h => h === hoja ? null : h); setAviso(txt); }} />}
        {hoja.tipo === 'abrir' && <HojaAbrirPRC vistas={vistas} sueltas={sueltas} hoy={hoy} sustanciadores={procOpcionesSustanciador('').map(_prcProp)} onCerrar={() => setHoja(null)}
          onVer={id => { setDestination({ id }); setHoja(null); }}
          onHecho={(id, txt, confirmOrder) => { setHoja(null); setDestination({ id, confirmOrder }); setAviso(txt);
            const fin = avisosHaciendo.poner('Actualizando los procesos…'); cargar().finally(fin); }} />}
      </HojaPRC>}
      {aviso && <div className="prc-aviso-breve" role="status">{aviso}</div>}
    </div>
  );
}

function EstadoPRC({ v, corto }) {
  const pe = corto ? [] : procPendientes(v);
  const c = v.estado === 'Abierto' ? 'p-abierto' : v.estado === 'En apelación' ? 'p-apel' : v.estado === 'Cerrado' ? 'p-cerrado' : 'p-otro';
  return <span className="prc-est"><span className={'prc-punto ' + c} />{v.estado || 'Sin estado'}
    {pe.length > 0 && <span className="prc-pend">&nbsp;· falta {pe.join(' y ')}</span>}</span>;
}

function FilaListaPRC({ v, on, dirty, alert, onClick }) {
  return (
    <button type="button" className={'prc-fila' + (v.tipo === 'Proceso' ? '' : ' sin-n')} onClick={onClick} aria-current={on ? 'true' : undefined}>
      {v.tipo === 'Proceso' && <span className="prc-fila-n">{v.carpeta || '—'}</span>}
      <span className="prc-fila-c">
        <span className="prc-fila-d">{direccionVisible(v.dir) || 'Sin dirección'}</span>
        <span className="prc-fila-l"><span>{[v.rad, v.barrio].filter(Boolean).join(' · ') || 'Sin radicado'}</span>
          {dirty ? <b>Sin guardar</b> : <EstadoPRC v={v} corto />}</span>
        {alert && <span className={'prc-fila-a ' + alert.c}>{alert.corto}</span>}
      </span>
    </button>
  );
}

function CabeceraPRC({ v, onFolder }) {
  return (
    <div className="prc-top">
      <div className="prc-id">
      {v.tipo === 'Proceso' && <div className={'prc-num' + (String(v.carpeta || '').length > 5 ? ' largo' : '')} title="Expediente"><span className="sr-only">Expediente </span>{v.carpeta || '—'}</div>}
      <div className="t">
        <div className="prc-dir"><span className="d">{direccionVisible(v.dir) || 'Sin dirección'}</span>{v.tipo === 'Proceso' ? <EstadoPRC v={v} /> : <span className="prc-est">{v.tipo}</span>}</div>
        <div className="prc-lugar">{v.barrio && <span>{v.barrio}</span>}{v.rad && <span>Radicado <b>{v.rad}</b></span>}{v.numOrden && <span>N° de orden <b>{v.numOrden}</b></span>}</div>
      </div></div>
      <div className="prc-acc">
        {v.rad && typeof abrirPqr === 'function' && <button type="button" className="prc-btn tinte" onClick={() => abrirPqr(v.rad)}>Ver PQR</button>}
        {v.tipo === 'Proceso' && <span className="prc-lugar">{_prcDonde(v.carpetaEn)}</span>}
        {onFolder && <button type="button" className="prc-btn tinte" onClick={onFolder}>Mover carpeta</button>}
      </div></div>
  );
}

// Una etapa del proceso en un renglón (procResumenEtapas): lo que ya pasó o lo que falta. Se abre ahí mismo y
// puede haber varias abiertas; lo escrito vive en el borrador del caso, así que cerrarla no pierde nada.
function EtapaPRC({ e, open, onToggle, onAnotar, falta, children }) {
  return (
    <section className={'prc-et' + (open ? ' ab' : '') + (onAnotar && !open ? ' con' : '')} id={'prc_s_' + e.id}>
      <h3><button type="button" id={'prc_h_' + e.id} aria-expanded={open} aria-controls={'prc_c_' + e.id} onClick={onToggle}>
        <span className={'prc-punto ' + (e.punto || 'vacio')} aria-hidden="true" />
        <span className="prc-et-n">{e.nombre}</span>
        <span className="prc-et-r">{falta ? <b className="rojo">Falta un dato</b> : e.borrador ? <b>Sin guardar</b>
          : <>{e.alerta && <b className={e.punto}>{e.alerta}</b>}{e.alerta && e.texto ? ' · ' : ''}{e.texto}</>}</span>
        <span className="prc-et-f" aria-hidden="true"><Icon.ChevronRight size={16} /></span></button></h3>
      {onAnotar && !open && <button type="button" className="prc-btn tinte prc-anotar" onClick={onAnotar}>Anotar</button>}
      {open && <div className="prc-et-c" id={'prc_c_' + e.id}>{children}</div>}
    </section>);
}

// Todo lo fechado, lo último arriba: contesta «en qué va» sin abrir nada. Las visitas y las inspecciones al
// lugar se leen de la base de visitas (2026-12-22): no se copian a Procesos.
const PRC_RECORRIDO = 6;
function RecorridoPRC({ v, base, onBase }) {
  const [todo, setTodo] = useStatePRC(false);
  const l = useMemoPRC(() => procRecorrido(v.rec, procVisitasRecorrido(v.visitas)), [v]);
  if (!l.length) return null;
  const largo = l.some(r => _prcDetalleRec(r).length > 60);
  return (
    <section className={'prc-rec' + (todo ? ' todo' : '')}><header><h3>Recorrido</h3>
      {(l.length > PRC_RECORRIDO || largo) && <button type="button" className="prc-enl" aria-expanded={todo} onClick={() => setTodo(x => !x)}>{todo ? 'Ver menos' : 'Ver completo'}</button>}</header>
      <ol>{(todo ? l : l.slice(0, PRC_RECORRIDO)).map((r, i) => (
        <li key={r.id || i}><span className="r-f">{r.fecha || 'Sin fecha'}</span>
          <span className="r-t"><b>{r.tipo}</b>{r.numero && <> N° {r.numero}</>}<small>{_prcDetalleRec(r)}</small>
            <DocsVisitaPRC r={r} /></span></li>))}</ol>
      {base === null && <p className="prc-sub" role="status">Buscando las visitas del caso…</p>}
      {base === false && <p className="prc-sub" role="alert">No se pudieron leer las visitas del caso. <button type="button" className="prc-enl" onClick={onBase}>Reintentar</button></p>}
    </section>);
}

// «Datos del Excel por revisar» (PENDIENTES_IMPORTACION, 2026-12-21): lo que el importador no pudo leer, arriba
// de las secciones y plegable. Solo se muestra: el dato se corrige con «Editar» en su sección. «Ya lo revisé»
// (solo con procesosGestionar) llama al servidor; mientras va, el botón dice «Guardando…»; al volver bien el
// renglón sale (lo quita ProcesosScreen de la respuesta) y, si falla, el error se queda en el renglón.
function RevisarPRC({ filas, manage, onRevisar }) {
  const [abierto, setAbierto] = useStatePRC(true);
  const [estado, setEstado] = useStatePRC({});   // por id: { guardando } | { error }
  const items = procPendientesVista(filas);
  if (!items.length) return null;
  async function revisar(x) {
    if (estado[x.id]?.guardando) return;
    setEstado(e => Object.assign({}, e, { [x.id]: { guardando: true } }));
    let r;
    try { r = await onRevisar(x.id); }
    catch (e2) { r = { ok: false, error: textoFallo('No se pudo guardar', e2) }; }
    if (!r || r.ok === false) setEstado(e => Object.assign({}, e, { [x.id]: { error: (r && r.error) || 'No se pudo guardar.' } }));
  }
  const n = items.length;
  return (
    <section className="prc-data prc-revisar" id="prc_revisar" aria-labelledby="prc_h_revisar">
      <header className="prc-data-head">
        <h3 tabIndex={-1} id="prc_h_revisar"><span className="prc-punto ambar" aria-hidden="true" /> {n === 1 ? '1 dato' : n + ' datos'} del Excel por revisar</h3>
          <button type="button" className="prc-enl" aria-expanded={abierto} aria-controls="prc_revisar_l"
            onClick={() => setAbierto(a => !a)}>{abierto ? 'Ocultar' : 'Ver'}</button></header>
      {abierto && <div id="prc_revisar_l"><ul className="prc-revisar-l">
        {items.map(x => (
          <li key={x.id} className="prc-revisar-fila">
            <div className="prc-revisar-t">{x.campo}{x.origen && <span>{x.origen}</span>}</div>
            {x.original && <div className="prc-revisar-d">En el Excel decía: {x.original}</div>}
            {x.motivo && <div className="prc-revisar-m">{x.motivo}</div>}
            {estado[x.id]?.error && <span className="prc-err" role="alert">{estado[x.id].error}</span>}
            {manage && <button type="button" className="prc-btn" disabled={!!estado[x.id]?.guardando}
              aria-label={'Ya revisé ' + x.campo} onClick={() => revisar(x)} aria-busy={(estado[x.id]?.guardando) || undefined}>{estado[x.id]?.guardando ? 'Guardando…' : 'Ya lo revisé'}</button>}
          </li>))}
      </ul></div>}
    </section>);
}

// Sin infracción y remitidos: solo lectura.
function FichaSimplePRC({ openSlot, v, hoy, pendientes, manage, onRevisar }) {
  return (
    <div className="prc-in prc-simple">
      <CabeceraPRC v={v} />
      <RevisarPRC filas={pendientes} manage={manage} onRevisar={onRevisar} />
      <dl className="prc-caso">
        <div><dt>Quejoso</dt><dd>{v.quejoso}</dd></div>
        <div><dt>Sustanciador</dt><dd>{_prcProp(v.sus) || '—'}</dd></div>
        <div style={{ gridColumn: 'span 2' }}><dt>{v.tipo === 'Remitido' ? 'Remitido a' : 'Respuesta al quejoso'}</dt>
          <dd>{v.tipo === 'Remitido' ? (v.dependencia || '—') : ([v.respuestaRad, v.respuestaFecha].filter(Boolean).join(' · ') || 'Falta responder al quejoso')}</dd></div>
      </dl>
      {v.hechos && <section className="prc-bloque-t"><h2>Hechos</h2><div className="prc-texto">{v.hechos}</div></section>}
      <section className="prc-bloque-t"><h2>Recorrido <span>{v.rec.length} actuaciones</span></h2>
        <ListaRecPRC openSlot={openSlot} rs={v.rec} v={v} /></section>
    </div>
  );
}

// El resumen y el acta de una audiencia que ya llegó. El acta pide el resultado guardado.
function ResumenActaAudPRC({ v, r }) {
  if (r.tipo !== 'Audiencia' || (r.prox && !r.resumen)) return null;
  return <ResumenActaRA idResumen={r.idResumen} radicado={v.rad} resumen={r.resumen}
    acta={!r.deAgenda && (r.resultado || r.vieja) ? { id: r.id, proceso: v.id, enlace: r.enlace, fecha: r.fecha } : null} />;
}

// Toda lista de actuaciones, de la más nueva a la más vieja (v.rec sigue de vieja a nueva para la lógica).
function ListaRecPRC({ openSlot, rs, sinNombre, v }) {
  if (!rs.length) return null;
  return <ul className="prc-fl">{procDeNuevoAViejo(rs).map(r => {
    const minutes = r.tipo === 'Acta de ejecutoria' || r.tipo === 'Acta de audiencia';
    return (
    <li key={r.id || (r.fecha + r.tipo)}>
      <span className="r-f">{minutes ? _prcActLabel(r) : r.fecha}</span>
      <span className="r-c">{!sinNombre && <b>{r.tipo}</b>}{r.prox && <> <span className="prc-tag">Programada</span></>}
        {r.numero && !minutes && <span className="r-n">N° {r.numero}</span>}
        {(r.detalle || r.resultado) && <span className="r-d">{_prcDetalleRec(r)}</span>}
        {r.por && <span className="r-q">{_prcByline(r.por)}</span>}
        <DocsVisitaPRC r={r} />
        {openSlot && r.idCupo && <span className="prc-ag-acc"><button type="button" className="prc-btn" onClick={() => openSlot(r.idCupo)}>Ver cita</button></span>}{v && <ResumenActaAudPRC v={v} r={r} />}</span>
    </li>);
  })}</ul>;
}

// ─────────────────────────────────────────────────────────────
// Formulario por etapas
// ─────────────────────────────────────────────────────────────
// ── Campos del formulario ──
// Van fuera de FormularioPRC a propósito: un componente definido dentro de otro
// cambia de identidad en cada render y React rehace el campo (se pierde el foco
// a cada tecla). Leen y escriben el borrador por `c` (bv, poner, errDe, tocar…).
function InpPRC({ c, k, label, ph, num, def, ancho, ayuda, area }) {
  const e = c.errDe(k), id = 'prc_' + k;
  const onCh = ev => { let val = ev.target.value; if (_prcEsFechaPh(ph)) val = _prcMascara(val, /^insert/.test((ev.nativeEvent && ev.nativeEvent.inputType) || '')); c.poner(k, val); };
  const onBl = ev => { if (_prcEsFechaPh(ph)) { const x = _prcCompletar(ev.target.value); if (x !== ev.target.value) c.poner(k, x); } c.tocar(k); };
  return (
    <div className={'prc-campo' + (ancho ? ' ancho' : '') + (e ? ' err' : '')}>
      <label htmlFor={id}>{label}</label>
      {area
        ? <textarea id={id} data-k={k} rows={area} value={c.bv(k, def)} onChange={onCh} onBlur={onBl} aria-invalid={e ? 'true' : undefined} />
        : <input id={id} data-k={k} value={c.bv(k, def)} placeholder={ph || ''} inputMode={num ? 'numeric' : undefined}
            onChange={onCh} onBlur={onBl} aria-invalid={e ? 'true' : undefined} aria-describedby={e ? id + '_e' : undefined} />}
      {ayuda && <span className="ayuda">{ayuda}</span>}
      {e && <span className="prc-err" id={id + '_e'}>{e}</span>}
    </div>);
}
function DatoPRC({ c, campo, label, ph, num, ancho, area }) {
  return <InpPRC c={c} k={'dc_' + campo} label={label} ph={ph} num={num} ancho={ancho} area={area} def={c.v[campo] || ''} />;
}
function FechaPRC(o) { return <InpPRC ph="dd/mm/aaaa" num {...o} />; }
function SelPRC({ c, k, label, ops, def, vacio }) {
  const e = c.errDe(k), id = 'prc_' + k;
  return (
    <div className={'prc-campo' + (e ? ' err' : '')}><label htmlFor={id}>{label}</label>
      <select id={id} data-k={k} value={c.bv(k, def)} onChange={ev => { c.poner(k, ev.target.value); c.tocar(k); }}>
        {vacio !== undefined && <option value="">{vacio}</option>}
        {ops.map(o => { const [val, l] = Array.isArray(o) ? o : [o, o]; return <option key={val} value={val}>{l}</option>; })}
      </select>{e && <span className="prc-err">{e}</span>}</div>);
}
// Elegir una persona: botones, no lista desplegable. Volver a tocar la elegida no la quita:
// para eso está `vacio`, donde se puede dejar sin nadie.
function PersonaPRC({ c, k, label, ops, def, vacio }) {
  const cur = c.bv(k, def), e = c.errDe(k);
  return (
    <div className={'prc-campo ancho' + (e ? ' err' : '')}><span className="lbl" id={'l_' + k}>{label}</span>
      <div className="au-chips-per" id={'prc_' + k} role="group" aria-labelledby={'l_' + k}>
        {(vacio && cur ? ops.concat('') : ops).map((o, i) => <button type="button" key={o} className={'au-chip' + (cur === o ? ' on' : '')} aria-pressed={cur === o}
          data-k={i ? undefined : k} onClick={() => { if (cur !== o) { c.poner(k, o); c.tocar(k); } }}>{o || vacio}</button>)}</div>
      {e && <span className="prc-err">{e}</span>}</div>);
}
function RadPRC({ c, k, label, ops, def, ocultar }) {
  const cur = c.bv(k, def), e = c.errDe(k);
  return (
    <div className={'prc-campo' + (e ? ' err' : '')}><span className={'lbl' + (ocultar ? ' sr-only' : '')} id={'l_' + k}>{label}</span>
      <div className="prc-fila-opc" role="radiogroup" aria-labelledby={'l_' + k}>
        {ops.map(o => <label key={o} className={'prc-opc' + (cur === o ? ' on' : '')}>
          <input type="radio" name={'prc_' + k} data-k={k} checked={cur === o} onChange={() => { c.poner(k, o); c.tocar(k); }} /><span>{o}</span></label>)}
      </div>{e && <span className="prc-err">{e}</span>}</div>);
}
function ChkPRC({ c, k, label, por, off }) {
  const on = c.bv(k) === '1';
  return <label className={'prc-opc' + (on ? ' on' : '') + (off ? ' off' : '')}>
    <input type="checkbox" data-k={k} checked={on} disabled={!!off} onChange={ev => c.poner(k, ev.target.checked ? '1' : '')} />
    <span>{label}{por && <span className="por">{por}</span>}</span></label>;
}
function FrowPRC({ nombre, sub, off, ancho, children }) {
  return (
    <div className={'prc-frow' + (off ? ' off' : '') + (ancho ? ' ancho' : '')}>
      <div className="prc-frow-l">{nombre}{sub && <span>{sub}</span>}</div>
      <div className="prc-frow-c">{children}</div></div>);
}
function RejPRC({ children }) { return <div className="prc-rej">{children}</div>; }
// Un acto de una sola vez: registrado → se lee; no aplica → el motivo; si no → sus campos
function ActoPRC({ c, nombre, tipo, field, no = c.form.blocked[field], sub, children }) {
  const rs = tipo ? c.recDe(tipo) : [];
  if (rs.length) return <FrowPRC nombre={nombre} sub={sub}><ListaRecPRC rs={rs} sinNombre /></FrowPRC>;
  if (no && c.form.missing) return null;
  if (no) return <FrowPRC nombre={nombre} sub={sub} off><p className="prc-no-ap">{no}</p></FrowPRC>;
  return <FrowPRC nombre={nombre} sub={sub}><RejPRC>{children}</RejPRC></FrowPRC>;
}
function DataBlockPRC({ id, title, open, toggle, summary, children }) {
  return <section className="prc-data">
    <div className="prc-data-head"><h3 id={'prc_h_' + id} tabIndex={-1}>{title}</h3>
      {toggle && <button type="button" className="prc-enl" aria-expanded={open} aria-label={(open ? 'Cerrar ' : 'Editar ') + title}
        onClick={toggle}>{open ? 'Cerrar' : 'Editar'}</button>}</div>
    {open ? children : summary}
  </section>;
}
function ReadFieldsPRC({ items, onEdit }) {
  return <dl className="prc-read">{items.map(([label, value, key]) => <div key={label}>
    <dt>{label}</dt><dd>{value || (key ? (onEdit ? <button type="button" className="prc-enl" onClick={() => onEdit(key)}>Completar</button> : '—') : '—')}</dd>
  </div>)}</dl>;
}
function ReadPeoplePRC({ people, onEdit }) {
  return ['q', 'i'].map(k => {
    const role = k === 'q' ? 'Quejoso' : 'Presunto infractor';
    if (!people[k].length) return !onEdit ? null : <button key={k} type="button" className="prc-enl" onClick={() => onEdit('pk_' + k + '_add')}>Agregar {role.toLowerCase()}</button>;
    return people[k].map((person, index) => <div key={k + index} className="prc-person">
      <span>{role}</span><div><b>{person.nombre || 'Falta el nombre'}</b>
        <div>{[person.doc, person.tel, person.correo, person.dir].filter(Boolean).join(' · ')}</div>
        {person.apo && <div>Apoderado · {[person.apo.nombre || 'Falta el nombre', person.apo.doc, person.apo.tp && 'T.P. ' + person.apo.tp, person.apo.tel, person.apo.correo].filter(Boolean).join(' · ')}</div>}
      </div></div>);
  });
}
function PerCampoPRC({ c, k, j, f, label, num, ancho }) {
  const x = c.per[k][j], apo = f.indexOf('apo.') === 0, campo = apo ? f.slice(4) : f;
  const val = apo ? ((x.apo || {})[campo] || '') : (x[campo] || '');
  const id = 'prc_pk_' + k + '_' + j + '_' + f.replace('.', '_');
  return <div className={'prc-campo' + (ancho ? ' ancho' : '')}><label htmlFor={id}>{label}</label>
    <input id={id} data-k={id.slice(4)} value={val} inputMode={num ? 'numeric' : undefined}
      onChange={ev => { const v2 = ev.target.value; c.cambiarPer(p => { const y = p[k][j]; if (apo) { y.apo = y.apo || {}; y.apo[campo] = v2; } else y[campo] = v2; }); }} /></div>;
}
function PersonasPRC({ c, k, tit, min, docLbl }) {
  const l = c.per[k];
  const enfocar = id => setTimeout(() => { const e = document.getElementById(id); if (e) e.focus(); }, 0);
  return <>
    {l.map((x, j) => (
      <FrowPRC key={k + j} nombre={l.length > 1 ? tit + ' ' + (j + 1) : tit}>
        <RejPRC><PerCampoPRC c={c} k={k} j={j} f="nombre" label="Nombre" ancho /><PerCampoPRC c={c} k={k} j={j} f="doc" label={docLbl} num />
          <PerCampoPRC c={c} k={k} j={j} f="tel" label="Teléfono" num /><PerCampoPRC c={c} k={k} j={j} f="dir" label="Dirección" ancho />
          <PerCampoPRC c={c} k={k} j={j} f="correo" label="Correo" ancho /></RejPRC>
        {x.apo && <div className="prc-per-apo"><span className="lbl">Apoderado de {x.nombre || 'esta persona'}</span>
          <RejPRC><PerCampoPRC c={c} k={k} j={j} f="apo.nombre" label="Nombre" ancho /><PerCampoPRC c={c} k={k} j={j} f="apo.doc" label="Cédula" num />
            <PerCampoPRC c={c} k={k} j={j} f="apo.tp" label="Tarjeta profesional" num /><PerCampoPRC c={c} k={k} j={j} f="apo.tel" label="Teléfono" num />
            <PerCampoPRC c={c} k={k} j={j} f="apo.correo" label="Correo" ancho /></RejPRC>
          <button type="button" className="prc-enl prc-per-quitar" onClick={() => c.remove(k, j, true)}>Quitar el apoderado</button></div>}
        <div className="prc-per-acc">
          {!x.apo && <button type="button" className="prc-enl" onClick={() => {
            c.cambiarPer(p => { p[k][j].apo = { id: '', nombre: '', doc: '', tp: '', tel: '', correo: '' }; });
            enfocar('prc_pk_' + k + '_' + j + '_apo_nombre'); }}>+ Agregar apoderado</button>}
          <button type="button" className="prc-enl prc-per-quitar" onClick={() => c.remove(k, j, false)}>Quitar a {x.nombre || 'este ' + min}</button>
        </div>
      </FrowPRC>))}
    <FrowPRC nombre={l.length ? '' : tit}>
      <button type="button" className="prc-btn tinte prc-per-agregar" data-k={'pk_' + k + '_add'} onClick={() => {
        c.cambiarPer(p => { p[k].push({ id: '', nombre: '', doc: '', tel: '', dir: '', correo: '', apo: null }); });
        enfocar('prc_pk_' + k + '_' + l.length + '_nombre');
      }}>+ Agregar {l.length ? 'otro ' : ''}{min}</button></FrowPRC>
  </>;
}
function NumeralesPRC({ c }) {
  const cur = c.numCur;
  return (
    <div className="prc-campo ancho4"><span className="lbl" id="prc_l_num">Numerales art. 135</span>
      <div className="prc-nums" role="group" aria-labelledby="prc_l_num">
        {cur.map(x => <span key={x} className="prc-num-chip"><b>{x}</b>{procNOMBRE_NUM[x]}
          <button type="button" className="prc-num-x" aria-label={'Quitar ' + x} onClick={() => c.ponerNum(cur.filter(y => y !== x))}>×</button></span>)}
        <select data-k="dc_num" aria-label="Agregar un numeral" value="" onChange={e => { if (e.target.value) c.ponerNum(cur.concat(e.target.value)); }}>
          <option value="">{cur.length ? '+ Agregar otro' : 'Elegir numeral…'}</option>
          {procNUMERALES.map(([lit, ns]) => <optgroup key={lit} label={lit}>
            {ns.map(([n, l]) => { const cod = lit.slice(-1) + '-' + n; return cur.indexOf(cod) >= 0 ? null : <option key={cod} value={cod}>{cod} · {l}</option>; })}</optgroup>)}
        </select></div></div>);
}
// Resultado de una audiencia que ya pasó (viene de Audiencias): claves a_<ID>_…
function ResultadoAudPRC({ c, r }) {
  const k = s => 'a_' + r.id + '_' + s, hearing = c.form.hearings[r.id];
  const sus = c.sustanciadores, v = c.v;
  const selected = procSelectedName(sus, v.sus);
  return <>
    <RadPRC c={c} k={k('res')} label="Resultado" ops={procRESULTADOS_AUDIENCIA} />
    {hearing.held && <>
      <PersonaPRC c={c} k={k('pre')} label="Preside" ops={sus} def={selected || sus[0] || ''} /><PersonaPRC c={c} k={k('sus')} label="Sustanció" ops={sus} def={selected} />
      <RadPRC c={c} k={k('repo')} label="¿Se interpuso reposición?" ops={['No', 'Sí']} def="No" />
      {hearing.appeal && <><RadPRC c={c} k={k('repoRes')} label="Se resolvió" ops={PRC_RES_REPO} /><ChkPRC c={c} k={k('subs')} label="Apeló en subsidio" /></>}
      {hearing.term && <ChkPRC c={c} k={k('conc')} label="Se concedió el término de 60 días" por={'Vencería el ' + procCorta(procMasHabiles(procPd(r.fecha), 60))} />}
    </>}
  </>;
}

function FormularioPRC({ etapaInicial, siguiente, openSlot, onNuevaAud, onInspeccion, inspNueva, verAgenda, v, b, plan, hoy, sheetOpen, tocados, cambiarB, tocar, descartar, guardar, guardando, guardandoEste, citasError, onMover, pendientes, manage, onRevisar, base, onBase }) {
  const [verFaltas, setVerFaltas] = useStatePRC(false);
  const scrollRef = useRefPRC(null);
  // Alto real de la cabecera fija del celular: el bloque que se abre queda debajo de ella (crece con la letra y la dirección).
  useEffectPRC(() => {
    const el = scrollRef.current, id = el && el.querySelector('.prc-id');
    if (!id || !window.ResizeObserver) return undefined;
    const ro = new ResizeObserver(() => el.style.setProperty('--prc-id-h', id.offsetHeight + 'px'));
    ro.observe(id);
    return () => ro.disconnect();
  }, [v.id]);
  const [editing, setEditing] = useStatePRC({});
  const [abiertas, setAbiertas] = useSitio('prc_etapas_' + v.id, etapaInicial ? { [etapaInicial]: true } : {});
  const [verAvisos, setVerAvisos] = useStatePRC(false);
  const { form } = plan;
  // Una audiencia vieja sin resultado ya la dice su renglón: arriba va lo que tiene plazo.
  const avisos = useMemoPRC(() => procSortedAlerts(v, hoy).filter(a => procAvisoLista(v, [a], hoy)), [v, hoy]);
  const etapas = procResumenEtapas(v, form, form.fields, hoy);
  useEffectPRC(() => {
    if (!etapaInicial) return;
    const pend = v.rec.find(r => r.tipo === 'Audiencia' && r.pend);
    jump(etapaInicial, etapaInicial === 'agenda' && pend ? 'a_' + pend.id + '_res' : undefined);
  }, []);

  const bv = (k, def = '') => form.fields[k] ?? def;
  const poner = (k, val) => cambiarB(x => { x[k] = val; return x; });
  const errDe = k => { if (!k || !tocados.has(k)) return ''; const f = plan.faltas.find(f => f.k === k); return f ? f.t.replace(/^[^:]+:\s*/, '') : ''; };

  const recDe = tipo => v.rec.filter(r => r.tipo === tipo);
  const otherMinutes = recDe('Acta de audiencia').filter(r => r !== v.actaDecision);
  // Al editar, los datos ocupan más ancho y el bloque cambia de sitio: se deja a la vista.
  const toggle = name => {
    setEditing(prev => ({ ...prev, [name]: !prev[name] }));
    requestAnimationFrame(() => {
      const h = scrollRef.current?.querySelector('#prc_h_' + name);
      if (h) h.closest('section').scrollIntoView({ block: 'start' });
    });
  };
  // Abre la etapa o el bloque donde está el campo y lo enfoca.
  function jump(section, key) {
    setVerFaltas(false);
    let block = section;
    if (section === 'datos') block = !key ? 'complaint' : key.startsWith('pk_') ? 'people' : /^dc_(dir|barrio|comuna|estrato)$/.test(key) ? 'place' : 'complaint';
    if (section === 'datos' || section === 'carpeta') setEditing(prev => ({ ...prev, [block]: true }));
    else setAbiertas(prev => ({ ...prev, [section]: true }));
    requestAnimationFrame(() => {
      const root = scrollRef.current;
      if (!root) return;
      const field = key && [...root.querySelectorAll('[data-k]')].find(el => el.dataset.k === key && !el.disabled);
      const target = field || root.querySelector('#prc_h_' + block);
      if (!target) return;
      (field || target.closest('section')).scrollIntoView({ block: field ? 'center' : 'nearest' });
      target.focus({ preventScroll: true });
    });
  }
  const editField = key => jump('datos', key);
  const irAFalta = f => { tocar(f.k); jump(f.s, f.k); };
  const goDecision = () => jump('decision');
  const alertFields = { remitirApelacion: 'rem_doc', segundaSinNotificacion: 'not2_fecha', cobroCoactivo: 'coa_doc',
    revisarDuplicidad: 'dup_valor', pagoParcial: 'dc_pago' };
  function alertJump(a) {
    if (a.tipo === 'termino60') return jump('licencia');
    jump(a.seccion, a.tipo === 'audienciaSinResultado' ? 'a_' + a.id + '_res' : alertFields[a.tipo]);
  }

  // ── Personas (varios quejosos e infractores, con apoderado) ──
  const per = b.per || _prcCopiaPer(v);
  const cambiarPer = f => cambiarB(x => {
    const people = structuredClone(x.per || _prcCopiaPer(v));
    f(people);
    x.per = people;
    return x;
  });

  const remove = (role, index, isLawyer) => cambiarB(x => {
    const people = structuredClone(x.per || _prcCopiaPer(v));
    const person = people[role][index];
    const item = isLawyer ? person.apo : person;
    if (isLawyer) person.apo = null;
    else people[role].splice(index, 1);
    x.per = people;
    x.removed = [...(x.removed || []), { role, index, isLawyer, item }];
    return x;
  });
  const last = b.removed?.at(-1);
  const undo = () => cambiarB(x => {
    const { role, index, isLawyer, item } = x.removed.at(-1);
    const people = structuredClone(x.per);
    x.removed = x.removed.slice(0, -1);
    if (isLawyer) {
      const replacement = people[role][index].apo;
      if (replacement) x.removed.push({ role, index, isLawyer, item: replacement });
      people[role][index].apo = item;
    } else people[role].splice(index, 0, item);
    x.per = people;
    return x;
  });

  // ── Numerales ──
  const numCur = form.codes;
  const conA4 = numCur.indexOf('A-4') >= 0;   // los numerales del borrador, no solo los guardados
  const ordenar = a => a.slice().sort((x, y) => parseInt(x.split('-')[1], 10) - parseInt(y.split('-')[1], 10));
  const ponerNum = lista => { const t = ordenar(lista).join(' · '); cambiarB(x => { if (t === (v.num || '')) delete x.dc_num; else x.dc_num = t; return x; }); };

  // ── Audiencias, visitas e inspecciones ──
  const agendaRecs = procActosEtapa(v, 'agenda');
  const pendA = agendaRecs.filter(r => r.tipo === 'Audiencia' && r.pend);

  // Lo que los campos (componentes de arriba, fuera de este) necesitan leer y escribir.
  // Un caso viejo conserva en la lista a su sustanciador, aunque ya no esté.
  const c = { v, bv, poner, errDe, tocar, recDe, per, cambiarPer, remove, sustanciadores: procOpcionesSustanciador(v.sus).map(_prcProp), form, numCur, ponerNum };
  // ── Decisión ──
  const { measures: medidas, selected: marc, editing: editando, missing: sinDec, noFine: noMulta, compliance: porCumplir } = form;
  const razonDec = k => procRazonDecision(marc, k);
  // La decisión se toma en una audiencia: se elige cuál y su fecha sale sola.
  const audDec = procAudienciasDecision(v, form.fields);
  const conc = v.rec.find(r => r.tipo === 'Concesión del término de 60 días');
  const empezarEditar = () => cambiarB(x => { x.dec_edit = '1'; v.decision.forEach(k => { x['dec_' + k] = '1'; }); x.dec_mot = v.motivo || ''; x.dec_otro = v.motivoOtro || ''; x.dec_valor = v.valorMulta || ''; return x; });
  const noEditar = () => cambiarB(x => { Object.keys(x).filter(k => k.indexOf('dec_') === 0).forEach(k => { delete x[k]; }); return x; });

  // ── Licencia ──
  const licRec = recDe('Licencia aportada');

  const conMulta = !noMulta;
  const pago = bv('dc_pago', v.pago || '');
  const num$ = s => +String(s || '').replace(/[^\d]/g, '') || 0;
  const fine = editando ? bv('dec_valor') : v.valorMulta;
  const saldo = pago === 'PARCIAL' && fine ? num$(fine) - num$(bv('dc_pagoValor', v.pagoValor)) : null;
  const venceCobro = conMulta && procFechaOk(v.fechaDec) ? (() => { const d = procPd(v.fechaDec); d.setDate(d.getDate() + 116); return procCorta(d); })() : '';

  // ── Otros actos ──
  const ponerOtro = (i, k, val) => cambiarB(x => { x.otros[i] = Object.assign({}, x.otros[i], { [k]: val }); return x; });
  const errOtro = (i, k) => { const key = 'otros.' + i + '.' + k; if (!tocados.has(key)) return ''; const f = plan.faltas.find(f => f.k === key); return f ? f.t.replace(/^[^:]+:\s*/, '') : ''; };

  const faltas = plan.faltas;
  const secConFalta = new Set(faltas.map(f => f.s || 'datos'));
  const read = (key, label) => [label, bv('dc_' + key, v[key]), 'dc_' + key];
  // Leyendo solo sale lo que hay, más lo que no puede faltar («Completar»).
  const conDato = (items, siempre) => items.filter(([, value, key]) => value || siempre.includes(key));
  const complaint = conDato([read('sus', 'Sustancia'), read('num', 'Numerales'), ['Radicada', v.fechaRad], read('obs', 'Observaciones')], ['dc_sus', 'dc_num']);
  const place = conDato([read('barrio', 'Barrio o vereda'), read('comuna', 'Comuna'), read('estrato', 'Estrato')], ['dc_barrio']);
  const radAdRec = recDe('Radicado adicional');
  const hechos = bv('dc_hechos', v.hechos);
  const edit = manage ? editField : null;

  // «Programar nueva audiencia» (2026-12-23): si no hay otra por venir. La última con cupo de la agenda se
  // sigue desde su cita (el servidor la valida); la que vino del Excel, aquí mismo.
  const casoAud = procCasoDeVista(v), ultAud = casoAud.ultima;
  const puedeNuevaAud = onNuevaAud && v.estado !== 'Cerrado' && !casoAud.proxima && (casoAud.radicado || casoAud.ordenPolicia);
  function nuevaAudiencia() {
    if (ultAud && ultAud.idCupo && openSlot) return openSlot(ultAud.idCupo);
    onNuevaAud(casoAud, ultAud && !ultAud.idCupo && manage ? procCitaDeRenglon({ idAct: ultAud.id, proceso: v.id, fecha: ultAud.fecha, hora: ultAud.hora,
      sustanciador: ultAud.sustancio || v.sus, direccion: v.dir, caso: { radicado: casoAud.radicado, ordenPolicia: casoAud.ordenPolicia, expediente: v.carpeta } }) : null);
  }

  // La inspección se programa desde la audiencia ya hecha: así se sabe en cuál se decidió (2026-12-28).
  const insp = procInspeccion(v, hoy), abiertoExp = v.estado !== 'Cerrado';
  if (!insp.programada && inspNueva) insp.programada = inspNueva;
  // La de hoy sigue vigente: se puede citar.
  const porVenir = casoAud.proxima || agendaRecs.filter(r => r.tipo === 'Audiencia' && r.idCupo && r.pend && r.fecha === procDmy(hoy))[0] || null;
  // También con el expediente cerrado, por ejemplo para verificar el cumplimiento (usuario, 2026-12-28).
  const puedeInsp = onInspeccion && base && !insp.programada && insp.audiencia;
  const conPapeles = !!porVenir || v.rec.some(r => r.tipo === 'Citación' || r.tipo === 'Suspensión preventiva');
  const agendaOrden = procDeNuevoAViejo(agendaRecs);

  const inspAgendada = insp.programada && <div className="prc-insp"><span className="ag-f">{insp.programada.fecha}{insp.programada.hora ? <small>{insp.programada.hora}</small> : null}</span>
          <div><b>Inspección al lugar</b><span className="prc-tag">Programada</span>
            {insp.programada.inspector && <span className="r-d">{_prcProp(insp.programada.inspector)}</span>}
            {verAgenda && insp.programada.fila && <div className="prc-ag-acc"><button type="button" className="prc-btn" disabled={plan.hay || guardando} onClick={() => verAgenda(insp.programada)}>Ver en la Agenda</button></div>}</div></div>;

  // Lo que hay dentro de cada etapa.
  const contenido = {
    agenda: () => <CitacionesDC refCaso={{ procesoId: v.id }} activo={conPapeles} puedeCitar={!!onNuevaAud && abiertoExp && !!porVenir} bloqueo={plan.hay ? 'si' : ''}
      boton={(abrir, no) => <button type="button" className="prc-btn" aria-haspopup="dialog" disabled={no || guardando} onClick={abrir}><Icon.File size={18} />Generar citación</button>}>{(btnCitacion, papeles) => <>
        {inspAgendada}
        {agendaRecs.length
          ? <ol className="prc-agenda">{agendaOrden.map(r => (
            <li key={r.id} className={r.pend ? 'pend-a' : ''}>
              <span className="ag-f">{r.fecha}{r.hora ? <small>{r.hora}</small> : null}</span>
              <div className="ag-c"><b>{r.tipo}</b>
                {r.prox && <span className="prc-tag">Programada</span>}{procAudienciaDecidio(v, r) && <span className="prc-tag">Se decidió</span>}
                {(r.resultado || r.detalle) && <span className="r-d">{_prcDetalleRec(r)}</span>}
                {r.por && <span className="r-q">{_prcByline(r.por)}</span>}
                <DocsVisitaPRC r={r} />
                {r.pend && <div className="prc-pend-box"><ResultadoAudPRC c={c} r={r} /></div>}
                {r.tipo === 'Audiencia' && ((openSlot && r.idCupo) || r === porVenir || (puedeInsp && insp.fila && r === insp.audiencia)) && <div className="prc-ag-acc">
                  {openSlot && r.idCupo && <button type="button" className="prc-btn" disabled={plan.hay || guardando} onClick={() => openSlot(r.idCupo)}>Ver cita</button>}
                  {r === porVenir && btnCitacion}
                  {puedeInsp && insp.fila && r === insp.audiencia && <button type="button" className="prc-btn" aria-haspopup="dialog" disabled={plan.hay || guardando}
                    onClick={() => onInspeccion({ idCupo: r.idCupo || '', radicado: casoAud.radicado, ordenPolicia: casoAud.ordenPolicia, direccion: v.dir, expediente: v.carpeta || '',
                      fecha: r.fecha, sustanciador: r.sustancio || v.sus || '' }, insp)}><Icon.Pin size={18} />Programar inspección</button>}</div>}
                {puedeInsp && r === insp.audiencia && !insp.fila && <span className="r-q">Para programar la inspección, el caso necesita una visita registrada.</span>}
                <ResumenActaAudPRC v={v} r={r} /></div></li>))}</ol>
          : <p className="prc-vacia">Sin audiencias ni visitas todavía.</p>}
        {puedeNuevaAud && <div className="prc-nueva-aud">
          <button type="button" className="prc-btn" aria-haspopup="dialog" disabled={plan.hay || guardando} onClick={nuevaAudiencia}><Icon.Audiencia size={18} />{ultAud ? 'Programar nueva audiencia' : 'Programar audiencia'}</button></div>}
        {plan.hay && (puedeNuevaAud || btnCitacion || puedeInsp || insp.programada || agendaRecs.some(r => r.idCupo)) && <p className="prc-sub">Guarda primero los cambios.</p>}
        {papeles && <div className="dc-proc">{papeles}</div>}
    </>}</CitacionesDC>,
    licencia: () => <>
        {licRec.length ? <FrowPRC nombre="Licencia aportada"><ListaRecPRC rs={licRec} sinNombre /></FrowPRC> : <>
          {!form.blocked.lic ? <FrowPRC nombre="Licencia aportada"><RejPRC>
            <InpPRC c={c} k="lic_n" label="N° de licencia" /><FechaPRC c={c} k="lic_fecha" label="Fecha de la licencia" /><InpPRC c={c} k="lic_cur" label="Curaduría" ancho />
          </RejPRC><button type="button" className="prc-enl" onClick={() => poner('dc_licAp', '')}>Cancelar registro</button></FrowPRC>
            : <div className="prc-note">No hay licencia registrada
              <button type="button" className="prc-enl" onClick={() => { poner('dc_licAp', 'Sí'); jump('licencia', 'lic_n'); }}>Registrar licencia</button></div>}
        </>}
    </>,
    decision: () => <>
        {!!otherMinutes.length && <FrowPRC nombre="Actas de audiencia"><ListaRecPRC rs={otherMinutes} sinNombre /></FrowPRC>}
        {!editando && form.invalid.length > 0 && <p className="prc-err">Los numerales elegidos ya no permiten {form.invalid.map(k => procDEC[k]).join(', ')}. Revisa los numerales o cambia la decisión.</p>}
        {!editando ? <>
          {recDe('Corrección de la decisión').length > 0 && <FrowPRC nombre="Correcciones" sub="Lo que decía antes"><ListaRecPRC rs={recDe('Corrección de la decisión')} sinNombre /></FrowPRC>}
          <FrowPRC nombre="Decisión"><p className="prc-dec-txt">{procTextoDec(v)}</p>
            <p className="r-d">{v.actaDecision ? _prcActLabel(v.actaDecision) : ''}{v.valorMulta ? ' · multa de ' + v.valorMulta : ''}</p>
            <button type="button" className="prc-enl" onClick={empezarEditar}>Cambiar la decisión</button></FrowPRC>
        </> : <>
          {v.actaDecision ? <FrowPRC nombre="Acta de audiencia"><p className="r-d">{_prcActLabel(v.actaDecision)}</p></FrowPRC>
            : <FrowPRC nombre="Audiencia" sub="En la que se decidió">
              {audDec.length === 1 ? <p className="prc-dato" data-k="dec_fecha" tabIndex={-1}><b>{_prcAudDec(audDec[0])}</b></p>
                : audDec.length ? <RejPRC><SelPRC c={c} k="dec_fecha" label="Decisión tomada en la audiencia del" ops={audDec.map(x => [x.fecha, _prcAudDec(x)])} def={audDec[audDec.length - 1].fecha} /></RejPRC>
                  : <RejPRC><FechaPRC c={c} k="dec_fecha" label="Fecha de la audiencia" ayuda="Este proceso no tiene audiencias realizadas anotadas." /></RejPRC>}</FrowPRC>}
          {medidas.length > 0
            ? <FrowPRC nombre="Medidas" sub="Se pueden marcar varias" ancho><div className="prc-opc-rej">{medidas.map(k => { const r = razonDec(k); return <ChkPRC c={c} key={k} k={'dec_' + k} label={procDEC[k]} por={r} off={!!r} />; })}</div></FrowPRC>
            : <FrowPRC nombre="Medidas" off><p className="prc-no-ap">Elige los numerales del art. 135 para ver las medidas. <button type="button" className="prc-enl" onClick={() => editField('dc_num')}>Elegir numerales</button></p></FrowPRC>}
          {form.invalid.map(key => <FrowPRC key={key} nombre="Ya no aplica">
            <ChkPRC c={c} k={'dec_' + key} label={procDEC[key]} por="Desmarca la medida o revisa los numerales en Queja." /></FrowPRC>)}
          <FrowPRC nombre="O bien" ancho><div className="prc-opc-rej">{procSOLAS.map(k => { const r = razonDec(k); return <ChkPRC c={c} key={k} k={'dec_' + k} label={procDEC[k]} por={r} off={!!r} />; })}</div></FrowPRC>
          {marc.indexOf('abstiene') >= 0 && <FrowPRC nombre="Motivo"><RadPRC c={c} k="dec_mot" label="Por qué se abstiene" ops={procMOTIVOS_ABSTENCION} />
            {bv('dec_mot') === 'Otro' && <RejPRC><InpPRC c={c} k="dec_otro" label="¿Cuál?" /></RejPRC>}</FrowPRC>}
          {marc.indexOf('multa') >= 0 && <FrowPRC nombre="Valor de la multa"><RejPRC><InpPRC c={c} k="dec_valor" label="Valor" ph="$" /></RejPRC></FrowPRC>}
          {bv('dec_edit') === '1' && <FrowPRC nombre="Por qué se corrige"><RejPRC><InpPRC c={c} k="dec_corr" label="Motivo" ancho /></RejPRC>
            <button type="button" className="prc-enl" onClick={noEditar}>No cambiar la decisión</button></FrowPRC>}
        </>}
        {(conc || conA4) && <FrowPRC nombre="Término de 60 días" off={!conc}>{conc && procFechaOk(conc.fecha)
          ? <p className="prc-dato">Concedido el {conc.fecha} · vence el <b>{procCorta(procMasHabiles(procPd(conc.fecha), 60))}</b></p>
          : <p className="prc-no-ap">No concedido. Se marca en el resultado de la audiencia.</p>}</FrowPRC>}
    </>,
    recursos: () => <>
        <ActoPRC c={c} nombre="Apelación" tipo="Apelación" field="ape"><FechaPRC c={c} k="ape_fecha" label="Fecha" /></ActoPRC>
        <ActoPRC c={c} nombre="Envío de la apelación al superior" tipo="Remisión al superior" field="rem">
          <InpPRC c={c} k="rem_doc" label="Memorando" /><FechaPRC c={c} k="rem_fecha" label="Fecha" /></ActoPRC>
        <ActoPRC c={c} nombre="Segunda instancia" tipo="Resolución de segunda instancia" field="seg">
          <InpPRC c={c} k="seg_doc" label="N° de resolución" /><FechaPRC c={c} k="seg_fecha" label="Fecha" />
          <div className="ancho4"><RadPRC c={c} k="seg_res" label="Resultado" ops={PRC_RES_REPO} /></div></ActoPRC>
        <ActoPRC c={c} nombre="Notificación" sub="De la segunda instancia" tipo="Notificación de segunda instancia" field="not2">
          <FechaPRC c={c} k="not2_fecha" label="Fecha" /></ActoPRC>
    </>,
    firmeza: () => <>
        <ActoPRC c={c} nombre="Acta de ejecutoria" tipo="Acta de ejecutoria" field="eje"><FechaPRC c={c} k="eje_fecha" label="Fecha" /></ActoPRC>
        {porCumplir.length
            ? <FrowPRC nombre="Verificación de cumplimiento"><ListaRecPRC rs={recDe('Verificación de cumplimiento')} sinNombre />
              <RejPRC><FechaPRC c={c} k="ver_fecha" label="Fecha" />
                {porCumplir.length > 1 ? <SelPRC c={c} k="ver_med" label="Medida" ops={porCumplir.map(k => [k, procDEC[k]])} def={porCumplir[0]} />
                  : <div className="prc-campo"><span className="lbl">Medida</span><div className="prc-num-pend" style={{ color: 'var(--ink)' }}>{procDEC[porCumplir[0]]}</div></div>}
                <div className="ancho4"><RadPRC c={c} k="ver_res" label="Resultado" ops={['Cumplió', 'Cumplió en parte', 'No cumplió']} /></div></RejPRC></FrowPRC>
            : <FrowPRC nombre="Verificación de cumplimiento" off><p className="prc-no-ap">{form.blocked.ver}</p></FrowPRC>}
    </>,
    cobro: () => <>
        <ActoPRC c={c} nombre="Pago" sub={fine ? 'Multa de ' + fine : ''} no={noMulta}>
          <SelPRC c={c} k="dc_pago" label="¿Se pagó la multa?" ops={procPAGO_OPS} def={v.pago || ''} />
          <DatoPRC c={c} campo="pagoValor" label="Valor pagado" ph="$" /><DatoPRC c={c} campo="pagoFecha" label="Fecha del pago" ph="dd/mm/aaaa" num />
          {saldo !== null && <p className="prc-dato ancho4">Saldo: <b>$ {Math.max(saldo, 0).toLocaleString('es-CO')}</b></p>}</ActoPRC>
        <ActoPRC c={c} nombre="Duplicidad de la multa" tipo="Duplicidad de la multa" field="dup" sub={v.numOrden ? 'N° de orden ' + v.numOrden : 'Sin N° de orden registrado'}>
          <FechaPRC c={c} k="dup_fecha" label="Fecha" ayuda="Vacía: la del acta de ejecutoria." /><InpPRC c={c} k="dup_valor" label="Valor" ph="$" /></ActoPRC>
        <ActoPRC c={c} nombre="Notificación" sub="De la duplicidad" tipo="Notificación de la duplicidad" field="notd">
          <FechaPRC c={c} k="notd_fecha" label="Fecha" /></ActoPRC>
        <ActoPRC c={c} nombre="Cobro persuasivo" tipo="Cobro persuasivo" field="per">
          <InpPRC c={c} k="per_doc" label="Radicado" /><FechaPRC c={c} k="per_fecha" label="Fecha" /></ActoPRC>
        {venceCobro && <FrowPRC nombre="Fecha límite para el cobro coactivo"><p className="prc-dato"><b>{venceCobro}</b> · 116 días desde la decisión del {v.fechaDec}</p></FrowPRC>}
        <ActoPRC c={c} nombre="Envío a cobro coactivo" tipo="Remisión a cobro coactivo" field="coa">
          <InpPRC c={c} k="coa_doc" label="Memorando" /><FechaPRC c={c} k="coa_fecha" label="Fecha" /></ActoPRC>
    </>,
    remisiones: () => <>
        {sinDec && <div className="prc-note">SSCC y RNMC requieren una decisión final.
          <button type="button" className="prc-enl" onClick={goDecision}>Ir a Decisión</button></div>}
        <ActoPRC c={c} nombre="SSCC · demolición" tipo="Remisión SSCC (demolición)" field="sscc">
          <InpPRC c={c} k="sscc_doc" label="Memorando" /><FechaPRC c={c} k="sscc_fecha" label="Fecha" /></ActoPRC>
        <ActoPRC c={c} nombre="Fiscalía" tipo="Remisión a Fiscalía"><InpPRC c={c} k="fis_doc" label="Radicado" /><FechaPRC c={c} k="fis_fecha" label="Fecha" /></ActoPRC>
        <ActoPRC c={c} nombre="Registro RNMC" tipo="Cargue RNMC" field="rnmc"><InpPRC c={c} k="rnmc_doc" label="N° en el RNMC" /><FechaPRC c={c} k="rnmc_fecha" label="Fecha" /></ActoPRC>
    </>,
    otros: () => <>
        <FrowPRC nombre="Actos" ancho>
          <ListaRecPRC rs={procActosEtapa(v, 'otros')} />
          {(b.otros || []).map((o, i) => (
            <div key={i} className="prc-otro-fila">
              <div className="prc-campo"><span className="lbl">Acto</span><div className="prc-otro-tipo" tabIndex={-1} data-k={'otros.' + i + '.tipo'}>{o.tipo}</div></div>
              <div className={'prc-campo' + (errOtro(i, 'fecha') ? ' err' : '')}><label htmlFor={'prc_o_' + i + '_fecha'}>Fecha</label>
                <input id={'prc_o_' + i + '_fecha'} data-k={'otros.' + i + '.fecha'} value={o.fecha || ''} placeholder="dd/mm/aaaa" inputMode="numeric"
                  onChange={e => ponerOtro(i, 'fecha', _prcMascara(e.target.value, /^insert/.test((e.nativeEvent && e.nativeEvent.inputType) || '')))}
                  onBlur={e => { const c = _prcCompletar(e.target.value); if (c !== e.target.value) ponerOtro(i, 'fecha', c); tocar('otros.' + i + '.fecha'); }} />
                {errOtro(i, 'fecha') && <span className="prc-err">{errOtro(i, 'fecha')}</span>}</div>
              {/* Sin «N°»: el número de orden es del expediente (regla del 2026-12-16). */}
              {(procCAMPOS_OTRO[o.tipo] || []).map(([k, l, x]) => Array.isArray(x)
                ? <div key={k} className="prc-campo"><label htmlFor={'prc_o_' + i + '_' + k}>{l}</label>
                  <select id={'prc_o_' + i + '_' + k} data-k={'otros.' + i + '.' + k} value={o[k] || ''} onChange={e => ponerOtro(i, k, e.target.value)}><option value="">Elige…</option>{x.map(val => <option key={val}>{val}</option>)}</select></div>
                : <div key={k} className="prc-campo"><label htmlFor={'prc_o_' + i + '_' + k}>{l}</label>
                  <input id={'prc_o_' + i + '_' + k} data-k={'otros.' + i + '.' + k} value={o[k] || ''} placeholder={x || ''} onChange={e => ponerOtro(i, k, e.target.value)} /></div>)}
              <div className={'prc-campo' + (errOtro(i, 'det') ? ' err' : '')}><label htmlFor={'prc_o_' + i + '_det'}>{o.tipo === 'Otra' ? 'Qué acto es' : 'Detalle'}</label>
                <input id={'prc_o_' + i + '_det'} data-k={'otros.' + i + '.det'} value={o.det || ''} placeholder={o.tipo === 'Otra' ? 'Ej.: constancia secretarial' : 'Opcional'}
                  onChange={e => ponerOtro(i, 'det', e.target.value)} onBlur={() => tocar('otros.' + i + '.det')} />
                {errOtro(i, 'det') && <span className="prc-err">{errOtro(i, 'det')}</span>}</div>
              <button type="button" className="prc-btn prc-quitar" aria-label={'Quitar ' + o.tipo} onClick={() => cambiarB(x => { x.otros.splice(i, 1); return x; })}>×</button>
            </div>))}
          <div className="prc-campo prc-otro-add"><label htmlFor="prc_otro_add">Agregar un acto</label>
            <select id="prc_otro_add" value="" onChange={e => { const t = e.target.value; if (!t) return; const n = (b.otros || []).length;
              cambiarB(x => { x.otros.push({ tipo: t, fecha: '', det: '' }); return x; });
              setTimeout(() => { const el = document.getElementById('prc_o_' + n + '_fecha'); if (el) el.focus(); }, 0); }}>
              <option value="">Elige el acto…</option>
              {procOtrosQueAplican(v).map(([t, ts]) => <optgroup key={t} label={t}>{ts.map(x => <option key={x}>{x}</option>)}</optgroup>)}
            </select></div>
        </FrowPRC>
    </>,
  };
  // Por dónde ha pasado la carpeta: sin permiso de gestionar se ve de una vez, sin abrir «Editar».
  const movimientos = v.mov.length > 0 && <ul className="prc-fl prc-mov">{v.mov.map((m, i) => (
    <li key={i}><span className="r-f">{m.fecha}</span><span className="r-c">{m.detalle}{m.por && <span className="r-q">{_prcByline(m.por)}</span>}</span></li>))}</ul>;
  // Sin permiso de gestionar: lo registrado, sin campos.
  const lectura = id => {
    const rs = procActosEtapa(v, id);
    if (id === 'agenda') return <CitacionesDC refCaso={{ procesoId: v.id }} activo={conPapeles} puedeCitar={false}>{(_, papeles) => <>
      {inspAgendada}{rs.length ? <ListaRecPRC openSlot={openSlot} rs={rs} v={v} /> : !insp.programada && <p className="prc-no-ap">Sin registros.</p>}
      {papeles && <div className="dc-proc">{papeles}</div>}</>}</CitacionesDC>;
    return <>{id === 'decision' && v.decision.length > 0 && <p className="prc-dec-txt">{procTextoDec(v)}</p>}
      {rs.length ? <ListaRecPRC openSlot={openSlot} rs={rs} v={v} /> : <p className="prc-no-ap">Sin registros.</p>}</>;
  };
  const primera = avisos[0];
  const avisoFila = a => <><span className={'prc-punto ' + a.c} aria-hidden="true" /><span>{a.largo}</span>
    {manage && (a.accion || a.tipo === 'termino60') && <button type="button" className="prc-btn" onClick={() => alertJump(a)}>{a.accion || 'Ver licencia'}</button>}</>;
  const conCambios = plan.hay || faltas.length > 0 || form.hidden.length > 0;

  return (
    <div className="prc-in" ref={scrollRef}>
      <CabeceraPRC v={v} onFolder={onMover} />
      {primera && <div className="prc-avisos"><div className="prc-av">{avisoFila(primera)}
        {avisos.length > 1 && <button type="button" className="prc-enl" aria-expanded={verAvisos} onClick={() => setVerAvisos(x => !x)}>{verAvisos ? 'Ocultar' : avisos.length === 2 ? 'Otro aviso' : 'Otros ' + (avisos.length - 1) + ' avisos'}</button>}</div>
        {verAvisos && avisos.slice(1).map((a, i) => <div key={i} className="prc-av">{avisoFila(a)}</div>)}</div>}
      {citasError && <div className="prc-avisos"><div className="prc-av" role="status"><span className="prc-punto ambar" aria-hidden="true" />
        <span>No se pudieron leer las citas de Audiencias: puede faltar alguna. Vuelve a cargar en un momento.</span></div></div>}

      {/* En qué va, primero; los datos del caso, al lado (como la ficha de la visita). */}
      <div className={'prc-cols' + (Object.values(editing).some(Boolean) ? ' edita' : '')}>
        <div className="prc-col-etapas">
          {/* Con el aviso de arriba ofreciendo «Anotar», la etapa no lo repite. */}
          {etapas.map(e => {
            if (e.luego && !abiertas[e.id]) {
              const mismas = etapas.filter(x => x.luego === e.luego && !abiertas[x.id]);
              if (mismas[0] !== e) return null;
              return <div key={e.id} className="prc-luego"><span className="prc-punto vacio" aria-hidden="true" />
                <span><b>{mismas.map(x => x.nombre).join(' · ')}</b> {e.luego}</span></div>;
            }
            return <EtapaPRC key={e.id} e={e} open={!!abiertas[e.id]} falta={secConFalta.has(e.id)}
              onToggle={() => setAbiertas(prev => ({ ...prev, [e.id]: !prev[e.id] }))}
              onAnotar={manage && e.id === 'agenda' && pendA.length > 0 && !(primera && primera.seccion === 'agenda' && primera.accion) ? () => jump('agenda', 'a_' + pendA[0].id + '_res') : null}>
              {manage ? contenido[e.id]() : lectura(e.id)}</EtapaPRC>;
          })}
          <RecorridoPRC v={v} base={base} onBase={onBase} />
        </div>

        <div className="prc-col-caso">
          <RevisarPRC filas={pendientes} manage={manage} onRevisar={onRevisar} />
          <DataBlockPRC id="complaint" title="Queja" open={!!editing.complaint} toggle={manage && (() => toggle('complaint'))} summary={<>
            {hechos ? <p className="prc-hechos">{hechos}</p> : edit && <button type="button" className="prc-enl" onClick={() => edit('dc_hechos')}>Escribir los hechos</button>}
            <ReadFieldsPRC items={complaint} onEdit={edit} />
            {(radAdRec.length > 0 || bv('radAd')) && <p className="prc-lugar">También: {procDeNuevoAViejo(radAdRec).map(_prcDetalleRec).concat(bv('radAd') || []).filter(Boolean).join(' · ')}</p>}
          </>}>
          <FrowPRC nombre=""><RejPRC>
            <div className="prc-campo"><span className="lbl">Radicado</span><div className="prc-solo">{v.rad || '—'}</div></div>
            <div className="prc-campo"><span className="lbl">Fecha del radicado</span><div className="prc-solo">{v.fechaRad || '—'}</div></div>
            <PersonaPRC c={c} k="dc_sus" label="Sustanciador" ops={c.sustanciadores} def={procSelectedName(c.sustanciadores, v.sus)} vacio="Quitar" />
            <DatoPRC c={c} campo="hechos" label="Hechos denunciados" area={2} ancho /><NumeralesPRC c={c} /></RejPRC></FrowPRC>
          <FrowPRC nombre="Radicados adicionales"><ListaRecPRC rs={radAdRec} sinNombre />
            <RejPRC><InpPRC c={c} k="radAd" label="Agregar otro" ph="11 dígitos" num /></RejPRC></FrowPRC>
          <FrowPRC nombre="Observaciones"><RejPRC><DatoPRC c={c} campo="obs" label="Otras actuaciones y observaciones" area={3} ancho /></RejPRC></FrowPRC>
          </DataBlockPRC>
          <DataBlockPRC id="people" title="Personas" open={!!editing.people} toggle={manage && (() => toggle('people'))}
            summary={<ReadPeoplePRC people={per} onEdit={edit} />}>
            <PersonasPRC c={c} k="q" tit="Quejoso" min="quejoso" docLbl="Cédula" />
            <PersonasPRC c={c} k="i" tit="Presunto infractor" min="presunto infractor" docLbl="Cédula o NIT" />
          </DataBlockPRC>
          {b.perAnterior && <div className="prc-note prc-copia"><b>Lo que habías escrito en Personas</b>
            <ReadPeoplePRC people={b.perAnterior} />
            <button type="button" className="prc-enl" onClick={() => cambiarB(x => { delete x.perAnterior; return x; })}>Quitar esta copia</button></div>}
          {last && <div className="prc-note" role="status">Se quitó a {last.item.nombre || 'una persona'} ·
            <button type="button" className="prc-enl" onClick={undo}>Deshacer</button></div>}
          <DataBlockPRC id="place" title="Lugar" open={!!editing.place} toggle={manage && (() => toggle('place'))}
            summary={<ReadFieldsPRC items={place} onEdit={edit} />}>
            <RejPRC>
              <DatoPRC c={c} campo="dir" label="Dirección" ancho /><DatoPRC c={c} campo="barrio" label="Barrio o vereda" />
              <DatoPRC c={c} campo="comuna" label="Comuna" num /><DatoPRC c={c} campo="estrato" label="Estrato" num />
            </RejPRC>
          </DataBlockPRC>
          <DataBlockPRC id="carpeta" title="Carpeta física" open={!!editing.carpeta} toggle={manage && (() => toggle('carpeta'))}
            summary={<><p className="prc-dato">{_prcDonde(v.carpetaEn)}{v.carpetaDesde && <span className="r-d">Desde el {v.carpetaDesde}{v.carpetaEntrego ? ' · la entregó ' + v.carpetaEntrego : ''}</span>}
              {bv('dc_folios', v.folios) && <span className="r-d">{bv('dc_folios', v.folios)} folios</span>}</p>{!manage && movimientos}</>}>
            <RejPRC><DatoPRC c={c} campo="folios" label="Folios" num /></RejPRC>
            {movimientos}
          </DataBlockPRC>
        </div>
      </div>

      {(conCambios || guardandoEste) && <div className="prc-guardar">
        {verFaltas && faltas.length > 1 && <div className="prc-faltas"><p className="prc-faltas-t">Para guardar falta corregir:</p>
          <ol>{faltas.map((f, i) => <li key={i}><button type="button" className="prc-enl" onClick={() => irAFalta(f)}>{f.t}</button></li>)}</ol></div>}
        <span className={'motivo' + (faltas.length ? ' falta' : '')} role="status">
          <b>{guardandoEste ? 'Guardando' : 'Sin guardar'}</b>{' · '}
          {guardandoEste && !plan.hay ? 'Actualizando el proceso…' : faltas.length
            ? <><span className="prc-falta-t">{faltas.length > 1 ? 'Faltan ' + faltas.length + ' cosas. ' : ''}{faltas[0].t}</span>{' '}
              <button type="button" className="prc-enl" onClick={() => irAFalta(faltas[0])}>{faltas[0].k ? 'Ir al campo' : 'Ir a la sección'}</button>
              {faltas.length > 1 && <> <button type="button" className="prc-enl" aria-expanded={verFaltas} onClick={() => setVerFaltas(x => !x)}>{verFaltas ? 'Ocultar' : 'Ver las ' + faltas.length}</button></>}</>
            : plan.hay ? plan.resumen.slice(0, 3).join(' · ') + (plan.resumen.length > 3 ? ' y ' + (plan.resumen.length - 3) + ' más' : '') + '.'
              : 'Sin cambios.'}
          {!!form.hidden.length && <span className="prc-hidden-note">Lo que ya no aplica no se guarda. Vuelve a la respuesta anterior para recuperarlo.</span>}
        </span>
        <button type="button" className="prc-btn" onClick={descartar} disabled={guardando}>Descartar</button>
        <button type="button" className={sheetOpen || siguiente ? 'prc-btn tinte' : 'prc-btn lleno'} disabled={!!faltas.length || !plan.hay || guardando} onClick={() => guardar(plan)} aria-busy={(guardandoEste === 'aqui') || undefined}>
          {guardandoEste === 'aqui' ? 'Guardando…' : 'Guardar'}</button>
        {siguiente && <button type="button" className={sheetOpen ? 'prc-btn tinte' : 'prc-btn lleno'} disabled={!!faltas.length || !plan.hay || guardando}
          onClick={() => guardar(plan, siguiente.id)} aria-busy={(guardandoEste === 'seguir') || undefined}>{guardandoEste === 'seguir' ? 'Guardando…' : 'Guardar y seguir con ' + (siguiente.carpeta || 'el siguiente')}</button>}
      </div>}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Hojas
// ─────────────────────────────────────────────────────────────
// Diálogo como ModalUI (modal.jsx): nombre por su título (cada hoja pone el
// id PRC_HOJA_T en su <h2>), foco al abrir, Tab atrapado dentro, Esc cierra y
// al cerrar el foco vuelve al control que la abrió (auditoría de diseño, F31:
// tenía role="dialog" sin nombre ni manejo completo del foco).
const PRC_HOJA_T = 'prc-hoja-t';
function HojaPRC({ onCerrar: alCerrar, children }) {
  const ref = useRefPRC(null);
  const onCerrar = useCapa(true, alCerrar, { raiz: ref }).cerrar;
  const previoRef = useRefPRC(null);
  useEffectPRC(() => {
    previoRef.current = document.activeElement;
    const k = e => {
      if (e.key !== 'Tab' || !ref.current) return;
      // Trampa de Tab: sin esto sale al formulario de atrás, que sigue en el
      // DOM bajo el velo.
      // Sin los apagados ni los ocultos: no reciben foco y la trampa se saltaría.
      const foco = [].filter.call(ref.current.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
        el => !el.disabled && el.offsetParent !== null);
      if (!foco.length) return;
      const primero = foco[0], ultimo = foco[foco.length - 1];
      // Foco fuera de esta hoja (p. ej. mientras carga y solo está Cerrar): vuelve adentro,
      // salvo que haya otra ventana encima, que maneja su propio foco.
      // La confirmación (.dlg) vive antes en el DOM que esta hoja aunque se vea encima.
      if (document.activeElement.closest('.dlg')) return;
      const arriba = [...document.querySelectorAll('[aria-modal="true"]')].pop();
      if (!ref.current.contains(document.activeElement)) {
        if (arriba === ref.current) { e.preventDefault(); (e.shiftKey ? ultimo : primero).focus(); }
        return;
      }
      if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
    };
    document.addEventListener('keydown', k);
    // Si todavía no hay campos (cargando), el foco va a Cerrar: no se queda en la pantalla de atrás.
    const f = ref.current && (ref.current.querySelector('select, input:not([type=checkbox]):not([type=radio]), textarea') || ref.current.querySelector('.au-chip, .prc-btn.lleno:not([disabled])') || ref.current.querySelector('button'));
    if (f) f.focus();
    return () => {
      document.removeEventListener('keydown', k);
      const p = previoRef.current;
      if (p && typeof p.focus === 'function' && document.contains(p)) p.focus();
    };
  }, []);
  return (
    <div className="prc-velo" onClick={e => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="prc-hoja" role="dialog" aria-modal="true" aria-labelledby={PRC_HOJA_T} ref={ref}>
        <button type="button" className="prc-x" aria-label="Cerrar" onClick={onCerrar}><Icon.Close size={20} /></button>
        {children}
      </div>
    </div>
  );
}

function BotonCopiarPRC({ texto }) {
  const [ok, setOk] = useStatePRC(false);
  return <button type="button" className="prc-btn tinte" onClick={() => { _prcCopiar(texto); setOk(true); }}>{ok ? 'Copiado' : 'Copiar'}</button>;
}

// «Orden preventiva» desde Procesos (2026-12-28): aquí solo se dice el caso; el resto es la misma hoja de la
// ficha de la visita.
function HojaPreventivaPRC({ onCerrar, onSeguir, visitas }) {
  const [ref, setRef] = useStatePRC('');
  const rTxt = ref.trim().toUpperCase().replace(/\s+/g, '');
  // Un reiterado es del caso principal.
  const casos = useMemoPRC(() => procCasosVisitas(visitas || []), [visitas]);
  const r = casos.principal.get(claveRadicado(rTxt)) || rTxt;
  const radOk = /^(\d{11}|\d{4}-\d{6})$/.test(r);
  const lugares = useMemoPRC(() => procLugares(casos.filas.get(claveRadicado(r))), [casos, r]);
  const [lugar, setLugar] = useStatePRC('');
  const dir = (lugares.find(x => x.placa === lugar) || {}).direccion || '';
  const motivo = !r ? 'Escribe el radicado.' : !radOk ? 'El radicado debe tener 11 dígitos.' : lugares.length > 0 && !dir ? 'Elige la dirección.' : '';
  return <>
    <h2 className="prc-h-hoja" id={PRC_HOJA_T}>Orden preventiva</h2>
    <div className={'prc-campo' + (r && !radOk ? ' err' : '')}><label htmlFor="prc_sRef">Radicado</label>
      <input id="prc_sRef" value={ref} onChange={e => setRef(e.target.value)} placeholder="Ej. 20261071234" inputMode="numeric" />
      {r !== rTxt && <span className="ayuda">{rTxt} es reiterado de {r}: la orden queda en {r}.</span>}</div>
    {radOk && lugares.length > 0 && <div className="prc-campo"><span className="lbl" id="prc_lDirP">Dirección</span>
      <div id="prc_sDir" role="radiogroup" aria-labelledby="prc_lDirP">{lugares.map(x =>
        <label key={x.placa} className={'prc-opc' + (lugar === x.placa ? ' on' : '')}><input type="radio" name="prc_sDir" checked={lugar === x.placa} onChange={() => setLugar(x.placa)} />
          <span>{x.direccion}</span></label>)}</div></div>}
    <div className="prc-pie"><span className="motivo">{motivo}</span>
      <button type="button" className="prc-btn" onClick={onCerrar}>Cancelar</button>
      <button type="button" className="prc-btn lleno" disabled={!!motivo} onClick={() => onSeguir({ radicado: r, direccion: dir })}>Seguir</button></div>
  </>;
}

function HojaMoverPRC({ v, personas, usuario, onCerrar, onHecho }) {
  const [dest, setDest] = useStatePRC('');
  const [otro, setOtro] = useStatePRC('');
  const yo = _prcProp((usuario && usuario.usuario) || '');
  const [quien, setQuien] = useStatePRC(personas.indexOf(v.carpetaEn) >= 0 ? v.carpetaEn : yo);
  const [enviando, setEnviando] = useStatePRC(false);
  useRetenerCapa(enviando);
  const [error, setError] = useStatePRC('');
  const lugar = dest === 'Otro' ? otro.trim() : dest;
  const motivo = !dest ? 'Elige a dónde va.' : lugar === v.carpetaEn ? 'La carpeta ya está ahí.' : dest === 'Otro' && !lugar ? 'Escribe quién la tiene o dónde está.' : '';
  const reporta = dest === 'No está en el archivo';
  const opsQuien = personas.indexOf(quien) >= 0 || !quien ? personas : personas.concat(quien);
  async function mover() {
    if (motivo || enviando) return;
    setEnviando(true); setError('');
    try {
      const r = await moverCarpeta({ procesoId: v.id, conocido: v.conocido, a: lugar, entregadaPor: quien });
      if (r && r.conflicto) { await onHecho('Otra persona cambió este proceso: la carpeta no se movió. Revisa dónde está e intenta de nuevo.'); return; }
      if (!r || r.ok === false) setError((r && r.error) || 'No se pudo mover la carpeta.');
      else await onHecho(reporta ? 'Reportado: la carpeta no está en el archivo.' : 'Carpeta movida a ' + lugar + '.');
    } catch (e) { setError(textoFallo('No se movió', e)); }
    setEnviando(false);
  }
  return <>
    <h2 className="prc-h-hoja" id={PRC_HOJA_T}>Mover carpeta</h2>
    <div className="prc-sub">Exp. {v.carpeta} · hoy: <b>{_prcDonde(v.carpetaEn)}</b></div>
    <div className="prc-campo"><label htmlFor="prc_mDest">¿A dónde va?</label>
      <select id="prc_mDest" value={dest} onChange={e => setDest(e.target.value)}>
        <option value="" disabled>Elegir…</option>
        <optgroup label="Lugares">{['Archivo', 'Apelación', 'No está en el archivo'].map(d => <option key={d}>{d}</option>)}</optgroup>
        <optgroup label="Personas">{personas.map(d => <option key={d}>{d}</option>)}</optgroup>
        <option value="Otro">Otra persona o lugar</option>
      </select></div>
    {dest === 'Otro' && <div className="prc-campo"><label htmlFor="prc_mOtro">¿Quién o dónde?</label><input id="prc_mOtro" value={otro} onChange={e => setOtro(e.target.value)} /></div>}
    <div className="prc-campo"><label htmlFor="prc_mQuien">{reporta ? 'Lo reporta' : 'La entrega'}</label>
      <select id="prc_mQuien" value={quien} onChange={e => setQuien(e.target.value)}>
        {!quien && <option value="" disabled>Elegir…</option>}
        {opsQuien.map(n => <option key={n}>{n}</option>)}
      </select></div>
    {error && <p className="prc-err" role="alert">{error}</p>}
    <div className="prc-pie"><span className="motivo">{motivo}</span>
      <button type="button" className="prc-btn" disabled={enviando} onClick={onCerrar}>Cancelar</button>
      <button type="button" className="prc-btn lleno" disabled={!!motivo || enviando} onClick={mover} aria-busy={enviando || undefined}>{enviando ? 'Guardando…' : reporta ? 'Reportar' : 'Mover'}</button></div>
  </>;
}

// Datos de la visita que viajan al abrir el proceso (procesos_hojas.js, _procArmarApertura).
function _prcDatosVisita(filas) {
  if (!filas.length) return null;
  const nv = f => parseInt(f['N° VISITA'] || f['N VISITA'] || '1', 10) || 1;
  // Los hechos salen de la última visita que se hizo; una pendiente o asignada aún no dice nada (2026-12-22).
  const hechas = filas.filter(x => ['INICIADO', 'COMPLETADO'].includes(estadoBuscarDe(x)) && x['FECHA DE VISITA']);
  const f = (hechas.length ? hechas : filas).slice().sort((a, b) => nv(b) - nv(a))[0];
  const primera = filas.slice().sort((a, b) => nv(a) - nv(b))[0];
  const fmt = x => (typeof formatearFecha === 'function' ? formatearFecha(x) : String(x || ''));
  const den = String(f['DENUNCIANTE/REMITENTE'] || f['DENUNCIANTE'] || '').trim();
  const dato = k => String(f[k] || '').trim().replace(/^no (se atiende|aport).*$/i, '');
  const atiende = dato('NOMBRE PERSONA ATIENDE');
  let citado = String(f['CITADO'] || '').trim(), doc = '';
  if (citado) doc = String(f['DOCUMENTO_CITADO'] || '').trim();
  else citado = atiende;
  if (doc === 'NO APORTA') doc = '';
  // El teléfono y el correo son de quien atendió: solo sirven si es la misma persona citada.
  const mismo = !!atiende && normNombreAudiencias(atiende) === normNombreAudiencias(citado);
  if (mismo && !doc) doc = dato('ID PERSONA ATIENDE');
  const persona = citado ? Object.assign({ NOMBRE: citado, DOCUMENTO: doc },
    mismo ? { TELEFONO: dato('TELEFONO PERSONA ATIENDE'), CORREO: dato('CORREO ELECTRONICO') } : {}) : null;
  // Sin citación dejada en la visita, quien atendió no es el accionado hasta que alguien lo confirme (2026-12-30).
  const firme = !!String(f['CITADO'] || '').trim() || /\d/.test(String(f['FECHA CITACION'] || ''));
  return {
    atendio: firme ? null : persona,
    idVisita: String(f['ID_VISITA'] || '').trim(),
    fechaRadicado: fmt(primera['FECHA RADICADO']),
    fechaVisita: fmt(f['FECHA DE VISITA']),
    direccion: String(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '').trim(),
    barrio: String(f['BARRIO/VEREDA'] || f['BARRIO'] || '').trim(),
    comuna: String(f['COMUNA'] || '').trim(),
    hechos: '',
    quejosos: den ? [{ NOMBRE: den }] : [],
    infractores: firme && persona ? [persona] : [],
    numerales: procNumeralesDeVisita(f['TIPO DE INFRACCION']),
    // N° de orden de la visita (la suspensión en campo dada antes): el de la primera visita que lo tenga.
    ordenPolicia: filas.slice().sort((a, b) => nv(a) - nv(b)).map(x => (typeof ordenPoliciaDe === 'function' ? ordenPoliciaDe(x) : '').trim())
      .find(o => /^\d{4}-09-\d{1,6}\s*[A-Za-z]*$/.test(o)) || '',
    _visita: f,
  };
}

// Abrir el expediente desde una audiencia (2026-12-22, pedido del usuario): el mismo formulario, con el
// radicado, la fecha y el sustanciador de la cita. Los datos de Procesos se leen de nuevo al abrir: la
// carpeta que sigue y el N° de orden salen de ahí.
function AbrirExpedienteCitaPRC({ cita, hoyTxt, onCerrar, onHecho }) {
  const [datos, setDatos] = useStatePRC(null);
  const [error, setError] = useStatePRC('');
  const hoy = parsearFecha(hoyTxt);
  function leer() {
    setError('');
    procesosConVisitas(listarProcesos({})).then(r => { if (!r || r.ok === false || !r.procesos) throw new Error((r && r.error) || ''); setDatos(r); })
      .catch(e => setError(e.message || 'No se pudo leer Procesos.'));
  }
  useEffectPRC(() => { leer(); }, []);
  const vistas = useMemoPRC(() => (datos ? procViews(datos, hoy) : []), [datos]);
  // En el body y por encima de la hoja de la cita, que también es una ventana.
  return ReactDOM.createPortal(<div className="prc-sobre"><HojaPRC key={datos ? 'lista' : 'cargando'} onCerrar={onCerrar}>
    {datos
      ? <HojaAbrirPRC cita={cita} vistas={vistas} sueltas={(datos.actuaciones && datos.actuaciones['']) || []} hoy={hoy}
        sustanciadores={procOpcionesSustanciador('').map(_prcProp)} onCerrar={onCerrar} onHecho={(id, txt) => onHecho(txt)} />
      : <><h2 className="prc-h-hoja" id={PRC_HOJA_T}>Crear expediente</h2>
        {error ? <p className="prc-err" role="alert">{error} <button type="button" className="prc-enl" onClick={leer}>Reintentar</button></p>
          : <p className="prc-sub" role="status">Buscando la carpeta y el N° de orden que siguen…</p>}</>}
  </HojaPRC></div>, document.body);
}

// Con `cita`, el radicado, la fecha y el tipo (proceso) vienen de la audiencia y no se preguntan.
function HojaAbrirPRC({ vistas, sueltas, hoy, sustanciadores, onCerrar, onVer, onHecho, cita }) {
  const [rad, setRad] = useStatePRC(cita ? String(cita.radicado || '') : '');
  const [tipo, setTipo] = useStatePRC('Proceso');
  const sigCarpeta = useMemoPRC(() => String(vistas.reduce((m, v) => Math.max(m, parseInt(v.carpeta, 10) || 0), 0) + 1), [vistas]);
  const [carpeta, setCarpeta] = useStatePRC(sigCarpeta);
  const [selectedName, setSus] = useStatePRC(() => (cita && cita.sustanciador && (sustanciadores.find(s => procMatchesSupervisor(cita.sustanciador, s)) ||
    sustanciadores.find(s => normNombreAudiencias(s.split(' ')[0]) === normNombreAudiencias(cita.sustanciador)))) || '');
  const sus = procSelectedName(sustanciadores, selectedName);
  const [dep, setDep] = useStatePRC(procDEPENDENCIAS[0]);
  const [fechaAud, setFechaAud] = useStatePRC(cita ? formatearFecha(cita.fecha) : '');
  const [visitas, setVisitas] = useStatePRC(null);
  const [enviando, setEnviando] = useStatePRC(false);
  useRetenerCapa(enviando);
  const [error, setError] = useStatePRC('');
  const [failed, setFailed] = useStatePRC(false);
  async function loadVisits() {
    setFailed(false);
    try {
      const result = await leerVisitas();
      if (result?.ok === false || !Array.isArray(result?.datos)) throw new Error();
      setVisitas(result.datos);
    } catch { setFailed(true); }
  }
  useEffectPRC(() => { loadVisits(); }, []);
  const clave = s => (typeof claveRadicado === 'function' ? claveRadicado(s) : String(s || '').trim().toUpperCase());
  const rTxt = clave(rad);
  // Un reiterado no abre expediente propio: el caso es el principal (`reiterado` = el que se escribió).
  const casos = useMemoPRC(() => procCasosVisitas(visitas || []), [visitas]);
  const reiterado = casos.principal.has(clave(rTxt)) ? rTxt : '';
  const r = reiterado ? casos.principal.get(clave(rTxt)) : rTxt;
  const filas = useMemoPRC(() => (visitas && r ? visitas.filter(f => clave(f['RADICADO']) === clave(r)) : []), [visitas, r]);
  // Lo que se propone de la visita y quien abre puede quitar.
  const [sinNum, setSinNum] = useStatePRC(false);
  const [sinTel, setSinTel] = useStatePRC(false);
  const [esAccionado, setEsAccionado] = useStatePRC(false);   // quien atendió, confirmado aquí
  // Un radicado puede denunciar varias direcciones y cada una lleva su expediente (2026-12-22): con visitas en
  // varias se elige; y se puede abrir por una que no está en la base. '' = sin elegir · 'otra' = se escribe.
  const lugares = useMemoPRC(() => procLugares(filas), [filas]);
  const [lugar, setLugar] = useStatePRC('');
  const [otraDir, setOtraDir] = useStatePRC('');
  useEffectPRC(() => { setLugar(''); setOtraDir(''); }, [r]);
  useEffectPRC(() => { setEsAccionado(false); }, [r, lugar]);
  const otra = lugar === 'otra', elegido = lugares.find(x => x.placa === lugar);
  // Una cita cuyo radicado no está en la base (2026-12-29): la dirección se escribe si la cita no la trae.
  // Solo desde la cita; en Procesos el radicado se digita y la base detecta el equivocado.
  const sinBase = !!cita && visitas !== null && !failed && !!r && !filas.length;
  const dirCita = cita ? String(cita.direccion || '').trim() : '';
  const [dirObra, setDirObra] = useStatePRC('');
  const [fechaRad, setFechaRad] = useStatePRC('');
  const fr = fechaRad.trim(), frMal = sinBase && !!fr && (!procFechaOk(fr) || procPd(fr) > procPd(procDmy(hoy)));
  const dv = useMemoPRC(() => {
    if (sinBase) return procDatosDeCita(cita, dirCita || normalizarDireccion(dirObra), fr);
    const x = _prcDatosVisita(elegido ? procVisitasDelLugar(filas, elegido.direccion) : filas);
    // De otra dirección solo sirve la queja: la visita, el citado y la orden son de la primera.
    return x && otra ? Object.assign({}, x, { direccion: normalizarDireccion(otraDir), barrio: '', comuna: '', idVisita: '', fechaVisita: '',
      ordenPolicia: '', numerales: '', infractores: [], atendio: null, _visita: null })
      : x && x.atendio && esAccionado ? Object.assign({}, x, { infractores: [x.atendio] }) : x;
  }, [filas, lugar, otraDir, sinBase, dirObra, fr, esAccionado]);
  const faltaLugar = sinBase ? (dv.direccion ? '' : 'Escribe la dirección de la obra.') : otra ? (otraDir.trim() ? '' : 'Escribe la otra dirección.') : lugares.length && !elegido ? 'Elige la dirección.' : '';
  const ya = faltaLugar ? null : procExistingCase(vistas, r, tipo, dv && dv.direccion, otra);
  const status = !/^(\d{11}|\d{4}-\d{6}|OFICIO-\d{4}-\d{2}-\d{3})$/.test(r)
    ? 'El radicado debe tener 11 dígitos (o la forma AAAA-NNNNNN u OFICIO-AAAA-09-NNN).'
    : failed ? 'No se pudo consultar la base de visitas.' : visitas === null ? 'Buscando el radicado en la base de visitas…' : '';
  // Antes del día de la audiencia (2026-12-29): no se ha instalado, así que la apertura lleva la fecha de hoy.
  const antes = !!cita && !!procPd(formatearFecha(cita.fecha)) && procPd(formatearFecha(cita.fecha)) > procPd(procDmy(hoy));
  const fa = antes ? '' : fechaAud.trim(), faMal = !antes && tipo === 'Proceso' && (!procFechaOk(fa) || procPd(fa) > procPd(procDmy(hoy)));
  const c = carpeta.trim().toUpperCase();
  const carpUsada = tipo === 'Proceso' && c && vistas.some(v => (v.carpeta || '').toUpperCase() === c);
  const motivo = !r ? 'Escribe el radicado.'
    : ya ? (lugares.length || otra || sinBase ? 'Esa dirección ya está en Procesos.' : 'Ese radicado ya está en Procesos.')
      : status || (!dv ? 'El radicado no está en la base de visitas.' : faltaLugar ? faltaLugar
            : tipo === 'Proceso' && !/^\d{1,5}[A-Z]?$/.test(c) ? 'Escribe el número de carpeta.'
              : frMal ? 'Revisa la fecha del radicado (dd/mm/aaaa, no después de hoy).'
              : faMal ? 'Escribe la fecha de la primera audiencia (dd/mm/aaaa, no después de hoy).'
              : carpUsada ? 'Esa carpeta ya está usada.'
                : tipo === 'Proceso' && !sus ? 'Elige el sustanciador.'
                  : tipo === 'Remitido' && !dep ? 'Elige la dependencia.' : '');
  const ti = PRC_TIPO_ABRIR.find(x => x[0] === tipo);
  const motivoCaso = !!ya || !!status || !!faltaLugar;
  const contacto = dv && dv.infractores[0] ? [dv.infractores[0].TELEFONO, dv.infractores[0].CORREO].filter(Boolean).join(' · ') : '';
  async function abrir() {
    if (motivo || enviando) return;
    setEnviando(true); setError('');
    const datosVisita = Object.assign({}, dv); delete datosVisita._visita; delete datosVisita.atendio;
    if (sinNum || tipo !== 'Proceso') datosVisita.numerales = '';
    if (sinTel) datosVisita.infractores = datosVisita.infractores.map(x => Object.assign({}, x, { TELEFONO: '', CORREO: '' }));
    try {
      const res = await abrirProceso({ radicado: r, tipo, carpeta: tipo === 'Proceso' ? c : '', sustanciador: sus, dependencia: tipo === 'Remitido' ? dep : '',
        fechaAudiencia: tipo === 'Proceso' ? fa : '', datosVisita, otraDireccion: otra, ...(sinBase ? { deCita: true } : {}) });
      if (!res || res.ok === false) setError((res && res.error) || 'No se pudo crear.');
      else onHecho(res.proceso && res.proceso.ID, tipo === 'Proceso'
        ? 'Exp. ' + c + ' creado' + (res.proceso && res.proceso.NUMERO_ORDEN ? ' con el N° de orden ' + res.proceso.NUMERO_ORDEN : '') +
          (res.visitasAnotadas === null ? '. No se pudo anotar en la visita: avisa al administrador.' : cita ? '.' : '. Completa los datos del caso.')
        : tipo === 'Remitido' ? 'Registrado: se remite a ' + dep + '. Falta el memorando.' : 'Registrado sin infracción. Falta responder al quejoso.',
        tipo === 'Proceso' && !res.proceso?.NUMERO_ORDEN);
    } catch (e) { setError(e.message); }
    setEnviando(false);
  }
  return <>
    <h2 className="prc-h-hoja" id={PRC_HOJA_T}>Crear expediente</h2>
    {cita
      ? <div className="prc-sub">{[nombrePropio(String(cita.citado || '').replace(/\s*-\s*C\.?\s*C\.?.*$/i, '')), 'Rad. ' + r, dv && dv.direccion].filter(Boolean).join(' · ')}</div>
      : null}
    {!cita && <div className="prc-campo"><label htmlFor="prc_aRad">Radicado</label>
      <input id="prc_aRad" value={rad} onChange={e => setRad(e.target.value)} inputMode="numeric" aria-describedby="prc_aRadAy" />
      <span className="ayuda" id="prc_aRadAy">{ya ? <>Ya está en Procesos: {procTitulo(ya)} · {ya.dir}. <button type="button" className="prc-enl" onClick={() => onVer(ya.id)}>Ver</button></>
        : lugares.length || otra ? ''
        : dv ? [dv.direccion, dv.barrio, dv.fechaVisita ? 'visita del ' + dv.fechaVisita : ''].filter(Boolean).join(' · ') : ''}</span></div>}
    {reiterado && <div className="prc-note" role="status">{reiterado} es reiterado de {r}: el expediente se abre con {r}.</div>}
    {!status && !sinBase && dv && (lugares.length > 0 || otra || ya) && <div className="prc-campo"><span className="lbl" id="prc_lDir">Dirección</span>
      {(lugares.length > 0 || otra) && <div role="radiogroup" aria-labelledby="prc_lDir">
        {(lugares.length ? lugares : [{ placa: '', direccion: (procExistingCase(vistas, r, tipo) || {}).dir || _prcDatosVisita(filas).direccion || 'La de la visita' }]).map(x => {
          const exp = procExistingCase(vistas, r, tipo, x.direccion);
          return <label key={x.placa} className={'prc-opc' + (lugar === x.placa ? ' on' : '')}><input type="radio" name="prc_dir" checked={lugar === x.placa} onChange={() => setLugar(x.placa)} />
            <span>{x.direccion}{exp && <span className="por">Ya está en Procesos: {procTitulo(exp)}</span>}</span></label>;
        })}
        <label className={'prc-opc' + (otra ? ' on' : '')}><input type="radio" name="prc_dir" checked={otra} onChange={() => setLugar('otra')} />
          <span>Otra dirección del mismo radicado</span></label></div>}
      {otra && <input id="prc_aDir" aria-label="Otra dirección" value={otraDir} onChange={e => setOtraDir(e.target.value)} placeholder="Ej. CL 50 # 32-10" />}
      {!lugares.length && !otra && <button type="button" className="prc-enl" onClick={() => setLugar('otra')}>Abrir por otra dirección del mismo radicado</button>}
    </div>}
    {sinBase && !status && (!ya || !dirCita) && <>
      <div className="prc-note" role="status">Este radicado no tiene visita. Revisa que el N° de orden no se haya dado ya en papel.</div>
      <div className="prc-dos" style={{ alignItems: 'end' }}>
        {!dirCita && <div className="prc-campo"><label htmlFor="prc_aObra">Dirección de la obra</label>
          <input id="prc_aObra" value={dirObra} onChange={e => setDirObra(e.target.value)} placeholder="Ej. CL 50 # 32-10" /></div>}
        <div className={'prc-campo' + (frMal ? ' err' : '')}><label htmlFor="prc_aFr">Fecha del radicado (opcional)</label>
          <input id="prc_aFr" value={fechaRad} onChange={e => setFechaRad(_prcMascara(e.target.value, /^insert/.test(e.nativeEvent?.inputType || '')))}
            onBlur={e => setFechaRad(_prcCompletar(e.target.value))} placeholder="dd/mm/aaaa" inputMode="numeric" /></div></div></>}
    {tipo === 'Proceso' && !motivoCaso && dv && (dv.numerales || dv.atendio || contacto) && <fieldset className="prc-traer"><legend>Se trae de la visita{dv.fechaVisita ? ' del ' + dv.fechaVisita : ''}</legend>
      {dv.numerales && <label><input type="checkbox" checked={!sinNum} onChange={e => setSinNum(!e.target.checked)} />
        <span>Numerales {dv.numerales}</span></label>}
      {dv.atendio && <label><input type="checkbox" checked={esAccionado} onChange={e => setEsAccionado(e.target.checked)} />
        <span>{_prcProp(dv.atendio.NOMBRE)} atendió la visita y no se le dejó citación. Marca si es el accionado.</span></label>}
      {contacto && <label><input type="checkbox" checked={!sinTel} onChange={e => setSinTel(!e.target.checked)} />
        <span>Contacto de {_prcProp(dv.infractores[0].NOMBRE)}: {contacto}</span></label>}</fieldset>}
    {tipo === 'Proceso' && <div className="prc-order" role="status"><b>N° de orden</b>
      <span>{procOrderPreview(r, ya, sueltas, dv, status)}</span></div>}
    {failed && !ya && <div className="prc-note prc-err" role="alert">Falló la consulta de visitas ·
      <button type="button" className="prc-enl" onClick={loadVisits}>Reintentar</button></div>}
    {!cita && <div className="prc-campo"><span className="lbl" id="prc_lTi">¿Qué pasó con el radicado?</span>
      <div role="radiogroup" aria-labelledby="prc_lTi">{PRC_TIPO_ABRIR.map(([k, n, d]) => (
        <label key={k} className={'prc-opc' + (tipo === k ? ' on' : '')}><input type="radio" name="prc_ti" checked={tipo === k} onChange={() => setTipo(k)} />
          <span>{n}<span className="por">{d}</span></span></label>))}</div></div>}
    <div className="prc-dos">
      {tipo === 'Proceso' && <div className={'prc-campo' + (carpUsada ? ' err' : '')}><label htmlFor="prc_aCarp">Carpeta</label>
        <input id="prc_aCarp" value={carpeta} onChange={e => setCarpeta(e.target.value)} inputMode="numeric" />
        {carpUsada && <span className="ayuda">Ya es de otro proceso. Sigue la {sigCarpeta}.</span>}</div>}
      {tipo === 'Proceso' && !antes && <div className={'prc-campo' + (faMal && fa ? ' err' : '')}><label htmlFor="prc_aFa">Fecha de la primera audiencia</label>
        <div className="prc-date"><input id="prc_aFa" value={fechaAud}
          onChange={e => setFechaAud(_prcMascara(e.target.value, /^insert/.test(e.nativeEvent?.inputType || '')))}
          onBlur={e => setFechaAud(_prcCompletar(e.target.value))} placeholder="dd/mm/aaaa" inputMode="numeric" />
          <button type="button" className="prc-btn tinte" onClick={() => setFechaAud(procDmy(hoy))}>Hoy</button></div></div>}
    </div>
    {tipo === 'Remitido' && <div className="prc-campo"><span className="lbl" id="prc_lDep">Se remite a</span>
      <div id="prc_aDep" className="au-chips-per" role="group" aria-labelledby="prc_lDep">{procDEPENDENCIAS.map(d =>
        <ChipAU key={d} on={dep === d} onClick={() => setDep(d)}>{d}</ChipAU>)}</div></div>}
    <div className="prc-campo"><span className="lbl" id="prc_lSus">Sustanciador</span>
      <div id="prc_aSus" className="au-chips-per" role="group" aria-labelledby="prc_lSus">{sustanciadores.map(s =>
        // Fuera de Proceso es opcional: tocar el elegido lo quita (antes era «Elige…»).
        <ChipAU key={s} on={sus === s} onClick={() => setSus(sus === s && tipo !== 'Proceso' ? '' : s)}>{s}</ChipAU>)}</div></div>
    {error && <p className="prc-err" role="alert">{error}</p>}
    <div className="prc-pie"><span className="motivo">{motivo}</span>
      <button type="button" className="prc-btn" disabled={enviando} onClick={onCerrar}>Cancelar</button>
      <button type="button" className="prc-btn lleno" disabled={!!motivo || enviando} onClick={abrir} aria-busy={enviando || undefined}>{enviando ? 'Guardando…' : ti[3]}</button></div>
  </>;
}

window.ProcesosScreen = ProcesosScreen;
