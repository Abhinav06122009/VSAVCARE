'use client';

import React, { useRef, useState } from 'react';
import { Radio, Monitor, Camera } from 'lucide-react';
import { apiFetch, WS_BASE } from '@/lib/api';

export default function ChildWebRtcSimPage() {
  const [pairingCode, setPairingCode] = useState('');
  const [deviceName, setDeviceName] = useState('Web Android Sim');
  const [status, setStatus] = useState('Not connected — enter a 9-digit pairing code from Parent Dashboard');
  const [sourceMode, setSourceMode] = useState<'canvas' | 'screen' | 'camera'>('canvas');
  const previewRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const deviceIdRef = useRef<string>('');
  const tokenRef = useRef<string>('');

  async function bindAndConnect(e: React.FormEvent) {
    e.preventDefault();
    try {
      const bound = await apiFetch<{ token: string; device: { id: string } }>('/api/pairing/bind', {
        method: 'POST',
        body: JSON.stringify({
          code: pairingCode.trim(),
          deviceName,
          platform: 'android',
          osVersion: 'Android 15 (Browser Sim)',
          agentVersion: '1.0.0-web',
        }),
      });
      tokenRef.current = bound.token;
      deviceIdRef.current = bound.device.id;
      setStatus(`Bound as ${bound.device.id}. Connecting WebSocket...`);

      const ws = new WebSocket(WS_BASE);
      wsRef.current = ws;
      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token: bound.token }));
        setStatus(`Connected! Waiting for parent to click Screen Mirroring / Camera / One-Way Audio...`);
      };

      ws.onmessage = async (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'command' && msg.command === 'stop_stream') {
          pcRef.current?.close();
          pcRef.current = null;
          setStatus('Stream stopped by parent.');
        } else if (msg.type === 'webrtc_signal' && msg.fromRole === 'parent') {
          if (msg.signal.sdp) {
            await startChildAnswer(msg.signal.sdp);
          } else if (msg.signal.candidate && pcRef.current) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.signal.candidate));
          }
        }
      };
    } catch (err: any) {
      setStatus(`Error: ${err.message}`);
    }
  }

  async function getSimulatedStream(): Promise<MediaStream> {
    if (sourceMode === 'screen') {
      return navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    }
    if (sourceMode === 'camera') {
      return navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    }
    // Synthetic animated Android screen stream (works without webcam/permissions)
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    let frame = 0;
    const draw = () => {
      frame += 1;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#4f46e5';
      ctx.fillRect(24, 24, canvas.width - 48, 48);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('VSAVCARE Android Child Screen Mirror (Simulated)', 40, 55);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '16px monospace';
      ctx.fillText(`Time: ${new Date().toLocaleTimeString()}  Frame: ${frame}`, 40, 120);
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(320 + Math.sin(frame * 0.05) * 160, 220, 28, 0, Math.PI * 2);
      ctx.fill();
      requestAnimationFrame(draw);
    };
    draw();
    return canvas.captureStream(24);
  }

  async function startChildAnswer(offerSdp: RTCSessionDescriptionInit) {
    pcRef.current?.close();
    const iceRes = await apiFetch<{ iceServers: RTCIceServer[] }>('/api/rtc/ice-servers', { token: tokenRef.current });
    const pc = new RTCPeerConnection({ iceServers: iceRes.iceServers });
    pcRef.current = pc;

    const stream = await getSimulatedStream();
    if (previewRef.current) previewRef.current.srcObject = stream;
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    pc.onicecandidate = (evt) => {
      if (evt.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'webrtc_signal',
            deviceId: deviceIdRef.current,
            fromRole: 'child',
            signal: { candidate: evt.candidate.toJSON() },
          })
        );
      }
    };

    await pc.setRemoteDescription(new RTCSessionDescription(offerSdp));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    wsRef.current?.send(
      JSON.stringify({
        type: 'webrtc_signal',
        deviceId: deviceIdRef.current,
        fromRole: 'child',
        signal: { sdp: answer },
      })
    );
    setStatus('Streaming live WebRTC feed to Parent Dashboard!');
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 p-8 flex justify-center">
      <div className="w-full max-w-2xl space-y-6">
        <div className="flex items-center gap-3">
          <Radio className="w-7 h-7 text-indigo-400" />
          <div>
            <h1 className="text-xl font-bold text-white">Android Child WebRTC Streamer Simulator</h1>
            <p className="text-xs text-slate-400">{status}</p>
          </div>
        </div>

        <form onSubmit={bindAndConnect} className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-400 mb-1">9-Digit Pairing Code</label>
              <input
                value={pairingCode}
                onChange={(e) => setPairingCode(e.target.value)}
                placeholder="123456789"
                required
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Simulated Device Name</label>
              <input
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
            </div>
          </div>

          <div className="flex gap-2">
            {[
              { id: 'canvas', label: 'Synthetic Screen Canvas (No Permissions)', icon: Monitor },
              { id: 'screen', label: 'Real PC Screen Share', icon: Monitor },
              { id: 'camera', label: 'Real Webcam + Mic', icon: Camera },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSourceMode(m.id as any)}
                className={`flex-1 rounded-lg border py-2 px-2 font-medium ${
                  sourceMode === m.id ? 'border-indigo-500 bg-indigo-600/20 text-indigo-200' : 'border-slate-700 bg-slate-950 text-slate-400'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button type="submit" className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-500 py-2.5 font-semibold text-white">
            Bind &amp; Connect Child Agent
          </button>
        </form>

        <canvas ref={canvasRef} width={640} height={360} className="hidden" />
        <video ref={previewRef} autoPlay muted playsInline className="w-full rounded-xl border border-slate-800 bg-black aspect-video" />
      </div>
    </div>
  );
}
