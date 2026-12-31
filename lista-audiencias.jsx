// ═══════════════════════════════════════════════════════════════
// LISTA-AUDIENCIAS.JSX — la lista de audiencias por días (2026-12-22,
// docs/PROPUESTA_2026-12-22_lista-audiencias.md). La usan la pestaña
// Audiencias (Lista y el día abierto del Mes) e Inicio › Audiencias › Lista.
// Un bloque por día: la fecha se dice una vez. Hoy va con etiqueta negra, sin
// fondo de color (decisión del usuario).
// ═══════════════════════════════════════════════════════════════
const { useState: useStateLA, useEffect: useEffectLA, useMemo: useMemoLA, useRef: useRefLA } = React;

// El expediente de cada cita y qué le falta (resultado o abrir expediente), para
// la pestaña Audiencias. Una sola descarga compartida con la hoja de la cita; se
// vuelve a leer cuando algo cambia en Procesos. Sin permiso o sin datos: null.
function useIndiceCitasLA(usuario, hoyTxt) {
  const ve = puede('procesosVer', usuario);
  const [datos, setDatos] = useStateLA(null);
  const [fallo, setFallo] = useStateLA(false);
  const [vuelta, setVuelta] = useStateLA(0);
  useEffectLA(function () {
    if (!ve) return undefined;
    let vivo = true;
    // Si la lectura falla, las filas quedan sin el resultado: se dice, para que no parezca que no hay.
    // La copia del equipo se ve mientras llega lo confirmado.
    let llego = false;
    copiaProcesos().then(function (c) { if (vivo && c && !llego) setDatos(c.r); }).catch(function () {});
    function leer() {
      _auProcesosAsociables().then(function (r) {
        if (!vivo) return;
        llego = true;
        if (r && r.procesos) { setDatos(r); setFallo(false); } else setFallo(true);
      }).catch(function () { if (vivo) setFallo(true); });
    }
    leer();
    window.addEventListener('cu-procesos-cambio', leer);
    return function () { vivo = false; window.removeEventListener('cu-procesos-cambio', leer); };
  }, [ve, vuelta]);
  const views = useMemoLA(() => ve && datos ? procViews(datos, parsearFecha(hoyTxt)) : null, [ve, datos, hoyTxt]);
  const indice = useMemoLA(() => views ? procIndiceCitas(views) : null, [views]);
  const sueltas = (ve && datos && datos.personas && datos.personas['']) || null;
  return { views, indice, sueltas, estado: !ve || datos && !fallo ? '' : fallo ? 'fallo' : 'cargando', reintentar: function () { setFallo(false); setVuelta(function (n) { return n + 1; }); } };
}

// El resultado de la audiencia, anotado en la misma fila: el formulario y el
// guardado de la hoja de la cita.
function ResultadoFilaLA({ cupo, hoyTxt, onListo, onCerrar, onNavegar }) {
  const R = useResultadoCitaAU(cupo, hoyTxt, true);
  const [error, setError] = useStateLA('');
  const [guardando, setGuardando] = useStateLA(false);
  async function guardar() {
    const res = R.val('res');
    setGuardando(true); setError('');
    const e = await R.guardar();
    setGuardando(false);
    if (e) setError(e); else onListo(res);
  }
  if (R.estado === 'cargando') return <p className="la-nota" role="status">Cargando el proceso…</p>;
  if (R.estado === 'varios') return <div className="la-form"><ElegirProcesoAU R={R} />
    <div className="la-form-pie"><button type="button" className="btn-neutro" onClick={onCerrar}>Cancelar</button></div></div>;
  if (R.estado !== 'pendiente') {
    return <div className="la-form">
      <p className="la-nota" role="alert">{R.estado === 'error' ? 'No se pudo leer Procesos: ' + R.error : R.estado === 'anotado' ? 'El resultado ya está anotado.' : 'Esta audiencia no admite resultado desde aquí. Ábrela en Procesos.'}</p>
      <div className="la-form-pie">
        {R.estado === 'error' && <button type="button" className="btn-neutro" onClick={R.recargar}>Reintentar</button>}
        <button type="button" className="btn-neutro" onClick={onCerrar}>Cerrar</button></div>
    </div>;
  }
  return (
    <div className="la-form" onKeyDown={function (e) { if (e.key === 'Escape') { e.stopPropagation(); if (!guardando) onCerrar(); } }}>
      <FormResultadoAU R={R} nombre={'la-res-' + cupo.idCupo} conDecision
        onNumerales={onNavegar && screenAccess(SESSION_V6.leer() || {}).procesos ? function () { onNavegar('procesos', R.vista.id); } : null} />
      {error && <p className="au-perror" role="alert">{error}</p>}
      <div className="la-form-pie">
        <button type="button" className="btn-neutro" disabled={guardando} onClick={onCerrar}>Cancelar</button>
        <button type="button" className="btn-principal" disabled={!R.val('res') || guardando} aria-busy={guardando || undefined} onClick={guardar}>
          {guardando ? 'Guardando…' : R.decide ? 'Guardar resultado y decisión' : 'Guardar resultado'}</button>
      </div>
    </div>
  );
}

