'use client';

import React, { useState } from 'react';
import { Lock, Unlock, Activity, Trash2, BookOpen, BarChart3 } from 'lucide-react';
import {
  DEFAULT_STUDY_APPS,
  type ChildDevice,
  type DevicePolicy,
  type InstantBlockMode,
  type WeeklyActivityReport,
} from '@vsavcare/shared';

interface DeviceOverviewProps {
  device: ChildDevice;
  policy: DevicePolicy;
  usage: any[];
  alertsCount: number;
  blockedWebCount: number;
  pendingUnlocks: number;
  weeklyReport: WeeklyActivityReport | null;
  onSavePolicy: (next: DevicePolicy) => void;
  onUpdateLocalPolicy: (next: DevicePolicy) => void;
  onTriggerInstantBlock: (mode: InstantBlockMode) => void;
}

export function DeviceOverview({
  device,
  policy,
  usage,
  alertsCount,
  blockedWebCount,
  pendingUnlocks,
  weeklyReport,
  onSavePolicy,
  onUpdateLocalPolicy,
  onTriggerInstantBlock,
}: DeviceOverviewProps) {
  const [newScheduleName, setNewScheduleName] = useState('Homework Focus');
  const [newScheduleStart, setNewScheduleStart] = useState('16:00');
  const [newScheduleEnd, setNewScheduleEnd] = useState('18:00');

  const totalUsedMinutes = usage.reduce((sum, u) => sum + Number(u.screen_time_minutes || 0), 0);
  const dailyBudget = (policy.totalDailyLimitMinutes || 180) + (policy.bonusRewardMinutesToday || 0);
  const screenTimePct = Math.min(100, Math.round((totalUsedMinutes / Math.max(1, dailyBudget)) * 100));
  const studyWhitelist = policy.studyWhitelistPackages ?? DEFAULT_STUDY_APPS.map((s) => s.packageName);

  return (
    <div className="space-y-6">
      {/* KPI Overview + Donut Gauge */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="glass-panel rounded-2xl border border-slate-800/80 p-4 flex items-center gap-4">
          <svg viewBox="0 0 64 64" className="w-16 h-16 shrink-0 -rotate-90">
            <circle cx="32" cy="32" r="26" fill="none" stroke="#1e293b" strokeWidth="6" />
            <circle
              cx="32"
              cy="32"
              r="26"
              fill="none"
              stroke={screenTimePct > 85 ? '#f43f5e' : '#22d3ee'}
              strokeWidth="6"
              strokeDasharray={`${(screenTimePct / 100) * 163.36} 163.36`}
              strokeLinecap="round"
            />
          </svg>
          <div>
            <div className="text-[11px] text-slate-400 uppercase tracking-wider">Screen Budget</div>
            <div className="text-xl font-bold text-white">
              {totalUsedMinutes}m <span className="text-xs text-slate-400 font-normal">/ {dailyBudget}m</span>
            </div>
            <div className="text-[11px] text-cyan-300">{screenTimePct}% utilized</div>
          </div>
        </div>
        <div className="glass-panel rounded-2xl border border-slate-800/80 p-4 flex flex-col justify-center">
          <div className="text-[11px] text-slate-400 uppercase tracking-wider">Safety Alerts</div>
          <div className="text-2xl font-bold text-rose-300 mt-1">{alertsCount}</div>
          <div className="text-[11px] text-slate-400">Hinglish + AI keyword hits</div>
        </div>
        <div className="glass-panel rounded-2xl border border-slate-800/80 p-4 flex flex-col justify-center">
          <div className="text-[11px] text-slate-400 uppercase tracking-wider">Web Blocks</div>
          <div className="text-2xl font-bold text-amber-300 mt-1">{blockedWebCount}</div>
          <div className="text-[11px] text-slate-400">{policy.blockedCategories.length} active categories</div>
        </div>
        <div className="glass-panel rounded-2xl border border-slate-800/80 p-4 flex flex-col justify-center">
          <div className="text-[11px] text-slate-400 uppercase tracking-wider">Pending Unlocks</div>
          <div className="text-2xl font-bold text-indigo-300 mt-1">{pendingUnlocks}</div>
          <div className="text-[11px] text-slate-400">Bonus today: +{policy.bonusRewardMinutesToday ?? 0}m</div>
        </div>
      </div>

      {/* Study / Exam Focus Mode */}
      <div className="glass-panel rounded-2xl border border-cyan-500/30 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-cyan-400" />
              Study / Exam Focus Mode ({policy.studyFocusModeEnabled ? 'ACTIVE — Study Apps Only' : 'Off'})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Locks all games, social media, and entertainment apps—only selected study &amp; PDF apps can open.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSavePolicy({ ...policy, studyFocusModeEnabled: !policy.studyFocusModeEnabled })}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
              policy.studyFocusModeEnabled
                ? 'bg-cyan-500 text-slate-950 shadow-lg shadow-cyan-500/25'
                : 'bg-slate-900 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/10'
            }`}
          >
            {policy.studyFocusModeEnabled ? 'Disable Study Mode' : 'Activate Study / Exam Mode'}
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {DEFAULT_STUDY_APPS.map((app) => {
            const active = studyWhitelist.includes(app.packageName);
            return (
              <button
                key={app.packageName}
                type="button"
                onClick={() => {
                  const next = active
                    ? studyWhitelist.filter((p) => p !== app.packageName)
                    : [...studyWhitelist, app.packageName];
                  onSavePolicy({ ...policy, studyWhitelistPackages: next });
                }}
                className={`rounded-xl px-3 py-1.5 text-xs border transition ${
                  active
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-800 bg-slate-950 text-slate-500'
                }`}
              >
                {app.appName}
              </button>
            );
          })}
        </div>
      </div>

      {/* Instant Block Bar */}
      <div className="glass-panel rounded-2xl border border-slate-800/80 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            {policy.instantBlockMode !== 'none' ? (
              <Lock className="w-5 h-5 text-rose-400" />
            ) : (
              <Unlock className="w-5 h-5 text-emerald-400" />
            )}
            Instant Block ({policy.instantBlockMode === 'none' ? 'Unlocked' : `Locked: ${policy.instantBlockMode}`})
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">Immediately locks all non-essential apps on {device.name}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['1h', '2h', 'until_midnight', 'manual'] as InstantBlockMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onTriggerInstantBlock(m)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold border transition ${
                policy.instantBlockMode === m
                  ? 'bg-rose-600 border-rose-400 text-white shadow-lg shadow-rose-600/25'
                  : 'bg-slate-950/80 border-slate-700 text-slate-300 hover:border-rose-500/60'
              }`}
            >
              {m === 'until_midnight' ? 'Until Midnight' : m.toUpperCase()}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onTriggerInstantBlock('none')}
            className="rounded-xl bg-emerald-600/20 border border-emerald-500/40 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-600/30"
          >
            Release Lock
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Today's Activity */}
        <div className="glass-panel rounded-2xl border border-slate-800/80 p-5">
          <h3 className="text-base font-semibold text-white mb-4 flex items-center gap-2">
            <Activity className="w-4 h-4 text-cyan-400" /> Today&apos;s Activity (30-Day Rolling)
          </h3>
          <div className="space-y-3.5">
            {usage.map((u) => (
              <div key={u.id} className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-white">{u.app_name}</span>
                  <span className="text-slate-400">
                    <strong className="text-cyan-300">{u.screen_time_minutes}m</strong> • {u.notification_count} notifs •{' '}
                    {Number(u.cellular_data_mb).toFixed(1)} MB
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                  <div
                    className="h-full bg-gradient-to-r from-indigo-500 to-cyan-400 rounded-full"
                    style={{ width: `${Math.min(100, (u.screen_time_minutes / 90) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* App Limits */}
        <div className="glass-panel rounded-2xl border border-slate-800/80 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-white">App Limits &amp; Always Allowed</h3>
            <label className={`flex items-center gap-2 text-xs ${device.platform !== 'android' ? 'opacity-50' : ''}`}>
              <input
                type="checkbox"
                disabled={device.platform !== 'android'}
                checked={policy.autoBlockNewApps}
                onChange={(e) => onSavePolicy({ ...policy, autoBlockNewApps: e.target.checked })}
              />
              Auto-block new apps
            </label>
          </div>
          <div className="space-y-2.5">
            {policy.appLimits.map((rule, idx) => (
              <div key={rule.packageName} className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs">
                <div>
                  <div className="font-semibold text-white">{rule.appName}</div>
                  <div className="text-[11px] text-slate-500">{rule.packageName}</div>
                </div>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 text-slate-300">
                    <input
                      type="checkbox"
                      checked={rule.alwaysAllowed}
                      onChange={(e) => {
                        const next = [...policy.appLimits];
                        next[idx] = { ...rule, alwaysAllowed: e.target.checked };
                        onSavePolicy({ ...policy, appLimits: next });
                      }}
                    />
                    Always Allow
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={600}
                    value={rule.dailyLimitMinutes}
                    onChange={(e) => {
                      const next = [...policy.appLimits];
                      next[idx] = { ...rule, dailyLimitMinutes: Number(e.target.value) };
                      onUpdateLocalPolicy({ ...policy, appLimits: next });
                    }}
                    onBlur={() => onSavePolicy(policy)}
                    className="w-16 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-right text-white"
                  />
                  <span className="text-slate-400">min/d</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Downtime Schedules */}
      <div className="glass-panel rounded-2xl border border-slate-800/80 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">Downtime Schedules</h3>
            <p className="text-xs text-slate-400">Automatically pauses non-allowed apps during bedtime or study windows</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              value={newScheduleName}
              onChange={(e) => setNewScheduleName(e.target.value)}
              placeholder="Schedule name"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-white w-36"
            />
            <input
              type="time"
              value={newScheduleStart}
              onChange={(e) => setNewScheduleStart(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
            />
            <span className="text-slate-400">to</span>
            <input
              type="time"
              value={newScheduleEnd}
              onChange={(e) => setNewScheduleEnd(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (!newScheduleName.trim()) return;
                onSavePolicy({
                  ...policy,
                  downtimeSchedules: [
                    ...policy.downtimeSchedules,
                    {
                      id: crypto.randomUUID(),
                      name: newScheduleName.trim(),
                      enabled: true,
                      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
                      startTime: newScheduleStart,
                      endTime: newScheduleEnd,
                      geofenceId: null,
                    },
                  ],
                });
              }}
              className="rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 px-3.5 py-1.5 font-semibold text-white"
            >
              + Add Schedule
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {policy.downtimeSchedules.map((sched, sIdx) => (
            <div key={sched.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-3 text-xs">
              <div>
                <div className="font-semibold text-white">{sched.name}</div>
                <div className="text-cyan-300/80">
                  {sched.startTime} – {sched.endTime}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-slate-300">
                  <input
                    type="checkbox"
                    checked={sched.enabled}
                    onChange={(e) => {
                      const next = [...policy.downtimeSchedules];
                      next[sIdx] = { ...sched, enabled: e.target.checked };
                      onSavePolicy({ ...policy, downtimeSchedules: next });
                    }}
                  />
                  Active
                </label>
                <button
                  type="button"
                  onClick={() =>
                    onSavePolicy({
                      ...policy,
                      downtimeSchedules: policy.downtimeSchedules.filter((x) => x.id !== sched.id),
                    })
                  }
                  className="text-slate-500 hover:text-rose-400"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Weekly Activity Summary Digest */}
      {weeklyReport && (
        <div className="glass-panel rounded-2xl border border-slate-800/80 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-indigo-400" /> Weekly Activity Digest ({weeklyReport.periodStart} → {weeklyReport.periodEnd})
              </h3>
              <p className="text-xs text-slate-400">
                Total: {weeklyReport.totalScreenMinutes}m • Daily Avg: {weeklyReport.dailyAverageMinutes}m • Blocked Sites: {weeklyReport.blockedWebCount} • Security Events: {weeklyReport.securityEventsCount}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-2 items-end h-24 pt-2">
            {weeklyReport.dailyBreakdown.map((day) => {
              const maxM = Math.max(30, ...weeklyReport.dailyBreakdown.map((d) => d.minutes));
              const hPct = Math.max(8, Math.round((day.minutes / maxM) * 100));
              return (
                <div key={day.date} className="flex flex-col items-center gap-1 h-full justify-end text-[10px] text-slate-400">
                  <span className="text-cyan-300">{day.minutes}m</span>
                  <div className="w-full max-w-8 rounded-t-md bg-gradient-to-t from-indigo-600 to-cyan-400" style={{ height: `${hPct}%` }} />
                  <span>{day.date.slice(5)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
