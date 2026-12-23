// ═══════════════════════════════════════════════════════════════
// v6/admin.jsx — Pantalla Administración (Equipo reservado al rol ADMIN)
//
// Fase 1 (2026-10-03), solo cliente: Bandeja (vigilancia + guardados
// bloqueados), Equipo (lista de tarjetas + panel de la persona) y Actividad
// (log con filtros). Fase 2 (2026-10-05, backend @134): PIN temporal y rol
// editable en el panel de la persona (se fue Reset PIN), hallazgos por revisar
// e informes rechazados en la Bandeja, log paginado. Las reglas de agenda se
// mudaron a ⚙ Reglas de la Agenda (2026-10-05). La regla vive en utils.js (cargaUsuario,
// ultimaActividad, categoriaLog, parsearFechaHora) y se prueba en
// tests/admin-equipo.test.js; aquí solo se pinta.
// ═══════════════════════════════════════════════════════════════
const { useState: useStateA, useEffect: useEffectA, useMemo: useMemoA, useRef: useRefA } = React;

// La config de agenda guarda palabras clave («MAURICIO» casa con «Mauricio
// Pérez»). La usa Equipo para saber si una
// persona recibe visitas de la agenda — sin tocar la lógica.
// ── Gestor documental: la clave con que se bajan las PQR (2026-12-22) ──
// Cambia cada mes. En Administración › Bandeja sale siempre; en Inicio, solo
// cuando algo falla (`soloAviso`). Solo ADMIN.
function GestorAcceso({ soloAviso }) {
  const [estado, setEstado] = useStateA(null);
  const [fallo, setFallo] = useStateA('');
  const [abierto, setAbierto] = useStateA(false);
  const [usuario, setUsuario] = useStateA('');
  const [clave, setClave] = useStateA('');
  const [ver, setVer] = useStateA(false);
  const [busy, setBusy] = useStateA(false);
  const [error, setError] = useStateA('');
  const [guardada, setGuardada] = useStateA(false);

  function cargar() {
    setFallo('');
    estadoAccesoGestor().then(setEstado).catch(e => setFallo(e.message || 'No se pudo cargar.'));
  }
  useEffectA(cargar, []);

  function abrir() { setUsuario(estado.usuario || ''); setClave(''); setVer(false); setError(''); setAbierto(true); }
  async function enviar(e) {
    e.preventDefault();
    if (busy) return;
    if (!usuario.trim() || !clave.trim()) { setError('Escribe el usuario y la clave.'); return; }
    setBusy(true); setError('');
    try {
      setEstado(await guardarAccesoGestor(usuario.trim(), clave));
      setClave(''); setAbierto(false); setGuardada(true);
    } catch (err) { setError(err.message || 'No se pudo guardar.'); }
    setBusy(false);
  }

  if (!estado) {
    if (soloAviso || !fallo) return null;
    return <div className="card ges"><span className="ges-txt">Gestor documental: {fallo}</span>
      <button type="button" className="vc-btn" onClick={cargar}>Reintentar</button></div>;
  }
  const a = avisoGestor(estado);
  if (soloAviso && !a.alerta && !guardada) return null;

  return (
    <section className={'card ges' + (a.alerta ? ' ges-alerta' : '')} aria-label="Gestor documental">
      <div className="ges-txt" role={a.alerta ? 'alert' : undefined}><b>Gestor documental</b><span>{a.texto}</span></div>
      {!abierto && a.boton && <button type="button" className={'vc-btn' + (a.alerta ? ' vc-btn-cta' : '')} onClick={abrir}>{a.boton}</button>}
      {abierto && (
        <form className="ges-form" onSubmit={enviar}>
          <div className="input-grupo">
            <label className="input-label" htmlFor="ges-usuario">Usuario del gestor</label>
            <input id="ges-usuario" className="input-campo" value={usuario} maxLength={100} autoComplete="off"
              autoCapitalize="none" spellCheck={false} onChange={e => { setUsuario(e.target.value); setError(''); }} />
          </div>
          <div className="input-grupo">
            <label className="input-label" htmlFor="ges-clave">Clave del gestor</label>
            <input id="ges-clave" className="input-campo" type={ver ? 'text' : 'password'} value={clave} maxLength={200}
              autoComplete="new-password" autoCapitalize="none" spellCheck={false} autoFocus
              onChange={e => { setClave(e.target.value); setError(''); }} />
          </div>
          <label className="adm-nuevo-check"><input type="checkbox" checked={ver} onChange={e => setVer(e.target.checked)} /><span>Mostrar la clave</span></label>
          {error && <div className="adm-nuevo-error" role="alert">{error}</div>}
          <div className="adm-nuevo-acc">
            <button type="button" className="vc-btn" disabled={busy} onClick={() => { setClave(''); setAbierto(false); }}>Cancelar</button>
            <button type="submit" className="vc-btn vc-btn-cta" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
          </div>
        </form>
      )}
    </section>
  );
}

// Vencimiento ya pasado: el backend marca pinTemporalVencido al leer, pero si
// la hoja no lo refleja la pantalla decía «pendiente» con fecha vieja.
function _pinVencidoAdm(vence) {
  const d = parsearFechaHora(vence);
  return !!d && d < new Date();
}

// El panel de Equipo existe desde este ancho: mismo corte que .adm-2col en
// styles.css (patrón de mis-visitas.jsx).
const ADM_ANCHO_PANEL = '(min-width: 1200px)';

function useAnchoPanelAdm() {
  const hayMQ = typeof window.matchMedia === 'function';
  const [ancho, setAncho] = useStateA(() => hayMQ && window.matchMedia(ADM_ANCHO_PANEL).matches);
  useEffectA(() => {
    if (!hayMQ) return;
    const mq = window.matchMedia(ADM_ANCHO_PANEL);
    const alCambiar = () => setAncho(mq.matches);
    alCambiar();
    if (mq.addEventListener) mq.addEventListener('change', alCambiar); else mq.addListener(alCambiar);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', alCambiar); else mq.removeListener(alCambiar);
    };
  }, []);
  return ancho;
}

// ── Pantalla ────────────────────────────────────────────────────
// Los tres datos se piden una sola vez al entrar y bajan por props; las
// secciones nuevas no tienen «Recargar». Re-pinta con suscribirVisitas,
// como hacía la vieja pestaña de Vigilancia.
// onAbrirReglasAgenda (app.jsx): lleva a Programación con ⚙ Reglas abierto.
// onNavegar (app.jsx): para abrir Buscar con el filtro de una persona.
// Las tres lecturas de Administración y lo que necesita cada pestaña.
const ADM_FUENTES = {
  us:  { que: 'el equipo',     error: 'No se pudo cargar el equipo.' },
  vis: { que: 'las visitas',   error: 'No se pudieron cargar las visitas.' },
  log: { que: 'la actividad',  error: 'No se pudo cargar la actividad.' },
};
const ADM_REQUIERE = { equipo: ['us', 'vis'], bandeja: ['vis', 'log'], evidencias: ['vis'], actividad: ['log'] };

