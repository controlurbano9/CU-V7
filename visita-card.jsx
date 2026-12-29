// ═══════════════════════════════════════════════════════════════
// visita-card.jsx — La tarjeta de visita y sus piezas compartidas
//
//   CaseCard                  Inicio y agendas, en bloque, renglón o chip
//   EstadoAnillo              Marca del estado: se llena con el recorrido del caso
//   BotonPdfRadicado          Chip «PQR» (la ficha lo usa junto al radicado)
//   BotonMapaVisita           Cómo llegar (Google Maps: GPS, catastro o dirección)
//   PanelSeleccionInspector   Lista de inspectores para asignar / reasignar
//   asignarVisitaAdmin        Asignar desde Buscar y desde la Semana
//
// VisitaCard, BotonContinuarVisita, BotonVerDatos, BotonesEntregables,
// MenuAccionesVisita, AccionesFilaVisita y BotonesAdminVisita se quitaron
// el 2026-10-27: ninguna pantalla los usaba ya.
// ═══════════════════════════════════════════════════════════════

// Aliasing por archivo (regla de la app): cada .jsx desestructura los hooks
// con su propio sufijo para que el bundle no colisione.
const { useState: useStateVC, useEffect: useEffectVC } = React;

// ═══════════════════════════════════════════════════════════════
// EstadoAnillo — la marca del estado de una visita (2026-10-30, decisión del
// usuario; reemplaza la barra lateral de 3 px). Va siempre junto a la palabra
// del estado. Cada estado tiene su forma, así que se distingue sin color: el
// anillo se llena según el recorrido asignada → iniciada → completada.
// ═══════════════════════════════════════════════════════════════
function EstadoAnillo({ estado }) {
  const e = String(estado || '').toLowerCase();
  const aro = <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />;
  return (
    <svg className={'anillo anillo-' + e} viewBox="0 0 16 16" aria-hidden="true">
      {e === 'completado'
        ? <><circle cx="8" cy="8" r="7.5" fill="currentColor" />
            <path className="anillo-check" d="M4.6 8.3l2.3 2.3 4.5-4.9" /></>
        : aro}
      {e === 'asignado' && <path d="M8 8V3.5A4.5 4.5 0 0 1 12.5 8Z" fill="currentColor" />}
      {e === 'iniciado' && <path d="M8 3.5A4.5 4.5 0 0 1 8 12.5Z" fill="currentColor" />}
      {e === 'cerrado' && <path d="M5 8h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
    </svg>
  );
}

function PersonDot({ name }) {
  const color = colorResponsable(name);
  return color < 0 ? null : <i aria-hidden="true" className="case-dot" style={{ background: COLORES_RESPONSABLE[color] }} />;
}

function PersonFilter({ label, value, onChange, options }) {
  return (
    <div className="person-filter" role="group" aria-label={label}>
      {options.map(({ key, name, text }) => (
        <button type="button" key={key} aria-pressed={key === value} title={name && nombrePropio(name)}
          onClick={() => onChange(key)}>
          {name && <PersonDot name={name} />}
          {text || nombrePropio(name).split(' ')[0]}
        </button>
      ))}
    </div>
  );
}

function CaseStatus({ status, label }) {
  return <span className="case-status"><EstadoAnillo estado={status} />{label}</span>;
}

function CaseReference({ text }) {
  return text ? <span className="case-ref">{/^Exp\./.test(text) ? <b>{text}</b> : text}</span> : null;
}

// El título da acceso por teclado. El resto del bloque admite el arrastre
// táctil y controles independientes sin anidar botones.
function CaseCard({ item, options, density = 'bloque', onOpen, onAssign, expanded,
  action, children, className = '', ...attrs }) {
  const chip = density === 'chip';
  // «lista»: el renglón de Inicio, Mis visitas y Buscar. Dirección y estado arriba; lugar, número y persona abajo.
  const lista = density === 'lista';
  const line = caseCardLines(item, { ...options, chip });
  const person = line.person && <><PersonDot name={line.owner} />{line.person}</>;
  const time = line.time && <span className="case-time">{line.time}</span>;
  const type = line.inspection && <span className="case-type">Inspección</span>;
  // En una audiencia se rotulan las dos personas (2026-12-22, decisión del usuario).
  const rol = !!(options && options.hearing && item.citado && !line.inspection);
  const ref = <CaseReference text={line.reference} />;
  const classes = 'case-card case-' + density + ' ' + className;
  if (chip) {
    return (
      <button type="button" className={classes} disabled={!onOpen} title={line.title}
        onClick={e => { e.stopPropagation(); onOpen(); }}>
        <span>{time}{time && ' · '}{type}{type && ' · '}{line.reference ? ref : line.title}</span>
        {person && <span className="case-person">{person}</span>}
      </button>
    );
  }
  return (
    <article className={classes} data-state={line.status || undefined} onClick={onOpen} {...attrs}>
      {(time || type) && <span className="case-when">{time}{type}</span>}
      <button type="button" className="case-title" disabled={!onOpen}
        onClick={e => { e.stopPropagation(); onOpen(); }}>{rol && <small className="case-rol">Accionado</small>}{line.title}</button>
      {line.complainant && <span className="case-accionante"><small className="case-rol">Accionante</small>{line.complainant}</span>}
      {lista ? (line.place || line.reference) && <span className="case-meta">{line.place && <span className="case-place">{line.place}</span>}{ref}</span>
        : <>{line.place && <span className="case-place">{line.place}</span>}{ref}</>}
      {(person || onAssign || line.status || action) && (
        <span className="case-foot">
          {onAssign ? (
            <button type="button" className="case-person" title="Reasignar a otro inspector"
              aria-expanded={expanded} onClick={e => { e.stopPropagation(); onAssign(); }}>
              {person || 'Reasignar'}
            </button>
          ) : person && <span className="case-person" title={nombrePropio(line.owner)}>{person}</span>}
          {line.status && <CaseStatus status={line.status} label={line.label} />}
          {action}
        </span>
      )}
      {children}
    </article>
  );
}

// ═══════════════════════════════════════════════════════════════
// BotonPdfRadicado — abre el PDF de la PQR original en Drive.
//
// Va pegado al radicado (no en la fila de botones de abajo): es una
// propiedad del radicado, no un entregable de la visita, y ahí lo
// encuentra el inspector antes de salir a campo.
//
// Se renderiza null si la fila no tiene link — el caso normal en visitas
// de oficio y en radicados que el scraper no alcanzó a descargar.
// stopPropagation porque la tarjeta puede vivir dentro de contenedores
// clickeables (acordeones, filas de resultado).
// ═══════════════════════════════════════════════════════════════
// Abre el PDF directo en Drive, en pestaña nueva (2026-12-22, decisión del
// usuario: reemplaza el visor de la app).
function BotonPdfRadicado({ f, titulo }) {
  const link = linkPdfRadicado(f);
  if (!link) return null;
  return (
    <a href={link} target="_blank" rel="noopener noreferrer" className="pqr-chip"
      onClick={(e) => e.stopPropagation()}
      title={titulo || 'Abrir el PDF de la PQR radicada'}>
      <Icon.File size={11} /> PQR
    </a>
  );
}

// La PQR de un radicado cuando la pantalla no tiene el enlace a mano
// (Procesos): lo busca en la copia local de la BD y, si no está, le pregunta
// al backend por nombre de archivo. La pestaña se abre antes de buscar: abierta
// después, el navegador la bloquea como ventana emergente.
async function abrirPqr(radicado) {
  const r = claveRadicado(radicado);
  if (!r) return;
  const w = window.open('', '_blank');
  escribirEnPestana(w, 'Buscando el PDF de la PQR…');
  let url = '';
  let fallo = false;
  try {
    const bd = await leerVisitas();
    const f = ((bd && bd.datos) || []).find(x => claveRadicado(x['RADICADO']) === r && linkPdfRadicado(x));
    if (f) url = linkPdfRadicado(f);
  } catch (e) { /* sin copia local: se pregunta al backend */ }
  if (!url) {
    try {
      const res = await linksPdfReiterados([r]);
      url = (res && res.links && res.links[r]) || '';
    } catch (e) { fallo = true; }
  }
  if (url) {
    if (w) { w.opener = null; w.location.replace(url); } else window.location.assign(url);
    return;
  }
  if (w) w.close();
  appAlert(fallo ? 'No se pudo buscar la PQR. Revisa la señal y vuelve a intentar.'
    : 'Esta PQR todavía no tiene el PDF descargado.', { titulo: 'PQR ' + r });
}

// ══════════════════════════════════════════════════════════════
// BotonMapaVisita — abre la ubicación de la visita en Google Maps.
//
// Va en la fila de acciones, con texto y no solo icono (criterio de las
// tarjetas): en campo el icono se descubre peor y en móvil no hay tooltip.
// Con GPS abre el punto exacto; sin GPS — lo normal en una asignada que
// nadie ha visitado — abre la dirección como búsqueda en Bello
// (ver linkMapaVisita en utils.js). Si no hay ni una ni otra, no se pinta.
//
// variante 'vc' usa el botón chico de la fila de Buscar; el resto usa el
// botón de las listas de Inicio y Mis visitas, para que quede del mismo
// alto que "Iniciar visita" y "Ver datos".
// ══════════════════════════════════════════════════════════════
// Enlace de «Cómo llegar». Arranca con lo que hay en la fila (coordenadas o
// texto de la dirección) y, si la visita no tiene coordenadas, lo cambia por
// el punto del predio cuando catastro responde (puntoMapaCatastro, api.js).
// Si catastro no está a mano o no calza, se queda en el texto: el botón nunca
// espera. El punto se guarda con su dirección para no servirle a otra fila.
function useLinkMapaVisita(f) {
  const [hallado, setHallado] = useStateVC(null);
  const dir = f ? String(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '').trim() : '';
  const necesita = typeof filaNecesitaPuntoCatastro === 'function' && filaNecesitaPuntoCatastro(f);
  useEffectVC(() => {
    if (!necesita || typeof puntoMapaCatastro !== 'function') return;
    let vivo = true;
    puntoMapaCatastro(dir)
      .then((p) => { if (vivo && p) setHallado({ dir, p }); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [dir, necesita]);
  if (typeof linkMapaVisita !== 'function') return '';
  return linkMapaVisita(f, necesita && hallado && hallado.dir === dir ? hallado.p : null);
}

// sinIcono: la ficha de la visita quiere botones solo con texto (v2, 2026-10-25).
function BotonMapaVisita({ f, variante, sinIcono }) {
  const link = useLinkMapaVisita(f);
  if (!link) return null;
  const titulo = 'Abrir la ubicación en Google Maps (pestaña nueva)';
  // Variante icono: la tarjeta de la semana no tiene ancho para el rótulo.
  // El nombre completo sigue llegando al lector de pantalla y al tooltip.
  if (variante === 'icono') {
    return (
      <a className="sv-icono" href={link} target="_blank" rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()} title={titulo} aria-label="Cómo llegar">
        <Icon.Pin size={14} />
      </a>
    );
  }
  if (variante === 'texto') {
    return (
      <a className="tv-enlace" href={link} target="_blank" rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()} title={titulo}>Cómo llegar</a>
    );
  }
  if (variante === 'vc') {
    return (
      <a className="vc-btn" href={link} target="_blank" rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()} title={titulo}>
        {!sinIcono && <Icon.Pin size={14} />} Cómo llegar
      </a>
    );
  }
  return (
    <a className="btn-principal secundario" href={link} target="_blank" rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()} title={titulo}
      style={{ flex: 1, minWidth: 100, margin: 0, padding: '8px 12px', fontSize: 'var(--fs-1)',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
        textDecoration: 'none' }}>
      <Icon.Pin size={14} /> Cómo llegar
    </a>
  );
}

