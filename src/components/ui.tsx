"use client";

import { type CSSProperties, type ReactNode, useState } from "react";
import type { Status as StatusRow } from "@/db/schema";
import { type ListingDTO, imageUrl } from "./types";

export type Tone = "neutral" | "success" | "warning" | "danger" | "accent";

export function Section({
  heading,
  actions,
  collapsible = false,
  defaultOpen = false,
  children,
}: {
  heading: string;
  actions?: ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const shown = !collapsible || open;
  return (
    <section>
      <div className="section-head">
        <h2>
          {collapsible ? (
            <button type="button" className="fold" aria-expanded={open} onClick={() => setOpen(!open)}>
              <svg width="16" height="16" viewBox="-2 -2 16 16" aria-hidden>
                <path d="M2.5 4.25 6 7.75 9.5 4.25" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>{heading}</span>
            </button>
          ) : (
            heading
          )}
        </h2>
        {actions && <div className="section-actions">{actions}</div>}
      </div>
      {shown && <div className={collapsible ? "fold-body stack" : "stack"}>{children}</div>}
    </section>
  );
}

export function Status({ tone = "neutral", children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span className={`status ${tone === "neutral" ? "" : tone}`} title={title}>
      {children}
    </span>
  );
}

/** Ink of a pipeline stage in selects: closed stages fade, leased is green, new is blue, the rest are in progress. */
export function statusInk(status: string | null): string {
  switch (status) {
    case "gone":
    case "passed":
      return "var(--text-tertiary)";
    case "won":
      return "var(--text-success)";
    case "new":
      return "var(--text-accent)";
    default:
      return "var(--text-warning)";
  }
}

/** Status bar / legend colors (the original's dataviz mapping). */
export const STATUS_COLOR: Record<string, string> = {
  new: "var(--viz-1)",
  contacted: "var(--viz-2)",
  tour: "var(--viz-3)",
  toured: "var(--viz-seq-4)",
  applied: "var(--viz-2)",
  won: "var(--text-success)",
  passed: "var(--viz-rest)",
  gone: "var(--viz-other)",
};

export function StatusSelect({
  value,
  statuses,
  onChange,
  label,
  plain = false,
}: {
  value: string | null;
  statuses: StatusRow[];
  onChange: (v: string) => void;
  label: string;
  plain?: boolean;
}) {
  const known = statuses.some((s) => s.id === value);
  return (
    <select
      aria-label={label}
      className={`status-select ${plain ? "plain" : ""}`}
      style={{ "--ink": statusInk(value) } as CSSProperties}
      value={value ?? ""}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => onChange(e.target.value)}
    >
      {!value && <option value="">—</option>}
      {statuses.map((s) => (
        <option key={s.id} value={s.id}>{s.label}</option>
      ))}
      {value && !known && <option value={value}>{value}</option>}
    </select>
  );
}

export function Stars({ value, label, onRate }: { value: number | null; label: string; onRate: (n: number) => void }) {
  const r = value ?? 0;
  return (
    <div className="stars" role="group" aria-label={`Rating for ${label}`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" className={r >= n ? "on" : ""} aria-label={`${n} star${n > 1 ? "s" : ""}`} title={`${n} of 5`} onClick={() => onRate(n)}>
          {r >= n ? "★" : "☆"}
        </button>
      ))}
    </div>
  );
}

const AMEN_PATHS = {
  Dishwasher: "M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM4 8h16M12 11.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z",
  Dogs: "M12 12c-3 0-5.5 3.2-5.5 5.6c0 1.7 1.4 2.4 2.8 2.4c1.1 0 1.8-.6 2.7-.6s1.6.6 2.7.6c1.4 0 2.8-.7 2.8-2.4c0-2.4-2.5-5.6-5.5-5.6zM5 8.2a1.9 2.4 0 1 0 3.8 0a1.9 2.4 0 1 0-3.8 0zM15.2 8.2a1.9 2.4 0 1 0 3.8 0a1.9 2.4 0 1 0-3.8 0zM8.6 4.6a1.9 2.4 0 1 0 3.8 0a1.9 2.4 0 1 0-3.8 0zM11.6 4.6a1.9 2.4 0 1 0 3.8 0a1.9 2.4 0 1 0-3.8 0z",
  "Whole unit": "M3 11L12 3l9 8v10h-6v-6h-6v6H3z",
} as const;

function Amenity({ name, value }: { name: keyof typeof AMEN_PATHS; value: string | null }) {
  const v = value === "yes" || value === "no" ? value : "unknown";
  const on = v === "yes";
  const label = `${name}: ${v === "unknown" ? "not confirmed" : v}`;
  const solid = on && name !== "Dishwasher";
  return (
    <span className={v} title={label} aria-label={label} role="img">
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
        <path
          d={AMEN_PATHS[name]}
          fill={on ? "#fff" : "none"}
          fillRule="evenodd"
          stroke={on ? (name === "Dishwasher" ? "var(--text-success)" : "#fff") : "currentColor"}
          strokeWidth={solid ? 0 : 1.6}
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function Amenities({ listing }: { listing: ListingDTO }) {
  return (
    <div className="amen">
      <Amenity name="Dishwasher" value={listing.dishwasher} />
      <Amenity name="Dogs" value={listing.dogs} />
      <Amenity name="Whole unit" value={listing.wholeUnit} />
    </div>
  );
}

export const galleryOf = (l: ListingDTO) =>
  [...new Set((l.gallery || l.thumb || "").split(" | ").map(imageUrl).filter((u): u is string => !!u))];

export const googleUrl = (title: string) =>
  `https://www.google.com/search?q=${encodeURIComponent(title.replace(/\s*\([^)]*\)/g, "") + " San Francisco, CA")}`;

/** `11/4` from an ISO date or timestamp, in Pacific time. */
export function md(iso: string | null): string {
  if (!iso) return "?";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00-08:00`) : new Date(iso);
  return d.toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "numeric", day: "numeric" });
}

export function fmtPT(iso: string | number | null): string {
  if (!iso) return "time not recorded";
  return (
    new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) +
    " PT"
  );
}

export const isActive = (l: ListingDTO) => l.status !== "gone" && l.status !== "passed";

export const TWO_BR_MAX_RENT = 5000;
export const budgetOf = (l: ListingDTO, maxRent: number) => (l.beds === "2" ? TWO_BR_MAX_RENT : maxRent);

const ynScore = (v: string | null, yes: number, unknown: number, no: number) => (v === "yes" ? yes : v === "no" ? no : unknown);

/** The original "Best fit" ranking: must-haves dominate, then dishwasher, top picks, budget, and fewer flags. */
export function fitScore(l: ListingDTO, maxRent: number): number {
  let s = ynScore(l.dogs, 3, 1, -6) + ynScore(l.wholeUnit, 3, 1, -6) + ynScore(l.dishwasher, 2, 1, 0);
  if (l.highlights?.includes("Top pick")) s += 10;
  if (l.rent !== null && l.rent <= budgetOf(l, maxRent)) s += 2;
  if (l.flag) s -= l.flag.split(";").length * 0.5;
  return s;
}
