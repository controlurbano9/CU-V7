// El lenguaje visual es uno solo en toda la app (DESIGN.md, 2026-12-29).
// Falla si alguien escribe a mano un tamaño, un peso o una letra fuera del sistema.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..');
const leer = f => fs.readFileSync(path.join(RAIZ, f), 'utf8').replace(/\r\n/g, '\n');
const css = leer('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
// Reglas sueltas {selector, cuerpo}. `.cnp-*` es la hoja impresa de la norma: tiene sus medidas en pt.
const reglas = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map(m => ({ sel: m[1].trim().replace(/\s+/g, ' '), cuerpo: m[2] }))
  .filter(r => !/cnp|cn-hoja-print|cn-imprimiendo|^@page/.test(r.sel));
const fallan = f => reglas.filter(f).map(r => r.sel + ' {' + r.cuerpo.trim().slice(0, 120) + '}');
const jsx = fs.readdirSync(RAIZ).filter(f => /\.jsx$/.test(f)).map(f => ({ f, t: leer(f) }));

test('la hoja de estilos se lee completa', () => assert.ok(reglas.length > 2000, String(reglas.length)));

test('las llaves cierran y toda variable usada existe', () => {
  assert.equal((css.match(/{/g) || []).length, (css.match(/}/g) || []).length);
  const todo = css + jsx.map(x => x.t).join('\n');
  const hay = new Set([...todo.matchAll(/(--[\w-]+)['"]?\s*:/g), ...todo.matchAll(/setProperty\(['"](--[\w-]+)/g)].map(m => m[1]));
  const faltan = [...new Set([...todo.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1]))].filter(v => !hay.has(v));
  assert.deepEqual(faltan, []);
});

test('ningún peso escrito a mano pasa de 600: el 700 solo entra por --p-clave', () => {
  assert.deepEqual(fallan(r => /font(-weight)?:[^;]*\b(?!(?:400|500|600)\b)([1-9]\d0|bold(er)?)\b/.test(r.cuerpo)), []);
});

test('lo que resalta (600 o --p-clave) va en la letra condensada, y nunca en lo que acompaña', () => {
  const fuerte = reglas.filter(r => /font(-weight)?:\s*(600|var\(--p-clave\))/.test(r.cuerpo) && !/^:root/.test(r.sel));
  assert.ok(fuerte.length > 60, String(fuerte.length));
  const libre = /btn|button|\bseg\b|chip|label|strong|\bth\b/;   // controles y negritas dentro de una frase
  assert.deepEqual(fuerte.filter(r => !libre.test(r.sel) && !/--letra-fuerte/.test(r.cuerpo)).map(r => r.sel), []);
  assert.deepEqual(fuerte.filter(r => /case-(place|person|status)|home-pantalla \.ind-rot/.test(r.sel)).map(r => r.sel), []);
});

test('ningún tamaño de letra en píxeles: salen de --fs-* o --t-*', () => {
  assert.deepEqual(fallan(r => /(^|[;\s])font(-size)?:[^;]*\b\d+(\.\d+)?px/.test(r.cuerpo)), []);
});

test('ningún tamaño suelto en rem fuera de las variables', () => {
  assert.deepEqual(fallan(r => !/^:root/.test(r.sel) && /(^|[;\s])font(-size)?:[^;]*?(\d*\.?\d+)rem/.test(r.cuerpo) && !/au-x/.test(r.sel)   /* la × */), []);
});

test('ninguna regla nombra una familia: Barlow para leer (--letra) y condensada para resaltar (--letra-fuerte)', () => {
  assert.deepEqual(fallan(r => !/^:root/.test(r.sel) && /font(-family)?:[^;]*(Barlow|Arial|Georgia|serif\b(?!\)))/.test(r.cuerpo)), []);
});

test('sin mayúsculas sostenidas ni letras separadas', () => {
  assert.deepEqual(fallan(r => /text-transform:\s*uppercase|letter-spacing:/.test(r.cuerpo)), []);
});

test('ningún botón ni filtro en forma de píldora', () => {
  assert.deepEqual(fallan(r => /btn|chip|bq-est|bq-op|\bbutton\b/.test(r.sel) && !/::|perfil|punto|dot/.test(r.sel) && /border-radius:\s*(var\(--r-full\)|9{2,}px)/.test(r.cuerpo)), []);
});

test('los .jsx no fijan tamaño, peso ni mayúsculas por su cuenta', () => {
  const malos = [];
  jsx.forEach(({ f, t }) => t.split('\n').forEach((l, i) => {
    if (/fontSize:\s*\d|fontSize:\s*'[\d.]+(px|rem|em)'|fontWeight:\s*'?(?!(?:400|500|600)\b)(\d+|bold)|textTransform:\s*'uppercase'|letterSpacing:/.test(l) && !/<text|<tspan/.test(l)) malos.push(f + ':' + (i + 1) + ' ' + l.trim().slice(0, 110));
  }));
  assert.deepEqual(malos, []);
});
