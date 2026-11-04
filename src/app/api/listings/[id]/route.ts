import { z } from "zod";
import { getListingWithHistory, saveManual } from "@/lib/service";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const listingId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const notFound = () => Response.json({ error: "Not found" }, { status: 404 });

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!listingId.safeParse(id).success) return notFound();
  const data = await getListingWithHistory(id);
  return data ? Response.json(data) : notFound();
}

const body = z.record(z.string(), z.string());

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!listingId.safeParse(id).success) return notFound();
  const parsed = body.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: "Expected an object of string fields" }, { status: 400 });
  const result = await saveManual(id, parsed.data);
  return Response.json(result, { status: result.ok ? 200 : 422 });
}
