import { z } from "zod";
import { updateCall } from "@/lib/service";

export const dynamic = "force-dynamic";

const body = z.object({ done: z.boolean() });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const parsed = body.safeParse(await req.json());
  if (!Number.isInteger(id) || !parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const row = await updateCall(id, parsed.data);
  return row ? Response.json(row) : Response.json({ error: "Not found" }, { status: 404 });
}
