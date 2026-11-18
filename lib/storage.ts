/** Saved parcels in the browser (localStorage). */
import type { ParcelStatus, TrackResultItem } from "./types";

export interface SavedParcel {
  trackingNumber: string;
  /** User's own name for it, e.g. "Phone case". */
  name: string;
  addedAt: string;
  result: TrackResultItem | null;
}

const KEY = "parcel-desk:v1";
const SETTINGS_KEY = "parcel-desk:settings:v1";

export interface Settings {
  notify: boolean;
  autoRefresh: boolean;
}

export const defaultSettings: Settings = { notify: false, autoRefresh: true };

export function loadParcels(): SavedParcel[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as SavedParcel[]) : [];
    return Array.isArray(list) ? list.filter((p) => p && typeof p.trackingNumber === "string") : [];
  } catch {
    return [];
  }
}

export function saveParcels(list: SavedParcel[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full or blocked — the list still works for this visit */
  }
}

export function loadSettings(): Settings {
  try {
    return { ...defaultSettings, ...(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") as Partial<Settings>) };
  } catch {
    return defaultSettings;
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export function statusOf(p: SavedParcel): ParcelStatus | null {
  return p.result?.parcel?.status ?? null;
}

/** CSV of the saved list, for spreadsheets. */
export function toCsv(list: SavedParcel[]): string {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [
    ["Name", "Tracking number", "Status", "Latest update", "Latest update time", "From", "To", "Days in transit", "Last-mile carrier", "Last-mile number", "Checked at"],
    ...list.map((p) => {
      const x = p.result?.parcel;
      return [
        p.name,
        p.trackingNumber,
        x?.statusText ?? p.result?.error ?? "",
        x?.latestEvent?.description ?? "",
        x?.latestEvent?.time ?? "",
        x?.originCountry ?? "",
        x?.destinationCountry ?? "",
        x?.daysInTransit ?? "",
        x?.lastMile?.carrier ?? "",
        x?.lastMile?.trackingNumber ?? "",
        x?.checkedAt ?? "",
      ];
    }),
  ];
  return rows.map((r) => r.map(esc).join(",")).join("\n");
}
