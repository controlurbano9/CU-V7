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
//   AudienciasScreen comparte carga y hojas entre despacho y Citaciones.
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
// `origen` (2026-12-21, «Programar nueva audiencia»): la cita de la que viene. La hoja pide primero qué
// pasó con ella (con expediente, el resultado de Procesos) y, si aún no llega, si se libera su cupo.
function PedirCitaHoja({ usuario, agenda, cuposIniciales, casoInicial, onCerrar, onReservada, originSlotId, origen }) {
  const [filas, setFilas] = useStateAU([]);
  const hoyTxtO = formatearFecha(_auHoy());
  const R = useResultadoCitaAU(origen || {}, hoyTxtO, !!origen && puede('procesosVer', usuario));
  const [quePaso, setQuePaso] = useStateAU('');     // sin expediente o cita que aún no llega
  const [motivoO, setMotivoO] = useStateAU('');
  const [liberar, setLiberar] = useStateAU('');     // 'si' | 'no'
  const [caso, setCaso] = useStateAU(casoInicial || null);
  // Con el caso de la visita, la casilla lo muestra (si no está en la agenda de
  // hoy, no habría otra señal de cuál quedó elegido).
  const [texto, setTexto] = useStateAU(casoInicial ? (casoInicial.radicado || casoInicial.ordenPolicia || '') : '');
  const [cupos, setCupos] = useStateAU(originSlotId ? null : cuposIniciales || null);
  // Todos los cupos libres que mandó el servidor y el día elegido en «Otro día»
  // (2026-12-17, decisión del usuario: la app sugiere, pero siempre se puede
  // elegir otro día que tenga cupo). Sin señal no hay «Otro día»: solo apartados.
  const [todos, setTodos] = useStateAU(null);
  const [otroDia, setOtroDia] = useStateAU('');
  const [sinSenal, setSinSenal] = useStateAU(!navigator.onLine);
  const [elegido, setElegido] = useStateAU(null);
  const [enviando, setEnviando] = useStateAU(false);
  const [error, setError] = useStateAU('');
  // El servidor respondió con error al leer los cupos (no es «sin señal»,
  // auditoría de diseño, F30): se dice con «Reintentar».
  const [errorCupos, setErrorCupos] = useStateAU('');
  const [hecha, setHecha] = useStateAU(null);    // {cupo, caso, encolado, orden, aviso}
  // La orden de policía en el mismo paso (2026-12-22, decisión del usuario): solo si se suspende la obra;
  // de oficio, siempre. La ve quien diligencia visitas.
  const puedeOrden = !origen && !originSlotId && !!screenAccess(usuario)['nueva-visita'];
  const [suspende, setSuspende] = useStateAU(false);
  const [sinCita, setSinCita] = useStateAU(false);
  const [citaSrv, setCitaSrv] = useStateAU(null);     // la cita que el servidor dijo que ya tenía el caso
  const [ordenesSV, setOrdenesSV] = useStateAU([]);   // de oficio, pedidas y sin visita guardada
  const pedidoRef = React.useRef(null);               // {clave, id}: el mismo id si no llegó la respuesta

  async function cargarCupos(enSilencio, preserveError) {
    if (!enSilencio) setCupos(null);
    if (!preserveError) setError('');
    setErrorCupos('');
    if (originSlotId && !navigator.onLine) {
      setErrorCupos('Necesitas conexión para verificar el resultado en Procesos.');
      return;
    }
    if (!navigator.onLine) { setSinSenal(true); setCupos(cuposApartadosGuardados()); return; }
    try {
      const r = await listarCuposAudiencias(originSlotId ? casoInicial : null, originSlotId);
      setSinSenal(false);
      setTodos(r.cupos || []);
      setCupos(opcionesPedirCita(r.cupos || [], 5));
    } catch (e) {
      // Sin red de verdad: sus cupos apartados, como siempre. Si el servidor
      // respondió con error, es un fallo del servicio: no se pasa a «sin
      // señal» (F30). En el refresco por detrás (enSilencio) los cupos ya
      // puestos siguen a la vista y no se pinta el error.
      if (originSlotId) {
        setError('');
        setErrorCupos(esErrorSinRed(e) ? 'Necesitas conexión para verificar el resultado en Procesos.' : e.message);
        return;
      }
      if (esErrorSinRed(e)) { setSinSenal(true); setCupos(cuposApartadosGuardados()); return; }
      setSinSenal(false);
      if (!enSilencio) setErrorCupos(e.message || 'No se pudieron leer los cupos libres.');
    }
  }
  useEffectAU(function () {
    // Con los cupos ya precargados se abre al instante y se refresca por detrás.
    cargarCupos(!originSlotId && !!cuposIniciales);
    leerVisitas().then(function (r) { setFilas((r && r.datos) || []); }).catch(function () {});
    if (puedeOrden && !casoInicial) {
      ordenesSinVisita().then(function (l) { setOrdenesSV(l.filter(function (o) { return o.oficio; })); }).catch(function () {});
    }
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
  // «Otro día»: los cupos de la fecha elegida y el día con cupo más cercano.
  const otro = useMemoAU(function () {
    return otroDia && todos ? cuposOtroDiaPedirCita(todos, otroDia) : null;
  }, [todos, otroDia]);
  const hayOtrosDias = !sinSenal && !!todos && todos.length > (cupos || []).length;
  // Los cupos por día: el día una vez, cada cupo con su hora y sustanciador.
  // Con un día elegido en «Otro día», solo los de ese día.
  const cuposPorDia = useMemoAU(function () {
    const g = [];
    ((otro ? otro.cupos : cupos) || []).forEach(function (c) {
      const u = g[g.length - 1];
      if (u && u.fecha === c.fecha) u.cupos.push(c); else g.push({ fecha: c.fecha, cupos: [c] });
    });
    return g;
  }, [cupos, otro]);
  // DD/MM/AAAA → AAAA-MM-DD para la casilla de fecha.
  const isoAU = function (f) { const p = String(f || '').split('/'); return p.length === 3 ? p[2] + '-' + p[1] + '-' + p[0] : ''; };
  function elegirOtroDia(v) {
    setOtroDia(v);
    if (elegido && v && formatearFecha(elegido.fecha) !== (function (p) { return p[2] + '/' + p[1] + '/' + p[0]; })(v.split('-'))) setElegido(null);
  }
  const yaTiene = casoFinal ? citaVigenteDelCaso(agenda, casoFinal, hoyTxt, originSlotId)
    || (citaSrv && mismoCasoAudiencias(citaSrv, casoFinal) ? citaSrv : null) : null;
  const oficio = !!(caso && caso.oficio);
  const ordenCaso = casoFinal && !oficio ? (normOrdenAudiencias(casoFinal.ordenPolicia) ? casoFinal.ordenPolicia : ordenDelCaso(filas, casoFinal)) : '';
  // La casilla solo sale con un radicado completo: es a quien se le puede dar número.
  const preguntaOrden = puedeOrden && !!casoFinal && !oficio && !ordenCaso && formaRadicadoValida(casoFinal.radicado);
  const plan = planOrdenCita({ puedeOrden: puedeOrden, oficio: oficio, suspende: preguntaOrden && suspende && !sinSenal, ordenCaso: ordenCaso,
    sinCita: sinCita, yaTiene: !!yaTiene, sinSenal: sinSenal, caso: !!casoFinal, cupo: !!elegido });
  const noEnBase = !caso && texto.trim().length >= 5 && !sugerencias.length;

  // La cita de origen: qué pasó (obligatorio) y, si aún no llega, si se libera su cupo.
  const fO = origen ? parsearFecha(origen.fecha) : null;
  const origenNoLlega = !!(origen && fO && fO >= new Date(hoyD.getFullYear(), hoyD.getMonth(), hoyD.getDate()));
  const conProc = !!origen && (R.estado === 'pendiente' || R.estado === 'anotado');
  const opsOrigen = origenNoLlega ? ['Reprogramada', 'Cancelada'] : AU_RESULTADOS;
  const faltaOrigen = !origen ? '' :
    R.estado === 'cargando' ? 'Cargando el proceso…' :
    R.estado === 'pendiente' ? (R.val('res') ? '' : 'Elige qué pasó con la audiencia anterior') :
    R.estado === 'anotado' ? '' : (quePaso ? '' : 'Elige qué pasó con la audiencia anterior');
  const faltaLiberar = origenNoLlega && !liberar ? 'Di si se libera el cupo anterior' : '';

  async function reservar() {
    if (plan.falta || enviando || faltaOrigen || faltaLiberar) return;
    setEnviando(true); setError('');
    if (plan.orden) { await pedirConOrden(); setEnviando(false); return; }
    try {
      // Con expediente, el resultado va primero a Procesos (si falla, no se reserva nada).
      if (origen && R.estado === 'pendiente') {
        const e = await R.guardar();
        if (e) { setError(e); setEnviando(false); return; }
      }
      const resO = origen && R.estado === 'pendiente' ? R.val('res') : quePaso;
      const motO = origen && R.estado === 'pendiente' ? R.val('mot') : motivoO;
      const opts = origen ? { liberarOrigen: liberar === 'si', motivo: [resO, motO.trim()].filter(Boolean).join(': ') } : null;
      const r = await reservarCupoAudiencias(casoFinal, elegido, originSlotId, opts);
      setHecha({ cupo: r.cupo || elegido, caso: casoFinal, encolado: !!r.encolado });
      onReservada();
    } catch (e) {
      setError(e.message || 'No se pudo reservar.');
      setElegido(null);
      cargarCupos(false, true);
    }
    setEnviando(false);
  }

  async function pedirConOrden() {
    const clave = oficio ? 'oficio' : claveRadicado(casoFinal.radicado);
    if (!pedidoRef.current || pedidoRef.current.clave !== clave) pedidoRef.current = { clave: clave, id: _nuevoRequestId() };
    const datos = oficio ? { oficio: true } : { radicado: casoFinal.radicado };
    datos.requestId = pedidoRef.current.id;
    if (plan.cita) datos.idCupo = elegido.idCupo;
    try {
      const r = await pedirOrdenYCita(datos);
      pedidoRef.current = null;
      setHecha({ orden: r.numero, aviso: avisoOrdenVisita(r), cupo: r.cupo || null, oficio: oficio,
        caso: Object.assign({}, casoFinal, { radicado: r.radicado, ordenPolicia: r.numero }) });
      if (r.cupo) onReservada();
    } catch (e) {
      const resp = e && e.respuesta;
      if (!e.definitivo) {
        // Sin respuesta: puede que el número ya esté dado. Se repite con el mismo id.
        setError('No llegó la respuesta. Toca otra vez el botón: si el número ya se dio, sale el mismo.');
        return;
      }
      pedidoRef.current = null;
      setError(e.message || 'No se pudo pedir.');
      if (resp && resp.motivo === 'yaCitado' && resp.cupo) { setCitaSrv(resp.cupo); setError(''); }
      if (resp && resp.motivo) { setElegido(null); cargarCupos(false, true); }
    }
  }

  // «Continuar la visita»: app.jsx abre el formulario; ahí la orden y la cita ya salen puestas.
  function continuarVisita(det) {
    onCerrar();
    window.dispatchEvent(new CustomEvent('cu-continuar-orden', { detail: det }));
  }
  const filaContinuar = useMemoAU(function () {
    if (!hecha || !hecha.orden || hecha.oficio || fijo) return null;
    const k = claveRadicado(hecha.caso.radicado);
    return filas.filter(function (f) {
      return claveRadicado(f['RADICADO']) === k && ['iniciar', 'continuar'].indexOf(accionVisita(f, usuario, [], new Date()).accion) >= 0;
    }).sort(function (a, b) { return b._idx - a._idx; })[0] || null;
  }, [hecha, filas]);

  function otra() {
    setHecha(null); setCaso(null); setTexto(''); setElegido(null); setSuspende(false); setSinCita(false);
    cargarCupos();
  }

  const etiquetaCaso = function (c) {
    return c.expediente ? 'Exp. ' + c.expediente : (c.radicado || 'Orden ' + c.ordenPolicia);
  };

  return (
    <HojaAU titulo={origen ? 'Programar nueva audiencia' : puedeOrden ? 'Pedir orden o cita' : 'Pedir cita'} clase="au-pedir" onCerrar={onCerrar}>
      {hecha ? (<>
        <div className={'au-pconf ' + (hecha.encolado ? 'cola' : 'ok')}>
          {hecha.orden && (<>
            <p className="est">✓ N° de orden de policía</p>
            <p className="h ord">{hecha.orden}</p>
            {hecha.aviso && <p className="nota">{hecha.aviso}</p>}
          </>)}
          {hecha.cupo && (<>
            <p className="est">{hecha.encolado ? '⇡ En cola · se confirma al volver la señal' : '✓ Cita confirmada'}</p>
            <p className="f">{_auMayus(_auFechaLarga(hecha.cupo.fecha))}</p>
            <p className="h">{horaBonitaAudiencias(hecha.cupo.hora)}</p>
          </>)}
          {hecha.cupo && hecha.cupo.sustanciador && <p className="s">Ante <b>{titleCaseNombre(hecha.cupo.sustanciador)}</b></p>}
          {/* Lo que se promete depende de hasta cuándo está garantizado el
              cupo apartado (F04, 2026-12-16): sin esa fecha, no se promete. */}
          {hecha.encolado && (hecha.cupo.venceApartado
            ? <p className="nota">Es tu cupo apartado hasta el {_auDiaCorto(hecha.cupo.venceApartado)}: puedes entregarla. Abre la app con señal antes de ese día para que quede confirmada.</p>
            : <p className="nota">Todavía no está confirmada: no entregues la citación hasta tener señal y ver «Cita confirmada».</p>)}
        </div>
        {!hecha.oficio && <FichaCasoAU caso={fijo ? casoVer : hecha.caso} />}
        <div className="au-pbotones">
          {!fijo && <button type="button" className="btn-neutro" onClick={otra}>Pedir otra</button>}
          {!fijo && hecha.orden && (hecha.oficio || filaContinuar) ? (
            <button type="button" className="btn-principal" onClick={function () {
              continuarVisita(hecha.oficio ? { oficio: true, numero: hecha.orden } : { fila: filaContinuar }); }}>Continuar la visita</button>
          ) : <button type="button" className="btn-principal" onClick={onCerrar}>Listo</button>}
        </div>
      </>) : (<>
        {ordenesSV.map(function (o) {
          return (
            <div className="au-orden-sv" key={o.numero}>
              <span><b>Orden {o.numero}</b> sin visita</span>
              <button type="button" className="btn-neutro" onClick={function () { continuarVisita({ oficio: true, numero: o.numero }); }}>Continuar</button>
            </div>
          );
        })}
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
          {puedeOrden && (
            <button type="button" className={'au-pcaso' + (oficio ? ' on' : '')} aria-pressed={oficio ? 'true' : 'false'} disabled={sinSenal}
              onClick={function () { setCaso(oficio ? null : { radicado: '', ordenPolicia: '', oficio: true }); setTexto(''); }}>
              <span className="t">De oficio, caso nuevo<small>{sinSenal ? 'Necesita señal: el caso toma el N° de orden' : 'Siempre lleva N° de orden'}</small></span>
            </button>
          )}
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

        {origen && (
          <div className="au-pgrupo">
            <b className="au-pleg">La audiencia del {_auDiaCorto(origen.fecha)} · {horaBonitaAudiencias(origen.hora)}</b>
            {R.estado === 'cargando' ? <div aria-busy="true"><Esqueleto tipo="renglon" n={2} /></div>
              : R.estado === 'anotado' ? <ResultadoAnotadoAU rec={R.rec} />
              : R.estado === 'pendiente' ? <FormResultadoAU R={R} nombre="au-res-origen" />
              : (<>
                <div className="au-res-ops" role="radiogroup" aria-label="Qué pasó con la audiencia anterior">
                  {opsOrigen.map(function (o) {
                    return <label key={o} className={'au-res-op' + (quePaso === o ? ' on' : '')}>
                      <input type="radio" name="au-quepaso" checked={quePaso === o} onChange={function () { setQuePaso(o); }} />{o}</label>;
                  })}
                </div>
                {(quePaso === 'Reprogramada' || quePaso === 'Cancelada') && (
                  <label className="au-res-campo">Motivo (opcional)
                    <input type="text" value={motivoO} onChange={function (e) { setMotivoO(e.target.value); }} /></label>
                )}
                {!conProc && R.estado === 'sinExpediente' && <p className="au-res-nota">Sin expediente: la cita solo cambia de cupo.</p>}
              </>)}
            {origenNoLlega && (
              <div className="au-res-lib">
                <p>Esa cita aún no llega. ¿Se libera su cupo?</p>
                <div className="au-res-ops" role="radiogroup" aria-label="Liberar el cupo anterior">
                  <label className={'au-res-op' + (liberar === 'si' ? ' on' : '')}><input type="radio" name="au-liberar" checked={liberar === 'si'}
                    onChange={function () { setLiberar('si'); }} />Sí, liberarlo</label>
                  <label className={'au-res-op' + (liberar === 'no' ? ' on' : '')}><input type="radio" name="au-liberar" checked={liberar === 'no'}
                    onChange={function () { setLiberar('no'); }} />No, queda con las dos</label>
                </div>
              </div>
            )}
          </div>
        )}
        {puedeOrden && ordenCaso && <p className="au-res-nota">Este caso ya tiene la orden N° {ordenCaso}.</p>}
        {preguntaOrden && (
          <label className="check-tap au-susp">
            <input type="checkbox" checked={suspende && !sinSenal} disabled={sinSenal} onChange={function (e) { setSuspende(e.target.checked); }} />
            <span>Se suspende la obra: pedir también N° de orden{sinSenal && <small>Necesita señal</small>}</span>
          </label>
        )}
        <div className="au-pgrupo">
          <b className="au-pleg">{puedeOrden ? 'Fecha de audiencia' : 'Cupo'}</b>
          {plan.orden && !yaTiene && (
            <label className="check-tap au-sincita">
              <input type="checkbox" checked={sinCita} onChange={function (e) { setSinCita(e.target.checked); setElegido(null); }} />
              Sin citación: solo la orden
            </label>
          )}
          {!(plan.orden && sinCita) && (<>
          {sinSenal && !originSlotId && <p className="au-aviso-linea">Sin señal · tus cupos apartados</p>}
          {yaTiene ? (
            <p className="au-aviso-linea">Ya tiene cita: {_auDiaCorto(yaTiene.fecha)} · {horaBonitaAudiencias(yaTiene.hora)} · {titleCaseNombre(yaTiene.sustanciador)}</p>
          ) : errorCupos && originSlotId ? (
            <div role="alert" className="au-aviso-linea">
              <p>{errorCupos}</p>
              <button type="button" className="btn-neutro" onClick={() => cargarCupos()}>Volver a comprobar</button>
            </div>
          ) : errorCupos ? (
            <ErrorCarga compacto titulo="No se pudieron leer los cupos libres." detalle={errorCupos}
              onReintentar={function () { cargarCupos(); }} />
          ) : cupos === null ? (
            <div aria-busy="true"><Esqueleto tipo="renglon" n={3} /></div>
          ) : !cupos.length ? (
            <p className="au-vacio-hoy">{sinSenal ? 'Sin señal y sin cupos apartados' : 'Sin cupos libres'}</p>
          ) : otro && !otro.cupos.length ? (
            <p className="au-aviso-linea">Sin cupos libres el {_auDiaCorto(formatearFecha(otroDia.split('-').reverse().join('/')))}.
              {(otro.antes || otro.despues) && ' Con cupo: '}
              {[otro.antes, otro.despues].filter(Boolean).map(function (f) {
                return <button type="button" key={f} className="btn-neutro au-otro-ir"
                  onClick={function () { elegirOtroDia(isoAU(f)); }}>{_auDiaCorto(f)}</button>;
              })}</p>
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
          {hayOtrosDias && !yaTiene && (
            <div className="au-otro-dia">
              <label>Otro día
                <input type="date" value={otroDia}
                  min={isoAU(formatearFecha(todos[0].fecha))}
                  max={isoAU(formatearFecha(todos[todos.length - 1].fecha))}
                  onChange={function (e) { elegirOtroDia(e.target.value); }} />
              </label>
              {otroDia && <button type="button" className="au-otro-volver"
                onClick={function () { elegirOtroDia(''); }}>Ver los sugeridos</button>}
            </div>
          )}
          </>)}
        </div>
        {error && <p className="au-perror">{error}</p>}
        {origen && (faltaOrigen || faltaLiberar) && <p className="au-res-nota">{faltaOrigen || faltaLiberar}</p>}
        <button type="button" className="btn-principal au-preservar"
          disabled={!!plan.falta || enviando || !!faltaOrigen || !!faltaLiberar}
          onClick={reservar}>{origen ? (enviando ? 'Programando…' : 'Programar') : (enviando ? 'Pidiendo…' : plan.boton)}</button>
        {plan.orden && <p className="au-res-nota au-noanula">El número queda a tu nombre y no se anula.</p>}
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
// muestra quién hizo la primera visita) y hora (las ocupadas de ese
// inspector apagadas). Un solo pedido, el de la Agenda (programarInspecciones,
// planDecretarYProgramar). Al terminar, la confirmación con fecha, hora e
// inspector para decirla en la audiencia. Si el caso no deja programar (una
// visita iniciada), se puede solo decretar: queda en «Por programar».
// Inspector propuesto (2026-12-17): la app propone y quien agenda confirma o
// cambia; bajo el selector va una línea con el propuesto y su motivo
// (proponerInspectorInspeccion): el de la primera visita del caso; si ese
// día no está (bloqueo), otro; si nadie lo ha visitado, alguien disponible.
// Nada se reasigna al abrir.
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
// Primero el expediente, después la inspección (decisión del usuario, 2026-12-22). El expediente sale de
// la visita, de la cita o de Procesos. `activo` = hace falta comprobarlo.
// → { estado: 'ok' | 'cargando' | 'falta' | 'error', carpeta, reintentar }
function useExpedienteCasoAU(cita, fila, usuario, activo) {
  const escrito = expedienteDe(fila) || (cita && cita.expediente !== 'NUEVO' ? cita.expediente || '' : '');
  const busca = activo && !escrito && puede('procesosVer', usuario);
  const [datos, setDatos] = useStateAU(null);
  const [vuelta, setVuelta] = useStateAU(0);
  const releer = function () { setVuelta(function (n) { return n + 1; }); };
  useEffectAU(function () {
    if (!busca) return undefined;
    let vivo = true;
    setDatos(null);
    _auProcesosAsociables().then(function (r) { if (vivo) setDatos(r && r.procesos ? r : { error: true }); })
      .catch(function () { if (vivo) setDatos({ error: true }); });
    return function () { vivo = false; };
  }, [busca, vuelta]);
  useEffectAU(function () {
    window.addEventListener('cu-procesos-cambio', releer);
    return function () { window.removeEventListener('cu-procesos-cambio', releer); };
  }, []);
  const carpeta = useMemoAU(function () {
    if (!datos || datos.error) return '';
    const f = fila || {};
    return procExpedienteDelCaso(procViews(datos, _auHoy()), { idCupo: cita && cita.idCupo, idVisita: f['ID_VISITA'] || (cita && cita.idVisita),
      radicado: f['RADICADO'] || (cita && cita.radicado), ordenPolicia: ordenPoliciaDe(f) || (cita && cita.ordenPolicia) });
  }, [datos, cita, fila]);
  if (!activo || escrito) return { estado: 'ok', carpeta: escrito };
  if (!busca) return { estado: 'falta', carpeta: '' };
  if (!datos) return { estado: 'cargando', carpeta: '' };
  if (datos.error) return { estado: 'error', carpeta: '', reintentar: releer };
  return { estado: carpeta ? 'ok' : 'falta', carpeta: carpeta === 'sí' ? '' : carpeta };
}

function DecretarHoja({ cita, fila, visitas, usuario, onCerrar, onListo, onSoloDecretar, soloProgramar }) {
  // Lo que ya se decretó antes de esta regla se puede programar igual.
  const exige = !soloProgramar && !String((fila && fila['INSPECCION_DECRETADA']) || '').trim();
  const E = useExpedienteCasoAU(cita, fila, usuario, exige);
  const [abrirExp, setAbrirExp] = useStateAU(false);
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
  // Máximo de visitas por inspector y día (⚙ Reglas): la propuesta no ofrece a quien ya llegó.
  const [limiteAg, setLimiteAg] = useStateAU(0);
  useEffectAU(function () {
    listarInspectoresActivos().then(function (l) { setActivos(l || []); }).catch(function () { setActivos([]); });
    if (veTodasLasVisitas(usuario)) leerConfigAgenda().then(function (c) { setBloqueosAg((c && c.bloqueos) || []); setLimiteAg(Number(c && c.visitasPorInspector) || 0); }).catch(function () { /* sin reglas: sin bloqueos */ });
  }, []);
  const delCaso = useMemoAU(function () { return visitasDelCaso(visitas, fila); }, [visitas, fila]);
  const plan = useMemoAU(function () { return inspeccionDelCaso(delCaso, usuario); }, [delCaso, usuario]);
  // Quién hizo la primera visita del caso, para decirlo arriba (hasta el 2026-12-17 se mostraba el de la última).
  const primera = useMemoAU(function () { return primeraVisitaDelCaso(delCaso); }, [delCaso]);
  const inspectores = useMemoAU(function () {
    return inspectoresInspeccion(activos || []).map(function (i) { return i.nombre; });
  }, [activos]);
  // Al reprogramar, la propia fila no ocupa su hora ni cuenta en el día.
  const propia = useMemoAU(function () {
    return plan.modo === 'reprogramar' ? (visitas || []).filter(function (x) { return x && x._idx === plan.fila; })[0] || null : null;
  }, [visitas, plan]);
  const sugeridas = useMemoAU(function () { return sugerenciasInspeccion(fila, visitas, inspector, new Date(), bloqueosAg, propia); },
    [fila, visitas, inspector, bloqueosAg, propia]);
  // Rótulo de las sugeridas: el día de la semana y las comunas de su zona.
  const diaZona = diaGrupoInspeccion(fila);
  const rotuloSug = diaZona
    ? 'Días de su zona · ' + ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes'][diaZona] + ', ' + textoZonaDia(diaZona).toLowerCase()
    : 'Próximos días hábiles';
  const ocupadas = fecha && inspector ? horasOcupadasHoja(visitas, fecha, inspector, propia) : {};
  // El propuesto para el día elegido (o el primero sugerido, si aún no se eligió).
  const diaProp = fecha || (sugeridas[0] && sugeridas[0].fecha) || '';
  const propuesta = useMemoAU(function () {
    return proponerInspectorInspeccion(fila, delCaso, visitas, activos || [], diaProp, bloqueosAg, limiteAg);
  }, [fila, delCaso, visitas, activos, diaProp, bloqueosAg, limiteAg]);
  const nEse = function (n) {
    return fecha ? visitasDelDia(visitas, parsearFecha(fecha), n, true).filter(esInspeccionLugar).length : 0;
  };
  // Una hora que deja de estar libre al cambiar día o inspector se suelta.
  useEffectAU(function () { if (hora && ocupadas[horaAudienciasMin(hora)]) setHora(''); }, [fecha, inspector]);
  // El caso arriba de la hoja, con el expediente que se está escribiendo.
  const casoFicha = Object.assign(_auCasoConVisita(cita ? { radicado: cita.radicado, ordenPolicia: cita.ordenPolicia } : null, fila),
    { expediente: expediente.trim() || E.carpeta });
  // El expediente se abre desde el día de la audiencia, con su radicado.
  const hoyTxt = formatearFecha(_auHoy());
  const citaExp = cita && { radicado: cita.radicado || (fila && fila['RADICADO']) || '', fecha: cita.fecha, sustanciador: cita.sustanciador, citado: cita.citado };
  const puedeAbrirExp = !!citaExp && puede('procesosGestionar', usuario) && esRadicadoDeCaso(citaExp.radicado) &&
    !!parsearFecha(citaExp.fecha) && parsearFecha(citaExp.fecha) <= parsearFecha(hoyTxt);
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
    const pl = planDecretarYProgramar(delCaso, usuario, { fecha: fecha, inspector: inspector, hora: hora, expediente: expediente.trim() || E.carpeta });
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
        {primera && <span>Primera visita: {titleCaseNombre(primera.inspector)}</span>}
      </FichaCasoAU>
      {E.estado === 'cargando' ? <p className="au-sindoc" role="status">Buscando el expediente del caso…</p>
      : E.estado === 'error' ? (
        <div className="au-cexp">
          <p className="au-perror" role="alert">No se pudo comprobar si el caso tiene expediente.</p>
          <button type="button" className="btn-neutro" onClick={E.reintentar}>Reintentar</button>
        </div>
      ) : E.estado === 'falta' ? (
        <div className="au-cexp">
          <p className="au-cnota">Este caso no tiene expediente. Primero se abre, con su carpeta y N° de orden, y después se decreta la inspección.
            {puedeAbrirExp ? '' : cita && parsearFecha(cita.fecha) > parsearFecha(hoyTxt) ? ' Se abre el día de la primera audiencia.' : ' Se abre en Procesos.'}</p>
          {puedeAbrirExp && <button type="button" className="btn-principal au-preservar" aria-haspopup="dialog" onClick={function () { setAbrirExp(true); }}>Abrir expediente</button>}
          {abrirExp && <AbrirExpedienteCitaPRC cita={citaExp} hoyTxt={hoyTxt} onCerrar={function () { setAbrirExp(false); }}
            onHecho={function () { setAbrirExp(false); }} />}
        </div>
      ) : !plan.puede ? (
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
                  {_auDiaMes(o.fecha)} · {o.libres + (o.libres === 1 ? ' hora libre' : ' horas libres')}</ChipAU>;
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
            {/* La propuesta con su motivo, en una línea: es quien agenda quien confirma o cambia. Sin equipo cargado no se dice nada. */}
            {activos !== null && inspectores.length > 0 && propuesta.motivo && (
              <span className="au-dec-sub">{propuesta.inspector
                ? 'Propuesto: ' + titleCaseNombre(propuesta.inspector) + ' · ' + propuesta.motivo
                : propuesta.motivo}</span>
            )}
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
          {!exige && <div className="au-cl-campo">
            <label htmlFor="au-dec-exp">Expediente</label>
            <input id="au-dec-exp" type="text" inputMode="numeric" value={expediente} placeholder="Vacío si aún no tiene"
              onChange={function (e) { setExpediente(e.target.value); }} />
          </div>}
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
// Procesos para «Ver proceso» en la cita: una sola descarga cada 5 minutos,
// no una por cada cita que se abre.
var _auProcesosCache = null;
// Cualquier cambio en Procesos (sendProcessChange, api.js) deja vieja esa descarga.
window.addEventListener('cu-procesos-cambio', function () { _auProcesosCache = null; });
function _auProcesosAsociables() {
  if (_auProcesosCache && Date.now() - _auProcesosCache.t < 5 * 60 * 1000) return _auProcesosCache.p;
  const p = listarProcesos({}).catch(e => { _auProcesosCache = null; throw e; });
  _auProcesosCache = { t: Date.now(), p };
  return p;
}

// ── Resultado de la audiencia desde la cita (2026-12-21, decisión del usuario) ──
// El mismo resultado de Procesos (procPlan → guardarActuaciones), sobre la audiencia que anota esta
// cita (rec con su idCupo). `activo` = cargar el proceso (solo con permiso de verlo).
// estado: 'cargando' | 'error' | 'sinExpediente' | 'varios' | 'futura' | 'anotado' | 'pendiente'.
const AU_RESULTADOS = ['Se realizó', 'No compareció el citado', 'Cancelada', 'Reprogramada'];
const AU_RES_REPO = ['Confirma la decisión', 'Revoca la decisión', 'Modifica la decisión'];
function useResultadoCitaAU(c, hoyTxt, activo) {
  const [datos, setDatos] = useStateAU(null);       // respuesta de listarProcesos, o {error}
  const [b, setB] = useStateAU({});
  const [vuelta, setVuelta] = useStateAU(0);
  useEffectAU(function () {
    let vivo = true;
    setDatos(null); setB({});
    if (!activo) return undefined;
    _auProcesosAsociables().then(function (r) { if (vivo) setDatos(r || {}); })
      .catch(function (e) { if (vivo) setDatos({ error: e.message || 'No se pudo leer Procesos.' }); });
    return function () { vivo = false; };
  }, [c.idCupo, activo, vuelta]);
  // Tras guardar aquí o abrir el expediente del caso, se vuelve a leer.
  useEffectAU(function () {
    const releer = function () { setVuelta(function (n) { return n + 1; }); };
    window.addEventListener('cu-procesos-cambio', releer);
    return function () { window.removeEventListener('cu-procesos-cambio', releer); };
  }, []);
  const hoyD = parsearFecha(hoyTxt);
  const info = useMemoAU(function () {
    if (!activo) return { estado: 'sinExpediente' };
    if (!datos) return { estado: 'cargando' };
    if (datos.error) return { estado: 'error', error: datos.error };
    const procs = relatedProcesses(c, datos.procesos || []);
    if (!procs.length) return { estado: 'sinExpediente' };
    if (procs.length > 1) return { estado: 'varios', procs };
    const vistas = procViews(datos, hoyD) || [];
    const vista = vistas.find(function (v) { return v.id === procs[0].ID; });
    if (!vista) return { estado: 'sinExpediente' };
    const rec = (vista.rec || []).find(function (r) { return r.tipo === 'Audiencia' && r.idCupo === c.idCupo; });
    const fC = parsearFecha(c.fecha);
    const futura = !!(fC && hoyD && fC > hoyD);
    // Quien preside o sustanció: los sustanciadores de hoy y, si es otro, el del proceso o el de la cita.
    const sus = procOpcionesSustanciador(vista.sus).map(titleCaseNombre).concat(c.sustanciador ? [titleCaseNombre(c.sustanciador)] : [])
      .filter(function (n, i, a) { return n && a.findIndex(function (x) { return procMismaPersona(x, n); }) === i; });
    // Por defecto, el sustanciador de la cita (o el del proceso).
    const quien = titleCaseNombre(c.sustanciador || '') || vista.sus || '';
    const defSus = sus.find(function (n) { return procMismaPersona(n, quien); }) || sus[0] || '';
    const base = { vista, rec, sus, defSus, conA4: String(vista.num || '').indexOf('A-4') >= 0 };
    if (rec && rec.resultado) return Object.assign(base, { estado: 'anotado' });
    if (futura || !rec) return Object.assign(base, { estado: 'futura' });
    return Object.assign(base, { estado: 'pendiente' });
  }, [datos, activo, c.idCupo, hoyTxt]);
  const k = function (s) { return 'a_' + (info.rec ? info.rec.id : '') + '_' + s; };
  const poner = function (s, v) { setB(function (p) { return Object.assign({}, p, { [k(s)]: v }); }); };
  const val = function (s) { return b[k(s)] || ''; };
  // El plan de Procesos con solo este resultado. → { faltas, nuevas, datos } o null.
  const plan = function () {
    if (info.estado !== 'pendiente' || !val('res')) return null;
    const f = Object.assign({}, b);
    if (val('res') === 'Se realizó') {
      if (!f[k('pre')]) f[k('pre')] = info.defSus;
      if (!f[k('sus')]) f[k('sus')] = info.defSus;
    }
    return procPlan(info.vista, f, hoyD);
  };
  // Guarda el resultado. → '' si quedó, o el error en palabras.
  async function guardar() {
    const p = plan();
    if (!p) return 'Elige qué pasó en la audiencia.';
    if (p.faltas && p.faltas.length) return p.faltas[0].t;
    try {
      const r = await guardarActuaciones({ procesoId: info.vista.id, conocido: info.vista.conocido, nuevas: p.nuevas, datos: p.datos });
      if (r && r.conflicto) { _auProcesosCache = null; setVuelta(function (n) { return n + 1; }); return r.error || 'Otra persona cambió este proceso. Revisa y vuelve a guardar.'; }
      if (!r || r.ok === false) return (r && r.error) || 'No se pudo guardar el resultado.';
      return '';
    } catch (e) {
      return esErrorSinRed(e) ? 'Sin señal: el resultado no se guardó. Inténtalo con señal.' : (e.message || 'No se pudo guardar el resultado.');
    }
  }
  return Object.assign({}, info, { val, poner, plan, guardar, recargar: function () { _auProcesosCache = null; setVuelta(function (n) { return n + 1; }); } });
}

// El formulario del resultado (las mismas opciones de Procesos). `opciones` limita las de arriba.
function FormResultadoAU({ R, opciones, nombre }) {
  const res = R.val('res');
  const ops = opciones || AU_RESULTADOS;
  return (
    <div className="au-res">
      <div className="au-res-ops" role="radiogroup" aria-label="Qué pasó en la audiencia">
        {ops.map(function (o) {
          return <label key={o} className={'au-res-op' + (res === o ? ' on' : '')}>
            <input type="radio" name={nombre || 'au-res'} checked={res === o} onChange={function () { R.poner('res', o); }} />{o}</label>;
        })}
      </div>
      {res === 'Se realizó' && R.sus && (
        <div className="au-res-mas">
          <div className="au-res-dos">
            <label className="au-res-campo">Preside
              <select value={R.val('pre') || R.defSus} onChange={function (e) { R.poner('pre', e.target.value); }}>
                {R.sus.map(function (s) { return <option key={s}>{s}</option>; })}</select></label>
            <label className="au-res-campo">Sustanció
              <select value={R.val('sus') || R.defSus} onChange={function (e) { R.poner('sus', e.target.value); }}>
                {R.sus.map(function (s) { return <option key={s}>{s}</option>; })}</select></label>
          </div>
          <label className="au-res-chk"><input type="checkbox" checked={R.val('repo') === 'SI'}
            onChange={function (e) { R.poner('repo', e.target.checked ? 'SI' : ''); }} />Se interpuso reposición</label>
          {R.val('repo') === 'SI' && <>
            <label className="au-res-campo">Se resolvió
              <select value={R.val('repoRes')} onChange={function (e) { R.poner('repoRes', e.target.value); }}>
                <option value="">Elegir…</option>{AU_RES_REPO.map(function (s) { return <option key={s}>{s}</option>; })}</select></label>
            <label className="au-res-chk"><input type="checkbox" checked={R.val('subs') === 'SI'}
              onChange={function (e) { R.poner('subs', e.target.checked ? 'SI' : ''); }} />Apeló en subsidio</label>
          </>}
          {R.conA4 && R.rec && <label className="au-res-chk"><input type="checkbox" checked={R.val('conc') === 'SI'}
            onChange={function (e) { R.poner('conc', e.target.checked ? 'SI' : ''); }} />
            <span>Se concedió el término de 60 días<small>Vencería el {procCorta(procMasHabiles(procPd(R.rec.fecha), 60))}</small></span></label>}
        </div>
      )}
      {(res === 'Reprogramada' || res === 'Cancelada') && (
        <label className="au-res-campo">Motivo (opcional)
          <input type="text" value={R.val('mot')} onChange={function (e) { R.poner('mot', e.target.value); }} /></label>
      )}
      {res === 'No compareció el citado' && <p className="au-res-nota">Si es la primera citación, el citado tiene 3 días hábiles para justificar su ausencia.</p>}
    </div>
  );
}

// El resultado ya anotado, en un renglón.
function ResultadoAnotadoAU({ rec }) {
  return <div className="au-res-hecho"><span className="pt" aria-hidden="true"></span>
    <div><b>{rec.resultado}</b>{rec.detalle && <small>{String(rec.detalle).replace(/^.*?Resultado: [^·]*·?\s*/i, '')}</small>}</div></div>;
}

function CitaHoja({ usuario, onNavegar, cita, hoyTxt, canManageSlots, ocupado, onCerrar, onVerVisita, onLiberar, onDecretar, inspeccion, onReprogramada, fila, comoPanel, onNuevaAudiencia }) {
  // Inspección al lugar (2026-12-02): «Decretar» abre la hoja que la programa
  // en el mismo paso (DecretarHoja). `inspeccion` = { programada } | { decretada } | null.
  const [decreto, setDecreto] = useStateAU('');   // '' | 'enviando' | mensaje de error
  const c = cita;
  // La asociación se consulta sin modificar el proceso.
  const [matches, setMatches] = useStateAU([]);
  useEffectAU(() => {
    let active = true;
    setMatches([]);
    if (onNavegar && puede('procesosVer', usuario)) _auProcesosAsociables().then(r => {
      if (active) setMatches(relatedProcesses(c, r.procesos || []));
    }).catch(() => {});
    return () => { active = false; };
  }, [c.idCupo, usuario]);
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
  // Proceso y resultado en la cita (2026-12-21): el resumen del expediente y el resultado de la
  // audiencia se anotan aquí mismo (el mismo registro de Procesos).
  const verProc = !!onNavegar && puede('procesosVer', usuario);
  const anota = verProc && puede('procesosGestionar', usuario);
  const R = useResultadoCitaAU(c, hoyTxt, verProc && !c.manual && !!c.idCupo);
  const [resError, setResError] = useStateAU('');
  const [resGuardando, setResGuardando] = useStateAU(false);
  const [abrirExp, setAbrirExp] = useStateAU(false);
  const [expTxt, setExpTxt] = useStateAU('');
  // Desde el día de la audiencia (la carpeta se da al instalar la primera).
  const puedeAbrirExp = anota && !!dC && !!dH && dC <= dH && esRadicadoDeCaso(c.radicado);
  async function guardarResultado() {
    setResGuardando(true); setResError('');
    const e = await R.guardar();
    setResGuardando(false);
    if (e) setResError(e);
  }
  const aviso = R.vista ? (procSortedAlerts(R.vista, dH) || [])[0] : null;
  const anotado = R.estado === 'anotado' && R.rec;
  const realizada = anotado && R.rec.resultado === 'Se realizó';
  const puedeNueva = !!onNuevaAudiencia && !c.manual && !!c.idCupo && !!(c.radicado || c.ordenPolicia);
  const btnNueva = puedeNueva && <button type="button" className="btn-neutro" onClick={function () { onNuevaAudiencia(c); }}>Programar nueva audiencia</button>;
  const btnDecretar = onDecretar && !c.sinVisita && !prog && (
    <button type="button" className="btn-neutro" disabled={decreto === 'enviando'} onClick={decretar}>
      {decreto === 'enviando' ? 'Abriendo…' : inspeccion && inspeccion.decretada ? 'Programar la inspección decretada' : 'Decretar inspección al lugar'}
    </button>);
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

      {R.vista && (
        <section className="au-cbloque" aria-label="Proceso">
          <p className="au-clbl">Proceso</p>
          <dl className="au-cproc">
            {R.vista.carpeta && <><dt>Carpeta</dt><dd>{R.vista.carpeta}</dd></>}
            {R.vista.numOrden && <><dt>N° de orden</dt><dd>{R.vista.numOrden}</dd></>}
          </dl>
          {aviso && <p className={'au-caviso' + (aviso.c === 'rojo' ? ' urg' : '')}>{aviso.largo}</p>}
        </section>
      )}
      {R.estado === 'sinExpediente' && verProc && !c.manual && c.idCupo && (
        <div className="au-cexp">
          <p className="au-cnota">Sin expediente. {dC && dH && dC > dH ? 'Se abre el día de la primera audiencia.' : 'El resultado se anota después de abrirlo.'}</p>
          {puedeAbrirExp && <button type="button" className="btn-neutro" aria-haspopup="dialog" onClick={function () { setAbrirExp(true); }}>Abrir expediente</button>}
        </div>
      )}
      {expTxt && <p className="au-decreto ok" role="status">{expTxt}</p>}
      {abrirExp && <AbrirExpedienteCitaPRC cita={c} hoyTxt={hoyTxt} onCerrar={function () { setAbrirExp(false); }}
        onHecho={function (txt) { setAbrirExp(false); setExpTxt(txt); }} />}

      {R.estado === 'pendiente' && anota && (
        <section className="au-cbloque" aria-label="Resultado de la audiencia">
          <p className="au-clbl">Resultado de la audiencia</p>
          <FormResultadoAU R={R} nombre={'au-res-' + c.idCupo} />
          {resError && <p className="au-perror" role="alert">{resError}</p>}
          <button type="button" className="btn-principal au-res-guardar" disabled={!R.val('res') || resGuardando}
            onClick={guardarResultado}>{resGuardando ? 'Guardando…' : 'Guardar resultado'}</button>
        </section>
      )}
      {anotado && (
        <section className="au-cbloque" aria-label="Resultado de la audiencia">
          <p className="au-clbl">Resultado</p>
          <ResultadoAnotadoAU rec={R.rec} />
          {(btnNueva || realizada) && <p className="au-clbl au-csig">Lo que sigue</p>}
          <div className="au-cacc">
            {realizada && verProc && <button type="button" className="btn-neutro"
              onClick={function () { onNavegar('procesos', R.vista.id); }}>Anotar la decisión</button>}
            {btnNueva}
            {realizada && btnDecretar}
          </div>
        </section>
      )}

      {(hayDocs || matches.length > 0) && (
        <div className="au-cita-acc" aria-label="Documentos del caso">
          {docs.pqr && typeof abrirPqr === 'function' && <button type="button" className="btn-neutro" onClick={function () { abrirPqr(docs.pqr); }}>PQR</button>}
          {docs.acta && <a className="btn-neutro" href={docs.acta} target="_blank" rel="noopener">Acta</a>}
          {docs.informe && <a className="btn-neutro" href={docs.informe} target="_blank" rel="noopener">Informe</a>}
          {docs.orden && <a className="btn-neutro" href={docs.orden} target="_blank" rel="noopener">Orden</a>}
          {matches.length === 1 && <button className="btn-neutro" type="button" onClick={() => onNavegar('procesos', matches[0].ID)}>Ver proceso</button>}
          {matches.length > 1 && <select aria-label="Ver proceso" style={{minHeight:44}} value="" onChange={e => onNavegar('procesos', e.target.value)}>
            <option value="" disabled>Ver proceso…</option>
            {matches.map(p => <option key={p.ID} value={p.ID}>{p.CARPETA || p.ID} · {p.RADICADO}</option>)}
          </select>}
          {!c.sinVisita && <button type="button" className="btn-neutro" onClick={onVerVisita}>Ver visita</button>}
        </div>
      )}
      {prog && <p className="au-decreto ok">{_auInspTxt(inspeccion.programada)}</p>}
      {/* «Programar nueva audiencia» reemplaza a «Reprogramar» (2026-12-21): una sola forma de dar la
          siguiente audiencia, en cualquier momento. Ya ofrecida en «Lo que sigue», no se repite. */}
      {!anotado && (btnNueva || btnDecretar) && <div className="au-cacc">{btnNueva}{btnDecretar}</div>}
      {anotado && !realizada && btnDecretar && <div className="au-cacc">{btnDecretar}</div>}
      {decreto && decreto !== 'enviando' && <p className="au-decreto error" role="alert">{decreto}</p>}
      {(!c.manual || (canManageSlots && !pasada)) && (
        <div className="au-cpie">
          {!c.manual && <span>Pedida por {titleCaseNombre(c.reservadoPor || '')}{c.reservadoEn ? ' · ' + String(c.reservadoEn).slice(0, 10) : ''}</span>}
          {canManageSlots && !pasada && !c.manual && <button type="button" className="au-cita-liberar" disabled={ocupado} onClick={onLiberar}
            title="Borra la cita sin dejar rastro">Liberar: se pidió por error</button>}
        </div>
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
    function tecla(e) { if (e.key === 'Escape' && !document.querySelector('.au-hoj-ovl, .prc-velo')) onCerrar(); }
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
const _AU_DIAS_CORTO = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
function _auRangoSemana(dias) {
  const a = dias[0], b = dias[4];
  return a.getMonth() === b.getMonth()
    ? a.getDate() + ' – ' + b.getDate() + ' de ' + _AU_MESES[b.getMonth()]
    : a.getDate() + ' de ' + _AU_MESES[a.getMonth()] + ' – ' + b.getDate() + ' de ' + _AU_MESES[b.getMonth()];
}
function _auSemanaInicial() {
  const l = lunesInspecciones(_auHoy());
  const h = new Date(_auHoy()); h.setHours(0, 0, 0, 0);
  const k = Math.round((h - new Date(l.getFullYear(), l.getMonth(), l.getDate())) / 86400000);
  return { lunes: l, diaSel: k >= 0 && k <= 4 ? k : 0 };
}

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
// arranca en «Próximas»; las pasadas van plegadas y, cuando se
// busca, abiertas (`pasadasAbiertas`). Las inspecciones al lugar de hoy en
// adelante entran como filas (`c._insp`): abren la visita, sin sustanciador.
function VistaLista({ proximas, pasadas, pasadasAbiertas, onVerPasadas, buscando, canManageSlots, clicableCita, onAbrirCita, decreto }) {
  if (!proximas.length && !pasadas.length) {
    return <p className="au-vacio-hoy">{buscando ? 'Sin coincidencias' : 'Sin citaciones'}</p>;
  }
  const verPasadas = pasadasAbiertas && pasadas.length > 0;
  const nCol = decreto ? 8 : 7;
  const sep = function (texto, k) { return <tr className="au-tabla-sep" key={k}><td colSpan={nCol}>{texto}</td></tr>; };
  const botonPasadas = !buscando && pasadas.length > 0 && (
    <button type="button" className="au-cl-texto au-ver-pegadas" aria-expanded={pasadasAbiertas ? 'true' : 'false'}
      onClick={onVerPasadas}>
      {pasadasAbiertas ? 'Ocultar las pasadas' : 'Anteriores · ' + pasadas.length}
    </button>
  );
  return (
    <div>
      <div className="au-tabla">
        <table>
          <thead><tr><th>Fecha</th><th>Hora</th><th>Sustanciador</th><th>Exp./Radicado</th>
            <th>Citado</th><th>Documento</th><th>Inspector</th>{decreto && <th>Inspección</th>}</tr></thead>
          <tbody>
            {proximas.length > 0 && sep('Próximas', 'sep-prox')}
            {proximas.map(filaTabla)}
            {verPasadas && sep('Anteriores', 'sep-pas')}
            {verPasadas && pasadas.map(filaTabla)}
          </tbody>
        </table>
      </div>
      <div className="au-lrows">
        {proximas.length > 0 && <p className="au-lrows-sep">Próximas</p>}
        {proximas.map(filaMovil)}
        {verPasadas && <p className="au-lrows-sep">Anteriores</p>}
        {verPasadas && pasadas.map(filaMovil)}
      </div>
      {botonPasadas}
    </div>
  );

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
        <td><b>{c.citado}</b> · {c.statusLabel}</td>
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
      <span className="l2"><b>{c.citado || _auCaso(c)}</b> · {c.statusLabel}{c.citado ? <> · {_auDocTxt(c)}</> : null}</span>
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

function PedidasHoyLinea({ cupos, pendientes, hoyTxt, usuario, yo, clicableCita, onAbrirCita }) {
  const [abierta, setAbierta] = useStateAU(false);
  const items = _auPedidasTodas(cupos, pendientes, hoyTxt);
  if (!items.length) return <p className="au-ped-linea vacia">Pedidas hoy · 0</p>;
  const u = items[0].c;
  return (
    <div className="au-ped-wrap">
      <button type="button" className="au-ped-linea" aria-expanded={abierta ? 'true' : 'false'} aria-controls="au-ped-abierta"
        onClick={function () { setAbierta(!abierta); }}>
        <span className="au-est-dot ok" aria-hidden="true"></span>
        <b>Pedidas hoy · {items.length}</b>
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
function AudienciasScreen({ usuario, modo, onNavegar, onHoja, target }) {
  modo = screenAccess(usuario).fullHearings ? 'hoja' : 'lista';
  const [datos, setDatos] = useStateAU(null); // {cupos, novedadesActivas, ultimaFechaConCupo}
  const [novedades, setNovedades] = useStateAU([]);
  const [excel, setExcel] = useStateAU(null); // con permiso de cupos: {lista, pegadas}
  const [cargando, setCargando] = useStateAU(true);
  const [error, setError] = useStateAU('');
  const [sinConexion, setSinConexion] = useStateAU(false);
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
  const esInsp = !screenAccess(usuario).fullHearings;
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
    setLoaded(false);
    citasPendientes().then(items => setPendientes(items.filter(p => normNombreAudiencias(p.owner) === yo))).catch(() => {});
    const copia = _auLeerCopia(hearingCacheKey(usuario));
    if (copia && !fresca) { aplicar(copia); setCargando(false); }
    else if (!datos) setCargando(true);
    if (!navigator.onLine) {
      setSinConexion(true);
      if (!copia && !datos && esInsp) aplicar({cupos:[]});
      else if (!copia && !datos) setError('Sin conexión y sin datos guardados en este equipo.');
      setCargando(false);
      setLoaded(true);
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
    setLoaded(true);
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
    const leer = () => leerVisitas().then(function (r) {
      const rows = (r && r.datos) || [];
      setFilas(rows);
      setHoja(current => current && current.t === 'decretar'
        ? { ...current, visitas: rows.concat(r.noCompetencia || []) } : current);
    }).catch(function () {});
    leer();
    return suscribirVisitas(leer);
  }, []);

  const hoyTxt = formatearFecha(_auHoy());

  const sustanciadores = useMemoAU(() => procSustanciadoresAudiencias((datos && datos.cupos) || []), [datos]);

  const decretadas = useMemoAU(function () { return inspeccionesDecretadas(filas); }, [filas]);
  const programadas = useMemoAU(function () { return inspeccionesProgramadasCaso(filas); }, [filas]);

  // Las del backend (cupos del bloque) + las citas escritas a mano en una visita completada.
  const completadas = useMemoAU(function () {
    // Con los cupos: la recién completada sale ya con su sustanciador, sin
    // esperar la respuesta del servidor.
    return excel ? citacionesCompletadasExcel(excel.lista, filas, hoyTxt, datos && datos.cupos) : [];
  }, [excel, filas, hoyTxt, datos]);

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
  const requested = useRefAU(target);
  const [loaded, setLoaded] = useStateAU(false);
  useEffectAU(() => {
    if (!datos || !requested.current || !loaded || cargando) return;
    const match = datos.cupos.find(c => c.idCupo === requested.current && c.estado === 'RESERVADO' && clicableCita(c));
    requested.current = null;
    if (match) setHoja({ t:'cita', cita:match });
    else appAlert('La cita ya no está disponible.');
  }, [datos, cargando, loaded]);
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
        <AvisoEspera escalon={escalon} que={esInsp ? 'las citaciones' : 'la agenda de audiencias'} />
        <Esqueleto tipo="renglon" n={6} />
      </div>
    );
  }
  if (error) {
    return (
      <div className="au-pantalla">
        <header className="au-cab"><h1>{titulo}</h1></header>
        <ErrorCarga titulo={esInsp ? 'No se pudieron cargar las citaciones.' : 'No se pudo cargar la agenda de audiencias.'}
          detalle={error} onReintentar={function () { cargar(); }} />
      </div>
    );
  }
  if (!datos) return null;

  if (!esInsp && !datos.cupos.length) {
    return (
      <div className="au-pantalla">
        <header className="au-cab"><h1>{titulo}</h1></header>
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
          originSlotId={hoja.originSlotId} origen={hoja.origen || null}
          onCerrar={function () { setHoja(null); }}
          onReservada={function () { cargar({ fresca: true }); precargarCupos(); }} />
      )}
      {hoja && hoja.t === 'cita' && (
        <CitaHoja usuario={usuario} onNavegar={onNavegar} cita={hoja.cita} hoyTxt={hoyTxt} canManageSlots={canManageSlots} ocupado={ocupado}
          fila={visitaDeCitaAudiencias(conExpedienteDelCaso(filas || []), hoja.cita)}
          comoPanel={modo === 'hoja' && window.innerWidth >= 1200}
          onCerrar={function () { setHoja(null); }}
          onVerVisita={function () { const c = hoja.cita; setHoja(null); abrirVisita(c); }}
          onLiberar={function () { liberarCupoDe(hoja.cita); }}
          onDecretar={canInspect ? function (c) { return abrirDecreto(c); } : null}
          inspeccion={inspeccionDe(claveCasoInspeccionCita(filas, hoja.cita), hoja.cita.idCupo)}
          onReprogramada={function () { setHoja(null); cargar({ fresca: true }); }}
          onNuevaAudiencia={canBook && modo === 'hoja' ? function (c) {
            setHoja({ t: 'pedir', originSlotId: c.idCupo, origen: c, caso: { radicado: c.radicado || '', ordenPolicia: c.ordenPolicia || '' } });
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


  return <div className="au-pantalla">
    <header className="au-cab"><h1>Citaciones</h1>
      {canBook && <button type="button" className="btn-principal" onClick={() => setHoja({t:'pedir'})}>Pedir cita</button>}
    </header>
      {sinConexion && <p role="status">Sin conexión · copia del equipo</p>}
    <CitacionesInspector usuario={usuario} datos={datos} pendientes={pendientes} hoyTxt={hoyTxt} onAbrirCita={abrirCita} />
    {hojasModales}
  </div>;
}

function CitacionesInspector({ usuario, datos, pendientes, hoyTxt, onAbrirCita }) {
  const [query, setQuery] = useStateAU('');
  const [past, setPast] = useStateAU(false);
  const yo = normNombreAudiencias(usuario.usuario);
  const own = ownHearings(datos.cupos, pendientes, usuario);
  const list = partirListaAudiencias(filtrarListaAudiencias(own, { q: query, incluirPasadas: true }), hoyTxt);
  return <>
    <PedidasHoyLinea cupos={own.filter(c => !c.pending)} pendientes={pendientes.filter(p => normNombreAudiencias(p.owner) === yo && formatearFecha(new Date(p.ts)) === hoyTxt)}
      hoyTxt={hoyTxt} usuario={usuario} yo={yo} clicableCita={() => true} onAbrirCita={onAbrirCita} />
    <input type="search" style={{minHeight:44,width:'100%'}} aria-label="Buscar citaciones" placeholder="Radicado, orden o dirección" value={query} onChange={e => setQuery(e.target.value)} />
    <VistaLista buscando={!!query.trim()} {...list} pasadasAbiertas={past || !!query.trim()} onVerPasadas={() => setPast(!past)}
      clicableCita={c => !c.pending} onAbrirCita={onAbrirCita} />
  </>;
}
