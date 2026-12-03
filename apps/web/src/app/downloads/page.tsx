'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, Smartphone, Shield, ArrowLeft, Apple, CheckCircle2 } from 'lucide-react';
import { API_BASE } from '@/lib/api';

export default function DownloadsPage() {
  const [hostApi, setHostApi] = useState(API_BASE);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const host = window.location.hostname;
      setHostApi(`http://${host}:4000`);
    }
  }, []);

  return (
    <div className="min-h-screen cyber-grid-bg text-slate-200 p-6 flex justify-center">
      <div className="w-full max-w-3xl space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-1.5 text-xs text-cyan-300 hover:text-cyan-200 font-medium">
            <ArrowLeft className="w-4 h-4" /> Back to Guardian Dashboard
          </Link>
          <span className="text-xs text-slate-400">API Endpoint: <code className="text-cyan-300">{hostApi}</code></span>
        </div>

        <div className="glass-panel rounded-3xl border border-slate-800/80 p-6">
          <span className="inline-block rounded-full border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-cyan-300 mb-2">
            Mobile Installer Portal
          </span>
          <h1 className="text-2xl font-bold text-white mb-2">Install VSAVCARE Mobile Apps</h1>
          <p className="text-sm text-slate-400">
            Open this page on your Android phone over Wi-Fi to install the APK packages directly. Enter{' '}
            <code className="text-cyan-300">{hostApi}</code> as the Server URL in the app.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="glass-panel rounded-2xl border border-cyan-500/30 p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-indigo-500/30 to-cyan-500/20 border border-cyan-400/30 flex items-center justify-center text-cyan-300">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-semibold text-white">VSAVCARE Kids (Child Phone)</h2>
                <p className="text-xs text-slate-400">Android 8.0+ • com.vsavcare.kids</p>
              </div>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Includes Accessibility App Blocker, Overlay Shield, Social &amp; AI Chat Keyword Scan, UDP DNS VPN Web Filter,
              48h Notification Sync, Location/Geofencing, and WebRTC Live Media.
            </p>
            <a
              href={`${hostApi}/api/downloads/vsavcare-kids.apk`}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:brightness-110 py-2.5 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20"
            >
              <Download className="w-4 h-4" /> Download VSAVCARE Kids APK
            </a>
          </div>

          <div className="glass-panel rounded-2xl border border-emerald-500/30 p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-semibold text-white">VSAVCARE Parent (Parent Phone)</h2>
                <p className="text-xs text-slate-400">Android 8.0+ • com.vsavcare.parent</p>
              </div>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Google-Play-compliant Parent app: generate 9-digit pairing codes, view device telemetry, approve unlock
              requests, and trigger Instant Block remotely.
            </p>
            <a
              href={`${hostApi}/api/downloads/vsavcare-parent.apk`}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2.5 text-xs font-semibold text-white shadow-lg shadow-emerald-600/20"
            >
              <Download className="w-4 h-4" /> Download VSAVCARE Parent APK
            </a>
          </div>
        </div>

        <div className="glass-panel rounded-2xl border border-slate-800/80 p-5 space-y-2 text-xs text-slate-300">
          <div className="font-semibold text-white flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-cyan-400" /> Android 13–15+ Sideload Permission Checklist
          </div>
          <p className="text-slate-400">
            If Android greys out Accessibility or Notification Listener after installing the APK, open{' '}
            <strong>Settings → Apps → VSAVCARE Kids → ⋮ (top-right) → Allow restricted settings</strong>, then enable all
            switches (0 through 5) inside VSAVCARE Kids.
          </p>
        </div>

        <div className="glass-panel rounded-2xl border border-slate-800/80 p-5 flex items-start gap-3 text-xs text-slate-400">
          <Apple className="w-5 h-5 text-slate-300 shrink-0 mt-0.5" />
          <div>
            <strong className="text-slate-200">iOS Child &amp; Parent Apps (Swift / FamilyControls):</strong> Source code is in{' '}
            <code>apps/ios-child</code> and <code>apps/ios-parent</code>. Building an <code>.ipa</code> requires macOS + Xcode
            and an approved Apple <code>com.apple.developer.family-controls</code> entitlement.
          </div>
        </div>
      </div>
    </div>
  );
}
