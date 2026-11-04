import {
  bigserial,
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const listings = pgTable("listings", {
  /** Stable tracker id carried by every CSV (`sf01`, ...). New listings get the next `sfNN`. */
  id: text("id").primaryKey(),
  title: text("title"),
  neighborhood: text("neighborhood"),
  rent: integer("rent"),
  beds: text("beds"),
  baths: doublePrecision("baths"),
  sqft: integer("sqft"),
  available: text("available"),
  url: text("url"),
  source: text("source"),
  contact: text("contact"),
  dishwasher: text("dishwasher"),
  dogs: text("dogs"),
  wholeUnit: text("whole_unit"),
  wd: text("wd"),
  parking: text("parking"),
  dogRule: text("dog_rule"),
  highlights: text("highlights"),
  flag: text("flag"),
  status: text("status"),
  tourAt: ts("tour_at"),
  nextAction: text("next_action"),
  notes: text("notes"),
  photos: text("photos"),
  thumb: text("thumb"),
  gallery: text("gallery"),
  photoLink: text("photo_link"),
  posted: date("posted", { mode: "string" }),
  pinned: boolean("pinned"),
  pinnedAt: ts("pinned_at"),
  rating: smallint("rating"),
  replied: text("replied"),
  repliedAt: ts("replied_at"),
  statusAt: ts("status_at"),
  /** Columns with no typed home, keyed by their original CSV header. Never dropped. */
  extra: jsonb("extra").$type<Record<string, string>>().notNull().default({}),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  /** Newest `updatedAt` seen in an imported row; older rows are skipped as stale. */
  sourceUpdatedAt: ts("source_updated_at"),
  /**
   * Soft delete. Removed listings are hidden, excluded from exports, and keep
   * their identities so a later import containing their link is ignored.
   */
  removedAt: ts("removed_at"),
  removedReason: text("removed_reason"),
});

/**
 * Secondary ways a CSV row can point at a listing besides its id. Old
 * URLs/titles stay here after edits so older CSVs keep matching.
 */
export const listingIdentities = pgTable(
  "listing_identities",
  {
    kind: text("kind", { enum: ["url", "addr"] }).notNull(),
    value: text("value").notNull(),
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade", onUpdate: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.kind, t.value] }), index("listing_identities_listing_idx").on(t.listingId)],
);

export const imports = pgTable("imports", {
  id: uuid("id").primaryKey().defaultRandom(),
  filename: text("filename").notNull(),
  status: text("status", { enum: ["previewed", "committed", "stale"] }).notNull().default("previewed"),
  rawCsv: text("raw_csv").notNull(),
  /** Hash of the preview plan; commit refuses if the DB changed in between. */
  planFingerprint: text("plan_fingerprint").notNull(),
  summary: jsonb("summary").$type<Record<string, number>>().notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  committedAt: ts("committed_at"),
});

export const listingChanges = pgTable(
  "listing_changes",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade", onUpdate: "cascade" }),
    importId: uuid("import_id").references(() => imports.id, { onDelete: "set null" }),
    source: text("source", { enum: ["seed", "csv", "manual"] }).notNull(),
    /** Field name as in the CSV (`rent`, `pinned`), `extra.<header>`, or `_created`/`_removed`/`_restored`. */
    field: text("field").notNull(),
    oldValue: text("old_value"),
    newValue: text("new_value"),
    changedAt: ts("changed_at").notNull().defaultNow(),
  },
  (t) => [index("listing_changes_listing_idx").on(t.listingId, t.changedAt)],
);

/** Pipeline stages (New, Contacted, Tour booked, ...). `listings.status` holds the id. */
export const statuses = pgTable("statuses", {
  id: text("id").primaryKey(),
  label: text("label").notNull(),
  position: integer("position").notNull(),
});

export const tasks = pgTable("tasks", {
  id: serial("id").primaryKey(),
  text: text("text").notNull(),
  due: date("due", { mode: "string" }),
  done: boolean("done").notNull().default(false),
  listingId: text("listing_id").references(() => listings.id, { onDelete: "set null", onUpdate: "cascade" }),
  position: integer("position").notNull().default(0),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/**
 * Call groups: one contact (landlord, agency, agent) to reach, covering one or
 * more listings. Synced from Justin's call-list CSV; keyed by order + contact.
 */
export const calls = pgTable("calls", {
  id: serial("id").primaryKey(),
  /** `${call}|${contact}` normalized; stable across call-list re-imports. */
  key: text("key").notNull().unique(),
  /** Numeric call order (1 = call first); null for "–" (no phone / message only). */
  position: integer("position"),
  /** The `call` cell verbatim ("1", "–"). */
  callLabel: text("call_label"),
  who: text("who").notNull(),
  /** The `phone` cell verbatim (may be "Message via listing"). */
  phone: text("phone"),
  /** Dialable E.164 derived from `phone`, when it is a phone number. */
  tel: text("tel"),
  done: boolean("done").notNull().default(false),
  /** False once a newer call list no longer contains this contact. */
  active: boolean("active").notNull().default(true),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/**
 * One call-list row: a listing to ask this contact about. `listingId` is null
 * when the row matches no tracker listing; the row's own data is kept verbatim.
 */
export const callEntries = pgTable(
  "call_entries",
  {
    id: serial("id").primaryKey(),
    callId: integer("call_id")
      .notNull()
      .references(() => calls.id, { onDelete: "cascade" }),
    listingId: text("listing_id").references(() => listings.id, { onDelete: "set null", onUpdate: "cascade" }),
    matchedBy: text("matched_by", { enum: ["url", "address"] }),
    position: integer("position").notNull(),
    address: text("address"),
    unit: text("unit"),
    rent: text("rent"),
    beds: text("beds"),
    status: text("status"),
    note: text("note"),
    pinned: text("pinned"),
    matterport: text("matterport"),
    url: text("url"),
    listingLabel: text("listing_label"),
    /** The CSV row verbatim, so columns without a home yet aren't lost. */
    raw: jsonb("raw").$type<Record<string, string>>().notNull().default({}),
  },
  (t) => [index("call_entries_call_idx").on(t.callId), index("call_entries_listing_idx").on(t.listingId)],
);

/** Singleton documents: `criteria` (editable), call questions, URL prefixes, legacy metadata. */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export type Listing = typeof listings.$inferSelect;
export type ListingChange = typeof listingChanges.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type Call = typeof calls.$inferSelect;
export type CallEntry = typeof callEntries.$inferSelect;
export type Status = typeof statuses.$inferSelect;
