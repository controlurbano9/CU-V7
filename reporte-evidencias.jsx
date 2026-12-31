// ═══════════════════════════════════════════════════════════════
// reporte-evidencias.jsx — Administración › Evidencias (2026-11-04)
//
// Reporte mensual de evidencias: se elige el mes (por FECHA DE VISITA), la
// app sugiere las visitas COMPLETADAS más representativas —primero las que
// tienen orden de suspensión— y genera en Drive una carpeta compartida con
// una subcarpeta por visita (nombre = dirección) con el acta y el registro
// fotográfico en PDF. Queda historial en la hoja REPORTES_EVIDENCIAS.
// La regla (quién puede ir, en qué orden) vive en utils.js
// (candidatasEvidencias) y se prueba en tests/reporte-evidencias.test.js;
// aquí solo se pinta. Solo ADMIN (lo exige también el backend).
// ═══════════════════════════════════════════════════════════════
const { useState: useStateEv, useEffect: useEffectEv, useMemo: useMemoEv } = React;

function TabEvidencias({ visitas }) {
  const [mes, setMes] = useStateEv(() => mesPorDefectoEvidencias(new Date()));
  const [hist, setHist] = useStateEv(null);          // filas de REPORTES_EVIDENCIAS
  const [histError, setHistError] = useStateEv('');
  // Sin historial leído no se genera: no se sabría si se va a reemplazar un reporte (2026-12-23).
  const histListo = hist !== null && !histError;
  // Claves elegidas, en el orden del reporte. null = la sugerencia de la app.
  const [sel, setSel] = useStateEv(null);
  const [generando, setGenerando] = useStateEv(false);
  const [resultado, setResultado] = useStateEv(null);
  const [noEligAbierto, setNoEligAbierto] = useStateEv(false);
  const [histAbierto, setHistAbierto] = useStateEv(false);
  const [copiado, setCopiado] = useStateEv(false);

  useEffectEv(() => { cargarHistorial(); }, []);

  function cargarHistorial() {
    setHistError('');
    return leerReportesEvidencias().then(setHist)
      .catch(e => { setHistError(e.message || 'No se pudo leer el historial.'); });
  }

  const meses = useMemoEv(() => mesesRecientesEvidencias(new Date(), 13), []);
  const cand = useMemoEv(() => candidatasEvidencias(visitas, mes, hist || [], EVIDENCIAS_POR_MES),
    [visitas, mes, hist]);
  const porMes = useMemoEv(() => historialEvidenciasPorMes(hist || []), [hist]);
  const yaGenerado = porMes.find(g => g.mes === mes) || null;

  const elegidas = sel || cand.sugeridas;
  const porClave = useMemoEv(() => {
    const m = {};
    cand.elegibles.forEach(e => { m[e.clave] = e; });
    return m;
  }, [cand]);
  // Una clave elegida que ya no está entre las elegibles (la BD cambió) se cae.
  const elegidasVivas = elegidas.filter(k => porClave[k]);
  const esSugerencia = !sel || (sel.length === cand.sugeridas.length && sel.every((k, i) => k === cand.sugeridas[i]));

  function cambiarMes(m) {
    setMes(m); setSel(null); setResultado(null); setNoEligAbierto(false);
  }

  function alternar(clave) {
    const base = elegidasVivas.slice();
    const i = base.indexOf(clave);
    if (i >= 0) base.splice(i, 1);
    else if (base.length < EVIDENCIAS_MAX) base.push(clave);
    setSel(base);
  }

  async function generar() {
    if (generando || !histListo || !elegidasVivas.length) return;
    const nombre = nombreMesEvidencias(mes);
    const partes = ['Se crea en Drive la carpeta «Evidencias ' + nombre + '» con ' +
      elegidasVivas.length + (elegidasVivas.length === 1 ? ' visita' : ' visitas') +
      ' (acta y registro fotográfico en PDF), compartida a quien tenga el enlace.'];
    if (elegidasVivas.length < EVIDENCIAS_POR_MES) {
      partes.push('Van menos de ' + EVIDENCIAS_POR_MES + ' visitas.');
    }
    if (yaGenerado) {
      partes.push('Ya hay un reporte de ' + nombre + ' (' + yaGenerado.fecha + '): se reemplaza, y las copias anteriores van a la papelera de Drive.');
    }
    if (!(await appConfirm(partes.join('\n\n'), {
      titulo: yaGenerado ? 'Reemplazar reporte de ' + nombre : 'Generar reporte de ' + nombre,
      btnOk: yaGenerado ? 'Reemplazar' : 'Generar',
    }))) return;

    setGenerando(true); setResultado(null); setCopiado(false);
    try {
      const pedidas = elegidasVivas.map(k => {
        const f = porClave[k].f;
        return { idVisita: f['ID_VISITA'] || '', fila: f._idx, radicado: f['RADICADO'] || '' };
      });
      let r = await generarReporteEvidencias(mes, pedidas, yaGenerado ? yaGenerado.fecha || 'sin-historial' : '');
      // Entre leer el historial y generar, otra persona pudo hacer el del mes: se pregunta otra vez.
      while (r.yaExiste) {
        const seguir = await appConfirm(r.fecha
          ? titleCaseNombre(r.por || 'Otra persona') + ' ya generó el reporte de ' + nombre + ' (' + r.fecha + '). Si sigues se reemplaza, y sus copias van a la papelera de Drive.'
          : 'La carpeta de ' + nombre + ' ya tiene archivos en Drive. Si sigues se reemplazan, y lo anterior va a la papelera.', {
          titulo: 'Ya hay un reporte de ' + nombre, btnOk: 'Reemplazar',
        });
        if (!seguir) { setGenerando(false); await cargarHistorial(); return; }
        r = await generarReporteEvidencias(mes, pedidas, r.marca);
      }
      setResultado(r);
      setSel(null);
      await cargarHistorial();
    } catch (e) {
      await appAlert(e.message || 'No se pudo generar el reporte.', { tono: 'error', titulo: 'No se generó el reporte' });
    }
    setGenerando(false);
  }

  const fila = (e, elegible) => {
    const n = elegidasVivas.indexOf(e.clave);
    const marcada = n >= 0;
    const lleno = !marcada && elegidasVivas.length >= EVIDENCIAS_MAX;
    const f = e.f;
    const barrio = f['BARRIO/VEREDA'] || f['BARRIO'] || '';
    const contenido = (
      <>
        {elegible && <span className={'ev-num' + (marcada ? ' activo' : '')} aria-hidden="true">{marcada ? n + 1 : ''}</span>}
        <span className="ev-txt">
          <b>{direccionVisible(e.dir) || 'Sin dirección'}</b>
          <small>{[barrio && nombrePropio(barrio), e.com && (e.com === 'RURAL' ? 'Rural' : 'Comuna ' + e.com), titleCaseNombre(e.ins), formatearFecha(f['FECHA DE VISITA']), e.rad].filter(Boolean).join(' · ')}</small>
        </span>
        <span className="ev-motivos">
          {e.motivos.map(m => <span key={m} className={/^Suspensión/.test(m) ? 'sus' : ''}>{m}</span>)}
          {e.faltas.map(m => <span key={m}>Falta {m.toLowerCase()}</span>)}
        </span>
      </>
    );
    if (!elegible) return <div key={e.clave} className="ev-item">{contenido}</div>;
    return (
      <button key={e.clave} type="button" className="ev-item" aria-pressed={marcada} disabled={lleno || generando} onClick={() => alternar(e.clave)}
        title={lleno ? 'Máximo ' + EVIDENCIAS_MAX + ' visitas por reporte' : undefined}>{contenido}</button>
    );
  };

  const nCompletadas = cand.elegibles.length + cand.noElegibles.length;
  const listaOrdenada = cand.elegibles.slice().sort((a, b) => {
    // Las elegidas arriba, en el orden del reporte; el resto como viene.
    const ia = elegidasVivas.indexOf(a.clave), ib = elegidasVivas.indexOf(b.clave);
    if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    return 0;
  });

  const nombreMes = nombreMesEvidencias(mes).toLowerCase();
  return (
    <div className="adm-hoja">
      <div className="adm-barra">
        <select className="tb-select" aria-label="Mes" value={mes} onChange={ev => cambiarMes(ev.target.value)} disabled={generando}>
          {meses.map(m => <option key={m} value={m}>{nombreMesEvidencias(m)}</option>)}
        </select>
        <p>{!nCompletadas ? 'No hay visitas completadas en ' + nombreMes + '.'
          : !cand.elegibles.length ? 'Ninguna de las ' + nCompletadas + ' visitas completadas tiene acta y registro fotográfico.'
          : cand.elegibles.length + (cand.elegibles.length === 1 ? ' visita sirve' : ' visitas sirven') + ' para el reporte'}</p>
      </div>
      {histError && <p className="ev-aviso ev-aviso-error" role="alert">No se pudo leer qué meses ya tienen reporte. Sin eso no se puede generar.{' '}
        <button type="button" className="adm-enlace" onClick={cargarHistorial}>Reintentar</button></p>}
      {yaGenerado && !resultado && (
        <p className="ev-aviso">{titleCaseNombre(yaGenerado.por) || 'Alguien'} ya generó este reporte el {yaGenerado.fecha}. Si lo generas de nuevo, se reemplaza.{' '}
          {yaGenerado.linkCarpeta && <a href={yaGenerado.linkCarpeta} target="_blank" rel="noopener noreferrer">Abrir carpeta</a>}</p>
      )}
      {resultado && (
        <section className="adm-caja" role="status">
          <h2>La carpeta de {nombreMes} está lista</h2>
          <div className="adm-it">
            <div><b>{resultado.nombreCarpeta}</b><small>{resultado.visitas.length} {resultado.visitas.length === 1 ? 'visita' : 'visitas'}. Cualquiera con el enlace puede verla.</small></div>
            <div className="adm-it-acc">
              <button type="button" className="vc-btn" onClick={async () => {
                try { await navigator.clipboard.writeText(resultado.linkCarpeta); setCopiado(true); }
                catch (e) { await appAlert(resultado.linkCarpeta, { titulo: 'Copia este enlace' }); }
              }}>{copiado ? '✓ Enlace copiado' : 'Copiar enlace'}</button>
              <a className="vc-btn vc-btn-cta" href={resultado.linkCarpeta} target="_blank" rel="noopener noreferrer">Abrir carpeta</a>
            </div>
          </div>
        </section>
      )}
      {cand.elegibles.length > 0 && (
        <section className="adm-caja">
          <h2>Visitas del reporte <small>{elegidasVivas.length} elegidas, máximo {EVIDENCIAS_MAX}</small></h2>
          {listaOrdenada.map(e => fila(e, true))}
          {!esSugerencia && <button type="button" className="adm-enlace" onClick={() => setSel(null)} disabled={generando}>Volver a las sugeridas</button>}
        </section>
      )}
      {cand.elegibles.length > 0 && (
        <button type="button" className={'vc-btn' + (resultado ? '' : ' vc-btn-cta')} onClick={generar} disabled={generando || !histListo || !elegidasVivas.length} aria-busy={generando || undefined}>
          {generando ? 'Generando… puede tardar un minuto' : (yaGenerado ? 'Reemplazar' : 'Generar') + ' carpeta de ' + nombreMes}</button>
      )}
      {(cand.noElegibles.length > 0 || porMes.length > 0) && (
        <div className="ev-mas">
          {cand.noElegibles.length > 0 && <button type="button" className="adm-enlace" aria-expanded={noEligAbierto} onClick={() => setNoEligAbierto(a => !a)}>
            {noEligAbierto ? 'Ocultar' : 'Ver'} las que no pueden ir ({cand.noElegibles.length})</button>}
          {porMes.length > 0 && <button type="button" className="adm-enlace" aria-expanded={histAbierto} onClick={() => setHistAbierto(a => !a)}>
            {histAbierto ? 'Ocultar' : 'Ver'} reportes anteriores ({porMes.length})</button>}
        </div>
      )}
      {noEligAbierto && cand.noElegibles.length > 0 && <section className="adm-caja"><h2>Sin acta o sin registro fotográfico</h2>{cand.noElegibles.map(e => fila(e, false))}</section>}
      {histAbierto && porMes.length > 0 && (
        <section className="adm-caja"><h2>Reportes anteriores</h2>
          {porMes.map(g => (
            <div key={g.mes} className="adm-it">
              <div><b>{g.nombre}</b><small>{[g.fecha, titleCaseNombre(g.por), g.visitas.length + (g.visitas.length === 1 ? ' visita' : ' visitas')].filter(Boolean).join(' · ')}</small></div>
              <div className="adm-it-acc">{g.linkCarpeta && <a className="vc-btn" href={g.linkCarpeta} target="_blank" rel="noopener noreferrer">Abrir carpeta</a>}</div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
