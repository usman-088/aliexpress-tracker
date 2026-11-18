import { beforeEach, describe, expect, it } from "vitest";
import { clearTrackCache, trackNumbers } from "@/lib/track";
import { normalize17Track } from "@/lib/providers/seventeen";
import { deliveredModule, envelope, stubFetch } from "./fixtures";

const s17Accepted = {
  number: "UH123456789CN",
  carrier: 3011,
  track_info: {
    shipping_info: { shipper_address: { country: "CN" }, recipient_address: { country: "DE" } },
    latest_status: { status: "InTransit", sub_status: "InTransit_CustomsProcessing", sub_status_descr: null },
    latest_event: {
      time_iso: "2026-11-15T09:10:00+01:00",
      time_utc: "2026-11-15T08:10:00Z",
      description: "Customs clearance in progress",
      location: "Frankfurt",
      stage: null,
      sub_status: "InTransit_CustomsProcessing",
    },
    time_metrics: { days_of_transit: 9, estimated_delivery_date: { source: "17TRACK", from: "2026-11-20T00:00:00Z", to: "2026-11-24T00:00:00Z" } },
    misc_info: { local_number: "00340434161094042557", local_provider: "DHL Paket" },
    tracking: {
      providers: [
        {
          provider: { key: 190271, name: "Cainiao" },
          events: [
            { time_utc: "2026-11-15T08:10:00Z", description: "Customs clearance in progress", location: "Frankfurt", sub_status: "InTransit_CustomsProcessing" },
            { time_utc: "2026-11-12T02:00:00Z", description: "Departed from origin country", stage: "Departure", sub_status: "InTransit_Departure" },
            { time_utc: "2026-11-06T02:00:00Z", description: "Picked up", stage: "PickedUp", sub_status: "InTransit_PickedUp" },
          ],
        },
      ],
    },
  },
};

describe("normalize17Track", () => {
  it("maps status, ETA, last-mile and events", () => {
    const p = normalize17Track("UH123456789CN", s17Accepted, { checkedAt: "2026-11-18T00:00:00Z" });
    expect(p.status).toBe("customs");
    expect(p.step).toBe(3);
    expect(p.daysInTransit).toBe(9);
    expect(p.eta).toEqual({ from: "2026-11-20T00:00:00Z", to: "2026-11-24T00:00:00Z" });
    expect(p.lastMile).toMatchObject({ carrier: "DHL Paket", trackingNumber: "00340434161094042557" });
    expect(p.lastMile?.url).toContain("dhl.com");
    expect(p.events.map((e) => e.step)).toEqual([3, 2, 1]);
    expect(p.originCountry).toBe("CN");
  });
});

describe("trackNumbers", () => {
  beforeEach(() => clearTrackCache());

  it("returns Cainiao data, caches it, and serves demo numbers offline", async () => {
    const { impl, calls } = stubFetch(() => ({ body: envelope(deliveredModule) }));
    const first = await trackNumbers(["RC000000001EE", "DEMO1"], { fetchImpl: impl, seventeenKey: null });
    expect(first[0].parcel?.status).toBe("delivered");
    expect(first[1].parcel?.source).toBe("demo");
    expect(first[1].parcel?.status).toBe("customs");
    expect(calls).toHaveLength(1);

    const second = await trackNumbers(["RC000000001EE"], { fetchImpl: impl, seventeenKey: null });
    expect(second[0].cached).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it("falls back to 17TRACK when Cainiao has nothing, registering first", async () => {
    let reads = 0;
    const { impl, calls } = stubFetch((url) => {
      if (url.includes("cainiao")) return { body: envelope({ mailNo: "UH123456789CN", detailList: [] }) };
      if (url.endsWith("/register")) return { body: { code: 0, data: { accepted: [{ number: "UH123456789CN" }], rejected: [] } } };
      reads++;
      if (reads === 1) {
        return { body: { code: 0, data: { accepted: [], rejected: [{ number: "UH123456789CN", error: { code: -18019902, message: "not registered" } }] } } };
      }
      return { body: { code: 0, data: { accepted: [s17Accepted], rejected: [] } } };
    });
    const [r] = await trackNumbers(["UH123456789CN"], { fetchImpl: impl, seventeenKey: "k", seventeenWaitMs: 0 });
    expect(r.error).toBeNull();
    expect(r.parcel?.source).toBe("17track");
    expect(r.parcel?.status).toBe("customs");
    expect(calls.map((c) => c.url.split("/").pop()!.split("?")[0])).toEqual([
      "detail.json",
      "gettrackinfo",
      "register",
      "gettrackinfo",
    ]);
    expect((calls[1].init?.headers as Record<string, string>)["17token"]).toBe("k");
  });

  it("returns a clear error when Cainiao is down and no fallback is configured", async () => {
    const { impl } = stubFetch(() => ({ status: 502, body: {} }));
    const [r] = await trackNumbers(["LP00123456789012"], { fetchImpl: impl, seventeenKey: null });
    expect(r.parcel).toBeNull();
    expect(r.error).toMatch(/HTTP 502/);
  });

  it("rejects invalid numbers without calling anything", async () => {
    const { impl, calls } = stubFetch(() => ({ body: envelope() }));
    const [r] = await trackNumbers(["AB"], { fetchImpl: impl, seventeenKey: null });
    expect(r.error).toMatch(/short/);
    expect(calls).toHaveLength(0);
  });
});
