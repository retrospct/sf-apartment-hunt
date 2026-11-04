import { eq, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { listingChanges, listingIdentities, listings, type Listing } from "@/db/schema";
import { FIELDS, FIELD_NAMES, type FieldKind, type FieldName } from "./fields";
import { emptyValues, type MergeState, type Plan } from "./merge";

type Source = "seed" | "csv" | "manual";
type ColumnValue = string | number | boolean | Date | null;

/** Serializes every writer so a preview fingerprint can't race a concurrent import. */
export async function lockWrites(tx: Tx) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('apartment-tracker-writes'))`);
}

/** Column value -> the canonical string form the planner diffs against. */
export function fromColumn(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function toColumn(field: FieldName, value: string | null): ColumnValue {
  if (value === null) return null;
  const kind: FieldKind = FIELDS[field].kind;
  switch (kind) {
    case "int":
    case "money":
    case "float":
      return Number(value);
    case "bool":
      return value === "true";
    case "datetime":
      return new Date(value);
    case "text":
    case "url":
    case "date":
      return value;
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

export async function loadState(tx: Tx): Promise<MergeState> {
  const rows = await tx.select().from(listings);
  const idents = await tx.select().from(listingIdentities);
  const state: MergeState = { listings: new Map(), identities: new Map() };
  for (const r of rows) {
    const values = emptyValues();
    for (const f of FIELD_NAMES) values[f] = fromColumn(r[f]);
    state.listings.set(r.id, {
      id: r.id,
      values,
      extra: r.extra,
      removedAt: r.removedAt?.toISOString() ?? null,
      sourceUpdatedAt: r.sourceUpdatedAt?.toISOString() ?? null,
    });
  }
  for (const i of idents) state.identities.set(`${i.kind}:${i.value}`, i.listingId);
  return state;
}

/** Applies creates/updates from a plan; conflicts and errors are skipped. Returns touched listing ids. */
export async function applyPlan(
  tx: Tx,
  plan: Plan,
  opts: { source: Source; importId?: string },
): Promise<string[]> {
  const touched: string[] = [];

  for (const row of plan.rows) {
    if ((row.action !== "create" && row.action !== "update") || !row.listingId) continue;
    const id = row.listingId;

    const typed: Partial<Record<FieldName, ColumnValue>> = {};
    const extraSet: Record<string, string> = {};
    const extraDel: string[] = [];
    for (const c of row.changes) {
      if (c.field.startsWith("extra.")) {
        const key = c.field.slice(6);
        if (c.to === null) extraDel.push(key);
        else extraSet[key] = c.to;
      } else {
        typed[c.field as FieldName] = toColumn(c.field as FieldName, c.to);
      }
    }

    if (row.action === "create") {
      const created = row.timestamps.createdAt ? new Date(row.timestamps.createdAt) : undefined;
      const updated = row.timestamps.updatedAt ? new Date(row.timestamps.updatedAt) : created;
      await tx.insert(listings).values({
        ...(typed as Partial<Listing>),
        id,
        extra: extraSet,
        ...(created && { createdAt: created }),
        ...(updated && { updatedAt: updated }),
        ...(row.timestamps.updatedAt && { sourceUpdatedAt: new Date(row.timestamps.updatedAt) }),
      });
    } else {
      let extraExpr = sql`${listings.extra} || ${JSON.stringify(extraSet)}::jsonb`;
      for (const key of extraDel) extraExpr = sql`(${extraExpr}) - ${key}`;
      // The planner already rejected rows older than sourceUpdatedAt, so this only moves forward.
      await tx
        .update(listings)
        .set({
          ...(typed as Partial<Listing>),
          extra: extraExpr,
          updatedAt: new Date(),
          ...(row.timestamps.updatedAt && { sourceUpdatedAt: new Date(row.timestamps.updatedAt) }),
        })
        .where(eq(listings.id, id));
    }

    if (row.identities.length) {
      await tx
        .insert(listingIdentities)
        .values(row.identities.map((i) => ({ ...i, listingId: id })))
        .onConflictDoNothing();
    }
    // A create is one `_created` entry holding the initial values, not one row per field.
    const entries =
      row.action === "create"
        ? [{ field: "_created", from: null, to: JSON.stringify(Object.fromEntries(row.changes.map((c) => [c.field, c.to]))) }]
        : row.changes;
    if (entries.length) {
      await tx.insert(listingChanges).values(
        entries.map((c) => ({
          listingId: id,
          importId: opts.importId ?? null,
          source: opts.source,
          field: c.field,
          oldValue: c.from,
          newValue: c.to,
        })),
      );
    }
    touched.push(id);
  }
  return touched;
}
