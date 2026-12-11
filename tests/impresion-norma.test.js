// tests/impresion-norma.test.js — hoja impresa de Consulta norma (utils.js).
// Ejecutar: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  codificarPolilinea, simplificarAnillo, zoomMapaEstatico, escalaMapaEstatico,
  urlMapaEstatico, filasNormaImpresion, condicionaNorma,
  fichaImpresionNorma, fichasMunicipalPrimero, direccionCatastroValida,
  condicionPropiedadNPN, fichaEsPublica, situacionMunicipalPredio,
  predioPublicoMunicipal, avisoMunicipalPredio,
} = require('../utils.js');

test('codificarPolilinea — ejemplo de la documentación de Google', () => {
  assert.equal(codificarPolilinea([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]),
    '_p~iF~ps|U_ulLnnqC_mqNvxq`@');
  assert.equal(codificarPolilinea([]), '');
});

test('simplificarAnillo — recorta vértices y deja el anillo cerrado', () => {
  const a = Array.from({ length: 500 }, (_, i) => [6.3 + i * 1e-5, -75.5 - i * 1e-5]);
  const s = simplificarAnillo(a, 100);
  assert.ok(s.length <= 101);
  assert.deepEqual(s[0], s[s.length - 1]);
  // Ya cerrado: no agrega otro vértice.
  const c = [[1, 1], [1, 2], [2, 2], [1, 1]];
  assert.equal(simplificarAnillo(c, 100).length, 4);
});

test('zoomMapaEstatico — predio chico va cerca, lote grande va lejos', () => {
  const chico = [[6.32760, -75.56500], [6.32780, -75.56480]];   // ~25 m
  const grande = [[6.320, -75.570], [6.336, -75.556]];          // ~1,7 km
  assert.equal(zoomMapaEstatico(chico, 640, 590), 20);
  assert.equal(zoomMapaEstatico(grande, 640, 590), 15);
  assert.equal(zoomMapaEstatico([], 640, 590), 18);
  assert.equal(zoomMapaEstatico([[6.33, -75.56]], 640, 590), 18);
});

test('escalaMapaEstatico — longitud redonda cerca de un quinto del ancho', () => {
  const e = escalaMapaEstatico(6.33, 20, 640);
  assert.ok([5, 10, 20, 25, 50].includes(e.metros));
  assert.ok(e.fraccion > 0.08 && e.fraccion <= 0.2, 'fracción ' + e.fraccion);
});

test('urlMapaEstatico — contorno doble, pin y largo dentro del límite', () => {
  const anillo = Array.from({ length: 900 }, (_, i) => {
    const t = (i / 900) * 2 * Math.PI;
    return [6.3277 + 0.0002 * Math.sin(t), -75.5649 + 0.0002 * Math.cos(t)];
  });
  const r = urlMapaEstatico({ lat: 6.327679, lon: -75.564901, anillos: [anillo], clave: 'K' });
  assert.match(r.url, /^https:\/\/maps\.googleapis\.com\/maps\/api\/staticmap\?/);
  assert.equal((r.url.match(/&path=/g) || []).length, 2);
  assert.match(r.url, /markers=color%3Ared/);
  assert.match(r.url, /maptype=hybrid/);
  assert.ok(r.url.length < 16384, 'largo ' + r.url.length);
  assert.ok(r.escala.metros > 0);
  // Sin contorno: solo el pin.
  const s = urlMapaEstatico({ lat: 6.33, lon: -75.56, anillos: [], clave: 'K' });
  assert.equal((s.url.match(/&path=/g) || []).length, 0);
  assert.equal(s.zoom, 18);
  assert.match(r.url, /style=feature%3Apoi/);
});

test('filasNormaImpresion — marca lo que condiciona el predio', () => {
  const f = filasNormaImpresion({
    clasificacion: 'Suelo urbano', tratamiento: 'P, Protección', intensidad: 'DENSIDAD MEDIA',
    sueloProt: 'SI', sueloProtCategoria: 'ZIM-4: Zona de Interes Municipal',
    amenaza: 'NO', enRetiro: 'NO', barrioSugerido: 'SANTA ANA',
  }, 'Comuna 3');
  const cond = f.filter(x => x.condiciona).map(x => x.corto);
  assert.deepEqual(cond, ['Tratamiento de protección', 'Suelo de protección (ZIM-4)']);
  assert.equal(f.find(x => x.etiqueta === 'Polígono uso del suelo').valor, '—');
  assert.equal(f.find(x => x.etiqueta === 'Comuna').valor, 'Comuna 3');
  assert.equal(f.length, 9);
});

