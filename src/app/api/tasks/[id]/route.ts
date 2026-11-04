import { z } from "zod";
import { updateTask } from "@/lib/service";

export const dynamic = "force-dynamic";

const body = z.object({
  done: z.boolean().optional(),
  text: z.string().trim().min(1).optional(),
  due: z.iso.date().nullable().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const parsed = body.safeParse(await req.json());
  if (!Number.isInteger(id) || !parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const row = await updateTask(id, parsed.data);
  return row ? Response.json(row) : Response.json({ error: "Not found" }, { status: 404 });
}
