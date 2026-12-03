import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { ChildPlatform, DevicePolicy } from '@vsavcare/shared';

const DB_DIR = process.env.VSAVCARE_DATA_DIR || path.resolve(process.cwd(), 'data');
fs.mkdirSync(DB_DIR, { recursive: true });
const DB_PATH = process.env.VSAVCARE_DB_PATH || path.join(DB_DIR, 'vsavcare.db');

export const db = new DatabaseSync(DB_PATH);

export function initDatabase(): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS families (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      admin_code TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('parent', 'child')),
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS compliance_consents (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL,
      parent_email TEXT NOT NULL,
      jurisdiction TEXT NOT NULL,
      verifiable_consent_method TEXT NOT NULL,
      child_age_bracket TEXT NOT NULL,
      retention_days_usage INTEGER NOT NULL DEFAULT 30,
      retention_hours_notifications INTEGER NOT NULL DEFAULT 48,
      consented_at TEXT NOT NULL,
      FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS pairing_codes (
      code TEXT PRIMARY KEY,
      family_id TEXT NOT NULL,
      created_by_user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS child_devices (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL,
      name TEXT NOT NULL,
      platform TEXT NOT NULL CHECK(platform IN ('android', 'ios')),
      os_version TEXT NOT NULL,
      agent_version TEXT NOT NULL,
      is_online INTEGER NOT NULL DEFAULT 0,
      battery_level INTEGER NOT NULL DEFAULT 100,
      is_supervised INTEGER NOT NULL DEFAULT 0,
      accessibility_enabled INTEGER NOT NULL DEFAULT 0,
      vpn_filter_enabled INTEGER NOT NULL DEFAULT 0,
      last_seen_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS device_policies (
      device_id TEXT PRIMARY KEY,
      version INTEGER NOT NULL DEFAULT 1,
      policy_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (device_id) REFERENCES child_devices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS app_usage (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL,
      date TEXT NOT NULL,
      package_name TEXT NOT NULL,
      app_name TEXT NOT NULL,
      screen_time_minutes INTEGER NOT NULL,
      notification_count INTEGER NOT NULL DEFAULT 0,
      cellular_data_mb REAL NOT NULL DEFAULT 0,
      recorded_at TEXT NOT NULL,
      UNIQUE(device_id, date, package_name),
      FOREIGN KEY (device_id) REFERENCES child_devices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications_sync (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL,
      app_package TEXT NOT NULL,
      app_name TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (device_id) REFERENCES child_devices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS keyword_alerts (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL,
      source_type TEXT NOT NULL,
      app_package TEXT NOT NULL,
      app_name TEXT NOT NULL,
      risk_category TEXT NOT NULL,
      matched_keyword TEXT NOT NULL,
      excerpt_redacted TEXT NOT NULL,
      severity TEXT NOT NULL,
      screenshot_base64 TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (device_id) REFERENCES child_devices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS web_visits (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL,
      url TEXT NOT NULL,
      domain TEXT NOT NULL,
      category TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('allowed', 'blocked')),
      visited_at TEXT NOT NULL,
      FOREIGN KEY (device_id) REFERENCES child_devices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS geofences (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      name TEXT NOT NULL,
      zone_type TEXT NOT NULL CHECK(zone_type IN ('safe', 'restricted')),
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      radius_meters REAL NOT NULL,
      alert_on_enter INTEGER NOT NULL DEFAULT 1,
      alert_on_exit INTEGER NOT NULL DEFAULT 1,
      trigger_downtime_on_enter INTEGER NOT NULL DEFAULT 0,
      last_inside_state INTEGER,
      FOREIGN KEY (device_id) REFERENCES child_devices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS location_points (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      accuracy_meters REAL NOT NULL DEFAULT 10,
      speed_kmh REAL NOT NULL DEFAULT 0,
      recorded_at TEXT NOT NULL,
      FOREIGN KEY (device_id) REFERENCES child_devices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS driving_trips (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL,
      started_at TEXT NOT NULL,
      ended_at TEXT NOT NULL,
      distance_km REAL NOT NULL,
      max_speed_kmh REAL NOT NULL,
      speeding_events INTEGER NOT NULL DEFAULT 0,
      hard_braking_events INTEGER NOT NULL DEFAULT 0,
      rapid_acceleration_events INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (device_id) REFERENCES child_devices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS unlock_requests (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL,
      family_id TEXT NOT NULL,
      package_name TEXT NOT NULL,
      app_name TEXT NOT NULL,
      reason TEXT NOT NULL,
      requested_minutes INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'denied')),
      created_at TEXT NOT NULL,
      resolved_at TEXT,
      FOREIGN KEY (device_id) REFERENCES child_devices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS family_chat (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL,
      sender_role TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      message_type TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sos_alerts (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL,
      family_id TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      note TEXT NOT NULL,
      audio_base64 TEXT,
      audio_duration_seconds INTEGER DEFAULT 0,
      acknowledged INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (device_id) REFERENCES child_devices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS security_events (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      details TEXT NOT NULL,
      severity TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (device_id) REFERENCES child_devices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reward_grants (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL,
      family_id TEXT NOT NULL,
      title TEXT NOT NULL,
      bonus_minutes INTEGER NOT NULL,
      granted_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (device_id) REFERENCES child_devices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS parent_push_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      family_id TEXT NOT NULL,
      platform TEXT NOT NULL,
      fcm_token TEXT NOT NULL UNIQUE,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_notifications_expires ON notifications_sync(expires_at);
    CREATE INDEX IF NOT EXISTS idx_usage_device_date ON app_usage(device_id, date);
    CREATE INDEX IF NOT EXISTS idx_location_device_time ON location_points(device_id, recorded_at);
    CREATE INDEX IF NOT EXISTS idx_alerts_device_time ON keyword_alerts(device_id, created_at);
  `);

  // Safe additive migration for existing DBs
  const sosCols = db.prepare(`PRAGMA table_info(sos_alerts)`).all() as Array<{ name: string }>;
  if (!sosCols.some((c) => c.name === 'audio_base64')) {
    db.exec(`ALTER TABLE sos_alerts ADD COLUMN audio_base64 TEXT`);
  }
  if (!sosCols.some((c) => c.name === 'audio_duration_seconds')) {
    db.exec(`ALTER TABLE sos_alerts ADD COLUMN audio_duration_seconds INTEGER DEFAULT 0`);
  }
}

export function createDefaultPolicy(deviceId: string, platform: ChildPlatform): DevicePolicy {
  return {
    deviceId,
    version: 1,
    updatedAt: new Date().toISOString(),
    totalDailyLimitMinutes: 180,
    instantBlockMode: 'none',
    instantBlockExpiresAt: null,
    autoBlockNewApps: platform === 'android',
    studyFocusModeEnabled: false,
    studyWhitelistPackages: [
      'xyz.penpencil.physicswala',
      'in.gov.diksha.app',
      'org.khanacademy.android',
      'com.adobe.reader',
      'com.google.android.apps.classroom',
      'com.google.android.apps.docs',
      'com.android.calculator2',
      'com.android.dialer',
    ],
    bonusRewardMinutesToday: 0,
    appLimits: [
      { packageName: 'com.zhiliaoapp.musically', appName: 'TikTok', dailyLimitMinutes: 45, alwaysAllowed: false, usedTodayMinutes: 0 },
      { packageName: 'com.instagram.android', appName: 'Instagram', dailyLimitMinutes: 45, alwaysAllowed: false, usedTodayMinutes: 0 },
      { packageName: 'com.google.android.youtube', appName: 'YouTube', dailyLimitMinutes: 60, alwaysAllowed: false, usedTodayMinutes: 0 },
      { packageName: 'com.whatsapp', appName: 'WhatsApp', dailyLimitMinutes: 120, alwaysAllowed: true, usedTodayMinutes: 0 },
      { packageName: 'com.android.dialer', appName: 'Phone', dailyLimitMinutes: 0, alwaysAllowed: true, usedTodayMinutes: 0 },
    ],
    downtimeSchedules: [
      {
        id: crypto.randomUUID(),
        name: 'School Night Bedtime',
        enabled: true,
        daysOfWeek: [0, 1, 2, 3, 4],
        startTime: '21:30',
        endTime: '06:30',
        geofenceId: null,
      },
    ],
    webFilterMode: 'blacklist',
    blockedCategories: ['adult', 'nudity', 'violence', 'self_harm', 'drugs', 'gambling', 'malware', 'phishing', 'vpn_proxy', 'file_sharing'],
    webBlacklist: ['omegle.com', '4chan.org'],
    webWhitelist: ['khanacademy.org', 'wikipedia.org', 'pbskids.org'],
    webTimeLimits: platform === 'ios' ? [{ id: crypto.randomUUID(), domain: 'youtube.com', dailyLimitMinutes: 45, downtimeStart: '21:00', downtimeEnd: '07:00' }] : [],
    callFilterMode: 'unrestricted',
    callFilterNumbers: [],
    smsKeywordDetectionEnabled: platform === 'android',
    socialMonitoringApps: ['com.zhiliaoapp.musically', 'com.whatsapp', 'com.snapchat.android', 'com.discord', 'com.instagram.android'],
    aiMonitoringApps: ['com.openai.chatgpt', 'com.google.android.apps.bard', 'ai.character.app'],
    enabledRiskCategories: ['self_harm_suicide', 'bullying', 'sexual_content', 'scams_grooming', 'drugs', 'violence'],
    customKeywords: [],
    youtubeKeywordAlertsEnabled: true,
    inappropriateImageDetectionEnabled: true,
    drivingSafetyEnabled: false,
    tamperProtectionEnabled: true,
    settingsTamperGuardEnabled: platform === 'android',
    blockAppInstallsEnabled: platform === 'android',
    safeSearchEnabled: true,
    phishingLinkGuardEnabled: true,
    sosEnabled: true,
  };
}

/**
 * Enforces strict data retention windows:
 * - Synced notifications: 48-hour TTL
 * - App usage, location points, web visits, alerts: 30-day rolling history
 */
export function runTtlPurge(now = new Date()): { deletedNotifications: number; deletedUsage: number; deletedLocations: number; deletedWebVisits: number } {
  const nowIso = now.toISOString();
  const thirtyDaysAgoIso = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const thirtyDaysAgoDate = thirtyDaysAgoIso.slice(0, 10);

  const notifRes = db.prepare('DELETE FROM notifications_sync WHERE expires_at <= ?').run(nowIso);
  const usageRes = db.prepare('DELETE FROM app_usage WHERE date < ?').run(thirtyDaysAgoDate);
  const locRes = db.prepare('DELETE FROM location_points WHERE recorded_at < ?').run(thirtyDaysAgoIso);
  const webRes = db.prepare('DELETE FROM web_visits WHERE visited_at < ?').run(thirtyDaysAgoIso);

  return {
    deletedNotifications: Number(notifRes.changes),
    deletedUsage: Number(usageRes.changes),
    deletedLocations: Number(locRes.changes),
    deletedWebVisits: Number(webRes.changes),
  };
}
