import jwt from 'jsonwebtoken';
import { activeUser, authorizedTournament, requireOwner, scopedStore } from '../domain/permissions.mjs';
import { fail } from '../domain/validation.mjs';

export const sessionCookie = 'poketabla_session';
export const sessionCookieOptions = (req) => ({
  httpOnly: true, sameSite: 'lax', path: '/', secure: req.secure || req.get('x-forwarded-proto') === 'https'
});
const cookieToken = (req) => req.get('Cookie')?.split(';').map((part) => part.trim())
  .find((part) => part.startsWith(sessionCookie + '='))?.slice(sessionCookie.length + 1);

export function protectCookieRequests(req, _res, next) {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && cookieToken(req) &&
      ['same-site', 'cross-site'].includes(req.get('Sec-Fetch-Site'))) {
    throw fail(403, 'No se permiten cambios desde otro sitio.');
  }
  next();
}

export function authenticate(db, secret) {
  return async (req, _res, next) => {
    let claims;
    const token = cookieToken(req) ?? req.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
    try { claims = jwt.verify(token ?? '', secret, { algorithms: ['HS256'] }); }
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
