// ═══════════════════════════════════════════════════════════════
// ficha-visita.jsx — FichaVisita: la ficha única de la visita (v6, 2026-12-23)
//
// Maqueta propuesta-ficha-v6.html, aprobada por el usuario. La misma en Mis
// visitas, Buscar, «Ver datos» y el Tablero, y en todos los estados:
//   · Dirección, y debajo cuándo y quién con su botón al lado (la gestión lo
//     pinta ahí con un portal: GestionVisita, SlotGestionFV).
//   · Lo encontrado y la decisión si ya se hizo, lo que denuncia la PQR, la
//     visita anterior y los otros casos de la misma placa.
//   · A la derecha el mapa a sangre, el caso, los documentos y el predio
//     (2026-12-28: sin mapa, esa columna quedaba para un solo botón).
//   · Un solo pie con las acciones; llena, solo la principal.
//   · Nada sale repetido ni vacío: la sección sin datos no aparece. Sin
//     pestañas ni pliegues, sin faltantes ni demoras (decisiones del usuario).
//   · El mapa siempre en el mismo sitio del árbol de React (cada instancia
//     nueva es una carga facturable): el reordenamiento en angosto es CSS.
// Solo lectura: no edita nada.
// ═══════════════════════════════════════════════════════════════
const { useState: useStateFV, useEffect: useEffectFV, useRef: useRefFV } = React;

// Dónde pinta la gestión su acción de programar (junto a cuándo y quién) y lo
// que la ficha le presta a «Más» en el celular. null fuera de la ficha.
const SlotGestionFV = React.createContext(null);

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

// La base guarda «EN PROCESO»; en pantalla va como el resto del texto.
function _valorFV(c) {
  const v = String(c.v);
  return c.l === 'Estado de la obra' && v === v.toUpperCase() ? v.charAt(0) + v.slice(1).toLowerCase() : v;
}

// Un renglón rótulo · valor · acción de «El caso», «Decisión» y «El predio».
function FilaFV({ l, a, children }) {
  return (
    <div>
      <dt>{l}</dt>
      <dd className={a ? undefined : 'solo'}>{children}</dd>
      {a && <dd className="fv-fa">{a}</dd>}
    </div>
  );
}

// Lo que ya existe, con su enlace; la carpeta de la visita al final.
function _documentosFV(f) {
  const docs = _entregablesMV(f).filter(e => e.link);
  if (f['LINK_DRIVE']) docs.push({ n: 'Carpeta de la visita', link: f['LINK_DRIVE'] });
  return docs;
}

// El expediente del caso, con su propia sección (2026-12-23, pedido del
// usuario: «Ver proceso» al final de un renglón no se entendía). Dice en qué va
// y el botón lleva a él. Primero la copia del equipo y luego lo del servidor.
// Quien no ve Procesos lee solo el número.
function ExpedienteFV({ f, usuario, citaFecha }) {
  const ve = !!usuario && screenAccess(usuario).procesos;
  const exp = expedienteDe(f);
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
  const seccion = (clave, titulo, lugar, boton, cuerpo) => (
    <section key={clave} className="fv-sec">
      <div className="fv-exp">
        <h3 className="fv-bt">{titulo}{lugar && <span>{lugar}</span>}</h3>
        {boton}
      </div>
      {cuerpo}
    </section>
  );
  const solo = nota => (exp ? seccion('exp', 'Expediente ' + exp, '', null, nota) : null);
  if (!ve) return solo(null);
  if (!relacion) {
    // Sin expediente en la visita no se anuncia la espera ni la falla: casi nunca hay proceso.
    return solo(fallo
      ? <p className="fv-nota" role="alert">No se pudo consultar. <button type="button" className="fv-lnk" onClick={() => setVuelta(n => n + 1)}>Reintentar</button></p>
      : <p className="fv-nota" role="status">Consultando…</p>);
  }
  const vistas = relacion({ idVisita: f['ID_VISITA'], radicado: f['RADICADO'], ordenPolicia: ordenPoliciaDe(f), expediente: exp }).views.slice(0, 3);
  return (<>
    {!vistas.some(v => v.tipo === 'Proceso' && String(v.carpeta) === exp) && solo(null)}
    {vistas.map(v => {
      const esExp = v.tipo === 'Proceso';
      const d = procDatosCaso(v, hoy), a = d.audiencia;
      return seccion(v.id, esExp ? 'Expediente ' + v.carpeta : v.tipo, vistas.length > 1 ? v.dir : '',
        <button type="button" className="fv-lnk fv-ver-exp" onClick={() => window.dispatchEvent(new CustomEvent('cu-ir-proceso', { detail: { id: v.id } }))}>
          {esExp ? 'Ver expediente' : 'Ver en Procesos'} <Icon.ChevronRight size={16} />
        </button>,
        <div className="fv-exp-r">
          {(d.estado || d.decision) && <p>{[d.estado, d.decision].filter(Boolean).join(' · ')}</p>}
          {/* La próxima ya sale en «El caso». */}
          {a && !(a.proxima && citaFecha && formatearFecha(a.fecha) === formatearFecha(citaFecha)) && <p className="fv-nota">{a.proxima ? 'Audiencia' : 'Última audiencia'}: {_fechaFV(a.fecha) || a.fecha}{a.resultado && ' · ' + a.resultado}</p>}
        </div>);
    })}
  </>);
}

