// ═══════════════════════════════════════════════════════════════
// v6/semana-visitas.jsx — Calendario semanal de Inicio (lunes a viernes).
//
// Sustituye a la sección «Asignadas por hacer», que era exactamente su
// columna de hoy. La regla que sostiene todo el componente:
//
//   CADA VISITA SE QUEDA EN SU DÍA.
//
// Registrar no es visitar: el inspector puede hacer la visita el martes y
// registrarla el jueves. Apilar lo atrasado en "hoy" sería reagendarlo, y el
// calendario dejaría de decir cuándo se hizo el trabajo. Lo que lleva días
// sin iniciarse se avisa en Alertas (home.jsx), no moviéndolo de sitio.
//
// Toda la lógica de reparto vive en utils.js (rangoSemana, fechaAgendaVisita,
// agruparSemana) y está cubierta por tests/semana-visitas.test.js: los .jsx
// no se pueden require() desde node, así que aquí solo se pinta.
// ═══════════════════════════════════════════════════════════════
const { useState: useStateSV, useEffect: useEffectSV, useMemo: useMemoSV } = React;

const SV_PREFS = 'cu_semana_v1';
const SV_ROTULOS = ['lun', 'mar', 'mié', 'jue', 'vie'];
const SV_MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const SV_MOVIL = '(max-width: 899px)';

function _svPrefs() {
  try { return JSON.parse(sessionStorage.getItem(SV_PREFS)) || {}; } catch (e) { return {}; }
}

// Guarda una parte de las preferencias sin pisar las demás: la semana, el
// filtro de inspector y la vista «Semana / Día» de Inicio comparten la misma
// entrada y cada uno se escribe cuando cambia.
function _svPrefsGuardar(cambio) {
  try { sessionStorage.setItem(SV_PREFS, JSON.stringify(Object.assign(_svPrefs(), cambio))); } catch (e) {}
}

// "15 – 19 sep", y "29 sep – 3 oct" cuando la semana cruza de mes.
function _svRango(dias) {
  const a = dias[0], b = dias[dias.length - 1];
  const mesA = SV_MESES[a.getMonth()], mesB = SV_MESES[b.getMonth()];
  if (mesA === mesB) return a.getDate() + ' – ' + b.getDate() + ' ' + mesB;
  return a.getDate() + ' ' + mesA + ' – ' + b.getDate() + ' ' + mesB;
}

