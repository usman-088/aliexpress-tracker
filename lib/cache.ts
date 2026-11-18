/** Tiny in-memory TTL cache + fixed-window rate limiter (per server instance). */

interface Entry<T> {
  value: T;
  storedAt: number;
  expiresAt: number;
}

export class TTLCache<T> {
  private map = new Map<string, Entry<T>>();
  constructor(private maxEntries = 1000) {}

  get(key: string): Entry<T> | null {
    const e = this.map.get(key);
    if (!e) return null;
    if (Date.now() > e.expiresAt) {
      this.map.delete(key);
      return null;
    }
    return e;
  }

  set(key: string, value: T, ttlMs: number): void {
    if (this.map.size >= this.maxEntries) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
    const now = Date.now();
    this.map.set(key, { value, storedAt: now, expiresAt: now + ttlMs });
  }

  clear(): void {
    this.map.clear();
  }
}

export class RateLimiter {
  private hits = new Map<string, { count: number; windowStart: number }>();
  constructor(
    private limit: number,
    private windowMs = 60_000,
  ) {}

  /** Returns seconds to wait, or 0 when the call is allowed. */
  check(key: string): number {
    const now = Date.now();
    const h = this.hits.get(key);
    if (!h || now - h.windowStart >= this.windowMs) {
      this.hits.set(key, { count: 1, windowStart: now });
      if (this.hits.size > 5000) this.hits.clear();
      return 0;
    }
    if (h.count >= this.limit) return Math.ceil((h.windowStart + this.windowMs - now) / 1000);
    h.count++;
    return 0;
  }
}

/** Survive hot-reloads in dev by parking singletons on globalThis. */
export function singleton<T>(name: string, create: () => T): T {
  const g = globalThis as unknown as Record<string, T>;
  const key = `__aeTracker_${name}`;
  if (!g[key]) g[key] = create();
  return g[key];
}
