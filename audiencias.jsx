// ═══════════════════════════════════════════════════════════════
// v6/audiencias.jsx — Pestaña «Audiencias» («Citaciones» para el inspector).
//   La agenda del bloque de cupos de Control Urbano (maqueta v5,
//   propuesta-audiencias.html). TASK 3a + 3b (2026-10-21).
//
//   El inspector pide la cita en campo («Pedir cita»: caso de su agenda de hoy
//   o escrito, y uno de los 5 cupos más próximos; sin señal, sus 3 apartados).
//   Vistas: Agenda · Cupos · Lista (Agenda une Hoy y Programadas, 2026-10-27). ADMIN ve todo y
//   libera cupos; SUPERVISOR
//   entra filtrado por su nombre y solo gestiona sus novedades; INSPECTOR
//   solo lectura, en «Mis citas». No es una pestaña de alertas.
//
//   Datos: agendaAudiencias (todos los cupos con estado, una lectura),
//   listarNovedades. La lógica va en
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
  const capa = useCapa(true, onCerrar, { raiz: ref });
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
  return [ref, capa.cerrar];
}

// Copia local de la agenda por rol (2026-10-22): la pestaña abre al instante
// con lo último que se leyó y se actualiza por detrás; con la firma, el
// backend responde «sin cambios» en ~100 bytes.
var _AU_CLAVE_COPIA = 'cu_audiencias_v1_';
function _auLeerCopia(rol) {
  try { return JSON.parse(localStorage.getItem(_AU_CLAVE_COPIA + rol) || 'null'); } catch (e) { return null; }
}
function _auGuardarCopia(rol, r) {
  if (entroOtraPersona()) return; // la copia es de quien entró en otra pestaña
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
// `cabeza`: lo que va en la cabecera en vez del título (que sigue siendo el nombre accesible).
function HojaAU({ titulo, cabeza, clase, onCerrar: alCerrar, children }) {
  const [hojaRef, onCerrar] = useHojaTecladoAU(alCerrar);
  return (
    <div ref={hojaRef} className="au-hoj-ovl on" role="dialog" aria-modal="true" aria-label={titulo}
      onClick={function (e) { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className={'au-hoj' + (clase ? ' ' + clase : '')}>
        <div className="au-hoj-cab">
          <div className="t">{cabeza || <b>{titulo}</b>}</div>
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
function _auDirFila(f) { return String((f && (f['DIRECCION INFRACCION'] || f['DIRECCION'])) || ''); }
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
// pasó con ella (con expediente, el resultado de Procesos). La que aún no llega se reemplaza: un caso no
// queda con dos audiencias (2026-12-23, regla del usuario).
// `diaInicial` (DD/MM/AAAA, «Agendar aquí»): abre con ese día puesto en «Otro día».
// `reprogramar` (con `origen` por venir, desde la ficha): ya se sabe qué pasa con ella; solo pide la fecha nueva.
// `modo` (2026-12-28, un botón para cada cosa): 'cita' solo reserva la audiencia; 'orden' solo da el N° de la
// orden de campo, que se escribe en el papel.
// Pedidos de orden sin respuesta, por persona y caso: { llave: id }. Fuera de la hoja: cerrarla y volver a pedir
// repetía el pedido con otro id y el servidor daba un segundo número.
const _auPedidosOrden = {};
function PedirCitaHoja({ modo, usuario, agenda, novedades, cuposIniciales, casoInicial, diaInicial, onCerrar, onReservada, originSlotId, origen, reprogramar }) {
  const [filas, setFilas] = useStateAU([]);
  const hoyTxtO = formatearFecha(_auHoy());
  const R = useResultadoCitaAU(origen || {}, hoyTxtO, !!origen && puede('procesosVer', usuario));
  const [quePaso, setQuePaso] = useStateAU(reprogramar ? 'Reprogramada' : '');     // sin expediente o cita que aún no llega
  const [motivoO, setMotivoO] = useStateAU('');
  // Sus citas pedidas sin señal: también cuentan como audiencia del caso.
  const [enCola, setEnCola] = useStateAU([]);
  const [caso, setCaso] = useStateAU(casoInicial || null);
  // Con el caso de la visita, la casilla lo muestra (si no está en la agenda de
  // hoy, no habría otra señal de cuál quedó elegido).
  const [texto, setTexto] = useStateAU(casoInicial ? (casoInicial.radicado || casoInicial.ordenPolicia || '') : '');
  const [cupos, setCupos] = useStateAU(originSlotId ? null : cuposIniciales || null);
  // Todos los cupos libres que mandó el servidor y el día elegido en «Otro día»
  // (2026-12-17, decisión del usuario: la app sugiere, pero siempre se puede
  // elegir otro día que tenga cupo). Sin señal no hay «Otro día»: solo apartados.
  const [todos, setTodos] = useStateAU(null);
  const [otroDia, setOtroDia] = useStateAU(diaInicial ? isoDeFechaHoja(diaInicial) : '');
  // A mano (2026-12-22, decisión del usuario): el administrador y los sustanciadores ponen la audiencia en
  // cualquier día hábil, también un viernes, aunque no haya cupo. El visitador elige entre los cupos.
  const puedeMano = puede('procesosGestionar', usuario);
  const [manoHora, setManoHora] = useStateAU('');
  const [manoSus, setManoSus] = useStateAU('');
  const [sinSenal, setSinSenal] = useStateAU(!navigator.onLine);
  // «Pedir orden» no lee cupos: la señal se mira aquí. La cita la actualiza al volver a cargarlos.
  useEffectAU(function () {
    if (modo !== 'orden') return undefined;
    const f = function () { setSinSenal(!navigator.onLine); };
    window.addEventListener('online', f); window.addEventListener('offline', f);
    return function () { window.removeEventListener('online', f); window.removeEventListener('offline', f); };
  }, [modo]);
  const [elegido, setElegido] = useStateAU(null);
  const [enviando, setEnviando] = useStateAU(false);
  useRetenerCapa(enviando);
  const [error, setError] = useStateAU('');
  // El servidor respondió con error al leer los cupos (no es «sin señal»,
  // auditoría de diseño, F30): se dice con «Reintentar».
  const [errorCupos, setErrorCupos] = useStateAU('');
  const [hecha, setHecha] = useStateAU(null);    // {cupo, caso, encolado} o {orden, aviso, oficio, caso}
  const esOrden = modo === 'orden';
  const [ordenesSV, setOrdenesSV] = useStateAU([]);   // de oficio, pedidas y sin visita guardada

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
      // Una audiencia que sigue a otra no espera a la fecha desde la que se sugieren los casos nuevos.
      setCupos(opcionesPedirCita(r.cupos || [], 5, origen || (casoInicial && casoInicial.idProceso) ? '' : r.sugerirDesde));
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
    if (!esOrden) cargarCupos(!originSlotId && !!cuposIniciales);
    leerVisitas().then(function (r) { setFilas((r && r.datos) || []); }).catch(function () {});
    citasPendientes().then(setEnCola).catch(function () {});
    if (!casoInicial && !origen && !!screenAccess(usuario)['nueva-visita']) {
      ordenesSinVisita().then(function (l) { setOrdenesSV(l.filter(function (o) { return o.oficio; })); }).catch(function () {});
    }
  }, []);

  const hoyD = _auHoy();
  const hoyTxt = formatearFecha(hoyD);
  const agendaHoy = useMemoAU(function () {
    return casosAgendaHoyAudiencias(filas, String(usuario.usuario || '').toUpperCase(), hoyD);
  }, [filas]);
  // Los procesos, para buscar por expediente o nombre y encontrar los casos que no tienen visita en la app.
  const veProc = !casoInicial && puede('procesosVer', usuario);
  const [vistas, setVistas] = useStateAU(veProc && navigator.onLine ? null : []);   // null = leyendo
  useEffectAU(function () {
    if (!veProc || !navigator.onLine) return undefined;
    let vivo = true;
    _auProcesosAsociables().then(function (r) { if (vivo) setVistas(procViews(r, _auHoy())); })
      .catch(function () { if (vivo) setVistas([]); });
    return function () { vivo = false; };
  }, []);
  const resultados = useMemoAU(function () { return caso ? [] : procBuscarCasosCita(filas, vistas || [], texto); }, [filas, vistas, texto, caso]);
  // Solo vale un radicado o una orden completos, o un caso elegido: «2315» suelto quedaba guardado como radicado.
  const escrito = useMemoAU(function () { return caso ? { caso: null } : procCasoEscrito(resultados, texto); }, [resultados, texto, caso]);
  const buscandoCaso = !caso && vistas === null && texto.trim().length >= 2;
  // Un radicado reiterado es del caso principal.
  const casoFinal = useMemoAU(function () {
    const c = caso || escrito.caso;
    return c && c.idProceso ? c : casoPrincipalAudiencias(filas, c);
  }, [filas, caso, escrito]);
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
      if (rad ? claveRadicado(x['RADICADO'] || '') === rad && !otroLugar(casoInicial.direccion, x['DIRECCION INFRACCION'] || x['DIRECCION']) : ord && normOrdenAudiencias(ordenPoliciaDe(x)) === ord) f = x;
    });
    return _auCasoConVisita(casoInicial, f);
  }, [filas, casoInicial]);
  // «Otro día»: los cupos de la fecha elegida y el día con cupo más cercano.
  const otro = useMemoAU(function () {
    return otroDia && todos ? cuposOtroDiaPedirCita(todos, otroDia) : null;
  }, [todos, otroDia]);
  const hayOtrosDias = !sinSenal && !!todos && (puedeMano || todos.length > (cupos || []).length);
  // El sustanciador del proceso (o el de la audiencia anterior) queda puesto; se puede cambiar.
  const susCaso = (casoFinal && casoFinal.sustanciador) || (origen && origen.sustanciador) || '';
  useEffectAU(function () {
    const s = susCaso && PROC_SUSTANCIADORES.concat(PROC_SUSTANCIADORES_EVENTUALES).find(function (x) { return procMismaPersona(x, susCaso) || normNombreAudiencias(x).split(' ')[0] === normNombreAudiencias(susCaso); });
    if (s) setManoSus(s);
  }, [susCaso]);
  // Equipo cambió con la hoja abierta: el elegido que ya no hace audiencias se quita.
  const equipoAud = useEquipoAudiencias();
  useEffectAU(function () {
    setManoSus(function (s) { return !s || PROC_SUSTANCIADORES.concat(PROC_SUSTANCIADORES_EVENTUALES).indexOf(s) >= 0 ? s : ''; });
  }, [equipoAud]);
  const ocupadas = useMemoAU(function () { return otroDia ? audienciasDelDiaMano(agenda, otroDia) : []; }, [agenda, otroDia]);
  const mano = puedeMano && otroDia && !sinSenal ? audienciaAMano(otroDia, manoHora, manoSus, agenda, novedades, hoyD) : null;
  // Lo que se va a pedir: un cupo de la lista o la audiencia puesta a mano.
  const pedido = elegido || (mano && mano.cupo) || null;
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
    if (!v) setManoHora('');
    // Un cupo que ya no está en la lista no puede quedar elegido (2026-12-23).
    const aLaVista = elegido && (v ? isoAU(formatearFecha(elegido.fecha)) === v
      : (cupos || []).some(function (c) { return c.idCupo === elegido.idCupo; }));
    if (!aLaVista) setElegido(null);
  }
  const yaTiene = casoFinal ? audienciaVigenteDelCaso({ cupos: agenda, pendientes: enCola, filas: filas, caso: casoFinal, hoyTxt: hoyTxt, originSlotId: originSlotId })
    || (!originSlotId && casoFinal.proxima) || null : null;
  const oficio = !!(caso && caso.oficio);
  const ordenCaso = casoFinal && !oficio ? (normOrdenAudiencias(casoFinal.ordenPolicia) ? casoFinal.ordenPolicia : ordenDelCaso(filas, casoFinal)) : '';
  const faltaBase = faltaPedir(modo, { caso: !!casoFinal && !buscandoCaso, oficio: oficio, ordenCaso: ordenCaso, sinSenal: sinSenal,
    radicadoValido: !!casoFinal && formaRadicadoValida(casoFinal.radicado), yaTiene: !!yaTiene, cupo: !!pedido });
  const sinResultados = !caso && !buscandoCaso && texto.trim().length >= 3 && !resultados.length && !(casoFinal && casoFinal.reiterado);
  const conRef = function (c) { return !!(c.radicado || c.ordenPolicia); };

  // La cita de origen: qué pasó (obligatorio). La de un día que aún no llega se reemplaza.
  const fO = origen ? parsearFecha(origen.fecha) : null;
  const origenNoLlega = !!(origen && fO && fO > new Date(hoyD.getFullYear(), hoyD.getMonth(), hoyD.getDate()));
  const conProc = !!origen && (R.estado === 'pendiente' || R.estado === 'anotado');
  const opsOrigen = origenNoLlega ? ['Reprogramada', 'Cancelada'] : AU_RESULTADOS;
  // De una audiencia vieja no se pide qué pasó (2026-12-29).
  const origenVieja = !!origen && procAudienciaVieja(origen.fecha) && R.estado !== 'anotado';
  const faltaOrigen = !origen || origenVieja ? '' :
    R.estado === 'cargando' ? 'Cargando el proceso…' :
    R.estado === 'pendiente' ? (R.val('res') ? '' : 'Elige qué pasó con la audiencia anterior') :
    R.estado === 'anotado' ? '' : !originSlotId ? 'No se pudo leer el proceso' : (quePaso ? '' : 'Elige qué pasó con la audiencia anterior');

  async function reservar() {
    if (falta || enviando) return;
    setEnviando(true); setError('');
    if (esOrden) { await pedirNumero(); setEnviando(false); return; }
    try {
      // Con expediente, el resultado va primero a Procesos (si falla, no se reserva nada).
      if (origen && R.estado === 'pendiente') {
        const e = await R.guardar();
        if (e) { setError(e); setEnviando(false); return; }
      }
      const resO = origen && R.estado === 'pendiente' ? R.val('res') : quePaso;
      const motO = origen && R.estado === 'pendiente' ? R.val('mot') : motivoO;
      // La de hoy solo se libera si no se hizo y no quedó anotada en Procesos.
      const noSeHizo = !conProc && (quePaso === 'Reprogramada' || quePaso === 'Cancelada');
      const opts = origen ? { liberarOrigen: origenNoLlega || (origen.fecha === hoyTxt && noSeHizo), motivo: [resO, motO.trim()].filter(Boolean).join(': ') } : null;
      const r = await reservarCupoAudiencias(casoFinal, pedido, originSlotId, opts);
      setHecha({ cupo: r.cupo || pedido, caso: casoFinal, encolado: !!r.encolado });
      onReservada({ ...pedido, ...(r.cupo || {}), enCola: !!r.encolado });
    } catch (e) {
      setError(e.message || 'No se pudo reservar.');
      setElegido(null);
      cargarCupos(false, true);
    }
    setEnviando(false);
  }

  // El mismo id mientras no llegue la respuesta: si el número ya se dio, el servidor devuelve ese.
  async function pedirNumero() {
    const clave = oficio ? 'oficio' : claveRadicado(casoFinal.radicado) + (casoFinal.direccion || '');
    const llave = (usuario && usuario.usuario || '') + '|' + clave;
    const id = _auPedidosOrden[llave] = _auPedidosOrden[llave] || _nuevoRequestId();
    const datos = oficio ? { oficio: true } : { radicado: casoFinal.radicado, direccion: (fijo && casoInicial.direccion) || casoFinal.direccion || '' };
    datos.requestId = id;
    try {
      const r = await pedirOrden(datos);
      delete _auPedidosOrden[llave];
      setHecha({ orden: r.numero, aviso: avisoOrdenVisita(r), oficio: oficio,
        caso: Object.assign({}, casoFinal, { radicado: r.radicado, ordenPolicia: r.numero }) });
    } catch (e) {
      if (!e.definitivo) {
        // Sin respuesta: puede que el número ya esté dado. Se repite con el mismo id.
        setError('No llegó la respuesta. Toca otra vez el botón: si el número ya se dio, sale el mismo.');
        return;
      }
      delete _auPedidosOrden[llave];
      setError(e.message || 'No se pudo pedir.');
    }
  }

  // «Continuar la visita»: app.jsx abre el formulario; ahí la orden y la cita ya salen puestas.
  // Lo que falta, en el botón: apagado y sin decir por qué no ayudaba.
  const falta = buscandoCaso ? 'Buscando el caso…'
    : faltaBase === 'Elige la fecha de audiencia' && mano && !mano.noHabil && !(otro && otro.cupos.length)
      ? (!manoHora ? 'Elige la hora' : String(mano.falta || faltaBase).replace(/\.$/, ''))
    : faltaBase || faltaOrigen;
  const boton = reprogramar ? 'Reprogramar audiencia' : origen || diaInicial || (casoInicial && casoInicial.idProceso) ? 'Programar audiencia' : esOrden ? 'Pedir orden' : palabraCita('Pedir cita', usuario);
  const resumen = !falta && !esOrden && pedido ? [
    casoFinal.expediente ? 'Exp. ' + casoFinal.expediente : casoFinal.radicado || (casoFinal.ordenPolicia ? 'Orden ' + casoFinal.ordenPolicia : ''),
    _auFechaLarga(pedido.fecha), horaBonitaAudiencias(pedido.hora), titleCaseNombre(pedido.sustanciador || '')].filter(Boolean).join(' · ') : '';
  const continuarVisita = function (det) {
    onCerrar();
    window.dispatchEvent(new CustomEvent('cu-continuar-orden', { detail: det }));
  };
  const filaContinuar = useMemoAU(function () {
    if (!hecha || !hecha.orden || hecha.oficio || fijo) return null;
    const k = claveRadicado(hecha.caso.radicado);
    return filas.filter(function (f) {
      return claveRadicado(f['RADICADO']) === k && !otroLugar(hecha.caso.direccion, f['DIRECCION INFRACCION'] || f['DIRECCION']) && ['iniciar', 'continuar'].indexOf(accionVisita(f, usuario, [], new Date()).accion) >= 0;
    }).sort(function (a, b) { return b._idx - a._idx; })[0] || null;
  }, [hecha, filas]);

  function otra() {
    setHecha(null); setCaso(null); setTexto(''); setElegido(null); elegirOtroDia('');
    if (!esOrden) cargarCupos();
  }

  const etiquetaCaso = function (c) {
    return c.expediente ? 'Exp. ' + c.expediente : (c.radicado || 'Orden ' + c.ordenPolicia);
  };

  // El día elegido va arriba de sus cupos; sin elegir, «Otro día» queda debajo de los sugeridos.
  const bloqueDia = (hayOtrosDias || otroDia) && todos && todos.length + (puedeMano ? 1 : 0) > 0 && (
            <div className="au-otro-dia">
              {otroDia && <b className="au-dia-t">{_auMayus(_auFechaLarga(formatearFecha(otroDia.split('-').reverse().join('/'))))}</b>}
              <label>{otroDia ? 'Cambiar día' : 'Otro día'}
                <input type="date" data-sin-aviso="" value={otroDia}
                  min={puedeMano ? isoAU(formatearFecha(new Date(hoyD.getFullYear(), hoyD.getMonth(), hoyD.getDate() + 1))) : isoAU(formatearFecha(todos[0].fecha))}
                  max={puedeMano ? isoAU(formatearFecha(new Date(hoyD.getFullYear() + 1, hoyD.getMonth(), hoyD.getDate()))) : isoAU(formatearFecha(todos[todos.length - 1].fecha))}
                  onChange={function (e) { elegirOtroDia(e.target.value); }} />
              </label>
              {otroDia && <button type="button" className="au-otro-volver"
                onClick={function () { elegirOtroDia(''); }}>Ver los sugeridos</button>}
            </div>
  );
  return (
    <HojaAU titulo={reprogramar ? 'Reprogramar audiencia' : origen || (casoInicial && casoInicial.idProceso) ? 'Programar nueva audiencia' : diaInicial ? 'Programar audiencia' : esOrden ? 'Pedir orden' : palabraCita('Pedir cita', usuario)} clase="au-pedir" onCerrar={onCerrar}>
      {hecha ? (<>
        <div className={'au-pconf ' + (hecha.encolado ? 'cola' : 'ok')}>
          {hecha.orden && (<>
            <p className="est">✓ N° de orden de policía</p>
            <p className="h ord">{hecha.orden}</p>
            <p className="nota">{hecha.aviso || 'Escribe este número en la orden de papel.'}</p>
          </>)}
          {hecha.cupo && (<>
            <p className="est">{hecha.encolado ? '⇡ En cola · se confirma al volver la señal' : '✓ Cita confirmada'}</p>
            <p className="f">{_auMayus(_auFechaLarga(hecha.cupo.fecha))}</p>
            <p className="h">{horaBonitaAudiencias(hecha.cupo.hora)}</p>
          </>)}
          {hecha.cupo && hecha.cupo.sustanciador && <p className="s"><b>{titleCaseNombre(hecha.cupo.sustanciador)}</b></p>}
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
        {esOrden && ordenesSV.map(function (o) {
          return (
            <div className="au-orden-sv" key={o.numero}>
              <span><b>Orden {o.numero}</b> sin visita</span>
              <button type="button" className="btn-neutro" onClick={function () { continuarVisita({ oficio: true, numero: o.numero }); }}>Continuar</button>
            </div>
          );
        })}
        {fijo ? <FichaCasoAU caso={casoVer}><DatosProcesoAU caso={casoInicial} sinUltima={!!origen} /></FichaCasoAU> : (
        <fieldset className="au-pgrupo">
          <legend>Caso</legend>
          {agendaHoy.map(function (c) {
            const on = caso && caso.radicado === c.radicado && caso.ordenPolicia === c.ordenPolicia && caso.direccion === c.direccion;
            const cita = audienciaVigenteDelCaso({ cupos: agenda, pendientes: enCola, filas: filas, caso: c, hoyTxt: hoyTxt });
            return (
              <button type="button" key={c.radicado + c.ordenPolicia + c.direccion} className={'au-pcaso' + (on ? ' on' : '')}
                aria-pressed={on ? 'true' : 'false'}
                onClick={function () { setCaso(on ? null : c); setTexto(''); }}>
                <span className="t">{c.direccion || etiquetaCaso(c)}
                  <small>{c.expediente ? <span className="exp-tag">Exp. {c.expediente}</span> : etiquetaCaso(c)}
                    {[titleCaseNombre(c.barrio || ''), cita ? 'cita ' + _auDiaCorto(cita.fecha) : ''].filter(Boolean).map(function (x) { return ' · ' + x; }).join('')}</small>
                </span>
              </button>
            );
          })}
          {/* El oficio con su orden pedida y sin visita todavía también se puede citar. */}
          {!esOrden && ordenesSV.map(function (o) {
            const on = caso && caso.ordenPolicia === o.numero;
            return (
              <button type="button" key={o.numero} className={'au-pcaso' + (on ? ' on' : '')} aria-pressed={on ? 'true' : 'false'}
                onClick={function () { setCaso(on ? null : { radicado: o.radicado, ordenPolicia: o.numero, direccion: o.direccion || '' }); setTexto(''); }}>
                <span className="t">Orden {o.numero}<small>De oficio, sin visita todavía</small></span>
              </button>
            );
          })}
          {esOrden && !puedeMano && (
            <button type="button" className={'au-pcaso' + (oficio ? ' on' : '')} aria-pressed={oficio ? 'true' : 'false'} disabled={sinSenal}
              onClick={function () { setCaso(oficio ? null : { radicado: '', ordenPolicia: '', oficio: true }); setTexto(''); }}>
              <span className="t">De oficio, caso nuevo<small>{sinSenal ? 'Necesita señal: el caso toma el N° de orden' : 'Siempre lleva N° de orden'}</small></span>
            </button>
          )}
          {/* Sin agenda de hoy la casilla es el caso: sin el rótulo «Otro caso». */}
          <label className="au-potro">{agendaHoy.length ? 'Otro caso' : null}
            <input type="text" data-sin-aviso="" value={texto} autoComplete="off" placeholder={veProc ? 'Expediente, radicado, orden, dirección o nombre' : 'Radicado, N° de orden, expediente o dirección'}
              aria-label={veProc ? 'Expediente, radicado, N° de orden, dirección o nombre' : 'Radicado, N° de orden, expediente o dirección'}
              onChange={function (e) { setTexto(e.target.value); setCaso(null); }} />
          </label>
          {escrito.varios && <p className="au-res-nota" role="status">Hay varios casos con ese dato: elige uno.</p>}
          {!caso && resultados.length > 0 && !(resultados.length === 1 && escrito.caso) && (
            <div className="au-pres">
              {resultados.slice(0, escrito.varios ? 40 : 6).map(function (c) {
                return <button type="button" key={(c.idProceso || '') + c.radicado + c.ordenPolicia + c.direccion} className="au-pcaso" disabled={!conRef(c)}
                  onClick={function () { setCaso(c); setTexto(c.expediente ? 'Exp. ' + c.expediente : c.radicado || c.ordenPolicia); }}>
                  <span className="t">{[c.expediente && 'Exp. ' + c.expediente, c.direccion || c.radicado || c.ordenPolicia].filter(Boolean).join(' · ')}
                    <small>{conRef(c) ? [c.persona, c.radicado || 'Orden ' + c.ordenPolicia].filter(Boolean).join(' · ') : 'Sin radicado ni N° de orden: no se puede programar desde aquí'}</small></span>
                </button>;
              })}
              {!escrito.varios && resultados.length > 6 && <p className="au-res-nota">Hay {resultados.length - 6} más: escribe algo más completo.</p>}
            </div>
          )}
          {casoFinal && !oficio && texto && (casoFinal.idProceso || casoFinal.direccion) && <FichaCasoAU caso={casoFinal}><DatosProcesoAU caso={casoFinal} /></FichaCasoAU>}
          {casoFinal && casoFinal.reiterado && <p className="au-res-nota" role="status">Es un reiterado del caso {casoFinal.radicado}.</p>}
          {sinResultados && <p className="au-res-nota" role="status">{casoFinal ? 'No está en la base: revisa que esté bien escrito.' : 'Ningún caso con ese dato.'}</p>}
          {/* En el despacho casi siempre se busca un caso que ya existe: el nuevo va debajo. */}
          {esOrden && puedeMano && !texto && (
            <label className="check-tap au-susp">
              <input type="checkbox" checked={oficio} disabled={sinSenal} onChange={function () { setCaso(oficio ? null : { radicado: '', ordenPolicia: '', oficio: true }); }} />
              <span>Es un caso nuevo de oficio<small>{sinSenal ? 'Necesita señal: el caso toma el N° de orden' : 'Siempre lleva N° de orden'}</small></span>
            </label>
          )}
        </fieldset>
        )}

        {origen && !origenVieja && (
          <div className="au-pgrupo">
            <b className="au-pleg">La audiencia del {_auDiaCorto(origen.fecha)} · {horaBonitaAudiencias(origen.hora)}</b>
            {R.estado === 'cargando' ? <div aria-busy="true"><Esqueleto tipo="renglon" n={2} /></div>
              : R.estado === 'anotado' ? <ResultadoAnotadoAU rec={R.rec} />
              : R.estado === 'pendiente' ? <FormResultadoAU R={R} nombre="au-res-origen" />
              : R.estado === 'varios' ? <ElegirProcesoAU R={R} />
              : !originSlotId ? <p className="au-res-nota" role="alert">No se pudo leer el proceso. <button type="button" className="au-otro-volver" onClick={R.recargar}>Reintentar</button></p>
              : (<>
                {!reprogramar && <div className="au-res-ops" role="radiogroup" aria-label="Qué pasó con la audiencia anterior">
                  {opsOrigen.map(function (o) {
                    return <label key={o} className={'au-res-op' + (quePaso === o ? ' on' : '')}>
                      <input type="radio" name="au-quepaso" checked={quePaso === o} onChange={function () { setQuePaso(o); }} />{o}</label>;
                  })}
                </div>}
                {(quePaso === 'Reprogramada' || quePaso === 'Cancelada') && (
                  <label className="au-res-campo">Motivo (opcional)
                    <input type="text" value={motivoO} onChange={function (e) { setMotivoO(e.target.value); }} /></label>
                )}
              </>)}
            {origenNoLlega && <p className="au-res-nota">La nueva la reemplaza: ese cupo queda libre.</p>}
          </div>
        )}
        {esOrden && ordenCaso && <p className="au-aviso-linea">Este caso ya tiene la orden N° {ordenCaso}. Un caso lleva una sola.</p>}
        {!esOrden && <div className="au-pgrupo">
          <b className="au-pleg">Fecha de audiencia</b>
          {sinSenal && !originSlotId && <p className="au-aviso-linea">Sin señal · tus cupos apartados</p>}
          {otroDia && !yaTiene && bloqueDia}
          {yaTiene ? (
            <p className="au-aviso-linea">Este caso ya tiene audiencia: {textoAudienciaVigente(yaTiene)}</p>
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
          ) : !cupos.length && !otro ? (
            <p className="au-vacio-hoy">{sinSenal ? 'Sin señal y sin cupos apartados' : todos && todos.length ? 'Sin cupos para sugerir. Elige otro día.' : 'Sin cupos libres'}</p>
          ) : otro && !otro.cupos.length ? (
            <p className={puedeMano ? 'au-res-nota' : 'au-aviso-linea'}>Sin cupos libres ese día.
              {(otro.antes || otro.despues) && ' Los más cercanos: '}
              {[otro.antes, otro.despues].filter(Boolean).map(function (f) {
                return <button type="button" key={f} className="btn-neutro au-otro-ir"
                  onClick={function () { elegirOtroDia(isoAU(f)); }}>{_auDiaCorto(f)}</button>;
              })}</p>
          ) : cuposPorDia.map(function (g) {
            return (
              <div className="au-pdia" key={g.fecha}>
                {!otro && <p className="au-pdia-t">{_auMayus(_auFechaLarga(g.fecha))}</p>}
                {g.cupos.map(function (c) {
                  const on = elegido && elegido.idCupo === c.idCupo;
                  return (
                    <label className={'au-pcupo' + (on ? ' on' : '')} key={c.idCupo}>
                      <input type="radio" name="au-pcupo" checked={!!on} onChange={function () { setElegido(c); setManoHora(''); }} />
                      <span className="t"><b className="hr">{horaBonitaAudiencias(c.hora)}</b>
                        <span className="sus">{titleCaseNombre(c.sustanciador)}</span></span>
                    </label>
                  );
                })}
              </div>
            );
          })}
          {!otroDia && !yaTiene && bloqueDia}
          {mano && !yaTiene && (mano.noHabil ? <p className="au-aviso-linea">{mano.falta}</p> : (
            <div className="au-mano" role="group" aria-labelledby="au-mano-t">
              <p className="au-pdia-t" id="au-mano-t">Ponerla a mano</p>
              <div className="au-mano-c">
                <label>Hora
                  <select value={manoHora} onChange={function (e) { setManoHora(e.target.value); setElegido(null); }}>
                    <option value="">Elige</option>
                    {HORAS_AUDIENCIA_MANO.map(function (h) { const oc = manoSus && ocupadas.some(function (c) { return horaAudienciasMin(c.hora) === horaAudienciasMin(h) && procMismaPersona(c.sustanciador, manoSus); });
                      return <option key={h} value={h} disabled={!!oc}>{horaBonitaAudiencias(h) + (oc ? ' · ocupada' : '')}</option>; })}
                  </select>
                </label>
              </div>
              <div role="group" aria-label="Sustanciador"><span className="au-dec-sub">Sustanciador</span>
                <div className="au-chips-per">{PROC_SUSTANCIADORES.concat(PROC_SUSTANCIADORES_EVENTUALES).map(function (s) {
                  return <ChipAU key={s} on={manoSus === s} onClick={function () { if (manoSus !== s) { setManoSus(s); setElegido(null); } }}>{titleCaseNombre(s)}</ChipAU>; })}</div>
              </div>
              {ocupadas.length > 0 && <p className="au-res-nota">Ya hay ese día: {ocupadas.map(function (c) {
                return horaBonitaAudiencias(c.hora) + ' ' + titleCaseNombre(c.sustanciador).split(' ')[0]; }).join(' · ')}</p>}
              {manoHora && mano.falta && <p className="au-res-nota">{mano.falta}</p>}
            </div>
          ))}
        </div>}
        {error && <p className="au-perror">{error}</p>}
        {resumen && <p className="au-dec-resumen">{resumen}</p>}
        {/* La primera audiencia con menos de 3 días hábiles (2026-12-28, excepción del despacho). */}
        {resumen && puedeMano && !origen && pocosDiasParaCitar(pedido.fecha, hoyD) > 0 && (
          <p className="au-res-nota">{pocosDiasParaCitar(pedido.fecha, hoyD) === 1 ? 'Queda 1 día hábil para citar.' : 'Quedan 2 días hábiles para citar.'}</p>)}
        <button type="button" className="btn-principal au-preservar"
          disabled={!!falta || enviando}
          onClick={reservar} aria-busy={enviando || undefined}>{enviando ? (reprogramar ? 'Reprogramando…' : boton === 'Programar audiencia' ? 'Programando…' : 'Pidiendo…') : falta || boton}</button>
        {esOrden && <p className="au-res-nota au-noanula">El número queda a tu nombre y no se anula.</p>}
      </>)}
    </HojaAU>
  );
}

