"use client";

import { useEffect, useRef, useState } from "react";
import { Barcode } from "./Barcode";
import { RouteLine } from "./RouteLine";
import { Timeline } from "./Timeline";
import { countryName, daysText, etaText, fmtDate, fmtDateTime, timeAgo } from "@/lib/format";
import { cainiaoUrl, universalUrl } from "@/lib/links";
import { STATUS_META } from "@/lib/status";
import type { SavedParcel } from "@/lib/storage";
import { describeTrackingNumber } from "@/lib/validate";

interface Props {
  item: SavedParcel;
  loading: boolean;
  onRefresh: () => void;
  onRemove: () => void;
  onRename: (name: string) => void;
  onCopy: (text: string, what: string) => void;
  onShare: () => void;
}

const SOURCE_NAME = { cainiao: "Cainiao", "17track": "17TRACK", demo: "Sample data" } as const;

export function ParcelLabel({ item, loading, onRefresh, onRemove, onRename, onCopy, onShare }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.name);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(item.name);
    setEditing(false);
    setConfirmRemove(false);
  }, [item.trackingNumber, item.name]);

  useEffect(() => {
    if (editing) nameInput.current?.focus();
  }, [editing]);

  const p = item.result?.parcel ?? null;
  const error = item.result?.error ?? null;
  const warning = item.result?.warning ?? null;
  const n = item.trackingNumber;
  const meta = p ? STATUS_META[p.status] : null;
  const from = countryName(p?.originCountry ?? null);
  const to = countryName(p?.destinationCountry ?? null);
  const hint = describeTrackingNumber(n);

  function commitName() {
    onRename(draft.trim());
    setEditing(false);
  }

  return (
    <div className="label-wrap">
      <article className={`label ${meta ? `tone-${meta.tone}` : ""}`} aria-busy={loading} aria-labelledby="label-status">
        <header className="label-head">
          {editing ? (
            <form
              className="rename"
              onSubmit={(e) => {
                e.preventDefault();
                commitName();
              }}
            >
              <label htmlFor="rename-input" className="sr-only">
                Parcel name
              </label>
              <input
                id="rename-input"
                ref={nameInput}
                value={draft}
                maxLength={60}
                placeholder="e.g. Phone case"
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
              />
              <button type="submit" className="btn-small">
                Save name
              </button>
            </form>
          ) : (
            <button type="button" className="label-name" onClick={() => setEditing(true)} title="Rename">
              {item.name || <span className="muted">Add a name</span>}
            </button>
          )}
          {hint && <span className="label-hint">{hint}</span>}
        </header>

        <div className="label-ship">
          <div className="ship-cell">
            <span className="cell-key">From</span>
            <span className="cell-val">{from ?? "—"}</span>
          </div>
          <div className="ship-cell">
            <span className="cell-key">To</span>
            <span className="cell-val">{to ?? "—"}</span>
          </div>
        </div>

        <div className="label-status" aria-live="polite">
          {loading && !p && !error && (
            <>
              <p id="label-status" className="status-word">
                Looking up
              </p>
              <p className="status-sub">Asking the carrier for the latest scans…</p>
            </>
          )}
          {!p && error && (
            <>
              <p id="label-status" className="status-word tone-text-danger">
                No answer
              </p>
              <p className="status-sub">{error}</p>
            </>
          )}
          {p && meta && (
            <>
              <p id="label-status" className="status-word">
                {meta.label}
              </p>
              <p className="status-sub">
                {p.latestEvent ? (
                  <>
                    {p.latestEvent.description}
                    {p.latestEvent.location ? `, ${p.latestEvent.location}` : ""}
                    {p.latestEvent.time && <span className="status-when">{fmtDateTime(p.latestEvent.time)}</span>}
                  </>
                ) : (
                  p.statusText
                )}
              </p>
            </>
          )}
        </div>

        {p && <RouteLine step={p.step} status={p.status} />}

        {p && (
          <dl className="label-facts">
            <div>
              <dt>{p.status === "delivered" ? "Took" : "On the way"}</dt>
              <dd>{daysText(p.daysInTransit)}</dd>
            </div>
            <div>
              <dt>{p.status === "delivered" ? "Delivered" : "Expected"}</dt>
              <dd>{p.status === "delivered" ? fmtDate(p.deliveredAt) : (etaText(p) ?? "Not given")}</dd>
            </div>
            <div>
              <dt>Checked</dt>
              <dd title={fmtDateTime(p.checkedAt)}>{timeAgo(p.checkedAt)}</dd>
            </div>
            <div>
              <dt>Data from</dt>
              <dd>{SOURCE_NAME[p.source]}</dd>
            </div>
          </dl>
        )}

        {p?.lastMile && (
          <div className="handoff">
            <p>
              Handed to <strong>{p.lastMile.carrier ?? "the local carrier"}</strong> under number{" "}
              <span className="code">{p.lastMile.trackingNumber}</span>
            </p>
            <div className="handoff-actions">
              <button type="button" className="btn-small" onClick={() => onCopy(p.lastMile!.trackingNumber!, "Local number")}>
                Copy number
              </button>
              {p.lastMile.url && (
                <a className="btn-small" href={p.lastMile.url} target="_blank" rel="noreferrer">
                  Track with {p.lastMile.carrier ?? "local carrier"}
                </a>
              )}
            </div>
          </div>
        )}

        {(p?.note || warning) && (
          <div className="label-notes">
            {warning && <p className="note warn">{warning}</p>}
            {p?.note && <p className="note">{p.note}</p>}
          </div>
        )}

        <footer className="label-code">
          <Barcode value={n} />
          <button type="button" className="code-number" onClick={() => onCopy(n, "Tracking number")} title="Copy tracking number">
            {n}
          </button>
        </footer>
      </article>

      <div className="label-actions">
        <button type="button" className="btn" onClick={onRefresh} disabled={loading}>
          {loading ? "Checking…" : "Check again"}
        </button>
        <button type="button" className="btn-ghost" onClick={onShare}>
          Copy share link
        </button>
        <a className="btn-ghost" href={p?.officialUrl ?? cainiaoUrl(n)} target="_blank" rel="noreferrer">
          Open on Cainiao
        </a>
        <a className="btn-ghost" href={p?.universalUrl ?? universalUrl(n)} target="_blank" rel="noreferrer">
          Open on 17TRACK
        </a>
        {confirmRemove ? (
          <span className="confirm">
            Remove this parcel?
            <button type="button" className="btn-danger" onClick={onRemove}>
              Remove
            </button>
            <button type="button" className="btn-text" onClick={() => setConfirmRemove(false)}>
              Keep
            </button>
          </span>
        ) : (
          <button type="button" className="btn-text danger" onClick={() => setConfirmRemove(true)}>
            Remove
          </button>
        )}
      </div>

      {p && <Timeline events={p.events} />}
    </div>
  );
}
