// ═══════════════════════════════════════════════════════════════
// v6/buscar.jsx — Pantalla Buscar (E5c1, 2026-10-08)
//
// Un caso = una fila. La lógica (caso preparado, filtros facetados, orden
// «Más urgente») vive en utils.js (E5b) y se prueba en tests/buscar-e5.test.js;
// aquí solo se pinta y se maneja el estado de la pantalla.
//   - Casilla que filtra en vivo y sugiere convertir el texto en filtro
//     (barrio del POT, comuna, fecha, visitador o el caso mismo).
//   - Todos los estados marcados por defecto, completadas incluidas
//     (2026-10-15; antes había que pedirlas con su chip y al buscar parecía
//     que no existían). Si se desmarcan, el aviso «también coinciden N
//     completadas» lo dice. Un radicado completo sale siempre y sube con
//     «Coincidencia exacta».
//   - Vistas fijas + propias (localStorage) + enlace con los filtros (hash).
//   - ≥1200: lista · ficha, con los filtros en cajón.
//     <1200: lista sola y la ficha abre como «Ver datos».
//   - La gestión del admin (asignar / reasignar / desasignar / completar /
//     seguimiento) vive en la ficha (prop `gestion` de FichaVisita), no en
//     cada fila: la fila lleva un solo botón lleno.
// Fuera de E5c1 (van en E5c2/E5d): mapa «Dónde», «Cuándo» con histograma,
// resumen de lo filtrado y exportar.
// ═══════════════════════════════════════════════════════════════
const { useState: useStateB, useEffect: useEffectB, useMemo: useMemoB, useCallback: useCallbackB, useRef: useRefB } = React;

// ── Constantes de presentación ────────────────────────────────
const BQ_EST_L = {
  PENDIENTE: 'Pendientes', ASIGNADO: 'Asignadas',
  INICIADO: 'Iniciadas', COMPLETADO: 'Completadas',
  // Estados de V2 cerrados por otra vía y NO COMPETENCIA (estadoBuscarDe, utils.js).
  CERRADO: 'Cerradas sin visita',
};
const BQ_EST_DOT = { PENDIENTE: 'pend', ASIGNADO: 'asig', INICIADO: 'curso', COMPLETADO: 'hecha', CERRADO: 'cerr' };
const BQ_TIPO_L = { PQR: 'PQR', OFICIO: 'De oficio', V2: 'Sin radicado' };
// Por radicado y por dirección ya lo resuelve la casilla de búsqueda (revisión
// de arquitectura 2026-10-27, punto 4). ordenarCasosBuscar sigue aceptando
// 'rad' y 'dir' (enlaces copiados con #f=… viejos).
const BQ_ORDENES = [
  ['urg', 'Más urgente'], ['rec', 'Más reciente'], ['mod', 'Última edición'],
];

// Vistas propias y preferencia de Inicio («Ver en Buscar» con estados).
const BQ_VISTAS_KEY = 'cu_buscar_vistas_v1';
// v2 desde 2026-10-15: la v1 guardaba en la sesión la selección de fábrica
// vieja (sin completadas) y la pestaña abierta la habría seguido usando tras
// la actualización. Mismo nombre en home.jsx y admin.jsx.
const BUSCAR_PREFS_KEY = 'cu_buscar_v2';

const BQ_LIMITE_INICIAL = 50;
const BQ_LIMITE_PASO = 50;

// El panel (ficha) existe desde este ancho: monta mapa y visor de PDF que en
// un teléfono no deben ni cargarse. ≥1200 lista+ficha.
const BQ_ANCHO_PANEL = '(min-width: 1200px)';
// Buscar en tabla (2026-12-04): desde 900 px (en el celular sigue la lista),
// se dibuja de a 200 renglones y la forma se guarda en el equipo.
const BQT_ANCHO = '(min-width: 900px)';
const BQT_LIMITE = 200;
const BQT_PREF_KEY = 'cu_buscar_tabla_v1';
function _leerTablaPrefBQ() {
  try {
    const p = JSON.parse(localStorage.getItem(BQT_PREF_KEY));
    if (p && typeof p === 'object') return { forma: p.forma === 'tabla' ? 'tabla' : 'lista', porVisita: !!p.porVisita };
  } catch (e) { /* sin almacenamiento */ }
  return { forma: 'lista', porVisita: false };
}
// Las columnas de la tabla son las de Exportar (BQ_EXP_KEY, más abajo).
function _leerColsBQ() {
  try { const g = JSON.parse(localStorage.getItem(BQ_EXP_KEY)); if (Array.isArray(g) && g.length) return g; } catch (e) { /* sin almacenamiento */ }
  return BQ_EXP_PRESETS[0][1].slice();
}

function useMinAnchoBQ(media) {
  const hayMQ = typeof window.matchMedia === 'function';
  const [ancho, setAncho] = useStateB(() => hayMQ && window.matchMedia(media).matches);
  useEffectB(() => {
    if (!hayMQ) return;
    const mq = window.matchMedia(media);
    const alCambiar = () => setAncho(mq.matches);
    alCambiar();
    if (mq.addEventListener) mq.addEventListener('change', alCambiar); else mq.addListener(alCambiar);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', alCambiar); else mq.removeListener(alCambiar);
    };
  }, []);
  return ancho;
}

// ── Barrios del POT: índice compartido (E5a), cargado una vez ──
var _idxBarriosBQPromesa = null;
function _cargarIdxBarriosBQ() {
  if (_idxBarriosBQPromesa) return _idxBarriosBQPromesa;
  _idxBarriosBQPromesa = Promise.all([
    fetch('barrios-mapa.json').then(r => r.ok ? r.json() : null).catch(() => null),
    fetch('comunas-mapa.json').then(r => r.ok ? r.json() : null).catch(() => null),
  ]).then(([barr, com]) => {
    if (!barr || !barr.barrios || !com || !com.proj) return null;
    registrarBarriosBuscar(barr.barrios);
    const idx = crearIndiceBarriosPot(barr.barrios, com.proj);
    // Los trazos de comunas y barrios para el mapa «Dónde» (E5c2).
    idx.mapas = { w: com.w, h: com.h, comunas: com.comunas, barrios: barr.barrios };
    return idx;
  });
  return _idxBarriosBQPromesa;
}

// ── Utilidades pequeñas de la pantalla ────────────────────────
function _normBQ(s) {
  let t = String(s == null ? '' : s).toUpperCase();
  if (t.normalize) t = t.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return t.replace(/\s+/g, ' ').trim();
}
const _n0BQ = n => Number(n || 0).toLocaleString('es-CO');
const _isoBQ = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const _iniMesBQ = (y, m) => new Date(y, m, 1);
const _finMesBQ = (y, m) => new Date(y, m + 1, 0);

// «sep 2026» / «09/2026» / «20/09/2026» / «2026» / «sep» → rango y rótulo.
function _interpretarFechaBQ(t, hoy) {
  const s = _normBQ(t).replace(/\./g, '');
  let m;
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) {
    const d = new Date(+m[3], +m[2] - 1, +m[1]);
    return { a: d, b: d, l: 'el ' + formatearFecha(d) };
  }
  if ((m = s.match(/^(\d{1,2})\/(\d{4})$/)) && +m[1] >= 1 && +m[1] <= 12) {
    const y = +m[2], k = +m[1] - 1;
    return { a: _iniMesBQ(y, k), b: _finMesBQ(y, k), l: 'en ' + _MESES_ES[k] + ' ' + y };
  }
  if ((m = s.match(/^([A-Z]{3,})\s*(?:DE\s*)?(\d{4})?$/))) {
    const k = _MESES_ES.findIndex(x => _normBQ(x).startsWith(m[1]));
    if (k >= 0) {
      let y = m[2] ? +m[2] : hoy.getFullYear();
      if (!m[2] && k > hoy.getMonth()) y--;
      return { a: _iniMesBQ(y, k), b: _finMesBQ(y, k), l: 'en ' + _MESES_ES[k] + ' ' + y };
    }
  }
  if ((m = s.match(/^(20[2-3]\d)$/)) && +m[1] >= 2024 && +m[1] <= hoy.getFullYear()) {
    const y = +m[1];
    return { a: new Date(y, 0, 1), b: new Date(y, 11, 31), l: 'en ' + y };
  }
  return null;
}

// «QUEJA VERBAL» → «Queja verbal»; vacío o «SIN RADICADO» → «Sin radicado».
function _etiquetaV2BQ(rad) {
  const t = String(rad || '').trim().toLowerCase();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Sin radicado';
}

// Resalta la parte que coincidió. El índice se calcula sobre el texto
// normalizado con un mapa de posiciones: los acentos no descuadran el corte.
function MarcarBQ({ texto, q }) {
  const t = String(texto || '');
  const n = _normBQ(q);
  if (!n || !t) return t;
  let norm = '';
  const map = [];
  for (let i = 0; i < t.length; i++) {
    const nn = _normBQ(t[i]);
    for (let j = 0; j < nn.length; j++) { norm += nn[j]; map.push(i); }
  }
  const idx = norm.indexOf(n);
  if (idx < 0) return t;
  const ini = map[idx];
  const fin = (map[idx + n.length - 1] != null ? map[idx + n.length - 1] : ini) + 1;
  return <>{t.slice(0, ini)}<mark>{t.slice(ini, fin)}</mark>{t.slice(fin)}</>;
}

// ── Agrupación por caso ───────────────────────────────────────
// Un radicado con número es un caso (esRadicadoDeCaso); las filas V2 sin
// número van sueltas: cada una con clave propia (fase 0). La clave va en
// mayúsculas: «Oficio-…» y «OFICIO-…» son el mismo radicado.
function _claveGrupoBQ(c) {
  return c.tipo === 'V2' ? 'v2:' + c.id : c.nRad;
}
// La fila que representa al grupo en la lista: la viva. Si hay varias vivas,
// la iniciada; entre completadas, la más reciente.
const _ORDEN_REP_BQ = { INICIADO: 0, ASIGNADO: 1, PENDIENTE: 2, COMPLETADO: 3, CERRADO: 4 };
function _repDeBQ(filas) {
  let mejor = null;
  for (let i = 0; i < filas.length; i++) {
    const c = filas[i];
    if (!mejor) { mejor = c; continue; }
    const a = _ORDEN_REP_BQ[c.estado] != null ? _ORDEN_REP_BQ[c.estado] : 9;
    const b = _ORDEN_REP_BQ[mejor.estado] != null ? _ORDEN_REP_BQ[mejor.estado] : 9;
    const ta = (c.fCierre || c.fVis) ? (c.fCierre || c.fVis).getTime() : 0;
    const tb = (mejor.fCierre || mejor.fVis) ? (mejor.fCierre || mejor.fVis).getTime() : 0;
    if (a < b || (a === b && a === 3 && ta > tb)) mejor = c;
  }
  return mejor;
}
// Cuántos casos (grupos) cumplen el predicado: cuenta una vez por radicado.
function _nGruposBQ(universo, pred) {
  const visto = new Map();
  let n = 0;
  for (let i = 0; i < universo.length; i++) {
    const c = universo[i];
    if (visto.get(c.clave) === 1) continue;
    if (pred(c)) { visto.set(c.clave, 1); n++; }
    else if (!visto.has(c.clave)) visto.set(c.clave, 0);
  }
  return n;
}

// ── Vistas ────────────────────────────────────────────────────
// Las de fábrica son solo las que un chip no resuelve (revisión de
// arquitectura 2026-10-27, punto 4): «Todos los casos» es no marcar chips
// (o «Limpiar todo»), «Lo vivo» y «Por asignar» son chips de estado y «Mías en
// curso» es Mis visitas. Quedan las dos que cruzan estado con otra condición.
function _vistasBaseBQ(usuario, hoy) {
  const pm = _iniMesBQ(hoy.getFullYear(), hoy.getMonth() - 1);
  return [
    // Ocupa el lugar de «Completadas sin informe» (2026-10-13): el informe ya
    // no es un faltante. Iniciadas con acta, registro y orden escaneada.
    { id: 'cerrar', n: 'Listas para cerrar', s: { estados: ['INICIADO'], listas: true } },
    { id: 'mes', n: 'Completadas en ' + _MESES_ES[pm.getMonth()], s: { estados: ['COMPLETADO'], campo: 'cierre', desde: _isoBQ(pm), hasta: _isoBQ(_finMesBQ(pm.getFullYear(), pm.getMonth())) } },
  ].filter(v => v.id !== 'cerrar' || puede('completar', usuario));
}
function _leerVistasPropiasBQ() {
  try { return JSON.parse(localStorage.getItem(BQ_VISTAS_KEY)) || []; } catch (e) { return []; }
}
function _guardarVistasPropiasBQ(lista) {
  try { localStorage.setItem(BQ_VISTAS_KEY, JSON.stringify(lista)); } catch (e) { /* sin almacenamiento */ }
}
// Lo que cambia respecto de los filtros vacíos (sin `yo`, que es de sesión):
// la firma de una vista y lo que viaja en el enlace.
function _diffBQ(S) {
  const d = filtrosBuscarVacios();
  const o = {};
  Object.keys(d).forEach(k => {
    if (k === 'yo') return;
    if (JSON.stringify(S[k]) !== JSON.stringify(d[k])) o[k] = S[k];
  });
  return o;
}

