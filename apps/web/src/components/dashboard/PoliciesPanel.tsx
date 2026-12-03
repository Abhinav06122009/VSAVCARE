'use client';

import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { WEB_CATEGORIES, type ChildDevice, type DevicePolicy } from '@vsavcare/shared';

interface PoliciesPanelProps {
  device: ChildDevice;
  policy: DevicePolicy;
  webVisits: any[];
  onSavePolicy: (next: DevicePolicy) => void;
}

export function PoliciesPanel({ device, policy, webVisits, onSavePolicy }: PoliciesPanelProps) {
  const [newBlacklistDomain, setNewBlacklistDomain] = useState('');
  const [newWhitelistDomain, setNewWhitelistDomain] = useState('');
  const [newWebLimitDomain, setNewWebLimitDomain] = useState('');
  const [newWebLimitMins, setNewWebLimitMins] = useState('30');

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-2xl border border-slate-800/80 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-semibold text-white">Website Restrictions (30 Categories)</h3>
            <p className="text-xs text-slate-400">Enforced via Android VpnService local DNS tunnel or iOS ManagedSettings / Safe Browser</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(['unrestricted', 'blacklist', 'whitelist'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onSavePolicy({ ...policy, webFilterMode: mode })}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold capitalize border transition ${
                  policy.webFilterMode === mode
                    ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 border-cyan-400 text-white'
                    : 'bg-slate-950 border-slate-700 text-slate-300'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 mb-4">
          {WEB_CATEGORIES.map((cat) => {
            const blocked = policy.blockedCategories.includes(cat.id);
            return (
              <label
                key={cat.id}
                className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-xs cursor-pointer transition ${
                  blocked ? 'border-rose-500/40 bg-rose-500/10 text-rose-200' : 'border-slate-800 bg-slate-950/80 text-slate-400'
                }`}
              >
                <input
                  type="checkbox"
                  checked={blocked}
                  onChange={(e) => {
                    const next = e.target.checked
                      ? [...policy.blockedCategories, cat.id]
                      : policy.blockedCategories.filter((x) => x !== cat.id);
                    onSavePolicy({ ...policy, blockedCategories: next });
                  }}
                />
                <span className="truncate">{cat.label}</span>
              </label>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-2 items-center pt-3 border-t border-slate-800">
          <input
            value={newBlacklistDomain}
            onChange={(e) => setNewBlacklistDomain(e.target.value)}
            placeholder="Add domain to blacklist (e.g. omegle.com)"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white w-64"
          />
          <button
            type="button"
            onClick={() => {
              if (!newBlacklistDomain.trim()) return;
              onSavePolicy({
                ...policy,
                webBlacklist: Array.from(new Set([...policy.webBlacklist, newBlacklistDomain.trim().toLowerCase()])),
              });
              setNewBlacklistDomain('');
            }}
            className="rounded-xl bg-rose-600/80 hover:bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
          >
            + Block Domain
          </button>
          <div className="flex flex-wrap gap-1.5 ml-2">
            {policy.webBlacklist.map((d) => (
              <span key={d} className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 text-xs text-rose-200">
                {d}
                <button type="button" onClick={() => onSavePolicy({ ...policy, webBlacklist: policy.webBlacklist.filter((x) => x !== d) })}>×</button>
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 items-center pt-3 mt-3 border-t border-slate-800">
          <input
            value={newWhitelistDomain}
            onChange={(e) => setNewWhitelistDomain(e.target.value)}
            placeholder="Add domain to whitelist (e.g. khanacademy.org)"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white w-64"
          />
          <button
            type="button"
            onClick={() => {
              if (!newWhitelistDomain.trim()) return;
              onSavePolicy({
                ...policy,
                webWhitelist: Array.from(new Set([...policy.webWhitelist, newWhitelistDomain.trim().toLowerCase()])),
              });
              setNewWhitelistDomain('');
            }}
            className="rounded-xl bg-emerald-600/80 hover:bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
          >
            + Allow Domain
          </button>
          <div className="flex flex-wrap gap-1.5 ml-2">
            {policy.webWhitelist.map((d) => (
              <span key={d} className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-xs text-emerald-200">
                {d}
                <button type="button" onClick={() => onSavePolicy({ ...policy, webWhitelist: policy.webWhitelist.filter((x) => x !== d) })}>×</button>
              </span>
            ))}
          </div>
        </div>
      </div>

      {device.capabilities.webTimeLimits && (
        <div className="glass-panel rounded-2xl border border-cyan-500/30 p-5 space-y-3">
          <h3 className="text-base font-semibold text-white">iOS Exclusive: Per-URL Web Time Limits</h3>
          <div className="flex gap-2">
            <input
              value={newWebLimitDomain}
              onChange={(e) => setNewWebLimitDomain(e.target.value)}
              placeholder="Domain (e.g. youtube.com)"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
            />
            <input
              type="number"
              value={newWebLimitMins}
              onChange={(e) => setNewWebLimitMins(e.target.value)}
              className="w-20 rounded-xl border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (!newWebLimitDomain.trim()) return;
                onSavePolicy({
                  ...policy,
                  webTimeLimits: [
                    ...policy.webTimeLimits,
                    { id: crypto.randomUUID(), domain: newWebLimitDomain.trim().toLowerCase(), dailyLimitMinutes: Number(newWebLimitMins) },
                  ],
                });
                setNewWebLimitDomain('');
              }}
              className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Add URL Limit
            </button>
          </div>
          <div className="space-y-2">
            {policy.webTimeLimits.map((w) => (
              <div key={w.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs">
                <span>{w.domain} — {w.dailyLimitMinutes} min/day</span>
                <button
                  type="button"
                  onClick={() => onSavePolicy({ ...policy, webTimeLimits: policy.webTimeLimits.filter((x) => x.id !== w.id) })}
                  className="text-slate-500 hover:text-rose-400"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="glass-panel rounded-2xl border border-slate-800/80 p-5">
        <h3 className="text-base font-semibold text-white mb-3">Visited &amp; Blocked URL History</h3>
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {webVisits.map((v) => (
            <div key={v.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2 text-xs">
              <div>
                <span className="font-medium text-white">{v.domain}</span>{' '}
                <span className="text-slate-500">({v.category})</span>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 font-semibold uppercase text-[10px] ${
                  v.action === 'blocked' ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {v.action}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
