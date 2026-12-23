import { fail } from '../domain/validation.mjs';
import { sessionToken } from './auth.middleware.mjs';

const mutatingMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function sourceHost(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.host : undefined;
  } catch {
    return undefined;
  }
}

export function protectCsrf(req, _res, next) {
  if (mutatingMethods.has(req.method)) {
    const source = req.get('Origin') ?? req.get('Referer');
    const host = req.get('X-Forwarded-Host')?.split(',')[0].trim() || req.get('Host');
    const from = source === undefined ? undefined : sourceHost(source);
    const hasSession = sessionToken(req) !== undefined;
    if ((source !== undefined && (!from || from !== host?.toLowerCase())) ||
        (hasSession && (!source || ['same-site', 'cross-site'].includes(req.get('Sec-Fetch-Site'))))) {
      throw fail(403, 'Solicitud bloqueada por protección CSRF.');
    }
  }
  next();
}
