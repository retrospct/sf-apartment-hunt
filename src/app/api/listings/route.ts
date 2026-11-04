import { z } from "zod";
import { listListings, saveManual } from "@/lib/service";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(await listListings());
}

const body = z.record(z.string(), z.string());

export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: "Expected an object of string fields" }, { status: 400 });
  const result = await saveManual(null, parsed.data);
  return Response.json(result, { status: result.ok ? 201 : 422 });
}
