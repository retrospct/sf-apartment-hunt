import { createHash } from "node:crypto";
import {
  CLEAR_TOKEN,
  FIELDS,
  FIELD_NAMES,
  type FieldName,
  type SystemField,
  addressKey,
  canonicalUrl,
  mapHeader,
  normalizeValue,
} from "./fields";

export type IdentityKind = "url" | "addr";
export interface Identity {
  kind: IdentityKind;
  value: string;
}

export interface ListingSnapshot {
  id: string;
  values: Record<FieldName, string | null>;
  extra: Record<string, string>;
  /** Set when the listing was explicitly removed; matching rows are ignored. */
  removedAt?: string | null;
  /** Newest source `updatedAt` imported for this listing (ISO). */
  sourceUpdatedAt?: string | null;
}

export interface MergeState {
  listings: Map<string, ListingSnapshot>;
  /** `${kind}:${value}` -> listing id */
  identities: Map<string, string>;
}

export interface FieldChange {
  /** A field name as in the CSV (`rent`), or `extra.<header>`. */
  field: string;
  from: string | null;
  to: string | null;
}

/**
 * `removed`: the row matches a listing that was explicitly removed, so it's ignored.
 * `stale`: the row's `updatedAt` is older than data already imported for that listing.
 */
export type PlanAction = "create" | "update" | "unchanged" | "stale" | "removed" | "conflict" | "error";

export interface PlanRow {
  /** 1-based data row number (header row excluded). */
  row: number;
  action: PlanAction;
  listingId: string | null;
  label: string;
  changes: FieldChange[];
  identities: Identity[];
  /** createdAt/updatedAt from the file; createdAt only applies on create, updatedAt feeds the stale check. */
  timestamps: Partial<Record<SystemField, string>>;
  warnings: string[];
  message?: string;
}

export interface Plan {
  rows: PlanRow[];
  counts: Record<PlanAction, number>;
  fingerprint: string;
}

const LISTING_ID = /^[A-Za-z0-9_-]{1,64}$/;
const identityKey = (i: Identity) => `${i.kind}:${i.value}`;

export function emptyValues(): Record<FieldName, string | null> {
  return Object.fromEntries(FIELD_NAMES.map((f) => [f, null])) as Record<FieldName, string | null>;
}

/**
 * Next `sfNN` id after the highest seen, continuing the original tracker's
 * numbering. Never fills gaps: a gap may be a deleted listing an old CSV still names.
 */
function idAllocator(taken: Iterable<string>) {
  const used = new Set<string>();
  let n = 0;
  const reserve = (id: string) => {
    used.add(id);
    n = Math.max(n, Number(/^sf(\d+)$/.exec(id)?.[1] ?? 0));
  };
  for (const id of taken) reserve(id);
  return {
    reserve,
    next: () => {
      let id: string;
      do id = `sf${String(++n).padStart(2, "0")}`;
      while (used.has(id));
      reserve(id);
      return id;
    },
  };
}

/**
 * Turns uploaded rows into a merge plan against the current state.
 *
 * Identity: canonical URL first, then normalized title (only when the row's
 * link doesn't contradict the listing's link), then the `id` column only for
 * rows with neither. CSV ids are positional in the old tracker, so a reused
 * id with a different link becomes a new listing. Unknown ids are kept for
 * new listings when free.
 *
 * Values: blank cells never erase data; `__clear__` explicitly clears;
 * listings missing from the file are never touched or deleted.
 *
 * `trustIds` is for in-app edits, where the id is authoritative.
 */
