"use client";

import { useState } from "react";
import { fmtDay, fmtTime } from "@/lib/format";
import { STATUS_META } from "@/lib/status";
import type { TrackEvent } from "@/lib/types";

const COLLAPSED = 8;

/** Scan history, newest first, grouped by day in the viewer's time zone. */
export function Timeline({ events }: { events: TrackEvent[] }) {
  const [open, setOpen] = useState(false);
  if (events.length === 0) return null;

  const shown = open ? events : events.slice(0, COLLAPSED);
  const groups: Array<{ day: string; items: TrackEvent[] }> = [];
  for (const e of shown) {
    const day = e.time ? fmtDay(e.time) : "Time not given";
    const last = groups.at(-1);
    if (last && last.day === day) last.items.push(e);
    else groups.push({ day, items: [e] });
  }

  return (
    <section className="history" aria-labelledby="history-title">
      <h3 id="history-title" className="history-title">
        Scan history <span className="count">{events.length}</span>
      </h3>
      {groups.map((g) => (
        <div key={g.day} className="history-day">
          <h4 className="history-date">{g.day}</h4>
          <ol className="history-list">
            {g.items.map((e, i) => {
              const tone = e.status ? STATUS_META[e.status].tone : "neutral";
              const original = e.localTime ? `Carrier time: ${e.localTime}${e.timeZone ? ` (${e.timeZone})` : ""}` : undefined;
              return (
                <li key={`${e.time}-${i}`} className={`scan tone-${tone}`}>
                  <time className="scan-time" dateTime={e.time ?? undefined} title={original}>
                    {e.time ? fmtTime(e.time) : "—"}
                  </time>
                  <div className="scan-body">
                    <p className="scan-desc">{e.description}</p>
                    {(e.detail || e.location) && (
                      <p className="scan-meta">
                        {e.location && <span className="scan-place">{e.location}</span>}
                        {e.detail && <span>{e.detail}</span>}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      ))}
      {events.length > COLLAPSED && (
        <button type="button" className="btn-text" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? "Show fewer scans" : `Show all ${events.length} scans`}
        </button>
      )}
    </section>
  );
}
