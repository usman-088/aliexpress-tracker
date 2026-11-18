/** Payloads shaped after real global.cainiao.com/global/detail.json responses (numbers redacted). */
import type { CainiaoModule } from "@/lib/providers/cainiao";

export const unknownModule: CainiaoModule = {
  mailNo: "LP00000000000000",
  mailNoSource: "EXTERNAL",
  detailList: [],
};

export const deliveredModule: CainiaoModule = {
  mailNo: "RC000000001EE",
  originCountry: "Mainland China",
  destCountry: "Belgium",
  status: "DELIVERED",
  statusDesc: "Delivered",
  mailNoSource: "AE",
  latestTrace: {
    time: 1_770_362_717_000,
    timeStr: "2026-02-06 15:25:17",
    desc: "Parcel delivered",
    standerdDesc: "Package delivered",
    timeZone: "GMT+08:00",
    actionCode: "GTMS_SIGNED",
    group: { nodeCode: "AE_GROUP_DELIVERED", nodeDesc: "Delivered" },
  },
  detailList: [
    { time: 1_770_362_717_000, timeStr: "2026-02-06 15:25:17", desc: "Parcel delivered", standerdDesc: "Package delivered", timeZone: "GMT+08:00", actionCode: "GTMS_SIGNED" },
    { time: 1_770_335_562_000, timeStr: "2026-02-06 07:52:42", desc: "Out for delivery abroad", standerdDesc: "Out for delivery", timeZone: "GMT+08:00", actionCode: "GTMS_DO_DEPART" },
    { time: 1_770_197_545_000, timeStr: "2026-02-04 17:32:25", desc: "Custom clearance completed", standerdDesc: "Import customs clearance complete", timeZone: "GMT+08:00", actionCode: "CC_IM_SUCCESS" },
    { time: 1_770_013_388_000, timeStr: "2026-02-02 14:23:08", desc: "wait for customs clearance", standerdDesc: "Shipment on the way", timeZone: "GMT+08:00", actionCode: "COMMON_INTRANSIT" },
    { time: 1_769_410_384_000, timeStr: "2026-01-26 14:53:04", desc: "Arrived at the station", standerdDesc: "Arrived at linehaul office", timeZone: "GMT+08:00", actionCode: "LH_ARRIVE" },
    { time: 1_765_204_140_000, timeStr: "2025-12-08 22:29:00", desc: "Shipment picked up", standerdDesc: "Received by logistics company", timeZone: "GMT+08:00", actionCode: "PU_PICKUP_SUCCESS" },
  ],
  daysNumber: "60\tday(s)",
};

export const activeModule: CainiaoModule = {
  mailNo: "RC000000002EE",
  realMailNo: "Latest Tracking Number:\tRC000000003EE",
  originCountry: "Mainland China",
  destCountry: "Ukraine",
  status: "CLEAR_CUSTOMS",
  statusDesc: "In customs ",
  globalEtaInfo: { etaDesc: "Estimated delivery by", deliveryMinTime: 1_787_828_878_899, deliveryMaxTime: 1_787_828_878_899 },
  latestTrace: {
    time: 1_787_465_920_000,
    timeStr: "2026-08-23 14:18:40",
    desc: "Leaving customs",
    standerdDesc: "Departed from customs",
    timeZone: "GMT+2",
    actionCode: "CC_HO_OUT_SUCCESS",
  },
  detailList: [
    { time: 1_787_465_920_000, timeStr: "2026-08-23 14:18:40", desc: "Leaving customs", standerdDesc: "Departed from customs", timeZone: "GMT+2", actionCode: "CC_HO_OUT_SUCCESS" },
    { time: 1_787_400_180_000, timeStr: "2026-08-22 20:03:00", desc: "Accepted for transportation by postal service", standerdDesc: "Accepted for transportation by postal service", timeZone: "GMT+3", actionCode: "LH_POST_COLLECTION" },
    { time: 1_783_018_517_000, timeStr: "2026-07-03 02:55:17", desc: "Outbound in sorting center", standerdDesc: "[Xiaoshan District] Departed from sorting center", timeZone: "GMT+8", actionCode: "SC_OUTBOUND_SUCCESS" },
    { time: 1_782_922_591_000, timeStr: "2026-07-02 00:16:31", desc: "Accepted by carrier", standerdDesc: "Received by logistics company", timeZone: "GMT+8", actionCode: "PU_PICKUP_SUCCESS" },
  ],
  daysNumber: "55\tday(s)",
};

export const handoffModule: CainiaoModule = {
  mailNo: "LP00999999999999",
  status: "transport",
  statusDesc: "In transit",
  originCountry: "CN",
  destCountry: "NL",
  copyRealMailNo: "3SDFC0123456789",
  realMailNo: "PostNL 3SDFC0123456789",
  destCpInfo: { cpName: "PostNL", cpCode: "POSTNL" },
  detailList: [
    { time: 1_774_000_000_000, timeStr: "2026-03-20 10:00:00", timeZone: "GMT+08:00", desc: "Departed from origin country", actionCode: "LH_DEPART" },
    { time: 1_773_000_000_000, timeStr: "2026-03-08 10:00:00", timeZone: "GMT+08:00", desc: "Some brand new code", actionCode: "SOMETHING_NEW" },
  ],
};

export function envelope(...modules: CainiaoModule[]) {
  return { success: true, module: modules };
}

/** A fetch stub that answers by URL prefix. */
export function stubFetch(handler: (url: string, init?: RequestInit) => { status?: number; body: unknown; raw?: string }) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const r = handler(url, init);
    const text = r.raw ?? JSON.stringify(r.body);
    return new Response(text, { status: r.status ?? 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return { impl, calls };
}
