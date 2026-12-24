import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/app/shared/store-location.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
});
const { withCityOption } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

test('Editing a store makes its saved city selectable while loading or after a location error', () => {
  assert.deepEqual(withCityOption([], 'Medellín'), [{ name: 'Medellín' }]);
});

test('Fetched city options keep the exact saved city value without duplicating a match', () => {
  const cities = [{ name: 'Medellín' }, { name: 'Bello' }];
  assert.deepEqual(withCityOption(cities, 'Medellín'), cities);
  assert.deepEqual(withCityOption(cities, 'Medellin'), [...cities, { name: 'Medellin' }]);
});

test('No city is added after resetting the location', () => {
  const cities = [{ name: 'Medellín' }];
  assert.deepEqual(withCityOption(cities, ''), cities);
  assert.deepEqual(withCityOption([], '   '), []);
});
