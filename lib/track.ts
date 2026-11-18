/**
 * Orchestrates a lookup: validate → demo / cache → Cainiao (batched) → 17TRACK fallback.
 * Server-only (reads env, keeps a process-wide cache).
 */
import type { Parcel, TrackResultItem } from "./types";
import { TTLCache, singleton } from "./cache";
import { demoModule } from "./demo";
import { ProviderError, fetchCainiao, normalizeCainiao, type CainiaoModule } from "./providers/cainiao";
import { fetch17Track, normalize17Track, pending17TrackParcel } from "./providers/seventeen";
import { isDemoNumber, trackingNumberWarning, validateTrackingNumber } from "./validate";

export interface TrackOptions {
  /** Skip the cache (still never re-asks Cainiao within MIN_REFETCH_MS). */
  fresh?: boolean;
  seventeenKey?: string | null;
  cacheSeconds?: number;
  demoEnabled?: boolean;
  fetchImpl?: typeof fetch;
  /** Wait between 17TRACK register and first read (tests set 0). */
  seventeenWaitMs?: number;
}

const MIN_REFETCH_MS = 60_000;
const NOT_FOUND_TTL_MS = 3 * 60_000;

const cache = singleton("parcelCache", () => new TTLCache<Parcel>(2000));

export function clearTrackCache(): void {
  cache.clear();
}

function envOptions(): Required<Pick<TrackOptions, "seventeenKey" | "cacheSeconds" | "demoEnabled">> {
  return {
    seventeenKey: process.env.SEVENTEEN_TRACK_API_KEY?.trim() || null,
    cacheSeconds: Number(process.env.TRACK_CACHE_SECONDS) || 600,
    demoEnabled: (process.env.DEMO_NUMBERS ?? "on").toLowerCase() !== "off",
  };
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

export async function trackNumbers(numbers: string[], options: TrackOptions = {}): Promise<TrackResultItem[]> {
  const opts = { ...envOptions(), ...options };
  const fetchImpl = opts.fetchImpl ?? fetch;
  const checkedAt = new Date().toISOString();
  const results = new Map<string, TrackResultItem>();
  const toFetch: string[] = [];

  for (const n of numbers) {
    const warning = trackingNumberWarning(n);
    const invalid = validateTrackingNumber(n);
    if (invalid || (isDemoNumber(n) && !opts.demoEnabled)) {
      results.set(n, { trackingNumber: n, parcel: null, error: invalid ?? "Demo numbers are disabled.", warning, cached: false });
      continue;
    }
    if (isDemoNumber(n)) {
      const parcel = normalizeCainiao(demoModule(n)!, { checkedAt, source: "demo" });
      results.set(n, { trackingNumber: n, parcel, error: null, warning: null, cached: false });
      continue;
    }
    const hit = cache.get(n);
    if (hit && (!opts.fresh || Date.now() - hit.storedAt < MIN_REFETCH_MS)) {
      results.set(n, { trackingNumber: n, parcel: hit.value, error: null, warning, cached: true });
      continue;
    }
    toFetch.push(n);
  }

  if (toFetch.length) {
    // 1) Cainiao, all numbers in as few requests as possible.
    let modules = new Map<string, CainiaoModule>();
    let cainiaoError: string | null = null;
    try {
      modules = await fetchCainiao(toFetch, { fetchImpl });
    } catch (err) {
      cainiaoError = err instanceof ProviderError ? err.message : "Cainiao lookup failed.";
    }

    // 2) Per number: keep Cainiao data if it has scans, otherwise try 17TRACK (when configured).
    await mapLimit(toFetch, 3, async (n) => {
      const warning = trackingNumberWarning(n);
      const mod = modules.get(n) ?? (cainiaoError ? null : { mailNo: n, detailList: [] });
      const fromCainiao = mod ? normalizeCainiao(mod, { checkedAt }) : null;

      let parcel: Parcel | null = fromCainiao?.found ? fromCainiao : null;
      let error: string | null = null;

      if (!parcel && opts.seventeenKey) {
        try {
          const r = await fetch17Track(n, opts.seventeenKey, { fetchImpl, waitMs: opts.seventeenWaitMs });
          if (r.accepted) parcel = normalize17Track(n, r.accepted, { checkedAt });
          else if (r.pending) parcel = fromCainiao ?? pending17TrackParcel(n, checkedAt);
          if (parcel && !parcel.found && r.pending) parcel = { ...parcel, note: pending17TrackParcel(n).note };
        } catch (err) {
          error = err instanceof ProviderError ? err.message : "17TRACK lookup failed.";
        }
      }

      if (!parcel && fromCainiao) {
        parcel = fromCainiao; // not found yet, but a valid answer
        error = null;
      }
      if (!parcel) {
        error = [cainiaoError, error].filter(Boolean).join(" ") || "No tracking data available.";
        error += " Try again in a few minutes, or open the official tracking page.";
      }

      if (parcel) {
        cache.set(n, parcel, parcel.found ? opts.cacheSeconds * 1000 : NOT_FOUND_TTL_MS);
      }
      results.set(n, { trackingNumber: n, parcel, error: parcel ? null : error, warning, cached: false });
    });
  }

  return numbers.map((n) => results.get(n)!);
}
