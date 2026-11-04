import { readFile } from "node:fs/promises";
import path from "node:path";

export const runtime = "nodejs";

const TYPES: Record<string, string> = { ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".avif": "image/avif" };

/**
 * Serves the extracted listing photos (`thumb`/`gallery` hold `source/images/<file>`).
 * Local/dev convenience; in production point IMAGES_BASE_URL at Blob storage instead.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!type || file !== path.basename(file)) return new Response("Not found", { status: 404 });
  const dir = path.resolve(process.env.IMAGES_DIR ?? "../../data/source/images");
  try {
    const body = await readFile(path.join(dir, file));
    return new Response(body, { headers: { "content-type": type, "cache-control": "public, max-age=86400" } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
