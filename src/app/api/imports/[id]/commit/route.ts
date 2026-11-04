import { z } from "zod";
import { commitImport } from "@/lib/service";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return Response.json({ ok: false, reason: "not_found" }, { status: 404 });
  const result = await commitImport(id);
  if (result.ok) return Response.json(result);
  const status = { not_found: 404, already_committed: 409, stale: 409 }[result.reason];
  return Response.json(result, { status });
}
