import { toCsv } from "@/lib/csv";
import { listListings } from "@/lib/service";

export const dynamic = "force-dynamic";

export async function GET() {
  const csv = toCsv(await listListings());
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="apartments-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
