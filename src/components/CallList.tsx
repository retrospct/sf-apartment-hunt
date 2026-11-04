"use client";

import { useState } from "react";
import { setStatus, togglePin } from "./ListingCard";
import type { BoardDTO, ListingDTO } from "./types";
import { Section, Status, StatusSelect, galleryOf, googleUrl } from "./ui";

type Call = BoardDTO["calls"][number];

function headingDate(calls: Call[]): string {
  const latest = calls.reduce((m, c) => (c.updatedAt > m ? c.updatedAt : m), "");
  if (!latest) return "Call list";
  const d = new Date(latest).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric" });
  return `Call list · ${d.replace(",", "")}`;
}

export function CallList({ board, listings, onSelect }: { board: BoardDTO; listings: ListingDTO[]; onSelect: (id: string) => void }) {
  const [notice, setNotice] = useState<string | null>(null);
  const byId = new Map(listings.map((l) => [l.id, l]));
  const questions = (board.settings.callQuestions as string[] | undefined) ?? [];

  async function upload(file: File) {
    const form = new FormData();
    form.set("file", file);
    const res = await fetch("/api/calls/import", { method: "POST", body: form });
    const r = await res.json();
    if (!res.ok) return setNotice(r.error ?? "Upload failed");
    setNotice(`${r.groups} contacts, ${r.entries} rows: ${r.matchedByUrl} matched by link, ${r.matchedByAddress} by address, ${r.unmatched.length} not in tracker.`);
  }

  return (
    <Section
      heading={headingDate(board.calls)}
      collapsible
      actions={
        <label className="btn">
          Upload call list
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
              e.target.value = "";
            }}
          />
        </label>
      }
    >
      {notice && <p className="notice">{notice}</p>}
      {questions.length > 0 && <div className="small">Ask every call: {questions.join(" · ")}</div>}
      <div className="calls">
        {board.calls.map((c) => (
          <div key={c.id} className={`call ${c.done ? "done" : ""}`}>
            <div className="call-head">
              <label>
                <input
                  type="checkbox"
                  checked={c.done}
                  aria-label={`Called ${c.who}`}
                  onChange={() =>
                    void fetch(`/api/calls/${c.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ done: !c.done }) })
                  }
                />
                <span className="who">
                  {c.callLabel ?? "–"}. {c.who}
                </span>
              </label>
              {c.tel ? (
                <a className="tel" href={`tel:${c.tel}`}>📞 {c.phone}</a>
              ) : (
                <span className="small">{c.phone}</span>
              )}
            </div>
            <div className="call-entries">
              {c.entries
                .map((e, i) => ({ e, i, l: e.listingId ? byId.get(e.listingId) : undefined }))
                .sort((a, b) => Number(!!b.l?.pinned) - Number(!!a.l?.pinned) || a.i - b.i)
                .map(({ e, l }) => {
                  const title = l?.title ?? e.listingLabel ?? [e.address, e.unit].filter(Boolean).join(" ");
                  const url = l?.url ?? e.url;
                  const photo = l ? galleryOf(l)[0] : undefined;
                  const rent = l?.rent ?? (e.rent ? Number(e.rent) : null);
                  const beds = l?.beds ?? e.beds;
                  return (
                    <div key={e.id} className="entry">
                      <a href={url ?? undefined} target="_blank" rel="noopener noreferrer" style={{ flexShrink: 0 }}>
                        {photo ? <img src={photo} alt={title} loading="lazy" /> : <div className="ph small">No photo — open listing</div>}
                      </a>
                      <div style={{ flex: 1, minWidth: 200 }}>
                        <div className="entry-title">
                          {l && (
                            <button type="button" className={`pin-btn ${l.pinned ? "" : "off"}`} aria-pressed={!!l.pinned} title={l.pinned ? "Unpin" : "Pin"} aria-label="Pin" onClick={() => void togglePin(l)}>
                              📌
                            </button>
                          )}
                          {l ? (
                            <button type="button" className="title-link" onClick={() => onSelect(l.id)} title="Open details">
                              {title}
                            </button>
                          ) : (
                            <>
                              <span>{title}</span> <Status tone="warning">not in tracker</Status>
                            </>
                          )}
                          <span className="end">
                            {l ? (
                              <StatusSelect plain label={`Status for ${title}`} value={l.status} statuses={board.statuses} onChange={(v) => void setStatus(l, v)} />
                            ) : (
                              e.status && <Status>{e.status}</Status>
                            )}
                          </span>
                        </div>
                        <div className="small">
                          {[rent !== null && !Number.isNaN(rent) ? `$${rent.toLocaleString()}` : null, beds === "1" || beds === "2" ? `${beds} bed` : beds, l?.neighborhood]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                        {e.note && <div className="note">📝 {e.note}</div>}
                        <div className="row" style={{ gap: 6, marginTop: 8 }}>
                          {e.matterport && (
                            <a className="mini-btn" href={e.matterport} target="_blank" rel="noopener noreferrer">🧊 3D tour</a>
                          )}
                          {url && (
                            <a className="mini-btn" style={{ width: 120 }} href={url} target="_blank" rel="noopener noreferrer">Open listing ↗</a>
                          )}
                          <a className="mini-btn sq" href={googleUrl(title)} target="_blank" rel="noopener noreferrer" title="Google this address" aria-label="Google this address">
                            🔍
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        ))}
        {board.calls.length === 0 && <div className="small call">No calls yet. Upload a call list to start one.</div>}
      </div>
    </Section>
  );
}
