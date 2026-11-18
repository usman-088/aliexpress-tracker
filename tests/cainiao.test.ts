import { describe, expect, it } from "vitest";
import { fetchCainiao, normalizeCainiao, ProviderError } from "@/lib/providers/cainiao";
import { activeModule, deliveredModule, envelope, handoffModule, stubFetch, unknownModule } from "./fixtures";

const checkedAt = "2026-11-18T12:00:00.000Z";

describe("normalizeCainiao", () => {
  it("maps a delivered parcel", () => {
    const p = normalizeCainiao(deliveredModule, { checkedAt });
    expect(p.status).toBe("delivered");
    expect(p.step).toBe(5);
    expect(p.found).toBe(true);
    expect(p.deliveredAt).toBe(new Date(1_770_362_717_000).toISOString());
    expect(p.daysInTransit).toBe(60);
    expect(p.eta).toBeNull();
    expect(p.originCountry).toBe("Mainland China");
    expect(p.destinationCountry).toBe("Belgium");
    expect(p.events).toHaveLength(6);
    // newest first
    expect(p.events[0].code).toBe("GTMS_SIGNED");
    expect(p.events.at(-1)!.code).toBe("PU_PICKUP_SUCCESS");
    // carrier's second wording kept as detail
    expect(p.events[0].description).toBe("Parcel delivered");
    expect(p.events[0].detail).toBe("Package delivered");
    expect(p.officialUrl).toContain("mailNoList=RC000000001EE");
  });

  it("maps an active parcel, ETA point estimate and embedded last-mile number", () => {
    const p = normalizeCainiao(activeModule, { checkedAt });
    expect(p.status).toBe("in_transit");
    expect(p.step).toBe(3);
    expect(p.statusText).toBe("In customs");
    expect(p.eta).toEqual({ from: new Date(1_787_828_878_899).toISOString(), to: null });
    expect(p.lastMile?.trackingNumber).toBe("RC000000003EE");
    expect(p.lastMile?.carrier).toBeNull();
    expect(p.lastMile?.url).toContain("17track");
    // location pulled out of "[Xiaoshan District] …"
    const sc = p.events.find((e) => e.code === "SC_OUTBOUND_SUCCESS")!;
    expect(sc.location).toBe("Xiaoshan District");
    expect(sc.detail).toBe("Departed from sorting center");
  });

  it("reports an unknown number as not found, not as an error", () => {
    const p = normalizeCainiao(unknownModule, { checkedAt });
    expect(p.found).toBe(false);
    expect(p.status).toBe("not_found");
    expect(p.step).toBe(0);
    expect(p.daysInTransit).toBeNull();
    expect(p.note).toMatch(/no scans/i);
  });

  it("uses the hand-off carrier and never goes backwards on unknown codes", () => {
    const p = normalizeCainiao(handoffModule, { checkedAt });
    expect(p.lastMile).toMatchObject({ carrier: "PostNL", trackingNumber: "3SDFC0123456789" });
    expect(p.status).toBe("in_transit");
    expect(p.step).toBe(2);
    expect(p.events[1].status).toBeNull(); // unmapped code
    expect(p.daysInTransit).toBeGreaterThan(200); // computed from first scan to checkedAt
  });

  it("parses wall-clock time with its zone when epoch is missing", () => {
    const p = normalizeCainiao(
      { mailNo: "LP1", detailList: [{ timeStr: "2026-08-23 14:18:40", timeZone: "GMT+2", desc: "Out for delivery" }] },
      { checkedAt },
    );
    expect(p.events[0].time).toBe("2026-08-23T12:18:40.000Z");
    expect(p.status).toBe("out_for_delivery"); // via keywords
  });

  it("treats GTMS_STA_SIGNED as ready for pickup, not delivered", () => {
    const p = normalizeCainiao(
      { mailNo: "LP2", detailList: [{ time: 1_777_150_000_000, desc: "Arrived at pickup point", actionCode: "GTMS_STA_SIGNED" }] },
      { checkedAt },
    );
    expect(p.status).toBe("pickup");
    expect(p.deliveredAt).toBeNull();
  });
});

describe("fetchCainiao", () => {
  it("batches numbers 10 per request and keys modules by number", async () => {
    const numbers = Array.from({ length: 12 }, (_, i) => `LP0000000000${String(i).padStart(4, "0")}`);
    const { impl, calls } = stubFetch((url) => {
      const ids = decodeURIComponent(new URL(url).searchParams.get("mailNos")!).split(",");
      return { body: envelope(...ids.map((mailNo) => ({ mailNo, detailList: [] }))) };
    });
    const map = await fetchCainiao(numbers, { fetchImpl: impl });
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toContain("lang=en-US");
    expect(map.size).toBe(12);
  });

  it("throws a ProviderError on a captcha page", async () => {
    const { impl } = stubFetch(() => ({ body: null, raw: "<html>slide to verify</html>" }));
    await expect(fetchCainiao(["LP00000000000001"], { fetchImpl: impl })).rejects.toBeInstanceOf(ProviderError);
  });

  it("throws on success=false and on HTTP errors", async () => {
    const a = stubFetch(() => ({ body: { success: false, errorMsg: "busy" } }));
    await expect(fetchCainiao(["LP00000000000001"], { fetchImpl: a.impl })).rejects.toThrow(/busy/);
    const b = stubFetch(() => ({ status: 503, body: {} }));
    await expect(fetchCainiao(["LP00000000000001"], { fetchImpl: b.impl })).rejects.toThrow(/503/);
  });
});