// ═══════════════════════════════════════════════════════════════
// PanelSeleccionInspector — panel inline (abierto=true) con la lista
// de inspectores. Click llama onAsignar o onAsignarNuevaVisita según
// estado de la fila.
//
// Va DEBAJO del row de botones (no inline con ellos).
//
// Props:
//   f, busy, abierto, inspectores
//   onAsignar(fila, nombre, f, fechaAsignacion, expediente)  — PENDIENTE/ASIGNADO/INICIADO
//   onAsignarNuevaVisita(fila, nombre, fechaAsignacion, expediente) — solo COMPLETADO
//   conExpediente — campo opcional «Expediente» (solo dígitos, 1-6): quien
//     asigna es quien conoce el caso (decisión 2026-10-19). Vacío = NUEVO.
//
// La fila completa de onAsignar identifica la visita y lo que se vio al elegir.
// ═══════════════════════════════════════════════════════════════
function useAgendaRules(active, rows) {
  const [rules, setRules] = useStateVC(null);
  useEffectVC(() => {
    if (!active) return;
    let current = true;
    const update = value => { if (current) setRules(value || {}); };
    leerConfigAgenda({ onActualizado: update }).then(update).catch(() => update({}));
    return () => { current = false; };
  }, [active, rows]);
  return rules;
}

