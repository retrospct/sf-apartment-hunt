export type FieldKind = "text" | "int" | "money" | "float" | "date" | "datetime" | "bool" | "url";

/**
 * Canonical fields, named exactly as the original tracker's CSV/JSON export
 * columns. Aliases let hand-made CSVs ("Address", "Price", "Link") map in too.
 */
export const FIELDS = {
  title: { kind: "text", label: "Title", aliases: ["address", "street", "name", "listing"] },
  neighborhood: { kind: "text", label: "Neighborhood", aliases: ["hood", "area", "district"] },
  rent: { kind: "money", label: "Rent", aliases: ["price", "monthlyrent", "cost"] },
  beds: { kind: "text", label: "Beds", aliases: ["bed", "bedrooms", "br", "bd"] },
  baths: { kind: "float", label: "Baths", aliases: ["bath", "bathrooms", "ba"] },
  sqft: { kind: "int", label: "Sq ft", aliases: ["squarefeet", "size", "sf"] },
  available: { kind: "text", label: "Available", aliases: ["availability", "availabledate", "movein", "moveindate"] },
  url: { kind: "url", label: "Link", aliases: ["link", "listingurl", "listinglink"] },
  source: { kind: "text", label: "Source", aliases: ["site"] },
  contact: { kind: "text", label: "Contact", aliases: ["agent", "landlord", "broker", "phone", "email"] },
  dishwasher: { kind: "text", label: "Dishwasher", aliases: ["dw"] },
  dogs: { kind: "text", label: "Dogs OK", aliases: ["dog", "pets", "dogsok"] },
  wholeUnit: { kind: "text", label: "Whole unit", aliases: [] },
  wd: { kind: "text", label: "W/D", aliases: ["laundry", "washerdryer"] },
  parking: { kind: "text", label: "Parking", aliases: [] },
  dogRule: { kind: "text", label: "Dog rule", aliases: ["petpolicy", "dogpolicy"] },
  highlights: { kind: "text", label: "Highlights", aliases: ["pros"] },
  flag: { kind: "text", label: "Flag", aliases: ["cons", "concern", "redflag"] },
  status: { kind: "text", label: "Status", aliases: ["stage"] },
  tourAt: { kind: "datetime", label: "Tour", aliases: ["tour", "tourtime"] },
  nextAction: { kind: "text", label: "Next action", aliases: ["next", "todo"] },
  notes: { kind: "text", label: "Notes", aliases: ["note", "comments"] },
  photos: { kind: "text", label: "Photos", aliases: [] },
  thumb: { kind: "text", label: "Thumb", aliases: [] },
  gallery: { kind: "text", label: "Gallery", aliases: [] },
  photoLink: { kind: "text", label: "Photo link", aliases: [] },
  posted: { kind: "date", label: "Posted", aliases: ["posteddate", "listedon"] },
  pinned: { kind: "bool", label: "Pinned", aliases: ["pin", "shortlist"] },
  pinnedAt: { kind: "datetime", label: "Pinned at", aliases: [] },
  rating: { kind: "int", label: "Rating", aliases: ["stars", "score"] },
  replied: { kind: "text", label: "Replied", aliases: ["reply"] },
  repliedAt: { kind: "datetime", label: "Replied at", aliases: [] },
  statusAt: { kind: "datetime", label: "Status at", aliases: [] },
} as const satisfies Record<string, { kind: FieldKind; label: string; aliases: readonly string[] }>;

export type FieldName = keyof typeof FIELDS;
export const FIELD_NAMES = Object.keys(FIELDS) as FieldName[];

/** Header that carries the listing's stable tracker id (e.g. `sf01`). */
export const ID_HEADERS = ["id", "listingid", "trackerid"];
/** Header-level timestamps the app owns; honored only when a row creates a listing. */
export const SYSTEM_HEADERS = { createdat: "createdAt", updatedat: "updatedAt" } as const;
export type SystemField = (typeof SYSTEM_HEADERS)[keyof typeof SYSTEM_HEADERS];

