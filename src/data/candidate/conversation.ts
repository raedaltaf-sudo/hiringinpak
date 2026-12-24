import "server-only";
import { check, type Client } from "./notebook";

export type Message = { id: string; author: "candidate" | "agent"; body: string; reply_to: string | null };

export async function loadConversation(db: Client) {
  const { data, error } = await db.from("conversations")
    .select("id, ready_at, messages(id, position, author, body, reply_to)")
    .order("position", { referencedTable: "messages" }).maybeSingle();
  check(error, "Load conversation");
  return data as { id: string; ready_at: string | null; messages: Message[] } | null;
}
