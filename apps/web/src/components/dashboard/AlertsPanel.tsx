'use client';

import React, { useState } from 'react';
import { Sparkles, Bell } from 'lucide-react';
import {
  MONITORED_CHAT_APPS,
  RISK_CATEGORIES,
  type ChildDevice,
  type DevicePolicy,
  type RiskCategoryId,
} from '@vsavcare/shared';
import { apiFetch } from '@/lib/api';

interface AlertsPanelProps {
  token: string;
  device: ChildDevice;
  policy: DevicePolicy;
  alerts: any[];
  notifications: any[];
  securityEvents: any[];
  sosAlerts: any[];
  onSavePolicy: (next: DevicePolicy) => void;
}

export function AlertsPanel({
  token,
  device,
  policy,
  alerts,
  notifications,
  securityEvents,
  sosAlerts,
  onSavePolicy,
}: AlertsPanelProps) {
  const [concernInput, setConcernInput] = useState('');
  const [expandedSuggestion, setExpandedSuggestion] = useState<{
    suggestedKeywords: string[];
    recommendedCategories: RiskCategoryId[];
  } | null>(null);

  async function handleExpandConcern() {
    if (!concernInput.trim()) return;
    const res = await apiFetch<{ suggestedKeywords: string[]; recommendedCategories: RiskCategoryId[] }>('/api/keywords/expand', {
      token,
      method: 'POST',
      body: JSON.stringify({ concern: concernInput }),
    });
    setExpandedSuggestion(res);
  }

  function applyExpandedKeywords() {
    if (!expandedSuggestion) return;
    const mergedKw = Array.from(new Set([...policy.customKeywords, ...expandedSuggestion.suggestedKeywords]));
    const mergedCats = Array.from(new Set([...policy.enabledRiskCategories, ...expandedSuggestion.recommendedCategories]));
    onSavePolicy({ ...policy, customKeywords: mergedKw, enabledRiskCategories: mergedCats });
    setExpandedSuggestion(null);
    setConcernInput('');
  }

  return (
    <div className="space-y-6">
      {!device.capabilities.socialContentDetection && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
          iOS cannot inspect third-party chat UI trees or sync live notifications. Parents can still manage AI app screen time and Inappropriate Image Detection.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-panel rounded-2xl border border-slate-800/80 p-5 space-y-4">
          <h3 className="text-base font-semibold text-white">AI Hinglish &amp; English Keyword Assistant (11 Risk Categories)</h3>
          <div className="flex gap-2">
            <input
              value={concernInput}
              onChange={(e) => setConcernInput(e.target.value)}
              placeholder="Try: depression, hinglish, vaping, grooming, scam..."
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs text-white"
            />
            <button
              type="button"
              onClick={handleExpandConcern}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Sparkles className="w-3.5 h-3.5" /> Expand
            </button>
          </div>
          {expandedSuggestion && (
            <div className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 p-3 text-xs space-y-2">
              <div className="font-semibold text-cyan-200">AI Suggested Watch Phrases:</div>
              <div className="flex flex-wrap gap-1.5">
                {expandedSuggestion.suggestedKeywords.map((k) => (
                  <span key={k} className="rounded-md bg-slate-900 px-2 py-0.5 text-cyan-300 border border-cyan-500/30">
                    {k}
                  </span>
                ))}
              </div>
              <button type="button" onClick={applyExpandedKeywords} className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white">
                Add to On-Device Watchlist
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
            {RISK_CATEGORIES.map((cat) => {
              const checked = policy.enabledRiskCategories.includes(cat.id);
              return (
                <label
                  key={cat.id}
                  className={`flex items-start gap-2 rounded-xl border p-2.5 text-xs cursor-pointer transition ${
                    checked ? 'border-indigo-500/40 bg-indigo-500/10' : 'border-slate-800 bg-slate-950/70'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...policy.enabledRiskCategories, cat.id]
                        : policy.enabledRiskCategories.filter((c) => c !== cat.id);
                      onSavePolicy({ ...policy, enabledRiskCategories: next });
                    }}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-medium text-white">{cat.label}</div>
                    <div className="text-[10px] text-cyan-300/80">{cat.defaultSeverity.toUpperCase()}</div>
                  </div>
                </label>
              );
            })}
          </div>

          <div className="pt-2 border-t border-slate-800">
            <div className="text-xs font-semibold text-slate-300 mb-2">Monitored Apps (14 Social + ChatGPT, Gemini, Character AI)</div>
            <div className="flex flex-wrap gap-1.5">
              {MONITORED_CHAT_APPS.map((m) => {
                const list = m.kind === 'ai_chat' ? policy.aiMonitoringApps : policy.socialMonitoringApps;
                const active = list.includes(m.packageName);
                return (
                  <button
                    key={m.packageName}
                    type="button"
                    onClick={() => {
                      if (m.kind === 'ai_chat') {
                        const next = active ? policy.aiMonitoringApps.filter((x) => x !== m.packageName) : [...policy.aiMonitoringApps, m.packageName];
                        onSavePolicy({ ...policy, aiMonitoringApps: next });
                      } else {
                        const next = active ? policy.socialMonitoringApps.filter((x) => x !== m.packageName) : [...policy.socialMonitoringApps, m.packageName];
                        onSavePolicy({ ...policy, socialMonitoringApps: next });
                      }
                    }}
                    className={`rounded-lg px-2.5 py-1 text-[11px] border transition ${
                      active ? 'bg-indigo-600/25 border-cyan-500/50 text-cyan-200' : 'bg-slate-950 border-slate-800 text-slate-500'
                    }`}
                  >
                    {m.appName}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="glass-panel rounded-2xl border border-slate-800/80 p-5 space-y-3">
            <h3 className="text-base font-semibold text-white">Advanced Child Security Shields</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              {[
                { key: 'settingsTamperGuardEnabled', label: 'Settings & Uninstall Tamper Guard (Android)', defaultVal: true },
                { key: 'blockAppInstallsEnabled', label: 'Block Unauthorized APK Installs (Android)', defaultVal: true },
                { key: 'safeSearchEnabled', label: 'Enforce SafeSearch & Anti-Bypass', defaultVal: true },
                { key: 'phishingLinkGuardEnabled', label: 'Phishing & Scam Link Guard', defaultVal: true },
                { key: 'sosEnabled', label: 'Child SOS Panic + 30s Audio', defaultVal: true },
                { key: 'inappropriateImageDetectionEnabled', label: 'Inappropriate Image Scanner', defaultVal: true },
              ].map((toggle) => {
                const val = Boolean((policy as any)[toggle.key] ?? toggle.defaultVal);
                return (
                  <label key={toggle.key} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2.5 cursor-pointer">
                    <span className="text-slate-200">{toggle.label}</span>
                    <input
                      type="checkbox"
                      checked={val}
                      onChange={(e) => onSavePolicy({ ...policy, [toggle.key]: e.target.checked })}
                    />
                  </label>
                );
              })}
            </div>
          </div>

          {sosAlerts.length > 0 && (
            <div className="glass-panel rounded-2xl border border-rose-500/40 p-5 space-y-2.5">
              <h3 className="text-base font-semibold text-rose-200">SOS Panic History &amp; 30s Ambient Audio</h3>
              {sosAlerts.slice(0, 5).map((s) => (
                <div key={s.id} className="rounded-xl border border-rose-500/30 bg-rose-950/40 p-3 text-xs space-y-1.5">
                  <div className="flex justify-between text-white font-semibold">
                    <span>{s.note}</span>
                    <span className="text-rose-300">{s.acknowledged ? 'ACK' : 'ACTIVE'}</span>
                  </div>
                  <div className="text-slate-400">
                    {s.latitude != null && s.longitude != null ? `GPS: ${Number(s.latitude).toFixed(5)}, ${Number(s.longitude).toFixed(5)}` : 'No GPS'} •{' '}
                    {new Date(s.createdAt).toLocaleString()}
                  </div>
                  {s.audioBase64 && (
                    <audio controls className="w-full h-8 mt-1" src={`data:audio/mp4;base64,${s.audioBase64}`} />
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="glass-panel rounded-2xl border border-slate-800/80 p-5">
            <h3 className="text-base font-semibold text-white mb-3">Tamper, Safe-Mode, Low Battery &amp; Offline Events</h3>
            {securityEvents.length === 0 ? (
              <p className="text-xs text-slate-500">No tamper or security incidents recorded.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {securityEvents.map((ev) => (
                  <div key={ev.id} className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
                    <div className="flex justify-between font-semibold text-amber-200">
                      <span className="uppercase">{ev.event_type || ev.eventType}</span>
                      <span className="uppercase">{ev.severity}</span>
                    </div>
                    <div className="text-slate-300 mt-1">{ev.details}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="glass-panel rounded-2xl border border-slate-800/80 p-5">
            <h3 className="text-base font-semibold text-white mb-3">Keyword &amp; Image Alerts (Privacy-Safe Snippets)</h3>
            {alerts.length === 0 ? (
              <p className="text-xs text-slate-500">No risk alerts triggered.</p>
            ) : (
              <div className="space-y-2.5 max-h-52 overflow-y-auto">
                {alerts.map((a) => (
                  <div key={a.id} className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs">
                    <div className="flex justify-between font-semibold text-rose-200">
                      <span>{a.app_name || a.appName} • {a.risk_category || a.riskCategory}</span>
                      <span className="uppercase rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px]">{a.severity}</span>
                    </div>
                    <div className="text-slate-300 mt-1">
                      Matched: <code className="text-rose-300">{a.matched_keyword || a.matchedKeyword}</code> — {a.excerpt_redacted || a.excerptRedacted}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="glass-panel rounded-2xl border border-slate-800/80 p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <Bell className="w-4 h-4 text-cyan-400" /> Synced Notifications
              </h3>
              <span className="text-[11px] rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-emerald-300">
                48h Auto-Purge TTL
              </span>
            </div>
            {notifications.length === 0 ? (
              <p className="text-xs text-slate-500">No synced notifications available.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {notifications.map((n) => (
                  <div key={n.id} className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs">
                    <div className="flex justify-between text-slate-400 mb-1">
                      <span className="font-semibold text-white">{n.app_name}</span>
                      <span>Expires {new Date(n.expires_at).toLocaleString()}</span>
                    </div>
                    <div className="text-slate-200 font-medium">{n.title}</div>
                    <div className="text-slate-400">{n.body}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
