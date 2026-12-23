import { createHash, randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { newCode } from '../domain/access-code.mjs';
import { activeUser, authorizedTournament, scopedStore } from '../domain/permissions.mjs';
import { mergePlayers, readPlayers, template } from '../domain/spreadsheet.mjs';
import { listTournaments, tournamentInfo, userInfo } from '../domain/state-views.mjs';
import { fail, required } from '../domain/validation.mjs';
import { storeScope, tournamentScope } from '../middlewares/auth.middleware.mjs';

const upload = multer({ limits: { fileSize: 3 * 1024 * 1024, files: 1, fields: 2 } }).single('file');

export function storeAdminRoutes(db, auth) {
  const router = Router();
  const updateStore = (req, fn) => db.update((draft) => {
    const store = scopedStore(draft, activeUser(draft, req.user.id, req.user.version), req.store.id);
    return fn(draft, store);
  });

  router.use(auth);
  router.get('/session', (req, res) => res.json(userInfo(req.user)));
  router.get('/stores/:id', storeScope, (req, res) => {
    res.json({ store: req.store, tournaments: listTournaments(req.snapshot, req.store.id).map(tournamentInfo),
      uploads: req.snapshot.uploads.filter((entry) => entry.storeId === req.store.id).toReversed() });
  });
  router.post('/stores/:id/code', storeScope, async (req, res) => {
    const code = newCode();
    await updateStore(req, (_draft, store) => { store.code = code; });
    res.json({ code });
  });
  router.put('/stores/:id/tournaments', storeScope, async (req, res) => {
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
  router.get('/tournaments/:id/template', tournamentScope, (_req, res) => {
    res.attachment('plantilla-poketabla.xlsx')
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(template());
  });
  router.post('/tournaments/:id/import', tournamentScope, upload, async (req, res) => {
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
  return router;
}