test('filasNormaImpresion — DRMI y amenaza solo cuando caen', () => {
  const f = filasNormaImpresion({
    clasificacion: 'Suelo rural', amenaza: 'SI', amenazaTipo: 'Movimiento en masa', amenazaCategoria: 'Alta',
    enRetiro: 'SI', enDRMI: 'SI', drmiNombre: 'Cerro Quitasol - La Holanda', tratamiento: 'CN2',
  }, 'No aplica (rural)');
  const drmi = f.find(x => x.etiqueta === 'DRMI');
  assert.ok(drmi && drmi.condiciona && drmi.ancho);
  assert.equal(f.find(x => x.etiqueta === 'Amenaza natural').valor, 'Movimiento en masa (Alta)');
  assert.ok(!f.find(x => x.etiqueta === 'Tratamiento urbanístico').condiciona);
  assert.deepEqual(filasNormaImpresion(null), []);
});

test('condicionaNorma — un predio del Municipio condiciona aunque el POT no', () => {
  const f = filasNormaImpresion({ clasificacion: 'Suelo urbano', tratamiento: 'CN1',
    sueloProt: 'NO', amenaza: 'NO', enRetiro: 'NO' }, 'Comuna 2');
  assert.deepEqual(condicionaNorma(f, false), []);
  assert.deepEqual(condicionaNorma(f, true), ['Predio público']);
  const g = filasNormaImpresion({ sueloProt: 'SI', amenaza: 'NO', enRetiro: 'NO' }, 'Comuna 3');
  assert.deepEqual(condicionaNorma(g, true), ['Predio público', 'Suelo de protección']);
});

test('fichaImpresionNorma — en predio del Municipio se imprime su ficha, no la de un poseedor', () => {
  const poseedor = { catastral: 'A1', propietario: 'WALTER ALONSO GARCIA TORRES', municipal: false };
  const otro = { catastral: 'A2', propietario: 'OTRA PERSONA', municipal: false };
  const muni = { catastral: 'A3', propietario: 'MUNICIPIO DE BELLO', esRazonSocial: true, municipal: true };
  // Sin búsqueda: la del Municipio aunque no sea la primera.
  let r = fichaImpresionNorma([poseedor, otro, muni], []);
  assert.equal(r.ficha, muni);
  assert.equal(r.municipal, true);
  assert.equal(r.coincide, false);
  // La búsqueda calzó con un poseedor: igual sale el Municipio.
  r = fichaImpresionNorma([poseedor, muni], ['A1']);
  assert.equal(r.ficha, muni);
  assert.equal(r.coincide, false);
  // Predio privado: la que coincide o la primera, como antes.
  assert.equal(fichaImpresionNorma([poseedor, otro], ['A2']).ficha, otro);
  assert.equal(fichaImpresionNorma([poseedor, otro], ['A2']).coincide, true);
  assert.equal(fichaImpresionNorma([poseedor, otro], []).ficha, poseedor);
  assert.equal(fichaImpresionNorma([], []).ficha, null);
  // «S.N» no es una dirección.
  for (const sn of ['S.N', 'SN', 'S/N', 's.n.', 'SIN DIRECCION', '']) assert.equal(direccionCatastroValida(sn), '');
  assert.equal(direccionCatastroValida(' CL 50 # 32-10 '), 'CL 50 # 32-10');
  assert.equal(direccionCatastroValida('SAN NICOLAS'), 'SAN NICOLAS');
  // En pantalla, la del Municipio arriba.
  assert.deepEqual(fichasMunicipalPrimero([poseedor, muni, otro]), [muni, poseedor, otro]);
});

// Caso real (2026-12-11): la escuela I.E. La Unión es una mejora (dígito 22 = 5)
// del Municipio en el terreno (dígito 22 = 0) de una sociedad privada.
const TERR = '050880001000000050001';
const terrenoPriv = { catastral: TERR + '000000000', ficha: 3280652, direccion: 'VEREDA LOS ESPEJOS',
  propietario: 'INVERSIONES CERRO SOL Y CIA S.A.S', esRazonSocial: true, matricula: 169444, municipal: false };
const escuela = { catastral: TERR + '500001095', ficha: 3321047, direccion: 'I.E. LA UNION',
  propietario: 'MUNICIPIO DE BELLO', esRazonSocial: true, matricula: null, municipal: true };
const mejoraPart = { catastral: TERR + '500001096', ficha: 1064495, direccion: 'S.N. VEREDA LOS ESPEJOS',
  propietario: 'JUAN PEREZ', municipal: false };

