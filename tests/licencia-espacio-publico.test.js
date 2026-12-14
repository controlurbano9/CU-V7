// Licencia de intervención y ocupación del espacio público (2026-12-14,
// decisión del usuario): chip «Intervención del espacio público» en
// «Modalidad que exige» y trámite de la licencia aportada. No es modalidad de
// la de construcción: se cita aparte (Decreto 1077 de 2015, art. 2.2.6.1.1.12).
const test = require('node:test');
const assert = require('node:assert');
const U = require('../utils.js');

const EP = 'Intervención del espacio público';
const A4 = 'A4: Sin licencia o caducada';
const A3 = 'A3: Bien de uso público o espacio público';

test('catálogo: el chip va en lo exigible y la licencia en los trámites', () => {
  assert.equal(U.MODALIDAD_ESPACIO_PUBLICO, EP);
  assert.ok(U.MODALIDADES_EXIGIBLES.includes(EP));
  assert.ok(!U.LICENCIA_MODALIDADES.includes(EP));
  assert.ok(U.LICENCIA_TRAMITES.includes('Licencia de intervención y ocupación del espacio público'));
});

test('requiere licencia: el chip se guarda y se vuelve a leer', () => {
  const g = U.formatearRequiereLicencia({ respuesta: 'SI', modalidades: ['Cerramiento', EP] });
  assert.deepEqual(g, { requiere: 'SI', detalle: 'Cerramiento, ' + EP });
  assert.deepEqual(U.parsearRequiereLicencia(g.requiere, g.detalle).modalidades, ['Cerramiento', EP]);
});

test('trámite aportado se lee del texto de la columna AL', () => {
  const l = U.parsearTipoModalidad('Licencia de intervención y ocupación del espacio público');
  assert.deepEqual(l.tramites, ['Licencia de intervención y ocupación del espacio público']);
  assert.deepEqual(l.otros, []);
});

test('conclusión: solo espacio público cita el art. 2.2.6.1.1.12, no la de construcción', () => {
  const t = U.conclusionDeterminativa({ infraccion: A4, requiere: 'SI', modalidades: [EP], licenciaAportada: 'NO' });
  assert.match(t, /^Las obras corresponden a una intervención del espacio público, que requiere licencia de intervención y ocupación del espacio público \(Decreto 1077 de 2015, art\. 2\.2\.6\.1\.1\.12\), y no se aportó licencia\./);
  assert.doesNotMatch(t, /licencia de construcción/);
  assert.match(t, /comportamiento de intervenir sin licencia/);
  assert.match(t, /Para continuarlas se requiere licencia de intervención y ocupación del espacio público\.$/);
});

test('vía de regularización terminada: el reconocimiento es solo de la edificación', () => {
  const t = U.conclusionDeterminativa({ infraccion: A4, requiere: 'SI', modalidades: ['Cerramiento', EP],
    licenciaAportada: 'NO', estadoObra: 'Terminada' });
  assert.match(t, /Para legalizarlas se requiere licencia de construcción en esa modalidad o, si procede, el reconocimiento de la edificación, y licencia de intervención y ocupación del espacio público\.$/);
  const s = U.conclusionDeterminativa({ infraccion: A4, requiere: 'SI', modalidades: [EP], licenciaAportada: 'NO', estadoObra: 'Terminada' });
  assert.match(s, /Para legalizarlas se requiere licencia de intervención y ocupación del espacio público\.$/);
});

test('conclusión: construcción y espacio público van juntas', () => {
  const t = U.conclusionDeterminativa({ infraccion: A4, requiere: 'SI', modalidades: ['Cerramiento', EP], licenciaAportada: 'NO' });
  assert.match(t, /que requieren licencia de construcción en esa modalidad \(Decreto 1077 de 2015, art\. 2\.2\.6\.1\.1\.7\) y licencia de intervención y ocupación del espacio público \(Decreto 1077 de 2015, art\. 2\.2\.6\.1\.1\.12\)/);
});

test('conclusión sin espacio público no cambia', () => {
  const t = U.conclusionDeterminativa({ infraccion: A4, requiere: 'SI', modalidades: ['Ampliación'], licenciaAportada: 'NO' });
  assert.match(t, /^Las obras corresponden a una ampliación de la edificación existente, que requiere licencia de construcción en esa modalidad \(Decreto 1077 de 2015, art\. 2\.2\.6\.1\.1\.7\), y no se aportó licencia\./);
});

test('conclusión A3 sin licencia aportada nombra la licencia que corresponde', () => {
  const t = U.conclusionDeterminativa({ infraccion: A3, requiere: 'SI', modalidades: [EP], licenciaAportada: 'NO' });
  assert.match(t, /modalidad que exige licencia de intervención y ocupación del espacio público \(Decreto 1077 de 2015, art\. 2\.2\.6\.1\.1\.12\), pero no pueden licenciarse/);
});

test('pista de «Revisar»: interviene el espacio público, no la edificación', () => {
  assert.equal(U.pistaIntervencion({ infraccion: A4, modalidades: [EP], estadoObra: 'Terminada' }),
    'una intervención del espacio público; verbo «intervenir»; la obra está terminada: «se intervino el espacio público».');
});
