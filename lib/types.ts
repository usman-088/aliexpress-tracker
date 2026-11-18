/** Carrier-agnostic parcel status used everywhere in the app. */
export type ParcelStatus =
  | "not_found" // the carrier has no scans for this number yet
  | "info_received" // seller created the label / order packed, not handed over yet
  | "in_transit" // moving through the network
  | "customs" // at import/export customs
  | "out_for_delivery" // on the delivery vehicle today
  | "pickup" // waiting at a pickup point / locker / post office
  | "delivered"
  | "problem" // exception, failed delivery, customs issue
  | "returning" // going back to the sender
  | "expired" // no updates for a long time
  | "unknown";

/** Progress step a parcel has reached (0 = ordered … 5 = delivered). */
export type ProgressStep = 0 | 1 | 2 | 3 | 4 | 5;

export interface TrackEvent {
  /** ISO-8601 UTC timestamp, or null when the carrier sent none. */
  time: string | null;
  /** Wall-clock time exactly as the carrier printed it, e.g. "2026-02-06 15:25:17". */
  localTime: string | null;
  /** Carrier's time zone label, e.g. "GMT+08:00". */
  timeZone: string | null;
  description: string;
  /** Second wording of the same event, when the carrier gives one that differs. */
  detail: string | null;
  location: string | null;
  status: ParcelStatus | null;
  step: ProgressStep | null;
  /** Raw carrier event code (Cainiao actionCode / 17TRACK sub_status). */
  code: string | null;
}

export interface LastMile {
  carrier: string | null;
  trackingNumber: string | null;
  url: string | null;
}

export type ParcelSource = "cainiao" | "17track" | "demo";

export interface Parcel {
  trackingNumber: string;
  /** True when the carrier returned at least one scan. */
  found: boolean;
  status: ParcelStatus;
  /** Carrier's own wording for the current status. */
  statusText: string;
  step: ProgressStep;
  source: ParcelSource;
  originCountry: string | null;
  destinationCountry: string | null;
  daysInTransit: number | null;
  eta: { from: string | null; to: string | null } | null;
  deliveredAt: string | null;
  lastMile: LastMile | null;
  /** Newest first. */
  events: TrackEvent[];
  latestEvent: TrackEvent | null;
  /** Official tracking page for this number. */
  officialUrl: string;
  /** Universal tracking page (17TRACK) for this number. */
  universalUrl: string;
  checkedAt: string;
  /** Extra note to show, e.g. "Registered with 17TRACK, first results in a few minutes". */
  note: string | null;
}

export interface TrackResultItem {
  trackingNumber: string;
  parcel: Parcel | null;
  error: string | null;
  /** Non-blocking hint about the number itself (e.g. failed check digit). */
  warning: string | null;
  cached: boolean;
}

export interface TrackResponse {
  results: TrackResultItem[];
  checkedAt: string;
}
