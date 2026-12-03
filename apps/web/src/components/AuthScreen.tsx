'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ShieldCheck, Lock, UserPlus, Sparkles, Cpu, Radio, Download } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface AuthScreenProps {
  onAuthenticated: (token: string, user: { id: string; familyId: string; name: string; email: string; role: string }) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('parent@vsavcare.demo');
  const [password, setPassword] = useState('DemoPassword123!');
  const [familyName, setFamilyName] = useState('My Family');
  const [parentName, setParentName] = useState('Parent Guardian');
  const [jurisdiction, setJurisdiction] = useState<'US_COPPA' | 'EU_GDPR_K' | 'UK_AADC' | 'GLOBAL'>('US_COPPA');
  const [consentMethod, setConsentMethod] = useState<'signed_guardian_attestation' | 'email_otp_ack' | 'payment_card_microcheck'>('signed_guardian_attestation');
  const [ageBracket, setAgeBracket] = useState<'under_13' | '13_to_15' | '16_to_17'>('13_to_15');
  const [coppaAccepted, setCoppaAccepted] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiFetch<{ token: string; user: any }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        onAuthenticated(res.token, res.user);
      } else {
        if (!coppaAccepted) {
          throw new Error('Verifiable Parental Consent acknowledgment is required under COPPA / GDPR Article 8.');
        }
        const res = await apiFetch<{ token: string; user: any }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            familyName,
            parentName,
            email,
            password,
            jurisdiction,
            verifiableConsentMethod: consentMethod,
            childAgeBracket: ageBracket,
          }),
        });
        onAuthenticated(res.token, res.user);
      }
    } catch (err: any) {
      setError(err.message || 'Authentication error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen cyber-grid-bg flex items-center justify-center p-4 relative overflow-hidden">
      <div className="pointer-events-none absolute -top-28 -left-28 h-96 w-96 rounded-full bg-indigo-600/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-28 -right-28 h-96 w-96 rounded-full bg-cyan-500/15 blur-3xl" />

      <div className="w-full max-w-xl glass-panel rounded-3xl border border-slate-800/80 p-8 relative z-10">
        <div className="flex items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-3.5">
            <div className="h-13 w-13 rounded-2xl bg-gradient-to-br from-indigo-500/30 to-cyan-500/20 border border-indigo-400/40 flex items-center justify-center text-cyan-300 shadow-lg shadow-indigo-500/20">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold text-white tracking-tight">VSAVCARE</h1>
                <span className="rounded-full border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-cyan-300">
                  Guardian OS
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">Cross-Platform Family Command • Android &amp; iOS Control Plane</p>
            </div>
          </div>
          <Link
            href="/downloads"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300 transition"
          >
            <Download className="w-3.5 h-3.5" /> Mobile APKs
          </Link>
        </div>

        <div className="grid grid-cols-3 gap-2 mb-6 text-[11px]">
          <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2 flex items-center gap-2 text-slate-300">
            <Radio className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>WebRTC Live</span>
          </div>
          <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2 flex items-center gap-2 text-slate-300">
            <Cpu className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span>On-Device AI Scan</span>
          </div>
          <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2 flex items-center gap-2 text-slate-300">
            <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>COPPA / GDPR-K</span>
          </div>
        </div>

        <div className="flex gap-2 mb-6 bg-slate-950/80 p-1.5 rounded-2xl border border-slate-800/80">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition ${
              mode === 'login'
                ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white shadow-lg shadow-indigo-600/25'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Lock className="w-4 h-4 inline mr-1.5" />
            Parent Sign In
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition ${
              mode === 'register'
                ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white shadow-lg shadow-indigo-600/25'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <UserPlus className="w-4 h-4 inline mr-1.5" />
            Create Family
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Family Name</label>
                <input
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Parent Name</label>
                <input
                  value={parentName}
                  onChange={(e) => setParentName(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-400 mb-1">Parent Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>

          {mode === 'register' && (
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
              <p className="text-xs font-semibold text-cyan-300 uppercase tracking-wider">
                COPPA (Apr 2026) &amp; GDPR Art. 8 Verifiable Parental Consent
              </p>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Jurisdiction</label>
                  <select
                    value={jurisdiction}
                    onChange={(e) => setJurisdiction(e.target.value as any)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                  >
                    <option value="US_COPPA">US COPPA</option>
                    <option value="EU_GDPR_K">EU GDPR-K</option>
                    <option value="UK_AADC">UK ICO Code</option>
                    <option value="GLOBAL">Global</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">VPC Method</label>
                  <select
                    value={consentMethod}
                    onChange={(e) => setConsentMethod(e.target.value as any)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                  >
                    <option value="signed_guardian_attestation">Guardian Attestation</option>
                    <option value="email_otp_ack">Email + OTP Ack</option>
                    <option value="payment_card_microcheck">Card Micro-Check</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Child Age</label>
                  <select
                    value={ageBracket}
                    onChange={(e) => setAgeBracket(e.target.value as any)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                  >
                    <option value="under_13">Under 13</option>
                    <option value="13_to_15">13 to 15</option>
                    <option value="16_to_17">16 to 17</option>
                  </select>
                </div>
              </div>
              <label className="flex items-start gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={coppaAccepted}
                  onChange={(e) => setCoppaAccepted(e.target.checked)}
                  className="mt-0.5 rounded border-slate-700"
                />
                <span>
                  I confirm I am the legal guardian and consent to telemetry collection under strict retention
                  (48h notification TTL, 30-day rolling usage/location, zero server storage for live audio).
                </span>
              </label>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-gradient-to-r from-indigo-600 via-indigo-500 to-cyan-600 hover:brightness-110 disabled:opacity-50 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition"
          >
            {loading ? 'Authenticating...' : mode === 'login' ? 'Enter Parent Command Center' : 'Register & Activate Family Shield'}
          </button>
        </form>

        {mode === 'login' && (
          <div className="mt-5 pt-4 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              Pre-seeded Demo Family (`parent@vsavcare.demo`)
            </span>
            <button
              type="button"
              onClick={() => {
                setEmail('parent@vsavcare.demo');
                setPassword('DemoPassword123!');
              }}
              className="rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-1 text-indigo-300 hover:bg-indigo-500/20 font-medium"
            >
              Fill Demo
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
