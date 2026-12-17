// ═══════════════════════════════════════════════════════════════
// procesos.jsx — Pestaña «Procesos» (2026-12-15)
// Base de procesos, audiencias y consecutivo del despacho, en la app.
// Maqueta aprobada: propuesta-procesos.html (no versionada). Backend:
// procesos_hojas.js / procesos_reglas.js (PROYECTO CODE), Sheet aparte.
//
// Solo admin y supervisores, solo en escritorio. La lógica pura (vista de las
// filas del backend, avisos, qué se guarda y qué falta) vive en
// procesos-logica.js (`procVista`, `procAvisos`, `procPlan`…): aquí solo se pinta.
// El número del consecutivo lo da siempre el servidor al guardar.
// ═══════════════════════════════════════════════════════════════
const { useState: useStatePRC, useEffect: useEffectPRC, useRef: useRefPRC, useMemo: useMemoPRC } = React;

const PRC_SECCIONES_NOMBRE = { datos: 'Datos', agenda: 'Audiencias', licencia: 'Licencia', decision: 'Decisión',
  recursos: 'Recursos', firmeza: 'Ejecutoria', cobro: 'Cobro', remisiones: 'Remisiones', otros: 'Otros actos', carpeta: 'Carpeta' };
const PRC_RES_REPO = ['Confirma la decisión', 'Revoca la decisión', 'Modifica la decisión'];
const PRC_TIPO_ABRIR = [
  ['Proceso', 'Se abre expediente', 'Se instaló la primera audiencia: lleva carpeta y N° de orden', 'Abrir expediente'],
  ['Sin infracción', 'Sin infracción', 'Se responde al quejoso sin abrir proceso', 'Registrar sin infracción'],
  ['Remitido', 'Se remite', 'A otra dependencia (Espacio Público, otra inspección…)', 'Registrar remisión'],
];

function _prcHoy() { const d = new Date(); d.setHours(12, 0, 0, 0); return d; }
function _prcEsFechaPh(ph) { return ph === 'dd/mm/aaaa'; }
// 8 dígitos se vuelven dd/mm/aaaa al teclear; d/m/aaaa se completa al salir.
function _prcMascara(v, insertando) {
  if (/^\d{8}$/.test(v)) return v.slice(0, 2) + '/' + v.slice(2, 4) + '/' + v.slice(4);
  if (insertando && /^(\d{2}|\d{2}\/\d{2})$/.test(v)) return v + '/';
  return v;
}
function _prcCompletar(v) {
  const m = String(v || '').trim().match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
  return m ? m[1].padStart(2, '0') + '/' + m[2].padStart(2, '0') + '/' + m[3] : v;
}
function _prcCopiaPer(v) {
  const una = x => ({ id: x.id || '', nombre: x.nombre || '', doc: x.doc || '', tel: x.tel || '', dir: x.dir || '', correo: x.correo || '',
    apo: x.apo ? { id: x.apo.id || '', nombre: x.apo.nombre || '', doc: x.apo.doc || '', tp: x.apo.tp || '', tel: x.apo.tel || '', correo: x.apo.correo || '' } : null });
  return { q: (v.quejosos || []).map(una), i: (v.infractores || []).map(una) };
}
// Resultado + detalle de una actuación, sin repetir el resultado si el detalle ya lo trae («Resultado: …»).
function _prcDetalleRec(r) {
  const res = r.resultado && !/resultado:/i.test(r.detalle || '') ? r.resultado : '';
  return [res, r.detalle].filter(Boolean).join(' · ');
}
// «IMPORTACIÓN» se deja tal cual; un nombre, como nombre propio.
function _prcPor(x) { return /^IMPORTACI[OÓ]N$/i.test(x || '') ? 'importación' : _prcProp(x); }
function _prcCopiar(txt) { try { navigator.clipboard && navigator.clipboard.writeText(txt); } catch (e) { /* nada */ } }
function _prcNombre(x) { return typeof x === 'string' ? x : (x && (x.nombre || x.NOMBRE)) || ''; }
// Nombre propio corto para listas («VICTOR HUGO …» → «Victor Hugo …»)
function _prcProp(s) { return typeof nombrePropio === 'function' ? nombrePropio(s) : s; }

