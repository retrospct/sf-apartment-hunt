"use client";

import { type FormEvent, useState } from "react";
import { FIELDS, type FieldName } from "@/lib/fields";

const QUICK_FIELDS: FieldName[] = ["title", "url", "neighborhood", "rent", "beds", "baths", "sqft", "available", "contact", "dogs", "notes"];

export function AddListing({ onDone }: { onDone: () => void }) {
  const [values, setValues] = useState<Record<string, string>>({ status: "new" });
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/listings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    });
    const body = await res.json();
    if (!body.ok) return setError(body.message ?? "Could not save");
    onDone();
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Add listing</h2>
        <button className="ghost" onClick={onDone}>Close</button>
      </div>
      <p className="muted">
        A link or title is required. If it matches an existing listing, that listing is updated instead. Open the listing
        afterwards to fill in the rest.
      </p>
      <form className="grid" onSubmit={submit}>
        {QUICK_FIELDS.map((f) => (
          <label key={f}>
            {FIELDS[f].label}
            <input value={values[f] ?? ""} onChange={(e) => setValues({ ...values, [f]: e.target.value })} />
          </label>
        ))}
        <div className="actions">
          <button type="submit">Save</button>
          {error && <span className="bad">{error}</span>}
        </div>
      </form>
    </section>
  );
}
