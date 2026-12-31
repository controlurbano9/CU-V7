// ═══════════════════════════════════════════════════════════════
// programacion.jsx — Programación (propuesta D «La hoja», 2026-12-01)
//
// Una pestaña con hojas. Este paso trae la hoja
// Audiencias en tres modos con los mismos datos (decisión del usuario):
//   Tabla  → filas con filtros con nombre (Hoy, Esta semana, Cupos libres).
//            Lo de copiar al Excel del despacho salió el 2026-12-22.
//   Semana → al estilo Outlook pero compacta: solo las horas que tienen algo.
//   Mes    → resumen por día (citas, libres, por sustanciador); tocar un día
//            abre su semana.
// Paso 2: la hoja Visitas, en lectura (tabla, semana y mes con la zona y el máximo
// de la Agenda; cada fila abre la ficha). Editar en la celda es el paso 3.
// Desde 2026-12-09 reemplaza a las pantallas viejas (agenda.jsx y
// agenda-semana.jsx salieron del bundle).
//
// No tiene datos propios: AudienciasScreen (modo="hoja") le presta su carga,
// su copia local, sus acciones (liberar, decretar…) y
// sus hojas (la de la cita, Días sin audiencias). Toda la lógica que se puede
// probar vive en utils.js (filasHojaAudiencias, semanaHojaAudiencias,
// mesHojaAudiencias, faltantesAudiencia;
// tests/hoja-audiencias.test.js). docs/AUDITORIA_2026-12-01_agenda-audiencias.md.
// ═══════════════════════════════════════════════════════════════
const { useState: useStatePR, useMemo: useMemoPR, useEffect: useEffectPR, useRef: useRefPR } = React;

// ── Lo que quedó de agenda.jsx y agenda-semana.jsx (2026-12-09) ──
// Esas pantallas salieron del bundle (las reemplazó la Agenda de visitas);
// esto lo siguen usando esta hoja y audiencias.jsx.

// Reglas de fábrica si no se pueden leer: los visitadores de fábrica del backend
// (leerConfigAgenda) y el máximo diario en ausencia de reglas guardadas.
const AGENDA_CONFIG_FABRICA = { visitasPorInspector: 3, inspectoresAgenda: ['ALEJANDRO', 'MAURICIO'] };

// La config guarda palabras clave; se casa por palabra completa,
// case-insensitive, para que "MAURICIO" también pase con "Mauricio Pérez".
function esInspectorAgenda(nombre, palabrasClave) {
  const n = String(nombre || '').trim().toUpperCase();
  if (!n) return false;
  return (palabrasClave || []).some(k => {
    k = String(k || '').trim().toUpperCase();
    return n === k || n.indexOf(k + ' ') === 0 || n.indexOf(' ' + k + ' ') !== -1 || n.lastIndexOf(' ' + k) === n.length - k.length - 1;
  });
}

function _capitalizar(p) {
  return p ? p.charAt(0) + p.slice(1).toLowerCase() : '';
}
// «ALEJANDRO HERNANDEZ MUÑOZ» → «Alejandro Hernandez», «Alejandro».
// Declaraciones de función: audiencias.jsx va antes en el bundle y las usa igual.
function nombreCorto(n) {
  const p = String(n || '').trim().split(/\s+/);
  return [_capitalizar(p[0]), _capitalizar(p[1])].filter(Boolean).join(' ');
}
function nombrePila(n) { return _capitalizar(String(n || '').trim().split(/\s+/)[0]); }

// ⚙ Reglas: quién recibe visitas de la agenda y el máximo por inspector. Es el
// único sitio que escribe CONFIG_AGENDA. Vive aquí desde que agenda.jsx salió
// del bundle (2026-12-09); lo abre la Agenda de visitas. Al abrir lee las reglas
// del servidor: sin ellas no hay formulario, para no guardar encima las de fábrica
// ni una copia vieja (2026-12-23).
function PanelReglasAgenda({ activos, onCerrar, onGuardado }) {
  const [cfg, setCfg] = useStatePR(null);
  const [fallo, setFallo] = useStatePR(false);
  // Quién recibe visitas se elige en Equipo desde 2026-12-16. Si nadie tiene
  // todavía esa casilla, las palabras clave guardadas siguen mandando y se
  // conservan al guardar el máximo.
  const conMarca = hayMarcaRecibeVisitas(activos);
  const [sel, setSel] = useStatePR({});
  const [n, setN] = useStatePR(0);
  const [busy, setBusy] = useStatePR(false);
  const [msg, setMsg] = useStatePR('');
  const ref = useRefPR(null);
  const vivoRef = useRefPR(true);
  // Mientras guarda no se cierra: un rechazo quedaría sin verse (a los 30 segundos suelta).
  const retenida = useRetenerCapa(busy);
  function cerrar() { if (!retenida.current) onCerrar(); }

  async function leer() {
    setFallo(false);
    let c = null;
    try { c = await leerConfigAgenda({ forzar: true }); } catch (e) { /* se ofrece reintentar */ }
    if (!vivoRef.current) return;
    if (!c || !c.visitasPorInspector) { setFallo(true); return; }
    const s = {};
    activos.forEach(i => { s[i.nombre] = esInspectorAgenda(i.nombre, c.inspectoresAgenda); });
    setSel(s); setN(c.visitasPorInspector); setCfg(c);
  }

  useEffectPR(() => {
    vivoRef.current = true;
    leer();
    return () => { vivoRef.current = false; };
  }, []);
  useEffectPR(() => {
    function onClick(e) {
      if (ref.current && !ref.current.contains(e.target) && !e.target.closest('[aria-expanded]')) cerrar();
    }
    document.addEventListener('mousedown', onClick);
    return () => { document.removeEventListener('mousedown', onClick); };
  }, []);

  async function guardar() {
    if (!cfg) return;
    const insp = conMarca
      ? (cfg.inspectoresAgenda || AGENDA_CONFIG_FABRICA.inspectoresAgenda)
      : activos.filter(i => sel[i.nombre]).map(i => i.nombre);
    if (!insp.length) { setMsg('Marca al menos a una persona.'); return; }
    setBusy(true); setMsg('');
    try {
      const r = await guardarConfigAgenda({ visitasPorInspector: n, inspectoresAgenda: insp });
      if (r && r.ok === false) throw new Error(r.error || 'Error desconocido');
      onGuardado({ visitasPorInspector: n, inspectoresAgenda: insp });
    } catch (e) { setMsg(e.message); }
    setBusy(false);
  }

  return (
    <div className="ag-reglas" ref={ref} role="dialog" aria-labelledby="ag-reglas-t">
      <h3 id="ag-reglas-t">Reglas de la agenda</h3>
      {!cfg ? <>
        <div className={fallo ? 'ag-reglas-msg' : 'adm-nota'} role={fallo ? 'alert' : 'status'}>
          {fallo ? 'No se pudieron leer las reglas guardadas.' : 'Leyendo las reglas…'}</div>
        <div className="ag-reglas-pie">
          {fallo && <button type="button" className="ag-bar-btn" onClick={leer}>Reintentar</button>}
          <button type="button" className="vc-btn" onClick={cerrar}>Cancelar</button>
        </div>
      </> : <>
      <div className="ag-reglas-t">Quién recibe visitas de la agenda</div>
      {conMarca && <div className="adm-nota">Se elige en Administración › Equipo, en la ficha de cada persona.</div>}
      {!conMarca && activos.map(i => (
        <label key={i.nombre} className="ag-hab">
          <input type="checkbox" checked={!!sel[i.nombre]}
            onChange={() => setSel(s => Object.assign({}, s, { [i.nombre]: !s[i.nombre] }))} />
          <b>{i.nombre}</b>
        </label>
      ))}
      <div className="ag-reglas-fila">
        <div><b>Máximo de visitas por inspector y día</b><small>Incluye las inspecciones al lugar.</small></div>
        <div className="agenda-stepper">
          <button type="button" aria-label="Una menos" disabled={n <= 1} onClick={() => setN(n - 1)}>−</button>
          <span aria-live="polite">{n}</span>
          <button type="button" aria-label="Una más" disabled={n >= 10} onClick={() => setN(n + 1)}>+</button>
        </div>
      </div>
      {msg && <div className="ag-reglas-msg" role="alert">{msg}</div>}
      <div className="ag-reglas-pie">
        <button type="button" className="ag-bar-btn" onClick={guardar} disabled={busy} aria-busy={busy || undefined}>{busy ? 'Guardando…' : 'Guardar'}</button>
        <button type="button" className="vc-btn" onClick={cerrar}>Cancelar</button>
      </div>
      </>}
    </div>
  );
}

// El modo de cada hoja se recuerda aparte (2026-12-09): Agenda entra en la
// Semana y Audiencias en la Lista (decisión del usuario). Audiencias ya no tiene Semana.
const _PR_MODO_KEY = { visitas: 'cu_prog_modo_visitas', audiencias: 'cu_prog_modo_audiencias' };
const _PR_DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'];

// En el celular la Agenda de visitas entra en la Lista (auditoría F17,
// decisión del usuario 2026-12-16): la Semana necesita 720 px. Lo elegido en
// el celular se recuerda aparte para no arrastrarlo al escritorio.
function _prAngosto() {
  try { return window.matchMedia('(max-width: 899px)').matches; } catch (e) { return false; }
}
function _prClaveModo(hoja) {
  return _PR_MODO_KEY[hoja] + (hoja === 'visitas' && _prAngosto() ? '_cel' : '');
}

function _prLeerModo(hoja) {
  const def = hoja === 'visitas' && !_prAngosto() ? 'semana' : 'tabla';
  try {
    const m = sessionStorage.getItem(_prClaveModo(hoja));
    if (m === 'mes' || m === 'tabla') return m;
    if (m === 'semana' && hoja === 'visitas') return m;
    return def;
  } catch (e) { return def; }
}

// Marcas que dejan otras pantallas para abrir Programación › Visitas en un
// sitio (antes llevaban a la Agenda; fase 1 de
// docs/PROPUESTA_2026-12-02_retirar-agenda-audiencias.md, hueco H3):
//   cu_prog_dia          'DD/MM/YYYY': Inicio › Semana, planear ese día.
//   cu_prog_inspeccion   {fecha, fila, radicado}: ficha y gestión de una
//                        inspección al lugar, su Semana con el panel «Mover».
//   cu_prog_abrir_reglas '1': Administración › Equipo, abrir ⚙ Reglas.
// Se toman una sola vez: la hoja las lee al montar o, si ya estaba abierta,
// con el aviso `cu-prog-marca`.
const _PR_MARCAS = ['cu_prog_dia', 'cu_prog_inspeccion', 'cu_prog_abrir_reglas'];
function _prHayMarca() {
  try { return _PR_MARCAS.some(function (k) { return sessionStorage.getItem(k) != null; }); }
  catch (e) { return false; }
}
function _prTomarMarcas() {
  const m = { dia: '', inspeccion: null, reglas: false };
  try {
    m.dia = sessionStorage.getItem('cu_prog_dia') || '';
    const i = sessionStorage.getItem('cu_prog_inspeccion');
    m.inspeccion = i ? JSON.parse(i) : null;
    m.reglas = sessionStorage.getItem('cu_prog_abrir_reglas') === '1';
    _PR_MARCAS.forEach(function (k) { sessionStorage.removeItem(k); });
  } catch (e) { /* sin sessionStorage (o marca rota): se abre como siempre */ }
  return m;
}

// 'Lun 5' a partir de 'DD/MM/YYYY'.
function _prDiaCorto(fechaTxt) {
  const d = parsearFecha(fechaTxt);
  return d ? _AU_DIAS_CORTO[d.getDay()] + ' ' + d.getDate() : fechaTxt;
}
// 'Mié 16' si cae en las próximas dos semanas; si no, con el mes ('Mié 13 ene
// 2027'): con «Otro día…» la fecha puede quedar lejos y «mié 13» no basta.
function _prDiaCortoLejos(fechaTxt) {
  const d = parsearFecha(fechaTxt);
  if (!d) return fechaTxt;
  const h = new Date(); const hoy = new Date(h.getFullYear(), h.getMonth(), h.getDate());
  const dias = Math.round((d - hoy) / 86400000);
  return dias >= -14 && dias <= 14 ? _prDiaCorto(fechaTxt) : _prDiaMes(fechaTxt);
}
// 'Mié 9 dic': la fecha del primer renglón de cada día en la Lista de la Agenda.
// Con el año cuando no es el de hoy ('Lun 3 nov 2025').
function _prDiaMes(fechaTxt) {
  const d = parsearFecha(fechaTxt);
  if (!d) return fechaTxt;
  return _AU_DIAS_CORTO[d.getDay()] + ' ' + d.getDate() + ' ' + _AU_MESES[d.getMonth()].slice(0, 3) +
    (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : '');
}
function _prFechaCompleta(fechaTxt) {
  const d = parsearFecha(fechaTxt);
  return d ? _AU_DIAS_CORTO[d.getDay()] + ' ' + formatearFecha(d) : fechaTxt;
}

// Estado de un renglón con su punto y su palabra (el color solo no basta).
function _prEstado(r) {
  const t = { cita: ['cit', 'Agendado'], inspeccion: ['insp', 'Inspección al lugar'], libre: ['libre', 'Libre'],
    bloqueado: ['bloq', 'Bloqueado'], apartar: ['apartar', 'Sin habilitar'], otro: ['bloq', ''] }[r.tipo] || ['bloq', ''];
  return <span className={'ph-est ' + t[0]}><i aria-hidden="true"></i>{t[1]}{r.tipo === 'bloqueado' && r.nota ? ' · ' + r.nota : ''}</span>;
}

// La visita del renglón: la que trae (cita a mano, inspección) o la del cupo.
function _prFilaDe(r, filas) {
  if (r.fila) return r.fila;
  return r.cupo ? visitaDeCitaAudiencias(filas, r.cupo) : null;
}

// Una cita anotada en la visita (sin cupo) para abrir el panel de la cita:
// los mismos datos que una del bloque, sin sustanciador y sin liberar ni
// reprogramar (no hay cupo que mover).
function _prCitaDeVisita(r, fila) {
  const caso = r.caso || {};
  return { idCupo: 'visita-' + ((fila && fila['ID_VISITA']) || caso.radicado || caso.ordenPolicia || ''),
    fecha: r.fecha, hora: r.hora, sustanciador: '', estado: 'RESERVADO', radicado: caso.radicado || '',
    ordenPolicia: caso.ordenPolicia || '', expediente: caso.expediente || '', citado: r.citado || '',
    direccion: r.direccion || '', reservadoPor: '', manual: true, sinVisita: !fila,
    idAct: r.idAct || '', enlace: r.enlace || '', idProceso: r.idProceso || '' };
}

function _prPrimerNombre(n) { return titleCaseNombre(String(n || '').trim().split(/\s+/)[0] || ''); }

// ── Semana: Outlook, pero solo con las horas que tienen algo ──────
function _prBloque(r, onAbrir, puedeAbrir, filas, filtered) {
  const nombreSus = r.sustanciador ? _prPrimerNombre(r.sustanciador) : '';
  if (r.tipo === 'cita' || r.tipo === 'inspeccion') {
    return <CaseCard item={r}
      options={{ hearing: true, row: _prFilaDe(r, filas), hideOwner: filtered && r.tipo === 'cita' }}
      onOpen={puedeAbrir(r) ? () => onAbrir(r) : null} />;
  }
  const txt = { libre: 'Libre', bloqueado: 'Bloqueado', apartar: 'Sin habilitar' }[r.tipo] || '';
  return <span className={'ph-bq ' + r.tipo}>{txt}{nombreSus ? ' · ' + nombreSus : ''}{r.tipo === 'bloqueado' && r.nota ? ' · ' + r.nota : ''}</span>;
}

function SemanaHojaAU({ semana, onAgendar, hoyTxt, onAbrir, puedeAbrir, filas, soloInsp, filtered }) {
  const hhmm = function (h) { return h <= 12 ? h + ':00' : (h - 12) + ':00'; };
  const cols = { gridTemplateColumns: '64px repeat(5, minmax(150px, 1fr))' };
  return (
    <div className="ph-hoja">
      <div className="ph-sem" role="grid" aria-label="Semana de audiencias por hora" style={cols}>
        <div className="ph-sem-h esq" role="columnheader"></div>
        {semana.dias.map(function (d) {
          const hoy = d.fecha === hoyTxt;
          const resumen = soloInsp ? (d.festivo && !d.inspecciones ? 'Festivo' : d.inspecciones ? _prPlural(d.inspecciones, 'inspección', 'inspecciones') : 'Sin inspecciones')
            : d.festivo && !d.citas ? 'Festivo' : d.sinCupos && !d.citas ? (d.delDespacho ? 'Del despacho' : 'Sin cupos cargados')
            : (d.citas + (d.citas === 1 ? ' cita' : ' citas')) + (d.libres ? ' · ' + d.libres + (d.libres === 1 ? ' libre' : ' libres') : '');
          return (
            <div key={d.fecha} className={'ph-sem-h' + (hoy ? ' hoy' : '')} role="columnheader">
              <b>{_prDiaCorto(d.fecha)}{hoy && <span className="ph-hoy">Hoy</span>}</b>
              <span>{resumen}</span>
              {onAgendar && onAgendar(d.fecha)}
            </div>
          );
        })}
        {semana.horas.map(function (h) {
          return (
            <React.Fragment key={h}>
              <div className="ph-sem-hr" role="rowheader">{hhmm(h)}</div>
              {semana.dias.map(function (d) {
                const items = d.celdas[h] || [];
                return (
                  <div key={d.fecha + h} role="gridcell" className={'ph-sem-c' + (d.fecha === hoyTxt ? ' hoy' : '') + (d.sinCupos ? ' desp' : '')}>
                    {items.map(function (r, i) { return <React.Fragment key={i}>{_prBloque(r, onAbrir, puedeAbrir, filas, filtered)}</React.Fragment>; })}
                  </div>
                );
              })}
            </React.Fragment>
          );
        })}
        {semana.dias.some(function (d) { return d.sinHora.length; }) && (
          <React.Fragment>
            <div className="ph-sem-hr" role="rowheader">Sin hora</div>
            {semana.dias.map(function (d) {
              return <div key={d.fecha + 'sh'} role="gridcell" className="ph-sem-c">
                {d.sinHora.map(function (r, i) { return <React.Fragment key={i}>{_prBloque(r, onAbrir, puedeAbrir, filas, filtered)}</React.Fragment>; })}
              </div>;
            })}
          </React.Fragment>
        )}
      </div>
    </div>
  );
}

// ── Mes: un resumen por día; tocarlo abre el día ahí mismo ─────────
// (2026-12-03, decisiones del usuario) Tocar un día abre debajo del calendario
// una franja con todo lo del día, sin ir a la Semana; otro día cambia lo que
// muestra, el mismo día o la × la cierran. Con teclado: flechas entre días,
// Enter abre, Esc cierra. Va debajo del calendario y no debajo de la semana
// del día: el mes no salta ni se reacomoda al abrirla o al cambiar de día, y
// se ve igual en el computador y en el celular.
function MesGrillaPR({ etiqueta, semanas, hoyTxt, diaSel, onDia, etiquetaDia, contenido, franja }) {
  const grillaRef = useRefPR(null);
  // Flechas entre días (de a uno y de a semana); Esc cierra el día abierto.
  function teclas(e) {
    if (e.key === 'Escape' && diaSel) { e.preventDefault(); onDia(diaSel); return; }
    const pasos = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 }[e.key];
    if (!pasos || !grillaRef.current) return;
    const dias = Array.prototype.slice.call(grillaRef.current.querySelectorAll('.ph-mes-day'));
    const i = dias.indexOf(document.activeElement);
    if (i < 0) return;
    const sig = dias[i + pasos];
    if (sig) { e.preventDefault(); sig.focus(); }
  }
  return (
    <React.Fragment>
      <div className="ph-hoja">
        <div className="ph-mes" role="grid" aria-label={etiqueta} ref={grillaRef} onKeyDown={teclas}>
          {_PR_DIAS.map(function (n) { return <div key={n} className="ph-mes-h" role="columnheader">{n}</div>; })}
          {semanas.map(function (sem, si) {
            return (
              <React.Fragment key={si}>
                {sem.map(function (d, k) {
                  const hoy = d.fecha === hoyTxt;
                  const sel = d.fecha === diaSel;
                  return (
                    <div key={d.fecha} role="gridcell" aria-selected={sel}
                      className={'ph-mes-d' + (k === 0 ? ' ini' : '') + (d.fuera ? ' fuera' : '') + (hoy ? ' hoy' : '') + (sel ? ' sel' : '')}
                      onClick={() => onDia(d.fecha)}>
                      <button type="button" className="ph-mes-day ph-mes-n" aria-label={etiquetaDia(d)}
                        aria-expanded={sel} aria-controls={sel ? 'ph-dia-fr' : undefined}>
                        {d.dia}{hoy && <span className="ph-hoy">Hoy</span>}
                      </button>
                      {contenido(d)}
                    </div>
                  );
                })}
              </React.Fragment>
            );
          })}
        </div>
      </div>
      {franja}
    </React.Fragment>
  );
}

// La franja del día: título, resumen, «Ver la semana» y cerrar; el contenido
// lo pone cada hoja (los mismos renglones de su Tabla).
function DiaFranjaPR({ fechaTxt, hoyTxt, resumen, onCerrar, acciones, children }) {
  const ref = useRefPR(null);
  const d = parsearFecha(fechaTxt);
  const titulo = d ? fechaLargaAgenda(d) : fechaTxt;
  // Al abrir (o mover) la franja, que se vea entera si cae fuera de la pantalla.
  useEffectPR(function () {
    const el = ref.current;
    if (!el || !el.scrollIntoView) return;
    const r = el.getBoundingClientRect();
    if (r.top >= 0 && r.bottom <= window.innerHeight) return;
    // Alta (el celular, un día lleno): que se vea su encabezado, no su final.
    // Salto directo: el desplazamiento suave no siempre avanza (medido) y aquí no aporta.
    el.scrollIntoView({ block: r.height > window.innerHeight * 0.7 ? 'start' : 'nearest' });
  }, [fechaTxt]);
  return (
    <section id="ph-dia-fr" className="ph-dia-fr" ref={ref} aria-label={'Lo del ' + titulo}
      onKeyDown={function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCerrar(); } }}>
      <div className="ph-dia-fr-cab">
        <h3>{titulo}{fechaTxt === hoyTxt && <span className="ph-hoy">Hoy</span>}</h3>
        {resumen && <span className="ph-gris">{resumen}</span>}
        <span className="sp"></span>
        {acciones}
        <button type="button" className="ph-dia-fr-x" aria-label="Cerrar el día" title="Cerrar (Esc)" onClick={onCerrar}><Icon.Close size={16} /></button>
      </div>
      {children}
    </section>
  );
}

function _prPlural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
// '9:00 a. m.' → '9:00': las audiencias van de 8 a 4, la hora sola no se confunde.
const _PR_MES_MAX = 3;