export function planMerge(
  rows: Record<string, string>[],
  state: MergeState,
  opts: { trustIds?: boolean } = {},
): Plan {
  const listings = new Map(
    [...state.listings].map(([id, s]) => [id, { ...s, values: { ...s.values }, extra: { ...s.extra } }]),
  );
  const index = new Map(state.identities);
  const ids = idAllocator(listings.keys());
  const out: PlanRow[] = [];

  rows.forEach((cells, i) => {
    const rowNum = i + 1;
    const warnings: string[] = [];
    const timestamps: PlanRow["timestamps"] = {};
    let explicitId: string | null = null;
    const set = new Map<string, string | null>();

    for (const [header, rawCell] of Object.entries(cells)) {
      const raw = (rawCell ?? "").trim();
      if (raw === "") continue;
      const mapping = mapHeader(header);
      const clear = raw === CLEAR_TOKEN;
      switch (mapping.kind) {
        case "id":
          explicitId = raw;
          break;
        case "system": {
          const norm = normalizeValue("datetime", raw);
          if (norm) timestamps[mapping.field] = norm;
          break;
        }
        case "field": {
          if (clear) {
            set.set(mapping.field, null);
            break;
          }
          const norm = normalizeValue(FIELDS[mapping.field].kind, raw);
          if (norm === undefined) {
            // Suffix keeps the raw column distinct from the typed one on re-export.
            const key = `${header.trim()} (raw)`;
            warnings.push(`"${header}" value "${raw}" isn't a valid ${FIELDS[mapping.field].kind}; kept as text in "${key}"`);
            set.set(`extra.${key}`, raw);
          } else {
            set.set(mapping.field, norm);
          }
          break;
        }
        case "extra":
          set.set(`extra.${mapping.key}`, clear ? null : raw);
          break;
        default: {
          const exhaustive: never = mapping;
          throw new Error(`unhandled header mapping ${JSON.stringify(exhaustive)}`);
        }
      }
    }

    if (explicitId !== null && !LISTING_ID.test(explicitId)) {
      out.push(errorRow(rowNum, `Invalid listing id "${explicitId}" (letters, digits, - and _ only)`, warnings));
      return;
    }

    const canonical = set.get("url") ? canonicalUrl(set.get("url")!) : null;
    const urlIdent = canonical ? { kind: "url" as const, value: canonical } : null;
    const titleKey = set.get("title") ? addressKey(set.get("title")!) : null;
    const addrIdent = titleKey ? { kind: "addr" as const, value: titleKey } : null;
    const byUrl = urlIdent ? index.get(identityKey(urlIdent)) : undefined;
    const byTitle = addrIdent ? index.get(identityKey(addrIdent)) : undefined;
    const hasUrl = (id: string) => !!listings.get(id)?.values.url;

    let target: string | undefined;
    if (opts.trustIds && explicitId && listings.has(explicitId)) {
      // In-app edits address a listing by id; a link owned by another listing is a real clash.
      if (byUrl && byUrl !== explicitId) {
        out.push({
          row: rowNum,
          action: "conflict",
          listingId: explicitId,
          label: labelFor(set, listings.get(explicitId)),
          changes: [],
          identities: [],
          timestamps,
          warnings,
          message: `That link already belongs to ${byUrl}`,
        });
        return;
      }
      target = explicitId;
    } else if (byUrl) {
      target = byUrl;
      if (byTitle && byTitle !== byUrl) warnings.push(`Title also matches ${byTitle}; matched ${byUrl} by link`);
    } else if (byTitle && !(urlIdent && hasUrl(byTitle))) {
      // Title is only a fallback: a row whose link differs from the listing's link is another listing.
      target = byTitle;
    } else if (byTitle) {
      warnings.push(`Same title as ${byTitle} but a different link; added as a separate listing`);
    } else if (!urlIdent && !addrIdent && explicitId && listings.has(explicitId)) {
      // CSV ids are positional in the old tracker, so they only identify id-only rows.
      target = explicitId;
    }

    let action: PlanAction = "update";
    if (!target) {
      if (!urlIdent && !addrIdent) {
        out.push(errorRow(rowNum, explicitId ? `No link or title, and id "${explicitId}" isn't a known listing` : "Row has no link or title, so it can't be identified", warnings));
        return;
      }
      if (explicitId && !listings.has(explicitId)) {
        target = explicitId;
      } else {
        target = ids.next();
        if (explicitId) warnings.push(`CSV id "${explicitId}" already belongs to a different listing; new listing is ${target}`);
      }
      ids.reserve(target);
      action = "create";
      listings.set(target, { id: target, values: emptyValues(), extra: {} });
    }
    const snap = listings.get(target)!;
    if (snap.removedAt) {
      out.push({
        row: rowNum,
        action: "removed",
        listingId: target,
        label: labelFor(set, snap),
        changes: [],
        identities: [],
        timestamps: {},
        warnings,
        message: `${target} was removed on ${snap.removedAt.slice(0, 10)}; row ignored (restore it to edit)`,
      });
      return;
    }
    const rowUpdated = timestamps.updatedAt;
    if (action === "update" && rowUpdated && snap.sourceUpdatedAt && rowUpdated < snap.sourceUpdatedAt) {
      out.push({
        row: rowNum,
        action: "stale",
        listingId: target,
        label: labelFor(set, snap),
        changes: [],
        identities: [],
        timestamps: {},
        warnings,
        message: `Row updatedAt ${rowUpdated} is older than ${snap.sourceUpdatedAt} already imported; skipped`,
      });
      return;
    }
    if (rowUpdated && (!snap.sourceUpdatedAt || rowUpdated > snap.sourceUpdatedAt)) snap.sourceUpdatedAt = rowUpdated;

    // Reformatting the same title ("Street #4" vs "St, Apt 4") isn't a change.
    const sameTitle =
      action === "update" && snap.values.title !== null && titleKey !== null && addressKey(snap.values.title) === titleKey;

    const changes: FieldChange[] = [];
    for (const [field, to] of set) {
      const isExtra = field.startsWith("extra.");
      const from = isExtra ? (snap.extra[field.slice(6)] ?? null) : snap.values[field as FieldName];
      if (from === to || (sameTitle && field === "title")) continue;
      if (field === "url" && from && to && canonicalUrl(from) === canonicalUrl(to)) continue;
      changes.push({ field, from, to });
      if (!isExtra) snap.values[field as FieldName] = to;
      else if (to === null) delete snap.extra[field.slice(6)];
      else snap.extra[field.slice(6)] = to;
    }

    const identities = [urlIdent, addrIdent].filter(
      (x): x is NonNullable<typeof x> => x !== null && !index.has(identityKey(x)),
    );
    for (const ident of identities) index.set(identityKey(ident), target);
    if (action === "update" && changes.length === 0) action = "unchanged";

    out.push({
      row: rowNum,
      action,
      listingId: target,
      label: labelFor(set, snap),
      changes,
      identities,
      timestamps: action === "create" ? timestamps : { updatedAt: timestamps.updatedAt },
      warnings,
    });
  });

  const counts: Record<PlanAction, number> = { create: 0, update: 0, unchanged: 0, stale: 0, removed: 0, conflict: 0, error: 0 };
  for (const r of out) counts[r.action]++;
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(out.map((r) => [r.action, r.listingId, r.changes, r.identities])))
    .digest("hex");
  return { rows: out, counts, fingerprint };
}

function errorRow(row: number, message: string, warnings: string[]): PlanRow {
  return { row, action: "error", listingId: null, label: `Row ${row}`, changes: [], identities: [], timestamps: {}, warnings, message };
}

function labelFor(set: Map<string, string | null>, snap: ListingSnapshot | undefined): string {
  return (set.get("title") ?? snap?.values.title) || (set.get("url") ?? snap?.values.url) || "(untitled)";
}
