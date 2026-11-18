/** Display helpers (browser side). */
import type { Parcel } from "./types";

let regionNames: Intl.DisplayNames | null = null;

export function countryName(value: string | null): string | null {
  if (!value) return null;
  if (/^[A-Z]{2}$/.test(value)) {
    try {
      regionNames ??= new Intl.DisplayNames(["en"], { type: "region" });
      return regionNames.of(value) ?? value;
    } catch {
      return value;
    }
  }
  return value;
}

const dateTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const dateOnly = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });
const dayHeading = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const timeOnly = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

export const fmtDateTime = (iso: string | null) => (iso ? dateTime.format(new Date(iso)) : "—");
export const fmtDate = (iso: string | null) => (iso ? dateOnly.format(new Date(iso)) : "—");
export const fmtDay = (iso: string) => dayHeading.format(new Date(iso));
export const fmtTime = (iso: string) => timeOnly.format(new Date(iso));

export function timeAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return "never";
  const s = Math.round((now - Date.parse(iso)) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

export function etaText(p: Parcel): string | null {
  if (!p.eta?.from) return null;
  if (!p.eta.to) return fmtDate(p.eta.from);
  const a = new Date(p.eta.from);
  const b = new Date(p.eta.to);
  if (a.getMonth() === b.getMonth()) return `${a.getDate()}–${dayMonth.format(b)}`;
  return `${dayMonth.format(a)} – ${dayMonth.format(b)}`;
}

export function daysText(n: number | null): string {
  if (n === null) return "—";
  return `${n} day${n === 1 ? "" : "s"}`;
}