// ─────────────────────────────────────────────────────────────
// Pantalla
// ─────────────────────────────────────────────────────────────
function ProcesosScreen({ usuario, target, onNavegar }) {
  const manage = puede('procesosGestionar', usuario);
  const openSlot = screenAccess(usuario).audiencias && onNavegar
    ? id => onNavegar('audiencias', id) : null;
  const [datos, setDatos] = useStatePRC(null);
  const [error, setError] = useStatePRC('');
  const [cargando, setCargando] = useStatePRC(false);
  const [sel, setSel] = useStatePRC(target || null);
  const [q, setQ] = useStatePRC('');
  const [filtro, setFiltro] = useStatePRC({ tipo: '', estado: '', aviso: false, sus: '', carpeta: '' });
  const [listaOculta, setListaOculta] = useStatePRC(!!target);
  const [borr, setBorr] = useStatePRC({});
  const [tocados, setTocados] = useStatePRC({});
  const [hoja, setHoja] = useStatePRC(null);       // { tipo: 'abrir'|'suelto'|'mover'|'dado', ... }
  const [aviso, setAviso] = useStatePRC('');
  const [guardando, setGuardando] = useStatePRC(false);
  const [team, setTeam] = useStatePRC([]);
  const personasEquipo = useMemoPRC(() => team.map(_prcNombre).filter(Boolean).map(_prcProp), [team]);
  const firmaRef = useRefPRC('');
  const hoy = useMemoPRC(_prcHoy, []);

  async function cargar(forzar) {
    setCargando(true);
    try {
      const r = await listarProcesos(firmaRef.current && !forzar ? { firma: firmaRef.current } : {});
      if (!r || r.ok === false) throw new Error((r && r.error) || 'No se pudieron leer los procesos.');
      if (!r.sinCambios) { firmaRef.current = r.firma || ''; setDatos(r); }
      setError('');
    } catch (e) { setError(e.message || String(e)); }
    setCargando(false);
  }
  useEffectPRC(() => { cargar(true); }, []);
  useEffectPRC(() => {
    if (typeof listarInspectoresActivos !== 'function') return;
    const updateTeam = list => setTeam(list || []);
    listarInspectoresActivos({ onActualizado: updateTeam }).then(updateTeam).catch(() => {});
  }, []);
  useEffectPRC(() => { if (!aviso) return; const t = setTimeout(() => setAviso(''), 3500); return () => clearTimeout(t); }, [aviso]);

  const vistas = useMemoPRC(() => {
    if (!datos || !datos.procesos) return [];
    const A = datos.actuaciones || {}, G = datos.personas || {}, C = datos.citas || {};
    // C: citas reservadas en AUDIENCIAS para cada proceso (entran al recorrido como audiencias)
    return datos.procesos.map(p => procVista(p, A[p.ID] || [], G[p.ID] || [], hoy, C[p.ID] || []));
  }, [datos, hoy]);
  // Números del libro sin expediente (las suspensiones, sobre todo): los da listarProcesos con clave ''.
  const sueltas = useMemoPRC(() => (datos && datos.actuaciones && datos.actuaciones['']) || [], [datos]);
  const sustanciadores = useMemoPRC(() => procSupervisorNames(team, vistas).map(_prcProp), [team, vistas]);
  const visibles = useMemoPRC(() => procFiltrar(vistas, Object.assign({ q }, filtro), hoy), [vistas, q, filtro, hoy]);
  const actual = vistas.find(v => v.id === sel) || null;
  // Sin elegido, o con uno que los filtros dejaron fuera: el primero que se ve.
  useEffectPRC(() => {
    if (!visibles.length) return;
    if (!sel || !visibles.some(x => x.id === sel)) setSel(visibles[0].id);
  }, [visibles, sel]);

  useEffectPRC(() => {
    window._cuGuardSalir = async () => !guardando && (!Object.keys(borr).length ||
      await appConfirm('Hay cambios sin guardar. ¿Salir de Procesos y descartarlos?'));
    return () => { delete window._cuGuardSalir; };
  }, [borr, guardando]);

  const b = (actual && borr[actual.id]) || { otros: [] };
  function cambiarB(f) {
    // Mientras se guarda no se edita: al terminar se descarta el borrador enviado (revisión 2026-12-15).
    if (!actual || guardando) return;
    // El borrador recuerda sobre qué versión del proceso se hizo (_base): si otra persona guarda
    // entre medias, el servidor lo nota aunque la pantalla ya haya recargado.
    setBorr(prev => { const cur = prev[actual.id] || { otros: [], _base: actual.conocido }; const nx = f(Object.assign({}, cur, { otros: (cur.otros || []).slice() })); return Object.assign({}, prev, { [actual.id]: nx }); });
  }
  function tocar(k) { if (!actual || !k) return; setTocados(prev => { const s = new Set(prev[actual.id] || []); s.add(k); return Object.assign({}, prev, { [actual.id]: s }); }); }
  function descartar() {
    if (!actual) return;
    setBorr(prev => { const n = Object.assign({}, prev); delete n[actual.id]; return n; });
    setTocados(prev => { const n = Object.assign({}, prev); delete n[actual.id]; return n; });
  }

  async function guardar(plan) {
    if (!actual || guardando) return;
    setGuardando(true);
    try {
      const body = { procesoId: actual.id, conocido: b._base || actual.conocido, nuevas: plan.nuevas, datos: plan.datos };
      if (plan.personas) body.personas = plan.personas;
      const r = await guardarActuaciones(body);
      if (r && r.conflicto) {
        // El borrador pasa a la versión nueva. Quejosos e infractores viajan como lista completa:
        // lo editado ahí se quita, para no borrar a quien otra persona agregó.
        const id = actual.id, tocoPer = !!b.per;
        setBorr(prev => { const cur = prev[id]; if (!cur) return prev; const n = Object.assign({}, cur); delete n.per; delete n._base; return Object.assign({}, prev, { [id]: n }); });
        await cargar(true);
        await appAlert((r.error || 'Otra persona cambió este proceso.') + (tocoPer ? '\n\nLo que cambiaste en quejosos e infractores se quitó: vuelve a hacerlo sobre la versión nueva.' : ''),
          { titulo: 'El proceso cambió', tono: 'aviso' });
        setGuardando(false); return;
      }
      if (!r || r.ok === false) {
        await appAlert((r && r.errores && r.errores.length > 1 ? r.errores.join('\n') : (r && r.error)) || 'No se pudo guardar.', { titulo: 'No se guardó', tono: 'error' });
        setGuardando(false); return;
      }
      const dados = (r.actuaciones || []).filter(a => a.NUMERO_ACTO && a.NUMERO_EN && procDmy(hoy) === a.NUMERO_EN && !a.numeroPrevio);
      descartar();
      await cargar(true);
      if (dados.length) setHoja({ tipo: 'dado', titulo: procTitulo(actual), lista: dados.map(a => ({ tipo: a.TIPO, numero: a.NUMERO_ACTO })) });
      else setAviso(r.sinCambios ? 'Sin cambios.' : 'Guardado.');
    } catch (e) {
      await appAlert('No se pudo guardar: ' + (e.message || e), { titulo: 'Error de conexión', tono: 'error' });
    }
    setGuardando(false);
  }

  const chip = (k, v, txt) => (
    <button type="button" className="prc-chip" aria-pressed={filtro[k] === v}
      onClick={() => setFiltro(f => Object.assign({}, f, { [k]: f[k] === v ? (k === 'aviso' ? false : '') : v }))}>{txt}</button>);

  return (
    <div className="prc">
      <div className="prc-cab">
        <h1>Procesos</h1>
        <input className="prc-buscar" value={q} onChange={e => { setQ(e.target.value); setListaOculta(false); }}
          placeholder="Buscar expediente, radicado, nombre, dirección o número de acto" aria-label="Buscar en procesos" />
        <div className="prc-der">
          {manage && <><button type="button" className="prc-btn tinte" onClick={() => setHoja({ tipo: 'suelto' })}>Orden de suspensión</button>
          <button type="button" className={'prc-btn ' + (hoja || (actual && actual.tipo === 'Proceso') ? 'tinte' : 'lleno')} onClick={() => setHoja({ tipo: 'abrir' })}>
            <Icon.Plus size={18} aria-hidden="true" />Nuevo expediente</button></>}
          <button type="button" className="prc-btn-ico" onClick={() => cargar(true)} aria-label="Volver a cargar" title="Volver a cargar">
            <span className={cargando ? 'icono-girando' : ''}><Icon.Refresh size={18} /></span></button>
        </div>
      </div>
      {!listaOculta && <div className="prc-filtros">
        {chip('tipo', 'Proceso', 'Procesos')}{chip('tipo', 'Sin infracción', 'Sin infracción')}{chip('tipo', 'Remitido', 'Remitidos')}
        <span className="prc-sep" />
        {chip('estado', 'Abierto', 'Abiertos')}{chip('estado', 'En apelación', 'En apelación')}{chip('estado', 'Cerrado', 'Cerrados')}
        <span className="prc-sep" />
        {chip('aviso', true, 'Con aviso')}
        <select value={procSelectedName(sustanciadores, filtro.sus)} aria-label="Sustanciador" onChange={e => setFiltro(f => Object.assign({}, f, { sus: e.target.value }))}>
          <option value="">Sustanciador</option>{sustanciadores.map(s => <option key={s}>{s}</option>)}
        </select>
        <select value={filtro.carpeta} aria-label="Carpeta física" onChange={e => setFiltro(f => Object.assign({}, f, { carpeta: e.target.value }))}>
          <option value="">Carpeta</option><option>Archivo</option><option>Apelación</option>
          {personasEquipo.length > 0 && <optgroup label="La tiene">{personasEquipo.map(n => <option key={n}>{n}</option>)}</optgroup>}
          <option>No está en el archivo</option>
        </select>
      </div>}

      {error && !datos && <ErrorCarga titulo="No se pudieron leer los procesos" detalle={error} onReintentar={() => cargar(true)} />}
      {!datos && !error && <div className="prc-cargando"><Esqueleto tipo="lista" n={6} /></div>}

      {datos && <div className={'prc-cuerpo' + (listaOculta ? ' sin-lista' : '')}>
        <div className="prc-lista">
          {listaOculta
            ? <button type="button" className="prc-lista-abrir" onClick={() => setListaOculta(false)} aria-label="Mostrar la lista de casos">
                <span aria-hidden="true">»</span><span className="prc-lista-abrir-t">Lista · {visibles.length}</span></button>
            : <>
              <div className="prc-cuenta"><span>{visibles.length} de {vistas.length} casos</span>
                <button type="button" className="prc-enl" onClick={() => setListaOculta(true)}><span aria-hidden="true">«</span> Ocultar lista</button></div>
              {visibles.map(v => <FilaListaPRC key={v.id} v={v} on={v.id === sel} hoy={hoy} onClick={() => setSel(v.id)} />)}
              {!visibles.length && <p className="prc-vacia">{vistas.length ? 'Ningún caso con esos filtros.' : 'Todavía no hay procesos.'}</p>}
            </>}
        </div>
        <div className="prc-ficha">
          {actual
            ? (manage && actual.tipo === 'Proceso'
              ? <FormularioPRC openSlot={openSlot} key={actual.id} v={actual} b={b} hoy={hoy} sheetOpen={!!hoja} tocados={tocados[actual.id] || new Set()}
                  cambiarB={cambiarB} tocar={tocar} descartar={descartar} guardar={guardar} guardando={guardando}
                  sustanciadores={sustanciadores} citasError={!!(datos && datos.citasError)} onMover={() => setHoja({ tipo: 'mover', v: actual })} />
              : <FichaSimplePRC openSlot={openSlot} v={actual} hoy={hoy} />)
            : <p className="prc-vacia" style={{ padding: 28 }}>{vistas.length
              ? (visibles.length ? 'Elige un caso de la lista.' : 'Ajusta la búsqueda o los filtros para ver casos.')
              : <>Para registrar el primer caso, selecciona <strong>Nuevo expediente</strong> junto al buscador.</>}</p>}
        </div>
      </div>}

      {hoja && <HojaPRC onCerrar={() => setHoja(null)}>
        {hoja.tipo === 'dado' && <HojaDadoPRC hoja={hoja} usuario={usuario} hoy={hoy} onCerrar={() => setHoja(null)} />}
        {hoja.tipo === 'suelto' && <HojaSueltoPRC vistas={vistas} sueltas={sueltas} usuario={usuario} hoy={hoy} onCerrar={() => setHoja(null)} onDado={() => cargar(true)} />}
        {hoja.tipo === 'mover' && <HojaMoverPRC v={hoja.v} personas={personasEquipo} usuario={usuario} onCerrar={() => setHoja(null)}
          onHecho={async txt => { setHoja(null); await cargar(true); setAviso(txt); }} />}
        {hoja.tipo === 'abrir' && <HojaAbrirPRC vistas={vistas} sueltas={sueltas} hoy={hoy} sustanciadores={sustanciadores} onCerrar={() => setHoja(null)}
          onVer={id => { setSel(id); setHoja(null); }}
          onHecho={async (id, txt) => { setHoja(null); await cargar(true); if (id) setSel(id); setAviso(txt); }} />}
      </HojaPRC>}
      {aviso && <div className="prc-aviso-breve" role="status">{aviso}</div>}
    </div>
  );
}

function EstadoPRC({ v, corto }) {
  const pe = corto ? [] : procPendientes(v);
  const c = v.estado === 'Abierto' ? 'p-abierto' : v.estado === 'En apelación' ? 'p-apel' : v.estado === 'Cerrado' ? 'p-cerrado' : 'p-otro';
  return <span className="prc-est"><span className={'prc-punto ' + c} />{v.estado || 'Sin estado'}
    {pe.length > 0 && <span className="prc-pend">&nbsp;· falta {pe.join(' y ')}</span>}</span>;
}

function FilaListaPRC({ v, on, hoy, onClick }) {
  const av = procAvisos(v, hoy);
  const l3 = [v.barrio, v.rad ? 'Rad. ' + v.rad : '', procDondeCarpeta(v)].filter(Boolean).join(' · ');
  return (
    <button type="button" className={'prc-fila' + (on ? ' on' : '')} onClick={onClick} aria-current={on ? 'true' : undefined}>
      <div className="l1"><b>{procTitulo(v)}</b><EstadoPRC v={v} corto /></div>
      <div className="l2">{v.dir || 'Sin dirección'}</div>
      {l3 && <div className="l3">{l3}</div>}
      {av.length > 0 && <div className="l4">{av.map((a, i) => <span key={i} className={'prc-aviso ' + a.c}>{a.corto}</span>)}</div>}
    </button>
  );
}

function CabeceraPRC({ v }) {
  return (
    <div className="prc-top"><div className="t">
      <div className="prc-kicker"><span className="prc-cond">{procTitulo(v)}</span><EstadoPRC v={v} /></div>
      <div className="prc-dir">{v.dir || 'Sin dirección'}</div>
      <div className="prc-lugar">{[v.barrio, v.rad ? 'Rad. ' + v.rad : '', v.numOrden ? 'N° de orden ' + v.numOrden : ''].filter(Boolean).join(' · ')}</div>
    </div>
    <div className="prc-acc">
      {v.rad && typeof abrirPqr === 'function' && <button type="button" className="prc-btn tinte" onClick={() => abrirPqr(v.rad)}>Ver PQR</button>}
    </div></div>
  );
}

// Sin infracción y remitidos: solo lectura.
function FichaSimplePRC({ openSlot, v, hoy }) {
  return (
    <div className="prc-in">
      <CabeceraPRC v={v} />
      <dl className="prc-caso">
        <div><dt>Quejoso</dt><dd>{v.quejoso}</dd></div>
        <div><dt>Sustanciador</dt><dd>{_prcProp(v.sus) || '—'}</dd></div>
        <div style={{ gridColumn: 'span 2' }}><dt>{v.tipo === 'Remitido' ? 'Remitido a' : 'Respuesta al quejoso'}</dt>
          <dd>{v.tipo === 'Remitido' ? (v.dependencia || '—') : ([v.respuestaRad, v.respuestaFecha].filter(Boolean).join(' · ') || 'Falta responder al quejoso')}</dd></div>
      </dl>
      {v.hechos && <section className="prc-bloque-t"><h2>Hechos</h2><div className="prc-texto">{v.hechos}</div></section>}
      <section className="prc-bloque-t"><h2>Recorrido <span>{v.rec.length} actuaciones</span></h2>
        <ListaRecPRC openSlot={openSlot} rs={v.rec} /></section>
    </div>
  );
}

function ListaRecPRC({ openSlot, rs, sinNombre }) {
  if (!rs.length) return null;
  return <ul className="prc-fl">{rs.map(r => (
    <li key={r.id || (r.fecha + r.tipo)}>
          {openSlot && r.idCupo && <button type="button" className="prc-btn" style={{minHeight:44}} onClick={() => openSlot(r.idCupo)}>Ver cita</button>}
      <span className="r-f">{r.fecha}</span>
      <span className="r-c">{!sinNombre && <b>{r.tipo}</b>}{r.prox && <> <span className="prc-tag">Programada</span></>}
        {r.numero && <span className="r-n">N° {r.numero}</span>}
        {(r.detalle || r.resultado) && <span className="r-d">{_prcDetalleRec(r)}</span>}
        {r.por && <span className="r-q">Registró {_prcPor(r.por)}</span>}</span>
    </li>))}</ul>;
}

