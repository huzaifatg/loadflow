// ─── Bounded In-Memory Sliding-Window Rate Limiter ──────────────────────────
// Protects public endpoints (/api/access-requests, /api/invitations/accept,
// /api/auth/forgot-password) against burst abuse without requiring Redis.
//
// INFRASTRUCTURE LIMITATION:
// This limiter stores state per Node.js process memory. On multi-instance
// serverless deployments (e.g. Vercel), limits apply per warm instance rather
// than globally across all regions/lambdas. Pair with upstream WAF / Upstash
// Redis rate limiting when traffic scales.

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface BucketEntry {
  timestamps: number[];
}

const MAX_BUCKETS = 5_000;
const store = new Map<string, BucketEntry>();

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  nowMs: number = Date.now()
): RateLimitResult {
  const cutoff = nowMs - windowMs;
  const entry = store.get(key);

  if (entry) {
    entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff);
    if (entry.timestamps.length >= limit) {
      const oldest = entry.timestamps[0] ?? nowMs;
      const retryAfterMs = Math.max(1_000, oldest + windowMs - nowMs);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1_000),
      };
    }
    entry.timestamps.push(nowMs);
    return {
      allowed: true,
      remaining: Math.max(0, limit - entry.timestamps.length),
      retryAfterSeconds: 0,
    };
  }

  // Bound memory usage under spoofed IP floods
  if (store.size >= MAX_BUCKETS) {
    const firstKey = store.keys().next().value;
    if (firstKey !== undefined) {
      store.delete(firstKey);
    }
  }

  store.set(key, { timestamps: [nowMs] });
  return {
    allowed: true,
    remaining: Math.max(0, limit - 1),
    retryAfterSeconds: 0,
  };
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  return 'unknown';
}

export function resetRateLimitStore(): void {
  store.clear();
}
