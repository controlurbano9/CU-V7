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

// Las inspecciones al lugar también dicen de quiénes son (2026-12-29).
const insp = (o) => fila({ DILIGENCIA: 'Inspección al lugar', 'ESTADO VISITA': 'ASIGNADO', 'FECHA ASIGNACION VISITA': '08/04/2027', HORA_PROGRAMADA: '9:00', EXPEDIENTE: '2327', ID_VISITA: 'V-9', ...o });
const VISTA = { id: 'P1', tipo: 'Proceso', carpeta: '2327', rad: '20261041205', dir: 'CL 1 # 2-3', infractor: 'CARLOS GIL', quejoso: 'PEDRO RUIZ', rec: [] };
test('una inspección trae el accionado de la visita o, si falta, del expediente', () => {
  const { procIndiceCitas } = require('../procesos-logica.js');
  const leer = (f, vistas, u = ADMIN) => {
    const accionante = U.accionantesAudiencias([f], vistas && procIndiceCitas(vistas), u);
    const r = U.tablaHojaAudiencias([f], [], { accionante, inspecciones: true })[0];
    return [r.accionado, r.accionante, r.citado];
  };
  assert.deepEqual(leer(insp({ CITADO: 'ROSA DIAZ' }), [VISTA]), ['Rosa Diaz', 'Maria Lopez', '']);
  assert.deepEqual(leer(insp(), [VISTA]), ['Carlos Gil', 'Maria Lopez', '']);
  assert.deepEqual(leer(insp({ 'DENUNCIANTE/REMITENTE': '' }), [VISTA]), ['Carlos Gil', 'Pedro Ruiz', '']);
  assert.deepEqual(leer(insp({ RADICADO: 'OFICIO-2026-09-274' }), [VISTA]), ['Carlos Gil', 'De oficio', '']);
  assert.deepEqual(leer(insp(), null), ['', 'Maria Lopez', ''], 'sin acceso a Procesos');
  assert.deepEqual(leer(insp({ 'DENUNCIANTE/REMITENTE': 'MARIA LOPEZ 3001112233' }), null, INSP), ['', '', ''], 'el teléfono no se muestra a otro');
});
test('con dos expedientes posibles la inspección no adivina el accionado, y se busca por él', () => {
  const { procIndiceCitas } = require('../procesos-logica.js');
  const f = insp({ EXPEDIENTE: '' });
  const dos = [VISTA, { ...VISTA, id: 'P2', carpeta: '2328', infractor: 'OTRO', dir: 'CL 1 # 2-3' }];
  assert.equal(U.accionantesAudiencias([f], procIndiceCitas(dos), ADMIN).personas({ tipo: 'inspeccion', fila: f }).accionado, '');
  const accionante = U.accionantesAudiencias([insp()], procIndiceCitas([VISTA]), ADMIN);
  assert.equal(U.tablaHojaAudiencias([insp()], [], { accionante, inspecciones: true, q: 'carlos gil' }).length, 1);
});
