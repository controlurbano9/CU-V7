// ═══════════════════════════════════════════════════════════════
// v6/modal.jsx — Modal in-app + API Promise-based reemplazando
// window.confirm/alert. Expone:
//   await appConfirm(msg, {titulo, btnOk, btnCancel, btnAlt, peligro, cuidado, tono}) → bool | 'alt'
//   await appAlert(msg,   {titulo, btnOk, tono})                             → true
//
// `tono`: 'info' (defecto) | 'exito' | 'aviso' | 'error'
//   El icono comunica QUÉ PASÓ; el botón comunica QUÉ VAS A HACER.
//   Un aviso de error NO pinta el botón de rojo (el botón solo cierra);
//   el rojo del botón queda reservado a `peligro: true`, donde la acción
//   que se dispara no se puede deshacer. Si se puede, pero conviene
//   confirmarla con calma, `cuidado: true`: el mismo aviso y el mismo freno
//   al Enter, con el botón en tinta.
//
// `btnAlt` (solo confirm): un tercer botón, entre «Cancelar» y el principal,
//   que resuelve con el string 'alt'. Para cuando cerrar el aviso (Esc, el
//   fondo, «Cancelar» → false) no debe significar lo mismo que una tercera
//   salida: el que la quiera la pide con el botón. Sin `btnAlt` el confirm
//   resuelve exactamente como siempre (true / false).
//
// Si <ModalHost /> aún no se ha montado (boot temprano), cae en
// el confirm/alert nativo del browser para no perder mensajes.
// ═══════════════════════════════════════════════════════════════
const { useState: useStateM, useEffect: useEffectM, useRef: useRefM } = React;

// ── Navegación con memoria (crearNavApp, utils.js) ───────────────
const AppNav = window.AppNav = crearNavApp(window.history, function () {
  return appConfirm('Lo que hiciste aquí no se ha guardado.', { titulo: '¿Descartar los cambios?', btnOk: 'Descartar', btnCancel: 'Seguir aquí', peligro: true });
}, () => window.location.pathname + window.location.search);

// useState que recuerda su valor en la entrada del historial: al volver a la
// pantalla arranca como quedó; en una navegación nueva, con `inicial`.
function useSitio(clave, inicial) {
  const [entrada] = useStateM(() => AppNav.actual());
  const [valor, setValor] = useStateM(() => clave in entrada.estado ? entrada.estado[clave]
    : typeof inicial === 'function' ? inicial() : inicial);
  useEffectM(() => { entrada.estado[clave] = valor; }, [entrada, clave, valor]);
  return [valor, setValor];
}

// Como useRef, pero recordado igual que useSitio.
function useSitioRef(clave, inicial) {
  return useStateM(() => { const e = AppNav.actual().estado; return e[clave] || (e[clave] = { current: inicial }); })[0];
}

// → función que dice si dentro de `raiz` hay algo escrito que sigue ahí. No
// cuentan las búsquedas ni lo que guarda su propio borrador ([data-sin-aviso]).
function useTocado(raiz) {
  const antes = useRefM(new Map());
  useEffectM(() => {
    const el = raiz.current;
    if (!el) return undefined;
    const escribe = x => x && /^(INPUT|TEXTAREA|SELECT)$/.test(x.tagName) &&
      !/^(search|radio|checkbox|file|button)$/.test(x.type) && !x.closest('[data-sin-aviso]');
    const entra = e => { const x = e.target; if (escribe(x) && !antes.current.has(x)) antes.current.set(x, x.value); };
    if (el.contains(document.activeElement)) entra({ target: document.activeElement });
    el.addEventListener('focusin', entra);
    return () => el.removeEventListener('focusin', entra);
  }, []);
  return useRefM(() => [...antes.current].some(([x, v]) => x.isConnected && x.value !== v)).current;
}

