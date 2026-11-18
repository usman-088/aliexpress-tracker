/**
 * 17TRACK Tracking API v2.4 — optional fallback (needs SEVENTEEN_TRACK_API_KEY).
 *
 *   POST /register      [{ number }]   → starts tracking (costs 1 quota, once per number)
 *   POST /gettrackinfo  [{ number }]   → full result for registered numbers (free to repeat)
 *
 * Flow: gettrackinfo → if "not registered" (-18019902) → register → short wait → gettrackinfo.
 * Registering once and re-reading keeps the free plan (100 numbers/month) going much further
 * than the real-time endpoint, which charges on every call.
 */
import type { Parcel, ParcelStatus, ProgressStep, TrackEvent } from "../types";
import { STATUS_META, map17Stage, map17Status, mapByKeywords } from "../status";
import { cainiaoUrl, lastMileUrl, universalUrl } from "../links";
import { ProviderError } from "./cainiao";

export const SEVENTEEN_API = "https://api.17track.net/track/v2.4";
const TIMEOUT_MS = 15_000;

const ERR_NOT_REGISTERED = -18019902;
const ERR_ALREADY_REGISTERED = -18019901;
const ERR_NO_INFO_YET = -18019909;

interface S17Address {
  country?: string | null;
  state?: string | null;
  city?: string | null;
}

export interface S17Event {
  time_iso?: string | null;
  time_utc?: string | null;
  time_raw?: { date?: string | null; time?: string | null; timezone?: string | null } | null;
  description?: string | null;
  description_translation?: { lang?: string; description?: string | null } | null;
  location?: string | null;
  stage?: string | null;
  sub_status?: string | null;
  address?: S17Address | null;
}

export interface S17TrackInfo {
  shipping_info?: { shipper_address?: S17Address | null; recipient_address?: S17Address | null } | null;
  latest_status?: { status?: string | null; sub_status?: string | null; sub_status_descr?: string | null } | null;
  latest_event?: S17Event | null;
  time_metrics?: {
    days_after_order?: number | null;
    days_of_transit?: number | null;
    days_of_transit_done?: number | null;
    estimated_delivery_date?: { source?: string | null; from?: string | null; to?: string | null } | null;
  } | null;
  misc_info?: { local_number?: string | null; local_provider?: string | null } | null;
  tracking?: {
    providers?: Array<{
      provider?: { key?: number; name?: string | null; alias?: string | null; homepage?: string | null; country?: string | null } | null;
      events?: S17Event[] | null;
    }> | null;
  } | null;
}

export interface S17Accepted {
  number: string;
  carrier?: number;
  track_info?: S17TrackInfo | null;
}

interface S17Response {
  code: number;
  data?: {
    accepted?: S17Accepted[];
    rejected?: Array<{ number: string; error?: { code?: number; message?: string } }>;
  };
}

