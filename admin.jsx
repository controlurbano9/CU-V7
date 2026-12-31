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
  // Al día no se cuenta la clave, sino lo que importa: cuándo bajaron las PQR por última vez.
  const alDia = !a.alerta && estado.resultado === 'ok' && !!estado.ultimaCompleta;

  return (
    <section className={'card ges' + (a.alerta ? ' ges-alerta' : '')} aria-label="Gestor documental">
      <div className="ges-txt" role={a.alerta ? 'alert' : undefined}>{alDia ? <><b>Descarga de PQR al día.</b><span>Última: {formatearFechaHora(new Date(estado.ultimaCompleta))}</span></> : <><b>Gestor documental</b><span>{a.texto}</span></>}</div>
      {!abierto && a.boton && <button type="button" className={'vc-btn' + (a.alerta ? ' vc-btn-cta' : '')} onClick={abrir}>{a.boton === 'Cambiar la clave' ? 'Cambiar la clave del gestor' : a.boton}</button>}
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
            <button type="submit" className="vc-btn vc-btn-cta" disabled={busy} aria-busy={busy || undefined}>{busy ? 'Guardando…' : 'Guardar'}</button>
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

// El panel de Equipo existe desde este ancho: mismo corte que .adm-fija en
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
// onNavegar (app.jsx): para abrir Buscar con el filtro de una persona.
// Las tres lecturas de Administración y lo que necesita cada pestaña.
const ADM_FUENTES = {
  us:  { que: 'el equipo',     error: 'No se pudo cargar el equipo.' },
  vis: { que: 'las visitas',   error: 'No se pudieron cargar las visitas.' },
  log: { que: 'la actividad',  error: 'No se pudo cargar la actividad.' },
};
const ADM_REQUIERE = { equipo: ['us', 'vis'], bandeja: ['vis'], evidencias: ['vis'], actividad: ['log'] };

function AdminScreen({ usuario, onNavegar }) {
  const esAdmin = usuario.rol === 'ADMIN';
  const canManage = puede('administrar', usuario);
  const [person, setPerson] = useSitio('adm_persona', '');
  const [selectedTab, setTab] = useSitio('adm_pestana', 'equipo');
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
  // Con un cambio de acceso a medias, Equipo pregunta antes de dejar la pestaña.
  async function irA(k) {
    if (k === tab) return;
    if (tab === 'equipo' && typeof window._cuGuardSalir === 'function' && !(await window._cuGuardSalir())) return;
    setPerson(''); setTab(k);
  }
  const requiere = ADM_REQUIERE[tab] || [];
  const fallida = requiere.find(k => fuentes[k] !== 'cargando' && fuentes[k] !== 'ok');
  const esperando = requiere.filter(k => fuentes[k] === 'cargando');
  const escalon = useEscalera(esperando.length > 0);

  if (!esAdmin && !canManage) {
    return <div className="card" style={{ margin: 16 }}>Acceso restringido.</div>;
  }

  const pestanas = [
    ['bandeja', <span>Bandeja{nBandeja > 0 && <small>{nBandeja}</small>}</span>],
    ['equipo', 'Equipo'], ['evidencias', 'Evidencias'], ['actividad', 'Actividad'],
  ].filter(p => p[0] === 'equipo' ? esAdmin : canManage);
  return (
    <div className={'pantalla activa pad-bottom adm ds' + (conPanel && tab === 'equipo' ? ' adm-fija' : '')}>
      {/* Misma cabecera que Procesos y Audiencias: título grande y las pestañas al lado. */}
      <header className="ds-cab">
        <h1>Administración</h1>
        {pestanas.length > 1 && <SegmentoAdm tabs etiqueta="Secciones de administración" clase="tabs" opciones={pestanas} valor={tab} onElegir={irA} />}
      </header>

      {fallida && <ErrorCarga titulo={ADM_FUENTES[fallida].error} detalle={fuentes[fallida]} onReintentar={() => cargarFuente(fallida)} />}
      {!fallida && esperando.length > 0 && (
        <div aria-busy="true">
          <AvisoEspera escalon={escalon} que={esperando.map(k => ADM_FUENTES[k].que).join(' y ')} />
          <Esqueleto tipo="bloque" n={3} />
        </div>
      )}

      {!fallida && !esperando.length && (
        tab === 'bandeja'    ? <TabBandeja esAdmin={esAdmin} canComplete={puede('completar', usuario)} vig={vig} recargarVisitas={recargarVisitas}
          logDesc={logDesc} estadoLog={fuentes.log} onReintentarLog={() => cargarFuente('log')}
          pend={pend} pendError={pendError} onReintentarPend={cargarPendientes}
          onQuitarHallazgo={(fh) => setPend(p => p && Object.assign({}, p, {
            hallazgos: p.hallazgos.filter(h => h._filaHoja !== fh) }))} /> :
        tab === 'actividad'  ? <TabActividad person={person} setPerson={setPerson} log={log} total={logTotal} /> :
        // Reporte mensual de evidencias (reporte-evidencias.jsx, 2026-11-04).
        tab === 'evidencias' ? <TabEvidencias visitas={visitas} /> :
        <TabEquipo onActivity={canManage ? async name => { if (await window._cuGuardSalir()) { setPerson(name); setTab('actividad'); } } : null}
          usuarios={usuarios} datos={visitas} logDesc={logDesc} logListo={canManage && fuentes.log === 'ok'} conPanel={conPanel}
          yo={usuario.usuario} onNavegar={veTodasLasVisitas(usuario) ? onNavegar : null} recargarUsuarios={recargarUsuarios} />
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Bandeja — oficios de vigilancia por grupo + guardados bloqueados
// ═══════════════════════════════════════════════════════════════
function TabBandeja({ esAdmin, canComplete, vig, logDesc, estadoLog, onReintentarLog, recargarVisitas, pend, pendError, onReintentarPend, onQuitarHallazgo }) {
  const [busyFila, setBusyFila] = useStateA(null);
  const [busyHall, setBusyHall] = useStateA(null);   // { fila, estado } del hallazgo que se marca: «Guardando…» solo en el botón tocado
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
      await appAlert(textoFallo('No se generó la solicitud', e), { tono: 'error', titulo: tituloFallo('Error', e) });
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
    setBusyHall({ fila: h._filaHoja, estado });
    try {
      await marcarHallazgoRevisado(h._filaHoja, h.RADICADO, estado);
      onQuitarHallazgo(h._filaHoja);
    } catch (e) {
      await appAlert(e.message, { tono: 'error', titulo: tituloFallo('No se pudo marcar el hallazgo', e) });
    }
    setBusyHall(null);
  }

  // Texto largo recortado a 3 líneas; lo que propuso el informe, plegado.
  const plegables = (k, texto, bloques) => {
    const llenos = bloques.filter(b => b[1]);
    const largo = String(texto || '').length > 180;
    return (
      <>
        {texto != null && <p className={'adm-x' + (abiertos[k + 't'] ? '' : ' corto')}>{texto || '—'}</p>}
        {(largo || llenos.length > 0) && (
          <div className="adm-x-acc">
            {largo && <button type="button" className="adm-enlace" aria-expanded={!!abiertos[k + 't']} onClick={() => alternar(k + 't')}>{abiertos[k + 't'] ? 'Ver menos' : 'Ver el texto completo'}</button>}
            {llenos.length > 0 && <button type="button" className="adm-enlace" aria-expanded={!!abiertos[k + 'g']} onClick={() => alternar(k + 'g')}>{abiertos[k + 'g'] ? 'Ocultar el informe' : 'Ver lo que decía el informe'}</button>}
          </div>
        )}
        {abiertos[k + 'g'] && (
          <div className="adm-x-inf">
            {llenos.map(b => (
              <React.Fragment key={b[0]}><b>{b[0]}</b>
                {b[2] ? <ul>{partes(b[1]).map((x, i) => <li key={i}>{x}</li>)}</ul> : <p>{b[1]}</p>}
              </React.Fragment>
            ))}
          </div>
        )}
      </>
    );
  };
  const oficio = (f, boton, nota, conRegenerar) => (
    <div key={f._idx} className="adm-it">
      <div>
        {/* El oficio se pide por la orden de policía: es lo que identifica la fila. */}
        <b>Orden {ordenPoliciaDe(f)} · {direccionVisible(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '') || 'Sin dirección'}
          {(f['BARRIO/VEREDA'] || f['BARRIO']) && ' · ' + nombrePropio(f['BARRIO/VEREDA'] || f['BARRIO'])}</b>
        <small>{['Radicado ' + (f['RADICADO'] || '—'), 'visita del ' + (formatearFecha(f['FECHA DE VISITA']) || '—'), nota].filter(Boolean).join(' · ')}</small>
      </div>
      <div className="adm-it-acc">
        {boton}
        {canComplete && conRegenerar && (
          <button type="button" className="adm-enlace" onClick={() => generar(f)} disabled={busyFila != null} aria-busy={busyFila === f._idx || undefined}>{busyFila === f._idx ? 'Generando…' : 'Generar otra vez'}</button>
        )}
      </div>
    </div>
  );

  const [historyOpen, setHistoryOpen] = useStateA(false);
  const pendingCount = vig.porGenerar.length + vig.faltaOrden.length + hallazgos.length;
  return (
    <div className="adm-hoja adm-bandeja">
      <SegmentoAdm etiqueta="Bandeja" valor={historyOpen} onElegir={setHistoryOpen} opciones={[[false, 'Por resolver'], [true, 'Antecedentes']]} />
      {historyOpen ? <>
        {estadoLog === 'cargando' && <p className="adm-vacio" role="status">Leyendo los antecedentes…</p>}
        {estadoLog !== 'cargando' && estadoLog !== 'ok' && <p className="adm-vacio" role="alert">No se pudieron leer los guardados evitados. <button type="button" className="adm-enlace" onClick={onReintentarLog}>Reintentar</button></p>}
        {pendError && <p className="adm-vacio" role="alert">No se pudieron leer los informes devueltos. <button type="button" className="adm-enlace" onClick={onReintentarPend}>Reintentar</button></p>}
        {rechazados.length > 0 && (
          <section className="adm-caja"><h2>Informes devueltos por la verificación <small>últimos 30 días</small></h2>
            {rechazados.map(r => (
              <div key={r._filaHoja} className="adm-it"><div>
                <small>Radicado {r.RADICADO || '—'} · {titleCaseNombre(r.INSPECTOR) || '—'} · {r.FECHA}</small>
                {partes(r.PROBLEMAS).map((x, i) => <p key={i} className="adm-x">{x}</p>)}
                {plegables('r' + r._filaHoja, null, [['Antecedentes', r.ANTECEDENTES_GENERADOS, false],
                  ['Conclusiones', r.CONCLUSIONES_GENERADAS, true], ['Recomendaciones', r.RECOMENDACIONES_GENERADAS, true]])}
              </div></div>
            ))}
          </section>
        )}
        {bloqueadas.length > 0 && (
          <section className="adm-caja"><h2>Guardados que se evitaron <small>últimos 7 días</small></h2>
            {bloqueadas.map((f, i) => {
              const d = describirLog(f[2]);
              return <div key={i} className="adm-it"><div><b>{d.texto}</b>
                <small>{[d.detalle, titleCaseNombre(f[1]) || 'Sistema', formatearFechaHora(f[0])].filter(Boolean).join(' · ')}</small></div></div>;
            })}
          </section>
        )}
        {vig.listos.length > 0 && (
          <section className="adm-caja"><h2>Oficios de vigilancia listos</h2>
            {(abiertos.listos ? vig.listos : vig.listos.slice(0, 5)).map(f => oficio(f,
              <a className="vc-btn" href={f['LINK_SOLICITUD_PDF']} target="_blank" rel="noopener noreferrer">Abrir PDF</a>, '', true))}
            {vig.listos.length > 5 && <button type="button" className="adm-enlace" aria-expanded={!!abiertos.listos} onClick={() => alternar('listos')}>{abiertos.listos ? 'Ver menos' : 'Ver los ' + vig.listos.length}</button>}
          </section>
        )}
        {estadoLog === 'ok' && pend && !rechazados.length && !bloqueadas.length && !vig.listos.length && <p className="adm-vacio">No hay antecedentes.</p>}
      </> : <>
        {vig.porGenerar.length + vig.faltaOrden.length > 0 && (
          <section className="adm-caja"><h2>Oficios de vigilancia</h2>
            {vig.porGenerar.map(f => oficio(f, canComplete && (
              <button type="button" className="vc-btn" onClick={() => generar(f)} disabled={busyFila != null} aria-busy={busyFila === f._idx || undefined}>{busyFila === f._idx ? 'Generando…' : 'Generar oficio'}</button>), '', false))}
            {vig.faltaOrden.map(f => oficio(f,
              <a className="vc-btn" href={f['LINK_SOLICITUD_VIGILANCIA']} target="_blank" rel="noopener noreferrer">Abrir oficio</a>, 'oficio hecho, falta escanear la orden', true))}
          </section>
        )}
        {hallazgos.length > 0 && (
          <section className="adm-caja"><h2>Observaciones sin hallazgo en el catálogo</h2>
            {hallazgos.map(h => (
              <div key={h._filaHoja} className="adm-it">
                <div><small>Radicado {h.RADICADO || '—'} · {titleCaseNombre(h.INSPECTOR) || '—'} · {h.FECHA}</small>
                  {plegables('h' + h._filaHoja, h.OBSERVACIONES || '', [['Conclusiones', h.CONCLUSIONES_GENERADAS, true], ['Recomendaciones', h.RECOMENDACIONES_GENERADAS, true]])}</div>
                <div className="adm-it-acc">
                  <button type="button" className="vc-btn" disabled={busyHall != null} onClick={() => marcar(h, 'DESCARTADO')} aria-busy={(busyHall && busyHall.fila === h._filaHoja && busyHall.estado === 'DESCARTADO') || undefined}>{busyHall && busyHall.fila === h._filaHoja && busyHall.estado === 'DESCARTADO' ? 'Guardando…' : 'No hace falta'}</button>
                  <button type="button" className="vc-btn" disabled={busyHall != null} onClick={() => marcar(h, 'REVISADO')} aria-busy={(busyHall && busyHall.fila === h._filaHoja && busyHall.estado === 'REVISADO') || undefined}>{busyHall && busyHall.fila === h._filaHoja && busyHall.estado === 'REVISADO' ? 'Guardando…' : 'Ya lo agregué'}</button>
                </div>
              </div>
            ))}
          </section>
        )}
        {pendError ? <p className="adm-vacio" role="alert">No se pudieron leer las observaciones por revisar. <button type="button" className="adm-enlace" onClick={onReintentarPend}>Reintentar</button></p>
          : !pend ? <p className="adm-vacio" role="status">Leyendo las observaciones por revisar…</p>
          : !pendingCount && <p className="adm-vacio">No hay nada por resolver.</p>}
        {esAdmin && <GestorAcceso />}
      </>}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Equipo — la lista y la ficha de la persona (rediseño 2026-12-23)
// ═══════════════════════════════════════════════════════════════
// «hace 2 h» / «ayer» / «hace 9 días»: días de calendario.
function _actividadRelativa(d, hoy) {
  if (!d) return 'sin actividad registrada';
  const dia = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((dia(hoy) - dia(d)) / 86400000);
  if (dias <= 0) {
    const h = Math.floor((hoy.getTime() - d.getTime()) / 3600000);
    return h < 1 ? 'hace instantes' : 'hace ' + h + ' h';
  }
  return dias === 1 ? 'ayer' : 'hace ' + dias + ' días';
}

// RADICADOR (2026-12-03): solo busca casos y registra PQR (esRadicador, utils.js).
const _ROL_ADM = { INSPECTOR: 'Inspector', SUPERVISOR: 'Supervisor', ADMIN: 'Administrador', RADICADOR: 'Radicador' };

// Una opción entre varias (rol, nivel de Procesos, pestañas). En las pestañas la
// flecha cambia de una vez; en las opciones solo mueve el foco y elige Espacio,
// Enter o el toque: pasar por un rol borraba los permisos marcados a mano
// (revisión 2026-12-30). Tocar la ya elegida no hace nada.
function SegmentoAdm({ opciones, valor, onElegir, etiqueta, disabled, clase, tabs }) {
  const ref = useRefA(null);
  function tecla(e) {
    const paso = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!paso || disabled) return;
    e.preventDefault();
    const botones = Array.from(ref.current.children);
    const i = (botones.indexOf(document.activeElement) + paso + opciones.length) % opciones.length;
    if (tabs) onElegir(opciones[i][0]);
    const b = botones[i];
    if (b) b.focus();
  }
  return (
    <div className={'adm-segm' + (clase ? ' ' + clase : '')} ref={ref} role={tabs ? 'tablist' : 'radiogroup'} aria-label={etiqueta} onKeyDown={tecla}>
      {opciones.map(o => {
        const on = o[0] === valor;
        return (
          <button key={o[0]} type="button" role={tabs ? 'tab' : 'radio'} tabIndex={on ? 0 : -1} disabled={disabled}
            {...(tabs ? { 'aria-selected': on } : { 'aria-checked': on })} onClick={() => { if (!on) onElegir(o[0]); }}>{o[1]}</button>
        );
      })}
    </div>
  );
}

function TabEquipo({ onActivity, usuarios, datos, logDesc, logListo, conPanel, yo, onNavegar, recargarUsuarios }) {
  const [sel, setSel] = useSitio('adm_sel', null);          // nombre de la persona elegida
  const [verInactivos, setVerInactivos] = useStateA(false);
  const [edita, setEdita] = useStateA(null);      // «Cambiar acceso»: {rol, marcados}
  const [audi, setAudi] = useStateA(null);        // «Hace audiencias»: {hace, nombre, horario, desde, crear, eliminar}
  const [nuevo, setNuevo] = useStateA(null);      // «Agregar usuario»: {nombre, cargo, rol, conPin}
  // Salir con cambios sin guardar: el pie de la ficha pregunta. Guarda la
  // respuesta pendiente de quien pidió salir (otra persona, otra pestaña, el menú).
  const [salida, setSalida] = useStateA(null);
  // PIN temporal recién generado: se muestra una sola vez y nunca se guarda
  // (ni localStorage, ni log, ni consola). Se borra al cambiar de persona.
  const [pinNuevo, setPinNuevo] = useStateA(null); // {nombre, pin, vence}
  const hoy = useMemoA(() => new Date(), []);
  const { catalogo, porRol } = catalogoPermisos();

  const cargas = useMemoA(() => {
    const m = {};
    (usuarios || []).forEach(u => { m[u.nombre] = cargaUsuario(datos, u.nombre, hoy); });
    return m;
  }, [usuarios, datos, hoy]);

  const porDemora = (a, b) => {
    const ca = cargas[a.nombre], cb = cargas[b.nombre];
    return (cb.demoradas - ca.demoradas) || ((cb.hacer + cb.curso) - (ca.hacer + ca.curso)) ||
      String(a.nombre).localeCompare(String(b.nombre), 'es');
  };
  const activos = (usuarios || []).filter(u => u.activo);
  const grupos = [['Inspectores', 'INSPECTOR'], ['Administración', 'ADMIN'], ['Supervisión', 'SUPERVISOR'], ['Registro y archivo', 'RADICADOR']]
    .map(g => ({ rotulo: g[0], lista: activos.filter(u => u.rol === g[1]).sort(porDemora) })).filter(g => g.lista.length);
  const inactivos = (usuarios || []).filter(u => !u.activo).sort(porDemora);

  // Con panel siempre hay alguien elegido (la primera de la lista); sin panel,
  // solo después de tocar una («‹ Equipo» vuelve a la lista).
  const elegido = (sel && (usuarios || []).find(u => u.nombre === sel)) || (conPanel && grupos.length ? grupos[0].lista[0] : null);

  const plan = edita && elegido ? planPermisosPersona(edita.rol, edita.marcados, porRol) : null;
  const despues = plan ? permisosEfectivosPersona(edita.rol, plan.extra, plan.quitados, porRol, catalogo) : null;
  const obtiene = plan ? permisosDeMas(despues, elegido.permisos) : [];
  const pierde = plan ? permisosDeMas(elegido.permisos, despues) : [];
  // Sin `pestanasQuitadas` el servidor es anterior: no se ofrecen pestañas (agregaría el permiso y abriría las demás).
  const quitadas = edita && elegido && Array.isArray(elegido.pestanasQuitadas) ? quitadasParaGuardar(edita, porRol, catalogo) : null;
  const cambioPestanas = !!quitadas && quitadas.join() !== quitadasParaGuardar({ rol: elegido.rol, marcados: elegido.permisos, quitadas: elegido.pestanasQuitadas }, porRol, catalogo).join();
  const cambioAcceso = !!plan && (edita.rol !== elegido.rol || obtiene.length + pierde.length > 0 || cambioPestanas);
  const sucio = nuevo ? !!(nuevo.nombre.trim() || nuevo.cargo.trim()) : audi && elegido ? audienciasCambio(elegido, audi) : cambioAcceso;

  const cerrarEdicion = () => { setEdita(null); setAudi(null); setNuevo(null); };
  function puedeSalir() {
    if (!sucio) { cerrarEdicion(); return Promise.resolve(true); }
    if (salida) salida(false);
    return new Promise(ok => setSalida(() => ok));
  }
  function responder(si) {
    const ok = salida;
    setSalida(null);
    if (si) cerrarEdicion();
    if (ok) ok(si);
  }
  // app.jsx y las pestañas de Administración preguntan aquí antes de salir.
  const salirRef = useRefA(null);
  salirRef.current = puedeSalir;
  const sucioRef = useRefA(false);
  sucioRef.current = !!sucio;
  useEffectA(() => {
    window._cuGuardSalir = () => salirRef.current();
    window._cuGuardSalir.sucia = () => sucioRef.current;
    return () => { delete window._cuGuardSalir; };
  }, []);

  async function elegir(nombre) {
    if (!(await puedeSalir())) return;
    setPinNuevo(null);
    setSel(nombre);
  }
  async function agregar() {
    if (nuevo || !(await puedeSalir())) return;
    setPinNuevo(null);
    setNuevo({ nombre: '', cargo: '', rol: 'INSPECTOR', conPin: true });
  }

  const pieSalir = salida && (
    <div className="adm-pie adm-pie-aviso" role="alert">
      <p><b>Hay cambios sin guardar.</b></p>
      <button type="button" className="vc-btn" onClick={() => responder(true)}>Descartar cambios</button>
      <button type="button" className="vc-btn vc-btn-cta" autoFocus onClick={() => responder(false)}>Seguir editando</button>
    </div>
  );
  const fila = (u) => <FilaPersona key={u.fila} u={u} c={cargas[u.nombre]} elegida={!nuevo && elegido === u}
    porRol={porRol} catalogo={catalogo} onElegir={() => elegir(u.nombre)} />;
  const enDetalle = !conPanel && (elegido || nuevo);

  return (
    <div className="adm-eq">
      {!enDetalle && (
        <div className="adm-eq-lista">
          <button type="button" className="vc-btn" onClick={agregar}><Icon.Plus size={14} /> Agregar usuario</button>
          <div className="adm-gente">
            {grupos.map(g => (
              <React.Fragment key={g.rotulo}>
                <h2 className="adm-gente-g">{g.rotulo}</h2>
                {g.lista.map(fila)}
              </React.Fragment>
            ))}
            {inactivos.length > 0 && (
              <button type="button" className="adm-enlace" aria-expanded={verInactivos} onClick={() => setVerInactivos(v => !v)}>
                {verInactivos ? 'Ocultar' : 'Ver'} inactivos ({inactivos.length})
              </button>
            )}
            {verInactivos && inactivos.map(fila)}
            {!grupos.length && !inactivos.length && <p className="adm-vacio">No hay usuarios.</p>}
          </div>
        </div>
      )}
      {(conPanel || enDetalle) && (
        <section className="adm-ficha" aria-label={nuevo ? 'Agregar usuario' : elegido ? 'Ficha de ' + titleCaseNombre(elegido.nombre) : 'Ficha'}>
          {enDetalle && (
            <button type="button" className="adm-volver" onClick={async () => {
              const deEdicion = !!(edita || audi);
              if (await puedeSalir()) { if (!deEdicion) { setSel(null); setPinNuevo(null); } }
            }}><Icon.ArrowLeft size={16} /> {edita || audi ? titleCaseNombre(elegido.nombre) : 'Equipo'}</button>
          )}
          {nuevo ? (
            <NuevoUsuario v={nuevo} onCambiar={x => setNuevo(n => Object.assign({}, n, x))} pieSalir={pieSalir} onCancelar={() => setNuevo(null)}
              onAgregado={async (r) => {
                await recargarUsuarios();
                setPinNuevo(r.pin ? { nombre: r.nombre, pin: r.pin, vence: r.vence } : null);
                setNuevo(null); setSel(r.nombre);
              }} />
          ) : elegido && audi ? (
            <AudienciasPersona key={elegido.fila} u={elegido} v={audi} setV={setAudi} pieSalir={pieSalir}
              onListo={async (guardo) => { if (guardo) await recargarUsuarios(); setAudi(null); }} />
          ) : elegido && edita ? (
            <AccesoPersona key={elegido.fila} u={elegido} edita={edita} setEdita={setEdita} plan={plan} despues={despues} quitadas={quitadas}
              obtiene={obtiene} pierde={pierde} cambio={cambioAcceso} porRol={porRol} catalogo={catalogo} pieSalir={pieSalir}
              onListo={async (guardo) => { if (guardo) await recargarUsuarios(); setEdita(null); }} />
          ) : elegido ? (
            <FichaPersona key={elegido.fila} u={elegido} c={cargas[elegido.nombre]} porRol={porRol} catalogo={catalogo}
              actividad={logListo ? _actividadRelativa(ultimaActividad(datos, logDesc, elegido.nombre), hoy) : ''}
              esYo={String(elegido.nombre || '').trim().toUpperCase() === String(yo || '').trim().toUpperCase()}
              onActivity={onActivity} onNavegar={onNavegar} recargarUsuarios={recargarUsuarios}
              pinNuevo={pinNuevo && pinNuevo.nombre === elegido.nombre ? pinNuevo : null} setPinNuevo={setPinNuevo}
              onCambiarAcceso={() => { setPinNuevo(null); setSel(elegido.nombre); setEdita({ rol: elegido.rol, marcados: clavesPermiso(elegido.permisos), quitadas: clavesPermiso(elegido.pestanasQuitadas), porPestana: [] }); }}
              onCambiarAudiencias={() => { setPinNuevo(null); setSel(elegido.nombre); setAudi(audienciasParaEditar(elegido)); }} />
          ) : null}
        </section>
      )}
    </div>
  );
}

function _pinPersona(u) {
  if (!u.conPin) return { texto: 'Sin PIN: no entra a la app', corto: 'Sin PIN: no entra a la app' };
  if (u.pinTemporalVencido || _pinVencidoAdm(u.pinTemporalVence)) return { texto: 'PIN temporal vencido', detalle: 'No entró a tiempo: genera otro.', corto: 'PIN temporal vencido', tono: 'demora' };
  if (u.pinTemporalVence) return { texto: 'PIN temporal sin usar', detalle: 'Vence el ' + u.pinTemporalVence, corto: 'PIN temporal sin usar' };
  return { texto: 'PIN propio', corto: '' };
}

function FilaPersona({ u, c, elegida, porRol, catalogo, onElegir }) {
  const partes = [c.hacer > 0 && c.hacer + ' por hacer', c.curso > 0 && c.curso + ' en curso'].filter(Boolean);
  const difs = catalogo && porRol && Array.isArray(u.permisos) ? diferenciasAcceso(u, porRol, catalogo) : [];
  return (
    <button type="button" className={'adm-per' + (u.activo ? '' : ' inactiva')} aria-current={elegida ? 'true' : undefined} onClick={onElegir}>
      <b>{titleCaseNombre(u.nombre)}</b>
      {c.demoradas > 0 && <span className="adm-per-at">{c.demoradas} {c.demoradas === 1 ? 'atrasada' : 'atrasadas'}</span>}
      <span className="adm-per-l">{partes.length ? partes.join(' · ') : (u.activo && _pinPersona(u).corto) || difs[0] || u.cargo || 'Sin visitas'}</span>
    </button>
  );
}

function FichaPersona({ u, c, porRol, catalogo, actividad, esYo, onActivity, onNavegar, recargarUsuarios, pinNuevo, setPinNuevo, onCambiarAcceso, onCambiarAudiencias }) {
  const [busy, setBusy] = useStateA('');   // '' · 'pin' · 'cuenta' · 'recibeVisitas' · 'inspeccionesLugar'
  const [trabajo, setTrabajo] = useStateA({ recibeVisitas: !!u.recibeVisitas, inspeccionesLugar: !!u.inspeccionesLugar });
  useEffectA(() => setTrabajo({ recibeVisitas: !!u.recibeVisitas, inspeccionesLugar: !!u.inspeccionesLugar }), [u.recibeVisitas, u.inspeccionesLugar]);
  const conPermisos = !!(catalogo && porRol && Array.isArray(u.permisos));
  const difs = conPermisos ? diferenciasAcceso(u, porRol, catalogo) : [];
  const abiertas = c.hacer + c.curso + c.futuras;
  const nombre = titleCaseNombre(u.nombre);
  const pin = _pinPersona(u);

  async function cambiarTrabajo(campo) {
    if (busy) return;
    const valor = !trabajo[campo];
    setTrabajo(t => Object.assign({}, t, { [campo]: valor }));
    setBusy(campo);
    try {
      await guardarPermisosUsuario(u.fila, u.nombre, { [campo]: valor });
      await recargarUsuarios();
    } catch (e) {
      setTrabajo(t => Object.assign({}, t, { [campo]: !valor }));
      await appAlert(e.message, { tono: 'error', titulo: tituloFallo('No se guardó', e) });
    }
    setBusy('');
  }
  async function generarPin() {
    if (busy) return;
    if (!(await appConfirm(`Se genera un PIN temporal para ${nombre}. Su PIN actual deja de funcionar y se ` +
      'cierran sus sesiones abiertas. Vale 72 horas; al entrar tendrá que elegir el suyo.', {
      titulo: 'Generar PIN temporal', btnOk: 'Generar', peligro: true }))) return;
    setBusy('pin');
    try {
      const r = await generarPinTemporal(u.fila, u.nombre);
      setPinNuevo({ nombre: u.nombre, pin: r.pin, vence: r.vence });
      recargarUsuarios();
    } catch (e) { await appAlert(e.message, { tono: 'error', titulo: tituloFallo('No se generó el PIN', e) }); }
    setBusy('');
  }
  async function sacarDeEquipos() {
    if (busy) return;
    if (!(await appConfirm(`${nombre} tendrá que escribir su PIN otra vez en todos sus equipos. Su PIN no cambia y lo que ` +
      'tenga sin enviar no se pierde.\n\nSi perdió el celular y alguien puede saber su PIN, genera mejor un PIN temporal.', {
      titulo: 'Cerrar sesiones', btnOk: 'Cerrar sesiones', peligro: true }))) return;
    setBusy('sesiones');
    try {
      await cerrarSesiones(u.fila, u.nombre);
      await appAlert(`${nombre} ya no tiene sesiones abiertas.`, { tono: 'exito', titulo: 'Sesiones cerradas' });
    } catch (e) { await appAlert(e.message, { tono: 'error', titulo: tituloFallo('No se cerraron las sesiones', e) }); }
    setBusy('');
  }
  async function cambiarCuenta() {
    if (busy) return;
    // Cuenta también las asignadas para otro día: inactiva, nadie las vería en Mis visitas.
    const extra = u.activo && abiertas > 0
      ? `\n\nTiene ${abiertas} ${abiertas === 1 ? 'visita abierta' : 'visitas abiertas'}. Mientras esté inactivo nadie las verá en Mis visitas: reasígnalas desde Buscar.` : '';
    const cupos = u.activo && u.haceAudiencias === 'SI' ? '\n\nHace audiencias: sus cupos libres se siguen ofreciendo. Para quitarlos, pon antes «Hace audiencias» en No.' : '';
    if (!(await appConfirm(`¿${u.activo ? 'Desactivar' : 'Activar'} a ${nombre}?${extra}${cupos}`, {
      titulo: u.activo ? 'Desactivar usuario' : 'Activar usuario', btnOk: u.activo ? 'Desactivar' : 'Activar', peligro: u.activo }))) return;
    setBusy('cuenta');
    try {
      await toggleActivo(u.fila, u.activo ? 'NO' : 'SI');
      await recargarUsuarios();
    } catch (e) { await appAlert(e.message, { tono: 'error', titulo: tituloFallo('No se guardó', e) }); }
    setBusy('');
  }
  const casilla = (campo, texto) => (
    <label className="adm-ck">
      <input type="checkbox" checked={trabajo[campo]} disabled={!!busy} onChange={() => cambiarTrabajo(campo)} />
      <span>{texto}{busy === campo && <span className="adm-ck-espera" role="status"><span className="spinner-btn" aria-hidden="true" />Guardando…</span>}</span>
    </label>
  );

  return (
    <>
      <div className="adm-f-cab">
        <div>
          <h2>{nombrePropio(u.nombre)}</h2>
          <p>{[u.cargo, u.activo ? '' : 'Inactivo', actividad && 'Última actividad: ' + actividad].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="adm-f-acc">
          {onNavegar && <button type="button" className="vc-btn" onClick={() => _irBuscarConVisitador(u.nombre, onNavegar)}>Ver sus visitas</button>}
          {onActivity && <button type="button" className="vc-btn" onClick={() => onActivity(u.nombre)}>Ver actividad</button>}
        </div>
      </div>
      <div className="adm-f-cuerpo">
        {c.hacer + c.curso > 0 && (
          <div className="adm-cif">
            <div><b>{c.hacer}</b><span>por hacer</span></div>
            <div><b>{c.curso}</b><span>en curso</span></div>
            {c.demoradas > 0 && <div className="demora"><b>{c.demoradas}</b><span>con {DIAS_DEMORA_ADMIN} días o más</span></div>}
          </div>
        )}
        {pinNuevo && (
          <div className="adm-pin-tmp" role="status">
            <strong aria-label={'PIN temporal ' + pinNuevo.pin.split('').join(' ')}>{pinNuevo.pin}</strong>
            <p>Envíaselo a {nombre.split(' ')[0]}: no se vuelve a mostrar. Vence el {pinNuevo.vence}.</p>
            <div className="adm-pin-acc">
              <CompartirPinTemporal nombre={u.nombre} pin={pinNuevo.pin} vence={pinNuevo.vence} />
              <button type="button" className="vc-btn" onClick={() => setPinNuevo(null)}>Listo</button>
            </div>
          </div>
        )}
        {conPermisos && (
          <div className="adm-ren" role="group" aria-label="Trabajo">
            <h3>Trabajo</h3>
            <div className="adm-cks">{casilla('recibeVisitas', 'Recibe visitas')}{casilla('inspeccionesLugar', 'Hace inspecciones al lugar')}</div>
          </div>
        )}
        {typeof u.haceAudiencias === 'string' && (
          <div className="adm-ren">
            <h3>Audiencias</h3>
            <div>{u.haceAudiencias === 'SI' ? 'Hace audiencias' : u.haceAudiencias ? 'Eventualmente' : 'No hace audiencias'}
              {u.haceAudiencias === 'SI' && textoHorarioAudiencias(u.horarioAudiencias).map(t => <small key={t}>{t}</small>)}
              {u.haceAudiencias === 'EVENTUAL' && <small>Se puede elegir a mano; no tiene cupos.</small>}</div>
            {u.activo && <button type="button" className="vc-btn" disabled={!!busy} onClick={onCambiarAudiencias}>Cambiar</button>}
          </div>
        )}
        <div className="adm-ren">
          <h3>Acceso</h3>
          <div><b>{_ROL_ADM[u.rol] || u.rol}</b>
            {difs.map(d => <small key={d}>{d}</small>)}
            {(u.pestanasQuitadas || []).length > 0 && <small>Sin la pestaña {listaConY(u.pestanasQuitadas.map(nombrePestana))}</small>}
            {/* El servidor no deja cambiar el acceso propio: así siempre queda un administrador. */}
            {esYo && <small>Tu propio acceso lo cambia otro administrador.</small>}</div>
          {!esYo && conPermisos && <button type="button" className="vc-btn" disabled={!!busy} onClick={onCambiarAcceso}>Cambiar acceso</button>}
        </div>
        <div className="adm-ren">
          <h3>PIN</h3>
          <div className={pin.tono || ''}>{pin.texto}{pin.detalle && <small>{pin.detalle}</small>}</div>
          {u.activo && !esYo && <button type="button" className="vc-btn" disabled={!!busy} aria-busy={busy === 'pin' || undefined} onClick={generarPin}>{busy === 'pin' ? 'Generando…' : 'Generar PIN temporal'}</button>}
        </div>
        {u.activo && !esYo && u.conPin && (
          <div className="adm-ren">
            <h3>Sesiones</h3>
            <div>Sacar de todos sus equipos<small>Si perdió el celular. Su PIN no cambia.</small></div>
            <button type="button" className="vc-btn" disabled={!!busy} aria-busy={busy === 'sesiones' || undefined} onClick={sacarDeEquipos}>{busy === 'sesiones' ? 'Cerrando…' : 'Cerrar sesiones'}</button>
          </div>
        )}
        {!esYo && (
          <div className="adm-ren">
            <h3>Cuenta</h3>
            <div>{u.activo ? 'Activa' : 'Inactiva'}
              {u.activo && abiertas > 0 && <small>Si la desactivas, {abiertas === 1 ? 'su visita abierta queda' : 'sus ' + abiertas + ' visitas abiertas quedan'} por reasignar.</small>}</div>
            {u.activo
              ? <button type="button" className="adm-enlace adm-rojo" disabled={!!busy} aria-busy={busy === 'cuenta' || undefined} onClick={cambiarCuenta}>{busy === 'cuenta' ? 'Desactivando…' : 'Desactivar usuario'}</button>
              : <button type="button" className="vc-btn" disabled={!!busy} aria-busy={busy === 'cuenta' || undefined} onClick={cambiarCuenta}>{busy === 'cuenta' ? 'Activando…' : 'Activar usuario'}</button>}
          </div>
        )}
      </div>
    </>
  );
}

const _NIVELES_PROC = [['', 'No los ve'], ['procesosVer', 'Solo ver'], ['carpetas', 'Mover carpetas'], ['procesosGestionar', 'Gestionar']];

// «Cambiar acceso»: rol y permisos se deciden y se guardan juntos.
function AccesoPersona({ u, edita, setEdita, plan, despues, quitadas, obtiene, pierde, cambio, porRol, catalogo, pieSalir, onListo }) {
  const [busy, setBusy] = useStateA(false);
  const tit = useRefA(null);
  useEffectA(() => { if (tit.current) tit.current.focus(); }, []);
  const delRol = permisosEfectivosPersona(edita.rol, [], [], porRol, catalogo);
  const marcar = (marcados) => setEdita(e => e && Object.assign({}, e, { marcados }));
  // Solo las que ya tenía: las que abre un permiso nuevo y quedan sin marcar no son un cambio para la persona.
  const antesVe = PESTANAS.map(p => p[0]).filter(k => estadoPestana(k, { rol: u.rol, marcados: u.permisos || [], quitadas: u.pestanasQuitadas || [] }, porRol, catalogo).on);
  const sinVer = (quitadas || []).filter(k => antesVe.indexOf(k) >= 0);
  const vuelveVer = (u.pestanasQuitadas || []).filter(k => estadoPestana(k, edita, porRol, catalogo).on);
  const soloRol = (rol) => setEdita({ rol, marcados: permisosEfectivosPersona(rol, [], [], porRol, catalogo), quitadas: [], porPestana: [] });
  const nivel = ['procesosGestionar', 'carpetas', 'procesosVer'].find(c => despues.indexOf(c) >= 0) || '';
  const noDiligencia = edita.rol === 'SUPERVISOR' || edita.rol === 'RADICADOR';
  const grupos = [];
  catalogo.forEach(p => { if (grupos.indexOf(p.grupo) < 0) grupos.push(p.grupo); });
  const nombres = (cs) => {
    const t = catalogo.filter(p => cs.indexOf(p.clave) >= 0).map(p => textoPermiso(p));
    return t.length > 4 ? t.slice(0, 3).join(' · ') + ' y ' + (t.length - 3) + ' más' : t.join(' · ');
  };

  async function guardar() {
    if (busy || !cambio) return;
    setBusy(true);
    try {
      await guardarPermisosUsuario(u.fila, u.nombre, Object.assign({ rol: edita.rol, extra: plan.extra, quitados: plan.quitados, conocido: u.accesoVersion }, quitadas ? { pestanasQuitadas: quitadas } : {}));
      await onListo(true);
    } catch (e) {
      setBusy(false);
      await appAlert(e.message, { tono: 'error', titulo: tituloFallo('No se guardó el acceso', e) });
    }
  }
  const casilla = (p) => {
    const on = despues.indexOf(p.clave) >= 0, base = delRol.indexOf(p.clave) >= 0;
    const incluido = !!permisoIncluidoEn(p.clave, despues);
    // El formulario está cerrado para estos roles: marcarlo no les abriría nada.
    const cerrada = p.clave === 'editarAjenas' && noDiligencia;
    const nota = cerrada ? ['', 'su rol no diligencia'] : incluido && !base ? ['', 'incluido']
      : on && !base ? ['mas', 'agregado'] : !on && base ? ['menos', 'quitado'] : null;
    return (
      <label key={p.clave} className="adm-ck">
        <input type="checkbox" checked={on} disabled={busy || incluido || cerrada} onChange={() => marcar(alternarPermiso(p.clave, despues, delRol))} />
        <span>{textoPermiso(p)}{nota && <> <i className={nota[0]}>{nota[1]}</i></>}</span>
      </label>
    );
  };

  return (
    <>
      <div className="adm-f-cab"><h2 ref={tit} tabIndex={-1}>Acceso de {nombrePropio(u.nombre)}</h2></div>
      <div className="adm-f-cuerpo">
        <div className="adm-ed"><h3>Rol</h3>
          <SegmentoAdm etiqueta="Rol" clase="dos chips" opciones={Object.entries(_ROL_ADM)} valor={edita.rol} disabled={busy} onElegir={soloRol} /></div>
        {quitadas && (
          <div className="adm-ed" role="group" aria-label="Pestañas">
            <h3>Pestañas</h3>
            <div>
              <div className="adm-ops">{PESTANAS.map(p => {
                const est = estadoPestana(p[0], edita, porRol, catalogo);
                const cita = p[0] === 'audiencias' && despues.indexOf('verTodo') < 0;
                const nota = est.fija ? 'siempre' : !est.posible ? 'no va con su rol'
                  : p[0] === 'audiencias' && est.on && !cita && (u.permisos || []).indexOf('verTodo') < 0 ? 'con todas las citas'
                  : p[0] === 'mis-visitas' && edita.rol === 'ADMIN' && est.on ? 'si tiene visitas' : '';
                return (
                  <label key={p[0]} className="adm-ck">
                    <input type="checkbox" checked={est.on} disabled={busy || est.fija || !est.posible}
                      onChange={() => setEdita(e => e && alternarPestana(p[0], e, porRol, catalogo))} />
                    <span>{cita ? 'Citaciones' : p[1]}{nota && <> <i>{nota}</i></>}</span>
                  </label>
                );
              })}</div>
              <small className="adm-nota">Marcar una agrega el permiso que necesita. Quitarla saca la pantalla, no el permiso.</small>
            </div>
          </div>
        )}
        {grupos.map(g => (
          <div key={g} className="adm-ed" role={g === 'Procesos' ? undefined : 'group'} aria-label={g === 'Procesos' ? undefined : g}>
            <h3>{g}</h3>
            {g === 'Procesos'
              ? <SegmentoAdm etiqueta="Procesos" clase="dos chips" opciones={_NIVELES_PROC} valor={nivel} disabled={busy}
                  onElegir={k => marcar(despues.filter(c => !_NIVELES_PROC.some(n => n[0] === c)).concat(k ? [k] : []))} />
              : <div className="adm-ops">{catalogo.filter(p => p.grupo === g).map(casilla)}</div>}
          </div>
        ))}
        {plan.extra.length + plan.quitados.length + (quitadas || []).length > 0 && (
          <button type="button" className="adm-enlace" disabled={busy} onClick={() => soloRol(edita.rol)}>Dejar solo lo que trae {_ROL_ADM[edita.rol]}</button>
        )}
      </div>
      {pieSalir || (
        <div className="adm-pie">
          <p aria-live="polite">
            {!cambio && 'Sin cambios'}
            {obtiene.length > 0 && <span><b>Obtiene:</b> {nombres(obtiene)}</span>}
            {pierde.length > 0 && <span><b>Pierde:</b> {nombres(pierde)}</span>}
            {sinVer.length > 0 && <span><b>Ya no ve:</b> {listaConY(sinVer.map(nombrePestana))}</span>}
            {vuelveVer.length > 0 && <span><b>Vuelve a ver:</b> {listaConY(vuelveVer.map(nombrePestana))}</span>}
            {cambio && !(obtiene.length + pierde.length + sinVer.length + vuelveVer.length) && 'Cambia el rol; puede hacer lo mismo.'}
          </p>
          <button type="button" className="vc-btn" disabled={busy} onClick={() => onListo(false)}>Cancelar</button>
          <button type="button" className="vc-btn vc-btn-cta" disabled={busy || !cambio} aria-busy={busy || undefined} onClick={guardar}>{busy ? 'Guardando…' : 'Guardar acceso'}</button>
        </div>
      )}
    </>
  );
}

const _DIAS_AUD = [[1, 'L', 'lunes'], [2, 'M', 'martes'], [3, 'X', 'miércoles'], [4, 'J', 'jueves'], [5, 'V', 'viernes']];

// «Hace audiencias»: quién sale en los filtros y formularios de Audiencias y Procesos, y sus cupos.
// El servidor cuenta (simular) lo que cambiaría; las citas dadas nunca se tocan.
function AudienciasPersona({ u, v, setV, pieSalir, onListo }) {
  const [busy, setBusy] = useStateA(false);
  const [cuenta, setCuenta] = useStateA(null);   // null = contando · {error} · {crear, eliminar, citas, apartados, hasta}
  const [hora, setHora] = useStateA('');
  const [vuelta, setVuelta] = useStateA(0);      // volver a contar tras un error al guardar
  const tit = useRefA(null);
  useEffectA(() => { if (tit.current) tit.current.focus(); }, []);
  const poner = (x) => setV(o => o && Object.assign({}, o, x));
  const cambio = audienciasCambio(u, v);
  const falta = faltaAudiencias(u, v);
  const pedido = { hace: v.hace, nombre: v.nombre, horario: v.horario, crearDesde: v.crear ? isoADdmm(v.desde) : '', eliminarLibres: v.eliminar };
  const clave = JSON.stringify([v.hace, v.horario, v.desde, v.nombre, vuelta]);
  useEffectA(() => {
    if (!cambio || falta) { setCuenta({}); return; }
    let vivo = true;
    setCuenta(null);
    const t = setTimeout(() => {
      guardarAudienciasPersona(u, Object.assign({}, pedido, { crearDesde: isoADdmm(v.desde), simular: true }))
        .then(r => { if (vivo) setCuenta(r); }).catch(e => { if (vivo) setCuenta({ error: e.message }); });
    }, 500);
    return () => { vivo = false; clearTimeout(t); };
  }, [clave, cambio, falta]);

  function alternarDia(h, d) {
    poner({ horario: v.horario.map(x => x.hora !== h ? x : { hora: h, dias: x.dias.indexOf(d) >= 0 ? x.dias.filter(y => y !== d) : x.dias.concat(d).sort() }) });
  }
  function agregarHora() {
    const h = hora24ACupo(hora);
    if (!h || v.horario.some(x => x.hora === h)) return;
    poner({ horario: v.horario.concat({ hora: h, dias: [1, 2, 3, 4] }).sort((a, b) => horaAudienciasMin(a.hora) - horaAudienciasMin(b.hora)) });
    setHora('');
  }
  async function guardar() {
    if (busy || !cambio || falta || !cuenta || cuenta.error) return;
    setBusy(true);
    try { await guardarAudienciasPersona(u, Object.assign({ contado: { crear: cuenta.crear, eliminar: cuenta.eliminar } }, pedido)); await onListo(true); }
    catch (e) {
      setBusy(false);
      if (!e.incierto) setVuelta(x => x + 1);
      await appAlert(e.message, { tono: 'error', titulo: tituloFallo('No se guardó', e) });
      // Sin confirmar: se vuelve a la ficha con lo que de verdad quedó, no a un formulario viejo.
      if (e.incierto) await onListo(true);
    }
  }
  const n = (x, uno, varios) => x + ' ' + (x === 1 ? uno : varios);
  const c = cuenta || {};

  return (
    <>
      <div className="adm-f-cab"><h2 ref={tit} tabIndex={-1}>Audiencias de {nombrePropio(u.nombre)}</h2></div>
      <div className="adm-f-cuerpo">
        <div className="adm-ed"><h3>Hace audiencias</h3>
          <div><SegmentoAdm etiqueta="Hace audiencias" clase="chips" opciones={[['', 'No'], ['SI', 'Sí'], ['EVENTUAL', 'Eventual']]} valor={v.hace} disabled={busy}
            onElegir={hace => poner({ hace, horario: hace === 'SI' && !v.horario.length ? [{ hora: '9:00AM', dias: [1, 2, 3, 4] }] : v.horario })} />
            {v.hace === 'EVENTUAL' && <small className="adm-nota">Se puede elegir a mano; no tiene cupos ni sale en los filtros.</small>}</div></div>
        {v.hace && !u.nombreAudiencias && (
          <div className="adm-ed"><h3>Nombre en la agenda</h3>
            <div><input className="input-campo" aria-label="Nombre en la agenda" value={v.nombre} maxLength={40} autoComplete="off" disabled={busy} onChange={e => poner({ nombre: e.target.value })} />
              <small className="adm-nota">Así sale en las citas y en Procesos. Después no se cambia.</small></div></div>
        )}
        {v.hace === 'SI' && (
          <div className="adm-ed"><h3>Días y horas</h3>
            <div>
              {v.horario.map(h => (
                <div key={h.hora} className="adm-hor" role="group" aria-label={horaBonitaAudiencias(h.hora)}>
                  <b>{horaBonitaAudiencias(h.hora)}</b>
                  {_DIAS_AUD.map(d => <button key={d[0]} type="button" className={'au-chip' + (h.dias.indexOf(d[0]) >= 0 ? ' on' : '')} aria-label={d[2]}
                    aria-pressed={h.dias.indexOf(d[0]) >= 0} disabled={busy} onClick={() => alternarDia(h.hora, d[0])}>{d[1]}</button>)}
                </div>
              ))}
              <div className="adm-hor"><input type="time" className="input-campo" aria-label="Otra hora" min="07:00" max="18:00" value={hora} disabled={busy} onChange={e => setHora(e.target.value)} />
                <button type="button" className="vc-btn" disabled={busy || !hora24ACupo(hora)} onClick={agregarHora}>Agregar hora</button></div>
            </div></div>
        )}
        {cambio && !falta && (
          <div className="adm-ed" aria-live="polite"><h3>Cupos</h3>
            <div>
              {!cuenta && <p>Contando los cupos…</p>}
              {c.error && <p className="adm-rojo" role="alert">{c.error}</p>}
              {cuenta && !c.error && !(c.crear + c.eliminar + c.citas + c.apartados) && v.hace !== 'SI' && <p>No tiene cupos por delante.</p>}
              {cuenta && !c.error && v.hace === 'SI' && audienciasFranjasNuevas(u, v) && (
                <div className="adm-cup">
                  <label className="adm-ck"><input type="checkbox" checked={v.crear} disabled={busy} onChange={() => poner({ crear: !v.crear })} />
                    <span>Crear {n(c.crear, 'cupo', 'cupos')} hasta el {c.hasta}</span></label>
                  <label className="adm-cup-d">Desde <input type="date" className="input-campo" min={mananaIso()} value={v.desde} disabled={busy || !v.crear} onChange={e => e.target.value && poner({ desde: e.target.value })} /></label>
                </div>
              )}
              {c.eliminar > 0 && (
                <label className="adm-ck"><input type="checkbox" checked={v.eliminar} disabled={busy} onChange={() => poner({ eliminar: !v.eliminar })} />
                  <span>Eliminar {n(c.eliminar, 'cupo libre', 'cupos libres')} {v.hace === 'SI' ? 'de las horas que quitaste' : 'que le quedan'}</span></label>
              )}
              {c.citas > 0 && <p>{n(c.citas, 'cita ya dada sigue', 'citas ya dadas siguen')} igual.</p>}
              {c.apartados > 0 && <p>{n(c.apartados, 'cupo apartado por un inspector no se toca', 'cupos apartados por inspectores no se tocan')}: si queda libre, se quita en Administrar cupos.</p>}
            </div></div>
        )}
      </div>
      {pieSalir || (
        <div className="adm-pie">
          <p aria-live="polite">{falta || (cambio ? '' : 'Sin cambios')}</p>
          <button type="button" className="vc-btn" disabled={busy} onClick={() => onListo(false)}>Cancelar</button>
          <button type="button" className="vc-btn vc-btn-cta" disabled={busy || !cambio || !!falta || !cuenta || !!c.error} aria-busy={busy || undefined} onClick={guardar}>{busy ? 'Guardando…' : 'Guardar'}</button>
        </div>
      )}
    </>
  );
}

// Agregar una persona a USUARIOS. El backend normaliza el nombre (mayúsculas,
// sin tildes: es el texto de los chips de visitadores) y rechaza los repetidos.
// «Entra a la app» genera el PIN temporal en la misma llamada; sin marcarla
// queda como funcionario que firma actas y recibe visitas sin entrar.
function NuevoUsuario({ v, onCambiar, pieSalir, onCancelar, onAgregado }) {
  const [busy, setBusy] = useStateA(false);
  const [error, setError] = useStateA('');
  const falta = v.nombre.trim().split(/\s+/).filter(Boolean).length < 2 ? 'Escribe nombre y apellido.'
    : v.cargo.trim().length < 3 ? 'Escribe el cargo: sale en las actas como firmante.' : '';
  const poner = (x) => { setError(''); onCambiar(x); };

  async function enviar(e) {
    e.preventDefault();
    if (busy) return;
    if (falta) { setError(falta); return; }
    setBusy(true); setError('');
    try { await onAgregado(await agregarUsuario(v)); }
    catch (err) { setError(err.message); setBusy(false); }
  }
  return (
    <form className="adm-form" onSubmit={enviar}>
      <div className="adm-f-cab"><h2>Agregar usuario</h2></div>
      <div className="adm-f-cuerpo">
        <label className="adm-campo">Nombre y apellido
          <input className="input-campo" value={v.nombre} maxLength={60} autoComplete="off" autoFocus disabled={busy} onChange={e => poner({ nombre: e.target.value })} /></label>
        <label className="adm-campo">Cargo, como sale en las actas
          <input className="input-campo" value={v.cargo} maxLength={80} autoComplete="off" disabled={busy} onChange={e => poner({ cargo: e.target.value })} /></label>
        <div className="adm-campo">Rol
          <SegmentoAdm etiqueta="Rol" clase="dos chips" opciones={Object.entries(_ROL_ADM)} valor={v.rol} disabled={busy} onElegir={rol => poner({ rol })} /></div>
        <label className="adm-ck"><input type="checkbox" checked={v.conPin} disabled={busy} onChange={e => poner({ conPin: e.target.checked })} />
          <span>Entra a la app con un PIN temporal</span></label>
      </div>
      {pieSalir || (
        <div className="adm-pie">
          <p role={error ? 'alert' : undefined} className={error ? 'adm-rojo' : ''}>{error}</p>
          <button type="button" className="vc-btn" onClick={onCancelar} disabled={busy}>Cancelar</button>
          <button type="submit" className="vc-btn vc-btn-cta" disabled={busy} aria-busy={busy || undefined}>{busy ? 'Agregando…' : 'Agregar usuario'}</button>
        </div>
      )}
    </form>
  );
}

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

// ═══════════════════════════════════════════════════════════════
// Actividad — un renglón por acción; el registro original, al tocarlo
// ═══════════════════════════════════════════════════════════════
const _CAT_ACT = [['', 'Todo'], ['visitas', 'Visitas'], ['audiencias', 'Audiencias'], ['procesos', 'Procesos'],
  ['seguridad', 'Seguridad'], ['accesos', 'Accesos'], ['sistema', 'Sistema'], ['otros', 'Otros']];

function TabActividad({ person, setPerson, log, total }) {
  const [filtro, setFiltro] = useSitio('adm_filtro', '');
  const [q, setQ] = useSitio('adm_q', '');
  const [limite, setLimite] = useSitio('adm_limite', 200);
  const [abierto, setAbierto] = useStateA(null);
  const [verFiltros, setVerFiltros] = useStateA(false);

  // Cada fila, dicha en palabras una sola vez; la más nueva primero.
  const filas = useMemoA(() => (log || []).slice(1).reverse().map((f, i) => {
    const d = parsearFechaHora(f[0]), dsc = describirLog(f[2]);
    return { i, d, quien: String(f[1] || '').trim().toUpperCase(), cat: categoriaLog(f[1], f[2]), texto: dsc.texto || '—', detalle: dsc.detalle,
      crudo: String(f[2] || ''), busca: _normBuscar([f[2], f[1], dsc.texto].join(' ')) };
  }), [log]);
  const personas = useMemoA(() => Array.from(new Set(filas.map(f => f.quien).concat(person ? [person.trim().toUpperCase()] : []))).filter(Boolean).sort(), [filas, person]);
  const quien = person.trim().toUpperCase();
  const hay = new Set(filas.map(f => f.cat));
  const qn = _normBuscar(q.trim());
  const filtradas = filas.filter(f => (!quien || f.quien === quien) && (!filtro || f.cat === filtro) && (!qn || f.busca.indexOf(qn) >= 0));
  const visibles = filtradas.slice(0, limite);

  // Rótulo de día: «Hoy», «Ayer» o la fecha.
  const hoy = useMemoA(() => new Date(), []);
  const diaDe = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const HOY_MS = diaDe(hoy), AYER_MS = diaDe(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1));
  const hhmm = (d) => d ? d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0') : '';
  const dias = [];
  visibles.forEach(f => {
    const k = f.d ? diaDe(f.d) : 'sin-fecha';
    let g = dias[dias.length - 1];
    if (!g || g.k !== k) {
      g = { k, rotulo: !f.d ? 'Sin fecha' : k === HOY_MS ? 'Hoy' : k === AYER_MS ? 'Ayer' : formatearFecha(f.d), items: [] };
      dias.push(g);
    }
    g.items.push(f);
  });
  const cambiar = (fn) => (x) => { fn(x); setLimite(200); setAbierto(null); };
  const tipos = _CAT_ACT.filter(c => !c[0] || hay.has(c[0]));
  // Lo que se está viendo, dicho en el botón «Filtros» del celular.
  const textoFiltros = [quien && titleCaseNombre(quien), filtro && (_CAT_ACT.find(c => c[0] === filtro) || [])[1]].filter(Boolean).join(' · ');
  // La persona se elige con botones; tocar la que ya está elegida no cambia nada.
  const botonesPersona = <>
    <ChipAU on={!quien} onClick={() => { if (quien) cambiar(setPerson)(''); }}>Todo el equipo</ChipAU>
    {personas.map(p => <ChipAU key={p} on={quien === p} onClick={() => { if (quien !== p) cambiar(setPerson)(p); }}>{titleCaseNombre(p)}</ChipAU>)}</>;

  return (
    <div className="adm-hoja">
      <div className="adm-barra">
        <div className="au-chips-per ds-pc" role="group" aria-label="Persona">{botonesPersona}</div>
        <SegmentoAdm etiqueta="Tipo de actividad" clase="corre ds-pc" opciones={tipos} valor={filtro} onElegir={cambiar(setFiltro)} />
        <label className="ds-buscar"><Icon.Search size={18} />
          <input type="search" value={q} placeholder="Buscar radicado o acción" aria-label="Buscar en la actividad" onChange={e => cambiar(setQ)(e.target.value)} /></label>
        <button type="button" className={'ds-btn suave ds-cel ds-filtros-b' + (textoFiltros ? ' on' : '')} aria-haspopup="dialog"
          aria-label={'Filtros' + (textoFiltros ? ': ' + textoFiltros : '')} onClick={() => setVerFiltros(true)}>
          <Icon.Filter size={18} /><span>{textoFiltros || 'Filtros'}</span></button>
      </div>
      {/* Celular: persona y tipo en un panel, como en Procesos (usuario, 2026-12-30). */}
      {verFiltros && <HojaAU titulo="Filtros" clase="ds ds-filtros" onCerrar={() => setVerFiltros(false)}>
        <fieldset><legend>Persona</legend><div className="au-chips-per">{botonesPersona}</div></fieldset>
        <fieldset><legend>Tipo de actividad</legend>
          {tipos.map(c => <label key={c[0]} className="ds-op"><input type="radio" name="adm-f-tipo" checked={filtro === c[0]} onChange={() => cambiar(setFiltro)(c[0])} />{c[1]}</label>)}</fieldset>
        <div className="ds-pie">
          <button type="button" className="ds-btn suave" disabled={!textoFiltros} onClick={() => { cambiar(setPerson)(''); setFiltro(''); }}>Quitar filtros</button>
          <button type="button" className="btn-principal" onClick={() => setVerFiltros(false)}>Ver {filtradas.length}</button>
        </div>
      </HojaAU>}
      {!visibles.length && <p className="adm-vacio">Sin actividad con ese filtro.</p>}
      {dias.map(g => (
        <section key={g.k} className="adm-caja">
          <h2>{g.rotulo}</h2>
          {g.items.map(f => (
            <button key={f.i} type="button" className="adm-lg" aria-expanded={abierto === f.i} onClick={() => setAbierto(a => a === f.i ? null : f.i)}>
              <time>{hhmm(f.d)}</time>
              <span className="adm-lg-q">{titleCaseNombre(f.quien) || 'Sistema'}</span>
              <span className="adm-lg-a">{f.texto}{f.detalle && <small> {f.detalle}</small>}</span>
              {abierto === f.i && <code>{f.crudo}</code>}
            </button>
          ))}
        </section>
      ))}
      {filtradas.length > limite && <button type="button" className="vc-btn" onClick={() => setLimite(l => l + 200)}>Mostrar más</button>}
      {total > filas.length && filtradas.length <= limite && <p className="adm-nota">Se buscó en los últimos {filas.length} registros de {total}.</p>}
    </div>
  );
}

window.AdminScreen = AdminScreen;