// Algo abierto encima de la pantalla: «atrás» y Esc lo cierran antes de salir,
// y el foco vuelve a donde estaba. → { cerrar } para la × y el velo, que
// preguntan igual.
//   opciones.raiz  → pregunta si dentro hay algo escrito sin guardar
//   opciones.sucia → la misma pregunta, con una regla propia
//   opciones.vista → un paso dentro de la pantalla: solo «atrás» lo deshace
function useCapa(abierta, cerrar, opciones) {
  const o = opciones || {};
  const ref = useRefM({});
  const r = ref.current;
  r.cerrar = cerrar;
  r.sucia = o.sucia;
  // Al pintar y no en el efecto: los efectos de adentro ya habrían movido el foco.
  if (abierta && !r.abierta) r.previo = document.activeElement;
  r.abierta = !!abierta;
  const vacia = useRefM(null);
  const tocado = useTocado(o.raiz || vacia);
  useEffectM(() => {
    if (!abierta) return undefined;
    const capa = AppNav.abrirCapa(() => r.cerrar(), () => tocado() || !!(r.sucia && r.sucia()), o.vista);
    const previo = r.previo;
    r.capa = capa;
    return () => {
      capa.fuera(); r.capa = null;
      setTimeout(() => {
        const act = document.activeElement;
        if ((!act || act === document.body) && previo && previo.isConnected && previo.focus) previo.focus({ preventScroll: true });
      }, 0);
    };
  }, [!!abierta]);
  return useRefM({ cerrar: () => { if (r.capa) r.capa.cerrar(); } }).current;
}
// Lo llama quien envía desde una hoja. A los 30 s la suelta: los envíos no tienen límite de
// tiempo y sin esto alguien podría quedar encerrado. → { current: retenida }, para lo que no es una
// capa (el panel de la cita en escritorio) o se cierra por su cuenta (PopoverPR).
const RETENER_MS = 30000;
function useRetenerCapa(enviando) {
  const retenida = useRefM(false);
  useEffectM(() => {
    if (!enviando) return undefined;
    const suelta = AppNav.retener();
    // La × que se apaga es la de esta hoja, no la de otra que se abra encima.
    const hoja = [...document.querySelectorAll('.au-hoj-ovl, .prc-velo, .ph-panel.au-cita, .ph-mov')].pop();
    const soltar = () => { suelta(); retenida.current = false; if (hoja) hoja.classList.remove('enviando'); };
    retenida.current = true;
    if (hoja) hoja.classList.add('enviando');
    let fin = null;
    const t = setTimeout(() => {
      soltar();
      fin = avisosHaciendo.poner('Sigue sin llegar la respuesta. Puedes cerrar; después revisa si quedó.');
    }, RETENER_MS);
    return () => { clearTimeout(t); soltar(); if (fin) fin(); };
  }, [!!enviando]);
  return retenida;
}
// Esc, para todas. El visor de fotos y el escáner tienen el suyo.
window.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented || window._cuVisorFotos || !AppNav.hayCapa()) return;
  e.preventDefault();
  AppNav.cerrarCapa();
});

// ── El desplazamiento y el foco de la pantalla que se deja ───────
AppNav.antesDeSalir(() => {
  const cont = document.getElementById('content-desktop');
  const act = document.activeElement;
  // Cualquier caja que se haya movido, por su clase y su puesto. La lista de
  // Audiencias se recoloca sola por fecha ([data-sitio-propio]).
  const cajas = !cont ? [] : [cont, ...cont.querySelectorAll('*')]
    .filter(x => x.scrollTop > 0 && !('sitioPropio' in x.dataset))
    .map(x => { const s = x.id ? '#' + x.id : '.' + (x.classList[0] || ''); return [s, s === '.' ? -1 : [...document.querySelectorAll(s)].indexOf(x), x.scrollTop]; })
    .filter(c => c[1] >= 0);
  if (window.scrollY > 0) cajas.push(['html', 0, window.scrollY]);
  const foco = cont && act && act !== cont && cont.contains(act) ? { tag: act.tagName, texto: act.innerText || act.getAttribute('aria-label') || '' } : null;
  if (foco) foco.n = _navIguales(cont, foco).indexOf(act);
  return { _cajas: cajas, _foco: foco };
});
function _navIguales(cont, foco) {
  return [...cont.querySelectorAll(foco.tag)].filter(x => (x.innerText || x.getAttribute('aria-label') || '') === foco.texto);
}
// Los datos llegan después de pintar: se insiste hasta que la lista tenga el
// alto que tenía, y se deja en cuanto la persona toca algo.
function reponerDesplazamiento(estado) {
  if (!estado || !estado._cajas) return;
  let faltan = estado._cajas, foco = estado._foco, fin = false;
  const parar = () => { fin = true; };
  const eventos = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  eventos.forEach(e => window.addEventListener(e, parar, { once: true, passive: true }));
  const t0 = Date.now();
  (function paso() {
    if (fin || Date.now() - t0 > 8000 || (!faltan.length && !foco)) { eventos.forEach(e => window.removeEventListener(e, parar)); return; }
    faltan = faltan.filter(([s, n, y]) => {
      const el = document.querySelectorAll(s)[n];
      if (!el || el.scrollHeight - el.clientHeight < y - 2) return true;
      el.scrollTop = y;
      return false;
    });
    const cont = document.getElementById('content-desktop');
    if (foco && cont && !faltan.length) {
      const el = _navIguales(cont, foco)[foco.n];
      if (el) { if (!document.activeElement || document.activeElement === document.body) el.focus({ preventScroll: true }); foco = null; }
    }
    setTimeout(paso, 120);
  })();
}

