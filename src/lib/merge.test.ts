import assert from "node:assert/strict";
import { test } from "node:test";
import { addressKey, canonicalUrl, normalizeValue } from "./fields";
import { emptyValues, planMerge, type MergeState } from "./merge";

function stateWith(...rows: { id: string; title?: string; url?: string; rent?: string }[]): MergeState {
  const state: MergeState = { listings: new Map(), identities: new Map() };
  for (const r of rows) {
    const values = { ...emptyValues(), title: r.title ?? null, url: r.url ?? null, rent: r.rent ?? null };
    state.listings.set(r.id, { id: r.id, values, extra: {} });
    if (r.url) state.identities.set(`url:${canonicalUrl(r.url)}`, r.id);
    if (r.title) state.identities.set(`addr:${addressKey(r.title)}`, r.id);
  }
  return state;
}

test("normalizes title variants to one key", () => {
  assert.equal(addressKey("123 Main Street #4, San Francisco, CA 94110"), addressKey("123 main st apt 4"));
});

test("canonical URL drops tracking params, www, and trailing slash", () => {
  assert.equal(canonicalUrl("http://www.Zillow.com/homes/1/?utm_source=x#top"), "https://zillow.com/homes/1");
});

test("datetimes compare by instant regardless of offset", () => {
  assert.equal(normalizeValue("datetime", "2026-11-03T19:47:00-08:00"), normalizeValue("datetime", "2026-11-04T03:47:00.000Z"));
});

test("original-export rows keep their id; new rows without id get the next sfNN", () => {
  const plan = planMerge(
    [
      { id: "sf07", title: "10 Oak St", rent: "3100", pinned: "true", createdAt: "2026-11-01T18:00:00.000Z" },
      { Address: "22 Elm St", Price: "$2,900" },
    ],
    stateWith({ id: "sf05", title: "1 Pine St" }),
  );
  assert.deepEqual(plan.rows.map((r) => [r.action, r.listingId]), [["create", "sf07"], ["create", "sf08"]]);
  assert.equal(plan.rows[0].timestamps.createdAt, "2026-11-01T18:00:00.000Z");
  assert.ok(plan.rows[0].changes.some((c) => c.field === "pinned" && c.to === "true"));
});

test("repeated rows in the same file merge into one listing", () => {
  const plan = planMerge([{ title: "10 Oak St", rent: "3100" }, { title: "10 Oak Street", notes: "nice light" }], stateWith());
  assert.deepEqual(plan.rows.map((r) => r.action), ["create", "update"]);
  assert.equal(plan.rows[0].listingId, plan.rows[1].listingId);
});

test("blank cells never erase; __clear__ does", () => {
  const state = stateWith({ id: "sf01", title: "10 Oak St", rent: "3100" });
  assert.equal(planMerge([{ title: "10 Oak St", rent: "" }], state).rows[0].action, "unchanged");
  const cleared = planMerge([{ title: "10 Oak St", rent: "__clear__" }], state).rows[0];
  assert.deepEqual(cleared.changes, [{ field: "rent", from: "3100", to: null }]);
});

test("matches by URL when the id column is absent, and records the new title identity", () => {
  const state = stateWith({ id: "sf01", url: "https://craigslist.org/apa/1", title: "10 Oak St" });
  const row = planMerge([{ url: "craigslist.org/apa/1?ref=x", title: "12 Oak St" }], state).rows[0];
  assert.equal(row.listingId, "sf01");
  assert.deepEqual(row.identities, [{ kind: "addr", value: "12 oak st" }]);
});

test("reformatted title matches without overwriting the stored text", () => {
  const state = stateWith({ id: "sf01", title: "123 Valencia Street #4", rent: "3400" });
  const row = planMerge([{ title: "123 Valencia St, Apt 4", rent: "3300" }], state).rows[0];
  assert.equal(row.listingId, "sf01");
  assert.deepEqual(row.changes, [{ field: "rent", from: "3400", to: "3300" }]);
});

test("link beats title when they point at different listings", () => {
  const state = stateWith({ id: "sf01", url: "https://x.com/1" }, { id: "sf02", title: "5 Elm St" });
  const row = planMerge([{ url: "https://x.com/1", title: "5 Elm St" }], state).rows[0];
  assert.equal(row.listingId, "sf01");
  assert.equal(row.warnings.length, 1);
});

test("same title with a different link is a separate listing", () => {
  const state = stateWith({ id: "sf01", title: "Glen Park 1BR flat", url: "https://x.com/1" });
  const row = planMerge([{ title: "Glen Park 1BR flat", url: "https://y.com/2" }], state).rows[0];
  assert.deepEqual([row.action, row.listingId], ["create", "sf02"]);
});