function FilaLA({ r, fila, estado, hecho, acta, onAbrir, obs, onObs, onAnotar, onExpediente, editando, onEditar, separaBarrio }) {
  const insp = r.tipo === 'inspeccion';
  const caso = casoHoja(fila, r.caso);
  const exp = caso.expediente || (estado && estado.view && estado.view.carpeta) || '';
  const hora = /^(\S+)\s+(.*)$/.exec(r.hora ? horaBonitaAudiencias(r.hora) : '');
  const accionado = nombrePropio(String(r.citado || r.accionado || (!insp && estado && estado.view && estado.view.infractor !== '—' && estado.view.infractor) || '').replace(/\s*-\s*C\.?\s*C\.?.*$/i, ''));
  const barrio = nombrePropio((fila && (fila['BARRIO/VEREDA'] || fila['BARRIO'])) || '');
  const dirVisible = direccionVisible(r.direccion || '');
  const lugar = separaBarrio ? direccionYBarrio(dirVisible, barrio) : { dir: dirVisible, barrio: barrio };
  const quien = insp ? r.inspector : r.sustanciador;
  // Atendió la visita, pero no se le dejó citación: se muestra sin darlo por accionado (2026-12-30).
  const atendio = !insp && !accionado ? nombrePropio((r.cupo && r.cupo.atendio) || '') : '';
  const titulo = accionado || atendio || (insp ? 'Inspección al lugar' : 'Sin registrar');
  const res = r.resultado || hecho || (estado && estado.estado === 'anotado' ? estado.rec.resultado : '');
  const texto = String((obs && obs.texto) || '');
  const ref = caso.radicado ? 'Rad. ' + caso.radicado : caso.arriba;
  const autor = obs && obs.por ? 'Escribió ' + nombrePropio(obs.por) + (obs.en ? ' · ' + obs.en : '') : undefined;
  return (
    <li className={'la-fila' + (onAbrir ? ' abrible' : '')}
      onClick={onAbrir ? function (e) { if (!e.target.closest('button, input, select, textarea, label, .la-form')) onAbrir(); } : undefined}>
      <div className="la-hora">{hora ? <>{hora[1]} <small>{hora[2]}</small></> : r.hora || '—'}</div>
      <div className="la-quien">
        <span className="la-per">{(!insp || accionado) && <small>{atendio ? 'Atendió' : 'Accionado'}</small>}
          {onAbrir ? <button type="button" className="la-tit" onClick={onAbrir}>{titulo}</button> : <span className="la-tit">{titulo}</span>}
          {insp && accionado && <span className="la-tipo">Inspección al lugar</span>}
          {atendio && <span className="la-tipo">Accionado por confirmar</span>}</span>
        {(r.accionante || !insp && (estado || r.proceso)) && <span className="la-per"><small>Accionante</small>
          {r.accionante ? <span className="la-tit">{r.accionante}</span> : <span>Sin registrar</span>}</span>}
      </div>
      <div className="la-dir">{lugar.dir}{lugar.barrio && <small>{lugar.barrio}</small>}</div>
      <div className="la-exp">
        {exp ? <><b><span className="sr-only">Expediente </span><i className="la-exp-pre" aria-hidden="true">Exp. </i>{exp}</b><small>{caso.radicado || (/^Exp/.test(caso.arriba) ? '' : caso.arriba)}</small></> : <span>{ref}</span>}
        {/* Donde irá su número: en la columna del resultado parecía un resultado (2026-12-29). */}
        {onExpediente && !exp && estado && estado.estado === 'abrir' ? <button type="button" className="la-enl" aria-haspopup="dialog" onClick={onExpediente}>Crear expediente</button> : null}
      </div>
      <div className="la-sus">{quien ? <><PersonDot name={quien} />{nombrePropio(quien).split(' ')[0]}</> : <small>{insp ? 'Sin inspector' : 'Sin sustanciador'}</small>}</div>
      <div className="la-res">
        {res ? <span>{res}</span>
          : r.proceso ? !procAudienciaVieja(r.fecha) && <small>Sin resultado</small>
          : onAnotar && estado && (estado.estado === 'pendiente' || estado.estado === 'varios' && estado.llego) ? <button type="button" className="la-enl" aria-expanded={editando === 'res'} onClick={onAnotar}>Anotar resultado</button> : null}
        {acta && <BotonActaRA id={acta} texto="Acta" clase="la-enl la-acta" />}
      </div>
      {onObs && <button type="button" className="la-lapiz" aria-label={(texto ? 'Editar ' : 'Escribir ') + (insp ? 'la observación de ' : 'el resumen de ') + (accionado || (insp ? titulo : ref))}
        title={(texto ? 'Editar ' : 'Escribir ') + (insp ? 'la observación' : 'el resumen')} onClick={function () { onEditar('obs'); }}><Icon.Edit size={18} />
        {/* En el celular va con su palabra: el lápiz solo no decía qué se escribe. */}
        <span aria-hidden="true">{(texto ? 'Editar ' : 'Escribir ') + (insp ? 'observación' : 'resumen')}</span></button>}
      {editando === 'res' && <div className="la-abajo"><ResultadoFilaLA cupo={r.cupo} hoyTxt={onAnotar.hoyTxt} onListo={onAnotar.listo} onNavegar={onAnotar.navegar} onCerrar={function () { onEditar(''); }} /></div>}
      {editando === 'obs' && onObs
        ? <div className="la-abajo"><EditorResumenRA id={onObs.id} radicado={onObs.radicado} valor={obs} rotulo={insp ? 'Observación de la inspección' : undefined} onGuardado={onObs.guardada} onCerrar={function () { onEditar(''); }} /></div>
        : texto && <p className="la-abajo la-obs" title={autor}>{texto}</p>}
    </li>
  );
}

