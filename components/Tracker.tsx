"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ParcelLabel } from "./ParcelLabel";
import { timeAgo } from "@/lib/format";
import { STATUS_META, isActive, needsAttention } from "@/lib/status";
import {
  type SavedParcel,
  type Settings,
  defaultSettings,
  loadParcels,
  loadSettings,
  saveParcels,
  saveSettings,
  statusOf,
  toCsv,
} from "@/lib/storage";
import type { ParcelStatus, TrackResponse, TrackResultItem } from "@/lib/types";
import { MAX_IDS_PER_REQUEST, parseTrackingInput, trackingNumberWarning, validateTrackingNumber } from "@/lib/validate";

type Filter = "all" | "moving" | "attention" | "delivered";
interface Toast {
  id: number;
  text: string;
  tone: "info" | "success" | "danger";
}

const AUTO_REFRESH_MS = 30 * 60_000;
const STALE_MS = 30 * 60_000;
const MAX_SAVED = 100;

const FILTERS: Array<[Filter, string]> = [
  ["all", "All"],
  ["moving", "On the way"],
  ["attention", "Needs action"],
  ["delivered", "Delivered"],
];

function matches(filter: Filter, s: ParcelStatus | null): boolean {
  if (filter === "all") return true;
  if (filter === "delivered") return s === "delivered";
  if (filter === "attention") return s !== null && needsAttention(s);
  return s === null || (isActive(s) && !needsAttention(s));
}

