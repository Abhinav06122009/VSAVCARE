'use client';

import React, { useState } from 'react';
import { CheckCircle2, XCircle, Gift } from 'lucide-react';
import type { ChildDevice } from '@vsavcare/shared';

interface FamilyPanelProps {
  device: ChildDevice;
  unlockRequests: any[];
  rewards: any[];
  chatMessages: any[];
  familyInfo: { family: any; consents: any[] } | null;
  onResolveUnlock: (id: string, status: 'approved' | 'denied') => void;
  onGrantReward: (title: string, bonusMinutes: number) => void;
  onSendChat: (text: string) => void;
  onRunPurge: () => void;
}

export function FamilyPanel({
  device,
  unlockRequests,
  rewards,
  chatMessages,
  familyInfo,
  onResolveUnlock,
  onGrantReward,
  onSendChat,
  onRunPurge,
}: FamilyPanelProps) {
  const [chatInput, setChatInput] = useState('');
  const [rewardTitle, setRewardTitle] = useState('Completed Math Homework');
  const [rewardMinutes, setRewardMinutes] = useState('20');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="space-y-6">
        {/* Unlock Requests */}
        <div className="glass-panel rounded-2xl border border-slate-800/80 p-5">
          <h3 className="text-base font-semibold text-white mb-3">App Unlock Requests</h3>
          {unlockRequests.length === 0 ? (
            <p className="text-xs text-slate-500">No unlock requests.</p>
          ) : (
            <div className="space-y-2.5">
              {unlockRequests.map((r) => (
                <div key={r.id} className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-white">
                      {r.app_name} (+{r.requested_minutes} min)
                    </div>
                    <div className="text-slate-400">{r.reason}</div>
                  </div>
                  {r.status === 'pending' ? (
                    <div className="flex gap-2">
                      <button type="button" onClick={() => onResolveUnlock(r.id, 'approved')} className="text-emerald-400 hover:text-emerald-300" title="Approve">
                        <CheckCircle2 className="w-5 h-5" />
                      </button>
                      <button type="button" onClick={() => onResolveUnlock(r.id, 'denied')} className="text-rose-400 hover:text-rose-300" title="Deny">
                        <XCircle className="w-5 h-5" />
                      </button>
                    </div>
                  ) : (
                    <span className="uppercase font-semibold text-slate-400">{r.status}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Bonus Screen-Time Rewards */}
        <div className="glass-panel rounded-2xl border border-emerald-500/30 p-5 space-y-3">
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <Gift className="w-4 h-4 text-emerald-400" /> Reward Bonus Screen Time ({device.name})
          </h3>
          <div className="flex flex-wrap gap-2 text-xs">
            <input
              value={rewardTitle}
              onChange={(e) => setRewardTitle(e.target.value)}
              placeholder="Reason (e.g. Chores / Homework)"
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
            />
            <input
              type="number"
              min={5}
              max={240}
              value={rewardMinutes}
              onChange={(e) => setRewardMinutes(e.target.value)}
              className="w-20 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (!rewardTitle.trim()) return;
                onGrantReward(rewardTitle.trim(), Number(rewardMinutes) || 15);
              }}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-1.5 font-semibold text-white"
            >
              + Grant Reward
            </button>
          </div>
          {rewards.length > 0 && (
            <div className="space-y-1.5 max-h-32 overflow-y-auto pt-1">
              {rewards.map((rw) => (
                <div key={rw.id} className="flex justify-between rounded-lg bg-slate-950/70 px-3 py-1.5 text-xs text-slate-300">
                  <span>{rw.title}</span>
                  <span className="text-emerald-300 font-semibold">+{rw.bonus_minutes || rw.bonusMinutes}m</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Admin Code & COPPA */}
        <div className="glass-panel rounded-2xl border border-slate-800/80 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-white">Admin Code &amp; COPPA / GDPR-K Compliance</h3>
            <button
              type="button"
              onClick={onRunPurge}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-cyan-300 hover:border-cyan-500"
            >
              Run TTL Purge Now
            </button>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-xs space-y-1.5">
            <div>
              Tamper / Uninstall Admin Code:{' '}
              <code className="text-cyan-300 font-bold text-sm">{familyInfo?.family?.admin_code}</code>
            </div>
            {familyInfo?.consents?.map((c) => (
              <div key={c.id} className="text-slate-400">
                Consent: {c.jurisdiction} • {c.verifiable_consent_method} • Age: {c.child_age_bracket} • Usage TTL:{' '}
                {c.retention_days_usage}d • Notif TTL: {c.retention_hours_notifications}h
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="glass-panel rounded-2xl border border-slate-800/80 p-5 flex flex-col h-[520px]">
        <h3 className="text-base font-semibold text-white mb-3">Family Group Chat</h3>
        <div className="flex-1 overflow-y-auto space-y-2.5 mb-3 pr-1">
          {chatMessages.map((m) => (
            <div
              key={m.id}
              className={`rounded-2xl px-3.5 py-2.5 text-xs max-w-[85%] ${
                m.sender_role === 'parent' || m.senderRole === 'parent'
                  ? 'ml-auto bg-gradient-to-r from-indigo-600 to-cyan-600 text-white'
                  : 'bg-slate-800/90 text-slate-200 border border-slate-700'
              }`}
            >
              <div className="text-[10px] opacity-75 mb-0.5">{m.sender_name || m.senderName}</div>
              <div>{m.content}</div>
            </div>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!chatInput.trim()) return;
            onSendChat(chatInput.trim());
            setChatInput('');
          }}
          className="flex gap-2"
        >
          <input
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="Message your family group..."
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs text-white"
          />
          <button type="submit" className="rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 px-4 py-2 text-xs font-semibold text-white">
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
