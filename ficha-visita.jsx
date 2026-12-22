// ═══════════════════════════════════════════════════════════════
// ficha-visita.jsx — FichaVisita: la ficha única de la visita (v5, 2026-12-04)
//
// Según la propuesta B de propuesta-ficha-v5.html (decisión del usuario:
// «Pasar la v5 a la app»): una sola superficie. El caso en una banda a todo
// el ancho bajo la dirección; la lectura a la izquierda y, a la derecha,
// un panel de propiedades —entregables, recorrido y lugar— siempre
// abierto, sin pliegues. La misma en Mis visitas, Buscar, «Ver datos» y
// el Tablero.
//
//   · Arriba, fijo al bajar: estado con su anillo y su reloj, la dirección y
//     la acción principal (una sola).
//   · Debajo: el lugar y las acciones secundarias. En un caso de oficio no
//     van la fecha de radicado ni el denunciante (decisión del usuario
//     2026-12-04: son de la PQR).
//   · Expediente y radicado, dos datos separados del mismo tamaño (nunca
//     el radicado más grande; decisión del usuario).
//   · «Para cerrar la visita» (iniciada) o «Documentos» (completada /
//     cerrada con documentos): renglones planos, lo que falta primero.
//   · «Recorrido»: los hitos del caso en vertical, con dónde está detenida.
//   · Visita sin empezar: sin bloques; recorrido y lugar, a dos columnas.
//   · El mapa siempre en el mismo sitio del árbol de React (cada instancia
//     nueva es una carga facturable): el reordenamiento en angosto es CSS.
//   · Botón lleno: el del inspector («Iniciar / Continuar visita»). Con la
//     gestión del administrador presente, «Continuar» pasa a tinte solo
//     cuando «Completar» va lleno, con la visita lista para cerrar (2026-12-16,
//     corrige la del 2026-12-04: lleno lo que se puede hacer ahora).
// Solo lectura: no edita nada.
// ═══════════════════════════════════════════════════════════════
const { useState: useStateFV, useEffect: useEffectFV, useRef: useRefFV } = React;

// El scroller de la ficha depende de quién la aloja: el panel de Mis visitas
// y de Buscar (.mv-panel), la hoja del modal o el panel del Tablero (.tb-panel).
function _scrollerFV(el) {
  return el && el.closest ? el.closest('.mv-panel, .fv-hoja, .tb-panel') : null;
}

// Estado en palabra (el anillo solo no basta).
const _PALABRA_FV = {
  PENDIENTE:  'Pendiente',
  ASIGNADO:   'Asignada',
  INICIADO:   'Iniciada',
  COMPLETADO: 'Completada',
  CERRADO:    'Cerrada sin visita',
};

// Código catastral de 30 dígitos en sus tramos (05 088 01 00 …): leído de
// corrido no se puede dictar ni cotejar. Otra forma de código se deja igual.
const _TRAMOS_NPN_FV = [2, 3, 2, 2, 2, 2, 4, 4, 1, 2, 2, 4];
function _npnAgrupadoFV(cod) {
  const d = String(cod || '').replace(/\D/g, '');
  if (d.length !== 30) return String(cod || '').trim();
  let i = 0;
  return _TRAMOS_NPN_FV.map(n => { const t = d.slice(i, i + n); i += n; return t; }).join(' ');
}

// El predio: código y ficha; solo los que tengan dato. El código se copia (se
// pega en el Sheet o en catastro). Las coordenadas ya no se muestran (tarjeta
// única, 2026-12-18): el mapa las dice y, en un «Punto GPS» sin dirección,
// «Copiar ubicación» va bajo el mapa (_coordsFV).
function _predioFV(f) {
  const cod = String(f['CODIGO CATASTRAL'] || f['CATASTRAL'] || '').trim();
  return [
    cod && { l: 'Código catastral', v: _npnAgrupadoFV(cod), copia: cod.replace(/\s/g, ''), ancho: true, npn: true },
    { l: 'Ficha predial', v: String(f['N° FICHA PREDIAL'] || f['N FICHA PREDIAL'] || '').trim(), fuerte: true },
  ].filter(p => p && p.v);
}

function _coordsFV(f, point) {
  const lat = normalizarCoord(f['LATITUD'], 'lat');
  const lon = normalizarCoord(f['LONGITUD'], 'lon');
  // Misma prioridad que el mapa cuando el punto solo figura en la dirección.
  const coords = lat != null && lon != null ? { lat, lon } : point;
  return coords.lat.toFixed(6) + ', ' + coords.lon.toFixed(6);
}

