// ═══════════════════════════════════════════════════════════════
// programacion.jsx — Programación (propuesta D «La hoja», 2026-12-01)
//
// Una pestaña con hojas, como un libro de Excel. Este paso trae la hoja
// Audiencias en tres modos con los mismos datos (decisión del usuario):
//   Tabla  → filas con filtros con nombre (Hoy, Esta semana, Cupos libres y,
//            para el admin, lo del Excel: Pedidas hoy, Por copiar, Por apartar).
//   Semana → al estilo Outlook pero compacta: solo las horas que tienen algo.
//   Mes    → resumen por día (citas, libres, por sustanciador); tocar un día
//            abre su semana.
// Paso 2: la hoja Visitas, en lectura (tabla, semana y mes con la zona y el máximo
// de la Agenda; cada fila abre la ficha). Editar en la celda es el paso 3.
// Desde 2026-12-09 reemplaza a las pantallas viejas (agenda.jsx y
// agenda-semana.jsx salieron del bundle).
//
// No tiene datos propios: AudienciasScreen (modo="hoja") le presta su carga,
// su copia local, sus acciones (copiar al Excel, apartar, liberar, decretar) y
// sus hojas (la de la cita, Días sin audiencias). Toda la lógica que se puede
// probar vive en utils.js (filasHojaAudiencias, semanaHojaAudiencias,
// mesHojaAudiencias, faltantesAudiencia, celdasFilaExcel, fraseHojaAudiencias;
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
// del bundle (2026-12-09); lo abre la Agenda de visitas.
function PanelReglasAgenda({ activos, cfg, onCerrar, onGuardado }) {
  // Quién recibe visitas se elige en Equipo desde 2026-12-16. Si nadie tiene
  // todavía esa casilla, las palabras clave guardadas siguen mandando y se
  // conservan al guardar el máximo.
  const conMarca = hayMarcaRecibeVisitas(activos);
  const [sel, setSel] = useStatePR(() => {
    const s = {};
    activos.forEach(i => { s[i.nombre] = esInspectorAgenda(i.nombre, cfg && cfg.inspectoresAgenda); });
    return s;
  });
  const [n, setN] = useStatePR((cfg && cfg.visitasPorInspector) || 3);
  const [busy, setBusy] = useStatePR(false);
  const [msg, setMsg] = useStatePR('');
  const ref = useRefPR(null);

  useEffectPR(() => {
    function onKey(e) { if (e.key === 'Escape') onCerrar(); }
    function onClick(e) {
      if (ref.current && !ref.current.contains(e.target) && !e.target.closest('[aria-expanded]')) onCerrar();
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onClick); };
  }, []);

  async function guardar() {
    const insp = conMarca
      ? ((cfg && cfg.inspectoresAgenda) || AGENDA_CONFIG_FABRICA.inspectoresAgenda)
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
        <button type="button" className="ag-bar-btn" onClick={guardar} disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
        <button type="button" className="vc-btn" onClick={onCerrar}>Cancelar</button>
      </div>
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
// 'Diciembre de 2026': renglón al cambiar de mes en la Lista.
function _prMesAnio(fechaTxt) {
  const d = parsearFecha(fechaTxt);
  if (!d) return '';
  const m = _AU_MESES[d.getMonth()];
  return m.charAt(0).toUpperCase() + m.slice(1) + ' de ' + d.getFullYear();
}
// 'Lun 05/04/2027': en «Todas» las filas cruzan meses y años, y «Lun 5» no basta.
function _prFechaCompleta(fechaTxt) {
  const d = parsearFecha(fechaTxt);
  return d ? _AU_DIAS_CORTO[d.getDay()] + ' ' + formatearFecha(d) : fechaTxt;
}

// Estado de un renglón con su punto y su palabra (el color solo no basta).
function _prEstado(r) {
  const t = { cita: ['cit', 'Citado'], inspeccion: ['insp', 'Inspección al lugar'], libre: ['libre', 'Libre'],
    bloqueado: ['bloq', 'Bloqueado'], apartar: ['apartar', 'Por apartar'], otro: ['bloq', ''] }[r.tipo] || ['bloq', ''];
  return <span className={'ph-est ' + t[0]}><i aria-hidden="true"></i>{t[1]}{r.tipo === 'bloqueado' && r.nota ? ' · ' + r.nota : ''}</span>;
}

// La visita del renglón: la que trae (cita a mano, inspección) o la del cupo.
function _prFilaDe(r, filas) {
  if (r.fila) return r.fila;
  return r.cupo ? visitaDeCitaAudiencias(filas, r.cupo) : null;
}

// Quejoso y accionado, como el Excel del despacho (2026-12-03, decisión del
// usuario; la cédula no hace falta en la tabla). Quejoso = denunciante de la
// visita; accionado = el citado (presunto infractor), sin la «- C.C. …». Los
// nombres con el mismo formato, sin MAYÚSCULAS (nombrePropio, utils.js).
function _prQuejoso(fila) {
  const q = nombrePropio((fila && (fila['DENUNCIANTE/REMITENTE'] || fila['DENUNCIANTE'])) || '');
  return q || <span className="ph-gris">—</span>;
}
function _prAccionado(r) {
  const a = nombrePropio(String(r.citado || '').replace(/\s*-\s*C\.?\s*C\.?.*$/i, ''));
  return a || <span className="ph-gris">—</span>;
}

// Una cita anotada en la visita (sin cupo) para abrir el panel de la cita:
// los mismos datos que una del bloque, sin sustanciador y sin liberar ni
// reprogramar (no hay cupo que mover).
function _prCitaDeVisita(r, fila) {
  const caso = r.caso || {};
  return { idCupo: 'visita-' + ((fila && fila['ID_VISITA']) || caso.radicado || caso.ordenPolicia || ''),
    fecha: r.fecha, hora: r.hora, sustanciador: '', estado: 'RESERVADO', radicado: caso.radicado || '',
    ordenPolicia: caso.ordenPolicia || '', expediente: caso.expediente || '', citado: r.citado || '',
    direccion: r.direccion || '', reservadoPor: '', manual: true, sinVisita: !fila };
}

function _prPrimerNombre(n) { return titleCaseNombre(String(n || '').trim().split(/\s+/)[0] || ''); }

// Observación de una audiencia, escrita en la misma tabla (2026-12-03,
// decisión del usuario: la columna Observaciones del Excel pasa a la app).
// Admin y supervisores escriben (Enter guarda, Mayús+Enter salta de renglón,
// Esc cancela, salir de la casilla guarda); los demás solo la leen. El clic
// y las teclas no llegan a la fila (que abriría la cita).
function ObsCeldaPR({ id, radicado, valor, puede, onGuardado }) {
  const [editando, setEditando] = useStatePR(false);
  const [texto, setTexto] = useStatePR('');
  const [guardando, setGuardando] = useStatePR(false);
  const cancelarRef = useRefPR(false);
  const actual = String((valor && valor.texto) || '');
  if (!puede || !id) return actual ? <span className="ph-obs">{actual}</span> : <span className="ph-gris">—</span>;
  async function guardar() {
    setEditando(false);
    if (cancelarRef.current) { cancelarRef.current = false; return; }
    const t = texto.trim();
    if (t === actual.trim()) return;
    setGuardando(true);
    try {
      const r = await guardarObservacionAudiencia(id, t, radicado);
      onGuardado(id, (r && r.observacion) || (t ? { texto: t, por: '', en: '' } : null));
    } catch (e) {
      await appAlert('No se guardó la observación: ' + ((e && e.message) || e), { tono: 'error' });
    }
    setGuardando(false);
  }
  if (editando) {
    return (
      <textarea className="ph-obs-ed" autoFocus rows={2} maxLength={1000} value={texto} aria-label="Observación de la audiencia"
        onClick={function (e) { e.stopPropagation(); }}
        onKeyDown={function (e) {
          e.stopPropagation();
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); }
          else if (e.key === 'Escape') { e.preventDefault(); cancelarRef.current = true; e.currentTarget.blur(); }
        }}
        onChange={function (e) { setTexto(e.target.value); }} onBlur={guardar} />
    );
  }
  return (
    <button type="button" className={'ph-obs-btn' + (actual ? '' : ' vacia')}
      title={valor && valor.por ? 'Escribió ' + nombrePropio(valor.por) + (valor.en ? ' · ' + valor.en : '') : 'Escribir una observación'}
      onClick={function (e) { e.stopPropagation(); setTexto(actual); setEditando(true); }}
      onKeyDown={function (e) { e.stopPropagation(); }}>
      {guardando ? 'Guardando…' : (actual || 'Escribir…')}
    </button>
  );
}

