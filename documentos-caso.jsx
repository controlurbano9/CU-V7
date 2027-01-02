// ═══════════════════════════════════════════════════════════════
// documentos-caso.jsx — «Citación» y «Orden preventiva» en Word (2026-12-28)
//
// Un botón para cada cosa (decisión del usuario): la cita solo reserva la audiencia, la orden de campo solo
// da el número, y estas dos hojas hacen el papel firmado con la cita que el caso ya tiene. El servidor llena
// el Word, guarda las personas en Procesos y deja todo en ACTUACIONES ([SEC:DocumentosCaso]).
// La misma hoja se abre desde la ficha de la visita, la cita de Audiencias y Procesos. Escanear la copia
// firmada es opcional y solo de la orden preventiva: las citaciones no se escanean. Nada de la entrega se marca.
// ═══════════════════════════════════════════════════════════════
const { useState: useStateDC, useEffect: useEffectDC, useRef: useRefDC } = React;

const DC_COPIA_MAX_MB = 10;      // igual que el servidor
const _ROL_CORTO_DC = { [ROL_INFRACTOR]: 'Infractor', [ROL_QUEJOSO]: 'Quejoso' };

// Quién firma el papel: con su firma puesta o a mano, después de imprimir.
function FirmaDC({ a }) {
  return a.aMano ? <>Sale sin firma: la firma a mano <b>{a.firma}</b>.</> : <>Sale con la firma de <b>{a.firma}</b>.</>;
}

// El caso con su audiencia, sus personas y sus papeles. `ref` como lo recibe documentosDelCaso (api.js).
function useDocumentosCaso(ref, activo, espera) {
  const clave = activo && ref ? JSON.stringify(ref) : '';
  const [s, setS] = useStateDC({ clave: '', estado: '', caso: null, error: '' });
  const [vuelta, setVuelta] = useStateDC(0);
  useEffectDC(() => {
    if (!clave) return undefined;
    let vivo = true;
    const poner = x => { if (vivo) setS(Object.assign({ clave, caso: null, error: '' }, x)); };
    setS(x => x.clave === clave && x.caso ? x : { clave, estado: 'cargando', caso: null, error: '' });
    const t = setTimeout(() => {
      documentosDelCaso(JSON.parse(clave)).then(r => poner(r.ajeno ? { estado: 'ajeno' } : { estado: 'listo', caso: r.caso }))
        .catch(e => poner({ estado: 'error', error: textoFallo('No se pudo leer el caso', e), definitivo: !!(e && e.definitivo) }));
    }, espera || 0);
    return () => { vivo = false; clearTimeout(t); };
  }, [clave, vuelta]);
  useEffectDC(() => {
    const f = () => setVuelta(n => n + 1);
    window.addEventListener('cu-documentos-caso', f);
    return () => window.removeEventListener('cu-documentos-caso', f);
  }, []);
  const mio = s.clave === clave && clave ? s : { estado: clave ? 'cargando' : '', caso: null, error: '' };
  return Object.assign({}, mio, { recargar: () => setVuelta(n => n + 1) });
}

function _bajarDC(r) {
  const bin = atob(r.base64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: r.mime }));
  const a = document.createElement('a');
  a.href = url; a.download = r.nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// El Word (o la copia escaneada) baja al equipo y se abre desde ahí.
function BotonAbrirDC({ id, copia, texto = 'Abrir Word', clase = 'btn-neutro' }) {
  const [abriendo, setAbriendo] = useStateDC(false);
  async function abrir() {
    setAbriendo(true);
    try { _bajarDC(await abrirDocumentoCaso(id, copia)); }
    catch (e) { await appAlert(textoFallo('No se pudo abrir', e), { tono: 'error' }); }
    setAbriendo(false);
  }
  return <button type="button" className={clase} disabled={abriendo} aria-busy={abriendo || undefined} onClick={abrir}>{abriendo ? 'Abriendo…' : texto}</button>;
}

function _leerBase64DC(f) {
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result || '').split(',')[1] || '');
    r.onerror = () => no(new Error('No se pudo leer el archivo.'));
    r.readAsDataURL(f);
  });
}

