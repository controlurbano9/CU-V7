// ═══════════════════════════════════════════════════════════════
// v6/audiencias.jsx — Pestaña «Audiencias» («Citaciones» para el inspector).
//   La agenda del bloque de cupos de Control Urbano (maqueta v5,
//   propuesta-audiencias.html). TASK 3a + 3b (2026-10-21).
//
//   El inspector pide la cita en campo («Pedir cita»: caso de su agenda de hoy
//   o escrito, y uno de los 5 cupos más próximos; sin señal, sus 3 apartados).
//   Vistas: Agenda · Cupos · Lista (Agenda une Hoy y Programadas, 2026-10-27). ADMIN ve todo, libera cupos y copia las
//   «Citaciones visitas completadas» para pegarlas en el Excel; SUPERVISOR
//   entra filtrado por su nombre y solo gestiona sus novedades; INSPECTOR
//   solo lectura, en «Mis citas». No es una pestaña de alertas.
//
//   Datos: agendaAudiencias (todos los cupos con estado, una lectura),
//   listarNovedades y, solo admin, listaDiariaExcel. La lógica va en
//   utils.js (tests/audiencias-pantalla.test.js); aquí solo se pinta.
//
//   Piezas (2026-11-04): HojaAU es el marco de todas las hojas (teclado
//   incluido); VistaAgenda, VistaCupos y VistaLista son las tres vistas;
//   CompletadasCaja y PedidasHoyCaja, las cajas del admin. AudienciasScreen
//   lee los datos, guarda la vista y los filtros, y abre una hoja a la vez.
//   VistaCupos es dueña de sus filtros, su selección y sus hojas.
// ═══════════════════════════════════════════════════════════════
const { useState: useStateAU, useEffect: useEffectAU, useMemo: useMemoAU, useRef: useRefAU } = React;

// Hojas de Audiencias con teclado: el foco entra a la hoja al abrir, Escape
// la cierra, Tab no sale de ella y al cerrar vuelve a donde estaba (mismo
// patrón que la Semana y que appConfirm).
// Solo responde la hoja que tiene el foco: con un appConfirm encima (p. ej.
// «¿Liberar la cita?») el foco está en el diálogo y Escape cierra solo el
// diálogo. Antes cerraba también la hoja de atrás.
var _AU_ENFOCABLES = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), ' +
  'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function useHojaTecladoAU(onCerrar) {
  const ref = useRefAU(null);
  const cerrarRef = useRefAU(onCerrar);
  cerrarRef.current = onCerrar;
  useEffectAU(function () {
    const previo = document.activeElement;
    const x = ref.current && ref.current.querySelector('.au-x');
    if (x) x.focus();
    const onKey = function (e) {
      const hoja = ref.current;
      if (!hoja) return;
      const act = document.activeElement;
      // El foco en otro diálogo (o en otra hoja): esta no es la de arriba.
      if (act && act !== document.body && !hoja.contains(act)) return;
      // Una hoja abierta dentro de esta («Reprogramar» dentro de «Cita»): el
      // foco está en la de adentro y es ella la que responde.
      const otra = act && act.closest ? act.closest('.au-hoj-ovl') : null;
      if (otra && otra !== hoja) return;
      if (e.key === 'Escape') { cerrarRef.current(); return; }
      if (e.key !== 'Tab') return;
      const foco = hoja.querySelectorAll(_AU_ENFOCABLES);
      if (!foco.length) return;
      const primero = foco[0], ultimo = foco[foco.length - 1];
      if (e.shiftKey && (act === primero || !hoja.contains(act))) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && (act === ultimo || !hoja.contains(act))) { e.preventDefault(); primero.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return function () {
      window.removeEventListener('keydown', onKey);
      if (previo && previo.focus && document.contains(previo)) previo.focus();
    };
  }, []);
  return ref;
}

// Copia local de la agenda por rol (2026-10-22): la pestaña abre al instante
// con lo último que se leyó y se actualiza por detrás; con la firma, el
// backend responde «sin cambios» en ~100 bytes.
var _AU_CLAVE_COPIA = 'cu_audiencias_v1_';
// Separar las copias al cambiar el alcance de la agenda o el acceso al Excel.
// Se conserva la clave anterior si sigue vigente el alcance original.
function hearingCacheKey(session) {
  const scope = (user) => ['verTodo', 'cupos'].map(key => Number(puede(key, user))).join('');
  const current = scope(session);
  return current === scope(session.rol) ? session.rol : session.rol + '_' + current;
}
function _auLeerCopia(rol) {
  try { return JSON.parse(localStorage.getItem(_AU_CLAVE_COPIA + rol) || 'null'); } catch (e) { return null; }
}
function _auGuardarCopia(rol, r) {
  try { localStorage.setItem(_AU_CLAVE_COPIA + rol, JSON.stringify(r)); } catch (e) {}
}

// El «hoy» de la pantalla. Los bancos de QA lo fijan con window._AU_HOY
// (fecha ISO) para tener datos estables; en la app es el reloj.
function _auHoy() {
  try {
    if (window._AU_HOY) return new Date(window._AU_HOY + 'T00:00:00');
  } catch (e) {}
  return new Date();
}

var _AU_DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
var _AU_DIAS_LARGO = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
var _AU_MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// 'Lun 05/04' para las cabeceras de día.
function _auDiaCorto(fechaTxt) {
  const d = parsearFecha(fechaTxt);
  if (!d) return fechaTxt;
  return _AU_DIAS[d.getDay()] + ' ' + String(d.getDate()).padStart(2, '0') + '/' +
    String(d.getMonth() + 1).padStart(2, '0');
}

// 'lunes 5 de abril de 2027' para el título de Hoy.
function _auFechaLarga(fechaTxt) {
  const d = parsearFecha(fechaTxt);
  if (!d) return fechaTxt;
  return _AU_DIAS_LARGO[d.getDay()] + ' ' + d.getDate() + ' de ' + _AU_MESES[d.getMonth()] +
    ' de ' + d.getFullYear();
}

