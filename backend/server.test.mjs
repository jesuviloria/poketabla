import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import XLSX from 'xlsx';
import { createApp } from './server.mjs';

let dir, server, base, dbPath;
const options = { demo: true };
const storeId = 'pokecenter';
const tourId = storeId + '-1';
const storeUrl = '/stores/' + storeId + '/standings';
const importUrl = '/admin/tournaments/' + tourId + '/import';
const templateUrl = '/admin/tournaments/' + tourId + '/template';
let storeToken, ownerToken;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'poketabla-test-'));
  dbPath = join(dir, 'test.json');
  server = createApp({ ...options, dbPath }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (dir) await rm(dir, { recursive: true, force: true });
});

function request(path, method = 'GET', body, token) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  return fetch(base + '/api' + path, { method, headers, body });
}

async function login(email, password, role) {
  const res = await request('/login', 'POST', { email, password });
  assert.equal(res.status, 200);
  const { user, token } = await res.json();
  assert.equal(user.role, role);
  assert.ok(token);
  assert.ok(!('hash' in user));
  return token;
}

async function scores(code = 'PIKA2026') {
  const res = await request(storeUrl, 'POST', { code });
  assert.equal(res.status, 200);
  return res.json();
}

function fileImport(mode, rows, format = 'xlsx', path = importUrl, token = storeToken) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Resultados');
  const file = XLSX.write(book, { type: 'buffer', bookType: format });
  const form = new FormData();
  form.set('mode', mode);
  form.set('file', new Blob([file]), 'resultados.' + format);
  return request(path, 'POST', form, token);
}

test('El directorio público solo enumera tiendas activas y nunca publica códigos ni jugadores', async () => {
  const res = await request('/stores');
  assert.equal(res.status, 200);
  const stores = await res.json();
  assert.equal(stores.length, 3);
  for (const store of stores) assert.deepEqual(Object.keys(store).sort(), ['city', 'id', 'name', 'tournamentCount']);
  assert.equal(stores.find((s) => s.id === storeId).tournamentCount, 2);
});

test('Un código incorrecto devuelve 403 y el correcto muestra solo las tablas de su tienda', async () => {
  assert.equal((await request(storeUrl, 'POST', { code: 'CHAR2026' })).status, 403);
  assert.equal((await request(storeUrl, 'POST', {})).status, 403);
  const data = await scores(' pika2026 ');
  assert.equal(data.store.id, storeId);
  assert.equal(data.tournaments.length, 2);
  assert.equal(data.tournaments[0].players.length, 9);
  assert.equal(data.tournaments[0].players[0].position, 1);
  assert.ok(!('code' in data.store));
});

test('El administrador de tienda descarga la plantilla y solo administra su tienda', async () => {
  assert.equal((await request(templateUrl)).status, 401);
  storeToken = await login('admin@pokecenter.com', 'Tienda123!', 'STORE_ADMIN');
  assert.equal((await request('/admin/stores/ligakanto', 'GET', undefined, storeToken)).status, 403);
  assert.equal((await request('/admin/tournaments/ligakanto-1/template', 'GET', undefined, storeToken)).status, 403);
  assert.equal((await request('/superadmin/dashboard', 'GET', undefined, storeToken)).status, 403);
  const res = await request(templateUrl, 'GET', undefined, storeToken);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-disposition'), /plantilla-poketabla\.xlsx/);
  const book = XLSX.read(Buffer.from(await res.arrayBuffer()));
  const [headers] = XLSX.utils.sheet_to_json(book.Sheets.Resultados, { header: 1 });
  assert.deepEqual(headers, ['Jugador', 'POP ID', 'Categoría', 'Victorias', 'Empates', 'Derrotas', 'Puntos']);
});

test('Excel reemplaza, CSV acumula por POP ID o nombre y el historial registra ambos', async () => {
  const res = await fileImport('replace', [
    ['Player', 'ID', 'Division', 'W', 'T', 'L', 'Points'],
    ['Ana Prueba', '00123', 'Máster', 2, 0, 1, 6], ['Luis Pérez', '', 'Sénior', 1, 0, 1, 3]
  ]);
  assert.equal(res.status, 201);
  assert.equal((await res.json()).rows, 2);
  assert.equal((await scores()).tournaments[0].players.length, 2);
  const extra = await fileImport('accumulate', [
    ['Nombre', 'POP ID', 'Victorias', 'Empates', 'Derrotas', 'Puntos'],
    ['Ana López', '00123', 1, 1, 0, 4], ['Luis Perez', '', 0, 1, 1, 1]
  ], 'csv');
  assert.equal(extra.status, 201);
  const [ana, luis] = (await scores()).tournaments[0].players;
  assert.deepEqual(ana, { name: 'Ana López', popId: '00123', category: 'Máster', wins: 3, ties: 1, losses: 1, points: 10, position: 1 });
  assert.equal(luis.points, 4);
  assert.equal(luis.losses, 2);
  const panel = await (await request('/admin/stores/' + storeId, 'GET', undefined, storeToken)).json();
  assert.deepEqual(panel.uploads.map((u) => u.mode), ['accumulate', 'replace']);
  assert.equal(panel.uploads[0].filename, 'resultados.csv');
});