// `rows` = renglones de tablaHojaAudiencias / _renglonesHojaAudiencias, ya en orden.
//   indice → procIndiceCitas(...) o null mientras no se sepa
//   puedeAnotar → permiso de gestionar procesos (resultado y expediente)
//   onAgendar → función del día (DD/MM/AAAA) que devuelve el «Agendar aquí» de ese día, o null
//   cajaRef → la caja con su propio desplazamiento; sinDias → sin el título del día (el Mes ya lo dice)
function ListaAudienciasLA({ separaBarrio, rows: allRows, filas, onAbrir, puedeAbrir, vacio, hoyTxt, cajaRef, onToco, sinDias, query, filterKey,
  observaciones, puedeObs, onObsGuardada, indice, puedeAnotar, onExpedienteAbierto, onAgendar, onNavegar, paginaRef }) {
  // Solo la Lista de Audiencias tiene caja y paginación. Inicio y el día del Mes van completos.
  // `paginaRef` guarda cuántos tramos se han abierto, para reponerlos al volver de Procesos.
  const [paging, setPaging] = useStateLA(() => paginaRef && paginaRef.current > 1 ? { query, filterKey, page: paginaRef.current } : null);
  const page = paging && paging.query === query && paging.filterKey === filterKey ? paging.page : 1;
  if (paging && page === 1) setPaging(null);
  useEffectLA(() => { if (paginaRef) paginaRef.current = page; }, [page, paginaRef]);
  function nextPage() { setPaging({ query, filterKey, page: page + 1 }); }
  const anchor = React.useRef(null);
  const { rows, earlier, more } = useMemoLA(() => cajaRef
    ? hearingPage(allRows, hoyTxt, !!query, page) : { rows: allRows }, [allRows, hoyTxt, cajaRef, query, page]);
  function showEarlier() {
    const first = cajaRef.current.querySelector('.la-fila');
    if (first) anchor.current = { first, top: first.getBoundingClientRect().top };
    onToco();
    nextPage();
  }
  // Conservar la fila, incluso si el tramo nuevo completa un día que ya estaba visible.
  React.useLayoutEffect(() => {
    const saved = anchor.current;
    if (saved && saved.first.isConnected) cajaRef.current.scrollTop += saved.first.getBoundingClientRect().top - saved.top;
    anchor.current = null;
  }, [rows, cajaRef]);
  // Al abrir o cerrar la cita la lista cambia de ancho y sus filas de alto: sin esto, la
  // misma posición mostraba otra fecha (2026-12-28). Se conserva en su sitio la fila
  // tocada o, si no, la primera a la vista.
  const conRows = rows.length > 0;
  useEffectLA(() => {
    const caja = cajaRef && cajaRef.current;
    if (!caja || typeof ResizeObserver === 'undefined') return undefined;
    let fija = null, ancho = caja.clientWidth, pedido = 0;
    const alto = (el) => el.getBoundingClientRect().top - caja.getBoundingClientRect().top;
    const anotar = (el, tocada) => { fija = { el, tocada, top: alto(el) }; };
    function primera() {
      pedido = 0;
      if (caja.clientWidth !== ancho) return; // el cambio de ancho lo atiende el observador
      // La fila tocada manda mientras se vea: al cerrar la cita vuelve a su sitio.
      if (fija && fija.tocada && fija.el.isConnected && alto(fija.el) > 0 && alto(fija.el) < caja.clientHeight) { anotar(fija.el, true); return; }
      const borde = caja.getBoundingClientRect().top + 40; // la cabecera fija
      for (const el of caja.querySelectorAll('.la-fila')) if (el.getBoundingClientRect().bottom > borde) { anotar(el); return; }
    }
    const alMover = () => { if (!pedido) pedido = requestAnimationFrame(primera); };
    const alTocar = (e) => { const el = e.target.closest && e.target.closest('.la-fila'); if (el) anotar(el, true); };
    const obs = new ResizeObserver(() => {
      if (caja.clientWidth === ancho) return;
      ancho = caja.clientWidth;
      if (fija && fija.el.isConnected) caja.scrollTop += alto(fija.el) - fija.top;
    });
    primera();
    obs.observe(caja);
    caja.addEventListener('scroll', alMover, { passive: true });
    caja.addEventListener('click', alTocar, true);
    return () => { obs.disconnect(); cancelAnimationFrame(pedido); caja.removeEventListener('scroll', alMover); caja.removeEventListener('click', alTocar, true); };
  }, [cajaRef, conRows]);
  useRecientesRA();
  const [edita, setEdita] = useSitio('la_edita', { k: '', que: '' });
  const [hechos, setHechos] = useStateLA({});     // idCupo → resultado recién guardado, hasta que llegue la recarga
  const [abrir, setAbrir] = useStateLA(null);     // cupo cuyo expediente se abre
  const [aviso, setAviso] = useStateLA('');
  useEffectLA(function () {
    if (!aviso) return undefined;
    const t = setTimeout(function () { setAviso(''); }, 8000);
    return function () { clearTimeout(t); };
  }, [aviso]);
  const dias = useMemoLA(function () {
    const out = [];
    rows.forEach(function (r) {
      const u = out[out.length - 1];
      if (u && u.fecha === r.fecha) u.rows.push(r); else out.push({ fecha: r.fecha, rows: [r] });
    });
    return out;
  }, [rows]);
  // La visita, el estado y la clave de cada renglón: solo cambian con los datos, no al escribir.
  const info = useMemoLA(function () {
    const m = new Map(), vistas = {};
    rows.forEach(function (r) {
      const fila = _prFilaDe(r, filas);
      const base = (r.cupo && r.cupo.idCupo) || r.tipo + ':' + (r.proceso || (fila && fila._idx) || '') + ':' + r.fecha + ':' + r.hora;
      vistas[base] = (vistas[base] || 0) + 1;
      m.set(r, { fila: fila, k: base + (vistas[base] > 1 ? '#' + vistas[base] : ''), estado: indice && r.cupo ? indice(r.cupo, hoyTxt) : null });
    });
    return m;
  }, [rows, filas, indice, hoyTxt]);
  const hoyD = parsearFecha(hoyTxt);
  const ancla = hoyD ? dias.findIndex(function (d) { return parsearFecha(d.fecha) >= hoyD; }) : -1;

  const pintar = function (r) {
    const x = info.get(r);
    const idObs = idObservacionHoja(r, x.fila);
    const id = r.cupo && r.cupo.idCupo;
    // Lo escrito en una cita a mano antes de reconocerla en Procesos sigue bajo su clave de antes.
    const obs = idObs && observaciones ? recienteRA('r:' + idObs, observaciones[idObs] ||
      (r.idAct && !r.proceso ? observaciones[idObservacionHoja({ ...r, idAct: '' }, x.fila)] : null)) : null;
    const rec = r.idAct ? { id: r.idAct, enlace: r.enlace } : x.estado && x.estado.estado === 'anotado' ? x.estado.rec : null;
    const acta = rec && recienteRA('a:' + rec.id, rec.enlace) ? rec.id : '';
    const anotar = puedeAnotar && id ? Object.assign(function () { setEdita(edita.k === x.k && edita.que === 'res' ? { k: '', que: '' } : { k: x.k, que: 'res' }); }, { hoyTxt: hoyTxt, navegar: onNavegar,
      listo: function (res) { setHechos(function (p) { return Object.assign({}, p, { [id]: res }); }); setEdita({ k: '', que: '' }); } }) : null;
    return <FilaLA key={x.k} separaBarrio={separaBarrio} r={r} fila={x.fila} estado={x.estado} hecho={id ? hechos[id] : ''}
      onAbrir={puedeAbrir(r) ? function () { onAbrir(r, x.fila); } : null}
      acta={acta} obs={obs}
      onObs={puedeObs && idObs ? { id: idObs, radicado: (x.fila && x.fila['RADICADO']) || (r.caso && r.caso.radicado) || '', guardada: onObsGuardada } : null}
      onAnotar={anotar} onExpediente={puedeAnotar && id ? function () { setAbrir(r.cupo); } : null}
      editando={edita.k === x.k ? edita.que : ''} onEditar={function (que) { setEdita({ k: que ? x.k : '', que: que }); }} />;
  };
  const hoja = abrir && <AbrirExpedienteCitaPRC cita={abrir} hoyTxt={hoyTxt} onCerrar={function () { setAbrir(null); }}
    onHecho={function (txt) { setAbrir(null); setAviso(txt); if (onExpedienteAbierto) onExpedienteAbierto(); }} />;

  if (!rows.length) return <p className="ph-vacio">{vacio}</p>;
  return (
    <React.Fragment>
      <div className={'la' + (cajaRef ? ' la-caja' : '')} ref={cajaRef || undefined}
        onWheel={onToco} onTouchStart={onToco} onPointerDown={onToco} onKeyDown={onToco}>
        <div className="la-cab" aria-hidden="true"><span>Hora</span><span className="la-h-per">Personas</span><span className="la-h-ds">Accionado</span><span className="la-h-ds">Accionante</span><span>Dirección</span><span>Expediente</span><span>Sustanciador</span><span>Resultado</span></div>
        {earlier && <button type="button" className="btn-neutro la-page" onClick={showEarlier}>Ver anteriores</button>}
        {dias.map(function (d, i) {
          const esHoy = d.fecha === hoyTxt;
          const f = parsearFecha(d.fecha);
          const nI = d.rows.filter(function (r) { return r.tipo === 'inspeccion'; }).length, nA = d.rows.length - nI;
          return (
            <section key={d.fecha} className={'la-dia' + (esHoy ? ' hoy' : hoyD && f && f < hoyD ? ' pas' : '')} data-ancla={i === ancla ? 'hoy' : undefined} data-fecha={d.fecha}>
              {!sinDias && <h2>{esHoy && <b className="la-hoy">Hoy</b>}{_laFecha(d.fecha, hoyD)}
                <small>{[nA ? pluralEs(nA, 'audiencia', 'audiencias') : '', nI ? pluralEs(nI, 'inspección', 'inspecciones') : ''].filter(Boolean).join(' · ')}</small>
                {onAgendar && onAgendar(d.fecha)}</h2>}
              <ul>{d.rows.map(pintar)}</ul>
            </section>
          );
        })}
        {more && <button type="button" className="btn-neutro la-page" onClick={nextPage}>Ver más</button>}
      </div>
      {hoja}
      {aviso && <div className="prc-aviso-breve" role="status">{aviso}</div>}
    </React.Fragment>
  );
}