function MesHojaAU({ mes, filas, hoyTxt, diaSel, onDia, soloInsp, franja, onOpen, canOpen }) {
  return (
    <MesGrillaPR etiqueta="Mes de audiencias" semanas={mes} hoyTxt={hoyTxt} diaSel={diaSel} onDia={onDia} franja={franja}
      etiquetaDia={function (d) {
        const nada = !d.citas && !d.libres && !d.bloqueados && !d.inspecciones;
        return _prDiaCorto(d.fecha) + ': ' + (nada ? (d.festivo ? 'festivo' : soloInsp ? 'sin inspecciones' : d.delDespacho ? 'del despacho' : d.sinCupos ? 'sin cupos cargados' : 'sin citas') :
          [d.citas ? _prPlural(d.citas, 'cita', 'citas') : '', d.inspecciones ? _prPlural(d.inspecciones, 'inspección', 'inspecciones') : '',
            d.libres ? _prPlural(d.libres, 'libre', 'libres') : ''].filter(Boolean).join(', '));
      }}
      contenido={function (d) {
        const sus = Object.keys(d.porSus);
        const nada = !d.citas && !d.libres && !d.bloqueados && !d.inspecciones;
        const items = d.items || [];
        return (
          <React.Fragment>
            {/* Computador: un renglón por audiencia. */}
            {items.length > 0 && (
              <span className="ph-mes-ev">
                {items.slice(0, _PR_MES_MAX).map((r, i) => (
                  <CaseCard key={i} item={r} density="chip"
                    options={{ hearing: true, row: _prFilaDe(r, filas) }}
                    onOpen={canOpen(r) ? () => onOpen(r) : null} />
                ))}
                {items.length > _PR_MES_MAX && <span className="ph-mes-mas">+ {items.length - _PR_MES_MAX} más</span>}
              </span>
            )}
            {/* Celular (el mes es angosto): el conteo. */}
            <span className="ph-mes-cnt">
              {d.citas > 0 && <span className="ph-mes-l"><b>{d.citas}</b> {d.citas === 1 ? 'cita' : 'citas'}</span>}
              {sus.length > 0 && (
                <span className="ph-mes-sus">{sus.map(function (k) {
                  return <span key={k} title={titleCaseNombre(k)}>{_prPrimerNombre(k).charAt(0)}&nbsp;{d.porSus[k]}</span>;
                })}</span>
              )}
              {d.inspecciones > 0 && <span className="ph-mes-l insp">{d.inspecciones} insp.</span>}
            </span>
            {d.libres > 0 && <span className="ph-mes-l libre">{_prPlural(d.libres, 'libre', 'libres')}</span>}
            {d.bloqueados > 0 && <span className="ph-mes-l bloq">{_prPlural(d.bloqueados, 'bloqueado', 'bloqueados')}</span>}
            {/* Con el filtro de inspecciones, «Sin cupos cargados» no dice nada: solo el festivo. */}
            {nada && !d.fuera && (d.festivo || (d.sinCupos && !soloInsp && parsearFecha(d.fecha) >= parsearFecha(hoyTxt))) && (
              <span className={'ph-mes-l desp' + (d.festivo ? '' : ' sin')}>{d.festivo ? 'Festivo' : d.delDespacho ? 'Del despacho' : 'Sin cupos cargados'}</span>
            )}
          </React.Fragment>
        );
      }} />
  );
}

// ── La hoja Audiencias ─────────────────────────────────────────
// Del Mes a la Semana o la Lista de un día: «atrás» y «Volver al mes» lo reponen con ese día abierto.
function useVueltaMesPR(clave, modo, setModo, setMes, setDia) {
  const [desde, salir] = useSitio(clave + 'desdeMes', null);
  const activo = !!desde && modo !== 'mes';
  const volver = function () { setModo('mes'); setMes(desde.mes); setDia(desde.dia); salir(null); };
  useCapa(activo, volver, { vista: true });
  return { salir, enlace: activo ? <button type="button" className="ph-enlace-osc" onClick={volver}>Volver al mes</button> : null };
}

function HojaAudiencias(p) {
  const { usuario, canManageSlots, esSup, yo, datos, filas: filasProp, hoyTxt, sustanciadores,
    pendientes, sinConexion, onReintentar, clicableCita, onAbrirCita, onNovedades, onNavegar, onHoja, cuposEl, onPedirCita, estadoRef, novedades, reservables } = p;
  const antes = p.vuelta || {};   // cómo estaba al ir a Procesos
  const canComment = puede('observaciones', usuario);
  const overview = veTodasLasAudiencias(usuario);
  const soySus = overview && esSup && sustanciadores.some(function (s) { return s.norm === yo; });
  // Cada visita con el expediente del caso si ella no lo tiene (decisión del usuario 2026-12-02).
  const filas = useMemoPR(function () {
    // Las citas antiguas se reconstruyen en el cliente a partir de BD VISITAS.
    const rows = overview ? filasProp : filasProp.filter(f => _esVisitaDe(f, usuario.usuario));
    return conExpedienteDelCaso(rows);
  }, [filasProp, overview, usuario.usuario]);
  const [modo, setModoSt] = useStatePR(function () { return _prLeerModo('audiencias'); });
  // «agenda» (la lista completa), «cupos» o «pedidas» (las citas pedidas hoy).
  const [vista, setVista] = useStatePR(antes.vista || 'agenda');
  const [includeInspections, setIncludeInspections] = useStatePR(!!antes.inspecciones);
  const [filtroSus, setFiltroSus] = useStatePR(antes.sus != null ? antes.sus : soySus ? yo : '');
  // Observaciones escritas en esta pantalla, hasta que la recarga las traiga.
  const [obsLocal, setObsLocal] = useStatePR({});
  const [q, setQ] = useStatePR(antes.q || '');
  const [lunes, setLunes] = useStatePR(function () { return antes.lunes || _auSemanaInicial().lunes; });
  const [mesRef, setMesRef] = useStatePR(function () { const h = _auHoy(); return antes.mes || { anio: h.getFullYear(), mes: h.getMonth() }; });
  // El día abierto en el Mes ('' = ninguno).
  const [diaMes, setDiaMes] = useStatePR(antes.diaMes || '');
  const [verFiltros, setVerFiltros] = useStatePR(false);   // el panel de filtros del celular
  // En pantalla ancha los filtros están a la vista: el panel sobra.
  useEffectPR(function () {
    if (!verFiltros || !window.matchMedia) return undefined;
    const ancho = window.matchMedia('(min-width: 900px)');
    const cierra = function () { if (ancho.matches) setVerFiltros(false); };
    ancho.addEventListener('change', cierra);
    return function () { ancho.removeEventListener('change', cierra); };
  }, [verFiltros]);
  const delMes = useVueltaMesPR('au_', modo, setModo, setMesRef, setDiaMes);
  // La tabla completa vive en una caja con su propio desplazamiento (la
  // cabecera queda fija); al entrar se coloca en hoy y se queda en hoy hasta
  // que la persona la mueve (`tocoRef`).
  const cajaRef = useRefPR(null);
  const tocoRef = useRefPR(false);
  // Al volver de Procesos, en vez de hoy se coloca en el día que se leía ({ fecha, delta }).
  const sitioRef = useRefPR(antes.sitio || null);
  const paginaRef = useRefPR(antes.pagina || 1);
  const montadoRef = useRefPR(false);

  function setModo(m) {
    setModoSt(m);
    try { sessionStorage.setItem(_PR_MODO_KEY.audiencias, m); } catch (e) { /* sin sessionStorage: solo esta vez */ }
  }

  const cupos = datos.cupos || [];
  const procesosCitas = useIndiceCitasLA(usuario, hoyTxt);
  const indice = procesosCitas.indice;
  // El accionante de cada audiencia: en la fila, en la tarjeta y en el buscador.
  const accionante = useMemoPR(() => accionantesAudiencias(filas, indice, usuario, procesosCitas.sueltas), [filas, indice, usuario, procesosCitas.sueltas]);
  const filters = useMemoPR(() => {
    const options = { ...hearingFilters(filtroSus, includeInspections), accionante };
    const base = tablaHojaAudiencias(filas, cupos, options);
    const rows = procHearingRows(procesosCitas.views, hoyTxt, base, { ...options, user: usuario, owners: sustanciadores.map(x => x.nombre) });
    return { ...options, rows };
  }, [filtroSus, includeInspections, accionante, filas, cupos, procesosCitas.views, hoyTxt, usuario, sustanciadores]);
  const soloInsp = filters.soloInspecciones;
  const sus = filtroSus;
  const mias = soySus && filtroSus === yo;
  const dias = useMemoPR(function () { return diasSemanaHoja(lunes); }, [lunes]);
  // Semana y Mes cumplen el mismo filtro que la Tabla (también «Inspecciones al lugar»).
  const semana = useMemoPR(function () { return semanaHojaAudiencias(filas, cupos, dias, filters); },
    [filas, cupos, dias, filters]);
  const mes = useMemoPR(function () { return mesHojaAudiencias(filas, cupos, mesRef.anio, mesRef.mes, filters); },
    [filas, cupos, mesRef, filters]);
  // Lo del día abierto en el Mes: citas e inspecciones (con el mismo filtro) y,
  // para el admin, los cupos que no son cita.
  const rowsDiaMes = useMemoPR(function () {
    return diaMes ? filasHojaAudiencias(filas, cupos, [diaMes], { ...filters, conCupos: canManageSlots }) : [];
  }, [filas, cupos, diaMes, filters, canManageSlots]);
  // La tabla completa, como el Excel (2026-12-02): todas las audiencias e
  // inspecciones, de la más vieja a la más nueva; el buscador la filtra entera.
  const search = useMemoPR(() => hearingSearchIndex(filters.rows), [filters.rows]);
  const rowsAgenda = useMemoPR(() => search(q), [search, q]);
  const dateQuery = fechaBuscadaAudiencias(q);
  const dateValue = dateQuery && dateQuery.anio && dateQuery.dia
    ? isoDeFechaHoja(new Date(dateQuery.anio, dateQuery.mes - 1, dateQuery.dia)) : '';
  function searchAgenda(value) {
    if (modo !== 'tabla') setModo('tabla');
    setVista('agenda');
    setQ(value);
  }
  const observaciones = useMemoPR(function () { return Object.assign({}, datos.observaciones || {}, obsLocal); }, [datos, obsLocal]);
  const anota = puede('procesosGestionar', usuario);
  const enAgenda = modo === 'tabla' && vista === 'agenda';
  // «Hoy»: la primera fila de hoy (o del siguiente día con algo) justo bajo la
  // cabecera; si todo es pasado, el final.
  function ubicar() {
    const el = cajaRef.current, s = sitioRef.current;
    const dia = s && el && el.querySelector('[data-fecha="' + s.fecha + '"]');
    if (dia) el.scrollTop += dia.getBoundingClientRect().top - el.getBoundingClientRect().top + s.delta;
    else if (!q.trim()) irHoy();
  }
  // Lo que se repone al volver: la lee AudienciasScreen justo antes de ir a Procesos.
  estadoRef.current = function () {
    const el = enAgenda && cajaRef.current;
    const arriba = el ? el.getBoundingClientRect().top : 0;
    const dia = el && [].find.call(el.querySelectorAll('[data-fecha]'), function (s) { return s.getBoundingClientRect().bottom > arriba + 60; });
    return { vista, q, sus: filtroSus, inspecciones: includeInspections, lunes, mes: mesRef, diaMes, pagina: paginaRef.current,
      sitio: dia ? { fecha: dia.dataset.fecha, delta: arriba - dia.getBoundingClientRect().top } : null };
  };
  function irHoy() {
    tocoRef.current = false;
    const el = cajaRef.current;
    if (!el) return;
    const tr = el.querySelector('[data-ancla="hoy"]');
    if (!tr) { el.scrollTop = el.scrollHeight; return; }
    const th = el.querySelector('.la-cab');
    el.scrollTop += tr.getBoundingClientRect().top - el.getBoundingClientRect().top - (th ? th.offsetHeight : 0);
  }
  // Alto de la caja: hasta el borde de abajo de la ventana (menos la barra de
  // pestañas del celular), para que se vea toda la hoja sin bajar la página.
  const conCaja = modo === 'tabla' && (vista === 'agenda' || vista === 'copiar');
  useEffectPR(function () {
    if (!enAgenda) tocoRef.current = false;
    if (!conCaja) return undefined;
    function medir() {
      const el = cajaRef.current;
      if (!el) return;
      const nav = document.querySelector('.nav-inferior');
      // offsetParent es null en lo fijo: la barra se mide por su alto. En el celular la lista llega hasta ella.
      const barra = nav ? nav.offsetHeight : 0;
      const abajo = barra || 16;
      el.style.maxHeight = Math.max(320, Math.floor(window.innerHeight - el.getBoundingClientRect().top - abajo)) + 'px';
    }
    medir();
    window.addEventListener('resize', medir);
    // Con la cita al lado la barra puede ocupar otro renglón: la caja se vuelve a medir.
    const barra = document.querySelector('.ph-audiencias .ds-barra');
    const ro = barra && window.ResizeObserver ? new ResizeObserver(medir) : null;
    if (ro) ro.observe(barra);
    return function () { window.removeEventListener('resize', medir); if (ro) ro.disconnect(); };
  }, [conCaja, vista, rowsAgenda.length > 0, procesosCitas.estado]);
  // Al entrar y cada vez que cambian las filas, otra vez en hoy, mientras la
  // persona no haya movido la tabla: las visitas llegan después que los cupos
  // y agregan filas encima de hoy (sin esto, «hoy» quedaba unas filas más
  // abajo; medido). Quien ya está leyendo otra parte no pierde su sitio.
  useEffectPR(function () {
    if (!enAgenda || !rowsAgenda.length || (q.trim() && !sitioRef.current) || tocoRef.current) return undefined;
    ubicar();
    // La letra y el alto de las filas terminan de acomodarse un instante después.
    const t = setTimeout(function () { if (!tocoRef.current) ubicar(); }, 300);
    return function () { clearTimeout(t); };
  }, [enAgenda, rowsAgenda, q]);
  // Buscando, los resultados desde arriba; al borrar la búsqueda, otra vez en hoy.
  useEffectPR(function () {
    if (!montadoRef.current) { montadoRef.current = true; return; }   // al entrar coloca el efecto de arriba
    sitioRef.current = null;
    if (!enAgenda || !cajaRef.current) return;
    if (q.trim()) cajaRef.current.scrollTop = 0; else irHoy();
  }, [q, enAgenda, filtroSus, includeInspections]);

  // «Agendar aquí» (2026-12-23, pedido del usuario): «Pedir cita» con ese día ya puesto.
  function reglaDia(fecha) {
    return reglaDiaAudiencia(fecha, { gestor: anota, cupos: cupos, reservables: reservables, novedades: novedades, hoy: parsearFecha(hoyTxt),
      sustanciadores: sustanciadores.map(function (s) { return s.nombre; }) });
  }
  // Un día abierto en el Mes o buscado en la Lista (2026-12-28, pedido del usuario): agendar ahí o, si no se
  // puede, por qué y el primer día que sí. Un día pasado con audiencias se está consultando: no dice nada.
  function salidaDia(fecha, conCitas) {
    if (!onPedirCita || soloInsp) return null;
    const r = reglaDia(fecha), d = parsearFecha(r.primera), h = parsearFecha(hoyTxt);
    if (!r.puede && (!r.motivo || (conCitas && parsearFecha(fecha) < h))) return null;
    return (
      <span className="ph-dia-agendar">
        {!r.puede && <span>{r.motivo}</span>}
        {d && <button type="button" className="btn-neutro" aria-haspopup="dialog" onClick={function () { onPedirCita(null, r.primera); }}>
          {r.puede ? 'Agendar aquí' : 'Agendar el ' + fechaLargaAgenda(d).toLowerCase() + (d.getFullYear() !== h.getFullYear() ? ' de ' + d.getFullYear() : '')}</button>}
      </span>
    );
  }
  function agendarAqui(fecha) {
    if (!onPedirCita || soloInsp || !reglaDia(fecha).puede) return null;
    return <button type="button" className="la-enl la-agendar" aria-haspopup="dialog" aria-label={'Agendar una audiencia el ' + fechaLargaAgenda(parsearFecha(fecha))}
      onClick={function () { onPedirCita(null, fecha); }}>Agendar aquí</button>;
  }

  const pedidas = canManageSlots ? _auPedidasTodas(cupos, pendientes, hoyTxt) : [];

  const buscando = !!q.trim();
  const historyStatus = !soloInsp && procesosCitas.estado;
  const emptyHistory = historyStatus === 'cargando' ? 'Consultando audiencias anteriores…'
    : historyStatus === 'fallo' ? 'Faltan las audiencias de Procesos.' : '';
  // Pedir cita para un caso buscado (2026-12-10, decisión del usuario): lo
  // escrito se busca en toda la base como en «Nueva visita» (radicado,
  // reiterado, expediente, orden o dirección). «Pedir cita» avisa si ya tiene.
  // Solo cuando la búsqueda no encontró audiencias: con resultados, la lista
  // es la respuesta; la oferta vive en el vacío de la tabla.
  const casosPedir = useMemoPR(function () {
    return onPedirCita && !dateQuery && q.trim().length >= 3 && modo === 'tabla' && vista === 'agenda' && !rowsAgenda.length
      ? buscarCasos(filas, q.trim()).casos : [];
  }, [filas, q, modo, vista, rowsAgenda.length, onPedirCita, dateQuery]);
  // C1: «Hay cupos solo hasta el …», con la regla del riel de Audiencias
  // (quedanCupos): solo el admin y solo si quedan menos de 30 días hábiles.
  const cuposHasta = (function () {
    if (!canManageSlots || !datos.ultimaFechaConCupo) return '';
    const n = diasHabilesHasta(parsearFecha(datos.ultimaFechaConCupo));
    return n != null && n < 30 ? datos.ultimaFechaConCupo : '';
  })();

  // Toda cita abre su panel (decretar inspección, nueva audiencia, documentos):
  // también la anotada en la visita (2026-12-03). La inspección abre su ficha.
  function puedeAbrir(r) {
    if (r.proceso) return true;
    if (r.cupo) return clicableCita(r.cupo);
    if (r.tipo === 'cita') return overview || canManageSlots || puede('inspecciones', usuario);
    return !!(r.fila && window.abrirVisitaDetail);
  }
  function abrir(r, fila) {
    // Toda audiencia abre su ficha aquí mismo, también la que solo está en su expediente (2026-12-23).
    if (r.proceso) onAbrirCita(procCitaDeRenglon(r));
    else if (r.cupo) onAbrirCita(r.cupo);
    else if (r.tipo === 'cita') onAbrirCita(_prCitaDeVisita(r, fila || _prFilaDe(r, filas)));
    else if (r.fila && window.abrirVisitaDetail) window.abrirVisitaDetail(r.fila);
  }
  function obsGuardada(id, o) {
    setObsLocal(function (prev) { const n = Object.assign({}, prev); n[id] = o; return n; });
  }
  function moverSemana(k) {
    setLunes(function (l) { return new Date(l.getFullYear(), l.getMonth(), l.getDate() + 7 * k); });
  }
  function moverMes(k) {
    setDiaMes('');
    setMesRef(function (m) { const d = new Date(m.anio, m.mes + k, 1); return { anio: d.getFullYear(), mes: d.getMonth() }; });
  }
  function irADia(fechaTxt) {
    const d = parsearFecha(fechaTxt);
    if (!d) return;
    setLunes(lunesInspecciones(d));
    setModo('semana');
  }

  const rangoSemana = _auRangoSemana(dias.map(parsearFecha));
  const mesTxt = _AU_MESES[mesRef.mes] + ' de ' + mesRef.anio;
  const nav = function (txt, onAnt, onSig, etiqueta) {
    return (
      <div className="ph-nav">
        <button type="button" className="ph-nav-b" onClick={onAnt} aria-label={etiqueta + ' anterior'}><Icon.ChevronLeft size={16} /></button>
        <b>{txt}</b>
        <button type="button" className="ph-nav-b" onClick={onSig} aria-label={etiqueta + ' siguiente'}><Icon.ChevronRight size={16} /></button>
      </div>
    );
  };

  const conSemanaNav = modo === 'semana';
  // Lo que se está viendo, dicho en el botón del celular («Patricia», «Patricia +1»).
  const susElegido = sustanciadores.filter(function (s) { return s.norm === filtroSus; })[0] || null;
  const nFiltros = overview ? (filtroSus ? 1 : 0) + (includeInspections ? 1 : 0) : 0;
  const textoFiltroCorto = susElegido ? _prPrimerNombre(susElegido.nombre) + (includeInspections ? ' +1' : '') : 'Inspecciones';
  const textoFiltros = [susElegido ? nombrePropio(susElegido.nombre) : '', includeInspections ? 'inspecciones al lugar' : ''].filter(Boolean).join(' e ');
  const botonHoy = <button type="button" className="ds-btn" aria-label="Ir a hoy" onClick={function () {
    if (modo === 'mes') { const h = parsearFecha(hoyTxt); setMesRef({ anio: h.getFullYear(), mes: h.getMonth() }); setDiaMes(''); return; }
    sitioRef.current = null; if (buscando) searchAgenda(''); else irHoy();
  }}>Hoy</button>;

  // La franja del día en el Mes: los renglones de la Tabla (sin la fecha) y,
  // para el admin, los cupos libres y bloqueados en una línea.
  const franjaMes = (function () {
    if (modo !== 'mes' || !diaMes) return null;
    const dMes = mes.reduce(function (a, s) { return a.concat(s); }, []).filter(function (d) { return d.fecha === diaMes; })[0] || null;
    const citas = rowsDiaMes.filter(function (r) { return r.tipo === 'cita' || r.tipo === 'inspeccion'; });
    const cuposDe = function (tipo) { return rowsDiaMes.filter(function (r) { return r.tipo === tipo; }); };
    const lista = function (rs) {
      return rs.map(function (r) { return horaBonitaAudiencias(r.hora) + (r.sustanciador ? ' ' + _prPrimerNombre(r.sustanciador) : ''); }).join(' · ');
    };
    const nCitas = citas.filter(function (r) { return r.tipo === 'cita'; }).length;
    const nInsp = citas.length - nCitas;
    const resumen = [nCitas ? _prPlural(nCitas, 'cita', 'citas') : '', nInsp ? _prPlural(nInsp, 'inspección', 'inspecciones') : '']
      .filter(Boolean).join(' · ') || (dMes && dMes.festivo ? 'Festivo' : '');
    const vacio = dMes && dMes.festivo ? 'Festivo: no hay audiencias.'
      : soloInsp ? 'Este día no hay inspecciones al lugar.'
      : !anota && dMes && dMes.sinCupos && !nCitas && parsearFecha(diaMes) >= parsearFecha(hoyTxt) ? (dMes.delDespacho ? 'Día del despacho: aquí solo salen las citas anotadas en las visitas, y no hay ninguna.' : 'Sin cupos cargados ni citas este día.')
      : 'Este día no hay audiencias.';
    const libres = cuposDe('libre'), bloq = cuposDe('bloqueado'), apartar = cuposDe('apartar');
    return (
      <DiaFranjaPR fechaTxt={diaMes} hoyTxt={hoyTxt} resumen={resumen} onCerrar={function () { setDiaMes(''); }}
        acciones={<button type="button" className="ph-enlace-osc" onClick={function () { delMes.salir({ mes: mesRef, dia: diaMes }); irADia(diaMes); }}>Ver la semana</button>}>
        <ListaAudienciasLA separaBarrio onNavegar={onNavegar} rows={citas} filas={filas} onAbrir={abrir} puedeAbrir={puedeAbrir} sinDias
          hoyTxt={hoyTxt} indice={indice} puedeAnotar={anota}
          observaciones={observaciones} puedeObs={canComment} onObsGuardada={obsGuardada} vacio={emptyHistory || vacio} />
        {salidaDia(diaMes, citas.length > 0)}
        {(libres.length > 0 || bloq.length > 0 || apartar.length > 0) && (
          <p className="ph-dia-fr-cupos">
            {libres.length > 0 && <span><b className="libre">{_prPlural(libres.length, 'cupo libre', 'cupos libres')}:</b> {lista(libres)}</span>}
            {bloq.length > 0 && <span><b>{_prPlural(bloq.length, 'bloqueado', 'bloqueados')}:</b> {lista(bloq)}</span>}
            {apartar.length > 0 && <span><b className="apartar">Sin habilitar:</b> {lista(apartar)}</span>}
          </p>
        )}
      </DiaFranjaPR>
    );
  })();

  return (
    <div className={'ph-pantalla ph-audiencias ds' + (conCaja && rowsAgenda.length ? ' con-caja' : '')}>
      <header className="ds-cab">
        <h1>Audiencias</h1>
        {/* En el celular, cambiar de vista e ir a hoy van junto al título. */}
        <span className="ds-cel ds-cab-vista">
          <button type="button" className="ds-btn" aria-label={modo === 'mes' ? 'Ver la lista' : 'Ver el mes'} onClick={function () { if (modo === 'mes') setVista('agenda'); setModo(modo === 'mes' ? 'tabla' : 'mes'); }}>{modo === 'mes' ? 'Lista' : 'Mes'}</button>
          {(enAgenda || modo === 'mes') && botonHoy}
        </span>
        <label className="ds-buscar"><Icon.Search size={18} />
          <input type="search" value={q} onChange={e => searchAgenda(e.target.value)}
            placeholder={_prAngosto() ? 'Persona, caso o fecha' : 'Persona, caso, dirección o fecha'} aria-label="Buscar en las audiencias" title="Persona, radicado, expediente, dirección o fecha" /></label>
        {(enAgenda || (overview && modo !== 'tabla')) && <button type="button" className={'ds-btn suave ds-cel ds-filtros-b' + (nFiltros ? ' on' : '')} aria-haspopup="dialog"
          aria-label={'Filtros' + (nFiltros ? ': ' + textoFiltros : '')} onClick={function () { setVerFiltros(true); }}>
          {filtroSus && susElegido ? <PersonDot name={susElegido.nombre} /> : <Icon.Filter size={18} />}<span>{nFiltros ? textoFiltroCorto : 'Filtros'}</span></button>}
        {/* En el celular lo hace el «+». Con un día abierto en el Mes, entra con ese día. */}
        {onPedirCita && <button type="button" className="ds-btn suave ph-cab-agendar" aria-haspopup="dialog"
          onClick={function () { onPedirCita(null, modo === 'mes' && diaMes && reglaDia(diaMes).puede ? diaMes : ''); }}>{palabraCita('Pedir cita', usuario)}</button>}
        <MenuMasLA icono opciones={[
          cuposEl ? { texto: canManageSlots ? 'Administrar cupos' : 'Ver cupos', on: function () { setModo('tabla'); setVista('cupos'); } } : null,
          canManageSlots ? { texto: 'Citas pedidas hoy' + (pedidas.length ? ' · ' + pedidas.length : ''), on: function () { setModo('tabla'); setVista('pedidas'); } } : null,
          onNovedades ? { texto: 'Marcar días sin audiencias', on: onNovedades } : null
        ].filter(Boolean)} />
      </header>
      {cuposHasta && <p className="ph-frase">{'Hay cupos solo hasta el ' + cuposHasta + ': hay que agregar más.'}</p>}
      <AvisoCopiaAU motivo={sinConexion} onReintentar={onReintentar} />
      {historyStatus === 'cargando' && (enAgenda || modo !== 'tabla') && <p className="au-copia" role="status">Consultando audiencias anteriores, expedientes y resultados…</p>}
      {historyStatus === 'fallo' && <p className="au-copia" role="alert">No se pudieron actualizar las audiencias anteriores, expedientes y resultados.
        <button type="button" className="btn-neutro btn-chico" onClick={procesosCitas.reintentar}>Reintentar</button></p>}

      <div className={'ds-barra' + (enAgenda ? ' ds-pc' : '')}>
        <span className="ds-pc"><SegPR etiqueta="Forma de ver" valor={modo} onCambio={setModo} opciones={[{ k: 'tabla', texto: 'Lista' }, { k: 'mes', texto: 'Mes' }]} /></span>
        {modo === 'tabla' && vista !== 'agenda' && (
          <button type="button" className="ds-btn suave" onClick={function () { setVista('agenda'); }}>Volver a la lista</button>
        )}
        {conSemanaNav && nav(rangoSemana, function () { moverSemana(-1); }, function () { moverSemana(1); }, 'Semana')}
        {modo === 'mes' && nav(mesTxt, function () { moverMes(-1); }, function () { moverMes(1); }, 'Mes')}
        {(enAgenda || modo === 'mes') && <span className="ds-pc">{botonHoy}</span>}
        {enAgenda && <input type="date" className="ds-fecha ds-pc" aria-label="Ir a una fecha" title="Ir a una fecha" value={dateValue}
          onChange={e => searchAgenda(_auIsoADdmmaaaa(e.target.value))} />}
        <span className="sp"></span>
        {overview && (modo !== 'tabla' || vista === 'agenda') && (
          <div className="ph-quienes ds-pc">
            <PersonFilter label="Sustanciador" value={filtroSus} onChange={setFiltroSus}
              options={[{ key: '', text: 'Todas' }, ...sustanciadores.map(x => ({ key: x.norm, name: x.nombre }))]} />
            <button type="button" className="inspection-toggle" aria-pressed={includeInspections}
              onClick={() => setIncludeInspections(!includeInspections)}>Inspecciones al lugar</button>
          </div>
        )}
      </div>
      {verFiltros && (
        <HojaAU titulo="Filtros" clase="ds ds-filtros" onCerrar={function () { setVerFiltros(false); }}>
          {overview && <fieldset><legend>Sustanciador</legend>
            {[{ norm: '', nombre: '' }].concat(sustanciadores).map(function (s) {
              return <label key={s.norm} className="ds-op"><input type="radio" name="au-filtro-sus" checked={filtroSus === s.norm} onChange={function () { setFiltroSus(s.norm); }} />
                {s.norm ? <><PersonDot name={s.nombre} />{nombrePropio(s.nombre)}</> : 'Todos'}</label>;
            })}</fieldset>}
          {overview && <fieldset><legend>Inspecciones al lugar</legend>
            <label className="ds-op"><input type="checkbox" checked={includeInspections} onChange={function () { setIncludeInspections(!includeInspections); }} />
              {filtroSus ? 'Incluir las inspecciones' : 'Ver solo inspecciones'}</label></fieldset>}
          {/* La fecha se aplica al elegirla: cerrar no pierde nada. */}
          {enAgenda && <fieldset data-sin-aviso><legend>Ir a una fecha</legend>
            <input type="date" className="ds-fecha" aria-label="Ir a una fecha" value={dateValue}
              onChange={e => searchAgenda(_auIsoADdmmaaaa(e.target.value))} /></fieldset>}
          <div className="ds-pie">
            <button type="button" className="ds-btn suave" disabled={!nFiltros && !dateValue} onClick={function () { setFiltroSus(''); setIncludeInspections(false); if (dateValue) searchAgenda(''); }}>Quitar filtros</button>
            <button type="button" className="btn-principal" onClick={function () { setVerFiltros(false); }}>Listo</button>
          </div>
        </HojaAU>
      )}

      {/* La búsqueda no encontró audiencias pero hay casos con ese texto
          (2026-12-10, decisión del usuario): el vacío de la tabla es el
          único sitio que ofrece pedirles la cita. */}
      {casosPedir.length > 0 && enAgenda && (
        <div className="ph-vacio ph-vacio-pedir">
          <p>Ninguna audiencia con «{q.trim()}».</p>
          <div className="ph-pedir-caso" role="region" aria-label="Programar audiencia para un caso">
            <span className="ph-gris">Programar audiencia para:</span>
            {/* Un radicado con varias direcciones ofrece una por cada una. */}
            {casosPedir.slice(0, 3).reduce(function (l, c) {
              const lug = procLugares(c.visitas);
              return l.concat(lug.length ? lug.map(function (x) {
                return { c: c, v: procVisitasDelLugar(c.visitas, x.direccion).filter(function (f) { return claveDireccionCatastro(f['DIRECCION INFRACCION'] || f['DIRECCION']); }).pop() };
              }) : [{ c: c, v: c.ultima }]);
            }, []).map(function (o) {
              const c = o.c, caso = casoDeVisitaAudiencias(o.v);
              return (
                <button type="button" key={c.clave + caso.direccion} className="btn-neutro btn-chico" aria-haspopup="dialog"
                  title={'Programar audiencia para ' + c.radicado + (caso.direccion ? ' · ' + caso.direccion : '')}
                  onClick={function () { onPedirCita(caso); }}>
                  {c.radicado}{caso.direccion ? <small> · {caso.direccion}</small> : null}</button>
              );
            })}
            {casosPedir.length > 3 && <span className="ph-gris">y {casosPedir.length - 3} más: escribe el radicado completo</span>}
          </div>
        </div>
      )}
      {enAgenda && !casosPedir.length && (
        <ListaAudienciasLA separaBarrio onNavegar={onNavegar} rows={rowsAgenda} filas={filas} onAbrir={abrir} puedeAbrir={puedeAbrir}
          query={q.trim()} filterKey={filtroSus + ':' + includeInspections}
          observaciones={observaciones} puedeObs={canComment} onObsGuardada={obsGuardada}
          hoyTxt={hoyTxt} cajaRef={cajaRef} paginaRef={paginaRef} onAgendar={agendarAqui} indice={indice} puedeAnotar={anota}
          onToco={function () { tocoRef.current = true; }}
          vacio={<>{emptyHistory || (dateQuery ? 'No hay audiencias ' + (dateQuery.dia ? 'el ' : 'en ') + q.trim() + '.'
            : buscando ? 'Nada coincide con «' + q.trim() + '».' : (soySus && mias ? 'No tienes audiencias.' : 'No hay audiencias.'))}
            {dateValue && salidaDia(_auIsoADdmmaaaa(dateValue))}</>} />
      )}
      {modo === 'tabla' && vista === 'pedidas' && canManageSlots && (
        pedidas.length
          ? <div className="ph-hoja ph-lista"><AuPedidasRenglones items={pedidas} usuario={usuario} yo={yo} clicableCita={clicableCita} onAbrirCita={onAbrirCita} /></div>
          : <p className="ph-vacio">Hoy no se han pedido citas.</p>
      )}
      {modo === 'tabla' && vista === 'cupos' && cuposEl && <div className="ph-cupos">{cuposEl}</div>}
      {modo === 'semana' && <SemanaHojaAU semana={semana} onAgendar={agendarAqui} hoyTxt={hoyTxt} onAbrir={abrir} puedeAbrir={puedeAbrir} filas={filas} soloInsp={soloInsp} filtered={!!sus} />}
      {modo === 'mes' && <MesHojaAU onOpen={abrir} canOpen={puedeAbrir} mes={mes} filas={filas} hoyTxt={hoyTxt} soloInsp={soloInsp} diaSel={diaMes}
        onDia={function (f) { setDiaMes(diaMes === f ? '' : f); }} franja={franjaMes} />}
    </div>
  );
}


