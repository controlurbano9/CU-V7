const test = require('node:test');
const assert = require('node:assert');
const { direccionYBarrio } = require('../utils.js');

test('el barrio escrito al final de la dirección no se dice dos veces', () => {
  assert.deepStrictEqual(direccionYBarrio('CL 49A # 43-71 - Niquía', 'Niquía'), { dir: 'CL 49A # 43-71', barrio: 'Niquía' });
  assert.deepStrictEqual(direccionYBarrio('CL 49A # 43-71 - NIQUIA', 'Niquía'), { dir: 'CL 49A # 43-71', barrio: 'Niquía' });
  assert.deepStrictEqual(direccionYBarrio('CR 50 # 32-10, El Mirador', 'El Mirador'), { dir: 'CR 50 # 32-10', barrio: 'El Mirador' });
});

test('la placa nunca se parte y un barrio distinto se conserva', () => {
  assert.deepStrictEqual(direccionYBarrio('CL 49A # 43-71', '71'), { dir: 'CL 49A # 43-71', barrio: '71' });
  assert.deepStrictEqual(direccionYBarrio('CL 49A # 43-71 - Niquía', 'París'), { dir: 'CL 49A # 43-71 - Niquía', barrio: 'París' });
  assert.deepStrictEqual(direccionYBarrio('CL 49A # 43-71', ''), { dir: 'CL 49A # 43-71', barrio: '' });
  assert.deepStrictEqual(direccionYBarrio('', 'París'), { dir: '', barrio: 'París' });
});

test('una placa con espacio antes del guion no se corta', () => {
  assert.deepStrictEqual(direccionYBarrio('CL 49A # 43 -71', '71'), { dir: 'CL 49A # 43 -71', barrio: '71' });
});

test('si el barrio va en medio, se dicen los dos', () => {
  assert.deepStrictEqual(direccionYBarrio('Vereda Potrerito finca 3', 'Potrerito'), { dir: 'Vereda Potrerito finca 3', barrio: 'Potrerito' });
  assert.deepStrictEqual(direccionYBarrio('Edificio Paris torre 3', 'París'), { dir: 'Edificio Paris torre 3', barrio: 'París' });
});