// Un papel: para quién, de cuándo, y sus dos botones.
function DocumentoDC({ doc, puedeCopia }) {
  const [subiendo, setSubiendo] = useStateDC(false);
  const [actualizando, setActualizando] = useStateDC(false);
  const inputRef = useRefDC(null);
  const docViejo = useRefDC(null);   // tras guardar bien: el doc nuevo que traiga la lista cierra la espera
  const reloj = useRefDC(null);       // seguro: si la lista no responde, a los 45 s se suelta el botón
  // La lista se vuelve a leer sola: cuando entregue otro objeto, la copia ya está a la vista.
  useEffectDC(() => {
    if (!actualizando) return;
    if (doc.copia !== docViejo.current.copia) {
      clearTimeout(reloj.current);
      setActualizando(false); setSubiendo(false);
    }
  }, [doc, actualizando]);
  useEffectDC(() => () => clearTimeout(reloj.current), []);
  async function elegido(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (!/^(application\/pdf|image\/(jpeg|png))$/.test(f.type)) return appAlert('La copia debe ser un PDF o una foto (JPG o PNG).', { tono: 'aviso' });
    if (f.size > DC_COPIA_MAX_MB * 1048576) return appAlert('La copia pesa más de ' + DC_COPIA_MAX_MB + ' MB.', { tono: 'aviso' });
    if (doc.copia && !(await appConfirm('«' + f.name + '» reemplaza la copia que ya está guardada.', { titulo: '¿Cambiar la copia?', btnOk: 'Cambiar' }))) return;
    setSubiendo(true);
    try {
      await guardarCopiaDocumento(doc.id, doc.copia, await _leerBase64DC(f));
      docViejo.current = doc;
      setActualizando(true);
      reloj.current = setTimeout(() => { setActualizando(false); setSubiendo(false); }, 45000);
    } catch (err) {
      setSubiendo(false);
      await appAlert(textoFallo('No se guardó la copia', err), { tono: 'error' });
    }
  }
  const orden = doc.tipo === 'preventiva';
  return (
    <li className="dc-doc">
      <span className="t"><b>{orden ? doc.destinatario : _ROL_CORTO_DC[doc.rol] || 'Citación'}</b>
        <small>{[!orden && doc.destinatario, doc.fecha, doc.audiencia && 'audiencia ' + String(doc.audiencia).split(' · ')[0],
          !doc.vigente && 'anterior'].filter(Boolean).join(' · ')}</small></span>
      <span className="b">
        <BotonAbrirDC id={doc.id} />
        {doc.copia && <BotonAbrirDC id={doc.id} copia texto="Ver copia" />}
        {puedeCopia && <button type="button" className="btn-neutro" disabled={subiendo} aria-busy={subiendo || undefined} onClick={() => inputRef.current.click()}>
          {subiendo ? (actualizando ? 'Actualizando…' : 'Subiendo…') : doc.copia ? 'Cambiar copia' : 'Escanear copia'}</button>}
        {puedeCopia && <input ref={inputRef} type="file" hidden accept="application/pdf,image/jpeg,image/png" onChange={elegido} />}
      </span>
    </li>
  );
}
function ListaDocumentosDC({ docs, titulo }) {
  if (!docs.length) return null;
  return <div className="dc-lista"><h4>{titulo}</h4><ul>{docs.map(d => <DocumentoDC key={d.id} doc={d} puedeCopia={d.tipo === 'preventiva' && puede('pedirCita')} />)}</ul></div>;
}
// Las dos listas de un caso, ya leído.
function PapelesCasoDC({ caso }) {
  const docs = (caso && caso.documentos) || [];
  return <>
    <ListaDocumentosDC titulo="Orden preventiva" docs={docs.filter(d => d.tipo === 'preventiva')} />
    <ListaDocumentosDC titulo="Citaciones" docs={docs.filter(d => d.tipo === 'citacion')} />
  </>;
}

const _CAMPOS_DC_HOJA = [['nombre', 'Nombre', 'text'], ['documento', 'Cédula', 'numeric'], ['direccion', 'Dirección', 'text'],
  ['telefono', 'Teléfono', 'tel'], ['correo', 'Correo', 'email']];
