'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Monitor, Camera, Mic, Flashlight, Video, Square, Download, AlertTriangle, ExternalLink, Radio } from 'lucide-react';
import type { ChildDevice, LiveStreamKind, WsSignalMessage } from '@vsavcare/shared';
import { apiFetch } from '@/lib/api';

interface LocalRecording {
  id: string;
  kind: LiveStreamKind;
  createdAt: string;
  url: string;
  sizeKb: number;
}

interface LiveMediaPanelProps {
  device: ChildDevice;
  token: string;
  wsRef: React.MutableRefObject<WebSocket | null>;
  lastRtcSignal: Extract<WsSignalMessage, { type: 'webrtc_signal' }> | null;
}

export function LiveMediaPanel({ device, token, wsRef, lastRtcSignal }: LiveMediaPanelProps) {
  const [activeKind, setActiveKind] = useState<LiveStreamKind | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('Standby — select a live telemetry channel');
  const [flashlightOn, setFlashlightOn] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordings, setRecordings] = useState<LocalRecording[]>([]);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (!lastRtcSignal || lastRtcSignal.deviceId !== device.id || lastRtcSignal.fromRole !== 'child') return;
    handleIncomingChildSignal(lastRtcSignal.signal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastRtcSignal]);

  useEffect(() => {
    return () => {
      cleanupPeer();
    };
  }, [device.id]);

  function cleanupPeer() {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    pcRef.current?.close();
    pcRef.current = null;
    mediaStreamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setActiveKind(null);
    setIsRecording(false);
  }

  async function startStream(kind: LiveStreamKind) {
    cleanupPeer();
    setActiveKind(kind);
    setStatusMsg(`Negotiating encrypted WebRTC peer (${kind.replace('_', ' ')})...`);

    const iceRes = await apiFetch<{ iceServers: RTCIceServer[] }>('/api/rtc/ice-servers', { token });
    const pc = new RTCPeerConnection({ iceServers: iceRes.iceServers });
    pcRef.current = pc;

    const remoteStream = new MediaStream();
    mediaStreamRef.current = remoteStream;

    pc.ontrack = (evt) => {
      evt.streams[0]?.getTracks().forEach((t) => remoteStream.addTrack(t));
      if (videoRef.current) {
        videoRef.current.srcObject = remoteStream;
      }
      setStatusMsg(`LIVE STREAM ACTIVE • ${kind.toUpperCase()}`);
    };

    pc.onicecandidate = (evt) => {
      if (evt.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'webrtc_signal',
            deviceId: device.id,
            fromRole: 'parent',
            streamKind: kind,
            signal: { candidate: evt.candidate.toJSON() },
          })
        );
      }
    };

    if (kind !== 'audio_oneway') {
      pc.addTransceiver('video', { direction: 'recvonly' });
    }
    pc.addTransceiver('audio', { direction: 'recvonly' });

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    await apiFetch(`/api/devices/${device.id}/command`, {
      token,
      method: 'POST',
      body: JSON.stringify({ command: 'start_stream', payload: { kind } }),
    });

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'webrtc_signal',
          deviceId: device.id,
          fromRole: 'parent',
          streamKind: kind,
          signal: { sdp: offer },
        })
      );
    }
  }

  async function handleIncomingChildSignal(signal: Record<string, unknown>) {
    const pc = pcRef.current;
    if (!pc) return;
    if (signal.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp as RTCSessionDescriptionInit));
    } else if (signal.candidate) {
      await pc.addIceCandidate(new RTCIceCandidate(signal.candidate as RTCIceCandidateInit));
    }
  }

  async function stopStream() {
    await apiFetch(`/api/devices/${device.id}/command`, {
      token,
      method: 'POST',
      body: JSON.stringify({ command: 'stop_stream' }),
    }).catch(() => {});
    cleanupPeer();
    setStatusMsg('Channel closed');
  }

  async function toggleFlashlight() {
    const next = !flashlightOn;
    setFlashlightOn(next);
    await apiFetch(`/api/devices/${device.id}/command`, {
      token,
      method: 'POST',
      body: JSON.stringify({ command: 'toggle_flashlight', payload: { enabled: next } }),
    });
  }

  function startLocalRecording() {
    const stream = mediaStreamRef.current;
    if (!stream || stream.getTracks().length === 0) return;
    chunksRef.current = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    rec.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      setRecordings((prev) => [
        {
          id: crypto.randomUUID(),
          kind: activeKind || 'audio_oneway',
          createdAt: new Date().toLocaleTimeString(),
          url,
          sizeKb: Math.round(blob.size / 1024),
        },
        ...prev,
      ]);
      setIsRecording(false);
    };
    rec.start();
    recorderRef.current = rec;
    setIsRecording(true);
  }

  function stopLocalRecording() {
    recorderRef.current?.stop();
  }

  if (!device.capabilities.liveScreenMirroring) {
    return (
      <div className="glass-panel rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-base font-semibold text-amber-200">
              Live Remote Context Unavailable on iOS ({device.name})
            </h3>
            <p className="text-sm text-amber-100/80 mt-1">
              Apple iOS sandboxing prohibits third-party apps from silently mirroring screens, streaming background camera feeds,
              or capturing ambient microphone audio. Screen Time limits, Web Filtering, Web Time Limits, Location/Geofencing,
              and Inappropriate Image Detection remain active.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-2xl border border-slate-800/80 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-lg font-semibold text-white flex items-center gap-2">
              <Radio className={`w-5 h-5 ${activeKind ? 'text-emerald-400 animate-pulse' : 'text-cyan-400'}`} />
              Live Remote Context HUD
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {statusMsg} • Android 14+ per-session MediaProjection consent
            </p>
          </div>
          <a
            href={`/child-webrtc-sim?deviceId=${encodeURIComponent(device.id)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20 transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open Child WebRTC Test Streamer
          </a>
        </div>

        <div className="flex flex-wrap gap-2 mb-4">
          <button
            type="button"
            onClick={() => startStream('screen')}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeKind === 'screen'
                ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white shadow-lg shadow-cyan-500/20'
                : 'bg-slate-900 border border-slate-700 hover:border-cyan-500/50 text-white'
            }`}
          >
            <Monitor className="w-4 h-4 text-cyan-300" /> Screen Mirroring
          </button>
          <button
            type="button"
            onClick={() => startStream('camera_rear')}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeKind === 'camera_rear'
                ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white'
                : 'bg-slate-900 border border-slate-700 hover:border-cyan-500/50 text-white'
            }`}
          >
            <Camera className="w-4 h-4 text-indigo-300" /> Rear Camera
          </button>
          <button
            type="button"
            onClick={() => startStream('camera_front')}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeKind === 'camera_front'
                ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white'
                : 'bg-slate-900 border border-slate-700 hover:border-cyan-500/50 text-white'
            }`}
          >
            <Video className="w-4 h-4 text-indigo-300" /> Front Camera
          </button>
          <button
            type="button"
            onClick={() => startStream('audio_oneway')}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeKind === 'audio_oneway'
                ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white'
                : 'bg-slate-900 border border-slate-700 hover:border-cyan-500/50 text-white'
            }`}
          >
            <Mic className="w-4 h-4 text-emerald-300" /> One-Way Ambient Audio
          </button>
          <button
            type="button"
            onClick={toggleFlashlight}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold border transition ${
              flashlightOn ? 'bg-amber-400 border-amber-300 text-slate-950' : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-amber-400/50'
            }`}
          >
            <Flashlight className="w-4 h-4" /> Torch {flashlightOn ? 'ON' : 'OFF'}
          </button>
          {activeKind && (
            <>
              <button
                type="button"
                onClick={stopStream}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Square className="w-4 h-4" /> Disconnect
              </button>
              {!isRecording ? (
                <button
                  type="button"
                  onClick={startLocalRecording}
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300"
                >
                  Record Locally (Zero Cloud Storage)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopLocalRecording}
                  className="inline-flex items-center gap-2 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white animate-pulse"
                >
                  Stop Local Recording
                </button>
              )}
            </>
          )}
        </div>

        <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-cyan-500/20 bg-slate-950 flex items-center justify-center shadow-inner">
          <div className="pointer-events-none absolute top-3 left-3 z-10 flex items-center gap-2">
            <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase border ${
              activeKind ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300' : 'border-slate-700 bg-slate-900/80 text-slate-400'
            }`}>
              {activeKind ? `LIVE • ${activeKind.toUpperCase()}` : 'STANDBY'}
            </span>
            {isRecording && (
              <span className="rounded-full border border-rose-400/60 bg-rose-600/30 px-2.5 py-1 text-[10px] font-bold text-rose-200 animate-pulse">
                REC LOCAL
              </span>
            )}
          </div>
          <video ref={videoRef} autoPlay playsInline controls className="h-full w-full object-contain" />
          {!activeKind && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-500 pointer-events-none">
              <div className="h-16 w-16 rounded-2xl border border-slate-800 bg-slate-900/80 flex items-center justify-center mb-3">
                <Monitor className="w-8 h-8 text-cyan-400/60" />
              </div>
              <p className="text-sm font-medium text-slate-300">Encrypted WebRTC Media Viewport</p>
              <p className="text-xs mt-1 text-slate-500">Select Screen Mirroring, Camera, or open the Child WebRTC Test Streamer</p>
            </div>
          )}
        </div>
      </div>

      <div className="glass-panel rounded-2xl border border-slate-800/80 p-5">
        <h4 className="text-sm font-semibold text-white mb-1">My Recordings (Parent Device Local Only)</h4>
        <p className="text-xs text-slate-400 mb-3">
          Recordings are saved strictly in your browser memory/downloads with zero cloud server storage.
        </p>
        {recordings.length === 0 ? (
          <p className="text-xs text-slate-500">No local recordings captured in this session.</p>
        ) : (
          <div className="space-y-2">
            {recordings.map((r) => (
              <div key={r.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-xs">
                <span className="text-slate-200 font-medium">
                  {r.kind.toUpperCase()} • {r.createdAt} • {r.sizeKb} KB
                </span>
                <a
                  href={r.url}
                  download={`vsavcare-${r.kind}-${r.id.slice(0, 6)}.webm`}
                  className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 font-semibold"
                >
                  <Download className="w-3.5 h-3.5" /> Download .webm
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
