import jwt from 'jsonwebtoken';
import { activeUser, authorizedTournament, requireOwner, scopedStore } from '../domain/permissions.mjs';
import { fail } from '../domain/validation.mjs';

export function authenticate(db, secret) {
  return async (req, _res, next) => {
    let claims;
    try { claims = jwt.verify(req.get('Authorization')?.match(/^Bearer (.+)$/)?.[1] ?? '', secret, { algorithms: ['HS256'] }); }
    catch { throw fail(401, 'Inicia sesión para continuar.'); }
    if (req.is('multipart/form-data')) req.pause();
    req.snapshot = await db.read();
    req.user = activeUser(req.snapshot, claims.sub, claims.version);
    next();
  };
}

export const owner = (req, _res, next) => {
  requireOwner(req.user);
  next();
};

export const storeScope = (req, _res, next) => {
  req.store = scopedStore(req.snapshot, req.user, req.params.id);
  next();
};

export const tournamentScope = (req, _res, next) => {
  authorizedTournament(req.snapshot, req.params.id, req.user);
  next();
};
