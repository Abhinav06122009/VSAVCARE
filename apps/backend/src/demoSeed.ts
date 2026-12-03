import crypto from 'node:crypto';
import { db, createDefaultPolicy } from './db.js';
import { hashPassword } from './auth.js';

export function seedDemoFamilyIfEmpty(): { seeded: boolean; email: string; password: string } {
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get('parent@vsavcare.demo') as { id: string } | undefined;
  if (existing) {
    return { seeded: false, email: 'parent@vsavcare.demo', password: 'DemoPassword123!' };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const today = nowIso.slice(0, 10);
  const familyId = 'fam-demo-001';
  const parentId = 'usr-parent-001';
  const androidId = 'dev-android-001';
  const iosId = 'dev-ios-001';

  db.prepare('INSERT INTO families (id, name, admin_code, created_at) VALUES (?, ?, ?, ?)').run(
    familyId,
    'The Sharma Family',
    '482910',
    nowIso
  );

  db.prepare('INSERT INTO users (id, family_id, email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    parentId,
    familyId,
    'parent@vsavcare.demo',
    'Alex (Parent)',
    'parent',
    hashPassword('DemoPassword123!'),
    nowIso
  );

  db.prepare(
    'INSERT INTO compliance_consents (id, family_id, parent_email, jurisdiction, verifiable_consent_method, child_age_bracket, retention_days_usage, retention_hours_notifications, consented_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), familyId, 'parent@vsavcare.demo', 'US_COPPA', 'signed_guardian_attestation', '13_to_15', 30, 48, nowIso);

  // Android Child Device
  db.prepare(
    'INSERT INTO child_devices (id, family_id, name, platform, os_version, agent_version, is_online, battery_level, is_supervised, accessibility_enabled, vpn_filter_enabled, last_seen_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(androidId, familyId, 'Pixel 8 (Aarav)', 'android', 'Android 15', '1.0.0', 1, 82, 1, 1, 1, nowIso, nowIso);

  const androidPolicy = createDefaultPolicy(androidId, 'android');
  androidPolicy.appLimits[0].usedTodayMinutes = 34;
  androidPolicy.appLimits[1].usedTodayMinutes = 28;
  androidPolicy.appLimits[2].usedTodayMinutes = 49;
  db.prepare('INSERT INTO device_policies (device_id, version, policy_json, updated_at) VALUES (?, ?, ?, ?)').run(
    androidId,
    1,
    JSON.stringify(androidPolicy),
    nowIso
  );

  // iOS Child Device
  db.prepare(
    'INSERT INTO child_devices (id, family_id, name, platform, os_version, agent_version, is_online, battery_level, is_supervised, accessibility_enabled, vpn_filter_enabled, last_seen_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(iosId, familyId, 'iPhone 15 (Maya)', 'ios', 'iOS 18.2', '1.0.0', 1, 67, 1, 0, 1, nowIso, nowIso);

  const iosPolicy = createDefaultPolicy(iosId, 'ios');
  iosPolicy.appLimits[0].usedTodayMinutes = 22;
  iosPolicy.appLimits[1].usedTodayMinutes = 41;
  db.prepare('INSERT INTO device_policies (device_id, version, policy_json, updated_at) VALUES (?, ?, ?, ?)').run(
    iosId,
    1,
    JSON.stringify(iosPolicy),
    nowIso
  );

  // Sample usage records
  const usageSeed = [
    [androidId, 'com.zhiliaoapp.musically', 'TikTok', 34, 19, 142.5],
    [androidId, 'com.google.android.youtube', 'YouTube', 49, 4, 310.2],
    [androidId, 'com.openai.chatgpt', 'ChatGPT', 18, 2, 12.4],
    [androidId, 'com.whatsapp', 'WhatsApp', 27, 46, 24.8],
    [iosId, 'com.instagram.android', 'Instagram', 41, 31, 98.1],
    [iosId, 'com.zhiliaoapp.musically', 'TikTok', 22, 12, 88.0],
  ] as const;

  for (const [devId, pkg, appName, mins, notifs, mb] of usageSeed) {
    db.prepare(
      'INSERT INTO app_usage (id, device_id, date, package_name, app_name, screen_time_minutes, notification_count, cellular_data_mb, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), devId, today, pkg, appName, mins, notifs, mb, nowIso);
  }

  // Sample 48h TTL notifications (Android only)
  const expires48h = new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString();
  db.prepare(
    'INSERT INTO notifications_sync (id, device_id, app_package, app_name, title, body, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), androidId, 'com.whatsapp', 'WhatsApp', 'School Study Group', 'Are we meeting at the library at 4pm?', nowIso, expires48h);

  db.prepare(
    'INSERT INTO notifications_sync (id, device_id, app_package, app_name, title, body, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), androidId, 'com.discord', 'Discord', 'Gaming Server', 'New voice channel started', nowIso, expires48h);

  // Sample Keyword Alerts (Android Social & AI)
  db.prepare(
    'INSERT INTO keyword_alerts (id, device_id, source_type, app_package, app_name, risk_category, matched_keyword, excerpt_redacted, severity, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    crypto.randomUUID(),
    androidId,
    'ai_chat',
    'com.openai.chatgpt',
    'ChatGPT',
    'self_harm_suicide',
    'worthless',
    '...sometimes I feel worthless at school...',
    'critical',
    nowIso
  );

  db.prepare(
    'INSERT INTO keyword_alerts (id, device_id, source_type, app_package, app_name, risk_category, matched_keyword, excerpt_redacted, severity, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    crypto.randomUUID(),
    androidId,
    'social',
    'com.discord',
    'Discord',
    'scams_grooming',
    'keep this secret',
    '...hey keep this secret from your...',
    'critical',
    nowIso
  );

  // Sample Web Visits
  db.prepare(
    'INSERT INTO web_visits (id, device_id, url, domain, category, action, visited_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), androidId, 'https://khanacademy.org/math', 'khanacademy.org', 'general', 'allowed', nowIso);

  db.prepare(
    'INSERT INTO web_visits (id, device_id, url, domain, category, action, visited_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), androidId, 'https://nordvpn.com', 'nordvpn.com', 'vpn_proxy', 'blocked', nowIso);

  // Sample Geofences & GPS route
  const schoolZoneId = 'geo-school-001';
  db.prepare(
    'INSERT INTO geofences (id, family_id, device_id, name, zone_type, latitude, longitude, radius_meters, alert_on_enter, alert_on_exit, trigger_downtime_on_enter, last_inside_state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(schoolZoneId, familyId, androidId, 'Lincoln High School', 'safe', 37.422, -122.084, 150, 1, 1, 1, 1);

  db.prepare(
    'INSERT INTO geofences (id, family_id, device_id, name, zone_type, latitude, longitude, radius_meters, alert_on_enter, alert_on_exit, trigger_downtime_on_enter, last_inside_state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run('geo-home-001', familyId, androidId, 'Home Safe Zone', 'safe', 37.4275, -122.091, 100, 1, 1, 0, 0);

  const route = [
    [37.4275, -122.091, 0],
    [37.4255, -122.088, 22],
    [37.4235, -122.086, 18],
    [37.4221, -122.0841, 4],
  ];
  route.forEach(([lat, lon, spd], idx) => {
    const t = new Date(now.getTime() - (3 - idx) * 5 * 60 * 1000).toISOString();
    db.prepare(
      'INSERT INTO location_points (id, device_id, latitude, longitude, accuracy_meters, speed_kmh, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), androidId, lat, lon, 8, spd, t);
  });

  // Sample Driving Safety Trip
  db.prepare(
    'INSERT INTO driving_trips (id, device_id, started_at, ended_at, distance_km, max_speed_kmh, speeding_events, hard_braking_events, rapid_acceleration_events) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    crypto.randomUUID(),
    androidId,
    new Date(now.getTime() - 2 * 3600 * 1000).toISOString(),
    new Date(now.getTime() - 90 * 60 * 1000).toISOString(),
    14.6,
    74,
    1,
    0,
    1
  );

  // Sample Unlock Request & Family Chat
  db.prepare(
    'INSERT INTO unlock_requests (id, device_id, family_id, package_name, app_name, reason, requested_minutes, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), androidId, familyId, 'com.zhiliaoapp.musically', 'TikTok', 'Finished math homework, 15 more mins please?', 15, 'pending', nowIso);

  db.prepare(
    'INSERT INTO family_chat (id, family_id, sender_role, sender_name, message_type, content, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), familyId, 'child', 'Aarav', 'text', 'Arrived at school safely!', nowIso);

  db.prepare(
    'INSERT INTO family_chat (id, family_id, sender_role, sender_name, message_type, content, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), familyId, 'parent', 'Alex (Parent)', 'text', 'Great, focus on class and call me after 3 PM.', nowIso);

  return { seeded: true, email: 'parent@vsavcare.demo', password: 'DemoPassword123!' };
}