function PanelSeleccionInspector({ f, busy, abierto, inspectores, rows, rules,
  onAsignar, onAsignarNuevaVisita, accion, conFecha, conExpediente }) {
  // Hooks antes de cualquier early return (React #310).
  const [fecha, setFecha] = useStateVC('');
  const [aviso, setAviso] = useStateVC('');
  const [expediente, setExpediente] = useStateVC('');
  const [elegido, setElegido] = useStateVC('');   // a quién se tocó: ahí se dice «Asignando…»

  const localRules = useAgendaRules(abierto && rules === undefined, rows);
  const config = rules === undefined ? localRules : rules;
  const asignables = inspectoresAsignables(inspectores);
  if (!abierto || asignables.length === 0) return null;
  const est = normalizarEstado(f['ESTADO VISITA'] || f[13] || '');
  // La acción llega explícita desde el caller. Antes se deducía del estado
  // de la fila ("si está COMPLETADO, crear visita nueva"), que es la raíz de
  // que un botón rotulado "+ Nueva visita" terminara asignando: el panel
  // adivinaba. `accion` se impone; el fallback conserva el comportamiento
  // viejo para los callers que todavía no la pasan (Agenda).
  const esNueva = accion ? accion === 'nueva' : (est === 'COMPLETADO' && !!onAsignarNuevaVisita);

  // Sin mínimo: también se asigna para un día anterior (2026-10-30, decisión
  // del usuario), cuando la visita ya se hizo y se registra después.
  const maxIso = _isoSumandoDias(90);

  const ddmmaaaa = fecha ? _isoADDMMAAAA(fecha) : hoyDDMMAAAA();
  function elegir(nombre) {
    const exp = conExpediente ? expediente : '';
    setElegido(nombre);
    if (esNueva && onAsignarNuevaVisita) onAsignarNuevaVisita(f._idx, nombre, ddmmaaaa, exp, config);
    else onAsignar(f._idx, nombre, f, ddmmaaaa, exp, config);
  }

  function cambiarFecha(v) {
    setFecha(v);
    setAviso(avisoFechaAsignacion(v));
  }

  return (
    <div style={{
      marginTop: 10, padding: 10, background: 'var(--gris-bg)', borderRadius: 'var(--r-card)',
      display: 'flex', flexDirection: 'column', gap: 6,
    }}>
      <div style={{ fontSize: 'var(--fs-1)', color: 'var(--texto-suave)', marginBottom: 2 }}>
        {esNueva ? 'Crear nueva visita y asignar a:'
          : est === 'INICIADO' ? 'Reasignar (conserva el avance) a:'
          : 'Asignar a:'}
      </div>

      {/* Fecha de la asignación: anterior o posterior a hoy. Vacío = hoy.
          Solo donde el caller lo pide (Buscar y Agenda). */}
      {conFecha && (
      <div className="psi-fecha">
        <label htmlFor={'psi-f-' + f._idx}>Para el día</label>
        <input id={'psi-f-' + f._idx} type="date" value={fecha}
          max={maxIso}
          onChange={e => cambiarFecha(e.target.value)} />
        <button type="button" className="vc-btn"
          onClick={() => { setFecha(''); setAviso(''); }}
          aria-pressed={!fecha}>Hoy</button>
      </div>
      )}
      {conFecha && aviso && <div className="psi-aviso">{aviso}</div>}

      {/* Expediente del caso: lo conoce quien asigna, no el visitador en
          campo. Opcional; número con letra al final si la lleva (331A); vacío = NUEVO. */}
      {conExpediente && (
        <div className="psi-exp">
          <label htmlFor={'psi-e-' + f._idx}>Expediente <small>(opcional)</small></label>
          <input id={'psi-e-' + f._idx} type="text" autoComplete="off"
            placeholder="NUEVO" maxLength={7} value={expediente}
            onChange={e => setExpediente(limpiarExpediente(e.target.value))} />
        </div>
      )}

      {asignables.map(i => {
        const slot = assignmentCapacity(rows, esNueva ? null : f, ddmmaaaa, i.nombre, config);
        const disabled = busy || !config || !!slot.reason;
        return (
        <button key={i.nombre} type="button" title={slot.reason}
          onClick={() => elegir(i.nombre)} disabled={disabled} style={{
            background: 'var(--superficie)', border: '1px solid var(--borde)', borderRadius: 'var(--r-ctl)',
            padding: '8px 10px', fontFamily: 'inherit', fontSize: 'var(--fs-1)', textAlign: 'left',
            cursor: disabled ? 'not-allowed' : 'pointer', minHeight: 44,
          }}>
          {i.nombre}
          {i.cargo && <span style={{ color: 'var(--texto-suave)', fontSize: 'var(--fs-1)' }}> · {i.cargo}</span>}
          <small style={{ display: 'block', color: 'var(--texto-suave)' }}>
            {busy && elegido === i.nombre ? 'Asignando…' : !config ? 'Consultando cupos…' : slot.reason
              ? slot.reason
              : (slot.used >= slot.limit ? 'Completo · ' : '') + slot.used + ' de ' + slot.limit}
          </small>
        </button>
        );
      })}
    </div>
  );
}

