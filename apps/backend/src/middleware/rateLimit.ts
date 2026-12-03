import type { FastifyRequest, FastifyReply } from 'fastify';

interface RateBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateBucket>();

export function createRateLimiter(maxRequests: number, windowMs: number) {
  return async function rateLimitHook(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const key = `${request.ip}:${request.routeOptions?.url || request.url}`;
    const now = Date.now();
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return;
    }
    existing.count += 1;
    if (existing.count > maxRequests) {
      reply.code(429).send({ error: 'Too many requests, please slow down.' });
    }
  };
}
