import { randomUUID } from 'node:crypto';

export function recordAudit(draft, req, actor, action, targetType, targetId, details = {}) {
  (draft.auditLogs ??= []).push({
    id: randomUUID(), createdAt: new Date().toISOString(), actorUserId: actor.id, actorEmail: actor.email,
    action, targetType, targetId, ip: req.ip ?? null, details
  });
}