// «Martes 22 de diciembre»; con el año si no es el de hoy.
function _laFecha(fechaTxt, hoyD) {
  const d = parsearFecha(fechaTxt);
  if (!d) return fechaTxt;
  const t = _auMayus(_auFechaLarga(fechaTxt));
  return hoyD && d.getFullYear() === hoyD.getFullYear() ? t.replace(/ de \d{4}$/, '') : t;
}

// «Más opciones» de la pestaña Audiencias. `opciones` = [{ texto, on }].
function MenuMasLA({ opciones, icono }) {
  const [abierto, setAbierto] = useStateLA(false);
  const ref = useRefLA(null);
  useEffectLA(function () {
    if (!abierto) return undefined;
    const primero = ref.current && ref.current.querySelector('[role="menuitem"]');
    if (primero) primero.focus();
    function fuera(e) { if (ref.current && !ref.current.contains(e.target)) setAbierto(false); }
    function tecla(e) {
      // preventDefault: que el Esc global no cierre también la capa de atrás.
      if (e.key === 'Escape') { e.preventDefault(); setAbierto(false); const b = ref.current && ref.current.querySelector('button'); if (b) b.focus(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const l = [].slice.call(ref.current.querySelectorAll('[role="menuitem"]'));
      l[(l.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus();
    }
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', tecla);
    return function () { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', tecla); };
  }, [abierto]);
  if (!opciones.length) return null;
  return (
    <div className="la-mas" ref={ref}>
      <button type="button" className={icono ? 'ds-btn icono' : 'btn-neutro'} aria-label={icono ? 'Más opciones' : undefined} title={icono ? 'Más opciones' : undefined}
        aria-haspopup="menu" aria-expanded={abierto} onClick={function () { setAbierto(!abierto); }}>{icono ? <Icon.Dots size={20} /> : 'Más opciones'}</button>
      {abierto && <div role="menu">{opciones.map(function (o) {
        return <button key={o.texto} type="button" role="menuitem" onClick={function () {
          // El foco vuelve al botón antes de abrir la hoja: el renglón del menú desaparece y la hoja devuelve el foco a quien lo tenía.
          const b = ref.current && ref.current.querySelector('button'); if (b) b.focus();
          setAbierto(false); o.on(); }}>{o.texto}</button>;
      })}</div>}
    </div>
  );
}
