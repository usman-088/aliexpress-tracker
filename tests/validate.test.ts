import { describe, expect, it } from "vitest";
import {
  describeTrackingNumber,
  parseTrackingInput,
  s10CheckDigitValid,
  trackingNumberWarning,
  validateTrackingNumber,
} from "@/lib/validate";

describe("parseTrackingInput", () => {
  it("splits, normalises and dedupes", () => {
    expect(parseTrackingInput(" lp00123456789012, LP00123456789012\nrr-123-456-785cn ;demo1")).toEqual([
      "LP00123456789012",
      "RR123456785CN",
      "DEMO1",
    ]);
  });
});

describe("validateTrackingNumber", () => {
  it("accepts real-looking numbers", () => {
    expect(validateTrackingNumber("LP00123456789012")).toBeNull();
    expect(validateTrackingNumber("DEMO2")).toBeNull();
  });
  it("rejects junk", () => {
    expect(validateTrackingNumber("ABC")).toMatch(/short/);
    expect(validateTrackingNumber("LP0012#456789")).toMatch(/letters and digits/);
  });
});

describe("S10 check digit", () => {
  it("validates the UPU example RR473124829GB", () => {
    expect(s10CheckDigitValid("RR473124829GB")).toBe(true);
    expect(s10CheckDigitValid("RR473124828GB")).toBe(false);
    expect(s10CheckDigitValid("LP00123456789012")).toBeNull();
  });
  it("warns about a typo and about order numbers", () => {
    expect(trackingNumberWarning("RR473124828GB")).toMatch(/check digit/);
    expect(trackingNumberWarning("8182736455463721")).toMatch(/order number/);
    expect(trackingNumberWarning("RR473124829GB")).toBeNull();
  });
});

describe("describeTrackingNumber", () => {
  it("recognises common AliExpress formats", () => {
    expect(describeTrackingNumber("LP00123456789012")).toMatch(/Cainiao/);
    expect(describeTrackingNumber("RR473124829CN")).toMatch(/China Post/);
    expect(describeTrackingNumber("YT2412345678901234")).toMatch(/YunExpress/);
  });
});
