import type { Call, CallEntry, Listing, ListingChange, Status, Task } from "@/db/schema";

type Jsonified<T> = { [K in keyof T]: T[K] extends Date ? string : T[K] extends Date | null ? string | null : T[K] };

export type ListingDTO = Jsonified<Listing>;
export type ListingChangeDTO = Jsonified<ListingChange>;
export type TaskDTO = Jsonified<Task>;

export interface BoardDTO {
  statuses: Status[];
  tasks: TaskDTO[];
  calls: (Jsonified<Call> & { entries: CallEntry[] })[];
  settings: Record<string, unknown>;
}

/** Local `/media` in dev; set NEXT_PUBLIC_IMAGES_BASE_URL to a Blob bucket in production. */
export function imageUrl(path: string | null): string | null {
  const file = path?.split(" | ")[0]?.split("/").pop();
  if (!file) return null;
  return `${process.env.NEXT_PUBLIC_IMAGES_BASE_URL ?? "/media"}/${file}`;
}

export async function patchListing(id: string, values: Record<string, string>) {
  const res = await fetch(`/api/listings/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(values),
  });
  return (await res.json()) as { ok: boolean; message?: string };
}
