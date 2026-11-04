"use client";

import { useState } from "react";
import type { Status as StatusRow } from "@/db/schema";
import type { ListingDTO } from "./types";
import { STATUS_COLOR, Section, TWO_BR_MAX_RENT, fmtPT, isActive } from "./ui";

export type Criteria = Record<string, string>;

const TEXT_FIELDS: [string, string][] = [
  ["bedrooms", "Bedrooms"],
  ["city", "City"],
  ["dogs", "Dogs"],
  ["maxRent", "Max rent ($)"],
  ["parking", "Parking"],
  ["moveBy", "Move by"],
];
const LIST_FIELDS: [string, string][] = [
  ["neighborhoods", "Neighborhoods (top priority)"],
  ["alsoOk", "Also OK"],
  ["avoid", "Avoid"],
  ["preferredAmenities", "Preferred amenities"],
];
const LIST_KEYS = new Set(LIST_FIELDS.map(([k]) => k));

export const splitList = (v: string | undefined) =>
  (v ?? "")
    .split(/;\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Stored criteria values are text; arrays from older documents are joined the way the editor saves them. */
export function readCriteria(raw: unknown): Criteria {
  if (!raw || typeof raw !== "object") return {};
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v.join("; ") : String(v ?? "")]));
}

export const maxRentOf = (c: Criteria) => Number((c.maxRent ?? "").replace(/[^0-9]/g, "")) || 4500;

function moveByMs(c: Criteria): number | null {
  if (!c.moveBy) return null;
  const t = Date.parse(`${c.moveBy} 00:00:00 GMT-0800`);
  return Number.isNaN(t) ? null : t;
}

const money = (n: number) => `$${n.toLocaleString()}`;
const shortAmenity = (s: string) => s.replace(/\s*\([^)]*\)/g, "");

export function Overview({ listings, removedCount, statuses, criteria }: { listings: ListingDTO[]; removedCount: number; statuses: StatusRow[]; criteria: Criteria }) {
  const maxRent = maxRentOf(criteria);
  const counts: Record<string, number> = {};
  for (const l of listings) counts[l.status ?? ""] = (counts[l.status ?? ""] ?? 0) + 1;
  const deadline = moveByMs(criteria);
  const days = deadline === null ? null : Math.max(0, Math.ceil((deadline - Date.now()) / 864e5));
  const lastUpdated = listings.reduce((m, l) => (l.updatedAt > m ? l.updatedAt : m), "");
  const top = listings.find((l) => l.highlights?.includes("Top pick") && isActive(l));
  const avoid = splitList(criteria.avoid);
  const chips = [
    `1BR up to ${money(maxRent)}`,
    `2BR up to ${money(TWO_BR_MAX_RENT)}`,
    criteria.dogs && `Dogs: ${criteria.dogs}`,
    ...splitList(criteria.preferredAmenities).map((a) => `Would like: ${shortAmenity(a)}`),
    criteria.parking && `Parking: ${criteria.parking}`,
    avoid.length > 0 && `Not ${avoid.join(", ")}`,
  ].filter((c): c is string => !!c);

  return (
    <Section heading="Criteria and countdown">
      <div className="small">
        Days left until the move{criteria.moveBy ? ` on ${criteria.moveBy}` : ""}, plus the must-haves every scan filters on.
      </div>
      <div className="chips wide">
        {chips.map((c) => (
          <span key={c} className="chip">{c}</span>
        ))}
      </div>
      <div className="cards-2">
        <div className="card">
          <dl className="props">
            <div><dt>Last updated</dt><dd>{lastUpdated ? fmtPT(lastUpdated) : "—"}</dd></div>
            <div><dt>Move deadline</dt><dd>{criteria.moveBy || "—"}</dd></div>
            <div><dt>Days left</dt><dd>{days === null ? "—" : `${days} days`}</dd></div>
            <div><dt>Top pick</dt><dd>{top ? `${top.title}${top.rent ? `, ${money(top.rent)}` : ""}` : "—"}</dd></div>
          </dl>
        </div>
        <div className="card">
          <dl className="props">
            <div><dt>Listings tracked</dt><dd>{listings.length}</dd></div>
            <div><dt>Active</dt><dd>{listings.filter(isActive).length}</dd></div>
            <div><dt>Gone or passed</dt><dd>{(counts.gone ?? 0) + (counts.passed ?? 0)}</dd></div>
            <div><dt>Removed</dt><dd>{removedCount}</dd></div>
          </dl>
        </div>
      </div>
      <div>
        <div className="status-bar">
          {statuses
            .filter((s) => counts[s.id])
            .map((s) => (
              <div key={s.id} title={`${s.label} ${counts[s.id]}`} style={{ width: `${(counts[s.id] / listings.length) * 100}%`, background: STATUS_COLOR[s.id] ?? "var(--viz-other)" }} />
            ))}
        </div>
        <div className="legend">
          {statuses.map((s) => (
            <span key={s.id} className="small">
              <span className="swatch" style={{ background: STATUS_COLOR[s.id] ?? "var(--viz-other)" }} />
              {s.label} {counts[s.id] ?? 0}
            </span>
          ))}
        </div>
      </div>
    </Section>
  );
}

