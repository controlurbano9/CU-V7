'use strict';
// Citación y orden preventiva en Word (2026-12-28): lo que decide la pantalla.
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../utils.js');
const L = require('../procesos-logica.js');
const INF = U.ROL_INFRACTOR, QUE = U.ROL_QUEJOSO;
const persona = (o = {}) => ({ id: '', rol: INF, nombre: '', documento: '', direccion: '', telefono: '', correo: '', ...o });
const CASO = { direccion: 'CL 99 # 88-77', barrio: 'El Ejemplo', audiencia: { texto: '03/05/2027 · 9:00 a. m.' },
  personas: [persona({ id: 'p1', nombre: 'Rosa Inventada', documento: '99999999' }), persona({ id: 'p2', rol: QUE, nombre: 'Luis Ejemplo' })] };

test('la hoja abre con las personas guardadas; sin ellas, el infractor lleva la dirección de la obra', () => {
  assert.equal(U.personaDocInicial(CASO, INF).id, 'p1');
  assert.equal(U.personaDocInicial(CASO, INF).direccion, 'CL 99 # 88-77, El Ejemplo');
  assert.equal(U.personaDocInicial(CASO, INF, true).direccion, '', 'la preventiva no muestra ese campo: no lo inventa');
  assert.equal(U.personaDocInicial({ personas: [] }, QUE).direccion, '');
});

test('faltaCitacion: sin cita no se cita; el quejoso va con nombre y el infractor puede ir sin él', () => {
  assert.match(U.faltaCitacion({ personas: [] }, [persona()]), /pide la cita/);
  assert.match(U.faltaCitacion(CASO, []), /a quién/);
  assert.equal(U.faltaCitacion(CASO, [persona()]), '');
  assert.match(U.faltaCitacion(CASO, [persona(), persona({ rol: QUE })]), /nombre del quejoso/);
  assert.equal(U.faltaCitacion(CASO, [persona({ rol: QUE, nombre: ' Luis ' })]), '');
});

test('al servidor va lo escrito y lo que se tenía a la vista; sin nombre no se guarda a nadie', () => {
  const p = U.personaParaServidor({ ...CASO.personas[0], telefono: ' 300 ' }, CASO);
  assert.deepEqual([p.id, p.telefono, p.visto.nombre, p.visto.telefono], ['p1', '300', 'Rosa Inventada', '']);
  const sin = U.personaParaServidor({ ...CASO.personas[0], nombre: ' ' }, CASO);
  assert.deepEqual([sin.id, sin.visto, sin.documento, sin.telefono], ['', undefined, '', ''], 'sin nombre no salen los datos de otra persona');
  assert.equal(U.personaParaServidor({ ...CASO.personas[0], nombre: '', direccion: 'CR 1 # 2-3' }, CASO).direccion, 'CL 99 # 88-77, El Ejemplo');
  assert.equal(U.personaParaServidor(persona({ rol: QUE, nombre: '', telefono: '300' }), CASO).telefono, '300');
  assert.equal(U.personaParaServidor(persona({ nombre: 'Ana', nueva: true }), CASO).nueva, true);
});

test('«Sí, es la misma»: manda lo guardado y lo escrito llena lo que faltaba', () => {
  const u = U.unirPersonaDoc(persona({ nombre: 'Rosa', documento: '1', telefono: '300', nueva: true }), CASO.personas[0]);
  assert.deepEqual([u.id, u.nombre, u.documento, u.telefono, u.nueva], ['p1', 'Rosa Inventada', '99999999', '300', false]);
});

test('«No, es otra»: queda lo escrito y se va lo que era de la persona anterior', () => {
  const g = { ...CASO.personas[0], telefono: '300' };
  const obra = 'CL 99 # 88-77, El Ejemplo', y = { ...g, direccion: obra };
  assert.equal(U.separarPersonaDoc(y, y, CASO).direccion, obra, 'la de la obra sirve para cualquiera');
  const x = U.separarPersonaDoc({ ...g, nombre: 'Ana Otra', documento: '222' }, g, CASO);
  assert.deepEqual([x.id, x.nueva, x.nombre, x.documento, x.telefono], ['', true, 'Ana Otra', '222', '']);
});

test('al volver a leer se conserva lo escrito, salvo lo que otra persona cambió', () => {
  const per = { [INF]: { ...CASO.personas[0], telefono: '300', documento: '111' } };
  const ahora = { ...CASO, personas: [{ ...CASO.personas[0], documento: '222' }] };
  const r = U.refrescarPersonasDoc(per, CASO, ahora)[INF];
  assert.deepEqual([r.id, r.telefono, r.documento], ['p1', '300', '222']);
  assert.equal(U.refrescarPersonasDoc(per, CASO, { personas: [] })[INF].id, '', 'ya no está: se guardaría de nuevo');
});

test('la orden preventiva nunca se exige escaneada; la de campo sí', () => {
  const v = { orden: '2026-09-015', linkOrden: '', nVisita: 1, radicado: '20260000001' };
  assert.equal(U.faltaOrdenEscaneada(v), true);
  assert.equal(U.faltaOrdenEscaneada({ ...v, preventiva: '2026-9-15' }), false);
  assert.equal(U.faltaOrdenEscaneada({ ...v, preventiva: '2026-09-016' }), true);
  const f = { 'ESTADO VISITA': 'INICIADO', 'N° ORDEN DE POLICIA': '2026-09-015', LINK_XLSX_ACTA: 'x', LINK_REGISTRO_FOTOS: 'x' };
  assert.ok(U.entregablesFaltantes(f).includes('Orden escaneada'));
  assert.ok(!U.entregablesFaltantes({ ...f, ORDEN_PREVENTIVA: '2026-09-015' }).includes('Orden escaneada'));
});

test('ordenPreventivaDe: «SIN VERIFICAR» no es un número; preventivaDelCaso separa por dirección', () => {
  assert.equal(U.ordenPreventivaDe({ ORDEN_PREVENTIVA: 'SIN VERIFICAR' }), '');
  const filas = [{ RADICADO: '20260000001', 'DIRECCION INFRACCION': 'CL 10 # 20-30', ORDEN_PREVENTIVA: '2026-09-015' }];
  const de = (radicado, direccion) => U.preventivaDelCaso(filas, { radicado, direccion });
  assert.equal(de('20260000001', 'CL 10 # 20-30'), '2026-09-015');
  assert.equal(de('20260000001', 'CR 50 # 60-70'), '');
  assert.equal(de('20260000002', 'CL 10 # 20-30'), '');
  assert.equal(de('', ''), '');
});

test('Procesos: por una preventiva se ofrece levantar la suspensión, no los sellos', () => {
  const de = rec => [].concat(...L.procOtrosQueAplican({ rec, decision: [] }).map(x => x[1])).filter(x => /^Levantamiento/.test(x));
  assert.deepEqual(de([{ tipo: 'Suspensión preventiva', detalle: 'CL 1' }]), ['Levantamiento de la suspensión']);
  assert.deepEqual(de([{ tipo: 'Suspensión de obra', detalle: '' }]), ['Levantamiento de la suspensión', 'Levantamiento de sellos']);
  assert.deepEqual(de([{ tipo: 'Audiencia', detalle: '' }]), []);
});

test('tras generar un documento la ficha vuelve a leer la audiencia (trae ya el N° de orden)', () => {
  const t = require('node:fs').readFileSync(require.resolve('../ficha-visita.jsx'), 'utf8');
  const f = t.slice(t.indexOf('function useAudienciaCasoFV'), t.indexOf('function FichaVisita('));
  assert.match(f, /addEventListener\('cu-documentos-caso'/);
});