// Lo que ayuda a reconocer el caso de Procesos: a quién se cita y en qué quedó la última audiencia.
function DatosProcesoAU({ caso, sinUltima }) {
  const k = caso || {}, u = !sinUltima && k.ultima;
  return <>
    {k.persona && <span className="au-ficha-cit"><small>Accionado</small> {k.persona}</span>}
    {u && <span>Última audiencia: {u.fecha}{u.resultado ? ' · ' + u.resultado.toLowerCase() : u.vieja ? '' : ' · sin resultado'}</span>}
  </>;
}

// «Pedir cita» fuera de la pantalla de Audiencias: desde el «+», la ficha y el
// formulario. El inspector ya no tiene esa pestaña (arquitectura 2026-10-27,
// decisión 4). El aviso «Ya tiene cita» sale de la copia local de Audiencias si
// la hay; si no, lo da el servidor al reservar, con la fecha de la cita
// (2026-11-04: antes esta hoja leía la agenda entera cada vez que se abría).
// Sin señal, la hoja ofrece los cupos apartados.
function PedirCitaGlobal({ modo, usuario, casoInicial, origen, reprogramar, onCerrar, onReservada }) {
  const copia = useMemoAU(function () {
    const c = _auLeerCopia(hearingCacheKey(usuario)) || {};
    // Al reprogramar, el origen lo acaba de dar el servidor: la copia puede traer la que ya se movió.
    return { cupos: reprogramar ? [] : c.cupos || [], novedades: c.novedades || [] };
  }, []);
  return <PedirCitaHoja modo={modo} usuario={usuario} agenda={copia.cupos} novedades={copia.novedades} casoInicial={casoInicial} origen={origen || null}
    reprogramar={!!reprogramar} originSlotId={reprogramar ? origen.idCupo : undefined}
    onCerrar={onCerrar} onReservada={onReservada || function () {}} />;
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
  useRetenerCapa(enviando);
  const [error, setError] = useStateAU('');
  const [falloCupos, setFalloCupos] = useStateAU('');
  async function cargarCupos() {
    setCupos(null); setFalloCupos('');
    try {
      const r = await listarCuposAudiencias();
      setCupos((r.cupos || []).filter(function (c) { return c.idCupo !== cita.idCupo; }).slice(0, 8));
    } catch (e) {
      setCupos([]);
      setFalloCupos(e.message || 'sin respuesta');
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
        {cupos === null ? <p className="au-vacio-hoy" role="status"><span className="spinner-btn" aria-hidden="true" /> Consultando los cupos libres…</p>
          : falloCupos ? <ErrorCarga compacto titulo="No se pudieron leer los cupos libres." detalle={falloCupos} onReintentar={cargarCupos} />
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
      <button type="button" className="btn-principal au-preservar" disabled={!elegido || enviando} onClick={confirmar} aria-busy={enviando || undefined}>
        {enviando ? 'Reprogramando…' : 'Reprogramar'}
      </button>
    </HojaAU>
  );
}

// ── Hoja «Programar inspección» (2026-12-02) ─────────────
// Decretarla y programarla es un solo paso; se llama «Programar inspección» en toda la app (usuario, 2026-12-28).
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
// La carpeta escrita: manda la de la cita, como en la agenda y en Procesos (2026-12-30).
function _auExpedienteDe(cita, fila) { return (cita && cita.expediente !== 'NUEVO' && cita.expediente) || expedienteDe(fila) || ''; }
function useExpedienteCasoAU(cita, fila, usuario, activo) {
  const escrito = _auExpedienteDe(cita, fila);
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
      radicado: f['RADICADO'] || (cita && cita.radicado), ordenPolicia: ordenPoliciaDe(f) || (cita && cita.ordenPolicia),
      direccion: f['DIRECCION INFRACCION'] || f['DIRECCION'] || (cita && cita.direccion) });
  }, [datos, cita, fila]);
  if (!activo || escrito) return { estado: 'ok', carpeta: escrito };
  if (!busca) return { estado: 'falta', carpeta: '' };
  if (!datos) return { estado: 'cargando', carpeta: '' };
  if (datos.error) return { estado: 'error', carpeta: '', reintentar: releer };
  return { estado: carpeta ? 'ok' : 'falta', carpeta: carpeta === 'sí' ? '' : carpeta };
}

