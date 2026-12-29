'use strict';
// Toda audiencia abre su ficha en Audiencias, también la que solo está en su expediente (2026-12-23).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { procHearingRows, procCitaDeRenglon, procViews, procPlan, _fijarResultadoDesde } = require('../procesos-logica.js');
_fijarResultadoDesde('01/01/2000');

const book = {
  procesos: [{ ID: 'P1', TIPO: 'Proceso', CARPETA: '2351', RADICADO: '20261234567', DIRECCION_OBRA: 'CL 31 # 52-36', SUSTANCIADOR: 'Juanse Pinzón' }],
  actuaciones: { P1: [{ ID: 'A1', TIPO: 'Audiencia', FECHA: '10/12/2026', HORA: '9:00AM', RESULTADO: '', ENLACE: 'x' }] },
  personas: { P1: [{ ROL: 'Presunto infractor', NOMBRE: 'LUIS DE LA CRUZ' }] }
};
const views = procViews(book, new Date(2026, 11, 23));
const [row] = procHearingRows(views, '23/12/2026', [], { owners: [] });

test('la cita lleva fijos su expediente y su actuación, y no tiene cupo que liberar', () => {
  const c = procCitaDeRenglon(row);
  assert.equal(c.idProceso, 'P1');
  assert.equal(c.idAct, 'A1');
  assert.equal(c.manual, true);
  assert.deepEqual([c.fecha, c.hora, c.radicado, c.expediente, c.direccion, c.enlace],
    ['10/12/2026', '09:00', '20261234567', '2351', 'CL 31 # 52-36', 'x']);
});

test('dos audiencias del mismo caso no comparten identificador', () => {
  assert.notEqual(procCitaDeRenglon(row).idCupo, procCitaDeRenglon({ ...row, idAct: 'A2' }).idCupo);
});

test('el resultado que faltaba se guarda en esa actuación', () => {
  const c = procCitaDeRenglon(row);
  const rec = views[0].rec.find(r => r.id === c.idAct);
  assert.equal(rec.pend, true);
  const p = procPlan(views[0], { ['a_' + rec.id + '_res']: 'No compareció el citado' }, new Date(2026, 11, 23));
  assert.equal(p.faltas.length, 0);
  assert.equal(p.hay, true);
});

test('ni la Lista ni Inicio saltan a Procesos al tocar una audiencia', () => {
  ['programacion.jsx', 'home.jsx'].forEach(f => {
    const t = fs.readFileSync(require.resolve('../' + f), 'utf8');
    assert.doesNotMatch(t, /onNavegar\('procesos', (r|cita)\.proceso\)/, f);
    assert.match(t, /procCitaDeRenglon/, f);
  });
});
