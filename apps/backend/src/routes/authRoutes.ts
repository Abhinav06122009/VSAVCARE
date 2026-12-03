import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '../db.js';
import { hashPassword, verifyPassword, signAuthToken, requireParent } from '../auth.js';
import { seedDemoFamilyIfEmpty } from '../demoSeed.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const authLimiter = createRateLimiter(30, 60_000);

const registerSchema = z.object({
  familyName: z.string().min(2).max(80),
  parentName: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(8),
  jurisdiction: z.enum(['US_COPPA', 'EU_GDPR_K', 'UK_AADC', 'GLOBAL']).default('US_COPPA'),
  verifiableConsentMethod: z.enum(['email_otp_ack', 'payment_card_microcheck', 'signed_guardian_attestation']).default('signed_guardian_attestation'),
  childAgeBracket: z.enum(['under_13', '13_to_15', '16_to_17']).default('13_to_15'),
});

export async function registerAuthRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/auth/register', { preHandler: authLimiter }, async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const { familyName, parentName, email, password, jurisdiction, verifiableConsentMethod, childAgeBracket } = parsed.data;
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
    if (existing) return reply.code(409).send({ error: 'Email already registered' });

    const nowIso = new Date().toISOString();
    const familyId = crypto.randomUUID();
    const userId = crypto.randomUUID();
    const adminCode = String(crypto.randomInt(100000, 999999));

    db.prepare('INSERT INTO families (id, name, admin_code, created_at) VALUES (?, ?, ?, ?)').run(
      familyId,
      familyName,
      adminCode,
      nowIso
    );
    db.prepare('INSERT INTO users (id, family_id, email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      userId,
      familyId,
      email.toLowerCase(),
      parentName,
      'parent',
      hashPassword(password),
      nowIso
    );
    db.prepare(
      'INSERT INTO compliance_consents (id, family_id, parent_email, jurisdiction, verifiable_consent_method, child_age_bracket, retention_days_usage, retention_hours_notifications, consented_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), familyId, email.toLowerCase(), jurisdiction, verifiableConsentMethod, childAgeBracket, 30, 48, nowIso);

    const token = await signAuthToken({
      sub: userId,
      familyId,
      role: 'parent',
      name: parentName,
      email: email.toLowerCase(),
    });

    return reply.code(201).send({
      token,
      user: { id: userId, familyId, name: parentName, email: email.toLowerCase(), role: 'parent' },
    });
  });

  app.post('/api/auth/login', { preHandler: authLimiter }, async (request, reply) => {
    const parsed = z.object({ email: z.string().email(), password: z.string() }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid credentials payload' });

    const user = db
      .prepare('SELECT id, family_id, email, name, role, password_hash FROM users WHERE email = ?')
      .get(parsed.data.email.toLowerCase()) as
      | { id: string; family_id: string; email: string; name: string; role: 'parent' | 'child'; password_hash: string }
      | undefined;

    if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
      return reply.code(401).send({ error: 'Invalid email or password' });
    }

    const token = await signAuthToken({
      sub: user.id,
      familyId: user.family_id,
      role: user.role,
      name: user.name,
      email: user.email,
    });

    return {
      token,
      user: { id: user.id, familyId: user.family_id, name: user.name, email: user.email, role: user.role },
    };
  });

  app.post('/api/demo/seed', async () => seedDemoFamilyIfEmpty());

  app.get('/api/family', { preHandler: requireParent }, async (request) => {
    const familyId = request.auth!.familyId;
    const family = db.prepare('SELECT id, name, admin_code, created_at FROM families WHERE id = ?').get(familyId) as {
      id: string;
      name: string;
      admin_code: string;
      created_at: string;
    };
    const consents = db.prepare('SELECT * FROM compliance_consents WHERE family_id = ?').all(familyId);
    return { family, consents };
  });
}
