'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Clock, Radio, AlertOctagon, Globe, MapPin, MessageSquare, RefreshCw } from 'lucide-react';
import type { ChildDevice, DevicePolicy, InstantBlockMode, WeeklyActivityReport, WsSignalMessage } from '@vsavcare/shared';
import { apiFetch, WS_BASE } from '@/lib/api';
import { Sidebar } from './dashboard/Sidebar';
import { DeviceOverview } from './dashboard/DeviceOverview';
import { AlertsPanel } from './dashboard/AlertsPanel';
import { PoliciesPanel } from './dashboard/PoliciesPanel';
import { FamilyPanel } from './dashboard/FamilyPanel';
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
  const [rewards, setRewards] = useState<any[]>([]);
  const [weeklyReport, setWeeklyReport] = useState<WeeklyActivityReport | null>(null);
  const [chatMessages, setChatMessages] = useState<any[]>([]);
  const [sosAlerts, setSosAlerts] = useState<any[]>([]);
  const [securityEvents, setSecurityEvents] = useState<any[]>([]);
  const [familyInfo, setFamilyInfo] = useState<{ family: any; consents: any[] } | null>(null);

  const [pairingModal, setPairingModal] = useState<{ code: string; expiresAt: string; qrPayload: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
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
    const [polRes, useRes, alertRes, webRes, locRes, geoRes, driveRes, sosRes, secRes, repRes, rewRes] = await Promise.all([
      apiFetch<{ policy: DevicePolicy }>(`/api/devices/${device.id}/policy`, { token }),
      apiFetch<{ records: any[] }>(`/api/devices/${device.id}/usage`, { token }),
      apiFetch<{ alerts: any[] }>(`/api/devices/${device.id}/alerts`, { token }),
      apiFetch<{ logs: any[] }>(`/api/devices/${device.id}/web-visits`, { token }),
      apiFetch<{ points: any[] }>(`/api/devices/${device.id}/locations`, { token }),
      apiFetch<{ zones: any[] }>(`/api/devices/${device.id}/geofences`, { token }),
      apiFetch<{ trips: any[] }>(`/api/devices/${device.id}/driving-trips`, { token }),
      apiFetch<{ alerts: any[] }>(`/api/devices/${device.id}/sos`, { token }),
      apiFetch<{ events: any[] }>(`/api/devices/${device.id}/security-events`, { token }),
      apiFetch<{ report: WeeklyActivityReport }>(`/api/devices/${device.id}/weekly-report`, { token }),
      apiFetch<{ rewards: any[] }>(`/api/devices/${device.id}/rewards`, { token }),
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
    setWeeklyReport(repRes.report);
    setRewards(rewRes.rewards);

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
        setDevices((prev) => prev.map((d) => (d.id === msg.deviceId ? { ...d, isOnline: msg.isOnline, batteryLevel: msg.batteryLevel } : d)));
      } else if (msg.type === 'policy_updated' && msg.deviceId === selectedDeviceId) {
        setPolicy(msg.policy);
      } else if (msg.type === 'alert_created') {
        showToast(`Risk Alert (${msg.alert.appName}): "${msg.alert.matchedKeyword}"`);
        if (msg.alert.deviceId === selectedDeviceId) setAlerts((prev) => [msg.alert, ...prev]);
      } else if (msg.type === 'geofence_alert') {
        showToast(`Geofence: ${msg.transition.toUpperCase()} ${msg.zoneName}`);
      } else if (msg.type === 'unlock_request') {
        showToast(`Unlock request for ${msg.request.appName} (${msg.request.requestedMinutes}m)`);
        setUnlockRequests((prev) => [msg.request, ...prev]);
      } else if (msg.type === 'chat_message') {
        setChatMessages((prev) => [...prev, msg.message]);
      } else if (msg.type === 'sos_alert') {
        showToast(`EMERGENCY SOS from child device!`);
        if (msg.sos.deviceId === selectedDeviceId) setSosAlerts((prev) => [msg.sos, ...prev]);
      } else if (msg.type === 'security_event') {
        showToast(`Security Alert: ${msg.event.eventType}`);
        if (msg.event.deviceId === selectedDeviceId) setSecurityEvents((prev) => [msg.event, ...prev]);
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

  async function deleteDevice(deviceId: string) {
    await apiFetch(`/api/devices/${deviceId}`, { token, method: 'DELETE' });
    setDevices((prev) => {
      const remaining = prev.filter((d) => d.id !== deviceId);
      if (selectedDeviceId === deviceId) setSelectedDeviceId(remaining[0]?.id ?? null);
      return remaining;
    });
    showToast('Device removed from family');
  }

  async function acknowledgeSos(sosId: string) {
    await apiFetch(`/api/sos/${sosId}/ack`, { token, method: 'PATCH' });
    setSosAlerts((prev) => prev.map((s) => (s.id === sosId ? { ...s, acknowledged: true } : s)));
    showToast('SOS Alert acknowledged');
  }

  async function resolveUnlock(id: string, status: 'approved' | 'denied') {
    await apiFetch(`/api/unlock-requests/${id}`, { token, method: 'PATCH', body: JSON.stringify({ status }) });
    setUnlockRequests((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
    if (selectedDevice) loadDeviceDetails(selectedDevice).catch(() => {});
  }

  async function grantReward(title: string, bonusMinutes: number) {
    if (!selectedDevice) return;
    const res = await apiFetch<{ reward: any; policy: DevicePolicy }>(`/api/devices/${selectedDevice.id}/rewards`, {
      token,
      method: 'POST',
      body: JSON.stringify({ title, bonusMinutes }),
    });
    setRewards((prev) => [res.reward, ...prev]);
    setPolicy(res.policy);
    showToast(`Granted +${bonusMinutes}m reward to ${selectedDevice.name}`);
  }

  async function sendChat(content: string) {
    await apiFetch('/api/chat', { token, method: 'POST', body: JSON.stringify({ messageType: 'text', content }) });
  }

  async function runPurge() {
    const res = await apiFetch<{ purged: { deletedNotifications: number } }>('/api/compliance/purge', { token, method: 'POST' });
    showToast(`TTL Sweep Complete: ${res.purged.deletedNotifications} expired notifications removed`);
  }

  const pendingUnlocks = unlockRequests.filter((r) => r.status === 'pending').length;
  const blockedWebCount = webVisits.filter((w) => w.action === 'blocked').length;

  return (
    <div className="min-h-screen cyber-grid-bg flex flex-col lg:flex-row text-slate-200">
      <Sidebar
        familyName={familyInfo?.family?.name}
        userName={user.name}
        devices={devices}
        selectedDeviceId={selectedDeviceId}
        selectedDevice={selectedDevice}
        onSelectDevice={setSelectedDeviceId}
        onDeleteDevice={deleteDevice}
        onOpenPairing={generatePairingCode}
        onLogout={onLogout}
      />

      <main className="flex-1 p-6 lg:p-8 overflow-y-auto">
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 rounded-2xl border border-cyan-400/50 bg-slate-900/95 backdrop-blur-xl px-4 py-3 text-sm text-white shadow-2xl shadow-cyan-500/20">
            {toast}
          </div>
        )}

        {sosAlerts
          .filter((s) => !s.acknowledged)
          .map((s) => (
            <div
              key={s.id}
              className="mb-5 rounded-2xl border border-rose-500 bg-rose-950/75 p-4 flex flex-wrap items-center justify-between gap-3 shadow-lg shadow-rose-600/25"
            >
              <div className="space-y-1">
                <div className="text-xs font-bold uppercase tracking-wider text-rose-300 animate-pulse">EMERGENCY SOS ALERT</div>
                <div className="text-sm font-semibold text-white">{s.note}</div>
                <div className="text-xs text-rose-200/80">
                  {s.latitude != null && s.longitude != null
                    ? `GPS: ${Number(s.latitude).toFixed(5)}, ${Number(s.longitude).toFixed(5)}`
                    : 'GPS unavailable'}{' '}
                  • {new Date(s.createdAt).toLocaleString()}
                </div>
                {s.audioBase64 && (
                  <audio controls className="h-8 mt-1" src={`data:audio/mp4;base64,${s.audioBase64}`} />
                )}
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
            <h1 className="text-2xl font-bold text-white tracking-tight">{selectedDevice ? selectedDevice.name : 'Family Command Center'}</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              {selectedDevice
                ? `Policy v${policy?.version ?? 1} • ${selectedDevice.platform.toUpperCase()} (${selectedDevice.osVersion}) • Last seen ${new Date(selectedDevice.lastSeenAt).toLocaleTimeString()}`
                : 'Select or pair a child device'}
            </p>
          </div>
          <div className="flex items-center gap-2.5 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 border font-medium ${
                wsConnected ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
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
            { id: 'usage', label: 'Usage & Study Mode', icon: Clock },
            { id: 'live', label: 'Live Remote Context', icon: Radio },
            { id: 'safety', label: 'Content & AI Safety', icon: AlertOctagon, badge: alerts.length || undefined },
            { id: 'web', label: 'Web Filtering & Logs', icon: Globe },
            { id: 'location', label: 'Location & Driving', icon: MapPin },
            { id: 'family', label: 'Family, Rewards & COPPA', icon: MessageSquare, badge: pendingUnlocks || undefined },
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
                {item.badge ? <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">{item.badge}</span> : null}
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
            {tab === 'usage' && (
              <DeviceOverview
                device={selectedDevice}
                policy={policy}
                usage={usage}
                alertsCount={alerts.length}
                blockedWebCount={blockedWebCount}
                pendingUnlocks={pendingUnlocks}
                weeklyReport={weeklyReport}
                onSavePolicy={savePolicy}
                onUpdateLocalPolicy={setPolicy}
                onTriggerInstantBlock={triggerInstantBlock}
              />
            )}
            {tab === 'live' && <LiveMediaPanel device={selectedDevice} token={token} wsRef={wsRef} lastRtcSignal={lastRtcSignal} />}
            {tab === 'safety' && (
              <AlertsPanel
                token={token}
                device={selectedDevice}
                policy={policy}
                alerts={alerts}
                notifications={notifications}
                securityEvents={securityEvents}
                sosAlerts={sosAlerts}
                onSavePolicy={savePolicy}
              />
            )}
            {tab === 'web' && <PoliciesPanel device={selectedDevice} policy={policy} webVisits={webVisits} onSavePolicy={savePolicy} />}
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
            {tab === 'family' && (
              <FamilyPanel
                device={selectedDevice}
                unlockRequests={unlockRequests}
                rewards={rewards}
                chatMessages={chatMessages}
                familyInfo={familyInfo}
                onResolveUnlock={resolveUnlock}
                onGrantReward={grantReward}
                onSendChat={sendChat}
                onRunPurge={runPurge}
              />
            )}
          </>
        )}
      </main>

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