// '43.123.456' a partir de dígitos sueltos.
function _auDocPuntos(doc) {
  return String(doc || '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

// 'C.C. 43.123.456' o «Sin documento» en gris. El backend guarda la
// constancia del «No aportó documento» como NO APORTA.
function _auDocTxt(c) {
  const d = String((c && c.documentoCitado) || '').trim();
  if (d && !/^NO\s*APORT/i.test(d)) return 'C.C. ' + _auDocPuntos(d);
  return <span className="au-sindoc">Sin documento</span>;
}

function _auMayus(t) { return t ? t.charAt(0).toUpperCase() + t.slice(1) : t; }

// El caso de una cita como se muestra: «Exp. N», el radicado o la orden.
function _auCaso(c) {
  // Con expediente, una etiqueta con borde (sin color: el color es del estado).
  if (c.expediente && c.expediente !== 'NUEVO') return <span className="exp-tag">Exp. {c.expediente}</span>;
  return c.radicado || (c.ordenPolicia ? 'Orden ' + c.ordenPolicia : '');
}

var _AU_SVG_COPIAR = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="9" y="9" width="12" height="12" rx="2"></rect>
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
  </svg>
);

// ── Armazón de las hojas ────────────────────────────────────────
// Velo, hoja y cabecera con título y ×, con el teclado de useHojaTecladoAU.
// Antes cada hoja repetía este marco a mano (siete copias).
function HojaAU({ titulo, clase, onCerrar, children }) {
  const hojaRef = useHojaTecladoAU(onCerrar);
  return (
    <div ref={hojaRef} className="au-hoj-ovl on" role="dialog" aria-modal="true" aria-label={titulo}
      onClick={function (e) { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className={'au-hoj' + (clase ? ' ' + clase : '')}>
        <div className="au-hoj-cab">
          <div className="t"><b>{titulo}</b></div>
          <button type="button" className="au-x" aria-label="Cerrar" onClick={onCerrar}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Chip de alternar (filtros, días, horas, motivos): el estado va en aria-pressed.
function ChipAU({ on, onClick, children }) {
  return <button type="button" className={'au-chip' + (on ? ' on' : '')}
    aria-pressed={on ? 'true' : 'false'} onClick={onClick}>{children}</button>;
}

// «Sust. Patricia López» / «Insp. Alejandro Hernández»: en las filas salen dos
// personas y sin rótulo no se sabía cuál era cuál.
function _auSust(nombre) { return nombre ? 'Sust.\u00a0' + titleCaseNombre(nombre) : 'sin sustanciador'; }
function _auInsp(nombre) { return nombre ? 'Insp.\u00a0' + titleCaseNombre(nombre) : ''; }

// ── El caso arriba de cada hoja (2026-12-10) ───────────────────
// La dirección manda; debajo, en gris, el expediente (o «Sin expediente»),
// el radicado, la fecha de radicación y el barrio. `children`: un renglón
// más (el citado, la visita anterior).
function FichaCasoAU({ caso, children }) {
  const k = caso || {};
  const exp = k.expediente && k.expediente !== 'NUEVO' ? k.expediente : '';
  const id = k.radicado || (k.ordenPolicia ? 'Orden ' + k.ordenPolicia : '');
  const resto = [k.direccion ? id : '', k.fechaRad ? 'rad. ' + k.fechaRad : '',
    k.barrio ? titleCaseNombre(k.barrio) : ''].filter(Boolean).join(' · ');
  return (
    <div className="au-ficha">
      <b>{k.direccion || id || 'Caso sin datos'}</b>
      <span>{exp ? <span className="exp-tag">Exp. {exp}</span> : 'Sin expediente'}{resto ? ' · ' + resto : ''}</span>
      {children}
    </div>
  );
}

// El caso con lo que falte tomado de su visita más reciente.
function _auCasoConVisita(base, f) {
  const v = f ? casoDeVisitaAudiencias(f) : {};
  const b = base || {};
  const d = f ? parsearFecha(f['FECHA RADICADO'] || '') : null;
  return {
    radicado: b.radicado || v.radicado || '',
    ordenPolicia: b.ordenPolicia || v.ordenPolicia || '',
    direccion: b.direccion || v.direccion || '',
    barrio: b.barrio || v.barrio || '',
    expediente: (b.expediente && b.expediente !== 'NUEVO' ? b.expediente : '') || v.expediente || '',
    fechaRad: d ? formatearFecha(d) : ''
  };
}

// ── Hoja «Pedir cita» ──────────────────────────────────────────
// Caso (agenda de hoy del inspector o escrito) y uno de los 5 cupos más
// próximos; sin señal, sus cupos apartados. Al reservar, la fecha, la hora y
// el sustanciador en grande para copiarlos a la citación de papel.
// `casoInicial` (opcional): el caso ya puesto, cuando se pide desde la visita.
function PedirCitaHoja({ usuario, agenda, cuposIniciales, casoInicial, onCerrar, onReservada, nuevaAudiencia }) {
  const [filas, setFilas] = useStateAU([]);
  const [caso, setCaso] = useStateAU(casoInicial || null);
  // Con el caso de la visita, la casilla lo muestra (si no está en la agenda de
  // hoy, no habría otra señal de cuál quedó elegido).
  const [texto, setTexto] = useStateAU(casoInicial ? (casoInicial.radicado || casoInicial.ordenPolicia || '') : '');
  const [cupos, setCupos] = useStateAU(cuposIniciales || null);    // null = cargando
  const [sinSenal, setSinSenal] = useStateAU(!navigator.onLine);
  const [elegido, setElegido] = useStateAU(null);
  const [enviando, setEnviando] = useStateAU(false);
  const [error, setError] = useStateAU('');
  // El servidor respondió con error al leer los cupos (no es «sin señal»,
  // auditoría de diseño, F30): se dice con «Reintentar».
  const [errorCupos, setErrorCupos] = useStateAU('');
  const [hecha, setHecha] = useStateAU(null);    // {cupo, caso, encolado}

  async function cargarCupos(enSilencio) {
    if (!enSilencio) setCupos(null);
    setError('');
    setErrorCupos('');
    if (!navigator.onLine) { setSinSenal(true); setCupos(cuposApartadosGuardados()); return; }
    try {
      const r = await listarCuposAudiencias();
      setSinSenal(false);
      setCupos(opcionesPedirCita(r.cupos || [], 5));
    } catch (e) {
      // Sin red de verdad: sus cupos apartados, como siempre. Si el servidor
      // respondió con error, es un fallo del servicio: no se pasa a «sin
      // señal» (F30). En el refresco por detrás (enSilencio) los cupos ya
      // puestos siguen a la vista y no se pinta el error.
      if (esErrorSinRed(e)) { setSinSenal(true); setCupos(cuposApartadosGuardados()); return; }
      setSinSenal(false);
      if (!enSilencio) setErrorCupos(e.message || 'No se pudieron leer los cupos libres.');
    }
  }
  useEffectAU(function () {
    // Con los cupos ya precargados se abre al instante y se refresca por detrás.
    cargarCupos(!!cuposIniciales);
    leerVisitas().then(function (r) { setFilas((r && r.datos) || []); }).catch(function () {});
  }, []);

  const hoyD = _auHoy();
  const hoyTxt = formatearFecha(hoyD);
  const agendaHoy = useMemoAU(function () {
    return casosAgendaHoyAudiencias(filas, String(usuario.usuario || '').toUpperCase(), hoyD);
  }, [filas]);
  const sugerencias = useMemoAU(function () { return sugerirCasosAudiencias(filas, texto, 5); }, [filas, texto]);
  const casoEscrito = !caso && texto.trim()
    ? (normOrdenAudiencias(texto) ? { radicado: '', ordenPolicia: texto.trim() } : { radicado: texto.trim(), ordenPolicia: '' })
    : null;
  const casoFinal = caso || casoEscrito;
  // Pedida desde un caso (la cita, la ficha, la visita, «Pedir cita para…»):
  // el caso queda fijo, sin la agenda de hoy ni «Otro caso» (2026-12-10,
  // decisión del usuario). Dirección y barrio salen de su visita.
  const fijo = !!casoInicial;
  const casoVer = useMemoAU(function () {
    if (!fijo) return null;
    const rad = claveRadicado(casoInicial.radicado || '');
    const ord = normOrdenAudiencias(casoInicial.ordenPolicia || '');
    let f = null;
    filas.forEach(function (x) {
      if (rad ? claveRadicado(x['RADICADO'] || '') === rad : ord && normOrdenAudiencias(ordenPoliciaDe(x)) === ord) f = x;
    });
    return _auCasoConVisita(casoInicial, f);
  }, [filas, casoInicial]);
  // Los cupos por día: el día una vez, cada cupo con su hora y sustanciador.
  const cuposPorDia = useMemoAU(function () {
    const g = [];
    (cupos || []).forEach(function (c) {
      const u = g[g.length - 1];
      if (u && u.fecha === c.fecha) u.cupos.push(c); else g.push({ fecha: c.fecha, cupos: [c] });
    });
    return g;
  }, [cupos]);
  // «Programar nueva audiencia» (2026-12-03) sale de la audiencia de hoy: esa
  // (o una pasada) no la impide; solo una cita de mañana en adelante (para
  // moverla está «Reprogramar»).
  const desdeVigente = nuevaAudiencia ? formatearFecha(new Date(hoyD.getFullYear(), hoyD.getMonth(), hoyD.getDate() + 1)) : hoyTxt;
  const yaTiene = casoFinal ? citaVigenteDelCaso(agenda, casoFinal, desdeVigente) : null;
  const noEnBase = !caso && texto.trim().length >= 5 && !sugerencias.length;

  async function reservar() {
    if (!casoFinal || !elegido || enviando) return;
    setEnviando(true); setError('');
    try {
      const r = await reservarCupoAudiencias(casoFinal, elegido);
      setHecha({ cupo: r.cupo || elegido, caso: casoFinal, encolado: !!r.encolado });
      onReservada();
    } catch (e) {
      setError(e.message || 'No se pudo reservar.');
      setElegido(null);
      cargarCupos();
    }
    setEnviando(false);
  }

  function otra() {
    setHecha(null); setCaso(null); setTexto(''); setElegido(null);
    cargarCupos();
  }

  const etiquetaCaso = function (c) {
    return c.expediente ? 'Exp. ' + c.expediente : (c.radicado || 'Orden ' + c.ordenPolicia);
  };

  return (
    <HojaAU titulo="Pedir cita" clase="au-pedir" onCerrar={onCerrar}>
      {hecha ? (<>
        <div className={'au-pconf ' + (hecha.encolado ? 'cola' : 'ok')}>
          <p className="est">{hecha.encolado ? '⇡ En cola · se confirma al volver la señal' : '✓ Cita confirmada'}</p>
          <p className="f">{_auMayus(_auFechaLarga(hecha.cupo.fecha))}</p>
          <p className="h">{horaBonitaAudiencias(hecha.cupo.hora)}</p>
          {hecha.cupo.sustanciador && <p className="s">Ante <b>{titleCaseNombre(hecha.cupo.sustanciador)}</b></p>}
          {/* Lo que se promete depende de hasta cuándo está garantizado el
              cupo apartado (F04, 2026-12-16): sin esa fecha, no se promete. */}
          {hecha.encolado && (hecha.cupo.venceApartado
            ? <p className="nota">Es tu cupo apartado hasta el {_auDiaCorto(hecha.cupo.venceApartado)}: puedes entregarla. Abre la app con señal antes de ese día para que quede confirmada.</p>
            : <p className="nota">Todavía no está confirmada: no entregues la citación hasta tener señal y ver «Cita confirmada».</p>)}
        </div>
        <FichaCasoAU caso={fijo ? casoVer : hecha.caso} />
        <div className="au-pbotones">
          {!fijo && <button type="button" className="btn-neutro" onClick={otra}>Pedir otra</button>}
          <button type="button" className="btn-principal" onClick={onCerrar}>Listo</button>
        </div>
      </>) : (<>
        {fijo ? <FichaCasoAU caso={casoVer} /> : (
        <fieldset className="au-pgrupo">
          <legend>Caso</legend>
          {agendaHoy.map(function (c) {
            const on = caso && caso.radicado === c.radicado && caso.ordenPolicia === c.ordenPolicia;
            const cita = citaVigenteDelCaso(agenda, c, hoyTxt);
            return (
              <button type="button" key={c.radicado + c.ordenPolicia} className={'au-pcaso' + (on ? ' on' : '')}
                aria-pressed={on ? 'true' : 'false'}
                onClick={function () { setCaso(on ? null : c); setTexto(''); }}>
                <span className="t">{c.direccion || etiquetaCaso(c)}
                  <small>{c.expediente ? <span className="exp-tag">Exp. {c.expediente}</span> : etiquetaCaso(c)}
                    {[titleCaseNombre(c.barrio || ''), cita ? 'cita ' + _auDiaCorto(cita.fecha) : ''].filter(Boolean).map(function (x) { return ' · ' + x; }).join('')}</small>
                </span>
              </button>
            );
          })}
          {/* Sin agenda de hoy la casilla es el caso: sin el rótulo «Otro caso». */}
          <label className="au-potro">{agendaHoy.length ? 'Otro caso' : null}
            <input type="text" value={texto} autoComplete="off" placeholder="Radicado o N° de orden" aria-label="Radicado o N° de orden"
              onChange={function (e) { setTexto(e.target.value); setCaso(null); }} />
          </label>
          {!caso && sugerencias.length > 0 && (
            <div className="au-psugs">
              {sugerencias.map(function (c) {
                return <button type="button" key={c.radicado + c.ordenPolicia} className="au-chip"
                  onClick={function () { setCaso(c); setTexto(c.radicado || c.ordenPolicia); }}>
                  {c.radicado || c.ordenPolicia}</button>;
              })}
            </div>
          )}
          {noEnBase && <p className="au-sindoc">No está en la base</p>}
        </fieldset>
        )}

        <div className="au-pgrupo">
          <b className="au-pleg">Cupo</b>
          {sinSenal && <p className="au-aviso-linea">Sin señal · tus cupos apartados</p>}
          {yaTiene ? (
            <p className="au-aviso-linea">Ya tiene cita: {_auDiaCorto(yaTiene.fecha)} · {horaBonitaAudiencias(yaTiene.hora)} · {titleCaseNombre(yaTiene.sustanciador)}</p>
          ) : errorCupos ? (
            <ErrorCarga compacto titulo="No se pudieron leer los cupos libres." detalle={errorCupos}
              onReintentar={function () { cargarCupos(); }} />
          ) : cupos === null ? (
            <div aria-busy="true"><Esqueleto tipo="renglon" n={3} /></div>
          ) : !cupos.length ? (
            <p className="au-vacio-hoy">{sinSenal ? 'Sin señal y sin cupos apartados' : 'Sin cupos libres'}</p>
          ) : cuposPorDia.map(function (g) {
            return (
              <div className="au-pdia" key={g.fecha}>
                <p className="au-pdia-t">{_auMayus(_auFechaLarga(g.fecha))}</p>
                {g.cupos.map(function (c) {
                  const on = elegido && elegido.idCupo === c.idCupo;
                  return (
                    <label className={'au-pcupo' + (on ? ' on' : '')} key={c.idCupo}>
                      <input type="radio" name="au-pcupo" checked={!!on} onChange={function () { setElegido(c); }} />
                      <span className="t"><b className="hr">{horaBonitaAudiencias(c.hora)}</b>
                        <span className="sus">{titleCaseNombre(c.sustanciador)}</span></span>
                    </label>
                  );
                })}
              </div>
            );
          })}
        </div>
        {error && <p className="au-perror">{error}</p>}
        <button type="button" className="btn-principal au-preservar"
          disabled={!casoFinal || !elegido || !!yaTiene || enviando}
          onClick={reservar}>{enviando ? 'Reservando…' : 'Reservar'}</button>
      </>)}
    </HojaAU>
  );
}

// «Pedir cita» fuera de la pantalla de Audiencias: desde el «+», la ficha y el
// formulario. El inspector ya no tiene esa pestaña (arquitectura 2026-10-27,
// decisión 4). El aviso «Ya tiene cita» sale de la copia local de Audiencias si
// la hay; si no, lo da el servidor al reservar, con la fecha de la cita
// (2026-11-04: antes esta hoja leía la agenda entera cada vez que se abría).
// Sin señal, la hoja ofrece los cupos apartados.
function PedirCitaGlobal({ usuario, casoInicial, onCerrar }) {
  const agenda = useMemoAU(function () {
    const c = _auLeerCopia(hearingCacheKey(usuario));
    return (c && c.cupos) || [];
  }, []);
  return <PedirCitaHoja usuario={usuario} agenda={agenda} casoInicial={casoInicial}
    onCerrar={onCerrar} onReservada={function () {}} />;
}

// ── Hoja «Reprogramar» (2026-11-04, solo admin) ──────────────────
// Los próximos cupos libres (las mismas reglas de «Pedir cita»: 3 días hábiles
// de anticipación, sin novedades) y un motivo opcional. El servidor mueve la
// cita en un solo paso (reprogramarCupo): no queda un momento sin fecha en que
// otro pueda tomar el cupo.
function ReprogramarHoja({ cita, onCerrar, onListo }) {
  const [cupos, setCupos] = useStateAU(null);   // null = cargando
  const [elegido, setElegido] = useStateAU(null);
  const [motivo, setMotivo] = useStateAU('');
  const [enviando, setEnviando] = useStateAU(false);
  const [error, setError] = useStateAU('');
  async function cargarCupos() {
    setCupos(null);
    try {
      const r = await listarCuposAudiencias();
      setCupos((r.cupos || []).filter(function (c) { return c.idCupo !== cita.idCupo; }).slice(0, 8));
    } catch (e) {
      setCupos([]);
      setError(e.message || 'No se pudieron leer los cupos libres.');
    }
  }
  useEffectAU(function () { cargarCupos(); }, []);
  async function confirmar() {
    if (!elegido || enviando) return;
    setEnviando(true); setError('');
    try {
      const r = await reprogramarCupoAudiencias(cita.idCupo, elegido.idCupo, motivo.trim());
      setEnviando(false);
      onListo(r);
    } catch (e) {
      setEnviando(false);
      setError(e.message || 'No se pudo reprogramar.');
      setElegido(null);
      cargarCupos();
    }
  }
  return (
    <HojaAU titulo="Reprogramar" clase="au-pedir" onCerrar={onCerrar}>
      <p className="au-cl-info">{_auCaso(cita)}{cita.citado ? ' · ' + cita.citado : ''}<br />
        <span className="au-sindoc">Ahora: {_auDiaCorto(cita.fecha)} · {horaBonitaAudiencias(cita.hora)} · {titleCaseNombre(cita.sustanciador)}</span></p>
      <div className="au-pgrupo">
        <b className="au-pleg">Nueva fecha</b>
        {cupos === null ? <p className="au-vacio-hoy">Cargando…</p>
          : !cupos.length ? <p className="au-vacio-hoy">Sin cupos libres</p>
          : cupos.map(function (c) {
            const on = elegido && elegido.idCupo === c.idCupo;
            return (
              <label className={'au-pcupo' + (on ? ' on' : '')} key={c.idCupo}>
                <input type="radio" name="au-repro" checked={!!on} onChange={function () { setElegido(c); }} />
                <span className="t">{_auDiaCorto(c.fecha)}/{String(c.fecha).slice(-4)} · {horaBonitaAudiencias(c.hora)}
                  <span className="sus"> · {titleCaseNombre(c.sustanciador)}</span></span>
              </label>
            );
          })}
      </div>
      <div className="au-cl-campo">
        <label htmlFor="au-repro-motivo">Motivo (opcional)</label>
        <input id="au-repro-motivo" type="text" value={motivo} placeholder="Vacaciones del sustanciador, solicitud del citado…"
          onChange={function (e) { setMotivo(e.target.value); }} />
      </div>
      {error && <p className="au-perror">{error}</p>}
      <button type="button" className="btn-principal au-preservar" disabled={!elegido || enviando} onClick={confirmar}>
        {enviando ? 'Reprogramando…' : 'Reprogramar'}
      </button>
    </HojaAU>
  );
}

// ── Hoja «Decretar inspección al lugar» (2026-12-02) ─────────────
// Decisión del usuario: la inspección se programa en la misma audiencia en
// que se decreta, no después. Día (los de la zona del caso, con los 3 días
// hábiles para citar, como la ficha), inspector (lo elige quien decreta; se
// muestra quién hizo la visita anterior) y hora (las ocupadas de ese
// inspector apagadas). Un solo pedido, el de la Agenda (programarInspecciones,
// planDecretarYProgramar). Al terminar, la confirmación con fecha, hora e
// inspector para decirla en la audiencia. Si el caso no deja programar (una
// visita iniciada), se puede solo decretar: queda en «Por programar».
function _auInspTxt(info) {
  return 'Inspección: ' + _auDiaCorto(info.fecha) + ' · ' + horaCortaInspeccion(info.hora) +
    (info.inspector ? ' · ' + nombrePila(info.inspector) : '');
}
// 'DD/MM/YYYY' → 'Mar 22 dic' (con el año si no es el actual): el mismo
// formato que muestra el calendario de «Otra fecha».
function _auDiaMes(fechaTxt) {
  const d = parsearFecha(fechaTxt);
  if (!d) return fechaTxt;
  return ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][d.getDay()] + ' ' + d.getDate() + ' ' + _MESES_CORTOS_HOJA[d.getMonth()] +
    (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : '');
}
function DecretarHoja({ cita, fila, visitas, usuario, onCerrar, onListo, onSoloDecretar, soloProgramar }) {
  const [activos, setActivos] = useStateAU(null);
  const [fecha, setFecha] = useStateAU('');
  // Día (2026-12-16, decisión del usuario): los 3 días sugeridos de la zona
  // del caso y, debajo, un calendario para cualquier día hábil del próximo
  // año. Las sugerencias ayudan, no obligan. Salió la rejilla de 15 días.
  const [otroIso, setOtroIso] = useStateAU('');
  const [otroErr, setOtroErr] = useStateAU('');
  const [inspector, setInspector] = useStateAU('');
  const [hora, setHora] = useStateAU('');
  const [expediente, setExpediente] = useStateAU(expedienteDe(fila) || (cita && cita.expediente !== 'NUEVO' ? cita.expediente || '' : ''));
  const [enviando, setEnviando] = useStateAU(false);
  const [error, setError] = useStateAU('');
  const [hecho, setHecho] = useStateAU(null);
  // Días bloqueados de la Agenda (2026-12-09): las fechas sugeridas los saltan.
  const [bloqueosAg, setBloqueosAg] = useStateAU([]);
  useEffectAU(function () {
    listarInspectoresActivos().then(function (l) { setActivos(l || []); }).catch(function () { setActivos([]); });
    if (veTodasLasVisitas(usuario)) leerConfigAgenda().then(function (c) { setBloqueosAg((c && c.bloqueos) || []); }).catch(function () { /* sin reglas: sin bloqueos */ });
  }, []);
  const delCaso = useMemoAU(function () { return visitasDelCaso(visitas, fila); }, [visitas, fila]);
  const plan = useMemoAU(function () { return inspeccionDelCaso(delCaso, usuario); }, [delCaso, usuario]);
  const inspectores = useMemoAU(function () {
    return inspectoresInspeccion(activos || []).map(function (i) { return i.nombre; });
  }, [activos]);
  const sugeridas = useMemoAU(function () { return sugerenciasInspeccion(fila, visitas, inspector, new Date(), bloqueosAg); },
    [fila, visitas, inspector, bloqueosAg]);
  // Rótulo de las sugeridas: el día de la semana y las comunas de su zona.
  const diaZona = diaGrupoInspeccion(fila);
  const rotuloSug = diaZona
    ? 'Días de su zona · ' + ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes'][diaZona] + ', ' + textoZonaDia(diaZona).toLowerCase()
    : 'Próximos días hábiles';
  const ocupadas = fecha && inspector ? horasOcupadasHoja(visitas, fecha, inspector) : {};
  const nEse = function (n) {
    return fecha ? visitasDelDia(visitas, parsearFecha(fecha), n, true).filter(esInspeccionLugar).length : 0;
  };
  // Una hora que deja de estar libre al cambiar día o inspector se suelta.
  useEffectAU(function () { if (hora && ocupadas[horaAudienciasMin(hora)]) setHora(''); }, [fecha, inspector]);
  // El caso arriba de la hoja, con el expediente que se está escribiendo.
  const casoFicha = Object.assign(_auCasoConVisita(cita ? { radicado: cita.radicado, ordenPolicia: cita.ordenPolicia } : null, fila),
    { expediente: expediente.trim() });
  // Calendario de «Otro día»: misma regla que el panel de la Agenda
  // (de hoy en adelante, hábil, máximo un año; opcionFechaLibreHoja).
  const hoyD = new Date();
  const otroMin = isoDeFechaHoja(hoyD);
  const otroMax = isoDeFechaHoja(new Date(hoyD.getFullYear(), hoyD.getMonth(), hoyD.getDate() + DIAS_MAX_OTRO_DIA_HOJA));
  const otroElegido = otroIso && !otroErr ? opcionFechaLibreHoja(fila, otroIso, hoyD) : null;
  function elegirOtro(val) {
    setOtroIso(val);
    if (!val) { setOtroErr(''); return; }
    const r = opcionFechaLibreHoja(fila, val, new Date());
    // Una fecha que no sirve vacía el día: no queda guardable la anterior.
    if (r.error) { setOtroErr(r.error); setFecha(''); }
    else { setOtroErr(''); setFecha(r.fecha); }
  }
  function elegirSugerida(f0) { setFecha(f0); setOtroIso(''); setOtroErr(''); }
  // Un día bloqueado en la Agenda (para todos o para ese inspector) no se programa.
  const bqSel = fecha ? bloqueoDelDia(bloqueosAg, fecha, inspector) : null;
  const completo = !!(fecha && inspector && hora && !bqSel);

  async function confirmar() {
    const pl = planDecretarYProgramar(delCaso, usuario, { fecha: fecha, inspector: inspector, hora: hora, expediente: expediente });
    if (!pl.payload) { setError(pl.bloqueo || 'Falta elegir ' + (pl.falta === 'fecha' ? 'el día' : pl.falta === 'inspector' ? 'el inspector' : 'la hora') + '.'); return; }
    setEnviando(true); setError('');
    try {
      const r = await gasPost(pl.payload);
      const x = (r && r.resultados || [])[0] || {};
      // El conflicto trae del backend «Recarga la Agenda…» (se corrige en el
      // próximo despliegue); aquí va el texto de esta hoja.
      if (!x.ok) throw new Error(x.conflicto ? 'Otra persona cambió esta inspección mientras la programabas. Cierra y vuelve a abrir para ver cómo quedó.'
        : (x.error || 'No se pudo programar la inspección.'));
      const info = { fecha: fecha, hora: hora, inspector: inspector };
      setHecho(info);
      onListo(info);
    } catch (e) {
      setError(e.message || 'No se pudo programar la inspección.');
    }
    setEnviando(false);
  }

  if (hecho) {
    return (
      <HojaAU titulo="Inspección al lugar" clase="au-pedir au-decretar" onCerrar={onCerrar}>
        <div className="au-pconf ok">
          <p className="est">✓ Inspección programada</p>
          <p className="f">{_auMayus(fechaLargaConAnio(hecho.fecha))}</p>
          <p className="h">{horaLargaInspeccion(hecho.hora)}</p>
          <p className="s">Inspector <b>{titleCaseNombre(hecho.inspector)}</b></p>
        </div>
        <FichaCasoAU caso={casoFicha} />
        <button type="button" className="btn-principal au-preservar" onClick={onCerrar}>Listo</button>
      </HojaAU>
    );
  }
  return (
    <HojaAU titulo={soloProgramar ? 'Programar inspección al lugar' : 'Decretar inspección al lugar'} clase="au-pedir au-decretar" onCerrar={onCerrar}>
      <FichaCasoAU caso={casoFicha}>
        {plan.inspector && plan.fijo && <span>Visita anterior: {titleCaseNombre(plan.inspector)}</span>}
      </FichaCasoAU>
      {!plan.puede ? (
        <>
          <p className="au-perror">{plan.motivo || 'Este caso no deja programar la inspección todavía.'}</p>
          {onSoloDecretar && <p className="au-sindoc">Se puede dejar decretada: queda en «Por programar» y se programa cuando se pueda.</p>}
          {onSoloDecretar && <button type="button" className="btn-neutro au-preservar" disabled={enviando}
            onClick={async function () {
              setEnviando(true); setError('');
              try { await onSoloDecretar(); } catch (e) { setError(e.message || 'No se pudo decretar.'); setEnviando(false); }
            }}>{enviando ? 'Enviando…' : 'Solo decretar'}</button>}
          {error && <p className="au-perror">{error}</p>}
        </>
      ) : (
        <>
          <div className="au-pgrupo">
            <b className="au-pleg">Día</b>
            <span className="au-dec-sub">{rotuloSug}</span>
            <div className="au-dec-ops">
              {sugeridas.map(function (o) {
                return <ChipAU key={o.fecha} on={fecha === o.fecha && !otroIso} onClick={function () { elegirSugerida(o.fecha); }}>
                  {_auDiaMes(o.fecha)}{o.n ? ' · ' + o.n + (o.n === 1 ? ' inspección' : ' inspecciones') : ''}</ChipAU>;
              })}
            </div>
            <div className={'au-dec-cal' + (otroElegido && !otroElegido.error ? ' on' : '')}>
              <label htmlFor="au-dec-otro">Otra fecha</label>
              <input id="au-dec-otro" type="date" min={otroMin} max={otroMax} value={otroIso}
                aria-invalid={otroErr ? 'true' : 'false'} aria-describedby={otroErr ? 'au-dec-otro-err' : undefined}
                onChange={function (e) { elegirOtro(e.target.value); }} />
              {otroElegido && !otroElegido.error && (
                <span>{otroElegido.dia}{otroElegido.suZona ? '' : ' · ' + textoZonaDia(zonaDelDia(otroElegido.fecha)) + (diaZona ? ', no es el día de su zona' : '')}</span>
              )}
            </div>
            {otroErr && <p id="au-dec-otro-err" className="au-perror">{otroErr}</p>}
            {bqSel && <p className="au-perror">{'Ese día está bloqueado' + (bqSel.inspector ? ' para ' + nombrePila(bqSel.inspector) : '') + ': ' + bqSel.motivo + '.'}</p>}
          </div>
          <div className="au-pgrupo">
            <b className="au-pleg">Inspector</b>
            <div className="au-dec-ops">
              {activos === null ? <span className="au-sindoc">Cargando…</span> : inspectores.map(function (n) {
                const k = nEse(n);
                return <ChipAU key={n} on={inspector === n} onClick={function () { setInspector(n); }}>
                  {nombreCorto(n)}{fecha ? ' · ' + k + ' ese día' : ''}</ChipAU>;
              })}
            </div>
          </div>
          <div className="au-pgrupo">
            <b className="au-pleg">Hora</b>
            <div className="au-dec-ops">
              {HORAS_INSPECCION.map(function (h) {
                const oc = !!ocupadas[horaAudienciasMin(h)];
                return (
                  <button type="button" key={h} className={'au-chip' + (hora === h ? ' on' : '')} disabled={oc}
                    aria-pressed={hora === h ? 'true' : 'false'} title={oc ? 'Ocupada' : ''}
                    onClick={function () { setHora(h); }}>{horaCortaInspeccion(h)}</button>
                );
              })}
            </div>
          </div>
          <div className="au-cl-campo">
            <label htmlFor="au-dec-exp">Expediente</label>
            <input id="au-dec-exp" type="text" inputMode="numeric" value={expediente} placeholder="Vacío si aún no tiene"
              onChange={function (e) { setExpediente(e.target.value); }} />
          </div>
          {completo && (
            <p className="au-dec-resumen">{_auMayus(fechaLargaConAnio(fecha))} a las {horaLargaInspeccion(hora)}, con {titleCaseNombre(inspector)}.</p>
          )}
          {error && <p className="au-perror" role="alert">{error}</p>}
          <button type="button" className="btn-principal au-preservar" disabled={!completo || enviando} onClick={confirmar}>
            {enviando ? 'Programando…' : soloProgramar ? 'Programar' : 'Decretar y programar'}
          </button>
        </>
      )}
    </HojaAU>
  );
}

// ── Detalle de una cita ────────────────────────────────────────
// Lo que se toca en Agenda, Cupos o Lista. Es el único lugar desde donde el
// admin libera una cita (antes estaba a un toque en cada fila). El
// sustanciador abre de aquí el acta y el informe para preparar la audiencia.
// Una cita de un día ya pasado no dice «Cita confirmada»: dice que ya pasó.
// Una audiencia pasada no se libera ni se reprograma (2026-11-04): liberar
// borraba la fecha de citación real de la visita; el servidor también lo rechaza.
function CitaHoja({ cita, hoyTxt, canManageSlots, ocupado, onCerrar, onVerVisita, onLiberar, onDecretar, inspeccion, onReprogramada, fila, comoPanel, onNuevaAudiencia }) {
  // Inspección al lugar (2026-12-02): «Decretar» abre la hoja que la programa
  // en el mismo paso (DecretarHoja). `inspeccion` = { programada } | { decretada } | null.
  const [decreto, setDecreto] = useStateAU('');   // '' | 'enviando' | mensaje de error
  const [reprogramando, setReprogramando] = useStateAU(false);
  const c = cita;
  const dC = parsearFecha(c.fecha), dH = parsearFecha(hoyTxt);
  const pasada = !!(dC && dH && dC < dH);
  async function decretar() {
    setDecreto('enviando');
    try { await onDecretar(c); setDecreto(''); } catch (e) { setDecreto(e.message || 'No se pudo.'); }
  }
  // Los cuatro documentos del caso (Programación, 2026-12-02): la PQR, el acta,
  // el informe y la orden, de la cita o, si no los trae, de la visita.
  const docs = {
    pqr: fila && linkPdfRadicado(fila) ? String(fila['RADICADO'] || c.radicado || '') : '',
    acta: c.linkActa || (fila && (fila['LINK_PDF_ACTA'] || fila['LINK_XLSX_ACTA'])) || '',
    informe: c.linkInforme || (fila && fila['LINK_DOCX_INFORME']) || '',
    orden: (fila && fila['LINK_ORDEN_POLICIA']) || ''
  };
  const Marco = comoPanel ? PanelCitaAU : HojaAU;
  const casoC = _auCasoConVisita({ radicado: c.radicado, ordenPolicia: c.ordenPolicia, direccion: c.direccion,
    expediente: c.expediente }, fila);
  const hayDocs = docs.pqr || docs.acta || docs.informe || docs.orden || !c.sinVisita;
  const prog = onDecretar && !c.sinVisita && inspeccion && inspeccion.programada;
  return (
    <Marco titulo="Cita" clase="au-cita" onCerrar={onCerrar}>
      {/* Sin «Cita confirmada»: una cita que existe ya está confirmada. */}
      <div className={'au-pconf' + (pasada ? ' pasada' : '')}>
        {pasada && <p className="est">Ya pasó</p>}
        <p className="f">{_auMayus(_auFechaLarga(c.fecha))}</p>
        <p className="h">{horaBonitaAudiencias(c.hora)}</p>
        {c.sustanciador && <p className="s">Ante <b>{titleCaseNombre(c.sustanciador)}</b></p>}
      </div>
      <FichaCasoAU caso={casoC}>
        {c.citado && <span className="au-ficha-cit">Citado: {c.citado}{c.documentoCitado ? <> · {_auDocTxt(c)}</> : null}</span>}
      </FichaCasoAU>
      {c.nota && <p className="au-cnota">{c.nota}</p>}
      {hayDocs && (
        <div className="au-cita-acc" aria-label="Documentos del caso">
          {docs.pqr && typeof abrirPqr === 'function' && <button type="button" className="btn-neutro" onClick={function () { abrirPqr(docs.pqr); }}>PQR</button>}
          {docs.acta && <a className="btn-neutro" href={docs.acta} target="_blank" rel="noopener">Acta</a>}
          {docs.informe && <a className="btn-neutro" href={docs.informe} target="_blank" rel="noopener">Informe</a>}
          {docs.orden && <a className="btn-neutro" href={docs.orden} target="_blank" rel="noopener">Orden</a>}
          {!c.sinVisita && <button type="button" className="btn-neutro" onClick={onVerVisita}>Ver visita</button>}
        </div>
      )}
      {prog && <p className="au-decreto ok">{_auInspTxt(inspeccion.programada)}</p>}
      <div className="au-cacc">
        {/* Otra audiencia para el mismo caso (2026-12-03, admin y supervisores). */}
        {onNuevaAudiencia && (c.radicado || c.ordenPolicia) && (
          <button type="button" className="btn-neutro" onClick={function () { onNuevaAudiencia(c); }}>Programar nueva audiencia</button>
        )}
        {onDecretar && !c.sinVisita && !prog && (
          <button type="button" className="btn-neutro" disabled={decreto === 'enviando'} onClick={decretar}>
            {decreto === 'enviando' ? 'Abriendo…' : inspeccion && inspeccion.decretada ? 'Programar la inspección decretada' : 'Decretar inspección al lugar'}
          </button>
        )}
        {canManageSlots && !pasada && !c.manual && (
          <button type="button" className="btn-neutro" disabled={ocupado}
            onClick={function () { setReprogramando(true); }}>Reprogramar</button>
        )}
      </div>
      {decreto && decreto !== 'enviando' && <p className="au-decreto error" role="alert">{decreto}</p>}
      {(!c.manual || (canManageSlots && !pasada)) && (
        <div className="au-cpie">
          {!c.manual && <span>Pedida por {titleCaseNombre(c.reservadoPor || '')}{c.reservadoEn ? ' · ' + String(c.reservadoEn).slice(0, 10) : ''}</span>}
          {canManageSlots && !pasada && !c.manual && <button type="button" className="au-cita-liberar" disabled={ocupado} onClick={onLiberar}>Liberar cita</button>}
        </div>
      )}
      {reprogramando && (
        <ReprogramarHoja cita={c} onCerrar={function () { setReprogramando(false); }}
          onListo={function (r) { setReprogramando(false); onReprogramada(r); }} />
      )}
    </Marco>
  );
}

// La cita al lado de la tabla (Programación ≥1200): mismo contenido que la
// hoja, sin tapar la tabla; Esc o × la cierran.
function PanelCitaAU({ titulo, onCerrar, children }) {
  const ref = useRefAU(null);
  useEffectAU(function () {
    const el = ref.current;
    if (el) el.focus();
    function tecla(e) { if (e.key === 'Escape' && !document.querySelector('.au-hoj-ovl')) onCerrar(); }
    document.addEventListener('keydown', tecla);
    return function () { document.removeEventListener('keydown', tecla); };
  }, []);
  return (
    <aside ref={ref} className="ph-panel au-cita" tabIndex={-1} aria-label={titulo}>
      <div className="au-hoj-cab">
        <div className="t"><b>{titulo}</b></div>
        <button type="button" className="au-x" aria-label="Cerrar" onClick={onCerrar}>×</button>
      </div>
      {children}
    </aside>
  );
}

// ── «Cupos» como lista (2026-11-03) ──────────────────────────
// El chip «Cupos» dejó de ser la semana y pasó a la lista de la maqueta
// propuesta-cupos.html: resumen, filtros, agregar/bloquear/eliminar y
// selección múltiple. Solo el admin acciona; el supervisor ve la lista sin
// casillas ni acciones.
//
// El estado del cupo va con un punto de 10 px y su palabra, como las secciones
// del formulario y los entregables. Antes usaba los anillos de la visita y
// «Libre» llevaba el de «Completada» (círculo verde con ✓): se leía como «ya
// está hecho» cuando quiere decir «se puede pedir».
var _AU_ESTADOS_CUPOS = {
  POR_APARTAR: { texto: 'Por apartar' },
  RESERVADO:   { texto: 'Citado' },
  LIBRE:       { texto: 'Libre' },
  BLOQUEADO:   { texto: 'Bloqueado' },
};

function _auPluralCupo(n) { return n === 1 ? 'cupo' : 'cupos'; }

// Copia al portapapeles; si el portapapeles falla, el texto sale en una hoja
// para copiarlo a mano. La usan todas las copias de la pantalla.
async function _auCopiarConRespaldo(texto, titulo) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch (e) {
    await appAlert(texto.replace(/\t/g, ' · '), { titulo: titulo || 'Copiar' });
    return false;
  }
}

// 'yyyy-mm-dd' del input date → 'dd/mm/yyyy' de la BD.
function _auIsoADdmmaaaa(iso) {
  return String(iso || '').split('-').reverse().join('/');
}

// Hoja «Agregar cupos»: rango, días, horas y sustanciadores, con la vista
// previa calculada en el cliente (previsualizarCupos, utils.js).
function AgregarCuposHoja({ existentes, sustanciadores, hoy, onCerrar, onListo }) {
  const [desde, setDesde] = useStateAU('');
  const [hasta, setHasta] = useStateAU('');
  const [dias, setDias] = useStateAU({ 1: true, 2: true, 3: true, 4: true, 5: true });
  const [horas, setHoras] = useStateAU({ '9:00AM': true, '2:00PM': true });
  const [otra, setOtra] = useStateAU(false);
  const [otraHora, setOtraHora] = useStateAU('10:30');
  const [susts, setSusts] = useStateAU(null);   // null = todos marcados
  const [enviando, setEnviando] = useStateAU(false);
  const [error, setError] = useStateAU('');

  const sustElegidos = susts === null
    ? sustanciadores.map(function (s) { return s.nombre; })
    : Object.keys(susts);

  // «Otra hora» cuenta como hora: antes se exigía 9:00 o 2:00 marcada y no se
  // podía crear un cupo solo a otra hora (horasAgregarCupos, utils.js).
  const sel = {
    desde: _auIsoADdmmaaaa(desde),
    hasta: _auIsoADdmmaaaa(hasta),
    dias: Object.keys(dias).map(Number),
    horas: horasAgregarCupos(Object.keys(horas), otra, otraHora),
    sustanciadores: sustElegidos
  };
  const problema = problemaSeleccionCupos(sel);
  const incompleto = !!problema;
  // Sin selección válida no se calcula: un rango de años recorría miles de
  // cupos en cada pulsación.
  const prev = useMemoAU(function () {
    return incompleto ? { crear: [], omitidos: [] } : previsualizarCupos(existentes, sel, hoy);
  }, [existentes, incompleto, sel.desde, sel.hasta, sel.dias.join(), sel.horas.join(), sel.sustanciadores.join()]);
  const porMotivo = {};
  prev.omitidos.forEach(function (o) { porMotivo[o.motivo] = (porMotivo[o.motivo] || 0) + 1; });
  // El servidor acepta hasta 400 por pedido (problemaCantidadCupos, utils.js).
  const exceso = incompleto ? '' : problemaCantidadCupos(prev.crear.length);

  async function confirmar() {
    if (incompleto || exceso || !prev.crear.length || enviando) return;
    setEnviando(true); setError('');
    try {
      const r = await agregarCuposAudiencias(prev.crear);
      setEnviando(false);
      onListo(r);
    } catch (e) {
      setError(e.message || 'No se pudieron crear los cupos.'); setEnviando(false);
    }
  }

  const alternar = function (setter, clave) {
    setter(function (d) { const n = Object.assign({}, d); if (n[clave]) delete n[clave]; else n[clave] = true; return n; });
  };

  return (
    <HojaAU titulo="Agregar cupos" onCerrar={onCerrar}>
      <div className="au-cl-campo">
        <label htmlFor="au-cl-desde">Desde</label>
        <input id="au-cl-desde" type="date" value={desde} onChange={function (e) { setDesde(e.target.value); }} />
      </div>
      <div className="au-cl-campo">
        <label htmlFor="au-cl-hasta">Hasta</label>
        <input id="au-cl-hasta" type="date" value={hasta} onChange={function (e) { setHasta(e.target.value); }} />
      </div>
      <div className="au-cl-campo">
        <span>Días de la semana</span>
        <div className="au-cl-chips">
          {[[1, 'L'], [2, 'M'], [3, 'X'], [4, 'J'], [5, 'V']].map(function (p) {
            return <ChipAU key={'dia' + p[0]} on={!!dias[p[0]]} onClick={function () { alternar(setDias, p[0]); }}>{p[1]}</ChipAU>;
          })}
        </div>
      </div>
      <div className="au-cl-campo">
        <span>Horas</span>
        <div className="au-cl-chips">
          {[['9:00AM', '9:00 a. m.'], ['2:00PM', '2:00 p. m.']].map(function (p) {
            return <ChipAU key={'hora' + p[0]} on={!!horas[p[0]]} onClick={function () { alternar(setHoras, p[0]); }}>{p[1]}</ChipAU>;
          })}
          <ChipAU on={otra} onClick={function () { setOtra(!otra); }}>Otra hora</ChipAU>
        </div>
      </div>
      {otra && (
        <div className="au-cl-campo">
          <label htmlFor="au-cl-otra">Hora nueva</label>
          <input id="au-cl-otra" type="time" value={otraHora} onChange={function (e) { setOtraHora(e.target.value); }} />
        </div>
      )}
      <div className="au-cl-campo">
        <span>Sustanciadores</span>
        <div className="au-cl-chips">
          {sustanciadores.map(function (s) {
            return <ChipAU key={'sust' + s.norm} on={susts === null || !!susts[s.nombre]} onClick={function () {
              setSusts(function (prev0) {
                const actuales = prev0 === null
                  ? sustanciadores.map(function (x) { return x.nombre; })
                  : Object.keys(prev0);
                const n = {};
                let hay = false;
                actuales.forEach(function (x) { if (x === s.nombre) hay = true; else n[x] = true; });
                if (!hay) n[s.nombre] = true;
                return n;
              });
            }}>{titleCaseNombre(s.nombre)}</ChipAU>;
          })}
        </div>
      </div>
      <div className="au-cl-pre">
        {incompleto || exceso ? (
          <p className="au-cl-err">{problema || exceso}</p>
        ) : (
          <p>
            {'Se crean '}<b>{prev.crear.length}</b>{' ' + _auPluralCupo(prev.crear.length)}
            {porMotivo['ya existe'] ? ' · ' + porMotivo['ya existe'] +
              (porMotivo['ya existe'] === 1 ? ' ya existe (se omite)' : ' ya existen (se omiten)') : null}
            {porMotivo.festivo ? ' · ' + porMotivo.festivo +
              (porMotivo.festivo === 1 ? ' cae en festivo (se omite)' : ' caen en festivo (se omiten)') : null}
            {(porMotivo['fecha pasada'] || porMotivo['fin de semana']) ? ' · ' +
              ((porMotivo['fecha pasada'] || 0) + (porMotivo['fin de semana'] || 0)) + ' fuera de rango o fin de semana (se omiten)' : null}
          </p>
        )}
      </div>
      {error && <p className="au-cl-err">{error}</p>}
      <div className="au-cl-acc">
        <button type="button" className="btn-principal btn-chico"
          disabled={incompleto || !!exceso || !prev.crear.length || enviando} onClick={confirmar}>
          {enviando ? 'Creando…' : (incompleto ? 'Crear cupos' : 'Crear ' + prev.crear.length + ' ' + _auPluralCupo(prev.crear.length))}
        </button>
        <button type="button" className="au-cl-texto" onClick={onCerrar}>Volver</button>
      </div>
    </HojaAU>
  );
}

var _AU_MOTIVOS_BLOQUEO = ['Vacaciones', 'Comisión', 'Capacitación', 'Festivo local'];

// Hoja «Bloquear» (una sola para los dos casos): los cupos elegidos
// (bloquearCuposAudiencias) o, con `fecha`, el día entero para todos los
// sustanciadores (novedad TODOS/DIA). Motivo obligatorio y aviso de las
// citaciones que caen ahí: no se cancelan.
// `sinBloquear`: los marcados que no se pueden bloquear (por apartar): se dice
// cuántos en vez de mandarlos y que el servidor los rechace en silencio.
function BloquearHoja({ cupos, fecha, citados, sinBloquear, onCerrar, onListo }) {
  const [motivo, setMotivo] = useStateAU('');
  const [enviando, setEnviando] = useStateAU(false);
  const [error, setError] = useStateAU('');
  const deDia = !!fecha;
  const nada = !deDia && !cupos.length;
  async function confirmar() {
    if (!motivo.trim() || enviando) return;
    setEnviando(true); setError('');
    try {
      let r = null;
      if (deDia) {
        r = await guardarNovedadAudiencias({ desde: fecha, hasta: fecha, sustanciador: 'TODOS', franja: 'DIA', motivo: motivo.trim() });
      } else {
        r = await bloquearCuposAudiencias(cupos.map(function (c) { return c.idCupo; }), motivo.trim());
      }
      setEnviando(false);
      onListo(r);
    } catch (e) {
      setError(e.message || (deDia ? 'No se pudo bloquear el día.' : 'No se pudieron bloquear los cupos.'));
      setEnviando(false);
    }
  }
  return (
    <HojaAU titulo={deDia ? 'Bloquear el día' : 'Bloquear'} onCerrar={onCerrar}>
      {nada ? <p className="au-cl-info">No hay cupos por bloquear en esa selección{sinBloquear ? ' (los por apartar no se bloquean)' : ''}.</p> : (<>
        {deDia ? <p className="au-cl-info"><b>{_auMayus(_auFechaLarga(fecha))}</b></p> : (<>
          <p className="au-cl-info">Se bloquean <b>{cupos.length}</b> {_auPluralCupo(cupos.length)}:</p>
          <div className="au-cl-lineas">
            {cupos.map(function (c) {
              return <div key={c.idCupo}>{c.fecha} · {horaBonitaAudiencias(c.hora)} · {titleCaseNombre(c.sustanciador)}</div>;
            })}
          </div>
        </>)}
        {citados.length > 0 && (
          <p className="au-cl-err"><b>{citados.length} citaci{citados.length === 1 ? 'ón cae' : 'ones caen'} en {deDia ? 'ese día' : 'esos días'}.</b> No se cancelan.</p>
        )}
        {sinBloquear > 0 && (
          <p className="au-cl-info">{sinBloquear} por apartar no se {sinBloquear === 1 ? 'bloquea' : 'bloquean'}: confírmalos en el Excel o elimínalos.</p>
        )}
        <div className="au-cl-campo">
          <span>Motivo (obligatorio)</span>
          <div className="au-cl-chips">
            {_AU_MOTIVOS_BLOQUEO.map(function (m) {
              return <ChipAU key={m} on={motivo === m} onClick={function () { setMotivo(m); }}>{m}</ChipAU>;
            })}
          </div>
          <input type="text" placeholder="Escribe el motivo" aria-label="Motivo" value={motivo}
            onChange={function (e) { setMotivo(e.target.value); }} />
        </div>
        {error && <p className="au-cl-err">{error}</p>}
      </>)}
      <div className="au-cl-acc">
        {!nada && (
          <button type="button" className="btn-principal btn-chico" disabled={!motivo.trim() || enviando} onClick={confirmar}>
            {enviando ? 'Bloqueando…' : 'Bloquear'}
          </button>
        )}
        <button type="button" className="au-cl-texto" onClick={onCerrar}>Volver</button>
      </div>
    </HojaAU>
  );
}

// Hoja «Eliminar»: confirma; si alguno era libre (ya en el Excel), recuerda
// liberarlo allá con «Copiar lista».
function EliminarCuposHoja({ cupos, onCerrar, onListo }) {
  const [enviando, setEnviando] = useStateAU(false);
  const [error, setError] = useStateAU('');
  const [copiado, setCopiado] = useStateAU(false);
  const nLibres = cupos.filter(function (c) { return c.estado === 'LIBRE'; }).length;
  const tsv = cupos.map(function (c) {
    return c.fecha + '\t' + horaBonitaAudiencias(c.hora) + '\t' + titleCaseNombre(c.sustanciador);
  }).join('\n');
  async function confirmar() {
    if (enviando) return;
    setEnviando(true); setError('');
    try {
      const r = await eliminarCuposAudiencias(cupos.map(function (c) { return c.idCupo; }));
      setEnviando(false);
      onListo(r);
    } catch (e) {
      setError(e.message || 'No se pudieron eliminar los cupos.'); setEnviando(false);
    }
  }
  async function copiar() {
    const ok = await _auCopiarConRespaldo(tsv, 'Cupos para liberar en el Excel');
    if (ok) setCopiado(true);
  }
  return (
    <HojaAU titulo={cupos.length > 1 ? 'Eliminar cupos' : 'Eliminar cupo'} onCerrar={onCerrar}>
      <p className="au-cl-info">{cupos.length > 1 ? 'Los turnos dejan de existir.' : 'El turno deja de existir.'}</p>
      <div className="au-cl-lineas">
        {cupos.map(function (c) {
          return <div key={c.idCupo}>{c.fecha} · {horaBonitaAudiencias(c.hora)} · {titleCaseNombre(c.sustanciador)}</div>;
        })}
      </div>
      {nLibres > 0 && (
        <p className="au-cl-info"><b>{nLibres === 1
          ? 'Uno ya estaba apartado en el Excel: libéralo también allá.'
          : nLibres + ' ya estaban apartados en el Excel: libéralos también allá.'}</b></p>
      )}
      {error && <p className="au-cl-err">{error}</p>}
      <div className="au-cl-acc">
        <button type="button" className="btn-principal btn-chico" disabled={enviando} onClick={confirmar}>
          {enviando ? 'Eliminando…' : 'Eliminar'}
        </button>
        {nLibres > 0 && <button type="button" className="au-cl-texto" onClick={copiar}>{copiado ? '✓ Copiado' : 'Copiar lista'}</button>}
        <button type="button" className="au-cl-texto" onClick={onCerrar}>Volver</button>
      </div>
    </HojaAU>
  );
}

// ── Hoja «Días sin audiencias» (admin y supervisor) ──────────────
// Las novedades por rango, sustanciador y franja. El admin la abre desde la
// vista Cupos, junto a los demás bloqueos; el supervisor, desde la cabecera.
// `onGuardar(payload)` devuelve las citaciones afectadas, o null si falló.
// El admin reprograma desde aquí cada citación que cae en la novedad (antes
// solo se listaban «para reprogramar a mano»).
function NovedadesHoja({ mias, esAdmin, usuario, sustanciadores, ocupado, onCerrar, onQuitar, onGuardar, onReprogramada }) {
  const [abierto, setAbierto] = useStateAU(false);
  const [afectadas, setAfectadas] = useStateAU(null);
  const [reprogramar, setReprogramar] = useStateAU(null);  // la afectada que se reprograma
  const [hechas, setHechas] = useStateAU({});              // idCupo → cupo nuevo

  async function guardar(ev) {
    ev.preventDefault();
    if (ocupado) return;
    const form = ev.target;
    const payload = {
      desde: _auIsoADdmmaaaa(form['au-nv-desde'].value),
      hasta: _auIsoADdmmaaaa(form['au-nv-hasta'].value),
      sustanciador: esAdmin ? form['au-nv-sus'].value : usuario.usuario,
      franja: form['au-nv-franja'].value,
      motivo: form['au-nv-motivo'].value.trim()
    };
    if (!payload.desde || payload.desde.length < 8) { await appAlert('Falta la fecha inicial.', { tono: 'error' }); return; }
    if (!payload.hasta || payload.hasta.length < 8) { await appAlert('Falta la fecha final.', { tono: 'error' }); return; }
    const af = await onGuardar(payload);
    if (af) { setAfectadas(af); setAbierto(false); }
  }

  return (
    <HojaAU titulo="Días sin audiencias" clase="au-hoj-nov" onCerrar={onCerrar}>
      {!mias.length && <p className="au-vacio-hoy">Sin novedades.</p>}
      {mias.map(function (n) {
        return (
          <div className="au-nov" key={n.id}>
            <div className="au-nov-t">
              <b>{n.sustanciador === 'TODOS' ? 'Todos' : titleCaseNombre(n.sustanciador)}</b> · {n.desde}{n.hasta !== n.desde ? ' – ' + n.hasta : ''} · {n.franja === 'DIA' ? 'Todo el día' : n.franja}
              <small>{n.motivo}</small>
            </div>
            <button type="button" className="au-x" aria-label={'Quitar novedad de ' + n.sustanciador}
              disabled={ocupado} onClick={function () { onQuitar(n); }}>×</button>
          </div>
        );
      })}
      {!abierto && <button type="button" className="au-mas" onClick={function () { setAbierto(true); setAfectadas(null); }}>+ Agregar</button>}
      {abierto && (
        <form className="au-form on" onSubmit={guardar}>
          <div className="fila">
            <div>
              <label htmlFor="au-nv-sus">Sustanciador</label>
              {esAdmin ? (
                <select id="au-nv-sus" defaultValue="TODOS">
                  <option value="TODOS">Todos</option>
                  {sustanciadores.map(function (s) { return <option key={s.norm} value={s.nombre}>{titleCaseNombre(s.nombre)}</option>; })}
                </select>
              ) : <input id="au-nv-sus" type="text" defaultValue={usuario.usuario} disabled />}
            </div>
            <div>
              <label htmlFor="au-nv-franja">Franja</label>
              <select id="au-nv-franja" defaultValue="DIA">
                <option value="DIA">Todo el día</option>
                <option value="AM">Mañana</option>
                <option value="PM">Tarde</option>
              </select>
            </div>
          </div>
          <div className="fila">
            <div><label htmlFor="au-nv-desde">Desde</label><input id="au-nv-desde" type="date" required /></div>
            <div><label htmlFor="au-nv-hasta">Hasta</label><input id="au-nv-hasta" type="date" required /></div>
          </div>
          <div><label htmlFor="au-nv-motivo">Motivo</label><input id="au-nv-motivo" type="text" placeholder="Vacaciones, jornada…" /></div>
          <div className="botones">
            <button type="button" className="btn-neutro btn-chico" onClick={function () { setAbierto(false); }}>Cancelar</button>
            <button type="submit" className="btn-accion btn-chico" disabled={ocupado}>Guardar novedad</button>
          </div>
        </form>
      )}
      {afectadas && !!afectadas.length && (
        <div className="au-aviso">
          <b>{afectadas.length} citaci{afectadas.length === 1 ? 'ón cae' : 'ones caen'} en esos días</b>
          <ul>
            {afectadas.slice(0, 10).map(function (c) {
              const nueva = hechas[c.idCupo];
              return (
                <li key={c.idCupo}>{c.fecha} · {horaBonitaAudiencias(c.hora)} · {titleCaseNombre(c.sustanciador)} · {_auCaso(c)}{c.citado ? ' · ' + c.citado : ''}
                  {nueva
                    ? <b className="au-afect-ok"> → {nueva.fecha} · {horaBonitaAudiencias(nueva.hora)}</b>
                    : puede('cupos', usuario) && <> <button type="button" className="au-cl-texto" onClick={function () { setReprogramar(c); }}>Reprogramar</button></>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {reprogramar && (
        <ReprogramarHoja cita={reprogramar} onCerrar={function () { setReprogramar(null); }}
          onListo={function (r) {
            const id = reprogramar.idCupo;
            setHechas(function (h) { const n = Object.assign({}, h); n[id] = (r && r.cupo) || {}; return n; });
            setReprogramar(null);
            onReprogramada(r);
          }} />
      )}
    </HojaAU>
  );
}

// ── Vista Agenda (arquitectura 2026-10-27, punto 5) ──
// Une «Hoy» y «Programadas»: de hoy en adelante, un grupo por día con
// audiencias, hoy arriba (si no hay hoy, arranca en el siguiente día con
// audiencias). Las dos fuentes, como la vieja «Hoy»: los cupos del bloque
// (traen sustanciador) y las citas anotadas en FECHA CITACION de la visita
// (sin sustanciador: no se inventa). Nada se reubica en «hoy».
// `sinInspector`: en «Mis citas» el inspector es quien mira, no se repite.
// `decreto(r, fecha)`: el botón «Decretar inspección» de la fila (o null).
// (2026-11-11, maqueta propuesta-audiencias-v2.html) La cita sigue mandando
// (hora · citado · caso); el sustanciador salió del renglón gris a una columna
// fija a la derecha con su rótulo, siempre en el mismo sitio. En el celular va
// bajo la hora con el nombre corto. Con un sustanciador elegido la columna
// sobra y no sale. Las inspecciones al lugar entran por hora: misma fila, con
// «Inspector» en la columna (no tienen sustanciador); al tocarlas abren la visita.
function _auPrimerNombre(n) { return titleCaseNombre(String(n || '').trim().split(/\s+/)[0] || ''); }
// Los cupos libres (fuente 'libre', Calendario v3) se cuentan aparte.
function _auCuentaDia(citas) {
  const i = citas.filter(function (r) { return r.fuente === 'inspeccion'; }).length;
  const l = citas.filter(function (r) { return r.fuente === 'libre'; }).length;
  const a = citas.length - i - l;
  return [a ? a + (a === 1 ? ' audiencia' : ' audiencias') : '',
    i ? i + (i === 1 ? ' inspección al lugar' : ' inspecciones al lugar') : '',
    l ? l + (l === 1 ? ' cupo libre' : ' cupos libres') : ''].filter(Boolean).join(' · ');
}
const _AU_SVG_PIN = (
  <svg className="au-pin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" aria-hidden="true"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg>
);

function VistaAgenda({ dias, hoyTxt, filtroSus, sinInspector, buscando, clicableCita, onAbrirCita, decreto }) {
  if (!dias.length) {
    // Con búsqueda, la línea de resultado ya dice que no hay nada.
    return buscando ? null : <p className="au-vacio-hoy">Sin audiencias de hoy en adelante</p>;
  }
  const conColumna = !filtroSus;
  function fila(r, clave, fecha) {
    // Cupo libre (Calendario v3): el día completo, como en el Excel del despacho.
    if (r.fuente === 'libre') {
      return (
        <div className="au-row au-row-libre" key={clave}>
          <span className="hora">{horaBonitaAudiencias(r.hora)}
            {conColumna && <span className="au-sus-corto">{_auPrimerNombre(r.sustanciador)}</span>}</span>
          <span className="t"><b>Libre</b></span>
          {conColumna && (
            <span className="au-sus"><span className="rot">Sustanciador</span><span className="nom">{titleCaseNombre(r.sustanciador)}</span></span>
          )}
        </div>
      );
    }
    const esInsp = r.fuente === 'inspeccion';
    const clicable = r.fuente === 'bloque' ? clicableCita(r.cupo) : !!(r.fila && window.abrirVisitaDetail);
    const Tag = clicable ? 'button' : 'div';
    const alClic = !clicable ? undefined : (r.fuente === 'bloque'
      ? function () { onAbrirCita(r.cupo); }
      : function () { window.abrirVisitaDetail(r.fila); });
    const dec = !esInsp && decreto ? decreto(r, fecha) : null;
    let titulo, sub, colRot, colNom, colCorto, colSin = false;
    if (esInsp) {
      titulo = <><b>{_AU_SVG_PIN}Inspección al lugar</b> · {[r.direccion, r.barrio].filter(Boolean).join(' · ')}</>;
      // El caso como en las citas («Exp. N» o el radicado). Sin la columna, el
      // inspector va en el renglón gris.
      sub = <>{_auCaso(r.caso || {})}{[r.nota, conColumna ? '' : _auInsp(r.inspector)]
        .filter(Boolean).map(function (x) { return ' · ' + x; }).join('')}</>;
      colRot = 'Inspector'; colNom = titleCaseNombre(r.inspector || ''); colCorto = 'Insp. ' + _auPrimerNombre(r.inspector);
    } else {
      titulo = <><b>{r.citado || _auCaso(r.caso)}</b>{r.citado ? <> · {_auCaso(r.caso)}</> : null}</>;
      sub = [r.direccion, sinInspector ? '' : _auInsp(r.inspector)].filter(Boolean).join(' · ');
      colRot = 'Sustanciador';
      colSin = !r.sustanciador;
      colNom = colSin ? 'Sin asignar' : titleCaseNombre(r.sustanciador);
      colCorto = colSin ? 'Sin sust.' : _auPrimerNombre(r.sustanciador);
    }
    return (
      <div className={'au-row' + (dec ? ' au-row-dec' : '') + (esInsp ? ' au-row-insp' : '')} key={clave}>
        <span className="hora">{r.hora ? horaBonitaAudiencias(r.hora) : 'Sin hora'}
          {conColumna && <span className={'au-sus-corto' + (colSin ? ' sin' : '')}>{colCorto}</span>}</span>
        <Tag className="t" type={clicable ? 'button' : undefined} onClick={alClic}>
          {titulo}
          <small>{sub}</small>
        </Tag>
        {/* «Decretar inspección» antes de la columna: así la columna queda en
            el mismo sitio en todas las filas, tenga o no el botón. */}
        {dec && <span className="au-dec">{dec}</span>}
        {conColumna && (
          <span className={'au-sus' + (colSin ? ' sin' : '')}
            title={colSin ? 'Cita anotada a mano en la visita: el sustanciador se asigna en el Excel' : undefined}>
            <span className="rot">{colRot}</span><span className="nom">{colNom}</span>
          </span>
        )}
      </div>
    );
  }
  return (
    <div>
      {dias.map(function (g) {
        return (
          <div className={'au-grupo' + (g.fecha === hoyTxt ? ' hoy' : '')} key={g.fecha}>
            <h2>{g.fecha === hoyTxt ? 'Hoy · ' : ''}{_auMayus(_auFechaLarga(g.fecha))}
              <span className="au-grupo-n"> · {_auCuentaDia(g.citas)}</span></h2>
            {g.citas.map(function (r, i) { return fila(r, g.fecha + i, g.fecha); })}
          </div>
        );
      })}
    </div>
  );
}

// ── Vista Calendario (v3, 2026-11-26, decisiones del usuario; maqueta
// propuesta-agenda-audiencias-v3.html) ──
// Reemplaza a la vista «Agenda» (admin y supervisor): la misma forma que la
// Agenda de visitas, semana arriba y día abajo. La tira dice por día cuántas
// audiencias hay y cuántos cupos quedan; el día va por hora, con los cupos
// libres en su sitio (verLibres) como en el Excel del despacho. Al buscar, la
// pantalla muestra en su lugar la lista de hoy en adelante (VistaAgenda) con el
// enlace a la Lista para las pasadas.
// `semana` = { lunes: Date, diaSel: 0–4 } vive en la pantalla: no se pierde al
// pasar a Cupos o a la Lista y volver.
const _AU_DIAS_CORTO = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
function _auRangoSemana(dias) {
  const a = dias[0], b = dias[4];
  return a.getMonth() === b.getMonth()
    ? a.getDate() + ' – ' + b.getDate() + ' de ' + _AU_MESES[b.getMonth()]
    : a.getDate() + ' de ' + _AU_MESES[a.getMonth()] + ' – ' + b.getDate() + ' de ' + _AU_MESES[b.getMonth()];
}
function VistaCalendario({ filas, cupos, hoyTxt, opts, filtroSus, verLibres, sinInspector, semana, onSemana,
  clicableCita, onAbrirCita, decreto }) {
  const lunes = semana.lunes;
  const dias = [0, 1, 2, 3, 4].map(function (k) {
    const d = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + k);
    d.setHours(0, 0, 0, 0);
    return d;
  });
  const fechas = dias.map(formatearFecha);
  const hoyD = parsearFecha(hoyTxt);
  // Citas de la semana (mismos filtros que la pantalla) y cupos de cada día.
  const porFecha = useMemoAU(function () {
    const m = {};
    agendaAudienciasDias(filas, cupos, fechas[0], opts).forEach(function (g) { m[g.fecha] = g.citas; });
    return m;
  }, [filas, cupos, fechas[0], opts]);
  const cuposDe = function (f) {
    return (cupos || []).filter(function (c) {
      return c.fecha === f && (!filtroSus || normNombreAudiencias(c.sustanciador) === filtroSus);
    });
  };
  const esEsta = lunes.getTime() === lunesInspecciones(_auHoy()).getTime();
  const mover = function (n) {
    onSemana({ lunes: new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + n), diaSel: 0 });
  };

  const k = semana.diaSel;
  const f = fechas[k];
  const delDia = cuposDe(f);
  const yaPaso = hoyD && dias[k] < hoyD;
  const libres = verLibres && !yaPaso ? delDia.filter(function (c) { return c.estado === 'LIBRE'; }).map(function (c) {
    return { fuente: 'libre', hora: c.hora, minutos: horaAudienciasMin(c.hora), sustanciador: c.sustanciador, idCupo: c.idCupo };
  }) : [];
  // Citas primero dentro de la misma hora; los libres después.
  const filasDia = (porFecha[f] || []).map(function (r, i) { return { r: r, i: i, l: 0 }; })
    .concat(libres.map(function (r, i) { return { r: r, i: i, l: 1 }; }))
    .sort(function (a, b) {
      const ma = a.r.minutos == null ? 24 * 60 : a.r.minutos, mb = b.r.minutos == null ? 24 * 60 : b.r.minutos;
      return (ma - mb) || (a.l - b.l) || (a.i - b.i);
    }).map(function (x) { return x.r; });

  return (
    <div className="au-cal">
      <div className="au-cal-cab">
        <button type="button" className="au-cal-flecha" aria-label="Semana anterior" onClick={function () { mover(-7); }}>
          <Icon.ChevronLeft size={16} />
        </button>
        <b className="au-cal-rango">{_auRangoSemana(dias)}</b>
        <button type="button" className="au-cal-flecha" aria-label="Semana siguiente" onClick={function () { mover(7); }}>
          <Icon.ChevronRight size={16} />
        </button>
        {!esEsta && (
          <button type="button" className="au-cal-hoy" onClick={function () { onSemana(_auSemanaInicial()); }}>Esta semana</button>
        )}
      </div>
      <div className="au-cal-tira" role="group" aria-label="Día de la semana">
        {dias.map(function (d, j) {
          const fj = fechas[j];
          const citas = porFecha[fj] || [];
          const cu = cuposDe(fj);
          const nLib = cu.filter(function (c) { return c.estado === 'LIBRE'; }).length;
          const nBloq = cu.filter(function (c) { return c.estado === 'BLOQUEADO'; }).length;
          const usables = cu.filter(function (c) { return c.estado === 'LIBRE' || c.estado === 'RESERVADO'; });
          const nRes = usables.filter(function (c) { return c.estado === 'RESERVADO'; }).length;
          const pasado = hoyD && d < hoyD;
          const esHoy = fj === hoyTxt;
          const cuenta = _auCuentaDia(citas);
          return (
            <button key={fj} type="button" className={'au-cal-dia' + (pasado ? ' pasado' : '') + (!cu.length && !citas.length ? ' vacio' : '')}
              aria-pressed={j === k} aria-current={esHoy ? 'date' : undefined}
              onClick={function () { onSemana({ lunes: lunes, diaSel: j }); }}>
              <span className="au-cal-d1"><b>{_AU_DIAS_CORTO[d.getDay()]} {d.getDate()}</b>{esHoy && <span className="as-hoy-tag">Hoy</span>}</span>
              <span className="au-cal-d2">{cuenta || (cu.length ? 'Sin audiencias' : 'Sin cupos de Control Urbano')}</span>
              {!pasado && cu.length > 0 && (
                <span className="au-cal-d3">
                  <span><b>{nLib}</b> {nLib === 1 ? 'libre' : 'libres'}{nBloq ? ' · ' + nBloq + (nBloq === 1 ? ' bloqueado' : ' bloqueados') : ''}</span>
                  {usables.length > 0 && (
                    <span className="as-medidor" aria-hidden="true">
                      {usables.map(function (c, i) { return <i key={i} className={i < nRes ? 'on' : undefined}></i>; })}
                    </span>
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {filasDia.length ? (
        <VistaAgenda dias={[{ fecha: f, citas: filasDia }]} hoyTxt={hoyTxt} filtroSus={filtroSus} sinInspector={sinInspector}
          buscando={false} clicableCita={clicableCita} onAbrirCita={onAbrirCita} decreto={decreto} />
      ) : (
        <div className="au-cal-vacio">
          <b>{_auMayus(_auFechaLarga(f))}</b>
          <span>{delDia.length ? 'Sin audiencias este día.' : 'Este día no tiene cupos de Control Urbano.'}</span>
        </div>
      )}
    </div>
  );
}
// Semana y día con que abre el Calendario: la de hoy, en hoy (fin de semana:
// la siguiente, en lunes; lunesInspecciones ya salta).
function _auSemanaInicial() {
  const l = lunesInspecciones(_auHoy());
  const h = new Date(_auHoy()); h.setHours(0, 0, 0, 0);
  const k = Math.round((h - new Date(l.getFullYear(), l.getMonth(), l.getDate())) / 86400000);
  return { lunes: l, diaSel: k >= 0 && k <= 4 ? k : 0 };
}

// ── «Hoy ante ti» (v3): la sustanciadora entra a sus audiencias del día con lo
// que necesita para presidirlas en la misma fila (PQR, acta, informe, orden),
// sin abrir cita por cita. Sin imprimir (decisión del usuario). ──
function HoyAnteTi({ filas, cupos, hoyTxt, yo, clicableCita, onAbrirCita, decreto }) {
  const rows = audienciasDelDia(filas, cupos, hoyTxt, { sustanciador: yo });
  const proxima = !rows.length
    ? (agendaAudienciasDias(filas, cupos, hoyTxt, { sustanciador: yo }).find(function (g) { return g.fecha !== hoyTxt; }) || null)
    : null;
  const doc = function (href, txt, falta) {
    if (href) return <a className="au-hoy-doc" href={href} target="_blank" rel="noopener noreferrer" key={txt}>{txt}</a>;
    return falta ? <span className="au-hoy-doc falta" key={txt}>{falta}</span> : null;
  };
  return (
    <section className="au-hoy" aria-labelledby="au-hoy-t">
      <div className="au-hoy-cab">
        <h2 id="au-hoy-t">Hoy ante ti</h2>
        <span>{rows.length ? _auCuentaDia(rows) + ' · la primera a las ' + horaBonitaAudiencias(rows[0].hora) : _auMayus(_auFechaLarga(hoyTxt))}</span>
      </div>
      {!rows.length ? (
        <p className="au-hoy-nada">
          Hoy no tienes audiencias.
          {proxima && proxima.citas[0] ? ' La próxima: ' + _auDiaCorto(proxima.fecha) + ' · ' + horaBonitaAudiencias(proxima.citas[0].hora) + '.' : ''}
        </p>
      ) : rows.map(function (r, i) {
        const cita = r.fuente === 'bloque' ? r.cupo : null;
        const f = r.fila || (cita ? visitaDeCitaAudiencias(filas, cita) : null);
        const rad = (f && String(f['RADICADO'] || '').trim()) || (r.caso && r.caso.radicado) || '';
        const clicable = cita ? clicableCita(cita) : !!(f && window.abrirVisitaDetail);
        const abrir = cita ? function () { onAbrirCita(cita); } : function () { window.abrirVisitaDetail(f); };
        const dec = decreto ? decreto(r, hoyTxt) : null;
        return (
          <div className="au-hoy-fila" key={i}>
            <span className="hora">{horaBonitaAudiencias(r.hora)}</span>
            <button type="button" className="t" onClick={clicable ? abrir : undefined} disabled={!clicable}>
              <b>{r.citado || _auCaso(r.caso || {})}</b>{r.citado ? <> · {_auCaso(r.caso || {})}</> : null}
              <small>{[r.direccion, _auInsp(r.inspector)].filter(Boolean).join(' · ')}</small>
            </button>
            <span className="au-hoy-docs">
              {f && linkPdfRadicado(f) && rad
                ? <button type="button" className="au-hoy-doc" onClick={function () { abrirPqr(rad); }}>PQR</button> : null}
              {f ? doc(f['LINK_PDF_ACTA'] || f['LINK_XLSX_ACTA'], 'Acta', 'Sin acta') : null}
              {f ? doc(f['LINK_DOCX_INFORME'], 'Informe', 'Sin informe') : null}
              {f ? doc(f['LINK_ORDEN_POLICIA'], 'Orden', '') : null}
            </span>
            {dec && <span className="au-dec">{dec}</span>}
          </div>
        );
      })}
    </section>
  );
}

// ── Vista Cupos (2026-11-03): la lista de la maqueta propuesta-cupos.html ──
// Dueña de sus filtros, su selección y sus hojas: al salir de la vista todo
// eso se descarta solo. Las escrituras de un toque pasan por `escribir` de la
// pantalla (ocupado + aviso de error + recarga); las hojas escriben por su
// cuenta y al terminar llaman `onCambio` (recargar).
// En el celular las filas libres no traen «Bloquear»/«Eliminar»: se marcan y
// se usa la barra de abajo (cada cupo eran tres renglones de botones).
function VistaCupos({ datos, novedades, canManageSlots, hoyTxt, filtroSus, sustanciadores, ocupado,
  escribir, onCambio, onAbrirCita, onAbrirNovedades, copiadoApartar, onCopiarApartar, onConfirmarApartar }) {
  const [fMes, setFMes] = useStateAU('todos');        // 'todos' | 'YYYY-MM'
  const [fEstado, setFEstado] = useStateAU('todos');  // 'todos' | estado del cupo
  const [filtrosAbiertos, setFiltrosAbiertos] = useStateAU(false);
  const [sel, setSel] = useStateAU({});               // idCupo → true
  const [hoja, setHoja] = useStateAU(null);           // {t:'agregar'} | {t:'bloquear'|'eliminar', ids} | {t:'dia', fecha}
  const cupos = datos.cupos || [];

  // Solo de hoy en adelante: la agenda trae también las pasadas para la Lista,
  // y un cupo pasado ya no se agrega, bloquea ni elimina.
  const futuros = useMemoAU(function () {
    const hoyD = parsearFecha(hoyTxt);
    return cupos.filter(function (c) {
      const d = parsearFecha(c.fecha);
      return !d || !hoyD || d >= hoyD;
    });
  }, [cupos, hoyTxt]);

  // Meses con cupos para el filtro («abril 2027»…).
  const meses = useMemoAU(function () {
    const vistos = {}; const out = [];
    futuros.forEach(function (c) {
      const d = parsearFecha(c.fecha);
      if (!d) return;
      const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      if (vistos[k]) return;
      vistos[k] = 1;
      out.push({ k: k, d: d, txt: _AU_MESES[d.getMonth()] + ' ' + d.getFullYear() });
    });
    return out.sort(function (a, b) { return a.d - b.d; });
  }, [futuros]);

  // Lo que se ve con los filtros de ahora. La barra de selección actúa solo
  // sobre esto (seleccionCuposVisible).
  const visibles = useMemoAU(function () {
    return filtrarCuposLista(futuros, {
      mes: fMes === 'todos' ? '' : fMes,
      estado: fEstado === 'todos' ? '' : fEstado,
      sustanciador: filtroSus
    });
  }, [futuros, fMes, fEstado, filtroSus]);

  const res = resumenCuposLista(visibles);
  const porDia = [];
  const porFecha = {};
  visibles.forEach(function (c) {
    if (!porFecha[c.fecha]) { porFecha[c.fecha] = []; porDia.push(c.fecha); }
    porFecha[c.fecha].push(c);
  });
  const porApartar = cupos.filter(function (c) { return c.estado === 'POR_APARTAR'; });
  const nFiltros = (fMes !== 'todos' ? 1 : 0) + (fEstado !== 'todos' ? 1 : 0);
  const selLista = seleccionCuposVisible(sel, visibles);
  const selIds = selLista.map(function (c) { return c.idCupo; });
  const selCitados = selLista.filter(function (c) { return c.estado === 'RESERVADO'; });
  const porId = function (ids) {
    return ids.map(function (id) { return cupos.find(function (c) { return c.idCupo === id; }); }).filter(Boolean);
  };
  const hojaCupos = hoja && hoja.ids ? porId(hoja.ids) : [];

  // Lo que el servidor no bloqueó o no eliminó, con el motivo en palabras
  // (textoRechazoCupo). Antes se ignoraba y el admin creía que había quedado.
  function avisarRechazados(r, accion) {
    const rech = (r && r.rechazados) || [];
    if (!rech.length) return;
    const lista = rech.slice(0, 10).map(function (x) {
      const c = cupos.find(function (k) { return k.idCupo === x.idCupo; });
      return (c ? c.fecha + ' · ' + horaBonitaAudiencias(c.hora) + ' · ' + titleCaseNombre(c.sustanciador) : x.idCupo) +
        ': ' + textoRechazoCupo(x.motivo);
    }).join('\n');
    appAlert(lista + (rech.length > 10 ? '\n…' : ''),
      { titulo: rech.length + ' ' + _auPluralCupo(rech.length) + ' sin ' + accion, tono: 'error' });
  }

  function alListo(accion) {
    return function (r) { setHoja(null); setSel({}); avisarRechazados(r, accion); onCambio(); };
  }

  // Desbloquear = quitar la novedad que bloquea esos cupos (puede abarcar
  // muchos); el texto dice cuál se quita y cuántos cupos libera.
  async function desbloquear(c) {
    if (ocupado) return;
    const nov = novedades.find(function (n) { return String(n.id) === String(c.novedadId); });
    if (!nov) {
      await appAlert('Este bloqueo no tiene una novedad asociada: no se puede quitar desde aquí.', { tono: 'error' });
      return;
    }
    const n = cupos.filter(function (x) { return String(x.novedadId) === String(nov.id); }).length;
    const ok = await appConfirm(
      'Quita el bloqueo «' + (nov.motivo || '') + '» de ' +
      (nov.sustanciador === 'TODOS' ? 'todos' : titleCaseNombre(nov.sustanciador)) +
      ' del ' + nov.desde + (nov.hasta !== nov.desde ? ' al ' + nov.hasta : '') + ': ' +
      n + ' cupo' + (n === 1 ? '' : 's') + '.',
      { titulo: 'Desbloquear', btnOk: 'Sí, desbloquear', btnCancel: 'Cancelar' });
    if (!ok) return;
    await escribir(function () { return desactivarNovedadAudiencias(nov.id); }, 'No se pudo quitar el bloqueo');
  }

  // Lo que el servidor omitió al crear cupos (ya existían, festivo…).
  function avisarOmitidos(r) {
    const om = (r && r.omitidos) || [];
    if (!om.length) return;
    const lista = om.slice(0, 10).map(function (o) {
      return o.fecha + ' · ' + horaBonitaAudiencias(o.hora) + ' · ' + titleCaseNombre(o.sustanciador) +
        (o.motivo ? ' (' + o.motivo + ')' : '');
    }).join('\n');
    appAlert(lista + (om.length > 10 ? '\n…' : ''),
      { titulo: 'El servidor omitió ' + om.length + ' cupo' + (om.length === 1 ? '' : 's') });
  }

  // Columnas del cuadro: una por hora y sustanciador de lo que se ve, en orden
  // de hora y, dentro de la hora, en el de los chips de sustanciador.
  const ordenSus = function (n) {
    const i = sustanciadores.findIndex(function (x) { return x.norm === n; });
    return i < 0 ? 99 : i;
  };
  const columnasCu = (function () {
    const vistos = {}; const cols = [];
    visibles.forEach(function (c) {
      const norm = normNombreAudiencias(c.sustanciador);
      const k = horaAudienciasMin(c.hora) + '|' + norm;
      if (vistos[k]) return;
      vistos[k] = 1;
      cols.push({ k: k, hora: c.hora, min: horaAudienciasMin(c.hora), norm: norm, sustanciador: c.sustanciador });
    });
    cols.sort(function (a, b) { return (a.min - b.min) || (ordenSus(a.norm) - ordenSus(b.norm)); });
    const horas = [];
    cols.forEach(function (c) {
      const u = horas[horas.length - 1];
      if (u && u.min === c.min) u.n++; else horas.push({ hora: c.hora, min: c.min, n: 1 });
    });
    return { cols: cols, horas: horas };
  })();

  // Una celda del cuadro. Lo que se puede tocar depende del estado y del rol.
  function celdaCupo(c) {
    const est = String(c.estado || '').toLowerCase();
    const quien = c.fecha + ', ' + horaBonitaAudiencias(c.hora) + ', ' + titleCaseNombre(c.sustanciador);
    let txt, sub = '', alClic = null, pressed;
    if (c.estado === 'RESERVADO') {
      const cit = String(c.citado || '').trim();
      txt = cit ? titleCaseNombre(cit.split(' - ')[0]) : 'Citado';
      sub = c.expediente && c.expediente !== 'NUEVO' ? 'Exp. ' + c.expediente
        : (c.radicado || (c.ordenPolicia ? 'Orden ' + c.ordenPolicia : ''));
      alClic = function () { onAbrirCita(c); };
    } else if (c.estado === 'BLOQUEADO') {
      txt = 'Bloqueado'; sub = c.motivoBloqueo || '';
      if (canManageSlots && onAbrirNovedades) alClic = function () { desbloquear(c); };
    } else if (c.estado === 'LIBRE' || c.estado === 'POR_APARTAR') {
      txt = c.estado === 'LIBRE' ? 'Libre' : 'Por apartar';
      if (canManageSlots) {
        pressed = !!sel[c.idCupo];
        alClic = function () {
          setSel(function (prev) {
            const n = Object.assign({}, prev);
            if (n[c.idCupo]) delete n[c.idCupo]; else n[c.idCupo] = true;
            return n;
          });
        };
      }
    } else {
      txt = (_AU_ESTADOS_CUPOS[c.estado] || { texto: c.estado }).texto;
    }
    const cuerpo = <><span className="e">{txt}</span>{sub ? <span className="s">{sub}</span> : null}</>;
    if (!alClic) return <span className={'au-cel ' + est} title={quien}>{cuerpo}</span>;
    const etiqueta = c.estado === 'RESERVADO' ? 'Ver la cita del ' + quien
      : c.estado === 'BLOQUEADO' ? 'Desbloquear ' + quien : (pressed ? 'Quitar la marca de ' : 'Marcar ') + quien;
    return (
      <button type="button" className={'au-cel ' + est} aria-pressed={pressed === undefined ? undefined : pressed}
        aria-label={etiqueta + (sub ? ' (' + sub + ')' : '')} title={quien} onClick={alClic}>{cuerpo}</button>
    );
  }

  return (
    <div className={(canManageSlots ? '' : 'au-cl-sinadm') + (selIds.length ? ' au-cl-con-barra' : '')}>
      <p className="au-cl-resumen">
        <b>{res.libres}</b> {res.libres === 1 ? 'libre' : 'libres'} · <b>{res.citados}</b> {res.citados === 1 ? 'citado' : 'citados'} ·
        {' '}<b>{res.bloqueados}</b> {res.bloqueados === 1 ? 'bloqueado' : 'bloqueados'}
        {res.porApartar > 0 && <> · <b>{res.porApartar}</b> por apartar</>}
        {res.hasta && <> · hasta el {res.hasta}</>}
      </p>
      <div className="au-cl-fila">
        <div className={'au-cl-filtros' + (filtrosAbiertos ? ' abierta' : '')} id="au-cl-filtros">
          <span className="au-cl-filtro" role="group" aria-label="Mes">
            <span>Mes</span>
            <ChipAU on={fMes === 'todos'} onClick={function () { setFMes('todos'); }}>Todos</ChipAU>
            {meses.map(function (m) { return <ChipAU key={m.k} on={fMes === m.k} onClick={function () { setFMes(m.k); }}>{m.txt}</ChipAU>; })}
          </span>
          <span className="au-cl-filtro" role="group" aria-label="Estado">
            <span>Estado</span>
            <ChipAU on={fEstado === 'todos'} onClick={function () { setFEstado('todos'); }}>Todos</ChipAU>
            {[['POR_APARTAR', 'Por apartar'], ['LIBRE', 'Libre'], ['RESERVADO', 'Citado'], ['BLOQUEADO', 'Bloqueado']]
              .map(function (p) { return <ChipAU key={p[0]} on={fEstado === p[0]} onClick={function () { setFEstado(p[0]); }}>{p[1]}</ChipAU>; })}
          </span>
        </div>
        <button type="button" className="au-chip au-cl-btn-filtros" aria-expanded={filtrosAbiertos ? 'true' : 'false'}
          aria-controls="au-cl-filtros" onClick={function () { setFiltrosAbiertos(!filtrosAbiertos); }}>
          {nFiltros ? 'Filtros · ' + nFiltros : 'Filtros'}
        </button>
        {canManageSlots && (
          <span className="au-cl-gestion">
            {onAbrirNovedades && <button type="button" className="btn-neutro btn-chico au-btn-nov" aria-haspopup="dialog" onClick={onAbrirNovedades}>
              <Icon.Admin size={14} aria-hidden="true" />
              <span>Días sin audiencias{datos.novedadesActivas ? ' · ' + datos.novedadesActivas : ''}</span>
            </button>}
            {/* En tinte: el único botón lleno de la pantalla es «Pedir cita». */}
            <button type="button" className="btn-neutro btn-chico au-cl-agregar" onClick={function () { setHoja({ t: 'agregar' }); }}>
              Agregar cupos
            </button>
          </span>
        )}
      </div>
      {canManageSlots && porApartar.length > 0 && (
        <div className="au-cl-aviso">
          <span className="au-cl-aviso-txt">
            <b>{porApartar.length} {_auPluralCupo(porApartar.length)} por apartar en el Excel.</b> Hasta confirmarlos, nadie puede pedirlos.
          </span>
          <span className="au-cl-aviso-btn">
            <button type="button" className="btn-neutro btn-chico" disabled={ocupado} onClick={onCopiarApartar}>
              {copiadoApartar ? '✓ Copiado' : 'Copiar lista para el Excel'}
            </button>
            <button type="button" className="btn-neutro btn-chico" disabled={ocupado} onClick={onConfirmarApartar}>Ya los aparté</button>
          </span>
        </div>
      )}
      {canManageSlots && visibles.length > 0 && <p className="au-cl-pista">Toca los cupos libres para marcarlos; luego bloquéalos o elimínalos abajo.</p>}
      {!visibles.length && <p className="au-vacio-hoy">No hay cupos con esos filtros.</p>}
      {/* Cupos en cuadro (v3, decisión del usuario): un renglón por día y una
          columna por hora y sustanciador; el mes cabe en una pantalla y se ve
          dónde hay hueco. Libre / por apartar: tocar marca (barra de abajo);
          citado: abre la cita; bloqueado: desbloquear. El estado va en color y
          en forma (borde, barra, rayado, borde ámbar) y en palabra. */}
      {porDia.length > 0 && (
        <div className="au-cu-wrap">
          <table className="au-cu">
            <thead>
              <tr>
                <th className="au-cu-esq" rowSpan={2}><span className="sr-only">Día</span></th>
                {columnasCu.horas.map(function (h) {
                  return <th key={h.hora} className="au-cu-hora" colSpan={h.n}>{horaBonitaAudiencias(h.hora)}</th>;
                })}
              </tr>
              <tr>
                {columnasCu.cols.map(function (c) {
                  return <th key={c.k} className="au-cu-sus" scope="col">{_auPrimerNombre(c.sustanciador)}</th>;
                })}
              </tr>
            </thead>
            <tbody>
              {porDia.map(function (fecha) {
                const dia = porFecha[fecha];
                const diaEntero = cupos.filter(function (c) { return c.fecha === fecha; });
                const d = parsearFecha(fecha);
                const marcables = dia.filter(function (c) { return c.estado === 'LIBRE' || c.estado === 'POR_APARTAR'; });
                const todasMarcadas = marcables.length > 0 && marcables.every(function (c) { return sel[c.idCupo]; });
                return (
                  <tr key={fecha}>
                    <th className="au-cu-fecha" scope="row">
                      {canManageSlots && marcables.length > 0 ? (
                        <button type="button" className="au-cu-fbtn" aria-pressed={todasMarcadas}
                          title={todasMarcadas ? 'Quitar la marca del día' : 'Marcar los cupos libres del día'}
                          onClick={function () {
                            setSel(function (prev) {
                              const n = Object.assign({}, prev);
                              marcables.forEach(function (c) { if (todasMarcadas) delete n[c.idCupo]; else n[c.idCupo] = true; });
                              return n;
                            });
                          }}>
                          <b>{_AU_DIAS_CORTO[d.getDay()]} {d.getDate()}</b><small>{_AU_MESES[d.getMonth()].slice(0, 3)}</small>
                        </button>
                      ) : (
                        <span className="au-cu-fbtn"><b>{_AU_DIAS_CORTO[d.getDay()]} {d.getDate()}</b><small>{_AU_MESES[d.getMonth()].slice(0, 3)}</small></span>
                      )}
                      {canManageSlots && onAbrirNovedades && puedeBloquearDiaCupos(diaEntero) && (
                        <button type="button" className="au-cl-texto au-cu-bdia" onClick={function () { setHoja({ t: 'dia', fecha: fecha }); }}>
                          Bloquear el día
                        </button>
                      )}
                    </th>
                    {columnasCu.cols.map(function (col) {
                      const c = dia.find(function (x) { return x.hora === col.hora && normNombreAudiencias(x.sustanciador) === col.norm; });
                      return <td key={col.k}>{c ? celdaCupo(c) : <span className="au-cel nada" aria-label="Sin cupo">—</span>}</td>;
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selIds.length > 0 && (
        <div className="au-cl-barra" role="region" aria-label="Cupos seleccionados">
          <span className="au-cl-barra-cuenta">{selIds.length} {selIds.length === 1 ? 'seleccionado' : 'seleccionados'}</span>
          {selCitados.length > 0 && (
            <span className="au-cl-ignora">{selCitados.length} {selCitados.length === 1 ? 'citado se ignora' : 'citados se ignoran'}</span>
          )}
          <span className="au-cl-barra-acc">
            <button type="button" className="btn-neutro" onClick={function () { setHoja({ t: 'bloquear', ids: selIds }); }}>Bloquear</button>
            <button type="button" className="btn-neutro" onClick={function () { setHoja({ t: 'eliminar', ids: selIds }); }}>Eliminar</button>
            <button type="button" className="au-cl-texto" onClick={function () { setSel({}); }}>Quitar selección</button>
          </span>
        </div>
      )}
      {hoja && hoja.t === 'agregar' && (
        <AgregarCuposHoja existentes={cupos} sustanciadores={sustanciadores} hoy={_auHoy()}
          onCerrar={function () { setHoja(null); }}
          onListo={function (r) { setHoja(null); avisarOmitidos(r); onCambio(); }} />
      )}
      {hoja && hoja.t === 'bloquear' && (
        // Solo los libres: el servidor rechaza los por apartar (bloquearCupos).
        <BloquearHoja
          cupos={hojaCupos.filter(function (c) { return c.estado === 'LIBRE'; })}
          sinBloquear={hojaCupos.filter(function (c) { return c.estado === 'POR_APARTAR'; }).length}
          citados={hojaCupos.filter(function (c) { return c.estado === 'RESERVADO'; })}
          onCerrar={function () { setHoja(null); }} onListo={alListo('bloquear')} />
      )}
      {hoja && hoja.t === 'dia' && (
        <BloquearHoja cupos={[]} fecha={hoja.fecha} sinBloquear={0}
          citados={cupos.filter(function (c) { return c.fecha === hoja.fecha && c.estado === 'RESERVADO'; })}
          onCerrar={function () { setHoja(null); }} onListo={alListo('bloquear')} />
      )}
      {hoja && hoja.t === 'eliminar' && (
        <EliminarCuposHoja cupos={hojaCupos.filter(function (c) { return c.estado !== 'RESERVADO'; })}
          onCerrar={function () { setHoja(null); }} onListo={alListo('eliminar')} />
      )}
    </div>
  );
}

// ── Vista Lista: todas las citas, también las pasadas ──
// `decreto(c)`: el botón «Decretar inspección» de la fila (o null). Sin
// `decreto` (inspector) la tabla no lleva esa columna.
// (2026-11-11) El buscador es de la pantalla (común con la Agenda). La Lista
// arranca en «De hoy en adelante»; las pasadas van plegadas y, cuando se
// busca, abiertas (`pasadasAbiertas`). Las inspecciones al lugar de hoy en
// adelante entran como filas (`c._insp`): abren la visita, sin sustanciador.
function VistaLista({ proximas, pasadas, pasadasAbiertas, onVerPasadas, buscando, canManageSlots, clicableCita, onAbrirCita, decreto }) {
  if (!proximas.length && !pasadas.length) {
    return buscando ? null : <p className="au-vacio-hoy">Sin citaciones</p>;
  }
  const verPasadas = pasadasAbiertas && pasadas.length > 0;
  const nCol = decreto ? 8 : 7;
  const sep = function (texto, k) { return <tr className="au-tabla-sep" key={k}><td colSpan={nCol}>{texto}</td></tr>; };
  const botonPasadas = !buscando && pasadas.length > 0 && (
    <button type="button" className="au-cl-texto au-ver-pegadas" aria-expanded={pasadasAbiertas ? 'true' : 'false'}
      onClick={onVerPasadas}>
      {pasadasAbiertas ? 'Ocultar las pasadas' : 'Ver las ' + pasadas.length + ' pasadas'}
    </button>
  );
  const filaInspTabla = function (c) {
    return (
      <tr key={c.idCupo} className="clic" onClick={function () { window.abrirVisitaDetail && window.abrirVisitaDetail(c.fila); }}>
        <td><button type="button" className="au-tabla-abrir"
          aria-label={'Abrir la inspección al lugar del ' + c.fecha}
          onClick={function (e) { e.stopPropagation(); window.abrirVisitaDetail && window.abrirVisitaDetail(c.fila); }}>{c.fecha}</button></td>
        <td>{c.hora ? horaBonitaAudiencias(c.hora) : 'Sin hora'}</td>
        <td><span className="au-sindoc">—</span></td>
        <td>{_auCaso(c)}</td>
        <td><b>{_AU_SVG_PIN}Inspección al lugar</b>{c.nota ? <span className="au-sindoc"> · {c.nota}</span> : null}</td>
        <td></td>
        <td>{titleCaseNombre(c.inspector || '')}</td>
        {decreto && <td></td>}
      </tr>
    );
  };
  return (
    <div>
      <div className="au-tabla">
        <table>
          <thead><tr><th>Fecha</th><th>Hora</th><th>Sustanciador</th><th>Exp./Radicado</th>
            <th>Citado</th><th>Documento</th><th>Inspector</th>{decreto && <th>Inspección</th>}</tr></thead>
          <tbody>
            {proximas.length > 0 && sep('De hoy en adelante', 'sep-prox')}
            {proximas.map(function (c) { return c._insp ? filaInspTabla(c) : filaTabla(c); })}
            {verPasadas && sep('Pasadas', 'sep-pas')}
            {verPasadas && pasadas.map(filaTabla)}
          </tbody>
        </table>
      </div>
      <div className="au-lrows">
        {proximas.length > 0 && <p className="au-lrows-sep">De hoy en adelante</p>}
        {proximas.map(function (c) { return c._insp ? filaInspMovil(c) : filaMovil(c); })}
        {verPasadas && <p className="au-lrows-sep">Pasadas</p>}
        {verPasadas && pasadas.map(filaMovil)}
      </div>
      {botonPasadas}
    </div>
  );

  function filaInspMovil(c) {
    return (
      <button type="button" className="au-lrow clic" key={c.idCupo}
        onClick={function () { window.abrirVisitaDetail && window.abrirVisitaDetail(c.fila); }}>
        <span className="l1"><span>{c.fecha} · {c.hora ? horaBonitaAudiencias(c.hora) : 'Sin hora'}</span></span>
        <span className="l2"><b>{_AU_SVG_PIN}Inspección al lugar</b> · {c.direccion}</span>
        <span className="l3">{_auCaso(c)}{[c.nota, _auInsp(c.inspector)].filter(Boolean).map(function (x) { return ' · ' + x; }).join('')}</span>
      </button>
    );
  }

  function filaTabla(c) {
    // Con teclado se abre desde el botón de la fecha (la fila sigue siendo
    // clicable con el puntero): un <tr> con onClick no recibe foco y la cita
    // no se podía abrir sin mouse.
    const clic = clicableCita(c);
    return (
      <tr key={c.idCupo} className={clic ? 'clic' : ''}
        onClick={clic ? function () { onAbrirCita(c); } : undefined}>
        <td>{clic
          ? <button type="button" className="au-tabla-abrir"
              aria-label={'Abrir la cita del ' + c.fecha + ', ' + horaBonitaAudiencias(c.hora) + (c.citado ? ', ' + c.citado : '')}
              onClick={function (e) { e.stopPropagation(); onAbrirCita(c); }}>{c.fecha}</button>
          : c.fecha}</td>
        <td>{horaBonitaAudiencias(c.hora)}</td>
        <td>{titleCaseNombre(c.sustanciador)}</td>
        <td>{_auCaso(c)}</td>
        <td><b>{c.citado}</b></td>
        <td>{c.citado ? _auDocTxt(c) : null}</td>
        <td>{titleCaseNombre(c.reservadoPor || '')}{canManageSlots && c.sinVisita && <span className="au-sindoc"> · sin visita asociada</span>}</td>
        {decreto && <td className="au-dec-td">{decreto(c)}</td>}
      </tr>
    );
  }

  function filaMovil(c) {
    // Clicable = botón (foco y Enter/Espacio); si no, un div.
    const clic = clicableCita(c);
    const Fila = clic ? 'button' : 'div';
    const cuerpo = (<>
      <span className="l1"><span>{c.fecha} · {horaBonitaAudiencias(c.hora)}</span></span>
      <span className="l2"><b>{c.citado || _auCaso(c)}</b>{c.citado ? <> · {_auDocTxt(c)}</> : null}</span>
      <span className="l3">{_auCaso(c)} · {_auSust(c.sustanciador)}{c.reservadoPor ? ' · ' + _auInsp(c.reservadoPor) : ''}
        {canManageSlots && c.sinVisita ? ' · sin visita asociada' : ''}</span>
    </>);
    const dec = decreto ? decreto(c) : null;
    // Con el botón de decretar la fila no puede ser un botón (no se anidan):
    // el borde va afuera y la parte que abre la cita, adentro.
    if (dec) return (
      <div className="au-lrow au-lrow-dec" key={c.idCupo}>
        <Fila className={'au-lrow-b' + (clic ? ' clic' : '')} type={clic ? 'button' : undefined}
          onClick={clic ? function () { onAbrirCita(c); } : undefined}>{cuerpo}</Fila>
        <span className="au-dec">{dec}</span>
      </div>
    );
    return (
      <Fila className={'au-lrow' + (clic ? ' clic' : '')} key={c.idCupo}
        type={clic ? 'button' : undefined}
        onClick={clic ? function () { onAbrirCita(c); } : undefined}>{cuerpo}</Fila>
    );
  }
}

// ── Citaciones visitas completadas (solo admin): copiar de a una ──
// (2026-11-05) Cada renglón rotula sus datos (citado, caso, sustanciador):
// antes decía «sin sustanciador · 20261126691 · Nombre» todo seguido y no se
// sabía qué era cada cosa. «Copiar» deja la citación marcada como copiada
// (marca local al instante + marcarPegadasExcel por detrás, hoja
// EXCEL_PEGADAS): se copia de a una, nunca todas juntas, y la palabra es
// «copiada» — la app no sabe si ya se pegó. El renglón recién copiado no se
// mueve ni se atenúa (no saltar bajo el dedo); en la siguiente carga pasa al
// grupo de abajo, plegado y atenuado.
// «Caso»: el radicado (o «Orden …») y, con expediente, la etiqueta «Exp. N»
// al lado — antes el radicado se escondía cuando traía expediente. El
// «radicado» de una fila sin radicado real es la orden.
function _auCasoExcel(r) {
  const rad = String(r.radicado || '').trim();
  const ord = r.ordenPolicia || (normOrdenAudiencias(rad) ? rad : '');
  const caso = rad && rad !== ord ? rad : (ord ? 'Orden ' + ord : '');
  const exp = r.expediente && r.expediente !== 'NUEVO'
    ? <span className="exp-tag">Exp. {r.expediente}</span> : null;
  if (exp) return <>{exp} {caso}</>;
  return caso || '';
}

// (2026-11-11, maqueta propuesta-audiencias-v2.html) Tope de 3 por copiar y
// «Ver N más»: la lista no tenía tope y empujaba todo lo demás hacia abajo
// (por debajo de 1200 px va encima de la Agenda).
var _AU_COMPLETADAS_TOPE = 3;
function CompletadasCaja({ lista, pegadas, copiadasLocal, aviso, onCopiar }) {
  const [verCopiadas, setVerCopiadas] = useStateAU(false);
  const [verTodas, setVerTodas] = useStateAU(false);
  const sep = separarPegadasExcel(lista, pegadas);
  const ocultas = verTodas ? 0 : Math.max(0, sep.pendientes.length - _AU_COMPLETADAS_TOPE);
  // «N por copiar» descuenta las recién copiadas (marca local): el renglón se
  // queda en su sitio hasta recargar, pero el conteo dice lo que falta.
  const porCopiar = sep.pendientes.filter(function (r) { return !copiadasLocal[r.idCupo]; }).length;
  const fila = function (r) {
    // La marca del servidor (r.pegada) manda; la local solo pinta el botón y
    // el renglón mientras no se recarga la pantalla.
    // Una cambiada después de copiar: la marca local de la copia corregida
    // manda sobre la del servidor (que guarda la fila vieja).
    const loc = copiadasLocal[r.idCupo];
    const cambiada = r.cambio && !(loc && loc.fila === r.filaTSV);
    const m = cambiada ? null : (loc && r.cambio ? loc : (r.pegada || loc || null));
    const cit = partirCitadoExcel(r.citado);
    // v3: tres renglones cortos (antes cinco con rótulos): cuándo + Copiar,
    // quién, y el caso con su sustanciador.
    return (
      <div className={'au-exc2' + (r.pegada ? ' pegada' : '')} key={r.idCupo}
        title={r.fechaCompletada ? 'Visita completada ' + formatearFecha(r.fechaCompletada) : undefined}>
        <div className="au-exc2-l1">
          <b>{_auDiaCorto(r.fecha)}/{String(r.fecha).slice(-4)} · {horaBonitaAudiencias(r.hora)}</b>
          <button type="button" className={'btn-accion au-exc-btn' + (m ? ' ok' : '')}
            aria-label={m ? 'Copiar otra vez la citación del ' + r.fecha : 'Copiar fila para el Excel'}
            title={m ? 'Copiar otra vez la fila para el Excel' : 'Copiar fila para el Excel'}
            onClick={function () { onCopiar(r); }}>
            {m ? '✓ Copiada' : <>{_AU_SVG_COPIAR}{cambiada ? 'Copiar corregida' : 'Copiar'}</>}
          </button>
        </div>
        {cambiada && (
          <p className="au-exc-cambio">Cambió después de copiarla el {r.pegada.en}: {cambiosFilaExcel(r.filaAntes, r.filaTSV).map(function (c) {
            return c.columna.toLowerCase() + ' (antes «' + (c.antes || 'vacío') + '»)';
          }).join(', ')}. Corrígela en el Excel.</p>
        )}
        <p className="au-exc2-l2">
          {cit.nombre
            ? <>{cit.nombre}{cit.documento ? ' · C.C. ' + _auDocPuntos(cit.documento) : ''}</>
            : <span className="au-sindoc">Sin nombre</span>}
        </p>
        <p className="au-exc2-l3">
          {_auCasoExcel(r)}{' · '}
          {r.sustanciador ? titleCaseNombre(r.sustanciador) : <span className="au-exc-sin">Sustanciador por asignar en el Excel</span>}
        </p>
        {m && <p className="au-exc-marca">Copiada el {m.en}{m.por ? ' · ' + titleCaseNombre(m.por) : ''}</p>}
      </div>
    );
  };
  return (
    <section className="au-caja" aria-labelledby="au-t-exc">
      <h2 id="au-t-exc">Citaciones visitas completadas</h2>
      <p className="au-exc-ayuda">Cópialas de a una y pégalas en el Excel del despacho.</p>
      {!sep.pendientes.length
        ? <p className="au-vacio-hoy">{sep.pegadas.length ? 'Todas están copiadas' : 'Sin citaciones'}</p>
        : <p className="au-exc-cuenta">{porCopiar} por copiar</p>}
      <p className="sr-only" role="status" aria-live="polite">{aviso}</p>
      {(ocultas ? sep.pendientes.slice(0, _AU_COMPLETADAS_TOPE) : sep.pendientes).map(fila)}
      {(ocultas > 0 || (verTodas && sep.pendientes.length > _AU_COMPLETADAS_TOPE)) && (
        <button type="button" className="au-cl-texto au-ver-pegadas" aria-expanded={verTodas ? 'true' : 'false'}
          onClick={function () { setVerTodas(!verTodas); }}>
          {verTodas ? 'Ver menos' : 'Ver ' + ocultas + ' más'}
        </button>
      )}
      {sep.pegadas.length > 0 && (
        <button type="button" className="au-cl-texto au-ver-pegadas" aria-expanded={verCopiadas ? 'true' : 'false'}
          onClick={function () { setVerCopiadas(!verCopiadas); }}>
          {verCopiadas ? 'Ocultar las ya copiadas' : 'Ver las ' + sep.pegadas.length + ' ya copiadas'}
        </button>
      )}
      {verCopiadas && sep.pegadas.map(fila)}
    </section>
  );
}

// ── Pedidas hoy: lo que reservaron hoy todos los inspectores ──
// Con las pedidas sin señal que la cola todavía no confirmó (`pendientes`).
// (2026-11-11, decisión del usuario: arriba, pero chica) Un renglón de una
// línea por pedida. Admin en escritorio (≥1200): primera caja del riel, encima
// de las completadas. Resto (inspector, supervisor y admin <1200): un solo
// renglón plegable bajo el título (PedidasHoyLinea).
function _auPedidasTodas(cupos, pendientes, hoyTxt) {
  return pendientes.map(function (p) {
    return { c: Object.assign({}, p.cupo, { radicado: p.caso.radicado, ordenPolicia: p.caso.ordenPolicia }),
      estado: p.estado, clave: 'p' + p.requestId, cola: true };
  }).concat(pedidasHoyAudiencias(cupos, hoyTxt).map(function (c) {
    return { c: c, estado: 'ok', clave: c.idCupo };
  }));
}

function AuPedidasRenglones({ items, usuario, yo, clicableCita, onAbrirCita }) {
  return items.map(function (it) {
    const c = it.c;
    const mia = normNombreAudiencias(c.reservadoPor || usuario.usuario) === yo;
    const onClic = !it.cola && clicableCita(c) ? function () { onAbrirCita(c); } : undefined;
    const Tag = onClic ? 'button' : 'div';
    const cuando = it.estado === 'cola' ? 'en cola' : it.estado === 'fallo' ? 'no se pudo: pide otra'
      : String(c.reservadoEn || '').slice(11, 16);
    return (
      <Tag className="au-ped-r" key={it.clave} type={onClic ? 'button' : undefined} onClick={onClic}>
        <span className={'au-est-dot ' + it.estado} role="img"
          aria-label={it.estado === 'ok' ? 'Confirmada' : it.estado === 'cola' ? 'En cola' : 'No se pudo'}></span>
        <span className="cuando">{_auDiaCorto(c.fecha)} · {horaBonitaAudiencias(c.hora)}</span>
        <span className="resto">{_auPrimerNombre(c.sustanciador)} · {_auCaso(c)} · {mia ? 'tú' : _auPrimerNombre(c.reservadoPor)}</span>
        {cuando && <span className={'hace' + (it.estado === 'fallo' ? ' fallo' : '')}>{cuando}</span>}
      </Tag>
    );
  });
}

function PedidasHoyCaja({ cupos, pendientes, hoyTxt, usuario, yo, clicableCita, onAbrirCita }) {
  const items = _auPedidasTodas(cupos, pendientes, hoyTxt);
  return (
    <section className="au-caja au-pedidas" aria-labelledby="au-t-ped">
      <h2 id="au-t-ped">Pedidas hoy{items.length ? <span className="au-grupo-n"> · {items.length}</span> : null}</h2>
      {!items.length ? <p className="au-pedidas-nada">Ninguna</p>
        : <AuPedidasRenglones items={items} usuario={usuario} yo={yo} clicableCita={clicableCita} onAbrirCita={onAbrirCita} />}
    </section>
  );
}

function PedidasHoyLinea({ cupos, pendientes, hoyTxt, usuario, yo, clicableCita, onAbrirCita }) {
  const [abierta, setAbierta] = useStateAU(false);
  const items = _auPedidasTodas(cupos, pendientes, hoyTxt);
  if (!items.length) return <p className="au-ped-linea vacia">Hoy no se han pedido citas</p>;
  const u = items[0].c;
  return (
    <div className="au-ped-wrap">
      <button type="button" className="au-ped-linea" aria-expanded={abierta ? 'true' : 'false'} aria-controls="au-ped-abierta"
        onClick={function () { setAbierta(!abierta); }}>
        <span className="au-est-dot ok" aria-hidden="true"></span>
        <b>{items.length} {items.length === 1 ? 'pedida hoy' : 'pedidas hoy'}</b>
        <span className="ult">· la última: {_auDiaCorto(u.fecha)} · {horaBonitaAudiencias(u.hora)}</span>
        <span className="ver">{abierta ? 'Ocultar' : 'Ver'}</span>
      </button>
      {abierta && (
        <div className="au-ped-abierta" id="au-ped-abierta">
          <AuPedidasRenglones items={items} usuario={usuario} yo={yo} clicableCita={clicableCita} onAbrirCita={onAbrirCita} />
        </div>
      )}
    </div>
  );
}

// ── Pantalla ────────────────────────────────────────────────────
// Refresco por detrás: al volver a la pestaña, al volver la señal y cada 15
// minutos con la pestaña a la vista. Antes solo se leía al entrar y tras
// escribir, y «Pedidas hoy» del admin se quedaba vieja. 15 y no 5 (2026-11-04):
// cada lectura le cuesta al servidor, aunque ahora la sirva de su caché.
var _AU_REFRESCO_MS = 15 * 60 * 1000;

// modo="hoja": la pestaña Programación (programacion.jsx) usa esta pantalla para
// cargar y escribir, y pinta la hoja en lugar de las vistas de siempre.
function AudienciasScreen({ usuario, modo, onNavegar, onHoja }) {
  const [datos, setDatos] = useStateAU(null); // {cupos, novedadesActivas, ultimaFechaConCupo}
  const [novedades, setNovedades] = useStateAU([]);
  const [excel, setExcel] = useStateAU(null); // con permiso de cupos: {lista, pegadas}
  const [cargando, setCargando] = useStateAU(true);
  const [error, setError] = useStateAU('');
  const [sinConexion, setSinConexion] = useStateAU(false);
  // 'agenda' | 'cupos' | 'lista'. Programación › «Cupos…» deja la marca para abrir en Cupos.
  const [vista, setVista] = useStateAU(function () {
    try {
      const v = sessionStorage.getItem('cu_au_vista_ini');
      if (v) { sessionStorage.removeItem('cu_au_vista_ini'); if (v === 'cupos' || v === 'lista') return v; }
    } catch (e) { /* sin sessionStorage: la de siempre */ }
    return 'agenda';
  });
  const [filtroSus, setFiltroSus] = useStateAU(''); // '' = todos; norm(nombre)
  const [misCitas, setMisCitas] = useStateAU(true); // inspector: «Mis citas» al entrar
  const [q, setQ] = useStateAU('');                 // búsqueda común de Agenda y Lista
  const [verPasadas, setVerPasadas] = useStateAU(false); // Lista: las pasadas abiertas
  // «Citaciones visitas completadas»: marcas de copiado optimistas (la del
  // servidor viaja en excel.pegadas) y el aviso para el lector de pantalla.
  const [copiadasLocal, setCopiadasLocal] = useStateAU({});
  const [avisoCopia, setAvisoCopia] = useStateAU('');
  const [ocupado, setOcupado] = useStateAU(false); // escritura en curso
  const [cuposPedir, setCuposPedir] = useStateAU(null);    // precargados para «Pedir cita»
  const [pendientes, setPendientes] = useStateAU([]);      // citas pedidas sin señal
  const [filas, setFilas] = useStateAU([]);        // BD VISITAS: citas viejas de la Agenda
  // «Decretar inspección» en la fila de la cita (2026-11-04): la fila en curso
  // y las recién decretadas (por radicado y por cupo) mientras BD se relee.
  const [decretando, setDecretando] = useStateAU('');
  const [recien, setRecien] = useStateAU({});
  // La hoja abierta de la pantalla, una a la vez: {t:'pedir'} | {t:'cita', cita}
  // | {t:'novedades'}. Las hojas de la vista Cupos viven en VistaCupos.
  const [hoja, setHoja] = useStateAU(null);
  // Calendario (v3): semana y día elegidos, y si se ven los cupos libres (el
  // admin los ve de entrada: arma el día como en el Excel).
  const [semana, setSemana] = useStateAU(_auSemanaInicial);
  const [verLibres, setVerLibres] = useStateAU(puede('cupos', usuario));
  // «Copiar lista para el Excel» de los cupos por apartar (Por hacer y Cupos).
  const [copiadoApartar, setCopiadoApartar] = useStateAU(false);

  const canManageSlots = puede('cupos', usuario);
  const canBook = puede('pedirCita', usuario);
  const canInspect = puede('inspecciones', usuario);
  const overview = veTodasLasVisitas(usuario);
  // Días sin audiencias conserva la regla del sustanciador en el servidor.
  const esSup = usuario.rol === 'SUPERVISOR';
  const managesTeamDays = usuario.rol === 'ADMIN';
  const canManageDays = managesTeamDays || esSup;
  const esInsp = modo !== 'hoja' && !overview && !canManageSlots;
  const yo = normNombreAudiencias(usuario.usuario);

  function aplicar(r) {
    setDatos({
      cupos: r.cupos || [],
      novedadesActivas: r.novedadesActivas || 0,
      ultimaFechaConCupo: r.ultimaFechaConCupo || '',
      observaciones: r.observaciones || {}
    });
    setNovedades(r.novedades || []);
    if (canManageSlots) {
      setExcel({ lista: r.completadas || [], pegadas: r.pegadas || {} });
      setCopiadasLocal({}); // tras recargar, la marca del servidor es la que manda
    }
  }

  // Abre con la copia local y la actualiza por detrás. Trae todas las citas,
  // también las pasadas: la Lista las muestra todas en orden (decisión del usuario).
  // gasPost ya lanza el error cuando el backend responde ok: false.
  // `fresca` (tras una escritura): no pinta primero la copia guardada, que ya
  // es vieja; antes se veía un instante el estado anterior a lo que se hizo.
  async function cargar(op) {
    const fresca = !!(op && op.fresca);
    const copia = _auLeerCopia(hearingCacheKey(usuario));
    if (copia && !fresca) { aplicar(copia); setCargando(false); }
    else if (!datos) setCargando(true);
    if (!navigator.onLine) {
      setSinConexion(true);
      if (!copia && !datos) setError('Sin conexión y sin datos guardados en este equipo.');
      setCargando(false);
      return;
    }
    try {
      const r = await agendaAudiencias({ incluirPasadas: true, firma: copia && copia.firma });
      if (!r.sinCambios) {
        aplicar(r);
        _auGuardarCopia(hearingCacheKey(usuario), r);
      }
      setSinConexion(false); setError('');
    } catch (e) {
      if (copia || datos) setSinConexion(true);
      else setError(e.message || 'No se pudo cargar la agenda de audiencias.');
    }
    setCargando(false);
    citasPendientes().then(setPendientes).catch(function () {});
  }

  function precargarCupos() {
    if (!canBook || !navigator.onLine) return;
    listarCuposAudiencias().then(function (r) { setCuposPedir(opcionesPedirCita(r.cupos || [], 5)); })
      .catch(function () {});
  }

  useEffectAU(() => {
    cargar();
    precargarCupos();
    // Cupos apartados para pedir citas sin señal en campo (se repiten sin daño).
    // Una vez al día por equipo, o si faltan (apartarCuposAudiencias, api.js).
    if (canBook && esInsp && navigator.onLine) apartarCuposAudiencias().catch(function () {});
  }, []);

  // Refresco: cada _AU_REFRESCO_MS con la pestaña a la vista, al volver a ella y
  // al volver la señal. Nunca durante una escritura.
  const ocupadoRef = useRefAU(false);
  ocupadoRef.current = ocupado;
  const cargarRef = useRefAU(cargar);
  cargarRef.current = cargar;
  useEffectAU(() => {
    function refrescar() {
      if (document.hidden || ocupadoRef.current || !navigator.onLine) return;
      cargarRef.current();
    }
    function alVolver() { if (!document.hidden) refrescar(); }
    const id = setInterval(refrescar, _AU_REFRESCO_MS);
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('online', refrescar);
    return function () {
      clearInterval(id);
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('online', refrescar);
    };
  }, []);

  // La Agenda cruza los cupos con las citas viejas de BD VISITAS
  // (FECHA CITACION): carga al montar y se re-pinta con el refresco.
  useEffectAU(() => {
    const leer = () => leerVisitas().then(function (r) { setFilas((r && r.datos) || []); }).catch(function () {});
    leer();
    return suscribirVisitas(leer);
  }, []);

  const hoyTxt = formatearFecha(_auHoy());

  const sustanciadores = useMemoAU(() => {
    const vistos = {}; const out = [];
    ((datos && datos.cupos) || []).forEach(function (c) {
      const s = String(c.sustanciador || '').trim();
      const n = normNombreAudiencias(s);
      if (!s || vistos[n]) return;
      vistos[n] = 1;
      out.push({ nombre: s, norm: n });
    });
    return out;
  }, [datos]);

  // El supervisor entra filtrado por su nombre como sustanciador, una sola
  // vez: antes el efecto corría con cada recarga (sustanciadores se recalcula)
  // y si había elegido «Todos» lo devolvía a su nombre.
  const filtroSupAplicado = useRefAU(false);
  useEffectAU(() => {
    if (!esSup || filtroSupAplicado.current) return;
    const mio = sustanciadores.find(function (s) { return s.norm === yo; });
    if (!mio) return;
    filtroSupAplicado.current = true;
    if (!filtroSus) setFiltroSus(mio.norm);
  }, [sustanciadores]);

  // ── Derivados de vista ──
  const soloMias = esInsp && misCitas;

  // Chip «Inspecciones al lugar» (2026-11-11): vive en filtroSus como 'INSP'.
  // Un sustanciador elegido filtra audiencias; las inspecciones siguen
  // (decisión del usuario: la supervisora entra filtrada y también las ve).
  const soloInsp = filtroSus === 'INSP';
  const susFiltro = soloInsp ? '' : filtroSus;
  const buscando = !!q.trim();

  // Lista: citas del bloque con los mismos filtros de la Agenda (antes los
  // chips de sustanciador no la filtraban) más las inspecciones de hoy en
  // adelante, partidas en próximas y pasadas.
  const lista = useMemoAU(function () {
    if (!datos) return { proximas: [], pasadas: [] };
    const citas = soloInsp ? [] : filtrarListaAudiencias(datos.cupos, {
      q: q, incluirPasadas: true, hoy: hoyTxt, deQuien: soloMias ? yo : '', sustanciador: susFiltro
    });
    const p = partirListaAudiencias(citas, hoyTxt);
    const insp = agendaAudienciasDias(filas, [], hoyTxt,
      { soloInspecciones: true, q: q, soloDe: soloMias ? usuario.usuario : '' })
      .reduce(function (a, g) { return a.concat(g.citas); }, [])
      .map(function (r) {
        return { _insp: true, idCupo: 'insp-' + (r.fila._idx != null ? r.fila._idx : r.caso.radicado), fecha: r.fechaTxt,
          hora: r.hora, radicado: r.caso.radicado, ordenPolicia: r.caso.ordenPolicia, expediente: r.caso.expediente,
          direccion: r.direccion, inspector: r.inspector, nota: r.nota, fila: r.fila };
      });
    const proximas = p.proximas.concat(insp).sort(function (a, b) {
      return (parsearFecha(a.fecha) - parsearFecha(b.fecha)) || (horaAudienciasMin(a.hora) - horaAudienciasMin(b.hora));
    });
    return { proximas: proximas, pasadas: p.pasadas };
  }, [datos, filas, q, hoyTxt, soloMias, yo, susFiltro, soloInsp]);

  // Vista Agenda: filtros vigentes («Mis citas» del inspector, chip de
  // sustanciador — con sustanciador elegido las citas viejas no salen), la
  // búsqueda común y las inspecciones al lugar.
  const optsAgenda = useMemoAU(function () {
    return { soloDe: soloMias ? usuario.usuario : '', sustanciador: susFiltro, q: q,
      inspecciones: true, soloInspecciones: soloInsp };
  }, [soloMias, susFiltro, soloInsp, q]);
  const agendaDias = useMemoAU(function () {
    return agendaAudienciasDias(filas, (datos && datos.cupos) || [], hoyTxt, optsAgenda);
  }, [filas, datos, hoyTxt, optsAgenda]);
  // El Calendario lee la semana sin búsqueda (al buscar se ve la lista).
  const optsCalendario = useMemoAU(function () { return Object.assign({}, optsAgenda, { q: '' }); }, [optsAgenda]);

  const decretadas = useMemoAU(function () { return inspeccionesDecretadas(filas); }, [filas]);
  const programadas = useMemoAU(function () { return inspeccionesProgramadasCaso(filas); }, [filas]);

  // Las del backend (cupos del bloque) + las citas escritas a mano en una visita completada.
  const completadas = useMemoAU(function () {
    // Con los cupos: la recién completada sale ya con su sustanciador, sin
    // esperar la respuesta del servidor.
    return excel ? citacionesCompletadasExcel(excel.lista, filas, hoyTxt, datos && datos.cupos) : [];
  }, [excel, filas, hoyTxt, datos]);

  const quedanCupos = canManageSlots && datos && datos.ultimaFechaConCupo &&
    (function () {
      const n = diasHabilesHasta(parsearFecha(datos.ultimaFechaConCupo));
      return n != null && n < 30;
    })();

  // ── Escrituras ──
  // Todas las de un toque pasan por aquí: una a la vez (ocupado), el error en
  // un aviso y la agenda se vuelve a leer. Devuelve si salió bien.
  async function escribir(fn, msgError) {
    if (ocupado) return false;
    setOcupado(true);
    let ok = true;
    try { await fn(); } catch (e) {
      ok = false;
      await appAlert(msgError + ': ' + (e.message || e), { tono: 'error' });
    }
    await cargar({ fresca: true });
    setOcupado(false);
    return ok;
  }

  async function liberarCupoDe(c) {
    if (ocupado) return;
    const ok = await appConfirm(
      '¿Liberar la cita del ' + c.fecha + ' a las ' + horaBonitaAudiencias(c.hora) + '?\n\n' +
      'El cupo vuelve a estar libre y la visita queda sin fecha de citación.',
      { titulo: 'Liberar cita', btnOk: 'Sí, liberar', btnCancel: 'Cancelar', peligro: true });
    if (!ok) return;
    await escribir(async function () {
      await liberarCupoAudiencias(c.idCupo, 'Liberado desde la pestaña Audiencias');
      setHoja(null);
    }, 'No se pudo liberar el cupo');
  }

  // «Copiar lista para el Excel» del aviso de por apartar: una fila por cupo,
  // fecha, hora y sustanciador separados por tabulador.
  const porApartarDe = function () { return ((datos && datos.cupos) || []).filter(function (c) { return c.estado === 'POR_APARTAR'; }); };
  async function copiarApartar() {
    const tsv = porApartarDe()
      .map(function (c) { return c.fecha + '\t' + horaBonitaAudiencias(c.hora) + '\t' + titleCaseNombre(c.sustanciador); })
      .join('\n');
    const ok = await _auCopiarConRespaldo(tsv, 'Cupos por apartar');
    if (ok) {
      setCopiadoApartar(true);
      setTimeout(function () { setCopiadoApartar(false); }, 2500);
    }
  }

  async function confirmarApartar() {
    if (ocupado) return;
    const ids = porApartarDe().map(function (c) { return c.idCupo; });
    const ok = await appConfirm('¿Ya apartaste los ' + ids.length + ' cupos en el Excel del despacho?',
      { titulo: 'Apartar cupos', btnOk: 'Sí, ya los aparté', btnCancel: 'Cancelar' });
    if (!ok) return;
    await escribir(async function () {
      const r = await confirmarCuposAudiencias(ids);
      const nc = (r.noConfirmados || []).length;
      if (nc) await appAlert('El servidor no confirmó ' + nc + ' cupo' + (nc === 1 ? '' : 's') +
        ' (ya no estaban por apartar).', { tono: 'error' });
    }, 'No se pudieron confirmar los cupos');
  }

  async function quitarNovedad(n) {
    if (ocupado) return;
    const ok = await appConfirm('¿Quitar «' + (n.motivo || 'esta novedad') + '» (' + n.desde +
      (n.hasta !== n.desde ? ' – ' + n.hasta : '') + ')? Sus cupos vuelven a estar disponibles.',
      { titulo: 'Quitar novedad', btnOk: 'Quitar', btnCancel: 'Cancelar' });
    if (!ok) return;
    await escribir(function () { return desactivarNovedadAudiencias(n.id); }, 'No se pudo quitar la novedad');
  }

  async function guardarNovedad(payload) {
    let afectadas = null;
    const ok = await escribir(async function () {
      const r = await guardarNovedadAudiencias(payload);
      afectadas = r.afectadas || [];
    }, 'No se pudo guardar la novedad');
    return ok ? afectadas : null;
  }

  // La visita de la cita: por ID_VISITA y, si no, por radicado o N° de orden
  // (visitaDeCitaAudiencias, utils.js).
  function _casoTxtAU(c) {
    return c.radicado ? 'del radicado ' + c.radicado : (c.ordenPolicia ? 'de la orden ' + c.ordenPolicia : 'de esta cita');
  }

  // «Decretar inspección al lugar» (hoja de la cita): marca el caso para la
  // bandeja «Por programar» de la Agenda.
  // También la usa el botón de la fila (`fila`: la visita ya conocida, citas
  // viejas de la Agenda). Al salir bien, la fila y la hoja dicen «decretada».
  async function decretarInspeccionDe(c, fila) {
    // También en noCompetencia: los radicados viejos (más de 3 años) viven
    // ahí y sus citas sí existen — justo los que esta función rescata (P2-3).
    const bd = await leerVisitas();
    const f = fila || visitaDeCitaAudiencias(((bd && bd.datos) || []).concat((bd && bd.noCompetencia) || []), c);
    if (!f) throw new Error('No se encontró la visita ' + _casoTxtAU(c) + '.');
    const r = await decretarInspeccionAudiencias(f);
    if (r && r.ok === false) throw new Error(r.error || 'No se pudo decretar.');
    setRecien(function (prev) {
      const o = Object.assign({}, prev);
      const k = claveCasoInspeccion(f);
      if (k) o[k] = true;
      if (c && c.idCupo) o[c.idCupo] = true;
      return o;
    });
    leerVisitas().then(function (x) { setFilas((x && x.datos) || []); }).catch(function () {});
  }

  // «Decretar inspección» abre la hoja que la programa en el mismo paso.
  async function abrirDecreto(c, fila) {
    const bd = await leerVisitas();
    const todas = ((bd && bd.datos) || []).concat((bd && bd.noCompetencia) || []);
    const f = fila || visitaDeCitaAudiencias(todas, c);
    if (!f) throw new Error('No se encontró la visita ' + _casoTxtAU(c || casoDeVisitaAudiencias(fila)) + '.');
    setHoja({ t: 'decretar', cita: c, fila: f, visitas: todas });
  }
  function decretoListo(h, info) {
    setRecien(function (prev) {
      const o = Object.assign({}, prev);
      const k = claveCasoInspeccion(h.fila);
      if (k) o[k] = info;
      if (h.cita && h.cita.idCupo) o[h.cita.idCupo] = info;
      return o;
    });
    invalidarCache('visitas');
    leerVisitas({ forzar: true }).then(function (x) { setFilas((x && x.datos) || []); }).catch(function () {});
  }
  // Lo que se sabe de la inspección del caso: programada (con su día y hora)
  // o solo decretada. Lo recién hecho en esta pantalla manda mientras se relee.
  function inspeccionDe(rad, k) {
    const rec = (rad && recien[rad]) || (k && recien[k]);
    if (rec && typeof rec === 'object') return { programada: rec };
    if (rad && programadas[rad]) return { programada: programadas[rad] };
    if ((rad && decretadas[rad]) || rec) return { decretada: true };
    return null;
  }

  // El botón de la fila de la cita: solo admin y supervisor, solo si la cita
  // tiene visita y solo de hoy hacia atrás (se decreta en la audiencia).
  // `r`: cupo (Lista) o renglón de la Agenda ({ fuente, cupo | fila, caso }).
  // En la hoja se decreta desde la cita y en la lista, desde la fila.
  function decretoDe(r, fechaTxt) {
    if (!canInspect) return null;
    const cita = r.fuente === 'visita' ? null : (r.fuente === 'bloque' ? r.cupo : r);
    const fila = r.fuente === 'visita' ? r.fila : null;
    if (cita && cita.sinVisita) return null;
    if (!cita && !fila) return null;
    const d = parsearFecha(fechaTxt || (cita && cita.fecha)), h = parsearFecha(hoyTxt);
    if (!d || !h || d > h) return null;
    // Por caso (claveCasoInspeccion): una cita pedida por N° de orden no trae
    // radicado y antes nunca decía «decretada» tras releer la BD.
    const rad = fila ? claveCasoInspeccion(fila) : claveCasoInspeccionCita(filas, cita);
    const k = cita ? cita.idCupo : 'fila-' + fila._idx;
    const ins = inspeccionDe(rad, k);
    if (ins && ins.programada) return <span className="au-dec-ok">{_auInspTxt(ins.programada)}</span>;
    async function decretar(e) {
      e.stopPropagation();
      setDecretando(k);
      try { await abrirDecreto(cita, fila); } catch (err) {
        await appAlert('No se pudo abrir: ' + (err.message || err), { tono: 'error' });
      }
      setDecretando('');
    }
    return (
      <button type="button" className="btn-neutro btn-chico au-dec-btn" disabled={!!decretando} onClick={decretar}>
        {decretando === k ? 'Abriendo…' : ins && ins.decretada ? 'Programar inspección' : 'Decretar inspección'}
      </button>
    );
  }

  async function abrirVisita(c) {
    try {
      const filasBD = (await leerVisitas()).datos || [];
      const f = visitaDeCitaAudiencias(filasBD, c);
      if (f && window.abrirVisitaDetail) window.abrirVisitaDetail(f);
      else await appAlert('No se encontró la visita ' + _casoTxtAU(c) +
        '. Puede haberse cerrado como NO COMPETENCIA.');
    } catch (e) {
      await appAlert('No se pudo abrir la visita: ' + (e.message || e), { tono: 'error' });
    }
  }

  // Una citación al portapapeles y queda marcada como copiada. La marca es
  // optimista: al instante en el estado local (sin pasar por escribir(), que
  // bloquea la pantalla con «ocupado» y recarga la agenda) y el servidor la
  // guarda por detrás con marcarPegadasExcel (hoja EXCEL_PEGADAS, con quién y
  // cuándo). Si el portapapeles abre la ventana de respaldo, ya se avisó allí;
  // si falla la marca, se quita la local y se avisa — el texto ya está copiado.
  async function copiarFilaExcel(r) {
    const ok = await _auCopiarConRespaldo(r.filaTSV, 'Copiar fila');
    if (!ok) return;
    // Copiar otra vez una ya copiada solo copia. Si su fila cambió después de
    // copiarla («Copiar corregida»), o la marca es vieja y no guardó la fila,
    // se vuelve a marcar con la fila de hoy (backend @174).
    const previa = copiadasLocal[r.idCupo] || ((excel && excel.pegadas) || {})[r.idCupo];
    const corregida = !!filaCopiadaAntes(r, previa);
    setAvisoCopia(corregida ? 'Citación corregida copiada' : 'Citación copiada');
    if (previa && previa.fila && !corregida) return;
    const ahora = new Date();
    const en = formatearFecha(ahora) + ' ' +
      String(ahora.getHours()).padStart(2, '0') + ':' + String(ahora.getMinutes()).padStart(2, '0');
    const antesLocal = copiadasLocal[r.idCupo];
    setCopiadasLocal(function (p) {
      const n = Object.assign({}, p);
      n[r.idCupo] = { en: en, por: usuario.usuario, fila: r.filaTSV };
      return n;
    });
    const filasTSV = {}; filasTSV[r.idCupo] = r.filaTSV;
    marcarPegadasExcelAudiencias([r.idCupo], true, filasTSV).catch(async function (e) {
      setCopiadasLocal(function (p) {
        if (!p[r.idCupo]) return p;
        const n = Object.assign({}, p);
        if (antesLocal) n[r.idCupo] = antesLocal; else delete n[r.idCupo];
        return n;
      });
      await appAlert('Se copió, pero no se pudo guardar que ya está copiada: ' +
        (e && e.message ? e.message : e), { tono: 'error' });
    });
  }

  // Las que ya están en el Excel y la app no lo sabía (2026-12-02, decisión del
  // usuario): quedan como copiadas sin copiar nada. Misma marca que «Copiar»
  // (con la fila, para avisar si cambian después); optimista, y si el servidor
  // falla se quitan y se avisa.
  async function marcarCopiadasExcel(rs) {
    if (!rs || !rs.length) return;
    const ok = await appConfirm((rs.length === 1 ? 'La citación queda' : 'Las ' + rs.length + ' citaciones quedan') +
      ' como copiadas, sin copiar nada. Hazlo solo si ya están en el Excel del despacho.',
      { titulo: 'Marcar como copiadas', btnOk: 'Marcar ' + (rs.length === 1 ? 'la citación' : 'las ' + rs.length), btnCancel: 'Volver' });
    if (!ok) return;
    const ahora = new Date();
    const en = formatearFecha(ahora) + ' ' +
      String(ahora.getHours()).padStart(2, '0') + ':' + String(ahora.getMinutes()).padStart(2, '0');
    const filasTSV = {};
    rs.forEach(function (r) { filasTSV[r.idCupo] = r.filaTSV; });
    const ids = Object.keys(filasTSV);
    setCopiadasLocal(function (p) {
      const n = Object.assign({}, p);
      ids.forEach(function (id) { n[id] = { en: en, por: usuario.usuario, fila: filasTSV[id] }; });
      return n;
    });
    setAvisoCopia(ids.length + ' citaciones marcadas como copiadas');
    try { await marcarPegadasExcelAudiencias(ids, true, filasTSV); } catch (e) {
      setCopiadasLocal(function (p) {
        const n = Object.assign({}, p);
        ids.forEach(function (id) { delete n[id]; });
        return n;
      });
      await appAlert('No se pudo guardar que ya están copiadas: ' + (e && e.message ? e.message : e), { tono: 'error' });
    }
  }

  function clicableCita(c) {
    if (overview || canManageSlots) return true;
    return normNombreAudiencias(c.reservadoPor) === yo;
  }
  const abrirCita = function (c) { setHoja({ t: 'cita', cita: c }); };

  // Desde los 3 s se dice qué se espera (escalonEspera, utils.js).
  const escalon = useEscalera(cargando);

  // ═ early returns: todos los hooks ya corrieron ═
  const titulo = esInsp && modo !== 'hoja' ? 'Citaciones' : 'Audiencias';
  // Mientras carga, la cabecera ya está: antes la pantalla perdía hasta el
  // título (propuesta de esperas, 2026-11-04).
  if (cargando) {
    return (
      <div className="au-pantalla" aria-busy="true">
        <header className="au-cab"><h1>{titulo}</h1></header>
        {modo === 'hoja' && <HojasFilaPR hoja="audiencias" onHoja={onHoja || function () {}} modo={_prLeerModo('audiencias')} setModo={function () {}} />}
        <AvisoEspera escalon={escalon} que={esInsp ? 'las citaciones' : 'la agenda de audiencias'} />
        <Esqueleto tipo="renglon" n={6} />
      </div>
    );
  }
  if (error) {
    return (
      <div className="au-pantalla">
        <header className="au-cab"><h1>{titulo}</h1></header>
        {modo === 'hoja' && <HojasFilaPR hoja="audiencias" onHoja={onHoja || function () {}} modo={_prLeerModo('audiencias')} setModo={function () {}} />}
        <ErrorCarga titulo={esInsp ? 'No se pudieron cargar las citaciones.' : 'No se pudo cargar la agenda de audiencias.'}
          detalle={error} onReintentar={function () { cargar(); }} />
      </div>
    );
  }
  if (!datos) return null;

  if (!datos.cupos.length) {
    return (
      <div className="au-pantalla">
        <header className="au-cab"><h1>{titulo}</h1></header>
        {modo === 'hoja' && <HojasFilaPR hoja="audiencias" onHoja={onHoja || function () {}} modo={_prLeerModo('audiencias')} setModo={function () {}} />}
        <div className="au-vacio">
          <b>Sin cupos cargados</b>
          La hoja AUDIENCIAS está vacía: falta pegar la lista CUPOS_CU del Excel del despacho.
          <button type="button" className="btn-accion" onClick={function () { cargar(); }}>Reintentar</button>
        </div>
      </div>
    );
  }

  // Novedades vigentes de la hoja «Días sin audiencias»: el supervisor ve solo
  // las suyas.
  const hoyD = parsearFecha(hoyTxt);
  const novedadesVigentes = novedades.filter(function (n) {
    if (n.activa === false) return false;
    const h = parsearFecha(n.hasta);
    if (h && hoyD && h < hoyD) return false;   // vencida: ya no bloquea nada
    return !esSup || normNombreAudiencias(n.sustanciador) === yo;
  }).sort(function (a, b) { return (parsearFecha(a.desde) || 0) - (parsearFecha(b.desde) || 0); });

  const nPorApartar = datos.cupos.filter(function (c) { return c.estado === 'POR_APARTAR'; }).length;
  // «Hoy ante ti»: la supervisora que también es sustanciadora. Sus citas de hoy
  // ya llevan «Decretar» allí; en el Calendario no se repite.
  const verHoyAnteTi = esSup && !buscando && sustanciadores.some(function (x) { return x.norm === yo; });
  const decretoCalendario = function (r, fechaTxt) {
    const sus = r.sustanciador || (r.cupo && r.cupo.sustanciador) || '';
    if (verHoyAnteTi && fechaTxt === hoyTxt && normNombreAudiencias(sus) === yo) return null;
    return decretoDe(r, fechaTxt);
  };
  const propsPedidas = { cupos: datos.cupos, pendientes: pendientes, hoyTxt: hoyTxt, usuario: usuario, yo: yo,
    clicableCita: clicableCita, onAbrirCita: abrirCita };

  // Vistas en control segmentado y filtros en chips: antes eran el mismo chip
  // y en el celular se mezclaban al saltar de renglón.
  // v3: «Calendario» (semana y día) para admin y supervisor; el inspector
  // sigue con la lista de sus próximas citas.
  const vistas = [['agenda', esInsp ? 'Próximas' : 'Calendario']].concat(esInsp ? [] : [['cupos', 'Cupos']]).concat([['lista', 'Lista']]);
  // «Inspecciones al lugar» no aplica a Cupos: allí no se ofrece.
  const filtros = esInsp
    ? [['mias', 'Mis citas', misCitas, function () { setMisCitas(true); }],
       ['todas', 'Todas', !misCitas, function () { setMisCitas(false); }]]
    : [['todos', 'Todos', !filtroSus, function () { setFiltroSus(''); }]].concat(sustanciadores.map(function (s) {
        return [s.norm, titleCaseNombre(s.nombre.split(' ')[0]), filtroSus === s.norm, function () { setFiltroSus(s.norm); }];
      })).concat(vista === 'cupos' ? [] : [['INSP', 'Inspecciones al lugar', soloInsp, function () { setFiltroSus('INSP'); }]]);
  function irVista(v) {
    if (v === 'cupos' && soloInsp) setFiltroSus('');
    setVista(v);
  }

  // Línea de resultado de la búsqueda. En la Agenda (de hoy en adelante) dice
  // cuántas pasadas coinciden y lleva a la Lista, donde salen abiertas.
  const resultado = buscando && vista !== 'cupos' && (function () {
    const prox = vista === 'agenda'
      ? agendaDias.reduce(function (a, g) { return a.concat(g.citas); }, [])
      : lista.proximas.map(function (c) { return c._insp ? { fuente: 'inspeccion' } : {}; });
    const nP = lista.pasadas.length;
    const txt = prox.length ? _auCuentaDia(prox) + ' de hoy en adelante' : 'Nada de hoy en adelante';
    return (
      <p className="au-resultado" role="status" aria-live="polite">
        <span>{txt}{nP ? ' · ' + nP + (vista === 'agenda' ? (nP === 1 ? ' ya pasó' : ' ya pasaron') : (nP === 1 ? ' pasada' : ' pasadas')) : ''}</span>
        {vista === 'agenda' && nP > 0 && (
          <button type="button" className="au-cl-texto" onClick={function () { irVista('lista'); }}>Ver en la Lista</button>
        )}
      </p>
    );
  })();

  const hojasModales = (
    <React.Fragment>
      {canManageDays && hoja && hoja.t === 'novedades' && (
        <NovedadesHoja mias={novedadesVigentes} esAdmin={managesTeamDays} usuario={usuario} sustanciadores={sustanciadores}
          ocupado={ocupado} onCerrar={function () { setHoja(null); }}
          onQuitar={quitarNovedad} onGuardar={guardarNovedad}
          onReprogramada={function () { cargar({ fresca: true }); }} />
      )}
      {canBook && hoja && hoja.t === 'pedir' && (
        <PedirCitaHoja usuario={usuario} agenda={datos.cupos} cuposIniciales={cuposPedir} casoInicial={hoja.caso || null}
          nuevaAudiencia={!!hoja.nueva}
          onCerrar={function () { setHoja(null); }}
          onReservada={function () { cargar({ fresca: true }); precargarCupos(); }} />
      )}
      {hoja && hoja.t === 'cita' && (
        <CitaHoja cita={hoja.cita} hoyTxt={hoyTxt} canManageSlots={canManageSlots} ocupado={ocupado}
          fila={visitaDeCitaAudiencias(conExpedienteDelCaso(filas || []), hoja.cita)}
          comoPanel={modo === 'hoja' && window.innerWidth >= 1200}
          onCerrar={function () { setHoja(null); }}
          onVerVisita={function () { const c = hoja.cita; setHoja(null); abrirVisita(c); }}
          onLiberar={function () { liberarCupoDe(hoja.cita); }}
          onDecretar={canInspect ? function (c) { return abrirDecreto(c); } : null}
          inspeccion={inspeccionDe(claveCasoInspeccionCita(filas, hoja.cita), hoja.cita.idCupo)}
          onReprogramada={function () { setHoja(null); cargar({ fresca: true }); }}
          onNuevaAudiencia={canBook && modo === 'hoja' ? function (c) {
            const f = visitaDeCitaAudiencias(filas || [], c);
            setHoja({ t: 'pedir', nueva: true, caso: f ? casoDeVisitaAudiencias(f) : { radicado: c.radicado || '', ordenPolicia: c.ordenPolicia || '' } });
          } : null} />
      )}
      {canInspect && hoja && hoja.t === 'decretar' && (
        <DecretarHoja cita={hoja.cita} fila={hoja.fila} visitas={hoja.visitas} usuario={usuario}
          onCerrar={function () { setHoja(null); }}
          onListo={function (info) { decretoListo(hoja, info); }}
          onSoloDecretar={async function () { await decretarInspeccionDe(hoja.cita, hoja.fila); setHoja(null); }} />
      )}
    </React.Fragment>
  );

  // Programación (propuesta D): la hoja con los mismos datos y acciones.
  if (modo === 'hoja') {
    return (
      <React.Fragment>
        <HojaAudiencias usuario={usuario} canManageSlots={canManageSlots} esSup={esSup} yo={yo} datos={datos} filas={filas}
          hoyTxt={hoyTxt} sustanciadores={sustanciadores} completadas={completadas}
          pegadas={(excel && excel.pegadas) || {}} copiadasLocal={copiadasLocal} pendientes={pendientes}
          ocupado={ocupado} sinConexion={sinConexion} clicableCita={clicableCita} onAbrirCita={abrirCita}
          decreto={decretoDe}
          onCopiarFila={copiarFilaExcel} onMarcarCopiadas={canManageSlots ? marcarCopiadasExcel : null}
          copiadoApartar={copiadoApartar} onCopiarApartar={copiarApartar}
          onConfirmarApartar={confirmarApartar} onNovedades={canManageDays ? function () { setHoja({ t: 'novedades' }); } : null}
          onPedirCita={canBook ? function (caso) { setHoja({ t: 'pedir', caso: caso || null }); } : null}
          onNavegar={onNavegar || function () {}} onHoja={onHoja}
          cuposEl={(canManageSlots || overview) ? (
            <VistaCupos datos={datos} novedades={novedades} canManageSlots={canManageSlots} hoyTxt={hoyTxt}
              filtroSus="" sustanciadores={sustanciadores} ocupado={ocupado}
              escribir={escribir} onCambio={function () { cargar({ fresca: true }); }} onAbrirCita={abrirCita}
              copiadoApartar={copiadoApartar} onCopiarApartar={copiarApartar} onConfirmarApartar={confirmarApartar}
              onAbrirNovedades={managesTeamDays ? function () { setHoja({ t: 'novedades' }); } : null} />
          ) : null} />
        <span className="sr-only" role="status" aria-live="polite">{avisoCopia}</span>
        {hojasModales}
      </React.Fragment>
    );
  }

  return (
    <div className="au-pantalla">
      <header className="au-cab">
        <h1>{titulo}</h1>
        {canBook && !esSup && (
          <button type="button" className="btn-principal au-btn-pedir" onClick={function () { setHoja({ t: 'pedir' }); }}>
            Pedir cita
          </button>
        )}
        {esSup && (
          <button type="button" className="btn-neutro btn-chico au-btn-nov" aria-haspopup="dialog"
            onClick={function () { setHoja({ t: 'novedades' }); }}>
            <Icon.Admin size={14} aria-hidden="true" />
            <span>Días sin audiencias{datos.novedadesActivas ? ' · ' + datos.novedadesActivas : ''}</span>
          </button>
        )}
      </header>

      {sinConexion && <p className="au-aviso-linea">Sin conexión</p>}

      {/* Pedidas hoy, un renglón plegable. El admin en escritorio (≥1200) la
          tiene en el riel y este renglón se oculta por CSS. */}
      <div className={'au-ped-arriba' + (canManageSlots ? ' admin' : '')}><PedidasHoyLinea {...propsPedidas} /></div>

      <div className={canManageSlots ? 'au-grid' + (vista === 'agenda' ? ' v-agenda' : '') : ''}>
        <div className="au-principal">
          <div className="au-topbar">
            <div className="ag-seg au-seg" role="group" aria-label="Vista">
              {vistas.map(function (v) {
                return <button type="button" key={v[0]} aria-pressed={vista === v[0] ? 'true' : 'false'}
                  onClick={function () { irVista(v[0]); }}>{v[1]}</button>;
              })}
            </div>
            <span className="sp"></span>
            <div className="au-filtro" role="group" aria-label={esInsp ? 'Qué citas' : 'Sustanciador'}>
              {filtros.map(function (f) {
                return <React.Fragment key={f[0]}>{f[0] === 'INSP' && <span className="au-chip-sep" aria-hidden="true"></span>}
                  <ChipAU on={f[2]} onClick={f[3]}>{f[1]}</ChipAU></React.Fragment>;
              })}
            </div>
          </div>

          {/* Un solo buscador para Agenda y Lista (2026-11-11): lo escrito se
              conserva al cambiar de vista. */}
          {vista !== 'cupos' && (
            <div className="au-lis-tools">
              <input className="au-lis-buscar" type="search" value={q}
                placeholder="Nombre, documento, radicado, expediente…"
                title="Busca por citado, documento, radicado, N° de orden, expediente, dirección, sustanciador o inspector"
                aria-label="Buscar audiencia por citado, documento, radicado, orden, expediente, sustanciador o inspector"
                onChange={function (e) { setQ(e.target.value); }} />
              {vista === 'agenda' && !esInsp && !buscando && (
                <label className="au-ver-libres">
                  <input type="checkbox" checked={verLibres} onChange={function (e) { setVerLibres(e.target.checked); }} />
                  Ver cupos libres
                </label>
              )}
            </div>
          )}
          {resultado}

          {vista === 'agenda' && verHoyAnteTi && (
            <HoyAnteTi filas={filas} cupos={datos.cupos} hoyTxt={hoyTxt} yo={yo}
              clicableCita={clicableCita} onAbrirCita={abrirCita} decreto={decretoDe} />
          )}
          {vista === 'agenda' && (esInsp || buscando) && (
            <VistaAgenda dias={agendaDias} hoyTxt={hoyTxt} filtroSus={susFiltro} sinInspector={soloMias} buscando={buscando}
              clicableCita={clicableCita} onAbrirCita={abrirCita} decreto={canInspect ? decretoDe : null} />
          )}
          {vista === 'agenda' && !esInsp && !buscando && (
            <VistaCalendario filas={filas} cupos={datos.cupos} hoyTxt={hoyTxt} opts={optsCalendario} filtroSus={susFiltro}
              verLibres={verLibres && !soloInsp} sinInspector={soloMias} semana={semana} onSemana={setSemana}
              clicableCita={clicableCita} onAbrirCita={abrirCita} decreto={canInspect ? decretoCalendario : null} />
          )}
          {vista === 'cupos' && (
            <VistaCupos datos={datos} novedades={novedades} canManageSlots={canManageSlots} hoyTxt={hoyTxt}
              filtroSus={susFiltro} sustanciadores={sustanciadores} ocupado={ocupado}
              escribir={escribir} onCambio={function () { cargar({ fresca: true }); }} onAbrirCita={abrirCita}
              copiadoApartar={copiadoApartar} onCopiarApartar={copiarApartar} onConfirmarApartar={confirmarApartar}
              onAbrirNovedades={managesTeamDays ? function () { setHoja({ t: 'novedades' }); } : null} />
          )}
          {vista === 'lista' && (
            <VistaLista proximas={lista.proximas} pasadas={lista.pasadas} buscando={buscando}
              pasadasAbiertas={buscando || verPasadas} onVerPasadas={function () { setVerPasadas(!verPasadas); }}
              canManageSlots={canManageSlots} clicableCita={clicableCita} onAbrirCita={abrirCita}
              decreto={canInspect ? function (c) { return decretoDe(c); } : null} />
          )}
        </div>

        {/* Escritorio (≥1200): columna lateral fija, con «Pedidas hoy» primero
            y chica. Más angosto: arriba de la Agenda, solo las completadas (las
            pedidas van en el renglón plegable) y fuera de Cupos y Lista. */}
        {canManageSlots && (
          <aside className="au-riel">
            <div className="au-riel-pedidas"><PedidasHoyCaja {...propsPedidas} /></div>
            {/* Por hacer en el Excel (v3): apartar cupos y el aviso de que se
                acaban, juntos. Antes eran un aviso en Cupos y otro bajo el título. */}
            {(nPorApartar > 0 || quedanCupos) && (
              <section className="au-caja au-porhacer" aria-labelledby="au-t-ph">
                <h2 id="au-t-ph">Por hacer en el Excel</h2>
                {nPorApartar > 0 && (
                  <div className="au-ph-item">
                    <p><b>Apartar {nPorApartar} {_auPluralCupo(nPorApartar)} nuevos</b> Hasta confirmarlos, nadie puede pedirlos.</p>
                    <span className="au-ph-acc">
                      <button type="button" className="btn-neutro btn-chico" disabled={ocupado} onClick={copiarApartar}>
                        {copiadoApartar ? '✓ Copiado' : 'Copiar lista'}
                      </button>
                      <button type="button" className="btn-neutro btn-chico" disabled={ocupado} onClick={confirmarApartar}>Ya los aparté</button>
                    </span>
                  </div>
                )}
                {quedanCupos && (
                  <div className="au-ph-item aviso">
                    <p><b>Hay cupos solo hasta el {datos.ultimaFechaConCupo}</b> Hay que apartar más en el Excel.</p>
                    {vista !== 'cupos' && (
                      <span className="au-ph-acc">
                        <button type="button" className="btn-neutro btn-chico" onClick={function () { irVista('cupos'); }}>Ir a Cupos</button>
                      </span>
                    )}
                  </div>
                )}
              </section>
            )}
            <CompletadasCaja lista={completadas} pegadas={(excel && excel.pegadas) || {}}
              copiadasLocal={copiadasLocal} aviso={avisoCopia} onCopiar={copiarFilaExcel} />
          </aside>
        )}
      </div>

      {hojasModales}
    </div>
  );
}
