"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AddListing } from "./AddListing";
import { CallList } from "./CallList";
import { ImportPanel } from "./ImportPanel";
import { ListingDetail } from "./ListingDetail";
import { type CallRef, ListingCard, ListingRow } from "./ListingCard";
import { CriteriaEditor, Overview, maxRentOf, readCriteria } from "./Overview";
import { Tasks } from "./Tasks";
import type { BoardDTO, ListingDTO } from "./types";
import { Section, Status, fitScore, isActive } from "./ui";

type Conn = "connecting" | "live" | "reconnecting";
type Sort = "fit" | "rent" | "tour" | "changed";

const SORTS: { value: Sort; label: string }[] = [
  { value: "fit", label: "Best fit" },
  { value: "rent", label: "Rent" },
  { value: "tour", label: "Tour date" },
  { value: "changed", label: "Recently changed" },
];

export function Tracker({ initial, initialBoard }: { initial: ListingDTO[]; initialBoard: BoardDTO }) {
  const [listings, setListings] = useState(initial);
  const [board, setBoard] = useState(initialBoard);
  const [removed, setRemoved] = useState<ListingDTO[]>([]);
  const [conn, setConn] = useState<Conn>("connecting");
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("active");
  const [view, setView] = useState<"cards" | "list">("cards");
  const [sort, setSort] = useState<Sort>("fit");
  const [pinOpen, setPinOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [panel, setPanel] = useState<"import" | "add" | null>(null);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const refetch = useCallback(async (what: "listings" | "board") => {
    if (what === "board") {
      const res = await fetch("/api/board", { cache: "no-store" });
      if (res.ok) setBoard(await res.json());
      return;
    }
    const [active, gone] = await Promise.all(["/api/listings", "/api/listings/removed"].map((u) => fetch(u, { cache: "no-store" })));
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
      setTimeout(
        () =>
          setFlash((s) => {
            const n = new Set(s);
            n.delete(id);
            return n;
          }),
        2500,
      );
      debounced("listings");
    });
    return () => es.close();
  }, [debounced]);

  const criteria = useMemo(() => readCriteria(board.settings.criteria), [board.settings.criteria]);
  const maxRent = maxRentOf(criteria);

  const callFor = useMemo(() => {
    const m = new Map<string, CallRef>();
    for (const c of board.calls) {
      if (c.done) continue;
      for (const e of c.entries) if (e.listingId && !m.has(e.listingId)) m.set(e.listingId, { label: c.callLabel ?? "–", who: c.who, updatedAt: c.updatedAt });
    }
    return m;
  }, [board.calls]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const l of listings) c[l.status ?? ""] = (c[l.status ?? ""] ?? 0) + 1;
    return c;
  }, [listings]);
  const pinned = listings.filter((l) => l.pinned);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = (filter === "removed" ? removed : listings)
      .filter((l) =>
        filter === "all" || filter === "removed" ? true : filter === "active" ? isActive(l) : filter === "pinned" ? l.pinned : l.status === filter,
      )
      .filter(
        (l) =>
          !q ||
          [l.id, l.title, l.neighborhood, l.notes, l.highlights, l.flag, l.nextAction, l.contact, ...Object.values(l.extra)]
            .join(" ")
            .toLowerCase()
            .includes(q),
      );
    const byRent = (a: ListingDTO, b: ListingDTO) => (a.rent ?? 1e9) - (b.rent ?? 1e9);
    switch (sort) {
      case "fit":
        return rows.sort((a, b) => fitScore(b, maxRent) - fitScore(a, maxRent) || byRent(a, b));
      case "rent":
        return rows.sort(byRent);
      case "tour":
        return rows.sort((a, b) => (a.tourAt ?? "9").localeCompare(b.tourAt ?? "9"));
      case "changed":
        return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      default: {
        const never: never = sort;
        return never;
      }
    }
  }, [listings, removed, query, filter, sort, maxRent]);

  const chip = (key: string, label: string) => (
    <button key={key} type="button" className={`chip ${filter === key ? "on" : ""}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>
      {label}
    </button>
  );

  return (
    <div className="page">
      <h1 className="page-title">SF Apartment Hunt</h1>
      <p className="page-summary">San Francisco · Fall 2026 move. Every listing from the scans, what&apos;s still live, and what each one needs from you next.</p>
      <div className="page-toolbar">
        <Status tone={conn === "live" ? "success" : conn === "connecting" ? "neutral" : "warning"}>
          {conn === "live" ? "Live" : conn === "connecting" ? "Connecting…" : "Reconnecting…"}
        </Status>
        <span className="small">{listings.length} listings · edits save for everyone instantly</span>
        <span className="spacer" />
        <button type="button" className="btn" aria-pressed={panel === "add"} onClick={() => setPanel(panel === "add" ? null : "add")}>+ Add listing</button>
        <button type="button" className="btn" aria-pressed={panel === "import"} onClick={() => setPanel(panel === "import" ? null : "import")}>Import CSV</button>
        <a className="btn" href="/api/export">Export CSV</a>
      </div>

      {panel === "import" && <ImportPanel onDone={() => setPanel(null)} />}
      {panel === "add" && <AddListing onDone={() => setPanel(null)} />}

      <Overview listings={listings} removedCount={removed.length} statuses={board.statuses} criteria={criteria} />

      <div className="folds">
        <CriteriaEditor criteria={criteria} />
        <CallList board={board} listings={listings} onSelect={setSelected} />
        <Tasks tasks={board.tasks} />
      </div>

      <Section heading="Tracker">
        <div className="stack-14">
          <div className="chips">
            {chip("active", `Active ${listings.filter(isActive).length}`)}
            {chip("all", `All ${listings.length}`)}
            {board.statuses.map((s) => chip(s.id, `${s.label} ${counts[s.id] ?? 0}`))}
            {chip("pinned", `📌 Pinned ${pinned.length}`)}
            {chip("removed", `Removed ${removed.length}`)}
          </div>

          {pinned.length ? (
            <div className="tray">
              <button type="button" className="small" aria-expanded={pinOpen} onClick={() => setPinOpen(!pinOpen)}>
                {pinOpen ? "▾" : "▸"} 📌 Pinned ({pinned.length}) <span className="ink-3" style={{ fontWeight: 400 }}>{pinOpen ? "hide" : "show"}</span>
              </button>
              {pinOpen && (
                <div className="chips">
                  {pinned.map((l) => (
                    <span key={l.id} className="chip removable">
                      <button type="button" className="title-link" style={{ fontWeight: 400 }} onClick={() => setSelected(l.id)}>
                        {l.title} · ${l.rent?.toLocaleString() ?? "—"}
                      </button>
                      <button
                        type="button"
                        className="x"
                        aria-label={`Unpin ${l.title}`}
                        onClick={() => void fetch(`/api/listings/${l.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ pinned: "false", pinnedAt: "" }) })}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="small">Pinning keeps a listing handy; pinned listings collect here.</div>
          )}

          <div className="controls">
            <div className="segmented" role="group">
              {(["cards", "list"] as const).map((v) => (
                <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>
                  <span>{v === "cards" ? "Cards" : "List"}</span>
                </button>
              ))}
            </div>
            <label className="field">
              <span>Sort</span>
              <select className="select" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </label>
            <label className="field search">
              <span>Search</span>
              <input className="input" placeholder="Title, neighborhood, notes, contact…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
          </div>

          {shown.length === 0 ? (
            <div className="small">Nothing here. Try another filter, or import a CSV.</div>
          ) : view === "cards" ? (
            <div className="listing-grid">
              {shown.map((l) => (
                <ListingCard key={l.id} listing={l} statuses={board.statuses} maxRent={maxRent} call={callFor.get(l.id)} flash={flash.has(l.id)} onOpen={() => setSelected(l.id)} />
              ))}
            </div>
          ) : (
            <div className="list">
              {shown.map((l) => (
                <ListingRow key={l.id} listing={l} statuses={board.statuses} call={callFor.get(l.id)} flash={flash.has(l.id)} onOpen={() => setSelected(l.id)} />
              ))}
            </div>
          )}
          <p className="text">Status, pin, rating, and note changes save right away and show up in every open tab. Open a listing for every field and its full history.</p>
        </div>
      </Section>

      {selected && (
        <ListingDetail key={selected} id={selected} listing={[...listings, ...removed].find((l) => l.id === selected)} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}
