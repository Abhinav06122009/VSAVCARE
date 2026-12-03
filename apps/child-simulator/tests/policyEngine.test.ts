import test from 'node:test';
import assert from 'node:assert/strict';
import type { DevicePolicy } from '@vsavcare/shared';
import { evaluateAppLaunch } from '../src/policyEngine.js';

function basePolicy(): DevicePolicy {
  return {
    deviceId: 'dev-1',
    version: 1,
    updatedAt: new Date().toISOString(),
    totalDailyLimitMinutes: 120,
    instantBlockMode: 'none',
    instantBlockExpiresAt: null,
    autoBlockNewApps: true,
    studyFocusModeEnabled: false,
    studyWhitelistPackages: ['xyz.penpencil.physicswala', 'in.gov.diksha.app'],
    bonusRewardMinutesToday: 0,
    appLimits: [
      { packageName: 'com.zhiliaoapp.musically', appName: 'TikTok', dailyLimitMinutes: 30, alwaysAllowed: false, usedTodayMinutes: 10 },
      { packageName: 'com.whatsapp', appName: 'WhatsApp', dailyLimitMinutes: 60, alwaysAllowed: true, usedTodayMinutes: 50 },
    ],
    downtimeSchedules: [
      { id: 's1', name: 'Bedtime', enabled: true, daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startTime: '22:00', endTime: '06:00' },
    ],
    webFilterMode: 'blacklist',
    blockedCategories: [],
    webBlacklist: [],
    webWhitelist: [],
    webTimeLimits: [],
    callFilterMode: 'unrestricted',
    callFilterNumbers: [],
    smsKeywordDetectionEnabled: true,
    socialMonitoringApps: [],
    aiMonitoringApps: [],
    enabledRiskCategories: [],
    customKeywords: [],
    youtubeKeywordAlertsEnabled: true,
    inappropriateImageDetectionEnabled: true,
    drivingSafetyEnabled: false,
    tamperProtectionEnabled: true,
  };
}

test('Study / Exam Focus Mode locks entertainment apps and allows study apps', () => {
  const pol = basePolicy();
  pol.studyFocusModeEnabled = true;

  assert.equal(evaluateAppLaunch(pol, 'xyz.penpencil.physicswala').allowed, true);
  assert.equal(evaluateAppLaunch(pol, 'com.zhiliaoapp.musically').allowed, false);
});

test('Instant Block blocks non-allowed apps while keeping Always Allowed open', () => {
  const pol = basePolicy();
  pol.instantBlockMode = '1h';
  pol.instantBlockExpiresAt = new Date(Date.now() + 3600_000).toISOString();

  assert.equal(evaluateAppLaunch(pol, 'com.zhiliaoapp.musically').allowed, false);
  assert.equal(evaluateAppLaunch(pol, 'com.whatsapp').allowed, true);
});

test('Overnight Downtime blocks apps at 23:30 and allows at 14:00', () => {
  const pol = basePolicy();
  const night = new Date('2026-12-03T23:30:00');
  const afternoon = new Date('2026-12-03T14:00:00');

  assert.equal(evaluateAppLaunch(pol, 'com.zhiliaoapp.musically', night).allowed, false);
  assert.equal(evaluateAppLaunch(pol, 'com.zhiliaoapp.musically', afternoon).allowed, true);
});
