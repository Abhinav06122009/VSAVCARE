'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Shield,
  Smartphone,
  Clock,
  Radio,
  AlertOctagon,
  Globe,
  MapPin,
  MessageSquare,
  Plus,
  LogOut,
  Battery,
  Lock,
  Unlock,
  Sparkles,
  CheckCircle2,
  XCircle,
  Bell,
  Trash2,
  Download,
  Activity,
  RefreshCw,
} from 'lucide-react';
import {
  MONITORED_CHAT_APPS,
  RISK_CATEGORIES,
  WEB_CATEGORIES,
  type ChildDevice,
  type DevicePolicy,
  type InstantBlockMode,
  type RiskCategoryId,
  type WsSignalMessage,
} from '@vsavcare/shared';
import { apiFetch, WS_BASE } from '@/lib/api';
import { LiveMediaPanel } from './LiveMediaPanel';
import { GeofenceMap } from './GeofenceMap';

type TabId = 'usage' | 'live' | 'safety' | 'web' | 'location' | 'family';

interface DashboardShellProps {
  token: string;
  user: { id: string; familyId: string; name: string; email: string; role: string };
  onLogout: () => void;
}

export function DashboardShell({ token, user, onLogout }: DashboardShellProps) {
  const [devices, setDevices] = useState<ChildDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>('usage');
  const [policy, setPolicy] = useState<DevicePolicy | null>(null);
  const [usage, setUsage] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [webVisits, setWebVisits] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [geofences, setGeofences] = useState<any[]>([]);
  const [drivingTrips, setDrivingTrips] = useState<any[]>([]);
  const [unlockRequests, setUnlockRequests] = useState<any[]>([]);
  const [chatMessages, setChatMessages] = useState<any[]>([]);
  const [sosAlerts, setSosAlerts] = useState<any[]>([]);
  const [securityEvents, setSecurityEvents] = useState<any[]>([]);
  const [familyInfo, setFamilyInfo] = useState<{ family: any; consents: any[] } | null>(null);

  const [pairingModal, setPairingModal] = useState<{ code: string; expiresAt: string; qrPayload: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [concernInput, setConcernInput] = useState('');
  const [expandedSuggestion, setExpandedSuggestion] = useState<{ suggestedKeywords: string[]; recommendedCategories: RiskCategoryId[] } | null>(null);
  const [newBlacklistDomain, setNewBlacklistDomain] = useState('');
  const [newWhitelistDomain, setNewWhitelistDomain] = useState('');
  const [newScheduleName, setNewScheduleName] = useState('Homework Focus');
  const [newScheduleStart, setNewScheduleStart] = useState('16:00');
  const [newScheduleEnd, setNewScheduleEnd] = useState('18:00');
  const [wsConnected, setWsConnected] = useState(false);
  const [newWebLimitDomain, setNewWebLimitDomain] = useState('');
  const [newWebLimitMins, setNewWebLimitMins] = useState('30');
  const [chatInput, setChatInput] = useState('');
  const [lastRtcSignal, setLastRtcSignal] = useState<Extract<WsSignalMessage, { type: 'webrtc_signal' }> | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const selectedDevice = devices.find((d) => d.id === selectedDeviceId) || null;

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }

  async function loadFamilyAndDevices() {
    const [devRes, famRes, reqRes, chatRes] = await Promise.all([
      apiFetch<{ devices: ChildDevice[] }>('/api/devices', { token }),
      apiFetch<{ family: any; consents: any[] }>('/api/family', { token }),
      apiFetch<{ requests: any[] }>('/api/unlock-requests', { token }),
      apiFetch<{ messages: any[] }>('/api/chat', { token }),
    ]);
    setDevices(devRes.devices);
    setFamilyInfo(famRes);
    setUnlockRequests(reqRes.requests);
    setChatMessages(chatRes.messages);
    if (!selectedDeviceId && devRes.devices.length > 0) {
      setSelectedDeviceId(devRes.devices[0].id);
    }
  }

  async function loadDeviceDetails(device: ChildDevice) {
    const [polRes, useRes, alertRes, webRes, locRes, geoRes, driveRes, sosRes, secRes] = await Promise.all([
      apiFetch<{ policy: DevicePolicy }>(`/api/devices/${device.id}/policy`, { token }),
      apiFetch<{ records: any[] }>(`/api/devices/${device.id}/usage`, { token }),
      apiFetch<{ alerts: any[] }>(`/api/devices/${device.id}/alerts`, { token }),
      apiFetch<{ logs: any[] }>(`/api/devices/${device.id}/web-visits`, { token }),
      apiFetch<{ points: any[] }>(`/api/devices/${device.id}/locations`, { token }),
      apiFetch<{ zones: any[] }>(`/api/devices/${device.id}/geofences`, { token }),
      apiFetch<{ trips: any[] }>(`/api/devices/${device.id}/driving-trips`, { token }),
      apiFetch<{ alerts: any[] }>(`/api/devices/${device.id}/sos`, { token }),
      apiFetch<{ events: any[] }>(`/api/devices/${device.id}/security-events`, { token }),
    ]);
    setPolicy(polRes.policy);
    setUsage(useRes.records);
    setAlerts(alertRes.alerts);
    setWebVisits(webRes.logs);
    setLocations(locRes.points);
    setGeofences(geoRes.zones);
    setDrivingTrips(driveRes.trips);
    setSosAlerts(sosRes.alerts);
    setSecurityEvents(secRes.events);

    if (device.capabilities.notificationsSync) {
      const notifRes = await apiFetch<{ notifications: any[] }>(`/api/devices/${device.id}/notifications`, { token });
      setNotifications(notifRes.notifications);
    } else {
      setNotifications([]);
    }
  }

  useEffect(() => {
    loadFamilyAndDevices().catch(console.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (selectedDevice) {
      loadDeviceDetails(selectedDevice).catch(console.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDeviceId]);

  useEffect(() => {
    const ws = new WebSocket(WS_BASE);
    wsRef.current = ws;
    ws.onopen = () => {
      setWsConnected(true);
      ws.send(JSON.stringify({ type: 'auth', token }));
    };
    ws.onclose = () => setWsConnected(false);
    ws.onerror = () => setWsConnected(false);
    ws.onmessage = (evt) => {
      const msg = JSON.parse(evt.data) as WsSignalMessage;
      if (msg.type === 'webrtc_signal') {
        setLastRtcSignal(msg);
      } else if (msg.type === 'device_status') {
        setDevices((prev) =>
          prev.map((d) => (d.id === msg.deviceId ? { ...d, isOnline: msg.isOnline, batteryLevel: msg.batteryLevel } : d))
        );
      } else if (msg.type === 'policy_updated' && msg.deviceId === selectedDeviceId) {
        setPolicy(msg.policy);
      } else if (msg.type === 'alert_created') {
        showToast(`Risk Alert (${msg.alert.appName}): "${msg.alert.matchedKeyword}"`);
        if (msg.alert.deviceId === selectedDeviceId) {
          setAlerts((prev) => [msg.alert, ...prev]);
        }
      } else if (msg.type === 'geofence_alert') {
        showToast(`Geofence: ${msg.transition.toUpperCase()} ${msg.zoneName}`);
      } else if (msg.type === 'unlock_request') {
        showToast(`Unlock request for ${msg.request.appName} (${msg.request.requestedMinutes}m)`);
        setUnlockRequests((prev) => [msg.request, ...prev]);
      } else if (msg.type === 'chat_message') {
        setChatMessages((prev) => [...prev, msg.message]);
      } else if (msg.type === 'sos_alert') {
        showToast(`EMERGENCY SOS from child device!`);
        if (msg.sos.deviceId === selectedDeviceId) {
          setSosAlerts((prev) => [msg.sos, ...prev]);
        }
      } else if (msg.type === 'security_event') {
        showToast(`Security Alert: ${msg.event.eventType}`);
        if (msg.event.deviceId === selectedDeviceId) {
          setSecurityEvents((prev) => [msg.event, ...prev]);
        }
      }
    };
    return () => ws.close();
  }, [token, selectedDeviceId]);

  async function savePolicy(nextPolicy: DevicePolicy) {
    if (!selectedDevice) return;
    const res = await apiFetch<{ policy: DevicePolicy }>(`/api/devices/${selectedDevice.id}/policy`, {
      token,
      method: 'PUT',
      body: JSON.stringify(nextPolicy),
    });
    setPolicy(res.policy);
    showToast(`Policy v${res.policy.version} synced to ${selectedDevice.name}`);
  }

  async function triggerInstantBlock(mode: InstantBlockMode) {
    if (!selectedDevice) return;
    const res = await apiFetch<{ policy: DevicePolicy }>(`/api/devices/${selectedDevice.id}/instant-block`, {
      token,
      method: 'POST',
      body: JSON.stringify({ mode }),
    });
    setPolicy(res.policy);
    showToast(mode === 'none' ? 'Instant Block released' : `Instant Block active (${mode})`);
  }

  async function generatePairingCode() {
    const res = await apiFetch<{ code: string; expiresAt: string; qrPayload: string }>('/api/pairing/codes', {
      token,
      method: 'POST',
    });
    setPairingModal(res);
  }

  async function handleExpandConcern() {
    if (!concernInput.trim()) return;
    const res = await apiFetch<{ suggestedKeywords: string[]; recommendedCategories: RiskCategoryId[] }>('/api/keywords/expand', {
      token,
      method: 'POST',
      body: JSON.stringify({ concern: concernInput }),
    });
    setExpandedSuggestion(res);
  }

  async function applyExpandedKeywords() {
    if (!policy || !expandedSuggestion) return;
    const mergedKw = Array.from(new Set([...policy.customKeywords, ...expandedSuggestion.suggestedKeywords]));
    const mergedCats = Array.from(new Set([...policy.enabledRiskCategories, ...expandedSuggestion.recommendedCategories]));
    await savePolicy({ ...policy, customKeywords: mergedKw, enabledRiskCategories: mergedCats });
    setExpandedSuggestion(null);
    setConcernInput('');
  }

  async function resolveUnlock(id: string, status: 'approved' | 'denied') {
    await apiFetch(`/api/unlock-requests/${id}`, {
      token,
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    setUnlockRequests((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
    if (selectedDevice) loadDeviceDetails(selectedDevice).catch(() => {});
  }

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatInput.trim()) return;
    await apiFetch('/api/chat', {
      token,
      method: 'POST',
      body: JSON.stringify({ messageType: 'text', content: chatInput.trim() }),
    });
    setChatInput('');
  }

  async function runPurge() {
    const res = await apiFetch<{ purged: { deletedNotifications: number; deletedUsage: number; deletedLocations: number } }>('/api/compliance/purge', {
      token,
      method: 'POST',
    });
    showToast(`TTL Sweep Complete: ${res.purged.deletedNotifications} expired notifications removed`);
  }

  async function deleteDevice(deviceId: string) {
    await apiFetch(`/api/devices/${deviceId}`, { token, method: 'DELETE' });
    setDevices((prev) => {
      const remaining = prev.filter((d) => d.id !== deviceId);
      if (selectedDeviceId === deviceId) {
        setSelectedDeviceId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
    showToast('Device removed from family');
  }

  async function acknowledgeSos(sosId: string) {
    await apiFetch(`/api/sos/${sosId}/ack`, { token, method: 'PATCH' });
    setSosAlerts((prev) => prev.map((s) => (s.id === sosId ? { ...s, acknowledged: true } : s)));
    showToast('SOS Alert acknowledged');
  }

  const totalUsedMinutes = usage.reduce((sum, u) => sum + Number(u.screen_time_minutes || 0), 0);
  const dailyBudget = policy?.totalDailyLimitMinutes || 180;
  const screenTimePct = Math.min(100, Math.round((totalUsedMinutes / Math.max(1, dailyBudget)) * 100));
  const pendingUnlocks = unlockRequests.filter((r) => r.status === 'pending').length;

  return (
    <div className="min-h-screen cyber-grid-bg flex flex-col lg:flex-row text-slate-200">
      {/* Futuristic Command Sidebar */}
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
                <div className="text-[11px] text-slate-400">{familyInfo?.family?.name || 'Guardian OS'}</div>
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
              onClick={generatePairingCode}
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
                      onClick={() => setSelectedDeviceId(d.id)}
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
                        onClick={() => deleteDevice(d.id)}
                        title="Remove device"
                        className="text-slate-500 hover:text-rose-400 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedDeviceId(d.id)}
                    className="w-full mt-2 flex items-center justify-between text-[11px] text-slate-400"
                  >
                    <span className="uppercase font-semibold tracking-wide text-slate-300">
                      {d.platform} • {d.osVersion}
                    </span>
                    <span className="flex items-center gap-1 text-emerald-300 font-medium">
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
          <span className="text-slate-300 font-medium truncate">{user.name}</span>
          <button type="button" onClick={onLogout} className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-400 transition">
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Telemetry Workspace */}
      <main className="flex-1 p-6 lg:p-8 overflow-y-auto">
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 rounded-2xl border border-cyan-400/50 bg-slate-900/95 backdrop-blur-xl px-4 py-3 text-sm text-white shadow-2xl shadow-cyan-500/20">
            {toast}
          </div>
        )}

        {sosAlerts.filter((s) => !s.acknowledged).map((s) => (
          <div
            key={s.id}
            className="mb-5 rounded-2xl border border-rose-500 bg-rose-950/70 p-4 flex flex-wrap items-center justify-between gap-3 shadow-lg shadow-rose-600/25 animate-pulse"
          >
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-rose-300">EMERGENCY SOS ALERT</div>
              <div className="text-sm font-semibold text-white">{s.note}</div>
              <div className="text-xs text-rose-200/80">
                {s.latitude != null && s.longitude != null
                  ? `GPS: ${Number(s.latitude).toFixed(5)}, ${Number(s.longitude).toFixed(5)}`
                  : 'GPS unavailable'}{' '}
                • {new Date(s.createdAt).toLocaleString()}
              </div>
            </div>
            <button
              type="button"
              onClick={() => acknowledgeSos(s.id)}
              className="rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 text-xs font-bold text-white"
            >
              Acknowledge SOS
            </button>
          </div>
        ))}

        {/* Top Telemetry Strip */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight">
              {selectedDevice ? selectedDevice.name : 'Family Command Center'}
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              {selectedDevice
                ? `Policy v${policy?.version ?? 1} • ${selectedDevice.platform.toUpperCase()} (${selectedDevice.osVersion}) • Last seen ${new Date(selectedDevice.lastSeenAt).toLocaleTimeString()}`
                : 'Select or pair a child device'}
            </p>
          </div>
          <div className="flex items-center gap-2.5 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 border font-medium ${
                wsConnected
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${wsConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
              {wsConnected ? 'Realtime Control Link' : 'Reconnecting'}
            </span>
            {selectedDevice && (
              <button
                type="button"
                onClick={() => {
                  loadFamilyAndDevices().catch(() => {});
                  loadDeviceDetails(selectedDevice).catch(() => {});
                  showToast('Telemetry refreshed');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 py-1.5 text-slate-300 hover:border-cyan-400/50 hover:text-white transition"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Sync
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 mb-6 border-b border-slate-800/80 pb-4">
          {[
            { id: 'usage', label: 'Usage & Time Rules', icon: Clock },
            { id: 'live', label: 'Live Remote Context', icon: Radio },
            { id: 'safety', label: 'Content & AI Safety', icon: AlertOctagon, badge: alerts.length || undefined },
            { id: 'web', label: 'Web Filtering & Logs', icon: Globe },
            { id: 'location', label: 'Location & Driving', icon: MapPin },
            { id: 'family', label: 'Family, Requests & COPPA', icon: MessageSquare, badge: pendingUnlocks || undefined },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as TabId)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
                  tab === item.id
                    ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white shadow-lg shadow-indigo-600/25'
                    : 'bg-slate-900/70 text-slate-400 hover:text-white border border-slate-800/80'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
                {item.badge ? (
                  <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {!selectedDevice || !policy ? (
          <div className="glass-panel rounded-2xl border border-slate-800 p-12 text-center text-slate-400">
            Select or pair a child device to manage policies and view live telemetry.
          </div>
        ) : (
          <>
            {/* TAB 1: USAGE & TIME RULES */}
            {tab === 'usage' && (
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
                      <div className="text-xl font-bold text-white">{totalUsedMinutes}m <span className="text-xs text-slate-400 font-normal">/ {dailyBudget}m</span></div>
                      <div className="text-[11px] text-cyan-300">{screenTimePct}% utilized</div>
                    </div>
                  </div>
                  <div className="glass-panel rounded-2xl border border-slate-800/80 p-4 flex flex-col justify-center">
                    <div className="text-[11px] text-slate-400 uppercase tracking-wider">Safety Alerts</div>
                    <div className="text-2xl font-bold text-rose-300 mt-1">{alerts.length}</div>
                    <div className="text-[11px] text-slate-400">On-device keyword hits</div>
                  </div>
                  <div className="glass-panel rounded-2xl border border-slate-800/80 p-4 flex flex-col justify-center">
                    <div className="text-[11px] text-slate-400 uppercase tracking-wider">Web Blocks</div>
                    <div className="text-2xl font-bold text-amber-300 mt-1">{webVisits.filter((w) => w.action === 'blocked').length}</div>
                    <div className="text-[11px] text-slate-400">{policy.blockedCategories.length} active categories</div>
                  </div>
                  <div className="glass-panel rounded-2xl border border-slate-800/80 p-4 flex flex-col justify-center">
                    <div className="text-[11px] text-slate-400 uppercase tracking-wider">Pending Unlocks</div>
                    <div className="text-2xl font-bold text-indigo-300 mt-1">{pendingUnlocks}</div>
                    <div className="text-[11px] text-slate-400">Awaiting parent review</div>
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
                    <p className="text-xs text-slate-400 mt-0.5">
                      Immediately locks all non-essential apps on {selectedDevice.name}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(['1h', '2h', 'until_midnight', 'manual'] as InstantBlockMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => triggerInstantBlock(m)}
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
                      onClick={() => triggerInstantBlock('none')}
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

                  {/* App Limits & Always Allowed */}
                  <div className="glass-panel rounded-2xl border border-slate-800/80 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-semibold text-white">App Limits &amp; Always Allowed</h3>
                      <label className={`flex items-center gap-2 text-xs ${selectedDevice.platform !== 'android' ? 'opacity-50' : ''}`}>
                        <input
                          type="checkbox"
                          disabled={selectedDevice.platform !== 'android'}
                          checked={policy.autoBlockNewApps}
                          onChange={(e) => savePolicy({ ...policy, autoBlockNewApps: e.target.checked })}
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
                                  savePolicy({ ...policy, appLimits: next });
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
                                setPolicy({ ...policy, appLimits: next });
                              }}
                              onBlur={() => savePolicy(policy)}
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
                          savePolicy({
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
                          <div className="text-cyan-300/80">{sched.startTime} – {sched.endTime}</div>
                        </div>
                        <div className="flex items-center gap-3">
                          <label className="flex items-center gap-1.5 text-slate-300">
                            <input
                              type="checkbox"
                              checked={sched.enabled}
                              onChange={(e) => {
                                const next = [...policy.downtimeSchedules];
                                next[sIdx] = { ...sched, enabled: e.target.checked };
                                savePolicy({ ...policy, downtimeSchedules: next });
                              }}
                            />
                            Active
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              savePolicy({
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
              </div>
            )}

            {/* TAB 2: LIVE REMOTE CONTEXT */}
            {tab === 'live' && (
              <LiveMediaPanel device={selectedDevice} token={token} wsRef={wsRef} lastRtcSignal={lastRtcSignal} />
            )}

            {/* TAB 3: CONTENT & AI SAFETY */}
            {tab === 'safety' && (
              <div className="space-y-6">
                {!selectedDevice.capabilities.socialContentDetection && (
                  <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
                    iOS cannot inspect third-party chat UI trees or sync live notifications. Parents can still manage AI app screen time and Inappropriate Image Detection.
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="glass-panel rounded-2xl border border-slate-800/80 p-5 space-y-4">
                    <h3 className="text-base font-semibold text-white">AI Keyword Assistant &amp; 11 Risk Categories</h3>
                    <div className="flex gap-2">
                      <input
                        value={concernInput}
                        onChange={(e) => setConcernInput(e.target.value)}
                        placeholder="Describe a concern (e.g., depression, vaping, grooming)..."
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
                        <button
                          type="button"
                          onClick={applyExpandedKeywords}
                          className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white"
                        >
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
                                savePolicy({ ...policy, enabledRiskCategories: next });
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
                      <div className="text-xs font-semibold text-slate-300 mb-2">
                        Monitored Apps (14 Social + ChatGPT, Gemini, Character AI)
                      </div>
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
                                  const next = active
                                    ? policy.aiMonitoringApps.filter((x) => x !== m.packageName)
                                    : [...policy.aiMonitoringApps, m.packageName];
                                  savePolicy({ ...policy, aiMonitoringApps: next });
                                } else {
                                  const next = active
                                    ? policy.socialMonitoringApps.filter((x) => x !== m.packageName)
                                    : [...policy.socialMonitoringApps, m.packageName];
                                  savePolicy({ ...policy, socialMonitoringApps: next });
                                }
                              }}
                              className={`rounded-lg px-2.5 py-1 text-[11px] border transition ${
                                active
                                  ? 'bg-indigo-600/25 border-cyan-500/50 text-cyan-200'
                                  : 'bg-slate-950 border-slate-800 text-slate-500'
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
                          { key: 'sosEnabled', label: 'Child SOS Panic Button', defaultVal: true },
                          { key: 'inappropriateImageDetectionEnabled', label: 'Inappropriate Image Scanner', defaultVal: true },
                        ].map((toggle) => {
                          const val = Boolean((policy as any)[toggle.key] ?? toggle.defaultVal);
                          return (
                            <label key={toggle.key} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2.5 cursor-pointer">
                              <span className="text-slate-200">{toggle.label}</span>
                              <input
                                type="checkbox"
                                checked={val}
                                onChange={(e) => savePolicy({ ...policy, [toggle.key]: e.target.checked })}
                              />
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="glass-panel rounded-2xl border border-slate-800/80 p-5">
                      <h3 className="text-base font-semibold text-white mb-3">Tamper, Install-Block &amp; SOS Security Events</h3>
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
                        <div className="space-y-2.5 max-h-60 overflow-y-auto">
                          {alerts.map((a) => (
                            <div key={a.id} className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs">
                              <div className="flex justify-between font-semibold text-rose-200">
                                <span>{a.app_name || a.appName} • {a.risk_category || a.riskCategory}</span>
                                <span className="uppercase rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px]">{a.severity}</span>
                              </div>
                              <div className="text-slate-300 mt-1">
                                Matched: <code className="text-rose-300">{a.matched_keyword || a.matchedKeyword}</code> —{' '}
                                {a.excerpt_redacted || a.excerptRedacted}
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
                        <div className="space-y-2 max-h-52 overflow-y-auto">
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
            )}

            {/* TAB 4: WEB FILTERING & LOGS */}
            {tab === 'web' && (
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
                          onClick={() => savePolicy({ ...policy, webFilterMode: mode })}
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
                              savePolicy({ ...policy, blockedCategories: next });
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
                        savePolicy({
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
                          <button type="button" onClick={() => savePolicy({ ...policy, webBlacklist: policy.webBlacklist.filter((x) => x !== d) })}>×</button>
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
                        savePolicy({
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
                          <button type="button" onClick={() => savePolicy({ ...policy, webWhitelist: policy.webWhitelist.filter((x) => x !== d) })}>×</button>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {selectedDevice.capabilities.webTimeLimits && (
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
                          savePolicy({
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
                            onClick={() => savePolicy({ ...policy, webTimeLimits: policy.webTimeLimits.filter((x) => x.id !== w.id) })}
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
            )}

            {/* TAB 5: LOCATION & DRIVING */}
            {tab === 'location' && (
              <GeofenceMap
                device={selectedDevice}
                token={token}
                locations={locations}
                geofences={geofences}
                drivingTrips={drivingTrips}
                onRefresh={() => loadDeviceDetails(selectedDevice)}
              />
            )}

            {/* TAB 6: FAMILY, UNLOCK REQUESTS & COMPLIANCE */}
            {tab === 'family' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="space-y-6">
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
                                <button
                                  type="button"
                                  onClick={() => resolveUnlock(r.id, 'approved')}
                                  className="text-emerald-400 hover:text-emerald-300"
                                  title="Approve"
                                >
                                  <CheckCircle2 className="w-5 h-5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => resolveUnlock(r.id, 'denied')}
                                  className="text-rose-400 hover:text-rose-300"
                                  title="Deny"
                                >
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

                  <div className="glass-panel rounded-2xl border border-slate-800/80 p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-semibold text-white">Admin Code &amp; COPPA / GDPR-K Compliance</h3>
                      <button
                        type="button"
                        onClick={runPurge}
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

                <div className="glass-panel rounded-2xl border border-slate-800/80 p-5 flex flex-col h-[460px]">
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
                  <form onSubmit={sendChat} className="flex gap-2">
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
            )}
          </>
        )}
      </main>

      {/* 9-Digit Pairing Modal */}
      {pairingModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md glass-panel rounded-3xl border border-cyan-500/40 p-6 space-y-4">
            <h3 className="text-lg font-bold text-white">Bind New Child Device</h3>
            <p className="text-xs text-slate-400">
              Enter this 9-digit pairing code in <strong>VSAVCARE Kids</strong> (Android/iOS) or the simulator. Expires in 15 minutes.
            </p>
            <div className="rounded-2xl border border-cyan-400/40 bg-cyan-500/10 py-4 text-center text-3xl font-mono font-bold tracking-[0.25em] text-cyan-300 shadow-inner">
              {pairingModal.code}
            </div>
            <div className="text-[11px] text-slate-400 break-all bg-slate-950 p-3 rounded-xl border border-slate-800">
              QR Payload: {pairingModal.qrPayload}
            </div>
            <button
              type="button"
              onClick={() => {
                setPairingModal(null);
                loadFamilyAndDevices().catch(() => {});
              }}
              className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 py-2.5 text-sm font-semibold text-white"
            >
              Done &amp; Refresh Fleet
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
