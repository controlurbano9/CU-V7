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

// El predio: código, ficha y coordenadas; solo los que tengan dato. El código
// y las coordenadas se copian (se pegan en el Sheet, en Maps o en catastro).
function _predioFV(f) {
  const lat = normalizarCoord(f['LATITUD'], 'lat');
  const lon = normalizarCoord(f['LONGITUD'], 'lon');
  const cod = String(f['CODIGO CATASTRAL'] || f['CATASTRAL'] || '').trim();
  const coords = (lat != null && lon != null) ? lat.toFixed(6) + ', ' + lon.toFixed(6) : '';
  return [
    cod && { l: 'Código catastral', v: _npnAgrupadoFV(cod), copia: cod.replace(/\s/g, ''), ancho: true, npn: true },
    { l: 'Ficha predial', v: String(f['N° FICHA PREDIAL'] || f['N FICHA PREDIAL'] || '').trim(), fuerte: true },
    coords && { l: 'Coordenadas', v: coords, copia: coords },
  ].filter(p => p && p.v);
}

// «Copiar» junto a un dato: dice «Copiado» dos segundos (y lo anuncia).
function CopiarFV({ texto }) {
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
      aria-live="polite">{hecho ? 'Copiado' : 'Copiar'}</button>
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

// «Para cerrar la visita» de una INICIADA. Lo exigido sale de la misma regla
// de entregablesFaltantes (acta o informe, con uno basta; la orden si tiene
// N° real; el registro si se documenta con acta), así que la lista y el
// «Completar» de la gestión dicen lo mismo.
function _cierreFV(f) {
  const orden = ordenPoliciaDe(f);
  const faltan = entregablesFaltantes(f);
  const NOMBRE = {
    'Acta': ['Acta o informe', 'Falta generar'],
    'Informe': ['Informe técnico', 'Falta generar'],
    'Orden escaneada': ['Orden de policía ' + orden, 'Falta escanear'],
    'Registro fotográfico': ['Registro fotográfico', 'Falta generar'],
  };
  const pendientes = faltan.map(x => ({ n: NOMBRE[x][0], falta: NOMBRE[x][1] }));
  return { pendientes, listo: faltan.length === 0 };
}

// Lo que ya existe, con su enlace; la carpeta de la visita al final.
function _documentosFV(f) {
  const docs = _entregablesMV(f).filter(e => e.link);
  if (f['LINK_DRIVE']) docs.push({ n: 'Carpeta de la visita', link: f['LINK_DRIVE'] });
  return docs;
}

// Reiterados del caso: el «Ver» solo si su PDF existe (un solo pedido por
// visita, el mismo que hace ReiteradosVD). Sin PDF, solo el número.
function useReiteradosFV(f) {
  const principal = claveRadicado(String(f['RADICADO'] || '').trim());
  const reits = radicadosReiterados(f).filter(r => r !== principal);
  const [links, setLinks] = useStateFV({});
  const clave = reits.join(',');
  useEffectFV(() => {
    setLinks({});
    if (!reits.length) return;
    let vivo = true;
    linksPdfReiterados(reits)
      .then(r => { if (vivo && r && r.links) setLinks(r.links); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [clave]);
  return { reits, links };
}

function FichaVisita({ f, usuario, verPrioridad, onContinuar, onCerrar, gestion, visitas, onElegirVisita }) {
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
  const { reits, links: linksReits } = useReiteradosFV(f);
  const linkMapa = useLinkMapaVisita(f);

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
  const dirTxt = puntoDesdeTextoCoord(dir) ? 'Punto GPS' : dir;
  const barrio = f['BARRIO/VEREDA'] || f['BARRIO'] || '';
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

  // Reloj del estado (mismo de la tarjeta, decisión del usuario 2026-10-28):
  // «N días sin iniciar / sin completar» desde la asignación; rojo desde el
  // umbral de demora. Completada: nada. Cerrada: el motivo. Pendiente sin
  // asignar: nada («Pendiente» ya lo dice). Asignada para un día que todavía
  // no llegó (misma regla de la tarjeta): dice cuál, sin demora — antes decía
  // «hoy», porque diasSinIniciar da 0 para lo futuro.
  let reloj = '', relojCls = '';
  if (cerrada) {
    reloj = motivoCierreBuscar(f);
  } else if (!completa) {
    const futura = (est === 'ASIGNADO' || (est === 'PENDIENTE' && quienes.length > 0))
      ? asignacionFutura(f) : null;
    if (futura) {
      reloj = 'Programada para el ' + fechaCortaDia(futura);
    } else {
      const dias = est === 'INICIADO' ? diasSinCompletar(f) : diasSinIniciar(f);
      if (dias != null) {
        reloj = dias > 0
          ? _plural(dias, 'día', 'días') + (est === 'INICIADO' ? ' sin completar' : ' sin iniciar')
          : 'hoy';
        relojCls = _demoradaMV(dias) ? ' demora' : '';
      }
    }
  }

  const linkPqr = linkPdfRadicado(f);
  const bloques = bloquesFicha(f, usuario);
  const predio = _predioFV(f);

  // Datos del caso: cada uno solo si tiene algo que decir.
  const exp = expedienteDe(f);
  const rad = String(f['RADICADO'] || '').trim();
  const deOficio = /^OFICIO/i.test(rad);
  const nVisita = String(f['N° VISITA'] || f['N VISITA'] || '').trim();
  const conVisitasCaso = !!(visitas && visitas.length > 1 && onElegirVisita);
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
  const inspectorTxt = !quienes.length ? ''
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

  const cierre = est === 'INICIADO' ? _cierreFV(f) : null;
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
  // («Sin iniciar»: anillo si está asignada — donde está detenida; hueco si
  // aún está pendiente — es solo lo que falta.)
  if (fVisita || !empezada) pasosRec.push({
    q: 'Visita', d: fVisita || 'Sin iniciar',
    st: fVisita ? '' : (est === 'ASIGNADO' ? 'ahora' : 'luego'),
  });
  if (est === 'INICIADO') pasosRec.push({ q: 'Completada', d: 'Sin completar', st: 'ahora' });
  else if (completa) pasosRec.push({ q: 'Completada', d: formatearFecha(f['FECHA DEVOLUCION'] || '') });
  if (citaTxt) pasosRec.push({ q: 'Audiencia', d: citaTxt, st: 'luego', rojo: !!(cita && cita.urgente) });

  return (
    <div className={'fv' + (conGestion ? ' fv-con-gestion' : '') + (ladoFijo ? ' fv-lado-fijo' : '')} ref={raizRef}>
      {puedePedirCita && pidiendoCita && (
        <PedirCitaGlobal usuario={usuario}
          casoInicial={{ radicado: rad, ordenPolicia: normOrdenAudiencias(ordenCita) ? ordenCita : '' }}
          onCerrar={() => setPidiendoCita(false)} />
      )}

      {/* Hoja en el celular: volver y la dirección siempre a la vista. */}
      {onCerrar && (
        <div className="fv-hoja-bar">
          <button type="button" onClick={onCerrar} aria-label="Volver"><Icon.ArrowLeft size={22} /></button>
          <span>{dirTxt}</span>
        </div>
      )}

      {/* Visitas del caso: decide de qué visita es todo lo que sigue. */}
      {conVisitasCaso && <_VisitasCasoFV visitas={visitas} actual={f} onElegir={onElegirVisita} />}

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
          <div className="fv-estado">
            <EstadoAnillo estado={est} />
            <span className={'fv-e fv-e-' + String(est || '').toLowerCase()}>{_PALABRA_FV[est] || est || '—'}</span>
            {reloj && <><span className="fv-sep" aria-hidden="true">·</span>
              <span className={'fv-reloj' + relojCls}>{reloj}</span></>}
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
          {[barrio, f['COMUNA'] ? 'Comuna ' + f['COMUNA'] : ''].filter(Boolean).join(' · ')}
        </div>
        {(linkPqr || (viva && linkMapa) || puedePedirCita) && (
          <div className="fv-acc2">
            {/* La PQR se abre en el visor de la app (visor-pqr.jsx): el PDF ya
                no es público. LINK_PDF_RADICADO solo dice que existe. */}
            {linkPqr && (
              <button type="button" className="fv-btn" onClick={() => abrirPqr(f['RADICADO'])}
                title="Abrir el PDF de la PQR radicada">Ver PQR</button>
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

      {/* ── Banda «El caso»: identificación a todo el ancho ── */}
      <section className="fv-caso" aria-label="El caso">
        <dl>
          {exp && <div><dt>Expediente</dt><dd>{exp}</dd></div>}
          <div>
            <dt>Radicado</dt>
            <dd>{rad || '—'}</dd>
          </div>
          {nVisita && !conVisitasCaso && <div><dt>Visita N°</dt><dd>{nVisita}</dd></div>}
          {denunciante && <div><dt>Denunciante</dt><dd>{denunciante}</dd></div>}
          {inspectorTxt && !diligenciaOtro && <div><dt>Inspector</dt><dd>{inspectorTxt}</dd></div>}
          {prioTxt && (
            // «7 - Alto» como viene de la BD; rojo desde 8.
            <div><dt>Prioridad</dt>
              <dd className={parseInt(prioTxt, 10) >= 8 ? 'alta' : undefined}>{prioTxt.replace(/\s*-\s*/, ' · ')}</dd></div>
          )}
          {reits.length > 0 && (
            <div><dt>Reiterados</dt>
              <dd className="fv-reits">{reits.map(r => (
                <span key={r}>{r}{linksReits[r] && (
                  <button type="button" className="fv-lnk" onClick={() => abrirPqr(r)}
                    title="Abrir el PDF de la PQR reiterada">Ver</button>
                )}</span>
              ))}</dd></div>
          )}
        </dl>
      </section>

        {(empezada || canRepeat) && (
          <div className="fv-datos">
            {empezada && bloques.map(b => <_BloqueFV key={b.clave} b={b} />)}
            {/* Gestión de reiterados (agregar/quitar). */}
            {canRepeat && <ReiteradosVD key={String(f._idx) + '|' + f['RADICADO']} f={f} />}
          </div>
        )}
      </div>
        <aside className="fv-lado" aria-label="Propiedades de la visita">
          {/* El envoltorio es el que se queda fijo al bajar cuando cabe; el
              fondo gris del aside sigue llegando hasta abajo. */}
          <div className="fv-lado-in" ref={ladoRef} style={ladoFijo ? { '--fv-lado-top': ladoTop + 'px' } : undefined}>
          {/* Para cerrar (iniciada) · Documentos (completada / cerrada con
              documentos): lo que el inspector necesita en 5 s. */}
          {cierre && (
            <section className="fv-lat fv-lat-cierre" aria-label="Para cerrar la visita">
              <h2 className="fv-lat-h">Para cerrar la visita</h2>
              {cierre.listo && (
                <div className="fv-completo"><EstadoAnillo estado="COMPLETADO" />
                  Entregables completos
                </div>
              )}
              <ul className="fv-ents">
                {cierre.pendientes.map(e => (
                  <li className="fv-ent" key={e.n}>
                    <span className="fv-dot pend" aria-hidden="true" />
                    <span className="fv-ent-txt"><span className="fv-ent-n">{e.n}</span>
                      <span className="fv-ent-e">{e.falta}</span></span>
                  </li>
                ))}
                {docs.map(d => <_DocFV key={d.n} d={d} />)}
              </ul>
            </section>
          )}
          {(completa || (cerrada && docs.length > 0)) && (
            <section className="fv-lat fv-lat-cierre" aria-label="Documentos">
              <h2 className="fv-lat-h">Documentos</h2>
              {docs.length > 0
                ? <ul className="fv-ents">{docs.map(d => <_DocFV key={d.n} d={d} />)}</ul>
                : <p className="fv-vacio-doc">No tiene documentos en la app.</p>}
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
// que se lee) y los datos. Lo que falta, sin tapar lo diligenciado: hasta dos
// campos en una línea; más, plegados.
function _BloqueFV({ b }) {
  const textos = b.campos.filter(c => c.largo);
  const pares = b.campos.filter(c => !c.largo);
  const n = b.sinDato.length;
  // Dentro de la frase van en minúscula («Falta: se aportó licencia»), salvo
  // siglas (POT, N°…), que conservan la mayúscula.
  const faltan = b.sinDato.map(s => /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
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
      {n > 0 && n <= 2 && <p className="fv-vacios">Falta: {faltan.join(', ')}.</p>}
      {n > 2 && (
        <details className="fv-sindato">
          <summary>Aún sin diligenciar: {n} campos · Ver cuáles</summary>
          <p>{faltan.join(', ')}.</p>
        </details>
      )}
    </section>
  );
}

// «Visitas del caso»: un radicado con seguimiento tiene varias filas y la
// lista muestra una sola (la viva). Primero en la ficha porque decide de qué
// visita es todo lo que sigue. Cada opción: anillo + número, estado en texto
// y la fecha que importa.
function _VisitasCasoFV({ visitas, actual, onElegir }) {
  const ord = numerarVisitasRadicado(visitas);
  return (
    <div className="fv-vcaso" role="group" aria-label="Visitas del caso">
      {ord.map(({ f: v, n }) => {
        const est = estadoBuscarDe(v);
        const fecha = (est === 'INICIADO' || est === 'COMPLETADO')
          ? formatearFecha(v['FECHA DE VISITA'] || '') : '';
        const on = v._idx === actual._idx;
        return (
          <button key={v._idx} type="button" className="fv-vcaso-op"
            aria-pressed={on} onClick={() => { if (!on) onElegir(v); }}>
            <b><EstadoAnillo estado={est} />{n != null ? 'Visita ' + n : 'Por hacer'}</b>
            <span>{_PALABRA_FV[est] || est || '—'}{fecha && ' · ' + fecha}</span>
          </button>
        );
      })}
    </div>
  );
}

// Exponer componente en el scope global
window.FichaVisita = FichaVisita;
