import { z } from "zod";
import { removeListing, restoreListing } from "@/lib/service";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const body = z.object({ reason: z.string().trim().max(500).nullish() });

/** Remove (soft delete) a listing. Body: `{ reason?: string }`. */
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const parsed = body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const ok = await removeListing(id, parsed.data.reason || null);
  return Response.json({ ok }, { status: ok ? 200 : 404 });
}

/** Restore a removed listing. */
export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const ok = await restoreListing(id);
  return Response.json({ ok }, { status: ok ? 200 : 404 });
}
