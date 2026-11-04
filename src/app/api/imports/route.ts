import { previewImport } from "@/lib/service";

export const dynamic = "force-dynamic";

const MAX_BYTES = 5 * 1024 * 1024;

/** Upload a CSV (multipart field `file`) and get back a diff; nothing is written to listings yet. */
export async function POST(req: Request) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Missing file" }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "CSV larger than 5 MB" }, { status: 413 });
  return Response.json(await previewImport(file.name, await file.text()));
}
