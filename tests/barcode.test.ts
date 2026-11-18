import { describe, expect, it } from "vitest";
import { code128Modules, code128Values } from "@/lib/barcode";

// Cross-check against JsBarcode's encoder (dev dependency only).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const CODE128 = require("jsbarcode/bin/barcodes/CODE128/CODE128.js").default;

/** Encode with JsBarcode forcing our exact symbol sequence → compare module strings. */
function decodeModules(modules: string): number[] {
  // Split modules into 11-wide symbols (stop is 13 wide) and look values up.
  const bars = require("jsbarcode/bin/barcodes/CODE128/constants.js").BARS.map(String) as string[];
  const out: number[] = [];
  let i = 0;
  while (i < modules.length) {
    const isStop = modules.length - i === 13;
    const chunk = modules.slice(i, i + (isStop ? 13 : 11));
    out.push(bars.indexOf(chunk));
    i += chunk.length;
  }
  return out;
}

describe("Code 128", () => {
  for (const text of ["LP00123456789012", "RR473124829GB", "DEMO1", "YT2412345678901234", "00340434161094042557", "A1"]) {
    it(`round-trips ${text}`, () => {
      const values = code128Values(text);
      const modules = code128Modules(text);
      expect(decodeModules(modules)).toEqual(values);

      // Rebuild text from values to prove the data is right.
      let mode = values[0] === 105 ? "C" : "B";
      let decoded = "";
      for (const v of values.slice(1, -2)) {
        if (v === 99) mode = "C";
        else if (v === 100) mode = "B";
        else decoded += mode === "C" ? String(v).padStart(2, "0") : String.fromCharCode(v + 32);
      }
      expect(decoded).toBe(text);

      // Checksum per spec.
      const data = values.slice(0, -2);
      const sum = data.reduce((s, v, i) => s + v * (i === 0 ? 1 : i), 0) % 103;
      expect(values.at(-2)).toBe(sum);
    });
  }

  it("matches JsBarcode bar-for-bar on a pure B string", () => {
    const ours = code128Modules("DEMO1");
    const theirs = new CODE128("ÑDEMO1", {}).encode().data; // Ñ = force start B in JsBarcode
    expect(ours).toBe(theirs);
  });
});
