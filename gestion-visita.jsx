// ═══════════════════════════════════════════════════════════════
// gestion-visita.jsx — La gestión del admin sobre una visita
//
//   useGestionVisita   estado (fila ocupada, panel de inspectores abierto) y
//                      las acciones: asignar, crear el seguimiento ya
//                      asignado, desasignar y completar. Quien la aloja da
//                      la lista de visitas y cómo recargarla.
//   GestionVisita      las acciones de la ficha (prop `gestion` de FichaVisita):
//                      programar o reasignar van junto a cuándo y quién
//                      (SlotGestionFV, con portal); las demás, en el pie.
//
// Salió de buscar.jsx el 2026-11-03 (decisión del usuario: el admin gestiona
// también desde la ficha que abre Inicio). La usan Buscar (panel y «Ver
// datos») y el modal «Ver datos» de las demás pantallas
// (visita-detail-modal.jsx), con las mismas confirmaciones.
// ═══════════════════════════════════════════════════════════════
const { useState: useStateGV, useRef: useRefGV, useMemo: useMemoGV, useEffect: useEffectGV } = React;

function useGestionVisita({ datos, recargar }) {
  const [busyFila, setBusyFila] = useStateGV(null);           // _idx de fila en proceso
  // Qué se está haciendo en esa fila, en palabras: «Completando…». Los botones
  // solo se apagaban y no se sabía si el toque había entrado.
  const [haciendo, setHaciendo] = useStateGV('');
  const ocupar = (fila, texto) => { setHaciendo(texto); setBusyFila(fila); };
  const [asignandoFila, setAsignandoFila] = useStateGV(null); // _idx con panel de inspector abierto
  // La barra vive en un elemento que el modal guarda: las acciones leen la
  // lista y la recarga vigentes por ref, no las del render que la creó.
  const datosRef = useRefGV(datos);
  datosRef.current = datos;
  const recargarRef = useRefGV(recargar);
  recargarRef.current = recargar;
  const filaDe = (fila) => (datosRef.current || []).find(x => x._idx === fila);

  // La respuesta puede perderse en el segundo salto de Google con la
  // escritura ya hecha: ante un error se recarga igual para mostrar lo que
  // quedó en BD.
  async function avisarError(e) {
    invalidarCache('visitas'); recargarRef.current();
    await appAlert(e.message, { tono: 'error', titulo: tituloFallo('No se hizo el cambio', e) });
  }

  async function asignar(fila, inspector, f, fechaAsignacion, expediente, config) {
    // La confirmación del relevo de una INICIADA va en asignarVisitaAdmin
    // (visita-card.jsx), compartida con la Semana de Inicio.
    ocupar(fila, 'Asignando…');
    try {
      if (await asignarVisitaAdmin(fila, inspector, f || filaDe(fila), fechaAsignacion, expediente, datosRef.current, config)) {
        setAsignandoFila(null);
        await recargarRef.current();
      }
    } catch (e) {
      if (avisoConflictoAsignacion(e)) setAsignandoFila(null);
      await avisarErrorAsignacion(e, recargarRef.current);
    } finally { setBusyFila(null); }
  }

  async function asignarNuevaVisita(filaOrigen, inspector, fechaAsignacion, expediente, config) {
    const slot = assignmentCapacity(datosRef.current, null, fechaAsignacion || hoyDDMMAAAA(), inspector, config);
    if (slot.reason) {
      await appAlert(slot.reason, { titulo: 'No se pudo asignar', tono: 'aviso' });
      return;
    }
    ocupar(filaOrigen, 'Creando la visita…');
    try {
      const fOrigen = filaDe(filaOrigen);
      const r = await gasPost({
        accion: 'crearNuevaVisitaAsignada',
        radicadoConocido: (fOrigen && fOrigen['RADICADO']) || '',
        idVisita: (fOrigen && fOrigen['ID_VISITA']) || '',
        fila: filaOrigen, inspector,
        fechaAsignacion: fechaAsignacion || hoyDDMMAAAA(),
        // Sin expediente explícito la visita nueva hereda el de su hermana.
        expediente: expediente || '',
      });
      if (r && r.ok === false) throw new Error(r.error || 'Error desconocido');
      invalidarCache('visitas');
      setAsignandoFila(null);
      await recargarRef.current();
      await appAlert('Visita N°' + (r.nVisita || '?') + ' creada y asignada a ' + inspector + '.',
        { tono: 'exito', titulo: 'Nueva visita asignada' });
    } catch (e) {
      if (avisoConflictoAsignacion(e)) {
        setAsignandoFila(null);
        await avisarErrorAsignacion(e, recargarRef.current);
      } else await avisarError(e);
    }
    setBusyFila(null);
  }

  async function desasignar(f) {
    const fila = f._idx;
    const rad = f['RADICADO'];
    const ok = await appConfirm(
      '¿Quitar asignación de ' + (rad || 'este radicado') + '?\n' +
      (estadoBuscarDe(f) === 'INICIADO'
        ? 'Vuelve a pendiente, sin inspector. Lo que se haya diligenciado queda guardado.'
        : 'Volverá a estado PENDIENTE.'),
      { titulo: 'Desasignar', btnOk: 'Desasignar', peligro: true }
    );
    if (!ok) return;
    ocupar(fila, 'Desasignando…');
    try {
      const plan = planAsignacionVisita(f, { quitar: true });
      if (plan.bloqueo) throw new Error(plan.bloqueo);
      await enviarAsignacionVisita(plan.payload);
      await recargarRef.current();
    } catch (e) { await avisarErrorAsignacion(e, recargarRef.current); }
    finally { setBusyFila(null); }
  }

  async function completar(fila, fechaAsig) {
    // Paridad V2: si la visita tiene orden de suspensión preventiva
    // (SUSPENSION=SI + N° ORDEN DE POLICIA) y NO tiene oficio de vigilancia
    // generado aún, ofrecer generarlo antes de completar.
    const f = filaDe(fila);
    const suspSi = f && (f['SUSPENSION DE LA OBRA'] || '').toString().trim().toUpperCase() === 'SI';
    const tieneOrden = f && (f['N° ORDEN DE POLICIA'] || f['N ORDEN DE POLICIA'] || '').toString().trim();
    const sinOficio = f && !(f['LINK_SOLICITUD_VIGILANCIA'] || '').toString().trim();
    const requiereVigilancia = !!(f && suspSi && tieneOrden && sinOficio);

    let oficioGenerado = null;
    if (requiereVigilancia) {
      // Tres salidas del aviso: «Generar oficio» (true) genera y sigue;
      // «Completar sin oficio» ('alt') sigue sin generar; cerrarlo — Esc, el
      // fondo o «Cancelar» (false) — no hace nada. Antes «Cancelar» era el
      // botón de completar sin oficio, y cerrar el aviso completaba igual.
      const generar = await appConfirm(
        'Esta visita tiene orden de suspensión preventiva y aún no se ha generado el oficio de Vigilancia Policía.\n\n¿Generar el oficio antes de completar?',
        { tono: 'aviso', titulo: 'Solicitud de vigilancia pendiente',
          btnOk: 'Generar oficio', btnAlt: 'Completar sin oficio', btnCancel: 'Cancelar' }
      );
      if (generar === false) return;
      if (generar === true) {
        ocupar(fila, 'Generando el oficio de vigilancia…');
        try {
          const idCarpeta = extraerIdCarpetaDrive(f['LINK_DRIVE'] || '');
          if (!idCarpeta) {
            await appAlert('La visita no tiene carpeta de Drive asociada.', { tono: 'aviso', titulo: 'Sin carpeta' });
            setBusyFila(null);
            return;
          }
          oficioGenerado = await generarSolicitudVigilancia({
            fila: f._idx,
            idCarpetaVisita: idCarpeta,
            radicado:        f['RADICADO'] || '',
            radicadoConocido: f['RADICADO'] || '',
            idVisita: f['ID_VISITA'] || '',
            // La celda puede llegar como Date serializada a ISO: el nombre del
            // archivo salía «…_20260924T05:00:00.000Z». Se manda DD/MM/YYYY.
            fechaVisita:     formatearFecha(f['FECHA DE VISITA']) || '',
            nOrdenPolicia:   f['N° ORDEN DE POLICIA'] || f['N ORDEN DE POLICIA'] || '',
            direccion:       f['DIRECCION INFRACCION'] || f['DIRECCION'] || '',
            barrio:          f['BARRIO/VEREDA'] || f['BARRIO'] || '',
          });
          // Con la orden ya escaneada, deja armado el PDF único para la
          // policía (solicitud + orden). Sin orden todavía no arma nada.
          await armarSolicitudUnificada(f._idx, idCarpeta, f['RADICADO'] || '', f['ID_VISITA'] || '');
        } catch (e) {
          await appAlert(textoFallo('No se generó el oficio', e) + '\n\nLa visita NO se marcó como completada.', { tono: 'error', titulo: 'Error' });
          setBusyFila(null);
          return;
        }
        setBusyFila(null);
      }
    }

    // Antes el oficio se generaba en silencio y se pasaba directo a
    // «¿Marcar como COMPLETADO?»: parecía que no se había generado. Se avisa
    // y se ofrece abrirlo — el clic en «Abrir oficio» es un gesto nuevo, así
    // que window.open no lo bloquea el navegador (tras la espera sí lo haría).
    if (oficioGenerado && oficioGenerado.linkDoc) {
      const avisos = [oficioGenerado.aviso, oficioGenerado.avisoLink].filter(Boolean).join('\n\n');
      const abrir = await appConfirm(
        (oficioGenerado.yaExistia
          ? 'El oficio de Vigilancia Policía ya existía en la carpeta de la visita.'
          : 'Oficio de Vigilancia Policía generado en la carpeta de la visita.')
        + (avisos ? '\n\n' + avisos : ''),
        { tono: avisos ? 'aviso' : 'info', titulo: 'Oficio de vigilancia', btnOk: 'Abrir oficio', btnCancel: 'Seguir' }
      );
      if (abrir) window.open(oficioGenerado.linkDoc, '_blank', 'noopener,noreferrer');
    }

    // Si no está lista para cerrar, se dice qué falta antes de confirmar.
    const faltan = entregablesFaltantes(f);
    const cual = queVisita(f);
    const ok = await appConfirm((cual ? cual + '\n\n' : '') + (faltan.length
      ? 'A esta visita le falta: ' + faltan.join(' · ') + '.\n\n¿Marcarla como COMPLETADO de todas formas?'
      : '¿Marcar como COMPLETADO?'), {
      tono: faltan.length ? 'aviso' : 'info', titulo: 'Completar visita',
      btnOk: faltan.length ? 'Completar igual' : 'Completar',
    });
    if (!ok) return;
    ocupar(fila, 'Completando…');
    try {
      const dias = fechaAsig ? diasDesde(fechaAsig) : '';
      const cerrar = (soloPendientes) => gasPost({
        accion: 'completarRegistro', fila,
        radicadoConocido: (f && f['RADICADO']) || '',
        idVisita: (f && f['ID_VISITA']) || '',
        dias: dias || '',
        fecha: hoyDDMMAAAA(),
        ...(soloPendientes ? { soloPendientes: true } : {}),
      });
      let r = await cerrar();
      // Cerrada, pero algo de después falló: se dice y se repite solo eso.
      while (r && r.pendiente && r.pendiente.length) {
        const falta = r.pendiente.map(p => (p === 'citacion' ? 'registrar la citación' : 'dejar los documentos de solo lectura'));
        if (!(await appConfirm('La visita quedó completada, pero no se pudo ' + falta.join(' ni ') + '.',
          { tono: 'aviso', titulo: 'Completada con algo pendiente', btnOk: 'Reintentar', btnCancel: 'Dejarlo así' }))) break;
        r = await cerrar(true);
      }
      // PDF del acta al cierre (best-effort): sin esto, LINK_PDF_ACTA nunca
      // se poblaba y el botón "Acta" abría el Sheet en vez del PDF.
      if (f && (f['LINK_XLSX_ACTA'] || '').trim() && !(f['LINK_PDF_ACTA'] || '').trim()) {
        generarPdfActaDesdeSheet(
          f._idx,
          f['LINK_XLSX_ACTA'],
          f['RADICADO'] || '',
          extraerIdCarpetaDrive(f['LINK_DRIVE'] || ''),
          f['ID_VISITA'] || ''
        ).catch(e => console.warn('[completar] pdf acta best-effort:', e.message));
      }
      invalidarCache('visitas');
      await recargarRef.current();
    } catch (e) { await avisarError(e); }
    setBusyFila(null);
  }

  // Reabrir una completada (2026-11-12, decisión del usuario): vuelve a
  // INICIADO para corregir datos y volver a generar el acta o el informe.
  // Después se completa otra vez con «Completar». El backend vacía el PDF del
  // acta (completar arma uno nuevo) y no borra nada de Drive.
  async function reabrir(fila) {
    const f = filaDe(fila);
    const rad = (f && f['RADICADO']) || '';
    const quien = f ? primerVisitador(visitadoresBD(f)) : '';
    const ok = await appConfirm(
      '¿Reabrir ' + (rad || 'esta visita') + '?\n\n' +
      'Vuelve a INICIADO' + (quien ? ' a nombre de ' + quien : '') + ': se puede corregir y volver a generar ' +
      'el acta, el registro fotográfico o el informe. Cuando esté lista, márcala otra vez con «Completar».',
      { tono: 'aviso', titulo: 'Reabrir visita', btnOk: 'Reabrir' }
    );
    if (!ok) return;
    ocupar(fila, 'Reabriendo…');
    try {
      const r = await gasPost({
        accion: 'reabrirVisita', fila,
        radicadoConocido: rad,
        idVisita: (f && f['ID_VISITA']) || '',
      });
      if (r && r.ok === false) throw new Error(r.error || 'Error desconocido');
      invalidarCache('visitas');
      await recargarRef.current();
    } catch (e) { await avisarError(e); }
    setBusyFila(null);
  }

  // Anular un radicado registrado por error (2026-12-17, decisión del
  // usuario): todas sus visitas pasan a ANULADO y salen de la app; la fila
  // queda en el Sheet con el motivo. Sin «deshacer» en la app.
  async function anular(f, motivo) {
    const rad = String((f && f['RADICADO']) || '').trim();
    const ok = await appConfirm(
      '¿Anular el radicado ' + rad + '?\n\n' +
      'Sale de la app con todas sus visitas. Queda en el Sheet con el motivo («' + motivo + '»); ' +
      'para volver a usarlo hay que corregir esa fila.',
      { titulo: 'Anular radicado', btnOk: 'Anular', peligro: true }
    );
    if (!ok) return false;
    ocupar(f._idx, 'Anulando…');
    try {
      const r = await anularRadicado(rad, motivo);
      if (r && r.ok === false) throw new Error(r.error || 'Error desconocido');
      setAsignandoFila(null);
      await recargarRef.current();
      await appAlert('Radicado ' + rad + ' anulado.', { tono: 'exito', titulo: 'Anulado' });
      return true;
    } catch (e) { await avisarError(e); return false; }
    finally { setBusyFila(null); }
  }

  async function correct(row, changes) {
    ocupar(row._idx, 'Guardando…');
    try {
      const result = await corregirRadicado(row, changes);
      if (!result.ok) throw new Error(result.error);
      setAsignandoFila(null);
      await recargarRef.current({ row: row._idx, previous: claveRadicado(row.RADICADO), radicado: result.radicado });
    } catch (e) {
      if (!e.respuesta?.conflicto && !e.respuesta?.filaMovida) throw e;
      setAsignandoFila(null);
      await avisarError(e);
    } finally {
      setBusyFila(null);
    }
  }

  return { datos, busyFila, haciendo, asignandoFila, setAsignandoFila, asignar, asignarNuevaVisita, desasignar, completar, reabrir, anular, correct };
}

