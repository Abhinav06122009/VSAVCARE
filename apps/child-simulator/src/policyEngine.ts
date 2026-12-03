import type { DevicePolicy } from '@vsavcare/shared';

export interface AppLaunchDecision {
  allowed: boolean;
  reason: string;
}

/**
 * Local offline-capable policy evaluator mirroring Android PolicyRepository
 * and iOS ManagedSettings/DeviceActivity enforcement.
 */
export function evaluateAppLaunch(policy: DevicePolicy, packageName: string, now = new Date()): AppLaunchDecision {
  const appRule = policy.appLimits.find((a) => a.packageName === packageName);

  if (appRule?.alwaysAllowed) {
    return { allowed: true, reason: 'Always Allowed app' };
  }

  // 1. Instant Block check
  if (policy.instantBlockMode !== 'none') {
    if (!policy.instantBlockExpiresAt || new Date(policy.instantBlockExpiresAt) > now) {
      return { allowed: false, reason: `Instant Block active (${policy.instantBlockMode})` };
    }
  }

  // 2. Downtime Schedule check
  const day = now.getDay();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  for (const sched of policy.downtimeSchedules) {
    if (!sched.enabled || !sched.daysOfWeek.includes(day)) continue;
    if (isWithinTimeRange(hhmm, sched.startTime, sched.endTime)) {
      return { allowed: false, reason: `Downtime active: ${sched.name}` };
    }
  }

  // 3. Total Daily Limit check
  if (policy.totalDailyLimitMinutes !== null) {
    const totalUsed = policy.appLimits.reduce((acc, a) => acc + a.usedTodayMinutes, 0);
    if (totalUsed >= policy.totalDailyLimitMinutes) {
      return { allowed: false, reason: `Total daily screen limit (${policy.totalDailyLimitMinutes}m) reached` };
    }
  }

  // 4. Individual App Limit check
  if (appRule) {
    if (appRule.dailyLimitMinutes === 0) {
      return { allowed: false, reason: `${appRule.appName} is blocked by parent` };
    }
    if (appRule.usedTodayMinutes >= appRule.dailyLimitMinutes) {
      return { allowed: false, reason: `${appRule.appName} daily limit (${appRule.dailyLimitMinutes}m) reached` };
    }
  }

  return { allowed: true, reason: 'Allowed by policy' };
}

function isWithinTimeRange(current: string, start: string, end: string): boolean {
  if (start <= end) {
    return current >= start && current < end;
  }
  // Overnight window (e.g. 21:30 -> 06:30)
  return current >= start || current < end;
}
