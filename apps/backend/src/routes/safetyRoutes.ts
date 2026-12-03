import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { expandParentalConcern } from '@vsavcare/shared';
import { db } from '../db.js';
import { requireParent, requireChild } from '../auth.js';
import { wsHub } from '../wsHub.js';
import { getDeviceForCaller } from '../services/deviceService.js';
import { dispatchParentPush } from '../services/notificationDispatchService.js';

export async function registerSafetyRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/keywords/expand', { preHandler: requireParent }, async (request, reply) => {
    const parsed = z.object({ concern: z.string().min(2).max(120) }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Concern text required' });
    return expandParentalConcern(parsed.data.concern);
  });

  app.post('/api/parent/push-token', { preHandler: requireParent }, async (request, reply) => {
    const parsed = z
      .object({
        platform: z.enum(['android', 'ios', 'web']).default('android'),
        fcmToken: z.string().min(8).max(512),
      })
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO parent_push_tokens (id, user_id, family_id, platform, fcm_token, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(fcm_token) DO UPDATE SET user_id = excluded.user_id, updated_at = excluded.updated_at`
    ).run(crypto.randomUUID(), request.auth!.sub, request.auth!.familyId, parsed.data.platform, parsed.data.fcmToken, nowIso);

    return { ok: true };
  });

  app.get('/api/devices/:deviceId/sos', { preHandler: requireParent }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const dev = getDeviceForCaller(deviceId, request.auth!.familyId, 'parent');
    if (!dev) return reply.code(404).send({ error: 'Device not found' });
    const rows = db.prepare('SELECT * FROM sos_alerts WHERE device_id = ? ORDER BY created_at DESC LIMIT 30').all(deviceId) as any[];
    return {
      alerts: rows.map((r) => ({
        id: r.id,
        deviceId: r.device_id,
        familyId: r.family_id,
        latitude: r.latitude,
        longitude: r.longitude,
        note: r.note,
        audioBase64: r.audio_base64 ?? null,
        audioDurationSeconds: Number(r.audio_duration_seconds ?? 0),
        acknowledged: Boolean(r.acknowledged),
        createdAt: r.created_at,
      })),
    };
  });

  app.post('/api/devices/:deviceId/sos', { preHandler: requireChild }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    if (request.auth!.deviceId !== deviceId) return reply.code(403).send({ error: 'Forbidden' });

    const parsed = z
      .object({
        latitude: z.number().nullable().optional(),
        longitude: z.number().nullable().optional(),
        note: z.string().max(300).default('SOS Emergency triggered by child'),
        audioBase64: z.string().max(4_000_000).nullable().optional(),
        audioDurationSeconds: z.number().int().min(0).max(60).default(0),
      })
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const sos = {
      id,
      deviceId,
      familyId: request.auth!.familyId,
      latitude: parsed.data.latitude ?? null,
      longitude: parsed.data.longitude ?? null,
      note: parsed.data.note,
      audioBase64: parsed.data.audioBase64 ?? null,
      audioDurationSeconds: parsed.data.audioDurationSeconds ?? 0,
      acknowledged: false,
      createdAt,
    };

    db.prepare(
      'INSERT INTO sos_alerts (id, device_id, family_id, latitude, longitude, note, audio_base64, audio_duration_seconds, acknowledged, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)'
    ).run(sos.id, sos.deviceId, sos.familyId, sos.latitude, sos.longitude, sos.note, sos.audioBase64, sos.audioDurationSeconds, sos.createdAt);

    db.prepare('INSERT INTO security_events (id, device_id, event_type, details, severity, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      crypto.randomUUID(),
      deviceId,
      'sos',
      sos.note,
      'critical',
      createdAt
    );

    wsHub.broadcastToFamily(request.auth!.familyId, { type: 'sos_alert', sos }, 'parent');
    await dispatchParentPush({
      familyId: request.auth!.familyId,
      title: 'EMERGENCY SOS ALERT',
      body: sos.note,
      priority: 'high',
      data: { deviceId, sosId: id, type: 'sos_alert' },
    });

    return reply.code(201).send({ sos });
  });

  app.patch('/api/sos/:sosId/ack', { preHandler: requireParent }, async (request, reply) => {
    const { sosId } = request.params as { sosId: string };
    const res = db.prepare('UPDATE sos_alerts SET acknowledged = 1 WHERE id = ? AND family_id = ?').run(sosId, request.auth!.familyId);
    if (Number(res.changes) === 0) return reply.code(404).send({ error: 'SOS alert not found' });
    return { ok: true };
  });

  app.get('/api/devices/:deviceId/security-events', { preHandler: requireParent }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const dev = getDeviceForCaller(deviceId, request.auth!.familyId, 'parent');
    if (!dev) return reply.code(404).send({ error: 'Device not found' });
    const events = db.prepare('SELECT * FROM security_events WHERE device_id = ? ORDER BY created_at DESC LIMIT 80').all(deviceId);
    return { events };
  });

  app.post('/api/devices/:deviceId/security-events', { preHandler: requireChild }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    if (request.auth!.deviceId !== deviceId) return reply.code(403).send({ error: 'Forbidden' });

    const parsed = z
      .object({
        eventType: z.enum([
          'tamper_attempt',
          'safe_mode_boot',
          'package_install_blocked',
          'phishing_blocked',
          'vpn_bypass_attempt',
          'low_battery',
          'device_offline',
          'sos',
        ]),
        details: z.string().min(1).max(400),
        severity: z.enum(['medium', 'high', 'critical']).default('high'),
      })
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const event = { id, deviceId, ...parsed.data, createdAt };

    db.prepare('INSERT INTO security_events (id, device_id, event_type, details, severity, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      id,
      deviceId,
      event.eventType,
      event.details,
      event.severity,
      createdAt
    );

    wsHub.broadcastToFamily(request.auth!.familyId, { type: 'security_event', event }, 'parent');
    await dispatchParentPush({
      familyId: request.auth!.familyId,
      title: `Security Alert: ${event.eventType.replace(/_/g, ' ').toUpperCase()}`,
      body: event.details,
      priority: 'high',
      data: { deviceId, eventId: id, type: event.eventType },
    });

    return reply.code(201).send({ event });
  });
}
