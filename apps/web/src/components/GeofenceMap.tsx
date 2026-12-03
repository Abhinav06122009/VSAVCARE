'use client';

import React, { useState } from 'react';
import { MapPin, Plus, Trash2, Car, Navigation } from 'lucide-react';
import type { ChildDevice } from '@vsavcare/shared';
import { apiFetch } from '@/lib/api';

interface GeofenceMapProps {
  device: ChildDevice;
  token: string;
  locations: any[];
  geofences: any[];
  drivingTrips: any[];
  onRefresh: () => void;
}

export function GeofenceMap({ device, token, locations, geofences, drivingTrips, onRefresh }: GeofenceMapProps) {
  const [name, setName] = useState('Library Zone');
  const [zoneType, setZoneType] = useState<'safe' | 'restricted'>('safe');
  const [lat, setLat] = useState('37.4240');
  const [lon, setLon] = useState('-122.0870');
  const [radius, setRadius] = useState('120');
  const [triggerDowntime, setTriggerDowntime] = useState(false);

  async function addGeofence(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch(`/api/devices/${device.id}/geofences`, {
      token,
      method: 'POST',
      body: JSON.stringify({
        name,
        zoneType,
        latitude: Number(lat),
        longitude: Number(lon),
        radiusMeters: Number(radius),
        triggerDowntimeOnEnter: triggerDowntime,
      }),
    });
    onRefresh();
  }

  async function deleteZone(zoneId: string) {
    await apiFetch(`/api/devices/${device.id}/geofences/${zoneId}`, {
      token,
      method: 'DELETE',
    });
    onRefresh();
  }

  const allPts = [
    ...locations.map((p) => ({ lat: Number(p.latitude), lon: Number(p.longitude) })),
    ...geofences.map((g) => ({ lat: Number(g.latitude), lon: Number(g.longitude) })),
  ];
  const minLat = allPts.length ? Math.min(...allPts.map((p) => p.lat)) - 0.003 : 37.418;
  const maxLat = allPts.length ? Math.max(...allPts.map((p) => p.lat)) + 0.003 : 37.432;
  const minLon = allPts.length ? Math.min(...allPts.map((p) => p.lon)) - 0.003 : -122.096;
  const maxLon = allPts.length ? Math.max(...allPts.map((p) => p.lon)) + 0.003 : -122.08;

  const project = (la: number, lo: number) => {
    const x = ((lo - minLon) / Math.max(0.0001, maxLon - minLon)) * 560 + 20;
    const y = 280 - ((la - minLat) / Math.max(0.0001, maxLat - minLat)) * 260 + 10;
    return { x, y };
  };

  const orderedRoute = [...locations].reverse().map((p) => project(Number(p.latitude), Number(p.longitude)));
  const polylinePts = orderedRoute.map((p) => `${p.x},${p.y}`).join(' ');
  const latest = locations[0] ? project(Number(locations[0].latitude), Number(locations[0].longitude)) : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass-panel rounded-2xl border border-slate-800/80 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <Navigation className="w-4 h-4 text-cyan-400" /> GPS Telemetry Radar &amp; Route History
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {locations[0]
                  ? `Latest Ping: ${Number(locations[0].latitude).toFixed(5)}, ${Number(locations[0].longitude).toFixed(5)} • ${locations[0].speed_kmh} km/h`
                  : 'Awaiting live GPS telemetry from child device'}
              </p>
            </div>
            <span className="text-[11px] rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-cyan-300 font-medium">
              30-day rolling history
            </span>
          </div>

          <svg viewBox="0 0 600 300" className="w-full h-80 rounded-2xl border border-slate-800 bg-[#050914]">
            <defs>
              <pattern id="radarGrid" width="30" height="30" patternUnits="userSpaceOnUse">
                <path d="M 30 0 L 0 0 0 30" fill="none" stroke="rgba(56,189,248,0.08)" strokeWidth="0.8" />
              </pattern>
              <radialGradient id="beaconGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.6" />
                <stop offset="100%" stopColor="#22d3ee" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="600" height="300" fill="url(#radarGrid)" />

            {geofences.map((g) => {
              const c = project(Number(g.latitude), Number(g.longitude));
              const rPx = Math.min(64, Math.max(18, Number(g.radius_meters) / 4));
              const color = g.zone_type === 'safe' ? '#10b981' : '#f43f5e';
              return (
                <g key={g.id}>
                  <circle cx={c.x} cy={c.y} r={rPx} fill={color} fillOpacity={0.12} stroke={color} strokeWidth={1.6} strokeDasharray="5 3" />
                  <text x={c.x} y={c.y - rPx - 6} textAnchor="middle" fill={color} fontSize="10" fontWeight="700">
                    {g.name} ({g.radius_meters}m)
                  </text>
                </g>
              );
            })}

            {polylinePts && (
              <polyline fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={polylinePts} />
            )}

            {orderedRoute.map((pt, i) => (
              <circle key={i} cx={pt.x} cy={pt.y} r="3" fill="#818cf8" />
            ))}

            {latest && (
              <g>
                <circle cx={latest.x} cy={latest.y} r="22" fill="url(#beaconGlow)" />
                <circle cx={latest.x} cy={latest.y} r="6" fill="#fff" stroke="#06b6d4" strokeWidth="2.5" />
              </g>
            )}
          </svg>
        </div>

        <div className="glass-panel rounded-2xl border border-slate-800/80 p-5 space-y-4">
          <h3 className="text-base font-semibold text-white">Geofence Perimeter</h3>
          <form onSubmit={addGeofence} className="space-y-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">Zone Name</label>
              <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white" required />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-400 mb-1">Type</label>
                <select value={zoneType} onChange={(e) => setZoneType(e.target.value as any)} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-white">
                  <option value="safe">Safe Zone</option>
                  <option value="restricted">Restricted</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Radius (m)</label>
                <input type="number" min={50} max={10000} value={radius} onChange={(e) => setRadius(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-white" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-400 mb-1">Latitude</label>
                <input value={lat} onChange={(e) => setLat(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-white" />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Longitude</label>
                <input value={lon} onChange={(e) => setLon(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-white" />
              </div>
            </div>
            <label className={`flex items-center gap-2 ${device.platform !== 'android' ? 'opacity-50' : ''}`}>
              <input
                type="checkbox"
                disabled={device.platform !== 'android'}
                checked={triggerDowntime}
                onChange={(e) => setTriggerDowntime(e.target.checked)}
              />
              <span className="text-slate-300">Area-triggered Downtime (Android-only)</span>
            </label>
            <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:brightness-110 py-2.5 font-semibold text-white">
              <Plus className="w-4 h-4" /> Deploy Geofence
            </button>
          </form>

          <div className="pt-3 border-t border-slate-800 space-y-2 max-h-48 overflow-y-auto">
            {geofences.map((g) => (
              <div key={g.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <MapPin className={`w-3.5 h-3.5 ${g.zone_type === 'safe' ? 'text-emerald-400' : 'text-rose-400'}`} />
                  <div>
                    <div className="font-medium text-white">{g.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {g.radius_meters}m {g.trigger_downtime_on_enter ? '• Auto-Downtime' : ''}
                    </div>
                  </div>
                </div>
                <button type="button" onClick={() => deleteZone(g.id)} className="text-slate-500 hover:text-rose-400">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="glass-panel rounded-2xl border border-slate-800/80 p-5">
        <div className="flex items-center gap-2 mb-3">
          <Car className="w-5 h-5 text-cyan-400" />
          <h3 className="text-base font-semibold text-white">Driving Safety Telemetry</h3>
        </div>
        {drivingTrips.length === 0 ? (
          <p className="text-xs text-slate-500">No driving trips logged for this device.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {drivingTrips.map((t) => (
              <div key={t.id} className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between text-white font-semibold">
                  <span>{Number(t.distance_km).toFixed(1)} km Route</span>
                  <span className="text-cyan-300">Peak {t.max_speed_kmh} km/h</span>
                </div>
                <div className="text-slate-400">
                  Speeding: <strong className="text-amber-300">{t.speeding_events}</strong> • Hard Braking:{' '}
                  <strong className="text-rose-300">{t.hard_braking_events}</strong> • Rapid Accel:{' '}
                  <strong className="text-indigo-300">{t.rapid_acceleration_events}</strong>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
