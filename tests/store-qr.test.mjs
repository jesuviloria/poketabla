import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/app/shared/store-qr-png.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
});
const code = outputText.replace("'qrcode'", JSON.stringify(import.meta.resolve('qrcode')));
const { storeQrPng } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

test('Genera un PNG de 512 × 512 para el enlace de una tienda', async () => {
  const data = await storeQrPng('https://poketabla.com/stores/tienda');
  assert.match(data, /^data:image\/png;base64,/);
  const png = Buffer.from(data.split(',')[1], 'base64');
  assert.equal(png.readUInt32BE(16), 512);
  assert.equal(png.readUInt32BE(20), 512);
});

test('El generador rechaza un enlace vacío', async () => {
  await assert.rejects(storeQrPng(''));
});