// ── Estado inicial ────────────────────────────────────────────
// Orden: enlace (#f=) > preferencia de Inicio o Equipo (BUSCAR_PREFS_KEY:
// estados o visitador).
function _initSBQ(usuario) {
  const S = filtrosBuscarVacios();
  S.yo = String(usuario && usuario.usuario || '').toUpperCase().trim();
  try {
    const prefs = JSON.parse(sessionStorage.getItem(BUSCAR_PREFS_KEY));
    if (prefs && Array.isArray(prefs.filtrosEstado)) {
      S.estados = normEstadosBuscar(prefs.filtrosEstado);
    }
    // Administración › Equipo lo escribía y nadie lo leía: Buscar abría sin
    // el filtro de esa persona.
    if (prefs && Array.isArray(prefs.filtrosVisitador)) {
      S.visitador = prefs.filtrosVisitador.filter(Boolean);
    }
  } catch (e) { /* modo privado */ }
  const m = (location.hash || '').match(/(?:^|[#&])f=([^&]+)/);
  if (m) {
    try {
      const diff = JSON.parse(decodeURIComponent(m[1]));
      if (diff && typeof diff === 'object') {
        Object.keys(filtrosBuscarVacios()).forEach(k => {
          if (k !== 'yo' && diff[k] !== undefined) S[k] = diff[k];
        });
      }
    } catch (e) { /* enlace roto: se ignora */ }
  }
  return S;
}

// ═══════════════════════════════════════════════════════════════
// BuscarScreen
// ═══════════════════════════════════════════════════════════════
function BuscarScreen({ usuario, onContinuar, onNuevaVisita }) {
  const [datos, setDatos]       = useStateB([]);
  const [cargando, setCargando] = useStateB(true);
  const [error, setError]       = useStateB('');

  const veTodo = veTodasLasVisitas(usuario);
  const [filters, setS]               = useStateB(() => _initSBQ(usuario));
  // Un enlace o una vista guardada puede traer filtros que ya no se ofrecen.
  const S = useMemoB(() => veTodo ? filters : { ...filters, visitador: [], prio: [] }, [filters, veTodo]);
  const [qInput, setQInput]     = useStateB(S.q);
  const [orden, setOrden]       = useStateB('urg');
  const [selClave, setSelClave] = useStateB(null);
  // Visita del caso que muestra la ficha ({ clave, idx }); null = la que
  // representa al caso en la lista (la viva).
  const [visitaSel, setVisitaSel] = useStateB(null);
  const [limite, setLimite]     = useStateB(BQ_LIMITE_INICIAL);
  const [idxBarrios, setIdxBarrios] = useStateB(null);
  const [vistasPropias, setVistasPropias] = useStateB(_leerVistasPropiasBQ);
  const [guardandoVista, setGuardandoVista] = useStateB(false);
  const [filtrosAbiertos, setFiltrosAbiertos] = useStateB(false);
  const [toastBQ, setToastBQ]   = useStateB('');
  const [exportando, setExportando] = useStateB(false);
  const [modalIdx, setModalIdx] = useStateB(null);   // visita abierta en «Ver datos»
  const toastRef = useRefB(null);
  // Buscar en tabla (2026-12-04): forma y casilla en el equipo; las columnas
  // son las mismas de Exportar (BQ_EXP_KEY), así que la tabla y el Excel
  // muestran lo mismo.
  const [tablaPref, setTablaPref] = useStateB(_leerTablaPrefBQ);
  const [colsTabla, setColsTabla] = useStateB(_leerColsBQ);
  const [ordenT, setOrdenT]       = useStateB(null);    // { k, dir } o null = el de «Ordenar»
  const [limiteT, setLimiteT]     = useStateB(BQT_LIMITE);
  const [colsAbierto, setColsAbierto] = useStateB(false);
  // Menú «⋯» de la cabecera de resultados: Exportar y Copiar enlace (2026-12-09).
  const [masAbierto, setMasAbierto] = useStateB(false);
  const masRef = useRefB(null);
  useEffectB(() => {
    if (!masAbierto) return;
    const fuera = e => { if (masRef.current && !masRef.current.contains(e.target)) setMasAbierto(false); };
    const esc = e => { if (e.key === 'Escape') setMasAbierto(false); };
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', fuera); document.removeEventListener('keydown', esc); };
  }, [masAbierto]);
  const anchoTabla = useMinAnchoBQ(BQT_ANCHO);

  // Sugerencias de la casilla: lista + índice activo.
  const [sug, setSug] = useStateB([]);
  const [sugAct, setSugAct] = useStateB(-1);

  // ── Estado para acciones de gestión admin ──
  const [inspectores, setInspectores] = useStateB([]);
  // Asignar, desasignar, completar y seguimiento (gestion-visita.jsx).
  const gestionAdmin = useGestionVisita({ datos, recargar: () => cargar(true) });
  const [registrando, setRegistrando] = useStateB(false);    // «Registrar radicado» abierto
  const [registrado, setRegistrado] = useStateB(null);       // resumen de lo recién registrado

  const inputBuscarRef = useRefB(null);
  const conPanelAncho = useMinAnchoBQ(BQ_ANCHO_PANEL);
  // En tabla no hay panel lateral: le quitaría media pantalla. El renglón abre
  // la hoja de «Ver datos».
  const enTabla = anchoTabla && tablaPref.forma === 'tabla';
  const porVisita = enTabla && !!tablaPref.porVisita;
  const conPanel = conPanelAncho && !enTabla;
  const canAssign = puede('asignar', usuario);
  const canComplete = puede('completar', usuario);
  const canExport = puede('exportar', usuario);
  const canRegister = puede('radicar', usuario);
  // Radicador (2026-12-03): ve todos los casos en solo lectura y registra PQR.
  const radicador = esRadicador(usuario.rol);
  const hoy = useMemoB(() => new Date(), []);

  const activos = activosBuscar(S);
  const nQuien = S.visitador.length + (S.mias ? 1 : 0);   // el resto de «quien» va en «Más filtros»
  const nActivos = activos.total;

  // ── Carga de datos ──
  useEffectB(() => { cargar(); }, []);
  useEffectB(() => suscribirVisitas(() => cargar(false, true)), []);
  useEffectB(() => {
    _cargarIdxBarriosBQ().then(setIdxBarrios).catch(() => {});
  }, []);

  async function cargar(forzar, silencioso) {
    if (!silencioso) { setCargando(true); setError(''); }
    try {
      // Buscar es la única pantalla que suma las NO COMPETENCIA: un radicado
      // viejo se busca aunque ya no se gestione (salen como «Cerradas sin visita»).
      const r = await leerVisitas(forzar ? { forzar: true } : undefined);
      setDatos(r.noCompetencia && r.noCompetencia.length ? r.datos.concat(r.noCompetencia) : r.datos);
    } catch (e) { if (!silencioso) setError(e.message); }
    setCargando(false);
  }

  // Visitadores activos (filtro Quién y sugerencias) desde USUARIOS.
  useEffectB(() => {
    if (!veTodo && !canAssign) return;
    listarInspectoresActivos().then(lista => setInspectores(lista || []))
      .catch(() => {});
  }, [veTodo, canAssign]);

  // Escucha del generador F-GGO-43 (pestaña hija): registra el link en BD.
  useEffectB(() => {
    function onMsg(ev) {
      if (ev.origin !== window.location.origin) return;
      var m = ev && ev.data;
      if (m && m.tipo === 'informe-f43-subido' && m.link) {
        setDatos(prev => prev.map(r =>
          r._idx === parseInt(m.fila, 10)
            ? { ...r, 'LINK_DOCX_INFORME': m.link }
            : r
        ));
      }
    }
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  // ── Casos y filtrado ──
  // Un caso preparado por fila (E5b), con su clave de grupo. `hoy` fijo por
  // sesión: los días no cambian a mitad de lista.
  const casos = useMemoB(() => {
    const l = datos.map(f => prepararCasoBuscar(f, idxBarrios, hoy));
    l.forEach(c => { c.clave = _claveGrupoBQ(c); });
    return l;
  }, [datos, idxBarrios, hoy]);

  // El inspector ve lo suyo, las pendientes y las completadas (regla de
  // siempre); admin y supervisor, todo.
  const universo = useMemoB(
    () => universoBuscar(casos, usuario, usuario.usuario),
    [casos, usuario]);

  // Filas que pasan → grupos → representante. La lista es de casos, no de
  // visitas: un radicado con varias visitas ocupa una fila.
  const lista = useMemoB(() => {
    const pasan = filtrarBuscar(universo, S);
    const g = new Map();
    pasan.forEach(c => {
      if (!g.has(c.clave)) g.set(c.clave, []);
      g.get(c.clave).push(c);
    });
    const todas = new Map();
    universo.forEach(c => {
      if (!todas.has(c.clave)) todas.set(c.clave, []);
      todas.get(c.clave).push(c);
    });
    const reps = [];
    g.forEach((filas, clave) => {
      const rep = _repDeBQ(filas);
      rep.todas = todas.get(clave) || filas;
      rep.pasan = filas;   // «Una fila por visita» de la tabla
      rep.nVisitasGrupo = rep.todas.filter(c => c.estado !== 'PENDIENTE').length;
      reps.push(rep);
    });
    return ordenarCasosBuscar(reps, orden, S.q);
  }, [universo, S, orden]);

  // Conteos por estado SIN la selección de estado (facetas): cuentan casos,
  // sobre los grupos del universo base.
  const conteosEstado = useMemoB(() => {
    const base = filtrarBuscar(universo, S, 'estado');
    const contados = new Map();
    const c = { PENDIENTE: 0, ASIGNADO: 0, INICIADO: 0, COMPLETADO: 0, CERRADO: 0 };
    // El caso cuenta en el estado de la fila que lo representa en la lista
    // (_repDeBQ): antes contaba la primera que aparecía, y un caso con la
    // visita 1 completada y la 2 iniciada salía como «Completadas 1».
    base.forEach(x => {
      if (!contados.has(x.clave)) contados.set(x.clave, []);
      contados.get(x.clave).push(x);
    });
    contados.forEach(filas => {
      const rep = _repDeBQ(filas);
      if (rep && c[rep.estado] != null) c[rep.estado]++;
    });
    return c;
  }, [universo, S]);
  // Bases de «Dónde» y «Cuándo»: todo menos su propio filtro (E5c2).
  const baseLugar = useMemoB(() => filtrarBuscar(universo, S, 'lugar'), [universo, S]);
  const baseFecha = useMemoB(() => filtrarBuscar(universo, S, 'fecha'), [universo, S]);
  const totalGrupos = useMemoB(() => new Set(universo.map(c => c.clave)).size, [universo]);

  // «También coinciden N completadas»: no se esconden en silencio. Cuenta los
  // casos que ya no están en la lista (ni por estado ni por coincidencia exacta).
  const completadasOcultas = useMemoB(() => {
    if (!S.q || !S.estados.length || S.estados.indexOf('COMPLETADO') !== -1) return 0;
    const visibles = new Set(lista.map(c => c.clave));
    return _nGruposBQ(universo, c =>
      c.estado === 'COMPLETADO' && !visibles.has(c.clave) && pasaBuscar(c, S, 'estado'));
  }, [universo, S, lista]);

  // ── Filtros del panel, con conteo facetado (cuentan casos) ──
  const faceta = useCallbackB((pred) => _nGruposBQ(universo, pred), [universo]);
  const conteoGrupo = useCallbackB((valor, grupo, coincideValor) =>
    faceta(c => pasaBuscar(c, S, grupo) && coincideValor(c, valor)), [faceta, S]);

  // Valores presentes para los grupos sin lista fija.
  const valoresInfr = useMemoB(() => {
    const m = new Map();
    universo.forEach(c => c.infr.forEach(x => { if (x) m.set(x, (m.get(x) || 0) + 1); }));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
  }, [universo]);
  const valoresObra = useMemoB(() => {
    const s = new Set();
    universo.forEach(c => { if (c.obra) s.add(c.obra); });
    return [...s];
  }, [universo]);
  const veredasU = useMemoB(() => {
    const s = new Set();
    universo.forEach(c => { if (c.vereda) s.add(c.vereda); });
    return [...s].sort();
  }, [universo]);
  const barriosPot = idxBarrios ? idxBarrios.lista.map(b => b.n) : [];

  // ── Selección (ficha) ──
  const sel = conPanel ? (lista.find(c => c.clave === selClave) || lista[0] || null) : null;
  const elegir = (c) => { setSelClave(c.clave); setVisitaSel(null); };
  // La visita del caso en la ficha: la elegida en «Visitas del caso» o, si no
  // hay (o ya no está en el caso), la representante.
  const selVisita = sel
    ? ((visitaSel && visitaSel.clave === sel.clave && sel.todas.find(c => c.f._idx === visitaSel.idx)) || sel)
    : null;

  // «Registrar radicado» (2026-10-29): lo tecleado es un radicado que no está
  // en la base (ni como reiterado). `noEstaEnBase` sin mirar el rol, para
  // decirle al inspector a quién pedírselo.
  const noEstaEnBase = useMemoB(() => radicadoDisponible(S.q, datos), [S.q, datos]);
  const puedeRegistrar = noEstaEnBase && canRegister;
  // Una dirección que no tiene ningún caso: a admin y supervisores se les
  // ofrece registrar la PQR con esa dirección; al inspector, pedírselo al
  // administrador. Ya no se ofrece abrir un caso de oficio desde aquí
  // (2026-12-03, decisión del usuario). Mira toda la base, no solo los chips.
  const sinCasoEnDir = useMemoB(
    () => (!noEstaEnBase && S.q ? oficioDesdeBuscar(S.q, datos) : null),
    [S.q, datos, noEstaEnBase]);
  const puedeRegistrarDir = !!sinCasoEnDir && canRegister;
  useEffectB(() => { setRegistrando(false); setRegistrado(null); }, [S.q]);
  function alRegistrar(resumen) {
    setRegistrando(false);
    setRegistrado(resumen);
    invalidarCache('visitas'); cargar(true);
  }

  // ── Acciones sobre S ──
  const parcharS = (parche) => setS(prev => Object.assign({}, prev, parche));
  const toggleEnArr = (arr, v) => arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v];
  function limpiarTodo() {
    setQInput(''); setSug([]); setSugAct(-1);
    setS(() => { const base = filtrosBuscarVacios(); base.yo = String(usuario.usuario || '').toUpperCase(); return base; });
  }

  // Debounce: cada tecla filtra la lista (barato) pero no reordena 2000 filas
  // por golpe. Las sugerencias se recalculan en el mismo lapso.
  useEffectB(() => {
    const id = setTimeout(() => {
      setS(prev => prev.q === qInput.trim() ? prev : Object.assign({}, prev, { q: qInput.trim() }));
    }, 160);
    return () => clearTimeout(id);
  }, [qInput]);

  // Cambió un filtro: la paginación vuelve al inicio.
  useEffectB(() => { setLimite(BQ_LIMITE_INICIAL); setLimiteT(BQT_LIMITE); }, [S, orden]);

  // ── Tabla ──
  const cambiarTablaPref = (parche) => setTablaPref(prev => {
    const n = Object.assign({}, prev, parche);
    try { localStorage.setItem(BQT_PREF_KEY, JSON.stringify(n)); } catch (e) { /* sin almacenamiento */ }
    return n;
  });
  const cambiarColsTabla = (claves) => {
    const orden = BQ_EXP_COLS.map(c => c[1]);
    const l = [...new Set(claves)].filter(k => orden.indexOf(k) !== -1).sort((a, b) => orden.indexOf(a) - orden.indexOf(b));
    setColsTabla(l);
    try { localStorage.setItem(BQ_EXP_KEY, JSON.stringify(l)); } catch (e) { /* sin almacenamiento */ }
  };
  const colsVisibles = useMemoB(
    () => columnasTablaBuscar(BQ_EXP_COLS, colsTabla, { veTodo, porVisita }),
    [colsTabla, veTodo, porVisita]);
  // Renglones: los de la lista (o sus visitas) y, si se tocó un encabezado,
  // ordenados por esa columna. Una columna que ya no se ve no ordena.
  const colOrdenT = ordenT && colsVisibles.find(c => c[1] === ordenT.k);
  const filasTabla = useMemoB(() => {
    if (!enTabla) return [];
    const l = filasTablaBuscar(lista, porVisita);
    return colOrdenT ? ordenarTablaBuscar(l, colOrdenT[3], ordenT.dir) : l;
  }, [enTabla, lista, porVisita, colOrdenT, ordenT]);
  useEffectB(() => { setLimiteT(BQT_LIMITE); }, [porVisita, ordenT]);
  // Encabezado: 1.er toque de menor a mayor, 2.º al revés, 3.º vuelve a «Ordenar».
  const ordenarPorCol = (k) => setOrdenT(prev =>
    !prev || prev.k !== k ? { k, dir: 1 } : prev.dir === 1 ? { k, dir: -1 } : null);
  const verDatosTabla = (c) => verDatosFila(c.f, c.todas || universo.filter(x => x.clave === c.clave));

  // La preferencia de Inicio («Ver en Buscar» con estados) sigue viva: se
  // escribe al cambiar la selección de estado para que volver de otra
  // pantalla no la pise con la vieja.
  useEffectB(() => {
    try { sessionStorage.setItem(BUSCAR_PREFS_KEY, JSON.stringify({ filtrosEstado: S.estados })); } catch (e) {}
  }, [S.estados]);

  // "/" enfoca la casilla; Esc la limpia. ↑/↓ recorren la lista con panel.
  useEffectB(() => {
    function onKey(e) {
      const t = e.target;
      const escribiendo = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if (e.key === '/' && !escribiendo) {
        e.preventDefault();
        inputBuscarRef.current && inputBuscarRef.current.focus();
      } else if (e.key === 'Escape' && filtrosAbiertos) {
        setFiltrosAbiertos(false);
      } else if (e.key === 'Escape' && t === inputBuscarRef.current && !sug.length) {
        // Con sugerencias abiertas, el primer Escape solo las cierra
        // (lo hace el onKeyDown del input).
        setQInput(''); parcharS({ q: '' });
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && conPanel && !escribiendo && lista.length) {
        e.preventDefault();
        const i = lista.findIndex(c => c.clave === (sel ? sel.clave : ''));
        const j = Math.max(0, Math.min(lista.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
        if (lista[j] && j !== i) {
          setSelClave(lista[j].clave);
          const f = document.querySelector('.tv.sel');
          f && f.scrollIntoView({ block: 'nearest' });
        }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [filtrosAbiertos, conPanel, lista, sel, sug]);

  // Al abrir el cajón de filtros con la lista recorrida, subirlo a la vista
  // (queda oculto tras el bloque fijo). <900 scrollea el documento;
  // desde 900 scrollea #content-desktop.
  useEffectB(() => {
    if (!filtrosAbiertos) return;
    const panel = document.getElementById('buscar-filtros');
    const fijo = document.querySelector('.buscar-fijo');
    if (!panel || !fijo) return;
    const delta = panel.getBoundingClientRect().top - fijo.getBoundingClientRect().bottom;
    if (delta >= 0) return;
    const cont = panel.closest('#content-desktop');
    if (cont && cont.scrollHeight > cont.clientHeight) cont.scrollBy(0, delta);
    else window.scrollBy(0, delta);
  }, [filtrosAbiertos]);

  function toast(msg) {
    setToastBQ(msg);
    clearTimeout(toastRef.current);
    toastRef.current = setTimeout(() => setToastBQ(''), 2600);
  }

  // ── Sugerencias de la casilla ──
  function calcularSugerencias(texto) {
    const n = _normBQ(texto);
    if (n.length < 2) return [];
    const out = [];
    const enLugar = c => pasaBuscar(c, S, ['lugar', 'q']);
    const f = _interpretarFechaBQ(texto, hoy);
    if (f) [['rad', 'Radicados', 'fRad'], ['vis', 'Visitados', 'fVis'], ['cierre', 'Cerrados', 'fCierre']].forEach(par => {
      const campo = par[2];
      const k = _nGruposBQ(universo, c => {
        const d = c[campo];
        return d && d >= f.a && d <= f.b && pasaBuscar(c, S, ['fecha', 'q']);
      });
      out.push({ g: 'Fecha', titulo: par[1] + ' ' + f.l, n: k, aplicar: () => parcharS({ campo: par[0], desde: _isoBQ(f.a), hasta: _isoBQ(f.b) }) });
    });
    const mc = n.match(/^(?:COMUNA|C)\s*(\d{1,2})$/);
    if (mc) {
      const k = String(+mc[1]);
      const existe = universo.some(c => !c.rural && c.comuna === k);
      if (existe) out.push({ g: 'Comuna', titulo: 'Comuna ' + k, n: _nGruposBQ(universo, c => c.comuna === k && enLugar(c)), aplicar: () => parcharS({ comunas: S.comunas.indexOf(k) === -1 ? S.comunas.concat([k]) : S.comunas }) });
    }
    barriosPot.filter(b => _normBQ(b).indexOf(n) !== -1).slice(0, 5).forEach(b =>
      out.push({ g: 'Barrio del POT', titulo: b, sub: 'Comuna ' + _comunaDeBarrioBuscar(b), n: _nGruposBQ(universo, c => c.barrio === b && enLugar(c)), aplicar: () => parcharS({ barrios: S.barrios.indexOf(b) === -1 ? S.barrios.concat([b]) : S.barrios }) }));
    veredasU.filter(v => _normBQ(v).indexOf(n) !== -1).slice(0, 3).forEach(v =>
      out.push({ g: 'Vereda', titulo: 'Vda. ' + v, n: _nGruposBQ(universo, c => c.vereda === v && enLugar(c)), aplicar: () => parcharS({ veredas: S.veredas.indexOf(v) === -1 ? S.veredas.concat([v]) : S.veredas }) }));
    if (veTodo) inspectores.map(u => String(u.nombre || '').toUpperCase())
      .filter(v => _normBQ(v).split(' ').some(p => p.startsWith(n)))
      .forEach(v => out.push({
        g: 'Visitador', titulo: titleCaseNombre(v),
        n: _nGruposBQ(universo, c => c.vis.indexOf(v) !== -1 && pasaBuscar(c, S, ['visitador', 'q'])),
        aplicar: () => parcharS({ visitador: S.visitador.indexOf(v) === -1 ? S.visitador.concat([v]) : S.visitador }),
      }));
    if (/\d{4,}/.test(n)) {
      const vistos = new Set();
      for (const c of universo) {
        if (vistos.has(c.clave)) continue;
        if (c.nRad.startsWith(n) || c.nReit.some(r => r.startsWith(n))) {
          vistos.add(c.clave);
          out.push({
            g: 'Caso', titulo: c.rad, sub: c.dir + ' · ' + (BQ_EST_L[c.estado] || c.estado || '').toLowerCase().replace(/s$/, ''), n: null,
            aplicar: () => { setQInput(c.rad); parcharS({ q: c.rad }); setSelClave(c.clave); },
          });
          if (vistos.size >= 4) break;
        }
      }
    }
    return out;
  }

  const onChangeQ = (v) => {
    setQInput(v);
    setSugAct(-1);
    setSug(calcularSugerencias(v));
  };
  const aplicarSug = (i) => {
    const s = sug[i];
    if (!s) return;
    if (s.g !== 'Caso') { setQInput(''); parcharS({ q: '' }); }
    s.aplicar();
    setSug([]); setSugAct(-1);
  };
  const onKeyQ = (e) => {
    if (e.key === 'ArrowDown' && sug.length) { e.preventDefault(); setSugAct((sugAct + 1) % sug.length); }
    else if (e.key === 'ArrowUp' && sug.length) { e.preventDefault(); setSugAct((sugAct - 1 + sug.length) % sug.length); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (sugAct >= 0) aplicarSug(sugAct);
      else { setSug([]); }
    } else if (e.key === 'Escape' && sug.length) { setSug([]); setSugAct(-1); }
  };

  // ── Vistas ──
  const firmaVista = v => { const n = Object.assign(filtrosBuscarVacios(), v.s); n.estados = normEstadosBuscar(n.estados); return JSON.stringify(_diffBQ(n)); };
  const firmaActual = JSON.stringify(_diffBQ(S));
  const vistasTodas = _vistasBaseBQ(usuario, hoy).concat(vistasPropias.map(v => Object.assign({ propia: true }, v)));
  const contarVista = (v) => _nGruposBQ(universo, c => pasaBuscar(c, Object.assign(filtrosBuscarVacios(), v.s)));
  function aplicarVista(v) {
    setQInput(v.s.q || '');
    setS(prev => { const n = Object.assign(filtrosBuscarVacios(), { yo: prev.yo }, v.s); n.estados = normEstadosBuscar(n.estados); return n; });
    // Una vista propia recuerda también la forma, las columnas y la casilla
    // (2026-12-04, decisión del usuario). Las de fábrica y las viejas no traen `t`.
    if (v.t) {
      cambiarTablaPref({ forma: v.t.forma === 'tabla' ? 'tabla' : 'lista', porVisita: !!v.t.porVisita });
      if (Array.isArray(v.t.cols) && v.t.cols.length) cambiarColsTabla(v.t.cols);
      setOrdenT(null);
    }
  }
  function guardarVista(nombre) {
    nombre = (nombre || '').trim();
    if (!nombre) return false;
    const t = { forma: enTabla ? 'tabla' : 'lista', porVisita: !!tablaPref.porVisita, cols: colsTabla };
    const nuevas = vistasPropias.concat([{ id: 'p' + Date.now(), n: nombre, s: _diffBQ(S), t }]);
    setVistasPropias(nuevas);
    _guardarVistasPropiasBQ(nuevas);
    toast('Vista «' + nombre + '» guardada en este equipo');
    return true;
  }
  function quitarVistaPropia(id) {
    const nuevas = vistasPropias.filter(v => v.id !== id);
    setVistasPropias(nuevas);
    _guardarVistasPropiasBQ(nuevas);
  }
  function copiarEnlace() {
    const diff = _diffBQ(S);
    let ok = false;
    try {
      history.replaceState(null, '', '#f=' + encodeURIComponent(JSON.stringify(diff)));
      navigator.clipboard.writeText(location.href);
      ok = true;
    } catch (e) { /* sin portapapeles */ }
    toast(ok ? 'Enlace copiado: abre Buscar con estos mismos filtros'
             : 'No se pudo copiar; la dirección quedó en la barra');
  }

  // ── Ver datos (<1200) con la gestión del admin dentro ──
  const gestionDe = (rep) => !canAssign && !canComplete ? null : (
    <GestionVisita f={rep.f} todas={rep.todas.map(c => c.f)}
      inspectores={inspectores} acciones={gestionAdmin} onNuevaVisita={onNuevaVisita} />
  );
  // Con varias visitas en el caso, la hoja trae «Visitas del caso» para
  // pasar de una a otra (mismo selector que el panel).
  const extraVD = (todas) => todas.length < 2 ? null : {
    visitas: todas.map(c => c.f),
    onElegirVisita: fv => verDatosFila(fv, todas),
  };
  const verDatosFila = (f, todas) => {
    setModalIdx(f._idx);
    window.abrirVisitaDetail && window.abrirVisitaDetail(f, gestionDe({ f, todas }), extraVD(todas));
  };
  const verDatos = (rep) => verDatosFila(rep.f, rep.todas);
  // Un caso de la misma placa (avisos de «Registrar radicado» y del oficio):
  // la hoja de «Ver datos», encima de lo que se está escribiendo.
  const verCasoFila = (f) => {
    const c = universo.find(x => x.f._idx === f._idx);
    if (c) verDatosFila(c.f, universo.filter(x => x.clave === c.clave));
    else if (window.abrirVisitaDetail) window.abrirVisitaDetail(f);   // de otro inspector: solo lectura
  };
  // «Ver datos» guarda una copia de la fila y de la gestión: sin esto, tras
  // completar o asignar desde ahí seguía mostrando el estado de antes, y el
  // panel de inspectores no abría (sus props quedaban congeladas).
  useEffectB(() => {
    if (modalIdx == null || !window.refrescarVisitaDetail) return;
    const c = universo.find(x => x.f._idx === modalIdx);
    if (!c) return;
    const todas = universo.filter(x => x.clave === c.clave);
    window.refrescarVisitaDetail(c.f, gestionDe({ f: c.f, todas }), extraVD(todas));
  }, [universo, modalIdx, gestionAdmin.busyFila, gestionAdmin.asignandoFila, inspectores, usuario]);
  // «Asignar» en la fila: elige el caso y deja el panel de inspectores abierto.
  const asignarDesdeFila = (rep) => {
    gestionAdmin.setAsignandoFila(rep.f._idx);
    if (conPanel) elegir(rep);
    else verDatos(rep);
  };

  // ── Chips activos de la cabecera de resultados ──
  const chipsActivos = useMemoB(() => {
    const ch = [];
    if (S.q) ch.push({ k: 'q', l: '«' + S.q + '»', quitar: () => { setQInput(''); parcharS({ q: '' }); } });
    S.comunas.forEach(k => ch.push({ k: 'com' + k, l: 'Comuna ' + k, quitar: () => parcharS({ comunas: S.comunas.filter(x => x !== k), barrios: S.barrios.filter(b => _comunaDeBarrioBuscar(b) !== k) }) }));
    S.barrios.forEach(b => ch.push({ k: 'bar' + b, l: b, quitar: () => parcharS({ barrios: S.barrios.filter(x => x !== b) }) }));
    if (S.rural) ch.push({ k: 'rural', l: 'Rural', quitar: () => parcharS({ rural: false, veredas: [] }) });
    S.veredas.forEach(v => ch.push({ k: 'ver' + v, l: 'Vda. ' + v, quitar: () => parcharS({ veredas: S.veredas.filter(x => x !== v) }) }));
    if (S.sinPot) ch.push({ k: 'sinpot', l: 'Sin barrio POT', quitar: () => parcharS({ sinPot: false }) });
    if (S.desde || S.hasta) {
      const campos = { rad: 'Radicado', asig: 'Asignación', vis: 'Visita', cierre: 'Cierre', cit: 'Citación' };
      const fmt = iso => iso ? formatearFecha(new Date(iso.split('-')[0], iso.split('-')[1] - 1, iso.split('-')[2])) : '';
      ch.push({ k: 'fecha', l: (campos[S.campo] || 'Radicado') + ': ' + (S.desde ? fmt(S.desde) : '…') + ' – ' + (S.hasta ? fmt(S.hasta) : 'hoy'), quitar: () => parcharS({ desde: '', hasta: '' }) });
    }
    S.visitador.forEach(v => ch.push({ k: 'opv' + v, l: titleCaseNombre(v), quitar: () => parcharS({ visitador: S.visitador.filter(x => x !== v) }) }));
    if (S.mias) ch.push({ k: 'mias', l: 'Mías', quitar: () => parcharS({ mias: false }) });
    S.tipo.forEach(v => ch.push({ k: 'tipo' + v, l: BQ_TIPO_L[v] || v, quitar: () => parcharS({ tipo: S.tipo.filter(x => x !== v) }) }));
    S.nvis.forEach(v => ch.push({ k: 'nvis' + v, l: v === 'seg' ? 'Seguimiento' : 'Primera visita', quitar: () => parcharS({ nvis: S.nvis.filter(x => x !== v) }) }));
    if (S.reit) ch.push({ k: 'reit', l: 'Con reiterados', quitar: () => parcharS({ reit: false }) });
    S.prio.forEach(v => ch.push({ k: 'prio' + v, l: v === 'Sin análisis' ? 'Sin prioridad' : 'Prioridad ' + v.toLowerCase(), quitar: () => parcharS({ prio: S.prio.filter(x => x !== v) }) }));
    S.infr.forEach(v => ch.push({ k: 'infr' + v, l: (v.split(':')[0] || v).trim(), quitar: () => parcharS({ infr: S.infr.filter(x => x !== v) }) }));
    if (S.susp) ch.push({ k: 'susp', l: 'Con suspensión', quitar: () => parcharS({ susp: false }) });
    if (S.orden) ch.push({ k: 'orden', l: 'Con orden', quitar: () => parcharS({ orden: false }) });
    S.lic.forEach(v => ch.push({ k: 'lic' + v, l: 'Licencia ' + (v === 'SI' ? 'sí' : 'no'), quitar: () => parcharS({ lic: S.lic.filter(x => x !== v) }) }));
    S.obra.forEach(v => ch.push({ k: 'obra' + v, l: v === 'Terminada' ? 'Obra terminada' : 'Obra en proceso', quitar: () => parcharS({ obra: S.obra.filter(x => x !== v) }) }));
    S.falta.forEach(v => {
      const f = BUSCAR_FALTAS.find(x => x[0] === v);
      ch.push({ k: 'falta' + v, l: f ? f[1] : v, quitar: () => parcharS({ falta: S.falta.filter(x => x !== v) }) });
    });
    if (S.listas) ch.push({ k: 'listas', l: 'Listas para cerrar', quitar: () => parcharS({ listas: false }) });
    return ch;
  }, [S]);
  const chipsPanel = chipsActivos.filter(c => c.k !== 'q');
  // «Quitar filtros» solo cuando hay algo que quitar: texto, estados o panel.
  const hayFiltros = !!S.q || !!qInput.trim() || S.estados.length > 0 || chipsPanel.length > 0;

  const listo = !cargando && !error;
  const escalon = useEscalera(cargando);
  const visibles = lista.slice(0, limite);
  const ocultos = Math.max(0, lista.length - limite);

  // Divisores en orden urg: lo vivo, luego «Completadas» y al final
  // «Cerradas sin visita». Guarda el grupo de la fila anterior.
  let grupoPrevio = null;

  // ── Render ──
  return (
    <div className="pantalla activa pad-bottom buscar-pantalla">
      {/* Título + casilla + estados en un bloque fijo (.titulo-fijo): en
          móvil la casilla queda a mano mientras se recorre la lista. */}
      <div className="titulo-fijo buscar-fijo bq-cab-fija">
        <div className="bq-cab">
          <div className="page-title">Buscar</div>
          <div className="bq-omni">
            <span className="bq-lupa" aria-hidden="true"><Icon.Search size={16} /></span>
            <input type="text" ref={inputBuscarRef} value={qInput}
              aria-label="Buscar radicado, orden de policía, dirección, barrio, fecha o visitador"
              placeholder={conPanel ? 'Radicado, dirección, barrio, «sep 2026», «c4», nombre…' : 'Radicado, dirección, barrio…'}
              onChange={e => onChangeQ(e.target.value)}
              onKeyDown={onKeyQ}
              onBlur={() => setTimeout(() => { setSug([]); setSugAct(-1); }, 150)} />
            <span className="bq-kbd" aria-hidden="true">/</span>
            {qInput && (
              <button type="button" className="bq-q-x" aria-label="Limpiar búsqueda"
                onClick={() => { setQInput(''); parcharS({ q: '' }); setSug([]); inputBuscarRef.current && inputBuscarRef.current.focus(); }}>
                <Icon.Close size={14} />
              </button>
            )}
            {sug.length > 0 && (
              <div className="bq-sug" role="listbox" aria-label="Sugerencias"
                onMouseDown={e => e.preventDefault()}>
                <div className="bq-sug-ayuda">La lista ya se filtra por el texto. Para convertirlo en filtro: <kbd>↑</kbd><kbd>↓</kbd> y <kbd>Enter</kbd></div>
                {sug.map((s, i) => (
                  <React.Fragment key={i}>
                    {(i === 0 || sug[i - 1].g !== s.g) && <div className="bq-sug-g">{s.g}</div>}
                    <button type="button" role="option" aria-selected={i === sugAct}
                      className={'bq-sug-i' + (i === sugAct ? ' act' : '')}
                      onClick={() => aplicarSug(i)}>
                      <span><MarcarBQ texto={s.titulo} q={s.g === 'Caso' || s.g === 'Fecha' ? '' : qInput} />{s.sub && <span className="bq-sug-sub"> · {s.sub}</span>}</span>
                      {s.n != null && <small>{_n0BQ(s.n)}</small>}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Estados: ninguno marcado de fábrica = todos (2026-10-25). El conteo es facetado
            (respeta los demás filtros, ignora la selección) y solo sale si hay
            casos: «Pendientes 0» era ruido (2026-12-09). */}
        <div className="bq-estados">
          {BUSCAR_ESTADOS.map(est => (
            <button key={est} type="button" className={'bq-est' + (S.estados.includes(est) ? ' on' : '')}
              aria-pressed={S.estados.includes(est)}
              onClick={() => parcharS({ estados: normEstadosBuscar(toggleEnArr(S.estados, est)) })}>
              <span className={'bq-dot ' + BQ_EST_DOT[est]} aria-hidden="true" />
              {BQ_EST_L[est]}{!cargando && conteosEstado[est] > 0 && <i>{_n0BQ(conteosEstado[est])}</i>}
            </button>
          ))}
          {/* Solo <1600: abre el cajón de filtros. El número dice cuántos hay
              activos aunque esté cerrado. */}
          <button type="button" className="bq-est bq-btn-filtros"
            aria-expanded={filtrosAbiertos} aria-controls="buscar-filtros"
            onClick={() => setFiltrosAbiertos(!filtrosAbiertos)}>
            Filtros{nActivos > 0 && <i> · {nActivos}</i>}
          </button>
        </div>
      </div>{/* .bq-cab-fija */}

      <div className={'bq-cuerpo' + (enTabla ? ' bq-cuerpo-tabla' : '')}>
        {/* ── Columna / cajón de filtros ── */}
        <aside id="buscar-filtros" className={'bq-filtros' + (filtrosAbiertos ? ' abierto' : '')} aria-label="Filtros">
          <div className="bq-filtros-cab">
            <span>Filtros</span>
            <button type="button" className="vc-btn bq-filtros-x" aria-label="Cerrar filtros"
              onClick={() => setFiltrosAbiertos(false)}><Icon.Close size={16} /></button>
          </div>

          {/* Vistas: las de uso diario + las propias de este equipo. */}
          <div className="bq-sec">
            <div className="bq-sec-tit">Vistas</div>
            <div className="bq-vistas">
              {/* Las de uso diario en 0 no salen (como los chips del resto de
                  la app); la activa y las propias se quedan siempre. */}
              {vistasTodas.filter(v => v.propia || firmaVista(v) === firmaActual || contarVista(v) > 0).map(v => (
                <div key={v.id} className="bq-vista-fila">
                  <button type="button" className={'bq-vista' + (firmaVista(v) === firmaActual ? ' on' : '')}
                    onClick={() => aplicarVista(v)}>
                    {v.n}{v.propia && <span className="bq-mia"> · tuya</span>}
                    <i>{_n0BQ(contarVista(v))}</i>
                  </button>
                  {v.propia && (
                    <button type="button" className="bq-vista-x" aria-label={'Quitar vista ' + v.n}
                      title={'Quitar vista ' + v.n} onClick={() => quitarVistaPropia(v.id)}>×</button>
                  )}
                </div>
              ))}
              {guardandoVista ? (
                <VistaNuevaBQ onGuardar={guardarVista} onCancelar={() => setGuardandoVista(false)} />
              ) : (
                <button type="button" className="bq-vista bq-vista-nueva"
                  onClick={() => setGuardandoVista(true)}>＋ Guardar esta vista</button>
              )}
            </div>
          </div>

          <BQSeccion titulo="Dónde" n={activos.donde}>
            <DondeBQ S={S} parcharS={parcharS} base={baseLugar} veredas={veredasU}
              mapas={idxBarrios && idxBarrios.mapas} />
          </BQSeccion>
          <BQSeccion titulo="Cuándo" n={activos.cuando}>
            <CuandoBQ S={S} parcharS={parcharS} base={baseFecha} hoy={hoy} />
          </BQSeccion>

          <BQSeccion titulo="Quién" n={nQuien}>
            {veTodo && (
              <>
                <div className="bq-lbl">Visitador</div>
                <div className="bq-opts">
                  {inspectores.map(u => {
                    const v = String(u.nombre || '').toUpperCase();
                    const n = conteoGrupo(v, 'visitador', (c, x) => c.vis.indexOf(x) !== -1);
                    return (
                      <button key={v} type="button" className={'bq-op' + (S.visitador.includes(v) ? ' on' : '') + (n === 0 && !S.visitador.includes(v) ? ' cero' : '')}
                        aria-pressed={S.visitador.includes(v)}
                        onClick={() => parcharS({ visitador: toggleEnArr(S.visitador, v) })}>
                        <span>{titleCaseNombre(v)}</span><i>{_n0BQ(n)}</i>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            {!!S.yo && !radicador && (
              <>
                <div className="bq-lbl">Mías</div>
                <div className="bq-opts">
                  <button type="button" className={'bq-op' + (S.mias ? ' on' : '')} aria-pressed={S.mias}
                    onClick={() => parcharS({ mias: !S.mias })}>
                    <span>Visitas que me llevan</span><i>{_n0BQ(faceta(c => pasaBuscar(c, S, 'mias') && c.vis.indexOf(S.yo) !== -1))}</i>
                  </button>
                </div>
              </>
            )}
          </BQSeccion>

          {/* «Más filtros» (2026-10-12, decisión del usuario): lo de uso
              ocasional, plegado. Arriba quedan Vistas, Dónde, Cuándo y Quién. */}
          <BQSeccion titulo="Más filtros" n={activos.total - activos.donde - activos.cuando - nQuien}>
            <div className="bq-lbl">Tipo de caso</div>
            <div className="bq-opts">
              {['PQR', 'OFICIO', 'V2'].map(v => (
                <button key={v} type="button" className={'bq-op' + (S.tipo.includes(v) ? ' on' : '')} aria-pressed={S.tipo.includes(v)}
                  onClick={() => parcharS({ tipo: toggleEnArr(S.tipo, v) })}>
                  <span>{BQ_TIPO_L[v]}</span><i>{_n0BQ(conteoGrupo(v, 'tipo', (c, x) => c.tipo === x))}</i>
                </button>
              ))}
            </div>
            <div className="bq-lbl">Visita</div>
            <div className="bq-opts">
              {[['pri', 'Primera visita'], ['seg', 'Seguimiento']].map(par => (
                <button key={par[0]} type="button" className={'bq-op' + (S.nvis.includes(par[0]) ? ' on' : '')} aria-pressed={S.nvis.includes(par[0])}
                  onClick={() => parcharS({ nvis: toggleEnArr(S.nvis, par[0]) })}>
                  <span>{par[1]}</span><i>{_n0BQ(conteoGrupo(par[0], 'nvis', (c, x) => (c.nvis > 1 ? 'seg' : 'pri') === x))}</i>
                </button>
              ))}
              <button type="button" className={'bq-op' + (S.reit ? ' on' : '')} aria-pressed={S.reit}
                onClick={() => parcharS({ reit: !S.reit })}>
                <span>Con reiterados</span><i>{_n0BQ(faceta(c => pasaBuscar(c, S, 'reit') && c.reit.length > 0))}</i>
              </button>
            </div>
            {veTodo && (
              <>
                <div className="bq-lbl">Prioridad de la PQR</div>
                <div className="bq-opts">
                  {['Crítica', 'Alta', 'Media', 'Baja', 'Sin análisis'].map(v => (
                    <button key={v} type="button" className={'bq-op' + (S.prio.includes(v) ? ' on' : '')} aria-pressed={S.prio.includes(v)}
                      onClick={() => parcharS({ prio: toggleEnArr(S.prio, v) })}>
                      <span>{v === 'Sin análisis' ? 'Sin prioridad' : v}</span><i>{_n0BQ(conteoGrupo(v, 'prio', (c, x) => c.prio === x))}</i>
                    </button>
                  ))}
                </div>
              </>
            )}
            {valoresInfr.length > 0 && (
              <>
                <div className="bq-lbl">Infracción</div>
                <div className="bq-opts">
                  {valoresInfr.map(v => (
                    <button key={v} type="button" title={v}
                      className={'bq-op' + (S.infr.includes(v) ? ' on' : '')} aria-pressed={S.infr.includes(v)}
                      onClick={() => parcharS({ infr: toggleEnArr(S.infr, v) })}>
                      <span>{(v.split(':')[0] || v).trim()}</span><i>{_n0BQ(conteoGrupo(v, 'infr', (c, x) => c.infr.indexOf(x) !== -1))}</i>
                    </button>
                  ))}
                </div>
              </>
            )}
            <div className="bq-lbl">Obra</div>
            <div className="bq-opts">
              <button type="button" className={'bq-op' + (S.susp ? ' on' : '')} aria-pressed={S.susp}
                onClick={() => parcharS({ susp: !S.susp })}>
                <span>Con suspensión</span><i>{_n0BQ(faceta(c => pasaBuscar(c, S, 'susp') && c.susp))}</i>
              </button>
              <button type="button" className={'bq-op' + (S.orden ? ' on' : '')} aria-pressed={S.orden}
                onClick={() => parcharS({ orden: !S.orden })}>
                <span>Con orden de policía</span><i>{_n0BQ(faceta(c => pasaBuscar(c, S, 'orden') && !!c.orden))}</i>
              </button>
              {['SI', 'NO'].map(v => (
                <button key={v} type="button" className={'bq-op' + (S.lic.includes(v) ? ' on' : '')} aria-pressed={S.lic.includes(v)}
                  onClick={() => parcharS({ lic: toggleEnArr(S.lic, v) })}>
                  <span>Licencia {v === 'SI' ? 'sí' : 'no'}</span><i>{_n0BQ(conteoGrupo(v, 'lic', (c, x) => c.lic === x))}</i>
                </button>
              ))}
              {valoresObra.map(v => (
                <button key={v} type="button" className={'bq-op' + (S.obra.includes(v) ? ' on' : '')} aria-pressed={S.obra.includes(v)}
                  onClick={() => parcharS({ obra: toggleEnArr(S.obra, v) })}>
                  <span>{v === 'Terminada' ? 'Obra terminada' : 'Obra en proceso'}</span><i>{_n0BQ(conteoGrupo(v, 'obra', (c, x) => c.obra === x))}</i>
                </button>
              ))}
            </div>
            <div className="bq-lbl">Qué falta</div>
            <div className="bq-opts">
              {BUSCAR_FALTAS.map(par => (
                <button key={par[0]} type="button" className={'bq-op' + (S.falta.includes(par[0]) ? ' on' : '')} aria-pressed={S.falta.includes(par[0])}
                  onClick={() => parcharS({ falta: toggleEnArr(S.falta, par[0]) })}>
                  <span>{par[1]}</span><i>{_n0BQ(conteoGrupo(par[0], 'falta', (c, x) => c.faltas.indexOf(x) !== -1))}</i>
                </button>
              ))}
            </div>
            <p className="bq-nota">Solo visitas de <b>{BUSCAR_FALTAS_DESDE_ANIO}</b> en adelante: antes la app no generaba entregables.</p>
          </BQSeccion>
        </aside>

        {filtrosAbiertos && <div className="bq-velo" onClick={() => setFiltrosAbiertos(false)} aria-hidden="true" />}

        {exportando && canExport && (
          <ExportarBQ veTodo={veTodo} casos={enTabla ? filasTabla : lista} porVisita={porVisita} toast={toast} onCerrar={() => setExportando(false)}
            colsIniciales={colsTabla} onColumnas={cambiarColsTabla}
            resumenFiltros={[S.estados.join('+')].concat(chipsActivos.map(c => c.l), S.q ? ['texto: ' + S.q] : []).join(' · ')} />
        )}

        {/* ── Lista ── */}
        <div className="bq-lista">
          {listo && (
            <div className="bq-res-cab">
              {/* Solo el número y una forma de volver a empezar (2026-12-09): los
                  chips ya dicen qué estados se ven y la casilla, qué se buscó. */}
              <span className="bq-conteo">
                <b>{_n0BQ(lista.length)}</b> {lista.length === 1 ? 'caso' : 'casos'}
                {hayFiltros && (
                  <button type="button" className="bq-quitar-filtros" onClick={limpiarTodo}>Quitar filtros</button>
                )}
              </span>
              <div className="bq-res-acc">
                {anchoTabla && (
                  <div className="bqt-seg" role="group" aria-label="Forma de ver los casos">
                    <button type="button" aria-pressed={!enTabla} onClick={() => { cambiarTablaPref({ forma: 'lista' }); setColsAbierto(false); }}>Lista</button>
                    <button type="button" aria-pressed={enTabla} onClick={() => cambiarTablaPref({ forma: 'tabla' })}>Tabla</button>
                  </div>
                )}
                {enTabla && (
                  <div className="bqt-cols-ancla">
                    <button type="button" className="vc-btn" aria-expanded={colsAbierto} aria-controls="bqt-cols"
                      onClick={() => setColsAbierto(!colsAbierto)}>
                      Columnas · {colsVisibles.length}
                    </button>
                    {colsAbierto && (
                      <TablaColumnasBQ canExport={canExport} cols={colsTabla} veTodo={veTodo} porVisita={porVisita}
                        onCambiar={cambiarColsTabla} onCerrar={() => setColsAbierto(false)} />
                    )}
                  </div>
                )}
                {enTabla && (
                  <label className="bqt-casilla">
                    <input type="checkbox" checked={porVisita}
                      onChange={e => cambiarTablaPref({ porVisita: e.target.checked })} />
                    Una fila por visita
                  </label>
                )}
                <select className="bq-orden" value={orden} onChange={e => { setOrden(e.target.value); setOrdenT(null); }} aria-label="Ordenar resultados">
                  {BQ_ORDENES.map(o => <option key={o[0]} value={o[0]}>{o[1]}</option>)}
                </select>
                {/* Exportar y Copiar enlace se usan poco: van en «⋯» (2026-12-09). */}
                <div className="bq-mas" ref={masRef}>
                  <button type="button" className="vc-btn bq-ico" aria-label="Más acciones" title="Más acciones"
                    aria-haspopup="menu" aria-expanded={masAbierto} onClick={() => setMasAbierto(!masAbierto)}>
                    <Icon.More size={16} />
                  </button>
                  {masAbierto && (
                    <div className="bq-mas-menu" role="menu">
                      {canExport && (
                        <button type="button" role="menuitem" disabled={!lista.length}
                          onClick={() => { setMasAbierto(false); setExportando(true); }}>Exportar a Excel</button>
                      )}
                      <button type="button" role="menuitem"
                        onClick={() => { setMasAbierto(false); copiarEnlace(); }}>Copiar enlace con estos filtros</button>
                    </div>
                  )}
                </div>
              </div>
              {/* Solo los filtros del panel: el texto buscado ya está en la casilla. */}
              {chipsPanel.length > 0 && (
                <div className="bq-activos">
                  {chipsPanel.map(c => (
                    <button key={c.k} type="button" className="chip-filtro-activo"
                      onClick={c.quitar} title={'Quitar filtro ' + c.l} aria-label={'Quitar filtro ' + c.l}>
                      {c.l}<Icon.Close size={12} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Primera carga sin copia local: la forma de la lista, y desde los
              3 s qué se espera (propuesta de esperas, 2026-11-04). */}
          {cargando && (
            <div aria-busy="true">
              <AvisoEspera escalon={escalon} que="los registros" />
              <Esqueleto tipo="tarjeta" n={4} />
            </div>
          )}
          {error && <ErrorCarga titulo="No se pudieron cargar los registros." detalle={error} onReintentar={() => cargar(true)} />}
          {registrado && (
            <ResumenRegistroBQ r={registrado} usuario={usuario} onVer={verCasoFila}
              onCerrar={() => setRegistrado(null)} />
          )}
          {listo && lista.length === 0 && canRegister && registrando && (
            <RegistrarRadicadoBQ radicado={noEstaEnBase ? claveRadicado(S.q) : ''}
              direccion={sinCasoEnDir ? sinCasoEnDir.direccion : ''}
              filas={datos} usuario={usuario} onVerCaso={verCasoFila} idxBarrios={idxBarrios}
              onCancelar={() => setRegistrando(false)} onRegistrado={alRegistrar}
              onRecargar={() => { setRegistrando(false); invalidarCache('visitas'); cargar(true); }} />
          )}
          {listo && lista.length === 0 && !registrando && !registrado && noEstaEnBase && (
            <div className="bq-vacio">
              <b>{claveRadicado(S.q)} no está en la base</b>
              {puedeRegistrar ? (
                <>
                  Revisa que esté bien escrito. Si es una PQR nueva, puedes registrarla aquí.
                  <div className="rr-acc">
                    <button type="button" className="btn btn-primary" onClick={() => setRegistrando(true)}>
                      Registrar {claveRadicado(S.q)}
                    </button>
                    <span className="rr-nota">Con los mismos datos del formulario de PQR</span>
                  </div>
                </>
              ) : (
                <>Revisa que esté bien escrito. Si es una PQR nueva, pídele al administrador que la registre.</>
              )}
            </div>
          )}
          {listo && lista.length === 0 && !registrando && !registrado && sinCasoEnDir && (
            <div className="bq-vacio">
              <b>Ningún caso en {sinCasoEnDir.direccion}</b>
              {sinCasoEnDir.casos.length > 0 && (
                <div className="rr-placa rr-placa-vacio" role="status">
                  <p>Sí hay {sinCasoEnDir.casos.length === 1 ? 'un caso' : sinCasoEnDir.casos.length + ' casos'} en la misma placa, con otra unidad:</p>
                  <CasosEnPlacaBQ casos={sinCasoEnDir.casos} onVer={verCasoFila} />
                </div>
              )}
              {puedeRegistrarDir ? (
                <>
                  Revisa que esté bien escrita. Si es una PQR nueva, regístrala con esta dirección.
                  <div className="rr-acc">
                    <button type="button" className="btn btn-primary" onClick={() => setRegistrando(true)}>
                      Registrar el radicado con esta dirección
                    </button>
                    <span className="rr-nota">Con los mismos datos del formulario de PQR</span>
                  </div>
                </>
              ) : (
                <>Revisa que esté bien escrita. Si es una PQR nueva, pídele al administrador que la registre con esta dirección.</>
              )}
            </div>
          )}
          {listo && lista.length === 0 && !registrando && !noEstaEnBase && !sinCasoEnDir && (
            <div className="bq-vacio">
              <b>Ningún caso con estos filtros</b>
              Quita alguno de los chips de arriba o <button type="button" className="bq-volver" onClick={limpiarTodo}>quita todos los filtros</button>.
            </div>
          )}
          {listo && completadasOcultas > 0 && (
            <div className="bq-tambien">
              También coinciden <b>{_n0BQ(completadasOcultas)}</b> completadas
              <button type="button" className="vc-btn"
                onClick={() => parcharS({ estados: S.estados.concat(['COMPLETADO']) })}>Ver</button>
            </div>
          )}
          {listo && lista.length > 0 && enTabla && (
            <TablaBQ filas={filasTabla} cols={colsVisibles} limite={limiteT} porVisita={porVisita}
              nCasos={lista.length} ordenT={colOrdenT ? ordenT : null} onOrdenar={ordenarPorCol}
              onVer={verDatosTabla} onMas={() => setLimiteT(l => l + BQT_LIMITE)} />
          )}
          {listo && lista.length > 0 && !enTabla && visibles.map((c, i) => {
            const esExacta = i === 0 && S.q && esExactaBuscar(c, S.q);
            const grupo = c.estado === 'COMPLETADO' || c.estado === 'CERRADO' ? c.estado : 'VIVO';
            const divisor = orden === 'urg' && i > 0 && grupo !== 'VIVO' && grupo !== grupoPrevio ? grupo : null;
            grupoPrevio = grupo;
            return (
              <React.Fragment key={c.clave}>
                {divisor === 'COMPLETADO' && <div className="bq-div">Completadas <span>la más reciente primero</span></div>}
                {divisor === 'CERRADO' && <div className="bq-div">Cerradas sin visita <span>la radicada más reciente primero</span></div>}
                <FilaBQ key={c.clave} c={c} q={S.q} exacta={esExacta}
                  porVisitador={S.visitador.length > 0 || S.mias}
                  sel={sel && sel.clave === c.clave} conPanel={conPanel}
                  canAssign={canAssign} yo={S.yo} veTodo={veTodo} soloLectura={!onContinuar}
                  onElegir={elegir} onContinuar={onContinuar} onVerDatos={verDatos}
                  onAsignarFila={asignarDesdeFila} />
              </React.Fragment>
            );
          })}
          {listo && ocultos > 0 && !enTabla && (
            <button type="button" className="vc-btn mv-mas" onClick={() => setLimite(l => l + BQ_LIMITE_PASO)}>
              Mostrar {Math.min(BQ_LIMITE_PASO, ocultos)} más <span>({limite} de {_n0BQ(lista.length)})</span>
            </button>
          )}
        </div>

        {/* ── Ficha del caso elegido (≥1200) ──
            Sin key por visita: cada mapa nuevo se factura (misma regla del
            panel de Mis visitas). La gestión del admin va dentro. */}
        {conPanel && sel && (
          <section className="mv-panel bq-caso" aria-label={'Ficha de ' + (sel.dir || 'la visita')}>
            <FichaVisita f={selVisita.f} usuario={usuario} verPrioridad={veTodo}
              onContinuar={onContinuar} gestion={gestionDe({ f: selVisita.f, todas: sel.todas })}
              visitas={sel.todas.map(c => c.f)}
              onElegirVisita={fv => setVisitaSel({ clave: sel.clave, idx: fv._idx })} />
          </section>
        )}
      </div>{/* .bq-cuerpo */}

      <div className="bq-toast" role="status" hidden={!toastBQ}>{toastBQ}</div>
    </div>
  );
}

// ── Sección plegable del panel de filtros ─────────────────────
function BQSeccion({ titulo, n, children }) {
  const [plegada, setPlegada] = useStateB(true);
  return (
    <div className={'bq-sec' + (plegada ? ' bq-plegada' : '')}>
      <button type="button" className="bq-sec-tit" aria-expanded={!plegada}
        onClick={() => setPlegada(!plegada)}>
        {titulo}{n > 0 && <span className="bq-sec-n">· {n}</span>}
        <span className="bq-chev" aria-hidden="true"><Icon.Chevron size={14} /></span>
      </button>
      <div className="bq-sec-cuerpo">{children}</div>
    </div>
  );
}

// ── Formulario de vista nueva ─────────────────────────────────
function VistaNuevaBQ({ onGuardar, onCancelar }) {
  const [nombre, setNombre] = useStateB('');
  const ref = useRefB(null);
  useEffectB(() => { ref.current && ref.current.focus(); }, []);
  return (
    <div className="bq-vista-form">
      <input ref={ref} value={nombre} placeholder="Nombre de la vista" maxLength={40}
        onChange={e => setNombre(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (onGuardar(nombre)) onCancelar(); } }} />
      <button type="button" className="vc-btn vc-btn-cta"
        onClick={() => { if (onGuardar(nombre)) onCancelar(); }}>Guardar</button>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Fila de la lista = tarjeta única en renglón (visita-card.jsx), un caso por
// fila. Lo propio de Buscar entra por las props de la tarjeta:
//   ident / ubic  con lo buscado resaltado (MarcarBQ), V2, expediente y
//                 «Barrio sin identificar en POT»
//   radicada      la fecha de radicado (en Buscar sí ordena)
//   accion        «Asignar» para el admin en pendientes; con panel,
//                 Iniciar/Continuar viven solo en la ficha (decisión del
//                 usuario 2026-10-13: salía dos veces)
//   aviso         prioridad de la pendiente, «Lista para cerrar» y en qué
//                 campo no evidente calzó lo buscado
// En las completadas el responsable solo aparece al filtrar por visitador.
// ═══════════════════════════════════════════════════════════════
function FilaBQ({ c, q, exacta, porVisitador, sel, conPanel, canAssign, yo, veTodo, soloLectura, onElegir, onContinuar, onVerDatos, onAsignarFila }) {
  const f = c.f;
  const completada = c.estado === 'COMPLETADO';

  let accion;   // undefined = la de la tarjeta (Iniciar/Continuar si puede)
  if (c.estado === 'PENDIENTE') {
    accion = canAssign ? { texto: 'Asignar', fn: () => onAsignarFila(c) } : puedeDiligenciar(f) ? { texto: 'Iniciar', fn: () => onContinuar(f._idx, f) } : null;
  }
  if ((conPanel || soloLectura) && !(accion && accion.texto === 'Asignar')) accion = null;

  // Filas de V2 sin número: lo que traen en RADICADO («OPERATIVO», «QUEJA
  // VERBAL»…) en minúscula y sin la etiqueta «V2», que no le dice nada al
  // inspector (revisión de arquitectura 2026-10-27, punto 4).
  const expediente = completada && c.exp
    ? <span className="tv-rad exp-tag">Exp. <MarcarBQ texto={c.exp} q={q} /></span> : null;
  const ident = c.tipo === 'V2'
    ? <span className="bq-v2" title="Caso sin número de radicado (migrado de la versión anterior)"><MarcarBQ texto={_etiquetaV2BQ(c.rad)} q={q} /></span>
    // Con expediente se ven los dos, el expediente primero («Exp. 2209 ·
    // 20261094702»): el radicado solo en el title no se ve en el celular
    // (auditoría de diseño, F12). En las completadas el expediente va en su
    // propio renglón y aquí queda «Rad. …».
    : (c.exp && !completada
      ? <span className="tv-rad"><span className="exp-tag">Exp. {c.exp}</span> · <MarcarBQ texto={c.rad} q={q} /></span>
      : <span className="tv-rad">{completada && 'Rad. '}<MarcarBQ texto={c.rad} q={q} /></span>);
  const lugar = c.rural
    ? <>Vda. <MarcarBQ texto={c.vereda} q={q} /></>
    : c.barrio
      ? <MarcarBQ texto={c.barrio} q={q} />
      : c.barrioTxt
        ? (c.pot
          ? <span title="El nombre escrito no calza con ningún barrio del POT"><MarcarBQ texto={c.barrioTxt} q={q} /> <span className="bq-tag">Barrio sin identificar en POT</span></span>
          /* Sin barrios-mapa.json (sin red ni caché) no se sabe: no marcar «sin identificar en POT». */
          : <MarcarBQ texto={c.barrioTxt} q={q} />)
        : null;
  const ubic = (lugar || (!c.rural && c.comuna))
    ? <span>{lugar}{lugar && !c.rural && c.comuna && ' · '}{!c.rural && c.comuna && 'C' + c.comuna}</span>
    : null;

  return (
    <React.Fragment>
      {exacta && <div className="bq-exacta">Coincidencia exacta</div>}
      <TarjetaVisita f={f} densidad="renglon" opts={{ estado: c.estado, veTodo: true, buscar: true, porVisitador }}
        sel={conPanel ? sel : undefined} accion={accion} onAccion={onContinuar}
        onAbrir={conPanel ? () => onElegir(c) : () => onVerDatos(c)}
        tiempo={c.estado === 'CERRADO' ? c.motivoCierre : undefined}
        expediente={expediente} ident={ident} ubic={completada ? null : ubic} radicada
        aviso={<AvisoFilaBQ c={c} q={q} veTodo={veTodo} />} />
    </React.Fragment>
  );
}

// Lo que solo dice Buscar debajo de la tarjeta: la prioridad de la pendiente
// (admin y supervisor), «Lista para cerrar» y en qué campo no evidente calzó
// el texto (orden, persona que atiende, reiterado).
function AvisoFilaBQ({ c, q, veTodo }) {
  const partes = [];
  // «Sin análisis» no se dice: la prioridad sale solo si existe.
  if (c.estado === 'PENDIENTE' && veTodo && c.prio && c.prio !== 'Sin análisis') {
    // «vencida» en tinta: el rojo es solo de lo urgente y la demora (2026-10-28).
    const vencida = c.exceso != null && c.exceso > 0 && c.tier >= 2;
    partes.push(
      <b key="p">
        {c.prio}{c.exceso != null && c.tier >= 1 ? ' · ' + (vencida ? 'vencida hace ' + c.exceso + ' días' : 'a ' + (-c.exceso) + ' días del plazo') : ''}
      </b>);
  }
  if (c.estado === 'INICIADO' && c.lista) partes.push(<b key="l" className="bq-lista-cerrar"><Icon.Check size={13} /> Lista para cerrar</b>);
  const motivo = motivoFilaBuscar(c, q);
  if (motivo) partes.push(<span key="m">{motivo.texto} <MarcarBQ texto={motivo.valor} q={q} /></span>);
  if (!partes.length) return null;
  return (
    <div className="tv-meta">
      {partes.map((p, i) => <React.Fragment key={i}>{i > 0 && ' · '}{p}</React.Fragment>)}
    </div>
  );
}

// ── Dónde · Cuándo · Resumen (E5c2) ──────────────────────────
// Cuentan casos (grupos por radicado) sobre la base que pasa todos los filtros
// menos el del propio bloque: el mapa no se vacía al tocar una comuna.
function _contarPorBQ(base, clavesDe) {
  const visto = new Set(), m = new Map();
  base.forEach(c => clavesDe(c).forEach(k => {
    const id = k + '|' + c.clave;
    if (visto.has(id)) return;
    visto.add(id); m.set(k, (m.get(k) || 0) + 1);
  }));
  return m;
}
// Rampa del mapa de calor en tintas de la Valla (TASK-valla-05): de --surface-2
// a --ink-2, sin el amarillo de la firma ni colores de estado. Luminancias
// 0,83 · 0,56 · 0,31 · 0,13 · 0,02 (medidas): se distinguen los cinco pasos.
const BQ_ESCALA = ['#ECEAE4', '#C9C6BD', '#9B978D', '#6B675E', '#2B2923'];
const _tonoBQ = (n, max) => !n ? 0 : Math.min(4, 1 + Math.floor(Math.sqrt(n / Math.max(1, max)) * 3.999));
const _normLugarBQ = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();

function DondeBQ({ S, parcharS, base, mapas, veredas }) {
  const [buscaBarrio, setBuscaBarrio] = useStateB('');
  const [anchoSvg, setAnchoSvg] = useStateB(268);
  const svgRef = useRefB(null);
  useEffectB(() => {
    const el = svgRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setAnchoSvg(el.getBoundingClientRect().width || 268));
    ro.observe(el);
    return () => ro.disconnect();
  }, [mapas]);
  const porCom = useMemoB(() => _contarPorBQ(base, c => [c.rural ? 'R' : String(c.comuna || '')]), [base]);
  const porBar = useMemoB(() => _contarPorBQ(base, c => [c.rural ? 'V:' + _normLugarBQ(c.vereda) : (c.barrio || 'SIN')]), [base]);
  const sinPotCom = useMemoB(() => _contarPorBQ(base, c => (!c.rural && !c.barrio) ? [String(c.comuna || '')] : []), [base]);
  if (!mapas) return <p className="bq-nota">El mapa de barrios no está disponible sin conexión.</p>;

  const n = (m, k) => m.get(k) || 0;
  const comBarrio = {};
  mapas.barrios.forEach(b => { comBarrio[b.n] = b.c; });
  // Acercar a las comunas elegidas y a las de los barrios elegidos.
  const comZoom = [...new Set(S.comunas.concat(S.barrios.map(b => comBarrio[b]).filter(Boolean)))];
  const zoom = comZoom.length > 0;
  const visibles = mapas.barrios.filter(b => comZoom.includes(b.c));
  let vb = [0, 0, mapas.w, mapas.h];
  if (zoom && visibles.length) {
    const bb = visibles.reduce((a, b) => [Math.min(a[0], b.b[0]), Math.min(a[1], b.b[1]), Math.max(a[2], b.b[2]), Math.max(a[3], b.b[3])], [1e9, 1e9, -1e9, -1e9]);
    let w = bb[2] - bb[0], h = bb[3] - bb[1];
    const pad = Math.max(w, h) * .08; let x = bb[0] - pad, y = bb[1] - pad; w += 2 * pad; h += 2 * pad;
    const r = mapas.w / mapas.h;   // conservar la proporción del recuadro
    if (w / h > r) { const nh = w / r; y -= (nh - h) / 2; h = nh; } else { const nw = h * r; x -= (nw - w) / 2; w = nw; }
    vb = [x, y, w, h];
  }
  const u = vb[2] / anchoSvg;   // unidades del mapa por píxel: las etiquetas no crecen al acercar
  const maxC = Math.max(1, ...mapas.comunas.map(k => n(porCom, k.c)));
  const maxB = Math.max(1, ...visibles.map(b => n(porBar, b.n)));
  const toggle = (arr, v) => arr.includes(v) ? arr.filter(x => x !== v) : arr.concat([v]);
  const tocarComuna = k => parcharS(S.comunas.includes(k)
    ? { comunas: S.comunas.filter(x => x !== k), barrios: S.barrios.filter(b => comBarrio[b] !== k) }
    : { comunas: S.comunas.concat([k]) });
  const teclado = fn => e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } };

  const etiquetas = zoom
    ? [...new Map(visibles.map(b => [b.n, b])).values()].map(b => ({ k: b.n, x: b.cx, y: b.cy, n: n(porBar, b.n), t: _tonoBQ(n(porBar, b.n), maxB) })).filter(e => e.n)
    : mapas.comunas.map(k => ({ k: k.c, x: k.cx, y: k.cy, top: 'C' + k.c, n: n(porCom, k.c), t: _tonoBQ(n(porCom, k.c), maxC) }));

  const q = _normLugarBQ(buscaBarrio);
  const sugBarrios = q.length < 2 ? [] : [...new Set(mapas.barrios.map(b => b.n))]
    .filter(b => _normLugarBQ(b).includes(q)).map(b => ['bar', b, b + ' · Comuna ' + comBarrio[b], n(porBar, b)])
    .concat(veredas.filter(v => _normLugarBQ(v).includes(q)).map(v => ['ver', v, 'Vda. ' + v, n(porBar, 'V:' + _normLugarBQ(v))]))
    .slice(0, 8);
  const elegirSug = ([tipo, v]) => {
    setBuscaBarrio('');
    if (tipo === 'bar' && !S.barrios.includes(v)) parcharS({ barrios: S.barrios.concat([v]) });
    if (tipo === 'ver' && !S.veredas.includes(v)) parcharS({ veredas: S.veredas.concat([v]), rural: true });
  };

  const barriosZoom = zoom
    ? [...new Set(visibles.map(b => b.n))].map(b => [b, n(porBar, b)]).filter(x => x[1] || S.barrios.includes(x[0])).sort((a, b) => b[1] - a[1])
    : [];
  const sinPotZ = comZoom.reduce((a, k) => a + n(sinPotCom, k), 0);
  const nRural = n(porCom, 'R'), nSin = n(porBar, 'SIN');
  const opcion = (clave, on, texto, cuenta, onClick, title) => (
    <button key={clave} type="button" className={'bq-op' + (on ? ' on' : '')} aria-pressed={on} onClick={onClick} title={title}>
      <span>{texto}</span> <i>{_n0BQ(cuenta)}</i>
    </button>
  );

  return (
    <>
      <div className="bq-barrio-caja">
        <input type="search" value={buscaBarrio} onChange={e => setBuscaBarrio(e.target.value)}
          placeholder="Buscar barrio o vereda" aria-label="Buscar barrio o vereda del POT"
          onKeyDown={e => { if (e.key === 'Enter' && sugBarrios[0]) { e.preventDefault(); elegirSug(sugBarrios[0]); } }} />
        {q.length >= 2 && (
          <div className="bq-sug bq-sug-barrio" role="listbox">
            {sugBarrios.length ? sugBarrios.map(x => (
              <button key={x[0] + x[1]} type="button" className="bq-sug-i" role="option"
                onMouseDown={e => e.preventDefault()} onClick={() => elegirSug(x)}>
                <span>{x[2]}</span><small>{_n0BQ(x[3])}</small>
              </button>
            )) : <div className="bq-sug-vacio">Ningún barrio ni vereda del POT con «{buscaBarrio}».</div>}
          </div>
        )}
      </div>

      <div className={'bq-mapa' + (zoom ? ' zoom' : '')}>
        <svg ref={svgRef} viewBox={vb.join(' ')} role="group" aria-label="Mapa de comunas de Bello">
          <g>
            {mapas.comunas.map(k => {
              const cn = n(porCom, k.c), on = S.comunas.includes(k.c);
              return (
                <path key={k.c} className={'bq-com' + (on ? ' on' : '')} d={k.d} tabIndex={0} role="button"
                  aria-pressed={on} aria-label={'Comuna ' + k.c + ', ' + cn + ' casos'}
                  style={{ fill: BQ_ESCALA[_tonoBQ(cn, maxC)] }}
                  onClick={() => tocarComuna(k.c)} onKeyDown={teclado(() => tocarComuna(k.c))}>
                  <title>{'Comuna ' + k.c + ' · ' + cn + ' casos'}</title>
                </path>
              );
            })}
          </g>
          {zoom && (
            <g>
              {visibles.map((b, i) => {
                const bn = n(porBar, b.n), on = S.barrios.includes(b.n);
                return (
                  <path key={b.n + i} className={'bq-barr vis' + (on ? ' on' : '')} d={b.d} tabIndex={0} role="button"
                    aria-pressed={on} aria-label={b.n + ', ' + bn + ' casos'} style={{ fill: BQ_ESCALA[_tonoBQ(bn, maxB)] }}
                    onClick={() => parcharS({ barrios: toggle(S.barrios, b.n) })}
                    onKeyDown={teclado(() => parcharS({ barrios: toggle(S.barrios, b.n) }))}>
                    <title>{b.n + ' · ' + bn + ' casos'}</title>
                  </path>
                );
              })}
            </g>
          )}
          <g aria-hidden="true">
            {etiquetas.map(e => (
              <text key={e.k} className="bq-lbl-c" x={e.x} y={e.y} fill={e.t >= 3 ? '#fff' : 'var(--ink)'}>
                {e.top && <tspan x={e.x} dy={-2 * u} fontSize={9 * u} opacity=".75">{e.top}</tspan>}
                <tspan x={e.x} dy={(e.top ? 11 : 4) * u} fontSize={11 * u} fontWeight="600">{e.n}</tspan>
              </text>
            ))}
          </g>
        </svg>
      </div>

      {zoom ? (
        <>
          <div className="bq-mapa-pie">
            <button type="button" className="bq-volver" onClick={() => parcharS({ comunas: [], barrios: [] })}>← Todas las comunas</button>
            <span>Toca un barrio para acotar</span>
          </div>
          <div className="bq-opts">
            {barriosZoom.map(([b, cn]) => opcion('b' + b, S.barrios.includes(b), b, cn, () => parcharS({ barrios: toggle(S.barrios, b) })))}
            {sinPotZ > 0 && opcion('sinpot', S.sinPot, 'Sin barrio POT', sinPotZ, () => parcharS({ sinPot: !S.sinPot }), 'Filas cuyo barrio escrito no calza con el POT')}
          </div>
        </>
      ) : (
        <>
          <div className="bq-mapa-pie">
            <span>Menos</span>
            <span className="bq-escala" aria-hidden="true">{BQ_ESCALA.map(c => <span key={c} style={{ background: c }} />)}</span>
            <span>más casos, con los demás filtros</span>
          </div>
          <div className="bq-opts">
            {opcion('rural', S.rural, 'Rural · veredas', nRural, () => parcharS(S.rural ? { rural: false, veredas: [] } : { rural: true }))}
            {nSin > 0 && opcion('sinpot', S.sinPot, 'Sin barrio POT', nSin, () => parcharS({ sinPot: !S.sinPot }), 'Filas cuyo barrio escrito no calza con el POT')}
          </div>
          {S.rural && (
            <>
              <div className="bq-lbl">Veredas</div>
              <div className="bq-opts">
                {veredas.map(v => [v, n(porBar, 'V:' + _normLugarBQ(v))]).filter(x => x[1]).sort((a, b) => b[1] - a[1])
                  .map(([v, cn]) => opcion('v' + v, S.veredas.includes(v), v, cn, () => parcharS({ veredas: toggle(S.veredas, v) })))}
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}

const BQ_CAMPOS = [['rad', 'Radicado', 'de radicado'], ['vis', 'Visita', 'de visita'],
  ['asig', 'Asignación', 'de asignación'], ['cierre', 'Cierre', 'de cierre'], ['cit', 'Citación', 'de citación']];
const BQ_CAMPOS_BASICOS = 2;   // Radicado y Visita; el resto, tras «Otras fechas»
const BQ_CAMPO_FECHA = { rad: 'fRad', asig: 'fAsig', vis: 'fVis', cierre: 'fCierre', cit: 'fCit' };
const BQ_MES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const BQ_ANIO0 = 2024;

function CuandoBQ({ S, parcharS, base, hoy }) {
  const [arrastre, setArrastre] = useStateB(null);   // { a, b } índices de mes
  const [otrasFechas, setOtrasFechas] = useStateB(false);
  const nMes = (hoy.getFullYear() - BQ_ANIO0) * 12 + hoy.getMonth() + 1;
  const idxMes = d => (d.getFullYear() - BQ_ANIO0) * 12 + d.getMonth();
  const deISO = t => { const p = t.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const campo = BQ_CAMPO_FECHA[S.campo] ? S.campo : 'rad';
  const hist = useMemoB(() => {
    const b = new Array(nMes).fill(0), visto = new Set(); let sinF = 0;
    base.forEach(c => {
      if (visto.has(c.clave)) return; visto.add(c.clave);
      const d = c[BQ_CAMPO_FECHA[campo]];
      if (!d) { sinF++; return; }
      const i = idxMes(d); if (i >= 0 && i < nMes) b[i]++;
    });
    return { barras: b, sin: sinF };
  }, [base, campo, nMes]);
  const barras = hist.barras, sin = hist.sin;
  const max = Math.max(1, ...barras);
  const y = hoy.getFullYear(), m = hoy.getMonth();
  const presets = [
    ['Este mes', _iniMesBQ(y, m), hoy],
    [BQ_MES_L[(m + 11) % 12].replace(/^./, x => x.toUpperCase()), _iniMesBQ(y, m - 1), _finMesBQ(y, m - 1)],
    ['Últimos 30 días', new Date(y, m, hoy.getDate() - 30), hoy],
    ['Este año', new Date(y, 0, 1), hoy],
    [String(y - 1), new Date(y - 1, 0, 1), new Date(y - 1, 11, 31)],
  ];
  const rango = !!(S.desde || S.hasta);
  const enArrastre = arrastre ? [Math.min(arrastre.a, arrastre.b), Math.max(arrastre.a, arrastre.b)] : null;
  const ia = enArrastre ? enArrastre[0] : (S.desde ? idxMes(deISO(S.desde)) : -1);
  const ib = enArrastre ? enArrastre[1] : (S.hasta ? idxMes(deISO(S.hasta)) : nMes);
  const marcado = !!enArrastre || rango;
  const idxDe = e => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(nMes - 1, Math.floor((e.clientX - r.left) / r.width * nMes)));
  };
  const soltar = () => {
    if (!arrastre) return;
    const i = Math.min(arrastre.a, arrastre.b), j = Math.max(arrastre.a, arrastre.b);
    setArrastre(null);
    const fin = _finMesBQ(BQ_ANIO0 + Math.floor(j / 12), j % 12);
    parcharS({ desde: _isoBQ(new Date(BQ_ANIO0 + Math.floor(i / 12), i % 12, 1)), hasta: _isoBQ(fin > hoy ? hoy : fin) });
  };
  const campoL = (BQ_CAMPOS.find(x => x[0] === campo) || BQ_CAMPOS[0])[2];
  const ejes = [];
  for (let a = BQ_ANIO0; a <= y; a++) ejes.push(<span key={a} style={{ left: ((a - BQ_ANIO0) * 12 / nMes * 100) + '%' }}>{a}</span>);

  return (
    <>
      <div className="adm-tabs bq-campo" role="group" aria-label="Qué fecha">
        {BQ_CAMPOS.filter((x, i) => i < BQ_CAMPOS_BASICOS || otrasFechas || x[0] === campo).map(([k, l]) => (
          <button key={k} type="button" className={'adm-tab' + (campo === k ? ' activo' : '')} aria-pressed={campo === k}
            onClick={() => parcharS({ campo: k })}>{l}</button>
        ))}
        {!otrasFechas && (
          <button type="button" className="adm-tab bq-campo-mas" onClick={() => setOtrasFechas(true)}>Otras fechas…</button>
        )}
      </div>
      <div className="bq-opts" style={{ marginTop: 8 }}>
        {presets.map(([l, a, b]) => {
          const on = S.desde === _isoBQ(a) && S.hasta === _isoBQ(b);
          return (
            <button key={l} type="button" className={'bq-op' + (on ? ' on' : '')} aria-pressed={on}
              onClick={() => parcharS(on ? { desde: '', hasta: '' } : { desde: _isoBQ(a), hasta: _isoBQ(b) })}><span>{l}</span></button>
          );
        })}
      </div>
      <div className={'bq-hist' + (marcado ? ' rango' : '')}>
        <svg viewBox={'0 0 ' + nMes + ' 100'} preserveAspectRatio="none" aria-label={'Casos por mes, fecha ' + campoL}
          onPointerDown={e => { e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* puntero ya liberado */ } const i = idxDe(e); setArrastre({ a: i, b: i }); }}
          onPointerMove={e => { if (arrastre) { const i = idxDe(e); if (i !== arrastre.b) setArrastre({ a: arrastre.a, b: i }); } }}
          onPointerUp={soltar} onPointerCancel={() => setArrastre(null)}>
          {barras.map((cn, i) => {
            const h = cn ? Math.max(3, cn / max * 96) : 0;
            const d = new Date(BQ_ANIO0, i, 1);
            return (
              <g key={i}>
                <rect className={'bq-hb' + (marcado && i >= ia && i <= ib ? ' in' : '')} x={i + .12} y={100 - h} width=".76" height={h} pointerEvents="none" />
                <rect x={i} y="0" width="1" height="100" fill="transparent">
                  <title>{BQ_MES_L[d.getMonth()] + ' ' + d.getFullYear() + ' · ' + cn + ' casos'}</title>
                </rect>
              </g>
            );
          })}
        </svg>
        <div className="bq-hist-ejes">{ejes}</div>
      </div>
      <div className="bq-rango-in">
        <label>Desde<input type="date" value={S.desde} max={_isoBQ(hoy)} onChange={e => parcharS({ desde: e.target.value })} /></label>
        <label>Hasta<input type="date" value={S.hasta} max={_isoBQ(hoy)} onChange={e => parcharS({ hasta: e.target.value })} /></label>
      </div>
      <p className="bq-nota">
        {rango
          ? <>{sin > 0 && <><b>{_n0BQ(sin)}</b> casos sin fecha {campoL} quedan fuera. </>}
              <button type="button" className="bq-volver" onClick={() => parcharS({ desde: '', hasta: '' })}>Quitar el periodo</button></>
          : 'Arrastra sobre las barras para elegir un periodo, o usa un atajo.'}
      </p>
    </>
  );
}

const BQ_EST_RES = [['PENDIENTE', 'Pendientes', 'var(--brand)'], ['ASIGNADO', 'Asignadas', 'var(--amarillo)'],
  ['INICIADO', 'Iniciadas', 'var(--azul)'], ['COMPLETADO', 'Completadas', 'var(--verde)'],
  ['CERRADO', 'Cerradas sin visita', 'var(--ink-4)']];

// ── Exportar (E5d) ────────────────────────────────────────────
// Solo admin y supervisor. Exporta los casos de la lista (lo filtrado) a Excel
// con las columnas elegidas. Antes de armar el archivo, el backend deja la
// exportación en LOG_AUDITORIA; si eso falla, no se descarga nada.
const _fmtFechaBQ = d => d instanceof Date && !isNaN(d) ? String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear() : '';
const _colF = (c, ...nombres) => { for (const n of nombres) { const v = c.f && c.f[n]; if (v != null && String(v).trim() !== '') return String(v).trim(); } return ''; };
// FECHA CITACION es texto «DD/MM/YYYY · 9:00 AM»; si la celda quedó como fecha
// real llega en ISO y así salía en el Excel (2026-11-05).
const _fmtCitaBQ = v => /^\d{4}-\d{2}-\d{2}T/.test(v) ? formatearFecha(v) : v;
const BQ_EXP_COLS = [
  ['Caso', 'rad', 'Radicado', c => c.rad],
  ['Caso', 'frad', 'Fecha de radicado', c => _fmtFechaBQ(c.fRad)],
  ['Caso', 'tipo', 'Tipo de caso', c => ({ PQR: 'PQR', OFICIO: 'De oficio', V2: 'Sin radicado (V2)' })[c.tipo] || c.tipo],
  ['Caso', 'estado', 'Estado', c => c.estado === 'CERRADO' ? 'Cerrada sin visita (' + c.motivoCierre + ')'
    : (BQ_EST_RES.find(e => e[0] === c.estado) || [, c.estado])[1].replace(/s$/, '')],
  ['Caso', 'prio', 'Prioridad', c => c.prio],
  ['Caso', 'reit', 'Radicados reiterados', c => (c.reit || []).join(' / ')],
  ['Caso', 'nvis', 'N° de visita', c => c.nvis || ''],
  ['Ubicación', 'dir', 'Dirección', c => c.dir],
  ['Ubicación', 'barrio', 'Barrio (POT)', c => c.rural ? 'Vda. ' + c.vereda : (c.barrio || c.barrioTxt)],
  ['Ubicación', 'comuna', 'Comuna', c => c.rural ? 'Rural' : c.comuna],
  ['Ubicación', 'latlon', 'Latitud y longitud', c => (c.lat && c.lon) ? c.lat + ', ' + c.lon : ''],
  ['Ubicación', 'cat', 'Código catastral', c => _colF(c, 'CODIGO CATASTRAL', 'CATASTRAL')],
  ['Visita', 'vis', 'Visitador(es)', c => (c.vis || []).join(' / ')],
  ['Visita', 'fasig', 'Fecha de asignación', c => _fmtFechaBQ(c.fAsig)],
  ['Visita', 'fvis', 'Fecha de visita', c => _fmtFechaBQ(c.fVis)],
  ['Visita', 'fcierre', 'Fecha de cierre', c => _fmtFechaBQ(c.fCierre)],
  ['Visita', 'fcit', 'Fecha de citación', c => _fmtCitaBQ(_colF(c, 'FECHA CITACION'))],
  ['Hallazgos', 'infr', 'Tipo de infracción', c => (c.infr || []).join(' | ')],
  ['Hallazgos', 'obra', 'Estado de la obra', c => c.obra],
  ['Hallazgos', 'susp', 'Suspensión de obra', c => _colF(c, 'SUSPENSION DE LA OBRA')],
  ['Hallazgos', 'orden', 'N° orden de policía', c => c.orden],
  // Licencia (2026-12-04, decisión del usuario: el detalle entra al catálogo
  // común de la tabla y de Exportar). Por nombre de columna, con las variantes
  // que lee el formulario. El titular es un nombre de persona: va marcado como
  // dato personal (solo admin y supervisores, y avisa al exportar).
  ['Licencia', 'lic', 'Licencia aportada', c => c.lic],
  ['Licencia', 'lreq', '¿Requiere licencia?', c => [_colF(c, 'REQUIERE_LICENCIA'), _colF(c, 'REQUIERE_LICENCIA_DETALLE')].filter(Boolean).join(': ')],
  ['Licencia', 'lnum', 'N° de licencia', c => _colF(c, 'N° LICENCIA', 'N LICENCIA')],
  ['Licencia', 'lfecha', 'Fecha de la licencia', c => _fmtCitaBQ(_colF(c, 'FECHA LICENCIA'))],
  ['Licencia', 'ltipo', 'Tipo y modalidad', c => _colF(c, 'TIPO Y MODALIDAD LICENCIA')],
  ['Licencia', 'lpisos', 'Pisos aprobados', c => _colF(c, 'PISOS APROBADOS')],
  ['Licencia', 'ldest', 'Destinaciones de la licencia', c => _colF(c, 'DESTINACIONES LICENCIA')],
  ['Licencia', 'lcub', 'Cubierta', c => _colF(c, 'CUBIERTA LICENCIA')],
  ['Licencia', 'lsis', 'Sistema estructural', c => _colF(c, 'SISTEMA ESTRUCTURAL', 'SISTEMA ESTRUCT')],
  ['Licencia', 'larea', 'Área aprobada', c => _colF(c, 'LICENCIA_AREA_APROBADA')],
  ['Licencia', 'lcur', 'Curaduría', c => _colF(c, 'LICENCIA_CURADURIA')],
  ['Licencia', 'lobs', 'Observaciones de la licencia', c => _colF(c, 'OBS LICENCIA')],
  ['Licencia', 'ltit', 'Titular de la licencia', c => _colF(c, 'LICENCIA_TITULAR'), 1],
  ['POT', 'poli', 'Polígono uso del suelo', c => _colF(c, 'POLIGONO USO SUELO')],
  ['POT', 'sp', 'Suelo de protección', c => _colF(c, 'SUELO DE PROTECCION')],
  ['POT', 'amen', 'Amenaza', c => _colF(c, 'AMENAZA')],
  ['POT', 'ret', 'Cumple retiro de quebrada', c => _colF(c, 'CUMPLE RETIRO QUEBRADA')],
  ['Entregables', 'l_carpeta', 'Carpeta de Drive', c => _colF(c, 'LINK_DRIVE')],
  ['Entregables', 'l_acta', 'Acta', c => _colF(c, 'LINK_PDF_ACTA', 'LINK_XLSX_ACTA')],
  ['Entregables', 'l_inf', 'Informe', c => _colF(c, 'LINK_DOCX_INFORME', 'LINK_INFORME_F43')],
  ['Entregables', 'l_rf', 'Registro fotográfico', c => _colF(c, 'LINK_REGISTRO_FOTOS')],
  ['Entregables', 'obs', 'Actuación / observaciones', c => _colF(c, 'ACTUACION / OBSERVACIONES', 'ACTUACION')],
  ['Datos personales', 'denun', 'Denunciante', c => _colF(c, 'DENUNCIANTE', 'DENUNCIANTE/REMITENTE'), 1],
  ['Datos personales', 'atiende', 'Persona que atiende', c => _colF(c, 'NOMBRE PERSONA ATIENDE'), 1],
  ['Datos personales', 'cc', 'Cédula de quien atiende', c => _colF(c, 'ID PERSONA ATIENDE'), 1],
  ['Datos personales', 'tel', 'Teléfono', c => _colF(c, 'TELEFONO PERSONA ATIENDE'), 1],
  ['Datos personales', 'mail', 'Correo', c => _colF(c, 'CORREO ELECTRONICO'), 1],
  ['Datos personales', 'notif', 'Dirección de notificación', c => _colF(c, 'DIR NOTIFICACION'), 1],
];
const BQ_EXP_PRESETS = [
  ['Informe mensual', ['rad', 'frad', 'estado', 'dir', 'barrio', 'comuna', 'vis', 'fvis', 'fcierre', 'infr', 'susp']],
  ['Para jurídica', ['rad', 'dir', 'barrio', 'vis', 'fvis', 'infr', 'susp', 'orden', 'lic', 'l_acta', 'l_inf', 'atiende']],
  ['Ubicación y POT', ['rad', 'dir', 'barrio', 'comuna', 'latlon', 'cat', 'poli', 'sp', 'amen', 'ret']],
];
const BQ_EXP_KEY = 'cu_buscar_export_cols_v1';

function ExportarBQ({ veTodo, casos, porVisita, resumenFiltros, onCerrar, toast, colsIniciales, onColumnas }) {
  // Arranca con las columnas de la tabla (las mismas de BQ_EXP_KEY).
  const columns = BQ_EXP_COLS.filter(c => veTodo || (!c[4] && c[1] !== 'prio'));
  const [sel, setSel] = useStateB(() => new Set(colsIniciales && colsIniciales.length ? colsIniciales : BQ_EXP_PRESETS[0][1]));
  const unidad = porVisita ? (casos.length === 1 ? 'visita' : 'visitas') : (casos.length === 1 ? 'caso' : 'casos');
  const [ocupado, setOcupado] = useStateB(false);
  const [error, setError] = useStateB('');
  useEffectB(() => {
    const onKey = e => { if (e.key === 'Escape' && !ocupado) onCerrar(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ocupado, onCerrar]);

  const grupos = [...new Set(columns.map(c => c[0]))];
  const personales = columns.filter(c => c[4] && sel.has(c[1]));
  const nPers = personales.length ? casos.filter(c => personales.some(k => k[3](c))).length : 0;
  const actual = [...sel].sort().join();
  // Con «Una fila por visita», «N° de visita» va tras el radicado, como en la tabla.
  const colsExp = porVisita
    ? columnasTablaBuscar(columns, [...sel], { veTodo: true, porVisita: true })
    : columns.filter(c => sel.has(c[1]));
  const cambiar = (k, on) => setSel(prev => { const s = new Set(prev); on ? s.add(k) : s.delete(k); return s; });
  const toggleGrupo = g => {
    const cs = columns.filter(c => c[0] === g), todas = cs.every(c => sel.has(c[1]));
    setSel(prev => { const s = new Set(prev); cs.forEach(c => todas ? s.delete(c[1]) : s.add(c[1])); return s; });
  };

  async function descargar() {
    const cols = colsExp;
    if (!sel.size || ocupado) return;
    setOcupado(true); setError('');
    try {
      // Primero el registro: sin él no hay archivo (decisión del usuario 2026-10-05).
      await registrarExportacion(casos.length, cols.map(c => c[2]), personales.map(c => c[2]), resumenFiltros);
      const XLSX = await cargarXLSX();
      const filas = [cols.map(c => c[2])].concat(casos.map(c => cols.map(k => { const v = k[3](c); return v == null ? '' : v; })));
      const hoja = XLSX.utils.aoa_to_sheet(filas);
      hoja['!cols'] = cols.map(c => ({ wch: Math.min(48, Math.max(10, c[2].length + 2)) }));
      const libro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(libro, hoja, 'Casos');
      const hoy = new Date();
      XLSX.writeFile(libro, 'buscar_' + _isoBQ(hoy) + '_' + casos.length + (porVisita ? '-visitas' : '-casos') + '.xlsx');
      if (onColumnas) onColumnas([...sel]);   // la tabla queda con las mismas columnas (y BQ_EXP_KEY)
      toast('Excel descargado · quedó registrado en la auditoría');
      onCerrar();
    } catch (e) {
      setError((e && e.message) || 'No se pudo exportar.');
    }
    setOcupado(false);
  }

  return (
    <div className="bq-export-velo" onClick={e => { if (e.target === e.currentTarget && !ocupado) onCerrar(); }}>
      <div className="bq-export" role="dialog" aria-modal="true" aria-labelledby="bq-export-tit">
        <div className="bq-export-cab">
          <h2 id="bq-export-tit">Exportar {_n0BQ(casos.length)} {unidad}</h2>
          <button type="button" className="vc-btn bq-ico" onClick={onCerrar} disabled={ocupado} aria-label="Cerrar">×</button>
        </div>
        <div className="bq-opts bq-export-presets">
          <span>Atajos:</span>
          {BQ_EXP_PRESETS.map(([l, ks]) => {
            const on = ks.slice().sort().join() === actual;
            return <button key={l} type="button" className={'bq-op' + (on ? ' on' : '')} aria-pressed={on} onClick={() => setSel(new Set(ks))}><span>{l}</span></button>;
          })}
        </div>
        <div className="bq-export-cols">
          {grupos.map(g => {
            const cs = columns.filter(c => c[0] === g), todas = cs.every(c => sel.has(c[1]));
            return (
              <div key={g} className={'bq-colg' + (g === 'Datos personales' ? ' personal' : '')}>
                <h3>{g}<button type="button" onClick={() => toggleGrupo(g)}>{todas ? 'Ninguna' : 'Todas'}</button></h3>
                <div className="bq-colg-items">
                  {cs.map(c => (
                    <label key={c[1]}><input type="checkbox" checked={sel.has(c[1])} onChange={e => cambiar(c[1], e.target.checked)} />{c[2]}</label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        {personales.length > 0 && (
          <div className="bq-aviso">
            Incluye datos personales de <b>{_n0BQ(nPers)}</b> ciudadanos ({personales.map(c => c[2].toLowerCase()).join(', ')}).
            Úsalo solo para el trámite del caso; el archivo no se comparte por fuera de la Inspección.
          </div>
        )}
        {error && <div className="bq-aviso bq-aviso-error" role="alert">{error}</div>}
        <div className="bq-export-pie">
          <span>La exportación queda registrada en la auditoría.</span>
          <button type="button" className="vc-btn vc-btn-cta" onClick={descargar} disabled={!sel.size || ocupado || !casos.length}>
            {ocupado ? 'Preparando…' : 'Descargar ' + _n0BQ(casos.length) + ' filas · ' + colsExp.length + ' columnas'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Buscar en tabla (2026-12-04, decisiones del usuario) ──────
// Los mismos casos de la lista, un renglón por caso (o por visita con la
// casilla) y las columnas del catálogo de Exportar. Solo para leer: tocar un
// renglón abre la hoja de «Ver datos». Cabecera y «Radicado» fijos al
// desplazar. Lógica pura en utils.js (columnasTablaBuscar, filasTablaBuscar,
// ordenarTablaBuscar). Propuesta: docs/PROPUESTA_2026-12-04_buscar-tabla.md.
const BQT_LARGAS = new Set(['infr', 'obs', 'lobs', 'reit', 'vis', 'ldest', 'lreq', 'ltipo', 'dir']);
const BQT_LINKS = new Set(['l_carpeta', 'l_acta', 'l_inf', 'l_rf']);
const _sinTeclaBQ = e => e.stopPropagation();

function CeldaBQ({ c, col }) {
  const k = col[1];
  const v = col[3](c);
  const txt = v == null ? '' : String(v).trim();
  if (k === 'estado') {
    return <td className="bqt-est"><span className={'bq-dot ' + (BQ_EST_DOT[c.estado] || '')} aria-hidden="true" />{txt}</td>;
  }
  if (!txt) return <td><span className="bqt-vacio" title="Sin dato">—</span></td>;
  if (BQT_LINKS.has(k) && /^https?:\/\//i.test(txt)) {
    return (
      <td><a href={txt} target="_blank" rel="noopener noreferrer" onClick={_sinTeclaBQ} onKeyDown={_sinTeclaBQ}
        aria-label={col[2] + ': abrir en Drive'}>Abrir</a></td>
    );
  }
  if (BQT_LARGAS.has(k)) return <td className="bqt-largo" title={txt}>{txt}</td>;
  return <td className={k === 'rad' ? 'bqt-rad' : (k === 'nvis' ? 'bqt-num' : undefined)}>{txt}</td>;
}

function TablaBQ({ filas, cols, limite, porVisita, nCasos, ordenT, onOrdenar, onVer, onMas }) {
  const vis = filas.slice(0, limite);
  const ocultos = Math.max(0, filas.length - limite);
  const abrir = (e, c) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onVer(c); }
  };
  return (
    <div className="bqt">
      <div className="bqt-scroll">
        <table className="bqt-tabla" aria-rowcount={filas.length + 1}>
          <caption className="sr-only">
            {porVisita ? 'Visitas' : 'Casos'} en tabla. Toca un encabezado para ordenar; un renglón abre la ficha.
          </caption>
          <thead>
            <tr>
              {cols.map(col => {
                const on = ordenT && ordenT.k === col[1];
                return (
                  <th key={col[1]} scope="col" aria-sort={on ? (ordenT.dir === 1 ? 'ascending' : 'descending') : undefined}>
                    <button type="button" onClick={() => onOrdenar(col[1])}
                      title={on && ordenT.dir === -1 ? 'Volver al orden de «Ordenar»' : 'Ordenar por ' + col[2].toLowerCase()}>
                      {col[2]}
                      <span className="bqt-flecha" aria-hidden="true">{on ? (ordenT.dir === 1 ? '▲' : '▼') : ''}</span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {vis.map(c => (
              <tr key={c.f._idx} tabIndex={0} onClick={() => onVer(c)} onKeyDown={e => abrir(e, c)}>
                {cols.map(col => <CeldaBQ key={col[1]} c={c} col={col} />)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="bqt-pie">
        <span>
          {porVisita
            ? _n0BQ(filas.length) + (filas.length === 1 ? ' visita' : ' visitas') + ' de ' + _n0BQ(nCasos) + (nCasos === 1 ? ' caso' : ' casos')
            : _n0BQ(filas.length) + (filas.length === 1 ? ' caso' : ' casos')}
          {' · '}{cols.length} {cols.length === 1 ? 'columna' : 'columnas'}
          {ocultos > 0 && <> · se ven {_n0BQ(limite)}</>}
        </span>
        {ocultos > 0 && (
          <button type="button" className="vc-btn" onClick={onMas}>
            Mostrar {_n0BQ(Math.min(BQT_LIMITE, ocultos))} más
          </button>
        )}
      </div>
    </div>
  );
}

// Panel de columnas: el mismo catálogo y los mismos atajos de Exportar, sin
// lo que el rol no ve (datos personales y prioridad).
function TablaColumnasBQ({ canExport, cols, veTodo, porVisita, onCambiar, onCerrar }) {
  const ref = useRefB(null);
  const cerrarRef = useRefB(onCerrar);
  cerrarRef.current = onCerrar;
  useEffectB(() => {
    const caja = ref.current;
    const volver = () => { const b = caja && caja.parentNode && caja.parentNode.querySelector('button'); if (b) b.focus(); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); volver(); cerrarRef.current(); } };
    const onDown = e => { if (caja && caja.parentNode && !caja.parentNode.contains(e.target)) cerrarRef.current(); };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onDown);
    const primero = caja && caja.querySelector('button, input');
    if (primero) primero.focus();
    return () => { window.removeEventListener('keydown', onKey, true); document.removeEventListener('mousedown', onDown); };
  }, []);

  const disp = BQ_EXP_COLS.filter(c => veTodo || (!c[4] && c[1] !== 'prio'));
  const sel = new Set(cols);
  const visibles = disp.filter(c => sel.has(c[1])).map(c => c[1]).join();
  const cambiar = (k, on) => onCambiar(on ? cols.concat([k]) : cols.filter(x => x !== k));
  const grupos = [...new Set(disp.map(c => c[0]))];
  const toggleGrupo = (g) => {
    const ks = disp.filter(c => c[0] === g).map(c => c[1]);
    const todas = ks.every(k => sel.has(k));
    onCambiar(todas ? cols.filter(x => ks.indexOf(x) === -1) : cols.concat(ks));
  };
  return (
    <div id="bqt-cols" ref={ref} className="bqt-cols" role="dialog" aria-label="Columnas de la tabla">
      <div className="bqt-cols-cab">
        <span>Columnas</span>
        <button type="button" className="vc-btn bq-ico" aria-label="Cerrar" onClick={onCerrar}><Icon.Close size={14} /></button>
      </div>
      <div className="bq-opts bqt-cols-atajos">
        {BQ_EXP_PRESETS.map(([l, ks]) => {
          const on = disp.filter(c => ks.indexOf(c[1]) !== -1).map(c => c[1]).join() === visibles;
          return (
            <button key={l} type="button" className={'bq-op' + (on ? ' on' : '')} aria-pressed={on}
              onClick={() => onCambiar(ks.slice())}><span>{l}</span></button>
          );
        })}
      </div>
      <div className="bqt-cols-grupos">
        {grupos.map(g => {
          const cs = disp.filter(c => c[0] === g);
          const todas = cs.every(c => sel.has(c[1]));
          return (
            <div key={g} className="bq-colg">
              <h3>{g}<button type="button" onClick={() => toggleGrupo(g)}>{todas ? 'Ninguna' : 'Todas'}</button></h3>
              <div className="bq-colg-items">
                {cs.map(c => {
                  const fija = porVisita && c[1] === 'nvis';
                  return (
                    <label key={c[1]} title={fija ? 'Va siempre con «Una fila por visita»' : undefined}>
                      <input type="checkbox" checked={fija || sel.has(c[1])} disabled={fija}
                        onChange={e => cambiar(c[1], e.target.checked)} />
                      {c[2]}{c[4] ? <span className="bqt-personal"> · dato personal</span> : null}
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {canExport && <p className="bqt-cols-nota">Son las mismas columnas de Exportar: lo que marques aquí es lo que se descarga.</p>}
    </div>
  );
}

window.BuscarScreen = BuscarScreen;

// ── «Registrar radicado» (2026-10-29) ─────────────────────────
// Ocupa el lugar del estado vacío cuando lo tecleado es un radicado que no
// está en la base. Los cinco campos del Formulario de Google, todos
// obligatorios (decisión del usuario). Barrio y comuna salen de la dirección:
// catastro da el predio, su punto se cruza con los barrios del POT (el índice
// que Buscar ya cargó) o, si no cae en ninguno, con la capa Veredas. Se pueden
// cambiar. El punto del predio se guarda como ubicación aproximada: el
// inspector la confirma en la visita. Maqueta: propuesta-registrar-radicado.html.
const _RR_SIN_UBIC = { estado: '', barrio: '', comuna: '', punto: null };
// Casos de otro radicado en la misma placa (casosRelacionados, utils.js), con
// «Ver» para abrir su hoja. Solo informa: dos obras en el mismo predio son dos
// casos (decisión del usuario 2026-09-30).
const BQ_EST_1 = {
  PENDIENTE: 'pendiente', ASIGNADO: 'asignada', INICIADO: 'iniciada',
  COMPLETADO: 'completada', CERRADO: 'cerrada sin visita',
};
function CasosEnPlacaBQ({ casos, onVer }) {
  if (!casos || !casos.length) return null;
  return (
    <ul className="rr-placa-lista">
      {casos.slice(0, 3).map(c => {
        const u = c.ultima;
        const est = BQ_EST_1[estadoBuscarDe(u)];
        return (
          <li key={c.clave || c.radicado}>
            <span className="rr-placa-txt">
              <b>{c.radicado}</b>
              {' · ' + direccionVisible(_dirFilaBQ(u)) + (est ? ' · ' + est : '')}
            </span>
            {!c.sinRadicado && (
              <button type="button" className="vc-btn rr-placa-ver" onClick={() => onVer(u)}>Ver</button>
            )}
          </li>
        );
      })}
      {casos.length > 3 && <li className="rr-placa-mas">y {casos.length - 3} más</li>}
    </ul>
  );
}
function _dirFilaBQ(f) { return String((f && (f['DIRECCION INFRACCION'] || f['DIRECCION'])) || ''); }

// Cuadro de confirmación tras «Registrar radicado» (2026-12-03, decisión del
// usuario): qué quedó registrado, con barrio y comuna, y —si la placa ya tenía
// casos de otro radicado— el aviso de que puede ser un reiterado.
function ResumenRegistroBQ({ r, usuario, onVer, onCerrar }) {
  const ref = useRefB(null);
  useEffectB(() => { ref.current && ref.current.focus(); }, []);
  // Anotado como reiterado (2026-12-17): no hay caso nuevo, solo la anotación.
  if (r.reiteradoDe) {
    const u = r.casoPrincipal && r.casoPrincipal.ultima;
    return (
      <div className="rr rr-hecho" role="status" aria-labelledby="rr-hecho-titulo" tabIndex={-1} ref={ref}
        onKeyDown={e => { if (e.key === 'Escape') onCerrar(); }}>
        <div className="rr-cab">
          <div>
            <h2 id="rr-hecho-titulo"><span className="rr-dot rr-dot-ok" aria-hidden="true"></span>Radicado {r.radicado} anotado como reiterado</h2>
            <p>No se creó un caso nuevo: al buscar {r.radicado} se llega al caso {r.reiteradoDe}.</p>
          </div>
          <button type="button" className="rr-cerrar" aria-label="Cerrar" onClick={onCerrar}>
            <Icon.Close size={18} />
          </button>
        </div>
        <dl className="rr-hecho-lista">
          <div><dt>Radicado</dt><dd>{r.radicado}</dd></div>
          <div><dt>Fecha de radicado</dt><dd>{r.fechaRadicado}</dd></div>
          <div><dt>Reiterado de</dt><dd>{r.reiteradoDe}{u ? ' · ' + direccionVisible(_dirFilaBQ(u)) : ''}</dd></div>
        </dl>
        {r.aviso && <p className="rr-ayuda rr-hecho-aviso">{r.aviso}</p>}
        <div className="rr-pie">
          <div className="rr-botones">
            {u && <button type="button" className="btn-neutro" onClick={() => onVer(u)}>Ver el caso</button>}
            <button type="button" className="btn btn-primary" onClick={onCerrar}>Listo</button>
          </div>
        </div>
      </div>
    );
  }
  const comuna = r.rural ? 'Zona rural' : r.comuna ? 'Comuna ' + r.comuna : 'Sin comuna';
  const filas = [
    ['Radicado', r.radicado],
    ['Fecha de radicado', r.fechaRadicado],
    ['Dirección', r.direccion],
    r.referencia ? ['Referencia', r.referencia] : null,
    [r.rural ? 'Vereda' : 'Barrio', r.barrio],
    ['Comuna', comuna],
    ['Denunciante', r.denunciante],
    ['Ubicación', r.conPunto ? 'Punto del predio de catastro (el inspector la confirma en la visita)' : 'Sin punto en el mapa: el inspector la ubica en la visita'],
    ['Estado', 'Pendiente, sin asignar'],
    r.aparte ? ['Relación', 'Caso aparte de los que ya había en esta placa'] : null,
  ].filter(Boolean);
  const casos = r.enPlaca || [];
  return (
    <div className="rr rr-hecho" role="status" aria-labelledby="rr-hecho-titulo" tabIndex={-1} ref={ref}
      onKeyDown={e => { if (e.key === 'Escape') onCerrar(); }}>
      <div className="rr-cab">
        <div>
          <h2 id="rr-hecho-titulo"><span className="rr-dot rr-dot-ok" aria-hidden="true"></span>Radicado {r.radicado} registrado</h2>
          <p>Esto es lo que quedó en la base.</p>
        </div>
        <button type="button" className="rr-cerrar" aria-label="Cerrar" onClick={onCerrar}>
          <Icon.Close size={18} />
        </button>
      </div>
      <dl className="rr-hecho-lista">
        {filas.map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
      {casos.length > 0 && (
        <div className="rr-placa" role="alert">
          <p>
            <b>Puede ser un reiterado.</b>{' '}
            {casos.length === 1 ? 'En esta dirección (misma placa) ya había un caso' : 'En esta dirección (misma placa) ya había ' + casos.length + ' casos'} de otro radicado.
            {' '}Si es la misma queja, agrégalo como reiterado de ese caso
            {puede('reiterados', usuario) ? ' (en «Ver», Radicados reiterados).' : ': avísale al administrador.'}
            {' '}Si es otra obra, queda como caso aparte.
          </p>
          <CasosEnPlacaBQ casos={casos} onVer={onVer} />
        </div>
      )}
      <div className="rr-pie">
        <div className="rr-botones">
          <button type="button" className="btn btn-primary" onClick={onCerrar}>Listo</button>
        </div>
      </div>
    </div>
  );
}

function RegistrarRadicadoBQ({ radicado, direccion, filas, usuario, onVerCaso, idxBarrios, onCancelar, onRegistrado, onRecargar }) {
  const [rad, setRad] = useStateB(radicado);
  const [fecha, setFecha] = useStateB('');       // aaaa-mm-dd del <input type="date">
  const [dir, setDir] = useStateB(direccion || '');
  const [referencia, setReferencia] = useStateB(''); // opcional, no entra a catastro
  const [den, setDen] = useStateB('');
  // estado: '' (sin dirección) · 'buscando' · 'pot' · 'vereda' · 'lista' (elegido a mano o sin predio)
  const [ubic, setUbic] = useStateB(_RR_SIN_UBIC);
  const [cambiando, setCambiando] = useStateB(false);
  const [intentado, setIntentado] = useStateB(false);
  const [err, setErr] = useStateB(null);           // respuesta de error del servidor
  const [guardando, setGuardando] = useStateB(false);
  const consultaRef = useRefB(0);
  const fechaRef = useRefB(null);
  const radRef = useRefB(null);
  // normalizarDireccion deja lo rural como se escribió; en la BD va en mayúsculas.
  const dirNorm = normalizarDireccion(dir).toUpperCase();
  // ¿La placa ya tiene caso? (2026-12-01, decisión del usuario.) Solo avisa:
  // puede ser la misma queja (va como reiterado) u otra obra (caso aparte).
  const enPlaca = useMemoB(
    () => (dirNorm.length >= 5 ? casosRelacionados(filas || [], { direccion: dirNorm, radicadoPropio: rad }) : []),
    [dirNorm, filas, rad]);
  // Con casos en la placa hay que elegir (2026-12-17, decisión del usuario):
  // «misma queja de …» (queda como reiterado, sin fila propia) o «caso aparte».
  // `tipo`: '' · 'aparte' · la clave del caso. Una elección que dejó de valer
  // (cambió la dirección o la fecha la saca de plazo) cuenta como sin elegir.
  const [tipo, setTipo] = useStateB('');
  const opcionesRei = useMemoB(() => opcionesReiteradoRegistro(enPlaca, fecha), [enPlaca, fecha]);
  const hayQueElegir = opcionesRei.length > 0;
  const eleccion = !hayQueElegir ? null
    : tipo === 'aparte' ? 'aparte'
    : (opcionesRei.find(o => o.clave === tipo && !o.fueraDePlazo) || null);
  const reiteradoDe = eleccion && eleccion !== 'aparte' ? eleccion : null;

  // Llega desde una dirección sin radicado: el cursor va al radicado.
  useEffectB(() => { const el = radicado ? fechaRef.current : radRef.current; el && el.focus(); }, []);

  // Dirección → predio → barrio. Con pausa: se consulta cuando deja de escribir.
  useEffectB(() => {
    const n = ++consultaRef.current;
    if (dirNorm.length < 5) {
      setUbic(prev => prev.estado === 'lista' ? Object.assign({}, prev, { punto: null }) : _RR_SIN_UBIC);
      return;
    }
    const t = setTimeout(async () => {
      setUbic(prev => Object.assign({}, prev, { estado: 'buscando', punto: null,
        previo: prev.estado === 'buscando' ? prev.previo : prev.estado }));
      let res = null, punto = null;
      try {
        const u = await ubicarDireccionRegistro(dirNorm);
        if (u && u.puntoBarrio) {
          punto = u.puntoGuardar;
          const [lat, lon] = u.puntoBarrio;
          const pot = idxBarrios ? barrioPotPorPunto(idxBarrios, lat, lon) : null;
          const b = barrioRegistroDesdePot(pot, _LISTA_BARRIOS, _ALIAS_BARRIO_POT);
          if (b) res = Object.assign({ estado: 'pot' }, b);
          else {
            const v = await veredaDePunto(lat, lon);
            if (v) {
              const nom = _barrioDeLista(v, true) || v;
              res = { estado: 'vereda', barrio: nom, comuna: _BARRIO_A_COMUNA[nom.toUpperCase()] || 'Vereda' };
            }
          }
        }
      } catch (e) {
        console.warn('[Registrar radicado] ubicación', e.message);
      }
      if (n !== consultaRef.current) return;
      if (res) {
        setUbic(Object.assign(res, { punto }));
        setCambiando(false);
      } else {
        // Sin barrio del POT: se elige de la lista (lo ya elegido a mano se conserva).
        setUbic(prev => {
          const aMano = prev.previo === 'lista';
          return { estado: 'lista', barrio: aMano ? prev.barrio : '', comuna: aMano ? prev.comuna : '', punto, sinPredio: true };
        });
        setCambiando(true);
      }
    }, 700);
    return () => clearTimeout(t);
  }, [dirNorm, idxBarrios]);

  function elegirBarrio(v) {
    setUbic(prev => ({ estado: 'lista', barrio: v, comuna: _BARRIO_A_COMUNA[v.toUpperCase()] || '',
      punto: prev.punto, sinPredio: prev.sinPredio }));
  }

  const faltan = {
    radicado: !formaRadicadoValida(rad) ? 'El radicado debe tener 11 dígitos (o la forma AAAA-NNNNNN).' : '',
    fecha: !fecha ? 'Falta la fecha de radicado.' : (fecha > _isoBQ(new Date()) ? 'La fecha de radicado no puede ser futura.' : ''),
    direccion: !dirNorm ? 'Falta la dirección.' : '',
    tipo: hayQueElegir && !eleccion ? 'Elige si es la misma queja de un caso de esta placa o un caso aparte.' : '',
    // Un reiterado no crea fila: barrio y denunciante no se guardan en ninguna parte.
    barrio: !reiteradoDe && !ubic.barrio ? 'Falta el barrio.' : '',
    denunciante: !reiteradoDe && !den.trim() ? 'Falta el denunciante.' : '',
  };
  const msgCampo = (k) => (intentado && faltan[k]) || (err && err.campo === k ? err.error : '');
  const buscando = ubic.estado === 'buscando';

  async function registrar() {
    setIntentado(true);
    setErr(null);
    if (Object.values(faltan).some(Boolean)) return;
    setGuardando(true);
    try {
      const [a, m, d] = fecha.split('-');
      if (reiteradoDe) {
        // Misma queja: se anota en el caso, sin fila nueva. El servidor revisa
        // otra vez el plazo de 3 meses y que el radicado no esté ya en la base.
        const r = await agregarReiterado(reiteradoDe.radicado, claveRadicado(rad), d + '/' + m + '/' + a, { alRegistrar: true });
        if (r && r.ok) {
          onRegistrado({
            radicado: claveRadicado(rad), fechaRadicado: d + '/' + m + '/' + a,
            direccion: dirNorm, reiteradoDe: reiteradoDe.radicado, casoPrincipal: reiteradoDe.caso,
            aviso: r.aviso || '',
          });
          return;
        }
        setErr(r || { error: 'No se pudo anotar el reiterado.' });
        setGuardando(false);
        return;
      }
      const r = await registrarRadicado({
        radicado: claveRadicado(rad), fechaRadicado: d + '/' + m + '/' + a,
        direccion: dirNorm, barrio: ubic.barrio, comuna: ubic.comuna, denunciante: den.trim(),
        lat: ubic.punto ? ubic.punto[0] : '', lon: ubic.punto ? ubic.punto[1] : '',
        referencia: referencia.trim(),
      });
      if (r && r.ok) {
        // Lo que quedó registrado, para el cuadro de confirmación de Buscar.
        // `enPlaca` va con él: si la placa ya tenía caso, puede ser un reiterado.
        onRegistrado({
          radicado: claveRadicado(rad), fechaRadicado: d + '/' + m + '/' + a,
          direccion: dirNorm, referencia: referencia.trim(),
          barrio: ubic.barrio, comuna: ubic.comuna, rural: ubic.estado === 'vereda' || ubic.comuna === 'Vereda',
          denunciante: den.trim(), conPunto: !!ubic.punto,
          // Si ya eligió «caso aparte» no se vuelve a preguntar si es reiterado.
          enPlaca: hayQueElegir ? [] : enPlaca, aparte: eleccion === 'aparte',
        });
        return;
      }
      setErr(r || { error: 'No se pudo registrar el radicado.' });
    } catch (e) {
      setErr({ error: 'No se pudo registrar: ' + e.message });
    }
    setGuardando(false);
  }

  const campoErr = (k) => {
    const m = msgCampo(k);
    return m ? <span className="rr-ayuda rr-err" id={'rr-err-' + k}>{m}</span> : null;
  };
  const describe = (k, otro) => msgCampo(k) ? 'rr-err-' + k : otro;
  const dirCambia = dirNorm && dirNorm !== dir.trim().toUpperCase().replace(/\s+/g, ' ');

  return (
    <div className="rr" role="region" aria-labelledby="rr-titulo"
      onKeyDown={e => { if (e.key === 'Escape' && !guardando) onCancelar(); }}>
      <div className="rr-cab">
        <div>
          <h2 id="rr-titulo">Registrar radicado nuevo</h2>
          <p>Los mismos datos del formulario de PQR. Queda como pendiente, sin asignar.</p>
        </div>
        <button type="button" className="rr-cerrar" aria-label="Cancelar" onClick={onCancelar} disabled={guardando}>
          <Icon.Close size={18} />
        </button>
      </div>

      <form className="rr-campos" onSubmit={e => { e.preventDefault(); registrar(); }} noValidate>
        {err && !err.campo && (
          <div className="rr-banda rr-ancho" role="alert">
            <p>{err.error}</p>
            {err.duplicado && (
              <button type="button" className="btn-neutro" onClick={onRecargar}>Recargar la lista</button>
            )}
          </div>
        )}
        <div className="rr-campo">
          <label htmlFor="rr-rad">Radicado</label>
          <input id="rr-rad" ref={radRef} className="input-campo" value={rad} inputMode="numeric" autoComplete="off"
            onChange={e => setRad(e.target.value)} aria-invalid={!!msgCampo('radicado')}
            aria-describedby={describe('radicado')} />
          {campoErr('radicado')}
        </div>
        <div className="rr-campo">
          <label htmlFor="rr-fecha">Fecha de radicado</label>
          <input id="rr-fecha" ref={fechaRef} type="date" className="input-campo" value={fecha}
            max={_isoBQ(new Date())} onChange={e => setFecha(e.target.value)} aria-invalid={!!msgCampo('fecha')}
            aria-describedby={describe('fecha')} />
          {campoErr('fecha')}
        </div>
        {/* Dirección y referencia en la misma fila cuando caben. */}
        <div className="rr-campo">
          <label htmlFor="rr-dir">Dirección de la infracción</label>
          <input id="rr-dir" className="input-campo" value={dir} autoComplete="off"
            onChange={e => setDir(e.target.value)} aria-invalid={!!msgCampo('direccion')}
            aria-describedby={describe('direccion', dirCambia ? 'rr-dir-ayuda' : undefined)} />
          {msgCampo('direccion') ? campoErr('direccion') : dirCambia ? (
            <span className="rr-ayuda" id="rr-dir-ayuda">Se guardará como <b>{dirNorm}</b></span>
          ) : null}
        </div>
        <div className="rr-campo">
          <label htmlFor="rr-ref">Referencia <span className="rr-opc">(opcional)</span></label>
          <input id="rr-ref" className="input-campo" maxLength={500} value={referencia} autoComplete="off"
            onChange={e => setReferencia(e.target.value)}
            title="Lo que no es dirección. Apto o interior van en la dirección."
            placeholder="Ej.: portón verde" />
        </div>

        {hayQueElegir && (
          <fieldset className="rr-placa rr-elige rr-ancho" aria-describedby={describe('tipo')}>
            <legend>
              <b>{opcionesRei.length === 1 ? 'Esta placa ya tiene un caso.' : 'Esta placa ya tiene ' + opcionesRei.length + ' casos.'}</b>
              {' '}¿Es la misma queja?
            </legend>
            {opcionesRei.map(o => {
              const u = o.caso.ultima;
              const est = BQ_EST_1[estadoBuscarDe(u)];
              const id = 'rr-tipo-' + o.clave;
              return (
                <div key={o.clave} className={'rr-op' + (o.fueraDePlazo ? ' rr-op-no' : '')}>
                  <input type="radio" id={id} name="rr-tipo" value={o.clave} checked={tipo === o.clave}
                    disabled={o.fueraDePlazo || guardando} onChange={() => setTipo(o.clave)} />
                  <label htmlFor={id}>
                    <b>Sí, es reiterado de {o.radicado}</b>
                    <small>
                      {direccionVisible(_dirFilaBQ(u)) + (est ? ' · ' + est : '') + (o.fechaRadicado ? ' · rad. ' + o.fechaRadicado : '')}
                    </small>
                    {o.fueraDePlazo && (
                      <small className="rr-op-motivo">Se radicó más de 3 meses después de ese caso: va como caso aparte.</small>
                    )}
                  </label>
                  <button type="button" className="vc-btn rr-placa-ver" onClick={() => onVerCaso(u)}>Ver</button>
                </div>
              );
            })}
            <div className="rr-op">
              <input type="radio" id="rr-tipo-aparte" name="rr-tipo" value="aparte" checked={tipo === 'aparte'}
                disabled={guardando} onChange={() => setTipo('aparte')} />
              <label htmlFor="rr-tipo-aparte">
                <b>No, es otra obra: caso aparte</b>
                <small>Queda como caso nuevo, pendiente y sin asignar.</small>
              </label>
            </div>
            {campoErr('tipo')}
          </fieldset>
        )}
        {!hayQueElegir && enPlaca.length > 0 && (
          <div className="rr-placa rr-ancho" role="status">
            <p>
              <b>{enPlaca.length === 1 ? 'Esta placa ya tiene un caso.' : 'Esta placa ya tiene ' + enPlaca.length + ' casos.'}</b>
              {' '}Si es la misma queja, va como reiterado de ese caso
              {puede('reiterados', usuario) ? ' (en «Ver», Radicados reiterados)' : ' (lo agrega el administrador)'}; si es otra obra, regístrala aparte.
            </p>
            <CasosEnPlacaBQ casos={enPlaca} onVer={onVerCaso} />
          </div>
        )}

        {/* Misma queja: no se crea caso, así que barrio y denunciante sobran. */}
        {!reiteradoDe && (<>
        <div className="rr-ubic rr-ancho" aria-live="polite">
          <span className="rr-lbl">{ubic.estado === 'vereda' ? 'Vereda' : 'Barrio y comuna'}</span>
          {buscando && (
            <span className="rr-fuente"><span className="spinner-btn" aria-hidden="true"></span>Buscando la dirección en catastro…</span>
          )}
          {!buscando && !cambiando && ubic.barrio && (
            <>
              <div className="rr-val-fila">
                <span className="rr-val">{ubic.barrio}
                  <small> · {ubic.comuna === 'Vereda' || ubic.estado === 'vereda' ? 'Zona rural' : ubic.comuna ? 'Comuna ' + ubic.comuna : 'Sin comuna'}</small>
                </span>
                <button type="button" className="rr-cambiar" onClick={() => setCambiando(true)}>Cambiar</button>
              </div>
              <span className="rr-fuente">
                <span className={'rr-dot ' + (ubic.estado === 'lista' ? 'rr-dot-no' : 'rr-dot-ok')}></span>
                {ubic.estado === 'lista' ? 'Elegido en la lista' : 'Según el POT, por el predio de catastro'}
              </span>
            </>
          )}
          {!buscando && !cambiando && !ubic.barrio && (
            <span className="rr-fuente">Se llena al escribir la dirección.</span>
          )}
          {!buscando && cambiando && (
            <>
              <select className="input-campo" aria-label="Barrio" value={ubic.barrio}
                onChange={e => elegirBarrio(e.target.value)} aria-invalid={!!msgCampo('barrio')}>
                <option value="">Elige el barrio…</option>
                {barriosAlfabetico().map(o => <option key={o.b} value={o.b}>{o.l}</option>)}
              </select>
              <span className="rr-fuente">
                <span className="rr-dot rr-dot-esp"></span>
                {ubic.sinPredio
                  ? 'No se encontró la dirección en catastro. Elige el barrio; la comuna sale sola.'
                  : 'Elige el barrio; la comuna sale sola.'}
              </span>
            </>
          )}
          {!buscando && campoErr('barrio')}
        </div>

        <div className="rr-campo rr-ancho">
          <label htmlFor="rr-den">Denunciante</label>
          <input id="rr-den" className="input-campo" value={den} autoComplete="off"
            onChange={e => setDen(e.target.value)} aria-invalid={!!msgCampo('denunciante')}
            aria-describedby={describe('denunciante')} />
          {campoErr('denunciante')}
        </div>
        </>)}

        <div className="rr-pie rr-ancho">
          <span className="rr-nota">
            {reiteradoDe
              ? 'No se crea un caso nuevo: el radicado queda anotado en el caso ' + reiteradoDe.radicado + ' y al buscarlo lleva a ese caso.'
              : ubic.punto
              ? 'El punto del predio queda como ubicación aproximada; el inspector la confirma en la visita.'
              : 'Sin punto del predio: el inspector toma la ubicación en la visita.'}
          </span>
          <div className="rr-botones">
            <button type="button" className="btn-neutro" onClick={onCancelar} disabled={guardando}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={guardando || (buscando && !reiteradoDe)}>
              {guardando ? (reiteradoDe ? 'Anotando…' : 'Registrando…')
                : reiteradoDe ? 'Anotar como reiterado' : 'Registrar radicado'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