// En una línea (tarjetas, lista, panel): «Exp. 2201 · 20251096000 · rad. 22/01/2025».
function _prCasoLinea(f, extra, sinFecha) {
  const c = casoHoja(f, extra);
  return [c.etiqueta, c.fecha && !sinFecha ? 'rad. ' + c.fecha : ''].filter(Boolean).join(' · ');
}

// Vistas de una hoja como un solo control segmentado (el mismo de «Tabla ·
// Semana · Mes»): menos peso que una pastilla por vista, y el número va aparte
// y en gris. `opciones` = [{ k, texto, n?, titulo? }].
function SegPR({ etiqueta, opciones, valor, onCambio }) {
  return (
    <div className="ag-seg ph-seg" role="group" aria-label={etiqueta}>
      {opciones.map(function (o) {
        return (
          <button type="button" key={o.k} aria-pressed={valor === o.k ? 'true' : 'false'} title={o.titulo || undefined}
            onClick={function () { onCambio(o.k); }}>
            {o.texto}{o.n != null && <span className="ph-seg-n">{o.n}</span>}
          </button>
        );
      })}
    </div>
  );
}

function _prNavPR(txt, onAnt, onSig, etiqueta) {
  return (
    <div className="ph-nav">
      <button type="button" className="ph-nav-b" onClick={onAnt} aria-label={etiqueta + ' anterior'}><Icon.ChevronLeft size={16} /></button>
      <b>{txt}</b>
      <button type="button" className="ph-nav-b" onClick={onSig} aria-label={etiqueta + ' siguiente'}><Icon.ChevronRight size={16} /></button>
    </div>
  );
}

const _PR_ANILLO = { asignada: 'asignado', nueva: 'asignado', iniciada: 'iniciado', completada: 'completado' };
const _PR_ESTADO_TXT = { asignada: 'Asignada', nueva: 'Asignada', iniciada: 'Iniciada', completada: 'Completada' };

function _prEstadoVisita(estado, tipo) {
  const txt = tipo === 'inspeccion' && estado === 'asignada' ? 'Programada' : (_PR_ESTADO_TXT[estado] || 'Por agendar');
  return <CaseStatus status={_PR_ANILLO[estado] || 'pendiente'} label={txt} />;
}

// Pantalla táctil sin mouse: no se arrastra (el menú «Mover a…» hace lo mismo).
function _prTactil() {
  try { return window.matchMedia('(hover: none) and (pointer: coarse)').matches; } catch (e) { return false; }
}

function _prAbrirFicha(f) { if (f && window.abrirVisitaDetail) window.abrirVisitaDetail(f); }

// Panel flotante anclado a un elemento (mover / agendar desde la Semana).
// Se abre debajo del ancla o encima si no cabe; Esc o clic fuera lo cierran y
// el foco vuelve al ancla.
function PopoverPR({ rect, etiqueta, onCerrar, children }) {
  const ref = useRefPR(null);
  useCapa(true, function () { onCerrar(true); });
  useEffectPR(function () {
    const el = ref.current;
    if (!el) return undefined;
    // Se vuelve a colocar si cambia de alto (el menú «Casos de» crece al
    // elegir «otras comunas»): debajo del ancla o encima si no cabe.
    const colocar = function () {
      // En el celular es una hoja desde abajo (.ph-mov, styles.css).
      if (window.innerWidth < 600) { el.style.top = ''; el.style.left = ''; return; }
      const alto = el.offsetHeight, ancho = el.offsetWidth;
      const abajo = rect.bottom + alto + 8 <= window.innerHeight;
      el.style.top = Math.max(8, abajo ? rect.bottom + 4 : Math.max(8, rect.top - alto - 4)) + 'px';
      el.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - ancho - 12)) + 'px';
    };
    colocar();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(colocar) : null;
    if (ro) ro.observe(el);
    const b = el.querySelector('button[aria-pressed="true"], button:not(:disabled)');
    if (b) b.focus();
    function fuera(e) { if (!el.contains(e.target)) onCerrar(false); }
    document.addEventListener('mousedown', fuera);
    return function () { if (ro) ro.disconnect(); document.removeEventListener('mousedown', fuera); };
  }, []);
  return ReactDOM.createPortal(
    <React.Fragment>
      <div className="ph-mov-velo" aria-hidden="true"></div>
      <div className="ph-mov" role="dialog" aria-label={etiqueta} ref={ref}>{children}
        <button type="button" className="ph-mov-x" aria-label="Cerrar" onClick={function () { onCerrar(true); }}><Icon.Close size={20} /></button>
      </div>
    </React.Fragment>, document.body);
}

// Menú de la celda: flota sobre la página (no se recorta dentro del scroll de
// la tabla) y se voltea hacia arriba cerca del borde. Esc cierra y devuelve el
// foco a la celda; ↑ ↓ recorren las opciones.
function MenuCeldaPR({ menu, opciones, onElegir, onCerrar }) {
  const ref = useRefPR(null);
  useEffectPR(function () {
    const el = ref.current;
    if (!el) return undefined;
    const rc = menu.rect, alto = Math.min(el.scrollHeight, 340), ancho = el.offsetWidth;
    el.style.top = (rc.bottom + alto + 8 > window.innerHeight ? Math.max(8, rc.top - alto - 4) : rc.bottom + 4) + 'px';
    el.style.left = Math.max(8, Math.min(rc.left, window.innerWidth - ancho - 12)) + 'px';
    const b = el.querySelector('button:not(:disabled)');
    (b || el).focus();
    function fuera(e) { if (!el.contains(e.target)) onCerrar(false); }
    document.addEventListener('mousedown', fuera);
    return function () { document.removeEventListener('mousedown', fuera); };
  }, []);
  function tecla(e) {
    const bs = Array.prototype.slice.call(ref.current.querySelectorAll('button:not(:disabled)'));
    if (!bs.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) return;
    const i = bs.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); (bs[i + 1] || bs[0]).focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); (bs[i - 1] || bs[bs.length - 1]).focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); onCerrar(true); }
    else if (e.key === 'Tab') { onCerrar(false); }
  }
  return ReactDOM.createPortal(
    <div className="ph-menu" role="listbox" tabIndex={-1} aria-label={menu.etiqueta} ref={ref} onKeyDown={tecla}>
      {opciones.map(function (o, i) {
        if (o.rotulo) return <div key={i} className="ph-menu-rot">{o.rotulo}</div>;
        return (
          <button type="button" key={i} role="option" disabled={!!o.disabled} className={o.accion ? 'accion' : ''}
            onClick={function () { onElegir(o); }}>
            <span>{o.texto}</span>{o.nota && <small>{o.nota}</small>}
          </button>
        );
      })}
    </div>, document.body);
}

// 'Comunas 7, 8 y 9' · 'Rural'.
function _avZona(zona) { return textoZonaDia(zona, false).replace(/ · /g, ', ').replace(/, (\d+)$/, ' y $1'); }
// 'Rad. 2026…' cuando la referencia es el número pelado (el expediente ya dice «Exp.»).
function _avRef(t) { return /^\d/.test(t || '') ? 'Rad. ' + t : t; }
// Casos de «Por agendar» que se ven de entrada.
const AV_MAX = 12;