// ─────────────────────────────────────────────────────────────
// Formulario por etapas
// ─────────────────────────────────────────────────────────────
// ── Campos del formulario ──
// Van fuera de FormularioPRC a propósito: un componente definido dentro de otro
// cambia de identidad en cada render y React rehace el campo (se pierde el foco
// a cada tecla). Leen y escriben el borrador por `c` (bv, poner, errDe, tocar…).
function InpPRC({ c, k, label, ph, num, def, ancho, ayuda, area }) {
  const e = c.errDe(k), id = 'prc_' + k;
  const onCh = ev => { let val = ev.target.value; if (_prcEsFechaPh(ph)) val = _prcMascara(val, /^insert/.test((ev.nativeEvent && ev.nativeEvent.inputType) || '')); c.poner(k, val); };
  const onBl = ev => { if (_prcEsFechaPh(ph)) { const x = _prcCompletar(ev.target.value); if (x !== ev.target.value) c.poner(k, x); } c.tocar(k); };
  return (
    <div className={'prc-campo' + (ancho ? ' ancho' : '') + (e ? ' err' : '')}>
      <label htmlFor={id}>{label}</label>
      {area
        ? <textarea id={id} data-k={k} rows={area} value={c.bv(k, def)} onChange={onCh} onBlur={onBl} aria-invalid={e ? 'true' : undefined} />
        : <input id={id} data-k={k} value={c.bv(k, def)} placeholder={ph || ''} inputMode={num ? 'numeric' : undefined}
            onChange={onCh} onBlur={onBl} aria-invalid={e ? 'true' : undefined} aria-describedby={e ? id + '_e' : undefined} />}
      {ayuda && <span className="ayuda">{ayuda}</span>}
      {e && <span className="prc-err" id={id + '_e'}>{e}</span>}
    </div>);
}
function DatoPRC({ c, campo, label, ph, num, ancho, area }) {
  return <InpPRC c={c} k={'dc_' + campo} label={label} ph={ph} num={num} ancho={ancho} area={area} def={c.v[campo] || ''} />;
}
function FechaPRC(o) { return <InpPRC ph="dd/mm/aaaa" num {...o} />; }
function SelPRC({ c, k, label, ops, def, vacio }) {
  const e = c.errDe(k), id = 'prc_' + k;
  return (
    <div className={'prc-campo' + (e ? ' err' : '')}><label htmlFor={id}>{label}</label>
      <select id={id} data-k={k} value={c.bv(k, def)} onChange={ev => { c.poner(k, ev.target.value); c.tocar(k); }}>
        {vacio !== undefined && <option value="">{vacio}</option>}
        {ops.map(o => { const [val, l] = Array.isArray(o) ? o : [o, o]; return <option key={val} value={val}>{l}</option>; })}
      </select>{e && <span className="prc-err">{e}</span>}</div>);
}
function RadPRC({ c, k, label, ops, def, ocultar }) {
  const cur = c.bv(k, def), e = c.errDe(k);
  return (
    <div className={'prc-campo' + (e ? ' err' : '')}><span className={'lbl' + (ocultar ? ' sr-only' : '')} id={'l_' + k}>{label}</span>
      <div className="prc-fila-opc" role="radiogroup" aria-labelledby={'l_' + k}>
        {ops.map(o => <label key={o} className={'prc-opc' + (cur === o ? ' on' : '')}>
          <input type="radio" name={'prc_' + k} data-k={k} checked={cur === o} onChange={() => { c.poner(k, o); c.tocar(k); }} /><span>{o}</span></label>)}
      </div>{e && <span className="prc-err">{e}</span>}</div>);
}
function ChkPRC({ c, k, label, por, off }) {
  const on = c.bv(k) === '1';
  return <label className={'prc-opc' + (on ? ' on' : '') + (off ? ' off' : '')}>
    <input type="checkbox" data-k={k} checked={on} disabled={!!off} onChange={ev => c.poner(k, ev.target.checked ? '1' : '')} />
    <span>{label}{por && <span className="por">{por}</span>}</span></label>;
}
function NumPendPRC() { return <div className="prc-campo"><span className="lbl">N°</span><div className="prc-num-pend">Se da al guardar</div></div>; }
function FrowPRC({ nombre, sub, off, ancho, children }) {
  return (
    <div className={'prc-frow' + (off ? ' off' : '') + (ancho ? ' ancho' : '')}>
      <div className="prc-frow-l">{nombre}{sub && <span>{sub}</span>}</div>
      <div className="prc-frow-c">{children}</div></div>);
}
function RejPRC({ children }) { return <div className="prc-rej">{children}</div>; }
// Un acto de una sola vez: registrado → se lee; no aplica → el motivo; si no → sus campos
function ActoPRC({ c, nombre, tipo, no, sub, children }) {
  const rs = tipo ? c.recDe(tipo) : [];
  if (rs.length) return <FrowPRC nombre={nombre} sub={sub}><ListaRecPRC rs={rs} sinNombre /></FrowPRC>;
  if (no) return <FrowPRC nombre={nombre} sub={sub} off><p className="prc-no-ap">{no}</p></FrowPRC>;
  return <FrowPRC nombre={nombre} sub={sub}><RejPRC>{children}</RejPRC></FrowPRC>;
}
function SecPRC({ id, titulo, desc, estado, plegada, children }) {
  return (
    <section className={'prc-fsec' + (plegada ? ' plegada' : '')} id={'prc_s_' + id} aria-labelledby={'prc_h_' + id}>
      <header className="prc-fsec-h"><div><h2 id={'prc_h_' + id}>{titulo}</h2>{desc && <p>{desc}</p>}</div>
        {estado && <span className="prc-fsec-e"><span className={'prc-punto ' + estado[0]} />{estado[1]}</span>}</header>
      <div className="prc-fsec-b">{plegada ? <p className="prc-sec-no">{plegada}</p> : children}</div></section>);
}
function PerCampoPRC({ c, k, j, f, label, num, ancho }) {
  const x = c.per[k][j], apo = f.indexOf('apo.') === 0, campo = apo ? f.slice(4) : f;
  const val = apo ? ((x.apo || {})[campo] || '') : (x[campo] || '');
  const id = 'prc_pk_' + k + '_' + j + '_' + f.replace('.', '_');
  return <div className={'prc-campo' + (ancho ? ' ancho' : '')}><label htmlFor={id}>{label}</label>
    <input id={id} value={val} inputMode={num ? 'numeric' : undefined}
      onChange={ev => { const v2 = ev.target.value; c.cambiarPer(p => { const y = p[k][j]; if (apo) { y.apo = y.apo || {}; y.apo[campo] = v2; } else y[campo] = v2; }); }} /></div>;
}
function PersonasPRC({ c, k, tit, min, docLbl }) {
  const l = c.per[k];
  const enfocar = id => setTimeout(() => { const e = document.getElementById(id); if (e) e.focus(); }, 0);
  return <>
    {l.map((x, j) => (
      <FrowPRC key={k + j} nombre={l.length > 1 ? tit + ' ' + (j + 1) : tit}>
        <RejPRC><PerCampoPRC c={c} k={k} j={j} f="nombre" label="Nombre" ancho /><PerCampoPRC c={c} k={k} j={j} f="doc" label={docLbl} num />
          <PerCampoPRC c={c} k={k} j={j} f="tel" label="Teléfono" num /><PerCampoPRC c={c} k={k} j={j} f="dir" label="Dirección" ancho />
          <PerCampoPRC c={c} k={k} j={j} f="correo" label="Correo" ancho /></RejPRC>
        {x.apo && <div className="prc-per-apo"><span className="lbl">Apoderado de {x.nombre || 'esta persona'}</span>
          <RejPRC><PerCampoPRC c={c} k={k} j={j} f="apo.nombre" label="Nombre" ancho /><PerCampoPRC c={c} k={k} j={j} f="apo.doc" label="Cédula" num />
            <PerCampoPRC c={c} k={k} j={j} f="apo.tp" label="Tarjeta profesional" num /><PerCampoPRC c={c} k={k} j={j} f="apo.tel" label="Teléfono" num />
            <PerCampoPRC c={c} k={k} j={j} f="apo.correo" label="Correo" ancho /></RejPRC>
          <button type="button" className="prc-enl prc-per-quitar" onClick={() => c.cambiarPer(p => { p[k][j].apo = null; })}>Quitar el apoderado</button></div>}
        <div className="prc-per-acc">
          {!x.apo && <button type="button" className="prc-enl prc-per-quitar" onClick={() => {
            c.cambiarPer(p => { p[k][j].apo = { id: '', nombre: '', doc: '', tp: '', tel: '', correo: '' }; });
            enfocar('prc_pk_' + k + '_' + j + '_apo_nombre'); }}>+ Agregar apoderado</button>}
          <button type="button" className="prc-enl prc-per-quitar" onClick={() => c.cambiarPer(p => { p[k].splice(j, 1); })}>Quitar a {x.nombre || 'este ' + min}</button>
        </div>
      </FrowPRC>))}
    <FrowPRC nombre={l.length ? '' : tit}>
      <button type="button" className="prc-btn tinte prc-per-agregar" onClick={() => {
        c.cambiarPer(p => { p[k].push({ id: '', nombre: '', doc: '', tel: '', dir: '', correo: '', apo: null }); });
        enfocar('prc_pk_' + k + '_' + l.length + '_nombre');
      }}>+ Agregar {l.length ? 'otro ' : ''}{min}</button></FrowPRC>
  </>;
}
function NumeralesPRC({ c }) {
  const cur = c.numCur;
  return (
    <div className="prc-campo ancho4"><span className="lbl" id="prc_l_num">Numerales art. 135</span>
      <div className="prc-nums" role="group" aria-labelledby="prc_l_num">
        {cur.map(x => <span key={x} className="prc-num-chip"><b>{x}</b>{procNOMBRE_NUM[x]}
          <button type="button" className="prc-num-x" aria-label={'Quitar ' + x} onClick={() => c.ponerNum(cur.filter(y => y !== x))}>×</button></span>)}
        <select data-k="dc_num" aria-label="Agregar un numeral" value="" onChange={e => { if (e.target.value) c.ponerNum(cur.concat(e.target.value)); }}>
          <option value="">{cur.length ? '+ Agregar otro' : 'Elegir numeral…'}</option>
          {procNUMERALES.map(([lit, ns]) => <optgroup key={lit} label={lit}>
            {ns.map(([n, l]) => { const cod = lit.slice(-1) + '-' + n; return cur.indexOf(cod) >= 0 ? null : <option key={cod} value={cod}>{cod} · {l}</option>; })}</optgroup>)}
        </select></div></div>);
}
// Resultado de una audiencia que ya pasó (viene de Audiencias): claves a_<ID>_…
function ResultadoAudPRC({ c, r }) {
  const k = s => 'a_' + r.id + '_' + s, res = c.bv(k('res'));
  const sus = c.sustanciadores, v = c.v;
  const selected = procSelectedName(sus, v.sus);
  return <>
    <RadPRC c={c} k={k('res')} label="Resultado" ops={procRESULTADOS_AUDIENCIA} />
    {res === 'Se realizó' && <>
      <RejPRC><SelPRC c={c} k={k('pre')} label="Preside" ops={sus} def={selected || sus[0] || ''} /><SelPRC c={c} k={k('sus')} label="Sustanció" ops={sus} def={selected} /></RejPRC>
      <RadPRC c={c} k={k('repo')} label="¿Se interpuso reposición?" ops={['No', 'Sí']} def="No" />
      {c.bv(k('repo')) === 'Sí' && <><RadPRC c={c} k={k('repoRes')} label="Se resolvió" ops={PRC_RES_REPO} /><ChkPRC c={c} k={k('subs')} label="Apeló en subsidio" /></>}
      {c.conA4 && procFechaOk(r.fecha) && <ChkPRC c={c} k={k('conc')} label="Se concedió el término de 60 días" por={'Vencería el ' + procCorta(procMasHabiles(procPd(r.fecha), 60))} />}
    </>}
  </>;
}

