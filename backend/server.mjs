import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { newCode, openDatabase, openSupabaseDatabase } from './data.mjs';
import { mergePlayers, readPlayers, standings, template } from './spreadsheet.mjs';

const frontend = fileURLToPath(new URL('../frontend/dist/poketabla/browser/', import.meta.url));
const defaultDb = fileURLToPath(new URL('./data/poketabla.json', import.meta.url));
const fail = (status, message) => Object.assign(new Error(message), { status });
const required = (value, label, max = 120) => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw fail(400, label + ': escribe entre 1 y ' + max + ' caracteres.');
  }
  return value.trim();
};
const tournamentInfo = ({ id, name, active, players }) => ({ id, name, active, playerCount: players.length });
const userInfo = ({ id, name, email, role, storeId, active }) => ({ id, name, email, role, storeId, active });
const sameCode = (input, code) => {
  const a = Buffer.from(typeof input === 'string' ? input.trim().toUpperCase() : '');
  const b = Buffer.from(code);
  return a.length === b.length && timingSafeEqual(a, b);
};
const limit = (max, skipSuccessfulRequests = false) => rateLimit({
  limit: max, windowMs: 15 * 60_000, standardHeaders: 'draft-8', legacyHeaders: false,
  skipSuccessfulRequests, message: { error: 'Demasiados intentos. Vuelve a intentarlo en unos minutos.' }
});
const upload = multer({ limits: { fileSize: 3 * 1024 * 1024, files: 1, fields: 2 } }).single('file');

