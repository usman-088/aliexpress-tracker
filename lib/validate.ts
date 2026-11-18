/**
 * Tracking-number parsing, validation and format hints.
 * Pure functions — shared by the API route and the browser.
 */

export const MAX_IDS_PER_REQUEST = 20;

/** Uppercase and strip spaces, dashes, dots and invisible characters people paste in. */
export function normalizeTrackingNumber(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/[\s​-‍﻿\-_.·]/g, "")
    .toUpperCase();
}

/** Split free text (commas, semicolons, spaces, new lines) into unique numbers, input order kept. */
export function parseTrackingInput(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of text.split(/[\s,;|]+/)) {
    const n = normalizeTrackingNumber(part);
    if (n && !seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  }
  return out;
}

export function isDemoNumber(n: string): boolean {
  return /^DEMO[1-4]$/.test(n);
}

/** Returns an error message, or null when the number is acceptable. */
export function validateTrackingNumber(n: string): string | null {
  if (!n) return "Tracking number is empty.";
  if (isDemoNumber(n)) return null;
  if (!/^[A-Z0-9]+$/.test(n)) return "Only letters and digits are allowed.";
  if (n.length < 8) return "Too short — tracking numbers are at least 8 characters.";
  if (n.length > 40) return "Too long — tracking numbers are at most 40 characters.";
  return null;
}

/**
 * UPU S10 check digit (e.g. RR123456789CN): weights 8 6 4 2 3 5 9 7 over the first 8 digits.
 * Returns null when the number is not S10-shaped.
 */
export function s10CheckDigitValid(n: string): boolean | null {
  const m = /^[A-Z]{2}(\d{8})(\d)[A-Z]{2}$/.exec(n);
  if (!m) return null;
  const weights = [8, 6, 4, 2, 3, 5, 9, 7];
  const sum = m[1].split("").reduce((acc, d, i) => acc + Number(d) * weights[i], 0);
  let check = 11 - (sum % 11);
  if (check === 10) check = 0;
  if (check === 11) check = 5;
  return check === Number(m[2]);
}

const S10_COUNTRY: Record<string, string> = {
  CN: "China Post",
  HK: "Hongkong Post",
  SG: "Singapore Post",
  MY: "Pos Malaysia",
  TH: "Thailand Post",
  NL: "PostNL",
  BE: "bpost",
  EE: "Omniva (Estonia)",
  LT: "Lithuania Post",
  LV: "Latvijas Pasts",
  SE: "PostNord Sweden",
  CH: "Swiss Post",
  GB: "Royal Mail",
  DE: "Deutsche Post",
  FR: "La Poste",
  ES: "Correos",
  IT: "Poste Italiane",
  PL: "Poczta Polska",
  US: "USPS",
  PK: "Pakistan Post",
};

/** Human hint about which network a number probably belongs to. */
export function describeTrackingNumber(n: string): string | null {
  if (isDemoNumber(n)) return "Demo parcel (sample data)";
  if (/^LP\d{12,16}$/.test(n)) return "Cainiao — AliExpress Standard / Saver Shipping";
  if (/^AE\d{10,}/.test(n) || /^AEL/.test(n)) return "AliExpress Direct / Cainiao";
  if (/^CN[A-Z0-9]{10,}$/.test(n) && !/^CN\d{9}[A-Z]{2}$/.test(n)) return "Cainiao";
  if (/^YT\d{16}$/.test(n)) return "YunExpress";
  if (/^4PX/.test(n)) return "4PX";
  if (/^UUSC/.test(n)) return "Cainiao Super Economy";
  const s10 = /^[A-Z]{2}\d{9}([A-Z]{2})$/.exec(n);
  if (s10) {
    const post = S10_COUNTRY[s10[1]];
    return post ? `Postal (UPU) — ${post}` : `Postal (UPU) — origin ${s10[1]}`;
  }
  return null;
}

/** Non-blocking warning, e.g. a typo caught by the S10 check digit. */
export function trackingNumberWarning(n: string): string | null {
  const ok = s10CheckDigitValid(n);
  if (ok === false) {
    return "The check digit doesn't match — double-check this number for a typo.";
  }
  if (/^8\d{15}$/.test(n)) {
    return "This looks like an AliExpress order number. The tracking number is under Orders → Track order.";
  }
  return null;
}
