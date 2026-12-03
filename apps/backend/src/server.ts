import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { z } from 'zod';
import {
  expandParentalConcern,
  getPlatformCapabilities,
  evaluateUrlAccess,
  type ChildDevice,
  type ChildPlatform,
  type DevicePolicy,
  type InstantBlockMode,
} from '@vsavcare/shared';
import { db, initDatabase, createDefaultPolicy, runTtlPurge } from './db.js';
import { hashPassword, verifyPassword, signAuthToken, requireAuth, requireParent, requireChild } from './auth.js';
import { wsHub } from './wsHub.js';
import { haversineDistanceMeters } from './geofenceMath.js';
import { seedDemoFamilyIfEmpty } from './demoSeed.js';

initDatabase();
seedDemoFamilyIfEmpty();

const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || '::';

const app = Fastify({ logger: true });

await app.register(cors, { origin: true, credentials: true });
await app.register(websocket);

// Background TTL enforcement every 60s (48h notifications, 30d usage/location/web)
const ttlTimer = setInterval(() => {
  runTtlPurge();
}, 60_000);
ttlTimer.unref();

// WebSocket Control & WebRTC Signaling endpoint
app.get('/ws', { websocket: true }, (socket) => {
  wsHub.registerSocket(socket);
});

app.get('/api/health', async () => ({
  status: 'ok',
  service: 'vsavcare-cloud-control-plane',
  timestamp: new Date().toISOString(),
}));

app.get('/api/downloads/:filename', async (request, reply) => {
  const { filename } = request.params as { filename: string };
  const apkDir = path.resolve(import.meta.dirname, '../../../dist-apks');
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

// ---------- AUTH & COMPLIANCE ----------
const registerSchema = z.object({
  familyName: z.string().min(2).max(80),
  parentName: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(8),
  jurisdiction: z.enum(['US_COPPA', 'EU_GDPR_K', 'UK_AADC', 'GLOBAL']).default('US_COPPA'),
  verifiableConsentMethod: z.enum(['email_otp_ack', 'payment_card_microcheck', 'signed_guardian_attestation']).default('signed_guardian_attestation'),
  childAgeBracket: z.enum(['under_13', '13_to_15', '16_to_17']).default('13_to_15'),
});

app.post('/api/auth/register', async (request, reply) => {
  const parsed = registerSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

  const { familyName, parentName, email, password, jurisdiction, verifiableConsentMethod, childAgeBracket } = parsed.data;
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
  if (existing) return reply.code(409).send({ error: 'Email already registered' });

  const nowIso = new Date().toISOString();
  const familyId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const adminCode = String(crypto.randomInt(100000, 999999));

  db.prepare('INSERT INTO families (id, name, admin_code, created_at) VALUES (?, ?, ?, ?)').run(
    familyId,
    familyName,
    adminCode,
    nowIso
  );

  db.prepare('INSERT INTO users (id, family_id, email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    userId,
    familyId,
    email.toLowerCase(),
    parentName,
    'parent',
    hashPassword(password),
    nowIso
  );

  db.prepare(
    'INSERT INTO compliance_consents (id, family_id, parent_email, jurisdiction, verifiable_consent_method, child_age_bracket, retention_days_usage, retention_hours_notifications, consented_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), familyId, email.toLowerCase(), jurisdiction, verifiableConsentMethod, childAgeBracket, 30, 48, nowIso);

  const token = await signAuthToken({
    sub: userId,
    familyId,
    role: 'parent',
    name: parentName,
    email: email.toLowerCase(),
  });

  return reply.code(201).send({
    token,
    user: { id: userId, familyId, name: parentName, email: email.toLowerCase(), role: 'parent' },
  });
});

app.post('/api/auth/login', async (request, reply) => {
  const parsed = z.object({ email: z.string().email(), password: z.string() }).safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: 'Invalid credentials payload' });

  const user = db
    .prepare('SELECT id, family_id, email, name, role, password_hash FROM users WHERE email = ?')
    .get(parsed.data.email.toLowerCase()) as
    | { id: string; family_id: string; email: string; name: string; role: 'parent' | 'child'; password_hash: string }
    | undefined;

  if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
    return reply.code(401).send({ error: 'Invalid email or password' });
  }

  const token = await signAuthToken({
    sub: user.id,
    familyId: user.family_id,
    role: user.role,
    name: user.name,
    email: user.email,
  });

  return {
    token,
    user: { id: user.id, familyId: user.family_id, name: user.name, email: user.email, role: user.role },
  };
});

app.post('/api/demo/seed', async () => seedDemoFamilyIfEmpty());

