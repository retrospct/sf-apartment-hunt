import { eq, notInArray } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { callEntries, calls, listingIdentities } from "@/db/schema";
import { parseCsv } from "./csv";
import { addressKey, canonicalUrl } from "./fields";

/** Columns of Justin's call-list export, one row per listing to ask a contact about. */
type CallRow = Record<
  "call" | "contact" | "phone" | "address" | "unit" | "rent" | "beds" | "status" | "note" | "pinned" | "matterport" | "url" | "listing",
  string
>;

export interface CallListReport {
  groups: number;
  entries: number;
  matchedByUrl: number;
  matchedByAddress: number;
  /** Rows kept with no listing link; shown as "not in tracker" on the call sheet. */
  unmatched: { row: number; contact: string; address: string; url: string }[];
  deactivatedGroups: number;
}

const groupKey = (r: CallRow) => `${r.call.trim()}|${r.contact.trim().toLowerCase().replace(/\s+/g, " ")}`;

function toTel(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

/**
 * Replaces the call sheet with a call-list CSV. The file is a snapshot:
 * contacts are upserted by key (keeping their "done" checkmark), their entries
 * are rewritten, and contacts missing from the file are deactivated, not deleted.
 * Listings themselves are never changed; entries only link to them, matched
 * by canonical URL, then by address + unit, then by the `listing` label.
 */
export async function syncCallList(tx: Tx, csvText: string): Promise<CallListReport> {
  const rows = parseCsv(csvText).rows as CallRow[];
  const idents = await tx.select().from(listingIdentities);
  const index = new Map(idents.map((i) => [`${i.kind}:${i.value}`, i.listingId]));
  const report: CallListReport = { groups: 0, entries: 0, matchedByUrl: 0, matchedByAddress: 0, unmatched: [], deactivatedGroups: 0 };

  const groups = new Map<string, { row: CallRow; entries: { row: CallRow; n: number }[] }>();
  rows.forEach((row, i) => {
    const key = groupKey(row);
    if (!groups.has(key)) groups.set(key, { row, entries: [] });
    groups.get(key)!.entries.push({ row, n: i + 1 });
  });

  const keptIds: number[] = [];
  for (const [key, group] of groups) {
    const g = group.row;
    const position = /^\d+$/.test(g.call.trim()) ? Number(g.call.trim()) : null;
    const fields = {
      key,
      position,
      callLabel: g.call.trim() || null,
      who: g.contact.trim(),
      phone: g.phone.trim() || null,
      tel: toTel(g.phone),
      active: true,
      updatedAt: new Date(),
    };
    const [call] = await tx
      .insert(calls)
      .values(fields)
      .onConflictDoUpdate({ target: calls.key, set: fields })
      .returning({ id: calls.id });
    keptIds.push(call.id);
    report.groups++;

    await tx.delete(callEntries).where(eq(callEntries.callId, call.id));
    const values = group.entries.map(({ row, n }, position) => {
      const url = row.url?.trim() ?? "";
      const canonical = url ? canonicalUrl(url) : null;
      const addr = addressKey(`${row.address ?? ""} ${row.unit ?? ""}`.trim());
      const label = row.listing?.trim() ? addressKey(row.listing) : null;
      let listingId = canonical ? index.get(`url:${canonical}`) : undefined;
      let matchedBy: "url" | "address" | null = listingId ? "url" : null;
      if (!listingId) {
        listingId = (addr && index.get(`addr:${addr}`)) || (label && index.get(`addr:${label}`)) || undefined;
        if (listingId) matchedBy = "address";
      }
      if (matchedBy === "url") report.matchedByUrl++;
      else if (matchedBy === "address") report.matchedByAddress++;
      else report.unmatched.push({ row: n, contact: row.contact, address: `${row.address} ${row.unit}`.trim(), url });
      const text = (v: string | undefined) => v?.trim() || null;
      return {
        callId: call.id,
        listingId: listingId ?? null,
        matchedBy,
        position,
        address: text(row.address),
        unit: text(row.unit),
        rent: text(row.rent),
        beds: text(row.beds),
        status: text(row.status),
        note: text(row.note),
        pinned: text(row.pinned),
        matterport: text(row.matterport),
        url: text(row.url),
        listingLabel: text(row.listing),
        raw: row,
      };
    });
    if (values.length) await tx.insert(callEntries).values(values);
    report.entries += values.length;
  }

  if (keptIds.length) {
    const gone = await tx
      .update(calls)
      .set({ active: false, updatedAt: new Date() })
      .where(notInArray(calls.id, keptIds))
      .returning({ id: calls.id });
    report.deactivatedGroups = gone.length;
  }
  return report;
}

/** `field,value` CSV -> criteria document. Values stay verbatim strings so they're editable as text. */
export function parseCriteriaCsv(csvText: string): Record<string, string> {
  return Object.fromEntries(
    parseCsv(csvText)
      .rows.filter((r) => r.field?.trim())
      .map((r) => [r.field.trim(), (r.value ?? "").trim()]),
  );
}

