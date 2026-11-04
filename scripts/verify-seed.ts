import { readFileSync } from "node:fs";
import path from "node:path";
import { db, pool } from "@/db/client";
import { callEntries, listings, tasks } from "@/db/schema";
import { fromColumn } from "@/lib/apply";
import { FIELDS, FIELD_NAMES, normalizeValue } from "@/lib/fields";

/** Field-by-field check that every value in listings.json made it into the DB. */
const file = path.resolve(process.argv[2] ?? path.join(process.env.DATA_DIR ?? "../../data", "listings.json"));
const source = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>[];
const rows = new Map((await db.select().from(listings)).map((r) => [r.id, r]));

let checked = 0;
const problems: string[] = [];
for (const src of source) {
  const id = String(src.id);
  const row = rows.get(id);
  if (!row) {
    problems.push(`${id}: missing`);
    continue;
  }
  for (const [key, raw] of Object.entries(src)) {
    if (key === "id" || raw === "" || raw === null) continue;
    checked++;
    const text = String(raw);
    if (key === "updatedAt" && row.removedAt) continue;
    if (key === "createdAt" || key === "updatedAt") {
      if (row[key].toISOString() !== new Date(text).toISOString()) problems.push(`${id}.${key}: ${text} vs ${row[key].toISOString()}`);
      continue;
    }
    const field = FIELD_NAMES.find((f) => f === key);
    const kind = field ? FIELDS[field].kind : null;
    // Text and URLs must survive byte-for-byte; typed fields compare by parsed value.
    const typed = !field ? undefined : kind === "text" || kind === "url" ? text : normalizeValue(FIELDS[field].kind, text);
    // Unparseable typed values are preserved verbatim under "<field> (raw)".
    const expected = typed ?? text;
    const actual = field && typed !== undefined ? fromColumn(row[field]) : row.extra[field ? `${key} (raw)` : key];
    if (expected !== actual) problems.push(`${id}.${key}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}
const unmapped = [...new Set(source.flatMap((s) => Object.keys(s)))].filter(
  (k) => k !== "id" && k !== "createdAt" && k !== "updatedAt" && !FIELD_NAMES.some((f) => f === k),
);

console.log({
  sourceRows: source.length,
  dbListings: rows.size,
  valuesChecked: checked,
  mismatches: problems.length,
  keptInExtra: unmapped,
  removed: [...rows.values()].filter((r) => r.removedAt).map((r) => `${r.id} ${r.title}`),
  pinned: [...rows.values()].filter((r) => r.pinned).length,
  rated: [...rows.values()].filter((r) => r.rating !== null).length,
  tasks: (await db.select().from(tasks)).length,
  callEntries: (await db.select().from(callEntries)).length,
});
for (const p of problems.slice(0, 20)) console.log("  ", p);
await pool.end();
process.exit(problems.length ? 1 : 0);
