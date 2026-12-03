import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import WebSocket from 'ws';
import {
  scanTextForRiskyKeywords,
  type ChildDevice,
  type ChildPlatform,
  type DevicePolicy,
  type WsSignalMessage,
} from '@vsavcare/shared';
import { evaluateAppLaunch } from './policyEngine.js';

const API_BASE = process.env.VSAVCARE_API_URL || 'http://localhost:4000';
const WS_URL = API_BASE.replace(/^http/, 'ws') + '/ws';

async function main() {
  const rl = readline.createInterface({ input, output });
  console.log('=== VSAVCARE Interactive Child Agent Simulator ===');
  const code = (await rl.question('Enter 9-digit pairing code from Parent Dashboard: ')).trim();
  const platformInput = (await rl.question('Platform [android/ios] (default android): ')).trim().toLowerCase();
  const platform: ChildPlatform = platformInput === 'ios' ? 'ios' : 'android';
  const deviceName = (await rl.question('Device name (default "Simulated Kid Phone"): ')).trim() || 'Simulated Kid Phone';

  const res = await fetch(`${API_BASE}/api/pairing/bind`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code,
      deviceName,
      platform,
      osVersion: platform === 'android' ? 'Android 15 (Sim)' : 'iOS 18.2 (Sim)',
      agentVersion: '1.0.0-sim',
    }),
  });

  if (!res.ok) {
    console.error('Binding failed:', await res.text());
    process.exit(1);
  }

  const bound = (await res.json()) as { token: string; device: ChildDevice; policy: DevicePolicy };
  let currentPolicy = bound.policy;
  console.log(`\nBound successfully! Device ID: ${bound.device.id} (${platform.toUpperCase()})`);

  const ws = new WebSocket(WS_URL);
  ws.on('open', () => {
    ws.send(JSON.stringify({ type: 'auth', token: bound.token }));
    console.log('[WS] Connected & authenticated as child agent.');
  });

  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString()) as WsSignalMessage;
    if (msg.type === 'policy_updated') {
      currentPolicy = msg.policy;
      console.log(`\n[POLICY SYNC] Policy v${currentPolicy.version} received! InstantBlock=${currentPolicy.instantBlockMode}`);
    } else if (msg.type === 'command') {
      console.log(`\n[COMMAND RECEIVED] ${msg.command}`, msg.payload ?? '');
    } else if (msg.type === 'chat_message') {
      console.log(`\n[FAMILY CHAT] ${msg.message.senderName}: ${msg.message.content}`);
    }
  });

  console.log('\nCommands:');
  console.log('  launch <packageName>        - Simulate opening an app (checks offline policy)');
  console.log('  chat <appPackage> <text>    - Simulate Social/AI chat text (on-device keyword scan)');
  console.log('  url <https://...>           - Simulate browsing a URL (VPN/DNS web filter)');
  console.log('  gps <lat> <lon> [speedKmh]  - Report GPS location & test geofences');
  console.log('  notify <appName> <title> | <body> - Sync Android notification (48h TTL)');
  console.log('  unlock <pkg> <appName> <mins>     - Request extra app time');
  console.log('  quit                        - Exit simulator\n');

  while (true) {
    const line = (await rl.question('sim> ')).trim();
    if (!line) continue;
    if (line === 'quit' || line === 'exit') break;

    const [cmd, ...rest] = line.split(' ');
    if (cmd === 'launch' && rest[0]) {
      const decision = evaluateAppLaunch(currentPolicy, rest[0]);
      console.log(decision.allowed ? `ALLOWED: ${decision.reason}` : `BLOCKED (Shield Shown): ${decision.reason}`);
    } else if (cmd === 'chat' && rest.length >= 2) {
      const pkg = rest[0];
      const text = rest.slice(1).join(' ');
      if (platform !== 'android') {
        console.log('iOS restriction: Social/AI chat content scanning is Android-only.');
        continue;
      }
      const match = scanTextForRiskyKeywords(text, currentPolicy.enabledRiskCategories, currentPolicy.customKeywords);
      if (!match) {
        console.log('On-device scan: No risky keywords matched (nothing uploaded).');
      } else {
        const alertRes = await fetch(`${API_BASE}/api/devices/${bound.device.id}/alerts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bound.token}` },
          body: JSON.stringify({
            sourceType: pkg.includes('chatgpt') || pkg.includes('bard') || pkg.includes('character') ? 'ai_chat' : 'social',
            appPackage: pkg,
            appName: pkg,
            riskCategory: match.riskCategory,
            matchedKeyword: match.matchedKeyword,
            excerptRedacted: match.excerptRedacted,
            severity: match.severity,
          }),
        });
        console.log('Keyword alert sent:', await alertRes.json());
      }
    } else if (cmd === 'url' && rest[0]) {
      const urlRes = await fetch(`${API_BASE}/api/devices/${bound.device.id}/web-visits`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bound.token}` },
        body: JSON.stringify({ url: rest[0] }),
      });
      console.log('Web filter decision:', await urlRes.json());
    } else if (cmd === 'gps' && rest.length >= 2) {
      const gpsRes = await fetch(`${API_BASE}/api/devices/${bound.device.id}/locations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bound.token}` },
        body: JSON.stringify({
          latitude: Number(rest[0]),
          longitude: Number(rest[1]),
          speedKmh: Number(rest[2] ?? 0),
        }),
      });
      console.log('Location & geofence evaluation:', await gpsRes.json());
    } else if (cmd === 'notify' && rest.length >= 2) {
      const joined = rest.slice(1).join(' ');
      const [title, body = ''] = joined.split('|').map((s) => s.trim());
      const notifRes = await fetch(`${API_BASE}/api/devices/${bound.device.id}/notifications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bound.token}` },
        body: JSON.stringify({ appPackage: 'com.whatsapp', appName: rest[0], title, body }),
      });
      console.log('Notification synced:', await notifRes.json());
    } else if (cmd === 'unlock' && rest.length >= 3) {
      const uRes = await fetch(`${API_BASE}/api/devices/${bound.device.id}/unlock-requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bound.token}` },
        body: JSON.stringify({
          packageName: rest[0],
          appName: rest[1],
          requestedMinutes: Number(rest[2]),
          reason: 'Simulator unlock request',
        }),
      });
      console.log('Unlock request created:', await uRes.json());
    } else {
      console.log('Unknown or incomplete command.');
    }
  }

  ws.close();
  rl.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