/** A cell with exactly this value clears the field; blank cells never clear anything. */
export const CLEAR_TOKEN = "__clear__";

export function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

const aliasIndex = new Map<string, FieldName>();
for (const name of FIELD_NAMES) {
  aliasIndex.set(normalizeHeader(name), name);
  for (const alias of FIELDS[name].aliases) aliasIndex.set(normalizeHeader(alias), name);
}

export type HeaderMapping =
  | { kind: "id" }
  | { kind: "system"; field: SystemField }
  | { kind: "field"; field: FieldName }
  | { kind: "extra"; key: string };

export function mapHeader(header: string): HeaderMapping {
  const norm = normalizeHeader(header);
  if (ID_HEADERS.includes(norm)) return { kind: "id" };
  if (norm in SYSTEM_HEADERS) return { kind: "system", field: SYSTEM_HEADERS[norm as keyof typeof SYSTEM_HEADERS] };
  const field = aliasIndex.get(norm);
  if (field) return { kind: "field", field };
  return { kind: "extra", key: header.trim() };
}

/**
 * Canonical string form used for diffing and history. Returns `undefined`
 * when the raw value can't be parsed for a typed field.
 */
export function normalizeValue(kind: FieldKind, raw: string): string | undefined {
  const v = raw.trim();
  switch (kind) {
    case "text":
      return v;
    case "url":
      // Stored verbatim; canonicalUrl() is only used for matching and diffing.
      return canonicalUrl(v) ? v : undefined;
    case "money":
    case "int": {
      const n = Number(v.replace(/[$,\s]|\/mo(nth)?$/gi, ""));
      return Number.isFinite(n) ? String(Math.round(n)) : undefined;
    }
    case "float": {
      const n = Number(v);
      return Number.isFinite(n) ? String(n) : undefined;
    }
    case "date":
      return parseDate(v);
    case "datetime": {
      const t = Date.parse(v);
      return Number.isNaN(t) ? undefined : new Date(t).toISOString();
    }
    case "bool":
      if (/^(true|yes|y|1|x)$/i.test(v)) return "true";
      if (/^(false|no|n|0)$/i.test(v)) return "false";
      return undefined;
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

function parseDate(v: string): string | undefined {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(v);
  let y: number, m: number, d: number;
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (us) {
    [m, d, y] = [Number(us[1]), Number(us[2]), Number(us[3])];
    if (y < 100) y += 2000;
  } else return undefined;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return undefined;
  return dt.toISOString().slice(0, 10);
}

export function canonicalUrl(raw: string): string | null {
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (!u.hostname.includes(".")) return null;
    u.hash = "";
    for (const k of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|ref$)/i.test(k)) u.searchParams.delete(k);
    }
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, "");
    u.protocol = "https:";
    return u.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

const STREET_ABBREV: Record<string, string> = {
  street: "st", avenue: "ave", boulevard: "blvd", drive: "dr", place: "pl", terrace: "ter",
  court: "ct", lane: "ln", road: "rd", "san francisco": "", sf: "", ca: "", california: "",
};

/** Title/address key that survives "123 Main Street #4" vs "123 main st, apt 4". */
export function addressKey(address: string): string | null {
  let a = address.toLowerCase();
  let unit = "";
  const inline = /(?:#|\bapt\.?|\bunit)\s*([a-z0-9-]+)/.exec(a);
  if (inline) {
    unit = inline[1];
    a = a.replace(inline[0], " ");
  }
  a = a.replace(/[.,]/g, " ").replace(/\b\d{5}(-\d{4})?\b/g, " ");
  for (const [long, short] of Object.entries(STREET_ABBREV)) {
    a = a.replace(new RegExp(`\\b${long}\\b`, "g"), short);
  }
  a = a.replace(/\s+/g, " ").trim();
  if (!a) return null;
  return unit ? `${a}#${unit}` : a;
}