// Envío común, también para Deshacer. gasPost lanza con la respuesta del
// servidor. Si llega un rechazo directo, se conserva igual el conflicto.
async function enviarAsignacionVisita(payload) {
  const r = await gasPost(payload);
  if (r && (r.ok === false || r.conflicto || r.tope)) {
    const error = new Error(r.error || 'No se pudo cambiar la asignación.');
    error.respuesta = r;
    throw error;
  }
  invalidarCache('visitas');
  return r;
}

// También se recarga si se perdió la respuesta después de escribir.
async function avisarErrorAsignacion(error, recargar) {
  const aviso = avisoConflictoAsignacion(error);
  invalidarCache('visitas');
  await recargar();
  if (aviso) await appAlert(aviso, { tono: 'aviso', titulo: error.respuesta && error.respuesta.tope ? 'Día completo' : 'Visita modificada' });
  else await appAlert(error.message, { tono: 'error', titulo: tituloFallo('No se pudo cambiar la asignación', error) });
}

// Asignar o reasignar una visita (admin). Lo usan Buscar y la Semana de
// Inicio. Relevar una INICIADA no es lo mismo que asignar una pendiente: el
// backend conserva el estado, pero por la regla del diligenciador el
// inspector anterior deja de verla, y su borrador local (localStorage) no
// viaja — por eso se confirma. Devuelve false si el admin canceló; lanza si
// el webhook falla.
async function asignarVisitaAdmin(fila, inspector, f, fechaAsignacion, expediente, rows, config) {
  if (!f || f._idx !== fila) throw new Error('No se pudo identificar la visita.');
  const plan = planAsignacionVisita(f, { inspector, fecha: fechaAsignacion || hoyDDMMAAAA(), expediente });
  if (plan.bloqueo) {
    await appAlert(plan.bloqueo, { titulo: 'No se pudo asignar', tono: 'aviso' });
    return false;
  }
  const slot = assignmentCapacity(rows, f, plan.payload.fechaAsignacion, inspector, config);
  if (slot.reason) {
    await appAlert(slot.reason, { titulo: 'No se pudo asignar', tono: 'aviso' });
    return false;
  }
  if (plan.confirmacion) {
    const ok = await appConfirm(plan.confirmacion,
      { titulo: 'Reasignar visita iniciada', btnOk: 'Reasignar', tono: 'aviso' });
    if (!ok) return false;
  }
  await enviarAsignacionVisita(plan.payload);
  return true;
}