// La versión de la fila y el formulario se abren juntos. Una recarga
// en segundo plano no debe hacer pasar un borrador viejo por uno nuevo.
function CorrectionPanel({ f, busy, onSave, onCancel }) {
  const [source] = useStateGV(() => ({ row: f, values: correctionFields(f) }));
  const initial = source.values;
  const [fields, setFields] = useStateGV(initial);
  const [error, setError] = useStateGV('');
  const [looking, setLooking] = useStateGV(false);
  const address = normalizarDireccion(fields.direccion).toUpperCase().replace(/\s+/g, ' ');
  const original = normalizarDireccion(initial.direccion).toUpperCase().replace(/\s+/g, ' ');
  const changes = correctionChanges(initial, fields);
  useCapa(true, () => { if (!busy) onCancel(); }, { sucia: () => Object.keys(changes).length > 0 });
  const edit = patch => {
    setError('');
    setFields(prev => ({ ...prev, ...patch }));
  };

  useEffectGV(() => {
    if (address === original || !address) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const match = await lookupRegistrationPlace(address, await _cargarIdxBarriosBQ());
        if (active && match.place) {
          const { barrio, comuna } = match.place;
          setFields(prev => ({ ...prev, barrio, comuna }));
        }
      } catch {
        // Sin catastro se elige de la lista, igual que al registrar.
      } finally {
        if (active) setLooking(false);
      }
    }, 700);
    return () => { active = false; clearTimeout(timer); };
  }, [address, original]);

  function changeAddress(value) {
    const key = normalizarDireccion(value).toUpperCase().replace(/\s+/g, ' ');
    if (key === address) return edit({ direccion: value });
    const reset = key === original;
    setLooking(!reset && !!key);
    edit({ direccion: value, barrio: reset ? initial.barrio : '', comuna: reset ? initial.comuna : '' });
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || looking || !Object.keys(changes).length) return;
    if ('radicado' in changes && !formaRadicadoValida(fields.radicado)) return setError('Escribe 11 dígitos o un radicado de la forma AAAA-NNNNNN.');
    if ('fechaRadicado' in changes && !fields.fechaRadicado) return setError('Falta la fecha de radicado.');
    if ('direccion' in changes && !address) return setError('Falta la dirección.');
    if (('direccion' in changes || 'barrio' in changes) && !fields.barrio) return setError('Elige el barrio o la vereda.');
    if ((changes.direccion || changes.barrio) && !fields.comuna) return setError('Elige la comuna o la zona rural.');
    if ('denunciante' in changes && !changes.denunciante) return setError('Escribe el nombre del denunciante.');
    try {
      await onSave(source.row, changes);
    } catch (e) {
      setError(e.message || 'No se pudieron guardar los cambios.');
    }
  }

  const districts = barriosAlfabetico();
  const input = (key, label, props) => (
    <label className={key === 'denunciante' ? 'rr-campo rr-ancho' : 'rr-campo'}>
      <span className="rr-lbl">{label}</span>
      <input className="input-campo" value={fields[key]} autoComplete="off"
        onChange={e => edit({ [key]: e.target.value })} {...props} />
    </label>
  );
  return (
    <form className="correction-panel" onSubmit={submit}>
      <fieldset disabled={busy}>
        <legend>Editar datos</legend>
        <div className="rr-campos">
          {input('radicado', 'Radicado', { autoFocus: true })}
          {input('fechaRadicado', 'Fecha de radicado', { type: 'date', max: _isoBQ(new Date()) })}
          {input('denunciante', 'Denunciante')}
          {input('direccion', 'Dirección de la infracción', { onChange: e => changeAddress(e.target.value) })}
          {input('referencia', 'Referencia (opcional)', { maxLength: 500 })}
          <label className="rr-campo">
            <span className="rr-lbl">Barrio o vereda</span>
            <select className="input-campo" disabled={looking} value={fields.barrio}
              onChange={e => edit({ barrio: e.target.value, comuna: _BARRIO_A_COMUNA[e.target.value.toUpperCase()] || '' })}>
              <option value="">{looking ? 'Buscando en catastro…' : 'Elige el barrio o la vereda'}</option>
              {fields.barrio && !districts.some(o => o.b === fields.barrio) && <option>{fields.barrio}</option>}
              {districts.map(o => <option key={o.b} value={o.b}>{o.l}</option>)}
            </select>
          </label>
          <label className="rr-campo">
            <span className="rr-lbl">Comuna</span>
            <select className="input-campo" disabled={looking} value={fields.comuna}
              onChange={e => edit({ comuna: e.target.value })}>
              <option value="" disabled>Elige la comuna</option>
              {fields.comuna && !BARRIOS_POR_COMUNA.some(o => o.comuna === fields.comuna) &&
                <option value={fields.comuna}>{fields.comuna === 'RURAL' ? 'Zona rural' : fields.comuna}</option>}
              {BARRIOS_POR_COMUNA.map(o => <option key={o.comuna} value={o.comuna}>{o.label}</option>)}
            </select>
          </label>
          {error && <span role="alert" className="rr-ayuda rr-err rr-ancho">{error}</span>}
          <div className="rr-botones rr-ancho">
            <button type="button" className="vc-btn" onClick={onCancel}>Cancelar</button>
            <button type="submit" className="vc-btn vc-btn-cta" disabled={busy || looking || !Object.keys(changes).length} aria-busy={busy || undefined}>
              {busy ? 'Guardando…' : 'Guardar cambios'}
            </button>
          </div>
        </div>
      </fieldset>
    </form>
  );
}