// Los datos de una persona. Si el caso tiene varias de ese rol, se elige cuál.
function PersonaDC({ p, caso, campos, onCambio, conTitulo }) {
  const suyas = caso.personas.filter(x => x.rol === p.rol);
  const pon = (k, v) => onCambio(Object.assign({}, p, { [k]: v }, k === 'nombre' ? { misma: false } : null));
  const v = personaDocVista(p, caso), generico = v !== p;
  const corto = _ROL_CORTO_DC[p.rol], cedVisita = cedulaDeVisitaDoc(p, caso);
  return (
    <fieldset className="au-pgrupo dc-per">
      {conTitulo && <legend>{corto}</legend>}
      {suyas.length > 0 && (
        <div className="au-res-campo" role="group" aria-label={'Persona: ' + corto}>Persona
          <div className="au-chips-per">
            {suyas.concat(null).map((x, i) => {
              const cual = suyas.findIndex(y => y.id ? y.id === p.id : !p.id && y.nombre === p.nombre);
              const on = x ? cual === i : cual < 0;
              // Volver a tocar la elegida no repone los datos: borraría lo corregido.
              return <ChipAU key={i} on={on}
                onClick={() => !on && onCambio(x ? Object.assign(personaDocVacia(p.rol), x) : personaDocInicial({ direccion: caso.direccion, barrio: caso.barrio }, p.rol, !campos.some(c => c[0] === 'direccion')))}>
                {x ? x.nombre + (x.porConfirmar ? ' · atendió, por confirmar' : '') : 'Otra persona'}</ChipAU>;
            })}
          </div>
        </div>)}
      {campos.map(([k, rotulo, modo]) => (
        <label className="au-res-campo" key={k}><span>{rotulo}{!(p.rol === ROL_QUEJOSO && k === 'nombre') && <em> · si se conoce</em>}</span>
          <input type="text" inputMode={modo} autoComplete="off" value={v[k]} disabled={generico && k !== 'nombre'} onChange={e => pon(k, e.target.value)} />
          {k === 'documento' && cedVisita && <small>La visita dice {cedVisita}. Escríbela si es suya.</small>}
          {generico && k === 'nombre' &&
            <small>Sin nombre, va al propietario, poseedor, constructor o responsable de la obra.</small>}
        </label>
      ))}
    </fieldset>
  );
}

function AudienciaDC({ a }) {
  return <dl className="dc-dl"><dt>Audiencia</dt><dd>{_auMayus(_auFechaLarga(a.fecha))} · {horaBonitaAudiencias(a.hora)}
    {a.sustanciador && <small>{nombrePropio(a.sustanciador)}</small>}</dd></dl>;
}

