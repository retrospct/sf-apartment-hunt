import { importCallList } from "@/lib/service";

export const dynamic = "force-dynamic";

/**
 * Upload Justin's call-list CSV (multipart field `file`). Replaces the call
 * sheet; listings are never modified. Returns match counts and unmatched rows.
 */
export async function POST(req: Request) {
  const file = (await req.formData()).get("file");
  if (!(file instanceof File)) return Response.json({ error: "Missing file" }, { status: 400 });
  if (file.size > 1024 * 1024) return Response.json({ error: "CSV larger than 1 MB" }, { status: 413 });
  return Response.json(await importCallList(await file.text()));
}