// «lun 14/12/2026» desde «14/12/2026».
const _DIAS_FV = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
function _diaFechaFV(txt) {
  const m = String(txt || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return String(txt || '');
  return _DIAS_FV[new Date(+m[3], +m[2] - 1, +m[1]).getDay()] + ' ' + txt;
}

// «Copiar» junto a un dato: dice «Copiado» dos segundos (y lo anuncia).
function CopiarFV({ texto, etiqueta = 'Copiar' }) {
  const [hecho, setHecho] = useStateFV(false);
  useEffectFV(() => {
    if (!hecho) return;
    const t = setTimeout(() => setHecho(false), 2000);
    return () => clearTimeout(t);
  }, [hecho]);
  const copiar = () => {
    const ok = () => setHecho(true);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(texto).then(ok).catch(() => {});
    }
  };
  return (
    <button type="button" className={'fv-copiar' + (hecho ? ' hecho' : '')} onClick={copiar}
      aria-live="polite">{hecho ? 'Copiado' : etiqueta}</button>
  );
}

// El predio, sin caja: renglones de dato · valor. En «El lugar» de la ficha
// va sin su título (el rótulo de la sección ya dice dónde está); `sinTitulo`
// lo permite por si se usa en otro sitio.
function _PredioFV({ pares, sinTitulo }) {
  if (!pares.length) return null;
  return (
    <section className="fv-bloque">
      {!sinTitulo && <h2 className="fv-bt">El predio</h2>}
      <dl className="fv-datos-dl">
        {pares.map(p => (
          <div key={p.l} className={p.ancho ? 'ancho' : undefined}>
            <dt>{p.l}</dt>
            <dd className={(p.npn ? 'fv-npn' : '') + (p.fuerte ? ' fuerte' : '')}>
              {p.v}{p.copia && <CopiarFV texto={p.copia} />}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// Lo que ya existe, con su enlace; la carpeta de la visita al final.
function _documentosFV(f) {
  const docs = _entregablesMV(f).filter(e => e.link);
  if (f['LINK_DRIVE']) docs.push({ n: 'Carpeta de la visita', link: f['LINK_DRIVE'] });
  return docs;
}

// El proceso del caso (2026-12-22): en qué va, sin salir de la visita. Primero la copia del equipo y luego lo
// del servidor. Sin proceso no dice nada; solo para quien puede ver Procesos.
function ProcesoFV({ f, usuario }) {
  const ve = !!usuario && screenAccess(usuario).procesos;
  const [datos, setDatos] = useStateFV(null);
  const [fallo, setFallo] = useStateFV(false);
  const [vuelta, setVuelta] = useStateFV(0);
  useEffectFV(() => {
    if (!ve) return undefined;
    let vivo = true, fresco = false;
    setFallo(false);
    copiaProcesos().then(c => c && procesosConVisitas(c.r)).then(r => { if (vivo && !fresco && r) setDatos(r); }).catch(() => {});
    _auProcesosAsociables().then(r => { if (vivo) { fresco = true; setDatos(r); } }).catch(() => { if (vivo) setFallo(true); });
    return () => { vivo = false; };
  }, [ve, vuelta]);
  const hoy = new Date();
  const relacion = React.useMemo(() => (datos && datos.procesos ? procRelacion(procViews(datos, hoy)) : null), [datos]);
  if (!ve) return null;
  if (!relacion) {
    return <div className="fv-caso-l">{fallo
      ? <span role="alert">No se pudo consultar el proceso. <button type="button" className="fv-lnk" onClick={() => setVuelta(n => n + 1)}>Reintentar</button></span>
      : <span role="status">Consultando el proceso…</span>}</div>;
  }
  const rel = relacion({ idVisita: f['ID_VISITA'], radicado: f['RADICADO'], ordenPolicia: ordenPoliciaDe(f), expediente: expedienteDe(f) });
  return rel.views.slice(0, 3).map(v => (
    <div className="fv-caso-l" key={v.id}>
      <span>Proceso <b>{procTitulo(v)}</b>{rel.views.length > 1 && v.dir ? ' · ' + v.dir : ''} · {procResumenCaso(v, hoy)}</span>
      <button type="button" className="fv-lnk fv-lnk-proc" onClick={() => window.dispatchEvent(new CustomEvent('cu-ir-proceso', { detail: { id: v.id } }))}>Ver proceso</button>
    </div>));
}

// Reiterados del caso: el «Ver» solo si su PDF existe (un solo pedido por
// visita, el mismo que hace ReiteradosVD). Sin PDF, solo el número.
function useReiteradosFV(f) {
  const principal = claveRadicado(String(f['RADICADO'] || '').trim());
  const reits = radicadosReiterados(f).filter(r => r !== principal);
  const [links, setLinks] = useStateFV({});
  const [estado, setEstado] = useStateFV('');   // '' | 'buscando' | 'error'
  const [vuelta, setVuelta] = useStateFV(0);
  const clave = reits.join(',');
  useEffectFV(() => {
    setLinks({});
    setEstado('');
    // Quien gestiona los reiterados los ve en su sección, que hace su consulta.
    if (!reits.length || puede('reiterados')) return;
    let vivo = true;
    setEstado('buscando');
    linksPdfReiterados(reits)
      .then(r => { if (!vivo) return; if (r && r.links) { setLinks(r.links); setEstado(''); } else setEstado('error'); })
      .catch(() => { if (vivo) setEstado('error'); });
    return () => { vivo = false; };
  }, [clave, vuelta]);
  return { reits, links, estado, reintentar: () => setVuelta(v => v + 1) };
}

function FichaVisita({ f, searchDetails, usuario, verPrioridad, onContinuar, onCerrar, gestion, visitas, onElegirVisita }) {
  const raizRef = useRefFV(null);
  const fijaRef = useRefFV(null);
  const ladoRef = useRefFV(null);
  const [ladoFijo, setLadoFijo] = useStateFV(false);
  const [ladoTop, setLadoTop] = useStateFV(0);
  // La visita se está abriendo (irContinuar, app.jsx): el botón lo dice.
  const abriendoIdx = useAbriendoVisita();
  const abriendo = !!f && abriendoIdx === f._idx;
  // «Pedir cita» desde la ficha: la misma hoja del «+», con el caso ya puesto.
  const [pidiendoCita, setPidiendoCita] = useStateFV(false);
  const { reits, links: linksReits, estado: estadoReits, reintentar: reintentarReits } = useReiteradosFV(f);
  const linkMapa = useLinkMapaVisita(f);
  // «Agregar reiterado» vive en «Más» de la gestión (gestion-visita.jsx), que
  // avisa con un evento; sin reiterados la sección no se pinta hasta entonces.
  const [agregandoReit, setAgregandoReit] = useStateFV(false);
  useEffectFV(() => {
    setAgregandoReit(false);
    const alPedir = e => { if (e.detail && e.detail.fila === f._idx) setAgregandoReit(true); };
    window.addEventListener('cu-agregar-reiterado', alPedir);
    return () => window.removeEventListener('cu-agregar-reiterado', alPedir);
  }, [f._idx]);

  // Estado como lo agrupa Buscar (estadoBuscarDe, utils.js): las variantes de
  // V2 se pliegan a las de la app y lo cerrado por otra vía o NO COMPETENCIA
  // es CERRADO — se consulta, no se inicia ni se continúa.
  const est = estadoBuscarDe(f);
  const cerrada = est === 'CERRADO';
  const completa = est === 'COMPLETADO';
  const terminada = completa || cerrada;
  const viva = !terminada;
  const empezada = est === 'INICIADO' || terminada;
  const canRepeat = puede('reiterados', usuario);
  // La gestión del admin (Buscar, «Ver datos») solo pinta algo en una visita
  // viva o cuando hay seguimiento que abrir; para la regla del botón lleno
  // basta con la viva: ahí siempre trae acciones.
  const conGestion = !!gestion && viva;
  // «Ver en Programación» de la inspección al lugar: admin y supervisores.
  const veAgendaInsp = !!usuario && screenAccess(usuario).agenda;
  const dir = f['DIRECCION INFRACCION'] || f['DIRECCION'] || 'Sin dirección';
  const dirTxt = direccionVisible(dir);
  const originalPlace = [f['BARRIO/VEREDA'] || f['BARRIO'], f['COMUNA'] ? 'Comuna ' + f['COMUNA'] : ''].filter(Boolean).join(' · ');
  const place = searchDetails && searchDetails.location;
  const visiblePlace = place
    ? [place.barrio, place.rural ? 'Rural' : place.comuna && 'Comuna ' + place.comuna].filter(Boolean).join(' · ')
    : originalPlace;
  // visitadoresBD devuelve el texto de la columna («A / B»), no una lista.
  const quienes = String(visitadoresBD(f) || '').split(/\s*[\/,]\s*/).map(s => s.trim()).filter(Boolean);
  const yo = String((usuario && usuario.usuario) || '').trim().toUpperCase();
  const esMia = !!yo && !!quienes.length && quienes[0].toUpperCase() === yo;

  // Otra visita: la ficha vuelve arriba.
  useEffectFV(() => {
    const raiz = raizRef.current;
    if (!raiz) return;
    const scroller = _scrollerFV(raiz);
    if (scroller) scroller.scrollTop = 0;
  }, [f._idx]);

  // Sombra al bajar: sin ella, la cabecera flota sobre el texto sin cortarlo.
  // En la hoja del celular, la dirección de la barra de arriba aparece solo
  // cuando el título grande ya se fue (antes salía dos veces seguidas).
  useEffectFV(() => {
    const raiz = raizRef.current;
    if (!raiz) return;
    const scroller = _scrollerFV(raiz);
    if (!scroller) return;
    const alScroll = () => {
      raiz.classList.toggle('fv-bajo', scroller.scrollTop > 4);
      const fija = fijaRef.current;
      raiz.classList.toggle('fv-pasada', !!fija && scroller.scrollTop > fija.offsetTop + fija.offsetHeight - 56);
    };
    alScroll();
    scroller.addEventListener('scroll', alScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', alScroll);
  }, []);

  // Panel derecho fijo al bajar (en ancho; angosto el aside va con display:
  // contents). Si cabe entero en lo visible (menos la gestión del pie, que
  // tapa el final), se queda arriba. Si no cabe, baja con el resto hasta que
  // asoma su final y ahí se queda (top negativo): antes subía entero y dejaba
  // el carril vacío al llegar abajo (2026-12-09).
  useEffectFV(() => {
    const raiz = raizRef.current, lado = ladoRef.current;
    if (!raiz || !lado || typeof ResizeObserver === 'undefined') return;
    const scroller = _scrollerFV(raiz);
    if (!scroller) return;
    const medir = () => {
      const aside = lado.parentElement;
      const ancho = !!aside && getComputedStyle(aside).display !== 'contents';
      const pie = raiz.querySelector('.fv-gestion-pie');
      const libre = scroller.clientHeight - (pie ? pie.offsetHeight : 0);
      setLadoFijo(ancho);
      setLadoTop(Math.min(0, Math.round(libre - lado.offsetHeight)));
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(lado); ro.observe(scroller);
    return () => ro.disconnect();
  }, [f._idx]);

  // Junto al estado: solo el motivo de una cerrada o el día de una asignada
  // para más adelante. Sin demoras (tarjeta única, decisión del usuario
  // 2026-12-18: la ficha no lleva faltantes ni avisos; la demora vive en
  // Atención de Inicio).
  let reloj = '';
  if (cerrada) {
    reloj = motivoCierreBuscar(f);
  } else if (est === 'ASIGNADO' || (est === 'PENDIENTE' && quienes.length > 0)) {
    const futura = asignacionFutura(f);
    if (futura) reloj = 'Programada para el ' + fechaCortaDia(futura);
  }

  const linkPqr = linkPdfRadicado(f);
  // Cada bloque solo con lo diligenciado; sin dato, el bloque no sale.
  const bloques = bloquesFicha(f, usuario).filter(b => b.campos.length > 0);
  const predio = _predioFV(f);
  const addressPoint = puntoDesdeTextoCoord(dir);
  const coordsGps = addressPoint ? _coordsFV(f, addressPoint) : '';

  // Datos del caso: cada uno solo si tiene algo que decir.
  const exp = expedienteDe(f);
  const rad = String(f['RADICADO'] || '').trim();
  const deOficio = /^OFICIO/i.test(rad);
  const nVisita = String(f['N° VISITA'] || f['N VISITA'] || '').trim();
  const conVisitasCaso = !!(visitas && visitas.length > 1 && onElegirVisita);
  // Consultando una visita cerrada del caso con otra abierta: un enlace a esa
  // (antes, un mensaje de dos renglones en la gestión).
  const otraViva = conVisitasCaso && terminada
    ? numerarVisitasRadicado(visitas).find(x => x.f._idx !== f._idx && ['ASIGNADO', 'INICIADO'].includes(estadoBuscarDe(x.f)))
    : null;
  const fRadicado = deOficio ? '' : formatearFecha(f['FECHA RADICADO'] || '');
  const inspLugar = esInspeccionLugar(f);
  // Asignada solo mientras está asignada (en pendiente tampoco).
  const fAsignada = est === 'ASIGNADO' && !inspLugar ? formatearFecha(f['FECHA ASIGNACION VISITA'] || '') : '';
  const fVisita = formatearFecha(f['FECHA DE VISITA'] || '');
  const denunciante = deOficio ? '' : String(f['DENUNCIANTE/REMITENTE'] || f['DENUNCIANTE'] || '').trim();
  const prioTxt = verPrioridad ? String(f['PRIORIDAD'] || '').trim() : '';
  const cita = viva ? citaVisitaTexto(f) : null;
  const citaRaw = String(f['FECHA CITACION'] || '').trim();
  const citaTxt = cita
    ? [formatearFecha(citaRaw.split(' · ')[0]), citaRaw.split(' · ')[1]].filter(Boolean).join(' · ')
    : '';
  // El inspector no se lee a sí mismo como «Inspector»; con acompañantes, «Tú +N».
  const inspectorTxt = searchDetails ? searchDetails.visitors[0] : !quienes.length ? ''
    : esMia ? (quienes.length > 1 ? 'Tú +' + (quienes.length - 1) : '')
    : titleCaseNombre(quienes[0]) + (quienes.length > 1 ? ' +' + (quienes.length - 1) : '');

  // El supervisor pide cita desde la entrada global o Audiencias, como antes.
  const ordenCita = ordenPoliciaDe(f);
  const puedePedirCita = viva && usuario && puede('pedirCita', usuario) && usuario.rol !== 'SUPERVISOR' &&
    !citaVisitaTexto(f) && !!(rad || normOrdenAudiencias(ordenCita));

  // Acción principal (una sola). Va llena salvo que la gestión del admin ya
  // tenga su «Completar» lleno, que pasa solo con la visita lista para cerrar
  // (auditoría F27, decisión del usuario 2026-12-16: lleno lo que se puede
  // hacer ahora; antes, con la gestión presente, «Continuar» iba siempre en tinte).
  const decision = accionVisita(f, usuario, visitas || [], new Date());
  const puedeAbrir = viva && !!onContinuar && ['iniciar', 'continuar'].includes(decision.accion);
  const diligenciaOtro = !puedeAbrir && viva && quienes.length > 0 && !esMia;
  // En Buscar, el encabezado identifica al responsable y el caso muestra
  // también a los acompañantes, sin repetir el nombre del encabezado.
  const team = searchDetails ? searchDetails.visitors.slice(diligenciaOtro ? 1 : 0).join(' / ')
    : !diligenciaOtro && inspectorTxt;
  const completarLleno = conGestion && puede('completar', usuario) && est === 'INICIADO' && entregablesFaltantes(f).length === 0;
  const principal = puedeAbrir
    ? <button type="button" className={'fv-btn' + (completarLleno ? '' : ' lleno')}
        onClick={() => onContinuar(f._idx, f)} disabled={abriendo} aria-busy={abriendo || undefined}>
        {abriendo ? <><span className="spinner-btn" aria-hidden="true" /> Abriendo…</>
          : (est === 'INICIADO' ? 'Continuar visita' : 'Iniciar visita')}
      </button>
    // Regla del diligenciador: al co-asignado se le dice quién la diligencia
    // («Inspector: X», decisión del usuario 2026-12-04; antes «La lleva X»).
    : diligenciaOtro
      ? <span className="fv-lleva">Inspector: <b>{inspectorTxt}</b></span>
      : decision.motivo ? <span className="fv-lleva">{decision.motivo}</span> : null;

  // «Documentos»: lo que ya existe, con «Abrir». Lo que falta no se lista
  // (decisión del usuario 2026-12-18); «Completar» de la gestión lo dice.
  const docs = empezada ? _documentosFV(f) : [];

  // «Recorrido» (maqueta v5): los hitos del caso en orden, solo los que
  // aplican. Punto lleno = hecho; anillo = donde está detenida (la visita si
  // está asignada, completada si está iniciada); hueco gris = lo que falta
  // después. `d` puede ser texto o JSX (la inspección lleva nota y enlace).
  const fechaInsp = formatearFecha(f['FECHA ASIGNACION VISITA'] || '');
  const pasosRec = [];
  if (fRadicado) pasosRec.push({ q: 'Radicada', d: fRadicado });
  if (fAsignada) pasosRec.push({ q: 'Asignada', d: fAsignada });
  if (inspLugar) pasosRec.push({
    q: 'Inspección al lugar',
    d: <>{(fechaInsp || '—') + (horaProgramadaDe(f) ? ' · ' + horaCortaInspeccion(horaProgramadaDe(f)) : '')}
      {f['NOTA_DILIGENCIA'] && <span className="fv-nota">{f['NOTA_DILIGENCIA']}</span>}
      {veAgendaInsp && (
        <button type="button" className="fv-lnk fv-lnk-bloque" onClick={() => window.dispatchEvent(new CustomEvent('cu-ir-agenda-inspeccion',
          { detail: { fecha: fechaInsp, fila: f._idx, radicado: rad } }))}>Ver en la Agenda de visitas</button>
      )}</>,
  });
  // Solo hitos que ya pasaron o están programados: nada de «Sin iniciar» ni
  // «Sin completar». El anillo marca el último paso de una visita viva.
  if (fVisita) pasosRec.push({ q: 'Visita', d: fVisita, st: est === 'INICIADO' ? 'ahora' : '' });
  if (completa) pasosRec.push({ q: 'Completada', d: formatearFecha(f['FECHA DEVOLUCION'] || '') });
  if (viva && inspLugar && !fVisita && pasosRec.length) pasosRec[pasosRec.length - 1].st = 'ahora';
  if (citaTxt) pasosRec.push({ q: 'Audiencia', d: citaTxt, st: 'luego', rojo: !!(cita && cita.urgente) });

  return (
    <div className={'fv' + (conGestion ? ' fv-con-gestion' : '') + (ladoFijo ? ' fv-lado-fijo' : '')} ref={raizRef}>
      {puedePedirCita && pidiendoCita && (
        <PedirCitaGlobal usuario={usuario}
          casoInicial={{ radicado: rad, ordenPolicia: normOrdenAudiencias(ordenCita) ? ordenCita : '', direccion: String(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '') }}
          onCerrar={() => setPidiendoCita(false)} />
      )}

      {/* Hoja en el celular: volver y la dirección siempre a la vista. */}
      {onCerrar && (
        <div className="fv-hoja-bar">
          <button type="button" onClick={onCerrar} aria-label="Volver"><Icon.ArrowLeft size={22} /></button>
          <span>{dirTxt}</span>
        </div>
      )}

      {/* ── Dos columnas desde arriba (≥820 px): a la izquierda la cabecera,
          el caso y la lectura; a la derecha el panel de propiedades, que arranca
          a la altura de la dirección. Angosto: una sola columna con order. El
          mapa siempre en el mismo sitio del árbol: cada instancia nueva es una
          carga facturable. ── */}
      <div className={'fv-cuerpo' + (!empezada ? ' fv-sin-datos' : '')}>
      <div className="fv-prin">
      {/* ── Lo fijo: estado · dirección · acción principal ── */}
      <div className={'fv-fija' + (onCerrar ? ' con-cerrar' : '')} ref={fijaRef}>
        <div className="fv-fija-id">
          {/* Con varias visitas el estado es el selector («Visita 2 ▾ ◑
              Iniciada»): queda fijo al bajar y dice de qué visita es todo. */}
          <div className="fv-estado">
            {conVisitasCaso
              ? <_VisitasCasoFV visitas={visitas} actual={f} onElegir={onElegirVisita} est={est} />
              : <><EstadoAnillo estado={est} />
                  <span className={'fv-e fv-e-' + String(est || '').toLowerCase()}>{_PALABRA_FV[est] || est || '—'}</span></>}
            {reloj && <><span className="fv-sep" aria-hidden="true">·</span>
              <span className="fv-reloj">{reloj}</span></>}
            {otraViva && (
              <button type="button" className="fv-lnk fv-otra" onClick={() => onElegirVisita(otraViva.f)}>
                Ver {otraViva.n != null ? 'visita ' + otraViva.n : 'la visita'} · {_PALABRA_FV[estadoBuscarDe(otraViva.f)]}
              </button>
            )}
          </div>
          <h2 className="fv-dir" title={dir}>{dirTxt}</h2>
        </div>
        {principal && <div className="fv-acc">{principal}</div>}
        {onCerrar && (
          <button type="button" className="fv-cerrar" onClick={onCerrar} aria-label="Cerrar"><Icon.Close size={20} /></button>
        )}
      </div>

      {/* ── Lugar y acciones secundarias ── */}
      <div className="fv-ident">
        <div className="fv-lugar-l">
          {f['REFERENCIA_DIRECCION'] && <><b>{f['REFERENCIA_DIRECCION']}</b> · </>}
          {visiblePlace}
          {originalPlace && originalPlace.toUpperCase() !== visiblePlace.toUpperCase() &&
            <div className="fv-nota">En la hoja figura {originalPlace}</div>}
        </div>
        {inspLugar && viva && !fVisita && fechaInsp && (
          <div className="fv-prog">Inspección al lugar · {_diaFechaFV(fechaInsp)}
            {horaProgramadaDe(f) ? ' · ' + horaCortaInspeccion(horaProgramadaDe(f)) : ''}</div>
        )}
        {(linkPqr || (viva && linkMapa) || puedePedirCita) && (
          <div className="fv-acc2">
            {linkPqr && (
              <a className="fv-btn" href={linkPqr} target="_blank" rel="noopener noreferrer"
                title="Abrir el PDF de la PQR radicada (pestaña nueva)">Ver PQR</a>
            )}
            {viva && linkMapa && (
              <a className="fv-btn fv-llegar" href={linkMapa} target="_blank" rel="noopener noreferrer"
                title="Abrir la ubicación en Google Maps (pestaña nueva)"><Icon.Pin size={18} /> Cómo llegar</a>
            )}
            {puedePedirCita && (
              <button type="button" className="fv-btn" onClick={() => setPidiendoCita(true)}>Pedir cita</button>
            )}
          </div>
        )}
      </div>

      {/* ── El caso en dos renglones (tarjeta única, 2026-12-18): la
          referencia y las personas. Expediente y radicado del mismo tamaño. ── */}
      <section className="fv-caso" aria-label="El caso">
        <div className="fv-caso-l">
          {exp && <span><b>Exp. {exp}</b></span>}
          <span>Radicado <b>{rad || '—'}</b></span>
          {nVisita && !conVisitasCaso && <span>Visita <b>{nVisita}</b></span>}
          {fVisita && <span>Visitada <b>{fVisita}</b></span>}
          {prioTxt && (
            // «7 - Alto» como viene de la BD; rojo desde 8.
            <span>Prioridad <b className={parseInt(prioTxt, 10) >= 8 ? 'alta' : undefined}>{prioTxt.replace(/\s*-\s*/, ' · ')}</b></span>
          )}
          {/* Quien gestiona los ve con «Quitar» en su sección, más abajo. */}
          {reits.length > 0 && !canRepeat && (
            <span className="fv-reits">Reiterados {reits.map(r => (
              <b key={r}>{r}{linksReits[r] && (
                <a className="fv-lnk" href={linksReits[r]} target="_blank" rel="noopener noreferrer"
                  title="Abrir el PDF de la PQR reiterada">Ver</a>
              )}</b>
            ))}
              {estadoReits === 'buscando' && <span role="status"> · buscando el PDF…</span>}
              {estadoReits === 'error' && <span role="alert"> · no se pudo comprobar el PDF{' '}
                <button type="button" className="fv-lnk" onClick={reintentarReits}>Reintentar</button></span>}
            </span>
          )}
        </div>
        {(team || denunciante) && (
          <div className="fv-caso-l">
            {team && <span><b>{team}</b></span>}
            {denunciante && <span>Denunciante <b>{denunciante}</b></span>}
          </div>
        )}
        <ProcesoFV f={f} usuario={usuario} />
      </section>

        {((empezada && bloques.length > 0) || (canRepeat && (reits.length > 0 || agregandoReit))) && (
          <div className="fv-datos">
            {empezada && bloques.map(b => <_BloqueFV key={b.clave} b={b} />)}
            {/* Gestión de reiterados: solo si hay, o si se pidió desde «Más». */}
            {canRepeat && (reits.length > 0 || agregandoReit) && (
              <ReiteradosVD key={String(f._idx) + '|' + f['RADICADO']} f={f} abrir={agregandoReit} />
            )}
          </div>
        )}
      </div>
        <aside className="fv-lado" aria-label="Propiedades de la visita">
          {/* El envoltorio es el que se queda fijo al bajar cuando cabe; el
              fondo gris del aside sigue llegando hasta abajo. */}
          <div className="fv-lado-in" ref={ladoRef} style={ladoFijo ? { '--fv-lado-top': ladoTop + 'px' } : undefined}>
          {/* Documentos: lo que existe, con «Abrir»; sin nada, no sale. */}
          {docs.length > 0 && (
            <section className="fv-lat fv-lat-cierre" aria-label="Documentos">
              <h2 className="fv-lat-h">Documentos</h2>
              <ul className="fv-ents">{docs.map(d => <_DocFV key={d.n} d={d} />)}</ul>
            </section>
          )}
          {pasosRec.length > 0 && (
            <section className="fv-lat fv-lat-rec" aria-label="Recorrido">
              <h2 className="fv-lat-h">Recorrido</h2>
              <_RecorridoFV pasos={pasosRec} />
            </section>
          )}
          <section className="fv-lat fv-lat-lugar" aria-label="El lugar">
            <h2 className="fv-lat-h">El lugar</h2>
            <MapaPanelMV f={f} />
            {coordsGps && <div className="fv-gps"><CopiarFV texto={coordsGps} etiqueta="Copiar ubicación" /></div>}
            <_PredioFV pares={predio} sinTitulo />
          </section>
          </div>
        </aside>
      </div>

      {/* Gestión del admin: barra fija al pie, fuera de la información. */}
      {gestion && <div className="fv-gestion-pie">{gestion}</div>}

      {/* Celular: la acción principal abajo, al alcance del pulgar. Con la
          gestión al pie se queda arriba (dos barras fijas se pisarían). */}
      {!conGestion && puedeAbrir && (
        <div className="fv-dock">
          {principal}
          {linkMapa && (
            <a className="fv-btn" href={linkMapa} target="_blank" rel="noopener noreferrer"
              aria-label="Cómo llegar" title="Cómo llegar"><Icon.Pin size={20} /></a>
          )}
        </div>
      )}
    </div>
  );
}

function _DocFV({ d }) {
  return (
    <li className="fv-ent">
      <span className="fv-dot ok" aria-hidden="true" />
      <span className="fv-ent-txt"><span className="fv-ent-n">{d.n}</span></span>
      <a className="fv-btn" href={d.link} target="_blank" rel="noopener noreferrer">Abrir</a>
    </li>
  );
}

// El «Recorrido» (maqueta v5, .rec): cada paso un renglón — el punto, la
// línea que baja, el rótulo en negrita y la fecha debajo. El punto lleno
// dice el paso cumplido, el anillo dónde está detenida la visita y el hueco
// lo que falta después; la audiencia urgente va en rojo.
function _RecorridoFV({ pasos }) {
  return (
    <ol className="fv-rec">
      {pasos.map(p => (
        <li key={p.q} className={p.st || undefined}>
          <i aria-hidden="true" />
          <span className="fv-rec-q">{p.q}</span>
          {p.d ? <span className={'fv-rec-d' + (p.rojo ? ' alta' : '')}>{p.d}</span> : null}
        </li>
      ))}
    </ol>
  );
}

// Un bloque de bloquesFicha (utils.js): título, el texto largo primero (es lo
// que se lee) y los datos. Solo lo diligenciado: sin «Falta» ni «Aún sin
// diligenciar» (tarjeta única, decisión del usuario 2026-12-18).
function _BloqueFV({ b }) {
  const textos = b.campos.filter(c => c.largo);
  const pares = b.campos.filter(c => !c.largo);
  return (
    <section className="fv-bloque">
      <h2 className="fv-bt">{b.titulo}</h2>
      <div className={'fv-bloque-grid' + (textos.length && pares.length ? ' fv-con-texto' : '')}>
        {textos.length > 0 && (
          <div className="fv-bloque-textos">
            {textos.map((c, i) => <p key={i} className="fv-texto">{c.v}</p>)}
          </div>
        )}
        {pares.length > 0 && (
          <dl className="fv-datos-dl fv-bloque-datos">
            {pares.map(c => (
              <div key={c.l} className={c.ancho ? 'ancho' : undefined}><dt>{c.l}</dt><dd>{String(c.v)}</dd></div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}

// «Visitas del caso»: un radicado con seguimiento tiene varias filas y la
// lista muestra una sola (la viva). Va en el lugar del estado, en la cabecera
// fija, porque decide de qué visita es todo lo que sigue: «Visita 2 ▾» y,
// al lado, el estado de la elegida. Un <select> nativo: en el celular abre
// el selector del sistema.
function _VisitasCasoFV({ visitas, actual, onElegir, est }) {
  const ord = numerarVisitasRadicado(visitas);
  const etiqueta = n => n != null ? 'Visita ' + n : 'Por hacer';
  return (
    <span className="fv-vsel">
      <span className="fv-vsel-caja">
        <select aria-label="Visita del caso" value={String(actual._idx)}
          onChange={e => {
            const v = ord.find(x => String(x.f._idx) === e.target.value);
            if (v && v.f._idx !== actual._idx) onElegir(v.f);
          }}>
          {ord.map(({ f: v, n }) => {
            const ev = estadoBuscarDe(v);
            return <option key={v._idx} value={String(v._idx)}>{etiqueta(n)} · {_PALABRA_FV[ev] || ev || '—'}</option>;
          })}
        </select>
        <span aria-hidden="true">{etiqueta((ord.find(x => x.f._idx === actual._idx) || {}).n)}</span>
        <Icon.Chevron size={14} />
      </span>
      <EstadoAnillo estado={est} />
      <span className={'fv-e fv-e-' + String(est || '').toLowerCase()}>{_PALABRA_FV[est] || est || '—'}</span>
    </span>
  );
}

// Exponer componente en el scope global
window.FichaVisita = FichaVisita;