// Bridge entre la API global y el state del Host. Se setea al montar
// el ModalHost; null mientras no exista.
let _pushModal = null;

let _modalSeq = 0;   // id estable por modal — el índice cambia al desapilar

function ModalHost() {
  const [modales, setModales] = useStateM([]);

  useEffectM(() => {
    _pushModal = function(m) {
      setModales(function(prev) { return prev.concat([Object.assign({ _id: ++_modalSeq }, m)]); });
    };
    return function() { _pushModal = null; };
  }, []);

  // Bloqueo de scroll del fondo mientras haya algún diálogo abierto.
  // Sin esto, en móvil el dedo arrastra la página detrás del sheet y el
  // formulario pierde la posición de lectura.
  useEffectM(function() {
    if (!modales.length) return;
    const previo = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return function() { document.body.style.overflow = previo; };
  }, [modales.length]);

  // El resolver de la promesa es un efecto: ejecutarlo dentro del updater de
  // setModales lo hacía correr dos veces en StrictMode y en cualquier
  // re-ejecución del updater. Ahora el efecto va fuera y el updater solo filtra.
  function resolver(id, valor) {
    const m = modales.find(function(x) { return x._id === id; });
    setModales(function(prev) { return prev.filter(function(x) { return x._id !== id; }); });
    if (m && m.resolver) m.resolver(valor);
  }

  if (!modales.length) return null;
  return (
    <>
      {modales.map(function(m, idx) {
        return <ModalUI key={m._id} {...m}
          esUltimo={idx === modales.length - 1}
          onResolver={function(v) { resolver(m._id, v); }} />;
      })}
    </>
  );
}

// Iconos de tono — Heroicons outline, stroke unificado con `.ico` del sistema.
function _DlgIcono({ tono }) {
  const comun = {
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
  };
  if (tono === 'exito') {
    return <svg {...comun}><path d="M4.5 12.75l6 6 9-13.5" /></svg>;
  }
  if (tono === 'error') {
    return <svg {...comun}><path d="M6 18L18 6M6 6l12 12" /></svg>;
  }
  if (tono === 'aviso') {
    return (
      <svg {...comun}>
        <path d="M12 9v4.5m0 3.75h.008" />
        <path d="M10.34 3.94a1.92 1.92 0 013.32 0l7.4 12.82a1.92 1.92 0 01-1.66 2.87H4.6a1.92 1.92 0 01-1.66-2.87l7.4-12.82z" />
      </svg>
    );
  }
  // info (defecto)
  return (
    <svg {...comun}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11.25v4.5M12 8.25h.008" />
    </svg>
  );
}

