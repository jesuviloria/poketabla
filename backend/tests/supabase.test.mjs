import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createApp } from '../src/app.mjs';
import { openStateRepository } from '../src/repositories/state.repository.mjs';

const key = 'local-test-key';
const email = 'supabase-test@example.com';
const password = 'Local test password';

async function listen(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return 'http://127.0.0.1:' + server.address().port;
}

async function mockPostgrest(t, { concurrentWrites = false } = {}) {
  let row;
  const mock = { inserts: 0, patches: 0, conflicts: 0 };
  const firstTwoWrites = Promise.withResolvers();
  mock.url = await listen(t, createServer(async (req, res) => {
    const send = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/rest/v1/poketabla_state' || req.headers.apikey !== key) return send(403, {});
    if (mock.missing) return send(404, { code: 'PGRST205', message: 'provider details' });
    if (req.method === 'GET' && url.searchParams.get('id') === 'eq.1') return send(200, row ? [row] : []);
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks));
    if (req.method === 'POST' && url.searchParams.get('on_conflict') === 'id' &&
        req.headers.prefer?.includes('resolution=ignore-duplicates')) {
      if (!row) { row = body; mock.inserts++; }
      return send(201, []);
    }
    if (req.method === 'PATCH' && url.searchParams.get('id') === 'eq.1') {
      mock.patches++;
      if (concurrentWrites) {
        if (mock.patches === 2) firstTwoWrites.resolve();
        await firstTwoWrites.promise;
      }
      if (url.searchParams.get('revision') !== 'eq.' + row.revision) {
        mock.conflicts++;
        return send(200, []);
      }
      row = { ...row, ...body };
      return send(200, [{ id: row.id }]);
    }
    return send(400, {});
  }));
  return mock;
}

function request(base, path, method = 'GET', body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  return fetch(base + '/api' + path, { method, headers, body: JSON.stringify(body) });
}

test('Supabase inicializa una sola vez y otros servidores leen los cambios sin reiniciar', async (t) => {
  const mock = await mockPostgrest(t);
  const options = { supabaseUrl: mock.url, supabaseKey: key, demo: true };
  const first = await createApp(options);
  const second = await createApp({ ...options, ownerEmail: '', ownerPassword: '' });
  assert.equal(first.locals.storageEngine, 'Supabase');
  const writer = await listen(t, createServer(first));
  const reader = await listen(t, createServer(second));
  assert.equal((await (await request(reader, '/stores')).json()).length, 3);
  const login = await request(writer, '/login', 'POST', {
    email: 'admin@pokecenter.com', password: 'Tienda123!'
  });
  assert.equal(login.status, 200);
  const { token } = await login.json();
  const result = await request(writer, '/admin/stores/pokecenter/code', 'POST', undefined, token);
  assert.equal(result.status, 200);
  const { code } = await result.json();
  assert.equal((await request(reader, '/stores/pokecenter/standings', 'POST', { code })).status, 200);
  assert.equal((await request(reader, '/stores/pokecenter/standings', 'POST', { code: 'PIKA2026' })).status, 403);
  assert.equal(mock.inserts, 1);
});

test('Supabase reintenta conflictos sin perder cambios y no publica una mutación que falla', async (t) => {
  const mock = await mockPostgrest(t, { concurrentWrites: true });
  const options = { supabaseUrl: mock.url, supabaseKey: key, demo: false, ownerEmail: email, ownerPassword: password };
  const [first, second] = await Promise.all([1, 2].map(() => openStateRepository(options)));
  assert.equal(mock.inserts, 1);
  const results = await Promise.all([first, second].map((db, i) => db.update((draft) => {
    draft.stores.push({ id: 'store-' + i });
    return draft.stores.length;
  })));
  assert.deepEqual(results.sort(), [1, 2]);
  assert.equal(mock.conflicts, 1);
  await assert.rejects(first.update((draft) => {
    draft.stores.length = 0;
    throw new Error('Cancelado');
  }), /Cancelado/);
  assert.equal(mock.patches, 3);
  assert.deepEqual((await second.read()).stores.map(({ id }) => id).sort(), ['store-0', 'store-1']);
});

test('Una configuración incompleta o sin el esquema de Supabase detiene el arranque', async (t) => {
  const mock = await mockPostgrest(t);
  mock.missing = true;
  await assert.rejects(createApp({ demo: true, supabaseUrl: mock.url, supabaseKey: '' }), /Configura SUPABASE_URL/);
  await assert.rejects(createApp({ demo: true, supabaseUrl: mock.url, supabaseKey: key }), {
    message: 'No se encontró la tabla de PokeTabla en Supabase. Ejecuta supabase/schema.sql en el SQL Editor.'
  });
  assert.equal(mock.inserts, 0);
});
