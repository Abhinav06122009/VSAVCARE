'use client';

import React from 'react';
import Link from 'next/link';
import { Shield, Smartphone, Plus, LogOut, Battery, Trash2, Download } from 'lucide-react';
import type { ChildDevice } from '@vsavcare/shared';

interface SidebarProps {
  familyName?: string;
  userName: string;
  devices: ChildDevice[];
  selectedDeviceId: string | null;
  selectedDevice: ChildDevice | null;
  onSelectDevice: (id: string) => void;
  onDeleteDevice: (id: string) => void;
  onOpenPairing: () => void;
  onLogout: () => void;
}

export function Sidebar({
  familyName,
  userName,
  devices,
  selectedDeviceId,
  selectedDevice,
  onSelectDevice,
  onDeleteDevice,
  onOpenPairing,
  onLogout,
}: SidebarProps) {
  return (
    <aside className="w-full lg:w-80 border-b lg:border-b-0 lg:border-r border-slate-800/80 glass-panel p-5 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-indigo-500/30 to-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shadow-lg shadow-cyan-500/10">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-white tracking-tight flex items-center gap-1.5">
                VSAVCARE
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-pulse" />
              </div>
              <div className="text-[11px] text-slate-400">{familyName || 'Guardian OS'}</div>
            </div>
          </div>
          <Link
            href="/downloads"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-[11px] font-medium text-cyan-300 hover:border-cyan-400/60"
          >
            <Download className="w-3 h-3" /> APKs
          </Link>
        </div>

        <div className="flex items-center justify-between mb-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
            Bound Fleet ({devices.length})
          </span>
          <button
            type="button"
            onClick={onOpenPairing}
            className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-md shadow-indigo-600/25 hover:brightness-110 transition"
          >
            <Plus className="w-3.5 h-3.5" /> Pair Child
          </button>
        </div>

        <div className="space-y-2.5 mb-6">
          {devices.map((d) => {
            const selected = d.id === selectedDeviceId;
            return (
              <div
                key={d.id}
                className={`rounded-2xl border p-3.5 transition ${
                  selected
                    ? 'border-cyan-400/60 bg-gradient-to-br from-indigo-500/15 to-cyan-500/10 shadow-lg shadow-cyan-500/10'
                    : 'border-slate-800/80 bg-slate-900/60 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectDevice(d.id)}
                    className="flex-1 text-left font-semibold text-sm text-white flex items-center gap-2"
                  >
                    <Smartphone className={`w-4 h-4 shrink-0 ${selected ? 'text-cyan-300' : 'text-indigo-400'}`} />
                    <span className="truncate">{d.name}</span>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        d.isOnline ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-slate-600'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => onDeleteDevice(d.id)}
                      title="Remove device"
                      className="text-slate-500 hover:text-rose-400 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectDevice(d.id)}
                  className="w-full mt-2 flex items-center justify-between text-[11px] text-slate-400"
                >
                  <span className="uppercase font-semibold tracking-wide text-slate-300">
                    {d.platform} • {d.osVersion}
                  </span>
                  <span className={`flex items-center gap-1 font-medium ${d.batteryLevel <= 15 ? 'text-rose-400' : 'text-emerald-300'}`}>
                    <Battery className="w-3 h-3" /> {d.batteryLevel}%
                  </span>
                </button>
              </div>
            );
          })}
        </div>

        {selectedDevice && (
          <div className="glass-card rounded-2xl border border-slate-800/90 p-3.5 text-[11px] space-y-2">
            <div className="font-semibold text-cyan-300 uppercase tracking-wider text-[10px]">
              Device Shield Matrix
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Live Screen / Cam / Audio</span>
              <span className={selectedDevice.capabilities.liveScreenMirroring ? 'text-emerald-400 font-medium' : 'text-amber-400'}>
                {selectedDevice.capabilities.liveScreenMirroring ? 'WebRTC Ready' : 'iOS Restricted'}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Accessibility Monitor</span>
              <span className={selectedDevice.accessibilityEnabled ? 'text-emerald-400 font-medium' : 'text-slate-500'}>
                {selectedDevice.accessibilityEnabled ? 'ACTIVE' : 'OFF'}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>VPN Web DNS Tunnel</span>
              <span className={selectedDevice.vpnFilterEnabled ? 'text-emerald-400 font-medium' : 'text-slate-500'}>
                {selectedDevice.vpnFilterEnabled ? 'ACTIVE' : 'OFF'}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Tamper / Supervision</span>
              <span className={selectedDevice.isSupervised ? 'text-emerald-400 font-medium' : 'text-slate-500'}>
                {selectedDevice.isSupervised ? 'ENROLLED' : 'Standard'}
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="pt-4 mt-4 border-t border-slate-800/80 flex items-center justify-between text-xs">
        <span className="text-slate-300 font-medium truncate">{userName}</span>
        <button type="button" onClick={onLogout} className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-400 transition">
          <LogOut className="w-3.5 h-3.5" /> Sign Out
        </button>
      </div>
    </aside>
  );
}
