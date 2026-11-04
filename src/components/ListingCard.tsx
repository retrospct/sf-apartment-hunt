"use client";

import { useState } from "react";
import type { Status as StatusRow } from "@/db/schema";
import { HistoryList, useHistory } from "./History";
import { type ListingDTO, patchListing } from "./types";
import { Amenities, Stars, Status, StatusSelect, type Tone, budgetOf, fmtPT, galleryOf, googleUrl, isActive, md } from "./ui";

interface ListingEvent {
  key: string;
  ts: number;
  icon: string;
  text: string;
  detail: string;
  tone: Tone;
}

const ms = (iso: string | null) => (iso ? Date.parse(iso) || 0 : 0);

/** The original's per-listing event chips (pinned, status, replied, call list, rating), newest first. */
export function eventsFor(l: ListingDTO, statuses: StatusRow[], call: CallRef | undefined): ListingEvent[] {
  const ev: ListingEvent[] = [];
  const label = statuses.find((s) => s.id === l.status)?.label ?? l.status;
  if (l.pinned) ev.push({ key: "pin", ts: ms(l.pinnedAt), icon: "📌", text: "Pinned", detail: "Pinned", tone: "neutral" });
  if (l.statusAt && l.status)
    ev.push({ key: "st", ts: ms(l.statusAt), icon: "↪", text: `Marked ${label}`, detail: `Status set to ${label}`, tone: "neutral" });
  if (l.replied) ev.push({ key: "rep", ts: ms(l.repliedAt), icon: "✉️", text: "Replied", detail: `Email reply from ${l.replied}`, tone: "success" });
  if (call) ev.push({ key: "call", ts: ms(call.updatedAt), icon: "📞", text: "On call list", detail: `Call ${call.label}: ${call.who}`, tone: "neutral" });
  if (l.rating) ev.push({ key: "rate", ts: 0, icon: "⭐", text: `${l.rating} of 5`, detail: `Rated ${l.rating} of 5 stars`, tone: "neutral" });
  return ev.sort((a, b) => b.ts - a.ts);
}

export function EventChips({ events, onClick }: { events: ListingEvent[]; onClick?: () => void }) {
  return (
    <>
      {events.map((x, i) => (
        <button
          key={x.key}
          type="button"
          className={`event ${i === 0 && events.length > 1 ? "latest" : ""}`}
          title={`${x.detail} · ${fmtPT(x.ts)}`}
          onClick={(e) => {
            e.stopPropagation();
            onClick?.();
          }}
        >
          <Status tone={x.tone}>
            {x.icon} {x.text}
          </Status>
        </button>
      ))}
    </>
  );
}

export interface CallRef {
  label: string;
  who: string;
  updatedAt: string;
}

const now = () => new Date().toISOString();
export const togglePin = (l: ListingDTO) => patchListing(l.id, l.pinned ? { pinned: "false", pinnedAt: "" } : { pinned: "true", pinnedAt: now() });
export const setStatus = (l: ListingDTO, status: string) => patchListing(l.id, { status, statusAt: now() });
export const setRating = (l: ListingDTO, n: number) => patchListing(l.id, { rating: l.rating === n ? "" : String(n) });

type Panel = "" | "photos" | "notes" | "history";

