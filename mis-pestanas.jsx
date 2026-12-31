// ═══════════════════════════════════════════════════════════════
// mis-pestanas.jsx — «Mis pestañas»: cada quien oculta y ordena las suyas (2026-12-23).
// Nunca agrega: `menu` ya viene con lo que dan su rol, sus permisos y lo que dejó el administrador
// (menuPestanas, utils.js). Oculta = fuera del menú; los enlaces a esa pantalla siguen abriendo.
// ═══════════════════════════════════════════════════════════════
const { useState: useStateMP, useEffect: useEffectMP } = React;

// Cambia cuando Equipo cambia quién hace audiencias (procFijarSustanciadores): va en las dependencias.
function useEquipoAudiencias() {
  const [n, setN] = useStateMP(0);
  useEffectMP(() => {
    const f = () => setN(x => x + 1);
    window.addEventListener('cu-equipo-audiencias', f);
    return () => window.removeEventListener('cu-equipo-audiencias', f);
  }, []);
  return n;
}

function MisPestanas({ menu, onCerrar }) {
  const [lista, setLista] = useStateMP(menu);
  const [busy, setBusy] = useStateMP(false);
  useRetenerCapa(busy);
  const [error, setError] = useStateMP('');
  const texto = (l) => l.map(p => p.k + (p.oculta ? '-' : '')).join();
  const cambio = texto(lista) !== texto(menu);

  function mover(i, paso) {
    setLista(l => { const n = l.slice(); n.splice(i + paso, 0, n.splice(i, 1)[0]); return n; });
  }
  async function guardar(ocultas, orden) {
    if (busy) return;
    setBusy(orden.length ? 'guardar' : 'restablecer'); setError('');
    try { await guardarMisPestanas(ocultas, orden); onCerrar(); }
    catch (e) { setError(e.message); setBusy(false); }
  }
  return (
    <HojaAU titulo="Mis pestañas" onCerrar={onCerrar}>
      <p className="mp-nota">En el celular, las primeras quedan abajo y las demás en «Más».</p>
      <ul className="mp-lista">
        {lista.map((p, i) => (
          <li key={p.k}>
            <label className="adm-ck">
              <input type="checkbox" checked={!p.oculta} disabled={!!busy || p.k === 'buscar'}
                onChange={() => setLista(l => l.map(x => x.k === p.k ? Object.assign({}, x, { oculta: !x.oculta }) : x))} />
              <span>{p.label}{p.k === 'buscar' && <i>siempre visible</i>}</span>
            </label>
            <button type="button" className="mp-mover" aria-label={'Subir ' + p.label} disabled={!!busy || i === 0} onClick={() => mover(i, -1)}><Icon.ArrowUp size={18} /></button>
            <button type="button" className="mp-mover baja" aria-label={'Bajar ' + p.label} disabled={!!busy || i === lista.length - 1} onClick={() => mover(i, 1)}><Icon.ArrowUp size={18} /></button>
          </li>
        ))}
      </ul>
      {error && <p className="au-cl-err" role="alert">{error}</p>}
      <div className="au-cl-acc">
        <button type="button" className="btn-principal btn-chico" disabled={!!busy || !cambio} aria-busy={busy === 'guardar' || undefined}
          onClick={() => guardar(lista.filter(p => p.oculta).map(p => p.k), lista.map(p => p.k))}>{busy === 'guardar' ? 'Guardando…' : 'Guardar'}</button>
        <button type="button" className="au-cl-texto" disabled={!!busy} aria-busy={busy === 'restablecer' || undefined} onClick={() => guardar([], [])}>{busy === 'restablecer' ? 'Restableciendo…' : 'Restablecer'}</button>
      </div>
    </HojaAU>
  );
}
