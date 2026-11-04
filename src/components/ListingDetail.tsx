"use client";

import { useEffect, useState } from "react";
import { FIELDS, FIELD_NAMES, type FieldName } from "@/lib/fields";
import { type ListingChangeDTO, type ListingDTO, imageUrl, patchListing } from "./types";

const LONG_FIELDS = new Set<string>(["notes", "highlights", "flag", "nextAction", "contact", "dogRule", "photos", "gallery"]);

function currentValues(l: ListingDTO): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of FIELD_NAMES) out[f] = l[f] === null ? "" : String(l[f]);
  for (const [k, v] of Object.entries(l.extra)) out[`extra.${k}`] = v;
  return out;
}

function describe(h: ListingChangeDTO) {
  if (h.field === "_removed") return <>removed{h.newValue ? `: ${h.newValue}` : ""}</>;
  if (h.field === "_restored") return <>restored</>;
  if (h.field === "_created") {
    const n = Object.keys(JSON.parse(h.newValue ?? "{}")).length;
    return <>created with {n} fields</>;
  }
  return (
    <>
      <code>{h.field}</code>: <del>{h.oldValue ?? "∅"}</del> → <ins>{h.newValue ?? "∅"}</ins>
    </>
  );
}

export function ListingDetail({ id, listing, onClose }: { id: string; listing?: ListingDTO; onClose: () => void }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [history, setHistory] = useState<ListingChangeDTO[]>([]);
  const [error, setError] = useState<string | null>(null);
  const updatedAt = listing?.updatedAt;

  useEffect(() => {
    void fetch(`/api/listings/${id}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { history?: ListingChangeDTO[] }) => setHistory(d.history ?? []));
  }, [id, updatedAt]);

  if (!listing) return null;
  const current = currentValues(listing);
  const value = (k: string) => draft[k] ?? current[k] ?? "";
  const dirty = Object.keys(draft).filter((k) => draft[k] !== (current[k] ?? ""));
  const photos = (listing.gallery ?? "").split(" | ").map(imageUrl).filter((u): u is string => !!u);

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
    <aside className="drawer">
      <div className="panel-head">
        <h2>
          {listing.title ?? listing.url} <span className="muted">{listing.id}</span>
        </h2>
        <button className="ghost" onClick={onClose}>Close</button>
      </div>
      {listing.removedAt && (
        <p className="notice">
          Removed {new Date(listing.removedAt).toLocaleDateString()}
          {listing.removedReason && `: ${listing.removedReason}`}. Imports ignore rows that match it.{" "}
          <button onClick={restore}>Restore</button>
        </p>
      )}
      {photos.length > 0 && (
        <div className="gallery">
          {photos.map((src) => (
            <img key={src} src={src} alt="" loading="lazy" />
          ))}
        </div>
      )}
      <div className="grid">
        {keys.map((k) => (
          <label key={k} className={LONG_FIELDS.has(k) ? "wide" : undefined}>
            {k.startsWith("extra.") ? k.slice(6) : `${FIELDS[k as FieldName].label} (${k})`}
            {LONG_FIELDS.has(k) ? (
              <textarea value={value(k)} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
            ) : (
              <input value={value(k)} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
            )}
          </label>
        ))}
      </div>
      <div className="actions">
        <button disabled={dirty.length === 0 || !!listing.removedAt} onClick={save}>Save {dirty.length || ""}</button>
        {!listing.removedAt && <button className="ghost" onClick={remove}>Remove listing</button>}
        {error && <span className="bad">{error}</span>}
      </div>
      <h3>History</h3>
      <ol className="history">
        {[...history].reverse().map((h) => (
          <li key={h.id}>
            <span className="muted">{new Date(h.changedAt).toLocaleString()} · {h.source}</span> {describe(h)}
          </li>
        ))}
      </ol>
    </aside>
  );
}
