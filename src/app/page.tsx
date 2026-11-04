import { Tracker } from "@/components/Tracker";
import type { BoardDTO, ListingDTO } from "@/components/types";
import { getBoard, listListings } from "@/lib/service";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [listings, board] = await Promise.all([listListings(), getBoard()]);
  const json = <T,>(v: unknown) => JSON.parse(JSON.stringify(v)) as T;
  return <Tracker initial={json<ListingDTO[]>(listings)} initialBoard={json<BoardDTO>(board)} />;
}