// Lo que comparten las dos hojas: leer el caso, guardar los datos escritos y generar sin duplicar.
function useGenerarDC(refCaso, inicial) {
  const [hecho, setHecho] = useStateDC(null);
  const D = useDocumentosCaso(refCaso, !hecho);
  const [caso, setCaso] = useStateDC(null);
  const [per, setPer] = useStateDC({});       // rol → persona escrita
  const [enviando, setEnviando] = useStateDC(false);
  useRetenerCapa(enviando);
  const [error, setError] = useStateDC('');
  const pedido = useRefDC(null);              // {clave, id}: el mismo id si no llegó la respuesta
  useEffectDC(() => {
    if (!D.caso || D.caso === caso) return;
    // Al volver a leer se conserva lo escrito, salvo lo que otra persona cambió.
    setPer(x => caso ? refrescarPersonasDoc(x, caso, D.caso) : inicial(D.caso));
    setCaso(D.caso);
  }, [D.caso]);
  async function generar(accion, datos, roles) {
    if (enviando) return;
    setEnviando(true); setError('');
    const cuerpo = Object.assign({}, refCaso, datos, { audiencia: caso.audiencia.texto, visto: { radicado: caso.radicado, direccion: caso.direccion } }), clave = JSON.stringify(cuerpo);
    if (!pedido.current || pedido.current.clave !== clave) pedido.current = { clave, id: _nuevoRequestId() };
    try {
      const r = await accion(Object.assign({ requestId: pedido.current.id }, cuerpo));
      pedido.current = null;
      if (r.ok) setHecho(r);
      else if (r.parecida) {
        const rol = roles[r.indice || 0], guardada = caso.personas.find(x => x.id === r.parecida.id);
        const si = await appConfirm(r.parecida.distinta ? 'Ibas a cambiar a ' + r.parecida.nombre + ' por ' + per[rol].nombre.trim() + '.' : 'En el caso ya está ' + r.parecida.nombre + '.', { titulo: '¿Es la misma persona?', btnOk: 'Sí, es la misma', btnCancel: 'No, es otra' });
        setPer(x => Object.assign({}, x, { [rol]: !si ? separarPersonaDoc(x[rol], r.parecida.distinta && guardada, caso)
          : r.parecida.distinta ? Object.assign({}, x[rol], { misma: true }) : guardada ? unirPersonaDoc(x[rol], guardada) : x[rol] }));
        setError(!si ? 'Se guardará como otra persona. Revisa sus datos y vuelve a generar.'
          : r.parecida.distinta ? 'Se corregirá el nombre guardado. Vuelve a generar.' : 'Quedaron los datos guardados. Revisa y vuelve a generar.');
      } else { setError(r.error || 'No se pudo generar.'); if (r.conflicto) D.recargar(); }
    } catch (e) {
      if (e && e.definitivo) pedido.current = null;
      setError(e && e.definitivo ? e.message : 'No llegó la respuesta. Toca otra vez el botón: si el Word ya se hizo, sale el mismo.');
    }
    setEnviando(false);
  }
  return { D, caso, per, setPer, hecho, enviando, error, generar };
}

// Mientras se lee el caso, o por qué no se puede.
function EsperaDC({ D }) {
  if (D.estado === 'ajeno') return <p className="au-aviso-linea">Este caso no es tuyo: la hace quien lo atiende o la oficina.</p>;
  if (D.estado === 'error') return D.definitivo ? <p className="au-aviso-linea" role="alert">{D.error}</p>
    : <ErrorCarga compacto titulo="No se pudo leer el caso." detalle={D.error} onReintentar={D.recargar} />;
  return <div aria-busy="true"><Esqueleto tipo="renglon" n={4} /></div>;
}