// Motivo de la anulación: uno de los frecuentes u otro escrito. Obligatorio.
function PanelAnularRadicado({ f, busy, onAnular, onCancelar }) {
  const [opcion, setOpcion] = useStateGV('');
  const [otro, setOtro] = useStateGV('');
  const [intentado, setIntentado] = useStateGV(false);
  const motivo = opcion === 'otro' ? otro.trim() : opcion;
  const falta = !motivo || motivo.length < 4;
  const id = 'anu-' + f._idx;
  return (
    <fieldset className="anu-panel" aria-describedby={intentado && falta ? id + '-err' : undefined}>
      <legend>¿Por qué se anula {String(f['RADICADO'] || '').trim()}?</legend>
      {MOTIVOS_ANULAR_RADICADO.concat(['otro']).map(m => (
        <label key={m} className="anu-op">
          <input type="radio" name={id} value={m} checked={opcion === m} disabled={busy}
            onChange={() => setOpcion(m)} />
          <span>{m === 'otro' ? 'Otro motivo' : m}</span>
        </label>
      ))}
      {opcion === 'otro' && (
        <input type="text" className="input-campo anu-otro" aria-label="Otro motivo" maxLength={300}
          value={otro} disabled={busy} autoFocus onChange={e => setOtro(e.target.value)} />
      )}
      {intentado && falta && <span className="rr-ayuda rr-err" id={id + '-err'}>Elige o escribe el motivo.</span>}
      <p className="anu-nota">Sale de la app con todas sus visitas; la fila queda en el Sheet.</p>
      <div className="anu-botones">
        <button type="button" className="vc-btn" disabled={busy} onClick={onCancelar}>Cancelar</button>
        <button type="button" className="vc-btn anu-btn" disabled={busy} aria-busy={busy || undefined}
          onClick={() => { setIntentado(true); if (!falta) onAnular(motivo); }}>
          {busy ? 'Anulando…' : 'Anular radicado'}
        </button>
      </div>
    </fieldset>
  );
}