export function ListingCard({
  listing: l,
  statuses,
  maxRent,
  call,
  flash,
  onOpen,
}: {
  listing: ListingDTO;
  statuses: StatusRow[];
  maxRent: number;
  call?: CallRef;
  flash: boolean;
  onOpen: () => void;
}) {
  const [panel, setPanel] = useState<Panel>("");
  const [big, setBig] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const history = useHistory(l.id, l.updatedAt, panel === "history");
  const photos = galleryOf(l);
  const title = l.title ?? l.url ?? l.id;
  const top = !!l.highlights?.includes("Top pick");
  const fit = l.rent !== null && l.rent <= budgetOf(l, maxRent);
  const toggle = (p: Panel) => setPanel(panel === p ? "" : p);
  const removed = !!l.removedAt;
  const cls = ["lcard", top ? "top" : l.pinned ? "pinned" : "", !isActive(l) || removed ? "dim" : "", flash ? "flash" : ""];

  async function saveNote() {
    if (note === null) return;
    const res = await patchListing(l.id, { notes: note });
    if (res.ok) setNote(null);
  }

  return (
    <div className={cls.join(" ")}>
      {photos.length > 0 && big !== null ? (
        <div className="viewer">
          <img src={photos[big] ?? photos[0]} alt={`${title} photo ${big + 1}`} onClick={() => setBig((big + 1) % photos.length)} />
          <div>
            <span className="small">
              Photo {big + 1} of {photos.length}
              {photos.length > 1 ? " · tap photo for next" : ""}
            </span>
            <button type="button" className="btn" onClick={() => setBig(null)}>Close</button>
          </div>
        </div>
      ) : photos.length > 0 ? (
        <div className="strip">
          {photos.map((src, k) => (
            <img key={src} src={src} alt={`${title} photo ${k + 1}`} title="Click to enlarge" loading="lazy" onClick={() => setBig(k)} />
          ))}
        </div>
      ) : (
        <div className="nophoto">
          <span>{l.neighborhood}</span>
          {l.photoLink && (
            <a href={l.photoLink} target="_blank" rel="noreferrer" className="small ink-accent">Open photo</a>
          )}
        </div>
      )}

      <div className="toolbar-wrap">
        <div className="toolbar">
          <button type="button" className={`icon-btn ${l.pinned ? "" : "off"}`} aria-pressed={!!l.pinned} title={l.pinned ? "Unpin" : "Pin"} aria-label={l.pinned ? "Unpin" : "Pin"} onClick={() => void togglePin(l)}>
            <span>📌</span>
          </button>
          <button type="button" className="icon-btn" aria-pressed={panel === "photos"} title={`Photos (${photos.length})`} aria-label={`Photos (${photos.length})`} onClick={() => toggle("photos")}>
            <span>🖼</span>
          </button>
          <button type="button" className="icon-btn" aria-pressed={panel === "notes"} title={l.notes ? "Notes" : "Add a note"} aria-label={l.notes ? "Notes" : "Add a note"} onClick={() => toggle("notes")}>
            <span>📝</span>
            {l.notes && <span className="dot" />}
          </button>
          <button type="button" className="icon-btn" aria-pressed={panel === "history"} title="Action history" aria-label="Action history" onClick={() => toggle("history")}>
            <span>🕘</span>
          </button>
          <button type="button" className="icon-btn" title="All fields" aria-label="All fields and full history" onClick={onOpen}>
            <span>✏️</span>
          </button>
          <div className="end">
            {removed ? (
              <Status tone="danger">Removed</Status>
            ) : (
              <StatusSelect label={`Status for ${title}`} value={l.status} statuses={statuses} onChange={(v) => void setStatus(l, v)} />
            )}
          </div>
        </div>

        {panel === "history" && (
          <div className="panel-body">
            <div className="small ink medium">History, newest first</div>
            <HistoryList history={history} limit={8} />
            <div className="small ink-3">Posted {md(l.posted)} · added {md(l.createdAt)}</div>
          </div>
        )}
        {panel === "notes" && (
          <div className="panel-body">
            <label className="field">
              <span>Note</span>
              <textarea className="input" rows={3} value={note ?? l.notes ?? ""} placeholder="Add a note" onChange={(e) => setNote(e.target.value)} />
            </label>
            {note !== null && (
              <div className="row">
                <button type="button" className="btn primary" onClick={() => void saveNote()}>Save note</button>
                <button type="button" className="btn" onClick={() => setNote(null)}>Cancel</button>
              </div>
            )}
          </div>
        )}
        {panel === "photos" && (
          <div className="panel-body">
            {photos.length ? (
              <div className="photo-grid">
                {photos.map((src, k) => (
                  <img key={src} src={src} alt={`${title} photo ${k + 1}`} title="Show large" onClick={() => setBig(k)} />
                ))}
              </div>
            ) : (
              <div className="small">No photos saved for this listing.</div>
            )}
            {l.photoLink && l.photoLink !== l.url && (
              <a href={l.photoLink} target="_blank" rel="noreferrer" className="small ink-accent">Open original photos ↗</a>
            )}
          </div>
        )}
      </div>

      <div className="lbody">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <button type="button" className="ltitle" onClick={onOpen} title="Open details">
            {title}
            {call && <Status>📞 Call {call.label}</Status>}
          </button>
          <div className="events">
            <EventChips events={eventsFor(l, statuses, call)} onClick={() => setPanel("history")} />
          </div>
        </div>
        <Stars value={l.rating} label={title} onRate={(n) => void setRating(l, n)} />
        <div className="small">{l.neighborhood}</div>
        <div className="row">
          <span className="rent nums">{l.rent === null ? "—" : `$${l.rent.toLocaleString()}`}</span>
          {l.rent !== null && <span className={`small ${fit ? "ink-success" : "ink-danger"}`}>{fit ? "within budget" : "over budget"}</span>}
        </div>
        <div className="small">
          {[l.beds && `${l.beds} bd`, l.baths !== null && `${l.baths} ba`, l.sqft && `${l.sqft} sf`, l.available && `avail ${l.available}`]
            .filter(Boolean)
            .join(" · ")}
        </div>
        <div className="caption">Posted {md(l.posted)} · Updated {md(l.updatedAt)}</div>
        <Amenities listing={l} />
        {(l.wd || l.parking) && (
          <div className="small">
            Laundry: {l.wd || "?"} · Parking: {l.parking || "?"}
          </div>
        )}
        {l.dogRule && <div className="small">Dog rules: {l.dogRule}</div>}
        {l.highlights && <div className="small ink">{l.highlights.split("\n").join(" · ")}</div>}
        {l.flag && <div className="small ink-warning">Watch: {l.flag}</div>}
        {l.contact && <div className="small">Contact: {l.contact}</div>}
        {l.tourAt && <div className="small">Tour: {fmtPT(l.tourAt)}</div>}
        {l.nextAction && <div className="small ink">Next: {l.nextAction}</div>}
        {removed && (
          <div className="small ink-danger">
            Removed {md(l.removedAt)}
            {l.removedReason ? `: ${l.removedReason}` : ""}
          </div>
        )}
        {l.source && <div className="caption ink-3">{l.source}</div>}
        <div className="link-btns">
          {l.url ? (
            <a className="open-btn" href={l.url} target="_blank" rel="noreferrer">Open listing ↗</a>
          ) : (
            <button type="button" className="open-btn" onClick={onOpen}>Open details</button>
          )}
          <a className="sq-btn" href={googleUrl(title)} target="_blank" rel="noopener noreferrer" title="Google this address" aria-label="Google this address">
            🔍
          </a>
        </div>
      </div>
    </div>
  );
}