// «24 oct 2026», como en «Cuándo». Sin fecha legible, vacío.
function _fechaFV(x) {
  const d = parsearFecha(x);
  return d ? d.getDate() + ' ' + _MESES_ES[d.getMonth()].slice(0, 3) + ' ' + d.getFullYear() : '';
}

// Lo que denuncia la PQR, para no tener que abrir el PDF. Con el PDF ya descargado se anuncia la espera; si
// no hay análisis o no se pudo leer, la sección no sale: «Ver PQR» sigue en «El caso».
function DenunciaFV({ f }) {
  const rad = claveRadicado(f['RADICADO']);
  const [r, setR] = useStateFV({ rad: '', d: null });
  useEffectFV(() => {
    if (!formaRadicadoValida(rad)) return undefined;
    let vivo = true;
    resumenPqr(rad).then(x => { if (vivo) setR({ rad, d: denunciaFicha(x) }); }).catch(() => { if (vivo) setR({ rad, d: null }); });
    return () => { vivo = false; };
  }, [rad]);
  if (!formaRadicadoValida(rad)) return null;
  const espera = r.rad !== rad;
  if (espera ? !linkPdfRadicado(f) : !r.d) return null;
  return (
    <section className="fv-sec fv-denuncia" aria-busy={espera || undefined}>
      <h3 className="fv-bt">Lo que se denuncia<span>Según la PQR, sin verificar</span></h3>
      {espera ? <Esqueleto tipo="renglon" n={2} /> : <>
        {r.d.texto && <p className="fv-den-t">{r.d.texto}</p>}
        {r.d.datos.length > 0 && <dl className="fv-dl">{r.d.datos.map(x => <FilaFV key={x.l} l={x.l}>{x.v}</FilaFV>)}</dl>}
      </>}
    </section>
  );
}

// Otros radicados en la misma placa: abren su ficha. Los más nuevos; el resto se busca por la dirección.
function OtrosCasosFV({ f }) {
  const [filas, setFilas] = useStateFV(null);
  useEffectFV(() => {
    let vivo = true;
    leerVisitas().then(r => { if (vivo) setFilas((r && r.datos) || []); }).catch(() => {});
    return () => { vivo = false; };
  }, [f._idx]);
  const casos = React.useMemo(() => (filas ? otrosCasosFicha(filas, f) : []), [filas, f]);
  if (!casos.length) return null;
  return (
    <section className="fv-sec">
      <h3 className="fv-bt">Otros casos en esta dirección</h3>
      <ul className="fv-ents">
        {casos.slice(0, 4).map(c => {
          const u = c.ultima, est = estadoBuscarDe(u);
          const fecha = _fechaFV(u['FECHA DE VISITA']) || _fechaFV(u['FECHA RADICADO']);
          return (
            <li key={c.clave}>
              <button type="button" className="fv-doc fv-otro" onClick={() => window.abrirVisitaDetail(u, null, { visitas: c.visitas })}>
                <EstadoAnillo estado={est} />
                <span>{c.radicado}<small>{[_PALABRA_FV[est], fecha].filter(Boolean).join(' · ')}</small></span>
                <Icon.ChevronRight size={16} />
              </button>
            </li>
          );
        })}
      </ul>
      {casos.length > 4 && <p className="fv-nota">Y {casos.length - 4} más: búscalos por la dirección.</p>}
    </section>
  );
}