app.get('/api/family', { preHandler: requireParent }, async (request) => {
  const familyId = request.auth!.familyId;
  const family = db.prepare('SELECT id, name, admin_code, created_at FROM families WHERE id = ?').get(familyId) as {
    id: string;
    name: string;
    admin_code: string;
    created_at: string;
  };
  const consents = db.prepare('SELECT * FROM compliance_consents WHERE family_id = ?').all(familyId);
  return { family, consents };
});

// ---------- PAIRING (9-DIGIT CODE & QR) ----------
app.post('/api/pairing/codes', { preHandler: requireParent }, async (request) => {
  const code = String(crypto.randomInt(100_000_000, 999_999_999)); // 9-digit binding code
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  db.prepare('INSERT INTO pairing_codes (code, family_id, created_by_user_id, expires_at) VALUES (?, ?, ?, ?)').run(
    code,
    request.auth!.familyId,
    request.auth!.sub,
    expiresAt
  );

  return {
    code,
    expiresAt,
    qrPayload: JSON.stringify({ service: 'vsavcare', code, expiresAt }),
  };
});

const bindSchema = z.object({
  code: z.string().regex(/^\d{9}$/),
  deviceName: z.string().min(1).max(80),
  platform: z.enum(['android', 'ios']),
  osVersion: z.string().default('Unknown'),
  agentVersion: z.string().default('1.0.0'),
});

