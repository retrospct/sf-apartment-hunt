import { z } from "zod";
import { saveCriteria } from "@/lib/service";

export const dynamic = "force-dynamic";

const body = z.record(z.string().trim().min(1).max(100), z.string().max(5000));

/** Replace the search criteria document (`{ field: value }`, values as text). */
export async function PUT(req: Request) {
  const parsed = body.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: "Expected { field: value } strings" }, { status: 400 });
  await saveCriteria(parsed.data);
  return Response.json({ ok: true });
}
