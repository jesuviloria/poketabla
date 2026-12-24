import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/app/shared/store-link.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { copyStoreLink } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

test('El enlace compartido usa el ID de la tienda sin incluir códigos ni parámetros', async () => {
  const links = [];
  const clipboard = { writeText: async (text) => links.push(text) };
  assert.equal(await copyStoreLink('tienda/1#', 'https://qa.poketabla.com', clipboard), true);
  assert.deepEqual(links, ['https://qa.poketabla.com/stores/tienda%2F1%23']);
});

test('El enlace no se copia si falta el ID o no se puede usar el portapapeles', async () => {
  const clipboard = { writeText: async () => { throw new Error('Permiso denegado'); } };
  const origin = 'https://poketabla.com';
  assert.equal(await copyStoreLink('', origin, { writeText: () => assert.fail('No se debe copiar') }), false);
  assert.equal(await copyStoreLink('tienda', origin, null), false);
  assert.equal(await copyStoreLink('tienda', origin, clipboard), false);
});