// ── Agenda de visitas ──────────────────────────────────────────
// Rehecha el 2026-12-22 (docs/PROPUESTA_2026-12-22_agenda-visitas.md).
function HojaVisitas({ usuario }) {
  const overview = veTodasLasVisitas(usuario);
  const canAssign = puede('asignar', usuario);
  const canInspect = puede('inspecciones', usuario);
  const canCancel = puede('cancelarInspeccion', usuario);
  const canSetRules = puede('reglasAgenda', usuario);
  const [datos, setDatos] = useStatePR(null);
  const [activos, setActivos] = useStatePR([]);
  const [cfg, setCfg] = useStatePR(null);
  const [cargando, setCargando] = useStatePR(true);
  const [error, setError] = useStatePR('');
  const [modo, setModoSt] = useStatePR(function () { return _prLeerModo('visitas'); });
  // La Lista (modo «tabla») es una sola tabla de lo programado, en una caja con
  // su propio desplazamiento (como la hoja Audiencias): al entrar queda con el
  // ancla arriba —hoy, o el día que pidió otra pantalla— y de ahí en adelante
  // la caja es de quien la mueve (`tocoRef`).
  const cajaRef = useRefPR(null);
  const tocoRef = useSitioRef('av_toco', false);
  // Fecha ancla de la caja ('' = hoy) y contador para recolocarla aunque la
  // fecha no cambie (el botón «Hoy» con la caja ya anclada en hoy).
  const [anclaFecha, setAnclaFecha] = useSitio('av_ancla', '');
  const [anclaN, setAnclaN] = useStatePR(0);
  // Tramos: los renglones anteriores al ancla entran de a 200 (todo lo del
  // ancla en adelante se ve de entrada); `altoAntesRef` conserva la vista al
  // agregar un tramo.
  const [nAntes, setNAntes] = useSitio('av_antes', 200);
  const altoAntesRef = useRefPR(null);
  // «Casos de» en «Por agendar» (2026-12-09): 'dia' | 'mas' (+ extra) | 'todas' | 'vencidas'.
  // No se guarda entre sesiones.
  const [casosDe, setCasosDe] = useSitio('av_casos', { modo: 'dia', extra: [] });
  // Filtros de estado e inspector (Lista, Semana y Mes); se recuerdan en la sesión.
  const [filtroAg, setFiltroAgRaw] = useStatePR(function () {
    try { const v = JSON.parse(sessionStorage.getItem('cu_prog_filtro_visitas_v1') || '{}'); return { estado: v.estado || '', inspector: overview ? v.inspector || '' : '' }; }
    catch (e) { return { estado: '', inspector: '' }; }
  });
  const setFiltroAg = function (cambio) {
    setFiltroAgRaw(function (f0) {
      const n = Object.assign({}, f0, cambio);
      try { sessionStorage.setItem('cu_prog_filtro_visitas_v1', JSON.stringify(n)); } catch (e) { /* sin sessionStorage */ }
      return n;
    });
  };
  const [menuCasos, setMenuCasos] = useStatePR(null);
  // Lista: «Agendar» abre bajo ese día su «Por agendar»; uno a la vez.
  // `verTodosDia`: más allá de los primeros AV_MAX.
  const [diaAbierto, setDiaAbierto] = useSitio('av_abierto', '');
  const [verTodosDia, setVerTodosDia] = useStatePR(false);
  // En el celular la Semana es una tira de días y lo del día tocado (`diaVer`).
  const [angosto, setAngosto] = useStatePR(_prAngosto);
  const [verFiltros, setVerFiltros] = useStatePR(false);   // el panel de filtros del celular
  const [diaVer, setDiaVer] = useSitio('av_ver', '');
  // «Programar inspección al lugar» de «Más opciones»: el buscador pide el caso.
  const [buscaInsp, setBuscaInsp] = useStatePR(false);
  const buscarRef = useRefPR(null), masRef = useRefPR(null);
  const [q, setQ] = useSitio('av_q', '');
  // El día a planear: de entrada el siguiente hábil, pero se elige (‹ ›,
  // por días hábiles, desde hoy). «Proponer», «Por agendar» (la zona de ese
  // día) y los cupos lo siguen (decisión del usuario 2026-12-02).
  const diaManana = useMemoPR(function () { return diaPlanHoja(new Date()); }, []);
  const [diaPlan, setDiaPlan] = useSitio('av_plan', diaManana);
  const [lunes, setLunes] = useSitio('av_lunes', function () { return lunesInspecciones(diaPlanHoja(new Date())); });
  const [mesRef, setMesRef] = useSitio('av_mes', function () { const h = new Date(); return { anio: h.getFullYear(), mes: h.getMonth() }; });
  // El día abierto en el Mes ('' = ninguno).
  const [diaMesV, setDiaMesV] = useSitio('av_diaMes', '');
  const delMes = useVueltaMesPR('av_', modo, setModo, setMesRef, setDiaMesV);
  // Edición en la celda (paso 3): lo que se está cambiando por fila (ov: fecha,
  // inspector, hora y estado 'medias' | 'guardando' | 'ok' | 'error' | 'prop'),
  // el menú de horas abierto y el aviso de abajo.
  const [ov, setOv] = useStatePR({});
  const [menu, setMenu] = useStatePR(null);
  const [aviso, setAviso] = useStatePR(null);
  // Panel «Mover» / «Agendar» de la Semana: la tarjeta y lo elegido en él.
  const [panelMov, setPanelMov] = useStatePR(null);
  // Panel «Bloquear día» (admin) y el de un bloqueo ya puesto (ver / quitar).
  const [panelBloq, setPanelBloq] = useStatePR(null);
  const bloqRetenido = useRetenerCapa(!!(panelBloq && panelBloq.enviando));
  // ⚙ Reglas (admin), «Registrar radicado» y «Programar inspección» desde el buscador.
  const [reglas, setReglas] = useStatePR(false);
  const [registrando, setRegistrando] = useStatePR(false);
  const [idxBarrios, setIdxBarrios] = useStatePR(null);
  const [programarDe, setProgramarDe] = useStatePR(null);
  // Ctrl+Z: lo último que se guardó y se puede deshacer, aunque el aviso ya se haya ido.
  const pilaDeshacerRef = useRefPR([]);
  // Lo «a medias» se guarda en este equipo (por usuario) y vuelve al abrir.
  const restauradoRef = useRefPR(false);
  const claveMedias = 'cu_prog_medias_v1_' + normNombreAudiencias(usuario.usuario);
  // Arrastre en la Semana (solo mouse): la tarjeta que se lleva y la celda sobre la que va.
  const arrastreRef = useRefPR(null);
  const [dropCelda, setDropCelda] = useStatePR('');
  // Una cola por fila: cada escritura espera a la anterior de esa misma fila
  // (un Deshacer no puede adelantarse al guardado que deshace).
  const colaRef = useRefPR({});
  // La inspección que pidió la ficha o la gestión («Ver / Cambiar en
  // Programación»): se busca su tarjeta en la Semana cuando esté pintada.
  const marcaInspRef = useRefPR(null);
  const [marcaN, setMarcaN] = useStatePR(0);

  function setModo(m) {
    setModoSt(m);
    // Cada vista abre arriba.
    const c = document.getElementById('content-desktop');
    if (c) c.scrollTop = 0;
    try { sessionStorage.setItem(_prClaveModo('visitas'), m); } catch (e) { /* sin sessionStorage */ }
  }

  async function cargar(forzar) {
    try {
      const [bd, lista, c] = await Promise.all([
        leerVisitas(forzar === true ? { forzar: true } : undefined),
        listarInspectoresActivos(),
        // Sin reglas (o sin permiso para leerlas) se usan las de fábrica, como la Agenda.
        overview || canSetRules || canAssign || canInspect || canCancel ? leerConfigAgenda({ onActualizado: setCfg }).catch(function () { return null; }) : null
      ]);
      // Cada visita con el expediente del caso si ella no lo tiene (decisión del usuario 2026-12-02).
      const nuevos = conExpedienteDelCaso(((bd && bd.datos) || []).concat((bd && bd.noCompetencia) || []));
      setDatos(nuevos);
      // Lo guardado sale de la marca local cuando los datos ya lo traen. Un
      // refresco con la copia de antes del cambio no la quita (la fila
      // «volvía» a verse sin asignar unos segundos); tope de 90 s por si acaso.
      const porFila = {};
      nuevos.forEach(function (f) { if (f && f._idx != null) porFila[f._idx] = f; });
      setOv(function (o) {
        const n = {};
        Object.keys(o).forEach(function (k) {
          const x = o[k];
          if (x.estado === 'ok' && (filaRefleja(porFila[x.createdId || k], x) || Date.now() - (x.en || 0) > 90000)) return;
          n[k] = x;
        });
        // Lo «a medias» que quedó en este equipo vuelve si la fila sigue siendo
        // la misma (mismo radicado) y todavía se puede editar.
        if (!restauradoRef.current) {
          restauradoRef.current = true;
          let guardado = {};
          try { guardado = JSON.parse(localStorage.getItem(claveMedias) || '{}') || {}; } catch (e) { guardado = {}; }
          Object.keys(guardado).forEach(function (k) {
            const g = guardado[k], f = porFila[k];
            if (n[k] || !f || String(f['RADICADO'] || '') !== g.rad || bloqueoEdicionHoja(f, usuario)) return;
            n[k] = { fecha: g.fecha || '', inspector: g.inspector || '', hora: g.hora || '', falta: g.falta, estado: 'medias' };
          });
        }
        return n;
      });
      setActivos(lista || []);
      setCfg(c);
      setError('');
    } catch (e) { setError(e.message || 'No se pudieron cargar las visitas.'); }
    setCargando(false);
  }
  useEffectPR(function () {
    cargar();
    const off = typeof suscribirVisitas === 'function' ? suscribirVisitas(function () { cargar(); }) : null;
    return function () { if (off) off(); };
  }, []);
  // Lo «a medias» se guarda en el equipo cada vez que cambia.
  useEffectPR(function () {
    if (!restauradoRef.current || !datos) return;
    const guardar = {};
    Object.keys(ov).forEach(function (k) {
      const o = ov[k];
      const f = (datos || []).find(function (x) { return x && String(x._idx) === String(k); });
      if (o.estado === 'medias' && f) guardar[k] = { fecha: o.fecha, inspector: o.inspector, hora: o.hora, falta: o.falta, rad: String(f['RADICADO'] || '') };
    });
    try {
      if (Object.keys(guardar).length) localStorage.setItem(claveMedias, JSON.stringify(guardar));
      else localStorage.removeItem(claveMedias);
    } catch (e) { /* sin localStorage */ }
  }, [ov, datos]);
  // Cada «Deshacer» que aparece queda en la pila de Ctrl+Z.
  useEffectPR(function () {
    if (aviso && aviso.deshacer && pilaDeshacerRef.current.indexOf(aviso.deshacer) === -1) {
      pilaDeshacerRef.current.push(aviso.deshacer);
      if (pilaDeshacerRef.current.length > 20) pilaDeshacerRef.current.shift();
    }
  }, [aviso]);
  useEffectPR(function () {
    function tecla(e) {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || String(e.key).toLowerCase() !== 'z') return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (document.querySelector('[role=dialog][aria-modal=true]')) return;
      e.preventDefault();
      const fn = pilaDeshacerRef.current.pop();
      if (fn) { setAviso(null); fn(); } else setAviso({ texto: 'No hay nada que deshacer.' });
    }
    document.addEventListener('keydown', tecla);
    return function () { document.removeEventListener('keydown', tecla); };
  }, []);
  // El aviso de abajo se va solo (salvo el de un lote, que espera a que se cierre).
  useEffectPR(function () {
    if (!aviso || aviso.fijo) return undefined;
    // Con «Deshacer» se queda más (y luego se puede quitar desde la celda Fecha).
    const t = setTimeout(function () { setAviso(null); }, aviso.deshacer ? 15000 : 8000);
    return function () { clearTimeout(t); };
  }, [aviso]);
  // Entradas desde otras pantallas (_prTomarMarcas): Inicio elige el día a
  // consultar, incluso si ya pasó o es festivo. La ficha y la gestión de una
  // inspección abren su semana y luego su panel; Administración, ⚙ Reglas.
  useEffectPR(function () {
    function tomar() {
      const m = _prTomarMarcas();
      const h = new Date();
      const hoy0 = new Date(h.getFullYear(), h.getMonth(), h.getDate());
      if (m.dia) {
        const d = parsearFecha(m.dia);
        if (d) {
          if (d >= hoy0 && esDiaHabil(d)) setDiaPlan(d);
          // Mostrar el día entero sin borrar los filtros guardados para la próxima entrada.
          setQ(''); setFiltroAgRaw({ estado: '', inspector: '' });
          setModo('tabla'); anclarLista(m.dia);
        }
      }
      if (m.inspeccion) {
        const d = parsearFecha(m.inspeccion.fecha || '');
        if (d && m.inspeccion.fila != null) {
          setQ(''); setFiltroAgRaw({ estado: '', inspector: '' });
          setLunes(lunesInspecciones(d)); setModo('semana'); setDiaVer(formatearFecha(d));
          marcaInspRef.current = { fila: m.inspeccion.fila, en: Date.now() };
          setMarcaN(function (n) { return n + 1; });
        } else if (m.inspeccion.radicado) {
          // Decretada sin día: no está en ninguna vista; el buscador la trae
          // y el bloque de resultados la muestra con «Agendar».
          setModo('tabla'); setQ(String(m.inspeccion.radicado));
        }
      }
      if (m.reglas && canSetRules) setReglas(true);
    }
    tomar();
    window.addEventListener('cu-prog-marca', tomar);
    return function () { window.removeEventListener('cu-prog-marca', tomar); };
  }, []);
  // La tarjeta de la inspección pedida: se abre su panel «Mover» si quien mira
  // la puede mover; si no, se resalta un momento. Si aún no está (los datos
  // llegan después), se vuelve a buscar con cada carga, hasta 20 s.
  useEffectPR(function () {
    const m = marcaInspRef.current;
    if (!m || !datos || modo !== 'semana') return undefined;
    const t = setTimeout(function () {
      const el = document.querySelector('.av-v[data-fila="' + m.fila + '"]');
      if (!el) { if (Date.now() - m.en > 20000) marcaInspRef.current = null; return; }
      marcaInspRef.current = null;
      try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) { /* navegador viejo */ }
      const mover = el.querySelector('.av-mover');
      if (mover) { mover.click(); return; }
      el.classList.add('marca');
      el.querySelector('.av-tit').focus();
      setTimeout(function () { el.classList.remove('marca'); }, 2500);
    }, 120);
    return function () { clearTimeout(t); };
  }, [datos, modo, lunes, marcaN]);

  // Desde los permisos por persona (2026-12-16) lo deciden las casillas de
  // Equipo: «Recibe visitas» (visitadores) y «Hace inspecciones al lugar»
  // (inspecciones). La Agenda muestra a los dos. Si nadie tiene todavía la
  // casilla, la lista fija de siempre y las palabras clave de las reglas.
  const inspLugar = useMemoPR(function () { return inspectoresInspeccion(activos).map(function (i) { return i.nombre; }); }, [activos]);
  const inspectores = useMemoPR(function () {
    const nombres = inspectoresAsignables(activos).map(function (i) { return i.nombre; });
    inspLugar.forEach(function (n) { if (nombres.indexOf(n) < 0) nombres.push(n); });
    return nombres;
  }, [activos, inspLugar]);
  const visitadores = useMemoPR(function () {
    if (hayMarcaRecibeVisitas(activos)) return inspectoresAsignables(activos).map(function (i) { return i.nombre; });
    const kw = (cfg && cfg.inspectoresAgenda) || AGENDA_CONFIG_FABRICA.inspectoresAgenda;
    return kw && kw.length ? inspectores.filter(function (n) { return esInspectorAgenda(n, kw); }) : inspectores;
  }, [activos, inspectores, cfg]);
  const meta = (cfg && cfg.visitasPorInspector) || AGENDA_CONFIG_FABRICA.visitasPorInspector;
  // El filtro de inspector rige también los cupos, la propuesta y los botones.
  const quienes = useMemoPR(function () {
    return filtroAg.inspector ? visitadores.filter(function (n) { return n.toUpperCase() === filtroAg.inspector.toUpperCase(); }) : visitadores;
  }, [visitadores, filtroAg.inspector]);
  // Días bloqueados (2026-12-09): llegan con las reglas de la Agenda.
  const bloqueos = (cfg && cfg.bloqueos) || [];
  const d0 = datos || [];
  // Los cálculos de choques y los planes necesitan la base completa.
  // En pantalla, sin verTodo, solo aparecen las propias y las que puede gestionar.
  const visibleRows = useMemoPR(() => overview ? d0 : d0.filter(f =>
    _esVisitaDe(f, usuario.usuario) || !bloqueoEdicionHoja(f, usuario) ||
    (canCancel && planCancelarInspeccionHoja(f))), [datos, usuario]);
  const candidatas = useMemoPR(function () { return candidatasAgenda(visibleRows, new Date()); }, [visibleRows]);
  // La Semana y lo programado muestran lo que se está guardando en su nuevo
  // lugar (una tarjeta arrastrada no espera al refresco); «Por agendar» va
  // con los datos guardados (la fila tocada se queda a la vista).
  const datosVista = useMemoPR(function () { return aplicarCambiosHoja(visibleRows, ov); }, [visibleRows, ov]);
  // Los filtros de la tabla no liberan cupos. Indexar por día evita recorrer
  // toda la BD por cada botón de la lista.
  const capacityRows = useMemoPR(() => aplicarCambiosHoja(d0, ov, true), [datos, ov]);
  const rowsByDay = useMemoPR(() => {
    const days = {};
    capacityRows.forEach(row => {
      const day = formatearFecha(fechaAgendaVisita(row));
      if (day) (days[day] || (days[day] = [])).push(row);
    });
    return days;
  }, [capacityRows]);
  const semana = useMemoPR(function () { return semanaEquipo(datosVista, lunes, inspectores); }, [datosVista, lunes, inspectores]);
  const capacityWeek = useMemoPR(() => {
    if (overview && capacityRows.length === datosVista.length) return semana;
    return semanaEquipo(capacityRows, lunes, inspectores);
  }, [overview, capacityRows, datosVista, semana, lunes, inspectores]);
  const semanaPlan = useMemoPR(function () {
    return semanaEquipo(capacityRows, diaPlan, inspectores);
  }, [capacityRows, diaPlan, inspectores]);
  const kPlan = (function () { const d = diaPlan.getDay(); return d >= 1 && d <= 5 ? d - 1 : 0; })();
  // Las comunas del día que se planea (la zona del día; rural = ['RURAL']).
  const comunasDiaPlan = comunasDeZonaDia(zonaDelDia(diaPlan));
  // Quien solo programa inspecciones ve las decretadas, de cualquier zona.
  const verPend = canAssign || canInspect;
  // 'dia' sigue con soloZona (las inspecciones de la zona primero, como la
  // Agenda); 'mas' filtra todas las zonas por las comunas elegidas.
  const rowsPend = useMemoPR(function () {
    if (!canAssign) return filasPorAgendarHoja(visibleRows, candidatas, { soloZona: false }).filter(function (x) { return x.grupo === 'insp'; });
    if (casosDe.modo === 'dia') return filasPorAgendarHoja(visibleRows, candidatas, { fecha: diaPlan, soloZona: true });
    const rs = filasPorAgendarHoja(visibleRows, candidatas, { soloZona: false });
    if (casosDe.modo === 'vencidas') return rs.filter(function (x) { return x.grupo === 'vencida'; });
    return casosDe.modo === 'mas' ? filtrarPorAgendarComunas(rs, 'mas', comunasDeZonaDia(zonaDelDia(diaPlan)), casosDe.extra) : rs;
  }, [datos, candidatas, diaPlan, casosDe, canAssign]);
  // La propuesta es de un día, una persona y unas comunas: al cambiar algo, se quita.
  useEffectPR(function () { quitarPropuesta(); setVerTodosDia(false); }, [diaPlan, casosDe, filtroAg.inspector, modo, diaAbierto]);
  // En la Semana, el día que se agenda es uno de los que se ven (de hoy en adelante).
  useEffectPR(function () {
    if (modo !== 'semana') return;
    const h = new Date(), hoy0 = new Date(h.getFullYear(), h.getMonth(), h.getDate());
    const dias = [0, 1, 2, 3, 4].map(function (k) { return new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + k); })
      .filter(function (d) { return d >= hoy0 && esDiaHabil(d); });
    if (dias.length && !dias.some(function (d) { return d.getTime() === diaPlan.getTime(); })) setDiaPlan(dias[0]);
  }, [modo, lunes]);
  useEffectPR(function () {
    const f = function () { setAngosto(_prAngosto()); if (!_prAngosto()) setVerFiltros(false); };
    window.addEventListener('resize', f);
    return function () { window.removeEventListener('resize', f); };
  }, []);
  // Vencidas de todas las zonas y, de ellas, las de la zona del día.
  const nVencidas = useMemoPR(function () {
    const venc = function (r) { return r.grupo === 'vencida'; };
    if (!overview) return { todas: 0, zona: 0 };
    return { todas: filasPorAgendarHoja(visibleRows, candidatas, { soloZona: false }).filter(venc).length,
      zona: filasPorAgendarHoja(visibleRows, candidatas, { fecha: diaPlan, soloZona: true }).filter(venc).length };
  }, [datos, candidatas, diaPlan]);
  // La Lista: todo lo programado (asignadas, iniciadas y completadas, las
  // anteriores incluidas), de la más vieja a la más nueva.
  const conFiltro = hayFiltroAgenda(filtroAg);
  const pasaF = function (f) { return pasaFiltroAgenda(f, filtroAg); };
  const rowsList = useMemoPR(function () {
    return filasListaAgenda(datosVista).filter(function (r) { return pasaF(r.f); });
  }, [datosVista, filtroAg]);
  // Con filtro, el Mes cuenta lo filtrado pero el cupo de cada día sigue
  // siendo la carga real del equipo (es capacidad, no un conteo de la vista).
  const mes = useMemoPR(function () {
    const real = mesHojaVisitas(capacityRows, mesRef.anio, mesRef.mes, inspectores, quienes, meta, bloqueos);
    if (!conFiltro && overview && capacityRows.length === datosVista.length) return real;
    const fil = mesHojaVisitas(datosVista.filter(pasaF), mesRef.anio, mesRef.mes, inspectores, quienes, meta, bloqueos);
    return fil.map(function (sem, i) { return sem.map(function (d, k) { return Object.assign({}, d, { cupos: real[i][k].cupos }); }); });
  }, [capacityRows, datosVista, overview, mesRef, inspectores, quienes, meta, filtroAg, cfg]);
  // Lo programado del día abierto en el Mes, con los mismos renglones (y la
  // misma edición en la celda) que la Tabla.
  const rowsDiaMesV = useMemoPR(function () {
    const d = diaMesV ? parsearFecha(diaMesV) : null;
    if (!d || d.getDay() < 1 || d.getDay() > 5) return [];
    return filasProgramadasHoja(semanaEquipo(datosVista, d, inspectores), d.getDay() - 1)
      .filter(function (r) { return pasaF(r.f); });
  }, [diaMesV, datosVista, inspectores, filtroAg]);

  const porIdx = useMemoPR(function () {
    const m = {};
    d0.forEach(function (f) { if (f && f._idx != null) m[f._idx] = f; });
    // Si se mueve otra vez antes del refresco, comparar contra lo que se
    // ve en la hoja. Las inspecciones conservan su control de cita propio.
    if (datosVista !== d0) datosVista.forEach(function (f) {
      if (f && f._idx != null && !esInspeccionHoja(f)) m[f._idx] = f;
    });
    return m;
  }, [datos, datosVista]);

  // ── Buscar un caso para agendarlo (2026-12-10) ──
  // Con 3+ caracteres los resultados reemplazan la vista (abajo, en el
  // return); antes de eso, nada. Al borrar el texto vuelve la vista tal cual.
  const qLimpio = q.trim();
  const buscando = qLimpio.length >= 3;
  // Casos que calzan con lo escrito (radicado, reiterado, expediente, orden o
  // dirección), de cualquier zona y año. Memo antes de los early return:
  // la regla de hooks lo exige (React #310).
  const hallados = useMemoPR(function () {
    if (!buscando) return [];
    // Para programar se consulta también el historial de casos ya terminados.
    if (overview || !canInspect) return separarCasosPorLugar(buscarCasos(datosVista, qLimpio).casos, qLimpio);
    const visible = new Set(visibleRows);
    const candidates = aplicarCambiosHoja(d0.filter(f => visible.has(f) ||
      ['PENDIENTE', 'COMPLETADO', 'CERRADO'].includes(estadoBuscarDe(f))), ov);
    return separarCasosPorLugar(buscarCasos(candidates, qLimpio).casos, qLimpio);
  }, [datosVista, visibleRows, d0, ov, q, canInspect, overview]);

  // ── La caja de la Lista (modo «tabla») ──
  // Fecha del ancla: hoy de fábrica; una marca de otra pantalla o «Planear
  // este día» la llevan a su día.
  const anclaTxt = anclaFecha || formatearFecha(new Date());
  // Con todos los días (también los vacíos) salvo al filtrar.
  const rowsListDias = useMemoPR(function () {
    // Filtrando por estado no van los días vacíos.
    return filtroAg.estado ? rowsList : conDiasVaciosLista(rowsList, formatearFecha(new Date()), anclaFecha);
  }, [rowsList, filtroAg.estado, anclaFecha]);
  const anclaIdx = indiceHoyListaAgenda(rowsListDias, anclaTxt);
  // Tramos: solo los `nAntes` renglones anteriores al ancla se ven de entrada.
  let desdeList = Math.max(0, anclaIdx - nAntes);
  // Sin partir un día en dos.
  while (desdeList > 0 && rowsListDias[desdeList - 1].fecha === rowsListDias[desdeList].fecha) desdeList--;
  const visList = rowsListDias.slice(desdeList);
  // Llevar la caja al ancla (hoy salvo marca): la primera fila del ancla justo
  // arriba; si no hay, al final. Quien ya la movió no pierde su sitio.
  function irAncla() {
    tocoRef.current = false;
    const el = cajaRef.current;
    if (!el) return;
    const dia = el.querySelector('[data-ancla="hoy"]');
    el.scrollTop = dia ? el.scrollTop + dia.getBoundingClientRect().top - el.getBoundingClientRect().top : el.scrollHeight;
  }
  // Fijar el ancla en un día (marca de otra pantalla, «Planear este día» del
  // Mes) o volver a hoy ('') con el botón «Hoy» de la barra.
  function anclarLista(fechaTxt) {
    tocoRef.current = false;
    setNAntes(200);
    setAnclaFecha(fechaTxt || '');
    setAnclaN(function (n) { return n + 1; });
  }
  const tocoCaja = function () { tocoRef.current = true; };
  // Un tramo más de anteriores sin mover lo que se está viendo: al alto que
  // quedó por arriba se le suma al desplazamiento.
  const verMas = function () {
    const el = cajaRef.current;
    altoAntesRef.current = el ? { h: el.scrollHeight } : null;
    tocoRef.current = true;
    setNAntes(function (n) { return n + 200; });
  };
  const enLista = modo === 'tabla';
  // Alto de la caja: hasta el borde de abajo de la ventana (menos la barra de
  // pestañas del celular), como la hoja Audiencias.
  useEffectPR(function () {
    if (!enLista) tocoRef.current = false;
    if (!enLista) return undefined;
    function medir() {
      const el = cajaRef.current;
      if (!el) return;
      const nav = document.querySelector('.nav-inferior');
      // En escritorio desplaza #content-desktop: la caja llega hasta su relleno
      // para que la página no tenga una segunda barra.
      const zona = document.getElementById('content-desktop');
      const piso = nav && nav.offsetParent ? window.innerHeight - nav.offsetHeight - 16
        : zona ? Math.min(window.innerHeight, zona.getBoundingClientRect().bottom) - (parseFloat(getComputedStyle(zona).paddingBottom) || 0) - 1
          : window.innerHeight - 41;
      el.style.maxHeight = Math.max(320, Math.floor(piso - el.getBoundingClientRect().top)) + 'px';
    }
    // `buscando` en las deps: sin la caja no hay nada que medir, pero al
    // volver se monta de nuevo y recupera su alto (el efecto re-corre).
    medir();
    window.addEventListener('resize', medir);
    return function () { window.removeEventListener('resize', medir); };
  }, [enLista, rowsListDias.length > 0, cargando, buscando]);
  // Al entrar, cuando llegan los datos o cuando cambia el ancla, el ancla
  // arriba mientras la persona no haya movido la caja: los guardados agregan
  // filas alrededor de hoy y sin esto «hoy» quedaba unas filas más abajo.
  useEffectPR(function () {
    if (!enLista || !rowsListDias.length || tocoRef.current) return undefined;
    irAncla();
    // La letra y el alto de las filas terminan de acomodarse un instante después.
    const t = setTimeout(function () { if (!tocoRef.current) irAncla(); }, 300);
    return function () { clearTimeout(t); };
  }, [enLista, rowsListDias, anclaFecha, anclaN, cargando]);
  // Al salir de la búsqueda, la caja se vuelve a montar arriba: otra vez en el ancla.
  useEffectPR(function () {
    if (!buscando) irAncla();
  }, [buscando]);
  // Tras agregar un tramo, lo que se veía sigue donde estaba.
  useEffectPR(function () {
    const a = altoAntesRef.current;
    altoAntesRef.current = null;
    if (!a || !cajaRef.current) return;
    const el = cajaRef.current;
    el.scrollTop = el.scrollTop + (el.scrollHeight - a.h);
  }, [nAntes]);

  const escalon = useEscalera(cargando);
  const [lote, setLote] = useStatePR(null);
  const loteRef = useRefPR(false);

  // ═ early returns: todos los hooks ya corrieron ═
  const estadosFiltroAg = [['asignada', 'Asignadas'], ['iniciada', 'Iniciadas'], ['completada', 'Completadas'], ['inspeccion', 'Inspecciones al lugar']];
  // Lo elegido, dicho en el botón «Filtros» del celular.
  const nFiltrosAg = (filtroAg.inspector ? 1 : 0) + (filtroAg.estado ? 1 : 0);
  const textoFiltrosAg = [filtroAg.inspector ? nombrePila(filtroAg.inspector) : '',
    (estadosFiltroAg.find(function (o) { return o[0] === filtroAg.estado; }) || ['', ''])[1]].filter(Boolean).join(' · ');
  const cabecera = (
    <header className="ds-cab">
      <h1>Agenda de visitas</h1>
      {!buscando && datos && <span className="ds-cel ds-cab-vista"><button type="button" className="ds-btn" aria-label="Ir a hoy" onClick={irHoy}>Hoy</button></span>}
      <label className="ds-buscar"><Icon.Search size={18} />
      <input type="search" value={q} ref={buscarRef}
        onChange={function (e) { setQ(e.target.value); setRegistrando(false); }} onBlur={function () { if (!q.trim()) setBuscaInsp(false); }}
        placeholder={buscaInsp ? 'Radicado o dirección del caso a inspeccionar' : angosto ? 'Radicado o dirección' : 'Radicado, expediente o dirección'}
        aria-label="Buscar por radicado, expediente, orden o dirección" /></label>
      {!buscando && datos && <button type="button" className={'ds-btn suave ds-cel ds-filtros-b' + (nFiltrosAg ? ' on' : '')} aria-haspopup="dialog"
        aria-label={'Filtros' + (nFiltrosAg ? ': ' + textoFiltrosAg : '')} onClick={function () { setVerFiltros(true); }}>
        {filtroAg.inspector ? <PersonDot name={filtroAg.inspector} /> : <Icon.Filter size={18} />}<span>{nFiltrosAg ? textoFiltrosAg : 'Filtros'}</span></button>}
      <span className="ph-reglas-ancla" ref={masRef}>
        <MenuMasLA icono opciones={[
          canSetRules ? { texto: 'Bloquear días', on: abrirBloqueo } : null,
          canSetRules && activos ? { texto: 'Cambiar reglas', on: function () { setReglas(true); } } : null,
          canInspect ? { texto: 'Programar inspección', on: function () { setQ(''); setBuscaInsp(true); if (buscarRef.current) buscarRef.current.focus(); } } : null
        ].filter(Boolean)} />
        {reglas && activos && (
          <PanelReglasAgenda activos={activos}
            onCerrar={function () { setReglas(false); }}
            onGuardado={function (c) { setCfg({ ...cfg, ...c }); setReglas(false); setAviso({ texto: 'Reglas guardadas.' }); }} />
        )}
      </span>
    </header>
  );
  if (cargando && !datos) {
    return (
      <div className="ph-pantalla av ds" aria-busy="true">
        {cabecera}
        <AvisoEspera escalon={escalon} que="las visitas" />
        <Esqueleto tipo="renglon" n={6} />
      </div>
    );
  }
  if (error && !datos) {
    return (
      <div className="ph-pantalla av ds">
        {cabecera}
        <ErrorCarga titulo="No se pudieron cargar las visitas." detalle={error} onReintentar={function () { setCargando(true); cargar(); }} />
      </div>
    );
  }

  const planTxt = _AU_DIAS_CORTO[diaPlan.getDay()] + ' ' + diaPlan.getDate();
  const zonaPlan = _avZona(zonaDelDia(diaPlan));
  // «Mañana» solo cuando de verdad es el siguiente hábil; «Hoy» si es hoy.
  const hoyD = (function () { const h = new Date(); return new Date(h.getFullYear(), h.getMonth(), h.getDate()); })();
  const esPlanManana = diaPlan.getTime() === diaManana.getTime();
  const esPlanHoy = diaPlan.getTime() === hoyD.getTime();
  const delDia = esPlanHoy ? 'de hoy' : esPlanManana ? 'de mañana' : 'del ' + planTxt.toLowerCase();
  function teamLabel(slots) {
    if (!slots.total) return 'Sin cupos';
    return slots.libres ? _prPlural(slots.libres, 'cupo', 'cupos') : 'Completo';
  }
  const cuposPlan = cuposDiaEquipo(semanaPlan, kPlan, quienes, meta, bloqueos);
  const moverSemana = function (k) { setLunes(function (l) { return new Date(l.getFullYear(), l.getMonth(), l.getDate() + 7 * k); }); };
  const moverMes = function (k) { setDiaMesV(''); setMesRef(function (m) { const d = new Date(m.anio, m.mes + k, 1); return { anio: d.getFullYear(), mes: d.getMonth() }; }); };
  const irADia = function (fechaTxt) { const d = parsearFecha(fechaTxt); if (!d) return; setLunes(lunesInspecciones(d)); setModo('semana'); };
  const rangoSemana = _auRangoSemana(semana.dias.map(function (d) { return d.date; }));

  // Filas de la semana: los visitadores de ⚙ Reglas y quien tenga algo esa semana.
  const filasSemana = semana.filas.filter(function (f) {
    if (filtroAg.inspector && f.inspector.toUpperCase() !== filtroAg.inspector.toUpperCase()) return false;
    return visitadores.indexOf(f.inspector) !== -1 || f.dias.some(function (d) { return d.total > 0; });
  });
  const hoyTxt = formatearFecha(new Date());

  // ── Edición en la celda (paso 3) ──
  const planFecha = formatearFecha(diaPlan);
  const fresca = function (f) { return (f && porIdx[f._idx]) || f; };
  const dirDe = function (f) { return casoDeVisitaAudiencias(f).direccion || 'la visita'; };
  function slotFor(date, inspector, row) {
    let except = row;
    if (row && esInspeccionHoja(row) && !esInspeccionLugar(row)) {
      const plan = inspeccionDelCaso(visitasDelLugar(d0, row), usuario);
      except = plan && plan.modo !== 'nueva' ? plan.fila : null;
    }
    return agendaCapacity(rowsByDay[date], date, inspector, except, cfg);
  }
  function capacityLabel(slot) {
    return slot.reason ? slot.reason
      : slot.used >= meta ? 'Completo · ' + slot.used + '/' + meta : slot.used + ' de ' + meta;
  }
  function valoresDe(f) {
    return valoresEdicionHoja(f, ov[f._idx]);
  }
  function ponerOv(fila, valor) {
    setOv(function (o) {
      const n = Object.assign({}, o);
      if (valor) n[fila] = valor; else delete n[fila];
      return n;
    });
  }
  function encolar(fila, tarea) {
    const previa = colaRef.current[fila] || Promise.resolve();
    const sig = previa.catch(function () {}).then(tarea);
    colaRef.current[fila] = sig;
    return sig;
  }
  // gasPost ya lanza el error cuando el script responde ok:false; programar
  // responde ok:true y trae el resultado de cada inspección aparte.
  async function enviar(payload) {
    if (payload.accion === 'asignarRadicado' || payload.accion === 'desasignarRadicado') {
      return enviarAsignacionVisita(payload);
    }
    const r0 = await gasPost(payload);
    if (payload.accion === 'programarInspecciones') {
      const x = r0.tope ? r0 : (r0.resultados || [])[0] || {};
      if (!x.ok) { const err = new Error(x.error || 'No se pudo programar.'); err.respuesta = x; throw err; }
    }
    return r0;
  }
  // Programar una inspección (celda o panel) deja la confirmación completa,
  // como la de «Decretar» y la de la Agenda: fecha con año, hora, inspector,
  // caso, expediente y dirección. Se queda hasta cerrarla (con «Deshacer»).
  function confirmacionInspeccion(f, c) {
    const caso = casoHoja(f);
    const exp = String(c.expediente || '').trim() || caso.expediente || '';
    return { fecha: _auMayus(fechaLargaConAnio(c.fecha)), hora: horaLargaInspeccion(c.hora),
      inspector: titleCaseNombre(c.inspector || ''), radicado: caso.radicado || '', expediente: exp, direccion: dirDe(f) };
  }
  function textoGuardado(f, c) {
    const dia = _prDiaCortoLejos(c.fecha);
    return esInspeccionHoja(f)
      ? dirDe(f) + ': inspección con ' + nombreCorto(c.inspector) + ' el ' + dia.toLowerCase() + ' a las ' + horaCortaInspeccion(c.hora) + '. Guardado.'
      : dirDe(f) + ' asignada a ' + nombreCorto(c.inspector) + ' para el ' + dia.toLowerCase() + '. Guardado.';
  }
  // Guarda la fila. «Guardado» y «Deshacer» solo cuando el servidor confirma.
  function guardarFila(f, cambio, plan, silencioso, texto) {
    const item = plan.payload.accion === 'programarInspecciones' && plan.payload.items[0];
    const createsRow = item && item.modo === 'nueva';
    // El panel ya se cerró y la fila puede quedar fuera de la vista: el aviso va aparte.
    const fin = silencioso ? null : avisosHaciendo.poner(textoHaciendo(f, cambio));
    ponerOv(f._idx, Object.assign({}, cambio, { estado: 'guardando', createsRow }));
    return encolar(f._idx, async function () {
      try {
        const result = await enviar(plan.payload);
        const createdId = createsRow && result.resultados[0].fila;
        ponerOv(f._idx, Object.assign({}, cambio, { estado: 'ok', en: Date.now(), createsRow, createdId }));
        if (!silencioso) {
          const conf = !texto && plan.payload.accion === 'programarInspecciones' ? confirmacionInspeccion(f, cambio) : null;
          setAviso({ texto: texto || (conf ? 'Inspección programada' : textoGuardado(f, cambio)), confirma: conf, fijo: !!conf,
            deshacer: plan.deshacer ? function () { deshacerFilas([{ f: f, deshacer: plan.deshacer }]); } : null });
        }
        if (plan.payload.accion === 'programarInspecciones') invalidarCache('visitas');
        cargar();
        return { ok: true, f: f, deshacer: plan.deshacer };
      } catch (e) {
        const conflicto = avisoConflictoAsignacion(e);
        if (conflicto) {
          await recargarConflicto(f, e);
          if (!silencioso) setAviso({ texto: conflicto });
          return { ok: false, f: f, motivo: conflicto, conflicto: true };
        }
        const motivo = String((e && e.message) || 'no se pudo guardar');
        ponerOv(f._idx, Object.assign({}, cambio, { estado: 'error', motivo: motivo, incierto: !!(e && e.incierto), red: !!(e && e.red) }));
        if (e && e.incierto) cargar(); // lo que quedó de verdad
        if (!silencioso) {
          setAviso({ texto: e && e.red ? dirDe(f) + ': ' + motivo : 'No se guardó ' + dirDe(f) + ': ' + motivo.replace(/\.$/, '') + '.',
            reintentar: function () {
              const ff = fresca(f), pl = planGuardadoHoja(ff, cambio, d0, usuario);
              if (pl.payload) guardarFila(ff, cambio, pl);
            } });
        }
        return { ok: false, f: f, motivo: motivo };
      } finally { if (fin) fin(); }
    });
  }
  function textoHaciendo(f, c) {
    const antes = valoresDe(f), dir = dirDe(f);
    if (!c.fecha) return 'Devolviendo ' + dir + '…';
    if (!antes.fecha) return (esInspeccionHoja(f) ? 'Programando la inspección de ' : 'Agendando ') + dir + '…';
    return (antes.fecha !== c.fecha ? 'Moviendo ' : 'Cambiando ') + dir + '…';
  }
  async function recargarConflicto(f, error) {
    // Una marca local de éxito también puede tapar lo vigente al deshacer.
    ponerOv(f._idx, null);
    // Reutilizar la descarga que ya lanzó el cliente de inspecciones.
    if (!error || !error.refreshStarted) invalidarCache('visitas');
    await cargar(true);
  }
  async function deshacerFilas(filas) {
    setAviso({ texto: 'Deshaciendo…', fijo: true });
    // Un acierto posterior del lote no debe ocultar el conflicto de otra fila.
    const errores = await Promise.all(filas.map(function (x) { return deshacerFila(x.f, x.deshacer); }));
    const error = errores.find(Boolean);
    setAviso(error ? { texto: error } : null);
  }
  function deshacerFila(f, payload) {
    return encolar(f._idx, async function () {
      try {
        await enviar(payload);
        // Lo que queda tras deshacer, hasta que el refresco lo traiga.
        const queda = payload.accion === 'asignarRadicado'
          ? { fecha: payload.fechaAsignacion, inspector: payload.inspector, hora: '' } : { fecha: '', inspector: '', hora: '' };
        ponerOv(f._idx, Object.assign(queda, { estado: 'ok', en: Date.now() }));
        cargar();
        return '';
      } catch (e) {
        const conflicto = avisoConflictoAsignacion(e);
        if (conflicto) await recargarConflicto(f, e);
        return conflicto || textoFallo('No se deshizo', e);
      }
    });
  }
  // Una celda cambiada: si la fila ya tiene todo, se guarda; si no, queda «a medias».
  function poner(f, campo, valor) {
    const parcial = {}; parcial[campo] = valor;
    ponerCambio(f, parcial);
  }
  // Varias celdas a la vez (mover desde la Semana: día e inspector juntos).
  // Si a una inspección le falta la hora y hay dónde anclar el menú, se abre.
  function ponerCambio(f, parcial, ancla) {
    // Un refresco mientras el menú está abierto no cambia lo que se eligió.
    const ff = esInspeccionHoja(f) ? fresca(f) : f;
    const antes = valoresDe(ff);
    const cambio = Object.assign({}, antes, parcial);
    // Día bloqueado para esa persona o el equipo (2026-12-09): solo si cambia el día o la persona.
    const mueve = cambio.fecha !== antes.fecha || normNombreAudiencias(cambio.inspector) !== normNombreAudiencias(antes.inspector);
    const bq = mueve && cambio.fecha && cambio.inspector ? bloqueoDelDia(bloqueos, cambio.fecha, cambio.inspector) : null;
    if (bq) { setAviso({ texto: 'El ' + _prDiaCortoLejos(cambio.fecha).toLowerCase() + ' está bloqueado' + (bq.inspector ? ' para ' + nombrePila(bq.inspector) : '') + ': ' + bq.motivo + '.' }); return; }
    const vencida = fechaVencidaInspeccionHoja(ff, cambio.fecha);
    if (vencida) { setAviso({ texto: vencida }); return; }
    const slot = cambio.fecha && cambio.inspector && slotFor(cambio.fecha, cambio.inspector, ff);
    if (slot && slot.reason) { setAviso({ texto: slot.reason }); return; }
    const plan = planGuardadoHoja(ff, cambio, d0, usuario);
    if (plan.bloqueo) { setAviso({ texto: plan.bloqueo }); return; }
    if (plan.falta) {
      if (plan.falta === 'hora' && ancla) {
        setMenu({ f: ff, campo: 'hora', base: { fecha: cambio.fecha, inspector: cambio.inspector },
          rect: ancla.getBoundingClientRect(), ancla: ancla, etiqueta: 'Hora de ' + dirDe(ff) });
        return;
      }
      ponerOv(ff._idx, Object.assign({}, cambio, { estado: 'medias', falta: plan.falta }));
      return;
    }
    guardarFila(ff, cambio, plan);
  }
  // Mover una tarjeta de la Semana a otro día o inspector. Una inspección
  // conserva su hora si ese inspector la tiene libre ese día; si no, la pide.
  function moverA(f, fecha, inspector, ancla) {
    const ff = fresca(f);
    const v = valoresDe(ff);
    if (v.fecha === fecha && normNombreAudiencias(v.inspector) === normNombreAudiencias(inspector)) return;
    const parcial = { fecha: fecha, inspector: inspector };
    if (esInspeccionHoja(ff)) {
      const oc = horasOcupadasHoja(d0, fecha, inspector, ff);
      parcial.hora = v.hora && !oc[horaAudienciasMin(v.hora)] ? v.hora : '';
    }
    ponerCambio(ff, parcial, ancla);
  }
  // Panel «Mover» (tarjeta programada) o «Agendar» (de «Por agendar»): Día ·
  // Inspector · Hora en filas de botones, sin desplazamiento, y un solo botón.
  // Sustituye a la lista larga «Mover a…» (decisión del usuario 2026-12-02).
  function abrirPanelMov(e, f, agendar, diaSug) {
    const ff = fresca(f);
    const v = valoresDe(ff);
    let fecha = v.fecha;
    // Desde «Por agendar» de la Semana arranca en el día elegido, si se ofrece.
    if (!fecha && diaSug && opcionesFechaHoja(ff, new Date(), 8).some(function (o) { return o.fecha === diaSug; })) fecha = diaSug;
    if (!fecha) {
      const su = opcionesFechaHoja(ff, new Date(), 10).filter(function (o) { return o.suZona; })[0];
      fecha = su ? su.fecha : '';
    }
    // La inspección cuyo día ya pasó abre sin día: hay que elegir otro.
    const vencida = fechaVencidaInspeccionHoja(ff, fecha);
    if (vencida) fecha = '';
    const exp = expedienteDe(ff);
    setPanelMov({ f: ff, rect: e.currentTarget.getBoundingClientRect(), ancla: e.currentTarget, agendar: !!agendar, vencida: vencida,
      inicial: { fecha: v.fecha, inspector: v.inspector, hora: v.hora, expediente: exp },
      fecha: fecha, inspector: v.inspector, hora: v.hora, expediente: exp });
  }
  function cerrarPanelMov(foco) {
    const a = panelMov && panelMov.ancla;
    setPanelMov(null);
    if (foco && a && document.body.contains(a)) a.focus();
  }
  function renderPanelMov() {
    const pm = panelMov;
    const f = pm.f;
    const insp = esInspeccionHoja(f);
    const caso = casoDeVisitaAudiencias(f);
    const dias = opcionesFechaHoja(f, new Date(), 8).slice().sort(function (a, b) {
      return parsearFecha(a.fecha) - parsearFecha(b.fecha);
    });
    const lista = insp ? inspLugar : visitadores;
    const oc = pm.fecha && pm.inspector ? horasOcupadasHoja(d0, pm.fecha, pm.inspector, f) : {};
    const set = function (k, val) { setPanelMov(function (x) { const n = Object.assign({}, x); n[k] = val; return n; }); };
    const setVarios = function (o) { setPanelMov(function (x) { return Object.assign({}, x, o); }); };
    // «Otro día…» (2026-12-15): una fecha del calendario fuera de los 8 días.
    const enLista = dias.some(function (o) { return o.fecha === pm.fecha; });
    const hoyD = new Date();
    const otro = pm.fecha && !enLista ? opcionFechaLibreHoja(f, isoDeFechaHoja(pm.fecha), hoyD) : null;
    const otroIso = pm.otroIso != null ? pm.otroIso : (pm.fecha && !enLista ? isoDeFechaHoja(pm.fecha) : '');
    const otroMax = isoDeFechaHoja(new Date(hoyD.getFullYear(), hoyD.getMonth(), hoyD.getDate() + DIAS_MAX_OTRO_DIA_HOJA));
    const elegirOtro = function (val) {
      if (!val) { setVarios({ otroIso: '', otroErr: '' }); return; }
      const r = opcionFechaLibreHoja(f, val, new Date());
      // Fecha que no sirve: se vacía el día para que no quede guardable el anterior.
      if (r.error) setVarios({ otroIso: val, otroErr: r.error, fecha: '' });
      else setVarios({ otroIso: val, otroErr: '', fecha: r.fecha });
    };
    const ini = pm.inicial;
    // El expediente también cuenta como cambio (se guarda con la misma fila).
    const expCambio = String(pm.expediente || '') !== String(ini.expediente || '');
    const movido = pm.fecha !== ini.fecha || normNombreAudiencias(pm.inspector) !== normNombreAudiencias(ini.inspector) ||
      (insp && pm.hora !== ini.hora);
    const cambio = movido || expCambio;
    const horaLibre = !insp || (pm.hora && !oc[horaAudienciasMin(pm.hora)]);
    const bqPm = pm.fecha && pm.inspector && movido ? bloqueoDelDia(bloqueos, pm.fecha, pm.inspector) : null;
    const reason = pm.fecha && pm.inspector && slotFor(pm.fecha, pm.inspector, f).reason;
    const listo = !!(pm.fecha && pm.inspector && horaLibre && cambio && !bqPm && !reason);
    // Panel rehecho (2026-12-16, decisión del usuario: «elimina lo
    // innecesario, revisa el orden y los botones»). Arriba qué es y cómo está;
    // Día solo dice «su zona» (sin los códigos «C 7-8-9»); al pie, lo que
    // quedará o lo que falta, un solo botón y las otras acciones debajo.
    const resumenDe = function (fecha, hora, inspector) {
      return [fecha ? _prDiaCortoLejos(fecha) : '', insp && hora ? horaCortaInspeccion(hora) : '', inspector ? nombrePila(inspector) : '']
        .filter(Boolean).join(' · ');
    };
    const actualTxt = ini.fecha ? resumenDe(ini.fecha, ini.hora, ini.inspector) : '';
    let anterior = '';
    if (insp && !esInspeccionLugar(f)) {
      const pl = inspeccionDelCaso(visitasDelLugar(d0, f), usuario);
      anterior = pl && pl.inspector ? _primerNombreInsp(pl.inspector) : '';
    }
    const hoyTxtPm = formatearFecha(hoyD);
    // Lo que se ve encima del botón: el motivo si no se puede, o lo que quedará.
    let res = null;
    if (bqPm) res = { aviso: true, t: 'Ese día está bloqueado' + (bqPm.inspector ? ' para ' + nombrePila(bqPm.inspector) : '') + ': ' + bqPm.motivo + '.' };
    else if (reason) res = { t: reason };
    else if (insp && pm.hora && !horaLibre) res = { aviso: true, t: 'Esa hora ya la tiene ocupada. Elige otra.' };
    else if (!pm.fecha) res = pm.vencida ? { aviso: true, t: pm.vencida } : { t: 'Falta elegir el día.' };
    else if (!pm.inspector) res = { t: 'Falta elegir ' + (insp ? 'el inspector.' : 'el visitador.') };
    else if (insp && !pm.hora) res = { t: 'Falta elegir la hora.' };
    else if (!cambio) res = { t: 'Sin cambios.' };
    else if (movido) res = { nuevo: true, t: resumenDe(pm.fecha, pm.hora, pm.inspector) };
    else res = { t: 'Solo cambia el expediente.' };
    const textoBoton = pm.agendar ? 'Agendar' : movido ? 'Mover' : expCambio ? 'Guardar expediente' : 'Mover';
    const volverTxt = !pm.agendar && canInspect && esInspeccionLugar(f) && planDevolverInspeccionHoja(f) ? 'Devolver a «Por programar»'
      : !pm.agendar && !insp && ini.inspector && canAssign ? 'Devolver a «Por agendar»' : '';
    const puedeCancelar = !pm.agendar && canCancel && planCancelarInspeccionHoja(f);
    function guardar() {
      setPanelMov(null);
      ponerCambio(f, { fecha: pm.fecha, inspector: pm.inspector, hora: insp ? pm.hora : '', expediente: pm.expediente || '' });
    }
    return (
      <PopoverPR rect={pm.rect} etiqueta={(pm.agendar ? 'Agendar ' : 'Mover ') + (caso.direccion || '')} onCerrar={cerrarPanelMov}>
        <div className="ph-mov-cab">
          <span className="ph-mov-tipo">{[insp ? 'Inspección al lugar' : 'Visita', titleCaseNombre(caso.barrio)].filter(Boolean).join(' · ')}</span>
          <b>{caso.direccion || 'Visita'}</b>
          <span className="ph-mov-caso">{_prCasoLinea(f)}</span>
          {actualTxt && <span className="ph-mov-ahora">{insp ? 'Programada' : 'Agendada'}: <b>{actualTxt}</b></span>}
        </div>
        <div className="ph-mov-g">
          <span className="ph-mov-l">Día</span>
          <div className="ph-mov-ops dias">
            {dias.map(function (o) {
              const bqD = bloqueoDelDia(bloqueos, o.fecha, '');
              const nota = bqD ? 'bloqueado' : [o.fecha === hoyTxtPm ? 'hoy' : '', o.suZona ? 'su zona' : ''].filter(Boolean).join(' · ');
              return (
                <button type="button" key={o.fecha} aria-pressed={pm.fecha === o.fecha ? 'true' : 'false'} disabled={!!bqD && pm.fecha !== o.fecha}
                  title={bqD ? 'Bloqueado: ' + bqD.motivo : ''}
                  className={'ph-mov-op' + (pm.fecha === o.fecha ? ' on' : '') + (bqD ? ' bloq' : '') + (o.suZona ? ' zona' : '')}
                  onClick={function () { setVarios({ fecha: o.fecha, otroIso: null, otroErr: '' }); }}>
                  <b>{o.dia}</b>{nota && <small>{nota}</small>}
                </button>
              );
            })}
          </div>
          <div className={'ph-mov-otro' + (otro && !otro.error ? ' on' : '')}>
            <label htmlFor="ph-mov-otro">Otra fecha</label>
            <input id="ph-mov-otro" type="date" min={isoDeFechaHoja(hoyD)} max={otroMax} value={otroIso}
              aria-invalid={pm.otroErr ? 'true' : 'false'} aria-describedby={pm.otroErr ? 'ph-mov-otro-err' : undefined}
              onChange={function (e) { elegirOtro(e.target.value); }} />
            {otro && !otro.error && <span>{otro.dia}{otro.suZona ? ' · su zona' : ''}</span>}
          </div>
          {pm.otroErr && <p id="ph-mov-otro-err" className="ph-mov-aviso">{pm.otroErr}</p>}
        </div>
        <div className="ph-mov-g">
          <span className="ph-mov-l">{insp ? 'Inspector' : 'Visitador'}</span>
          <div className="ph-mov-ops">
            {lista.map(function (n) {
              const slot = slotFor(pm.fecha, n, f);
              const on = normNombreAudiencias(pm.inspector) === normNombreAudiencias(n);
              const prev = anterior && _primerNombreInsp(n) === anterior;
              const bqI = pm.fecha ? bloqueoDelDia(bloqueos, pm.fecha, n) : null;
              const carga = pm.fecha ? capacityLabel(slot) : '';
              return (
                <button type="button" key={n} aria-pressed={on ? 'true' : 'false'} disabled={!!slot.reason || (!!bqI && !on)}
                  title={slot.reason || titleCaseNombre(n)}
                  className={'ph-mov-op' + (on ? ' on' : '') + (bqI ? ' bloq' : '')} onClick={function () { set('inspector', n); }}>
                  <b>{nombrePila(n)}</b>
                  {bqI ? <small>bloqueado · {bqI.motivo}</small>
                    : (prev || carga) && <small>{[prev ? 'primera visita' : '', carga].filter(Boolean).join(' · ')}</small>}
                </button>
              );
            })}
          </div>
        </div>
        {insp && (
          <div className="ph-mov-g">
            <span className="ph-mov-l">Hora</span>
            {[['Mañana', function (m) { return m < 12 * 60; }], ['Tarde', function (m) { return m >= 12 * 60; }]].map(function (fr) {
              return (
                <div key={fr[0]} className="ph-mov-franja">
                  <span className="ph-mov-fr">{fr[0]}</span>
                  <div className="ph-mov-ops horas">
                    {HORAS_INSPECCION.filter(function (h) { return fr[1](horaAudienciasMin(h) || 0); }).map(function (h) {
                      const ocu = !!oc[horaAudienciasMin(h)];
                      return (
                        <button type="button" key={h} disabled={ocu || !!reason} title={reason || (ocu ? 'Ocupada' : '')} aria-pressed={pm.hora === h ? 'true' : 'false'}
                          className={'ph-mov-op hora' + (pm.hora === h ? ' on' : '')} onClick={function () { set('hora', h); }}>
                          <b>{horaCortaInspeccion(h)}</b>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {pm.inspector && Object.keys(oc).some(function (k) { return oc[k]; }) && (
              <p className="ph-mov-ley">Tachadas: {nombrePila(pm.inspector)} ya tiene otra inspección a esa hora.</p>
            )}
          </div>
        )}
        <div className="ph-mov-g ph-mov-exp">
          <label className="ph-mov-l" htmlFor="ph-mov-exp">Expediente</label>
          <input id="ph-mov-exp" type="text" value={pm.expediente || ''}
            placeholder={ini.expediente ? '' : 'Vacío si aún no tiene'}
            onChange={function (e) { set('expediente', limpiarExpediente(e.target.value)); }} />
        </div>
        <div className="ph-mov-fin">
          <p className={'ph-mov-res' + (res.aviso ? ' aviso' : '') + (res.nuevo ? ' nuevo' : '')} role="status">
            {res.nuevo ? <>{pm.agendar ? 'Queda' : 'Pasa a'}: <b>{res.t}</b></> : res.t}
          </p>
          <button type="button" className="btn-principal ph-mov-ok" disabled={!listo} onClick={guardar}>{textoBoton}</button>
          <div className="ph-mov-mas">
            <button type="button" className="ph-enlace-osc" onClick={function () { setPanelMov(null); _prAbrirFicha(f); }}>Ver la ficha</button>
            {volverTxt && (
              <button type="button" className="ph-enlace-osc" onClick={function () {
                setPanelMov(null);
                if (esInspeccionLugar(f)) devolver(f); else quitarAsignacion(f);
              }}>{volverTxt}</button>
            )}
            {puedeCancelar && (
              <button type="button" className="ph-enlace-osc ph-enlace-peligro" onClick={function () { setPanelMov(null); cancelarInspeccionHoja(f); }}>Cancelar la inspección</button>
            )}
          </div>
        </div>
      </PopoverPR>
    );
  }
  // ¿Se puede mover esta tarjeta? (las mismas reglas que la celda)
  const movible = function (f) {
    const ff = fresca(f);
    if (bloqueoEdicionHoja(ff, usuario)) return false;
    // Una decretada que el caso no deja programar (otra visita iniciada) no se mueve.
    if (esInspeccionHoja(ff) && !esInspeccionLugar(ff)) {
      const pl = inspeccionDelCaso(visitasDelLugar(d0, ff), usuario);
      return !(pl && pl.puede === false);
    }
    return true;
  };
  // Días de la semana visible que reciben: hábiles, de hoy en adelante.
  const recibe = function (d) { const x = parsearFecha(d.fecha); return d.habil && x && x >= parsearFecha(hoyTxt); };
  // Quitar la asignación de una visita (vuelve a «Por agendar»): el «Deshacer»
  // que queda en la celda Fecha cuando el aviso ya se fue.
  function quitarAsignacion(f) {
    const pl = planQuitarAsignacionHoja(f);
    if (!pl) return;
    guardarFila(f, { fecha: '', inspector: '', hora: '' }, pl, false, dirDe(f) + ' volvió a «Por agendar».');
  }
  // Cancelar una inspección (solo admin; antes solo en la Agenda): no se borra
  // la fila, pasa a CANCELADO y sale de las listas.
  async function cancelarInspeccionHoja(f) {
    const ff = fresca(f);
    const p = planCancelarInspeccionHoja(ff);
    if (!p) return;
    const v = valoresDe(ff);
    const ok = await appConfirm('La inspección de ' + dirDe(ff) + ' (' + _prDiaCorto(v.fecha) + ' · ' + horaCortaInspeccion(v.hora) +
      ', ' + nombrePila(v.inspector) + ') no se va a realizar. Sale de la Agenda de visitas y de las listas; en la base queda como cancelada.',
      { titulo: 'Cancelar la inspección', btnOk: 'Cancelar inspección', btnCancel: 'Volver', peligro: true });
    if (!ok) return;
    setAviso({ texto: 'Cancelando la inspección de ' + dirDe(ff) + '…', fijo: true });
    encolar(ff._idx, async function () {
      try {
        await enviar(p);
        ponerOv(ff._idx, { estado: 'ok', cancelada: true, en: Date.now() });
        setAviso({ texto: 'Inspección de ' + dirDe(ff) + ' cancelada.' });
        invalidarCache('visitas');
        cargar();
      } catch (e) {
        const conflicto = !!(e && e.respuesta && e.respuesta.conflicto);
        setAviso({ texto: conflicto ? 'No se canceló: otra persona cambió la inspección. Ya ves lo que dejó.' : textoFallo('No se canceló', e) });
        if (conflicto) { invalidarCache('visitas'); cargar(); }
      }
    });
  }
  async function devolver(f) {
    const ff = fresca(f);
    const p = planDevolverInspeccionHoja(ff);
    if (!p) return;
    const ok = await appConfirm('¿Devolver la inspección de ' + dirDe(ff) + ' a «Por programar»?\n\n' +
      'Queda sin día, hora ni inspector, con la marca de decretada.',
      { titulo: 'Devolver inspección', btnOk: 'Devolver', btnCancel: 'Cancelar' });
    if (!ok) return;
    setAviso({ texto: 'Devolviendo ' + dirDe(ff) + '…', fijo: true });
    encolar(ff._idx, async function () {
      try {
        await enviar(p);
        ponerOv(ff._idx, null);
        setAviso({ texto: dirDe(ff) + ' volvió a «Por programar».' });
        invalidarCache('visitas');
        cargar();
      } catch (e) {
        const conflicto = !!(e && e.respuesta && e.respuesta.conflicto);
        setAviso({ texto: conflicto ? 'No se devolvió: otra persona cambió la inspección. Recarga.' : textoFallo('No se devolvió', e) });
      }
    });
  }

  // El menú de horas: sale al soltar una inspección donde su hora está ocupada.
  function cerrarMenu(devolverFoco) {
    const a = menu && menu.ancla;
    setMenu(null);
    if (devolverFoco && a && document.body.contains(a)) a.focus();
  }
  function opcionesDe(m) {
    const f = m.f, v = Object.assign({}, valoresDe(f), m.base || {});
    const reason = v.fecha && v.inspector && slotFor(v.fecha, v.inspector, f).reason;
    const ocupadas = v.fecha && v.inspector ? horasOcupadasHoja(d0, v.fecha, v.inspector, f) : {};
    return [{ rotulo: v.fecha && v.inspector ? 'Horas de ' + nombrePila(v.inspector) + ' el ' + _prDiaCorto(v.fecha).toLowerCase() : 'Horas' }]
      .concat(HORAS_INSPECCION.map(function (h) {
        const oc = !!ocupadas[horaAudienciasMin(h)];
        return { valor: h, texto: horaCortaInspeccion(h), nota: reason || (oc ? 'ocupada' : ''), disabled: !!reason || oc };
      }));
  }
  function elegir(o) {
    const m = menu;
    cerrarMenu(true);
    ponerCambio(m.f, Object.assign({}, m.base, { hora: o.valor }));
  }

  // «Proponer»: la misma propuesta de la Agenda (vencidas primero, la zona
  // del día, un barrio por inspector hasta el máximo), sin
  // guardar hasta «Asignar». Solo visitas: las inspecciones piden hora.
  function llenar() {
    // Mismo orden que «Proponer» de la Agenda: las vencidas primero (gruposUrgenciaAgenda).
    const gu = gruposUrgenciaAgenda(porAgendarDia(d0, candidatas, diaPlan).visitas);
    const pa = gu.vencidas.concat(gu.resto).filter(x => !ov[x.fila] || !['guardando', 'ok'].includes(ov[x.fila].estado));
    const ocupados = {};
    semanaPlan.filas.forEach(function (fila) {
      const c = fila.dias[kPlan];
      ocupados[fila.inspector] = { n: c ? c.total : 0,
        barrios: c ? c.items.map(function (it) { return String(it.f['BARRIO/VEREDA'] || ''); }) : [] };
    });
    // Y los mismos visitadores: quien ese día tiene inspección en otra zona no recibe.
    // Ni quien tiene el día bloqueado (2026-12-09).
    const bqEq = bloqueoDelDia(bloqueos, diaPlan, '');
    if (bqEq) { setAviso({ texto: 'El ' + planTxt.toLowerCase() + ' está bloqueado: ' + bqEq.motivo + '.' }); return; }
    const elegibles = quienes.filter(function (n) { return !choqueZonaDia(d0, n, diaPlan) && !bloqueoDelDia(bloqueos, diaPlan, n); });
    const props = proponerDiaAgenda(pa, ocupados, elegibles, meta);
    if (!props.length) {
      setAviso({ texto: pa.length ? 'No hay visitadores disponibles ' + delDia + '. Revisa los cupos, bloqueos y zonas.' : 'No quedan visitas por agendar en la zona ' + delDia + '.' });
      return;
    }
    setOv(function (o) {
      const n = Object.assign({}, o);
      Object.keys(n).forEach(k => { if (n[k].estado === 'prop') delete n[k]; });
      props.forEach(function (x) {
        if (n[x.fila] && n[x.fila].estado === 'guardando') return;
        n[x.fila] = { fecha: planFecha, inspector: x.inspector, hora: '', estado: 'prop' };
      });
      return n;
    });
  }
  const propuestas = Object.keys(ov).filter(function (k) { return ov[k].estado === 'prop' && porIdx[k]; });
  function quitarPropuesta() {
    setOv(function (o) {
      if (!Object.keys(o).some(function (k) { return o[k].estado === 'prop'; })) return o;
      const n = {};
      Object.keys(o).forEach(function (k) { if (o[k].estado !== 'prop') n[k] = o[k]; });
      return n;
    });
  }
  // Varias a la vez: una tras otra, cada una con su resultado en su fila. `lote`
  // dice por cuál va y no deja lanzar otra tanda encima.
  async function guardarVarias(lista) {
    if (loteRef.current) return;
    loteRef.current = true;
    try { await guardarLote(lista); } finally { loteRef.current = false; setLote(null); }
  }
  async function guardarLote(lista) {
    const res = [];
    for (let i = 0; i < lista.length; i++) {
      setLote({ va: i + 1, total: lista.length });
      const it = lista[i];
      const plan = planGuardadoHoja(it.f, it.cambio, d0, usuario);
      if (!plan.payload) { res.push({ ok: false, f: it.f, motivo: plan.bloqueo || 'falta ' + plan.falta }); continue; }
      res.push(await guardarFila(it.f, it.cambio, plan, true));
    }
    const ok = res.filter(function (x) { return x.ok; });
    const conflictos = res.filter(function (x) { return x.conflicto; });
    const reversibles = ok.filter(function (x) { return x.deshacer; });
    const mal = res.length - ok.length;
    const texto = conflictos.length
      ? 'Se guardaron ' + ok.length + ' de ' + res.length + '. ' + (conflictos.length === 1
        ? conflictos[0].motivo : [...new Set(conflictos.map(x => x.motivo))].join(' '))
      : !ok.length
      ? (res.length === 1 ? 'No se pudo asignar: el motivo queda en el caso.' : 'No se pudo asignar ninguna: el motivo queda en cada caso.')
      : (!mal ? (ok.length === 1 ? 'Se asignó la visita.' : 'Se asignaron las ' + ok.length + '.')
        : 'Se ' + (ok.length === 1 ? 'asignó ' : 'asignaron ') + ok.length + ' de ' + res.length + '.' +
          (mal === 1 ? ' Una no se pudo: queda con el motivo.' : ' ' + mal + ' no se pudieron: quedan con el motivo.'));
    setAviso({ fijo: true, texto: texto,
      deshacerTexto: reversibles.length > 1 ? 'Deshacer las ' + reversibles.length : 'Deshacer',
      deshacer: reversibles.length ? function () { deshacerFilas(reversibles); } : null });
  }
  // Revalidar la propuesta entera si cambia el máximo o se ocupa otro cupo.
  function batchReason(changes) {
    const reserved = {};
    for (const change of changes) {
      const { fecha, inspector } = change;
      const key = fecha + '|' + inspector;
      const slot = slotFor(fecha, inspector);
      if (slot.reason) return slot.reason;
      // Pasar el máximo no frena (2026-12-21): solo el día bloqueado.
      reserved[key] = (reserved[key] || 0) + 1;
    }
    return '';
  }
  const proposalReason = batchReason(propuestas.map(k => ov[k]));
  function asignarPropuestas() {
    if (proposalReason) { setAviso({ texto: proposalReason }); return; }
    guardarVarias(propuestas.map(function (k) { return { f: porIdx[k], cambio: { fecha: ov[k].fecha, inspector: ov[k].inspector } }; }));
  }
  // Estado de la fila mientras se edita, con su palabra.
  function estadoFila(f, tipo, estadoGuardado) {
    const o = ov[f._idx];
    if (o && o.estado === 'guardando') return <span className="ph-estv e-guarda"><i aria-hidden="true"></i>Guardando…</span>;
    if (o && o.estado === 'medias') return <span className="ph-estv e-medias dos"><i aria-hidden="true"></i><span>A medias<small>falta {o.falta === 'fecha' ? 'la fecha' : o.falta === 'inspector' ? 'el inspector' : 'la hora'}; aún no se guarda</small></span></span>;
    if (o && o.estado === 'error') return <span className="ph-estv e-error dos"><i aria-hidden="true"></i><span>{o.incierto ? 'Sin confirmar' : 'No se guardó'}<small>{o.motivo}</small></span></span>;
    if (o && o.estado === 'prop') return <span className="ph-estv e-prop"><i aria-hidden="true"></i>Propuesta</span>;
    if (o && o.estado === 'ok') return _prEstadoVisita(o.inspector ? 'asignada' : '', tipo);
    // Cancelar puede concederse sin dar acceso a mover ni devolver la inspección.
    if (canCancel && !canInspect && planCancelarInspeccionHoja(f)) {
      return <button type="button" className="ph-enlace-osc ph-enlace-peligro"
        onClick={function (e) { e.stopPropagation(); cancelarInspeccionHoja(f); }}>Cancelar la inspección</button>;
    }
    if (estadoGuardado) return _prEstadoVisita(estadoGuardado, tipo);
    const e = estadoVisitaAgenda(f);
    const decretada = !esInspeccionLugar(f) && !!String(f['INSPECCION_DECRETADA'] || '').trim();
    if (decretada) {
      const pl = inspeccionDelCaso(visitasDelLugar(d0, f), usuario);
      if (pl && pl.puede === false) return <span className="ph-estv e-pendiente dos"><span>Por programar<small>{pl.motivo || 'No se puede programar todavía.'}</small></span></span>;
      return <span className="ph-estv e-pendiente">Por programar</span>;
    }
    const est = e === 'ASIGNADO' || e === 'ASIGNADA' ? 'asignada' : e === 'INICIADO' ? 'iniciada' : (e === 'COMPLETADO' || e === 'COMPLETADA') ? 'completada' : '';
    return _prEstadoVisita(est, tipo);
  }
  // ── Días bloqueados (2026-12-09, decisiones del usuario) ──
  // Etiqueta por bloqueo del día (del equipo primero); tocarla abre el detalle.
  const etiquetasBloq = function (fecha) {
    return bloqueosDelDia(bloqueos, fecha).map(function (b) {
      return (
        <button type="button" key={b.id} className={'ph-bloq-tag' + (b.inspector ? ' pers' : '')}
          title={(b.inspector ? nombrePila(b.inspector) + ' no recibe visitas ni inspecciones' : 'Nadie recibe visitas ni inspecciones') + ' · ' + b.motivo}
          onClick={function (e) { e.stopPropagation(); setPanelBloq({ modo: 'ver', b: b, rect: e.currentTarget.getBoundingClientRect(), ancla: e.currentTarget }); }}>
          <Icon.Lock size={12} />{textoBloqueoDia(b)}
        </button>
      );
    });
  };
  // «Bloquear días» (Más opciones): arranca en el día que se está viendo.
  function abrirBloqueo() {
    const el = masRef.current && masRef.current.querySelector('button');
    if (!el) return;
    const dm = modo === 'mes' && diaMesV ? parsearFecha(diaMesV) : null;
    const f = dm && dm >= hoyD ? diaMesV : planFecha;
    setPanelBloq({ modo: 'nuevo', rect: el.getBoundingClientRect(), ancla: el, desde: f, hasta: f, inspector: '', motivo: '', enviando: false, error: '' });
  }
  // 'DD/MM/YYYY' ↔ 'YYYY-MM-DD' (el input de fecha).
  const aIso = function (t) { const d = parsearFecha(t); return d ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') : ''; };
  const deIso = function (t) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; };
  // Lo que ya está agendado (sin completar) en el tramo, para el aviso.
  const agendadasEnTramo = function (desde, hasta, inspector) {
    const a = parsearFecha(desde), b = parsearFecha(hasta);
    if (!a || !b) return { n: 0, por: {} };
    const yo = inspector ? normNombreAudiencias(primerVisitador(inspector)) : '';
    const por = {};
    let n = 0;
    d0.forEach(function (f) {
      const e = estadoVisitaAgenda(f);
      if (e !== 'ASIGNADO' && e !== 'ASIGNADA' && e !== 'INICIADO' && e !== 'INICIADA') return;
      const d = fechaAgendaVisita(f);
      if (!d || d < a || d > b) return;
      const quien = primerVisitador(visitadoresBD(f));
      if (yo && normNombreAudiencias(quien) !== yo) return;
      n++; por[quien] = (por[quien] || 0) + 1;
    });
    return { n: n, por: por };
  };
  async function enviarBloqueo() {
    const pb = panelBloq;
    setPanelBloq(Object.assign({}, pb, { enviando: true, error: '' }));
    try {
      const r = await bloquearDiaAgenda({ desde: pb.desde, hasta: pb.hasta, inspector: pb.inspector, motivo: pb.motivo.trim() });
      if (!r || r.ok === false) throw new Error((r && r.error) || 'sin respuesta');
      setCfg(function (c) { return Object.assign({}, c || {}, { bloqueos: r.bloqueos || [] }); });
      setPanelBloq(null);
      const tramo = pb.desde === pb.hasta ? 'El ' + _prDiaCorto(pb.desde).toLowerCase() : 'Del ' + _prDiaCorto(pb.desde).toLowerCase() + ' al ' + _prDiaCorto(pb.hasta).toLowerCase();
      setAviso({ texto: tramo + ' queda bloqueado' + (pb.inspector ? ' para ' + nombrePila(pb.inspector) : '') + ': ' + pb.motivo.trim() + '.' });
    } catch (e) {
      setPanelBloq(function (x) { return x ? Object.assign({}, x, { enviando: false, error: (e && e.message) || 'No se pudo bloquear.' }) : x; });
    }
  }
  async function quitarBloqueo(b) {
    setPanelBloq(function (x) { return x ? Object.assign({}, x, { enviando: true, error: '' }) : x; });
    try {
      const r = await quitarBloqueoAgenda(b.id);
      if (!r || r.ok === false) throw new Error((r && r.error) || 'sin respuesta');
      setCfg(function (c) { return Object.assign({}, c || {}, { bloqueos: r.bloqueos || [] }); });
      setPanelBloq(null);
      const tramoQ = b.desde === b.hasta ? 'del ' + _prDiaCorto(b.desde).toLowerCase() : 'del ' + _prDiaCorto(b.desde).toLowerCase() + ' al ' + _prDiaCorto(b.hasta).toLowerCase();
      setAviso({ texto: 'Se quitó el bloqueo ' + tramoQ + (b.inspector ? ' para ' + nombrePila(b.inspector) : '') + ' (' + b.motivo + ').' });
    } catch (e) {
      setPanelBloq(function (x) { return x ? Object.assign({}, x, { enviando: false, error: (e && e.message) || 'No se pudo quitar.' }) : x; });
    }
  }
  const MOTIVOS_BLOQ = ['Capacitación', 'Operativo', 'Vacaciones', 'Incapacidad'];
  function cerrarPanelBloq(foco) {
    if (bloqRetenido.current) return;   // se perdería el error y se podría enviar otra vez
    const a = panelBloq && panelBloq.ancla;
    setPanelBloq(null);
    if (foco && a && document.body.contains(a)) a.focus();
  }
  function renderPanelBloq() {
    const pb = panelBloq;
    const set = function (k, v) { setPanelBloq(function (x) { const n = Object.assign({}, x); n[k] = v; n.error = ''; return n; }); };
    if (pb.modo === 'ver') {
      const b = pb.b;
      const tramo = b.desde === b.hasta ? 'El ' + _prDiaMes(b.desde).toLowerCase() : 'Del ' + _prDiaMes(b.desde).toLowerCase() + ' al ' + _prDiaMes(b.hasta).toLowerCase();
      return (
        <PopoverPR rect={pb.rect} etiqueta="Día bloqueado" onCerrar={cerrarPanelBloq}>
          <div className="ph-mov-cab">
            <b>{b.motivo}</b>
            <span>{tramo} · {b.inspector ? nombreCorto(b.inspector) : 'Todo el equipo'}</span>
            <span className="ph-mov-caso">{b.inspector ? nombrePila(b.inspector) + ' no recibe visitas ni inspecciones al lugar.' : 'Nadie recibe visitas ni inspecciones al lugar.'}{b.por ? ' Lo puso ' + titleCaseNombre(b.por) + '.' : ''}</span>
          </div>
          {pb.error && <p className="ph-mov-aviso">{pb.error}</p>}
          <div className="ph-mov-pie"><span className="sp"></span>
            {canSetRules
              ? <button type="button" className="btn-neutro btn-chico" disabled={pb.enviando} onClick={function () { quitarBloqueo(b); }} aria-busy={(pb.enviando) || undefined}>{pb.enviando ? 'Quitando…' : 'Quitar el bloqueo'}</button>
              : <button type="button" className="btn-neutro btn-chico" onClick={function () { cerrarPanelBloq(true); }}>Cerrar</button>}
          </div>
        </PopoverPR>
      );
    }
    const dA = parsearFecha(pb.desde), dB = parsearFecha(pb.hasta);
    const malTramo = !dA || !dB || dB < dA;
    const ag = malTramo ? { n: 0, por: {} } : agendadasEnTramo(pb.desde, pb.hasta, pb.inspector);
    const desglose = Object.keys(ag.por).length > 1 && !pb.inspector
      ? ' (' + Object.keys(ag.por).map(function (k) { return ag.por[k] + ' de ' + nombrePila(k); }).join(', ') + ')' : '';
    const listo = !malTramo && pb.motivo.trim() && !pb.enviando;
    return (
      <PopoverPR rect={pb.rect} etiqueta="Bloquear día" onCerrar={cerrarPanelBloq}>
        <div className="ph-mov-cab"><b>Bloquear</b><span>Ese día no se agendan visitas ni inspecciones al lugar.</span></div>
        <div className="ph-mov-g ph-bloq-fechas">
          <label className="ph-mov-l" htmlFor="ph-bq-de">Desde</label>
          <input id="ph-bq-de" type="date" value={aIso(pb.desde)} min={aIso(hoyTxt)}
            onChange={function (e) { const v = deIso(e.target.value); if (!v) return; set('desde', v); if (parsearFecha(pb.hasta) < parsearFecha(v)) set('hasta', v); }} />
          <label className="ph-mov-l" htmlFor="ph-bq-a">Hasta</label>
          <input id="ph-bq-a" type="date" value={aIso(pb.hasta)} min={aIso(pb.desde)}
            onChange={function (e) { const v = deIso(e.target.value); if (v) set('hasta', v); }} />
        </div>
        <div className="ph-mov-g">
          <span className="ph-mov-l">Quién</span>
          <div className="ph-mov-ops">
            {[''].concat(inspectores).map(function (n) {
              const on = normNombreAudiencias(pb.inspector) === normNombreAudiencias(n);
              return (
                <button type="button" key={n || 'eq'} aria-pressed={on ? 'true' : 'false'} className={'ph-mov-op' + (on ? ' on' : '')}
                  onClick={function () { set('inspector', n); }}><b>{n ? nombreCorto(n) : 'Todo el equipo'}</b></button>
              );
            })}
          </div>
        </div>
        <div className="ph-mov-g">
          <label className="ph-mov-l" htmlFor="ph-bq-mot">Motivo</label>
          <div className="ph-mov-ops">
            {MOTIVOS_BLOQ.map(function (m) {
              const on = pb.motivo.trim() === m;
              return <button type="button" key={m} aria-pressed={on ? 'true' : 'false'} className={'ph-mov-op' + (on ? ' on' : '')}
                onClick={function () { set('motivo', m); }}><b>{m}</b></button>;
            })}
          </div>
          <input id="ph-bq-mot" type="text" className="ph-bloq-mot" maxLength={120} value={pb.motivo}
            placeholder="U otro motivo" onChange={function (e) { set('motivo', e.target.value); }}
            onKeyDown={function (e) { if (e.key === 'Enter' && listo) enviarBloqueo(); }} />
        </div>
        {ag.n > 0 && (
          <p className="ph-bloq-aviso">{(pb.desde === pb.hasta ? 'Ese día hay ' : 'En esos días hay ') + ag.n + (ag.n === 1 ? ' visita agendada' : ' visitas agendadas') +
            (pb.inspector ? ' de ' + nombrePila(pb.inspector) : desglose) + (ag.n === 1 ? '. Queda ahí; muévela si hace falta.' : '. Quedan ahí; muévelas si hace falta.')}</p>
        )}
        {malTramo && <p className="ph-mov-aviso">La fecha final no puede ser anterior a la de inicio.</p>}
        {pb.error && <p className="ph-mov-aviso">{pb.error}</p>}
        <div className="ph-mov-pie"><span className="sp"></span>
          <button type="button" className="btn-principal btn-chico" disabled={!listo} onClick={enviarBloqueo} aria-busy={(pb.enviando) || undefined}>{pb.enviando ? 'Bloqueando…' : 'Bloquear'}</button>
        </div>
      </PopoverPR>
    );
  }
  const recibeDia = function (fecha) { const d = parsearFecha(fecha); return !!d && d >= hoyD && esDiaHabil(d) && !bloqueoDelDia(bloqueos, fecha, ''); };
  const cargaDe = function (fecha, n) {
    if (bloqueoDelDia(bloqueos, fecha, n)) return 'Bloqueado';
    const u = slotFor(fecha, n).used;
    return u >= meta ? 'Completo' : u + ' de ' + meta;
  };
  // Estado de lo que se está guardando, en palabras (nada si ya quedó).
  const avisoFila = function (f) {
    const o = ov[f._idx];
    if (!o) return null;
    if (o.estado === 'guardando') return <span role="status" className="av-nota">Guardando…</span>;
    if (o.estado === 'error') return <span role="alert" className="av-nota mal">{o.red ? '' : 'No se guardó: '}{o.motivo}</span>;
    return null;
  };
  const botonMover = function (f, clase) {
    if (!movible(f)) return null;
    return (
      <button type="button" className={'av-mover ' + clase} aria-label={'Mover ' + dirDe(f)} aria-haspopup="dialog"
        onClick={function (e) { e.stopPropagation(); abrirPanelMov(e, f, false); }}>Mover</button>
    );
  };
  // Una visita en la Semana. La completada va en un renglón.
  const tarjeta = function (f, fecha) {
    const c = caseCardLines(f, { hideOwner: true });
    const hecha = c.status === 'COMPLETADO';
    const mueve = movible(f);
    const enBloqueo = !hecha && bloqueoDelDia(bloqueos, fecha, primerVisitador(visitadoresBD(f)));
    return (
      <article key={f._idx} className={'av-v' + (hecha ? ' hecha' : '')} data-fila={f._idx} title={[c.label, c.place, _avRef(c.reference)].filter(Boolean).join(' · ')}
        onClick={function () { _prAbrirFicha(f); }} draggable={mueve && !_prTactil()}
        onDragStart={function (e) { arrastreRef.current = f; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dirDe(f)); }}
        onDragEnd={function () { arrastreRef.current = null; setDropCelda(''); }}>
        <button type="button" className="av-tit" onClick={function (e) { e.stopPropagation(); _prAbrirFicha(f); }}>
          <EstadoAnillo estado={c.status} /><span className="sr-only">{c.label}: </span><span>{c.title}</span></button>
        {!hecha && c.inspection && <small><b>Inspección{c.time ? ' ' + c.time : ''}</b></small>}
        {!hecha && <small>{c.place}</small>}
        <small>{[c.status === 'ASIGNADO' ? '' : c.label, hecha ? '' : _avRef(c.reference)].filter(Boolean).join(' · ')}</small>
        {!hecha && ordenPreventivaDe(f) && <small className="av-prev">Orden preventiva</small>}
        {enBloqueo && <small className="av-nota">Día bloqueado</small>}
        {avisoFila(f)}
        {botonMover(f, 'enc')}
      </article>
    );
  };
  // Un renglón de la Lista y del día abierto en el Mes.
  const renglon = function (r) {
    const f = fresca(r.f), c = caseCardLines(r.f, {});
    const enBloqueo = r.estado !== 'completada' && bloqueoDelDia(bloqueos, r.fecha, r.inspector);
    return (
      <li key={r.f._idx} className="av-f" onClick={function (e) { if (!e.target.closest('button')) _prAbrirFicha(r.f); }}>
        <span className="av-est"><EstadoAnillo estado={c.status} />{c.label}</span>
        <span><button type="button" className="av-tit" onClick={function () { _prAbrirFicha(r.f); }}>{c.title}</button><small>{c.place}</small>
          {r.estado !== 'completada' && ordenPreventivaDe(f) && <small className="av-prev">Orden preventiva</small>}
          {enBloqueo && <small className="av-nota">Día bloqueado</small>}{avisoFila(r.f)}</span>
        <span>{_avRef(c.reference)}</span>
        <span>{c.inspection && <>Inspección<small>{c.time ? horaBonitaAudiencias(r.hora) : 'Sin hora'}</small></>}</span>
        <span className="av-est">{r.inspector && <><PersonDot name={r.inspector} />{nombrePila(r.inspector)}</>}</span>
        {botonMover(f, 'btn-neutro')}
      </li>
    );
  };
  // ── «Por agendar» de un día: bajo la Semana o dentro del día en la Lista ──
  const nPend = rowsPend.length;
  const porAgendar = function (enLista) {
    const pend = rowsPend.filter(function (rw) {
      const o = rw.f && ov[rw.f._idx];
      return rw.f && !(o && (o.estado === 'guardando' || o.estado === 'ok') && o.inspector);
    });
    const vis = pend.filter(function (rw, i) { return verTodosDia || i < AV_MAX || (ov[rw.f._idx] || {}).estado === 'prop'; });
    const fuera = canAssign && casosDe.modo === 'dia' ? nVencidas.todas - nVencidas.zona : 0;
    const diasSem = enLista || !canAssign ? [] : semana.dias.filter(function (d) { return recibeDia(d.fecha); });
    return (
      <section className={'av-por' + (enLista ? ' en-lista' : '')} style={{ '--av-acc': Math.max(2, quienes.length) * 92 + 66 + 'px' }} aria-label={'Por agendar para el ' + planTxt.toLowerCase()}>
        <div className="av-por-cab">
          <h2>{canAssign ? 'Por agendar' : 'Inspecciones por programar'}</h2>
          {diasSem.length > 1 && <SegPR etiqueta="Día que se agenda" valor={planFecha} onCambio={function (v) { setDiaPlan(parsearFecha(v)); setDiaVer(v); }}
            opciones={diasSem.map(function (d) { return { k: d.fecha, texto: d.fecha === hoyTxt ? 'Hoy' : _prDiaCorto(d.fecha) }; })} />}
          {canAssign && <div className="av-cupos">{quienes.map(function (n) {
            return <span key={n}><PersonDot name={n} />{nombrePila(n)} <b>{cargaDe(planFecha, n)}</b></span>;
          })}</div>}
          <span className="sp"></span>
          {canAssign && botonCasosDe}
          {canAssign && !lote && !propuestas.length && casosDe.modo !== 'vencidas' && cuposPlan.libres > 0 && pend.some(function (x) { return x.tipo !== 'inspeccion'; }) && (
            <button type="button" className="btn-neutro" onClick={llenar}>Proponer</button>)}
        </div>
        {lote && (
          <div className="av-prop" role="status">
            <span><span className="spinner-btn" aria-hidden="true" /> {lote.total > 1 ? 'Asignando ' + lote.va + ' de ' + lote.total + '…' : 'Asignando…'}</span>
          </div>
        )}
        {!lote && propuestas.length > 0 && (
          <div className="av-prop" role="region" aria-label="Propuesta">
            <span>{proposalReason || <><b>{_prPlural(propuestas.length, 'visita propuesta', 'visitas propuestas')}</b> para el {fechaLargaAgenda(diaPlan).toLowerCase()}</>}</span>
            <button type="button" className="btn-neutro" onClick={quitarPropuesta}>Quitar propuesta</button>
            <button type="button" className="btn-principal" onClick={asignarPropuestas} disabled={!!proposalReason}>Asignar {propuestas.length === 1 ? 'la visita' : 'las ' + propuestas.length}</button>
          </div>
        )}
        {[['insp', 'Inspecciones decretadas'], ['vencida', 'Vencidas'], ['antiguedad', 'Por antigüedad']].map(function (g) {
          const fs = vis.filter(function (x) { return x.grupo === g[0]; });
          if (!fs.length) return null;
          return <div key={g[0]}>{canAssign && <h3 className={'av-gr' + (g[0] === 'vencida' ? ' ven' : '')}>{g[1]}</h3>}<ul>{fs.map(filaPend)}</ul></div>;
        })}
        {!pend.length && <p className="av-vacio">{canAssign ? 'No queda nada por agendar' + (casosDe.modo === 'dia' ? ' en ' + zonaPlan.toLowerCase() : '') + '.' : 'No hay inspecciones decretadas por programar.'}</p>}
        {(vis.length < pend.length || (verTodosDia && nPend > AV_MAX) || fuera > 0) && (
          <div className="av-por-pie">
            {vis.length < pend.length && <button type="button" className="la-enl" onClick={function () { setVerTodosDia(true); }}>Ver los {pend.length} casos</button>}
            {verTodosDia && pend.length > AV_MAX && <button type="button" className="la-enl" onClick={function () { setVerTodosDia(false); }}>Ver menos</button>}
            {fuera > 0 && <button type="button" className="la-enl" onClick={function () { setCasosDe({ modo: 'vencidas', extra: [] }); }}>Ver {_prPlural(fuera, 'vencida', 'vencidas')} de otras comunas</button>}
          </div>
        )}
      </section>
    );
  };
  function filaPend(rw) {
    const ff = fresca(rw.f);
    const insp = rw.tipo === 'inspeccion';
    const pl = insp && !esInspeccionLugar(ff) ? inspeccionDelCaso(visitasDelLugar(d0, ff), usuario) : null;
    const bloqueo = bloqueoEdicionHoja(ff, usuario) || (pl && pl.puede === false ? (pl.motivo || 'No se puede programar.') : '');
    const o = ov[ff._idx] || {};
    const enProp = o.estado === 'prop';
    const c = caseCardLines(ff, { pending: true });
    const disp = quienes.filter(function (n) { return !bloqueoDelDia(bloqueos, planFecha, n); });
    return (
      <li key={ff._idx} className="av-r" onClick={function (e) { if (!e.target.closest('button')) _prAbrirFicha(ff); }}>
        <span><button type="button" className="av-tit" onClick={function () { _prAbrirFicha(ff); }}>{c.title}</button><small>{c.place}</small></span>
        <span>{_avRef(c.reference)}</span>
        <span>{insp ? 'Inspección decretada' : overview ? rw.nivel : ''}
          <small>{insp ? rw.espera.replace(/^decretada /, '') : overview && rw.vencida ? rw.porque.replace(/^vencida/, 'plazo vencido') : rw.espera}</small></span>
        <span className="av-acc">
          {avisoFila(ff)}
          {bloqueo ? <small>{bloqueo}</small>
            : insp ? <button type="button" className="btn-neutro" aria-haspopup="dialog" onClick={function (e) { abrirPanelMov(e, ff, true, canAssign ? planFecha : undefined); }}>Elegir inspector y hora</button>
            : enProp ? <>
              {(filtroAg.inspector ? quienes : disp).map(function (n) {
                return <button type="button" key={n} className="btn-neutro" aria-pressed={normNombreAudiencias(o.inspector) === normNombreAudiencias(n)}
                  onClick={function () { ponerOv(ff._idx, Object.assign({}, o, { inspector: n })); }}>{nombrePila(n)}</button>;
              })}
              <button type="button" className="btn-neutro x" aria-label={'Quitar ' + c.title + ' de la propuesta'} onClick={function () { ponerOv(ff._idx, null); }}><Icon.Close size={16} /></button>
            </>
            : disp.map(function (n) {
              return <button type="button" key={n} className="btn-neutro" aria-label={'Agendar ' + c.title + ' a ' + nombrePila(n)}
                title={nombrePila(n) + ': ' + cargaDe(planFecha, n).toLowerCase()} onClick={function (e) { moverA(ff, planFecha, n, e.currentTarget); }}>+ {nombrePila(n)}</button>;
            })}
        </span>
      </li>
    );
  }
  // Lo que dice cada día junto a su fecha.
  const resumenDia = function (fecha, total) {
    const d = parsearFecha(fecha);
    if (!esDiaHabil(d)) return 'Festivo';
    if (d < hoyD) return total ? _prPlural(total, 'visita', 'visitas') : 'Sin visitas';
    if (bloqueoDelDia(bloqueos, fecha, '')) return '';
    const libres = quienes.reduce(function (a, n) { return a + slotFor(fecha, n).free; }, 0);
    return libres ? _prPlural(libres, 'cupo', 'cupos') : 'Completo';
  };
  // ── La Lista: un bloque por día, como en Audiencias ──
  const lista = function () {
    const dias = [];
    visList.forEach(function (r) {
      const u = dias[dias.length - 1];
      const g = u && u.fecha === r.fecha ? u : null;
      if (!g) dias.push({ fecha: r.fecha, rows: r.vacio ? [] : [r] }); else if (!r.vacio) g.rows.push(r);
    });
    if (!dias.length) return <p className="ph-vacio">Ninguna visita con ese filtro.</p>;
    const anclaF = anclaIdx >= 0 ? rowsListDias[anclaIdx].fecha : '';
    return (
      <div className="av-hoja av-lista" ref={cajaRef} onWheel={tocoCaja} onTouchStart={tocoCaja} onPointerDown={tocoCaja} onKeyDown={tocoCaja}>
        {desdeList > 0 && <div className="av-por-pie"><button type="button" className="la-enl" onClick={verMas}>Ver más antiguas</button></div>}
        {dias.map(function (d) {
          const f = parsearFecha(d.fecha), recibeD = recibeDia(d.fecha), abierto = diaAbierto === d.fecha;
          return (
            <section key={d.fecha} className={'av-dia' + (f < hoyD ? ' pas' : '')} data-ancla={d.fecha === anclaF ? 'hoy' : undefined}>
              <h2>{d.fecha === hoyTxt && <b className="la-hoy">Hoy</b>}<span>{_laFecha(d.fecha, hoyD)}</span>
                <small>{[_avZona(zonaDelDia(f)), resumenDia(d.fecha, d.rows.length)].filter(Boolean).join(' · ')}</small>
                {etiquetasBloq(d.fecha)}<span className="sp"></span>
                {verPend && recibeD && <button type="button" className="btn-neutro" aria-expanded={abierto}
                  onClick={function (e) {
                    const dia = e.currentTarget.closest('.av-dia'), caja = cajaRef.current;
                    const antes = dia.getBoundingClientRect().top;
                    // Sin esto el navegador sostiene lo de abajo y la vista salta de día.
                    if (caja) caja.style.overflowAnchor = 'none';
                    tocoRef.current = true;
                    if (abierto) setDiaAbierto(''); else { setDiaPlan(f); setDiaAbierto(d.fecha); }
                    // El día se queda donde estaba; si empezaba más atrás, se vuelve a su comienzo.
                    requestAnimationFrame(function () {
                      if (!caja || !dia.isConnected) return;
                      caja.scrollTop += dia.getBoundingClientRect().top - Math.max(antes, caja.getBoundingClientRect().top);
                      requestAnimationFrame(function () { caja.style.overflowAnchor = ''; });
                    });
                  }}>{abierto ? 'Cerrar' : 'Agendar'}</button>}
              </h2>
              {/* Los candidatos, justo debajo de la fecha: al final del día no se veían. */}
              {abierto && recibeD && porAgendar(true)}
              {d.rows.length > 0 && <ul>{d.rows.map(renglon)}</ul>}
            </section>
          );
        })}
      </div>
    );
  };
  // ── La Semana ──
  const semanaAv = function () {
    const conPor = verPend && semana.dias.some(function (d) { return recibeDia(d.fecha); });
    const verF = semana.dias.some(function (d) { return d.fecha === diaVer; }) ? diaVer
      : semana.dias.some(function (d) { return d.fecha === planFecha; }) ? planFecha : semana.dias[0].fecha;
    const cab = semana.dias.map(function (d, k) {
      const recibeD = recibeDia(d.fecha);
      const total = filasSemana.reduce(function (t, f) { return t + f.dias[k].total; }, 0);
      const sel = angosto ? d.fecha === verF : conPor && d.fecha === planFecha;
      const txt = <><b>{d.fecha === hoyTxt && <span className="la-hoy">Hoy</span>}{_prDiaCorto(d.fecha)}</b>
        {!angosto && <small>{_avZona(d.zona)}</small>}<small>{resumenDia(d.fecha, total)}</small></>;
      return (
        <div key={d.fecha} role="columnheader" className={'av-dh' + (sel ? ' sel' : '') + (recibeD ? '' : ' no')}>
          {angosto || (recibeD && conPor)
            ? <button type="button" aria-pressed={sel} onClick={function () { setDiaVer(d.fecha); if (recibeD) setDiaPlan(parsearFecha(d.fecha)); }}>{txt}</button>
            : <div>{txt}</div>}
          {!angosto && etiquetasBloq(d.fecha)}
        </div>
      );
    });
    const kVer = semana.dias.findIndex(function (d) { return d.fecha === verF; });
    return (
      <React.Fragment>
        <div className="av-hoja">
          {angosto ? (
            <React.Fragment>
              <div className="av-tira">{cab}</div>
              <div className="av-dia-cel">
                {etiquetasBloq(verF)}
                {filasSemana.map(function (f) {
                  const its = f.dias[kVer].items.filter(function (it) { return pasaF(it.f); });
                  return <div key={f.inspector}><h3><PersonDot name={f.inspector} />{nombrePila(f.inspector)}
                    {recibeDia(verF) && <small>{cargaDe(verF, f.inspector)}</small>}</h3>
                    {its.length ? its.map(function (it) { return tarjeta(it.f, verF); }) : <small>Sin visitas</small>}</div>;
                })}
              </div>
            </React.Fragment>
          ) : (
            <div className="av-sem" role="grid" aria-label="Semana de visitas por inspector">
              <div role="columnheader"><span className="sr-only">Inspector</span></div>{cab}
              {filasSemana.map(function (f) {
                return (
                  <React.Fragment key={f.inspector}>
                    <div className="av-ih" role="rowheader"><PersonDot name={f.inspector} />{nombrePila(f.inspector)}</div>
                    {f.dias.map(function (dia, k) {
                      const dSem = semana.dias[k];
                      const kc = f.inspector + '|' + dSem.fecha;
                      const bqC = bloqueoDelDia(bloqueos, dSem.fecha, f.inspector);
                      // ¿Esta celda recibe la tarjeta que se arrastra? (visita: solo visitadores)
                      const puedeSoltar = function () {
                        const a = arrastreRef.current;
                        return !!a && recibe(dSem) && !bqC && (esInspeccionHoja(a) || visitadores.indexOf(f.inspector) !== -1);
                      };
                      return (
                        <div key={k} role="gridcell" className={'av-c' + (dropCelda === kc ? ' drop' : '') + (bqC ? ' bloq' : '')}
                          aria-label={nombreCorto(f.inspector) + ', ' + _prDiaCorto(dSem.fecha) + ': ' + dia.total}
                          onDragOver={function (e) { if (puedeSoltar()) { e.preventDefault(); if (dropCelda !== kc) setDropCelda(kc); } }}
                          onDragLeave={function () { if (dropCelda === kc) setDropCelda(''); }}
                          onDrop={function (e) {
                            e.preventDefault(); setDropCelda('');
                            const a = arrastreRef.current;
                            const ok = a && puedeSoltar();
                            arrastreRef.current = null;
                            if (ok) moverA(a, dSem.fecha, f.inspector, e.currentTarget);
                          }}>
                          {recibeDia(dSem.fecha) && !bqC && <small>{cargaDe(dSem.fecha, f.inspector)}</small>}
                          {dia.items.filter(function (it) { return pasaF(it.f); }).map(function (it) { return tarjeta(it.f, dSem.fecha); })}
                        </div>
                      );
                    })}
                  </React.Fragment>
                );
              })}
            </div>
          )}
        </div>
        {conPor && porAgendar(false)}
      </React.Fragment>
    );
  };

  // Casos con lo buscado (2026-12-10, decisión del usuario): toda la base, de
  // cualquier zona y año (la misma búsqueda de «Nueva visita»: radicado,
  // reiterado, expediente, orden o dirección), con «Agendar» / «Mover», que
  // abren el panel en el día que se planea. Mientras se busca, estos resultados
  // reemplazan la vista (Lista, Semana y Mes no se pintan). Si es un radicado
  // que no existe, «Registrar radicado» (admin y supervisores); si no hay
  // nada, «Sin resultados».
  const BUSCA_MAX = 5;
  // El día de la comuna ('Lun'…'Vie' de diaDeComunaHoja), completo y en
  // minúscula, para la línea del caso: «Barrio · C8 · miércoles».
  const DIA_HOJA_LARGO = { Lun: 'lunes', Mar: 'martes', Mié: 'miércoles', Jue: 'jueves', Vie: 'viernes' };
  const registrable = !!qLimpio && !hallados.length && puedeRegistrarRadicado(qLimpio, d0, usuario);
  function abrirRegistro() {
    setRegistrando(true);
    if (!idxBarrios && typeof _cargarIdxBarriosBQ === 'function') _cargarIdxBarriosBQ().then(setIdxBarrios).catch(function () {});
  }
  const otrosCasos = buscando ? (
    <section className="ph-otros" aria-label={'Resultados de «' + qLimpio + '»'}>
      {hallados.length > 0 && (
        <React.Fragment>
          <h2 className="ph-sub">Casos con «{qLimpio}»<span>{hallados.length}</span></h2>
          {hallados.length > BUSCA_MAX && (
            <p className="ph-meta">Se ven {BUSCA_MAX} de {hallados.length}: escribe el radicado o la dirección completa para afinar.</p>
          )}
          <ul className="ph-busca-l">
            {hallados.slice(0, BUSCA_MAX).map(function (c) {
              const acc = accionAgendarCaso(c, usuario);
              const f = fresca(acc.f || c.ultima);
              const caso = casoDeVisitaAudiencias(f);
              const insp = esInspeccionHoja(f);
              const puedeAcc = !!acc.accion && movible(f);
              const pl = (buscaInsp || !puedeAcc) && canInspect ? inspeccionDelCaso(visitasDelLugar(d0, f), usuario) : null;
              const v = valoresDe(f);
              const comuna = claveComunaAgenda(f['COMUNA']);
              const motivo = puedeAcc || (pl && pl.puede) ? '' : (pl && pl.motivo) || acc.motivo;
              return (
                <li key={c.clave} className="ph-busca-i">
                  <button type="button" className="ph-agd-caso" onClick={function () { _prAbrirFicha(f); }} title="Ver la ficha">
                    <b>{caso.direccion || '—'}{insp && <span className="ph-tipo-tag">Inspección</span>}</b>
                    <span>{[titleCaseNombre(caso.barrio), comuna ? (comuna === 'RURAL' ? 'Rural' : 'C' + comuna) : '', DIA_HOJA_LARGO[diaDeComunaHoja(f['COMUNA'])] || ''].filter(Boolean).join(' · ')}</span>
                    <span className="ph-tv-caso">{_prCasoLinea(f, { radicado: c.radicado })}{c.reiterado ? ' · reitera ' + c.reiterado : ''}</span>
                  </button>
                  <span className="ph-busca-est">
                    {estadoFila(f, insp ? 'inspeccion' : 'visita')}
                    {acc.accion === 'mover' && v.fecha && (
                      <small>{_prDiaCorto(v.fecha)}{v.inspector ? ' · ' + nombrePila(v.inspector) : ''}{v.hora ? ' · ' + horaBonitaAudiencias(v.hora) : ''}</small>
                    )}
                  </span>
                  <span className="ph-otros-acc">
                    {puedeAcc && !(buscaInsp && !insp) && (
                      <button type="button" className="btn-accion btn-chico" aria-haspopup="dialog"
                        onClick={function (e) { abrirPanelMov(e, f, acc.accion === 'agendar', planFecha); }}>
                        {acc.accion === 'mover' ? 'Mover' : 'Agendar'}</button>
                    )}
                    {pl && pl.puede && (
                      <button type="button" className="btn-neutro btn-chico" onClick={function () { setProgramarDe(f); }}>
                        {pl.modo === 'reprogramar' ? 'Cambiar la inspección' : 'Programar inspección'}</button>
                    )}
                    {motivo && <span className="ph-gris">{motivo}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </React.Fragment>
      )}
      {registrable && !registrando && (
        <p className="ph-meta">«{qLimpio}» no está en la base.{' '}
          <button type="button" className="btn-neutro btn-chico" onClick={abrirRegistro}>Registrar radicado</button></p>
      )}
      {registrable && registrando && typeof RegistrarRadicadoBQ === 'function' && (
        <div className="ph-registrar">
          <RegistrarRadicadoBQ radicado={claveRadicado(qLimpio)} idxBarrios={idxBarrios} filas={d0} usuario={usuario}
            onCancelar={function () { setRegistrando(false); }}
            onRegistrado={function (rad) { setRegistrando(false); invalidarCache('visitas'); cargar();
              // `rad` es el resumen del registro (RegistrarRadicadoBQ), no el número.
              const num = (rad && rad.radicado) || claveRadicado(qLimpio);
              setAviso({ texto: rad && rad.reiteradoDe ? 'Radicado ' + num + ' anotado como reiterado de ' + rad.reiteradoDe + '.'
                : 'Radicado ' + num + ' registrado. Búscalo y agéndalo desde aquí.' }); }}
            onRecargar={function () { setRegistrando(false); invalidarCache('visitas'); cargar(); }} />
        </div>
      )}
      {!hallados.length && !registrable && (
        <p className="ph-vacio">Sin resultados para «{qLimpio}». Prueba con el radicado, el expediente, la orden o la dirección.</p>
      )}
    </section>
  ) : null;

  // «Casos de [Comunas 7 · 8 · 9 ▾]» (2026-12-09): de qué comunas salen los
  // casos de «Por agendar». Las inspecciones decretadas salen siempre.
  const etqComuna = function (c) { return c === 'RURAL' ? 'Rural' : c; };
  const textoCasosDe = casosDe.modo === 'todas' ? 'Todas las comunas' : casosDe.modo === 'vencidas' ? 'Todas las vencidas'
    : zonaPlan + (casosDe.modo === 'mas' && casosDe.extra.length ? ' + ' + casosDe.extra.map(etqComuna).join(' · ') : '');
  const botonCasosDe = (
      <button type="button" className="av-sel" aria-label={'Casos de: ' + textoCasosDe} aria-haspopup="dialog" aria-expanded={menuCasos ? 'true' : 'false'}
        onClick={function (e) {
          if (menuCasos) { setMenuCasos(null); return; }
          const bt = e.currentTarget;
          const rc0 = bt.getBoundingClientRect();
          if (rc0.bottom > window.innerHeight - 8 || rc0.top < 0) bt.scrollIntoView({ block: 'center' });
          setMenuCasos(bt.getBoundingClientRect());
        }}>
        <span>{textoCasosDe}</span><Icon.Chevron size={14} />
      </button>
  );
  const menuCasosDe = menuCasos && (
    <PopoverPR rect={menuCasos} etiqueta="De qué comunas salen los casos" onCerrar={function () { setMenuCasos(null); }}>
      <div className="ph-cd" role="radiogroup" aria-label="Casos de">
        {[['dia', zonaPlan, 'Las ' + delDia], ['mas', 'Con otras comunas', ''],
          ['vencidas', 'Todas las vencidas', ''], ['todas', 'Todas las comunas', '']].map(function (op) {
          const on = casosDe.modo === op[0];
          return (
            <button type="button" key={op[0]} role="radio" aria-checked={on ? 'true' : 'false'} aria-pressed={on ? 'true' : 'false'}
              className={'ph-mov-op ph-cd-op' + (on ? ' on' : '')}
              onClick={function () { if (!on) setCasosDe({ modo: op[0], extra: op[0] === 'mas' ? casosDe.extra : [] }); }}>
              <b>{op[1]}</b>{op[2] && <small>{op[2]}</small>}
            </button>
          );
        })}
        {casosDe.modo === 'mas' && (
          <div className="ph-cd-coms" aria-label="Otras comunas">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', 'RURAL'].map(function (c) {
              const delDiaC = comunasDiaPlan.indexOf(c) !== -1;
              const on = delDiaC || casosDe.extra.indexOf(c) !== -1;
              return (
                <button type="button" key={c} disabled={delDiaC} aria-pressed={on ? 'true' : 'false'}
                  title={delDiaC ? 'Es del día: siempre se incluye' : ''}
                  className={'ph-mov-op hora' + (on ? ' on' : '')}
                  onClick={function () {
                    const ex = casosDe.extra.indexOf(c) !== -1 ? casosDe.extra.filter(function (x) { return x !== c; }) : casosDe.extra.concat([c]);
                    ex.sort(function (a, b) { return (a === 'RURAL' ? 99 : +a) - (b === 'RURAL' ? 99 : +b); });
                    setCasosDe({ modo: 'mas', extra: ex });
                  }}><b>{etqComuna(c)}</b></button>
              );
            })}
          </div>
        )}
        <div className="ph-mov-pie"><span className="sp"></span>
          <button type="button" className="btn-accion btn-chico" onClick={function () { setMenuCasos(null); }}>Listo</button></div>
      </div>
    </PopoverPR>
  );
  // Filtros de estado e inspector (a la derecha de la barra).
  const insFiltro = (function () {
    const vistos = {};
    const out = [];
    inspectores.concat(filtroAg.inspector ? [filtroAg.inspector] : []).forEach(function (n) {
      const k = String(n || '').toUpperCase();
      if (k && !vistos[k]) { vistos[k] = true; out.push(n); }
    });
    return out;
  })();
  function irHoy() {
    if (modo === 'tabla') { anclarLista(''); return; }
    setDiaMesV(''); setDiaVer(hoyTxt);
    setLunes(lunesInspecciones(hoyD));
    if (recibeDia(hoyTxt)) setDiaPlan(hoyD);
    setMesRef({ anio: hoyD.getFullYear(), mes: hoyD.getMonth() });
  }

  return (
    <div className="ph-pantalla av ds">
      {cabecera}
      {/* Buscando, la barra (vista, fechas, filtros) no aplica a los resultados. */}
      {!buscando && <div className="ds-barra av-barra">
        {delMes.enlace}
        <SegPR etiqueta="Forma de ver" valor={modo} onCambio={function (m) { delMes.salir(null); setModo(m); }}
          opciones={[{ k: 'tabla', texto: 'Lista' }, { k: 'semana', texto: 'Semana' }, { k: 'mes', texto: 'Mes' }]} />
        {modo === 'semana' && _prNavPR(rangoSemana, function () { moverSemana(-1); }, function () { moverSemana(1); }, 'Semana')}
        {modo === 'mes' && _prNavPR(_auMayus(_AU_MESES[mesRef.mes]) + ' de ' + mesRef.anio, function () { moverMes(-1); }, function () { moverMes(1); }, 'Mes')}
        <button type="button" className="ds-btn ds-pc" onClick={irHoy}>Hoy</button>
        <span className="sp"></span>
        <select className="av-sel ds-pc" value={filtroAg.estado} onChange={function (e) { setFiltroAg({ estado: e.target.value }); }} aria-label="Filtrar por estado">
          <option value="">Estado: todos</option>
          {estadosFiltroAg.map(function (o) { return <option key={o[0]} value={o[0]}>{o[1]}</option>; })}
        </select>
        {overview && (
          <div className="ph-quienes ds-pc"><PersonFilter label="Filtrar por inspector" value={filtroAg.inspector}
            onChange={inspector => setFiltroAg({ inspector })}
            options={[{ key: '', text: 'Todos' }, ...insFiltro.map(name => ({ key: name, name }))]} /></div>
        )}
      </div>}
      {verFiltros && (
        <HojaAU titulo="Filtros" clase="ds ds-filtros" onCerrar={function () { setVerFiltros(false); }}>
          {overview && <fieldset><legend>Inspector</legend>
            {[''].concat(insFiltro).map(function (n) {
              return <label key={n || 'todos'} className="ds-op"><input type="radio" name="av-filtro-insp" checked={filtroAg.inspector === n} onChange={function () { setFiltroAg({ inspector: n }); }} />
                {n ? <><PersonDot name={n} />{nombrePropio(n)}</> : 'Todos'}</label>;
            })}</fieldset>}
          <fieldset><legend>Estado</legend>
            {[['', 'Todos']].concat(estadosFiltroAg).map(function (o) {
              return <label key={o[0] || 'todos'} className="ds-op"><input type="radio" name="av-filtro-est" checked={(filtroAg.estado || '') === o[0]} onChange={function () { setFiltroAg({ estado: o[0] }); }} />{o[1]}</label>;
            })}</fieldset>
          <div className="ds-pie">
            <button type="button" className="ds-btn suave" disabled={!nFiltrosAg} onClick={function () { setFiltroAg({ inspector: '', estado: '' }); }}>Quitar filtros</button>
            <button type="button" className="btn-principal" onClick={function () { setVerFiltros(false); }}>Listo</button>
          </div>
        </HojaAU>
      )}

      {otrosCasos}

      {/* Al borrar lo buscado, la vista vuelve tal cual. */}
      {!buscando && modo === 'tabla' && lista()}
      {programarDe && (
        <DecretarHoja fila={programarDe} visitas={d0} usuario={usuario} soloProgramar
          onCerrar={function () { setProgramarDe(null); }}
          onListo={function () { invalidarCache('visitas'); cargar(); }} />
      )}

      {!buscando && modo === 'semana' && semanaAv()}

      {!buscando && modo === 'mes' && (
        <MesGrillaPR etiqueta="Mes de visitas" semanas={mes} hoyTxt={hoyTxt} diaSel={diaMesV}
          onDia={function (f) { setDiaMesV(diaMesV === f ? '' : f); }}
          etiquetaDia={function (d) { return _prDiaCorto(d.fecha) + ': ' + [_prPlural(d.total, 'visita', 'visitas'), resumenDia(d.fecha, d.total)].join(', '); }}
          contenido={function (d) {
            const futuro = parsearFecha(d.fecha) >= hoyD;
            return (
              <React.Fragment>
                {(!d.habil || futuro) && <small className="av-md-c">{resumenDia(d.fecha, d.total)}</small>}
                {(d.bloqueos || []).map(function (b) { return <small key={b.id} className="av-md-b">{textoBloqueoDia(b)}</small>; })}
                {d.total > 0 && <small className="av-md-n">{_prPlural(d.total, 'visita', 'visitas')}</small>}
                <span className="av-md">
                  {d.items.slice(0, _PR_MES_MAX).map(function (it) {
                    const c = caseCardLines(it.f, {});
                    return (
                      <button type="button" key={it.f._idx} title={[c.label, c.title, c.place, nombrePila(c.owner)].filter(Boolean).join(' · ')}
                        onClick={function (e) { e.stopPropagation(); _prAbrirFicha(it.f); }}>
                        <EstadoAnillo estado={c.status} /><span>{c.title}</span><PersonDot name={c.owner} /></button>
                    );
                  })}
                  {d.items.length > _PR_MES_MAX && <small>{d.items.length - _PR_MES_MAX} más</small>}
                </span>
              </React.Fragment>
            );
          }}
          franja={diaMesV ? (
            <DiaFranjaPR fechaTxt={diaMesV} hoyTxt={hoyTxt} onCerrar={function () { setDiaMesV(''); }}
              resumen={[_avZona(zonaDelDia(diaMesV)), resumenDia(diaMesV, rowsDiaMesV.length)].filter(Boolean).join(' · ')}
              acciones={<React.Fragment>
                {etiquetasBloq(diaMesV)}
                {verPend && recibeDia(diaMesV) && <button type="button" className="btn-neutro" onClick={function () {
                  delMes.salir({ mes: mesRef, dia: diaMesV }); setFiltroAg({ estado: '' }); setModo('tabla'); setDiaPlan(parsearFecha(diaMesV)); setDiaAbierto(diaMesV); anclarLista(diaMesV); setDiaMesV('');
                }}>Agendar</button>}
                <button type="button" className="btn-neutro" onClick={function () { delMes.salir({ mes: mesRef, dia: diaMesV }); setDiaVer(diaMesV); irADia(diaMesV); }}>Ver la semana</button>
              </React.Fragment>}>
              {rowsDiaMesV.length > 0 && <ul className="av-dia">{rowsDiaMesV.map(renglon)}</ul>}
            </DiaFranjaPR>
          ) : null} />
      )}

      {menu && <MenuCeldaPR menu={menu} opciones={opcionesDe(menu)} onElegir={elegir} onCerrar={cerrarMenu} />}
      {panelMov && renderPanelMov()}
      {panelBloq && renderPanelBloq()}
      {!buscando && menuCasosDe}
      <div className={'ph-aviso' + (aviso ? ' on' : '') + (aviso && aviso.confirma ? ' conf' : '')} role="status" aria-live="polite">
        {aviso && <React.Fragment>
          {aviso.confirma ? (
            <span className="ph-conf">
              <b className="ph-conf-t">✓ {aviso.texto}</b>
              <span className="ph-conf-f">{aviso.confirma.fecha} · {aviso.confirma.hora}</span>
              <span>Inspector <b>{aviso.confirma.inspector}</b></span>
              <span className="ph-conf-caso">{[aviso.confirma.radicado ? 'Radicado ' + aviso.confirma.radicado : '',
                aviso.confirma.expediente ? 'Exp. ' + aviso.confirma.expediente : 'Sin expediente', aviso.confirma.direccion].filter(Boolean).join(' · ')}</span>
            </span>
          ) : <span>{aviso.texto}</span>}
          {aviso.deshacer && <button type="button" className="ph-enlace" title="Ctrl+Z" onClick={function () {
            const d = aviso.deshacer;
            pilaDeshacerRef.current = pilaDeshacerRef.current.filter(function (x) { return x !== d; });
            setAviso(null); d();
          }}>{aviso.deshacerTexto || 'Deshacer'}</button>}
          {aviso.reintentar && <button type="button" className="ph-enlace" onClick={function () { const r0 = aviso.reintentar; setAviso(null); r0(); }}>Reintentar</button>}
          <button type="button" className="ph-aviso-x" aria-label="Cerrar el aviso" onClick={function () { setAviso(null); }}><Icon.Close size={14} /></button>
        </React.Fragment>}
      </div>
    </div>
  );
}

window.HojaVisitas = HojaVisitas;