// La visita anterior del caso: qué se encontró y sus documentos, que es lo que
// necesita quien vuelve al lugar.
function VisitaAnteriorFV({ v }) {
  const docs = _entregablesMV(v.f).filter(e => e.link);
  return (
    <section className="fv-sec">
      <h3 className="fv-bt">Visita anterior<span>{[_fechaFV(v.fecha), v.inspector].filter(Boolean).join(' · ')}</span></h3>
      {v.texto && <p className="fv-texto" lang="es">{v.texto}</p>}
      {v.contravencion && <dl className="fv-dl"><FilaFV l="Contravención">{v.contravencion}</FilaFV></dl>}
      {docs.length > 0 && (
        <div className="fv-enlaces">
          {docs.map(d => <a key={d.n} className="fv-lnk" href={d.link} target="_blank" rel="noopener noreferrer">{d.n}</a>)}
        </div>
      )}
    </section>
  );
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

// La audiencia vigente del caso (2026-12-28): la fecha escrita en la visita no se entera de la que se programa
// en Audiencias. Primero la copia del equipo y la cola sin señal; después manda el servidor.
function useAudienciaCasoFV(f, usuario) {
  const activo = !!usuario && (puede('pedirCita', usuario) || veTodasLasAudiencias(usuario));
  const caso = casoDeVisitaAudiencias(f);
  const conCaso = activo && !!(caso.radicado || caso.ordenPolicia);
  const [r, setR] = useStateFV({ clave: '', cita: null, consultando: true });
  const [vuelta, setVuelta] = useStateFV(0);
  const clave = [f._idx, caso.radicado, caso.ordenPolicia, caso.direccion].join('|');
  useEffectFV(() => {
    if (!conCaso) return undefined;
    let vivo = true;
    const hoyTxt = formatearFecha(_auHoy());
    const copia = _auLeerCopia(hearingCacheKey(usuario));
    const local = vuelta ? null : citaVigenteDelCaso(copia && copia.cupos, caso, hoyTxt);
    setR(prev => ({ clave, cita: vuelta && prev.clave === clave ? prev.cita : local, consultando: true }));
    (async () => {
      let cola = null;
      try {
        cola = (await citasPendientes()).find(x => x.estado !== 'fallo' && x.cupo && mismoCasoAudiencias(x.caso, caso)) || null;
      } catch (e) { /* sin cola */ }
      const enCola = cola ? { ...cola.cupo, enCola: true } : null;
      try {
        const s = await listarCuposAudiencias(caso);
        let cita = ((s && s.propias) || [])[0] || enCola;
        if (!cita) {
          const v = await leerVisitas().catch(() => null);
          cita = audienciaPorOtraVia(copia && copia.cupos, (v && v.datos) || [], caso, hoyTxt);
        }
        if (vivo) setR({ clave, cita, consultando: false });
      } catch (e) {
        // Sin respuesta vale lo que ya se sabía; al reservar, el servidor vuelve a mirar.
        if (vivo) setR(prev => ({ clave, cita: enCola || prev.cita, consultando: false }));
      }
    })();
    return () => { vivo = false; };
  }, [clave, conCaso, vuelta]);
  // Al dar el N° de orden, el servidor también lo escribe en la cita: con la leída antes no dejaría reprogramarla.
  useEffectFV(() => {
    const f = () => setVuelta(n => n + 1);
    window.addEventListener('cu-documentos-caso', f);
    return () => window.removeEventListener('cu-documentos-caso', f);
  }, []);
  // En el primer pintado de otra visita, `r` todavía es de la anterior.
  const vale = conCaso && r.clave === clave;
  return { cita: vale ? r.cita : null, consultando: conCaso && (!vale || r.consultando), 
    // Con la recién reservada en la mano: si la consulta siguiente falla, no se vuelve a ofrecer otra.
    recargar: cupo => { if (cupo) setR({ clave, cita: cupo, consultando: true }); setVuelta(n => n + 1); } };
}

function FichaVisita({ f, searchDetails, usuario, verPrioridad, onContinuar, onCerrar, gestion, visitas, onElegirVisita }) {
  const raizRef = useRefFV(null);
  const tituloRef = useRefFV(null);
  const [slot, setSlot] = useStateFV(null);
  const ladoRef = useRefFV(null);
  const [ladoFijo, setLadoFijo] = useStateFV(false);
  const [ladoTop, setLadoTop] = useStateFV(0);
  // La visita se está abriendo (irContinuar, app.jsx): el botón lo dice.
  const abriendoIdx = useAbriendoVisita();
  const abriendo = !!f && abriendoIdx === f._idx;
  // Programar o reprogramar la audiencia desde la ficha: la misma hoja del «+», con el caso ya puesto.
  // Guarda con qué se abrió: { origen } = la cita que se mueve.
  const [pidiendoCita, setPidiendoCita] = useStateFV(null);
  const audiencia = useAudienciaCasoFV(f, usuario);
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
  const dir = f['DIRECCION INFRACCION'] || f['DIRECCION'] || 'Sin dirección';
  const dirTxt = direccionFicha(dir);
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

  // En la hoja del celular la barra de arriba dice el estado; cuando el título
  // grande ya pasó, dice la dirección.
  useEffectFV(() => {
    const raiz = raizRef.current;
    if (!raiz) return;
    const scroller = _scrollerFV(raiz);
    if (!scroller) return;
    const alScroll = () => {
      const t = tituloRef.current;
      raiz.classList.toggle('fv-pasada', !!t && t.getBoundingClientRect().bottom < scroller.getBoundingClientRect().top + 52);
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
      const pie = raiz.querySelector('.fv-pie');
      const libre = scroller.clientHeight - (pie ? pie.offsetHeight : 0);
      setLadoFijo(ancho);
      setLadoTop(Math.min(0, Math.round(libre - lado.offsetHeight)));
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(lado); ro.observe(scroller);
    return () => ro.disconnect();
  }, [f._idx]);

  // Junto al estado, el motivo de una cerrada sin visita.
  const reloj = cerrada ? motivoCierreBuscar(f) : '';

  const linkPqr = linkPdfRadicado(f);
  // Cada bloque solo con lo diligenciado; sin dato, el bloque no sale.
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
  const fRadicado = deOficio ? '' : _fechaFV(f['FECHA RADICADO']);
  const inspLugar = esInspeccionLugar(f);
  // Quien puede cambiarla ya tiene «Cambiar programación», que lleva al mismo sitio.
  const verEnAgenda = inspLugar && viva && !!usuario && screenAccess(usuario).agenda &&
    !(gestion && est !== 'INICIADO' && !bloqueoEdicionHoja(f, usuario));
  const denunciante = deOficio ? '' : String(f['DENUNCIANTE/REMITENTE'] || f['DENUNCIANTE'] || '').trim();
  const prioTxt = verPrioridad ? String(f['PRIORIDAD'] || '').trim() : '';
  // La que respondió el servidor al abrir; mientras, la que trae la lista (CITA_VIGENTE, etapa 3).
  const vigente = audiencia.cita;
  const deLista = citaDeVisita(f), sinVerificar = !vigente && deLista.sinVerificar;
  const citaRaw = vigente ? [formatearFecha(vigente.fecha), vigente.hora && horaBonitaAudiencias(vigente.hora)].filter(Boolean).join(' · ') : deLista.texto;
  const cita = viva ? citaVisitaTexto({ 'FECHA CITACION': citaRaw }) : null;
  const citaCon = vigente ? [vigente.sustanciador && 'con ' + titleCaseNombre(vigente.sustanciador), vigente.enCola && 'en cola'].filter(Boolean).join(' · ') : '';
  const citaPartes = citaRaw.split(' · ');
  // Sin poder leer la agenda no se da a entender que no tiene audiencia.
  const citaTxt = parsearFecha(citaPartes[0]) ? [_fechaFV(citaPartes[0]), citaPartes[1], sinVerificar && viva && 'sin verificar'].filter(Boolean).join(' · ')
    : sinVerificar && est === 'INICIADO' ? 'Sin verificar' : '';
  const citaDia = parsearFecha(citaPartes[0]) ? _fechaFV(citaPartes[0]) : citaTxt;
  const citaDetalle = citaDia === citaTxt ? citaCon : [citaTxt.slice(citaDia.length + 3), citaCon.replace(/^con /, '')].filter(Boolean).join(' · ');
  // Quién: «Tú» si es la propia; los acompañantes debajo.
  const nombres = searchDetails ? searchDetails.visitors : quienes.map(titleCaseNombre);
  const inspectorTxt = esMia ? 'Tú' : nombres[0] || '';
  const acompanan = nombres.slice(1).join(', ');
  const cuando = cuandoFicha(f, new Date());
  const anterior = visitaAnteriorFicha(f, visitas);

  const ordenCita = ordenPoliciaDe(f);
  // La audiencia ya va arriba: la citación de la visita sale en «Decisión» solo si dice otra cosa.
  const dejada = parsearFecha(String(f['FECHA CITACION'] || '').split(' · ')[0]);
  const mismaCita = !!dejada && +dejada === +(parsearFecha(citaPartes[0]) || 0);
  const bloques = bloquesFicha(f, usuario).map(b => (mismaCita ? { ...b, campos: b.campos.filter(c => c.l !== 'Citación dejada en la visita') } : b)).filter(b => b.campos.length > 0);
  const accion = accionAudienciaFicha({ usuario, cita: vigente, consultando: audiencia.consultando, anotada: !!citaVisitaTexto(f),
    hoyTxt: formatearFecha(_auHoy()),
    puede: !!(viva && usuario && puede('pedirCita', usuario) && (rad || normOrdenAudiencias(ordenCita))) });
  // El supervisor la pide desde aquí; moverla, desde Audiencias.
  const accCita = accion && (accion.modo === 'pedir' || usuario.rol !== 'SUPERVISOR') ? accion : null;
  const abrirCita = () => setPidiendoCita({ origen: accCita && accCita.modo === 'reprogramar' ? vigente : null });

  // Acción principal (una sola). Va llena salvo que la gestión del admin ya
  // tenga su «Completar» lleno, que pasa solo con la visita lista para cerrar
  // (auditoría F27, decisión del usuario 2026-12-16: lleno lo que se puede
  // hacer ahora; antes, con la gestión presente, «Continuar» iba siempre en tinte).
  const decision = accionVisita(f, usuario, visitas || [], new Date());
  const puedeAbrir = viva && !!onContinuar && ['iniciar', 'continuar'].includes(decision.accion);
  const completarLleno = conGestion && puede('completar', usuario) && est === 'INICIADO' && entregablesFaltantes(f).length === 0;
  const principal = puedeAbrir
    ? <button type="button" className={'fv-btn' + (completarLleno ? '' : ' lleno')}
        onClick={() => onContinuar(f._idx, f)} disabled={abriendo} aria-busy={abriendo || undefined}>
        {abriendo ? <><span className="spinner-btn" aria-hidden="true" /> Abriendo…</>
          : (est === 'INICIADO' ? 'Continuar visita' : 'Iniciar visita')}
      </button>
    : null;
  // Por qué todavía no se puede (asignada para otro día). Lo de «la diligencia X» ya lo dice «Inspector».
  const motivo = !puedeAbrir && viva && est !== 'INICIADO' ? decision.motivo : '';

  // «Documentos»: lo que ya existe, con «Abrir». Lo que falta no se lista
  // (decisión del usuario 2026-12-18); «Completar» de la gestión lo dice.
  const docs = empezada ? _documentosFV(f) : [];

  const estado = (
    <div className="fv-estado">
      {/* Con varias visitas, el selector dice de qué visita es todo lo demás. */}
      <EstadoAnillo estado={est} />
      <span className={'fv-e fv-e-' + String(est || '').toLowerCase()}>{_PALABRA_FV[est] || est || '—'}</span>
      {inspLugar && <span className="fv-tipo">Inspección al lugar</span>}
      {reloj && <span className="fv-tipo">{reloj}</span>}
      {conVisitasCaso ? <_VisitasCasoFV visitas={visitas} actual={f} onElegir={onElegirVisita} />
        : nVisita && <span className="fv-tipo">Visita {nVisita}</span>}
    </div>
  );
  const conPie = !!(gestion || principal || motivo);

  return (
    <SlotGestionFV.Provider value={{ slot }}>
    <div className={'fv' + (ladoFijo ? ' fv-lado-fijo' : '') + (empezada ? ' fv-empezada' : '')} ref={raizRef}>
      {/* No depende de accCita: al reservar cambia, y la hoja sigue mostrando la confirmación. */}
      {pidiendoCita && (
        <PedirCitaGlobal usuario={usuario} origen={pidiendoCita.origen} reprogramar={!!pidiendoCita.origen}
          onReservada={audiencia.recargar}
          casoInicial={pidiendoCita.origen ? { radicado: pidiendoCita.origen.radicado || rad, ordenPolicia: pidiendoCita.origen.ordenPolicia || '',
            direccion: pidiendoCita.origen.direccion || String(f['DIRECCION INFRACCION'] || f['DIRECCION'] || ''), expediente: pidiendoCita.origen.expediente || '' }
            : { radicado: rad, ordenPolicia: normOrdenAudiencias(ordenCita) ? ordenCita : '', direccion: String(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '') }}
          onCerrar={() => { setPidiendoCita(null); _avisarDocsCaso(); }} />
      )}

      {/* Celular: volver y de qué visita se trata, siempre a la vista. */}
      {onCerrar && (
        <div className="fv-hoja-bar">
          <button type="button" onClick={onCerrar} aria-label="Volver"><Icon.ArrowLeft size={22} /></button>
          {estado}
          <span className="fv-bar-dir" aria-hidden="true">{dirTxt}</span>
        </div>
      )}
      {onCerrar && (
        <div className="fv-x"><button type="button" className="fv-cerrar" onClick={onCerrar} aria-label="Cerrar"><Icon.Close size={20} /></button></div>
      )}

      <div className="fv-cuerpo">
      <div className="fv-prin">
        <header className={'fv-cab' + (onCerrar ? ' con-cerrar' : '')}>
          {estado}
          <h2 className="fv-dir" title={dir} ref={tituloRef}>{dirTxt}</h2>
          <div className="fv-lugar-l">
            {f['REFERENCIA_DIRECCION'] && <><b>{f['REFERENCIA_DIRECCION']}</b> · </>}
            {visiblePlace}
            {originalPlace && normNombreAudiencias(originalPlace) !== normNombreAudiencias(visiblePlace) &&
              <div className="fv-nota">En la hoja figura {originalPlace}</div>}
          </div>
          {otraViva && (
            <button type="button" className="fv-lnk fv-otra" onClick={() => onElegirVisita(otraViva.f)}>
              Ver {otraViva.n != null ? 'visita ' + otraViva.n : 'la visita'} · {_PALABRA_FV[estadoBuscarDe(otraViva.f)]}
            </button>
          )}
          {/* Cuándo y quién, con la acción que los cambia al lado. */}
          <div className="fv-cq">
            {cuando && <dl><dt>{cuando.rotulo}</dt><dd>{cuando.valor}</dd>{cuando.detalle && <dd className="fv-nota">{cuando.detalle}</dd>}</dl>}
            {inspectorTxt && <dl><dt>Inspector</dt><dd>{inspectorTxt}</dd>{acompanan && <dd className="fv-nota">con {acompanan}</dd>}</dl>}
            {citaTxt && <dl><dt>Audiencia</dt><dd className={cita && cita.urgente ? 'alta' : undefined}>{citaDia}</dd>
              {citaDetalle && <dd className="fv-nota">{citaDetalle}</dd>}</dl>}
            <div className="fv-slot">
              <div className="fv-slot-in" ref={setSlot} />
              {verEnAgenda && (
                <button type="button" className="fv-lnk" onClick={() => window.dispatchEvent(new CustomEvent('cu-ir-agenda-inspeccion', { detail: {
                  fecha: formatearFecha(f['FECHA ASIGNACION VISITA'] || ''), fila: f._idx, radicado: rad } }))}>Ver en la Agenda</button>
              )}
            </div>
          </div>
        </header>

        {empezada && bloques.map(b => <_BloqueFV key={b.clave} b={b} />)}
        {!deOficio && <DenunciaFV f={f} />}
        {anterior && <VisitaAnteriorFV v={anterior} />}

        <AudienciaOrdenDC key={'ao' + f._idx} f={f} usuario={usuario} viva={viva} completa={completa} participa={!!yo && quienes.some(q => q.toUpperCase() === yo)}
          cita={cita || citaVisitaTexto(f)} citaTxt={citaTxt} ordenEnFicha={empezada} accCita={accCita && { ...accCita, abrir: abrirCita }} />
        <ExpedienteFV f={f} usuario={usuario} citaFecha={citaTxt ? citaPartes[0] : ''} />
        <OtrosCasosFV f={f} />
      </div>

      <aside className="fv-lado" aria-label="El lugar y los documentos">
        {/* El envoltorio se queda fijo al bajar (ladoTop); el filete del aside llega hasta abajo. */}
        <div className="fv-lado-in" ref={ladoRef} style={ladoFijo ? { '--fv-lado-top': ladoTop + 'px' } : undefined}>
          <div className={'fv-mapa' + (onCerrar ? ' con-cerrar' : '')}>
            <MapaPanelMV f={f} />
            {/* Arriba a la izquierda: abajo taparía la marca de Google. */}
            {linkMapa && (
              <a className="fv-btn fv-llegar" href={linkMapa} target="_blank" rel="noopener noreferrer"
                title="Abrir la ubicación en Google Maps (pestaña nueva)"><Icon.Pin size={18} /> Cómo llegar</a>
            )}
          </div>
          {/* Los papeles de lo ya hecho, antes de los datos del caso. */}
          {docs.length > 0 && (
            <section className="fv-lat fv-lat-docs">
              <h3 className="fv-bt">Documentos</h3>
              <ul className="fv-ents">{docs.map(d => <_DocFV key={d.n} d={d} />)}</ul>
            </section>
          )}
          <section className="fv-lat fv-lat-caso">
            <h3 className="fv-bt">El caso</h3>
            <dl className="fv-dl">
              <FilaFV l="Radicado" a={linkPqr && (
                <a className="fv-lnk" href={linkPqr} target="_blank" rel="noopener noreferrer"
                  title="Abrir el PDF de la PQR radicada (pestaña nueva)">Ver PQR</a>
              )}>{rad || '—'}{fRadicado && !(cuando && cuando.rotulo === 'Radicada') && <small>{fRadicado}</small>}</FilaFV>
              {denunciante && <FilaFV l="Denunciante">{denunciante}</FilaFV>}
              {/* «7 - Alto» como viene de la BD; rojo desde 8. */}
              {prioTxt && <FilaFV l="Prioridad"><span className={parseInt(prioTxt, 10) >= 8 ? 'alta' : undefined}>{prioTxt.replace(/\s*-\s*/, ' · ')}</span></FilaFV>}
              {/* Quien gestiona los ve con «Quitar» en su sección, más abajo. */}
              {!canRepeat && reits.map(x => (
                <FilaFV key={x} l="Reiterado" a={linksReits[x] && (
                  <a className="fv-lnk" href={linksReits[x]} target="_blank" rel="noopener noreferrer"
                    title="Abrir el PDF de la PQR reiterada">Ver PQR</a>
                )}>{x}</FilaFV>
              ))}
            </dl>
            {!canRepeat && estadoReits === 'error' && (
              <p className="fv-nota" role="alert">No se pudo comprobar el PDF de los reiterados.{' '}
                <button type="button" className="fv-lnk" onClick={reintentarReits}>Reintentar</button></p>
            )}
          </section>
          {canRepeat && (reits.length > 0 || agregandoReit) && (
            <div className="fv-lat fv-lat-reit"><ReiteradosVD key={String(f._idx) + '|' + f['RADICADO']} f={f} abrir={agregandoReit} /></div>
          )}
          {(predio.length > 0 || coordsGps) && (
            <section className="fv-lat fv-lat-predio">
              <h3 className="fv-bt">El predio</h3>
              <dl className="fv-dl">
                {coordsGps && <FilaFV l="Coordenadas" a={<CopiarFV texto={coordsGps} />}>{coordsGps}</FilaFV>}
                {predio.map(p => (
                  <FilaFV key={p.l} l={p.l} a={p.copia && <CopiarFV texto={p.copia} />}>
                    <span className={p.npn ? 'fv-npn' : undefined}>{p.v}</span>
                  </FilaFV>
                ))}
              </dl>
            </section>
          )}
        </div>
      </aside>
      </div>

      {/* Un solo pie: lo secundario a la izquierda y la acción principal a la
          derecha (en el celular, primero y a lo ancho). */}
      {conPie && (
        <div className="fv-pie">
          {gestion}
          {motivo && <p className="fv-motivo">{motivo}</p>}
          {principal}
        </div>
      )}
    </div>
    </SlotGestionFV.Provider>
  );
}

function _DocFV({ d }) {
  return (
    <li>
      <a className="fv-doc" href={d.link} target="_blank" rel="noopener noreferrer" title={'Abrir ' + d.n + ' (pestaña nueva)'}>
        <Icon.File size={18} /><span>{d.n}</span><Icon.ChevronRight size={16} />
      </a>
    </li>
  );
}

// Un bloque de bloquesFicha (utils.js): título, el texto largo primero (es lo
// que se lee) y los datos. Solo lo diligenciado: sin «Falta» ni «Aún sin
// diligenciar» (tarjeta única, decisión del usuario 2026-12-18).
function _BloqueFV({ b }) {
  const textos = b.campos.filter(c => c.largo);
  const pares = b.campos.filter(c => !c.largo);
  return (
    <section className="fv-sec fv-prim">
      <h3 className="fv-bt">{b.titulo}</h3>
      {textos.map((c, i) => <p key={i} className="fv-texto" lang="es">{c.v}</p>)}
      {pares.length > 0 && <dl className="fv-dl">{pares.map(c => <FilaFV key={c.l} l={c.l === 'Tipo de contravención' ? 'Contravención' : c.l}>{_valorFV(c)}</FilaFV>)}</dl>}
    </section>
  );
}

// «Visitas del caso»: un radicado con seguimiento tiene varias filas y la
// lista muestra una sola (la viva). Va en el lugar del estado, en la cabecera
// fija, porque decide de qué visita es todo lo que sigue: «Visita 2 ▾» y,
// al lado, el estado de la elegida. Un <select> nativo: en el celular abre
// el selector del sistema.
function _VisitasCasoFV({ visitas, actual, onElegir }) {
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
    </span>
  );
}

// Exponer componente en el scope global
window.FichaVisita = FichaVisita;
