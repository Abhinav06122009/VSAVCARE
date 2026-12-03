import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { scanTextForRiskyKeywords, expandParentalConcern, type DevicePolicy } from '@vsavcare/shared';
import { evaluateAppLaunch } from './policyEngine.js';

const API_BASE = process.env.VSAVCARE_API_URL || 'http://localhost:4000';
const WS_URL = API_BASE.replace(/^http/, 'ws') + '/ws';

async function api<T>(path: string, method = 'GET', token?: string, body?: unknown): Promise<{ status: number; data: T }> {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

async function runE2E() {
  console.log('Running VSAVCARE End-to-End Integration Tests against', API_BASE);

  // 1. Health check
  const health = await api<{ status: string }>('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');
  console.log('✓ 1. Health check passed');

  // 2. Register new COPPA-compliant family
  const email = `e2e-${Date.now()}@vsavcare.test`;
  const reg = await api<{ token: string; user: { id: string; familyId: string } }>('/api/auth/register', 'POST', undefined, {
    familyName: 'E2E Test Family',
    parentName: 'Test Parent',
    email,
    password: 'StrongPassword!2026',
    jurisdiction: 'US_COPPA',
    verifiableConsentMethod: 'signed_guardian_attestation',
    childAgeBracket: 'under_13',
  });
  assert.equal(reg.status, 201);
  const parentToken = reg.data.token;
  console.log('✓ 2. Parent registration & COPPA consent logged');

  // 3. Generate 9-digit pairing codes and bind Android + iOS child agents
  const code1 = await api<{ code: string }>('/api/pairing/codes', 'POST', parentToken);
  assert.match(code1.data.code, /^\d{9}$/);
  const androidBind = await api<{ token: string; device: { id: string; platform: string }; policy: DevicePolicy }>(
    '/api/pairing/bind',
    'POST',
    undefined,
    { code: code1.data.code, deviceName: 'E2E Pixel 8', platform: 'android', osVersion: 'Android 15' }
  );
  assert.equal(androidBind.status, 201);
  const androidToken = androidBind.data.token;
  const androidId = androidBind.data.device.id;

  const code2 = await api<{ code: string }>('/api/pairing/codes', 'POST', parentToken);
  const iosBind = await api<{ token: string; device: { id: string; platform: string }; policy: DevicePolicy }>(
    '/api/pairing/bind',
    'POST',
    undefined,
    { code: code2.data.code, deviceName: 'E2E iPhone 15', platform: 'ios', osVersion: 'iOS 18.2' }
  );
  assert.equal(iosBind.status, 201);
  const iosId = iosBind.data.device.id;
  console.log('✓ 3. 9-digit pairing bound Android & iOS child devices');

  // 4. WebSocket real-time policy sync + Instant Block
  const ws = new WebSocket(WS_URL);
  const policyPromise = new Promise<DevicePolicy>((resolve) => {
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'policy_updated' && msg.deviceId === androidId) {
        resolve(msg.policy);
      }
    });
  });
  await new Promise<void>((resolve) => ws.on('open', () => resolve()));
  ws.send(JSON.stringify({ type: 'auth', token: androidToken }));
  await new Promise((r) => setTimeout(r, 100));

  const blockRes = await api<{ policy: DevicePolicy }>(`/api/devices/${androidId}/instant-block`, 'POST', parentToken, {
    mode: '1h',
  });
  assert.equal(blockRes.status, 200);
  const syncedPolicy = await policyPromise;
  assert.equal(syncedPolicy.instantBlockMode, '1h');
  assert.equal(evaluateAppLaunch(syncedPolicy, 'com.zhiliaoapp.musically').allowed, false);
  assert.equal(evaluateAppLaunch(syncedPolicy, 'com.whatsapp').allowed, true); // Always Allowed
  console.log('✓ 4. Real-time WS Instant Block & Always Allowed enforcement verified');

  // Release instant block
  await api(`/api/devices/${androidId}/instant-block`, 'POST', parentToken, { mode: 'none' });

  // 5. Platform guard: Live stream allowed on Android, rejected on iOS
  const androidStream = await api('/api/devices/' + androidId + '/command', 'POST', parentToken, {
    command: 'start_stream',
    payload: { kind: 'screen' },
  });
  assert.equal(androidStream.status, 200);

  const iosStream = await api('/api/devices/' + iosId + '/command', 'POST', parentToken, {
    command: 'start_stream',
    payload: { kind: 'screen' },
  });
  assert.equal(iosStream.status, 400);
  console.log('✓ 5. Platform parity guard (Android live media OK, iOS rejected) verified');

  // 6. AI Keyword Assistant + On-device keyword alert
  const expanded = expandParentalConcern('depression');
  assert.ok(expanded.suggestedKeywords.includes('worthless'));
  const scan = scanTextForRiskyKeywords('I feel so worthless today', ['self_harm_suicide'], []);
  assert.ok(scan);
  const alertRes = await api('/api/devices/' + androidId + '/alerts', 'POST', androidToken, {
    sourceType: 'ai_chat',
    appPackage: 'com.openai.chatgpt',
    appName: 'ChatGPT',
    riskCategory: scan.riskCategory,
    matchedKeyword: scan.matchedKeyword,
    excerptRedacted: scan.excerptRedacted,
    severity: scan.severity,
  });
  assert.equal(alertRes.status, 201);
  console.log('✓ 6. AI Keyword Assistant & privacy-safe keyword alert verified');

  // 7. Web Filtering (30 categories + whitelist)
  const blockedWeb = await api<{ action: string }>(`/api/devices/${androidId}/web-visits`, 'POST', androidToken, {
    url: 'https://nordvpn.com/download',
  });
  assert.equal(blockedWeb.data.action, 'blocked');
  const allowedWeb = await api<{ action: string }>(`/api/devices/${androidId}/web-visits`, 'POST', androidToken, {
    url: 'https://khanacademy.org',
  });
  assert.equal(allowedWeb.data.action, 'allowed');
  console.log('✓ 7. Website filtering (VPN/proxy blocked, whitelist allowed) verified');

  // 8. Geofence arrival/departure transition alerts
  await api(`/api/devices/${androidId}/geofences`, 'POST', parentToken, {
    name: 'School Zone',
    zoneType: 'safe',
    latitude: 37.422,
    longitude: -122.084,
    radiusMeters: 150,
    triggerDowntimeOnEnter: true,
  });
  // First point inside
  await api(`/api/devices/${androidId}/locations`, 'POST', androidToken, { latitude: 37.422, longitude: -122.084 });
  // Second point outside (> 150m away) -> should emit exit transition
  const exitLoc = await api<{ transitions: { zoneName: string; transition: string }[] }>(
    `/api/devices/${androidId}/locations`,
    'POST',
    androidToken,
    { latitude: 37.43, longitude: -122.095 }
  );
  assert.equal(exitLoc.data.transitions[0]?.transition, 'exit');
  console.log('✓ 8. Geofence exit transition alert verified');

  // 9. Notification 48h TTL & Unlock Request approval
  const notifRes = await api<{ expiresAt: string; createdAt: string }>(`/api/devices/${androidId}/notifications`, 'POST', androidToken, {
    appPackage: 'com.whatsapp',
    appName: 'WhatsApp',
    title: 'Friend',
    body: 'See you at 5',
  });
  assert.equal(notifRes.status, 201);
  const ttlHours = (new Date(notifRes.data.expiresAt).getTime() - new Date(notifRes.data.createdAt).getTime()) / 3600_000;
  assert.ok(Math.abs(ttlHours - 48) < 0.01);

  const reqCreate = await api<{ request: { id: string } }>(`/api/devices/${androidId}/unlock-requests`, 'POST', androidToken, {
    packageName: 'com.zhiliaoapp.musically',
    appName: 'TikTok',
    reason: 'Extra 15m',
    requestedMinutes: 15,
  });
  const reqApprove = await api(`/api/unlock-requests/${reqCreate.data.request.id}`, 'PATCH', parentToken, { status: 'approved' });
  assert.equal(reqApprove.status, 200);
  console.log('✓ 9. 48h Notification TTL & Unlock Request approval verified');

  // 10. Child SOS Panic Alert & Anti-Tamper Security Event
  const sosRes = await api<{ sos: { id: string; acknowledged: boolean } }>(`/api/devices/${androidId}/sos`, 'POST', androidToken, {
    latitude: 37.422,
    longitude: -122.084,
    note: 'E2E SOS emergency test',
  });
  assert.equal(sosRes.status, 201);
  assert.equal(sosRes.data.sos.acknowledged, false);

  const ackRes = await api(`/api/sos/${sosRes.data.sos.id}/ack`, 'PATCH', parentToken);
  assert.equal(ackRes.status, 200);

  const secRes = await api(`/api/devices/${androidId}/security-events`, 'POST', androidToken, {
    eventType: 'tamper_attempt',
    details: 'Child tried to disable Accessibility',
    severity: 'critical',
  });
  assert.equal(secRes.status, 201);
  console.log('✓ 10. Child SOS Panic Alert & Anti-Tamper Security Event verified');

  // 11. Study Focus Mode, Bonus Reward & Weekly Activity Report
  const studyPol = await api<{ policy: DevicePolicy }>(`/api/devices/${androidId}/policy`, 'PUT', parentToken, {
    studyFocusModeEnabled: true,
    studyWhitelistPackages: ['xyz.penpencil.physicswala', 'in.gov.diksha.app'],
  });
  assert.equal(studyPol.status, 200);
  assert.equal(evaluateAppLaunch(studyPol.data.policy, 'xyz.penpencil.physicswala').allowed, true);
  assert.equal(evaluateAppLaunch(studyPol.data.policy, 'com.zhiliaoapp.musically').allowed, false);

  const rewRes = await api<{ reward: { bonusMinutes: number }; policy: DevicePolicy }>(
    `/api/devices/${androidId}/rewards`,
    'POST',
    parentToken,
    { title: 'Completed NCERT Chapter', bonusMinutes: 20 }
  );
  assert.equal(rewRes.status, 201);
  assert.equal(rewRes.data.policy.bonusRewardMinutesToday, 20);

  const repRes = await api<{ report: { dailyBreakdown: unknown[] } }>(`/api/devices/${androidId}/weekly-report`, 'GET', parentToken);
  assert.equal(repRes.status, 200);
  assert.equal(repRes.data.report.dailyBreakdown.length, 7);
  console.log('✓ 11. Study/Exam Focus Mode, Bonus Reward & Weekly Activity Digest verified');

  ws.close();
  console.log('\nALL 11 END-TO-END CHECKS PASSED!');
}

runE2E().catch((err) => {
  console.error('E2E Test Failed:', err);
  process.exit(1);
});
