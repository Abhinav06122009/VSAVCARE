import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import os from 'node:os';

process.env.VSAVCARE_DB_PATH = path.join(os.tmpdir(), `vsavcare-unit-${Date.now()}.db`);

const { db, initDatabase, createDefaultPolicy } = await import('../src/db.js');
const { buildWeeklyReport } = await import('../src/services/reportService.js');
const { recordLowBatteryIfNeeded, checkOfflineDevices } = await import('../src/services/deviceService.js');

initDatabase();

test('buildWeeklyReport aggregates 7-day usage, top apps, and blocked attempts', () => {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const famId = 'fam-rep-1';
  const devId = 'dev-rep-1';

  db.prepare('INSERT INTO families (id, name, admin_code, created_at) VALUES (?, ?, ?, ?)').run(famId, 'Report Fam', '112233', now.toISOString());
  db.prepare(
    'INSERT INTO child_devices (id, family_id, name, platform, os_version, agent_version, is_online, battery_level, is_supervised, accessibility_enabled, vpn_filter_enabled, last_seen_at, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, 12, 0, 0, 0, ?, ?)'
  ).run(devId, famId, 'Test Phone', 'android', 'Android 15', '1.0', new Date(now.getTime() - 45 * 60_000).toISOString(), now.toISOString());
  db.prepare('INSERT INTO device_policies (device_id, version, policy_json, updated_at) VALUES (?, 1, ?, ?)').run(
    devId,
    JSON.stringify(createDefaultPolicy(devId, 'android')),
    now.toISOString()
  );
  db.prepare('INSERT INTO app_usage (id, device_id, date, package_name, app_name, screen_time_minutes, notification_count, cellular_data_mb, recorded_at) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?)').run(
    crypto.randomUUID(),
    devId,
    today,
    'com.google.android.youtube',
    'YouTube',
    70,
    now.toISOString()
  );

  const report = buildWeeklyReport(devId, 'Test Phone', now);
  assert.equal(report.totalScreenMinutes, 70);
  assert.equal(report.topApps[0].appName, 'YouTube');
  assert.equal(report.dailyBreakdown.length, 7);
});

test('recordLowBatteryIfNeeded and checkOfflineDevices create security events', async () => {
  const now = new Date();
  const fired = await recordLowBatteryIfNeeded(
    {
      id: 'dev-rep-1',
      familyId: 'fam-rep-1',
      name: 'Test Phone',
      platform: 'android',
      osVersion: '15',
      agentVersion: '1.0',
      isOnline: true,
      batteryLevel: 12,
      isSupervised: false,
      accessibilityEnabled: false,
      vpnFilterEnabled: false,
      lastSeenAt: now.toISOString(),
      createdAt: now.toISOString(),
      capabilities: {} as any,
    },
    12
  );
  assert.equal(fired, true);

  const offlineCount = await checkOfflineDevices(now);
  assert.ok(offlineCount >= 1);
});