function DecretarHoja({ cita, fila, suyas, visitas, usuario, onCerrar, onListo, onSoloDecretar, soloProgramar }) {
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
  const [expediente, setExpediente] = useStateAU(_auExpedienteDe(cita, fila));
  const [enviando, setEnviando] = useStateAU(false);
  useRetenerCapa(enviando);
  const [error, setError] = useStateAU('');
  const [hecho, setHecho] = useStateAU(null);
  // Días bloqueados de la Agenda (2026-12-09): las fechas sugeridas los saltan.
  const [bloqueosAg, setBloqueosAg] = useStateAU([]);
  // Máximo de visitas por inspector y día (⚙ Reglas): la propuesta no ofrece a quien ya llegó.
  const [limiteAg, setLimiteAg] = useStateAU(0);
  useEffectAU(function () {
    listarInspectoresActivos().then(function (l) { setActivos(l || []); }).catch(function () { setActivos([]); });
    if (veTodasLasAudiencias(usuario)) leerConfigAgenda().then(function (c) { setBloqueosAg((c && c.bloqueos) || []); setLimiteAg(Number(c && c.visitasPorInspector) || 0); }).catch(function () { /* sin reglas: sin bloqueos */ });
  }, []);
  // `suyas`: Procesos ya sabe cuáles son las visitas de ese expediente.
  const delCaso = useMemoAU(function () { return suyas || visitasDelLugar(visitas, fila); }, [visitas, fila, suyas]);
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
  // El expediente se abre con el radicado de la audiencia, también antes de su día (2026-12-29).
  const hoyTxt = formatearFecha(_auHoy());
  const citaExp = cita && { radicado: cita.radicado || (fila && fila['RADICADO']) || '', fecha: cita.fecha, sustanciador: cita.sustanciador, citado: cita.citado,
    documentoCitado: cita.documentoCitado, direccion: cita.direccion, ordenPolicia: cita.ordenPolicia };
  const puedeAbrirExp = !!citaExp && puede('procesosGestionar', usuario) && esRadicadoDeCaso(citaExp.radicado) && !!parsearFecha(citaExp.fecha);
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
    <HojaAU titulo="Programar inspección" clase="au-pedir au-decretar" onCerrar={onCerrar}>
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
          <p className="au-cnota">Este caso no tiene expediente. Primero se crea, con su carpeta y N° de orden, y después se programa la inspección.
            {puedeAbrirExp ? '' : ' Se crea en Procesos.'}</p>
          {puedeAbrirExp && <button type="button" className="btn-principal au-preservar" aria-haspopup="dialog" onClick={function () { setAbrirExp(true); }}>Crear expediente</button>}
          {abrirExp && <AbrirExpedienteCitaPRC cita={citaExp} hoyTxt={hoyTxt} onCerrar={function () { setAbrirExp(false); }}
            onHecho={function () { setAbrirExp(false); }} />}
        </div>
      ) : !plan.puede ? (
        <>
          <p className="au-perror">{plan.motivo || 'Este caso no deja programar la inspección todavía.'}</p>
          {onSoloDecretar && <p className="au-sindoc">Se puede dejar en «Por programar» y ponerle fecha cuando se pueda.</p>}
          {onSoloDecretar && <button type="button" className="btn-neutro au-preservar" disabled={enviando}
            onClick={async function () {
              setEnviando(true); setError('');
              try { await onSoloDecretar(); } catch (e) { setError(e.message || 'No se pudo guardar.'); setEnviando(false); }
            }} aria-busy={enviando || undefined}>{enviando ? 'Enviando…' : 'Dejar en «Por programar»'}</button>}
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
            <input id="au-dec-exp" type="text" value={expediente} placeholder="Vacío si aún no tiene"
              onChange={function (e) { setExpediente(limpiarExpediente(e.target.value)); }} />
          </div>}
          {completo && (
            <p className="au-dec-resumen">{_auMayus(fechaLargaConAnio(fecha))} a las {horaLargaInspeccion(hora)}, con {titleCaseNombre(inspector)}.</p>
          )}
          {error && <p className="au-perror" role="alert">{error}</p>}
          <button type="button" className="btn-principal au-preservar" disabled={!completo || enviando} onClick={confirmar} aria-busy={enviando || undefined}>
            {enviando ? 'Programando…' : 'Programar inspección'}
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
// Procesos para «Ver proceso» en la cita: la descarga compartida (procesosRecientes, api.js), que es de quien
// inició la sesión y se vence con cada cambio.
function _auProcesosAsociables() { return procesosConVisitas(procesosRecientes()); }

// ── Resultado de la audiencia desde la cita (2026-12-21, decisión del usuario) ──
// El mismo resultado de Procesos (procPlan → guardarActuaciones), sobre la audiencia que anota esta
// cita (rec con su idCupo). `activo` = cargar el proceso (solo con permiso de verlo).
// estado: 'cargando' | 'error' | 'sinExpediente' | 'varios' | 'futura' | 'anotado' | 'pendiente'.
const AU_RESULTADOS = ['Se realizó', 'No compareció el citado', 'Cancelada', 'Reprogramada'];
const AU_RES_REPO = ['Confirma la decisión', 'Revoca la decisión', 'Modifica la decisión'];
const DEC_CLAVES_AU = procMEDIDAS.map(function (m) { return m[0]; }).concat(procSOLAS);
function useResultadoCitaAU(c, hoyTxt, activo) {
  const [datos, setDatos] = useStateAU(null);       // respuesta de listarProcesos, o {error}
  const [b, setB] = useStateAU({});
  const [vuelta, setVuelta] = useStateAU(0);
  const [elegido, setElegido] = useStateAU('');     // el expediente, cuando el caso está en varios
  const [entrada] = useStateAU(() => AppNav.actual());
  const borradorK = 'res_' + c.idCupo + (c.idAct || '');
  const vueltaRef = useRefAU(0), bRef = useRefAU(b);
  bRef.current = b;
  useEffectAU(function () { setElegido(''); }, [c.idCupo]);
  useEffectAU(function () {
    let vivo = true;
    // Lo diligenciado sin guardar vuelve al regresar a la pantalla; tras guardar, empieza de cero.
    const guardado = vueltaRef.current === vuelta && entrada.estado[borradorK];
    vueltaRef.current = vuelta;
    setDatos(null); setB(guardado || {});
    if (!activo) return undefined;
    _auProcesosAsociables().then(function (r) { if (vivo) setDatos(r || {}); })
      .catch(function (e) { if (vivo) setDatos({ error: e.message || 'No se pudo leer Procesos.' }); });
    return function () { vivo = false; };
  }, [c.idCupo, activo, vuelta]);
  const releyendo = activo && !datos && vuelta > 0;
  useEffectAU(function () { return releyendo ? avisosHaciendo.poner('Actualizando la cita…') : undefined; }, [releyendo]);
  useEffectAU(function () { entrada.estado[borradorK] = b; }, [b]);
  // «Elegir numerales» va a Procesos y vuelve con esto puesto; cualquier otra salida pregunta.
  useEffectAU(function () {
    return AppNav.guardar(function (destino) { return destino !== 'procesos' && Object.values(bRef.current).some(Boolean); });
  }, []);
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
    const vistas = procViews(datos, hoyD);
    // La que ya se sabe de qué expediente y actuación es no se busca por el caso.
    const fija = c.idProceso && c.idAct ? vistas.filter(function (v) { return v.id === c.idProceso; }) : null;
    const rel = fija ? { seguro: true, views: fija } : procRelacion(vistas)(c);
    if (!rel.seguro || !rel.views.length) return { estado: 'sinExpediente' };
    const vista = rel.views.length === 1 ? rel.views[0] : rel.views.find(function (v) { return v.id === elegido; });
    if (!vista) return { estado: 'varios', procs: rel.views };
    const rec = (vista.rec || []).find(function (r) { return r.tipo === 'Audiencia' && (fija ? r.id === c.idAct : r.idCupo === c.idCupo); });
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
    return Object.assign(base, { estado: procAudienciaVieja(c.fecha) ? 'vieja' : 'pendiente' });
  }, [datos, activo, c.idCupo, hoyTxt, elegido]);
  const k = function (s) { return 'a_' + (info.rec ? info.rec.id : '') + '_' + s; };
  const poner = function (s, v) { setB(function (p) { return Object.assign({}, p, { [k(s)]: v }); }); };
  const val = function (s) { return b[k(s)] || ''; };
  // La decisión que se tomó en esta audiencia (2026-12-23): las mismas claves «dec_…» de Procesos. Una
  // decisión ya guardada se corrige en Procesos, que pide el motivo.
  const puedeDecidir = !!info.rec && !(info.vista.decision || []).length && !info.vista.actaDecision &&
    (info.estado === 'pendiente' ? val('res') === 'Se realizó' : info.estado === 'anotado' && info.rec.resultado === 'Se realizó');
  const decide = puedeDecidir && b.dec_si === 'SI';
  const ponerDec = function (s, v) { setB(function (p) { return Object.assign({}, p, { ['dec_' + s]: v }); }); };
  const valDec = function (s) { return b['dec_' + s] || ''; };
  // El plan de Procesos con solo esta audiencia. → { faltas, nuevas, datos } o null.
  const plan = function () {
    if (info.estado === 'anotado' ? !decide : info.estado !== 'pendiente' || !val('res')) return null;
    const f = Object.assign({}, b);
    if (decide) f.dec_fecha = info.rec.fecha;   // la fecha de la decisión es la de la audiencia
    else Object.keys(f).forEach(function (x) { if (x.indexOf('dec_') === 0) delete f[x]; });
    delete f.dec_si;
    if (info.estado === 'pendiente' && val('res') === 'Se realizó') {
      if (!f[k('pre')]) f[k('pre')] = info.defSus;
      if (!f[k('sus')]) f[k('sus')] = info.defSus;
    }
    return procPlan(info.vista, f, hoyD);
  };
  // Guarda el resultado. → '' si quedó, o el error en palabras.
  async function guardar() {
    const p = plan();
    if (!p) return info.estado === 'anotado' ? 'Marca la decisión.' : 'Elige qué pasó en la audiencia.';
    if (decide && !DEC_CLAVES_AU.some(function (x) { return valDec(x) === '1'; })) return 'Marca qué se decidió.';
    if (p.faltas && p.faltas.length) return p.faltas[0].t;
    try {
      const r = await guardarActuaciones({ procesoId: info.vista.id, conocido: info.vista.conocido, nuevas: p.nuevas, datos: p.datos });
      if (r && r.conflicto) { setVuelta(function (n) { return n + 1; }); return r.error || 'Otra persona cambió este proceso. Revisa y vuelve a guardar.'; }
      if (!r || r.ok === false) return (r && r.error) || 'No se pudo guardar.';
      return '';
    } catch (e) {
      return e.message || 'No se pudo guardar.';
    }
  }
  return Object.assign({}, info, { sueltas: (datos && datos.personas && datos.personas['']) || null, val, poner, valDec, ponerDec, puedeDecidir, decide, plan, guardar, elegir: setElegido, recargar: function () { vencerProcesos(); setVuelta(function (n) { return n + 1; }); } });
}