app.post('/api/pairing/bind', async (request, reply) => {
  const parsed = bindSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

  const { code, deviceName, platform, osVersion, agentVersion } = parsed.data;
  const row = db
    .prepare('SELECT code, family_id, expires_at, used_at FROM pairing_codes WHERE code = ?')
    .get(code) as { code: string; family_id: string; expires_at: string; used_at: string | null } | undefined;

  if (!row || row.used_at || new Date(row.expires_at) <= new Date()) {
    return reply.code(400).send({ error: 'Pairing code is invalid, expired, or already used' });
  }

  const nowIso = new Date().toISOString();
  const deviceId = crypto.randomUUID();

  db.prepare('UPDATE pairing_codes SET used_at = ? WHERE code = ?').run(nowIso, code);

  db.prepare(
    'INSERT INTO child_devices (id, family_id, name, platform, os_version, agent_version, is_online, battery_level, is_supervised, accessibility_enabled, vpn_filter_enabled, last_seen_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(deviceId, row.family_id, deviceName, platform, osVersion, agentVersion, 1, 100, 0, 0, 0, nowIso, nowIso);

  const policy = createDefaultPolicy(deviceId, platform);
  db.prepare('INSERT INTO device_policies (device_id, version, policy_json, updated_at) VALUES (?, ?, ?, ?)').run(
    deviceId,
    policy.version,
    JSON.stringify(policy),
    nowIso
  );

  const token = await signAuthToken({
    sub: deviceId,
    familyId: row.family_id,
    role: 'child',
    deviceId,
    name: deviceName,
  });

  const device = mapDeviceRow(db.prepare('SELECT * FROM child_devices WHERE id = ?').get(deviceId) as Record<string, unknown>);
  return reply.code(201).send({ token, device, policy });
});

// ---------- DEVICES & POLICIES ----------
function mapDeviceRow(r: Record<string, unknown>): ChildDevice {
  const platform = r.platform as ChildPlatform;
  return {
    id: String(r.id),
    familyId: String(r.family_id),
    name: String(r.name),
    platform,
    osVersion: String(r.os_version),
    agentVersion: String(r.agent_version),
    isOnline: Boolean(r.is_online),
    batteryLevel: Number(r.battery_level),
    isSupervised: Boolean(r.is_supervised),
    accessibilityEnabled: Boolean(r.accessibility_enabled),
    vpnFilterEnabled: Boolean(r.vpn_filter_enabled),
    lastSeenAt: String(r.last_seen_at),
    createdAt: String(r.created_at),
    capabilities: getPlatformCapabilities(platform),
  };
}

function getDeviceForCaller(deviceId: string, familyId: string, role: string, callerDeviceId?: string) {
  const row = db
    .prepare('SELECT * FROM child_devices WHERE id = ? AND family_id = ?')
    .get(deviceId, familyId) as Record<string, unknown> | undefined;
  if (!row) return null;
  if (role === 'child' && callerDeviceId !== deviceId) return null;
  return mapDeviceRow(row);
}

function getParsedPolicy(deviceId: string): DevicePolicy | null {
  const row = db.prepare('SELECT policy_json FROM device_policies WHERE device_id = ?').get(deviceId) as { policy_json: string } | undefined;
  if (!row) return null;
  const policy = JSON.parse(row.policy_json) as DevicePolicy;
  if (policy.instantBlockMode !== 'none' && policy.instantBlockExpiresAt && new Date(policy.instantBlockExpiresAt) <= new Date()) {
    policy.instantBlockMode = 'none';
    policy.instantBlockExpiresAt = null;
    policy.version += 1;
    policy.updatedAt = new Date().toISOString();
    db.prepare('UPDATE device_policies SET version = ?, policy_json = ?, updated_at = ? WHERE device_id = ?').run(
      policy.version,
      JSON.stringify(policy),
      policy.updatedAt,
      deviceId
    );
  }
  return policy;
}

app.get('/api/devices', { preHandler: requireAuth }, async (request) => {
  const rows = db.prepare('SELECT * FROM child_devices WHERE family_id = ? ORDER BY created_at ASC').all(request.auth!.familyId) as Record<
    string,
    unknown
  >[];
  return { devices: rows.map(mapDeviceRow) };
});

app.delete('/api/devices/:deviceId', { preHandler: requireParent }, async (request, reply) => {
  const { deviceId } = request.params as { deviceId: string };
  const res = db
    .prepare('DELETE FROM child_devices WHERE id = ? AND family_id = ?')
    .run(deviceId, request.auth!.familyId);
  if (Number(res.changes) === 0) return reply.code(404).send({ error: 'Device not found' });
  return { deleted: true, deviceId };
});

app.patch('/api/devices/:deviceId/status', { preHandler: requireChild }, async (request, reply) => {
  const { deviceId } = request.params as { deviceId: string };
  if (request.auth!.deviceId !== deviceId) return reply.code(403).send({ error: 'Cannot update another device' });

  const parsed = z
    .object({
      batteryLevel: z.number().int().min(0).max(100).optional(),
      isSupervised: z.boolean().optional(),
      accessibilityEnabled: z.boolean().optional(),
      vpnFilterEnabled: z.boolean().optional(),
    })
    .safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

  const current = getDeviceForCaller(deviceId, request.auth!.familyId, 'child', deviceId);
  if (!current) return reply.code(404).send({ error: 'Device not found' });

  const battery = parsed.data.batteryLevel ?? current.batteryLevel;
  const sup = parsed.data.isSupervised ?? current.isSupervised;
  const acc = parsed.data.accessibilityEnabled ?? current.accessibilityEnabled;
  const vpn = parsed.data.vpnFilterEnabled ?? current.vpnFilterEnabled;
  const nowIso = new Date().toISOString();

  db.prepare(
    'UPDATE child_devices SET is_online = 1, battery_level = ?, is_supervised = ?, accessibility_enabled = ?, vpn_filter_enabled = ?, last_seen_at = ? WHERE id = ?'
  ).run(battery, sup ? 1 : 0, acc ? 1 : 0, vpn ? 1 : 0, nowIso, deviceId);

  wsHub.broadcastToFamily(request.auth!.familyId, {
    type: 'device_status',
    deviceId,
    isOnline: true,
    batteryLevel: battery,
  });

  return { ok: true };
});

app.get('/api/devices/:deviceId/policy', { preHandler: requireAuth }, async (request, reply) => {
  const { deviceId } = request.params as { deviceId: string };
  const dev = getDeviceForCaller(deviceId, request.auth!.familyId, request.auth!.role, request.auth!.deviceId);
  if (!dev) return reply.code(404).send({ error: 'Device not found' });
  const policy = getParsedPolicy(deviceId);
  return { policy };
});

app.put('/api/devices/:deviceId/policy', { preHandler: requireParent }, async (request, reply) => {
  const { deviceId } = request.params as { deviceId: string };
  const dev = getDeviceForCaller(deviceId, request.auth!.familyId, 'parent');
  if (!dev) return reply.code(404).send({ error: 'Device not found' });

  const current = getParsedPolicy(deviceId);
  if (!current) return reply.code(404).send({ error: 'Policy not found' });

  const incoming = request.body as Partial<DevicePolicy>;
  const updated: DevicePolicy = {
    ...current,
    ...incoming,
    deviceId,
    version: current.version + 1,
    updatedAt: new Date().toISOString(),
  };

  db.prepare('UPDATE device_policies SET version = ?, policy_json = ?, updated_at = ? WHERE device_id = ?').run(
    updated.version,
    JSON.stringify(updated),
    updated.updatedAt,
    deviceId
  );

  wsHub.broadcastToFamily(request.auth!.familyId, {
    type: 'policy_updated',
    deviceId,
    policy: updated,
  });

  return { policy: updated };
});

app.post('/api/devices/:deviceId/instant-block', { preHandler: requireParent }, async (request, reply) => {
  const { deviceId } = request.params as { deviceId: string };
  const dev = getDeviceForCaller(deviceId, request.auth!.familyId, 'parent');
  if (!dev) return reply.code(404).send({ error: 'Device not found' });

  const parsed = z.object({ mode: z.enum(['none', '1h', '2h', 'until_midnight', 'manual']) }).safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: 'Invalid instant block mode' });

  const policy = getParsedPolicy(deviceId)!;
  const now = new Date();
  let expiresAt: string | null = null;
  const mode: InstantBlockMode = parsed.data.mode;

  if (mode === '1h') expiresAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  else if (mode === '2h') expiresAt = new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();
  else if (mode === 'until_midnight') {
    const midnight = new Date(now);
    midnight.setHours(23, 59, 59, 999);
    expiresAt = midnight.toISOString();
  }

  policy.instantBlockMode = mode;
  policy.instantBlockExpiresAt = expiresAt;
  policy.version += 1;
  policy.updatedAt = now.toISOString();

  db.prepare('UPDATE device_policies SET version = ?, policy_json = ?, updated_at = ? WHERE device_id = ?').run(
    policy.version,
    JSON.stringify(policy),
    policy.updatedAt,
    deviceId
  );

  wsHub.broadcastToFamily(request.auth!.familyId, { type: 'policy_updated', deviceId, policy });
  wsHub.sendToDevice(deviceId, {
    type: 'command',
    deviceId,
    command: mode === 'none' ? 'release_block' : 'instant_block',
    payload: { mode, expiresAt },
  });

  return { policy };
});