// ── Tabla ──────────────────────────────────────────────────────
// La tabla completa de la hoja Audiencias (2026-12-02/03, decisiones del
// usuario): Fecha · Hora · Sustanciador · Quejoso · Accionado · Caso ·
// Dirección · Observaciones, sin desplazamiento de lado (anchos fijos que
// parten el texto; en el celular cada fila es una tarjeta). La inspección al
// lugar va en «Sustanciador», con quien la hace. `hoyTxt` resalta las filas de
// hoy, `porDias` raya al cambiar de día, `anclaIdx` es la fila a la que lleva
// «Hoy» y `cajaRef` la caja con su propio desplazamiento.
function TablaHojaAU({ rows, filas, onAbrir, puedeAbrir, vacio, hoyTxt, porDias, anclaIdx, cajaRef, onToco,
  observaciones, puedeObs, onObsGuardada, sinFecha }) {
  if (!rows.length) return <p className="ph-vacio">{vacio}</p>;
  return (
    <div className={'ph-hoja' + (cajaRef ? ' ph-caja' : '')} ref={cajaRef || undefined}
      onWheel={onToco} onTouchStart={onToco} onPointerDown={onToco} onKeyDown={onToco}>
      <table className={'ph-tabla ph-aud' + (sinFecha ? ' sin-fecha' : '')}>
        <colgroup>
          {!sinFecha && <col className="pa-c-fecha" />}<col className="pa-c-hora" /><col className="pa-c-sus" /><col className="pa-c-quejoso" />
          <col className="pa-c-acc" /><col className="pa-c-caso" /><col className="pa-c-dir" /><col className="pa-c-obs" />
        </colgroup>
        <thead><tr>
          {!sinFecha && <th>Fecha</th>}<th>Hora</th><th>Sustanciador</th><th className="pa-quejoso">Quejoso</th><th className="pa-acc">Accionado</th><th>Caso</th><th className="pa-dir">Dirección</th><th>Observaciones</th>
        </tr></thead>
        <tbody>
          {rows.map(function (r, i) {
            const fila = _prFilaDe(r, filas);
            const abrible = puedeAbrir(r);
            const abrir = function () { onAbrir(r, fila); };
            const esHoy = !!hoyTxt && r.fecha === hoyTxt;
            const iniDia = !!porDias && i > 0 && rows[i - 1].fecha !== r.fecha;
            const clase = [abrible ? 'ph-abrible' : '', esHoy ? 'ph-hoy-fila' : '', iniDia ? 'ph-dia-ini' : ''].filter(Boolean).join(' ');
            const idObs = idObservacionHoja(r, fila);
            const insp = r.tipo === 'inspeccion';
            return (
              <tr key={i} className={clase} tabIndex={abrible ? 0 : undefined} data-ancla={i === anclaIdx ? 'hoy' : undefined}
                onClick={abrible ? abrir : undefined}
                onKeyDown={abrible ? function (e) { if (e.key === 'Enter') { e.preventDefault(); abrir(); } } : undefined}>
                {!sinFecha && <td className="ph-fecha pa-fecha">{_prFechaCompleta(r.fecha)}{esHoy && <span className="ph-hoy">Hoy</span>}</td>}
                <td className="ph-hora pa-hora">{r.hora ? horaBonitaAudiencias(r.hora) : '—'}</td>
                <td className="pa-sus" data-l="Sustanciador">
                  {insp
                    ? <span className="ph-sus-insp">Inspección al lugar{r.inspector ? <small> · {_prPrimerNombre(r.inspector)}</small> : null}</span>
                    : r.sustanciador ? nombrePropio(r.sustanciador) : <span className="ph-falta">Por asignar en el Excel</span>}
                </td>
                <td className="pa-quejoso" data-l="Quejoso">{_prQuejoso(fila)}</td>
                <td className="pa-acc" data-l="Accionado">{insp ? <span className="ph-gris">—</span> : _prAccionado(r)}</td>
                <td className="ph-caso-td pa-caso" data-l="Caso"><CasoPR f={fila} extra={r.caso} /></td>
                <td className="ph-dir pa-dir" data-l="Dirección">{r.direccion}</td>
                <td className="pa-obs" data-l="Observaciones">
                  <ObsCeldaPR id={idObs} radicado={(fila && fila['RADICADO']) || (r.caso && r.caso.radicado) || ''}
                    valor={idObs ? observaciones[idObs] : null} puede={puedeObs} onGuardado={onObsGuardada} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Semana: Outlook, pero solo con las horas que tienen algo ──────
function _prBloque(r, onAbrir, puedeAbrir, filas) {
  const nombreSus = r.sustanciador ? _prPrimerNombre(r.sustanciador) : '';
  const horaExtra = r.minutos != null && r.minutos % 60 ? horaBonitaAudiencias(r.hora) + ' · ' : '';
  if (r.tipo === 'cita' || r.tipo === 'inspeccion') {
    const abrible = puedeAbrir(r);
    const titulo = r.tipo === 'inspeccion' ? 'Inspección al lugar' : (r.citado || '');
    // Con la visita (que ya trae el expediente del caso) el caso se ve igual que en la tabla.
    const etq = casoHoja(_prFilaDe(r, filas || []), r.caso).etiqueta;
    return (
      <button type="button" className={'ph-bq ' + (r.tipo === 'inspeccion' ? 'insp' : 'cita')} disabled={!abrible}
        onClick={abrible ? function () { onAbrir(r); } : undefined}>
        <b>{horaExtra}{titulo || _auCaso(r.caso || {})}</b>
        <span>{r.tipo === 'inspeccion'
          ? [r.direccion, r.inspector ? _prPrimerNombre(r.inspector) : ''].filter(Boolean).join(' · ')
          : (nombreSus ? 'ante ' + nombreSus : 'sustanciador por asignar')}</span>
        {etq && <small className="ph-bq-caso">{etq}</small>}
      </button>
    );
  }
  const txt = { libre: 'Libre', bloqueado: 'Bloqueado', apartar: 'Por apartar' }[r.tipo] || '';
  return <span className={'ph-bq ' + r.tipo}>{txt}{nombreSus ? ' · ' + nombreSus : ''}{r.tipo === 'bloqueado' && r.nota ? ' · ' + r.nota : ''}</span>;
}

function SemanaHojaAU({ semana, hoyTxt, onAbrir, puedeAbrir, filas, soloInsp }) {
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
                    {items.map(function (r, i) { return <React.Fragment key={i}>{_prBloque(r, onAbrir, puedeAbrir, filas)}</React.Fragment>; })}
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
                {d.sinHora.map(function (r, i) { return <React.Fragment key={i}>{_prBloque(r, onAbrir, puedeAbrir, filas)}</React.Fragment>; })}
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
    const dias = Array.prototype.slice.call(grillaRef.current.querySelectorAll('.ph-mes-d'));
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
                    <button type="button" key={d.fecha} role="gridcell" aria-label={etiquetaDia(d)}
                      aria-expanded={sel ? 'true' : 'false'} aria-controls={sel ? 'ph-dia-fr' : undefined}
                      className={'ph-mes-d' + (k === 0 ? ' ini' : '') + (d.fuera ? ' fuera' : '') + (hoy ? ' hoy' : '') + (sel ? ' sel' : '')}
                      onClick={function () { onDia(d.fecha); }}>
                      <span className="ph-mes-n">{d.dia}{hoy && <span className="ph-hoy">Hoy</span>}</span>
                      {contenido(d)}
                    </button>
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
function _prHoraCorta(h) { return horaBonitaAudiencias(h).replace(/\s*[ap]\.\s*m\.\s*$/i, ''); }
// Renglones del día en la celda del Mes (2026-12-03, decisión del usuario):
// hasta 3, «hora · caso · quién» (el expediente o, sin él, el radicado; el
// sustanciador en la cita, el inspector en la inspección) y «+ N más».
const _PR_MES_MAX = 3;

function MesHojaAU({ mes, filas, hoyTxt, diaSel, onDia, soloInsp, franja }) {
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
                {items.slice(0, _PR_MES_MAX).map(function (r, i) {
                  const insp = r.tipo === 'inspeccion';
                  const caso = casoHoja(_prFilaDe(r, filas || []), r.caso).arriba;
                  const quien = insp ? (r.inspector ? _prPrimerNombre(r.inspector) : '') : (r.sustanciador ? _prPrimerNombre(r.sustanciador) : 'Por asignar');
                  const txt = [caso, quien].filter(Boolean).join(' · ');
                  return (
                    <span key={i} className={'ph-mes-e ' + (insp ? 'insp' : 'cita')}
                      title={(r.hora ? horaBonitaAudiencias(r.hora) + ' · ' : '') + (insp ? 'Inspección al lugar · ' : 'Audiencia · ') + txt}>
                      {r.hora && <b>{_prHoraCorta(r.hora)}</b>}{txt}
                    </span>
                  );
                })}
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
              {d.inspecciones > 0 && <span className="ph-mes-l insp">{_prPlural(d.inspecciones, 'inspección', 'inspecciones')}</span>}
            </span>
            {d.libres > 0 && <span className="ph-mes-l libre">{_prPlural(d.libres, 'libre', 'libres')}</span>}
            {d.bloqueados > 0 && <span className="ph-mes-l bloq">{_prPlural(d.bloqueados, 'bloqueado', 'bloqueados')}</span>}
            {/* Con el filtro de inspecciones, «Sin cupos cargados» no dice nada: solo el festivo. */}
            {nada && !d.fuera && (d.festivo || (d.sinCupos && !soloInsp)) && (
              <span className="ph-mes-l desp">{d.festivo ? 'Festivo' : d.delDespacho ? 'Del despacho' : 'Sin cupos cargados'}</span>
            )}
          </React.Fragment>
        );
      }} />
  );
}

// ── La hoja Audiencias ─────────────────────────────────────────
function HojaAudiencias(p) {
  const { usuario, canManageSlots, esSup, yo, datos, filas: filasProp, hoyTxt, sustanciadores, completadas, pegadas, copiadasLocal,
    pendientes, ocupado, sinConexion, clicableCita, onAbrirCita, onCopiarFila, onMarcarCopiadas, copiadoApartar, onCopiarApartar,
    onConfirmarApartar, onNovedades, onNavegar, onHoja, cuposEl, onPedirCita } = p;
  const canComment = puede('observaciones', usuario);
  const overview = veTodasLasVisitas(usuario);
  const soySus = overview && esSup && sustanciadores.some(function (s) { return s.norm === yo; });
  // Cada visita con el expediente del caso si ella no lo tiene (decisión del usuario 2026-12-02).
  const filas = useMemoPR(function () {
    // Las citas antiguas se reconstruyen en el cliente a partir de BD VISITAS.
    const rows = overview ? filasProp : filasProp.filter(f => _esVisitaDe(f, usuario.usuario));
    return conExpedienteDelCaso(rows);
  }, [filasProp, overview, usuario.usuario]);
  const [modo, setModoSt] = useStatePR(function () { return _prLeerModo('audiencias'); });
  // «agenda»: la tabla completa; el resto son las del Excel y «cupos».
  const [vista, setVista] = useStatePR('agenda');
  // Filtro por sustanciador (2026-12-03): '' todos · su nombre · 'INSP' inspecciones
  // al lugar. La sustanciadora entra con las suyas, como antes con «Mías».
  const [filtroSus, setFiltroSus] = useStatePR(soySus ? yo : '');
  // Observaciones escritas en esta pantalla, hasta que la recarga las traiga.
  const [obsLocal, setObsLocal] = useStatePR({});
  const [q, setQ] = useStatePR('');
  const [lunes, setLunes] = useStatePR(function () { return _auSemanaInicial().lunes; });
  const [mesRef, setMesRef] = useStatePR(function () { const h = _auHoy(); return { anio: h.getFullYear(), mes: h.getMonth() }; });
  // El día abierto en el Mes ('' = ninguno).
  const [diaMes, setDiaMes] = useStatePR('');
  // La tabla completa vive en una caja con su propio desplazamiento (la
  // cabecera queda fija); al entrar se coloca en hoy y se queda en hoy hasta
  // que la persona la mueve (`tocoRef`).
  const cajaRef = useRefPR(null);
  const tocoRef = useRefPR(false);

  function setModo(m) {
    setModoSt(m);
    try { sessionStorage.setItem(_PR_MODO_KEY.audiencias, m); } catch (e) { /* sin sessionStorage: solo esta vez */ }
  }

  const cupos = datos.cupos || [];
  const soloInsp = filtroSus === 'INSP';
  const sus = soloInsp ? '' : filtroSus;
  const mias = soySus && filtroSus === yo;
  const dias = useMemoPR(function () { return diasSemanaHoja(lunes); }, [lunes]);
  const rowsHoy = useMemoPR(function () { return filasHojaAudiencias(filas, cupos, [hoyTxt], { sustanciador: sus, q: q }); }, [filas, cupos, hoyTxt, sus, q]);
  // Semana y Mes cumplen el mismo filtro que la Tabla (también «Inspecciones al lugar»).
  const semana = useMemoPR(function () { return semanaHojaAudiencias(filas, cupos, dias, { sustanciador: sus, soloInspecciones: soloInsp }); },
    [filas, cupos, dias, sus, soloInsp]);
  const mes = useMemoPR(function () { return mesHojaAudiencias(filas, cupos, mesRef.anio, mesRef.mes, { sustanciador: sus, soloInspecciones: soloInsp }); },
    [filas, cupos, mesRef, sus, soloInsp]);
  // Lo del día abierto en el Mes: citas e inspecciones (con el mismo filtro) y,
  // para el admin, los cupos que no son cita.
  const rowsDiaMes = useMemoPR(function () {
    return diaMes ? filasHojaAudiencias(filas, cupos, [diaMes], { sustanciador: sus, soloInspecciones: soloInsp, conCupos: canManageSlots }) : [];
  }, [filas, cupos, diaMes, sus, soloInsp, canManageSlots]);
  // La tabla completa, como el Excel (2026-12-02): todas las audiencias e
  // inspecciones, de la más vieja a la más nueva; el buscador la filtra entera.
  const rowsAgenda = useMemoPR(function () { return tablaHojaAudiencias(filas, cupos, { sustanciador: sus, q: q, soloInspecciones: soloInsp }); },
    [filas, cupos, sus, q, soloInsp]);
  const observaciones = useMemoPR(function () { return Object.assign({}, datos.observaciones || {}, obsLocal); }, [datos, obsLocal]);
  const anclaIdx = indiceHoyHojaAudiencias(rowsAgenda, hoyTxt);
  const enAgenda = modo === 'tabla' && vista === 'agenda';
  // «Hoy»: la primera fila de hoy (o del siguiente día con algo) justo bajo la
  // cabecera; si todo es pasado, el final.
  function irHoy() {
    tocoRef.current = false;
    const el = cajaRef.current;
    if (!el) return;
    const tr = el.querySelector('tr[data-ancla="hoy"]');
    if (!tr) { el.scrollTop = el.scrollHeight; return; }
    const th = el.querySelector('thead');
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
      const abajo = (nav && nav.offsetParent ? nav.offsetHeight : 0) + 16;
      el.style.maxHeight = Math.max(320, Math.floor(window.innerHeight - el.getBoundingClientRect().top - abajo)) + 'px';
    }
    medir();
    window.addEventListener('resize', medir);
    return function () { window.removeEventListener('resize', medir); };
  }, [conCaja, vista, rowsAgenda.length > 0, completadas.length > 0]);
  // Al entrar y cada vez que cambian las filas, otra vez en hoy, mientras la
  // persona no haya movido la tabla: las visitas llegan después que los cupos
  // y agregan filas encima de hoy (sin esto, «hoy» quedaba unas filas más
  // abajo; medido). Quien ya está leyendo otra parte no pierde su sitio.
  useEffectPR(function () {
    if (!enAgenda || !rowsAgenda.length || q.trim() || tocoRef.current) return undefined;
    irHoy();
    // La letra y el alto de las filas terminan de acomodarse un instante después.
    const t = setTimeout(function () { if (!tocoRef.current) irHoy(); }, 300);
    return function () { clearTimeout(t); };
  }, [enAgenda, rowsAgenda]);
  // Buscando, los resultados desde arriba; al borrar la búsqueda, otra vez en hoy.
  useEffectPR(function () {
    if (!enAgenda || !cajaRef.current) return;
    if (q.trim()) cajaRef.current.scrollTop = 0; else irHoy();
  }, [q]);

  const excel = useMemoPR(function () {
    return pendientesExcelAudiencias(completadas, cupos, pegadas, copiadasLocal);
  }, [completadas, cupos, pegadas, copiadasLocal]);
  const { sinCopiar, porApartar } = excel;
  // La tabla del Excel (2026-12-02, decisión del usuario): todas las citaciones
  // de visitas completadas en una sola tabla, en su orden; copiar cambia el
  // estado de la fila (Por copiar → Copiada) sin sacarla, con «Copiar otra
  // vez». «Cambiaron tras copiar» es un estado más de la fila. El buscador la filtra.
  const filasExcel = completadas.filter(function (r) {
    return coincideTextoAudiencias([r.citado, r.radicado, r.ordenPolicia, r.expediente, r.direccion, r.sustanciador, r.fecha], q);
  });
  const pedidas = canManageSlots ? _auPedidasTodas(cupos, pendientes, hoyTxt) : [];

  const buscando = !!q.trim();
  // Pedir cita para un caso buscado (2026-12-10, decisión del usuario): lo
  // escrito se busca en toda la base como en «Nueva visita» (radicado,
  // reiterado, expediente, orden o dirección). «Pedir cita» avisa si ya tiene.
  // Solo cuando la búsqueda no encontró audiencias: con resultados, la lista
  // es la respuesta; la oferta vive en el vacío de la tabla.
  const casosPedir = useMemoPR(function () {
    return onPedirCita && q.trim().length >= 3 && modo === 'tabla' && vista === 'agenda' && !rowsAgenda.length
      ? buscarCasos(filas, q.trim()).casos : [];
  }, [filas, q, modo, vista, rowsAgenda.length, onPedirCita]);
  // C1: «Hay cupos solo hasta el …», con la regla del riel de Audiencias
  // (quedanCupos): solo el admin y solo si quedan menos de 30 días hábiles.
  const cuposHasta = (function () {
    if (!canManageSlots || !datos.ultimaFechaConCupo) return '';
    const n = diasHabilesHasta(parsearFecha(datos.ultimaFechaConCupo));
    return n != null && n < 30 ? datos.ultimaFechaConCupo : '';
  })();
  const frase = fraseHojaAudiencias({ hoy: rowsHoy.filter(function (r) { return r.tipo === 'cita'; }).length,
    mias: mias, esAdmin: canManageSlots, cuposHasta: cuposHasta });

  // Toda cita abre su panel (decretar inspección, nueva audiencia, documentos):
  // también la anotada en la visita (2026-12-03). La inspección abre su ficha.
  function puedeAbrir(r) {
    if (r.cupo) return clicableCita(r.cupo);
    if (r.tipo === 'cita') return overview || canManageSlots || puede('inspecciones', usuario);
    return !!(r.fila && window.abrirVisitaDetail);
  }
  function abrir(r, fila) {
    if (r.cupo) onAbrirCita(r.cupo);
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

  // Al completar la última tarea se conserva la lista abierta para revisarla.
  const vistasExcel = canManageSlots ? [
    { k: 'copiar', texto: 'Por copiar', n: excel.nCopiar || null, titulo: 'Citaciones de visitas completadas para pegar en el Excel' },
    { k: 'apartar', texto: 'Por apartar', n: porApartar.length || null, titulo: 'Cupos nuevos por apartar en el Excel' },
    { k: 'pedidas', texto: 'Pedidas hoy', n: pedidas.length || null, titulo: 'Citas que pidieron hoy los inspectores' }
  ] : [];
  const enExcel = modo === 'tabla' && vistasExcel.some(function (v) { return v.k === vista; });
  const conSemanaNav = modo === 'semana';

  // La franja del día en el Mes: los renglones de la Tabla (sin la fecha) y,
  // para el admin, los cupos libres, bloqueados y por apartar en una línea.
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
      : dMes && dMes.sinCupos && !nCitas ? (dMes.delDespacho ? 'Día del despacho: aquí solo salen las citas anotadas en las visitas, y no hay ninguna.' : 'Sin cupos cargados ni citas este día.')
      : 'Este día no hay audiencias.';
    const libres = cuposDe('libre'), bloq = cuposDe('bloqueado'), apartar = cuposDe('apartar');
    return (
      <DiaFranjaPR fechaTxt={diaMes} hoyTxt={hoyTxt} resumen={resumen} onCerrar={function () { setDiaMes(''); }}
        acciones={<button type="button" className="ph-enlace-osc" onClick={function () { irADia(diaMes); }}>Ver la semana</button>}>
        <TablaHojaAU rows={citas} filas={filas} onAbrir={abrir} puedeAbrir={puedeAbrir} sinFecha
          observaciones={observaciones} puedeObs={canComment} onObsGuardada={obsGuardada} vacio={vacio} />
        {(libres.length > 0 || bloq.length > 0 || apartar.length > 0) && (
          <p className="ph-dia-fr-cupos">
            {libres.length > 0 && <span><b className="libre">{_prPlural(libres.length, 'cupo libre', 'cupos libres')}:</b> {lista(libres)}</span>}
            {bloq.length > 0 && <span><b>{_prPlural(bloq.length, 'bloqueado', 'bloqueados')}:</b> {lista(bloq)}</span>}
            {apartar.length > 0 && <span><b className="apartar">Por apartar en el Excel:</b> {lista(apartar)}</span>}
          </p>
        )}
      </DiaFranjaPR>
    );
  })();

  return (
    <div className="ph-pantalla">
      <header className="ph-cab">
        <h1>Audiencias</h1>
        <span className="sp"></span>
        <input className="ph-buscar" type="search" value={q} onChange={function (e) { setQ(e.target.value); }}
          placeholder="Buscar citado, radicado, expediente o dirección" aria-label="Buscar en las audiencias" />
        {onNovedades && (
          <button type="button" className="btn-neutro btn-chico" aria-haspopup="dialog" onClick={onNovedades}>Días sin audiencias</button>
        )}

      </header>
      <p className="ph-frase">{frase}{sinConexion ? ' Sin conexión: se ve la copia guardada.' : ''}</p>

      <HojasFilaPR hoja="audiencias" modo={modo} setModo={setModo} />

      <div className="ph-barra">
        {modo === 'tabla' && vista !== 'agenda' && (
          <button type="button" className="btn-neutro btn-chico" onClick={function () { setVista('agenda'); }}>Volver a la agenda</button>
        )}
        {conSemanaNav && nav(rangoSemana, function () { moverSemana(-1); }, function () { moverSemana(1); }, 'Semana')}
        {modo === 'mes' && nav(mesTxt, function () { moverMes(-1); }, function () { moverMes(1); }, 'Mes')}
        {enAgenda && rowsAgenda.length > 0 && (
          <button type="button" className="btn-neutro btn-chico" onClick={irHoy} title="Ir a las audiencias de hoy">Hoy</button>
        )}
        {overview && sustanciadores.length > 0 && !enExcel && vista !== 'cupos' && (
          <SegPR etiqueta="Sustanciador" valor={filtroSus} onCambio={setFiltroSus}
            opciones={[{ k: '', texto: 'Todos' }].concat(sustanciadores.map(function (x) {
              return { k: x.norm, texto: nombrePropio(String(x.nombre || '').split(' ')[0]) };
            })).concat([{ k: 'INSP', texto: 'Inspecciones al lugar' }])} />
        )}
        <span className="sp"></span>
        {canManageSlots && (
          <button type="button" className={excel.total ? 'btn-principal ph-excel-btn' : 'btn-neutro ph-excel-btn'}
            aria-expanded={enExcel} onClick={function () {
              if (modo !== 'tabla') setModo('tabla');
              setVista(enExcel ? 'agenda' : excel.vistaInicial);
            }}>
            {excel.total ? 'Excel · ' + _prPlural(excel.total, 'pendiente', 'pendientes') : 'Excel'}</button>
        )}
        {cuposEl && (
          <button type="button" className={'btn-neutro btn-chico ph-cupos-btn' + (modo === 'tabla' && vista === 'cupos' ? ' on' : '')}
            aria-pressed={modo === 'tabla' && vista === 'cupos' ? 'true' : 'false'}
            onClick={function () { if (modo !== 'tabla') setModo('tabla'); setVista(vista === 'cupos' && modo === 'tabla' ? 'agenda' : 'cupos'); }}>
            {canManageSlots ? 'Administrar cupos' : 'Cupos'}</button>
        )}
      </div>

      {enExcel && (
        <div className="ph-vistas-excel">
          <SegPR etiqueta="Excel" valor={vista} onCambio={setVista} opciones={vistasExcel} />
        </div>
      )}

      {/* La búsqueda no encontró audiencias pero hay casos con ese texto
          (2026-12-10, decisión del usuario): el vacío de la tabla es el
          único sitio que ofrece pedirles la cita. */}
      {casosPedir.length > 0 && enAgenda && (
        <div className="ph-vacio ph-vacio-pedir">
          <p>Ninguna audiencia con «{q.trim()}».</p>
          <div className="ph-pedir-caso" role="region" aria-label="Pedir cita para un caso">
            <span className="ph-gris">Pedir cita para:</span>
            {casosPedir.slice(0, 3).map(function (c) {
              const caso = casoDeVisitaAudiencias(c.ultima);
              return (
                <button type="button" key={c.clave} className="btn-neutro btn-chico" aria-haspopup="dialog"
                  title={'Pedir cita para ' + c.radicado + (caso.direccion ? ' · ' + caso.direccion : '')}
                  onClick={function () { onPedirCita(caso); }}>
                  {c.radicado}{caso.direccion ? <small> · {caso.direccion}</small> : null}</button>
              );
            })}
            {casosPedir.length > 3 && <span className="ph-gris">y {casosPedir.length - 3} más: escribe el radicado completo</span>}
          </div>
        </div>
      )}
      {enAgenda && !casosPedir.length && (
        <TablaHojaAU rows={rowsAgenda} filas={filas} onAbrir={abrir} puedeAbrir={puedeAbrir}
          observaciones={observaciones} puedeObs={canComment} onObsGuardada={obsGuardada}
          hoyTxt={hoyTxt} porDias anclaIdx={anclaIdx} cajaRef={cajaRef}
          onToco={function () { tocoRef.current = true; }}
          vacio={buscando ? 'Nada coincide con «' + q.trim() + '».' : (soySus && mias ? 'No tienes audiencias.' : 'No hay audiencias.')} />
      )}
      {enExcel && vista === 'pedidas' && (
        pedidas.length
          ? <div className="ph-hoja ph-lista"><AuPedidasRenglones items={pedidas} usuario={usuario} yo={yo} clicableCita={clicableCita} onAbrirCita={onAbrirCita} /></div>
          : <p className="ph-vacio">Hoy no se han pedido citas.</p>
      )}
      {enExcel && vista === 'copiar' && (
        <React.Fragment>
          {/* Las que ya están en el Excel (la app no lo sabía): se marcan de una vez. */}
          {sinCopiar.length > 0 && onMarcarCopiadas && (
            <p className="ph-meta">
              {sinCopiar.length === 1 ? '¿La citación nueva ya está en el Excel?' : '¿Las citaciones nuevas ya están en el Excel?'}{' '}
              <button type="button" className="ph-enlace-osc ph-copiar" disabled={ocupado} onClick={function () { onMarcarCopiadas(sinCopiar); }}>
                {sinCopiar.length === 1 ? 'Marcarla como copiada' : 'Marcar las ' + sinCopiar.length + ' como copiadas'}</button>
            </p>
          )}
          {filasExcel.length ? (
            <div className="ph-hoja ph-caja" ref={cajaRef}>
              <table className="ph-tabla ph-excel">
                <caption className="ph-cap">Las mismas columnas y el mismo orden del Excel del despacho: se pega desde la columna A. «NUEVO» = el caso aún no tiene expediente. Se copian de a una; al copiarla, la fila queda «Copiada». Si cambió después de copiarla, lo que cambió va marcado con lo de antes debajo.</caption>
                <thead><tr><th>Estado</th><th>Audiencia</th><th><span className="sr-only">Copiar</span></th>{COLUMNAS_EXCEL_AUDIENCIAS.map(function (c) { return <th key={c}>{c}</th>; })}</tr></thead>
                <tbody>
                  {filasExcel.map(function (r) {
                    const m = excel.marcas[r.idCupo];
                    const antes = filaCopiadaAntes(r, m);
                    const est = antes ? 'cambio' : m ? 'copiada' : 'pendiente';
                    const c = celdasFilaExcel(r.filaTSV);
                    const ch = {};
                    if (antes) cambiosFilaExcel(antes, r.filaTSV).forEach(function (x) { ch[x.i] = x; });
                    const quien = m && m.por ? ' · ' + _prPrimerNombre(m.por) : '';
                    return (
                      <tr key={r.idCupo} className={est === 'cambio' ? 'ph-cambio' : est === 'copiada' ? 'ph-copiada-fila' : ''}>
                        <td className="ph-est-excel">
                          {est === 'pendiente' && <b>Por copiar</b>}
                          {est === 'copiada' && <span className="ph-est ok"><i aria-hidden="true"></i>Copiada</span>}
                          {est === 'cambio' && <b className="ph-falta">Cambió después de copiar</b>}
                          {m && <small className="ph-cambio-en">{est === 'cambio' ? 'Copiada ' : ''}{m.en || ''}{quien}</small>}
                        </td>
                        {/* Lo que el admin necesita para saber en qué día del Excel pegarla
                            (2026-12-03, decisión del usuario): día, hora y sustanciador, a la
                            vista. Las columnas del Excel siguen igual a la derecha. */}
                        <td className="ph-aud-excel">
                          <b>{c[5] ? _prFechaCompleta(c[5]) : '—'}</b>
                          <span>{c[6] ? horaBonitaAudiencias(c[6]) : 'Sin hora'}</span>
                          {c[7] ? <span>{nombrePropio(c[7])}</span> : <span className="ph-falta">Por asignar en el Excel</span>}
                        </td>
                        {/* Lo copiado lleva un enlace, no un botón: así resalta lo que falta. */}
                        <td><button type="button" className={est === 'copiada' ? 'ph-enlace-osc ph-copiar' : 'btn-neutro btn-chico ph-copiar'}
                          onClick={function () { onCopiarFila(r); }}>
                          {est === 'pendiente' ? 'Copiar' : est === 'cambio' ? 'Copiar corregida' : 'Copiar otra vez'}</button></td>
                        {c.map(function (v, i) {
                          return (
                            <td key={i} className={ch[i] ? 'ph-cambio-celda' : ''}>
                              {i === 7 && !v ? <span className="ph-falta">Por asignar en el Excel</span> : (v || <span className="ph-gris">—</span>)}
                              {ch[i] && <small className="ph-cambio-antes">Antes: {ch[i].antes || 'vacío'}</small>}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <p className="ph-vacio">{buscando ? 'Nada coincide con «' + q.trim() + '».' : 'No hay citaciones de visitas completadas.'}</p>}
        </React.Fragment>
      )}
      {modo === 'tabla' && vista === 'cupos' && cuposEl && <div className="ph-cupos">{cuposEl}</div>}
      {enExcel && vista === 'apartar' && (
        porApartar.length ? (
          <div className="ph-hoja">
            <table className="ph-tabla">
              <thead><tr><th>Fecha</th><th>Hora</th><th>Sustanciador</th><th>Estado</th></tr></thead>
              <tbody>{porApartar.map(function (c) {
                return <tr key={c.idCupo}><td>{_prDiaCorto(c.fecha)} {c.fecha}</td><td>{horaBonitaAudiencias(c.hora)}</td>
                  <td>{titleCaseNombre(c.sustanciador)}</td><td>{_prEstado({ tipo: 'apartar' })}</td></tr>;
              })}</tbody>
            </table>
            <div className="ph-pie">
              <button type="button" className="btn-neutro btn-chico" disabled={ocupado} onClick={onCopiarApartar}>{copiadoApartar ? '✓ Copiada' : 'Copiar la lista'}</button>
              <span>Márcalos en el Excel del despacho y luego</span>
              <button type="button" className="btn-neutro btn-chico" disabled={ocupado} onClick={onConfirmarApartar}>Ya los aparté</button>
              <span className="ph-gris">Mientras tanto ningún inspector los puede pedir.</span>
            </div>
          </div>
        ) : <p className="ph-vacio">No hay cupos por apartar.</p>
      )}

      {modo === 'semana' && <SemanaHojaAU semana={semana} hoyTxt={hoyTxt} onAbrir={abrir} puedeAbrir={puedeAbrir} filas={filas} soloInsp={soloInsp} />}
      {modo === 'mes' && <MesHojaAU mes={mes} filas={filas} hoyTxt={hoyTxt} soloInsp={soloInsp} diaSel={diaMes}
        onDia={function (f) { setDiaMes(diaMes === f ? '' : f); }} franja={franjaMes} />}
    </div>
  );
}


// ── Las pestañas de hoja y el modo, iguales en las dos hojas ─────────────
// Agenda y Audiencias son pestañas aparte (2026-12-09): aquí queda solo el modo.
// Lista · Semana · Mes en la Agenda; Lista · Mes en Audiencias.
function HojasFilaPR({ hoja, modo, setModo }) {
  const modos = hoja === 'visitas' ? [['tabla', 'Lista'], ['semana', 'Semana'], ['mes', 'Mes']] : [['tabla', 'Lista'], ['mes', 'Mes']];
  return (
    <div className="ph-hojas-fila">
      <div className="ag-seg ph-modo" role="group" aria-label="Forma de ver">
        {modos.map(function (m) {
          return <button type="button" key={m[0]} aria-pressed={modo === m[0] ? 'true' : 'false'} onClick={function () { setModo(m[0]); }}>{m[1]}</button>;
        })}
      </div>
    </div>
  );
}

// El caso como se ubica el proceso (2026-12-02, decisión del usuario):
// expediente arriba si lo hay; debajo el radicado y su fecha de radicación
// (casoHoja, utils.js). Igual en las dos hojas.
function CasoPR({ f, extra }) {
  const c = casoHoja(f, extra);
  if (!c.arriba) return <span className="ph-gris">—</span>;
  return (
    <span className="ph-caso">
      {c.expediente ? <span className="exp-tag">Exp. {c.expediente}</span> : <b>{c.arriba}</b>}
      {c.abajo && <small>{c.abajo}</small>}
    </span>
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
  return <span className={'ph-estv e-' + (estado || 'pendiente')}><EstadoAnillo estado={_PR_ANILLO[estado] || 'pendiente'} />{txt}</span>;
}

// Pantalla táctil sin mouse: no se arrastra (el menú «Mover a…» hace lo mismo).
function _prTactil() {
  try { return window.matchMedia('(hover: none) and (pointer: coarse)').matches; } catch (e) { return false; }
}

function _prAbrirFicha(f) { if (f && window.abrirVisitaDetail) window.abrirVisitaDetail(f); }

// `extra` (opcional) añade al renglón la fila ancla de la caja de la Lista
// (`data-ancla`) y clases extra (hoy resaltado, raya al cambiar de día).
function _prFilaAbrible(f, contenido, key, extra) {
  const abrir = function () { _prAbrirFicha(f); };
  const puede = !!(f && window.abrirVisitaDetail);
  const x = extra || null;
  return (
    <tr key={key} className={(puede ? 'ph-abrible' : '') + (x && x.clase ? ' ' + x.clase : '')}
      tabIndex={puede ? 0 : undefined} data-ancla={x && x.ancla ? 'hoy' : undefined}
      onClick={puede ? abrir : undefined}
      onKeyDown={puede ? function (e) { if (e.key === 'Enter') { e.preventDefault(); abrir(); } } : undefined}>
      {contenido}
    </tr>
  );
}

// ── Celda editable (paso 3) ────────────────────────────────────
// Se ve como celda, no como formulario. Enter o clic abre su menú; ↑ ↓ pasan a
// la misma columna de la fila de arriba o de abajo. No abre la ficha de la fila.
function _prMoverEntreCeldas(e) {
  const t = e.currentTarget;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); e.stopPropagation();
    const todas = Array.prototype.slice.call(document.querySelectorAll('.ph-celda[data-col="' + t.getAttribute('data-col') + '"]'));
    const i = todas.indexOf(t);
    const otra = todas[i + (e.key === 'ArrowDown' ? 1 : -1)];
    if (otra) otra.focus();
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.stopPropagation();
  }
}
function CeldaPR({ texto, vacio, falta, prop, editable, motivo, col, etiqueta, onAbrir }) {
  if (!editable) return <span className={texto ? '' : 'ph-gris'} title={motivo || ''}>{texto || '—'}</span>;
  return (
    <button type="button" className={'ph-celda' + (texto ? '' : ' vacia') + (falta ? ' falta' : '') + (prop ? ' prop' : '')}
      data-col={col} aria-haspopup="listbox" aria-label={etiqueta + ': ' + (texto || (falta ? 'falta' : 'vacía'))}
      onClick={function (e) { e.stopPropagation(); onAbrir(e); }} onKeyDown={_prMoverEntreCeldas}>
      <span>{texto || (falta ? 'Falta' : vacio)}</span><span className="ph-flecha" aria-hidden="true"><Icon.Chevron size={14} /></span>
    </button>
  );
}

// Panel flotante anclado a un elemento (mover / agendar desde la Semana).
// Se abre debajo del ancla o encima si no cabe; Esc o clic fuera lo cierran y
// el foco vuelve al ancla.
function PopoverPR({ rect, etiqueta, onCerrar, children }) {
  const ref = useRefPR(null);
  useEffectPR(function () {
    const el = ref.current;
    if (!el) return undefined;
    // Se vuelve a colocar si cambia de alto (el menú «Casos de» crece al
    // elegir «otras comunas»): debajo del ancla o encima si no cabe.
    const colocar = function () {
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
    function tecla(e) { if (e.key === 'Escape') { e.preventDefault(); onCerrar(true); } }
    document.addEventListener('mousedown', fuera);
    el.addEventListener('keydown', tecla);
    return function () { if (ro) ro.disconnect(); document.removeEventListener('mousedown', fuera); el.removeEventListener('keydown', tecla); };
  }, []);
  return ReactDOM.createPortal(
    <div className="ph-mov" role="dialog" aria-label={etiqueta} ref={ref}>{children}</div>, document.body);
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

// ── La hoja Visitas ────────────────────────────────────────────
function HojaVisitas({ usuario, onNavegar, onHoja }) {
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
  const tocoRef = useRefPR(false);
  // Fecha ancla de la caja ('' = hoy) y contador para recolocarla aunque la
  // fecha no cambie (el botón «Hoy» con la caja ya anclada en hoy).
  const [anclaFecha, setAnclaFecha] = useStatePR('');
  const [anclaN, setAnclaN] = useStatePR(0);
  // Tramos: los renglones anteriores al ancla entran de a 200 (todo lo del
  // ancla en adelante se ve de entrada); `altoAntesRef` conserva la vista al
  // agregar un tramo.
  const [nAntes, setNAntes] = useStatePR(200);
  const altoAntesRef = useRefPR(null);
  // «Casos de» en «Por agendar» (2026-12-09): 'dia' | 'mas' (+ extra) | 'todas'.
  // No se guarda entre sesiones.
  const [casosDe, setCasosDe] = useStatePR({ modo: 'dia', extra: [] });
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
  // Lista (2026-12-09, decisión del usuario): «Agendar aquí» abre bajo ese día
  // su «Por agendar»; uno a la vez. `verTodosDia`: más allá de los 8 primeros.
  const [diaAbierto, setDiaAbierto] = useStatePR('');
  const [verTodosDia, setVerTodosDia] = useStatePR(false);
  const casosMontadoRef = useRefPR(false);
  const soloZona = casosDe.modo === 'dia';
  const [q, setQ] = useStatePR('');
  // El día a planear: de entrada el siguiente hábil, pero se elige (‹ ›,
  // por días hábiles, desde hoy). «Proponer», «Por agendar» (la zona de ese
  // día) y los cupos lo siguen (decisión del usuario 2026-12-02).
  const diaManana = useMemoPR(function () { return diaPlanHoja(new Date()); }, []);
  const [diaPlan, setDiaPlan] = useStatePR(diaManana);
  const [lunes, setLunes] = useStatePR(function () { return lunesInspecciones(diaPlanHoja(new Date())); });
  const [mesRef, setMesRef] = useStatePR(function () { const h = new Date(); return { anio: h.getFullYear(), mes: h.getMonth() }; });
  // El día abierto en el Mes ('' = ninguno).
  const [diaMesV, setDiaMesV] = useStatePR('');
  // Edición en la celda (paso 3): lo que se está cambiando por fila (ov: fecha,
  // inspector, hora y estado 'medias' | 'guardando' | 'ok' | 'error' | 'prop'),
  // las filas tocadas que se quedan a la vista aunque ya no estén por agendar,
  // el menú abierto, el aviso de abajo y las filas marcadas.
  const [ov, setOv] = useStatePR({});
  const [retenidas, setRetenidas] = useStatePR({});
  const [menu, setMenu] = useStatePR(null);
  const [aviso, setAviso] = useStatePR(null);
  const [sel, setSel] = useStatePR({});
  const [selIns, setSelIns] = useStatePR('');
  const [selDia, setSelDia] = useStatePR('');
  // Panel «Mover» / «Agendar» de la Semana: la tarjeta y lo elegido en él.
  const [panelMov, setPanelMov] = useStatePR(null);
  // Panel «Bloquear día» (admin) y el de un bloqueo ya puesto (ver / quitar).
  const [panelBloq, setPanelBloq] = useStatePR(null);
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
    try { sessionStorage.setItem(_prClaveModo('visitas'), m); } catch (e) { /* sin sessionStorage */ }
  }

  async function cargar(forzar) {
    try {
      const [bd, lista, c] = await Promise.all([
        leerVisitas(forzar === true ? { forzar: true } : undefined),
        listarInspectoresActivos(),
        // Sin reglas (o sin permiso para leerlas) se usan las de fábrica, como la Agenda.
        overview ? leerConfigAgenda({ onActualizado: setCfg }).catch(function () { return null; }) : null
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
          setLunes(lunesInspecciones(d)); setModo('semana');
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
      const el = document.querySelector('.ph-tv[data-fila="' + m.fila + '"]');
      if (!el) { if (Date.now() - m.en > 20000) marcaInspRef.current = null; return; }
      marcaInspRef.current = null;
      try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) { /* navegador viejo */ }
      if (el.classList.contains('mov')) { el.click(); return; }
      el.classList.add('ph-tv-marca');
      el.focus();
      setTimeout(function () { el.classList.remove('ph-tv-marca'); }, 2500);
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
  // «Por agendar» bajo la Semana: admin y supervisores.
  const verPend = overview || canAssign || canInspect;
  // 'dia' sigue con soloZona (las inspecciones de la zona primero, como la
  // Agenda); 'mas' filtra todas las zonas por las comunas elegidas.
  const rowsPend = useMemoPR(function () {
    if (casosDe.modo === 'dia') return filasPorAgendarHoja(visibleRows, candidatas, { fecha: diaPlan, soloZona: true });
    const rs = filasPorAgendarHoja(visibleRows, candidatas, { soloZona: false });
    return casosDe.modo === 'mas' ? filtrarPorAgendarComunas(rs, 'mas', comunasDeZonaDia(zonaDelDia(diaPlan)), casosDe.extra) : rs;
  }, [datos, candidatas, diaPlan, casosDe]);
  // Al cambiar «Casos de»: las tocadas dejan de quedarse a la vista, la
  // propuesta se quita y las marcas que ya no se ven se sueltan (con aviso).
  useEffectPR(function () {
    if (!casosMontadoRef.current) { casosMontadoRef.current = true; return; }
    setRetenidas({});
    const vis = {};
    rowsPend.forEach(function (rw) { if (rw.f) vis[rw.f._idx] = true; });
    let n = 0;
    const nsel = {};
    Object.keys(sel).forEach(function (k) { if (!sel[k]) return; if (vis[k]) nsel[k] = true; else n++; });
    if (n) setSel(nsel);
    const hayProp = Object.keys(ov).some(function (k) { return ov[k].estado === 'prop'; });
    if (hayProp) quitarPropuesta();
    const t = [hayProp ? 'Se quitó la propuesta: cambiaste las comunas.' : '',
      n ? 'Se quitaron ' + n + (n === 1 ? ' marca que ya no se ve.' : ' marcas que ya no se ven.') : ''].filter(Boolean).join(' ');
    if (t) setAviso({ texto: t });
  }, [casosDe]);
  // Vencidas de todas las zonas y, de ellas, las de la zona de mañana (la
  // tabla arranca filtrada por zona: sin el desglose la frase no cuadraba).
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
    const real = mesHojaVisitas(capacityRows, mesRef.anio, mesRef.mes, inspectores, visitadores, meta, bloqueos);
    if (!conFiltro && overview && capacityRows.length === datosVista.length) return real;
    const fil = mesHojaVisitas(datosVista.filter(pasaF), mesRef.anio, mesRef.mes, inspectores, visitadores, meta, bloqueos);
    return fil.map(function (sem, i) { return sem.map(function (d, k) { return Object.assign({}, d, { cupos: real[i][k].cupos }); }); });
  }, [capacityRows, datosVista, overview, mesRef, inspectores, visitadores, meta, filtroAg, cfg]);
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
    if (overview || !canInspect) return buscarCasos(datosVista, qLimpio).casos;
    const visible = new Set(visibleRows);
    const candidates = aplicarCambiosHoja(d0.filter(f => visible.has(f) ||
      ['PENDIENTE', 'COMPLETADO', 'CERRADO'].includes(estadoBuscarDe(f))), ov);
    return buscarCasos(candidates, qLimpio).casos;
  }, [datosVista, visibleRows, d0, ov, q, canInspect, overview]);

  // ── La caja de la Lista (modo «tabla») ──
  // Fecha del ancla: hoy de fábrica; una marca de otra pantalla o «Planear
  // este día» la llevan a su día.
  const anclaTxt = anclaFecha || formatearFecha(new Date());
  // Con todos los días (también los vacíos) salvo al filtrar.
  const rowsListDias = useMemoPR(function () {
    // Con filtro no van los días vacíos: «Nada programado» no sería cierto.
    return conFiltro ? rowsList : conDiasVaciosLista(rowsList, formatearFecha(new Date()), anclaFecha);
  }, [rowsList, conFiltro, anclaFecha]);
  const anclaIdx = indiceHoyListaAgenda(rowsListDias, anclaTxt);
  // Tramos: solo los `nAntes` renglones anteriores al ancla se ven de entrada.
  const desdeList = Math.max(0, anclaIdx - nAntes);
  const visList = rowsListDias.slice(desdeList);
  const anclaVis = anclaIdx >= 0 ? anclaIdx - desdeList : -1;
  const faltanAntes = Math.max(0, anclaIdx - nAntes);
  // Llevar la caja al ancla (hoy salvo marca): la primera fila del ancla justo
  // bajo la cabecera; si no hay, al final. Quien ya la movió no pierde su sitio.
  function irAncla() {
    tocoRef.current = false;
    const el = cajaRef.current;
    if (!el) return;
    const tr = el.querySelector('tr[data-ancla="hoy"]');
    if (!tr) { el.scrollTop = el.scrollHeight; return; }
    const th = el.querySelector('thead');
    // El renglón del mes queda fijo bajo la cabecera: sin descontarlo, tapaba el primero de hoy.
    const mesF = el.querySelector('tr.ph-mes-fila');
    el.scrollTop += tr.getBoundingClientRect().top - el.getBoundingClientRect().top - (th ? th.offsetHeight : 0) - (mesF ? mesF.offsetHeight : 0);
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
      const abajo = (nav && nav.offsetParent ? nav.offsetHeight : 0) + 16;
      el.style.maxHeight = Math.max(320, Math.floor(window.innerHeight - el.getBoundingClientRect().top - abajo)) + 'px';
      // El renglón del mes queda fijo justo bajo la cabecera (en el celular no hay cabecera).
      const th = el.querySelector('thead');
      el.style.setProperty('--ph-lista-thead', (th ? th.offsetHeight : 0) + 'px');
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

  // ═ early returns: todos los hooks ya corrieron ═
  const cabecera = (
    <header className="ph-cab">
      <h1>Agenda de visitas</h1>
      <span className="sp"></span>
      <input className="ph-buscar" type="search" value={q} onChange={function (e) { setQ(e.target.value); setRegistrando(false); }}
        placeholder="Buscar caso o dirección" aria-label="Buscar por radicado, expediente, orden o dirección" />
      {canSetRules && activos && (
        <span className="ph-reglas-ancla">
          <button type="button" className="btn-neutro btn-chico" aria-expanded={reglas ? 'true' : 'false'}
            onClick={function () { setReglas(!reglas); }}><Icon.Admin size={14} /> Reglas</button>
          {reglas && (
            <PanelReglasAgenda activos={activos} cfg={cfg}
              onCerrar={function () { setReglas(false); }}
              onGuardado={function (c) { setCfg({ ...cfg, ...c }); setReglas(false); setAviso({ texto: 'Reglas guardadas.' }); }} />
          )}
        </span>
      )}
    </header>
  );
  if (cargando && !datos) {
    return (
      <div className="ph-pantalla" aria-busy="true">
        {cabecera}
        <AvisoEspera escalon={escalon} que="las visitas" />
        <Esqueleto tipo="renglon" n={6} />
      </div>
    );
  }
  if (error && !datos) {
    return (
      <div className="ph-pantalla">
        {cabecera}
        <ErrorCarga titulo="No se pudieron cargar las visitas." detalle={error} onReintentar={function () { setCargando(true); cargar(); }} />
      </div>
    );
  }

  const planTxt = _AU_DIAS_CORTO[diaPlan.getDay()] + ' ' + diaPlan.getDate();
  const zonaPlan = textoZonaDia(zonaDelDia(diaPlan), false);
  // «Mañana» solo cuando de verdad es el siguiente hábil; «Hoy» si es hoy.
  const hoyD = (function () { const h = new Date(); return new Date(h.getFullYear(), h.getMonth(), h.getDate()); })();
  const esPlanManana = diaPlan.getTime() === diaManana.getTime();
  const esPlanHoy = diaPlan.getTime() === hoyD.getTime();
  const diaEtq = esPlanHoy ? 'Hoy' : esPlanManana ? 'Mañana' : planTxt;
  const delDia = esPlanHoy ? 'de hoy' : esPlanManana ? 'de mañana' : 'del ' + planTxt.toLowerCase();
  const diaAnterior = moverDiaHabil(diaPlan, -1);
  const puedeAtras = diaAnterior.getTime() >= hoyD.getTime();
  const moverDiaPlan = function (k) { setDiaPlan(function (d) { const n = moverDiaHabil(d, k); return n.getTime() < hoyD.getTime() ? d : n; }); };
  function teamLabel(slots) {
    if (!slots.total) return 'Sin disponibilidad';
    return slots.libres ? _prPlural(slots.libres, 'cupo libre', 'cupos libres') : 'Completo';
  }
  const cuposPlan = cuposDiaEquipo(semanaPlan, kPlan, visitadores, meta, bloqueos);
  const totSemana = semana.filas.reduce(function (t, f) { return t + f.dias.reduce(function (a, d) { return a + d.total; }, 0); }, 0);
  const hechasSemana = semana.filas.reduce(function (t, f) { return t + f.dias.reduce(function (a, d) { return a + d.hechas; }, 0); }, 0);
  const frase = 'Esta semana van ' + hechasSemana + ' de ' + totSemana + ' hechas' +
    (nVencidas.todas ? '; ' + nVencidas.todas + (nVencidas.todas === 1 ? ' vencida sigue' : ' vencidas siguen') + ' sin agendar' +
      ' (' + (nVencidas.zona || 'ninguna') + ' en la zona ' + delDia + ')' : '') +
    '. ' + (esPlanHoy ? 'Hoy' : esPlanManana ? 'Mañana, ' + planTxt.toLowerCase() : 'El ' + planTxt.toLowerCase()) +
    ' · ' + teamLabel(cuposPlan) + '.';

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
      const plan = inspeccionDelCaso(visitasDelCaso(d0, row), usuario);
      except = plan && plan.modo !== 'nueva' ? plan.fila : null;
    }
    return agendaCapacity(rowsByDay[date], date, inspector, except, cfg);
  }
  function capacityLabel(slot) {
    return slot.reason ? (slot.used >= meta ? 'Completo · ' + slot.used + '/' + meta : slot.reason)
      : slot.used + ' de ' + meta;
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
  function retener(f) {
    setRetenidas(function (r0) {
      if (r0[f._idx]) return r0;
      const n = Object.assign({}, r0); n[f._idx] = true; return n;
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
    retener(f);
    const item = plan.payload.accion === 'programarInspecciones' && plan.payload.items[0];
    const createsRow = item && item.modo === 'nueva';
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
        ponerOv(f._idx, Object.assign({}, cambio, { estado: 'error', motivo: motivo }));
        if (!silencioso) {
          setAviso({ texto: 'No se guardó ' + dirDe(f) + ': ' + motivo + '.',
            reintentar: function () {
              const ff = fresca(f), pl = planGuardadoHoja(ff, cambio, d0, usuario);
              if (pl.payload) guardarFila(ff, cambio, pl);
            } });
        }
        return { ok: false, f: f, motivo: motivo };
      }
    });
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
        return conflicto || 'No se deshizo: ' + ((e && e.message) || 'sin respuesta') + '.';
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
      retener(ff);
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
    const exp = expedienteDe(ff);
    setPanelMov({ f: ff, rect: e.currentTarget.getBoundingClientRect(), ancla: e.currentTarget, agendar: !!agendar,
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
      const pl = inspeccionDelCaso(visitasDelCaso(d0, f), usuario);
      anterior = pl && pl.inspector ? _primerNombreInsp(pl.inspector) : '';
    }
    const hoyTxtPm = formatearFecha(hoyD);
    // Lo que se ve encima del botón: el motivo si no se puede, o lo que quedará.
    let res = null;
    if (bqPm) res = { aviso: true, t: 'Ese día está bloqueado' + (bqPm.inspector ? ' para ' + nombrePila(bqPm.inspector) : '') + ': ' + bqPm.motivo + '.' };
    else if (reason) res = { t: reason };
    else if (insp && pm.hora && !horaLibre) res = { aviso: true, t: 'Esa hora ya la tiene ocupada. Elige otra.' };
    else if (!pm.fecha) res = { t: 'Falta elegir el día.' };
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
                  className={'ph-mov-op' + (on ? ' on' : '') + (bqI ? ' bloq' : slot.reason ? ' full' : '')} onClick={function () { set('inspector', n); }}>
                  <b>{nombrePila(n)}</b>
                  {bqI ? <small>bloqueado · {bqI.motivo}</small>
                    : (prev || carga) && <small>{[prev ? 'visita anterior' : '', carga].filter(Boolean).join(' · ')}</small>}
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
          <input id="ph-mov-exp" type="text" inputMode="numeric" value={pm.expediente || ''}
            placeholder={ini.expediente ? '' : 'Vacío si aún no tiene'}
            onChange={function (e) { const val = e.target.value.replace(/\D+/g, '').slice(0, 6); set('expediente', val); }} />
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
      const pl = inspeccionDelCaso(visitasDelCaso(d0, ff), usuario);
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
        setAviso({ texto: conflicto ? 'No se canceló: otra persona cambió la inspección. Ya ves lo que dejó.' : 'No se canceló: ' + ((e && e.message) || 'sin respuesta') + '.' });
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
        setAviso({ texto: conflicto ? 'No se devolvió: otra persona cambió la inspección. Recarga.' : 'No se devolvió: ' + ((e && e.message) || 'sin respuesta') + '.' });
      }
    });
  }

  // El menú de cada celda.
  function abrirMenu(e, f, campo) {
    const ff = fresca(f);
    setMenu({ f: ff, campo: campo, rect: e.currentTarget.getBoundingClientRect(), ancla: e.currentTarget,
      etiqueta: { fecha: 'Fecha', inspector: 'Inspector', hora: 'Hora', mover: 'Mover' }[campo] + ' de ' + dirDe(ff) });
  }
  function cerrarMenu(devolverFoco) {
    const a = menu && menu.ancla;
    setMenu(null);
    if (devolverFoco && a && document.body.contains(a)) a.focus();
  }
  function opcionesDe(m) {
    const f = m.f, v = Object.assign({}, valoresDe(f), m.base || {});
    if (m.campo === 'fecha') {
      const ops = opcionesFechaHoja(f, new Date(), 10);
      const out = [];
      if (ops.some(function (o) { return o.suZona; })) out.push({ rotulo: 'Su zona' });
      ops.forEach(function (o, i) {
        if (i > 0 && ops[i - 1].suZona && !o.suZona) out.push({ rotulo: 'Otros días hábiles' });
        const slot = slotFor(o.fecha, v.inspector, f);
        out.push({ valor: o.fecha, texto: o.dia, disabled: !!slot.reason,
          nota: slot.reason ? capacityLabel(slot) : o.zona + (o.fecha === v.fecha ? ' · actual' : '') });
      });
      // Una fecha más lejana se elige en el calendario del panel (2026-12-15).
      out.push({ accion: 'otro', texto: 'Otro día…', nota: 'calendario' });
      if (canInspect && esInspeccionLugar(f) && planDevolverInspeccionHoja(f)) out.push({ accion: 'devolver', texto: 'Devolver a «Por programar»' });
      else if (v.inspector && canAssign && !esInspeccionHoja(f)) out.push({ accion: 'quitar', texto: 'Quitar la asignación (vuelve a «Por agendar»)' });
      return out;
    }
    if (m.campo === 'inspector') {
      const insp = esInspeccionHoja(f);
      const lista = insp ? inspLugar : visitadores;
      const ref = v.fecha || planFecha;
      let anterior = '';
      if (insp) {
        const pl = esInspeccionLugar(f) ? null : inspeccionDelCaso(visitasDelCaso(d0, f), usuario);
        anterior = pl && pl.inspector ? normNombreAudiencias(pl.inspector) : '';
      }
      return [{ rotulo: _prDiaCorto(ref) + (insp ? '' : ' · solo quienes reciben visitas') }].concat(lista.map(function (n) {
        const slot = slotFor(ref, n, f);
        const prev = anterior && normNombreAudiencias(n).indexOf(anterior.split(' ')[0]) === 0;
        return { valor: n, texto: nombreCorto(n) + (prev ? ' · hizo la visita anterior' : ''),
          nota: capacityLabel(slot), disabled: !!slot.reason };
      }));
    }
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
    if (o.accion === 'devolver') { devolver(m.f); return; }
    if (o.accion === 'quitar') { quitarAsignacion(m.f); return; }
    // «Otro día…»: el panel Agendar/Mover, con el foco en su calendario.
    if (o.accion === 'otro') {
      abrirPanelMov({ currentTarget: m.ancla }, m.f, !valoresDe(fresca(m.f)).fecha);
      setTimeout(function () { const el = document.getElementById('ph-mov-otro'); if (el) el.focus(); }, 60);
      return;
    }
    if (m.base) { ponerCambio(m.f, Object.assign({}, m.base, { hora: o.valor })); return; }
    poner(m.f, m.campo, o.valor);
  }

  // «Llenar mañana»: la misma propuesta de la Agenda (vencidas primero, la zona
  // del día, un barrio por inspector hasta el máximo), en amarillo pálido hasta
  // que se confirme. Solo visitas: las inspecciones piden hora.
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
    const elegibles = visitadores.filter(function (n) { return !choqueZonaDia(d0, n, diaPlan) && !bloqueoDelDia(bloqueos, diaPlan, n); });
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
      const n = {};
      Object.keys(o).forEach(function (k) { if (o[k].estado !== 'prop') n[k] = o[k]; });
      return n;
    });
  }
  // Varias a la vez: una tras otra, cada una con su resultado en su fila.
  async function guardarVarias(lista) {
    const res = [];
    for (let i = 0; i < lista.length; i++) {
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
      ? (res.length === 1 ? 'No se pudo asignar: el motivo queda en la fila.' : 'No se pudo asignar ninguna: el motivo queda en cada fila.')
      : (!mal ? (ok.length === 1 ? 'Se asignó la fila.' : 'Se asignaron las ' + ok.length + '.')
        : 'Se ' + (ok.length === 1 ? 'asignó ' : 'asignaron ') + ok.length + ' de ' + res.length + '.' +
          (mal === 1 ? ' Una no se pudo: queda marcada en la tabla con el motivo.' : ' ' + mal + ' no se pudieron: quedan marcadas en la tabla con el motivo.'));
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
      reserved[key] = (reserved[key] || 0) + 1;
      if (reserved[key] > slot.free) {
        return 'A ' + nombrePila(inspector) + ' le ' + (slot.free === 1 ? 'queda 1 cupo' : 'quedan ' + slot.free + ' cupos') + ' el ' + fecha + '.';
      }
    }
    return '';
  }
  const proposalReason = batchReason(propuestas.map(k => ov[k]));
  function asignarPropuestas() {
    if (proposalReason) { setAviso({ texto: proposalReason }); return; }
    guardarVarias(propuestas.map(function (k) { return { f: porIdx[k], cambio: { fecha: ov[k].fecha, inspector: ov[k].inspector } }; }));
  }
  const marcadas = Object.keys(sel).filter(function (k) { return sel[k] && porIdx[k]; });
  const marcadasVisitas = marcadas.filter(function (k) { return !esInspeccionHoja(porIdx[k]); });
  const diaLote = selDia || planFecha;
  const insLote = selIns || visitadores[0] || '';
  const selectionReason = batchReason(marcadasVisitas.map(() => ({ fecha: diaLote, inspector: insLote })));
  function asignarMarcadas() {
    if (selectionReason) { setAviso({ texto: selectionReason }); return; }
    guardarVarias(marcadasVisitas.map(function (k) { return { f: porIdx[k], cambio: { fecha: diaLote, inspector: insLote } }; }));
    setSel({});
  }

  // Estado de la fila mientras se edita, con su palabra.
  function estadoFila(f, tipo, estadoGuardado) {
    const o = ov[f._idx];
    if (o && o.estado === 'guardando') return <span className="ph-estv e-guarda"><i aria-hidden="true"></i>Guardando…</span>;
    if (o && o.estado === 'medias') return <span className="ph-estv e-medias dos"><i aria-hidden="true"></i><span>A medias<small>falta {o.falta === 'fecha' ? 'la fecha' : o.falta === 'inspector' ? 'el inspector' : 'la hora'}; aún no se guarda</small></span></span>;
    if (o && o.estado === 'error') return <span className="ph-estv e-error dos"><i aria-hidden="true"></i><span>No se guardó<small>{o.motivo}</small></span></span>;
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
      const pl = inspeccionDelCaso(visitasDelCaso(d0, f), usuario);
      if (pl && pl.puede === false) return <span className="ph-estv e-pendiente dos"><span>Por programar<small>{pl.motivo || 'No se puede programar todavía.'}</small></span></span>;
      return <span className="ph-estv e-pendiente">Por programar</span>;
    }
    const est = e === 'ASIGNADO' || e === 'ASIGNADA' ? 'asignada' : e === 'INICIADO' ? 'iniciada' : (e === 'COMPLETADO' || e === 'COMPLETADA') ? 'completada' : '';
    return _prEstadoVisita(est, tipo);
  }
  // Las tres celdas de una fila. `celdasPartes` da su contenido sin el <td>
  // (la Lista las pone en otro orden y con la fecha larga en el primero del día).
  function celdas(f) {
    const p = celdasPartes(f);
    return (
      <React.Fragment>
        <td className="pc-fecha">{p.fecha}</td>
        <td className="pc-ins">{p.ins}</td>
        <td className="pc-hora">{p.hora}</td>
      </React.Fragment>
    );
  }
  function celdasPartes(f, opt) {
    const ff = fresca(f);
    // Una decretada que el caso no deja programar (otra visita iniciada…) se
    // dice de entrada, no después de llenar las tres celdas.
    const pl = esInspeccionHoja(ff) && !esInspeccionLugar(ff) ? inspeccionDelCaso(visitasDelCaso(d0, ff), usuario) : null;
    const bloqueo = bloqueoEdicionHoja(ff, usuario) || (pl && pl.puede === false ? (pl.motivo || 'No se puede programar.') : '');
    const editable = !bloqueo;
    const v = valoresDe(ff);
    const o = ov[ff._idx] || {};
    const insp = esInspeccionHoja(ff);
    const prop = o.estado === 'prop';
    const larga = !!(opt && opt.fechaLarga);
    return {
      fecha: <CeldaPR col="fecha" etiqueta="Fecha" editable={editable} motivo={bloqueo} prop={prop}
          texto={(function () {
            // En la Lista, una iniciada o completada va en el día de su visita.
            const fx = !editable && opt && opt.fechaFila ? opt.fechaFila : v.fecha;
            return fx ? (larga ? _prDiaMes(fx) : _prDiaCorto(fx)) : '';
          })()} vacio="Elegir día" falta={o.falta === 'fecha'}
          onAbrir={function (e) { abrirMenu(e, ff, 'fecha'); }} />,
      ins: <CeldaPR col="inspector" etiqueta="Inspector" editable={editable} motivo={bloqueo} prop={prop}
          texto={v.inspector ? nombreCorto(v.inspector) : ''} vacio="Elegir" falta={o.falta === 'inspector'}
          onAbrir={function (e) { abrirMenu(e, ff, 'inspector'); }} />,
      hora: insp
          ? <CeldaPR col="hora" etiqueta="Hora" editable={editable} motivo={bloqueo}
              texto={v.hora ? horaCortaInspeccion(v.hora) : ''} vacio="Hora" falta={o.falta === 'hora'}
              onAbrir={function (e) { abrirMenu(e, ff, 'hora'); }} />
          : <span className="ph-gris">—</span>
    };
  }
  // «Por agendar» con las filas tocadas, que se quedan a la vista hasta
  // cambiar la zona (así se puede deshacer lo recién asignado).
  const enPend = {};
  rowsPend.forEach(function (r0) { if (r0.f) enPend[r0.f._idx] = true; });
  // Lo recién agendado ya sale en la Lista de arriba: no se repite abajo.
  const enArriba = {};
  rowsList.forEach(function (r0) { if (r0.f) enArriba[r0.f._idx] = true; });
  const tocadas = Object.keys(retenidas).filter(function (k) { return !enPend[k] && !enArriba[k] && porIdx[k]; }).map(function (k) {
    const f = porIdx[k], caso = casoDeVisitaAudiencias(f);
    return { grupo: 'tocadas', tipo: esInspeccionHoja(f) ? 'inspeccion' : 'visita', f: f, direccion: caso.direccion,
      barrio: caso.barrio, comuna: claveComunaAgenda(f['COMUNA']), nivel: '', porque: '', espera: '' };
  });
  const filasPendTodas = rowsPend.concat(tocadas);
  const puedeMarcar = canAssign;

  // Dirección con el barrio y la comuna debajo, y la etiqueta «Inspección»:
  // así cabe la columna «Caso» sin ensanchar la tabla.
  const celdaDir = function (r) {
    return (
      <td className="ph-dir pc-dir">
        <span className="ph-dir-l">{r.direccion}{r.tipo === 'inspeccion' && <span className="ph-tipo-tag">Inspección</span>}</span>
        <small>{[titleCaseNombre(r.barrio), r.comuna ? (r.comuna === 'RURAL' ? 'Rural' : 'C' + r.comuna) : ''].filter(Boolean).join(' · ')}</small>
      </td>
    );
  };

  // Las dos tablas (lo programado y «Por agendar») con las mismas columnas y
  // anchos, para que se lean como una sola hoja.
  const colsAlin = (
    <colgroup>
      {puedeMarcar && <col className="pv-ck" />}<col className="pv-caso" /><col className="pv-dir" /><col className="pv-prio" />
      <col className="pv-est" /><col className="pv-fecha" /><col className="pv-ins" /><col className="pv-hora" />
    </colgroup>
  );
  const tablaPend = (
    filasPendTodas.length ? (
      <div className="ph-hoja ph-hoja-ed">
        <table className={'ph-tabla ph-ed ph-alin' + (puedeMarcar ? ' con-ck' : '')}>
          {colsAlin}
          <thead><tr>{puedeMarcar && <th className="ph-ck"><span className="sr-only">Marcar</span></th>}<th>Caso</th><th>Dirección</th>
            <th>Prioridad · espera</th><th>Estado</th><th>Fecha</th><th>Inspector</th><th>Hora</th></tr></thead>
          <tbody>
            {[['insp', 'Inspecciones por programar · decretadas en audiencia'], ['vencida', 'Vencidas · pasaron el plazo de su prioridad'],
              ['antiguedad', 'Por antigüedad'], ['tocadas', 'Cambiadas en esta sesión']].map(function (g) {
              const fs = filasPendTodas.filter(function (r) { return r.grupo === g[0]; });
              if (!fs.length) return null;
              return (
                <React.Fragment key={g[0]}>
                  <tr className="ph-grupo"><td colSpan={puedeMarcar ? 8 : 7}>{g[1]}<span>{fs.length}</span></td></tr>
                  {fs.map(function (r, i) {
                    const k = r.f ? r.f._idx : null;
                    const marcable = puedeMarcar && r.f && !esInspeccionHoja(r.f) && !bloqueoEdicionHoja(fresca(r.f), usuario);
                    return _prFilaAbrible(r.f, (
                      <React.Fragment>
                        {puedeMarcar && <td className="ph-ck pc-ck" onClick={function (e) { e.stopPropagation(); }}>
                          {marcable && <input type="checkbox" checked={!!sel[k]} aria-label={'Marcar ' + r.direccion}
                            onChange={function (e) { const on = e.target.checked; setSel(function (s0) { const n = Object.assign({}, s0); n[k] = on; return n; }); }} />}
                        </td>}
                        <td className="pc-caso"><CasoPR f={r.f} extra={{ radicado: r.radicado }} /></td>
                        {celdaDir(r)}
                        <td className="ph-wrap pc-prio">{overview && r.nivel ? <b>{r.nivel}</b> : null}{overview && r.porque ? ' · ' + r.porque : ''}
                          {r.espera && <small className="ph-esp">{r.espera}</small>}</td>
                        <td className="pc-est">{r.f ? estadoFila(fresca(r.f), r.tipo) : null}</td>
                        {r.f ? celdas(r.f) : <React.Fragment><td></td><td></td><td></td></React.Fragment>}
                      </React.Fragment>
                    ), g[0] + i);
                  })}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    ) : <p className="ph-vacio">No hay nada por agendar{soloZona ? ' en la zona ' + delDia + '.' : '.'}</p>
  );
  // `alin`: con las columnas de «Por agendar» (vistas del día y de la semana):
  // casilla vacía para alinear y la prioridad de la PQR. `caja`: la tabla de la
  // Lista vive en una caja con su propio desplazamiento (encabezado fijo, hoy
  // resaltado, raya al cambiar de día, tramos de anteriores).
  const tablaProg = function (rows, conFecha, vacio, alin, caja) {
    if (!rows.length) return <p className="ph-vacio">{vacio}</p>;
    if (caja) return tablaLista(rows, caja);
    const c = caja || null;
    const onToco = c ? c.onToco : undefined;
    const masN = c ? c.masN : 0;
    return (
      <div className={'ph-hoja ph-hoja-ed' + (c ? ' ph-caja' : '')} ref={c ? c.cajaRef : undefined}
        onWheel={onToco} onTouchStart={onToco} onPointerDown={onToco} onKeyDown={onToco}>
        {masN > 0 && (
          <div className="ph-mas-ant">
            <button type="button" className="ph-enlace-osc" onClick={c.mas}>Ver {masN} anteriores</button>
          </div>
        )}
        <table className={'ph-tabla ph-ed' + (alin ? ' ph-alin' : '')}>
          {alin && colsAlin}
          <thead><tr>{alin && puedeMarcar && <th className="ph-ck" aria-hidden="true"></th>}<th>Caso</th><th>Dirección</th>
            {alin && <th>Prioridad</th>}<th>Estado</th><th>Fecha</th><th>Inspector</th><th>Hora</th></tr></thead>
          <tbody>{rows.map(function (r, i) {
            const np = overview && alin && r.tipo !== 'inspeccion' ? nivelPrioridad(parseInt(String(r.f['PRIORIDAD'] || ''), 10)) : null;
            const esHoy = !!(c && c.hoyTxt && r.fecha === c.hoyTxt);
            const iniDia = !!(c && c.porDias && i > 0 && rows[i - 1].fecha !== r.fecha);
            return _prFilaAbrible(r.f, (
              <React.Fragment>
                {alin && puedeMarcar && <td className="ph-ck pc-ck"></td>}
                <td className="pc-caso"><CasoPR f={r.f} /></td>
                {celdaDir(r)}
                {alin && <td className="ph-wrap pc-prio">{np ? <b>{np.nivel}</b> : <span className="ph-gris">—</span>}</td>}
                <td className="pc-est">{estadoFila(fresca(r.f), r.tipo, ov[r.f._idx] ? null : r.estado)}</td>
                {celdas(r.f)}
              </React.Fragment>
            ), (conFecha ? r.fecha : '') + r.f._idx + '-' + i,
              c ? { ancla: i === c.anclaIdx, clase: [esHoy ? 'ph-hoy-fila' : '', iniDia ? 'ph-dia-ini' : ''].filter(Boolean).join(' ') } : null);
          })}</tbody>
        </table>
      </div>
    );
  };

  // Cabecera del día en la Lista (primer renglón de cada día de hoy en adelante):
  // «Hoy», la carga de cada visitador («Alejandro 1/2 · Mauricio Completo») y
  // «Agendar aquí», que fija ese día como el que se planea en «Por agendar».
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
  const botonBloquear = function (fecha) {
    const d = parsearFecha(fecha);
    if (!canSetRules || !d || d.getTime() < hoyD.getTime() || !esDiaHabil(d) || bloqueoDelDia(bloqueos, fecha, '')) return null;
    return (
      <button type="button" className="ph-bloq-b" title="Bloquear este día para el equipo o para una persona"
        onClick={function (e) {
          e.stopPropagation();
          setPanelBloq({ modo: 'nuevo', rect: e.currentTarget.getBoundingClientRect(), ancla: e.currentTarget,
            desde: fecha, hasta: fecha, inspector: '', motivo: '', enviando: false, error: '' });
        }}>Bloquear</button>
    );
  };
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
              ? <button type="button" className="btn-neutro btn-chico" disabled={pb.enviando} onClick={function () { quitarBloqueo(b); }}>{pb.enviando ? 'Quitando…' : 'Quitar el bloqueo'}</button>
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
          <button type="button" className="btn-principal btn-chico" disabled={!listo} onClick={enviarBloqueo}>{pb.enviando ? 'Bloqueando…' : 'Bloquear'}</button>
        </div>
      </PopoverPR>
    );
  }
  const cabDiaLista = function (fecha) {
    const d = parsearFecha(fecha);
    if (!d || d.getTime() < hoyD.getTime()) return null;
    const habil = esDiaHabil(d);
    const esHoy = fecha === hoyTxt;
    const aqui = fecha === diaAbierto;
    const bqEq = bloqueoDelDia(bloqueos, fecha, '');
    return (
      <div className="ph-dia-cab">
        {esHoy && <span className="ph-hoy">Hoy</span>}
        {etiquetasBloq(fecha)}
        {habil && !bqEq && visitadores.length > 0 && (
          <span className="ph-dia-carga" title={'Máximo de ' + meta + ' por inspector y día. Incluye inspecciones.'}>
            {visitadores.filter(function (n) { return !bloqueoDelDia(bloqueos, fecha, n); }).map(function (n, k) {
              const slot = slotFor(fecha, n);
              return <React.Fragment key={n}>{k > 0 ? ' · ' : ''}<span className="ph-dc"
                title={slot.reason || nombrePila(n) + ' · ' + capacityLabel(slot)}>{nombrePila(n)} {slot.free ? slot.used + '/' + meta : 'Completo'}</span></React.Fragment>;
            })}
          </span>
        )}
        {habil && verPend && !bqEq && (
          <button type="button" className={'ph-ag-aqui' + (aqui ? ' on' : '')} aria-expanded={aqui ? 'true' : 'false'}
            onClick={function (e) {
              e.stopPropagation();
              if (aqui) { setDiaAbierto(''); return; }
              setDiaPlan(d); setDiaAbierto(fecha); setVerTodosDia(false);
            }}>{aqui ? 'Agendando aquí' : 'Agendar aquí'}</button>
        )}
        {botonBloquear(fecha)}
      </div>
    );
  };
  // «Por agendar» dentro del día abierto (2026-12-09, decisión del usuario): la
  // zona del día (o lo que diga «Casos de»), lo más urgente primero, 8 y «Ver
  // todos». Visita: «+ Nombre» la agenda ese día con ese visitador (se guarda
  // sola, con «Deshacer», y sube a lo programado). Inspección: el panel, por la hora.
  const LISTA_DIA_MAX = 8;
  const bandaAgendar = function (fecha) {
    const d = parsearFecha(fecha);
    const pend = rowsPend.filter(function (rw) {
      if (!rw.f) return false;
      const oo = ov[rw.f._idx];
      return !(oo && (oo.estado === 'guardando' || oo.estado === 'ok') && oo.inspector);
    });
    const vis = verTodosDia ? pend : pend.slice(0, LISTA_DIA_MAX);
    const zona = textoZonaDia(zonaDelDia(d), false);
    return (
      <div className="ph-agd" onClick={function (e) { e.stopPropagation(); }}>
        <div className="ph-agd-cab">
          <h3>Por agendar para el {_prDiaMes(fecha).toLowerCase()}<span>{pend.length}</span></h3>
          {botonCasosDe}
          <span className="sp"></span>
          {canAssign && <button type="button" className="btn-neutro btn-chico" onClick={llenar} disabled={!cuposPlan.libres}
            title={!cuposPlan.libres ? 'No quedan cupos para visitas ese día.' : 'Llena el ' + _prDiaCorto(fecha).toLowerCase() + ' con la propuesta: vencidas primero, solo ' + zona.toLowerCase() + ', un barrio por visitador, hasta el máximo diario. No guarda hasta «Asignar».'}>Proponer</button>}
          <button type="button" className="ph-agd-x" aria-label="Cerrar «Por agendar»" onClick={function () { setDiaAbierto(''); }}><Icon.Close size={16} /></button>
        </div>
        {propuestas.length > 0 && (
          <div className="ph-lote ph-agd-lote" role="region" aria-label="Propuesta">
            <div><b>{propuestas.length} {propuestas.length === 1 ? 'caso propuesto' : 'casos propuestos'}</b>
              <span>{proposalReason || 'Vencidas primero, solo su zona, un barrio por visitador. Tocar otro nombre agenda ese caso ya, con esa persona.'}</span></div>
            <span className="sp"></span>
            <button type="button" className="btn-neutro btn-chico" onClick={quitarPropuesta}>Quitar la propuesta</button>
            <button type="button" className="btn-principal btn-chico" onClick={asignarPropuestas} disabled={!!proposalReason}>Asignar {propuestas.length === 1 ? 'el caso' : 'los ' + propuestas.length}</button>
          </div>
        )}
        {vis.length ? (
          <ul className="ph-agd-l">
            {vis.map(function (rw) {
              const ff = fresca(rw.f);
              const insp = rw.tipo === 'inspeccion';
              const pl = insp && !esInspeccionLugar(ff) ? inspeccionDelCaso(visitasDelCaso(d0, ff), usuario) : null;
              const bloqueo = bloqueoEdicionHoja(ff, usuario) || (pl && pl.puede === false ? (pl.motivo || 'No se puede programar.') : '');
              const o = ov[ff._idx] || {};
              return (
                <li key={ff._idx} className={'ph-agd-i' + (o.estado === 'prop' ? ' prop' : '')}>
                  <button type="button" className="ph-agd-caso" onClick={function () { _prAbrirFicha(ff); }} title="Ver la ficha">
                    <b>{rw.direccion}{insp && <span className="ph-tipo-tag">Inspección</span>}</b>
                    <span>{[titleCaseNombre(rw.barrio), rw.comuna ? (rw.comuna === 'RURAL' ? 'Rural' : 'C' + rw.comuna) : ''].filter(Boolean).join(' · ')}</span>
                    <span className="ph-tv-caso">{_prCasoLinea(ff, { radicado: rw.radicado })}</span>
                  </button>
                  <span className={'ph-agd-urg' + (overview && rw.grupo === 'vencida' ? ' venc' : '')}>{overview ? rw.nivel || '' : ''}{overview && rw.nivel && rw.espera ? ' · ' : ''}{rw.espera}</span>
                  <span className="ph-agd-acc">
                    {o.estado === 'guardando' ? <span className="ph-estv e-guarda"><i aria-hidden="true"></i>Guardando…</span>
                      : o.estado === 'error' ? <span className="ph-estv e-error"><i aria-hidden="true"></i>{o.motivo || 'No se guardó'}</span>
                      : bloqueo ? <span className="ph-gris ph-agd-mot">{bloqueo}</span>
                      : insp ? (
                        <button type="button" className="ph-agd-b" onClick={function (e) { abrirPanelMov(e, ff, true, fecha); }}>Elegir inspector y hora</button>
                      ) : canAssign ? visitadores.map(function (n) {
                        const slot = slotFor(fecha, n, ff);
                        const u = slot.used;
                        const prop = o.estado === 'prop' && normNombreAudiencias(o.inspector) === normNombreAudiencias(n);
                        const bqN = bloqueoDelDia(bloqueos, fecha, n);
                        if (bqN) return <span key={n} className="ph-agd-b bloq" title={'Bloqueado: ' + bqN.motivo}>{nombrePila(n)}<small>bloqueado</small></span>;
                        if (slot.reason) return <span key={n} className="ph-agd-b full" title={slot.reason}>{nombrePila(n)}<small>Completo · {u}/{meta}</small></span>;
                        return (
                          <button type="button" key={n} className={'ph-agd-b' + (prop ? ' on' : '')}
                            title={nombrePila(n) + ' lleva ' + u + ' de ' + meta + ' ese día' + (prop ? ' · propuesta' : '')}
                            onClick={function (e) { moverA(ff, fecha, n, e.currentTarget); }}>
                            + {nombrePila(n)}<small>{u}/{meta}</small>
                          </button>
                        );
                      }) : <span className="ph-gris ph-agd-mot">Las visitas las agenda el admin.</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : <p className="ph-gris ph-agd-vacio">Nada por agendar{casosDe.modo === 'dia' ? ' en ' + zona.toLowerCase() + '.' : '.'}</p>}
        {pend.length > LISTA_DIA_MAX && (
          <button type="button" className="ph-enlace-osc ph-agd-mas" onClick={function () { setVerTodosDia(!verTodosDia); }}>
            {verTodosDia ? 'Ver solo los ' + LISTA_DIA_MAX + ' más urgentes' : 'Ver todos (' + pend.length + ')'}</button>
        )}
      </div>
    );
  };
  // La Lista (2026-12-09, maqueta propuesta-programacion-v2.html): Fecha y Hora
  // primero; la fecha larga en el primer renglón de cada día y en gris en los
  // demás; raya y carril lateral por día (dos grises alternos, amarillo hoy).
  // Columnas propias: ya no se alinea con «Por agendar».
  const tablaLista = function (rows, c) {
    let nd = -1;
    const diaIdx = rows.map(function (r, i) { if (i === 0 || rows[i - 1].fecha !== r.fecha) nd++; return nd; });
    return (
      <div className="ph-hoja ph-hoja-ed ph-caja" ref={c.cajaRef}
        onWheel={c.onToco} onTouchStart={c.onToco} onPointerDown={c.onToco} onKeyDown={c.onToco}>
        {c.masN > 0 && (
          <div className="ph-mas-ant">
            <button type="button" className="ph-enlace-osc" onClick={c.mas}>Ver {c.masN} anteriores</button>
          </div>
        )}
        <table className="ph-tabla ph-ed ph-lista">
          <colgroup><col className="pl-fecha" /><col className="pl-hora" /><col className="pl-caso" /><col className="pl-dir" />
            <col className="pl-prio" /><col className="pl-est" /><col className="pl-ins" /></colgroup>
          {/* Estado e Inspector se filtran en su propio encabezado, como en
              Excel (2026-12-09, decisión del usuario). */}
          <thead><tr><th>Fecha</th><th>Hora</th><th>Caso</th><th>Dirección</th><th>Prioridad</th>
            {thFiltroAg('estado')}{thFiltroAg('inspector')}</tr></thead>
          <tbody>{rows.map(function (r, i) {
            const out = [];
            const mes = _prMesAnio(r.fecha);
            if (mes && (i === 0 || _prMesAnio(rows[i - 1].fecha) !== mes)) {
              out.push(<tr key={'mes' + r.fecha} className="ph-mes-fila"><td colSpan={7}>{mes}</td></tr>);
            }
            out.push(filaLista(r, i));
            if (r.fecha === diaAbierto && !(i + 1 < rows.length && rows[i + 1].fecha === r.fecha)) {
              out.push(<tr key={'agd' + r.fecha} className="ph-agd-fila"><td colSpan={7}>{bandaAgendar(r.fecha)}</td></tr>);
            }
            return out;
          })}</tbody>
        </table>
      </div>
    );
    function filaLista(r, i) {
            if (r.vacio) {
              const cabV = r.festivo ? null : cabDiaLista(r.fecha);
              const claseV = ['ph-dia-vacio', r.fecha === c.hoyTxt ? 'ph-hoy-fila' : '', 'ph-dia-1', i > 0 ? 'ph-dia-ini' : '',
                diaIdx[i] % 2 ? 'ph-dia-b' : 'ph-dia-a'].filter(Boolean).join(' ');
              return (
                <tr key={'v' + r.fecha} className={claseV} data-ancla={i === c.anclaIdx ? 'hoy' : undefined}>
                  <td className="pc-fecha pc-dia-1"><span>{_prDiaMes(r.fecha)}</span>{cabV && <div className="ph-dia-cab-in">{cabV}</div>}</td>
                  <td className="pc-vacio" colSpan={6}><div className="ph-vacio-l"><span className="ph-gris">{r.festivo ? 'Festivo' : bloqueoDelDia(bloqueos, r.fecha, '') ? 'Sin visitas: día bloqueado' : 'Nada programado'}</span>
                    {cabV && <div className="ph-dia-cab-m">{cabV}</div>}</div></td>
                </tr>
              );
            }
            const primera = i === 0 || rows[i - 1].fecha !== r.fecha;
            const np = overview && r.tipo !== 'inspeccion' ? nivelPrioridad(parseInt(String(r.f['PRIORIDAD'] || ''), 10)) : null;
            const pt = celdasPartes(r.f, { fechaLarga: primera, fechaFila: r.fecha });
            const cab = primera ? cabDiaLista(r.fecha) : null;
            const clase = [r.fecha === c.hoyTxt ? 'ph-hoy-fila' : '', primera ? 'ph-dia-1' : '', primera && i > 0 ? 'ph-dia-ini' : '',
              diaIdx[i] % 2 ? 'ph-dia-b' : 'ph-dia-a'].filter(Boolean).join(' ');
            return _prFilaAbrible(r.f, (
              <React.Fragment>
                {primera && <td className="pc-diacab"><b className="ph-dia-tit">{_prDiaMes(r.fecha)}</b>{cab}</td>}
                <td className={'pc-fecha ' + (primera ? 'pc-dia-1' : 'pc-dia-n')}>{pt.fecha}{cab && <div className="ph-dia-cab-in">{cab}</div>}</td>
                <td className="pc-hora">{pt.hora}</td>
                <td className="pc-caso"><CasoPR f={r.f} /></td>
                {celdaDir(r)}
                <td className="ph-wrap pc-prio">{np ? <b>{np.nivel}</b> : <span className="ph-gris">—</span>}</td>
                <td className="pc-est">{estadoFila(fresca(r.f), r.tipo, ov[r.f._idx] ? null : r.estado)}
                  {r.estado !== 'completada' && bloqueoDelDia(bloqueos, r.fecha, r.inspector) && (
                    <span className="ph-bloq-fila" title={'Día bloqueado: ' + bloqueoDelDia(bloqueos, r.fecha, r.inspector).motivo}>Día bloqueado · muévela</span>)}</td>
                <td className="pc-ins">{pt.ins}</td>
              </React.Fragment>
            ), r.fecha + r.f._idx + '-' + i, { ancla: i === c.anclaIdx, clase: clase });
    }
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
              const pl = !puedeAcc && canInspect ? inspeccionDelCaso(visitasDelCaso(d0, f), usuario) : null;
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
                    {puedeAcc && (
                      <button type="button" className="btn-accion btn-chico" aria-haspopup="dialog"
                        onClick={function (e) { abrirPanelMov(e, f, acc.accion === 'agendar', planFecha); }}>
                        {acc.accion === 'mover' ? 'Mover' : 'Agendar'}</button>
                    )}
                    {pl && pl.puede && (
                      <button type="button" className="btn-neutro btn-chico" onClick={function () { setProgramarDe(f); }}>
                        {pl.modo === 'reprogramar' ? 'Cambiar la inspección' : 'Programar inspección al lugar'}</button>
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
              setAviso({ texto: 'Radicado ' + (rad || claveRadicado(qLimpio)) + ' registrado. Búscalo y agéndalo desde aquí.' }); }}
            onRecargar={function () { setRegistrando(false); invalidarCache('visitas'); cargar(); }} />
        </div>
      )}
      {!hallados.length && !registrable && (
        <p className="ph-vacio">Sin resultados para «{qLimpio}». Prueba con el radicado, el expediente, la orden o la dirección.</p>
      )}
    </section>
  ) : null;

  // «Planear el ‹ día ›»: elige el día a planear y con él la zona de «Por
  // agendar» y de «Proponer»; a la derecha, los cupos de cada visitador.
  const subbarraPlan = (
          <div className="ph-subbarra" id="ph-planear">
            <span className="ph-dia-sel">
              <span>Planear el</span>
              <span className="ph-nav ph-nav-dia">
                <button type="button" className="ph-nav-b" disabled={!puedeAtras} onClick={function () { moverDiaPlan(-1); }}
                  aria-label="Día hábil anterior"><Icon.ChevronLeft size={16} /></button>
                <b aria-live="polite">{planTxt}{esPlanHoy || esPlanManana ? <small> · {diaEtq.toLowerCase()}</small> : null}</b>
                <button type="button" className="ph-nav-b" onClick={function () { moverDiaPlan(1); }}
                  aria-label="Día hábil siguiente"><Icon.ChevronRight size={16} /></button>
              </span>
              <span>{zonaPlan}</span>
              {!esPlanManana && <React.Fragment>{' · '}<button type="button" className="ph-enlace-osc" onClick={function () { setDiaPlan(diaManana); }}>Volver a mañana</button></React.Fragment>}
            </span>
            <span className="ph-cupos-dia" title={'Máximo de ' + meta + ' por inspector y día. Incluye inspecciones.'}>
              {semanaPlan.filas.filter(function (f) { return visitadores.indexOf(f.inspector) !== -1; }).map(function (f) {
                const u = f.dias[kPlan] ? f.dias[kPlan].total : 0;
                return (
                  <span key={f.inspector} className="ph-cupo" title={slotFor(planFecha, f.inspector).reason}>
                    {nombrePila(f.inspector)} <b>{bloqueoDelDia(bloqueos, planFecha, f.inspector) ? 'Bloqueado' : u >= meta ? 'Completo' : u + ' de ' + meta}</b>
                    <i aria-hidden="true"><i style={{ width: Math.min(100, Math.round(u / Math.max(1, meta) * 100)) + '%' }}></i></i>
                  </span>
                );
              })}
            </span>
          </div>
  );
  // «Casos de [Comunas 7 · 8 · 9 ▾]» (2026-12-09): de qué comunas salen los
  // casos de «Por agendar». Las inspecciones decretadas salen siempre.
  const etqComuna = function (c) { return c === 'RURAL' ? 'Rural' : c; };
  const textoCasosDe = casosDe.modo === 'todas' ? 'Todas las zonas'
    : zonaPlan + (casosDe.modo === 'mas' && casosDe.extra.length ? ' + ' + casosDe.extra.map(etqComuna).join(' · ') : '');
  const botonCasosDe = (
    <span className="ph-casos">
      <span className="ph-gris">Casos de</span>
      <button type="button" className="ph-casos-b" aria-haspopup="dialog" aria-expanded={menuCasos ? 'true' : 'false'}
        onClick={function (e) {
          if (menuCasos) { setMenuCasos(null); return; }
          const bt = e.currentTarget;
          const rc0 = bt.getBoundingClientRect();
          if (rc0.bottom > window.innerHeight - 8 || rc0.top < 0) bt.scrollIntoView({ block: 'center' });
          setMenuCasos(bt.getBoundingClientRect());
        }}>
        <span>{textoCasosDe}</span><Icon.Chevron size={14} />
      </button>
    </span>
  );
  const menuCasosDe = menuCasos && (
    <PopoverPR rect={menuCasos} etiqueta="De qué comunas salen los casos" onCerrar={function () { setMenuCasos(null); }}>
      <div className="ph-cd" role="radiogroup" aria-label="Casos de">
        {[['dia', 'Las ' + delDia + ' · ' + zonaPlan, 'El día es de su zona'], ['mas', 'Las ' + delDia + ' y otras comunas', ''],
          ['todas', 'Todas las zonas', '']].map(function (op) {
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
  // [valor, opción del menú, texto corto del encabezado]
  const estadosFiltroAg = [['asignada', 'Asignadas y programadas', 'Asignadas'], ['iniciada', 'Iniciadas', 'Iniciadas'],
    ['completada', 'Completadas', 'Completadas'], ['inspeccion', 'Inspecciones al lugar', 'Inspecciones']];
  const opcionesFiltroAg = function (campo) {
    return campo === 'estado'
      ? estadosFiltroAg.map(function (o) { return <option key={o[0]} value={o[0]}>{o[1]}</option>; })
      : insFiltro.map(function (n) { return <option key={n} value={n}>{nombreCorto(n)}</option>; });
  };
  const cambiarFiltroAg = function (campo) {
    return function (e) { const c = {}; c[campo] = e.target.value; setFiltroAg(c); };
  };
  // Encabezado de la Lista que es también el filtro: el <select> va
  // transparente sobre toda la celda (teclado y lector de pantalla intactos).
  function thFiltroAg(campo) {
    if (!overview && campo === 'inspector') return <th>Inspector</th>;
    const v = filtroAg[campo];
    const titulo = campo === 'estado' ? 'Estado' : 'Inspector';
    const corto = !v ? '' : campo === 'estado'
      ? ((estadosFiltroAg.find(function (o) { return o[0] === v; }) || [])[2] || v) : nombreCorto(v);
    return (
      <th className={'ph-th-f' + (v ? ' on' : '')}>
        <span className="ph-th-f-t">{titulo}{v && <b>: {corto}</b>}</span>
        <select value={v} onChange={cambiarFiltroAg(campo)} aria-label={'Filtrar por ' + titulo.toLowerCase()}>
          <option value="">{campo === 'estado' ? 'Todos los estados' : 'Todos los inspectores'}</option>
          {opcionesFiltroAg(campo)}
        </select>
      </th>
    );
  }
  // En la Lista (≥900) las cajas se ocultan por CSS: el filtro está en el
  // encabezado. Semana, Mes y el celular no tienen columnas y las conservan.
  const filtrosAg = (
    <div className={'ph-filtros' + (modo === 'tabla' ? ' ph-filtros-lista' : '')} role="group" aria-label="Filtrar">
      <label className={'ph-filtro' + (filtroAg.estado ? ' on' : '')}><span>Estado</span>
        <select value={filtroAg.estado} onChange={cambiarFiltroAg('estado')}>
          <option value="">Todos</option>
          {opcionesFiltroAg('estado')}
        </select></label>
      {overview && <label className={'ph-filtro' + (filtroAg.inspector ? ' on' : '')}><span>Inspector</span>
        <select value={filtroAg.inspector} onChange={cambiarFiltroAg('inspector')}>
          <option value="">Todos</option>
          {opcionesFiltroAg('inspector')}
        </select></label>}
      {conFiltro && (
        <button type="button" className="btn-texto btn-chico" onClick={function () { setFiltroAg({ estado: '', inspector: '' }); }}>Quitar filtros</button>
      )}
    </div>
  );
  // Cabecera de «Por agendar»: cuántas y de qué comunas.
  const cabPend = (
    <div className="ph-sub-fila">
      <h2 className="ph-sub">Por agendar<span>{rowsPend.length}</span></h2>
      {botonCasosDe}
    </div>
  );

  return (
    <div className="ph-pantalla">
      {cabecera}
      <p className="ph-frase">{frase}</p>
      <HojasFilaPR hoja="visitas" modo={modo} setModo={setModo} />
      {/* Buscando, la barra (semana/mes, «Hoy», filtros) no aplica a los resultados. */}
      {!buscando && <div className="ph-barra">
        {modo === 'semana' && _prNavPR(rangoSemana, function () { moverSemana(-1); }, function () { moverSemana(1); }, 'Semana')}
        {modo === 'mes' && _prNavPR(_AU_MESES[mesRef.mes] + ' de ' + mesRef.anio, function () { moverMes(-1); }, function () { moverMes(1); }, 'Mes')}
        {modo === 'tabla' && rowsListDias.length > 0 && (
          <button type="button" className="btn-neutro btn-chico" onClick={function () { anclarLista(''); }}
            title="Volver a hoy en la lista">Hoy</button>
        )}
        <span className="sp"></span>
        {filtrosAg}
      </div>}
      {otrosCasos}

      {/* Buscando, los resultados reemplazan la vista: la Lista, la Semana y
          el Mes no se pintan (las hojas modales, sí). Al borrar, vuelve tal cual. */}
      {!buscando && modo === 'tabla' && propuestas.length > 0 && !diaAbierto && (
        <div className="ph-lote" role="region" aria-label="Propuesta">
          <div><b>{propuestas.length} {propuestas.length === 1 ? 'fila llenada' : 'filas llenadas'} con la propuesta</b>
            <span>{proposalReason || 'Para el ' + planTxt.toLowerCase() + ', vencidas primero, solo su zona y un barrio por visitador.'}</span></div>
          <span className="sp"></span>
          <button type="button" className="btn-neutro btn-chico" onClick={quitarPropuesta}>Quitar la propuesta</button>
          <button type="button" className="btn-principal btn-chico" onClick={asignarPropuestas} disabled={!!proposalReason}>Asignar {propuestas.length === 1 ? 'la fila' : 'las ' + propuestas.length}</button>
        </div>
      )}
      {!buscando && modo === 'tabla' && marcadas.length > 0 && propuestas.length === 0 && (
        <div className="ph-lote" role="region" aria-label="Filas marcadas">
          <div><b>{marcadas.length} {marcadas.length === 1 ? 'marcada' : 'marcadas'}</b>
            <span>{selectionReason || capacityLabel(slotFor(diaLote, insLote)) + ' para ' + nombrePila(insLote) + ' el ' + _prDiaCorto(diaLote).toLowerCase()}</span></div>
          <span className="sp"></span>
          <label className="ph-lote-campo">Asignar a
            <select value={insLote} onChange={function (e) { setSelIns(e.target.value); }}>
              {visitadores.map(function (n) {
                const slot = slotFor(diaLote, n);
                return <option key={n} value={n} disabled={!!slot.reason}>{nombreCorto(n)} · {capacityLabel(slot)}</option>;
              })}
            </select></label>
          <label className="ph-lote-campo">para el
            <select value={diaLote} onChange={function (e) { setSelDia(e.target.value); }}>
              {opcionesFechaHoja(null, new Date(), 10).map(function (o) { return <option key={o.fecha} value={o.fecha}>{o.dia} · {o.zona}</option>; })}
            </select></label>
          <button type="button" className="btn-principal btn-chico" disabled={!marcadasVisitas.length || !insLote || !!selectionReason} onClick={asignarMarcadas}>
            Asignar {marcadasVisitas.length}</button>
          <button type="button" className="btn-neutro btn-chico" onClick={function () { setSel({}); }} aria-label="Quitar la marca">Quitar marca</button>
        </div>
      )}

      {!buscando && modo === 'tabla' && (
        <React.Fragment>
          {tablaProg(visList, true, 'No hay nada programado.', true,
            { cajaRef: cajaRef, onToco: tocoCaja, anclaIdx: anclaVis, hoyTxt: hoyTxt, porDias: true,
              mas: verMas, masN: Math.min(200, faltanAntes) })}
        </React.Fragment>
      )}
      {programarDe && (
        <DecretarHoja fila={programarDe} visitas={d0} usuario={usuario} soloProgramar
          onCerrar={function () { setProgramarDe(null); }}
          onListo={function () { invalidarCache('visitas'); cargar(); }} />
      )}

      {!buscando && modo === 'semana' && (canAssign || canInspect) && (
        <p className="ph-meta">{canAssign
          ? (_prTactil() ? 'Toca para mover' : 'Arrastra o toca para mover')
          : 'Toca una inspección para moverla de día, inspector u hora. Las visitas las agenda el admin.'}</p>
      )}
      {!buscando && modo === 'semana' && (
        <div className="ph-semv-con">
        <div className="ph-hoja">
          <div className="ph-semv" role="grid" aria-label="Semana de visitas por inspector"
            style={{ gridTemplateColumns: '120px repeat(5, minmax(120px, 1fr))' }}>
            <div className="ph-sem-h esq" role="columnheader"></div>
            {semana.dias.map(function (d, k) {
              const c = cuposDiaEquipo(capacityWeek, k, visitadores, meta, bloqueos);
              const hoy = d.fecha === hoyTxt;
              return (
                <div key={d.fecha} role="columnheader" className={'ph-sem-h' + (hoy ? ' hoy' : '') + (verPend && d.fecha === planFecha ? ' sel' : '')}>
                  {verPend && d.habil && parsearFecha(d.fecha).getTime() >= hoyD.getTime() ? (
                    <button type="button" className="ph-sem-hb" aria-pressed={d.fecha === planFecha ? 'true' : 'false'}
                      title="Ver lo que hay por agendar para este día"
                      onClick={function () { setDiaPlan(parsearFecha(d.fecha)); }}>
                      <b>{_prDiaCorto(d.fecha)}{hoy && <span className="ph-hoy">Hoy</span>}</b>
                      <span>{textoZonaDia(d.zona, true)} · {teamLabel(c)}</span>
                    </button>
                  ) : (
                    <React.Fragment>
                      <b>{_prDiaCorto(d.fecha)}{hoy && <span className="ph-hoy">Hoy</span>}</b>
                      <span>{textoZonaDia(d.zona, true)}{!d.habil ? ' · festivo' : bloqueoDelDia(bloqueos, d.fecha, '') && !c.usados ? '' : ' · ' + teamLabel(c)}</span>
                    </React.Fragment>
                  )}
                  {(bloqueosDelDia(bloqueos, d.fecha).length > 0 || (d.habil && canSetRules)) && (
                    <span className="ph-sem-bloq">{etiquetasBloq(d.fecha)}{botonBloquear(d.fecha)}</span>
                  )}
                </div>
              );
            })}
            {filasSemana.map(function (f) {
              return (
                <React.Fragment key={f.inspector}>
                  <div className="ph-sem-hr" role="rowheader">{nombreCorto(f.inspector)}
                    <small>{visitadores.indexOf(f.inspector) !== -1 ? 'máximo ' + meta + ' por día' : 'inspecciones'}</small></div>
                  {f.dias.map(function (dia, k) {
                    const dSem = semana.dias[k];
                    const kc = f.inspector + '|' + dSem.fecha;
                    // ¿Esta celda recibe la tarjeta que se arrastra? (visita: solo visitadores)
                    const bqC = bloqueoDelDia(bloqueos, dSem.fecha, f.inspector);
                    const slot = slotFor(dSem.fecha, f.inspector);
                    const puedeSoltar = function () {
                      const a = arrastreRef.current;
                      if (!a || !recibe(dSem) || bqC || !slot.free) return false;
                      return esInspeccionHoja(a) || visitadores.indexOf(f.inspector) !== -1;
                    };
                    return (
                      <div key={k} role="gridcell" className={'ph-sem-c' + (dSem.fecha === hoyTxt ? ' hoy' : '') + (dropCelda === kc ? ' drop' : '') + (bqC ? ' bloq' : '')}
                        title={slot.reason || undefined}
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
                        {!bqC && !slot.free && <small className="ph-gris">Completo · {slot.used}/{meta}</small>}
                        {dia.items.filter(function (it) { return pasaF(it.f); }).map(function (it, i) {
                          const caso = casoDeVisitaAudiencias(it.f);
                          const mov = movible(it.f);
                          const o = ov[it.f._idx];
                          return (
                            <button type="button" key={i} className={'ph-tv' + (it.tipo === 'insp' ? ' insp' : '') + (it.estado === 'completada' ? ' comp' : '') + (mov ? ' mov' : '')}
                              data-fila={it.f._idx} draggable={mov && !_prTactil() ? 'true' : undefined}
                              aria-label={(it.tipo === 'insp' && it.hora ? horaCortaInspeccion(it.hora) + ', ' : '') + caso.direccion + (mov ? '. Enter para moverla' : '')}
                              aria-haspopup={mov ? 'dialog' : undefined}
                              onDragStart={function (e) { arrastreRef.current = it.f; try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', caso.direccion); } catch (er) { /* sin dataTransfer */ } }}
                              onDragEnd={function () { arrastreRef.current = null; setDropCelda(''); }}
                              onClick={function (e) { if (mov) abrirPanelMov(e, it.f, false); else _prAbrirFicha(it.f); }}>
                              <b>{it.tipo === 'insp' && it.hora ? horaBonitaAudiencias(it.hora) + ' · ' : ''}{caso.direccion}</b>
                              <span>{titleCaseNombre(caso.barrio)}{it.tipo === 'insp' ? ' · inspección' : ''}</span>
                              <span className="ph-tv-caso">{_prCasoLinea(it.f, null, true)}</span>
                              {o && o.estado === 'guardando' ? <span className="ph-estv e-guarda"><i aria-hidden="true"></i>Guardando…</span>
                                : o && o.estado === 'error' ? <span className="ph-estv e-error"><i aria-hidden="true"></i>No se guardó</span>
                                : _prEstadoVisita(it.estado, it.tipo === 'insp' ? 'inspeccion' : 'visita')}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </div>
        </div>
        {verPend && (
          <section className="ph-semv-pend" aria-label={'Por agendar para el ' + planTxt}>
            <div className="ph-semv-pend-cab">
              <h2>Por agendar para el {planTxt.toLowerCase()}{esPlanHoy || esPlanManana ? <small> · {diaEtq.toLowerCase()}</small> : null}<span>{rowsPend.length}</span></h2>
              {botonCasosDe}
              <span className="ph-gris ph-semv-pend-ayuda">Toca otro día de la semana para ver sus casos.</span>
            </div>
            <div className="ph-semv-pend-l">
              {rowsPend.length ? rowsPend.map(function (rw, i) {
                if (!rw.f) return null;
                // Lo que se está agendando ya se ve en la semana: sale de la lista.
                const oo = ov[rw.f._idx];
                if (oo && (oo.estado === 'guardando' || oo.estado === 'ok') && oo.inspector) return null;
                const mov = movible(rw.f);
                return (
                  <button type="button" key={i} className={'ph-tv pend' + (rw.tipo === 'inspeccion' ? ' insp' : '') + (mov ? ' mov' : '')}
                    draggable={mov && !_prTactil() ? 'true' : undefined} aria-haspopup={mov ? 'dialog' : undefined}
                    onDragStart={function (e) { arrastreRef.current = rw.f; try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', rw.direccion); } catch (er) { /* sin dataTransfer */ } }}
                    onDragEnd={function () { arrastreRef.current = null; setDropCelda(''); }}
                    onClick={function (e) { if (mov) abrirPanelMov(e, rw.f, true, planFecha); else _prAbrirFicha(rw.f); }}>
                    <b>{rw.direccion}</b>
                    <span>{[rw.tipo === 'inspeccion' ? 'Inspección' : '', titleCaseNombre(rw.barrio), rw.comuna ? (rw.comuna === 'RURAL' ? 'Rural' : 'C' + rw.comuna) : ''].filter(Boolean).join(' · ')}</span>
                    <span className="ph-tv-caso">{_prCasoLinea(rw.f, { radicado: rw.radicado })}</span>
                    {(rw.nivel || rw.espera) && <span className={overview && rw.grupo === 'vencida' ? 'ph-pend-urg' : ''}>{overview ? rw.nivel || '' : ''}{overview && rw.nivel && rw.espera ? ' · ' : ''}{rw.espera}</span>}
                    {ov[rw.f._idx] && ov[rw.f._idx].estado === 'guardando' && <span className="ph-estv e-guarda"><i aria-hidden="true"></i>Guardando…</span>}
                  </button>
                );
              }) : <p className="ph-gris">Nada por agendar.</p>}
            </div>
          </section>
        )}
        </div>
      )}

      {!buscando && modo === 'mes' && (
        <MesGrillaPR etiqueta="Mes de visitas" semanas={mes} hoyTxt={hoyTxt} diaSel={diaMesV}
          onDia={function (f) { setDiaMesV(diaMesV === f ? '' : f); }}
          etiquetaDia={function (d) { return _prDiaCorto(d.fecha) + ': ' + (d.habil ? teamLabel(d.cupos) : 'festivo'); }}
          contenido={function (d) {
            return (
              <React.Fragment>
                <span className="ph-mes-l">{d.zona}</span>
                {(d.bloqueos || []).map(function (b) {
                  return <span key={b.id} className={'ph-mes-l ph-mes-bloq' + (b.inspector ? ' pers' : '')} title={b.motivo}>{textoBloqueoDia(b)}</span>;
                })}
                {d.habil && (d.bloqueos || []).some(function (b) { return !b.inspector; }) && !d.total ? null : d.habil ? (
                  <React.Fragment>
                    <span className="ph-mes-l"><b>{teamLabel(d.cupos)}</b></span>
                    <span className="ph-medida" aria-hidden="true"><i style={{ width: Math.min(100, d.cupos.total ? (d.cupos.total - d.cupos.libres) / d.cupos.total * 100 : 0) + '%' }}></i></span>
                    {/* Cómo está repartido el día (2026-12-03, decisión del usuario). */}
                    {(d.porInspector || []).length > 0 && (
                      <span className="ph-mes-rep">{d.porInspector.map(function (x) {
                        return <span key={x.inspector} title={titleCaseNombre(x.inspector) + ': ' + x.total}>{_prPrimerNombre(x.inspector)} <b>{slotFor(d.fecha, x.inspector).used >= meta ? 'Completo' : x.total}</b></span>;
                      })}</span>
                    )}
                    {d.hechas > 0 && <span className="ph-mes-l libre">{d.hechas} {d.hechas === 1 ? 'hecha' : 'hechas'}</span>}
                    {d.inspecciones > 0 && <span className="ph-mes-l insp">{_prPlural(d.inspecciones, 'inspección', 'inspecciones')}</span>}
                  </React.Fragment>
                ) : <span className="ph-mes-l desp">Festivo</span>}
              </React.Fragment>
            );
          }}
          franja={diaMesV ? (function () {
            const dMes = mes.reduce(function (a, s) { return a.concat(s); }, []).filter(function (d) { return d.fecha === diaMesV; })[0] || null;
            const dd = parsearFecha(diaMesV);
            const planeable = canAssign && dd && dMes && dMes.habil && dd.getTime() >= hoyD.getTime();
            const resumen = dMes ? (dMes.habil ? [dMes.zona, teamLabel(dMes.cupos),
              dMes.inspecciones ? _prPlural(dMes.inspecciones, 'inspección', 'inspecciones') : ''].filter(Boolean).join(' · ') : 'Festivo') : '';
            return (
              <DiaFranjaPR fechaTxt={diaMesV} hoyTxt={hoyTxt} resumen={resumen} onCerrar={function () { setDiaMesV(''); }}
                acciones={<React.Fragment>
                  {etiquetasBloq(diaMesV)}
                  {botonBloquear(diaMesV)}
                  {planeable && <button type="button" className="ph-enlace-osc" onClick={function () {
                    setDiaPlan(dd); setModo('tabla'); setDiaMesV('');
                    anclarLista(formatearFecha(dd));
                  }}>Planear este día</button>}
                  <button type="button" className="ph-enlace-osc" onClick={function () { irADia(diaMesV); }}>Ver la semana</button>
                </React.Fragment>}>
                {tablaProg(rowsDiaMesV, false, dMes && !dMes.habil ? 'Festivo: no se programan visitas.'
                  : 'Ese día no tiene nada programado.', false)}
              </DiaFranjaPR>
            );
          })() : null} />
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
