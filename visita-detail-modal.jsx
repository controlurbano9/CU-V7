// ═══════════════════════════════════════════════════════════════
// v6/visita-detail-modal.jsx — Modal «Ver datos»: solo el cascarón.
//
// El contenido es la ficha única (FichaVisita, ficha-visita.jsx): la misma
// del panel de Mis visitas. Aquí quedan el velo, la hoja, Esc / clic fuera
// para cerrar, y ReiteradosVD (que la ficha monta en su sección 1).
//
// API global:
//   window.abrirVisitaDetail(filaBD, gestion?, extra?)
//   `extra` = { visitas, onElegirVisita }: las filas del caso para el
//   selector «Visitas del caso» de la ficha (Buscar, casos con 2+ visitas).
//
// Recibe el objeto crudo de BD VISITAS (mismo shape que devuelve
// listarVisitas): las claves son los nombres de columna del Sheet.
// `gestion` (opcional) es un elemento React que FichaVisita inyecta en su
// bloque de gestión — lo usa Buscar para que el admin tenga sus acciones
// (asignar, completar, seguimiento) también en «Ver datos» sin panel.
// Sin `gestion`, al admin se la arma el modal (2026-11-03, decisión del
// usuario: gestionar también desde la ficha que abre Inicio).
// ═══════════════════════════════════════════════════════════════
const { useState: useStateVD, useEffect: useEffectVD, useRef: useRefVD } = React;

let _pushVisitaDetail = null;
let _visitaAbierta = null;
let _visitaAbiertaId = '';   // ID_VISITA (texto) de la fila abierta, o ''
let _refrescarVisitaDetail = null;

// «Continuar» desde el modal: se cierra primero y luego se abre el formulario,
// para que el velo no quede tapando la pantalla nueva.
function VisitaDetailModalHost({ onContinuar, onNuevaVisita }) {
  const [fila, setFila] = useStateVD(null);
  const [gestion, setGestion] = useStateVD(null);
  const [extra, setExtra] = useStateVD(null);        // { visitas, onElegirVisita } del caso
  const abiertaRef = useRefVD(null);   // _idx de la visita abierta (null = cerrado)

  // Gestión propia: la ficha la abrió una pantalla que no trae la suya
  // (Inicio, Audiencias, Mis visitas en el celular) y quien mira es admin
  // (el supervisor solo cambia las inspecciones al lugar). Buscar sigue mandando la suya. Las
  // visitas del caso salen de la lista en memoria, la misma de las pantallas.
  const usuario = (typeof SESSION_V6 !== 'undefined' && SESSION_V6.leer()) || {};
  const propia = !!fila && gestion == null &&
    (puede('asignar', usuario) || puede('completar', usuario) || puede('inspecciones', usuario) || puede('radicar', usuario));
  const [datos, setDatos] = useStateVD([]);
  const [inspectores, setInspectores] = useStateVD([]);
  // Lista nueva: la ficha abierta pasa a su fila de ahí (estado, inspector y
  // entregables tras asignar o completar). Una fila que ya no es de su
  // radicado (se corrió en el Sheet) no se toma.
  const aplicarDatos = (lista, correction) => {
    setDatos(lista);
    setFila(prev => {
      if (!prev || abiertaRef.current !== prev._idx) return prev;
      const key = correction?.row === prev._idx && correction.previous === claveRadicado(prev.RADICADO)
        ? correction.radicado : claveRadicado(prev.RADICADO);
      const nueva = lista.find(x => x._idx === prev._idx && claveRadicado(x.RADICADO) === key);
      return nueva || prev;
    });
  };
  const recargar = correction => leerVisitas({ forzar: true })
    .then(r => aplicarDatos(r.datos, correction)).catch(() => {});
  const acciones = useGestionVisita({ datos, recargar });

  // Las visitas del caso, también para quien no gestiona: la ficha muestra la
  // anterior y deja pasar de una a otra. Buscar ya manda las suyas.
  const sinCaso = !!fila && gestion == null && !(extra && extra.visitas);
  useEffectVD(() => {
    if (!sinCaso) return;
    let vivo = true;
    const leer = () => leerVisitas().then(r => { if (vivo) aplicarDatos(r.datos); }).catch(() => {});
    leer();
    const fuera = suscribirVisitas(leer);
    return () => { vivo = false; fuera(); };
  }, [sinCaso]);
  useEffectVD(() => {
    if (!propia || inspectores.length || !puede('asignar', usuario)) return;
    listarInspectoresActivos().then(l => setInspectores(l || [])).catch(() => {});
  }, [propia]);

  const cerrar = () => { abiertaRef.current = null; setFila(null); acciones.setAsignandoFila(null); };

  useEffectVD(() => {
    _pushVisitaDetail = function(f, g, x) {
      abiertaRef.current = f ? f._idx : null;
      setFila(f); setGestion(g != null ? g : null); setExtra(x || null);
      acciones.setAsignandoFila(null);
    };
    // Datos nuevos de la misma visita (tras completar, asignar…): solo si
    // sigue abierta; nunca la reabre.
    _refrescarVisitaDetail = function(f, g, x) {
      if (!f || abiertaRef.current !== f._idx) return;
      setFila(f); setGestion(g != null ? g : null); setExtra(x || null);
    };
    return function() { _pushVisitaDetail = null; _refrescarVisitaDetail = null; };
  }, []);

  _visitaAbierta = fila ? fila._idx : null;
  _visitaAbiertaId = fila ? String(fila.ID_VISITA || '').trim() : '';
  if (!fila) return null;
  // Sin la lista todavía no hay barra: con la fila sola, un caso con otra
  // visita pendiente ofrecería «+ Nueva visita».
  const delCaso = sinCaso && datos.length > 0 ? visitasDelCaso(datos, fila) : null;
  const elegir = v => { abiertaRef.current = v._idx; setFila(v); acciones.setAsignandoFila(null); };
  const gestionPropia = propia && delCaso ? (
    <GestionVisita f={fila} todas={delCaso} inspectores={inspectores}
      acciones={acciones}
      onNuevaVisita={onNuevaVisita ? (base, n) => { AppNav.dejarFicha(fila._idx, 'nueva-visita'); cerrar(); onNuevaVisita(base, n); } : null} />
  ) : null;
  return <VisitaDetailUI f={fila} onCerrar={cerrar} gestion={gestion || gestionPropia}
    searchDetails={extra && extra.searchDetails} visitas={delCaso || (extra && extra.visitas)} onElegirVisita={delCaso ? elegir : extra && extra.onElegirVisita}
    onContinuar={onContinuar ? (idx, f) => { AppNav.dejarFicha(idx, 'nueva-visita'); cerrar(); onContinuar(idx, f); } : null} />;
}