// ═══════════════════════════════════════════════════════════════
// La barra de gestión: se inyecta en la ficha (prop `gestion` de
// FichaVisita), en el panel de Buscar y en «Ver datos».
// Reasignar conserva el estado de una INICIADA (con confirmación);
// completar ofrece el oficio de vigilancia; el seguimiento («+ Nueva
// visita») se apoya en la última visita del caso.
//   f            la visita que muestra la ficha
//   todas        las visitas de su caso (f incluida)
//   acciones     lo que devuelve useGestionVisita
//   onNuevaVisita(filaBase, nVisita)  abre el formulario del seguimiento
// ═══════════════════════════════════════════════════════════════
function GestionVisita({ f, todas, inspectores, acciones, onNuevaVisita }) {
  const ficha = React.useContext(SlotGestionFV) || {};
  const { busyFila, asignandoFila, setAsignandoFila } = acciones;
  // El estado como lo agrupa Buscar (estadoBuscarDe): «PQR PENDIENTE» es una
  // pendiente y una fila CERRADO (V2 cerrada por otra vía o NO COMPETENCIA)
  // no se gestiona.
  const est = estadoBuscarDe(f);
  const busy = busyFila === f._idx;
  const trabajando = busyFila != null && (busy || todas.some(x => x._idx === busyFila)) ? acciones.haciendo : '';
  const abierto = asignandoFila === f._idx;

  // Buscar puede separar radicados escritos con espacios. Para reabrir y
  // crear un seguimiento se comprueba la lista completa con la clave de BD.
  const abierta = est === 'COMPLETADO'
    ? findOtherLiveVisit(f, acciones.datos || todas)
    : todas.find(x => ['ASIGNADO', 'INICIADO'].includes(estadoBuscarDe(x)));
  const ordenadas = useMemoGV(() => numerarVisitasRadicado(todas), [todas]);
  const filaBase = ordenadas.length ? ordenadas[ordenadas.length - 1].f : null;
  const radicadoReal = esRadicadoDeCaso(String(f['RADICADO'] || '').trim().toUpperCase());
  const totalVisitas = ordenadas.filter(x => x.n != null).length;
  const canAssign = puede('asignar');
  const canComplete = puede('completar');
  const puedeNueva = canAssign && !!filaBase && radicadoReal;
  const panelNuevaAbierto = !!filaBase && asignandoFila === ('nueva:' + filaBase._idx);

  const abrirPanel = (id) => setAsignandoFila(asignandoFila === id ? null : id);
  // La inspección al lugar sin iniciar no se asigna ni se reasigna aquí: su
  // día, hora e inspector se cambian en Programación, que revisa la hora
  // (2026-11-09; antes en la Agenda). Asignar desde aquí movía su día sin mirar la hora.
  // Al devolverla ya no hay DILIGENCIA, pero el decreto sigue en la fila.
  const inspection = est === 'PENDIENTE' ? esInspeccionHoja(f) : esInspeccionLugar(f);
  const inspSinIniciar = inspection && est !== 'INICIADO';
  // Reabrir: solo una completada y solo si el caso no tiene otra visita en
  // curso (dos iniciadas del mismo radicado no se distinguen en las listas).
  // Las filas V2 «COMPLETADA» también entran (estadoBuscarDe las pliega).
  const decision = accionVisita(f, SESSION_V6.leer(), acciones.datos || todas, new Date());
  const puedeReabrir = decision.accion === 'reabrir';
  // Seguimiento: completada y sin otra visita viva del caso (una PENDIENTE
  // también cuenta: sobre ella va «Asignar»).
  const conNueva = puedeNueva && est === 'COMPLETADO' && !abierta;
  const canSchedule = canAssign && ['PENDIENTE', 'ASIGNADO', 'INICIADO'].includes(est);
  // Anular: el caso entero sin ninguna visita empezada (puedeAnularCaso).
  const casoAnulable = canAssign && puedeAnularCaso(todas);
  const anulando = asignandoFila === ('anular:' + f._idx);
  const canCorrect = puede('radicar') && canCorrectCase(f, acciones.datos || todas);
  const correcting = canCorrect && asignandoFila === 'correct:' + f._idx;
  // «Más» (tarjeta única, 2026-12-18): lo poco usado — desasignar, anular,
  // agregar reiterado. Tampoco los avisos («ya tiene
  // una visita abierta», «Visita N en curso»): la ficha enlaza la otra visita.
  const conDesasignar = canAssign && (est === 'ASIGNADO' || est === 'INICIADO') && !inspection;
  const conReiterado = puede('reiterados') && radicadoReal && est !== 'CERRADO';
  // Completada con seguimiento posible: a la vista queda «+ Nueva visita»; lo demás, en «Más».
  const nuevaVista = conNueva && !!onNuevaVisita;
  const reabrirEnMas = puedeReabrir && nuevaVista;
  const hayMas = conDesasignar || casoAnulable || conReiterado || canCorrect || reabrirEnMas
    || (nuevaVista && asignandoFila !== 'nueva:' + filaBase._idx);
  // Inspección al lugar sin iniciar (2026-12-23, decisión del usuario): la
  // barra sale también aquí y su botón abre el panel «Mover» de la Agenda,
  // que revisa las horas. Mismo permiso que esa hoja: admin y supervisores.
  const conInspeccion = inspSinIniciar && (est === 'PENDIENTE' || est === 'ASIGNADO')
    && !bloqueoEdicionHoja(f, SESSION_V6.leer()) && screenAccess(SESSION_V6.leer() || {}).agenda;
  const irInspeccion = () => window.dispatchEvent(new CustomEvent('cu-ir-agenda-inspeccion', { detail: {
    fecha: esInspeccionLugar(f) ? formatearFecha(f['FECHA ASIGNACION VISITA'] || '') : '',
    fila: f._idx, radicado: String(f['RADICADO'] || '').trim() } }));
  const conPrincipal = conInspeccion || (canAssign && est === 'PENDIENTE' && !inspSinIniciar)
    || (canAssign && (est === 'ASIGNADO' || est === 'INICIADO') && !inspSinIniciar)
    || (canComplete && est === 'INICIADO') || puedeReabrir || conNueva;
  // Sin acciones propias no hay barra.
  if (!conPrincipal && !hayMas) return null;
  // Con solo «Agregar reiterado» tampoco: la barra no se abre para eso en una
  // visita que no tiene nada más que gestionar.
  if (!conPrincipal && !conDesasignar && !casoAnulable && !canCorrect) return null;
  // «Cancelar» desaparece al tocarlo: el foco vuelve a «Más».
  const focoEnMas = e => { const s = e.currentTarget.closest('.bq-gestion'); requestAnimationFrame(() => { const x = s && s.querySelector('.bq-mas-gestion summary'); if (x) x.focus(); }); };
  const cerrarMas = e => { const d = e.currentTarget.closest('details'); if (d) d.open = false; };

  // Lo que cambia cuándo y quién va junto a esos datos, arriba, con su panel.
  const reasigna = canAssign && !inspSinIniciar && ['PENDIENTE', 'ASIGNADO', 'INICIADO'].includes(est);
  const programar = (reasigna || conInspeccion) && ficha.slot && ReactDOM.createPortal((
    <>
      {reasigna && (
        <button type="button" className="fv-btn" disabled={busy} aria-expanded={abierto} onClick={() => abrirPanel(f._idx)}>
          {abierto ? 'Cancelar' : est === 'PENDIENTE' && !pendienteAsignada(f) ? 'Asignar' : 'Reasignar'}
        </button>
      )}
      {conInspeccion && (
        <button type="button" className="fv-btn" onClick={irInspeccion}>
          {esInspeccionLugar(f) ? 'Cambiar programación' : 'Programar inspección'}
        </button>
      )}
      {reasigna && abierto && (
        <div className="fv-slot-panel">
          <PanelSeleccionInspector rows={acciones.datos}
            f={f} busy={busy} abierto={abierto} inspectores={inspectores}
            accion="asignar" conFecha conExpediente onAsignar={acciones.asignar} />
        </div>
      )}
    </>
  ), ficha.slot);

  return (
    <section className="bq-gestion" aria-label="Gestión">
      {programar}
      <div className="bq-seg">
        {trabajando && <span className="bq-haciendo" role="status"><span className="spinner-btn" aria-hidden="true" /> {trabajando}</span>}
        {/* Lleno solo con la visita lista para cerrar; si falta algo es un
            botón normal y el aviso dice qué (completar). Así no compite
            con «Continuar visita» de la cabecera. */}
        {canComplete && est === 'INICIADO' && (
          <button type="button" className={'vc-btn' + (entregablesFaltantes(f).length ? '' : ' vc-btn-cta')} disabled={busy}
            onClick={() => acciones.completar(f._idx, f['FECHA ASIGNACION VISITA'])}>
            <Icon.Check size={14} /> Completar
          </button>
        )}
        {puedeReabrir && !reabrirEnMas && (
          <button type="button" className="vc-btn" disabled={busy}
            title="Vuelve a INICIADO para corregir y volver a generar el acta o el informe"
            onClick={() => acciones.reabrir(f._idx)}>
            <Icon.Edit size={14} /> Reabrir
          </button>
        )}
        {conNueva && (
          <>
            {/* «+ Nueva visita» abre el formulario; «Asignar nueva visita» (en «Más») crea la fila ya asignada. */}
            {onNuevaVisita && <button type="button" className="vc-btn"
              disabled={busyFila === filaBase._idx}
              onClick={() => onNuevaVisita(filaBase, totalVisitas + 1)}>
              + Nueva visita
            </button>}
            {(!nuevaVista || panelNuevaAbierto) && <button type="button" className="vc-btn" disabled={busyFila === filaBase._idx}
              onClick={e => { if (nuevaVista) focoEnMas(e); abrirPanel('nueva:' + filaBase._idx); }}>
              {panelNuevaAbierto ? 'Cancelar' : 'Asignar nueva visita'}
            </button>}
          </>
        )}
        {hayMas && (
          <details className="bq-mas-gestion"
            onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}
            onKeyDown={e => { if (e.key === 'Escape' && e.currentTarget.open) { e.nativeEvent.stopPropagation(); e.currentTarget.open = false; e.currentTarget.querySelector('summary').focus(); } }}>
            <summary className="vc-btn">Más <Icon.Chevron size={14} /></summary>
            <div className="bq-mas-menu" role="menu">
              {nuevaVista && !panelNuevaAbierto && (
                <button type="button" role="menuitem" disabled={busyFila === filaBase._idx}
                  onClick={e => { cerrarMas(e); abrirPanel('nueva:' + filaBase._idx); }}>Asignar nueva visita</button>
              )}
              {reabrirEnMas && (
                <button type="button" role="menuitem" disabled={busy}
                  title="Vuelve a INICIADO para corregir y volver a generar el acta o el informe"
                  onClick={e => { cerrarMas(e); acciones.reabrir(f._idx); }}>Reabrir</button>
              )}
              {conDesasignar && (
                <button type="button" role="menuitem" disabled={busy}
                  onClick={e => { cerrarMas(e); acciones.desasignar(f); }}>Desasignar</button>
              )}
              {conReiterado && (
                <button type="button" role="menuitem"
                  onClick={e => { cerrarMas(e); window.dispatchEvent(new CustomEvent('cu-agregar-reiterado', { detail: { fila: f._idx } })); }}>
                  Agregar reiterado
                </button>
              )}
              {canCorrect && (
                <button type="button" role="menuitem" disabled={busy}
                  onClick={e => { cerrarMas(e); abrirPanel('correct:' + f._idx); }}>Editar datos</button>
              )}
              {casoAnulable && (
                <button type="button" role="menuitem" className="peligro" disabled={busy}
                  onClick={e => { cerrarMas(e); abrirPanel('anular:' + f._idx); }}>Anular radicado</button>
              )}
            </div>
          </details>
        )}
      </div>
      {correcting && <CorrectionPanel key={f._idx} f={f} busy={busy} onSave={acciones.correct}
        onCancel={() => setAsignandoFila(null)} />}
      {anulando && (
        <PanelAnularRadicado f={f} busy={busy} onCancelar={() => setAsignandoFila(null)}
          onAnular={motivo => acciones.anular(f, motivo)} />
      )}
      {conNueva && (
        <PanelSeleccionInspector rows={acciones.datos}
          f={filaBase} busy={busyFila === filaBase._idx} abierto={panelNuevaAbierto}
          inspectores={inspectores} accion="nueva" conFecha conExpediente enfocar={nuevaVista}
          onAsignar={acciones.asignar} onAsignarNuevaVisita={acciones.asignarNuevaVisita} />
      )}
    </section>
  );
}

window.useGestionVisita = useGestionVisita;
window.GestionVisita    = GestionVisita;
