/**
 * Sample parcels (DEMO1–DEMO4) shaped exactly like Cainiao responses, so the UI can be tried
 * without a real number. They run through the same normaliser as live data.
 */
import type { CainiaoModule, CainiaoTrace } from "./providers/cainiao";

const H = 3_600_000;
const D = 24 * H;

function trace(at: number, actionCode: string, desc: string, standerdDesc?: string, tz = "GMT+08:00"): CainiaoTrace {
  const d = new Date(at + (tz === "GMT+08:00" ? 8 : 1) * H);
  const timeStr = d.toISOString().slice(0, 19).replace("T", " ");
  return { time: at, timeStr, timeZone: tz, desc, standerdDesc: standerdDesc ?? desc, actionCode };
}

function chinaLeg(start: number): CainiaoTrace[] {
  return [
    trace(start, "GWMS_ACCEPT", "Order received by seller's warehouse", "Order information received"),
    trace(start + 20 * H, "PU_PICKUP_SUCCESS", "Accepted by carrier", "Received by logistics company"),
    trace(start + 1.2 * D, "SC_INBOUND_SUCCESS", "Inbound in sorting center", "[Xiaoshan District] Arrived at sorting center"),
    trace(start + 1.6 * D, "SC_OUTBOUND_SUCCESS", "Outbound in sorting center", "[Xiaoshan District] Departed from sorting center"),
    trace(start + 2.4 * D, "CC_EX_SUCCESS", "Export customs clearance complete", "Export customs clearance complete"),
    trace(start + 3.1 * D, "LH_DEPART", "Departed from departure country/region", "Leaving from departure country/region"),
  ];
}

export function demoModule(n: string, now = Date.now()): CainiaoModule | null {
  switch (n) {
    case "DEMO1": {
      const start = now - 9 * D;
      return {
        mailNo: n,
        status: "CLEAR_CUSTOMS",
        statusDesc: "In customs",
        originCountry: "Mainland China",
        destCountry: "Germany",
        globalEtaInfo: { etaDesc: "Estimated delivery by", deliveryMinTime: now + 3 * D, deliveryMaxTime: now + 5 * D },
        detailList: [
          ...chinaLeg(start),
          trace(start + 5.2 * D, "LH_ARRIVE", "Arrived at destination country/region", "[Leipzig] Arrived at linehaul office", "GMT+01:00"),
          trace(start + 6.5 * D, "CC_HO_IN_SUCCESS", "Handed over to customs", "Import customs clearance started", "GMT+01:00"),
        ].reverse(),
      };
    }
    case "DEMO2": {
      const start = now - 14 * D;
      const lh = chinaLeg(start);
      return {
        mailNo: n,
        status: "DELIVERED",
        statusDesc: "Delivered",
        originCountry: "Mainland China",
        destCountry: "Germany",
        copyRealMailNo: "00340434161094042557",
        realMailNo: "DHL 00340434161094042557",
        destCpInfo: { cpName: "DHL", cpCode: "DHL_DE" },
        daysNumber: "11\tday(s)",
        detailList: [
          ...lh,
          trace(start + 5 * D, "LH_ARRIVE", "Arrived at destination country/region", "[Frankfurt] Arrived at linehaul office", "GMT+01:00"),
          trace(start + 6 * D, "CC_IM_SUCCESS", "Import customs clearance complete", "Import customs clearance complete", "GMT+01:00"),
          trace(start + 7 * D, "GTMS_ACCEPT", "Handed over to DHL for last-mile delivery", "Received by local delivery company", "GMT+01:00"),
          trace(start + 8.6 * D, "GTMS_SC_ARRIVE", "Arrived at DHL parcel center", "[Aschheim] Arrived at local delivery center", "GMT+01:00"),
          trace(start + 10.3 * D, "GTMS_DO_DEPART", "Out for delivery", "Out for delivery", "GMT+01:00"),
          trace(start + 10.6 * D, "GTMS_SIGNED", "Delivered — handed to recipient", "Package delivered", "GMT+01:00"),
        ].reverse(),
      };
    }
    case "DEMO3": {
      const start = now - 12 * D;
      return {
        mailNo: n,
        status: "PICKUP",
        statusDesc: "Ready for collection",
        originCountry: "Mainland China",
        destCountry: "Germany",
        copyRealMailNo: "JJD000390012345678",
        destCpInfo: { cpName: "DHL", cpCode: "DHL_DE" },
        detailList: [
          ...chinaLeg(start),
          trace(start + 5 * D, "LH_ARRIVE", "Arrived at destination country/region", "[Leipzig] Arrived at linehaul office", "GMT+01:00"),
          trace(start + 6 * D, "CC_IM_SUCCESS", "Import customs clearance complete", "Import customs clearance complete", "GMT+01:00"),
          trace(start + 7 * D, "GTMS_ACCEPT", "Handed over to DHL for last-mile delivery", "Received by local delivery company", "GMT+01:00"),
          trace(start + 9 * D, "GTMS_DO_DEPART", "Out for delivery", "Out for delivery", "GMT+01:00"),
          trace(start + 9.4 * D, "GTMS_STA_SIGNED", "Delivered to Packstation 112 — pickup code sent by SMS/e-mail", "[München] Arrived at pickup point", "GMT+01:00"),
        ].reverse(),
      };
    }
    case "DEMO4":
      return { mailNo: n, mailNoSource: "EXTERNAL", detailList: [] };
    default:
      return null;
  }
}
