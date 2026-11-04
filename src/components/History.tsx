"use client";

import { useEffect, useState } from "react";
import type { ListingChangeDTO } from "./types";
import { fmtPT } from "./ui";

/** Change history of one listing, refetched whenever the listing changes. */
export function useHistory(id: string, updatedAt: string | undefined, enabled = true) {
  const [history, setHistory] = useState<ListingChangeDTO[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void fetch(`/api/listings/${id}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { history?: ListingChangeDTO[] }) => {
        if (!cancelled) setHistory(d.history ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [id, updatedAt, enabled]);
  return history;
}

function describe(h: ListingChangeDTO) {
  if (h.field === "_removed") return <>Removed{h.newValue ? `: ${h.newValue}` : ""}</>;
  if (h.field === "_restored") return <>Restored</>;
  if (h.field === "_created") {
    const n = Object.keys(JSON.parse(h.newValue ?? "{}")).length;
    return <>Created with {n} fields</>;
  }
  return (
    <>
      <code>{h.field}</code>: <del>{h.oldValue ?? "∅"}</del> → <ins>{h.newValue ?? "∅"}</ins>
    </>
  );
}

export function HistoryList({ history, limit }: { history: ListingChangeDTO[] | null; limit?: number }) {
  if (history === null) return <div className="small">Loading…</div>;
  if (history.length === 0) return <div className="small">No actions yet.</div>;
  const newest = [...history].reverse();
  const shown = limit ? newest.slice(0, limit) : newest;
  return (
    <div className="history">
      {shown.map((h) => (
        <div key={h.id} className="hist-row small">
          <span>{fmtPT(h.changedAt)}</span>
          <span className="ink">
            {describe(h)} <span className="ink-3">· {h.source}</span>
          </span>
        </div>
      ))}
      {limit && newest.length > limit && <div className="small ink-3">{newest.length - limit} older changes in the listing details.</div>}
    </div>
  );
}