export function ListingRow({
  listing: l,
  statuses,
  call,
  flash,
  onOpen,
}: {
  listing: ListingDTO;
  statuses: StatusRow[];
  call?: CallRef;
  flash: boolean;
  onOpen: () => void;
}) {
  const photos = galleryOf(l);
  const title = l.title ?? l.url ?? l.id;
  return (
    <div className={`lrow ${!isActive(l) || l.removedAt ? "dim" : ""} ${flash ? "flash" : ""}`} onClick={onOpen}>
      {photos.length ? (
        <div className="thumbs">
          {photos.map((src, k) => (
            <img key={src} src={src} alt={`${title} photo ${k + 1}`} loading="lazy" />
          ))}
        </div>
      ) : (
        <div className="nothumb">No photo</div>
      )}
      <div className="main">
        <div className="row">
          <span className="semibold nums">{l.rent === null ? "—" : `$${l.rent.toLocaleString()}`}</span>
          {l.url ? (
            <a href={l.url} target="_blank" rel="noreferrer" className="ink medium" onClick={(e) => e.stopPropagation()}>
              {l.pinned ? "📌 " : ""}
              {title} ↗
            </a>
          ) : (
            <span className="medium">{title}</span>
          )}
        </div>
        <div className="small ellipsis">
          {l.neighborhood} · DW {l.dishwasher ?? "?"} · dogs {l.dogs ?? "?"} · laundry {l.wd || "?"}
          {l.available ? ` · avail ${l.available}` : ""}
        </div>
        {l.nextAction && <div className="small ink ellipsis">Next: {l.nextAction}</div>}
      </div>
      <div className="side">
        <div className="events" style={{ justifyContent: "flex-end" }}>
          <EventChips events={eventsFor(l, statuses, call)} onClick={onOpen} />
        </div>
        {l.removedAt ? (
          <Status tone="danger">Removed</Status>
        ) : (
          <StatusSelect label={`Status for ${title}`} value={l.status} statuses={statuses} onChange={(v) => void setStatus(l, v)} />
        )}
        <span className="caption" style={{ whiteSpace: "nowrap" }}>
          Posted {md(l.posted)} · Upd {md(l.updatedAt)}
        </span>
      </div>
    </div>
  );
}
