// ═══════════════════════════════════════════════════════════════
// build.js — Genera bundle.min.js con esbuild.
//
// - Concatena los .jsx de ARCHIVOS en orden de dependencia (el mismo que
//   tenía index.html antes del bundle).
// - Transpila JSX → React.createElement nativo.
// - Minifica (whitespace + identificadores + dead code).
// - Target ES2019 (cubre todos los navegadores modernos en uso).
//
// Resultado: bundle.min.js cargable como <script> normal, sin
// Babel-standalone en runtime → ahorra ~770 KB de descarga y ~400 ms
// de transpilación en cada arranque.
//
// Uso:
//   node build.js               → build producción minificado
//   node build.js --dev         → build sin minify, con sourcemap
//
// Tras editar JSX: re-correr este script + bumpar ?v= en index.html.
// ═══════════════════════════════════════════════════════════════
const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const DEV = process.argv.includes('--dev');

const ARCHIVOS = [
  // icons.jsx primero — expone window.Icon disponible para todos los demás
  'icons.jsx',
  'modal.jsx',
  // espera.jsx: esqueletos, barra de actividad, aviso y error de carga;
  // los consumen visita-card y todas las pantallas que esperan datos.
  'espera.jsx',
  'informe-modal.jsx',
  'visita-detail-modal.jsx',
  'login.jsx',
  // visita-card.jsx antes de home/mis-visitas/buscar (que la consumen)
  'visita-card.jsx',
  // gestion-visita.jsx: la gestión del admin que usan Buscar y el modal
  // «Ver datos» (consume PanelSeleccionInspector y asignarVisitaAdmin).
  'gestion-visita.jsx',
  // semana-visitas.jsx entre visita-card (consume BotonMapaVisita) y home
  // (que la consume).
  'semana-visitas.jsx',
  'resumen-acta.jsx',
  'home.jsx',
  // ficha-visita.jsx antes de mis-visitas.jsx (que la consume en el panel)
  'ficha-visita.jsx',
  'mis-visitas.jsx',
  'buscar.jsx',
  // agenda.jsx y agenda-semana.jsx salieron el 2026-12-09: la Agenda de
  // visitas (programacion.jsx) las reemplazó y trae el panel ⚙ Reglas.
  // audiencias.jsx antes de app.jsx (la pestaña de audiencias del router)
  'audiencias.jsx',
  // documentos-caso.jsx: «Citación», «Orden preventiva» y su lista (usa HojaAU y FichaCasoAU de audiencias)
  'documentos-caso.jsx',
  // programacion.jsx después de audiencias.jsx: la hoja usa AudienciasScreen y sus piezas
  'programacion.jsx',
  // mis-pestanas.jsx: «Mis pestañas» (usa HojaAU de audiencias) y useEquipoAudiencias
  'mis-pestanas.jsx',
  // lista-audiencias.jsx: la lista por días de Audiencias e Inicio (piezas de audiencias y programacion)
  'lista-audiencias.jsx',
  // tablero.jsx reusa el índice de barrios de buscar.jsx (_cargarIdxBarriosBQ)
  // y FichaVisita; no consume nada de nueva-visita.
  'tablero.jsx',
  // procesos.jsx: pantalla «Procesos»; su lógica pura va en procesos-logica.js (script aparte)
  'procesos.jsx',
  // escaner-orden.jsx antes de nueva-visita.jsx (que lo consume)
  'escaner-orden.jsx',
  'nueva-visita.jsx',
  'consulta-norma.jsx',
  // reporte-evidencias.jsx antes de admin.jsx (la pestaña Evidencias)
  'reporte-evidencias.jsx',
  'admin.jsx',
  'app.jsx',
];

// Concatenar fuentes en un buffer único.
// Cada bloque va separado con un comentario para que el sourcemap (en --dev)
// indique de qué archivo viene cada línea.
const partes = ARCHIVOS.map(function (f) {
  const ruta = path.join(__dirname, f);
  if (!fs.existsSync(ruta)) {
    console.error('✕ Falta archivo: ' + f);
    process.exit(1);
  }
  const cuerpo = fs.readFileSync(ruta, 'utf-8');
  return '\n// ═══ ' + f + ' ═══\n' + cuerpo;
});
const codigo = partes.join('\n');

esbuild.build({
  stdin: {
    contents: codigo,
    loader: 'jsx',
    resolveDir: __dirname,
    sourcefile: 'bundle.jsx',
  },
  outfile: path.join(__dirname, 'bundle.min.js'),
  bundle: false,
  minify: !DEV,
  sourcemap: DEV ? 'linked' : false,
  jsx: 'transform',
  jsxFactory: 'React.createElement',
  jsxFragment: 'React.Fragment',
  target: ['es2019'],
  legalComments: 'none',
  charset: 'utf8',
}).then(function () {
  const bytes = fs.statSync(path.join(__dirname, 'bundle.min.js')).size;
  const kb = (bytes / 1024).toFixed(1);
  console.log('✓ bundle.min.js generado (' + kb + ' KB' + (DEV ? ', dev mode' : ', minificado') + ')');
}).catch(function (err) {
  console.error('✕ Error de build:', err.message || err);
  process.exit(1);
});
