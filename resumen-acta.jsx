// El resumen y el acta de cada audiencia (2026-12-23, pedido del usuario): lo mismo en la Lista de
// Audiencias, en la hoja de la cita y en Procesos.
//   resumen → OBSERVACIONES_AUDIENCIA (guardarObservacionAudiencia), un solo texto por audiencia.
//   acta    → Word o PDF en una carpeta privada; solo se abre desde aquí (abrirActaAudiencia).
const { useState: useStateRA, useEffect: useEffectRA, useRef: useRefRA } = React;

const RESUMEN_MAX = 5000;          // igual que OBS_AUD_MAX del servidor
const ACTA_MAX_MB = 10;            // igual que ACTA_AUD_MAX_BYTES
// Lo recién guardado aquí manda sobre la copia de la agenda o de Procesos mientras esa se vuelve a leer.
const _raReciente = new Map();
const _RA_VIGENCIA_MS = 5 * 60000;
const _raBorradores = new Map();   // clave → texto sin guardar: cerrar la hoja no lo pierde

function _raGuardar(clave, valor) {
  _raReciente.set(clave, { valor, ts: Date.now() });
  window.dispatchEvent(new CustomEvent('cu-resumen-acta'));
}
function recienteRA(clave, delServidor) {
  const r = _raReciente.get(clave);
  return r && Date.now() - r.ts < _RA_VIGENCIA_MS ? r.valor : delServidor;
}
// Repinta a quien muestra resúmenes o actas cuando se guarda uno en otra parte de la pantalla.
function useRecientesRA() {
  const [, setN] = useStateRA(0);
  useEffectRA(() => {
    const f = () => setN(n => n + 1);
    window.addEventListener('cu-resumen-acta', f);
    return () => window.removeEventListener('cu-resumen-acta', f);
  }, []);
}

// Casilla del resumen. Enter salta de renglón; Ctrl+Enter guarda; Esc cierra y deja lo escrito para después.
function EditorResumenRA({ id, radicado, valor, rotulo = 'Resumen de la audiencia', onGuardado, onCerrar }) {
  const [base, setBase] = useStateRA(String((valor && valor.texto) || ''));   // lo que había al abrir
  const [texto, setTexto] = useStateRA(() => _raBorradores.has(id) ? _raBorradores.get(id) : base);
  const [guardando, setGuardando] = useStateRA(false);
  useRetenerCapa(guardando);
  const [error, setError] = useStateRA('');
  const cambio = texto.trim() !== base.trim();
  function escribir(t) { setTexto(t); _raBorradores.set(id, t); }
  async function guardar() {
    if (guardando) return;
    if (!cambio) { _raBorradores.delete(id); onCerrar(); return; }
    setGuardando(true); setError('');
    try {
      const r = await guardarObservacionAudiencia(id, texto.trim(), radicado, base);
      if (r && r.conflicto) {
        const otro = String((r.observacion && r.observacion.texto) || '');
        _raGuardar('r:' + id, r.observacion || null);
        setBase(otro); setGuardando(false);
        setError('Otra persona lo cambió mientras escribías. Ahora dice: «' + (otro || 'vacío') + '». Si guardas, queda el tuyo.');
        return;
      }
      const o = (r && r.observacion) || null;
      _raBorradores.delete(id);
      _raGuardar('r:' + id, o);
      if (onGuardado) onGuardado(id, o);
      onCerrar();
    } catch (e) {
      setGuardando(false);
      setError(textoFallo('No se guardó', e));
    }
  }
  return (
    <div className="ra-ed" data-sin-aviso="">
      <textarea autoFocus rows={4} maxLength={RESUMEN_MAX} value={texto} disabled={guardando} aria-label={rotulo}
        onKeyDown={e => {
          e.stopPropagation();
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); guardar(); }
          else if (e.key === 'Escape') { e.preventDefault(); onCerrar(); }
        }}
        onChange={e => escribir(e.target.value)} />
      {error && <p className="au-perror" role="alert">{error}</p>}
      <div className="ra-pie">
        {texto.length > RESUMEN_MAX - 500 && <small>{texto.length} de {RESUMEN_MAX}</small>}
        <button type="button" className="btn-neutro" disabled={guardando} onClick={() => { _raBorradores.delete(id); onCerrar(); }}>Cancelar</button>
        <button type="button" className="btn-principal" disabled={guardando || !cambio} aria-busy={guardando || undefined} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar'}</button>
      </div>
    </div>
  );
}

async function descargarActaRA(actuacionId) {
  const r = await abrirActaAudiencia(actuacionId);
  const bin = atob(r.base64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: r.mime }));
  const a = document.createElement('a');
  a.href = url; a.download = r.nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// «Abrir acta»: el Word baja al equipo y se abre desde ahí. Es una copia: lo que se corrija se sube con «Reemplazar».