// El <input type="date"> habla ISO; BD habla DD/MM/YYYY (regla de fechas).
// La conversión se hace acá y nunca se manda un Date ni un ISO al backend.
function _isoSumandoDias(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
    '-' + String(d.getDate()).padStart(2, '0');
}
function _isoADDMMAAAA(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? (m[3] + '/' + m[2] + '/' + m[1]) : '';
}
// Fin de semana y festivos no se bloquean: el inspector a veces va un
// sábado. Solo se avisa, la decisión es del admin. Compartido por
// PanelSeleccionInspector y la confirmación de jornada de Agenda.
function avisoFechaAsignacion(iso) {
  if (!iso) return '';
  const d = parsearFecha(_isoADDMMAAAA(iso));
  if (!d) return '';
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  // El reloj de la tarjeta («N días sin iniciar») cuenta desde esta fecha.
  if (d < hoy) return 'Fecha anterior: los días sin iniciar se cuentan desde ese día.';
  const dow = d.getDay();
  if (dow === 0 || dow === 6) return 'Cae en fin de semana.';
  if (typeof esDiaHabil === 'function' && !esDiaHabil(d)) return 'Es festivo.';
  return '';
}


// Exponer al scope global del bundle (mismo patrón que el resto de los componentes)
window.EstadoAnillo            = EstadoAnillo;
window.BotonPdfRadicado        = BotonPdfRadicado;
window.abrirPqr                = abrirPqr;
window.PanelSeleccionInspector = PanelSeleccionInspector;
