import type { WeeklyActivityReport } from '@vsavcare/shared';
import { db } from '../db.js';

export function buildWeeklyReport(deviceId: string, deviceName: string, now = new Date()): WeeklyActivityReport {
  const end = now.toISOString().slice(0, 10);
  const startDate = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
  const start = startDate.toISOString().slice(0, 10);
  const startIso = startDate.toISOString();

  const usageRows = db
    .prepare('SELECT date, package_name, app_name, screen_time_minutes FROM app_usage WHERE device_id = ? AND date >= ? AND date <= ?')
    .all(deviceId, start, end) as Array<{ date: string; package_name: string; app_name: string; screen_time_minutes: number }>;

  let totalMinutes = 0;
  const byApp = new Map<string, { packageName: string; appName: string; totalMinutes: number }>();
  const byDate = new Map<string, number>();

  for (let i = 0; i < 7; i++) {
    const d = new Date(startDate.getTime() + i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    byDate.set(d, 0);
  }

  for (const row of usageRows) {
    const mins = Number(row.screen_time_minutes || 0);
    totalMinutes += mins;
    byDate.set(row.date, (byDate.get(row.date) ?? 0) + mins);
    const existing = byApp.get(row.package_name);
    if (existing) {
      existing.totalMinutes += mins;
    } else {
      byApp.set(row.package_name, { packageName: row.package_name, appName: row.app_name, totalMinutes: mins });
    }
  }

  const blockedWeb = db
    .prepare("SELECT count(*) as c FROM web_visits WHERE device_id = ? AND action = 'blocked' AND visited_at >= ?")
    .get(deviceId, startIso) as { c: number };
  const alertsCount = db
    .prepare('SELECT count(*) as c FROM keyword_alerts WHERE device_id = ? AND created_at >= ?')
    .get(deviceId, startIso) as { c: number };
  const secCount = db
    .prepare('SELECT count(*) as c FROM security_events WHERE device_id = ? AND created_at >= ?')
    .get(deviceId, startIso) as { c: number };

  const topApps = Array.from(byApp.values())
    .sort((a, b) => b.totalMinutes - a.totalMinutes)
    .slice(0, 5);

  const dailyBreakdown = Array.from(byDate.entries()).map(([date, minutes]) => ({ date, minutes }));

  return {
    deviceId,
    deviceName,
    periodStart: start,
    periodEnd: end,
    totalScreenMinutes: totalMinutes,
    dailyAverageMinutes: Math.round(totalMinutes / 7),
    blockedWebCount: Number(blockedWeb.c || 0),
    safetyAlertsCount: Number(alertsCount.c || 0),
    securityEventsCount: Number(secCount.c || 0),
    topApps,
    dailyBreakdown,
  };
}
