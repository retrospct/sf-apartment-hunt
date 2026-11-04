"use client";

import { type FormEvent, useState } from "react";
import type { TaskDTO } from "./types";
import { Section } from "./ui";

async function send(url: string, method: "POST" | "PATCH", body: unknown) {
  return fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

export function Tasks({ tasks }: { tasks: TaskDTO[] }) {
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const open = tasks.filter((t) => !t.done).length;

  async function addTask(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    await send("/api/tasks", "POST", { text, due: due || null });
    setText("");
    setDue("");
  }

  return (
    <Section heading={`Tasks · ${open} open`} collapsible>
      <div className="checklist">
        {tasks.map((t) => (
          <label key={t.id} className={`check ${t.done ? "done" : ""}`}>
            <input type="checkbox" checked={t.done} onChange={() => void send(`/api/tasks/${t.id}`, "PATCH", { done: !t.done })} />
            <p>{t.text}</p>
            {t.due && <span className="meta">due {t.due}</span>}
          </label>
        ))}
      </div>
      <form className="addrow" onSubmit={addTask}>
        <label className="field">
          <span>New task</span>
          <input className="input" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <label className="field">
          <span>Due</span>
          <input className="input" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </label>
        <button type="submit" className="btn" disabled={!text.trim()}>Add</button>
      </form>
    </Section>
  );
}