// Qué se decidió en la audiencia: las medidas que permiten los numerales del proceso, o una de las que van solas.
function FormDecisionAU({ R, nombre, onNumerales }) {
  const medidas = procMedidasProceso(R.vista);
  const marcadas = medidas.concat(procSOLAS).filter(function (k) { return R.valDec(k) === '1'; });
  const casilla = function (k) {
    const por = procRazonDecision(marcadas, k), on = marcadas.indexOf(k) >= 0;
    return <label key={k} className={'au-res-op' + (on ? ' on' : '') + (por ? ' off' : '')} title={por || undefined}>
      <input type="checkbox" checked={on} disabled={!!por} onChange={function (e) { R.ponerDec(k, e.target.checked ? '1' : ''); }} />{procDEC[k]}</label>;
  };
  return (
    <div className="au-res au-dcs">
      {medidas.length > 0
        ? <fieldset><legend>Medidas <small>Se pueden marcar varias</small></legend><div className="au-res-ops">{medidas.map(casilla)}</div></fieldset>
        : <p className="au-res-nota">Para imponer una medida faltan los numerales del art. 135 en el proceso.
          {onNumerales && <> <button type="button" className="ct-enl" onClick={onNumerales}>Elegir numerales en Procesos</button></>}</p>}
      <fieldset><legend>{medidas.length > 0 ? 'O bien' : 'Decisión'}</legend><div className="au-res-ops">{procSOLAS.map(casilla)}</div></fieldset>
      {marcadas.indexOf('multa') >= 0 && <label className="au-res-campo">Valor de la multa
        <input type="text" inputMode="numeric" placeholder="$" value={R.valDec('valor')} onChange={function (e) { R.ponerDec('valor', e.target.value); }} /></label>}
      {marcadas.indexOf('abstiene') >= 0 && <label className="au-res-campo">Por qué se abstiene
        <select value={R.valDec('mot')} onChange={function (e) { R.ponerDec('mot', e.target.value); }}>
          <option value="">Elegir…</option>{procMOTIVOS_ABSTENCION.map(function (s) { return <option key={s}>{s}</option>; })}</select></label>}
      {marcadas.indexOf('abstiene') >= 0 && R.valDec('mot') === 'Otro' && <label className="au-res-campo">¿Cuál?
        <input type="text" value={R.valDec('otro')} onChange={function (e) { R.ponerDec('otro', e.target.value); }} /></label>}
    </div>
  );
}

// El formulario del resultado (las mismas opciones de Procesos). `opciones` limita las de arriba.
// `conDecision`: además pregunta si en la audiencia se tomó la decisión.
function FormResultadoAU({ R, opciones, nombre, conDecision, onNumerales }) {
  const res = R.val('res');
  const ops = opciones || AU_RESULTADOS;
  return (
    <div className="au-res" data-sin-aviso="">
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
      {conDecision && R.puedeDecidir && (
        <fieldset className="au-dcs-preg"><legend>¿Se tomó la decisión en esta audiencia?</legend>
          <div className="au-res-ops">{[['', 'No'], ['SI', 'Sí']].map(function (o) {
            const on = (R.decide ? 'SI' : '') === o[0];
            return <label key={o[1]} className={'au-res-op' + (on ? ' on' : '')}>
              <input type="radio" name={nombre + '-dec'} checked={on} onChange={function () { R.ponerDec('si', o[0]); }} />{o[1]}</label>;
          })}</div>
          {R.decide && <FormDecisionAU R={R} onNumerales={onNumerales} />}
        </fieldset>
      )}
      {(res === 'Reprogramada' || res === 'Cancelada') && (
        <label className="au-res-campo">Motivo (opcional)
          <input type="text" value={R.val('mot')} onChange={function (e) { R.poner('mot', e.target.value); }} /></label>
      )}
      {res === 'No compareció el citado' && <p className="au-res-nota">Si es la primera citación, el citado tiene 3 días hábiles para justificar su ausencia.</p>}
    </div>
  );
}

// El caso está en varios expedientes (radicado repetido en Procesos): quien anota dice en cuál va. Al
// guardar, la audiencia queda ligada a ese y deja de salir en los demás.
function ElegirProcesoAU({ R }) {
  return (
    <div className="au-res" data-sin-aviso="">
      <p className="au-res-nota">Este caso está en {R.procs.length} expedientes. ¿A cuál corresponde la audiencia?</p>
      <div className="au-res-ops" role="group" aria-label="Expediente de la audiencia">
        {R.procs.map(function (v) {
          return <button type="button" key={v.id} className="btn-neutro" onClick={function () { R.elegir(v.id); }}>{[procTitulo(v), v.dir, v.estado].filter(Boolean).join(' · ')}</button>;
        })}
      </div>
    </div>
  );
}

// El resultado ya anotado, en un renglón.
function ResultadoAnotadoAU({ rec }) {
  return <div className="au-res-hecho"><span className="pt" aria-hidden="true"></span>
    <div><b>{rec.resultado}</b>{rec.detalle && <small>{_auMayus(String(rec.detalle).replace(/^.*?Resultado: [^·]*·?\s*/i, ''))}</small>}</div></div>;
}

// Accionado y accionante de la cita (2026-12-29, pedido del usuario): sin reabrir la visita ni ir al Sheet.
function EditarPersonasAU({ cita, inicial, onCerrar, onGuardado }) {
  const [f, setF] = useStateAU({ accionado: inicial.accionado, documento: inicial.documento, accionante: inicial.accionante || '' });
  const [enviando, setEnviando] = useStateAU(false);
  useRetenerCapa(enviando);
  const [error, setError] = useStateAU('');
  // Desde «Registrar» se entra directo al accionante (la hoja pone antes el foco en la ×).
  useEffectAU(() => { const q = inicial.enfoca && document.getElementById('au-ed-accionante'); if (q) q.focus(); }, []);
  const x = cambiosPersonasCita(cita, inicial, f);
  const campo = (k, rotulo, mas) => <label className="au-res-campo"><span>{rotulo}</span>
    <input type="text" autoComplete="off" maxLength={160} value={f[k]} onChange={e => { setError(''); setF({ ...f, [k]: e.target.value }); }} {...mas} /></label>;
  async function guardar(e) {
    e.preventDefault();
    if (enviando || (!x.cambios && !x.error)) return;
    if (x.error) { setError(x.error); return; }
    setEnviando(true); setError('');
    try {
      const r = await editarPersonasCita({ idCupo: cita.idCupo, radicado: cita.radicado || '', direccion: cita.direccion || '', ...x.cambios });
      if (r && r.ok) { onGuardado(r); return; }
      setError((r && r.error) || 'No se pudo guardar.');
    } catch (err) { setError(err.message || 'No se pudo guardar.'); }
    setEnviando(false);
  }
  return (
    <HojaAU titulo="Editar personas" clase="au-pedir dc-hoja" onCerrar={onCerrar}>
      <form onSubmit={guardar}>
        <fieldset className="au-pgrupo" disabled={enviando}><legend>Accionado</legend>
          {campo('accionado', 'Nombre')}
          {campo('documento', 'Cédula (opcional)', { inputMode: 'numeric' })}
          {cita.atendio && !cita.citado && !f.accionado.trim() && <button type="button" className="btn-neutro"
            onClick={() => { setError(''); setF({ ...f, accionado: nombrePropio(cita.atendio), documento: cita.documentoAtendio || '' }); }}>Es quien atendió: {nombrePropio(cita.atendio)}</button>}</fieldset>
        {inicial.accionante !== null && <fieldset className="au-pgrupo" disabled={enviando}><legend>Accionante</legend>
          {campo('accionante', 'Nombre', { id: 'au-ed-accionante' })}</fieldset>}
        <p className="au-res-nota">{cita.sinVisita ? '' : 'También cambia en la visita. '}El acta y las citaciones ya hechas quedan como están.</p>
        {error && <p className="au-perror" role="alert">{error}</p>}
        <button type="submit" className="btn-principal au-preservar" disabled={enviando || (!x.cambios && !x.error)} aria-busy={enviando || undefined}>{enviando ? 'Guardando…' : 'Guardar'}</button>
      </form>
    </HojaAU>
  );
}

