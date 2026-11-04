"use client";

import { useEffect, useState } from "react";
import { FIELDS, FIELD_NAMES, type FieldName } from "@/lib/fields";
import { HistoryList, useHistory } from "./History";
import { type ListingDTO, patchListing } from "./types";
import { galleryOf, googleUrl, md } from "./ui";

const LONG_FIELDS = new Set<string>(["notes", "highlights", "flag", "nextAction", "contact", "dogRule", "photos", "gallery"]);

function currentValues(l: ListingDTO): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of FIELD_NAMES) out[f] = l[f] === null ? "" : String(l[f]);
  for (const [k, v] of Object.entries(l.extra)) out[`extra.${k}`] = v;
  return out;
}

export function ListingDetail({ id, listing, onClose }: { id: string; listing?: ListingDTO; onClose: () => void }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const history = useHistory(id, listing?.updatedAt);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!listing) return null;
  const current = currentValues(listing);
  const value = (k: string) => draft[k] ?? current[k] ?? "";
  const dirty = Object.keys(draft).filter((k) => draft[k] !== (current[k] ?? ""));
  const photos = galleryOf(listing);
  const title = listing.title ?? listing.url ?? listing.id;

  async function save() {
    const body = await patchListing(id, Object.fromEntries(dirty.map((k) => [k, draft[k]])));
    if (!body.ok) return setError(body.message ?? "Save failed");
    setDraft({});
    setError(null);
  }

  async function remove() {
    const reason = window.prompt("Why remove this listing? (kept in history)", "");
    if (reason === null) return;
    await fetch(`/api/listings/${id}/remove`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason }),
    });
  }

  async function restore() {
    await fetch(`/api/listings/${id}/remove`, { method: "DELETE" });
  }

  const keys = [...FIELD_NAMES, ...Object.keys(listing.extra).map((k) => `extra.${k}`)];

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label={title}>
        <div className="panel-head">
          <div>
            <h2>{title}</h2>
            <div className="small">
              {listing.id} · {listing.neighborhood} · posted {md(listing.posted)} · updated {md(listing.updatedAt)}
            </div>
          </div>
          <button type="button" className="btn" onClick={onClose}>Close</button>
        </div>
        {listing.removedAt && (
          <div className="notice danger row">
            <span style={{ flex: 1 }}>
              Removed {new Date(listing.removedAt).toLocaleDateString()}
              {listing.removedReason && `: ${listing.removedReason}`}. Imports ignore rows that match it.
            </span>
            <button type="button" className="btn primary" onClick={restore}>Restore</button>
          </div>
        )}
        {photos.length > 0 && (
          <div className="strip" style={{ borderRadius: 12 }}>
            {photos.map((src, k) => (
              <img key={src} src={src} alt={`${title} photo ${k + 1}`} loading="lazy" />
            ))}
          </div>
        )}
        <div className="link-btns">
          {listing.url && <a className="open-btn" href={listing.url} target="_blank" rel="noreferrer">Open listing ↗</a>}
          <a className="sq-btn" href={googleUrl(title)} target="_blank" rel="noopener noreferrer" title="Google this address" aria-label="Google this address">🔍</a>
        </div>
        <h3>Fields</h3>
        <div className="form-grid">
          {keys.map((k) => (
            <label key={k} className={`field ${LONG_FIELDS.has(k) ? "wide" : ""}`}>
              <span>{k.startsWith("extra.") ? k.slice(6) : FIELDS[k as FieldName].label}</span>
              {LONG_FIELDS.has(k) ? (
                <textarea className="input" rows={3} value={value(k)} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
              ) : (
                <input className="input" value={value(k)} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
              )}
            </label>
          ))}
        </div>
        <div className="row">
          <button type="button" className="btn primary" disabled={dirty.length === 0 || !!listing.removedAt} onClick={save}>
            Save{dirty.length ? ` ${dirty.length} change${dirty.length === 1 ? "" : "s"}` : ""}
          </button>
          {dirty.length > 0 && <button type="button" className="btn" onClick={() => setDraft({})}>Discard</button>}
          {!listing.removedAt && <button type="button" className="btn" onClick={remove}>Remove listing</button>}
          {error && <span className="bad small">{error}</span>}
        </div>
        <h3>History, newest first</h3>
        <HistoryList history={history} />
      </aside>
    </>
  );
}
