// El accionante de cada audiencia (2026-12-22): de la visita o, si falta, del expediente.
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../utils.js');
const ADMIN = { usuario: 'Ana', rol: 'ADMIN' }, INSP = { usuario: 'Luis', rol: 'INSPECTOR' };
const fila = (o) => ({ _idx: 5, RADICADO: '20261041205', 'DENUNCIANTE/REMITENTE': 'MARIA LOPEZ', 'VISITADOR(ES)': 'ANA', ...o });

test('sale de la visita y, sin ella, del expediente', () => {
  assert.equal(U.accionanteAudiencia(fila(), null, ADMIN), 'Maria Lopez');
  assert.equal(U.accionanteAudiencia(null, { quejoso: 'PEDRO RUIZ · ANA GIL' }, ADMIN), 'Pedro Ruiz · Ana Gil');
  assert.equal(U.accionanteAudiencia(null, { quejoso: '—' }, ADMIN), '');
});
test('de oficio no hay accionante', () => {
  assert.equal(U.accionanteAudiencia(fila({ RADICADO: 'OFICIO-2026-09-301' }), null, ADMIN), 'De oficio');
  assert.equal(U.accionanteAudiencia(null, { deOficio: true, quejoso: '—' }, ADMIN), 'De oficio');
});
test('con teléfono en la celda no lo ve quien no lleva la visita', () => {
  const f = fila({ 'DENUNCIANTE/REMITENTE': 'MARIA LOPEZ 3001112233' });
  assert.equal(U.accionanteAudiencia(f, null, INSP), '');
  assert.match(U.accionanteAudiencia(f, null, ADMIN), /Maria Lopez/);
});
test('la lista lo trae, el buscador lo encuentra y la tarjeta lo muestra', () => {
  const cupos = [{ idCupo: 'C1', estado: 'RESERVADO', fecha: '20/01/2027', hora: '9:00', sustanciador: 'JUANSE', radicado: '20261041205', citado: 'CARLOS GIL', direccion: 'CL 1 # 2-3' }];
  const accionante = U.accionantesAudiencias([fila()], null, ADMIN);
  const rows = U.tablaHojaAudiencias([fila()], cupos, { accionante, q: 'maria lopez' });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].accionante, 'Maria Lopez');
  assert.equal(U.caseCardLines(rows[0], { hearing: true }).complainant, 'Maria Lopez');
  assert.equal(U.tablaHojaAudiencias([fila()], cupos, { accionante, q: 'nadie' }).length, 0);
});
