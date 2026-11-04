import Papa from "papaparse";
import type { Listing } from "@/db/schema";
import { fromColumn } from "./apply";
import { FIELD_NAMES } from "./fields";

export interface ParsedCsv {
  headers: string[];
  rows: Record<string, string>[];
  errors: string[];
}

export function parseCsv(text: string): ParsedCsv {
  const result = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  return {
    headers: result.meta.fields ?? [],
    rows: result.data,
    errors: result.errors.map((e) => `Row ${(e.row ?? 0) + 1}: ${e.message}`),
  };
}

/** Same column names as the original tracker export; the `id` column pins each row on re-import. */
export function toCsv(rows: Listing[]): string {
  const extraKeys = [...new Set(rows.flatMap((r) => Object.keys(r.extra)))].sort();
  const header = ["id", ...FIELD_NAMES, "createdAt", "updatedAt", ...extraKeys];
  const data = rows.map((r) => [
    r.id,
    ...FIELD_NAMES.map((f) => fromColumn(r[f]) ?? ""),
    r.createdAt.toISOString(),
    r.updatedAt.toISOString(),
    ...extraKeys.map((k) => r.extra[k] ?? ""),
  ]);
  return Papa.unparse({ fields: header, data });
}
