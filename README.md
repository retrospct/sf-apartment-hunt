# SF Apartment Tracker

Live apartment tracker for Justin's SF search. Next.js (App Router) + Postgres + Drizzle. CSV uploads merge into the database instead of regenerating a page, and every open tab updates live.

## Setup

Requires Node 22+ and a Postgres 14+ database (local, or Neon in production).

```bash
npm install
cp .env.example .env          # set DATABASE_URL / DATABASE_URL_UNPOOLED
npm run db:migrate            # tables + live-update triggers
npm run db:seed               # loads $DATA_DIR (listings, call list, criteria, removals)
npm run db:verify             # field-by-field check that every source value landed
npm run dev                   # http://localhost:3000
```

This repo is public, so it holds no apartment data. The seed reads everything from `DATA_DIR` (default `../../data`), kept outside the repo:

```
$DATA_DIR/listings.json                       # or pass a CSV path to db:seed
$DATA_DIR/source/canvas-data-tables.json      # statuses, tasks, call questions
$DATA_DIR/source/justin-drive-call-list.csv   # override: CALL_LIST_FILE
$DATA_DIR/source/justin-drive-criteria.csv    # override: CRITERIA_FILE
$DATA_DIR/seed/removals.json                  # override: REMOVALS_FILE; format in removals.example.json
```

`db:seed` is idempotent: listings go through the same merge as CSV uploads, and app-editable data (tasks, criteria, "done" checkmarks) is never overwritten. To seed from another file: `npm run db:seed -- path/to/listings.csv`.

Checks: `npm test` (merge rules), `npm run typecheck`, `npm run build`.

## Daily workflow

- **Edit in the app.** Status, pin, and rating are inline in the table; click a row for every field, photos, and the change history.
- **Upload a CSV** (Import CSV). Any export works: the app's own, the old tracker's, or a hand-made sheet with headers like `Address`, `Price`, `Link`. You get a diff preview first; nothing is written until you commit.
- **Export CSV** gives the old tracker's column names, so it round-trips with no changes.
- **Remove a listing** from its drawer, with a reason. Removed listings are hidden (see the Removed tab), stay in history, and can be restored.
- **Call sheet**: Upload call list replaces it from Justin's call-list CSV. **Criteria** are edited in the sidebar.

## Merge rules (`src/lib/merge.ts`)

1. **Identity**: canonical URL first (lowercased host, no `www.`, tracking params, or trailing slash), then normalized title/address ("123 Main Street #4" equals "123 main st apt 4"). The title only applies when the row's link doesn't contradict the listing's link. The CSV `id` column is a hint only, because the old tracker renumbers it. A reused id with a different link becomes a new listing.
2. **Blank cells never erase.** Type `__clear__` to clear a field.
3. **Rows missing from a file are never touched or deleted.** Removal is explicit only.
4. **Removed listings stay removed.** Their links and titles stay indexed, so a later import row that matches is shown as "removed (ignored)".
5. **Stale protection.** A row whose `updatedAt` is older than data already imported for that listing is skipped. A file whose newest `updatedAt` is older than the database gets a warning in the preview.
6. **Nothing is dropped.** Unknown columns go to `extra` under their header. Unparseable typed values (e.g. sqft "~700") are kept verbatim as `"<field> (raw)"`.
7. **Commit is safe under concurrency.** The commit re-plans under a lock. If anything changed since the preview, it refuses (409) and the UI shows the refreshed diff.

Every applied change writes a row to `listing_changes` (field, old, new, source, import).

## Live updates

Postgres triggers (`drizzle/0001_change_notify.sql`) `NOTIFY tracker_changes` on writes to listings, tasks, calls, call entries, statuses, and settings. `/api/stream` turns those into Server-Sent Events, and the page refetches. It needs a direct (non-pooled) connection (`DATABASE_URL_UNPOOLED`). EventSource reconnects automatically on serverless stream limits and catches up on reconnect.

## Layout

- `src/db/schema.ts`: tables
- `drizzle/`: migrations
- `src/lib/`: merge, apply, call list, and service logic
- `src/app/api/`: routes
- `src/components/`: UI
- `scripts/`: migrate, seed, verify
- `removals.example.json`: format of the explicit removals file applied at seed time
