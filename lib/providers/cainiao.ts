/**
 * Cainiao (AliExpress logistics) — public tracking endpoint used by global.cainiao.com itself.
 *
 *   GET https://global.cainiao.com/global/detail.json?mailNos=A,B,C&lang=en-US
 *   → { success: true, module: [{ mailNo, status, statusDesc, detailList: [...], ... }] }
 *
 * No key needed. `mailNos` is comma-separated, so we batch (10 per request) — Alibaba throttles
 * traffic it finds unusual, and one request per parcel is exactly that. An unknown / not yet
 * scanned number is NOT an error: it comes back with an empty detailList.
 */
import type { Parcel, ParcelStatus, ProgressStep, TrackEvent } from "../types";
import {
  STATUS_META,
  mapByKeywords,
  mapCainiaoAction,
  mapCainiaoGroup,
  mapCainiaoStatusToken,
} from "../status";
import { cainiaoUrl, lastMileUrl, universalUrl } from "../links";

export const CAINIAO_API = "https://global.cainiao.com/global/detail.json";
const BATCH_SIZE = 10;
const TIMEOUT_MS = 12_000;

export interface CainiaoTrace {
  time?: number | null;
  timeStr?: string | null;
  timeZone?: string | null;
  desc?: string | null;
  standerdDesc?: string | null; // Cainiao's spelling
  descTitle?: string | null;
  actionCode?: string | null;
  group?: { nodeCode?: string | null; nodeDesc?: string | null } | null;
}