// ── Citación a audiencia: infractor, quejoso o los dos, un Word por cada uno ──
function CitacionHoja({ refCaso, onCerrar }) {
  const G = useGenerarDC(refCaso, c => ({ [ROL_INFRACTOR]: personaDocInicial(c, ROL_INFRACTOR), [ROL_QUEJOSO]: personaDocInicial(c, ROL_QUEJOSO) }));
  const [sel, setSel] = useStateDC({ [ROL_INFRACTOR]: true, [ROL_QUEJOSO]: false });
  const { caso, per, hecho } = G;
  const roles = [ROL_INFRACTOR, ROL_QUEJOSO].filter(r => sel[r]);
  const falta = !caso ? '' : faltaCitacion(caso, roles.map(r => per[r]));
  const boton = roles.length > 1 ? 'Generar las dos citaciones' : 'Generar citación';
  return (
    <HojaAU titulo="Citación" clase="au-pedir dc-hoja" onCerrar={onCerrar}>
      {hecho ? <>
        <div className="au-pconf ok"><p className="est">✓ {hecho.hechos.length > 1 ? 'Citaciones listas' : 'Citación lista'}</p></div>
        <FichaCasoAU caso={hecho.caso} />
        <ul className="dc-hechos">{hecho.hechos.map(d => <li key={d.id}><span><b>{_ROL_CORTO_DC[d.rol]}</b><small>{d.destinatario}</small></span><BotonAbrirDC id={d.id} /></li>)}</ul>
        <button type="button" className="btn-principal au-preservar" onClick={onCerrar}>Listo</button>
      </> : !caso ? <EsperaDC D={G.D} /> : <>
        <FichaCasoAU caso={caso} />
        {!caso.audiencia ? <p className="au-aviso-linea">El caso no tiene audiencia. Primero pide la cita.</p>
          : caso.cerrado ? <p className="au-aviso-linea">El expediente está cerrado: ya no se cita.</p>
          : !caso.puedeCitar ? <p className="au-aviso-linea">No tienes permiso para citar en este caso.</p> : <>
          <AudienciaDC a={caso.audiencia} />
          {caso.documentos.some(d => d.tipo === 'preventiva' && d.vigente) && <p className="au-res-nota">Este caso ya tiene orden preventiva, que también cita al responsable.</p>}
          {roles.some(r => caso.documentos.some(d => d.tipo === 'citacion' && d.vigente && d.rol === r)) &&
            <p className="au-res-nota">Ya hay citación para {roles.filter(r => caso.documentos.some(d => d.tipo === 'citacion' && d.vigente && d.rol === r)).map(r => 'el ' + _ROL_CORTO_DC[r].toLowerCase()).join(' y ')}. Si generas, sale otra.</p>}
          <fieldset className="au-pgrupo"><legend>¿A quién se cita?</legend>
            <div className="dc-quien">{[ROL_INFRACTOR, ROL_QUEJOSO].map(r => (
              <label className="check-tap" key={r}><input type="checkbox" checked={sel[r]} onChange={e => setSel(Object.assign({}, sel, { [r]: e.target.checked }))} /><span>{_ROL_CORTO_DC[r]}</span></label>
            ))}</div></fieldset>
          {roles.map(r => <PersonaDC key={r} p={per[r]} caso={caso} campos={_CAMPOS_DC_HOJA} conTitulo onCambio={p => G.setPer(Object.assign({}, per, { [r]: p }))} />)}
          <p className="au-res-nota"><FirmaDC a={caso.audiencia} /></p>
          {G.error && <p className="au-perror" role="alert">{G.error}</p>}
          <button type="button" className="btn-principal au-preservar" disabled={!!falta || G.enviando} aria-busy={G.enviando || undefined}
            onClick={() => G.generar(generarCitacion, { destinatarios: roles.map(r => personaParaServidor(per[r], caso)) }, roles)}>
            {G.enviando ? 'Generando…' : falta || boton}</button>
        </>}
      </>}
    </HojaAU>
  );
}

// ── Orden de suspensión preventiva: da el número y hace el Word con la cita del caso ──
function PreventivaHoja({ refCaso, onCerrar }) {
  const G = useGenerarDC(refCaso, c => ({ [ROL_INFRACTOR]: personaDocInicial(c, ROL_INFRACTOR, true) }));
  const [barrio, setBarrio] = useStateDC('');
  const { caso, per, hecho } = G;
  const p = per[ROL_INFRACTOR];
  const previa = caso && caso.documentos.find(d => d.tipo === 'preventiva');
  const no = !caso ? '' : caso.noPreventiva || (!caso.direccion ? 'El caso no tiene la dirección de la obra. Complétala en la visita.'
    : !caso.audiencia ? 'El caso no tiene audiencia. Primero pide la cita.' : '');
  const falta = !caso || no ? '' : !caso.barrio && !barrio.trim() ? 'Escribe el barrio de la obra' : faltaPersonaDoc(p);
  return (
    <HojaAU titulo="Orden preventiva" clase="au-pedir dc-hoja" onCerrar={onCerrar}>
      {hecho ? <>
        <div className="au-pconf ok"><p className="est">✓ Orden preventiva</p><p className="h ord">{hecho.numero}</p></div>
        <FichaCasoAU caso={hecho.caso} />
        <p className="au-res-nota">Imprime dos juegos por ambas caras: uno para el responsable de la obra y otro para devolver firmado.</p>
        <div className="au-pbotones"><button type="button" className="btn-neutro" onClick={onCerrar}>Listo</button>
          <BotonAbrirDC id={hecho.hechos[0].id} clase="btn-principal" /></div>
      </> : !caso ? <EsperaDC D={G.D} /> : <>
        <FichaCasoAU caso={caso} />
        {no ? <p className="au-aviso-linea">{no}</p> : <>
          <AudienciaDC a={caso.audiencia} />
          {previa && <p className="au-res-nota">Sale otro Word con el mismo número {caso.numero}.</p>}
          {!caso.barrio && <label className="au-res-campo">Barrio de la obra<input type="text" autoComplete="off" value={barrio} onChange={e => setBarrio(e.target.value)} /></label>}
          <PersonaDC p={p} caso={caso} campos={_CAMPOS_DC_HOJA.slice(0, 2).map(x => x[0] === 'nombre' ? ['nombre', 'Responsable de la obra', 'text'] : x)}
            onCambio={x => G.setPer({ [ROL_INFRACTOR]: x })} />
          <p className="au-res-nota"><FirmaDC a={caso.audiencia} /></p>
          {G.error && <p className="au-perror" role="alert">{G.error}</p>}
          <button type="button" className="btn-principal au-preservar" disabled={!!falta || G.enviando} aria-busy={G.enviando || undefined}
            onClick={() => G.generar(generarOrdenPreventiva, Object.assign({ responsable: personaParaServidor(p, caso) }, caso.barrio ? {} : { barrio: barrio.trim() }), [ROL_INFRACTOR])}>
            {G.enviando ? 'Generando…' : falta || 'Generar orden'}</button>
        </>}
      </>}
    </HojaAU>
  );
}