function AdminScreen({ usuario, onAbrirReglasAgenda, onNavegar }) {
  const esAdmin = usuario.rol === 'ADMIN';
  const canManage = puede('administrar', usuario);
  const [person, setPerson] = useStateA('');
  const [selectedTab, setTab] = useStateA('equipo');
  const tab = !esAdmin && selectedTab === 'equipo' ? 'bandeja' : !canManage ? 'equipo' : selectedTab;   // equipo | bandeja | evidencias | actividad
  const [usuarios, setUsuarios] = useStateA([]);
  const [visitas, setVisitas]   = useStateA([]);
  const [log, setLog]           = useStateA([]);
  const [logTotal, setLogTotal] = useStateA(0);
  // Bandeja (backend @134): hallazgos por revisar e informes rechazados. Va
  // aparte de los otros datos: si falla, solo esas secciones lo dicen.
  const [pend, setPend]           = useStateA(null);   // {hallazgos, informesRechazados}
  const [pendError, setPendError] = useStateA('');
  // Cada lectura por su cuenta (propuesta de esperas, 2026-11-04): antes la
  // pantalla entera esperaba a la más lenta (3000 filas del log) y un fallo
  // tumbaba todo. 'cargando' | 'ok' | mensaje de error.
  const [fuentes, setFuentes] = useStateA({ us: 'cargando', vis: 'cargando', log: 'cargando' });
  const conPanel = useAnchoPanelAdm();

  useEffectA(() => {
    if (esAdmin) cargarFuente('us');
    if (esAdmin || canManage) cargarFuente('vis');
    if (canManage) {
      cargarFuente('log');
      cargarPendientes();
    }
  }, [esAdmin, canManage]);
  useEffectA(() => suscribirVisitas(() => {
    leerVisitas().then(r => setVisitas(r.datos || [])).catch(() => {});
  }), []);

  function cargarFuente(k) {
    const marcar = (v) => setFuentes(prev => Object.assign({}, prev, { [k]: v }));
    marcar('cargando');
    const p = k === 'us' ? listarUsuariosAdmin().then(us => setUsuarios(us || []))
      : k === 'vis' ? leerVisitas().then(r => setVisitas(r.datos || []))
      // Las últimas 3000 filas bastan para Actividad y para la última
      // actividad de cada persona; antes bajaba la hoja entera.
      : leerLogAuditoria(3000).then(lg => { setLog(lg.values || []); setLogTotal(lg.total || 0); });
    p.then(() => marcar('ok'), e => marcar((e && e.message) || 'No se pudo cargar.'));
  }

  function cargarPendientes() {
    setPendError('');
    leerPendientesAdmin().then(setPend).catch(e => setPendError(e.message || 'No se pudo cargar.'));
  }

  async function recargarUsuarios() {
    try { setUsuarios(await listarUsuariosAdmin()); }
    catch (e) { await appAlert('Error: ' + e.message, { tono: 'error', titulo: 'Error' }); }
  }

  async function recargarVisitas() {
    const { datos } = await leerVisitas({ forzar: true });
    setVisitas(datos || []);
  }

  const logDesc = useMemoA(() => (log || []).slice(1).reverse(), [log]);

  // Bandeja: mismo filtro de la vieja pestaña Vigilancia (SUSPENSION = SI y
  // orden real), repartido en tres grupos. El conteo de «por generar» viaja
  // al control segmentado, así que se calcula aquí.
  const vig = useMemoA(() => {
    const susp = (visitas || []).filter(d => {
      const s = (d['SUSPENSION DE LA OBRA'] || '').toString().trim().toUpperCase();
      const orden = (d['N ORDEN DE POLICIA'] || d['N° ORDEN DE POLICIA'] || '').toString().trim();
      return s === 'SI' && orden;
    });
    // localeCompare sobre DD/MM/YYYY ordena por día primero; timestamp para
    // que "02/02/2026" > "10/01/2026" como debe ser.
    const ts = (val) => { const d = parsearFecha(val); return d ? d.getTime() : 0; };
    susp.sort((a, b) => ts(b['FECHA DE VISITA']) - ts(a['FECHA DE VISITA']));
    return {
      porGenerar: susp.filter(f => !f['LINK_SOLICITUD_VIGILANCIA']),
      faltaOrden: susp.filter(f => f['LINK_SOLICITUD_VIGILANCIA'] && !f['LINK_SOLICITUD_PDF']),
      listos:     susp.filter(f => f['LINK_SOLICITUD_PDF']),
    };
  }, [visitas]);

  const nPorGenerar = vig.porGenerar.length;
  // Lo que espera una acción: por generar, falta la orden y hallazgos. «Listos
  // para enviar» no cuenta (ya está hecho). Antes faltaba «falta la orden» y el
  // número no cuadraba con las filas de la Bandeja (revisión 2026-10-13).
  const nBandeja = nPorGenerar + vig.faltaOrden.length + (pend ? pend.hallazgos.length : 0);

  // Lo que necesita cada pestaña. Equipo no espera al log: la última
  // actividad dice «—» hasta que llega.
  const requiere = ADM_REQUIERE[tab] || [];
  const fallida = requiere.find(k => fuentes[k] !== 'cargando' && fuentes[k] !== 'ok');
  const esperando = requiere.filter(k => fuentes[k] === 'cargando');
  const escalon = useEscalera(esperando.length > 0);

  if (!esAdmin && !canManage) {
    return <div className="card" style={{ margin: 16 }}>Acceso restringido.</div>;
  }

  return (
    <div className={'pantalla activa pad-bottom' + (conPanel && tab === 'equipo' ? ' adm-pantalla' : '')}>
      <div className="titulo-fijo adm-cab">
        <div className="page-title">Administración</div>
        <div className="adm-tabs" role="tablist" aria-label="Secciones de administración">
          {[
            { k: 'bandeja',   l: <span>Bandeja{nBandeja > 0 && <span className="adm-tab-n">{nBandeja}</span>}</span> },
            { k: 'equipo',    l: 'Equipo' },
            { k: 'evidencias', l: 'Evidencias' },
            { k: 'actividad', l: 'Actividad' },
          ].filter(t => t.k === 'equipo' ? esAdmin : canManage).map(t => (
            <button key={t.k} role="tab" aria-selected={tab === t.k}
              className={'adm-tab' + (tab === t.k ? ' activo' : '')}
              onClick={() => { setPerson(''); setTab(t.k); }}>{t.l}</button>
          ))}
        </div>
      </div>

      {tab === 'bandeja' && esAdmin && <GestorAcceso />}
      {fallida && <ErrorCarga titulo={ADM_FUENTES[fallida].error} detalle={fuentes[fallida]} onReintentar={() => cargarFuente(fallida)} />}
      {!fallida && esperando.length > 0 && (
        <div aria-busy="true">
          <AvisoEspera escalon={escalon} que={esperando.map(k => ADM_FUENTES[k].que).join(' y ')} />
          <Esqueleto tipo="bloque" n={3} />
        </div>
      )}

      {!fallida && !esperando.length && (
        tab === 'bandeja'    ? <TabBandeja canComplete={puede('completar', usuario)} vig={vig} logDesc={logDesc} recargarVisitas={recargarVisitas}
          pend={pend} pendError={pendError} onReintentarPend={cargarPendientes}
          onQuitarHallazgo={(fh) => setPend(p => p && Object.assign({}, p, {
            hallazgos: p.hallazgos.filter(h => h._filaHoja !== fh) }))} /> :
        tab === 'actividad'  ? <TabActividad person={person} clearPerson={() => setPerson("")} log={log} total={logTotal} /> :
        // Reporte mensual de evidencias (reporte-evidencias.jsx, 2026-11-04).
        tab === 'evidencias' ? <TabEvidencias visitas={visitas} /> :
        <TabEquipo onActivity={canManage ? name => { setPerson(name); setTab('actividad'); } : null} usuarios={usuarios} datos={visitas} logDesc={canManage ? logDesc : []} logListo={canManage && fuentes.log === 'ok'} conPanel={conPanel}
          yo={usuario.usuario} onAbrirReglas={puede('reglasAgenda', usuario) ? onAbrirReglasAgenda : null} onNavegar={veTodasLasVisitas(usuario) ? onNavegar : null}
          recargarUsuarios={recargarUsuarios} />
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Bandeja — oficios de vigilancia por grupo + guardados bloqueados
// ═══════════════════════════════════════════════════════════════
function TabBandeja({ canComplete, vig, logDesc, recargarVisitas, pend, pendError, onReintentarPend, onQuitarHallazgo }) {
  const [busyFila, setBusyFila] = useStateA(null);
  const [listosAbierto, setListosAbierto] = useStateA(false);
  const [busyHall, setBusyHall] = useStateA(null);   // _filaHoja del hallazgo que se marca
  const [abiertos, setAbiertos] = useStateA({});     // textos desplegados, por clave

  const bloqueadas = useMemoA(() => {
    const desde = Date.now() - 7 * 86400000;
    return (logDesc || []).filter(f => {
      const a = String(f[2] || '');
      // Solo BLOQUEADO (incluye «DUPLICADO bloqueado»). «DUPLICADO ignorado» es
      // el formulario de PQR enviado dos veces, no un guardado bloqueado.
      if (!/bloqueado/i.test(a)) return false;
      const d = parsearFechaHora(f[0]);
      return !!d && d.getTime() >= desde;
    });
  }, [logDesc]);

  // Copia sin cambios de la función generar de la vieja TabVigilancia:
  // payload, armarSolicitudUnificada y apertura del Doc.
  async function generar(f) {
    const idCarpeta = extraerIdCarpetaDrive(f['LINK_DRIVE'] || f[55] || '');
    if (!idCarpeta) { await appAlert('La visita no tiene carpeta de Drive asociada.', { tono: 'aviso', titulo: 'Sin carpeta' }); return; }
    setBusyFila(f._idx);
    try {
      const r = await generarSolicitudVigilancia({
        fila:             f._idx,
        idCarpetaVisita:  idCarpeta,
        radicado:         f['RADICADO'] || '',
        radicadoConocido: f['RADICADO'] || '',
        idVisita:         f['ID_VISITA'] || '',
        // Date serializada a ISO rompía el nombre del archivo → DD/MM/YYYY.
        fechaVisita:      formatearFecha(f['FECHA DE VISITA']) || '',
        nOrdenPolicia:    f['N ORDEN DE POLICIA'] || f['N° ORDEN DE POLICIA'] || '',
        direccion:        f['DIRECCION INFRACCION'] || f['DIRECCION'] || '',
        barrio:           f['BARRIO/VEREDA'] || f['BARRIO'] || '',
      });
      // Si la orden ya está escaneada, se arma de una vez el PDF único que se
      // envía a la policía (solicitud + orden). Si no, lo hará el escáner.
      if (r.ok) await armarSolicitudUnificada(f._idx, idCarpeta, f['RADICADO'] || '', f['ID_VISITA'] || '');
      await recargarVisitas();
      if (r.linkDoc) window.open(r.linkDoc, '_blank', 'noopener,noreferrer');
    } catch (e) {
      await appAlert('Error generando solicitud: ' + e.message, { tono: 'error', titulo: 'Error' });
    }
    setBusyFila(null);
  }

  const totalVig = vig.porGenerar.length + vig.faltaOrden.length + vig.listos.length;
  const hallazgos  = (pend && pend.hallazgos) || [];
  const rechazados = (pend && pend.informesRechazados) || [];
  const alternar = (k) => setAbiertos(a => Object.assign({}, a, { [k]: !a[k] }));
  // El backend une las listas con ' | ' al guardarlas en la hoja.
  const partes = (t) => String(t || '').split(' | ').map(x => x.trim()).filter(Boolean);

  async function marcar(h, estado) {
    if (busyHall != null) return;
    setBusyHall(h._filaHoja);
    try {
      await marcarHallazgoRevisado(h._filaHoja, h.RADICADO, estado);
      onQuitarHallazgo(h._filaHoja);
    } catch (e) {
      await appAlert(e.message, { tono: 'error', titulo: 'No se pudo marcar el hallazgo' });
    }
    setBusyHall(null);
  }

  // Texto largo recortado a 3 líneas con «Ver más».
  const textoLargo = (k, texto) => (
    <>
      <p className={'adm-pend-txt' + (abiertos[k] ? ' abierto' : '')}>{texto || '—'}</p>
      {String(texto || '').length > 180 && (
        <button type="button" className="adm-enlace" aria-expanded={!!abiertos[k]} onClick={() => alternar(k)}>
          {abiertos[k] ? 'Ver menos' : 'Ver más'}
        </button>
      )}
    </>
  );
  // Bloque plegado con lo que generó la IA (listas unidas por ' | ').
  const plegado = (k, rotulo, bloques) => {
    const llenos = bloques.filter(b => b[1]);
    if (!llenos.length) return null;
    return (
      <>
        <button type="button" className="adm-enlace" aria-expanded={!!abiertos[k]} onClick={() => alternar(k)}>{rotulo}</button>
        {abiertos[k] && (
          <div className="adm-pend-ia">
            {llenos.map(b => (
              <React.Fragment key={b[0]}>
                <b>{b[0]}</b>
                {b[2] ? <ul>{partes(b[1]).map((x, i) => <li key={i}>{x}</li>)}</ul> : <p>{b[1]}</p>}
              </React.Fragment>
            ))}
          </div>
        )}
      </>
    );
  };
  const item = (f, boton, conRegenerar) => {
    const busy = busyFila === f._idx;
    return (
      <div key={f._idx} className="adm-b-item">
        <div className="adm-b-txt">
          {/* El oficio se pide por la orden de policía: es lo que identifica la fila. */}
          <span className="vc-rad">{ordenPoliciaDe(f) ? 'Orden ' + ordenPoliciaDe(f) : 'Sin orden'}</span>
          <div className="adm-b-dir"><span title={f['DIRECCION INFRACCION'] || f['DIRECCION'] || ''}>
            {direccionVisible(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '—')}</span>
            {(f['BARRIO/VEREDA'] || f['BARRIO']) && <span> · {f['BARRIO/VEREDA'] || f['BARRIO']}</span>}</div>
          <div className="adm-b-meta">
            <span className="vc-sep">Radicado</span> {f['RADICADO'] || '—'}{' '}
            <span className="vc-sep">·</span> {formatearFecha(f['FECHA DE VISITA']) || 'sin fecha'}
          </div>
        </div>
        <div className="adm-b-acc">
          {boton}
          {canComplete && conRegenerar && (
            <button type="button" className="vc-btn adm-b-re" aria-label="Regenerar oficio de vigilancia"
              onClick={() => generar(f)} disabled={busyFila != null}>
              <Icon.Refresh size={14} />
            </button>
          )}
        </div>
      </div>
    );
  };
  const btnGenerar = (f) => canComplete && (
    <button type="button" className="vc-btn vc-btn-cta" onClick={() => generar(f)} disabled={busyFila != null}>
      {busyFila === f._idx ? 'Generando…' : 'Generar'}
    </button>
  );

  const [historyOpen, setHistoryOpen] = useStateA(false);
  const count = vig.listos.length + rechazados.length + bloqueadas.length;
  const pendingCount = totalVig - vig.listos.length + hallazgos.length;
  return (
    <div className="adm-bandeja">
      <div className="adm-seg" role="group" aria-label="Bandeja">
        <button type="button" className="vc-btn" aria-pressed={!historyOpen} onClick={() => setHistoryOpen(false)}>Por resolver</button>
        <button type="button" className="vc-btn" aria-pressed={historyOpen} onClick={() => setHistoryOpen(true)}>Antecedentes · {count}</button>
      </div>
      {historyOpen ? <>
        {!count && <p>No hay antecedentes</p>}
              {vig.listos.length > 0 && (
                <>
                  <button type="button" className="adm-grupo-btn" aria-expanded={listosAbierto}
                    onClick={() => setListosAbierto(v => !v)}>
                    Listos para enviar<span>{vig.listos.length}</span>
                  </button>
                  {listosAbierto && vig.listos.map(f => item(f,
                    <a className="vc-btn vc-btn-cta" href={f['LINK_SOLICITUD_PDF']} target="_blank" rel="noopener noreferrer">PDF para enviar</a>,
                    true))}
                </>
              )}
          {rechazados.length > 0 && (
            <div className="card adm-seccion">
              <div className="card-titulo">Informes rechazados por la verificación<small>últimos 30 días</small></div>
              {rechazados.map(r => {
                const k = 'r' + r._filaHoja;
                return (
                  <div key={k} className="adm-pend">
                    <div className="adm-pend-cab">
                      <span className="vc-rad">{r.RADICADO || '—'}</span>
                      <span className="adm-pend-meta">{titleCaseNombre(r.INSPECTOR) || '—'} · {r.FECHA}</span>
                    </div>
                    <ul className="adm-pend-prob">{partes(r.PROBLEMAS).map((x, i) => <li key={i}>{x}</li>)}</ul>
                    {plegado(k + 'g', 'Ver el texto generado', [
                      ['Antecedentes', r.ANTECEDENTES_GENERADOS, false],
                      ['Conclusiones', r.CONCLUSIONES_GENERADAS, true],
                      ['Recomendaciones', r.RECOMENDACIONES_GENERADAS, true],
                    ])}
                  </div>
                );
              })}
            </div>
          )}
          {bloqueadas.length > 0 && (
            <div className="card adm-seccion">
              <div className="card-titulo">Guardados bloqueados<small>últimos 7 días</small></div>
              {bloqueadas.map((f, i) => (
                <div key={i} className="adm-log-fila seg">
                  <div className="adm-log-acc">{f[2]}</div>
                  <div className="adm-log-meta">
                    {titleCaseNombre(f[1]) || 'Sistema'} · {formatearFechaHora(f[0])}
                  </div>
                </div>
              ))}
            </div>
          )}
      </> : <>
        {!pendingCount && !pendError && <p>No hay pendientes</p>}
        {totalVig > vig.listos.length && (
            <div className="card adm-seccion">
              <div className="card-titulo">Oficios de vigilancia</div>
              {vig.porGenerar.length > 0 && (
                <>
                  <div className="mv-grupo">Por generar<span>{vig.porGenerar.length}</span></div>
                  {vig.porGenerar.map(f => item(f, btnGenerar(f), false))}
                </>
              )}
              {vig.faltaOrden.length > 0 && (
                <>
                  <div className="mv-grupo">Falta la orden escaneada<span>{vig.faltaOrden.length}</span></div>
                  {vig.faltaOrden.map(f => item(f,
                    <a className="vc-btn" href={f['LINK_SOLICITUD_VIGILANCIA']} target="_blank" rel="noopener noreferrer">Abrir oficio</a>,
                    true))}
                </>
              )}
            </div>
          )}
          {pendError && (
            <div className="card adm-seccion">
              <div className="card-titulo">Hallazgos e informes rechazados</div>
              <p className="adm-nota">No se pudieron cargar: {pendError}{' '}
                <button type="button" className="adm-enlace" onClick={onReintentarPend}>Reintentar</button></p>
            </div>
          )}
          {hallazgos.length > 0 && (
            <div className="card adm-seccion">
              <div className="card-titulo">Hallazgos por revisar<small>{hallazgos.length}</small></div>
              <p className="adm-nota">Observaciones a las que ningún hallazgo del catálogo aplicó. Revisa si falta uno en CATALOGO_HALLAZGOS.</p>
              {hallazgos.map(h => {
                const k = 'h' + h._filaHoja;
                return (
                  <div key={k} className="adm-pend">
                    <div className="adm-pend-cab">
                      <span className="vc-rad">{h.RADICADO || '—'}</span>
                      <span className="adm-pend-meta">{titleCaseNombre(h.INSPECTOR) || '—'} · {h.FECHA}</span>
                    </div>
                    {textoLargo(k + 'o', h.OBSERVACIONES)}
                    {plegado(k + 'g', 'Ver el texto generado', [
                      ['Conclusiones', h.CONCLUSIONES_GENERADAS, true],
                      ['Recomendaciones', h.RECOMENDACIONES_GENERADAS, true],
                    ])}
                    <div className="adm-pend-acc">
                      <button type="button" className="vc-btn" disabled={busyHall != null}
                        onClick={() => marcar(h, 'DESCARTADO')}>Descartar</button>
                      <button type="button" className="vc-btn vc-btn-cta" disabled={busyHall != null}
                        onClick={() => marcar(h, 'REVISADO')}>{busyHall === h._filaHoja ? 'Guardando…' : 'Revisado'}</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
      </>}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Equipo — tarjetas de carga + panel de la persona
// ═══════════════════════════════════════════════════════════════
// «hace 2 h» / «ayer» / «hace 9 días»: días de calendario, que es lo que se
// promete en pantalla. `dias` alimenta el aviso de inactividad (> 7).
function _actividadRelativa(d, hoy) {
  if (!d) return { texto: 'sin actividad', dias: null };
  const dia = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((dia(hoy) - dia(d)) / 86400000);
  if (dias <= 0) {
    const h = Math.floor((hoy.getTime() - d.getTime()) / 3600000);
    return { texto: h < 1 ? 'hace instantes' : 'hace ' + h + ' h', dias: 0 };
  }
  if (dias === 1) return { texto: 'ayer', dias: 1 };
  return { texto: 'hace ' + dias + ' días', dias: dias };
}

function TabEquipo({ onActivity, usuarios, datos, logDesc, logListo, conPanel, yo, onAbrirReglas, onNavegar, recargarUsuarios }) {
  const [sel, setSel]           = useStateA(null); // nombre de la persona elegida
  const [verInactivos, setVerInactivos] = useStateA(false);
  const [agregando, setAgregando] = useStateA(false);
  // PIN temporal de quien se acaba de agregar: lo muestra su panel una sola vez.
  const [pinRecien, setPinRecien] = useStateA(null); // {nombre, pin, vence}
  const hoy = useMemoA(() => new Date(), []);

  const cargas = useMemoA(() => {
    const m = {};
    (usuarios || []).forEach(u => {
      m[u.nombre] = {
        carga: cargaUsuario(datos, u.nombre, hoy),
        // Sin el log la última actividad saldría vieja: «—» hasta que llegue.
        act: logListo ? _actividadRelativa(ultimaActividad(datos, logDesc, u.nombre), hoy) : { texto: '—', dias: null },
      };
    });
    return m;
  }, [usuarios, datos, logDesc, logListo, hoy]);

  const porDemora = (a, b) => {
    const ca = cargas[a.nombre] || { carga: {} }, cb = cargas[b.nombre] || { carga: {} };
    const da = ca.carga.demoradas || 0, db = cb.carga.demoradas || 0;
    if (db !== da) return db - da;
    const ta = (ca.carga.hacer || 0) + (ca.carga.curso || 0);
    const tb = (cb.carga.hacer || 0) + (cb.carga.curso || 0);
    if (tb !== ta) return tb - ta;
    return String(a.nombre).localeCompare(String(b.nombre), 'es');
  };

  const activos = (usuarios || []).filter(u => u.activo);
  const grupos = [
    { k: 'inspector', rotulo: 'Inspectores',   lista: activos.filter(u => u.rol === 'INSPECTOR').sort(porDemora) },
    { k: 'admin',     rotulo: 'Administración', lista: activos.filter(u => u.rol === 'ADMIN').sort(porDemora) },
    { k: 'sup',       rotulo: 'Supervisión',    lista: activos.filter(u => u.rol === 'SUPERVISOR').sort(porDemora) },
    { k: 'rad',       rotulo: 'Registro de PQR', lista: activos.filter(u => esRadicador(u.rol)).sort(porDemora) },
  ].filter(g => g.lista.length);
  const inactivos = (usuarios || []).filter(u => !u.activo).sort(porDemora);
  const plana = grupos.reduce((a, g) => a.concat(g.lista), []);
  // La barra de cada tarjeta se mide contra quien más visitas abiertas tiene:
  // antes cada una llenaba su ancho y 1 visita se veía igual que 34.
  const maxAbiertas = (usuarios || []).reduce((mx, u) => {
    const c = (cargas[u.nombre] || {}).carga || {};
    return Math.max(mx, (c.hacer || 0) + (c.curso || 0));
  }, 0);

  // Con panel, siempre hay alguien elegido (la primera tarjeta); sin panel,
  // solo después de tocar una («‹ Equipo» vuelve a la lista).
  const elegido = conPanel
    ? ((sel && (usuarios || []).find(u => u.nombre === sel)) || plana[0] || null)
    : ((sel && (usuarios || []).find(u => u.nombre === sel)) || null);

  const tarjeta = (u) => (
    <TarjetaPersona key={u.fila} u={u} info={cargas[u.nombre]} maxAbiertas={maxAbiertas}
      elegida={elegido === u} onElegir={() => setSel(u.nombre)} />
  );

  return (
    <div className="adm-2col">
      {/* En móvil, con una persona elegida el panel reemplaza a la lista. */}
      {(!elegido || conPanel) && (
      <div className="adm-lista">
        {agregando ? (
          <FormNuevoUsuario onCancelar={() => setAgregando(false)} onAgregado={async (r) => {
            setAgregando(false);
            setPinRecien(r.pin ? { nombre: r.nombre, pin: r.pin, vence: r.vence } : null);
            await recargarUsuarios();
            setSel(r.nombre);
          }} />
        ) : (
          <button type="button" className="vc-btn adm-agregar" onClick={() => setAgregando(true)}>
            <Icon.Plus size={14} /> Agregar usuario
          </button>
        )}
        {grupos.map(g => (
          <React.Fragment key={g.k}>
            <div className="mv-grupo">{g.rotulo}<span>{g.lista.length}</span></div>
            {g.lista.map(tarjeta)}
          </React.Fragment>
        ))}
        {inactivos.length > 0 && (
          <>
            <button type="button" className="adm-grupo-btn" aria-expanded={verInactivos}
              onClick={() => setVerInactivos(v => !v)}>Inactivos<span>{inactivos.length}</span></button>
            {verInactivos && inactivos.map(tarjeta)}
          </>
        )}
        {!plana.length && !inactivos.length && (
          <div className="card adm-vacio"><b>Sin usuarios</b><span>No hay personas en USUARIOS.</span></div>
        )}
      </div>
      )}

      {elegido && (conPanel ? (
        <PanelPersona onActivity={onActivity} u={elegido} info={cargas[elegido.nombre]} logDesc={logDesc} conPanel={conPanel}
          yo={yo} onAbrirReglas={onAbrirReglas} onNavegar={onNavegar} recargarUsuarios={recargarUsuarios}
            pinRecien={pinRecien} onPinVisto={() => setPinRecien(null)} />
      ) : (
        <div className="adm-panel-movil">
          <button type="button" className="adm-volver" onClick={() => setSel(null)}
            aria-label="Volver a la lista de Equipo"><Icon.ArrowLeft size={16} /> Equipo</button>
          <PanelPersona onActivity={onActivity} u={elegido} info={cargas[elegido.nombre]} logDesc={logDesc} conPanel={conPanel}
            yo={yo} onAbrirReglas={onAbrirReglas} onNavegar={onNavegar} recargarUsuarios={recargarUsuarios}
            pinRecien={pinRecien} onPinVisto={() => setPinRecien(null)} />
        </div>
      ))}
    </div>
  );
}

function TarjetaPersona({ u, info, maxAbiertas, elegida, onElegir }) {
  const c = (info && info.carga) || { hacer: 0, curso: 0, demoradas: 0, demoradasHacer: 0, demoradasCurso: 0 };
  const act = (info && info.act) || { texto: 'sin actividad', dias: null };
  const abiertas = c.hacer + c.curso;
  // Barra: por hacer sin demora / en curso sin demora / demoradas. Su largo
  // es la carga frente a quien más tiene en el equipo (la pista gris es el
  // máximo). El texto de abajo dice lo mismo con los totales — el color solo
  // no basta.
  const segs = abiertas > 0 ? [
    ['amarillo', Math.max(0, c.hacer - c.demoradasHacer)],
    ['azul',     Math.max(0, c.curso - c.demoradasCurso)],
    ['rojo',     c.demoradas],
  ].filter(s => s[1] > 0) : [];
  // Mínimo visible para que 1 visita no desaparezca frente a 34.
  const largo = abiertas > 0 && maxAbiertas > 0 ? Math.max(4, Math.round(abiertas / maxAbiertas * 100)) : 0;
  const partes = [c.hacer > 0 && c.hacer + ' por hacer', c.curso > 0 && c.curso + ' en curso'].filter(Boolean);
  // Aviso de inactividad: persona activa, inspectora y más de 7 días.
  const aviso = u.activo && u.rol === 'INSPECTOR' && act.dias != null && act.dias > 7;

  return (
    <div className={'adm-tarjeta' + (elegida ? ' sel' : '')} onClick={onElegir}
      role="button" tabIndex={0} aria-current={elegida ? 'true' : undefined}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onElegir(); } }}>
      <div className="adm-t-top">
        <span className="adm-t-nombre">
          {titleCaseNombre(u.nombre)}
          {marcaExcepcionesPermisos(u) && (
            <span className="adm-t-perm" title="Permisos distintos a los de su rol">{marcaExcepcionesPermisos(u)}</span>
          )}
        </span>
        <span className={'adm-t-act' + (aviso ? ' aviso' : '')}>{act.texto}</span>
      </div>
      {segs.length > 0 && (
        <div className="adm-t-pista" aria-hidden="true">
          <div className="adm-t-barra" style={{ width: largo + '%' }}>
            {segs.map(s => <span key={s[0]} className={'adm-t-seg ' + s[0]} style={{ flexGrow: s[1] }} />)}
          </div>
        </div>
      )}
      <div className="adm-t-txt">
        {abiertas > 0 ? (
          <>
            {partes.join(' · ')}
            {c.demoradas > 0 && <>{partes.length ? ' · ' : ''}<b className="adm-t-demora">{c.demoradas} con {DIAS_DEMORA_ADMIN} días o más</b></>}
          </>
        ) : 'Sin visitas abiertas'}
      </div>
    </div>
  );
}

// RADICADOR (2026-12-03): solo busca casos y registra PQR (esRadicador, utils.js).
const _ROL_ADM = { ADMIN: 'Administrador', SUPERVISOR: 'Supervisor', INSPECTOR: 'Inspector', RADICADOR: 'Radicador' };

// Mensaje con el enlace y el PIN temporal para que el admin lo envíe desde su
// WhatsApp o su correo (la app no lo envía: USUARIOS no tiene teléfonos ni
// correos, y así el PIN no queda guardado en ningún servidor). En el celular
// abre el menú de compartir del teléfono; en el computador copia el texto. Si
// ninguna de las dos se puede, muestra el texto para copiarlo a mano.
function CompartirPinTemporal({ nombre, pin, vence }) {
  const [estado, setEstado] = useStateA(''); // '' · 'copiado' · 'manual'
  const tactil = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const puedeCompartir = tactil && typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const texto = mensajePinTemporal({ nombre, pin, vence });

  async function compartir() {
    if (puedeCompartir) {
      try { await navigator.share({ text: texto }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; } // cerró el menú
    }
    try {
      await navigator.clipboard.writeText(texto);
      setEstado('copiado');
    } catch (e) { setEstado('manual'); }
  }

  return (
    <>
      <button type="button" className="vc-btn vc-btn-cta" onClick={compartir}>
        {puedeCompartir ? 'Compartir mensaje' : (estado === 'copiado' ? '✓ Mensaje copiado' : 'Copiar mensaje')}
      </button>
      {estado === 'copiado' && <span className="adm-nota adm-pin-copiado" role="status">Pégalo en WhatsApp o en un correo.</span>}
      {estado === 'manual' && (
        <textarea className="input-campo adm-pin-texto" readOnly value={texto} rows={9}
          aria-label="Mensaje para enviar" onFocus={e => e.target.select()} ref={el => el && el.select()} />
      )}
    </>
  );
}

// Agregar una persona a USUARIOS. El backend normaliza el nombre (mayúsculas,
// sin tildes: es el texto de los chips de visitadores) y rechaza los repetidos.
// «Entra a la app» genera el PIN temporal en la misma llamada; sin marcarla
// queda como funcionario que firma actas y recibe visitas sin entrar.
function FormNuevoUsuario({ onCancelar, onAgregado }) {
  const [nombre, setNombre] = useStateA('');
  const [cargo, setCargo]   = useStateA('');
  const [rol, setRol]       = useStateA('INSPECTOR');
  const [conPin, setConPin] = useStateA(true);
  const [busy, setBusy]     = useStateA(false);
  const [error, setError]   = useStateA('');
  const nombreRef = useRefA(null);
  useEffectA(() => { if (nombreRef.current) nombreRef.current.focus(); }, []);

  const palabras = nombre.trim().split(/\s+/).filter(Boolean).length;
  // Misma regla que _nombreUsuarioNormal del backend, para que se vea antes.
  const comoQueda = nombre.trim().replace(/\s+/g, ' ').toUpperCase()
    .replace(/[ÁÀÄÂ]/g, 'A').replace(/[ÉÈËÊ]/g, 'E').replace(/[ÍÌÏÎ]/g, 'I')
    .replace(/[ÓÒÖÔ]/g, 'O').replace(/[ÚÙÜÛ]/g, 'U');
  const falta = palabras < 2 ? 'Escribe nombre y apellido.'
    : cargo.trim().length < 3 ? 'Escribe el cargo: sale en las actas como firmante.' : '';

  async function enviar(e) {
    e.preventDefault();
    if (busy) return;
    if (falta) { setError(falta); return; }
    setBusy(true); setError('');
    try {
      const r = await agregarUsuario({ nombre, cargo, rol, conPin });
      await onAgregado(r);
    } catch (err) { setError(err.message); setBusy(false); }
  }

  return (
    <form className="card adm-nuevo" onSubmit={enviar} aria-label="Agregar usuario">
      <div className="card-titulo">Agregar usuario</div>
      <div className="input-grupo">
        <label className="input-label" htmlFor="adm-nuevo-nombre">Nombre completo</label>
        <input id="adm-nuevo-nombre" ref={nombreRef} className="input-campo" value={nombre} maxLength={60}
          autoComplete="off" onChange={e => { setNombre(e.target.value); setError(''); }} />
        {comoQueda && <div className="adm-nota">Queda como {comoQueda}</div>}
      </div>
      <div className="input-grupo">
        <label className="input-label" htmlFor="adm-nuevo-cargo">Cargo</label>
        <input id="adm-nuevo-cargo" className="input-campo" value={cargo} maxLength={80}
          placeholder="Como debe salir en las actas" onChange={e => { setCargo(e.target.value); setError(''); }} />
      </div>
      <div className="input-grupo">
        <div className="input-label" id="adm-nuevo-rol">Rol</div>
        <div className="adm-rol" role="radiogroup" aria-labelledby="adm-nuevo-rol">
          {['INSPECTOR', 'SUPERVISOR', 'ADMIN', 'RADICADOR'].map(r => (
            <button key={r} type="button" role="radio" aria-checked={rol === r}
              className={'adm-rol-op' + (rol === r ? ' activo' : '')} onClick={() => setRol(r)}>{_ROL_ADM[r]}</button>
          ))}
        </div>
      </div>
      <label className="adm-nuevo-check">
        <input type="checkbox" checked={conPin} onChange={e => setConPin(e.target.checked)} />
        <span>Entra a la app <em>Se le genera un PIN temporal para dictárselo.</em></span>
      </label>
      {error && <div className="adm-nuevo-error" role="alert">{error}</div>}
      <div className="adm-nuevo-acc">
        <button type="button" className="vc-btn" onClick={onCancelar} disabled={busy}>Cancelar</button>
        <button type="submit" className="vc-btn vc-btn-cta" disabled={busy}>{busy ? 'Agregando…' : 'Agregar'}</button>
      </div>
    </form>
  );
}

// Abre Buscar con el filtro de visitador de esa persona. Mismo mecanismo que
// _irBuscarConEstados de home.jsx: Buscar restaura sus filtros de
// sessionStorage al montar, así que se le deja escrito lo que debe traer.
function _irBuscarConVisitador(nombre, onNavegar) {
  try {
    sessionStorage.setItem('cu_buscar_v2',
      JSON.stringify({ filtrosVisitador: [String(nombre || '').trim().toUpperCase()] }));
  } catch (e) {}
  onNavegar('buscar');
}

// Permisos por persona (2026-12-16): lo que trae su rol más o menos
// excepciones, y «Trabajo» (recibe visitas, inspecciones al lugar), que
// reemplaza la lista fija de inspectores. Sin el catálogo (backend viejo) no
// se pinta. Uno mismo no cambia sus permisos (el servidor lo rechaza), pero sí
// su «Trabajo».
function PermisosPersona({ u, esYo, recargarUsuarios }) {
  const { catalogo, porRol } = catalogoPermisos();
  const delRol = clavesPermiso((porRol || {})[u.rol] || (porRol || {}).INSPECTOR);
  const [editando, setEditando] = useStateA(false);
  const [marcados, setMarcados] = useStateA([]);
  const [busy, setBusy] = useStateA(false);
  const [trabajo, setTrabajo] = useStateA({ recibeVisitas: !!u.recibeVisitas, inspeccionesLugar: !!u.inspeccionesLugar });
  const [busyTrabajo, setBusyTrabajo] = useStateA('');
  useEffectA(() => {
    setEditando(false);
    setTrabajo({ recibeVisitas: !!u.recibeVisitas, inspeccionesLugar: !!u.inspeccionesLugar });
  }, [u.fila, u.recibeVisitas, u.inspeccionesLugar]);
  if (!catalogo || !porRol || !Array.isArray(u.permisos)) return null;

  const grupos = gruposPermisos(catalogo, u.permisos);
  const plan = planPermisosPersona(u.rol, marcados, porRol);
  const despues = permisosEfectivosPersona(u.rol, plan.extra, plan.quitados, porRol, catalogo);
  const resumen = resumenCambioPermisos(u.permisos, despues, catalogo);

  function abrir() { setMarcados(clavesPermiso(u.permisos)); setEditando(true); }
  function alternar(c) {
    // Al quitar «gestionar», mover la carpeta venía incluido: también se quita. Se puede marcar aparte.
    setMarcados(m => m.indexOf(c) < 0 ? m.concat([c])
      : m.filter(x => x !== c && !(c === 'procesosGestionar' && x === 'carpetas')));
  }
  async function guardar() {
    if (busy || !resumen.texto) return;
    setBusy(true);
    try {
      await guardarPermisosUsuario(u.fila, u.nombre, { extra: plan.extra, quitados: plan.quitados });
      setEditando(false);
      await recargarUsuarios();
    } catch (e) { await appAlert(e.message, { tono: 'error', titulo: 'No se guardaron los permisos' }); }
    setBusy(false);
  }
  async function cambiarTrabajo(campo) {
    if (busyTrabajo) return;
    const valor = !trabajo[campo];
    setTrabajo(t => Object.assign({}, t, { [campo]: valor }));
    setBusyTrabajo(campo);
    try {
      await guardarPermisosUsuario(u.fila, u.nombre, { [campo]: valor });
      await recargarUsuarios();
    } catch (e) {
      setTrabajo(t => Object.assign({}, t, { [campo]: !valor }));
      await appAlert(e.message, { tono: 'error', titulo: 'No se guardó' });
    }
    setBusyTrabajo('');
  }

  const nombresGrupos = [];
  catalogo.forEach(p => { if (nombresGrupos.indexOf(p.grupo) < 0) nombresGrupos.push(p.grupo); });

  return (
    <>
      <div className="adm-ajuste">
        <div className="adm-ajuste-rot">Lo que puede hacer</div>
        {!editando && (
          <>
            {grupos.length === 0 && <div className="adm-nota">Solo diligenciar sus visitas.</div>}
            {grupos.map(g => (
              <div key={g.grupo} className="adm-perm-linea"><b>{g.grupo}:</b> {g.nombres.join(' · ')}</div>
            ))}
            {!esYo && (
              <div className="adm-ajuste-val adm-perm-acc">
                <button type="button" className="vc-btn" onClick={abrir}>Cambiar permisos</button>
              </div>
            )}
          </>
        )}
        {editando && (
          <div className="adm-perm-editor">
            {nombresGrupos.map(gr => (
              <fieldset key={gr} className="adm-perm-grupo">
                <legend>{gr}</legend>
                {catalogo.filter(p => p.grupo === gr).map(p => {
                  // Incluido en otro ya marcado (gestionar procesos trae mover la carpeta y ver).
                  const incluidoEn = permisoIncluidoEn(p.clave, marcados);
                  const on = marcados.indexOf(p.clave) >= 0 || !!incluidoEn;
                  const delSuRol = delRol.indexOf(p.clave) >= 0 || !!permisoIncluidoEn(p.clave, delRol);
                  const marca = on && !delSuRol ? 'agregado' : (!on && delSuRol ? 'quitado' : '');
                  return (
                    <label key={p.clave} className="ag-hab">
                      <input type="checkbox" checked={on} disabled={busy || !!incluidoEn}
                        onChange={() => alternar(p.clave)} />
                      <b>{p.nombre}</b>
                      {(incluidoEn || marca) && <span className={'adm-perm-marca ' + (incluidoEn ? 'incluido' : marca)}>{incluidoEn ? 'incluido' : marca}</span>}
                    </label>
                  );
                })}
              </fieldset>
            ))}
            <button type="button" className="adm-enlace" onClick={() => setMarcados(delRol.slice())}>
              Volver a lo del rol ({_ROL_ADM[u.rol] || u.rol})
            </button>
            <div className="adm-perm-resumen" aria-live="polite">{resumen.texto || 'Sin cambios.'}</div>
            <div className="adm-ajuste-val">
              <button type="button" className="vc-btn" onClick={() => setEditando(false)} disabled={busy}>Cancelar</button>
              <button type="button" className="vc-btn vc-btn-cta" onClick={guardar} disabled={busy || !resumen.texto}>
                {busy ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="adm-ajuste">
        <div className="adm-ajuste-rot">Trabajo</div>
        <label className="ag-hab">
          <input type="checkbox" checked={trabajo.recibeVisitas} disabled={!!busyTrabajo}
            onChange={() => cambiarTrabajo('recibeVisitas')} />
          <b>Recibe visitas</b>
        </label>
        <label className="ag-hab">
          <input type="checkbox" checked={trabajo.inspeccionesLugar} disabled={!!busyTrabajo}
            onChange={() => cambiarTrabajo('inspeccionesLugar')} />
          <b>Hace inspecciones al lugar</b>
        </label>
        {busyTrabajo ? <div className="adm-nota" role="status">Guardando…</div>
          : <div className="adm-nota">Quien recibe visitas sale en «Asignar a» y en la Agenda.</div>}
      </div>
    </>
  );
}

function PanelPersona({ onActivity, u, info, logDesc, conPanel, yo, onNavegar, recargarUsuarios, pinRecien, onPinVisto }) {
  const cajaRef = useRefA(null);
  const [busy, setBusy] = useStateA(false);
  // PIN temporal recién generado: se muestra una sola vez y nunca se guarda
  // (ni localStorage, ni log, ni consola). Se borra al cambiar de persona.
  const [pinNuevo, setPinNuevo] = useStateA(null);   // {pin, vence}
  const [busyPin, setBusyPin]   = useStateA(false);
  const [busyRol, setBusyRol]   = useStateA(false);

  // Otra persona: el panel vuelve arriba.
  useEffectA(() => { if (cajaRef.current) cajaRef.current.scrollTop = 0; setPinNuevo(null); }, [u.fila]);
  // El PIN de quien se acaba de agregar llega de TabEquipo: se muestra aquí y
  // se le avisa que ya se vio, para que no vuelva a salir al regresar.
  useEffectA(() => {
    if (pinRecien && pinRecien.nombre === u.nombre) {
      setPinNuevo({ pin: pinRecien.pin, vence: pinRecien.vence });
      if (onPinVisto) onPinVisto();
    }
  }, [u.fila, pinRecien]);

  async function togglear() {
    if (busy) return;
    const nombre = titleCaseNombre(u.nombre);
    if (u.activo) {
      // Visitas abiertas contando las asignadas a futuro: mientras esté
      // inactivo nadie las verá en Mis visitas.
      const c = info.carga;
      const n = c.hacer + c.curso + c.futuras;
      const extra = n > 0
        ? `\n\nTiene ${n} visitas abiertas (${c.hacer} por hacer, ${c.curso} en curso). ` +
          'Mientras esté inactivo nadie las verá en Mis visitas: reasígnalas desde Buscar.'
        : '';
      if (!(await appConfirm(`¿Desactivar a ${nombre}?${extra}`, {
        titulo: 'Desactivar usuario', btnOk: 'Desactivar', peligro: true }))) return;
    } else {
      if (!(await appConfirm(`¿Activar a ${nombre}?`, {
        titulo: 'Activar usuario', btnOk: 'Activar' }))) return;
    }
    setBusy(true);
    try {
      await toggleActivo(u.fila, u.activo ? 'NO' : 'SI');
      await recargarUsuarios();
    } catch (e) { await appAlert('Error: ' + e.message, { tono: 'error', titulo: 'Error' }); }
    setBusy(false);
  }

  // La persona que usa la app: ni su rol ni su PIN temporal se tocan desde
  // aquí (para su PIN está «Cambiar mi PIN» de la cabecera).
  const esYo = String(u.nombre || '').trim().toUpperCase() === String(yo || '').trim().toUpperCase();
  const estadoPin = !u.conPin ? { texto: 'Sin PIN: no entra a la app', tono: '' }
    : (u.pinTemporalVencido || _pinVencidoAdm(u.pinTemporalVence)) ? { texto: 'PIN temporal vencido', tono: 'demora' }
    : u.pinTemporalVence ? { texto: 'PIN temporal pendiente · vence ' + u.pinTemporalVence, tono: 'aviso' }
    : { texto: 'PIN propio', tono: '' };

  async function generarPin() {
    if (busyPin) return;
    const nombre = titleCaseNombre(u.nombre);
    if (!(await appConfirm(`Se genera un PIN temporal para ${nombre}. Su PIN actual deja de funcionar y se ` +
      'cierran sus sesiones abiertas. Vale 72 horas; al entrar tendrá que elegir el suyo.', {
      titulo: 'Generar PIN temporal', btnOk: 'Generar', peligro: true }))) return;
    setBusyPin(true);
    try {
      const r = await generarPinTemporal(u.fila, u.nombre);
      setPinNuevo({ pin: r.pin, vence: r.vence });
      recargarUsuarios();
    } catch (e) { await appAlert(e.message, { tono: 'error', titulo: 'No se generó el PIN' }); }
    setBusyPin(false);
  }

  async function elegirRol(nuevo) {
    if (busyRol || esYo || nuevo === u.rol) return;
    if (!(await appConfirm(`¿Cambiar el rol de ${titleCaseNombre(u.nombre)} de ${_ROL_ADM[u.rol] || u.rol} a ` +
      `${_ROL_ADM[nuevo]}? Los permisos cambian de inmediato; lo que ve en pantalla, cuando vuelva a iniciar sesión.`, {
      titulo: 'Cambiar rol', btnOk: 'Cambiar' }))) return;
    setBusyRol(true);
    try {
      await cambiarRol(u.fila, u.nombre, nuevo);
      await recargarUsuarios();
    } catch (e) { await appAlert(e.message, { tono: 'error', titulo: 'No se cambió el rol' }); }
    setBusyRol(false);
  }

  const iniciales = String(u.nombre || '').trim().split(/\s+/).slice(0, 2)
    .map(t => t.charAt(0).toUpperCase()).join('');
  return (
    <section className="adm-panel" ref={cajaRef} aria-label={'Detalle de ' + titleCaseNombre(u.nombre)}>
      <div className="adm-p-cab">
        <span className="adm-iniciales" aria-hidden="true">{iniciales}</span>
        <div className="adm-p-id">
          <div className="adm-p-nombre">{String(u.nombre || '').toLowerCase()}</div>
          <div className="adm-p-sub">
            {u.cargo && <span>{u.cargo}</span>}
            <span className="adm-p-estado">
              <span className={'ent-dot ' + (u.activo ? 'ed-ok' : 'ed-error')} aria-hidden="true" />
              {u.activo ? 'Activo' : 'Inactivo'}
            </span>
          </div>
        </div>
      </div>

        <div className="adm-p-ajustes">
          <h3 className="mv-sub">Acceso y permisos</h3>

          {/* Rol: el backend no deja cambiar el propio (así siempre queda un admin).
              Cambiarlo pide confirmación (elegirRol). */}
          <div className="adm-ajuste">
            <div className="adm-ajuste-rot" id={'adm-rol-' + u.fila}>Rol</div>
            <div className="adm-rol" role="radiogroup" aria-labelledby={'adm-rol-' + u.fila}>
              {['ADMIN', 'SUPERVISOR', 'INSPECTOR', 'RADICADOR'].map(r => (
                <button key={r} type="button" role="radio" aria-checked={u.rol === r}
                  className={'adm-rol-op' + (u.rol === r ? ' activo' : '')}
                  disabled={esYo || busyRol} onClick={() => elegirRol(r)}>{_ROL_ADM[r]}</button>
              ))}
            </div>
            {esYo && <div className="adm-nota">No puedes cambiar tu propio rol.</div>}
            {busyRol && <div className="adm-nota" role="status">Cambiando el rol…</div>}
          </div>

          <PermisosPersona u={u} esYo={esYo} recargarUsuarios={recargarUsuarios} />

          <div className="adm-ajuste">
            <div className="adm-ajuste-rot">PIN de acceso</div>
            <div className="adm-ajuste-val">
              <b className={estadoPin.tono}>{estadoPin.texto}</b>
              {u.activo && !esYo && (
                <button type="button" className="vc-btn" disabled={busyPin} onClick={generarPin}>
                  {busyPin ? 'Generando…' : 'Generar PIN temporal'}
                </button>
              )}
            </div>
          </div>
          {pinNuevo && (
            <div className="adm-pin-tmp" role="status">
              <div className="adm-pin-dig" aria-label={'PIN temporal ' + pinNuevo.pin.split('').join(' ')}>
                {pinNuevo.pin.split('').map((d, i) => <span key={i} aria-hidden="true">{d}</span>)}
              </div>
              <p>Envíaselo o díctaselo a {titleCaseNombre(u.nombre)}. No se vuelve a mostrar.</p>
              <p className="adm-nota">Vence {pinNuevo.vence}. Al entrar tendrá que elegir el suyo.</p>
              <div className="adm-pin-acc">
                <CompartirPinTemporal nombre={u.nombre} pin={pinNuevo.pin} vence={pinNuevo.vence} />
                <button type="button" className="vc-btn" onClick={() => setPinNuevo(null)}>Listo</button>
              </div>
            </div>
          )}

          {/* Uno mismo no se desactiva: el backend lo rechaza (quedaría sin admin).
              Desactivar pide confirmación y avisa las visitas abiertas (togglear). */}
          {!esYo && (
            <div className="adm-peligro">
              <button type="button" className={'vc-btn adm-btn-estado' + (u.activo ? '' : ' verde')} disabled={busy}
                onClick={togglear}>
                {busy ? (u.activo ? 'Desactivando…' : 'Activando…') : (u.activo ? 'Desactivar usuario…' : 'Activar usuario')}
              </button>
            </div>
          )}
        <footer className="adm-p-pie">
          {onNavegar && (
            <button type="button" className="vc-btn adm-ver-visitas"
              onClick={() => _irBuscarConVisitador(u.nombre, onNavegar)}>
              <Icon.Search size={14} /> Ver sus visitas en Buscar
            </button>
          )}
          {onActivity && <button type="button" className="vc-btn" onClick={() => onActivity(u.nombre)}>Ver actividad</button>}
      </footer>
        </div>
    </section>
  );
}

// ═══════════════════════════════════════════════════════════════
// Actividad — log de auditoría con filtros y búsqueda
// ═══════════════════════════════════════════════════════════════
function TabActividad({ person, clearPerson, log, total }) {
  const [filtro, setFiltro] = useStateA('');
  // Al llegar desde la ficha de una persona, la pantalla vuelve arriba para
  // que se vea «Solo X · Quitar filtro» (la ficha dejaba la vista corrida).
  const raizRef = useRefA(null);
  useEffectA(() => {
    for (let el = raizRef.current; el; el = el.parentElement) if (el.scrollTop) el.scrollTop = 0;
  }, [person]);
  const [q, setQ] = useStateA('');
  const [limite, setLimite] = useStateA(200);

  const filas = useMemoA(() => (log || []).slice(1).reverse().filter(f => !person || String(f[1]).trim().toUpperCase() === person.trim().toUpperCase()), [log, person]); // más nueva primero
  const _norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const qn = _norm(q.trim());
  const cat = (f) => categoriaLog(f[1], f[2]);

  const conteo = useMemoA(() => {
    const c = { '': filas.length, accesos: 0, visitas: 0, seguridad: 0, sistema: 0, otros: 0 };
    filas.forEach(f => { c[cat(f)]++; });
    return c;
  }, [filas]);

  const filtradas = filas.filter(f =>
    (!filtro || cat(f) === filtro) &&
    (!qn || _norm(f[2]).indexOf(qn) !== -1 || _norm(f[1]).indexOf(qn) !== -1 ||
      _norm(describirLog(f[2]).texto).indexOf(qn) !== -1));
  const visibles = filtradas.slice(0, limite);

  // Rótulo de día: «Hoy», «Ayer» o dd/mm/aaaa.
  const hoy = useMemoA(() => new Date(), []);
  const diaDe = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const HOY_MS = diaDe(hoy), AYER_MS = HOY_MS - 86400000;
  const hhmm = (d) => d ? String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') : '';

  const dias = [];
  visibles.forEach(f => {
    const d = parsearFechaHora(f[0]);
    const k = d ? diaDe(d) : 'sin-fecha';
    let g = dias[dias.length - 1];
    if (!g || g.k !== k) {
      g = { k, rotulo: !d ? 'Sin fecha' : (k === HOY_MS ? 'Hoy' : k === AYER_MS ? 'Ayer' : formatearFecha(d)), items: [] };
      dias.push(g);
    }
    g.items.push({ f, d });
  });

  return (
    <div className="adm-actividad" ref={raizRef}>
      {person && <button type="button" className="vc-btn adm-filtro-persona" onClick={clearPerson}>Solo {titleCaseNombre(person)} · Quitar filtro</button>}
      <input className="adm-buscar" type="search" value={q} placeholder="Buscar en la acción o el usuario…"
        aria-label="Buscar en la actividad"
        onChange={e => { setQ(e.target.value); setLimite(200); }} />

      <div className="sv-chips adm-chips" role="group" aria-label="Filtrar por categoría">
        {[['', 'Todas'], ['accesos', 'Accesos'], ['visitas', 'Visitas'],
          ['seguridad', 'Seguridad'], ['sistema', 'Sistema'], ['otros', 'Otros'],
        ].filter(cc => conteo[cc[0]] > 0).map(cc => (
          <button key={cc[0]} type="button" aria-pressed={filtro === cc[0]}
            className={'sv-chip' + (filtro === cc[0] ? ' activo' : '')}
            onClick={() => { setFiltro(cc[0]); setLimite(200); }}>{cc[1]} {conteo[cc[0]]}</button>
        ))}
      </div>

      {visibles.length === 0 && <div className="card adm-vacio"><b>Sin registros</b><span>Ninguna fila del log coincide.</span></div>}

      {dias.map(g => (
        <React.Fragment key={g.k}>
          <div className="mv-grupo">{g.rotulo}<span>{g.items.length}</span></div>
          {g.items.map(({ f, d }, i) => {
            const dsc = describirLog(f[2]);
            return (
              <div key={i} className={'adm-log-fila' + (cat(f) === 'seguridad' ? ' seg' : '')}>
                <div className="adm-log-acc">{dsc.texto || '—'}</div>
                <div className="adm-log-meta">
                  {titleCaseNombre(f[1]) || 'Sistema'}{d ? ' · ' + hhmm(d) : ''}{dsc.detalle ? ' · ' + dsc.detalle : ''}
                </div>
                <details className="adm-log-tec"><summary>Detalle técnico</summary>{f[2]}</details>
              </div>
            );
          })}
        </React.Fragment>
      ))}

      {total > filas.length && (
        <p className="adm-nota adm-log-pie">Se muestran los últimos {filas.length} de {total} registros.</p>
      )}
      {filtradas.length > limite && (
        <button type="button" className="vc-btn adm-mas"
          onClick={() => setLimite(l => l + 200)}>
          Mostrar más <span>({visibles.length} de {filtradas.length})</span>
        </button>
      )}
    </div>
  );
}

window.AdminScreen = AdminScreen;
