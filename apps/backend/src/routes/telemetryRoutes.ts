import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { evaluateUrlAccess } from '@vsavcare/shared';
import { db } from '../db.js';
import { requireAuth, requireParent, requireChild } from '../auth.js';
import { wsHub } from '../wsHub.js';
import { haversineDistanceMeters } from '../geofenceMath.js';
import { getDeviceForCaller, getParsedPolicy } from '../services/deviceService.js';
import { dispatchParentPush } from '../services/notificationDispatchService.js';

export async function registerTelemetryRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/devices/:deviceId/usage', { preHandler: requireAuth }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const dev = getDeviceForCaller(deviceId, request.auth!.familyId, request.auth!.role, request.auth!.deviceId);
    if (!dev) return reply.code(404).send({ error: 'Device not found' });
    const records = db.prepare('SELECT * FROM app_usage WHERE device_id = ? ORDER BY date DESC, screen_time_minutes DESC').all(deviceId);
    return { records };
  });

  app.post('/api/devices/:deviceId/usage', { preHandler: requireChild }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    if (request.auth!.deviceId !== deviceId) return reply.code(403).send({ error: 'Forbidden' });

    const parsed = z
      .object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        entries: z.array(
          z.object({
            packageName: z.string(),
            appName: z.string(),
            screenTimeMinutes: z.number().int().min(0),
            notificationCount: z.number().int().min(0).default(0),
            cellularDataMb: z.number().min(0).default(0),
          })
        ),
      })
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const nowIso = new Date().toISOString();
    const stmt = db.prepare(
      `INSERT INTO app_usage (id, device_id, date, package_name, app_name, screen_time_minutes, notification_count, cellular_data_mb, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(device_id, date, package_name) DO UPDATE SET
         screen_time_minutes = excluded.screen_time_minutes,
         notification_count = excluded.notification_count,
         cellular_data_mb = excluded.cellular_data_mb,
         recorded_at = excluded.recorded_at`
    );

    for (const e of parsed.data.entries) {
      stmt.run(crypto.randomUUID(), deviceId, parsed.data.date, e.packageName, e.appName, e.screenTimeMinutes, e.notificationCount, e.cellularDataMb, nowIso);
    }
    return { ok: true, count: parsed.data.entries.length };
  });

  app.get('/api/devices/:deviceId/notifications', { preHandler: requireParent }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const dev = getDeviceForCaller(deviceId, request.auth!.familyId, 'parent');
    if (!dev) return reply.code(404).send({ error: 'Device not found' });

    const nowIso = new Date().toISOString();
    const notifications = db
      .prepare('SELECT * FROM notifications_sync WHERE device_id = ? AND expires_at > ? ORDER BY created_at DESC LIMIT 100')
      .all(deviceId, nowIso);
    return { notifications };
  });

  app.post('/api/devices/:deviceId/notifications', { preHandler: requireChild }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const dev = getDeviceForCaller(deviceId, request.auth!.familyId, 'child', request.auth!.deviceId);
    if (!dev) return reply.code(403).send({ error: 'Forbidden' });
    if (dev.platform !== 'android') return reply.code(400).send({ error: 'Notification sync is Android-only' });

    const parsed = z
      .object({
        appPackage: z.string(),
        appName: z.string(),
        title: z.string(),
        body: z.string(),
      })
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const now = new Date();
    const createdAt = now.toISOString();
    const expiresAt = new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString();
    const id = crypto.randomUUID();

    db.prepare(
      'INSERT INTO notifications_sync (id, device_id, app_package, app_name, title, body, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, deviceId, parsed.data.appPackage, parsed.data.appName, parsed.data.title, parsed.data.body, createdAt, expiresAt);

    return reply.code(201).send({ id, createdAt, expiresAt });
  });

  app.get('/api/devices/:deviceId/alerts', { preHandler: requireParent }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const dev = getDeviceForCaller(deviceId, request.auth!.familyId, 'parent');
    if (!dev) return reply.code(404).send({ error: 'Device not found' });
    const alerts = db.prepare('SELECT * FROM keyword_alerts WHERE device_id = ? ORDER BY created_at DESC LIMIT 100').all(deviceId);
    return { alerts };
  });

  app.post('/api/devices/:deviceId/alerts', { preHandler: requireChild }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    if (request.auth!.deviceId !== deviceId) return reply.code(403).send({ error: 'Forbidden' });

    const parsed = z
      .object({
        sourceType: z.enum(['social', 'ai_chat', 'sms', 'youtube', 'image']),
        appPackage: z.string(),
        appName: z.string(),
        riskCategory: z.string(),
        matchedKeyword: z.string(),
        excerptRedacted: z.string(),
        severity: z.enum(['low', 'medium', 'high', 'critical']),
        screenshotBase64: z.string().nullable().optional(),
      })
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const d = parsed.data;

    db.prepare(
      'INSERT INTO keyword_alerts (id, device_id, source_type, app_package, app_name, risk_category, matched_keyword, excerpt_redacted, severity, screenshot_base64, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, deviceId, d.sourceType, d.appPackage, d.appName, d.riskCategory, d.matchedKeyword, d.excerptRedacted, d.severity, d.screenshotBase64 ?? null, createdAt);

    const alert = {
      id,
      deviceId,
      sourceType: d.sourceType,
      appPackage: d.appPackage,
      appName: d.appName,
      riskCategory: d.riskCategory as any,
      matchedKeyword: d.matchedKeyword,
      excerptRedacted: d.excerptRedacted,
      severity: d.severity,
      screenshotBase64: d.screenshotBase64 ?? null,
      createdAt,
    };

    wsHub.broadcastToFamily(request.auth!.familyId, { type: 'alert_created', alert }, 'parent');
    if (d.severity === 'critical' || d.severity === 'high') {
      await dispatchParentPush({
        familyId: request.auth!.familyId,
        title: `Safety Alert (${d.appName})`,
        body: `Matched "${d.matchedKeyword}" (${d.riskCategory})`,
        priority: 'high',
        data: { deviceId, alertId: id, type: 'keyword_alert' },
      });
    }
    return reply.code(201).send({ alert });
  });

  app.get('/api/devices/:deviceId/web-visits', { preHandler: requireParent }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const dev = getDeviceForCaller(deviceId, request.auth!.familyId, 'parent');
    if (!dev) return reply.code(404).send({ error: 'Device not found' });
    const logs = db.prepare('SELECT * FROM web_visits WHERE device_id = ? ORDER BY visited_at DESC LIMIT 100').all(deviceId);
    return { logs };
  });

  app.post('/api/devices/:deviceId/web-visits', { preHandler: requireChild }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    if (request.auth!.deviceId !== deviceId) return reply.code(403).send({ error: 'Forbidden' });

    const parsed = z.object({ url: z.string().min(1) }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'URL required' });

    const policy = getParsedPolicy(deviceId)!;
    const verdict = evaluateUrlAccess(
      parsed.data.url,
      policy.webFilterMode,
      policy.blockedCategories,
      policy.webBlacklist,
      policy.webWhitelist
    );

    const id = crypto.randomUUID();
    const visitedAt = new Date().toISOString();
    db.prepare('INSERT INTO web_visits (id, device_id, url, domain, category, action, visited_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      id,
      deviceId,
      parsed.data.url,
      verdict.domain,
      verdict.category,
      verdict.action,
      visitedAt
    );

    return reply.code(201).send({ id, visitedAt, ...verdict });
  });

  app.get('/api/devices/:deviceId/locations', { preHandler: requireParent }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const dev = getDeviceForCaller(deviceId, request.auth!.familyId, 'parent');
    if (!dev) return reply.code(404).send({ error: 'Device not found' });
    const points = db.prepare('SELECT * FROM location_points WHERE device_id = ? ORDER BY recorded_at DESC LIMIT 200').all(deviceId);
    return { points };
  });

  app.post('/api/devices/:deviceId/locations', { preHandler: requireChild }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const dev = getDeviceForCaller(deviceId, request.auth!.familyId, 'child', request.auth!.deviceId);
    if (!dev) return reply.code(403).send({ error: 'Forbidden' });

    const parsed = z
      .object({
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        accuracyMeters: z.number().min(0).default(10),
        speedKmh: z.number().min(0).default(0),
      })
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const recordedAt = new Date().toISOString();
    const id = crypto.randomUUID();
    const { latitude, longitude, accuracyMeters, speedKmh } = parsed.data;

    db.prepare(
      'INSERT INTO location_points (id, device_id, latitude, longitude, accuracy_meters, speed_kmh, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, deviceId, latitude, longitude, accuracyMeters, speedKmh, recordedAt);

    const zones = db.prepare('SELECT * FROM geofences WHERE device_id = ?').all(deviceId) as any[];
    const transitions: { zoneName: string; transition: 'enter' | 'exit' }[] = [];

    for (const zRow of zones) {
      const dist = haversineDistanceMeters(latitude, longitude, Number(zRow.latitude), Number(zRow.longitude));
      const isInside = dist <= Number(zRow.radius_meters) ? 1 : 0;
      if (zRow.last_inside_state !== null && zRow.last_inside_state !== isInside) {
        const transition = isInside === 1 ? 'enter' : 'exit';
        if ((transition === 'enter' && zRow.alert_on_enter) || (transition === 'exit' && zRow.alert_on_exit)) {
          transitions.push({ zoneName: zRow.name, transition });
          wsHub.broadcastToFamily(
            request.auth!.familyId,
            { type: 'geofence_alert', deviceId, zoneName: zRow.name, transition, recordedAt },
            'parent'
          );
        }
      }
      db.prepare('UPDATE geofences SET last_inside_state = ? WHERE id = ?').run(isInside, zRow.id);
    }

    return reply.code(201).send({ id, recordedAt, transitions });
  });

  app.get('/api/devices/:deviceId/geofences', { preHandler: requireAuth }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const dev = getDeviceForCaller(deviceId, request.auth!.familyId, request.auth!.role, request.auth!.deviceId);
    if (!dev) return reply.code(404).send({ error: 'Device not found' });
    const zones = db.prepare('SELECT * FROM geofences WHERE device_id = ?').all(deviceId);
    return { zones };
  });

  app.post('/api/devices/:deviceId/geofences', { preHandler: requireParent }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const dev = getDeviceForCaller(deviceId, request.auth!.familyId, 'parent');
    if (!dev) return reply.code(404).send({ error: 'Device not found' });

    const parsed = z
      .object({
        name: z.string().min(1).max(60),
        zoneType: z.enum(['safe', 'restricted']).default('safe'),
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        radiusMeters: z.number().min(50).max(10000).default(100),
        alertOnEnter: z.boolean().default(true),
        alertOnExit: z.boolean().default(true),
        triggerDowntimeOnEnter: z.boolean().default(false),
      })
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const id = crypto.randomUUID();
    const d = parsed.data;
    const triggerDowntime = dev.platform === 'android' && d.triggerDowntimeOnEnter ? 1 : 0;

    db.prepare(
      'INSERT INTO geofences (id, family_id, device_id, name, zone_type, latitude, longitude, radius_meters, alert_on_enter, alert_on_exit, trigger_downtime_on_enter) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, request.auth!.familyId, deviceId, d.name, d.zoneType, d.latitude, d.longitude, d.radiusMeters, d.alertOnEnter ? 1 : 0, d.alertOnExit ? 1 : 0, triggerDowntime);

    return reply.code(201).send({ id, ...d, triggerDowntimeOnEnter: Boolean(triggerDowntime) });
  });

  app.delete('/api/devices/:deviceId/geofences/:zoneId', { preHandler: requireParent }, async (request) => {
    const { deviceId, zoneId } = request.params as { deviceId: string; zoneId: string };
    db.prepare('DELETE FROM geofences WHERE id = ? AND device_id = ? AND family_id = ?').run(zoneId, deviceId, request.auth!.familyId);
    return { deleted: true };
  });

  app.get('/api/devices/:deviceId/driving-trips', { preHandler: requireParent }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const dev = getDeviceForCaller(deviceId, request.auth!.familyId, 'parent');
    if (!dev) return reply.code(404).send({ error: 'Device not found' });
    const trips = db.prepare('SELECT * FROM driving_trips WHERE device_id = ? ORDER BY ended_at DESC LIMIT 50').all(deviceId);
    return { trips };
  });

  app.post('/api/devices/:deviceId/driving-trips', { preHandler: requireChild }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    if (request.auth!.deviceId !== deviceId) return reply.code(403).send({ error: 'Forbidden' });

    const parsed = z
      .object({
        startedAt: z.string(),
        endedAt: z.string(),
        distanceKm: z.number().min(0),
        maxSpeedKmh: z.number().min(0),
        speedingEvents: z.number().int().min(0).default(0),
        hardBrakingEvents: z.number().int().min(0).default(0),
        rapidAccelerationEvents: z.number().int().min(0).default(0),
      })
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const id = crypto.randomUUID();
    const d = parsed.data;
    db.prepare(
      'INSERT INTO driving_trips (id, device_id, started_at, ended_at, distance_km, max_speed_kmh, speeding_events, hard_braking_events, rapid_acceleration_events) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, deviceId, d.startedAt, d.endedAt, d.distanceKm, d.maxSpeedKmh, d.speedingEvents, d.hardBrakingEvents, d.rapidAccelerationEvents);

    return reply.code(201).send({ id, ...d });
  });
}