function ModalUI({ tipo, titulo, mensaje, btnOk, btnCancel, btnAlt, peligro, cuidado, tono, esUltimo, onResolver }) {
  const cardRef  = useRefM(null);
  const okRef    = useRefM(null);
  const previoRef = useRefM(null);

  const esConfirm = tipo === 'confirm';
  // Con `peligro` o `cuidado` se lee como aviso y no se confirma con un Enter reflejo.
  const conFreno = esConfirm && !!(peligro || cuidado);
  const tonoFinal = tono || (peligro || cuidado ? 'aviso' : 'info');

  // Esc y «atrás» cancelan (confirm) o cierran (alert).
  useCapa(true, () => onResolver(!esConfirm));

  // Teclado: Enter acepta (salvo con freno: ahí solo con el foco en su botón); Tab
  // queda atrapado dentro del diálogo. Solo el modal superior escucha:
  // antes cada modal apilado registraba su propio listener y un Esc los
  // resolvía todos de golpe.
  useEffectM(function() {
    if (esUltimo === false) return;
    function onKey(e) {
      if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (!conFreno) onResolver(true); return; }
      if (e.key !== 'Tab') return;
      // Focus trap: sin esto, Tab saca el foco al formulario de atrás, que
      // sigue en el DOM y es operable con teclado bajo el overlay.
      const foco = cardRef.current && cardRef.current.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
      if (!foco || !foco.length) return;
      const primero = foco[0], ultimo = foco[foco.length - 1];
      if (e.shiftKey && (document.activeElement === primero || document.activeElement === cardRef.current)) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
    }
    window.addEventListener('keydown', onKey);
    return function() { window.removeEventListener('keydown', onKey); };
  }, [onResolver, conFreno, esUltimo]);

  // Foco al abrir y devolución al cerrar.
  // NO se autoenfoca el botón de acción en un confirm con freno: un Enter
  // reflejo (muy común tras teclear en el formulario) confirmaba la acción.
  // En ese caso el foco arranca en la tarjeta, donde Enter no hace nada.
  useEffectM(function() {
    if (esUltimo === false) return;
    previoRef.current = document.activeElement;
    const destino = conFreno ? cardRef.current : okRef.current;
    if (destino) destino.focus();
    return function() {
      const p = previoRef.current;
      if (p && typeof p.focus === 'function' && document.contains(p)) p.focus();
    };
  }, [esUltimo, conFreno]);

  const clases = 'dlg dlg-' + tonoFinal + (peligro ? ' dlg-peligro' : '');
  const tituloId  = 'dlg-t-' + tonoFinal;
  const mensajeId = 'dlg-m-' + tonoFinal;

  return (
    <div className="dlg-overlay" onClick={function() { onResolver(esConfirm ? false : true); }}>
      <div ref={cardRef} className={clases} tabIndex={-1}
        role={esConfirm ? 'alertdialog' : 'dialog'} aria-modal="true"
        aria-labelledby={titulo ? tituloId : undefined}
        aria-describedby={mensajeId}
        onClick={function(e) { e.stopPropagation(); }}>
        {/* Grip: pista de que en móvil es un sheet descartable */}
        <div className="dlg-grip" aria-hidden="true" />
        <div className="dlg-head">
          <div className="dlg-icono"><_DlgIcono tono={tonoFinal} /></div>
          <div className="dlg-cuerpo">
            {titulo && <div className="dlg-titulo" id={tituloId}>{titulo}</div>}
            <div className="dlg-mensaje" id={mensajeId}>{mensaje}</div>
          </div>
        </div>
        <div className={'dlg-acciones' + (esConfirm && btnAlt ? ' dlg-acciones-3' : '')}>
          {esConfirm && (
            <button type="button" className="dlg-btn dlg-btn-cancel"
              onClick={function() { onResolver(false); }}>
              {btnCancel || 'Cancelar'}
            </button>
          )}
          {/* Tercera salida, solo si la piden: Esc y el fondo siguen siendo
              «Cancelar» (false); esta solo se dispara con el botón. */}
          {esConfirm && btnAlt && (
            <button type="button" className="dlg-btn dlg-btn-cancel"
              onClick={function() { onResolver('alt'); }}>
              {btnAlt}
            </button>
          )}
          <button type="button" ref={okRef} className="dlg-btn dlg-btn-ok"
            onClick={function() { onResolver(true); }}>
            {btnOk || (esConfirm ? 'Aceptar' : 'Entendido')}
          </button>
        </div>
      </div>
    </div>
  );
}

// API global Promise-based — caída a nativo si el host aún no monta.
window.appConfirm = function(mensaje, opts) {
  return new Promise(function(resolver) {
    if (_pushModal) {
      _pushModal(Object.assign({ tipo: 'confirm', mensaje: mensaje, resolver: resolver }, opts || {}));
    } else {
      resolver(window.confirm(mensaje));
    }
  });
};

window.appAlert = function(mensaje, opts) {
  return new Promise(function(resolver) {
    if (_pushModal) {
      _pushModal(Object.assign({ tipo: 'alert', mensaje: mensaje, resolver: resolver }, opts || {}));
    } else {
      window.alert(mensaje);
      resolver(true);
    }
  });
};

window.ModalHost = ModalHost;
