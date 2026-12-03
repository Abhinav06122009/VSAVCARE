import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { DevicePolicy, InstantBlockMode } from '@vsavcare/shared';
import { db, createDefaultPolicy } from '../db.js';
import { signAuthToken, requireAuth, requireParent, requireChild } from '../auth.js';
import { wsHub } from '../wsHub.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import {
  mapDeviceRow,
  getDeviceForCaller,
  getParsedPolicy,
  savePolicy,
  recordLowBatteryIfNeeded,
} from '../services/deviceService.js';
import { buildWeeklyReport } from '../services/reportService.js';

const pairLimiter = createRateLimiter(25, 60_000);

const bindSchema = z.object({
  code: z.string().regex(/^\d{9}$/),
  deviceName: z.string().min(1).max(80),
  platform: z.enum(['android', 'ios']),
  osVersion: z.string().default('Unknown'),
  agentVersion: z.string().default('1.0.0'),
});

const policyUpdateSchema = z.object({
  totalDailyLimitMinutes: z.number().int().min(0).max(1440).nullable().optional(),
  autoBlockNewApps: z.boolean().optional(),
  studyFocusModeEnabled: z.boolean().optional(),
  studyWhitelistPackages: z.array(z.string()).optional(),
  bonusRewardMinutesToday: z.number().int().min(0).max(600).optional(),
  appLimits: z.array(z.any()).optional(),
  downtimeSchedules: z.array(z.any()).optional(),
  webFilterMode: z.enum(['unrestricted', 'blacklist', 'whitelist']).optional(),
  blockedCategories: z.array(z.string()).optional(),
  webBlacklist: z.array(z.string()).optional(),
  webWhitelist: z.array(z.string()).optional(),
  webTimeLimits: z.array(z.any()).optional(),
  callFilterMode: z.enum(['unrestricted', 'blacklist', 'whitelist']).optional(),
  callFilterNumbers: z.array(z.string()).optional(),
  smsKeywordDetectionEnabled: z.boolean().optional(),
  socialMonitoringApps: z.array(z.string()).optional(),
  aiMonitoringApps: z.array(z.string()).optional(),
  enabledRiskCategories: z.array(z.string()).optional(),
  customKeywords: z.array(z.string()).optional(),
  youtubeKeywordAlertsEnabled: z.boolean().optional(),
  inappropriateImageDetectionEnabled: z.boolean().optional(),
  drivingSafetyEnabled: z.boolean().optional(),
  tamperProtectionEnabled: z.boolean().optional(),
  settingsTamperGuardEnabled: z.boolean().optional(),
  blockAppInstallsEnabled: z.boolean().optional(),
  safeSearchEnabled: z.boolean().optional(),
  phishingLinkGuardEnabled: z.boolean().optional(),
  sosEnabled: z.boolean().optional(),
});

