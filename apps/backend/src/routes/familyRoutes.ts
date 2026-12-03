import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db, runTtlPurge } from '../db.js';
import { requireAuth, requireParent, requireChild } from '../auth.js';
import { wsHub } from '../wsHub.js';
import { getParsedPolicy, savePolicy } from '../services/deviceService.js';
import { dispatchParentPush } from '../services/notificationDispatchService.js';

export async function registerFamilyRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/downloads/:filename', async (request, reply) => {
    const { filename } = request.params as { filename: string };
    const apkDir = path.resolve(import.meta.dirname, '../../../../dist-apks');
    const allowed: Record<string, string> = {
      'vsavcare-kids.apk': path.join(apkDir, 'vsavcare-kids.apk'),
      'vsavcare-parent.apk': path.join(apkDir, 'vsavcare-parent.apk'),
    };
    const target = allowed[filename];
    if (!target || !fs.existsSync(target)) {
      return reply.code(404).send({ error: 'APK not built yet' });
    }
    const stat = fs.statSync(target);
    reply.header('Content-Type', 'application/vnd.android.package-archive');
    reply.header('Content-Length', stat.size);
    reply.header('Content-Disposition', `attachment; filename="${filename}"`);
    return reply.send(fs.createReadStream(target));
  });

  app.get('/api/unlock-requests', { preHandler: requireAuth }, async (request) => {
    const requests = db
      .prepare('SELECT * FROM unlock_requests WHERE family_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(request.auth!.familyId);
    return { requests };
  });

  app.post('/api/devices/:deviceId/unlock-requests', { preHandler: requireChild }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    if (request.auth!.deviceId !== deviceId) return reply.code(403).send({ error: 'Forbidden' });

    const parsed = z
      .object({
        packageName: z.string(),
        appName: z.string(),
        reason: z.string().min(1).max(300),
        requestedMinutes: z.number().int().min(5).max(240),
      })
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const d = parsed.data;
    db.prepare(
      'INSERT INTO unlock_requests (id, device_id, family_id, package_name, app_name, reason, requested_minutes, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, deviceId, request.auth!.familyId, d.packageName, d.appName, d.reason, d.requestedMinutes, 'pending', createdAt);

    const unlockReq = { id, deviceId, familyId: request.auth!.familyId, ...d, status: 'pending' as const, createdAt, resolvedAt: null };
    wsHub.broadcastToFamily(request.auth!.familyId, { type: 'unlock_request', request: unlockReq }, 'parent');
    await dispatchParentPush({
      familyId: request.auth!.familyId,
      title: `Time Request: ${d.appName}`,
      body: `Child requested +${d.requestedMinutes}m: ${d.reason}`,
      priority: 'high',
      data: { deviceId, requestId: id, type: 'unlock_request' },
    });
    return reply.code(201).send({ request: unlockReq });
  });

  app.patch('/api/unlock-requests/:requestId', { preHandler: requireParent }, async (request, reply) => {
    const { requestId } = request.params as { requestId: string };
    const parsed = z.object({ status: z.enum(['approved', 'denied']) }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Status must be approved or denied' });

    const row = db
      .prepare('SELECT * FROM unlock_requests WHERE id = ? AND family_id = ?')
      .get(requestId, request.auth!.familyId) as any;
    if (!row) return reply.code(404).send({ error: 'Request not found' });

    const resolvedAt = new Date().toISOString();
    db.prepare('UPDATE unlock_requests SET status = ?, resolved_at = ? WHERE id = ?').run(parsed.data.status, resolvedAt, requestId);

    if (parsed.data.status === 'approved') {
      const policy = getParsedPolicy(row.device_id);
      if (policy) {
        const existingLimit = policy.appLimits.find((a) => a.packageName === row.package_name);
        if (existingLimit) {
          existingLimit.dailyLimitMinutes += Number(row.requested_minutes);
        } else {
          policy.appLimits.push({
            packageName: row.package_name,
            appName: row.app_name,
            dailyLimitMinutes: Number(row.requested_minutes),
            alwaysAllowed: false,
            usedTodayMinutes: 0,
          });
        }
        if (policy.instantBlockMode !== 'none') {
          policy.instantBlockMode = 'none';
          policy.instantBlockExpiresAt = null;
        }
        policy.version += 1;
        policy.updatedAt = resolvedAt;
        savePolicy(row.device_id, policy);
        wsHub.broadcastToFamily(request.auth!.familyId, { type: 'policy_updated', deviceId: row.device_id, policy });
      }
    }

    return { ok: true, status: parsed.data.status, resolvedAt };
  });

  app.get('/api/chat', { preHandler: requireAuth }, async (request) => {
    const messages = db
      .prepare('SELECT * FROM family_chat WHERE family_id = ? ORDER BY created_at ASC LIMIT 100')
      .all(request.auth!.familyId);
    return { messages };
  });

  app.post('/api/chat', { preHandler: requireAuth }, async (request, reply) => {
    const parsed = z
      .object({
        messageType: z.enum(['text', 'audio', 'photo', 'system']).default('text'),
        content: z.string().min(1).max(2000),
      })
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const msg = {
      id,
      familyId: request.auth!.familyId,
      senderRole: request.auth!.role,
      senderName: request.auth!.name,
      messageType: parsed.data.messageType,
      content: parsed.data.content,
      createdAt,
    };

    db.prepare(
      'INSERT INTO family_chat (id, family_id, sender_role, sender_name, message_type, content, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(msg.id, msg.familyId, msg.senderRole, msg.senderName, msg.messageType, msg.content, msg.createdAt);

    wsHub.broadcastToFamily(request.auth!.familyId, { type: 'chat_message', message: msg });
    return reply.code(201).send({ message: msg });
  });

  app.post('/api/compliance/purge', { preHandler: requireParent }, async () => {
    const result = runTtlPurge();
    return { purged: result, ranAt: new Date().toISOString() };
  });
}
