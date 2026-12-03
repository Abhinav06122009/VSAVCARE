import crypto from 'node:crypto';
import { getPlatformCapabilities, type ChildDevice, type ChildPlatform, type DevicePolicy } from '@vsavcare/shared';
import { db } from '../db.js';
import { wsHub } from '../wsHub.js';
import { dispatchParentPush } from './notificationDispatchService.js';

const lastLowBatteryAlertAt = new Map<string, number>();
const lastOfflineAlertAt = new Map<string, number>();

export function mapDeviceRow(r: Record<string, unknown>): ChildDevice {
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

export function getDeviceForCaller(deviceId: string, familyId: string, role: string, callerDeviceId?: string): ChildDevice | null {
  const row = db
    .prepare('SELECT * FROM child_devices WHERE id = ? AND family_id = ?')
    .get(deviceId, familyId) as Record<string, unknown> | undefined;
  if (!row) return null;
  if (role === 'child' && callerDeviceId !== deviceId) return null;
  return mapDeviceRow(row);
}

export function getParsedPolicy(deviceId: string): DevicePolicy | null {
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

export function savePolicy(deviceId: string, policy: DevicePolicy): DevicePolicy {
  db.prepare('UPDATE device_policies SET version = ?, policy_json = ?, updated_at = ? WHERE device_id = ?').run(
    policy.version,
    JSON.stringify(policy),
    policy.updatedAt,
    deviceId
  );
  return policy;
}

export async function recordLowBatteryIfNeeded(device: ChildDevice, batteryLevel: number): Promise<boolean> {
  if (batteryLevel > 15) return false;
  const now = Date.now();
  const prev = lastLowBatteryAlertAt.get(device.id) ?? 0;
  if (now - prev < 30 * 60 * 1000) return false; // 30m cooldown

  lastLowBatteryAlertAt.set(device.id, now);
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const details = `${device.name} battery is critically low (${batteryLevel}%)`;

  db.prepare('INSERT INTO security_events (id, device_id, event_type, details, severity, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    id,
    device.id,
    'low_battery',
    details,
    'high',
    createdAt
  );

  wsHub.broadcastToFamily(
    device.familyId,
    { type: 'security_event', event: { id, deviceId: device.id, eventType: 'low_battery', details, severity: 'high', createdAt } },
    'parent'
  );
  await dispatchParentPush({
    familyId: device.familyId,
    title: 'Low Battery Alert',
    body: details,
    priority: 'high',
    data: { deviceId: device.id, type: 'low_battery' },
  });
  return true;
}

/**
 * Checks for devices that have been offline / unseen for >30 minutes and notifies parents once per 60m.
 */
export async function checkOfflineDevices(now = new Date()): Promise<number> {
  const cutoffIso = new Date(now.getTime() - 30 * 60 * 1000).toISOString();
  const stale = db
    .prepare('SELECT * FROM child_devices WHERE is_online = 0 AND last_seen_at < ?')
    .all(cutoffIso) as Record<string, unknown>[];

  let alerted = 0;
  for (const row of stale) {
    const dev = mapDeviceRow(row);
    const prev = lastOfflineAlertAt.get(dev.id) ?? 0;
    if (now.getTime() - prev < 60 * 60 * 1000) continue;

    lastOfflineAlertAt.set(dev.id, now.getTime());
    const id = crypto.randomUUID();
    const createdAt = now.toISOString();
    const details = `${dev.name} has been offline for over 30 minutes (last seen ${dev.lastSeenAt})`;
    db.prepare('INSERT INTO security_events (id, device_id, event_type, details, severity, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      id,
      dev.id,
      'device_offline',
      details,
      'medium',
      createdAt
    );
    wsHub.broadcastToFamily(
      dev.familyId,
      { type: 'security_event', event: { id, deviceId: dev.id, eventType: 'device_offline', details, severity: 'medium', createdAt } },
      'parent'
    );
    alerted += 1;
  }
  return alerted;
}
