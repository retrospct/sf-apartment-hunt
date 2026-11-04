"use client";

import { type FormEvent, useState } from "react";
import type { BoardDTO, ListingDTO } from "./types";

async function send(url: string, method: "POST" | "PATCH" | "PUT", body: unknown) {
  return fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

export function Sidebar({
  board,
  listings,
  onSelect,
}: {
  board: BoardDTO;
  listings: ListingDTO[];
  onSelect: (id: string) => void;
}) {
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const titles = new Map(listings.map((l) => [l.id, l.title ?? l.id]));
  const questions = (board.settings.callQuestions as string[] | undefined) ?? [];

  async function addTask(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    await send("/api/tasks", "POST", { text, due: due || null });
    setText("");
    setDue("");
  }

  async function uploadCallList(file: File) {
    const form = new FormData();
    form.set("file", file);
    const res = await fetch("/api/calls/import", { method: "POST", body: form });
    const r = await res.json();
    if (!res.ok) return setCallNotice(r.error ?? "Upload failed");
    setCallNotice(
      `${r.groups} contacts, ${r.entries} rows: ${r.matchedByUrl} matched by link, ${r.matchedByAddress} by address, ${r.unmatched.length} not in tracker.`,
    );
  }

  return (
    <aside className="sidebar">
      <section>
        <h2>Tasks</h2>
        <ul className="tasks">
          {board.tasks.map((t) => (
            <li key={t.id} className={t.done ? "done" : undefined}>
              <label>
                <input type="checkbox" checked={t.done} onChange={() => void send(`/api/tasks/${t.id}`, "PATCH", { done: !t.done })} />
                <span>
                  {t.text}
                  {t.due && <span className="muted"> · {t.due}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <form className="addtask" onSubmit={addTask}>
          <input placeholder="New task" value={text} onChange={(e) => setText(e.target.value)} />
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          <button type="submit">Add</button>
        </form>
      </section>

      <section>
        <div className="panel-head">
          <h2>Call sheet</h2>
          <label className="button ghost small">
            Upload call list
            <input
              type="file"
              accept=".csv,text/csv"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadCallList(f);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        {callNotice && <p className="notice">{callNotice}</p>}
        {questions.length > 0 && <p className="muted">Ask: {questions.join(" · ")}</p>}
        <ol className="calls">
          {board.calls.map((c) => (
            <li key={c.id} className={c.done ? "done" : undefined}>
              <label>
                <input type="checkbox" checked={c.done} onChange={() => void send(`/api/calls/${c.id}`, "PATCH", { done: !c.done })} />
                <span>
                  <span className="pill">{c.callLabel ?? "–"}</span> <strong>{c.who}</strong>
                </span>
              </label>{" "}
              {c.tel ? <a href={`tel:${c.tel}`}>{c.phone}</a> : <span className="muted">{c.phone}</span>}
              <ul>
                {c.entries.map((e) => (
                  <li key={e.id}>
                    {e.listingId ? (
                      <button className="link" onClick={() => onSelect(e.listingId!)}>
                        {titles.get(e.listingId) ?? e.listingLabel ?? e.listingId}
                      </button>
                    ) : (
                      <>
                        {e.url ? (
                          <a href={e.url} target="_blank" rel="noreferrer">{e.listingLabel ?? `${e.address} ${e.unit ?? ""}`}</a>
                        ) : (
                          (e.listingLabel ?? `${e.address} ${e.unit ?? ""}`)
                        )}{" "}
                        <span className="chip chip-no">not in tracker</span>
                      </>
                    )}
                    {e.status && <span className="chip">{e.status}</span>}
                    {e.rent && <span className="muted"> ${Number(e.rent).toLocaleString()}</span>}
                    {e.matterport && (
                      <>
                        {" "}
                        <a href={e.matterport} target="_blank" rel="noreferrer">3D</a>
                      </>
                    )}
                    {e.note && <div className="muted">{e.note}</div>}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>

      <CriteriaEditor criteria={board.settings.criteria as Record<string, unknown> | undefined} />
    </aside>
  );
}

function CriteriaEditor({ criteria }: { criteria?: Record<string, unknown> }) {
  const current = Object.fromEntries(
    Object.entries(criteria ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v.join("; ") : String(v)]),
  );
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [newField, setNewField] = useState("");
  const values = draft ?? current;

  async function save() {
    if (!draft) return;
    const res = await send("/api/settings/criteria", "PUT", draft);
    if (res.ok) setDraft(null);
  }

  return (
    <details className="panel-like">
      <summary>Search criteria</summary>
      <div className="criteria">
        {Object.entries(values).map(([k, v]) => (
          <label key={k}>
            {k}
            <textarea rows={Math.min(5, Math.ceil(v.length / 40) || 1)} value={v} onChange={(e) => setDraft({ ...values, [k]: e.target.value })} />
          </label>
        ))}
        <div className="addtask">
          <input placeholder="New field" value={newField} onChange={(e) => setNewField(e.target.value)} />
          <span />
          <button
            type="button"
            className="ghost"
            onClick={() => {
              if (!newField.trim()) return;
              setDraft({ ...values, [newField.trim()]: "" });
              setNewField("");
            }}
          >
            Add
          </button>
        </div>
        <div className="actions">
          <button disabled={!draft} onClick={save}>Save criteria</button>
          {draft && <button className="ghost" onClick={() => setDraft(null)}>Cancel</button>}
        </div>
      </div>
    </details>
  );
}
