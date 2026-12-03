import type { WebSocket } from 'ws';
import type { UserRole, WsSignalMessage } from '@vsavcare/shared';
import { verifyAuthToken } from './auth.js';
import { db } from './db.js';

interface ConnectedClient {
  socket: WebSocket;
  familyId: string;
  role: UserRole;
  userId: string;
  deviceId?: string;
}

class WsHub {
  private clients = new Set<ConnectedClient>();

  registerSocket(socket: WebSocket): void {
    let client: ConnectedClient | null = null;

    socket.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as WsSignalMessage;

        if (msg.type === 'auth') {
          const claims = await verifyAuthToken(msg.token);
          client = {
            socket,
            familyId: claims.familyId,
            role: claims.role,
            userId: claims.sub,
            deviceId: claims.deviceId,
          };
          this.clients.add(client);

          if (client.role === 'child' && client.deviceId) {
            db.prepare('UPDATE child_devices SET is_online = 1, last_seen_at = ? WHERE id = ?').run(
              new Date().toISOString(),
              client.deviceId
            );
            this.broadcastToFamily(client.familyId, {
              type: 'device_status',
              deviceId: client.deviceId,
              isOnline: true,
              batteryLevel: this.getDeviceBattery(client.deviceId),
            });
          }
          return;
        }

        if (!client) {
          socket.send(JSON.stringify({ error: 'Authenticate first with { type: "auth", token }' }));
          return;
        }

        if (msg.type === 'webrtc_signal') {
          this.routeWebRtcSignal(client, msg);
        } else if (msg.type === 'device_status' && client.role === 'child' && client.deviceId) {
          db.prepare('UPDATE child_devices SET is_online = ?, battery_level = ?, last_seen_at = ? WHERE id = ?').run(
            msg.isOnline ? 1 : 0,
            msg.batteryLevel,
            new Date().toISOString(),
            client.deviceId
          );
          this.broadcastToFamily(client.familyId, msg);
        }
      } catch {
        // Ignore malformed socket frames cleanly
      }
    });

    socket.on('close', () => {
      if (client) {
        this.clients.delete(client);
        if (client.role === 'child' && client.deviceId) {
          const stillConnected = Array.from(this.clients).some((c) => c.deviceId === client?.deviceId);
          if (!stillConnected) {
            db.prepare('UPDATE child_devices SET is_online = 0, last_seen_at = ? WHERE id = ?').run(
              new Date().toISOString(),
              client.deviceId
            );
            this.broadcastToFamily(client.familyId, {
              type: 'device_status',
              deviceId: client.deviceId,
              isOnline: false,
              batteryLevel: this.getDeviceBattery(client.deviceId),
            });
          }
        }
      }
    });
  }

  private getDeviceBattery(deviceId: string): number {
    const row = db.prepare('SELECT battery_level FROM child_devices WHERE id = ?').get(deviceId) as { battery_level: number } | undefined;
    return row?.battery_level ?? 100;
  }

  private routeWebRtcSignal(sender: ConnectedClient, msg: Extract<WsSignalMessage, { type: 'webrtc_signal' }>): void {
    // Enforce Android-only live remote context guard
    const targetDevice = db
      .prepare('SELECT id, family_id, platform FROM child_devices WHERE id = ? AND family_id = ?')
      .get(msg.deviceId, sender.familyId) as { id: string; family_id: string; platform: string } | undefined;

    if (!targetDevice || targetDevice.platform !== 'android') {
      return;
    }

    for (const peer of this.clients) {
      if (peer.familyId !== sender.familyId || peer === sender) continue;
      if (sender.role === 'parent' && peer.role === 'child' && peer.deviceId === msg.deviceId) {
        this.safeSend(peer.socket, msg);
      } else if (sender.role === 'child' && peer.role === 'parent') {
        this.safeSend(peer.socket, msg);
      }
    }
  }

  broadcastToFamily(familyId: string, msg: WsSignalMessage, roleFilter?: UserRole): void {
    for (const peer of this.clients) {
      if (peer.familyId !== familyId) continue;
      if (roleFilter && peer.role !== roleFilter) continue;
      this.safeSend(peer.socket, msg);
    }
  }

  sendToDevice(deviceId: string, msg: WsSignalMessage): void {
    for (const peer of this.clients) {
      if (peer.role === 'child' && peer.deviceId === deviceId) {
        this.safeSend(peer.socket, msg);
      }
    }
  }

  private safeSend(socket: WebSocket, msg: WsSignalMessage): void {
    if (socket.readyState === socket.OPEN) {
      socket.send(JSON.stringify(msg));
    }
  }
}

export const wsHub = new WsHub();