// ── En la ficha de la visita: la audiencia, el N° de orden, un botón para cada cosa y los papeles ──
function AudienciaOrdenDC({ f, usuario, viva, completa, participa, cita, citaTxt, ordenEnFicha, accCita }) {
  const [hoja, setHoja] = useStateDC('');   // '' | orden | citacion | preventiva
  const rad = String(f['RADICADO'] || '').trim(), direccion = String(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '');
  const ordenF = normOrdenAudiencias(ordenPoliciaDe(f)) ? ordenPoliciaDe(f) : '';
  const oficina = puede('procesosGestionar', usuario), pide = puede('pedirCita', usuario);
  const conCaso = !!(rad || ordenF);
  const actua = (viva || completa) && conCaso && (pide || oficina) && (participa || oficina || puede('verTodo', usuario));
  // Medio segundo: al pasar rápido por varias fichas no se pregunta por todas.
  const caso = { radicado: rad, ordenPolicia: ordenF, direccion };
  const refCaso = Object.assign({ idVisita: String(f['ID_VISITA'] || '') }, caso);
  const D = useDocumentosCaso(refCaso, actua, 500);
  const c = D.caso;
  const aud = c && c.audiencia;
  const hayCita = !!cita || !!aud;
  const prev = ordenPreventivaDe(f) || (c && c.documentos.some(d => d.tipo === 'preventiva') ? c.numero : '');
  const orden = ordenF || prev || (c && c.numero) || '';
  // La fecha ya va en la cabecera de la ficha; aquí solo la que esa no trae.
  const textoCita = citaTxt ? '' : (aud ? [_fechaFV(aud.fecha), aud.hora].join(' · ') : '');
  const mira = actua && D.estado !== 'ajeno';
  const esperando = actua && D.estado === 'cargando';
  const sinDato = esperando ? 'Comprobando…' : 'Sin pedir';
  // Pedirla o moverla lo decide la ficha (accionAudienciaFicha): nunca se ofrece una segunda.
  const bCita = mira && accCita && !(accCita.modo === 'pedir' && hayCita) ? accCita : null;
  const bPrev = mira && viva && oficina && !orden && !/^OFICIO/i.test(rad);
  const bOrden = mira && viva && !oficina && !orden && !!screenAccess(usuario)['nueva-visita'];
  const bCitacion = mira && pide && (viva || hayCita);
  const conOrden = !!orden && !(ordenEnFicha && orden === ordenF && !prev);
  if (!textoCita && !citaTxt && !conOrden && !(mira && viva) && !(c && c.documentos.length)) return null;
  const cerrar = () => setHoja('');
  // Cada acción va en el renglón del dato que cambia.
  const filaCita = !!(textoCita || (mira && viva && !citaTxt));
  const botonCita = bCita && <button type="button" className="fv-btn" disabled={bCita.espera} aria-busy={bCita.espera || undefined} onClick={bCita.abrir}>{bCita.texto}</button>;
  const falta = !hayCita && !esperando && (bPrev || bCitacion)
    ? 'Para la ' + [bPrev && 'orden preventiva', bCitacion && 'citación'].filter(Boolean).join(' o la ') + (veTodasLasAudiencias(usuario) ? ', primero programa la audiencia.' : ', primero pide la cita.') : '';
  return (
    <section className="fv-sec">
      <h3 className="fv-bt">Audiencia y orden</h3>
      <dl className="fv-dl fv-dl-acc">
        {(textoCita || (mira && viva && !citaTxt)) && <FilaFV l="Audiencia" a={filaCita && botonCita}><span className={cita && cita.urgente ? 'alta' : undefined}>{textoCita || sinDato}</span></FilaFV>}
        {(conOrden || (mira && viva && !orden)) && <FilaFV l="N° de orden" a={bOrden && <button type="button" className="fv-btn" onClick={() => setHoja('orden')}>Pedir orden</button>}>{orden || sinDato}{prev && prev === orden && <small> · Orden preventiva</small>}</FilaFV>}
      </dl>
      {/* Lo que todavía no se puede no sale apagado: lo dice el renglón de abajo. */}
      {((bCita && !filaCita) || ((bPrev || bCitacion) && hayCita)) && <div className="dc-acc">
        {!filaCita && botonCita}
        {bPrev && hayCita && <button type="button" className="fv-btn" onClick={() => setHoja('preventiva')}>Orden preventiva</button>}
        {bCitacion && hayCita && <button type="button" className="fv-btn" onClick={() => setHoja('citacion')}>Generar citación</button>}
      </div>}
      {falta && <p className="fv-nota">{falta}</p>}
      {c && <PapelesCasoDC caso={c} />}
      {c && oficina && viva && hayCita && c.documentos.some(d => d.tipo === 'preventiva') && !c.noPreventiva &&
        <button type="button" className="fv-lnk" onClick={() => setHoja('preventiva')}>Corregir la orden preventiva</button>}
      {D.estado === 'error' && !D.definitivo && <p className="fv-nota" role="alert">No se pudieron leer las citaciones.{' '}
        <button type="button" className="fv-lnk" onClick={D.recargar}>Reintentar</button></p>}
      {hoja === 'orden' && <PedirCitaGlobal usuario={usuario} modo="orden" casoInicial={caso}
        onCerrar={() => { cerrar(); _avisarDocsCaso(); }} />}
      {hoja === 'citacion' && <CitacionHoja refCaso={refCaso} onCerrar={cerrar} />}
      {hoja === 'preventiva' && <PreventivaHoja refCaso={refCaso} onCerrar={cerrar} />}
    </section>
  );
}