function BotonActaRA({ id, texto = 'Abrir acta', clase = 'ra-enl' }) {
  const [estado, setEstado] = useStateRA('');
  async function abrir(e) {
    e.stopPropagation();
    setEstado('abriendo');
    try { await descargarActaRA(id); } catch (err) { await appAlert((err && err.message) || 'No se pudo abrir el acta.', { tono: 'error' }); }
    setEstado('');
  }
  return <button type="button" className={clase} disabled={!!estado} aria-busy={!!estado || undefined} onClick={abrir}>{estado ? 'Abriendo…' : texto}</button>;
}

// `acta` = { id, proceso, enlace, fecha } de la actuación; id = ACTUACIONES.ID.
function ActaRA({ acta, puede }) {
  const [estado, setEstado] = useStateRA('');
  const inputRef = useRefRA(null);
  const enlace = recienteRA('a:' + acta.id, acta.enlace) || '';
  async function enviar(datos, haciendo) {
    setEstado(haciendo);
    try {
      const r = await guardarActaAudiencia(Object.assign({ actuacionId: acta.id, procesoId: acta.proceso, conocido: enlace }, datos));
      if (r.conflicto) { _raGuardar('a:' + acta.id, r.enlace || ''); await appAlert(r.error, { tono: 'aviso', titulo: 'El acta cambió' }); }
      else _raGuardar('a:' + acta.id, r.enlace);
    } catch (e) { await appAlert(textoFallo('No se guardó el acta', e), { tono: 'error' }); }
    setEstado('');
  }
  async function elegido(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (/\.doc$/i.test(f.name)) return appAlert('Ese Word es del formato antiguo (.doc). Ábrelo en Word y guárdalo como .docx.', { tono: 'aviso', titulo: 'Guárdalo como .docx' });
    if (!/\.(docx|pdf)$/i.test(f.name)) return appAlert('El acta debe ser un Word (.docx) o un PDF.', { tono: 'aviso' });
    if (f.size > ACTA_MAX_MB * 1048576) return appAlert('El acta pesa más de ' + ACTA_MAX_MB + ' MB.', { tono: 'aviso' });
    if (enlace && !(await appConfirm('«' + f.name + '» reemplaza el acta que está guardada en la audiencia del ' + acta.fecha + '.', { titulo: '¿Reemplazar el acta?', btnOk: 'Reemplazar' }))) return;
    setEstado('Subiendo…');
    let base64;
    try {
      base64 = await new Promise((ok, no) => {
        const r = new FileReader();
        r.onload = () => ok(String(r.result || '').split(',')[1] || '');
        r.onerror = () => no(new Error('No se pudo leer el archivo.'));
        r.readAsDataURL(f);
      });
    } catch (err) { setEstado(''); return appAlert(err.message, { tono: 'error' }); }
    await enviar({ base64 }, 'Subiendo…');
  }
  async function quitar() {
    if (await appConfirm('La audiencia del ' + acta.fecha + ' queda sin acta. El archivo pasa a la papelera de Drive.', { titulo: '¿Quitar el acta?', btnOk: 'Quitar', tono: 'error' }))
      await enviar({ quitar: true }, 'Quitando…');
  }
  if (!enlace && !puede) return null;
  return (
    <div className="ra-acta">
      {estado ? <span role="status">{estado}</span> : <>
        {enlace && <BotonActaRA id={acta.id} />}
        {puede && <button type="button" className="ra-enl" onClick={() => inputRef.current.click()}>{enlace ? 'Reemplazar' : 'Subir acta'}</button>}
        {puede && enlace && <button type="button" className="ra-enl" onClick={quitar}>Quitar</button>}
        {puede && !enlace && <small>Word o PDF</small>}
      </>}
      {puede && <input ref={inputRef} type="file" hidden accept=".docx,.pdf" onChange={elegido} />}
    </div>
  );
}

// Resumen + acta de una audiencia. `acta` null si la audiencia aún no tiene resultado anotado.
function ResumenActaRA({ idResumen, radicado, resumen, acta, titulo, editable = true }) {
  useRecientesRA();
  const [edita, setEdita] = useStateRA(false);
  const o = idResumen ? recienteRA('r:' + idResumen, resumen) : null;
  const texto = String((o && o.texto) || '');
  const escribe = editable && !!idResumen && puede('observaciones');
  const subeActa = editable && puede('procesosGestionar');
  const enlace = acta && recienteRA('a:' + acta.id, acta.enlace);
  if (!texto && !escribe && !enlace && !(acta && subeActa)) return null;
  const pie = [o && o.por && nombrePropio(o.por), o && o.en].filter(Boolean).join(' · ');
  return (
    <div className="ra">
      {titulo && <h3>{titulo}</h3>}
      {edita ? <EditorResumenRA id={idResumen} radicado={radicado} valor={o} onCerrar={() => setEdita(false)} />
        : <>
          {texto && <p className="ra-txt">{texto}</p>}
          {texto && pie && <small className="ra-por">{pie}</small>}
          {escribe && <button type="button" className="ra-enl" onClick={() => setEdita(true)}>
            {_raBorradores.has(idResumen) ? 'Seguir con el resumen' : texto ? 'Editar resumen' : 'Escribir resumen'}</button>}
        </>}
      {acta && <ActaRA key={acta.id} acta={acta} puede={subeActa} />}
    </div>
  );
}