function FormularioPRC({ openSlot, v, b, hoy, sheetOpen, tocados, cambiarB, tocar, descartar, guardar, guardando, sustanciadores, citasError, onMover }) {
  const [verFaltas, setVerFaltas] = useStatePRC(false);
  const [refVisible, setRefVisible] = useStatePRC(false);
  const scrollRef = useRefPRC(null);
  const topRef = useRefPRC(null);
  const plan = useMemoPRC(() => procPlan(v, b, hoy), [v, b, hoy]);
  const avisos = useMemoPRC(() => procAvisos(v, hoy), [v, hoy]);
  useEffectPRC(() => {
    const raiz = scrollRef.current && scrollRef.current.closest('.prc-ficha');
    if (!raiz || !topRef.current || typeof IntersectionObserver === 'undefined') return;
    const ob = new IntersectionObserver(([e]) => setRefVisible(!e.isIntersecting), { root: raiz, threshold: 0 });
    ob.observe(topRef.current);
    return () => ob.disconnect();
  }, []);

  const bv = (k, def) => (b[k] !== undefined ? b[k] : (def === undefined ? '' : def));
  const poner = (k, val) => cambiarB(x => { x[k] = val; return x; });
  const errDe = k => { if (!k || !tocados.has(k)) return ''; const f = plan.faltas.find(f => f.k === k); return f ? f.t.replace(/^[^:]+:\s*/, '') : ''; };

  const recDe = tipo => v.rec.filter(r => r.tipo === tipo);
  const tiene = tipo => v.rec.some(r => r.tipo === tipo);
  const ir = s => { const el = document.getElementById('prc_s_' + s); if (el) el.scrollIntoView({ block: 'start' }); };
  const irAFalta = f => {
    tocar(f.k); setVerFaltas(false);
    const el = f.k && document.querySelector('.prc-ficha [data-k="' + f.k + '"]');
    if (el) { el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); } else ir(f.s || 'datos');
  };

  // ── Personas (varios quejosos e infractores, con apoderado) ──
  const per = b.per || _prcCopiaPer(v);
  const cambiarPer = f => cambiarB(x => { const p = JSON.parse(JSON.stringify(x.per || _prcCopiaPer(v))); f(p); x.per = p; return x; });

  // ── Numerales ──
  const numCur = String(bv('dc_num', v.num) || '').split('·').map(s => s.trim()).filter(s => procNOMBRE_NUM[s]);
  const conA4 = numCur.indexOf('A-4') >= 0;   // los numerales del borrador, no solo los guardados
  const ordenar = a => a.slice().sort((x, y) => parseInt(x.split('-')[1], 10) - parseInt(y.split('-')[1], 10));
  const ponerNum = lista => { const t = ordenar(lista).join(' · '); cambiarB(x => { if (t === (v.num || '')) delete x.dc_num; else x.dc_num = t; return x; }); };

  // ── Audiencias, visitas e inspecciones ──
  const ETAPA_AGENDA = ['Visita técnica', 'Inspección al lugar', 'Audiencia', 'Citación'];
  const agendaRecs = v.rec.filter(r => ETAPA_AGENDA.indexOf(r.tipo) >= 0);
  const pendA = agendaRecs.filter(r => r.tipo === 'Audiencia' && r.pend);

  // Lo que los campos (componentes de arriba, fuera de este) necesitan leer y escribir.
  const c = { v, bv, poner, errDe, tocar, recDe, per, cambiarPer, sustanciadores, conA4, numCur, ponerNum };
  // ── Decisión ──
  const medidas = procMedidasProceso(v);
  const marc = medidas.concat(procSOLAS).filter(k => bv('dec_' + k) === '1');
  const editando = !v.decision.length || bv('dec_edit') === '1';
  const razonDec = k => { if (marc.indexOf(k) >= 0) return ''; const sola = marc.find(x => procSOLAS.indexOf(x) >= 0);
    if (sola) return 'No se combina con «' + procDEC[sola] + '».'; if (procSOLAS.indexOf(k) >= 0 && marc.length) return 'No se combina con otra decisión.'; return ''; };
  const decKeys = editando ? marc : v.decision;
  const sinDec = decKeys.length ? '' : 'Primero la decisión final.';
  const conc = v.rec.find(r => r.tipo === 'Concesión del término de 60 días');
  const empezarEditar = () => cambiarB(x => { x.dec_edit = '1'; v.decision.forEach(k => { x['dec_' + k] = '1'; }); x.dec_mot = v.motivo || ''; x.dec_otro = v.motivoOtro || ''; x.dec_valor = v.valorMulta || ''; return x; });
  const noEditar = () => cambiarB(x => { Object.keys(x).filter(k => k.indexOf('dec_') === 0).forEach(k => { delete x[k]; }); return x; });

  // ── Licencia ──
  const licRec = recDe('Licencia aportada'), licAp = bv('dc_licAp', '');

  // ── Recursos ──
  const apelaEnAud = Object.keys(b).some(k => /^a_.+_subs$/.test(k) && b[k] === '1');
  const conApe = tiene('Apelación') || apelaEnAud || !!bv('ape_fecha');
  const conRem = tiene('Remisión al superior') || !!bv('rem_fecha');
  const conSeg = tiene('Resolución de segunda instancia') || !!bv('seg_fecha');
  const apePend = procApelacionPendiente(v, b);
  const APE_ROW = 'Espera la segunda instancia.';

  // ── Ejecutoria, cobro ──
  const porCumplir = decKeys.filter(k => k !== 'multa' && procSOLAS.indexOf(k) < 0);
  const conMulta = decKeys.indexOf('multa') >= 0;
  const noMulta = sinDec || (conMulta ? '' : 'La decisión no trae multa.');
  const pago = bv('dc_pago', v.pago || '');
  const pagado = pago === 'TOTAL' ? 'La multa está pagada.' : '';
  const num$ = s => +String(s || '').replace(/[^\d]/g, '') || 0;
  const saldo = pago === 'PARCIAL' && v.valorMulta ? num$(v.valorMulta) - num$(bv('dc_pagoValor', v.pagoValor)) : null;
  const venceCobro = conMulta && procFechaOk(v.fechaDec) ? (() => { const d = procPd(v.fechaDec); d.setDate(d.getDate() + 116); return procCorta(d); })() : '';
  const motDup = procMotivoNoDuplicidad(v, hoy);

  // ── Otros actos ──
  const EN_ETAPA = ['Radicado', 'Radicado adicional', 'Visita técnica', 'Inspección al lugar', 'Audiencia', 'Citación', 'Concesión del término de 60 días',
    'Acta de audiencia', 'Corrección de la decisión', 'Licencia aportada', 'Apelación', 'Remisión al superior', 'Resolución de segunda instancia',
    'Notificación de segunda instancia', 'Acta de ejecutoria', 'Verificación de cumplimiento', 'Duplicidad de la multa', 'Notificación de la duplicidad',
    'Cobro persuasivo', 'Remisión a cobro coactivo', 'Remisión SSCC (demolición)', 'Remisión a Fiscalía', 'Cargue RNMC', 'Movimiento de carpeta', 'Apertura del proceso'];
  const otrosRec = v.rec.filter(r => EN_ETAPA.indexOf(r.tipo) < 0);
  const ponerOtro = (i, k, val) => cambiarB(x => { x.otros[i] = Object.assign({}, x.otros[i], { [k]: val }); return x; });
  const errOtro = (i, k) => { const key = 'otros.' + i + '.' + k; if (!tocados.has(key)) return ''; const f = plan.faltas.find(f => f.k === key); return f ? f.t.replace(/^[^:]+:\s*/, '') : ''; };

  const faltas = plan.faltas;
  const secConFalta = new Set(faltas.map(f => f.s || 'datos'));
  const hayBorrador = Object.keys(b).some(k => k !== 'otros' && k !== '_base' && b[k] !== undefined && b[k] !== '') || (b.otros || []).length > 0;
  const radAdRec = recDe('Radicado adicional');

  return (
    <div className="prc-in" ref={scrollRef}>
      <div ref={topRef}><CabeceraPRC v={v} /></div>
      {avisos.length > 0 && <div className="prc-avisos">{avisos.map((a, i) => (
        <div key={i} className={'prc-av ' + a.c}><span className="prc-punto" style={{ background: a.c === 'rojo' ? 'var(--red)' : 'var(--amber)' }} />
          <span>{a.largo}</span>{a.accion && <button type="button" className="prc-enl" onClick={() => ir(a.seccion)}>{a.accion}</button>}</div>))}</div>}

      <div className="prc-fijo">
        <div className={'prc-ref' + (refVisible ? ' ver' : '')} aria-hidden="true"><b>{procTitulo(v)}</b><span>{v.dir}</span>
          <span className="prc-ref-l">{[v.barrio, v.rad ? 'Rad. ' + v.rad : ''].filter(Boolean).join(' · ')}</span><EstadoPRC v={v} corto /></div>
        <nav className="prc-saltos" aria-label="Secciones del formulario">{procSECCIONES.map(([id, n]) => (
          <button type="button" key={id} className={'prc-salto' + (secConFalta.has(id) ? ' con-falta' : '')} onClick={() => ir(id)}>
            {PRC_SECCIONES_NOMBRE[id] || n}<span className="prc-salto-p" aria-hidden="true" /></button>))}</nav>
      </div>

      <div className="prc-form">
        <SecPRC id="datos" titulo="Datos del caso">
          <FrowPRC nombre="Queja"><RejPRC>
            <div className="prc-campo"><span className="lbl">Radicado</span><div className="prc-solo">{v.rad || '—'}</div></div>
            <div className="prc-campo"><span className="lbl">Fecha del radicado</span><div className="prc-solo">{v.fechaRad || '—'}</div></div>
            <SelPRC c={c} k="dc_sus" label="Sustanciador" ops={sustanciadores} def={procSelectedName(sustanciadores, v.sus)} vacio="Elige…" />
            <DatoPRC c={c} campo="hechos" label="Hechos denunciados" area={2} ancho /><NumeralesPRC c={c} /></RejPRC></FrowPRC>
          <FrowPRC nombre="Lugar de la obra"><RejPRC>
            <DatoPRC c={c} campo="dir" label="Dirección" ancho /><DatoPRC c={c} campo="barrio" label="Barrio o vereda" />
            <DatoPRC c={c} campo="comuna" label="Comuna" num /><DatoPRC c={c} campo="estrato" label="Estrato" num /></RejPRC></FrowPRC>
          <PersonasPRC c={c} k="q" tit="Quejoso" min="quejoso" docLbl="Cédula" />
          <PersonasPRC c={c} k="i" tit="Presunto infractor" min="presunto infractor" docLbl="Cédula o NIT" />
          <FrowPRC nombre="Radicados adicionales"><ListaRecPRC rs={radAdRec} sinNombre />
            <RejPRC><InpPRC c={c} k="radAd" label="Agregar otro" ph="11 dígitos" num /></RejPRC></FrowPRC>
          <FrowPRC nombre="Observaciones"><RejPRC><DatoPRC c={c} campo="obs" label="Otras actuaciones y observaciones" area={3} ancho /></RejPRC></FrowPRC>
        </SecPRC>

        <SecPRC id="agenda" titulo="Audiencias y visitas" desc="Vienen de Audiencias y de las visitas. Aquí solo se anota el resultado."
          estado={pendA.length ? ['ambar', 'Falta el resultado'] : null}>
          {citasError && <p className="prc-aviso ambar" role="status" style={{ whiteSpace: 'normal', margin: '0 0 10px' }}>No se pudieron leer las citas de Audiencias: puede faltar alguna. Vuelve a cargar en un momento.</p>}
          {agendaRecs.length
            ? <ol className="prc-agenda">{agendaRecs.map(r => (
              <li key={r.id} className={r.pend ? 'pend-a' : ''}>
                <span className="ag-f">{r.fecha}{r.hora ? <small> · {r.hora}</small> : null}</span>
                <div className="ag-c"><b>{r.tipo}</b>
          {openSlot && r.idCupo && <button type="button" className="prc-btn" style={{minHeight:44}} onClick={() => openSlot(r.idCupo)}>Ver cita</button>}{r.prox && <span className="prc-tag">Programada</span>}
                  {(r.resultado || r.detalle) && <span className="r-d">{_prcDetalleRec(r)}</span>}
                  {r.por && <span className="r-q">Registró {_prcPor(r.por)}</span>}
                  {r.pend && <div className="prc-pend-box"><ResultadoAudPRC c={c} r={r} /></div>}</div></li>))}</ol>
            : <p className="prc-vacia">Sin audiencias ni visitas todavía.</p>}
        </SecPRC>

        <SecPRC id="licencia" titulo="Licencia">
          {licRec.length ? <FrowPRC nombre="Licencia aportada"><ListaRecPRC rs={licRec} sinNombre /></FrowPRC> : <>
            <FrowPRC nombre="¿Aportó licencia?"><RadPRC c={c} k="dc_licAp" label="¿Aportó licencia?" ops={['Sí', 'No']} ocultar /></FrowPRC>
            {licAp === 'Sí' && <FrowPRC nombre="Licencia aportada"><RejPRC><InpPRC c={c} k="lic_n" label="N° de licencia" /><FechaPRC c={c} k="lic_fecha" label="Fecha de la licencia" /><InpPRC c={c} k="lic_cur" label="Curaduría" ancho /></RejPRC></FrowPRC>}
            {licAp === 'No' && <FrowPRC nombre="Consecuencia"><p className="prc-dato">{(() => {
              if (!conc || !procFechaOk(conc.fecha)) return 'Queda anotado que no aportó licencia.';
              const vL = procMasHabiles(procPd(conc.fecha), 60);
              return vL >= hoy ? 'El término de 60 días vence el ' + procCorta(vL) + '. Si la aporta antes, cambia la respuesta a «Sí».'
                : 'No la aportó en el término (venció el ' + procCorta(vL) + ').' + (v.decision.indexOf('multa') >= 0 ? ' Procede la duplicidad de la multa.' : '');
            })()}</p></FrowPRC>}
          </>}
        </SecPRC>

        <SecPRC id="decision" titulo="Decisión final">
          {!editando ? <>
            {recDe('Corrección de la decisión').length > 0 && <FrowPRC nombre="Correcciones" sub="Lo que decía antes"><ListaRecPRC rs={recDe('Corrección de la decisión')} sinNombre /></FrowPRC>}
            <FrowPRC nombre="Decisión"><p className="prc-dec-txt">{procTextoDec(v)}</p>
              <p className="r-d">{v.actaDecision ? 'Acta ' + (v.actaDecision.numero ? 'N° ' + v.actaDecision.numero : 'sin número') + ' del ' + v.actaDecision.fecha : ''}{v.valorMulta ? ' · multa de ' + v.valorMulta : ''}</p>
              <button type="button" className="prc-enl" onClick={empezarEditar}>Cambiar la decisión</button></FrowPRC>
          </> : <>
            <FrowPRC nombre="Acta de audiencia">{v.actaDecision
              ? <p className="r-d">Consta en el acta {v.actaDecision.numero ? 'N° ' + v.actaDecision.numero : 'sin número'} del {v.actaDecision.fecha}.</p>
              : <RejPRC><FechaPRC c={c} k="dec_fecha" label="Fecha del acta" /><NumPendPRC /></RejPRC>}</FrowPRC>
            {medidas.length > 0
              ? <FrowPRC nombre="Medidas" sub="Se pueden marcar varias" ancho><div className="prc-opc-rej">{medidas.map(k => { const r = razonDec(k); return <ChkPRC c={c} key={k} k={'dec_' + k} label={procDEC[k]} por={r} off={!!r} />; })}</div></FrowPRC>
              : <FrowPRC nombre="Medidas" off><p className="prc-no-ap">Elige los numerales del art. 135 en «Datos del caso» para ver las medidas.</p></FrowPRC>}
            <FrowPRC nombre="O bien" ancho><div className="prc-opc-rej">{procSOLAS.map(k => { const r = razonDec(k); return <ChkPRC c={c} key={k} k={'dec_' + k} label={procDEC[k]} por={r} off={!!r} />; })}</div></FrowPRC>
            {marc.indexOf('abstiene') >= 0 && <FrowPRC nombre="Motivo"><RadPRC c={c} k="dec_mot" label="Por qué se abstiene" ops={procMOTIVOS_ABSTENCION} />
              {bv('dec_mot') === 'Otro' && <RejPRC><InpPRC c={c} k="dec_otro" label="¿Cuál?" /></RejPRC>}</FrowPRC>}
            {marc.indexOf('multa') >= 0 && <FrowPRC nombre="Valor de la multa"><RejPRC><InpPRC c={c} k="dec_valor" label="Valor" ph="$" /></RejPRC></FrowPRC>}
            {bv('dec_edit') === '1' && <FrowPRC nombre="Por qué se corrige"><RejPRC><InpPRC c={c} k="dec_corr" label="Motivo" ancho /></RejPRC>
              <button type="button" className="prc-enl" onClick={noEditar}>No cambiar la decisión</button></FrowPRC>}
          </>}
          {(conc || conA4) && <FrowPRC nombre="Término de 60 días" off={!conc}>{conc && procFechaOk(conc.fecha)
            ? <p className="prc-dato">Concedido el {conc.fecha} · vence el <b>{procCorta(procMasHabiles(procPd(conc.fecha), 60))}</b></p>
            : <p className="prc-no-ap">No concedido. Se marca en el resultado de la audiencia.</p>}</FrowPRC>}
        </SecPRC>

        <SecPRC id="recursos" titulo="Recursos" estado={avisos.some(a => a.seccion === 'recursos') ? ['ambar', 'Remitir apelación'] : null}>
          <ActoPRC c={c} nombre="Apelación" tipo="Apelación" no={apelaEnAud ? 'Apelada en subsidio en la audiencia.' : sinDec}><FechaPRC c={c} k="ape_fecha" label="Fecha" /></ActoPRC>
          <ActoPRC c={c} nombre="Envío de la apelación al superior" tipo="Remisión al superior" no={sinDec || (conApe ? '' : 'Sin apelación.')}>
            <InpPRC c={c} k="rem_doc" label="Memorando" /><FechaPRC c={c} k="rem_fecha" label="Fecha" /></ActoPRC>
          <ActoPRC c={c} nombre="Segunda instancia" tipo="Resolución de segunda instancia" no={sinDec || (conRem ? '' : 'Sin envío al superior.')}>
            <InpPRC c={c} k="seg_doc" label="N° de resolución" /><FechaPRC c={c} k="seg_fecha" label="Fecha" />
            <div className="ancho4"><RadPRC c={c} k="seg_res" label="Resultado" ops={PRC_RES_REPO} /></div></ActoPRC>
          <ActoPRC c={c} nombre="Notificación" sub="De la segunda instancia" tipo="Notificación de segunda instancia" no={sinDec || (conSeg ? '' : 'Sin resolución de segunda instancia.')}>
            <FechaPRC c={c} k="not2_fecha" label="Fecha" /></ActoPRC>
        </SecPRC>

        <SecPRC id="firmeza" titulo="Ejecutoria y cumplimiento">
          <ActoPRC c={c} nombre="Acta de ejecutoria" tipo="Acta de ejecutoria" no={sinDec || (apePend ? APE_ROW : '')}><FechaPRC c={c} k="eje_fecha" label="Fecha" /><NumPendPRC /></ActoPRC>
          {!decKeys.length || apePend
            ? <FrowPRC nombre="Verificación de cumplimiento" off><p className="prc-no-ap">{sinDec || APE_ROW}</p></FrowPRC>
            : porCumplir.length
              ? <FrowPRC nombre="Verificación de cumplimiento"><ListaRecPRC rs={recDe('Verificación de cumplimiento')} sinNombre />
                <RejPRC><FechaPRC c={c} k="ver_fecha" label="Fecha" />
                  {porCumplir.length > 1 ? <SelPRC c={c} k="ver_med" label="Medida" ops={porCumplir.map(k => [k, procDEC[k]])} def={porCumplir[0]} />
                    : <div className="prc-campo"><span className="lbl">Medida</span><div className="prc-num-pend" style={{ color: 'var(--ink)' }}>{procDEC[porCumplir[0]]}</div></div>}
                  <div className="ancho4"><RadPRC c={c} k="ver_res" label="Resultado" ops={['Cumplió', 'Cumplió en parte', 'No cumplió']} /></div></RejPRC></FrowPRC>
              : <FrowPRC nombre="Verificación de cumplimiento" off><p className="prc-no-ap">La decisión no ordena una medida que cumplir.</p></FrowPRC>}
        </SecPRC>

        <SecPRC id="cobro" titulo="Multa y cobro" estado={avisos.some(a => a.seccion === 'cobro' && a.c === 'rojo') ? ['rojo', 'Cobro vencido'] : null}>
          <ActoPRC c={c} nombre="Pago" sub={v.valorMulta ? 'Multa de ' + v.valorMulta : ''} no={noMulta}>
            <SelPRC c={c} k="dc_pago" label="¿Se pagó la multa?" ops={procPAGO_OPS} def={v.pago || ''} />
            <DatoPRC c={c} campo="pagoValor" label="Valor pagado" ph="$" /><DatoPRC c={c} campo="pagoFecha" label="Fecha del pago" ph="dd/mm/aaaa" num />
            {saldo !== null && <p className="prc-dato ancho4">Saldo: <b>$ {Math.max(saldo, 0).toLocaleString('es-CO')}</b></p>}</ActoPRC>
          <ActoPRC c={c} nombre="Duplicidad de la multa" tipo="Duplicidad de la multa" no={noMulta || (apePend ? APE_ROW : '') || motDup}>
            <div className="prc-campo"><span className="lbl">N°</span><div className="prc-num-pend">El del acta de ejecutoria</div></div>
            <FechaPRC c={c} k="dup_fecha" label="Fecha" ayuda="Vacía: la del acta de ejecutoria." /><InpPRC c={c} k="dup_valor" label="Valor" ph="$" /></ActoPRC>
          <ActoPRC c={c} nombre="Notificación" sub="De la duplicidad" tipo="Notificación de la duplicidad" no={noMulta || (tiene('Duplicidad de la multa') || bv('dup_valor') ? '' : 'Sin duplicidad.')}>
            <FechaPRC c={c} k="notd_fecha" label="Fecha" /></ActoPRC>
          <ActoPRC c={c} nombre="Cobro persuasivo" tipo="Cobro persuasivo" no={noMulta || (apePend ? APE_ROW : '') || pagado}>
            <InpPRC c={c} k="per_doc" label="Radicado" /><FechaPRC c={c} k="per_fecha" label="Fecha" /></ActoPRC>
          {venceCobro && <FrowPRC nombre="Fecha límite para el cobro coactivo"><p className="prc-dato"><b>{venceCobro}</b> · 116 días desde la decisión del {v.fechaDec}</p></FrowPRC>}
          <ActoPRC c={c} nombre="Envío a cobro coactivo" tipo="Remisión a cobro coactivo" no={noMulta || (apePend ? APE_ROW : '') || pagado}>
            <InpPRC c={c} k="coa_doc" label="Memorando" /><FechaPRC c={c} k="coa_fecha" label="Fecha" /></ActoPRC>
        </SecPRC>

        <SecPRC id="remisiones" titulo="Remisiones">
          <ActoPRC c={c} nombre="SSCC · demolición" tipo="Remisión SSCC (demolición)" no={sinDec || (decKeys.indexOf('demolicion') >= 0 ? '' : 'La decisión no ordena demolición.')}>
            <InpPRC c={c} k="sscc_doc" label="Memorando" /><FechaPRC c={c} k="sscc_fecha" label="Fecha" /></ActoPRC>
          <ActoPRC c={c} nombre="Fiscalía" tipo="Remisión a Fiscalía"><InpPRC c={c} k="fis_doc" label="Radicado" /><FechaPRC c={c} k="fis_fecha" label="Fecha" /></ActoPRC>
          <ActoPRC c={c} nombre="Registro RNMC" tipo="Cargue RNMC" no={sinDec}><InpPRC c={c} k="rnmc_doc" label="N° en el RNMC" /><FechaPRC c={c} k="rnmc_fecha" label="Fecha" /></ActoPRC>
        </SecPRC>

        <SecPRC id="otros" titulo="Otros actos" desc="No reciben número nuevo; si ya tienen uno, se anota.">
          <FrowPRC nombre="Actos" ancho>
            <ListaRecPRC rs={otrosRec} />
            {(b.otros || []).map((o, i) => (
              <div key={i} className="prc-otro-fila">
                <div className="prc-campo"><span className="lbl">Acto</span><div className="prc-otro-tipo">{o.tipo}</div></div>
                <div className={'prc-campo' + (errOtro(i, 'fecha') ? ' err' : '')}><label htmlFor={'prc_o_' + i + '_fecha'}>Fecha</label>
                  <input id={'prc_o_' + i + '_fecha'} data-k={'otros.' + i + '.fecha'} value={o.fecha || ''} placeholder="dd/mm/aaaa" inputMode="numeric"
                    onChange={e => ponerOtro(i, 'fecha', _prcMascara(e.target.value, /^insert/.test((e.nativeEvent && e.nativeEvent.inputType) || '')))}
                    onBlur={e => { const c = _prcCompletar(e.target.value); if (c !== e.target.value) ponerOtro(i, 'fecha', c); tocar('otros.' + i + '.fecha'); }} />
                  {errOtro(i, 'fecha') && <span className="prc-err">{errOtro(i, 'fecha')}</span>}</div>
                {/* Sin «N°»: el número de orden es del expediente (regla del 2026-12-16). */}
                {(procCAMPOS_OTRO[o.tipo] || []).map(([k, l, x]) => Array.isArray(x)
                  ? <div key={k} className="prc-campo"><label htmlFor={'prc_o_' + i + '_' + k}>{l}</label>
                    <select id={'prc_o_' + i + '_' + k} value={o[k] || ''} onChange={e => ponerOtro(i, k, e.target.value)}><option value="">Elige…</option>{x.map(val => <option key={val}>{val}</option>)}</select></div>
                  : <div key={k} className="prc-campo"><label htmlFor={'prc_o_' + i + '_' + k}>{l}</label>
                    <input id={'prc_o_' + i + '_' + k} value={o[k] || ''} placeholder={x || ''} onChange={e => ponerOtro(i, k, e.target.value)} /></div>)}
                <div className={'prc-campo' + (errOtro(i, 'det') ? ' err' : '')}><label htmlFor={'prc_o_' + i + '_det'}>{o.tipo === 'Otra' ? 'Qué acto es' : 'Detalle'}</label>
                  <input id={'prc_o_' + i + '_det'} data-k={'otros.' + i + '.det'} value={o.det || ''} placeholder={o.tipo === 'Otra' ? 'Ej.: constancia secretarial' : 'Opcional'}
                    onChange={e => ponerOtro(i, 'det', e.target.value)} onBlur={() => tocar('otros.' + i + '.det')} />
                  {errOtro(i, 'det') && <span className="prc-err">{errOtro(i, 'det')}</span>}</div>
                <button type="button" className="prc-btn prc-quitar" aria-label={'Quitar ' + o.tipo} onClick={() => cambiarB(x => { x.otros.splice(i, 1); return x; })}>×</button>
              </div>))}
            <div className="prc-campo prc-otro-add"><label htmlFor="prc_otro_add">Agregar un acto</label>
              <select id="prc_otro_add" value="" onChange={e => { const t = e.target.value; if (!t) return; const n = (b.otros || []).length;
                cambiarB(x => { x.otros.push({ tipo: t, fecha: '', det: '' }); return x; });
                setTimeout(() => { const el = document.getElementById('prc_o_' + n + '_fecha'); if (el) el.focus(); }, 0); }}>
                <option value="">Elige el acto…</option>
                {procOtrosQueAplican(v).map(([t, ts]) => <optgroup key={t} label={t}>{ts.map(x => <option key={x}>{x}</option>)}</optgroup>)}
              </select></div>
          </FrowPRC>
        </SecPRC>

        <SecPRC id="carpeta" titulo="Carpeta física">
          <FrowPRC nombre="Dónde está"><p className="prc-dec-txt" style={{ fontSize: 'var(--fs-3)' }}>{v.carpetaEn || 'Sin dato'}</p>
            {v.carpetaDesde && <p className="r-d">Desde el {v.carpetaDesde}{v.carpetaEntrego ? ' · la entregó ' + v.carpetaEntrego : ''}</p>}
            <button type="button" className="prc-btn tinte" onClick={onMover}>Mover carpeta</button></FrowPRC>
          {v.mov.length > 0 && <FrowPRC nombre="Movimientos"><ul className="prc-fl">{v.mov.map((m, i) => (
            <li key={i}><span className="r-f">{m.fecha}</span><span className="r-c"><span className="r-d" style={{ color: 'var(--ink-2)' }}>{m.detalle}</span>{m.por && <span className="r-q">Registró {_prcPor(m.por)}</span>}</span></li>))}</ul></FrowPRC>}
          <FrowPRC nombre="Expediente"><RejPRC><DatoPRC c={c} campo="folios" label="Folios" num /></RejPRC></FrowPRC>
        </SecPRC>
      </div>

      <div className="prc-guardar">
        {verFaltas && faltas.length > 1 && <div className="prc-faltas"><p className="prc-faltas-t">Para guardar falta corregir:</p>
          <ol>{faltas.map((f, i) => <li key={i}><button type="button" className="prc-enl" onClick={() => irAFalta(f)}>{f.t}</button></li>)}</ol></div>}
        <span className={'motivo' + (faltas.length ? ' falta' : '')} role="status">
          {faltas.length
            ? <><span className="prc-falta-t">{faltas.length > 1 ? 'Faltan ' + faltas.length + ' cosas. ' : ''}{faltas[0].t}</span>{' '}
              <button type="button" className="prc-enl" onClick={() => irAFalta(faltas[0])}>{faltas.length > 1 ? 'Ir' : 'Ir al campo'}</button>
              {faltas.length > 1 && <> <button type="button" className="prc-enl" aria-expanded={verFaltas} onClick={() => setVerFaltas(x => !x)}>{verFaltas ? 'Ocultar' : 'Ver las ' + faltas.length}</button></>}</>
            : plan.hay ? 'Se guarda: ' + plan.resumen.slice(0, 3).join(' · ') + (plan.resumen.length > 3 ? ' y ' + (plan.resumen.length - 3) + ' más' : '') + '.'
              : 'Sin cambios.'}
        </span>
        {hayBorrador && <button type="button" className="prc-btn" onClick={descartar} disabled={guardando}>Descartar</button>}
        <button type="button" className={sheetOpen ? 'prc-btn tinte' : 'prc-btn lleno'} disabled={!!faltas.length || !plan.hay || guardando} onClick={() => guardar(plan)}>
          {guardando ? 'Guardando…' : 'Guardar'}</button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Hojas
// ─────────────────────────────────────────────────────────────
// Diálogo como ModalUI (modal.jsx): nombre por su título (cada hoja pone el
// id PRC_HOJA_T en su <h2>), foco al abrir, Tab atrapado dentro, Esc cierra y
// al cerrar el foco vuelve al control que la abrió (auditoría de diseño, F31:
// tenía role="dialog" sin nombre ni manejo completo del foco).
const PRC_HOJA_T = 'prc-hoja-t';
function HojaPRC({ onCerrar, children }) {
  const ref = useRefPRC(null);
  const previoRef = useRefPRC(null);
  useEffectPRC(() => {
    previoRef.current = document.activeElement;
    const k = e => {
      if (e.key === 'Escape') { e.preventDefault(); onCerrar(); return; }
      if (e.key !== 'Tab' || !ref.current) return;
      // Trampa de Tab: sin esto sale al formulario de atrás, que sigue en el
      // DOM bajo el velo.
      const foco = ref.current.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
      if (!foco.length) return;
      const primero = foco[0], ultimo = foco[foco.length - 1];
      if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
    };
    document.addEventListener('keydown', k);
    const f = ref.current && ref.current.querySelector('select, input:not([type=checkbox]):not([type=radio]), textarea, .prc-btn.lleno');
    if (f) f.focus();
    return () => {
      document.removeEventListener('keydown', k);
      const p = previoRef.current;
      if (p && typeof p.focus === 'function' && document.contains(p)) p.focus();
    };
  }, []);
  return (
    <div className="prc-velo" onClick={e => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="prc-hoja" role="dialog" aria-modal="true" aria-labelledby={PRC_HOJA_T} ref={ref}>
        <button type="button" className="prc-x" aria-label="Cerrar" onClick={onCerrar}><Icon.Close size={20} /></button>
        {children}
      </div>
    </div>
  );
}

function BotonCopiarPRC({ texto }) {
  const [ok, setOk] = useStatePRC(false);
  return <button type="button" className="prc-btn tinte" onClick={() => { _prcCopiar(texto); setOk(true); }}>{ok ? 'Copiado' : 'Copiar'}</button>;
}

function HojaDadoPRC({ hoja, usuario, hoy, onCerrar }) {
  const n = hoja.lista.length;
  return <>
    <h2 className="prc-h-hoja" id={PRC_HOJA_T}>Guardado</h2>
    <div className="prc-sub">{hoja.titulo} · {n === 1 ? 'un número dado' : n + ' números dados'}</div>
    {hoja.lista.map((d, i) => <div key={i} className="prc-dado prc-dado-fila">
      <div><div className="q">{d.tipo}</div><div className="prc-numero">{d.numero}</div></div><BotonCopiarPRC texto={d.numero} /></div>)}
    <div className="prc-pie"><span className="motivo">A nombre de {_prcProp((usuario && usuario.nombre) || '') || 'quien está en la sesión'} · {procDmy(hoy)}. Quedan en el recorrido y en el libro del consecutivo.</span>
      <button type="button" className="prc-btn lleno" onClick={onCerrar}>Listo</button></div>
  </>;
}

function HojaSueltoPRC({ vistas, sueltas, usuario, hoy, onCerrar, onDado }) {
  const [tipo, setTipo] = useStatePRC(procTIPOS_SUELTO[0]);
  const [ref, setRef] = useStatePRC('');
  const [det, setDet] = useStatePRC('');
  const [dado, setDado] = useStatePRC(null);
  const [enviando, setEnviando] = useStatePRC(false);
  const [error, setError] = useStatePRC('');
  const r = ref.trim().toUpperCase().replace(/\s+/g, '');
  const radOk = /^(\d{11}|\d{4}-\d{6}|OFICIO-\d{4}-\d{2}-\d{3})$/.test(r);
  // Un caso lleva un solo número: con expediente o con suspensión ya dada, no se pide otro.
  const p = radOk ? vistas.find(v => v.tipo === 'Proceso' && (v.rad === r || v.radAd.indexOf(r) >= 0)) : null;
  const previa = radOk && !p ? procNumeroParaAbrir(r, sueltas, '') : { numero: '' };
  const motivoS = !r ? 'Escribe el radicado.' : !radOk ? 'El radicado debe tener 11 dígitos (o la forma AAAA-NNNNNN u OFICIO-AAAA-09-NNN).'
    : p ? 'Ese radicado ya tiene expediente (' + procTitulo(p) + (p.numOrden ? ', N° de orden ' + p.numOrden : '') + ').'
      : previa.numero ? 'Ese radicado ya tiene la orden N° ' + previa.numero + ' (' + previa.tipo.toLowerCase() + ').' : '';
  async function pedir() {
    if (enviando || motivoS) return;
    setEnviando(true); setError('');
    try {
      const res = await pedirNumeroSuelto({ tipo, referencia: r, detalle: det.trim() });
      if (!res || res.ok === false) setError((res && res.error) || 'No se pudo pedir el número.');
      else { setDado(res.numero); onDado && onDado(); }
    } catch (e) { setError('Sin conexión: el número no se pidió. Intenta de nuevo cuando vuelva la señal.'); }
    setEnviando(false);
  }
  return <>
    <h2 className="prc-h-hoja" id={PRC_HOJA_T}>Orden de suspensión</h2>
    <div className="prc-sub">El número de una suspensión que se da antes de abrir el expediente. Cuando se abra, el expediente toma este número.</div>
    {!dado && <>
      <div className="prc-campo"><label htmlFor="prc_sTipo">Suspensión</label>
        <select id="prc_sTipo" value={tipo} onChange={e => setTipo(e.target.value)}>{procTIPOS_SUELTO.map(t => <option key={t}>{t}</option>)}</select></div>
      <div className={'prc-campo' + (r && motivoS ? ' err' : '')}><label htmlFor="prc_sRef">Radicado</label>
        <input id="prc_sRef" value={ref} onChange={e => setRef(e.target.value)} placeholder="Ej. 20261071234" inputMode="numeric" />
        <span className="ayuda">{tipo === 'Suspensión preventiva' ? 'Se envía para que el quejoso la notifique al presunto infractor.' : 'La notifica el visitador en la visita.'}</span></div>
      <div className="prc-campo"><label htmlFor="prc_sDet">Detalle</label><input id="prc_sDet" value={det} onChange={e => setDet(e.target.value)} placeholder="Opcional" /></div>
      <div className="prc-campo ayuda">Queda a tu nombre y no se borra ni se anula.</div>
    </>}
    {dado && <div className="prc-dado"><div className="q">Número dado · {tipo}</div><div className="prc-numero">{dado}</div>
      <div className="q" style={{ fontWeight: 500 }}>A nombre de {_prcProp((usuario && usuario.nombre) || '') || 'ti'} · {procDmy(hoy)} · radicado {r}</div></div>}
    {error && <p className="prc-err" role="alert">{error}</p>}
    <div className="prc-pie">
      <span className="motivo">{!dado ? motivoS : ''}</span>
      {dado ? <><BotonCopiarPRC texto={dado} /><button type="button" className="prc-btn lleno" onClick={onCerrar}>Listo</button></>
        : <><button type="button" className="prc-btn" onClick={onCerrar}>Cancelar</button>
          <button type="button" className="prc-btn lleno" disabled={!!motivoS || enviando} onClick={pedir}>{enviando ? 'Pidiendo…' : 'Pedir número'}</button></>}
    </div>
  </>;
}

function HojaMoverPRC({ v, personas, usuario, onCerrar, onHecho }) {
  const [dest, setDest] = useStatePRC('');
  const [otro, setOtro] = useStatePRC('');
  const yo = _prcProp((usuario && usuario.nombre) || '');
  const [quien, setQuien] = useStatePRC(personas.indexOf(v.carpetaEn) >= 0 ? v.carpetaEn : yo);
  const [enviando, setEnviando] = useStatePRC(false);
  const [error, setError] = useStatePRC('');
  const destinos = ['Archivo', 'Apelación'].concat(personas, ['No está en el archivo', 'Otro']);
  const lugar = dest === 'Otro' ? otro.trim() : dest;
  const motivo = !dest ? 'Elige a dónde va.' : lugar === v.carpetaEn ? 'La carpeta ya está ahí.' : dest === 'Otro' && !lugar ? 'Escribe quién la tiene o dónde está.' : '';
  const reporta = dest === 'No está en el archivo';
  const opsQuien = personas.indexOf(quien) >= 0 || !quien ? personas : personas.concat(quien);
  async function mover() {
    if (motivo || enviando) return;
    setEnviando(true); setError('');
    try {
      const r = await moverCarpeta({ procesoId: v.id, conocido: v.conocido, a: lugar, entregadaPor: quien });
      if (!r || r.ok === false) setError((r && r.error) || 'No se pudo mover la carpeta.');
      else onHecho(reporta ? 'Reportado: la carpeta no está en el archivo.' : 'Carpeta movida a ' + lugar + '.');
    } catch (e) { setError('Sin conexión: no se movió. Intenta de nuevo.'); }
    setEnviando(false);
  }
  return <>
    <h2 className="prc-h-hoja" id={PRC_HOJA_T}>Mover carpeta</h2>
    <div className="prc-sub">Exp. {v.carpeta} · la carpeta hoy está en <b>{v.carpetaEn || 'sin dato'}</b></div>
    <div className="prc-campo"><span className="lbl" id="prc_lDest">¿A dónde va?</span>
      <div className="prc-chips" role="group" aria-labelledby="prc_lDest">{destinos.map(d =>
        <button type="button" key={d} className="prc-chip" aria-pressed={dest === d} onClick={() => setDest(d)}>{d}</button>)}</div></div>
    {dest === 'Otro' && <div className="prc-campo"><label htmlFor="prc_mOtro">¿Quién o dónde?</label><input id="prc_mOtro" value={otro} onChange={e => setOtro(e.target.value)} /></div>}
    <div className="prc-campo"><label htmlFor="prc_mQuien">{reporta ? 'Lo reporta' : 'La entrega'}</label>
      <select id="prc_mQuien" value={quien} onChange={e => setQuien(e.target.value)}>{opsQuien.map(n => <option key={n}>{n}</option>)}</select></div>
    {error && <p className="prc-err" role="alert">{error}</p>}
    <div className="prc-pie"><span className="motivo">{motivo}</span>
      <button type="button" className="prc-btn" onClick={onCerrar}>Cancelar</button>
      <button type="button" className="prc-btn lleno" disabled={!!motivo || enviando} onClick={mover}>{enviando ? 'Guardando…' : reporta ? 'Reportar' : 'Mover'}</button></div>
  </>;
}

// Datos de la visita que viajan al abrir el proceso (procesos_hojas.js, _procArmarApertura).
function _prcDatosVisita(filas) {
  if (!filas.length) return null;
  const nv = f => parseInt(f['N° VISITA'] || f['N VISITA'] || '1', 10) || 1;
  const f = filas.slice().sort((a, b) => nv(b) - nv(a))[0];
  const primera = filas.slice().sort((a, b) => nv(a) - nv(b))[0];
  const fmt = x => (typeof formatearFecha === 'function' ? formatearFecha(x) : String(x || ''));
  const den = String(f['DENUNCIANTE/REMITENTE'] || f['DENUNCIANTE'] || '').trim();
  let citado = String(f['CITADO'] || '').trim(), doc = '';
  if (citado) doc = String(f['DOCUMENTO_CITADO'] || '').trim();
  else citado = String(f['NOMBRE PERSONA ATIENDE'] || '').trim().replace(/^no se atiende.*$/i, '');
  if (doc === 'NO APORTA') doc = '';
  return {
    idVisita: String(f['ID_VISITA'] || '').trim(),
    fechaRadicado: fmt(primera['FECHA RADICADO']),
    fechaVisita: fmt(f['FECHA DE VISITA']),
    direccion: String(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '').trim(),
    barrio: String(f['BARRIO/VEREDA'] || f['BARRIO'] || '').trim(),
    comuna: String(f['COMUNA'] || '').trim(),
    hechos: '',
    quejosos: den ? [{ NOMBRE: den }] : [],
    infractores: citado ? [{ NOMBRE: citado, DOCUMENTO: doc }] : [],
    // N° de orden de la visita (la suspensión en campo dada antes): el de la primera visita que lo tenga.
    ordenPolicia: filas.slice().sort((a, b) => nv(a) - nv(b)).map(x => (typeof ordenPoliciaDe === 'function' ? ordenPoliciaDe(x) : '').trim())
      .find(o => /^\d{4}-09-\d{1,6}\s*[A-Za-z]*$/.test(o)) || '',
    _visita: f,
  };
}

function HojaAbrirPRC({ vistas, sueltas, hoy, sustanciadores, onCerrar, onVer, onHecho }) {
  const [rad, setRad] = useStatePRC('');
  const [tipo, setTipo] = useStatePRC('Proceso');
  const sigCarpeta = useMemoPRC(() => String(vistas.reduce((m, v) => Math.max(m, parseInt(v.carpeta, 10) || 0), 0) + 1), [vistas]);
  const [carpeta, setCarpeta] = useStatePRC(sigCarpeta);
  const [selectedName, setSus] = useStatePRC('');
  const sus = procSelectedName(sustanciadores, selectedName);
  const [dep, setDep] = useStatePRC(procDEPENDENCIAS[0]);
  const [fechaAud, setFechaAud] = useStatePRC(procDmy(hoy));
  const [visitas, setVisitas] = useStatePRC(null);
  const [enviando, setEnviando] = useStatePRC(false);
  const [error, setError] = useStatePRC('');
  useEffectPRC(() => { leerVisitas().then(r => setVisitas((r && r.datos) || [])).catch(() => setVisitas([])); }, []);
  const clave = s => (typeof claveRadicado === 'function' ? claveRadicado(s) : String(s || '').trim().toUpperCase());
  const r = rad.trim().toUpperCase().replace(/\s+/g, '');
  const filas = useMemoPRC(() => (visitas && r ? visitas.filter(f => clave(f['RADICADO']) === clave(r)) : []), [visitas, r]);
  const dv = useMemoPRC(() => _prcDatosVisita(filas), [filas]);
  const ya = r ? vistas.find(v => v.rad === r && (v.tipo === 'Proceso' || v.tipo === tipo)) : null;
  const num = procNumeroParaAbrir(r, sueltas, dv && dv.ordenPolicia);
  const fa = fechaAud.trim(), faMal = tipo === 'Proceso' && (!procFechaOk(fa) || procPd(fa) > procPd(procDmy(hoy)));
  const c = carpeta.trim().toUpperCase();
  const carpUsada = tipo === 'Proceso' && c && vistas.some(v => (v.carpeta || '').toUpperCase() === c);
  const motivo = !r ? 'Escribe el radicado.'
    : !/^(\d{11}|\d{4}-\d{6}|OFICIO-\d{4}-\d{2}-\d{3})$/.test(r) ? 'El radicado debe tener 11 dígitos (o la forma AAAA-NNNNNN u OFICIO-AAAA-09-NNN).'
      : ya ? 'Ese radicado ya está en Procesos.'
        : visitas === null ? 'Buscando el radicado en la base de visitas…'
          : !dv ? 'El radicado no está en la base de visitas.'
            : tipo === 'Proceso' && !/^\d{1,5}[A-Z]?$/.test(c) ? 'Escribe el número de carpeta.'
              : faMal ? 'Escribe la fecha de la primera audiencia (dd/mm/aaaa, no después de hoy).'
              : carpUsada ? 'Esa carpeta ya está usada.'
                : tipo === 'Proceso' && !sus ? 'Elige el sustanciador.'
                  : tipo === 'Remitido' && !dep ? 'Elige la dependencia.' : '';
  const ti = PRC_TIPO_ABRIR.find(x => x[0] === tipo);
  async function abrir() {
    if (motivo || enviando) return;
    setEnviando(true); setError('');
    const datosVisita = Object.assign({}, dv); delete datosVisita._visita;
    try {
      const res = await abrirProceso({ radicado: r, tipo, carpeta: tipo === 'Proceso' ? c : '', sustanciador: sus, dependencia: tipo === 'Remitido' ? dep : '',
        fechaAudiencia: tipo === 'Proceso' ? fa : '', datosVisita });
      if (!res || res.ok === false) setError((res && res.error) || 'No se pudo abrir.');
      else onHecho(res.proceso && res.proceso.ID, tipo === 'Proceso'
        ? 'Exp. ' + c + ' abierto' + (res.proceso && res.proceso.NUMERO_ORDEN ? ' con el N° de orden ' + res.proceso.NUMERO_ORDEN : '') + '. Completa los datos del caso.'
        : tipo === 'Remitido' ? 'Registrado: se remite a ' + dep + '. Falta el memorando.' : 'Registrado sin infracción. Falta responder al quejoso.');
    } catch (e) { setError('Sin conexión: no se abrió. Intenta de nuevo.'); }
    setEnviando(false);
  }
  return <>
    <h2 className="prc-h-hoja" id={PRC_HOJA_T}>Nuevo expediente</h2>
    <div className="prc-sub">Desde un radicado de la base: trae dirección, quejoso y visita.</div>
    <div className="prc-campo"><label htmlFor="prc_aRad">Radicado</label>
      <input id="prc_aRad" value={rad} onChange={e => setRad(e.target.value)} inputMode="numeric" aria-describedby="prc_aRadAy" />
      <span className="ayuda" id="prc_aRadAy">{ya ? <>Ya está en Procesos: {procTitulo(ya)} · {ya.dir}. <button type="button" className="prc-enl" onClick={() => onVer(ya.id)}>Ver</button></>
        : dv ? [dv.direccion, dv.barrio, dv.fechaVisita ? 'visita del ' + dv.fechaVisita : ''].filter(Boolean).join(' · ') : ''}</span></div>
    <div className="prc-campo"><span className="lbl" id="prc_lTi">¿Qué pasó con el radicado?</span>
      <div role="radiogroup" aria-labelledby="prc_lTi">{PRC_TIPO_ABRIR.map(([k, n, d]) => (
        <label key={k} className={'prc-opc' + (tipo === k ? ' on' : '')}><input type="radio" name="prc_ti" checked={tipo === k} onChange={() => setTipo(k)} />
          <span>{n}<span className="por">{d}</span></span></label>))}</div></div>
    <div className="prc-dos">
      {tipo === 'Proceso' && <div className={'prc-campo' + (carpUsada ? ' err' : '')}><label htmlFor="prc_aCarp">Carpeta</label>
        <input id="prc_aCarp" value={carpeta} onChange={e => setCarpeta(e.target.value)} inputMode="numeric" />
        <span className="ayuda">{carpUsada ? 'La carpeta ' + c + ' ya es de otro proceso. ' : ''}La siguiente libre es {sigCarpeta}.</span></div>}
      {tipo === 'Proceso' && <div className={'prc-campo' + (faMal && fa ? ' err' : '')}><label htmlFor="prc_aFa">Fecha de la primera audiencia</label>
        <input id="prc_aFa" value={fechaAud} onChange={e => setFechaAud(e.target.value)} placeholder="dd/mm/aaaa" inputMode="numeric" />
        <span className="ayuda">Se instaló aunque el citado no asistiera.</span></div>}
      {tipo === 'Remitido' && <div className="prc-campo"><label htmlFor="prc_aDep">Se remite a</label>
        <select id="prc_aDep" value={dep} onChange={e => setDep(e.target.value)}>{procDEPENDENCIAS.map(d => <option key={d}>{d}</option>)}</select></div>}
      <div className="prc-campo"><label htmlFor="prc_aSus">Sustanciador</label>
        <select id="prc_aSus" value={sus} onChange={e => setSus(e.target.value)}><option value="">Elige…</option>{sustanciadores.map(s => <option key={s}>{s}</option>)}</select></div>
    </div>
    {tipo === 'Proceso' && r && dv && !ya && <div className="prc-campo"><span className="lbl">N° de orden de policía</span>
      <div className="prc-solo">{num.numero
        ? <>{num.numero} · {num.de === 'suspension' ? 'el de la ' + num.tipo.toLowerCase() + (num.fecha ? ' del ' + num.fecha : '') : 'el de la visita'}</>
        : 'Se da uno nuevo al abrir el expediente.'}</div>
      <span className="ayuda">Cada expediente lleva un solo número.</span></div>}
    {error && <p className="prc-err" role="alert">{error}</p>}
    <div className="prc-pie"><span className="motivo">{motivo}</span>
      <button type="button" className="prc-btn" onClick={onCerrar}>Cancelar</button>
      <button type="button" className="prc-btn lleno" disabled={!!motivo || enviando} onClick={abrir}>{enviando ? 'Guardando…' : ti[3]}</button></div>
  </>;
}

window.ProcesosScreen = ProcesosScreen;
