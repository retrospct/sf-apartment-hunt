import { Client } from "pg";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Serverless hosts cap stream length; EventSource reconnects and the page refetches on reconnect.
export const maxDuration = 300;

/** Server-Sent Events fed by Postgres LISTEN/NOTIFY (triggers in drizzle/0001_change_notify.sql). */
export async function GET(req: Request) {
  // LISTEN needs a session-level connection; poolers in transaction mode drop it.
  const client = new Client({ connectionString: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL });
  await client.connect();
  await client.query("LISTEN tracker_changes");

  const encoder = new TextEncoder();
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const close = () => {
    clearInterval(heartbeat);
    client.end().catch(() => {});
  };

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          close();
        }
      };
      send("retry: 2000\n\n: connected\n\n");
      client.on("notification", (msg) => send(`event: change\ndata: ${msg.payload ?? "{}"}\n\n`));
      client.on("error", () => {
        close();
        try {
          controller.close();
        } catch {}
      });
      heartbeat = setInterval(() => send(": ping\n\n"), 20_000);
      req.signal.addEventListener("abort", close);
    },
    cancel: close,
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}
