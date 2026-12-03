import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { initDatabase, runTtlPurge } from './db.js';
import { wsHub } from './wsHub.js';
import { seedDemoFamilyIfEmpty } from './demoSeed.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { checkOfflineDevices } from './services/deviceService.js';
import { registerAuthRoutes } from './routes/authRoutes.js';
import { registerDeviceRoutes } from './routes/deviceRoutes.js';
import { registerTelemetryRoutes } from './routes/telemetryRoutes.js';
import { registerSafetyRoutes } from './routes/safetyRoutes.js';
import { registerFamilyRoutes } from './routes/familyRoutes.js';

initDatabase();
seedDemoFamilyIfEmpty();

const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || '::';

const app = Fastify({ logger: true, bodyLimit: 6 * 1024 * 1024 });

await app.register(cors, { origin: true, credentials: true });
await app.register(websocket);

// Global sliding-window rate limiter
app.addHook('onRequest', createRateLimiter(240, 60_000));

app.get('/ws', { websocket: true }, (socket) => {
  wsHub.registerSocket(socket);
});

app.get('/api/health', async () => ({
  status: 'ok',
  service: 'vsavcare-cloud-control-plane',
  timestamp: new Date().toISOString(),
}));

await registerAuthRoutes(app);
await registerDeviceRoutes(app);
await registerTelemetryRoutes(app);
await registerSafetyRoutes(app);
await registerFamilyRoutes(app);

// Background TTL enforcement every 60s + offline device watchdog (>30m unseen)
const ttlTimer = setInterval(() => {
  runTtlPurge();
  checkOfflineDevices().catch(() => {});
}, 60_000);
ttlTimer.unref();

app.listen({ port: PORT, host: HOST }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
