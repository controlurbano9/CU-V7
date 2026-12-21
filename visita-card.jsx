// ═══════════════════════════════════════════════════════════════
// visita-card.jsx — La tarjeta de visita y sus piezas compartidas
//
//   CaseCard                  Inicio y agendas, en bloque, renglón o chip
//   TarjetaVisita             Listas de Buscar y Mis visitas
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

function PersonDot({ name, people }) {
  const color = colorResponsable(name, people);
  return color < 0 ? null : <i aria-hidden="true" className="case-dot" style={{ background: COLORES_RESPONSABLE[color] }} />;
}

function PersonFilter({ label, value, onChange, options, people }) {
  return (
    <div className="person-filter" role="group" aria-label={label}>
      {options.map(({ key, name, text }) => (
        <button type="button" key={key} aria-pressed={key === value} title={name && nombrePropio(name)}
          onClick={() => onChange(key)}>
          {name && <PersonDot name={name} people={people} />}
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
function CaseCard({ item, options, density = 'bloque', people, onOpen, onAssign, expanded,
  action, children, className = '', ...attrs }) {
  const chip = density === 'chip';
  const line = caseCardLines(item, { ...options, chip });
  const person = line.person && <><PersonDot name={line.owner} people={people} />{line.person}</>;
  const time = line.time && <span className="case-time">{line.time}</span>;
  const type = line.inspection && <span className="case-type">Inspección</span>;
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
        onClick={e => { e.stopPropagation(); onOpen(); }}>{line.title}</button>
      {line.place && <span className="case-place">{line.place}</span>}
      {ref}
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
// TarjetaVisita — la misma visita dice lo mismo en toda la app, en el mismo
// orden: estado y tiempo → dirección → radicado · barrio · comuna → lo que
// falta → una acción. Lo que dice sale de tarjetaVisita (utils.js); aquí
// solo se pinta.
//
//   densidad 'tarjeta' (Mis visitas en el celular) o 'renglon' (Semana,
//   Alertas, Buscar y Mis visitas con panel). En renglón el estado va al
//   comienzo del renglón de datos.
//
// Tocar la tarjeta abre la ficha (`onAbrir`, por defecto «Ver datos»): ya no
// hay botón «Ver datos». La acción (Iniciar / Continuar) es la única llena;
// «Cómo llegar» va como icono y solo en asignadas e iniciadas.
//
// Props para lo propio de cada pantalla, sin copiar la tarjeta:
//   opts        se pasan a tarjetaVisita (estado, veTodo, puede)
//   accion      { texto, fn } reemplaza la acción (Buscar: «Asignar»);
//               null la quita (con panel la acción vive en la ficha)
//   onAccion    (fila, f) para la acción por defecto
//   tiempo      reemplaza el texto de tiempo (Atención: el motivo); lo pintan
//               en rojo urgente y también la demora de la tarjeta (t.demora)
//   sinTiempo   la Semana: el día ya es el tiempo
//   expediente se muestra junto al radicado en las completadas de Buscar
//   ident, ubic nodos que reemplazan radicado y ubicación (Buscar resalta lo
//               buscado)
//   radicada    con la fecha de radicado (solo Buscar)
//   aviso       renglones extra bajo «Falta» (coincidencias, quién la lleva)
//   inspector   nodo que reemplaza el nombre (la Semana: reasignar)
//   n, extra, pie, sel, arrastre  número de parada, botones extra (↑↓),
//               panel debajo, seleccionada, props de arrastre
//   marca       punto rojo antes de la dirección: la visita está en Atención
//               (la Semana de Inicio la señala sin repetirla)
// ═══════════════════════════════════════════════════════════════
function TarjetaVisita({ f, densidad, opts, accion, onAccion, onAbrir, tiempo, urgente, sinTiempo,
  expediente, ident, ubic, radicada, aviso, inspector, n, extra, pie, sel, arrastre, marca, mapa }) {
  const t = tarjetaVisita(f, Object.assign({ puede: puedeDiligenciar(f) }, opts));
  // Inspección al lugar: cita fija con las partes (en la Semana, solo la hora).
  const dil = inspeccionVisitaTexto(f, { sinDia: !!sinTiempo });
  const renglon = densidad === 'renglon';
  const acc = accion === null ? null
    : accion ? accion
    : t.accion ? { texto: t.accion, fn: () => onAccion && onAccion(f._idx, f) } : null;
  const abrir = () => onAbrir ? onAbrir(f) : (window.abrirVisitaDetail && window.abrirVisitaDetail(f));
  const sinPropagar = (fn) => (e) => { e.stopPropagation(); fn(); };
  // Esta visita se está abriendo (irContinuar, app.jsx): filete de tinta y
  // «Abriendo» en su botón, en cualquier pantalla donde esté.
  const abriendo = useAbriendoVisita() === f._idx;
  const tiempoTxt = sinTiempo ? '' : (tiempo != null ? tiempo : t.tiempo);
  // En rojo por demora (t.demora, la misma clasificación de Buscar) o por
  // urgencia, aunque la pantalla pase su propio tiempo: en Atención el texto es
  // el motivo («132 días sin iniciar») y salía en tinta normal (auditoría de
  // diseño, F15).
  const tiempoNodo = tiempoTxt
    ? <span className={(urgente || t.demora) ? 'tv-demora' : ''}>{tiempoTxt}</span>
    : null;
  const estadoNodo = <><EstadoAnillo estado={t.estado} /><b>{t.estadoTxt}</b>{tiempoNodo && <> · {tiempoNodo}</>}</>;
  const identNodo = ident || (t.ident.principal
    ? <span className={'tv-rad' + (t.ident.secundario ? ' exp-tag' : '')} title={t.ident.secundario || undefined}>{t.ident.principal}</span>
    : null);
  const ubicNodo = ubic || (t.ubic ? <span>{t.ubic}</span> : null);
  const inspNodo = inspector || (t.inspector ? <span>{t.inspector}</span> : null);
  const meta = [renglon && <span key="e" className="tv-est">{estadoNodo}</span>, expediente, identNodo, ubicNodo,
    // En la pendiente el tiempo ya dice desde cuándo está radicada.
    radicada && t.radicada && t.estado !== 'PENDIENTE' && <span key="r">radicada {t.radicada}</span>, inspNodo].filter(Boolean);

  return (
    <article className={'tv tv-' + (renglon ? 'renglon' : 'tarjeta') + ' tv-e-' + t.estado.toLowerCase() + (sel ? ' sel' : '') + (abriendo ? ' abriendo' : '')}
      aria-current={sel || undefined} aria-busy={abriendo || undefined} onClick={abrir} {...(arrastre || {})}>
      {n && <span className="tv-n" aria-label={'Parada ' + n}>{n}</span>}
      <div className="tv-txt">
        {!renglon && <div className="tv-est">{estadoNodo}</div>}
        {/* La dirección es el control de teclado de la tarjeta. */}
        <button type="button" className="tv-dir" title={t.dir} aria-pressed={sel != null ? !!sel : undefined}
          onClick={sinPropagar(abrir)}>
          {marca && <span className="tv-marca" role="img" aria-label="En Atención" title="Está en Atención"></span>}
          {t.dirVisible}</button>
        <div className="tv-meta">
          {meta.map((m, i) => <React.Fragment key={i}><span className="tv-m">{m}{i < meta.length - 1 && <span className="tv-sep"> ·</span>}</span>{' '}</React.Fragment>)}
        </div>
        {dil && <div className="tv-meta tv-cita"><b>{dil.texto}</b></div>}
        {aviso}
      </div>
      {(acc || (t.mapa && mapa !== false) || extra) && (
        <div className="tv-acc" onClick={(e) => e.stopPropagation()}>
          {acc && (abriendo
            ? <button type="button" className="tv-btn" aria-busy="true" disabled><span className="spinner-btn" aria-hidden="true" />Abriendo</button>
            : <button type="button" className="tv-btn" onClick={acc.fn}>{acc.texto}</button>)}
          {/* Con palabras: el icono solo se adivina (2026-10-30, decisión del
              usuario). `mapa`: 'icono' donde no cabe el texto, false donde no va. */}
          {t.mapa && mapa !== false && <BotonMapaVisita f={f} variante={mapa === 'icono' ? 'icono' : 'texto'} />}
          {extra}
        </div>
      )}
      {pie && <div className="tv-pie" onClick={(e) => e.stopPropagation()}>{pie}</div>}
    </article>
  );
}

// ═══════════════════════════════════════════════════════════════
// BotonPdfRadicado — abre el PDF de la PQR original en el visor de la app.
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
// `onAbrir(e)` (opcional): quien lo aloja puede tomar el clic con
// e.preventDefault(); si no, abre el visor (visor-pqr.jsx). El PDF ya no es
// público (2026-11-05): LINK_PDF_RADICADO solo dice que existe.
function BotonPdfRadicado({ f, titulo, onAbrir }) {
  const link = linkPdfRadicado(f);
  if (!link) return null;
  return (
    <button type="button"
      onClick={(e) => {
        e.stopPropagation();
        if (onAbrir) onAbrir(e);
        if (!e.defaultPrevented) abrirPqr(f['RADICADO']);
      }}
      title={titulo || 'Abrir el PDF de la PQR radicada'}
      className="pqr-chip">
      <Icon.File size={11} /> PQR
    </button>
  );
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
      style={{ flex: 1, minWidth: 100, margin: 0, padding: '8px 12px', fontSize: 13,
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
    if (esNueva && onAsignarNuevaVisita) onAsignarNuevaVisita(f._idx, nombre, ddmmaaaa, exp, config);
    else onAsignar(f._idx, nombre, f, ddmmaaaa, exp, config);
  }

  function cambiarFecha(v) {
    setFecha(v);
    setAviso(avisoFechaAsignacion(v));
  }

  return (
    <div style={{
      marginTop: 10, padding: 10, background: 'var(--gris-bg)', borderRadius: 8,
      display: 'flex', flexDirection: 'column', gap: 6,
    }}>
      <div style={{ fontSize: 13, color: 'var(--texto-suave)', marginBottom: 2 }}>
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
          campo. Opcional y solo dígitos (el backend valida 1-6); vacío = NUEVO. */}
      {conExpediente && (
        <div className="psi-exp">
          <label htmlFor={'psi-e-' + f._idx}>Expediente <small>(opcional, solo números)</small></label>
          <input id={'psi-e-' + f._idx} type="text" inputMode="numeric" autoComplete="off"
            placeholder="NUEVO" maxLength={6} value={expediente}
            onChange={e => setExpediente(e.target.value.replace(/\D+/g, '').slice(0, 6))} />
        </div>
      )}

      {asignables.map(i => {
        const slot = assignmentCapacity(rows, esNueva ? null : f, ddmmaaaa, i.nombre, config);
        const disabled = busy || !config || !!slot.reason;
        return (
        <button key={i.nombre} type="button" title={slot.reason}
          onClick={() => elegir(i.nombre)} disabled={disabled} style={{
            background: 'var(--superficie)', border: '1px solid var(--borde)', borderRadius: 6,
            padding: '8px 10px', fontFamily: 'inherit', fontSize: 13, textAlign: 'left',
            cursor: disabled ? 'not-allowed' : 'pointer', minHeight: 44,
          }}>
          {i.nombre}
          {i.cargo && <span style={{ color: 'var(--texto-suave)', fontSize: 13 }}> · {i.cargo}</span>}
          <small style={{ display: 'block', color: 'var(--texto-suave)' }}>
            {!config ? 'Consultando cupos…' : slot.reason
              ? (slot.used >= slot.limit ? 'Completo · ' : '') + slot.reason
              : slot.used + ' de ' + slot.limit}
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
  else await appAlert(error.message, { tono: 'error', titulo: 'No se pudo cambiar la asignación' });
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
window.TarjetaVisita           = TarjetaVisita;
window.EstadoAnillo            = EstadoAnillo;
window.BotonPdfRadicado        = BotonPdfRadicado;
window.PanelSeleccionInspector = PanelSeleccionInspector;
