// Fallos encontrados al recorrer lo publicado el 31/12/2026. Ejecutar: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const lee = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

test('Reglas de la agenda: al cerrar solo se quitan los avisos que el panel puso', () => {
  const s = lee('programacion.jsx');
  const panel = s.slice(s.indexOf('function PanelReglasAgenda('), s.indexOf('async function guardar()', s.indexOf('function PanelReglasAgenda(')));
  assert.match(panel, /removeEventListener\('mousedown', onClick\)/);
  // «onKey» no existe en el panel: nombrarlo tumbaba toda la aplicación al cancelar o guardar.
  assert.equal(/\bonKey\b/.test(panel) && !/(function|const) onKey\b/.test(panel), false);
});

test('Liberar una cita ya no promete cambiar la visita', () => {
  const s = lee('audiencias.jsx');
  assert.ok(!s.includes('la visita queda sin fecha de citación'));
  assert.ok(s.includes('La citación escrita en la visita no cambia.'));
});

test('Norma: todo pin del geocoder avisa que es aproximado', () => {
  const s = lee('consulta-norma.jsx');
  const pines = s.match(/colocarPin\((res|encontrado)\.lat, \1\.lon, true\);\n\s*setAviso\(AVISO_PIN_APROXIMADO\);/g) || [];
  assert.equal(pines.length, 2);
  assert.equal((s.match(/colocarPin\((res|encontrado)\./g) || []).length, 2);
});

test('Mover o liberar una cita vuelve a leer las visitas, también si la respuesta se perdió', () => {
  const s = lee('api.js');
  assert.match(s, /async function _moviendoCita\(cuerpo\) \{\n  try \{ return await gasPost\(cuerpo\); \}\n  finally \{ invalidarCache\('visitas'\); leerVisitas\(\{ forzar: true \}\)/);
  ['liberarCupoAudiencias', 'reprogramarCupoAudiencias', 'reservarCupoAudiencias'].forEach(f => {
    const i = s.indexOf('async function ' + f + '(');
    assert.ok(s.slice(i, s.indexOf('\nasync function ', i + 10)).includes('_moviendoCita('), f);
  });
});

test('La respuesta de «Editar personas» solo toca la cita que se editó', () => {
  const s = lee('audiencias.jsx');
  assert.ok(s.includes('onPersonas(r, c.idCupo)'));
  assert.ok(s.includes("h.t === 'cita' && h.cita.idCupo === idCupo ?"));
  assert.match(s, /<CitaHoja key=\{citaAbierta\.cita\.idCupo/);
});

test('Pedir orden: el pedido sin respuesta conserva su id aunque se cierre la hoja', () => {
  const s = lee('audiencias.jsx');
  assert.match(s, /\nconst _auPedidosOrden = \{\};\nfunction PedirCitaHoja/);
  assert.ok(!s.includes('pedidoRef.current.id'));
});

test('Reglas de la agenda no se cierra mientras guarda', () => {
  const s = lee('programacion.jsx'), i = s.indexOf('function PanelReglasAgenda('), p = s.slice(i, s.indexOf('\n}\n', i));
  assert.ok(p.includes('useRetenerCapa(busy)'));
  assert.equal((p.match(/onCerrar\(\)/g) || []).length, 1);
  assert.ok(!p.includes('onClick={onCerrar}'));
});
