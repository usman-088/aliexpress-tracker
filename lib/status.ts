import type { ParcelStatus, ProgressStep } from "./types";

export const STEPS = [
  "Ordered",
  "Shipped",
  "International transit",
  "In your country",
  "Out for delivery",
  "Delivered",
] as const;

export interface StatusMeta {
  label: string;
  tone: "neutral" | "info" | "progress" | "warning" | "success" | "danger";
  /** Step this status implies at minimum. */
  step: ProgressStep;
  active: boolean;
}

export const STATUS_META: Record<ParcelStatus, StatusMeta> = {
  not_found: { label: "No info yet", tone: "neutral", step: 0, active: true },
  info_received: { label: "Label created", tone: "info", step: 0, active: true },
  in_transit: { label: "In transit", tone: "progress", step: 2, active: true },
  customs: { label: "At customs", tone: "warning", step: 3, active: true },
  out_for_delivery: { label: "Out for delivery", tone: "progress", step: 4, active: true },
  pickup: { label: "Ready for pickup", tone: "success", step: 4, active: true },
  delivered: { label: "Delivered", tone: "success", step: 5, active: false },
  problem: { label: "Needs attention", tone: "danger", step: 2, active: true },
  returning: { label: "Returning to sender", tone: "danger", step: 2, active: true },
  expired: { label: "No recent updates", tone: "warning", step: 2, active: true },
  unknown: { label: "In progress", tone: "neutral", step: 1, active: true },
};

type CodeInfo = [ParcelStatus, ProgressStep];

/**
 * Cainiao timeline `actionCode` → [status, step].
 * Vocabulary cross-checked against real payloads of global.cainiao.com/global/detail.json.
 */
const CAINIAO_ACTIONS: Record<string, CodeInfo> = {
  // Seller side: order accepted, packed, waiting to ship.
  GWMS_ACCEPT: ["info_received", 0],
  GWMS_PACKAGE: ["info_received", 0],
  PRE_READY_TO_SHIP: ["info_received", 0],
  CONSIGN: ["info_received", 0],
  // Warehouse / origin sorting — the parcel has left the seller.
  PU_PICKUP_SUCCESS: ["in_transit", 1],
  CW_INBOUND: ["in_transit", 1],
  CW_OUTBOUND: ["in_transit", 1],
  CW_COMMON_PROCESSING1: ["in_transit", 1],
  GWMS_OUTBOUND: ["in_transit", 1],
  SC_INBOUND_SUCCESS: ["in_transit", 1],
  SC_OUTBOUND_SUCCESS: ["in_transit", 1],
  SC_TRANS_INBOUND_SUCCESS: ["in_transit", 1],
  SC_TRANS_OUTBOUND_SUCCESS: ["in_transit", 1],
  // Export customs (origin country).
  CC_EX_START: ["customs", 1],
  CC_EX_SUCCESS: ["in_transit", 1],
  CC_EX_FAILURE: ["problem", 1],
  // Line haul — flight / truck / train between countries.
  LH_HO_IN_SUCCESS: ["in_transit", 2],
  LH_HO_AIRLINE: ["in_transit", 2],
  LH_DEPART: ["in_transit", 2],
  LH_ARRIVE: ["in_transit", 2],
  LH_POST_COLLECTION: ["in_transit", 2],
  COMMON_INTRANSIT: ["in_transit", 2],
  TD_TRANS_DEPART: ["in_transit", 2],
  TD_TRANS_ARRIVE: ["in_transit", 2],
  TD_TRANS_ARRIVE_C: ["in_transit", 2],
  // Import customs (destination country).
  CC_HO_IN_SUCCESS: ["customs", 3],
  CC_IM_START: ["customs", 3],
  CC_IM_SUCCESS: ["in_transit", 3],
  CC_HO_OUT_SUCCESS: ["in_transit", 3],
  CC_IM_FAILURE: ["problem", 3],
  CC_IM_EXCEPTION: ["problem", 3],
  // Local carrier, last leg.
  GTMS_ACCEPT: ["in_transit", 3],
  GTMS_SC_ARRIVE: ["in_transit", 3],
  GTMS_SC_DEPART: ["in_transit", 3],
  GTMS_OE_DEPART: ["in_transit", 3],
  LAST_MILE_ASN_NOTIFY: ["in_transit", 3],
  GTMS_DO_DEPART: ["out_for_delivery", 4],
  // Pickup point. GTMS_STA_SIGNED = the *station* signed, not the buyer.
  GSTA_INFORM_BUYER: ["pickup", 4],
  GTMS_WAIT_SELF_PICK: ["pickup", 4],
  GTMS_STA_SIGNED: ["pickup", 4],
  // Terminal.
  GTMS_SIGNED: ["delivered", 5],
  GTMS_STA_SIGN_FAILURE: ["problem", 4],
  GTMS_DELIVER_FAILURE: ["problem", 4],
  EXCEPTION: ["problem", 2],
  RETURN: ["returning", 2],
};

/** Cainiao `group.nodeCode` → [status, step], used when an actionCode is unknown. */
const CAINIAO_GROUPS: Array<[RegExp, CodeInfo]> = [
  [/DELIVERED/, ["delivered", 5]],
  [/DELIVERING/, ["out_for_delivery", 4]],
  [/PICK_?UP|SELF_PICK|STATION/, ["pickup", 4]],
  [/IM_CLEARING_CUSTOMS/, ["customs", 3]],
  [/EX_CLEARING_CUSTOMS/, ["customs", 3]],
  [/DES_PROCESSING/, ["in_transit", 3]],
  [/LH_/, ["in_transit", 2]],
  [/SC_PROCESSING|PICKED/, ["in_transit", 1]],
];

