import crypto from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { FastifyRequest, FastifyReply } from 'fastify';
import type { UserRole } from '@vsavcare/shared';

const JWT_SECRET = new TextEncoder().encode(process.env.VSAVCARE_JWT_SECRET || 'vsavcare-dev-secret-change-in-production-32bytes!');

export interface AuthClaims {
  sub: string;
  familyId: string;
  role: UserRole;
  deviceId?: string;
  name: string;
  email?: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export async function signAuthToken(claims: AuthClaims): Promise<string> {
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(JWT_SECRET);
}

export async function verifyAuthToken(token: string): Promise<AuthClaims> {
  const { payload } = await jwtVerify(token, JWT_SECRET);
  return {
    sub: String(payload.sub),
    familyId: String(payload.familyId),
    role: payload.role as UserRole,
    deviceId: payload.deviceId ? String(payload.deviceId) : undefined,
    name: String(payload.name),
    email: payload.email ? String(payload.email) : undefined,
  };
}

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthClaims;
  }
}

export async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    reply.code(401).send({ error: 'Missing or invalid Authorization header' });
    return;
  }
  try {
    request.auth = await verifyAuthToken(header.slice(7));
  } catch {
    reply.code(401).send({ error: 'Invalid or expired token' });
  }
}

export async function requireParent(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requireAuth(request, reply);
  if (reply.sent) return;
  if (request.auth?.role !== 'parent') {
    reply.code(403).send({ error: 'Parent role required' });
  }
}

export async function requireChild(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requireAuth(request, reply);
  if (reply.sent) return;
  if (request.auth?.role !== 'child' || !request.auth.deviceId) {
    reply.code(403).send({ error: 'Bound child device role required' });
  }
}
