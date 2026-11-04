import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, pool } from "@/db/client";
import { listingChanges, listingIdentities, listings, settings, statuses, tasks } from "@/db/schema";
import { applyPlan, loadState, lockWrites } from "@/lib/apply";
import { parseCriteriaCsv, syncCallList } from "@/lib/callList";
import { parseCsv } from "@/lib/csv";
import { addressKey, canonicalUrl } from "@/lib/fields";
import { planMerge } from "@/lib/merge";

/**
 * Loads the extracted tracker data. Idempotent: listings go through the same
 * merge path as CSV uploads, and side tables only insert what's missing, so
 * re-running never overwrites edits made in the app.
 *
 *   npm run db:seed                       # ../../data (the Project store)
 *   npm run db:seed -- path/to/listings.csv
 */
const arg = process.argv[2] ?? process.env.SEED_FILE;
const dataDir = path.resolve(process.env.DATA_DIR ?? "../../data");
const listingsFile = path.resolve(arg ?? path.join(dataDir, "listings.json"));
const tablesFile = path.join(path.dirname(listingsFile), "source/canvas-data-tables.json");
const callListFile = path.resolve(process.env.CALL_LIST_FILE ?? path.join(path.dirname(listingsFile), "source/justin-drive-call-list.csv"));
const criteriaFile = path.resolve(process.env.CRITERIA_FILE ?? path.join(path.dirname(listingsFile), "source/justin-drive-criteria.csv"));
const removalsFile = path.resolve(process.env.REMOVALS_FILE ?? path.join(dataDir, "seed/removals.json"));

if (!existsSync(listingsFile)) {
  console.error(`Seed file not found: ${listingsFile}`);
  process.exit(1);
}

function toRows(file: string): Record<string, string>[] {
  const text = readFileSync(file, "utf8");
  if (file.endsWith(".csv")) return parseCsv(text).rows;
  return (JSON.parse(text) as Record<string, unknown>[]).map((r) =>
    Object.fromEntries(
      Object.entries(r).map(([k, v]) => [k, v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v)]),
    ),
  );
}

interface CanvasTables {
  STATUSES?: { id: string; label: string }[];
  TASKS?: { text: string; due?: string; done?: boolean }[];
  CRITERIA?: unknown;
  CALL_Q?: unknown;
  CALLS_AT?: unknown;
  LAST_UPDATED?: unknown;
  PRE?: unknown;
}

const rows = toRows(listingsFile);
const tables: CanvasTables | null = existsSync(tablesFile) ? JSON.parse(readFileSync(tablesFile, "utf8")) : null;

const report = await db.transaction(async (tx) => {
  await lockWrites(tx);
  const plan = planMerge(rows, await loadState(tx));
  await applyPlan(tx, plan, { source: "seed" });
  const out: Record<string, unknown> = { listings: plan.counts };
  for (const r of plan.rows) {
    if (r.action === "error" || r.action === "conflict") console.warn(`  row ${r.row} ${r.action}: ${r.message}`);
    for (const w of r.warnings) console.warn(`  row ${r.row} warning: ${w}`);
  }
  if (!tables) return out;

  if (tables.STATUSES) {
    const res = await tx
      .insert(statuses)
      .values(tables.STATUSES.map((s, i) => ({ id: s.id, label: s.label, position: i })))
      .onConflictDoNothing()
      .returning();
    out.statuses = res.length;
  }

  // Criteria are editable in the app, so only seed them when absent.
  const criteria = existsSync(criteriaFile) ? parseCriteriaCsv(readFileSync(criteriaFile, "utf8")) : tables.CRITERIA;
  if (criteria) {
    const res = await tx.insert(settings).values({ key: "criteria", value: criteria }).onConflictDoNothing().returning();
    out.criteria = res.length ? `seeded from ${existsSync(criteriaFile) ? path.basename(criteriaFile) : "CRITERIA table"}` : "kept existing";
  }

  const docs = {
    callQuestions: tables.CALL_Q,
    legacyCallsUpdatedAt: tables.CALLS_AT,
    legacyLastUpdated: tables.LAST_UPDATED,
    urlPrefixes: tables.PRE,
  };
  const docRows = Object.entries(docs)
    .filter(([, v]) => v !== undefined)
    .map(([key, value]) => ({ key, value }));
  if (docRows.length) {
    await tx
      .insert(settings)
      .values(docRows)
      .onConflictDoUpdate({ target: settings.key, set: { value: sql`excluded.value`, updatedAt: new Date() } });
    out.settings = docRows.length;
  }

  if (tables.TASKS) {
    const existing = new Set((await tx.select({ text: tasks.text }).from(tasks)).map((t) => t.text));
    const fresh = tables.TASKS.map((t, i) => ({ text: t.text, due: t.due || null, done: !!t.done, position: i })).filter(
      (t) => !existing.has(t.text),
    );
    out.tasks = fresh.length ? (await tx.insert(tasks).values(fresh).returning()).length : 0;
  }

  // Justin's call-list export supersedes the old page's CALLS table.
  if (existsSync(callListFile)) {
    const r = await syncCallList(tx, readFileSync(callListFile, "utf8"));
    out.callList = { ...r, unmatched: r.unmatched.length };
    for (const u of r.unmatched) console.warn(`  call list row ${u.row} (${u.contact}): no listing for "${u.address}" ${u.url}; kept unlinked`);
  }

  // Explicit removals ($DATA_DIR/seed/removals.json), matched like imports: canonical link, else
  // normalized title. Never by positional id.
  if (existsSync(removalsFile)) {
    const removals = JSON.parse(readFileSync(removalsFile, "utf8")) as { url?: string; title?: string; reason?: string }[];
    const removed: string[] = [];
    for (const r of removals) {
      const ident = r.url
        ? { kind: "url" as const, value: canonicalUrl(r.url) }
        : { kind: "addr" as const, value: r.title ? addressKey(r.title) : null };
      const [hit] = ident.value
        ? await tx
            .select({ id: listingIdentities.listingId })
            .from(listingIdentities)
            .where(and(eq(listingIdentities.kind, ident.kind), eq(listingIdentities.value, ident.value)))
        : [];
      if (!hit) {
        console.warn(`  removal: no listing matching ${r.url ?? r.title}`);
        continue;
      }
      const [row] = await tx
        .update(listings)
        .set({ removedAt: new Date(), removedReason: r.reason ?? null, updatedAt: new Date() })
        .where(and(eq(listings.id, hit.id), isNull(listings.removedAt)))
        .returning({ id: listings.id });
      if (row) {
        await tx.insert(listingChanges).values({ listingId: row.id, source: "seed", field: "_removed", newValue: r.reason ?? null });
        removed.push(row.id);
      }
    }
    out.removed = removed;
  }
  return out;
});

console.log(`Seeded from ${listingsFile}:`, report);
await pool.end();
