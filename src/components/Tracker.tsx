"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AddListing } from "./AddListing";
import { ImportPanel } from "./ImportPanel";
import { ListingDetail } from "./ListingDetail";
import { Sidebar } from "./Sidebar";
import { type BoardDTO, type ListingDTO, imageUrl, patchListing } from "./types";

type Conn = "connecting" | "live" | "reconnecting";
type View = "active" | "pinned" | "all" | "removed";

const CLOSED = new Set(["passed", "gone"]);
const money = (n: number | null) => (n === null ? "—" : `$${n.toLocaleString()}`);
const chip = (label: string, v: string | null) =>
  v && v !== "unknown" ? <span className={`chip ${v === "no" || v === "none" ? "chip-no" : ""}`}>{label}: {v}</span> : null;

export function Tracker({ initial, initialBoard }: { initial: ListingDTO[]; initialBoard: BoardDTO }) {
  const [listings, setListings] = useState(initial);
  const [board, setBoard] = useState(initialBoard);
  const [conn, setConn] = useState<Conn>("connecting");
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [view, setView] = useState<View>("active");
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [panel, setPanel] = useState<"import" | "add" | null>(null);
  const [removed, setRemoved] = useState<ListingDTO[]>([]);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const refetch = useCallback(async (what: "listings" | "board") => {
    if (what === "board") {
      const res = await fetch("/api/board", { cache: "no-store" });
      if (res.ok) setBoard(await res.json());
      return;
    }
    const [active, gone] = await Promise.all(
      ["/api/listings", "/api/listings/removed"].map((u) => fetch(u, { cache: "no-store" })),
    );
    if (active.ok) setListings(await active.json());
    if (gone.ok) setRemoved(await gone.json());
  }, []);

  const debounced = useCallback(
    (what: "listings" | "board") => {
      clearTimeout(timers.current[what]);
      timers.current[what] = setTimeout(() => void refetch(what), 250);
    },
    [refetch],
  );

  useEffect(() => {
    const es = new EventSource("/api/stream");
    es.onopen = () => {
      setConn("live");
      debounced("listings");
      debounced("board");
    };
    es.onerror = () => setConn("reconnecting");
    es.addEventListener("change", (e) => {
      const { table, id } = JSON.parse((e as MessageEvent<string>).data) as { table: string; id: string };
      if (table !== "listings") return debounced("board");
      setFlash((s) => new Set(s).add(id));
      setTimeout(() => setFlash((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      }), 2500);
      debounced("listings");
    });
    return () => es.close();
  }, [debounced]);

  const statusLabel = useMemo(() => new Map(board.statuses.map((s) => [s.id, s.label])), [board.statuses]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (view === "removed" ? removed : listings)
      .filter((l) => (view === "pinned" ? l.pinned : view === "active" ? !CLOSED.has(l.status ?? "") : true))
      .filter((l) => !status || l.status === status)
      .filter(
        (l) =>
          !q ||
          [l.id, l.title, l.neighborhood, l.notes, l.highlights, l.flag, l.nextAction, l.contact, ...Object.values(l.extra)]
            .join(" ")
            .toLowerCase()
            .includes(q),
      )
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (b.rating ?? 0) - (a.rating ?? 0) || (a.rent ?? 1e9) - (b.rent ?? 1e9));
  }, [listings, removed, query, view, status]);

  const now = () => new Date().toISOString();

  return (
    <div className="layout">
      <main>
        <header className="top">
          <div>
            <h1>SF Apartment Hunt</h1>
            <span className={`conn conn-${conn}`}>{conn === "live" ? "● Live" : conn === "connecting" ? "Connecting…" : "Reconnecting…"}</span>
            <span className="muted"> {listings.length} listings</span>
          </div>
          <div className="actions">
            <button onClick={() => setPanel(panel === "add" ? null : "add")}>+ Add listing</button>
            <button onClick={() => setPanel(panel === "import" ? null : "import")}>Import CSV</button>
            <a className="button" href="/api/export">Export CSV</a>
          </div>
        </header>

        {panel === "import" && <ImportPanel onDone={() => setPanel(null)} />}
        {panel === "add" && <AddListing onDone={() => setPanel(null)} />}

        <div className="filters">
          <div className="seg">
            {(["active", "pinned", "all", "removed"] as const).map((v) => (
              <button key={v} className={view === v ? "" : "ghost"} onClick={() => setView(v)}>
                {v === "active" ? "Active" : v === "pinned" ? "Pinned" : v === "all" ? "All" : `Removed (${removed.length})`}
              </button>
            ))}
          </div>
          <input placeholder="Search title, neighborhood, notes, contact…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Any status</option>
            {board.statuses.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </div>

        <table>
          <thead>
            <tr>
              <th />
              <th />
              <th>Listing</th>
              <th className="num">Rent</th>
              <th className="num">Bd/Ba</th>
              <th className="num">Sq ft</th>
              <th>Available</th>
              <th>Status</th>
              <th>Rating</th>
              <th>Next action</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((l) => {
              const thumb = imageUrl(l.thumb);
              return (
                <tr key={l.id} className={flash.has(l.id) ? "flash" : undefined} onClick={() => setSelected(l.id)}>
                  <td onClick={(e) => e.stopPropagation()}>
                    <button
                      className={`star ${l.pinned ? "on" : ""}`}
                      title={l.pinned ? "Unpin" : "Pin"}
                      onClick={() => void patchListing(l.id, l.pinned ? { pinned: "false", pinnedAt: "" } : { pinned: "true", pinnedAt: now() })}
                    >
                      ★
                    </button>
                  </td>
                  <td>{thumb && <img className="thumb" src={thumb} alt="" loading="lazy" />}</td>
                  <td className="title">
                    {l.url ? (
                      <a href={l.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                        {l.title ?? l.url}
                      </a>
                    ) : (
                      l.title
                    )}
                    <div className="muted">
                      {l.neighborhood} · {l.id}
                      {l.replied && <span className="replied"> · replied: {l.replied}</span>}
                    </div>
                    <div>
                      {chip("Dogs", l.dogs)}
                      {chip("DW", l.dishwasher)}
                      {chip("W/D", l.wd)}
                      {l.wholeUnit === "no" && <span className="chip chip-no">Room</span>}
                    </div>
                    {l.flag && <div className="flagline">⚠ {l.flag}</div>}
                  </td>
                  <td className="num">{money(l.rent)}</td>
                  <td className="num">{l.beds || "—"}/{l.baths ?? "—"}</td>
                  <td className="num">{l.sqft ?? "—"}</td>
                  <td>{l.available}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <select
                      value={l.status ?? ""}
                      onChange={(e) => void patchListing(l.id, { status: e.target.value, statusAt: now() })}
                    >
                      <option value="">—</option>
                      {board.statuses.map((s) => (
                        <option key={s.id} value={s.id}>{s.label}</option>
                      ))}
                      {l.status && !statusLabel.has(l.status) && <option value={l.status}>{l.status}</option>}
                    </select>
                  </td>
                  <td onClick={(e) => e.stopPropagation()} className="rating">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        className={`dot ${l.rating !== null && n <= l.rating ? "on" : ""}`}
                        title={`Rate ${n}`}
                        onClick={() => void patchListing(l.id, { rating: l.rating === n ? "" : String(n) })}
                      />
                    ))}
                  </td>
                  <td className="notes">{l.nextAction}</td>
                </tr>
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={10} className="muted empty">Nothing here. Try another view, or import a CSV.</td>
              </tr>
            )}
          </tbody>
        </table>
      </main>

      <Sidebar board={board} listings={listings} onSelect={setSelected} />

      {selected && (
        <ListingDetail
          key={selected}
          id={selected}
          listing={[...listings, ...removed].find((l) => l.id === selected)}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