test('Las hojas vacías, columnas ausentes y puntos inválidos no cambian las tablas', async () => {
  const before = await scores();
  for (const rows of [[['Jugador', 'Puntos']], [['Nombre']], [['Jugador', 'Puntos'], ['Ana', -5]]]) {
    const res = await fileImport('replace', rows, 'xls');
    assert.equal(res.status, 400);
    assert.ok((await res.json()).error);
  }
  assert.deepEqual(await scores(), before);
});

test('El superadministrador crea tiendas y cuentas, y ve tablas sin código para soporte', async () => {
  ownerToken = await login('superadmin@poketabla.com', 'Admin123!', 'SUPER_ADMIN');
  const supportUrl = '/superadmin/stores/' + storeId + '/standings';
  assert.equal((await request(supportUrl, 'GET', undefined, storeToken)).status, 403);
  const support = await request(supportUrl, 'GET', undefined, ownerToken);
  assert.equal(support.status, 200);
  assert.deepEqual(await support.json(), await scores());
  const res = await request('/superadmin/stores', 'PUT', { name: 'Tienda de prueba', city: 'Pereira', active: true }, ownerToken);
  assert.equal(res.status, 201);
  const store = await res.json();
  assert.ok(store.code);
  const empty = await request('/stores/' + store.id + '/standings', 'POST', { code: store.code });
  assert.equal(empty.status, 200);
  assert.deepEqual((await empty.json()).tournaments, []);
  const account = { storeId: store.id, name: 'Administradora', email: 'admin@example.test', password: 'NuevaClave!' };
  const created = await request('/superadmin/users', 'POST', account, ownerToken);
  assert.equal(created.status, 201);
  const user = await created.json();
  assert.equal(user.storeId, store.id);
  assert.equal((await request('/superadmin/users', 'POST', account, ownerToken)).status, 409);
  const token = await login(account.email, account.password, 'STORE_ADMIN');
  assert.equal((await request('/admin/stores/' + store.id, 'GET', undefined, token)).status, 200);
  assert.equal((await request('/superadmin/users/' + user.id, 'PATCH', { password: 'OtraClave2026!' }, ownerToken)).status, 200);
  assert.equal((await request('/admin/session', 'GET', undefined, token)).status, 401);
  assert.equal((await request('/superadmin/users/' + user.id, 'PATCH', { active: false }, ownerToken)).status, 200);
  assert.equal((await request('/login', 'POST', { email: account.email, password: 'OtraClave2026!' })).status, 401);
  assert.equal((await request('/superadmin/users/' + user.id, 'DELETE', undefined, ownerToken)).status, 204);
  assert.equal((await request('/superadmin/stores', 'PUT', { ...store, active: false }, ownerToken)).status, 200);
  assert.ok(!(await (await request('/stores')).json()).some((item) => item.id === store.id));
  assert.equal((await request('/stores/' + store.id + '/standings', 'POST', { code: store.code })).status, 404);
});

test('Los torneos activos aparecen en el directorio y regenerar invalida el código anterior', async () => {
  const url = '/admin/stores/' + storeId;
  const created = await request(url + '/tournaments', 'PUT', { name: 'Nuevo torneo', active: true }, storeToken);
  assert.equal(created.status, 201);
  const tournament = await created.json();
  assert.equal((await scores()).tournaments.length, 3);
  assert.equal((await request(url + '/tournaments', 'PUT', { ...tournament, active: false }, storeToken)).status, 200);
  const regenerated = await request(url + '/code', 'POST', undefined, storeToken);
  assert.equal(regenerated.status, 200);
  const { code } = await regenerated.json();
  assert.notEqual(code, 'PIKA2026');
  assert.equal((await request(storeUrl, 'POST', { code: 'PIKA2026' })).status, 403);
  assert.equal((await scores(code)).tournaments.length, 2);
  const reopened = createApp({ ...options, dbPath }).listen(0, '127.0.0.1');
  try {
    await once(reopened, 'listening');
    const result = await fetch('http://127.0.0.1:' + reopened.address().port + '/api' + storeUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code })
    });
    assert.equal(result.status, 200);
    assert.equal((await result.json()).tournaments[0].players[0].points, 10);
  } finally { await new Promise((resolve) => reopened.close(resolve)); }
});