test("positional ids: renumbered rows match by link, reused id with a new link is a new listing", () => {
  // Old tracker export dropped sf02, shifting sf03 -> sf02, and reused sf03 for a new listing.
  const state = stateWith(
    { id: "sf01", url: "https://x.com/a", title: "1 A St" },
    { id: "sf02", url: "https://x.com/b", title: "2 B St" },
    { id: "sf03", url: "https://x.com/c", title: "3 C St", rent: "3000" },
  );
  const plan = planMerge(
    [
      { id: "sf01", url: "https://x.com/a", title: "1 A St" },
      { id: "sf02", url: "https://x.com/c", title: "3 C St", rent: "2950" },
      { id: "sf03", url: "https://x.com/new", title: "9 New St" },
    ],
    state,
  );
  assert.deepEqual(
    plan.rows.map((r) => [r.action, r.listingId]),
    [["unchanged", "sf01"], ["update", "sf03"], ["create", "sf04"]],
  );
  assert.deepEqual(plan.rows[1].changes, [{ field: "rent", from: "3000", to: "2950" }]);
  assert.match(plan.rows[2].warnings[0], /already belongs to a different listing/);
});

test("id alone identifies a row only when it has no link or title", () => {
  const state = stateWith({ id: "sf01", url: "https://x.com/a", rent: "3000" });
  assert.equal(planMerge([{ id: "sf01", rent: "2900" }], state).rows[0].listingId, "sf01");
  assert.equal(planMerge([{ id: "sf77", rent: "2900" }], state).rows[0].action, "error");
});

test("in-app edits trust the id, and refuse a link owned by another listing", () => {
  const state = stateWith({ id: "sf01", url: "https://x.com/a" }, { id: "sf02", url: "https://x.com/b" });
  const ok = planMerge([{ id: "sf01", url: "https://x.com/z" }], state, { trustIds: true }).rows[0];
  assert.deepEqual([ok.action, ok.listingId], ["update", "sf01"]);
  const clash = planMerge([{ id: "sf01", url: "https://x.com/b" }], state, { trustIds: true }).rows[0];
  assert.equal(clash.action, "conflict");
});

test("unknown columns and unparseable values are kept in extra", () => {
  const row = planMerge([{ title: "1 Pine St", sqft: "about 600", "Garage fee": "$250" }], stateWith()).rows[0];
  assert.deepEqual(row.changes.map((c) => c.field).sort(), ["extra.Garage fee", "extra.sqft (raw)", "title"]);
  assert.equal(row.warnings.length, 1);
});

test("rows without id, link, or title are errors", () => {
  assert.equal(planMerge([{ notes: "?" }], stateWith()).rows[0].action, "error");
});

test("fingerprint is stable for identical input/state and changes when state changes", () => {
  const rows = [{ id: "sf01", rent: "3200" }];
  const a = planMerge(rows, stateWith({ id: "sf01", rent: "3100" }));
  const b = planMerge(rows, stateWith({ id: "sf01", rent: "3100" }));
  const c = planMerge(rows, stateWith({ id: "sf01", rent: "3200" }));
  assert.equal(a.fingerprint, b.fingerprint);
  assert.notEqual(a.fingerprint, c.fingerprint);
});

test("rows matching a removed listing are ignored, never resurrected", () => {
  const state = stateWith({ id: "sf93", title: "9 Example Ave #2" }, { id: "sf01", url: "https://x.com/a", rent: "3000" });
  state.listings.get("sf93")!.removedAt = "2026-11-04T12:00:00.000Z";
  state.listings.get("sf01")!.removedAt = "2026-11-04T12:00:00.000Z";
  const plan = planMerge(
    [
      { id: "sf93", title: "9 Example Ave #2", status: "new" },
      { url: "https://www.x.com/a/", rent: "2900" },
    ],
    state,
  );
  assert.deepEqual(plan.rows.map((r) => [r.action, r.listingId]), [["removed", "sf93"], ["removed", "sf01"]]);
  assert.equal(plan.counts.create, 0);
});

test("rows older than already-imported data are skipped as stale", () => {
  const state = stateWith({ id: "sf01", url: "https://x.com/a", rent: "3000" });
  state.listings.get("sf01")!.sourceUpdatedAt = "2026-11-04T10:54:00.000Z";
  const old = planMerge([{ url: "https://x.com/a", rent: "3100", updatedAt: "2026-11-04T10:27:00.000Z" }], state).rows[0];
  assert.equal(old.action, "stale");
  const handEdited = planMerge([{ url: "https://x.com/a", rent: "3100", updatedAt: "2026-11-04T10:54:00.000Z" }], state).rows[0];
  assert.equal(handEdited.action, "update");
  assert.equal(planMerge([{ url: "https://x.com/a", rent: "3100" }], state).rows[0].action, "update");
});
