const test = require('node:test');
const assert = require('node:assert/strict');
const { visitAction, canViewContact, ownHearings, hearingCacheKey } = require('../utils.js');
const user = { usuario:'ANA', rol:'INSPECTOR', permisos:[] };
const row = { RADICADO:'20261094702', _idx:1, 'VISITADOR(ES)':'ANA', 'ESTADO VISITA':'INICIADO' };
test('apertura por estado, fecha, permisos y cambio de dueño', () => {
  const action = (state, fields={}, person=user, rows=[]) =>
    visitAction({...row, 'ESTADO VISITA':state,...fields},person,rows,'17/12/2026').accion;
  const other = {'VISITADOR(ES)':'LUIS'};
  const future = {'FECHA ASIGNACION VISITA':'18/12/2026'};
  const extra = {...user,permisos:['editarAjenas','completar']};
  assert.equal(action('PENDIENTE',{'VISITADOR(ES)':''}),'iniciar');
  assert.equal(action('PENDIENTE',future),'ver');
  assert.equal(action('ASIGNADO',other),'iniciar');
  assert.equal(action('ASIGNADO',future,extra),'ver');
  assert.equal(action('INICIADO'),'continuar');
  assert.equal(action('INICIADO',other),'ver');
  assert.equal(action('INICIADO',other,extra),'continuar');
  for (const rol of ['SUPERVISOR','RADICADOR']) assert.equal(action('ASIGNADO',{},{...extra,rol}),'ver');
  assert.equal(action('COMPLETADO'),'ver');
  assert.equal(action('COMPLETADO',{},extra),'reabrir');
  assert.equal(action('COMPLETADO',{},extra,[{...row,_idx:2}]),'verAbierta');
  assert.equal(action('CERRADO'),'ver');
});
test('contactos solo para participantes o verTodo', () => {
  assert.ok(canViewContact(row,user));
  assert.ok(!canViewContact(row,{...user,usuario:'LUIS'}));
  assert.ok(canViewContact(row,{...user,usuario:'LUIS',permisos:['verTodo']}));
});
test('citaciones propias sin visita y en cola separadas por persona', () => {
  const other = {...user,usuario:'LUIS'};
  const slots = [user,other].map(u => ({reservadoPor:u.usuario,estado:'RESERVADO',sinVisita:true,idCupo:u.usuario}));
  const queue = [user,other].map(u => ({owner:u.usuario,cupo:{idCupo:u.usuario+'2'},estado:'cola'}));
  assert.notEqual(hearingCacheKey(user),hearingCacheKey(other));
  assert.deepEqual(ownHearings(slots,queue,user).map(c=>c.idCupo),['ANA','ANA2']);
});
test('proceso por visita o radicado, nunca por expediente solo', () => {
  const { procRelacion } = require('../procesos-logica.js');
  const de = procRelacion(['1','2'].map(id=>({id,idVisita:id,rad:row.RADICADO,carpeta:'A',tipo:'Proceso'})));
  assert.equal(de({expediente:'A'}).seguro,false);
  assert.equal(de({idVisita:'1'}).views.length,1);
  assert.equal(de({radicado:row.RADICADO}).views.length,2);
});