// ── Helper de lectura tolerante a variantes de nombre de columna ──
function _g(f, ...keys) {
  for (const k of keys) {
    if (f && f[k] != null && f[k] !== '') return f[k];
  }
  return '';
}

function VisitaDetailUI({ f, searchDetails, onCerrar: alCerrar, onContinuar, gestion, visitas, onElegirVisita }) {
  const hojaRef = useRefVD(null);
  const onCerrar = useCapa(true, alCerrar, { raiz: hojaRef }).cerrar;
  // La sesión da el rol (regla de quién ve qué y el panel de campos crudos).
  const usuario = (typeof SESSION_V6 !== 'undefined' && SESSION_V6.leer()) || {};
  const verPrioridad = veTodasLasVisitas(usuario);
  const dir = f['DIRECCION INFRACCION'] || f['DIRECCION'] || 'visita';

  // Foco en la hoja al abrir: Esc y el teclado funcionan sin tocar nada.
  useEffectVD(() => { if (hojaRef.current) hojaRef.current.focus(); }, []);

  return (
    <div className="fv-velo" onClick={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="fv-hoja" ref={hojaRef} tabIndex={-1} role="dialog" aria-modal="true"
        aria-label={'Datos de la visita ' + dir}>
        <FichaVisita f={f} searchDetails={searchDetails} usuario={usuario} verPrioridad={verPrioridad}
          onContinuar={onContinuar} onCerrar={onCerrar} gestion={gestion}
          visitas={visitas} onElegirVisita={onElegirVisita} />
      </div>
    </div>
  );
}

// ── Radicados reiterados del caso (2026-10-02) ─────────────────
// Otras PQR sobre el mismo caso, anotadas en la col RADICADOS REITERADOS de
// todas sus visitas. Cada una con su PDF, que se busca por nombre en Drive al
// abrir (no hay columna de enlaces). Solo el admin agrega o quita; el backend
// rechaza el que se radicó más de 3 meses después del principal: ese es un
// caso nuevo, con su propia fila. La sección no aparece si no hay reiterados
// y quien mira no es admin.
function ReiteradosVD({ f, abrir }) {
  const principal = String(_g(f, 'RADICADO') || '').trim();
  const [lista, setLista] = useStateVD(() => radicadosReiterados(f).filter(r => r !== claveRadicado(principal)));
  const [links, setLinks] = useStateVD({});
  const [buscandoPdf, setBuscandoPdf] = useStateVD(false);
  const [falloPdf, setFalloPdf] = useStateVD(false);   // no se pudo preguntar: no es «sin descargar»
  const [vueltaPdf, setVueltaPdf] = useStateVD(0);
  const [quitando, setQuitando] = useStateVD('');
  const [rad, setRad] = useStateVD('');
  const [fecha, setFecha] = useStateVD('');      // yyyy-mm-dd (input date)
  const [ocupado, setOcupado] = useStateVD(false);
  const [msg, setMsg] = useStateVD(null);        // { error: bool, texto }

  // Al pedirlo desde «Más», la casilla queda a la vista y lista para escribir.
  const radRef = useRefVD(null);
  useEffectVD(() => { if (abrir && radRef.current) { radRef.current.scrollIntoView({ block: 'center' }); radRef.current.focus(); } }, [abrir]);

  const claveLista = lista.join(',');
  useEffectVD(() => {
    if (!lista.length) return;
    let vivo = true;
    setBuscandoPdf(true); setFalloPdf(false);
    linksPdfReiterados(lista)
      .then(r => { if (!vivo) return; if (r && r.links) setLinks(r.links); else setFalloPdf(true); })
      .catch(() => { if (vivo) setFalloPdf(true); })
      .finally(() => { if (vivo) setBuscandoPdf(false); });
    return () => { vivo = false; };
  }, [claveLista, vueltaPdf]);

  const canRepeat = puede('reiterados');
  if (!lista.length && !canRepeat) return null;

  const radLimpio = claveRadicado(rad);
  const puedeAgregar = !ocupado && formaRadicadoValida(radLimpio) && !!fecha;
  // Las listas de detrás (Buscar, Inicio) tienen la fila vieja: se refrescan
  // por detrás y se re-pintan solas con `cu-visitas-actualizadas`.
  const refrescarListas = () => { leerVisitas({ forzar: true }).catch(() => {}); };

  async function agregar() {
    if (!puedeAgregar) return;
    setOcupado(true); setMsg(null);
    try {
      const r = await agregarReiterado(principal, radLimpio, _isoADDMMAAAA(fecha));
      setLista(r.reiterados || lista.concat([radLimpio]));
      setRad(''); setFecha('');
      const partes = [r.yaEstaba ? 'Ya estaba anotado.' : 'Reiterado agregado.'];
      if (r.filaPropiaOcultada) partes.push('Su fila propia salió de la lista de visitas.');
      if (r.aviso) partes.push(r.aviso);
      setMsg({ error: false, texto: partes.join(' ') });
      refrescarListas();
    } catch (e) {
      setMsg({ error: true, texto: e.message || 'No se pudo agregar.' });
    }
    setOcupado(false);
  }

  async function quitar(r) {
    const ok = await appConfirm('¿Quitar ' + r + ' de los reiterados de este caso?',
      { titulo: 'Quitar reiterado', btnOk: 'Quitar', cuidado: true });
    if (!ok) return;
    setOcupado(true); setQuitando(r); setMsg(null);
    try {
      const res = await quitarReiterado(principal, r);
      setLista(res.reiterados || lista.filter(x => x !== r));
      setMsg({ error: false, texto: res.filaPropiaDevuelta
        ? 'Reiterado quitado. Su fila volvió a la lista de visitas.' : 'Reiterado quitado.' });
      refrescarListas();
    } catch (e) {
      setMsg({ error: true, texto: e.message || 'No se pudo quitar.' });
    }
    setOcupado(false); setQuitando('');
  }

  // Sin reiterados ni nada que agregar o decir, la sección no sale.
  if (!lista.length && !abrir && !msg) return null;
  return (
    <section className="fv-sec">
      <h3 className="fv-bt">Radicados reiterados</h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {lista.map(r => (
          <div key={r} className="fv-reit">
            <b>{r}</b>
            {links[r]
              ? <a className="fv-lnk" href={links[r]} target="_blank" rel="noopener noreferrer"
                  title="Abrir el PDF de la PQR reiterada">Ver PQR</a>
              : <span className="fv-nota">
                  {buscandoPdf ? 'Buscando el PDF…' : falloPdf ? '' : 'PDF aún sin descargar'}
                </span>}
            {canRepeat && (
              <button type="button" className="fv-lnk" onClick={() => quitar(r)} disabled={ocupado}
                aria-busy={quitando === r || undefined}
                aria-label={'Quitar el reiterado ' + r}>{quitando === r ? 'Quitando…' : 'Quitar'}</button>
            )}
          </div>
        ))}

        {falloPdf && !buscandoPdf && (
          <div role="alert" className="fv-nota">
            No se pudo comprobar el PDF de los reiterados.{' '}
            <button type="button" className="fv-lnk" onClick={() => setVueltaPdf(v => v + 1)}>Reintentar</button>
          </div>
        )}

        {/* La casilla solo cuando se pide desde «Más» › «Agregar reiterado». */}
        {canRepeat && abrir && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' }}>
            <div style={{ flex: '1 1 160px', minWidth: 0 }}>
              <label htmlFor="vd-rei-rad" style={{ display: 'block', fontSize: 'var(--fs-1)', marginBottom: 3, color: 'var(--ink-3)' }}>
                Radicado reiterado
              </label>
              <input id="vd-rei-rad" ref={radRef} type="text" className="input-campo" inputMode="numeric" autoComplete="off"
                placeholder="20261012345" value={rad} disabled={ocupado}
                onChange={e => setRad(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && agregar()}
                style={{ width: '100%', minHeight: 44, fontSize: 'var(--fs-3)', padding: 10 }} />
            </div>
            <div style={{ flex: '0 1 170px' }}>
              <label htmlFor="vd-rei-fecha" style={{ display: 'block', fontSize: 'var(--fs-1)', marginBottom: 3, color: 'var(--ink-3)' }}>
                Fecha de ese radicado
              </label>
              <input id="vd-rei-fecha" type="date" className="input-campo" value={fecha} disabled={ocupado}
                onChange={e => setFecha(e.target.value)}
                style={{ width: '100%', minHeight: 44, fontSize: 'var(--fs-3)', padding: 10 }} />
            </div>
            <button type="button" className="fv-btn" onClick={agregar} disabled={!puedeAgregar} aria-busy={(ocupado && !quitando) || undefined}>
              {ocupado && !quitando ? 'Agregando…' : 'Agregar'}
            </button>
            <div style={{ flexBasis: '100%', fontSize: 'var(--fs-1)', color: 'var(--ink-3)', lineHeight: 1.4 }}>
              Solo si se radicó hasta 3 meses después del caso principal; pasado ese plazo es un
              radicado nuevo y se ingresa con su propia fila.
            </div>
          </div>
        )}

        {msg && (
          <div role={msg.error ? 'alert' : 'status'} style={{ fontSize: 'var(--fs-1)', lineHeight: 1.4,
            color: msg.error ? 'var(--red)' : 'var(--green-ink)' }}>
            {msg.texto}
          </div>
        )}
      </div>
    </section>
  );
}

// Coordenadas + enlace a Google Maps. El detalle es la única vía del
// co-asignado (que no tiene botón de Continuar) para llegar al sitio, y
// ahí las coordenadas sueltas no sirven de nada en un teléfono.
// API global ─────────────────────────────────────────────────────
window.abrirVisitaDetail = function(filaBD, gestion, extra) {
  if (_pushVisitaDetail) {
    _pushVisitaDetail(filaBD, gestion, extra);
  } else {
    // Fallback: si el host no está montado, abrir Drive de la visita
    const link = filaBD && (filaBD['LINK_DRIVE'] || filaBD['LINK_PDF_ACTA']);
    if (link) window.open(link, '_blank', 'noopener');
  }
};

// La fila de la visita abierta, o null: para reponerla al volver (AppNav.dejarFicha).
window.visitaDetailAbierta = function() { return _visitaAbierta; };

// El ID_VISITA (texto, sin espacios) de la visita abierta, o '': para reponerla al
// recargar. Sale de la fila misma: el número de fila no identifica una visita.
window.visitaDetailAbiertaId = function() { return _visitaAbiertaId; };

// Cierra el modal (p. ej. «Ver en la Agenda» desde la ficha).
window.cerrarVisitaDetail = function() {
  if (_pushVisitaDetail) _pushVisitaDetail(null);
};

window.refrescarVisitaDetail = function(filaBD, gestion, extra) {
  if (_refrescarVisitaDetail) _refrescarVisitaDetail(filaBD, gestion, extra);
};

window.VisitaDetailModalHost = VisitaDetailModalHost;