function _svMismoDia(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// ── Ruta del día (2026-10-14) ──────────────────────────────────
// Decisiones del usuario: dos opciones — las visitas propias o las de todo el
// equipo (salen juntos en el carro) —; las ajenas solo se ven aquí, dirección
// y nombre, sin abrir la ficha; arranca en la ubicación actual y sigue el
// recorrido más corto (rutaMasCortaDesde, utils.js). Entra lo que falta
// visitar: la iniciada ya se visitó (se inicia en el sitio).
const SV_DIAS_LARGOS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes'];

function _svPorVisitar(f) {
  const e = normalizarEstado(f['ESTADO VISITA'] || f[13] || '');
  return e !== 'COMPLETADO' && e !== 'INICIADO';
}

function _svPuntoFila(f) {
  const lat = normalizarCoord(f['LATITUD'], 'lat');
  const lon = normalizarCoord(f['LONGITUD'], 'lon');
  if (lat != null && lon != null) return { lat, lon };
  return puntoDesdeTextoCoord(String(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '')) || null;
}

function RutaDia({ dia, datos, miNombre, onCerrar }) {
  const { mias, equipo, hechas } = useMemoSV(() => {
    const eq = agruparSemana(datos, [dia], { esAdmin: true, inspector: '' }).porDia[0];
    const mi = miNombre ? agruparSemana(datos, [dia], { esAdmin: false, miNombre }).porDia[0] : [];
    const mias = mi.filter(_svPorVisitar), equipo = eq.filter(_svPorVisitar);
    return { mias, equipo, hechas: { mias: mi.length - mias.length, equipo: eq.length - equipo.length } };
  }, [datos, dia, miNombre]);
  const [alcance, setAlcance] = useStateSV(mias.length ? 'mias' : 'equipo');
  const cerrarRef = React.useRef(null);

  useEffectSV(() => {
    if (cerrarRef.current) cerrarRef.current.focus();
    const onKey = (e) => { if (e.key === 'Escape') onCerrar(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const lista = alcance === 'mias' ? mias : equipo;
  const nHechas = hechas[alcance];
  // El mismo orden de las tarjetas (2026-10-22): el que le dieron a mano o,
  // si no, el recorrido más corto desde la Alcaldía.
  const orden = useMemoSV(() => ordenarVisitasDia(lista, formatearFecha(dia)).map((f) => {
    const dir = String(f['DIRECCION INFRACCION'] || f['DIRECCION'] || '').trim();
    return { f, dir, punto: _svPuntoFila(f) };
  }), [lista, dia]);
  const tramos = linksRutaMaps(orden);

  const titulo = 'Ruta del ' + SV_DIAS_LARGOS[dia.getDay() - 1] + ' ' + dia.getDate();
  const aMano = lista.some((f) => ordenDiaDe(f, formatearFecha(dia)) != null);
  const sub = aMano ? 'En el orden del día' : 'El recorrido más corto desde la Alcaldía';

  return (
    <div className="dlg-overlay" onClick={onCerrar}>
      <div className="dlg ruta" role="dialog" aria-modal="true" aria-labelledby="ruta-tit"
        onClick={(e) => e.stopPropagation()}>
        <div className="dlg-grip" aria-hidden="true" />
        <div className="ruta-head">
          <div>
            <div className="ruta-tit" id="ruta-tit">{titulo}</div>
            <div className="ruta-sub" aria-live="polite">{sub}</div>
          </div>
          <button ref={cerrarRef} type="button" className="ruta-x" aria-label="Cerrar" onClick={onCerrar}>
            <Icon.Close size={18} />
          </button>
        </div>

        {mias.length > 0 && mias.length !== equipo.length && (
          <div className="ruta-seg" role="group" aria-label="Qué visitas entran en la ruta">
            {[['mias', 'Mis visitas', mias.length], ['equipo', 'Todo el equipo', equipo.length]].map(([k, t, n]) => (
              <button key={k} type="button" aria-pressed={alcance === k}
                className={alcance === k ? 'activo' : ''} onClick={() => setAlcance(k)}>
                {t} <span className="ruta-seg-n">{n}</span>
              </button>
            ))}
          </div>
        )}

        {orden.length === 0 ? (
          <div className="ruta-vacio">No queda nada por visitar este día.</div>
        ) : (
          <ol className="ruta-lista">
            {orden.map((p, i) => (
              <li key={p.f._idx || i} className="ruta-parada">
                <span className="ruta-n" aria-hidden="true">{i + 1}</span>
                <div className="ruta-txt">
                  <div className="ruta-dir">{puntoDesdeTextoCoord(p.dir) ? 'Punto GPS' : (p.dir || 'Sin dirección')}</div>
                  {p.f['REFERENCIA_DIRECCION'] && <div className="ruta-ref">{p.f['REFERENCIA_DIRECCION']}</div>}
                  <div className="ruta-meta">
                    {[ubicacionCortaVisita(p.f), alcance === 'equipo' ? nombreCortoVisita(p.f) : ''].filter(Boolean).join(' · ')}
                    {!p.punto && <span className="ruta-aprox">{ubicacionCortaVisita(p.f) || alcance === 'equipo' ? ' · ' : ''}ubicación por dirección</span>}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}

        {nHechas > 0 && (
          <div className="ruta-nota">
            {nHechas === 1 ? '1 visita ya iniciada o completada no entra.' : nHechas + ' visitas ya iniciadas o completadas no entran.'}
          </div>
        )}

        {tramos.length > 0 && (
          <div className="ruta-acciones">
            {tramos.map((t, k) => (
              <a key={k} className="dlg-btn dlg-btn-ok" href={t.url} target="_blank" rel="noopener noreferrer">
                <Icon.Route size={18} />
                {tramos.length > 1 ? 'Tramo ' + (k + 1) + ' · paradas ' + t.desde + '–' + t.hasta : 'Abrir en Google Maps'}
              </a>
            ))}
            <div className="ruta-ayuda">Maps sale de donde estés y te lleva parada por parada.</div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Reordenar en el celular (2026-10-30, decisión del usuario: sin flechas) ──
// Como las fotos del informe: con el dedo, mantener presionado y arrastrar;
// deslizar sigue siendo desplazar la página. Con el mouse, al mover. La tarjeta
// entera va encima del dedo, para que se vea la raya que marca dónde cae; las
// demás no se mueven hasta soltar.
function useArrastreDiaSV(contRef, activo, alSoltar) {
  const cb = React.useRef(alSoltar);
  cb.current = alSoltar;
  useEffectSV(() => {
    const cont = contRef.current;
    if (!activo || !cont) return undefined;
    let g = null;
    // Tanto la tarjeta de Mis visitas (.tv) como el bloque de Inicio (.svi-bloque)
    // llevan data-sv-idx: el arrastre vale para las dos pieles.
    const tvDe = (el) => (el && el.closest ? el.closest('[data-sv-idx]') : null);
    const limpiarCaida = () => {
      if (g.sobre) g.sobre.classList.remove('sv-cae-antes', 'sv-cae-despues');
      g.sobre = null;
    };
    const marcar = () => {
      const bajo = tvDe(document.elementFromPoint(g.x, g.y));
      if (!bajo || !cont.contains(bajo)) return; // en un hueco sigue valiendo la última
      limpiarCaida();
      if (bajo === g.origen) return;
      const r = bajo.getBoundingClientRect();
      const antes = g.y < r.top + r.height / 2;
      // Junto a su propio sitio soltar no cambia nada: sin raya.
      const sig = antes ? bajo : bajo.nextElementSibling;
      if (sig === g.origen || sig === g.origen.nextElementSibling) return;
      g.sobre = bajo;
      g.antes = antes;
      bajo.classList.add(antes ? 'sv-cae-antes' : 'sv-cae-despues');
    };
    const ubicar = () => {
      if (g.fantasma) g.fantasma.style.transform = 'translate(' + g.fx + 'px,' + (g.y - g.alto - 12) + 'px)';
    };
    const autoDesplazar = () => {
      if (!g || !g.activo) return;
      const margen = 96;
      const abajo = window.innerHeight - 73;   // las pestañas fijas
      let v = 0;
      if (g.y < margen) v = (g.y - margen) / 5;
      else if (g.y > abajo - margen) v = (g.y - abajo + margen) / 5;
      if (v) {
        document.scrollingElement.scrollTop += Math.max(-16, Math.min(16, v));
        marcar();
      }
      g.raf = requestAnimationFrame(autoDesplazar);
    };
    const activar = () => {
      g.activo = true;
      try { cont.setPointerCapture(g.id); } catch (e) { /* el puntero ya no existe */ }
      document.body.classList.add('sv-arrastrando');
      g.origen.classList.add('sv-arrastrada');
      // Copia de la tarjeta, dentro de la lista para conservar sus estilos. Solo
      // sube y baja: la lista es de una columna.
      const r = g.origen.getBoundingClientRect();
      const f = g.origen.cloneNode(true);
      f.removeAttribute('data-sv-idx');
      f.removeAttribute('data-sv-orden');
      f.classList.remove('sv-arrastrada');
      f.classList.add('sv-fantasma');
      f.setAttribute('aria-hidden', 'true');
      f.style.width = r.width + 'px';
      cont.appendChild(f);
      g.fantasma = f;
      g.fx = r.left;
      g.alto = r.height;
      ubicar();
      g.raf = requestAnimationFrame(autoDesplazar);
    };
    const terminar = (cancelar) => {
      if (!g) return;
      const h = g;
      clearTimeout(h.timer);
      cancelAnimationFrame(h.raf);
      window.removeEventListener('pointermove', alMover);
      window.removeEventListener('pointerup', alSoltarP);
      window.removeEventListener('pointercancel', alCancelar);
      if (h.activo) {
        document.body.classList.remove('sv-arrastrando');
        h.origen.classList.remove('sv-arrastrada');
        if (h.fantasma) h.fantasma.remove();
        const sobre = h.sobre, antes = h.antes;
        limpiarCaida();
        // El toque que termina el arrastre no debe abrir la tarjeta.
        const parar = (e) => { e.stopPropagation(); e.preventDefault(); };
        window.addEventListener('click', parar, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', parar, true), 400);
        if (!cancelar && sobre) {
          const sig = antes ? sobre : sobre.nextElementSibling;
          const antesDe = sig && sig.matches('[data-sv-idx]') ? Number(sig.getAttribute('data-sv-idx')) : null;
          cb.current(Number(h.origen.getAttribute('data-sv-idx')), antesDe);
        }
      }
      g = null;
    };
    const alMover = (e) => {
      if (!g || e.pointerId !== g.id) return;
      g.x = e.clientX;
      g.y = e.clientY;
      if (!g.activo) {
        if (Math.abs(g.x - g.x0) + Math.abs(g.y - g.y0) <= 8) return;
        if (g.tipo !== 'mouse') { terminar(true); return; } // el dedo se movió antes de tiempo: era desplazar
        activar();
      }
      ubicar();
      marcar();
    };
    const alSoltarP = (e) => { if (g && e.pointerId === g.id) terminar(false); };
    const alCancelar = (e) => { if (g && e.pointerId === g.id) terminar(true); };
    const alBajar = (e) => {
      if (e.button > 0 || g) return;
      if (e.target.closest && e.target.closest('button, a, input, select')) return;
      const origen = tvDe(e.target);
      if (!origen || !origen.hasAttribute('data-sv-orden')) return;
      g = { id: e.pointerId, tipo: e.pointerType, origen, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY,
        activo: false, timer: null, raf: 0, sobre: null, antes: false, fantasma: null, fx: 0, alto: 0 };
      if (e.pointerType !== 'mouse') {
        const este = g;
        g.timer = setTimeout(() => {
          if (g !== este) return;
          if (navigator.vibrate) navigator.vibrate(15);
          activar();
        }, 350);
      }
      window.addEventListener('pointermove', alMover);
      window.addEventListener('pointerup', alSoltarP);
      window.addEventListener('pointercancel', alCancelar);
    };
    // Sin esto el navegador toma el dedo para desplazar y cancela el arrastre.
    const alTocarMover = (e) => { if (g && g.activo) e.preventDefault(); };
    const alMenu = (e) => { if (g && g.tipo !== 'mouse') e.preventDefault(); };
    cont.addEventListener('pointerdown', alBajar);
    cont.addEventListener('touchmove', alTocarMover, { passive: false });
    cont.addEventListener('contextmenu', alMenu);
    return () => {
      terminar(true);
      cont.removeEventListener('pointerdown', alBajar);
      cont.removeEventListener('touchmove', alTocarMover);
      cont.removeEventListener('contextmenu', alMenu);
    };
  }, [activo]);
}

// ── Tarjeta de visita (Mis visitas) ─────────────────────────────
function SemanaCard({ f, movil, onAbrir, n, arrastrable, ordenable, onDragStart, onDragOver, onDrop, inspectores, onReasignar, marca, rows, rules }) {
  // Reasignar (solo ADMIN): tocar el nombre del inspector abre la lista.
  const [reasignando, setReasignando] = useStateSV(false);
  const [ocupada, setOcupada] = useStateSV(false);
  const e = normalizarEstado(f['ESTADO VISITA'] || f[13] || '');
  // La inspección al lugar sin iniciar no se reasigna aquí: día, hora e
  // inspector se cambian en Programación (asignarVisitaAdmin la rechaza; antes
  // el panel se abría y después avisaba que no).
  const puedeReasignar = !!onReasignar && (e === 'ASIGNADO' || e === 'INICIADO') &&
    !(esInspeccionLugar(f) && e !== 'INICIADO') &&
    inspectores && inspectores.length > 0;
  async function reasignar(fila, nombre, fv, fecha) {
    setOcupada(true);
    const hecho = await onReasignar(fila, nombre, fv, fecha, rows, rules);
    setOcupada(false);
    if (hecho) setReasignando(false);
  }
  // Tarjeta única (visita-card.jsx). El día ya es el tiempo: sin «hace N
  // días». El nombre del inspector sale solo donde hay chips de inspector
  // (Inicio); en la Semana de Mis visitas todo es propio. Una visita ajena
  // (supervisor) no ofrece acción: tocarla abre la ficha.
  const arr = !!arrastrable && !movil;
  return (
    <TarjetaVisita f={f} densidad="renglon" sinTiempo n={n} marca={marca}
      opts={{ veTodo: !!(inspectores && inspectores.length) }}
      onAccion={onAbrir}
      mapa={movil ? 'texto' : 'icono'}
      inspector={puedeReasignar ? (
        <button type="button" className="sv-insp" title="Reasignar a otro inspector"
          aria-expanded={reasignando} onClick={(ev) => { ev.stopPropagation(); setReasignando(!reasignando); }}
          style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'inherit',
            cursor: 'pointer', textAlign: 'left', textDecoration: 'underline dotted' }}>
          {nombreCortoVisita(f) || 'Reasignar'}
        </button>
      ) : undefined}
      pie={puedeReasignar ? (
        <PanelSeleccionInspector rows={rows} rules={rules} f={f} busy={ocupada} abierto={reasignando}
          inspectores={inspectores.map(n => ({ nombre: n }))}
          accion="asignar" conFecha onAsignar={reasignar} />
      ) : null}
      arrastre={{ draggable: arr, onDragStart: arr ? onDragStart : undefined, onDragOver, onDrop,
        'data-sv-idx': f._idx, 'data-sv-orden': ordenable ? '1' : undefined }} />
  );
}

// ── La lógica de la semana ──────────────────────────────────────
// Todo lo que la semana hace —dónde cae cada visita, el orden del día, mover
// de día arrastrando, reasignar, la Ruta del día, el aviso con Deshacer— vive
// en este hook y lo comparten las dos pieles: SemanaVisitas (Mis visitas, la
// tarjeta con botón de siempre) y SemanaInicio (Inicio con el diseño de la
// maqueta, 2026-12-18: bloques de texto que abren la ficha).
function useSemanaVisitas({ datos, esAdmin, puedeGestionar, miNombre, inspectores, inspector: inspectorExt, onInspector,
  offset: offsetExt, onOffset, enAtencion, cargando, onRecargar }) {
  // `cargando`: primera carga sin copia local. Se pintan los días y las
  // columnas reales con esqueletos en vez de «Sin visitas» (propuesta de
  // esperas, 2026-11-04): al llegar los datos la Semana no salta.
  const prefs0 = _svPrefs();
  // Con onOffset la semana la maneja Inicio, que pinta navegación y filtro en
  // una barra común a la Semana y a Alertas; la cabecera propia no se pinta.
  const [offsetLocal, setOffsetLocal] = useStateSV(prefs0.offset || 0);
  const controlada = !!onOffset;
  const offset = controlada ? (offsetExt || 0) : offsetLocal;
  const setOffset = onOffset || setOffsetLocal;
  // «Ver en su semana» cambia la semana Y elige el día; el efecto que suelta
  // el día al navegar no debe deshacer esa elección.
  const offsetRef = React.useRef(offset);
  const saltoRef = React.useRef(false);
  offsetRef.current = offset;
  // El filtro de inspector lo comparte Inicio con la lista de Alertas: si el
  // padre lo maneja (onInspector), manda el suyo; si no, es estado propio.
  const [inspectorLocal, setInspectorLocal] = useStateSV(prefs0.inspector || '');
  const inspector = onInspector ? (inspectorExt || '') : inspectorLocal;
  const setInspector = onInspector || setInspectorLocal;
  const [diaSel, setDiaSel] = useStateSV(null);
  const [rutaDia, setRutaDia] = useStateSV(null);
  // Cambios hechos aquí mientras llega la BD nueva: {[_idx]: {fecha?, orden?}}.
  const [ajustes, setAjustes] = useStateSV({});
  const [arrastre, setArrastre] = useStateSV(null);   // _idx de la tarjeta en vuelo
  const [aviso, setAviso] = useStateSV(null);         // {texto, deshacer}
  const avisoRef = React.useRef(null);
  const gridRef = React.useRef(null);
  const listaRef = React.useRef(null);
  const [movil, setMovil] = useStateSV(() => {
    try { return window.matchMedia(SV_MOVIL).matches; } catch (e) { return false; }
  });

  useEffectSV(() => {
    let mq;
    try { mq = window.matchMedia(SV_MOVIL); } catch (e) { return; }
    const on = (ev) => setMovil(ev.matches);
    // addListener: Safari < 14 no tiene addEventListener en MediaQueryList.
    if (mq.addEventListener) mq.addEventListener('change', on); else mq.addListener(on);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', on); else mq.removeListener(on);
    };
  }, []);

  // «Ver en su semana» (alerta de Inicio). La visita no se mueve de su día:
  // lo que se mueve es la semana visible.
  useEffectSV(() => {
    const on = (ev) => {
      const d = ev.detail || {};
      if (typeof d.offset !== 'number') return;
      if (d.offset !== offsetRef.current) saltoRef.current = true;
      setOffset(d.offset);
      const f = parsearFecha(d.fecha || '');
      if (!f) { setDiaSel(null); return; }
      const dias = rangoSemana(f, 0).dias;
      let idx = -1;
      dias.forEach((x, i) => { if (_svMismoDia(x, f)) idx = i; });
      setDiaSel(idx >= 0 ? idx : null);
    };
    window.addEventListener('cu-ir-semana', on);
    return () => window.removeEventListener('cu-ir-semana', on);
  }, []);

  useEffectSV(() => { _svPrefsGuardar({ offset, inspector }); }, [offset, inspector]);

  // Semana movida desde fuera (barra de Inicio): el día elegido era de la
  // semana anterior, se vuelve a hoy o al lunes.
  const offsetPrevRef = React.useRef(offset);
  useEffectSV(() => {
    if (offsetPrevRef.current === offset) return;
    offsetPrevRef.current = offset;
    if (saltoRef.current) { saltoRef.current = false; return; }
    setDiaSel(null);
  }, [offset]);

  // La BD con los cambios hechos aquí que todavía no han vuelto del servidor.
  const rules = useAgendaRules(puedeGestionar, datos);
  const datosEf = useMemoSV(() => {
    if (!Object.keys(ajustes).length) return datos;
    return (datos || []).map((f) => {
      const a = ajustes[f._idx];
      if (!a) return f;
      const g = Object.assign({}, f);
      if (a.fecha) g['FECHA ASIGNACION VISITA'] = a.fecha;
      if (a.orden !== undefined) g['ORDEN_DIA'] = a.orden;
      return g;
    });
  }, [datos, ajustes]);
  // Llegó la BD nueva: los ajustes ya están en ella.
  useEffectSV(() => { setAjustes({}); }, [datos]);

  const { dias, porDia, hoyIdx, conRuta } = useMemoSV(() => {
    const r = rangoSemana(new Date(), offset);
    const g = agruparSemana(datosEf, r.dias, { esAdmin, miNombre, inspector });
    // Cada día en el orden de su ruta (sugerida o la que le dieron a mano).
    g.porDia = g.porDia.map((lista, i) => ordenarVisitasDia(lista, formatearFecha(r.dias[i])));
    const hoy = new Date();
    let idx = -1;
    r.dias.forEach((d, i) => { if (_svMismoDia(d, hoy)) idx = i; });
    // «Ruta» en hoy y días por venir con algo del equipo por visitar: la
    // ruta de las ajenas existe aunque la columna (filtrada) esté vacía.
    const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
    const eq = agruparSemana(datosEf, r.dias, { esAdmin: true, inspector: '' }).porDia;
    const conRuta = r.dias.map((d, i) => d >= inicioHoy && eq[i].some(_svPorVisitar));
    return { dias: r.dias, porDia: g.porDia, hoyIdx: idx, conRuta };
  }, [datosEf, esAdmin, miNombre, inspector, offset]);

  const hojaRuta = rutaDia && (
    <RutaDia dia={rutaDia} datos={datosEf} miNombre={miNombre} onCerrar={() => setRutaDia(null)} />
  );

  function mostrarAviso(texto, deshacer) {
    clearTimeout(avisoRef.current);
    setAviso({ texto, deshacer });
    avisoRef.current = setTimeout(() => setAviso(null), 6000);
  }

  // ¿Se puede ordenar? El admin, cualquiera; el inspector, sus visitas. Lo
  // completado no se ordena (ya se hizo).
  function puedeOrdenar(f) {
    if (normalizarEstado(f['ESTADO VISITA'] || f[13] || '') === 'COMPLETADO') return false;
    // Los demás (inspector y supervisor), solo las suyas: el backend
    // (guardarOrdenDia) omite las ajenas de quien no es ADMIN. esAdmin aquí es
    // «ve todo» (el supervisor también); lo que escribe va con puedeGestionar.
    return !!puedeGestionar || (!!miNombre && String(f['VISITADOR(ES)'] || '').toUpperCase().indexOf(String(miNombre).toUpperCase()) >= 0);
  }
  // Mover de día: solo el admin y solo una asignada que no se ha iniciado.
  // La inspección al lugar no: el día y la hora se citaron con las partes;
  // se cambian en la ficha con «Cambiar inspección». Los días bloqueados y
  // completos los revisa el servidor al soltar (planAsignacionVisita y
  // assignmentCapacity): el aviso sale igual en las dos pieles.
  function puedeMover(f) {
    return !!puedeGestionar && normalizarEstado(f['ESTADO VISITA'] || f[13] || '') === 'ASIGNADO' &&
      !esInspeccionLugar(f);
  }

  async function guardarOrden(dia, lista) {
    const fecha = formatearFecha(dia);
    const previos = {};
    const nuevos = {};
    lista.forEach((f, k) => {
      previos[f._idx] = ajustes[f._idx];
      nuevos[f._idx] = Object.assign({}, ajustes[f._idx], { orden: fecha + '#' + (k + 1) });
    });
    setAjustes((a) => Object.assign({}, a, nuevos));
    try {
      const r = await gasPost({ accion: 'guardarOrdenDia', fecha, visitas: lista.map((f, k) => ({
        fila: f._idx, radicadoConocido: f['RADICADO'] || '', idVisita: f['ID_VISITA'] || '', orden: k + 1 })) });
      invalidarCache('visitas');
      // El backend responde ok aunque omita alguna (ajena o fila corrida):
      // antes el orden se veía guardado y volvía al recargar, sin aviso.
      const omit = (r && r.omitidas) || [];
      if (omit.length) {
        appAlert((omit.length === 1 ? 'Una visita no se pudo reordenar' : omit.length + ' visitas no se pudieron reordenar') +
          ' (no es tuya o la fila cambió). Recarga para ver el orden guardado.', { tono: 'aviso' });
      }
    } catch (e) {
      setAjustes((a) => Object.assign({}, a, previos));
      appAlert('No se pudo guardar el orden: ' + e.message, { tono: 'error' });
    }
  }

  async function optimizarDia(dia, lista) {
    const fecha = formatearFecha(dia);
    const nuevos = {};
    lista.forEach((f) => { nuevos[f._idx] = Object.assign({}, ajustes[f._idx], { orden: '' }); });
    setAjustes((a) => Object.assign({}, a, nuevos));
    try {
      await gasPost({ accion: 'guardarOrdenDia', fecha, visitas: lista.map((f) => ({
        fila: f._idx, radicadoConocido: f['RADICADO'] || '', idVisita: f['ID_VISITA'] || '', orden: 0 })) });
      invalidarCache('visitas');
    } catch (e) { appAlert('No se pudo volver a la ruta sugerida: ' + e.message, { tono: 'error' }); }
  }

  async function moverDeDia(f, dia) {
    const plan = planAsignacionVisita(f, { inspector: f['VISITADOR(ES)'], fecha: dia });
    if (plan.bloqueo) { await appAlert(plan.bloqueo, { tono: 'aviso' }); return; }
    await aplicarMovimiento(plan.payload, plan.deshacer);
  }

  async function aplicarMovimiento(pedido, deshacer) {
    const fila = pedido.fila;
    const slot = assignmentCapacity(datosEf, { _idx: fila }, pedido.fechaAsignacion, pedido.inspector, rules);
    if (slot.reason) { await appAlert(slot.reason, { tono: 'aviso' }); return; }
    setAviso(null);
    setAjustes((a) => Object.assign({}, a, { [fila]: { fecha: pedido.fechaAsignacion } }));
    try {
      await enviarAsignacionVisita(pedido);
      if (deshacer) mostrarAviso('Movida al ' + pedido.fechaAsignacion, () => aplicarMovimiento(deshacer));
    } catch (e) {
      setAjustes((a) => { const b = Object.assign({}, a); delete b[fila]; return b; });
      await avisarErrorAsignacion(e, onRecargar);
    }
  }

  // Arrastrar: al mismo día reordena; a otro, mueve (admin, en escritorio).
  function soltar(dia, lista, antesDe, idxDedo) {
    const idx = idxDedo != null ? idxDedo : arrastre;
    setArrastre(null);
    if (idx == null) return;
    const f = datosEf.find((x) => x._idx === idx);
    if (!f) return;
    const enEsteDia = lista.some((x) => x._idx === idx);
    if (!enEsteDia) {
      const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
      if (puedeMover(f) && dia >= hoy) moverDeDia(f, dia);
      return;
    }
    const nueva = reordenarVisitaDia(lista, idx, antesDe);
    if (nueva) guardarOrden(dia, nueva);
  }

  const pieOrden = (dia, lista) => lista.some((f) => ordenDiaDe(f, formatearFecha(dia)) != null) && (
    <button type="button" className="sv-optimizar" onClick={() => optimizarDia(dia, lista)}>
      Volver a la ruta sugerida
    </button>
  );

  const avisoUI = aviso && (
    <div className="sv-aviso" role="status">
      {aviso.texto}
      {aviso.deshacer && <button type="button" onClick={() => { aviso.deshacer(); }}>Deshacer</button>}
    </div>
  );

  // Sin selección explícita se abre en hoy; fuera de la semana actual (o en
  // fin de semana, que no tiene columna) cae en el lunes.
  const sel = diaSel == null ? (hoyIdx >= 0 ? hoyIdx : 0) : diaSel;

  // Si los cinco días no caben (pantalla angosta), la rejilla se desplaza de
  // lado: al abrir o cambiar de semana, hoy (o el lunes) queda a la vista.
  useEffectSV(() => {
    const g = gridRef.current;
    if (!g || g.scrollWidth <= g.clientWidth) return;
    const col = g.children[hoyIdx >= 0 ? hoyIdx : 0];
    if (col) g.scrollLeft = col.offsetLeft - g.offsetLeft;
  }, [offset, hoyIdx, movil]);

  function irSemana(delta) {
    setOffset(offset + delta);
    setDiaSel(null);
  }

  // Antes de cualquier return (React #310): el arrastre del celular.
  useArrastreDiaSV(listaRef, movil, (idx, antesDe) => soltar(dias[sel], porDia[sel], antesDe, idx));

  return {
    dias, porDia, hoyIdx, conRuta, diaSel, setDiaSel, saltoRef, offset, setOffset, irSemana,
    inspector, setInspector, controlada, movil, gridRef, listaRef, rutaDia, setRutaDia, hojaRuta,
    arrastre, setArrastre, aviso: avisoUI, rules, datosEf, puedeOrdenar, puedeMover, soltar, pieOrden, sel,
  };
}

// ── Componente principal: Mis visitas (la tarjeta de siempre) ────
function SemanaVisitas({ datos, esAdmin, puedeGestionar, miNombre, inspectores, onAbrir, onReasignar, inspector: inspectorExt, onInspector, onAbrirDia,
  offset: offsetExt, onOffset, enAtencion, cargando, onRecargar }) {
  const s = useSemanaVisitas({ datos, esAdmin, puedeGestionar, miNombre, inspectores, inspector: inspectorExt, onInspector,
    offset: offsetExt, onOffset, enAtencion, cargando, onRecargar, onAbrirDia });
  const { dias, porDia, hoyIdx, conRuta, sel, movil, gridRef, listaRef } = s;

  const cabecera = s.controlada ? null : (
    <div className="sv-head">
      <div className="sv-nav">
        <button className="sv-nav-btn" aria-label="Semana anterior" onClick={() => s.irSemana(-1)}><Icon.ChevronLeft size={16} /></button>
        <span className="sv-rango">{_svRango(dias)}</span>
        <button className="sv-nav-btn" aria-label="Semana siguiente" onClick={() => s.irSemana(1)}><Icon.ChevronRight size={16} /></button>
        {s.offset !== 0 && (
          <button className="sv-hoy" onClick={() => { s.setOffset(0); s.setDiaSel(null); }}>Hoy</button>
        )}
      </div>
      {esAdmin && inspectores && inspectores.length > 0 && (
        <div className="sv-chips">
          <button className={'sv-chip' + (s.inspector === '' ? ' activo' : '')}
            onClick={() => s.setInspector('')}>Todos</button>
          {inspectores.map(n => (
            <button key={n} className={'sv-chip' + (s.inspector === n ? ' activo' : '')}
              onClick={() => s.setInspector(n)}>{titleCaseNombre(n).split(/\s+/)[0]}</button>
          ))}
        </div>
      )}
    </div>
  );

  // El pie «N visitas sin fecha programada» se quitó (2026-10-02): contaba
  // filas no pendientes sin fecha de asignación ni de visita — casi todas
  // viejas — y se leía como trabajo por hacer. agruparSemana lo sigue dando.
  const pie = null;

  // ── Móvil: tira de días + lista del día ──
  if (movil) {
    const ordenables = porDia[sel].filter((f) => s.puedeOrdenar(f)).length;
    return (
      <div className="sv" aria-busy={cargando || undefined}>
        {cabecera}
        <div className="sv-tira">
          {dias.map((d, i) => (
            <button key={i} className={'sv-dia' + (i === sel ? ' activo' : '') + (i === hoyIdx ? ' hoy' : '')}
              onClick={() => s.setDiaSel(i)}
              aria-label={SV_ROTULOS[i] + ' ' + d.getDate() + ', ' + porDia[i].length + ' visitas'}>
              <span className="sv-dia-rot">{SV_ROTULOS[i]} {d.getDate()}</span>
              <span className={'sv-dia-num' + (porDia[i].length === 0 ? ' vacio' : '')}>
                {cargando ? '—' : (porDia[i].length || '—')}
              </span>
            </button>
          ))}
        </div>
        <div className="sv-lista" ref={listaRef}>
          {/* Solo con onAbrirDia (admin): la tira de días sigue seleccionando;
              agendar tiene su botón propio para no robarle el toque al día. */}
          {(onAbrirDia || conRuta[sel]) && (
            <div className="sv-dia-acc">
              {conRuta[sel] && (
                <button type="button" className="sv-ruta" onClick={() => s.setRutaDia(dias[sel])}>
                  <Icon.Route size={16} /> Ruta del día
                </button>
              )}
              {onAbrirDia && (
                <button type="button" className="sv-agendar" onClick={() => onAbrirDia(dias[sel])}>
                  Ver en Agenda
                </button>
              )}
            </div>
          )}
          {cargando && <Esqueleto tipo="renglon" n={3} />}
          {!cargando && porDia[sel].length === 0 && <div className="sv-vacio">Sin visitas</div>}
          {ordenables > 0 && porDia[sel].length > 1 && (
            <p className="sv-orden-ayuda">Para cambiar el orden, mantén presionada una visita y arrástrala.</p>
          )}
          {porDia[sel].map((f, i) => (
            <SemanaCard key={f._idx || i} f={f} movil onAbrir={onAbrir} n={i + 1} marca={!!enAtencion && enAtencion.has(f._idx)}
              inspectores={inspectores} onReasignar={onReasignar} rows={s.datosEf} rules={s.rules}
              ordenable={s.puedeOrdenar(f) && porDia[sel].length > 1} />
          ))}
          {s.pieOrden(dias[sel], porDia[sel])}
        </div>
        {pie}
        {s.hojaRuta}
        {s.aviso}
      </div>
    );
  }

  // ── Escritorio: cinco columnas ──
  return (
    <div className="sv" aria-busy={cargando || undefined}>
      {cabecera}
      <div className="sv-grid" ref={gridRef}>
        {dias.map((d, i) => (
          <div key={i} className={'sv-col' + (i === hoyIdx ? ' hoy' : '')}
            onDragOver={(e) => { if (s.arrastre != null) e.preventDefault(); }}
            onDrop={(e) => { e.preventDefault(); s.soltar(d, porDia[i], null); }}>
            {/* La cabecera abre la Agenda en el día elegido. */}
            {onAbrirDia ? (
              <button type="button" className={'sv-col-head' + (i === hoyIdx ? ' hoy' : '')}
                aria-label={'Abrir el ' + formatearFecha(d) + ' en la Agenda de visitas'}
                onClick={() => onAbrirDia(d)}>
                {SV_ROTULOS[i]} {d.getDate()}{i === hoyIdx && <span className="sv-pill-hoy">hoy</span>}
                {porDia[i].length > 0 && <span className="sv-col-n">{porDia[i].length}</span>}
              </button>
            ) : (
              <div className={'sv-col-head' + (i === hoyIdx ? ' hoy' : '')}>
                {SV_ROTULOS[i]} {d.getDate()}{i === hoyIdx && <span className="sv-pill-hoy">hoy</span>}
                {porDia[i].length > 0 && <span className="sv-col-n">{porDia[i].length}</span>}
              </div>
            )}
            {conRuta[i] && (
              <button type="button" className="sv-ruta"
                aria-label={'Ruta del ' + SV_DIAS_LARGOS[i] + ' ' + d.getDate()}
                onClick={() => s.setRutaDia(d)}>
                <Icon.Route size={14} /> Ruta
              </button>
            )}
            {cargando && <Esqueleto tipo="renglon" n={i % 2 ? 1 : 2} />}
            {!cargando && porDia[i].length === 0 && <div className="sv-vacio">Sin visitas</div>}
            {porDia[i].map((f, j) => (
              <SemanaCard key={f._idx || j} f={f} onAbrir={onAbrir} n={j + 1} marca={!!enAtencion && enAtencion.has(f._idx)}
                inspectores={inspectores} onReasignar={onReasignar} rows={s.datosEf} rules={s.rules}
                arrastrable={s.puedeOrdenar(f) || s.puedeMover(f)}
                onDragStart={(e) => { s.setArrastre(f._idx); try { e.dataTransfer.setData('text/plain', String(f._idx)); } catch (x) {} }}
                onDragOver={(e) => { if (s.arrastre != null) e.preventDefault(); }}
                onDrop={(e) => { e.preventDefault(); e.stopPropagation(); s.soltar(d, porDia[i], f._idx); }} />
            ))}
            {s.pieOrden(d, porDia[i])}
          </div>
        ))}
      </div>
      {pie}
      {s.hojaRuta}
      {s.aviso}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Inicio con el diseño de la maqueta (2026-12-18, decisiones del
// 2026-12-17; ref/propuesta-inicio-roles.html)
//
// La misma semana (useSemanaVisitas) con la piel de la maqueta: una tarjeta
// grande con el resumen («Semana · Día», el total y «N por gestionar ›»), la
// cabecera de cinco días («Lun 14 · 3 visitas», hoy en amarillo pálido) y las
// visitas como bloques de texto —hora, barrio, dirección, expediente y el
// aviso de Atención en una línea— que abren la ficha al tocarlos. Sin botones
// en la tarjeta: Iniciar/Continuar y Cómo llegar viven en la ficha. Lo que la
// semana hacía además del botón se conserva: mover de día arrastrando (quien
// tiene permiso), reordenar el día, reasignar desde el nombre (admin), la
// Ruta del día, los días bloqueados (los revisa el servidor al soltar) y las
// inspecciones al lugar con su hora.
// ═══════════════════════════════════════════════════════════════

// ¿La tarjeta grande arranca en «Semana» o en «Día»? Como la maqueta: la
// semana solo donde los cinco carriles se leen (≥1250); más angosto, el día.
function _sviVistaInicial() {
  try { return _svPrefs().vista || (window.innerWidth >= 1250 ? 'semana' : 'dia'); } catch (e) { return 'dia'; }
}

const SVI_PARAR = (e) => e.stopPropagation();

// Bloque de una visita (carril de la semana o renglón del día). Tocarlo abre
// la ficha (`onAbrir`); la dirección es el control de teclado. En las visitas
// del equipo (admin) lleva el punto de color de quien la tiene; con
// permiso de reasignar, la etiqueta es un botón que abre la lista de
// inspectores (PanelSeleccionInspector, debajo del bloque). El motivo de
// Atención conserva la misma marca de urgencia o demora que en la lista.
function BloqueVisita({ f, n, motivo, inspectores, onReasignar, rows, rules, onAbrir, arrastrable, ordenable,
  onDragStart, onDragOver, onDrop, renglon }) {
  const [reasignando, setReasignando] = useStateSV(false);
  const [ocupada, setOcupada] = useStateSV(false);
  const abriendo = useAbriendoVisita() === f._idx;
  const e = normalizarEstado(f['ESTADO VISITA'] || f[13] || '');
  const equipo = !!(inspectores && inspectores.length);
  // Misma regla que la tarjeta de Mis visitas (SemanaCard).
  const puedeReasignar = !!onReasignar && (e === 'ASIGNADO' || e === 'INICIADO') &&
    !(esInspeccionLugar(f) && e !== 'INICIADO') && equipo;
  async function reasignar(fila, nombre, fv, fecha) {
    setOcupada(true);
    const hecho = await onReasignar(fila, nombre, fv, fecha, rows, rules);
    setOcupada(false);
    if (hecho) setReasignando(false);
  }
  const t = tarjetaVisita(f, { veTodo: equipo, puede: false });
  const hora = horaSemanaVisita(f);
  const quien = primerVisitador(visitadoresBD(f));
  const color = colorResponsable(quien, inspectores);
  const nombre = quien ? titleCaseNombre(quien) : '';
  const abrir = () => onAbrir(f);
  const abrirParo = (ev) => { ev.stopPropagation(); abrir(); };
  const arr = !!arrastrable;
  const attrs = {
    className: 'svi-bloque' + (renglon ? ' svi-renglon' : '') + (t.estado === 'COMPLETADO' ? ' svi-hecha' : '') + (abriendo ? ' abriendo' : ''),
    onClick: abrir, 'aria-busy': abriendo || undefined, 'data-sv-idx': f._idx, 'data-state': t.estado,
    'data-sv-orden': ordenable ? '1' : undefined,
    draggable: arr, onDragStart: arr ? onDragStart : undefined, onDragOver, onDrop,
  };
  const dueno = equipo && (
    <span className={'svi-dueno' + (color < 0 ? '' : ' svi-dueno-' + color)}
      title={quien ? (puedeReasignar ? 'Reasignar a otro inspector' : nombre) : 'Sin inspector asignado'}>
      {puedeReasignar ? (
        <button type="button" aria-expanded={reasignando} onClick={(ev) => { ev.stopPropagation(); setReasignando(!reasignando); }}>
          {nombreCortoVisita(f) || 'Reasignar'}
        </button>
      ) : (quien ? nombreCortoVisita(f) : 'Por asignar')}
    </span>
  );
  const aviso = motivo && <span className={'svi-aviso' + (motivo.cat === 'urgente' ? ' urg' : '')}>{motivo.motivo}</span>;
  // La lista de inspectores solo ocupa sitio cuando está abierta.
  const pie = puedeReasignar && reasignando && (
    <div className="svi-pie" onClick={SVI_PARAR}>
      <PanelSeleccionInspector rows={rows} rules={rules} f={f} busy={ocupada} abierto={reasignando}
        inspectores={inspectores.map(x => ({ nombre: x }))} accion="asignar" conFecha onAsignar={reasignar} />
    </div>
  );
  if (renglon) {
    // Renglón del día: hora · dirección y barrio · expediente y radicado · estado · ›
    const exp = t.ident.secundario ? t.ident.principal : '';
    const rad = t.ident.secundario || t.ident.principal;
    return (
      <article {...attrs}>
        <span className="svi-hora">{hora}</span>
        <span className="svi-lugar">
          {dueno}
          <button type="button" className="svi-dir svi-dir-b" title={t.dir} onClick={abrirParo}>{t.dirVisible}</button>
          {t.ubic && <small>{nombrePropio(t.ubic)}</small>}
          {aviso}
        </span>
        <span className="svi-refs">
          {exp && <span className="exp-tag">{exp}</span>}
          {rad && <small className="svi-rad">{rad}</small>}
        </span>
        <span className="svi-estado"><EstadoAnillo estado={t.estado} /><b>{t.estadoTxt}</b></span>
        <span className="svi-flecha" aria-hidden="true">›</span>
        {pie}
      </article>
    );
  }
  return (
    <article {...attrs}>
      {n != null && <span className="svi-n" aria-label={'Parada ' + n}>{n}</span>}
      {hora && <time className="svi-hora">{hora}</time>}
      <span className="svi-cuerpo">
        {dueno}
        {t.ubic && <b className="svi-barrio">{nombrePropio(t.ubic)}</b>}
        <button type="button" className="svi-dir" title={t.dir} onClick={abrirParo}>{t.dirVisible}</button>
        {t.ident.principal && <span className={'svi-exp' + (t.ident.secundario ? ' exp-tag' : '')} title={t.ident.secundario || undefined}>{t.ident.principal}</span>}
        {aviso}
      </span>
      {pie}
    </article>
  );
}

// Bloque de una audiencia. Para el sustanciador se destaca el citado y
// se muestra ante quién solo en «Todas». Tocarlo abre la cita en Audiencias.
function BloqueAudiencia({ cita, onAbrir, renglon, supervisorAgenda, showOwner }) {
  const r = resumenAudiencia(cita);
  const abrir = () => onAbrir(cita);
  if (supervisorAgenda) {
    const owner = showOwner && cita.sustanciador && titleCaseNombre(procNombreCorto(cita.sustanciador));
    const record = cita.caso && cita.caso.radicado;
    return (
      <button type="button" className={'svi-bloque svi-audiencia svi-hearing' + (renglon ? ' svi-renglon' : '')} onClick={abrir}>
        <span className="svi-hora">{r.hora || 'Sin hora'}</span>
        <span className="svi-cuerpo">
          {owner && <span className="svi-exp">Ante {owner}</span>}
          <b>{cita.citado || 'Sin citado'}</b>
          <span className="svi-dir">{r.direccion || 'Sin dirección'}</span>
        </span>
        <span className="svi-refs">
          <span className={/^Exp\./.test(r.caso) ? 'exp-tag' : ''}>{r.caso || 'Sin referencia'}</span>
          {record && record !== r.caso && <small>Rad. {record}</small>}
        </span>
        {renglon && <span className="svi-flecha" aria-hidden="true">›</span>}
      </button>
    );
  }
  const abrirParo = (ev) => { ev.stopPropagation(); abrir(); };
  if (renglon) {
    return (
      <article className="svi-bloque svi-renglon svi-audiencia" onClick={abrir}>
        <span className="svi-hora">{r.hora}</span>
        <span className="svi-lugar">
          <button type="button" className="svi-dir svi-dir-b" onClick={abrirParo}>{r.direccion || 'Sin dirección'}</button>
          {r.ante && <small>Ante {r.ante}</small>}
        </span>
        <span className="svi-refs">{r.caso && <span className={/^Exp\./.test(r.caso) ? 'exp-tag' : ''}>{r.caso}</span>}</span>
        <span className="svi-flecha" aria-hidden="true">›</span>
      </article>
    );
  }
  return (
    <article className="svi-bloque svi-audiencia" onClick={abrir}>
      {r.hora && <time className="svi-hora">{r.hora}</time>}
      <span className="svi-cuerpo">
        {r.ante && <b className="svi-barrio">Ante {r.ante}</b>}
        <button type="button" className="svi-dir" onClick={abrirParo}>{r.direccion || 'Sin dirección'}</button>
        {r.caso && <span className={'svi-exp' + (/^Exp\./.test(r.caso) ? ' exp-tag' : '')}>{r.caso}</span>}
      </span>
    </article>
  );
}

// La tarjeta grande de Inicio. `modo` 'visitas' (lo propio o el equipo) o
// 'audiencias' (admin: las citas del bloque, `audienciasPorDia`, que abren
// con `onAbrirAudiencia`). En el celular conserva la tira de días y la lista
// del día de siempre, con el bloque nuevo.
function SemanaInicio({ datos, esAdmin, puedeGestionar, miNombre, inspectores, onAbrir, onReasignar, inspector: inspectorExt, onInspector,
  offset: offsetExt, onOffset, enAtencion, cargando, onRecargar, onAbrirDia, onIrAtencion, nAtencion,
  modo, audienciasPorDia, onAbrirAudiencia, cargandoAudiencias, supervisorAgenda, showOwner }) {
  const s = useSemanaVisitas({ datos, esAdmin, puedeGestionar, miNombre, inspectores, inspector: inspectorExt, onInspector,
    offset: offsetExt, onOffset, enAtencion, cargando, onRecargar });
  const { dias, porDia, hoyIdx, conRuta, sel, movil, gridRef, listaRef } = s;
  const aud = modo === 'audiencias';
  // Lo que se pinta en cada día y cómo se cuenta («visitas» o «citas»).
  const porDiaVer = aud ? (audienciasPorDia || [[], [], [], [], []]) : porDia;
  const que = aud ? ['cita', 'citas'] : ['visita', 'visitas'];
  const [vista, setVista] = useStateSV(_sviVistaInicial);
  // En el celular no hay «Semana»: la tira elige el día y abajo va su lista.
  const enSemana = !movil && vista === 'semana';
  useEffectSV(() => { if (!movil) _svPrefsGuardar({ vista }); }, [vista, movil]);
  // Al volver del celular al escritorio, la vista guardada vuelve a mandar.
  useEffectSV(() => { if (!movil) setVista(_sviVistaInicial()); }, [movil]);

  const total = porDiaVer.reduce((n, l) => n + l.length, 0);
  const nSel = porDiaVer[sel].length;
  const cargandoVer = cargando || (aud && cargandoAudiencias);
  const motivoDe = (f) => (enAtencion && enAtencion.get ? enAtencion.get(f._idx) : null);

  function verDia(i) { setVista('dia'); s.setDiaSel(i); }
  // ‹ › entre días: al salir de la semana cambia de semana (saltarDiaSemana).
  function saltar(delta) {
    const salto = saltarDiaSemana(sel, delta);
    if (salto.semana) { s.saltoRef.current = true; s.setOffset(s.offset + salto.semana); }
    s.setDiaSel(salto.dia);
  }
  function arrastrar(d, i) {
    return {
      arrastrable: s.puedeOrdenar(d) || s.puedeMover(d),
      onDragStart: (e) => { s.setArrastre(d._idx); try { e.dataTransfer.setData('text/plain', String(d._idx)); } catch (x) {} },
      onDragOver: (e) => { if (s.arrastre != null) e.preventDefault(); },
      onDrop: (e) => { e.preventDefault(); e.stopPropagation(); s.soltar(dias[i], porDia[i], d._idx); },
    };
  }

  const resumen = (
    <div className="svi-resumen">
      {!movil && (
        <div className="ag-seg ph-seg svi-modos" role="group" aria-label="Ver la semana o un día">
          <button type="button" aria-pressed={enSemana} onClick={() => setVista('semana')}>Semana</button>
          <button type="button" aria-pressed={!enSemana} onClick={() => setVista('dia')}>Día</button>
        </div>
      )}
      {enSemana ? (
        <strong className="svi-total">{supervisorAgenda && cargandoVer ? '—' : total} esta semana</strong>
      ) : movil ? (
        // En el celular la tira de abajo elige el día: aquí solo el conteo.
        <strong className="svi-total">{pluralEs(nSel, que[0], que[1])}</strong>
      ) : (
        <div className="svi-total">
          <button type="button" className="svi-salto" aria-label="Día anterior" onClick={() => saltar(-1)}><Icon.ChevronLeft size={16} /></button>
          <strong>{tituloDiaSemana(dias[sel]) + ' · ' + pluralEs(nSel, que[0], que[1])}</strong>
          <button type="button" className="svi-salto" aria-label="Día siguiente" onClick={() => saltar(1)}><Icon.ChevronRight size={16} /></button>
        </div>
      )}
      <button type="button" className="svi-gestionar" onClick={onIrAtencion} disabled={!nAtencion}>
        {nAtencion == null ? '—' : nAtencion} por gestionar ›
      </button>
    </div>
  );

  const fechas = (
    <div className="svi-fechas" role="group" aria-label="Días de la semana">
      {dias.map((d, i) => {
        const n = porDiaVer[i].length;
        return (
          <button key={i} type="button" className={'svi-fecha' + (i === hoyIdx ? ' hoy' : '')}
            aria-pressed={!enSemana && i === sel}
            aria-label={tituloDiaSemana(d) + ', ' + (cargandoVer ? 'cargando' : pluralEs(n, que[0], que[1]))}
            onClick={() => verDia(i)}>
            <span className="svi-fecha-rot">{i === hoyIdx ? 'Hoy' : DIAS_ROTULO_SEMANA[i]} <b>{d.getDate()}</b></span>
            <span className={'svi-fecha-n' + (n && !cargandoVer ? '' : ' vacio')}>{cargandoVer ? '—' : pluralEs(n, que[0], que[1])}</span>
          </button>
        );
      })}
    </div>
  );

  const vacioTxt = aud ? 'Sin citas' : 'Sin visitas';
  const diaAcc = (!aud && (onAbrirDia || conRuta[sel])) ? (
    <div className="sv-dia-acc">
      {conRuta[sel] && (
        <button type="button" className="sv-ruta" onClick={() => s.setRutaDia(dias[sel])}>
          <Icon.Route size={16} /> Ruta del día
        </button>
      )}
      {onAbrirDia && (
        <button type="button" className="sv-agendar" onClick={() => onAbrirDia(dias[sel])}>
          Ver en Agenda
        </button>
      )}
    </div>
  ) : null;

  // ── Celular: lo de hoy (tira + lista del día) con el bloque nuevo ──
  if (movil) {
    const lista = porDiaVer[sel];
    const ordenables = !aud && lista.filter((f) => s.puedeOrdenar(f)).length;
    return (
      <div className="svi svi-movil" aria-busy={cargandoVer || undefined}>
        {resumen}
        <div className="sv-tira" role="group" aria-label="Días de la semana">
          {dias.map((d, i) => (
            <button key={i} type="button" className={'sv-dia' + (i === sel ? ' activo' : '') + (i === hoyIdx ? ' hoy' : '')}
              onClick={() => s.setDiaSel(i)} aria-pressed={i === sel}
              aria-label={tituloDiaSemana(d) + ', ' + (cargandoVer ? 'cargando' : pluralEs(porDiaVer[i].length, que[0], que[1]))}>
              <span className="sv-dia-rot">{i === hoyIdx ? 'Hoy' : DIAS_ROTULO_SEMANA[i]} {d.getDate()}</span>
              <span className={'sv-dia-num' + (porDiaVer[i].length === 0 ? ' vacio' : '')}>
                {cargandoVer ? '—' : (porDiaVer[i].length || '—')}
              </span>
            </button>
          ))}
        </div>
        <div className="sv-lista" ref={listaRef}>
          {diaAcc}
          {cargandoVer && <Esqueleto tipo="renglon" n={3} />}
          {!cargandoVer && lista.length === 0 && <div className="sv-vacio">{vacioTxt}</div>}
          {ordenables > 1 && (
            <p className="sv-orden-ayuda">Para cambiar el orden, mantén presionada una visita y arrástrala.</p>
          )}
          {aud ? lista.map((c, i) => (
            <BloqueAudiencia key={(c.cupo && c.cupo.idCupo) || ('v' + (c.fila && c.fila._idx)) || i} cita={c} onAbrir={onAbrirAudiencia}
              supervisorAgenda={supervisorAgenda} showOwner={showOwner} />
          )) : lista.map((f, i) => (
            <BloqueVisita key={f._idx || i} f={f} n={i + 1} motivo={motivoDe(f)} onAbrir={onAbrir}
              inspectores={inspectores} onReasignar={onReasignar} rows={s.datosEf} rules={s.rules}
              ordenable={s.puedeOrdenar(f) && lista.length > 1} />
          ))}
          {!aud && s.pieOrden(dias[sel], lista)}
        </div>
        {s.hojaRuta}
        {s.aviso}
      </div>
    );
  }

  // ── Escritorio, vista «Semana»: cinco carriles ──
  const carriles = (
    <div className="svi-carriles" ref={gridRef}>
      {dias.map((d, i) => (
        <div key={i} className={'svi-carril' + (i === hoyIdx ? ' hoy' : '')}
          onDragOver={(e) => { if (s.arrastre != null) e.preventDefault(); }}
          onDrop={(e) => { e.preventDefault(); s.soltar(d, porDia[i], null); }}>
          <div className="svi-carril-acc">
            {!aud && conRuta[i] && (
              <button type="button" className="sv-ruta" aria-label={'Ruta del ' + SV_DIAS_LARGOS[i] + ' ' + d.getDate()}
                onClick={() => s.setRutaDia(d)}>
                <Icon.Route size={14} /> Ruta
              </button>
            )}
          </div>
          {cargandoVer && i === 0 && <Esqueleto tipo="renglon" n={2} />}
          {!cargandoVer && porDiaVer[i].length === 0 && <div className="sv-vacio">{vacioTxt}</div>}
          {aud ? porDiaVer[i].map((c, j) => (
            <BloqueAudiencia key={(c.cupo && c.cupo.idCupo) || ('v' + (c.fila && c.fila._idx)) || j} cita={c} onAbrir={onAbrirAudiencia}
              supervisorAgenda={supervisorAgenda} showOwner={showOwner} />
          )) : porDia[i].map((f, j) => (
            <BloqueVisita key={f._idx || j} f={f} motivo={motivoDe(f)} onAbrir={onAbrir}
              inspectores={inspectores} onReasignar={onReasignar} rows={s.datosEf} rules={s.rules} {...arrastrar(f, i)} />
          ))}
          {!aud && s.pieOrden(d, porDia[i])}
        </div>
      ))}
    </div>
  );

  // ── Escritorio, vista «Día»: renglones anchos, con ‹ › entre días ──
  const listaDia = porDiaVer[sel];
  const renglones = (
    <div className="sv-lista svi-dia" ref={listaRef}>
      {diaAcc}
      {cargandoVer && <Esqueleto tipo="renglon" n={3} />}
      {!cargandoVer && listaDia.length === 0 && <div className="sv-vacio">{vacioTxt}</div>}
      {aud ? listaDia.map((c, i) => (
        <BloqueAudiencia key={(c.cupo && c.cupo.idCupo) || ('v' + (c.fila && c.fila._idx)) || i} cita={c} onAbrir={onAbrirAudiencia}
          supervisorAgenda={supervisorAgenda} showOwner={showOwner} renglon />
      )) : listaDia.map((f, i) => (
        <BloqueVisita key={f._idx || i} f={f} motivo={motivoDe(f)} onAbrir={onAbrir} renglon
          inspectores={inspectores} onReasignar={onReasignar} rows={s.datosEf} rules={s.rules} {...arrastrar(f, sel)} />
      ))}
      {!aud && s.pieOrden(dias[sel], listaDia)}
    </div>
  );

  return (
    <div className="svi" aria-busy={cargandoVer || undefined}>
      {resumen}
      {fechas}
      {enSemana ? carriles : renglones}
      {s.hojaRuta}
      {s.aviso}
    </div>
  );
}

if (typeof window !== 'undefined') {
  window.SemanaVisitas = SemanaVisitas;
  window.SemanaInicio = SemanaInicio;
}
