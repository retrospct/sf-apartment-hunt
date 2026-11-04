import { and, asc, desc, eq, isNotNull, isNull, max, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { callEntries, calls, imports, listingChanges, listings, settings, statuses, tasks } from "@/db/schema";
import { type CallListReport, syncCallList } from "./callList";
import { applyPlan, loadState, lockWrites } from "./apply";
import { parseCsv } from "./csv";
import { CLEAR_TOKEN, mapHeader, normalizeValue } from "./fields";
import { planMerge, type Plan } from "./merge";

export async function listListings() {
  return db.select().from(listings).where(isNull(listings.removedAt)).orderBy(desc(listings.updatedAt));
}

export async function listRemovedListings() {
  return db.select().from(listings).where(isNotNull(listings.removedAt)).orderBy(desc(listings.removedAt));
}

/**
 * Explicit soft delete (imports never delete). The listing keeps its link/title
 * identities, so re-importing old data that still contains it is ignored.
 */
export async function removeListing(id: string, reason: string | null, source: "manual" | "seed" = "manual") {
  return db.transaction(async (tx) => {
    await lockWrites(tx);
    const [row] = await tx
      .update(listings)
      .set({ removedAt: new Date(), removedReason: reason, updatedAt: new Date() })
      .where(and(eq(listings.id, id), isNull(listings.removedAt)))
      .returning({ id: listings.id });
    if (!row) return false;
    await tx.insert(listingChanges).values({ listingId: id, source, field: "_removed", newValue: reason });
    return true;
  });
}

export async function restoreListing(id: string) {
  return db.transaction(async (tx) => {
    await lockWrites(tx);
    const [row] = await tx
      .update(listings)
      .set({ removedAt: null, removedReason: null, updatedAt: new Date() })
      .where(and(eq(listings.id, id), isNotNull(listings.removedAt)))
      .returning({ id: listings.id });
    if (!row) return false;
    await tx.insert(listingChanges).values({ listingId: id, source: "manual", field: "_restored" });
    return true;
  });
}

export async function getListingWithHistory(id: string) {
  const [listing] = await db.select().from(listings).where(eq(listings.id, id));
  if (!listing) return null;
  const history = await db
    .select()
    .from(listingChanges)
    .where(eq(listingChanges.listingId, id))
    .orderBy(asc(listingChanges.changedAt), asc(listingChanges.id));
  return { listing, history };
}

/** Everything besides listings the page shows: stages, tasks, call sheet, criteria. */
export async function getBoard() {
  const [statusRows, taskRows, callRows, links, settingRows] = await Promise.all([
    db.select().from(statuses).orderBy(asc(statuses.position)),
    db.select().from(tasks).orderBy(asc(tasks.done), asc(tasks.due), asc(tasks.position)),
    db.select().from(calls).where(eq(calls.active, true)).orderBy(sql`${calls.position} asc nulls last`, asc(calls.id)),
    db.select().from(callEntries).orderBy(asc(callEntries.position)),
    db.select().from(settings),
  ]);
  return {
    statuses: statusRows,
    tasks: taskRows,
    calls: callRows.map((c) => ({ ...c, entries: links.filter((l) => l.callId === c.id) })),
    settings: Object.fromEntries(settingRows.map((s) => [s.key, s.value])) as Record<string, unknown>,
  };
}

export async function updateTask(id: number, patch: { done?: boolean; text?: string; due?: string | null }) {
  const [row] = await db.update(tasks).set({ ...patch, updatedAt: new Date() }).where(eq(tasks.id, id)).returning();
  return row ?? null;
}

export async function createTask(input: { text: string; due?: string | null; listingId?: string | null }) {
  const [row] = await db.insert(tasks).values(input).returning();
  return row;
}

export async function importCallList(csvText: string): Promise<CallListReport> {
  return db.transaction(async (tx) => {
    await lockWrites(tx);
    return syncCallList(tx, csvText);
  });
}

export async function saveCriteria(criteria: Record<string, string>) {
  await db
    .insert(settings)
    .values({ key: "criteria", value: criteria })
    .onConflictDoUpdate({ target: settings.key, set: { value: criteria, updatedAt: new Date() } });
}

export async function updateCall(id: number, patch: { done?: boolean }) {
  const [row] = await db.update(calls).set({ ...patch, updatedAt: new Date() }).where(eq(calls.id, id)).returning();
  return row ?? null;
}

/** Newest parseable `updatedAt` cell in a file, if it has that column. */
function fileUpdatedAt(rows: Record<string, string>[]): string | null {
  let newest: string | null = null;
  for (const row of rows) {
    for (const [header, raw] of Object.entries(row)) {
      const m = mapHeader(header);
      if (m.kind !== "system" || m.field !== "updatedAt" || !raw?.trim()) continue;
      const v = normalizeValue("datetime", raw);
      if (v && (!newest || v > newest)) newest = v;
    }
  }
  return newest;
}

export async function previewImport(filename: string, csvText: string) {
  const parsed = parseCsv(csvText);
  const plan = await db.transaction(async (tx) => planMerge(parsed.rows, await loadState(tx)));
  // Per-row timestamps miss edits that didn't bump updatedAt, so also compare whole files.
  const fileMax = fileUpdatedAt(parsed.rows);
  const [{ dbMax }] = await db.select({ dbMax: max(listings.sourceUpdatedAt) }).from(listings);
  const olderFile =
    fileMax && dbMax && fileMax < dbMax.toISOString() && plan.counts.update > 0
      ? `This file's newest updatedAt (${fileMax}) is older than data already imported (${dbMax.toISOString()}). Its ${plan.counts.update} updates may revert newer values; review each one.`
      : null;
  const [row] = await db
    .insert(imports)
    .values({ filename, rawCsv: csvText, planFingerprint: plan.fingerprint, summary: plan.counts })
    .returning({ id: imports.id });
  return { importId: row.id, headers: parsed.headers, parseErrors: parsed.errors, olderFile, plan };
}

export type CommitResult =
  | { ok: true; applied: number; plan: Plan }
  | { ok: false; reason: "not_found" | "already_committed" }
  | { ok: false; reason: "stale"; plan: Plan };

/**
 * Re-plans against the live DB under a write lock; if anything changed since
 * the preview, refuses and returns the fresh plan for re-review.
 */
export async function commitImport(importId: string): Promise<CommitResult> {
  return db.transaction(async (tx) => {
    await lockWrites(tx);
    const [imp] = await tx.select().from(imports).where(eq(imports.id, importId)).for("update");
    if (!imp) return { ok: false, reason: "not_found" } as const;
    if (imp.status === "committed") return { ok: false, reason: "already_committed" } as const;

    const plan = planMerge(parseCsv(imp.rawCsv).rows, await loadState(tx));
    if (plan.fingerprint !== imp.planFingerprint) {
      await tx.update(imports).set({ status: "stale" }).where(eq(imports.id, importId));
      return { ok: false, reason: "stale", plan } as const;
    }
    const touched = await applyPlan(tx, plan, { source: "csv", importId });
    await tx.update(imports).set({ status: "committed", committedAt: new Date() }).where(eq(imports.id, importId));
    return { ok: true, applied: touched.length, plan } as const;
  });
}

/**
 * Manual create (no id) or edit. Keys are field names (or `extra.<key>`);
 * an empty string clears the field, unlike CSV where blank means "no change".
 */
export async function saveManual(id: string | null, values: Record<string, string>) {
  const row: Record<string, string> = id ? { id } : {};
  for (const [k, v] of Object.entries(values)) {
    row[k.startsWith("extra.") ? k.slice(6) : k] = v.trim() === "" && id ? CLEAR_TOKEN : v;
  }
  return db.transaction(async (tx) => {
    await lockWrites(tx);
    const plan = planMerge([row], await loadState(tx), { trustIds: true });
    const result = plan.rows[0];
    if (id && result.action === "create") return { ok: false as const, message: "Listing not found", plan };
    if (result.action === "removed" || result.action === "error" || result.action === "conflict") {
      return { ok: false as const, message: result.message ?? "Invalid listing", plan };
    }
    await applyPlan(tx, plan, { source: "manual" });
    return { ok: true as const, listingId: result.listingId, plan };
  });
}