test('condicionPropiedadNPN — dígito 22 del código catastral', () => {
  assert.equal(condicionPropiedadNPN(terrenoPriv.catastral), '0');
  assert.equal(condicionPropiedadNPN(escuela.catastral), '5');
  assert.equal(condicionPropiedadNPN('A3'), '');
  assert.equal(fichaEsPublica(escuela), false);
  assert.equal(fichaEsPublica({ catastral: TERR + '000000000', municipal: true }), true);
  assert.equal(fichaEsPublica({ catastral: TERR + '300000000', municipal: true }), true);
  // Sin código legible: como antes, cuenta como terreno.
  assert.equal(fichaEsPublica({ catastral: 'A3', municipal: true }), true);
});

test('situacionMunicipalPredio — mejora del Municipio en terreno privado no es predio público', () => {
  const sit = situacionMunicipalPredio([terrenoPriv, escuela, mejoraPart]);
  assert.equal(sit.tipo, 'mejora');
  assert.equal(sit.terreno, terrenoPriv);
  assert.equal(predioPublicoMunicipal(sit, ''), false);
  assert.equal(predioPublicoMunicipal(sit, mejoraPart.catastral), false);
  // La ficha elegida es la escuela: esa sí es del Municipio.
  assert.equal(predioPublicoMunicipal(sit, escuela.catastral), true);
  assert.equal(predioPublicoMunicipal(sit, [mejoraPart.catastral, escuela.catastral]), true);

  const info = avisoMunicipalPredio(sit, mejoraPart.catastral);
  assert.equal(info.nivel, 'info');
  assert.match(info.detalle, /I\.E\. LA UNION/);
  assert.match(info.detalle, /El terreno es de Inversiones Cerro Sol y Cia S\.A\.S\./);
  assert.match(info.detalle, /No es un predio público/);
  const fuerte = avisoMunicipalPredio(sit, escuela.catastral);
  assert.equal(fuerte.nivel, 'publico');
  assert.equal(fuerte.corto, 'Edificación del Municipio');

  // Sin ficha del terreno en catastro.
  const sinTerr = avisoMunicipalPredio(situacionMunicipalPredio([escuela, mejoraPart]), '');
  assert.match(sinTerr.detalle, /El dueño del terreno no aparece en catastro/);
});

test('situacionMunicipalPredio — terreno del Municipio, unidad en PH y nada', () => {
  const muniTerr = { catastral: TERR + '000000000', propietario: 'MUNICIPIO DE BELLO', municipal: true };
  let sit = situacionMunicipalPredio([muniTerr, mejoraPart]);
  assert.equal(sit.tipo, 'publico');
  assert.equal(predioPublicoMunicipal(sit, mejoraPart.catastral), true);
  assert.equal(avisoMunicipalPredio(sit).titulo, 'Predio público del Municipio de Bello');

  const ap101 = { catastral: TERR + '901010101', direccion: 'CL 22A N 60A-25 AP 101', municipal: true };
  const ap102 = { catastral: TERR + '901010102', direccion: 'CL 22A N 60A-25 AP 102', municipal: false };
  sit = situacionMunicipalPredio([ap101, ap102]);
  assert.equal(sit.tipo, 'unidad');
  assert.equal(predioPublicoMunicipal(sit, ap102.catastral), false);
  assert.equal(avisoMunicipalPredio(sit, ap102.catastral).nivel, 'info');
  assert.equal(avisoMunicipalPredio(sit, ap101.catastral).corto, 'Unidad del Municipio');

  sit = situacionMunicipalPredio([terrenoPriv, mejoraPart]);
  assert.equal(sit.tipo, '');
  assert.equal(avisoMunicipalPredio(sit), null);
  assert.equal(predioPublicoMunicipal(sit, terrenoPriv.catastral), false);
});

test('fichaImpresionNorma y orden — una mejora del Municipio no se vuelve titular del predio', () => {
  // Sin búsqueda: la ficha del terreno, no la escuela ni la primera mejora.
  let r = fichaImpresionNorma([mejoraPart, escuela, terrenoPriv], []);
  assert.equal(r.ficha, terrenoPriv);
  assert.equal(r.municipal, false);
  // Calzó con la escuela: se imprime la escuela.
  r = fichaImpresionNorma([mejoraPart, escuela, terrenoPriv], [escuela.catastral]);
  assert.equal(r.ficha, escuela);
  assert.equal(r.coincide, true);
  assert.equal(r.municipal, false);
  // La escuela no sube primero en pantalla.
  assert.deepEqual(fichasMunicipalPrimero([mejoraPart, escuela]), [mejoraPart, escuela]);
  assert.deepEqual(condicionaNorma([], 'Edificación del Municipio'), ['Edificación del Municipio']);
});