export function Tracker() {
  const [parcels, setParcels] = useState<SavedParcel[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>("all");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const parcelsRef = useRef(parcels);
  parcelsRef.current = parcels;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const detailRef = useRef<HTMLElement>(null);

  const toast = useCallback((text: string, tone: Toast["tone"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);

  /* ---------------------------------------------------------------- lookups */

  const track = useCallback(
    async (ids: string[], fresh = false) => {
      if (ids.length === 0) return;
      setLoading((s) => new Set([...s, ...ids]));
      try {
        for (let i = 0; i < ids.length; i += MAX_IDS_PER_REQUEST) {
          const chunk = ids.slice(i, i + MAX_IDS_PER_REQUEST);
          const res = await fetch("/api/track", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: chunk, fresh }),
          });
          const body = (await res.json()) as TrackResponse & { error?: string };
          if (!res.ok) throw new Error(body.error ?? `Tracking server answered ${res.status}`);

          const byId = new Map<string, TrackResultItem>(body.results.map((r) => [r.trackingNumber, r]));

          // Compare with what is on screen now, to announce status changes.
          for (const p of parcelsRef.current) {
            const r = byId.get(p.trackingNumber);
            if (!r) continue;
            const before = statusOf(p);
            const after = r.parcel?.status ?? null;
            if (!r.parcel && r.error && p.result?.parcel) {
              toast(`${p.name || p.trackingNumber}: ${r.error} Showing the last result.`, "danger");
            } else if (before && after && before !== after) {
              const text = `${p.name || p.trackingNumber}: ${STATUS_META[after].label}`;
              toast(text, "success");
              if (settingsRef.current.notify && typeof Notification !== "undefined" && Notification.permission === "granted") {
                try {
                  new Notification("Parcel update", { body: text });
                } catch {
                  /* some browsers only allow notifications from a service worker */
                }
              }
            }
          }

          setParcels((list) =>
            list.map((p) => {
              const r = byId.get(p.trackingNumber);
              if (!r) return p;
              // Keep the last good result if this lookup failed.
              const next = !r.parcel && p.result?.parcel ? { ...p.result, error: null, warning: r.warning } : r;
              return { ...p, result: next };
            }),
          );
        }
      } catch (err) {
        toast(err instanceof Error ? err.message : "Tracking failed — check your connection.", "danger");
        setParcels((list) =>
          list.map((p) =>
            ids.includes(p.trackingNumber) && !p.result
              ? { ...p, result: { trackingNumber: p.trackingNumber, parcel: null, error: "Could not reach the tracking server.", warning: null, cached: false } }
              : p,
          ),
        );
      } finally {
        setLoading((s) => {
          const next = new Set(s);
          ids.forEach((id) => next.delete(id));
          return next;
        });
      }
    },
    [toast],
  );

  /* ---------------------------------------------------------------- load / save */

  const booted = useRef(false);
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    const saved = loadParcels();
    setSettings(loadSettings());
    const shared = parseTrackingInput(new URLSearchParams(window.location.search).get("track") ?? "").filter(
      (n) => !validateTrackingNumber(n),
    );
    const now = new Date().toISOString();
    const merged = [
      ...shared.filter((n) => !saved.some((p) => p.trackingNumber === n)).map((n) => ({ trackingNumber: n, name: "", addedAt: now, result: null })),
      ...saved,
    ];
    setParcels(merged);
    setSelected(shared[0] ?? merged[0]?.trackingNumber ?? null);
    setHydrated(true);
    if (shared.length) window.history.replaceState(null, "", window.location.pathname);

    const stale = merged
      .filter((p) => {
        const checked = p.result?.parcel?.checkedAt;
        const s = statusOf(p);
        return !checked || ((s === null || isActive(s)) && Date.now() - Date.parse(checked) > STALE_MS);
      })
      .map((p) => p.trackingNumber);
    void track(stale);
  }, [track]);

  useEffect(() => {
    if (hydrated) saveParcels(parcels);
  }, [parcels, hydrated]);

  useEffect(() => {
    if (hydrated) saveSettings(settings);
  }, [settings, hydrated]);

  // Gentle auto-refresh of parcels still on the way (Cainiao throttles aggressive polling).
  useEffect(() => {
    if (!settings.autoRefresh) return;
    const t = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const ids = parcelsRef.current.filter((p) => isActive(statusOf(p) ?? "unknown")).map((p) => p.trackingNumber);
      void track(ids);
    }, AUTO_REFRESH_MS);
    return () => clearInterval(t);
  }, [settings.autoRefresh, track]);

  /* ---------------------------------------------------------------- actions */

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    const ids = parseTrackingInput(input);
    if (ids.length === 0) {
      setFormError("Paste a tracking number first. You'll find it in AliExpress under Orders → Track order.");
      inputRef.current?.focus();
      return;
    }
    const invalid = ids.map((n) => [n, validateTrackingNumber(n)] as const).filter(([, err]) => err);
    const valid = ids.filter((n) => !validateTrackingNumber(n));
    if (invalid.length) {
      setFormError(invalid.map(([n, err]) => `${n}: ${err}`).join(" "));
    } else setFormError(null);
    if (valid.length === 0) return;

    const existing = new Set(parcels.map((p) => p.trackingNumber));
    const fresh = valid.filter((n) => !existing.has(n));
    if (parcels.length + fresh.length > MAX_SAVED) {
      setFormError(`You can keep up to ${MAX_SAVED} parcels. Remove delivered ones to make room.`);
      return;
    }
    const now = new Date().toISOString();
    const name = valid.length === 1 ? nameInput.trim() : "";
    setParcels((list) => [
      ...fresh.map((n) => ({ trackingNumber: n, name, addedAt: now, result: null })),
      ...list.map((p) => (name && p.trackingNumber === valid[0] && !p.name ? { ...p, name } : p)),
    ]);
    setSelected(valid[0]);
    setFilter("all");
    setInput("");
    setNameInput("");
    const warn = valid.map(trackingNumberWarning).find(Boolean);
    if (warn && !invalid.length) setFormError(warn);
    void track(valid, existing.has(valid[0]));
    requestAnimationFrame(() => {
      if (window.matchMedia("(max-width: 900px)").matches) detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function refreshAll() {
    const active = parcels.filter((p) => isActive(statusOf(p) ?? "unknown")).map((p) => p.trackingNumber);
    const ids = active.length ? active : parcels.map((p) => p.trackingNumber);
    void track(ids, true);
    toast(`Checking ${ids.length} parcel${ids.length === 1 ? "" : "s"}…`);
  }

  function remove(n: string) {
    setParcels((list) => {
      const idx = list.findIndex((p) => p.trackingNumber === n);
      const next = list.filter((p) => p.trackingNumber !== n);
      setSelected(next[Math.min(idx, next.length - 1)]?.trackingNumber ?? null);
      return next;
    });
    toast(`Removed ${n}`);
  }

  async function copy(text: string, what = "Copied") {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied`, "success");
    } catch {
      toast("Your browser blocked the clipboard — select the text and copy it by hand.", "danger");
    }
  }

  function share(n: string) {
    const url = `${window.location.origin}${window.location.pathname}?track=${encodeURIComponent(n)}`;
    void copy(url, "Share link");
  }

  function exportCsv() {
    const blob = new Blob([toCsv(parcels)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `parcels-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function toggleNotify() {
    if (settings.notify) {
      setSettings((s) => ({ ...s, notify: false }));
      return;
    }
    if (typeof Notification === "undefined") {
      toast("This browser doesn't support notifications.", "danger");
      return;
    }
    const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (perm === "granted") {
      setSettings((s) => ({ ...s, notify: true }));
      toast("You'll get a notification when a parcel changes status while this page is open.", "success");
    } else toast("Notifications are blocked for this site in your browser settings.", "danger");
  }

  /* ---------------------------------------------------------------- view */

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: 0, moving: 0, attention: 0, delivered: 0 };
    for (const p of parcels) for (const [f] of FILTERS) if (matches(f, statusOf(p))) c[f]++;
    return c;
  }, [parcels]);

  const visible = parcels.filter((p) => matches(filter, statusOf(p)));
  const current = parcels.find((p) => p.trackingNumber === selected) ?? null;

  return (
    <div className="desk">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Parcel desk home">
          <svg viewBox="0 0 32 32" aria-hidden className="brand-mark">
            <path d="M4 10 16 4l12 6v12l-12 6-12-6z" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
            <path d="M4 10l12 6 12-6M16 16v12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
            <path d="M10 7l12 6v5" fill="none" stroke="var(--tape)" strokeWidth="3" />
          </svg>
          <span>Parcel desk</span>
        </a>
        {parcels.length > 0 && (
          <nav className="topbar-actions" aria-label="List actions">
            <button type="button" className="btn-ghost" onClick={refreshAll} disabled={loading.size > 0}>
              {loading.size > 0 ? "Checking…" : "Check all"}
            </button>
            <button type="button" className="btn-ghost" onClick={exportCsv}>
              Export CSV
            </button>
            <button type="button" className="btn-ghost" onClick={toggleNotify} aria-pressed={settings.notify}>
              {settings.notify ? "Alerts on" : "Turn on alerts"}
            </button>
          </nav>
        )}
      </header>

      <section className="intake" aria-labelledby="intake-title">
        <h1 id="intake-title">Where is my AliExpress parcel?</h1>
        <p className="intake-lede">
          Paste the tracking number from your order. You get every scan from the seller in China to the local carrier at your door, in one
          timeline.
        </p>
        <form className="intake-form" onSubmit={submit} noValidate>
          <div className="field field-number">
            <label htmlFor="tracking-input">Tracking number</label>
            <textarea
              id="tracking-input"
              ref={inputRef}
              rows={1}
              value={input}
              spellCheck={false}
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="LP00123456789012"
              aria-describedby="tracking-help"
              aria-invalid={!!formError}
              onChange={(e) => {
                setInput(e.target.value);
                setFormError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
          </div>
          <div className="field field-name">
            <label htmlFor="name-input">Name it (optional)</label>
            <input
              id="name-input"
              value={nameInput}
              maxLength={60}
              placeholder="Phone case"
              onChange={(e) => setNameInput(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-track">
            Track parcel
          </button>
        </form>
        {formError ? (
          <p className="form-msg" role="alert">
            {formError}
          </p>
        ) : (
          <p id="tracking-help" className="form-help">
            Works with LP…, AE…, CN…, YT… and postal numbers like RR123456789CN. Several at once: separate them with commas or new lines.{" "}
            <span className="demo">
              No number handy? Try{" "}
              <span className="demo-chips">
                {["DEMO1", "DEMO2", "DEMO3"].map((d) => (
                  <button key={d} type="button" className="chip" onClick={() => setInput((v) => (v ? `${v}, ${d}` : d))}>
                    {d}
                  </button>
                ))}
              </span>
            </span>
          </p>
        )}
      </section>

      {hydrated && parcels.length === 0 && (
        <section className="empty">
          <p>
            Your parcels will appear here. They are saved in this browser only, so nothing leaves your device except the lookups themselves.
          </p>
        </section>
      )}

      {parcels.length > 0 && (
        <main className="board">
          <aside className="rail" aria-label="Your parcels">
            <div className="filters" role="tablist" aria-label="Filter parcels">
              {FILTERS.map(([f, label]) => (
                <button
                  key={f}
                  type="button"
                  role="tab"
                  aria-selected={filter === f}
                  className="filter"
                  onClick={() => setFilter(f)}
                >
                  {label} <span className="count">{counts[f]}</span>
                </button>
              ))}
            </div>
            <ul className="tags">
              {visible.map((p) => {
                const s = statusOf(p);
                const meta = s ? STATUS_META[s] : null;
                const busy = loading.has(p.trackingNumber);
                return (
                  <li key={p.trackingNumber}>
                    <button
                      type="button"
                      className={`tag tone-${meta?.tone ?? (p.result?.error ? "danger" : "neutral")}`}
                      aria-current={p.trackingNumber === selected ? "true" : undefined}
                      onClick={() => {
                        setSelected(p.trackingNumber);
                        if (window.matchMedia("(max-width: 900px)").matches) {
                          requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
                        }
                      }}
                    >
                      <span className="tag-hole" aria-hidden />
                      <span className="tag-title">{p.name || p.trackingNumber}</span>
                      {p.name && <span className="tag-number">{p.trackingNumber}</span>}
                      <span className="tag-status">
                        {busy && !p.result ? "Looking up…" : meta ? meta.label : p.result?.error ? "No answer" : "Waiting"}
                      </span>
                      {p.result?.parcel?.latestEvent && (
                        <span className="tag-last">
                          {p.result.parcel.latestEvent.description}
                          {p.result.parcel.latestEvent.time ? `, ${timeAgo(p.result.parcel.latestEvent.time)}` : ""}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
              {visible.length === 0 && <li className="tags-empty">Nothing in this group.</li>}
            </ul>
          </aside>

          <section className="detail" ref={detailRef} aria-label="Parcel details">
            {current ? (
              <ParcelLabel
                item={current}
                loading={loading.has(current.trackingNumber)}
                onRefresh={() => void track([current.trackingNumber], true)}
                onRemove={() => remove(current.trackingNumber)}
                onRename={(name) =>
                  setParcels((list) => list.map((p) => (p.trackingNumber === current.trackingNumber ? { ...p, name } : p)))
                }
                onCopy={(text, what) => void copy(text, what)}
                onShare={() => share(current.trackingNumber)}
              />
            ) : (
              <p className="muted">Pick a parcel from the list.</p>
            )}
          </section>
        </main>
      )}

      <footer className="smallprint">
        <p>
          Scans come from Cainiao, AliExpress&apos;s logistics network, with 17TRACK as a backup when it&apos;s configured. Your list is stored in this
          browser. Lookups are cached for 10 minutes, and open parcels are re-checked every 30 minutes while this page is open.
        </p>
      </footer>

      <div className="toasts" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <p key={t.id} className={`toast toast-${t.tone}`}>
            {t.text}
          </p>
        ))}
      </div>
    </div>
  );
}