test('Express sirve Angular en la raíz y en rutas directas sin ocultar errores de la API', async () => {
  for (const route of ['/', '/login', '/tienda/pokecenter', '/superadmin']) {
    const res = await fetch(base + route);
    assert.equal(res.status, 200, 'Construye Angular con npm run build antes de ejecutar los tests.');
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.match(await res.text(), /<pt-root><\/pt-root>/);
  }
  assert.equal((await request('/recurso-que-no-existe')).status, 404);
});

test('Un administrador no puede leer ni modificar los datos de otra tienda', async () => {
  const token = await login('admin@pokecenter.com', 'Tienda123!', 'STORE_ADMIN');
  const otherStore = '/admin/stores/ligakanto';
  const otherTournament = '/admin/tournaments/ligakanto-1';
  const tournament = { name: 'Torneo de prueba', active: true };
  const edits = [
    [otherStore, 'GET'],
    [otherStore + '/code', 'POST'],
    [otherStore + '/tournaments', 'PUT', tournament],
    [otherStore + '/tournaments', 'PUT', { ...tournament, id: 'ligakanto-1' }],
    [otherTournament + '/template', 'GET']
  ];
  for (const [path, method, body] of edits) {
    assert.equal((await request(path, method, body, token)).status, 403, method + ' ' + path);
  }
  assert.equal((await fileImport('replace', [['Jugador', 'Puntos'], ['Jugador de prueba', 3]],
    'xlsx', otherTournament + '/import', token)).status, 403);
  assert.equal((await request('/admin/stores/pokecenter/tournaments', 'PUT',
    { ...tournament, id: 'ligakanto-1' }, token)).status, 404);
  assert.equal((await request(otherTournament, 'DELETE', undefined, token)).status, 404);
  const standings = await request('/stores/ligakanto/standings', 'POST', { code: 'CHAR2026' });
  assert.equal(standings.status, 200);
  const data = await standings.json();
  assert.equal(data.tournaments.length, 1);
  assert.equal(data.tournaments[0].name, 'Liga Kanto Estándar');
  assert.equal(data.tournaments[0].playerCount, 7);
});

test('Solo el superadministrador puede acceder a las operaciones de administración general', async () => {
  const token = await login('admin@pokecenter.com', 'Tienda123!', 'STORE_ADMIN');
  for (const [path, method] of [
    ['/superadmin/dashboard', 'GET'],
    ['/superadmin/stores', 'PUT'],
    ['/superadmin/stores/ligakanto/standings', 'GET'],
    ['/superadmin/users', 'POST'],
    ['/superadmin/users/ligakanto-admin', 'PATCH'],
    ['/superadmin/users/ligakanto-admin', 'DELETE']
  ]) {
    assert.equal((await request(path, method)).status, 401, method + ' ' + path);
    assert.equal((await request(path, method, undefined, token)).status, 403, method + ' ' + path);
  }
});

test('La clasificación exige el código de esa tienda aun con una sesión de otra tienda', async () => {
  const token = await login('admin@pokecenter.com', 'Tienda123!', 'STORE_ADMIN');
  const path = '/stores/ligakanto/standings';
  for (const body of [undefined, {}, { code: 'MEW2026' }]) {
    assert.equal((await request(path, 'POST', body)).status, 403);
    assert.equal((await request(path, 'POST', body, token)).status, 403);
  }
});

test('La API rechaza credenciales ausentes y encabezados de autorización inválidos', async () => {
  for (const path of ['/admin/session', '/admin/stores/pokecenter', templateUrl, '/superadmin/dashboard']) {
    for (const authorization of [undefined, 'Basic abc', 'Bearer', 'Bearer invalid.token.value']) {
      const headers = authorization ? { Authorization: authorization } : {};
      const response = await fetch(base + '/api' + path, { headers });
      assert.equal(response.status, 401, path);
      assert.deepEqual(await response.json(), { error: 'Inicia sesión para continuar.' });
    }
  }
});