/** Parcel-level Cainiao `status` token → status (vocabulary is loose, so partial matches). */
const CAINIAO_STATUS_TOKENS: Array<[RegExp, CodeInfo]> = [
  [/^(DELIVERED|SIGN|SIGNED)$/, ["delivered", 5]],
  [/CUSTOMS/, ["customs", 3]],
  [/PICKUP|SELF_PICK/, ["pickup", 4]],
  [/DELIVERING/, ["out_for_delivery", 4]],
  [/RETURN/, ["returning", 2]],
  [/EXCEPTION|FAIL/, ["problem", 2]],
  [/TRANSPORT|TRANSIT|DEPART|ARRIVE|SHIPPING/, ["in_transit", 2]],
  [/WAIT|ACCEPT|CONSIGN|PACKAGE/, ["info_received", 0]],
];

/** Last-resort mapping from a human description. */
const KEYWORDS: Array<[RegExp, CodeInfo]> = [
  [/\b(not delivered|delivery (attempt )?failed|unsuccessful|undeliverable)\b/i, ["problem", 4]],
  [/\breturn(ed|ing)? to (sender|shipper)\b/i, ["returning", 2]],
  [/\bdelivered\b|zugestellt/i, ["delivered", 5]],
  [/out for delivery|in zustellung|wird zugestellt/i, ["out_for_delivery", 4]],
  [/(ready|available) for (pick ?up|collection)|pick ?up point|parcel ?locker|packstation|abholbereit/i, ["pickup", 4]],
  [/customs|zoll/i, ["customs", 3]],
  [/exception|held|damaged|lost/i, ["problem", 2]],
  [/arrived in (the )?destination|destination country|import/i, ["in_transit", 3]],
  [/flight|depart(ed)? from (the )?origin|line ?haul|airline|export/i, ["in_transit", 2]],
  [/sorting center|picked up|received by (the )?logistics|accepted by carrier|warehouse/i, ["in_transit", 1]],
  [/label|order (information )?received|electronic information|waiting for (the )?carrier/i, ["info_received", 0]],
];

function matchList(list: Array<[RegExp, CodeInfo]>, value: string | null | undefined): CodeInfo | null {
  if (!value) return null;
  for (const [re, info] of list) if (re.test(value)) return info;
  return null;
}

export function mapCainiaoAction(code: string | null | undefined): CodeInfo | null {
  if (!code) return null;
  return CAINIAO_ACTIONS[code.trim().toUpperCase()] ?? null;
}

export function mapCainiaoGroup(nodeCode: string | null | undefined): CodeInfo | null {
  return matchList(CAINIAO_GROUPS, nodeCode?.toUpperCase());
}

export function mapCainiaoStatusToken(token: string | null | undefined): CodeInfo | null {
  return matchList(CAINIAO_STATUS_TOKENS, token?.trim().toUpperCase());
}

export function mapByKeywords(text: string | null | undefined): CodeInfo | null {
  return matchList(KEYWORDS, text);
}

/** 17TRACK v2.x main status (+ sub_status) → status. */
export function map17Status(status: string | null | undefined, subStatus?: string | null): CodeInfo | null {
  const sub = subStatus ?? "";
  if (/Customs/i.test(sub) && !/Released/i.test(sub)) return ["customs", 3];
  if (/Return/i.test(sub)) return ["returning", 2];
  switch (status) {
    case "NotFound":
      return ["not_found", 0];
    case "InfoReceived":
      return ["info_received", 0];
    case "InTransit":
      if (/PickedUp/i.test(sub)) return ["in_transit", 1];
      if (/CustomsReleased|Arrival/i.test(sub)) return ["in_transit", 3];
      return ["in_transit", 2];
    case "Expired":
      return ["expired", 2];
    case "AvailableForPickup":
      return ["pickup", 4];
    case "OutForDelivery":
      return ["out_for_delivery", 4];
    case "DeliveryFailure":
      return ["problem", 4];
    case "Delivered":
      return ["delivered", 5];
    case "Exception":
      return ["problem", 2];
    default:
      return null;
  }
}

/** 17TRACK per-event `stage` → status. */
export function map17Stage(stage: string | null | undefined): CodeInfo | null {
  switch (stage) {
    case "InfoReceived":
      return ["info_received", 0];
    case "PickedUp":
      return ["in_transit", 1];
    case "Departure":
      return ["in_transit", 2];
    case "Arrival":
      return ["in_transit", 3];
    case "AvailableForPickup":
      return ["pickup", 4];
    case "OutForDelivery":
      return ["out_for_delivery", 4];
    case "Delivered":
      return ["delivered", 5];
    case "Returning":
    case "Returned":
      return ["returning", 2];
    case "DeliveryFailure":
    case "Exception":
      return ["problem", 2];
    default:
      return null;
  }
}

export function statusLabel(s: ParcelStatus): string {
  return STATUS_META[s].label;
}

export function isActive(s: ParcelStatus): boolean {
  return STATUS_META[s].active;
}

export function needsAttention(s: ParcelStatus): boolean {
  return s === "problem" || s === "returning" || s === "expired" || s === "pickup";
}