export interface CainiaoModule {
  mailNo?: string;
  mailNoSource?: string;
  status?: string | null;
  statusDesc?: string | null;
  originCountry?: string | null;
  destCountry?: string | null;
  daysNumber?: string | null;
  copyRealMailNo?: string | null;
  realMailNo?: string | null;
  destCpInfo?: { cpName?: string | null; cpCode?: string | null } | null;
  globalEtaInfo?: { etaDesc?: string | null; deliveryMinTime?: number | null; deliveryMaxTime?: number | null } | null;
  latestTrace?: CainiaoTrace | null;
  detailList?: CainiaoTrace[] | null;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly provider: string,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

/* ----------------------------------------------------------------------------------------------
 * Fetching
 * --------------------------------------------------------------------------------------------*/

export async function fetchCainiao(
  numbers: string[],
  { lang = "en-US", fetchImpl = fetch }: { lang?: string; fetchImpl?: typeof fetch } = {},
): Promise<Map<string, CainiaoModule>> {
  const out = new Map<string, CainiaoModule>();
  for (let i = 0; i < numbers.length; i += BATCH_SIZE) {
    const batch = numbers.slice(i, i + BATCH_SIZE);
    const url = `${CAINIAO_API}?mailNos=${encodeURIComponent(batch.join(","))}&lang=${encodeURIComponent(lang)}`;
    let res: Response;
    try {
      res = await fetchImpl(url, {
        headers: {
          Accept: "application/json, text/plain, */*",
          "Accept-Language": "en-US,en;q=0.9",
          Referer: "https://global.cainiao.com/",
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      const reason = err instanceof Error && err.name === "TimeoutError" ? "timed out" : "is unreachable";
      throw new ProviderError(`Cainiao ${reason}.`, "cainiao");
    }
    if (!res.ok) throw new ProviderError(`Cainiao answered HTTP ${res.status}.`, "cainiao");

    const body = await res.text();
    if (body.trimStart().startsWith("<")) {
      // Anti-bot / captcha page instead of JSON.
      throw new ProviderError("Cainiao is rate-limiting requests right now (captcha page).", "cainiao");
    }
    let payload: { success?: boolean; module?: unknown; errorCode?: string; errorMsg?: string };
    try {
      payload = JSON.parse(body);
    } catch {
      throw new ProviderError("Cainiao sent an unreadable response.", "cainiao");
    }
    if (!payload || payload.success === false) {
      throw new ProviderError(`Cainiao refused the request (${payload?.errorMsg || payload?.errorCode || "success=false"}).`, "cainiao");
    }
    if (!Array.isArray(payload.module)) throw new ProviderError("Cainiao response had no parcel list.", "cainiao");

    for (const entry of payload.module as CainiaoModule[]) {
      if (entry && typeof entry.mailNo === "string" && entry.mailNo) {
        out.set(entry.mailNo.toUpperCase(), entry);
      }
    }
  }
  return out;
}

/* ----------------------------------------------------------------------------------------------
 * Normalising
 * --------------------------------------------------------------------------------------------*/

const clean = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();

/** "GMT+08:00" | "GMT+8" | "GMT-3" → "+08:00" */
function tzOffset(tz: string | null | undefined): string | null {
  const m = /(?:GMT|UTC)\s*([+-])(\d{1,2})(?::?(\d{2}))?/i.exec(tz ?? "");
  if (!m) return null;
  return `${m[1]}${m[2].padStart(2, "0")}:${m[3] ?? "00"}`;
}

/** Event time as ISO UTC — epoch ms preferred, else the wall-clock string + its zone. */
function eventTime(t: CainiaoTrace): string | null {
  if (typeof t.time === "number" && t.time > 0) {
    const d = new Date(t.time);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/.exec(clean(t.timeStr));
  if (m) {
    const offset = tzOffset(t.timeZone) ?? "+08:00"; // Cainiao defaults to China time
    const d = new Date(`${m[1]}T${m[2].length === 5 ? `${m[2]}:00` : m[2]}${offset}`);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return null;
}

/** "[Xiaoshan District] Departed from sorting center" → ["Xiaoshan District", "Departed from sorting center"] */
function splitLocation(text: string): [string | null, string] {
  const m = /^\[([^\]]{1,80})\]\s*(.*)$/.exec(text);
  return m ? [m[1].trim(), m[2].trim()] : [null, text];
}

function classify(t: CainiaoTrace, text: string): [ParcelStatus, ProgressStep] | null {
  return mapCainiaoAction(t.actionCode) ?? mapCainiaoGroup(t.group?.nodeCode) ?? mapByKeywords(text);
}

export function cainiaoEvent(t: CainiaoTrace): TrackEvent {
  const [loc1, desc] = splitLocation(clean(t.desc));
  const [loc2, std] = splitLocation(clean(t.standerdDesc));
  const description = desc || std || clean(t.group?.nodeDesc) || t.actionCode || "Carrier update";
  const detail = std && std.toLowerCase() !== description.toLowerCase() ? std : null;
  const info = classify(t, `${description} ${detail ?? ""}`);
  return {
    time: eventTime(t),
    localTime: clean(t.timeStr) || null,
    timeZone: clean(t.timeZone) || null,
    description,
    detail,
    location: loc1 ?? loc2,
    status: info?.[0] ?? null,
    step: info?.[1] ?? null,
    code: t.actionCode ?? null,
  };
}

function byNewest(a: TrackEvent, b: TrackEvent): number {
  if (a.time && b.time) return b.time.localeCompare(a.time);
  if (a.time) return -1;
  if (b.time) return 1;
  return 0;
}

const EMBEDDED_NUMBER = /(?<![A-Z0-9])(?=[A-Z0-9]*\d)[A-Z0-9]{8,30}(?![A-Z0-9])/;

function lastMileInfo(m: CainiaoModule): { carrier: string | null; trackingNumber: string } | null {
  const own = (m.mailNo ?? "").toUpperCase();
  let number = clean(m.copyRealMailNo).toUpperCase() || null;
  let prefixCarrier: string | null = null;
  const display = clean(m.realMailNo);
  if (display) {
    const match = EMBEDDED_NUMBER.exec(display.toUpperCase());
    if (match) {
      number ??= match[0];
      const prefix = display.slice(0, match.index).replace(/[:\s]+$/, "").trim();
      if (prefix && !/tracking number/i.test(prefix)) prefixCarrier = prefix;
    }
  }
  if (!number || number === own) return null;
  return { carrier: clean(m.destCpInfo?.cpName) || prefixCarrier, trackingNumber: number };
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.max(0, Math.floor((Date.parse(toIso) - Date.parse(fromIso)) / 86_400_000));
}

export function normalizeCainiao(
  m: CainiaoModule,
  { checkedAt = new Date().toISOString(), source = "cainiao" as Parcel["source"] } = {},
): Parcel {
  const trackingNumber = (m.mailNo ?? "").toUpperCase();
  const events = (m.detailList ?? []).filter(Boolean).map(cainiaoEvent).sort(byNewest);

  // Dedupe identical scans (Cainiao sometimes repeats an event).
  const seen = new Set<string>();
  const unique = events.filter((e) => {
    const key = `${e.time}|${e.description}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const latest = m.latestTrace ? cainiaoEvent(m.latestTrace) : (unique[0] ?? null);
  if (unique.length === 0 && latest) unique.push(latest);
  const found = unique.length > 0;

  let status: ParcelStatus;
  if (!found) status = "not_found";
  else
    status =
      latest?.status ??
      mapCainiaoStatusToken(m.status)?.[0] ??
      mapByKeywords(m.statusDesc)?.[0] ??
      "unknown";

  let step: ProgressStep = unique.reduce<ProgressStep>((max, e) => (e.step !== null && e.step > max ? e.step : max), 0);
  if (status === "delivered") step = 5;
  else if (found && step < STATUS_META[status].step && status !== "problem" && status !== "returning") {
    step = STATUS_META[status].step;
  }

  const deliveredAt = status === "delivered" ? (latest?.time ?? null) : null;

  const daysText = /(\d+)/.exec(m.daysNumber ?? "");
  const oldest = [...unique].reverse().find((e) => e.time)?.time ?? null;
  const daysInTransit = daysText
    ? Number(daysText[1])
    : oldest
      ? daysBetween(oldest, deliveredAt ?? checkedAt)
      : null;

  let eta: Parcel["eta"] = null;
  const etaInfo = m.globalEtaInfo;
  if (status !== "delivered" && etaInfo && (etaInfo.deliveryMinTime || etaInfo.deliveryMaxTime)) {
    const from = etaInfo.deliveryMinTime ? new Date(etaInfo.deliveryMinTime).toISOString() : null;
    const to = etaInfo.deliveryMaxTime ? new Date(etaInfo.deliveryMaxTime).toISOString() : null;
    eta = { from: from ?? to, to: to && to !== from ? to : null };
  }

  const lm = lastMileInfo(m);

  return {
    trackingNumber,
    found,
    status,
    statusText: clean(m.statusDesc) || latest?.description || STATUS_META[status].label,
    step,
    source,
    originCountry: clean(m.originCountry) || null,
    destinationCountry: clean(m.destCountry) || null,
    daysInTransit: found ? daysInTransit : null,
    eta,
    deliveredAt,
    lastMile: lm ? { ...lm, url: lastMileUrl(lm.carrier, lm.trackingNumber) } : null,
    events: unique,
    latestEvent: latest,
    officialUrl: cainiaoUrl(trackingNumber),
    universalUrl: universalUrl(trackingNumber),
    checkedAt,
    note: found
      ? null
      : "Cainiao has no scans for this number yet. New AliExpress numbers usually show up 1–5 days after the seller ships.",
  };
}
