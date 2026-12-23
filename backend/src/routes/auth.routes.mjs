import bcrypt from 'bcryptjs';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { recordAudit } from '../domain/audit.mjs';
import { activeUser } from '../domain/permissions.mjs';
import { userInfo } from '../domain/state-views.mjs';
import { fail } from '../domain/validation.mjs';
import { sessionCookie, sessionCookieOptions } from '../middlewares/auth.middleware.mjs';
import { limit } from '../middlewares/request-limits.mjs';

const sessionSeconds = 8 * 60 * 60;

export function authRoutes(db, secret, auth) {
  const router = Router();
  router.post('/login', limit(15, true), async (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string' || Buffer.byteLength(password) > 72) {
      throw fail(400, 'Ingresa un correo y una contraseña válidos.');
    }
    const data = await db.read();
    const user = data.users.find((entry) => entry.email === email.trim().toLowerCase());
    const valid = await bcrypt.compare(password, user?.hash ?? data.users[0].hash);
    if (!user?.active || !valid) throw fail(401, 'Correo o contraseña incorrectos.');
    await db.update((draft) => {
      const actor = activeUser(draft, user.id, user.version);
      recordAudit(draft, req, actor, 'auth.login', 'user', actor.id);
    });
    const token = jwt.sign({ version: user.version }, secret, { algorithm: 'HS256', subject: user.id, expiresIn: sessionSeconds });
    res.cookie(sessionCookie, token, { ...sessionCookieOptions(req), maxAge: sessionSeconds * 1000 })
      .json({ user: userInfo(user) });
  });
  router.get('/me', auth, (req, res) => res.json({ user: userInfo(req.user) }));
  router.post('/logout', (req, res) => res.clearCookie(sessionCookie, sessionCookieOptions(req)).sendStatus(204));
  return router;
}
