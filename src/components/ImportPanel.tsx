"use client";

import { useState } from "react";
import type { Plan, PlanAction } from "@/lib/merge";

interface Preview {
  importId: string;
  headers: string[];
  parseErrors: string[];
  olderFile: string | null;
  plan: Plan;
}

const ACTION_LABEL: Record<PlanAction, string> = {
  create: "New",
  update: "Updated",
  unchanged: "Unchanged",
  stale: "Older than current data (skipped)",
  removed: "Removed listing (ignored)",
  conflict: "Conflict (skipped)",
  error: "Error (skipped)",
};

export function ImportPanel({ onDone }: { onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showUnchanged, setShowUnchanged] = useState(false);

  async function runPreview(f: File) {
    setBusy(true);
    const form = new FormData();
    form.set("file", f);
    const res = await fetch("/api/imports", { method: "POST", body: form });
    setBusy(false);
    if (!res.ok) return setNotice((await res.json()).error ?? "Upload failed");
    setPreview(await res.json());
  }

  async function commit() {
    if (!preview || !file) return;
    setBusy(true);
    const res = await fetch(`/api/imports/${preview.importId}/commit`, { method: "POST" });
    const body = await res.json();
    setBusy(false);
    if (body.ok) {
      setNotice(`Applied changes to ${body.applied} listings.`);
      setPreview(null);
      setFile(null);
      return;
    }
    if (body.reason === "stale") {
      setNotice("Listings changed since this preview. Here's the refreshed diff — review and commit again.");
      return runPreview(file);
    }
    setNotice(`Commit failed: ${body.reason}`);
  }

  const counts = preview?.plan.counts;
  const writes = counts ? counts.create + counts.update : 0;
  const rows = preview?.plan.rows.filter((r) => showUnchanged || r.action !== "unchanged") ?? [];

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Import CSV</h2>
        <button type="button" className="btn" onClick={onDone}>Close</button>
      </div>
      <p className="small">
        Rows match existing listings by link, then by title/address. The <code>id</code> column is only a hint (old exports
        renumber it). Blank cells never erase data; type <code>__clear__</code> to clear a field. Listings missing from the
        file are left alone, and rows matching a removed listing are ignored.
      </p>
      <div className="row">
        <label className="btn primary">
          Choose CSV…
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f);
              setNotice(null);
              if (f) void runPreview(f);
              e.target.value = "";
            }}
          />
        </label>
        {file && <span className="small">{file.name}</span>}
      </div>
      {notice && <p className="notice">{notice}</p>}
      {busy && <p className="small">Working…</p>}

      {preview && counts && (
        <>
          {preview.olderFile && <p className="notice warn">⚠ {preview.olderFile}</p>}
          {preview.parseErrors.length > 0 && (
            <ul className="warn">
              {preview.parseErrors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
          <p className="subtext">
            <strong>{counts.create}</strong> new · <strong>{counts.update}</strong> updated · {counts.unchanged} unchanged ·{" "}
            {counts.stale > 0 && <>{counts.stale} older than current data (skipped) · </>}
            {counts.removed > 0 && <>{counts.removed} match removed listings (ignored) · </>}
            <span className={counts.conflict + counts.error ? "bad" : ""}>
              {counts.conflict} conflicts · {counts.error} errors
            </span>
          </p>
          <label className="small row">
            <input type="checkbox" checked={showUnchanged} onChange={(e) => setShowUnchanged(e.target.checked)} /> show unchanged rows
          </label>
          <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Row</th>
                <th>Listing</th>
                <th>Result</th>
                <th>Changes</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.row} className={`act-${r.action}`}>
                  <td>{r.row}</td>
                  <td>{r.label}</td>
                  <td>{ACTION_LABEL[r.action]}</td>
                  <td>
                    {r.message && <div className="bad">{r.message}</div>}
                    {r.changes.map((c) => (
                      <div key={c.field}>
                        <code>{c.field}</code>: <del>{c.from ?? "∅"}</del> → <ins>{c.to ?? "∅"}</ins>
                      </div>
                    ))}
                    {r.warnings.map((w) => (
                      <div key={w} className="warn">{w}</div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <div className="row">
            <button type="button" className="btn primary" disabled={busy || writes === 0} onClick={commit}>
              Commit {writes} change{writes === 1 ? "" : "s"}
            </button>
            <button type="button" className="btn" onClick={() => setPreview(null)}>Discard</button>
          </div>
        </>
      )}
    </section>
  );
}