function CitaHoja({ usuario, onNavegar, cita, observaciones, hoyTxt, canManageSlots, ocupado, onCerrar, onVerVisita, abriendoVisita, onLiberar, onDecretar, inspeccion, onReprogramada, fila, comoPanel, onNuevaAudiencia, onPersonas }) {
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
      const views = procViews(r, parsearFecha(hoyTxt));
      const rel = c.idProceso ? { seguro: true, views: views.filter(v => v.id === c.idProceso) } : procRelacion(views)(c);
      if (active) setMatches(rel.seguro ? rel.views : []);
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
    pqr: linkPdfRadicado(fila),
    acta: c.linkActa || (fila && (fila['LINK_PDF_ACTA'] || fila['LINK_XLSX_ACTA'])) || '',
    informe: c.linkInforme || (fila && fila['LINK_DOCX_INFORME']) || '',
    orden: (fila && fila['LINK_ORDEN_POLICIA']) || ''
  };
  const Marco = comoPanel ? PanelCitaAU : HojaAU;
  const casoC = _auCasoConVisita({ radicado: c.radicado, ordenPolicia: c.ordenPolicia, direccion: c.direccion,
    expediente: c.expediente }, fila);
  const refCita = !c.manual && c.idCupo ? { idCupo: c.idCupo } : { radicado: c.radicado || '', ordenPolicia: c.ordenPolicia || '', direccion: c.direccion || '' };
  const listaDocs = [['PQR', docs.pqr], ['Acta de visita', docs.acta], ['Informe', docs.informe], ['Orden', docs.orden]].filter(function (d) { return d[1]; });
  const prog = onDecretar && !c.sinVisita && inspeccion && inspeccion.programada;
  // Proceso y resultado en la cita (2026-12-21): el resumen del expediente y el resultado de la
  // audiencia se anotan aquí mismo (el mismo registro de Procesos).
  const verProc = !!onNavegar && puede('procesosVer', usuario);
  const anota = verProc && puede('procesosGestionar', usuario);
  // Con la pestaña Procesos quitada el resultado se anota igual, pero no se ofrece ir allá.
  const irProc = verProc && screenAccess(usuario).procesos;
  const R = useResultadoCitaAU(c, hoyTxt, verProc && (!c.manual ? !!c.idCupo : !!(c.idProceso && c.idAct)));
  const [resError, setResError] = useStateAU('');
  const [resGuardando, setResGuardando] = useStateAU(false);
  const retenida = useRetenerCapa(resGuardando);
  const [abrirExp, setAbrirExp] = useStateAU(false);
  const [expTxt, setExpTxt] = useStateAU('');
  const [editaPer, setEditaPer] = useStateAU(null);   // con qué abrió «Editar»
  // También antes del día de la audiencia (2026-12-29, decisión del usuario).
  const puedeAbrirExp = anota && !!dC && !!dH && esRadicadoDeCaso(c.radicado);
  async function guardarResultado() {
    setResGuardando(true); setResError('');
    const e = await R.guardar();
    setResGuardando(false);
    if (e) setResError(e);
  }
  const irNumerales = irProc ? function () { onNavegar('procesos', R.vista.id); } : null;
  const suelto = c.sinVisita ? accionanteSuelto(R.sueltas, c) : '';
  const acc = accionanteAudiencia(fila, R.vista, usuario, suelto);
  // El resultado de esta misma cita no se avisa: su formulario está aquí.
  const aviso = R.vista ? (procSortedAlerts(R.vista, dH) || []).filter(function (a) { return !(a.id && R.rec && a.id === R.rec.id); })[0] : null;
  const anotado = R.estado === 'anotado' && R.rec;
  const realizada = anotado && R.rec.resultado === 'Se realizó';
  // También la que vino del Excel o se anotó en la visita (2026-12-23), si ya pasó: no tiene cupo que reemplazar.
  const puedeNueva = !!onNuevaAudiencia && (c.manual ? pasada : !!c.idCupo) && !!(c.radicado || c.ordenPolicia);
  const btnNueva = puedeNueva && <button type="button" className="ct-acc" onClick={function () { onNuevaAudiencia(c, R.vista, anota, expediente); }}>
    {Icon.Audiencia({ size: 18 })}<span>Programar nueva audiencia</span>{Icon.ChevronRight({ size: 16 })}</button>;
  const btnDecretar = onDecretar && !c.sinVisita && !prog && (
    <button type="button" className="ct-acc" disabled={decreto === 'enviando'} aria-busy={decreto === 'enviando' || undefined} onClick={decretar}>
      {Icon.Pin({ size: 18 })}<span>{decreto === 'enviando' ? 'Abriendo…' : 'Programar inspección'}</span>{Icon.ChevronRight({ size: 16 })}
    </button>);
  // El expediente se dice una vez; la carpeta de Procesos solo aparte si es otro número.
  const proc = R.vista || (matches.length === 1 ? matches[0] : null);
  const carpeta = String((proc && proc.carpeta) || '').trim();
  const expediente = String(casoC.expediente || '').trim() || carpeta;
  const idCaso = casoC.radicado || (casoC.ordenPolicia ? 'Orden ' + casoC.ordenPolicia : '');
  const numOrden = (R.vista && R.vista.numOrden) || (!casoC.radicado && casoC.direccion && casoC.ordenPolicia) || '';
  // El barrio no se repite si la dirección ya lo trae escrito.
  const barrio = casoC.barrio && normNombreAudiencias(casoC.direccion).indexOf(normNombreAudiencias(casoC.barrio)) < 0 ? nombrePropio(casoC.barrio) : '';
  const futura = !!(dC && dH && dC > dH);
  const esHoy = !!(dC && dH && !pasada && !futura);
  const doc = String(c.documentoCitado || '').trim();
  const editable = anota && !!onPersonas && !c.manual && !!c.idCupo && esRadicadoDeCaso(c.radicado);
  const personas = editable ? personasCitaInicial(c, fila, R.vista, usuario, suelto) : null;
  // Sin haber leído Procesos no se sabe si ya tiene accionante: por ahora solo se edita el accionado.
  if (personas && c.sinVisita && ['cargando', 'error'].indexOf(R.estado) >= 0) personas.accionante = null;
  const infractor = R.vista && R.vista.infractor !== '—' ? nombrePropio(R.vista.infractor) : '';
  // Atendió la visita, pero no se le dejó citación: no es el accionado hasta que alguien lo confirme (2026-12-30).
  const atendio = !c.citado && !infractor ? nombrePropio(c.atendio || '') : '';
  // El resumen y el acta de esta audiencia. El acta, desde que tiene resultado anotado en Procesos (la vieja no lo necesita).
  const idResumen = idObservacionHoja({ tipo: 'cita', cupo: c.manual ? null : c, idAct: c.idAct, caso: c, fecha: c.fecha, fila }, fila);
  const acta = c.idAct ? { id: c.idAct, proceso: c.idProceso, enlace: c.enlace, fecha: c.fecha }
    : anotado || (R.estado === 'vieja' && !R.rec.deAgenda) ? { id: R.rec.id, proceso: R.vista.id, enlace: R.rec.enlace, fecha: R.rec.fecha } : null;
  return (
    <Marco titulo="Cita" clase="au-cita ct ds" onCerrar={function () { if (!retenida.current) onCerrar(); }}
      cabeza={<>
        <p className="ct-fecha">{esHoy && <span className="ct-hoy">Hoy</span>}{_auMayus(_auFechaLarga(c.fecha))}</p>
        {c.hora && <p className="ct-hora">{horaBonitaAudiencias(c.hora)}
          {pasada && ['futura', 'vieja', 'sinExpediente', 'varios', 'error'].indexOf(R.estado) >= 0 && <small>Ya pasó</small>}</p>}
      </>}>
      {c.sustanciador && <p className="ct-sus"><span>Sustanciador</span> <b>{nombrePropio(c.sustanciador)}</b></p>}

      <section className="ct-caso" aria-label="Caso">
        <div className="ct-lugar">
          <div><b>{casoC.direccion || idCaso || 'Caso sin datos'}</b>{barrio && <span>{barrio}</span>}</div>
          {!c.sinVisita && <button type="button" className="ct-enl" disabled={!!abriendoVisita} onClick={onVerVisita} aria-busy={abriendoVisita || undefined}>{abriendoVisita ? 'Abriendo…' : 'Ver visita'}</button>}
        </div>
        <dl className="ct-datos">
          {(c.citado || infractor || atendio || editable) && <div className="per"><dt>{atendio ? 'Atendió' : 'Accionado'}</dt><dd>{c.citado || infractor || atendio || 'Sin registrar'}{doc && <small>{_auDocTxt(c)}</small>}{atendio && <small>Accionado por confirmar</small>}</dd>
            {editable && <button type="button" className="ct-enl" aria-haspopup="dialog" aria-label="Editar accionado y accionante"
              onClick={() => setEditaPer(personas)}>Editar</button>}</div>}
          {acc ? <div className="per"><dt>Accionante</dt><dd>{acc}</dd></div>
            : personas && personas.accionante !== null && <div className="per"><dt>Accionante</dt><dd>Sin registrar</dd>
              <button type="button" className="ct-enl" aria-haspopup="dialog" aria-label="Registrar el accionante" onClick={() => setEditaPer({ ...personas, enfoca: 'accionante' })}>Registrar</button></div>}
          <div className={c.citado || infractor || atendio || acc ? 'sep' : ''}><dt>Expediente</dt><dd>{expediente || 'Sin expediente'}</dd>
            {irProc && matches.length === 1 && <button type="button" className="ct-enl" onClick={() => onNavegar('procesos', matches[0].id)}>Ver proceso</button>}</div>
          {carpeta && carpeta !== expediente && <div><dt>Carpeta</dt><dd>{carpeta}</dd></div>}
          {irProc && matches.length > 1 && <div><dt>Proceso</dt><dd><select className="ct-sel" aria-label="Ver proceso" value="" onChange={e => onNavegar('procesos', e.target.value)}>
            <option value="" disabled>Ver proceso…</option>
            {matches.map(p => <option key={p.id} value={p.id}>{[procTitulo(p), p.dir || p.rad].filter(Boolean).join(' · ')}</option>)}
          </select></dd></div>}
          {numOrden && <div><dt>N° de orden</dt><dd>{numOrden}</dd></div>}
          {casoC.radicado && casoC.direccion && <div><dt>Radicado</dt><dd>{casoC.radicado}{casoC.fechaRad && <small className="enl"> · {casoC.fechaRad}</small>}</dd></div>}
        </dl>
        {c.nota && <p className="ct-nota">{c.nota}</p>}
        {R.estado === 'sinExpediente' && verProc && !c.manual && c.idCupo && expediente && (
          <p className="ct-nota">No se encontró su proceso.</p>
        )}
        {R.estado === 'error' && <p className="ct-nota" role="alert">No se pudo leer Procesos. <button type="button" className="ct-enl" onClick={R.recargar}>Reintentar</button></p>}
      </section>

      {R.estado === 'sinExpediente' && verProc && !c.manual && c.idCupo && puedeAbrirExp &&
        <button type="button" className={(futura ? 'btn-neutro' : 'btn-principal') + ' ct-lleno'} aria-haspopup="dialog" onClick={function () { setAbrirExp(true); }}>Crear expediente</button>}
      {expTxt && <p className="ct-hecho" role="status">{expTxt}</p>}
      {editaPer && <EditarPersonasAU cita={c} inicial={editaPer} onCerrar={() => setEditaPer(null)}
        onGuardado={r => { setEditaPer(null); setExpTxt(['Datos corregidos.', r.aviso].filter(Boolean).join(' ')); onPersonas(r, c.idCupo); }} />}
      {abrirExp && <AbrirExpedienteCitaPRC cita={c} hoyTxt={hoyTxt} onCerrar={function () { setAbrirExp(false); }}
        onHecho={function (txt) { setAbrirExp(false); setExpTxt(txt); }} />}

      {R.estado === 'varios' && !futura && !procAudienciaVieja(c.fecha) && <section className="ct-bloque" aria-label="Expediente"><ElegirProcesoAU R={R} /></section>}
      {R.estado === 'pendiente' && anota && (
        <section className="ct-bloque" aria-label="Resultado de la audiencia">
          <h3>¿Qué pasó en la audiencia?</h3>
          <FormResultadoAU R={R} nombre={'au-res-' + c.idCupo} conDecision onNumerales={irNumerales} />
          {resError && <p className="au-perror" role="alert">{resError}</p>}
          {/* El botón sale al elegir: apagado no decía nada y pesaba más que las opciones. */}
          {R.val('res') && <button type="button" className="btn-principal ct-lleno" disabled={resGuardando}
            onClick={guardarResultado} aria-busy={resGuardando || undefined}>{resGuardando ? 'Guardando…' : R.decide ? 'Guardar resultado y decisión' : 'Guardar resultado'}</button>}
        </section>
      )}
      {anotado && (
        <section className="ct-bloque" aria-label="Resultado de la audiencia">
          <h3>Resultado</h3>
          <ResultadoAnotadoAU rec={R.rec} />
          {realizada && R.vista.decision.length > 0 && <p className="ct-dec">
            <b>{procAudienciaDecidio(R.vista, R.rec) ? 'Decisión en esta audiencia' : 'Decisión' + (R.vista.fechaDec ? ' del ' + R.vista.fechaDec : '')}</b>
            {procTextoDec(R.vista)}{R.vista.valorMulta ? ' · multa de ' + R.vista.valorMulta : ''}</p>}
          {anota && R.puedeDecidir && !R.decide && <button type="button" className="btn-principal ct-lleno"
            onClick={function () { setResError(''); R.ponerDec('si', 'SI'); }}>Anotar la decisión</button>}
        </section>
      )}
      {anotado && anota && R.decide && (
        <section className="ct-bloque" aria-label="Decisión tomada en esta audiencia">
          <h3>¿Qué se decidió en esta audiencia?</h3>
          <FormDecisionAU R={R} onNumerales={irNumerales} />
          {resError && <p className="au-perror" role="alert">{resError}</p>}
          <button type="button" className="btn-principal ct-lleno" disabled={resGuardando} onClick={guardarResultado} aria-busy={resGuardando || undefined}>{resGuardando ? 'Guardando…' : 'Guardar la decisión'}</button>
          <button type="button" className="ct-enl" disabled={resGuardando} onClick={function () { setResError(''); R.ponerDec('si', ''); }}>Cancelar</button>
        </section>
      )}
      {aviso && <div className={'ct-aviso' + (aviso.c === 'rojo' ? ' urg' : '')}><p>{aviso.largo}</p>
        {anota && irProc && aviso.accion && <button type="button" className="ct-enl" onClick={function () { onNavegar('procesos', R.vista.id); }}>
          {aviso.tipo === 'audienciaSinResultado' ? 'Anotar resultado' : aviso.accion}</button>}</div>}

      {verProc && (!futura || (observaciones && observaciones[idResumen])) && <section className="ct-bloque" aria-label="Resumen y acta">
        <ResumenActaRA key={idResumen} titulo={acta ? 'Resumen y acta' : 'Resumen'} idResumen={idResumen}
          radicado={(fila && fila['RADICADO']) || c.radicado || ''} resumen={observaciones && observaciones[idResumen]} acta={acta} /></section>}
      {listaDocs.length > 0 && (
        <section className="ct-bloque" aria-label="Documentos">
          <h3>Documentos</h3>
          <div className="ct-docs">{listaDocs.map(function (d) {
            return <a key={d[0]} href={d[1]} target="_blank" rel="noopener noreferrer">{Icon.File({ size: 16 })}{d[0]}</a>;
          })}</div>
        </section>
      )}
      {prog && <section className="ct-bloque" aria-label="Inspección al lugar"><h3>Inspección al lugar</h3>
        <p className="ct-insp">{_auInspTxt(inspeccion.programada).replace(/^Inspección: /, '')}</p></section>}
      {/* Citaciones y orden preventiva de esta audiencia (2026-12-28). */}
      {!pasada && (c.radicado || c.ordenPolicia) && <section className="ct-bloque dc-cita" aria-label="Citaciones">
        <CitacionesDC key={c.idCupo || c.idAct} refCaso={refCita} activo puedeCitar={puede('pedirCita', usuario)}
          boton={function (abrir) { return <div className="ct-accs"><button type="button" className="ct-acc" aria-haspopup="dialog" onClick={abrir}>
            {Icon.File({ size: 18 })}<span>Generar citación</span>{Icon.ChevronRight({ size: 16 })}</button></div>; }} /></section>}
      {/* «Programar nueva audiencia» (2026-12-21) es la única forma de dar la siguiente, en cualquier momento. */}
      {(btnNueva || btnDecretar) && <div className="ct-accs">{btnNueva}{btnDecretar}</div>}
      {decreto && decreto !== 'enviando' && <p className="au-perror" role="alert">{decreto}</p>}
      {!c.manual && (
        <div className="ct-pie">
          <span>{!/^importaci[oó]n$/i.test(String(c.reservadoPor || '').trim()) && 'Pedida por ' + nombrePropio(c.reservadoPor || '') + (c.reservadoEn ? ' · ' + String(c.reservadoEn).slice(0, 10) : '')}</span>
          {canManageSlots && !pasada && <button type="button" className="ct-enl" disabled={ocupado} onClick={onLiberar}
            title="Borra la cita sin dejar rastro">Liberar: se pidió por error</button>}
        </div>
      )}
    </Marco>
  );
}