app.post('/api/devices/:deviceId/command', { preHandler: requireParent }, async (request, reply) => {
  const { deviceId } = request.params as { deviceId: string };
  const dev = getDeviceForCaller(deviceId, request.auth!.familyId, 'parent');
  if (!dev) return reply.code(404).send({ error: 'Device not found' });

  const parsed = z
    .object({
      command: z.enum(['sync_now', 'start_stream', 'stop_stream', 'toggle_flashlight']),
      payload: z.record(z.unknown()).optional(),
    })
    .safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

  const { command, payload } = parsed.data;
  if ((command === 'start_stream' || command === 'stop_stream' || command === 'toggle_flashlight') && dev.platform !== 'android') {
    return reply.code(400).send({
      error: 'Live Screen Mirroring, Remote Camera, and One-Way Audio are exclusively available on Android child devices due to iOS system restrictions.',
    });
  }

  wsHub.sendToDevice(deviceId, { type: 'command', deviceId, command, payload });
  return { dispatched: true, command };
});

app.get('/api/rtc/ice-servers', { preHandler: requireAuth }, async () => ({
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
}));

app.post('/api/keywords/expand', { preHandler: requireParent }, async (request, reply) => {
  const parsed = z.object({ concern: z.string().min(2).max(120) }).safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: 'Concern text required' });
  return expandParentalConcern(parsed.data.concern);
});

// ---------- TELEMETRY: USAGE, NOTIFICATIONS (48h TTL), ALERTS, WEB VISITS ----------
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
  const expiresAt = new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString(); // Strict 48h TTL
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

// ---------- PHYSICAL SAFETY: LOCATION, GEOFENCES, DRIVING ----------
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

  // Evaluate geofences for arrival/departure alerts & Android area-triggered downtime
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

// ---------- COORDINATION: UNLOCK REQUESTS & FAMILY CHAT ----------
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
      db.prepare('UPDATE device_policies SET version = ?, policy_json = ?, updated_at = ? WHERE device_id = ?').run(
        policy.version,
        JSON.stringify(policy),
        resolvedAt,
        row.device_id
      );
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

// ---------- ADVANCED KID SECURITY: SOS PANIC & ANTI-TAMPER EVENTS ----------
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
    acknowledged: false,
    createdAt,
  };

  db.prepare(
    'INSERT INTO sos_alerts (id, device_id, family_id, latitude, longitude, note, acknowledged, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
  ).run(sos.id, sos.deviceId, sos.familyId, sos.latitude, sos.longitude, sos.note, sos.createdAt);

  // Also record as critical security event & broadcast to Family Chat + WS
  db.prepare('INSERT INTO security_events (id, device_id, event_type, details, severity, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    crypto.randomUUID(),
    deviceId,
    'sos',
    sos.note,
    'critical',
    createdAt
  );

  wsHub.broadcastToFamily(request.auth!.familyId, { type: 'sos_alert', sos }, 'parent');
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
      eventType: z.enum(['tamper_attempt', 'package_install_blocked', 'phishing_blocked', 'vpn_bypass_attempt', 'sos']),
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
  return reply.code(201).send({ event });
});

app.listen({ port: PORT, host: HOST }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