export async function registerDeviceRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/pairing/codes', { preHandler: [pairLimiter, requireParent] }, async (request) => {
    const code = String(crypto.randomInt(100_000_000, 999_999_999));
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    db.prepare('INSERT INTO pairing_codes (code, family_id, created_by_user_id, expires_at) VALUES (?, ?, ?, ?)').run(
      code,
      request.auth!.familyId,
      request.auth!.sub,
      expiresAt
    );

    return { code, expiresAt, qrPayload: JSON.stringify({ service: 'vsavcare', code, expiresAt }) };
  });

  app.post('/api/pairing/bind', { preHandler: pairLimiter }, async (request, reply) => {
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

  app.get('/api/devices', { preHandler: requireAuth }, async (request) => {
    const rows = db.prepare('SELECT * FROM child_devices WHERE family_id = ? ORDER BY created_at ASC').all(request.auth!.familyId) as Record<
      string,
      unknown
    >[];
    return { devices: rows.map(mapDeviceRow) };
  });

  app.delete('/api/devices/:deviceId', { preHandler: requireParent }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const res = db.prepare('DELETE FROM child_devices WHERE id = ? AND family_id = ?').run(deviceId, request.auth!.familyId);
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

    await recordLowBatteryIfNeeded(current, battery);
    return { ok: true };
  });

  app.get('/api/devices/:deviceId/policy', { preHandler: requireAuth }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const dev = getDeviceForCaller(deviceId, request.auth!.familyId, request.auth!.role, request.auth!.deviceId);
    if (!dev) return reply.code(404).send({ error: 'Device not found' });
    return { policy: getParsedPolicy(deviceId) };
  });

  app.put('/api/devices/:deviceId/policy', { preHandler: requireParent }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const dev = getDeviceForCaller(deviceId, request.auth!.familyId, 'parent');
    if (!dev) return reply.code(404).send({ error: 'Device not found' });

    const parsed = policyUpdateSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const current = getParsedPolicy(deviceId);
    if (!current) return reply.code(404).send({ error: 'Policy not found' });

    const updated: DevicePolicy = {
      ...current,
      ...(parsed.data as Partial<DevicePolicy>),
      deviceId,
      version: current.version + 1,
      updatedAt: new Date().toISOString(),
    };

    savePolicy(deviceId, updated);
    wsHub.broadcastToFamily(request.auth!.familyId, { type: 'policy_updated', deviceId, policy: updated });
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

    savePolicy(deviceId, policy);
    wsHub.broadcastToFamily(request.auth!.familyId, { type: 'policy_updated', deviceId, policy });
    wsHub.sendToDevice(deviceId, {
      type: 'command',
      deviceId,
      command: mode === 'none' ? 'release_block' : 'instant_block',
      payload: { mode, expiresAt },
    });

    return { policy };
  });

  app.post('/api/devices/:deviceId/rewards', { preHandler: requireParent }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const dev = getDeviceForCaller(deviceId, request.auth!.familyId, 'parent');
    if (!dev) return reply.code(404).send({ error: 'Device not found' });

    const parsed = z
      .object({
        title: z.string().min(2).max(120),
        bonusMinutes: z.number().int().min(5).max(240),
      })
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    db.prepare('INSERT INTO reward_grants (id, device_id, family_id, title, bonus_minutes, granted_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      id,
      deviceId,
      request.auth!.familyId,
      parsed.data.title,
      parsed.data.bonusMinutes,
      request.auth!.name,
      createdAt
    );

    const policy = getParsedPolicy(deviceId)!;
    policy.bonusRewardMinutesToday = (policy.bonusRewardMinutesToday ?? 0) + parsed.data.bonusMinutes;
    if (policy.totalDailyLimitMinutes !== null) {
      policy.totalDailyLimitMinutes += parsed.data.bonusMinutes;
    }
    policy.version += 1;
    policy.updatedAt = createdAt;
    savePolicy(deviceId, policy);
    wsHub.broadcastToFamily(request.auth!.familyId, { type: 'policy_updated', deviceId, policy });

    return reply.code(201).send({
      reward: { id, deviceId, familyId: request.auth!.familyId, ...parsed.data, grantedBy: request.auth!.name, createdAt },
      policy,
    });
  });

  app.get('/api/devices/:deviceId/rewards', { preHandler: requireAuth }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const dev = getDeviceForCaller(deviceId, request.auth!.familyId, request.auth!.role, request.auth!.deviceId);
    if (!dev) return reply.code(404).send({ error: 'Device not found' });
    const rewards = db.prepare('SELECT * FROM reward_grants WHERE device_id = ? ORDER BY created_at DESC LIMIT 30').all(deviceId);
    return { rewards };
  });

  app.get('/api/devices/:deviceId/weekly-report', { preHandler: requireParent }, async (request, reply) => {
    const { deviceId } = request.params as { deviceId: string };
    const dev = getDeviceForCaller(deviceId, request.auth!.familyId, 'parent');
    if (!dev) return reply.code(404).send({ error: 'Device not found' });
    return { report: buildWeeklyReport(deviceId, dev.name) };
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
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }],
  }));
}