async function call(path: string, body: unknown, key: string, fetchImpl: typeof fetch): Promise<S17Response> {
  let res: Response;
  try {
    res = await fetchImpl(`${SEVENTEEN_API}${path}`, {
      method: "POST",
      headers: { "17token": key, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ProviderError("17TRACK is unreachable.", "17track");
  }
  if (res.status === 401) throw new ProviderError("17TRACK rejected the API key.", "17track");
  if (res.status === 429) throw new ProviderError("17TRACK rate limit reached — try again in a minute.", "17track");
  if (!res.ok) throw new ProviderError(`17TRACK answered HTTP ${res.status}.`, "17track");
  const json = (await res.json()) as S17Response;
  if (json.code !== 0) throw new ProviderError(`17TRACK error code ${json.code}.`, "17track");
  return json;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function fetch17Track(
  number: string,
  key: string,
  { fetchImpl = fetch, waitMs = 2500 }: { fetchImpl?: typeof fetch; waitMs?: number } = {},
): Promise<{ accepted: S17Accepted | null; pending: boolean }> {
  const read = async () => {
    const r = await call("/gettrackinfo", [{ number }], key, fetchImpl);
    const accepted = r.data?.accepted?.find((a) => a.number?.toUpperCase() === number) ?? r.data?.accepted?.[0] ?? null;
    const rejectedCode = r.data?.rejected?.[0]?.error?.code ?? null;
    return { accepted, rejectedCode };
  };

  let { accepted, rejectedCode } = await read();
  if (accepted?.track_info) return { accepted, pending: false };

  if (rejectedCode === ERR_NOT_REGISTERED) {
    const reg = await call("/register", [{ number }], key, fetchImpl);
    const regErr = reg.data?.rejected?.[0]?.error;
    if (regErr && regErr.code !== ERR_ALREADY_REGISTERED) {
      throw new ProviderError(`17TRACK could not register this number (${regErr.message ?? regErr.code}).`, "17track");
    }
    await sleep(waitMs);
    ({ accepted, rejectedCode } = await read());
    if (accepted?.track_info) return { accepted, pending: false };
    return { accepted: null, pending: true };
  }

  if (rejectedCode === ERR_NO_INFO_YET || accepted) return { accepted: null, pending: true };
  return { accepted: null, pending: false };
}

/* ----------------------------------------------------------------------------------------------
 * Normalising
 * --------------------------------------------------------------------------------------------*/

const clean = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();

function place(a: S17Address | null | undefined): string | null {
  if (!a) return null;
  const parts = [clean(a.city), clean(a.state), clean(a.country)].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

export function s17Event(e: S17Event): TrackEvent {
  const description = clean(e.description) || "Carrier update";
  const translated = clean(e.description_translation?.description);
  const info: [ParcelStatus, ProgressStep] | null =
    map17Stage(e.stage) ?? (e.sub_status ? map17Status(e.sub_status.split("_")[0], e.sub_status) : null) ?? mapByKeywords(description);
  const rawTime = e.time_raw?.date ? `${e.time_raw.date}${e.time_raw.time ? ` ${e.time_raw.time}` : ""}` : null;
  let time: string | null = null;
  const t = e.time_utc || e.time_iso;
  if (t && !Number.isNaN(Date.parse(t))) time = new Date(t).toISOString();
  return {
    time,
    localTime: rawTime,
    timeZone: e.time_raw?.timezone ?? null,
    description: translated && translated !== description ? translated : description,
    detail: translated && translated !== description ? description : null,
    location: clean(e.location) || place(e.address),
    status: info?.[0] ?? null,
    step: info?.[1] ?? null,
    code: e.sub_status ?? e.stage ?? null,
  };
}

export function normalize17Track(
  number: string,
  a: S17Accepted,
  { checkedAt = new Date().toISOString() } = {},
): Parcel {
  const info = a.track_info ?? {};
  const providers = info.tracking?.providers ?? [];

  // Merge events of every provider (e.g. Cainiao + DHL), newest first, deduped.
  const seen = new Set<string>();
  const events: TrackEvent[] = [];
  for (const p of providers) {
    for (const raw of p.events ?? []) {
      const ev = s17Event(raw);
      const key = `${ev.time}|${ev.description.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        events.push(ev);
      }
    }
  }
  events.sort((x, y) => (y.time ?? "").localeCompare(x.time ?? ""));

  const ls = info.latest_status;
  const mapped = map17Status(ls?.status, ls?.sub_status);
  const latest = info.latest_event ? s17Event(info.latest_event) : (events[0] ?? null);
  const found = events.length > 0 || (!!ls?.status && ls.status !== "NotFound");
  const status: ParcelStatus = mapped?.[0] ?? latest?.status ?? (found ? "unknown" : "not_found");

  let step = events.reduce<ProgressStep>((max, e) => (e.step !== null && e.step > max ? e.step : max), 0);
  if (status === "delivered") step = 5;
  else if (mapped && mapped[1] > step && status !== "problem" && status !== "returning") step = mapped[1];

  const deliveredAt = status === "delivered" ? (latest?.time ?? null) : null;
  const est = info.time_metrics?.estimated_delivery_date;
  const eta =
    status !== "delivered" && est && (est.from || est.to)
      ? { from: est.from ?? est.to ?? null, to: est.to && est.to !== est.from ? est.to : null }
      : null;

  // Last-mile carrier's own number (e.g. the DHL number after hand-over), when 17TRACK knows it.
  const localNumber = clean(info.misc_info?.local_number).toUpperCase() || null;
  const localProvider = clean(info.misc_info?.local_provider) || null;
  const lastMile =
    localNumber && localNumber !== number
      ? { carrier: localProvider, trackingNumber: localNumber, url: lastMileUrl(localProvider, localNumber) }
      : null;

  return {
    trackingNumber: number,
    found,
    status,
    statusText: clean(ls?.sub_status_descr) || latest?.description || STATUS_META[status].label,
    step,
    source: "17track",
    originCountry: clean(info.shipping_info?.shipper_address?.country) || null,
    destinationCountry: clean(info.shipping_info?.recipient_address?.country) || null,
    daysInTransit: info.time_metrics?.days_of_transit ?? info.time_metrics?.days_after_order ?? null,
    eta,
    deliveredAt,
    lastMile,
    events,
    latestEvent: latest,
    officialUrl: cainiaoUrl(number),
    universalUrl: universalUrl(number),
    checkedAt,
    note: null,
  };
}

export function pending17TrackParcel(number: string, checkedAt = new Date().toISOString()): Parcel {
  return {
    trackingNumber: number,
    found: false,
    status: "not_found",
    statusText: "Waiting for first scan",
    step: 0,
    source: "17track",
    originCountry: null,
    destinationCountry: null,
    daysInTransit: null,
    eta: null,
    deliveredAt: null,
    lastMile: null,
    events: [],
    latestEvent: null,
    officialUrl: cainiaoUrl(number),
    universalUrl: universalUrl(number),
    checkedAt,
    note: "Registered with 17TRACK. The first results usually appear within a few minutes — refresh shortly.",
  };
}
