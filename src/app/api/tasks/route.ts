import { z } from "zod";
import { createTask } from "@/lib/service";

export const dynamic = "force-dynamic";

const body = z.object({
  text: z.string().trim().min(1),
  due: z.iso.date().nullish(),
  listingId: z.string().nullish(),
});

export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: parsed.error.message }, { status: 400 });
  return Response.json(await createTask(parsed.data), { status: 201 });
}