// La cita al lado de la tabla (Programación ≥1200): mismo contenido que la
// hoja, sin tapar la tabla; Esc o × la cierran.
function PanelCitaAU({ titulo, cabeza, onCerrar, children }) {
  const ref = useRefAU(null);
  const [previo] = useStateAU(() => document.activeElement);   // la fila tocada: recupera el foco al cerrar
  useEffectAU(function () {
    const el = ref.current;
    if (el) el.focus();
    function tecla(e) { if (e.key === 'Escape' && !e.defaultPrevented && !AppNav.hayCapa()) onCerrar(); }
    document.addEventListener('keydown', tecla);
    return function () {
      document.removeEventListener('keydown', tecla);
      if (previo && previo.isConnected) previo.focus({ preventScroll: true });
    };
  }, []);
  return (
    <aside ref={ref} className="ph-panel au-cita ct ds" tabIndex={-1} aria-label={titulo}>
      <div className="au-hoj-cab">
        <div className="t">{cabeza || <b>{titulo}</b>}</div>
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
  POR_APARTAR: { texto: 'Sin habilitar' },
  RESERVADO:   { texto: 'Agendado' },
  LIBRE:       { texto: 'Libre' },
  BLOQUEADO:   { texto: 'Bloqueado' },
};

function _auPluralCupo(n) { return n === 1 ? 'cupo' : 'cupos'; }

// 'yyyy-mm-dd' del input date → 'dd/mm/yyyy' de la BD.
function _auIsoADdmmaaaa(iso) {
  return String(iso || '').split('-').reverse().join('/');
}

// Hoja «Agregar cupos»: rango, días, horas y sustanciadores, con la vista
// previa calculada en el cliente (previsualizarCupos, utils.js).
function AgregarCuposHoja({ existentes, sustanciadores, hoy, onCerrar, onListo }) {
  const [desde, setDesde] = useStateAU('');
  const [hasta, setHasta] = useStateAU('');
  const [dias, setDias] = useStateAU({ 1: true, 2: true, 3: true, 4: true });   // de lunes a jueves; el viernes se marca si hace falta
  const [horas, setHoras] = useStateAU({ '9:00AM': true, '2:00PM': true });
  const [otra, setOtra] = useStateAU(false);
  const [otraHora, setOtraHora] = useStateAU('10:30');
  const [susts, setSusts] = useStateAU(null);   // null = todos marcados
  const [enviando, setEnviando] = useStateAU(false);
  useRetenerCapa(enviando);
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
    <HojaAU titulo="Agregar cupos" clase="au-hoj-cp" onCerrar={onCerrar}>
      {/* Las dos fechas van juntas en dos columnas (una en celular chico). */}
      <div className="au-hoj-cp-fechas">
        <div className="au-hoj-cp-campo">
          <label htmlFor="au-cl-desde">Desde</label>
          <input id="au-cl-desde" type="date" value={desde} onChange={function (e) { setDesde(e.target.value); }} />
        </div>
        <div className="au-hoj-cp-campo">
          <label htmlFor="au-cl-hasta">Hasta</label>
          <input id="au-cl-hasta" type="date" value={hasta} onChange={function (e) { setHasta(e.target.value); }} />
        </div>
      </div>
      <div className="au-hoj-cp-campo">
        <span>Días de la semana</span>
        <div className="au-hoj-cp-chips">
          {[[1, 'L'], [2, 'M'], [3, 'X'], [4, 'J'], [5, 'V']].map(function (p) {
            return <ChipAU key={'dia' + p[0]} on={!!dias[p[0]]} onClick={function () { alternar(setDias, p[0]); }}>{p[1]}</ChipAU>;
          })}
        </div>
      </div>
      <div className="au-hoj-cp-campo">
        <span>Horas</span>
        <div className="au-hoj-cp-chips">
          {[['9:00AM', '9:00 a. m.'], ['2:00PM', '2:00 p. m.']].map(function (p) {
            return <ChipAU key={'hora' + p[0]} on={!!horas[p[0]]} onClick={function () { alternar(setHoras, p[0]); }}>{p[1]}</ChipAU>;
          })}
          <ChipAU on={otra} onClick={function () { setOtra(!otra); }}>Otra hora</ChipAU>
        </div>
      </div>
      {otra && (
        <div className="au-hoj-cp-campo">
          <label htmlFor="au-cl-otra">Hora nueva</label>
          <input id="au-cl-otra" type="time" value={otraHora} onChange={function (e) { setOtraHora(e.target.value); }} />
        </div>
      )}
      <div className="au-hoj-cp-campo">
        <span>Sustanciadores</span>
        <div className="au-hoj-cp-chips">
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
      <div className="au-hoj-cp-pre">
        {incompleto ? (
          // Falta un dato, no es un error: la guía va en gris hasta que se completa.
          <p className="au-hoj-cp-aviso">{problema}</p>
        ) : exceso ? (
          <p className="au-hoj-cp-err">{exceso}</p>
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
      {error && <p className="au-hoj-cp-err">{error}</p>}
      {/* Pie: «Cancelar» a la izquierda de la acción llena; en celular queda fijo abajo. */}
      <div className="au-hoj-cp-pie">
        <button type="button" className="btn-neutro btn-chico" disabled={enviando} onClick={onCerrar}>Cancelar</button>
        <button type="button" className="btn-principal btn-chico"
          disabled={incompleto || !!exceso || !prev.crear.length || enviando} onClick={confirmar} aria-busy={enviando || undefined}>
          {enviando ? 'Creando…' : (incompleto ? 'Crear cupos' : 'Crear ' + prev.crear.length + ' ' + _auPluralCupo(prev.crear.length))}
        </button>
      </div>
    </HojaAU>
  );
}

var _AU_MOTIVOS_BLOQUEO = ['Vacaciones', 'Comisión', 'Capacitación', 'Festivo local'];

// Hoja «Bloquear» (una sola para los dos casos): los cupos elegidos
// (bloquearCuposAudiencias) o, con `fecha`, el día entero para todos los
// sustanciadores (novedad TODOS/DIA). Motivo obligatorio y aviso de las
// citaciones que caen ahí: no se cancelan.
// `sinBloquear`: los marcados que no se pueden bloquear (sin habilitar): se dice
// cuántos en vez de mandarlos y que el servidor los rechace en silencio.
function BloquearHoja({ cupos, fecha, citados, sinBloquear, onCerrar, onListo }) {
  const [motivo, setMotivo] = useStateAU('');
  const [enviando, setEnviando] = useStateAU(false);
  useRetenerCapa(enviando);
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
    <HojaAU titulo={deDia ? 'Bloquear el día' : 'Bloquear'} clase="au-hoj-cp" onCerrar={onCerrar}>
      {nada ? <p className="au-hoj-cp-info">No hay cupos por bloquear en esa selección{sinBloquear ? ' (los que están sin habilitar no se bloquean)' : ''}.</p> : (<>
        {deDia ? <p className="au-hoj-cp-info"><b>{_auMayus(_auFechaLarga(fecha))}</b></p> : (<>
          <p className="au-hoj-cp-info">Se bloquean <b>{cupos.length}</b> {_auPluralCupo(cupos.length)}:</p>
          <div className="au-hoj-cp-lineas">
            {cupos.map(function (c) {
              return <div key={c.idCupo}>{c.fecha} · {horaBonitaAudiencias(c.hora)} · {titleCaseNombre(c.sustanciador)}</div>;
            })}
          </div>
        </>)}
        {citados.length > 0 && (
          <p className="au-hoj-cp-err"><b>{citados.length} citaci{citados.length === 1 ? 'ón cae' : 'ones caen'} en {deDia ? 'ese día' : 'esos días'}.</b> No se cancelan.</p>
        )}
        {sinBloquear > 0 && (
          <p className="au-hoj-cp-info">{sinBloquear} sin habilitar no se {sinBloquear === 1 ? 'bloquea' : 'bloquean'}: habilítalos o elimínalos.</p>
        )}
        <div className="au-hoj-cp-campo">
          <span>Motivo (obligatorio)</span>
          <div className="au-hoj-cp-chips">
            {_AU_MOTIVOS_BLOQUEO.map(function (m) {
              return <ChipAU key={m} on={motivo === m} onClick={function () { setMotivo(m); }}>{m}</ChipAU>;
            })}
          </div>
          <input type="text" placeholder="Escribe el motivo" aria-label="Motivo" value={motivo}
            onChange={function (e) { setMotivo(e.target.value); }} />
        </div>
        {error && <p className="au-hoj-cp-err">{error}</p>}
      </>)}
      <div className="au-hoj-cp-pie">
        <button type="button" className="btn-neutro btn-chico" disabled={enviando} onClick={onCerrar}>Cancelar</button>
        {!nada && (
          <button type="button" className="btn-principal btn-chico" disabled={!motivo.trim() || enviando} onClick={confirmar} aria-busy={enviando || undefined}>
            {enviando ? 'Bloqueando…' : 'Bloquear'}
          </button>
        )}
      </div>
    </HojaAU>
  );
}

// Hoja «Eliminar»: confirma.
function EliminarCuposHoja({ cupos, onCerrar, onListo }) {
  const [enviando, setEnviando] = useStateAU(false);
  useRetenerCapa(enviando);
  const [error, setError] = useStateAU('');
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
  return (
    <HojaAU titulo={cupos.length > 1 ? 'Eliminar cupos' : 'Eliminar cupo'} clase="au-hoj-cp" onCerrar={onCerrar}>
      <p className="au-hoj-cp-info">{cupos.length > 1 ? 'Los turnos dejan de existir.' : 'El turno deja de existir.'}</p>
      <div className="au-hoj-cp-lineas">
        {cupos.map(function (c) {
          return <div key={c.idCupo}>{c.fecha} · {horaBonitaAudiencias(c.hora)} · {titleCaseNombre(c.sustanciador)}</div>;
        })}
      </div>
      {error && <p className="au-hoj-cp-err">{error}</p>}
      <div className="au-hoj-cp-pie">
        <button type="button" className="btn-neutro btn-chico" disabled={enviando} onClick={onCerrar}>Cancelar</button>
        <button type="button" className="btn-principal btn-chico" disabled={enviando} onClick={confirmar} aria-busy={enviando || undefined}>
          {enviando ? 'Eliminando…' : 'Eliminar'}
        </button>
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
  // Una opción entre pocas, a la vista (la primera viene elegida).
  const opciones = function (rotulo, nombre, lista) {
    return (
      <fieldset className="au-hoj-nov-op"><legend>{rotulo}</legend>
        {lista.map(function (o, i) {
          return <label key={o[0]}><input type="radio" name={nombre} value={o[0]} defaultChecked={i === 0} /><span>{o[1]}</span></label>;
        })}</fieldset>
    );
  };

  return (
    <HojaAU titulo="Días sin audiencias" clase="au-hoj-nov" onCerrar={onCerrar}>
      {/* Sin novedades: una línea gris, sin caja. Cada novedad, un renglón con filete. */}
      {!mias.length && <p className="au-hoj-nov-vacio">Sin novedades.</p>}
      {mias.map(function (n) {
        return (
          <div className="au-hoj-nov-fila" key={n.id}>
            <div className="au-hoj-nov-t">
              <b>{n.sustanciador === 'TODOS' ? 'Todos' : titleCaseNombre(n.sustanciador)}</b>
              <span className="au-hoj-nov-meta">{n.desde}{n.hasta !== n.desde ? ' – ' + n.hasta : ''} · {{ DIA: 'Todo el día', AM: 'Mañana', PM: 'Tarde' }[n.franja] || n.franja}</span>
              {n.motivo ? <span className="au-hoj-nov-meta">{n.motivo}</span> : null}
            </div>
            <button type="button" className="au-hoj-cp-texto" aria-label={'Quitar novedad de ' + n.sustanciador}
              disabled={ocupado} onClick={function () { onQuitar(n); }}>Quitar</button>
          </div>
        );
      })}
      {!abierto && <button type="button" className="au-mas" onClick={function () { setAbierto(true); setAfectadas(null); }}>+ Agregar</button>}
      {abierto && (
        <form className="au-form on" onSubmit={guardar}>
          {!esAdmin && <p className="au-hoj-nov-meta">Sustanciador: {titleCaseNombre(usuario.usuario)}</p>}
          {esAdmin && opciones('Sustanciador', 'au-nv-sus', [['TODOS', 'Todos']].concat(sustanciadores.map(function (s) { return [s.nombre, titleCaseNombre(s.nombre)]; })))}
          {opciones('Franja', 'au-nv-franja', [['DIA', 'Todo el día'], ['AM', 'Mañana'], ['PM', 'Tarde']])}
          <div className="fila">
            <div><label htmlFor="au-nv-desde">Desde</label><input id="au-nv-desde" type="date" required /></div>
            <div><label htmlFor="au-nv-hasta">Hasta</label><input id="au-nv-hasta" type="date" required /></div>
          </div>
          <div><label htmlFor="au-nv-motivo">Motivo</label><input id="au-nv-motivo" type="text" placeholder="Vacaciones, jornada…" /></div>
          {/* Mismo pie que las hojas de cupos: «Cancelar» a la izquierda de la acción llena. */}
          <div className="au-hoj-cp-pie">
            <button type="button" className="btn-neutro btn-chico" disabled={ocupado} onClick={function () { setAbierto(false); }}>Cancelar</button>
            <button type="submit" className="btn-principal" disabled={ocupado}>Guardar novedad</button>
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
                    : puede('cupos', usuario) && <> <button type="button" className="au-hoj-cp-texto" onClick={function () { setReprogramar(c); }}>Reprogramar</button></>}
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
  escribir, onCambio, onAbrirCita, onAbrirNovedades, onHabilitar }) {
  const [fMes, setFMes] = useStateAU('todos');        // 'todos' | 'YYYY-MM'
  const [fEstado, setFEstado] = useStateAU('todos');  // 'todos' | estado del cupo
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
  // Opciones del estado (SegPR): «Sin habilitar» solo si hay cupos así.
  const estadosOp = [{ k: 'todos', texto: 'Todos' }]
    .concat(porApartar.length ? [{ k: 'POR_APARTAR', texto: 'Sin habilitar' }] : [])
    .concat([['LIBRE', 'Libre'], ['RESERVADO', 'Agendado'], ['BLOQUEADO', 'Bloqueado']]
      .map(function (p) { return { k: p[0], texto: p[1] }; }));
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
    await escribir(function () { return desactivarNovedadAudiencias(nov.id); }, 'No se pudo quitar el bloqueo', 'Desbloqueando…');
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
      txt = cit ? titleCaseNombre(cit.split(' - ')[0]) : c.atendio ? titleCaseNombre(c.atendio) + ' (por confirmar)' : 'Agendado';
      sub = c.expediente && c.expediente !== 'NUEVO' ? 'Exp. ' + c.expediente
        : (c.radicado || (c.ordenPolicia ? 'Orden ' + c.ordenPolicia : ''));
      alClic = function () { onAbrirCita(c); };
    } else if (c.estado === 'BLOQUEADO') {
      txt = 'Bloqueado'; sub = c.motivoBloqueo || '';
      if (canManageSlots && onAbrirNovedades) alClic = function () { desbloquear(c); };
    } else if (c.estado === 'LIBRE' || c.estado === 'POR_APARTAR') {
      txt = c.estado === 'LIBRE' ? 'Libre' : 'Sin habilitar';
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
    if (!alClic) return <span className={'ph-cupos-cel ' + est} title={quien}>{cuerpo}</span>;
    const etiqueta = c.estado === 'RESERVADO' ? 'Ver la cita del ' + quien
      : c.estado === 'BLOQUEADO' ? 'Desbloquear ' + quien : (pressed ? 'Quitar la marca de ' : 'Marcar ') + quien;
    return (
      <button type="button" className={'ph-cupos-cel ' + est} aria-pressed={pressed === undefined ? undefined : pressed}
        aria-label={etiqueta + (sub ? ' (' + sub + ')' : '')} title={quien} onClick={alClic}>{cuerpo}</button>
    );
  }

  return (
    <div className={'ph-cupos-vista' + (selIds.length ? ' ph-cupos-con-barra' : '')}>
      {/* Cabecera de una fila: resumen a la izquierda, acciones a la derecha. */}
      <div className="ph-cupos-cab">
        <p className="ph-cupos-resumen">
          <b>{res.libres}</b> {res.libres === 1 ? 'libre' : 'libres'} · <b>{res.citados}</b> {res.citados === 1 ? 'citado' : 'citados'} ·
          {' '}<b>{res.bloqueados}</b> {res.bloqueados === 1 ? 'bloqueado' : 'bloqueados'}
          {res.porApartar > 0 && <> · <b>{res.porApartar}</b> sin habilitar</>}
          {res.hasta && <> · hasta el {res.hasta}</>}
        </p>
        {canManageSlots && (
          <div className="ph-cupos-gestion">
            {onAbrirNovedades && <button type="button" className="ds-btn suave" aria-haspopup="dialog" onClick={onAbrirNovedades}>
              <span>Días sin audiencias{datos.novedadesActivas ? ' · ' + datos.novedadesActivas : ''}</span>
            </button>}
            {/* En tinte: el único botón lleno de la pantalla es «Pedir cita». */}
            <button type="button" className="ds-btn suave" onClick={function () { setHoja({ t: 'agregar' }); }}>
              Agregar cupos
            </button>
          </div>
        )}
      </div>
      {/* Filtros en una fila: tira de meses (se desplaza si no cabe) y el estado al final. */}
      <div className="ph-cupos-filtros">
        <div className="ph-cupos-meses" role="group" aria-label="Mes">
          <button type="button" className="ph-cupos-mes" aria-pressed={fMes === 'todos' ? 'true' : 'false'}
            onClick={function () { setFMes('todos'); }}>Todos</button>
          {meses.map(function (m, i) {
            // El año solo se escribe cuando cambia respecto del mes anterior.
            const anio = m.k.slice(0, 4);
            const conAnio = i === 0 ? anio !== String(_auHoy().getFullYear()) : anio !== meses[i - 1].k.slice(0, 4);
            return (
              <button type="button" key={m.k} className="ph-cupos-mes" aria-pressed={fMes === m.k ? 'true' : 'false'} aria-label={m.txt}
                onClick={function () { setFMes(m.k); }}>
                {_AU_MESES[m.d.getMonth()].slice(0, 3)}{conAnio ? ' ' + anio : ''}
              </button>
            );
          })}
        </div>
        <SegPR etiqueta="Estado" valor={fEstado} opciones={estadosOp} onCambio={setFEstado} />
      </div>
      {canManageSlots && porApartar.length > 0 && (
        <div className="au-cl-aviso">
          <span className="au-cl-aviso-txt">
            <b>{porApartar.length} {_auPluralCupo(porApartar.length)} sin habilitar.</b> Todavía nadie puede pedirlos.
          </span>
          <span className="au-cl-aviso-btn">
            <button type="button" className="btn-neutro btn-chico" disabled={ocupado} onClick={onHabilitar}>
              {porApartar.length === 1 ? 'Habilitarlo' : 'Habilitarlos'}
            </button>
          </span>
        </div>
      )}
      {canManageSlots && visibles.length > 0 && <p className="au-cl-pista">Toca los cupos libres para marcarlos; luego bloquéalos o elimínalos abajo.</p>}
      {!visibles.length && <p className="au-vacio-hoy">No hay cupos con esos filtros.</p>}
      {/* Cupos en cuadro (v3, decisión del usuario): un renglón por día y una
          columna por hora y sustanciador; el mes cabe en una pantalla y se ve
          dónde hay hueco. Libre / sin habilitar: tocar marca (barra de abajo);
          citado: abre la cita; bloqueado: desbloquear. El estado va en color y
          en forma (rayado, marco al marcar) y en palabra. Cabecera fija al bajar
          y columna del día fija al desplazar a los lados. */}
      {porDia.length > 0 && (
        <div className="ph-cupos-tabla">
          <table className="ph-cupos-cu">
            <thead>
              <tr>
                <th className="ph-cupos-esq" rowSpan={2}><span className="sr-only">Día</span></th>
                {columnasCu.horas.map(function (h) {
                  return <th key={h.hora} className="ph-cupos-hora" colSpan={h.n}>{horaBonitaAudiencias(h.hora)}</th>;
                })}
              </tr>
              <tr>
                {columnasCu.cols.map(function (c) {
                  return <th key={c.k} className="ph-cupos-sus" scope="col">{_auPrimerNombre(c.sustanciador)}</th>;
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
                    <th className="ph-cupos-fecha" scope="row">
                      {canManageSlots && marcables.length > 0 ? (
                        <button type="button" className="ph-cupos-fbtn" aria-pressed={todasMarcadas}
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
                        <span className="ph-cupos-fbtn"><b>{_AU_DIAS_CORTO[d.getDay()]} {d.getDate()}</b><small>{_AU_MESES[d.getMonth()].slice(0, 3)}</small></span>
                      )}
                      {canManageSlots && onAbrirNovedades && puedeBloquearDiaCupos(diaEntero) && (
                        <button type="button" className="ph-cupos-bdia" onClick={function () { setHoja({ t: 'dia', fecha: fecha }); }}>
                          Bloquear el día
                        </button>
                      )}
                    </th>
                    {columnasCu.cols.map(function (col) {
                      const c = dia.find(function (x) { return x.hora === col.hora && normNombreAudiencias(x.sustanciador) === col.norm; });
                      return <td key={col.k} className={c ? '' : 'nada'} data-turno={horaBonitaAudiencias(col.hora) + ' · ' + _auPrimerNombre(col.sustanciador)}>{c ? celdaCupo(c) : <span className="ph-cupos-cel nada" aria-label="Sin cupo">—</span>}</td>;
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
        // Solo los libres: el servidor rechaza los que están sin habilitar (bloquearCupos).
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

// ── Citaciones del inspector: sus citas, por días ──
// Los renglones de la lista de Audiencias (.la-*), solo con lo suyo: el
// inspector no se repite en cada fila (es quien mira). Las pasadas van
// plegadas y, cuando se busca, abiertas.
function ListaCitaciones({ proximas, pasadas, pasadasAbiertas, onVerPasadas, buscando, clicableCita, onAbrirCita, hoyTxt }) {
  if (!proximas.length && !pasadas.length) {
    return <p className="ph-vacio">{buscando ? 'Sin coincidencias.' : 'Sin citaciones.'}</p>;
  }
  const verPasadas = pasadasAbiertas && pasadas.length > 0;
  return (
    <>
      {proximas.length > 0 ? caja(proximas, 'Próximas') : !verPasadas && <p className="ph-vacio">No tienes citaciones próximas.</p>}
      {!buscando && pasadas.length > 0 && (
        <button type="button" className="la-enl cit-mas" aria-expanded={pasadasAbiertas ? 'true' : 'false'} onClick={onVerPasadas}>
          {pasadasAbiertas ? 'Ocultar las anteriores' : 'Ver las anteriores · ' + pasadas.length}</button>
      )}
      {verPasadas && caja(pasadas, 'Anteriores')}
    </>
  );

  // Una cita por renglón, con su fecha: la lista se recorre como una tabla.
  function caja(l, nombre) {
    return (
      <div className="cit-caja" role="region" aria-label={nombre}>
        <div className="cit-cab" aria-hidden="true"><span>Fecha</span><span>Hora</span><span>Citado</span><span>Dirección</span><span>Expediente</span><span>Sustanciador</span></div>
        <ul>{l.map(fila)}</ul>
      </div>
    );
  }

  function fila(c) {
    const abre = clicableCita(c) ? function () { onAbrirCita(c); } : null;
    const dia = parsearFecha(c.fecha);
    const exp = c.expediente && c.expediente !== 'NUEVO' ? c.expediente : '';
    const ref = c.radicado ? 'Rad. ' + c.radicado : c.ordenPolicia ? 'Orden ' + c.ordenPolicia : '';
    const lugar = direccionYBarrio(direccionVisible(c.direccion || ''), nombrePropio(c.barrio || ''));
    const citado = nombrePropio(c.citado || c.atendio || '') || 'Sin registrar';
    // Lo guardado no se anuncia; solo lo que aún no llega o no se pudo.
    const falta = c.pending || c.statusLabel === 'No se pudo' || c.statusLabel === 'En cola' ? c.statusLabel : '';
    return (
      <li key={c.idCupo} className={'cit-f' + (abre ? ' abrible' : '')}
        onClick={abre ? function (e) { if (!e.target.closest('button')) abre(); } : undefined}>
        <div className="cit-fecha">{c.fecha === hoyTxt ? <b className="la-hoy">Hoy</b> : dia ? ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][dia.getDay()] + ' ' : ''}{c.fecha === hoyTxt && dia ? '' : c.fecha}</div>
        <div className="cit-hora">{horaBonitaAudiencias(c.hora) || c.hora}</div>
        <div className="cit-quien">
          {abre ? <button type="button" className="la-tit" onClick={abre}
            aria-label={'Abrir la cita del ' + c.fecha + ', ' + horaBonitaAudiencias(c.hora) + (c.citado ? ', ' + c.citado : '')}>{citado}</button>
            : <span className="la-tit">{citado}</span>}
          {c.citado ? <small> {_auDocTxt(c)}</small> : c.atendio ? <small> Atendió, por confirmar</small> : null}
          {falta && <span className={'cit-falta' + (falta === 'No se pudo' ? ' cit-mal' : '')}>{falta}</span>}
        </div>
        <div className="cit-dir">{lugar.dir}{lugar.barrio && <small> {lugar.barrio}</small>}</div>
        <div className="cit-exp">{exp ? <><span className="cit-n"><i className="cit-pre">Exp. </i>{exp}</span> <small>{c.radicado || ref}</small></> : <small>{ref}</small>}</div>
        <div className="cit-sus" title={titleCaseNombre(c.sustanciador || '')}>{c.sustanciador ? <><PersonDot name={c.sustanciador} />{_auPrimerNombre(c.sustanciador)}</> : <small>Sin sustanciador</small>}</div>
      </li>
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
          aria-label={it.estado === 'ok' ? 'Guardada' : it.estado === 'cola' ? 'En cola' : 'No se pudo'}></span>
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
  if (!items.length) return null;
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
  // Al salir se guarda cómo quedó (la cita abierta, la búsqueda, los filtros y el día que se leía) en
  // su entrada del historial; al volver se repone (AppNav, 2026-12-23).
  const [vuelta] = useStateAU(() => AppNav.actual().estado.aud || null);
  const estadoListaRef = useRefAU(null);
  const salirRefAU = useRefAU(null);
  useEffectAU(() => AppNav.antesDeSalir(() => ({ aud: salirRefAU.current() })), []);
  modo = screenAccess(usuario).fullHearings ? 'hoja' : 'lista';
  const [datos, setDatos] = useStateAU(null); // {cupos, novedadesActivas, ultimaFechaConCupo}
  const [novedades, setNovedades] = useStateAU([]);
  const [cargando, setCargando] = useStateAU(true);
  const [error, setError] = useStateAU('');
  // Lo que se ve no está al día y por qué: '' | 'senal' (el equipo no tiene
  // conexión) | 'fallo' (el servidor no respondió) | 'vacio' (sin señal ni copia).
  const [sinConexion, setSinConexion] = useStateAU('');
  const [ocupado, setOcupado] = useStateAU(false); // escritura en curso
  const [escribiendo, setEscribiendo] = useStateAU(false);   // el envío, sin la recarga: retiene la hoja
  useRetenerCapa(escribiendo);
  const [cuposPedir, setCuposPedir] = useStateAU(null);    // precargados para «Pedir cita»
  const [reservables, setReservables] = useStateAU(null);  // todos los que puede reservar (reglaDiaAudiencia)
  const [pendientes, setPendientes] = useStateAU([]);      // citas pedidas sin señal
  const [filas, setFilas] = useStateAU([]);        // BD VISITAS: citas viejas de la Agenda
  // «Decretar inspección» en la fila de la cita (2026-11-04): la fila en curso
  // y las recién decretadas (por radicado y por cupo) mientras BD se relee.
  const [decretando, setDecretando] = useStateAU('');
  const [recien, setRecien] = useStateAU({});
  // La hoja abierta de la pantalla, una a la vez: {t:'pedir'} | {t:'cita', cita}
  // | {t:'novedades'}. Las hojas de la vista Cupos viven en VistaCupos.
  const [hoja, setHoja] = useStateAU(!target && vuelta ? vuelta.hoja : null);
  // La cita sigue debajo de lo que se abre desde ella (`desde`): al cerrarlo, ahí está.
  const citaAbierta = hoja && (hoja.t === 'cita' ? hoja : hoja.desde) || null;
  const abrirSobre = nueva => setHoja(h => Object.assign({ desde: h && (h.t === 'cita' ? h : h.desde) || null }, nueva));
  const cerrarSobre = () => setHoja(h => (h && h.desde) || null);
  salirRefAU.current = () => ({ hoja: citaAbierta, lista: estadoListaRef.current ? estadoListaRef.current() : null });
  // Su cupo se liberó mientras tanto (se programó otra audiencia): ya no es esta cita.
  useEffectAU(() => {
    if (!datos || !citaAbierta || !citaAbierta.cita.idCupo || citaAbierta.cita.manual) return;
    const cupo = datos.cupos.find(c => c.idCupo === citaAbierta.cita.idCupo);
    if (cupo && cupo.estado !== 'RESERVADO') setHoja(h => h && h.t !== 'cita' ? { ...h, desde: null } : null);
  }, [datos]);
  const canManageSlots = puede('cupos', usuario);
  const canBook = puede('pedirCita', usuario);
  const canInspect = puede('inspecciones', usuario);
  const overview = veTodasLasAudiencias(usuario);
  // Días sin audiencias: quien administra cupos, o cada sustanciador los suyos (igual en el servidor).
  const esSup = usuario.rol === 'SUPERVISOR';
  const managesTeamDays = canManageSlots;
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
  }

  // Abre con la copia local y la actualiza por detrás. Trae todas las citas,
  // también las pasadas: la Lista las muestra todas en orden (decisión del usuario).
  // gasPost ya lanza el error cuando el backend responde ok: false.
  // `fresca` (tras una escritura): no pinta primero la copia guardada, que ya
  // es vieja; antes se veía un instante el estado anterior a lo que se hizo.
  // Solo la última petición pinta y guarda: una vieja que llega tarde no tapa lo nuevo, ni deja la copia tras salir.
  const pedidoRef = useRefAU(0);
  useEffectAU(function () { return function () { pedidoRef.current = -1; }; }, []);
  async function cargar(op) {
    if (pedidoRef.current < 0) return;
    const pedido = ++pedidoRef.current;
    const fresca = !!(op && op.fresca);
    setLoaded(false);
    citasPendientes().then(items => setPendientes(items.filter(p => normNombreAudiencias(p.owner) === yo))).catch(() => {});
    const copia = _auLeerCopia(hearingCacheKey(usuario));
    if (copia && !fresca) { aplicar(copia); setCargando(false); }
    else if (!datos) setCargando(true);
    if (!navigator.onLine) {
      setSinConexion(copia || datos ? 'senal' : 'vacio');
      if (!copia && !datos && esInsp) aplicar({cupos:[]});
      else if (!copia && !datos) setError('Sin conexión y sin datos guardados en este equipo.');
      setCargando(false);
      setLoaded(true);
      return;
    }
    try {
      const r = await agendaAudiencias({ incluirPasadas: true, firma: copia && copia.firma });
      if (pedido !== pedidoRef.current) return;
      if (!r.sinCambios) {
        aplicar(r);
        _auGuardarCopia(hearingCacheKey(usuario), r);
      }
      setSinConexion(''); setError('');
    } catch (e) {
      if (pedido !== pedidoRef.current) return;
      if (copia || datos) setSinConexion('fallo');
      else setError(e.message || 'No se pudo cargar la agenda de audiencias.');
    }
    setCargando(false);
    setLoaded(true);
  }

  function precargarCupos() {
    if (!canBook || !navigator.onLine) return;
    listarCuposAudiencias().then(function (r) { setReservables(r.cupos || []); setCuposPedir(opcionesPedirCita(r.cupos || [], 5, r.sugerirDesde)); })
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

  const equipoAud = useEquipoAudiencias();
  const sustanciadores = useMemoAU(() => procSustanciadoresAudiencias((datos && datos.cupos) || []), [datos, equipoAud]);

  const decretadas = useMemoAU(function () { return inspeccionesDecretadas(filas); }, [filas]);
  const programadas = useMemoAU(function () { return inspeccionesProgramadasCaso(filas); }, [filas]);

  // ── Escrituras ──
  // Todas las de un toque pasan por aquí: una a la vez (ocupado), el error en
  // un aviso y la agenda se vuelve a leer. Devuelve si salió bien.
  // `haciendo`: lo que dice el aviso mientras tanto.
  async function escribir(fn, msgError, haciendo) {
    if (ocupado) return false;
    setOcupado(true); setEscribiendo(true);
    let ok = true;
    const fin = avisosHaciendo.poner(haciendo);
    try { await fn(); fin(); } catch (e) {
      ok = false; fin(); setEscribiendo(false);
      await appAlert(textoFallo(msgError, e), { tono: 'error' });
    }
    setEscribiendo(false);
    await recargarAgenda();
    setOcupado(false);
    return ok;
  }

  // Vuelve a leer tras un cambio: hasta que llega, lo que se ve es lo de antes.
  async function recargarAgenda() {
    const fin = avisosHaciendo.poner('Actualizando la agenda…');
    try { await cargar({ fresca: true }); } finally { fin(); }
  }

  async function liberarCupoDe(c) {
    if (ocupado) return;
    const ok = await appConfirm(
      '¿Liberar la cita del ' + c.fecha + ' a las ' + horaBonitaAudiencias(c.hora) + '?\n\n' +
      'El cupo vuelve a estar libre. La citación escrita en la visita no cambia.',
      { titulo: 'Liberar cita', btnOk: 'Sí, liberar', btnCancel: 'Cancelar', peligro: true });
    if (!ok) return;
    await escribir(async function () {
      await liberarCupoAudiencias(c.idCupo, 'Liberado desde la pestaña Audiencias', c.reservadoEn);
      setHoja(h => h && h.t === 'cita' && h.cita.idCupo === c.idCupo ? null : h);   // no otra que se haya abierto después
    }, 'No se pudo liberar el cupo', 'Liberando la cita…');
  }

  // Los cupos nuevos nacen libres. Los creados antes del 2026-12-22 esperaban
  // que se apartaran en el Excel del despacho: aquí se habilitan de una vez.
  async function habilitarCupos() {
    if (ocupado) return;
    const ids = ((datos && datos.cupos) || []).filter(function (c) { return c.estado === 'POR_APARTAR'; })
      .map(function (c) { return c.idCupo; });
    let aviso = '';
    await escribir(async function () {
      const r = await confirmarCuposAudiencias(ids);
      const nc = (r.noConfirmados || []).length;
      if (nc) aviso = 'No se ' + (nc === 1 ? 'habilitó 1 cupo: ya había' : 'habilitaron ' + nc + ' cupos: ya habían') + ' cambiado.';
    }, 'No se pudieron habilitar los cupos', 'Habilitando los cupos…');
    if (aviso) await appAlert(aviso, { tono: 'error' });
  }

  async function quitarNovedad(n) {
    if (ocupado) return;
    const ok = await appConfirm('¿Quitar «' + (n.motivo || 'esta novedad') + '» (' + n.desde +
      (n.hasta !== n.desde ? ' – ' + n.hasta : '') + ')? Sus cupos vuelven a estar disponibles.',
      { titulo: 'Quitar novedad', btnOk: 'Quitar', btnCancel: 'Cancelar' });
    if (!ok) return;
    await escribir(function () { return desactivarNovedadAudiencias(n.id); }, 'No se pudo quitar la novedad', 'Quitando los días sin audiencias…');
  }

  async function guardarNovedad(payload) {
    let afectadas = null;
    const ok = await escribir(async function () {
      const r = await guardarNovedadAudiencias(payload);
      afectadas = r.afectadas || [];
    }, 'No se pudo guardar la novedad', 'Guardando los días sin audiencias…');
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
    if (r && r.ok === false) throw new Error(r.error || 'No se pudo guardar.');
    setRecien(function (prev) {
      const o = Object.assign({}, prev);
      const k = claveCasoInspeccion(f);
      if (k) o[k] = o[claveLugarInspeccion(k, _auDirFila(f))] = true;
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
    abrirSobre({ t: 'decretar', cita: c, fila: f, visitas: todas });
  }
  function decretoListo(h, info) {
    setRecien(function (prev) {
      const o = Object.assign({}, prev);
      const k = claveCasoInspeccion(h.fila);
      if (k) o[k] = o[claveLugarInspeccion(k, _auDirFila(h.fila))] = info;
      if (h.cita && h.cita.idCupo) o[h.cita.idCupo] = info;
      return o;
    });
    invalidarCache('visitas');
    leerVisitas({ forzar: true }).then(function (x) { setFilas((x && x.datos) || []); }).catch(function () {});
  }
  // Lo que se sabe de la inspección del caso: programada (con su día y hora)
  // o solo decretada. Lo recién hecho en esta pantalla manda mientras se relee.
  function inspeccionDe(rad, k, dir) {
    const rec = delLugarInspeccion(recien, rad, dir) || (k && recien[k]);
    if (rec && typeof rec === 'object') return { programada: rec };
    const prog = delLugarInspeccion(programadas, rad, dir);
    if (prog) return { programada: prog };
    if (delLugarInspeccion(decretadas, rad, dir) || rec) return { decretada: true };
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
    const ins = inspeccionDe(rad, k, fila ? _auDirFila(fila) : cita.direccion);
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
      <button type="button" className="btn-neutro btn-chico au-dec-btn" disabled={!!decretando} onClick={decretar} aria-busy={(decretando === k) || undefined}>
        {decretando === k ? 'Abriendo…' : 'Programar inspección'}
      </button>
    );
  }

  const [abriendoVisita, setAbriendoVisita] = useStateAU(false);
  async function abrirVisita(c) {
    setAbriendoVisita(true);
    try {
      const filasBD = (await leerVisitas()).datos || [];
      const f = visitaDeCitaAudiencias(filasBD, c);
      if (f && window.abrirVisitaDetail) window.abrirVisitaDetail(f);
      else await appAlert('No se encontró la visita ' + _casoTxtAU(c) +
        '. Puede haberse cerrado como NO COMPETENCIA.');
    } catch (e) {
      await appAlert('No se pudo abrir la visita: ' + (e.message || e), { tono: 'error' });
    }
    setAbriendoVisita(false);
  }

  function clicableCita(c) {
    if (overview || canManageSlots) return true;
    return normNombreAudiencias(c.reservadoPor) === yo;
  }
  const requested = useRefAU(target);
  const [loaded, setLoaded] = useStateAU(false);
  useEffectAU(() => {
    if (!datos || !requested.current || !loaded || cargando) return;
    // Desde Inicio, una audiencia del expediente llega entera: no tiene cupo que buscar.
    if (requested.current.cita) { abrirCita(requested.current.cita); requested.current = null; return; }
    const match = datos.cupos.find(c => c.idCupo === requested.current && c.estado === 'RESERVADO' && clicableCita(c));
    requested.current = null;
    if (match) setHoja({ t:'cita', cita:match });
    else appAlert('La cita ya no está disponible.');
  }, [datos, cargando, loaded]);
  function abrirCita(c) {
    // La del expediente ofrece «Ver visita» solo si el caso tiene una.
    setHoja({ t: 'cita', cita: c.idProceso && c.sinVisita === undefined ? { ...c, sinVisita: !visitaDeCitaAudiencias(filas, c) } : c });
  }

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
          La hoja AUDIENCIAS no tiene cupos.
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
    return managesTeamDays || !esSup || normNombreAudiencias(n.sustanciador) === yo;
  }).sort(function (a, b) { return (parsearFecha(a.desde) || 0) - (parsearFecha(b.desde) || 0); });

  const hojasModales = (
    <React.Fragment>
      {citaAbierta && (
        <CitaHoja key={citaAbierta.cita.idCupo || [citaAbierta.cita.fecha, citaAbierta.cita.hora, citaAbierta.cita.radicado].join('|')} usuario={usuario} onNavegar={onNavegar} cita={citaAbierta.cita} observaciones={datos.observaciones} hoyTxt={hoyTxt} canManageSlots={canManageSlots} ocupado={ocupado}
          fila={visitaDeCitaAudiencias(conExpedienteDelCaso(filas || []), citaAbierta.cita)}
          comoPanel={modo === 'hoja' && window.innerWidth >= 1200}
          onCerrar={function () { setHoja(null); }}
          onVerVisita={function () { abrirVisita(citaAbierta.cita); }}
          abriendoVisita={abriendoVisita}
          onLiberar={function () { liberarCupoDe(citaAbierta.cita); }}
          onDecretar={canInspect ? function (c) { return abrirDecreto(c); } : null}
          inspeccion={inspeccionDe(claveCasoInspeccionCita(filas, citaAbierta.cita), citaAbierta.cita.idCupo, citaAbierta.cita.direccion)}
          onReprogramada={function () { setHoja(null); recargarAgenda(); }}
          onPersonas={function (r, idCupo) {
            // La respuesta puede llegar con otra cita ya abierta: no se le ponen las personas de esta.
            setHoja(h => h && h.t === 'cita' && h.cita.idCupo === idCupo ? { ...h, cita: { ...h.cita, citado: r.citado, documentoCitado: r.documentoCitado } } : h);
            cargar({ fresca: true });
            leerVisitas({ forzar: true }).then(function (x) { setFilas((x && x.datos) || []); }).catch(function () {});
          }}
          onNuevaAudiencia={canBook && modo === 'hoja' ? function (c, vista, anota, expediente) {
            if (c.manual) return abrirSobre({ t: 'pedir', origen: anota && c.idProceso && c.idAct ? c : null,
              caso: Object.assign({}, vista ? procCasoDeVista(vista) : { direccion: c.direccion, expediente: expediente }, { radicado: c.radicado || '', ordenPolicia: c.ordenPolicia || '' }) });
            abrirSobre({ t: 'pedir', originSlotId: c.idCupo, origen: c,
              // El expediente que muestra la cita: puede estar solo en Procesos, no en la visita.
              caso: { radicado: c.radicado || '', ordenPolicia: c.ordenPolicia || '', direccion: c.direccion || '', expediente: expediente } });
          } : null} />
      )}
      {canManageDays && hoja && hoja.t === 'novedades' && (
        <NovedadesHoja mias={novedadesVigentes} esAdmin={managesTeamDays} usuario={usuario} sustanciadores={sustanciadores}
          ocupado={ocupado} onCerrar={cerrarSobre}
          onQuitar={quitarNovedad} onGuardar={guardarNovedad}
          onReprogramada={recargarAgenda} />
      )}
      {canBook && hoja && hoja.t === 'pedir' && (
        <PedirCitaHoja usuario={usuario} agenda={datos.cupos} novedades={novedades} cuposIniciales={hoja.dia ? null : cuposPedir} casoInicial={hoja.caso || null} diaInicial={hoja.dia || ''}
          originSlotId={hoja.originSlotId} origen={hoja.origen || null}
          onCerrar={cerrarSobre}
          onReservada={function () { cargar({ fresca: true }); precargarCupos(); }} />
      )}
      {canInspect && hoja && hoja.t === 'decretar' && (
        <DecretarHoja cita={hoja.cita} fila={hoja.fila} visitas={hoja.visitas} usuario={usuario}
          onCerrar={cerrarSobre}
          onListo={function (info) { decretoListo(hoja, info); }}
          onSoloDecretar={async function () { await decretarInspeccionDe(hoja.cita, hoja.fila); cerrarSobre(); }} />
      )}
    </React.Fragment>
  );

  // Programación (propuesta D): la hoja con los mismos datos y acciones.
  if (modo === 'hoja') {
    return (
      <React.Fragment>
        <HojaAudiencias usuario={usuario} canManageSlots={canManageSlots} esSup={esSup} yo={yo} datos={datos} filas={filas}
          hoyTxt={hoyTxt} sustanciadores={sustanciadores} pendientes={pendientes}
          ocupado={ocupado} sinConexion={sinConexion} onReintentar={function () { cargar(); }} clicableCita={clicableCita} onAbrirCita={abrirCita}
          decreto={decretoDe}
          onNovedades={canManageDays ? function () { setHoja({ t: 'novedades' }); } : null}
          novedades={novedades} reservables={reservables}
          onPedirCita={canBook ? function (caso, dia) { setHoja({ t: 'pedir', caso: caso || null, dia: dia || '' }); } : null}
          onNavegar={onNavegar || function () {}} onHoja={onHoja} vuelta={vuelta && vuelta.lista} estadoRef={estadoListaRef}
          cuposEl={(canManageSlots || overview) ? (
            <VistaCupos datos={datos} novedades={novedades} canManageSlots={canManageSlots} hoyTxt={hoyTxt}
              filtroSus="" sustanciadores={sustanciadores} ocupado={ocupado}
              escribir={escribir} onCambio={recargarAgenda} onAbrirCita={abrirCita}
              onHabilitar={habilitarCupos}
              onAbrirNovedades={managesTeamDays ? function () { setHoja({ t: 'novedades' }); } : null} />
          ) : null} />
        {hojasModales}
      </React.Fragment>
    );
  }


  return <div className="ph-pantalla ds cit-pantalla">
    <CitacionesInspector aviso={<AvisoCopiaAU motivo={sinConexion} onReintentar={() => cargar()} />}
      onPedir={canBook ? () => setHoja({t:'pedir'}) : null} sinDatos={sinConexion === 'vacio'} usuario={usuario} datos={datos} pendientes={pendientes} hoyTxt={hoyTxt} onAbrirCita={abrirCita} />
    {hojasModales}
  </div>;
}

// Por qué lo que se ve puede no estar al día. Sin señal no hay botón: se
// actualiza sola al volver (el refresco de `online`).
function AvisoCopiaAU({ motivo, onReintentar }) {
  if (!motivo) return null;
  return (
    <p role="status" className="au-copia">
      {motivo === 'vacio' ? 'Sin señal y sin citaciones guardadas en este equipo. Se cargan al volver la conexión.'
        : motivo === 'senal' ? 'Sin señal: se ve la última copia guardada.'
        : 'No se pudo actualizar: se ve la última copia guardada.'}
      {motivo === 'fallo' && <button type="button" className="btn-neutro btn-chico" onClick={onReintentar}>Reintentar</button>}
    </p>
  );
}

function CitacionesInspector({ aviso, onPedir, sinDatos, usuario, datos, pendientes, hoyTxt, onAbrirCita }) {
  const [query, setQuery] = useSitio('cit_q', '');
  const [past, setPast] = useSitio('cit_pasadas', false);
  const yo = normNombreAudiencias(usuario.usuario);
  const own = ownHearings(datos.cupos, pendientes, usuario);
  const list = partirListaAudiencias(filtrarListaAudiencias(own, { q: query, incluirPasadas: true }), hoyTxt);
  return <>
    <header className="ds-cab"><h1>Citaciones</h1>
      <label className="ds-buscar"><Icon.Search size={18} />
        <input type="search" aria-label="Buscar citaciones" placeholder="Radicado, orden o dirección" value={query} onChange={e => setQuery(e.target.value)} /></label>
      {onPedir && <button type="button" className="ds-btn suave ph-cab-agendar" aria-haspopup="dialog" onClick={onPedir}>{palabraCita('Pedir cita', usuario)}</button>}
    </header>
    {aviso}
    <PedidasHoyLinea cupos={own.filter(c => !c.pending)} pendientes={pendientes.filter(p => normNombreAudiencias(p.owner) === yo && formatearFecha(new Date(p.ts)) === hoyTxt)}
      hoyTxt={hoyTxt} usuario={usuario} yo={yo} clicableCita={() => true} onAbrirCita={onAbrirCita} />
    {!(sinDatos && !own.length) && <ListaCitaciones hoyTxt={hoyTxt} buscando={!!query.trim()} {...list} pasadasAbiertas={past || !!query.trim()} onVerPasadas={() => setPast(!past)}
      clicableCita={c => !c.pending} onAbrirCita={onAbrirCita} />}
  </>;
}