export function CriteriaEditor({ criteria }: { criteria: Criteria }) {
  const [draft, setDraft] = useState<Criteria | null>(null);
  const [adding, setAdding] = useState<Record<string, string>>({});
  const [newField, setNewField] = useState("");
  const [error, setError] = useState<string | null>(null);
  const values = draft ?? criteria;
  const set = (k: string, v: string) => setDraft({ ...values, [k]: v });
  const setList = (k: string, list: string[]) => set(k, list.join("; "));
  const textKeys = [...TEXT_FIELDS, ...Object.keys(values).filter((k) => !LIST_KEYS.has(k) && !TEXT_FIELDS.some(([t]) => t === k)).map((k) => [k, k] as [string, string])];

  async function save() {
    if (!draft) return;
    const res = await fetch("/api/settings/criteria", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(draft) });
    if (!res.ok) return setError((await res.json()).error ?? "Save failed");
    setDraft(null);
    setError(null);
  }

  return (
    <Section
      heading="Search criteria"
      collapsible
      actions={
        <>
          {draft && <button type="button" className="btn" onClick={() => setDraft(null)}>Discard</button>}
          <button type="button" className={`btn ${draft ? "primary" : ""}`} disabled={!draft} onClick={() => void save()}>Save criteria</button>
        </>
      }
    >
      <p className="text">Edit anytime. Daily scans read these, and every open tab updates when you save.</p>
      {error && <p className="notice danger">{error}</p>}
      <div className="grid-3">
        {textKeys.map(([k, label]) => (
          <label key={k} className="field">
            <span>{label}</span>
            <input className="input" inputMode={k === "maxRent" ? "decimal" : undefined} value={values[k] ?? ""} onChange={(e) => set(k, e.target.value)} />
          </label>
        ))}
      </div>
      {LIST_FIELDS.map(([k, label]) => {
        const list = splitList(values[k]);
        const next = (adding[k] ?? "").trim();
        return (
          <div key={k} className="crit-list">
            <div className="small ink medium">{label}</div>
            <div className="chips">
              {list.length ? (
                list.map((v) => (
                  <span key={v} className="chip removable">
                    {v}
                    <button type="button" className="x" aria-label={`Remove ${v}`} onClick={() => setList(k, list.filter((x) => x !== v))}>×</button>
                  </span>
                ))
              ) : (
                <span className="small">None</span>
              )}
            </div>
            <div className="crit-add">
              <label className="field">
                <span>Add to {label}</span>
                <input className="input" value={adding[k] ?? ""} placeholder="Type, then press Add" onChange={(e) => setAdding({ ...adding, [k]: e.target.value })} />
              </label>
              <button
                type="button"
                className="btn"
                disabled={!next}
                onClick={() => {
                  if (!list.includes(next)) setList(k, [...list, next]);
                  setAdding({ ...adding, [k]: "" });
                }}
              >
                Add
              </button>
            </div>
          </div>
        );
      })}
      <div className="crit-add">
        <label className="field">
          <span>New criteria field</span>
          <input className="input" value={newField} placeholder="Field name" onChange={(e) => setNewField(e.target.value)} />
        </label>
        <button
          type="button"
          className="btn"
          disabled={!newField.trim() || newField.trim() in values}
          onClick={() => {
            set(newField.trim(), "");
            setNewField("");
          }}
        >
          Add field
        </button>
      </div>
    </Section>
  );
}
