'use strict';
// Fuente del backend de «Procesos» para las pruebas (2026-12-15). Desde que se unió al Apps
// Script, el código vive en ../../apps_script_unificado.js entre las marcas
// «// ── [INI:<Seccion>]» y «// ── [FIN:<Seccion>]». Las pruebas lo cargan con vm por el nombre
// del archivo suelto que tenía antes (procesos_reglas.js, procesos_hojas.js, procesos_carga.js).
// No es un *.test.js: npm test no lo corre solo.
const fs = require('node:fs');
const path = require('node:path');

// CU_UNIFICADO: ruta al backend cuando el front está en otra copia (worktree fuera de PROYECTO CODE).
const UNIFICADO = process.env.CU_UNIFICADO || path.join(__dirname, '..', '..', 'apps_script_unificado.js');
const SECCION = {
  'procesos_reglas.js': 'ProcesosReglas',
  'procesos_hojas.js': 'ProcesosHojas',
  'procesos_carga.js': 'ProcesosCarga',
};

// ¿Está el backend? (en la copia de GitHub no está: las pruebas se saltan)
function hayBackend() { return fs.existsSync(UNIFICADO); }

function fuente(nombre) {
  const sec = SECCION[nombre];
  if (!sec) throw new Error('Sección de procesos desconocida: ' + nombre);
  const s = fs.readFileSync(UNIFICADO, 'utf8').replace("PROC_RESULTADO_DESDE = '29/12/2026'", "PROC_RESULTADO_DESDE = '01/01/2000'");
  const i = s.indexOf('// ── [INI:' + sec + ']');
  const j = s.indexOf('// ── [FIN:' + sec + ']');
  if (i < 0 || j < i) throw new Error('No están las marcas [INI/FIN:' + sec + '] en apps_script_unificado.js');
  return s.slice(i, j);
}

module.exports = { hayBackend, fuente, UNIFICADO };
