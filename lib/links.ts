/** Tracking-page links for the official Cainiao page, 17TRACK and common last-mile carriers. */

export function cainiaoUrl(n: string): string {
  return `https://global.cainiao.com/detail.htm?mailNoList=${encodeURIComponent(n)}`;
}

export function universalUrl(n: string): string {
  return `https://t.17track.net/en#nums=${encodeURIComponent(n)}`;
}

const CARRIER_LINKS: Array<[RegExp, (n: string) => string]> = [
  [/\bdhl\b|deutsche ?post/i, (n) => `https://www.dhl.com/global-en/home/tracking/tracking-parcel.html?submit=1&tracking-id=${n}`],
  [/\bdpd\b/i, (n) => `https://tracking.dpd.de/status/en_US/parcel/${n}`],
  [/\bups\b/i, (n) => `https://www.ups.com/track?tracknum=${n}`],
  [/fedex/i, (n) => `https://www.fedex.com/fedextrack/?trknbr=${n}`],
  [/\busps\b/i, (n) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`],
  [/royal ?mail/i, (n) => `https://www.royalmail.com/track-your-item#/tracking-results/${n}`],
];

/** Best tracking link for a last-mile carrier; falls back to 17TRACK, which auto-detects carriers. */
export function lastMileUrl(carrier: string | null, n: string): string {
  if (carrier) {
    for (const [re, build] of CARRIER_LINKS) {
      if (re.test(carrier)) return build(encodeURIComponent(n));
    }
  }
  return universalUrl(n);
}