// ── En el formulario de la visita: la orden que ya se dio desde la oficina ──
function OrdenPreventivaVisitaDC({ numero, refCaso }) {
  const D = useDocumentosCaso(refCaso, navigator.onLine);
  const doc = D.caso && D.caso.documentos.find(d => d.tipo === 'preventiva');
  return (
    <div className="dc-prev">
      <b>N° {numero}</b>
      {doc && <small>{doc.fecha} · {nombrePropio(doc.por)} · firma de {doc.firma}</small>}
      {doc && doc.audiencia && <small>Audiencia: {doc.audiencia}</small>}
      {doc && <BotonAbrirDC id={doc.id} />}
    </div>
  );
}

// ── En la cita y en Procesos: el botón y los papeles ──
// `children(botón, lista)`: Procesos los pone en sitios distintos de la ficha.
function CitacionesDC({ refCaso, activo, puedeCitar, bloqueo, boton, children }) {
  const [abierta, setAbierta] = useStateDC(false);
  const D = useDocumentosCaso(refCaso, activo);
  const c = D.caso;
  const ajeno = D.estado === 'ajeno';
  const elBoton = !ajeno && activo && puedeCitar && !(c && (!c.audiencia || c.cerrado)) ? boton(() => setAbierta(true), !!bloqueo) : null;
  const lista = c && c.documentos.length > 0 ? <PapelesCasoDC caso={c} /> : null;
  return <>
    {children ? children(elBoton, lista) : <>{elBoton}{lista}</>}
    {abierta && <CitacionHoja refCaso={refCaso} onCerrar={() => setAbierta(false)} />}
  </>;
}
