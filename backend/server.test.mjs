import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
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

function workbookBuffer(rows, format) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Resultados');
  return XLSX.write(book, { type: 'buffer', bookType: format });
}

function uploadBuffer(mode, file, { format = 'xlsx', targetId = tourId, forceDuplicate } = {}) {
  const form = new FormData();
  form.set('mode', mode);
  form.set('file', new Blob([file]), 'resultados.' + format);
  if (forceDuplicate !== undefined) form.set('forceDuplicate', forceDuplicate);
  return request('/admin/tournaments/' + targetId + '/import', 'POST', form, storeToken);
}

function fileImport(mode, rows, format = 'xlsx', targetId) {
  return uploadBuffer(mode, workbookBuffer(rows, format), { format, targetId });
}

async function importedPlayers() {
  const res = await request('/superadmin/stores/' + storeId + '/standings', 'GET', undefined, ownerToken);
  assert.equal(res.status, 200);
  return (await res.json()).tournaments.find((t) => t.id === tourId).players;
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

const weeklyId = storeId + '-2';
const weeklyScores = async () => (await scores()).tournaments.find((t) => t.id === weeklyId).players;

test('Excel encuentra los encabezados entre títulos y filas vacías e ignora las notas', async () => {
  const headers = ['Nombre del jugador', 'ID. POP', 'Categoría', 'Puntos totáles', 'Ganadas', 'Perdidas', 'Empatadas', 'Observaciones'];
  const file = workbookBuffer([
    [], ['Liga Semanal PokéCenter - Jornada 1'], [], headers,
    ['Lucía Pérez', '0008123', 'Máster', 7, 2, 0, 1], [],
    ['', '', '', '', '', '', '', 'Mesa revisada'],
    ['José Ángel Muñoz', '0009314', 'Sénior', 6, 2, 1, 0],
    ['* Pendiente de revisar mesa 4'], ['Nota: resultados confirmados']
  ], 'xlsx');
  const res = await uploadBuffer('replace', file, { targetId: weeklyId });
  assert.equal(res.status, 201);
  assert.equal((await res.json()).rows, 2);
  const players = await weeklyScores();
  assert.deepEqual(players, [
    { name: 'Lucía Pérez', popId: '0008123', category: 'Máster', points: 7, wins: 2, losses: 0, ties: 1, position: 1 },
    { name: 'José Ángel Muñoz', popId: '0009314', category: 'Sénior', points: 6, wins: 2, losses: 1, ties: 0, position: 2 }
  ]);
  for (const [rows, error] of [
    [[[], [], headers, ['Ana', '', '', 'siete']], /fila 4/],
    [[headers, ['Nota: sin resultados']], /no contiene jugadores/],
    [[...Array.from({ length: 10 }, (_, i) => ['Mesa ' + i]), headers], /primeras 10 filas/]
  ]) {
    const rejected = await fileImport('replace', rows, 'xlsx', weeklyId);
    assert.equal(rejected.status, 400);
    assert.match((await rejected.json()).error, error);
  }
  assert.deepEqual(await weeklyScores(), players);
});

test('Sumar puntos combina nombres con acentos y espacios y confirma recargas; reemplazar no suma', async () => {
  const first = workbookBuffer([['Jugador', 'Puntos'], ['Lucía Pérez', 4], ['Carlos Ruiz', 3]], 'xlsx');
  const second = workbookBuffer([['Nombre jugador', 'Total puntos'], ['LUCIA   PEREZ', 3], ['Carlos Ruiz', 2]], 'xlsx');
  const replace = await uploadBuffer('replace', first, { targetId: weeklyId });
  assert.equal(replace.status, 201);
  const original = await replace.json();
  assert.match(original.fileHash, /^[a-f0-9]{64}$/);
  const initial = await weeklyScores();

  const duplicate = await uploadBuffer('accumulate', first, { targetId: weeklyId, forceDuplicate: 'false' });
  assert.equal(duplicate.status, 409);
  assert.deepEqual(await duplicate.json(), {
    error: 'Este mismo archivo ya fue cargado en este torneo. Si quieres volver a sumar sus puntos, confirma la recarga.',
    duplicateUpload: true, previousUpload: original
  });
  assert.deepEqual(await weeklyScores(), initial);
  const history = await request('/admin/stores/' + storeId, 'GET', undefined, storeToken).then((res) => res.json());
  assert.deepEqual(history.uploads.filter((entry) => entry.fileHash === original.fileHash), [original]);

  assert.equal((await uploadBuffer('accumulate', second, { targetId: weeklyId })).status, 201);
  assert.deepEqual((await weeklyScores()).map(({ name, points }) => [name, points]), [['LUCIA   PEREZ', 7], ['Carlos Ruiz', 5]]);
  const repeated = await uploadBuffer('accumulate', first, { targetId: weeklyId, forceDuplicate: 'true' });
  assert.equal(repeated.status, 201);
  assert.equal((await repeated.json()).fileHash, original.fileHash);
  assert.deepEqual((await weeklyScores()).map(({ points }) => points), [11, 8]);
  assert.equal((await uploadBuffer('replace', first, { targetId: weeklyId })).status, 201);
  assert.deepEqual(await weeklyScores(), initial);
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

test('Revocar una cuenta durante una carga impide publicar resultados o cambios en el historial', async () => {
  const account = { storeId, name: 'Cuenta revocada', email: 'revocada@example.test', password: 'ClaveTemporal!' };
  const created = await request('/superadmin/users', 'POST', account, ownerToken);
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const token = await login(account.email, account.password, 'STORE_ADMIN');
  const before = await (await request('/admin/stores/' + storeId, 'GET', undefined, ownerToken)).json();
  const boundary = 'poketabla-upload-test';
  const firstChunk = Promise.withResolvers();
  const result = Promise.withResolvers();
  const observeUpload = (req) => {
    if (req.headers['x-test-upload'] === boundary) req.once('data', firstChunk.resolve);
  };
  server.prependListener('request', observeUpload);
  const upload = httpRequest(base + '/api' + importUrl, { method: 'POST', headers: {
    Authorization: 'Bearer ' + token, 'Content-Type': 'multipart/form-data; boundary=' + boundary, 'X-Test-Upload': boundary
  } }, result.resolve);
  upload.on('error', (error) => { firstChunk.reject(error); result.reject(error); });
  upload.setTimeout(5000, () => upload.destroy(new Error('La carga de prueba agotó el tiempo.')));
  try {
    upload.write('--' + boundary + '\r\nContent-Disposition: form-data; name="mode"\r\n\r\nreplace\r\n');
    await Promise.race([firstChunk.promise, result.promise.then(() => assert.fail('La carga terminó antes de revocar la cuenta.'))]);
    const revoked = await request('/superadmin/users/' + id, 'PATCH', { active: false }, ownerToken);
    assert.equal(revoked.status, 200);
    upload.end('--' + boundary + '\r\nContent-Disposition: form-data; name="file"; filename="resultados.csv"\r\n' +
      'Content-Type: text/csv\r\n\r\nJugador,Puntos\r\nReemplazo,99\r\n--' + boundary + '--\r\n');
    const response = await result.promise;
    response.resume();
    assert.equal(response.statusCode, 401);
    const after = await (await request('/admin/stores/' + storeId, 'GET', undefined, ownerToken)).json();
    assert.deepEqual(after, before);
  } finally {
    upload.destroy();
    server.removeListener('request', observeUpload);
  }
});

test('La importación valida el número real de Excel, no el formato que se muestra', async () => {
  const headers = ['Jugador', 'Puntos', 'Victorias'];
  const whole = await fileImport('replace', [headers, ['Ana', { t: 'n', v: 12, z: '0.00' }, { t: 'n', v: 4, z: '0.00' }]]);
  assert.equal(whole.status, 201);
  const before = await importedPlayers();
  assert.equal(before[0].points, 12);
  assert.equal(before[0].wins, 4);
  const fractional = await fileImport('replace', [headers, ['Ana', { t: 'n', v: 12.4, z: '0' }, 4]]);
  assert.equal(fractional.status, 400);
  assert.deepEqual(await importedPlayers(), before);
});

test('Una celda de Puntos vacía vale cero sin quitar el requisito de la columna', async () => {
  const imported = await fileImport('replace', [['Jugador', 'Puntos', 'Victorias'], ['Ana', null, 1], ['Luis', ' ', 0]]);
  assert.equal(imported.status, 201);
  assert.deepEqual((await importedPlayers()).map(({ name, points, wins }) => [name, points, wins]),
    [['Ana', 0, 1], ['Luis', 0, 0]]);
  assert.equal((await fileImport('replace', [['Jugador', 'Victorias'], ['Ana', 1]])).status, 400);
});

test('Los jugadores con y sin POP ID no se fusionan, aunque compartan nombre', async () => {
  const headers = ['Jugador', 'POP ID', 'Puntos'];
  for (const initial of [[['Ana', '', 1], ['Ana', '001', 2]], [['Ana', '001', 2], ['Ana', '', 1]]]) {
    const [first, second] = initial;
    assert.equal((await fileImport('replace', [headers, first])).status, 201);
    assert.equal((await uploadBuffer('accumulate', workbookBuffer([headers, second], 'xlsx'), { forceDuplicate: 'true' })).status, 201);
    assert.deepEqual((await importedPlayers()).map(({ popId, points }) => [popId, points]), [['001', 2], ['', 1]]);
  }
  const updates = [['Ana María', '001', 4], ['ANA', '', 3]];
  assert.equal((await fileImport('accumulate', [headers, ...updates])).status, 201);
  assert.deepEqual((await importedPlayers()).map(({ name, popId, points }) => [name, popId, points]),
    [['Ana María', '001', 6], ['ANA', '', 4]]);
});

test('Las cargas de 5.000 jugadores acumulan resultados y detectan duplicados sin publicar cambios', async () => {
  const headers = ['Jugador', 'POP ID', 'Puntos'];
  const rows = Array.from({ length: 5000 }, (_, i) => ['Jugador ' + i, i % 2 ? 'POP-' + i : '', 1]);
  assert.equal((await fileImport('replace', [headers, ...rows])).status, 201);
  assert.equal((await fileImport('accumulate', [headers, ...rows.toReversed()])).status, 201);
  const before = await importedPlayers();
  assert.equal(before.length, 5000);
  assert.ok(before.every(({ points }) => points === 2));
  const duplicate = await fileImport('accumulate', [headers, rows[0], rows[0]]);
  assert.equal(duplicate.status, 400);
  assert.match((await duplicate.json()).error, /repetido/);
  assert.deepEqual(await importedPlayers(), before);
});

test('La comparación de nombres conserva la eñe e ignora mayúsculas y tildes de vocales', async () => {
  const headers = ['Jugador', 'Puntos'];
  assert.equal((await fileImport('replace', [headers, ['José Peña', 1], ['José Pena', 2]])).status, 201);
  assert.equal((await fileImport('accumulate', [headers, ['JOSE PEN\u0303A', 3], ['JOSE PENA', 5]])).status, 201);
  assert.deepEqual((await importedPlayers()).map(({ name, points }) => [name.normalize('NFC'), points]),
    [['JOSE PENA', 7], ['JOSE PEÑA', 4]]);
});

test('Dos torneos con el mismo nombre tienen IDs distintos y reciben sus propias cargas', async () => {
  const endpoint = '/admin/stores/' + storeId;
  const name = 'Liga con nombre compartido';
  const ids = [];
  for (let i = 1; i <= 2; i++) {
    const created = await request(endpoint + '/tournaments', 'PUT', { name, active: true }, storeToken);
    assert.equal(created.status, 201);
    const { id } = await created.json();
    ids.push(id);
    assert.equal((await fileImport('replace', [['Jugador', 'Puntos'], ['Jugador ' + i, i]], 'xlsx', id)).status, 201);
  }
  assert.notEqual(ids[0], ids[1]);
  const panel = await (await request(endpoint, 'GET', undefined, storeToken)).json();
  assert.deepEqual(panel.tournaments.filter((t) => t.name === name).map((t) => t.id), ids);
  const support = await (await request('/superadmin/stores/' + storeId + '/standings', 'GET', undefined, ownerToken)).json();
  assert.deepEqual(support.tournaments.filter((t) => t.name === name).map((t) => [t.id, t.players[0].points]),
    [[ids[0], 1], [ids[1], 2]]);
});
