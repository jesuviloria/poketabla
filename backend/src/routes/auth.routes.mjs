import bcrypt from 'bcryptjs';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { activeUser } from '../domain/permissions.mjs';
import { userInfo } from '../domain/state-views.mjs';
import { fail } from '../domain/validation.mjs';
import { limit } from '../middlewares/request-limits.mjs';

export function authRoutes(db, secret) {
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
    activeUser(await db.read(), user.id, user.version);
    const token = jwt.sign({ version: user.version }, secret, { algorithm: 'HS256', subject: user.id, expiresIn: '8h' });
    res.json({ token, user: userInfo(user) });
  });
  return router;
}
