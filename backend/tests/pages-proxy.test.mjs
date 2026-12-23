import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onRequest } from '../../functions/api/[[path]].js';

const app = 'https://poketabla.pages.dev';
const env = { API_ORIGIN: 'https://poketabla-api.onrender.com' };

test('Pages reenvía la petición multipart y devuelve las cookies y cabeceras del backend', async (t) => {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array([1, 2, 3])]), 'puntos.xlsx');
  const request = new Request(app + '/api/admin/import?mode=replace', {
    method: 'POST', body: form,
    headers: { Cookie: 'session=test', Origin: app, Referer: app + '/admin', Host: 'poketabla.pages.dev' }
  });
  const upstream = new Response('{"ok":true}', { headers: {
    'Content-Type': 'application/json', 'Cache-Control': 'no-store'
  } });
  const cookies = ['session=test; HttpOnly; Secure; Path=/', 'other=; Max-Age=0; Path=/'];
  for (const value of cookies) upstream.headers.append('Set-Cookie', value);
  let outbound;
  t.mock.method(globalThis, 'fetch', async (request) => { outbound = request; return upstream; });

  const response = await onRequest({ request, env });
  assert.equal(outbound.url, env.API_ORIGIN + '/api/admin/import?mode=replace');
  assert.equal(outbound.method, 'POST');
  for (const name of ['Cookie', 'Origin', 'Referer', 'Content-Type']) {
    assert.equal(outbound.headers.get(name), request.headers.get(name));
  }
  assert.equal(outbound.headers.has('Host'), false);
  const file = (await outbound.formData()).get('file');
  assert.equal(file.name, 'puntos.xlsx');
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), new Uint8Array([1, 2, 3]));
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(response.headers.getSetCookie(), cookies);
  assert.deepEqual(await response.json(), { ok: true });
});

test('Pages reenvía un GET sin cuerpo y conserva el estado del backend', async (t) => {
  const request = new Request(app + '/api/me');
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('No autenticado', { status: 401 }));
  const response = await onRequest({ request, env });
  const [outbound, options] = fetch.mock.calls[0].arguments;
  assert.equal(outbound.method, 'GET');
  assert.equal(outbound.body, null);
  assert.equal(options.redirect, 'manual');
  assert.equal(response.status, 401);
  assert.equal(await response.text(), 'No autenticado');
});

test('Pages devuelve un 502 JSON si falta el origen o el backend no responde', async (t) => {
  const request = new Request(app + '/api/health');
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Network error'); });
  const missing = await onRequest({ request, env: {} });
  assert.equal(missing.status, 502);
  assert.match((await missing.json()).error, /Configura API_ORIGIN/);
  assert.equal(fetch.mock.callCount(), 0);

  const unavailable = await onRequest({ request, env });
  assert.equal(unavailable.status, 502);
  assert.match((await unavailable.json()).error, /No se pudo conectar/);
});
