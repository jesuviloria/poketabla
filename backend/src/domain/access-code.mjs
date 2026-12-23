import { randomBytes, timingSafeEqual } from 'node:crypto';

export const newCode = () => randomBytes(8).toString('hex').toUpperCase();
export const sameCode = (input, code) => {
  const a = Buffer.from(typeof input === 'string' ? input.trim().toUpperCase() : '');
  const b = Buffer.from(code);
  return a.length === b.length && timingSafeEqual(a, b);
};
