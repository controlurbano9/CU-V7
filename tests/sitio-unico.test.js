// La dirección vieja (/cu-v5-dev/) lleva a la única que queda (/CU-V7/).
// Ejecutar: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

async function abrir(archivo, ruta, sw) {
  const html = fs.readFileSync(path.join(__dirname, '..', archivo), 'utf8');
  const js = /<script>\s*(\(function \(\) \{\s*if \(!\/\^\\\/cu-v5-dev[\s\S]*?\}\)\(\);)\s*<\/script>/.exec(html);
  assert.ok(js, archivo + ' no trae el salto');
  assert.ok(html.indexOf(js[1]) < html.search(/<script[^>]*src=/), 'va antes que cualquier otro script');
  const idas = [], u = new URL('https://x.github.io' + ruta);
  const location = { pathname: u.pathname, search: u.search, hash: u.hash, replace: d => idas.push(d) };
  const quitados = [];
  const navigator = sw ? { serviceWorker: { getRegistration: async () => ({ unregister: async () => { quitados.push(1); } }) } } : {};
  vm.runInNewContext(js[1], { location, navigator, window: { stop() {} }, setTimeout() {} });
  await new Promise(r => setImmediate(r));
  return { idas, quitados: quitados.length };
}

test('la dirección vieja lleva a CU-V7 con todo lo que traía y quita el service worker viejo', async () => {
  assert.deepEqual(await abrir('index.html', '/cu-v5-dev/?a=1#t=x', true), { idas: ['/CU-V7/?a=1#t=x'], quitados: 1 });
  assert.deepEqual((await abrir('index.html', '/cu-v5-dev', false)).idas, ['/CU-V7/']);
  assert.deepEqual((await abrir('informe/index.html', '/cu-v5-dev/informe/index.html?r=2', true)).idas, ['/CU-V7/informe/index.html?r=2']);
});

test('CU-V7 y el servidor local no saltan a ningún lado', async () => {
  for (const r of ['/CU-V7/', '/CU-V7/informe/index.html', '/', '/index.html', '/otra/cu-v5-dev/']) {
    assert.deepEqual(await abrir('index.html', r, true), { idas: [], quitados: 0 });
  }
});