export async function createApp({
  dbPath = process.env.DATA_FILE || defaultDb,
  supabaseUrl = process.env.SUPABASE_URL || '',
  supabaseKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  demo = process.env.DEMO_MODE === 'true',
  ownerEmail = process.env.OWNER_EMAIL || (demo ? 'superadmin@poketabla.com' : ''),
  ownerPassword = process.env.OWNER_PASSWORD || (demo ? 'Admin123!' : ''),
  secret = process.env.JWT_SECRET || (demo ? randomBytes(32).toString('hex') : ''),
  trustProxy = Number(process.env.TRUST_PROXY_HOPS || 0)
} = {}) {
  if (Buffer.byteLength(secret) < 32) throw new Error('Configura JWT_SECRET con al menos 32 bytes.');
  if (Boolean(supabaseUrl) !== Boolean(supabaseKey)) {
    throw new Error('Configura SUPABASE_URL y SUPABASE_SECRET_KEY (o SUPABASE_SERVICE_ROLE_KEY) juntos.');
  }
  const db = supabaseUrl ? await openSupabaseDatabase(supabaseUrl, supabaseKey, demo, ownerEmail, ownerPassword)
    : openDatabase(dbPath, demo, ownerEmail, ownerPassword);
  const app = express();
  app.locals.storageEngine = db.name;
  if (trustProxy > 0) app.set('trust proxy', trustProxy);
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));
  app.use(express.json({ limit: '32kb' }));
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  const storeById = (data, id) => data.stores.find((store) => store.id === id);
  const listTournaments = (data, storeId) => data.tournaments.filter((t) => t.storeId === storeId);
  const directoryStore = (data, { id, name, city }) => ({
    id, name, city, tournamentCount: listTournaments(data, id).filter((t) => t.active).length
  });
  const viewStore = (data, store, includeInactive) => ({
    store: directoryStore(data, store),
    tournaments: listTournaments(data, store.id).filter((t) => includeInactive || t.active)
      .map((t) => ({ ...tournamentInfo(t), players: standings(t.players) }))
  });
  const activeUser = (data, id, version) => {
    const user = data.users.find((entry) => entry.id === id);
    if (!user?.active || user.version !== version) throw fail(401, 'Tu sesión ya no está activa.');
    if (user.role === 'STORE_ADMIN' && !data.stores.some((store) => store.id === user.storeId && store.active)) {
      throw fail(403, 'La tienda no está activa.');
    }
    return user;
  };
  const auth = async (req, _res, next) => {
    let claims;
    try { claims = jwt.verify(req.get('Authorization')?.match(/^Bearer (.+)$/)?.[1] ?? '', secret, { algorithms: ['HS256'] }); }
    catch { throw fail(401, 'Inicia sesión para continuar.'); }
    if (req.is('multipart/form-data')) req.pause();
    req.snapshot = await db.read();
    req.user = activeUser(req.snapshot, claims.sub, claims.version);
    next();
  };
  const requireOwner = (user) => {
    if (user.role !== 'SUPER_ADMIN') throw fail(403, 'No tienes permiso para esta acción.');
  };
  const owner = (req, _res, next) => {
    requireOwner(req.user);
    next();
  };
  const scopedStore = (data, user, id) => {
    if (user.role !== 'SUPER_ADMIN' && user.storeId !== id) {
      throw fail(403, 'No tienes permiso para administrar esta tienda.');
    }
    const store = storeById(data, id);
    if (!store) throw fail(404, 'No se encontró la tienda.');
    return store;
  };
  const storeScope = (req, _res, next) => {
    req.store = scopedStore(req.snapshot, req.user, req.params.id);
    next();
  };
  const updateStore = (req, fn) => db.update((draft) => {
    const store = scopedStore(draft, activeUser(draft, req.user.id, req.user.version), req.store.id);
    return fn(draft, store);
  });
  const updateAsOwner = (req, fn) => db.update((draft) => {
    requireOwner(activeUser(draft, req.user.id, req.user.version));
    return fn(draft);
  });
  const authorizedTournament = (data, id, user) => {
    const t = data.tournaments.find((entry) => entry.id === id);
    if (!t) throw fail(404, 'No se encontró el torneo.');
    if (user.role !== 'SUPER_ADMIN' && user.storeId !== t.storeId) {
      throw fail(403, 'No tienes permiso para administrar este torneo.');
    }
    return t;
  };
  const tournamentScope = (req, _res, next) => {
    authorizedTournament(req.snapshot, req.params.id, req.user);
    next();
  };

  app.get('/api/config', (_req, res) => res.json({ demo }));
  app.get('/api/stores', async (_req, res) => {
    const data = await db.read();
    res.json(data.stores.filter((store) => store.active).map((store) => directoryStore(data, store)));
  });
  app.post('/api/stores/:id/standings', limit(20, true), async (req, res) => {
    const data = await db.read();
    const store = storeById(data, req.params.id);
    if (!store?.active) throw fail(404, 'No se encontró la tienda.');
    if (!sameCode(req.body?.code, store.code)) throw fail(403, 'El código de acceso no es correcto.');
    res.json(viewStore(data, store, false));
  });
  app.post('/api/login', limit(15, true), async (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string' || Buffer.byteLength(password) > 72) {
      throw fail(400, 'Ingresa un correo y una contraseña válidos.');
    }
    const data = await db.read();
    const user = data.users.find((entry) => entry.email === email.trim().toLowerCase());
    const valid = await bcrypt.compare(password, user?.hash ?? data.users[0].hash);
    if (!user?.active || !valid) throw fail(401, 'Correo o contraseña incorrectos.');
    activeUser(await db.read(), user.id, user.version);
    const token = jwt.sign({ version: user.version }, secret, { algorithm: 'HS256', subject: user.id, expiresIn: '8h' });
    res.json({ token, user: userInfo(user) });
  });

  app.use('/api/admin', auth);
  app.get('/api/admin/session', (req, res) => res.json(userInfo(req.user)));
  app.get('/api/admin/stores/:id', storeScope, (req, res) => {
    res.json({ store: req.store, tournaments: listTournaments(req.snapshot, req.store.id).map(tournamentInfo),
      uploads: req.snapshot.uploads.filter((entry) => entry.storeId === req.store.id).toReversed() });
  });
  app.post('/api/admin/stores/:id/code', storeScope, async (req, res) => {
    const code = newCode();
    await updateStore(req, (_draft, store) => { store.code = code; });
    res.json({ code });
  });
  app.put('/api/admin/stores/:id/tournaments', storeScope, async (req, res) => {
    const { id, active } = req.body ?? {};
    const name = required(req.body?.name, 'Nombre del torneo');
    if (typeof active !== 'boolean') throw fail(400, 'Selecciona el estado del torneo.');
    const result = await updateStore(req, (draft) => {
      const t = id ? draft.tournaments.find((item) => item.id === id && item.storeId === req.store.id)
        : { id: randomUUID(), storeId: req.store.id, players: [] };
      if (!t) throw fail(404, 'No se encontró el torneo.');
      Object.assign(t, { name, active });
      if (!id) draft.tournaments.push(t);
      return tournamentInfo(t);
    });
    res.status(id ? 200 : 201).json(result);
  });
  app.get('/api/admin/tournaments/:id/template', tournamentScope, (_req, res) => {
    res.attachment('plantilla-poketabla.xlsx')
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(template());
  });
  app.post('/api/admin/tournaments/:id/import', tournamentScope, upload, async (req, res) => {
    const { mode, forceDuplicate } = req.body ?? {};
    if (!['replace', 'accumulate'].includes(mode)) throw fail(400, 'Selecciona un modo de carga válido.');
    const extension = req.file ? extname(req.file.originalname).toLowerCase() : '';
    if (!req.file || !['.xlsx', '.xls', '.csv'].includes(extension)) {
      throw fail(400, 'Selecciona un archivo .xlsx, .xls o .csv.');
    }
    const fileHash = createHash('sha256').update(req.file.buffer).digest('hex');
    const entry = await db.update((draft) => {
      const user = activeUser(draft, req.user.id, req.user.version);
      const tournament = authorizedTournament(draft, req.params.id, user);
      if (mode === 'accumulate' && forceDuplicate !== 'true') {
        const previousUpload = draft.uploads.findLast((entry) =>
          entry.tournamentId === tournament.id && entry.fileHash === fileHash);
        if (previousUpload) throw Object.assign(
          fail(409, 'Este mismo archivo ya fue cargado en este torneo. Si quieres volver a sumar sus puntos, confirma la recarga.'),
          { duplicateUpload: true, previousUpload }
        );
      }
      let rows;
      try {
        rows = readPlayers(req.file.buffer, extension);
        tournament.players = mergePlayers(mode === 'replace' ? [] : tournament.players, rows, mode === 'accumulate');
      } catch (error) { throw fail(400, error.message); }
      const record = { id: randomUUID(), storeId: tournament.storeId, tournamentId: tournament.id,
        filename: Buffer.from(req.file.originalname, 'latin1').toString('utf8'), fileHash, mode, rows: rows.length, at: new Date().toISOString() };
      draft.uploads.push(record);
      return record;
    });
    res.status(201).json(entry);
  });

  app.use('/api/superadmin', auth, owner);
  app.get('/api/superadmin/dashboard', (req, res) => {
    const { stores, tournaments, users, uploads } = req.snapshot;
    const activeStoreIds = new Set(stores.filter((store) => store.active).map((store) => store.id));
    const players = new Set(tournaments.flatMap((t) => t.players.map((p) => p.popId ? 'id:' + p.popId : 'name:' + p.name.toLowerCase())));
    res.json({ stores, users: users.filter((u) => u.role === 'STORE_ADMIN').map(userInfo), stats: {
      stores: stores.length, tournaments: tournaments.filter((t) => t.active && activeStoreIds.has(t.storeId)).length,
      players: players.size, uploads: uploads.length
    } });
  });
  app.put('/api/superadmin/stores', async (req, res) => {
    const { id, active } = req.body ?? {};
    const name = required(req.body?.name, 'Nombre de la tienda');
    const city = required(req.body?.city, 'Ciudad');
    if (typeof active !== 'boolean') throw fail(400, 'Selecciona el estado de la tienda.');
    const store = await updateAsOwner(req, (draft) => {
      const item = id ? draft.stores.find((s) => s.id === id) : { id: randomUUID(), code: newCode() };
      if (!item) throw fail(404, 'No se encontró la tienda.');
      Object.assign(item, { name, city, active });
      if (!id) draft.stores.push(item);
      return item;
    });
    res.status(id ? 200 : 201).json(store);
  });
  app.get('/api/superadmin/stores/:id/standings', storeScope, (req, res) => res.json(viewStore(req.snapshot, req.store, true)));
  app.post('/api/superadmin/users', async (req, res) => {
    const email = required(req.body?.email, 'Correo electrónico', 254).toLowerCase();
    const name = required(req.body?.name, 'Nombre');
    const { storeId, password } = req.body ?? {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, 'Ingresa un correo válido.');
    const hash = await hashPassword(password);
    const user = await updateAsOwner(req, (draft) => {
      if (!draft.stores.some((s) => s.id === storeId)) throw fail(400, 'Selecciona una tienda válida.');
      if (draft.users.some((entry) => entry.email === email)) throw fail(409, 'Ese correo ya está registrado.');
      const item = { id: randomUUID(), name, email, hash, storeId, role: 'STORE_ADMIN', active: true, version: 0 };
      draft.users.push(item);
      return userInfo(item);
    });
    res.status(201).json(user);
  });
  app.patch('/api/superadmin/users/:id', async (req, res) => {
    const { active, password } = req.body ?? {};
    if (typeof active !== 'boolean' && password === undefined) throw fail(400, 'No se indicó ningún cambio.');
    const hash = password === undefined ? undefined : await hashPassword(password);
    const result = await updateAsOwner(req, (draft) => {
      const user = draft.users.find((entry) => entry.id === req.params.id && entry.role === 'STORE_ADMIN');
      if (!user) throw fail(404, 'No se encontró el administrador de tienda.');
      if (typeof active === 'boolean') user.active = active;
      if (hash) user.hash = hash;
      user.version++;
      return userInfo(user);
    });
    res.json(result);
  });
  app.delete('/api/superadmin/users/:id', async (req, res) => {
    await updateAsOwner(req, (draft) => {
      const index = draft.users.findIndex((entry) => entry.id === req.params.id && entry.role === 'STORE_ADMIN');
      if (index === -1) throw fail(404, 'No se encontró el administrador de tienda.');
      draft.users.splice(index, 1);
    });
    res.sendStatus(204);
  });

  app.use('/api', (_req, _res) => { throw fail(404, 'No se encontró el recurso.'); });
  if (existsSync(resolve(frontend, 'index.html'))) {
    app.use(express.static(frontend));
    app.get('/{*path}', (_req, res) => res.sendFile('index.html', { root: frontend }));
  }
  app.use((error, _req, res, _next) => {
    if (error instanceof multer.MulterError) {
      return res.status(400).json({ error: 'No se pudo cargar el archivo. El límite es de 3 MB.' });
    }
    const status = error.status ?? 500;
    if (status === 409 && error.duplicateUpload === true) {
      return res.status(status).json({ error: error.message, duplicateUpload: true, previousUpload: error.previousUpload });
    }
    if (status >= 500) console.error(error);
    res.status(status).json({ error: status >= 500 ? 'Ocurrió un error. Vuelve a intentarlo.' :
      error.type === 'entity.parse.failed' ? 'La solicitud no es válida.' : error.message });
  });
  return app;
}

function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
    throw fail(400, 'La contraseña debe tener al menos 8 caracteres y como máximo 72 bytes.');
  }
  return bcrypt.hash(password, 12);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  try {
    const app = await createApp();
    console.log('Almacén de PokeTabla: ' + app.locals.storageEngine);
    app.listen(port, '0.0.0.0', () => console.log('PokeTabla disponible en http://localhost:' + port));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
