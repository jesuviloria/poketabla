import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

async function sharedModule(name, dependencies = {}) {
  const source = await readFile(new URL('../src/app/shared/' + name + '.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
  });
  let code = outputText;
  for (const [specifier, url] of Object.entries(dependencies)) code = code.replace("'" + specifier + "'", JSON.stringify(url));
  return 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
}

const { filterStores, storeCities, storeCountries } = await import(await sharedModule('store-filters', {
  './normalize-text': await sharedModule('normalize-text'),
  './store-location': await sharedModule('store-location')
}));

const stores = [
  { name: 'Liga Pikachu', country: 'Colombia', city: 'Medellín', state: 'Antioquia', place: 'Centro Recreativo' },
  { name: 'Liga Mew', country: 'Colombia', city: 'Cali' },
  { name: 'Juego Local', country: 'México', city: 'Guadalajara' },
  { name: 'Tienda Espejo', country: 'México', city: 'Medellín' },
  { name: 'Liga Élite', country: ' méxico ', city: 'guadalajara ' },
  { name: 'Tienda antigua', city: 'Lima' },
  { name: 'Sin ubicación', country: '', city: '' }
];
const all = { country: '', city: '', search: '' };

test('Los países son únicos y se ordenan sin ofrecer ubicaciones vacías', () => {
  assert.deepEqual(storeCountries(stores), [
    { value: 'colombia', label: 'Colombia' }, { value: 'mexico', label: 'México' }
  ]);
  assert.deepEqual(storeCountries([]), []);
});

test('Las ciudades se deduplican y cambian al seleccionar otro país', () => {
  assert.deepEqual(storeCities(stores, 'colombia').map(({ label }) => label), ['Cali', 'Medellín']);
  assert.deepEqual(storeCities(stores, ' México ').map(({ label }) => label), ['Guadalajara', 'Medellín']);
  assert.deepEqual(storeCities(stores, '').map(({ label }) => label), ['Cali', 'Guadalajara', 'Lima', 'Medellín']);
  assert.deepEqual(storeCities(stores, 'Francia'), []);
});

test('La búsqueda ignora mayúsculas y acentos en nombre, ciudad y país', () => {
  assert.deepEqual(filterStores(stores, { ...all, search: 'pIkA' }), [stores[0]]);
  assert.deepEqual(filterStores(stores, { ...all, search: ' MEDELLIN ' }), [stores[0], stores[3]]);
  assert.deepEqual(filterStores(stores, { ...all, search: 'MÉX' }), stores.slice(2, 5));
  assert.deepEqual(filterStores(stores, { ...all, search: 'Centro Recreativo' }), [stores[0]]);
  assert.deepEqual(filterStores(stores, { ...all, search: 'Medellín, Antioquia' }), [stores[0]]);
});

test('Combina filtros sin reordenar las tiendas; una búsqueda vacía conserva las tiendas sin país', () => {
  assert.deepEqual(filterStores(stores, { country: 'colombia', city: 'medellin', search: 'liga' }), [stores[0]]);
  assert.deepEqual(filterStores(stores, { country: 'mexico', city: 'cali', search: '' }), []);
  assert.deepEqual(filterStores(stores, { ...all, search: '   ' }), stores);
  assert.deepEqual(filterStores([], all), []);
});
